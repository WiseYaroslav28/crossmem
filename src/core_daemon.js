import crypto from 'node:crypto';
import fs from 'node:fs';
import { codexContextHealth } from './codex_context.js';
import { registerCodexHealthProvider } from './diagnostics.js';
import { indexJobHealth } from './index_jobs.js';
import { createCardVectorService } from './card_vector_service.js';
import { createContextSse } from './codex_context_transport.js';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { BACKGROUND_PS_ARGS } from './windows_powershell.js';
import { fileURLToPath } from 'node:url';
import { deleteBookmark, listBookmarks, saveBookmark, runBookmarkWrite } from './bookmarks.js';
import { createChronicleWatcher } from './chronicle_watcher.js';
import {
  applyConsolidationPlan,
  consolidateMemoryAction,
  evaluateIdleConsolidation,
  planDeepConsolidation,
  recordConsolidationRun,
  runChronicleConsolidation,
} from './chronicle_sleep.js';
import { normalizeIdeId } from './ide_registry.js';
import {
  activateCodexDesktopWindow,
  attachCodexCdpTopbar,
  buildHttpHostTopbarBundle,
  createCrossmemHostBridge,
  DEFAULT_CODEX_CDP_PORT,
  discoverCodexDesktopApp,
  getHostWidgetBundleMeta,
  healWindowsCodexShortcutsIfNeeded,
  launchCodexWithTopbar,
  probeCodexCdp,
  refreshHostWidgetI18n,
} from './codex_launcher.js';
import { streamCompactAnalysis } from './compact_bridge.js';
import { compactJobHealth, hasActiveCompactJobs } from './compact_jobs.js';
import {
  getOpenCodeAsarPatchStatus,
  patchOpenCodeDesktopAsar,
  unpatchOpenCodeDesktopAsar,
} from './asar_patcher.js';
import {
  DEFAULT_OPENCODE_CDP_PORT,
  discoverOpenCodeDesktopApp,
  launchOpenCodeWithTopbar,
} from './opencode_launcher.js';
import { getHotCliPoolStatus, startHotCliBroker, stopHotCliBroker, relieveIdleCliWorkers, hasPendingCliWork, prewarmCliRunner } from './cli_pool.js';
import { warmRunners } from './memory_policy.js';
import { getPaths, loadConfig, resolveEffectiveConfig, systemMemoryPressure } from './config.js';
import { startKnowledgeFolderWatcher } from './knowledge.js';
import { readCodexLiveQuotaAsync, readOpenCodeLiveQuota } from './quota.js';
import { detectAntigravityFeaturesInstalled, syncBundledCrossmemSkills } from './setup.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
} from './updater.js';
import { createWebUiServer, resolveWebBindHost } from './webui.js';
import { disposeLoadedPipeline, getOnnxIndexLockStatus, maybeAutoBootstrapDefaultOnnxVectors } from './vectors.js';
import { checkSubmittedBugReportsStatus } from './diagnostics.js';
import { recordUsageEvent } from './usage_value.js';
import { patchConfig } from './config.js';
import {
  getCandidateUserPortSets,
  isForeignOwnerId,
  resolveActiveCoreDaemonPort,
  resolveUserPorts,
  writeActiveUserPortsLock,
} from './user_ports.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_CORE_DAEMON_PORT = resolveUserPorts().corePort; // Per-OS-user canonical CrossMem Core & Web UI port
const CURRENT_OWNER_ID = resolveUserPorts().ownerId;
const DEFAULT_LEASE_TTL_MS = 90_000;
const DEFAULT_IDLE_GRACE_MS = 50_000;
const DEFAULT_WATCHDOG_INTERVAL_MS = 10_000;
const DEFAULT_RESOURCE_WATCHDOG_MS = 60_000;
const RSS_PRESSURE_THRESHOLD_MB = 480;
const MAX_ALERT_LOG_BYTES = 64 * 1024;
const STALE_TEMP_DIR_MS = 10 * 60_000;
const BOOT_LOCK_STALE_MS = 12_000;

function appendResourceAlert(line) {
  try {
    const { locksDir } = getPaths();
    fs.mkdirSync(locksDir, { recursive: true });
    const logPath = path.join(locksDir, 'resource-alerts.log');
    try {
      if (fs.existsSync(logPath) && fs.statSync(logPath).size > MAX_ALERT_LOG_BYTES) {
        const buf = fs.readFileSync(logPath);
        fs.writeFileSync(logPath, buf.subarray(Math.max(0, buf.length - 16 * 1024)));
      }
    } catch {}
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {}
}

function cleanupStaleLauncherTempDirs(maxToClean = 10) {
  let cleaned = 0;
  try {
    const tmp = os.tmpdir();
    const entries = fs.readdirSync(tmp);
    const now = Date.now();
    for (const name of entries) {
      if (!name.startsWith('cm-cx-')) continue;
      if (cleaned >= maxToClean) break;
      const full = path.join(tmp, name);
      try {
        const st = fs.statSync(full);
        if (st.isDirectory() && (now - st.mtimeMs) > STALE_TEMP_DIR_MS) {
          fs.rmSync(full, { recursive: true, force: true });
          cleaned++;
        }
      } catch {}
    }
  } catch {}
  return cleaned;
}

/**
 * Safely reaps ONLY orphaned CrossMem CLI helper workers whose parent PID is dead.
 * NEVER touches AntiGravity, Codex, Claude, live MCP servers, or any user process!
 */
function reapDeadParentCrossmemHelpers() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const psScript = [
        '$ErrorActionPreference = "SilentlyContinue"',
        '$procs = Get-CimInstance Win32_Process -Filter "Name = \'node.exe\'" | Where-Object { $_.CommandLine -and ($_.CommandLine -match "crossmem" -and $_.CommandLine -match "cli_worker|cli-worker|crossmem-cli-worker") }',
        '$out = @()',
        'foreach ($p in $procs) { $out += [PSCustomObject]@{ pid = [int]$p.ProcessId; ppid = [int]$p.ParentProcessId } }',
        '$out | ConvertTo-Json -Compress',
      ].join('; ');
      execFile('powershell.exe', [...BACKGROUND_PS_ARGS, '-Command', psScript], { windowsHide: true, timeout: 6000 }, (err, stdout) => {
        if (err || !stdout || !stdout.trim()) return resolve(0);
        try {
          const parsed = JSON.parse(stdout.trim());
          const list = Array.isArray(parsed) ? parsed : [parsed];
          let reaped = 0;
          for (const item of list) {
            const pid = Number(item?.pid || 0);
            const ppid = Number(item?.ppid || 0);
            if (pid > 0 && pid !== process.pid && ppid > 0 && !isPidAlive(ppid)) {
              try {
                process.kill(pid, 'SIGTERM');
                reaped++;
              } catch {}
            }
          }
          if (reaped > 0) appendResourceAlert(`Reaped ${reaped} dead-parent crossmem-cli-worker orphan(s)`);
          resolve(reaped);
        } catch {
          resolve(0);
        }
      });
      return;
    }
    execFile('ps', ['-eo', 'pid=,ppid=,args='], { timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve(0);
      let reaped = 0;
      for (const line of String(stdout).split('\n')) {
        const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
        if (!m) continue;
        const pid = Number(m[1]);
        const ppid = Number(m[2]);
        const cmd = m[3];
        if (!/crossmem/i.test(cmd) || !/cli[_-]worker|crossmem-cli-worker/i.test(cmd)) continue;
        if (pid > 0 && pid !== process.pid && (ppid === 1 || (ppid > 1 && !isPidAlive(ppid)))) {
          try {
            process.kill(pid, 'SIGTERM');
            reaped++;
          } catch {}
        }
      }
      if (reaped > 0) appendResourceAlert(`Reaped ${reaped} dead-parent crossmem-cli-worker orphan(s)`);
      resolve(reaped);
    });
  });
}

/**
 * Checks whether an OS process with the given numeric PID is currently alive.
 */
export function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

/**
 * Best-effort identification of the IDE / host launching a stdio MCP server.
 */
export function detectMcpClientKind(env = process.env) {
  if (env.CROSSMEM_CLIENT_KIND) return String(env.CROSSMEM_CLIENT_KIND).trim().slice(0, 40);
  if (env.CODEX_THREAD_ID || env.CODEX_HOME || env.OPENAI_CODEX || env.CODEX_SANDBOX) return 'mcp-codex';
  if (env.CLAUDE_CODE || env.CLAUDE_DESKTOP || env.ANTHROPIC_CLAUDE || env.CLAUDECODE) return 'mcp-claude';
  if (env.OPENCODE || env.OPENCODE_CLIENT || env.OPENCODE_CONFIG || env.OPENCODE_SERVER) return 'mcp-opencode';
  if (env.KIRO_SESSION_ID || env.KIRO_IDE || env.KIRO_CLI || env.KIRO_CONFIG_DIR || env.KIRO_HOME) return 'mcp-kiro';
  if (env.ANTIGRAVITY_VERSION || env.AGY_SESSION_ID || env.GEMINI_CLI || env.ANTIGRAVITY_IDE) return 'mcp-agy';
  return 'mcp-stdio';
}

function getBootLockPath(port = DEFAULT_CORE_DAEMON_PORT) {
  const { locksDir } = getPaths();
  fs.mkdirSync(locksDir, { recursive: true });
  return path.join(locksDir, `core-daemon-${Number(port) || DEFAULT_CORE_DAEMON_PORT}.boot.lock`);
}

function tryAcquireBootLock(port = DEFAULT_CORE_DAEMON_PORT) {
  const lockPath = getBootLockPath(port);
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const payload = JSON.stringify({ pid: process.pid, ts: Date.now(), port, token }) + '\n';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try { fs.writeFileSync(fd, payload, 'utf8'); } finally { fs.closeSync(fd); }
      return { acquired: true, lockPath, token };
    } catch (err) {
      if (err?.code !== 'EEXIST') {
        return { acquired: false, lockPath, error: String(err?.message || err) };
      }
      // Check if an existing lock is stale (dead PID or older than BOOT_LOCK_STALE_MS)
      let stale = false;
      try {
        const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
        const ageMs = Date.now() - Number(raw?.ts || 0);
        const ownerAlive = Number(raw?.pid) > 0 ? isPidAlive(raw.pid) : false;
        if (ageMs > BOOT_LOCK_STALE_MS || (!ownerAlive && ageMs > 1500)) stale = true;
      } catch {
        try {
          const st = fs.statSync(lockPath);
          if ((Date.now() - st.mtimeMs) > BOOT_LOCK_STALE_MS) stale = true;
        } catch {
          stale = true;
        }
      }
      if (stale) {
        try { fs.unlinkSync(lockPath); } catch {}
        continue;
      }
      return { acquired: false, lockPath };
    }
  }
  return { acquired: false, lockPath };
}

function releaseBootLock(lock) {
  if (!lock?.acquired || !lock.lockPath) return;
  try {
    const raw = JSON.parse(fs.readFileSync(lock.lockPath, 'utf8'));
    if (raw?.token === lock.token) fs.unlinkSync(lock.lockPath);
  } catch {
    try { fs.unlinkSync(lock.lockPath); } catch {}
  }
}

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
export async function getCoreDaemonStatus(port = undefined, opts = {}) {
  const p = Number(port) || resolveActiveCoreDaemonPort(opts);
  const expectedOwnerId = opts.ownerId !== undefined ? String(opts.ownerId || '') : resolveUserPorts(opts).ownerId;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1400);
    const r = await fetch(`http://127.0.0.1:${p}/api/daemon/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return { running: false, port: p };
    const data = await r.json();
    if (data && data.ok && data.daemon === 'crossmem-core') {
      if (isForeignOwnerId(data.ownerId, expectedOwnerId)) {
        return { running: false, foreignOwner: true, port: p, ownerId: data.ownerId };
      }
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
 * Uses an OS-atomic boot lockfile so simultaneous launches across AntiGravity, Codex,
 * and Claude never race or spawn duplicate processes.
 */
export async function ensureCoreDaemonRunning(opts = {}) {
  const hasExplicitPort = opts.port !== undefined && opts.port !== null && opts.port !== '' && opts.allowPortStep !== true;
  const candidatePorts = [];
  if (hasExplicitPort) {
    candidatePorts.push(Number(opts.port));
  } else {
    const active = resolveActiveCoreDaemonPort(opts);
    candidatePorts.push(active);
    for (const c of getCandidateUserPortSets(opts, 8)) {
      if (!candidatePorts.includes(c.corePort)) candidatePorts.push(c.corePort);
    }
  }
  let port = candidatePorts[0] || DEFAULT_CORE_DAEMON_PORT;
  const timeoutMs = Math.max(1500, Number(opts.timeoutMs || 8000));
  const deadline = Date.now() + timeoutMs;

  let chosenPort = 0;
  for (const cand of candidatePorts) {
    const existing = await getCoreDaemonStatus(cand, opts);
    if (existing.running) {
      return { ok: true, alreadyRunning: true, ...existing };
    }
    if (!existing.foreignOwner && !chosenPort) {
      chosenPort = cand;
    }
  }
  port = chosenPort || port;

  let lock = tryAcquireBootLock(port);
  if (!lock.acquired) {
    // Another IDE / CLI process is booting the single shared daemon right now — yield and wait for it.
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      const st = await getCoreDaemonStatus(port, opts);
      if (st.running) return { ok: true, alreadyRunning: true, awaitedPeer: true, ...st };
      // If peer finished or failed and released the lock, try acquiring once to recover.
      lock = tryAcquireBootLock(port);
      if (lock.acquired) break;
    }
    if (!lock.acquired) {
      const finalSt = await getCoreDaemonStatus(port, opts);
      if (finalSt.running) return { ok: true, alreadyRunning: true, awaitedPeer: true, ...finalSt };
      return { ok: false, port, error: `CrossMem Core Daemon did not start on 127.0.0.1:${port} while waiting for peer boot.` };
    }
  }

  try {
    // Double-check after acquiring boot lock
    const recheck = await getCoreDaemonStatus(port, opts);
    if (recheck.running) {
      return { ok: true, alreadyRunning: true, ...recheck };
    }

    const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
    const spawnArgs = [binScript, 'daemon', 'run'];
    if (hasExplicitPort) {
      spawnArgs.push('--port', String(port));
    } else if (port !== DEFAULT_CORE_DAEMON_PORT) {
      spawnArgs.push('--port', String(port));
    }
    if (opts.host) spawnArgs.push('--host', String(opts.host));
    if (opts.autoShutdown === false) spawnArgs.push('--no-auto-shutdown');
    if (Number.isFinite(Number(opts.idleGraceMs)) && Number(opts.idleGraceMs) > 0) {
      spawnArgs.push('--idle-ms', String(Math.round(Number(opts.idleGraceMs))));
    }
    if (Number.isFinite(Number(opts.watchdogIntervalMs)) && Number(opts.watchdogIntervalMs) > 0) {
      spawnArgs.push('--watchdog-ms', String(Math.round(Number(opts.watchdogIntervalMs))));
    }
    const child = spawn(process.execPath, spawnArgs, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, ...(opts.env || {}) },
    });
    child.unref();

    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      const checkPort = hasExplicitPort ? port : resolveActiveCoreDaemonPort(opts);
      const st = await getCoreDaemonStatus(checkPort, opts);
      if (st.running) return { ok: true, alreadyRunning: false, spawnedPid: child.pid, ...st };
      if (checkPort !== port) {
        const stOrig = await getCoreDaemonStatus(port, opts);
        if (stOrig.running) return { ok: true, alreadyRunning: false, spawnedPid: child.pid, ...stOrig };
      }
    }
    return { ok: false, port, error: `CrossMem Core Daemon did not start on 127.0.0.1:${port} within timeout.` };
  } finally {
    releaseBootLock(lock);
  }
}

/**
 * Multi-IDE Lease Client:
 * - Automatically ensures the external CrossMem Core Daemon is up on demand (zero OS autorun)
 * - Registers this IDE / MCP process PID as an active lease holder
 * - Renews lease on a lightweight heartbeat (~25s); if another IDE's OS Job Object terminated
 *   the shared daemon while this IDE is still open, automatically respawns it on the next tick!
 * - Cleanly releases the lease on `stop()` so the daemon auto-exits when the last IDE closes.
 */
export function startCoreDaemonLeaseClient(opts = {}) {
  const explicitPort = opts.port !== undefined && opts.port !== null && opts.port !== '' ? Number(opts.port) : 0;
  let port = explicitPort || resolveActiveCoreDaemonPort(opts);
  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const clientKind = String(opts.clientKind || detectMcpClientKind()).trim().slice(0, 48) || 'mcp-stdio';
  const host = String(opts.host || '').trim().slice(0, 32);
  const pid = Number(opts.pid) || process.pid;
  const clientId = String(opts.clientId || `${clientKind}:${pid}:${crypto.randomBytes(4).toString('hex')}`);
  const heartbeatMs = Math.max(100, Number(opts.heartbeatMs || 25_000));
  const ttlMs = Math.max(heartbeatMs * 2 + 500, Number(opts.ttlMs || DEFAULT_LEASE_TTL_MS));
  const autoRespawn = opts.autoRespawn !== false;
  const log = typeof opts.log === 'function' ? opts.log : () => {};

  const state = {
    clientId,
    clientKind,
    pid,
    port,
    active: false,
    daemonPid: 0,
    activeLeases: 0,
    respawns: 0,
    lastHeartbeatAt: 0,
    lastError: '',
  };

  let stopped = false;
  let inFlight = null;
  let timer = null;

  async function postLeaseOnce() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2200);
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/daemon/lease`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-crossmem-owner': CURRENT_OWNER_ID },
        body: JSON.stringify({ clientId, pid, kind: clientKind, host, ttlMs }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!r.ok) return { ok: false, status: r.status };
      const data = await r.json().catch(() => null);
      if (data && data.ok) {
        if (isForeignOwnerId(data.ownerId, CURRENT_OWNER_ID)) {
          return { ok: false, foreignOwner: true, status: 409 };
        }
        state.active = true;
        state.daemonPid = Number(data.daemonPid || 0);
        state.activeLeases = Number(data.activeLeases || 1);
        state.lastHeartbeatAt = Date.now();
        state.lastError = '';
        return { ok: true, ...data };
      }
      return { ok: false, status: r.status };
    } catch (err) {
      clearTimeout(t);
      return { ok: false, error: String(err?.message || err) };
    }
  }

  async function heartbeatNow({ isHeartbeat = false } = {}) {
    if (stopped) return { ok: false, stopped: true };
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        if (!explicitPort) {
          const activeNow = resolveActiveCoreDaemonPort(opts);
          if (activeNow && activeNow !== port) {
            port = activeNow;
            state.port = activeNow;
          }
        }
        const direct = await postLeaseOnce();
        if (direct.ok) return direct;

        if (isHeartbeat && !autoRespawn) {
          state.active = false;
          state.lastError = direct.error || `HTTP ${direct.status || 'unreachable'}`;
          return direct;
        }

        const ensured = await ensureCoreDaemonRunning({
          ...(explicitPort ? { port: explicitPort } : {}),
          binScript,
          idleGraceMs: opts.idleGraceMs,
          watchdogIntervalMs: opts.watchdogIntervalMs,
          autoShutdown: opts.autoShutdown,
          env: opts.env,
          timeoutMs: opts.timeoutMs,
        });
        if (!ensured.ok || stopped) {
          state.active = false;
          state.lastError = ensured.error || 'daemon_start_failed';
          return { ok: false, error: state.lastError };
        }
        if (Number(ensured.port) > 0 && ensured.port !== port) {
          port = Number(ensured.port);
          state.port = port;
        }
        if (isHeartbeat && !ensured.alreadyRunning) {
          state.respawns += 1;
          log(`[CrossMem Core] Respawned external daemon on 127.0.0.1:${port} (pid=${ensured.pid || ensured.spawnedPid || '?'}).`);
        }
        const registered = await postLeaseOnce();
        if (!registered.ok) {
          state.active = false;
          state.lastError = registered.error || 'lease_register_failed';
        }
        return registered;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  }

  const ready = heartbeatNow({ isHeartbeat: false }).catch(() => ({ ok: false }));

  timer = setInterval(() => {
    if (!stopped) void heartbeatNow({ isHeartbeat: true }).catch(() => {});
  }, heartbeatMs);
  timer.unref?.();

  async function stop() {
    if (stopped) return { ok: true, alreadyStopped: true };
    stopped = true;
    if (timer) { clearInterval(timer); timer = null; }
    state.active = false;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 900);
      await fetch(`http://127.0.0.1:${port}/api/daemon/lease/${encodeURIComponent(clientId)}`, {
        method: 'DELETE',
        signal: ctrl.signal,
      });
      clearTimeout(t);
    } catch {}
    return { ok: true, clientId };
  }

  return {
    clientId,
    ready,
    heartbeatNow: () => heartbeatNow({ isHeartbeat: true }),
    stop,
    getState: () => ({ ...state }),
  };
}

/**
 * Calls the shared CrossMem Core Daemon bridge (`POST /api/bridge`) from any IDE adapter
 * (AntiGravity Features, Codex++, CLI, etc.).
 */
export async function callCoreDaemonBridge(method, params = {}, opts = {}) {
  const port = Number(opts.port) || resolveActiveCoreDaemonPort(opts);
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
export async function stopCoreDaemon(port = undefined, opts = {}) {
  const p = Number(port) || resolveActiveCoreDaemonPort(opts);
  const expectedOwnerId = opts.ownerId !== undefined ? String(opts.ownerId || '') : resolveUserPorts(opts).ownerId;
  const st = await getCoreDaemonStatus(p, { ...opts, ownerId: expectedOwnerId });
  if (st.foreignOwner) {
    return { ok: false, foreignOwner: true, port: p, error: 'Refused to stop foreign OS user daemon.' };
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(`http://127.0.0.1:${p}/api/daemon/stop`, {
      method: 'POST',
      headers: { 'x-crossmem-owner': expectedOwnerId || CURRENT_OWNER_ID },
      signal: ctrl.signal,
    });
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
  const hasExplicitPort = opts.port !== undefined && opts.port !== null && opts.port !== '';
  const requestedPort = (opts.port === 0 || opts.port === '0') ? 0 : (Number(opts.port) || resolveActiveCoreDaemonPort(opts));
  const ownerId = opts.ownerId !== undefined ? String(opts.ownerId || '') : resolveUserPorts(opts).ownerId;
  let actualPort = requestedPort;
  const startedAt = Date.now();
  const bootVersion = getCurrentCrossmemVersion();
  const token = crypto.randomBytes(12).toString('hex');
  const log = typeof opts.log === 'function' ? opts.log : () => {};

  const bridgesByHost = new Map();
  const leases = new Map(); // clientId -> { clientId, pid, kind, host, registeredAt, lastHeartbeatAt, ttlMs }
  const autoShutdown = opts.autoShutdown !== false && process.env.CROSSMEM_DAEMON_AUTO_SHUTDOWN !== '0';
  let resident = false;
  let warmSignature = '';
  let brokerReady = false;
  let brokerOwned = false;
  function refreshModelService() {
    if (!brokerReady || closing || opts.disableCliBroker === true) return;
    if (!brokerOwned && !getHotCliPoolStatus()?.brokerRunning) {
      void startHotCliBroker().then((r) => {
        if (r?.ok) {
          brokerOwned = !r.external;
          if (brokerOwned) { warmSignature = ''; refreshModelService(); }
        }
      }).catch(() => {});
      return;
    }
    const raw = loadConfig();
    const profiles = ['agy', 'codex', 'opencode', 'claude', 'kiro'].map(host => resolveEffectiveConfig(raw, host));
    resident = profiles.some(c => c.chronicle?.routing?.resident === true);
    const runners = warmRunners(profiles);
    const signature = runners.join(',');
    if (signature === warmSignature) return;
    warmSignature = signature;
    // Start only explicitly configured runners. Never send a warm-up prompt.
    void (async () => {
      for (const runner of runners) {
        if (closing || signature !== warmSignature) return;
        const state = await prewarmCliRunner(runner);
        if (!state.ok) log('[CrossMem Core] ' + runner + ' prewarm: ' + state.reason);
      }
    })().catch(() => log('[CrossMem Core] CLI prewarm unavailable'));
  }
  const idleGraceMs = Math.max(200, Number(opts.idleGraceMs ?? process.env.CROSSMEM_DAEMON_IDLE_MS ?? DEFAULT_IDLE_GRACE_MS));
  const watchdogIntervalMs = Math.max(50, Number(opts.watchdogIntervalMs ?? process.env.CROSSMEM_DAEMON_WATCHDOG_MS ?? DEFAULT_WATCHDOG_INTERVAL_MS));

  let codexSession = null; // { token, port, stop, isConnected, hotReload, appInfo, attachedAt }
  let opencodeSession = null; // { token, port, stop, isConnected, hotReload, appInfo, attachedAt }
  let agyUpdateCache = { checkedAt: 0, state: null };
  let bgUpdateTimer = null;
  let initialUpdateTimer = null;
  let idleWatchdogTimer = null;
  let resourceWatchdogTimer = null;
  let codexAutoProbeTimer = null;
  let kbWatcher = null;
  let chronicleWatcher = null;
  let cardVectors = null;
  let lastActiveAt = startedAt;
  let closing = false;
  let webuiHandle = null;
  let resourceTickCount = 0;
  let pressureReliefCount = 0;
  let lowMemoryLogged = false;
  let staleTempCleanedTotal = 0;
  let orphansReapedTotal = 0;
  let lastHealthSnapshot = null;

  function fileSizeMB(p) {
    try {
      if (!p || !fs.existsSync(p)) return 0;
      return Number((fs.statSync(p).size / 1048576).toFixed(2));
    } catch {
      return 0;
    }
  }

  function buildHealthSnapshot(statusOverride = '') {
    const mem = process.memoryUsage();
    const rssMB = Math.round(mem.rss / 1048576);
    const heapUsedMB = Math.round(mem.heapUsed / 1048576);
    const paths = getPaths();
    const dbPath = webuiHandle?.dbPath || paths.dbPath;
    const onnxLock = getOnnxIndexLockStatus();
    const sseClients = typeof webuiHandle?.getSseClientCount === 'function' ? webuiHandle.getSseClientCount() : 0;
    const { systemFreeMB, systemTotalMB, lowSystemMemory } = systemMemoryPressure();
    const status = lowSystemMemory ? 'elevated' :
      statusOverride || (rssMB > RSS_PRESSURE_THRESHOLD_MB ? 'elevated' : 'healthy');
    return {
      ts: Date.now(),
      pid: process.pid,
      port: actualPort,
      ownerId,
      version: getCurrentCrossmemVersion(),
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      rssMB,
      heapUsedMB,
      rssThresholdMB: RSS_PRESSURE_THRESHOLD_MB,
      systemFreeMB, systemTotalMB, lowSystemMemory,
      dbMB: fileSizeMB(dbPath),
      walMB: fileSizeMB(`${dbPath}-wal`),
      vectorsDbMB: fileSizeMB(paths.vectorsDbPath),
      activeLeases: leases.size,
      sseClients,
      codexConnected: isCodexSessionConnected(),
      onnxLocked: Boolean(onnxLock?.locked),
      onnxLockOwner: onnxLock?.owner || '',
      pressureReliefCount,
      staleTempCleaned: staleTempCleanedTotal,
      orphansReaped: orphansReapedTotal,
      status,
    };
  }

  async function runResourceWatchdogTick() {
    if (closing) return;
    resourceTickCount++;
    let status = '';
    const cleaned = cleanupStaleLauncherTempDirs(10);
    if (cleaned > 0) {
      staleTempCleanedTotal += cleaned;
      appendResourceAlert(`Cleaned ${cleaned} stale launcher temp dir(s) (%TEMP%/cm-cx-*)`);
    }

    const memBefore = process.memoryUsage();
    const rssBeforeMB = Math.round(memBefore.rss / 1048576);
    if (rssBeforeMB > RSS_PRESSURE_THRESHOLD_MB) {
      let relieved = false;
      try {
        webuiHandle?.db?.exec?.('PRAGMA wal_checkpoint(PASSIVE); PRAGMA shrink_memory;');
        relieved = true;
      } catch {}
      const onnxLock = getOnnxIndexLockStatus();
      if (!onnxLock?.locked) {
        try {
          await disposeLoadedPipeline();
          relieved = true;
        } catch {}
      }
      if (relieved) {
        pressureReliefCount++;
        const rssAfterMB = Math.round(process.memoryUsage().rss / 1048576);
        status = 'relieved';
        if ((rssBeforeMB - rssAfterMB) >= 20 || pressureReliefCount === 1) {
          appendResourceAlert(`RSS pressure relief triggered: ${rssBeforeMB} MB -> ${rssAfterMB} MB (threshold ${RSS_PRESSURE_THRESHOLD_MB} MB)`);
        }
      }
    }

    // Reclaim Hot CLI Broker ownership if an external owner (e.g. closing IDE window) released cli-broker.json
    if (!closing && opts.disableCliBroker !== true && !brokerOwned && !getHotCliPoolStatus()?.brokerRunning) {
      startHotCliBroker().then((r) => {
        if (r?.ok) {
          brokerReady = true;
          brokerOwned = !r.external;
          if (brokerOwned) { warmSignature = ''; refreshModelService(); }
        }
      }).catch(() => {});
    }

    // Auto-handoff daemon process on package version update once idle so RAM code never drifts from disk
    if (!closing && !opts.dbPath && !process.env.CROSSMEM_HOME && process.env.CROSSMEM_NO_AUTO_SYNC !== '1') {
      const diskVersion = getCurrentCrossmemVersion();
      if (diskVersion && bootVersion && diskVersion !== bootVersion && !hasPendingCliWork() && !hasActiveCompactJobs()) {
        const shouldRespawn = listActiveLeases().length > 0 || resident;
        appendResourceAlert(`Version drift detected (${bootVersion} -> ${diskVersion}); restarting Core Daemon cleanly.`);
        await shutdown();
        if (shouldRespawn && actualPort > 0) {
          try {
            spawn(process.execPath, ['--no-warnings', path.join(REPO_ROOT, 'bin', 'crossmem.js'), 'daemon', 'run', '--port', String(actualPort)], {
              detached: true, stdio: 'ignore', windowsHide: true, shell: false,
            }).unref();
          } catch {}
        }
        return;
      }
    }

    if (
      resourceTickCount % 5 === 0
      && opts.disableOrphanReaper !== true
      && !process.env.CROSSMEM_HOME
      && process.env.CROSSMEM_NO_AUTO_SYNC !== '1'
    ) {
      const reaped = await reapDeadParentCrossmemHelpers().catch(() => 0);
      if (reaped > 0) orphansReapedTotal += reaped;
    }

    relieveIdleCliWorkers();
    cardVectors?.relieve();
    lastHealthSnapshot = buildHealthSnapshot(status);
    if (lastHealthSnapshot.lowSystemMemory !== lowMemoryLogged) {
      lowMemoryLogged = lastHealthSnapshot.lowSystemMemory;
      const { systemFreeMB, systemTotalMB, rssMB } = lastHealthSnapshot;
      appendResourceAlert('System memory ' + (lowMemoryLogged ? 'low' : 'recovered') +
        ': free ' + systemFreeMB + '/' + systemTotalMB + ' MB, Core RSS ' + rssMB + ' MB');
    }
    try {
      const { locksDir } = getPaths();
      fs.mkdirSync(locksDir, { recursive: true });
      const telPath = path.join(locksDir, 'health-telemetry.json');
      const tmp = `${telPath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(lastHealthSnapshot, null, 2) + '\n', 'utf8');
      try { fs.renameSync(tmp, telPath); } catch {
        fs.writeFileSync(telPath, JSON.stringify(lastHealthSnapshot, null, 2) + '\n', 'utf8');
        try { fs.unlinkSync(tmp); } catch {}
      }
    } catch {}
  }

  function pruneDeadLeases() {
    const now = Date.now();
    for (const [id, entry] of leases.entries()) {
      const expired = (now - entry.lastHeartbeatAt) > entry.ttlMs;
      const deadPid = entry.pid > 0 && !isPidAlive(entry.pid);
      if (expired || deadPid) {
        leases.delete(id);
      }
    }
  }

  function listActiveLeases() {
    pruneDeadLeases();
    const now = Date.now();
    return Array.from(leases.values()).map((e) => ({
      clientId: e.clientId,
      pid: e.pid,
      kind: e.kind,
      host: e.host,
      ageSec: Math.max(0, Math.round((now - e.registeredAt) / 1000)),
      lastHeartbeatSecAgo: Math.max(0, Math.round((now - e.lastHeartbeatAt) / 1000)),
    }));
  }

  function isCodexSessionConnected() {
    if (!codexSession) return false;
    return typeof codexSession.isConnected === 'function' ? Boolean(codexSession.isConnected()) : true;
  }

  function readCodexHealth() {
    return {
      codexConnected: isCodexSessionConnected(),
      codexOverview: codexSession?.getOverviewStats?.() ?? null,
    };
  }

  function isOpenCodeSessionConnected() {
    if (!opencodeSession) return false;
    return typeof opencodeSession.isConnected === 'function' ? Boolean(opencodeSession.isConnected()) : true;
  }

  async function attachOrLaunchOpenCodeSession(db, dbPath, cdpPort, { attachOnly = false, restart = false, userDataDir = '', launchedByClient = false } = {}) {
    if (opencodeSession && opencodeSession.port === cdpPort && !restart && isOpenCodeSessionConnected()) {
      return {
        ok: true,
        alreadyAttached: true,
        port: cdpPort,
        daemonPort: actualPort,
        target: 'opencode',
      };
    }
    if (opencodeSession) {
      try { opencodeSession.stop?.(); } catch {}
      opencodeSession = null;
    }
    const sessionToken = crypto.randomBytes(6).toString('hex');
    const onDisconnected = () => {
      if (opencodeSession && opencodeSession.token === sessionToken) {
        opencodeSession = null;
        log(`[CrossMem Core] OpenCode Desktop CDP on 127.0.0.1:${cdpPort} closed — released OpenCode session.`);
      }
    };
    const resAttach = attachOnly
      ? await attachCodexCdpTopbar({
          port: cdpPort,
          hostSource: 'opencode',
          db,
          dbPath,
          log,
          exitWhenClosed: false,
          onDisconnected,
          disableAutoUpdate: true,
        })
      : await launchOpenCodeWithTopbar({
          port: cdpPort,
          restart: Boolean(restart),
          launchedByClient: Boolean(launchedByClient),
          userDataDir: userDataDir || '',
          db,
          dbPath,
          log,
          exitWhenClosed: false,
          onDisconnected,
          disableCliBroker: true,
          disableAutoUpdate: true,
        });
    if (resAttach?.ok) {
      lastActiveAt = Date.now();
      opencodeSession = {
        token: sessionToken,
        port: cdpPort,
        stop: resAttach.stop,
        isConnected: resAttach.isConnected,
        hotReload: resAttach.hotReload,
        appInfo: resAttach.appInfo || discoverOpenCodeDesktopApp(),
        attachedAt: Date.now(),
      };
    }
    return { ...resAttach, target: 'opencode', daemonPort: actualPort };
  }

  const codexLauncher = opts.codexLauncher ?? {
    attach: attachCodexCdpTopbar,
    launch: launchCodexWithTopbar,
    activate: activateCodexDesktopWindow,
  };
  const closingResult = { ok: false, error: 'CrossMem Core is shutting down' };
  let codexAttachJob = null;
  function attachOrLaunchCodexSession(db, dbPath, cdpPort, options = {}) {
    if (closing) return Promise.resolve(closingResult);
    // The startup probe and HTTP handlers share a single CDP owner. Join
    // identical requests, but let a launch follow a failed attach-only probe.
    const key = JSON.stringify([cdpPort, !!options.attachOnly, !!options.restart,
      !!options.launchedByClient, options.userDataDir || '']);
    const previous = codexAttachJob;
    if (previous?.key === key) return previous.promise;
    const run = () => openCodexSession(db, dbPath, cdpPort, options);
    const result = previous ? previous.promise.then(run, run) : Promise.resolve().then(run);
    const job = { key, promise: result.finally(() => {
      if (codexAttachJob === job) codexAttachJob = null;
    }) };
    codexAttachJob = job;
    return job.promise;
  }

  async function openCodexSession(db, dbPath, cdpPort, { attachOnly = false, restart = false, userDataDir = '', launchedByClient = false } = {}) {
    if (closing) return closingResult;
    if (codexSession && codexSession.port === cdpPort && !restart && isCodexSessionConnected()) {
      if (!attachOnly && !launchedByClient) {
        const activateFn = typeof codexLauncher.activate === 'function'
          ? codexLauncher.activate
          : (opts.codexLauncher ? null : activateCodexDesktopWindow);
        if (activateFn) {
          void Promise.resolve(activateFn({ port: cdpPort, userDataDir })).catch(() => {});
        }
      }
      return {
        ok: true,
        alreadyAttached: true,
        port: cdpPort,
        daemonPort: actualPort,
      };
    }
    if (codexSession) {
      try { codexSession.stop?.(); } catch {}
      codexSession = null;
    }
    const sessionToken = crypto.randomBytes(6).toString('hex');
    const onDisconnected = () => {
      if (codexSession && codexSession.token === sessionToken) {
        codexSession = null;
        log(`[CrossMem Core] Codex Desktop CDP on 127.0.0.1:${cdpPort} closed — released Codex session.`);
      }
    };
    const resAttach = attachOnly
      ? await codexLauncher.attach({
          port: cdpPort,
          hostSource: 'codex',
          bridgeOwner: 'core-daemon',
          db,
          dbPath,
          log,
          exitWhenClosed: false,
          onDisconnected,
          disableAutoUpdate: true,
        })
      : await codexLauncher.launch({
          port: cdpPort,
          bridgeOwner: 'core-daemon',
          restart: Boolean(restart),
          launchedByClient: Boolean(launchedByClient),
          userDataDir: userDataDir || '',
          db,
          dbPath,
          log,
          exitWhenClosed: false,
          onDisconnected,
          disableCliBroker: true,
          disableAutoUpdate: true,
        });
    // Shutdown may have completed while Codex was launching. Do not
    // publish a late socket, and release any watchers it already owns.
    if (closing) {
      try { resAttach?.stop?.(); } catch {}
      return closingResult;
    }
    if (resAttach?.ok) {
      lastActiveAt = Date.now();
      codexSession = {
        token: sessionToken,
        port: cdpPort,
        stop: resAttach.stop,
        isConnected: resAttach.isConnected,
        getContextReplies: resAttach.getContextReplies,
        getOverviewStats: resAttach.getOverviewStats,
        getContextStreamStats: resAttach.getContextStreamStats,
        hotReload: resAttach.hotReload,
        notifyChronicle: resAttach.notifyChronicle,
        appInfo: resAttach.appInfo || discoverCodexDesktopApp(),
        attachedAt: Date.now(),
      };
    }
    return { ...resAttach, daemonPort: actualPort };
  }

  const contextSse = createContextSse();
  const getHostBridge = (db, dbPath, hostSource = 'codex') => {
    const k = normalizeIdeId(hostSource) || 'codex';
    if (!bridgesByHost.has(k)) {
      bridgesByHost.set(k, createCrossmemHostBridge({ hostSource: k, db, dbPath, webPort: actualPort, disableAutoUpdate: true }));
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
    if (method === 'POST' && pathname === '/api/daemon/card-query') {
      if (!cardVectors || req.headers.authorization !== 'Bearer ' + token) {
        sendJson(res, 403, {ok:false});
        return true;
      }
      const input = await readJsonBody(req);
      const controller = new AbortController();
      const onClose = () => { if (!res.writableEnded) controller.abort(); };
      res.once('close', onClose);
      try {
        const result = await cardVectors.query({ ...(input || {}), signal: controller.signal }).catch(() => null);
        res.off('close', onClose);
        if (!res.writableEnded && !res.destroyed) sendJson(res, 200, result || {ok:false});
      } catch {
        res.off('close', onClose);
        if (!res.writableEnded && !res.destroyed) sendJson(res, 200, {ok:false});
      }
      return true;
    }
    if (method === 'GET' && pathname === '/api/daemon/health') {
      const cfg = loadConfig();
      const activeList = listActiveLeases();
      const sseClients = typeof webuiHandle?.getSseClientCount === 'function' ? webuiHandle.getSseClientCount() : 0;
      sendJson(res, 200, {
        ok: true,
        daemon: 'crossmem-core',
        pid: process.pid,
        port: actualPort,
        ownerId,
        version: bootVersion,
        diskVersion: getCurrentCrossmemVersion(),
        versionDrift: Boolean(bootVersion && bootVersion !== getCurrentCrossmemVersion()),
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        codexAttached: Boolean(codexSession),
        ...readCodexHealth(),
        codexPort: codexSession?.port || 0,
        codexContextReplies: codexSession?.getContextReplies?.() ?? 0,
        indexJobs: indexJobHealth(),
        compactJobs: compactJobHealth(),
        cardVectors: cardVectors?.health() || { phase:'off' },
        codexContextStream: {
          ...codexContextHealth(), sseClients: contextSse.size,
          cdpClients: 0, cdpDelivered: 0, ...codexSession?.getContextStreamStats?.(),
        },
        activeLeases: activeList.length,
        leases: activeList,
        chronicleWatcher: chronicleWatcher?.getState() || null,
        sseClients,
        autoShutdown,
        idleGraceMs,
        idleForSec: Math.max(0, Math.round((Date.now() - lastActiveAt) / 1000)),
        updateState: getCachedUpdateState(cfg),
        antigravityFeatures: agyUpdateCache.state || detectAntigravityFeaturesInstalled(cfg),
        health: lastHealthSnapshot || buildHealthSnapshot(),
      });
      return true;
    }

    if (method === 'GET' && pathname === '/api/daemon/leases') {
      const activeList = listActiveLeases();
      const sseClients = typeof webuiHandle?.getSseClientCount === 'function' ? webuiHandle.getSseClientCount() : 0;
      sendJson(res, 200, {
        ok: true,
        daemonPid: process.pid,
        activeLeases: activeList.length,
        leases: activeList,
        codexAttached: Boolean(codexSession),
        codexConnected: isCodexSessionConnected(),
        sseClients,
        autoShutdown,
        idleGraceMs,
        lastActiveAt,
        idleForSec: Math.max(0, Math.round((Date.now() - lastActiveAt) / 1000)),
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/daemon/lease') {
      const body = await readJsonBody(req);
      const pid = Math.max(0, Number(body?.pid) || 0);
      const kind = String(body?.kind || 'client').trim().slice(0, 48) || 'client';
      const host = String(body?.host || '').trim().slice(0, 32);
      const clientId = String(body?.clientId || `${kind}:${pid || 'anon'}`).trim().slice(0, 96);
      if (!clientId) { sendJson(res, 400, { ok: false, error: 'clientId is required' }); return true; }
      const ttlMs = Math.max(1000, Math.min(600_000, Number(body?.ttlMs) || DEFAULT_LEASE_TTL_MS));
      const now = Date.now();
      const prev = leases.get(clientId);
      const entry = {
        clientId,
        pid,
        kind,
        host,
        registeredAt: prev?.registeredAt || now,
        lastHeartbeatAt: now,
        ttlMs,
      };
      leases.set(clientId, entry);
      lastActiveAt = now;
      pruneDeadLeases();
      sendJson(res, 200, {
        ok: true,
        lease: entry,
        activeLeases: leases.size,
        daemonPid: process.pid,
        ownerId,
      });
      return true;
    }

    if (method === 'DELETE' && (pathname === '/api/daemon/lease' || pathname.startsWith('/api/daemon/lease/'))) {
      let clientId = '';
      if (pathname.startsWith('/api/daemon/lease/')) {
        clientId = decodeURIComponent(pathname.slice('/api/daemon/lease/'.length));
      } else {
        clientId = urlObj.searchParams.get('clientId') || '';
        if (!clientId) {
          const body = await readJsonBody(req).catch(() => ({}));
          clientId = String(body?.clientId || '');
        }
      }
      clientId = clientId.trim();
      const removed = clientId ? leases.delete(clientId) : false;
      pruneDeadLeases();
      if (removed) lastActiveAt = Date.now();
      sendJson(res, 200, {
        ok: true,
        clientId,
        removed,
        activeLeases: leases.size,
        daemonPid: process.pid,
      });
      return true;
    }

    if (method === 'GET' && pathname === '/api/bridge/context-usage') {
      if (closing) sendJson(res, 503, { ok: false, error: 'closing' });
      else contextSse.open({ res, urlObj, sendJson }, getHostBridge(db, dbPath, 'codex'));
      return true;
    }

    if (method === 'POST' && pathname === '/api/bridge') {
      const body = await readJsonBody(req);
      const rpcMethod = String(body?.method || '').trim();
      if (!rpcMethod) { sendJson(res, 400, { ok: false, error: 'method is required' }); return true; }
      const host = String(body?.hostSource || body?.params?.hostSource || 'codex').trim().toLowerCase();
      const b = getHostBridge(db, dbPath, host);
      if (rpcMethod === 'compactAnalyze' && req.headers.accept === 'application/x-ndjson') {
        await streamCompactAnalysis(res, notify => b.handle(rpcMethod, body.params || {}, notify));
        return true;
      }
      const result = await b.handle(rpcMethod, body?.params || {},
        rpcMethod === 'historySync' ? () => broadcastEvent('history_sync') : undefined);
      if (['saveBookmark', 'deleteBookmark', 'saveCard', 'saveConfig', 'saveUiPrefs', 'mergeBranch', 'assignProject', 'kbManageDir', 'kbMirror', 'importMemory'].includes(rpcMethod)) {
        if (rpcMethod === 'kbManageDir' || rpcMethod === 'importMemory') {
          try { kbWatcher?.refresh(); } catch {}
        }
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
        const saved = await runBookmarkWrite(db, () => saveBookmark(db, body || {}), body?.deadlineAt);
        if (saved.ok) {
          recordUsageEvent(db, 'bookmark');
          broadcastEvent('bookmark_change', { sessionUid: saved.item?.sessionUid || '' });
        }
        sendJson(res, saved.ok ? 200 : 400, saved);
        return true;
      }
      if (method === 'DELETE') {
        const id = urlObj.searchParams.get('id') || '';
        const del = await runBookmarkWrite(db, () => deleteBookmark(db, id));
        if (del.ok) broadcastEvent('bookmark_change', { id });
        sendJson(res, del.ok ? 200 : 400, del);
        return true;
      }
    }
    if (method === 'DELETE' && pathname.startsWith('/api/bookmarks/')) {
      const id = decodeURIComponent(pathname.slice('/api/bookmarks/'.length));
      const del = await runBookmarkWrite(db, () => deleteBookmark(db, id));
      if (del.ok) broadcastEvent('bookmark_change', { id });
      sendJson(res, del.ok ? 200 : 400, del);
      return true;
    }

    if (method === 'GET' && pathname === '/api/quota') {
      const src = (urlObj.searchParams.get('source') || 'codex').toLowerCase();
      const force = urlObj.searchParams.get('force') === '1';
      if (src === 'codex') {
        sendJson(res, 200, await readCodexLiveQuotaAsync(loadConfig(), { force }));
        return true;
      }
      if (src === 'opencode') {
        const sessionId = urlObj.searchParams.get('sessionId') || '';
        sendJson(res, 200, await readOpenCodeLiveQuota(loadConfig(), { force, sessionId }));
        return true;
      }
      sendJson(res, 200, { ok: true, available: false, source: src, windows: [] });
      return true;
    }

    if (method === 'GET' && pathname === '/api/codex/status') {
      sendJson(res, 200, {
        ok: true,
        attached: Boolean(codexSession && isCodexSessionConnected()),
        attaching: Boolean(codexAttachJob),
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
      const resAttach = await attachOrLaunchCodexSession(db, dbPath, cdpPort, {
        attachOnly,
        restart: Boolean(body?.restart),
        launchedByClient: Boolean(body?.launchedByClient),
        userDataDir: body?.userDataDir || '',
      });
      sendJson(res, resAttach?.ok ? 200 : 400, resAttach);
      return true;
    }

    if (method === 'GET' && pathname === '/api/ui/host-widget-meta') {
      const host = String(urlObj.searchParams.get('host') || 'opencode').trim().toLowerCase();
      const overlayEnabled = resolveEffectiveConfig(loadConfig(), host)?.ui?.overlayEnabled !== false;
      if (!overlayEnabled) {
        sendJson(res, 200, { ok: true, host, version: getCurrentCrossmemVersion(), sig: 'overlay-disabled', overlayEnabled: false });
        return true;
      }
      await refreshHostWidgetI18n();
      const meta = getHostWidgetBundleMeta(host, { port: actualPort || requestedPort || DEFAULT_CORE_DAEMON_PORT });
      sendJson(res, 200, { ok: true, overlayEnabled: true, ...meta });
      return true;
    }

    if (method === 'GET' && pathname === '/api/ui/host-widget.js') {
      const host = String(urlObj.searchParams.get('host') || 'opencode').trim().toLowerCase();
      const overlayEnabled = resolveEffectiveConfig(loadConfig(), host)?.ui?.overlayEnabled !== false;
      if (!overlayEnabled) {
        const stub = [
          '(function crossmemOverlayDisabledStub(){',
          '  try { if (typeof window.__crossmemCodexTopbarCleanup === "function") window.__crossmemCodexTopbarCleanup(); } catch {}',
          '  window.__crossmemCodexTopbarAlive = false;',
          '  window.__crossmemHostWidgetSig = "overlay-disabled";',
          '})();',
        ].join('\n');
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'X-CrossMem-Widget-Sig': 'overlay-disabled',
        });
        res.end(stub);
        return true;
      }
      await refreshHostWidgetI18n();
      const built = buildHttpHostTopbarBundle(host, { port: actualPort || requestedPort || DEFAULT_CORE_DAEMON_PORT });
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
        'X-CrossMem-Widget-Sig': built.sig,
      });
      res.end(built.code);
      return true;
    }

    if (method === 'GET' && pathname === '/api/opencode/status') {
      const patchStatus = getOpenCodeAsarPatchStatus();
      sendJson(res, 200, {
        ok: true,
        beta: true,
        mode: patchStatus.patched ? 'asar-live' : 'unpatched',
        attached: Boolean(patchStatus.patched || (opencodeSession && isOpenCodeSessionConnected())),
        patchStatus,
        port: opencodeSession?.port || 0,
        attachedAt: opencodeSession?.attachedAt || 0,
        appInfo: opencodeSession?.appInfo || discoverOpenCodeDesktopApp(),
      });
      return true;
    }

    if (method === 'POST' && pathname === '/api/opencode/patch') {
      const body = await readJsonBody(req);
      const resPatch = patchOpenCodeDesktopAsar({
        restart: Boolean(body?.restart),
        force: Boolean(body?.force),
        port: actualPort || DEFAULT_CORE_DAEMON_PORT,
      });
      sendJson(res, resPatch?.ok ? 200 : 400, resPatch);
      return true;
    }

    if (method === 'POST' && pathname === '/api/opencode/unpatch') {
      const body = await readJsonBody(req);
      const resUnpatch = unpatchOpenCodeDesktopAsar({
        restart: Boolean(body?.restart),
      });
      sendJson(res, resUnpatch?.ok ? 200 : 400, resUnpatch);
      return true;
    }

    if (method === 'POST' && (pathname === '/api/opencode/launch' || pathname === '/api/opencode/attach')) {
      const body = await readJsonBody(req);
      const cdpPort = Number(body?.port) || DEFAULT_OPENCODE_CDP_PORT;
      const attachOnly = pathname === '/api/opencode/attach' || Boolean(body?.attachOnly);
      const resAttach = await attachOrLaunchOpenCodeSession(db, dbPath, cdpPort, {
        attachOnly,
        restart: Boolean(body?.restart),
        launchedByClient: Boolean(body?.launchedByClient),
        userDataDir: body?.userDataDir || '',
      });
      sendJson(res, resAttach?.ok ? 200 : 400, resAttach);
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

    if (method === 'POST' && pathname === '/api/daemon/consolidate') {
      const body = await readJsonBody(req);
      if (body?.mode || body?.deep || body?.action === 'undo') {
        const cfg = resolveEffectiveConfig(loadConfig(), normalizeIdeId(body?.hostSource || 'agy') || 'agy');
        const report = await consolidateMemoryAction(webuiHandle.db, cfg, body, () => {
          try { cardVectors?.schedule(); } catch {}
          try { webuiHandle?.broadcastEvent?.('chronicle_change', { source: 'sleep_consolidation' }); } catch {}
        });
        sendJson(res, report?.ok ? 200 : 400, report);
        return true;
      }
      const report = runChronicleConsolidation(webuiHandle.db, loadConfig(), {
        projectKey: String(body?.projectKey || ''),
        dryRun: Boolean(body?.dryRun),
        staleHandoffHours: body?.staleHandoffHours,
        maxMerges: body?.maxMerges,
      });
      if (!report.dryRun) {
        recordConsolidationRun(getPaths().locksDir, report);
        if (report.changed) {
          try { cardVectors?.schedule(); } catch {}
          try { webuiHandle?.broadcastEvent?.('chronicle_change', { source: 'sleep_consolidation' }); } catch {}
        }
      }
      sendJson(res, 200, report);
      return true;
    }

    if (method === 'POST' && pathname === '/api/daemon/stop') {
      const reqOwner = String(req.headers['x-crossmem-owner'] || '').trim();
      if (isForeignOwnerId(reqOwner, ownerId)) {
        sendJson(res, 403, { ok: false, error: 'foreign_owner', ownerId });
        return true;
      }
      sendJson(res, 200, { ok: true, stopping: true, pid: process.pid, ownerId });
      setTimeout(() => { void shutdown(); }, 80);
      return true;
    }

    return false;
  }

  webuiHandle = createWebUiServer({
    port: requestedPort,
    dbPath: opts.dbPath,
    disableAutoUpdate: true,
    extraRouteHandler,
    onChronicleChanged: () => { cardVectors?.schedule(); codexSession?.notifyChronicle?.(); },
    onProfileChanged: () => { cardVectors?.schedule(); refreshModelService(); },
    onKbDirsChanged: () => { try { kbWatcher?.refresh(); } catch {} },
    getKbWatcherStatus: () => (kbWatcher ? kbWatcher.getStatus() : null),
  });

  if (opts.disableKbWatcher !== true) {
    try {
      kbWatcher = startKnowledgeFolderWatcher(webuiHandle.db, () => loadConfig(), {
        debounceMs: opts.kbWatchDebounceMs,
        onUpdated: (stats) => {
          try { webuiHandle?.broadcastEvent?.('db_change', { file: 'knowledge', stats }); } catch {}
        },
      });
    } catch {}
  }

  const bindHost = resolveWebBindHost(opts.host);
  const allowStep = (!hasExplicitPort || opts.allowPortStep === true) && requestedPort !== 0;
  const candidatePorts = [requestedPort];
  if (allowStep) {
    for (const c of getCandidateUserPortSets(opts, 8)) {
      if (!candidatePorts.includes(c.corePort)) candidatePorts.push(c.corePort);
    }
  }
  let listenErr = null;
  let bound = false;
  for (let i = 0; i < candidatePorts.length; i++) {
    const candidatePort = candidatePorts[i];
    try {
      await new Promise((resolve, reject) => {
        const onErr = (err) => {
          webuiHandle.server.off('listening', onOk);
          reject(err);
        };
        const onOk = () => {
          webuiHandle.server.off('error', onErr);
          resolve();
        };
        webuiHandle.server.once('error', onErr);
        webuiHandle.server.once('listening', onOk);
        webuiHandle.server.listen(candidatePort, bindHost);
      });
      bound = true;
      break;
    } catch (err) {
      listenErr = err;
      const retryable = err && (err.code === 'EADDRINUSE' || err.code === 'EACCES');
      if (!allowStep || !retryable || i === candidatePorts.length - 1) {
        throw err;
      }
      if (err.code === 'EADDRINUSE') {
        const st = await getCoreDaemonStatus(candidatePort, { ...opts, ownerId });
        if (st.running) {
          throw err;
        }
      }
      log(`[CrossMem Core] Port ${candidatePort} unavailable (${err.code}); trying next user port slot...`);
    }
  }
  if (!bound && listenErr) throw listenErr;
  const unregisterCodexHealth = registerCodexHealthProvider(webuiHandle.db, readCodexHealth);
  if (opts.disableChronicleWatcher !== true && process.env.CROSSMEM_NO_AUTO_SYNC !== '1') {
    chronicleWatcher = createChronicleWatcher({
      onChange: () => webuiHandle?.broadcastEvent?.('chronicle_change'),
      isActive: () => !closing && listActiveLeases().length > 0,
      recoveryActive: () => !closing,
      log,
    });
  }

  if (opts.disableCardVectors !== true && !opts.dbPath && process.env.CROSSMEM_NO_AUTO_SYNC !== '1') {
    cardVectors = createCardVectorService({dbPath:webuiHandle.dbPath || getPaths().dbPath});
    cardVectors.schedule();
  }
  actualPort = webuiHandle.server.address()?.port || requestedPort;
  if (requestedPort !== 0 || opts.writeLock === true) {
    writeDaemonLock({
      pid: process.pid,
      port: actualPort,
      ownerId,
      version: getCurrentCrossmemVersion(),
      startedAt,
      cardVectors: Boolean(cardVectors),
      token,
    });
    writeActiveUserPortsLock({
      ownerId,
      corePort: actualPort,
      corePid: process.pid,
    });
  }

  if (opts.disableCliBroker !== true) {
    startHotCliBroker().then((r) => { brokerReady = true; brokerOwned = Boolean(r?.ok && !r.external); refreshModelService(); })
      .catch(() => log('[CrossMem Core] CLI broker unavailable'));
  }

  // Recover interrupted Stop notifications on startup. Work stays in the
  // ordinary, profile-scoped worker. No provider calls on the daemon thread.
  if (process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && !opts.dbPath) {
    const pending = webuiHandle.db.prepare(
      'SELECT session_uid,source FROM chronicle_stop_queue GROUP BY session_uid,source ORDER BY min(requested_at)'
    ).all().filter(r => normalizeIdeId(r.source) === r.source && r.session_uid.startsWith(r.source + ':'));
    const resume = () => {
      if (closing || !pending.length) return;
      const request = pending.shift();
      const child = spawn(process.execPath, [
        '--no-warnings', path.join(REPO_ROOT, 'bin', 'crossmem.js'), 'crystallize-turn',
        '--session', request.session_uid, '--drain', '--source', request.source,
      ], { detached: true, windowsHide: true, stdio: 'ignore', shell: false,
        env: { ...process.env, CROSSMEM_INTERNAL_CALL: '1', VITC_INTERNAL_CLI_CALL: '1' } });
      child.on('error', () => {});
      child.once('close', resume);
      child.unref();
    };
    if (pending.length) setImmediate(resume);
  }
  if (!process.env.CROSSMEM_HOME && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && opts.skipSkillSync !== true) {
    try { syncBundledCrossmemSkills(); } catch {}
    if (process.platform === 'win32') {
      const healTimer = setTimeout(() => {
        if (!closing) {
          try { healWindowsCodexShortcutsIfNeeded(); } catch {}
        }
      }, 2200);
      healTimer.unref?.();
    }
    if (!opts.dbPath && process.env.CROSSMEM_NO_AUTO_VECTOR !== '1') {
      const vecBootTimer = setTimeout(() => {
        if (closing) return;
        maybeAutoBootstrapDefaultOnnxVectors(webuiHandle.db, loadConfig(), {
          patchConfigFn: patchConfig,
          loadConfigFn: loadConfig,
          onReady: () => { try { cardVectors?.refresh(); } catch {} },
        }).catch(() => {});
      }, 4000);
      vecBootTimer.unref?.();
    }
    const reportPollTimer = setTimeout(() => {
      if (closing) return;
      checkSubmittedBugReportsStatus({ cfg: loadConfig() }).catch(() => {});
    }, 9000);
    reportPollTimer.unref?.();
  }

  // Self-healing Codex Desktop auto-attach: if Codex is already running with CDP (e.g. daemon respawned),
  // automatically re-attach the CrossMem Topbar without requiring the user to re-click the shortcut.
  if (opts.disableCodexAutoAttach !== true && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && !process.env.CROSSMEM_HOME) {
    codexAutoProbeTimer = setTimeout(async () => {
      if (closing || codexSession || codexAttachJob) return;
      try {
        const found = await probeCodexCdp(DEFAULT_CODEX_CDP_PORT);
        if (found && !closing && !codexSession && !codexAttachJob) {
          const attached = await attachOrLaunchCodexSession(webuiHandle.db, webuiHandle.dbPath, DEFAULT_CODEX_CDP_PORT, { attachOnly: true });
          if (attached?.ok) {
            log(`[CrossMem Core] Auto-attached Topbar to running Codex CDP on 127.0.0.1:${DEFAULT_CODEX_CDP_PORT}.`);
          }
        }
      } catch {}
    }, 1200);
    codexAutoProbeTimer.unref?.();
  }

  // Zero-idle / Multi-IDE auto-shutdown watchdog:
  // Keeps daemon alive while ANY IDE lease (AntiGravity/Codex/Claude), Codex CDP session,
  // Web UI SSE tab, or recent HTTP traffic is active; exits cleanly after idleGraceMs when ALL close!
  if (autoShutdown) {
    idleWatchdogTimer = setInterval(() => {
      if (closing) return;
      pruneDeadLeases();
      const now = Date.now();
      const codexAlive = isCodexSessionConnected();
      const opencodeAlive = isOpenCodeSessionConnected();
      const sseCount = typeof webuiHandle?.getSseClientCount === 'function' ? webuiHandle.getSseClientCount() : 0;
      // Let submitted work finish even if a view detaches or the last client closes.
      if (resident || leases.size > 0 || codexAttachJob || codexAlive || opencodeAlive || sseCount > 0 || contextSse.size > 0 ||
          hasActiveCompactJobs() || hasPendingCliWork()) {
        lastActiveAt = now;
        return;
      }
      const lastHttpAt = typeof webuiHandle?.getLastHttpActivityAt === 'function' ? webuiHandle.getLastHttpActivityAt() : 0;
      const effectiveLastActiveAt = Math.max(lastActiveAt, lastHttpAt);
      const idleMs = now - effectiveLastActiveAt;
      if (idleMs >= idleGraceMs) {
        log(`[CrossMem Core] No active IDE leases, Codex CDP sessions, or Web UI clients for ${Math.round(idleMs / 1000)}s — shutting down cleanly.`);
        void shutdown();
      }
    }, watchdogIntervalMs);
    idleWatchdogTimer.unref?.();
  }

  // Self-healing runtime resource watchdog (60s telemetry snapshot, stale temp cleanup,
  // safe RSS pressure relief via WAL PASSIVE + shrink_memory + idle ONNX unload, dead-parent helper reaper).
  const resourceWatchdogMs = Math.max(500, Number(opts.resourceWatchdogIntervalMs ?? DEFAULT_RESOURCE_WATCHDOG_MS));
  if (opts.disableResourceWatchdog !== true) {
    void runResourceWatchdogTick().catch(() => {});
    resourceWatchdogTimer = setInterval(() => {
      void runResourceWatchdogTick().catch(() => {});
    }, resourceWatchdogMs);
    resourceWatchdogTimer.unref?.();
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

  // Smart Activity + Idle + Model-Quality "Sleep / Auto-Dream" memory consolidation.
  // Checks every 5 min, NEVER runs on cold start or while actively working, runs fast CPU Phase 1 (~140ms, 0 tokens)
  // only after >=5 changed cards & >=10m idle, and runs opt-in Deep LLM only when autoSleepDeep=true, >=8 changed cards,
  // >=20m idle, and the active engine passes quality & CLI-quota guardrails.
  let sleepConsolidationTimer = null;
  let sleepRunning = false;
  if (opts.disableSleepConsolidation !== true && process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && !opts.dbPath) {
    sleepConsolidationTimer = setInterval(async () => {
      if (closing || sleepRunning || hasActiveCompactJobs() || hasPendingCliWork()) return;
      const locksDir = getPaths().locksDir;
      const lastHttpAt = typeof webuiHandle?.getLastHttpActivityAt === 'function' ? webuiHandle.getLastHttpActivityAt() : 0;
      const effectiveLastActiveAt = Math.max(lastActiveAt, lastHttpAt);
      const cfg = loadConfig();
      const gate = evaluateIdleConsolidation(webuiHandle.db, cfg, {
        locksDir,
        daemonStartedAt: startedAt,
        lastActivityAt: effectiveLastActiveAt,
      });
      if (!gate.runPhase1 && !gate.runDeep) return;
      sleepRunning = true;
      try {
        if (gate.runDeep) {
          const plan = await planDeepConsolidation(webuiHandle.db, cfg, {
            deep: true,
            maxBatches: 1,
            locksDir,
          });
          if (plan?.ok && plan.deepUsed && Array.isArray(plan.actions) && plan.actions.length > 0) {
            const applied = applyConsolidationPlan(webuiHandle.db, cfg, { actions: plan.actions });
            recordConsolidationRun(locksDir, { ...applied, auditedTopicIds: plan.auditedTopicIds, stats: plan.stats }, { deep: true });
            if (applied.appliedCount > 0) {
              try { cardVectors?.schedule(); } catch {}
              try { webuiHandle?.broadcastEvent?.('chronicle_change', { source: 'sleep_consolidation' }); } catch {}
              log(`[CrossMem Core] Idle Deep Sleep (${plan.llmModel || 'llm'}): applied ${applied.appliedCount} cleanups (run ${applied.runId}, undoable).`);
            }
          } else {
            recordConsolidationRun(locksDir, plan || {}, { deep: Boolean(plan?.deepUsed) });
          }
        } else if (gate.runPhase1) {
          const report = runChronicleConsolidation(webuiHandle.db, cfg, { dryRun: false });
          recordConsolidationRun(locksDir, report);
          if (report.changed) {
            try { cardVectors?.schedule(); } catch {}
            try { webuiHandle?.broadcastEvent?.('chronicle_change', { source: 'sleep_consolidation' }); } catch {}
            log(`[CrossMem Core] Sleep consolidation: archived ${report.stats.archivedStaleHandoffs} stale handoffs, reconciled ${report.stats.reconciledSuperseded} superseded, merged ${report.stats.mergedExactDuplicates} exact duplicates.`);
          }
        }
      } catch {} finally {
        sleepRunning = false;
      }
    }, 5 * 60_000);
    sleepConsolidationTimer.unref?.();
  }

  async function shutdown() {
    if (closing) return;
    closing = true;
    unregisterCodexHealth();
    contextSse.close();
    if (initialUpdateTimer) clearTimeout(initialUpdateTimer);
    if (bgUpdateTimer) clearInterval(bgUpdateTimer);
    if (idleWatchdogTimer) clearInterval(idleWatchdogTimer);
    if (resourceWatchdogTimer) clearInterval(resourceWatchdogTimer);
    if (codexAutoProbeTimer) clearTimeout(codexAutoProbeTimer);
    if (sleepConsolidationTimer) clearInterval(sleepConsolidationTimer);
    try { kbWatcher?.close?.(); } catch {}
    cardVectors?.stop();
    await chronicleWatcher?.stop();
    chronicleWatcher = null;
    kbWatcher = null;
    leases.clear();
    try { codexSession?.stop?.(); } catch {}
    codexSession = null;
    try { opencodeSession?.stop?.(); } catch {}
    opencodeSession = null;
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
