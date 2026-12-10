import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deleteBookmark, listBookmarks, saveBookmark } from './bookmarks.js';
import {
  attachCodexCdpTopbar,
  createCrossmemHostBridge,
  DEFAULT_CODEX_CDP_PORT,
  discoverCodexDesktopApp,
  launchCodexWithTopbar,
} from './codex_launcher.js';
import { startHotCliBroker, stopHotCliBroker } from './cli_pool.js';
import { getPaths, loadConfig } from './config.js';
import { readCodexLiveQuota } from './quota.js';
import { detectAntigravityFeaturesInstalled, syncBundledCrossmemSkills } from './setup.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
} from './updater.js';
import { createWebUiServer, DEFAULT_WEBUI_PORT } from './webui.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_CORE_DAEMON_PORT = DEFAULT_WEBUI_PORT; // 39229 — single canonical CrossMem Core port

function getDaemonLockPath() {
  const { locksDir } = getPaths();
  fs.mkdirSync(locksDir, { recursive: true });
  return path.join(locksDir, 'core-daemon.json');
}

function readDaemonLockSafe() {
  try {
    const p = getDaemonLockPath();
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function writeDaemonLock(info) {
  try {
    const p = getDaemonLockPath();
    const tmp = `${p}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(info, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, p);
    try { fs.chmodSync(p, 0o600); } catch {}
  } catch {}
}

function removeDaemonLockIfOwner() {
  try {
    const p = getDaemonLockPath();
    const cur = readDaemonLockSafe();
    if (cur && Number(cur.pid) === process.pid && fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  } catch {}
}

/**
 * Probes the single shared CrossMem Core Daemon on `127.0.0.1:<port>`.
 */
export async function getCoreDaemonStatus(port = DEFAULT_CORE_DAEMON_PORT) {
  const p = Number(port) || DEFAULT_CORE_DAEMON_PORT;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1400);
    const r = await fetch(`http://127.0.0.1:${p}/api/daemon/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return { running: false, port: p };
    const data = await r.json();
    if (data && data.ok && data.daemon === 'crossmem-core') {
      return { running: true, ...data };
    }
    return { running: false, port: p };
  } catch {
    return { running: false, port: p };
  }
}

/**
 * Ensures the single shared CrossMem Core Daemon is running on `127.0.0.1:<port>`
 * (reuses existing resident daemon if already up — zero duplicate background servers!).
 */
export async function ensureCoreDaemonRunning(opts = {}) {
  const port = Number(opts.port) || DEFAULT_CORE_DAEMON_PORT;
  const existing = await getCoreDaemonStatus(port);
  if (existing.running) {
    return { ok: true, alreadyRunning: true, ...existing };
  }

  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const child = spawn(process.execPath, [binScript, 'daemon', 'run', '--port', String(port)], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env },
  });
  child.unref();

  const deadline = Date.now() + Number(opts.timeoutMs || 7000);
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
    const st = await getCoreDaemonStatus(port);
    if (st.running) return { ok: true, alreadyRunning: false, spawnedPid: child.pid, ...st };
  }
  return { ok: false, port, error: `CrossMem Core Daemon did not start on 127.0.0.1:${port} within timeout.` };
}

/**
 * Calls the shared CrossMem Core Daemon bridge (`POST /api/bridge`) from any IDE adapter
 * (AntiGravity Features, Codex++, CLI, etc.).
 */
export async function callCoreDaemonBridge(method, params = {}, opts = {}) {
  const port = Number(opts.port) || DEFAULT_CORE_DAEMON_PORT;
  const hostSource = opts.hostSource || params?.hostSource || 'codex';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), Number(opts.timeoutMs || 25_000));
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/bridge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, params, hostSource }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const data = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    return data;
  } catch (err) {
    clearTimeout(t);
    return { ok: false, error: String(err?.message || err) };
  }
}

/**
 * Stops a running CrossMem Core Daemon cleanly via its loopback control endpoint.
 */
export async function stopCoreDaemon(port = DEFAULT_CORE_DAEMON_PORT) {
  const p = Number(port) || DEFAULT_CORE_DAEMON_PORT;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(`http://127.0.0.1:${p}/api/daemon/stop`, { method: 'POST', signal: ctrl.signal });
    clearTimeout(t);
    return await r.json().catch(() => ({ ok: r.ok }));
  } catch {
    return { ok: true, alreadyStopped: true };
  }
}

async function checkAntigravityFeaturesUpdateSafe(cfg) {
  const agy = detectAntigravityFeaturesInstalled(cfg);
  if (!agy?.installed) return { installed: false };
  const channel = cfg?.ui?.updateChannel === 'beta' ? 'beta' : 'stable';
  const branch = channel === 'beta' ? 'beta' : 'main';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(`https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/${branch}/version.json`, {
      headers: { 'User-Agent': `CrossMem-Core/${getCurrentCrossmemVersion()}` },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!r.ok) return { ...agy, updateCheckOk: false, httpStatus: r.status };
    const remote = await r.json();
    return {
      ...agy,
      updateCheckOk: true,
      channel,
      latestVersion: String(remote?.version || ''),
      remoteCrossmemVersion: String(remote?.crossmemVersion || ''),
      updateAvailable: Boolean(remote?.version && agy.version && String(remote.version) !== String(agy.version)),
    };
  } catch {
    return { ...agy, updateCheckOk: false };
  }
}

/**
 * Starts the unified CrossMem Core Daemon on `127.0.0.1:<port>` (default 39229):
 *  - Single SQLite WAL engine + SSE event bus
 *  - WebUI dashboard (`GET /`)
 *  - Shared Bridge API (`POST /api/bridge`) for AntiGravity Features, Codex, Codex++, Claude
 *  - Shared Cross-IDE Bookmarks (`/api/bookmarks`) + Live Codex Quota (`/api/quota`)
 *  - Integrated Zero-Patch Codex CDP Topbar controller (`/api/codex/launch`, `/api/codex/attach`)
 *  - Centralized Background Auto-Updater (CrossMem + AntiGravity Features status + skill sync + live Codex hot-reinject)
 */
export async function startCrossmemCoreDaemon(opts = {}) {
  const requestedPort = (opts.port === 0 || opts.port === '0') ? 0 : (Number(opts.port) || DEFAULT_CORE_DAEMON_PORT);
  let actualPort = requestedPort;
  const startedAt = Date.now();
  const token = crypto.randomBytes(12).toString('hex');
  const log = typeof opts.log === 'function' ? opts.log : () => {};

  const bridgesByHost = new Map();
  let codexSession = null; // { port, stop, appInfo, attachedAt }
  let agyUpdateCache = { checkedAt: 0, state: null };
  let bgUpdateTimer = null;
  let initialUpdateTimer = null;
  let closing = false;
  let webuiHandle = null;

  const getHostBridge = (db, dbPath, hostSource = 'codex') => {
    const k = (hostSource === 'agy' || hostSource === 'claude') ? hostSource : 'codex';
    if (!bridgesByHost.has(k)) {
      bridgesByHost.set(k, createCrossmemHostBridge({ hostSource: k, db, dbPath }));
    }
    return bridgesByHost.get(k);
  };

  async function runCentralizedUpdateCheck({ apply = false, channel = '' } = {}) {
    const cfg = loadConfig();
    const ch = (channel === 'beta' || channel === 'stable') ? channel : (cfg?.ui?.updateChannel === 'beta' ? 'beta' : 'stable');
    const cmCheck = await checkCrossmemUpdate(cfg, { channel: ch });
    let cmApplied = null;
    if (apply && cmCheck?.ok && cmCheck.updateAvailable && cfg?.ui?.autoUpdate !== false) {
      cmApplied = await applyCrossmemUpdate(cfg, { channel: ch });
      if (cmApplied?.applied) {
        try { syncBundledCrossmemSkills({ cfg }); } catch {}
        try { await codexSession?.hotReload?.(); } catch {}
        log(`[CrossMem Core] Updated CrossMem to v${cmApplied.currentVersion}.`);
      }
    }
    const agyState = await checkAntigravityFeaturesUpdateSafe(cfg);
    agyUpdateCache = { checkedAt: Date.now(), state: agyState };
    return {
      ok: true,
      channel: ch,
      crossmem: { ...cmCheck, ...(cmApplied ? { appliedResult: cmApplied } : {}) },
      antigravityFeatures: agyState,
    };
  }

  async function extraRouteHandler({ req, res, method, pathname, urlObj, db, dbPath, readJsonBody, sendJson, broadcastEvent }) {
    if (method === 'GET' && pathname === '/api/daemon/health') {
      const cfg = loadConfig();
      sendJson(res, 200, {
        ok: true,
        daemon: 'crossmem-core',
        pid: process.pid,
        port: actualPort,
        version: getCurrentCrossmemVersion(),
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        codexAttached: Boolean(codexSession),
        codexPort: codexSession?.port || 0,
        updateState: getCachedUpdateState(cfg),
        antigravityFeatures: agyUpdateCache.state || detectAntigravityFeaturesInstalled(cfg),
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/bridge') {
      const body = await readJsonBody(req);
      const rpcMethod = String(body?.method || '').trim();
      if (!rpcMethod) { sendJson(res, 400, { ok: false, error: 'method is required' }); return true; }
      const host = String(body?.hostSource || body?.params?.hostSource || 'codex').trim().toLowerCase();
      const b = getHostBridge(db, dbPath, host);
      const result = await b.handle(rpcMethod, body?.params || {});
      if (['saveBookmark', 'deleteBookmark', 'saveCard', 'saveConfig', 'saveUiPrefs', 'mergeBranch', 'assignProject'].includes(rpcMethod)) {
        broadcastEvent('bridge_mutation', { method: rpcMethod, host });
      }
      sendJson(res, 200, result);
      return true;
    }

    if (pathname === '/api/bookmarks') {
      if (method === 'GET') {
        const sessionUid = urlObj.searchParams.get('sessionUid') || '';
        const source = urlObj.searchParams.get('source') || '';
        const limit = Number(urlObj.searchParams.get('limit') || 100);
        sendJson(res, 200, listBookmarks(db, { sessionUid, source, limit }));
        return true;
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const saved = saveBookmark(db, body || {});
        if (saved.ok) broadcastEvent('bookmark_change', { sessionUid: saved.item?.sessionUid || '' });
        sendJson(res, saved.ok ? 200 : 400, saved);
        return true;
      }
      if (method === 'DELETE') {
        const id = urlObj.searchParams.get('id') || '';
        const del = deleteBookmark(db, id);
        if (del.ok) broadcastEvent('bookmark_change', { id });
        sendJson(res, del.ok ? 200 : 400, del);
        return true;
      }
    }
    if (method === 'DELETE' && pathname.startsWith('/api/bookmarks/')) {
      const id = decodeURIComponent(pathname.slice('/api/bookmarks/'.length));
      const del = deleteBookmark(db, id);
      if (del.ok) broadcastEvent('bookmark_change', { id });
      sendJson(res, del.ok ? 200 : 400, del);
      return true;
    }

    if (method === 'GET' && pathname === '/api/quota') {
      const src = (urlObj.searchParams.get('source') || 'codex').toLowerCase();
      const force = urlObj.searchParams.get('force') === '1';
      if (src === 'codex') {
        sendJson(res, 200, readCodexLiveQuota(loadConfig(), { force }));
        return true;
      }
      sendJson(res, 200, { ok: true, available: false, source: src, windows: [] });
      return true;
    }

    if (method === 'GET' && pathname === '/api/codex/status') {
      sendJson(res, 200, {
        ok: true,
        attached: Boolean(codexSession),
        port: codexSession?.port || 0,
        attachedAt: codexSession?.attachedAt || 0,
        appInfo: codexSession?.appInfo || discoverCodexDesktopApp(),
      });
      return true;
    }

    if (method === 'POST' && (pathname === '/api/codex/launch' || pathname === '/api/codex/attach')) {
      const body = await readJsonBody(req);
      const cdpPort = Number(body?.port) || DEFAULT_CODEX_CDP_PORT;
      const attachOnly = pathname === '/api/codex/attach' || Boolean(body?.attachOnly);
      if (codexSession && codexSession.port === cdpPort && !body?.restart) {
        sendJson(res, 200, {
          ok: true,
          alreadyAttached: true,
          port: cdpPort,
          daemonPort: actualPort,
        });
        return true;
      }
      if (codexSession) {
        try { codexSession.stop?.(); } catch {}
        codexSession = null;
      }
      const resAttach = attachOnly
        ? await attachCodexCdpTopbar({
            port: cdpPort,
            hostSource: 'codex',
            db,
            dbPath,
            log,
            exitWhenClosed: false,
            disableAutoUpdate: true,
          })
        : await launchCodexWithTopbar({
            port: cdpPort,
            restart: Boolean(body?.restart),
            userDataDir: body?.userDataDir || '',
            db,
            dbPath,
            log,
            exitWhenClosed: false,
            disableCliBroker: true,
            disableAutoUpdate: true,
          });
      if (resAttach?.ok) {
        codexSession = {
          port: cdpPort,
          stop: resAttach.stop,
          hotReload: resAttach.hotReload,
          appInfo: resAttach.appInfo || discoverCodexDesktopApp(),
          attachedAt: Date.now(),
        };
      }
      sendJson(res, resAttach?.ok ? 200 : 400, {
        ...resAttach,
        daemonPort: actualPort,
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/daemon/update-check') {
      const body = await readJsonBody(req);
      const r = await runCentralizedUpdateCheck({
        apply: Boolean(body?.apply),
        channel: body?.channel || '',
      });
      sendJson(res, 200, r);
      return true;
    }

    if (method === 'POST' && pathname === '/api/daemon/stop') {
      sendJson(res, 200, { ok: true, stopping: true, pid: process.pid });
      setTimeout(() => { void shutdown(); }, 80);
      return true;
    }

    return false;
  }

  webuiHandle = createWebUiServer({
    port: requestedPort,
    dbPath: opts.dbPath,
    extraRouteHandler,
  });

  await new Promise((resolve, reject) => {
    webuiHandle.server.once('error', reject);
    webuiHandle.server.listen(requestedPort, '127.0.0.1', resolve);
  });

  actualPort = webuiHandle.server.address()?.port || requestedPort;
  if (requestedPort !== 0 || opts.writeLock === true) {
    writeDaemonLock({
      pid: process.pid,
      port: actualPort,
      version: getCurrentCrossmemVersion(),
      startedAt,
      token,
    });
  }

  if (opts.disableCliBroker !== true) {
    startHotCliBroker().catch(() => {});
  }
  if (!process.env.CROSSMEM_HOME && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && opts.skipSkillSync !== true) {
    try { syncBundledCrossmemSkills(); } catch {}
  }

  // Centralized hourly update loop (both CrossMem + AntiGravity Features status!)
  if (opts.disableAutoUpdate !== true && process.env.CROSSMEM_NO_AUTO_SYNC !== '1') {
    initialUpdateTimer = setTimeout(() => {
      void runCentralizedUpdateCheck({ apply: true }).catch(() => {});
    }, 25_000);
    initialUpdateTimer.unref?.();
    bgUpdateTimer = setInterval(() => {
      void runCentralizedUpdateCheck({ apply: true }).catch(() => {});
    }, 60 * 60_000);
    bgUpdateTimer.unref?.();
  }

  async function shutdown() {
    if (closing) return;
    closing = true;
    if (initialUpdateTimer) clearTimeout(initialUpdateTimer);
    if (bgUpdateTimer) clearInterval(bgUpdateTimer);
    try { codexSession?.stop?.(); } catch {}
    codexSession = null;
    for (const b of bridgesByHost.values()) {
      try { b.close(); } catch {}
    }
    bridgesByHost.clear();
    try { stopHotCliBroker(); } catch {}
    removeDaemonLockIfOwner();
    try { webuiHandle.server.closeAllConnections?.(); } catch {}
    await new Promise((resolve) => {
      try {
        webuiHandle.server.close(() => resolve());
      } catch {
        resolve();
      }
    });
    if (typeof opts.onShutdown === 'function') opts.onShutdown();
  }

  return {
    ok: true,
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`,
    pid: process.pid,
    shutdown,
    runCentralizedUpdateCheck,
  };
}
