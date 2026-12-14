import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getPaths } from './config.js';
import { PRIMARY_IDE_IDS } from './ide_registry.js';
import {
  VECTOR_PROFILES,
  cardFingerprint,
  describeCardTopic,
  getOllamaModelProfile,
  normalizeEmbeddingProvider,
  normalizeVectorProfile,
  resolveEmbeddingModelKey,
} from './vectors.js';

export const radarHosts = PRIMARY_IDE_IDS;
export const fingerprint = cardFingerprint;
export const describeTopic = describeCardTopic;

export function resolveCardVectorSpec(cfg) {
  const provider = normalizeEmbeddingProvider(cfg?.search?.embeddingProvider);
  if (provider !== 'onnx' && provider !== 'ollama') return null;
  return resolveEmbeddingModelKey({
    embeddingProvider: provider,
    modelProfile: cfg?.search?.vectorModel,
    ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
  });
}

export function resolveCardProfile(modelKey) {
  const key = String(modelKey || '').trim();
  if (VECTOR_PROFILES[key]) return VECTOR_PROFILES[key];
  if (key.startsWith('ollama:')) return getOllamaModelProfile(key.slice('ollama:'.length));
  if (key.startsWith('gemini:')) {
    return resolveEmbeddingModelKey({ embeddingProvider: 'gemini', geminiEmbedModel: key.slice('gemini:'.length) });
  }
  return VECTOR_PROFILES[normalizeVectorProfile(key)];
}

export function acceptsCardVectors(cfg, host) {
  const pin = cfg.chronicle?.routing?.byTask?.radar;
  const provider = normalizeEmbeddingProvider(cfg.search?.embeddingProvider);
  return radarHosts.includes(host) && (!pin || pin === 'local-index') &&
    cfg.search?.vectorEnabled === true &&
    (provider === 'onnx' || provider === 'ollama') &&
    cfg.chronicle?.radarSemantic !== false && cfg.chronicle?.radarEnabled !== false;
}

export function openCardIndex(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=900; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS card_vectors (' +
    'model TEXT NOT NULL, topic_id TEXT NOT NULL, fingerprint TEXT NOT NULL, vec BLOB NOT NULL,' +
    'PRIMARY KEY(model,topic_id)) WITHOUT ROWID');
  return db;
}

export function unitVector(raw, dim = 0) {
  const len = raw?.length || 0;
  if (!len || (dim > 0 && len !== dim)) throw Error('invalid_card_vector');
  let norm = 0;
  for (const n of raw) norm += n * n;
  norm = Math.sqrt(norm);
  if (!norm || !Number.isFinite(norm)) throw Error('invalid_card_vector');
  return Float32Array.from(raw, n => n / norm);
}

export function storeVector(db, row, model, vector) {
  const expectedDim = VECTOR_PROFILES[model]?.dim || 0;
  const unit = unitVector(vector, expectedDim);
  db.prepare('INSERT OR REPLACE INTO card_vectors(model,topic_id,fingerprint,vec) VALUES(?,?,?,?)')
    .run(model, row.topic_id, fingerprint(row), Buffer.from(unit.buffer));
}

// Only the hook knows current project visibility, private session scope and
// explicit exclusions. The embedding process has no say in the allowed IDs.
export function cardScores(file, rows, model, raw, excluded = []) {
  const expectedDim = VECTOR_PROFILES[model]?.dim || 0;
  const vector = unitVector(raw, expectedDim);
  const skip = new Set(excluded);
  const allowed = new Map(rows.filter(r => !skip.has(r.topic_id)).map(r => [r.topic_id, r]));
  const scores = new Map();
  if (!allowed.size || !file || !fs.existsSync(file)) return scores;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='card_vectors'").get();
    if (!hasTable) return scores;
    const read = db.prepare('SELECT topic_id,fingerprint,vec FROM card_vectors WHERE model=? ' +
      'AND topic_id IN (SELECT value FROM json_each(?))');
    for (const r of read.iterate(model, JSON.stringify([...allowed.keys()]))) {
      if (r.vec.byteLength !== vector.byteLength || fingerprint(allowed.get(r.topic_id)) !== r.fingerprint) continue;
      const stored = new Float32Array(r.vec.buffer.slice(r.vec.byteOffset, r.vec.byteOffset + r.vec.byteLength));
      let score = 0;
      for (let i = 0; i < vector.length; i++) score += stored[i] * vector[i];
      if (Number.isFinite(score)) scores.set(r.topic_id, score);
    }
  } finally { db.close(); }
  return scores;
}

export function searchCardVectorsLocal({ vectorsDbPath, queryVector, embSpec, rows, excluded = [], limit = 6 }) {
  const file = vectorsDbPath || getPaths().vectorsDbPath;
  if (!file || !fs.existsSync(file) || !queryVector?.length || !rows?.length || !embSpec?.modelKey) {
    return { available: false, results: [] };
  }
  let scores;
  try {
    scores = cardScores(file, rows, embSpec.modelKey, queryVector, excluded);
  } catch {
    return { available: false, results: [] };
  }
  if (!scores.size) return { available: false, results: [] };

  const rowMap = new Map(rows.map((r) => [r.topic_id, r]));
  const minCosine = Number(embSpec.minCosine ?? 0.48);
  const strongCosine = Number(embSpec.strongCosine ?? Math.min(0.85, minCosine + 0.06));
  const maxGap = Number(embSpec.maxGapFromTop ?? 0.14);

  let evalCount = 0;
  let evalSum = 0;
  let evalSumSq = 0;
  const candidates = [];
  for (const [topicId, cosine] of scores.entries()) {
    evalCount++;
    evalSum += cosine;
    evalSumSq += cosine * cosine;
    if (cosine >= minCosine) {
      const row = rowMap.get(topicId);
      if (row) candidates.push({ row, cosine });
    }
  }
  if (!candidates.length) return { available: true, results: [] };
  candidates.sort((a, b) => b.cosine - a.cosine);
  const topCos = candidates[0].cosine;
  let adaptiveFloor = minCosine;
  if (evalCount >= 25) {
    const mean = evalSum / evalCount;
    const std = Math.sqrt(Math.max(0, evalSumSq / evalCount - mean * mean));
    if (std >= 0.015) {
      if (topCos < mean + 1.4 * std && topCos < strongCosine) {
        return { available: true, results: [] };
      }
      adaptiveFloor = Math.max(minCosine, Math.min(strongCosine + 0.08, mean + 1.6 * std));
    }
  }
  const floor = Math.max(adaptiveFloor, topCos - maxGap);
  const results = candidates
    .filter((c) => c.cosine >= floor)
    .slice(0, Math.max(1, Number(limit || 6)));
  return { available: true, results };
}

export async function indexedQuery({ cfg, host, rows, excluded, text, budgetMs, onLocalAttempt }) {
  if (!text || !rows?.length || !acceptsCardVectors(cfg, host) || budgetMs < 50) return null;
  const spec = resolveCardVectorSpec(cfg);
  if (!spec) return null;
  const model = spec.modelKey;
  try {
    const { locksDir, vectorsDbPath } = getPaths();
    const lock = JSON.parse(fs.readFileSync(path.join(locksDir, 'core-daemon.json'), 'utf8'));
    if (!lock.cardVectors || !lock.token || !Number.isInteger(lock.port) || !fs.existsSync(vectorsDbPath)) return null;
    // If an enabled local worker is busy or cold, keep this lookup local.
    // An explicit per-task provider is handled by the normal routing path.
    onLocalAttempt?.();
    const res = await fetch('http://127.0.0.1:' + lock.port + '/api/daemon/card-query', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(Math.floor(budgetMs)),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + lock.token },
      body: JSON.stringify({
        text,
        model,
        provider: spec.provider,
        ollamaEmbedModel: spec.provider === 'ollama' ? spec.modelName : undefined,
        host,
        budgetMs,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.model !== model || !data.vector) return null;
    const scores = cardScores(vectorsDbPath, rows, model, data.vector, excluded);
    if (scores.size) return { scores, profile: spec };
  } catch { /* A missing, busy or cold index cannot block a turn. */ }
  return null;
}
