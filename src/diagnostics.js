import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getOpenCodeAsarPatchStatus } from './asar_patcher.js';
import { CLI_LOGIN_COMMANDS, detectInstalledClis, getCliAuthStatus, isCliAuthErrorMessage } from './cli_pool.js';
import { getPaths, loadConfig, loadProvidersSafe, patchIdeProfile, resolveEffectiveConfig } from './config.js';
import { openDatabase } from './db.js';
import { getGeminiUsageReport, resolveTaskEngineChain } from './providers.js';
import { countRedactions, redactText } from './redactor.js';
import { IDE_CAPABILITIES, IDE_IDS, normalizeIdeId } from './ide_registry.js';
import {
  detectAntigravityFeaturesInstalled,
  detectDesktopApps,
  getAllIdeHookStatuses,
  readIdeHookHealth,
  probeCodexHooksVerification,
  syncAllIdeHooks,
  syncBundledCrossmemSkills,
} from './setup.js';
import { getCurrentCrossmemVersion } from './updater.js';
import { getVectorStatus, normalizeEmbeddingProvider, startVectorInstallAndIndex, syncVectorIndex } from './vectors.js';
import {
  isForeignOwnerId,
  resolveActiveAgyDaemonPort,
  resolveActiveCoreDaemonPort,
  resolveUserPorts,
} from './user_ports.js';

export const DEFAULT_GITHUB_REPO = 'https://github.com/WiseYaroslav28/crossmem';
export const DEFAULT_AGY_GITHUB_REPO = 'https://github.com/WiseYaroslav28/antigravity-features-v2';
export const DEFAULT_AGY_DAEMON_PORT = resolveUserPorts().agyPort;
export const DEFAULT_CORE_DAEMON_PORT = resolveUserPorts().corePort;
const CURRENT_OWNER_ID = resolveUserPorts().ownerId;
export const MAX_DIAG_LOG_LINES = 25;

// The daemon must not call its own HTTP endpoint. Scope the same health
// snapshot to its DB connection so independent cores in one process stay isolated.
const codexHealthProviders = new WeakMap();
export function registerCodexHealthProvider(db, read) {
  codexHealthProviders.set(db, read);
  return () => {
    if (codexHealthProviders.get(db) === read) codexHealthProviders.delete(db);
  };
}

// Session counters are cumulative. A single abandoned reply during navigation
// and a small number of failures in a long, healthy session are not incidents.
export function codexBridgeIssue(stats) {
  if (!stats || typeof stats !== 'object') return null;
  const counts = {};
  for (const key of ['received', 'delivered', 'lost', 'timeouts', 'inFlight', 'stale', 'obsolete', 'duplicates', 'rejected']) {
    const value = stats[key];
    counts[key] = Number.isSafeInteger(value) && value > 0 ? value : 0;
  }
  // Timeouts, stale and rejected replies are subsets of lost. Obsolete
  // requests were filtered before dispatch and never count as a lost reply.
  counts.lost = Math.max(counts.lost, counts.timeouts + counts.stale + counts.rejected);
  const { received, delivered, lost, timeouts, inFlight, stale, obsolete, duplicates } = counts;
  const completed = Math.max(received - inFlight, delivered + lost);
  const severe = inFlight >= 8 || (lost >= 5 && lost * 2 >= completed);
  const warning = inFlight >= 4 || (lost >= 3 && lost * 5 >= completed)
    || (timeouts >= 2 && timeouts * 20 >= completed)
    || (obsolete + duplicates >= 8 && obsolete + duplicates >= received);
  if (!severe && !warning) return null;
  return {
    status: severe ? 'error' : 'warn',
    summaryKey: 'diagCodexBridgeIssue',
    detailKey: 'diagCodexBridgeStats',
    summary: 'Codex panel connection issues',
    detail: `${received} requests since connecting · ${lost} lost replies (${timeouts} timed out, ${stale} stale) · ${inFlight} pending · ${obsolete} obsolete requests · ${duplicates} duplicates`,
    metrics: { codexOverview: counts },
  };
}

// Direct bug-report server URL (isolated CrossMem Cloudflare Workspace, hard 8 KB TSPU-safe cap;
// can be overridden via CROSSMEM_BUG_REPORT_URL or config.diagnostics.reportUrl)
export const DEFAULT_BUG_REPORT_WORKER_URL = 'https://api.crossmem-reports.workers.dev/v1/report';

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const WIN_USER_PATH_RE = /[A-Za-z]:\\Users\\[^\\/\r\n"'`<>|]+/gi;
const POSIX_USER_PATH_RE = /\/(?:Users|home)\/[^/\r\n"'`<>|]+/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const LOG_ERROR_RE = /\b(?:error|err_|fail(?:ed|ure)?|exception|unhandled|fatal|crash(?:ed)?|killed|eaddrinuse|econnrefused|eperm|enoent|sqlite_busy|sqlite_corrupt|timeout|timed\s+out|http\s*(?:401|403|429|5\d\d))\b/i;
const LOG_CRITICAL_RE = /\b(?:fatal|sqlite_corrupt|unhandled|eaddrinuse|crash(?:ed)?|econnrefused|http\s*(?:500|502|503))\b/i;

function escapeRegex(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strict anonymizer for diagnostics & bug reports.
 * Always removes secrets, API keys, emails, local OS usernames, home directory paths,
 * hostnames, and non-loopback IPv4 addresses BEFORE anything leaves the machine.
 */
export function sanitizeForBugReport(input, opts = {}) {
  if (typeof input !== 'string' || !input) return '';
  let out = redactText(input, { maxLen: opts.maxLen || 0 });

  // 1. Scrub exact current home dir (both backslash and forward-slash forms)
  try {
    const home = os.homedir();
    if (home && home.length >= 3) {
      const variants = [...new Set([home, home.replace(/\\/g, '/'), home.replace(/\//g, '\\')])];
      for (const v of variants) {
        out = out.replace(new RegExp(escapeRegex(v), 'gi'), '~');
      }
    }
  } catch {}

  // 2. Scrub generic Windows & POSIX home paths
  out = out.replace(WIN_USER_PATH_RE, '~');
  out = out.replace(POSIX_USER_PATH_RE, '~');

  // 3. Scrub OS username and hostname (when length >= 3)
  try {
    const uname = os.userInfo()?.username || '';
    if (uname && uname.length >= 3 && !/^(root|user|admin|node|test)$/i.test(uname)) {
      out = out.replace(new RegExp(`(?<![A-Za-z0-9_])${escapeRegex(uname)}(?![A-Za-z0-9_])`, 'gi'), '<USER>');
    }
  } catch {}
  try {
    const host = os.hostname() || '';
    if (host && host.length >= 3 && !/^localhost$/i.test(host)) {
      out = out.replace(new RegExp(`(?<![A-Za-z0-9_-])${escapeRegex(host)}(?![A-Za-z0-9_-])`, 'gi'), '<HOST>');
    }
  } catch {}

  // 4. Scrub email addresses & non-loopback IPv4 addresses
  out = out.replace(EMAIL_RE, '[REDACTED:EMAIL]');
  out = out.replace(IPV4_RE, (ip) => (ip === '127.0.0.1' || ip === '0.0.0.0' ? ip : '[REDACTED:IP]'));

  return out;
}

export function resolveBugReportWorkerUrl(cfg = null) {
  const envUrl = String(process.env.CROSSMEM_BUG_REPORT_URL || '').trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  const cfgUrl = String(cfg?.diagnostics?.reportUrl || '').trim();
  if (cfgUrl && /^https?:\/\//i.test(cfgUrl)) return cfgUrl;
  return DEFAULT_BUG_REPORT_WORKER_URL;
}

async function probeLocalJson(url, timeoutMs = 1400, fetchImpl = globalThis.fetch) {
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(400, timeoutMs));
    try {
      const r = await fetchImpl(url, { signal: ctrl.signal });
      const elapsedMs = Date.now() - t0;
      if (!r.ok) return { ok: false, status: r.status, elapsedMs, data: null };
      let data = null;
      try { data = await r.json(); } catch {}
      return { ok: true, status: r.status, elapsedMs, data };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      elapsedMs: Date.now() - t0,
      // Retain a safe failure class for reports, without forwarding paths or full network errors.
      error: err?.name === 'AbortError' ? 'timeout'
        : ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EACCES'].includes(err?.cause?.code)
          ? err.cause.code : sanitizeForBugReport(String(err?.message || err)),
      data: null,
    };
  }
}

function readTailLines(filePath, maxBytes = 48 * 1024, maxLines = 120) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return [];
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size <= 0) return [];
    const readLen = Math.min(st.size, maxBytes);
    const offset = st.size - readLen;
    const fd = fs.openSync(filePath, 'r');
    let raw = '';
    try {
      const buf = Buffer.allocUnsafe(readLen);
      const n = fs.readSync(fd, buf, 0, readLen, offset);
      raw = buf.toString('utf8', 0, n);
    } finally {
      fs.closeSync(fd);
    }
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const trimmed = offset > 0 ? lines.slice(1) : lines;
    return trimmed.slice(-maxLines);
  } catch {
    return [];
  }
}

function compareSemverTuple(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function collectRecentSanitizedLogErrors(extraLogPaths = [], opts = {}) {
  const paths = getPaths();
  const agyInfo = (() => {
    try { return detectAntigravityFeaturesInstalled(); } catch { return { installed: false, dir: '' }; }
  })();
  const currentCrossmemVer = String(opts.currentCrossmemVersion || getCurrentCrossmemVersion() || '').trim();
  const candidates = [
    { tag: 'core', file: path.join(paths.locksDir, 'resource-alerts.log') },
    { tag: 'daemon', file: path.join(paths.home, 'daemon.log') },
    { tag: 'agy', file: agyInfo?.dir ? path.join(agyInfo.dir, 'features_v2.log') : '' },
    { tag: 'agy', file: path.join(os.homedir(), '.gemini', 'antigravity', 'features_v2.log') },
    ...extraLogPaths.map((f) => ({ tag: 'ext', file: String(f || '') })),
  ];
  const seenFiles = new Set();
  const hits = [];
  const active = new Set(), critical = new Set();
  let agySignInTs = 0;
  let agyRegionBlockTs = 0;

  for (const c of candidates) {
    if (!c.file) continue;
    const resolved = path.resolve(c.file);
    if (seenFiles.has(resolved)) continue;
    seenFiles.add(resolved);
    const tail = readTailLines(resolved, 48 * 1024, 120);
    const nowMs = Date.now();
    // Track recovery milestones and later timestamps so already-resolved errors or
    // undated stack continuations from an older crash do not linger forever (Issue #28).
    const syncedIdxByVer = new Map();
    let latestPatcherOkIdx = -1;
    let latestQuotaOkIdx = -1;
    let latestUpdaterOkIdx = -1;
    let quotaCacheFetchedAt = 0;
    try {
      const quotaCachePath = path.join(path.dirname(resolved), 'backups', 'quota-cache.json');
      if (fs.existsSync(quotaCachePath)) {
        const rawQc = JSON.parse(fs.readFileSync(quotaCachePath, 'utf8'));
        const qcTs = Number(rawQc?.fetchedAt || rawQc?.updatedAt || 0);
        if (Array.isArray(rawQc?.groups) && rawQc.groups.length > 0 && Number.isFinite(qcTs) && qcTs > 0) {
          quotaCacheFetchedAt = qcTs;
        }
      }
    } catch {}
    const nextDatedTsAfter = new Array(tail.length).fill(NaN);
    let seenLaterTs = NaN;
    for (let idx = tail.length - 1; idx >= 0; idx--) {
      nextDatedTsAfter[idx] = seenLaterTs;
      const mTs = tail[idx].match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
      if (mTs) {
        const parsed = Date.parse(mTs[1]);
        if (Number.isFinite(parsed)) seenLaterTs = parsed;
      }
    }
    for (let idx = 0; idx < tail.length; idx++) {
      const sm = tail[idx].match(/\[CrossMemSync\]\s+Synced\s+CrossMem\s+v(\d+\.\d+\.\d+)/i);
      if (sm) syncedIdxByVer.set(sm[1], idx);
      if (/Auto-patcher\s+built\s+app\.asar\.patched\s+safely|Directly\s+applied\s+app\.asar\.patched/i.test(tail[idx])) {
        latestPatcherOkIdx = idx;
      }
      if (/\[Quota\]\s+agy\s+usage\s+(?:recovered|ready)\b/i.test(tail[idx])) {
        latestQuotaOkIdx = idx;
      }
      if (/\[AutoUpdater\]\s+(?:Local\s+version\s+\S+\s+is\s+up\s+to\s+date|Successfully\s+updated\b|Update\s+\S+\s+available\s+on\s+GitHub)/i.test(tail[idx])) {
        latestUpdaterOkIdx = idx;
      }
    }
    for (let idx = 0; idx < tail.length; idx++) {
      const line = tail[idx];
      if (/\[Quota\]\s+(?:agy\s+usage\s+failed.*(?:please\s+sign\s+in|launch\s+the\s+cli\s+without\s+arguments\s+to\s+sign\s+in)|Local\s+agy\s+CLI\s+is\s+not\s+signed\s+in\s+yet)/i.test(line)) {
        const tsM = line.match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
        const parsedTs = tsM ? Date.parse(tsM[1]) : nextDatedTsAfter[idx];
        const eff = Number.isFinite(parsedTs) ? parsedTs : nowMs;
        if (nowMs - eff <= 6 * 60 * 60_000 && eff > agySignInTs) agySignInTs = eff;
      }
      if (/\[Quota\]\s+(?:agy\s+usage\s+failed.*(?:eligibility\s+check\s+failed|user\s+location\s+is\s+not\s+supported|daily-cloudcode-pa\.googleapis\.com)|AGY\s+CLI\s+quota\s+endpoint\s+blocked\s+by\s+region)/i.test(line)) {
        const tsM = line.match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
        const parsedTs = tsM ? Date.parse(tsM[1]) : nextDatedTsAfter[idx];
        const eff = Number.isFinite(parsedTs) ? parsedTs : nowMs;
        if (nowMs - eff <= 6 * 60 * 60_000 && eff > agyRegionBlockTs) agyRegionBlockTs = eff;
      }
      if (!LOG_ERROR_RE.test(line)) continue;
      if (/\b0\s+errors?\b|no\s+errors?\b/i.test(line)) continue;
      // Normal multi-window handoff notice (secondary AntiGravity/Core instance yields port to primary daemon)
      if (/port\s+\d+\s+notice:\s*listen\s+EADDRINUSE/i.test(line)) continue;
      // Recovery milestone line itself is never an error
      if (/\[Quota\]\s+agy\s+usage\s+(?:recovered|ready)\b/i.test(line)) continue;
      const clean = sanitizeForBugReport(line.trim(), { maxLen: 260 });
      if (!clean) continue;
      const tsMatch = line.match(/\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\]/);
      const ownTs = tsMatch ? Date.parse(tsMatch[1]) : NaN;
      const effectiveTs = Number.isFinite(ownTs) ? ownTs : nextDatedTsAfter[idx];
      // If a CrossMemSync error was for a version that already succeeded right after (or is <= running version),
      // keep it only in historical evidence rather than flagging an active warning.
      const syncFailMatch = line.match(/\[CrossMemSync\]\s+Sync\s+failed\s+for\s+v(\d+\.\d+\.\d+)/i);
      const resolvedSyncFailure = Boolean(
        syncFailMatch
        && (
          (syncedIdxByVer.has(syncFailMatch[1]) && syncedIdxByVer.get(syncFailMatch[1]) > idx)
          || (currentCrossmemVer && compareSemverTuple(currentCrossmemVer, syncFailMatch[1]) >= 0)
        )
      );
      // Issue #28: once auto_patcher.cjs builds app.asar.patched cleanly later in the same log,
      // older pre-update extraction / app.asar.unpacked ENOENT stack lines stay in history only.
      const resolvedPatcherFailure = Boolean(
        latestPatcherOkIdx > idx
        && /(?:Auto-patcher\s+error|Unable\s+to\s+extract\s+some\s+files|app\.asar\.unpacked)/i.test(line)
      );
      // Issue #38 & #40: clear a transient `[Quota] agy usage failed` warning ONLY when a subsequent
      // `[Quota] agy usage recovered|ready` milestone or a newer successful `quota-cache.json`
      // snapshot proves quota polling actually succeeded after this failure.
      // Unrecovered quota failures remain active warnings (zero error masking).
      const isQuotaFailLine = /\[Quota\]\s+agy\s+usage\s+failed\b/i.test(line);
      const resolvedQuotaFailure = Boolean(
        isQuotaFailLine
        && (latestQuotaOkIdx > idx || (Number.isFinite(effectiveTs) && quotaCacheFetchedAt > effectiveTs))
      );
      // Issue #40: clear a transient `[AutoUpdater] Check/update error` (e.g. Fastly CDN HTTP 503)
      // ONLY when a subsequent successful AutoUpdater check/update milestone proves recovery.
      const resolvedUpdaterFailure = Boolean(
        latestUpdaterOkIdx > idx
        && /\[AutoUpdater\]\s+Check\/update\s+error\b/i.test(line)
      );
      // Non-fatal optional quota notice from older agy CLI builds without `agy usage` (Issue #25),
      // unsigned agy CLI (Issue #32), or region/split-tunnel VPN block on 5h/1w subscription quota (Issue #35):
      // surfaced directly in the 5h/1w Quota Popover (with 1-click disable) and in ai_providers when cli:agy is enabled.
      const optionalUnsupportedQuota = /\[Quota\]\s+(?:agy\s+usage\s+failed.*(?:unexpected\s+argument\s+["']?usage["']?|unknown\s+(?:command|subcommand)\s+["']?usage["']?|please\s+sign\s+in\s+to\s+view\s+account\s+usage|launch\s+the\s+cli\s+without\s+arguments\s+to\s+sign\s+in|eligibility\s+check\s+failed|user\s+location\s+is\s+not\s+supported|daily-cloudcode-pa\.googleapis\.com)|AGY\s+CLI\s+quota\s+endpoint\s+blocked\s+by\s+region)/i.test(line);
      // Issue #29 & #33: transient background AutoUpdater network timeout/DNS/AggregateError failure
      // behind VPN/proxy/offline (including Node 22/26 empty-message AggregateError on older builds)
      // is non-fatal (local memory, search, and hooks keep working); retain in history without raising active warn.
      const optionalUpdaterNetworkNotice = /\[AutoUpdater\]\s+Check\/update\s+error:(?:\s*$|.*(?:Timeout\s+fetching|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EPIPE|ECONNABORTED|AggregateError|socket\s+hang\s+up|Failed\s+to\s+connect|Could\s+not\s+resolve\s+host|Operation\s+timed\s+out))/i.test(line);
      // Use the same window for warnings and critical errors. Preserve older
      // evidence in the diagnostic report. Undated lines stay actionable unless a
      // subsequent dated line in the same append-only log proves they are >30m old.
      const tagged = '[' + c.tag + '] ' + clean;
      if (!resolvedSyncFailure && !resolvedPatcherFailure && !resolvedQuotaFailure && !resolvedUpdaterFailure && !optionalUnsupportedQuota && !optionalUpdaterNetworkNotice && (!Number.isFinite(effectiveTs) || nowMs - effectiveTs <= 30 * 60_000)) {
        active.add(tagged);
        if (LOG_CRITICAL_RE.test(clean)) critical.add(tagged);
      }
      hits.push(tagged);
    }
  }
  const deduped = [];
  const seenLines = new Set();
  for (let i = hits.length - 1; i >= 0 && deduped.length < MAX_DIAG_LOG_LINES; i--) {
    const ln = hits[i];
    if (seenLines.has(ln)) continue;
    seenLines.add(ln);
    deduped.push(ln);
  }
  return { lines: deduped.reverse(), criticalCount: critical.size, active: [...active],
    historicalCount: new Set(hits).size - active.size, agySignInTs, agyRegionBlockTs };
}

function checkSqliteHealth(db, dbPath, cfg, opts = {}) {
  try {
    if (!db || typeof db.prepare !== 'function') {
      return {
        id: 'sqlite',
        status: 'error',
        summary: 'SQLite database handle unavailable',
        summaryKey: 'diagSumSqlNoHandle',
        detail: 'CrossMem memory.db is not open in this process.',
        fixable: true,
        repairAction: 'restart_daemon',
        metrics: {},
      };
    }
    let qcVal = 'ok';
    if (opts.deep === true) {
      const qcRow = db.prepare('PRAGMA quick_check(1)').get();
      qcVal = qcRow ? String(Object.values(qcRow)[0] || '').toLowerCase() : 'unknown';
    } else {
      // Fast <3ms integrity probe (full PRAGMA quick_check scans 100MB+ pages and runs on deep/repair)
      db.prepare('PRAGMA schema_version').get();
    }
    const sessCount = Number(db.prepare('SELECT COUNT(*) AS c FROM sessions').get()?.c || 0);
    const topicCount = Number(db.prepare('SELECT COUNT(*) AS c FROM chronicle_topics').get()?.c || 0);
    const settingsCount = Number(db.prepare('SELECT COUNT(*) AS c FROM settings').get()?.c || 0);
    let dbBytes = 0;
    let walBytes = 0;
    if (dbPath && dbPath !== ':memory:') {
      try { dbBytes = fs.statSync(dbPath).size; } catch {}
      try { walBytes = fs.statSync(`${dbPath}-wal`).size; } catch {}
    }
    const dbMb = Math.round((dbBytes / (1024 * 1024)) * 10) / 10;
    const walMb = Math.round((walBytes / (1024 * 1024)) * 10) / 10;
    if (qcVal !== 'ok') {
      return {
        id: 'sqlite',
        status: 'error',
        summary: `SQLite integrity check failed (${qcVal})`,
        summaryKey: 'diagSumSqlCorrupt',
        summaryParams: { qc: qcVal },
        detail: `memory.db=${dbMb}MB, wal=${walMb}MB`,
        fixable: true,
        repairAction: 'wal_checkpoint',
        metrics: { dbMb, walMb, sessCount, topicCount, settingsCount },
      };
    }
    if (walMb >= 64) {
      return {
        id: 'sqlite',
        status: 'warn',
        summary: `SQLite OK · large WAL (${walMb} MB)`,
        summaryKey: 'diagSumSqlLargeWal',
        summaryParams: { walMb },
        detail: `${sessCount} chats · ${topicCount} cards · ${settingsCount} settings · memory.db ${dbMb} MB`,
        fixable: true,
        repairAction: 'wal_checkpoint',
        metrics: { dbMb, walMb, sessCount, topicCount, settingsCount },
      };
    }
    const vecEnabled = Boolean(cfg?.search?.vectorEnabled);
    const vecPath = opts.vectorsDbPath || getPaths().vectorsDbPath;
    const vecExists = vecEnabled ? fs.existsSync(vecPath) : true;
    const vecSt = (vecEnabled && !vecExists)
      ? (opts.vectorStatus || getVectorStatus({
          embeddingProvider: cfg?.search?.embeddingProvider,
          modelProfile: cfg?.search?.vectorModel,
          ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
          geminiEmbedModel: cfg?.search?.geminiEmbedModel,
        }))
      : null;
    const vecBuilding = Boolean(vecEnabled && !vecExists && vecSt?.busy);
    const missingVectors = Boolean(vecEnabled && !vecExists && !vecBuilding);
    return {
      id: 'sqlite',
      status: missingVectors ? 'warn' : 'ok',
      summary: missingVectors
        ? `SQLite OK (${dbMb} MB) · vectors.db not built yet`
        : `SQLite OK (${dbMb} MB · ${sessCount} chats · ${topicCount} cards)`,
      summaryKey: missingVectors ? 'diagSumSqlNoVec' : 'diagSumSqlOk',
      summaryParams: { dbMb, chats: sessCount, cards: topicCount },
      detail: `quick_check=ok · wal=${walMb}MB · settings=${settingsCount}${vecBuilding ? ` · vector=${vecSt?.phase || 'indexing'}` : ''}`,
      fixable: walMb >= 16 || missingVectors,
      repairAction: walMb >= 16 ? 'wal_checkpoint' : (missingVectors ? 'build_vectors' : ''),
      actionKind: (walMb >= 16 || missingVectors) ? 'repair' : '',
      metrics: { dbMb, walMb, sessCount, topicCount, settingsCount, vecExists, vecBuilding },
    };
  } catch (err) {
    return {
      id: 'sqlite',
      status: 'error',
      summary: 'SQLite check error',
      summaryKey: 'diagSumSqlErr',
      detail: sanitizeForBugReport(String(err?.message || err), { maxLen: 180 }),
      fixable: true,
      repairAction: 'wal_checkpoint',
      metrics: {},
    };
  }
}

function checkSearchIndexHealth(db, cfg) {
  try {
    if (!db || typeof db.prepare !== 'function') {
      return { id: 'search_index', status: 'error', summary: 'Index unavailable', summaryKey: 'diagSumIdxNoDb', detail: 'No DB connection', fixable: true, repairAction: 'reindex' };
    }
    // Verify FTS5 virtual table is readable without full-table scan (<2ms)
    db.prepare('SELECT rowid FROM messages_fts LIMIT 1').get();
    const msgRow = db.prepare('SELECT COUNT(*) AS c FROM messages').get();
    const ftsCount = Number(msgRow?.c || 0);
    const vecOn = Boolean(cfg?.search?.vectorEnabled);
    const vecSt = vecOn ? getVectorStatus({
      embeddingProvider: cfg?.search?.embeddingProvider,
      modelProfile: cfg?.search?.vectorModel,
      ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
      geminiEmbedModel: cfg?.search?.geminiEmbedModel,
    }) : null;
    if (vecOn && vecSt?.lastError) {
      return {
        id: 'search_index',
        status: 'warn',
        summary: `FTS5 OK (${ftsCount} msgs) · vector warning`,
        summaryKey: 'diagSumIdxVecWarn',
        summaryParams: { msgs: ftsCount },
        detail: sanitizeForBugReport(String(vecSt.lastError), { maxLen: 160 }),
        fixable: false,
        repairAction: '',
      };
    }
    return {
      id: 'search_index',
      status: 'ok',
      summary: `FTS5+ OK (${ftsCount} msgs${vecOn ? ` · ${vecSt?.phase || 'idle'}` : ''})`,
      summaryKey: 'diagSumIdxOk',
      summaryParams: { msgs: ftsCount, vecPhase: vecOn ? String(vecSt?.phase || 'idle') : '', vecPart: vecOn ? ` · ${vecSt?.phase || 'idle'}` : '' },
      detail: vecOn ? `vector=${vecSt?.phase || 'idle'} (${vecSt?.indexedDocs || 0} chunks)` : 'Local <50ms FTS5+ ready',
      fixable: false,
      repairAction: '',
    };
  } catch (err) {
    return {
      id: 'search_index',
      status: 'error',
      summary: 'FTS5 search index error',
      summaryKey: 'diagSumIdxErr',
      detail: sanitizeForBugReport(String(err?.message || err), { maxLen: 180 }),
      fixable: true,
      repairAction: 'reindex',
    };
  }
}

function isLocalBaseUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    const h = u.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' || h === '0.0.0.0';
  } catch {
    return false;
  }
}

function ollamaModelInstalled(requestedModel, installedNames) {
  const req = String(requestedModel || '').trim().toLowerCase();
  if (!req || req === 'auto') return true;
  if (!Array.isArray(installedNames) || installedNames.length === 0) return false;
  const norm = installedNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean);
  if (norm.includes(req)) return true;
  if (!req.includes(':')) {
    return norm.some((n) => n === `${req}:latest` || n.split(':')[0] === req);
  }
  return false;
}

function inspectRecentProviderCalls(recentCalls, matcher, nowMs = Date.now()) {
  const matched = [];
  for (const c of (Array.isArray(recentCalls) ? recentCalls : [])) {
    if (!c || typeof c !== 'object') continue;
    if (!matcher(String(c.model || ''))) continue;
    matched.push(c);
    if (matched.length >= 4) break;
  }
  if (!matched.length) return { latestOkTs: 0, latestAuthErr: null, recentFailStreak: 0, latestError: '' };
  const latest = matched[0];
  const latestTs = Number(latest.ts || 0);
  if (latest.ok) return { latestOkTs: latestTs, latestAuthErr: null, recentFailStreak: 0, latestError: '' };
  const errText = String(latest.error || '');
  const status = Number(latest.status || 0);
  const ageMs = latestTs > 0 ? Math.max(0, nowMs - latestTs) : 0;
  const isAuth = ageMs <= 24 * 60 * 60_000 && (
    status === 401
    || status === 403
    || isCliAuthErrorMessage(errText)
    || /\b(?:401|403|api_key_invalid|permission_denied|invalid_api_key)\b/i.test(errText)
  );
  let failStreak = 0;
  for (const m of matched) {
    if (m.ok) break;
    const mTs = Number(m.ts || 0);
    if (mTs <= 0 || (nowMs - mTs) <= 30 * 60_000) failStreak++;
  }
  return {
    latestOkTs: 0,
    latestAuthErr: isAuth ? { status, error: errText, ts: latestTs } : null,
    recentFailStreak: failStreak,
    latestError: errText,
  };
}

export function checkAiProvidersHealth(cfg, opts = {}) {
  try {
    const ch = cfg?.chronicle || {};
    // Recording and compaction can use different primary engines. Checking
    // only compact can report offline/healthy even when recording is broken.
    const compactRes = resolveTaskEngineChain(cfg, 'compact');
    const routing = compactRes.routing;
    const compact = cfg?.modules?.smartCompactEnabled === false ? [] : compactRes.chain;
    const record = (ch.recordEnabled === false || cfg?.modules?.projectMemoryEnabled === false)
      ? []
      : resolveTaskEngineChain(cfg, 'chronicle').chain;
    const chain = [...new Set([...compact, ...record])];
    if (chain.length === 0) {
      return {
        id: 'ai_providers',
        status: 'ok',
        summary: 'Offline mode (FTS5+ · 0 API keys)',
        summaryKey: 'diagSumProvOffline',
        detail: 'Smart Compact & Chronicle AI are off; local search works offline.',
        fixable: false,
        repairAction: '',
      };
    }
    const nowMs = Date.now();
    const prov = opts.providers || opts.providersOverride || loadProvidersSafe();
    const recentCalls = Array.isArray(prov?.recentCalls) ? prov.recentCalls : [];
    const issues = [];
    const notes = [];
    const primary = new Set([compact[0], record[0]].filter(Boolean));
    const pushIssue = (eng, text, key, params = null, forceLevel = '') => {
      issues.push({
        level: forceLevel || (primary.has(eng) ? 'error' : 'warn'),
        text,
        key,
        params,
      });
    };

    if (chain.includes('byok-gemini')) {
      const keys = Array.isArray(prov?.geminiKeys) ? prov.geminiKeys : [];
      const enabledKeys = keys.filter((k) => k && !k.disabled && String(k.key || '').trim().length > 0);
      const hasEnvKey = Boolean(String(process.env.GEMINI_API_KEY || '').trim());
      const usage = opts.hasProvidersOverride ? null : getGeminiUsageReport(cfg);
      if (enabledKeys.length === 0 && !hasEnvKey) {
        pushIssue('byok-gemini', 'No enabled Gemini API keys', 'diagProvNoGeminiKeys');
      } else if (enabledKeys.length > 0) {
        const keyErrStr = (k) => {
          if (k.lastError) return String(k.lastError);
          const keyTs = Number(k.lastUsedAt || 0);
          if (k.models && typeof k.models === 'object') {
            for (const mb of Object.values(k.models)) {
              if (mb?.lastError && Number(mb.lastUsedAt || 0) >= keyTs) return String(mb.lastError);
            }
          }
          return '';
        };
        const regionRe = /user\s+location\s+is\s+not\s+supported|failed_precondition|eligibility\s+check\s+failed|region\s+not\s+supported/i;
        const netRe = /fetch\s+failed|network|etimedout|econnreset|econnrefused|enotfound|eai_again|socket\s+hang\s+up|aborterror|\btimeout\b|ehostunreach|enetunreach/i;
        const authRe = /401|403|invalid|expired|api_key_invalid|permission_denied/i;
        const regionBlocked = enabledKeys.filter((k) => regionRe.test(keyErrStr(k)));
        const netErrored = enabledKeys.filter((k) => netRe.test(keyErrStr(k)));
        const errored = enabledKeys.filter((k) => !regionRe.test(keyErrStr(k)) && authRe.test(keyErrStr(k)));
        if (regionBlocked.length === enabledKeys.length) {
          pushIssue('byok-gemini', 'Gemini API blocked by Google region check (route node.exe through non-RU VPN or disable key)', 'diagProvGeminiRegionErr');
        } else if (netErrored.length === enabledKeys.length) {
          pushIssue('byok-gemini', 'Gemini API unreachable from background node.exe (check split-tunnel VPN or disable key)', 'diagProvGeminiNetErr');
        } else if (errored.length === enabledKeys.length) {
          pushIssue('byok-gemini', 'All Gemini keys returned auth errors (401/403)', 'diagProvGeminiAuthErr');
        } else {
          const softRpd = Math.max(100, Number(cfg?.chronicle?.softRpd || 9500));
          const allCooling = enabledKeys.every((k) => Number(k.cooldownUntil || 0) > nowMs || Number(k.rpdUsed || 0) >= softRpd);
          if (allCooling) {
            pushIssue('byok-gemini', 'All Gemini keys hit rate or daily limits', 'diagProvGeminiQuota', null, 'warn');
          } else {
            notes.push(`Gemini keys: ${enabledKeys.length} active (${Number(usage?.totalRequestsToday || 0)} req today)`);
          }
        }
      } else {
        notes.push('Gemini key: env');
      }
    }

    const cliChain = chain.filter((e) => e.startsWith('cli:'));
    if (cliChain.length > 0) {
      const cliTools = opts.cliToolsOverride || detectInstalledClis({ fetchModels: false });
      const liveAuth = opts.cliAuthStatus || getCliAuthStatus();
      const agyDaemonAuthState = String(
        opts.agyProbe?.data?.agyCliAuthState
        || (opts.agyProbe?.data?.agyCliAuthRequired === true ? 'sign_in_required' : 'unknown')
      );
      const agyLogSignInTs = Number(opts.agySignInLogTs || 0);
      const agyLogRegionTs = Number(opts.agyRegionBlockLogTs || 0);
      for (const eng of cliChain) {
        const cid = eng.slice(4);
        const info = cliTools?.[cid];
        const cliUpper = cid.toUpperCase();
        const cmd = CLI_LOGIN_COMMANDS[cid] || cid;
        if (!info?.installed) {
          pushIssue(eng, `${cliUpper} CLI binary not found`, 'diagProvCliMissing', { cli: cliUpper });
          continue;
        }
        const recent = inspectRecentProviderCalls(recentCalls, (m) => m.toLowerCase().startsWith(`cli:${cid}:`), nowMs);
        const poolAuth = liveAuth?.[cid];
        const agyDaemonSignIn = cid === 'agy' && agyDaemonAuthState === 'sign_in_required';
        const agyDaemonRegionBlocked = cid === 'agy' && agyDaemonAuthState === 'region_blocked';
        const agyDaemonVerifiedOk = cid === 'agy' && agyDaemonAuthState === 'ok';
        const poolSignIn = Boolean(poolAuth?.authRequired || info?.authRequired);
        const poolVerifiedAfterLog = Boolean(poolAuth && !poolAuth.authRequired && Number(poolAuth.at || 0) >= agyLogSignInTs);
        const logSignIn = cid === 'agy'
          && agyLogSignInTs > 0
          && !agyDaemonVerifiedOk
          && !poolVerifiedAfterLog
          && (!recent.latestOkTs || recent.latestOkTs < agyLogSignInTs);
        const logRegionBlocked = cid === 'agy'
          && agyLogRegionTs > 0
          && !agyDaemonVerifiedOk
          && (!recent.latestOkTs || recent.latestOkTs < agyLogRegionTs);
        const recentSignIn = Boolean(recent.latestAuthErr && !agyDaemonVerifiedOk && !(poolAuth && !poolAuth.authRequired && Number(poolAuth.at || 0) > Number(recent.latestAuthErr.ts || 0)));

        if (agyDaemonSignIn || poolSignIn || recentSignIn || logSignIn) {
          pushIssue(
            eng,
            `${cliUpper} CLI not signed in (run "${cmd}" in terminal)`,
            'diagProvCliSignIn',
            { cli: cliUpper, cmd },
          );
          continue;
        }
        if (agyDaemonRegionBlocked || logRegionBlocked) {
          pushIssue(
            eng,
            `${cliUpper} CLI blocked by Google region check (route agy.exe through non-RU VPN or switch AI model)`,
            'diagProvAgyRegionErr',
            { cli: cliUpper },
          );
          continue;
        }
        let cliErrNote = '';
        if (recent.recentFailStreak >= 2) {
          pushIssue(
            eng,
            `${cliUpper} CLI recent calls failing`,
            'diagProvRecentFail',
            { provider: `${cliUpper} CLI` },
            'warn',
          );
          const cleanErr = sanitizeForBugReport(String(recent.latestError || ''), { maxLen: 110 });
          if (cleanErr) cliErrNote = ` · last_error=${cleanErr}`;
        }
        const m = routing.cliModels?.[cid] || info.defaultModel || 'default';
        notes.push(`${cliUpper} CLI (${m}${cliErrNote})`);
      }
    }

    if (chain.includes('ollama')) {
      const ollamaUrl = String(prov?.ollamaUrl || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
      const ollamaModel = String(ch.liveModel || ch.model || 'qwen2.5:7b').trim() || 'qwen2.5:7b';
      const probe = opts.ollamaProbe;
      if (probe && !probe.ok) {
        pushIssue('ollama', `Ollama server unreachable (${ollamaUrl})`, 'diagProvOllamaOffline', { url: ollamaUrl });
      } else if (probe?.ok && Array.isArray(probe.data?.models)) {
        const names = probe.data.models.map((m) => String(m?.name || m?.model || '')).filter(Boolean);
        if (!ollamaModelInstalled(ollamaModel, names)) {
          pushIssue(
            'ollama',
            `Ollama model "${ollamaModel}" not installed (run "ollama pull ${ollamaModel}")`,
            'diagProvOllamaNoModel',
            { model: ollamaModel },
          );
        } else {
          notes.push(`Ollama (${ollamaModel})`);
        }
      } else {
        const recent = inspectRecentProviderCalls(recentCalls, (m) => m.toLowerCase().startsWith('ollama:'), nowMs);
        let ollamaErrNote = '';
        if (recent.recentFailStreak >= 2) {
          pushIssue('ollama', 'Ollama recent calls failing', 'diagProvRecentFail', { provider: 'Ollama' }, 'warn');
          const cleanErr = sanitizeForBugReport(String(recent.latestError || ''), { maxLen: 110 });
          if (cleanErr) ollamaErrNote = ` · last_error=${cleanErr}`;
        }
        notes.push(`Ollama (${ollamaModel}${ollamaErrNote})`);
      }
    }

    for (const apiMode of ['openai-compat', 'openrouter', 'anthropic']) {
      if (!chain.includes(apiMode)) continue;
      const conns = Array.isArray(prov?.connections) ? prov.connections : [];
      const wantedIds = [
        routing?.connectionByTask?.compact,
        routing?.connectionByTask?.chronicle,
        ch.activeConnectionId,
      ].map((x) => String(x || '').trim()).filter(Boolean);
      const proto = apiMode === 'anthropic' ? 'anthropic' : 'openai-compat';
      const activeConn = wantedIds
        .map((id) => conns.find((c) => c && c.id === id && c.protocol === proto))
        .find(Boolean) || null;
      const isOR = apiMode === 'openrouter' && !activeConn;
      const label = activeConn?.label || (apiMode === 'anthropic' ? 'Anthropic' : (isOR ? 'OpenRouter' : 'OpenAI-compat'));
      const base = apiMode === 'anthropic'
        ? String(activeConn?.baseUrl || prov?.anthropicBaseUrl || 'https://api.anthropic.com').trim()
        : (activeConn
          ? String(activeConn.baseUrl || '').trim()
          : (isOR
            ? String(prov?.openrouterBaseUrl || 'https://openrouter.ai/api/v1').trim()
            : String(prov?.openaiBaseUrl || process.env.CROSSMEM_OPENAI_BASE_URL || '').trim()));
      const key = apiMode === 'anthropic'
        ? String(activeConn?.apiKey || prov?.anthropicApiKey || process.env.ANTHROPIC_API_KEY || '').trim()
        : (activeConn
          ? String(activeConn.apiKey || '').trim()
          : (isOR
            ? String(prov?.openrouterApiKey || process.env.OPENROUTER_API_KEY || '').trim()
            : String(prov?.openaiApiKey || process.env.CROSSMEM_OPENAI_API_KEY || '').trim()));
      const hasCustomAuth = Boolean(activeConn?.customHeaders && Object.keys(activeConn.customHeaders).some((h) => /^(authorization|x-api-key)$/i.test(h)));
      if (!base) {
        pushIssue(apiMode, `${label}: Base URL not configured`, 'diagProvMissingUrl', { provider: label });
        continue;
      }
      if (!key && !hasCustomAuth && (apiMode === 'anthropic' || isOR || !isLocalBaseUrl(base))) {
        pushIssue(apiMode, `${label}: API key not configured`, 'diagProvMissingKey', { provider: label });
        continue;
      }
      const effModel = String(activeConn?.liveModel || activeConn?.backgroundModel || ch.liveModel || ch.model || '').trim() || 'default';
      const isOllamaCompat = apiMode === 'openai-compat'
        && /^https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):11434(?:\/|$)/i.test(base);
      if (isOllamaCompat && opts.ollamaProbe) {
        const ollamaRoot = base.replace(/\/+$/, '').replace(/\/v1$/i, '');
        if (!opts.ollamaProbe.ok) {
          pushIssue(apiMode, `Ollama server unreachable (${ollamaRoot})`, 'diagProvOllamaOffline', { url: ollamaRoot });
          continue;
        }
        if (
          Array.isArray(opts.ollamaProbe.data?.models)
          && opts.ollamaProbe.data.models.length > 0
          && effModel && effModel !== 'default' && effModel !== 'gpt-4.1-mini'
        ) {
          const names = opts.ollamaProbe.data.models.map((m) => String(m?.name || m?.model || '')).filter(Boolean);
          if (!ollamaModelInstalled(effModel, names)) {
            pushIssue(
              apiMode,
              `Ollama model "${effModel}" not installed (run "ollama pull ${effModel}")`,
              'diagProvOllamaNoModel',
              { model: effModel },
            );
            continue;
          }
        }
      }
      const recent = inspectRecentProviderCalls(recentCalls, (m) => m.toLowerCase().startsWith(`${apiMode}:`), nowMs);
      if (recent.latestAuthErr) {
        pushIssue(apiMode, `${label}: authentication error (401/403)`, 'diagProvAuthErr', { provider: label });
        continue;
      }
      let apiErrNote = '';
      if (recent.recentFailStreak >= 2) {
        pushIssue(apiMode, `${label}: recent calls failing`, 'diagProvRecentFail', { provider: label }, 'warn');
        const cleanErr = sanitizeForBugReport(String(recent.latestError || ''), { maxLen: 110 });
        if (cleanErr) apiErrNote = ` · last_error=${cleanErr}`;
      }
      notes.push(`${label} (${effModel}${apiErrNote})`);
    }

    const hasErr = issues.some((i) => i.level === 'error');
    const hasWarn = issues.length > 0;
    return {
      id: 'ai_providers',
      status: hasErr ? 'error' : (hasWarn ? 'warn' : 'ok'),
      summary: hasWarn
        ? issues.map((i) => i.text).join(' · ')
        : `Active route: ${[...primary].join(' · ')}${notes.length ? ` (${notes[0]})` : ''}`,
      summaryKey: hasWarn ? 'diagSumProvIssues' : 'diagSumProvRoute',
      summaryParams: hasWarn
        ? {
            issue: issues.map((i) => i.text).join(' · '),
            issues: issues.map(({ text, key, params }) => ({ text, key, params })),
          }
        : { route: [...primary].join(' · '), note: notes.length ? ` (${notes[0]})` : '' },
      detail: `compact=[${compact.join(' → ')}] · chronicle=[${record.join(' → ')}]${notes.length ? ` · ${notes.join('; ')}` : ''}`,
      fixable: false,
      repairAction: '',
      actionKind: hasWarn ? 'open_models' : '',
      geminiBroken: issues.some((i) => ['diagProvGeminiRegionErr', 'diagProvGeminiNetErr', 'diagProvGeminiAuthErr'].includes(i.key)),
    };
  } catch (err) {
    return {
      id: 'ai_providers',
      status: 'warn',
      summary: 'Provider check warning',
      summaryKey: 'diagSumProvWarn',
      detail: sanitizeForBugReport(String(err?.message || err), { maxLen: 160 }),
      fixable: false,
      repairAction: '',
      actionKind: 'open_models',
    };
  }
}

export function describeIdeReadiness(cfg, apps, hooks, health, verification = null) {
  const readiness = {};
  for (const ide of IDE_IDS) {
    const app = apps[ide === 'agy' ? 'antigravity' : ide];
    const claude = ide === 'claude';
    const desktopOnly = claude && app?.desktopDetected && !app.codeDetected;
    if (claude && app?.desktopDetected) {
      readiness.claudeDesktop = { detected: true, mcp: !!app.desktopMcpConfigured, read: 'manual', write: 'manual' };
    }
    if (desktopOnly || !app?.detected) continue;
    const profile = resolveEffectiveConfig(cfg, ide);
    const ch = profile.chronicle || {};
    const model = resolveTaskEngineChain(profile, 'chronicle').chain[0] || '';
    const h = hooks[ide];
    const v = ide === 'codex' && verification?.state;
    const evidence = health[ide];
    const auto = ch.injectMode && ch.injectMode !== 'on_demand';
    const read = !auto ? 'manual' : v === 'awaiting_trust' ? 'permission'
      : !h?.injectEnabled || v === 'not_installed' ? 'missing'
      : evidence?.error ? 'failed'
      : (v ? v === 'active_verified' : evidence?.ts) ? 'sent' : 'waiting';
    const write = (ch.recordEnabled === false || profile.modules?.projectMemoryEnabled === false) ? 'off' : v === 'awaiting_trust' ? 'permission'
      : !h?.hasStop ? 'missing' : !model ? 'model' : 'installed';
    readiness[ide] = { detected: true, mcp: !!(claude ? app.codeMcpConfigured : app.mcpConfigured),
      history: !!(claude ? app.codeHistoryAvailable : app.historyAvailable), model, read, write, ...(evidence || {}) };
  }
  return readiness;
}

function checkIdeIntegrationHealth(cfg, hostSource = '', opts = {}) {
  try {
    const apps = opts.apps || detectDesktopApps(cfg) || {};
    const hooks = getAllIdeHookStatuses({ cfg });
    const health = readIdeHookHealth(opts.locksDir || getPaths().locksDir);
    const ocAsar = apps.opencode?.desktopDetected ? getOpenCodeAsarPatchStatus() : null;
    const codexVerification = opts.codexVerification || null;
    const readiness = describeIdeReadiness(cfg, apps, hooks, health, codexVerification);

    const connected = [];
    const unconnected = [];
    const warnings = [];
    const hostWarnings = [];
    const errors = [];
    const notes = [];
    const host = normalizeIdeId(hostSource) || String(hostSource || '').toLowerCase();
    const mkIssue = (text, key = '', params = null) => ({ text, key, params });
    const pushErr = (text, key = '', params = null) => {
      errors.push(mkIssue(text, key, params));
    };
    const pushWarn = (ideId, text, key = '', params = null) => {
      const entry = mkIssue(text, key, params);
      warnings.push(entry);
      if (!host || host === 'webui' || ideId === host) hostWarnings.push(entry);
    };
    const pushUnconnected = (label) => {
      if (label && !unconnected.includes(label)) unconnected.push(label);
    };
    const isUntouchedNeighbor = (ideId, mcpOk) => {
      const app = apps[ideId === 'agy' ? 'antigravity' : ideId];
      if (app?.mcpDisabled || app?.mcpState === 'disabled' || app?.mcpState === 'invalid') return false;
      return Boolean(host && host !== 'webui' && ideId !== host && !mcpOk && !hooks[ideId]?.installed);
    };

    // Keep beta health visible, but never ask a primary host to repair optional clients.
    const inScope = (ide) => {
      const id = ide === 'claudeDesktop' ? 'claude' : ide;
      return !IDE_CAPABILITIES[id]?.beta || host === id;
    };
    const wantInject = (ideId) => resolveEffectiveConfig(cfg, ideId)?.chronicle?.injectMode !== 'on_demand';

    const agy = apps.antigravity;
    const agyMcp = agy?.mcpState || (agy?.mcpDisabled ? 'disabled' : agy?.mcpConfigured ? 'configured' : 'missing');
    const canConnectAgy = agy?.detected && host === 'agy' && agyMcp === 'missing';
    const agyManual = agy?.detected && host === 'agy' && ['invalid', 'disabled'].includes(agyMcp);
    if (agy?.detected) {
      const agyUntouched = isUntouchedNeighbor('agy', agyMcp === 'configured');
      if (agyMcp === 'configured') connected.push('AntiGravity');
      else if (agyMcp === 'disabled') notes.push('AntiGravity CrossMem MCP disabled in settings');
      else if (host === 'agy') pushErr(
        agyMcp === 'invalid' ? 'AntiGravity mcp_config.json invalid or unreadable' : 'AntiGravity CrossMem MCP not configured',
        agyMcp === 'invalid' ? 'diagIdeMcpInvalid' : 'diagIdeMcpMissing',
        { ide: 'AntiGravity' }
      );
      else if (agyUntouched && agyMcp !== 'invalid') pushUnconnected('AntiGravity');
      else pushWarn(
        'agy',
        agyMcp === 'invalid' ? 'AntiGravity mcp_config.json invalid or unreadable' : 'AntiGravity CrossMem MCP not configured',
        agyMcp === 'invalid' ? 'diagIdeMcpInvalid' : 'diagIdeMcpMissing',
        { ide: 'AntiGravity' }
      );
      if (!agyUntouched && wantInject('agy') && !hooks.agy?.installed) {
        pushWarn('agy', 'AntiGravity PreInvocation hook missing', 'diagIdeHooksMissing', { ide: 'AntiGravity' });
      }
    }
    if (apps.codex?.detected || (codexVerification && host === 'codex')) {
      const codexUntouched = isUntouchedNeighbor('codex', Boolean(apps.codex?.mcpConfigured));
      if (apps.codex?.mcpConfigured) connected.push('Codex');
      else if (apps.codex?.detected) {
        if (host === 'codex') pushErr('Codex MCP not configured', 'diagIdeMcpMissing', { ide: 'Codex' });
        else if (codexUntouched) pushUnconnected('Codex');
        else pushWarn('codex', 'Codex MCP not configured', 'diagIdeMcpMissing', { ide: 'Codex' });
      }
      if (codexVerification) {
        if (codexVerification.state === 'not_installed' && wantInject('codex') && !codexUntouched) {
          const outdatedWin = codexVerification.probeError === 'windows-command-needs-update';
          pushWarn(
            'codex',
            outdatedWin
              ? 'Codex hooks use an outdated Windows command. Enable automatic memory again to update it.'
              : 'Codex hooks not installed (UserPromptSubmit / PostCompact)',
            outdatedWin ? 'diagIdeCodexOutdatedWin' : 'diagIdeHooksMissing',
            outdatedWin ? null : { ide: 'Codex' }
          );
        } else if (codexVerification.state === 'unknown' && !codexUntouched) {
          pushWarn('codex', 'Codex automatic memory status unavailable', 'diagIdeCodexStatusUnavail');
        } else if (codexVerification.state === 'awaiting_trust') {
          pushWarn('codex', 'Codex automatic memory awaiting confirmation', 'diagIdeCodexAwaitingTrust');
        } else if (codexVerification.state === 'trusted_unverified' && wantInject('codex')) {
          const explanation = {
            no_cards: 'The last hook found no eligible cards in its memory scope.',
            unknown_chat: 'The last hook could not identify its conversation.',
            mode: 'The last hook was skipped by the active injection mode.',
            showcase_error: 'The last hook could not prepare context.',
          }[codexVerification.lastEmptyHook?.reason];
          notes.push('Codex hooks approved. ' + (explanation || 'No memory delivery has been recorded since setup.'));
        } else if (codexVerification.state === 'active_verified') {
          notes.push('Codex hooks verified active');
        }
      } else if (!codexUntouched && wantInject('codex') && !hooks.codex?.installed) {
        pushWarn('codex', 'Codex hooks.json missing (UserPromptSubmit / PostCompact)', 'diagIdeHooksMissing', { ide: 'Codex' });
      } else if (wantInject('codex') && hooks.codex?.installed) {
        notes.push('Codex hooks installed. Approval and memory delivery have not been checked.');
      }
    }
    if (readiness.claudeDesktop) {
      if (readiness.claudeDesktop.mcp) connected.push('Claude Desktop');
      else if (inScope('claude')) {
        if (host === 'claude' && !readiness.claude) pushErr('Claude Desktop MCP not configured', 'diagIdeMcpMissing', { ide: 'Claude Desktop' });
        else if (isUntouchedNeighbor('claude', false)) pushUnconnected('Claude Desktop');
        else pushWarn('claude', 'Claude Desktop MCP not configured', 'diagIdeMcpMissing', { ide: 'Claude Desktop' });
      }
    }
    if (readiness.claude) {
      const claudeUntouched = isUntouchedNeighbor('claude', Boolean(readiness.claude.mcp));
      if (readiness.claude.mcp) connected.push('Claude Code');
      else if (inScope('claude')) {
        if (host === 'claude') pushErr('Claude Code MCP not configured', 'diagIdeMcpMissing', { ide: 'Claude Code' });
        else if (claudeUntouched) pushUnconnected('Claude Code');
        else pushWarn('claude', 'Claude Code MCP not configured', 'diagIdeMcpMissing', { ide: 'Claude Code' });
      }
      if (!claudeUntouched && inScope('claude') && wantInject('claude') && !hooks.claude?.installed) {
        pushWarn('claude', 'Claude Code hooks missing', 'diagIdeHooksMissing', { ide: 'Claude Code' });
      }
    }
    if (apps.opencode?.detected) {
      const ocUntouched = isUntouchedNeighbor('opencode', Boolean(apps.opencode.mcpConfigured));
      if (apps.opencode.mcpConfigured) connected.push('OpenCode');
      else if (host === 'opencode') pushErr('OpenCode MCP not configured', 'diagIdeMcpMissing', { ide: 'OpenCode' });
      else if (ocUntouched) pushUnconnected('OpenCode');
      else pushWarn('opencode', 'OpenCode MCP not configured', 'diagIdeMcpMissing', { ide: 'OpenCode' });
      if (!ocUntouched && wantInject('opencode') && !hooks.opencode?.installed) {
        pushWarn('opencode', 'OpenCode plugin hook missing', 'diagIdeHooksMissing', { ide: 'OpenCode' });
      }
      if (!ocUntouched && ocAsar && !ocAsar.patched && resolveEffectiveConfig(cfg, 'opencode')?.ui?.overlayEnabled !== false) {
        pushWarn('opencode', 'OpenCode widget patch not applied', 'diagIdeOcPatchMissing');
      }
    }
    if (apps.kiro?.detected) {
      const kiroUntouched = isUntouchedNeighbor('kiro', Boolean(apps.kiro.mcpConfigured));
      if (apps.kiro.mcpConfigured) connected.push('Kiro');
      else if (inScope('kiro')) {
        if (host === 'kiro') pushErr('Kiro MCP not configured', 'diagIdeMcpMissing', { ide: 'Kiro' });
        else if (kiroUntouched) pushUnconnected('Kiro');
        else pushWarn('kiro', 'Kiro MCP not configured', 'diagIdeMcpMissing', { ide: 'Kiro' });
      }
      if (!kiroUntouched && inScope('kiro') && wantInject('kiro') && !hooks.kiro?.installed) {
        pushWarn('kiro', 'Kiro hooks missing', 'diagIdeHooksMissing', { ide: 'Kiro' });
      }
    }
    if (unconnected.length > 0) {
      notes.push('Available to connect: ' + unconnected.join(', '));
    }

    for (const [ide, item] of Object.entries(readiness)) {
      if (!inScope(ide)) continue;
      const ideNorm = ide === 'claudeDesktop' ? 'claude' : ide;
      const configuredIde = Boolean(item.mcp || hooks[ideNorm]?.installed);
      if (item.error) pushWarn(ideNorm, ide + ': ' + item.error);
      if (item.write === 'missing' && (configuredIde || ideNorm === host)) pushWarn(ideNorm, ide + ': recording hook missing', 'diagIdeRecHookMissing', { ide });
      if (item.read === 'missing' && hooks[ideNorm]?.installed) pushWarn(ideNorm, ide + ': injection hook missing', 'diagIdeInjHookMissing', { ide });
    }
    const status = errors.length > 0 ? 'error' : (warnings.length > 0 ? 'warn' : 'ok');
    const secondaryOnly = errors.length === 0 && hostWarnings.length === 0 && warnings.length > 0;
    const activeIssues = errors.length > 0 ? errors : (hostWarnings.length > 0 ? hostWarnings : warnings);
    const awaitingCodexTrust = host === 'codex' && codexVerification?.state === 'awaiting_trust';
    const hookSummary = IDE_IDS.filter(inScope).map((id) => {
      if (id === 'codex' && codexVerification) return `codex=${codexVerification.state}`;
      return `${id}=${hooks[id]?.installed ? 'on' : 'off'}`;
    }).join(' · ');
    const summaryKey = errors.length > 0
      ? 'diagSumIdeErrors'
      : (activeIssues.length > 0
        ? 'diagSumIdeWarnIssue'
        : (connected.length ? 'diagSumIdeConnected' : 'diagSumIdeNone'));
    const summaryParams = errors.length > 0
      ? {
          ides: connected.join(', ') || 'IDE',
          issue: errors.map((e) => e.text).join(' · '),
          ...(errors.length === 1
            ? { issueKey: errors[0].key, issueParams: errors[0].params }
            : { issues: errors.map((e) => ({ text: e.text, key: e.key, params: e.params })) }),
        }
      : (activeIssues.length > 0
        ? {
            ides: connected.join(', ') || 'IDE',
            issue: activeIssues[0].text,
            issueKey: activeIssues[0].key,
            issueParams: activeIssues[0].params,
          }
        : { ides: connected.join(', ') });
    return {
      id: 'ide_integration',
      status,
      secondaryOnly,
      summary: errors.length > 0
        ? errors.map((e) => e.text).join(' · ')
        : (activeIssues.length > 0
          ? `${connected.join(', ') || 'IDE'} · ${activeIssues[0].text}`
          : (connected.length ? `Connected: ${connected.join(', ')}` : 'No desktop IDEs detected yet')),
      summaryKey,
      summaryParams,
      detail: [agy?.detected ? 'AntiGravity CrossMem MCP=' + agyMcp : '', 'Hooks: ' + hookSummary, ...notes].filter(Boolean).join(' · '),
      fixable: !agyManual && !awaitingCodexTrust && (errors.length > 0 || warnings.length > 0),
      repairAction: canConnectAgy ? 'connect_agy_mcp' : (agyManual || awaitingCodexTrust) ? '' : 'resync_hooks',
      actionKind: awaitingCodexTrust || agyManual ? 'open_connections' : ((!agyManual && (errors.length > 0 || hostWarnings.length > 0)) ? 'repair' : 'open_connections'),
      connectedIdes: connected,
      unconnectedIdes: unconnected,
      readiness,
      hookStatuses: hooks,
      codexVerification,
    };
  } catch (err) {
    return {
      id: 'ide_integration',
      status: 'warn',
      summary: 'IDE integration check warning',
      summaryKey: 'diagSumIdeWarn',
      detail: sanitizeForBugReport(String(err?.message || err), { maxLen: 160 }),
      fixable: true,
      repairAction: 'resync_hooks',
      connectedIdes: [],
      codexVerification: null,
    };
  }
}

const AUTO_HEAL_WINDOW_MS = 10 * 60_000;
const AUTO_HEAL_MAX_PER_WINDOW = 2;
const autoHealAttempts = new Map();

export function resetDiagnosticsAutoHealState() {
  autoHealAttempts.clear();
}

function canAttemptAutoHeal(key, nowMs = Date.now()) {
  const prev = autoHealAttempts.get(key) || [];
  const fresh = prev.filter((ts) => (nowMs - ts) < AUTO_HEAL_WINDOW_MS);
  if (fresh.length >= AUTO_HEAL_MAX_PER_WINDOW) {
    autoHealAttempts.set(key, fresh);
    return false;
  }
  fresh.push(nowMs);
  autoHealAttempts.set(key, fresh);
  return true;
}

function cleanDeadBootLocks(locksDirOverride) {
  let cleaned = 0;
  try {
    const locksDir = locksDirOverride || getPaths().locksDir;
    if (!locksDir || !fs.existsSync(locksDir)) return 0;
    const now = Date.now();
    for (const name of fs.readdirSync(locksDir)) {
      if (!name.endsWith('.boot.lock')) continue;
      const full = path.join(locksDir, name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs < 15_000) continue;
        let ownerAlive = false;
        try {
          const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
          if (Number(raw?.pid) > 0) {
            try { process.kill(Number(raw.pid), 0); ownerAlive = true; } catch (e) { ownerAlive = e?.code === 'EPERM'; }
          }
        } catch {}
        if (!ownerAlive) {
          fs.unlinkSync(full);
          cleaned++;
        }
      } catch {}
    }
  } catch {}
  return cleaned;
}

function checkpointSqliteWal(db) {
  if (!db || typeof db.exec !== 'function') return { ok: false, mode: 'none' };
  for (const mode of ['TRUNCATE', 'RESTART', 'PASSIVE']) {
    try {
      if (typeof db.prepare === 'function') {
        const row = db.prepare(`PRAGMA wal_checkpoint(${mode})`).get();
        if (row && Number(row.busy) === 0) return { ok: true, mode };
      } else {
        db.exec(`PRAGMA wal_checkpoint(${mode});`);
        return { ok: true, mode };
      }
    } catch {}
  }
  try {
    db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    return { ok: true, mode: 'PASSIVE' };
  } catch {
    return { ok: false, mode: 'error' };
  }
}

async function tryStartCoreDaemon({ corePort = DEFAULT_CORE_DAEMON_PORT, fetchImpl = globalThis.fetch, skipDaemonSpawn = false, ensureCoreDaemonImpl = null } = {}) {
  const hasMock = typeof ensureCoreDaemonImpl === 'function';
  if (!hasMock && (skipDaemonSpawn || process.env.CROSSMEM_NO_DAEMON === '1' || process.env.NODE_TEST_CONTEXT)) {
    return { ok: false, skipped: true };
  }
  try {
    const runner = hasMock
      ? ensureCoreDaemonImpl
      : (await import('./core_daemon.js')).ensureCoreDaemonRunning;
    const binScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'crossmem.js');
    const ens = await runner({ port: corePort, binScript, timeoutMs: 4500 });
    if (!ens?.ok) {
      return { ok: false, reason: sanitizeForBugReport(String(ens?.error || 'daemon_start_failed'), { maxLen: 160 }) };
    }
    const probe = await probeLocalJson(`http://127.0.0.1:${corePort}/api/daemon/health`, 800, fetchImpl);
    if (probe.ok && probe.data?.ok) {
      return { ok: true, elapsedMs: probe.elapsedMs, pid: ens.pid || ens.spawnedPid || 0 };
    }
    return { ok: false, reason: probe.error || `HTTP ${probe.status}` };
  } catch (err) {
    return { ok: false, reason: sanitizeForBugReport(String(err?.message || err), { maxLen: 160 }) };
  }
}

async function tryStartAgyFeaturesDaemon({ agyDir, agyPort = DEFAULT_AGY_DAEMON_PORT, fetchImpl = globalThis.fetch, spawnImpl = spawn, skipDaemonSpawn = false } = {}) {
  if (skipDaemonSpawn || process.env.CROSSMEM_NO_DAEMON === '1' || !agyDir) {
    return { ok: false, skipped: true };
  }
  const entry = path.join(agyDir, 'index.js');
  if (!fs.existsSync(entry)) return { ok: false, reason: 'missing_entry' };
  try {
    const child = spawnImpl(process.execPath, [entry, '--http-daemon', '--port', String(agyPort)], {
      cwd: agyDir,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
      env: { ...process.env, AGY_HTTP_DAEMON: '1' },
    });
    child?.unref?.();
  } catch (err) {
    return { ok: false, reason: String(err?.message || err) };
  }
  const deadline = Date.now() + 2400;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 220));
    const probe = await probeLocalJson(`http://127.0.0.1:${agyPort}/status`, 500, fetchImpl);
    if (probe.ok && probe.data && typeof probe.data.version === 'string' && probe.data.version) {
      return { ok: true, version: probe.data.version, elapsedMs: probe.elapsedMs };
    }
  }
  return { ok: false, reason: 'start_timeout' };
}

function startDetachedVectorBuild(cfg, dbPath, syncImpl = syncVectorIndex) {
  const vecOpts = {
    embeddingProvider: cfg?.search?.embeddingProvider,
    modelProfile: cfg?.search?.vectorModel,
    ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
    geminiEmbedModel: cfg?.search?.geminiEmbedModel,
  };
  if (syncImpl !== syncVectorIndex) {
    void Promise.resolve().then(() => syncImpl(null, { ...vecOpts, dbPath })).catch(() => {});
    return true;
  }
  if (!dbPath || dbPath === ':memory:') return false;
  void (async () => {
    let bgDb = null;
    try {
      bgDb = openDatabase(dbPath);
      const prov = normalizeEmbeddingProvider(vecOpts.embeddingProvider);
      const vst = prov === 'onnx' ? getVectorStatus(vecOpts) : null;
      if (prov === 'onnx' && (!vst?.runtimeInstalled || !vst?.modelCached)) {
        await startVectorInstallAndIndex(bgDb, vecOpts);
      } else {
        await syncVectorIndex(bgDb, vecOpts);
      }
    } catch {} finally {
      try { bgDb?.close?.(); } catch {}
    }
  })();
  return true;
}

async function runSafeAutoHealPass({
  db, dbPath, rawCfg, cfg, hostSource, hostNorm, apps, codexVerification, locksDir,
  daemonCheck, sqliteCheck, ideCheck, searchCheck, deep,
  agyInst, agyPort, agyProbe, agyExpected, agyFailure, corePort, coreProbe, fetchImpl, spawnImpl, skipDaemonSpawn,
  ensureCoreDaemonImpl,
  vectorsDbPath, vectorStatus, syncVectorIndexImpl, persistAutoHeal = false,
}) {
  const actions = [];
  const resolvedIds = [];
  let nextDaemon = daemonCheck;
  let nextSqlite = sqliteCheck;
  let nextIde = ideCheck;
  let nextSearch = searchCheck;
  let attempted = false;

  // 1. Always reap dead-PID .boot.lock files silently (zero side effects)
  const cleanedLocks = cleanDeadBootLocks(locksDir);
  if (cleanedLocks > 0) {
    attempted = true;
    actions.push(`Cleaned ${cleanedLocks} stale lockfile(s)`);
  }

  // 1a. Auto-start offline CrossMem Core daemon (:39229) when unreachable (crossmem#18)
  const canSpawnCore = typeof ensureCoreDaemonImpl === 'function'
    || (!skipDaemonSpawn && process.env.CROSSMEM_NO_DAEMON !== '1' && !process.env.NODE_TEST_CONTEXT);
  if (
    nextDaemon?.status === 'error'
    && nextDaemon?.repairAction === 'restart_daemon'
    && canSpawnCore
    && canAttemptAutoHeal(`${hostSource}:core_daemon`)
  ) {
    attempted = true;
    const startedCore = await tryStartCoreDaemon({
      corePort,
      fetchImpl,
      skipDaemonSpawn,
      ensureCoreDaemonImpl,
    });
    if (startedCore.ok) {
      actions.push(`Auto-started CrossMem Core daemon (:${corePort})`);
      const agyOkNow = Boolean(agyProbe?.ok && agyProbe?.data && typeof agyProbe.data.version === 'string' && agyProbe.data.version);
      if (hostNorm === 'agy' && agyExpected && !agyOkNow) {
        const canStartAgy = Boolean(agyInst?.dir && fs.existsSync(path.join(agyInst.dir, 'index.js')));
        nextDaemon = {
          id: 'daemons',
          status: 'error',
          summary: `AntiGravity Features daemon (:${agyPort}) offline`,
          summaryKey: 'diagSumDaemonAgyOff',
          summaryParams: { agyPort },
          detail: `core(:${corePort})=ok (${startedCore.elapsedMs ?? 0}ms, auto-started) · agy(:${agyPort})=${agyFailure || 'offline'} · ${canStartAgy ? 'Click Fix to start the Features daemon' : 'Restart AntiGravity and check the Features server'}`,
          fixable: canStartAgy,
          repairAction: canStartAgy ? 'start_agy_daemon' : '',
          actionKind: canStartAgy ? 'repair' : 'recheck_report',
        };
      } else if (agyExpected && !agyOkNow) {
        nextDaemon = {
          id: 'daemons',
          status: 'ok',
          summary: `CrossMem Core (:${corePort}) OK · AGY standby`,
          summaryKey: 'diagSumDaemonCoreStandby',
          summaryParams: { corePort },
          detail: `core(:${corePort})=ok (${startedCore.elapsedMs ?? 0}ms, auto-started) · AntiGravity IDE not active`,
          fixable: false,
          repairAction: '',
        };
        resolvedIds.push('daemons');
      } else {
        nextDaemon = {
          id: 'daemons',
          status: 'ok',
          summary: agyOkNow
            ? `Daemons OK (Core :${corePort} · AGY :${agyPort})`
            : `CrossMem Core (:${corePort}) OK`,
          summaryKey: agyOkNow ? 'diagSumDaemonAllOk' : 'diagSumDaemonCoreOk',
          summaryParams: { corePort, agyPort },
          detail: `core=${startedCore.elapsedMs ?? 0}ms (auto-started)${agyOkNow ? ` · agy=${agyProbe.elapsedMs}ms` : ''}`,
          fixable: false,
          repairAction: '',
        };
        resolvedIds.push('daemons');
      }
    } else if (!startedCore.skipped && startedCore.reason) {
      nextDaemon = {
        ...nextDaemon,
        detail: `${nextDaemon.detail ? `${nextDaemon.detail} · ` : ''}start_failed=${startedCore.reason}`,
      };
    }
  }

  // 1b. Auto-start offline AntiGravity Features HTTP daemon (:39228) when installed & expected
  if (
    nextDaemon?.status === 'error'
    && nextDaemon?.repairAction === 'start_agy_daemon'
    && agyInst?.dir
    && !skipDaemonSpawn
    && process.env.CROSSMEM_NO_DAEMON !== '1'
    && canAttemptAutoHeal(`${hostSource}:daemons`)
  ) {
    attempted = true;
    const started = await tryStartAgyFeaturesDaemon({
      agyDir: agyInst.dir,
      agyPort,
      fetchImpl,
      spawnImpl,
      skipDaemonSpawn,
    });
    if (started.ok) {
      actions.push(`Auto-started AntiGravity Features daemon (:${agyPort})`);
      resolvedIds.push('daemons');
      nextDaemon = {
        id: 'daemons',
        status: 'ok',
        summary: `Daemons OK (Core :${corePort} · AGY :${agyPort})`,
        summaryKey: 'diagSumDaemonAllOk',
        summaryParams: { corePort, agyPort },
        detail: `core=${coreProbe?.elapsedMs ?? 0}ms · agy=${started.elapsedMs ?? 0}ms (auto-started)`,
        fixable: false,
        repairAction: '',
      };
    }
  }

  // 2. SQLite WAL TRUNCATE checkpoint when WAL >= 64 MB (PASSIVE leaves giant .db-wal files unshrunk on disk!)
  if (
    nextSqlite?.status !== 'ok'
    && nextSqlite?.repairAction === 'wal_checkpoint'
    && db && typeof db.exec === 'function'
    && canAttemptAutoHeal(`${hostSource}:sqlite`)
  ) {
    attempted = true;
    const cp = checkpointSqliteWal(db);
    if (cp.ok) {
      actions.push(`Auto-checkpointed SQLite WAL (${cp.mode})`);
      nextSqlite = checkSqliteHealth(db, dbPath, cfg, { deep, vectorsDbPath, vectorStatus });
      if (nextSqlite.status === 'ok') resolvedIds.push('sqlite');
    }
  }

  // 2a. Auto-heal orphaned v1.12.26 per-IDE vectorEnabled=true flag left behind after global ONNX uninstall (crossmem#17)
  if (
    nextSqlite?.status === 'warn'
    && nextSqlite?.repairAction === 'build_vectors'
    && hostNorm
    && rawCfg?.ui?.vectorAutoBootstrapOff === true
    && rawCfg?.search?.vectorEnabled === false
    && rawCfg?.profiles?.[hostNorm]?.search?.vectorEnabled === true
    && canAttemptAutoHeal(`${hostSource}:vectors_orphan`)
  ) {
    const vecSt = vectorStatus || getVectorStatus({
      embeddingProvider: cfg?.search?.embeddingProvider,
      modelProfile: cfg?.search?.vectorModel,
      ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
      geminiEmbedModel: cfg?.search?.geminiEmbedModel,
    });
    if (normalizeEmbeddingProvider(cfg?.search?.embeddingProvider) === 'onnx' && !vecSt?.busy && !vecSt?.runtimeInstalled && !vecSt?.modelCached) {
      attempted = true;
      if (persistAutoHeal) {
        try { patchIdeProfile(hostNorm, { search: { vectorEnabled: false } }); } catch {}
      }
      const healedCfg = { ...cfg, search: { ...(cfg.search || {}), vectorEnabled: false } };
      actions.push(`Cleared orphaned ${hostNorm} semantic vector flag after runtime uninstall`);
      nextSqlite = checkSqliteHealth(db, dbPath, healedCfg, { deep, vectorsDbPath, vectorStatus });
      nextSearch = checkSearchIndexHealth(db, healedCfg);
      if (nextSqlite.status === 'ok') resolvedIds.push('sqlite');
    }
  }

  // 2b. Auto-build missing vectors.db ONLY when local ONNX runtime + model are already cached (zero surprise download)
  if (
    nextSqlite?.status === 'warn'
    && nextSqlite?.repairAction === 'build_vectors'
    && cfg?.search?.vectorEnabled
    && dbPath && dbPath !== ':memory:'
    && canAttemptAutoHeal(`${hostSource}:vectors`)
  ) {
    const vecSt = vectorStatus || getVectorStatus({
      embeddingProvider: cfg?.search?.embeddingProvider,
      modelProfile: cfg?.search?.vectorModel,
      ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
      geminiEmbedModel: cfg?.search?.geminiEmbedModel,
    });
    if (!vecSt?.busy && vecSt?.runtimeInstalled && vecSt?.modelCached) {
      attempted = true;
      if (startDetachedVectorBuild(cfg, dbPath, syncVectorIndexImpl || syncVectorIndex)) {
        actions.push('Auto-started local semantic vector index build (vectors.db)');
        nextSqlite = checkSqliteHealth(db, dbPath, cfg, {
          deep,
          vectorsDbPath,
          vectorStatus: { ...vecSt, busy: true, phase: 'indexing' },
        });
        if (nextSqlite.status === 'ok') resolvedIds.push('sqlite');
      }
    }
  }

  // 3. Rebuild corrupted FTS5 virtual table automatically
  if (
    nextSearch?.status === 'error'
    && nextSearch?.repairAction === 'reindex'
    && db && typeof db.exec === 'function'
    && canAttemptAutoHeal(`${hostSource}:search_index`)
  ) {
    attempted = true;
    try {
      db.exec("INSERT INTO messages_fts(messages_fts) VALUES('rebuild');");
      actions.push('Auto-rebuilt FTS5 search index');
      nextSearch = checkSearchIndexHealth(db, cfg);
      if (nextSearch.status === 'ok') resolvedIds.push('search_index');
    } catch {}
  }

  // 4. Re-sync hooks ONLY for the active host IDE when auto-injection or background recording is enabled
  // (never silently touch unconfigured neighbor IDEs, manually disabled hooks, or Codex trust-gated hooks).
  const activeEff = hostNorm ? resolveEffectiveConfig(rawCfg, hostNorm) : null;
  const activeProfile = activeEff?.chronicle || null;
  const activeWantInject = Boolean(hostNorm && activeProfile?.injectMode !== 'on_demand');
  const activeWantRecord = Boolean(
    hostNorm
    && hostNorm !== 'codex'
    && activeProfile?.recordEnabled !== false
    && activeEff?.modules?.projectMemoryEnabled !== false
  );
  if (
    nextIde?.status !== 'ok'
    && !nextIde?.secondaryOnly
    && nextIde?.repairAction === 'resync_hooks'
    && (activeWantInject || activeWantRecord)
    && canAttemptAutoHeal(`${hostSource}:ide_integration`)
  ) {
    attempted = true;
    try {
      syncBundledCrossmemSkills({ dryRun: false });
      const syncRes = syncAllIdeHooks(String(activeProfile?.injectMode || 'on_demand'), {
        cfg: rawCfg,
        apps,
        targets: [hostNorm],
        onlyDetected: true,
        usePerIdeConfig: true,
        preserveDisabled: true,
      });
      const ok = Boolean(syncRes?.results?.[hostNorm]?.ok && !syncRes?.results?.[hostNorm]?.skipped);
      if (ok) {
        actions.push(`Auto-synced ${hostNorm} hooks & skills`);
        nextIde = checkIdeIntegrationHealth(rawCfg, hostSource, { apps, codexVerification, locksDir });
        if (nextIde.status === 'ok' || nextIde.secondaryOnly) resolvedIds.push('ide_integration');
      }
    } catch {}
  }

  return { attempted, actions, resolvedIds, daemonCheck: nextDaemon, sqliteCheck: nextSqlite, ideCheck: nextIde, searchCheck: nextSearch };
}

function resolveLocalOllamaCompatRoot(cfg, prov) {
  const ch = cfg?.chronicle || {};
  const compactRes = resolveTaskEngineChain(cfg, 'compact');
  const routing = compactRes.routing;
  const compact = cfg?.modules?.smartCompactEnabled === false ? [] : compactRes.chain;
  const record = (ch.recordEnabled === false || cfg?.modules?.projectMemoryEnabled === false)
    ? []
    : resolveTaskEngineChain(cfg, 'chronicle').chain;
  const chain = [...new Set([...compact, ...record])];
  if (!chain.includes('openai-compat')) return '';
  const conns = Array.isArray(prov?.connections) ? prov.connections : [];
  const wantedIds = [
    routing?.connectionByTask?.compact,
    routing?.connectionByTask?.chronicle,
    ch.activeConnectionId,
  ].map((x) => String(x || '').trim()).filter(Boolean);
  const activeConn = wantedIds
    .map((id) => conns.find((c) => c && c.id === id && c.protocol === 'openai-compat'))
    .find(Boolean) || null;
  const base = String(activeConn?.baseUrl || prov?.openaiBaseUrl || process.env.CROSSMEM_OPENAI_BASE_URL || '').trim();
  if (!/^https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):11434(?:\/|$)/i.test(base)) return '';
  return base.replace(/\/+$/, '').replace(/\/v1$/i, '');
}

/**
 * Runs 6 fast self-diagnostic checks across daemons, SQLite, IDE hooks, AI providers,
 * search index, and sanitized error logs.
 */
export async function runSelfDiagnostics(opts = {}) {
  const t0 = Date.now();
  const hostSource = String(opts.hostSource || '').trim().toLowerCase() || 'webui';
  const rawCfg = opts.cfg || loadConfig();
  const hostNorm = normalizeIdeId(hostSource);
  const cfg = hostNorm
    ? resolveEffectiveConfig(rawCfg, hostNorm)
    : rawCfg;
  const db = opts.db || null;
  const dbPath = opts.dbPath || getPaths().dbPath;
  const agyPort = Number(opts.agyPort || resolveActiveAgyDaemonPort());
  const corePort = Number(opts.corePort || resolveActiveCoreDaemonPort());
  const expectedOwnerId = opts.ownerId !== undefined ? String(opts.ownerId || '') : resolveUserPorts().ownerId;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const probeTimeoutMs = Number(opts.probeTimeoutMs || 1400);

  const agyInst = (() => {
    try { return detectAntigravityFeaturesInstalled(); } catch { return { installed: false, version: '' }; }
  })();

  const apps = opts.apps || detectDesktopApps(rawCfg) || {};

  // 1. Probe local daemons, Ollama (only if configured in active AI chain), and Codex hooks in parallel
  const provSnapshot = opts.providersOverride || loadProvidersSafe();
  const aiChainEarly = [
    ...(cfg?.modules?.smartCompactEnabled === false ? [] : resolveTaskEngineChain(cfg, 'compact').chain),
    ...((cfg?.chronicle?.recordEnabled === false || cfg?.modules?.projectMemoryEnabled === false) ? [] : resolveTaskEngineChain(cfg, 'chronicle').chain),
  ];
  const needsOllamaProbe = aiChainEarly.includes('ollama');
  const ollamaCompatRoot = !needsOllamaProbe ? resolveLocalOllamaCompatRoot(cfg, provSnapshot) : '';
  const ollamaBase = String(provSnapshot?.ollamaUrl || process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  const ollamaProbeRoot = needsOllamaProbe ? ollamaBase : ollamaCompatRoot;
  const codexProbeNeeded = Boolean(apps.codex?.detected || opts.codexHookProbe || hostNorm === 'codex');
  const [coreProbe, agyProbe, codexVerification, ollamaProbe] = await Promise.all([
    opts.inCoreDaemon
      ? Promise.resolve({ ok: true, status: 200, elapsedMs: 0, data: { ok: true, daemon: 'crossmem-core', version: getCurrentCrossmemVersion() } })
      : probeLocalJson(`http://127.0.0.1:${corePort}/api/daemon/health`, probeTimeoutMs, fetchImpl),
    probeLocalJson(`http://127.0.0.1:${agyPort}/status`, probeTimeoutMs, fetchImpl),
    (codexProbeNeeded && opts.skipCodexTrustProbe !== true)
      ? probeCodexHooksVerification({
          cfg: rawCfg,
          force: Boolean(opts.deep),
          mockProbe: opts.codexHookProbe,
          codexHome: opts.codexHome,
          hooksPath: opts.codexHooksPath,
          locksDir: opts.locksDir,
        }).catch(() => null)
      : Promise.resolve(null),
    ollamaProbeRoot
      ? probeLocalJson(`${ollamaProbeRoot}/api/tags`, Math.min(probeTimeoutMs, 1000), fetchImpl)
      : Promise.resolve(null),
  ]);

  let daemonCheck;
  const coreForeign = Boolean(coreProbe.ok && isForeignOwnerId(coreProbe.data?.ownerId, expectedOwnerId));
  const agyForeign = Boolean(agyProbe.ok && isForeignOwnerId(agyProbe.data?.ownerId, expectedOwnerId));
  if (coreForeign) {
    coreProbe.ok = false;
    coreProbe.status = 409;
    coreProbe.error = 'foreign_user_port_conflict';
  }
  if (agyForeign) {
    agyProbe.ok = false;
    agyProbe.status = 409;
    agyProbe.error = 'foreign_user_port_conflict';
  }
  const coreOk = Boolean(coreProbe.ok && coreProbe.data?.ok);
  const agyOk = Boolean(agyProbe.ok && agyProbe.data && typeof agyProbe.data.version === 'string' && agyProbe.data.version);
  const agyFailure = agyProbe.error || (agyProbe.ok ? 'invalid /status' : 'HTTP ' + agyProbe.status);
  // Standalone CrossMem's AGY sidecar does not require the optional Features daemon.
  const agyExpected = Boolean((apps.antigravity?.featuresInstalled ?? agyInst?.installed) || apps.antigravity?.featuresConfigured);
  const agyDir = agyInst?.dir
    || (agyExpected && fs.existsSync(path.join(os.homedir(), '.antigravity-features-v2', 'index.js'))
      ? path.join(os.homedir(), '.antigravity-features-v2')
      : '');
  const agyInstResolved = agyDir ? { ...agyInst, installed: true, dir: agyDir } : agyInst;
  if (!coreOk) {
    daemonCheck = {
      id: 'daemons',
      status: 'error',
      summary: `CrossMem daemon (:${corePort}) unreachable`,
      summaryKey: 'diagSumDaemonCoreErr',
      summaryParams: { corePort },
      detail: `core=${coreProbe.error || `HTTP ${coreProbe.status}`} · agy(:${agyPort})=${agyOk ? 'ok' : 'offline'}`,
      fixable: true,
      repairAction: 'restart_daemon',
    };
  } else if (hostNorm === 'agy' && agyExpected && !agyOk) {
    const canStartAgy = Boolean(agyDir && fs.existsSync(path.join(agyDir, 'index.js')));
    daemonCheck = {
      id: 'daemons',
      status: 'error',
      summary: `AntiGravity Features daemon (:${agyPort}) offline`,
      summaryKey: 'diagSumDaemonAgyOff',
      summaryParams: { agyPort },
      detail: `core(:${corePort})=ok (${coreProbe.elapsedMs}ms) · agy(:${agyPort})=${agyFailure} · ${canStartAgy ? 'Click Fix to start the Features daemon' : 'Restart AntiGravity and check the Features server'}`,
      fixable: canStartAgy,
      repairAction: canStartAgy ? 'start_agy_daemon' : '',
      actionKind: canStartAgy ? 'repair' : 'recheck_report',
    };
  } else if (agyExpected && !agyOk) {
    daemonCheck = {
      id: 'daemons',
      status: 'ok',
      summary: `CrossMem Core (:${corePort}) OK · AGY standby`,
      summaryKey: 'diagSumDaemonCoreStandby',
      summaryParams: { corePort },
      detail: `core(:${corePort})=ok (${coreProbe.elapsedMs}ms) · AntiGravity IDE not active`,
      fixable: false,
      repairAction: '',
    };
  } else {
    daemonCheck = {
      id: 'daemons',
      status: 'ok',
      summary: agyOk
        ? `Daemons OK (Core :${corePort} · AGY :${agyPort})`
        : `CrossMem Core (:${corePort}) OK`,
      summaryKey: agyOk ? 'diagSumDaemonAllOk' : 'diagSumDaemonCoreOk',
      summaryParams: { corePort, agyPort },
      detail: `core=${coreProbe.elapsedMs}ms${agyOk ? ` · agy=${agyProbe.elapsedMs}ms` : ''}`,
      fixable: false,
      repairAction: '',
    };
  }

  // Keep the six-check contract and give an unreachable daemon precedence.
  if (daemonCheck.status === 'ok') {
    let health = coreProbe.data;
    if (opts.inCoreDaemon) {
      try { health = codexHealthProviders.get(db)?.(); } catch { health = null; }
    }
    if (health?.codexConnected === true) {
      const issue = codexBridgeIssue(health.codexOverview);
      if (issue) Object.assign(daemonCheck, issue);
    }
  }

  // 2–6. Synchronous fast checks (scan logs first so AGY CLI sign-in hints feed into ai_providers)
  const logScan = collectRecentSanitizedLogErrors(opts.extraLogPaths || []);
  let sqliteCheck = checkSqliteHealth(db, dbPath, cfg, {
    deep: Boolean(opts.deep),
    vectorsDbPath: opts.vectorsDbPath,
    vectorStatus: opts.vectorStatus,
  });
  let ideCheck = checkIdeIntegrationHealth(rawCfg, hostSource, { apps, codexVerification, locksDir: opts.locksDir });
  const aiCheck = checkAiProvidersHealth(cfg, {
    agyProbe,
    ollamaProbe,
    providers: provSnapshot,
    hasProvidersOverride: Boolean(opts.providersOverride),
    cliToolsOverride: opts.cliToolsOverride,
    cliAuthStatus: opts.cliAuthStatus,
    agySignInLogTs: logScan.agySignInTs,
    agyRegionBlockLogTs: logScan.agyRegionBlockTs,
  });
  let searchCheck = checkSearchIndexHealth(db, cfg);

  // Level 1: Safe, rate-limited background auto-heal for non-destructive local issues
  // (never restarts active IDE windows, never touches unconfigured neighbor IDEs or API keys).
  const autoHealEnabled = opts.autoHeal === true || (opts.autoHeal !== false && dbPath !== ':memory:');
  const autoHeal = { attempted: false, actions: [], resolvedIds: [] };
  if (autoHealEnabled) {
    const healOutcome = await runSafeAutoHealPass({
      db,
      dbPath,
      rawCfg,
      cfg,
      hostSource,
      hostNorm,
      apps,
      codexVerification,
      locksDir: opts.locksDir,
      daemonCheck,
      sqliteCheck,
      ideCheck,
      searchCheck,
      deep: Boolean(opts.deep),
      agyInst: agyInstResolved,
      agyPort,
      agyProbe,
      agyExpected,
      agyFailure,
      corePort,
      coreProbe,
      fetchImpl,
      spawnImpl: opts.spawnImpl || spawn,
      skipDaemonSpawn: Boolean(opts.skipDaemonSpawn || (opts.fetchImpl && !opts.spawnImpl && typeof opts.ensureCoreDaemonImpl !== 'function')),
      ensureCoreDaemonImpl: opts.ensureCoreDaemonImpl,
      vectorsDbPath: opts.vectorsDbPath,
      vectorStatus: opts.vectorStatus,
      syncVectorIndexImpl: opts.syncVectorIndexImpl,
      persistAutoHeal: !opts.cfg || opts.persistAutoHeal === true,
    });
    if (healOutcome.attempted) {
      autoHeal.attempted = true;
      autoHeal.actions = healOutcome.actions;
      autoHeal.resolvedIds = healOutcome.resolvedIds;
      daemonCheck = healOutcome.daemonCheck || daemonCheck;
      sqliteCheck = healOutcome.sqliteCheck;
      ideCheck = healOutcome.ideCheck;
      searchCheck = healOutcome.searchCheck;
    }
  }

  // 6. Recent sanitized log error summary
  const logsCheck = {
    id: 'recent_logs',
    status: logScan.criticalCount >= 3 ? 'error' : (logScan.active.length ? 'warn' : 'ok'),
    summary: logScan.active.length
      ? logScan.active.length + ' recent or undated error line(s) in logs'
      : 'No errors in the last 30 minutes',
    summaryKey: logScan.active.length ? 'diagSumLogsWarn' : 'diagSumLogsClean',
    summaryParams: { n: logScan.active.length },
    detail: logScan.active.at(-1) || (logScan.historicalCount
      ? logScan.historicalCount + ' older error line(s) retained in the diagnostic history.'
      : 'Logs clean (secrets & paths auto-redacted).'),
    metrics: { active:logScan.active.length, historical:logScan.historicalCount },
    fixable: false,
    repairAction: '',
    actionKind: logScan.active.length ? 'recheck_report' : '',
  };

  if (daemonCheck.status !== 'ok' && !daemonCheck.actionKind) {
    daemonCheck.actionKind = daemonCheck.fixable ? 'repair' : 'recheck_report';
  }
  if (sqliteCheck.status !== 'ok' && !sqliteCheck.actionKind) {
    sqliteCheck.actionKind = sqliteCheck.fixable ? 'repair' : 'recheck_report';
  }
  if (searchCheck.status !== 'ok' && !searchCheck.actionKind) {
    searchCheck.actionKind = searchCheck.fixable ? 'repair' : 'recheck_report';
  }

  const checks = [daemonCheck, sqliteCheck, ideCheck, aiCheck, searchCheck, logsCheck];
  const summary = { ok: 0, warn: 0, error: 0 };
  let actionableWarn = 0;
  for (const c of checks) {
    if (c.status === 'error') summary.error++;
    else if (c.status === 'warn') {
      summary.warn++;
      if (!c.secondaryOnly) actionableWarn++;
    } else summary.ok++;
  }
  const overall = summary.error > 0 ? 'error' : (actionableWarn > 0 ? 'warn' : 'ok');
  const workerUrl = resolveBugReportWorkerUrl(cfg);

  const detectUiLangCode = () => {
    const raw = String(opts.uiLang || cfg?.ui?.lang || rawCfg?.ui?.lang || '').trim();
    const fallbackLocale = (() => {
      try { return String(Intl.DateTimeFormat().resolvedOptions().locale || '').trim(); } catch { return ''; }
    })();
    const candidate = (raw || fallbackLocale).replace(/_/g, '-');
    const m = candidate.match(/^([a-z]{2,3})(?:-([A-Za-z0-9]{2,4}))?/i);
    if (!m) return 'en';
    const base = m[1].toLowerCase();
    const reg = m[2] ? m[2].toUpperCase() : '';
    if (base === 'zh' && (reg === 'TW' || reg === 'HK' || reg === 'HANT')) return 'zh-TW';
    if (base === 'zh') return 'zh-CN';
    if (base === 'pt' && reg === 'BR') return 'pt-BR';
    return base;
  };

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    elapsedMs: Date.now() - t0,
    overall,
    summary,
    autoHeal,
    env: {
      product: hostSource === 'agy' && agyOk ? 'antigravity-features+crossmem' : 'crossmem',
      crossmemVersion: String(getCurrentCrossmemVersion() || 'unknown'),
      antigravityFeaturesVersion: String(agyProbe?.data?.version || agyInst?.version || ''),
      hostSource,
      uiLang: detectUiLangCode(),
      os: `${process.platform} ${os.release()}`,
      arch: process.arch,
      node: process.version,
    },
    checks,
    recentErrors: logScan.lines,
    reportChannels: {
      githubIssueBase: `${hostSource === 'agy' ? DEFAULT_AGY_GITHUB_REPO : DEFAULT_GITHUB_REPO}/issues/new`,
      workerUrl,
      workerReady: Boolean(workerUrl),
    },
  };
}

/**
 * 1-click non-destructive self-repair:
 * cleans stale dead-PID lockfiles, checkpoints SQLite WAL, resyncs IDE skills/hooks,
 * and triggers hot backend reload on AntiGravity daemon if degraded.
 */
export async function runSelfRepair(opts = {}) {
  const actions = [];
  const rawCfg = opts.cfg || loadConfig();
  const db = opts.db || null;
  const hostSource = String(opts.hostSource || 'webui').toLowerCase();
  const hostNorm = normalizeIdeId(hostSource);
  const cfg = hostNorm ? resolveEffectiveConfig(rawCfg, hostNorm) : rawCfg;
  const agyPort = Number(opts.agyPort || resolveActiveAgyDaemonPort());
  const fetchImpl = opts.fetchImpl || globalThis.fetch;

  // 1. Clean stale dead-PID boot lockfiles (>15s old)
  try {
    const { locksDir } = getPaths();
    if (fs.existsSync(locksDir)) {
      let cleaned = 0;
      const now = Date.now();
      for (const name of fs.readdirSync(locksDir)) {
        if (!name.endsWith('.boot.lock')) continue;
        const full = path.join(locksDir, name);
        try {
          const st = fs.statSync(full);
          if (now - st.mtimeMs < 15_000) continue;
          let ownerAlive = false;
          try {
            const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
            if (Number(raw?.pid) > 0) {
              try { process.kill(Number(raw.pid), 0); ownerAlive = true; } catch (e) { ownerAlive = e?.code === 'EPERM'; }
            }
          } catch {}
          if (!ownerAlive) {
            fs.unlinkSync(full);
            cleaned++;
          }
        } catch {}
      }
      if (cleaned > 0) actions.push(`Cleaned ${cleaned} stale lockfile(s)`);
    }
  } catch {}

  // 2. SQLite WAL TRUNCATE checkpoint (shrinks large .db-wal files back to 0 bytes when possible)
  if (db && typeof db.exec === 'function') {
    const cp = checkpointSqliteWal(db);
    if (cp.ok) {
      actions.push(`SQLite WAL checkpoint completed (${cp.mode})`);
    } else {
      actions.push('SQLite WAL checkpoint skipped (database busy)');
    }
  }

  // 2b. Build missing semantic vectors.db in the background on explicit 1-click Repair (Issue #32)
  if (cfg?.search?.vectorEnabled && opts.skipVectorBuild !== true) {
    const vecPath = opts.vectorsDbPath || getPaths().vectorsDbPath;
    const targetDbPath = opts.dbPath || getPaths().dbPath;
    if (!fs.existsSync(vecPath) && targetDbPath && targetDbPath !== ':memory:') {
      const vecSt = opts.vectorStatus || getVectorStatus({
        embeddingProvider: cfg?.search?.embeddingProvider,
        modelProfile: cfg?.search?.vectorModel,
        ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
        geminiEmbedModel: cfg?.search?.geminiEmbedModel,
      });
      if (!vecSt?.busy && startDetachedVectorBuild(cfg, targetDbPath, opts.syncVectorIndexImpl || syncVectorIndex)) {
        actions.push('Started background semantic vector index build (vectors.db)');
      }
    }
  }

  // 3. Re-sync bundled skills & configured IDE hooks
  if (opts.skipHookSync !== true) {
    try {
      syncBundledCrossmemSkills({ dryRun: false });
      actions.push('Synchronized CrossMem IDE skills');
    } catch {}
    try {
      const syncRes = syncAllIdeHooks(String(cfg?.chronicle?.injectMode || 'on_demand'), {
        cfg: rawCfg,
        targets: 'all',
        onlyDetected: true,
        usePerIdeConfig: true,
      });
      const syncedNames = Object.entries(syncRes?.results || {})
        .filter(([, r]) => r && r.ok && !r.skipped)
        .map(([id]) => id);
      if (syncedNames.length) actions.push(`Verified IDE hooks (${syncedNames.join(', ')})`);
    } catch {}
  }

  // 3b. Ensure CrossMem Core daemon is running when unreachable (crossmem#18)
  const corePort = Number(opts.corePort || resolveActiveCoreDaemonPort());
  const expectedOwnerId = opts.ownerId !== undefined ? String(opts.ownerId || '') : (CURRENT_OWNER_ID || resolveUserPorts().ownerId);
  const skipCoreSpawn = Boolean(
    opts.inCoreDaemon
    || opts.skipDaemonSpawn
    || (opts.fetchImpl && !opts.spawnImpl && typeof opts.ensureCoreDaemonImpl !== 'function')
  );
  if (!skipCoreSpawn) {
    try {
      const coreProbe = await probeLocalJson(`http://127.0.0.1:${corePort}/api/daemon/health`, 800, fetchImpl);
      const coreOkNow = Boolean(coreProbe.ok && coreProbe.data?.ok && !isForeignOwnerId(coreProbe.data?.ownerId, expectedOwnerId));
      if (!coreOkNow) {
        const startedCore = await tryStartCoreDaemon({
          corePort,
          fetchImpl,
          skipDaemonSpawn: false,
          ensureCoreDaemonImpl: opts.ensureCoreDaemonImpl,
        });
        if (startedCore.ok) {
          actions.push(`Started CrossMem Core daemon (:${corePort})`);
        }
      }
    } catch {}
  }

  // 4. Reload or start AntiGravity Features backend daemon if reachable or offline while installed
  if (hostSource === 'agy' || opts.reloadAgy) {
    try {
      const probe = await probeLocalJson(`http://127.0.0.1:${agyPort}/status`, 1000, fetchImpl);
      if (probe.ok && !isForeignOwnerId(probe.data?.ownerId, expectedOwnerId)) {
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 1500);
        try {
          const r = await fetchImpl(`http://127.0.0.1:${agyPort}/api/reload-backend`, { method: 'POST', signal: ctrl.signal });
          if (r.ok) actions.push(`Triggered AntiGravity daemon (:${agyPort}) hot reload`);
        } finally {
          clearTimeout(tm);
        }
      } else {
        const agyInst = (() => {
          try { return detectAntigravityFeaturesInstalled(); } catch { return { installed: false, dir: '' }; }
        })();
        const repairAgyDir = agyInst?.dir
          || (fs.existsSync(path.join(os.homedir(), '.antigravity-features-v2', 'index.js'))
            ? path.join(os.homedir(), '.antigravity-features-v2')
            : '');
        if (repairAgyDir) {
          const started = await tryStartAgyFeaturesDaemon({
            agyDir: repairAgyDir,
            agyPort,
            fetchImpl,
            spawnImpl: opts.spawnImpl || spawn,
            skipDaemonSpawn: Boolean(opts.skipDaemonSpawn || (opts.fetchImpl && !opts.spawnImpl)),
          });
          if (started.ok) actions.push(`Started AntiGravity Features daemon (:${agyPort})`);
        }
      }
    } catch {}
  }

  // Brief settle before re-running diagnostics
  if (actions.some((a) => a.includes('hot reload'))) {
    await new Promise((r) => setTimeout(r, 450));
  }

  const diagnostics = await runSelfDiagnostics(opts);
  return {
    ok: true,
    actions,
    diagnostics,
  };
}

/**
 * Builds a strictly anonymized Markdown + JSON bug report bundle AND a prefilled GitHub Issue URL.
 * Zero API keys, zero chat texts, zero usernames/paths, zero project names.
 */
export function buildAnonymizedBugReport(diag, opts = {}) {
  const reportId = crypto.randomBytes(4).toString('hex');
  const createdAt = new Date().toISOString();
  const env = diag?.env || {};
  const checks = Array.isArray(diag?.checks) ? diag.checks : [];
  const userNote = sanitizeForBugReport(String(opts.userNote || '').trim(), { maxLen: 600 });
  const recentErrors = (Array.isArray(diag?.recentErrors) ? diag.recentErrors : [])
    .slice(-MAX_DIAG_LOG_LINES)
    .map((l) => sanitizeForBugReport(String(l || ''), { maxLen: 260 }))
    .filter(Boolean);

  const failingChecks = checks.filter((c) => c.status === 'error' || c.status === 'warn');
  const failingTag = failingChecks.map((c) => c.id).join(', ') || 'general';
  const title = sanitizeForBugReport(
    `[Diagnostics ${reportId}] ${env.hostSource || 'crossmem'} · ${diag?.overall || 'report'} (${failingTag})`,
    { maxLen: 140 },
  );

  const checkRows = checks.map((c) => {
    const icon = c.status === 'error' ? '❌' : (c.status === 'warn' ? '⚠️' : '✅');
    const sum = sanitizeForBugReport(String(c.summary || ''), { maxLen: 180 });
    const det = sanitizeForBugReport(String(c.detail || ''), { maxLen: 220 });
    return `- ${icon} **${c.id}** (\`${c.status}\`): ${sum}${det ? ` — ${det}` : ''}`;
  });

  const uiLangRaw = String(opts.uiLang || env.uiLang || '').trim();
  const uiLang = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,4})?$/.test(uiLangRaw) ? uiLangRaw : '';
  const mdParts = [
    `### Anonymized Self-Diagnostics Report (\`${reportId}\`)`,
    '',
    `- **Product:** ${env.product || 'crossmem'}`,
    `- **CrossMem:** v${env.crossmemVersion || 'unknown'}${env.antigravityFeaturesVersion ? ` · **AntiGravity Features:** v${env.antigravityFeaturesVersion}` : ''}`,
    `- **IDE:** \`${env.hostSource || 'unknown'}\`${uiLang ? ` · **UI Language:** \`${uiLang}\`` : ''}`,
    `- **Environment:** \`${env.os || process.platform}\` (${env.arch || process.arch}) · Node \`${env.node || process.version}\``,
    `- **Overall Health:** \`${diag?.overall || 'unknown'}\` (${createdAt})`,
  ];
  if (userNote) {
    mdParts.push('', '### User Note', userNote);
  }
  mdParts.push('', '### Subsystem Checks (6)', ...checkRows);
  if (recentErrors.length > 0) {
    mdParts.push('', '### Recent Sanitized Errors (max 25 lines)', '```text', ...recentErrors, '```');
  } else {
    mdParts.push('', '### Recent Sanitized Errors', '_No error lines found in local daemon logs._');
  }
  mdParts.push('', '_Privacy verified: zero API keys, zero chat content, zero local usernames or folder paths._');

  const markdown = sanitizeForBugReport(mdParts.join('\n'));
  const redactionCount = countRedactions(markdown);

  const repoBase = String(opts.githubIssueBase || diag?.reportChannels?.githubIssueBase || `${DEFAULT_GITHUB_REPO}/issues/new`);
  const urlBody = markdown.length > 4800 ? `${markdown.slice(0, 4760)}\n\n…(full report copied to clipboard)` : markdown;
  const qp = new URLSearchParams({
    labels: 'bug,self-diagnostics',
    title,
    body: urlBody,
  });
  const githubIssueUrl = `${repoBase}?${qp.toString()}`;

  // Keep direct Worker payload compact (<6 KB) so it fits well under 16 KB TSPU packet thresholds
  const compactErrors = recentErrors.slice(-12).map((l) => l.slice(0, 180));
  const payload = {
    schemaVersion: 1,
    reportId,
    createdAt,
    title,
    product: env.product || 'crossmem',
    crossmemVersion: env.crossmemVersion || 'unknown',
    antigravityFeaturesVersion: env.antigravityFeaturesVersion || '',
    hostSource: env.hostSource || 'unknown',
    uiLang,
    os: env.os || process.platform,
    arch: env.arch || process.arch,
    node: env.node || process.version,
    overall: diag?.overall || 'unknown',
    userNote,
    checks: checks.map((c) => ({
      id: c.id,
      status: c.status,
      summary: sanitizeForBugReport(String(c.summary || ''), { maxLen: 140 }),
      detail: sanitizeForBugReport(String(c.detail || ''), { maxLen: 160 }),
    })),
    recentErrors: compactErrors,
  };

  return {
    ok: true,
    reportId,
    createdAt,
    title,
    markdown,
    payload,
    githubIssueUrl,
    redactionCount,
  };
}

const REPORT_SUBMIT_DEDUPE_MS = 15_000;
const REPORT_SUBMIT_LOCK_STALE_MS = 20_000;

function computeBugReportDedupeKey(payload) {
  const checksSig = Array.isArray(payload?.checks)
    ? payload.checks.map((c) => `${c.id}:${c.status}`).join(',')
    : '';
  const sig = JSON.stringify({
    product: String(payload?.product || ''),
    hostSource: String(payload?.hostSource || ''),
    overall: String(payload?.overall || ''),
    userNote: String(payload?.userNote || ''),
    checksSig,
  });
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 16);
}

async function acquireBugReportSubmitLock(lockPath, waitMs = 3500) {
  try { fs.mkdirSync(path.dirname(lockPath), { recursive: true }); } catch {}
  const deadline = Date.now() + waitMs;
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  while (Date.now() <= deadline) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, token, at: Date.now() }), 'utf8'); } finally { fs.closeSync(fd); }
      return () => {
        try {
          const cur = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
          if (cur?.token === token) fs.unlinkSync(lockPath);
        } catch {
          try { fs.unlinkSync(lockPath); } catch {}
        }
      };
    } catch (err) {
      if (err?.code !== 'EEXIST') return () => {};
      try {
        const st = fs.statSync(lockPath);
        if ((Date.now() - st.mtimeMs) >= REPORT_SUBMIT_LOCK_STALE_MS) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        continue;
      }
      await new Promise((r) => setTimeout(r, 60));
    }
  }
  return () => {};
}

function readRecentBugReportDedupe(dedupePath) {
  try {
    if (!fs.existsSync(dedupePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(dedupePath, 'utf8'));
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch {
    return null;
  }
}

function writeRecentBugReportDedupe(dedupePath, entry) {
  const tmpPath = `${dedupePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.mkdirSync(path.dirname(dedupePath), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(entry) + '\n', { mode: 0o600 });
    fs.renameSync(tmpPath, dedupePath);
  } catch {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
  }
}

/**
 * Submits an anonymized bug report directly to the Cloudflare Worker callback endpoint
 * (for users without a GitHub account). Always requires explicit user action!
 */
export async function submitBugReportToWorker(diag, opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const workerUrl = String(opts.workerUrl !== undefined ? opts.workerUrl : resolveBugReportWorkerUrl(cfg)).trim();
  const bundle = buildAnonymizedBugReport(diag, opts);
  if (!workerUrl) {
    return {
      ok: false,
      notConfigured: true,
      reportId: bundle.reportId,
      githubIssueUrl: bundle.githubIssueUrl,
      markdown: bundle.markdown,
      error: 'Direct report server is not deployed yet — use GitHub Issue or Copy Report.',
    };
  }
  const dedupeWindowMs = opts.skipDedupe ? 0 : Math.max(0, Number(opts.dedupeWindowMs ?? REPORT_SUBMIT_DEDUPE_MS));
  const reportsPath = getSubmittedReportsPath(opts);
  const dedupePath = `${reportsPath}.dedupe.json`;
  const lockPath = `${reportsPath}.submit.lock`;
  const dedupeKey = computeBugReportDedupeKey(bundle.payload);
  const releaseLock = dedupeWindowMs > 0
    ? await acquireBugReportSubmitLock(lockPath)
    : () => {};

  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  try {
    if (dedupeWindowMs > 0) {
      const recent = readRecentBugReportDedupe(dedupePath);
      if (recent && recent.dedupeKey === dedupeKey && (Date.now() - Number(recent.at || 0)) < dedupeWindowMs && recent.result?.ok) {
        return {
          ...recent.result,
          deduplicated: true,
          deliveredVia: ['deduped'],
          githubIssueUrl: bundle.githubIssueUrl,
        };
      }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Number(opts.timeoutMs || 10_000));
    try {
      const r = await fetchImpl(workerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': `CrossMem-Diagnostics/${bundle.payload.crossmemVersion}`,
        },
        body: JSON.stringify(bundle.payload),
        signal: ctrl.signal,
      });
      let data = null;
      try { data = await r.json(); } catch {}
      if (!r.ok || data?.ok === false) {
        return {
          ok: false,
          status: r.status,
          reportId: bundle.reportId,
          githubIssueUrl: bundle.githubIssueUrl,
          error: sanitizeForBugReport(String(data?.error || `HTTP ${r.status}`), { maxLen: 160 }),
        };
      }
      const out = {
        ok: true,
        reportId: String(data?.reportId || bundle.reportId),
        repo: String(data?.repo || ''),
        issueNumber: Number(data?.issueNumber || 0),
        issueUrl: String(data?.issueUrl || ''),
        replyToken: String(data?.replyToken || ''),
        deliveredVia: Array.isArray(data?.deliveredVia) ? data.deliveredVia : ['worker'],
        githubIssueUrl: bundle.githubIssueUrl,
      };
      if (dedupeWindowMs > 0) {
        writeRecentBugReportDedupe(dedupePath, { dedupeKey, at: Date.now(), result: out });
      }
      if (!opts.skipLocalSave && out.issueNumber > 0 && out.repo) {
        try {
          saveSubmittedBugReport({
            reportId: out.reportId,
            repo: out.repo,
            issueNumber: out.issueNumber,
            issueUrl: out.issueUrl,
            replyToken: out.replyToken,
            createdAt: bundle.createdAt,
            userNote: bundle.payload.userNote || '',
            state: 'open',
            locked: false,
            replies: [],
            lastCheckedAt: Date.now(),
            lastSeenCommentId: 0,
            lastSeenState: 'open',
            unread: false,
          }, opts);
        } catch {}
      }
      return out;
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    return {
      ok: false,
      reportId: bundle.reportId,
      githubIssueUrl: bundle.githubIssueUrl,
      error: sanitizeForBugReport(String(err?.name === 'AbortError' ? 'Request timed out' : (err?.message || err)), { maxLen: 160 }),
    };
  } finally {
    releaseLock();
  }
}

const MAX_LOCAL_SUBMITTED_REPORTS = 12;
const REPORT_STATUS_POLL_INTERVAL_MS = 6 * 60 * 60 * 1000;
const REPORT_POLL_MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000;

export function getSubmittedReportsPath(opts = {}) {
  if (opts.reportsPath) return String(opts.reportsPath);
  return path.join(getPaths().home, 'submitted-reports.json');
}

function resolveWorkerSiblingUrl(workerReportUrl, targetPath) {
  const raw = String(workerReportUrl || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.pathname = targetPath;
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return '';
  }
}

function computeReportUnread(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const lastSeenId = Number(entry.lastSeenCommentId || 0);
  const replies = Array.isArray(entry.replies) ? entry.replies : [];
  const hasUnreadMaintainerReply = replies.some((r) => r && r.role === 'maintainer' && Number(r.id || 0) > lastSeenId);
  const closedUnread = entry.state === 'closed' && entry.lastSeenState !== 'closed';
  return Boolean(hasUnreadMaintainerReply || closedUnread);
}

function sanitizeStoredReport(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const reportId = String(raw.reportId || '').trim();
  const repo = String(raw.repo || '').trim();
  const issueNumber = Number(raw.issueNumber || 0);
  if (!reportId || !repo || !Number.isInteger(issueNumber) || issueNumber <= 0) return null;
  const replies = Array.isArray(raw.replies)
    ? raw.replies
        .filter((r) => r && typeof r === 'object' && String(r.body || '').trim())
        .map((r) => ({
          id: Number(r.id || 0),
          role: r.role === 'user' ? 'user' : 'maintainer',
          author: String(r.author || ''),
          createdAt: String(r.createdAt || ''),
          updatedAt: String(r.updatedAt || ''),
          body: String(r.body || '').slice(0, 1800),
        }))
    : [];
  const entry = {
    reportId,
    repo,
    issueNumber,
    issueUrl: String(raw.issueUrl || `https://github.com/${repo}/issues/${issueNumber}`),
    replyToken: String(raw.replyToken || ''),
    createdAt: String(raw.createdAt || ''),
    userNote: String(raw.userNote || '').slice(0, 400),
    state: raw.state === 'closed' ? 'closed' : 'open',
    locked: Boolean(raw.locked),
    updatedAt: String(raw.updatedAt || ''),
    closedAt: String(raw.closedAt || ''),
    replies,
    lastCheckedAt: Number(raw.lastCheckedAt || 0),
    lastSeenCommentId: Number(raw.lastSeenCommentId || 0),
    lastSeenState: raw.lastSeenState === 'closed' ? 'closed' : 'open',
  };
  entry.unread = computeReportUnread(entry);
  return entry;
}

function toPublicReportView(entry) {
  if (!entry) return null;
  return {
    reportId: entry.reportId,
    repo: entry.repo,
    issueNumber: entry.issueNumber,
    issueUrl: entry.issueUrl,
    canReply: Boolean(entry.replyToken && !entry.locked),
    createdAt: entry.createdAt,
    userNote: entry.userNote,
    state: entry.state,
    locked: entry.locked,
    updatedAt: entry.updatedAt,
    closedAt: entry.closedAt,
    replies: entry.replies,
    lastCheckedAt: entry.lastCheckedAt,
    unread: Boolean(entry.unread),
  };
}

function writeSubmittedBugReportsFile(reports, opts = {}) {
  const filePath = getSubmittedReportsPath(opts);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const trimmed = reports.slice(0, MAX_LOCAL_SUBMITTED_REPORTS);
  const payload = JSON.stringify({ schemaVersion: 1, reports: trimmed }, null, 2) + '\n';
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, payload, { mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch {
    try { fs.unlinkSync(tmpPath); } catch {}
    fs.writeFileSync(filePath, payload, { mode: 0o600 });
  }
}

export function loadSubmittedBugReports(opts = {}) {
  const filePath = getSubmittedReportsPath(opts);
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const arr = Array.isArray(parsed?.reports) ? parsed.reports : [];
    return arr.map(sanitizeStoredReport).filter(Boolean);
  } catch {
    return [];
  }
}

export function saveSubmittedBugReport(entry, opts = {}) {
  const clean = sanitizeStoredReport(entry);
  if (!clean) return [];
  const existing = loadSubmittedBugReports(opts);
  const filtered = existing.filter((r) => r.reportId !== clean.reportId);
  const next = [clean, ...filtered].slice(0, MAX_LOCAL_SUBMITTED_REPORTS);
  writeSubmittedBugReportsFile(next, opts);
  return next;
}

export function getSubmittedBugReportsSummary(opts = {}) {
  const reports = loadSubmittedBugReports(opts);
  const unreadReports = reports.filter((r) => r.unread);
  const latest = unreadReports[0] || null;
  return {
    total: reports.length,
    unreadCount: unreadReports.length,
    latestUnread: latest ? {
      reportId: latest.reportId,
      repo: latest.repo,
      issueNumber: latest.issueNumber,
      issueUrl: latest.issueUrl,
      state: latest.state,
      replyCount: latest.replies.filter((x) => x.role === 'maintainer').length,
    } : null,
  };
}

export function markBugReportSeen(reportId = '', opts = {}) {
  const reports = loadSubmittedBugReports(opts);
  let changed = false;
  for (const r of reports) {
    if (reportId && r.reportId !== reportId) continue;
    const maxMaintainerId = r.replies
      .filter((x) => x.role === 'maintainer')
      .reduce((mx, x) => Math.max(mx, Number(x.id || 0)), Number(r.lastSeenCommentId || 0));
    if (r.lastSeenCommentId !== maxMaintainerId || r.lastSeenState !== r.state || r.unread) {
      r.lastSeenCommentId = maxMaintainerId;
      r.lastSeenState = r.state;
      r.unread = false;
      changed = true;
    }
  }
  if (changed) writeSubmittedBugReportsFile(reports, opts);
  return {
    ok: true,
    reports: reports.map(toPublicReportView),
    unreadCount: reports.filter((r) => r.unread).length,
  };
}

export async function checkSubmittedBugReportsStatus(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const reports = loadSubmittedBugReports(opts);
  if (!reports.length) {
    return { ok: true, reports: [], unreadCount: 0, checked: 0 };
  }
  const workerBase = String(opts.workerUrl !== undefined ? opts.workerUrl : resolveBugReportWorkerUrl(cfg)).trim();
  const statusBase = resolveWorkerSiblingUrl(workerBase, '/v1/report-status');
  const skipNet = Boolean(
    !statusBase
    || (!opts.fetchImpl && !opts.forceNetwork && (process.env.CI || process.env.NODE_TEST_CONTEXT))
  );
  if (skipNet) {
    return {
      ok: true,
      reports: reports.map(toPublicReportView),
      unreadCount: reports.filter((r) => r.unread).length,
      checked: 0,
    };
  }
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const now = Date.now();
  const pollInterval = Number(opts.pollIntervalMs ?? REPORT_STATUS_POLL_INTERVAL_MS);
  let checked = 0;
  let dirty = false;

  for (const r of reports.slice(0, 6)) {
    const createdMs = Date.parse(r.createdAt || '') || now;
    if (!opts.force && r.state === 'closed' && now - createdMs > REPORT_POLL_MAX_AGE_MS) continue;
    if (!opts.force && r.lastCheckedAt && now - r.lastCheckedAt < pollInterval) continue;
    try {
      const qs = new URLSearchParams({
        repo: r.repo,
        issue: String(r.issueNumber),
        reportId: r.reportId,
        ...(opts.force ? { fresh: '1' } : {}),
      });
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), Number(opts.timeoutMs || 6500));
      try {
        const res = await fetchImpl(`${statusBase}?${qs.toString()}`, {
          method: 'GET',
          headers: { 'User-Agent': `CrossMem-Diagnostics/${getCurrentCrossmemVersion()}` },
          signal: ctrl.signal,
        });
        checked++;
        r.lastCheckedAt = now;
        dirty = true;
        if (!res.ok) continue;
        const data = await res.json().catch(() => null);
        if (!data?.ok) continue;
        r.state = data.state === 'closed' ? 'closed' : 'open';
        r.locked = Boolean(data.locked);
        r.updatedAt = String(data.updatedAt || r.updatedAt || '');
        r.closedAt = String(data.closedAt || r.closedAt || '');
        if (data.issueUrl) r.issueUrl = String(data.issueUrl);
        if (Array.isArray(data.replies)) {
          r.replies = data.replies
            .filter((x) => x && typeof x === 'object' && String(x.body || '').trim())
            .map((x) => ({
              id: Number(x.id || 0),
              role: x.role === 'user' ? 'user' : 'maintainer',
              author: String(x.author || ''),
              createdAt: String(x.createdAt || ''),
              updatedAt: String(x.updatedAt || ''),
              body: String(x.body || '').slice(0, 1800),
            }));
        }
        r.unread = computeReportUnread(r);
      } finally {
        clearTimeout(tm);
      }
    } catch {}
  }

  if (dirty) writeSubmittedBugReportsFile(reports, opts);
  return {
    ok: true,
    reports: reports.map(toPublicReportView),
    unreadCount: reports.filter((r) => r.unread).length,
    checked,
  };
}

export async function sendBugReportFollowup({ reportId = '', message = '' } = {}, opts = {}) {
  const cleanId = String(reportId || '').trim();
  const cleanMsg = sanitizeForBugReport(String(message || '').trim(), { maxLen: 800 });
  if (!cleanId) return { ok: false, error: 'Missing reportId' };
  if (!cleanMsg || cleanMsg.length < 2) return { ok: false, error: 'Message is too short' };

  const reports = loadSubmittedBugReports(opts);
  const target = reports.find((r) => r.reportId === cleanId);
  if (!target) return { ok: false, error: 'Submitted report not found on this machine' };
  if (!target.replyToken) return { ok: false, error: 'Reply token unavailable for this report' };
  if (target.locked) return { ok: false, error: 'This issue is locked' };

  const cfg = opts.cfg || loadConfig();
  const workerBase = String(opts.workerUrl !== undefined ? opts.workerUrl : resolveBugReportWorkerUrl(cfg)).trim();
  const replyUrl = resolveWorkerSiblingUrl(workerBase, '/v1/report-reply');
  if (!replyUrl) return { ok: false, error: 'Report reply server is not configured' };

  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  try {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), Number(opts.timeoutMs || 10_000));
    try {
      const res = await fetchImpl(replyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': `CrossMem-Diagnostics/${getCurrentCrossmemVersion()}`,
        },
        body: JSON.stringify({
          repo: target.repo,
          issueNumber: target.issueNumber,
          reportId: target.reportId,
          replyToken: target.replyToken,
          message: cleanMsg,
        }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.ok === false) {
        return {
          ok: false,
          status: res.status,
          error: sanitizeForBugReport(String(data?.error || `HTTP ${res.status}`), { maxLen: 180 }),
        };
      }
      target.replies.push({
        id: Number(data?.commentId || Date.now()),
        role: 'user',
        author: 'You',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        body: cleanMsg,
      });
      target.lastCheckedAt = Date.now();
      writeSubmittedBugReportsFile(reports, opts);
      return {
        ok: true,
        reportId: target.reportId,
        repo: target.repo,
        issueNumber: target.issueNumber,
        commentId: Number(data?.commentId || 0),
        commentUrl: String(data?.commentUrl || ''),
        report: toPublicReportView(target),
      };
    } finally {
      clearTimeout(tm);
    }
  } catch (err) {
    return {
      ok: false,
      error: sanitizeForBugReport(String(err?.name === 'AbortError' ? 'Request timed out' : (err?.message || err)), { maxLen: 160 }),
    };
  }
}
