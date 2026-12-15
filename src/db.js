import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ensureCrossmemDirs } from './config.js';

export const SCHEMA_VERSION = '3';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  project_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  git_remote_norm TEXT NOT NULL DEFAULT '',
  canonical_paths_json TEXT NOT NULL DEFAULT '[]',
  isolated INTEGER NOT NULL DEFAULT 0,
  linked_keys_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  session_uid TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  native_id TEXT NOT NULL,
  project_key TEXT REFERENCES projects(project_key),
  title TEXT NOT NULL DEFAULT '',
  cwd TEXT NOT NULL DEFAULT '',
  git_branch TEXT NOT NULL DEFAULT '',
  originator TEXT NOT NULL DEFAULT '',
  model_hint TEXT NOT NULL DEFAULT '',
  file_path TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  mtime_ms INTEGER NOT NULL DEFAULT 0,
  byte_offset INTEGER NOT NULL DEFAULT 0,
  turn_count INTEGER NOT NULL DEFAULT 0,
  is_subagent INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT '',
  last_activity_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_sessions_proj_time ON sessions(project_key, last_activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_source ON sessions(source, last_activity_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_filepath ON sessions(file_path);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_uid TEXT NOT NULL REFERENCES sessions(session_uid) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL,
  native_step INTEGER,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  session_title TEXT NOT NULL DEFAULT '',
  tool_summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  UNIQUE(session_uid, turn_index)
);
CREATE INDEX IF NOT EXISTS idx_messages_session_turn ON messages(session_uid, turn_index);

-- Lifecycle belongs to a native turn, which can begin or end in a separate
-- incremental indexing pass without adding any new messages.
CREATE TABLE IF NOT EXISTS native_turns (
  session_uid TEXT NOT NULL REFERENCES sessions(session_uid) ON DELETE CASCADE,
  turn_id TEXT NOT NULL,
  start_index INTEGER NOT NULL,
  state TEXT NOT NULL,
  PRIMARY KEY (session_uid, turn_id)
);
CREATE INDEX IF NOT EXISTS idx_native_turns_latest ON native_turns(session_uid, start_index DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
  text,
  session_title,
  tool_summary,
  content='messages',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts(rowid, text, session_title, tool_summary)
  VALUES (new.id, new.text, new.session_title, new.tool_summary);
END;

CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts(messages_fts, rowid, text, session_title, tool_summary)
  VALUES ('delete', old.id, old.text, old.session_title, old.tool_summary);
END;

CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
  INSERT INTO messages_fts(messages_fts, rowid, text, session_title, tool_summary)
  VALUES ('delete', old.id, old.text, old.session_title, old.tool_summary);
  INSERT INTO messages_fts(rowid, text, session_title, tool_summary)
  VALUES (new.id, new.text, new.session_title, new.tool_summary);
END;

CREATE TABLE IF NOT EXISTS session_signals (
  session_uid TEXT NOT NULL REFERENCES sessions(session_uid) ON DELETE CASCADE,
  signal_type TEXT NOT NULL,
  signal_key TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  PRIMARY KEY (session_uid, signal_type, signal_key)
);
CREATE INDEX IF NOT EXISTS idx_signals_key ON session_signals(signal_type, signal_key);

CREATE TABLE IF NOT EXISTS chronicle_topics (
  topic_id TEXT PRIMARY KEY,
  project_key TEXT NOT NULL REFERENCES projects(project_key),
  kind TEXT NOT NULL,
  module_tag TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  state TEXT NOT NULL,
  epistemic_status TEXT NOT NULL DEFAULT 'unverified',
  superseded_by TEXT REFERENCES chronicle_topics(topic_id),
  interrupted_by TEXT REFERENCES chronicle_topics(topic_id),
  pinned INTEGER NOT NULL DEFAULT 0,
  confidence REAL NOT NULL DEFAULT 0.8,
  layer2_summary TEXT NOT NULL DEFAULT '',
  layer3_json TEXT NOT NULL DEFAULT '{}',
  linked_files_json TEXT NOT NULL DEFAULT '[]',
  linked_media_json TEXT NOT NULL DEFAULT '[]',
  source_anchors_json TEXT NOT NULL DEFAULT '[]',
  last_source TEXT NOT NULL DEFAULT '',
  last_session_uid TEXT NOT NULL DEFAULT '',
  last_touched_turn INTEGER NOT NULL DEFAULT 0,
  closed_at_turn INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_topics_proj_state ON chronicle_topics(project_key, state, updated_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS chronicle_fts USING fts5(
  title,
  module_tag,
  layer2_summary,
  linked_files_json,
  content='chronicle_topics',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS chronicle_ai AFTER INSERT ON chronicle_topics BEGIN
  INSERT INTO chronicle_fts(rowid, title, module_tag, layer2_summary, linked_files_json)
  VALUES (new.rowid, new.title, new.module_tag, new.layer2_summary, new.linked_files_json);
END;

CREATE TRIGGER IF NOT EXISTS chronicle_ad AFTER DELETE ON chronicle_topics BEGIN
  INSERT INTO chronicle_fts(chronicle_fts, rowid, title, module_tag, layer2_summary, linked_files_json)
  VALUES ('delete', old.rowid, old.title, old.module_tag, old.layer2_summary, old.linked_files_json);
END;

CREATE TRIGGER IF NOT EXISTS chronicle_au AFTER UPDATE ON chronicle_topics BEGIN
  INSERT INTO chronicle_fts(chronicle_fts, rowid, title, module_tag, layer2_summary, linked_files_json)
  VALUES ('delete', old.rowid, old.title, old.module_tag, old.layer2_summary, old.linked_files_json);
  INSERT INTO chronicle_fts(rowid, title, module_tag, layer2_summary, linked_files_json)
  VALUES (new.rowid, new.title, new.module_tag, new.layer2_summary, new.linked_files_json);
END;

CREATE TABLE IF NOT EXISTS chronicle_links (
  from_topic_id TEXT NOT NULL REFERENCES chronicle_topics(topic_id) ON DELETE CASCADE,
  to_topic_id TEXT NOT NULL REFERENCES chronicle_topics(topic_id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  PRIMARY KEY (from_topic_id, to_topic_id, relation)
);

CREATE TABLE IF NOT EXISTS chronicle_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES chronicle_topics(topic_id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  change_reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT 'agent',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_revisions_topic ON chronicle_revisions(topic_id, version DESC);

CREATE TABLE IF NOT EXISTS ephemeral_radar_state (
  session_uid TEXT PRIMARY KEY,
  activated_ids_json TEXT NOT NULL DEFAULT '[]',
  shifted_away_ids_json TEXT NOT NULL DEFAULT '[]',
  indirect_p2_ids_json TEXT NOT NULL DEFAULT '[]',
  indirect_p3_ids_json TEXT NOT NULL DEFAULT '[]',
  excluded_ids_json TEXT NOT NULL DEFAULT '[]',
  rationale TEXT NOT NULL DEFAULT '',
  computed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_index (
  sha256 TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  l0_summary TEXT NOT NULL DEFAULT '',
  l1_structure_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  provider_used TEXT NOT NULL DEFAULT '',
  project_key TEXT NOT NULL DEFAULT '',
  source_anchors_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_proj ON media_index(project_key, updated_at DESC);

CREATE TABLE IF NOT EXISTS bookmarks (
  id TEXT PRIMARY KEY,
  session_uid TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'codex',
  project_key TEXT NOT NULL DEFAULT '',
  turn_index INTEGER NOT NULL DEFAULT -1,
  role TEXT NOT NULL DEFAULT 'assistant',
  anchor_text TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookmarks_session ON bookmarks(session_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookmarks_source ON bookmarks(source, updated_at DESC);

-- One receipt per completed conversation turn. Keep it independent of
-- rebuildable session rows, so rebuilding the search index cannot replay AI writes.
CREATE TABLE IF NOT EXISTS chronicle_stop_queue (
  session_uid TEXT NOT NULL, request_id TEXT NOT NULL, turn_id TEXT NOT NULL,
  source TEXT NOT NULL, requested_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  project_key TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '', retry_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(session_uid, request_id)
);
CREATE TABLE IF NOT EXISTS chronicle_jobs (
  session_uid TEXT NOT NULL, turn_id TEXT NOT NULL, project_key TEXT NOT NULL,
  turn_from INTEGER NOT NULL, turn_to INTEGER NOT NULL,
  status TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 1,
  ts INTEGER NOT NULL, duration_ms INTEGER NOT NULL DEFAULT 0,
  changes_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL DEFAULT '', retry_at INTEGER NOT NULL DEFAULT 0,
  turn_digest TEXT NOT NULL DEFAULT '', verified_stop INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(session_uid, turn_id)
);
CREATE INDEX IF NOT EXISTS idx_chronicle_jobs_latest ON chronicle_jobs(session_uid, project_key, turn_to DESC);
CREATE INDEX IF NOT EXISTS idx_chronicle_jobs_changed ON chronicle_jobs(ts DESC);

CREATE TABLE IF NOT EXISTS settings (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, key)
);
CREATE INDEX IF NOT EXISTS idx_settings_scope ON settings(scope, updated_at DESC);
`;

export function openDatabase(customDbPath) {
  let dbPath = customDbPath;
  if (!dbPath) {
    dbPath = ensureCrossmemDirs().dbPath;
  } else if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec(SCHEMA_SQL);

  // Version-gated idempotent SQLite migrations (safe on both fresh & existing v1 databases)
  const ensureColumn = (table, col, defSql) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
      return true;
    }
    return false;
  };
  const addedDirectTurn = ensureColumn('chronicle_topics', 'last_direct_touched_turn', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('chronicle_topics', 'touch_history_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('chronicle_topics', 'parent_topic_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('chronicle_topics', 'scope_session_uid', "TEXT NOT NULL DEFAULT ''");
  if (addedDirectTurn) {
    db.exec('UPDATE chronicle_topics SET last_direct_touched_turn = last_touched_turn WHERE last_direct_touched_turn = 0 AND last_touched_turn > 0');
  }
  ensureColumn('chronicle_links', 'weight', 'REAL NOT NULL DEFAULT 1.0');
  ensureColumn('chronicle_links', 'note', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('chronicle_links', 'created_at', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('projects', 'native_source', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('projects', 'native_project_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('projects', 'is_ephemeral', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('messages', 'turn_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('messages', 'phase', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('sessions', 'manual_project_lock', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('sessions', 'parent_session_uid', "TEXT NOT NULL DEFAULT ''");
  for (const table of ['chronicle_jobs', 'chronicle_stop_queue']) {
    ensureColumn(table, 'reason', "TEXT NOT NULL DEFAULT ''");
    ensureColumn(table, 'retry_at', 'INTEGER NOT NULL DEFAULT 0');
  }
  ensureColumn('chronicle_jobs', 'turn_digest', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('chronicle_jobs', 'verified_stop', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('chronicle_jobs', 'repair_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('chronicle_stop_queue', 'project_key', "TEXT NOT NULL DEFAULT ''");
  const addedExtractedMd = ensureColumn('media_index', 'extracted_md', "TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS media_fts USING fts5(
      file_name,
      l0_summary,
      extracted_md,
      content='media_index',
      content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER IF NOT EXISTS media_ai AFTER INSERT ON media_index BEGIN
      INSERT INTO media_fts(rowid, file_name, l0_summary, extracted_md)
      VALUES (new.rowid, new.file_name, new.l0_summary, new.extracted_md);
    END;
    CREATE TRIGGER IF NOT EXISTS media_ad AFTER DELETE ON media_index BEGIN
      INSERT INTO media_fts(media_fts, rowid, file_name, l0_summary, extracted_md)
      VALUES ('delete', old.rowid, old.file_name, old.l0_summary, old.extracted_md);
    END;
    CREATE TRIGGER IF NOT EXISTS media_au AFTER UPDATE ON media_index BEGIN
      INSERT INTO media_fts(media_fts, rowid, file_name, l0_summary, extracted_md)
      VALUES ('delete', old.rowid, old.file_name, old.l0_summary, old.extracted_md);
      INSERT INTO media_fts(rowid, file_name, l0_summary, extracted_md)
      VALUES (new.rowid, new.file_name, new.l0_summary, new.extracted_md);
    END;
  `);
  if (addedExtractedMd) {
    try { db.exec(`INSERT INTO media_fts(media_fts) VALUES ('rebuild');`); } catch {}
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_chronicle_jobs_due ON chronicle_jobs(retry_at, session_uid)
      WHERE status IN ('failed','pending','running');
    CREATE INDEX IF NOT EXISTS idx_chronicle_stops_due ON chronicle_stop_queue(retry_at,session_uid);
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_links_to ON chronicle_links(to_topic_id);
    CREATE INDEX IF NOT EXISTS idx_topics_proj_turn ON chronicle_topics(project_key, last_touched_turn DESC);
    CREATE INDEX IF NOT EXISTS idx_topics_proj_direct ON chronicle_topics(project_key, last_direct_touched_turn DESC);
    CREATE INDEX IF NOT EXISTS idx_topics_session ON chronicle_topics(last_session_uid);
    CREATE INDEX IF NOT EXISTS idx_topics_scope_session ON chronicle_topics(project_key, scope_session_uid);
    CREATE INDEX IF NOT EXISTS idx_sessions_native ON sessions(native_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_parent ON sessions(parent_session_uid);
    CREATE INDEX IF NOT EXISTS idx_projects_native ON projects(native_source, native_project_id);
  `);

  db.prepare(
    `INSERT INTO schema_meta(key, value) VALUES ('schema_version', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(SCHEMA_VERSION);

  // One-time idempotent auto-heal: unpin cards that were self-pinned by automated `crystallizer:*`
  // workers (where the latest revision is from `crystallizer:*` AND its snapshot already had pinned=1),
  // preserving every card pinned manually by a human operator via UI/user action!
  try {
    const healed = db.prepare("SELECT value FROM schema_meta WHERE key = 'healed_automated_pins_v1'").get();
    if (!healed) {
      const pinnedRows = db.prepare('SELECT topic_id FROM chronicle_topics WHERE pinned = 1').all();
      const revStmt = db.prepare('SELECT actor, snapshot_json FROM chronicle_revisions WHERE topic_id = ? ORDER BY version DESC');
      const unpinStmt = db.prepare('UPDATE chronicle_topics SET pinned = 0 WHERE topic_id = ?');
      for (const r of pinnedRows) {
        const revs = revStmt.all(r.topic_id);
        if (!revs.length) continue;
        const latest = revs[0];
        const allAutomated = revs.every((rv) => String(rv.actor || '').startsWith('crystallizer:'));
        let snapPinned = false;
        try { snapPinned = Number(JSON.parse(latest.snapshot_json || '{}')?.pinned || 0) === 1; } catch {}
        if (allAutomated && snapPinned) {
          unpinStmt.run(r.topic_id);
        }
      }
      db.prepare(
        `INSERT INTO schema_meta(key, value) VALUES ('healed_automated_pins_v1', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(new Date().toISOString());
    }
  } catch {}

  // One-time idempotent migration: isolate legacy `global-unassigned` cards per originating session
  // so unrelated projectless chats NEVER leak into each other or into fresh Codex/AGY chats.
  try {
    const isoDone = db.prepare("SELECT value FROM schema_meta WHERE key = 'isolated_unassigned_v1'").get();
    if (!isoDone) {
      db.exec(`
        UPDATE chronicle_topics
        SET scope_session_uid = last_session_uid
        WHERE project_key = 'global-unassigned'
          AND coalesce(scope_session_uid, '') = ''
          AND coalesce(last_session_uid, '') != ''
      `);
      // Mark obvious legacy Codex scratch folders (`.../documents/codex/YYYY-MM-DD/new-chat*`, `<uuid>`, `temp/crossmem-*`) as ephemeral
      const projRows = db.prepare("SELECT project_key, canonical_paths_json, native_source FROM projects WHERE coalesce(native_source, '') = '' AND project_key != 'global-unassigned'").all();
      const markEph = db.prepare('UPDATE projects SET is_ephemeral = 1 WHERE project_key = ?');
      const ephRe = /\/documents\/codex(?:\/\d{4}-\d{2}-\d{2}\/(?:new-chat(?:-\d+)?|[a-f0-9-]{32,40}))?$|\/appdata\/local\/temp\/crossmem-|^\/tmp\/crossmem-/i;
      for (const pr of projRows) {
        let paths = [];
        try { paths = JSON.parse(pr.canonical_paths_json || '[]'); } catch {}
        if (paths.length > 0 && paths.every((p) => ephRe.test(String(p || '').replace(/^(\\\\\?\\|\/\/\?\/)/, '').replace(/\\/g, '/').replace(/\/+$/, '')))) {
          markEph.run(pr.project_key);
        }
      }
      db.prepare(
        `INSERT INTO schema_meta(key, value) VALUES ('isolated_unassigned_v1', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(new Date().toISOString());
    }
  } catch {}

  // Idempotent hygiene: hide internal CrossMem/VITC CLI worker threads & internal system folders (`sessions`, `.codex`, etc.)
  try {
    db.exec(`
      UPDATE sessions
      SET is_subagent = 1
      WHERE source = 'codex'
        AND coalesce(is_subagent, 0) = 0
        AND (
          title LIKE '{REQUIRED JSON OUTPUT SCHEMA:%'
          OR title LIKE '[REQUIRED JSON OUTPUT SCHEMA%'
          OR title LIKE 'Do NOT call any tools.%'
          OR title LIKE 'Return ONLY valid JSON%'
          OR title LIKE '%CROSSMEM_INTERNAL%'
          OR title LIKE '%VITC_INTERNAL%'
          OR lower(replace(coalesce(cwd, ''), '\\', '/')) LIKE '%/crossmem-cli-sandbox%'
        )
    `);
    const sysProjRows = db.prepare("SELECT project_key, canonical_paths_json FROM projects WHERE coalesce(native_source, '') = '' AND coalesce(is_ephemeral, 0) = 0 AND project_key != 'global-unassigned'").all();
    const markSysEph = db.prepare('UPDATE projects SET is_ephemeral = 1 WHERE project_key = ?');
    const sysEphRe = /\/(?:\.codex|codexhome)(?:\/sessions(?:\/.*)?)?$|\/(?:\.claude|\.gemini|\.crossmem)(?:\/.*)?$|\/crossmem-cli-sandbox(?:\/.*)?$/i;
    for (const pr of sysProjRows) {
      let ps = [];
      try { ps = JSON.parse(pr.canonical_paths_json || '[]'); } catch {}
      if (ps.length > 0 && ps.every((p) => sysEphRe.test(String(p || '').replace(/^(\\\\\?\\|\/\/\?\/)/, '').replace(/\\/g, '/').replace(/\/+$/, '')))) {
        markSysEph.run(pr.project_key);
      }
    }
  } catch {}

  return db;
}

export function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

export function upsertProject(db, info, cfg = null) {
  const now = new Date().toISOString();
  const key = info?.projectKey || 'global-unassigned';
  const label = info?.label || 'Global / No Workspace';
  const remote = info?.gitRemoteNorm || '';
  const cpath = info?.canonicalPath || '';
  const multiPaths = Array.isArray(info?.canonicalPaths) ? info.canonicalPaths.filter(Boolean) : [];
  const nativeSource = String(info?.nativeSource || '').trim();
  const nativeProjectId = String(info?.nativeProjectId || info?.nativeId || '').trim();
  const hasExplicitEph = info && info.isEphemeral !== undefined;

  const existing = db.prepare(
    'SELECT canonical_paths_json, isolated, linked_keys_json, label, git_remote_norm, native_source, native_project_id, is_ephemeral FROM projects WHERE project_key = ?'
  ).get(key);
  let paths = [];
  if (existing && !multiPaths.length) {
    try { paths = JSON.parse(existing.canonical_paths_json || '[]'); } catch {}
  }
  if (multiPaths.length) {
    // Authoritative multi-root list from native IDE project config (supports adding/removing folders!)
    paths = [...new Set(multiPaths)];
  } else if (cpath && !paths.includes(cpath)) {
    paths.push(cpath);
  }

  const isolatedFromCfg = Array.isArray(cfg?.isolatedProjects) && cfg.isolatedProjects.includes(key);
  const isolated = isolatedFromCfg ? 1 : (existing ? existing.isolated : 0);
  const linked = Array.isArray(cfg?.linkedProjects?.[key])
    ? JSON.stringify(cfg.linkedProjects[key])
    : (existing ? existing.linked_keys_json : '[]');
  const effNativeSrc = nativeSource || (existing?.native_source || '');
  const effNativeId = nativeProjectId || (existing?.native_project_id || '');
  const effEph = hasExplicitEph ? (info.isEphemeral ? 1 : 0) : Number(existing?.is_ephemeral || 0);

  db.prepare(`
    INSERT INTO projects(project_key, label, git_remote_norm, canonical_paths_json, isolated, linked_keys_json, native_source, native_project_id, is_ephemeral, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_key) DO UPDATE SET
      label = CASE WHEN excluded.label != '' AND excluded.label != 'Global / No Workspace' THEN excluded.label ELSE projects.label END,
      git_remote_norm = CASE WHEN excluded.git_remote_norm != '' THEN excluded.git_remote_norm ELSE projects.git_remote_norm END,
      canonical_paths_json = excluded.canonical_paths_json,
      isolated = excluded.isolated,
      linked_keys_json = excluded.linked_keys_json,
      native_source = CASE WHEN excluded.native_source != '' THEN excluded.native_source ELSE projects.native_source END,
      native_project_id = CASE WHEN excluded.native_project_id != '' THEN excluded.native_project_id ELSE projects.native_project_id END,
      is_ephemeral = excluded.is_ephemeral,
      updated_at = excluded.updated_at
  `).run(key, label, remote, JSON.stringify(paths), isolated, linked, effNativeSrc, effNativeId, effEph, now);

  return key;
}

export function getDatabaseStats(db, dbPath = '') {
  const bySource = db.prepare(
    `SELECT source, COUNT(*) AS sessions, COALESCE(SUM(turn_count), 0) AS turns,
            MAX(last_activity_at) AS latest
     FROM sessions GROUP BY source ORDER BY sessions DESC`
  ).all();
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM projects) AS projects,
      (SELECT COUNT(*) FROM sessions) AS sessions,
      (SELECT COUNT(*) FROM messages) AS messages,
      (SELECT COUNT(*) FROM session_signals) AS signals,
      (SELECT COUNT(*) FROM chronicle_topics) AS topics,
      (SELECT COUNT(*) FROM chronicle_topics WHERE state IN ('foreground_active','active_defect_subtask','parked_needs_return','disputed_awaiting_proof','deferred_backlog')) AS open_topics,
      (SELECT COUNT(*) FROM media_index) AS media_items
  `).get();

  let fileSizeBytes = 0;
  if (dbPath && dbPath !== ':memory:' && fs.existsSync(dbPath)) {
    try { fileSizeBytes = fs.statSync(dbPath).size; } catch {}
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    dbPath,
    fileSizeBytes,
    totals,
    bySource,
  };
}
