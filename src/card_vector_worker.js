// One supervised, local encoder owned by Core (ONNX CPU or Ollama GPU). It never
// starts a client, the CLI broker, another daemon or a model download.
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  acquireOnnxIndexLock,
  createOnnxFeatureExtractor,
  embedTextsWithOllama,
  loadTransformersModule,
  normalizeVectorProfile,
  releaseOnnxIndexLock,
  VECTOR_PROFILES,
} from './vectors.js';
import { describeTopic, fingerprint, openCardIndex, resolveCardProfile, storeVector, unitVector } from './card_vectors.js';
import { systemMemoryPressure } from './config.js';

export async function createOfflineEncoder(runtimeDir, model) {
  const tf = await loadTransformersModule(runtimeDir);
  const pid = normalizeVectorProfile(model);
  const profile = VECTOR_PROFILES[pid];
  const models = path.join(runtimeDir, 'models');
  tf.env.localModelPath = models + path.sep;
  tf.env.cacheDir = models;
  tf.env.allowLocalModels = true;
  tf.env.allowRemoteModels = false;
  const cpuThreads = Math.min(4, Math.max(2, Math.floor((os.cpus()?.length || 4) / 2)));
  const encoder = await createOnnxFeatureExtractor(tf, profile, {
    local_files_only: true,
    session_options: { intraOpNumThreads: cpuThreads, interOpNumThreads: 1, enableCpuMemArena: false },
  });
  const opts = { pooling: profile.pooling || 'mean', normalize: true, truncation: true };
  const encode = async text => {
    const out = await encoder(text, opts);
    return unitVector(out.data, profile.dim);
  };
  encode.batch = async texts => {
    const list = Array.isArray(texts) ? texts.filter(Boolean) : [];
    if (!list.length) return [];
    if (list.length === 1) return [await encode(list[0])];
    const out = await encoder(list, opts);
    const dim = profile.dim;
    const result = [];
    for (let i = 0; i < list.length; i++) {
      result.push(unitVector(out.data.subarray(i * dim, (i + 1) * dim), dim));
    }
    return result;
  };
  return encode;
}

export function createOllamaCardEncoder(ollamaEmbedModel, opts = {}) {
  const modelName = String(ollamaEmbedModel || 'bge-m3').trim() || 'bge-m3';
  const encodeBatch = async (texts, timeoutMs = 15_000) => {
    const vecs = await embedTextsWithOllama(texts, {
      ollamaEmbedModel: modelName,
      timeoutMs,
      fetchImpl: opts.fetchImpl,
      ollamaUrl: opts.ollamaUrl,
    });
    return vecs.map((v) => unitVector(v));
  };
  const encode = async (text, timeoutMs = 15_000) => {
    const [v] = await encodeBatch([text], timeoutMs);
    return v;
  };
  encode.batch = encodeBatch;
  return encode;
}

export async function indexCards({source, cache, model, encode, yieldQueries, report, stop, batchSize = 1}) {
  const profile = resolveCardProfile(model);
  const existing = new Map(cache.prepare('SELECT topic_id,fingerprint FROM card_vectors WHERE model=?')
    .all(model).map(r => [r.topic_id, r.fingerprint]));
  const rows = source.prepare('SELECT topic_id,title,module_tag,layer2_summary,layer3_json ' +
    'FROM chronicle_topics ORDER BY pinned DESC, updated_at DESC').all();
  const changes = [];
  for (const row of rows) {
    if (existing.get(row.topic_id) !== fingerprint(row)) changes.push(row);
    existing.delete(row.topic_id);
  }
  if (existing.size) cache.prepare('DELETE FROM card_vectors WHERE model=? AND topic_id IN (SELECT value FROM json_each(?))')
    .run(model, JSON.stringify([...existing.keys()]));
  const total = rows.length;
  let indexed = total - changes.length;
  report({indexed,total});
  const step = typeof encode?.batch === 'function' && batchSize > 1 ? batchSize : 1;
  for (let i = 0; i < changes.length; i += step) {
    if (stop()) return;
    await yieldQueries();
    if (step > 1) {
      const slice = changes.slice(i, i + step);
      const inputs = slice.map(row => profile.formatDoc(row.title, describeTopic(row)));
      const vecs = await encode.batch(inputs);
      for (let j = 0; j < slice.length; j++) {
        if (!vecs[j]?.length) continue;
        storeVector(cache, slice[j], model, vecs[j]);
        indexed++;
      }
      report({indexed,total});
    } else {
      const row = changes[i];
      const v = await encode(profile.formatDoc(row.title, describeTopic(row)));
      storeVector(cache, row, model, v);
      indexed++;
      if (!(indexed % 10) || indexed === total) report({indexed,total});
    }
    await new Promise(resolve => setImmediate(resolve));
  }
}

async function serve({runtimeDir,provider = 'onnx',model,ollamaEmbedModel,dbPath,vectorsDbPath}) {
  const profile = resolveCardProfile(model);
  const source = new DatabaseSync(dbPath, {readOnly:true});
  source.exec('PRAGMA busy_timeout=500');
  const cache = openCardIndex(vectorsDbPath);
  const isOllama = provider === 'ollama';
  const encode = isOllama
    ? createOllamaCardEncoder(ollamaEmbedModel || (model.startsWith('ollama:') ? model.slice('ollama:'.length) : model))
    : await createOfflineEncoder(runtimeDir, model);
  let refreshing = false, requested = false, running = false;
  const queryQueue = [];
  const send = value => { if (process.connected) process.send(value); };
  const drain = async () => {
    if (running || !queryQueue.length) return;
    running = true;
    try {
      while (queryQueue.length) {
        const request = queryQueue.shift();
        if (!request) continue;
        try {
          const remaining = request.until - Date.now();
          if (remaining <= 20) { send({id:request.id}); continue; }
          if (Array.isArray(request.texts) && request.texts.length) {
            const formatted = request.texts.map(t => profile.formatQuery(t));
            const vecs = typeof encode.batch === 'function'
              ? await encode.batch(formatted, Math.max(400, remaining))
              : await Promise.all(formatted.map(t => encode(t, Math.max(400, remaining))));
            send({id:request.id, vectors: vecs.map(v => Array.from(v))});
          } else {
            const vec = await encode(profile.formatQuery(request.text), Math.max(400, remaining));
            send({id:request.id,vector:Array.from(vec)});
          }
        } catch { send({id:request.id}); }
      }
    } finally { running = false; }
  };
  const refresh = async () => {
    requested = true;
    if (refreshing || running) return;
    refreshing = true;
    try {
      while (requested) {
        requested = false;
        const lock = await acquireOnnxIndexLock('crossmem-cards',{modelProfile:model,lockWaitMs:0});
        if (!lock.acquired) { send({phase:'busy'}); break; }
        try {
          await indexCards({source,cache,model,encode,yieldQueries:drain,
            batchSize: isOllama ? 6 : 1,
            stop:() => {
              if (!isOllama && systemMemoryPressure().lowSystemMemory) throw Error('low_memory');
              return requested;
            },
            report:state=>send({phase:state.indexed === state.total ? 'ready':'indexing',...state,
              rssMB:Math.round(process.memoryUsage().rss/1048576)})});
        } catch (err) {
          if (isOllama) {
            const existingCount = Number(cache.prepare('SELECT COUNT(*) AS c FROM card_vectors WHERE model=?').get(model)?.c || 0);
            send({phase: existingCount > 0 ? 'ready' : 'offline', indexed: existingCount, reason: String(err?.message || 'ollama_unavailable').slice(0, 120)});
            break;
          }
          throw err;
        } finally { releaseOnnxIndexLock(lock); }
      }
    } finally { refreshing = false; }
  };
  process.on('message', async m => {
    try {
      if (m.type === 'refresh') { await refresh(); await drain(); }
      if (m.type === 'query') {
        if (queryQueue.length >= 16) return send({id:m.id});
        queryQueue.push(m);
        if (!refreshing) {
          await drain();
          if (requested) await refresh();
        }
      }
    } catch (e) { fail(e); }
  });
  send({phase:'loaded',ms:Math.round(performance.now())});
  await refresh();
  await drain();
}

function fail(e) {
  if (process.connected) process.send({phase:'error',reason:e?.message === 'low_memory' ? 'low_memory':'card_encoder_failed'});
  process.exitCode = 1;
  process.disconnect?.();
  setTimeout(() => process.exit(1),100).unref();
}
if (process.send && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.once('disconnect', () => process.exit());
  process.once('message', opts => serve(opts).catch(fail));
}
