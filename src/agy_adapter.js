// Host bindings for the shared CrossMem panel. The host supplies its native
// conversation, editor, translation and update functions at mount time.
function mountAgyCrossmemPanel(native) {
    window.__agy_crossmem_panel?.dispose();
    installCrossmemUi();
    const { toolkit, getActiveConversationId, getUrlConversationId, getSavedLanguage,
        isViewingBtwBranch, exportActiveChatMarkdown, tk } = native;
    const strings = () => window.CROSSMEM_I18N.strings[getSavedLanguage()] || window.CROSSMEM_I18N.strings.en;
    const getCoreOrigin = () => (typeof window.__agy_get_core_origin === 'function'
        ? window.__agy_get_core_origin()
        : ('http://127.0.0.1:' + (Number(window.__AGY_RUNTIME_PORTS__?.corePort) || 39229)));
    const getHostOrigin = () => (typeof window.__agy_get_host_origin === 'function'
        ? window.__agy_get_host_origin()
        : ('http://127.0.0.1:' + (Number(window.__AGY_RUNTIME_PORTS__?.agyPort) || 39228)));
    // AGY exposes sshRemote in BOTH local and SSH windows. The isolated
    // preload sees the Electron switch, the main world sees the API kind.
    const remoteSsh = window.sshRemote?.kind === 'ssh' ||
        (typeof process !== 'undefined' && process.argv?.includes('--agy-backend=ssh'));
    const unreachable = new Set();
    const events = new AbortController();
    const host = document.createElement('div');
    host.id = 'agy-crossmem-panel';
    host.hidden = true;
    host.setAttribute('translate', 'no');
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-label', 'CrossMem');
    document.body.appendChild(host);
    // Keep the DOM translation engine and the application's global CSS out of
    // the component. Native titlebar and message overlays stay in the document.
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = [
        ':host { position:fixed; z-index:2147483644; width:min(560px, calc(100vw - 24px));',
        'color:var(--cm-fg); background:var(--cm-surface); border:1px solid var(--cm-border);',
        'border-radius:15px; font:12.5px/1.42 var(--cm-font); box-shadow:0 14px 44px rgba(0,0,0,.24);',
        'overflow:hidden; -webkit-app-region:no-drag; }',
        ':host([hidden]) { display:none !important; }',
        '#agy-crossmem-ssh { padding:9px 14px; color:var(--cm-amber); border-bottom:1px solid var(--cm-border); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }',
        '#agy-crossmem-ssh button { padding:4px 10px; border-radius:8px; border:1px solid var(--cm-border); background:var(--cm-card); color:var(--cm-fg); font:600 11.5px/1.3 var(--cm-font); cursor:pointer; }',
        '#agy-crossmem-ssh button:hover { border-color:var(--cm-emerald); color:var(--cm-emerald); }',
        '#agy-crossmem-ssh:not([hidden]) + #agy-crossmem-root { max-height:calc(var(--cm-compact-height) - var(--agy-ssh-height)); }',
        ':host([data-view="context"]) { width:min(420px, calc(100vw - 24px)); }',
        '#agy-crossmem-root .agy-btw-strip { display:flex; flex-wrap:wrap; gap:6px; min-width:0; padding:8px; background:rgba(167,139,250,.06); border:1px solid rgba(167,139,250,.25); border-radius:10px; }',
        '#agy-crossmem-root .agy-btw-chip { min-width:0; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; padding:5px 9px; border:1px solid var(--cm-border); border-radius:20px; color:var(--cm-muted); }',
        '#agy-crossmem-root .agy-btw-chip:hover { color:var(--cm-fg); }',
        '#agy-crossmem-root .agy-btw-chip.active { background:rgba(139,92,246,.22); border-color:var(--cm-purple); color:var(--cm-fg); font-weight:600; }',
        '#agy-crossmem-root { max-height:var(--cm-compact-height); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }',
        '#agy-crossmem-root .cm-body { padding:0 }',
        '#agy-crossmem-root .cm-panel { border:0; box-shadow:none; }',
        '#agy-crossmem-root:has(.cm-sc-ready) { overflow:hidden; }',
    ].join(' ');
    const root = document.createElement('div');
    root.id = 'agy-crossmem-root';
    const sshNotice = document.createElement('div');
    sshNotice.id = 'agy-crossmem-ssh';
    sshNotice.setAttribute('role', 'status');
    sshNotice.hidden = true;
    shadow.append(style, sshNotice, root);
    function syncSshNotice() {
        if (!remoteSsh) return;
        sshNotice.hidden = !unreachable.size;
        if (sshNotice.hidden) return;
        const s = strings();
        const noticeText = s.agySshBridgeTip || s.agySshBridge;
        if (typeof sshNotice.replaceChildren === 'function' && typeof sshNotice.append === 'function') {
            sshNotice.replaceChildren();
            const txt = document.createElement('span');
            txt.textContent = noticeText;
            const openBtn = document.createElement('button');
            openBtn.type = 'button';
            openBtn.dataset.agySshOpen = '1';
            openBtn.textContent = s.agySshOpenPaneBtn || 'Open via MCP';
            openBtn.onclick = async () => {
                const promptText = '/mcp:crossmem:crossmem';
                try {
                    if (typeof toolkit?.insertIntoChatInput === 'function' && await toolkit.insertIntoChatInput(promptText)) {
                        close();
                        return;
                    }
                } catch {}
                try { await navigator.clipboard.writeText(promptText); openBtn.textContent = s.copied || 'Copied'; } catch {}
            };
            sshNotice.append(txt, openBtn);
        } else {
            sshNotice.textContent = noticeText;
        }
        host.style.setProperty('--agy-ssh-height', sshNotice.offsetHeight + 'px');
    }
    function setReachable(origin, available) {
        if (!remoteSsh || events.signal.aborted) return;
        if (available) unreachable.delete(origin);
        else unreachable.add(origin);
        syncSshNotice();
    }

    let controller;
    let anchor;
    let activeUid = '';
    // Keep backend affinity for each plan across route changes. A discarded
    // UI plan and its draft must not be retained by the adapter.
    const compactJobs = new WeakMap();
    let compactRequest;
    let chatRevision = 0;
    const sessionUid = () => {
        const id = getActiveConversationId();
        return id ? 'agy:' + id : '';
    };
    const OWNED_TRIGGER_IDS = new Set([
        'agy-search-topbar-btn',
        'agy-chronicle-topbar-btn',
        'agy-ctx-mini-bar',
        'antigravity-version-btn',
    ]);
    const isOwnedTrigger = (target, path) => {
        if (Array.isArray(path) && path.some((el) => el?.id && OWNED_TRIGGER_IDS.has(el.id))) return true;
        let cur = target;
        while (cur && cur.nodeType === 1) {
            if (cur.id && OWNED_TRIGGER_IDS.has(cur.id)) return true;
            cur = cur.parentElement;
        }
        return false;
    };
    const syncCtxExpanded = (expanded) => {
        const mini = document.getElementById('agy-ctx-mini-bar');
        if (mini) mini.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    };
    let shell = null;
    const isOpen = view => Boolean(shell?.isOpen(view));
    let compactReturnGeneration = null;
    function setCompactBusy(busy) {
        const mini = document.getElementById('agy-ctx-mini-bar');
        if (!mini) return;
        mini.classList.toggle('is-analyzing', !!busy);
        if (busy) mini.setAttribute('aria-busy', 'true');
        else mini.removeAttribute('aria-busy');
    }
    function close() {
        compactReturnGeneration = null;
        shell?.close();
    }
    function onSharedClose() {
        const pending = isOpen('compact') && controller?.state.compactLoading;
        close();
        // Only the shared controller knows if the user opted in to reopening.
        // Any further navigation or explicit dismissal invalidates this close.
        if (pending && shell) compactReturnGeneration = shell.getGeneration();
    }
    function onCompactReady() {
        if (!shell || compactReturnGeneration !== shell.getGeneration()) return;
        compactReturnGeneration = null;
        if (!host.hidden || !host.isConnected || events.signal.aborted ||
            !activeUid || activeUid !== sessionUid() || controller?.state.view !== 'compact' ||
            !toolkit.canRevealCompact()) return;
        // Reveal the already rendered result. Calling setView/open here could
        // repeat the provider request or dismiss a menu the user just opened.
        root.scrollTop = 0;
        shell.restore(anchor);
    }
    function position() {
        if (host.hidden) return;
        const rect = anchor?.isConnected && anchor.getBoundingClientRect();
        const top = Math.max(8, Math.min(rect?.bottom ? rect.bottom + 6 : 44, innerHeight - 200));
        host.style.top = Math.round(top) + 'px';
        host.style.left = Math.max(10, Math.min((rect?.right || innerWidth - 12) - host.offsetWidth,
            innerWidth - host.offsetWidth - 10)) + 'px';
        host.style.setProperty('--cm-compact-height', Math.min(680, Math.max(160, innerHeight - top - 16)) + 'px');
        host.dataset.theme = document.documentElement.classList.contains('light') ||
            getComputedStyle(document.documentElement).colorScheme === 'light' ? 'light' : 'dark';
        syncSshNotice();
    }

    async function request(origin, path, method = 'GET', body = null, onProgress) {
        const url = new URL(path, origin);
        if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw Error('Invalid CrossMem endpoint');
        if (path === '/api/compact/plan' && method === 'POST') {
            return postCompactAnalysis(url.href, body, onProgress, events.signal);
        }
        let res;
        try {
            res = await fetch(url.href, {
                method, cache: 'no-store', credentials: 'omit', redirect: 'error', signal: events.signal,
                headers: body ? { 'Content-Type': 'application/json' } : undefined,
                body: body ? JSON.stringify(body) : undefined,
            });
        } catch (err) {
            if (!remoteSsh || events.signal.aborted) throw err;
            setReachable(origin, false);
            throw Object.assign(Error(strings().agySshBridge), { code: 'AGY_SSH_BRIDGE_UNAVAILABLE' });
        }
        // A real HTTP error still proves transport works. Keep its diagnosis.
        setReachable(origin, true);
        const data = await res.json();
        return res.ok ? data : { ok: false, error: data.error || ('HTTP ' + res.status) };
    }
    const shared = createCrossmemHttpAdapter((...args) => request(getCoreOrigin(), ...args), () => getCoreOrigin());
    // One Core event stream serves the badge and the currently visible panel.
    let onPanelChange;
    const stopEvents = shared.subscribeEvents(event => {
        if (event === 'chronicle_change' || event === 'reconnected') toolkit.scheduleChronicleRefresh?.();
        if (event === 'chronicle_change'
            ? isOpen('chronicle') || (isOpen('settings') && controller?.state?.settingsTab === 'maintenance')
            : isOpen() && !isOpen('compact') && !isOpen('context')) {
            onPanelChange?.(event);
        }
    });
    const hostApi = (path, data, onProgress) => request(getHostOrigin(), '/api/' + path, data ? 'POST' : 'GET', data, onProgress);
    const prefs = {
        showSearchButton:'showSearchButton', showMemoryButton:'showMemoryButton',
        showBookmarksButton:'showBookmarksButton', showContextButton:'showContextButton',
        ctxEnabled: 'contextEnabled', ctxTopbarIndicator: 'contextShowMiniBar',
        ctxAutoAlert: 'contextAutoPopup', ctxAlertThreshold: 'contextThreshold',
        chatWidth: 'chatWidth', bookmarksEnabled: 'promptNavEnabled', quotaEnabled: 'quotaEnabled',
        panelTheme: 'panelTheme', domTranslationEnabled: 'domTranslationEnabled',
    };
    const titleText = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    function visibleTitleSource(el) {
        return !el.closest('[hidden], [aria-hidden="true"], [contenteditable="true"], [data-testid="autoscroll-viewport"], #antigravity-topbar-controls') &&
            el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    }
    function nativeChatTitle(id, side, singleBranch) {
        if (!side) {
            // A title must belong to this exact chat, never a link in a message.
            for (const link of document.querySelectorAll('a[href*="/c/"]')) {
                const href = link.getAttribute('href');
                if (href !== '/c/' + id && href !== '#/c/' + id) {
                    let route;
                    try { route = new URL(href, location.href); } catch { continue; }
                    const path = route.hash.startsWith('#/c/') ? route.hash.slice(1).split('?')[0] : route.pathname;
                    if (route.origin !== location.origin || path.replace(/\/$/, '') !== '/c/' + id) continue;
                }
                if (!visibleTitleSource(link)) continue;
                const named = link.querySelector('[aria-label^="Conversation:" i], [data-original-aria^="Conversation:" i]') || link;
                const label = titleText(named.getAttribute('aria-label')) || titleText(named.dataset.originalAria);
                const name = label.match(/^(?:Conversation|Диалог|Чат):\s*(.+)$/i)?.[1];
                const title = name || titleText(link.title) || titleText(link.textContent);
                if (title) return title;
            }
            return '';
        }
        // Translated controls retain the English label in data-original-aria.
        // With several side questions a visible label alone is ambiguous.
        const choices = new Set();
        const sideLabel = /^(?:Edit side question title|Side question|Изменить заголовок быстрого вопроса|Быстрый вопрос):\s*(.+)$/i;
        const controls = document.querySelectorAll('[aria-label*="question" i], [aria-description*="question" i], [data-original-aria*="side question" i], [aria-label*="вопрос"], [aria-description*="вопрос"]');
        for (const el of controls) {
            if (!visibleTitleSource(el)) continue;
            const title = [el.getAttribute('aria-label'), el.getAttribute('aria-description'), el.dataset.originalAria]
                .map(v => titleText(v).match(sideLabel)?.[1]).find(Boolean);
            if (!title) continue;
            const owner = el.closest('[data-side-question-id], [data-conversation-id], [data-chat-id]');
            const bound = owner?.dataset.sideQuestionId || owner?.dataset.conversationId || owner?.dataset.chatId;
            if (bound === id) return title;
            if (!bound && singleBranch) choices.add(title);
        }
        return choices.size === 1 ? [...choices][0] : '';
    }
    // Only remember verified titles of this chat's family while switching panes.
    // recentSessions.title can be a prompt excerpt, including for the parent.
    const knownTitles = new Map();
    let titleParent = '';
    function chatTitle(id) {
        if (!id) return '';
        const uid = 'agy:' + id;
        const ov = controller?.state.overview;
        const active = ov?.activeSession?.sessionUid === uid ? ov.activeSession : null;
        const recent = ov?.recentSessions?.find(row => row.session_uid === uid);
        const parent = getUrlConversationId();
        if (titleParent !== parent) {
            titleParent = parent;
            knownTitles.clear();
        }
        const side = id !== parent;
        const branches = toolkit.getContextBranches();
        const idx = branches.findIndex(([bid]) => bid === id);
        const display = titleText(active?.displayTitle);
        const native = nativeChatTitle(id, side, !display && branches.length === 1 && idx === 0);
        // Old Core versions may only have a message excerpt in title.
        if (native || display) knownTitles.set(id, native || display);
        const name = knownTitles.get(id) || (id === getActiveConversationId() &&
            (titleText(active?.title) || titleText(recent?.title)));
        if (name) return name;
        if (!side) return strings().cmCtxBranchMain;
        return titleText(branches[idx]?.[1]) || strings().cmCtxBranchSide + (idx >= 0 ? ' ' + (idx + 1) : '');
    }

    function tryAdoptRuntimePorts(rp) {
        if (!rp || typeof rp !== 'object') return false;
        if (typeof window.__agy_adopt_runtime_ports === 'function') {
            try { return Boolean(window.__agy_adopt_runtime_ports(rp)); } catch {}
        }
        return false;
    }

    function getChatContext() {
        const convId = getActiveConversationId();
        const last = toolkit.getLastContextData();
        const nativeData = convId && last?.convId === convId ? last : null;
        const ov = controller?.state.overview;
        const coreData = (!nativeData?.available && convId && ov?.activeSession?.sessionUid === 'agy:' + convId && ov?.contextUsage?.available)
            ? ov.contextUsage
            : null;
        const data = nativeData?.available ? nativeData : (coreData || nativeData);
        return {
            ...data, convId, available: !!data?.available,
            chatTitle: chatTitle(convId), isSideChat: isViewingBtwBranch(),
            hasBranches: !!convId && toolkit.getContextBranches().length > 0,
            loading: !!convId && !data?.available && toolkit.isContextLoading(),
            threshold: toolkit.getSettings().contextThreshold,
            xray: data?.xray ? { ...data.xray, estimated: true } : undefined,
            tokensUsed: data?.tokensUsed ?? data?.contextUsed, modelName: data?.modelName || data?.model,
        };
    }

    async function getOverview() {
        const uid = sessionUid();
        let response;
        try {
            response = await shared.getOverview({ hostSource: 'agy', sessionUid: uid });
        } catch (err) {
            if (!isOpen('context') && err?.code !== 'AGY_SSH_BRIDGE_UNAVAILABLE') throw err;
            if (err?.code === 'AGY_SSH_BRIDGE_UNAVAILABLE') return nativeOverview(uid);
        }
        if (!response?.ok && !isOpen('context')) return response;
        return nativeOverview(uid, response?.ok ? response : undefined);
    }
    // The AGY monitor works independently of the Core daemon. Show the local
    // snapshot immediately, then load provider metadata for the Compact action.
    function nativeOverview(uid, response = { ok: true }) {
        if (response?.runtimePorts) tryAdoptRuntimePorts(response.runtimePorts);
        // /status can otherwise select a recent chat while the current AGY
        // session has not yet reached the index. Never attach another chat.
        if (!uid || response.activeSession?.sessionUid !== uid) {
            response.activeSession = uid ? { sessionUid: uid, source: 'agy' } :
                { sessionUid: '', source: 'agy', isNewEmptyChat: true };
            response.contextUsage = null;
        }
        const nativeLast = toolkit.getLastContextData();
        const activeConv = getActiveConversationId();
        if (uid && uid === sessionUid() && (!nativeLast?.available || nativeLast.convId !== activeConv) && response.contextUsage?.available) {
            toolkit.adoptCoreContextUsage?.(activeConv, response.contextUsage);
        }
        const ctx = getChatContext();
        if (uid === sessionUid() && ctx.available) response.contextUsage = ctx;
        const cfg = toolkit.getSettings();
        const updateState = native.updateState();
        const fromCore = toolkit.usesCoreSettings();
        const uiPrefs = { ...response.uiPrefs, lang: getSavedLanguage(),
            autoUpdate: updateState.autoUpdate, updateChannel: updateState.updateChannel };
        if (!fromCore || uiPrefs.showLangPill == null) uiPrefs.showLangPill = !cfg.hideLangCapsule;
        for (const [sharedKey, agyKey] of Object.entries(prefs)) {
            if (!fromCore || uiPrefs[sharedKey] == null) uiPrefs[sharedKey] = cfg[agyKey];
        }
        const modules = { ...response.modules };
        // Legacy toolkit settings default Smart Compact to false even when
        // configured in Core. Honor only the Core module flag for that action.
        for (const key of ['quotaEnabled', 'projectMemoryEnabled']) {
            if (!fromCore || modules[key] == null) modules[key] = cfg[key];
        }
        return { ...response, uiPrefs, modules, updateState, hostSource: 'agy',
            config: { ...response.config, ui: uiPrefs, modules },
            hasAiProvider: (response.provider?.mode && response.provider.mode !== 'off')
                || Boolean(response.config?.chronicle?.routing?.cliEnabled?.length) };
    }

    async function saveUiPrefs(patch) {
        if (patch.targetIde && !['agy', 'all'].includes(patch.targetIde)) return shared.saveUiPrefs(patch);
        const delta = {};
        for (const [sharedKey, agyKey] of Object.entries(prefs)) {
            if (sharedKey in patch) delta[agyKey] = patch[sharedKey];
        }
        if ('showLangPill' in patch) delta.hideLangCapsule = !patch.showLangPill;
        const hasChanges = Object.keys(delta).length > 0;
        const fromCore = toolkit.usesCoreSettings();
        if (hasChanges) toolkit.saveSettings(delta, { mirrorOnly: fromCore });
        if (patch.lang && patch.lang !== getSavedLanguage()) await native.selectLanguage(patch.lang);
        await native.saveUpdatePrefs(patch);
        try {
            // The native Features updater and CrossMem Core have independent release channels.
            const { updateChannel, autoUpdate, ...corePatch } = patch;
            if (!Object.keys(corePatch).some(key => key !== 'targetIde')) {
                return {ok:true, updateState:native.updateState()};
            }
            const result = await shared.saveUiPrefs({ targetIde: 'agy', ...corePatch });
            if (!result?.ok && fromCore && hasChanges) toolkit.saveSettings(delta);
            return result;
        } catch (err) {
            // Keep local settings usable across a Core restart. The native
            // retry queue only receives the keys the user actually changed.
            if (fromCore && hasChanges) toolkit.saveSettings(delta);
            if (hasChanges || patch.lang || 'autoUpdate' in patch || patch.updateChannel) {
                return { ok: true, localOnly: true };
            }
            throw err;
        }
    }
    async function saveConfig(patch) {
        const targetIde = patch.targetIde || 'agy';
        const result = await shared.saveConfig({ ...patch, targetIde });
        if (!result.ok || !['agy', 'all'].includes(targetIde)) return result;
        const delta = {};
        for (const key of ['projectMemoryEnabled', 'quotaEnabled', 'smartCompactEnabled']) {
            if (typeof patch.modules?.[key] === 'boolean') delta[key] = patch.modules[key];
        }
        if (['session_start', 'every_turn'].includes(patch.injectMode)) delta.projectMemoryEnabled = true;
        if (Object.keys(delta).length) {
            toolkit.saveSettings(delta, { mirrorOnly: toolkit.usesCoreSettings() });
            if ('projectMemoryEnabled' in delta) window.__agy_sync_pm_visibility?.(delta.projectMemoryEnabled);
        }
        return result;
    }

    function renderAgyChatSettings({ makeSwitch, el, render }) {
        const cfg = toolkit.getSettings();
        const row = el('div', { class: 'cm-card', 'data-ide-settings': 'agy' },
            el('div', { class: 'cm-subhdr', text: 'AntiGravity Features' }),
            el('div', { class: 'cm-switch-row' },
                el('span', { text: strings().domTranslationToggle || tk('domTranslationToggle') }),
                makeSwitch(cfg.domTranslationEnabled !== false, v => {
                    toolkit.saveSettings({ domTranslationEnabled: v });
                    render();
                }, { 'data-pref': 'domTranslationEnabled' })),
            el('div', { class: 'cm-switch-row' },
                el('span', { text: tk('hideUpgrade') }),
                makeSwitch(cfg.hideUpgradeBanner, v => {
                    toolkit.saveSettings({ hideUpgradeBanner: v });
                    render();
                }, { 'data-pref': 'hideUpgradeBanner' })),
        );
        if (cfg.hideUpgradeBanner && toolkit.hasUpgradePlan()) {
            row.append(el('button', { type: 'button', class: 'cm-btn sm', text: tk('btnUpgradePlan'),
                onclick: () => { close(); toolkit.openUpgradePlan(); } }));
        }
        const strip = branchStrip();
        if (strip) row.append(strip);
        return row;
    }

    function branchStrip(onSwitch) {
        const strip = toolkit.buildBtwBranchStripEl(onSwitch, onSwitch ? chatTitle : undefined);
        if (!strip) return null;
        strip.classList.add('cm-seg-group');
        for (const btn of strip.children) {
            btn.classList.add('cm-seg-btn');
            btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
        }
        return strip;
    }
    // Keep keyboard focus and pointer targets stable during the native usage poll.
    let drawnContext = '';
    const contextKey = ctx => JSON.stringify([ctx, controller?.state.contextBranchesOpen ? toolkit.getContextBranches() : null]);
    function renderContextBranches() {
        const uid = sessionUid();
        return branchStrip(() => {
            // Branch selection synchronously disposes the old chat controller.
            // Reopen the monitor only for a deliberate switch from this strip.
            if (uid !== sessionUid()) void open('context', anchor);
            else if (controller) {
                controller.state.contextBranchesOpen = false;
                controller.render();
            }
        });
    }
    function refreshContext() {
        if (isOpen('context') && activeUid === sessionUid() && drawnContext !== contextKey(getChatContext())) controller.render();
    }

    // Do not run extra receipt/job probes on the diagnostics page when the
    // Core bridge is blocked. Explicit navigation to memory still retries.
    const coreDiagnosticsBlocked = () => unreachable.has(getCoreOrigin()) &&
        controller?.state.view === 'settings' && controller.state.settingsTab === 'maintenance';
    const adapter = {
        ...shared, getOverview, saveUiPrefs, saveConfig, renderAgyChatSettings,
        get getChronicle() { return coreDiagnosticsBlocked() ? undefined : shared.getChronicle; },
        get getTurnJobs() { return coreDiagnosticsBlocked() ? undefined : shared.getTurnJobs; },
        async openHiddenTool(tool) {
            const trigger = document.getElementById('antigravity-version-btn') || anchor;
            if (tool === 'bookmarks') { close(); toolkit.toggleBookmarksPopover(trigger); }
            else if (['search','chronicle','context'].includes(tool)) await open(tool, trigger);
            else return {ok:false};
            return {ok:true};
        },
        isTopbarToolMissing(tool) {
            if (tool === 'context') {
                return Boolean(getActiveConversationId() && !document.getElementById('agy-ctx-mini-bar')?.classList.contains('visible'));
            }
            return false;
        },
        async reconnectHost() {
            const ov = await shared.getOverview({ hostSource: 'agy', sessionUid: sessionUid() }).catch(() => null);
            if (ov?.runtimePorts) tryAdoptRuntimePorts(ov.runtimePorts);
            const ok = await native.reconnectHost?.();
            return { ok: Boolean(ok) };
        },
        getChatContext() {
            const ctx = getChatContext();
            drawnContext = contextKey(ctx);
            return ctx;
        },
        renderContextBranches, refreshChatContext: toolkit.refreshChatContext,
        openExternal: native.openExternalUrl,
        openWrapped: ({ query }) => native.openExternalUrl((toolkit.usesCoreSettings() ? getCoreOrigin() : getHostOrigin()) + '/wrapped?' + query),
        openSearchResult: hit => toolkit.openSearchHit(hit, controller.state.searchQuery),
        exportChatMarkdown: () => exportActiveChatMarkdown({ returnData: true }),
        async getChatReceiptData() {
            const out = await exportActiveChatMarkdown({ returnData: true });
            if (!out.ok) return out;
            const active = controller.state.overview?.activeSession;
            const userMsgs = (out.markdown.match(/^##\s+(?:👤\s*)?User\b/gmi) || []).length;
            const aiMsgs = (out.markdown.match(/^##\s+(?:🤖\s*)?(Assistant|Agent)\b/gmi) || []).length;
            return { ok: true, source: 'agy', title: active?.displayTitle || active?.title, project: active?.projectLabel,
                turns: active?.turnCount || userMsgs + aiMsgs, userMsgs, aiMsgs, totalChars: out.markdown.length,
                contextPct: toolkit.getLastContextData()?.percent || 0, generatedAt: new Date().toISOString() };
        },
        mediaThumbUrl: sha => getCoreOrigin() + shared.mediaThumbUrl(sha),
        async compactAnalyze(payload, onProgress) {
            const uid = sessionUid();
            if (!uid || activeUid !== uid || payload.sessionUid !== uid) return { ok: false, error: strings().cmCtxTitle };
            // Select one backend before invoking the provider. A timeout or
            // provider failure must not cause a second billable analysis.
            const core = controller?.state.overview?.features?.compactApi === 1;
            const job = compactRequest = { uid, core, seq: 0 };
            const args = { ...payload, hostSource: 'agy', sessionUid: uid };
            const result = await (core ? shared.compactAnalyze(args, onProgress) : hostApi('compact/plan', args, onProgress));
            if (events.signal.aborted || [result, result?.plan, result?.handoffDraft].some(item =>
                item?.sessionUid && item.sessionUid !== uid)) return { ok: false, error: strings().cmCtxTitle };
            if (result?.ok) {
                compactJobs.set(result.plan || result, job);
                job.draft = result.handoffDraft;
                if (job.draft && typeof job.draft === 'object') compactJobs.set(job.draft, job);
            }
            return result;
        },
        async compactCompile(payload) {
            const job = compactJobs.get(payload.plan);
            if (!job || events.signal.aborted || (payload.plan?.sessionUid && job.uid !== payload.plan.sessionUid)) {
                return { ok: false, error: strings().cmCtxTitle };
            }
            const seq = ++job.seq;
            const result = await (job.core ? shared.compactCompile(payload) : hostApi('compact/compile', payload));
            if (events.signal.aborted || seq !== job.seq || (result?.handoffDraft?.sessionUid && result.handoffDraft.sessionUid !== job.uid)) {
                return { ok: false, error: strings().cmCtxTitle };
            }
            if (result?.ok) {
                job.draft = result.handoffDraft;
                if (job.draft && typeof job.draft === 'object') compactJobs.set(job.draft, job);
            }
            return result;
        },
        handoffDelivery: 'checkpoint-copy',
        async moveToNewChat(text, { sessionUid: target, draft } = {}) {
            const revision = chatRevision;
            const job = draft ? compactJobs.get(draft) : compactRequest;
            const card = job?.draft;
            const invalid = { ok: false, message: strings().cmCtxTitle };
            const current = () => !events.signal.aborted && revision === chatRevision && job &&
                job.uid === sessionUid() && job.uid === activeUid && (!target || target === job.uid) &&
                (draft ? draft === card : compactRequest === job) && job.draft === card;
            if (!current() || (card?.sessionUid && card.sessionUid !== job.uid)) return invalid;
            const failed = { ok: false, message: strings().scCheckpointFailed || strings().scCodexUnsaved };
            if (!card?.fullText || (card.scopeSessionUid && card.scopeSessionUid !== job.uid)) return failed;
            const patch = { ...card, checkpoint: true, sessionUid: job.uid, source: 'agy' };
            delete patch.topicId; // Core selects the ID from the session and its isolation scope.
            const saved = await (job.core
                ? shared.saveCard(patch)
                : hostApi('compact/save-handoff', { handoffDraft: patch }))
                .catch(() => null);
            if (!saved?.ok || saved.card?.layer3?.fullText !== patch.fullText) return failed;
            if (!current()) return invalid;
            await navigator.clipboard.writeText(text);
            return { ok: true };
        },
        async saveCard(patch) {
            if (patch?.checkpoint && compactRequest && !compactRequest.core) {
                const res = await hostApi('compact/save-handoff', { handoffDraft: patch });
                if (res?.ok && !res.card) return { ...res, card: { layer3: { fullText: patch.fullText } } };
                return res;
            }
            return shared.saveCard(patch);
        },
        compactDelivery: 'native',
        isChatBusy(uid) {
            if (uid && uid !== sessionUid()) return undefined;
            return native.isChatBusy?.();
        },
        async sendToChat(text, meta = {}) {
            if (!activeUid || activeUid !== sessionUid()) return { ok: false, error: strings().cmCtxTitle };
            const busy = native.isChatBusy?.();
            if (busy === true) return { ok: false, busy: true };
            // Never replace an unsent draft. When composer is empty, compact in 1 click!
            if (busy === false && !toolkit.getActiveComposerText()) {
                const autoSend = meta?.autoSend !== false;
                const wasOpen = !host.hidden;
                if (wasOpen) close();
                if (toolkit.insertTextIntoActiveComposer(text, { asSlashCompact: true, autoSend })) {
                    return {
                        ok: true,
                        inserted: !autoSend,
                        triggered: autoSend,
                        message: autoSend
                            ? (strings().compactSentNotice || 'Checkpoint saved to memory, /compact sent.')
                            : undefined,
                    };
                }
                if (wasOpen) shell?.restore(anchor);
            }
            await navigator.clipboard.writeText(toolkit.formatAgySlashCompactPaste(meta?.fullPromptText || text));
            return { ok: true, message: strings().copied };
        },
        checkUpdate: native.checkUpdate,
        applyUpdate: native.applyUpdate,
        async getDiagnostics() {
            // Features normally proxies Core. If its daemon is down or moved to a
            // new per-user port, try adopting runtimePorts from Core before
            // surfacing a clear local-window host-offline diagnostic error.
            let report;
            try { report = await hostApi('diagnostics'); } catch {}
            if (!report?.ok && !remoteSsh && typeof window.__agy_adopt_runtime_ports === 'function') {
                const ov = await shared.getOverview({ hostSource: 'agy', sessionUid: sessionUid() }).catch(() => null);
                if (ov?.runtimePorts && tryAdoptRuntimePorts(ov.runtimePorts)) {
                    try { await native.reconnectHost?.(); } catch {}
                    try { report = await hostApi('diagnostics'); } catch {}
                }
            }
            if (!report?.ok) {
                try { report = await shared.getDiagnostics({ hostSource: 'agy' }); }
                catch (err) {
                    if (err?.code !== 'AGY_SSH_BRIDGE_UNAVAILABLE') throw err;
                    // No local probe result is available from this renderer.
                    // This tells us nothing about stdio MCP or daemon health.
                    report = { ok: true, overall: 'warn', summary: { ok: 0, warn: 1, error: 0 },
                        checks: [{ id: 'daemons', status: 'warn', summaryKey: 'agySshBridge',
                            summary: strings().agySshBridge, fixable: false }] };
                }
                if (!remoteSsh && report?.ok) {
                    const hostErrCheck = {
                        id: 'daemons',
                        status: 'error',
                        summaryKey: 'agyHostOfflineSum',
                        summary: strings().agyHostOfflineSum || 'AntiGravity Features service is not responding to this window.',
                        fixable: true,
                        actionKind: 'reconnect_host',
                    };
                    const rest = Array.isArray(report.checks) ? report.checks.filter(c => c && c.id !== 'daemons') : [];
                    const checks = [hostErrCheck, ...rest];
                    const summary = {
                        ok: checks.filter(c => c.status === 'ok').length,
                        warn: checks.filter(c => c.status === 'warn').length,
                        error: checks.filter(c => c.status === 'error').length,
                    };
                    report = { ...report, overall: 'error', summary, checks };
                }
            }
            native.onDiagnostic(report);
            return report;
        },
        get repairDiagnostics() {
            return unreachable.has(getHostOrigin()) ? undefined : d => hostApi('diagnostics/repair', d);
        },
        buildBugReport: d => hostApi('diagnostics/report-bundle', d),
        submitBugReport: d => hostApi('diagnostics/submit', d),
        getSubmittedBugReports: d => hostApi('diagnostics/reports' + (d?.force ? '?force=1' : '')),
        markBugReportSeen: d => hostApi('diagnostics/reports/seen', d || {}),
        replyBugReport: d => hostApi('diagnostics/reports/reply', d || {}),
        subscribeEvents(notify) {
            onPanelChange = notify;
            return () => { if (onPanelChange === notify) onPanelChange = undefined; };
        },
    };

    function syncLanguage() {
        syncSshNotice();
        if (controller && controller.state.lang !== getSavedLanguage()) {
            controller.setLang(getSavedLanguage(), { persist: false });
        }
    }
    function onRouteChange() {
        if (!controller || activeUid === sessionUid()) return;
        // The controller parks outstanding work by session. Replacing it
        // would orphan the progress listener and lose the original result.
        ++chatRevision;
        close();
        setCompactBusy(false);
        compactRequest = null;
        activeUid = sessionUid();
        controller.setContext({ sessionUid: activeUid, isNewEmptyChat: !activeUid, hostSource: 'agy' });
    }
    shell = window.crossmemDesktop.panelController({
        getView: () => controller?.state.view || '',
        getSubTab: () => controller?.state.settingsTab || '',
        beforeCheck: () => {
            onRouteChange();
        },
        beforeOpen: () => {
            toolkit.closePopovers({ keepPanel: true });
        },
        ensureMounted: (view, options) => {
            if (controller) return { mountedNow: false };
            activeUid = sessionUid();
            controller = window.mountCrossmemUnifiedUi(adapter, {
                hostSource: 'agy', styleRoot: shadow, root, initialView: view || 'chronicle',
                initialSessionUid: activeUid, allowSessionPicker: false, hideTopbar: true,
                onClose: onSharedClose,
                onCompactReady,
                onStateSync(snapshot) {
                    if (events.signal.aborted) return;
                    native.onSetupPending?.(snapshot.setupPending);
                    setCompactBusy(snapshot.compactLoading && activeUid === sessionUid());
                    if (host.dataset.view === snapshot.view) return;
                    host.dataset.view = snapshot.view;
                    root.scrollTop = 0;
                    position();
                },
            });
            if (options?.settingsTab) controller.state.settingsTab = options.settingsTab;
            syncLanguage();
            if (view === 'context') {
                void controller.init(nativeOverview(activeUid));
            } else {
                controller.render?.();
            }
            root.scrollTop = 0;
            return { mountedNow: true };
        },
        setView: (view, options) => {
            const res = controller.setView(view, options);
            if (res === false) return false;
            root.scrollTop = 0;
            return true;
        },
        show: (view, trigger) => {
            anchor = trigger || document.getElementById('antigravity-version-btn');
            if (view) host.dataset.view = view;
            host.hidden = false;
            syncCtxExpanded(anchor?.id === 'agy-ctx-mini-bar');
            window.__agy_sync_portal_overlay?.();
        },
        hide: () => {
            host.hidden = true;
            syncCtxExpanded(false);
            window.__agy_sync_portal_overlay?.();
        },
        position: () => position(),
        afterShow: async (view, options, ctx) => {
            if (view === 'search') root.querySelector?.('input')?.focus();
            if (ctx.mountedNow) {
                if (view === 'context') {
                    void controller.loadOverview(true);
                    return;
                }
                await controller.init();
                if (!ctx.isFresh() || activeUid !== sessionUid()) return;
                if (view === 'compact' && (options?.autoSubmit || options?.forceRefresh) && !controller.state.compactLoading) {
                    controller.setView(view, options);
                } else if (view === 'settings' && options?.settingsTab && controller.state.settingsTab !== options.settingsTab) {
                    controller.setView(view, options);
                }
                if (view === 'search') root.querySelector?.('input')?.focus();
                ctx.reposition();
                return;
            }
            if (view === 'context') {
                void controller.loadOverview(true);
                return;
            }
            await controller.loadOverview(true);
            if (!ctx.isFresh() || activeUid !== sessionUid()) return;
            ctx.reposition();
        },
        canClose: () => !(isOpen('compact') && controller?.state.compactLoading),
        isInsidePanel: (_target, path) => Array.isArray(path) && path.includes(host),
        isOwnedTrigger,
        onEscapeCheck: () => !controller?.state.showTour && !controller?.state.langMenuOpen,
        focusOnEscape: true,
        signal: events.signal,
    });

    async function open(view, trigger, options = {}) {
        const nextTrigger = trigger || document.getElementById('antigravity-version-btn');
        if (view === 'settings' && controller && native.isHostOffline?.()) {
            controller.state.settingsDiagRequested = false;
            controller.state.diagDismissedSig = '';
        }
        return shell.open(view, nextTrigger, options);
    }

    window.addEventListener('resize', position, { signal: events.signal });
    return { open, close, isOpen, onRouteChange, syncLanguage, refreshContext,
        remoteSsh: !!remoteSsh, setHostReachable: available => setReachable(getHostOrigin(), available),
        knownTitle: id => titleParent === getUrlConversationId() && knownTitles.get(id),
        settingsTab: () => controller?.state.settingsTab,
        refreshCompactAction: () => controller?.refreshCompactAction?.(),
        dispose() {
            compactRequest = null;
            close();
            setCompactBusy(false);
            stopEvents();
            events.abort();
            controller?.dispose?.();
            host.remove();
        },
    };
}
