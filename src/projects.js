import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, saveConfig } from './config.js';
import { upsertProject } from './db.js';
import { resolveProjectKey } from './project_key.js';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function safeDecodeUri(str) {
  if (!str || typeof str !== 'string' || !str.includes('%')) return String(str || '');
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function normalizeFsPathSafe(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let clean = raw.trim();
  if (/^file:\/\//i.test(clean)) {
    clean = safeDecodeUri(clean.replace(/^file:\/\/\/?/i, ''));
    if (process.platform !== 'win32' && !clean.startsWith('/') && !/^[a-z]:[\\/]/i.test(clean)) {
      clean = '/' + clean;
    }
  } else if (clean.includes('%')) {
    clean = safeDecodeUri(clean);
  }
  clean = clean.replace(/^(\\\\\?\\|\/\/\?\/)/, '');
  clean = clean.replace(/\\/g, '/').replace(/\/+$/, '');
  if (process.platform === 'win32' || /^[a-z]:\//i.test(clean)) {
    clean = clean.toLowerCase();
  }
  return clean;
}

/**
 * Detects temporary / projectless Codex scratch folders & test bench dirs
 * (e.g. `.../Documents/Codex/2026-12-04/new-chat-2`, `.../Documents/Codex/2026-11-03/<uuid>`,
 *  `.../AppData/Local/Temp/crossmem-*`) so they NEVER pollute the project list.
 */
export function isEphemeralCodexScratchPath(rawPath) {
  const p = normalizeFsPathSafe(rawPath);
  if (!p) return false;
  if (/\/documents\/codex\/\d{4}-\d{2}-\d{2}\/(?:new-chat(?:-\d+)?|[a-f0-9-]{32,40}|[^/]+)$/i.test(p)) {
    // Allow explicit named folders under Documents/Codex ONLY if not new-chat* and not UUID
    const base = p.split('/').pop() || '';
    if (/^new-chat(?:-\d+)?$/i.test(base) || UUID_RE.test(base)) return true;
  }
  if (/\/documents\/codex$/i.test(p)) return true;
  if (/\/appdata\/local\/temp\/crossmem-/i.test(p) || /^\/tmp\/crossmem-/i.test(p)) return true;
  if (/\/(?:\.codex|codexhome)(?:\/sessions(?:\/.*)?)?$/i.test(p)) return true;
  if (/\/(?:\.claude|\.gemini|\.crossmem)(?:\/.*)?$/i.test(p)) return true;
  if (/\/crossmem-cli-sandbox(?:\/.*)?$/i.test(p)) return true;
  return false;
}

function getDefaultAgyProjectsDir(cfg = null) {
  const custom = String(cfg?.customPaths?.agyProjectsDir || '').trim();
  if (custom) return custom;
  return path.join(os.homedir(), '.gemini', 'config', 'projects');
}

function getDefaultCodexHomes(cfg = null) {
  const homes = [];
  const add = (p) => {
    const clean = String(p || '').trim();
    if (!clean) return;
    const norm = path.resolve(clean);
    if (!homes.includes(norm) && fs.existsSync(norm)) homes.push(norm);
  };
  if (cfg?.customPaths?.codexHome) add(cfg.customPaths.codexHome);
  if (process.env.CODEX_HOME) add(process.env.CODEX_HOME);
  add(path.join(os.homedir(), '.codex'));
  if (process.platform === 'win32') add('C:\\Users\\Public\\CodexHome');
  return homes;
}

/**
 * Reads native AntiGravity 2.0 project entities (`~/.gemini/config/projects/*.json`).
 * Preserves multi-folder `projectResources.resources[]` and 0-folder projects cleanly.
 */
export function loadAntigravityNativeProjects(opts = {}) {
  const dir = opts.agyProjectsDir || getDefaultAgyProjectsDir(opts.cfg || null);
  const skipGit = opts.skipGit !== false;
  const projects = new Map();
  if (!dir || !fs.existsSync(dir)) return projects;

  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return projects;
  }

  for (const fname of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, fname), 'utf8'));
      const id = String(raw?.id || '').trim();
      if (!id || id === 'outside-of-project') continue;
      const name = String(raw?.name || id).trim();
      const resArr = Array.isArray(raw?.projectResources?.resources) ? raw.projectResources.resources : [];
      const canonicalPaths = [];
      let gitRemoteNorm = '';
      for (const r of resArr) {
        const uri = r?.gitFolder?.folderUri || r?.folderUri || r?.uri || '';
        const norm = normalizeFsPathSafe(uri);
        if (norm && !canonicalPaths.includes(norm)) canonicalPaths.push(norm);
        if (!gitRemoteNorm && uri && !skipGit) {
          try {
            const info = resolveProjectKey(uri, { skipGit: false });
            if (info?.gitRemoteNorm) gitRemoteNorm = info.gitRemoteNorm;
          } catch {}
        }
      }
      projects.set(id, {
        nativeId: id,
        nativeSource: 'agy',
        projectKey: `agy:${id}`,
        label: name,
        canonicalPaths,
        canonicalPath: canonicalPaths[0] || '',
        gitRemoteNorm,
      });
    } catch {}
  }
  return projects;
}

/**
 * Reads native Codex Desktop project entities (`local-projects`, `thread-project-assignments`,
 * `projectless-thread-ids`) from BOTH `.codex-global-state.json` (legacy) AND `.codex-global-state.sqlite` (modern).
 */
export function loadCodexNativeProjects(opts = {}) {
  const homes = Array.isArray(opts.codexHomes) && opts.codexHomes.length
    ? opts.codexHomes.filter((h) => h && fs.existsSync(h))
    : getDefaultCodexHomes(opts.cfg || null);
  const skipGit = opts.skipGit !== false;

  const projects = new Map();
  const threadToProject = new Map();
  const projectlessThreads = new Set();
  const appServerToLegacy = new Map();

  const ingestStateObj = (raw) => {
    if (!raw || typeof raw !== 'object') return;
    const lp = raw && typeof raw['local-projects'] === 'object' ? raw['local-projects'] : null;
    if (lp) {
      for (const [idKey, entry] of Object.entries(lp)) {
        const id = String(entry?.id || idKey || '').trim();
        if (!id) continue;
        const name = String(entry?.name || id).trim();
        const rootPaths = Array.isArray(entry?.rootPaths) ? entry.rootPaths : [];
        const canonicalPaths = [];
        let gitRemoteNorm = '';
        for (const rp of rootPaths) {
          const norm = normalizeFsPathSafe(rp);
          if (norm && !canonicalPaths.includes(norm)) canonicalPaths.push(norm);
          if (!gitRemoteNorm && rp && !skipGit) {
            try {
              const info = resolveProjectKey(rp, { skipGit: false });
              if (info?.gitRemoteNorm) gitRemoteNorm = info.gitRemoteNorm;
            } catch {}
          }
        }
        projects.set(id, {
          nativeId: id,
          nativeSource: 'codex',
          projectKey: `codex:${id}`,
          label: name,
          canonicalPaths,
          canonicalPath: canonicalPaths[0] || '',
          gitRemoteNorm,
        });
      }
    }

    const byHost = raw?.['app-server-project-id-by-legacy-project-id-by-host'];
    if (byHost && typeof byHost === 'object') {
      for (const hostMap of Object.values(byHost)) {
        if (!hostMap || typeof hostMap !== 'object') continue;
        for (const [legacyId, appId] of Object.entries(hostMap)) {
          if (appId && legacyId) appServerToLegacy.set(String(appId), String(legacyId));
        }
      }
    }

    const tpa = raw?.['thread-project-assignments'];
    if (tpa && typeof tpa === 'object') {
      for (const [tid, assign] of Object.entries(tpa)) {
        const rawPid = String(assign?.projectId || '').trim();
        if (!rawPid) continue;
        const mappedId = appServerToLegacy.get(rawPid) || rawPid;
        if (projects.has(mappedId)) {
          threadToProject.set(String(tid), mappedId);
          projectlessThreads.delete(String(tid));
        } else if (projects.has(rawPid)) {
          threadToProject.set(String(tid), rawPid);
          projectlessThreads.delete(String(tid));
        }
      }
    }

    const pl = raw?.['projectless-thread-ids'];
    if (Array.isArray(pl)) {
      for (const tid of pl) {
        if (tid && !threadToProject.has(String(tid))) {
          projectlessThreads.add(String(tid));
        }
      }
    }
  };

  for (const home of homes) {
    // 1. Legacy JSON state
    const stateFile = path.join(home, '.codex-global-state.json');
    if (fs.existsSync(stateFile)) {
      try {
        ingestStateObj(JSON.parse(fs.readFileSync(stateFile, 'utf8')));
      } catch {}
    }
    // 2. Modern Codex Desktop SQLite state (overrides / extends legacy JSON!)
    const sqliteFile = path.join(home, '.codex-global-state.sqlite');
    if (fs.existsSync(sqliteFile)) {
      let sdb = null;
      try {
        sdb = new DatabaseSync(sqliteFile, { open: true, readOnly: true });
        const rows = sdb.prepare(`
          SELECT scope, key, value FROM settings
          WHERE key IN ('local-projects', 'app-server-project-id-by-legacy-project-id-by-host', 'thread-project-assignments', 'projectless-thread-ids')
        `).all();
        const combined = {};
        for (const r of rows) {
          const k = String(r.key || '');
          const isSignedOut = String(r.scope || '').includes('signed-out');
          if (combined[k] && isSignedOut) continue;
          try { combined[k] = JSON.parse(String(r.value || 'null')); } catch {}
        }
        ingestStateObj(combined);
      } catch {} finally {
        try { if (sdb) sdb.close(); } catch {}
      }
    }
  }

  return { projects, threadToProject, projectlessThreads, appServerToLegacy };
}

function parseJsonArrSafe(raw) {
  try {
    const a = JSON.parse(raw || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

/**
 * Synchronizes native IDE project entities (AntiGravity + Codex) into `projects`,
 * marks ephemeral scratch folders, and computes cross-IDE auto-links (`linked_keys_json`)
 * strictly across DIFFERENT IDE namespaces via overlapping canonical paths or matching git remotes.
 * NEVER auto-links two distinct native projects within the same IDE (e.g. `agy:A` and `agy:B`).
 */
export function syncNativeProjectsAndAutoLinks(db, cfg = null, opts = {}) {
  const effectiveCfg = cfg || loadConfig();
  const skipNativeScan = Boolean(opts.skipNativeScan);
  const agyProjects = skipNativeScan
    ? new Map()
    : loadAntigravityNativeProjects({ agyProjectsDir: opts.agyProjectsDir, cfg: effectiveCfg, skipGit: opts.skipGit !== false });
  const codexNative = skipNativeScan
    ? { projects: new Map(), threadToProject: new Map(), projectlessThreads: new Set() }
    : loadCodexNativeProjects({ codexHomes: opts.codexHomes, cfg: effectiveCfg, skipGit: opts.skipGit !== false });

  for (const p of agyProjects.values()) {
    upsertProject(db, p, effectiveCfg);
  }
  for (const p of codexNative.projects.values()) {
    upsertProject(db, p, effectiveCfg);
  }

  // Bind existing Codex sessions to their authoritative native Codex project ID from thread-project-assignments
  if (codexNative.threadToProject && codexNative.threadToProject.size > 0) {
    try {
      const updSessProj = db.prepare(
        "UPDATE sessions SET project_key = ? WHERE session_uid = ? AND source = 'codex' AND coalesce(project_key, '') != ?"
      );
      for (const [tid, pid] of codexNative.threadToProject.entries()) {
        const targetPk = `codex:${pid}`;
        updSessProj.run(targetPk, `codex:${tid}`, targetPk);
      }
    } catch {}
  }

  // Flag legacy ephemeral scratch folders in projects table (idempotent)
  const rows = db.prepare(
    'SELECT project_key, label, git_remote_norm, canonical_paths_json, native_source, native_project_id, is_ephemeral, linked_keys_json FROM projects'
  ).all();

  const updateEphemeral = db.prepare('UPDATE projects SET is_ephemeral = ? WHERE project_key = ?');
  const normalizedRows = [];
  for (const r of rows) {
    if (r.project_key === 'global-unassigned') continue;
    const paths = parseJsonArrSafe(r.canonical_paths_json).map(normalizeFsPathSafe).filter(Boolean);
    const nativeSrc = String(r.native_source || '').trim().toLowerCase()
      || (r.project_key.startsWith('agy:') ? 'agy' : (r.project_key.startsWith('codex:') ? 'codex' : (r.project_key.startsWith('manual:') ? 'manual' : '')));
    let isEph = Number(r.is_ephemeral || 0);
    if (!nativeSrc && paths.length > 0 && paths.every((p) => isEphemeralCodexScratchPath(p))) {
      isEph = 1;
      if (Number(r.is_ephemeral || 0) !== 1) updateEphemeral.run(1, r.project_key);
    }
    normalizedRows.push({
      projectKey: r.project_key,
      label: r.label,
      gitRemoteNorm: String(r.git_remote_norm || '').trim().toLowerCase(),
      paths: new Set(paths),
      nativeSource: nativeSrc,
      isEphemeral: isEph === 1,
      existingLinked: parseJsonArrSafe(r.linked_keys_json),
    });
  }

  // Manual links & explicit unlinks from config
  const manualLinks = (effectiveCfg?.chronicle?.manualProjectLinks && typeof effectiveCfg.chronicle.manualProjectLinks === 'object')
    ? effectiveCfg.chronicle.manualProjectLinks : {};
  const unlinkedCfg = (effectiveCfg?.chronicle?.unlinkedProjects && typeof effectiveCfg.chronicle.unlinkedProjects === 'object')
    ? effectiveCfg.chronicle.unlinkedProjects : {};
  const isBlockedPair = (a, b) => {
    const la = Array.isArray(unlinkedCfg[a]) ? unlinkedCfg[a] : [];
    const lb = Array.isArray(unlinkedCfg[b]) ? unlinkedCfg[b] : [];
    return la.includes(b) || lb.includes(a);
  };

  const ephemeralKeys = new Set(normalizedRows.filter((r) => r.isEphemeral).map((r) => r.projectKey));
  const linksByKey = new Map();
  for (const row of normalizedRows) linksByKey.set(row.projectKey, new Set());

  const addLink = (a, b) => {
    if (!a || !b || a === b) return;
    if (ephemeralKeys.has(a) || ephemeralKeys.has(b)) return;
    if (!linksByKey.has(a) || !linksByKey.has(b)) return;
    if (isBlockedPair(a, b)) return;
    linksByKey.get(a).add(b);
    linksByKey.get(b).add(a);
  };

  // Preserve manual links from config.chronicle.manualProjectLinks and legacy cfg.linkedProjects
  for (const [k, arr] of Object.entries(manualLinks)) {
    if (!Array.isArray(arr)) continue;
    for (const target of arr) addLink(k, String(target || '').trim());
  }
  if (effectiveCfg?.linkedProjects && typeof effectiveCfg.linkedProjects === 'object') {
    for (const [k, arr] of Object.entries(effectiveCfg.linkedProjects)) {
      if (!Array.isArray(arr)) continue;
      for (const target of arr) addLink(k, String(target || '').trim());
    }
  }

  // Cross-IDE auto-linking via shared normalized path OR shared git_remote_norm
  // Rule: NEVER auto-link two distinct native projects from the SAME IDE (`agy` vs `agy`, `codex` vs `codex`).
  const activeRows = normalizedRows.filter((r) => !r.isEphemeral);
  for (let i = 0; i < activeRows.length; i++) {
    const a = activeRows[i];
    for (let j = i + 1; j < activeRows.length; j++) {
      const b = activeRows[j];
      if (a.nativeSource && b.nativeSource && a.nativeSource === b.nativeSource) continue;
      let match = false;
      if (a.gitRemoteNorm && b.gitRemoteNorm && a.gitRemoteNorm === b.gitRemoteNorm) {
        match = true;
      } else if (a.paths.size > 0 && b.paths.size > 0) {
        for (const pa of a.paths) {
          if (b.paths.has(pa)) { match = true; break; }
        }
      }
      if (match) addLink(a.projectKey, b.projectKey);
    }
  }

  const updateLinked = db.prepare('UPDATE projects SET linked_keys_json = ? WHERE project_key = ?');
  let linkedPairs = 0;
  for (const [k, set] of linksByKey.entries()) {
    const arr = [...set].sort();
    updateLinked.run(JSON.stringify(arr), k);
    linkedPairs += arr.length;
  }

  return {
    ok: true,
    agyProjectsCount: agyProjects.size,
    codexProjectsCount: codexNative.projects.size,
    linkedEdges: Math.floor(linkedPairs / 2),
  };
}

/**
 * Returns `[projectKey, ...linkedKeys]` for a project, excluding `global-unassigned`
 * unless `projectKey === 'global-unassigned'`.
 */
export function getLinkedProjectGroupKeys(db, projectKey) {
  const pk = String(projectKey || '').trim();
  if (!pk) return [];
  if (pk === 'global-unassigned') return ['global-unassigned'];
  const out = new Set([pk]);
  try {
    const row = db.prepare('SELECT linked_keys_json FROM projects WHERE project_key = ? LIMIT 1').get(pk);
    if (row?.linked_keys_json) {
      for (const lk of parseJsonArrSafe(row.linked_keys_json)) {
        const clean = String(lk || '').trim();
        if (clean && clean !== 'global-unassigned') out.add(clean);
      }
    }
  } catch {}
  return [...out];
}

/**
 * Manually links two projects across IDEs (or merges memory visibility of two projects),
 * persisting the preference in `config.json` and updating `projects.linked_keys_json`.
 */
export function linkProjectsManually(db, cfg, keyA, keyB) {
  const a = String(keyA || '').trim();
  const b = String(keyB || '').trim();
  if (!a || !b || a === b || a === 'global-unassigned' || b === 'global-unassigned') {
    return { ok: false, error: 'Provide two distinct real project keys to link.' };
  }
  const ra = db.prepare('SELECT project_key, label FROM projects WHERE project_key = ?').get(a);
  const rb = db.prepare('SELECT project_key, label FROM projects WHERE project_key = ?').get(b);
  if (!ra || !rb) return { ok: false, error: 'One or both project keys were not found.' };

  const cur = cfg || loadConfig();
  const nextCh = { ...(cur.chronicle || {}) };
  const ml = { ...(nextCh.manualProjectLinks || {}) };
  const ul = { ...(nextCh.unlinkedProjects || {}) };

  ml[a] = [...new Set([...(Array.isArray(ml[a]) ? ml[a] : []), b])];
  ml[b] = [...new Set([...(Array.isArray(ml[b]) ? ml[b] : []), a])];
  if (Array.isArray(ul[a])) ul[a] = ul[a].filter((x) => x !== b);
  if (Array.isArray(ul[b])) ul[b] = ul[b].filter((x) => x !== a);

  nextCh.manualProjectLinks = ml;
  nextCh.unlinkedProjects = ul;
  const saved = saveConfig({ ...cur, chronicle: nextCh });
  syncNativeProjectsAndAutoLinks(db, saved, { skipNativeScan: true });
  return { ok: true, keyA: a, keyB: b, linkedKeys: getLinkedProjectGroupKeys(db, a) };
}

/**
 * Manually unlinks two projects (preventing future auto-linking even if they share a folder).
 */
export function unlinkProjectsManually(db, cfg, keyA, keyB) {
  const a = String(keyA || '').trim();
  const b = String(keyB || '').trim();
  if (!a || !b || a === b) return { ok: false, error: 'Provide two distinct project keys to unlink.' };

  const cur = cfg || loadConfig();
  const nextCh = { ...(cur.chronicle || {}) };
  const ml = { ...(nextCh.manualProjectLinks || {}) };
  const ul = { ...(nextCh.unlinkedProjects || {}) };

  if (Array.isArray(ml[a])) ml[a] = ml[a].filter((x) => x !== b);
  if (Array.isArray(ml[b])) ml[b] = ml[b].filter((x) => x !== a);
  ul[a] = [...new Set([...(Array.isArray(ul[a]) ? ul[a] : []), b])];
  ul[b] = [...new Set([...(Array.isArray(ul[b]) ? ul[b] : []), a])];

  nextCh.manualProjectLinks = ml;
  nextCh.unlinkedProjects = ul;
  const saved = saveConfig({ ...cur, chronicle: nextCh });
  syncNativeProjectsAndAutoLinks(db, saved, { skipNativeScan: true });
  return { ok: true, keyA: a, keyB: b, linkedKeys: getLinkedProjectGroupKeys(db, a) };
}

/**
 * Creates a clean manual CrossMem project entity (supports 0 folders / custom name).
 */
export function createManualProjectEntity(db, cfg, rawName, paths = []) {
  const label = String(rawName || '').trim().slice(0, 80);
  if (!label) return null;
  const slug = label.toLowerCase().replace(/[^a-z0-9\u0400-\u04ff._-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'project';
  const hash = crypto.createHash('sha256').update(`manual:${label.toLowerCase()}`).digest('hex').slice(0, 8);
  const projectKey = `manual:${slug}-${hash}`;
  const canonicalPaths = (Array.isArray(paths) ? paths : []).map(normalizeFsPathSafe).filter(Boolean);
  upsertProject(db, {
    projectKey,
    label,
    nativeSource: 'manual',
    nativeProjectId: `${slug}-${hash}`,
    canonicalPaths,
    canonicalPath: canonicalPaths[0] || '',
    gitRemoteNorm: '',
    isEphemeral: 0,
  }, cfg);
  return { projectKey, label };
}

/**
 * Lists clean user-facing project entities (hiding ephemeral Codex `new-chat-*` scratch folders).
 */
export function listCleanProjects(db, opts = {}) {
  const includeUnassigned = Boolean(opts.includeUnassigned);
  const activeProjectKey = String(opts.activeProjectKey || '').trim();
  const limit = Math.max(10, Math.min(120, Number(opts.limit || 80)));
  const rows = db.prepare(`
    SELECT p.project_key AS projectKey,
           p.label AS label,
           p.native_source AS nativeSource,
           p.native_project_id AS nativeProjectId,
           p.canonical_paths_json AS canonicalPathsJson,
           p.linked_keys_json AS linkedKeysJson,
           p.is_ephemeral AS isEphemeral,
           (SELECT COUNT(*) FROM chronicle_topics c WHERE c.project_key = p.project_key AND coalesce(c.scope_session_uid, '') = '') AS cardCount,
           (SELECT COUNT(*) FROM sessions s WHERE s.project_key = p.project_key AND coalesce(s.is_subagent, 0) = 0 AND coalesce(s.turn_count, 0) > 0) AS sessionCount
    FROM projects p
    WHERE coalesce(p.is_ephemeral, 0) = 0
      AND (
        p.native_source IN ('agy', 'codex', 'manual')
        OR p.project_key = ?
        OR p.project_key IN (SELECT DISTINCT project_key FROM chronicle_topics)
        OR p.project_key IN (SELECT project_key FROM sessions WHERE coalesce(is_subagent, 0) = 0 AND coalesce(turn_count, 0) > 0 GROUP BY project_key)
      )
    LIMIT ?
  `).all(activeProjectKey || '__none__', limit * 2);

  const byKey = new Map();
  const parsed = [];
  for (const r of rows) {
    if (!includeUnassigned && r.projectKey === 'global-unassigned') continue;
    const item = {
      projectKey: r.projectKey,
      label: safeDecodeUri(String(r.label || r.projectKey)),
      nativeSource: String(r.nativeSource || ''),
      nativeProjectId: String(r.nativeProjectId || ''),
      canonicalPaths: parseJsonArrSafe(r.canonicalPathsJson),
      linkedKeys: parseJsonArrSafe(r.linkedKeysJson),
      cardCount: Number(r.cardCount || 0),
      sessionCount: Number(r.sessionCount || 0),
    };
    byKey.set(item.projectKey, item);
    parsed.push(item);
  }

  // Fold legacy path-keyed rows' counts into their linked native AGY/Codex project(s)
  // and hide redundant legacy duplicates from the picker (unless currently active).
  const absorbedLegacyKeys = new Set();
  for (const item of parsed) {
    if (!item.nativeSource || item.nativeSource === 'manual') continue;
    let extraCards = 0;
    let extraSessions = 0;
    for (const lk of item.linkedKeys) {
      const target = byKey.get(lk);
      if (target && !target.nativeSource) {
        extraCards += target.cardCount;
        extraSessions += target.sessionCount;
        absorbedLegacyKeys.add(lk);
      }
    }
    item.cardCount += extraCards;
    item.sessionCount += extraSessions;
  }

  const out = [];
  for (const item of parsed) {
    if (!item.nativeSource && absorbedLegacyKeys.has(item.projectKey) && item.projectKey !== activeProjectKey) {
      continue;
    }
    out.push({
      projectKey: item.projectKey,
      label: item.label,
      nativeSource: item.nativeSource,
      nativeProjectId: item.nativeProjectId,
      canonicalPaths: item.canonicalPaths,
      folderCount: item.canonicalPaths.length,
      linkedKeys: item.linkedKeys,
      cardCount: item.cardCount,
      sessionCount: item.sessionCount,
    });
  }

  out.sort((a, b) => {
    if (a.projectKey === 'global-unassigned') return 1;
    if (b.projectKey === 'global-unassigned') return -1;
    const aNat = a.nativeSource ? 0 : 1;
    const bNat = b.nativeSource ? 0 : 1;
    if (aNat !== bNat) return aNat - bNat;
    if (b.cardCount !== a.cardCount) return b.cardCount - a.cardCount;
    if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
    return a.label.localeCompare(b.label);
  });

  return out.slice(0, limit);
}
