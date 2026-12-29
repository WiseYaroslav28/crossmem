// Browser transport shared by Web UI and host bridges. No host globals required on load.
function createCrossmemHttpAdapter(api, origin = '') {
  const VALID_HOSTS = new Set(['agy', 'codex', 'claude', 'opencode', 'kiro']);
  let lastHost = '';
  const adapter = {
    getOverview: (d) => {
      const p = new URLSearchParams();
      if (d?.sessionUid) p.set('session', d.sessionUid);
      if (d?.isNewEmptyChat) p.set('isNewEmptyChat', '1');
      if (d?.hostSource) {
        p.set('host', d.hostSource);
        const norm = String(d.hostSource).trim().toLowerCase();
        if (VALID_HOSTS.has(norm)) lastHost = norm;
      }
      const qs = p.toString();
      return api('/api/status' + (qs ? '?' + qs : ''));
    },
    getChronicle: ({ projectKey, sessionUid, hostSource, isNewEmptyChat, ...view }) => {
      const p = new URLSearchParams();
      for (const key of ['viewScope','viewSource','viewQuery','cardId','sourceAnchorIndex','sourceOffset','viewPlane','viewPinned','offset','limit']) {
        if (view[key] != null && view[key] !== '') p.set(key, String(view[key]));
      }
      if (isNewEmptyChat) p.set('isNewEmptyChat', '1');
      if (projectKey) p.set('projectKey', projectKey);
      if (sessionUid) p.set('sessionUid', sessionUid);
      if (hostSource) p.set('hostSource', hostSource);
      return api('/api/chronicle/planes?' + p.toString());
    },
    getContextPreview: ({ projectKey, sessionUid, hostSource }) => {
      const p = new URLSearchParams();
      if (projectKey) p.set('projectKey', projectKey);
      if (sessionUid) p.set('sessionUid', sessionUid);
      if (hostSource) p.set('hostSource', hostSource);
      return api('/api/chronicle/context-preview?' + p.toString());
    },
    savePolicy: (patch) => api('/api/chronicle/policy', 'POST', patch),
    saveCard: (card) => api('/api/chronicle/save', 'POST', card),
    historySync: (data) => api('/api/chronicle/history-sync', 'POST', data),
    consolidateMemory: (data) => api('/api/chronicle/consolidate', 'POST', data),
    extractChronicle: (d) => api('/api/chronicle/extract', 'POST', d),
    getTurnJobs: (d) => api('/api/chronicle/jobs?' + new URLSearchParams(d)),
    retryTurnJob: (d) => api('/api/chronicle/jobs', 'POST', d),
    previewBranchMerge: (d) => api('/api/chronicle/branch-merge-preview', 'POST', d),
    mergeBranch: (d) => api('/api/chronicle/branch-merge', 'POST', d),
    assignProject: (d) => api('/api/chronicle/assign-project', 'POST', d),
    linkProject: (d) => api('/api/chronicle/project-link', 'POST', d),
    migrateProject: (d) => api('/api/chronicle/migrate-project', 'POST', d),
    search: ({ query, source, sources, searchArea, sessionUid, projectKey, role, includeSubagents, limit }) => {
      const p = new URLSearchParams({ q: query || '', limit: String(limit || 18) });
      if (Array.isArray(sources) && sources.length) p.set('sources', sources.join(','));
      else if (source) p.set('sources', source);
      if (searchArea) p.set('scope', searchArea);
      if (sessionUid) p.set('sessionUid', sessionUid);
      if (projectKey) p.set('workspace', projectKey);
      if (role && role !== 'all') p.set('role', role);
      if (includeSubagents) p.set('subagents', '1');
      return api('/api/search?' + p.toString());
    },
    getMedia: ({ query, kind, limit }) => {
      const p = new URLSearchParams({ q: query || '', limit: String(limit || 30) });
      if (kind) p.set('kind', kind);
      return api('/api/media?' + p.toString());
    },
    compactAnalyze: (d, onProgress) => api('/api/compact/plan', 'POST', d, onProgress),
    compactCompile: (d) => api('/api/compact/compile', 'POST', d),
    saveConfig: (patch) => {
      const body = {};
      const effTarget = patch.targetIde || lastHost;
      if (effTarget) body.targetIde = effTarget;
      if (patch.enabledSources) body.enabledSources = patch.enabledSources;
      if (typeof patch.strictWorkspace === 'boolean') body.strictWorkspace = patch.strictWorkspace;
      for (const sk of ['smartSearch', 'graphEnabled', 'vectorEnabled', 'vectorModel', 'embeddingProvider', 'ollamaEmbedModel', 'geminiEmbedModel', 'rerankEnabled', 'rerankEngine']) {
        if (patch[sk] !== undefined) body[sk] = patch[sk];
      }
      if (patch.modules && typeof patch.modules === 'object') body.modules = patch.modules;
      const ch = {};
      const chSrc = patch.chronicle && typeof patch.chronicle === 'object' ? { ...patch.chronicle, ...patch } : patch;
      for (const k of ['provider', 'model', 'recordEnabled', 'injectMode', 'waitForFreshMemory', 'decisionGate', 'decisionCap', 'keyRotation', 'twoPhase', 'routing', 'activeConnectionId', 'realtimeStopHook', 'radarEnabled', 'autoSleepDeep']) {
        if (chSrc[k] !== undefined) ch[k] = chSrc[k];
      }
      if (Object.keys(ch).length) body.chronicle = ch;
      return api('/api/config', 'POST', body);
    },
    getVectorStatus: (d) => {
      const p = new URLSearchParams();
      if (d?.embeddingProvider) p.set('provider', d.embeddingProvider);
      if (d?.modelProfile) p.set('model', d.modelProfile);
      if (d?.ollamaEmbedModel) p.set('ollamaModel', d.ollamaEmbedModel);
      if (d?.geminiEmbedModel) p.set('geminiModel', d.geminiEmbedModel);
      const qs = p.toString();
      return api('/api/vectors/status' + (qs ? '?' + qs : ''));
    },
    vectorInstall: (d) => api('/api/vectors/install', 'POST', d || {}),
    vectorSync: (d) => api('/api/vectors/sync', 'POST', d || {}),
    vectorPrune: (d) => api('/api/vectors/prune', 'POST', d || {}),
    vectorAbort: () => api('/api/vectors/abort', 'POST', {}),
    vectorUninstall: (d) => api('/api/vectors/uninstall', 'POST', d || {}),
    installAgyFeatures: (d) => api('/api/setup/install-agy-features', 'POST', d || {}),
    saveConnection: (d) => api('/api/connections/save', 'POST', (d && !d.hostSource && lastHost) ? { ...d, hostSource: lastHost } : d),
    deleteConnection: (d) => api('/api/connections/delete', 'POST', (d && !d.hostSource && lastHost) ? { ...d, hostSource: lastHost } : d),
    refreshCliStatus: () => api('/api/cli/status?force=1'),
    testProvider: (d) => api('/api/providers/test', 'POST', d),
    manageKey: (d) => {
      const act = d.action === 'delete' ? 'remove' : d.action;
      return api('/api/keys', 'POST', {
        action: act,
        id: d.id,
        label: d.label,
        apiKey: d.keyValue,
        ...(d.targetIde ? { targetIde: d.targetIde } : {}),
        ...(typeof d.autoActivate === 'boolean' ? { autoActivate: d.autoActivate } : {}),
        ...(typeof d.fromWizard === 'boolean' ? { fromWizard: d.fromWizard } : {}),
        ...(typeof d.markWizardCompleted === 'boolean' ? { markWizardCompleted: d.markWizardCompleted } : {}),
      });
    },
    setupIde: (target) => api('/api/setup', 'POST', { targets: [target] }),
    reindex: () => api('/api/index', 'POST', {}),
    saveUiPrefs: (patch) => api('/api/ui-prefs', 'POST', (patch && !patch.targetIde && lastHost) ? { ...patch, targetIde: lastHost } : patch),
    applyProfileToAll: (d) => api('/api/profile/apply-all', 'POST', d || {}),
    getKbStatus: () => api('/api/kb/status'),
    kbManageDir: (d) => api('/api/kb/dirs', 'POST', d || {}),
    kbMirror: (d) => api('/api/kb/mirror', 'POST', d || {}),
    importMemory: (d) => api('/api/import', 'POST', d || {}),
    checkUpdate: (ch) => api('/api/update/check' + (ch ? ('?channel=' + encodeURIComponent(ch)) : '')),
    applyUpdate: (ch) => api('/api/update/apply', 'POST', ch ? { channel: ch } : {}),
    getDiagnostics: (d) => api('/api/diagnostics' + (d?.hostSource ? ('?hostSource=' + encodeURIComponent(d.hostSource)) : '')),
    verifyCodexHooks: (d) => api('/api/hooks/codex-verify' + (d?.force ? '?force=1' : '')),
    repairDiagnostics: (d) => api('/api/diagnostics/repair', 'POST', d || {}),
    buildBugReport: (d) => api('/api/diagnostics/report-bundle', 'POST', d || {}),
    submitBugReport: (d) => api('/api/diagnostics/submit', 'POST', d || {}),
    getSubmittedBugReports: (d) => api('/api/diagnostics/reports' + (d?.force ? '?force=1' : '')),
    markBugReportSeen: (d) => api('/api/diagnostics/reports/seen', 'POST', d || {}),
    replyBugReport: (d) => api('/api/diagnostics/reports/reply', 'POST', d || {}),
    mediaThumbUrl: (sha) => '/api/media/file/' + encodeURIComponent(String(sha || '')),
    subscribeEvents: (onEvent) => {
      if (typeof EventSource !== 'function') return () => {};
      let es = null;
      try {
        const base = typeof origin === 'function' ? origin() : origin;
        es = new EventSource(base + '/api/events');
        es.addEventListener('db_change', () => onEvent('db_change'));
        es.addEventListener('chronicle_change', () => onEvent('chronicle_change'));
        es.addEventListener('history_sync', () => onEvent('history_sync'));
        let connected = false;
        es.addEventListener('connected', () => {
          if (connected) onEvent('reconnected');
          connected = true;
        });
      } catch {}
      return () => { try { if (es) es.close(); } catch {} };
    },
  };
  return adapter;
}
