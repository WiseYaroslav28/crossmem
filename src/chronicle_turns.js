import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getPaths, isSourceDisabledForProject } from './config.js';
import { selectCompletedTurns } from './completed_turns.js';
import { runAsyncCrystallizer } from './providers.js';
import { summarizeChanges } from './chronicle_receipts.js';

// Legacy installations keep only an ordinal in this file. It is a migration
// starting point. Once the first new turn commits, SQLite owns the cursor.
export function nextMessage(db, locksDir, sessionUid, projectKey) {
  const row = db.prepare("SELECT turn_to FROM chronicle_jobs WHERE session_uid=? AND project_key=? AND status IN ('ok','skipped') ORDER BY turn_to DESC LIMIT 1")
    .get(sessionUid, projectKey);
  if (row) return row.turn_to + 1;
  try {
    const n = JSON.parse(fs.readFileSync(path.join(locksDir, 'chronicle-watcher.json'), 'utf8'))[sessionUid];
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  } catch { return 0; }
}

function claimSession(dir, sessionUid, { projectKey = '', source = '' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const hash = crypto.createHash('sha1').update(sessionUid).digest('hex').slice(0, 12);
  const file = path.join(dir, 'write-' + hash + '.lock');
  const token = crypto.randomUUID();
  try {
    if (fs.existsSync(file)) {
      let pid;
      try { pid = JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch {}
      if (Number.isSafeInteger(pid) && pid > 0) {
        try { process.kill(pid, 0); return null; }
        catch (e) { if (e.code !== 'ESRCH') return null; }
      } else if (Date.now() - fs.statSync(file).mtimeMs < 25000) return null;
      fs.unlinkSync(file);
    }
    fs.writeFileSync(file, JSON.stringify({
      token,
      sessionUid,
      projectKey: String(projectKey || ''),
      source: String(source || ''),
      pid: process.pid,
      startedAt: Date.now(),
    }), { flag: 'wx', mode: 0o600 });
  } catch { return null; }
  return { token, release() {
    try { if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file); } catch {}
  } };
}

const incomplete = reason => ({ ok: false, reason, applied: [], appliedCount: 0 });
const duplicate = () => ({ ok: true, reason: 'already_processed', applied: [], appliedCount: 0 });

// A failed job and the cursor are deliberately independent. A retry can target
// an old exchange but cannot silently attach to a new exchange after a reindex.
function digest(turn) {
  return crypto.createHash('sha256').update(JSON.stringify(turn.messages.map(m => [m.turnIndex, m.role, m.text]))).digest('hex');
}

function reasonCode(reason) {
  return typeof reason === 'string' && /^[a-z][a-z0-9_]{0,80}$/.test(reason) ? reason : 'analysis_error';
}

export async function processCompletedTurns(db, cfg, opts) {
  const { sessionUid, source, origin = 'manual', stopTurnId = '', locksDir = getPaths().locksDir,
    analyze = runAsyncCrystallizer, retryTurnId = '' } = opts;
  if (!sessionUid || !sessionUid.startsWith(source + ':') || cfg.chronicle?.recordEnabled === false ||
      cfg.modules?.projectMemoryEnabled === false ||
      (Array.isArray(cfg.enabledSources) && !cfg.enabledSources.includes(source))) return incomplete('record_disabled');
  const session = db.prepare('SELECT project_key,is_subagent,turn_count FROM sessions WHERE session_uid=? AND source=?').get(sessionUid, source);
  if (!session) return incomplete('awaiting_final');
  const projectKey = session.project_key || 'global-unassigned';
  if (session.is_subagent || (opts.projectKey && opts.projectKey !== projectKey) ||
      isSourceDisabledForProject(cfg, projectKey, source)) return incomplete('scope_mismatch');
  const lock = claimSession(locksDir, sessionUid, { projectKey, source });
  if (!lock) return incomplete('session_locked');
  try {
    const manual = origin === 'manual';
    const stop = origin === 'stop';
    const known = db.prepare("SELECT status FROM chronicle_jobs WHERE session_uid=? AND turn_id=? AND status IN ('ok','skipped')");
    const lookup = db.prepare('SELECT * FROM chronicle_jobs WHERE session_uid=? AND project_key=? AND turn_id=?');
    const getJob = id => lookup.get(sessionUid, projectKey, id);
    if (retryTurnId && (!manual || typeof retryTurnId !== 'string')) return incomplete('invalid_retry');
    const requested = retryTurnId && getJob(retryTurnId);
    if (retryTurnId && (!requested || requested.status === 'ok' ||
        (requested.status === 'skipped' && !['gated_trivial','no_new_facts'].includes(requested.reason)))) return incomplete('not_retryable');
    if (stop && stopTurnId && known.get(sessionUid, stopTurnId)) return duplicate();
    if (stop && stopTurnId && db.prepare("SELECT 1 FROM native_turns WHERE session_uid=? AND turn_id=? AND state='aborted'")
      .get(sessionUid, stopTurnId)) return { ...duplicate(), reason: 'aborted' };
    const due = requested ? [requested] : db.prepare(
      "SELECT * FROM chronicle_jobs WHERE session_uid=? AND project_key=? AND status IN ('running','failed','pending') " +
      "AND (status='running' OR retry_at BETWEEN 0 AND ? OR (turn_id=? AND retry_at>=0 AND repair_json='[]')) ORDER BY turn_from"
    ).all(sessionUid, projectKey, Date.now(), stop ? stopTurnId : '');
    const turns = [];
    let deferred = false, pending = false;
    // Recovery is driven by stored jobs, never by a scan of historical prompts.
    for (const job of due) {
      const { turns: [turn] } = selectCompletedTurns(db, { sessionUid, source, origin: 'recovery', receipt: job });
      if (!turn || (job.turn_digest && job.turn_digest !== digest(turn))) {
        const reason = turn ? 'source_changed' : 'source_missing';
        db.prepare("UPDATE chronicle_jobs SET status='failed',owner='',reason=?,retry_at=?,ts=? WHERE session_uid=? AND turn_id=?")
          .run(reason, turn ? -1 : Date.now() + 120000, Date.now(), sessionUid, job.turn_id);
        if (requested) return incomplete(reason);
        deferred = true;
        continue;
      }
      turns.push({ turn, job });
    }
    if (!requested && origin !== 'recovery') {
      const cursor = nextMessage(db, locksDir, sessionUid, projectKey);
      const first = db.prepare('SELECT min(turn_from) AS start FROM chronicle_jobs WHERE session_uid=? AND project_key=?')
        .get(sessionUid, projectKey).start;
      // A native Stop or a timestamp-bound Stop may arrive behind the cursor.
      // On migration a legacy raw ordinal is not a Desktop turn index.
      const migrate = source === 'codex' && first == null && cursor > 0 && (session.turn_count > cursor || stop);
      const exact = stop && (stopTurnId || opts.requestedAt);
      const fresh = manual || migrate || (exact && opts.recoveryOnly);
      const query = { sessionUid, source, cursor: fresh ? 0 : cursor || first || 0,
        resume: !fresh && first != null, origin, stopTurnId: stop ? stopTurnId : '', requestedAt: opts.requestedAt };
      let selected = selectCompletedTurns(db, query);
      if (exact && !selected.turns.length && query.cursor > 0) {
        selected = selectCompletedTurns(db, { ...query, cursor: 0, resume: false });
      }
      pending = selected.pending || (stop && !selected.turns.length);
      for (const turn of selected.turns) {
        if (turn.turnId === retryTurnId) continue;
        const job = getJob(turn.turnId);
        if (job) {
          if (job.status === 'failed' || job.status === 'pending') deferred = true;
          continue;
        }
        turns.push({ turn, verifiedStop: stop && turn === selected.turns.at(-1) });
      }
    }
    const applied = [];
    let result, failure;
    for (const { turn, job, verifiedStop } of turns.sort((a, b) => a.turn.from - b.turn.from)) {
      if (verifiedStop && source !== 'codex') {
        db.prepare("UPDATE messages SET phase='final_answer' WHERE session_uid=? AND turn_index=? AND role='assistant' AND phase=''")
          .run(sessionUid, turn.to);
      }
      const ts = Date.now();
      const changed = db.prepare(
        "INSERT INTO chronicle_jobs(session_uid,turn_id,project_key,turn_from,turn_to,status,owner,ts,turn_digest,verified_stop) " +
        "VALUES(?,?,?,?,?,'running',?,?,?,?) ON CONFLICT(session_uid,turn_id) DO UPDATE SET " +
        "status='running',owner=excluded.owner,ts=excluded.ts,turn_digest=excluded.turn_digest,attempts=attempts+1,reason='',retry_at=0 " +
        "WHERE project_key=excluded.project_key AND (status NOT IN ('ok','skipped') OR (status='skipped' AND turn_id=?))"
      ).run(sessionUid, turn.turnId, projectKey, turn.from, turn.to, lock.token, ts, digest(turn), verifiedStop ? 1 : 0, retryTurnId);
      if (!changed.changes) continue;
      const prior = JSON.parse(job?.changes_json || '[]');
      const repairs = JSON.parse(job?.repair_json || '[]');
      const attempts = (job?.attempts || 0) + 1;
      const retryAt = (reason, pointers) => {
        if (reason === 'source_changed') return -1;
        if (reason === 'worker_locked' || reason === 'card_changed') return Date.now() + 5000;
        // Unverified topics get one focused follow-up. Further retries are
        // explicit and session-bound, even after a restart or another Stop.
        return attempts >= (pointers.length ? 2 : 3) ? -1 : Date.now() + 120000 * attempts;
      };
      let committed = false;
      const finish = (status, changes, reason = '', next = 0, pointers = []) => {
        const saved = db.prepare(
          "UPDATE chronicle_jobs SET status=?,changes_json=?,ts=?,duration_ms=?,owner='',reason=?,retry_at=?,repair_json=? " +
          "WHERE session_uid=? AND turn_id=? AND owner=? AND status='running'"
        ).run(status, JSON.stringify(changes), Date.now(), Math.max(0, Date.now() - ts), reason, next,
          JSON.stringify(pointers), sessionUid, turn.turnId, lock.token);
        if (!saved.changes) throw new Error('Turn ownership changed');
      };
      const onCommit = data => {
        if (!db.prepare("SELECT 1 FROM sessions WHERE session_uid=? AND coalesce(nullif(project_key,''),'global-unassigned')=? AND is_subagent=0")
          .get(sessionUid, projectKey)) throw new Error('Session project changed');
        const changes = [...prior, ...summarizeChanges(data)];
        const why = data.skippedByGate ? 'gated_trivial' : typeof data.skipped === 'string' ? reasonCode(data.skipped)
          : data.skipped?.length ? reasonCode(data.skipped[0].reason) : 'no_new_facts';
        if (data.partial && data.repairPointers?.length) {
          const reason = reasonCode(data.reason);
          finish('failed', changes, reason, retryAt(reason, data.repairPointers), data.repairPointers);
        } else finish(changes.length ? 'ok' : 'skipped', changes, changes.length ? '' : why);
        committed = true;
      };
      // This callback is synchronous in the same savepoint as all card writes.
      // Do not hold the database open in a transaction while waiting on a model.
      try {
        const byRole = role => turn.messages.filter(m => m.role === role).map(m => m.text).join('\n\n');
        result = await analyze(db, cfg, {
          sessionUid, source, projectKey, policyHostSource: source, turnId: turn.turnId,
          messages: turn.messages, turnIndex: turn.to, prevAssistantText: turn.prevAssistantText,
          repairPointers: repairs, completedIds: prior.map(c => c.topicId),
          userText: byRole('user'), assistantText: byRole('assistant'), skipGate: manual, onCommit,
        });
        if (result?.ok && !committed) onCommit(result);
      } catch {
        if (known.get(sessionUid, turn.turnId)) continue;
        result = incomplete('analysis_error');
      }
      if (!result?.ok) {
        const reason = reasonCode(result?.skipped || result?.reason);
        const locked = reason === 'worker_locked' || reason === 'card_changed';
        const pointers = result?.repairPointers || repairs;
        finish(locked ? 'pending' : 'failed', prior, reason, retryAt(reason, pointers), pointers);
        failure ||= reason;
        continue;
      }
      if (result.partial) failure ||= reasonCode(result.reason);
      applied.push(...(result.applied || []));
    }
    if (failure || (pending && (stop || !result))) {
      return { ...incomplete(pending && stop ? 'awaiting_final' : failure || 'awaiting_final'),
        partial: applied.length > 0, applied, appliedCount: applied.length };
    }
    if (!result) return deferred ? incomplete('retry_deferred') : duplicate();
    return { ...result, applied, appliedCount: applied.length };
  } finally { lock.release(); }
}

export function enqueueStop(db, sessionUid, source, turnId = '', requestedAt = Date.now()) {
  // A Stop is a wakeup only. Do not put prompts or responses in the queue.
  const requestId = turnId || crypto.randomUUID();
  db.prepare(`INSERT INTO chronicle_stop_queue(session_uid,request_id,turn_id,source,requested_at,project_key)
    VALUES(?,?,?,?,?,coalesce((SELECT coalesce(nullif(project_key,''),'global-unassigned') FROM sessions WHERE session_uid=? AND source=?),''))
    ON CONFLICT(session_uid,request_id) DO UPDATE SET retry_at=0`)
    .run(sessionUid, requestId, turnId, source, requestedAt, sessionUid, source);
  return requestId;
}

// The outbox contains identifiers only. A slow transcript flush defers this
// Stop, freeing later Stops without destroying evidence of the unfinished job.
export async function drainStops(db, cfg, { sessionUid, source, index, sleep = ms => new Promise(r => setTimeout(r, ms)), ...options }) {
  const head = db.prepare('SELECT * FROM chronicle_stop_queue WHERE session_uid=? AND source=? AND retry_at<=? ORDER BY requested_at,rowid LIMIT 1');
  const due = () => head.get(sessionUid, source, Date.now());
  const done = db.prepare('DELETE FROM chronicle_stop_queue WHERE session_uid=? AND request_id=?');
  const defer = db.prepare(`UPDATE chronicle_stop_queue SET attempts=attempts+1,reason=?,retry_at=?,
    project_key=CASE WHEN project_key='' THEN coalesce((SELECT coalesce(nullif(project_key,''),'global-unassigned') FROM sessions WHERE session_uid=? AND source=?),'') ELSE project_key END
    WHERE session_uid=? AND request_id=?`);
  const delays = options.recoveryOnly ? [0] : [0, 1200, 4500, 15000];
  let result;
  for (;;) {
    const request = due();
    if (!request) return result || duplicate();
    for (const delay of delays) {
      if (delay) await sleep(delay);
      if (due()?.request_id !== request.request_id) break;
      try {
        index();
        result = await processCompletedTurns(db, cfg, {
          ...options, sessionUid, source, origin: 'stop', projectKey: request.project_key || options.projectKey,
          stopTurnId: request.turn_id, requestedAt: request.requested_at,
        });
      } catch { result = incomplete('index_error'); }
      // Once a confirmed turn has its own durable receipt, only the job is
      // responsible for retrying. Do not pay for immediate duplicate attempts.
      // Cap orphaned awaiting_final entries (>6 deferred cycles and >20 min old)
      // so an aborted or unrecorded turn_id never loops forever across restarts.
      const staleAwaiting = result.reason === 'awaiting_final'
        && Number(request.attempts || 0) >= 6
        && (Date.now() - Number(request.requested_at || 0)) > 20 * 60_000;
      if (result.ok || staleAwaiting || !['awaiting_final','index_error','session_locked'].includes(result.reason)) {
        done.run(sessionUid, request.request_id);
        break;
      }
      if (delay === delays.at(-1)) {
        const after = Math.min(3600000, 120000 * 2 ** Math.min(5, request.attempts));
        defer.run(result.reason, Date.now() + after, sessionUid, source, sessionUid, request.request_id);
      }
    }
  }
}
