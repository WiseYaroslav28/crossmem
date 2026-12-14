import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isPathExcluded } from '../config.js';
import { upsertProject } from '../db.js';
import { extractSignalsFromText, upsertSessionSignals } from '../graph.js';
import { resolveProjectKey } from '../project_key.js';
import { loadAntigravityNativeProjects } from '../projects.js';
import { redactText } from '../redactor.js';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const NOISY_MEDIA_FILE_RE = /^(?:media_|step_|final_step_|screen_|image|img_|screenshot)/i;

// Native raw_summary is protobuf. Only visit requested byte fields, never
// recursively decode arbitrary content or look for titles by scanning strings.
function summaryFields(bytes, wanted) {
  const fields = new Map();
  let pos = 0;
  function varint() {
    let value = 0;
    for (let i = 0; i < 10 && pos < bytes.length; i++) {
      const b = bytes[pos++];
      if (i === 9 && b > 1) break;
      value += (b & 127) * 2 ** (7 * i);
      if (b < 128) return value;
    }
    throw new Error('Malformed summary varint');
  }
  for (let count = 0; pos < bytes.length; count++) {
    const tag = varint();
    if (count >= 4096 || tag < 8 || tag > 0xffffffff) throw new Error('Invalid summary field');
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 0) { varint(); continue; }
    if (wire !== 1 && wire !== 2 && wire !== 5) throw new Error('Unsupported summary field');
    const size = wire === 2 ? varint() : wire === 1 ? 8 : 4;
    if (size > bytes.length - pos) throw new Error('Truncated summary field');
    if (wire === 2 && wanted.includes(field)) {
      if (!fields.has(field)) fields.set(field, []);
      fields.get(field).push(bytes.subarray(pos, pos + size));
    }
    pos += size;
  }
  return fields;
}

/** Read just the selected chat's native title. Unrecognized formats keep the indexed fallback. */
export function lookupAntigravityDisplayTitle(convId, summariesDbPath) {
  if (!UUID_RE.test(convId) || !summariesDbPath) return '';
  let src;
  try {
    src = new DatabaseSync(summariesDbPath, { readOnly: true });
    const edge = src.prepare('SELECT parent_id FROM conversation_parents WHERE conversation_id = ? LIMIT 1').get(convId);
    if (edge && (!UUID_RE.test(edge.parent_id) || edge.parent_id === convId)) return '';
    const row = src.prepare(
      "SELECT raw_summary FROM conversation_summaries WHERE conversation_id = ? AND typeof(raw_summary) = 'blob' AND length(raw_summary) BETWEEN 1 AND ? LIMIT 1"
    ).get(edge ? edge.parent_id : convId, 256 * 1024);
    if (!row) return '';

    // Field 1 is the main title. A /btw title belongs to exactly one 15 → 18
    // record whose field 1 matches the child UUID. Never borrow a sibling's title.
    const root = summaryFields(row.raw_summary, edge ? [15] : [1]);
    let titles = root.get(1);
    if (edge) {
      const target = Buffer.from(convId);
      for (const group of root.get(15) || []) {
        for (const record of summaryFields(group, [18]).get(18) || []) {
          const child = summaryFields(record, [1, 2]);
          const ids = child.get(1);
          if (ids?.length !== 1 || !target.equals(ids[0])) continue;
          if (titles) return '';
          titles = child.get(2) || [];
        }
      }
    }
    if (titles?.length !== 1 || titles[0].length > 4096) return '';
    const title = new TextDecoder('utf-8', { fatal: true }).decode(titles[0]).trim();
    if (/[\x00-\x1f\x7f]/.test(title)) return '';
    return redactText(title, { maxLen: 140 });
  } catch {
    return '';
  } finally {
    try { src?.close(); } catch {}
  }
}

function parseWorkspaceUriField(raw) {
  if (!raw) return '';
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(arr) && arr[0]) return String(arr[0]);
  } catch {
    const s = String(raw).trim();
    if (s && !s.startsWith('[')) return s;
  }
  return '';
}

/**
 * Fast read-only lookup of live session metadata (`isSubagent`, `projectId`)
 * directly from AntiGravity's `conversation_summaries.db` before incremental
 * transcript indexing has written the session into `memory.db`.
 */
export function lookupAntigravityLiveSessionMeta(convId, summariesDbPath) {
  const cid = String(convId || '').trim();
  if (!UUID_RE.test(cid) || !summariesDbPath || !fs.existsSync(summariesDbPath)) return null;
  let src = null;
  try {
    src = new DatabaseSync(summariesDbPath, { readOnly: true });
    let row = null;
    try {
      row = src.prepare(
        "SELECT COALESCE(parent_conversation_id, '') AS pid, COALESCE(agent_name, '') AS agent, COALESCE(project_id, '') AS project_id, COALESCE(workspace_uris, '') AS workspace_uris FROM conversation_summaries WHERE conversation_id = ? LIMIT 1"
      ).get(cid);
    } catch {
      row = src.prepare(
        "SELECT COALESCE(parent_conversation_id, '') AS pid, COALESCE(agent_name, '') AS agent, COALESCE(workspace_uris, '') AS workspace_uris FROM conversation_summaries WHERE conversation_id = ? LIMIT 1"
      ).get(cid);
    }
    if (!row) return null;
    const pid = String(row.pid || '').trim();
    const agent = String(row.agent || '').trim();
    const projectId = String(row.project_id || '').trim();
    return {
      isSubagent: Boolean(pid || agent),
      projectId: projectId && projectId !== 'outside-of-project' ? projectId : '',
      workspaceUri: parseWorkspaceUriField(row.workspace_uris),
    };
  } catch {
    return null;
  } finally {
    try { src?.close(); } catch {}
  }
}

/**
 * Looks up AntiGravity `/btw` side-question parent linkage directly from
 * `conversation_summaries.db -> conversation_parents` (read-only, safe on older DBs).
 * Returns `null` for regular main chats and autonomous subagents.
 */
export function lookupAntigravitySideParent(convId, summariesDbPath) {
  const cid = String(convId || '').trim();
  if (!UUID_RE.test(cid) || !summariesDbPath || !fs.existsSync(summariesDbPath)) return null;
  let src = null;
  try {
    src = new DatabaseSync(summariesDbPath, { readOnly: true });
    // Subagents live in `conversation_summaries` with `parent_conversation_id != ''` — never treat them as `/btw`
    try {
      const subRow = src.prepare(
        "SELECT COALESCE(parent_conversation_id, '') AS pid, COALESCE(agent_name, '') AS agent FROM conversation_summaries WHERE conversation_id = ? LIMIT 1"
      ).get(cid);
      if (subRow && (String(subRow.pid || '').trim() || String(subRow.agent || '').trim())) {
        return null;
      }
    } catch {}

    const getParent = src.prepare('SELECT parent_id FROM conversation_parents WHERE conversation_id = ? LIMIT 1');
    const first = getParent.get(cid);
    const parentId = String(first?.parent_id || '').trim();
    if (!UUID_RE.test(parentId) || parentId === cid) return null;

    let rootParentId = parentId;
    const seen = new Set([cid, parentId]);
    for (let depth = 0; depth < 5; depth++) {
      const up = getParent.get(rootParentId);
      const nextId = String(up?.parent_id || '').trim();
      if (!UUID_RE.test(nextId) || seen.has(nextId)) break;
      seen.add(nextId);
      rootParentId = nextId;
    }

    let parentMeta = null;
    try {
      parentMeta = src.prepare(`
        SELECT title, workspace_uris, COALESCE(project_id, '') AS project_id
        FROM conversation_summaries WHERE conversation_id = ? LIMIT 1
      `).get(rootParentId);
    } catch {
      try {
        parentMeta = src.prepare(`
          SELECT title, workspace_uris FROM conversation_summaries WHERE conversation_id = ? LIMIT 1
        `).get(rootParentId);
      } catch {}
    }

    return {
      convId: cid,
      parentId,
      rootParentId,
      parentTitle: String(parentMeta?.title || '').trim(),
      parentProjectId: String(parentMeta?.project_id || '').trim(),
      parentWorkspaceUri: parseWorkspaceUriField(parentMeta?.workspace_uris),
    };
  } catch {
    return null;
  } finally {
    try { src?.close(); } catch {}
  }
}

/**
 * Lists all `/btw` side-question conversation IDs branched from `parentConvId`
 * (strictly excluding autonomous subagents).
 */
export function listAntigravitySideChats(parentConvId, summariesDbPath) {
  const pid = String(parentConvId || '').trim();
  if (!UUID_RE.test(pid) || !summariesDbPath || !fs.existsSync(summariesDbPath)) return [];
  let src = null;
  try {
    src = new DatabaseSync(summariesDbPath, { readOnly: true });
    let rows = [];
    try {
      rows = src.prepare(`
        SELECT cp.conversation_id
        FROM conversation_parents cp
        LEFT JOIN conversation_summaries cs ON cs.conversation_id = cp.conversation_id
        WHERE cp.parent_id = ?
          AND COALESCE(cs.agent_name, '') = ''
          AND COALESCE(cs.nesting_depth, 0) = 0
      `).all(pid);
    } catch {
      rows = src.prepare('SELECT conversation_id FROM conversation_parents WHERE parent_id = ?').all(pid);
    }
    return rows
      .map((r) => String(r.conversation_id || '').trim())
      .filter((id) => UUID_RE.test(id) && id !== pid);
  } catch {
    return [];
  } finally {
    try { src?.close(); } catch {}
  }
}

function loadSummariesMap(summariesDbPath) {
  const map = new Map();
  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) return map;
  let src = null;
  try {
    src = new DatabaseSync(summariesDbPath, { readOnly: true });
    let rows;
    try {
      rows = src.prepare(`
        SELECT conversation_id, title, workspace_uris, last_modified_time,
               COALESCE(parent_conversation_id, '') AS parent_id,
               COALESCE(project_id, '') AS project_id
        FROM conversation_summaries
      `).all();
    } catch {
      rows = src.prepare(`
        SELECT conversation_id, title, workspace_uris, last_modified_time,
               COALESCE(parent_conversation_id, '') AS parent_id
        FROM conversation_summaries
      `).all();
    }
    for (const r of rows) {
      const cid = String(r.conversation_id || '');
      if (!UUID_RE.test(cid)) continue;
      const wsPath = parseWorkspaceUriField(r.workspace_uris);
      const rawLm = r.last_modified_time ? String(r.last_modified_time).trim().replace(' ', 'T') : '';
      const lastModified = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(rawLm) ? `${rawLm}Z` : rawLm;
      map.set(cid, {
        title: String(r.title || '').trim(),
        workspaceUri: wsPath,
        lastModified,
        projectId: String(r.project_id || '').trim(),
        isSubagent: Boolean(r.parent_id && String(r.parent_id).trim() !== ''),
        parentConvId: '',
        rootParentConvId: '',
        isSideQuestion: false,
      });
    }

    // Load `/btw` side-question parent relationships from `conversation_parents`
    // so `/btw` branches automatically inherit their parent chat's project & workspace!
    try {
      const parentRows = src.prepare('SELECT conversation_id, parent_id FROM conversation_parents').all();
      const parentEdge = new Map();
      for (const pr of parentRows) {
        const cid = String(pr.conversation_id || '').trim();
        const pid = String(pr.parent_id || '').trim();
        if (UUID_RE.test(cid) && UUID_RE.test(pid) && cid !== pid) {
          parentEdge.set(cid, pid);
        }
      }
      for (const [cid, pid] of parentEdge.entries()) {
        const existing = map.get(cid);
        if (existing?.isSubagent) continue; // Keep autonomous subagents distinct from `/btw`
        let rootPid = pid;
        const seen = new Set([cid, pid]);
        for (let depth = 0; depth < 5; depth++) {
          const up = parentEdge.get(rootPid);
          if (!up || seen.has(up)) break;
          seen.add(up);
          rootPid = up;
        }
        const parentMeta = map.get(rootPid) || map.get(pid) || null;
        if (existing) {
          existing.parentConvId = pid;
          existing.rootParentConvId = rootPid;
          existing.isSideQuestion = true;
          if (!existing.workspaceUri && parentMeta?.workspaceUri) existing.workspaceUri = parentMeta.workspaceUri;
          if ((!existing.projectId || existing.projectId === 'outside-of-project') && parentMeta?.projectId && parentMeta.projectId !== 'outside-of-project') {
            existing.projectId = parentMeta.projectId;
          }
        } else {
          map.set(cid, {
            title: '',
            workspaceUri: parentMeta?.workspaceUri || '',
            lastModified: '',
            projectId: parentMeta?.projectId || '',
            isSubagent: false,
            parentConvId: pid,
            rootParentConvId: rootPid,
            isSideQuestion: true,
          });
        }
      }
    } catch {
      // Table may not exist in legacy AntiGravity DB versions
    }
  } catch {
    // Graceful fallback when running outside desktop IDE or locked DB
  } finally {
    try { src?.close(); } catch {}
  }
  return map;
}

function cleanUserRequest(raw) {
  if (typeof raw !== 'string' || !raw) return '';
  let t = raw;
  const m = t.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (m) {
    t = m[1];
  } else {
    t = t.replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '');
    t = t.replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '');
    t = t.replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, '');
  }
  return t.trim();
}

function extractAgyText(val) {
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val.map((x) => (typeof x === 'string' ? x : (typeof x?.text === 'string' ? x.text : ''))).filter(Boolean).join('\n');
  }
  if (val && typeof val === 'object') {
    for (const k of ['text', 'response', 'message', 'summary', 'content']) {
      if (typeof val[k] === 'string' && val[k].trim()) return val[k];
    }
  }
  return '';
}

function extractToolCallsInfo(toolCalls) {
  const names = [];
  const files = [];
  if (!Array.isArray(toolCalls)) return { names, files };
  for (const tc of toolCalls) {
    if (!tc || typeof tc !== 'object') continue;
    const nm = tc.name || tc.tool || tc.tool_name;
    if (nm && names.length < 16) names.push(String(nm));
    const args = tc.arguments || tc.args || tc.input;
    const argStr = typeof args === 'string' ? args : (args && typeof args === 'object' ? JSON.stringify(args) : '');
    if (argStr) {
      const re = /"(?:Path|path|file_path|AbsolutePath|TargetFile|ScriptPath|Cwd)"\s*:\s*"([^"]{2,260})"/g;
      let m;
      while ((m = re.exec(argStr)) !== null) {
        const base = m[1].replace(/\\/g, '/').split('/').pop() || '';
        if (base && !NOISY_MEDIA_FILE_RE.test(base) && files.length < 24) files.push(m[1]);
      }
    }
  }
  return { names: [...new Set(names)], files };
}

function readNewLinesIncremental(filePath, startOffset, maxChunkBytes = 32 * 1024 * 1024) {
  const stat = fs.statSync(filePath);
  let offset = startOffset;
  let reset = false;
  if (stat.size < offset) {
    offset = 0;
    reset = true;
  }
  if (stat.size === offset) {
    return { lines: [], nextOffset: offset, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
  }
  const len = Math.min(stat.size - offset, maxChunkBytes);
  const buf = Buffer.allocUnsafe(len);
  const fd = fs.openSync(filePath, 'r');
  try {
    const bytesRead = fs.readSync(fd, buf, 0, len, offset);
    const slice = buf.subarray(0, bytesRead);
    const lastNl = slice.lastIndexOf(0x0a);
    if (lastNl === -1) {
      if (offset + bytesRead >= stat.size) {
        const tail = slice.toString('utf8').trim();
        if (tail.startsWith('{') && tail.endsWith('}')) {
          return { lines: [tail], nextOffset: offset + bytesRead, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
        }
      }
      return { lines: [], nextOffset: offset, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
    }
    const lines = slice.subarray(0, lastNl + 1).toString('utf8').split(/\r?\n/).filter((l) => l.length > 0);
    return { lines, nextOffset: offset + lastNl + 1, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Incremental read-only indexer for Google AntiGravity 2.0 Desktop
 * (`~/.gemini/antigravity/brain/<uuid>/.system_generated/logs/transcript.jsonl` + `conversation_summaries.db`).
 */
export function indexAntigravitySessions(db, location, cfg, opts = {}) {
  const stats = { source: 'agy', scanned: 0, updated: 0, skipped: 0, newTurns: 0, errors: 0 };
  if (!location?.brainDir || !fs.existsSync(location.brainDir)) return stats;

  const summaries = loadSummariesMap(location.summariesDb);
  const agyNativeProjects = loadAntigravityNativeProjects({
    agyProjectsDir: opts.agyProjectsDir || location.projectsDir,
    cfg,
    skipGit: Boolean(opts.skipGit),
  });
  let dirs;
  try {
    dirs = fs.readdirSync(location.brainDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && UUID_RE.test(d.name))
      // Index parent chats BEFORE their `/btw` side-question branches so manual/native project links inherit in one pass
      .sort((a, b) => (summaries.get(a.name)?.isSideQuestion ? 1 : 0) - (summaries.get(b.name)?.isSideQuestion ? 1 : 0));
  } catch {
    return stats;
  }

  const maxChats = opts.maxChats ? Number(opts.maxChats) : 0;
  const getExisting = db.prepare(
    'SELECT session_uid, project_key, parent_session_uid, title, cwd, file_size, mtime_ms, byte_offset, turn_count, is_subagent, manual_project_lock, started_at, last_activity_at FROM sessions WHERE session_uid = ?'
  );
  const getParentProj = db.prepare('SELECT project_key, cwd FROM sessions WHERE session_uid = ? LIMIT 1');
  const updateParentInherit = db.prepare(
    'UPDATE sessions SET parent_session_uid = ?, project_key = CASE WHEN manual_project_lock = 1 THEN project_key ELSE ? END WHERE session_uid = ?'
  );
  const deleteMsgs = db.prepare('DELETE FROM messages WHERE session_uid = ?');
  const deleteSigs = db.prepare('DELETE FROM session_signals WHERE session_uid = ?');
  const upsertSess = db.prepare(`
    INSERT INTO sessions(
      session_uid, source, native_id, project_key, parent_session_uid, title, cwd, git_branch, originator,
      model_hint, file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent,
      started_at, last_activity_at
    ) VALUES (?, 'agy', ?, ?, ?, ?, ?, ?, 'AntiGravity 2.0 Desktop', '', ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_uid) DO UPDATE SET
      project_key = CASE WHEN sessions.manual_project_lock = 1 THEN sessions.project_key ELSE excluded.project_key END,
      parent_session_uid = CASE WHEN excluded.parent_session_uid != '' THEN excluded.parent_session_uid ELSE sessions.parent_session_uid END,
      title = excluded.title,
      cwd = excluded.cwd,
      git_branch = excluded.git_branch,
      file_size = excluded.file_size,
      mtime_ms = excluded.mtime_ms,
      byte_offset = excluded.byte_offset,
      turn_count = excluded.turn_count,
      is_subagent = excluded.is_subagent,
      started_at = CASE WHEN sessions.started_at != '' THEN sessions.started_at ELSE excluded.started_at END,
      last_activity_at = excluded.last_activity_at
  `);
  const insertMsg = db.prepare(`
    INSERT OR IGNORE INTO messages(session_uid, turn_index, native_step, role, text, session_title, tool_summary, created_at, phase)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const resolveInheritedParentProject = (meta) => {
    if (!meta?.parentConvId) return null;
    for (const candPid of [meta.parentConvId, meta.rootParentConvId]) {
      if (!candPid) continue;
      const pRow = getParentProj.get(`agy:${candPid}`);
      if (pRow?.project_key && pRow.project_key !== 'global-unassigned') {
        return { projectKey: pRow.project_key, cwd: pRow.cwd || '' };
      }
    }
    return null;
  };

  for (const ent of dirs) {
    if (maxChats > 0 && stats.scanned >= maxChats) break;
    const convId = ent.name;
    const filePath = path.join(location.brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl');
    if (!fs.existsSync(filePath)) continue;
    if (isPathExcluded(filePath, cfg)) { stats.skipped++; continue; }

    stats.scanned++;
    try {
      const fstat = fs.statSync(filePath);
      const mtimeMs = Math.round(fstat.mtimeMs);
      const sessionUid = `agy:${convId}`;
      const prev = getExisting.get(sessionUid);
      const meta = summaries.get(convId);
      const parentSessionUid = meta?.parentConvId ? `agy:${meta.parentConvId}` : String(prev?.parent_session_uid || '');

      if (!opts.force && prev && prev.file_size === fstat.size && prev.mtime_ms === mtimeMs) {
        // Even when transcript bytes didn't change, backfill `/btw` parent linkage & inherited project!
        if (parentSessionUid) {
          const inherited = Number(prev.manual_project_lock || 0) === 1 ? null : resolveInheritedParentProject(meta);
          let nextPk = prev.project_key || 'global-unassigned';
          if (inherited?.projectKey) {
            nextPk = inherited.projectKey;
          } else if (Number(prev.manual_project_lock || 0) !== 1 && nextPk === 'global-unassigned' && meta?.projectId && meta.projectId !== 'outside-of-project') {
            const nativeProj = agyNativeProjects.get(meta.projectId);
            const pathInfo = meta.workspaceUri ? resolveProjectKey(meta.workspaceUri, { skipGit: Boolean(opts.skipGit) }) : null;
            nextPk = upsertProject(db, nativeProj || {
              projectKey: `agy:${meta.projectId}`,
              label: pathInfo?.label || meta.projectId,
              nativeSource: 'agy',
              nativeProjectId: meta.projectId,
              canonicalPath: pathInfo?.canonicalPath || '',
              gitRemoteNorm: pathInfo?.gitRemoteNorm || '',
            }, cfg);
          }
          if (String(prev.parent_session_uid || '') !== parentSessionUid || nextPk !== prev.project_key) {
            updateParentInherit.run(parentSessionUid, nextPk, sessionUid);
          }
        }
        stats.skipped++;
        continue;
      }

      if (meta?.workspaceUri && isPathExcluded(meta.workspaceUri, cfg)) {
        stats.skipped++;
        continue;
      }

      let offset = opts.force ? 0 : Number(prev?.byte_offset || 0);
      let reset = Boolean(opts.force);
      let turnIdx = reset ? 0 : Number(prev?.turn_count || 0);
      let startedAt = prev?.started_at || '';
      let lastActivityAt = meta?.lastModified || prev?.last_activity_at || new Date(mtimeMs).toISOString();

      const newMessages = [];
      const extraGraphFiles = [];

      // Loop in bounded chunks for multi-tens-of-MB transcripts
      let guard = 0;
      while (offset < fstat.size && guard < 16) {
        guard++;
        const chunk = readNewLinesIncremental(filePath, offset);
        if (chunk.reset) {
          reset = true;
          turnIdx = 0;
          newMessages.length = 0;
        }
        if (chunk.nextOffset === offset) break;
        offset = chunk.nextOffset;

        for (const rawLine of chunk.lines) {
          // Fast substring pre-filter before JSON.parse to skip huge irrelevant tool dumps
          if (
            !rawLine.includes('"USER_INPUT"') &&
            !rawLine.includes('"PLANNER_RESPONSE"') &&
            !rawLine.includes('"CHECKPOINT"') &&
            !rawLine.includes('"ERROR_MESSAGE"') &&
            !rawLine.includes('"VIEW_FILE"')
          ) {
            continue;
          }
          let o;
          try { o = JSON.parse(rawLine); } catch { continue; }
          const ts = typeof o.created_at === 'string' ? o.created_at : '';
          if (ts) {
            if (!startedAt) startedAt = ts;
            if (ts > lastActivityAt) lastActivityAt = ts;
          }
          const step = typeof o.step_index === 'number' ? o.step_index : null;
          const typ = String(o.type || '');

          if (typ === 'VIEW_FILE') {
            const fp = o.content?.path || o.content?.file_path || o.path;
            if (typeof fp === 'string' && extraGraphFiles.length < 80) extraGraphFiles.push(fp);
            continue;
          }

          if (typ === 'USER_INPUT') {
            const rawText = extractAgyText(o.content);
            const cleaned = cleanUserRequest(rawText);
            if (!cleaned) continue;
            newMessages.push({
              turnIndex: turnIdx++,
              nativeStep: step,
              role: 'user',
              text: redactText(cleaned),
              toolSummary: '',
              extraFiles: [],
              createdAt: ts || lastActivityAt,
            });
          } else if (typ === 'PLANNER_RESPONSE') {
            const rawText = extractAgyText(o.content);
            const tc = extractToolCallsInfo(o.tool_calls);
            if (!rawText && !tc.names.length) continue;
            if (!rawText) {
              // Tool-only planner step: preserve touched files for Relation Graph without bloating FTS
              for (const f of tc.files) if (extraGraphFiles.length < 80) extraGraphFiles.push(f);
              continue;
            }
            newMessages.push({
              turnIndex: turnIdx++,
              nativeStep: step,
              role: 'assistant',
              phase: tc.names.length || o.fullyIdle === false ? 'commentary'
                : (o.terminationReason || o.termination_reason) === 'NO_TOOL_CALL' || o.fullyIdle === true ? 'final_answer' : '',
              text: redactText(rawText),
              toolSummary: tc.names.join(', '),
              extraFiles: tc.files,
              createdAt: ts || lastActivityAt,
            });
          } else if (typ === 'CHECKPOINT') {
            const rawText = extractAgyText(o.content);
            if (!rawText || rawText.length < 20) continue;
            newMessages.push({
              turnIndex: turnIdx++,
              nativeStep: step,
              role: 'checkpoint',
              text: redactText(rawText, { maxLen: 8000 }),
              toolSummary: '',
              extraFiles: [],
              createdAt: ts || lastActivityAt,
            });
          } else if (typ === 'ERROR_MESSAGE') {
            const errTxt = extractAgyText(o.error || o.content);
            if (!errTxt || errTxt.length < 10) continue;
            newMessages.push({
              turnIndex: turnIdx++,
              nativeStep: step,
              role: 'error',
              text: redactText(errTxt, { maxLen: 2000 }),
              toolSummary: '',
              extraFiles: [],
              createdAt: ts || lastActivityAt,
            });
          }
        }
      }

      const inheritedParent = (prev && Number(prev.manual_project_lock || 0) === 1)
        ? null
        : resolveInheritedParentProject(meta);
      const cwd = meta?.workspaceUri || inheritedParent?.cwd || prev?.cwd || '';
      const nativePid = String(meta?.projectId || '').trim();
      let projInfo;
      let directInheritedKey = '';
      if (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key) {
        projInfo = { projectKey: prev.project_key, branch: '' };
      } else if (inheritedParent?.projectKey) {
        directInheritedKey = inheritedParent.projectKey;
        projInfo = { projectKey: directInheritedKey, branch: '' };
      } else if (nativePid && nativePid !== 'outside-of-project') {
        const nativeProj = agyNativeProjects.get(nativePid);
        const pathInfo = cwd ? resolveProjectKey(cwd, { skipGit: Boolean(opts.skipGit) }) : null;
        projInfo = nativeProj
          ? { ...nativeProj, branch: pathInfo?.branch || '', gitRemoteNorm: nativeProj.gitRemoteNorm || pathInfo?.gitRemoteNorm || '' }
          : {
              projectKey: `agy:${nativePid}`,
              label: pathInfo?.label || nativePid,
              nativeSource: 'agy',
              nativeProjectId: nativePid,
              canonicalPath: pathInfo?.canonicalPath || '',
              gitRemoteNorm: pathInfo?.gitRemoteNorm || '',
              branch: pathInfo?.branch || '',
            };
      } else if (nativePid === 'outside-of-project') {
        projInfo = { projectKey: 'global-unassigned', label: 'Global / No Workspace', gitRemoteNorm: '', canonicalPath: '', branch: '' };
      } else {
        projInfo = resolveProjectKey(cwd, { skipGit: Boolean(opts.skipGit) });
      }
      const projectKey = (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key)
        ? prev.project_key
        : (directInheritedKey || upsertProject(db, projInfo, cfg));

      let title = meta?.title || prev?.title || '';
      if (!title) {
        const firstUser = newMessages.find((m) => m.role === 'user');
        if (firstUser) title = firstUser.text.replace(/\s+/g, ' ').slice(0, 88);
      }
      title = redactText(title || `Chat ${convId.slice(0, 8)}`, { maxLen: 140 });
      const isSubagent = meta ? (meta.isSubagent ? 1 : 0) : Number(prev?.is_subagent || 0);

      if (reset) {
        deleteMsgs.run(sessionUid);
        deleteSigs.run(sessionUid);
      }

      upsertSess.run(
        sessionUid, convId, projectKey, parentSessionUid, title, cwd, projInfo.branch || '',
        filePath, fstat.size, mtimeMs, offset, turnIdx, isSubagent,
        startedAt || lastActivityAt, lastActivityAt
      );

      const aggFiles = new Set();
      const aggEntities = new Set();
      const aggCitations = new Set();

      for (const m of newMessages) {
        insertMsg.run(sessionUid, m.turnIndex, m.nativeStep, m.role, m.text, title, m.toolSummary, m.createdAt, m.phase || '');
        const sig = extractSignalsFromText(m.text, m.extraFiles);
        for (const f of sig.files) if (!NOISY_MEDIA_FILE_RE.test(f)) aggFiles.add(f);
        for (const e of sig.entities) aggEntities.add(e);
        for (const c of sig.citations) aggCitations.add(c);
      }
      if (extraGraphFiles.length) {
        const sig = extractSignalsFromText('', extraGraphFiles);
        for (const f of sig.files) if (!NOISY_MEDIA_FILE_RE.test(f)) aggFiles.add(f);
      }

      if (aggFiles.size || aggEntities.size || aggCitations.size) {
        upsertSessionSignals(db, sessionUid, { files: aggFiles, entities: aggEntities, citations: aggCitations });
      }

      stats.updated++;
      stats.newTurns += newMessages.length;
    } catch {
      stats.errors++;
    }
  }

  return stats;
}
