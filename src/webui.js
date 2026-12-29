import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildChronicleShowcase,
  compileProjectMigrationBrief,
  listChronicleCardsByPlanes,
  mergeBranchToProject,
  previewBranchMerge,
  reassignSessionProject,
  saveChronicleCard,
} from './chronicle.js';
import { processCompletedTurns } from './chronicle_turns.js';
import { handleTurnJobs } from './turn_jobs_api.js';
import { chronicleViewOptions } from './chronicle_view.js';
import { historySyncAction } from './history_sync.js';
import { consolidateMemoryAction } from './chronicle_sleep.js';
import {
  linkProjectsManually,
  listCleanProjects,
  unlinkProjectsManually,
} from './projects.js';
import { UI_FEATURES, analyzeCompact, compileCompact } from './compact_api.js';
import { streamCompactAnalysis } from './compact_bridge.js';
import { listRecentSessions, resolveActiveSession, sessionSource } from './session_api.js';
import { chronicleProfilePatch, getRecordingProfiles, hasCompactProvider, manageGeminiKey, profileTarget, saveUiProfile } from './profile_api.js';
import { setupProfileApps, syncAllIdeHooksForProfile } from './profile_hooks.js';
import { applyProfileToAllIdes, discoverSourceLocations, getPaths, loadConfig, loadProvidersSafe, normalizeIdeProfileKey, patchAllIdeProfiles, patchConfig, patchIdeProfile, resolveEffectiveConfig, saveConfig, saveProviders, setChronicleMemoryPolicy } from './config.js';
import { getDatabaseStats, openDatabase } from './db.js';
import {
  buildAnonymizedBugReport,
  checkSubmittedBugReportsStatus,
  getSubmittedBugReportsSummary,
  markBugReportSeen,
  runSelfDiagnostics,
  runSelfRepair,
  sendBugReportFollowup,
  submitBugReportToWorker,
} from './diagnostics.js';
import {
  clearScopeSettings,
  deleteSetting,
  getScopeSettings,
  getSetting,
  listAllSettings,
  normalizeSettingScope,
  patchScopeSettings,
  setSetting,
} from './settings_store.js';
import { getMediaL1, registerMedia, searchMedia } from './media.js';
import { enrichPendingMedia, getMediaStats, scanMediaSources } from './media_indexer.js';
import { importFromClaudeMem, importFromMarkdownDir } from './importer.js';
import { collectConfiguredKnowledgeDirs, discoverSuggestedKnowledgeDirs, indexKnowledgeDirs, mirrorChronicleToMarkdown } from './knowledge.js';
import { indexForCommand, requestIndexRefresh } from './index_jobs.js';
import { lookupAntigravityDisplayTitle } from './parsers/antigravity.js';
import {
  CURATED_CLI_MODELS,
  DEFAULT_CLI_MODELS,
  SUPPORTED_CLI_RUNNERS,
  detectInstalledClis,
  refreshInstalledClis,
  getHotCliPoolStatus,
  startHotCliBroker,
  stopHotCliBroker,
} from './cli_pool.js';
import {
  deleteNamedConnection,
  describeMediaWithProvider,
  getCustomProviderSettings,
  getGeminiUsageReport,
  getPacificDateKey,
  getProviderStatus,
  importKeysFromToolkit,
  maskApiKey,
  rerankSearchHitsWithDecisions,
  saveCustomProviderSettings,
  saveNamedConnection,
  testProviderConnection,
} from './providers.js';
import { readSessionTurns, searchMemory, searchMemoryEnhanced } from './search.js';
import {
  abortVectorInstall,
  getVectorStatus,
  normalizeVectorProfile,
  pruneUnusedVectorModels,
  startVectorInstallAndIndex,
  syncVectorIndex,
  uninstallVectorRuntime,
} from './vectors.js';
import { evaluateStarPromptEligibility, readUsageValueStats, recordUsageEvent } from './usage_value.js';
import { IDE_APP_KEYS, IDE_CAPABILITIES, normalizeIdeId } from './ide_registry.js';
import {
  detectDesktopApps,
  getAllIdeHookStatuses,
  getIdeHookStatus,
  installAntigravityFeaturesFromUi,
  inspectSessionHookSnapshot,
  getLastHookInjectionState,
  isAnyCrystallizerLockActive,
  probeCodexHooksVerification,
} from './setup.js';
import { CROSSMEM_VERSION } from './mcp_server.js';
import { mergeOpenCodeQuotaContextUsage, readOpenCodeLiveQuota } from './quota.js';
import { renderBrowserI18nScript } from './ui_i18n.js';
import { resolveActiveAgyDaemonPort, resolveActiveCoreDaemonPort, resolveUserPorts } from './user_ports.js';
import { buildWrappedStats, getWrappedProgress, IDE_META, listWrappedChats } from './wrapped.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
  maybeAutoUpdateInBackground,
  readSessionContextUsage,
} from './updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_HTML_PATH = path.join(__dirname, 'webui.html');
import uiBundle from './ui_bundle.cjs';
const WRAPPED_HTML_PATH = path.join(__dirname, 'wrapped_ui.html');
const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'crossmem.js');

export const DEFAULT_WEBUI_PORT = resolveUserPorts().corePort;

const MAX_BODY_BYTES = 1024 * 1024;
const SAFE_PREVIEW_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'application/pdf',
  'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/ogg', 'audio/flac',
]);

const CSP_HEADER = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

function isPrivateIpv4(host) {
  const m = String(host || '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]), c = Number(m[3]), d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / Tailscale
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
  return false;
}

export function isPrivateLanHostname(hostname) {
  let h = String(hostname || '').trim().toLowerCase();
  if (!h) return false;
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  if (h.endsWith('.')) h = h.slice(0, -1);
  if (!h) return false;
  if (h === 'localhost' || h === '::1') return true;
  if (isPrivateIpv4(h)) return true;
  // IPv4-mapped IPv6 (e.g. ::ffff:192.168.1.10 or ::ffff:c0a8:10a)
  if (h.startsWith('::ffff:')) {
    const tail = h.slice(7);
    if (isPrivateIpv4(tail)) return true;
    const hexM = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexM) {
      const hi = parseInt(hexM[1], 16);
      const lo = parseInt(hexM[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      if (isPrivateIpv4(v4)) return true;
    }
  }
  // IPv6 Unique Local (fc00::/7) and Link-Local (fe80::/10)
  if (h.includes(':') && /^(?:fc|fd)[0-9a-f]{0,2}:|^fe[89ab][0-9a-f]?:/i.test(h)) return true;
  // Local mDNS, intranet, and Tailscale MagicDNS suffixes
  if (/\.(?:local|lan|home|home\.arpa|internal|localdomain|ts\.net)$/.test(h)) return true;
  // Single-label intranet hostnames without dots (e.g. http://homelab:39229)
  if (!h.includes('.') && !h.includes(':') && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(h)) return true;
  return false;
}

function getExtraAllowedOrigins() {
  const raw = String(process.env.CROSSMEM_ALLOWED_ORIGINS || '').trim();
  if (!raw) return null;
  const set = new Set();
  for (const part of raw.split(',')) {
    const s = part.trim();
    if (!s) continue;
    try {
      const u = new URL(s);
      if (u.protocol === 'http:' || u.protocol === 'https:') set.add(u.origin);
    } catch {}
  }
  return set.size ? set : null;
}

export function resolveWebBindHost(explicitHost = '') {
  const raw = String(explicitHost || process.env.CROSSMEM_HOST || process.env.CROSSMEM_WEB_HOST || '').trim();
  if (!raw) return '127.0.0.1';
  if (/^[a-zA-Z0-9.:\[\]-]+$/.test(raw)) return raw;
  return '127.0.0.1';
}

export function isAllowedLocalOrigin(origin, req = null) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    // Exact local desktop Electron renderer origins (OpenCode, Codex Desktop, AntiGravity/VSCode)
    if (u.protocol === 'oc:' && u.hostname === 'renderer') return true;
    if (u.protocol === 'app:' && (u.hostname === '-' || !u.hostname)) return true;
    if (u.protocol === 'vscode-file:' && u.hostname === 'vscode-app') return true;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    // Loopback + RFC1918 / Tailscale / mDNS / intranet LAN hosts (never matches public internet domains)
    if (isPrivateLanHostname(u.hostname)) return true;
    // Explicit user allowlist via CROSSMEM_ALLOWED_ORIGINS
    const extra = getExtraAllowedOrigins();
    if (extra && extra.has(u.origin)) return true;
    // Reverse-proxy exact same-origin requests with browser-enforced Sec-Fetch-Site: same-origin
    const headers = req?.headers || {};
    const secFetchSite = String(headers['sec-fetch-site'] || '').trim().toLowerCase();
    if (secFetchSite === 'same-origin') {
      const originHost = u.host.toLowerCase();
      const reqHost = String(headers.host || '').trim().toLowerCase();
      const fwdHost = String(headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
      if ((reqHost && originHost === reqHost) || (fwdHost && originHost === fwdHost)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error('Invalid JSON payload')); }
    });
    req.on('error', reject);
  });
}

function listMaskedGeminiKeys() {
  const p = loadProvidersSafe();
  const ptDay = getPacificDateKey();
  const keys = Array.isArray(p.geminiKeys) ? p.geminiKeys : [];
  return keys.map((k, idx) => ({
    id: String(k.id || `k_${idx}`),
    label: String(k.label || `Key #${idx + 1}`),
    masked: maskApiKey(k.key),
    disabled: Boolean(k.disabled),
    rpdUsed: k.usageDay === ptDay ? Number(k.rpdUsed || 0) : 0,
    inCooldown: Boolean(k.cooldownUntil && Date.now() < k.cooldownUntil),
    lastError: k.lastError ? String(k.lastError).slice(0, 120) : '',
    addedAt: Number(k.addedAt || 0),
    lastUsedAt: Number(k.lastUsedAt || 0),
    source: String(k.source || 'manual'),
  }));
}

function detectToolkitSecretsCandidates() {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'antigravity-features-v2', 'backups', 'byok-secrets.json'),
  ];
  return candidates.filter((p) => {
    try { return fs.existsSync(p) && fs.statSync(p).isFile(); } catch { return false; }
  });
}

/**
 * Create local-only HTTP dashboard server (`127.0.0.1`) for CrossMem.
 * Works identically for Codex Desktop, Claude Desktop, and AntiGravity users.
 * Zero external CDNs, zero raw secret exposure, strict local Origin guard.
 */
export function createWebUiServer(opts = {}) {
  const paths = getPaths();
  const dbPath = opts.dbPath || paths.dbPath;
  const ownDb = !opts.db;
  const db = opts.db || openDatabase(dbPath);
  const getCfg = () => (opts.config ? opts.config : loadConfig());
  const version = opts.version || CROSSMEM_VERSION;

  // Event-driven SSE push (zero polling, 0% idle CPU): pushes live DB updates from SQLite WAL writes
  const sseClients = new Set();
  let lastHttpActivityAt = 0;
  const broadcastEvent = (evName, payload = {}) => {
    if (evName === 'chronicle_change') opts.onChronicleChanged?.();
    if (!sseClients.size) return;
    const frame = `event: ${evName}\ndata: ${JSON.stringify({ ts: Date.now(), ...payload })}\n\n`;
    for (const c of sseClients) {
      try { c.write(frame); } catch { sseClients.delete(c); }
    }
  };
  // WAL events cover messages and bookmarks too. Invalidate the Chronicle
  // badge only on a change to its rows. Never emit titles or chat identifiers.
  let lastChronicleVersion;
  function readChronicleVersion() {
    try {
      return JSON.stringify(db.prepare('SELECT count(*), max(updated_at), sum(version), (SELECT max(ts) FROM chronicle_jobs) AS processing FROM chronicle_topics').get());
    } catch { return null; }
  }
  let dbWatchTimer = null;
  let dbWatcher = null;
  try {
    const dbDir = path.dirname(dbPath);
    const dbBase = path.basename(dbPath);
    if (fs.existsSync(dbDir)) {
      dbWatcher = fs.watch(dbDir, { persistent: false }, (_evType, fname) => {
        const name = String(fname || '');
        if (name === 'config.json') opts.onProfileChanged?.();
        if (!name || name === dbBase || name === `${dbBase}-wal` || name === 'config.json' || name === 'providers.json') {
          if (dbWatchTimer) clearTimeout(dbWatchTimer);
          dbWatchTimer = setTimeout(() => {
            dbWatchTimer = null;
            if (!sseClients.size && !opts.onChronicleChanged) return;
            broadcastEvent('db_change', { file: name || dbBase });
            const version = readChronicleVersion();
            if (version && version !== lastChronicleVersion) {
              lastChronicleVersion = version;
              broadcastEvent('chronicle_change');
            }
          }, 350);
          dbWatchTimer.unref?.();
        }
      });
      dbWatcher.on('error', () => {});
    }
  } catch {}
  const sseKeepAlive = setInterval(() => {
    if (!sseClients.size) return;
    for (const c of sseClients) {
      try { c.write(': keepalive\n\n'); } catch { sseClients.delete(c); }
    }
  }, 25_000);
  sseKeepAlive.unref?.();

  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const origin = req.headers.origin || '';
    if (origin && !isAllowedLocalOrigin(origin, req)) {
      return sendJson(res, 403, { ok: false, error: 'Forbidden cross-origin request.' });
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
    }
    if (method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.writeHead(204);
      res.end();
      return;
    }

    let urlObj;
    try {
      urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      return sendJson(res, 400, { ok: false, error: 'Invalid URL' });
    }
    const pathname = urlObj.pathname;
    if (pathname !== '/api/daemon/health' && !pathname.startsWith('/api/daemon/lease') && pathname !== '/api/daemon/stop') {
      lastHttpActivityAt = Date.now();
    }

    try {
      if (typeof opts.extraRouteHandler === 'function') {
        const handled = await opts.extraRouteHandler({
          req, res, method, pathname, urlObj, db, dbPath, readJsonBody, sendJson, broadcastEvent,
        });
        if (handled) return;
      }

      // Static HTML UI & shared 12-language dictionary + unified 1-in-1 UI engine
      if (method === 'GET' && pathname === '/i18n.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(renderBrowserI18nScript());
        return;
      }

      if (method === 'GET' && (pathname === '/unified_ui.js' || pathname === '/http_adapter.js')) {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(pathname === '/http_adapter.js'
          ? ['compact_transport.js', 'http_adapter.js'].map(file => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n')
          : uiBundle.unifiedSource());
        return;
      }

      // Use the same source catalog for the first paint and for aggregation.
      if (method === 'GET' && pathname === '/wrapped') {
        if (!fs.existsSync(WRAPPED_HTML_PATH)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('wrapped_ui.html not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self' 'unsafe-inline' blob: data:; connect-src 'self'; img-src 'self' blob: data:; frame-ancestors 'none';",
        });
        const catalog = JSON.stringify(IDE_META).replace(/</g, '\\u003c');
        res.end(fs.readFileSync(WRAPPED_HTML_PATH, 'utf8').replace('/*__WRAPPED_IDES__*/null', () => catalog));
        return;
      }

      if (method === 'GET' && pathname === '/api/wrapped/ping') {
        return sendJson(res, 200, { ok: true, engine: 'crossmem', version });
      }

      if (method === 'GET' && pathname === '/api/wrapped/progress') {
        return sendJson(res, 200, getWrappedProgress());
      }

      if (method === 'GET' && pathname === '/api/wrapped/chats') {
        const query = (urlObj.searchParams.get('q') || '').trim();
        const project = (urlObj.searchParams.get('project') || '').trim();
        const sources = (urlObj.searchParams.get('sources') || 'all').trim();
        const limit = parseInt(urlObj.searchParams.get('limit') || '200', 10) || 200;
        const data = await listWrappedChats({ db, cfg: getCfg(), query, project, sources, limit });
        return sendJson(res, 200, data);
      }

      if (method === 'GET' && pathname === '/api/wrapped') {
        const year = parseInt(urlObj.searchParams.get('year') || String(new Date().getFullYear()), 10) || new Date().getFullYear();
        const period = (urlObj.searchParams.get('period') || 'year').trim().toLowerCase();
        const from = (urlObj.searchParams.get('from') || '').trim();
        const to = (urlObj.searchParams.get('to') || '').trim();
        const scope = (urlObj.searchParams.get('scope') || 'all').trim().toLowerCase();
        const project = (urlObj.searchParams.get('project') || '').trim();
        const sources = (urlObj.searchParams.get('sources') || 'all').trim();
        const chatsRaw = (urlObj.searchParams.get('chats') || '').trim();
        const convIds = chatsRaw ? chatsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
        const tzRaw = urlObj.searchParams.get('tz');
        const tzOffsetMin = tzRaw !== null && tzRaw !== '' && Number.isFinite(Number(tzRaw))
          ? Number(tzRaw)
          : new Date().getTimezoneOffset();
        const forceRefresh = urlObj.searchParams.get('refresh') === '1' || urlObj.searchParams.get('refresh') === 'true';
        const stats = await buildWrappedStats({
          db,
          cfg: getCfg(),
          year,
          period,
          from,
          to,
          scope,
          project,
          sources,
          convIds,
          tzOffsetMin,
          forceRefresh,
        });
        return sendJson(res, 200, stats);
      }

      // Live event-driven SSE stream for instant UI updates without polling
      if (method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now(), version })}\n\n`);
        if (!sseClients.size) lastChronicleVersion = readChronicleVersion();
        sseClients.add(res);
        req.on('close', () => { sseClients.delete(res); });
        return;
      }

      if (method === 'POST' && pathname === '/api/ui-prefs') {
        const body = await readJsonBody(req);
        const result = saveUiProfile(body);
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      if (method === 'GET' && pathname === '/api/vectors/status') {
        const cfg = getCfg();
        const prof = urlObj.searchParams.get('model') || cfg?.search?.vectorModel;
        const prov = urlObj.searchParams.get('provider') || cfg?.search?.embeddingProvider;
        return sendJson(res, 200, getVectorStatus({
          embeddingProvider: prov,
          modelProfile: prof,
          ollamaEmbedModel: urlObj.searchParams.get('ollamaModel') || cfg?.search?.ollamaEmbedModel,
          geminiEmbedModel: urlObj.searchParams.get('geminiModel') || cfg?.search?.geminiEmbedModel,
        }));
      }
      if (method === 'POST' && pathname === '/api/vectors/install') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const profile = normalizeVectorProfile(body?.modelProfile || body?.vectorModel || cfg?.search?.vectorModel);
        const embeddingProvider = String(body?.embeddingProvider || cfg?.search?.embeddingProvider || 'onnx');
        const ollamaEmbedModel = String(body?.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3');
        const geminiEmbedModel = String(body?.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001');
        const vectorPatch = { search: { vectorEnabled: true, vectorModel: profile, embeddingProvider, ollamaEmbedModel, geminiEmbedModel } };
        const targetIde = normalizeIdeProfileKey(body?.targetIde);
        if (targetIde) patchIdeProfile(targetIde, vectorPatch);
        else patchConfig(vectorPatch);
        patchConfig({ ui: { vectorUserToggled: true, vectorAutoBootstrapOff: false } });
        opts.onProfileChanged?.();
        void startVectorInstallAndIndex(db, { embeddingProvider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel })
          .then(() => opts.onProfileChanged?.())
          .catch(() => {});
        return sendJson(res, 200, { ok: true, started: true, status: getVectorStatus({ embeddingProvider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }) });
      }
      if (method === 'POST' && pathname === '/api/vectors/sync') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const profile = normalizeVectorProfile(body?.modelProfile || body?.vectorModel || cfg?.search?.vectorModel);
        const embeddingProvider = String(body?.embeddingProvider || cfg?.search?.embeddingProvider || 'onnx');
        const ollamaEmbedModel = String(body?.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3');
        const geminiEmbedModel = String(body?.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001');
        void syncVectorIndex(db, { embeddingProvider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel })
          .then(() => opts.onProfileChanged?.())
          .catch(() => {});
        return sendJson(res, 200, { ok: true, started: true, status: getVectorStatus({ embeddingProvider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }) });
      }
      if (method === 'POST' && pathname === '/api/vectors/prune') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const vecOpts = {
          embeddingProvider: body?.embeddingProvider || cfg?.search?.embeddingProvider,
          modelProfile: normalizeVectorProfile(body?.modelProfile || body?.vectorModel || cfg?.search?.vectorModel),
          ollamaEmbedModel: body?.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel,
          geminiEmbedModel: body?.geminiEmbedModel || cfg?.search?.geminiEmbedModel,
        };
        const r = await pruneUnusedVectorModels(vecOpts);
        if (r.ok) opts.onProfileChanged?.();
        return sendJson(res, r.ok ? 200 : (r.busy ? 409 : 400), { ...r, status: getVectorStatus(vecOpts) });
      }
      if (method === 'POST' && pathname === '/api/vectors/uninstall') {
        const body = await readJsonBody(req);
        const targetIde = normalizeIdeProfileKey(body?.targetIde);
        if (targetIde) {
          const cfg = getCfg();
          const apps = detectDesktopApps(cfg) || {};
          const appMap = {
            agy: apps.antigravity,
            codex: apps.codex,
            claude: apps.claude,
            opencode: apps.opencode,
            kiro: apps.kiro,
          };
          // Disabling a host must not remove a shared index explicitly used by another IDE,
          // but must not treat unconfigured/undetected neighbor IDEs as shared owners.
          const shared = IDE_APP_KEYS.some((key) => {
            const norm = normalizeIdeProfileKey(key);
            if (!norm || norm === targetIde) return false;
            const explicitOther = cfg?.profiles?.[norm]?.search?.vectorEnabled;
            if (explicitOther === true) return true;
            if (explicitOther === false) return false;
            if (!cfg?.ui?.vectorUserToggled || !cfg?.search?.vectorEnabled) return false;
            const app = appMap[norm];
            return Boolean(app?.detected && (app?.mcpConfigured || app?.codeMcpConfigured));
          });
          const r = shared ? { ok: true, retainedForOtherIde: true } : await uninstallVectorRuntime();
          if (r.ok) {
            patchIdeProfile(targetIde, { search: { vectorEnabled: false } });
            patchConfig({
              ...(shared ? {} : { search: { vectorEnabled: false } }),
              ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true },
            });
          }
          const afterCfg = getCfg();
          const effAfter = resolveEffectiveConfig(afterCfg, targetIde);
          return sendJson(res, 200, { ...r, status: getVectorStatus({ embeddingProvider: effAfter?.search?.embeddingProvider, modelProfile: effAfter?.search?.vectorModel, ollamaEmbedModel: effAfter?.search?.ollamaEmbedModel, geminiEmbedModel: effAfter?.search?.geminiEmbedModel }) });
        }
        const r = await uninstallVectorRuntime();
        patchAllIdeProfiles({ search: { vectorEnabled: false }, ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true } });
        const afterCfg = getCfg();
        return sendJson(res, 200, { ...r, status: getVectorStatus({ embeddingProvider: afterCfg?.search?.embeddingProvider, modelProfile: afterCfg?.search?.vectorModel, ollamaEmbedModel: afterCfg?.search?.ollamaEmbedModel, geminiEmbedModel: afterCfg?.search?.geminiEmbedModel }) });
      }
      if (method === 'POST' && pathname === '/api/vectors/abort') {
        const r = abortVectorInstall();
        patchAllIdeProfiles({ search: { vectorEnabled: false }, ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true } });
        opts.onProfileChanged?.();
        return sendJson(res, 200, r);
      }

      if (method === 'GET' && pathname === '/api/update/check') {
        const ch = urlObj.searchParams.get('channel') || undefined;
        const st = await checkCrossmemUpdate(getCfg(), { channel: ch });
        return sendJson(res, 200, st);
      }
      if (method === 'POST' && pathname === '/api/update/apply') {
        const body = await readJsonBody(req);
        const r = await applyCrossmemUpdate(getCfg(), { channel: body?.channel });
        return sendJson(res, r.ok ? 200 : 400, { ...r, updateState: getCachedUpdateState(getCfg()) });
      }

      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const html = fs.readFileSync(UI_HTML_PATH, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': CSP_HEADER,
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(html);
        return;
      }

      // Health & Status (zero secrets!)
      if (method === 'GET' && pathname === '/api/status') {
        const reqSessionUid = String(urlObj.searchParams.get('session') || urlObj.searchParams.get('sessionUid') || '').trim();
        const reqHostSource = normalizeIdeProfileKey(urlObj.searchParams.get('host') || urlObj.searchParams.get('hostSource')) || sessionSource(reqSessionUid);
        const cfg = resolveEffectiveConfig(getCfg(), reqHostSource);
        const uiPrefs = (cfg?.ui && typeof cfg.ui === 'object') ? { ...cfg.ui } : { lang: '', firstSeenAt: 0, starPromptDone: false, lastSeenWhatsNewVersion: '' };
        if (!Number(uiPrefs.firstSeenAt)) {
          uiPrefs.firstSeenAt = Date.now();
          try { patchConfig({ ui: { firstSeenAt: uiPrefs.firstSeenAt } }); } catch {}
        }
        void requestIndexRefresh(db, cfg)?.catch(() => {});
        const recentSessions = listRecentSessions(db, reqHostSource);
        const activeSession = resolveActiveSession(db, {
          hostSource: reqHostSource, sessionUid: reqSessionUid,
          isNewEmptyChat: ['1', 'true'].includes(urlObj.searchParams.get('isNewEmptyChat')),
        });
        if (activeSession?.sessionUid && !activeSession.isNewEmptyChat &&
            !recentSessions.some(row => row.session_uid === activeSession.sessionUid)) {
          recentSessions.unshift({
            session_uid: activeSession.sessionUid, source: activeSession.source, title: activeSession.title,
            project_key: activeSession.projectKey, project_label: activeSession.projectLabel,
            turn_count: activeSession.turnCount, last_activity_at: activeSession.lastActivityAt,
          });
        }
        // Only enrich the explicitly selected AGY chat, never a recent-session fallback.
        if (reqHostSource === 'agy' && activeSession?.source === 'agy'
            && reqSessionUid.startsWith('agy:') && activeSession.sessionUid === reqSessionUid) {
          const displayTitle = lookupAntigravityDisplayTitle(reqSessionUid.slice(4), discoverSourceLocations(cfg).agy.summariesDb);
          if (displayTitle) activeSession.displayTitle = displayTitle;
        }
        if (!opts.disableAutoUpdate) maybeAutoUpdateInBackground(cfg);
        const provider = getProviderStatus(cfg);
        const customProvider = getCustomProviderSettings(cfg);
        const dbStats = getDatabaseStats(db, dbPath);
        const desktopApps = detectDesktopApps(cfg);
        const hasAi = hasCompactProvider(cfg, provider, customProvider);
        const effHost = reqHostSource || activeSession?.source || 'agy';
        const rawCfg = getCfg();
        const usageValue = evaluateStarPromptEligibility({
          stats: readUsageValueStats(db),
          uiPrefs,
          cfg: rawCfg,
          db,
          hasAiProvider: hasAi,
          vectorEnabled: Boolean(cfg?.search?.vectorEnabled),
          wizardCompleted: Boolean(uiPrefs?.wizardCompleted || rawCfg?.profiles?.[effHost]?.ui?.wizardCompleted),
          dbStats: dbStats?.totals || dbStats,
          hostSource: effHost,
        });
        if (usageValue.alreadyDone) uiPrefs.starPromptDone = true;
        let contextUsage = readSessionContextUsage(db, cfg, activeSession);
        if (activeSession?.source === 'opencode' && !activeSession.isNewEmptyChat) {
          const ocSid = String(activeSession.sessionUid || '').replace(/^opencode:/, '').trim();
          if (ocSid) {
            try {
              const hostQuota = await readOpenCodeLiveQuota(cfg, { sessionId: ocSid });
              contextUsage = mergeOpenCodeQuotaContextUsage(contextUsage, hostQuota);
            } catch {}
          }
        }
        return sendJson(res, 200, {
          ok: true,
          version: getCurrentCrossmemVersion() || version,
          features: UI_FEATURES,
          hasAiProvider: hasAi,
          envGeminiKeyAvailable: Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()),
          usageValue,
          platform: process.platform,
          hostSource: effHost,
          contextUsage,
          updateState: getCachedUpdateState(cfg),
          database: dbStats,
          media: getMediaStats(db),
          provider,
          usage: getGeminiUsageReport(cfg),
          customProvider,
          keys: listMaskedGeminiKeys(),
          config: { ...cfg, ui: uiPrefs },
          uiPrefs,
          searchPrefs: cfg.search || {},
          modules: cfg.modules || {},
          vectorStatus: getVectorStatus({
            embeddingProvider: cfg?.search?.embeddingProvider,
            modelProfile: cfg?.search?.vectorModel,
            ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
            geminiEmbedModel: cfg?.search?.geminiEmbedModel,
          }),
          desktopApps,
          ideCapabilities: IDE_CAPABILITIES,
          hookStatus: getIdeHookStatus(reqHostSource || activeSession?.source || 'agy', { cfg }),
          allHookStatuses: getAllIdeHookStatuses({ cfg }),
          recordingProfiles: getRecordingProfiles(getCfg()),
          chronicleBusy: Boolean(
            activeSession?.sessionUid && !activeSession.isNewEmptyChat
            && isAnyCrystallizerLockActive(getPaths().locksDir, {
              sessionUid: activeSession.sessionUid,
              source: reqHostSource || activeSession.source || '',
              requireSession: true,
            }),
          ),
          lastHookInjection: activeSession?.sessionUid ? getLastHookInjectionState(getPaths().locksDir, activeSession.sessionUid, activeSession.projectKey) : null,
          activeSession,
          recentSessions,
          projects: listCleanProjects(db, { includeUnassigned: false, activeProjectKey: activeSession?.projectKey || '', limit: 80 }),
          cliTools: detectInstalledClis({ fetchModels: false }),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
          toolkitSecretsFound: detectToolkitSecretsCandidates(),
          submittedReports: getSubmittedBugReportsSummary(),
          runtimePorts: {
            corePort: resolveActiveCoreDaemonPort(),
            agyPort: resolveActiveAgyDaemonPort(),
            ownerId: resolveUserPorts().ownerId,
          },
        });
      }

      // Projects list
      if (method === 'GET' && pathname === '/api/projects') {
        const rows = db.prepare(`
          SELECT p.project_key, p.label, p.isolated, p.updated_at,
                 (SELECT COUNT(*) FROM sessions s WHERE s.project_key = p.project_key AND s.is_subagent = 0) AS session_count,
                 (SELECT COUNT(*) FROM chronicle_topics t WHERE t.project_key = p.project_key) AS card_count
          FROM projects p
          ORDER BY session_count DESC, p.updated_at DESC
          LIMIT 200
        `).all();
        return sendJson(res, 200, { ok: true, projects: rows });
      }

      // Recent sessions (for Smart Compact dropdown & browsing)
      if (method === 'GET' && pathname === '/api/sessions') {
        const q = String(urlObj.searchParams.get('q') || '').trim().toLowerCase();
        const source = String(urlObj.searchParams.get('source') || '').trim().toLowerCase();
        const includeSub = urlObj.searchParams.get('subagents') === '1';
        const limit = Math.max(1, Math.min(100, Number(urlObj.searchParams.get('limit') || 40)));
        const where = [];
        const args = [];
        if (!includeSub) where.push('s.is_subagent = 0');
        if (source && source !== 'all') {
          where.push('s.source = ?');
          args.push(source);
        } else {
          where.push("s.source != 'knowledge'");
        }
        if (q) {
          where.push('(LOWER(s.title) LIKE ? OR LOWER(s.session_uid) LIKE ? OR LOWER(COALESCE(p.label, \'\')) LIKE ?)');
          args.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        args.push(limit);
        const rows = db.prepare(`
          SELECT s.session_uid, s.source, s.title, s.project_key, p.label AS project_label,
                 s.git_branch, s.turn_count, s.is_subagent, s.last_activity_at
          FROM sessions s
          LEFT JOIN projects p ON p.project_key = s.project_key
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY s.last_activity_at DESC
          LIMIT ?
        `).all(...args);
        return sendJson(res, 200, { ok: true, sessions: rows });
      }

      // Read session turns
      if (method === 'GET' && pathname === '/api/turns') {
        const sessionUid = String(urlObj.searchParams.get('sessionUid') || '').trim();
        const turnFrom = Number(urlObj.searchParams.get('turnFrom') || 0);
        const turnTo = urlObj.searchParams.has('turnTo')
          ? Number(urlObj.searchParams.get('turnTo'))
          : turnFrom + 19;
        const maxChars = Number(urlObj.searchParams.get('maxChars') || 24000);
        const r = readSessionTurns(db, getCfg(), { sessionUid, turnFrom, turnTo, maxChars });
        return sendJson(res, r.ok ? 200 : 404, r);
      }

      // Search (with Narrow-First filters, ONNX/Ollama/Gemini embeddings & Decision/Ollama/LLM rerank!)
      if (method === 'GET' && pathname === '/api/search') {
        const hostSource = String(urlObj.searchParams.get('hostSource') || '').trim().toLowerCase();
        const cfg = resolveEffectiveConfig(getCfg(), hostSource);
        const query = String(urlObj.searchParams.get('q') || '').trim();
        if (!query) return sendJson(res, 200, { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 });
        const srcRaw = String(urlObj.searchParams.get('sources') || '').trim();
        const sources = srcRaw && srcRaw !== 'all' ? srcRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
        const rawScope = String(urlObj.searchParams.get('scope') || 'all').toLowerCase();
        const isChatScope = rawScope === 'chat' || rawScope === 'current';
        const scope = rawScope === 'project' ? 'project' : 'all';
        const rawUid = String(urlObj.searchParams.get('sessionUid') || '').trim();
        const sessionUid = ['1', 'true'].includes(urlObj.searchParams.get('isNewEmptyChat'))
          || (hostSource && sessionSource(rawUid) !== normalizeIdeId(hostSource)) ? '' : rawUid;
        if (isChatScope && !sessionUid) {
          return sendJson(res, 200, { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 });
        }
        const workspace = String(urlObj.searchParams.get('workspace') || urlObj.searchParams.get('projectKey') || '').trim() || undefined;
        const roleParam = String(urlObj.searchParams.get('role') || 'all').trim().toLowerCase();
        const role = roleParam === 'agent' ? 'assistant' : roleParam;
        const since = String(urlObj.searchParams.get('since') || '').trim() || undefined;
        const includeSubagents = urlObj.searchParams.get('subagents') === '1';
        const limit = Math.max(1, Math.min(30, Number(urlObj.searchParams.get('limit') || 12)));
        const rerankParam = urlObj.searchParams.get('rerank');
        const doRerank = rerankParam !== null ? rerankParam === '1' : Boolean(cfg?.search?.rerankEnabled);
        const resSearch = await searchMemoryEnhanced(db, cfg, {
          query,
          sources,
          scope,
          workspace: scope === 'project' ? workspace : undefined,
          sessionUid: isChatScope ? sessionUid : undefined,
          activeSessionUid: sessionUid || undefined,
          includeChronicle: !isChatScope,
          includeMedia: !isChatScope,
          role,
          since,
          includeSubagents,
          limit,
          rerankEnabled: doRerank,
          fetchImpl: opts.fetchImpl,
        });
        if (resSearch?.ok) recordUsageEvent(db, 'search', { elapsedMs: resSearch.elapsedMs });
        return sendJson(res, 200, { ...resSearch, rerank: resSearch.layers?.rerank ? { applied: true, engine: resSearch.layers?.rerankEngine || 'decision' } : null });
      }

      // Trigger index refresh
      if (method === 'POST' && pathname === '/api/index') {
        const body = await readJsonBody(req);
        const rep = await indexForCommand(db, getCfg(), {
          force: Boolean(body.force),
          sources: Array.isArray(body.sources) ? body.sources : undefined,
          skipGit: true,
        });
        return sendJson(res, 200, rep);
      }

      // Chronicle cards & showcase
      if (method === 'GET' && pathname === '/api/chronicle') {
        const projectKey = String(urlObj.searchParams.get('projectKey') || '').trim();
        const includeClosed = urlObj.searchParams.get('archived') === '1';
        const where = [];
        const args = [];
        if (projectKey && projectKey !== 'all') { where.push('t.project_key = ?'); args.push(projectKey); }
        if (!includeClosed) {
          where.push("t.state NOT IN ('completed_archived','superseded_archived','rejected_obsolete')");
        }
        const rows = db.prepare(`
          SELECT t.*, p.label AS project_label
          FROM chronicle_topics t
          LEFT JOIN projects p ON p.project_key = t.project_key
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY t.pinned DESC, t.updated_at DESC
          LIMIT 150
        `).all(...args).map((r) => ({
          ...r,
          pinned: Boolean(r.pinned),
          layer3: (() => { try { return JSON.parse(r.layer3_json || '{}'); } catch { return {}; } })(),
          linkedFiles: (() => { try { return JSON.parse(r.linked_files_json || '[]'); } catch { return []; } })(),
          linkedMedia: (() => { try { return JSON.parse(r.linked_media_json || '[]'); } catch { return []; } })(),
        }));
        const showcase = projectKey && projectKey !== 'all'
          ? buildChronicleShowcase(db, getCfg(), { workspace: projectKey, includeArchived: includeClosed })
          : null;
        return sendJson(res, 200, { ok: true, cards: rows, showcase: showcase?.ok ? showcase : null });
      }

      if (method === 'GET' && pathname === '/api/chronicle/planes') {
        const rawUid = String(urlObj.searchParams.get('sessionUid') || '').trim();
        const hostSource = normalizeIdeProfileKey(urlObj.searchParams.get('hostSource')) || sessionSource(rawUid) || 'agy';
        const cfg = resolveEffectiveConfig(getCfg(), hostSource);
        void requestIndexRefresh(db, cfg)?.catch(() => {});
        const activeSession = resolveActiveSession(db, {
          hostSource, sessionUid: rawUid, allowRecent: false,
          isNewEmptyChat: ['1', 'true'].includes(urlObj.searchParams.get('isNewEmptyChat')),
        });
        const sessionUid = activeSession.sessionUid;
        const projectKey = rawUid && !sessionUid ? '' : String(urlObj.searchParams.get('projectKey') || activeSession.projectKey || '').trim();
        const data = listChronicleCardsByPlanes(db, {
          ...chronicleViewOptions(urlObj.searchParams),
          projectKey: projectKey || 'global-unassigned',
          sessionUid,
          hostSource,
          cfg,
        });
        const lastHookInjection = sessionUid
          ? getLastHookInjectionState(getPaths().locksDir, sessionUid, data.filterProjectKey || projectKey)
          : null;
        const chronicleBusy = Boolean(
          sessionUid && !activeSession.isNewEmptyChat
          && isAnyCrystallizerLockActive(getPaths().locksDir, {
            sessionUid,
            source: hostSource,
            requireSession: true,
          }),
        );
        return sendJson(res, 200, { ...data, activeSession, hostSource, lastHookInjection, chronicleBusy, hookStatus: getIdeHookStatus(hostSource, { cfg }) });
      }

      if (method === 'GET' && pathname === '/api/chronicle/context-preview') {
        const rawUid = String(urlObj.searchParams.get('sessionUid') || '').trim();
        const hostSource = normalizeIdeProfileKey(urlObj.searchParams.get('hostSource')) || sessionSource(rawUid) || 'agy';
        const cfg = resolveEffectiveConfig(getCfg(), hostSource);
        const active = resolveActiveSession(db, {
          hostSource, sessionUid: rawUid, allowRecent: false,
          isNewEmptyChat: ['1', 'true'].includes(urlObj.searchParams.get('isNewEmptyChat')),
        });
        const { sessionUid } = active;
        const projectKey = rawUid && !sessionUid ? 'global-unassigned' : String(urlObj.searchParams.get('projectKey') || active.projectKey || 'global-unassigned').trim();
        const current = buildChronicleShowcase(db, cfg, {
          workspace: projectKey,
          sessionUid,
          hostSource,
          transportHost: hostSource,
          preset: cfg.showcasePreset || 'compact',
        });
        const lastInjected = !active.isNewEmptyChat && rawUid === sessionUid && active.projectKey === projectKey
          ? await inspectSessionHookSnapshot(getPaths().locksDir, sessionUid, projectKey, hostSource, db, cfg) : null;
        return sendJson(res, 200, {
          ok: true,
          projectKey,
          sessionUid,
          currentRendered: current?.ok ? current.rendered : '',
          currentTokens: Number(current?.approxTokens || 0),
          lastInjected,
        });
      }

      if (method === 'POST' && pathname === '/api/chronicle/policy') {
        const body = await readJsonBody(req);
        const resPol = setChronicleMemoryPolicy(body, { cfg: getCfg() });
        return sendJson(res, resPol?.ok ? 200 : 400, resPol || { ok: false, error: 'Policy update failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/assign-project') {
        const body = await readJsonBody(req);
        const r = reassignSessionProject(db, getCfg(), body);
        return sendJson(res, r?.ok ? 200 : 400, r || { ok: false, error: 'Assign project failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/branch-merge-preview') {
        const body = await readJsonBody(req);
        const r = previewBranchMerge(db, getCfg(), body);
        return sendJson(res, r?.ok ? 200 : 400, r || { ok: false, error: 'Preview failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/branch-merge') {
        const body = await readJsonBody(req);
        const r = mergeBranchToProject(db, getCfg(), body);
        return sendJson(res, r?.ok ? 200 : 400, r || { ok: false, error: 'Merge failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/project-link') {
        const body = await readJsonBody(req);
        const fn = body.action === 'unlink' ? unlinkProjectsManually : linkProjectsManually;
        const r = fn(db, getCfg(), body.projectKeyA || '', body.projectKeyB || '');
        return sendJson(res, r?.ok ? 200 : 400, r || { ok: false, error: 'Link failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/migrate-project') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const moved = reassignSessionProject(db, cfg, body);
        if (!moved?.ok) return sendJson(res, 400, moved || { ok: false, error: 'Move failed' });
        const brief = compileProjectMigrationBrief(db, cfg, {
          sessionUid: body.sessionUid || '',
          projectKey: moved.projectKey || body.targetProjectKey || '',
          targetProjectLabel: moved.projectLabel || body.targetProjectKey || '',
        });
        return sendJson(res, 200, {
          ok: true,
          nativeCreated: false,
          projectKey: moved.projectKey,
          projectLabel: moved.projectLabel,
          movedCards: Number(moved.movedCards || 0),
          briefPrompt: brief?.prompt || brief?.briefPrompt || '',
        });
      }

      if (pathname === '/api/chronicle/jobs' && (method === 'GET' || method === 'POST')) {
        const args = method === 'POST' ? await readJsonBody(req) : Object.fromEntries(urlObj.searchParams);
        const result = await handleTurnJobs(db, getCfg(), args.hostSource, args, method === 'POST');
        return sendJson(res, 200, result);
      }
      if (method === 'POST' && pathname === '/api/chronicle/extract') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const sessUid = String(body.sessionUid || '').trim();
        if (!sessUid) return sendJson(res, 400, { ok: false, error: 'sessionUid is required' });
        const source = sessionSource(sessUid);
        if (!source) return sendJson(res, 400, { ok: false, error: 'Unknown chat source' });
        const profile = resolveEffectiveConfig(cfg, source);
        await requestIndexRefresh(db, profile, source);
        const r = await processCompletedTurns(db, profile, {
          projectKey: body.projectKey, sessionUid: sessUid, source,
        });
        return sendJson(res, r?.ok ? 200 : 400, { ...r, appliedCount: Array.isArray(r?.applied) ? r.applied.length : 0 });
      }

      if (method === 'POST' && pathname === '/api/chronicle/history-sync') {
        const data = await readJsonBody(req);
        const host = normalizeIdeProfileKey(data.hostSource) || sessionSource(data.sessionUid) || 'agy';
        const cfg = resolveEffectiveConfig(getCfg(), host);
        const result = await historySyncAction(db, cfg, data, host, () => broadcastEvent('history_sync'));
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      if (method === 'POST' && pathname === '/api/chronicle/consolidate') {
        const data = await readJsonBody(req);
        const host = normalizeIdeProfileKey(data.hostSource) || sessionSource(data.sessionUid) || 'agy';
        const cfg = resolveEffectiveConfig(getCfg(), host);
        const result = await consolidateMemoryAction(db, cfg, data, () => {
          try { opts.onChronicleChanged?.(); } catch {}
          broadcastEvent('chronicle_change', { source: 'sleep_consolidation' });
        });
        return sendJson(res, result?.ok ? 200 : 400, result || { ok: false, error: 'Consolidation failed' });
      }

      if (method === 'POST' && pathname === '/api/chronicle/save') {
        const body = await readJsonBody(req);
        const r = saveChronicleCard(db, getCfg(), { ...body, actor: 'user:webui' });
        if (r?.ok) recordUsageEvent(db, 'card');
        return sendJson(res, r.ok ? 200 : 400, r);
      }

      // Media list / L1 / safe binary preview / scan / enrich / single enrich
      if (method === 'GET' && pathname === '/api/media') {
        const q = String(urlObj.searchParams.get('q') || '').trim().toLowerCase();
        const kind = String(urlObj.searchParams.get('kind') || 'all').toLowerCase();
        const status = String(urlObj.searchParams.get('status') || 'all').toLowerCase();
        const limit = Math.max(1, Math.min(80, Number(urlObj.searchParams.get('limit') || 36)));
        const offset = Math.max(0, Number(urlObj.searchParams.get('offset') || 0));

        const where = [];
        const args = [];
        if (kind && kind !== 'all') { where.push('kind = ?'); args.push(kind); }
        if (status && status !== 'all') { where.push('status = ?'); args.push(status); }
        if (q) {
          where.push('(LOWER(file_name) LIKE ? OR LOWER(l0_summary) LIKE ? OR LOWER(l1_structure_json) LIKE ?)');
          args.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const totalMatch = Number(db.prepare(`SELECT COUNT(*) AS c FROM media_index ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`).get(...args)?.c || 0);
        args.push(limit, offset);
        const items = db.prepare(`
          SELECT sha256, kind, mime, file_name, file_path, file_size, l0_summary, status, provider_used, project_key, source_anchors_json, updated_at
          FROM media_index
          ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
          ORDER BY CASE WHEN status = 'indexed_vision' THEN 0 WHEN status = 'indexed_text' THEN 1 ELSE 2 END ASC, updated_at DESC
          LIMIT ? OFFSET ?
        `).all(...args).map((r) => ({
          sha256: r.sha256,
          shaPrefix: r.sha256.slice(0, 12),
          kind: r.kind,
          mime: r.mime,
          fileName: r.file_name,
          filePath: r.file_path,
          fileSize: r.file_size,
          status: r.status,
          providerUsed: r.provider_used,
          l0Summary: r.l0_summary,
          projectKey: r.project_key,
          sourceAnchors: (() => { try { return JSON.parse(r.source_anchors_json || '[]'); } catch { return []; } })(),
          existsOnDisk: fs.existsSync(r.file_path),
          previewUrl: SAFE_PREVIEW_MIMES.has(r.mime) ? `/api/media/file/${r.sha256}` : '',
          updatedAt: r.updated_at,
        }));
        return sendJson(res, 200, { ok: true, totalMatch, items, stats: getMediaStats(db) });
      }

      if (method === 'GET' && pathname.startsWith('/api/media/l1/')) {
        const sha = decodeURIComponent(pathname.slice('/api/media/l1/'.length));
        const r = getMediaL1(db, sha);
        return sendJson(res, r.ok ? 200 : 404, r);
      }

      if (method === 'GET' && pathname.startsWith('/api/media/file/')) {
        const sha = decodeURIComponent(pathname.slice('/api/media/file/'.length)).replace(/[^a-f0-9]/gi, '').toLowerCase();
        if (sha.length < 8) return sendJson(res, 400, { ok: false, error: 'Invalid hash' });
        const row = db.prepare('SELECT file_path, mime, file_name FROM media_index WHERE sha256 = ? LIMIT 1').get(sha);
        if (!row || !row.file_path || !fs.existsSync(row.file_path)) {
          return sendJson(res, 404, { ok: false, error: 'Media file not found' });
        }
        if (!SAFE_PREVIEW_MIMES.has(String(row.mime || '').toLowerCase())) {
          return sendJson(res, 415, { ok: false, error: 'Preview disabled for this file type' });
        }
        const st = fs.statSync(row.file_path);
        res.writeHead(200, {
          'Content-Type': row.mime,
          'Content-Length': st.size,
          'Cache-Control': 'private, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        });
        fs.createReadStream(row.file_path).pipe(res);
        return;
      }

      if (method === 'POST' && pathname === '/api/media/scan') {
        const body = await readJsonBody(req);
        const r = scanMediaSources(db, getCfg(), {
          sources: Array.isArray(body.sources) ? body.sources : undefined,
          force: Boolean(body.force),
        });
        return sendJson(res, 200, r);
      }

      if (method === 'POST' && pathname === '/api/media/enrich') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        if (body.sha256) {
          const item = getMediaL1(db, body.sha256);
          if (!item.ok) return sendJson(res, 404, item);
          const desc = await describeMediaWithProvider(cfg, {
            filePath: item.filePath,
            kind: item.kind,
            mime: item.mime,
            fetchImpl: opts.fetchImpl,
          });
          if (!desc.ok) return sendJson(res, 400, desc);
          const saved = registerMedia(db, {
            filePath: item.filePath,
            l0Summary: desc.l0Summary,
            l1Structure: desc.l1Structure,
            providerUsed: desc.providerUsed,
          });
          return sendJson(res, 200, { ok: true, item: saved, l1Structure: desc.l1Structure });
        }
        const r = await enrichPendingMedia(db, cfg, {
          limit: Number(body.limit || 5),
          onlySince: body.onlySince || '',
          kinds: Array.isArray(body.kinds) ? body.kinds : undefined,
          dryRun: Boolean(body.dryRun),
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, r.ok ? 200 : 400, r);
      }

      if (method === 'POST' && pathname === '/api/media/update-l0') {
        const body = await readJsonBody(req);
        const item = getMediaL1(db, body.sha256);
        if (!item.ok) return sendJson(res, 404, item);
        const saved = registerMedia(db, {
          filePath: item.filePath,
          l0Summary: String(body.l0Summary || '').trim(),
          l1Structure: body.l1Structure || item.l1Structure,
          providerUsed: 'user-edited',
        });
        return sendJson(res, 200, saved);
      }

      if (method === 'POST' && pathname === '/api/compact/plan') {
        const body = await readJsonBody(req);
        const analyze = onProgress => analyzeCompact(db, getCfg(), body, {
          onProgress,
          fetchImpl: opts.fetchImpl,
          previewUrl: item => SAFE_PREVIEW_MIMES.has(item.mime) ? '/api/media/file/' + item.sha256 : '',
        });
        if (req.headers.accept === 'application/x-ndjson') return await streamCompactAnalysis(res, analyze);
        const result = await analyze();
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      if (method === 'POST' && pathname === '/api/compact/compile') {
        const result = compileCompact(await readJsonBody(req));
        if (result?.ok) recordUsageEvent(db, 'compaction');
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      // Subscription CLI detection, warm pool status & real pong test
      if (method === 'GET' && pathname === '/api/cli/status') {
        const fetchModels = urlObj.searchParams.get('models') !== '0';
        const force = urlObj.searchParams.get('force') === '1';
        const cliTools = fetchModels ? await refreshInstalledClis({ force }) : detectInstalledClis({ fetchModels: false, force });
        return sendJson(res, 200, {
          ok: true,
          cliTools,
          hotPool: getHotCliPoolStatus(),
          curatedModels: CURATED_CLI_MODELS,
          defaultModels: DEFAULT_CLI_MODELS,
        });
      }

      if (method === 'POST' && pathname === '/api/cli/test') {
        const body = await readJsonBody(req);
        const runner = String(body.runner || '').trim().toLowerCase();
        if (!SUPPORTED_CLI_RUNNERS.includes(runner)) {
          return sendJson(res, 400, { ok: false, error: `Unsupported CLI runner: ${runner}` });
        }
        const model = typeof body.model === 'string' ? body.model.trim().slice(0, 120) : '';
        const r = await testProviderConnection(getCfg(), {
          provider: `cli:${runner}`,
          model,
          timeoutMs: 45_000,
        });
        return sendJson(res, r.ok ? 200 : 400, { ...r, hotPool: getHotCliPoolStatus() });
      }

      // Unified SQLite Settings API (`memory.db` `settings` table — single source of truth across ALL IDEs & chats)
      if (method === 'GET' && pathname === '/api/settings') {
        const rawScope = urlObj.searchParams.get('scope');
        const rawScopes = urlObj.searchParams.get('scopes');
        const rawKey = urlObj.searchParams.get('key');
        if (rawScope && rawKey) {
          const normScope = normalizeSettingScope(rawScope);
          if (!normScope) return sendJson(res, 400, { ok: false, error: 'Invalid scope' });
          const val = getSetting(db, normScope, rawKey, null);
          return sendJson(res, 200, { ok: true, scope: normScope, key: rawKey, value: val });
        }
        if (rawScope) {
          const normScope = normalizeSettingScope(rawScope);
          if (!normScope) return sendJson(res, 400, { ok: false, error: 'Invalid scope' });
          return sendJson(res, 200, { ok: true, scope: normScope, settings: getScopeSettings(db, normScope) });
        }
        const scopesList = rawScopes
          ? rawScopes.split(',').map((s) => s.trim()).filter(Boolean)
          : undefined;
        return sendJson(res, 200, { ok: true, scopes: listAllSettings(db, { scopes: scopesList }) });
      }

      if (method === 'POST' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const deleteNull = Boolean(body.deleteNull);
        const syncGlobalMirrorToConfig = (globalPatch) => {
          if (!globalPatch || typeof globalPatch !== 'object') return;
          const cfgPatch = {};
          if (typeof globalPatch.autoUpdate === 'boolean') {
            cfgPatch.ui = { ...(cfgPatch.ui || {}), autoUpdate: globalPatch.autoUpdate };
          }
          if (globalPatch.updateChannel === 'beta' || globalPatch.updateChannel === 'stable') {
            cfgPatch.ui = { ...(cfgPatch.ui || {}), updateChannel: globalPatch.updateChannel };
          }
          if (globalPatch.search && typeof globalPatch.search === 'object') {
            cfgPatch.search = globalPatch.search;
          }
          if (Object.keys(cfgPatch).length > 0) {
            try { patchConfig(cfgPatch); } catch {}
          }
        };

        if (body.scopes && typeof body.scopes === 'object' && !Array.isArray(body.scopes)) {
          const results = {};
          for (const [sc, scPatch] of Object.entries(body.scopes)) {
            if (!scPatch || typeof scPatch !== 'object' || Array.isArray(scPatch)) continue;
            const normScope = normalizeSettingScope(sc);
            if (!normScope) continue;
            const r = patchScopeSettings(db, normScope, scPatch, { deleteNull });
            results[normScope] = r.settings || {};
            if (normScope === 'global') syncGlobalMirrorToConfig(scPatch);
          }
          return sendJson(res, 200, { ok: true, scopes: results });
        }

        const normScope = normalizeSettingScope(body.scope || 'global');
        if (!normScope) return sendJson(res, 400, { ok: false, error: 'Invalid scope' });
        if (typeof body.key === 'string' && body.key.trim()) {
          const r = setSetting(db, normScope, body.key.trim(), body.value);
          if (!r.ok) return sendJson(res, 400, r);
          if (normScope === 'global') syncGlobalMirrorToConfig({ [body.key.trim()]: body.value });
          return sendJson(res, 200, r);
        }
        const patchObj = (body.patch && typeof body.patch === 'object' && !Array.isArray(body.patch))
          ? body.patch
          : ((body.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)) ? body.settings : null);
        if (!patchObj) return sendJson(res, 400, { ok: false, error: 'patch, key, or scopes object is required' });
        const r = patchScopeSettings(db, normScope, patchObj, { deleteNull });
        if (!r.ok) return sendJson(res, 400, r);
        if (normScope === 'global') syncGlobalMirrorToConfig(patchObj);
        return sendJson(res, 200, r);
      }

      if (method === 'DELETE' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const normScope = normalizeSettingScope(body.scope || urlObj.searchParams.get('scope') || '');
        if (!normScope) return sendJson(res, 400, { ok: false, error: 'scope is required' });
        const key = String(body.key || urlObj.searchParams.get('key') || '').trim();
        if (key) {
          return sendJson(res, 200, deleteSetting(db, normScope, key));
        }
        if (body.clearScope === true || urlObj.searchParams.get('clearScope') === '1') {
          return sendJson(res, 200, clearScopeSettings(db, normScope));
        }
        return sendJson(res, 400, { ok: false, error: 'key or clearScope=true is required' });
      }

      // Settings & Provider Keys (NEVER return raw key strings!)
      if (method === 'POST' && pathname === '/api/config') {
        const body = await readJsonBody(req);
        const current = loadConfig();
        const patch = {};
        if (Array.isArray(body.enabledSources)) {
          patch.enabledSources = body.enabledSources.filter((s) => ['agy', 'codex', 'claude', 'opencode', 'kiro'].includes(s));
        }
        if (typeof body.strictWorkspace === 'boolean') patch.strictWorkspace = body.strictWorkspace;
        if (['compact', 'balanced', 'deep'].includes(body.showcasePreset)) patch.showcasePreset = body.showcasePreset;
        const targetIde = profileTarget(body.targetIde);
        if (body.targetIde && !targetIde) return sendJson(res, 400, { ok: false, error: 'Unknown target IDE' });
        if (body.chronicle && typeof body.chronicle === 'object') {
          const previous = targetIde && targetIde !== 'all' ? resolveEffectiveConfig(current, targetIde) : current;
          patch.chronicle = chronicleProfilePatch(body.chronicle, previous.chronicle);
        }
        const nextSearch = { ...(current.search || {}) };
        if (typeof body.smartSearch === 'boolean') nextSearch.smartSearch = body.smartSearch;
        if (typeof body.graphEnabled === 'boolean') nextSearch.graphEnabled = body.graphEnabled;
        if (typeof body.vectorEnabled === 'boolean') nextSearch.vectorEnabled = body.vectorEnabled;
        if (typeof body.vectorModel === 'string' && body.vectorModel.trim()) nextSearch.vectorModel = normalizeVectorProfile(body.vectorModel);
        if (typeof body.embeddingProvider === 'string' && body.embeddingProvider.trim()) nextSearch.embeddingProvider = body.embeddingProvider.trim().toLowerCase();
        if (typeof body.ollamaEmbedModel === 'string' && body.ollamaEmbedModel.trim()) nextSearch.ollamaEmbedModel = body.ollamaEmbedModel.trim().slice(0, 80);
        if (typeof body.geminiEmbedModel === 'string' && body.geminiEmbedModel.trim()) nextSearch.geminiEmbedModel = body.geminiEmbedModel.trim().slice(0, 80);
        if (typeof body.rerankEnabled === 'boolean') nextSearch.rerankEnabled = body.rerankEnabled;
        if (typeof body.rerankEngine === 'string' && ['decision', 'ollama', 'llm'].includes(body.rerankEngine.trim().toLowerCase())) nextSearch.rerankEngine = body.rerankEngine.trim().toLowerCase();
        if (body.search && typeof body.search === 'object') {
          if (typeof body.search.smartSearch === 'boolean') nextSearch.smartSearch = body.search.smartSearch;
          if (typeof body.search.graphEnabled === 'boolean') nextSearch.graphEnabled = body.search.graphEnabled;
          if (typeof body.search.vectorEnabled === 'boolean') nextSearch.vectorEnabled = body.search.vectorEnabled;
          if (typeof body.search.vectorModel === 'string') nextSearch.vectorModel = normalizeVectorProfile(body.search.vectorModel);
          if (typeof body.search.embeddingProvider === 'string') nextSearch.embeddingProvider = body.search.embeddingProvider.trim().toLowerCase();
          if (typeof body.search.ollamaEmbedModel === 'string') nextSearch.ollamaEmbedModel = body.search.ollamaEmbedModel.trim().slice(0, 80);
          if (typeof body.search.geminiEmbedModel === 'string') nextSearch.geminiEmbedModel = body.search.geminiEmbedModel.trim().slice(0, 80);
          if (typeof body.search.rerankEnabled === 'boolean') nextSearch.rerankEnabled = body.search.rerankEnabled;
          if (typeof body.search.rerankEngine === 'string' && ['decision', 'ollama', 'llm'].includes(body.search.rerankEngine.trim().toLowerCase())) nextSearch.rerankEngine = body.search.rerankEngine.trim().toLowerCase();
        }
        const nextModules = { ...(current.modules || {}) };
        if (body.modules && typeof body.modules === 'object') {
          for (const mk of ['smartSearch', 'projectMemoryEnabled', 'smartCompactEnabled', 'quotaEnabled']) {
            if (typeof body.modules[mk] === 'boolean') nextModules[mk] = body.modules[mk];
          }
        }
        let saved;
        if (targetIde === 'all' || targetIde) {
          const searchDelta = {};
          const rawSearchSrc = { ...body, ...(body.search && typeof body.search === 'object' ? body.search : {}) };
          for (const sk of ['smartSearch', 'graphEnabled', 'vectorEnabled', 'vectorModel', 'embeddingProvider', 'ollamaEmbedModel', 'geminiEmbedModel', 'rerankEnabled', 'rerankEngine']) {
            if (rawSearchSrc[sk] !== undefined) searchDelta[sk] = nextSearch[sk];
          }
          const modDelta = {};
          if (body.modules && typeof body.modules === 'object') {
            for (const mk of ['smartSearch', 'projectMemoryEnabled', 'smartCompactEnabled', 'quotaEnabled']) {
              if (typeof body.modules[mk] === 'boolean') modDelta[mk] = body.modules[mk];
            }
          }
          const scopedPatch = {
            ...(patch.enabledSources ? { enabledSources: patch.enabledSources } : {}),
            ...(typeof patch.strictWorkspace === 'boolean' ? { strictWorkspace: patch.strictWorkspace } : {}),
            ...(Object.keys(searchDelta).length ? { search: searchDelta } : {}),
            ...(Object.keys(modDelta).length ? { modules: modDelta } : {}),
            ...(patch.chronicle && Object.keys(patch.chronicle).length ? { chronicle: patch.chronicle } : {}),
          };
          saved = targetIde === 'all'
            ? patchAllIdeProfiles(scopedPatch)
            : patchIdeProfile(targetIde, scopedPatch);
        } else {
          saved = saveConfig({
            ...current,
            ...patch,
            search: nextSearch,
            modules: nextModules,
            chronicle: { ...current.chronicle, ...(patch.chronicle || {}) },
          });
        }
        const explicitVecToggle = typeof body.vectorEnabled === 'boolean' || typeof body.search?.vectorEnabled === 'boolean';
        if (explicitVecToggle) {
          patchConfig({ ui: { vectorUserToggled: true, vectorAutoBootstrapOff: !nextSearch.vectorEnabled } });
          if (nextSearch.vectorEnabled === true && !fs.existsSync(getPaths().vectorsDbPath)) {
            const effSearch = (targetIde && targetIde !== 'all' ? resolveEffectiveConfig(saved, targetIde)?.search : saved?.search) || nextSearch;
            const vecOpts = {
              embeddingProvider: effSearch.embeddingProvider || 'onnx',
              modelProfile: normalizeVectorProfile(effSearch.vectorModel),
              ollamaEmbedModel: effSearch.ollamaEmbedModel || 'bge-m3',
              geminiEmbedModel: effSearch.geminiEmbedModel || 'gemini-embedding-001',
            };
            if (!getVectorStatus(vecOpts).busy) {
              void startVectorInstallAndIndex(db, vecOpts)
                .then(() => opts.onProfileChanged?.())
                .catch(() => {});
            }
          }
        }
        const hookFailure = syncAllIdeHooksForProfile(saved, targetIde, patch.chronicle);
        if (hookFailure) return sendJson(res, 200, hookFailure);
        let customProvider = getCustomProviderSettings(saved);
        if (body.customProvider && typeof body.customProvider === 'object') {
          const cp = body.customProvider;
          const isValidHttpUrl = (u) => {
            const s = String(u || '').trim();
            return s === '' || /^https?:\/\//i.test(s);
          };
          for (const [field, val] of [
            ['openaiBaseUrl', cp.openaiBaseUrl],
            ['anthropicBaseUrl', cp.anthropicBaseUrl],
            ['ollamaUrl', cp.ollamaUrl],
          ]) {
            if (typeof val === 'string' && !isValidHttpUrl(val)) {
              return sendJson(res, 400, { ok: false, error: `Invalid ${field}: must start with http:// or https://` });
            }
          }
          const cpPatch = {};
          if (typeof cp.openaiBaseUrl === 'string') cpPatch.openaiBaseUrl = cp.openaiBaseUrl;
          if (typeof cp.openaiApiKey === 'string') cpPatch.openaiApiKey = cp.openaiApiKey;
          if (cp.clearOpenaiKey === true) cpPatch.clearOpenaiKey = true;
          if (typeof cp.anthropicBaseUrl === 'string') cpPatch.anthropicBaseUrl = cp.anthropicBaseUrl;
          if (typeof cp.anthropicApiKey === 'string') cpPatch.anthropicApiKey = cp.anthropicApiKey;
          if (cp.clearAnthropicKey === true) cpPatch.clearAnthropicKey = true;
          if (typeof cp.ollamaUrl === 'string') cpPatch.ollamaUrl = cp.ollamaUrl;
          if (Object.keys(cpPatch).length > 0) {
            // Clear any Toolkit-created named connection so flat Web UI settings actually take effect
            cpPatch.activeConnectionId = '';
            if (targetIde && targetIde !== 'all') cpPatch.hostIde = targetIde;
            customProvider = saveCustomProviderSettings(cpPatch);
          }
        }
        const latestCfg = opts.config ? saved : resolveEffectiveConfig(loadConfig(), targetIde);
        return sendJson(res, 200, { ok: true, config: latestCfg, activeProfile: targetIde, provider: getProviderStatus(latestCfg), customProvider });
      }

      if (method === 'POST' && pathname === '/api/keys') {
        const body = await readJsonBody(req);
        const action = String(body.action || '').toLowerCase();
        if (['add', 'remove', 'delete', 'toggle', 'enable-all'].includes(action)) {
          const out = manageGeminiKey(body, { host: body.targetIde || '' });
          const code = out.ok ? 200 : Number(out.statusCode || 400);
          return sendJson(res, code, out);
        }
        const providers = loadProvidersSafe();
        if (!Array.isArray(providers.geminiKeys)) providers.geminiKeys = [];
        if (action === 'import-toolkit') {
          const src = String(body.sourcePath || detectToolkitSecretsCandidates()[0] || '').trim();
          if (!src) return sendJson(res, 404, { ok: false, error: 'AntiGravity Features byok-secrets.json not found.' });
          const imp = importKeysFromToolkit({ sourcePath: src });
          return sendJson(res, imp.ok ? 200 : 400, { ...imp, keys: listMaskedGeminiKeys(), provider: getProviderStatus(getCfg()) });
        }
        if (action === 'rotation') {
          if (body.rotation === 'failover' || body.rotation === 'round-robin') providers.rotation = body.rotation;
          if (Number.isFinite(Number(body.softRpdLimit))) {
            providers.softRpdLimit = Math.min(100000, Math.max(100, Math.round(Number(body.softRpdLimit))));
          }
          saveProviders(providers);
          return sendJson(res, 200, { ok: true, provider: getProviderStatus(getCfg()) });
        }
        return sendJson(res, 400, { ok: false, error: 'Unsupported key action.' });
      }

      if (method === 'POST' && pathname === '/api/connections/save') {
        const body = await readJsonBody(req);
        const liveModel = String(body.liveModel || body.model || '').trim();
        const backgroundModel = String(body.backgroundModel || liveModel).trim();
        const r = saveNamedConnection({
          id: body.id || '',
          protocol: body.protocol || 'openai-compat',
          label: body.label || '',
          baseUrl: body.baseUrl || '',
          apiKey: body.apiKey || '',
          liveModel,
          backgroundModel,
          targetIde: body.targetIde,
          hostSource: body.hostSource,
          activate: body.activate !== false,
        });
        const rawLatest = loadConfig();
        const target = profileTarget(body.targetIde, body.hostSource || '');
        const latest = (target && target !== 'all') ? resolveEffectiveConfig(rawLatest, target) : rawLatest;
        return sendJson(res, r?.ok ? 200 : 400, { ...r, customProvider: getCustomProviderSettings(latest), provider: getProviderStatus(latest) });
      }

      if (method === 'POST' && pathname === '/api/connections/delete') {
        const body = await readJsonBody(req);
        const r = deleteNamedConnection(body.id || '', { targetIde: body.targetIde, hostSource: body.hostSource });
        const rawLatest = loadConfig();
        const target = profileTarget(body.targetIde, body.hostSource || '');
        const latest = (target && target !== 'all') ? resolveEffectiveConfig(rawLatest, target) : rawLatest;
        return sendJson(res, r?.ok ? 200 : 400, { ...r, customProvider: getCustomProviderSettings(latest), provider: getProviderStatus(latest) });
      }

      if (method === 'POST' && pathname === '/api/providers/test') {
        const body = await readJsonBody(req);
        const target = profileTarget(body.targetIde);
        if (body.targetIde && !target) return sendJson(res, 400, { ok: false, error: 'Unknown target IDE' });
        const cfg = resolveEffectiveConfig(getCfg(), target);
        const r = await testProviderConnection(cfg, {
          provider: body.provider || cfg.chronicle?.provider,
          keyId: body.keyId || undefined,
          connectionId: body.connectionId || undefined,
          model: body.model || undefined,
          reenableOnSuccess: Boolean(body.reenableOnSuccess),
          timeoutMs: 45_000,
        });
        return sendJson(res, r?.ok ? 200 : 400, { ...r, hotPool: getHotCliPoolStatus() });
      }

      // Apply current IDE profile settings explicitly to all IDEs (AntiGravity, Codex, Claude)
      if (method === 'POST' && pathname === '/api/profile/apply-all') {
        const body = await readJsonBody(req);
        const srcIde = String(body.hostSource || body.sourceIde || 'agy').trim().toLowerCase();
        const sections = Array.isArray(body.sections) ? body.sections : (body.section ? [body.section] : ['chronicle', 'ui', 'modules']);
        const r = applyProfileToAllIdes(srcIde, sections);
        if (r?.ok && r.appliedSections?.includes('chronicle')) {
          const failure = syncAllIdeHooksForProfile(r.config, 'all', r.config.chronicle);
          if (failure) Object.assign(r, failure);
        }
        return sendJson(res, 200, r);
      }

      // Local Knowledge Folders (.md / Obsidian), Chronicle Markdown Mirror & Importers (v1.10)
      if (method === 'GET' && pathname === '/api/kb/status') {
        const cfg = getCfg();
        const kb = (cfg.knowledge && typeof cfg.knowledge === 'object') ? cfg.knowledge : {};
        const configured = collectConfiguredKnowledgeDirs(cfg);
        const docRow = db.prepare("SELECT COUNT(*) AS docs, COALESCE(SUM(turn_count), 0) AS chunks FROM sessions WHERE source = 'knowledge'").get();
        const watcherStatus = typeof opts.getKbWatcherStatus === 'function' ? opts.getKbWatcherStatus() : null;
        return sendJson(res, 200, {
          ok: true,
          enabled: kb.enabled !== false,
          dirs: configured.map((e) => ({ dir: e.dir, projectKey: e.projectKey, exists: fs.existsSync(e.dir) })),
          suggestedDirs: discoverSuggestedKnowledgeDirs(db, cfg),
          mirrorEnabled: Boolean(kb.mirrorEnabled),
          mirrorDir: String(kb.mirrorDir || ''),
          projectMirrors: kb.projectMirrors || {},
          indexedDocs: Number(docRow?.docs || 0),
          indexedChunks: Number(docRow?.chunks || 0),
          watcher: watcherStatus,
        });
      }

      if (method === 'POST' && pathname === '/api/kb/dirs') {
        const body = await readJsonBody(req);
        const action = String(body.action || 'add').toLowerCase();
        const rawDir = String(body.dir || '').trim();
        const projectKey = String(body.projectKey || '').trim();
        const cfg = getCfg();
        const kb = (cfg.knowledge && typeof cfg.knowledge === 'object')
          ? structuredClone(cfg.knowledge)
          : { enabled: true, dirs: [], projectDirs: {}, mirrorEnabled: false, mirrorDir: '', projectMirrors: {} };
        if (action === 'index') {
          const stats = indexKnowledgeDirs(db, cfg, { force: Boolean(body.force), skipGit: true });
          return sendJson(res, 200, { ok: true, action: 'index', stats });
        }
        if (action === 'add-many') {
          const items = Array.isArray(body.dirs) ? body.dirs : [];
          const added = [];
          for (const it of items.slice(0, 30)) {
            const dRaw = typeof it === 'string' ? it : String(it?.dir || '').trim();
            const pk = typeof it === 'object' ? String(it?.projectKey || '').trim() : '';
            if (!dRaw) continue;
            const dAbs = path.resolve(dRaw);
            if (!fs.existsSync(dAbs)) continue;
            const eq = (x) => path.resolve(typeof x === 'string' ? x : x?.path || '').toLowerCase() === dAbs.toLowerCase();
            if (pk) {
              kb.projectDirs = kb.projectDirs && typeof kb.projectDirs === 'object' ? kb.projectDirs : {};
              const list = Array.isArray(kb.projectDirs[pk]) ? kb.projectDirs[pk] : [];
              if (!list.some(eq)) { kb.projectDirs[pk] = [...list, dAbs]; added.push({ dir: dAbs, projectKey: pk }); }
            } else {
              const list = Array.isArray(kb.dirs) ? kb.dirs : [];
              if (!list.some(eq)) { kb.dirs = [...list, dAbs]; added.push({ dir: dAbs, projectKey: '' }); }
            }
          }
          const saved = patchConfig({ knowledge: kb });
          const stats = added.length ? indexKnowledgeDirs(db, saved, { dirs: added, skipGit: true }) : { scanned: 0, updated: 0 };
          if (typeof opts.onKbDirsChanged === 'function') { try { opts.onKbDirsChanged(); } catch {} }
          return sendJson(res, 200, { ok: true, action: 'add-many', addedCount: added.length, stats, knowledge: saved.knowledge });
        }
        if (!rawDir) return sendJson(res, 400, { ok: false, error: 'dir is required.' });
        const abs = path.resolve(rawDir);
        const normEq = (x) => path.resolve(typeof x === 'string' ? x : x?.path || '').toLowerCase() === abs.toLowerCase();
        if (action === 'remove') {
          kb.dirs = (Array.isArray(kb.dirs) ? kb.dirs : []).filter((d) => !normEq(d));
          if (kb.projectDirs && typeof kb.projectDirs === 'object') {
            for (const pk of Object.keys(kb.projectDirs)) {
              if (projectKey && pk !== projectKey) continue;
              kb.projectDirs[pk] = (Array.isArray(kb.projectDirs[pk]) ? kb.projectDirs[pk] : []).filter((d) => !normEq(d));
              if (!kb.projectDirs[pk].length) delete kb.projectDirs[pk];
            }
          }
          const saved = patchConfig({ knowledge: kb });
          if (typeof opts.onKbDirsChanged === 'function') { try { opts.onKbDirsChanged(); } catch {} }
          return sendJson(res, 200, { ok: true, action: 'remove', dir: abs, knowledge: saved.knowledge });
        }
        if (!fs.existsSync(abs)) return sendJson(res, 400, { ok: false, error: `Directory not found: ${abs}` });
        if (projectKey) {
          kb.projectDirs = kb.projectDirs && typeof kb.projectDirs === 'object' ? kb.projectDirs : {};
          const list = Array.isArray(kb.projectDirs[projectKey]) ? kb.projectDirs[projectKey] : [];
          if (!list.some(normEq)) kb.projectDirs[projectKey] = [...list, abs];
        } else {
          const list = Array.isArray(kb.dirs) ? kb.dirs : [];
          if (!list.some(normEq)) kb.dirs = [...list, abs];
        }
        const saved = patchConfig({ knowledge: kb });
        const stats = indexKnowledgeDirs(db, saved, { dirs: [{ dir: abs, projectKey }], skipGit: true });
        if (typeof opts.onKbDirsChanged === 'function') { try { opts.onKbDirsChanged(); } catch {} }
        return sendJson(res, 200, { ok: true, action: 'add', dir: abs, projectKey, stats, knowledge: saved.knowledge });
      }

      if (method === 'POST' && pathname === '/api/kb/mirror') {
        const body = await readJsonBody(req);
        const cfg = getCfg();
        const projectKey = String(body.projectKey || '').trim();
        const targetDir = String(body.targetDir || cfg?.knowledge?.mirrorDir || '.crossmem-kb').trim();
        if (typeof body.autoMirror === 'boolean') {
          const kb = (cfg.knowledge && typeof cfg.knowledge === 'object') ? structuredClone(cfg.knowledge) : {};
          kb.mirrorEnabled = body.autoMirror;
          if (targetDir) kb.mirrorDir = path.resolve(targetDir);
          patchConfig({ knowledge: kb });
        }
        const rep = mirrorChronicleToMarkdown(db, getCfg(), {
          projectKey,
          targetDir,
          includeArchived: body.includeArchived !== false,
          dryRun: Boolean(body.dryRun),
        });
        return sendJson(res, 200, rep);
      }

      if (method === 'POST' && pathname === '/api/import') {
        const body = await readJsonBody(req);
        const from = String(body.from || '').trim().toLowerCase();
        if (from === 'claude-mem') {
          const rep = importFromClaudeMem(db, getCfg(), {
            path: body.path || '',
            projectKey: body.projectKey || '',
            asCards: body.asCards !== false,
            dryRun: Boolean(body.dryRun),
          });
          return sendJson(res, rep.ok ? 200 : 400, rep);
        }
        if (from === 'markdown-dir' || from === 'obsidian' || from === 'markdown') {
          const rep = importFromMarkdownDir(db, getCfg(), {
            path: body.path || body.dir || '',
            projectKey: body.projectKey || '',
            asCards: Boolean(body.asCards),
            register: body.register !== false,
            dryRun: Boolean(body.dryRun),
            skipGit: true,
          });
          return sendJson(res, rep.ok ? 200 : 400, rep);
        }
        return sendJson(res, 400, { ok: false, error: 'Unsupported import source. Use "claude-mem" or "markdown-dir".' });
      }

      // 1-click Desktop App MCP setup (Codex, Claude, AntiGravity, OpenCode) + automatic Codex shortcut
      if (method === 'POST' && pathname === '/api/setup') {
        const body = await readJsonBody(req);
        const targets = Array.isArray(body.targets) ? body.targets : [];
        const r = setupProfileApps({
          dryRun: Boolean(body.dryRun),
          useNpx: Boolean(body.useNpx),
          patchAsar: body.patchAsar !== false,
          targets,
          binScript: BIN_PATH,
        });
        const normTargets = targets.map((s) => String(s || '').trim().toLowerCase());
        let codexShortcut = null;
        if (!normTargets.length || normTargets.includes('codex')) {
          try {
            const { maybeCreateCodexShortcutIfDetected } = await import('./codex_launcher.js');
            codexShortcut = maybeCreateCodexShortcutIfDetected({
              dryRun: Boolean(body.dryRun),
              binScript: BIN_PATH,
            });
          } catch {}
        }
        return sendJson(res, 200, { ...r, desktopApps: detectDesktopApps(getCfg()), ...(codexShortcut ? { codexShortcut } : {}) });
      }

      if (method === 'POST' && pathname === '/api/setup/install-agy-features') {
        const body = await readJsonBody(req);
        const r = await installAntigravityFeaturesFromUi({ dryRun: Boolean(body?.dryRun), binScript: BIN_PATH, fetchImpl: opts.fetchImpl });
        return sendJson(res, r.ok ? 200 : 400, { ...r, desktopApps: detectDesktopApps(getCfg()) });
      }

      if (method === 'GET' && pathname === '/api/hooks/codex-verify') {
        const force = urlObj.searchParams.get('force') === '1' || urlObj.searchParams.get('force') === 'true';
        const ver = await probeCodexHooksVerification({ cfg: getCfg(), force });
        return sendJson(res, 200, ver);
      }

      // Self-Diagnostics, 1-click Auto-Repair & Anonymized Bug-Report Callback (zero PII/secrets)
      if (method === 'GET' && pathname === '/api/diagnostics') {
        const hostSrc = String(urlObj.searchParams.get('hostSource') || urlObj.searchParams.get('host') || 'webui').trim().toLowerCase();
        const diag = await runSelfDiagnostics({
          db,
          dbPath,
          cfg: getCfg(),
          hostSource: hostSrc,
          inCoreDaemon: true,
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, 200, diag);
      }

      if (method === 'POST' && pathname === '/api/diagnostics/repair') {
        const body = await readJsonBody(req);
        const hostSrc = String(body.hostSource || body.host || 'webui').trim().toLowerCase();
        const rep = await runSelfRepair({
          db,
          dbPath,
          cfg: getCfg(),
          hostSource: hostSrc,
          inCoreDaemon: true,
          reloadAgy: Boolean(body.reloadAgy || hostSrc === 'agy'),
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, 200, rep);
      }

      if (method === 'POST' && pathname === '/api/diagnostics/report-bundle') {
        const body = await readJsonBody(req);
        const hostSrc = String(body.hostSource || body.host || 'webui').trim().toLowerCase();
        const diag = (body.diagnostics && typeof body.diagnostics === 'object')
          ? body.diagnostics
          : await runSelfDiagnostics({ db, dbPath, cfg: getCfg(), hostSource: hostSrc, inCoreDaemon: true, fetchImpl: opts.fetchImpl });
        const bundle = buildAnonymizedBugReport(diag, { userNote: body.userNote || '' });
        return sendJson(res, 200, bundle);
      }

      if (method === 'POST' && pathname === '/api/diagnostics/submit') {
        const body = await readJsonBody(req);
        const hostSrc = String(body.hostSource || body.host || 'webui').trim().toLowerCase();
        const diag = (body.diagnostics && typeof body.diagnostics === 'object')
          ? body.diagnostics
          : await runSelfDiagnostics({ db, dbPath, cfg: getCfg(), hostSource: hostSrc, inCoreDaemon: true, fetchImpl: opts.fetchImpl });
        const sub = await submitBugReportToWorker(diag, {
          cfg: getCfg(),
          userNote: body.userNote || '',
          workerUrl: body.workerUrl || undefined,
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, sub.ok ? 200 : (sub.notConfigured ? 200 : 502), sub);
      }

      if (method === 'GET' && pathname === '/api/diagnostics/reports') {
        const force = urlObj.searchParams.get('force') === '1';
        const st = await checkSubmittedBugReportsStatus({
          cfg: getCfg(),
          force,
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, 200, st);
      }

      if (method === 'POST' && pathname === '/api/diagnostics/reports/seen') {
        const body = await readJsonBody(req);
        const st = markBugReportSeen(String(body.reportId || ''));
        return sendJson(res, 200, st);
      }

      if (method === 'POST' && pathname === '/api/diagnostics/reports/reply') {
        const body = await readJsonBody(req);
        const rep = await sendBugReportFollowup({
          reportId: String(body.reportId || ''),
          message: String(body.message || ''),
        }, {
          cfg: getCfg(),
          fetchImpl: opts.fetchImpl,
        });
        return sendJson(res, rep.ok ? 200 : 400, rep);
      }

      sendJson(res, 404, { ok: false, error: `Not found: ${pathname}` });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: String(err?.message || err).slice(0, 240) });
    }
  });

  server.on('close', () => {
    clearInterval(sseKeepAlive);
    if (dbWatchTimer) { clearTimeout(dbWatchTimer); dbWatchTimer = null; }
    if (dbWatcher) { try { dbWatcher.close(); } catch {} dbWatcher = null; }
    for (const c of sseClients) { try { c.end(); } catch {} }
    sseClients.clear();
    if (ownDb) {
      try { db.close(); } catch {}
    }
  });

  return {
    server,
    db,
    dbPath,
    broadcastEvent,
    getSseClientCount: () => sseClients.size,
    getLastHttpActivityAt: () => lastHttpActivityAt,
  };
}

export async function startWebUiServer(opts = {}) {
  const host = resolveWebBindHost(opts.host);
  const port = Number(opts.port ?? DEFAULT_WEBUI_PORT);
  const { server, db, dbPath } = createWebUiServer(opts);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  let startedBroker = false;
  if (opts.disableCliBroker !== true) {
    try {
      const br = await startHotCliBroker();
      startedBroker = Boolean(br?.ok && !br?.alreadyRunning);
    } catch {}
  }
  if (startedBroker) {
    server.on('close', () => { try { stopHotCliBroker(); } catch {} });
  }
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;
  // Best-effort non-fatal bridge on legacy port 39229 so un-restarted <= v1.12.31 windows stay online
  // without breaking multi-user (#42) isolation (silently ignored if 39229 is occupied).
  let legacyCompatServer = null;
  if (
    host === '127.0.0.1'
    && Number(actualPort) >= 39300
    && Number(actualPort) !== 39229
    && Number(port) >= 39300
    && !opts.explicitPort
    && process.env.CROSSMEM_FIXED_DEFAULT_PORTS !== '1'
    && process.env.CROSSMEM_NO_LEGACY_BRIDGE !== '1'
  ) {
    try {
      const reqHandler = server.listeners('request')[0];
      if (typeof reqHandler === 'function') {
        const compat = http.createServer(reqHandler);
        compat.on('error', () => {
          if (legacyCompatServer === compat) legacyCompatServer = null;
        });
        compat.listen(39229, '127.0.0.1', () => {
          legacyCompatServer = compat;
        });
      }
    } catch {}
  }
  let closingPromise = null;
  const close = () => {
    if (closingPromise) return closingPromise;
    closingPromise = new Promise((resolve) => {
      if (startedBroker) {
        try { stopHotCliBroker(); } catch {}
      }
      if (legacyCompatServer) {
        const c = legacyCompatServer;
        legacyCompatServer = null;
        try { c.closeIdleConnections?.(); } catch {}
        try { c.closeAllConnections?.(); } catch {}
        try { c.close(); } catch {}
      }
      try { server.closeIdleConnections?.(); } catch {}
      try { server.closeAllConnections?.(); } catch {}
      const timer = setTimeout(() => resolve(), 1500);
      timer.unref?.();
      try {
        server.close(() => {
          clearTimeout(timer);
          resolve();
        });
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
    return closingPromise;
  };
  return { server, db, dbPath, host, port: actualPort, url, close };
}
