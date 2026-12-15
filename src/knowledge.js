import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isPathExcluded, loadConfig } from './config.js';
import { upsertProject } from './db.js';
import { DOC_EXTRACTABLE_EXTS, extractDocumentToMarkdown } from './doc_extractor.js';
import { extractSignalsFromText, upsertSessionSignals } from './graph.js';
import { isEphemeralCodexScratchPath, listCleanProjects } from './projects.js';
import { resolveProjectKey } from './project_key.js';
import { redactText } from './redactor.js';

export const MANAGED_KB_MARKER = '<!-- crossmem-managed-kb -->';
const SUPPORTED_EXTS = new Set(['.md', '.mdx', '.markdown', '.txt', '.pdf', '.docx', '.xlsx', '.pptx', '.html', '.htm', '.csv', '.tsv']);
const IGNORED_DIRS = new Set([
  '.git', '.hg', '.svn', 'node_modules', '.obsidian', '.trash', '.crossmem-kb',
  'dist', 'build', '.next', '.nuxt', '.venv', 'venv', '__pycache__', 'target', '.cache',
]);
const MAX_FILE_BYTES = 512 * 1024;
const MAX_OFFICE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_WALK_DEPTH = 6;
const MAX_FILES_PER_DIR = 1500;
const CHUNK_TARGET_CHARS = 3200;

function sha1Short(val, len = 16) {
  return crypto.createHash('sha1').update(String(val || '')).digest('hex').slice(0, len);
}

function safeJsonParse(raw, fallback) {
  try { return JSON.parse(String(raw || '')); } catch { return fallback; }
}

function slugifyAscii(str, maxLen = 48) {
  const s = String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9а-яё_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return s || 'card';
}

function yamlEscape(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  if (!s) return '""';
  if (/^[a-zA-Z0-9._/@:-]+$/.test(s) && !/^(?:true|false|null|~|\d+(?:\.\d+)?)$/i.test(s)) {
    return s;
  }
  return JSON.stringify(s);
}

/**
 * Lightweight zero-dependency YAML frontmatter & Markdown outline parser.
 * Supports Obsidian / Jekyll / Hugo / ticket-folder notes cleanly.
 */
export function parseMarkdownDocument(rawText, fallbackTitle = '') {
  const raw = String(rawText || '').replace(/^\uFEFF/, '');
  const meta = {};
  let body = raw;

  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (fmMatch) {
    body = raw.slice(fmMatch[0].length);
    const lines = fmMatch[1].split(/\r?\n/);
    let curArrayKey = '';
    for (const line of lines) {
      const arrItem = line.match(/^\s*-\s+(.+?)\s*$/);
      if (arrItem && curArrayKey) {
        if (!Array.isArray(meta[curArrayKey])) meta[curArrayKey] = [];
        meta[curArrayKey].push(arrItem[1].replace(/^['"]|['"]$/g, '').trim());
        continue;
      }
      const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (!kv) { curArrayKey = ''; continue; }
      const key = kv[1].trim().toLowerCase();
      const valRaw = kv[2].trim();
      if (!valRaw) {
        curArrayKey = key;
        meta[key] = [];
      } else if (valRaw.startsWith('[') && valRaw.endsWith(']')) {
        curArrayKey = '';
        meta[key] = valRaw
          .slice(1, -1)
          .split(',')
          .map((x) => x.replace(/^['"\s]+|['"\s]+$/g, ''))
          .filter(Boolean);
      } else {
        curArrayKey = '';
        meta[key] = valRaw.replace(/^['"]|['"]$/g, '').trim();
      }
    }
  }

  const headings = [];
  for (const m of body.matchAll(/^(#{1,4})\s+(.+?)\s*$/gm)) {
    const clean = m[2].replace(/#+\s*$/, '').trim();
    if (clean) headings.push({ level: m[1].length, text: clean });
  }

  const h1 = headings.find((h) => h.level === 1)?.text || headings[0]?.text || '';
  const title = String(meta.title || h1 || fallbackTitle || 'Untitled note').trim().slice(0, 160);
  const tags = Array.isArray(meta.tags)
    ? meta.tags
    : (typeof meta.tags === 'string' ? meta.tags.split(/[,\s]+/).map((s) => s.replace(/^#/, '').trim()).filter(Boolean) : []);

  return {
    meta,
    title,
    tags: [...new Set(tags)].slice(0, 24),
    headings: headings.slice(0, 40),
    body: body.trim(),
    isManagedMirror: raw.includes(MANAGED_KB_MARKER),
  };
}

function splitMarkdownIntoChunks(body, title = '', maxChars = CHUNK_TARGET_CHARS) {
  const clean = String(body || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sections = clean.split(/(?=^#{1,3}\s+)/m).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const sec of sections) {
    if (!buf) {
      if (sec.length <= maxChars) {
        buf = sec;
      } else {
        for (let i = 0; i < sec.length; i += maxChars) {
          chunks.push(sec.slice(i, i + maxChars).trim());
        }
      }
      continue;
    }
    if ((buf.length + 2 + sec.length) <= maxChars) {
      buf += '\n\n' + sec;
    } else {
      chunks.push(buf);
      if (sec.length <= maxChars) {
        buf = sec;
      } else {
        buf = '';
        for (let i = 0; i < sec.length; i += maxChars) {
          chunks.push(sec.slice(i, i + maxChars).trim());
        }
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks.slice(0, 24).map((c, idx) => (idx === 0 && title && !c.startsWith('#') ? `# ${title}\n\n${c}` : c));
}

function walkKnowledgeFiles(rootDir, maxFiles = MAX_FILES_PER_DIR) {
  const out = [];
  const absRoot = path.resolve(rootDir);
  if (!fs.existsSync(absRoot)) return out;
  const rootSt = fs.statSync(absRoot);
  if (rootSt.isFile()) {
    const ext = path.extname(absRoot).toLowerCase();
    const maxBytes = DOC_EXTRACTABLE_EXTS.has(ext) ? MAX_OFFICE_FILE_BYTES : MAX_FILE_BYTES;
    if (SUPPORTED_EXTS.has(ext) && rootSt.size > 0 && rootSt.size <= maxBytes) {
      out.push({ filePath: absRoot, relPath: path.basename(absRoot), size: rootSt.size, mtimeMs: Math.trunc(rootSt.mtimeMs) });
    }
    return out;
  }

  const walk = (dir, depth = 0) => {
    if (depth > MAX_WALK_DEPTH || out.length >= maxFiles) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (out.length >= maxFiles) break;
      const name = ent.name;
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(name) || name.startsWith('.')) continue;
        walk(path.join(dir, name), depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(name).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;
        if (name === '_kb-index.md') continue;
        const fp = path.join(dir, name);
        try {
          const st = fs.statSync(fp);
          const maxBytes = DOC_EXTRACTABLE_EXTS.has(ext) ? MAX_OFFICE_FILE_BYTES : MAX_FILE_BYTES;
          if (st.size > 0 && st.size <= maxBytes) {
            out.push({
              filePath: fp,
              relPath: path.relative(absRoot, fp).replace(/\\/g, '/'),
              size: st.size,
              mtimeMs: Math.trunc(st.mtimeMs),
            });
          }
        } catch {}
      }
    }
  };
  walk(absRoot, 0);
  return out;
}

/**
 * Collects all configured local knowledge directories (Obsidian Vaults, `docs/`, ticket folders)
 * from global `cfg.knowledge.dirs`, per-project `cfg.knowledge.projectDirs`, and explicit `opts.dirs`.
 */
export function collectConfiguredKnowledgeDirs(cfg = loadConfig(), opts = {}) {
  const kb = (cfg && typeof cfg === 'object' && cfg.knowledge && typeof cfg.knowledge === 'object') ? cfg.knowledge : {};
  const entries = [];
  const seen = new Set();
  const pushEntry = (dirPath, projectKey = '') => {
    const raw = String(dirPath || '').trim();
    if (!raw) return;
    const abs = path.resolve(raw);
    const dedupeKey = `${abs.toLowerCase()}|${projectKey}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    entries.push({ dir: abs, projectKey: String(projectKey || '').trim() });
  };

  if (Array.isArray(opts.dirs)) {
    for (const item of opts.dirs) {
      if (typeof item === 'string') pushEntry(item, opts.projectKey || '');
      else if (item && typeof item === 'object' && item.dir) pushEntry(item.dir, item.projectKey || opts.projectKey || '');
    }
  } else {
    if (Array.isArray(kb.dirs)) {
      for (const d of kb.dirs) {
        if (typeof d === 'string') pushEntry(d, '');
        else if (d && typeof d === 'object' && d.path) pushEntry(d.path, d.projectKey || '');
      }
    }
    if (kb.projectDirs && typeof kb.projectDirs === 'object') {
      for (const [pk, list] of Object.entries(kb.projectDirs)) {
        if (!Array.isArray(list)) continue;
        for (const d of list) pushEntry(d, pk);
      }
    }
  }
  return entries;
}

/**
 * Incrementally indexes local Markdown / Obsidian / ticket-folder knowledge directories
 * into CrossMem's SQLite FTS5 & signal graph (`source = 'knowledge'`) with zero feedback loops
 * (skips CrossMem-managed mirror files) and automatic secret redaction.
 */
export function indexKnowledgeDirs(db, cfg = loadConfig(), opts = {}) {
  const stats = { source: 'knowledge', dirs: 0, scanned: 0, updated: 0, skipped: 0, removed: 0, newTurns: 0, errors: 0 };
  const dirEntries = collectConfiguredKnowledgeDirs(cfg, opts);
  if (!dirEntries.length) return stats;

  const getSess = db.prepare('SELECT mtime_ms, turn_count FROM sessions WHERE session_uid = ?');
  const upsertSess = db.prepare(`
    INSERT INTO sessions(
      session_uid, source, native_id, project_key, title, cwd, git_branch, originator, model_hint,
      file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent, started_at, last_activity_at
    ) VALUES (?, 'knowledge', ?, ?, ?, ?, '', 'markdown', ?, ?, ?, ?, 0, ?, 0, ?, ?)
    ON CONFLICT(session_uid) DO UPDATE SET
      project_key = excluded.project_key,
      title = excluded.title,
      cwd = excluded.cwd,
      model_hint = excluded.model_hint,
      file_path = excluded.file_path,
      file_size = excluded.file_size,
      mtime_ms = excluded.mtime_ms,
      turn_count = excluded.turn_count,
      last_activity_at = excluded.last_activity_at
  `);
  const deleteMsgs = db.prepare('DELETE FROM messages WHERE session_uid = ?');
  const insertMsg = db.prepare(`
    INSERT INTO messages(session_uid, turn_index, native_step, role, text, session_title, tool_summary, created_at)
    VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)
  `);
  const deleteSigs = db.prepare('DELETE FROM session_signals WHERE session_uid = ?');

  const seenSessionUids = new Set();

  for (const entry of dirEntries) {
    if (!fs.existsSync(entry.dir)) continue;
    stats.dirs++;
    const resolvedProjectKey = entry.projectKey
      ? upsertProject(db, {
          projectKey: entry.projectKey,
          label: entry.projectKey,
          gitRemoteNorm: '',
          canonicalPath: entry.dir,
        }, cfg)
      : upsertProject(db, {
          projectKey: 'global-unassigned',
          label: 'Global / No Workspace',
          gitRemoteNorm: '',
          canonicalPath: '',
        }, cfg);

    const files = walkKnowledgeFiles(entry.dir, opts.maxFilesPerDir || MAX_FILES_PER_DIR);
    for (const f of files) {
      if (isPathExcluded(f.filePath, cfg)) continue;
      stats.scanned++;
      const normPath = f.filePath.replace(/\\/g, '/').toLowerCase();
      const nativeId = sha1Short(normPath, 16);
      const sessionUid = `knowledge:${nativeId}`;
      seenSessionUids.add(sessionUid);

      try {
        const existing = getSess.get(sessionUid);
        if (!opts.force && existing && Number(existing.mtime_ms) === f.mtimeMs) {
          stats.skipped++;
          continue;
        }
        const fileExt = path.extname(f.filePath).toLowerCase();
        let parsed;
        if (DOC_EXTRACTABLE_EXTS.has(fileExt)) {
          const ex = extractDocumentToMarkdown(f.filePath);
          if (!ex?.ok || ex.needsVision || !ex.markdown) {
            stats.skipped++;
            continue;
          }
          parsed = {
            meta: { format: ex.format, provider: ex.provider },
            title: (ex.headings?.[0]?.title || path.basename(f.filePath, fileExt)).slice(0, 160),
            tags: [ex.format],
            headings: (ex.headings || []).map((h) => ({ level: h.level, text: h.title })),
            body: ex.markdown,
            isManagedMirror: false,
          };
        } else {
          const raw = fs.readFileSync(f.filePath, 'utf8');
          parsed = parseMarkdownDocument(raw, path.basename(f.filePath, fileExt));
        }
        if (parsed.isManagedMirror) {
          stats.skipped++;
          continue;
        }
        const redactedBody = redactText(parsed.body);
        const chunks = splitMarkdownIntoChunks(redactedBody, parsed.title);
        if (!chunks.length) {
          stats.skipped++;
          continue;
        }

        const fmProjectKey = String(parsed.meta.project_key || parsed.meta.project || '').trim();
        const docProjectKey = fmProjectKey
          ? upsertProject(db, { projectKey: fmProjectKey, label: fmProjectKey, gitRemoteNorm: '', canonicalPath: entry.dir }, cfg)
          : resolvedProjectKey;
        const isoTime = new Date(f.mtimeMs || Date.now()).toISOString();
        const tagLine = parsed.tags.length ? `tags:${parsed.tags.join(',')}` : '';
        const modelHint = parsed.meta.module ? `kb:${parsed.meta.module}` : (tagLine || 'kb:markdown');
        const titleWithRel = parsed.title || f.relPath;

        upsertSess.run(
          sessionUid,
          nativeId,
          docProjectKey,
          titleWithRel,
          entry.dir,
          modelHint.slice(0, 120),
          f.filePath,
          Number(f.size || 0),
          f.mtimeMs,
          chunks.length,
          isoTime,
          isoTime
        );

        deleteMsgs.run(sessionUid);
        deleteSigs.run(sessionUid);

        const toolSummary = [f.relPath, parsed.tags.length ? `#${parsed.tags.join(' #')}` : ''].filter(Boolean).join(' · ').slice(0, 220);
        for (let i = 0; i < chunks.length; i++) {
          insertMsg.run(sessionUid, i, i + 1, chunks[i], `${titleWithRel} (${f.relPath})`, toolSummary, isoTime);
        }

        const sigs = extractSignalsFromText(`${titleWithRel}\n${f.relPath}\n${parsed.tags.join(' ')}\n${redactedBody.slice(0, 4000)}`);
        sigs.files.add(f.relPath.toLowerCase());
        for (const t of parsed.tags) {
          if (t.length >= 2) sigs.entities.add(t.toLowerCase());
        }
        if (sigs.files.size || sigs.entities.size || sigs.citations.size) {
          upsertSessionSignals(db, sessionUid, sigs);
        }

        stats.updated++;
        stats.newTurns += Math.max(0, chunks.length - Number(existing?.turn_count || 0));
      } catch {
        stats.errors++;
      }
    }
  }

  // Clean up deleted knowledge files when scanning global configured dirs
  if (!opts.dirs) {
    const existingKb = db.prepare("SELECT session_uid, file_path FROM sessions WHERE source = 'knowledge'").all();
    const delSess = db.prepare('DELETE FROM sessions WHERE session_uid = ?');
    for (const row of existingKb) {
      if (seenSessionUids.has(row.session_uid)) continue;
      if (!row.file_path || !fs.existsSync(row.file_path)) {
        deleteMsgs.run(row.session_uid);
        deleteSigs.run(row.session_uid);
        delSess.run(row.session_uid);
        stats.removed++;
      }
    }
  }

  return stats;
}

/**
 * Sub-5ms FTS5 lookup over indexed local Markdown / Obsidian / ticket-folder documents
 * for Pre-Turn Radar injection so agents never forget to consult project `.md` notes!
 */
export function queryKnowledgeHitsForRadar(db, opts = {}) {
  const queryText = String(opts.queryText || '').trim();
  const limit = Math.max(1, Math.min(5, Number(opts.limit || 3)));
  if (!queryText) return [];

  const stopRe = /^(как|что|это|для|или|при|без|про|надо|можно|нужно|будет|есть|если|тоже|ещё|еще|там|тут|вот|все|всё|просто|чтобы|the|and|for|with|that|this|from|have|not|are|was|were|will|can|just|also|about)$/i;
  const tokens = [...new Set((queryText.toLowerCase().match(/[a-zа-яё0-9_./-]{3,}/gi) || [])
    .map((t) => t.replace(/^[-./]+|[-./]+$/g, ''))
    .filter((t) => t.length >= 3 && !stopRe.test(t))
  )].slice(0, 10);
  if (!tokens.length) return [];

  const hasKb = db.prepare("SELECT 1 FROM sessions WHERE source = 'knowledge' LIMIT 1").get();
  if (!hasKb) return [];

  const ftsExpr = tokens.map((t) => `"${t.replace(/"/g, '')}"*`).join(' OR ');
  const projectKeys = Array.isArray(opts.projectKeys)
    ? opts.projectKeys.map((k) => String(k || '').trim()).filter((k) => k && k !== 'global-unassigned' && k !== 'all')
    : [];
  try {
    let rows;
    if (projectKeys.length) {
      const ph = projectKeys.map(() => '?').join(', ');
      rows = db.prepare(`
        SELECT s.session_uid AS sessionUid, s.title, s.file_path AS filePath, s.project_key AS projectKey,
               m.turn_index AS turnIndex, m.tool_summary AS meta,
               snippet(messages_fts, 0, '[', ']', '…', 28) AS snippet,
               bm25(messages_fts) AS raw_bm25
        FROM messages_fts
        JOIN messages m ON m.id = messages_fts.rowid
        JOIN sessions s ON s.session_uid = m.session_uid
        WHERE s.source = 'knowledge'
          AND (s.project_key IN (${ph}) OR s.project_key = 'global-unassigned')
          AND messages_fts MATCH ?
        ORDER BY raw_bm25 ASC
        LIMIT ?
      `).all(...projectKeys, ftsExpr, limit * 2);
    } else {
      rows = db.prepare(`
        SELECT s.session_uid AS sessionUid, s.title, s.file_path AS filePath, s.project_key AS projectKey,
               m.turn_index AS turnIndex, m.tool_summary AS meta,
               snippet(messages_fts, 0, '[', ']', '…', 28) AS snippet,
               bm25(messages_fts) AS raw_bm25
        FROM messages_fts
        JOIN messages m ON m.id = messages_fts.rowid
        JOIN sessions s ON s.session_uid = m.session_uid
        WHERE s.source = 'knowledge' AND messages_fts MATCH ?
        ORDER BY raw_bm25 ASC
        LIMIT ?
      `).all(ftsExpr, limit * 2);
    }
    const deduped = [];
    const seenPath = new Set();
    for (const r of rows) {
      const k = String(r.filePath || r.sessionUid);
      if (seenPath.has(k)) continue;
      seenPath.add(k);
      deduped.push({
        sessionUid: r.sessionUid,
        title: r.title,
        filePath: r.filePath,
        projectKey: r.projectKey,
        meta: r.meta || '',
        snippet: String(r.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 260),
      });
      if (deduped.length >= limit) break;
    }
    return deduped;
  } catch {
    return [];
  }
}

function renderCardMarkdown(row) {
  const l3 = safeJsonParse(row.layer3_json, {});
  const files = safeJsonParse(row.linked_files_json, []);
  const facts = Array.isArray(l3.canonFacts) ? l3.canonFacts : [];
  const nextSteps = Array.isArray(l3.nextSteps) ? l3.nextSteps : [];
  const branches = Array.isArray(l3.optionBranches) ? l3.optionBranches : [];
  const adopted = l3.adoptedBranch || branches.find((b) => b && b.status === 'adopted') || null;
  const rejected = [
    ...(Array.isArray(l3.rejectedAlternatives) ? l3.rejectedAlternatives : []),
    ...branches.filter((b) => b && b.status && b.status !== 'adopted' && b.status !== 'candidate'),
  ];
  const defects = Array.isArray(l3.knownDefects) ? l3.knownDefects : [];

  const lines = [
    '---',
    `topic_id: ${yamlEscape(row.topic_id)}`,
    `title: ${yamlEscape(row.title)}`,
    `kind: ${yamlEscape(row.kind || 'topic')}`,
    `state: ${yamlEscape(row.state || 'foreground_active')}`,
    `trust: ${yamlEscape(row.epistemic_status || 'unverified')}`,
    `module: ${yamlEscape(row.module_tag || '')}`,
    `project_key: ${yamlEscape(row.project_key || '')}`,
    `pinned: ${row.pinned ? 'true' : 'false'}`,
    `version: ${Number(row.version || 1)}`,
    `updated_at: ${yamlEscape(row.updated_at || '')}`,
    `managed_by: crossmem`,
    '---',
    MANAGED_KB_MARKER,
    '',
    `# [${row.topic_id}] ${row.title}`,
    '',
  ];

  if (l3.goal) lines.push('## Goal', '', String(l3.goal).trim(), '');
  if (row.layer2_summary) lines.push('## Summary', '', String(row.layer2_summary).trim(), '');
  if (l3.rationale) lines.push('## Rationale', '', String(l3.rationale).trim(), '');

  if (facts.length) {
    lines.push('## Canon Facts', '');
    for (let i = 0; i < facts.length; i++) {
      const f = facts[i];
      const txt = typeof f === 'string' ? f : String(f?.text || '').trim();
      const st = typeof f === 'object' && f?.status ? ` (${f.status})` : '';
      if (txt) lines.push(`- **[F${i + 1}]**${st} ${txt}`);
    }
    lines.push('');
  }

  if (adopted && (adopted.title || adopted.summary || adopted.label)) {
    lines.push('## Adopted Decision', '');
    const head = adopted.title || adopted.label || '';
    const sum = adopted.summary || adopted.rationale || '';
    lines.push(`**${head}**${sum ? `: ${sum}` : ''}`, '');
  }

  if (rejected.length) {
    lines.push('## Rejected Alternatives', '');
    for (const r of rejected) {
      const txt = typeof r === 'string' ? r : `${r?.title || r?.option || ''}${r?.reason ? `: ${r.reason}` : ''}`.trim();
      if (txt) lines.push(`- ${txt}`);
    }
    lines.push('');
  }

  const openDefects = defects.filter((d) => typeof d === 'string' || d?.status !== 'resolved');
  if (openDefects.length) {
    lines.push('## Known Defects', '');
    for (const d of openDefects) {
      const txt = typeof d === 'string' ? d : String(d?.text || d?.title || '').trim();
      if (txt) lines.push(`- ${txt}`);
    }
    lines.push('');
  }

  if (nextSteps.length) {
    lines.push('## Next Steps', '');
    for (const ns of nextSteps) {
      const txt = typeof ns === 'string' ? ns : String(ns?.text || '').trim();
      if (txt) lines.push(`- [ ] ${txt}`);
    }
    lines.push('');
  }

  if (files.length) {
    lines.push('## Linked Files', '');
    for (const fp of files) {
      if (fp) lines.push(`- \`${fp}\``);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}

/**
 * Mirrors Chronicle cards into clean, Git-friendly, Obsidian-compatible Markdown files
 * (`<targetDir>/cards/<topicId>-<slug>.md`) plus an auto-generated `<targetDir>/_kb-index.md`
 * ready to be linked from `AGENTS.md` / `CLAUDE.md`.
 * Strictly touches only files bearing `<!-- crossmem-managed-kb -->`.
 */
export function mirrorChronicleToMarkdown(db, cfg = loadConfig(), opts = {}) {
  const rawProjectKey = String(opts.projectKey || '').trim();
  let projectKey = rawProjectKey;
  if (rawProjectKey && rawProjectKey !== 'all') {
    const direct = db.prepare(
      'SELECT project_key FROM projects WHERE project_key = ? OR LOWER(label) = LOWER(?) LIMIT 1'
    ).get(rawProjectKey, rawProjectKey);
    if (direct?.project_key) {
      projectKey = direct.project_key;
    } else {
      const resolved = resolveProjectKey(rawProjectKey, { skipGit: true }).projectKey;
      const byRes = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(resolved);
      if (byRes?.project_key) projectKey = byRes.project_key;
    }
  }
  const targetDir = path.resolve(String(opts.targetDir || cfg?.knowledge?.mirrorDir || '.crossmem-kb'));
  const includeArchived = opts.includeArchived !== false;
  const dryRun = Boolean(opts.dryRun);

  let rows;
  if (projectKey && projectKey !== 'all') {
    rows = db.prepare(`
      SELECT topic_id, project_key, parent_topic_id, kind, module_tag, title, state, epistemic_status,
             pinned, version, layer2_summary, layer3_json, linked_files_json, updated_at
      FROM chronicle_topics
      WHERE project_key = ?
      ORDER BY pinned DESC, updated_at DESC
    `).all(projectKey);
  } else {
    rows = db.prepare(`
      SELECT topic_id, project_key, parent_topic_id, kind, module_tag, title, state, epistemic_status,
             pinned, version, layer2_summary, layer3_json, linked_files_json, updated_at
      FROM chronicle_topics
      ORDER BY pinned DESC, updated_at DESC
    `).all();
  }

  const closedStates = new Set(['completed_archived', 'superseded_archived', 'frozen', 'rejected_obsolete', 'superseded', 'abandoned']);
  const filtered = includeArchived ? rows : rows.filter((r) => !closedStates.has(r.state));
  const cardsDir = path.join(targetDir, 'cards');
  const indexPath = path.join(targetDir, '_kb-index.md');

  const planned = [];
  const writtenNames = new Set();
  for (const row of filtered) {
    const fileName = `${slugifyAscii(row.topic_id, 28)}-${slugifyAscii(row.title, 42)}.md`;
    writtenNames.add(fileName);
    planned.push({
      row,
      fileName,
      relPath: `cards/${fileName}`,
      absPath: path.join(cardsDir, fileName),
      content: renderCardMarkdown(row),
    });
  }

  const active = planned.filter((p) => p.row.state === 'foreground_active' || p.row.state === 'active_defect_subtask' || p.row.pinned);
  const parked = planned.filter((p) => !active.includes(p) && !closedStates.has(p.row.state));
  const archived = planned.filter((p) => !active.includes(p) && closedStates.has(p.row.state));

  const formatEntry = (p) => {
    const mod = p.row.module_tag ? ` \`${p.row.module_tag}\`` : '';
    const pin = p.row.pinned ? ' ★' : '';
    const sum = p.row.layer2_summary ? ` — ${String(p.row.layer2_summary).replace(/\s+/g, ' ').trim().slice(0, 140)}` : '';
    const wikiTarget = `cards/${p.fileName.replace(/\.md$/i, '')}`;
    return `- [${p.row.topic_id}](${p.relPath}) (**${p.row.title}**${pin}${mod} · [[${wikiTarget}|Obsidian]])${sum}`;
  };

  const indexLines = [
    MANAGED_KB_MARKER,
    `# CrossMem Knowledge Base Index${projectKey && projectKey !== 'all' ? ` (${projectKey})` : ''}`,
    '',
    `> Auto-generated by CrossMem Chronicle Mirror · ${planned.length} cards (${active.length} active · ${parked.length} context/radar · ${archived.length} archived).`,
    '> Link this file in `AGENTS.md` or `CLAUDE.md`, or open this folder directly as an Obsidian Vault.',
    '',
  ];

  if (active.length) {
    indexLines.push('## Active Focus (Plane 1)', '', ...active.map(formatEntry), '');
  }
  if (parked.length) {
    indexLines.push('## Context & Open Radar (Planes 2–3)', '', ...parked.map(formatEntry), '');
  }
  if (archived.length) {
    indexLines.push('## Archived / Superseded', '', ...archived.map(formatEntry), '');
  }
  if (!planned.length) {
    indexLines.push('_No Chronicle cards found yet for this scope._', '');
  }
  const indexContent = indexLines.join('\n').trimEnd() + '\n';

  let written = 0;
  let unchanged = 0;
  let removed = 0;

  if (!dryRun) {
    fs.mkdirSync(cardsDir, { recursive: true });
    for (const p of planned) {
      if (fs.existsSync(p.absPath)) {
        try {
          if (fs.readFileSync(p.absPath, 'utf8') === p.content) {
            unchanged++;
            continue;
          }
        } catch {}
      }
      fs.writeFileSync(p.absPath, p.content, 'utf8');
      written++;
    }
    // Remove stale managed card files ONLY (never delete user-authored notes!)
    try {
      for (const fname of fs.readdirSync(cardsDir)) {
        if (!fname.endsWith('.md') || writtenNames.has(fname)) continue;
        const fp = path.join(cardsDir, fname);
        try {
          const head = fs.readFileSync(fp, 'utf8').slice(0, 1200);
          if (head.includes(MANAGED_KB_MARKER)) {
            fs.unlinkSync(fp);
            removed++;
          }
        } catch {}
      }
    } catch {}
    fs.writeFileSync(indexPath, indexContent, 'utf8');
  }

  return {
    ok: true,
    dryRun,
    projectKey: projectKey || 'all',
    targetDir,
    indexPath,
    cardsDir,
    totalCards: planned.length,
    written,
    unchanged,
    removed,
  };
}

/**
 * Auto-mirrors a project's Chronicle to Markdown when configured (`cfg.knowledge.mirrorEnabled`
 * or `cfg.knowledge.projectMirrors[projectKey]`). Always non-throwing and fast.
 */
export function maybeAutoMirrorChronicle(db, cfg, projectKey = '') {
  try {
    const kb = cfg?.knowledge;
    if (!kb || typeof kb !== 'object') return null;
    const pk = String(projectKey || '').trim();
    const perProjDir = pk && kb.projectMirrors && typeof kb.projectMirrors === 'object'
      ? String(kb.projectMirrors[pk] || '').trim()
      : '';
    if (perProjDir) {
      return mirrorChronicleToMarkdown(db, cfg, { projectKey: pk, targetDir: perProjDir });
    }
    if (kb.mirrorEnabled && kb.mirrorDir) {
      return mirrorChronicleToMarkdown(db, cfg, { projectKey: pk || 'all', targetDir: kb.mirrorDir });
    }
  } catch {}
  return null;
}

/**
 * Live `fs.watch` manager for configured local knowledge directories (Obsidian Vaults, `docs/`, tickets).
 * Debounces saves (~1.2s) and incrementally re-indexes ONLY changed `.md`/`.mdx`/`.txt` files via `mtime_ms`
 * in ~2–5 ms without polling CPU or re-indexing managed mirror files.
 */
export function startKnowledgeFolderWatcher(db, getCfg = () => loadConfig(), opts = {}) {
  const debounceMs = Math.max(80, Number(opts.debounceMs ?? 1200));
  const onUpdated = typeof opts.onUpdated === 'function' ? opts.onUpdated : () => {};
  const watchers = new Map(); // normalizedDir -> { dir, watcher }
  let debounceTimer = null;
  let closed = false;
  let lastSyncAt = 0;
  let lastSyncStats = null;

  function isRelevantFilename(rawName) {
    if (!rawName) return true; // some platforms omit filename on change events
    const norm = String(rawName).replace(/\\/g, '/');
    const parts = norm.split('/').filter(Boolean);
    for (const seg of parts) {
      if (seg.startsWith('.') || IGNORED_DIRS.has(seg)) return false;
    }
    const base = parts[parts.length - 1] || '';
    if (!base || base === '_kb-index.md') return false;
    const ext = path.extname(base).toLowerCase();
    // Allow directory renames (no ext) or supported text/markdown extensions
    return !ext || SUPPORTED_EXTS.has(ext);
  }

  function scheduleSync() {
    if (closed) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (closed) return;
      try {
        const cfg = getCfg();
        if (cfg?.knowledge?.enabled === false) return;
        const stats = indexKnowledgeDirs(db, cfg, { skipGit: true });
        lastSyncAt = Date.now();
        lastSyncStats = stats;
        if ((stats.updated || 0) > 0 || (stats.removed || 0) > 0) {
          try { onUpdated(stats); } catch {}
        }
      } catch {}
    }, debounceMs);
    debounceTimer.unref?.();
  }

  function attachDir(dirPath) {
    const abs = path.resolve(dirPath);
    const key = abs.toLowerCase();
    if (watchers.has(key) || !fs.existsSync(abs)) return;
    let w = null;
    try {
      w = fs.watch(abs, { recursive: true, persistent: false }, (_ev, fname) => {
        if (isRelevantFilename(fname)) scheduleSync();
      });
    } catch {
      try {
        w = fs.watch(abs, { persistent: false }, (_ev, fname) => {
          if (isRelevantFilename(fname)) scheduleSync();
        });
      } catch {}
    }
    if (w) {
      w.on('error', () => {});
      watchers.set(key, { dir: abs, watcher: w });
    }
  }

  function refresh() {
    if (closed) return getStatus();
    const cfg = getCfg();
    const desired = new Map();
    if (cfg?.knowledge?.enabled !== false) {
      for (const entry of collectConfiguredKnowledgeDirs(cfg)) {
        if (entry?.dir && fs.existsSync(entry.dir)) {
          desired.set(path.resolve(entry.dir).toLowerCase(), path.resolve(entry.dir));
        }
      }
    }
    for (const [k, rec] of watchers.entries()) {
      if (!desired.has(k)) {
        try { rec.watcher.close(); } catch {}
        watchers.delete(k);
      }
    }
    for (const abs of desired.values()) {
      attachDir(abs);
    }
    return getStatus();
  }

  function getStatus() {
    return {
      active: !closed && watchers.size > 0,
      watchingDirs: [...watchers.values()].map((r) => r.dir),
      debounceMs,
      lastSyncAt,
      lastSyncStats,
    };
  }

  function close() {
    closed = true;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    for (const rec of watchers.values()) {
      try { rec.watcher.close(); } catch {}
    }
    watchers.clear();
  }

  refresh();
  return { refresh, scheduleSync, getStatus, close };
}

function quickCountMarkdownFiles(rootDir, maxDepth = 3, maxCount = 120) {
  let count = 0;
  const walk = (dir, depth) => {
    if (depth > maxDepth || count >= maxCount) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (count >= maxCount) break;
      const name = ent.name;
      if (ent.isDirectory()) {
        if (IGNORED_DIRS.has(name) || name.startsWith('.')) continue;
        walk(path.join(dir, name), depth + 1);
      } else if (ent.isFile()) {
        if (name === '_kb-index.md') continue;
        const ext = path.extname(name).toLowerCase();
        if (ext === '.md' || ext === '.mdx' || ext === '.markdown') count++;
      }
    }
  };
  walk(rootDir, 0);
  return count;
}

function readObsidianVaultDirs() {
  const out = [];
  const candidates = [];
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    candidates.push(path.join(appData, 'obsidian', 'obsidian.json'));
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(os.homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json'));
  } else {
    candidates.push(path.join(os.homedir(), '.config', 'obsidian', 'obsidian.json'));
  }
  for (const cfgFile of candidates) {
    try {
      if (!fs.existsSync(cfgFile)) continue;
      const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      const vaults = parsed?.vaults && typeof parsed.vaults === 'object' ? Object.values(parsed.vaults) : [];
      for (const v of vaults) {
        const vp = String(v?.path || '').trim();
        if (vp && fs.existsSync(vp) && fs.statSync(vp).isDirectory()) {
          out.push({ dir: path.resolve(vp), label: path.basename(vp) || 'Obsidian Vault', isObsidian: true });
        }
      }
    } catch {}
  }
  return out;
}

/**
 * Discovers real user project folders & Obsidian vaults already known across connected IDEs
 * (`projects.canonical_paths_json`, recent `sessions.cwd`, and local Obsidian config),
 * counting Markdown files quickly so the Setup Wizard can offer 1-click folder checkboxes.
 */
export function discoverSuggestedKnowledgeDirs(db, cfg = loadConfig(), opts = {}) {
  const limit = Math.max(4, Math.min(30, Number(opts.limit || 16)));
  const configured = collectConfiguredKnowledgeDirs(cfg);
  const configuredSet = new Set(configured.map((e) => path.resolve(e.dir).toLowerCase()));
  const seen = new Set();
  const candidates = [];

  const pushCand = (rawDir, meta = {}) => {
    const clean = String(rawDir || '').trim().replace(/^(\\\\\?\\|\/\/\?\/)/, '');
    if (!clean) return;
    let abs;
    try { abs = path.resolve(clean).replace(/^(\\\\\?\\|\/\/\?\/)/, ''); } catch { return; }
    const key = abs.toLowerCase();
    if (seen.has(key)) return;
    if (isEphemeralCodexScratchPath(abs) || isPathExcluded(abs, cfg)) return;
    try {
      if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return;
    } catch {
      return;
    }
    seen.add(key);
    candidates.push({
      dir: abs,
      label: String(meta.label || path.basename(abs) || abs).slice(0, 64),
      projectKey: String(meta.projectKey || ''),
      source: String(meta.source || ''),
      isObsidian: Boolean(meta.isObsidian),
      alreadyAdded: configuredSet.has(key),
    });
  };

  // 1. Local Obsidian vaults (global knowledge by default)
  for (const v of readObsidianVaultDirs()) {
    pushCand(v.dir, { label: `Obsidian · ${v.label}`, projectKey: '', source: 'obsidian', isObsidian: true });
  }

  // 2. Native & active projects across AntiGravity, Codex, OpenCode, Claude
  if (db) {
    try {
      const projs = listCleanProjects(db, { includeUnassigned: false, limit: 40 });
      for (const p of projs) {
        const paths = Array.isArray(p.canonicalPaths) ? p.canonicalPaths : [];
        for (const cp of paths.slice(0, 2)) {
          pushCand(cp, {
            label: p.label || path.basename(cp),
            projectKey: p.projectKey || '',
            source: p.nativeSource || 'project',
          });
        }
      }
    } catch {}
    // 3. Recent session working directories not yet covered
    try {
      const rows = db.prepare(`
        SELECT cwd, source, project_key, MAX(last_activity_at) AS last_ts
        FROM sessions
        WHERE coalesce(cwd, '') != '' AND source != 'knowledge' AND coalesce(is_subagent, 0) = 0
        GROUP BY cwd
        ORDER BY last_ts DESC
        LIMIT 25
      `).all();
      for (const r of rows) {
        pushCand(r.cwd, {
          label: path.basename(String(r.cwd || '')) || r.cwd,
          projectKey: r.project_key && r.project_key !== 'global-unassigned' ? r.project_key : '',
          source: r.source || '',
        });
      }
    } catch {}
  }

  const enriched = [];
  for (const c of candidates.slice(0, 24)) {
    const mdCount = quickCountMarkdownFiles(c.dir, 3, 120);
    if (c.isObsidian || c.alreadyAdded || mdCount > 0) {
      enriched.push({ ...c, mdCount });
    }
  }

  enriched.sort((a, b) => {
    if (a.isObsidian !== b.isObsidian) return a.isObsidian ? -1 : 1;
    if (a.alreadyAdded !== b.alreadyAdded) return a.alreadyAdded ? -1 : 1;
    if (b.mdCount !== a.mdCount) return b.mdCount - a.mdCount;
    return a.label.localeCompare(b.label);
  });

  return enriched.slice(0, limit);
}
