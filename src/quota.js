import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverSourceLocations, loadConfig } from './config.js';
import { readOpencodeContextUsage } from './parsers/opencode.js';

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
  const windowMinutes = Math.max(0, Number(win.window_minutes || win.windowMinutes || 0));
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

let _codexQuotaCache = { home: '', sig: '', ts: 0, val: null };

function collectRecentRollouts(sessionsDir, maxFiles = 18) {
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
          if (st.size > 0) out.push({ fp, mtimeMs: st.mtimeMs, size: st.size });
        } catch {}
      }
    }
  };
  walk(sessionsDir, 0);
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out.slice(0, maxFiles);
}

function readTailRateLimitsFromRollout(filePath, fileSize) {
  let fd = null;
  try {
    const chunk = Math.min(fileSize, 262_144);
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(chunk);
    fs.readSync(fd, buf, 0, chunk, Math.max(0, fileSize - chunk));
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
  } catch {} finally {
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
  const effectiveCfg = cfg || loadConfig();
  const loc = discoverSourceLocations(effectiveCfg);
  const codexHome = opts.codexHome
    || loc?.codex?.home
    || (process.env.CODEX_HOME || '').trim()
    || path.join(os.homedir(), '.codex');
  const sessionsDir = path.join(codexHome, 'sessions');

  const empty = {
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

  if (!fs.existsSync(sessionsDir)) return empty;
  const nowMs = Date.now();
  if (!opts.force && _codexQuotaCache.home === codexHome && (nowMs - _codexQuotaCache.ts) < 4000 && _codexQuotaCache.val) {
    return _codexQuotaCache.val;
  }

  const recent = collectRecentRollouts(sessionsDir, 40);
  const sig = recent.slice(0, 12).map((r) => `${path.basename(r.fp)}:${r.size}:${Math.trunc(r.mtimeMs)}`).join('|');
  if (!opts.force && _codexQuotaCache.home === codexHome && _codexQuotaCache.sig === sig && _codexQuotaCache.val) {
    _codexQuotaCache.ts = nowMs;
    // Refresh countdown strings against current clock without re-reading disk
    const prev = _codexQuotaCache.val;
    const refreshWin = (w) => {
      if (!w) return null;
      const wMs = Number(w.windowMinutes || 0) * 60_000;
      let trp = 100;
      if (w.resetsAtMs > nowMs && wMs > 0) {
        trp = Math.max(2, Math.min(100, Math.round(((w.resetsAtMs - nowMs) / wMs) * 100)));
      } else if (w.resetsAtMs > 0 && w.resetsAtMs <= nowMs) {
        trp = 0;
      }
      return { ...w, timeRemainingPercent: trp, resetsIn: formatCountdown(w.resetsAtMs, nowMs) };
    };
    const refreshed = {
      ...prev,
      windows: prev.windows.map(refreshWin),
      primary: refreshWin(prev.primary),
      secondary: refreshWin(prev.secondary),
      fiveHour: refreshWin(prev.fiveHour),
      weekly: refreshWin(prev.weekly),
    };
    _codexQuotaCache.val = refreshed;
    return refreshed;
  }

  // Pick the TRUE freshest rate_limits event across recent rollouts by its OWN event timestamp
  // (preferring active non-expired windows over stale historical rollouts that were merely reopened in the UI!).
  let best = null;
  for (const r of recent) {
    const found = readTailRateLimitsFromRollout(r.fp, r.size);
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
      best = { rl, primary, secondary, windows, hasLiveWindow, maxResetsAtMs, evTsMs, maxUsed, updatedIso: found.evTsIso || new Date(r.mtimeMs).toISOString() };
    }
  }

  if (best) {
    const fiveHour = best.windows.find((w) => w.kind === '5h') || null;
    const weekly = best.windows.find((w) => w.kind === '1w') || null;
    const val = {
      ok: true,
      available: best.windows.length > 0,
      source: 'codex',
      limitId: String(best.rl.limit_id || 'codex'),
      planType: String(best.rl.plan_type || ''),
      windows: best.windows,
      primary: best.primary,
      secondary: best.secondary,
      fiveHour,
      weekly,
      credits: best.rl.credits && typeof best.rl.credits === 'object'
        ? {
            hasCredits: Boolean(best.rl.credits.has_credits),
            unlimited: Boolean(best.rl.credits.unlimited),
            balance: String(best.rl.credits.balance ?? '0'),
          }
        : null,
      updatedAt: best.updatedIso,
    };
    _codexQuotaCache = { home: codexHome, sig, ts: nowMs, val };
    return val;
  }

  _codexQuotaCache = { home: codexHome, sig, ts: nowMs, val: empty };
  return empty;
}

let _opencodeSvcCache = { ts: 0, val: null };
let _opencodeQuotaCache = { key: '', ts: 0, val: null };

function getOpenCodeLogsDir(homeDir = os.homedir()) {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    return path.join(appData, 'ai.opencode.desktop', 'logs');
  }
  if (process.platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'ai.opencode.desktop', 'logs');
  }
  return path.join(homeDir, '.config', 'ai.opencode.desktop', 'logs');
}

/**
 * Discovers OpenCode Desktop's running local CLI service (`http://127.0.0.1:<port>`)
 * and Basic auth password from `~/.config/opencode/service.json` (strictly local loopback).
 */
export function discoverOpenCodeLocalService(homeDir = os.homedir(), force = false) {
  const now = Date.now();
  if (!force && _opencodeSvcCache.val && (now - _opencodeSvcCache.ts) < 15_000) {
    return _opencodeSvcCache.val;
  }
  let password = '';
  try {
    const svcFile = path.join(homeDir, '.config', 'opencode', 'service.json');
    if (fs.existsSync(svcFile)) {
      const obj = JSON.parse(fs.readFileSync(svcFile, 'utf8') || '{}');
      password = String(obj?.password || '').trim();
    }
  } catch {}

  let port = 0;
  try {
    const logsDir = getOpenCodeLogsDir(homeDir);
    if (fs.existsSync(logsDir)) {
      const dirs = fs.readdirSync(logsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .reverse();
      for (const name of dirs.slice(0, 4)) {
        const mainLog = path.join(logsDir, name, 'main.log');
        if (!fs.existsSync(mainLog)) continue;
        const txt = fs.readFileSync(mainLog, 'utf8');
        const matches = [...txt.matchAll(/http:\/\/127\.0\.0\.1:(\d+)/g)];
        if (matches.length) {
          port = Number(matches[matches.length - 1][1] || 0);
          if (port > 0) break;
        }
      }
    }
  } catch {}

  const val = port > 0
    ? {
        ok: true,
        port,
        baseUrl: `http://127.0.0.1:${port}`,
        authHeader: password ? `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` : '',
      }
    : { ok: false, port: 0, baseUrl: '', authHeader: '' };
  _opencodeSvcCache = { ts: now, val };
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
  const cacheKey = `${sessionId}|${opencodeDbPath}`;
  if (!opts.force && _opencodeQuotaCache.key === cacheKey && (nowMs - _opencodeQuotaCache.ts) < 4000 && _opencodeQuotaCache.val) {
    return _opencodeQuotaCache.val;
  }

  let svc = opts.serviceOverride || discoverOpenCodeLocalService(homeDir, Boolean(opts.force));
  let usageResp = null;
  let ctxResp = null;
  if (svc.ok) {
    const reqs = [fetchOpenCodeLocalJson(svc, '/api/experimental/usage/limits')];
    if (sessionId) {
      reqs.push(fetchOpenCodeLocalJson(svc, `/api/experimental/session/${encodeURIComponent(sessionId)}/context/usage`));
    }
    const [uRes, cRes] = await Promise.all(reqs);
    usageResp = uRes;
    ctxResp = cRes || null;
    if (!usageResp && !ctxResp && !opts.serviceOverride) {
      // Refresh port once in case OpenCode restarted onto a new CLI port
      svc = discoverOpenCodeLocalService(homeDir, true);
      if (svc.ok) {
        usageResp = await fetchOpenCodeLocalJson(svc, '/api/experimental/usage/limits');
        if (sessionId) {
          ctxResp = await fetchOpenCodeLocalJson(svc, `/api/experimental/session/${encodeURIComponent(sessionId)}/context/usage`);
        }
      }
    }
  }

  // Fallback or supplement from local read-only opencode.db
  const dbCtx = opencodeDbPath ? readOpencodeContextUsage(opencodeDbPath, sessionId) : null;
  const liveWin = ctxResp?.data?.window || null;
  const liveModelObj = liveWin?.model || null;
  const modelName = liveModelObj
    ? [liveModelObj.providerID, liveModelObj.id].filter(Boolean).join('/')
    : (dbCtx?.model || '');
  const contextWindow = Number(liveWin?.limit || dbCtx?.contextWindow || 0);
  const usedTokens = Number(liveWin?.measured ?? ctxResp?.data?.estimatedTotal ?? dbCtx?.usedTokens ?? 0);
  const compactionTrigger = Number(liveWin?.compactionTrigger || 0);
  const remainingTokens = contextWindow > 0 ? Math.max(0, contextWindow - usedTokens) : 0;
  const usedCtxPct = contextWindow > 0 ? Math.min(100, Math.round((usedTokens / contextWindow) * 100)) : 0;
  const remCtxPct = Math.max(0, 100 - usedCtxPct);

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
          compactionTrigger,
          usedPercent: usedCtxPct,
          remainingPercent: remCtxPct,
          cost: Number(dbCtx?.cost || 0),
        }
      : null,
    credits: uData?.credits || null,
    updatedAt: new Date(nowMs).toISOString(),
  };

  _opencodeQuotaCache = { key: cacheKey, ts: nowMs, val: result };
  return result;
}
