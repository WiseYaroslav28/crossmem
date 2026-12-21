/*
 * CrossMem Extension Renderer for Codex++ (`window.codexPlus` API v1 / 1.2.0)
 * Mounts CrossMem's 1-in-1 AntiGravity Features Topbar into the `titlebar` slot
 * and its Shadow-DOM floating popover into the `overlay` slot (preserving 100% chat width!).
 */
(function initCrossmemCodexPlusExtension() {
  'use strict';
  if (typeof window === 'undefined' || !window.codexPlus) return;
  const registerExt = window.codexPlus.extension || window.codexPlus.plugin;
  if (typeof registerExt !== 'function') return;

  registerExt((ctx) => {
    const rawHost = String(window.codexPlus.host || 'codex').toLowerCase();
    const hostSource = rawHost.includes('claude') ? 'claude' : 'codex';

    const callBackend = (method, params) => {
      if (ctx.backend && typeof ctx.backend.call === 'function') {
        return ctx.backend.call('dispatch', { method, params: params || {}, hostSource });
      }
      return Promise.resolve({ ok: false, error: 'CrossMem Codex++ backend unavailable.' });
    };

    function subscribeContextUsage({ sessionUid }, notify) {
      let stopped = false;
      let source, last;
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
      // Older backends and standalone installations have RPC only. Take
      // one sample there, without introducing a permanent polling loop.
      async function start() {
        const port = (await callBackend('contextStreamPort', {}))?.port;
        if (stopped) return;
        if (!Number.isInteger(port) || port < 1 || port > 65535) return sample();
        source = new window.EventSource('http://127.0.0.1:' + port
          + '/api/bridge/context-usage?sessionUid=' + encodeURIComponent(sessionUid));
        source.onmessage = event => { try { deliver(JSON.parse(event.data)); } catch {} };
        source.onerror = () => {
          if (source.readyState === 2) {
            source.onerror = null;
            sample();
          }
        };
      }
      function sample() {
        if (!stopped) Promise.resolve(callBackend('getContextUsage', { sessionUid })).then(deliver).catch(() => {});
      }
      window.addEventListener?.('pagehide', dispose, { once: true });
      start().catch(sample);
      return dispose;
    }

    const adapter = {
      getOverview: (d) => callBackend('getOverview', d),
      getContextUsage: (d) => callBackend('getContextUsage', d),
      subscribeContextUsage: hostSource === 'codex' ? subscribeContextUsage : undefined,
      getChronicle: (d) => callBackend('getChronicle', d),
      getContextPreview: (d) => callBackend('getContextPreview', d),
      previewBranchMerge: (d) => callBackend('previewBranchMerge', d),
      mergeBranch: (d) => callBackend('mergeBranch', d),
      assignProject: (d) => callBackend('assignProject', d),
      linkProject: (d) => callBackend('linkProject', d),
      migrateProject: (d) => callBackend('migrateProject', d),
      savePolicy: (d) => callBackend('savePolicy', d),
      saveCard: (d) => callBackend('saveCard', d),
      extractChronicle: (d) => callBackend('extractChronicle', d),
      search: (d) => callBackend('search', d),
      getMedia: (d) => callBackend('getMedia', d),
      compactAnalyze: (d) => callBackend('compactAnalyze', d),
      compactCompile: (d) => callBackend('compactCompile', d),
      saveConfig: (d) => callBackend('saveConfig', d),
      verifyCodexHooks: (d) => callBackend('verifyCodexHooks', d || {}),
      saveConnection: (d) => callBackend('saveConnection', d),
      deleteConnection: (d) => callBackend('deleteConnection', d),
      refreshCliStatus: () => callBackend('refreshCliStatus', {}),
      testProvider: (d) => callBackend('testProvider', d),
      manageKey: (d) => callBackend('manageKey', d),
      setupIde: (t) => callBackend('setupIde', { setupTarget: t }),
      reindex: () => callBackend('reindex', {}),
      saveUiPrefs: (d) => callBackend('saveUiPrefs', d),
      getBookmarks: (d) => callBackend('getBookmarks', d),
      saveBookmark: (d) => callBackend('saveBookmark', d),
      deleteBookmark: (d) => callBackend('deleteBookmark', d),
      getQuota: (d) => callBackend('getQuota', d),
      checkUpdate: (ch) => callBackend('checkUpdate', { channel: ch }),
      applyUpdate: (ch) => callBackend('applyUpdate', { channel: ch }),
      openWrapped: (d) => callBackend('openWrapped', d),
      openExternal: (url) => { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {} },
    };

    const inst = window.mountCrossmemCodexTopbar(adapter, { hostSource, managedSlots: true, showLangPill: false });

    if (typeof ctx.registerSlot === 'function') {
      ctx.registerSlot({
        slot: 'titlebar',
        order: -100,
        render: ({ container }) => inst.mountTitlebarInto(container),
      });
      ctx.registerSlot({
        slot: 'overlay',
        render: ({ container }) => inst.mountOverlayInto(container),
      });
    }
    if (typeof ctx.on === 'function') {
      ctx.on('locale/change', ({ locale } = {}) => {
        if (locale && !inst.controller?.state?.overview?.uiPrefs?.lang) {
          inst.controller?.setLang(locale, { persist: false });
        }
      });
    }

    if (typeof ctx.onCleanup === 'function') {
      ctx.onCleanup(() => inst.destroy());
    } else if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => inst.destroy());
    }
  });
})();
