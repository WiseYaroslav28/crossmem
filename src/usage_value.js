import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSetting, setSetting } from './settings_store.js';

export const USAGE_VALUE_KEY = 'usage_value_stats';
export const STAR_FAST_TRACK_MIN_AGE_MS = 18 * 60 * 60 * 1000;
export const STAR_STANDARD_MIN_AGE_MS = 72 * 60 * 60 * 1000;
export const STAR_MAX_CADENCE_AGE_MS = 5 * 24 * 60 * 60 * 1000;

function todayKey(now = Date.now()) {
  try {
    return new Date(now).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

export function normalizeUsageValueStats(raw = {}) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const searchCount = Math.max(0, Math.floor(Number(s.searchCount || 0)));
  const searchTotalMs = Math.max(0, Math.floor(Number(s.searchTotalMs || 0)));
  const avgSearchMs = searchCount > 0 && searchTotalMs > 0
    ? Math.max(1, Math.min(999, Math.round(searchTotalMs / searchCount)))
    : Math.max(0, Math.floor(Number(s.avgSearchMs || 0)));
  const activeDays = Array.isArray(s.activeDays)
    ? [...new Set(s.activeDays.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(-60)
    : [];
  return {
    searchCount,
    searchTotalMs,
    avgSearchMs,
    agentMcpCalls: Math.max(0, Math.floor(Number(s.agentMcpCalls || 0))),
    hookInjections: Math.max(0, Math.floor(Number(s.hookInjections || 0))),
    cardsUpdated: Math.max(0, Math.floor(Number(s.cardsUpdated || 0))),
    compactions: Math.max(0, Math.floor(Number(s.compactions || 0))),
    bookmarksSaved: Math.max(0, Math.floor(Number(s.bookmarksSaved || 0))),
    activeDays,
    firstActiveAt: Math.max(0, Math.floor(Number(s.firstActiveAt || 0))),
    lastActiveAt: Math.max(0, Math.floor(Number(s.lastActiveAt || 0))),
  };
}

export function readUsageValueStats(dbOrOpts) {
  try {
    const raw = getSetting(dbOrOpts, 'global', USAGE_VALUE_KEY, null);
    return normalizeUsageValueStats(raw);
  } catch {
    return normalizeUsageValueStats({});
  }
}

export function recordUsageEvent(dbOrOpts, kind, meta = {}) {
  try {
    const now = Number(meta.now || Date.now());
    const cur = readUsageValueStats(dbOrOpts);
    const inc = Math.max(1, Math.floor(Number(meta.count || 1)));
    if (kind === 'search') {
      cur.searchCount += inc;
      const ms = Number(meta.elapsedMs || 0);
      if (Number.isFinite(ms) && ms > 0) {
        cur.searchTotalMs += Math.round(Math.min(5000, ms));
      }
    } else if (kind === 'agent_mcp') {
      cur.agentMcpCalls += inc;
      if (meta.alsoSearch) {
        cur.searchCount += 1;
        const ms = Number(meta.elapsedMs || 0);
        if (Number.isFinite(ms) && ms > 0) cur.searchTotalMs += Math.round(Math.min(5000, ms));
      }
    } else if (kind === 'hook_inject') {
      cur.hookInjections += inc;
    } else if (kind === 'card') {
      cur.cardsUpdated += inc;
    } else if (kind === 'compaction') {
      cur.compactions += inc;
    } else if (kind === 'bookmark') {
      cur.bookmarksSaved += inc;
    } else {
      return cur;
    }
    if (!cur.firstActiveAt) cur.firstActiveAt = now;
    cur.lastActiveAt = now;
    const day = todayKey(now);
    if (day && !cur.activeDays.includes(day)) {
      cur.activeDays = [...cur.activeDays, day].sort().slice(-60);
    }
    const next = normalizeUsageValueStats(cur);
    setSetting(dbOrOpts, 'global', USAGE_VALUE_KEY, next);
    return next;
  } catch {
    return normalizeUsageValueStats({});
  }
}

function isRunningUnderNodeTest() {
  return Boolean(
    process.env.CROSSMEM_HOME
    || process.env.NODE_TEST_CONTEXT
    || process.argv.includes('--test')
    || process.execArgv.includes('--test')
  );
}

export function isGlobalStarPromptDone({ cfg = null, uiPrefs = null, db = null } = {}) {
  if (uiPrefs?.starPromptDone === true || cfg?.ui?.starPromptDone === true) return true;
  if (cfg?.profiles && typeof cfg.profiles === 'object') {
    for (const p of Object.values(cfg.profiles)) {
      if (p?.ui?.starPromptDone === true) return true;
    }
  }
  if (db) {
    try {
      if (getSetting(db, 'global', 'star_prompt_done', false) === true) return true;
      const agyTk = getSetting(db, 'ide:antigravity', 'toolkitSettings', null);
      if (agyTk && typeof agyTk === 'object' && agyTk.starPromptDone === true) return true;
    } catch {}
  }
  if (!isRunningUnderNodeTest()) {
    try {
      const agySettingsPath = path.join(os.homedir(), '.antigravity-features-v2', 'settings.json');
      if (fs.existsSync(agySettingsPath)) {
        const parsed = JSON.parse(fs.readFileSync(agySettingsPath, 'utf8'));
        if (parsed?.toolkitSettings?.starPromptDone === true) return true;
      }
    } catch {}
  }
  return false;
}

/**
 * Evaluates whether the user has accumulated enough real value to see the
 * personalized GitHub Star prompt (never shown while unconfigured or unused!).
 */
export function evaluateStarPromptEligibility({
  stats = {},
  uiPrefs = {},
  cfg = null,
  db = null,
  hasAiProvider = false,
  vectorEnabled = false,
  wizardCompleted = false,
  dbStats = {},
  hostSource = '',
  now = Date.now(),
} = {}) {
  const norm = normalizeUsageValueStats(stats);
  const done = isGlobalStarPromptDone({ cfg, uiPrefs, db });
  const firstSeen = Number(uiPrefs?.firstSeenAt || norm.firstActiveAt || 0);
  const ageMs = firstSeen > 0 ? Math.max(0, now - firstSeen) : 0;
  const dbCards = Math.max(0, Math.floor(Number(dbStats?.chronicleTopics ?? dbStats?.topics ?? 0)));
  const effectiveCards = Math.max(norm.cardsUpdated, dbCards);
  const configured = Boolean(wizardCompleted || vectorEnabled || hasAiProvider || effectiveCards > 0);

  const score = (
    norm.searchCount * 2
    + norm.agentMcpCalls * 2
    + norm.hookInjections * 1
    + Math.min(30, effectiveCards) * 3
    + norm.compactions * 5
    + norm.bookmarksSaved * 2
  );
  const totalEvents = (
    norm.searchCount
    + norm.agentMcpCalls
    + norm.hookInjections
    + norm.cardsUpdated
    + norm.compactions
    + norm.bookmarksSaved
  );
  const activeDaysCount = norm.activeDays.length;

  let due = false;
  let triggerReason = 'not_ready';
  if (done) {
    triggerReason = 'already_done';
  } else if (!configured) {
    triggerReason = 'unconfigured';
  } else if (firstSeen <= 0) {
    triggerReason = 'no_first_seen';
  } else {
    // 1. Power-user fast track: heavy activity across Day 1->2 (>=18h and >=2 active days or score >= 60)
    const heavyDayTwo = ageMs >= STAR_FAST_TRACK_MIN_AGE_MS
      && score >= 45
      && totalEvents >= 12
      && (activeDaysCount >= 2 || score >= 60);
    // 2. Active regular user (3..5 days): critical mass of real feature usage
    const activeStandard = ageMs >= STAR_STANDARD_MIN_AGE_MS
      && score >= 24
      && (totalEvents >= 8 || effectiveCards >= 8);
    // 3. Steady user by Day 5+ (120h): moderate real usage accumulated (rare/zero users stay unbothered!)
    const steadyFiveDay = ageMs >= STAR_MAX_CADENCE_AGE_MS
      && score >= 16
      && (totalEvents >= 5 || effectiveCards >= 5);

    if (heavyDayTwo) {
      due = true;
      triggerReason = 'power_user_day2';
    } else if (activeStandard) {
      due = true;
      triggerReason = 'active_critical_mass';
    } else if (steadyFiveDay) {
      due = true;
      triggerReason = 'steady_day5';
    } else {
      triggerReason = 'awaiting_usage';
    }
  }

  const bothRepos = String(hostSource || '').trim().toLowerCase() === 'agy';
  return {
    due,
    alreadyDone: done,
    triggerReason,
    configured,
    score,
    totalEvents,
    activeDaysCount,
    ageHours: Math.round(ageMs / 3600000),
    bothRepos,
    repos: bothRepos
      ? [
          { id: 'antigravity-features-v2', label: 'AntiGravity Features', url: 'https://github.com/WiseYaroslav28/antigravity-features-v2' },
          { id: 'crossmem', label: 'CrossMem', url: 'https://github.com/WiseYaroslav28/crossmem' },
        ]
      : [
          { id: 'crossmem', label: 'CrossMem', url: 'https://github.com/WiseYaroslav28/crossmem' },
        ],
    receipt: {
      searchCount: norm.searchCount,
      avgSearchMs: norm.avgSearchMs || (norm.searchCount > 0 ? 18 : 0),
      agentMcpCalls: norm.agentMcpCalls,
      hookInjections: norm.hookInjections,
      cardsCount: effectiveCards,
      compactions: norm.compactions,
      bookmarksSaved: norm.bookmarksSaved,
    },
  };
}
