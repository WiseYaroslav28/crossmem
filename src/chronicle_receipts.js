import { createHash } from 'node:crypto';
import { resolveChronicleMemoryPolicy, isSourceDisabledForProject } from './config.js';

// Keep pointers in the Chronicle database only. Never store a copy of a
// conversation, a local path or a user-supplied URL in a processing receipt.
function messageHash(row) {
  return createHash('sha256').update(JSON.stringify([row.role, row.text])).digest('hex');
}

export function stampSource(db, a, privateScope) {
  const ref = { ...a };
  if (privateScope) ref.privateSource = true;
  if (a.turnId && Number.isSafeInteger(a.turnFrom) && Number.isSafeInteger(a.turnTo)) {
    const rows = db.prepare('SELECT turn_index, role, text FROM messages WHERE session_uid=? AND turn_index IN (?, ?) ORDER BY turn_index')
      .all(a.sessionUid, a.turnFrom, a.turnTo);
    if (rows[0]?.turn_index === a.turnFrom && rows.at(-1)?.turn_index === a.turnTo) {
      ref.startHash = messageHash(rows[0]);
      ref.endHash = messageHash(rows.at(-1));
    }
  }
  return ref;
}

export function readCardSource(db, card, opts, session) {
  const ref = card?.sourceAnchors?.[opts.sourceAnchorIndex];
  const uid = ref?.sessionUid || ref?.session_uid;
  if (!uid || typeof uid !== 'string' || !card.projectKey) return null;
  const { turnFrom: from, turnTo: to } = ref;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to < from) return null;
  const row = db.prepare('SELECT source,title FROM sessions WHERE session_uid=? AND project_key=? AND coalesce(is_subagent,0)=0')
    .get(uid, card.projectKey);
  if (!row || (ref.source && ref.source !== row.source) || !uid.startsWith(row.source + ':')) return null;
  const own = resolveChronicleMemoryPolicy(opts.cfg, { sessionUid: uid, hostSource: row.source, projectKey: card.projectKey });
  if (isSourceDisabledForProject(opts.cfg, card.projectKey, row.source) ||
      (session !== uid && (own.isChatIsolated || ref.privateSource || card.scopeSessionUid || card.projectKey === 'global-unassigned'))) return null;
  // Only the stored card controls the bounds. Take one surrounding message on
  // either side within the same turn. Legacy references lack a stable turn ID.
  const ends = db.prepare('SELECT turn_index,turn_id,role,text FROM messages WHERE session_uid=? AND turn_index IN (?, ?) ORDER BY turn_index')
    .all(uid, from, to);
  if (ends[0]?.turn_index !== from || ends.at(-1)?.turn_index !== to ||
      (ref.startHash && messageHash(ends[0]) !== ref.startHash) ||
      (ref.endHash && messageHash(ends.at(-1)) !== ref.endHash) ||
      (ref.turnId && ends.some(e => e.turn_id && e.turn_id !== ref.turnId))) return null;
  const offset = opts.sourceOffset || 0;
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > to - from + 2) return null;
  const turn = ref.turnId && ends[0].turn_id ? ref.turnId : '';
  const bounds = !turn && ref.turnId && db.prepare(
    'SELECT turn_from,turn_to FROM chronicle_jobs WHERE session_uid=? AND project_key=? AND turn_id=?'
  ).get(uid, card.projectKey, ref.turnId);
  const start = turn ? Math.max(0, from - 1) : Math.max(bounds?.turn_from ?? from, from - 1);
  const end = turn ? to + 1 : Math.min(bounds?.turn_to ?? to, to + 1);
  const messages = db.prepare(
    "SELECT turn_index AS turnIndex, role, phase, text, created_at AS createdAt, native_step AS nativeStep FROM messages " +
    "WHERE session_uid=? AND turn_index BETWEEN ? AND ? AND role IN ('user','assistant') AND (?='' OR turn_id=?) ORDER BY turn_index LIMIT 13 OFFSET ?"
  ).all(uid, start, end, turn, turn, offset);
  if (!messages.length) return null;
  return { source: row.source, title: row.title, sessionUid: uid, turnFrom: from, turnTo: to,
    messages: messages.slice(0, 12), nextOffset: messages.length > 12 ? offset + 12 : null };
}

export function summarizeChanges(result) {
  const changes = new Map();
  for (const item of result?.applied || []) {
    if (!item.topicId) continue;
    const before = changes.get(item.topicId);
    const created = before?.action === 'created' || item.created || item.action === 'created';
    changes.set(item.topicId, { topicId: item.topicId, action: created ? 'created' : 'updated',
      facts: (before?.facts || 0) + (Number(item.factsChanged) || 0), version: Number(item.version) || 0 });
  }
  return [...changes.values()];
}

function statusFields(row) {
  const canRetry = ['failed','pending'].includes(row.status) && row.reason !== 'source_changed' ||
    row.status === 'skipped' && ['gated_trivial','no_new_facts'].includes(row.reason);
  return { turnId: row.turn_id, status: row.status, reason: row.reason, attempts: row.attempts,
    ts: row.ts, durationMs: row.duration_ms, turnFrom: row.turn_from, turnTo: row.turn_to,
    retryAt: row.retry_at > 0 ? row.retry_at : null, canRetry };
}

// Include unflushed Stops in the same session-bound history without exposing
// any text, host credentials, raw provider errors or the titles of hidden cards.
const history = `WITH jobs AS (
  SELECT turn_id,turn_from,turn_to,status,reason,attempts,ts,duration_ms,retry_at,changes_json
  FROM chronicle_jobs WHERE session_uid=? AND project_key=?
  UNION ALL
  SELECT coalesce(nullif(q.turn_id,''),q.request_id),NULL,NULL,'awaiting_final',
    coalesce(nullif(q.reason,''),'awaiting_final'),q.attempts,q.requested_at,0,q.retry_at,'[]'
  FROM chronicle_stop_queue q WHERE q.session_uid=? AND (q.project_key='' OR q.project_key=?)
    AND NOT EXISTS(SELECT 1 FROM chronicle_jobs j WHERE j.session_uid=q.session_uid AND j.turn_id=q.turn_id)
)`;

function historyCounts(db, params) {
  const counts = { running: 0, ok: 0, skipped: 0, pending: 0, failed: 0, awaiting_final: 0 };
  for (const row of db.prepare(history + ' SELECT status,count(*) AS n FROM jobs GROUP BY status').all(...params)) {
    if (Object.hasOwn(counts, row.status)) counts[row.status] = row.n;
  }
  return counts;
}

export function listTurnReceipts(db, { sessionUid, projectKey, source, offset = 0, limit = 20 }) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1)
    return { ok: false, reason: 'invalid_page' };
  if (!sessionUid || !sessionUid.startsWith(source + ':') || !projectKey ||
      !db.prepare("SELECT 1 FROM sessions WHERE session_uid=? AND source=? AND coalesce(nullif(project_key,''),'global-unassigned')=? AND is_subagent=0")
        .get(sessionUid, source, projectKey)) return { ok: false, reason: 'scope_mismatch' };
  const params = [sessionUid, projectKey, sessionUid, projectKey];
  const counts = historyCounts(db, params);
  const total = Object.values(counts).reduce((a, n) => a + n, 0);
  const rows = db.prepare(history + ' SELECT * FROM jobs ORDER BY ts DESC,turn_to DESC,turn_id DESC LIMIT ? OFFSET ?')
    .all(...params, Math.min(100, limit), offset);
  const jobs = rows.map(row => {
    const changes = JSON.parse(row.changes_json);
    return { ...statusFields(row), topics: changes.length, facts: changes.reduce((n, item) => n + (item.facts || 0), 0) };
  });
  return { ok: true, total, offset, counts, jobs, nextOffset: offset + jobs.length < total ? offset + jobs.length : null };
}

export function lastTurnReceipt(db, session, projectKey, visibleIds) {
  if (!session || !projectKey) return null;
  const params = [session, projectKey, session, projectKey];
  const job = db.prepare(history + ' SELECT * FROM jobs ORDER BY ts DESC,turn_to DESC,turn_id DESC LIMIT 1').get(...params);
  if (!job) return null;
  const changes = [];
  const lookup = db.prepare('SELECT title FROM chronicle_topics WHERE topic_id=? AND project_key=?');
  for (const item of JSON.parse(job.changes_json)) {
    if (!visibleIds.has(item.topicId)) continue;
    const card = lookup.get(item.topicId, projectKey);
    if (card) changes.push({ ...item, title: card.title });
  }
  const created = changes.filter(c => c.action === 'created').length;
  return { sessionUid: session, projectKey, ...statusFields(job), counts: historyCounts(db, params),
    topics: changes.length, created, updated: changes.length - created, facts: changes.reduce((n, item) => n + item.facts, 0), changes };
}
