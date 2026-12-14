import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { indexAllSources } from './parsers/index.js';

// One writer per SQLite file in this process. Keep reads, the event streams
// and CLI subprocess callbacks on the main loop. Do not keep idle V8 heaps.
const queues = new Map();
const recent = new Map();
const counters = { started: 0, joined: 0, failed: 0 };

export function indexJobHealth() {
  return { ...counters, running: queues.size,
    queued: [...queues.values()].reduce((n, lane) => n + lane.waiting.length, 0) };
}

function fileKey(file) {
  const resolved = path.resolve(file);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

// A watcher owns its lease and cancellation. An explicit command must always
// get a new pass, even if another scan started before the current message.
export function enqueueIndexJob(file, run, joinKey = '') {
  const key = fileKey(file);
  let lane = queues.get(key);
  if (!lane) {
    lane = { waiting: [], running: null, shared: new Map() };
    queues.set(key, lane);
  }
  if (joinKey && lane.shared.has(joinKey)) {
    counters.joined++;
    return lane.shared.get(joinKey);
  }
  const job = Promise.withResolvers();
  if (joinKey) lane.shared.set(joinKey, job.promise);
  const start = async () => {
    counters.started++;
    lane.running = job;
    try { job.resolve(await run()); }
    catch (error) { counters.failed++; job.reject(error); }
    finally {
      if (joinKey) lane.shared.delete(joinKey);
      const next = lane.waiting.shift();
      if (next) next();
      else queues.delete(key);
    }
  };
  if (lane.running) lane.waiting.push(start);
  else start();
  return job.promise;
}

function runWorker(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./chronicle_index_worker.js', import.meta.url), {
      workerData,
      execArgv: process.execArgv.filter(arg => arg === '--experimental-sqlite'),
      env: { ...process.env, NODE_OPTIONS: '', CROSSMEM_NO_AUTO_SYNC: '1' },
    });
    let result, failure;
    worker.once('message', value => { result = value; });
    worker.once('error', error => { failure = error; });
    worker.once('exit', code => {
      if (failure) reject(failure);
      else if (code || !result) reject(new Error('Index job exited without a result (' + code + ')'));
      else resolve(result);
    });
  });
}

export async function indexForCommand(db, cfg, options) {
  const dbPath = db.location();
  if (!dbPath) return indexAllSources(db, cfg, options);
  return enqueueIndexJob(dbPath, () => runWorker({ mode: 'index', dbPath, cfg, options }));
}

// UI reads use the committed snapshot immediately. Missing sessions and
// native project changes can schedule work, never a synchronous rescan.
export function requestIndexRefresh(db, cfg, source = '') {
  if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
  const dbPath = db.location();
  if (!dbPath) return;
  const key = fileKey(dbPath);
  const topic = source || 'projects';
  const joinKey = 'refresh:' + topic;
  const shared = queues.get(key)?.shared.get(joinKey);
  if (shared) { counters.joined++; return shared; }
  const now = Date.now();
  for (const [id, until] of recent) if (until <= now) recent.delete(id);
  const id = key + '\0' + topic;
  if (recent.has(id)) return;
  return enqueueIndexJob(dbPath, async () => {
    const result = await runWorker({ mode: source ? 'index' : 'projects', dbPath, cfg,
      options: { sources: [source], skipGit: true } });
    recent.set(id, Date.now() + (source ? 5000 : 45000));
    recent.set(key + '\0projects', Date.now() + 45000);
    return result;
  }, joinKey);
}
