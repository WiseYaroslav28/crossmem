import fs from 'node:fs';
import path from 'node:path';
import { isPathExcluded } from '../config.js';
import { upsertProject } from '../db.js';
import { extractSignalsFromText, upsertSessionSignals } from '../graph.js';
import { resolveProjectKey } from '../project_key.js';
import { redactText } from '../redactor.js';
import { readNewLinesIncremental } from './claude.js';

function listKiroSessionDirs(sessionsDir) {
  const out = [];
  let wsDirs;
  try { wsDirs = fs.readdirSync(sessionsDir, { withFileTypes: true }); } catch { return out; }
  for (const ws of wsDirs) {
    if (!ws.isDirectory()) continue;
    let entries;
    try { entries = fs.readdirSync(path.join(sessionsDir, ws.name), { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.isDirectory() && ent.name.startsWith('sess_')) out.push(path.join(sessionsDir, ws.name, ent.name));
    }
  }
  return out;
}

function readJsonFile(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return null; }
}

function extractKiroUserText(payload) {
  const parts = [];
  if (typeof payload.content === 'string' && payload.content.trim()) parts.push(payload.content);
  for (const img of Array.isArray(payload.images) ? payload.images : []) {
    if (img) parts.push('[MEDIA_IMAGE]');
  }
  for (const doc of Array.isArray(payload.documents) ? payload.documents : []) {
    if (doc) parts.push(`[MEDIA_DOC:${doc.mimeType || 'document'}]`);
  }
  return parts.join('\n').trim();
}

export function indexKiroSessions(db, location, cfg, opts = {}) {
  const stats = { source: 'kiro', scanned: 0, updated: 0, skipped: 0, newTurns: 0, errors: 0 };
  if (!location?.sessionsDir || !fs.existsSync(location.sessionsDir)) return stats;

  const getExisting = db.prepare(
    'SELECT native_id, file_size, mtime_ms, byte_offset, turn_count, started_at, last_activity_at FROM sessions WHERE file_path = ?'
  );
  const deleteMsgs = db.prepare('DELETE FROM messages WHERE session_uid = ?');
  const deleteSigs = db.prepare('DELETE FROM session_signals WHERE session_uid = ?');
  const upsertSess = db.prepare(`
    INSERT INTO sessions(
      session_uid, source, native_id, project_key, parent_session_uid, title, cwd, git_branch, originator,
      model_hint, file_path, file_size, mtime_ms, byte_offset, turn_count, is_subagent,
      started_at, last_activity_at
    ) VALUES (?, 'kiro', ?, ?, ?, ?, ?, ?, 'Kiro IDE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_uid) DO UPDATE SET
      project_key = excluded.project_key,
      parent_session_uid = excluded.parent_session_uid,
      title = excluded.title,
      cwd = excluded.cwd,
      git_branch = excluded.git_branch,
      model_hint = excluded.model_hint,
      file_path = excluded.file_path,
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

  for (const sessDir of listKiroSessionDirs(location.sessionsDir)) {
    const filePath = path.join(sessDir, 'messages.jsonl');
    if (!fs.existsSync(filePath)) continue;
    if (isPathExcluded(filePath, cfg)) { stats.skipped++; continue; }
    stats.scanned++;
    try {
      const fstat = fs.statSync(filePath);
      const mtimeMs = Math.round(fstat.mtimeMs);
      const prev = getExisting.get(filePath);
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

      const meta = readJsonFile(path.join(sessDir, 'session.json')) || {};
      const nativeId = String(meta.id || prev?.native_id || path.basename(sessDir));
      const cwd = String((Array.isArray(meta.workspacePaths) && meta.workspacePaths[0]) || (Array.isArray(meta.rootPaths) && meta.rootPaths[0]) || '');
      if (cwd && isPathExcluded(cwd, cfg)) { stats.skipped++; continue; }
      const rootId = String(meta.rootConversationId || '');
      const isSubagent = (meta._meta?.kiro?.serverSession?.role === 'workflow-step' || (rootId && rootId !== nativeId)) ? 1 : 0;
      const parentSessionUid = isSubagent && rootId && rootId !== nativeId ? `kiro:${rootId}` : '';
      const modelHint = String(meta.modelId || '');
      let startedAt = prev?.started_at || String(meta.createdAt || '');
      let lastActivityAt = prev?.last_activity_at || String(meta.lastModifiedAt || '') || new Date(mtimeMs).toISOString();
      let turnIdx = (chunk.reset || opts.force) ? 0 : Number(prev?.turn_count || 0);

      const newMessages = [];
      let pendingTools = [];
      let pendingFiles = [];
      let lineNo = 0;
      const flushTools = (createdAt) => {
        if (!pendingTools.length) return;
        const tools = [...new Set(pendingTools)];
        newMessages.push({
          turnIndex: turnIdx++,
          nativeStep: lineNo,
          role: 'assistant',
          phase: 'commentary',
          text: `[tools: ${tools.join(', ')}]`,
          toolSummary: tools.join(', '),
          extraFiles: pendingFiles,
          createdAt,
        });
        pendingTools = [];
        pendingFiles = [];
      };

      for (const rawLine of chunk.lines) {
        lineNo++;
        let o;
        try { o = JSON.parse(rawLine); } catch { continue; }
        const p = o?.payload;
        if (!p || typeof p !== 'object') continue;
        const ts = typeof o.timestamp === 'string' ? o.timestamp : '';
        if (ts) {
          if (!startedAt) startedAt = ts;
          if (ts > lastActivityAt) lastActivityAt = ts;
        }

        if (p.type === 'tool_call') {
          if (p.toolName && pendingTools.length < 16) pendingTools.push(String(p.toolName));
          if (typeof p.args?.path === 'string' && pendingFiles.length < 24) pendingFiles.push(p.args.path);
          continue;
        }

        let role = '';
        let text = '';
        if (p.type === 'user') {
          flushTools(ts || lastActivityAt);
          role = 'user';
          text = extractKiroUserText(p);
        } else if (p.type === 'assistant' && p.operationType === 'Say' && typeof p.content === 'string') {
          role = 'assistant';
          text = p.content.trim();
        }
        if (!role || !text) continue;

        const tools = [...new Set(pendingTools)];
        newMessages.push({
          turnIndex: turnIdx++,
          nativeStep: lineNo,
          role,
          phase: role === 'assistant' && (p.isFinal === true || p.phase === 'final_answer') ? 'final_answer' : '',
          text: redactText(text),
          toolSummary: role === 'assistant' ? tools.join(', ') : '',
          extraFiles: role === 'assistant' ? pendingFiles : [],
          createdAt: ts || lastActivityAt,
        });
        if (role === 'assistant') {
          pendingTools = [];
          pendingFiles = [];
        }
      }
      flushTools(lastActivityAt);

      const projInfo = resolveProjectKey(cwd || path.basename(path.dirname(sessDir)), { skipGit: Boolean(opts.skipGit) });
      const gitBranch = projInfo.branch || '';
      const projectKey = upsertProject(db, projInfo, cfg);

      let title = String(meta.title || '').trim();
      if (!title) {
        const firstUser = newMessages.find((m) => m.role === 'user');
        if (firstUser) title = firstUser.text.replace(/\s+/g, ' ').slice(0, 88);
      }
      title = redactText(title || `Kiro ${nativeId.replace(/^sess_/, '').slice(0, 8)}`, { maxLen: 140 });

      const sessionUid = `kiro:${nativeId}`;
      if (chunk.reset || opts.force) {
        deleteMsgs.run(sessionUid);
        deleteSigs.run(sessionUid);
      }

      upsertSess.run(
        sessionUid, nativeId, projectKey, parentSessionUid, title, cwd, gitBranch, modelHint,
        filePath, chunk.fileSize, chunk.mtimeMs, chunk.nextOffset, turnIdx,
        isSubagent, startedAt || lastActivityAt, lastActivityAt
      );

      const aggFiles = new Set();
      const aggEntities = new Set();
      const aggCitations = new Set();
      for (const m of newMessages) {
        insertMsg.run(sessionUid, m.turnIndex, m.nativeStep, m.role, m.text, title, m.toolSummary, m.createdAt, m.phase || '');
        const sig = extractSignalsFromText(m.text, m.extraFiles);
        for (const f of sig.files) aggFiles.add(f);
        for (const e of sig.entities) aggEntities.add(e);
        for (const c of sig.citations) aggCitations.add(c);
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
