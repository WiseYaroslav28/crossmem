import fs from 'node:fs';
import path from 'node:path';
import { OPEN_STATES } from './chronicle.js';
import { getPaths } from './config.js';
import { getLinkedProjectGroupKeys } from './projects.js';

const DEFAULT_IDLE_INTERVAL_MS = 6 * 3600_000;

function safeJson(raw, fallback) {
  try {
    const parsed = JSON.parse(raw || '');
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function normTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim();
}

function tokenSet(raw) {
  const words = String(raw || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .match(/[\p{L}\d]{4,}/gu) || [];
  return new Set(words);
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function extractCanonFactTexts(l3) {
  const facts = Array.isArray(l3?.canonFacts) ? l3.canonFacts : [];
  return facts.map((f) => String(f?.text || f || '').trim()).filter(Boolean);
}

function findProjectWorkspaceDirs(db, projectKey, overrideRoot = '') {
  const dirs = [];
  if (overrideRoot && path.isAbsolute(overrideRoot)) dirs.push(overrideRoot);
  if (db && projectKey) {
    try {
      const keys = getLinkedProjectGroupKeys(db, projectKey);
      const ph = keys.map(() => '?').join(',');
      const rows = db.prepare(`SELECT canonical_paths_json FROM projects WHERE project_key IN (${ph})`).all(...keys);
      for (const r of rows) {
        const arr = safeJson(r?.canonical_paths_json, []);
        if (Array.isArray(arr)) {
          for (const p of arr) if (typeof p === 'string' && path.isAbsolute(p)) dirs.push(p);
        }
      }
    } catch {}
  }
  const existing = [];
  const seen = new Set();
  for (const d of dirs) {
    const norm = path.resolve(d);
    if (seen.has(norm)) continue;
    try {
      if (fs.existsSync(norm) && fs.statSync(norm).isDirectory()) {
        seen.add(norm);
        existing.push(norm);
      }
    } catch {}
  }
  return existing;
}

function listSubdirs(root) {
  const out = [];
  try {
    for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      if (ent.name.startsWith('.') || /^(?:node_modules|dist|build|coverage|tmp|vendor)$/i.test(ent.name)) continue;
      const full = path.join(root, ent.name);
      try { if (fs.statSync(full).isDirectory()) out.push(full); } catch {}
      if (out.length >= 16) break;
    }
  } catch {}
  return out;
}

function findMissingLinkedFiles(files, workspaceDirs, subdirCache = new Map()) {
  if (!Array.isArray(files) || !files.length || !workspaceDirs.length) return [];
  const missing = [];
  for (const raw of files) {
    const clean = String(raw || '').trim();
    const norm = clean.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!norm || /^[a-z]+:\/\//i.test(norm) || path.isAbsolute(clean) || !norm.includes('/')) continue;
    const base = norm.split('/').pop() || '';
    const hasExt = /\.[a-z0-9]{1,8}$/i.test(base) || /^(?:dockerfile|makefile|procfile)$/i.test(base);
    if (!hasExt) continue;
    const withoutPrefix = norm.slice(norm.indexOf('/') + 1);
    const found = workspaceDirs.some((root) => {
      try {
        if (fs.existsSync(path.resolve(root, norm))) return true;
        if (!subdirCache.has(root)) subdirCache.set(root, listSubdirs(root));
        const subs = subdirCache.get(root);
        if (subs.some((sub) => fs.existsSync(path.resolve(sub, norm)))) return true;
        if (withoutPrefix && (fs.existsSync(path.resolve(root, withoutPrefix))
          || subs.some((sub) => fs.existsSync(path.resolve(sub, withoutPrefix))))) return true;
        const parent = path.dirname(root);
        if (parent && parent !== root && fs.existsSync(path.resolve(parent, norm))) return true;
      } catch {}
      return false;
    });
    if (!found) missing.push(clean);
  }
  return missing;
}

/**
 * Background "Sleep / Auto-Dream" Memory Consolidation Pass.
 * Deterministic-first, non-destructive (preserves history via `superseded_archived` + `superseded_by`),
 * and strictly never mutates human-pinned (`pinned = 1`) cards.
 *
 * Passes:
 *   1. Stale checkpoint handoff hygiene (open unpinned checkpoints older than `staleHandoffHours` or superseded in same session).
 *   2. Orphaned `supersedes` link reconciliation (target card still open despite an active `supersedes` edge).
 *   3. Exact-title same-project duplicate consolidation (merges unique canon facts & files into the richer/newer card)
 *      + near-duplicate candidate detection for review (never blindly auto-merged by regex/scripts).
 *   4. Deterministic disk audit of `linked_files` on open cards (reports missing/renamed paths without deleting history).
 */
export function runChronicleConsolidation(db, cfg = null, opts = {}) {
  const t0 = Date.now();
  const dryRun = Boolean(opts.dryRun);
  const nowMs = Number(opts.nowMs || Date.now());
  const nowIso = new Date(nowMs).toISOString();
  const staleHandoffHours = Math.max(1, Number(opts.staleHandoffHours ?? 24));
  const staleHandoffCutoffMs = nowMs - staleHandoffHours * 3600_000;
  const maxMerges = Math.max(1, Math.min(100, Number(opts.maxMerges ?? 20)));
  const projectKey = String(opts.projectKey || '').trim();

  const where = [];
  const params = [];
  if (projectKey) {
    const keys = getLinkedProjectGroupKeys(db, projectKey);
    where.push(`project_key IN (${keys.map(() => '?').join(',')})`);
    params.push(...keys);
  }

  const allRows = db.prepare(`
    SELECT topic_id, project_key, kind, title, module_tag, state, superseded_by,
           epistemic_status, pinned, layer2_summary, layer3_json, linked_files_json,
           last_session_uid, scope_session_uid, created_at, updated_at
    FROM chronicle_topics
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY updated_at DESC, topic_id ASC
  `).all(...params);

  const rowById = new Map(allRows.map((r) => [r.topic_id, r]));
  const openRows = allRows.filter((r) => OPEN_STATES.has(r.state));
  const archivedNow = new Set();
  const actions = [];

  const markSuperseded = db.prepare(
    `UPDATE chronicle_topics SET state = 'superseded_archived', superseded_by = ?, updated_at = ? WHERE topic_id = ? AND pinned = 0`
  );
  const updateSurvivor = db.prepare(
    `UPDATE chronicle_topics SET layer3_json = ?, linked_files_json = ?, updated_at = ? WHERE topic_id = ?`
  );

  // Pass 1: Stale open checkpoint handoffs (unpinned only)
  const handoffsBySession = new Map();
  let archivedStaleHandoffs = 0;
  for (const r of openRows) {
    if (r.kind !== 'handoff' || Number(r.pinned || 0) === 1) continue;
    const l3 = safeJson(r.layer3_json, {});
    if (l3?.checkpoint !== true) continue;
    const sid = String(r.last_session_uid || '');
    const updMs = Date.parse(r.updated_at || '') || 0;
    const prevNewer = sid ? handoffsBySession.get(sid) : null;
    if (prevNewer) {
      archivedStaleHandoffs++;
      archivedNow.add(r.topic_id);
      actions.push({ pass: 'stale_handoff', topicId: r.topic_id, supersededBy: prevNewer.topic_id, reason: 'newer_checkpoint_same_session' });
      if (!dryRun) markSuperseded.run(prevNewer.topic_id, nowIso, r.topic_id);
      continue;
    }
    if (sid) handoffsBySession.set(sid, r);
    if (updMs > 0 && updMs < staleHandoffCutoffMs) {
      archivedStaleHandoffs++;
      archivedNow.add(r.topic_id);
      actions.push({ pass: 'stale_handoff', topicId: r.topic_id, supersededBy: null, reason: `older_than_${staleHandoffHours}h` });
      if (!dryRun) markSuperseded.run(null, nowIso, r.topic_id);
    }
  }

  // Pass 2: Reconcile orphaned `supersedes` links where target is still open & unpinned
  let reconciledSuperseded = 0;
  try {
    const supLinks = db.prepare(`SELECT from_topic_id, to_topic_id FROM chronicle_links WHERE relation = 'supersedes'`).all();
    for (const link of supLinks) {
      const fromRow = rowById.get(link.from_topic_id);
      const toRow = rowById.get(link.to_topic_id);
      if (!fromRow || !toRow) continue;
      if (archivedNow.has(toRow.topic_id) || !OPEN_STATES.has(toRow.state) || Number(toRow.pinned || 0) === 1) continue;
      if (fromRow.state === 'rejected_obsolete' || fromRow.state === 'superseded_archived') continue;
      reconciledSuperseded++;
      archivedNow.add(toRow.topic_id);
      actions.push({ pass: 'reconcile_supersedes', topicId: toRow.topic_id, supersededBy: fromRow.topic_id, reason: 'supersedes_link_target_still_open' });
      if (!dryRun) markSuperseded.run(fromRow.topic_id, nowIso, toRow.topic_id);
    }
  } catch {}

  // Pass 3: Exact-title duplicate consolidation + near-duplicate detection (same project & scope, unpinned)
  let mergedExactDuplicates = 0;
  const nearDuplicates = [];
  const byBucket = new Map();
  for (const r of openRows) {
    if (archivedNow.has(r.topic_id) || r.kind === 'handoff') continue;
    const scopeKey = `${r.project_key}|${r.scope_session_uid || ''}`;
    if (!byBucket.has(scopeKey)) byBucket.set(scopeKey, []);
    byBucket.get(scopeKey).push(r);
  }

  for (const bucket of byBucket.values()) {
    // 3a. Exact normalized title duplicates (same kind)
    const byExactTitle = new Map();
    for (const r of bucket) {
      const nk = normTitleKey(r.title);
      if (nk.length < 8) continue;
      const key = `${r.kind}|${nk}`;
      if (!byExactTitle.has(key)) byExactTitle.set(key, []);
      byExactTitle.get(key).push(r);
    }
    for (const group of byExactTitle.values()) {
      if (group.length < 2 || mergedExactDuplicates >= maxMerges) continue;
      // Pick best survivor: pinned first, then more canonFacts, then newest updated_at
      const ranked = [...group].sort((a, b) => {
        const pinDiff = Number(b.pinned || 0) - Number(a.pinned || 0);
        if (pinDiff) return pinDiff;
        const fa = extractCanonFactTexts(safeJson(a.layer3_json, {})).length;
        const fb = extractCanonFactTexts(safeJson(b.layer3_json, {})).length;
        if (fb !== fa) return fb - fa;
        return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
      });
      const survivor = ranked[0];
      const survL3 = safeJson(survivor.layer3_json, {});
      const survFacts = Array.isArray(survL3.canonFacts) ? [...survL3.canonFacts] : [];
      const survFactNorms = new Set(survFacts.map((f) => normTitleKey(f?.text || f)));
      const survFiles = new Set(safeJson(survivor.linked_files_json, []));
      let survivorTouched = false;

      for (const dup of ranked.slice(1)) {
        if (Number(dup.pinned || 0) === 1 || mergedExactDuplicates >= maxMerges) continue;
        const dupL3 = safeJson(dup.layer3_json, {});
        for (const f of Array.isArray(dupL3.canonFacts) ? dupL3.canonFacts : []) {
          const txt = String(f?.text || f || '').trim();
          const fn = normTitleKey(txt);
          if (txt && fn && !survFactNorms.has(fn)) {
            survFactNorms.add(fn);
            survFacts.push({ id: `F${survFacts.length + 1}`, text: txt, steps: Array.isArray(f?.steps) ? f.steps : [] });
            survivorTouched = true;
          }
        }
        for (const file of safeJson(dup.linked_files_json, [])) {
          if (file && !survFiles.has(file)) {
            survFiles.add(file);
            survivorTouched = true;
          }
        }
        mergedExactDuplicates++;
        archivedNow.add(dup.topic_id);
        actions.push({ pass: 'merge_exact_duplicate', topicId: dup.topic_id, supersededBy: survivor.topic_id, title: survivor.title });
        if (!dryRun) markSuperseded.run(survivor.topic_id, nowIso, dup.topic_id);
      }
      if (survivorTouched && !dryRun) {
        survL3.canonFacts = survFacts;
        updateSurvivor.run(JSON.stringify(survL3), JSON.stringify([...survFiles]), nowIso, survivor.topic_id);
      }
    }

    // 3b. Near-duplicate detection (advisory only — never blindly auto-merged by script!)
    const activeInBucket = bucket.filter((r) => !archivedNow.has(r.topic_id)).slice(0, 80);
    const prepped = activeInBucket.map((r) => ({
      row: r,
      titleToks: tokenSet(r.title),
      bodyToks: tokenSet(`${r.layer2_summary || ''} ${extractCanonFactTexts(safeJson(r.layer3_json, {})).join(' ')}`),
    }));
    for (let i = 0; i < prepped.length && nearDuplicates.length < 25; i++) {
      for (let j = i + 1; j < prepped.length && nearDuplicates.length < 25; j++) {
        const a = prepped[i], b = prepped[j];
        if (a.titleToks.size < 3 || b.titleToks.size < 3) continue;
        const tSim = jaccard(a.titleToks, b.titleToks);
        if (tSim < 0.72) continue;
        const bSim = jaccard(a.bodyToks, b.bodyToks);
        if (bSim >= 0.45) {
          nearDuplicates.push({
            topicA: a.row.topic_id,
            titleA: a.row.title,
            topicB: b.row.topic_id,
            titleB: b.row.title,
            titleOverlap: Number(tSim.toFixed(2)),
            bodyOverlap: Number(bSim.toFixed(2)),
          });
        }
      }
    }
  }

  // Pass 4: Deterministic disk audit for missing `linked_files` on open cards
  const missingFiles = [];
  const wsCache = new Map();
  for (const r of openRows) {
    if (archivedNow.has(r.topic_id)) continue;
    const files = safeJson(r.linked_files_json, []);
    if (!Array.isArray(files) || !files.length) continue;
    const pk = String(r.project_key || '');
    if (!wsCache.has(pk)) {
      wsCache.set(pk, findProjectWorkspaceDirs(db, pk, opts.workspaceRoot || ''));
    }
    const wsDirs = wsCache.get(pk);
    if (!wsDirs.length) continue;
    const miss = findMissingLinkedFiles(files, wsDirs);
    if (miss.length) {
      missingFiles.push({ topicId: r.topic_id, projectKey: pk, title: r.title, missing: miss });
    }
  }

  const changedCount = archivedStaleHandoffs + reconciledSuperseded + mergedExactDuplicates;
  return {
    ok: true,
    dryRun,
    elapsedMs: Date.now() - t0,
    changed: !dryRun && changedCount > 0,
    stats: {
      scannedCards: allRows.length,
      openCards: openRows.length,
      archivedStaleHandoffs,
      reconciledSuperseded,
      mergedExactDuplicates,
      nearDuplicateCount: nearDuplicates.length,
      cardsWithMissingFiles: missingFiles.length,
    },
    actions,
    nearDuplicates,
    missingFiles: missingFiles.slice(0, 40),
  };
}

export function shouldRunIdleConsolidation(locksDir = getPaths().locksDir, intervalMs = DEFAULT_IDLE_INTERVAL_MS, nowMs = Date.now()) {
  try {
    const file = path.join(locksDir, 'sleep-consolidation.json');
    if (!fs.existsSync(file)) return true;
    const j = JSON.parse(fs.readFileSync(file, 'utf8') || '{}');
    const last = Number(j?.lastRunAt || 0);
    return !Number.isFinite(last) || (nowMs - last) >= intervalMs;
  } catch {
    return true;
  }
}

export function recordConsolidationRun(locksDir = getPaths().locksDir, report = {}) {
  try {
    fs.mkdirSync(locksDir, { recursive: true });
    const file = path.join(locksDir, 'sleep-consolidation.json');
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({
      lastRunAt: Date.now(),
      lastRunIso: new Date().toISOString(),
      stats: report?.stats || {},
    }, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch {}
}
