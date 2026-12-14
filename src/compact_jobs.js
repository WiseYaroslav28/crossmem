import { createHash } from 'node:crypto';

// Short-lived, process-local jobs. Two HTTP requests may use distinct SQLite
// handles on the same file. Private in-memory DBs must never share a result.
const running = new Map();
const recent = [];
let nextJob = 0;
function status(job) {
  const { stage, done, total, cached, ahead } = job.progress;
  const now = Date.now();
  return { id: job.id, host: job.host, stage, done, total, cached, ahead,
    elapsedMs: now - job.started, stageMs: now - job.changed, joined: job.joined };
}
// Only counters and controlled stage names go into local diagnostics. No
// chat identifiers, prompts, result text or provider exception strings.
export function hasActiveCompactJobs() { return running.size > 0; }
export function compactJobHealth() {
  return { active: [...running.values()].map(status), recent: recent.slice() };
}
const identities = new WeakMap();
let nextId = 0;
function identity(value) {
  if (!value) return 0;
  if (!identities.has(value)) identities.set(value, ++nextId);
  return identities.get(value);
}
const hash = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export async function runCompactJob(db, cfg, options, transport, extract) {
  const { onProgress, fetchImpl, providersOverride } = transport;
  const revision = options.sessionUid && db.prepare(
    'SELECT project_key, turn_count, last_activity_at FROM sessions WHERE session_uid = ?'
  ).get(options.sessionUid);
  const key = hash([db.location?.() || identity(db), revision, cfg.chronicle, options,
    identity(fetchImpl), identity(providersOverride)]);
  let job = running.get(key);
  if (!job) {
    const started = Date.now();
    job = { id: ++nextJob, host: options.hostSource, started, changed: started, joined: 0,
      listeners: new Set(), progress: { stage: 'prepare', elapsedMs: 0 } };
    const report = update => {
      job.changed = Date.now();
      job.progress = { ...update, elapsedMs: job.changed - started };
      for (const send of job.listeners) send(job.progress);
    };
    running.set(key, job);
    job.promise = Promise.resolve().then(async () => {
      let result;
      try { return result = await extract(report); }
      finally {
        running.delete(key);
        recent.unshift({ ...status(job), ok: !!result?.ok, requests: result?.requestsMade,
          parts: result?.window?.coverage?.analysisParts ?? result?.coverage?.analysisParts,
          outcome: !result?.ok ? 'failed' : result.cached ? 'cache' : result.usedLlm ? 'complete' : 'local' });
        if (recent.length > 12) recent.pop();
      }
    });
  } else job.joined++;
  // Disconnected views cannot interrupt work for the other subscribers.
  const send = progress => {
    try { onProgress({ ...progress }); } catch { job.listeners.delete(send); }
  };
  if (typeof onProgress === 'function') {
    job.listeners.add(send);
    send(job.progress);
  }
  try { return await job.promise; }
  finally { job.listeners.delete(send); }
}

// Reuse only completed pages with identical prompts (including evidence,
// earlier references and selected cards). A failed run cannot become a plan.
// Keep this transient work off disk and bound memory independently of turns.
const pages = new Map();
const maxBytes = 8 * 1024 * 1024;
let bytes = 0;
function remove(key) {
  const page = pages.get(key);
  if (page) { bytes -= page.bytes; pages.delete(key); }
}
export function compactPageCache(db, scope, opts) {
  if (opts.useCache === false) return;
  const prefix = hash([db.location?.() || identity(db), scope, opts.allowFallback, identity(opts.providersOverride)]);
  const keys = new Set();
  return {
    key(prompt) {
      const key = hash([prefix, prompt]);
      keys.add(key);
      return key;
    },
    get(key) {
      if (opts.forceRefresh) return;
      const page = pages.get(key);
      if (page && page.until > Date.now()) return JSON.parse(page.json);
      remove(key);
    },
    save(key, result) {
      const json = JSON.stringify({ ok: true, json: result.json, provider: result.provider,
        modelUsed: result.modelUsed, modelLabel: result.modelLabel, keyLabel: result.keyLabel });
      const size = 2 * json.length;
      if (size > maxBytes) return;
      remove(key);
      while (bytes + size > maxBytes) remove(pages.keys().next().value);
      pages.set(key, { json, bytes: size, until: Date.now() + 30 * 60_000 });
      bytes += size;
    },
    clear() { for (const key of keys) remove(key); },
  };
}
