function timestamp(value) {
  if (!value) return NaN;
  if (/^\d{10,13}$/.test(value)) return Number(value) * (value.length === 10 ? 1000 : 1);
  return Date.parse(/T\d\d:\d\d:\d\d(\.\d+)?$/.test(value) ? value + 'Z' : value);
}

// Without a native turn key, only the *question* preceding the Stop can
// authorize a reply. A delayed transcript flush may put its answer after
// requestedAt. Never extend that allowance to a following question.
function byStopTime(db, sessionUid, requestedAt) {
  const users = db.prepare(
    "SELECT turn_index, created_at FROM messages WHERE session_uid=? AND role='user' ORDER BY turn_index DESC"
  );
  let end = Number.MAX_SAFE_INTEGER;
  let laterTime = Infinity;
  for (const row of users.iterate(sessionUid)) {
    const time = timestamp(row.created_at);
    if (!Number.isFinite(time) || time > laterTime) return null;
    if (time < requestedAt) return end;
    if (time === requestedAt) return null;
    end = row.turn_index - 1;
    laterTime = time;
  }
  return null;
}

// Read-only adapter shared by Stop, background recovery and explicit refresh.
// A cursor is the next message ordinal, not a count of native turns. A fresh
// installation must never feed a project's entire history into the writer.
export function selectCompletedTurns(db, { sessionUid, source, cursor = 0, origin = 'watcher', stopTurnId = '', requestedAt = 0, resume = false, receipt = null }) {
  const empty = pending => ({ turns: [], pending });
  if (!source || !sessionUid?.startsWith(source + ':')) return empty(false);
  const session = db.prepare('SELECT source, is_subagent FROM sessions WHERE session_uid=?').get(sessionUid);
  if (session?.source !== source || session.is_subagent) return empty(false);
  const next = receipt ? receipt.turn_from : Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0;
  const fresh = !receipt && ((!next && !resume) || origin === 'manual');
  const stop = origin === 'stop';
  const codex = source === 'codex';
  // Scope a delayed Codex Stop to the requested native ID, even if the user
  // has already started a new prompt or the old transcript has not flushed.
  const timedStop = stop && !codex && !stopTurnId && requestedAt > 0;
  let target = Number.MAX_SAFE_INTEGER;
  if (receipt) {
    // Rebuild only the exchange recorded by this job, even if a newer
    // response has already advanced the session's high-water mark.
    target = receipt.turn_to;
  } else if (stop && stopTurnId) {
    target = db.prepare('SELECT max(turn_index) AS end FROM messages WHERE session_uid=? AND turn_id=?')
      .get(sessionUid, stopTurnId).end;
  } else if (timedStop) {
    target = byStopTime(db, sessionUid, requestedAt);
  }
  if (target == null || target < next) return empty(true);
  const edge = db.prepare('SELECT turn_index,turn_id FROM messages WHERE session_uid=? AND turn_index BETWEEN ? AND ? ' +
    "AND role IN ('user','assistant','error') ORDER BY turn_index " + (fresh ? 'DESC' : 'ASC') + ' LIMIT 1').get(sessionUid, next, target);
  if (!edge) return empty(stop);

  // Recover the original prompt when a legacy cursor had advanced past a
  // commentary message. Walk back to the *native* start, even if the user
  // added clarification mid-turn. Older databases have empty IDs.
  const start = edge.turn_id && db.prepare(
    'SELECT start_index FROM native_turns WHERE session_uid=? AND turn_id=?'
  ).get(sessionUid, edge.turn_id);
  let first = start?.start_index ?? edge.turn_index;
  if (!start) {
    first = db.prepare("SELECT turn_index FROM messages WHERE session_uid=? AND turn_index<=? AND role='user' " +
      'ORDER BY turn_index DESC LIMIT 1').get(sessionUid, first)?.turn_index ?? first;
    // Walk back across in-flight user steering messages that preceded any final assistant reply.
    for (;;) {
      const prevRow = db.prepare(
        "SELECT turn_index, role, text, phase, turn_id FROM messages WHERE session_uid=? AND turn_index<? AND role IN ('user','assistant','error') ORDER BY turn_index DESC LIMIT 1"
      ).get(sessionUid, first);
      if (!prevRow || prevRow.turn_id || prevRow.role !== 'assistant') break;
      if (prevRow.phase !== 'commentary' && !/^\[tools: [^\]]*\]$/.test(prevRow.text || '')) break;
      const prevUser = db.prepare(
        "SELECT turn_index FROM messages WHERE session_uid=? AND turn_index<? AND role='user' ORDER BY turn_index DESC LIMIT 1"
      ).get(sessionUid, prevRow.turn_index);
      if (!prevUser) break;
      const betweenFinal = db.prepare(
        "SELECT 1 FROM messages WHERE session_uid=? AND turn_index>? AND turn_index<? AND (role='error' OR (role='assistant' AND phase!='commentary' AND text NOT GLOB '[[]tools: *[]]')) LIMIT 1"
      ).get(sessionUid, prevUser.turn_index, first);
      if (betweenFinal) break;
      first = prevUser.turn_index;
    }
  }
  const rows = db.prepare(`
    SELECT m.turn_index AS turnIndex, m.role, m.text, m.phase, m.native_step AS nativeStep,
           m.turn_id AS turnId, m.created_at AS createdAt, t.state
    FROM messages m LEFT JOIN native_turns t ON t.session_uid=m.session_uid AND t.turn_id=m.turn_id
    WHERE m.session_uid=? AND m.turn_index BETWEEN ? AND ? AND m.role IN ('user','assistant','error')
    ORDER BY m.turn_index
  `).all(sessionUid, first, target);

  let prevAssistantText = db.prepare(`
    SELECT m.text FROM messages m LEFT JOIN native_turns t ON t.session_uid=m.session_uid AND t.turn_id=m.turn_id
    WHERE m.session_uid=? AND m.turn_index<? AND m.role='assistant' AND m.phase!='commentary'
      AND (m.phase='final_answer' OR t.state='completed') AND coalesce(t.state,'')!='aborted'
    ORDER BY m.turn_index DESC LIMIT 1
  `).get(sessionUid, first)?.text || '';
  const turns = [];
  let pending = false;
  let group = [];
  function close(last) {
    if (!group.length) return;
    const head = group[0], tail = group.at(-1);
    if (tail.turnIndex < next || tail.state === 'aborted' || tail.role === 'error') return;
    const hasReply = head.role === 'user' && tail.role === 'assistant' && !!tail.text?.trim()
      && tail.phase !== 'commentary' && !/^\[tools: [^\]]*\]$/.test(tail.text);
    if (timedStop && last) {
      const at = timestamp(tail.createdAt);
      // AntiGravity may write the reply shortly after the Stop notification.
      // A reply far beyond it is not safe to bind to this request.
      if (!Number.isFinite(at) || (at > requestedAt + 5000 && tail.phase !== 'final_answer') || at < timestamp(head.createdAt)) {
        pending = true;
        return;
      }
    }
    const matchedStop = last && ((stop && (!stopTurnId || tail.turnId === stopTurnId)) || receipt?.verified_stop === 1);
    // Stop may precede the task_complete flush. A late Stop for another
    // turn must never authorize this one. Idle time alone is never evidence.
    const explicitFinal = tail.phase === 'final_answer';
    const finished = codex
      ? tail.state === 'completed' || (matchedStop && (explicitFinal || !tail.turnId || !!stopTurnId))
      : explicitFinal || matchedStop;
    if (!hasReply || !finished) {
      pending ||= last;
      return;
    }
    const messages = group.map(({ turnIndex, role, text, phase, nativeStep }, i) => ({
      turnIndex, role, text, nativeStep,
      phase: role === 'user' ? 'user' : i === group.length - 1 ? 'final_answer' : phase || 'commentary',
    }));
    turns.push({
      turnId: tail.turnId || 'message-' + head.turnIndex,
      from: head.turnIndex, to: tail.turnIndex, messages, prevAssistantText,
    });
    prevAssistantText = tail.text;
  }

  const groupHasReply = () => group.some(m =>
    m.role === 'error' || (m.role === 'assistant' && !!m.text?.trim() && m.phase !== 'commentary' && !/^\[tools: [^\]]*\]$/.test(m.text))
  );
  const groupIsInFlightSteering = () => group.some(m => m.role === 'assistant') && !groupHasReply();
  for (const row of rows) {
    // Native IDs keep user steering messages in one chronological exchange.
    // For adapters without IDs, keep an in-flight prompt+commentary open across user steering,
    // while still separating bare user prompts whose prior reply simply has not flushed yet.
    if (group.length && (row.turnId !== group[0].turnId || (!row.turnId && row.role === 'user' && !groupIsInFlightSteering()))) {
      close(false);
      group = [];
    }
    group.push(row);
  }
  close(true);
  if (receipt) {
    const [turn] = turns;
    if (turns.length !== 1 || turn.turnId !== receipt.turn_id || turn.from !== receipt.turn_from || turn.to !== receipt.turn_to)
      return empty(true);
  }
  // Do not acknowledge a queued Stop just because some previous turn was
  // ready. Leave the cursor intact until the target can also be processed.
  if (stop && (pending || (stopTurnId && turns.at(-1)?.turnId !== stopTurnId))) return empty(pending);
  return { turns: fresh ? turns.slice(-1) : turns, pending };
}
