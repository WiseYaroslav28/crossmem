import { resolveAllowedSources, resolveProjectFilter, resolveSearchProject, searchMemoryEnhanced, readSessionTurns } from './search.js';
import { findRelatedSessions } from './graph.js';
import { indexAllSources } from './parsers/index.js';

// Keep native AGY step indexes at the boundary. CrossMem stores dense turn
// indexes, while the transcript may include any number of tool events between them.
function uidFor(id, source = 'agy') {
  const raw = String(id || '').trim();
  return raw && !raw.includes(':') ? source + ':' + raw : raw;
}

export function getAgyGraphStats(db) {
  const { indexedChats, entityEdges } = db.prepare(`SELECT count(distinct session_uid) AS indexedChats,
    count(*) AS entityEdges FROM session_signals WHERE session_uid LIKE 'agy:%'`).get();
  return { ok: true, available: true, indexedChats, entityEdges };
}

const indexedAt = new WeakMap();
export function ensureAgyIndex(db, cfg, sources = ['agy'], sessionId = '') {
  // A query during first launch need not wait for the first scheduled Core tick.
  const enabled = resolveAllowedSources(cfg, sources);
  const missing = [...enabled].filter(s => {
    const uid = uidFor(sessionId);
    if (uid && uid.startsWith(s + ':')) return !db.prepare('SELECT 1 FROM sessions WHERE session_uid = ?').get(uid);
    return !db.prepare('SELECT 1 FROM sessions WHERE source = ? LIMIT 1').get(s);
  });
  if (!missing.length || Date.now() - (indexedAt.get(db) || 0) < 15_000 || process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
  indexedAt.set(db, Date.now());
  indexAllSources(db, cfg, { sources: missing, skipGit: true });
}

export async function searchAgyChats(db, cfg, opts = {}) {
  const scope = opts.scope || 'all';
  const activeSessionUid = uidFor(opts.convId);
  const sources = opts.sources || ['agy'];
  const fail = error => ({ ok: false, error, results: [], engine: 'crossmem' });
  if (!['current', 'project', 'all'].includes(scope)) return fail('invalid_scope');
  if (scope === 'current' && !activeSessionUid) return fail('conversation_required');
  const workspace = resolveSearchProject(db, scope === 'current' ? '' : opts.workspace, activeSessionUid);
  if (scope === 'project' && (!workspace || workspace === 'global-unassigned')) return fail('project_required');
  const sessionUid = scope === 'current' ? activeSessionUid : '';
  const role = opts.role === 'agent' ? 'assistant' : opts.role;
  const result = await searchMemoryEnhanced(db, cfg, {
    query: opts.query, scope: scope === 'project' ? 'project' : 'all', sources, workspace, sessionUid,
    activeSessionUid, hostSource: 'agy', role, limit: opts.limit, includeSubagents: opts.includeSubagents,
    smartSearch: opts.smart, graphEnabled: opts.graph, vectorEnabled: opts.vector, vectorModel: opts.vectorModel,
    embeddingProvider: opts.embeddingProvider, rerankEnabled: opts.rerank, rerankEngine: opts.rerankEngine,
  });
  if (!result.ok) return fail(result.error || 'search_failed');
  const allowed = resolveAllowedSources(cfg, sources);
  const step = db.prepare('SELECT native_step FROM messages WHERE session_uid = ? AND turn_index = ?');
  const results = [];
  for (const h of result.hits) {
    if (!allowed.has(h.source) || (sessionUid && h.sessionUid !== sessionUid)) continue;
    if (scope === 'project' && h.projectKey !== workspace) continue;
    const agy = h.source === 'agy';
    const text = String(h.snippet || '');
    results.push({
      convId: agy ? h.sessionUid.slice(4) : h.sessionUid, sessionUid: h.sessionUid, source: h.source,
      title: h.title || 'Untitled', workspace: h.projectLabel || h.projectKey || '', updatedAt: h.createdAt || '',
      role: h.role === 'assistant' ? 'agent' : h.role, isCurrent: h.sessionUid === activeSessionUid,
      stepIndex: agy ? (h.nativeStep ?? step.get(h.sessionUid, h.turnIndex)?.native_step ?? h.turnIndex) : h.turnIndex,
      snippet: text.replace(/<mark>/gi, '[[').replace(/<\/mark>/gi, ']]'),
      matchAnchor: text.replace(/<\/?mark>/gi, '').slice(0, 80),
      matchSource: h.rerankScore !== undefined ? 'reranked' : h.semanticBoost ? 'hybrid' : 'fts',
      cosine: h.cosine, rerankScore: h.rerankScore,
    });
  }
  const layer = result.layers || {};
  return {
    ok: true, engine: 'crossmem', elapsedMs: result.elapsedMs, notice: result.notice, results,
    capabilities: { fts5: true, graph: Boolean(layer.graph), smartStemAndFallback: Boolean(layer.bm25),
      vector: Boolean(layer.vector), vectorModel: opts.vectorModel || cfg.search?.vectorModel,
      rerank: Boolean(layer.rerank), rerankEngine: layer.rerankEngine },
  };
}

export function readAgyTurns(db, cfg, opts) {
  const sessionUid = uidFor(opts.sessionUid || opts.convId, opts.source || 'agy');
  const session = db.prepare('SELECT source, turn_count FROM sessions WHERE session_uid = ?').get(sessionUid);
  if (!session || session.source !== (opts.source || 'agy')) return { ok: false, error: 'session_not_found', turns: [] };
  const limit = Math.max(1, Math.min(20, Number(opts.limit) || 6));
  const agy = session.source === 'agy';
  let from = Math.max(0, session.turn_count - limit);
  if (opts.aroundStep != null && opts.aroundStep !== '' && Number.isFinite(Number(opts.aroundStep))) {
    const step = Number(opts.aroundStep);
    const turn = agy ? db.prepare(`SELECT turn_index FROM messages WHERE session_uid = ?
      ORDER BY abs(coalesce(native_step, turn_index) - ?) LIMIT 1`).get(sessionUid, step)?.turn_index : step;
    from = Math.max(0, Math.min(from, (turn ?? 0) - Math.floor(limit / 2)));
  }
  const result = readSessionTurns(db, cfg, { sessionUid, turnFrom: from, turnTo: from + limit - 1, maxChars: 48000 });
  if (!result.ok) return { ...result, turns: [] };
  if (result.session.sessionUid !== sessionUid) return { ok: false, error: 'session_not_found', turns: [] };
  return { ok: true, title: result.session.title, totalTurns: result.session.totalTurns,
    turns: result.turns.map(t => ({ role: t.role === 'assistant' ? 'agent' : t.role,
      stepIndex: agy ? (t.nativeStep ?? t.turnIndex) : t.turnIndex, text: t.text, time: t.createdAt || '' })) };
}

export function relatedAgyChats(db, cfg, convId, { limit = 5 } = {}) {
  const t0 = Date.now();
  const sessionUid = uidFor(convId);
  const allowedSources = resolveAllowedSources(cfg, ['agy']);
  if (!allowedSources.has('agy') || !sessionUid.startsWith('agy:') || cfg.search?.graphEnabled === false) {
    return { ok: true, available: false, disabled: true, related: [] };
  }
  const project = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ?').get(sessionUid);
  if (!project) return { ok: false, error: 'session_not_found', related: [] };
  const { isolatedKeys } = resolveProjectFilter(db, cfg, '', 'all');
  const info = findRelatedSessions(db, { sessionUid, allowedSources, isolatedKeys, limit, activeProjectKey: project.project_key });
  return { ok: true, available: true, elapsedMs: Date.now() - t0, related: info.related.map(r => ({
    convId: r.nativeId, title: r.title, workspace: r.projectLabel, score: r.score, updatedAt: r.lastActivityAt,
    reasons: [
      r.cited && { kind: 'cite', labels: [] }, r.sharedFiles.length && { kind: 'file', labels: r.sharedFiles },
      r.sharedEntities.length && { kind: 'entity', labels: r.sharedEntities },
    ].filter(Boolean),
  })) };
}
