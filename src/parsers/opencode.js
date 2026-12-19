import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isPathExcluded, stripJsoncComments } from '../config.js';
import { upsertProject } from '../db.js';
import { extractSignalsFromText, upsertSessionSignals } from '../graph.js';
import { resolveProjectKey } from '../project_key.js';
import { redactText } from '../redactor.js';

function safeParseJson(raw, fallback = null) {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

function toIsoTimestamp(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  const ms = n < 1e12 ? n * 1000 : n;
  try {
    return new Date(ms).toISOString();
  } catch {
    return '';
  }
}

function normalizeModelHint(rawModel) {
  if (!rawModel) return '';
  if (typeof rawModel === 'string') {
    const trimmed = rawModel.trim();
    if (trimmed.startsWith('{')) {
      const parsed = safeParseJson(trimmed, null);
      if (parsed && typeof parsed === 'object') {
        const prov = String(parsed.providerID || parsed.provider || '').trim();
        const mod = String(parsed.modelID || parsed.model || parsed.id || '').trim();
        if (prov && mod) return `${prov}/${mod}`;
        return mod || prov;
      }
    }
    return trimmed.slice(0, 120);
  }
  if (typeof rawModel === 'object') {
    const prov = String(rawModel.providerID || rawModel.provider || '').trim();
    const mod = String(rawModel.modelID || rawModel.model || rawModel.id || '').trim();
    if (prov && mod) return `${prov}/${mod}`;
    return (mod || prov).slice(0, 120);
  }
  return '';
}

function normalizeRole(rawType, parsedMsgData) {
  const candidates = [
    rawType,
    parsedMsgData?.role,
    parsedMsgData?.type,
    parsedMsgData?.kind,
  ];
  for (const c of candidates) {
    const s = String(c || '').trim().toLowerCase();
    if (s === 'user' || s === 'human') return 'user';
    if (s === 'assistant' || s === 'agent' || s === 'model') return 'assistant';
  }
  return '';
}

function extractPartDetails(partType, rawData) {
  const data = safeParseJson(rawData, null);
  const t = String(partType || data?.type || '').trim().toLowerCase();
  const texts = [];
  const tools = [];
  const files = [];

  if (typeof rawData === 'string' && !data && rawData.trim()) {
    if (t === 'text' || t === 'markdown' || t === '') {
      texts.push(rawData.trim());
    }
    return { texts, tools, files };
  }
  if (!data || typeof data !== 'object') return { texts, tools, files };

  if (t === 'text' || t === 'markdown' || t === 'input_text' || t === 'output_text' || t === '') {
    const txt = data.text ?? data.content ?? data.value;
    if (typeof txt === 'string' && txt.trim()) texts.push(txt.trim());
  } else if (t === 'file' || t === 'image' || t === 'attachment') {
    const fp = data.path || data.filePath || data.url || data.filename || data.name || '';
    if (typeof fp === 'string' && fp.trim()) {
      files.push(fp.trim());
      texts.push(`[MEDIA:${fp.trim()}]`);
    }
  } else if (t === 'tool' || t === 'tool-invocation' || t === 'tool_use' || t === 'tool-call') {
    const toolName = String(data.tool || data.toolName || data.name || '').trim();
    if (toolName) tools.push(toolName);
    const inp = data.state?.input || data.input || data.args || data.arguments;
    const inpObj = typeof inp === 'string' ? safeParseJson(inp, null) : inp;
    if (inpObj && typeof inpObj === 'object') {
      for (const k of ['file_path', 'filePath', 'path', 'target', 'pattern', 'notebook_path']) {
        if (typeof inpObj[k] === 'string' && inpObj[k].trim()) files.push(inpObj[k].trim());
      }
    }
  }
  // Intentionally skip verbose `reasoning` / raw `step-finish` blobs so search index stays sharp.
  return { texts, tools, files };
}

function extractMessageFallback(rawData) {
  const data = safeParseJson(rawData, null);
  if (!data || typeof data !== 'object') {
    return { texts: typeof rawData === 'string' && rawData.trim() ? [rawData.trim()] : [], tools: [], files: [], model: '' };
  }
  const texts = [];
  const tools = [];
  const files = [];
  const model = normalizeModelHint(data.model || (data.providerID && data.modelID ? { providerID: data.providerID, modelID: data.modelID } : ''));
  if (typeof data.text === 'string' && data.text.trim()) texts.push(data.text.trim());
  if (typeof data.content === 'string' && data.content.trim()) texts.push(data.content.trim());
  if (Array.isArray(data.content)) {
    for (const blk of data.content) {
      const d = extractPartDetails(blk?.type || 'text', blk);
      texts.push(...d.texts);
      tools.push(...d.tools);
      files.push(...d.files);
    }
  }
  if (Array.isArray(data.parts)) {
    for (const blk of data.parts) {
      const d = extractPartDetails(blk?.type || 'text', blk);
      texts.push(...d.texts);
      tools.push(...d.tools);
      files.push(...d.files);
    }
  }
  return { texts, tools, files, model };
}

function positiveInt(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function extractModelParts(rawModel, fallbackParsed = null) {
  const obj = (typeof rawModel === 'string' && rawModel.trim().startsWith('{'))
    ? safeParseJson(rawModel, null)
    : (rawModel && typeof rawModel === 'object' ? rawModel : null);
  let providerID = String(obj?.providerID || obj?.provider || fallbackParsed?.providerID || '').trim();
  let modelID = String(obj?.modelID || obj?.id || obj?.model || fallbackParsed?.modelID || '').trim();
  if ((!providerID || !modelID) && typeof rawModel === 'string' && !rawModel.trim().startsWith('{')) {
    const trimmed = rawModel.trim();
    const slash = trimmed.indexOf('/');
    if (slash > 0) {
      if (!providerID) providerID = trimmed.slice(0, slash).trim();
      if (!modelID) modelID = trimmed.slice(slash + 1).trim();
    } else if (!modelID && trimmed) {
      modelID = trimmed;
    }
  }
  const hint = normalizeModelHint(rawModel) || (providerID && modelID ? `${providerID}/${modelID}` : (modelID || providerID));
  return { providerID, modelID, hint, obj };
}

function extractMessageTokenUsage(parsed) {
  const t = parsed?.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : null;
  if (!t) return null;
  const input = Math.max(0, Number(t.input ?? t.input_tokens ?? 0) || 0);
  const output = Math.max(0, Number(t.output ?? t.output_tokens ?? 0) || 0);
  const reasoning = Math.max(0, Number(t.reasoning ?? t.reasoning_tokens ?? 0) || 0);
  const cacheRead = Math.max(0, Number(t.cache?.read ?? t.cacheRead ?? t.cache_read ?? 0) || 0);
  const cacheWrite = Math.max(0, Number(t.cache?.write ?? t.cacheWrite ?? t.cache_write ?? 0) || 0);
  const partSum = input + cacheRead + cacheWrite + output + reasoning;
  const explicitTotal = Math.max(0, Number(t.total ?? t.total_tokens ?? 0) || 0);
  const turnTokens = partSum > 0 ? partSum : explicitTotal;
  return { input, output, reasoning, cacheRead, cacheWrite, turnTokens };
}

function modelLimitFromEntry(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  return positiveInt(entry?.limit?.input ?? entry?.limit?.context ?? entry?.contextWindow ?? entry?.contextLimit);
}

function lookupProviderModelContextLimit(providers, providerID, modelID, modelHint = '') {
  if (!providers || typeof providers !== 'object') return 0;
  const provLow = String(providerID || '').toLowerCase();
  const modLow = String(modelID || '').toLowerCase();
  const hintLow = String(modelHint || '').toLowerCase();

  // 1. Direct exact lookup by providerID + modelID (or full hint)
  if (providerID && providers[providerID]?.models && typeof providers[providerID].models === 'object') {
    const models = providers[providerID].models;
    const direct = modelLimitFromEntry(models[modelID]) || modelLimitFromEntry(models[modelHint]);
    if (direct > 0) return direct;
  }

  // 2. Scan provider entries (matching provider first, then all providers for suffix matches)
  const ordered = Object.entries(providers).sort(([a], [b]) => {
    const aHit = provLow && a.toLowerCase() === provLow ? 0 : 1;
    const bHit = provLow && b.toLowerCase() === provLow ? 0 : 1;
    return aHit - bHit;
  });

  for (const [pKey, pVal] of ordered) {
    const models = pVal?.models;
    if (!models || typeof models !== 'object') continue;
    const pMatches = provLow && pKey.toLowerCase() === provLow;
    for (const [mKey, mCfg] of Object.entries(models)) {
      const mKeyLow = mKey.toLowerCase();
      const exact = (modLow && mKeyLow === modLow) || (hintLow && mKeyLow === hintLow);
      const suffix = Boolean(
        modLow && (!provLow || pMatches) && (mKeyLow.endsWith(`/${modLow}`) || modLow.endsWith(`/${mKeyLow}`))
      );
      if (exact || suffix) {
        const lim = modelLimitFromEntry(mCfg);
        if (lim > 0) return lim;
      }
    }
  }
  return 0;
}

function readOpencodeConfigContextWindow(providerID, modelID, modelHint = '', opts = {}) {
  const customHome = Boolean(opts.homeDir);
  const homeDir = opts.homeDir || os.homedir();
  const xdgConfig = customHome ? '' : (process.env.XDG_CONFIG_HOME || '').trim();
  const explicitCfg = customHome ? String(opts.opencodeConfigPath || '').trim() : String(opts.opencodeConfigPath || process.env.OPENCODE_CONFIG || '').trim();
  const candDirs = [
    opts.opencodeConfigDir,
    customHome ? '' : (process.env.OPENCODE_CONFIG_DIR || '').trim(),
    xdgConfig ? path.join(xdgConfig, 'opencode') : '',
    path.join(homeDir, '.config', 'opencode'),
  ].filter(Boolean);

  const candFiles = [];
  if (explicitCfg) candFiles.push(explicitCfg);
  for (const dir of [...new Set(candDirs)]) {
    candFiles.push(path.join(dir, 'opencode.json'), path.join(dir, 'opencode.jsonc'));
  }

  for (const fp of [...new Set(candFiles)]) {
    if (!fp || !fs.existsSync(fp)) continue;
    try {
      const raw = fs.readFileSync(fp, 'utf8');
      const cfgJson = JSON.parse(stripJsoncComments(raw || '{}'));
      const lim = lookupProviderModelContextLimit(cfgJson?.provider, providerID, modelID, modelHint);
      if (lim > 0) return { contextWindow: lim, limitSource: 'opencode_config' };
    } catch {}
  }

  // Also check OpenCode's local models.dev catalog cache (`models.json`) for real provider limits.
  const xdgCache = customHome ? '' : (process.env.XDG_CACHE_HOME || '').trim();
  const cacheDirs = [
    opts.opencodeCacheDir,
    xdgCache ? path.join(xdgCache, 'opencode') : '',
    path.join(homeDir, '.cache', 'opencode'),
    path.join(homeDir, '.local', 'share', 'opencode'),
  ].filter(Boolean);
  for (const dir of [...new Set(cacheDirs)]) {
    const fp = path.join(dir, 'models.json');
    if (!fs.existsSync(fp)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
      const providers = parsed?.provider && typeof parsed.provider === 'object' ? parsed.provider : parsed;
      const lim = lookupProviderModelContextLimit(providers, providerID, modelID, modelHint);
      if (lim > 0) return { contextWindow: lim, limitSource: 'opencode_models_cache' };
    } catch {}
  }
  return { contextWindow: 0, limitSource: '' };
}

function getContextWindowForModel(modelHint = '', usedTokens = 0) {
  const m = String(modelHint || '').toLowerCase();
  let base = 200_000;
  if (!m) base = 200_000;
  else if (m.includes('gemini') || m.includes('gpt-4.1')) base = 1_000_000;
  else if (m.includes('claude')) base = 200_000;
  else if (m.includes('gpt-5') || m.includes('o3') || m.includes('o4') || m.includes('codex')) base = 272_000;
  else if (m.includes('gpt-4') || m.includes('deepseek') || m.includes('qwen') || m.includes('llama')) base = 128_000;
  const used = Number(usedTokens || 0);
  if (used > base) {
    const stepped = used > 272_000 ? 1_000_000 : (used > 200_000 ? 272_000 : 200_000);
    if (stepped > base) return stepped;
  }
  return base;
}

function resolveOpencodeContextWindow({ parsedMsg, rawRowModel, providerID, modelID, modelHint, usedTokens, opts }) {
  const explicit =
    positiveInt(parsedMsg?.model?.limit?.input)
    || positiveInt(parsedMsg?.model?.limit?.context)
    || positiveInt(parsedMsg?.limit?.input)
    || positiveInt(parsedMsg?.limit?.context)
    || positiveInt(parsedMsg?.contextWindow)
    || positiveInt(parsedMsg?.contextLimit)
    || positiveInt(rawRowModel?.limit?.input)
    || positiveInt(rawRowModel?.limit?.context)
    || positiveInt(rawRowModel?.contextWindow)
    || positiveInt(rawRowModel?.contextLimit);
  if (explicit > 0) return { contextWindow: explicit, limitSource: 'session_meta', limitEstimated: false };

  const fromCfg = readOpencodeConfigContextWindow(providerID, modelID, modelHint, opts);
  if (fromCfg.contextWindow > 0) {
    return { contextWindow: fromCfg.contextWindow, limitSource: fromCfg.limitSource, limitEstimated: false };
  }

  return {
    contextWindow: getContextWindowForModel(modelHint, usedTokens),
    limitSource: 'heuristic',
    limitEstimated: true,
  };
}

function readOpencodeSessionRow(ocdb, tableNames, sessionNativeId) {
  if (tableNames.has('session_v2')) {
    const sql = sessionNativeId
      ? `SELECT id, title, directory, model, tokens_input, tokens_output, tokens_reasoning,
                tokens_cache_read, tokens_cache_write, cost, time_updated, time_created
         FROM session_v2 WHERE id = ? LIMIT 1`
      : `SELECT id, title, directory, model, tokens_input, tokens_output, tokens_reasoning,
                tokens_cache_read, tokens_cache_write, cost, time_updated, time_created
         FROM session_v2 WHERE time_archived IS NULL ORDER BY time_updated DESC LIMIT 1`;
    const row = sessionNativeId ? ocdb.prepare(sql).get(sessionNativeId) : ocdb.prepare(sql).get();
    return row ? { row, isV2: true } : null;
  }
  if (tableNames.has('session')) {
    const sCols = new Set(ocdb.prepare('PRAGMA table_info(session)').all().map((c) => c.name));
    const sel = [
      'id',
      sCols.has('title') ? 'title' : "'' AS title",
      sCols.has('directory') ? 'directory' : "'' AS directory",
      sCols.has('model') ? 'model' : "'' AS model",
      sCols.has('tokens_input') ? 'tokens_input' : '0 AS tokens_input',
      sCols.has('tokens_output') ? 'tokens_output' : '0 AS tokens_output',
      sCols.has('tokens_reasoning') ? 'tokens_reasoning' : '0 AS tokens_reasoning',
      sCols.has('tokens_cache_read') ? 'tokens_cache_read' : '0 AS tokens_cache_read',
      sCols.has('tokens_cache_write') ? 'tokens_cache_write' : '0 AS tokens_cache_write',
      sCols.has('cost') ? 'cost' : '0 AS cost',
      sCols.has('time_updated') ? 'time_updated' : '0 AS time_updated',
      sCols.has('time_created') ? 'time_created' : '0 AS time_created',
    ].join(', ');
    const sql = sessionNativeId
      ? `SELECT ${sel} FROM session WHERE id = ? LIMIT 1`
      : `SELECT ${sel} FROM session ORDER BY time_updated DESC LIMIT 1`;
    const row = sessionNativeId ? ocdb.prepare(sql).get(sessionNativeId) : ocdb.prepare(sql).get();
    return row ? { row, isV2: false } : null;
  }
  return null;
}

function readRecentSessionMessages(ocdb, tableNames, sessionId, isV2) {
  if (isV2 && tableNames.has('session_message')) {
    return ocdb.prepare(
      'SELECT id, type, seq, time_created, data FROM session_message WHERE session_id = ? ORDER BY seq DESC, time_created DESC LIMIT 60'
    ).all(sessionId);
  }
  if (tableNames.has('message')) {
    return ocdb.prepare(
      'SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created DESC, id DESC LIMIT 60'
    ).all(sessionId);
  }
  return [];
}

/**
 * Reads live active context-window token usage for an OpenCode session from `opencode.db`.
 * Uses the newest completed `assistant` turn's per-request token telemetry instead of lifetime
 * cumulative `session_v2` columns so long cached sessions and post-compaction drops stay accurate.
 */
export function readOpencodeContextUsage(opencodeDbPath, sessionNativeId = '', opts = {}) {
  if (!opencodeDbPath || !fs.existsSync(opencodeDbPath)) return null;
  let ocdb;
  try {
    ocdb = new DatabaseSync(opencodeDbPath, { readOnly: true });
    try { ocdb.exec('PRAGMA busy_timeout = 3000;'); } catch {}
    const tableNames = new Set(
      ocdb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)
    );
    const found = readOpencodeSessionRow(ocdb, tableNames, sessionNativeId);
    if (!found) return null;
    const { row, isV2 } = found;

    const sessionInput = Number(row.tokens_input || 0);
    const sessionCacheRead = Number(row.tokens_cache_read || 0);
    const sessionCacheWrite = Number(row.tokens_cache_write || 0);
    const sessionOutput = Number(row.tokens_output || 0);
    const sessionReasoning = Number(row.tokens_reasoning || 0);
    const sessionTotalTokens = sessionInput + sessionCacheRead + sessionCacheWrite + sessionOutput + sessionReasoning;

    const recentMsgs = readRecentSessionMessages(ocdb, tableNames, row.id, isV2);
    let assistantCount = 0;
    let matchedTurn = null;
    let fallbackAssistantParsed = null;

    for (const m of recentMsgs) {
      const parsed = safeParseJson(m.data, null);
      const role = normalizeRole(isV2 ? m.type : (parsed?.role || parsed?.type), parsed);
      if (role !== 'assistant') continue;
      assistantCount++;
      if (!fallbackAssistantParsed && parsed) fallbackAssistantParsed = parsed;
      if (!matchedTurn) {
        const tok = extractMessageTokenUsage(parsed);
        if (tok && tok.turnTokens > 0) {
          matchedTurn = { parsed, tok };
        }
      }
    }

    let input = 0;
    let cacheRead = 0;
    let cacheWrite = 0;
    let output = 0;
    let reasoning = 0;
    let usedTokens = 0;
    let hasExactTokens = true;

    if (matchedTurn) {
      ({ input, cacheRead, cacheWrite, output, reasoning, turnTokens: usedTokens } = matchedTurn.tok);
    } else if (assistantCount <= 1) {
      // Single-turn fallback for fixtures/older rows where per-message tokens are omitted.
      input = sessionInput;
      cacheRead = sessionCacheRead;
      cacheWrite = sessionCacheWrite;
      output = sessionOutput;
      reasoning = sessionReasoning;
      usedTokens = sessionTotalTokens;
    } else {
      hasExactTokens = false;
    }

    const rawRowModelObj = safeParseJson(row.model, null);
    const msgParsed = matchedTurn?.parsed || fallbackAssistantParsed || null;
    const msgRawModel = msgParsed?.model
      || (msgParsed?.providerID && msgParsed?.modelID ? { providerID: msgParsed.providerID, modelID: msgParsed.modelID } : null);
    const modelParts = msgRawModel ? extractModelParts(msgRawModel, msgParsed) : extractModelParts(row.model);
    const fallbackParts = msgRawModel ? extractModelParts(row.model) : null;
    const providerID = modelParts.providerID || fallbackParts?.providerID || '';
    const modelID = modelParts.modelID || fallbackParts?.modelID || '';
    const model = modelParts.hint || fallbackParts?.hint || '';

    const { contextWindow, limitSource, limitEstimated } = resolveOpencodeContextWindow({
      parsedMsg: msgParsed,
      rawRowModel: rawRowModelObj,
      providerID,
      modelID,
      modelHint: model,
      usedTokens,
      opts,
    });
    const pct = contextWindow > 0 ? Math.min(100, Math.round((usedTokens / contextWindow) * 100)) : 0;

    return {
      ok: true,
      source: 'opencode',
      sessionId: row.id,
      sessionUid: `opencode:${row.id}`,
      title: row.title || '',
      cwd: row.directory || '',
      model,
      usedTokens,
      contextWindow,
      pct,
      hasExactTokens,
      limitEstimated,
      limitSource,
      sessionTotalTokens,
      tokens: {
        input,
        output,
        reasoning,
        cacheRead,
        cacheWrite,
      },
      cost: Number(row.cost || 0),
      updatedAt: toIsoTimestamp(row.time_updated || row.time_created),
    };
  } catch {
    return null;
  } finally {
    try { ocdb?.close(); } catch {}
  }
}

/**
 * Incremental read-only SQLite indexer for OpenCode Desktop & CLI (`opencode.db`).
 * Automatically supports both modern OpenCode v2 (`session_v2`, `session_message`, `session_part`)
 * and legacy OpenCode v1 (`session`, `message`, `part`) table layouts.
 */
export function indexOpencodeSessions(db, location, cfg, opts = {}) {
  const stats = { source: 'opencode', scanned: 0, updated: 0, skipped: 0, newTurns: 0, errors: 0 };
  const dbPath = location?.dbPath || '';
  if (!dbPath || !fs.existsSync(dbPath)) return stats;

  let ocdb;
  try {
    ocdb = new DatabaseSync(dbPath, { readOnly: true });
    try { ocdb.exec('PRAGMA busy_timeout = 5000;'); } catch {}
  } catch {
    stats.errors++;
    return stats;
  }

  try {
    const tableNames = new Set(
      ocdb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)
    );
    const hasV2 = tableNames.has('session_v2') && tableNames.has('session_message');
    const hasV1 = !hasV2 && tableNames.has('session') && tableNames.has('message');
    if (!hasV2 && !hasV1) return stats;

    // 1. Load project directory map
    const projectMap = new Map();
    if (tableNames.has('project')) {
      try {
        const projRows = ocdb.prepare('SELECT id, worktree, name FROM project').all();
        for (const p of projRows) {
          const wt = String(p.worktree || '').trim();
          projectMap.set(p.id, { id: p.id, worktree: wt, name: String(p.name || '').trim() });
          if (wt && !isPathExcluded(wt, cfg)) {
            const pInfo = resolveProjectKey(wt, { skipGit: Boolean(opts.skipGit), cfg });
            if (pInfo.projectKey && pInfo.projectKey !== 'global-unassigned') {
              upsertProject(db, {
                ...pInfo,
                label: p.name || pInfo.label,
                nativeSource: 'opencode',
                nativeProjectId: p.id,
              }, cfg);
            }
          }
        }
      } catch {}
    }

    // 2. Load sessions (v2 preferred, v1 fallback)
    let sessions = [];
    if (hasV2) {
      sessions = ocdb.prepare(`
        SELECT id, project_id, parent_id, fork_session_id, directory, path, title,
               model, agent, time_created, time_updated, time_archived
        FROM session_v2
        ORDER BY time_updated DESC
      `).all();
    } else {
      const sCols = new Set(ocdb.prepare('PRAGMA table_info(session)').all().map((c) => c.name));
      const selCols = [
        'id',
        sCols.has('project_id') ? 'project_id' : "'' AS project_id",
        sCols.has('parent_id') ? 'parent_id' : "'' AS parent_id",
        "'' AS fork_session_id",
        sCols.has('directory') ? 'directory' : "'' AS directory",
        "'' AS path",
        sCols.has('title') ? 'title' : "'' AS title",
        sCols.has('model') ? 'model' : "'' AS model",
        "'' AS agent",
        sCols.has('time_created') ? 'time_created' : '0 AS time_created',
        sCols.has('time_updated') ? 'time_updated' : '0 AS time_updated',
        'NULL AS time_archived',
      ];
      sessions = ocdb.prepare(`SELECT ${selCols.join(', ')} FROM session ORDER BY time_updated DESC`).all();
    }

    const getExisting = db.prepare(
      'SELECT session_uid, mtime_ms, turn_count, project_key, manual_project_lock FROM sessions WHERE session_uid = ?'
    );
    const deleteMsgs = db.prepare('DELETE FROM messages WHERE session_uid = ?');
    const deleteSigs = db.prepare('DELETE FROM session_signals WHERE session_uid = ?');
    const upsertSess = db.prepare(`
      INSERT INTO sessions(
        session_uid, source, native_id, project_key, title, cwd, git_branch,
        originator, model_hint, file_path, file_size, mtime_ms, byte_offset,
        turn_count, is_subagent, started_at, last_activity_at, parent_session_uid
      ) VALUES (?, 'opencode', ?, ?, ?, ?, '', ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?)
      ON CONFLICT(session_uid) DO UPDATE SET
        project_key = CASE WHEN COALESCE(sessions.manual_project_lock, 0) = 1 THEN sessions.project_key ELSE excluded.project_key END,
        title = excluded.title,
        cwd = excluded.cwd,
        originator = excluded.originator,
        model_hint = excluded.model_hint,
        file_path = excluded.file_path,
        mtime_ms = excluded.mtime_ms,
        turn_count = excluded.turn_count,
        is_subagent = excluded.is_subagent,
        started_at = CASE WHEN sessions.started_at = '' THEN excluded.started_at ELSE sessions.started_at END,
        last_activity_at = excluded.last_activity_at,
        parent_session_uid = CASE WHEN excluded.parent_session_uid != '' THEN excluded.parent_session_uid ELSE sessions.parent_session_uid END
    `);
    const insertMsg = db.prepare(`
      INSERT INTO messages(session_uid, turn_index, native_step, role, text, session_title, tool_summary, created_at, phase)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const hasPartV2 = hasV2 && tableNames.has('session_part');
    const hasPartV1 = hasV1 && tableNames.has('part');

    const stmtMsgsV2 = hasV2
      ? ocdb.prepare('SELECT id, type, seq, time_created, data FROM session_message WHERE session_id = ? ORDER BY seq ASC, time_created ASC')
      : null;
    const stmtPartsV2 = hasPartV2
      ? ocdb.prepare('SELECT message_id, ordinal, type, data FROM session_part WHERE session_id = ? ORDER BY message_id ASC, ordinal ASC')
      : null;
    const stmtMsgsV1 = hasV1
      ? ocdb.prepare('SELECT id, time_created, data FROM message WHERE session_id = ? ORDER BY time_created ASC, id ASC')
      : null;
    const stmtPartsV1 = hasPartV1
      ? ocdb.prepare('SELECT message_id, data FROM part WHERE session_id = ? ORDER BY time_created ASC, id ASC')
      : null;

    for (const s of sessions) {
      if (!s || !s.id) continue;
      stats.scanned++;
      try {
        const projMeta = projectMap.get(s.project_id) || null;
        const cwd = String(s.directory || s.path || projMeta?.worktree || '').trim();
        if (cwd && isPathExcluded(cwd, cfg)) {
          stats.skipped++;
          continue;
        }

        const sessionUid = `opencode:${s.id}`;
        const mtimeMs = Math.max(Number(s.time_updated || 0), Number(s.time_created || 0));
        const existing = getExisting.get(sessionUid);
        if (existing && Number(existing.mtime_ms || 0) >= mtimeMs && Number(existing.turn_count || 0) > 0 && !opts.force) {
          stats.skipped++;
          continue;
        }

        const rawMsgs = hasV2 ? stmtMsgsV2.all(s.id) : stmtMsgsV1.all(s.id);
        const partsByMsg = new Map();
        const rawParts = hasPartV2 ? stmtPartsV2.all(s.id) : (hasPartV1 ? stmtPartsV1.all(s.id) : []);
        for (const pt of rawParts) {
          if (!partsByMsg.has(pt.message_id)) partsByMsg.set(pt.message_id, []);
          partsByMsg.get(pt.message_id).push(pt);
        }

        let modelHint = normalizeModelHint(s.model);
        const turns = [];
        const allFiles = [];
        const allTools = [];

        for (let idx = 0; idx < rawMsgs.length; idx++) {
          const m = rawMsgs[idx];
          const msgDataObj = safeParseJson(m.data, null);
          const role = normalizeRole(m.type, msgDataObj);
          if (!role) continue;

          const msgParts = partsByMsg.get(m.id) || [];
          const texts = [];
          const tools = [];
          const files = [];

          for (const pt of msgParts) {
            const det = extractPartDetails(pt.type, pt.data);
            texts.push(...det.texts);
            tools.push(...det.tools);
            files.push(...det.files);
          }

          const fb = extractMessageFallback(m.data);
          if (!modelHint && fb.model) modelHint = fb.model;
          if (!texts.length && fb.texts.length) texts.push(...fb.texts);
          if (!tools.length && fb.tools.length) tools.push(...fb.tools);
          if (!files.length && fb.files.length) files.push(...fb.files);

          const cleanText = redactText(texts.join('\n').trim());
          if (!cleanText && !tools.length) continue;

          const uniqTools = [...new Set(tools)].slice(0, 12);
          allTools.push(...uniqTools);
          allFiles.push(...files);

          turns.push({
            nativeStep: Number.isFinite(Number(m.seq)) ? Number(m.seq) : idx,
            role,
            phase: role !== 'assistant' ? '' : !cleanText || msgDataObj?.finish === 'tool-calls'
              ? 'commentary' : msgDataObj?.finish === 'stop' ? 'final_answer' : '',
            text: cleanText || `[tools: ${uniqTools.join(', ')}]`,
            toolSummary: uniqTools.join(', '),
            createdAt: toIsoTimestamp(m.time_created),
          });
        }

        if (!turns.length) {
          stats.skipped++;
          continue;
        }

        const projInfo = cwd
          ? resolveProjectKey(cwd, { skipGit: Boolean(opts.skipGit), cfg })
          : { projectKey: 'global-unassigned', label: 'Global / No Workspace', gitRemoteNorm: '', canonicalPath: '' };
        const projectKey = upsertProject(db, {
          ...projInfo,
          label: projMeta?.name || projInfo.label,
          nativeSource: projMeta?.id ? 'opencode' : '',
          nativeProjectId: projMeta?.id || '',
        }, cfg);

        const firstUserTurn = turns.find((t) => t.role === 'user');
        const title = redactText(String(s.title || firstUserTurn?.text || s.id).replace(/\s+/g, ' ').trim()).slice(0, 140);
        const parentRaw = String(s.parent_id || s.fork_session_id || '').trim();
        const parentUid = parentRaw ? `opencode:${parentRaw}` : '';
        const isSubagent = (s.parent_id && !s.fork_session_id) ? 1 : 0;
        const startedAt = toIsoTimestamp(s.time_created) || turns[0]?.createdAt || new Date().toISOString();
        const lastActivityAt = toIsoTimestamp(s.time_updated) || turns[turns.length - 1]?.createdAt || startedAt;

        upsertSess.run(
          sessionUid,
          s.id,
          projectKey,
          title,
          cwd,
          String(s.agent || 'opencode'),
          modelHint,
          `${dbPath}#${s.id}`,
          mtimeMs,
          turns.length,
          isSubagent,
          startedAt,
          lastActivityAt,
          parentUid
        );

        deleteMsgs.run(sessionUid);
        deleteSigs.run(sessionUid);

        const combinedForSignals = [];
        for (let i = 0; i < turns.length; i++) {
          const t = turns[i];
          insertMsg.run(sessionUid, i, t.nativeStep, t.role, t.text, title, t.toolSummary, t.createdAt, t.phase || '');
          if (i < 6 || i >= turns.length - 4) combinedForSignals.push(t.text.slice(0, 800));
        }

        const sigs = extractSignalsFromText(combinedForSignals.join('\n'));
        for (const fp of allFiles.slice(0, 40)) {
          const cleanFp = String(fp || '').replace(/\\/g, '/').trim();
          if (cleanFp && cleanFp.length <= 240) sigs.files.add(cleanFp.toLowerCase());
        }
        if (sigs.files.size || sigs.entities.size || sigs.citations.size) {
          upsertSessionSignals(db, sessionUid, sigs);
        }

        stats.updated++;
        stats.newTurns += Math.max(0, turns.length - Number(existing?.turn_count || 0));
      } catch {
        stats.errors++;
      }
    }
  } finally {
    try { ocdb.close(); } catch {}
  }

  return stats;
}
