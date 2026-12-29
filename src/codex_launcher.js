import { execFile, execFileSync, spawn } from 'node:child_process';
import { BACKGROUND_PS_ARGS } from './windows_powershell.js';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { Script } from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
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
  CURATED_CLI_MODELS,
  DEFAULT_CLI_MODELS,
  detectInstalledClis,
  refreshInstalledClis,
  getHotCliPoolStatus,
  startHotCliBroker,
  stopHotCliBroker,
} from './cli_pool.js';
import { UI_FEATURES, analyzeCompact, compileCompact } from './compact_api.js';
import { listRecentSessions, resolveActiveSession } from './session_api.js';
import { chronicleProfilePatch, getRecordingProfiles, hasCompactProvider, manageGeminiKey, profileTarget, saveUiProfile } from './profile_api.js';
import { setupProfileApps, syncAllIdeHooksForProfile } from './profile_hooks.js';
import { findCodexRollout } from './context_breakdown.js';
import { codexMeterSession, subscribeCodexContext } from './codex_context.js';
import { createCdpContextStreams } from './codex_context_transport.js';
import {
  applyProfileToAllIdes,
  discoverSourceLocations,
  getPaths,
  isMacCodexAppBundle,
  loadConfig,
  loadProvidersSafe,
  normalizeIdeProfileKey,
  patchAllIdeProfiles,
  patchConfig,
  patchIdeProfile,
  resolveEffectiveConfig,
  saveConfig,
  saveProviders,
  setChronicleMemoryPolicy,
} from './config.js';
import { getDatabaseStats, openDatabase } from './db.js';
import {
  buildAnonymizedBugReport,
  checkSubmittedBugReportsStatus,
  codexBridgeIssue,
  getSubmittedBugReportsSummary,
  markBugReportSeen,
  runSelfDiagnostics,
  runSelfRepair,
  sendBugReportFollowup,
  submitBugReportToWorker,
} from './diagnostics.js';
import { readLiveCodexActiveRoute } from './hud.js';
import { importFromClaudeMem, importFromMarkdownDir } from './importer.js';
import { collectConfiguredKnowledgeDirs, discoverSuggestedKnowledgeDirs, indexKnowledgeDirs, mirrorChronicleToMarkdown } from './knowledge.js';
import { getMediaStats } from './media_indexer.js';
import { searchMedia } from './media.js';
import { indexForCommand, requestIndexRefresh } from './index_jobs.js';
import {
  linkProjectsManually,
  listCleanProjects,
  unlinkProjectsManually,
} from './projects.js';
import {
  deleteNamedConnection,
  getCustomProviderSettings,
  getGeminiUsageReport,
  getProviderStatus,
  maskApiKey,
  saveCustomProviderSettings,
  saveNamedConnection,
  testProviderConnection,
} from './providers.js';
import { readSessionTurns, searchMemory, searchMemoryEnhanced } from './search.js';
import {
  abortVectorInstall,
  getVectorStatus,
  normalizeEmbeddingProvider,
  normalizeVectorProfile,
  pruneUnusedVectorModels,
  startVectorInstallAndIndex,
  syncVectorIndex,
  uninstallVectorRuntime,
} from './vectors.js';
import { evaluateStarPromptEligibility, readUsageValueStats, recordUsageEvent } from './usage_value.js';
import { IDE_CAPABILITIES, IDE_IDS } from './ide_registry.js';
import {
  detectDesktopApps,
  getAllIdeHookStatuses,
  getIdeHookStatus,
  getLastHookInjectionState,
  installAntigravityFeaturesFromUi,
  inspectSessionHookSnapshot,
  isAnyCrystallizerLockActive,
  probeCodexHooksVerification,
} from './setup.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
  maybeAutoUpdateInBackground,
  readCodexSessionUsage,
  readSessionContextUsage,
} from './updater.js';
import { desktopBookmarkRequest, listBookmarks } from './bookmarks.js';
import { mergeOpenCodeQuotaContextUsage, readCodexLiveQuota, readCodexLiveQuotaAsync, scheduleCodexQuotaRpcRefresh, readOpenCodeLiveQuota } from './quota.js';
import { renderBrowserI18nScript } from './ui_i18n.js';
import { resolveActiveCoreDaemonPort, resolveUserPorts } from './user_ports.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_CODEX_CDP_PORT = resolveUserPorts().codexCdpPort;
const SCRUBBED_ELECTRON_ENV = ['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ASAR', 'NODE_OPTIONS'];
const CODEX_LAUNCH_LOCK_STALE_MS = 65_000;

function isProcessAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function resolveCodexLockPath(kind, port = DEFAULT_CODEX_CDP_PORT, opts = {}) {
  const locksDir = opts.locksDir || getPaths().locksDir;
  const safePort = Math.max(1, Math.min(65535, Number(port) || DEFAULT_CODEX_CDP_PORT));
  return path.join(locksDir, `codex-${kind}-${safePort}.lock`);
}

function readCodexPortLockRaw(lockPath) {
  try {
    if (!fs.existsSync(lockPath)) return null;
    const raw = fs.readFileSync(lockPath, 'utf8');
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch {
    return null;
  }
}

function acquireCodexPortLock(kind, port = DEFAULT_CODEX_CDP_PORT, opts = {}) {
  const lockPath = resolveCodexLockPath(kind, port, opts);
  const selfPid = Number(opts.selfPid) || process.pid;
  const staleMs = Number(opts.staleMs || 0);
  const allowSamePidReplace = opts.allowSamePidReplace === true;
  const checkAlive = typeof opts.isAlive === 'function' ? opts.isAlive : isProcessAlive;
  const token = crypto.randomBytes(6).toString('hex');
  const payload = JSON.stringify({
    pid: selfPid,
    token,
    port: Number(port) || DEFAULT_CODEX_CDP_PORT,
    kind,
    acquiredAt: Date.now(),
    ...(opts.meta && typeof opts.meta === 'object' ? opts.meta : {}),
  }) + '\n';

  try {
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  } catch {}

  const makeRelease = () => {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      try {
        const cur = readCodexPortLockRaw(lockPath);
        if (!cur || (Number(cur.pid) === selfPid && String(cur.token || '') === token)) {
          fs.unlinkSync(lockPath);
        }
      } catch {}
    };
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try { fs.writeFileSync(fd, payload, 'utf8'); } finally { fs.closeSync(fd); }
      return { acquired: true, lockPath, token, ownerPid: selfPid, release: makeRelease() };
    } catch (err) {
      if (err?.code !== 'EEXIST') {
        return { acquired: true, lockPath, token, ownerPid: selfPid, release: () => {} };
      }
      const existing = readCodexPortLockRaw(lockPath);
      const ownerPid = Number(existing?.pid || 0);
      const ageMs = Date.now() - Number(existing?.acquiredAt || 0);
      const expired = Boolean(staleMs > 0 && Number.isFinite(ageMs) && ageMs >= staleMs);
      const samePid = ownerPid === selfPid;
      const alive = ownerPid > 0 && checkAlive(ownerPid);
      if (alive && !expired && !(samePid && allowSamePidReplace)) {
        return { acquired: false, lockPath, ownerPid, owner: existing, release: () => {} };
      }
      try { fs.unlinkSync(lockPath); } catch {}
    }
  }
  const fallbackOwner = readCodexPortLockRaw(lockPath);
  return {
    acquired: false,
    lockPath,
    ownerPid: Number(fallbackOwner?.pid || 0),
    owner: fallbackOwner,
    release: () => {},
  };
}

/**
 * Serializes rapid shortcut double-clicks (`crossmem launch codex --port <port>`),
 * preventing a second click 1s later from killing a just-spawned Codex window.
 */
export function acquireCodexLaunchLock(port = DEFAULT_CODEX_CDP_PORT, opts = {}) {
  return acquireCodexPortLock('launch', port, {
    ...opts,
    staleMs: Number(opts.staleMs ?? CODEX_LAUNCH_LOCK_STALE_MS),
    allowSamePidReplace: false,
  });
}

/**
 * Returns the live owner metadata for the exclusive Codex CDP bridge lock on `port`, or `null`.
 */
export function readCodexBridgeOwner(port = DEFAULT_CODEX_CDP_PORT, opts = {}) {
  const lockPath = resolveCodexLockPath('cdp-bridge', port, opts);
  const existing = readCodexPortLockRaw(lockPath);
  const ownerPid = Number(existing?.pid || 0);
  const checkAlive = typeof opts.isAlive === 'function' ? opts.isAlive : isProcessAlive;
  if (!ownerPid || !checkAlive(ownerPid)) return null;
  return {
    pid: ownerPid,
    ownerKind: String(existing?.ownerKind || 'unknown'),
    port: Number(existing?.port || port),
    acquiredAt: Number(existing?.acquiredAt || 0),
  };
}

/**
 * Acquires the single-owner lock for a Codex CDP `Runtime.addBinding` bridge on `port`.
 * Guarantees at most ONE OS process attaches to a Codex window at any time.
 */
export function acquireCodexBridgeLock(port = DEFAULT_CODEX_CDP_PORT, ownerKind = 'standalone', opts = {}) {
  return acquireCodexPortLock('cdp-bridge', port, {
    ...opts,
    staleMs: 0,
    allowSamePidReplace: true,
    meta: { ownerKind: String(ownerKind || 'standalone') },
  });
}

function openUrlInOsBrowser(rawUrl) {
  const safeUrl = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(safeUrl)) return false;
  try {
    if (process.platform === 'win32') {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', safeUrl], { windowsHide: true }, () => {});
    } else if (process.platform === 'darwin') {
      execFile('open', [safeUrl], () => {});
    } else {
      execFile('xdg-open', [safeUrl], () => {});
    }
    return true;
  } catch {
    return false;
  }
}

function listMaskedGeminiKeysSafe() {
  const p = loadProvidersSafe();
  const list = Array.isArray(p.geminiKeys) ? p.geminiKeys : [];
  return list.map((k, idx) => ({
    id: k.id || `k_${idx + 1}`,
    label: k.label || `Key #${idx + 1}`,
    masked: maskApiKey(k.key),
    disabled: Boolean(k.disabled),
    rpdUsed: Number(k.rpdUsed || 0),
    usageDay: k.usageDay || '',
    addedAt: Number(k.addedAt || 0),
    lastUsedAt: Number(k.lastUsedAt || 0),
    lastError: k.lastError ? String(k.lastError).slice(0, 120) : '',
    source: String(k.source || 'manual'),
  }));
}

/**
 * Shared in-process CrossMem action dispatcher used by BOTH:
 *  - Variant A: Zero-Patch CDP Topbar (`Runtime.addBinding`)
 *  - Variant B: Codex++ Extension backend (`integrations/codexpp/backend/main.mjs`)
 *
 * Strictly enforces host IDE isolation (e.g. `codex` never leaks AntiGravity sessions)
 * and never exposes raw API keys to the renderer DOM.
 */
export function createCrossmemHostBridge(opts = {}) {
  const defaultHost = normalizeIdeProfileKey(opts.hostSource) || 'codex';
  const dbPath = opts.dbPath || getPaths().dbPath;
  const ownsDb = !opts.db;
  const db = opts.db || openDatabase(dbPath);
  let closed = false;
  const activeCrystallizerSessions = new Set();
  const isChronicleBusyFor = (session, hostIde) => {
    const uid = String(session?.sessionUid || '').trim();
    if (!uid || session?.isNewEmptyChat) return false;
    if (activeCrystallizerSessions.has(uid)) return true;
    return isAnyCrystallizerLockActive(getPaths().locksDir, {
      sessionUid: uid,
      source: session?.source || hostIde,
      requireSession: true,
    });
  };
  let meterConfig;
  const contextStreams = new Set();

  const getCfg = (hostIde = defaultHost) => resolveEffectiveConfig(opts.config || loadConfig(), hostIde);

  // Read a committed snapshot without waiting behind the index writer.
  // If a new session was missing, invalidate only its originating window.
  const resolveActive = async (sessionUid = '', host = defaultHost, options = {}) => {
    const { snapshot, notify, ...route } = options;
    const cfg = getCfg(host);
    let missing = '';
    const read = () => resolveActiveSession(db, {
      ...route, sessionUid, hostSource: host,
      quickIndex: source => { missing = source; },
      readCodexRoute: () => readLiveCodexActiveRoute(cfg),
      hasCodexRollout: id => Boolean(findCodexRollout(discoverSourceLocations(cfg).codex.home, id)?.rollout_path),
    });
    const active = read();
    if (!snapshot && !missing) return active;
    const refresh = requestIndexRefresh(db, cfg, missing);
    if (!refresh) return active;
    if (snapshot) {
      void refresh.then(() => {
        if (closed || !notify) return;
        const current = read();
        if (active.sessionUid !== current.sessionUid || active.projectKey !== current.projectKey
            || active.isNewEmptyChat !== current.isNewEmptyChat || (!active.turnCount && current.turnCount)) {
          notify(active.sessionUid);
        }
      }).catch(() => {}); // Failed scans are counted by the index queue.
      return active;
    }
    // Operations such as merging or assigning a missing session need its real row.
    try { await refresh; } catch { return active; }
    return closed ? active : read();
  };

  async function handle(method, params = {}, notify) {
    const p = (params && typeof params === 'object') ? params : {};
    const host = normalizeIdeProfileKey(p.hostSource) || defaultHost;
    if (method === 'getBookmarks' || method === 'saveBookmark' || method === 'deleteBookmark') {
      return desktopBookmarkRequest(db, host, method, p);
    }
    if (method === 'getContextUsage') {
      // No indexing, project discovery, provider probes or fallback to recent chats.
      const sessionUid = String(p.sessionUid || '').trim();
      if (host !== 'codex' || !codexMeterSession(sessionUid)) {
        return { ok: false, error: 'codex-session-required' };
      }
      meterConfig ??= { customPaths: getCfg(host).customPaths };
      const { contextUsage } = readCodexSessionUsage(db, meterConfig, sessionUid);
      return { ok: true, sessionUid, contextUsage };
    }
    const cfg = getCfg(host);

    switch (method) {
      case 'getOverview': {
        if (host === 'codex') meterConfig = { customPaths: cfg.customPaths };
        const ui = (cfg?.ui && typeof cfg.ui === 'object') ? { ...cfg.ui } : { lang: '', firstSeenAt: 0, starPromptDone: false, lastSeenWhatsNewVersion: '' };
        if (!Number(ui.firstSeenAt)) {
          ui.firstSeenAt = Date.now();
          try { patchConfig({ ui: { firstSeenAt: ui.firstSeenAt } }); } catch {}
        }
        if (!opts.disableAutoUpdate) maybeAutoUpdateInBackground(cfg);
        const activeSession = await resolveActive(p.sessionUid || '', host, { snapshot: true, notify, isNewEmptyChat: Boolean(p.isNewEmptyChat) });
        let contextUsage = readSessionContextUsage(db, cfg, activeSession);
        let hostQuota = null;
        if (host === 'codex') {
          hostQuota = readCodexLiveQuota(cfg, { sessionUid: activeSession?.sessionUid });
          scheduleCodexQuotaRpcRefresh(cfg, {
            sessionUid: activeSession?.sessionUid,
            onUpdate: (fresh) => {
              if (closed || !notify) return;
              const changed = !hostQuota?.available
                || fresh.planType !== hostQuota.planType
                || fresh.primary?.usedPercent !== hostQuota.primary?.usedPercent
                || fresh.primary?.resetsAtMs !== hostQuota.primary?.resetsAtMs
                || fresh.secondary?.usedPercent !== hostQuota.secondary?.usedPercent
                || fresh.secondary?.resetsAtMs !== hostQuota.secondary?.resetsAtMs;
              if (changed) notify(activeSession?.sessionUid || '');
            },
          });
        } else if (host === 'opencode') {
          const ocSid = activeSession?.isNewEmptyChat ? '' : String(activeSession?.sessionUid || '').replace(/^opencode:/, '').trim();
          hostQuota = await readOpenCodeLiveQuota(cfg, { sessionId: ocSid });
          if (ocSid && hostQuota?.contextStats && hostQuota.contextStats.contextWindow > 0) {
            contextUsage = mergeOpenCodeQuotaContextUsage(contextUsage, hostQuota);
          }
        }
        const activeBookmarks = activeSession?.sessionUid
          ? listBookmarks(db, { sessionUid: activeSession.sessionUid })
          : { ok: true, count: 0, items: [] };
        const recentSessions = listRecentSessions(db, host);
        const cliTools = p.refreshCli ? await refreshInstalledClis({ force: true }) : detectInstalledClis({ fetchModels: false });
        const provider = getProviderStatus(cfg);
        const customProvider = getCustomProviderSettings(cfg);
        const dbStats = getDatabaseStats(db, dbPath);
        const desktopApps = detectDesktopApps(cfg);
        const hasAi = hasCompactProvider(cfg, provider, customProvider);
        const rawCfg = opts.config || loadConfig();
        const usageValue = evaluateStarPromptEligibility({
          stats: readUsageValueStats(db),
          uiPrefs: ui,
          cfg: rawCfg,
          db,
          hasAiProvider: hasAi,
          submittedReports: getSubmittedBugReportsSummary(),
          vectorEnabled: Boolean(cfg?.search?.vectorEnabled),
          wizardCompleted: Boolean(ui?.wizardCompleted || rawCfg?.profiles?.[host]?.ui?.wizardCompleted),
          dbStats: dbStats?.totals || dbStats,
          hostSource: host,
        });
        if (usageValue.alreadyDone) ui.starPromptDone = true;
        return {
          ok: true,
          features: UI_FEATURES,
          version: getCurrentCrossmemVersion(),
          hostSource: host,
          envGeminiKeyAvailable: Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()),
          usageValue,
          contextUsage,
          quota: hostQuota,
          bookmarksCount: Number(activeBookmarks?.count || 0),
          updateState: getCachedUpdateState(cfg),
          database: dbStats,
          media: getMediaStats(db),
          config: { ...cfg, ui },
          uiPrefs: ui,
          searchPrefs: cfg.search || {},
          modules: cfg.modules || {},
          vectorStatus: getVectorStatus({
            embeddingProvider: cfg?.search?.embeddingProvider,
            modelProfile: cfg?.search?.vectorModel,
            ollamaEmbedModel: cfg?.search?.ollamaEmbedModel,
            geminiEmbedModel: cfg?.search?.geminiEmbedModel,
          }),
          provider,
          usage: getGeminiUsageReport(cfg),
          cliTools,
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
          hookStatus: getIdeHookStatus(host, { cfg }),
          allHookStatuses: getAllIdeHookStatuses({ cfg }),
          recordingProfiles: getRecordingProfiles(opts.config),
          ideCapabilities: IDE_CAPABILITIES,
          lastHookInjection: activeSession?.sessionUid ? getLastHookInjectionState(getPaths().locksDir, activeSession.sessionUid, activeSession.projectKey) : null,
          chronicleBusy: isChronicleBusyFor(activeSession, host),
          activeSession,
          hasAiProvider: hasAi,
          submittedReports: getSubmittedBugReportsSummary(),
          customProvider,
          keys: listMaskedGeminiKeysSafe(),
          desktopApps,
          projects: listCleanProjects(db, { includeUnassigned: false, activeProjectKey: activeSession?.projectKey || '', limit: 80 }),
          recentSessions,
        };
      }

      case 'getChronicle': {
        const rawUid = String(p.sessionUid || '').trim();
        const crossBlocked = Boolean(rawUid.includes(':') && !rawUid.startsWith(`${host}:`));
        const active = await resolveActive(rawUid, host, { snapshot: true, isNewEmptyChat: Boolean(p.isNewEmptyChat) });
        const sessUid = String(active?.sessionUid || '').trim();
        const activePk = String(active?.projectKey || '').trim();
        const reqPk = (!crossBlocked && p.projectKey) ? String(p.projectKey).trim() : '';
        // Never allow an accidental fallback 'global-unassigned' to downgrade a session that belongs to a real project!
        const pk = (reqPk && !(reqPk === 'global-unassigned' && activePk && activePk !== 'global-unassigned' && p.explicitProjectFilter !== true))
          ? reqPk
          : (activePk || 'global-unassigned');
        const data = listChronicleCardsByPlanes(db, {
          ...chronicleViewOptions(p),
          projectKey: pk,
          sessionUid: sessUid,
          hostSource: host,
          cfg,
        });
        return {
          ...data,
          hostSource: host,
          activeSession: active,
          lastHookInjection: sessUid ? getLastHookInjectionState(getPaths().locksDir, sessUid, pk) : null,
          chronicleBusy: isChronicleBusyFor(active, host),
          hookStatus: getIdeHookStatus(host, { cfg }),
        };
      }

      case 'getContextPreview': {
        const rawUid = String(p.sessionUid || '').trim();
        const active = await resolveActive(rawUid, host, { isNewEmptyChat: Boolean(p.isNewEmptyChat) });
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String(p.projectKey || active?.projectKey || 'global-unassigned').trim();
        const current = buildChronicleShowcase(db, cfg, {
          workspace: pk,
          sessionUid: sessUid,
          hostSource: host,
          transportHost: host,
          preset: cfg.showcasePreset || 'compact',
        });
        return {
          ok: true,
          projectKey: pk,
          sessionUid: sessUid,
          currentRendered: current?.ok ? current.rendered : '',
          currentTokens: Number(current?.approxTokens || 0),
          lastInjected: !active?.isNewEmptyChat && rawUid === sessUid && active?.projectKey === pk
            ? await inspectSessionHookSnapshot(getPaths().locksDir, sessUid, pk, host, db, cfg) : null,
        };
      }

      case 'previewBranchMerge': {
        const active = await resolveActive(p.sessionUid || '', host);
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String(p.projectKey || active?.projectKey || '').trim();
        return previewBranchMerge(db, cfg, { projectKey: pk, sessionUid: sessUid });
      }

      case 'mergeBranch': {
        const active = await resolveActive(p.sessionUid || '', host);
        return mergeBranchToProject(db, cfg, {
          projectKey: p.projectKey || active?.projectKey || '',
          sessionUid: active?.sessionUid || '',
          topicIds: p.topicIds,
          resolutions: p.resolutions || {},
          switchToProjectScope: p.switchToProjectScope !== false,
        });
      }

      case 'assignProject': {
        const active = await resolveActive(p.sessionUid || '', host);
        return reassignSessionProject(db, cfg, {
          sessionUid: active?.sessionUid || '',
          targetProjectKey: p.targetProjectKey || '',
          moveSessionCards: p.moveSessionCards !== false,
          createManual: Boolean(p.createManual),
        });
      }

      case 'linkProject': {
        if (p.action === 'unlink') return unlinkProjectsManually(db, p.projectKeyA || '', p.projectKeyB || '', cfg);
        return linkProjectsManually(db, p.projectKeyA || '', p.projectKeyB || '', cfg);
      }

      case 'migrateProject': {
        const active = await resolveActive(p.sessionUid || '', host);
        const reassigned = reassignSessionProject(db, cfg, {
          sessionUid: active?.sessionUid || '',
          targetProjectKey: p.targetProjectKey || '',
          moveSessionCards: p.moveSessionCards !== false,
          createManual: Boolean(p.createManual),
        });
        if (!reassigned?.ok) return reassigned;
        const brief = compileProjectMigrationBrief(db, cfg, {
          sessionUid: active?.sessionUid || '',
          projectKey: reassigned.projectKey,
          targetProjectLabel: reassigned.projectLabel,
        });
        return { ...reassigned, briefPrompt: brief?.briefPrompt || '' };
      }

      case 'savePolicy': {
        const pk = String(p.projectKey || '').trim();
        if (!pk || pk === 'all') return { ok: false, error: 'projectKey is required' };
        const extList = Array.isArray(p.externalSources) ? p.externalSources : undefined;
        const incExt = typeof p.includeExternal === 'boolean'
          ? p.includeExternal
          : (extList ? extList.length > 0 : undefined);
        return setChronicleMemoryPolicy({
          projectKey: pk,
          ...(p.sessionUid ? { sessionUid: p.sessionUid } : {}),
          ...(p.scope ? { scope: p.scope } : {}),
          hostSource: p.hostSource || host,
          ...(typeof incExt === 'boolean' ? { includeExternal: incExt } : {}),
          ...(extList ? { externalSources: extList } : {}),
        }, { cfg });
      }

      case 'saveCard': {
        const saved = saveChronicleCard(db, cfg, { ...(p.card || p), actor: 'user:' + host });
        if (saved?.ok) recordUsageEvent(db, 'card');
        return saved;
      }

      case 'historySync': {
        return historySyncAction(db, cfg, p, host, notify);
      }

      case 'consolidateMemory': {
        return consolidateMemoryAction(db, cfg, p, notify);
      }

      case 'getTurnJobs':
      case 'retryTurnJob':
        return handleTurnJobs(db, getCfg(defaultHost), defaultHost, p, method === 'retryTurnJob');
      case 'extractChronicle': {
        const active = await resolveActive(p.sessionUid || '', host);
        if (!active?.sessionUid) return { ok: false, error: 'No active chat to analyze.' };
        activeCrystallizerSessions.add(active.sessionUid);
        try {
          const source = active.source || host;
          await requestIndexRefresh(db, cfg, source);
          return await processCompletedTurns(db, cfg, {
            sessionUid: active.sessionUid, source,
            projectKey: p.projectKey || active.projectKey || 'global-unassigned',
          });
        } finally {
          activeCrystallizerSessions.delete(active.sessionUid);
        }
      }

      case 'search': {
        const q = String(p.query || '').trim();
        if (!q) return { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 };
        const active = await resolveActive(p.sessionUid || '', host, { isNewEmptyChat: Boolean(p.isNewEmptyChat), allowRecent: false });
        const searchScopeMode = String(p.searchArea || p.scope || 'all').toLowerCase();
        const isCurrentChat = searchScopeMode === 'chat' || searchScopeMode === 'current';
        const isCurrentProject = searchScopeMode === 'project';
        if (isCurrentChat && !active?.sessionUid) return { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 };
        const multiSources = Array.isArray(p.sources) && p.sources.length
          ? p.sources.filter((s) => IDE_IDS.includes(s) || s === 'knowledge')
          : (p.source && p.source !== 'all' ? [p.source] : undefined);
        const roleArg = ['user', 'assistant', 'checkpoint', 'error'].includes(String(p.role || '').toLowerCase())
          ? String(p.role).toLowerCase()
          : (p.role === 'agent' ? 'assistant' : 'all');
        const sr = await searchMemoryEnhanced(db, cfg, {
          query: q,
          sources: isCurrentChat ? [active?.source || host] : (multiSources && multiSources.length ? multiSources : undefined),
          scope: isCurrentProject ? 'project' : 'all',
          workspace: isCurrentProject ? (p.workspace || p.projectKey || active?.projectKey || '') : undefined,
          sessionUid: isCurrentChat ? active.sessionUid : undefined,
          role: roleArg,
          includeSubagents: Boolean(p.includeSubagents),
          limit: p.limit || 18,
          activeSessionUid: active?.sessionUid || '',
          includeChronicle: !isCurrentChat && p.includeChronicle !== false,
          includeMedia: !isCurrentChat && p.includeMedia !== false,
        });
        if (sr?.ok) recordUsageEvent(db, 'search', { elapsedMs: sr.elapsedMs });
        return sr;
      }

      case 'getMedia': {
        const sr = searchMedia(db, { query: p.query || '', kind: p.kind, limit: p.limit || 30 });
        if (sr && sr.ok === false) return sr;
        return { ok: true, count: Number(sr?.count || 0), items: Array.isArray(sr?.items) ? sr.items : [] };
      }

      case 'compactAnalyze': {
        if (process.env.CROSSMEM_NO_AUTO_SYNC !== '1') {
          notify?.({ stage: 'index', done: 0, total: 0, elapsedMs: 0, cached: false });
          try { await indexForCommand(db, cfg, { sources: [host], skipGit: true }); } catch {}
        }
        const active = await resolveActive(p.sessionUid, host, { isNewEmptyChat: p.isNewEmptyChat });
        return analyzeCompact(db, cfg, {
          ...p, hostSource: host, sessionUid: active.sessionUid, isNewEmptyChat: active.isNewEmptyChat,
        }, { fetchImpl: opts.fetchImpl, onProgress: notify });
      }

      case 'compactCompile': {
        const resComp = compileCompact(p);
        if (resComp?.ok) recordUsageEvent(db, 'compaction');
        return resComp;
      }

      case 'saveConfig': {
        const targetIde = profileTarget(p.targetIde, host);
        if (!targetIde) return { ok: false, error: 'Unknown target IDE' };
        const prevEffCh = (targetIde === 'all' ? loadConfig() : getCfg(targetIde)).chronicle;
        const chPatch = chronicleProfilePatch(p, prevEffCh);
        const searchPatch = {};
        if (typeof p.smartSearch === 'boolean') searchPatch.smartSearch = p.smartSearch;
        if (typeof p.graphEnabled === 'boolean') searchPatch.graphEnabled = p.graphEnabled;
        if (typeof p.vectorEnabled === 'boolean') searchPatch.vectorEnabled = p.vectorEnabled;
        if (typeof p.vectorModel === 'string' && p.vectorModel.trim()) searchPatch.vectorModel = normalizeVectorProfile(p.vectorModel);
        if (typeof p.embeddingProvider === 'string' && p.embeddingProvider.trim()) searchPatch.embeddingProvider = normalizeEmbeddingProvider(p.embeddingProvider);
        if (typeof p.ollamaEmbedModel === 'string' && p.ollamaEmbedModel.trim()) searchPatch.ollamaEmbedModel = p.ollamaEmbedModel.trim().slice(0, 80);
        if (typeof p.geminiEmbedModel === 'string' && p.geminiEmbedModel.trim()) searchPatch.geminiEmbedModel = p.geminiEmbedModel.trim().slice(0, 80);
        if (typeof p.rerankEnabled === 'boolean') searchPatch.rerankEnabled = p.rerankEnabled;
        if (typeof p.rerankEngine === 'string' && ['decision', 'ollama', 'llm'].includes(p.rerankEngine.trim().toLowerCase())) {
          searchPatch.rerankEngine = p.rerankEngine.trim().toLowerCase();
        }
        const modPatch = {};
        if (p.modules && typeof p.modules === 'object') {
          for (const mk of ['smartSearch', 'projectMemoryEnabled', 'smartCompactEnabled', 'quotaEnabled']) {
            if (typeof p.modules[mk] === 'boolean') modPatch[mk] = p.modules[mk];
          }
        }
        const scopedPatch = {
          ...(Array.isArray(p.enabledSources) ? { enabledSources: p.enabledSources } : {}),
          ...(typeof p.strictWorkspace === 'boolean' ? { strictWorkspace: p.strictWorkspace } : {}),
          ...(Object.keys(searchPatch).length ? { search: searchPatch } : {}),
          ...(Object.keys(modPatch).length ? { modules: modPatch } : {}),
          ...(Object.keys(chPatch).length ? { chronicle: chPatch } : {}),
        };
        const saved = targetIde === 'all'
          ? patchAllIdeProfiles(scopedPatch)
          : patchIdeProfile(targetIde, scopedPatch);
        const hookFailure = syncAllIdeHooksForProfile(saved, targetIde, chPatch);
        if (hookFailure) return hookFailure;
        if (p.openaiBaseUrl !== undefined || p.openaiApiKey !== undefined || p.anthropicApiKey !== undefined || p.ollamaUrl !== undefined) {
          saveCustomProviderSettings({ ...p, hostIde: targetIde === 'all' ? '' : targetIde });
        }
        return { ok: true, config: saved, provider: getProviderStatus(saved), activeProfile: targetIde };
      }

      case 'applyProfileToAll': {
        const sections = Array.isArray(p.sections) ? p.sections : (p.section ? [p.section] : ['chronicle', 'ui', 'modules']);
        const res = applyProfileToAllIdes(host, sections);
        if (res?.ok && res.appliedSections?.includes('chronicle')) {
          const failure = syncAllIdeHooksForProfile(res.config, 'all', res.config.chronicle);
          if (failure) Object.assign(res, failure);
        }
        return res;
      }

      case 'saveConnection': {
        const modelVal = String(p.liveModel || p.model || '').trim();
        const bgModelVal = String(p.backgroundModel || modelVal).trim();
        const resConn = saveNamedConnection({
          id: p.id || '',
          protocol: p.protocol,
          label: p.label,
          baseUrl: p.baseUrl,
          apiKey: p.apiKey,
          liveModel: modelVal,
          backgroundModel: bgModelVal,
          targetIde: p.targetIde,
          hostSource: p.hostSource || host,
          activate: p.activate !== false,
        });
        return resConn;
      }

      case 'deleteConnection': {
        return deleteNamedConnection(p.id, {
          targetIde: p.targetIde,
          hostSource: p.hostSource || host,
        });
      }

      case 'refreshCliStatus': {
        return {
          ok: true,
          cliTools: await refreshInstalledClis({ force: true }),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
        };
      }

      case 'testProvider': {
        const target = profileTarget(p.targetIde, host);
        if (p.targetIde && !target) return { ok: false, error: 'Unknown target IDE' };
        return testProviderConnection(getCfg(target), p);
      }

      case 'manageKey': {
        return manageGeminiKey(p, { host });
      }

      case 'setupIde': {
        const targets = Array.isArray(p.targets) && p.targets.length
          ? p.targets.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
          : [String(p.setupTarget || p.target || 'codex').trim().toLowerCase()];
        const binScript = path.join(REPO_ROOT, 'bin', 'crossmem.js');
        const res = setupProfileApps({
          targets,
          binScript,
        });
        let codexShortcut = null;
        if (!targets.length || targets.includes('codex')) {
          codexShortcut = maybeCreateCodexShortcutIfDetected({ binScript });
        }
        return { ok: res.ok, ...(res.error && { error: res.error }), result: res, ...(codexShortcut ? { codexShortcut } : {}), desktopApps: detectDesktopApps(getCfg()) };
      }

      case 'reindex': {
        const rep = await indexForCommand(db, cfg, { force: false });
        return { ok: true, elapsedMs: rep.elapsedMs, totals: rep.totals };
      }

      case 'saveUiPrefs': return saveUiProfile(p, host);

      case 'getVectorStatus': {
        return getVectorStatus({
          embeddingProvider: p.embeddingProvider || cfg?.search?.embeddingProvider,
          modelProfile: p.modelProfile || cfg?.search?.vectorModel,
          ollamaEmbedModel: p.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel,
          geminiEmbedModel: p.geminiEmbedModel || cfg?.search?.geminiEmbedModel,
        });
      }

      case 'vectorInstall': {
        const provider = normalizeEmbeddingProvider(p.embeddingProvider || cfg?.search?.embeddingProvider);
        const profile = normalizeVectorProfile(p.modelProfile || cfg?.search?.vectorModel);
        const ollamaEmbedModel = String(p.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3').trim();
        const geminiEmbedModel = String(p.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001').trim();
        patchIdeProfile(host, { search: { vectorEnabled: true, embeddingProvider: provider, vectorModel: profile, ollamaEmbedModel, geminiEmbedModel } });
        patchConfig({ ui: { vectorUserToggled: true, vectorAutoBootstrapOff: false } });
        void startVectorInstallAndIndex(db, { embeddingProvider: provider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }).catch(() => {});
        return { ok: true, started: true, status: getVectorStatus({ embeddingProvider: provider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }) };
      }

      case 'vectorSync': {
        const provider = normalizeEmbeddingProvider(p.embeddingProvider || cfg?.search?.embeddingProvider);
        const profile = normalizeVectorProfile(p.modelProfile || cfg?.search?.vectorModel);
        const ollamaEmbedModel = String(p.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3').trim();
        const geminiEmbedModel = String(p.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001').trim();
        void syncVectorIndex(db, { embeddingProvider: provider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }).catch(() => {});
        return { ok: true, started: true, status: getVectorStatus({ embeddingProvider: provider, modelProfile: profile, ollamaEmbedModel, geminiEmbedModel }) };
      }

      case 'vectorPrune': {
        const vecOpts = {
          embeddingProvider: normalizeEmbeddingProvider(p.embeddingProvider || cfg?.search?.embeddingProvider),
          modelProfile: normalizeVectorProfile(p.modelProfile || cfg?.search?.vectorModel),
          ollamaEmbedModel: String(p.ollamaEmbedModel || cfg?.search?.ollamaEmbedModel || 'bge-m3').trim(),
          geminiEmbedModel: String(p.geminiEmbedModel || cfg?.search?.geminiEmbedModel || 'gemini-embedding-001').trim(),
        };
        const r = await pruneUnusedVectorModels(vecOpts);
        return { ...r, status: getVectorStatus(vecOpts) };
      }

      case 'installAgyFeatures': {
        const binScript = path.join(REPO_ROOT, 'bin', 'crossmem.js');
        const r = await installAntigravityFeaturesFromUi({ dryRun: Boolean(p.dryRun), binScript, fetchImpl: opts.fetchImpl });
        return { ...r, desktopApps: detectDesktopApps(getCfg()) };
      }

      case 'vectorAbort': {
        const r = abortVectorInstall();
        patchAllIdeProfiles({ search: { vectorEnabled: false }, ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true } });
        return r;
      }

      case 'vectorUninstall': {
        const rawCfg = loadConfig();
        const shared = Object.entries(rawCfg?.profiles || {}).some(([ide, prof]) => {
          const norm = normalizeIdeProfileKey(ide);
          return norm && norm !== host && prof?.search?.vectorEnabled === true;
        });
        const r = shared ? { ok: true, retainedForOtherIde: true } : await uninstallVectorRuntime();
        if (shared) {
          patchIdeProfile(host, { search: { vectorEnabled: false } });
          patchConfig({ ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true } });
        } else {
          patchAllIdeProfiles({ search: { vectorEnabled: false }, ui: { vectorUserToggled: true, vectorAutoBootstrapOff: true } });
        }
        return { ...r, status: getVectorStatus({ embeddingProvider: cfg?.search?.embeddingProvider, modelProfile: cfg?.search?.vectorModel, ollamaEmbedModel: cfg?.search?.ollamaEmbedModel, geminiEmbedModel: cfg?.search?.geminiEmbedModel }) };
      }

      case 'exportChatMarkdown': {
        try { await indexForCommand(db, cfg, { sources: [host], skipGit: true }); } catch {}
        const active = await resolveActive(p.sessionUid || '', host);
        const sessUid = String(active?.sessionUid || '').trim();
        if (!sessUid) return { ok: false, error: 'No active chat to export.' };
        const data = readSessionTurns(db, cfg, { sessionUid: sessUid, turnFrom: 0, turnTo: 500, maxChars: 240000 });
        if (!data?.ok) return data;
        const title = data.session?.title || sessUid;
        const lines = [
          `# ${title}`,
          '',
          `- **IDE:** ${data.session?.source || host}`,
          data.session?.projectLabel ? `- **Project:** ${data.session.projectLabel}` : '',
          `- **Turns:** ${data.session?.totalTurns || data.turns.length}`,
          `- **Exported:** ${new Date().toISOString()}`,
          '',
          '---',
          '',
        ].filter((x) => x !== '');
        for (const tr of data.turns) {
          const who = tr.role === 'user' ? 'User' : 'Assistant';
          lines.push(`## ${who} (#${tr.turnIndex + 1})`, '', tr.text || '', '');
        }
        const safeName = String(title).replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'chat';
        return { ok: true, filename: `${safeName}.md`, markdown: lines.join('\n'), turns: data.turns.length };
      }

      case 'getChatReceiptData': {
        try { await indexForCommand(db, cfg, { sources: [host], skipGit: true }); } catch {}
        const active = await resolveActive(p.sessionUid || '', host);
        const sessUid = String(active?.sessionUid || '').trim();
        let usage = readSessionContextUsage(db, cfg, active);
        if ((active?.source || host) === 'opencode' && !active?.isNewEmptyChat) {
          const ocSid = sessUid.replace(/^opencode:/, '').trim();
          if (ocSid) {
            try {
              const hostQuota = await readOpenCodeLiveQuota(cfg, { sessionId: ocSid });
              usage = mergeOpenCodeQuotaContextUsage(usage, hostQuota);
            } catch {}
          }
        }
        const rows = sessUid
          ? db.prepare('SELECT role, LENGTH(text) AS len FROM messages WHERE session_uid = ?').all(sessUid)
          : [];
        let userMsgs = 0;
        let aiMsgs = 0;
        let totalChars = 0;
        for (const r of rows) {
          if (r.role === 'user') userMsgs++;
          else aiMsgs++;
          totalChars += Number(r.len || 0);
        }
        const usagePct = Number(usage?.pct ?? usage?.percent ?? 0);
        return {
          ok: true,
          title: active?.title || 'Active chat',
          source: active?.source || host,
          project: active?.projectLabel || active?.projectKey || 'Workspace',
          turns: rows.length || Number(active?.turnCount || 0),
          userMsgs,
          aiMsgs,
          totalChars,
          contextPct: usagePct,
          tokensUsed: Number(usage?.tokensUsed || 0),
          modelWindow: Number(usage?.modelWindow || usage?.contextLimit || 0),
          version: getCurrentCrossmemVersion(),
          generatedAt: new Date().toISOString(),
        };
      }

      case 'checkUpdate': {
        return checkCrossmemUpdate(cfg, { channel: p.channel });
      }

      case 'getQuota': {
        const src = String(p.source || host || 'codex').toLowerCase();
        if (src === 'codex') return readCodexLiveQuotaAsync(cfg, { force: Boolean(p.force), sessionUid: p.sessionUid });
        if (src === 'opencode') {
          const active = await resolveActive(p.sessionUid || '', 'opencode');
          const ocSid = String(active?.sessionUid || '').replace(/^opencode:/, '');
          return readOpenCodeLiveQuota(cfg, { force: Boolean(p.force), sessionId: ocSid });
        }
        return { ok: true, available: false, source: src, windows: [] };
      }

      case 'applyUpdate': {
        const r = await applyCrossmemUpdate(cfg, { channel: p.channel });
        if (r?.applied && typeof opts.onUpdated === 'function') {
          try { opts.onUpdated(r); } catch {}
        }
        return { ...r, updateState: getCachedUpdateState(getCfg()) };
      }

      case 'openExternal': {
        const rawUrl = String(p.url || '').trim();
        if (!/^https?:\/\//i.test(rawUrl)) return { ok: false, error: 'Only http(s) URLs are allowed.' };
        openUrlInOsBrowser(rawUrl);
        return { ok: true, url: rawUrl };
      }

      case 'openWrapped': {
        const webPort = Number(opts.webPort || resolveActiveCoreDaemonPort());
        const pingUrl = `http://127.0.0.1:${webPort}/api/wrapped/ping`;
        let alive = false;
        try {
          const r = await fetch(pingUrl, { signal: AbortSignal.timeout(800) });
          alive = r.ok;
        } catch {}
        if (!alive) {
          try {
            const binPath = path.resolve(__dirname, '..', 'bin', 'crossmem.js');
            if (fs.existsSync(binPath)) {
              const child = spawn(process.execPath, [binPath, 'daemon', 'start', '--port', String(webPort)], {
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
              });
              child.unref();
              for (let i = 0; i < 12; i++) {
                await new Promise((r) => setTimeout(r, 220));
                try {
                  const r = await fetch(pingUrl, { signal: AbortSignal.timeout(500) });
                  if (r.ok) { alive = true; break; }
                } catch {}
              }
            }
          } catch {}
        }
        const qs = new URLSearchParams(String(p.query || '').trim());
        if (!qs.has('lang')) qs.set('lang', String(p.lang || 'en'));
        if (!qs.has('year')) qs.set('year', String(p.year || new Date().getFullYear()));
        if (!qs.has('sources')) qs.set('sources', String(p.sources || host || 'all'));
        const targetUrl = `http://127.0.0.1:${webPort}/wrapped?${qs}`;
        openUrlInOsBrowser(targetUrl);
        return { ok: true, url: targetUrl, daemonAlive: alive };
      }

      case 'getKbStatus': {
        const curCfg = getCfg();
        const kb = (curCfg.knowledge && typeof curCfg.knowledge === 'object') ? curCfg.knowledge : {};
        const configured = collectConfiguredKnowledgeDirs(curCfg);
        const docRow = db.prepare("SELECT COUNT(*) AS docs, COALESCE(SUM(turn_count), 0) AS chunks FROM sessions WHERE source = 'knowledge'").get();
        return {
          ok: true,
          enabled: kb.enabled !== false,
          dirs: configured.map((e) => ({ dir: e.dir, projectKey: e.projectKey, exists: fs.existsSync(e.dir) })),
          suggestedDirs: discoverSuggestedKnowledgeDirs(db, curCfg),
          mirrorEnabled: Boolean(kb.mirrorEnabled),
          mirrorDir: String(kb.mirrorDir || ''),
          projectMirrors: kb.projectMirrors || {},
          indexedDocs: Number(docRow?.docs || 0),
          indexedChunks: Number(docRow?.chunks || 0),
        };
      }

      case 'kbManageDir': {
        const action = String(p.action || 'add').toLowerCase();
        const rawDir = String(p.dir || '').trim();
        const projectKey = String(p.projectKey || '').trim();
        const curCfg = getCfg();
        const kb = (curCfg.knowledge && typeof curCfg.knowledge === 'object')
          ? structuredClone(curCfg.knowledge)
          : { enabled: true, dirs: [], projectDirs: {}, mirrorEnabled: false, mirrorDir: '', projectMirrors: {} };
        if (action === 'index') {
          const stats = indexKnowledgeDirs(db, curCfg, { force: Boolean(p.force), skipGit: true });
          return { ok: true, action: 'index', stats };
        }
        if (action === 'add-many') {
          const items = Array.isArray(p.dirs) ? p.dirs : [];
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
          return { ok: true, action: 'add-many', addedCount: added.length, stats, knowledge: saved.knowledge };
        }
        if (!rawDir) return { ok: false, error: 'dir is required.' };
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
          return { ok: true, action: 'remove', dir: abs, knowledge: saved.knowledge };
        }
        if (!fs.existsSync(abs)) return { ok: false, error: `Directory not found: ${abs}` };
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
        return { ok: true, action: 'add', dir: abs, projectKey, stats, knowledge: saved.knowledge };
      }

      case 'kbMirror': {
        const curCfg = getCfg();
        const projectKey = String(p.projectKey || '').trim();
        const targetDir = String(p.targetDir || curCfg?.knowledge?.mirrorDir || '.crossmem-kb').trim();
        if (typeof p.autoMirror === 'boolean') {
          const kb = (curCfg.knowledge && typeof curCfg.knowledge === 'object') ? structuredClone(curCfg.knowledge) : {};
          kb.mirrorEnabled = p.autoMirror;
          if (targetDir) kb.mirrorDir = path.resolve(targetDir);
          patchConfig({ knowledge: kb });
        }
        return mirrorChronicleToMarkdown(db, getCfg(), {
          projectKey,
          targetDir,
          includeArchived: p.includeArchived !== false,
          dryRun: Boolean(p.dryRun),
        });
      }

      case 'importMemory': {
        const from = String(p.from || '').trim().toLowerCase();
        if (from === 'claude-mem') {
          return importFromClaudeMem(db, getCfg(), {
            path: p.path || '',
            projectKey: p.projectKey || '',
            asCards: p.asCards !== false,
            dryRun: Boolean(p.dryRun),
          });
        }
        if (from === 'markdown-dir' || from === 'obsidian' || from === 'markdown') {
          return importFromMarkdownDir(db, getCfg(), {
            path: p.path || p.dir || '',
            projectKey: p.projectKey || '',
            asCards: Boolean(p.asCards),
            register: p.register !== false,
            dryRun: Boolean(p.dryRun),
            skipGit: true,
          });
        }
        return { ok: false, error: 'Unsupported import source. Use "claude-mem" or "markdown-dir".' };
      }

      case 'verifyCodexHooks': {
        return probeCodexHooksVerification({ cfg: loadConfig(), force: Boolean(p.force) });
      }

      case 'getDiagnostics': {
        return runSelfDiagnostics({
          db,
          dbPath,
          cfg,
          hostSource: String(p.hostSource || host || 'codex'),
          inCoreDaemon: true,
        });
      }

      case 'repairDiagnostics': {
        return runSelfRepair({
          db,
          dbPath,
          cfg,
          hostSource: String(p.hostSource || host || 'codex'),
          inCoreDaemon: true,
          reloadAgy: Boolean(p.reloadAgy || host === 'agy'),
        });
      }

      case 'buildBugReport': {
        const diag = (p.diagnostics && typeof p.diagnostics === 'object')
          ? p.diagnostics
          : await runSelfDiagnostics({ db, dbPath, cfg, hostSource: String(p.hostSource || host || 'codex'), inCoreDaemon: true });
        return buildAnonymizedBugReport(diag, { userNote: p.userNote || '' });
      }

      case 'submitBugReport': {
        const diag = (p.diagnostics && typeof p.diagnostics === 'object')
          ? p.diagnostics
          : await runSelfDiagnostics({ db, dbPath, cfg, hostSource: String(p.hostSource || host || 'codex'), inCoreDaemon: true });
        return submitBugReportToWorker(diag, { cfg, userNote: p.userNote || '' });
      }

      case 'getSubmittedBugReports': {
        return checkSubmittedBugReportsStatus({ cfg, force: Boolean(p.force) });
      }

      case 'markBugReportSeen': {
        return markBugReportSeen(String(p.reportId || ''));
      }

      case 'replyBugReport': {
        return sendBugReportFollowup({
          reportId: String(p.reportId || ''),
          message: String(p.message || ''),
        }, { cfg });
      }

      default:
        return { ok: false, error: `Unknown bridge method: ${method}` };
    }
  }

  return {
    handle,
    subscribeContextUsage({ sessionUid, hostSource = defaultHost } = {}, notify) {
      if (defaultHost !== 'codex' || hostSource !== 'codex' || !codexMeterSession(sessionUid)) {
        throw new Error('codex-session-required');
      }
      meterConfig ??= { customPaths: getCfg(defaultHost).customPaths };
      const stop = subscribeCodexContext(db, meterConfig, sessionUid, notify);
      const dispose = () => { if (contextStreams.delete(dispose)) stop(); };
      contextStreams.add(dispose);
      return dispose;
    },
    close() {
      closed = true;
      for (const dispose of contextStreams) dispose();
      if (ownsDb) {
        try { db.close(); } catch {}
      }
    },
  };
}

let _codexAppMemCache = null;
let _codexMsixSchemaCheckedAt = 0;
const MSIX_SCHEMA_CHECK_TTL_MS = 60_000;

export function resetCodexAppCacheForTests() {
  _codexAppMemCache = null;
  _codexMsixSchemaCheckedAt = 0;
}

function readWindowsMsixActivePackageFullName(packageFamilyName) {
  if (process.platform !== 'win32' || !packageFamilyName || process.env.CROSSMEM_TEST_NO_APPX === '1') return '';
  try {
    const keyPath = `HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\SystemAppData\\${packageFamilyName}\\Schemas`;
    const out = execFileSync('reg.exe', ['query', keyPath, '/v', 'PackageFullName'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 1500,
    });
    const m = /PackageFullName\s+REG_SZ\s+([^\r\n]+)/i.exec(out);
    return m && m[1] ? m[1].trim() : '';
  } catch {
    return '';
  }
}

/**
 * Checks whether a cached Windows Store MSIX entry (`codex-app-cache.json`) points to an older
 * package folder while Microsoft Store has already registered a newer `PackageFullName` in `Schemas`.
 */
export function resolveUpgradedMsixCacheEntry(cached, opts = {}) {
  const platform = opts.platform || process.platform;
  const readActivePackageFullName = typeof opts.readActivePackageFullName === 'function'
    ? opts.readActivePackageFullName
    : readWindowsMsixActivePackageFullName;
  const existsSync = typeof opts.existsSync === 'function' ? opts.existsSync : fs.existsSync;

  if (platform !== 'win32' || !cached?.found || cached.platform !== 'win32-msix'
      || !cached.packageFamilyName || !cached.installLocation) {
    return { upgraded: false, stale: false, entry: cached };
  }
  const liveFullName = String(readActivePackageFullName(cached.packageFamilyName) || '').trim();
  if (!liveFullName) {
    return { upgraded: false, stale: false, entry: cached };
  }
  const currentFullName = path.win32.basename(cached.installLocation);
  if (liveFullName.toLowerCase() === currentFullName.toLowerCase()) {
    return { upgraded: false, stale: false, entry: cached };
  }
  const nextInstall = path.win32.join(path.win32.dirname(cached.installLocation), liveFullName);
  const relExe = (cached.exePath ? path.win32.relative(cached.installLocation, cached.exePath) : '') || 'app\\ChatGPT.exe';
  const nextExe = path.win32.join(nextInstall, relExe);
  const nextVersion = /^[^_]+_([^_]+)_/.exec(liveFullName)?.[1] || cached.version;
  if (!relExe.startsWith('..') && existsSync(nextExe)) {
    return {
      upgraded: true,
      stale: false,
      entry: {
        ...cached,
        version: nextVersion,
        packageFullName: liveFullName,
        installLocation: nextInstall,
        exePath: nextExe,
      },
    };
  }
  return { upgraded: false, stale: true, entry: null };
}

function getCodexAppCachePath() {
  try {
    const { locksDir } = getPaths();
    fs.mkdirSync(locksDir, { recursive: true });
    return path.join(locksDir, 'codex-app-cache.json');
  } catch {
    return '';
  }
}

/**
 * Discovers the installed Codex Desktop application on Windows (Microsoft Store MSIX) or macOS.
 * Caches the resolved MSIX install path on disk and validates via `fs.existsSync(exePath)` (~0.1 ms)
 * instead of paying a ~2s PowerShell `Get-AppxPackage` cold-start on every launch!
 */
export function discoverCodexDesktopApp(opts = {}) {
  const force = Boolean(opts.force);
  const cachePath = getCodexAppCachePath();

  const maybeRefreshCachedMsix = (entry) => {
    if (process.platform === 'win32' && entry?.platform === 'win32-msix'
        && (opts.checkUpgrade || (Date.now() - _codexMsixSchemaCheckedAt) >= MSIX_SCHEMA_CHECK_TTL_MS)) {
      _codexMsixSchemaCheckedAt = Date.now();
      const res = resolveUpgradedMsixCacheEntry(entry, opts);
      if (res.stale) return null;
      if (res.upgraded && res.entry) {
        _codexAppMemCache = res.entry;
        if (cachePath) {
          try { fs.writeFileSync(cachePath, JSON.stringify(res.entry, null, 2) + '\n', 'utf8'); } catch {}
        }
        return res.entry;
      }
    }
    return entry;
  };

  if (!force && _codexAppMemCache?.found && _codexAppMemCache.exePath && fs.existsSync(_codexAppMemCache.exePath)) {
    const refreshed = maybeRefreshCachedMsix(_codexAppMemCache);
    if (refreshed) return refreshed;
    _codexAppMemCache = null;
  }

  if (!force && cachePath && fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (cached?.found && cached.platform && cached.exePath && fs.existsSync(cached.exePath)) {
        const refreshed = maybeRefreshCachedMsix(cached);
        if (refreshed) {
          _codexAppMemCache = refreshed;
          return refreshed;
        }
      }
    } catch {}
  }

  if (process.platform === 'win32') {
    if (process.env.CROSSMEM_TEST_NO_APPX !== '1') {
      try {
        const out = execFileSync('powershell.exe', [
          ...BACKGROUND_PS_ARGS, '-Command',
          '$p = Get-AppxPackage OpenAI.Codex | Select-Object -First 1; if ($p) { $m = Get-AppxPackageManifest $p; $app = $m.Package.Applications.Application | Select-Object -First 1; @{ name=$p.Name; version=$p.Version; family=$p.PackageFamilyName; install=$p.InstallLocation; appId=$app.Id; exe=$app.Executable } | ConvertTo-Json -Compress }',
        ], { encoding: 'utf8', windowsHide: true, timeout: 8000 }).trim();
        if (out && out.startsWith('{')) {
          const pkg = JSON.parse(out);
          const exePath = path.join(pkg.install, String(pkg.exe || 'app\\ChatGPT.exe').replace(/\//g, '\\'));
          const info = {
            found: true,
            platform: 'win32-msix',
            name: pkg.name,
            version: pkg.version,
            packageFamilyName: pkg.family,
            packageFullName: path.win32.basename(pkg.install),
            appId: pkg.appId || 'App',
            installLocation: pkg.install,
            exePath,
          };
          const resolvedAlias = findCodexExecutionAliasWindows(info);
          if (resolvedAlias) info.aliasExe = resolvedAlias;
          _codexAppMemCache = info;
          _codexMsixSchemaCheckedAt = Date.now();
          if (cachePath) {
            try { fs.writeFileSync(cachePath, JSON.stringify(info, null, 2) + '\n', 'utf8'); } catch {}
          }
          return info;
        }
      } catch {}
    }
    // Non-Store / standalone Windows fallback paths
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    for (const cand of [
      path.join(localAppData, 'Programs', 'Codex', 'Codex.exe'),
      path.join(localAppData, 'Programs', 'Codex', 'ChatGPT.exe'),
      path.join(progFiles, 'Codex', 'Codex.exe'),
    ]) {
      if (fs.existsSync(cand)) {
        const info = { found: true, platform: 'win32-exe', exePath: cand };
        _codexAppMemCache = info;
        if (cachePath) { try { fs.writeFileSync(cachePath, JSON.stringify(info, null, 2) + '\n', 'utf8'); } catch {} }
        return info;
      }
    }
    return { found: false, platform: 'win32', reason: 'msix_not_found' };
  }
  if (process.platform === 'darwin') {
    const candidates = ['/Applications/Codex.app', path.join(os.homedir(), 'Applications', 'Codex.app')];
    for (const appPath of candidates) {
      if (fs.existsSync(appPath)) {
        const info = { found: true, platform: 'darwin', appPath, exePath: path.join(appPath, 'Contents', 'MacOS', 'Codex') };
        _codexAppMemCache = info;
        return info;
      }
    }
    // Новые сборки Codex Desktop на macOS распространяются как ChatGPT.app (com.openai.codex)
    const chatCandidates = ['/Applications/ChatGPT.app', path.join(os.homedir(), 'Applications', 'ChatGPT.app')];
    for (const appPath of chatCandidates) {
      if (fs.existsSync(appPath) && isMacCodexAppBundle(appPath)) {
        const info = { found: true, platform: 'darwin', appPath, exePath: path.join(appPath, 'Contents', 'MacOS', 'ChatGPT') };
        _codexAppMemCache = info;
        return info;
      }
    }
    return { found: false, platform: 'darwin', reason: 'app_not_found' };
  }
  if (process.platform === 'linux') {
    for (const cand of ['/usr/bin/codex-desktop', '/opt/Codex/codex', path.join(os.homedir(), '.local', 'bin', 'codex-desktop')]) {
      if (fs.existsSync(cand)) {
        const info = { found: true, platform: 'linux', exePath: cand };
        _codexAppMemCache = info;
        return info;
      }
    }
    return { found: false, platform: 'linux', reason: 'app_not_found' };
  }
  return { found: false, platform: process.platform, reason: 'unsupported_platform' };
}

/**
 * Builds a CRLF Windows `.cmd` wrapper that scrubs conflicting Electron env vars
 * and launches Codex Desktop inside MSIX package context with `--remote-debugging-port`.
 * Never touches any file in `WindowsApps`.
 */
export function buildCodexLaunchWrapper({ exePath, port = DEFAULT_CODEX_CDP_PORT, userDataDir = '' }) {
  const safePort = Math.max(1024, Math.min(65535, Number(port) || DEFAULT_CODEX_CDP_PORT));
  const exeDir = path.dirname(exePath);
  const lines = [
    '@echo off',
    'setlocal',
    ...SCRUBBED_ELECTRON_ENV.map((k) => `set "${k}="`),
  ];
  const flags = [
    `--remote-debugging-port=${safePort}`,
    `--remote-allow-origins=http://127.0.0.1:${safePort}`,
  ];
  if (userDataDir) {
    lines.push(`set "CODEX_ELECTRON_USER_DATA_PATH=${userDataDir}"`);
    flags.push(`--user-data-dir="${userDataDir}"`);
  }
  lines.push(`cd /d "${exeDir}"`);
  lines.push(`start "" /b "${exePath}" ${flags.join(' ')}`);
  lines.push('endlocal', '');
  return lines.join('\r\n');
}

export async function probeCodexCdp(port = DEFAULT_CODEX_CDP_PORT) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1200);
    const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const list = await r.json();
    if (!Array.isArray(list)) return null;
    const page = list.find((item) => item?.type === 'page' && item.webSocketDebuggerUrl && /index\.html|codex|chatgpt|opencode/i.test(`${item.url || ''} ${item.title || ''}`))
      || list.find((item) => item?.type === 'page' && item.webSocketDebuggerUrl);
    return page ? { list, page } : null;
  } catch {
    return null;
  }
}

function isCodexGuiRunningWindows() {
  if (process.platform !== 'win32') return false;
  // Fast path (~35ms via native tasklist.exe instead of ~1.5s PowerShell Get-CimInstance cold-start!)
  try {
    const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq ChatGPT.exe', '/NH', '/FO', 'CSV'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    return /"ChatGPT\.exe"/i.test(out);
  } catch {}
  try {
    const out = execFileSync('powershell.exe', [
      ...BACKGROUND_PS_ARGS, '-Command',
      '(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "*OpenAI.Codex*\\app\\ChatGPT.exe" }).Count',
    ], { encoding: 'utf8', windowsHide: true, timeout: 4000 }).trim();
    return Number(out) > 0;
  } catch {
    return false;
  }
}

const FALLBACK_CODEX_EXEC_ALIASES = ['chatgpt-desktop.exe', 'codex-desktop.exe', 'codex.exe'];

export function parseMsixAppExecutionAlias(installLocation = '') {
  if (!installLocation) return '';
  try {
    const manifestPath = path.join(installLocation, 'AppxManifest.xml');
    if (!fs.existsSync(manifestPath)) return '';
    const xml = fs.readFileSync(manifestPath, 'utf8');
    // Match primary App entry (`<Application Id="App"...>...</Application>`) first so we never pick a helper alias!
    const appBlock = xml.match(/<Application\b[^>]*Id=["']App["'][^>]*>[\s\S]*?<\/Application>/i)?.[0] || xml;
    const m = appBlock.match(/<desktop:ExecutionAlias\b[^>]*Alias=["']([^"']+\.exe)["']/i)
      || appBlock.match(/<uap\d*:ExecutionAlias\b[^>]*Alias=["']([^"']+\.exe)["']/i);
    return m && m[1] ? m[1].trim() : '';
  } catch {
    return '';
  }
}

function existsOrAppExecAlias(p) {
  if (!p) return false;
  try {
    if (fs.existsSync(p)) return true;
  } catch {}
  try {
    // Windows MSIX AppExecutionAlias (IO_REPARSE_TAG_APPEXECLINK 0x8000001b) returns false in fs.existsSync/statSync
    // on Node.js, while lstatSync() reliably detects the reparse entry!
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function findCodexExecutionAliasWindows(appInfo = null) {
  if (process.platform !== 'win32') return '';
  if (appInfo?.aliasExe && existsOrAppExecAlias(appInfo.aliasExe)) return appInfo.aliasExe;
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const winApps = path.join(localAppData, 'Microsoft', 'WindowsApps');
  const manifestAlias = parseMsixAppExecutionAlias(appInfo?.installLocation || '');
  const names = [...new Set([manifestAlias, ...FALLBACK_CODEX_EXEC_ALIASES].filter(Boolean))];
  for (const aliasName of names) {
    const direct = path.join(winApps, aliasName);
    if (existsOrAppExecAlias(direct)) return direct;
  }
  const famDir = appInfo?.packageFamilyName ? path.join(winApps, appInfo.packageFamilyName) : '';
  if (famDir && fs.existsSync(famDir)) {
    for (const aliasName of names) {
      const nested = path.join(famDir, aliasName);
      if (existsOrAppExecAlias(nested)) return nested;
    }
  }
  try {
    for (const ent of fs.readdirSync(winApps, { withFileTypes: true })) {
      if (ent.isDirectory() && ent.name.startsWith('OpenAI.Codex_')) {
        for (const aliasName of names) {
          const nested = path.join(winApps, ent.name, aliasName);
          if (existsOrAppExecAlias(nested)) return nested;
        }
      }
    }
  } catch {}
  return '';
}

function buildScrubbedCodexEnv(userDataDir = '') {
  const env = { ...process.env };
  for (const k of SCRUBBED_ELECTRON_ENV) delete env[k];
  if (userDataDir) env.CODEX_ELECTRON_USER_DATA_PATH = userDataDir;
  return env;
}

function cleanupStaleCodexTempDirs() {
  try {
    const tmpRoot = os.tmpdir();
    const cutoff = Date.now() - 5 * 60_000;
    for (const ent of fs.readdirSync(tmpRoot, { withFileTypes: true })) {
      if (!ent.isDirectory() || !ent.name.startsWith('cm-cx-')) continue;
      const full = path.join(tmpRoot, ent.name);
      try {
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) fs.rmSync(full, { recursive: true, force: true });
      } catch {}
    }
  } catch {}
}

/**
 * Launches Codex Desktop on Windows with `--remote-debugging-port` and ZERO visible console windows:
 *  1) Standalone non-Store Windows `.exe` (`win32-exe`): spawns GUI exe directly with `windowsHide: false`
 *     (NEVER `windowsHide: true` on a GUI app — that sets `SW_HIDE` and makes the Electron window invisible!).
 *  2) Microsoft Store MSIX (`win32-msix`): invokes `wscript.exe //B //NoLogo` running a silent `.vbs`
 *     via `Invoke-CommandInDesktopPackage` to launch the real `appInfo.exePath` (`app\ChatGPT.exe`) with
 *     `SW_SHOWNORMAL (1)`.
 *     IMPORTANT: NEVER launch via the `chatgpt-desktop.exe` AppExecutionAlias — OpenAI's Electron binary
 *     derives `--user-data-dir` from `argv[0]` basename (`web\chatgpt-desktop` instead of `web\Codex`),
 *     causing an empty/broken profile and failing to open the user's real Codex session!
 */
export function spawnCodexMsixSilent({ appInfo, port = DEFAULT_CODEX_CDP_PORT, userDataDir = '' }) {
  cleanupStaleCodexTempDirs();
  const safePort = Math.max(1024, Math.min(65535, Number(port) || DEFAULT_CODEX_CDP_PORT));
  const flags = [
    `--remote-debugging-port=${safePort}`,
    `--remote-allow-origins=http://127.0.0.1:${safePort}`,
    ...(userDataDir ? [`--user-data-dir=${userDataDir}`] : []),
  ];

  // Standalone non-Store Windows `.exe`: direct GUI spawn with windowsHide: false so the window is visible!
  if (appInfo?.platform === 'win32-exe' && appInfo.exePath && fs.existsSync(appInfo.exePath)) {
    const child = spawn(appInfo.exePath, flags, {
      detached: true,
      windowsHide: false,
      stdio: 'ignore',
      env: buildScrubbedCodexEnv(userDataDir),
    });
    child.unref?.();
    return { ok: true, method: 'win32-exe-direct', exe: appInfo.exePath, pid: child.pid || 0 };
  }

  // Official Microsoft Store MSIX path: Silent VBS inside Invoke-CommandInDesktopPackage
  // Launches the real dynamically discovered `appInfo.exePath` (`app\ChatGPT.exe`) inside the real MSIX
  // package context with `SW_SHOWNORMAL (1)` (100% visible GUI window, 0 console flash, real `web\Codex` profile!).
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-cx-'));
  let vbsPath = path.join(tmpBase, `launch-${safePort}.vbs`);
  const cmdLine = `"${appInfo.exePath}" ${flags.map((f) => (/\s/.test(f) ? `"${f}"` : f)).join(' ')}`;
  const vbsEsc = cmdLine.replace(/"/g, '""');
  const vbsLines = [
    'Set sh = CreateObject("WScript.Shell")',
    'Set env = sh.Environment("PROCESS")',
    ...SCRUBBED_ELECTRON_ENV.map((k) => `env.Remove("${k}")`),
    ...(userDataDir ? [`env("CODEX_ELECTRON_USER_DATA_PATH") = "${String(userDataDir).replace(/"/g, '""')}"`] : []),
    `sh.CurrentDirectory = "${path.dirname(appInfo.exePath).replace(/"/g, '""')}"`,
    `sh.Run "${vbsEsc}", 1, False`,
    '',
  ].join('\r\n');
  fs.writeFileSync(vbsPath, vbsLines, 'utf8');
  if (/\s/.test(vbsPath)) {
    try {
      const shortOut = execFileSync('cmd.exe', ['/d', '/c', `for %I in ("${vbsPath}") do @echo %~sI`], {
        encoding: 'utf8', windowsHide: true, timeout: 2500,
      }).trim();
      if (shortOut && !/\s/.test(shortOut) && fs.existsSync(shortOut)) vbsPath = shortOut;
    } catch {}
  }
  const psCmd = [
    'Import-Module Appx -ErrorAction SilentlyContinue',
    `Invoke-CommandInDesktopPackage -PackageFamilyName '${appInfo.packageFamilyName}' -AppId '${appInfo.appId}' -Command 'wscript.exe' -Args '//B //NoLogo "${vbsPath}"' -PreventBreakaway | Out-Null`,
    `for ($i = 0; $i -lt 45; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:${safePort}/json/version' -TimeoutSec 1; if ($r.StatusCode -eq 200) { break } } catch {}; Start-Sleep -Milliseconds 200 }`,
  ].join('; ');
  // IMPORTANT: Do NOT set `detached: true` on Windows PowerShell 5.1 — it causes powershell.exe
  // to abort in ~280 ms without running `-Command`! Using `windowsHide: true` + piped stdio + `.unref()` works cleanly.
  const psHelper = spawn('powershell.exe', [...BACKGROUND_PS_ARGS, '-Command', psCmd], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  psHelper.unref?.();
  return { ok: true, method: 'msix-vbs-silent', vbsPath, pid: psHelper.pid || 0 };
}

/**
 * Restores a hidden-in-tray, minimized, or background top-level Electron/Chromium main window
 * (`Chrome_WidgetWin_1`, non-empty title, >= 200x150, unowned) belonging to processes whose
 * executable path matches `exeLikePattern` (PowerShell `-like` wildcard).
 * Uses `EnumWindows` so tray-hidden windows (`WS_VISIBLE == 0`, `MainWindowHandle == 0`) are found!
 */
export function buildWindowsRestoreWindowScript(exeLikePattern) {
  const safePat = String(exeLikePattern || '').replace(/'/g, "''");
  return [
    "$code = @'",
    'using System;',
    'using System.Collections.Generic;',
    'using System.Runtime.InteropServices;',
    'using System.Text;',
    'public static class CrossMemWinRestore {',
    '  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);',
    '  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);',
    '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);',
    '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }',
    '  public static int Restore(HashSet<uint> pids) {',
    '    int restored = 0;',
    '    EnumWindows((h, l) => {',
    '      uint pid; GetWindowThreadProcessId(h, out pid);',
    '      if (!pids.Contains(pid)) return true;',
    '      if (GetWindow(h, 4) != IntPtr.Zero) return true;',
    '      if (GetWindowTextLength(h) <= 0) return true;',
    '      var cls = new StringBuilder(64); GetClassName(h, cls, 64);',
    '      if (cls.ToString() != "Chrome_WidgetWin_1") return true;',
    '      RECT r; GetWindowRect(h, out r);',
    '      if ((r.Right - r.Left) < 200 || (r.Bottom - r.Top) < 150) return true;',
    '      if (!IsWindowVisible(h)) ShowWindow(h, 5);',
    '      if (IsIconic(h)) ShowWindow(h, 9);',
    '      BringWindowToTop(h);',
    '      SetForegroundWindow(h);',
    '      restored++;',
    '      return true;',
    '    }, IntPtr.Zero);',
    '    return restored;',
    '  }',
    '}',
    "'@",
    'Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue | Out-Null',
    "$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'",
    `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${safePat}' } | ForEach-Object { [void]$pids.Add([uint32]$_.ProcessId) }`,
    'if ($pids.Count -gt 0) { Write-Output ([CrossMemWinRestore]::Restore($pids)) } else { Write-Output 0 }',
  ].join('\n');
}

export function restoreWindowsAppWindowByExeLike(exeLikePattern) {
  if (process.platform !== 'win32' || !exeLikePattern) return false;
  try {
    const out = execFileSync('powershell.exe', [
      ...BACKGROUND_PS_ARGS,
      '-Command',
      buildWindowsRestoreWindowScript(exeLikePattern),
    ], { encoding: 'utf8', windowsHide: true, timeout: 3500 });
    const lastToken = String(out || '').trim().split(/\s+/).pop() || '0';
    return (Number.parseInt(lastToken, 10) || 0) > 0;
  } catch {
    return false;
  }
}

/**
 * Pure planner for native OS activation (`second-instance` wake from tray/Dock) of an already-running
 * Codex Desktop instance without restarting it or dropping its active CDP port.
 */
export function buildCodexWindowActivateCommand(appInfo, platform = process.platform) {
  if (!appInfo || !appInfo.found) return null;
  if (platform === 'win32') {
    if (appInfo.platform === 'win32-msix' && appInfo.packageFamilyName) {
      // NEVER invoke `explorer.exe shell:AppsFolder\<AUMID>`: Start Menu's `Codex (CrossMem).lnk`
      // carries the same AppUserModelID for taskbar grouping, causing Windows AppResolver to
      // re-launch `launch-codex-crossmem.vbs` in an infinite loop! Restore directly via Win32 EnumWindows.
      return { method: 'win32-msix-win32-restore', command: '', args: [] };
    }
    if (appInfo.exePath) {
      return { method: 'win32-exe-second-instance', command: appInfo.exePath, args: [] };
    }
    return null;
  }
  if (platform === 'darwin' && appInfo.appPath) {
    return { method: 'darwin-open-activate', command: 'open', args: ['-a', appInfo.appPath] };
  }
  if (platform === 'linux' && appInfo.exePath) {
    return { method: 'linux-second-instance', command: appInfo.exePath, args: [] };
  }
  return null;
}

/**
 * Brings an already-running Codex Desktop window out of the system tray / Dock and into OS foreground,
 * then focuses the active Chromium page via CDP `Page.bringToFront`.
 */
export async function activateCodexDesktopWindow({
  port = DEFAULT_CODEX_CDP_PORT,
  appInfo = null,
  userDataDir = '',
} = {}) {
  if (process.env.CROSSMEM_NO_ACTIVATE_WINDOW === '1') {
    return { ok: true, activated: false, method: 'cdp-only', cdpFocused: false };
  }
  let method = 'cdp-only';
  if (!userDataDir) {
    const info = appInfo || discoverCodexDesktopApp();
    const plan = buildCodexWindowActivateCommand(info);
    if (plan) {
      method = plan.method;
      if (plan.command) {
        try {
          const spawnOpts = {
            detached: true,
            stdio: 'ignore',
            ...(process.platform === 'win32' ? { windowsHide: false } : {}),
            ...(plan.method === 'win32-exe-second-instance' || plan.method === 'linux-second-instance'
              ? { env: buildScrubbedCodexEnv('') }
              : {}),
          };
          const child = spawn(plan.command, plan.args, spawnOpts);
          child.unref?.();
        } catch {}
      }
    }
    if (process.platform === 'win32') {
      if (plan?.command) {
        // Give native standalone Electron second-instance a brief moment to sync tray state.
        await new Promise((r) => setTimeout(r, 180));
      }
      const exePat = info?.platform === 'win32-exe' && info?.exePath
        ? `*${path.basename(info.exePath)}`
        : '*OpenAI.Codex*\\app\\ChatGPT.exe';
      const restored = restoreWindowsAppWindowByExeLike(exePat);
      if (!restored && info?.platform === 'win32-msix' && info.packageFamilyName && info.exePath && fs.existsSync(info.exePath)) {
        // Fallback only when ChatGPT.exe has 0 top-level Chrome_WidgetWin_1 windows in tray:
        // trigger second-instance directly inside the MSIX container (never shell:AppsFolder or .lnk!).
        try {
          const fam = String(info.packageFamilyName).replace(/'/g, "''");
          const appId = String(info.appId || 'App').replace(/'/g, "''");
          const exeEsc = String(info.exePath).replace(/'/g, "''");
          execFileSync('powershell.exe', [
            ...BACKGROUND_PS_ARGS,
            '-Command',
            `Import-Module Appx -ErrorAction SilentlyContinue; Invoke-CommandInDesktopPackage -PackageFamilyName '${fam}' -AppId '${appId}' -Command '${exeEsc}' -PreventBreakaway | Out-Null`,
          ], { windowsHide: true, timeout: 4000 });
          await new Promise((r) => setTimeout(r, 250));
          restoreWindowsAppWindowByExeLike(exePat);
        } catch {}
      }
    }
  }
  const cdpFocused = await bringCodexCdpWindowToFront(port);
  return { ok: true, activated: true, method, cdpFocused };
}

async function bringCodexCdpWindowToFront(port = DEFAULT_CODEX_CDP_PORT) {
  try {
    const found = await probeCodexCdp(port);
    const wsUrl = found?.page?.webSocketDebuggerUrl;
    if (!wsUrl) return false;
    await new Promise((resolve) => {
      const ws = new WebSocket(wsUrl);
      const t = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 1500);
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ id: 1, method: 'Page.bringToFront', params: {} }));
      }, { once: true });
      ws.addEventListener('message', () => {
        clearTimeout(t);
        try { ws.close(); } catch {}
        resolve();
      }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(t); resolve(); }, { once: true });
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Fires Codex Desktop startup immediately (non-blocking) so its Electron window begins rendering
 * in parallel with CrossMem Core Daemon warm-up (cuts shortcut perceived launch time by ~4–6 seconds!).
 */
export async function kickOffCodexDesktopWindow(opts = {}) {
  const port = Number(opts.port) || DEFAULT_CODEX_CDP_PORT;
  const existing = await probeCodexCdp(port);
  if (existing) {
    const act = await activateCodexDesktopWindow({ port, userDataDir: opts.userDataDir || '' });
    return { ok: true, alreadyRunningCdp: true, activated: Boolean(act.activated), method: act.method, port };
  }

  const appInfo = discoverCodexDesktopApp();
  if (!appInfo.found) return { ok: false, reason: appInfo.reason || 'not_found' };

  if (process.platform === 'win32' && !opts.userDataDir && isCodexGuiRunningWindows()) {
    if (!opts.restart) return { ok: false, needsRestart: true };
    try {
      execFileSync('powershell.exe', [
        ...BACKGROUND_PS_ARGS, '-Command',
        'Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "*OpenAI.Codex*\\app\\ChatGPT.exe" } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }',
      ], { windowsHide: true, timeout: 5000 });
      const killDeadline = Date.now() + 1800;
      while (Date.now() < killDeadline && isCodexGuiRunningWindows()) {
        await new Promise((r) => setTimeout(r, 120));
      }
    } catch {}
  }

  if (appInfo.platform === 'win32-msix' || appInfo.platform === 'win32-exe') {
    const launched = spawnCodexMsixSilent({ appInfo, port, userDataDir: opts.userDataDir || '' });
    return { ok: Boolean(launched.ok), launched: true, method: launched.method, port, appInfo };
  }

  if (appInfo.platform === 'darwin') {
    const child = spawn('open', ['-a', appInfo.appPath, '--args', `--remote-debugging-port=${port}`, `--remote-allow-origins=http://127.0.0.1:${port}`], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return { ok: true, launched: true, port, appInfo };
  }
  if (appInfo.platform === 'linux' && appInfo.exePath) {
    const child = spawn(appInfo.exePath, [`--remote-debugging-port=${port}`, `--remote-allow-origins=http://127.0.0.1:${port}`], {
      detached: true,
      stdio: 'ignore',
      env: buildScrubbedCodexEnv(opts.userDataDir || ''),
    });
    child.unref();
    return { ok: true, launched: true, port, appInfo };
  }
  return { ok: false, reason: 'unsupported_platform' };
}

// A Core process can outlive an upgrade. Reload the assembler and its file
// list together so a new UI template never runs through the old assembler.
const widgetRequire = createRequire(import.meta.url);
const builderPath = widgetRequire.resolve('./ui_bundle.cjs');
let activeBuilder;
function widgetFileStamp(name) {
  const st = fs.statSync(path.join(__dirname, name));
  return `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
}

function widgetBuilder() {
  const stamp = widgetFileStamp('ui_bundle.cjs');
  if (activeBuilder?.stamp === stamp) return activeBuilder;
  delete widgetRequire.cache[builderPath];
  const { desktopFiles, desktopSource } = widgetRequire(builderPath);
  if (!Array.isArray(desktopFiles) || !desktopFiles.includes('unified_ui.js') ||
      typeof desktopSource !== 'function' || stamp !== widgetFileStamp('ui_bundle.cjs')) {
    throw Error('Incomplete CrossMem widget builder');
  }
  const files = ['ui_bundle.cjs', 'ui_i18n.js', ...desktopFiles, 'codex_topbar_runtime.js'];
  activeBuilder = { stamp, files, desktopSource };
  return activeBuilder;
}

function widgetStamp(builder = widgetBuilder()) {
  return builder.files.map(file => file + ':' + widgetFileStamp(file)).join('|');
}

function widgetPayload(customI18nSrc, stamp = widgetStamp()) {
  if (!customI18nSrc && hostI18nStamp !== widgetFileStamp('ui_i18n.js')) {
    throw Error('CrossMem widget dictionary is still changing');
  }
  const i18nSrc = customI18nSrc || hostI18n();
  const uiSrc = widgetBuilder().desktopSource(__dirname);
  const runtimeSrc = fs.readFileSync(path.join(__dirname, 'codex_topbar_runtime.js'), 'utf8');
  if (uiSrc.includes('/* @crossmem-styles */') || uiSrc.includes('// @crossmem-view ') ||
      !uiSrc.includes('function mountCrossmemUnifiedUi(') || !runtimeSrc.includes('function mountCrossmemCodexTopbar(') ||
      stamp !== widgetStamp()) throw Error('Incomplete CrossMem widget sources');
  const payload = `${i18nSrc}\n;\n${uiSrc}\n;\n${runtimeSrc}`;
  new Script(payload, { filename: 'crossmem-host-widget.js' });
  return payload;
}

// ESM keeps the original exports for the lifetime of the daemon. Refresh once
// per changed dictionary for both transports, including a newly attached window.
let hostI18n = renderBrowserI18nScript;
let hostI18nStamp = widgetFileStamp('ui_i18n.js');
export async function refreshHostWidgetI18n() {
  const stamp = widgetFileStamp('ui_i18n.js');
  if (stamp === hostI18nStamp) return;
  const fresh = await import(`./ui_i18n.js?hot=${stamp}`);
  if (stamp !== widgetFileStamp('ui_i18n.js')) return;
  hostI18n = fresh.renderBrowserI18nScript;
  hostI18nStamp = stamp;
  // Its file stamp already invalidates the HTTP cache. Retain the last
  // good payload if another file in the same update is not ready yet.
}

export function buildInjectedTopbarBundle(hostSource = 'codex', bundleSig = '', customI18nSrc = '') {
  return composeCdpBundle(hostSource, bundleSig, widgetPayload(customI18nSrc));
}

function composeCdpBundle(hostSource, bundleSig, corePayload) {
  const effectiveSig = String(bundleSig || '') || crypto.createHash('sha1').update(corePayload).digest('hex').slice(0, 16);
  const adapterSrc = `
(function bootstrapCrossmemCdpTopbar() {
  'use strict';
  // A hot reload can occur between a click and its reply. Reuse the map
  // and never hand an old request ID to a new operation in this page.
  const channel = window.__crossmemCdpChannel ||= { seq: 0, pending: new Map() };
  const generation = channel.generation = (channel.generation || 0) + 1;
  window.__crossmemCodexTopbarAlive = false;
  const PENDING = channel.pending;
  const streams = channel.streams ||= new Map();
  for (const entry of streams.values()) entry.dispose();
  window.__crossmemCdpContext = (id, data) => {
    const entry = streams.get(id);
    if (!entry || !data?.ok || entry.sessionUid !== data.sessionUid) return false;
    const signature = JSON.stringify(data.contextUsage);
    if (signature !== entry.last) {
      entry.last = signature;
      try { entry.notify(data); } catch {}
    }
    return true;
  };
  let onIndexReady;
  window.__crossmemCdpHealthChanged = () => onIndexReady?.('bridge_health');
  window.__crossmemCdpHistoryChanged = () => onIndexReady?.('history_sync');
  window.__crossmemCdpChronicleChanged = () => onIndexReady?.('chronicle_change');
  window.__crossmemCdpIndexed = uid => {
    const state = window.__crossmemCodexInstance?.controller?.state;
    if (state && uid === state.sessionUid) onIndexReady?.('db_change');
  };
  window.__crossmemCdpResume = () => {
    for (const entry of streams.values()) entry.listen();
    onIndexReady?.('reconnected');
  };
  function subscribeContextUsage({ sessionUid }, notify) {
    const subscriptionId = 'cm_ctx_' + (++channel.seq);
    const send = method => window.__crossmemCdpCall(JSON.stringify({ method, params: { subscriptionId, sessionUid } }));
    function dispose() {
      if (!streams.delete(subscriptionId)) return;
      window.removeEventListener?.('pagehide', dispose);
      try { send('unsubscribeContextUsage'); } catch {}
    }
    const listen = () => { try { send('subscribeContextUsage'); } catch {} };
    streams.set(subscriptionId, { sessionUid, notify, listen, dispose });
    window.addEventListener?.('pagehide', dispose, { once: true });
    listen();
    return dispose;
  }
  const LONG_METHODS = new Set(['extractChronicle', 'reindex', 'applyUpdate', 'mergeBranch', 'testProvider', 'vectorInstall', 'vectorSync', 'vectorPrune', 'exportChatMarkdown', 'kbManageDir', 'kbMirror', 'importMemory']);
  window.__crossmemCdpProgress = (id, progress) => {
    const request = PENDING.get(id);
    if (!request?.watch) return false;
    request.watch.progress(progress);
    return true;
  };
  window.__crossmemCdpResolve = function(id, ok, payload) {
    const h = PENDING.get(id);
    if (!h) return false;
    PENDING.delete(id);
    if (ok) h.resolve(payload);
    else h.reject(new Error(typeof payload === 'string' ? payload : (payload?.error || 'Bridge error')));
    const ui = window.__crossmemCodexInstance;
    const layout = ui?.composerQuotaHost?.isConnected ? ui.getQuotaLayout?.() || 'mounted' : 'unmounted';
    if (!['getDiagnostics','getOverview'].includes(h.method) || !ui?.getCompactGuard) return layout;
    // Piggyback on the existing mount/diagnostics exchange. No extra requests.
    try { return { layout, compactGuard: ui.getCompactGuard(), compactAction: ui.getCompactCapability?.() }; }
    catch { return layout; }
  };
  function callBridge(method, params, onProgress) {
    if (generation !== channel.generation) return Promise.resolve({ ok: false, superseded: true });
    return new Promise((resolve, reject) => {
      const id = 'cm_v2_' + (++channel.seq);
      const timeoutMs = params?.deadlineAt ? 3800 : LONG_METHODS.has(method) ? 180000 : 30000;
      const expire = () => {
        if (PENDING.has(id)) { PENDING.delete(id); reject(new Error('CrossMem bridge timeout: ' + method)); }
      };
      const watch = method === 'compactAnalyze' ? watchCompactProgress(onProgress, expire) : null;
      const timer = watch ? null : setTimeout(expire, timeoutMs);
      const cleanup = () => watch ? watch.close() : clearTimeout(timer);
      PENDING.set(id, {
        method, watch,
        resolve: (v) => { cleanup(); resolve(v); },
        reject: (e) => { cleanup(); reject(e); },
      });
      try { window.__crossmemCdpCall(JSON.stringify({ id, method, params: params || {} })); }
      catch (err) { PENDING.delete(id); cleanup(); reject(err); }
    });
  }
  // During fast A/B/A route transitions, the view discards all stale
  // snapshots. Keep a single trailing read per method. Never queue writes here.
  const snapshotReads = new Map();
  function latestSnapshot(method, params) {
    return new Promise((resolve, reject) => {
      function start() {
        if (generation !== channel.generation) return resolve({ ok: false, superseded: true });
        snapshotReads.set(method, {});
        callBridge(method, params).then(resolve, reject).finally(() => {
          const slot = snapshotReads.get(method);
          snapshotReads.delete(method);
          slot.next?.();
        });
      }
      const active = snapshotReads.get(method);
      if (!active) return start();
      active.skip?.();
      active.next = start;
      active.skip = () => resolve({ ok: false, superseded: true });
    });
  }
  const adapter = {
    getOverview: (d) => latestSnapshot('getOverview', d),
    subscribeEvents(notify) {
      onIndexReady = notify;
      return () => { if (onIndexReady === notify) onIndexReady = undefined; };
    },
    getContextUsage: (d) => callBridge('getContextUsage', d),
    subscribeContextUsage: ${JSON.stringify(hostSource)} === 'codex' ? subscribeContextUsage : undefined,
    getChronicle: (d) => d?.cardId ? callBridge('getChronicle', d) : latestSnapshot('getChronicle', d),
    getContextPreview: (d) => callBridge('getContextPreview', d),
    previewBranchMerge: (d) => callBridge('previewBranchMerge', d),
    mergeBranch: (d) => callBridge('mergeBranch', d),
    assignProject: (d) => callBridge('assignProject', d),
    linkProject: (d) => callBridge('linkProject', d),
    migrateProject: (d) => callBridge('migrateProject', d),
    savePolicy: (d) => callBridge('savePolicy', d),
    saveCard: (d) => callBridge('saveCard', d),
    historySync: (d) => callBridge('historySync', d),
    consolidateMemory: (d) => callBridge('consolidateMemory', d),
    extractChronicle: (d) => callBridge('extractChronicle', d),
    getTurnJobs: (d) => callBridge('getTurnJobs', d),
    retryTurnJob: (d) => callBridge('retryTurnJob', d),
    search: (d) => callBridge('search', d),
    getMedia: (d) => callBridge('getMedia', d),
    compactAnalyze: (d, onProgress) => callBridge('compactAnalyze', d, onProgress),
    compactCompile: (d) => callBridge('compactCompile', d),
    saveConfig: (d) => callBridge('saveConfig', d),
    saveConnection: (d) => callBridge('saveConnection', d),
    deleteConnection: (d) => callBridge('deleteConnection', d),
    refreshCliStatus: () => callBridge('refreshCliStatus', {}),
    testProvider: (d) => callBridge('testProvider', d),
    manageKey: (d) => callBridge('manageKey', d),
    setupIde: (t) => callBridge('setupIde', { setupTarget: t }),
    reindex: () => callBridge('reindex', {}),
    saveUiPrefs: (d) => callBridge('saveUiPrefs', d),
    applyProfileToAll: (d) => callBridge('applyProfileToAll', d),
    getBookmarks: (d) => callBridge('getBookmarks', d),
    saveBookmark: (d) => callBridge('saveBookmark', d),
    deleteBookmark: (d) => callBridge('deleteBookmark', d),
    getQuota: (d) => callBridge('getQuota', d),
    getVectorStatus: (d) => callBridge('getVectorStatus', d),
    vectorInstall: (d) => callBridge('vectorInstall', d),
    vectorSync: (d) => callBridge('vectorSync', d),
    vectorPrune: (d) => callBridge('vectorPrune', d),
    vectorUninstall: () => callBridge('vectorUninstall', {}),
    exportChatMarkdown: (d) => callBridge('exportChatMarkdown', d),
    getChatReceiptData: (d) => callBridge('getChatReceiptData', d),
    getKbStatus: () => callBridge('getKbStatus', {}),
    kbManageDir: (d) => callBridge('kbManageDir', d),
    kbMirror: (d) => callBridge('kbMirror', d),
    importMemory: (d) => callBridge('importMemory', d),
    checkUpdate: (ch) => callBridge('checkUpdate', { channel: ch }),
    applyUpdate: (ch) => callBridge('applyUpdate', { channel: ch }),
    getDiagnostics: (d) => callBridge('getDiagnostics', d || {}),
    verifyCodexHooks: (d) => callBridge('verifyCodexHooks', d || {}),
    repairDiagnostics: (d) => callBridge('repairDiagnostics', d || {}),
    buildBugReport: (d) => callBridge('buildBugReport', d || {}),
    submitBugReport: (d) => callBridge('submitBugReport', d || {}),
    getSubmittedBugReports: (d) => callBridge('getSubmittedBugReports', d || {}),
    markBugReportSeen: (d) => callBridge('markBugReportSeen', d || {}),
    replyBugReport: (d) => callBridge('replyBugReport', d || {}),
    openWrapped: (d) => callBridge('openWrapped', d || {}),
    openExternal: (url) => { void callBridge('openExternal', { url }).catch(() => { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {} }); },
  };
  window.__crossmemCodexInstance = window.mountCrossmemCodexTopbar(adapter, { hostSource: ${JSON.stringify(hostSource)} });
  window.__crossmemCodexTopbarAlive = true;
  window.__crossmemCodexBundleSig = ${JSON.stringify(effectiveSig)};
})();
`;
  return `${corePayload}\n;\n${adapterSrc}`;
}

const HOST_WIDGET_CACHE = new Map();

/**
 * Returns metadata (`sig`, `version`, `host`) for the single-source unified CrossMem host widget
 * (`ui_i18n.js` + `unified_ui.js` + `codex_topbar_runtime.js`), allowing live zero-restart hot-reload
 * across OpenCode, Codex, Claude Desktop, and AntiGravity without re-patching any IDE binary.
 */
export function getHostWidgetBundleMeta(hostSource = 'opencode', opts = {}) {
  const { host, sig } = buildHttpHostTopbarBundle(hostSource, opts);
  return { host, version: getCurrentCrossmemVersion(), sig };
}

/**
 * Builds a self-contained HTTP-backed unified CrossMem Topbar + Popover widget bundle
 * served directly by CrossMem Core Daemon (`GET /api/ui/host-widget.js?host=<ide>`).
 * Uses the EXACT SAME `ui_i18n.js` + `unified_ui.js` + `codex_topbar_runtime.js` as Codex CDP,
 * talking over local `POST /api/bridge` + `/api/daemon/lease` so all environments stay 100% in sync!
 */
export function buildHttpHostTopbarBundle(hostSource = 'opencode', opts = {}) {
  const host = normalizeIdeProfileKey(hostSource) || 'opencode';
  const daemonPort = Number(opts.port) || resolveActiveCoreDaemonPort();
  const cached = opts.customI18nSrc ? undefined : HOST_WIDGET_CACHE.get(host);
  let mtimeSig, corePayload;
  try {
    const stamp = widgetStamp();
    mtimeSig = `${daemonPort}|${stamp}`;
    if (cached?.mtimeSig === mtimeSig) return cached;
    corePayload = widgetPayload(opts.customI18nSrc, stamp);
  } catch (error) {
    // Keep serving the last working version only to the same host and port.
    if (cached?.mtimeSig.startsWith(daemonPort + '|')) return cached;
    throw error;
  }
  const sig = crypto.createHash('sha1').update(corePayload).digest('hex').slice(0, 16);
  const daemonBase = `http://127.0.0.1:${daemonPort}`;

  const adapterSrc = `
(function bootstrapCrossmemHttpHostTopbar() {
  'use strict';
  const DAEMON_BASE = ${JSON.stringify(daemonBase)};
  const HOST_SOURCE = ${JSON.stringify(host)};
  const BUNDLE_SIG = ${JSON.stringify(sig)};
  const CLIENT_ID = HOST_SOURCE + '-ui-' + Math.random().toString(36).slice(2, 10);
  const LONG_METHODS = new Set(['extractChronicle', 'reindex', 'applyUpdate', 'mergeBranch', 'testProvider', 'vectorInstall', 'vectorSync', 'vectorPrune', 'exportChatMarkdown', 'kbManageDir', 'kbMirror', 'importMemory']);

  async function callBridge(method, params, onProgress) {
    if (method === 'compactAnalyze') {
      return postCompactAnalysis(DAEMON_BASE + '/api/bridge', {
        method, hostSource: HOST_SOURCE, params: Object.assign({ hostSource: HOST_SOURCE }, params || {}),
      }, onProgress);
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutMs = params?.deadlineAt ? 3800 : LONG_METHODS.has(method) ? 180000 : 30000;
    const timer = controller ? setTimeout(() => { try { controller.abort(); } catch {} }, timeoutMs) : null;
    try {
      const resp = await fetch(DAEMON_BASE + '/api/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          method,
          hostSource: HOST_SOURCE,
          params: Object.assign({ hostSource: HOST_SOURCE }, params || {}),
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data) {
        throw new Error((data && data.error) || ('CrossMem bridge HTTP ' + resp.status));
      }
      if (data.ok === false && data.error && !params?.deadlineAt) {
        throw new Error(data.error);
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function subscribeContextUsage({ sessionUid }, notify) {
    let source, last;
    let stopped = false;
    function deliver(data) {
      if (stopped || !data?.ok || data.sessionUid !== sessionUid) return;
      const signature = JSON.stringify(data.contextUsage);
      if (signature !== last) { last = signature; notify(data); }
    }
    function dispose() {
      stopped = true;
      source?.close();
      window.removeEventListener?.('pagehide', dispose);
    }
    window.addEventListener?.('pagehide', dispose, { once: true });
    try {
      source = new window.EventSource(DAEMON_BASE + '/api/bridge/context-usage?sessionUid=' + encodeURIComponent(sessionUid));
      source.onmessage = event => { try { deliver(JSON.parse(event.data)); } catch {} };
    } catch { callBridge('getContextUsage', { sessionUid }).then(deliver).catch(() => {}); }
    return dispose;
  }

  function sendLeaseHeartbeat() {
    try {
      fetch(DAEMON_BASE + '/api/daemon/lease', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ clientId: CLIENT_ID, kind: HOST_SOURCE + '-ui', host: HOST_SOURCE, ttlMs: 90000 }),
      }).catch(() => {});
    } catch {}
  }
  if (window.__crossmemHostLeaseTimer) {
    try { clearInterval(window.__crossmemHostLeaseTimer); } catch {}
  }
  sendLeaseHeartbeat();
  window.__crossmemHostLeaseTimer = setInterval(sendLeaseHeartbeat, 35000);
  if (!window.__crossmemHostUnloadBound) {
    window.__crossmemHostUnloadBound = true;
    window.addEventListener('beforeunload', () => {
      try {
        fetch(DAEMON_BASE + '/api/daemon/lease/' + encodeURIComponent(CLIENT_ID), { method: 'DELETE', keepalive: true }).catch(() => {});
      } catch {}
    });
  }

  const adapter = {
    getOverview: (d) => callBridge('getOverview', d),
    getContextUsage: (d) => callBridge('getContextUsage', d),
    subscribeContextUsage: HOST_SOURCE === 'codex' ? subscribeContextUsage : undefined,
    subscribeEvents(notify) {
      if (typeof EventSource !== 'function') return () => {};
      const source = new EventSource(DAEMON_BASE + '/api/events');
      source.addEventListener('history_sync', () => notify('history_sync'));
      source.addEventListener('chronicle_change', () => notify('chronicle_change'));
      return () => source.close();
    },
    getChronicle: (d) => callBridge('getChronicle', d),
    getContextPreview: (d) => callBridge('getContextPreview', d),
    previewBranchMerge: (d) => callBridge('previewBranchMerge', d),
    mergeBranch: (d) => callBridge('mergeBranch', d),
    assignProject: (d) => callBridge('assignProject', d),
    linkProject: (d) => callBridge('linkProject', d),
    migrateProject: (d) => callBridge('migrateProject', d),
    savePolicy: (d) => callBridge('savePolicy', d),
    saveCard: (d) => callBridge('saveCard', d),
    historySync: (d) => callBridge('historySync', d),
    consolidateMemory: (d) => callBridge('consolidateMemory', d),
    extractChronicle: (d) => callBridge('extractChronicle', d),
    getTurnJobs: (d) => callBridge('getTurnJobs', d),
    retryTurnJob: (d) => callBridge('retryTurnJob', d),
    search: (d) => callBridge('search', d),
    getMedia: (d) => callBridge('getMedia', d),
    compactAnalyze: (d, onProgress) => callBridge('compactAnalyze', d, onProgress),
    compactCompile: (d) => callBridge('compactCompile', d),
    saveConfig: (d) => callBridge('saveConfig', d),
    saveConnection: (d) => callBridge('saveConnection', d),
    deleteConnection: (d) => callBridge('deleteConnection', d),
    refreshCliStatus: () => callBridge('refreshCliStatus', {}),
    testProvider: (d) => callBridge('testProvider', d),
    manageKey: (d) => callBridge('manageKey', d),
    setupIde: (t) => callBridge('setupIde', { setupTarget: t }),
    reindex: () => callBridge('reindex', {}),
    saveUiPrefs: (d) => callBridge('saveUiPrefs', d),
    applyProfileToAll: (d) => callBridge('applyProfileToAll', d),
    getBookmarks: (d) => callBridge('getBookmarks', d),
    saveBookmark: (d) => callBridge('saveBookmark', d),
    deleteBookmark: (d) => callBridge('deleteBookmark', d),
    getQuota: (d) => callBridge('getQuota', d),
    getVectorStatus: (d) => callBridge('getVectorStatus', d),
    vectorInstall: (d) => callBridge('vectorInstall', d),
    vectorSync: (d) => callBridge('vectorSync', d),
    vectorPrune: (d) => callBridge('vectorPrune', d),
    vectorUninstall: () => callBridge('vectorUninstall', {}),
    exportChatMarkdown: (d) => callBridge('exportChatMarkdown', d),
    getChatReceiptData: (d) => callBridge('getChatReceiptData', d),
    getKbStatus: () => callBridge('getKbStatus', {}),
    kbManageDir: (d) => callBridge('kbManageDir', d),
    kbMirror: (d) => callBridge('kbMirror', d),
    importMemory: (d) => callBridge('importMemory', d),
    checkUpdate: (ch) => callBridge('checkUpdate', { channel: ch }),
    applyUpdate: (ch) => callBridge('applyUpdate', { channel: ch }),
    getDiagnostics: (d) => callBridge('getDiagnostics', d || {}),
    verifyCodexHooks: (d) => callBridge('verifyCodexHooks', d || {}),
    repairDiagnostics: (d) => callBridge('repairDiagnostics', d || {}),
    buildBugReport: (d) => callBridge('buildBugReport', d || {}),
    submitBugReport: (d) => callBridge('submitBugReport', d || {}),
    getSubmittedBugReports: (d) => callBridge('getSubmittedBugReports', d || {}),
    markBugReportSeen: (d) => callBridge('markBugReportSeen', d || {}),
    replyBugReport: (d) => callBridge('replyBugReport', d || {}),
    openWrapped: (d) => callBridge('openWrapped', d || {}),
    openExternal: (url) => { void callBridge('openExternal', { url }).catch(() => { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {} }); },
  };

  window.__crossmemCodexInstance = window.mountCrossmemCodexTopbar(adapter, { hostSource: HOST_SOURCE });
  window.__crossmemCodexTopbarAlive = true;
  window.__crossmemCodexBundleSig = BUNDLE_SIG;
  window.__crossmemHostWidgetSig = BUNDLE_SIG;
})();
`;

  const result = {
    host,
    sig,
    mtimeSig,
    code: `${corePayload}\n;\n${adapterSrc}`,
  };
  if (!opts.customI18nSrc) {
    HOST_WIDGET_CACHE.set(host, result);
  }
  return result;
}

/**
 * Attaches CrossMem's 1-in-1 Topbar + Floating Popover to a running Codex Desktop via CDP.
 * Uses Node 22+/24 built-in WebSocket (zero external deps) + Runtime.addBinding (zero CSP issues!).
 */
export async function attachCodexCdpTopbar(opts = {}) {
  const port = Number(opts.port) || DEFAULT_CODEX_CDP_PORT;
  const hostSource = opts.hostSource || 'codex';
  const log = typeof opts.log === 'function' ? opts.log : () => {};
  let bridgeLock = null;
  let onProcessExit = null;
  const releaseBridgeLock = () => {
    if (onProcessExit) {
      try { process.off('exit', onProcessExit); } catch {}
      onProcessExit = null;
    }
    if (bridgeLock) {
      try { bridgeLock.release(); } catch {}
      bridgeLock = null;
    }
  };
  if (opts.skipBridgeLock !== true) {
    const ownerKind = opts.bridgeOwner || (opts.db ? 'core-daemon' : 'standalone');
    const lockRes = acquireCodexBridgeLock(port, ownerKind, {
      locksDir: opts.locksDir,
      selfPid: opts.selfPid,
      isAlive: opts.isAlive,
    });
    if (!lockRes.acquired) {
      return {
        ok: false,
        alreadyAttachedExternal: true,
        ownerPid: lockRes.ownerPid,
        ownerKind: String(lockRes.owner?.ownerKind || 'external'),
        port,
        error: `Codex CDP on 127.0.0.1:${port} is already managed by CrossMem PID ${lockRes.ownerPid}`,
      };
    }
    bridgeLock = lockRes;
    onProcessExit = () => { try { bridgeLock?.release(); } catch {} };
    process.once('exit', onProcessExit);
  }
  try {
    await refreshHostWidgetI18n();
  } catch (err) {
    releaseBridgeLock();
    throw err;
  }
  let lastFileSig = widgetStamp();
  // Local health only. Count exact replies to the mounted client, never IDs or usage values.
  let contextReplies = 0;
  let cdpDelivered = 0;
  // No titles, chat IDs or request bodies in health telemetry.
  const overviewStats = { received: 0, delivered: 0, errors: 0, lost: 0, inFlight: 0,
    duplicates: 0, obsolete: 0, stale: 0, rejected: 0, timeouts: 0, mounts: 0,
    lastMs: 0, maxMs: 0, lastComputeMs: 0, quotaHost: 'unknown', quotaMode: 'unknown', quotaGapPx: null,
    compactGuardAtCheck: 'unknown' };
  let contextStreams = null;
  let bridgeSeverity = 'ok', healthTimer;
  function observeBridgeHealth() {
    if (hostSource !== 'codex' || stopped || healthTimer) return;
    const severity = codexBridgeIssue(overviewStats)?.status || 'ok';
    if (severity === bridgeSeverity) return;
    // Coalesce bursts into a single notification. The panel already runs
    // diagnostics at mount and only needs a refresh on a level change.
    healthTimer = setTimeout(() => {
      healthTimer = null;
      if (stopped || ws?.readyState !== WebSocket.OPEN) return;
      const next = codexBridgeIssue(overviewStats)?.status || 'ok';
      if (next === bridgeSeverity) return;
      const socket = ws;
      void sendCdp('Runtime.evaluate', { expression: 'window.__crossmemCdpHealthChanged?.()' }).then(reply => {
        if (ws === socket && !reply?.error && !reply?.result?.exceptionDetails) bridgeSeverity = next;
      }).catch(() => {});
    }, 350);
    healthTimer.unref?.();
  }
  function prepareCdpBundle(stamp) {
    const payload = widgetPayload('', stamp);
    const code = composeCdpBundle(hostSource, '', payload);
    const hash = crypto.createHash('sha1').update(code).digest('hex').slice(0, 16);
    return { hash, code: composeCdpBundle(hostSource, hash, payload) };
  }
  let { code: bundleCode, hash: lastBundleHash } = prepareCdpBundle(lastFileSig);
  let ws = null;
  let stopped = false;
  let reqId = 1;
  let pending = new Map();
  let reconnectTimer = null;
  let reconnecting = false;
  let attached = false;
  let missedReconnects = 0;
  const maxMissedReconnects = Math.max(1, Number(opts.maxMissedReconnects || 3));
  let bundleTimer = null;
  let refreshTask = null;
  let refreshQueued = false;
  let boundSocket = null;
  const bundleWatches = new Map();
  let updateTimer = null;
  let initialUpdateTimer = null;

  const sendCdp = (method, params = {}, timeoutMs = 20_000) => new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return reject(new Error('CDP socket not open'));
    const id = reqId++;
    const t = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
    pending.set(id, (msg) => { clearTimeout(t); resolve(msg); });
    ws.send(JSON.stringify({ id, method, params }));
  });

  // Navigation and a saved file can request a mount in the same tick. Check
  // the installed version only after the previous injection has completed.
  let mounting = Promise.resolve();
  function injectIntoCurrentPage(options) {
    const socket = ws;
    const task = mounting.then(() => {
      if (socket === ws && !stopped) return mountCurrentPage(options);
    });
    mounting = task.catch(() => {});
    return task;
  }
  async function mountCurrentPage({ force = false, resume = false } = {}) {
    const socket = ws;
    // Runtime.addBinding applies to future execution contexts as well.
    // Re-rendering the panel must not register another bridge.
    if (boundSocket !== socket) {
      await sendCdp('Runtime.enable');
      if (stopped || socket !== ws) return;
      const registered = await sendCdp('Runtime.addBinding', { name: '__crossmemCdpCall' });
      if (stopped || socket !== ws) return;
      if (registered?.error) throw Error('Desktop bridge registration failed');
      boundSocket = socket;
    }
    if (!force) {
      const check = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(window.__crossmemCodexTopbarAlive && window.__crossmemCodexBundleSig === ${JSON.stringify(lastBundleHash)} && typeof window.__crossmemCodexTopbarCleanup === "function")`,
      });
      if (stopped || socket !== ws) return;
      if (check?.result?.result?.value === true) {
        // After a socket/daemon reconnect the page can still be mounted.
        // Re-bind the current subscriptions without remounting its UI.
        if (resume) await sendCdp('Runtime.evaluate', { expression: 'window.__crossmemCdpResume?.()' });
        return { alreadyMounted: true };
      }
    }
    const evalRes = await sendCdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `${bundleCode}\nBoolean(document.getElementById("crossmem-codex-topbar-host"))`,
    });
    if (evalRes?.result?.exceptionDetails) {
      throw Object.assign(new Error(evalRes.result.exceptionDetails.text || 'Injection runtime exception'),
        { mountFailed: true });
    }
    overviewStats.mounts++;
    log(force ? '[CrossMem Codex Topbar] Hot-reinjected updated Topbar live without restarting Codex.' : '[CrossMem Codex Topbar] Injected cleanly into Codex titlebar.');
    return { alreadyMounted: false, mounted: Boolean(evalRes?.result?.result?.value) };
  }

  // Observe the two directories rather than stat'ing every UI source on an
  // interval. Directory watches survive atomic replacements by an editor.
  let watchedNames = new Map();
  function watchBundleFiles(builder = activeBuilder) {
    const directories = new Map();
    for (const file of builder.files) {
      const dir = path.dirname(path.join(__dirname, file));
      if (!directories.has(dir)) directories.set(dir, new Set());
      directories.get(dir).add(path.basename(file));
    }
    watchedNames = directories;
    for (const [dir, watcher] of bundleWatches) {
      if (directories.has(dir)) continue;
      watcher.close();
      bundleWatches.delete(dir);
    }
    for (const dir of directories.keys()) {
      if (bundleWatches.has(dir)) continue;
      try {
        const watcher = fs.watch(dir, { persistent: false }, (event, name) => {
          if (stopped) return;
          if (dir === __dirname && event === 'rename' && name === 'ui') {
            const subdir = path.join(dir, name);
            bundleWatches.get(subdir)?.close();
            bundleWatches.delete(subdir);
          } else if (name && !watchedNames.get(dir)?.has(name)) return;
          clearTimeout(bundleTimer);
          bundleTimer = setTimeout(() => { void hotReloadIfBundleChanged(); }, 220);
          bundleTimer.unref?.();
        });
        bundleWatches.set(dir, watcher);
        watcher.once('error', () => {
          watcher.close();
          if (bundleWatches.get(dir) === watcher) bundleWatches.delete(dir);
          log('[CrossMem] Could not watch UI sources. Will retry on the next attachment.');
        });
      } catch {
        log('[CrossMem] UI source directory unavailable. Will retry on the next attachment.');
      }
    }
  }

  async function hotReloadIfBundleChanged(forceReload = false) {
    if (stopped || !ws || ws.readyState !== WebSocket.OPEN) return;
    if (refreshTask) {
      refreshQueued = true;
      return refreshTask;
    }
    refreshTask = (async () => {
      do {
        refreshQueued = false;
        const socket = ws;
        try {
          const builder = widgetBuilder();
          // Subscribe before reading the files. A staged upgrade may still
          // be writing a newly declared view or stylesheet.
          watchBundleFiles(builder);
          const curSig = widgetStamp(builder);
          if (curSig === lastFileSig && !forceReload) break;
          await refreshHostWidgetI18n();
          if (stopped || socket !== ws) return;
          const { hash, code } = prepareCdpBundle(curSig);
          if (forceReload || hash !== lastBundleHash) {
            const previous = bundleCode;
            bundleCode = code;
            try {
              await injectIntoCurrentPage({ force: true });
              if (stopped || socket !== ws) { bundleCode = previous; return; }
              lastBundleHash = hash;
            } catch (err) {
              bundleCode = previous;
              // Restore once after a confirmed renderer exception, never on
              // a timeout or disconnect where the outcome is ambiguous.
              if (err?.mountFailed && previous && previous !== code && !stopped && socket === ws) {
                await injectIntoCurrentPage({ force: true });
              }
              throw err;
            }
          }
          lastFileSig = curSig;
        } catch { log('[CrossMem] Could not apply UI update. Waiting for the next change.'); }
        forceReload = false;
      } while (refreshQueued && !stopped);
    })();
    try { await refreshTask; } finally { refreshTask = null; }
  }

  const bridge = createCrossmemHostBridge({
    hostSource,
    db: opts.db,
    dbPath: opts.dbPath,
    disableAutoUpdate: true, // The attachment or its Core already owns this check.
    onUpdated: () => {
      setTimeout(() => { void hotReloadIfBundleChanged(true); }, 300);
    },
  });

  async function connectOnce() {
    const found = await probeCodexCdp(port);
    if (stopped || !found?.page?.webSocketDebuggerUrl) return false;
    if (ws && ws.readyState <= WebSocket.OPEN) return true;

    contextStreams?.clear();
    const socket = ws = new WebSocket(found.page.webSocketDebuggerUrl);
    const socketPending = pending = new Map();
    const seenRequests = new Map();
    let pageChangeTimer;
    const streams = contextStreams = createCdpContextStreams(
      bridge,
      params => sendCdp('Runtime.evaluate', params),
      data => {
        cdpDelivered++;
        if (data.contextUsage?.hasExactTokens) contextReplies++;
      },
    );
    socket.addEventListener('close', () => {
      streams.clear();
      clearTimeout(pageChangeTimer);
      seenRequests.clear();
      for (const finish of socketPending.values()) finish({ error: { message: 'CDP socket closed' } });
      socketPending.clear();
      if (ws === socket) {
        ws = null;
        scheduleReconnect();
      }
    });
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', (e) => reject(new Error(e?.message || 'WS connect failed')), { once: true });
    });
    if (socket !== ws || stopped) return false;
    socket.addEventListener('message', async (ev) => {
      if (socket !== ws || stopped) return;
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const fn = pending.get(msg.id);
        pending.delete(msg.id);
        fn(msg);
        return;
      }
      if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__crossmemCdpCall') {
        let req;
        try { req = JSON.parse(String(msg.params.payload || '{}')); } catch { return; }
        const contextId = msg.params.executionContextId;
        // Handle stream controls in socket order, before a possible page
        // teardown. They have no pending RPC or asynchronous acknowledgement.
        if (!req || streams.handle(contextId, req)) return;
        const isOverview = req.method === 'getOverview';
        // Old panels left focus listeners behind when hot-reloaded. Their
        // private cm_N callback maps no longer exist in the current resolver.
        // Reject those calls before any DB work or large CDP reply.
        if (typeof req.id !== 'string' || !/^cm_v2_[1-9]\d*$/.test(req.id)) {
          if (isOverview) { overviewStats.obsolete++; observeBridgeHealth(); }
          return;
        }
        // IDs increase for the lifetime of this document, even on hot reload.
        // CDP binding events arrive in socket order.
        const seq = Number(req.id.slice(6));
        if (!Number.isSafeInteger(seq) || seq <= (seenRequests.get(contextId) || 0)) {
          if (isOverview) { overviewStats.duplicates++; observeBridgeHealth(); }
          return;
        }
        seenRequests.set(contextId, seq);
        const receivedAt = Date.now();
        if (isOverview) { overviewStats.received++; overviewStats.inFlight++; observeBridgeHealth(); }
        setImmediate(async () => {
          let ok = true;
          let result;
          try {
            const historySync = req.method === 'historySync';
            const compactProgress = req.method === 'compactAnalyze' ? progress => {
              if (socket !== ws || stopped) return;
              void sendCdp('Runtime.evaluate', {
                contextId, expression: `window.__crossmemCdpProgress?.(${JSON.stringify(req.id)}, ${JSON.stringify(progress)})`,
              }).catch(() => {});
            } : undefined;
            result = await bridge.handle(req.method, req.params || {}, isOverview || historySync ? uid => {
              if (socket !== ws || stopped) return;
              void sendCdp('Runtime.evaluate', {
                contextId, expression: historySync ? 'window.__crossmemCdpHistoryChanged?.()'
                  : `window.__crossmemCdpIndexed?.(${JSON.stringify(uid)})`,
              }).catch(() => {});
            } : compactProgress);
          } catch (err) {
            ok = false;
            result = { ok: false, error: String(err?.message || err) };
          }
          if (isOverview) {
            overviewStats.lastComputeMs = Date.now() - receivedAt;
            if (!ok) overviewStats.errors++;
          }
          let delivered = false;
          try {
            if (socket !== ws || stopped) return;
            const reply = await sendCdp('Runtime.evaluate', {
              contextId, returnByValue: true,
              expression: `window.__crossmemCdpResolve && window.__crossmemCdpResolve(${JSON.stringify(req.id)}, ${ok ? 'true' : 'false'}, ${JSON.stringify(result)})`,
            });
            if (reply?.error || reply?.result?.exceptionDetails) {
              if (isOverview) overviewStats.rejected++;
              log('[CrossMem] Desktop reply rejected by the originating view.');
            }
            else {
              const value = reply?.result?.result?.value;
              if ((isOverview || req.method === 'getDiagnostics') && ['responding','busy-control','idle','unknown'].includes(value?.compactGuard)) {
                if (['unknown','disabled','registered','registered-busy','no-surface','different-thread','no-group',
                    'no-action','ambiguous','unverified'].includes(value.compactAction)) {
                  overviewStats.compactAction = value.compactAction;
                }
                overviewStats.compactGuardAtCheck = value.compactGuard;
              }
              const ack = value?.layout ?? value;
              delivered = ack !== false && ack != null;
              if (isOverview && !delivered) overviewStats.stale++;
              // The initial overview ack precedes the first render. Later
              // completions reflect the last committed mount, with no polling.
              if (['full', 'compact', 'hidden'].includes(ack?.mode)) {
                overviewStats.quotaHost = ack.mode === 'hidden' ? 'unmounted' : 'mounted';
                overviewStats.quotaMode = ack.mode;
                overviewStats.quotaGapPx = Number.isFinite(ack.gap) ? ack.gap : null;
              } else if (ack === 'mounted' || ack === 'unmounted') {
                overviewStats.quotaHost = ack;
                overviewStats.quotaMode = 'unknown';
                overviewStats.quotaGapPx = null;
              }
              if (req.method === 'getContextUsage' && result?.contextUsage?.hasExactTokens) contextReplies++;
            }
          } catch (error) {
            if (isOverview && /CDP timeout/.test(String(error?.message))) overviewStats.timeouts++;
            log('[CrossMem] Desktop reply could not be delivered.');
          }
          finally {
            if (isOverview) {
              overviewStats.inFlight--;
              overviewStats[delivered ? 'delivered' : 'lost']++;
              overviewStats.lastMs = Date.now() - receivedAt;
              overviewStats.maxMs = Math.max(overviewStats.maxMs, overviewStats.lastMs);
              observeBridgeHealth();
            }
          }
        });
      } else if (msg.method === 'Runtime.executionContextDestroyed') {
        seenRequests.delete(msg.params?.executionContextId);
        streams.clear(msg.params?.executionContextId);
      } else if (msg.method === 'Runtime.executionContextsCleared') {
        seenRequests.clear();
        streams.clear();
      } else if (msg.method === 'Runtime.executionContextCreated' && boundSocket === socket && msg.params?.context?.auxData?.isDefault) {
        clearTimeout(pageChangeTimer);
        pageChangeTimer = setTimeout(() => { if (!stopped && socket === ws) injectIntoCurrentPage().catch(() => {}); }, 600);
      }
    });

    try { await injectIntoCurrentPage({ resume: true }); }
    catch (error) {
      streams.clear();
      try { socket.close(); } catch {}
      throw error;
    }
    return true;
  }

  const connected = await connectOnce().catch(error => {
    contextStreams?.clear();
    bridge.close();
    releaseBridgeLock();
    throw error;
  });
  if (!connected) {
    bridge.close();
    releaseBridgeLock();
    return { ok: false, error: `Codex CDP endpoint not reachable on 127.0.0.1:${port}` };
  }

  attached = true;
  watchBundleFiles();
  void hotReloadIfBundleChanged();
  if (!ws) scheduleReconnect();

  // The renderer repairs its own header via MutationObserver. CDP announces
  // page replacement via executionContextCreated. Only a lost transport needs
  // a delayed reconnect, and at most one connect attempt can be outstanding.
  function scheduleReconnect() {
    if (stopped || !attached || reconnectTimer || reconnecting || ws) return;
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (stopped || ws) return;
      reconnecting = true;
      let ok = false;
      try { ok = await connectOnce(); }
      catch { try { ws?.close(); } catch {} }
      finally { reconnecting = false; }
      if (stopped) return;
      if (ok && ws?.readyState === WebSocket.OPEN) {
        missedReconnects = 0;
        watchBundleFiles();
        void hotReloadIfBundleChanged();
        return;
      }
      missedReconnects++;
      if (opts.exitWhenClosed) {
        stop();
        opts.onExit?.();
      } else if (typeof opts.onDisconnected === 'function' && missedReconnects >= maxMissedReconnects) {
        stop();
        opts.onDisconnected();
      } else scheduleReconnect();
    }, 4000);
    reconnectTimer.unref?.();
  }

  // Background GitHub auto-updater inside the launcher: if CrossMem updates (e.g. selector fix after a Codex update),
  // automatically hot-reinjects the fresh Topbar live without restarting Codex!
  const runBgAutoUpdate = async () => {
    if (stopped || process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
    try {
      const cfg = loadConfig();
      if (cfg?.ui?.autoUpdate === false) return;
      const st = await checkCrossmemUpdate(cfg);
      if (st?.ok && st.updateAvailable) {
        const applied = await applyCrossmemUpdate(cfg);
        if (applied?.applied) {
          log(`[CrossMem AutoUpdate] Updated to v${applied.currentVersion} — hot-reinjecting Codex Topbar...`);
          await hotReloadIfBundleChanged(true);
        }
      }
    } catch {}
  };
  if (opts.disableAutoUpdate !== true) {
    initialUpdateTimer = setTimeout(() => { void runBgAutoUpdate(); }, 20_000);
    initialUpdateTimer.unref?.();
    updateTimer = setInterval(() => { void runBgAutoUpdate(); }, 60 * 60_000);
    updateTimer.unref?.();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(healthTimer);
    clearTimeout(reconnectTimer);
    clearTimeout(bundleTimer);
    for (const watcher of bundleWatches.values()) watcher.close();
    bundleWatches.clear();
    if (initialUpdateTimer) clearTimeout(initialUpdateTimer);
    if (updateTimer) clearInterval(updateTimer);
    contextStreams?.clear();
    try { ws?.close(); } catch {}
    bridge.close();
    releaseBridgeLock();
  }

  return {
    ok: true,
    port,
    stop,
    isConnected: () => Boolean(!stopped && ws && ws.readyState === WebSocket.OPEN),
    getContextReplies: () => contextReplies,
    getOverviewStats: () => ({ ...overviewStats }),
    getContextStreamStats: () => ({ cdpClients: contextStreams?.size ?? 0, cdpDelivered }),
    notifyChronicle: () => {
      if (!stopped && ws?.readyState === WebSocket.OPEN) {
        void sendCdp('Runtime.evaluate', { expression: 'window.__crossmemCdpChronicleChanged?.()' }).catch(() => {});
      }
    },
    hotReload: () => hotReloadIfBundleChanged(true),
  };
}

/**
 * Zero-Patch Codex Desktop Launcher:
 * Starts official MS Store / macOS Codex with `--remote-debugging-port` (never modifying WindowsApps or app.asar!)
 * and attaches CrossMem's 1-in-1 Topbar + Floating Popover.
 */
export async function launchCodexWithTopbar(opts = {}) {
  const port = Number(opts.port) || DEFAULT_CODEX_CDP_PORT;
  const log = typeof opts.log === 'function' ? opts.log : console.log;

  // 1. If Codex already has CDP open on `port`, restore from tray / focus and attach immediately!
  const existing = await probeCodexCdp(port);
  if (existing) {
    if (!opts.attachOnly && !opts.launchedByClient) {
      await activateCodexDesktopWindow({ port, userDataDir: opts.userDataDir || '' });
    }
    log(`[CrossMem] Found running Codex CDP on 127.0.0.1:${port} — attaching Topbar...`);
    return attachCodexCdpTopbar({ ...opts, port, log });
  }

  if (opts.attachOnly) {
    return { ok: false, error: `No Codex CDP endpoint on 127.0.0.1:${port}. Launch Codex via "crossmem launch codex".` };
  }

  const appInfo = discoverCodexDesktopApp();
  if (!appInfo.found) {
    return { ok: false, error: `Codex Desktop not found (${appInfo.reason || 'unknown'}).` };
  }

  // Single-instance check on Windows: skip when client already kicked off the fresh Codex window in parallel!
  if (!opts.launchedByClient && process.platform === 'win32' && !opts.userDataDir && isCodexGuiRunningWindows()) {
    if (opts.restart) {
      log('[CrossMem] Closing existing non-CDP Codex window so it can relaunch with CrossMem Topbar...');
      try {
        execFileSync('powershell.exe', [
          ...BACKGROUND_PS_ARGS, '-Command',
          'Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "*OpenAI.Codex*\\app\\ChatGPT.exe" } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }',
        ], { windowsHide: true, timeout: 5000 });
        const killDeadline = Date.now() + 1800;
        while (Date.now() < killDeadline && isCodexGuiRunningWindows()) {
          await new Promise((r) => setTimeout(r, 120));
        }
      } catch {}
    } else {
      return {
        ok: false,
        needsRestart: true,
        error: 'Codex Desktop is already running without CDP debug port. Close Codex first or re-run with `--restart`.',
      };
    }
  }

  // Graceful macOS single-instance restart when regular Codex.app / ChatGPT.app is already running without CDP
  if (!opts.launchedByClient && process.platform === 'darwin' && opts.restart) {
    try {
      const macProcName = path.basename(appInfo?.exePath || '') || 'Codex';
      const macAppName = (appInfo?.appPath ? path.basename(appInfo.appPath, '.app') : macProcName).replace(/[\\"]/g, '') || 'Codex';
      const macRunning = (() => {
        try { execFileSync('pgrep', ['-x', macProcName], { stdio: 'ignore', timeout: 2000 }); return true; } catch { return false; }
      })();
      if (macRunning) {
        log(`[CrossMem] Gracefully closing existing non-CDP ${macAppName}.app so it can relaunch with CrossMem Topbar...`);
        try { execFileSync('osascript', ['-e', `tell application "${macAppName}" to quit`], { stdio: 'ignore', timeout: 4000 }); } catch {}
        const quitDeadline = Date.now() + 2600;
        while (Date.now() < quitDeadline) {
          try { execFileSync('pgrep', ['-x', macProcName], { stdio: 'ignore', timeout: 1000 }); } catch { break; }
          await new Promise((r) => setTimeout(r, 150));
        }
      }
    } catch {}
  }

  if (!opts.launchedByClient && (appInfo.platform === 'win32-msix' || appInfo.platform === 'win32-exe')) {
    spawnCodexMsixSilent({ appInfo, port, userDataDir: opts.userDataDir || '' });
  } else if (!opts.launchedByClient && appInfo.platform === 'darwin') {
    const child = spawn('open', ['-a', appInfo.appPath, '--args', `--remote-debugging-port=${port}`, `--remote-allow-origins=http://127.0.0.1:${port}`], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } else if (!opts.launchedByClient && appInfo.platform === 'linux' && appInfo.exePath) {
    const child = spawn(appInfo.exePath, [`--remote-debugging-port=${port}`, `--remote-allow-origins=http://127.0.0.1:${port}`], {
      detached: true,
      stdio: 'ignore',
      env: buildScrubbedCodexEnv(opts.userDataDir || ''),
    });
    child.unref();
  }

  // Wait up to 40s for CDP target to appear (exits immediately as soon as page responds, polling every 200ms)
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    const ready = await probeCodexCdp(port);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 200));
  }

  if (opts.disableCliBroker !== true) {
    startHotCliBroker().catch(() => {});
  }
  const attached = await attachCodexCdpTopbar({
    ...opts,
    port,
    log,
    exitWhenClosed: opts.exitWhenClosed !== false,
    onExit: () => {
      try { stopHotCliBroker(); } catch {}
      if (typeof opts.onExit === 'function') opts.onExit();
    },
  });
  return { ...attached, appInfo };
}

function escapePosixSingleQuote(str) {
  return `'${String(str || '').replace(/'/g, `'\\''`)}'`;
}

/**
 * Creates a native, zero-patch 1-click macOS launcher bundle `~/Applications/Codex (CrossMem).app`
 * so macOS users can launch Codex Desktop with the 1-in-1 CrossMem Topbar straight from
 * Applications, Launchpad, Spotlight (Cmd+Space), or Dock — never modifying `/Applications/Codex.app`
 * or breaking its Apple code signature.
 */
export function createMacCodexAppBundle(opts = {}) {
  const port = Math.max(1024, Math.min(65535, Number(opts.port) || DEFAULT_CODEX_CDP_PORT));
  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const nodePath = opts.nodePath || process.execPath;
  const home = opts.homedir || os.homedir();
  const appsDir = opts.appsDir || path.join(home, 'Applications');
  const appName = opts.appName || 'Codex (CrossMem).app';
  const bundleDir = path.join(appsDir, appName);
  const contentsDir = path.join(bundleDir, 'Contents');
  const macOsDir = path.join(contentsDir, 'MacOS');
  const resourcesDir = path.join(contentsDir, 'Resources');
  const execFile = path.join(macOsDir, 'CodexCrossMem');
  const plistFile = path.join(contentsDir, 'Info.plist');
  const iconTarget = path.join(resourcesDir, 'AppIcon.icns');

  // Read-only icon discovery from official Codex.app (never writes into /Applications/Codex.app)
  const sourceCandidates = [
    ...(opts.sourceAppPath ? [opts.sourceAppPath] : []),
    '/Applications/Codex.app',
    path.join(home, 'Applications', 'Codex.app'),
    '/Applications/ChatGPT.app',
    path.join(home, 'Applications', 'ChatGPT.app'),
  ];
  let sourceIconPath = '';
  for (const cand of sourceCandidates) {
    const resDir = path.join(cand, 'Contents', 'Resources');
    if (!fs.existsSync(resDir)) continue;
    for (const iconName of ['AppIcon.icns', 'Codex.icns', 'electron.icns']) {
      const p = path.join(resDir, iconName);
      if (fs.existsSync(p)) { sourceIconPath = p; break; }
    }
    if (!sourceIconPath) {
      try {
        const firstIcns = fs.readdirSync(resDir).find((f) => f.toLowerCase().endsWith('.icns'));
        if (firstIcns) sourceIconPath = path.join(resDir, firstIcns);
      } catch {}
    }
    if (sourceIconPath) break;
  }

  const plistXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>CFBundleDevelopmentRegion</key>',
    '  <string>en</string>',
    '  <key>CFBundleDisplayName</key>',
    '  <string>Codex (CrossMem)</string>',
    '  <key>CFBundleExecutable</key>',
    '  <string>CodexCrossMem</string>',
    '  <key>CFBundleIconFile</key>',
    '  <string>AppIcon</string>',
    '  <key>CFBundleIdentifier</key>',
    '  <string>dev.crossmem.codex-launcher</string>',
    '  <key>CFBundleInfoDictionaryVersion</key>',
    '  <string>6.0</string>',
    '  <key>CFBundleName</key>',
    '  <string>Codex (CrossMem)</string>',
    '  <key>CFBundlePackageType</key>',
    '  <string>APPL</string>',
    '  <key>CFBundleShortVersionString</key>',
    '  <string>1.8.3</string>',
    '  <key>CFBundleVersion</key>',
    '  <string>1.8.3</string>',
    '  <key>LSMinimumSystemVersion</key>',
    '  <string>12.0</string>',
    '  <key>LSUIElement</key>',
    '  <true/>',
    '  <key>NSHighResolutionCapable</key>',
    '  <true/>',
    '</dict>',
    '</plist>',
    '',
  ].join('\n');

  const launcherScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `PORT="\${CROSSMEM_CODEX_PORT:-${port}}"`,
    `BIN_SCRIPT=${escapePosixSingleQuote(binScript)}`,
    `SAVED_NODE=${escapePosixSingleQuote(nodePath)}`,
    'LOG_DIR="$HOME/.crossmem"',
    'LOG_FILE="$LOG_DIR/codex-launcher.log"',
    'mkdir -p "$LOG_DIR"',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.asdf/shims:$HOME/.fnm/current/bin:$PATH"',
    'NODE_BIN=""',
    'for cand in "$SAVED_NODE" "$(command -v node 2>/dev/null || true)" /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/v*/bin/node; do',
    '  if [ -n "$cand" ] && [ -x "$cand" ]; then',
    '    NODE_BIN="$cand"',
    '    break',
    '  fi',
    'done',
    'if [ -z "$NODE_BIN" ]; then',
    '  osascript -e \'display alert "CrossMem" message "Node.js (>= 22.5) was not found in PATH. Install Node.js and run: crossmem shortcut codex"\' >/dev/null 2>&1 || true',
    '  exit 1',
    'fi',
    'nohup "$NODE_BIN" "$BIN_SCRIPT" launch codex --port "$PORT" --restart >> "$LOG_FILE" 2>&1 </dev/null &',
    '',
  ].join('\n');

  let iconCopied = false;
  if (!opts.dryRun) {
    fs.mkdirSync(macOsDir, { recursive: true });
    fs.mkdirSync(resourcesDir, { recursive: true });
    fs.writeFileSync(plistFile, plistXml, 'utf8');
    fs.writeFileSync(execFile, launcherScript, { encoding: 'utf8', mode: 0o755 });
    try { fs.chmodSync(execFile, 0o755); } catch {}
    if (sourceIconPath) {
      try {
        fs.copyFileSync(sourceIconPath, iconTarget);
        iconCopied = true;
      } catch {}
    }
  }

  return {
    ok: true,
    platform: 'darwin',
    appBundlePath: bundleDir,
    executablePath: execFile,
    plistPath: plistFile,
    iconCopied,
    shortcuts: [bundleDir],
    dryRun: Boolean(opts.dryRun),
    note: 'Open from ~/Applications, Spotlight (Cmd+Space), or drag into your Dock. Original /Applications/Codex.app is never modified.',
  };
}

const CODEX_SHORTCUT_HEAL_SCHEMA = 'codex-crossmem-ico-v2';

/**
 * Resolves the highest-resolution unplated PNG or executable icon source from an installed
 * Windows Codex Desktop app (Microsoft Store MSIX or standalone `.exe`).
 */
export function resolveWindowsCodexIconAsset(appInfo) {
  const exePath = String(appInfo?.exePath || '').trim();
  if (!exePath || !fs.existsSync(exePath)) return '';
  const exeDir = path.dirname(exePath);
  const pkgRoot = path.basename(exeDir).toLowerCase() === 'app' ? path.dirname(exeDir) : exeDir;
  const assetsDir = path.join(pkgRoot, 'assets');
  const candidates = [
    path.join(assetsDir, 'Square44x44Logo.targetsize-256_altform-unplated.png'),
    path.join(assetsDir, 'Square44x44Logo.targetsize-256_altform-lightunplated.png'),
    path.join(assetsDir, 'Square44x44Logo.targetsize-256.png'),
    path.join(assetsDir, 'Square150x150Logo.scale-200.png'),
    path.join(assetsDir, 'Square150x150Logo.png'),
    exePath,
  ];
  for (const cand of candidates) {
    try {
      if (cand && fs.existsSync(cand)) return cand;
    } catch {}
  }
  return exePath;
}

/**
 * Builds and persists a permanent multi-DPI (`256, 64, 48, 32, 16` px) branded `.ico` file inside
 * `~/.crossmem/icons/codex-crossmem.ico` (dark squircle + Codex blossom + emerald CrossMem 3-layer badge).
 * Because this path lives outside `WindowsApps\OpenAI.Codex_<version>_...`, Microsoft Store updates
 * can never invalidate `IconLocation` or turn pinned taskbar/desktop shortcuts into blank white icons.
 */
export function ensureWindowsCodexCrossmemIcon(appInfo, opts = {}) {
  if ((opts.platform || process.platform) !== 'win32') return '';
  const homeDir = opts.homeDir || getPaths().home;
  const iconsDir = opts.iconsDir || path.join(homeDir, 'icons');
  const icoPath = opts.icoPath || path.join(iconsDir, 'codex-crossmem.ico');
  try {
    if (!opts.forceRebuildIcon && fs.existsSync(icoPath) && fs.statSync(icoPath).size >= 2048) {
      return icoPath;
    }
  } catch {}
  if (opts.dryRun) return icoPath;

  try {
    fs.mkdirSync(path.dirname(icoPath), { recursive: true });
  } catch {}

  const srcAsset = opts.sourceAssetPath || resolveWindowsCodexIconAsset(appInfo);
  const tmpIco = `${icoPath}.tmp-${process.pid}`;
  const psLines = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Drawing',
    `$srcPath = '${String(srcAsset || '').replace(/'/g, "''")}'`,
    `$outIco = '${String(tmpIco).replace(/'/g, "''")}'`,
    'function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {',
    '  $gp = New-Object System.Drawing.Drawing2D.GraphicsPath',
    '  $d = [float]($r * 2.0)',
    '  $gp.AddArc($x, $y, $d, $d, 180, 90)',
    '  $gp.AddArc($x + $w - $d, $y, $d, $d, 270, 90)',
    '  $gp.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)',
    '  $gp.AddArc($x, $y + $h - $d, $d, $d, 90, 90)',
    '  $gp.CloseFigure()',
    '  return $gp',
    '}',
    '$master = New-Object System.Drawing.Bitmap(256, 256, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)',
    '$g = [System.Drawing.Graphics]::FromImage($master)',
    '$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias',
    '$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '$g.Clear([System.Drawing.Color]::Transparent)',
    '$bgPath = New-RoundedRectPath 10 10 236 236 56',
    '$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(',
    '  (New-Object System.Drawing.PointF(10, 10)),',
    '  (New-Object System.Drawing.PointF(246, 246)),',
    '  [System.Drawing.Color]::FromArgb(255, 24, 30, 42),',
    '  [System.Drawing.Color]::FromArgb(255, 13, 17, 24)',
    ')',
    '$g.FillPath($bgBrush, $bgPath)',
    '$borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(52, 255, 255, 255), 3.0)',
    '$g.DrawPath($borderPen, $bgPath)',
    '$drewLogo = $false',
    'if ($srcPath -and (Test-Path $srcPath)) {',
    '  try {',
    '    if ($srcPath.ToLower().EndsWith(".png")) {',
    '      $srcImg = [System.Drawing.Image]::FromFile($srcPath)',
    '      $g.DrawImage($srcImg, 38, 38, 172, 172)',
    '      $srcImg.Dispose()',
    '      $drewLogo = $true',
    '    } else {',
    '      $extIco = [System.Drawing.Icon]::ExtractAssociatedIcon($srcPath)',
    '      if ($extIco) {',
    '        $srcBmp = $extIco.ToBitmap()',
    '        $g.DrawImage($srcBmp, 44, 44, 164, 164)',
    '        $srcBmp.Dispose()',
    '        $extIco.Dispose()',
    '        $drewLogo = $true',
    '      }',
    '    }',
    '  } catch {}',
    '}',
    'if (-not $drewLogo) {',
    '  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 255, 255, 255), 14.0)',
    '  $g.DrawEllipse($ringPen, 62, 62, 124, 124)',
    '  $ringPen.Dispose()',
    '}',
    '[float]$bx = 140.0; [float]$by = 140.0; [float]$bs = 108.0; [float]$br = 28.0',
    '$shadowPath = New-RoundedRectPath ($bx - 5.0) ($by - 5.0) ($bs + 10.0) ($bs + 10.0) ($br + 4.0)',
    '$shadowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(225, 10, 14, 20))',
    '$g.FillPath($shadowBrush, $shadowPath)',
    '$badgePath = New-RoundedRectPath $bx $by $bs $bs $br',
    '$badgeBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(',
    '  (New-Object System.Drawing.PointF($bx, $by)),',
    '  (New-Object System.Drawing.PointF(($bx + $bs), ($by + $bs))),',
    '  [System.Drawing.Color]::FromArgb(255, 16, 185, 129),',
    '  [System.Drawing.Color]::FromArgb(255, 5, 150, 105)',
    ')',
    '$g.FillPath($badgeBrush, $badgePath)',
    '$badgePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 255, 255, 255), 2.5)',
    '$g.DrawPath($badgePen, $badgePath)',
    '[float]$cx = $bx + ($bs / 2.0)',
    '$layerPen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 5.5)',
    '$layerPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round',
    '$layerPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round',
    '$layerPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round',
    '[float]$topCy = $by + 37.0; [float]$rx = 26.0; [float]$ry = 12.5',
    '$topPts = [System.Drawing.PointF[]]@(',
    '  (New-Object System.Drawing.PointF($cx, ($topCy - $ry))),',
    '  (New-Object System.Drawing.PointF(($cx + $rx), $topCy)),',
    '  (New-Object System.Drawing.PointF($cx, ($topCy + $ry))),',
    '  (New-Object System.Drawing.PointF(($cx - $rx), $topCy))',
    ')',
    '$fillWhite = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(52, 255, 255, 255))',
    '$g.FillPolygon($fillWhite, $topPts)',
    '$g.DrawPolygon($layerPen, $topPts)',
    'foreach ($ly in @(($by + 55.0), ($by + 72.0))) {',
    '  $pts = [System.Drawing.PointF[]]@(',
    '    (New-Object System.Drawing.PointF(($cx - $rx), [float]$ly)),',
    '    (New-Object System.Drawing.PointF($cx, ([float]$ly + $ry))),',
    '    (New-Object System.Drawing.PointF(($cx + $rx), [float]$ly))',
    '  )',
    '  $g.DrawLines($layerPen, $pts)',
    '}',
    '$sizes = @(256, 64, 48, 32, 16)',
    '$pngFrames = New-Object System.Collections.Generic.List[byte[]]',
    'foreach ($sz in $sizes) {',
    '  $frame = New-Object System.Drawing.Bitmap($sz, $sz, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)',
    '  $fg = [System.Drawing.Graphics]::FromImage($frame)',
    '  $fg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias',
    '  $fg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '  $fg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '  $fg.Clear([System.Drawing.Color]::Transparent)',
    '  $fg.DrawImage($master, 0, 0, $sz, $sz)',
    '  $fg.Dispose()',
    '  $msFrame = New-Object System.IO.MemoryStream',
    '  $frame.Save($msFrame, [System.Drawing.Imaging.ImageFormat]::Png)',
    '  $pngFrames.Add($msFrame.ToArray())',
    '  $msFrame.Dispose()',
    '  $frame.Dispose()',
    '}',
    '$g.Dispose(); $master.Dispose()',
    '$icoStream = New-Object System.IO.MemoryStream',
    '$bw = New-Object System.IO.BinaryWriter($icoStream)',
    '$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)',
    '$offset = 6 + (16 * $sizes.Count)',
    'for ($i = 0; $i -lt $sizes.Count; $i++) {',
    '  $sz = $sizes[$i]; $bytes = $pngFrames[$i]',
    '  $dimByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }',
    '  $bw.Write($dimByte); $bw.Write($dimByte); $bw.Write([byte]0); $bw.Write([byte]0)',
    '  $bw.Write([uint16]1); $bw.Write([uint16]32)',
    '  $bw.Write([uint32]$bytes.Length); $bw.Write([uint32]$offset)',
    '  $offset += $bytes.Length',
    '}',
    'for ($i = 0; $i -lt $sizes.Count; $i++) { $bw.Write($pngFrames[$i]) }',
    '$bw.Flush()',
    '[System.IO.File]::WriteAllBytes($outIco, $icoStream.ToArray())',
    '$bw.Dispose(); $icoStream.Dispose()',
  ];
  try {
    const encoded = Buffer.from(psLines.join('\n'), 'utf16le').toString('base64');
    execFileSync('powershell.exe', [...BACKGROUND_PS_ARGS, '-EncodedCommand', encoded], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: 12000,
    });
    if (fs.existsSync(tmpIco) && fs.statSync(tmpIco).size >= 2048) {
      fs.renameSync(tmpIco, icoPath);
      return icoPath;
    }
  } catch {}
  try { if (fs.existsSync(tmpIco)) fs.unlinkSync(tmpIco); } catch {}
  return fs.existsSync(icoPath) ? icoPath : '';
}

/**
 * Creates a clean 1-click `Codex (CrossMem)` launcher:
 * - Windows: Desktop & Start Menu `.lnk` shortcuts (+ updates pinned Taskbar `.lnk` if already pinned)
 *   using a permanent multi-DPI `~/.crossmem/icons/codex-crossmem.ico` so Store MSIX updates never turn it white.
 * - macOS: Native `~/Applications/Codex (CrossMem).app` bundle (Spotlight/Applications/Dock, zero Codex.app edits).
 */
export function createCodexDesktopShortcut(opts = {}) {
  const effectivePlatform = opts.platform || process.platform;
  if (effectivePlatform === 'darwin') {
    return createMacCodexAppBundle(opts);
  }
  if (effectivePlatform !== 'win32') {
    return {
      ok: true,
      platform: effectivePlatform,
      command: `node "${opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js')}" launch codex --restart`,
      note: 'Run this command to launch Codex with CrossMem Topbar.',
    };
  }
  const port = Number(opts.port) || DEFAULT_CODEX_CDP_PORT;
  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const paths = getPaths();
  const locksDir = opts.locksDir || paths.locksDir;
  const homeDir = opts.homeDir || paths.home;
  fs.mkdirSync(locksDir, { recursive: true });
  const vbsPath = path.join(locksDir, 'launch-codex-crossmem.vbs');
  const nodeExe = process.execPath;
  const vbsBody = [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.Run """${nodeExe}"" ""${binScript}"" launch codex --port ${port} --restart", 0, False`,
    '',
  ].join('\r\n');
  fs.writeFileSync(vbsPath, vbsBody, 'utf8');

  const appInfo = typeof opts.appInfo === 'object' && opts.appInfo ? opts.appInfo : discoverCodexDesktopApp();
  const permanentIco = ensureWindowsCodexCrossmemIcon(appInfo, {
    platform: effectivePlatform,
    homeDir,
    icoPath: opts.icoPath,
    forceRebuildIcon: Boolean(opts.forceRebuildIcon),
    dryRun: Boolean(opts.dryRun),
  });
  const iconLoc = permanentIco && (opts.dryRun || fs.existsSync(permanentIco))
    ? `${permanentIco},0`
    : (appInfo?.exePath && fs.existsSync(appInfo.exePath) ? `${appInfo.exePath},0` : '');
  const msixAumid = (appInfo?.platform === 'win32-msix' && appInfo?.packageFamilyName)
    ? `${appInfo.packageFamilyName}!${appInfo.appId || 'App'}`
    : '';
  const updateExistingOnly = Boolean(opts.updateExistingOnly);
  const created = [];
  let iconRefreshed = false;
  if (!opts.dryRun) {
    // Resolve the REAL Windows Desktop (`[Environment]::GetFolderPath('Desktop')`), Start Menu,
    // and existing User Pinned TaskBar `.lnk` inside PowerShell so OneDrive-redirected & localized
    // Desktops (e.g. `OneDrive\Рабочий стол`, `OneDrive\桌面`) ALWAYS stay crisp!
    const deskExpr = opts.desktopDir
      ? `'${String(opts.desktopDir).replace(/'/g, "''")}'`
      : '[Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)';
    const progsExpr = opts.programsDir
      ? `'${String(opts.programsDir).replace(/'/g, "''")}'`
      : '[Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)';
    const tbDirExpr = opts.taskbarPinnedDir
      ? `'${String(opts.taskbarPinnedDir).replace(/'/g, "''")}'`
      : '(Join-Path $env:APPDATA "Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar")';
    const psLines = [
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
      '$ws = New-Object -ComObject WScript.Shell',
      `$deskDir = ${deskExpr}`,
      `$progsDir = ${progsExpr}`,
      `$tbDir = ${tbDirExpr}`,
      `$updateOnly = $${updateExistingOnly ? 'true' : 'false'}`,
      '$targets = @()',
      'if ($deskDir) {',
      '  $deskLnk = Join-Path $deskDir "Codex (CrossMem).lnk"',
      '  if (-not $updateOnly -or (Test-Path $deskLnk)) { $targets += $deskLnk }',
      '}',
      'if ($progsDir) {',
      '  $smLnk = Join-Path $progsDir "Codex (CrossMem).lnk"',
      '  if (-not $updateOnly -or (Test-Path $smLnk)) { $targets += $smLnk }',
      '}',
      'if ($tbDir) {',
      '  $tbLnk = Join-Path $tbDir "Codex (CrossMem).lnk"',
      '  if (Test-Path $tbLnk) { $targets += $tbLnk }',
      '}',
      `$desiredIcon = '${iconLoc.replace(/'/g, "''")}'`,
      `$aumid = '${msixAumid.replace(/'/g, "''")}'`,
      '$iconChanged = $false',
      '$out = @()',
      'foreach ($lnk in $targets) {',
      '  try {',
      '    $existed = Test-Path $lnk',
      '    $dir = Split-Path -Parent $lnk',
      '    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }',
      '    $s = $ws.CreateShortcut($lnk)',
      '    $prevIcon = [string]$s.IconLocation',
      "    $s.TargetPath = 'wscript.exe'",
      `    $s.Arguments = '"${vbsPath.replace(/'/g, "''")}"'`,
      `    $s.WorkingDirectory = '${REPO_ROOT.replace(/'/g, "''")}'`,
      "    $s.Description = 'Launch Codex Desktop with CrossMem 1-in-1 Topbar'",
      '    if ($desiredIcon) {',
      '      if (-not $existed -or $prevIcon -ne $desiredIcon) { $iconChanged = $true }',
      '      $s.IconLocation = $desiredIcon',
      '    }',
      '    $s.Save()',
      '    $out += $lnk',
      '  } catch {}',
      '}',
      'if ($aumid -and $out.Count -gt 0) {',
      '  try {',
      '    Add-Type -TypeDefinition @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class CmLnkAumid {',
      '  [StructLayout(LayoutKind.Sequential, Pack = 4)]',
      '  public struct PROPERTYKEY { public Guid fmtid; public uint pid; }',
      '  [StructLayout(LayoutKind.Explicit, Size = 24)]',
      '  public struct PROPVARIANT {',
      '    [FieldOffset(0)] public ushort vt;',
      '    [FieldOffset(8)] public IntPtr pszVal;',
      '  }',
      '  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
      '  public interface IPropertyStore {',
      '    int GetCount(out uint cProps);',
      '    int GetAt(uint iProp, out PROPERTYKEY pkey);',
      '    int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);',
      '    int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);',
      '    int Commit();',
      '  }',
      '  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
      '  public static extern int SHGetPropertyStoreFromParsingName(string pszPath, IntPtr pbc, int flags, ref Guid riid, out IPropertyStore ppv);',
      '  [DllImport("ole32.dll")]',
      '  public static extern int PropVariantClear(ref PROPVARIANT pvar);',
      '  [DllImport("shell32.dll")]',
      '  public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);',
      '  public static bool SetAumid(string lnkPath, string val) {',
      '    Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");',
      '    IPropertyStore store;',
      '    if (SHGetPropertyStoreFromParsingName(lnkPath, IntPtr.Zero, 2, ref iid, out store) != 0 || store == null) return false;',
      '    PROPERTYKEY pk = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };',
      '    PROPVARIANT pv = new PROPVARIANT { vt = 31, pszVal = Marshal.StringToCoTaskMemUni(val) };',
      '    int hr = store.SetValue(ref pk, ref pv);',
      '    if (hr == 0) hr = store.Commit();',
      '    PropVariantClear(ref pv);',
      '    return hr == 0;',
      '  }',
      '  public static void NotifyShell() {',
      '    SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);',
      '  }',
      '}',
      '"@ -ErrorAction SilentlyContinue',
      '    if ("CmLnkAumid" -as [type]) {',
      '      foreach ($lnk in $out) {',
      '        try { [void][CmLnkAumid]::SetAumid($lnk, $aumid) } catch {}',
      '      }',
      '    }',
      '  } catch {}',
      '}',
      `if ($iconChanged -or $${opts.refreshShellCache ? 'true' : 'false'}) {`,
      '  try {',
      '    if (-not ("CmLnkAumid" -as [type])) {',
      '      Add-Type -Namespace CmShell -Name Native -MemberDefinition \'[DllImport("shell32.dll")] public static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);\' -ErrorAction SilentlyContinue',
      '      [CmShell.Native]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)',
      '    } else {',
      '      [CmLnkAumid]::NotifyShell()',
      '    }',
      '  } catch {}',
      '  try { Start-Process -FilePath "ie4uinit.exe" -ArgumentList "-show" -WindowStyle Hidden -ErrorAction SilentlyContinue | Out-Null } catch {}',
      '}',
      '@{ shortcuts = $out; iconChanged = $iconChanged } | ConvertTo-Json -Compress',
    ];
    try {
      const encoded = Buffer.from(psLines.join('\n'), 'utf16le').toString('base64');
      const rawOut = execFileSync('powershell.exe', [...BACKGROUND_PS_ARGS, '-EncodedCommand', encoded], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        timeout: 30000,
      }).trim();
      if (rawOut) {
        const parsed = JSON.parse(rawOut);
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.shortcuts) ? parsed.shortcuts : (typeof parsed === 'string' ? [parsed] : []));
        created.push(...list);
        iconRefreshed = Boolean(parsed?.iconChanged || opts.refreshShellCache);
      }
    } catch {}
    if (!created.length && !updateExistingOnly) {
      // Lightweight COM-only fallback without C# Add-Type so slow/blocked csc.exe never prevents .lnk creation.
      const fallbackLines = [
        '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
        '$ws = New-Object -ComObject WScript.Shell',
        `$deskDir = ${deskExpr}`,
        `$progsDir = ${progsExpr}`,
        `$tbDir = ${tbDirExpr}`,
        `$desiredIcon = '${iconLoc.replace(/'/g, "''")}'`,
        '$targets = @()',
        'if ($deskDir) { $targets += (Join-Path $deskDir "Codex (CrossMem).lnk") }',
        'if ($progsDir) { $targets += (Join-Path $progsDir "Codex (CrossMem).lnk") }',
        'if ($tbDir) { $tbLnk = Join-Path $tbDir "Codex (CrossMem).lnk"; if (Test-Path $tbLnk) { $targets += $tbLnk } }',
        '$out = @()',
        'foreach ($lnk in $targets) {',
        '  try {',
        '    $dir = Split-Path -Parent $lnk',
        '    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }',
        '    $s = $ws.CreateShortcut($lnk)',
        "    $s.TargetPath = 'wscript.exe'",
        `    $s.Arguments = '"${vbsPath.replace(/'/g, "''")}"'`,
        `    $s.WorkingDirectory = '${REPO_ROOT.replace(/'/g, "''")}'`,
        "    $s.Description = 'Launch Codex Desktop with CrossMem 1-in-1 Topbar'",
        '    if ($desiredIcon) { $s.IconLocation = $desiredIcon }',
        '    $s.Save()',
        '    $out += $lnk',
        '  } catch {}',
        '}',
        '@{ shortcuts = $out } | ConvertTo-Json -Compress',
      ];
      try {
        const fbEncoded = Buffer.from(fallbackLines.join('\n'), 'utf16le').toString('base64');
        const fbRaw = execFileSync('powershell.exe', [...BACKGROUND_PS_ARGS, '-EncodedCommand', fbEncoded], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
          timeout: 15000,
        }).trim();
        if (fbRaw) {
          const parsed = JSON.parse(fbRaw);
          const list = Array.isArray(parsed?.shortcuts) ? parsed.shortcuts : (typeof parsed?.shortcuts === 'string' ? [parsed.shortcuts] : []);
          created.push(...list);
        }
      } catch {}
    }
    try {
      const markerPath = path.join(locksDir, 'codex-shortcut-heal.json');
      fs.writeFileSync(markerPath, JSON.stringify({
        schema: CODEX_SHORTCUT_HEAL_SCHEMA,
        port,
        icoPath: permanentIco || '',
        iconLocation: iconLoc,
        aumid: msixAumid,
        shortcuts: created,
        updatedAt: Date.now(),
      }, null, 2) + '\n', 'utf8');
    } catch {}
  }
  return {
    ok: true,
    vbsPath,
    icoPath: permanentIco || '',
    iconLocation: iconLoc,
    aumid: msixAumid,
    iconRefreshed,
    shortcuts: created,
    dryRun: Boolean(opts.dryRun),
  };
}

/**
 * Fast, idempotent Windows shortcut self-healer (`<1ms` pure-Node check when already healed).
 * Upgrades legacy `Codex (CrossMem).lnk` shortcuts (including pinned Taskbar shortcuts) that pointed
 * to deleted `WindowsApps\OpenAI.Codex_<oldVersion>_...\app\ChatGPT.exe,0` paths onto the permanent
 * `~/.crossmem/icons/codex-crossmem.ico` icon without recreating deleted Desktop shortcuts.
 */
export function healWindowsCodexShortcutsIfNeeded(opts = {}) {
  try {
    const effectivePlatform = opts.platform || process.platform;
    if (effectivePlatform !== 'win32') {
      return { ok: true, skipped: true, reason: 'not-win32' };
    }
    const paths = getPaths();
    const homeDir = opts.homeDir || paths.home;
    const locksDir = opts.locksDir || paths.locksDir;
    const vbsPath = path.join(locksDir, 'launch-codex-crossmem.vbs');
    const icoPath = opts.icoPath || path.join(homeDir, 'icons', 'codex-crossmem.ico');
    const markerPath = path.join(locksDir, 'codex-shortcut-heal.json');

    if (!opts.force && !opts.createIfMissing && !fs.existsSync(vbsPath)) {
      return { ok: true, skipped: true, reason: 'no-launcher-installed' };
    }
    const desiredPort = Number(opts.port) || DEFAULT_CODEX_CDP_PORT;
    if (!opts.force && fs.existsSync(icoPath) && fs.existsSync(vbsPath) && fs.existsSync(markerPath)) {
      try {
        const st = fs.statSync(icoPath);
        const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
        const portOk = !marker?.port || Number(marker.port) === desiredPort;
        if (st.size >= 2048 && marker?.schema === CODEX_SHORTCUT_HEAL_SCHEMA && portOk) {
          return { ok: true, skipped: true, reason: 'already-healed', icoPath };
        }
      } catch {}
    }
    const cfg = opts.cfg || loadConfig();
    const effCodex = resolveEffectiveConfig(cfg, 'codex');
    if (effCodex?.ui?.overlayEnabled === false) {
      return { ok: true, skipped: true, reason: 'overlay-disabled' };
    }
    const appInfo = typeof opts.appInfo === 'object' && opts.appInfo ? opts.appInfo : discoverCodexDesktopApp();
    if (!appInfo?.found) {
      return { ok: true, skipped: true, reason: 'codex-desktop-not-found' };
    }
    return createCodexDesktopShortcut({
      ...opts,
      appInfo,
      homeDir,
      locksDir,
      icoPath,
      updateExistingOnly: !opts.createIfMissing,
    });
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

/**
 * Safely creates the `Codex (CrossMem)` Desktop shortcut (Windows `.lnk` / macOS `.app`)
 * whenever Codex Desktop is installed and the Codex overlay mode is enabled.
 * Never throws or modifies the original Codex Desktop installation.
 */
export function maybeCreateCodexShortcutIfDetected(opts = {}) {
  try {
    const cfg = opts.cfg || loadConfig();
    const effCodex = resolveEffectiveConfig(cfg, 'codex');
    if (effCodex?.ui?.overlayEnabled === false) {
      return { ok: true, skipped: true, reason: 'overlay-disabled' };
    }
    const appInfo = typeof opts.appInfo === 'object' ? opts.appInfo : discoverCodexDesktopApp();
    if (!appInfo?.found) {
      return { ok: true, skipped: true, reason: 'codex-desktop-not-found' };
    }
    return createCodexDesktopShortcut({
      dryRun: Boolean(opts.dryRun),
      binScript: opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js'),
      platform: opts.platform,
    });
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}
