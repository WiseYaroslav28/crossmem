import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { saveChronicleCard } from './chronicle.js';
import { loadConfig, patchConfig } from './config.js';
import { upsertProject } from './db.js';
import { indexKnowledgeDirs, parseMarkdownDocument } from './knowledge.js';
import { resolveProjectKey } from './project_key.js';
import { redactText } from './redactor.js';

function sha1Short(val, len = 10) {
  return crypto.createHash('sha1').update(String(val || '')).digest('hex').slice(0, len);
}

function toIsoSafe(val) {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') {
    const t = Date.parse(val);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  const n = Number(val);
  if (Number.isFinite(n) && n > 0) {
    const ms = n < 1e12 ? n * 1000 : n;
    return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

export function discoverClaudeMemDb(explicitPath = '', homeDir = os.homedir()) {
  const candidates = [];
  if (explicitPath) candidates.push(path.resolve(explicitPath));
  if ((process.env.CLAUDE_MEM_DB || '').trim()) candidates.push(path.resolve(process.env.CLAUDE_MEM_DB.trim()));
  candidates.push(
    path.join(homeDir, '.claude-mem', 'claude-mem.db'),
    path.join(homeDir, '.claude-mem', 'memory.db'),
    path.join(homeDir, '.claude', 'claude-mem.db'),
    path.join(homeDir, '.local', 'share', 'claude-mem', 'claude-mem.db'),
  );
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {}
  }
  return '';
}

function listTableColumns(srcDb, tableName) {
  try {
    return new Set(srcDb.prepare(`PRAGMA table_info("${tableName}")`).all().map((r) => String(r.name || '').toLowerCase()));
  } catch {
    return new Set();
  }
}

function pickField(row, names) {
  for (const n of names) {
    if (row[n] !== undefined && row[n] !== null && String(row[n]).trim() !== '') return row[n];
  }
  return '';
}

/**
 * One-shot read-only importer from `claude-mem` SQLite database (`observations`, `session_summaries`, `memories`)
 * into CrossMem `sessions`/`messages` (instant <50ms FTS5 search) and structured Chronicle cards.
 * Never modifies the source `claude-mem` database; deduplicates cleanly on re-run and redacts secrets.
 */
export function importFromClaudeMem(db, cfg = loadConfig(), opts = {}) {
  const homeDir = opts.homeDir || os.homedir();
  const dbFile = discoverClaudeMemDb(opts.path || opts.dbPath || '', homeDir);
  if (!dbFile) {
    return {
      ok: false,
      source: 'claude-mem',
      error: 'claude-mem SQLite database not found. Pass --path <path/to/claude-mem.db>.',
    };
  }

  const dryRun = Boolean(opts.dryRun);
  const asCards = opts.asCards !== false;
  const forcedProjectKey = String(opts.projectKey || '').trim();
  const stats = {
    ok: true,
    source: 'claude-mem',
    dbFile,
    dryRun,
    tablesScanned: [],
    recordsFound: 0,
    sessionsImported: 0,
    cardsSaved: 0,
    skipped: 0,
    errors: 0,
  };

  let srcDb;
  try {
    srcDb = new DatabaseSync(dbFile, { readOnly: true });
    try { srcDb.exec('PRAGMA busy_timeout = 3000;'); } catch {}
    const tables = srcDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String(r.name || ''));
    const candidateTables = tables.filter((t) => /^(?:observations|session_summaries|summaries|memories|facts|notes|entries)$/i.test(t));

    const upsertSess = db.prepare(`
      INSERT INTO sessions(
        session_uid, source, native_id, project_key, title, cwd, git_branch, originator, model_hint,
        file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent, started_at, last_activity_at
      ) VALUES (?, 'claude', ?, ?, ?, ?, '', 'claude-mem-import', 'claude-mem', ?, 0, ?, 0, 1, 0, ?, ?)
      ON CONFLICT(session_uid) DO UPDATE SET
        title = excluded.title,
        project_key = excluded.project_key,
        last_activity_at = excluded.last_activity_at
    `);
    const deleteMsgs = db.prepare('DELETE FROM messages WHERE session_uid = ?');
    const insertMsg = db.prepare(`
      INSERT INTO messages(session_uid, turn_index, native_step, role, text, session_title, tool_summary, created_at)
      VALUES (?, 0, 1, 'assistant', ?, ?, ?, ?)
    `);

    for (const table of candidateTables) {
      stats.tablesScanned.push(table);
      const cols = listTableColumns(srcDb, table);
      let rows = [];
      try {
        rows = srcDb.prepare(`SELECT * FROM "${table}" LIMIT 5000`).all();
      } catch {
        continue;
      }

      for (let i = 0; i < rows.length; i++) {
        const rawRow = rows[i];
        const row = {};
        for (const [k, v] of Object.entries(rawRow)) row[k.toLowerCase()] = v;

        const titleRaw = String(pickField(row, ['title', 'subtitle', 'topic', 'name', 'request', 'type']) || '').trim();
        const bodyParts = [
          pickField(row, ['narrative', 'text', 'content', 'summary', 'description', 'body']),
          pickField(row, ['facts', 'learned', 'completed', 'investigated', 'next_steps']),
        ].map((x) => String(x || '').trim()).filter(Boolean);
        const bodyRaw = bodyParts.join('\n\n').trim();
        if (!titleRaw && !bodyRaw) {
          stats.skipped++;
          continue;
        }
        stats.recordsFound++;

        const recId = String(pickField(row, ['id', 'memory_session_id', 'session_id', 'uuid']) || `${table}_${i}`);
        const projRaw = String(pickField(row, ['project', 'project_path', 'workspace', 'cwd', 'repository']) || '').trim();
        const createdIso = toIsoSafe(pickField(row, ['created_at', 'created_at_epoch', 'timestamp', 'updated_at']));
        const title = redactText(titleRaw || bodyRaw.split(/\r?\n/)[0] || `Imported ${table} #${recId}`).slice(0, 140);
        const cleanBody = redactText(bodyRaw || title);

        let projectKey = forcedProjectKey;
        if (projectKey && !dryRun) {
          projectKey = upsertProject(db, { projectKey, label: projectKey, canonicalPath: projRaw || '', gitRemoteNorm: '' }, cfg);
        }
        if (!projectKey) {
          if (projRaw && (projRaw.includes('/') || projRaw.includes('\\'))) {
            const pi = resolveProjectKey(projRaw, { skipGit: true, cfg });
            projectKey = dryRun ? pi.projectKey : upsertProject(db, pi, cfg);
          } else if (projRaw) {
            const slug = projRaw.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'claude-mem';
            projectKey = dryRun
              ? `import-${slug}`
              : upsertProject(db, { projectKey: `import-${slug}`, label: projRaw, canonicalPath: '', gitRemoteNorm: '' }, cfg);
          } else {
            projectKey = dryRun
              ? 'global-unassigned'
              : upsertProject(db, { projectKey: 'global-unassigned', label: 'Global / No Workspace', canonicalPath: '', gitRemoteNorm: '' }, cfg);
          }
        }

        if (dryRun) {
          stats.sessionsImported++;
          if (asCards) stats.cardsSaved++;
          continue;
        }

        try {
          const nativeId = `cmem_${sha1Short(`${table}:${recId}`, 12)}`;
          const sessionUid = `claude:${nativeId}`;
          const mtimeMs = Date.parse(createdIso) || Date.now();
          upsertSess.run(
            sessionUid,
            nativeId,
            projectKey,
            `[claude-mem] ${title}`.slice(0, 160),
            projRaw,
            `${dbFile}#${table}:${recId}`,
            mtimeMs,
            createdIso,
            createdIso
          );
          deleteMsgs.run(sessionUid);
          insertMsg.run(sessionUid, cleanBody, title, `claude-mem:${table}`, createdIso);
          stats.sessionsImported++;

          if (asCards) {
            const topicId = `IMP-CM-${sha1Short(`${table}:${recId}:${title}`, 8).toUpperCase()}`;
            const kindRaw = String(row.type || '').toLowerCase();
            const kind = kindRaw.includes('decision') ? 'decision' : (kindRaw.includes('bug') ? 'topic' : 'fact');
            const filesRaw = String(pickField(row, ['files_modified', 'files_read', 'files']) || '').trim();
            let linkedFiles = [];
            if (filesRaw) {
              try {
                const parsedFiles = JSON.parse(filesRaw);
                if (Array.isArray(parsedFiles)) linkedFiles = parsedFiles.map(String);
              } catch {
                linkedFiles = filesRaw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
              }
            }
            saveChronicleCard(db, cfg, {
              topicId,
              projectKey,
              kind,
              moduleTag: 'claude-mem-import',
              title,
              state: 'parked_needs_return',
              epistemicStatus: 'unverified',
              layer2Summary: cleanBody.slice(0, 500),
              goal: String(row.request || title).slice(0, 240),
              canonFacts: [{ text: cleanBody.slice(0, 420) }],
              linkedFiles: linkedFiles.slice(0, 16),
              source: 'claude',
              sessionUid,
              actor: 'import:claude-mem',
              isIndirectOnly: true,
            });
            stats.cardsSaved++;
          }
        } catch {
          stats.errors++;
        }
      }
    }
  } catch (err) {
    return { ok: false, source: 'claude-mem', dbFile, error: err?.message || String(err) };
  } finally {
    try { srcDb?.close(); } catch {}
  }

  return stats;
}

/**
 * Imports a local Markdown / Obsidian / ticket directory into CrossMem:
 * - Indexes all `.md`/`.mdx`/`.txt` files immediately into `source = 'knowledge'` (FTS5 + Pre-Turn Radar)
 * - Optionally registers the folder in `cfg.knowledge.dirs` (or `projectDirs[projectKey]`) so future `crossmem index` stays synced
 * - Optionally seeds structured Chronicle cards (`asCards: true`) from each note's frontmatter & body
 */
export function importFromMarkdownDir(db, cfg = loadConfig(), opts = {}) {
  const rawDir = String(opts.path || opts.dir || '').trim();
  if (!rawDir) {
    return { ok: false, source: 'markdown-dir', error: 'Pass --path <directory> to import Markdown / Obsidian notes.' };
  }
  const absDir = path.resolve(rawDir);
  if (!fs.existsSync(absDir)) {
    return { ok: false, source: 'markdown-dir', error: `Directory not found: ${absDir}` };
  }

  const dryRun = Boolean(opts.dryRun);
  const projectKey = String(opts.projectKey || '').trim();
  const register = opts.register !== false;
  const asCards = Boolean(opts.asCards);

  if (dryRun) {
    const files = [];
    const walk = (d, depth = 0) => {
      if (depth > 6) return;
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        if (ent.isDirectory()) {
          if (!ent.name.startsWith('.') && ent.name !== 'node_modules') walk(path.join(d, ent.name), depth + 1);
        } else if (/\.(md|mdx|markdown|txt)$/i.test(ent.name)) {
          files.push(path.join(d, ent.name));
        }
      }
    };
    walk(absDir);
    return { ok: true, source: 'markdown-dir', dryRun: true, dir: absDir, projectKey: projectKey || 'auto', filesFound: files.length, register, asCards };
  }

  let registered = false;
  if (register) {
    const curKb = (cfg.knowledge && typeof cfg.knowledge === 'object') ? structuredClone(cfg.knowledge) : { dirs: [], projectDirs: {} };
    if (projectKey) {
      curKb.projectDirs = curKb.projectDirs && typeof curKb.projectDirs === 'object' ? curKb.projectDirs : {};
      const list = Array.isArray(curKb.projectDirs[projectKey]) ? curKb.projectDirs[projectKey] : [];
      if (!list.some((p) => path.resolve(p).toLowerCase() === absDir.toLowerCase())) {
        curKb.projectDirs[projectKey] = [...list, absDir];
        patchConfig({ knowledge: curKb });
        registered = true;
      }
    } else {
      const list = Array.isArray(curKb.dirs) ? curKb.dirs : [];
      if (!list.some((p) => path.resolve(typeof p === 'string' ? p : p?.path || '').toLowerCase() === absDir.toLowerCase())) {
        curKb.dirs = [...list, absDir];
        patchConfig({ knowledge: curKb });
        registered = true;
      }
    }
  }

  const idxStats = indexKnowledgeDirs(db, loadConfig(), {
    dirs: [{ dir: absDir, projectKey }],
    force: Boolean(opts.force),
    skipGit: Boolean(opts.skipGit),
  });

  let cardsSaved = 0;
  if (asCards) {
    const rows = db.prepare("SELECT session_uid, project_key, title, file_path FROM sessions WHERE source = 'knowledge' AND cwd = ?").all(absDir);
    for (const r of rows) {
      if (!r.file_path || !fs.existsSync(r.file_path)) continue;
      try {
        const parsed = parseMarkdownDocument(fs.readFileSync(r.file_path, 'utf8'), r.title);
        if (parsed.isManagedMirror || !parsed.body) continue;
        const clean = redactText(parsed.body);
        const topicId = `IMP-MD-${sha1Short(r.file_path.toLowerCase(), 8).toUpperCase()}`;
        saveChronicleCard(db, cfg, {
          topicId,
          projectKey: projectKey || r.project_key || 'global-unassigned',
          kind: 'fact',
          moduleTag: String(parsed.meta.module || 'markdown-kb').slice(0, 40),
          title: parsed.title,
          state: 'parked_needs_return',
          epistemicStatus: 'unverified',
          layer2Summary: clean.slice(0, 480),
          canonFacts: [{ text: clean.slice(0, 420) }],
          linkedFiles: [path.relative(absDir, r.file_path).replace(/\\/g, '/')],
          source: 'knowledge',
          sessionUid: r.session_uid,
          actor: 'import:markdown-dir',
          isIndirectOnly: true,
        });
        cardsSaved++;
      } catch {}
    }
  }

  return {
    ok: true,
    source: 'markdown-dir',
    dir: absDir,
    projectKey: projectKey || 'auto',
    registered,
    indexed: idxStats,
    cardsSaved,
  };
}
