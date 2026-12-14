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

export function resolveEmbeddingModelKey(opts = {}) {
  const provider = normalizeEmbeddingProvider(opts.embeddingProvider);
  if (provider === 'ollama') {
    const m = String(opts.ollamaEmbedModel || 'bge-m3').trim() || 'bge-m3';
    return { provider, modelKey: `ollama:${m}`, modelName: m, minCosine: 0.44, maxGapFromTop: 0.16 };
  }
  if (provider === 'gemini') {
    const m = String(opts.geminiEmbedModel || DEFAULT_GEMINI_EMBED_MODEL).trim() || DEFAULT_GEMINI_EMBED_MODEL;
    return { provider, modelKey: `gemini:${m}`, modelName: m, minCosine: 0.50, maxGapFromTop: 0.16 };
  }
  const pid = normalizeVectorProfile(opts.modelProfile || runtimeState.activeProfile);
  const prof = VECTOR_PROFILES[pid];
  return { provider: 'onnx', modelKey: pid, modelName: pid, minCosine: prof.minCosine, maxGapFromTop: prof.maxGapFromTop };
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
  'e5-small': {
    id: 'e5-small',
    label: 'Fast (E5-Small)',
    repo: 'Xenova/multilingual-e5-small',
    dtype: 'q8',
    dim: 384,
    approxMB: 130,
    minCosine: 0.79,
    strongCosine: 0.835,
    maxGapFromTop: 0.065,
    batchSize: 4,
    formatQuery: (q) => `query: ${q}`,
    formatDoc: (title, body) => `passage: ${title ? title + '. ' : ''}${body}`,
  },
  'gemma-300m': {
    id: 'gemma-300m',
    label: 'Accurate (EmbeddingGemma 300M)',
    repo: 'onnx-community/embeddinggemma-300m-ONNX',
    dtype: 'q4',
    dim: 768,
    approxMB: 210,
    minCosine: 0.50,
    strongCosine: 0.545,
    maxGapFromTop: 0.18,
    batchSize: 2,
    formatQuery: (q) => `task: search result | query: ${q}`,
    formatDoc: (title, body) => `title: ${title || 'none'} | text: ${body}`,
  },
});

export function normalizeVectorProfile(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return VECTOR_PROFILES[key] ? key : 'e5-small';
}

const runtimeState = {
  phase: 'idle', // 'idle' | 'installing_runtime' | 'downloading_model' | 'indexing' | 'ready' | 'error'
  activeProfile: 'e5-small',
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
    return Boolean(runtimeDir && fs.existsSync(getTransformersPkgPath(runtimeDir)));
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
    vDb.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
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
    `);
  }
  return vDb;
}

function countIndexedDocs(vectorsDbPath, profileId) {
  if (!vectorsDbPath || !fs.existsSync(vectorsDbPath)) return 0;
  let vDb = null;
  try {
    vDb = openVectorsDb(vectorsDbPath, true);
    const r = vDb.prepare('SELECT COUNT(*) AS c FROM vector_docs WHERE model_id = ?').get(profileId);
    return Number(r?.c || 0);
  } catch {
    return 0;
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
  const pipe = await tf.pipeline('feature-extraction', prof.repo, {
    dtype: prof.dtype,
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

function installRuntimePackage(runtimeDir) {
  fs.mkdirSync(runtimeDir, { recursive: true });
  const pkgJsonPath = path.join(runtimeDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    fs.writeFileSync(pkgJsonPath, JSON.stringify({ name: 'crossmem-vector-runtime', private: true }, null, 2), 'utf8');
  }
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  return new Promise((resolve, reject) => {
    const child = spawn(npmCmd, ['install', '--no-audit', '--no-fund', '--omit=dev', '@huggingface/transformers@^3'], {
      cwd: runtimeDir,
      windowsHide: true,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (d) => { stderr = (stderr + String(d)).slice(-1200); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && isVectorRuntimeInstalled(runtimeDir)) resolve(true);
      else reject(new Error(`ONNX runtime install failed (code ${code}): ${stderr.trim().slice(0, 260)}`));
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
  const indexedDocs = countIndexedDocs(vDbPath, embSpec.modelKey);
  const busy = Boolean(__installPromise || __indexPromise);
  let phase = runtimeState.phase;
  if (!busy) {
    if (phase === 'error' && runtimeState.lastError) {
      // keep error visible until next action
    } else if (modelCached && indexedDocs > 0) {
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
    totalDocs: runtimeState.totalDocs,
    downloadPct: runtimeState.downloadPct,
    downloadFile: runtimeState.downloadFile,
    indexPct: runtimeState.indexPct,
    lastError: runtimeState.lastError,
    lastSyncAt: runtimeState.lastSyncAt,
    profiles: Object.values(VECTOR_PROFILES).map((p) => ({
      id: p.id,
      label: p.label,
      approxMB: p.approxMB,
      cached: rtInstalled && isModelCachedLocally(runtimeDir, p.id),
      indexedDocs: countIndexedDocs(vDbPath, p.id),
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
      const maxChunks = Number.isSafeInteger(opts.maxChunks) && opts.maxChunks > 0 ? opts.maxChunks : Infinity;
      for (const s of sessions) {
        if (opts.allowedSources instanceof Set && !opts.allowedSources.has(s.source)) continue;
        if (toEmbed.length >= maxChunks) break;
        const msgs = msgStmt.all(s.session_uid);
        if (!msgs.length) continue;
        // Pack up to 3 semantic chunks per session (opening + middle + latest) so every chat is searchable by meaning!
        const chunks = [];
        const takeChunk = (slice, idx) => {
          const text = slice.map((m) => String(m.text || '').trim()).filter(Boolean).join('\n').replace(/\s+/g, ' ').trim();
          if (text.length < 24) return;
          const body = text.slice(0, 720);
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
          if (toEmbed.length >= maxChunks) break;
          const prev = existingMap.get(ch.docId);
          if (prev?.content_hash !== ch.hash) toEmbed.push(ch);
          else if (prev.project_key !== ch.projectKey || prev.is_subagent !== ch.isSubagent) {
            moveDoc.run(ch.projectKey, ch.isSubagent, ch.docId, modelId);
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
          const out = await extractor(prof.formatDoc(doc.title, doc.body), { pooling: 'mean', normalize: true, truncation: true });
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
          const inputs = slice.map((d) => `${d.title ? d.title + '. ' : ''}${d.body}`);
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

      invalidateVectorCache();
      runtimeState.lastSyncAt = Date.now();
      runtimeState.phase = runtimeState.indexedDocs > 0 ? 'ready' : 'idle';
      return { ok: true, embeddingProvider: embSpec.provider, modelProfile: pid, modelId, added, indexedDocs: runtimeState.indexedDocs, elapsedMs: Date.now() - t0 };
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
  const prof = VECTOR_PROFILES[pid];
  const limit = Math.max(1, Math.min(30, Number(opts.limit || 12)));

  if (!query || !fs.existsSync(vDbPath)) {
    return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };
  }
  if (embSpec.provider === 'onnx' && (!isVectorRuntimeInstalled(runtimeDir) || !isModelCachedLocally(runtimeDir, pid))) {
    return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };
  }
  const rows = loadVectorCache(vDbPath, embSpec.modelKey);
  if (!rows.length) return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };

  try {
    let qFloat = null;
    if (embSpec.provider === 'onnx') {
      const extractor = await ensurePipelineLoaded(runtimeDir, pid);
      const out = await extractor(prof.formatQuery(query), { pooling: 'mean', normalize: true, truncation: true });
      qFloat = out.data;
    } else if (embSpec.provider === 'ollama') {
      const vecs = await embedTextsWithOllama([query], opts);
      qFloat = vecs[0] || null;
    } else if (embSpec.provider === 'gemini') {
      const vecs = await embedTextsWithGeminiApi([query], { ...opts, taskType: 'RETRIEVAL_QUERY' });
      qFloat = vecs[0] || null;
    }
    if (!qFloat || !qFloat.length) {
      return { ok: false, available: false, results: [], elapsedMs: Date.now() - t0 };
    }
    const dim = qFloat.length;
    const isolatedKeys = opts.isolatedKeys instanceof Set ? opts.isolatedKeys : null;
    const sessionUidFilter = String(opts.sessionUid || '').trim();
    const roleFilter = opts.role && opts.role !== 'all' ? String(opts.role).trim() : '';
    const includeSubagents = Boolean(opts.includeSubagents);
    const invScale = 1 / 32767;

    const scored = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.dim !== dim) continue;
      if (sessionUidFilter && r.sessionUid !== sessionUidFilter) continue;
      if (allowedSources && !allowedSources.has(r.source)) continue;
      if (allowedProjectKeys && !allowedProjectKeys.has(r.projectKey)) continue;
      if (isolatedKeys?.has(r.projectKey) && opts.activeProjectKey !== r.projectKey) continue;
      if (roleFilter && r.role !== roleFilter) continue;
      if (!includeSubagents && r.isSubagent) continue;
      let dot = 0;
      const v = r.vec;
      for (let k = 0; k < dim; k++) dot += qFloat[k] * v[k];
      const cosine = dot * invScale;
      if (cosine >= embSpec.minCosine) scored.push({ cosine, row: r });
    }
    scored.sort((a, b) => b.cosine - a.cosine);
    const topCos = scored[0]?.cosine || 0;
    const floor = Math.max(embSpec.minCosine, topCos - embSpec.maxGapFromTop);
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
