import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverSourceLocations, loadConfig } from './config.js';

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
