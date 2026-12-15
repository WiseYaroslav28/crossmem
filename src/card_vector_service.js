import {fork} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadConfig, getPaths, resolveEffectiveConfig, systemMemoryPressure} from './config.js';
import {isModelCachedLocally, isVectorRuntimeInstalled, resolveVectorRuntimeDir} from './vectors.js';
import {acceptsCardVectors, radarHosts, resolveCardVectorSpec} from './card_vectors.js';

// Single owner. SQLite rows survive restarts. Inference does not block the UI
// bridge and no request can launch its own model, daemon or MCP client.
export function createCardVectorService({dbPath, spawn = fork, config = loadConfig,
  paths = getPaths, runtime = () => resolveVectorRuntimeDir().runtimeDir,
  installed = (dir, model) => isVectorRuntimeInstalled(dir) && isModelCachedLocally(dir, model),
  pressure = () => systemMemoryPressure().lowSystemMemory} = {}) {
  let child, status = {phase:'off'}, stopped = false, changing = false, wakeTimer, retryTimer;
  let seq = 0, pending = null, lastFailure = 0, model = '', provider = 'onnx', watchdog;
  const reply = data => {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending.resolve(data);
    pending = null;
  };
  function terminate(phase) {
    status = {phase};
    reply(null);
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
  function check() {
    if (stopped || changing) return;
    const cfg = config();
    const activeHost = radarHosts.find(h => acceptsCardVectors(resolveEffectiveConfig(cfg, h), h));
    if (!activeHost) return terminate('off');
    const eff = resolveEffectiveConfig(cfg, activeHost);
    const spec = resolveCardVectorSpec(eff);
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
      reply(null);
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
  async function query({host,text,texts,model:requested,budgetMs}) {
    const batch = Array.isArray(texts) ? texts.map(t => String(t || '').trim()).filter(Boolean).slice(0, 16) : null;
    const hasSingle = typeof text === 'string' && Boolean(text.trim());
    if (stopped || changing || (provider === 'onnx' && pressure()) || (!hasSingle && !batch?.length) || pending) return null;
    if (!radarHosts.includes(host) || !acceptsCardVectors(resolveEffectiveConfig(config(),host),host)) return null;
    if (!child || requested !== model) { schedule(); return null; }
    if (!['ready','indexing'].includes(status.phase) || !status.indexed) return null;
    const id = ++seq;
    const limitMs = Math.max(400, Math.min(2500, Number(budgetMs || 1800)));
    return new Promise(resolve => {
      pending = {id,resolve,timer:setTimeout(() => reply(null), limitMs + 80)};
      const msg = batch?.length ? {type:'query',id,texts:batch,until:Date.now()+limitMs} : {type:'query',id,text,until:Date.now()+limitMs};
      if (!dispatch(msg)) reply(null);
    });
  }
  return {schedule,query,health:()=>({...status, pid:child?.pid || 0,querying:!!pending}),
    relieve(){ if (provider === 'onnx' && pressure() && child) terminate('low_memory'); },
    stop(){ stopped=true;clearTimeout(wakeTimer);clearTimeout(retryTimer);terminate('stopped'); }};
}
