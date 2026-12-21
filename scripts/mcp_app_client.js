// Source for src/mcp_app.html inline bundle (SEP-1865 MCP App for Codex / Claude / Cursor).
// Uses the EXACT same 1-in-1 AntiGravity Features UI engine (`../src/unified_ui.js`) & 12-language dictionary (`../src/ui_i18n.js`).
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import {
  CROSSMEM_LINKS,
  CROSSMEM_SPOTLIGHT_AUTO_POPUP,
  CROSSMEM_SPOTLIGHT_ID,
  CROSSMEM_SPOTLIGHT_MIN_AGE_MS,
  CROSSMEM_STAR_MIN_AGE_MS,
  CROSSMEM_WHATS_NEW_VERSION,
  UI_LANGS,
  UI_STRINGS,
  resolveUiLang,
} from '../src/ui_i18n.js';
import '../src/unified_ui.js';

function parseToolPayload(res) {
  if (!res) return { ok: false, error: 'Empty response' };
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent;
  }
  const txt = Array.isArray(res.content)
    ? res.content.map((c) => (c && c.type === 'text' ? c.text : '')).join('\n').trim()
    : '';
  try {
    return JSON.parse(txt);
  } catch {
    return { ok: !res.isError, text: txt, error: res.isError ? txt : undefined };
  }
}

const app = new App(
  { name: 'CrossMem', version: CROSSMEM_WHATS_NEW_VERSION },
  { availableDisplayModes: ['inline', 'fullscreen', 'pip'] }
);
let canSendMessage = false;
let currentDisplayMode = 'inline';
let availableDisplayModes = ['inline'];
let detectedHostSource = '';

function inferHostFromName(rawName) {
  const s = String(rawName || '').toLowerCase();
  if (/codex|openai|chatgpt/.test(s)) return 'codex';
  if (/claude|anthropic/.test(s)) return 'claude';
  if (/antigravity|\bagy\b/.test(s)) return 'agy';
  if (/opencode|open-code/.test(s)) return 'opencode';
  if (/\bkiro\b|kiro[-_\s]/.test(s)) return 'kiro';
  return '';
}

async function callTool(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args });
  return parseToolPayload(res);
}

function applyThemeContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return;
  if (ctx.theme) {
    try { applyDocumentTheme(ctx.theme); } catch {}
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles && ctx.styles.variables) {
    try { applyHostStyleVariables(ctx.styles.variables); } catch {}
  }
  if (ctx.displayMode) currentDisplayMode = String(ctx.displayMode);
  if (Array.isArray(ctx.availableDisplayModes) && ctx.availableDisplayModes.length) {
    availableDisplayModes = ctx.availableDisplayModes.map(String);
  }
}

const adapter = {
  getOverview: ({ projectKey, sessionUid, hostSource, isNewEmptyChat } = {}) => callTool('memory_app_state', {
    action: 'overview',
    ...(isNewEmptyChat ? { isNewEmptyChat: true } : {}),
    ...(projectKey ? { projectKey } : {}),
    ...(sessionUid ? { sessionUid } : {}),
    ...((hostSource || detectedHostSource) ? { hostSource: hostSource || detectedHostSource } : {}),
  }),
  getChronicle: ({ projectKey, sessionUid, hostSource, isNewEmptyChat, ...view } = {}) => callTool('memory_app_state', {
    ...view, action: 'chronicle',
    ...(isNewEmptyChat ? { isNewEmptyChat: true } : {}),
    ...(projectKey ? { projectKey } : {}),
    ...(sessionUid ? { sessionUid } : {}),
    ...((hostSource || detectedHostSource) ? { hostSource: hostSource || detectedHostSource } : {}),
  }),
  getContextPreview: ({ projectKey, sessionUid, hostSource } = {}) => callTool('memory_app_state', {
    action: 'context_preview',
    ...(projectKey ? { projectKey } : {}),
    ...(sessionUid ? { sessionUid } : {}),
    ...((hostSource || detectedHostSource) ? { hostSource: hostSource || detectedHostSource } : {}),
  }),
  previewBranchMerge: ({ projectKey, sessionUid } = {}) => callTool('memory_app_state', {
    action: 'branch_merge_preview',
    ...(projectKey ? { projectKey } : {}),
    ...(sessionUid ? { sessionUid } : {}),
  }),
  mergeBranch: (d) => callTool('memory_app_settings', { action: 'branch_merge', ...d }),
  assignProject: (d) => callTool('memory_app_settings', { action: 'assign_project', ...d }),
  linkProject: ({ action, projectKeyA, projectKeyB }) => callTool('memory_app_settings', {
    action: 'project_link',
    linkAction: action === 'unlink' ? 'unlink' : 'link',
    projectKeyA,
    projectKeyB,
  }),
  migrateProject: (d) => callTool('memory_app_settings', { action: 'migrate_project', ...d }),
  savePolicy: (patch) => callTool('memory_app_settings', { action: 'policy', ...patch }),
  saveCard: (card) => callTool('memory_app_settings', { action: 'save_card', card }),
  historySync: (history) => callTool('memory_app_settings', {
    action: 'history_sync', history, hostSource: history?.hostSource || detectedHostSource || 'agy',
  }),
  consolidateMemory: (consolidate) => callTool('memory_app_settings', {
    action: 'consolidate_memory', consolidate, hostSource: consolidate?.hostSource || detectedHostSource || 'agy',
  }),
  extractChronicle: (d) => callTool('memory_app_settings', { action: 'extract_chronicle', ...d }),
  getTurnJobs: (d) => callTool('memory_app_state', { ...d, action: 'turn_jobs' }),
  getDiagnostics: (d) => callTool('memory_app_state', { ...d, action: 'diagnostics' }),
  repairDiagnostics: (d) => callTool('memory_app_settings', { action: 'repair_diagnostics', ...(d || {}) }),
  buildBugReport: (d) => callTool('memory_app_settings', { action: 'build_bug_report', userNote: d?.userNote || '' }),
  submitBugReport: (d) => callTool('memory_app_settings', { action: 'submit_bug_report', userNote: d?.userNote || '' }),
  getSubmittedBugReports: (d) => callTool('memory_app_state', { action: 'submitted_bug_reports', force: Boolean(d?.force) }),
  markBugReportSeen: (d) => callTool('memory_app_settings', { action: 'mark_bug_report_seen', reportId: d?.reportId || '' }),
  replyBugReport: (d) => callTool('memory_app_settings', { action: 'reply_bug_report', reportId: d?.reportId || '', message: d?.message || '' }),
  getBookmarks: (d) => callTool('memory_app_state', { action: 'bookmarks', ...(d || {}) }),
  saveBookmark: (d) => callTool('memory_app_settings', { action: 'save_bookmark', bookmark: d || {} }),
  deleteBookmark: (d) => callTool('memory_app_settings', { action: 'delete_bookmark', bookmarkId: typeof d === 'string' ? d : (d?.id || '') }),
  retryTurnJob: (d) => callTool('memory_app_settings', { ...d, action: 'retry_turn_job' }),
  search: ({ query, source, sources, searchArea, sessionUid, projectKey, role, includeSubagents, limit }) => callTool('memory_app_state', {
    action: 'search',
    query,
    ...(Array.isArray(sources) && sources.length ? { sources } : (source ? { source } : {})),
    ...(searchArea ? { scope: searchArea } : {}),
    ...(sessionUid ? { sessionUid } : {}),
    ...(projectKey ? { projectKey } : {}),
    ...(role && role !== 'all' ? { role } : {}),
    ...(includeSubagents ? { includeSubagents: true } : {}),
    limit: limit || 18,
  }),
  getMedia: ({ query, kind, limit }) => callTool('memory_app_state', {
    action: 'media',
    query: query || '',
    ...(kind ? { kind } : {}),
    limit: limit || 30,
  }),
  compactAnalyze: (d) => callTool('memory_app_compact', {
    action: 'analyze',
    ...d,
    ...((d?.hostSource || detectedHostSource) ? { hostSource: d?.hostSource || detectedHostSource } : {}),
  }),
  compactCompile: (d) => callTool('memory_app_compact', { action: 'compile', ...d }),
  // The isolated card can read status but cannot navigate the host's permissions.
  verifyCodexHooks: ({ force }) => callTool('memory_app_state', { action: 'verify_codex_hooks', force }),
  saveConfig: (patch) => callTool('memory_app_settings', {
    action: 'config',
    ...patch,
    ...(detectedHostSource ? { hostSource: detectedHostSource } : {}),
  }),
  applyProfileToAll: (d) => callTool('memory_app_settings', {
    action: 'apply_profile_all',
    sourceIde: d?.sourceIde || detectedHostSource || 'agy',
    sections: Array.isArray(d?.sections) ? d.sections : ['chronicle', 'ui', 'modules'],
    ...(detectedHostSource ? { hostSource: detectedHostSource } : {}),
  }),
  saveConnection: (d) => callTool('memory_app_settings', {
    action: 'save_connection',
    ...(d.id ? { connectionId: d.id } : {}),
    connectionProtocol: d.protocol,
    connectionLabel: d.label,
    connectionBaseUrl: d.baseUrl,
    connectionApiKey: d.apiKey,
    connectionModel: d.liveModel || d.model || '',
    connectionBackgroundModel: d.backgroundModel || d.liveModel || d.model || '',
    ...(d.targetIde ? { targetIde: d.targetIde } : {}),
    ...((d.hostSource || detectedHostSource) ? { hostSource: d.hostSource || detectedHostSource } : {}),
  }),
  deleteConnection: (d) => callTool('memory_app_settings', {
    action: 'delete_connection',
    connectionId: d?.id || '',
    ...(d?.targetIde ? { targetIde: d.targetIde } : {}),
    ...((d?.hostSource || detectedHostSource) ? { hostSource: d?.hostSource || detectedHostSource } : {}),
  }),
  refreshCliStatus: () => callTool('memory_app_state', { action: 'cli_status' }),
  testProvider: (d) => callTool('memory_app_settings', { action: 'test_provider', ...d }),
  manageKey: ({ action, id, label, keyValue, targetIde }) => {
    if (action === 'add') return callTool('memory_app_settings', { action: 'add_key', keyLabel: label, keyValue, ...(targetIde ? { targetIde } : {}) });
    if (action === 'toggle') return callTool('memory_app_settings', { action: 'toggle_key', keyId: id });
    if (action === 'enable-all') return callTool('memory_app_settings', { action: 'enable_all_keys' });
    return callTool('memory_app_settings', { action: 'delete_key', keyId: id });
  },
  setupIde: (setupTarget) => callTool('memory_app_settings', { action: 'setup_ide', setupTarget }),
  reindex: () => callTool('memory_app_settings', { action: 'reindex' }),
  saveUiPrefs: (patch) => callTool('memory_app_settings', {
    action: 'ui_prefs',
    ...(patch.targetIde ? { targetIde: patch.targetIde } : {}),
    ...(typeof patch.overlayEnabled === 'boolean' ? { overlayEnabled: patch.overlayEnabled } : {}),
    ...Object.fromEntries(['wizardDeferred','showSearchButton','showMemoryButton','showBookmarksButton','showContextButton']
      .filter(key => typeof patch[key] === 'boolean').map(key => [key, patch[key]])),
    ...(typeof patch.wizardCompleted === 'boolean' ? { wizardCompleted: patch.wizardCompleted } : {}),
    ...(patch.wizardResume ? { wizardResume: patch.wizardResume } : {}),
    ...(Array.isArray(patch.dismissedIdePrompts) ? { dismissedIdePrompts: patch.dismissedIdePrompts } : {}),
    ...(detectedHostSource ? { hostSource: detectedHostSource } : {}),
    ...(patch.lang ? { uiLang: patch.lang } : {}),
    ...(typeof patch.starPromptDone === 'boolean' ? { starPromptDone: patch.starPromptDone } : {}),
    ...(typeof patch.lastSeenWhatsNewVersion === 'string' ? { lastSeenWhatsNewVersion: patch.lastSeenWhatsNewVersion } : {}),
    ...(typeof patch.autoUpdate === 'boolean' ? { autoUpdate: patch.autoUpdate } : {}),
    ...(patch.updateChannel ? { updateChannel: patch.updateChannel } : {}),
    ...(typeof patch.ctxEnabled === 'boolean' ? { ctxEnabled: patch.ctxEnabled } : {}),
    ...(typeof patch.ctxTopbarIndicator === 'boolean' ? { ctxTopbarIndicator: patch.ctxTopbarIndicator } : {}),
    ...(typeof patch.ctxAutoAlert === 'boolean' ? { ctxAutoAlert: patch.ctxAutoAlert } : {}),
    ...(Number.isFinite(Number(patch.ctxAlertThreshold)) ? { ctxAlertThreshold: Number(patch.ctxAlertThreshold) } : {}),
    ...(patch.chatWidth ? { chatWidth: patch.chatWidth } : {}),
    ...(typeof patch.bookmarksEnabled === 'boolean' ? { bookmarksEnabled: patch.bookmarksEnabled } : {}),
    ...(typeof patch.quotaEnabled === 'boolean' ? { quotaEnabled: patch.quotaEnabled } : {}),
    ...(typeof patch.showLangPill === 'boolean' ? { showLangPill: patch.showLangPill } : {}),
  }),
  checkUpdate: (ch) => callTool('memory_app_settings', { action: 'check_update', ...(ch ? { updateChannel: ch } : {}) }),
  applyUpdate: (ch) => callTool('memory_app_settings', { action: 'apply_update', ...(ch ? { updateChannel: ch } : {}) }),
  getWrappedHost: () => detectedHostSource,
  openExternal: (url) => {
    try {
      if (typeof app.openLink === 'function') { void app.openLink({ url }); return; }
    } catch {}
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {}
  },
  sendToChat: async (text) => {
    if (canSendMessage && typeof app.sendMessage === 'function') {
      await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
    }
  },
  getDisplayModeState: () => ({ current: currentDisplayMode, available: availableDisplayModes.slice() }),
  requestDisplayMode: async (mode) => {
    if (typeof app.requestDisplayMode !== 'function') return { mode: currentDisplayMode };
    try {
      const res = await app.requestDisplayMode({ mode });
      if (res?.mode) currentDisplayMode = String(res.mode);
      return res || { mode: currentDisplayMode };
    } catch {
      return { mode: currentDisplayMode };
    }
  },
};

const i18nBundle = {
  version: CROSSMEM_WHATS_NEW_VERSION,
  spotlightId: CROSSMEM_SPOTLIGHT_ID,
  spotlightAutoPopup: CROSSMEM_SPOTLIGHT_AUTO_POPUP,
  spotlightMinAgeMs: CROSSMEM_SPOTLIGHT_MIN_AGE_MS,
  starMinAgeMs: CROSSMEM_STAR_MIN_AGE_MS,
  links: CROSSMEM_LINKS,
  langs: UI_LANGS,
  strings: UI_STRINGS,
};

const ui = window.mountCrossmemUnifiedUi(adapter, {
  i18n: i18nBundle,
  resolveLang: resolveUiLang,
  allowSessionPicker: false,
});

app.onhostcontextchanged = (ctx) => {
  applyThemeContext(ctx);
  if (ctx && ctx.locale && !ui.state.langManual) {
    ui.state.lang = resolveUiLang(ctx.locale, '');
  }
  ui.render();
};

let initialReceived = false;
app.ontoolresult = (res) => {
  const payload = parseToolPayload(res);
  // Only accept genuine overview payloads (ignore text-only stubs when host strips structuredContent on tab restore!)
  if (payload && payload.ok && (payload.database || payload.activeSession || payload.config)) {
    initialReceived = true;
    if (detectedHostSource && !payload.hostSource) payload.hostSource = detectedHostSource;
    void ui.init(payload);
  }
};

(async () => {
  try {
    await app.connect();
    const hostVer = typeof app.getHostVersion === 'function' ? app.getHostVersion() : null;
    const hs = inferHostFromName(hostVer?.name || hostVer?.title || '');
    if (hs) {
      detectedHostSource = hs;
      ui.state.hostSource = hs;
    }
    const hostCtx = typeof app.getHostContext === 'function' ? app.getHostContext() : null;
    applyThemeContext(hostCtx);
    const caps = typeof app.getHostCapabilities === 'function' ? app.getHostCapabilities() : null;
    canSendMessage = Boolean(caps?.message?.text || caps?.messages);
    if (!initialReceived) {
      setTimeout(() => {
        if (!initialReceived) void ui.init();
      }, 250);
    }
  } catch {
    void ui.init();
  }
})();
