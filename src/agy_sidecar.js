import fs from 'node:fs';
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
  syncNativeProjectsAndAutoLinks,
  unlinkProjectsManually,
} from './projects.js';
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
import { getRecordingProfiles, hasCompactProvider, profileTarget, saveUiProfile } from './profile_api.js';
import { setupProfileApps, syncAllIdeHooksForProfile } from './profile_hooks.js';
import { resolveActiveSession } from './session_api.js';
import {
  applyProfileToAllIdes,
  getPaths,
  loadConfig,
  loadProvidersSafe,
  patchConfig,
  resolveEffectiveConfig,
  patchIdeProfile,
  saveProviders,
  setChronicleMemoryPolicy,
} from './config.js';
import { getDatabaseStats, openDatabase } from './db.js';
import {
  buildAnonymizedBugReport,
  checkSubmittedBugReportsStatus,
  markBugReportSeen,
  runSelfDiagnostics,
  runSelfRepair,
  sendBugReportFollowup,
  submitBugReportToWorker,
} from './diagnostics.js';
import { getMediaL1, searchMedia } from './media.js';
import { getMediaStats } from './media_indexer.js';
import { indexAllSources } from './parsers/index.js';
import {
  deleteNamedConnection,
  getCustomProviderSettings,
  getGeminiUsageReport,
  getPacificDateKey,
  getProviderStatus,
  maskApiKey,
  saveCustomProviderSettings,
  saveNamedConnection,
  testProviderConnection,
} from './providers.js';
import { readSessionTurns, searchMemory } from './search.js';
import {
  getAllIdeHookStatuses,
  getIdeHookStatus,
  detectAntigravityFeaturesInstalled,
  detectDesktopApps,
  getAntigravityRadarHookStatus,
  getSessionHookSnapshot,
  getLastHookInjectionState,
} from './setup.js';
import { CROSSMEM_VERSION } from './mcp_server.js';
import { renderBrowserI18nScript } from './ui_i18n.js';
import {
  applyCrossmemUpdate,
  checkCrossmemUpdate,
  getCachedUpdateState,
  getCurrentCrossmemVersion,
  maybeAutoUpdateInBackground,
  readSessionContextUsage,
} from './updater.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UI_HTML_PATH = path.join(__dirname, 'agy_sidecar_ui.html');
import uiBundle from './ui_bundle.cjs';
const BIN_PATH = path.resolve(__dirname, '..', 'bin', 'crossmem.js');

function listMaskedKeys() {
  const p = loadProvidersSafe();
  const ptDay = getPacificDateKey();
  const keys = Array.isArray(p.geminiKeys) ? p.geminiKeys : [];
  return keys.map((k, idx) => ({
    id: String(k?.id || `k_${idx}`),
    label: String(k?.label || `Key #${idx + 1}`),
    masked: maskApiKey(k?.key || ''),
    disabled: Boolean(k?.disabled),
    usedToday: k?.usageDay === ptDay ? Number(k.rpdUsed || 0) : 0,
  }));
}

function normalizeSessionUid(raw) {
  const s = String(raw || '').trim();
  if (!s || (s.includes(':') && !s.startsWith('agy:'))) return '';
  return s.includes(':') ? s : `agy:${s}`;
}

/**
 * Pure testable handler suite for the AntiGravity chat-bound AUX_PANE Sidecar.
 * Receives the exact `conversationId` pushed by AntiGravity (`window.sidecar.conversationId`)
 * so plane counts, active radar lifts, scope isolation and Smart /compact match 1-in-1!
 */
export function createSidecarHandlers(opts = {}) {
  const getCfg = () => resolveEffectiveConfig(opts.config ? opts.config : loadConfig(), 'agy');
  const withDb = (fn) => {
    const dbPath = opts.dbPath || getPaths().dbPath;
    const db = opts.db || openDatabase(dbPath);
    const close = () => { if (!opts.db) { try { db.close(); } catch {} } };
    let result;
    try { result = fn(db, dbPath); } catch (err) { close(); throw err; }
    // Async compact may still read/write its cache after a provider response.
    if (result?.then) return Promise.resolve(result).finally(close);
    close();
    return result;
  };
  const getLocksDir = () => opts.locksDir || getPaths().locksDir;

  const resolveConv = (db, rawConvId, overrideProjectKey = '') => {
    const sessionUid = normalizeSessionUid(rawConvId);
    const session = sessionUid ? resolveActiveSession(db, { hostSource: 'agy', sessionUid }) : null;
    const noActiveChat = !sessionUid;
    const activeProjectKey = session?.projectKey || 'global-unassigned';
    const wantProj = String(overrideProjectKey || '').trim();
    const filterKey = noActiveChat
      ? '__agy_no_active_chat__'
      : ((!wantProj || wantProj === 'current') ? activeProjectKey : wantProj);
    return { sessionUid, session, noActiveChat, activeProjectKey, filterKey };
  };

  return {
    getHtml() {
      return fs.readFileSync(UI_HTML_PATH, 'utf8');
    },

    getI18nScript() {
      return renderBrowserI18nScript();
    },

    getUnifiedUiScript() {
      return uiBundle.unifiedSource();
    },

    saveUiPrefs(data = {}) {
      return saveUiProfile(data, 'agy');
    },

    applyProfileToAll(data = {}) {
      const sections = Array.isArray(data.sections) && data.sections.length ? data.sections : ['chronicle', 'ui', 'modules'];
      const r = applyProfileToAllIdes('agy', sections);
      if (r?.ok && r.appliedSections?.includes('chronicle')) {
        const failure = syncAllIdeHooksForProfile(r.config, 'all', r.config.chronicle);
        if (failure) Object.assign(r, failure);
      }
      return r;
    },

    async checkUpdate(data = {}) {
      return checkCrossmemUpdate(getCfg(), { channel: data?.channel });
    },

    async applyUpdate(data = {}) {
      const r = await applyCrossmemUpdate(getCfg(), { channel: data?.channel });
      return { ...r, updateState: getCachedUpdateState(getCfg()) };
    },

    getState: function getState(data = {}) {
      // Keep the ordinary sidecar snapshot synchronous for older hosts.
      if (data.refreshCli) return refreshInstalledClis({ force: true })
        .then(() => getState({ ...data, refreshCli: false }));
      const cfg = getCfg();
      const uiPrefs = (cfg?.ui && typeof cfg.ui === 'object') ? { ...cfg.ui } : { lang: '', firstSeenAt: 0, starPromptDone: false, lastSeenWhatsNewVersion: '' };
      if (!Number(uiPrefs.firstSeenAt)) {
        uiPrefs.firstSeenAt = Date.now();
        try { patchConfig({ ui: { firstSeenAt: uiPrefs.firstSeenAt } }); } catch {}
      }
      return withDb((db, dbPath) => {
        try { syncNativeProjectsAndAutoLinks(db, cfg, { skipGit: true }); } catch {}
        const ctx = resolveConv(db, data.conversationId || data.sessionUid || '', data.projectKey || '');
        const chronicle = listChronicleCardsByPlanes(db, {
          ...chronicleViewOptions(data),
          projectKey: ctx.filterKey,
          sessionUid: ctx.sessionUid,
          hostSource: 'agy',
          cfg,
        });
        const activeLabelRaw = ctx.noActiveChat ? '' : (chronicle.filterProjectLabel || ctx.session?.projectLabel || ctx.activeProjectKey);
        let activeProjectLabel = String(activeLabelRaw || '');
        if (activeProjectLabel.includes('%')) {
          try { activeProjectLabel = decodeURIComponent(activeProjectLabel); } catch {}
        }
        const lastHookInjection = !ctx.noActiveChat
          ? getLastHookInjectionState(getLocksDir(), ctx.sessionUid, chronicle.filterProjectKey || ctx.activeProjectKey)
          : null;
        const ps = getProviderStatus(cfg);
        const cp = getCustomProviderSettings(cfg);
        const hasAi = hasCompactProvider(cfg, ps, cp);
        maybeAutoUpdateInBackground(cfg);
        return {
          ok: true,
          version: getCurrentCrossmemVersion() || CROSSMEM_VERSION,
          features: UI_FEATURES,
          hostSource: 'agy',
          wrappedPort: Number(process.env.CROSSMEM_DAEMON_PORT || 39229),
          noActiveChat: ctx.noActiveChat,
          contextUsage: readSessionContextUsage(db, cfg, ctx.session),
          updateState: getCachedUpdateState(cfg),
          conversationId: String(data.conversationId || '').trim(),
          sessionUid: ctx.sessionUid,
          activeSession: ctx.session,
          activeProjectKey: ctx.noActiveChat ? '' : (chronicle.filterProjectKey || ctx.activeProjectKey),
          activeProjectLabel: ctx.noActiveChat ? '' : (activeProjectLabel === 'global-unassigned' ? 'Без папки' : activeProjectLabel),
          chronicle,
          lastHookInjection,
          hookStatus: getAntigravityRadarHookStatus(),
          allHookStatuses: getAllIdeHookStatuses({ cfg }),
          recordingProfiles: getRecordingProfiles(opts.config),
          database: getDatabaseStats(db, dbPath),
          mediaStats: getMediaStats(db),
          provider: ps,
          customProvider: cp,
          hasAiProvider: hasAi,
          usage: getGeminiUsageReport(cfg),
          keys: listMaskedKeys(),
          cliTools: detectInstalledClis({ fetchModels: false }),
          hotPool: getHotCliPoolStatus(),
          defaultCliModels: DEFAULT_CLI_MODELS,
          curatedCliModels: CURATED_CLI_MODELS,
          desktopApps: detectDesktopApps(cfg),
          antigravityFeatures: detectAntigravityFeaturesInstalled(cfg),
          config: { ...cfg, ui: uiPrefs },
          modules: cfg.modules || {},
          searchPrefs: cfg.search || {},
          uiPrefs,
        };
      });
    },

    getContextPreview(data = {}) {
      const cfg = getCfg();
      return withDb((db) => {
        const ctx = resolveConv(db, data.conversationId || data.sessionUid || '', data.projectKey || '');
        if (ctx.noActiveChat) return { ok: true, noActiveChat: true, currentRendered: '', lastInjected: null };
        const pk = ctx.filterKey === '__agy_no_active_chat__' ? ctx.activeProjectKey : ctx.filterKey;
        const sc = buildChronicleShowcase(db, cfg, {
          workspace: pk,
          sessionUid: ctx.sessionUid,
          hostSource: 'agy',
          preset: cfg.showcasePreset || 'compact',
        });
        const lastInjected = pk === ctx.activeProjectKey && !ctx.session?.isNewEmptyChat
          ? getSessionHookSnapshot(getLocksDir(), ctx.sessionUid, pk, 'agy') : null;
        return {
          ok: true,
          projectKey: pk,
          sessionUid: ctx.sessionUid,
          currentRendered: sc?.ok ? sc.rendered : '',
          currentTokens: Number(sc?.approxTokens || 0),
          lastInjected,
        };
      });
    },

    savePolicy(data = {}) {
      const cfg = getCfg();
      const pk = String(data.projectKey || '').trim();
      if (!pk || pk === 'all') return { ok: false, error: 'projectKey is required' };
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      const extList = Array.isArray(data.externalSources) ? data.externalSources : undefined;
      const incExt = typeof data.includeExternal === 'boolean'
        ? data.includeExternal
        : (extList ? extList.length > 0 : undefined);
      return setChronicleMemoryPolicy(
        {
          projectKey: pk,
          ...(sessionUid ? { sessionUid } : {}),
          ...(data.scope ? { scope: data.scope } : {}),
          hostSource: data.hostSource || 'agy',
          ...(typeof incExt === 'boolean' ? { includeExternal: incExt } : {}),
          ...(extList ? { externalSources: extList } : {}),
        },
        { cfg }
      );
    },

    historySync(data = {}) {
      return withDb(db => historySyncAction(db, getCfg(), {
        ...data, sessionUid: normalizeSessionUid(data.sessionUid || data.conversationId || ''),
      }, 'agy'));
    },

    consolidateMemory(data = {}) {
      return withDb(db => consolidateMemoryAction(db, getCfg(), data));
    },

    saveCard(data = {}) {
      const cfg = getCfg();
      return withDb((db) => saveChronicleCard(db, cfg, { ...data, actor: 'user:agy-sidecar' }));
    },

    turnJobs(data, retry) {
      return withDb(db => handleTurnJobs(db, getCfg(), 'agy', data, retry));
    },
    async extractChronicle(data = {}) {
      const cfg = getCfg();
      return withDb(async (db) => {
        const ctx = resolveConv(db, data.conversationId || data.sessionUid || '');
        if (!ctx.sessionUid) return { ok: false, error: 'Откройте чат для обновления памяти.' };
        try { indexAllSources(db, cfg, { sources: ['agy'], skipGit: true }); } catch {}
        const res = await processCompletedTurns(db, cfg, {
          projectKey: ctx.activeProjectKey, sessionUid: ctx.sessionUid, source: 'agy',
        });
        return { ...res, appliedCount: Array.isArray(res?.applied) ? res.applied.length : 0 };
      });
    },

    async compactPlan(data = {}) {
      const cfg = getCfg();
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      if (!sessionUid) return { ok: false, error: 'Откройте чат для запуска /compact.' };
      return withDb(db => analyzeCompact(db, cfg, {
        ...data, sessionUid, hostSource: 'agy', lang: data.lang || 'ru',
      }, { fetchImpl: opts.fetchImpl }));
    },

    compactCompile: compileCompact,

    search(data = {}) {
      const cfg = getCfg();
      const q = String(data.q || data.query || '').trim();
      if (!q) return { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 };
      const area = String(data.searchArea || data.scope || 'all').toLowerCase();
      const current = area === 'current' || area === 'chat';
      const activeSessionUid = ['1', 'true'].includes(String(data.isNewEmptyChat)) ? '' : normalizeSessionUid(data.sessionUid || data.conversationId);
      if (current && !activeSessionUid) return { ok: true, hits: [], chronicleHits: [], mediaHits: [], elapsedMs: 0 };
      const sources = String(data.sources || data.source || '').split(',').map(s => s.trim()).filter(s => s && s !== 'all');
      return withDb((db) => searchMemory(db, cfg, {
        query: q,
        sources: current ? ['agy'] : sources.length ? sources : undefined,
        scope: area === 'project' ? 'project' : 'all',
        workspace: area === 'project' ? data.workspace || data.projectKey : undefined,
        sessionUid: current ? activeSessionUid : undefined,
        activeSessionUid,
        role: data.role === 'agent' ? 'assistant' : data.role,
        includeSubagents: data.includeSubagents === true || data.subagents === '1',
        limit: Math.max(1, Math.min(30, Number(data.limit || 16))),
        includeChronicle: !current,
        includeMedia: !current,
      }));
    },

    turns(data = {}) {
      const cfg = getCfg();
      const from = Number(data.turnFrom || 0);
      const to = data.turnTo !== undefined ? Number(data.turnTo) : from + 11;
      return withDb((db) => readSessionTurns(db, cfg, {
        sessionUid: String(data.sessionUid || '').trim(),
        turnFrom: from,
        turnTo: to,
        maxChars: 24_000,
      }));
    },

    media(data = {}) {
      return withDb((db) => {
        if (data.sha256) return getMediaL1(db, String(data.sha256).trim());
        return searchMedia(db, {
          query: String(data.q || data.query || '').trim(),
          kind: data.kind && data.kind !== 'all' ? String(data.kind) : undefined,
          limit: Math.max(1, Math.min(40, Number(data.limit || 24))),
        });
      });
    },

    saveProviders(data = {}) {
      const target = profileTarget(data.targetIde, 'agy');
      if (!target) return { ok: false, error: 'Unknown target IDE' };
      const hostIde = target === 'all' ? 'agy' : target;
      const saved = saveCustomProviderSettings({ ...data, hostIde });
      if (saved.ok === false) return saved;
      if (['on_demand', 'session_start', 'every_turn'].includes(data.injectMode)) {
        patchIdeProfile(hostIde, { chronicle: { injectModeExplicit: true } });
      }
      const cfg = target === 'all' ? applyProfileToAllIdes(hostIde, ['chronicle']).config
        : resolveEffectiveConfig(loadConfig(), hostIde);
      const hookFailure = syncAllIdeHooksForProfile(cfg, target, data);
      if (hookFailure) return hookFailure;
      return {
        ...saved,
        ok: true,
        activeProfile: target,
        providerStatus: getProviderStatus(cfg),
        hookStatus: getIdeHookStatus(hostIde),
      };
    },

    async testProvider(data = {}) {
      const target = profileTarget(data.targetIde, 'agy');
      if (!target) return { ok: false, error: 'Unknown target IDE' };
      const cfg = resolveEffectiveConfig(opts.config || loadConfig(), target);
      const res = await testProviderConnection(cfg, {
        keyId: data.keyId || undefined,
        provider: data.provider || (data.runner ? `cli:${data.runner}` : cfg?.chronicle?.provider),
        connectionId: data.connectionId || undefined,
        model: data.model || undefined,
        timeoutMs: 45_000,
      });
      return { ...res, hotPool: getHotCliPoolStatus() };
    },

    saveConnection(data = {}) {
      return saveNamedConnection(data || {});
    },

    deleteConnection(data = {}) {
      return deleteNamedConnection(String(data.id || '').trim());
    },

    manageKeys(data = {}) {
      const action = String(data.action || '').toLowerCase();
      const p = loadProvidersSafe();
      if (!Array.isArray(p.geminiKeys)) p.geminiKeys = [];
      if (action === 'add') {
        const raw = String(data.keyValue || data.apiKey || '').trim();
        if (raw.length < 10) return { ok: false, error: 'Ключ слишком короткий.' };
        if (!p.geminiKeys.some((k) => String(k?.key || '').trim() === raw)) {
          p.geminiKeys.push({
            id: `k_${Date.now().toString(36)}`,
            label: String(data.label || `Key #${p.geminiKeys.length + 1}`).trim().slice(0, 32),
            key: raw,
            disabled: false,
            usageDay: getPacificDateKey(),
            rpdUsed: 0,
            addedAt: Date.now(),
          });
          saveProviders(p);
        }
        return { ok: true, keys: listMaskedKeys() };
      }
      if (action === 'toggle') {
        const hit = p.geminiKeys.find((k) => String(k?.id) === String(data.id || ''));
        if (!hit) return { ok: false, error: 'Key not found' };
        hit.disabled = !hit.disabled;
        saveProviders(p);
        return { ok: true, keys: listMaskedKeys() };
      }
      if (action === 'delete' || action === 'remove') {
        p.geminiKeys = p.geminiKeys.filter((k) => String(k?.id) !== String(data.id || ''));
        saveProviders(p);
        return { ok: true, keys: listMaskedKeys() };
      }
      return { ok: false, error: 'Unknown key action' };
    },

    setupIde(data = {}) {
      const targets = Array.isArray(data.targets) ? data.targets : (data.target ? [data.target] : []);
      const result = setupProfileApps({ targets, binScript: BIN_PATH });
      return { ...result, desktopApps: detectDesktopApps(getCfg()) };
    },

    assignProject(data = {}) {
      const cfg = getCfg();
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      return withDb((db) => reassignSessionProject(db, cfg, { ...data, sessionUid }));
    },

    previewBranchMerge(data = {}) {
      const cfg = getCfg();
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      return withDb((db) => previewBranchMerge(db, cfg, { projectKey: data.projectKey || '', sessionUid }));
    },

    mergeBranch(data = {}) {
      const cfg = getCfg();
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      return withDb((db) => mergeBranchToProject(db, cfg, { ...data, sessionUid }));
    },

    linkProject(data = {}) {
      const cfg = getCfg();
      const fn = data.action === 'unlink' ? unlinkProjectsManually : linkProjectsManually;
      return withDb((db) => fn(db, cfg, data.projectKeyA || '', data.projectKeyB || ''));
    },

    migrateProject(data = {}) {
      const cfg = getCfg();
      const sessionUid = normalizeSessionUid(data.sessionUid || data.conversationId || '');
      const targetProjectKey = String(data.targetProjectKey || '').trim();
      return withDb((db) => {
        const moved = reassignSessionProject(db, cfg, {
          sessionUid,
          targetProjectKey,
          moveSessionCards: data.moveSessionCards !== false,
          createManual: Boolean(data.createManual),
        });
        if (!moved?.ok) return moved || { ok: false, error: 'Failed to assign project' };
        const brief = compileProjectMigrationBrief(db, cfg, {
          sessionUid,
          projectKey: moved.projectKey || targetProjectKey,
          targetProjectLabel: moved.projectLabel || targetProjectKey,
        });
        return {
          ok: true,
          nativeCreated: false,
          projectKey: moved.projectKey,
          projectLabel: moved.projectLabel,
          movedCards: Number(moved.movedCards || 0),
          briefPrompt: brief?.prompt || brief?.briefPrompt || '',
        };
      });
    },

    reindex() {
      const cfg = getCfg();
      return withDb((db) => indexAllSources(db, cfg, { force: false, skipGit: true }));
    },

    async getDiagnostics(data = {}) {
      const cfg = getCfg();
      return withDb((db) => runSelfDiagnostics({
        db,
        dbPath,
        cfg,
        hostSource: String(data?.hostSource || 'agy'),
      }));
    },

    async repairDiagnostics(data = {}) {
      const cfg = getCfg();
      return withDb((db) => runSelfRepair({
        db,
        dbPath,
        cfg,
        hostSource: String(data?.hostSource || 'agy'),
        reloadAgy: true,
      }));
    },

    async buildBugReport(data = {}) {
      const cfg = getCfg();
      const diag = (data?.diagnostics && typeof data.diagnostics === 'object')
        ? data.diagnostics
        : await withDb((db) => runSelfDiagnostics({ db, dbPath, cfg, hostSource: String(data?.hostSource || 'agy') }));
      return buildAnonymizedBugReport(diag, { userNote: data?.userNote || '' });
    },

    async submitBugReport(data = {}) {
      const cfg = getCfg();
      const diag = (data?.diagnostics && typeof data.diagnostics === 'object')
        ? data.diagnostics
        : await withDb((db) => runSelfDiagnostics({ db, dbPath, cfg, hostSource: String(data?.hostSource || 'agy') }));
      return submitBugReportToWorker(diag, { cfg, userNote: data?.userNote || '' });
    },

    async getSubmittedBugReports(data = {}) {
      return checkSubmittedBugReportsStatus({ cfg: getCfg(), force: Boolean(data?.force) });
    },

    markBugReportSeen(data = {}) {
      return markBugReportSeen(String(data?.reportId || ''));
    },

    async replyBugReport(data = {}) {
      return sendBugReportFollowup({
        reportId: String(data?.reportId || ''),
        message: String(data?.message || ''),
      }, { cfg: getCfg() });
    },
  };
}

async function runAsSidecar() {
  const { SidecarApp, Response } = await import('sidecar_sdk');
  const app = new SidecarApp();
  const h = createSidecarHandlers();

  startHotCliBroker().catch(() => {});
  process.once('SIGTERM', () => { try { stopHotCliBroker(); } catch {} process.exit(0); });
  process.once('SIGINT', () => { try { stopHotCliBroker(); } catch {} process.exit(0); });

  const convFrom = (data) => data?.conversationId || app.config.conversationId || '';

  app.page('/', () => new Response(h.getHtml(), { contentType: 'text/html; charset=utf-8' }));
  app.page('/i18n.js', () => new Response(h.getI18nScript(), { contentType: 'application/javascript; charset=utf-8' }));
  app.page('/unified_ui.js', () => new Response(h.getUnifiedUiScript(), { contentType: 'application/javascript; charset=utf-8' }));
  app.api('/api/ui-prefs', (d) => h.saveUiPrefs(d), 'POST');
  app.api('/api/update/check', (d) => h.checkUpdate(d), 'GET');
  app.api('/api/update/apply', (d) => h.applyUpdate(d), 'POST');
  app.api('/api/state', (d) => h.getState({ ...d, conversationId: convFrom(d) }), 'GET');
  app.api('/api/context-preview', (d) => h.getContextPreview({ ...d, conversationId: convFrom(d) }), 'GET');
  app.api('/api/chronicle/policy', (d) => h.savePolicy({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/assign-project', (d) => h.assignProject({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/branch-merge-preview', (d) => h.previewBranchMerge({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/branch-merge', (d) => h.mergeBranch({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/project-link', (d) => h.linkProject(d), 'POST');
  app.api('/api/chronicle/migrate-project', (d) => h.migrateProject({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/save', (d) => h.saveCard(d), 'POST');
  app.api('/api/chronicle/history-sync', (d) => h.historySync(d), 'POST');
  app.api('/api/chronicle/consolidate', (d) => h.consolidateMemory(d), 'POST');
  app.api('/api/chronicle/extract', (d) => h.extractChronicle({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/chronicle/jobs', (d) => h.turnJobs(d, false), 'GET');
  app.api('/api/chronicle/jobs', (d) => h.turnJobs(d, true), 'POST');
  app.api('/api/compact/plan', (d) => h.compactPlan({ ...d, conversationId: convFrom(d) }), 'POST');
  app.api('/api/compact/compile', (d) => h.compactCompile(d), 'POST');
  app.api('/api/search', (d) => h.search({ ...d, conversationId: convFrom(d) }), 'GET');
  app.api('/api/turns', (d) => h.turns(d), 'GET');
  app.api('/api/media', (d) => h.media(d), 'GET');
  app.api('/api/providers', (d) => h.saveProviders(d), 'POST');
  app.api('/api/profile/apply-all', (d) => h.applyProfileToAll(d), 'POST');
  app.api('/api/providers/test', (d) => h.testProvider(d), 'POST');
  app.api('/api/connections/save', (d) => h.saveConnection(d), 'POST');
  app.api('/api/connections/delete', (d) => h.deleteConnection(d), 'POST');
  app.api('/api/keys', (d) => h.manageKeys(d), 'POST');
  app.api('/api/setup', (d) => h.setupIde(d), 'POST');
  app.api('/api/reindex', () => h.reindex(), 'POST');
  app.api('/api/diagnostics', (d) => h.getDiagnostics(d), 'GET');
  app.api('/api/diagnostics/repair', (d) => h.repairDiagnostics(d), 'POST');
  app.api('/api/diagnostics/report-bundle', (d) => h.buildBugReport(d), 'POST');
  app.api('/api/diagnostics/submit', (d) => h.submitBugReport(d), 'POST');
  app.api('/api/diagnostics/reports', (d) => h.getSubmittedBugReports(d), 'GET');
  app.api('/api/diagnostics/reports/seen', (d) => h.markBugReportSeen(d), 'POST');
  app.api('/api/diagnostics/reports/reply', (d) => h.replyBugReport(d), 'POST');

  await app.run();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runAsSidecar().catch((err) => {
    console.error('[crossmem-sidecar] fatal:', err?.message || err);
    process.exit(1);
  });
}
