import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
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
import {
  CURATED_CLI_MODELS,
  DEFAULT_CLI_MODELS,
  detectInstalledClis,
  getHotCliPoolStatus,
  startHotCliBroker,
  stopHotCliBroker,
} from './cli_pool.js';
import { compileCompactInstructions, extractSmartCompactPlan, prepareCompactDigest } from './compact.js';
import {
  applyProfileToAllIdes,
  getPaths,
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
  runSelfDiagnostics,
  runSelfRepair,
  submitBugReportToWorker,
} from './diagnostics.js';
import { readLiveCodexActiveRoute } from './hud.js';
import { importFromClaudeMem, importFromMarkdownDir } from './importer.js';
import { collectConfiguredKnowledgeDirs, discoverSuggestedKnowledgeDirs, indexKnowledgeDirs, mirrorChronicleToMarkdown } from './knowledge.js';
import { getMediaStats } from './media_indexer.js';
import { searchMedia } from './media.js';
import { indexAllSources } from './parsers/index.js';
import {
  linkProjectsManually,
  listCleanProjects,
  syncNativeProjectsAndAutoLinks,
  unlinkProjectsManually,
} from './projects.js';
import {
  getCustomProviderSettings,
  getGeminiUsageReport,
  getProviderStatus,
  maskApiKey,
  normalizeRoutingConfig,
  resolveTaskEngineChain,
  runAsyncCrystallizer,
  saveCustomProviderSettings,
  saveNamedConnection,
  testProviderConnection,
} from './providers.js';
import { readSessionTurns, searchMemory, searchMemoryEnhanced } from './search.js';
import {
  getVectorStatus,
  normalizeEmbeddingProvider,
  normalizeVectorProfile,
  startVectorInstallAndIndex,
  syncVectorIndex,
  uninstallVectorRuntime,
} from './vectors.js';
import { IDE_APP_KEYS, IDE_CAPABILITIES } from './ide_registry.js';
import {
  configureDesktopApps,
  detectDesktopApps,
  getAllIdeHookStatuses,
  getIdeHookStatus,
  getLastHookInjectionState,
  isAnyCrystallizerLockActive,
  probeCodexHooksVerification,
  syncAllIdeHooks,
} from './setup.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
  maybeAutoUpdateInBackground,
  readSessionContextUsage,
} from './updater.js';
import { deleteBookmark, listBookmarks, saveBookmark } from './bookmarks.js';
import { readCodexLiveQuota, readOpenCodeLiveQuota } from './quota.js';
import { renderBrowserI18nScript } from './ui_i18n.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_CODEX_CDP_PORT = 39235;
const SCRUBBED_ELECTRON_ENV = ['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ASAR', 'NODE_OPTIONS'];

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
  const defaultHost = (opts.hostSource === 'claude' || opts.hostSource === 'agy' || opts.hostSource === 'opencode')
    ? opts.hostSource
    : 'codex';
  const dbPath = opts.dbPath || getPaths().dbPath;
  const ownsDb = !opts.db;
  const db = opts.db || openDatabase(dbPath);
  let lastNativeSyncMs = 0;
  let lastQuickIndexMs = 0;
  let activeCrystallizerCount = 0;
  let cachedCliTools = null;
  let cachedCliToolsAt = 0;

  const getCachedCliTools = (force = false) => {
    const now = Date.now();
    if (!force && cachedCliTools && (now - cachedCliToolsAt) < 60_000) return cachedCliTools;
    cachedCliTools = detectInstalledClis({ fetchModels: false });
    cachedCliToolsAt = now;
    return cachedCliTools;
  };

  const getCfg = (hostIde = defaultHost) => resolveEffectiveConfig(loadConfig(), hostIde);

  const ensureNativeSynced = (cfg) => {
    const now = Date.now();
    if (now - lastNativeSyncMs < 45_000) return;
    lastNativeSyncMs = now;
    try { syncNativeProjectsAndAutoLinks(db, cfg, { skipGit: true }); } catch {}
  };

  const quickIndexHostIfNeeded = (cfg, host) => {
    if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
    const now = Date.now();
    if (now - lastQuickIndexMs < 5000) return;
    lastQuickIndexMs = now;
    try { indexAllSources(db, cfg, { sources: [host], force: false, skipGit: true }); } catch {}
  };

  const pickSessionRow = (uid) => {
    if (!uid) return null;
    return db.prepare(`
      SELECT s.session_uid AS sessionUid, s.source, s.title, s.cwd, s.project_key AS projectKey,
             p.label AS projectLabel, s.turn_count AS turnCount, s.last_activity_at AS lastActivityAt
      FROM sessions s
      LEFT JOIN projects p ON p.project_key = s.project_key
      WHERE s.session_uid = ? LIMIT 1
    `).get(uid) || null;
  };

  const resolveActive = (preferredUid = '', hostOverride = '', optsResolve = {}) => {
    const host = (hostOverride === 'codex' || hostOverride === 'claude' || hostOverride === 'agy' || hostOverride === 'opencode')
      ? hostOverride : defaultHost;
    const cfg = getCfg();
    if (optsResolve.isNewEmptyChat === true) {
      const liveRoute = host === 'codex' ? readLiveCodexActiveRoute(cfg) : null;
      const livePk = liveRoute?.projectId
        ? `codex:${liveRoute.projectId}`
        : (liveRoute?.projectKey || 'global-unassigned');
      return {
        sessionUid: '',
        source: host,
        isNewEmptyChat: true,
        title: '',
        cwd: liveRoute?.projectRoot || '',
        projectKey: livePk,
        projectLabel: liveRoute?.projectName || '',
        turnCount: 0,
        lastActivityAt: '',
      };
    }
    const rawUid = String(preferredUid || '').trim();
    // Strict cross-IDE firewall + reject temporary Codex `client-new-thread:*` client placeholders
    const isTempClientUid = /client-new-thread/i.test(rawUid);
    const safeUid = (isTempClientUid || (rawUid.includes(':') && !rawUid.startsWith(`${host}:`))) ? '' : rawUid;

    if (safeUid) {
      let hit = pickSessionRow(safeUid);
      if (!hit && (host === 'opencode' || host === 'codex')) {
        quickIndexHostIfNeeded(cfg, host);
        hit = pickSessionRow(safeUid);
      }
      if (hit) return hit;
      // If Codex Desktop sent a transient/unindexed UUID, check whether live route already resolved a real persisted thread!
      if (host === 'codex') {
        const liveRoute = readLiveCodexActiveRoute(cfg);
        if (liveRoute?.threadId && !liveRoute.isNewEmptyChat && `codex:${liveRoute.threadId}` !== safeUid) {
          let liveHit = pickSessionRow(`codex:${liveRoute.threadId}`);
          if (!liveHit) {
            quickIndexHostIfNeeded(cfg, 'codex');
            liveHit = pickSessionRow(`codex:${liveRoute.threadId}`);
          }
          if (liveHit) return liveHit;
        }
        const livePk = liveRoute?.projectId
          ? `codex:${liveRoute.projectId}`
          : (liveRoute?.projectKey || 'global-unassigned');
        return {
          sessionUid: safeUid,
          source: 'codex',
          isNewEmptyChat: true,
          title: '',
          cwd: liveRoute?.projectRoot || '',
          projectKey: livePk,
          projectLabel: liveRoute?.projectName || '',
          turnCount: 0,
          lastActivityAt: '',
        };
      }
    }

    if (host === 'codex') {
      const liveRoute = readLiveCodexActiveRoute(cfg);
      const livePk = liveRoute?.projectId
        ? `codex:${liveRoute.projectId}`
        : (liveRoute?.projectKey || 'global-unassigned');
      if (liveRoute?.isNewEmptyChat) {
        return {
          sessionUid: '',
          source: 'codex',
          isNewEmptyChat: true,
          title: '',
          cwd: liveRoute.projectRoot || '',
          projectKey: livePk,
          projectLabel: liveRoute.projectName || '',
          turnCount: 0,
          lastActivityAt: '',
        };
      }
      if (liveRoute?.threadId) {
        let hit = pickSessionRow(`codex:${liveRoute.threadId}`);
        if (!hit) {
          quickIndexHostIfNeeded(cfg, 'codex');
          hit = pickSessionRow(`codex:${liveRoute.threadId}`);
        }
        if (hit) return hit;
        return {
          sessionUid: `codex:${liveRoute.threadId}`,
          source: 'codex',
          isNewEmptyChat: true,
          title: '',
          cwd: liveRoute.projectRoot || '',
          projectKey: livePk,
          projectLabel: liveRoute.projectName || '',
          turnCount: 0,
          lastActivityAt: '',
        };
      }
    }

    if (host === 'opencode') {
      quickIndexHostIfNeeded(cfg, 'opencode');
    }

    return db.prepare(`
      SELECT s.session_uid AS sessionUid, s.source, s.title, s.cwd, s.project_key AS projectKey,
             p.label AS projectLabel, s.turn_count AS turnCount, s.last_activity_at AS lastActivityAt
      FROM sessions s
      LEFT JOIN projects p ON p.project_key = s.project_key
      WHERE s.source = ? AND coalesce(s.is_subagent, 0) = 0
      ORDER BY s.last_activity_at DESC
      LIMIT 1
    `).get(host) || {
      sessionUid: '',
      source: host,
      isNewEmptyChat: true,
      title: '',
      cwd: '',
      projectKey: 'global-unassigned',
      projectLabel: '',
      turnCount: 0,
      lastActivityAt: '',
    };
  };

  const hasAiProviderNow = (cfg) => {
    const ps = getProviderStatus(cfg);
    const cp = getCustomProviderSettings(cfg);
    const chain = resolveTaskEngineChain(cfg, 'compact').chain;
    if (chain.some((e) => e.startsWith('cli:'))) return true;
    const m = String(ps?.mode || 'off');
    if (m === 'off') return false;
    if (m === 'byok-gemini') return Number(ps.geminiKeyCount || 0) > 0;
    if (m === 'ollama') return Boolean(ps.ollamaUrl || cp?.ollamaUrl);
    if (m === 'anthropic') return Boolean(cp?.hasAnthropicKey || cp?.hasApiKey || process.env.ANTHROPIC_API_KEY);
    if (m === 'openai-compat' || m === 'openrouter') {
      return Boolean(ps.hasOpenAiCompat || cp?.openaiBaseUrl || cp?.hasOpenaiKey || cp?.hasApiKey);
    }
    return true;
  };

  async function handle(method, params = {}) {
    const p = (params && typeof params === 'object') ? params : {};
    const host = (p.hostSource === 'codex' || p.hostSource === 'claude' || p.hostSource === 'agy' || p.hostSource === 'opencode')
      ? p.hostSource : defaultHost;
    const cfg = getCfg(host);

    switch (method) {
      case 'getOverview': {
        ensureNativeSynced(cfg);
        const ui = (cfg?.ui && typeof cfg.ui === 'object') ? { ...cfg.ui } : { lang: '', firstSeenAt: 0, starPromptDone: false, lastSeenWhatsNewVersion: '' };
        if (!Number(ui.firstSeenAt)) {
          ui.firstSeenAt = Date.now();
          try { patchConfig({ ui: { firstSeenAt: ui.firstSeenAt } }); } catch {}
        }
        maybeAutoUpdateInBackground(cfg);
        const activeSession = resolveActive(p.sessionUid || '', host, { isNewEmptyChat: Boolean(p.isNewEmptyChat) });
        let contextUsage = readSessionContextUsage(db, cfg, activeSession);
        let hostQuota = null;
        if (host === 'codex') {
          hostQuota = readCodexLiveQuota(cfg);
        } else if (host === 'opencode') {
          const ocSid = String(activeSession?.sessionUid || '').replace(/^opencode:/, '');
          hostQuota = await readOpenCodeLiveQuota(cfg, { sessionId: ocSid });
          if (hostQuota?.contextStats && hostQuota.contextStats.contextWindow > 0) {
            contextUsage = {
              ...(contextUsage || {}),
              available: true,
              source: 'opencode',
              model: hostQuota.model || contextUsage?.model || '',
              modelName: hostQuota.model || contextUsage?.modelName || '',
              tokensUsed: hostQuota.contextStats.usedTokens,
              contextLimit: hostQuota.contextStats.contextWindow,
              modelWindow: hostQuota.contextStats.contextWindow,
              percent: hostQuota.contextStats.usedPercent,
              pct: hostQuota.contextStats.usedPercent,
              hasExactTokens: true,
              compactionTrigger: hostQuota.contextStats.compactionTrigger || 0,
            };
          }
        }
        const activeBookmarks = activeSession?.sessionUid
          ? listBookmarks(db, { sessionUid: activeSession.sessionUid })
          : { ok: true, count: 0, items: [] };
        const recentSessions = db.prepare(`
          SELECT s.session_uid, s.source, s.title, s.project_key, p.label AS project_label,
                 s.turn_count, s.last_activity_at
          FROM sessions s
          LEFT JOIN projects p ON p.project_key = s.project_key
          WHERE coalesce(s.is_subagent, 0) = 0 AND s.source != 'knowledge'
          ORDER BY CASE WHEN s.source = ? THEN 0 ELSE 1 END ASC, s.last_activity_at DESC
          LIMIT 40
        `).all(host);
        return {
          ok: true,
          version: getCurrentCrossmemVersion(),
          hostSource: host,
          contextUsage,
          quota: hostQuota,
          bookmarksCount: Number(activeBookmarks?.count || 0),
          updateState: getCachedUpdateState(cfg),
          database: getDatabaseStats(db, dbPath),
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
          provider: getProviderStatus(cfg),
          usage: getGeminiUsageReport(cfg),
          cliTools: getCachedCliTools(Boolean(p.refreshCli)),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
          hookStatus: getIdeHookStatus(host, { cfg }),
          allHookStatuses: getAllIdeHookStatuses({ cfg }),
          ideCapabilities: IDE_CAPABILITIES,
          lastHookInjection: getLastHookInjectionState(getPaths().locksDir, activeSession?.sessionUid || '', activeSession?.projectKey || ''),
          chronicleBusy: activeCrystallizerCount > 0 || isAnyCrystallizerLockActive(getPaths().locksDir),
          activeSession,
          hasAiProvider: hasAiProviderNow(cfg),
          customProvider: getCustomProviderSettings(cfg),
          keys: listMaskedGeminiKeysSafe(),
          desktopApps: detectDesktopApps(cfg),
          projects: listCleanProjects(db, { includeUnassigned: false, activeProjectKey: activeSession?.projectKey || '', limit: 80 }),
          recentSessions,
        };
      }

      case 'getChronicle': {
        ensureNativeSynced(cfg);
        const rawUid = String(p.sessionUid || '').trim();
        const crossBlocked = Boolean(rawUid.includes(':') && !rawUid.startsWith(`${host}:`));
        const active = resolveActive(rawUid, host, { isNewEmptyChat: Boolean(p.isNewEmptyChat) });
        const sessUid = String(active?.sessionUid || '').trim();
        const activePk = String(active?.projectKey || '').trim();
        const reqPk = (!crossBlocked && p.projectKey) ? String(p.projectKey).trim() : '';
        // Never allow an accidental fallback 'global-unassigned' to downgrade a session that belongs to a real project!
        const pk = (reqPk && !(reqPk === 'global-unassigned' && activePk && activePk !== 'global-unassigned' && p.explicitProjectFilter !== true))
          ? reqPk
          : (activePk || 'global-unassigned');
        const data = listChronicleCardsByPlanes(db, {
          projectKey: pk,
          sessionUid: sessUid,
          hostSource: host,
          cfg,
        });
        return {
          ...data,
          hostSource: host,
          activeSession: active,
          lastHookInjection: getLastHookInjectionState(getPaths().locksDir, sessUid, pk),
          chronicleBusy: activeCrystallizerCount > 0 || isAnyCrystallizerLockActive(getPaths().locksDir),
          hookStatus: getIdeHookStatus(host, { cfg }),
        };
      }

      case 'getContextPreview': {
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String(p.projectKey || active?.projectKey || 'global-unassigned').trim();
        const current = buildChronicleShowcase(db, cfg, {
          workspace: pk,
          sessionUid: sessUid,
          hostSource: host,
          preset: cfg.showcasePreset || 'compact',
        });
        return {
          ok: true,
          projectKey: pk,
          sessionUid: sessUid,
          currentRendered: current?.ok ? current.rendered : '',
          currentTokens: Number(current?.approxTokens || 0),
          lastInjected: null,
        };
      }

      case 'previewBranchMerge': {
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(active?.sessionUid || '').trim();
        const pk = String(p.projectKey || active?.projectKey || '').trim();
        return previewBranchMerge(db, cfg, { projectKey: pk, sessionUid: sessUid });
      }

      case 'mergeBranch': {
        const active = resolveActive(p.sessionUid || '', host);
        return mergeBranchToProject(db, cfg, {
          projectKey: p.projectKey || active?.projectKey || '',
          sessionUid: active?.sessionUid || '',
          resolutions: p.resolutions || {},
          switchToProjectScope: p.switchToProjectScope !== false,
        });
      }

      case 'assignProject': {
        const active = resolveActive(p.sessionUid || '', host);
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
        const active = resolveActive(p.sessionUid || '', host);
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
        return saveChronicleCard(db, cfg, p.card || p);
      }

      case 'extractChronicle': {
        const active = resolveActive(p.sessionUid || '', host);
        if (!active?.sessionUid) return { ok: false, error: 'No active chat to analyze.' };
        activeCrystallizerCount += 1;
        try {
          return await runAsyncCrystallizer(db, cfg, {
            sessionUid: active.sessionUid,
            projectKey: p.projectKey || active.projectKey || 'global-unassigned',
            force: true,
          });
        } finally {
          activeCrystallizerCount = Math.max(0, activeCrystallizerCount - 1);
        }
      }

      case 'search': {
        const q = String(p.query || '').trim();
        if (!q) return { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 };
        const active = resolveActive(p.sessionUid || '', host);
        const searchScopeMode = String(p.searchArea || p.scope || 'all').toLowerCase();
        const isCurrentChat = searchScopeMode === 'chat' || searchScopeMode === 'current';
        const isCurrentProject = searchScopeMode === 'project';
        const multiSources = Array.isArray(p.sources) && p.sources.length
          ? p.sources.filter((s) => ['agy', 'codex', 'claude'].includes(String(s).toLowerCase()))
          : (p.source && p.source !== 'all' ? [p.source] : undefined);
        const roleArg = ['user', 'assistant', 'checkpoint', 'error'].includes(String(p.role || '').toLowerCase())
          ? String(p.role).toLowerCase()
          : (p.role === 'agent' ? 'assistant' : 'all');
        return searchMemoryEnhanced(db, cfg, {
          query: q,
          sources: isCurrentChat ? [active?.source || host] : (multiSources && multiSources.length ? multiSources : undefined),
          scope: isCurrentProject ? 'project' : 'all',
          workspace: isCurrentProject ? (p.workspace || p.projectKey || active?.projectKey || '') : undefined,
          sessionUid: isCurrentChat ? (p.sessionUid || active?.sessionUid || '') : undefined,
          role: roleArg,
          includeSubagents: Boolean(p.includeSubagents),
          limit: p.limit || 18,
          activeSessionUid: active?.sessionUid || '',
          includeChronicle: p.includeChronicle !== false,
          includeMedia: p.includeMedia !== false,
        });
      }

      case 'getMedia': {
        const sr = searchMedia(db, { query: p.query || '', kind: p.kind, limit: p.limit || 30 });
        if (sr && sr.ok === false) return sr;
        return { ok: true, count: Number(sr?.count || 0), items: Array.isArray(sr?.items) ? sr.items : [] };
      }

      case 'compactAnalyze': {
        const lang = p.lang === 'ru' ? 'ru' : 'en';
        // Always incrementally sync the active host IDE's rollout logs right before Smart Compact
        // so fresh messages sent seconds ago are included instead of a stale cached plan!
        try { indexAllSources(db, cfg, { sources: [host], skipGit: true }); } catch {}
        const resolved = resolveActive(p.sessionUid || '', host);
        const sessUid = String(resolved?.sessionUid || '').trim();
        if (!sessUid || resolved?.isNewEmptyChat) {
          return {
            ok: false,
            isEmptyChat: true,
            error: lang === 'ru' ? 'В текущем чате пока нет сообщений.' : 'No messages in active chat yet.',
          };
        }
        if (p.useAi !== false) {
          const plan = await extractSmartCompactPlan(db, cfg, {
            sessionUid: sessUid,
            lang,
            forceRefresh: Boolean(p.forceRefresh || p.force),
            autoDescribeMedia: false,
            useDecisionTriage: false,
          });
          if (!plan.ok) {
            return {
              ok: false,
              error: plan.error || plan.providerDetail || plan.providerError || 'Smart /compact failed',
              providerError: plan.providerError || '',
            };
          }
          const theses = (Array.isArray(plan.theses) ? plan.theses : []).map((x, idx) => ({
            id: String(x.id || `t${idx + 1}`),
            tag: String(x.tag || 'note'),
            recommendedMode: String(x.recommendedMode || 'brief'),
            title: String(x.title || x.briefLine || x.detail || '').slice(0, 140),
            detail: String(x.detail || x.briefLine || x.title || '').slice(0, 360),
            briefLine: String(x.briefLine || x.title || '').slice(0, 200),
            text: String(x.detail || x.briefLine || x.title || '').slice(0, 360),
            origTokens: Number(x.origTokens || 0),
            keepTokens: Number(x.keepTokens || 0),
            briefTokens: Number(x.briefTokens || 0),
          }));
          const compiledObj = compileCompactInstructions(plan);
          const stObj = compiledObj?.stats || {};
          return {
            ok: true,
            mode: plan.usedLlm ? 'ai' : 'no_ai',
            usedLlm: Boolean(plan.usedLlm),
            providerMode: plan.providerMode || cfg?.chronicle?.provider || 'off',
            providerError: plan.providerError || '',
            modelUsed: plan.modelUsed || plan.engine || '',
            modelLabel: plan.modelLabel || plan.modelUsed || plan.engine || '',
            headline: String(plan.headline || ''),
            summaryHeadline: String(plan.headline || ''),
            mediaItems: Array.isArray(plan.mediaItems) ? plan.mediaItems : [],
            window: plan.window || null,
            stats: stObj,
            beforeTokens: Number(stObj.totalOrigTokens || plan.window?.totalOrigTokens || 0),
            afterTokens: Number(stObj.afterTokens || 0),
            savedPct: Number(stObj.savedPct || 0),
            theses,
            plan,
            compiled: String(compiledObj?.compactPrompt || compiledObj?.rendered || plan.compactPrompt || ''),
            handoffMarkdown: String(compiledObj?.handoffMarkdown || plan.handoffMarkdown || ''),
            mcpRelayPrompt: String(compiledObj?.mcpRelayPrompt || ''),
            agyCompactPrompt: String(compiledObj?.agyCompactPrompt || ''),
          };
        }
        const dig = prepareCompactDigest(db, cfg, { sessionUid: sessUid });
        if (!dig.ok) return { ok: false, error: dig.error || 'Digest failed' };
        return { ok: true, mode: 'offline', compiled: String(dig.compactPrompt || dig.rendered || ''), theses: [] };
      }

      case 'compactCompile': {
        if (!p.plan || typeof p.plan !== 'object') return { ok: false, error: 'plan object is required' };
        return { ok: true, ...compileCompactInstructions(p.plan, p.overrides || {}) };
      }

      case 'saveConfig': {
        const chPatch = {};
        if (p.provider !== undefined) chPatch.provider = p.provider;
        if (p.model !== undefined) chPatch.model = p.model;
        if (p.activeConnectionId !== undefined) chPatch.activeConnectionId = p.activeConnectionId;
        if (typeof p.decisionGate === 'boolean') chPatch.decisionGate = p.decisionGate;
        if (Number.isFinite(Number(p.decisionCap)) && Number(p.decisionCap) >= 1000) chPatch.decisionCap = Math.trunc(Number(p.decisionCap));
        if (p.keyRotation === 'failover' || p.keyRotation === 'round-robin') chPatch.keyRotation = p.keyRotation;
        if (typeof p.recordEnabled === 'boolean') chPatch.recordEnabled = p.recordEnabled;
        if (p.injectMode !== undefined) {
          chPatch.injectMode = p.injectMode;
          chPatch.injectModeExplicit = true;
        }
        if (typeof p.twoPhase === 'boolean') chPatch.twoPhase = p.twoPhase;
        if (typeof p.realtimeStopHook === 'boolean') chPatch.realtimeStopHook = p.realtimeStopHook;
        if (typeof p.waitForFreshMemory === 'boolean') chPatch.waitForFreshMemory = p.waitForFreshMemory;
        if (p.routing && typeof p.routing === 'object') {
          chPatch.routing = normalizeRoutingConfig({ ...(cfg.chronicle?.routing || {}), ...p.routing });
        }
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
        const targetIdeRaw = String(p.targetIde || '').trim().toLowerCase();
        const targetIde = targetIdeRaw === 'all' ? 'all' : (normalizeIdeProfileKey(targetIdeRaw) || host);
        const prevEffCh = cfg.chronicle || {};
        const hadAiBefore = String(prevEffCh.provider || 'off') !== 'off' || Boolean(prevEffCh.routing?.enabled);
        let autoEnabledEveryTurn = false;
        if (chPatch.injectMode === undefined && !hadAiBefore && prevEffCh.injectModeExplicit !== true && String(prevEffCh.injectMode || 'on_demand') === 'on_demand') {
          const nextProv = chPatch.provider !== undefined ? String(chPatch.provider || 'off') : String(prevEffCh.provider || 'off');
          const nextRtOn = chPatch.routing !== undefined ? Boolean(chPatch.routing?.enabled) : Boolean(prevEffCh.routing?.enabled);
          if (nextProv !== 'off' || nextRtOn) {
            chPatch.injectMode = 'every_turn';
            if (chPatch.recordEnabled === undefined) chPatch.recordEnabled = true;
            autoEnabledEveryTurn = true;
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
        // Sync hooks for the target IDE (or all detected IDEs when targetIde === 'all') via the central hub
        if (p.injectMode !== undefined || p.recordEnabled !== undefined || autoEnabledEveryTurn) {
          try {
            syncAllIdeHooks(saved.chronicle?.injectMode || 'on_demand', {
              cfg: saved,
              targets: targetIde === 'all' ? 'all' : targetIde,
              recordEnabled: saved.chronicle?.recordEnabled !== false,
              onlyDetected: targetIde === 'all',
            });
          } catch {}
        }
        if (p.openaiBaseUrl !== undefined || p.openaiApiKey !== undefined || p.anthropicApiKey !== undefined || p.ollamaUrl !== undefined) {
          saveCustomProviderSettings(p);
        }
        return { ok: true, config: saved, provider: getProviderStatus(saved), activeProfile: host };
      }

      case 'applyProfileToAll': {
        const sections = Array.isArray(p.sections) ? p.sections : (p.section ? [p.section] : ['chronicle', 'ui', 'modules']);
        const res = applyProfileToAllIdes(host, sections);
        if (res?.ok && res.appliedSections?.includes('chronicle')) {
          try {
            syncAllIdeHooks(res.config?.chronicle?.injectMode || 'on_demand', {
              cfg: res.config,
              targets: 'all',
              recordEnabled: res.config?.chronicle?.recordEnabled !== false,
              onlyDetected: true,
            });
          } catch {}
        }
        return res;
      }

      case 'saveConnection': {
        const hadAiBefore = String(cfg.chronicle?.provider || 'off') !== 'off' || Boolean(cfg.chronicle?.routing?.enabled);
        const resConn = saveNamedConnection({
          protocol: p.protocol,
          label: p.label,
          baseUrl: p.baseUrl,
          apiKey: p.apiKey,
          liveModel: p.model,
          backgroundModel: p.model,
          activate: true,
        });
        if (resConn?.ok && !hadAiBefore && cfg.chronicle?.injectModeExplicit !== true && String(cfg.chronicle?.injectMode || 'on_demand') === 'on_demand') {
          const nextCfg = patchConfig({ chronicle: { injectMode: 'every_turn', recordEnabled: true } });
          try { syncAllIdeHooks('every_turn', { cfg: nextCfg, targets: 'all', recordEnabled: true, onlyDetected: true }); } catch {}
        }
        return resConn;
      }

      case 'refreshCliStatus': {
        return {
          ok: true,
          cliTools: detectInstalledClis({ fetchModels: true }),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
        };
      }

      case 'testProvider': {
        return testProviderConnection(cfg, p);
      }

      case 'manageKey': {
        const prov = loadProvidersSafe();
        prov.geminiKeys = Array.isArray(prov.geminiKeys) ? prov.geminiKeys : [];
        if (p.action === 'add') {
          const val = String(p.keyValue || '').trim();
          if (!val || val.length < 16) return { ok: false, error: 'Invalid API key' };
          const keyId = `k_${crypto.randomBytes(4).toString('hex')}`;
          prov.geminiKeys.push({
            id: keyId,
            label: String(p.label || `Key #${prov.geminiKeys.length + 1}`).trim().slice(0, 40),
            key: val,
            disabled: false,
            usageDay: '',
            rpdUsed: 0,
            addedAt: Date.now(),
            source: 'manual',
          });
          saveProviders(prov);
          if (!cfg.chronicle?.provider || cfg.chronicle.provider === 'off') {
            const chUp = { provider: 'byok-gemini', recordEnabled: true };
            if (cfg.chronicle?.injectModeExplicit !== true && String(cfg.chronicle?.injectMode || 'on_demand') === 'on_demand') {
              chUp.injectMode = 'every_turn';
            }
            const nextCfg = patchConfig({ chronicle: chUp });
            if (chUp.injectMode) {
              try { syncAllIdeHooks(chUp.injectMode, { cfg: nextCfg, targets: 'all', recordEnabled: true, onlyDetected: true }); } catch {}
            }
          }
          return { ok: true, keyId, keys: listMaskedGeminiKeysSafe() };
        }
        if (p.action === 'toggle') {
          const item = prov.geminiKeys.find((k) => k?.id === p.id);
          if (!item) return { ok: false, error: 'Key not found' };
          item.disabled = !item.disabled;
          saveProviders(prov);
          return { ok: true, keys: listMaskedGeminiKeysSafe() };
        }
        if (p.action === 'remove' || p.action === 'delete') {
          prov.geminiKeys = prov.geminiKeys.filter((k) => k?.id !== p.id);
          saveProviders(prov);
          return { ok: true, keys: listMaskedGeminiKeysSafe() };
        }
        return { ok: false, error: 'Unsupported key action' };
      }

      case 'setupIde': {
        const targets = Array.isArray(p.targets) && p.targets.length
          ? p.targets.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
          : [String(p.setupTarget || p.target || 'codex').trim().toLowerCase()];
        const binScript = path.join(REPO_ROOT, 'bin', 'crossmem.js');
        const res = configureDesktopApps({
          targets,
          binScript,
        });
        let codexShortcut = null;
        if (!targets.length || targets.includes('codex')) {
          codexShortcut = maybeCreateCodexShortcutIfDetected({ binScript });
        }
        return { ok: true, result: res, ...(codexShortcut ? { codexShortcut } : {}), desktopApps: detectDesktopApps(getCfg()) };
      }

      case 'reindex': {
        const rep = indexAllSources(db, cfg, { force: false });
        return { ok: true, elapsedMs: rep.elapsedMs, totals: rep.totals };
      }

      case 'saveUiPrefs': {
        const uiPatch = {};
        if (typeof p.lang === 'string' && p.lang.trim()) uiPatch.lang = p.lang.trim().slice(0, 12);
        if (typeof p.starPromptDone === 'boolean') uiPatch.starPromptDone = p.starPromptDone;
        if (typeof p.lastSeenWhatsNewVersion === 'string') uiPatch.lastSeenWhatsNewVersion = p.lastSeenWhatsNewVersion.trim().slice(0, 24);
        if (typeof p.autoUpdate === 'boolean') uiPatch.autoUpdate = p.autoUpdate;
        if (p.updateChannel === 'stable' || p.updateChannel === 'beta') uiPatch.updateChannel = p.updateChannel;
        if (typeof p.ctxEnabled === 'boolean') uiPatch.ctxEnabled = p.ctxEnabled;
        if (typeof p.ctxTopbarIndicator === 'boolean') uiPatch.ctxTopbarIndicator = p.ctxTopbarIndicator;
        if (typeof p.ctxAutoAlert === 'boolean') uiPatch.ctxAutoAlert = p.ctxAutoAlert;
        if (Number.isFinite(Number(p.ctxAlertThreshold))) {
          uiPatch.ctxAlertThreshold = Math.max(50, Math.min(95, Math.round(Number(p.ctxAlertThreshold) / 5) * 5));
        }
        if (['default', 'wide', 'wider', 'full'].includes(p.chatWidth)) uiPatch.chatWidth = p.chatWidth;
        if (typeof p.bookmarksEnabled === 'boolean') uiPatch.bookmarksEnabled = p.bookmarksEnabled;
        if (typeof p.quotaEnabled === 'boolean') uiPatch.quotaEnabled = p.quotaEnabled;
        if (typeof p.showLangPill === 'boolean') uiPatch.showLangPill = p.showLangPill;
        if (typeof p.overlayEnabled === 'boolean') uiPatch.overlayEnabled = p.overlayEnabled;
        if (typeof p.wizardCompleted === 'boolean') uiPatch.wizardCompleted = p.wizardCompleted;
        if (typeof p.codexTrustBannerDismissed === 'boolean') uiPatch.codexTrustBannerDismissed = p.codexTrustBannerDismissed;
        if (Array.isArray(p.dismissedIdePrompts)) {
          uiPatch.dismissedIdePrompts = [...new Set(
            p.dismissedIdePrompts.map((s) => String(s || '').trim().toLowerCase()).filter((s) => IDE_APP_KEYS.includes(s))
          )];
        }
        const targetIdeRaw = String(p.targetIde || '').trim().toLowerCase();
        const targetIde = targetIdeRaw === 'all' ? 'all' : (normalizeIdeProfileKey(targetIdeRaw) || host);
        const saved = targetIde === 'all'
          ? patchAllIdeProfiles({ ui: uiPatch })
          : patchIdeProfile(targetIde, { ui: uiPatch });
        return { ok: true, uiPrefs: saved.ui, updateState: getCachedUpdateState(saved), activeProfile: targetIde };
      }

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

      case 'vectorUninstall': {
        const r = await uninstallVectorRuntime();
        patchIdeProfile(host, { search: { vectorEnabled: false } });
        return { ...r, status: getVectorStatus({ embeddingProvider: cfg?.search?.embeddingProvider, modelProfile: cfg?.search?.vectorModel, ollamaEmbedModel: cfg?.search?.ollamaEmbedModel, geminiEmbedModel: cfg?.search?.geminiEmbedModel }) };
      }

      case 'exportChatMarkdown': {
        try { indexAllSources(db, cfg, { sources: [host], skipGit: true }); } catch {}
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(p.sessionUid || active?.sessionUid || '').trim();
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
        try { indexAllSources(db, cfg, { sources: [host], skipGit: true }); } catch {}
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(p.sessionUid || active?.sessionUid || '').trim();
        const usage = readSessionContextUsage(db, cfg, active);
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
        return {
          ok: true,
          title: active?.title || 'Active chat',
          source: active?.source || host,
          project: active?.projectLabel || active?.projectKey || 'Workspace',
          turns: rows.length || Number(active?.turnCount || 0),
          userMsgs,
          aiMsgs,
          totalChars,
          contextPct: Number(usage?.pct || 0),
          tokensUsed: Number(usage?.tokensUsed || 0),
          modelWindow: Number(usage?.modelWindow || 0),
          version: getCurrentCrossmemVersion(),
          generatedAt: new Date().toISOString(),
        };
      }

      case 'checkUpdate': {
        return checkCrossmemUpdate(cfg, { channel: p.channel });
      }

      case 'getBookmarks': {
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(p.sessionUid || active?.sessionUid || '').trim();
        if (!sessUid) return { ok: true, sessionUid: '', count: 0, items: [] };
        return listBookmarks(db, { sessionUid: sessUid, limit: p.limit || 100 });
      }

      case 'saveBookmark': {
        const active = resolveActive(p.sessionUid || '', host);
        const sessUid = String(p.sessionUid || active?.sessionUid || '').trim();
        if (!sessUid) return { ok: false, error: 'No active chat to bookmark.' };
        return saveBookmark(db, {
          ...p,
          sessionUid: sessUid,
          source: p.source || host,
          projectKey: p.projectKey || active?.projectKey || '',
        });
      }

      case 'deleteBookmark': {
        return deleteBookmark(db, p.id || '');
      }

      case 'getQuota': {
        const src = String(p.source || host || 'codex').toLowerCase();
        if (src === 'codex') return readCodexLiveQuota(cfg, { force: Boolean(p.force) });
        if (src === 'opencode') {
          const active = resolveActive(p.sessionUid || '', 'opencode');
          const ocSid = String(p.sessionUid || active?.sessionUid || '').replace(/^opencode:/, '');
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
        const webPort = Number(opts.webPort || 39229);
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
        const qs = String(p.query || '').replace(/^\?/, '').trim()
          || new URLSearchParams({ lang: String(p.lang || 'en'), year: String(p.year || new Date().getFullYear()) }).toString();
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

      default:
        return { ok: false, error: `Unknown bridge method: ${method}` };
    }
  }

  return {
    handle,
    close() {
      if (ownsDb) {
        try { db.close(); } catch {}
      }
    },
  };
}

let _codexAppMemCache = null;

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
  if (!force && _codexAppMemCache?.found && _codexAppMemCache.exePath && fs.existsSync(_codexAppMemCache.exePath)) {
    return _codexAppMemCache;
  }

  const cachePath = getCodexAppCachePath();
  if (!force && cachePath && fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (cached?.found && cached.platform && cached.exePath && fs.existsSync(cached.exePath)) {
        _codexAppMemCache = cached;
        return cached;
      }
    } catch {}
  }

  if (process.platform === 'win32') {
    try {
      const out = execFileSync('powershell.exe', [
        '-NoProfile', '-Command',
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
          appId: pkg.appId || 'App',
          installLocation: pkg.install,
          exePath,
        };
        const resolvedAlias = findCodexExecutionAliasWindows(info);
        if (resolvedAlias) info.aliasExe = resolvedAlias;
        _codexAppMemCache = info;
        if (cachePath) {
          try { fs.writeFileSync(cachePath, JSON.stringify(info, null, 2) + '\n', 'utf8'); } catch {}
        }
        return info;
      }
    } catch {}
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
      '-NoProfile', '-Command',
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
  const psHelper = spawn('powershell.exe', ['-NoProfile', '-Command', psCmd], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  psHelper.unref?.();
  return { ok: true, method: 'msix-vbs-silent', vbsPath, pid: psHelper.pid || 0 };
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
    await bringCodexCdpWindowToFront(port);
    return { ok: true, alreadyRunningCdp: true, port };
  }

  const appInfo = discoverCodexDesktopApp();
  if (!appInfo.found) return { ok: false, reason: appInfo.reason || 'not_found' };

  if (process.platform === 'win32' && !opts.userDataDir && isCodexGuiRunningWindows()) {
    if (!opts.restart) return { ok: false, needsRestart: true };
    try {
      execFileSync('powershell.exe', [
        '-NoProfile', '-Command',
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

export function buildInjectedTopbarBundle(hostSource = 'codex', bundleSig = '', customI18nSrc = '') {
  const i18nSrc = customI18nSrc || renderBrowserI18nScript();
  const uiSrc = fs.readFileSync(path.join(__dirname, 'unified_ui.js'), 'utf8');
  const runtimeSrc = fs.readFileSync(path.join(__dirname, 'codex_topbar_runtime.js'), 'utf8');
  const corePayload = `${i18nSrc}\n;\n${uiSrc}\n;\n${runtimeSrc}`;
  const effectiveSig = String(bundleSig || '') || crypto.createHash('sha1').update(corePayload).digest('hex').slice(0, 16);
  const adapterSrc = `
(function bootstrapCrossmemCdpTopbar() {
  'use strict';
  const PENDING = new Map();
  let SEQ = 1;
  const LONG_METHODS = new Set(['compactAnalyze', 'extractChronicle', 'reindex', 'applyUpdate', 'mergeBranch', 'testProvider', 'vectorInstall', 'vectorSync', 'exportChatMarkdown', 'kbManageDir', 'kbMirror', 'importMemory']);
  window.__crossmemCdpResolve = function(id, ok, payload) {
    const h = PENDING.get(id);
    if (!h) return;
    PENDING.delete(id);
    if (ok) h.resolve(payload);
    else h.reject(new Error(typeof payload === 'string' ? payload : (payload?.error || 'Bridge error')));
  };
  function callBridge(method, params) {
    return new Promise((resolve, reject) => {
      const id = 'cm_' + (SEQ++);
      const timeoutMs = LONG_METHODS.has(method) ? 180000 : 30000;
      const timer = setTimeout(() => {
        if (PENDING.has(id)) { PENDING.delete(id); reject(new Error('CrossMem bridge timeout: ' + method)); }
      }, timeoutMs);
      PENDING.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      window.__crossmemCdpCall(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  const adapter = {
    getOverview: (d) => callBridge('getOverview', d),
    getChronicle: (d) => callBridge('getChronicle', d),
    getContextPreview: (d) => callBridge('getContextPreview', d),
    previewBranchMerge: (d) => callBridge('previewBranchMerge', d),
    mergeBranch: (d) => callBridge('mergeBranch', d),
    assignProject: (d) => callBridge('assignProject', d),
    linkProject: (d) => callBridge('linkProject', d),
    migrateProject: (d) => callBridge('migrateProject', d),
    savePolicy: (d) => callBridge('savePolicy', d),
    saveCard: (d) => callBridge('saveCard', d),
    extractChronicle: (d) => callBridge('extractChronicle', d),
    search: (d) => callBridge('search', d),
    getMedia: (d) => callBridge('getMedia', d),
    compactAnalyze: (d) => callBridge('compactAnalyze', d),
    compactCompile: (d) => callBridge('compactCompile', d),
    saveConfig: (d) => callBridge('saveConfig', d),
    saveConnection: (d) => callBridge('saveConnection', d),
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
export function getHostWidgetBundleMeta(hostSource = 'opencode') {
  const host = (hostSource === 'codex' || hostSource === 'claude' || hostSource === 'agy' || hostSource === 'opencode')
    ? hostSource
    : 'opencode';
  const files = [
    path.join(__dirname, 'ui_i18n.js'),
    path.join(__dirname, 'unified_ui.js'),
    path.join(__dirname, 'codex_topbar_runtime.js'),
  ];
  const mtimeSig = files.map((f) => {
    try { const st = fs.statSync(f); return `${st.size}:${Math.trunc(st.mtimeMs)}`; } catch { return '0'; }
  }).join('|');
  const cached = HOST_WIDGET_CACHE.get(host);
  if (cached && cached.mtimeSig === mtimeSig) {
    return { host, version: getCurrentCrossmemVersion(), sig: cached.sig };
  }
  const built = buildHttpHostTopbarBundle(host);
  return { host, version: getCurrentCrossmemVersion(), sig: built.sig };
}

/**
 * Builds a self-contained HTTP-backed unified CrossMem Topbar + Popover widget bundle
 * served directly by CrossMem Core Daemon (`GET /api/ui/host-widget.js?host=<ide>`).
 * Uses the EXACT SAME `ui_i18n.js` + `unified_ui.js` + `codex_topbar_runtime.js` as Codex CDP,
 * talking over local `POST /api/bridge` + `/api/daemon/lease` so all environments stay 100% in sync!
 */
export function buildHttpHostTopbarBundle(hostSource = 'opencode', opts = {}) {
  const host = (hostSource === 'codex' || hostSource === 'claude' || hostSource === 'agy' || hostSource === 'opencode')
    ? hostSource
    : 'opencode';
  const daemonPort = Number(opts.port) || 39229;
  const files = [
    path.join(__dirname, 'ui_i18n.js'),
    path.join(__dirname, 'unified_ui.js'),
    path.join(__dirname, 'codex_topbar_runtime.js'),
  ];
  const mtimeSig = `${daemonPort}|` + files.map((f) => {
    try { const st = fs.statSync(f); return `${st.size}:${Math.trunc(st.mtimeMs)}`; } catch { return '0'; }
  }).join('|');
  const cached = HOST_WIDGET_CACHE.get(host);
  if (cached && cached.mtimeSig === mtimeSig && !opts.customI18nSrc) {
    return cached;
  }

  const i18nSrc = opts.customI18nSrc || renderBrowserI18nScript();
  const uiSrc = fs.readFileSync(path.join(__dirname, 'unified_ui.js'), 'utf8');
  const runtimeSrc = fs.readFileSync(path.join(__dirname, 'codex_topbar_runtime.js'), 'utf8');
  const corePayload = `${i18nSrc}\n;\n${uiSrc}\n;\n${runtimeSrc}`;
  const sig = crypto.createHash('sha1').update(corePayload).digest('hex').slice(0, 16);
  const daemonBase = `http://127.0.0.1:${daemonPort}`;

  const adapterSrc = `
(function bootstrapCrossmemHttpHostTopbar() {
  'use strict';
  const DAEMON_BASE = ${JSON.stringify(daemonBase)};
  const HOST_SOURCE = ${JSON.stringify(host)};
  const BUNDLE_SIG = ${JSON.stringify(sig)};
  const CLIENT_ID = HOST_SOURCE + '-ui-' + Math.random().toString(36).slice(2, 10);
  const LONG_METHODS = new Set(['compactAnalyze', 'extractChronicle', 'reindex', 'applyUpdate', 'mergeBranch', 'testProvider', 'vectorInstall', 'vectorSync', 'exportChatMarkdown', 'kbManageDir', 'kbMirror', 'importMemory']);

  async function callBridge(method, params) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutMs = LONG_METHODS.has(method) ? 180000 : 30000;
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
      if (data.ok === false && data.error) {
        throw new Error(data.error);
      }
      return data;
    } finally {
      if (timer) clearTimeout(timer);
    }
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
    getChronicle: (d) => callBridge('getChronicle', d),
    getContextPreview: (d) => callBridge('getContextPreview', d),
    previewBranchMerge: (d) => callBridge('previewBranchMerge', d),
    mergeBranch: (d) => callBridge('mergeBranch', d),
    assignProject: (d) => callBridge('assignProject', d),
    linkProject: (d) => callBridge('linkProject', d),
    migrateProject: (d) => callBridge('migrateProject', d),
    savePolicy: (d) => callBridge('savePolicy', d),
    saveCard: (d) => callBridge('saveCard', d),
    extractChronicle: (d) => callBridge('extractChronicle', d),
    search: (d) => callBridge('search', d),
    getMedia: (d) => callBridge('getMedia', d),
    compactAnalyze: (d) => callBridge('compactAnalyze', d),
    compactCompile: (d) => callBridge('compactCompile', d),
    saveConfig: (d) => callBridge('saveConfig', d),
    saveConnection: (d) => callBridge('saveConnection', d),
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
  const watchedBundleFiles = [
    path.join(__dirname, 'ui_i18n.js'),
    path.join(__dirname, 'unified_ui.js'),
    path.join(__dirname, 'codex_topbar_runtime.js'),
  ];
  const readFileSig = () => watchedBundleFiles.map((f) => {
    try { const st = fs.statSync(f); return `${st.size}:${Math.trunc(st.mtimeMs)}`; } catch { return '0'; }
  }).join('|');

  let lastFileSig = readFileSig();
  let bundleCode = buildInjectedTopbarBundle(hostSource);
  let lastBundleHash = crypto.createHash('sha1').update(bundleCode).digest('hex').slice(0, 16);
  bundleCode = buildInjectedTopbarBundle(hostSource, lastBundleHash);
  let ws = null;
  let stopped = false;
  let reqId = 1;
  let pending = new Map();
  let watchdogTimer = null;
  let updateTimer = null;
  let initialUpdateTimer = null;

  const sendCdp = (method, params = {}, timeoutMs = 20_000) => new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return reject(new Error('CDP socket not open'));
    const id = reqId++;
    const t = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
    pending.set(id, (msg) => { clearTimeout(t); resolve(msg); });
    ws.send(JSON.stringify({ id, method, params }));
  });

  async function injectIntoCurrentPage({ force = false } = {}) {
    await sendCdp('Runtime.enable');
    await sendCdp('Runtime.addBinding', { name: '__crossmemCdpCall' });
    if (!force) {
      const check = await sendCdp('Runtime.evaluate', {
        returnByValue: true,
        expression: `Boolean(window.__crossmemCodexTopbarAlive && window.__crossmemCodexBundleSig === ${JSON.stringify(lastBundleHash)} && document.getElementById("crossmem-codex-topbar-host"))`,
      });
      if (check?.result?.result?.value === true) return { alreadyMounted: true };
    }
    const evalRes = await sendCdp('Runtime.evaluate', {
      returnByValue: true,
      expression: `${bundleCode}\nBoolean(document.getElementById("crossmem-codex-topbar-host"))`,
    });
    if (evalRes?.result?.exceptionDetails) {
      throw new Error(evalRes.result.exceptionDetails.text || 'Injection runtime exception');
    }
    log(force ? '[CrossMem Codex Topbar] Hot-reinjected updated Topbar live without restarting Codex.' : '[CrossMem Codex Topbar] Injected cleanly into Codex titlebar.');
    return { alreadyMounted: false, mounted: Boolean(evalRes?.result?.result?.value) };
  }

  async function hotReloadIfBundleChanged(forceReload = false) {
    if (stopped || !ws || ws.readyState !== WebSocket.OPEN) return;
    const curSig = readFileSig();
    if (!forceReload && curSig === lastFileSig) return;
    lastFileSig = curSig;
    let freshI18nSrc = '';
    try {
      const freshMod = await import(`./ui_i18n.js?hot=${Date.now()}`);
      if (typeof freshMod.renderBrowserI18nScript === 'function') {
        freshI18nSrc = freshMod.renderBrowserI18nScript();
      }
    } catch {}
    const tmpBundle = buildInjectedTopbarBundle(hostSource, '', freshI18nSrc);
    lastBundleHash = crypto.createHash('sha1').update(tmpBundle).digest('hex').slice(0, 16);
    bundleCode = buildInjectedTopbarBundle(hostSource, lastBundleHash, freshI18nSrc);
    try {
      await injectIntoCurrentPage({ force: true });
    } catch {}
  }

  const bridge = createCrossmemHostBridge({
    hostSource,
    db: opts.db,
    dbPath: opts.dbPath,
    onUpdated: () => {
      setTimeout(() => { void hotReloadIfBundleChanged(true); }, 300);
    },
  });

  async function connectOnce() {
    const found = await probeCodexCdp(port);
    if (!found?.page?.webSocketDebuggerUrl) return false;

    ws = new WebSocket(found.page.webSocketDebuggerUrl);
    pending = new Map();
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (e) => reject(new Error(e?.message || 'WS connect failed')), { once: true });
    });

    ws.addEventListener('message', async (ev) => {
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
        setImmediate(async () => {
          let ok = true;
          let result;
          try {
            result = await bridge.handle(req.method, req.params || {});
          } catch (err) {
            ok = false;
            result = { ok: false, error: String(err?.message || err) };
          }
          try {
            await sendCdp('Runtime.evaluate', {
              expression: `window.__crossmemCdpResolve && window.__crossmemCdpResolve(${JSON.stringify(req.id)}, ${ok ? 'true' : 'false'}, ${JSON.stringify(result)})`,
            });
          } catch {}
        });
      } else if (msg.method === 'Runtime.executionContextCreated' && msg.params?.context?.auxData?.isDefault) {
        setTimeout(() => { if (!stopped) injectIntoCurrentPage().catch(() => {}); }, 600);
      }
    });

    ws.addEventListener('close', () => { ws = null; });
    await injectIntoCurrentPage();
    return true;
  }

  const connected = await connectOnce();
  if (!connected) {
    bridge.close();
    return { ok: false, error: `Codex CDP endpoint not reachable on 127.0.0.1:${port}` };
  }

  // Lightweight self-healing watchdog (re-attaches on reload/window change + hot-reinjects if CrossMem updated on disk!)
  let missedReconnects = 0;
  const maxMissedReconnects = Math.max(1, Number(opts.maxMissedReconnects || 3));
  watchdogTimer = setInterval(async () => {
    if (stopped) return;
    try {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        const ok = await connectOnce();
        if (ok) {
          missedReconnects = 0;
        } else {
          missedReconnects += 1;
          if (opts.exitWhenClosed) {
            stop();
            if (typeof opts.onExit === 'function') opts.onExit();
          } else if (typeof opts.onDisconnected === 'function' && missedReconnects >= maxMissedReconnects) {
            stop();
            opts.onDisconnected();
          }
        }
      } else {
        missedReconnects = 0;
        const curSig = readFileSig();
        if (curSig !== lastFileSig) {
          await hotReloadIfBundleChanged(true);
          return;
        }
        const alive = await sendCdp('Runtime.evaluate', {
          returnByValue: true,
          expression: 'Boolean(document.getElementById("crossmem-codex-topbar-host"))',
        });
        if (alive?.result?.result?.value !== true) {
          await injectIntoCurrentPage();
        }
      }
    } catch {}
  }, 4000);
  watchdogTimer.unref?.();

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
    if (watchdogTimer) clearInterval(watchdogTimer);
    if (initialUpdateTimer) clearTimeout(initialUpdateTimer);
    if (updateTimer) clearInterval(updateTimer);
    try { ws?.close(); } catch {}
    bridge.close();
  }

  return {
    ok: true,
    port,
    stop,
    isConnected: () => Boolean(!stopped && ws && ws.readyState === WebSocket.OPEN),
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

  // 1. If Codex already has CDP open on `port`, attach immediately!
  const existing = await probeCodexCdp(port);
  if (existing) {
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
          '-NoProfile', '-Command',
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

  // Graceful macOS single-instance restart when regular Codex.app is already running without CDP
  if (!opts.launchedByClient && process.platform === 'darwin' && opts.restart) {
    try {
      const macRunning = (() => {
        try { execFileSync('pgrep', ['-x', 'Codex'], { stdio: 'ignore', timeout: 2000 }); return true; } catch { return false; }
      })();
      if (macRunning) {
        log('[CrossMem] Gracefully closing existing non-CDP Codex.app so it can relaunch with CrossMem Topbar...');
        try { execFileSync('osascript', ['-e', 'tell application "Codex" to quit'], { stdio: 'ignore', timeout: 4000 }); } catch {}
        const quitDeadline = Date.now() + 2600;
        while (Date.now() < quitDeadline) {
          try { execFileSync('pgrep', ['-x', 'Codex'], { stdio: 'ignore', timeout: 1000 }); } catch { break; }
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

/**
 * Creates a clean 1-click `Codex (CrossMem)` launcher:
 * - Windows: Desktop & Start Menu `.lnk` shortcuts via hidden VBS (zero console, zero WindowsApps edits).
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
  const { locksDir } = getPaths();
  fs.mkdirSync(locksDir, { recursive: true });
  const vbsPath = path.join(locksDir, 'launch-codex-crossmem.vbs');
  const nodeExe = process.execPath;
  const vbsBody = [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.Run """${nodeExe}"" ""${binScript}"" launch codex --port ${port} --restart", 0, False`,
    '',
  ].join('\r\n');
  fs.writeFileSync(vbsPath, vbsBody, 'utf8');

  const appInfo = discoverCodexDesktopApp();
  const iconLoc = appInfo?.exePath && fs.existsSync(appInfo.exePath) ? `${appInfo.exePath},0` : '';
  const created = [];
  if (!opts.dryRun) {
    // Resolve the REAL Windows Desktop (`[Environment]::GetFolderPath('Desktop')`) and Start Menu inside PowerShell
    // so OneDrive-redirected & localized Desktops (e.g. `OneDrive\Рабочий стол`, `OneDrive\桌面`) ALWAYS get the shortcut!
    const psLines = [
      '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
      '$ws = New-Object -ComObject WScript.Shell',
      '$desk = [Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)',
      '$sm = Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)) "Codex (CrossMem).lnk"',
      '$targets = @()',
      'if ($desk) { $targets += (Join-Path $desk "Codex (CrossMem).lnk") }',
      'if ($sm) { $targets += $sm }',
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
      ...(iconLoc ? [`    $s.IconLocation = '${iconLoc.replace(/'/g, "''")}'`] : []),
      '    $s.Save()',
      '    $out += $lnk',
      '  } catch {}',
      '}',
      '$out | ConvertTo-Json -Compress',
    ];
    try {
      const encoded = Buffer.from(psLines.join('\n'), 'utf16le').toString('base64');
      const rawOut = execFileSync('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 8000,
      }).trim();
      if (rawOut) {
        const parsed = JSON.parse(rawOut);
        if (Array.isArray(parsed)) created.push(...parsed);
        else if (typeof parsed === 'string') created.push(parsed);
      }
    } catch {}
  }
  return { ok: true, vbsPath, shortcuts: created, dryRun: Boolean(opts.dryRun) };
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
