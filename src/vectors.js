import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { getPaths, loadProvidersSafe } from './config.js';
import { detectAntigravityFeaturesInstalled } from './setup.js';

export const EMBEDDING_PROVIDERS = Object.freeze(['onnx', 'ollama', 'gemini']);
export const DEFAULT_OLLAMA_EMBED_MODELS = Object.freeze([
  'bge-m3',
  'qwen3-embedding',
  'nomic-embed-text',
  'mxbai-embed-large',
]);
export const DEFAULT_GEMINI_EMBED_MODEL = 'gemini-embedding-001';

export function normalizeEmbeddingProvider(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return EMBEDDING_PROVIDERS.includes(s) ? s : 'onnx';
}

export function getOllamaModelProfile(modelName) {
  const raw = String(modelName || 'bge-m3').trim() || 'bge-m3';
  const low = raw.toLowerCase();
  if (/^qwen3[-_]?embed/i.test(low) || low.includes('qwen3-embedding')) {
    return {
      modelName: raw,
      minCosine: 0.48,
      strongCosine: 0.55,
      maxGapFromTop: 0.14,
      formatQuery: (q) => `Instruct: Given a search query, retrieve relevant passages that answer the query\nQuery: ${q}`,
      formatDoc: (title, body) => `${title ? title + '. ' : ''}${body}`,
    };
  }
  if (/^nomic[-_]?embed/i.test(low)) {
    return {
      modelName: raw,
      minCosine: 0.50,
      strongCosine: 0.57,
      maxGapFromTop: 0.15,
      formatQuery: (q) => `search_query: ${q}`,
      formatDoc: (title, body) => `search_document: ${title ? title + '. ' : ''}${body}`,
    };
  }
  if (/^mxbai[-_]?embed/i.test(low)) {
    return {
      modelName: raw,
      minCosine: 0.50,
      strongCosine: 0.57,
      maxGapFromTop: 0.15,
      formatQuery: (q) => `Represent this sentence for searching relevant passages: ${q}`,
      formatDoc: (title, body) => `${title ? title + '. ' : ''}${body}`,
    };
  }
  if (/(?:^|\/)(?:multilingual-)?e5[-_]/i.test(low)) {
    return {
      modelName: raw,
      minCosine: 0.78,
      strongCosine: 0.83,
      maxGapFromTop: 0.07,
      formatQuery: (q) => `query: ${q}`,
      formatDoc: (title, body) => `passage: ${title ? title + '. ' : ''}${body}`,
    };
  }
  return {
    modelName: raw,
    minCosine: 0.46,
    strongCosine: 0.53,
    maxGapFromTop: 0.15,
    formatQuery: (q) => String(q || ''),
    formatDoc: (title, body) => `${title ? title + '. ' : ''}${body}`,
  };
}

export function resolveEmbeddingModelKey(opts = {}) {
  const provider = normalizeEmbeddingProvider(opts.embeddingProvider);
  if (provider === 'ollama') {
    const prof = getOllamaModelProfile(opts.ollamaEmbedModel);
    return {
      provider,
      modelKey: `ollama:${prof.modelName}`,
      modelName: prof.modelName,
      minCosine: prof.minCosine,
      strongCosine: prof.strongCosine,
      maxGapFromTop: prof.maxGapFromTop,
      formatQuery: prof.formatQuery,
      formatDoc: prof.formatDoc,
    };
  }
  if (provider === 'gemini') {
    const m = String(opts.geminiEmbedModel || DEFAULT_GEMINI_EMBED_MODEL).trim() || DEFAULT_GEMINI_EMBED_MODEL;
    return {
      provider,
      modelKey: `gemini:${m}`,
      modelName: m,
      minCosine: 0.50,
      strongCosine: 0.56,
      maxGapFromTop: 0.16,
      formatQuery: (q) => String(q || ''),
      formatDoc: (title, body) => `${title ? title + '. ' : ''}${body}`,
    };
  }
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const prof = VECTOR_PROFILES[pid];
  return {
    provider: 'onnx',
    modelKey: pid,
    modelName: pid,
    dim: prof.dim,
    minCosine: prof.minCosine,
    strongCosine: prof.strongCosine,
    maxGapFromTop: prof.maxGapFromTop,
    formatQuery: prof.formatQuery,
    formatDoc: prof.formatDoc,
  };
}

const LOW_SIGNAL_SLASH_RE = /^\/(?:clear|compact|resume|help|model|status|exit|quit|reset|init|login|logout|cost|doctor|memory|config|bug|review)\b/i;

export function isLowSignalVectorChunk(bodyText, titleText = '') {
  const cleaned = String(bodyText || '')
    .replace(/<(?:command-name|command-message|command-args|local-command-stdout|local-command-stderr|system-reminder)[^>]*>[\s\S]*?<\/(?:command-name|command-message|command-args|local-command-stdout|local-command-stderr|system-reminder)>/gi, ' ')
    .replace(/\[(?:tool_use|tool_result|tool_call|thinking|redacted)[^\]]*\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  if (LOW_SIGNAL_SLASH_RE.test(cleaned) && cleaned.length < 48) return true;
  const words = cleaned.match(/[\p{L}\d]{2,}/gu) || [];
  if (words.length < 3) {
    const hasTechId = /(?:https?:\/\/|[\w-]+\/[\w.-]+|\b[A-Z]{2,5}-[A-Z0-9]{4,}\b|[\w.-]+\.(?:js|ts|tsx|py|go|rs|md|json|sql|yml|yaml|css|html)\b)/i.test(cleaned);
    if (!hasTechId) return true;
  }
  const alphaLen = (cleaned.match(/[\p{L}\d]/gu) || []).length;
  if (alphaLen < 20) return true;
  const uniqueChars = new Set(cleaned.toLowerCase().replace(/\s+/g, '')).size;
  if (uniqueChars <= 4 && alphaLen < 80) return true;
  // Also skip trivial slash-only titled stubs if body barely repeats the title
  const cleanTitle = String(titleText || '').trim();
  if (cleanTitle && LOW_SIGNAL_SLASH_RE.test(cleanTitle) && alphaLen < 32) return true;
  return false;
}

export function cardFingerprint(row) {
  return crypto.createHash('sha256').update(JSON.stringify(['cards-v1', row.title, row.module_tag,
    row.layer2_summary, row.layer3_json])).digest('hex');
}

export function describeCardTopic(row) {
  let detail;
  try { detail = JSON.parse(row.layer3_json || '{}'); } catch {}
  const text = row.layer2_summary || detail?.goal || detail?.fullText ||
    (Array.isArray(detail?.canonFacts) && detail.canonFacts.map((f) => f?.text || f).join(' ')) || '';
  return [row.module_tag, text].filter(Boolean).join(' · ');
}

function l2NormalizeFloat32(arr) {
  const out = new Float32Array(arr.length);
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Number(arr[i]) || 0;
    out[i] = v;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm > 1e-8) {
    for (let i = 0; i < out.length; i++) out[i] /= norm;
  }
  return out;
}

function resolveOllamaBaseUrl(opts = {}) {
  const prov = opts.providersOverride || loadProvidersSafe();
  const raw = String(opts.ollamaUrl || prov?.ollamaUrl || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').trim();
  return (raw || 'http://127.0.0.1:11434').replace(/\/+$/, '');
}

function pickActiveGeminiKeyForEmbed(opts = {}) {
  const prov = opts.providersOverride || loadProvidersSafe();
  const keys = (Array.isArray(prov?.geminiKeys) ? prov.geminiKeys : []).filter(
    (k) => k?.key && !k.disabled && !(k.cooldownUntil && Date.now() < k.cooldownUntil)
  );
  if (keys.length > 0) return String(keys[0].key).trim();
  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  return envKey;
}

/**
 * Generates L2-normalized float32 embeddings via local Ollama (`/api/embed`, with fallback to `/api/embeddings`).
 */
export async function embedTextsWithOllama(texts, opts = {}) {
  const list = Array.isArray(texts) ? texts : [String(texts || '')];
  if (!list.length) return [];
  const fetchFn = opts.fetchImpl || globalThis.fetch;
  const baseUrl = resolveOllamaBaseUrl(opts);
  const model = String(opts.ollamaEmbedModel || 'bge-m3').trim() || 'bge-m3';
  const timeoutMs = Math.max(2000, Number(opts.timeoutMs || 25_000));

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchFn(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: list }),
      signal: ctrl.signal,
    });
    if (r.ok) {
      const j = await r.json();
      const vecs = Array.isArray(j?.embeddings) ? j.embeddings : (Array.isArray(j?.embedding) ? [j.embedding] : []);
      if (vecs.length === list.length) {
        return vecs.map(l2NormalizeFloat32);
      }
    }
    // Older Ollama fallback: single-text /api/embeddings
    const out = [];
    for (const txt of list) {
      const r2 = await fetchFn(`${baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: txt }),
        signal: ctrl.signal,
      });
      if (!r2.ok) {
        const errBody = await r2.text().catch(() => '');
        throw new Error(`Ollama embed HTTP ${r2.status}: ${errBody.slice(0, 140)}`);
      }
      const j2 = await r2.json();
      if (!Array.isArray(j2?.embedding)) throw new Error(`Ollama returned no embedding for model "${model}"`);
      out.push(l2NormalizeFloat32(j2.embedding));
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates L2-normalized 768-dim float32 embeddings via Google Gemini Embedding API (`gemini-embedding-001`).
 */
export async function embedTextsWithGeminiApi(texts, opts = {}) {
  const list = Array.isArray(texts) ? texts : [String(texts || '')];
  if (!list.length) return [];
  const apiKey = pickActiveGeminiKeyForEmbed(opts);
  if (!apiKey) throw new Error('Gemini API key is required for Gemini Embeddings.');
  const fetchFn = opts.fetchImpl || globalThis.fetch;
  const model = String(opts.geminiEmbedModel || DEFAULT_GEMINI_EMBED_MODEL).trim() || DEFAULT_GEMINI_EMBED_MODEL;
  const taskType = opts.taskType === 'RETRIEVAL_QUERY' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT';
  const outputDimensionality = Math.max(256, Math.min(3072, Number(opts.outputDimensionality || 768)));
  const timeoutMs = Math.max(2000, Number(opts.timeoutMs || 25_000));

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    if (list.length === 1) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;
      const r = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: list[0] }] },
          taskType,
          outputDimensionality,
        }),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        throw new Error(`Gemini Embed HTTP ${r.status}: ${errTxt.slice(0, 160)}`);
      }
      const j = await r.json();
      const vals = j?.embedding?.values;
      if (!Array.isArray(vals) || !vals.length) throw new Error('Gemini Embed returned empty vector');
      return [l2NormalizeFloat32(vals)];
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;
    const requests = list.map((t) => ({
      model: `models/${model}`,
      content: { parts: [{ text: t }] },
      taskType,
      outputDimensionality,
    }));
    const r = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      const errTxt = await r.text().catch(() => '');
      throw new Error(`Gemini BatchEmbed HTTP ${r.status}: ${errTxt.slice(0, 160)}`);
    }
    const j = await r.json();
    const embs = Array.isArray(j?.embeddings) ? j.embeddings : [];
    if (embs.length !== list.length) throw new Error('Gemini BatchEmbed vector count mismatch');
    return embs.map((e) => l2NormalizeFloat32(e?.values || []));
  } finally {
    clearTimeout(timer);
  }
}

const IDLE_DISPOSE_MS = 3 * 60 * 1000;
const ONNX_LOCK_STALE_MS = 30 * 60 * 1000;

function isPidAliveSafe(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

export function getOnnxIndexLockPath() {
  const { locksDir } = getPaths();
  fs.mkdirSync(locksDir, { recursive: true });
  return path.join(locksDir, 'onnx-indexing.lock');
}

export function getOnnxIndexLockStatus() {
  const lockPath = getOnnxIndexLockPath();
  if (!fs.existsSync(lockPath)) return { locked: false, pid: 0, owner: '', modelProfile: '', ageMs: 0 };
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    const pid = Number(raw?.pid || 0);
    const startedAt = Number(raw?.startedAt || 0);
    const ageMs = startedAt > 0 ? Math.max(0, Date.now() - startedAt) : 0;
    const alive = pid > 0 && isPidAliveSafe(pid);
    if (!alive || ageMs > ONNX_LOCK_STALE_MS) {
      return { locked: false, stale: true, pid, owner: String(raw?.owner || ''), modelProfile: String(raw?.modelProfile || ''), ageMs };
    }
    return {
      locked: true,
      ownedBySelf: pid === process.pid,
      pid,
      owner: String(raw?.owner || ''),
      modelProfile: String(raw?.modelProfile || ''),
      ageMs,
    };
  } catch {
    return { locked: false, stale: true, pid: 0, owner: '', modelProfile: '', ageMs: 0 };
  }
}

/**
 * Cross-process mutex (`~/.crossmem/locks/onnx-indexing.lock`) shared between
 * CrossMem Core Daemon and AntiGravity Features so two local ONNX neural nets
 * never run heavy embedding indexing simultaneously on the same machine.
 */
export async function acquireOnnxIndexLock(owner = 'crossmem', opts = {}) {
  const lockPath = getOnnxIndexLockPath();
  const staleMs = Math.max(2000, Number(opts.staleMs || ONNX_LOCK_STALE_MS));
  const waitMs = Math.max(0, Number(opts.lockWaitMs ?? 90_000));
  const pollMs = Math.max(50, Math.min(2000, Number(opts.pollMs || 600)));
  const modelProfile = String(opts.modelProfile || '');
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const deadline = Date.now() + waitMs;

  while (true) {
    if (opts.checkAbort && opts.checkAbort()) {
      return { acquired: false, aborted: true, lockPath, lockedByPid: 0 };
    }
    const payload = JSON.stringify({ pid: process.pid, owner, modelProfile, startedAt: Date.now(), token }) + '\n';
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try { fs.writeFileSync(fd, payload, 'utf8'); } finally { fs.closeSync(fd); }
      return { acquired: true, lockPath, token, pid: process.pid, owner };
    } catch (err) {
      if (err?.code !== 'EEXIST') {
        return { acquired: false, lockPath, error: String(err?.message || err), lockedByPid: 0 };
      }
      let holderPid = 0;
      let holderOwner = '';
      let stale = false;
      try {
        const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
        holderPid = Number(raw?.pid || 0);
        holderOwner = String(raw?.owner || '');
        const ageMs = Date.now() - Number(raw?.startedAt || 0);
        const alive = holderPid > 0 && isPidAliveSafe(holderPid);
        if (!alive || ageMs > staleMs) stale = true;
      } catch {
        try {
          const st = fs.statSync(lockPath);
          if ((Date.now() - st.mtimeMs) > Math.min(staleMs, 10_000)) stale = true;
        } catch {
          stale = true;
        }
      }
      if (stale) {
        try { fs.unlinkSync(lockPath); } catch {}
        continue;
      }
      if (Date.now() >= deadline) {
        return { acquired: false, deferred: true, lockPath, lockedByPid: holderPid, lockedByOwner: holderOwner };
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }
}

export function releaseOnnxIndexLock(handle) {
  if (!handle || !handle.acquired || !handle.lockPath) return false;
  try {
    const raw = JSON.parse(fs.readFileSync(handle.lockPath, 'utf8'));
    if (raw?.token === handle.token) {
      fs.unlinkSync(handle.lockPath);
      return true;
    }
  } catch {}
  return false;
}

export const VECTOR_PROFILES = Object.freeze({
  'gemma-2': {
    id: 'gemma-2',
    label: 'EmbeddingGemma 2 (Gemma 4 · 8K)',
    repo: 'onnx-community/embeddinggemma-2-ONNX',
    dtype: 'q4',
    textOnlyModel: true,
    pooling: 'mean',
    dim: 768,
    approxMB: 180,
    minCosine: 0.61,
    strongCosine: 0.665,
    maxGapFromTop: 0.14,
    batchSize: 2,
    formatQuery: (q) => `task: search result | query: ${q}`,
    formatDoc: (title, body) => `title: ${title || 'none'} | text: ${body}`,
  },
  'bge-m3': {
    id: 'bge-m3',
    label: 'BGE-M3 568M (1024d 8-bit · 8K)',
    repo: 'Xenova/bge-m3',
    dtype: 'q8',
    textOnlyModel: false,
    pooling: 'cls',
    dim: 1024,
    approxMB: 545,
    minCosine: 0.45,
    strongCosine: 0.52,
    maxGapFromTop: 0.16,
    batchSize: 2,
    formatQuery: (q) => String(q || ''),
    formatDoc: (title, body) => `${title ? title + '. ' : ''}${body}`,
  },
});

export function normalizeVectorProfile(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return VECTOR_PROFILES[key] ? key : 'gemma-2';
}

const runtimeState = {
  phase: 'idle', // 'idle' | 'installing_runtime' | 'downloading_model' | 'indexing' | 'ready' | 'error'
  activeProfile: 'gemma-2',
  downloadPct: 0,
  downloadFile: '',
  indexedDocs: 0,
  totalDocs: 0,
  indexPct: 0,
  lastError: null,
  lastSyncAt: 0,
  abortRequested: false,
};

let __installPromise = null;
let __indexPromise = null;
let __loadedPipeline = null;
let __loadedProfileId = null;
let __loadedRuntimeDir = null;
let __idleDisposeTimer = null;
let __transformersMod = null;
let __transformersDir = null;
let __vectorCache = { dbPath: '', modelId: '', mtimeMs: 0, rows: [] };

function getTransformersPkgPath(runtimeDir) {
  return path.join(runtimeDir, 'node_modules', '@huggingface', 'transformers', 'package.json');
}

export function isVectorRuntimeInstalled(runtimeDir) {
  try {
    if (!runtimeDir) return false;
    const pkgPath = getTransformersPkgPath(runtimeDir);
    if (!fs.existsSync(pkgPath)) return false;
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const maj = parseInt(String(pkg?.version || '0').split('.')[0], 10);
    return Number.isFinite(maj) && maj >= 4;
  } catch {
    return false;
  }
}

export function isModelCachedLocally(runtimeDir, profileId) {
  const prof = VECTOR_PROFILES[normalizeVectorProfile(profileId)];
  try {
    const onnxDir = path.join(runtimeDir, 'models', ...prof.repo.split('/'), 'onnx');
    if (!fs.existsSync(onnxDir)) return false;
    return fs.readdirSync(onnxDir).some((f) => f.endsWith('.onnx'));
  } catch {
    return false;
  }
}

/**
 * Resolves the ONNX vector runtime directory.
 * Prefers `~/.crossmem/vector-runtime` if installed there, otherwise automatically
 * reuses an existing AntiGravity Features `backups/vector-runtime` on the same PC so
 * users never download 130-210 MB twice!
 */
export function resolveVectorRuntimeDir(explicitDir = '') {
  if (explicitDir) return { runtimeDir: explicitDir, sharedWithAgy: false };
  const { vectorRuntimeDir } = getPaths();
  if (isVectorRuntimeInstalled(vectorRuntimeDir)) {
    return { runtimeDir: vectorRuntimeDir, sharedWithAgy: false };
  }
  try {
    const agy = detectAntigravityFeaturesInstalled();
    if (agy?.installed && agy.dir) {
      const agyRt = path.join(agy.dir, 'backups', 'vector-runtime');
      if (isVectorRuntimeInstalled(agyRt)) {
        return { runtimeDir: agyRt, sharedWithAgy: true };
      }
    }
  } catch {}
  return { runtimeDir: vectorRuntimeDir, sharedWithAgy: false };
}

function openVectorsDb(vectorsDbPath, readOnly = false) {
  fs.mkdirSync(path.dirname(vectorsDbPath), { recursive: true });
  const vDb = new DatabaseSync(vectorsDbPath, readOnly ? { readOnly: true } : {});
  if (!readOnly) {
    vDb.exec('PRAGMA busy_timeout = 1500; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    vDb.exec(`
      CREATE TABLE IF NOT EXISTS vector_docs (
        doc_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        session_uid TEXT NOT NULL,
        source TEXT NOT NULL,
        project_key TEXT NOT NULL DEFAULT '',
        turn_index INTEGER NOT NULL DEFAULT 0,
        role TEXT NOT NULL DEFAULT 'assistant',
        title TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT '',
        is_subagent INTEGER NOT NULL DEFAULT 0,
        snippet TEXT NOT NULL DEFAULT '',
        content_hash TEXT NOT NULL DEFAULT '',
        dim INTEGER NOT NULL,
        vec BLOB NOT NULL,
        PRIMARY KEY (doc_id, model_id)
      );
      CREATE INDEX IF NOT EXISTS idx_vdocs_model_sess ON vector_docs(model_id, session_uid);
      CREATE TABLE IF NOT EXISTS card_vectors (
        model TEXT NOT NULL,
        topic_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        vec BLOB NOT NULL,
        PRIMARY KEY(model, topic_id)
      ) WITHOUT ROWID;
    `);
  }
  return vDb;
}

function hasSqliteTable(vDb, tableName) {
  try {
    return Boolean(vDb.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tableName));
  } catch {
    return false;
  }
}

function countIndexedDocs(vectorsDbPath, profileId) {
  if (!vectorsDbPath || !fs.existsSync(vectorsDbPath)) return 0;
  let vDb = null;
  try {
    vDb = openVectorsDb(vectorsDbPath, true);
    if (!hasSqliteTable(vDb, 'vector_docs')) return 0;
    const r = vDb.prepare('SELECT COUNT(*) AS c FROM vector_docs WHERE model_id = ?').get(profileId);
    return Number(r?.c || 0);
  } catch {
    return 0;
  } finally {
    try { vDb?.close(); } catch {}
  }
}

function countIndexedCards(vectorsDbPath, modelKey) {
  if (!vectorsDbPath || !fs.existsSync(vectorsDbPath)) return 0;
  let vDb = null;
  try {
    vDb = openVectorsDb(vectorsDbPath, true);
    if (!hasSqliteTable(vDb, 'card_vectors')) return 0;
    const r = vDb.prepare('SELECT COUNT(*) AS c FROM card_vectors WHERE model = ?').get(modelKey);
    return Number(r?.c || 0);
  } catch {
    return 0;
  } finally {
    try { vDb?.close(); } catch {}
  }
}

export function listVectorModelStats(vectorsDbPath, activeModelKey = '') {
  const empty = {
    models: [],
    activeModel: activeModelKey,
    activeChunks: 0,
    activeCards: 0,
    unusedModels: [],
    unusedCount: 0,
    unusedChunks: 0,
    unusedCards: 0,
    unusedBytes: 0,
  };
  if (!vectorsDbPath || !fs.existsSync(vectorsDbPath)) return empty;
  let vDb = null;
  try {
    vDb = openVectorsDb(vectorsDbPath, true);
    const byModel = new Map();
    const touch = (m) => {
      const key = String(m || '').trim();
      if (!key) return null;
      let entry = byModel.get(key);
      if (!entry) {
        entry = { model: key, chunks: 0, cards: 0, bytes: 0, active: key === activeModelKey };
        byModel.set(key, entry);
      }
      return entry;
    };
    if (hasSqliteTable(vDb, 'vector_docs')) {
      for (const r of vDb.prepare('SELECT model_id AS model, COUNT(*) AS chunks, COALESCE(SUM(LENGTH(vec)), 0) AS bytes FROM vector_docs GROUP BY model_id').all()) {
        const entry = touch(r.model);
        if (!entry) continue;
        entry.chunks += Number(r.chunks || 0);
        entry.bytes += Number(r.bytes || 0);
      }
    }
    if (hasSqliteTable(vDb, 'card_vectors')) {
      for (const r of vDb.prepare('SELECT model, COUNT(*) AS cards, COALESCE(SUM(LENGTH(vec)), 0) AS bytes FROM card_vectors GROUP BY model').all()) {
        const entry = touch(r.model);
        if (!entry) continue;
        entry.cards += Number(r.cards || 0);
        entry.bytes += Number(r.bytes || 0);
      }
    }
    const models = [...byModel.values()].sort((a, b) => Number(b.active) - Number(a.active) || (b.chunks + b.cards) - (a.chunks + a.cards));
    const active = models.find((m) => m.active);
    const unusedModels = models.filter((m) => !m.active);
    return {
      models,
      activeModel: activeModelKey,
      activeChunks: active?.chunks || 0,
      activeCards: active?.cards || 0,
      unusedModels,
      unusedCount: unusedModels.length,
      unusedChunks: unusedModels.reduce((s, m) => s + m.chunks, 0),
      unusedCards: unusedModels.reduce((s, m) => s + m.cards, 0),
      unusedBytes: unusedModels.reduce((s, m) => s + m.bytes, 0),
    };
  } catch {
    return empty;
  } finally {
    try { vDb?.close(); } catch {}
  }
}

export async function pruneUnusedVectorModels(opts = {}) {
  const { vectorsDbPath } = getPaths();
  const vDbPath = opts.vectorsDbPath || vectorsDbPath;
  if (__indexPromise || __installPromise) {
    return { ok: false, busy: true, error: 'Vector indexing is currently in progress.' };
  }
  const embSpec = resolveEmbeddingModelKey(opts);
  const keepSet = new Set([embSpec.modelKey]);
  if (Array.isArray(opts.keepModels)) {
    for (const m of opts.keepModels) {
      const k = String(m || '').trim();
      if (k) keepSet.add(k);
    }
  }
  const keepList = [...keepSet];
  if (!vDbPath || !fs.existsSync(vDbPath)) {
    return { ok: true, removedModels: [], removedChunks: 0, removedCards: 0, freedBytes: 0, keptModels: keepList };
  }
  const before = listVectorModelStats(vDbPath, embSpec.modelKey);
  const toRemove = before.models.filter((m) => !keepSet.has(m.model));
  if (!toRemove.length) {
    return { ok: true, removedModels: [], removedChunks: 0, removedCards: 0, freedBytes: 0, keptModels: keepList };
  }
  let vDb = null;
  try {
    vDb = openVectorsDb(vDbPath, false);
    const placeholders = keepList.map(() => '?').join(',');
    let removedChunks = 0;
    let removedCards = 0;
    if (hasSqliteTable(vDb, 'vector_docs')) {
      const r = vDb.prepare(`DELETE FROM vector_docs WHERE model_id NOT IN (${placeholders})`).run(...keepList);
      removedChunks = Number(r?.changes || 0);
    }
    if (hasSqliteTable(vDb, 'card_vectors')) {
      const r = vDb.prepare(`DELETE FROM card_vectors WHERE model NOT IN (${placeholders})`).run(...keepList);
      removedCards = Number(r?.changes || 0);
    }
    try {
      vDb.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
    } catch {}
    invalidateVectorCache();
    return {
      ok: true,
      removedModels: toRemove.map((m) => m.model),
      removedChunks,
      removedCards,
      freedBytes: toRemove.reduce((s, m) => s + m.bytes, 0),
      keptModels: keepList,
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  } finally {
    try { vDb?.close(); } catch {}
  }
}

function float32ToInt16Buf(arr) {
  const n = arr.length;
  const i16 = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const clamped = Math.max(-1, Math.min(1, arr[i]));
    i16[i] = Math.round(clamped * 32767);
  }
  return Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength);
}

function bufferToInt16Array(buf, dim) {
  if (!buf || buf.byteLength < dim * 2) return null;
  return new Int16Array(buf.buffer, buf.byteOffset, dim);
}

function invalidateVectorCache() {
  __vectorCache = { dbPath: '', modelId: '', mtimeMs: 0, rows: [] };
}

export async function loadTransformersModule(runtimeDir) {
  if (__transformersMod && __transformersDir === runtimeDir) return __transformersMod;
  const pkgPath = getTransformersPkgPath(runtimeDir);
  if (!fs.existsSync(pkgPath)) throw new Error('Local ONNX vector runtime is not installed.');
  let entryPath = path.join(runtimeDir, 'node_modules', '@huggingface', 'transformers', 'dist', 'transformers.node.mjs');
  if (!fs.existsSync(entryPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const exp = pkg.exports?.['.'];
    const rel = (typeof exp === 'string' ? exp : (exp?.node?.import || exp?.import || exp?.default)) || pkg.main || 'dist/transformers.node.mjs';
    entryPath = path.join(runtimeDir, 'node_modules', '@huggingface', 'transformers', rel);
  }
  __transformersMod = await import(pathToFileURL(entryPath).href);
  __transformersDir = runtimeDir;
  return __transformersMod;
}

export async function disposeLoadedPipeline() {
  if (__idleDisposeTimer) {
    clearTimeout(__idleDisposeTimer);
    __idleDisposeTimer = null;
  }
  const p = __loadedPipeline;
  __loadedPipeline = null;
  __loadedProfileId = null;
  __loadedRuntimeDir = null;
  if (p && typeof p.dispose === 'function') {
    try { await p.dispose(); } catch {}
  }
}

function bumpIdleDisposeTimer() {
  if (__idleDisposeTimer) clearTimeout(__idleDisposeTimer);
  __idleDisposeTimer = setTimeout(() => { void disposeLoadedPipeline(); }, IDLE_DISPOSE_MS);
  __idleDisposeTimer.unref?.();
}

export async function createOnnxFeatureExtractor(tf, prof, loadOpts = {}) {
  if (prof.textOnlyModel && tf.AutoConfig && tf.AutoTokenizer && tf.AutoModel) {
    const commonOpts = {};
    if (loadOpts.local_files_only) commonOpts.local_files_only = true;
    if (loadOpts.progress_callback) commonOpts.progress_callback = loadOpts.progress_callback;
    const config = await tf.AutoConfig.from_pretrained(prof.repo, commonOpts);
    config.vision_config = null;
    config.audio_config = null;
    const tokenizer = await tf.AutoTokenizer.from_pretrained(prof.repo, commonOpts);
    const model = await tf.AutoModel.from_pretrained(prof.repo, {
      ...commonOpts,
      config,
      dtype: prof.dtype,
      ...(loadOpts.session_options ? { session_options: loadOpts.session_options } : {}),
    });
    const fn = async (textOrList) => {
      const list = Array.isArray(textOrList) ? textOrList.map((s) => String(s || '')) : [String(textOrList || '')];
      const inputs = await tokenizer(list, { padding: true, truncation: true });
      const out = await model(inputs);
      const emb = out?.sentence_embedding || out?.pooler_output || out?.last_hidden_state;
      const rawData = emb?.data || new Float32Array(0);
      const n = list.length;
      const dim = n > 0 ? Math.floor(rawData.length / n) : (prof.dim || 768);
      if (n <= 1) {
        return { data: l2NormalizeFloat32(rawData), dims: [1, dim] };
      }
      const flat = new Float32Array(n * dim);
      for (let k = 0; k < n; k++) {
        flat.set(l2NormalizeFloat32(rawData.subarray(k * dim, (k + 1) * dim)), k * dim);
      }
      return { data: flat, dims: [n, dim] };
    };
    fn.dispose = async () => {
      try { await model.dispose?.(); } catch {}
    };
    return fn;
  }
  const pipe = await tf.pipeline('feature-extraction', prof.repo, {
    dtype: prof.dtype,
    ...(loadOpts.local_files_only ? { local_files_only: true } : {}),
    ...(loadOpts.progress_callback ? { progress_callback: loadOpts.progress_callback } : {}),
    ...(loadOpts.session_options ? { session_options: loadOpts.session_options } : {}),
  });
  const pooling = prof.pooling || 'mean';
  const fn = async (textOrList, callOpts = {}) => pipe(
    Array.isArray(textOrList) ? textOrList.map((s) => String(s || '')) : String(textOrList || ''),
    {
      pooling: callOpts.pooling || pooling,
      normalize: callOpts.normalize !== false,
      truncation: callOpts.truncation !== false,
      ...(callOpts.padding !== undefined ? { padding: callOpts.padding } : {}),
    },
  );
  fn.dispose = async () => {
    try { await pipe.dispose?.(); } catch {}
  };
  return fn;
}

async function ensurePipelineLoaded(runtimeDir, profileId) {
  const pid = normalizeVectorProfile(profileId);
  if (__loadedPipeline && __loadedProfileId === pid && __loadedRuntimeDir === runtimeDir) {
    bumpIdleDisposeTimer();
    return __loadedPipeline;
  }
  await disposeLoadedPipeline();
  const tf = await loadTransformersModule(runtimeDir);
  const prof = VECTOR_PROFILES[pid];
  const modelsDir = path.join(runtimeDir, 'models');
  fs.mkdirSync(modelsDir, { recursive: true });
  if (tf.env) {
    tf.env.cacheDir = modelsDir;
    tf.env.allowLocalModels = true;
    tf.env.allowRemoteModels = true;
  }
  const pipe = await createOnnxFeatureExtractor(tf, prof, {
    progress_callback: (ev) => {
      if (!ev) return;
      if (ev.file) runtimeState.downloadFile = String(ev.file);
      if (typeof ev.progress === 'number' && Number.isFinite(ev.progress)) {
        runtimeState.downloadPct = Math.max(0, Math.min(100, Math.round(ev.progress)));
      }
    },
  });
  __loadedPipeline = pipe;
  __loadedProfileId = pid;
  __loadedRuntimeDir = runtimeDir;
  bumpIdleDisposeTimer();
  return pipe;
}

export function resolveNpmInvocation(npmArgs, opts = {}) {
  const platform = opts.platform || process.platform;
  const execPath = opts.execPath || process.execPath;
  const env = opts.env || process.env;
  const exists = opts.existsSync || fs.existsSync;
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const execDir = execPath ? pathMod.dirname(execPath) : '';
  const pathSep = platform === 'win32' ? ';' : ':';
  const rawPath = String(env.PATH || env.Path || '');
  const pathDirs = rawPath.split(pathSep).map((s) => s.trim()).filter(Boolean);

  const candidateDirs = [];
  const pushDir = (d) => {
    const clean = String(d || '').trim().replace(/^"+|"+$/g, '');
    if (clean && !candidateDirs.includes(clean)) candidateDirs.push(clean);
  };
  pushDir(execDir);
  if (platform === 'win32') {
    pushDir(env.NVM_SYMLINK);
    if (env.ProgramFiles) pushDir(pathMod.join(env.ProgramFiles, 'nodejs'));
    if (env['ProgramFiles(x86)']) pushDir(pathMod.join(env['ProgramFiles(x86)'], 'nodejs'));
    if (env.LOCALAPPDATA) {
      pushDir(pathMod.join(env.LOCALAPPDATA, 'Programs', 'nodejs'));
      pushDir(pathMod.join(env.LOCALAPPDATA, 'Volta', 'bin'));
    }
    if (env.APPDATA) pushDir(pathMod.join(env.APPDATA, 'npm'));
    if (env.USERPROFILE) pushDir(pathMod.join(env.USERPROFILE, 'scoop', 'shims'));
  } else {
    pushDir('/opt/homebrew/bin');
    pushDir('/usr/local/bin');
    pushDir('/usr/bin');
  }
  for (const d of pathDirs) pushDir(d);

  const buildEnv = (extraDir) => {
    const merged = [extraDir, execDir, ...pathDirs].filter(Boolean);
    const dedup = [...new Set(merged)].join(pathSep);
    const out = { ...env };
    if (platform === 'win32') {
      for (const k of Object.keys(out)) {
        if (k.toLowerCase() === 'path' && k !== 'PATH') delete out[k];
      }
    }
    out.PATH = dedup;
    return out;
  };

  const execIsNode = /^node(?:\.exe)?$/i.test(pathMod.basename(execPath || ''));

  // 1. Prefer direct Node + npm-cli.js (zero cmd.exe, zero PATH dependency, UTF-8 stderr)
  for (const dir of candidateDirs) {
    const cliCandidates = platform === 'win32'
      ? [pathMod.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js')]
      : [
          pathMod.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
          pathMod.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
        ];
    for (const cliPath of cliCandidates) {
      if (exists(cliPath)) {
        const siblingNode = pathMod.join(dir, platform === 'win32' ? 'node.exe' : 'node');
        const nodeBin = execIsNode ? execPath : (exists(siblingNode) ? siblingNode : execPath);
        return {
          command: nodeBin,
          args: [cliPath, ...npmArgs],
          shell: false,
          env: buildEnv(dir),
          strategy: 'node-npm-cli',
        };
      }
    }
  }

  // 2. Fallback: explicit full path to npm.cmd / npm
  const binName = platform === 'win32' ? 'npm.cmd' : 'npm';
  for (const dir of candidateDirs) {
    const binPath = pathMod.join(dir, binName);
    if (exists(binPath)) {
      if (platform === 'win32') {
        const comspec = env.ComSpec || env.COMSPEC || 'cmd.exe';
        const quoteWin = (s) => `"${String(s).replace(/"/g, '""')}"`;
        const cmdLine = `"chcp 65001>nul & ${[binPath, ...npmArgs].map(quoteWin).join(' ')}"`;
        return {
          command: comspec,
          args: ['/d', '/s', '/c', cmdLine],
          shell: false,
          windowsVerbatimArguments: true,
          env: buildEnv(dir),
          strategy: 'win-cmd-path',
        };
      }
      return {
        command: binPath,
        args: [...npmArgs],
        shell: false,
        env: buildEnv(dir),
        strategy: 'posix-bin-path',
      };
    }
  }

  // 3. Last resort: bare command (still with execDir prepended to PATH)
  return {
    command: binName,
    args: [...npmArgs],
    shell: platform === 'win32',
    env: buildEnv(''),
    strategy: 'bare-fallback',
  };
}

function formatNpmStderr(raw, strategy) {
  const cleaned = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return strategy === 'bare-fallback' ? 'npm not found alongside Node.js' : 'unknown error';
  if (cleaned.includes('\uFFFD') && /npm\.cmd/i.test(cleaned)) {
    return 'npm.cmd not found in PATH (install Node.js with npm or restart IDE)';
  }
  return cleaned.replace(/\uFFFD+/g, '?').slice(0, 260);
}

function installRuntimePackage(runtimeDir) {
  fs.mkdirSync(runtimeDir, { recursive: true });
  const pkgJsonPath = path.join(runtimeDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    fs.writeFileSync(pkgJsonPath, JSON.stringify({ name: 'crossmem-vector-runtime', private: true }, null, 2), 'utf8');
  }
  const inv = resolveNpmInvocation(['install', '--no-audit', '--no-fund', '--omit=dev', '@huggingface/transformers@^4.3.2']);
  return new Promise((resolve, reject) => {
    const child = spawn(inv.command, inv.args, {
      cwd: runtimeDir,
      env: inv.env,
      windowsHide: true,
      shell: inv.shell,
      ...(inv.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (d) => { stderr = (stderr + String(d)).slice(-1200); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && isVectorRuntimeInstalled(runtimeDir)) resolve(true);
      else reject(new Error(`ONNX runtime install failed (code ${code}): ${formatNpmStderr(stderr, inv.strategy)}`));
    });
  });
}

export function getVectorStatus(opts = {}) {
  const { vectorsDbPath } = getPaths();
  const vDbPath = opts.vectorsDbPath || vectorsDbPath;
  const { runtimeDir, sharedWithAgy } = resolveVectorRuntimeDir(opts.runtimeDir || '');
  const embSpec = resolveEmbeddingModelKey(opts);
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const rtInstalled = isVectorRuntimeInstalled(runtimeDir);
  const modelCached = embSpec.provider === 'onnx'
    ? (rtInstalled && isModelCachedLocally(runtimeDir, pid))
    : (embSpec.provider === 'gemini' ? Boolean(pickActiveGeminiKeyForEmbed(opts)) : true);
  const modelStats = listVectorModelStats(vDbPath, embSpec.modelKey);
  const indexedDocs = modelStats.activeChunks;
  const indexedCards = modelStats.activeCards;
  const busy = Boolean(__installPromise || __indexPromise);
  let phase = runtimeState.phase;
  if (!busy) {
    if (phase === 'error' && runtimeState.lastError) {
      // keep error visible until next action
    } else if (modelCached && (indexedDocs > 0 || indexedCards > 0)) {
      phase = 'ready';
    } else if (modelCached) {
      phase = 'cached';
    } else {
      phase = 'idle';
    }
  }
  return {
    ok: true,
    phase,
    busy,
    externalLock: getOnnxIndexLockStatus(),
    embeddingProvider: embSpec.provider,
    activeModelKey: embSpec.modelKey,
    ollamaEmbedModel: String(opts.ollamaEmbedModel || 'bge-m3'),
    geminiEmbedModel: String(opts.geminiEmbedModel || DEFAULT_GEMINI_EMBED_MODEL),
    geminiKeyReady: Boolean(pickActiveGeminiKeyForEmbed(opts)),
    modelProfile: pid,
    runtimeInstalled: rtInstalled,
    modelCached,
    sharedWithAgy,
    indexedDocs: busy ? Math.max(indexedDocs, runtimeState.indexedDocs) : indexedDocs,
    indexedCards,
    totalDocs: runtimeState.totalDocs,
    downloadPct: runtimeState.downloadPct,
    downloadFile: runtimeState.downloadFile,
    indexPct: runtimeState.indexPct,
    lastError: runtimeState.lastError,
    lastSyncAt: runtimeState.lastSyncAt,
    storedModels: modelStats.models,
    unusedModels: modelStats.unusedModels,
    unusedModelsCount: modelStats.unusedCount,
    unusedChunks: modelStats.unusedChunks,
    unusedCards: modelStats.unusedCards,
    unusedBytes: modelStats.unusedBytes,
    profiles: Object.values(VECTOR_PROFILES).map((p) => ({
      id: p.id,
      label: p.label,
      approxMB: p.approxMB,
      cached: rtInstalled && isModelCachedLocally(runtimeDir, p.id),
      indexedDocs: countIndexedDocs(vDbPath, p.id),
      indexedCards: countIndexedCards(vDbPath, p.id),
    })),
  };
}

export async function syncVectorIndex(crossmemDb, opts = {}) {
  if (__indexPromise) return __indexPromise;
  const { vectorsDbPath } = getPaths();
  const vDbPath = opts.vectorsDbPath || vectorsDbPath;
  const { runtimeDir } = resolveVectorRuntimeDir(opts.runtimeDir || '');
  const embSpec = resolveEmbeddingModelKey(opts);
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const prof = VECTOR_PROFILES[pid];
  const modelId = embSpec.modelKey;
  const maxSessions = Math.max(20, Math.min(2500, Number(opts.maxSessions || 900)));

  runtimeState.activeProfile = pid;
  runtimeState.abortRequested = false;
  runtimeState.lastError = null;
  runtimeState.phase = 'indexing';

  __indexPromise = (async () => {
    const t0 = Date.now();
    let vDb = null;
    let onnxLock = null;
    try {
      onnxLock = await acquireOnnxIndexLock('crossmem', {
        modelProfile: modelId,
        lockWaitMs: opts.lockWaitMs ?? 90_000,
        checkAbort: () => runtimeState.abortRequested,
      });
      if (!onnxLock.acquired) {
        runtimeState.phase = countIndexedDocs(vDbPath, modelId) > 0 ? 'ready' : 'idle';
        return {
          ok: false,
          deferred: Boolean(onnxLock.deferred),
          aborted: Boolean(onnxLock.aborted),
          lockedByPid: onnxLock.lockedByPid || 0,
          reason: onnxLock.aborted ? 'aborted' : 'onnx_busy_in_other_ide',
          elapsedMs: Date.now() - t0,
        };
      }
      const extractor = embSpec.provider === 'onnx' ? await ensurePipelineLoaded(runtimeDir, pid) : null;
      vDb = openVectorsDb(vDbPath, false);

      // Select newest meaningful sessions across AntiGravity, Codex, and Claude
      const sessions = crossmemDb.prepare(`
        SELECT session_uid, source, project_key, title, last_activity_at, is_subagent
        FROM sessions
        WHERE turn_count > 0
        ORDER BY last_activity_at DESC
        LIMIT ?
      `).all(maxSessions);

      const existingMap = new Map();
      for (const r of vDb.prepare('SELECT doc_id, content_hash, project_key, is_subagent FROM vector_docs WHERE model_id = ?').all(modelId)) {
        existingMap.set(r.doc_id, r);
      }
      const moveDoc = vDb.prepare('UPDATE vector_docs SET project_key=?, is_subagent=? WHERE doc_id=? AND model_id=?');

      const msgStmt = crossmemDb.prepare(`
        SELECT turn_index, role, text FROM messages
        WHERE session_uid = ?
        ORDER BY turn_index ASC
        LIMIT 24
      `);

      const toEmbed = [];
      const scannedSessions = new Set();
      const validDocIds = new Set();
      const maxChunks = Number.isSafeInteger(opts.maxChunks) && opts.maxChunks > 0 ? opts.maxChunks : Infinity;
      const cappedRun = Number.isSafeInteger(opts.maxChunks) && opts.maxChunks > 0;
      for (const s of sessions) {
        if (opts.allowedSources instanceof Set && !opts.allowedSources.has(s.source)) continue;
        if (toEmbed.length >= maxChunks) break;
        const msgs = msgStmt.all(s.session_uid);
        if (!msgs.length) continue;
        scannedSessions.add(s.session_uid);
        // Pack up to 3 semantic chunks per session (opening + middle + latest) so every chat is searchable by meaning!
        const chunks = [];
        const takeChunk = (slice, idx) => {
          const text = slice.map((m) => String(m.text || '').trim()).filter(Boolean).join('\n').replace(/\s+/g, ' ').trim();
          if (text.length < 24 || isLowSignalVectorChunk(text, s.title)) return;
          const body = text.slice(0, 2400);
          const docId = `${s.session_uid}#c${idx}`;
          const hash = crypto.createHash('sha1').update(`${s.title}|${body}`).digest('hex').slice(0, 16);
          chunks.push({
            docId,
            sessionUid: s.session_uid,
            source: s.source,
            projectKey: s.project_key || '',
            turnIndex: Number(slice[0]?.turn_index || 0),
            role: slice[0]?.role || 'user',
            title: String(s.title || '').slice(0, 140),
            updatedAt: s.last_activity_at || '',
            isSubagent: Number(s.is_subagent || 0),
            snippet: body.slice(0, 260),
            body,
            hash,
          });
        };
        takeChunk(msgs.slice(0, 4), 0);
        if (msgs.length > 6) takeChunk(msgs.slice(Math.floor(msgs.length / 2) - 1, Math.floor(msgs.length / 2) + 3), 1);
        if (msgs.length > 4) takeChunk(msgs.slice(-4), 2);
        for (const ch of chunks) {
          validDocIds.add(ch.docId);
          if (toEmbed.length >= maxChunks) break;
          const prev = existingMap.get(ch.docId);
          if (prev?.content_hash !== ch.hash) toEmbed.push(ch);
          else if (prev.project_key !== ch.projectKey || prev.is_subagent !== ch.isSubagent) {
            moveDoc.run(ch.projectKey, ch.isSubagent, ch.docId, modelId);
          }
        }
      }
      if (!cappedRun && scannedSessions.size) {
        const delDoc = vDb.prepare('DELETE FROM vector_docs WHERE doc_id = ? AND model_id = ?');
        for (const [docId] of existingMap) {
          const sessUid = docId.split('#c')[0];
          if (scannedSessions.has(sessUid) && !validDocIds.has(docId)) {
            delDoc.run(docId, modelId);
            existingMap.delete(docId);
          }
        }
      }

      const alreadyCount = existingMap.size;
      runtimeState.totalDocs = alreadyCount + toEmbed.length;
      runtimeState.indexedDocs = alreadyCount;
      runtimeState.indexPct = runtimeState.totalDocs > 0 ? Math.round((alreadyCount / runtimeState.totalDocs) * 100) : 100;

      const upsert = vDb.prepare(`
        INSERT INTO vector_docs(doc_id, model_id, session_uid, source, project_key, turn_index, role, title, updated_at, is_subagent, snippet, content_hash, dim, vec)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(doc_id, model_id) DO UPDATE SET
          project_key=excluded.project_key, turn_index=excluded.turn_index, role=excluded.role,
          title=excluded.title, updated_at=excluded.updated_at, is_subagent=excluded.is_subagent,
          snippet=excluded.snippet, content_hash=excluded.content_hash, dim=excluded.dim, vec=excluded.vec
      `);

      let added = 0;
      if (embSpec.provider === 'onnx') {
        for (let i = 0; i < toEmbed.length; i++) {
          if (runtimeState.abortRequested) break;
          const doc = toEmbed[i];
          const out = await extractor(prof.formatDoc(doc.title, doc.body), { pooling: prof.pooling || 'mean', normalize: true, truncation: true });
          const vecBuf = float32ToInt16Buf(out.data);
          upsert.run(
            doc.docId, modelId, doc.sessionUid, doc.source, doc.projectKey, doc.turnIndex,
            doc.role, doc.title, doc.updatedAt, doc.isSubagent, doc.snippet, doc.hash,
            out.data.length, vecBuf
          );
          added++;
          runtimeState.indexedDocs = alreadyCount + added;
          runtimeState.indexPct = runtimeState.totalDocs > 0 ? Math.min(100, Math.round((runtimeState.indexedDocs / runtimeState.totalDocs) * 100)) : 100;
          if (i % 4 === 3) await new Promise((r) => setTimeout(r, Number(opts.yieldMs ?? 15)));
        }
      } else {
        const batchSize = embSpec.provider === 'gemini' ? 16 : 8;
        for (let i = 0; i < toEmbed.length; i += batchSize) {
          if (runtimeState.abortRequested) break;
          const slice = toEmbed.slice(i, i + batchSize);
          const inputs = slice.map((d) => embSpec.formatDoc(d.title, d.body));
          const vecs = embSpec.provider === 'ollama'
            ? await embedTextsWithOllama(inputs, opts)
            : await embedTextsWithGeminiApi(inputs, { ...opts, taskType: 'RETRIEVAL_DOCUMENT' });
          for (let j = 0; j < slice.length; j++) {
            const doc = slice[j];
            const vFloat = vecs[j];
            if (!vFloat || !vFloat.length) continue;
            upsert.run(
              doc.docId, modelId, doc.sessionUid, doc.source, doc.projectKey, doc.turnIndex,
              doc.role, doc.title, doc.updatedAt, doc.isSubagent, doc.snippet, doc.hash,
              vFloat.length, float32ToInt16Buf(vFloat)
            );
            added++;
          }
          runtimeState.indexedDocs = alreadyCount + added;
          runtimeState.indexPct = runtimeState.totalDocs > 0 ? Math.min(100, Math.round((runtimeState.indexedDocs / runtimeState.totalDocs) * 100)) : 100;
          if (i + batchSize < toEmbed.length) await new Promise((r) => setTimeout(r, Number(opts.yieldMs ?? 20)));
        }
      }

      // Sync Chronicle card vectors for the active model so semantic search & local Radar cover cards too.
      let addedCards = 0;
      let indexedCards = 0;
      if (opts.syncCards !== false && !cappedRun && !runtimeState.abortRequested) {
        try {
          const cardRows = crossmemDb.prepare(`
            SELECT topic_id, title, module_tag, layer2_summary, layer3_json
            FROM chronicle_topics
            ORDER BY pinned DESC, updated_at DESC
          `).all();
          const existingCards = new Map(
            vDb.prepare('SELECT topic_id, fingerprint FROM card_vectors WHERE model = ?')
              .all(modelId)
              .map((r) => [r.topic_id, r.fingerprint])
          );
          const cardsToEmbed = [];
          for (const row of cardRows) {
            const fp = cardFingerprint(row);
            if (existingCards.get(row.topic_id) !== fp) cardsToEmbed.push({ row, fp });
            existingCards.delete(row.topic_id);
          }
          if (existingCards.size) {
            vDb.prepare('DELETE FROM card_vectors WHERE model = ? AND topic_id IN (SELECT value FROM json_each(?))')
              .run(modelId, JSON.stringify([...existingCards.keys()]));
          }
          const upsertCard = vDb.prepare('INSERT OR REPLACE INTO card_vectors(model, topic_id, fingerprint, vec) VALUES (?, ?, ?, ?)');
          if (embSpec.provider === 'onnx') {
            for (let i = 0; i < cardsToEmbed.length; i++) {
              if (runtimeState.abortRequested) break;
              const { row, fp } = cardsToEmbed[i];
              const out = await extractor(embSpec.formatDoc(row.title, describeCardTopic(row)), { pooling: prof.pooling || 'mean', normalize: true, truncation: true });
              const unit = l2NormalizeFloat32(out.data);
              upsertCard.run(modelId, row.topic_id, fp, Buffer.from(unit.buffer));
              addedCards++;
              if (i % 6 === 5) await new Promise((r) => setTimeout(r, Number(opts.yieldMs ?? 10)));
            }
          } else {
            const cBatch = embSpec.provider === 'gemini' ? 16 : 8;
            for (let i = 0; i < cardsToEmbed.length; i += cBatch) {
              if (runtimeState.abortRequested) break;
              const slice = cardsToEmbed.slice(i, i + cBatch);
              const inputs = slice.map(({ row }) => embSpec.formatDoc(row.title, describeCardTopic(row)));
              const vecs = embSpec.provider === 'ollama'
                ? await embedTextsWithOllama(inputs, opts)
                : await embedTextsWithGeminiApi(inputs, { ...opts, taskType: 'RETRIEVAL_DOCUMENT' });
              for (let j = 0; j < slice.length; j++) {
                const vFloat = vecs[j];
                if (!vFloat || !vFloat.length) continue;
                const unit = l2NormalizeFloat32(vFloat);
                upsertCard.run(modelId, slice[j].row.topic_id, slice[j].fp, Buffer.from(unit.buffer));
                addedCards++;
              }
              if (i + cBatch < cardsToEmbed.length) await new Promise((r) => setTimeout(r, Number(opts.yieldMs ?? 15)));
            }
          }
          indexedCards = Number(vDb.prepare('SELECT COUNT(*) AS c FROM card_vectors WHERE model = ?').get(modelId)?.c || 0);
        } catch {}
      } else {
        indexedCards = countIndexedCards(vDbPath, modelId);
      }

      invalidateVectorCache();
      runtimeState.lastSyncAt = Date.now();
      runtimeState.phase = (runtimeState.indexedDocs > 0 || indexedCards > 0) ? 'ready' : 'idle';
      return { ok: true, embeddingProvider: embSpec.provider, modelProfile: pid, modelId, added, addedCards, indexedDocs: runtimeState.indexedDocs, indexedCards, elapsedMs: Date.now() - t0 };
    } catch (err) {
      runtimeState.lastError = String(err?.message || err);
      runtimeState.phase = 'error';
      return { ok: false, error: runtimeState.lastError };
    } finally {
      try { vDb?.close(); } catch {}
      try { releaseOnnxIndexLock(onnxLock); } catch {}
      __indexPromise = null;
    }
  })();

  return __indexPromise;
}

export function startVectorInstallAndIndex(crossmemDb, opts = {}) {
  const embSpec = resolveEmbeddingModelKey(opts);
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const { runtimeDir } = resolveVectorRuntimeDir(opts.runtimeDir || '');
  runtimeState.lastError = null;
  runtimeState.activeProfile = pid;
  if (__installPromise) return __installPromise;

  __installPromise = (async () => {
    try {
      runtimeState.abortRequested = false;
      if (embSpec.provider === 'onnx') {
        if (!isVectorRuntimeInstalled(runtimeDir)) {
          runtimeState.phase = 'installing_runtime';
          runtimeState.downloadPct = 0;
          runtimeState.downloadFile = '@huggingface/transformers';
          await installRuntimePackage(runtimeDir);
        }
        runtimeState.phase = 'downloading_model';
        runtimeState.downloadPct = isModelCachedLocally(runtimeDir, pid) ? 100 : 0;
        await ensurePipelineLoaded(runtimeDir, pid);
        runtimeState.downloadPct = 100;
      }
      const res = await syncVectorIndex(crossmemDb, { ...opts, modelProfile: pid, runtimeDir });
      return { ok: Boolean(res?.ok), embeddingProvider: embSpec.provider, modelProfile: pid, modelId: embSpec.modelKey, indexedDocs: res?.indexedDocs || 0, error: res?.error || '' };
    } catch (err) {
      runtimeState.lastError = String(err?.message || err);
      runtimeState.phase = 'error';
      return { ok: false, error: runtimeState.lastError };
    } finally {
      __installPromise = null;
    }
  })();
  return __installPromise;
}

function loadVectorCache(vectorsDbPath, modelId) {
  if (!vectorsDbPath || !fs.existsSync(vectorsDbPath)) return [];
  let mtimeMs = 0;
  try { mtimeMs = fs.statSync(vectorsDbPath).mtimeMs; } catch { return []; }
  if (__vectorCache.dbPath === vectorsDbPath && __vectorCache.modelId === modelId && __vectorCache.mtimeMs === mtimeMs && __vectorCache.rows.length > 0) {
    return __vectorCache.rows;
  }
  let vDb = null;
  try {
    vDb = openVectorsDb(vectorsDbPath, true);
    const raw = vDb.prepare('SELECT doc_id, session_uid, source, project_key, turn_index, role, title, updated_at, is_subagent, snippet, dim, vec FROM vector_docs WHERE model_id = ?').all(modelId);
    const rows = [];
    for (const r of raw) {
      const dim = Number(r.dim || 0);
      const vec = bufferToInt16Array(r.vec, dim);
      if (!vec) continue;
      rows.push({
        docId: r.doc_id,
        sessionUid: r.session_uid,
        source: r.source,
        projectKey: r.project_key || '',
        turnIndex: Number(r.turn_index || 0),
        role: r.role || 'assistant',
        title: r.title || '',
        updatedAt: r.updated_at || '',
        isSubagent: Number(r.is_subagent || 0),
        snippet: r.snippet || '',
        dim,
        vec,
      });
    }
    __vectorCache = { dbPath: vectorsDbPath, modelId, mtimeMs, rows };
    return rows;
  } catch {
    return [];
  } finally {
    try { vDb?.close(); } catch {}
  }
}

async function tryEmbedQueryViaDaemon(query, embSpec, opts = {}) {
  if (opts.directLocal === true) return null;
  if (embSpec?.provider !== 'onnx') return null;
  if (!opts.allowDaemonInTest && (process.env.CROSSMEM_INTERNAL_CALL === '1' || process.env.CROSSMEM_NO_DAEMON === '1')) {
    return null;
  }
  try {
    const { locksDir } = getPaths();
    const lockFile = path.join(locksDir, 'core-daemon.json');
    if (!fs.existsSync(lockFile)) return null;
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    if (!lock?.cardVectors || !lock?.token || !Number.isInteger(lock?.port) || lock.port <= 0) return null;
    if (Number.isInteger(lock.pid) && lock.pid > 0 && !isPidAliveSafe(lock.pid)) return null;
    const execBudgetMs = Math.max(500, Math.min(10_000, Number(opts.brokerTimeoutMs || 2500)));
    const httpWaitMs = opts.brokerTimeoutMs
      ? Math.max(500, Number(opts.brokerTimeoutMs))
      : Math.max(execBudgetMs * 4, 15_000);
    const timeoutSignal = AbortSignal.timeout(httpWaitMs);
    const reqSignal = opts.signal ? AbortSignal.any([opts.signal, timeoutSignal]) : timeoutSignal;
    const fetchFn = opts.fetchImpl || globalThis.fetch;
    const res = await fetchFn(`http://127.0.0.1:${lock.port}/api/daemon/card-query`, {
      method: 'POST',
      redirect: 'error',
      signal: reqSignal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${lock.token}`,
      },
      body: JSON.stringify({
        purpose: 'search',
        host: String(opts.host || opts.hostSource || 'mcp'),
        text: query,
        model: embSpec.modelKey,
        provider: 'onnx',
        budgetMs: execBudgetMs,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.model !== embSpec.modelKey || !Array.isArray(data?.vector) || !data.vector.length) return null;
    return l2NormalizeFloat32(data.vector);
  } catch {
    return null;
  }
}

export async function embedQueryVector(query, opts = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, vector: null, embSpec: resolveEmbeddingModelKey(opts) };
  const { runtimeDir } = resolveVectorRuntimeDir(opts.runtimeDir || '');
  const embSpec = resolveEmbeddingModelKey(opts);
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  try {
    let qFloat = null;
    let viaDaemon = false;
    if (embSpec.provider === 'onnx') {
      const daemonVec = await tryEmbedQueryViaDaemon(q, embSpec, opts);
      if (daemonVec && daemonVec.length) {
        qFloat = daemonVec;
        viaDaemon = true;
      } else {
        if (!isVectorRuntimeInstalled(runtimeDir) || !isModelCachedLocally(runtimeDir, pid)) {
          return { ok: false, vector: null, embSpec };
        }
        const extractor = await ensurePipelineLoaded(runtimeDir, pid);
        const prof = VECTOR_PROFILES[pid];
        const out = await extractor(embSpec.formatQuery(q), { pooling: prof.pooling || 'mean', normalize: true, truncation: true });
        qFloat = l2NormalizeFloat32(out.data);
      }
    } else if (embSpec.provider === 'ollama') {
      const vecs = await embedTextsWithOllama([embSpec.formatQuery(q)], opts);
      qFloat = vecs[0] || null;
    } else if (embSpec.provider === 'gemini') {
      const vecs = await embedTextsWithGeminiApi([embSpec.formatQuery(q)], { ...opts, taskType: 'RETRIEVAL_QUERY' });
      qFloat = vecs[0] || null;
    }
    if (!qFloat || !qFloat.length) return { ok: false, vector: null, embSpec };
    return { ok: true, vector: qFloat, embSpec, ...(viaDaemon ? { viaDaemon: true } : {}) };
  } catch (err) {
    return { ok: false, vector: null, embSpec, error: String(err?.message || err) };
  }
}

export async function searchVectorsLocal(opts = {}) {
  const t0 = Date.now();
  // null means unrestricted. An explicit empty set means nothing is allowed.
  const allowedSources = opts.allowedSources instanceof Set ? opts.allowedSources : null;
  const allowedProjectKeys = opts.allowedProjectKeys instanceof Set ? opts.allowedProjectKeys : null;
  if (allowedSources?.size === 0 || allowedProjectKeys?.size === 0) {
    return { ok: true, available: false, results: [], elapsedMs: Date.now() - t0 };
  }
  const query = String(opts.query || '').trim();
  const { vectorsDbPath } = getPaths();
  const vDbPath = opts.vectorsDbPath || vectorsDbPath;
  const { runtimeDir } = resolveVectorRuntimeDir(opts.runtimeDir || '');
  const embSpec = resolveEmbeddingModelKey(opts);
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const limit = Math.max(1, Math.min(30, Number(opts.limit || 12)));

  if ((!query && !opts.queryVector) || !fs.existsSync(vDbPath)) {
    return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };
  }
  if (!opts.queryVector && embSpec.provider === 'onnx' && (!isVectorRuntimeInstalled(runtimeDir) || !isModelCachedLocally(runtimeDir, pid))) {
    return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };
  }
  const rows = loadVectorCache(vDbPath, embSpec.modelKey);
  if (!rows.length) return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };

  try {
    let qFloat = opts.queryVector || null;
    if (!qFloat) {
      const embedded = await embedQueryVector(query, { ...opts, runtimeDir });
      if (!embedded.ok || !embedded.vector) {
        return { ok: false, available: false, error: embedded.error, results: [], elapsedMs: Date.now() - t0 };
      }
      qFloat = embedded.vector;
    }
    const dim = qFloat.length;
    const isolatedKeys = opts.isolatedKeys instanceof Set ? opts.isolatedKeys : null;
    const sessionUidFilter = String(opts.sessionUid || '').trim();
    const roleFilter = opts.role && opts.role !== 'all' ? String(opts.role).trim() : '';
    const includeSubagents = Boolean(opts.includeSubagents);
    const invScale = 1 / 32767;

    const scored = [];
    let evalCount = 0;
    let evalSum = 0;
    let evalSumSq = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.dim !== dim) continue;
      if (sessionUidFilter && r.sessionUid !== sessionUidFilter) continue;
      if (allowedSources && !allowedSources.has(r.source)) continue;
      if (allowedProjectKeys && !allowedProjectKeys.has(r.projectKey)) continue;
      if (isolatedKeys?.has(r.projectKey) && opts.activeProjectKey !== r.projectKey) continue;
      if (roleFilter && r.role !== roleFilter) continue;
      if (!includeSubagents && r.isSubagent) continue;
      if (isLowSignalVectorChunk(r.snippet, r.title)) continue;
      let dot = 0;
      const v = r.vec;
      for (let k = 0; k < dim; k++) dot += qFloat[k] * v[k];
      const cosine = dot * invScale;
      evalCount++;
      evalSum += cosine;
      evalSumSq += cosine * cosine;
      if (cosine >= embSpec.minCosine) scored.push({ cosine, row: r });
    }
    scored.sort((a, b) => b.cosine - a.cosine);
    const topCos = scored[0]?.cosine || 0;
    let adaptiveFloor = embSpec.minCosine;
    if (evalCount >= 25) {
      const mean = evalSum / evalCount;
      const std = Math.sqrt(Math.max(0, evalSumSq / evalCount - mean * mean));
      if (std >= 0.015) {
        if (topCos < mean + 1.4 * std && topCos < embSpec.strongCosine) {
          return { ok: true, available: true, embeddingProvider: embSpec.provider, modelProfile: pid, modelId: embSpec.modelKey, indexedDocs: rows.length, results: [], elapsedMs: Date.now() - t0 };
        }
        adaptiveFloor = Math.max(embSpec.minCosine, Math.min(embSpec.strongCosine + 0.08, mean + 1.6 * std));
      }
    }
    const floor = Math.max(adaptiveFloor, topCos - embSpec.maxGapFromTop);
    const seen = new Set();
    const results = [];
    for (const s of scored) {
      if (s.cosine < floor) break;
      if (!sessionUidFilter && seen.has(s.row.sessionUid)) continue;
      seen.add(s.row.sessionUid);
      results.push({
        sessionUid: s.row.sessionUid,
        source: s.row.source,
        nativeId: s.row.sessionUid.split(':').slice(1).join(':'),
        title: s.row.title || s.row.sessionUid,
        projectKey: s.row.projectKey,
        projectLabel: '',
        turnIndex: s.row.turnIndex,
        role: s.row.role,
        createdAt: s.row.updatedAt,
        snippet: s.row.snippet,
        score: Number(s.cosine.toFixed(3)),
        cosine: Number(s.cosine.toFixed(4)),
        semanticBoost: true,
        embeddingProvider: embSpec.provider,
      });
      if (results.length >= limit) break;
    }
    return { ok: true, available: true, embeddingProvider: embSpec.provider, modelProfile: pid, modelId: embSpec.modelKey, indexedDocs: rows.length, results, elapsedMs: Date.now() - t0 };
  } catch (err) {
    return { ok: false, available: false, error: String(err?.message || err), results: [], elapsedMs: Date.now() - t0 };
  }
}

export function abortVectorInstall() {
  runtimeState.abortRequested = true;
  return { ok: true, aborted: true, status: getVectorStatus() };
}

/**
 * Automatically enables and prepares the default local CPU ONNX semantic search model
 * (`gemma-2` / EmbeddingGemma 2 on Gemma 4, ~180 MB, 768d, 8192 tokens) in a low-priority
 * background job on real user machines (strictly skipped in tests/CI or when opted out).
 */
export async function maybeAutoBootstrapDefaultOnnxVectors(crossmemDb, cfg = {}, opts = {}) {
  try {
    if (!opts.force && (
      process.env.CROSSMEM_HOME
      || process.env.CI
      || process.env.NODE_TEST_CONTEXT
      || process.env.CROSSMEM_NO_AUTO_SYNC === '1'
      || process.env.CROSSMEM_NO_AUTO_VECTOR === '1'
    )) {
      return { ok: false, skipped: 'test_or_ci' };
    }
    const ui = cfg?.ui || {};
    if (ui.vectorAutoBootstrapOff || (ui.vectorUserToggled && !cfg?.search?.vectorEnabled)) {
      return { ok: false, skipped: 'user_opted_out' };
    }
    const curProv = normalizeEmbeddingProvider(cfg?.search?.embeddingProvider);
    if (curProv !== 'onnx') {
      return { ok: false, skipped: 'non_onnx_provider' };
    }
    const { home } = getPaths();
    try {
      if (typeof fs.statfsSync === 'function') {
        const st = fs.statfsSync(fs.existsSync(home) ? home : path.dirname(home));
        const freeBytes = Number(st.bavail || 0) * Number(st.bsize || 0);
        if (freeBytes > 0 && freeBytes < 2 * 1024 * 1024 * 1024) {
          return { ok: false, skipped: 'low_disk_space' };
        }
      }
    } catch {}
    const targetModel = normalizeVectorProfile(cfg?.search?.vectorModel || 'gemma-2');
    const { runtimeDir } = resolveVectorRuntimeDir(opts.runtimeDir || '');
    const vDbPath = opts.vectorsDbPath || getPaths().vectorsDbPath;
    const vs = getVectorStatus({ embeddingProvider: 'onnx', modelProfile: targetModel, runtimeDir, vectorsDbPath: vDbPath });
    const readyOnDisk = isVectorRuntimeInstalled(runtimeDir) && isModelCachedLocally(runtimeDir, targetModel) && fs.existsSync(vDbPath);
    if (vs.busy || (readyOnDisk && vs.indexedDocs > 0)) {
      if (readyOnDisk && !cfg?.search?.vectorEnabled && typeof opts.patchConfigFn === 'function') {
        opts.patchConfigFn({ search: { vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: targetModel } });
      }
      return { ok: true, skipped: 'already_ready', modelProfile: targetModel };
    }
    // Self-heal premature v1.12.26 auto-bootstrap flag: if vectorEnabled was auto-flipped without explicit
    // user opt-in while the ONNX runtime/model/vectors.db are still absent, keep it false until install succeeds.
    if (cfg?.search?.vectorEnabled && !ui.vectorUserToggled && !readyOnDisk && typeof opts.patchConfigFn === 'function') {
      opts.patchConfigFn({ search: { vectorEnabled: false } });
    }
    const startFn = opts.startInstallFn || startVectorInstallAndIndex;
    void Promise.resolve(startFn(crossmemDb, { embeddingProvider: 'onnx', modelProfile: targetModel, runtimeDir, vectorsDbPath: vDbPath }))
      .then((res) => {
        if (res?.ok) {
          const latestCfg = typeof opts.loadConfigFn === 'function' ? opts.loadConfigFn() : null;
          const latestUi = latestCfg?.ui || {};
          if (!latestUi.vectorAutoBootstrapOff && !(latestUi.vectorUserToggled && latestCfg?.search?.vectorEnabled === false)) {
            if (typeof opts.patchConfigFn === 'function') {
              opts.patchConfigFn({ search: { vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: targetModel } });
            }
            opts.onReady?.();
          }
        }
      })
      .catch(() => {});
    return { ok: true, started: true, modelProfile: targetModel };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export async function uninstallVectorRuntime(opts = {}) {
  const { vectorRuntimeDir, vectorsDbPath } = getPaths();
  const vDbPath = opts.vectorsDbPath || vectorsDbPath;
  const rtDir = opts.runtimeDir || vectorRuntimeDir;
  runtimeState.abortRequested = true;
  if (__indexPromise) { try { await __indexPromise; } catch {} }
  await disposeLoadedPipeline();
  __transformersMod = null;
  __transformersDir = null;
  invalidateVectorCache();
  // Only delete CrossMem's OWN vector-runtime + vectors.db (never touch AntiGravity Features' shared runtime!)
  for (const p of [rtDir, vDbPath, `${vDbPath}-wal`, `${vDbPath}-shm`]) {
    try { if (p && fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true }); } catch {}
  }
  runtimeState.phase = 'idle';
  runtimeState.downloadPct = 0;
  runtimeState.indexedDocs = 0;
  runtimeState.totalDocs = 0;
  runtimeState.indexPct = 0;
  runtimeState.lastError = null;
  runtimeState.abortRequested = false;
  return { ok: true, freed: true };
}
