import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isPathExcluded } from '../config.js';
import { upsertProject } from '../db.js';
import { extractSignalsFromText, upsertSessionSignals } from '../graph.js';
import { resolveProjectKey } from '../project_key.js';
import { isEphemeralCodexScratchPath, loadCodexNativeProjects } from '../projects.js';
import { redactText, sanitizeGitRemote } from '../redactor.js';

function walkJsonlFiles(dir, out = []) {
  if (!dir || !fs.existsSync(dir)) return out;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJsonlFiles(full, out);
    else if (ent.isFile() && ent.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

function findLatestNumberedSqlite(dir, pattern) {
  if (!dir || !fs.existsSync(dir)) return '';
  let bestNum = -1;
  let bestPath = '';
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      const m = ent.name.match(pattern);
      if (m) {
        const num = Number(m[1]);
        if (num > bestNum) {
          bestNum = num;
          bestPath = path.join(dir, ent.name);
        }
      }
    }
  } catch {}
  return bestPath;
}

function loadSessionIndexTitles(indexPath) {
  const map = new Map();
  if (!indexPath || !fs.existsSync(indexPath)) return map;
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const o = JSON.parse(line);
        if (o.id && o.thread_name) {
          map.set(String(o.id), {
            title: String(o.thread_name).trim(),
            updatedAt: o.updated_at ? String(o.updated_at) : '',
          });
        }
      } catch {}
    }
  } catch {}
  return map;
}

function readNewLinesIncremental(filePath, startOffset) {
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
  const len = stat.size - offset;
  const buf = Buffer.allocUnsafe(len);
  const fd = fs.openSync(filePath, 'r');
  try {
    const bytesRead = fs.readSync(fd, buf, 0, len, offset);
    const slice = buf.subarray(0, bytesRead);
    const lastNl = slice.lastIndexOf(0x0a);
    if (lastNl === -1) {
      const tailStr = slice.toString('utf8').trim();
      if (tailStr.startsWith('{') && tailStr.endsWith('}')) {
        return { lines: [tailStr], nextOffset: offset + bytesRead, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
      }
      return { lines: [], nextOffset: offset, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
    }
    const lines = slice.subarray(0, lastNl + 1).toString('utf8').split(/\r?\n/).filter((l) => l.length > 0);
    return { lines, nextOffset: offset + lastNl + 1, fileSize: stat.size, mtimeMs: Math.round(stat.mtimeMs), reset };
  } finally {
    fs.closeSync(fd);
  }
}

function extractContentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const item of content) {
    if (!item) continue;
    if (typeof item === 'string') {
      parts.push(item);
    } else if (typeof item.text === 'string' && item.text.trim()) {
      parts.push(item.text);
    } else if (item.type === 'input_image' || item.type === 'image' || item.type === 'localImage' || item.image_url) {
      parts.push('[MEDIA_IMAGE]');
    }
  }
  return parts.join('\n').trim();
}

// Only a readable carry-over can replace the previous messages for analysis.
// Modern Codex can emit just a marker plus encrypted_content, or repeat a
// subset of old user prompts in replacement_history. Neither is a summary.
function codexCheckpointText(payload) {
  function summary(item) {
    for (const value of [item?.summary, item?.message, item?.text, item?.content]) {
      const text = extractContentText(value?.content ?? value?.text ?? value).trim();
      if (!text || /^(?:\[MEDIA_IMAGE\]|\[?(?:context[ _-]?)?compact(?:ed|ion)(?: completed)?[.!\]]*|контекст сжат[.!]?)$/i.test(text)) continue;
      return text;
    }
    return '';
  }
  const direct = summary(payload);
  if (direct) return direct;
  const history = payload?.replacement_history ?? payload?.replacementHistory;
  if (!Array.isArray(history)) return '';
  for (let i = history.length - 1; i >= 0; i--) {
    const item = history[i];
    if (item?.type === 'compaction' || item?.type === 'contextCompaction' ||
        (item?.type === 'message' && item.phase === 'summary')) {
      const text = summary(item);
      if (text) return text;
    }
  }
  return '';
}

function addCodexCheckpoint(stmts, sessionUid, messages, turnIndex, payload, nativeStep, createdAt) {
  const last = messages.at(-1) || (turnIndex > 0 && stmts.lastMessage.get(sessionUid));
  const since = Date.parse(last?.createdAt);
  const until = Date.parse(createdAt);
  let text = '';
  // An empty native marker can follow a verified Smart Compact save. Only
  // use a handoff saved for THIS chat after its last indexed turn and before
  // this marker. A failed prior attempt must not hide newer messages.
  if (last && last.role !== 'checkpoint' && since <= until) {
    for (const row of stmts.handoffs.all(sessionUid)) {
      const saved = Date.parse(row.updated_at);
      if (!(since <= saved && saved <= until)) continue;
      let layer;
      try { layer = JSON.parse(row.layer3_json); } catch { continue; }
      if (layer?.checkpoint === true && typeof layer.fullText === 'string' && layer.fullText.trim()) {
        text = layer.fullText.trim();
        break;
      }
    }
  }
  text = redactText(text || codexCheckpointText(payload));
  if (!text || (last?.role === 'checkpoint' && last.text === text)) return turnIndex;
  messages.push({ turnIndex, nativeStep, role: 'checkpoint', text, toolSummary: '', createdAt });
  return turnIndex + 1;
}

// Codex Desktop also writes inbound agent coordination to response_item.
// These input messages are not assistant replies in the user's conversation.
function isAgentInput(item) {
  return item?.type === 'agent_message' && Array.isArray(item.content)
    && item.content.some(part => part?.type === 'input_text');
}

function inferNativeIdFromFilename(filePath) {
  const base = path.basename(filePath, '.jsonl');
  const uuidMatch = base.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return uuidMatch ? uuidMatch[1] : base;
}

function extractToolPaths(rawArgs) {
  if (!rawArgs) return [];
  const s = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
  const out = [];
  const re = /"(?:path|file_path|target_file|filename|cwd)"\s*:\s*"([^"]{2,260})"/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    out.push(m[1]);
    if (out.length >= 12) break;
  }
  return out;
}

function toIsoFromMsOrSec(ms, sec) {
  const n = Number(ms || 0);
  if (n > 1e11) return new Date(n).toISOString();
  const s = Number(sec || 0);
  if (s > 1e8) return new Date(s * 1000).toISOString();
  return '';
}

const INTERNAL_CLI_PROMPT_RE = /^(?:\{REQUIRED JSON OUTPUT SCHEMA:|Do NOT call any tools\.|Return ONLY valid JSON|CROSSMEM_INTERNAL|VITC_INTERNAL)/i;

function isInternalCliThread(title = '', firstUserMsg = '', cwd = '') {
  const normCwd = String(cwd || '').replace(/\\/g, '/').toLowerCase();
  if (normCwd.includes('/crossmem-cli-sandbox')) return true;
  const t = String(title || '').trim();
  const f = String(firstUserMsg || '').trim();
  return INTERNAL_CLI_PROMPT_RE.test(t) || INTERNAL_CLI_PROMPT_RE.test(f) || t.includes('CROSSMEM_INTERNAL') || f.includes('CROSSMEM_INTERNAL');
}

function resolveCodexProjectInfo(cwd, gitOriginUrl, skipGit, nativeId = '', codexNative = null) {
  if (nativeId && codexNative) {
    const assignedId = codexNative.threadToProject?.get(String(nativeId));
    if (assignedId) {
      const np = codexNative.projects?.get(assignedId);
      if (np) {
        const cleanRemote = gitOriginUrl ? sanitizeGitRemote(gitOriginUrl) : '';
        return {
          ...np,
          gitRemoteNorm: np.gitRemoteNorm || cleanRemote || '',
          branch: '',
        };
      }
    }
    if (codexNative.projectlessThreads?.has(String(nativeId))) {
      return { projectKey: 'global-unassigned', label: 'Global / No Workspace', gitRemoteNorm: '', canonicalPath: '', branch: '' };
    }
  }
  if (cwd && isEphemeralCodexScratchPath(cwd)) {
    return { projectKey: 'global-unassigned', label: 'Global / No Workspace', gitRemoteNorm: '', canonicalPath: '', branch: '' };
  }
  if (gitOriginUrl) {
    const cleanRemote = sanitizeGitRemote(gitOriginUrl);
    if (cleanRemote) {
      const base = resolveProjectKey(cwd || cleanRemote, { skipGit: true });
      const withRemote = resolveProjectKey(cwd || cleanRemote, { skipGit: true });
      // Align projectKey seed with resolveProjectKey's git remote convention without spawning git!
      const label = cwd ? (cwd.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || cleanRemote.split('/').pop() || base.label) : (cleanRemote.split('/').pop() || 'repo');
      return {
        ...withRemote,
        label,
        gitRemoteNorm: cleanRemote,
        // Use exact remote-seeded resolution when cwd exists or fallback via resolveProjectKey
        projectKey: skipGit ? base.projectKey : resolveProjectKey(cwd, { skipGit: false }).projectKey,
      };
    }
  }
  return resolveProjectKey(cwd, { skipGit });
}

function turnKey(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_:-]{1,200}$/.test(id) ? id : '';
}

function assistantPhase(value) {
  if (value === 'final_answer' || value === 'finalAnswer') return 'final_answer';
  return value === 'commentary' ? 'commentary' : '';
}

function turnState(status) {
  if (['completed', 'complete', 'success'].includes(status)) return 'completed';
  if (['failed', 'interrupted', 'aborted', 'cancelled', 'canceled'].includes(status)) return 'aborted';
  return 'pending';
}

// A running session can straddle an upgrade: the user prompt is already
// indexed, while the final reply will be imported by the new adapter. Only
// bind a verified suffix of that same native turn, never reinsert the texts.
function restoreTurn(stmts, prev, id, state, messages, oldLimit) {
  if (!id || !messages.length || messages[0].role !== 'user') return;
  const first = prev.turn_count - messages.length;
  const indexed = stmts.legacyTail.all(prev.session_uid, first);
  if (first < 0 || indexed.length !== messages.length) return;
  for (const [i, row] of indexed.entries()) {
    const msg = messages[i];
    if (row.turn_index !== first + i || row.role !== msg.role || row.turn_id ||
        (row.text !== redactText(msg.text) && row.text !== redactText(msg.text, { maxLen: oldLimit }))) return;
  }
  for (const [i, msg] of messages.entries()) {
    stmts.restoreMetadata.run(id, msg.phase || '', prev.session_uid, first + i);
  }
  stmts.recordTurn.run(prev.session_uid, id, first, state);
}

function recoverRolloutTurn(stmts, prev, filePath) {
  // Bounded, one-time lookback. If the marker is outside the window, a
  // fragment is not sufficient evidence to attribute it to the next user.
  const end = prev.byte_offset;
  const start = Math.max(0, end - 8 * 1024 * 1024);
  const chunk = Buffer.alloc(end - start);
  const fd = fs.openSync(filePath, 'r');
  try { if (fs.readSync(fd, chunk, 0, chunk.length, start) !== chunk.length) return; }
  finally { fs.closeSync(fd); }
  const messages = [];
  let id = '', state = 'pending';
  for (const line of chunk.toString('utf8').split('\n')) {
    if (!line.includes('"event_msg"') && !line.includes('"response_item"')) continue;
    let item;
    try { item = JSON.parse(line); } catch { continue; }
    const p = item?.payload;
    if (item?.type === 'event_msg' && p?.type === 'task_started') {
      messages.length = 0;
      id = turnKey(p.turn_id);
      state = 'pending';
    } else if (id && item?.type === 'event_msg' && (!p?.turn_id || p.turn_id === id)) {
      if (p?.type === 'task_complete') state = 'completed';
      if (p?.type === 'turn_aborted' || p?.type === 'task_failed') state = 'aborted';
    } else if (id && item?.type === 'response_item' && (p?.type === 'message' || p?.type === 'agent_message')) {
      if (isAgentInput(p)) continue;
      const role = p.type === 'agent_message' ? 'assistant' : p.role;
      if (role !== 'user' && role !== 'assistant') continue;
      const text = extractContentText(p.content);
      if (!text || (role === 'user' && /^<environment_context>[\s\S]*<\/environment_context>$/.test(text.trim()))) continue;
      messages.push({ role, text, phase: assistantPhase(p.phase) });
    }
  }
  if (state === 'pending') restoreTurn(stmts, prev, id, state, messages, 16000);
}

/**
 * Primary Codex Desktop SQLite reader (`CODEX_HOME/state_*.sqlite` + `thread_history_*.sqlite`).
 * Modern Codex Desktop migrates rollout .jsonl files into SQLite, so reading ONLY `sessions/`
 * would miss the vast majority of historical threads (e.g. 46 vs 1,524!).
 */
function indexCodexSqlite(db, codexHome, titleIndex, codexNative, cfg, opts, stmts, stats) {
  const statePath = findLatestNumberedSqlite(codexHome, /^state_(\d+)\.sqlite$/i);
  const histPath = findLatestNumberedSqlite(codexHome, /^thread_history_(\d+)\.sqlite$/i);
  const seenSqliteUpdatedMs = new Map();
  if (!statePath || !histPath) return seenSqliteUpdatedMs;

  let sDb = null;
  let hDb = null;
  try {
    sDb = new DatabaseSync(statePath, { readOnly: true });
    hDb = new DatabaseSync(histPath, { readOnly: true });

    const threads = sDb.prepare(`
      SELECT id, rollout_path, created_at, updated_at, created_at_ms, updated_at_ms,
             source, thread_source, originator, model, cwd, title, name, first_user_message,
             git_branch, git_origin_url, attached_thread_parent_id, archived
      FROM threads
      ORDER BY COALESCE(updated_at_ms, updated_at * 1000, 0) DESC
    `).all();

    const columns = table => new Set(hDb.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
    const itemsColumns = columns('thread_items');
    const turnsColumns = columns('thread_turns');
    const statusStmt = ['thread_id', 'turn_id', 'status'].every(col => turnsColumns.has(col))
      ? hDb.prepare('SELECT status FROM thread_turns WHERE thread_id=? AND turn_id=?') : null;
    const legacyId = itemsColumns.has('turn_id') && hDb.prepare(
      'SELECT turn_id FROM thread_items WHERE thread_id=? AND rollout_ordinal=?');
    const legacyItems = legacyId && hDb.prepare(`SELECT item_type,item_json FROM thread_items
      WHERE thread_id=? AND turn_id=? AND rollout_ordinal<=? AND item_type IN ('userMessage','agentMessage')
      ORDER BY rollout_ordinal`);
    const getItemsStmt = hDb.prepare(`
      SELECT rollout_ordinal, created_at_ms, item_type, item_json,
        ${itemsColumns.has('turn_id') ? 'turn_id' : 'NULL AS turn_id'}
      FROM thread_items
      WHERE thread_id = ?
        AND rollout_ordinal > ?
        AND item_type IN ('userMessage', 'agentMessage', 'fileChange', 'imageView', 'contextCompaction')
      ORDER BY rollout_ordinal ASC
    `);
    const getMaxOrdStmt = hDb.prepare(`
      SELECT MAX(rollout_ordinal) AS maxOrd
      FROM thread_items
      WHERE thread_id = ?
    `);

    for (let thIdx = 0; thIdx < threads.length; thIdx++) {
      const th = threads[thIdx];
      const nativeId = String(th.id || '').trim();
      if (!nativeId) continue;
      const cwd = String(th.cwd || '').trim();
      if (cwd && isPathExcluded(cwd, cfg)) { stats.skipped++; continue; }

      stats.scanned++;
      const updatedMs = Number(th.updated_at_ms || (th.updated_at ? Number(th.updated_at) * 1000 : 0) || 0);
      const sessionUid = `codex:${nativeId}`;
      seenSqliteUpdatedMs.set(nativeId, updatedMs);

      // Modern Codex Desktop writes resumed/continued chats to a continuation rollout file
      // named `rollout-...-<nativeId>_<subThreadUuid>.jsonl` and projects the full active
      // conversation inside `thread_history_*.sqlite` under `thread_id = <subThreadUuid>`!
      const subMatch = String(th.rollout_path || '').match(/_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i);
      let activeHistId = subMatch ? subMatch[1].toLowerCase() : nativeId;
      let expectedFilePath = `sqlite:${path.basename(histPath)}#${activeHistId}`;

      const prev = stmts.getByUid.get(sessionUid);
      // Completion may update thread_turns without a new thread_items ordinal.
      if (!opts.force && prev?.file_path === expectedFilePath && (thIdx < 5 || updatedMs !== prev.mtime_ms)) {
        const last = stmts.latestTurn.get(sessionUid);
        if (!last && legacyId) {
          const step = stmts.latestStep.get(sessionUid)?.native_step;
          const id = step != null && turnKey(legacyId.get(activeHistId, step)?.turn_id);
          const state = id && turnState(statusStmt?.get(activeHistId, id)?.status);
          if (state === 'pending' || (id && updatedMs !== prev.mtime_ms)) {
            const old = legacyItems.all(activeHistId, id, step).flatMap(row => {
              let item;
              try { item = JSON.parse(row.item_json); } catch { return []; }
              const user = row.item_type === 'userMessage';
              const text = !user && typeof item?.text === 'string' ? item.text.trim() : extractContentText(item?.content);
              return text ? [{ role: user ? 'user' : 'assistant', text, phase: assistantPhase(item.phase) }] : [];
            });
            restoreTurn(stmts, prev, id, state, old, 14000);
          }
        }
        if (statusStmt && last?.state === 'pending') {
          const fresh = turnState(statusStmt.get(activeHistId, last.turn_id)?.status);
          if (fresh !== 'pending') stmts.recordTurn.run(sessionUid, last.turn_id, last.start_index, fresh);
        }
      }
      if (!opts.force && prev && prev.file_path === expectedFilePath && prev.mtime_ms === updatedMs) {
        // For the 5 freshest active threads, also check live MAX(rollout_ordinal) in case
        // Codex wrote new turns to thread_history before bumping state_*.sqlite updated_at.
        let hasLiveNewOrd = false;
        if (thIdx < 5) {
          try {
            const liveMax = Number(getMaxOrdStmt.get(activeHistId)?.maxOrd ?? -1);
            if (liveMax > Number(prev.byte_offset || -1)) hasLiveNewOrd = true;
          } catch {}
        }
        if (!hasLiveNewOrd) {
          stats.skipped++;
          continue;
        }
      }

      const isSubagent = (
        String(th.source || '').includes('subagent') ||
        String(th.thread_source || '').includes('subagent') ||
        Boolean(th.attached_thread_parent_id) ||
        isInternalCliThread(th.name || th.title, th.first_user_message, cwd)
      ) ? 1 : 0;

      const sameHistSource = Boolean(prev && prev.file_path === expectedFilePath);
      const prevMaxOrdinal = (!opts.force && sameHistSource)
        ? Number(prev.byte_offset || -1)
        : -1;
      const needReset = Boolean(opts.force || !sameHistSource);
      let turnIdx = needReset ? 0 : Number(prev?.turn_count || 0);

      let items;
      try {
        items = getItemsStmt.all(activeHistId, needReset ? -1 : prevMaxOrdinal);
        if (needReset && items.length === 0 && activeHistId !== nativeId) {
          const fallbackItems = getItemsStmt.all(nativeId, -1);
          if (fallbackItems.length > 0) {
            items = fallbackItems;
            activeHistId = nativeId;
            expectedFilePath = `sqlite:${path.basename(histPath)}#${nativeId}`;
          }
        }
      } catch {
        stats.errors++;
        continue;
      }

      const newMessages = [];
      const extraFiles = [];
      let maxOrd = needReset ? -1 : prevMaxOrdinal;

      for (const it of items) {
        const ord = Number(it.rollout_ordinal ?? 0);
        if (ord > maxOrd) maxOrd = ord;
        let obj;
        try { obj = JSON.parse(it.item_json || '{}'); } catch { continue; }
        const ts = toIsoFromMsOrSec(it.created_at_ms, 0) || toIsoFromMsOrSec(th.updated_at_ms, th.updated_at);

        if (it.item_type === 'fileChange') {
          if (Array.isArray(obj.changes)) {
            for (const ch of obj.changes) {
              const fp = ch?.path || ch?.file_path || ch?.newPath;
              if (typeof fp === 'string' && extraFiles.length < 60) extraFiles.push(fp);
            }
          }
          continue;
        }
        if (it.item_type === 'imageView') {
          if (typeof obj.path === 'string' && extraFiles.length < 60) extraFiles.push(obj.path);
          continue;
        }
        if (it.item_type === 'contextCompaction') {
          turnIdx = addCodexCheckpoint(stmts, sessionUid, newMessages, turnIdx, obj, ord,
            toIsoFromMsOrSec(it.created_at_ms, 0));
          continue;
        }
        const turnId = turnKey(it.turn_id || obj.turnId || obj.turn_id);
        if (it.item_type === 'userMessage') {
          const text = extractContentText(obj.content);
          if (!text) continue;
          if (/^<environment_context>[\s\S]*<\/environment_context>$/.test(text.trim())) continue;
          newMessages.push({
            turnIndex: turnIdx++,
            nativeStep: ord,
            turnId,
            role: 'user',
            text: redactText(text),
            toolSummary: '',
            createdAt: ts,
          });
        } else if (it.item_type === 'agentMessage') {
          const text = typeof obj.text === 'string' ? obj.text.trim() : extractContentText(obj.content);
          if (!text) continue;
          newMessages.push({
            turnIndex: turnIdx++,
            nativeStep: ord,
            turnId,
            phase: assistantPhase(obj.phase),
            role: 'assistant',
            text: redactText(text),
            toolSummary: '',
            createdAt: ts,
          });
        }
      }

      // Skip totally empty threads unless previously tracked
      if (needReset && newMessages.length === 0 && !th.first_user_message) {
        stats.skipped++;
        continue;
      }
      if (needReset && newMessages.length === 0 && th.first_user_message) {
        newMessages.push({
          turnIndex: turnIdx++,
          nativeStep: 0,
          role: 'user',
          text: redactText(String(th.first_user_message), { maxLen: 8000 }),
          toolSummary: '',
          createdAt: toIsoFromMsOrSec(th.created_at_ms, th.created_at),
        });
      }

      const idxEntry = titleIndex.get(nativeId);
      const rawTitle = idxEntry?.title || th.name || th.title || th.first_user_message || newMessages[0]?.text || `Codex ${nativeId.slice(0, 8)}`;
      const title = redactText(String(rawTitle).replace(/\s+/g, ' ').trim(), { maxLen: 140 });

      const projInfo = (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key)
        ? { projectKey: prev.project_key, branch: '' }
        : resolveCodexProjectInfo(cwd, th.git_origin_url, Boolean(opts.skipGit), nativeId, codexNative);
      const projectKey = (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key)
        ? prev.project_key
        : upsertProject(db, projInfo, cfg);
      const startedAt = toIsoFromMsOrSec(th.created_at_ms, th.created_at);
      const lastActivityAt = toIsoFromMsOrSec(th.updated_at_ms, th.updated_at) || startedAt;
      const originator = String(th.originator || (th.source === 'vscode' ? 'Codex Desktop' : `Codex (${th.source || 'local'})`));

      if (needReset) {
        stmts.deleteTurns.run(sessionUid);
        stmts.deleteMsgs.run(sessionUid);
        stmts.deleteSigs.run(sessionUid);
      }

      stmts.upsertSess.run(
        sessionUid, nativeId, projectKey, title, cwd, String(th.git_branch || projInfo.branch || ''),
        originator, String(th.model || ''), expectedFilePath,
        items.length, updatedMs, maxOrd, turnIdx, isSubagent, startedAt, lastActivityAt
      );

      const aggFiles = new Set();
      const aggEntities = new Set();
      const aggCitations = new Set();
      for (const m of newMessages) {
        stmts.insertMsg.run(sessionUid, m.turnIndex, m.nativeStep, m.role, m.text, title, m.toolSummary, m.createdAt, m.turnId || '', m.phase || '');
        const sig = extractSignalsFromText(m.text);
        for (const f of sig.files) aggFiles.add(f);
        for (const e of sig.entities) aggEntities.add(e);
        for (const c of sig.citations) aggCitations.add(c);
      }
      const starts = new Map();
      for (const m of newMessages) if (m.turnId && !starts.has(m.turnId)) starts.set(m.turnId, m.turnIndex);
      for (const [id, start] of starts) {
        stmts.recordTurn.run(sessionUid, id, start, turnState(statusStmt?.get(activeHistId, id)?.status));
      }
      if (extraFiles.length) {
        const sig = extractSignalsFromText('', extraFiles);
        for (const f of sig.files) aggFiles.add(f);
      }
      if (aggFiles.size || aggEntities.size || aggCitations.size) {
        upsertSessionSignals(db, sessionUid, { files: aggFiles, entities: aggEntities, citations: aggCitations });
      }

      stats.updated++;
      stats.newTurns += newMessages.length;
    }
    stats.sqliteThreads = threads.length;
  } catch {
    stats.errors++;
  } finally {
    try { sDb?.close(); } catch {}
    try { hDb?.close(); } catch {}
  }
  return seenSqliteUpdatedMs;
}

/**
 * Incremental read-only indexer for OpenAI Codex Desktop & CLI (`CODEX_HOME`).
 * Reads BOTH modern SQLite history (`state_*.sqlite` + `thread_history_*.sqlite`)
 * AND `sessions/<yyyy>/<mm>/<dd>/*.jsonl` rollout files (for older Codex versions or unprojected tails).
 */
export function indexCodexSessions(db, location, cfg, opts = {}) {
  const stats = { source: 'codex', scanned: 0, updated: 0, skipped: 0, newTurns: 0, errors: 0, sqliteThreads: 0, jsonlFiles: 0 };
  if (!location?.home && !location?.sessionsDir) return stats;

  const titleIndex = loadSessionIndexTitles(location.sessionIndex);
  const codexNative = loadCodexNativeProjects({
    codexHomes: location.home ? [location.home] : undefined,
    cfg,
    skipGit: Boolean(opts.skipGit),
  });

  const stmts = {
    getByPath: db.prepare(
      'SELECT session_uid, native_id, project_key, title, cwd, git_branch, originator, model_hint, file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent, manual_project_lock, started_at, last_activity_at FROM sessions WHERE file_path = ?'
    ),
    getByUid: db.prepare(
      'SELECT session_uid, native_id, project_key, title, cwd, git_branch, originator, model_hint, file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent, manual_project_lock, started_at, last_activity_at FROM sessions WHERE session_uid = ?'
    ),
    deleteMsgs: db.prepare('DELETE FROM messages WHERE session_uid = ?'),
    deleteSigs: db.prepare('DELETE FROM session_signals WHERE session_uid = ?'),
    upsertSess: db.prepare(`
      INSERT INTO sessions(
        session_uid, source, native_id, project_key, title, cwd, git_branch, originator,
        model_hint, file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent,
        started_at, last_activity_at
      ) VALUES (?, 'codex', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(session_uid) DO UPDATE SET
        project_key = CASE WHEN sessions.manual_project_lock = 1 THEN sessions.project_key ELSE excluded.project_key END,
        title = excluded.title,
        cwd = excluded.cwd,
        git_branch = excluded.git_branch,
        originator = excluded.originator,
        model_hint = excluded.model_hint,
        file_path = excluded.file_path,
        file_size = excluded.file_size,
        mtime_ms = excluded.mtime_ms,
        byte_offset = excluded.byte_offset,
        turn_count = excluded.turn_count,
        is_subagent = excluded.is_subagent,
        started_at = CASE WHEN sessions.started_at != '' THEN sessions.started_at ELSE excluded.started_at END,
        last_activity_at = excluded.last_activity_at
    `),
    latestStep: db.prepare('SELECT native_step FROM messages WHERE session_uid=? ORDER BY turn_index DESC LIMIT 1'),
    lastMessage: db.prepare('SELECT role, text, created_at AS createdAt FROM messages WHERE session_uid=? ORDER BY turn_index DESC LIMIT 1'),
    handoffs: db.prepare(`
      SELECT c.layer3_json, c.updated_at FROM sessions s JOIN chronicle_topics c ON c.project_key = s.project_key
      WHERE s.session_uid=? AND c.last_session_uid=s.session_uid AND c.last_source='codex'
        AND c.kind='handoff' AND c.scope_session_uid IN ('',s.session_uid)
        AND c.state='foreground_active' AND c.superseded_by IS NULL
      ORDER BY c.updated_at DESC
    `),
    legacyTail: db.prepare('SELECT turn_id,turn_index,role,text FROM messages WHERE session_uid=? AND turn_index>=? ORDER BY turn_index'),
    restoreMetadata: db.prepare("UPDATE messages SET turn_id=?, phase=? WHERE session_uid=? AND turn_index=? AND turn_id=''"),
    deleteTurns: db.prepare('DELETE FROM native_turns WHERE session_uid = ?'),
    latestTurn: db.prepare('SELECT turn_id, state, start_index FROM native_turns WHERE session_uid=? ORDER BY start_index DESC, rowid DESC LIMIT 1'),
    recordTurn: db.prepare(`
      INSERT INTO native_turns(session_uid, turn_id, start_index, state) VALUES (?, ?, ?, ?)
      ON CONFLICT(session_uid, turn_id) DO UPDATE SET
        state = CASE WHEN excluded.state='pending' THEN native_turns.state ELSE excluded.state END
    `),
    insertMsg: db.prepare(`
      INSERT OR IGNORE INTO messages(session_uid, turn_index, native_step, role, text, session_title, tool_summary, created_at, turn_id, phase)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
  };

  // 1. Modern Codex Desktop SQLite databases (all historical + active threads!)
  const seenSqlite = location.home
    ? indexCodexSqlite(db, location.home, titleIndex, codexNative, cfg, opts, stmts, stats)
    : new Map();

  // 2. Rollout .jsonl files (covers older Codex installs, CLI-only, and active files not yet flushed to SQLite)
  if (!location.sessionsDir || !fs.existsSync(location.sessionsDir)) return stats;
  const files = walkJsonlFiles(location.sessionsDir);
  stats.jsonlFiles = files.length;

  for (const filePath of files) {
    if (isPathExcluded(filePath, cfg)) { stats.skipped++; continue; }
    const fileRolloutId = inferNativeIdFromFilename(filePath);
    try {
      const fstat = fs.statSync(filePath);
      const mtimeMs = Math.round(fstat.mtimeMs);

      // Desktop may keep appending non-chat events to a rollout while the
      // public transcript has not changed. Switching between projections on
      // mtime alone renumbers messages, breaks anchors and replays old turns.
      // Once SQLite has native turn metadata, wait for that same projection
      // to flush. CLI-only/unprojected transcripts still use JSONL.
      const uid = 'codex:' + fileRolloutId;
      if (stmts.getByUid.get(uid)?.file_path?.startsWith('sqlite:') && stmts.latestTurn.get(uid)) continue;
      // Older Desktop databases may have neither phases nor native turn IDs.
      if (seenSqlite.has(fileRolloutId) && seenSqlite.get(fileRolloutId) >= mtimeMs - 2000) {
        continue;
      }

      stats.scanned++;
      const prev = stmts.getByPath.get(filePath);
      if (!opts.force && prev && prev.file_size === fstat.size && prev.mtime_ms === mtimeMs) {
        stats.skipped++;
        continue;
      }

      const startOffset = opts.force ? 0 : Number(prev?.byte_offset || 0);
      const chunk = readNewLinesIncremental(filePath, startOffset);
      if (!chunk.reset && !opts.force && chunk.lines.length === 0 && prev) {
        stats.skipped++;
        continue;
      }

      let nativeId = prev?.native_id || fileRolloutId;
      let parentThreadId = '';
      let cwd = prev?.cwd || '';
      let originator = prev?.originator || 'Codex Desktop';
      let modelHint = prev?.model_hint || '';
      let startedAt = prev?.started_at || '';
      let lastActivityAt = prev?.last_activity_at || new Date(mtimeMs).toISOString();
      let gitBranch = prev?.git_branch || '';
      let isSubagent = Number(prev?.is_subagent || 0);
      let turnIdx = (chunk.reset || opts.force) ? 0 : Number(prev?.turn_count || 0);

      const newMessages = [];
      const pendingTools = [];
      const pendingFiles = [];
      let lastTurn = prev && !chunk.reset && !opts.force && stmts.latestTurn.get(prev.session_uid);
      if (!lastTurn && prev?.byte_offset && !chunk.reset && !opts.force) {
        recoverRolloutTurn(stmts, prev, filePath);
        lastTurn = stmts.latestTurn.get(prev.session_uid);
      }
      let currentId = lastTurn?.state === 'pending' ? lastTurn.turn_id : '';
      const events = [];
      function mark(id, state) {
        if (!id) return;
        events.push([id, turnIdx, state]);
        if (state === 'pending') currentId = id;
        else if (currentId === id) currentId = '';
      }

      for (const rawLine of chunk.lines) {
        let o;
        try { o = JSON.parse(rawLine); } catch { continue; }
        const ts = typeof o.timestamp === 'string' ? o.timestamp : '';
        if (ts) {
          if (!startedAt) startedAt = ts;
          if (ts > lastActivityAt) lastActivityAt = ts;
        }
        const p = o.payload;
        if (!p || typeof p !== 'object') continue;

        if (o.type === 'session_meta') {
          if (p.session_id) parentThreadId = String(p.session_id);
          if (!fileRolloutId && p.id) nativeId = String(p.id);
          if (typeof p.source === 'object' && p.source?.subagent) isSubagent = 1;
          else if (String(p.thread_source || p.source || '').toLowerCase().includes('subagent')) isSubagent = 1;
          if (p.cwd) cwd = String(p.cwd);
          else if (Array.isArray(p.runtime_workspace_roots) && p.runtime_workspace_roots[0]) {
            cwd = String(p.runtime_workspace_roots[0]);
          }
          if (p.originator) originator = String(p.originator);
          if (p.timestamp && !startedAt) startedAt = String(p.timestamp);
          continue;
        }

        if (o.type === 'compacted' || (o.type === 'event_msg' && p.type === 'context_compacted')) {
          turnIdx = addCodexCheckpoint(stmts, 'codex:' + nativeId, newMessages, turnIdx, p,
            typeof o.ordinal === 'number' ? o.ordinal : null, ts);
          pendingTools.length = 0;
          pendingFiles.length = 0;
          continue;
        }
        if (o.type === 'event_msg') {
          const id = turnKey(p.turn_id) || currentId;
          if (p.type === 'task_started') mark(turnKey(p.turn_id), 'pending');
          if (p.type === 'task_complete') mark(id, 'completed');
          if (p.type === 'turn_aborted' || p.type === 'task_failed') mark(id, 'aborted');
          continue;
        }
        if (o.type === 'turn_context') {
          if (turnKey(p.turn_id) && currentId !== p.turn_id) mark(p.turn_id, 'pending');
          if (p.cwd && !cwd) cwd = String(p.cwd);
          if (p.model) modelHint = String(p.model);
          continue;
        }

        if (o.type !== 'response_item' || isAgentInput(p)) continue;
        const attributed = turnKey(p.internal_chat_message_metadata_passthrough?.turn_id || p.turn_id);
        if (attributed && !currentId) mark(attributed, 'pending');

        if (p.type === 'function_call' || p.type === 'custom_tool_call') {
          if (p.name && pendingTools.length < 16) pendingTools.push(String(p.name));
          for (const fp of extractToolPaths(p.arguments || p.input)) {
            if (pendingFiles.length < 24) pendingFiles.push(fp);
          }
          continue;
        }

        if (p.type === 'message' && (p.role === 'user' || p.role === 'assistant')) {
          const text = extractContentText(p.content);
          if (!text) continue;
          if (p.role === 'user' && /^<environment_context>[\s\S]*<\/environment_context>$/.test(text.trim())) {
            continue;
          }
          newMessages.push({
            turnIndex: turnIdx++,
            nativeStep: typeof o.ordinal === 'number' ? o.ordinal : null,
            role: p.role,
            turnId: currentId || attributed,
            phase: p.role === 'assistant' ? assistantPhase(p.phase) : '',
            text: redactText(text),
            toolSummary: p.role === 'assistant' && pendingTools.length ? [...new Set(pendingTools)].join(', ') : '',
            extraFiles: pendingFiles.splice(0),
            createdAt: ts || lastActivityAt,
          });
          pendingTools.length = 0;
          continue;
        }

        if (p.type === 'agent_message') {
          const text = extractContentText(p.content);
          if (!text) continue;
          newMessages.push({
            turnIndex: turnIdx++,
            nativeStep: typeof o.ordinal === 'number' ? o.ordinal : null,
            role: 'assistant',
            turnId: currentId || attributed,
            phase: assistantPhase(p.phase),
            text: redactText(text),
            toolSummary: pendingTools.length ? [...new Set(pendingTools)].join(', ') : '',
            extraFiles: pendingFiles.splice(0),
            createdAt: ts || lastActivityAt,
          });
          pendingTools.length = 0;
        }
      }

      if (cwd && isPathExcluded(cwd, cfg)) { stats.skipped++; continue; }

      const sessionUid = `codex:${nativeId}`;
      const idxEntry = titleIndex.get(nativeId) || (parentThreadId ? titleIndex.get(parentThreadId) : null);
      let title = idxEntry?.title || prev?.title || '';
      if (!title) {
        const firstUser = newMessages.find((m) => m.role === 'user');
        if (firstUser) title = firstUser.text.replace(/\s+/g, ' ').slice(0, 88);
      }
      if (isInternalCliThread(title, newMessages.find((m) => m.role === 'user')?.text || '', cwd)) {
        isSubagent = 1;
      }
      title = redactText(title || `Codex ${nativeId.slice(0, 8)}`, { maxLen: 140 });
      if (idxEntry?.updatedAt && idxEntry.updatedAt > lastActivityAt) lastActivityAt = idxEntry.updatedAt;

      const projInfo = (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key)
        ? { projectKey: prev.project_key, branch: '' }
        : resolveCodexProjectInfo(cwd, '', Boolean(opts.skipGit), nativeId, codexNative);
      if (!gitBranch && projInfo.branch) gitBranch = projInfo.branch;
      const projectKey = (prev && Number(prev.manual_project_lock || 0) === 1 && prev.project_key)
        ? prev.project_key
        : upsertProject(db, projInfo, cfg);

      if (chunk.reset || opts.force || !prev) {
        stmts.deleteTurns.run(sessionUid);
        stmts.deleteMsgs.run(sessionUid);
        stmts.deleteSigs.run(sessionUid);
      }

      stmts.upsertSess.run(
        sessionUid, nativeId, projectKey, title, cwd, gitBranch, originator,
        modelHint, filePath, chunk.fileSize, chunk.mtimeMs, chunk.nextOffset,
        turnIdx, isSubagent, startedAt || lastActivityAt, lastActivityAt
      );

      const aggFiles = new Set();
      const aggEntities = new Set();
      const aggCitations = new Set();
      for (const m of newMessages) {
        stmts.insertMsg.run(sessionUid, m.turnIndex, m.nativeStep, m.role, m.text, title, m.toolSummary, m.createdAt, m.turnId || '', m.phase || '');
        const sig = extractSignalsFromText(m.text, m.extraFiles);
        for (const f of sig.files) aggFiles.add(f);
        for (const e of sig.entities) aggEntities.add(e);
        for (const c of sig.citations) aggCitations.add(c);
      }
      for (const [id, start, state] of events) stmts.recordTurn.run(sessionUid, id, start, state);
      if (pendingFiles.length) {
        const sig = extractSignalsFromText('', pendingFiles);
        for (const f of sig.files) aggFiles.add(f);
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
