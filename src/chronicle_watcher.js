import { drainStops, nextMessage, processCompletedTurns } from './chronicle_turns.js';
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { enqueueIndexJob } from './index_jobs.js';
import { getPaths, loadConfig, resolveEffectiveConfig, isSourceDisabledForProject } from './config.js';
import { openDatabase } from './db.js';
import { indexAllSources } from './parsers/index.js';
import { scanMediaSources } from './media_indexer.js';
import { resolveTaskEngineChain, runAsyncCrystallizer } from './providers.js';
import { getVectorStatus, syncVectorIndex } from './vectors.js';

const defaults = { getPaths, loadConfig, openDatabase, indexAllSources, scanMediaSources,
  resolveTaskEngineChain, runAsyncCrystallizer, getVectorStatus, syncVectorIndex };
const warmupMs = 25_000;

// Restart discovery is restricted to existing receipts and Stop identifiers.
// It does not infer consent to analyse historical chats from a Core process.
function recoverySessions(db) {
  const now = Date.now();
  return db.prepare(`
    SELECT session_uid,source,max(queued) AS queued,min(ts) AS first_due FROM (
      SELECT session_uid,source,1 AS queued,requested_at AS ts FROM chronicle_stop_queue WHERE retry_at<=?
      UNION ALL
      SELECT j.session_uid,s.source,0 AS queued,j.ts FROM chronicle_jobs j JOIN sessions s ON s.session_uid=j.session_uid
      WHERE j.status IN ('running','failed','pending') AND j.retry_at BETWEEN 0 AND ?
        AND s.is_subagent=0 AND j.project_key=coalesce(nullif(s.project_key,''),'global-unassigned')
    ) GROUP BY session_uid,source ORDER BY first_due,session_uid`).all(now, now);
}

async function recordTurn(cm, openDb, root, state, paths, sources, active, notify, recoveryOnly) {
  const profiles = new Map();
  let outcome = 'record_disabled';
  for (const source of sources) {
    const profile = resolveEffectiveConfig(root, source);
    if (profile.chronicle?.recordEnabled === false || profile.modules?.projectMemoryEnabled === false) continue;
    outcome = 'provider_off';
    if (cm.resolveTaskEngineChain(profile, 'chronicle').chain.length) profiles.set(source, profile);
  }
  if (!profiles.size) return outcome;
  const db = openDb();
  const due = recoverySessions(db);
  const pending = new Set(due.map(s => s.session_uid));
  // A final marker can arrive without changing the session mtime. Cover the
  // preceding scan and warm-up on a live lease, including an in-flight turn at
  // startup. Recovery without a lease must never scan historical conversations.
  const fresh = recoveryOnly ? [] : db.prepare(`
    SELECT session_uid,source,project_key,turn_count FROM sessions
    WHERE is_subagent=0 AND turn_count>=2 AND last_activity_at>=?
    ORDER BY last_activity_at,session_uid`).all(new Date(state.startedAt - state.intervalMs - warmupMs).toISOString());
  fs.mkdirSync(paths.locksDir, { recursive: true });
  outcome = 'idle_no_new_turns';
  for (const s of [...due, ...fresh.filter(r => !pending.has(r.session_uid))]) {
    if (!active()) return 'inactive';
    const { source, session_uid: sessionUid } = s;
    const profile = profiles.get(source);
    if (!profile || !sessionUid.startsWith(source + ':')) continue;
    const recovering = pending.has(sessionUid);
    if (!recovering) {
      const key = s.project_key || 'global-unassigned';
      if (isSourceDisabledForProject(profile, key, source) || s.turn_count <= nextMessage(db, paths.locksDir, sessionUid, key)) continue;
    }
    const options = {
      sessionUid, source, locksDir: paths.locksDir,
      analyze(...args) {
        Object.assign(state, { crystallizing: true, activeProjectKey: args[2].projectKey, activeSessionUid: sessionUid });
        notify();
        return cm.runAsyncCrystallizer(...args);
      },
    };
    // The source's own profile governs recording and model choice, even if
    // the lease belongs to another host. All sources were just indexed.
    const result = s.queued
      ? await drainStops(db, profile, { ...options, index() {}, recoveryOnly: true })
      : await processCompletedTurns(db, profile, { ...options, origin: recovering ? 'recovery' : 'watcher' });
    if (!result.ok) {
      outcome = result.reason;
      continue;
    }
    if (result.reason === 'already_processed') continue;
    state.lastSessionUid = sessionUid;
    state.lastMediaEnriched = Number(result.mediaAutoEnriched || 0);
    state.lastCardsApplied = result.appliedCount;
    if (state.lastCardsApplied) state.lastCrystallizedAt = Date.now();
    outcome = result.skippedByGate ? 'gated_trivial' : state.lastCardsApplied ? 'updated_' + state.lastCardsApplied : 'no_new_facts';
    if (!recovering) break;
  }
  return outcome;
}

/** Core is the normal owner. A host using a pre-watcher Core can run this same
 * worker locally as a fallback. A disabled Chronicle must not disable local search. */
export function createChronicleWatcher({ isActive = () => false, recoveryActive = () => false, log = () => {}, services = {}, schedule = true, onChange } = {}) {
  function notify() { try { onChange?.(); } catch {} }
  const cm = { ...defaults, ...services };
  const state = {
    started: true, startedAt: Date.now(), running: false, recoveryOnly: false, crystallizing: false, activeProjectKey: '', activeSessionUid: '',
    intervalMs: 120_000, lastTickAt: 0, lastIndexAt: 0, lastCrystallizedAt: 0, lastSessionUid: '',
    lastOutcome: 'idle', lastCardsApplied: 0, lastMediaEnriched: 0,
  };
  const active = () => state.started && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && (state.recoveryOnly ? recoveryActive() : isActive());
  let indexWorker = null;
  function indexInBackground(dbPath, cfg, sources) {
    return enqueueIndexJob(dbPath, () => new Promise((resolve, reject) => {
      if (!active()) return resolve({ inactive: true });
      const job = new Worker(new URL('./chronicle_index_worker.js', import.meta.url), {
        workerData: { dbPath, cfg, sources, recoveryOnly: state.recoveryOnly },
        // A host can preload its own bootstrap. Do not run it again in a worker.
        execArgv: process.execArgv.filter(arg => arg === '--experimental-sqlite'),
        env: { ...process.env, NODE_OPTIONS: '', CROSSMEM_NO_AUTO_SYNC: '1' },
      });
      indexWorker = job;
      let report, failure;
      job.on('message', message => {
        if (message === 'lease') {
          try { job.postMessage(active()); }
          catch (e) { failure = e; void job.terminate(); }
        } else report = message;
      });
      job.once('error', e => { failure = e; });
      // Resolve only after the worker has closed its connection and exited.
      job.once('exit', code => {
        indexWorker = null;
        if (!state.started) return resolve(null);
        if (failure) return reject(failure);
        if (code || !report) return reject(new Error('Index worker exited without a result (' + code + ')'));
        resolve(report);
      });
    }));
  }
  async function tick() {
    if (state.running || !state.started || process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
    state.recoveryOnly = !isActive();
    if (state.recoveryOnly && !recoveryActive()) { state.recoveryOnly = false; return; }
    state.running = true;
    state.lastTickAt = Date.now();
    let db;
    try {
      const root = cm.loadConfig();
      const cfg = root;
      const paths = cm.getPaths();
      const openDb = () => db ??= cm.openDatabase(paths.dbPath);
      const recoverySources = state.recoveryOnly ? new Set(recoverySessions(openDb()).map(row => row.source)) : null;
      const sources = ['agy', 'codex', 'claude', 'opencode', 'kiro'].filter(source =>
        (!cfg.enabledSources || cfg.enabledSources.includes(source)) && (!recoverySources || recoverySources.has(source)));
      if (!sources.length) { state.lastOutcome = state.recoveryOnly ? 'inactive' : 'sources_disabled'; return; }
      if (paths.dbPath === ':memory:' || Object.keys(services).length) {
        // Injected services and in-memory connections cannot cross thread boundaries.
        cm.indexAllSources(openDb(), cfg, { sources, skipGit: true });
        state.lastIndexAt = Date.now();
        const media = sources.filter(s => s !== 'claude');
        if (!state.recoveryOnly && media.length && active()) {
          try { cm.scanMediaSources(db, cfg, { sources: media }); } catch (e) { log('[CrossMem] Media scan failed: ' + e.message); }
        }
      } else {
        const result = await indexInBackground(paths.dbPath, cfg, sources);
        if (result?.indexedAt) state.lastIndexAt = result.indexedAt;
        if (result?.mediaError) log('[CrossMem] Media scan failed: ' + result.mediaError);
        if (!result || result.inactive || !active()) { state.lastOutcome = 'inactive'; return; }
      }
      // Only cached, explicitly enabled local models. No downloads or remote sync on a timer.
      if (!state.recoveryOnly && active() && cfg.search?.vectorEnabled && (cfg.search.embeddingProvider || 'onnx') === 'onnx') {
        try {
          const opts = { modelProfile: cfg.search.vectorModel, embeddingProvider: 'onnx' };
          const st = cm.getVectorStatus(opts);
          if (!st.busy && st.runtimeInstalled && st.modelCached) {
            await cm.syncVectorIndex(openDb(), { ...opts, maxChunks: 16, yieldMs: 40, allowedSources: new Set(sources) });
          }
        } catch (e) { log('[CrossMem] Vector sync failed: ' + e.message); }
      }
      if (active()) {
        const current = cm.loadConfig();
        state.lastOutcome = await recordTurn(cm, openDb, current, state, paths,
          sources.filter(s => !current.enabledSources || current.enabledSources.includes(s)), active, notify, state.recoveryOnly);
      }
    } catch (e) {
      state.lastOutcome = 'err:' + String(e?.message || e).slice(0, 75);
      log('[CrossMem] Watcher ' + state.lastOutcome);
    } finally {
      try { db?.close(); } catch {}
      const changed = state.crystallizing;
      Object.assign(state, { running: false, recoveryOnly: false, crystallizing: false, activeProjectKey: '', activeSessionUid: '' });
      if (changed) notify();
    }
  }
  const warm = schedule && setTimeout(tick, warmupMs);
  const repeating = schedule && setInterval(tick, state.intervalMs);
  warm?.unref?.();
  repeating?.unref?.();
  return {
    tick, getState: () => ({ ...state, active: Boolean(active()), indexWorkerActive: !!indexWorker }),
    stop() {
      state.started = false;
      clearTimeout(warm);
      clearInterval(repeating);
      return indexWorker?.terminate();
    },
  };
}
