import fs from 'node:fs';
import path from 'node:path';
import { resolveCodexHome } from './config.js';
import { findCodexRollout, readCodexRolloutUsage, restoreCodexBreakdown } from './context_breakdown.js';

export function codexMeterSession(uid) {
  return typeof uid === 'string' && /^codex:[a-zA-Z0-9_-]{1,200}$/.test(uid)
    && !/client-new-thread/i.test(uid);
}

// Both one-shot reads and subscriptions use the pinned thread. Never guess a
// recent chat, run an index pass, or expose a path to the renderer.
function locate(db, home, uid) {
  const native = findCodexRollout(home, uid.replace(/^codex:/, ''));
  let file = native?.rollout_path || '';
  let modelName = native?.model || '';
  let detail = readCodexRolloutUsage(file);
  if (!detail) {
    try {
      const row = db.prepare("SELECT file_path, model_hint FROM sessions WHERE session_uid = ? AND source = 'codex' LIMIT 1").get(uid);
      if (row?.file_path && !row.file_path.startsWith('sqlite:') && row.file_path !== file) {
        detail = readCodexRolloutUsage(row.file_path);
        if (detail || !file) file = row.file_path;
        modelName ||= row.model_hint || '';
      }
    } catch {}
  }
  return { file, modelName, detail };
}

function meter({ detail, modelName }) {
  if (!detail) return null;
  const contextLimit = detail.contextLimit || 258_400;
  if (!detail.hasExactTokens) {
    // A compacted event invalidates the old window until the next token_count.
    return { available: false, awaitingUsage: true, hasExactTokens: false, modelName, contextLimit,
      ...(detail.lastCompactAt ? { lastCompactAt: detail.lastCompactAt } : {}) };
  }
  return {
    ...detail, available: true, modelName, contextLimit,
    percent: Math.min(99, Math.round(detail.tokensUsed * 100 / contextLimit)),
  };
}

export function readCodexSessionUsage(db, cfg, uid) {
  const source = locate(db, resolveCodexHome(cfg), uid);
  return { modelName: source.modelName, contextUsage: meter(source) };
}

const sources = new Map();
const counters = { reads: 0, updates: 0, errors: 0 };
export function codexContextHealth() {
  let watchers = 0;
  let subscribers = 0;
  for (const source of sources.values()) {
    subscribers += source.listeners.size;
    watchers += source.watchers.size;
  }
  return { sessions: sources.size, subscribers, watchers, ...counters };
}

// Watch the containing directory, not the inode. Atomic rename, replacing a
// file with the same name, and creation of missing parent directories all work.
function watchPoint(dir, name = '') {
  dir = path.resolve(dir);
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) {
    name = path.basename(dir);
    dir = path.dirname(dir);
  }
  return { dir, name };
}

function createSource(home, sessionUid) {
  const listeners = new Set();
  const watchers = new Map();
  let file = '';
  let modelName = '';
  let payload;
  let last;
  let timer;
  let failures = 0;
  let resolveAgain = true;
  let forceRead = false;
  let lastFileStat = '';
  let recovery;

  function fileStatSig(p) {
    if (!p) return '';
    try {
      const st = fs.statSync(p);
      return `${st.ino}:${st.size}:${st.mtimeMs}`;
    } catch { return ''; }
  }

  function syncRecovery(detail) {
    if (recovery && (recovery.file !== file || detail?.xray || detail?.hasExactTokens === false)) {
      recovery.controller.abort();
      recovery = null;
    }
    if (recovery || !file || detail?.xray || detail?.hasExactTokens === false) return;
    const job = { file, controller: new AbortController() };
    const work = restoreCodexBreakdown(file, job.controller.signal);
    if (!work) return;
    recovery = job;
    work.then(restored => {
      if (job !== recovery) return;
      recovery = null;
      // Only a changed cache or a new filesystem event can begin another
      // read. No polling or retries in a loop on an inaccessible log.
      if (restored) schedule(false, 0, true);
      else refresh(false);
    }, () => {
      if (job !== recovery) return;
      recovery = null;
      counters.errors++;
      refresh(false);
    });
  }

  function schedule(probe = false, delay = 110, force = false) {
    resolveAgain ||= probe;
    forceRead ||= force;
    // Finite coalescing window: continuous writes cannot starve a new value.
    if (timer || !listeners.size) return;
    timer = setTimeout(refresh, delay);
    timer.unref?.();
  }

  function watchFailed() {
    counters.errors++;
    if (++failures <= 3) schedule(true, 250 * failures);
  }

  function syncWatches() {
    const wanted = [];
    if (file) wanted.push(watchPoint(path.dirname(file), path.basename(file)));
    // New threads can be mounted before the SQLite row or rollout exists.
    // Ignore -shm writes (including those from opening a read-only handle).
    if (!file || !fs.existsSync(file)) {
      wanted.push(watchPoint(home));
      // On macOS, directory fs.watch can miss pwrite() frames appended to an already-open
      // SQLite WAL file descriptor; attach a direct inode watch to existing state_*.sqlite-wal
      // files while waiting for the new thread row (dropped immediately once file is found).
      if (process.platform === 'darwin' && fs.existsSync(home)) {
        try {
          for (const entry of fs.readdirSync(home)) {
            if (/^state_\d+\.sqlite-wal$/.test(entry)) {
              wanted.push({ dir: path.join(path.resolve(home), entry), name: '', isDirectWal: true });
            }
          }
        } catch {}
      }
    }
    const keys = new Set();
    let changed = false;
    for (const { dir, name, isDirectWal } of wanted) {
      const key = JSON.stringify([dir, name, Boolean(isDirectWal)]);
      keys.add(key);
      if (watchers.has(key)) continue;
      try {
        const watcher = fs.watch(dir, { persistent: false }, (event, changedName) => {
          if (watchers.get(key) !== watcher) return;
          if (!isDirectWal && changedName && (name ? changedName !== name : !/^state_\d+\.sqlite(?:-wal)?$/.test(changedName))) return;
          schedule(isDirectWal || !name || event === 'rename' || !file || watchers.size > 1 || path.dirname(file) !== dir);
        });
        watchers.set(key, watcher);
        changed = true;
        const lost = () => {
          if (!listeners.size || watchers.get(key) !== watcher) return;
          watchers.delete(key);
          watcher.close();
          watchFailed();
        };
        watcher.on('error', lost);
        watcher.once('close', lost);
      } catch { watchFailed(); }
    }
    for (const [key, watcher] of watchers) {
      if (keys.has(key)) continue;
      watchers.delete(key);
      watcher.close();
    }
    if (watchers.size === keys.size) failures = 0;
    return changed;
  }

  function deliver(listener) {
    if (!listeners.has(listener) || !payload) return;
    try { listener.notify(structuredClone(payload)); } catch { counters.errors++; }
  }

  function refresh(allowRecovery = true) {
    if (allowRecovery) timer = null;
    if (!listeners.size) return;
    const mustRead = forceRead;
    forceRead = false;
    if (!mustRead && allowRecovery && file && lastFileStat) {
      const sig = fileStatSig(file);
      if (sig && sig === lastFileStat) {
        resolveAgain = false;
        return;
      }
    }
    counters.reads++;
    try {
      let detail;
      if (resolveAgain) {
        resolveAgain = false;
        // Use a live owner's database; another bridge sharing this source
        // may have closed its own connection since the previous event.
        const db = listeners.values().next().value.db;
        const found = locate(db, home, sessionUid);
        // A transient SQLite lock during a rename must not lose a known
        // path. Keep it until we resolve another path for this exact ID.
        if (found.file) {
          file = found.file;
          modelName = found.modelName;
          detail = found.detail;
        } else if (file) detail = readCodexRolloutUsage(file);
        if (syncWatches()) {
          // Close the lookup -> watch race. The reader caches unchanged files.
          if (file) detail = readCodexRolloutUsage(file);
          if (!file || watchers.size > 1) schedule(true);
        }
        if (file) lastFileStat = fileStatSig(file);
      } else {
        detail = readCodexRolloutUsage(file);
        lastFileStat = fileStatSig(file);
        if (!detail && !fs.existsSync(file)) schedule(true);
      }
      if (allowRecovery) syncRecovery(detail);
      const contextUsage = meter({ detail, modelName });
      if (contextUsage && recovery) contextUsage.breakdownPending = true;
      const signature = JSON.stringify(contextUsage);
      if (signature === last) return;
      last = signature;
      counters.updates++;
      payload = { ok: true, sessionUid, contextUsage };
      for (const listener of [...listeners]) deliver(listener);
    } catch { watchFailed(); }
  }

  return {
    listeners, watchers,
    add(listener) {
      listeners.add(listener);
      if (listeners.size === 1) queueMicrotask(refresh);
      else if (payload) {
        const initial = payload;
        queueMicrotask(() => { if (payload === initial) deliver(listener); });
      }
    },
    stop() {
      clearTimeout(timer);
      recovery?.controller.abort();
      recovery = null;
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
    },
  };
}

export function subscribeCodexContext(db, cfg, sessionUid, notify) {
  if (!codexMeterSession(sessionUid) || typeof notify !== 'function') throw new Error('codex-session-required');
  const home = path.resolve(resolveCodexHome(cfg));
  const key = JSON.stringify([home, sessionUid]);
  let source = sources.get(key);
  if (!source) sources.set(key, source = createSource(home, sessionUid));
  const listener = { db, notify };
  source.add(listener);
  return () => {
    if (!source.listeners.delete(listener) || source.listeners.size) return;
    source.stop();
    sources.delete(key);
  };
}
