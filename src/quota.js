import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { discoverSourceLocations, loadConfig, resolveCodexHome } from './config.js';
import { isCliAuthErrorMessage, recordCliAuthStatus } from './cli_pool.js';
import { readOpencodeContextUsage } from './parsers/opencode.js';
import { resolveCodexCliExecutable } from './setup.js';

function formatCountdown(resetsAtSec, nowMs = Date.now()) {
  const tsMs = Number(resetsAtSec || 0) > 1e12 ? Number(resetsAtSec) : Number(resetsAtSec || 0) * 1000;
  if (!tsMs || tsMs <= nowMs) return '';
  const diffMin = Math.max(1, Math.round((tsMs - nowMs) / 60_000));
  const days = Math.floor(diffMin / (60 * 24));
  const hours = Math.floor((diffMin % (60 * 24)) / 60);
  const mins = diffMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function normalizeRateWindow(win, nowMs = Date.now()) {
  if (!win || typeof win !== 'object') return null;
  const windowMinutes = Math.max(0, Number(win.window_minutes || win.windowMinutes || win.windowDurationMins || 0));
  const usedPercent = Math.max(0, Math.min(100, Math.round(Number(win.used_percent ?? win.usedPercent ?? 0))));
  const remainingPercent = Math.max(0, 100 - usedPercent);
  const resetsAtRaw = Number(win.resets_at ?? win.resetsAt ?? 0);
  const resetsAtMs = resetsAtRaw > 1e12 ? resetsAtRaw : (resetsAtRaw > 0 ? resetsAtRaw * 1000 : 0);
  const windowMs = windowMinutes * 60_000;
  let timeRemainingPercent = 100;
  if (resetsAtMs > nowMs && windowMs > 0) {
    timeRemainingPercent = Math.max(2, Math.min(100, Math.round(((resetsAtMs - nowMs) / windowMs) * 100)));
  } else if (resetsAtMs > 0 && resetsAtMs <= nowMs) {
    timeRemainingPercent = 0;
  }
  let kind = 'custom';
  let shortLabel = `${windowMinutes}m`;
  if (windowMinutes >= 240 && windowMinutes <= 360) {
    kind = '5h';
    shortLabel = '5h';
  } else if (windowMinutes >= 9000 && windowMinutes <= 11520) {
    kind = '1w';
    shortLabel = '1w';
  } else if (windowMinutes >= 1300 && windowMinutes <= 1600) {
    kind = '24h';
    shortLabel = '24h';
  }
  return {
    kind,
    shortLabel,
    windowMinutes,
    usedPercent,
    remainingPercent,
    timeRemainingPercent,
    resetsAtMs,
    resetsAtIso: resetsAtMs ? new Date(resetsAtMs).toISOString() : '',
    resetsIn: formatCountdown(resetsAtMs, nowMs),
  };
}

let _codexQuotaCache = { home: '', ts: 0, val: null };
const _codexRpcCache = new Map();
const _codexRpcInFlight = new Map();
const RPC_TTL_MS = 180_000;
const RPC_FORCE_COOLDOWN_MS = 12_000;
const RPC_FAIL_BACKOFF_MS = 45_000;
const quotaFileLimit = 40;

export function resetCodexQuotaCacheForTests() {
  _codexQuotaCache = { home: '', ts: 0, val: null };
  _codexRpcCache.clear();
  _codexRpcInFlight.clear();
}

function emptyCodexQuota() {
  return {
    ok: false,
    available: false,
    source: 'codex',
    planType: '',
    windows: [],
    primary: null,
    secondary: null,
    fiveHour: null,
    weekly: null,
    credits: null,
    updatedAt: '',
  };
}

function buildCodexQuotaSnapshot(rl, nowMs, updatedIso, quotaSource = 'rollout') {
  if (!rl || typeof rl !== 'object') return emptyCodexQuota();
  const primary = normalizeRateWindow(rl.primary, nowMs);
  const secondary = normalizeRateWindow(rl.secondary, nowMs);
  const windows = [primary, secondary].filter(Boolean);
  if (!windows.length) return emptyCodexQuota();
  const fiveHour = windows.find((w) => w.kind === '5h') || null;
  const weekly = windows.find((w) => w.kind === '1w') || null;
  const rawCredits = rl.credits && typeof rl.credits === 'object' ? rl.credits : null;
  return {
    ok: true,
    available: true,
    source: 'codex',
    quotaSource,
    limitId: String(rl.limit_id || rl.limitId || 'codex'),
    planType: String(rl.plan_type || rl.planType || ''),
    windows,
    primary,
    secondary,
    fiveHour,
    weekly,
    credits: rawCredits
      ? {
          hasCredits: Boolean(rawCredits.has_credits ?? rawCredits.hasCredits),
          unlimited: Boolean(rawCredits.unlimited),
          balance: String(rawCredits.balance ?? '0'),
        }
      : null,
    updatedAt: updatedIso || new Date(nowMs).toISOString(),
  };
}

function extractRpcRateLimits(result) {
  if (!result || typeof result !== 'object') return null;
  const direct = result.rateLimits || result.rate_limits;
  if (direct && typeof direct === 'object' && (direct.primary || direct.secondary)) return direct;
  const byId = result.rateLimitsByLimitId || result.rate_limits_by_limit_id;
  if (byId && typeof byId === 'object') {
    if (byId.codex && (byId.codex.primary || byId.codex.secondary)) return byId.codex;
    for (const item of Object.values(byId)) {
      if (item && typeof item === 'object' && (item.primary || item.secondary)) return item;
    }
  }
  return null;
}

function pickFresherCodexQuota(rolloutVal, rpcEntry, nowMs = Date.now()) {
  if (!rpcEntry?.rl) {
    if (rpcEntry?.authRequired && !rolloutVal?.available) {
      return { ...rolloutVal, reason: 'codex_sign_in_required', lastError: rpcEntry.error || 'Codex CLI sign-in required' };
    }
    return rolloutVal;
  }
  const rpcVal = buildCodexQuotaSnapshot(rpcEntry.rl, nowMs, new Date(rpcEntry.fetchedAtMs).toISOString(), 'live_rpc');
  if (!rpcVal.available) return rolloutVal;
  if (!rolloutVal?.available) return rpcVal;
  const rolloutTs = Date.parse(rolloutVal.updatedAt || '') || 0;
  const rpcTs = Number(rpcEntry.fetchedAtMs || 0);
  // Live RPC is queried directly from Codex's backend after the last chat message,
  // so it reflects weekly/5h resets and plan changes immediately before sending a prompt.
  // Once the user sends a newer prompt, rolloutTs > rpcTs wins automatically.
  return rpcTs >= rolloutTs ? rpcVal : rolloutVal;
}

function canRunCodexQuotaRpc(codexHome, opts = {}) {
  if (typeof opts.rpcProbe === 'function') return true;
  if (opts.allowLiveRpc === false || process.env.CROSSMEM_DISABLE_CODEX_QUOTA_RPC === '1') return false;
  if (!codexHome) return false;
  return fs.existsSync(path.join(codexHome, 'auth.json')) || fs.existsSync(path.join(codexHome, 'config.toml'));
}

async function queryCodexRateLimitsRpc(codexBinInfo, codexHome, timeoutMs = 4500) {
  return new Promise((resolve) => {
    let result, killTimer, closeTimer;
    let child = null;
    const complete = () => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      clearTimeout(closeTimer);
      resolve(result);
    };
    const finish = (val) => {
      if (result) return;
      result = val;
      clearTimeout(timer);
      if (!child) return complete();
      killTimer = setTimeout(() => {
        closeTimer = setTimeout(() => {
          for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe?.destroy();
          child.unref?.();
          complete();
        }, 500);
        if (child.exitCode == null && child.signalCode == null && !child.killed) {
          try { child.kill('SIGKILL'); } catch {}
        }
      }, 200);
      try { child.stdin?.end(); } catch {}
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'timeout', rl: null }), Math.max(1000, timeoutMs));
    try {
      const env = {
        ...process.env,
        CROSSMEM_INTERNAL_CALL: '1',
        CROSSMEM_CLI_CHILD: '1',
        CROSSMEM_NO_AUTO_SYNC: '1',
        CROSSMEM_NO_DAEMON: '1',
      };
      if (codexHome) env.CODEX_HOME = codexHome;
      const args = [...(codexBinInfo.prefixArgs || []), 'app-server'];
      const isCmd = process.platform === 'win32' && /\.cmd$/i.test(codexBinInfo.bin);
      child = spawn(codexBinInfo.bin, args, {
        env,
        windowsHide: true,
        shell: isCmd,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let buf = '';
      let initializedSent = false;
      child.on('error', (err) => finish({ ok: false, error: err?.message || String(err), rl: null }));
      child.stdin.on('error', () => finish({ ok: false, error: 'stdin-error', rl: null }));
      child.stdout.on('error', () => finish({ ok: false, error: 'stdout-error', rl: null }));
      child.stderr.on('error', () => finish({ ok: false, error: 'stderr-error', rl: null }));
      child.once('close', () => {
        result ??= { ok: false, error: 'closed', rl: null };
        complete();
      });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        if (result) return;
        if (buf.length + chunk.length > 2 * 1024 * 1024) return finish({ ok: false, error: 'too-large', rl: null });
        buf += chunk;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const ln = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!ln) continue;
          try {
            const msg = JSON.parse(ln);
            if (msg.id === 1 && !initializedSent) {
              initializedSent = true;
              child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n');
              child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read', params: {} }) + '\n');
            } else if (msg.id === 2) {
              const rl = extractRpcRateLimits(msg.result);
              finish({ ok: Boolean(rl), rl, error: msg.error?.message || '' });
              return;
            }
          } catch {}
        }
      });
      child.stdin.write(JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'crossmem-quota', version: '1.0' }, capabilities: { experimentalApi: true } },
      }) + '\n');
    } catch (err) {
      finish({ ok: false, error: err?.message || String(err), rl: null });
    }
  });
}

async function fetchCodexRateLimitsRpc(codexHome, opts = {}) {
  const existing = _codexRpcInFlight.get(codexHome);
  if (existing) return existing;
  const run = (async () => {
    try {
      let rpc;
      if (typeof opts.rpcProbe === 'function') {
        rpc = await opts.rpcProbe(codexHome);
      } else {
        const bin = resolveCodexCliExecutable(opts.codexBin || '');
        if (!bin?.found || !bin.bin) {
          const prev = _codexRpcCache.get(codexHome);
          _codexRpcCache.set(codexHome, { ...(prev || {}), failTs: Date.now() });
          return null;
        }
        rpc = await queryCodexRateLimitsRpc(bin, codexHome, Number(opts.timeoutMs || 4500));
      }
      const rl = rpc?.rl ? rpc.rl : extractRpcRateLimits(rpc?.result || rpc);
      if (rl && (rl.primary || rl.secondary)) {
        const fetchedAtMs = Date.now();
        const entry = { rl, fetchedAtMs, failTs: 0, authRequired: false, error: '' };
        _codexRpcCache.set(codexHome, entry);
        recordCliAuthStatus('codex', true);
        return entry;
      }
      const rpcErr = String(rpc?.error || '');
      const authRequired = isCliAuthErrorMessage(rpcErr);
      if (authRequired) recordCliAuthStatus('codex', false, rpcErr);
      const prev = _codexRpcCache.get(codexHome);
      _codexRpcCache.set(codexHome, { ...(prev || {}), failTs: Date.now(), authRequired, error: rpcErr });
      return null;
    } catch {
      const prev = _codexRpcCache.get(codexHome);
      _codexRpcCache.set(codexHome, { ...(prev || {}), failTs: Date.now() });
      return null;
    } finally {
      _codexRpcInFlight.delete(codexHome);
    }
  })();
  _codexRpcInFlight.set(codexHome, run);
  return run;
}

// Use the native time index as a candidate list, never as the actual quota.
// The active thread can still carry yesterday's updated_at while it streams.
function nativeRolloutPaths(home, sessionUid) {
  let db;
  try {
    const state = fs.readdirSync(home).filter(name => /^state_\d+\.sqlite$/.test(name))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
    if (!state) return [];
    db = new DatabaseSync(path.join(home, state), { readOnly: true });
    const fields = new Set(db.prepare('PRAGMA table_info(threads)').all().map(row => row.name));
    const order = ['updated_at_ms', 'updated_at', 'recency_at_ms'].filter(key => fields.has(key)).join(' DESC, ');
    if (!order || !fields.has('rollout_path')) return [];
    const rows = db.prepare("SELECT rollout_path FROM threads WHERE rollout_path <> '' ORDER BY " + order + ' DESC LIMIT ?').all(quotaFileLimit);
    if (fields.has('id') && /^codex:[\w-]+$/.test(sessionUid)) {
      const active = db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(sessionUid.slice(6));
      if (active) rows.unshift(active);
    }
    return rows.map(row => row.rollout_path);
  } catch { return []; }
  finally { db?.close(); }
}

function indexedRollouts(home, sessionsDir, sessionUid, nowMs) {
  const paths = nativeRolloutPaths(home, sessionUid);
  if (!paths.length) return [];
  const files = new Map();
  const dirs = new Map();
  const inside = (base, candidate) => {
    const rel = path.relative(base, candidate);
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
  };
  // Copied profiles may still refer to another machine, account or archive.
  // Reject foreign paths before stat, including a link escaping sessions/.
  let root;
  try { root = fs.realpathSync.native(sessionsDir); } catch { return []; }
  function validDirectory(dir) {
    if (!inside(sessionsDir, dir)) return false;
    if (!dirs.has(dir)) {
      try { dirs.set(dir, inside(root, fs.realpathSync.native(dir))); }
      catch { dirs.set(dir, false); }
    }
    return dirs.get(dir);
  }
  function add(raw) {
    if (typeof raw !== 'string' || !raw.endsWith('.jsonl') || !path.isAbsolute(raw)) return;
    const fp = path.resolve(process.platform === 'win32' ? raw.replace(/^\\\\\?\\(?=[A-Z]:\\)/i, '') : raw);
    if (files.has(fp) || !validDirectory(path.dirname(fp))) return;
    try {
      const st = fs.lstatSync(fp);
      if (st.isFile() && st.size > 0) files.set(fp, { fp, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size });
    } catch {}
  }
  for (const file of paths) add(file);
  if (!files.size) return [];
  // Keep a fresher file discovered by a manual scan even if the thread
  // index has not caught up yet. It is revalidated like all other paths.
  if (_codexQuotaCache.home === home) add(_codexQuotaCache.winner);

  // A rollout or a continuation can be created before its SQLite row.
  // Include today's folder and direct siblings of the active/recent rollout.
  const today = new Date(nowMs);
  const pad = n => String(n).padStart(2, '0');
  const day = path.join(sessionsDir, String(today.getFullYear()), pad(today.getMonth() + 1), pad(today.getDate()));
  const recent = [...files.values()].sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const dir of new Set([day, path.dirname(files.keys().next().value), path.dirname(recent[0].fp)])) {
    if (!validDirectory(dir)) continue;
    try {
      for (const name of fs.readdirSync(dir)) if (name.endsWith('.jsonl')) add(path.join(dir, name));
    } catch {}
  }
  return [...files.values()].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, quotaFileLimit);
}

function collectRecentRollouts(sessionsDir) {
  const out = [];
  const walk = (dir, depth = 0) => {
    if (depth > 4 || !fs.existsSync(dir)) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(fp, depth + 1);
      } else if (ent.isFile() && ent.name.endsWith('.jsonl')) {
        try {
          const st = fs.statSync(fp);
          if (st.size > 0) out.push({ fp, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size });
        } catch {}
      }
    }
  };
  walk(sessionsDir, 0);
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out.slice(0, quotaFileLimit);
}

function readTailRateLimitsFromRollout(filePath, fileSize) {
  let fd = null;
  try {
    const chunk = Math.min(fileSize, 262_144);
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(chunk);
    if (fs.readSync(fd, buf, 0, chunk, Math.max(0, fileSize - chunk)) !== chunk) return undefined;
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!line || !line.includes('rate_limits')) continue;
      try {
        const obj = JSON.parse(line);
        const rl = obj?.payload?.rate_limits || obj?.rate_limits;
        if (rl && typeof rl === 'object' && (rl.primary || rl.secondary)) {
          const evTsRaw = obj?.timestamp || obj?.payload?.timestamp || '';
          const parsedTs = evTsRaw ? Date.parse(String(evTsRaw)) : NaN;
          return {
            rl,
            evTsMs: Number.isFinite(parsedTs) ? parsedTs : 0,
            evTsIso: Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : '',
          };
        }
      } catch {}
    }
  } catch { return undefined; } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return null;
}

/**
 * Reads live Codex Desktop rate limits (5h &/or 1w weekly windows + plan type + reset countdown)
 * strictly from local rollout JSONL telemetry (0 network/API calls to OpenAI!).
 */
export function readCodexLiveQuota(cfg = null, opts = {}) {
  const codexHome = path.resolve(opts.codexHome || resolveCodexHome(cfg || loadConfig()));
  const sessionsDir = path.join(codexHome, 'sessions');

  const empty = emptyCodexQuota();
  const nowMs = Date.now();
  const rpcEntry = _codexRpcCache.get(codexHome);

  if (!fs.existsSync(sessionsDir)) return pickFresherCodexQuota(empty, rpcEntry, nowMs);
  if (!opts.force && _codexQuotaCache.home === codexHome && _codexQuotaCache.sessionUid === opts.sessionUid
      && (nowMs - _codexQuotaCache.ts) < 4000 && _codexQuotaCache.val) {
    return pickFresherCodexQuota(_codexQuotaCache.val, rpcEntry, nowMs);
  }

  // Retain only extracted rate-limit records for the current candidate set.
  // Re-evaluate expiry and countdowns even when the underlying files match.
  const previous = !opts.force && _codexQuotaCache.home === codexHome ? _codexQuotaCache.tails : null;
  const tails = new Map();
  let best = null;
  function inspect(recent) {
    for (const r of recent) {
      if (tails.has(r.fp)) continue;
      const old = previous?.get(r.fp);
      const found = old?.found !== undefined && old.size === r.size && old.mtimeMs === r.mtimeMs && old.ctimeMs === r.ctimeMs
        ? old.found : readTailRateLimitsFromRollout(r.fp, r.size);
      tails.set(r.fp, { ...r, found });
      if (!found?.rl) continue;
      const rl = found.rl;
      const primary = normalizeRateWindow(rl.primary, nowMs);
      const secondary = normalizeRateWindow(rl.secondary, nowMs);
      const windows = [primary, secondary].filter(Boolean);
      if (!windows.length) continue;
      const maxResetsAtMs = Math.max(...windows.map((w) => Number(w.resetsAtMs || 0)), 0);
      const hasLiveWindow = maxResetsAtMs > nowMs;
      const evTsMs = found.evTsMs || r.mtimeMs;
      const maxUsed = Math.max(...windows.map((w) => Number(w.usedPercent || 0)), 0);

      const isBetter = !best
        || (hasLiveWindow !== best.hasLiveWindow ? hasLiveWindow : false)
        || (hasLiveWindow === best.hasLiveWindow && evTsMs > best.evTsMs)
        || (hasLiveWindow === best.hasLiveWindow && evTsMs === best.evTsMs && maxUsed > best.maxUsed);
      if (isBetter) {
        best = { fp: r.fp, rl, primary, secondary, windows, hasLiveWindow, evTsMs, maxUsed, updatedIso: found.evTsIso || new Date(r.mtimeMs).toISOString() };
      }
    }
  }

  if (!opts.force) inspect(indexedRollouts(codexHome, sessionsDir, opts.sessionUid, nowMs));
  // Manual refresh, older Codex installations and unusable/stale indexes
  // retain the original archive lookup and the same event-time tie breakers.
  if (!best?.hasLiveWindow || best.evTsMs < nowMs - 86_400_000) {
    inspect(collectRecentRollouts(sessionsDir));
  }

  if (best) {
    const val = buildCodexQuotaSnapshot(best.rl, nowMs, best.updatedIso, 'rollout');
    _codexQuotaCache = { home: codexHome, sessionUid: opts.sessionUid, winner: best.fp, tails, ts: nowMs, val };
    return pickFresherCodexQuota(val, rpcEntry, nowMs);
  }

  _codexQuotaCache = { home: codexHome, sessionUid: opts.sessionUid, tails, ts: nowMs, val: empty };
  return pickFresherCodexQuota(empty, rpcEntry, nowMs);
}

/**
 * Triggers a non-blocking background `account/rateLimits/read` RPC refresh via `codex app-server`
 * when the cached live snapshot is missing or older than RPC_TTL_MS.
 * Calls `opts.onUpdate(freshQuota)` when a newer snapshot arrives so desktop overlays can push updates immediately.
 */
export function scheduleCodexQuotaRpcRefresh(cfg = null, opts = {}) {
  const codexHome = path.resolve(opts.codexHome || resolveCodexHome(cfg || loadConfig()));
  if (!canRunCodexQuotaRpc(codexHome, opts)) return false;
  if (_codexRpcInFlight.has(codexHome)) return false;
  const nowMs = Date.now();
  const cached = _codexRpcCache.get(codexHome);
  if (!opts.force) {
    if (cached?.rl && (nowMs - Number(cached.fetchedAtMs || 0)) < RPC_TTL_MS) return false;
    if (cached?.failTs && (nowMs - Number(cached.failTs || 0)) < RPC_FAIL_BACKOFF_MS) return false;
  }
  void fetchCodexRateLimitsRpc(codexHome, opts).then((entry) => {
    if (entry?.rl && typeof opts.onUpdate === 'function') {
      const fresh = buildCodexQuotaSnapshot(entry.rl, Date.now(), new Date(entry.fetchedAtMs).toISOString(), 'live_rpc');
      if (fresh.available) opts.onUpdate(fresh);
    }
  }).catch(() => {});
  return true;
}

/**
 * Async live Codex quota reader: combines fast local rollout JSONL telemetry with
 * Codex's official `account/rateLimits/read` app-server RPC so limits update immediately
 * after resets or plan changes even before sending a chat message.
 */
export async function readCodexLiveQuotaAsync(cfg = null, opts = {}) {
  const codexHome = path.resolve(opts.codexHome || resolveCodexHome(cfg || loadConfig()));
  const rolloutVal = readCodexLiveQuota(cfg, opts);
  if (!canRunCodexQuotaRpc(codexHome, opts)) return rolloutVal;
  const nowMs = Date.now();
  const cached = _codexRpcCache.get(codexHome);
  const ageMs = cached?.rl ? (nowMs - Number(cached.fetchedAtMs || 0)) : Infinity;
  const failAgeMs = cached?.failTs ? (nowMs - Number(cached.failTs || 0)) : Infinity;
  const shouldFetch = opts.force
    ? (opts.bypassCooldown === true || ageMs >= RPC_FORCE_COOLDOWN_MS)
    : (ageMs >= RPC_TTL_MS && failAgeMs >= RPC_FAIL_BACKOFF_MS);
  if (shouldFetch) {
    await fetchCodexRateLimitsRpc(codexHome, opts);
  }
  return pickFresherCodexQuota(rolloutVal, _codexRpcCache.get(codexHome), Date.now());
}

let _opencodeSvcCache = { homeDir: '', ts: 0, val: null };
let _opencodeQuotaCache = { key: '', ts: 0, val: null };
const _opencodeLiveCtxBySession = new Map();
const OPENCODE_LIVE_CTX_TTL_MS = 30_000;

export function resetOpenCodeQuotaCacheForTests() {
  _opencodeSvcCache = { homeDir: '', ts: 0, val: null };
  _opencodeQuotaCache = { key: '', ts: 0, val: null };
  _opencodeLiveCtxBySession.clear();
}

export function getCachedOpenCodeContextUsage(sessionId = '') {
  const sid = String(sessionId || '').replace(/^opencode:/, '').trim();
  if (!sid) return null;
  const entry = _opencodeLiveCtxBySession.get(sid);
  if (!entry) return null;
  if ((Date.now() - entry.ts) >= OPENCODE_LIVE_CTX_TTL_MS) {
    _opencodeLiveCtxBySession.delete(sid);
    return null;
  }
  return entry.val;
}

export function mergeOpenCodeQuotaContextUsage(baseUsage, hostQuota) {
  const cs = hostQuota?.contextStats;
  if (!cs || !(Number(cs.contextWindow) > 0)) return baseUsage;
  const hasExact = cs.fromLiveEndpoint ? true : (cs.hasExactTokens !== false);
  const limitEstimated = cs.fromLiveEndpoint ? false : Boolean(cs.limitEstimated);
  const limitSource = String(cs.limitSource || (cs.fromLiveEndpoint ? 'opencode_live_input' : ''));
  const pct = Math.max(0, Math.min(99, Number(cs.usedPercent || 0)));
  return {
    ...(baseUsage || {}),
    available: true,
    source: 'opencode',
    model: hostQuota.model || baseUsage?.model || '',
    modelName: hostQuota.model || baseUsage?.modelName || '',
    tokensUsed: Number(cs.usedTokens || 0),
    contextLimit: Number(cs.contextWindow),
    modelWindow: Number(cs.contextWindow),
    percent: pct,
    pct,
    hasExactTokens: hasExact,
    limitEstimated,
    ...(limitSource ? { limitSource } : {}),
    ...(Number(cs.fullContextWindow) > 0 ? { fullContextWindow: Number(cs.fullContextWindow) } : {}),
    fromLiveEndpoint: Boolean(cs.fromLiveEndpoint),
    compactionTrigger: Number(cs.compactionTrigger || 0),
  };
}

function getOpenCodeLogsDirs(homeDir = os.homedir()) {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    return [path.join(appData, 'ai.opencode.desktop', 'logs')];
  }
  if (process.platform === 'darwin') {
    return [
      path.join(homeDir, 'Library', 'Logs', 'ai.opencode.desktop'),
      path.join(homeDir, 'Library', 'Application Support', 'ai.opencode.desktop', 'logs'),
    ];
  }
  return [
    path.join(homeDir, '.config', 'ai.opencode.desktop', 'logs'),
    path.join(homeDir, '.local', 'share', 'ai.opencode.desktop', 'logs'),
  ];
}

function extractLoopbackPortFromLog(logPath) {
  if (!logPath || !fs.existsSync(logPath)) return 0;
  try {
    const txt = fs.readFileSync(logPath, 'utf8');
    const matches = [...txt.matchAll(/http:\/\/(?:127\.0\.0\.1|localhost):(\d+)/g)];
    if (matches.length) {
      const p = Number(matches[matches.length - 1][1] || 0);
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    }
  } catch {}
  return 0;
}

function parseLoopbackUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if ((u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1' || u.hostname === '[::1]') && /^https?:$/.test(u.protocol)) {
      const uPort = Number(u.port || 0);
      return {
        port: (Number.isInteger(uPort) && uPort > 0 && uPort <= 65535) ? uPort : 0,
        baseUrl: `${u.protocol}//${u.host}`,
      };
    }
  } catch {}
  return null;
}

function isLocalPidAlive(pid) {
  const n = Number(pid || 0);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

/**
 * Discovers OpenCode Desktop & CLI's running local service (`http://127.0.0.1:<port>`)
 * and Basic auth password from `~/.local/state/opencode/service.json` (runtime url/port/pid)
 * and `~/.config/opencode/service.json` (password / legacy), strictly local loopback.
 */
export function discoverOpenCodeLocalService(homeDir = os.homedir(), force = false) {
  const now = Date.now();
  if (!force && _opencodeSvcCache.homeDir === homeDir && _opencodeSvcCache.val && (now - _opencodeSvcCache.ts) < 15_000) {
    return _opencodeSvcCache.val;
  }
  const isDefaultHome = path.resolve(homeDir) === path.resolve(os.homedir());
  let password = '';
  const endpoints = [];
  const pushEndpoint = (baseUrl, port, priority, pw = '') => {
    if (!baseUrl) return;
    const prev = endpoints.find((e) => e.baseUrl === baseUrl);
    if (prev) {
      if (priority < prev.priority) prev.priority = priority;
      if (!prev.port && port > 0) prev.port = port;
      if (!prev.password && pw) prev.password = pw;
      return;
    }
    endpoints.push({ baseUrl, port: port || 0, priority, password: pw || '' });
  };

  const xdgState = isDefaultHome ? String(process.env.XDG_STATE_HOME || '').trim() : '';
  const xdgConfig = isDefaultHome ? String(process.env.XDG_CONFIG_HOME || '').trim() : '';
  const svcCandidates = [
    xdgState ? path.join(xdgState, 'opencode', 'service.json') : '',
    path.join(homeDir, '.local', 'state', 'opencode', 'service.json'),
    path.join(homeDir, 'Library', 'Application Support', 'opencode', 'service.json'),
    xdgConfig ? path.join(xdgConfig, 'opencode', 'service.json') : '',
    path.join(homeDir, '.config', 'opencode', 'service.json'),
  ].filter(Boolean);

  for (const svcFile of [...new Set(svcCandidates)]) {
    try {
      if (!fs.existsSync(svcFile)) continue;
      const obj = JSON.parse(fs.readFileSync(svcFile, 'utf8') || '{}');
      const filePw = String(obj?.password || '').trim();
      if (!password && filePw) password = filePw;
      let filePort = 0;
      const rawPort = Number(obj?.port || 0);
      if (Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535) {
        filePort = rawPort;
      }
      const parsed = parseLoopbackUrl(obj?.url || obj?.baseUrl || '');
      if (parsed && !filePort && parsed.port > 0) filePort = parsed.port;
      const fileBaseUrl = parsed?.baseUrl || (filePort > 0 ? `http://127.0.0.1:${filePort}` : '');
      if (fileBaseUrl) {
        const pidNum = Number(obj?.pid || 0);
        // Priority 1: live PID runtime state; Priority 2: explicit url/port without PID; Priority 4: stale dead PID
        const prio = pidNum > 0 ? (isLocalPidAlive(pidNum) ? 1 : 4) : 2;
        pushEndpoint(fileBaseUrl, filePort, prio, filePw);
      }
    } catch {}
  }

  if (isDefaultHome) {
    const envParsed = parseLoopbackUrl(process.env.OPENCODE_SERVER_URL || process.env.OPENCODE_SERVER || '');
    if (envParsed) {
      pushEndpoint(envParsed.baseUrl, envParsed.port, 1, '');
    }
  }

  if (!endpoints.some((e) => e.priority <= 2)) {
    try {
      for (const logsDir of getOpenCodeLogsDirs(homeDir)) {
        if (!fs.existsSync(logsDir)) continue;
        let logPort = extractLoopbackPortFromLog(path.join(logsDir, 'main.log'));
        if (!logPort) {
          const dirs = fs.readdirSync(logsDir, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort()
            .reverse();
          for (const name of dirs.slice(0, 4)) {
            logPort = extractLoopbackPortFromLog(path.join(logsDir, name, 'main.log'));
            if (logPort > 0) break;
          }
        }
        if (logPort > 0) {
          pushEndpoint(`http://127.0.0.1:${logPort}`, logPort, 3, '');
          break;
        }
      }
    } catch {}
  }

  endpoints.sort((a, b) => a.priority - b.priority);
  const chosen = endpoints[0] || null;
  const effPw = chosen?.password || password;
  const val = chosen
    ? {
        ok: true,
        port: chosen.port,
        baseUrl: chosen.baseUrl,
        authHeader: effPw ? `Basic ${Buffer.from(`opencode:${effPw}`).toString('base64')}` : '',
        alternates: endpoints.slice(1).map((e) => ({
          ok: true,
          port: e.port,
          baseUrl: e.baseUrl,
          authHeader: (e.password || password)
            ? `Basic ${Buffer.from(`opencode:${e.password || password}`).toString('base64')}`
            : '',
        })),
      }
    : { ok: false, port: 0, baseUrl: '', authHeader: '', alternates: [] };
  _opencodeSvcCache = { homeDir, ts: now, val };
  return val;
}

async function fetchOpenCodeLocalJson(svc, relPath, timeoutMs = 1400) {
  if (!svc?.ok || !svc.baseUrl) return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, timeoutMs) : null;
  try {
    const headers = {};
    if (svc.authHeader) headers.Authorization = svc.authHeader;
    const r = await fetch(`${svc.baseUrl}${relPath}`, {
      headers,
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!r.ok) return null;
    return await r.json().catch(() => null);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normalizeOpenCodeUsageWindow(kind, rawWin, nowMs = Date.now()) {
  if (!rawWin || typeof rawWin !== 'object') return null;
  const rawPct = Number(rawWin.percent ?? rawWin.usedPercent ?? rawWin.used_percent);
  if (!Number.isFinite(rawPct)) return null;
  const usedPercent = Math.max(0, Math.min(100, Math.round(rawPct)));
  const remainingPercent = Math.max(0, 100 - usedPercent);
  const resetsRaw = rawWin.resetsAt ?? rawWin.resets_at ?? rawWin.resetAt ?? 0;
  let resetsAtMs = 0;
  if (typeof resetsRaw === 'string' && resetsRaw.trim()) {
    const parsed = Date.parse(resetsRaw);
    if (Number.isFinite(parsed)) resetsAtMs = parsed;
  } else {
    const n = Number(resetsRaw || 0);
    if (n > 0) resetsAtMs = n > 1e12 ? n : n * 1000;
  }
  const windowMinutes = kind === '5h' ? 300 : (kind === '1w' ? 10080 : (kind === '30d' ? 43200 : 0));
  const windowMs = windowMinutes * 60_000;
  let timeRemainingPercent = 100;
  if (resetsAtMs > nowMs && windowMs > 0) {
    timeRemainingPercent = Math.max(2, Math.min(100, Math.round(((resetsAtMs - nowMs) / windowMs) * 100)));
  } else if (resetsAtMs > 0 && resetsAtMs <= nowMs) {
    timeRemainingPercent = 0;
  }
  return {
    kind,
    shortLabel: kind,
    windowMinutes,
    usedPercent,
    remainingPercent,
    timeRemainingPercent,
    resetsAtMs,
    resetsAtIso: resetsAtMs ? new Date(resetsAtMs).toISOString() : '',
    resetsIn: formatCountdown(resetsAtMs, nowMs),
    limited: Boolean(rawWin.limited),
  };
}

/**
 * Reads live OpenCode Desktop rate limits & remaining model context window with ZERO vendor lock:
 * 1. Queries OpenCode's local `/api/experimental/usage/limits` (5h rolling, 1w weekly, 30d monthly, budgets, credits)
 * 2. Queries OpenCode's local `/api/experimental/session/:id/context/usage` (exact model window & tokens for ANY of 75+ providers)
 * 3. Falls back seamlessly to read-only `opencode.db` when CLI service is offline
 * When the active provider has no 5h/1w rate limits (e.g. free Big Pickle, Ollama, pay-per-token DeepSeek/OpenRouter/custom API),
 * transparently returns the live remaining context window (`ctx`) so the composer limit HUD is always accurate & useful.
 */
export async function readOpenCodeLiveQuota(cfg = null, opts = {}) {
  const effectiveCfg = cfg || loadConfig();
  const loc = discoverSourceLocations(effectiveCfg);
  const homeDir = opts.homeDir || os.homedir();
  const sessionId = String(opts.sessionId || '').replace(/^opencode:/, '').trim();
  const opencodeDbPath = opts.opencodeDbPath || loc?.opencode?.dbPath || '';
  const nowMs = Date.now();
  const cacheKey = `${sessionId}|${opencodeDbPath}|${opts.serviceOverride?.baseUrl || ''}`;
  if (!opts.force && _opencodeQuotaCache.key === cacheKey && (nowMs - _opencodeQuotaCache.ts) < 4000 && _opencodeQuotaCache.val) {
    return _opencodeQuotaCache.val;
  }

  let svc = opts.serviceOverride || discoverOpenCodeLocalService(homeDir, Boolean(opts.force));
  let usageResp = null;
  let ctxResp = null;
  const queryService = async (target) => {
    if (!target?.ok) return [null, null];
    const reqs = [fetchOpenCodeLocalJson(target, '/api/experimental/usage/limits')];
    if (sessionId) {
      reqs.push(fetchOpenCodeLocalJson(target, `/api/experimental/session/${encodeURIComponent(sessionId)}/context/usage`));
    }
    const [uRes, cRes] = await Promise.all(reqs);
    return [uRes || null, cRes || null];
  };
  if (svc.ok) {
    [usageResp, ctxResp] = await queryService(svc);
    if (!usageResp && !ctxResp && !opts.serviceOverride) {
      for (const alt of (Array.isArray(svc.alternates) ? svc.alternates : [])) {
        [usageResp, ctxResp] = await queryService(alt);
        if (usageResp || ctxResp) break;
      }
    }
    if (!usageResp && !ctxResp && !opts.serviceOverride) {
      // Refresh port once in case OpenCode restarted onto a new CLI port
      svc = discoverOpenCodeLocalService(homeDir, true);
      if (svc.ok) {
        [usageResp, ctxResp] = await queryService(svc);
      }
    }
  }

  // Fallback or supplement from local read-only opencode.db
  const dbCtx = opencodeDbPath
    ? readOpencodeContextUsage(opencodeDbPath, sessionId, {
        opencodeConfigDir: loc?.opencode?.configDir,
        ...(opts.homeDir ? { homeDir: opts.homeDir } : {}),
      })
    : null;
  const liveWin = ctxResp?.data?.window || null;
  const liveModelObj = liveWin?.model || null;
  const modelName = liveModelObj
    ? [liveModelObj.providerID, liveModelObj.id || liveModelObj.modelID].filter(Boolean).join('/')
    : (dbCtx?.model || '');
  const hasLiveContext = Boolean(liveWin && Number(liveWin.limit) > 0);
  const contextWindow = Number(liveWin?.limit || dbCtx?.contextWindow || 0);
  const fullContextWindow = Number(liveModelObj?.limit?.context || 0) || 0;
  const limitEstimated = hasLiveContext ? false : Boolean(dbCtx?.limitEstimated);
  const limitSource = hasLiveContext
    ? 'opencode_live_input'
    : String(dbCtx?.limitSource || (contextWindow > 0 ? 'heuristic' : ''));
  const usedTokens = Number(liveWin?.measured ?? ctxResp?.data?.estimatedTotal ?? dbCtx?.usedTokens ?? 0);
  const compactionTrigger = Number(liveWin?.compactionTrigger || 0);
  const remainingTokens = contextWindow > 0 ? Math.max(0, contextWindow - usedTokens) : 0;
  const usedCtxPct = contextWindow > 0 ? Math.min(100, Math.round((usedTokens / contextWindow) * 100)) : 0;
  const remCtxPct = Math.max(0, 100 - usedCtxPct);

  if (sessionId && hasLiveContext) {
    _opencodeLiveCtxBySession.set(sessionId, {
      ts: nowMs,
      val: {
        ok: true,
        source: 'opencode',
        model: modelName,
        usedTokens,
        contextWindow,
        ...(fullContextWindow > 0 ? { fullContextWindow } : {}),
        pct: usedCtxPct,
        compactionTrigger,
        hasExactTokens: true,
        limitEstimated: false,
        limitSource: 'opencode_live_input',
        fromLiveEndpoint: true,
      },
    });
  }

  const windows = [];
  const uData = usageResp?.data && typeof usageResp.data === 'object' ? usageResp.data : null;
  if (uData) {
    const w5 = normalizeOpenCodeUsageWindow('5h', uData.rolling, nowMs);
    const w1w = normalizeOpenCodeUsageWindow('1w', uData.weekly, nowMs);
    const w30d = normalizeOpenCodeUsageWindow('30d', uData.monthly, nowMs);
    if (w5) windows.push(w5);
    if (w1w) windows.push(w1w);
    if (w30d && windows.length < 2) windows.push(w30d);

    if (!windows.length && Array.isArray(uData.budgets) && uData.budgets.length > 0) {
      const b = uData.budgets[0];
      const lim = Number(b?.limit || 0);
      const spent = Number(b?.spent || 0);
      if (lim > 0) {
        const usedPct = Math.max(0, Math.min(100, Math.round((spent / lim) * 100)));
        const remPct = Math.max(0, 100 - usedPct);
        const resetsAtMs = b?.resetsAt ? (Date.parse(String(b.resetsAt)) || Number(b.resetsAt) || 0) : 0;
        windows.push({
          kind: 'budget',
          shortLabel: '$',
          windowMinutes: 43200,
          usedPercent: usedPct,
          remainingPercent: remPct,
          timeRemainingPercent: 100,
          resetsAtMs,
          resetsAtIso: resetsAtMs ? new Date(resetsAtMs).toISOString() : '',
          resetsIn: formatCountdown(resetsAtMs, nowMs),
          spent,
          limit: lim,
        });
      }
    }
  }

  const hasProviderRateLimits = windows.length > 0;
  // When active provider has no 5h/1w quota (e.g. free Big Pickle, Ollama, custom OpenAI-compat API),
  // display the true remaining context window limit so the composer HUD is always live & transparent!
  if (!hasProviderRateLimits && contextWindow > 0) {
    const triggerPct = compactionTrigger > 0 && contextWindow > 0
      ? Math.max(2, Math.min(100, Math.round((Math.max(0, compactionTrigger - usedTokens) / compactionTrigger) * 100)))
      : remCtxPct;
    windows.push({
      kind: 'ctx',
      shortLabel: 'ctx',
      windowMinutes: 0,
      usedPercent: usedCtxPct,
      remainingPercent: remCtxPct,
      timeRemainingPercent: triggerPct,
      resetsAtMs: 0,
      resetsAtIso: '',
      resetsIn: '',
      usedTokens,
      remainingTokens,
      contextWindow,
      compactionTrigger,
    });
  }

  const fiveHour = windows.find((w) => w.kind === '5h') || null;
  const weekly = windows.find((w) => w.kind === '1w') || null;
  const result = {
    ok: true,
    available: windows.length > 0,
    source: 'opencode',
    limitMode: hasProviderRateLimits ? 'provider_quota' : 'context_limit',
    hasProviderRateLimits,
    planType: modelName || (hasProviderRateLimits ? 'opencode' : 'free / byok'),
    model: modelName,
    windows,
    primary: windows[0] || null,
    secondary: windows[1] || null,
    fiveHour,
    weekly,
    contextStats: contextWindow > 0
      ? {
          usedTokens,
          remainingTokens,
          contextWindow,
          ...(fullContextWindow > 0 ? { fullContextWindow } : {}),
          compactionTrigger,
          usedPercent: usedCtxPct,
          remainingPercent: remCtxPct,
          hasExactTokens: hasLiveContext || dbCtx?.hasExactTokens !== false,
          limitEstimated,
          limitSource,
          fromLiveEndpoint: hasLiveContext,
          cost: Number(dbCtx?.cost || 0),
        }
      : null,
    credits: uData?.credits || null,
    updatedAt: new Date(nowMs).toISOString(),
  };

  _opencodeQuotaCache = { key: cacheKey, ts: nowMs, val: result };
  return result;
}
