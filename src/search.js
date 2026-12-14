import fs from 'node:fs';
import { expandLinkedTopics } from './chronicle.js';
import { searchCardVectorsLocal } from './card_vectors.js';
import { getPaths } from './config.js';
import { getGraphBoostMap } from './graph.js';
import { resolveProjectKey } from './project_key.js';
import { normalizeFsPathSafe } from './projects.js';
import { normalizeRerankEngine, rerankSearchHits } from './providers.js';
import {
  embedQueryVector,
  listVectorModelStats,
  normalizeEmbeddingProvider,
  normalizeVectorProfile,
  resolveEmbeddingModelKey,
  searchVectorsLocal,
} from './vectors.js';

const RU_SUFFIX_RE = /(?:иями|ями|ами|ого|ему|ому|ыми|ими|его|ей|ой|ий|ый|ое|ее|ые|ие|ов|ев|ом|ем|ам|ям|ах|ях|ую|юю|ия|ья|ие|ье|ть|ти|ся|сь|ет|ут|ют|ат|ят|ил|ал|ел|ла|ло|ли|а|я|о|е|у|ю|ы|и|ь)$/i;
const EN_SUFFIX_RE = /(?:ations|ation|ments|ment|ingly|edly|iness|ness|ities|ity|ings|ing|ers|ies|ied|es|ed|ly|s)$/i;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'are', 'was', 'were',
  'how', 'what', 'when', 'where', 'why', 'into', 'about', 'can', 'could', 'would',
  'как', 'что', 'где', 'когда', 'для', 'или', 'это', 'вот', 'там', 'тут', 'был',
  'была', 'были', 'есть', 'нет', 'при', 'про', 'над', 'под', 'без', 'уже', 'ещё', 'еще',
]);

function stemToken(raw) {
  const t = raw.toLowerCase();
  if (t.length <= 3) return t;
  if (/[а-яё]/i.test(t)) {
    const s = t.replace(RU_SUFFIX_RE, '');
    return s.length >= 3 ? s : t;
  }
  if (/^[a-z]+$/.test(t)) {
    const s = t.replace(EN_SUFFIX_RE, '');
    return s.length >= 3 ? s : t;
  }
  return t;
}

export function tokenizeQuery(query) {
  const tokens = String(query || '')
    .toLowerCase()
    .match(/[\p{L}\p{N}_.-]{2,}/gu) || [];
  const unique = [];
  const seen = new Set();
  for (const raw of tokens) {
    const clean = raw.replace(/^[._-]+|[._-]+$/g, '');
    if (clean.length < 2 || STOP_WORDS.has(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
    if (unique.length >= 12) break;
  }
  return unique;
}

function escapeFtsTerm(t) {
  return `"${t.replace(/"/g, '""')}"`;
}

function buildFtsExpr(tokens, joinOp = 'AND', smartStem = true) {
  const parts = tokens.map((tok) => {
    const hasPunct = /[._-]/.test(tok);
    if (!smartStem || hasPunct) return escapeFtsTerm(tok);
    const stem = stemToken(tok);
    if (stem.length >= 3 && stem !== tok) {
      return `(${tok}* OR ${stem}*)`;
    }
    return tok.length >= 3 ? `${tok}*` : escapeFtsTerm(tok);
  });
  return parts.join(` ${joinOp} `);
}

function parseSinceIso(since) {
  if (!since || typeof since !== 'string') return '';
  const s = since.trim();
  const rel = s.match(/^(\d+)\s*([hdwmy])$/i);
  if (rel) {
    const n = Number(rel[1]);
    const unit = rel[2].toLowerCase();
    const mult = unit === 'h' ? 3600e3
      : unit === 'd' ? 86400e3
      : unit === 'w' ? 7 * 86400e3
      : unit === 'm' ? 30 * 86400e3
      : 365 * 86400e3;
    return new Date(Date.now() - n * mult).toISOString();
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

export function resolveAllowedSources(cfg, sources, excludeSources) {
  const enabled = new Set((cfg?.enabledSources || ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge']).map((s) => String(s).toLowerCase()));
  if (cfg?.knowledge?.enabled !== false) {
    enabled.add('knowledge');
  } else {
    enabled.delete('knowledge');
  }
  let allowed;
  if (Array.isArray(sources) && sources.length && !sources.includes('all')) {
    allowed = new Set(sources.map((s) => String(s).toLowerCase()).filter((s) => enabled.has(s)));
  } else {
    allowed = new Set(enabled);
  }
  for (const ex of excludeSources || []) {
    allowed.delete(String(ex).toLowerCase());
  }
  return allowed;
}

function parseNormalizedPaths(jsonStr) {
  try {
    const arr = JSON.parse(jsonStr || '[]');
    return Array.isArray(arr) ? arr.map(normalizeFsPathSafe).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function pickWorkspaceProjectKey(db, rows, current = '', preferredKey = '') {
  if (!rows.length) return '';
  if (rows.length === 1) return rows[0].project_key;
  if (current && rows.some((row) => row.project_key === current)) return current;
  // Multiple project records without a session anchor only resolve when they are
  // cross-IDE native shards of the SAME physical directory (all rows share at least
  // one normalized canonical path and never collide within the same native IDE).
  const loadProj = db.prepare(
    'SELECT project_key, native_source, canonical_paths_json, isolated FROM projects WHERE project_key = ?'
  );
  const full = rows.map((r) => loadProj.get(r.project_key)).filter(Boolean);
  if (full.length !== rows.length) return '';
  const seenSources = new Set();
  let sharedPaths = null;
  for (const r of full) {
    if (Number(r.isolated || 0) === 1) return '';
    const src = String(r.native_source || '').trim().toLowerCase()
      || (r.project_key.startsWith('agy:') ? 'agy' : (r.project_key.startsWith('codex:') ? 'codex' : ''));
    if (src && seenSources.has(src)) return '';
    if (src) seenSources.add(src);
    const paths = parseNormalizedPaths(r.canonical_paths_json);
    if (!paths.length) return '';
    sharedPaths = sharedPaths ? sharedPaths.filter((p) => paths.includes(p)) : paths;
    if (!sharedPaths.length) return '';
  }
  if (preferredKey && rows.some((r) => r.project_key === preferredKey)) return preferredKey;
  const nonPrefixed = full.find((r) => !r.project_key.includes(':'));
  return (nonPrefixed || full[0]).project_key;
}

// Scope boundaries must not depend on a fuzzy label match. Native projects
// may have opaque IDs and multiple canonical workspace directories.
export function resolveSearchProject(db, workspaceOrKey, sessionUid = '') {
  const raw = String(workspaceOrKey || '').trim();
  const session = sessionUid && db.prepare('SELECT project_key, cwd FROM sessions WHERE session_uid = ?').get(sessionUid);
  const current = session?.project_key || '';
  if (!raw && current && current !== 'global-unassigned') return current;
  const name = raw || String(session?.cwd || '').trim();
  if (!name) return '';
  const byKey = db.prepare('SELECT project_key FROM projects WHERE project_key = ?');
  if (byKey.get(name)) return name;
  const local = resolveProjectKey(name, { skipGit: true });
  const labels = db.prepare('SELECT project_key FROM projects WHERE label = ? COLLATE NOCASE').all(name);
  if (labels.length) return pickWorkspaceProjectKey(db, labels, current, local.projectKey);
  if (local.canonicalPath) {
    const normLocal = normalizeFsPathSafe(local.canonicalPath);
    const byPath = db.prepare(`SELECT project_key FROM projects
      WHERE EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(canonical_paths_json)
        THEN canonical_paths_json ELSE '[]' END) WHERE LOWER(value) = LOWER(?))`);
    const paths = byPath.all(normLocal || local.canonicalPath);
    if (paths.length) return pickWorkspaceProjectKey(db, paths, current, local.projectKey);
    const resolved = resolveProjectKey(name, { skipGit: false });
    if (byKey.get(resolved.projectKey)) return resolved.projectKey;
    const normResolved = normalizeFsPathSafe(resolved.canonicalPath || '');
    if (normResolved && normResolved !== normLocal) {
      const roots = byPath.all(normResolved);
      if (roots.length) return pickWorkspaceProjectKey(db, roots, current, resolved.projectKey);
    }
  }
  return byKey.get(local.projectKey)?.project_key || '';
}

export function resolveProjectFilter(db, cfg, workspaceOrKey, scope, sessionUid = '') {
  const effScope = scope || (cfg?.strictWorkspace && workspaceOrKey ? 'project' : 'all');
  const activeKey = resolveSearchProject(db, workspaceOrKey, sessionUid);

  const allowedKeys = new Set();
  if (effScope === 'project' && activeKey && activeKey !== 'global-unassigned') {
    allowedKeys.add(activeKey);
    // Include same-directory cross-IDE native shards auto-linked in projects.linked_keys_json
    const activeRow = db.prepare(
      'SELECT canonical_paths_json, linked_keys_json, isolated FROM projects WHERE project_key = ?'
    ).get(activeKey);
    const activePaths = parseNormalizedPaths(activeRow?.canonical_paths_json);
    if (activeRow && !Number(activeRow.isolated || 0) && activePaths.length) {
      const loadSibling = db.prepare('SELECT canonical_paths_json, isolated FROM projects WHERE project_key = ?');
      let linked = [];
      try { linked = JSON.parse(activeRow.linked_keys_json || '[]'); } catch {}
      for (const lk of Array.isArray(linked) ? linked : []) {
        const clean = String(lk || '').trim();
        if (!clean || clean === 'global-unassigned') continue;
        const sib = loadSibling.get(clean);
        if (!sib || Number(sib.isolated || 0) === 1) continue;
        const sibPaths = parseNormalizedPaths(sib.canonical_paths_json);
        if (sibPaths.some((p) => activePaths.includes(p))) allowedKeys.add(clean);
      }
    }
  } else if (effScope === 'linked' && activeKey && activeKey !== 'global-unassigned') {
    allowedKeys.add(activeKey);
    const row = db.prepare('SELECT linked_keys_json FROM projects WHERE project_key = ?').get(activeKey);
    if (row) {
      try {
        for (const k of JSON.parse(row.linked_keys_json || '[]')) allowedKeys.add(k);
      } catch {}
    }
    for (const k of cfg?.linkedProjects?.[activeKey] || []) allowedKeys.add(k);
  }

  const isolatedKeys = new Set(cfg?.isolatedProjects || []);
  for (const r of db.prepare('SELECT project_key FROM projects WHERE isolated = 1').all()) {
    isolatedKeys.add(r.project_key);
  }

  return { scope: effScope, activeKey, allowedKeys, isolatedKeys };
}

function searchFilter(db, cfg, params) {
  const current = params.scope === 'chat' || params.scope === 'current';
  const uid = String(params.sessionUid || (current && params.activeSessionUid) || '').trim();
  const scope = current ? 'all' : params.scope;
  const anchor = uid || ((scope === 'project' || scope === 'linked') ? params.activeSessionUid : '');
  const filter = resolveProjectFilter(db, cfg, params.workspace || params.projectKey, scope, anchor);
  const scoped = filter.scope === 'project' || filter.scope === 'linked';
  return { ...filter, sessionUid: uid, blocked: (current && !uid) || (scoped && !filter.allowedKeys.size)
    || (!scoped && filter.scope !== 'all') };
}

function allowsProject(filter, key) {
  if (filter.scope === 'all') return !filter.isolatedKeys.has(key) || filter.activeKey === key;
  return filter.allowedKeys.has(key);
}

function makeSnippet(text, tokens, maxLen = 280) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  const lw = flat.toLowerCase();
  let bestIdx = -1;
  for (const tok of tokens) {
    const idx = lw.indexOf(stemToken(tok));
    if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) bestIdx = idx;
  }
  if (bestIdx === -1) return flat.slice(0, maxLen) + '…';
  const start = Math.max(0, bestIdx - Math.floor(maxLen * 0.35));
  const end = Math.min(flat.length, start + maxLen);
  return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}

function recencyMultiplier(iso, halfLifeDays = 30) {
  if (!iso) return 0.9;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 0.9;
  const ageDays = Math.max(0, (Date.now() - ms) / 86400e3);
  // Bounded mild decay: fresh = 1.18, 30d = 1.04, 180d+ = 0.90 (never buries exact old canon!)
  return 0.90 + 0.28 * Math.exp((-Math.LN2 * ageDays) / Math.max(1, halfLifeDays));
}

/**
 * Cross-IDE 4-layer hybrid search (Layer 1 FTS5 BM25+ with RU/EN stemming & AND->OR,
 * Layer 2 IDF Relation Graph boost, optional Chronicle cards & media_index hits,
 * strictWorkspace & 2-tier source/NDA isolation, recency decay, and min_score anti-noise cutoff).
 */
export function searchMemory(db, cfg, params = {}) {
  const t0 = Date.now();
  const query = String(params.query || '').trim();
  if (!query) {
    return { ok: true, elapsedMs: 0, mode: 'empty', hits: [], chronicleHits: [], mediaHits: [], notice: 'Empty query.' };
  }

  const tokens = tokenizeQuery(query);
  if (!tokens.length) {
    return { ok: true, elapsedMs: Date.now() - t0, mode: 'empty', hits: [], chronicleHits: [], mediaHits: [], notice: 'Query contained only stop-words or single characters.' };
  }

  const limit = Math.max(1, Math.min(30, Number(params.limit || cfg?.search?.defaultLimit || 8)));
  const minScore = params.minScore !== undefined ? Number(params.minScore) : Number(cfg?.search?.minScore ?? 0.12);
  const role = params.role && params.role !== 'all' ? String(params.role) : '';
  const includeSubagents = params.includeSubagents !== undefined
    ? Boolean(params.includeSubagents)
    : Boolean(cfg?.search?.includeSubagents);
  const sinceIso = parseSinceIso(params.since);
  const allowedSources = resolveAllowedSources(cfg, params.sources, params.excludeSources);

  if (allowedSources.size === 0) {
    return {
      ok: true,
      elapsedMs: Date.now() - t0,
      mode: 'blocked_sources',
      hits: [],
      chronicleHits: [],
      mediaHits: [],
      notice: 'All requested sources are disabled or excluded by config/filter.',
    };
  }

  const projFilter = searchFilter(db, cfg, params);
  if (projFilter.blocked) {
    return { ok: true, elapsedMs: Date.now() - t0, mode: 'blocked_project', scope: projFilter.scope,
      hits: [], chronicleHits: [], mediaHits: [], notice: 'No matching project or chat for the requested scope.' };
  }
  const sessionFilter = projFilter.sessionUid;
  const smartSearchOn = params.smartSearch !== undefined ? Boolean(params.smartSearch) : (cfg?.search?.smartSearch !== false);
  const graphEnabledOn = params.graphEnabled !== undefined ? Boolean(params.graphEnabled) : (cfg?.search?.graphEnabled !== false);
  const graphBoost = (graphEnabledOn && params.activeSessionUid) ? getGraphBoostMap(db, params.activeSessionUid) : new Map();

  const sourceList = [...allowedSources];
  const srcPlaceholders = sourceList.map(() => '?').join(',');

  const runFts = (expr, fetchLimit) => {
    const where = [`messages_fts MATCH ?`, `s.source IN (${srcPlaceholders})`];
    const args = [expr, ...sourceList];

    if (sessionFilter) {
      where.push('m.session_uid = ?');
      args.push(sessionFilter);
    }
    if (!includeSubagents) {
      where.push('s.is_subagent = 0');
    }
    if (role) {
      where.push('m.role = ?');
      args.push(role);
    }
    if (sinceIso) {
      where.push('m.created_at >= ?');
      args.push(sinceIso);
    }
    if ((projFilter.scope === 'project' || projFilter.scope === 'linked') && projFilter.allowedKeys.size > 0) {
      const keys = [...projFilter.allowedKeys];
      where.push(`s.project_key IN (${keys.map(() => '?').join(',')})`);
      args.push(...keys);
    }

    args.push(fetchLimit);
    const sql = `
      SELECT m.id, m.session_uid, m.turn_index, m.native_step, m.role, m.text, m.tool_summary, m.created_at,
             s.source, s.native_id, s.title, s.project_key, s.git_branch, s.last_activity_at,
             COALESCE(p.label, '') AS project_label, COALESCE(p.isolated, 0) AS isolated,
             bm25(messages_fts, 1.0, 2.2, 0.8) AS raw_bm25
      FROM messages_fts
      JOIN messages m ON m.id = messages_fts.rowid
      JOIN sessions s ON s.session_uid = m.session_uid
      LEFT JOIN projects p ON p.project_key = s.project_key
      WHERE ${where.join(' AND ')}
      ORDER BY raw_bm25 ASC
      LIMIT ?
    `;
    try {
      return db.prepare(sql).all(...args);
    } catch {
      return [];
    }
  };

  let mode = smartSearchOn ? 'fts5_and' : 'fts5_exact';
  let rows = runFts(buildFtsExpr(tokens, 'AND', smartSearchOn), limit * 5);
  if (smartSearchOn && rows.length < Math.min(3, limit) && tokens.length > 1) {
    const orRows = runFts(buildFtsExpr(tokens, 'OR', true), limit * 6);
    const seenIds = new Set(rows.map((r) => r.id));
    for (const r of orRows) {
      if (!seenIds.has(r.id)) {
        seenIds.add(r.id);
        rows.push(r);
      }
    }
    mode = rows.length ? 'fts5_and_or' : 'fts5_none';
  }

  // Filter isolated NDA projects when scope="all"
  rows = rows.filter((r) => {
    if (projFilter.scope === 'all' && (r.isolated === 1 || projFilter.isolatedKeys.has(r.project_key))) {
      return projFilter.activeKey && r.project_key === projFilter.activeKey;
    }
    return true;
  });

  const halfLife = Number(cfg?.search?.recencyHalfLifeDays || 30);
  const scored = [];
  for (const r of rows) {
    // SQLite bm25() returns negative numbers (more negative = better match).
    // Note: in tiny corpora (e.g. a brand-new DB or single-session search where df > N/2),
    // FTS5 BM25 magnitude collapses toward 0 — preserve rank via token coverage floor.
    const mag = Math.max(0, -Number(r.raw_bm25 || 0));
    const bm25Norm = mag > 0 ? mag / (mag + 2.5) : 0;

    // Token coverage bonus so multi-word OR partial hits don't outrank strong hits
    const hay = `${r.title} ${r.text} ${r.tool_summary || ''}`.toLowerCase();
    let matched = 0;
    for (const tok of tokens) {
      if (hay.includes(tok) || hay.includes(stemToken(tok))) matched++;
    }
    const coverage = matched / tokens.length;
    let score = Math.max(bm25Norm, coverage * 0.32) * (0.45 + 0.55 * coverage);

    // Recency mild decay + same-project boost + graph boost
    score *= recencyMultiplier(r.created_at || r.last_activity_at, halfLife);
    if (projFilter.activeKey && r.project_key === projFilter.activeKey) score *= 1.15;
    const gBoost = graphBoost.get(r.session_uid) || 1.0;
    score *= gBoost;

    if (score < minScore) continue;
    scored.push({
      sessionUid: r.session_uid,
      source: r.source,
      nativeId: r.native_id,
      title: r.title || r.native_id,
      projectKey: r.project_key || '',
      projectLabel: r.project_label || '',
      gitBranch: r.git_branch || '',
      turnIndex: r.turn_index,
      nativeStep: r.native_step,
      role: r.role,
      createdAt: r.created_at || r.last_activity_at || '',
      toolSummary: r.tool_summary || '',
      snippet: makeSnippet(r.text, tokens, 280),
      score: Number(score.toFixed(3)),
      coverage: Number(coverage.toFixed(2)),
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Deduplicate excessive hits from the same session (max 2 turns/session unless searching 1 session)
  const hits = [];
  const perSess = new Map();
  const maxPerSess = sessionFilter ? limit : 2;
  for (const h of scored) {
    const c = perSess.get(h.sessionUid) || 0;
    if (c >= maxPerSess) continue;
    perSess.set(h.sessionUid, c + 1);
    hits.push(h);
    if (hits.length >= limit) break;
  }

  // Optional Chronicle card search
  let chronicleHits = [];
  if (params.includeChronicle !== false) {
    try {
      const cExpr = buildFtsExpr(tokens, tokens.length > 2 ? 'OR' : 'AND');
      const callerSess = sessionFilter;
      const cRows = db.prepare(`
        SELECT t.topic_id, t.project_key, t.kind, t.module_tag, t.title, t.state,
               t.epistemic_status, t.layer2_summary, t.last_source, t.scope_session_uid, t.updated_at,
               COALESCE(p.isolated, 0) AS isolated,
               bm25(chronicle_fts, 2.5, 1.5, 1.0, 0.8) AS raw_bm25
        FROM chronicle_fts
        JOIN chronicle_topics t ON t.rowid = chronicle_fts.rowid
        LEFT JOIN projects p ON p.project_key = t.project_key
        WHERE chronicle_fts MATCH ?
        ORDER BY raw_bm25 ASC
        LIMIT 16
      `).all(cExpr);
      chronicleHits = cRows
        .filter((c) => {
          const cs = String(c.scope_session_uid || '').trim();
          if (cs && cs !== callerSess) return false;
          if (sessionFilter && cs !== sessionFilter) return false;
          return allowsProject(projFilter, c.project_key);
        })
        .slice(0, 4)
        .map((c) => ({
          topicId: c.topic_id,
          projectKey: c.project_key,
          kind: c.kind,
          moduleTag: c.module_tag,
          title: c.title,
          state: c.state,
          epistemicStatus: c.epistemic_status,
          summary: c.layer2_summary.slice(0, 220),
          lastSource: c.last_source,
          updatedAt: c.updated_at,
          linkedTopics: [],
        }));
      if (chronicleHits.length) {
        const allowed = (projFilter.scope === 'project' || projFilter.scope === 'linked') && projFilter.allowedKeys.size
          ? projFilter.allowedKeys
          : null;
        const exp = expandLinkedTopics(db, chronicleHits.map((h) => h.topicId), { allowedKeys: allowed });
        const scopeCheckStmt = db.prepare('SELECT scope_session_uid, project_key FROM chronicle_topics WHERE topic_id = ?');
        for (const h of chronicleHits) {
          const rels = (exp.bySeed.get(h.topicId) || [])
            .filter((x) => {
              const sr = scopeCheckStmt.get(x.topicId);
              const rs = String(sr?.scope_session_uid || '').trim();
              return sr && allowsProject(projFilter, sr.project_key)
                && (sessionFilter ? rs === sessionFilter : !rs || rs === callerSess);
            })
            .slice(0, 3);
          h.linkedTopics = rels.map((x) => ({ topicId: x.topicId, title: x.title, relation: x.relation, state: x.state }));
          const supBy = rels.find((x) => x.relation === 'supersedes' && x.direction === 'in');
          if (supBy) h.supersededByActive = { topicId: supBy.topicId, title: supBy.title };
        }
      }
    } catch {}
  }

  // Optional lazy media L0 search
  let mediaHits = [];
  if (params.includeMedia !== false) {
    const like = `%${tokens[0]}%`;
    try {
      const mRows = db.prepare(`
        SELECT sha256, kind, file_name, file_path, l0_summary, status, project_key, updated_at
        FROM media_index
        WHERE (LOWER(file_name) LIKE LOWER(?) OR LOWER(l0_summary) LIKE LOWER(?))
          AND (? = '' OR EXISTS (
            SELECT 1 FROM json_each(CASE WHEN json_valid(source_anchors_json) THEN source_anchors_json ELSE '[]' END)
            WHERE json_extract(value, '$.sessionUid') = ?
          ))
        ORDER BY updated_at DESC
        LIMIT 4
      `).all(like, like, sessionFilter, sessionFilter);
      mediaHits = mRows.filter(m => allowsProject(projFilter, m.project_key));
    } catch {}
  }

  return {
    ok: true,
    elapsedMs: Date.now() - t0,
    mode,
    scope: projFilter.scope,
    activeProjectKey: projFilter.activeKey,
    sources: sourceList,
    layers: {
      bm25: smartSearchOn,
      graph: graphEnabledOn,
      vector: false,
      rerank: false,
    },
    hits,
    chronicleHits,
    mediaHits,
    notice: hits.length === 0 && chronicleHits.length === 0 && mediaHits.length === 0
      ? `No confident matches above minScore=${minScore}. Try scope="all" or broaden query/sources.`
      : '',
  };
}

/**
 * Full 4-layer async search (FTS5+ BM25+, Relation Graph, optional local ONNX Vector RRF,
 * and optional 1-call Gemini Decision precision rerank over top 12 hits).
 */
export async function searchMemoryEnhanced(db, cfg, params = {}) {
  const t0 = Date.now();
  const base = searchMemory(db, cfg, params);
  if (!base.ok || base.mode === 'empty' || base.mode === 'blocked_sources' || base.mode === 'blocked_project') return base;

  const query = String(params.query || '').trim();
  const limit = Math.max(1, Math.min(30, Number(params.limit || cfg?.search?.defaultLimit || 8)));
  const allowedSources = resolveAllowedSources(cfg, params.sources, params.excludeSources);
  const projFilter = searchFilter(db, cfg, params);
  const sessionFilter = projFilter.sessionUid;
  const roleFilter = params.role && params.role !== 'all' ? String(params.role) : '';
  const vectorOn = params.vectorEnabled !== undefined ? Boolean(params.vectorEnabled) : Boolean(cfg?.search?.vectorEnabled);
  const rerankOn = params.rerankEnabled !== undefined ? Boolean(params.rerankEnabled) : Boolean(cfg?.search?.rerankEnabled);
  const embeddingProvider = normalizeEmbeddingProvider(params.embeddingProvider || cfg?.search?.embeddingProvider);
  const ollamaEmbedModel = String(params.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3').trim();
  const geminiEmbedModel = String(params.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001').trim();
  const rerankEngine = normalizeRerankEngine(params.rerankEngine || cfg?.search?.rerankEngine);

  let hits = Array.isArray(base.hits) ? [...base.hits] : [];
  let chronicleHits = Array.isArray(base.chronicleHits) ? [...base.chronicleHits] : [];
  let vectorUsed = false;
  let cardVectorUsed = false;
  let rerankUsed = false;

  // Layer 3: Semantic Vector RRF fusion over BOTH chats (`vector_docs`) AND Chronicle cards (`card_vectors`)
  // (ONNX CPU / Ollama GPU / Gemini Embedding API). Single query embedding reused across both indexes!
  if (vectorOn && query.length >= 2) {
    try {
      const vDbPath = params.vectorsDbPath || getPaths().vectorsDbPath;
      const allowedProjectKeys = (projFilter.scope === 'project' || projFilter.scope === 'linked') ? projFilter.allowedKeys : null;
      const scopeBlocked = allowedSources?.size === 0 || allowedProjectKeys?.size === 0;
      const modelProfile = normalizeVectorProfile(params.vectorModel || cfg?.search?.vectorModel);
      const embOpts = {
        embeddingProvider,
        modelProfile,
        ollamaEmbedModel,
        geminiEmbedModel,
        vectorsDbPath: vDbPath,
        runtimeDir: params.runtimeDir,
        fetchImpl: params.fetchImpl,
        providersOverride: params.providersOverride,
      };
      const embSpec = resolveEmbeddingModelKey(embOpts);

      if (!scopeBlocked && vDbPath && fs.existsSync(vDbPath)) {
        const modelStats = listVectorModelStats(vDbPath, embSpec.modelKey);
        const wantCards = params.includeChronicle !== false && modelStats.activeCards > 0;
        const wantDocs = modelStats.activeChunks > 0;
        const embedded = (wantDocs || wantCards) ? await embedQueryVector(query, embOpts) : null;
        const queryVector = embedded?.ok ? embedded.vector : null;

        if (queryVector && wantDocs) {
          // 3A. Semantic chat chunk retrieval
          const vecRes = await searchVectorsLocal({
            ...embOpts,
            query,
            queryVector,
            allowedSources,
            allowedProjectKeys,
            isolatedKeys: projFilter.scope === 'all' ? projFilter.isolatedKeys : null,
            activeProjectKey: projFilter.activeKey,
            sessionUid: sessionFilter,
            role: roleFilter,
            includeSubagents: Boolean(params.includeSubagents ?? cfg?.search?.includeSubagents),
            limit: Math.max(10, limit),
          });
          if (vecRes?.ok && vecRes.available && Array.isArray(vecRes.results) && vecRes.results.length) {
            vectorUsed = true;
            const RRF_K = 40;
            const fused = new Map();
            const keyOf = (item) => (sessionFilter ? `${item.sessionUid}#${item.turnIndex}` : item.sessionUid);
            hits.forEach((h, i) => {
              fused.set(keyOf(h), { item: { ...h }, rrf: 1 / (RRF_K + i + 1) });
            });
            // Vector docs can predate a project move or session deletion. Check the
            // authoritative row before a candidate can be sent to the reranker.
            const checkSession = db.prepare('SELECT source, project_key, is_subagent FROM sessions WHERE session_uid = ?');
            vecRes.results.forEach((v, i) => {
              const live = checkSession.get(v.sessionUid);
              if (!live || live.source !== v.source || (live.project_key || '') !== v.projectKey ||
                  !allowsProject(projFilter, live.project_key) ||
                  (live.is_subagent && !(params.includeSubagents ?? cfg?.search?.includeSubagents))) return;
              const k = keyOf(v);
              const prev = fused.get(k);
              if (prev) {
                prev.rrf += 1.15 / (RRF_K + i + 1);
                prev.item.semanticBoost = true;
                prev.item.cosine = v.cosine;
              } else {
                fused.set(k, { item: { ...v, semanticBoost: true }, rrf: 0.95 / (RRF_K + i + 1) });
              }
            });
            hits = [...fused.values()]
              .sort((a, b) => b.rrf - a.rrf)
              .slice(0, Math.max(limit, 12))
              .map((x) => x.item);
          }
        }

        if (queryVector && wantCards) {
          // 3B. Semantic Chronicle card retrieval (so synonyms like "мыло" find "email" cards)
          try {
            const callerSess = sessionFilter;
            const eligibleCards = db.prepare(`
              SELECT topic_id, project_key, kind, module_tag, title, state,
                     epistemic_status, layer2_summary, layer3_json, last_source,
                     scope_session_uid, updated_at
              FROM chronicle_topics
              WHERE state NOT IN ('superseded_archived', 'rejected_obsolete')
            `).all().filter((c) => {
              const cs = String(c.scope_session_uid || '').trim();
              if (cs && cs !== callerSess) return false;
              if (sessionFilter && cs !== sessionFilter) return false;
              return allowsProject(projFilter, c.project_key);
            });
            const cardVecRes = searchCardVectorsLocal({
              vectorsDbPath: vDbPath,
              queryVector,
              embSpec,
              rows: eligibleCards,
              limit: Math.min(8, Math.max(4, limit)),
            });
            if (cardVecRes.available && cardVecRes.results.length) {
              vectorUsed = true;
              cardVectorUsed = true;
              const RRF_K = 40;
              const fusedCards = new Map();
              chronicleHits.forEach((h, i) => {
                fusedCards.set(h.topicId, { item: { ...h }, rrf: 1 / (RRF_K + i + 1) });
              });
              const addedSemanticIds = [];
              cardVecRes.results.forEach(({ row: c, cosine }, i) => {
                const cosRounded = Number(cosine.toFixed(4));
                const prev = fusedCards.get(c.topic_id);
                if (prev) {
                  prev.rrf += 1.15 / (RRF_K + i + 1);
                  prev.item.semanticBoost = true;
                  prev.item.cosine = cosRounded;
                } else {
                  addedSemanticIds.push(c.topic_id);
                  fusedCards.set(c.topic_id, {
                    item: {
                      topicId: c.topic_id,
                      projectKey: c.project_key,
                      kind: c.kind,
                      moduleTag: c.module_tag,
                      title: c.title,
                      state: c.state,
                      epistemicStatus: c.epistemic_status,
                      summary: String(c.layer2_summary || '').slice(0, 220),
                      lastSource: c.last_source,
                      updatedAt: c.updated_at,
                      cosine: cosRounded,
                      semanticBoost: true,
                      linkedTopics: [],
                    },
                    rrf: 0.95 / (RRF_K + i + 1),
                  });
                }
              });
              const maxCards = Math.min(6, Math.max(4, limit));
              chronicleHits = [...fusedCards.values()]
                .sort((a, b) => b.rrf - a.rrf)
                .slice(0, maxCards)
                .map((x) => x.item);
              if (addedSemanticIds.length) {
                const allowedKeys = (projFilter.scope === 'project' || projFilter.scope === 'linked') && projFilter.allowedKeys.size
                  ? projFilter.allowedKeys
                  : null;
                const exp = expandLinkedTopics(db, chronicleHits.map((h) => h.topicId), { allowedKeys });
                const scopeCheckStmt = db.prepare('SELECT scope_session_uid, project_key FROM chronicle_topics WHERE topic_id = ?');
                for (const h of chronicleHits) {
                  if (h.linkedTopics?.length) continue;
                  const rels = (exp.bySeed.get(h.topicId) || [])
                    .filter((x) => {
                      const sr = scopeCheckStmt.get(x.topicId);
                      const rs = String(sr?.scope_session_uid || '').trim();
                      return sr && allowsProject(projFilter, sr.project_key)
                        && (sessionFilter ? rs === sessionFilter : !rs || rs === callerSess);
                    })
                    .slice(0, 3);
                  h.linkedTopics = rels.map((x) => ({ topicId: x.topicId, title: x.title, relation: x.relation, state: x.state }));
                  const supBy = rels.find((x) => x.relation === 'supersedes' && x.direction === 'in');
                  if (supBy) h.supersededByActive = { topicId: supBy.topicId, title: supBy.title };
                }
              }
            }
          } catch {}
        }
      }
    } catch {}
  }

  // Layer 4: Optional precision rerank over top 12 hits (Gemini Decision / Ollama / API LLM)
  if (rerankOn && hits.length >= 2) {
    try {
      const rr = await rerankSearchHits(cfg, {
        query,
        hits,
        limit,
        maxCandidates: 12,
        rerankEngine,
        fetchImpl: params.fetchImpl,
        providersOverride: params.providersOverride,
      });
      if (rr?.ok && Array.isArray(rr.hits)) {
        rerankUsed = true;
        hits = rr.hits.map((h) => ({ ...h, reranked: true, rerankEngine: rr.engine || rerankEngine }));
      } else {
        hits = hits.slice(0, limit);
      }
    } catch {
      hits = hits.slice(0, limit);
    }
  } else {
    hits = hits.slice(0, limit);
  }

  const hasAny = hits.length > 0 || chronicleHits.length > 0 || (base.mediaHits || []).length > 0;
  return {
    ...base,
    elapsedMs: Date.now() - t0,
    layers: {
      ...(base.layers || {}),
      vector: vectorUsed,
      cardVector: cardVectorUsed,
      embeddingProvider: vectorUsed ? embeddingProvider : '',
      rerank: rerankUsed,
      rerankEngine: rerankUsed ? rerankEngine : '',
    },
    hits,
    chronicleHits,
    notice: hasAny ? '' : base.notice,
  };
}

export function readSessionTurns(db, cfg, params = {}) {
  const sessionUid = String(params.sessionUid || '').trim();
  if (!sessionUid) return { ok: false, error: 'sessionUid is required (e.g. "agy:<uuid>" or "codex:<uuid>").' };

  const sess = db.prepare(`
    SELECT s.*, COALESCE(p.label, '') AS project_label
    FROM sessions s LEFT JOIN projects p ON p.project_key = s.project_key
    WHERE s.session_uid = ? OR s.native_id = ?
    LIMIT 1
  `).get(sessionUid, sessionUid);

  if (!sess) return { ok: false, error: `Session not found: ${sessionUid}` };

  const enabled = new Set((cfg?.enabledSources || ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge']).map((s) => s.toLowerCase()));
  if (cfg?.knowledge?.enabled !== false) enabled.add('knowledge');
  if (!enabled.has(sess.source)) {
    return { ok: false, error: `Source "${sess.source}" is disabled in crossmem config.` };
  }

  const from = Math.max(0, Number(params.turnFrom ?? 0));
  const to = params.turnTo !== undefined ? Math.max(from, Number(params.turnTo)) : from + 11;
  const maxChars = Math.max(500, Math.min(48000, Number(params.maxChars || 12000)));

  const rows = db.prepare(`
    SELECT turn_index, native_step, role, text, tool_summary, created_at
    FROM messages
    WHERE session_uid = ? AND turn_index >= ? AND turn_index <= ?
    ORDER BY turn_index ASC
    LIMIT 60
  `).all(sess.session_uid, from, to);

  let used = 0;
  let truncated = false;
  const turns = [];
  for (const r of rows) {
    const budget = maxChars - used;
    if (budget <= 80) { truncated = true; break; }
    let text = r.text;
    if (text.length > budget) {
      text = text.slice(0, budget) + '… [clipped]';
      truncated = true;
    }
    used += text.length;
    turns.push({
      turnIndex: r.turn_index,
      nativeStep: r.native_step,
      role: r.role,
      createdAt: r.created_at,
      toolSummary: r.tool_summary || '',
      text,
    });
  }

  return {
    ok: true,
    session: {
      sessionUid: sess.session_uid,
      source: sess.source,
      title: sess.title,
      projectKey: sess.project_key,
      projectLabel: sess.project_label,
      gitBranch: sess.git_branch,
      totalTurns: sess.turn_count,
      lastActivityAt: sess.last_activity_at,
    },
    range: { from, to, returned: turns.length, truncated },
    turns,
  };
}
