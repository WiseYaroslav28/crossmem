import { normalizeIdeId } from './ide_registry.js';
import { resolveEffectiveConfig } from './config.js';
import { processCompletedTurns } from './chronicle_turns.js';
import { listTurnReceipts } from './chronicle_receipts.js';

// Never fall back to the most recent chat for diagnostics or a retry.
export async function handleTurnJobs(db, cfg, host, args, retry = false) {
  const source = normalizeIdeId(host);
  const sessionUid = String(args.sessionUid || '').trim();
  const mismatch = { ok: false, reason: 'scope_mismatch' };
  if (!source || !sessionUid.startsWith(source + ':') ||
      (args.hostSource && normalizeIdeId(args.hostSource) !== source)) return mismatch;
  const row = db.prepare(`SELECT project_key FROM sessions
    WHERE session_uid=? AND source=? AND coalesce(is_subagent,0)=0`).get(sessionUid, source);
  if (!row) return mismatch;
  const projectKey = row.project_key || 'global-unassigned';
  if (args.projectKey && projectKey !== args.projectKey) return mismatch;
  const context = { sessionUid, projectKey, source };
  if (retry) {
    const { retryTurnId } = args;
    if (typeof retryTurnId !== 'string' || !retryTurnId.trim()) return { ok:false, reason:'invalid_retry' };
    const result = await processCompletedTurns(db, resolveEffectiveConfig(cfg, source),
      { ...context, origin: 'manual', retryTurnId });
    return { ok: Boolean(result.ok), reason: result.reason || '', ...context };
  }
  const offset = Number(args.offset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return { ok: false, reason: 'invalid_offset' };
  return { ...listTurnReceipts(db, { ...context, offset }), ...context };
}
