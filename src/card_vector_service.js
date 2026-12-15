import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadConfig, getPaths, resolveEffectiveConfig, systemMemoryPressure} from './config.js';
import {isModelCachedLocally, isVectorRuntimeInstalled, resolveVectorRuntimeDir} from './vectors.js';
import {acceptsCardVectors, radarHosts, resolveCardVectorSpec} from './card_vectors.js';

// Single owner. SQLite rows survive restarts. Inference does not block the UI
// bridge and no request can launch its own model, daemon or MCP client.
// Concurrent requests from multiple IDEs / MCP servers are serialized through
// a bounded FIFO queue. For search queries, the execution budget starts only
// when dispatched to the worker (never while queued); radar hooks keep a tight
// wall-clock deadline, and caller aborts immediately dequeue waiting items.
export function createCardVectorService({dbPath, spawn = fork, config = loadConfig,
  paths = getPaths, runtime = () => resolveVectorRuntimeDir().runtimeDir,
  installed = (dir, model) => isVectorRuntimeInstalled(dir) && isModelCachedLocally(dir, model),
  pressure = () => systemMemoryPressure().lowSystemMemory,
  maxQueue = 64} = {}) {
  const queueCap = Math.max(1, Math.min(256, Number(maxQueue || 64)));
  let child, status = {phase:'off'}, stopped = false, changing = false, wakeTimer, retryTimer;
  let seq = 0, pending = null, lastFailure = 0, model = '', provider = 'onnx', watchdog;
  const queue = [];
  const finishItem = (item, data) => {
    if (!item || item.settled) return;
    item.settled = true;
    clearTimeout(item.timer);
    item.unwatch?.();
    item.resolve(data);
  };
  const clearQueue = () => {
    while (queue.length) finishItem(queue.shift(), null);
  };
  const pumpQueue = () => {
    while (!pending && queue.length && !stopped && !changing && child?.connected) {
      const nextItem = queue.shift();
      if (!nextItem || nextItem.settled) continue;
      const now = Date.now();
      let until;
      let runMs;
      if (nextItem.deadline) {
        runMs = nextItem.deadline - now;
        if (runMs <= 20) {
          finishItem(nextItem, null);
          continue;
        }
        until = nextItem.deadline;
      } else {
        runMs = nextItem.execMs;
        until = now + runMs;
      }
      nextItem.payload.until = until;
      pending = nextItem;
      if (!nextItem.deadline) {
        nextItem.timer = setTimeout(() => {
          if (pending?.id === nextItem.id) reply(null);
        }, runMs + 80);
        nextItem.timer.unref?.();
      }
      if (!dispatch(nextItem.payload)) {
        const failed = pending;
        pending = null;
        finishItem(failed, null);
      }
    }
  };
  const reply = data => {
    if (!pending) return;
    const current = pending;
    pending = null;
    finishItem(current, data);
    pumpQueue();
  };
  function terminate(phase) {
    status = {phase};
    const current = pending;
    pending = null;
    finishItem(current, null);
    clearQueue();
    clearTimeout(watchdog);
    if (!child || changing) return;
    changing = true;
    child.kill();
  }
  function dispatch(msg) {
    if (!child?.connected || changing) return false;
    try { child.send(msg, e => { if (e && child?.connected === false) reply(null); }); return true; }
    catch { return false; }
  }
  function resolveActiveSpec(cfg) {
    const activeHost = radarHosts.find(h => acceptsCardVectors(resolveEffectiveConfig(cfg, h), h));
    if (activeHost) {
      const eff = resolveEffectiveConfig(cfg, activeHost);
      return resolveCardVectorSpec(eff);
    }
    if (cfg?.search?.vectorEnabled === true) {
      const spec = resolveCardVectorSpec(cfg);
      if (spec && spec.provider === 'onnx') return spec;
    }
    return null;
  }
  function check() {
    if (stopped || changing) return;
    const cfg = config();
    const spec = resolveActiveSpec(cfg);
    if (!spec) return terminate('off');
    if (spec.provider === 'onnx' && pressure()) return terminate('low_memory');
    const next = spec.modelKey;
    const nextProvider = spec.provider;
    const dir = nextProvider === 'onnx' ? runtime() : '';
    if (nextProvider === 'onnx' && !installed(dir, next)) return terminate('not_installed');
    if (child && (next !== model || nextProvider !== provider)) return terminate('switching');
    if (child) { dispatch({type:'refresh'}); return; }
    if (Date.now() - lastFailure < 60_000) return;
    model = next;
    provider = nextProvider;
    const local = spawn(fileURLToPath(new URL('./card_vector_worker.js',import.meta.url)),[],{
      windowsHide:true, stdio:['ignore','ignore','ignore','ipc'],
      execArgv:['--no-warnings','--max-old-space-size=256'],
      env:{ ...process.env, CROSSMEM_NO_DAEMON:'1', CROSSMEM_INTERNAL_CALL:'1',
        CROSSMEM_NO_AUTO_SYNC:'1', CROSSMEM_CLI_CHILD:'1', HF_HUB_OFFLINE:'1' },
    });
    child = local;
    status = {model,provider,phase:'loading',indexed:0,total:0};
    const reset = () => {
      if (child !== local) return;
      const retry = status.phase === 'switching';
      if (!changing) {
        lastFailure = Date.now();
        status = {model,provider,phase:'error',reason:status.reason || 'child_exit'};
      }
      clearTimeout(watchdog);
      const current = pending;
      pending = null;
      finishItem(current, null);
      clearQueue();
      child = null;
      changing = false;
      if (retry && !stopped) schedule();
    };
    local.once('exit', reset);
    local.once('error', () => { if (local.pid) terminate('error'); else reset(); });
    const arm = () => {
      clearTimeout(watchdog);
      if (!['loading','loaded','indexing'].includes(status.phase)) return;
      watchdog = setTimeout(() => { lastFailure = Date.now(); terminate('timeout'); }, 90_000);
      watchdog.unref?.();
    };
    local.on('message', data => {
      if (local !== child || changing || stopped || !data) return;
      if (data.id) {
        if (data.id === pending?.id) {
          if (Array.isArray(data.vectors)) reply({ model, vectors: data.vectors });
          else reply(data.vector ? { model, vector: data.vector } : null);
        }
        return;
      }
      status = {...status,...data};
      arm();
      if (data.phase === 'busy' || data.phase === 'offline') {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(schedule, data.phase === 'offline' ? 30_000 : 5000);
        retryTimer.unref?.();
      }
    });
    arm();
    dispatch({
      dbPath,
      vectorsDbPath: paths().vectorsDbPath,
      runtimeDir: dir,
      provider: nextProvider,
      model,
      ollamaEmbedModel: nextProvider === 'ollama' ? spec.modelName : undefined,
    });
  }
  function schedule() {
    if (stopped || wakeTimer) return;
    wakeTimer = setTimeout(() => {
      wakeTimer = null;
      try { check(); } catch { lastFailure = Date.now(); terminate('error'); }
    }, 200);
    wakeTimer.unref?.();
  }
  function allowsSearchQuery(cfg, host) {
    if (cfg?.search?.vectorEnabled === true) return true;
    if (host && cfg?.profiles?.[host]) {
      return resolveEffectiveConfig(cfg, host)?.search?.vectorEnabled === true;
    }
    return false;
  }
  async function query({host,purpose = 'radar',text,texts,model:requested,budgetMs,signal}) {
    if (signal?.aborted) return null;
    const batch = Array.isArray(texts) ? texts.map(t => String(t || '').trim()).filter(Boolean).slice(0, 16) : null;
    const hasSingle = typeof text === 'string' && Boolean(text.trim());
    if (stopped || changing || (provider === 'onnx' && pressure()) || (!hasSingle && !batch?.length)) return null;
    const cfg = config();
    const isSearch = purpose === 'search';
    if (isSearch) {
      if (!allowsSearchQuery(cfg, host)) return null;
      if (!child || requested !== model) { schedule(); return null; }
      if (!['loaded','ready','indexing'].includes(status.phase)) return null;
    } else {
      if (!radarHosts.includes(host) || !acceptsCardVectors(resolveEffectiveConfig(cfg,host),host)) return null;
      if (!child || requested !== model) { schedule(); return null; }
      if (!['ready','indexing'].includes(status.phase) || !status.indexed) return null;
    }
    if (pending && queue.length >= queueCap) return null;
    const id = ++seq;
    const execMs = isSearch
      ? Math.max(400, Math.min(10_000, Number(budgetMs || 2500)))
      : Math.max(400, Math.min(4000, Number(budgetMs || 1800)));
    const deadline = isSearch ? 0 : Date.now() + execMs;
    const payload = batch?.length ? {type:'query',id,texts:batch,until:0} : {type:'query',id,text,until:0};
    return new Promise(resolve => {
      const item = { id, payload, execMs, deadline, resolve, settled: false, timer: null, unwatch: null };
      if (deadline) {
        item.timer = setTimeout(() => {
          if (pending?.id === id) {
            reply(null);
          } else {
            const idx = queue.indexOf(item);
            if (idx >= 0) queue.splice(idx, 1);
            finishItem(item, null);
          }
        }, execMs + 80);
        item.timer.unref?.();
      }
      if (signal) {
        const onAbort = () => {
          if (pending?.id === id) {
            reply(null);
          } else {
            const idx = queue.indexOf(item);
            if (idx >= 0) queue.splice(idx, 1);
            finishItem(item, null);
          }
        };
        item.unwatch = () => signal.removeEventListener('abort', onAbort);
        signal.addEventListener('abort', onAbort, { once: true });
      }
      queue.push(item);
      pumpQueue();
    });
  }
  return {schedule,refresh:schedule,query,health:()=>({...status, pid:child?.pid || 0,querying:!!pending,queued:queue.length}),
    relieve(){ if (provider === 'onnx' && pressure() && child) terminate('low_memory'); },
    stop(){ stopped=true;clearTimeout(wakeTimer);clearTimeout(retryTimer);terminate('stopped'); }};
}
