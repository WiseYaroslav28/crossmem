import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getPaths } from './config.js';
import { PRIMARY_IDE_IDS } from './ide_registry.js';
import { VECTOR_PROFILES, normalizeVectorProfile } from './vectors.js';

export const radarHosts = PRIMARY_IDE_IDS;
export function acceptsCardVectors(cfg, host) {
  const pin = cfg.chronicle?.routing?.byTask?.radar;
  return radarHosts.includes(host) && (!pin || pin === 'local-index') &&
    cfg.search?.vectorEnabled === true &&
    (cfg.search.embeddingProvider || 'onnx') === 'onnx' &&
    cfg.chronicle?.radarSemantic !== false && cfg.chronicle?.radarEnabled !== false;
}

export function fingerprint(row) {
  return crypto.createHash('sha256').update(JSON.stringify(['cards-v1', row.title, row.module_tag,
    row.layer2_summary, row.layer3_json])).digest('hex');
}

// The vector describes the topic. The lexical matcher also examines the
// complete original, including every fact. No raw text in the vector store.
export function describeTopic(row) {
  let detail;
  try { detail = JSON.parse(row.layer3_json || '{}'); } catch {}
  const text = row.layer2_summary || detail?.goal || detail?.fullText ||
    (Array.isArray(detail?.canonFacts) && detail.canonFacts.map(f => f?.text || f).join(' ')) || '';
  return [row.module_tag, text].filter(Boolean).join(' · ');
}

export function openCardIndex(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=900; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS card_vectors (' +
    'model TEXT NOT NULL, topic_id TEXT NOT NULL, fingerprint TEXT NOT NULL, vec BLOB NOT NULL,' +
    'PRIMARY KEY(model,topic_id)) WITHOUT ROWID');
  return db;
}

export function unitVector(raw, dim) {
  if (raw?.length !== dim) throw Error('invalid_card_vector');
  let norm = 0;
  for (const n of raw) norm += n * n;
  norm = Math.sqrt(norm);
  if (!norm || !Number.isFinite(norm)) throw Error('invalid_card_vector');
  return Float32Array.from(raw, n => n / norm);
}

export function storeVector(db, row, model, vector) {
  const unit = unitVector(vector, VECTOR_PROFILES[model].dim);
  db.prepare('INSERT OR REPLACE INTO card_vectors(model,topic_id,fingerprint,vec) VALUES(?,?,?,?)')
    .run(model, row.topic_id, fingerprint(row), Buffer.from(unit.buffer));
}

// Only the hook knows current project visibility, private session scope and
// explicit exclusions. The embedding process has no say in the allowed IDs.
export function cardScores(file, rows, model, raw, excluded = []) {
  const profile = VECTOR_PROFILES[model];
  const vector = unitVector(raw, profile.dim);
  const skip = new Set(excluded);
  const allowed = new Map(rows.filter(r => !skip.has(r.topic_id)).map(r => [r.topic_id, r]));
  const db = new DatabaseSync(file, {readOnly:true});
  const scores = new Map();
  try {
    const read = db.prepare('SELECT topic_id,fingerprint,vec FROM card_vectors WHERE model=? ' +
      'AND topic_id IN (SELECT value FROM json_each(?))');
    for (const r of read.iterate(model, JSON.stringify([...allowed.keys()]))) {
      if (r.vec.byteLength !== vector.byteLength || fingerprint(allowed.get(r.topic_id)) !== r.fingerprint) continue;
      const stored = new Float32Array(r.vec.buffer.slice(r.vec.byteOffset, r.vec.byteOffset + r.vec.byteLength));
      let score = 0;
      for (let i=0; i<vector.length; i++) score += stored[i] * vector[i];
      if (Number.isFinite(score)) scores.set(r.topic_id, score);
    }
  } finally { db.close(); }
  return scores;
}

export async function indexedQuery({ cfg, host, rows, excluded, text, budgetMs, onLocalAttempt }) {
  if (!text || !rows?.length || !acceptsCardVectors(cfg, host) || budgetMs < 50) return null;
  try {
    const { locksDir, vectorsDbPath } = getPaths();
    const lock = JSON.parse(fs.readFileSync(path.join(locksDir,'core-daemon.json'), 'utf8'));
    if (!lock.cardVectors || !lock.token || !Number.isInteger(lock.port) || !fs.existsSync(vectorsDbPath)) return null;
    const model = normalizeVectorProfile(cfg.search.vectorModel);
    // If an enabled local worker is busy or cold, keep this lookup local.
    // An explicit per-task provider is handled by the normal routing path.
    onLocalAttempt?.();
    const res = await fetch('http://127.0.0.1:' + lock.port + '/api/daemon/card-query', {
      method:'POST', redirect:'error', signal: AbortSignal.timeout(Math.floor(budgetMs)),
      headers:{ 'Content-Type':'application/json', Authorization:'Bearer ' + lock.token },
      body:JSON.stringify({text, model, host, budgetMs}),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.model !== model || !data.vector) return null;
    const scores = cardScores(vectorsDbPath, rows, model, data.vector, excluded);
    if (scores.size) return { scores, profile: VECTOR_PROFILES[model] };
  } catch { /* A missing, busy or cold index cannot block a turn. */ }
  return null;
}
