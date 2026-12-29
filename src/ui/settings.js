    function defaultSettingsTab() {
      return 'preferences';
    }

    function formatDiagSummary(item, fallback = '') {
      if (!item) return String(fallback || '');
      const key = item.summaryKey;
      if (key) {
        const raw = item.summaryParams && typeof item.summaryParams === 'object' ? { ...item.summaryParams } : {};
        const phaseRaw = String(raw.vecPhase || '').trim().toLowerCase()
          || (typeof raw.vecPart === 'string' ? raw.vecPart.replace(/^[ ·]+/, '').trim().toLowerCase() : '');
        if (phaseRaw && key === 'diagSumIdxOk') {
          const mapKey = phaseRaw === 'ready' ? 'diagVecReady'
            : (phaseRaw === 'indexing' || phaseRaw.startsWith('downloading') || phaseRaw === 'loading' ? 'diagVecIndexing'
              : (phaseRaw === 'idle' ? 'diagVecIdle' : ''));
          if (mapKey && t(mapKey) !== mapKey) raw.vecPart = ` · ${t(mapKey)}`;
        }
        if (Array.isArray(raw.issues) && raw.issues.length) {
          raw.issue = raw.issues.map((it) => {
            if (it?.key) {
              const loc = t(it.key, it.params || {});
              if (loc && loc !== it.key) return loc;
            }
            return String(it?.text || '');
          }).filter(Boolean).join(' · ');
        } else if (raw.issueKey) {
          const loc = t(raw.issueKey, raw.issueParams || {});
          if (loc && loc !== raw.issueKey) raw.issue = loc;
        }
        const translated = t(key, raw);
        if (translated && translated !== key) return translated;
      }
      return String(item.summary || fallback || '');
    }

    function agyMcpRestriction(info) {
      if (info?.mcpDisabled || info?.mcpState === 'disabled') return t('prefMcpDisabled');
      if (info?.mcpState === 'invalid') return t('prefMcpInvalid');
      return '';
    }

    // setupIde can acknowledge the request even when the host declined the
    // write. Prefer the resulting per-app status over the transport status.
    async function connectAgyMemory(info = {}) {
      const failure = t('prefMcpError');
      const blocked = agyMcpRestriction(info);
      if (blocked || typeof adapter.setupIde !== 'function') return { ok: false, error: blocked || failure };
      const connection = await adapter.setupIde('antigravity');
      const status = connection?.desktopApps?.antigravity || connection?.result?.desktopApps?.antigravity;
      const reason = (connection?.results || connection?.result?.results)?.antigravity?.reason;
      const warning = agyMcpRestriction(status) || agyMcpRestriction({ mcpState: reason?.replace(/^mcp_/, '') });
      if (warning) return { ok: false, error: warning };
      if (!connection?.ok || connection.result?.ok === false || (status && status.mcpConfigured !== true)) {
        return { ok: false, error: connection?.error || connection?.result?.error || failure };
      }
      if (!status) {
        await loadOverview(true);
        const app = state.overview?.desktopApps?.antigravity;
        if (agyMcpRestriction(app) || app?.mcpConfigured !== true) return { ok: false, error: agyMcpRestriction(app) || failure };
      }
      return connection;
    }

    // Keep page names stable for existing native entry points and saved links.
    function refreshTurnJobs({ append = false, retryTurnId } = {}) {
      const { sessionUid, projectKey, hostSource } = state;
      if (state.switchingChat || !sessionUid || !sessionUid.startsWith(hostSource + ':') ||
          typeof adapter.getTurnJobs !== 'function') return;
      const target = { sessionUid, hostSource, ...(projectKey && { projectKey }) };
      const prev = state.turnJobs;
      if (prev?.busy && prev.sessionUid === sessionUid && prev.projectKey === projectKey) {
        if (!append && !retryTurnId) prev.invalidated = true;
        return;
      }
      const page = state.turnJobs = { sessionUid, projectKey, busy: true,
        data: prev?.sessionUid === sessionUid && prev.projectKey === projectKey ? prev.data : null };
      const current = () => !disposed && !state.switchingChat && state.turnJobs === page &&
        sessionUid === state.sessionUid && projectKey === state.projectKey && state.hostSource === hostSource;
      return Promise.resolve().then(async () => {
        if (!current()) return;
        if (retryTurnId) {
          render();
          const retried = await adapter.retryTurnJob({ ...target, retryTurnId });
          if (!current()) return;
          if (!retried?.ok) page.error = retried?.reason || 'analysis_error';
          else if (typeof adapter.getChronicle === 'function') await loadChronicle(true);
        }
        if (!current()) return;
        const offset = append ? page.data?.nextOffset : 0;
        const result = await adapter.getTurnJobs({ ...target, offset });
        if (!current()) return;
        if (!result?.ok || result.sessionUid !== sessionUid || projectKey && result.projectKey !== projectKey) {
          page.data = null;
          page.error = result?.reason || 'scope_mismatch';
          return;
        }
        const rows = [...(append ? page.data.jobs : []), ...result.jobs];
        page.data = { ...result, jobs: [...new Map(rows.map(job => [job.turnId, job])).values()] };
      }).catch(() => { page.error = 'analysis_error'; }).finally(() => {
        page.busy = false;
        if (!current() || state.view !== 'settings' || state.settingsTab !== 'maintenance') return;
        if (page.invalidated) return refreshTurnJobs();
        render();
      });
    }

    function renderTurnJobs(navigate) {
      if (typeof adapter.getTurnJobs !== 'function' || !state.sessionUid || state.switchingChat ||
          !state.sessionUid.startsWith(state.hostSource + ':')) return null;
      if (state.turnJobs?.sessionUid !== state.sessionUid || state.turnJobs.projectKey !== state.projectKey) refreshTurnJobs();
      const page = state.turnJobs;
      const data = page?.data;
      const action = (id, text, onclick) => el('button', {
        type: 'button', class: 'cm-btn sm', 'data-action': id, disabled: !!page?.busy, text, onclick,
      });
      const heading = { ok: 'jobDone', skipped: 'pmSkipped', pending: 'pmQueued', running: 'pmRunning',
        awaiting_final: 'pmWaitingFinal', failed: 'pmFailed' };
      const modelFailure = code => /provider|key|model|timeout|quota|prompt|llm|api|http|limit|network|auth/.test(code || '');
      const reason = code => t(({ source_changed:'jobSourceChanged', awaiting_final:'pmWaitingFinal',
        unsupported_card_claim:'jobUnsupportedClaim',
        invalid_fact_target:'jobMissingFact', index_error:'jobIndex', session_locked:'pmRunning', worker_locked:'pmRunning', not_retryable:'pmAlreadyProcessed',
        scope_mismatch:'pmNoExcerpt', no_new_facts:'pmSkipped', gated_trivial:'pmSkipped' })[code]
        || (modelFailure(code) ? 'jobModel' : 'pmFailed'));
      const box = el('div', { class: 'cm-card', 'data-panel': 'turn-jobs' },
        el('div', { class: 'cm-panel-head' }, el('strong', { text: t('jobTitle') + (data ? ' · ' + data.total : '') }),
          action('jobs-refresh', page?.busy ? t('loading') : t('reloadUi'), () => refreshTurnJobs())));
      if (page?.error) box.append(el('div', { role: 'alert', text: reason(page.error) }));
      if (!data) return box;
      if (!data.total) box.append(el('span', { class: 'cm-muted', text: t('pmNoRun') }));
      const failed = data.counts.failed + data.counts.pending + data.counts.awaiting_final;
      if (failed) box.append(el('strong', { class: 'cm-settings-note', text: t('jobWaiting') + ' · ' + failed }));
      for (const job of data.jobs) {
        const title = t(heading[job.status] || 'pmFailed');
        const meta = [job.ts && new Date(job.ts).toLocaleString(state.lang), job.attempts && t('jobAttempts') + ' ' + job.attempts,
          job.topics && t('pmTopicCount') + ' ' + job.topics, job.facts && t('pmChangedFacts') + ' ' + job.facts,
          job.retryAt && t('jobNext') + ' ' + new Date(job.retryAt).toLocaleString(state.lang)].filter(Boolean).join(' · ');
        const row = el('div', { class: 'cm-job-row', 'data-job-status': job.status },
          el('div', { class: 'cm-settings-copy' },
            el('strong', { text: title }), el('span', { class: 'cm-muted', text: meta }),
            job.reason && reason(job.reason) !== title ? el('span', { text: reason(job.reason) }) : null));
        if (modelFailure(job.reason)) row.append(action('job-model', t('prefModels'), () => navigate('models')));
        if (job.canRetry && typeof adapter.retryTurnJob === 'function') {
          row.append(action('job-retry', t('cmCtxRetry'), () => refreshTurnJobs({ retryTurnId: job.turnId })));
        }
        box.append(row);
      }
      if (data.nextOffset != null) box.append(action('jobs-more', t('jobMore'), () => refreshTurnJobs({ append: true })));
      return box;
    }

    async function refreshCliChoices(automatic = false) {
      if (disposed || state.cliRefreshing) return;
      state.cliChoicesRequested = true;
      state.cliRefreshing = true;
      if (!automatic) render();
      try {
        const r = await adapter.refreshCliStatus();
        if (disposed) return;
        if (!r?.ok || !r.cliTools) {
          if (!automatic) showReadError(r, t('bmUi_offline'));
          return;
        }
        if (state.overview) {
          state.overview.cliTools = r.cliTools;
          if (r.hotPool) state.overview.hotPool = r.hotPool;
        }
      } catch (err) {
        if (!disposed && !automatic) showReadError(err, t('bmUi_offline'));
      } finally {
        state.cliRefreshing = false;
        if (!disposed && state.view === 'settings' && state.settingsTab === 'models') {
          // Discovery must not replace an in-progress key or provider edit.
          if (automatic && root.querySelector('input:focus, textarea:focus, select:focus')) {
            const button = root.querySelector('[data-action="refresh-cli-status"]');
            if (button) { button.disabled = false; button.setAttribute('aria-busy', 'false'); }
          } else render();
        }
      }
    }

    function renderSettingsView() {
      const ov = state.overview || {};
      const cfg = ov.config || {};
      const cfgCh = cfg.chronicle || {};
      const cfgSearch = cfg.search || ov.searchPrefs || {};
      const cfgMods = cfg.modules || ov.modules || {};
      const uiPrefs = ov.uiPrefs || cfg.ui || {};
      const upd = ov.updateState || {};
      const cp = ov.customProvider || {};
      const cliTools = ov.cliTools || {};
      const routing = cfgCh.routing || { enabled: false, cliEnabled: [], cliModels: {}, byTask: {}, keepWarm: true };
      const usage = ov.usage || {};
      const keys = ov.keys || [];
      const curProv = String(cfgCh.provider || ov.provider?.mode || 'off');
      const hasRoutedEngine = Boolean(
        routing.enabled && (
          (Array.isArray(routing.cliEnabled) && routing.cliEnabled.length > 0)
          || (Array.isArray(routing.priority) && routing.priority.length > 0)
          || Object.values(routing.byTask || {}).some((v) => v && v !== 'off' && v !== 'local-index')
        )
      );
      const hasAi = Boolean(ov.hasAiProvider || hasRoutedEngine || (curProv && curProv !== 'off'));
      const hasGeminiKey = Boolean(keys.length > 0 || (Array.isArray(usage.keys) && usage.keys.length > 0));
      const features = typeof adapter.renderAgyChatSettings === 'function' && state.hostSource === 'agy';
      const activeHostKey = String(ov.hostSource || state.hostSource || opts.hostSource || '').toLowerCase();
      const desktopOnly = activeHostKey === 'claude' && (ov.claudeVariant === 'desktop' ||
        (ov.desktopApps?.claude?.desktopDetected && !ov.desktopApps.claude.codeDetected));
      const ideNames = { codex: 'Codex', claude: desktopOnly ? 'Claude Desktop' : 'Claude Code', agy: 'AntiGravity', opencode: 'OpenCode', kiro: 'Kiro' };
      const activeIdeName = ideNames[activeHostKey] || 'CrossMem';
      const desktop = features || ['codex', 'opencode'].includes(activeHostKey);
      const verStr = 'v' + (ov.version || i18nBundle.version || '1.7.0');
      const product = features ? 'AntiGravity Features' : 'CrossMem';
      const updateVersion = upd.currentVersion || (!features && (ov.version || i18nBundle.version)) || '';
      const labels = {
        preferences: t('navSettings') + ' CrossMem',
        memory: t('menuMemory'),
        tools: t('prefTools'),
        languages: features ? t('prefAgyLanguage')
          : t('prefLanguage'),
        chat: t('prefChat'),
        models: t('prefModels'),
        connections: t('prefConnections'),
        search: t('prefSearch'),
        modules: t('setTabModules'), maintenance: t('prefDiagnostics'),
        updates: t('prefUpdates'),
        about: t('menuAbout'), feedback: t('prefFeedback'),
        wizard: t('prefWizard'),
      };
      const aliases = { apps: 'connections', info: 'maintenance', more: 'about', diagnostics: 'maintenance' };
      const tab = aliases[state.settingsTab] || state.settingsTab;
      state.settingsTab = labels[tab] && tab !== 'wizard' ? tab : 'preferences';
      const current = state.settingsTab;
      if (current !== 'maintenance') {
        state.diagReceiptSession = '';
        if (!state.turnJobs?.busy) state.turnJobs = null;
      }
      const home = current === 'preferences';
      if (home || state.settingsPath?.at(-1) !== current) state.settingsPath = [current];
      const navigate = (key, back = false) => {
        if (!back) state.settingsPath.push(key);
        state.settingsTab = key;
        state.showUninstallConfirm = false;
        state.diagReportOpen = false;
        state.diagPrivacyWarn = false;
        state.settingsApply = '';
        state.settingsRepairConfirm = false;
        render();
      };
      const goBack = () => {
        if (state.settingsFromSearch && current === 'search') return controller.setView('search');
        if (state.settingsPath.length === 1 && ['chronicle', 'compact'].includes(state.settingsFromView)) {
          const source = state.settingsFromView;
          state.settingsFromView = '';
          return controller.setView(source);
        }
        state.settingsPath.pop();
        navigate(state.settingsPath.at(-1) || 'preferences', true);
      };
      const group = (...rows) => el('div', { class: 'cm-quick-list cm-settings-group' }, ...rows);
      const note = text => el('div', { class: 'cm-muted cm-settings-note', text });
      const item = (key, icon, label, onClick, hint, value, action) => el('button', {
        class: 'cm-info-link-row cm-settings-row', type: 'button', 'data-page': key, 'data-action': action,
        onclick: onClick || (() => navigate(key)),
      }, svgIcon(icon),
        el('span', { class: 'cm-settings-copy' }, el('span', { class: 'cm-settings-label', text: label }),
          hint ? el('span', { class: 'cm-muted', text: hint }) : null),
        value ? el('span', { class: 'cm-settings-value', text: value }) : null,
        el('span', { 'aria-hidden': 'true', class: 'cm-settings-arrow', text: '›' }));
      const link = (key, icon, hint, value, action) => item(key, icon, labels[key], null, hint, value, action);
      const openWizard = () => {
        state.wizardOrigin = current;
        resumeWizard(ideNames[activeHostKey] ? activeHostKey : '');
        render();
      };
      const wizardRow = () => item('wizard', 'compass', labels.wizard, openWizard, '', '', 'open-wizard');
      const reportError = err => showToast(t('errPrefix') + (err?.message || err?.error || t('prefFailed')), true);
      const disableBrokenGeminiKeys = async () => {
        if (state.settingsSaving) return;
        state.settingsSaving = true;
        render();
        try {
          const allKeys = (Array.isArray(usage.keys) && usage.keys.length) ? usage.keys : keys;
          const enabledKeys = allKeys.filter((k) => k && k.id && !k.disabled);
          if (typeof adapter.manageKey === 'function') {
            for (const k of enabledKeys) {
              await adapter.manageKey({ action: 'toggle', id: k.id });
            }
          }
          if (typeof adapter.saveConfig === 'function') {
            const patch = {};
            if (curProv === 'byok-gemini') patch.provider = 'off';
            if (routing && typeof routing === 'object') {
              const nextPri = Array.isArray(routing.priority) ? routing.priority.filter((p) => p !== 'byok-gemini') : routing.priority;
              const hasOtherCli = Array.isArray(routing.cliEnabled) && routing.cliEnabled.length > 0;
              const hasOtherEngine = hasOtherCli || (Array.isArray(nextPri) && nextPri.length > 0);
              const nextByTask = { ...(routing.byTask || {}) };
              let changed = Array.isArray(routing.priority) && nextPri.length !== routing.priority.length;
              for (const [role, val] of Object.entries(nextByTask)) {
                if (val === 'byok-gemini') {
                  nextByTask[role] = hasOtherEngine ? '' : 'off';
                  changed = true;
                }
              }
              if (changed) {
                patch.routing = { ...routing, byTask: nextByTask, ...(Array.isArray(nextPri) ? { priority: nextPri } : {}) };
              }
            }
            if (Object.keys(patch).length > 0) {
              await adapter.saveConfig({ ...patch, targetIde: 'all' });
            }
          }
          state.diagDismissedSig = '';
          await Promise.all([loadOverview(true), loadDiagnostics(false)]);
          showToast(t('diagDisableGeminiDone'));
        } catch (err) {
          reportError(err);
        } finally {
          state.settingsSaving = false;
          render();
        }
      };
      const agy = (Array.isArray(ov.desktopApps)
        ? ov.desktopApps.find(app => app.id === 'antigravity') : ov.desktopApps?.antigravity) || {};
      const mcpWarning = agyMcpRestriction(agy);
      const agyPresent = agy.detected || features;
      const mcpMissing = !mcpWarning && !agy.mcpConfigured && (agy.mcpState === 'missing' || agy.mcpConfigured === false);
      const connectMcp = async () => {
        if (state.connectingMcp || mcpWarning) return;
        state.connectingMcp = true;
        state.mcpConnectError = '';
        render();
        try {
          const result = await connectAgyMemory(agy);
          if (!result?.ok) throw result;
          showToast(t('connected'));
        } catch (err) {
          state.mcpConnectError = err?.error || err?.message || t('autoUnavailable');
          reportError(err);
        } finally {
          await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          state.connectingMcp = false;
          render();
        }
      };
      const mcpNotice = () => el('div', { class: 'cm-card', 'data-panel': 'agy-mcp', role: 'status' },
        note(mcpWarning || t('prefMcpHint')),
        !mcpWarning && typeof adapter.setupIde === 'function'
          ? el('button', { type: 'button', class: 'cm-btn primary', 'data-action': 'connect-agy-mcp',
              disabled: state.connectingMcp, onclick: connectMcp,
              text: t('prefConnectMcp') }) : null,
        !mcpWarning && state.mcpConnectError ? el('div', { role: 'alert', text: state.mcpConnectError }) : null);
      // Apply a preference only after the owner confirms it. The checkbox may
      // already be checked by the browser, but the snapshot remains unchanged.
      const saveUi = async patch => {
        if (state.settingsSaving || typeof adapter.saveUiPrefs !== 'function') { render(); return false; }
        state.settingsSaving = true;
        render();
        try {
          const result = await adapter.saveUiPrefs(patch);
          if (!result?.ok) throw result;
          if (state.overview) {
            state.overview.uiPrefs = { ...state.overview.uiPrefs, ...patch };
            if (state.overview.config) state.overview.config.ui = { ...state.overview.config.ui, ...patch };
          }
          if (patch.lang) { state.langManual = true; setLang(patch.lang, { persist: false }); }
          if (patch.updateChannel) state.updateCheck = { channel: patch.updateChannel, pendingCheck: true };
          await loadOverview(true);
          showToast(t('saved'));
          return true;
        } catch (err) {
          reportError(err);
          return false;
        } finally { state.settingsSaving = false; render(); }
      };
      const prefBusy = Boolean(state.settingsSaving || state.updateBusy || typeof adapter.saveUiPrefs !== 'function');
      const toggle = (key, title, checked, hint, disabled = false) => el('div', { class: 'cm-switch-row' },
        el('div', { class: 'cm-settings-copy' }, el('span', { text: title }),
          hint ? el('span', { class: 'cm-muted', text: hint }) : null),
        makeSwitch(checked, v => saveUi(key === 'showContextButton' ? { showContextButton: v, ctxTopbarIndicator: v } : { [key]: v }), {
          'data-pref': key, 'aria-label': title, disabled: prefBusy || disabled,
        }));
      const channel = (uiPrefs.updateChannel || upd.updateChannel || upd.channel) === 'beta' ? 'beta' : 'stable';
      const autoUpdate = (uiPrefs.autoUpdate ?? upd.autoUpdate) !== false;
      const ctxEnabled = uiPrefs.ctxEnabled !== false;
      const ctxAlertOn = uiPrefs.ctxAutoAlert !== false;
      const ctxThresh = Number(uiPrefs.ctxAlertThreshold || 80);
      const canOpenBookmarks = typeof adapter.openHiddenTool === 'function';
      const buttons = [
        ['showSearchButton', t('navSearch'), 'search', 'search', cfgMods.smartSearch !== false],
        ['showMemoryButton', t('menuMemory'), 'chronicle', 'layers', cfgMods.projectMemoryEnabled !== false],
        ...(canOpenBookmarks ? [['showBookmarksButton', t('prefBookmarks'), 'bookmarks', 'book', uiPrefs.bookmarksEnabled !== false]] : []),
        ['showContextButton', t('chatSecCtx') + ' · %', 'context', 'gauge', uiPrefs.ctxTopbarIndicator !== false && ctxEnabled],
        ['showLangPill', t('uiLangLbl'), 'languages', 'globe', Boolean(uiPrefs.showLangPill)],
      ];
      const toolBlocked = { showSearchButton: cfgMods.smartSearch === false, showMemoryButton: cfgMods.projectMemoryEnabled === false, showContextButton: !ctxEnabled };
      const visible = ([key, , , , fallback]) => !toolBlocked[key] && (uiPrefs[key] ?? fallback)
        && (key !== 'showContextButton' || uiPrefs.ctxTopbarIndicator !== false);
      const openTool = tool => {
        if (tool === 'languages') return navigate('languages');
        if (typeof adapter.openHiddenTool !== 'function') return controller.setView(tool);
        Promise.resolve().then(() => adapter.openHiddenTool(tool)).then(result => {
          if (result === false || result?.ok === false) reportError(result);
        }).catch(reportError);
      };
      const renderProfileScopeBar = (sections) => el('div', { class: 'cm-profile-bar', 'data-profile-ide': activeHostKey },
        el('span', { class: 'cm-profile-bar-lbl' },
          el('span', { class: 'cm-profile-dot' }),
          el('span', { text: t('profileScopeBanner', { ide: activeIdeName }) }),
        ),
        typeof adapter.applyProfileToAll === 'function' && ideNames[activeHostKey] && state.settingsApply !== current
          ? el('button', {
              type: 'button',
              class: 'cm-btn sm',
              'data-action': 'apply-profile-all',
              text: t('applyAllIdesBtn'),
              onclick: () => { state.settingsApply = current; render(); },
            })
          : null,
        state.settingsApply === current ? el('div', { class: 'cm-settings-confirm' },
          note((sections.includes('ui') ? labels.tools + ' · ' + labels.chat : labels[current]) + ' · ' +
            activeIdeName + ' → ' + Object.values(ideNames).filter(name => name !== activeIdeName).join(', ')),
          el('div', { class: 'cm-row' },
            el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'),
              onclick: () => { state.settingsApply = ''; render(); } }),
            el('button', { type: 'button', class: 'cm-btn sm primary', text: t('applyAllIdesBtn'), 'data-action': 'confirm-profile-all',
              onclick: async () => {
                state.settingsApply = ''; render();
                try {
                  const result = await adapter.applyProfileToAll({ sourceIde: activeHostKey, sections });
                  if (!result?.ok) throw result;
                  showToast(t('applyAllIdesDone', { ide: activeIdeName }));
                  await loadOverview(true);
                } catch (err) { reportError(err); }
              } }))) : null,
      );

      const panel = el('div', { class: 'cm-panel cm-settings', 'data-view': 'settings', 'data-settings-tab': current });
      const appendSection = (...nodes) => panel.append(...nodes.filter(Boolean));
      const closeTitle = t('prefClose');
      const projectName = ov.activeSession?.projectLabel || state.chronicle?.activeProjectLabel;
      const hostCaption = [activeIdeName, features ? 'Features' : '', home && projectName].filter(Boolean).join(' · ');
      panel.append(el('div', { class: 'cm-sticky-hdr' },
        el('div', { class: 'cm-brand-hdr' },
          el('div', { class: 'cm-brand-hdr-left' },
            home ? el('div', { class: 'cm-brand-logo' }, svgIcon('layers')) :
              el('button', { type: 'button', class: 'cm-icon-btn', text: '←', 'aria-label': t('back'), title: t('back'), onclick: goBack }),
            el('div', { class: 'cm-settings-copy' },
              el('strong', { text: labels[current] }),
              el('span', { class: 'cm-muted', text: current === 'updates'
                ? product + (updateVersion ? ' · v' + updateVersion : '') : hostCaption }),
            )),
          el('button', { type: 'button', class: 'cm-icon-btn ghost', text: '✕', 'aria-label': closeTitle, title: closeTitle,
            onclick: () => typeof opts.onClose === 'function' ? opts.onClose() : controller.setView('chronicle') }),
        )));
      const unreadReportsCount = Number(ov.submittedReports?.unreadCount || (Array.isArray(state.submittedReports) ? state.submittedReports.filter((r) => r.unread).length : 0));
      const feedbackRow = () => link('feedback', 'send', '', unreadReportsCount > 0 ? String(unreadReportsCount) : '');
      const community = () => el('div', { class: 'cm-settings-community' },
        el('button', { type: 'button', class: 'cm-btn', 'data-action': 'open-wrapped', title: t('wrappedSub'),
          onclick: () => openWrappedPage() }, svgIcon('sparkle'), el('span', { text: t('wrappedBtn', { y: new Date().getFullYear() }) })),
        el('button', { type: 'button', class: 'cm-btn', 'data-page': 'feedback',
          onclick: () => navigate('feedback') }, svgIcon('send'), el('span', { text: labels.feedback }),
          unreadReportsCount > 0 ? el('span', { class: 'cm-rep-badge', text: String(unreadReportsCount) }) : null),
        el('button', { type: 'button', class: 'cm-btn', 'data-action': 'star',
          onclick: () => dismissStarPrompt({ openRepo: true, showThanks: false }) }, svgIcon('star'), el('span', { text: t('starBtn') })),
        el('button', { type: 'button', class: 'cm-btn', 'data-action': 'donate',
          onclick: () => openExternal(LINKS.githubRepo + '#-support--donate') }, svgIcon('heart'), el('span', { text: t('donateBtn') })));
      const openReleases = () => openExternal((features ? LINKS.featuresRepo : LINKS.githubRepo) + '/releases');
      const updateLink = () => link('updates', 'download',
        upd.updateAvailable && !state.updateCheck?.pendingCheck ? t('updateAvail', { v: upd.latestVersion })
          : t('prefChannelHint'), channel === 'beta' ? t('prefBetaTag') : t('prefStableTag'));
      if (home) {
        if (!state.diagData && !state.diagLoading && !state.settingsDiagRequested && typeof adapter.getDiagnostics === 'function') {
          state.settingsDiagRequested = true;
          void loadDiagnostics(true);
        }
        const renderDiagAlertBanner = () => {
          const diag = state.diagData;
          if (!diag || (diag.overall !== 'error' && diag.overall !== 'warn')) return null;
          const checks = Array.isArray(diag.checks) ? diag.checks : [];
          const primary = checks.find(c => c.status === 'error') || checks.find(c => c.status === 'warn' && !c.secondaryOnly);
          if (!primary) return null;
          const isErr = primary.status === 'error' || diag.overall === 'error';
          const lblKey = `diagCheck_${primary.id}`;
          const partLabel = t(lblKey) !== lblKey ? t(lblKey) : primary.id;
          const sumTxt = formatDiagSummary(primary, t('diagAlertBanner'));
          const alertSig = `${primary.id}:${primary.status}:${sumTxt}`;
          if (state.diagDismissedSig && state.diagDismissedSig === alertSig) return null;
          const autoTried = Boolean(diag.autoHeal?.attempted && !diag.autoHeal?.resolvedIds?.includes(primary.id));
          const kind = primary.actionKind || (primary.fixable ? 'repair' : 'recheck_report');
          const canRepair = typeof adapter.repairDiagnostics === 'function';
          const actions = [];
          if (kind === 'repair' && canRepair) {
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm primary', 'data-action': 'diag-banner-fix',
              disabled: state.diagRepairing || state.diagLoading,
              onclick: () => { state.diagDismissedSig = ''; void runDiagnosticsRepair(); },
            }, svgIcon('wrench'), el('span', { text: state.diagRepairing ? t('diagRepairing') : t('diagBannerFixNow') })));
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm ghost', 'data-action': 'diag-banner-recheck',
              disabled: state.diagRepairing || state.diagLoading || typeof adapter.getDiagnostics !== 'function',
              text: state.diagLoading ? t('diagRunning') : t('diagRunBtn'),
              onclick: () => { state.diagDismissedSig = ''; void loadDiagnostics(false); },
            }));
          } else if (kind === 'reconnect_host' && typeof adapter.reconnectHost === 'function') {
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm primary', 'data-action': 'diag-banner-reconnect',
              disabled: state.diagRepairing || state.diagLoading,
              onclick: async () => {
                if (state.diagRepairing) return;
                state.diagDismissedSig = '';
                state.diagRepairing = true;
                render();
                try {
                  await adapter.reconnectHost();
                } catch {}
                try {
                  await Promise.all([loadOverview(true), loadDiagnostics(false)]);
                } finally {
                  state.diagRepairing = false;
                  render();
                }
              },
            }, svgIcon('refresh'), el('span', { text: state.diagRepairing ? t('diagRunning') : t('diagReconnectBtn') })));
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm ghost', 'data-action': 'diag-banner-recheck',
              disabled: state.diagRepairing || state.diagLoading || typeof adapter.getDiagnostics !== 'function',
              text: state.diagLoading ? t('diagRunning') : t('diagRunBtn'),
              onclick: () => { state.diagDismissedSig = ''; void loadDiagnostics(false); },
            }));
          } else if (kind === 'open_models') {
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm primary', 'data-action': 'diag-banner-models',
              text: t('diagBannerOpenModels'),
              onclick: () => navigate('models'),
            }));
            if (primary.id === 'ai_providers' && primary.geminiBroken) {
              actions.push(el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'diag-banner-disable-gemini',
                disabled: state.settingsSaving || state.diagLoading,
                text: t('diagDisableBrokenGeminiBtn'),
                onclick: () => { void disableBrokenGeminiKeys(); },
              }));
            }
          } else if (kind === 'open_connections') {
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm primary', 'data-action': 'diag-banner-connections',
              text: t('diagBannerOpenConnections'),
              onclick: () => navigate('connections'),
            }));
          } else {
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm primary', 'data-action': 'diag-banner-recheck',
              disabled: state.diagLoading || typeof adapter.getDiagnostics !== 'function',
              text: state.diagLoading ? t('diagRunning') : t('diagRunBtn'),
              onclick: () => { state.diagDismissedSig = ''; void loadDiagnostics(false); },
            }));
            actions.push(el('button', {
              type: 'button', class: 'cm-btn sm ghost', 'data-action': 'diag-banner-report',
              text: t('diagBannerReport'),
              onclick: async () => {
                navigate('feedback');
                state.diagReportOpen = true;
                state.diagSendResult = null;
                render();
                await prepareBugReportBundle();
                render();
              },
            }));
          }
          return el('div', {
            class: 'cm-settings-diag-alert ' + (isErr ? 'is-error' : 'is-warn'),
            role: 'alert',
            'data-diag-alert-banner': primary.id,
            'data-diag-alert-level': isErr ? 'error' : 'warn',
          },
            el('div', { class: 'cm-settings-diag-alert-head' },
              svgIcon('alertTriangle'),
              el('div', { class: 'cm-settings-copy' },
                el('strong', { text: t(isErr ? 'diagBannerTitleErr' : 'diagBannerTitleWarn', { part: partLabel }) }),
                el('span', { class: 'cm-muted', text: sumTxt }),
                autoTried ? el('span', { class: 'cm-muted', text: t('diagAutoTriedHint') }) : null,
              ),
              el('button', {
                type: 'button',
                class: 'cm-icon-btn sm',
                'data-action': 'diag-banner-dismiss',
                'aria-label': t('close'),
                title: t('close'),
                onclick: () => {
                  state.diagDismissedSig = alertSig;
                  try { sessionStorage.setItem('cm_diag_dismissed_sig', alertSig); } catch {}
                  emitHeaderSnapshot();
                  render();
                },
              }, svgIcon('x')),
            ),
            el('div', { class: 'cm-settings-diag-alert-actions' }, ...actions),
          );
        };
        const codexReview = activeHostKey === 'codex' && state.codexHookVerify?.wantAutoInject;
        const setupPending = needsMemorySetup();
        const connected = activeHostKey === 'codex'
          ? codexReview && ['active_verified', 'trusted_unverified'].includes(state.codexHookVerify.state)
          : ideNames[activeHostKey] && ['every_turn', 'session_start'].includes(cfgCh.injectMode)
            && (!ov.hookStatus || ov.hookStatus.injectEnabled);
        const showMcp = agyPresent && (activeHostKey === 'agy' || !ideNames[activeHostKey]) && (mcpWarning || mcpMissing);
        const diagAlert = renderDiagAlertBanner();
        if (diagAlert) panel.append(diagAlert);
        const latestUnreadRep = ov.submittedReports?.latestUnread || (Array.isArray(state.submittedReports) ? state.submittedReports.find((r) => r.unread) : null);
        if (unreadReportsCount > 0 && latestUnreadRep) {
          const isClosedOnly = latestUnreadRep.state === 'closed' && Number(latestUnreadRep.replyCount ?? (latestUnreadRep.replies || []).filter((x) => x.role === 'maintainer').length) === 0;
          panel.append(el('div', {
            class: 'cm-settings-diag-alert is-ok',
            role: 'status',
            'data-report-reply-banner': latestUnreadRep.reportId || '1',
          },
            el('div', { class: 'cm-settings-diag-alert-head' },
              svgIcon('sparkle'),
              el('div', { class: 'cm-settings-copy' },
                el('strong', { text: t(isClosedOnly ? 'repBannerClosed' : 'repBannerTitle', { n: latestUnreadRep.issueNumber || latestUnreadRep.reportId }) }),
                el('span', { class: 'cm-muted', text: `ID ${latestUnreadRep.reportId}` }),
              ),
              el('button', {
                type: 'button', class: 'cm-icon-btn sm', 'data-action': 'report-banner-dismiss',
                'aria-label': t('close'), title: t('close'),
                onclick: async () => {
                  if (typeof adapter.markBugReportSeen === 'function') {
                    await adapter.markBugReportSeen({ reportId: latestUnreadRep.reportId });
                  }
                  if (state.overview?.submittedReports) {
                    state.overview.submittedReports = { ...state.overview.submittedReports, unreadCount: 0, latestUnread: null };
                  }
                  if (Array.isArray(state.submittedReports)) {
                    state.submittedReports = state.submittedReports.map((r) => (r.reportId === latestUnreadRep.reportId ? { ...r, unread: false } : r));
                  }
                  render();
                },
              }, svgIcon('x')),
            ),
            el('div', { class: 'cm-settings-diag-alert-actions' },
              el('button', {
                type: 'button', class: 'cm-btn sm primary', 'data-action': 'report-banner-open',
                text: t('repBannerOpenBtn'),
                onclick: () => {
                  state.submittedReportsRequested = false;
                  navigate('feedback');
                },
              }),
              latestUnreadRep.state === 'closed'
                ? el('button', {
                    type: 'button', class: 'cm-btn sm ghost', 'data-action': 'report-banner-updates',
                    text: t('repCheckUpdateBtn'),
                    onclick: () => navigate('updates'),
                  })
                : null,
            ),
          ));
        }
        if (desktopOnly) panel.append(note('Claude Desktop · ' + t('prefRequestHint')));
        else if (showMcp) panel.append(mcpNotice());
        else if (!connected && (!setupPending || codexReview) && ideNames[activeHostKey]) panel.append(renderAutoMemory(activeHostKey));
        if (setupPending) {
          const explainSetup = !connected && !codexReview && !['every_turn', 'session_start'].includes(cfgCh.injectMode);
          panel.append(el('div', { class: 'cm-settings-pending', role: 'status' },
            svgIcon('alertTriangle'),
            el('div', { class: 'cm-settings-copy' }, el('strong', { text: t('setupPending') }),
              explainSetup ? el('span', { class: 'cm-muted', text: t('setupPendingHint') }) : null),
            el('button', { type: 'button', class: 'cm-btn', 'data-action': 'resume-setup',
              text: t('setupContinue'), onclick: openWizard })));
        }
        if (!setupPending && ov.config?.profiles) {
          const suggestion = renderNewIdeBanner();
          if (suggestion) panel.append(suggestion);
        }
        const hidden = buttons.filter(row => row[2] !== 'languages' && (!visible(row) || (visible(row) && typeof adapter.isTopbarToolMissing === 'function' && adapter.isTopbarToolMissing(row[2]))));
        if (hidden.length) panel.append(note(t('prefHidden')),
          group(...hidden.map(([, label, tool, icon]) => item('hidden-' + tool, icon, label, () => openTool(tool)))));
        const curLang = UI_LANGS.find(l => l.code === state.lang) || UI_LANGS[0];
        const diagnostics = state.diagData?.overall;
        const connections = link('connections', 'layers', connected
          ? autoLabel(activeHostKey, activeHostKey === 'codex', true) : t('prefPermissions'), activeIdeName);
        if (connected) connections.setAttribute('data-memory-state', activeHostKey === 'codex' ? state.codexHookVerify.state : 'enabled');
        const maintenance = link('maintenance', 'activity', t('prefDiagnosticsHint'),
          diagnostics === 'error' ? t('diagErr') : diagnostics === 'warn' ? t('diagWarn') : '');
        if (diagnostics) maintenance.setAttribute('data-health', diagnostics);
        panel.append(
          group(link('tools', 'sliders', desktop ? t('prefToolsHint') : t('chatSecUx')),
            link('languages', 'globe', features ? 'AntiGravity Features' : t('prefLanguageHint'), curLang.native, 'info-lang-toggle'),
            link('chat', 'chat', ctxEnabled && ctxAlertOn ? t('chatCtxThreshold') + ' · ' + ctxThresh + '%' : t('prefNoAlerts'))),
          group(connections,
            link('models', 'sparkle', t('prefModelsHint')),
            link('search', 'search', t('prefSourcesHint'))),
          group(maintenance, updateLink()), community(),
          el('div', { class: 'cm-settings-footer' }, wizardRow(), item('about', 'book', labels.about + ' · ' + verStr)));
      }
      if (current === 'memory' || current === 'connections') {
        if (ideNames[activeHostKey] && !desktopOnly) panel.append(renderAutoMemory(activeHostKey));
        const openMemory = (plane, chrDrawer = '') => {
          state.plane = plane;
          controller.setView('chronicle', { chrDrawer });
        };
        if (current === 'memory') panel.append(group(
          item('find', 'search', t('setTabSearch'), () => controller.setView('search')),
          item('history', 'book', t('menuHistory'), () => openMemory('archive')),
          item('manage', 'dossierPen', t('menuManage'), () => openMemory('plane1', 'settings')),
          item('context', 'gauge', t('cmCtxTitle'), () => controller.setView('context'))));
        else panel.append(group(link('memory', 'layers'), link('modules', 'tools')));
      }
      if (current === 'tools') {
        const defaults = Object.fromEntries(buttons.map(([key]) => [key, key === 'showLangPill' ? false : true]));
        defaults.ctxTopbarIndicator = true;
        if (desktop) Object.assign(defaults, { bookmarksEnabled: true, quotaEnabled: true });
        if (features) defaults.panelTheme = 'native';
        appendSection(note(t('prefKeepHidden')),
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { text: t('prefToolbar') }),
              el('span', { class: 'cm-muted', text: buttons.filter(visible).length + ' / ' + buttons.length })),
            ...buttons.map(row => toggle(row[0], row[1], visible(row),
              toolBlocked[row[0]] ? (row[2] === 'context' ? labels.chat : labels.modules) : '', toolBlocked[row[0]])),
            toolBlocked.showContextButton ? link('chat', 'chat') : null,
            toolBlocked.showSearchButton || toolBlocked.showMemoryButton ? link('modules', 'tools') : null),
          desktop ? el('div', { class: 'cm-card' },
            el('strong', { text: t('prefInChat') }),
            toggle('bookmarksEnabled', t('prefFlags'), uiPrefs.bookmarksEnabled !== false),
            toggle('quotaEnabled', t('prefQuota'), uiPrefs.quotaEnabled !== false,
              cfgMods.quotaEnabled === false ? t('prefEnableQuota') : '', cfgMods.quotaEnabled === false),
            cfgMods.quotaEnabled === false && !toolBlocked.showSearchButton && !toolBlocked.showMemoryButton ? link('modules', 'tools') : null) : null,
          features ? el('div', { class: 'cm-card' },
            el('strong', { text: t('prefThemeTitle') }),
            el('div', { class: 'cm-muted', text: t('prefThemeHint') }),
            el('div', { class: 'cm-seg-group' },
              ...[['native', t('prefThemeNative')], ['crossmem', t('prefThemeCrossmem')]].map(([key, text]) => {
                const activeTheme = (uiPrefs.panelTheme === 'crossmem' ? 'crossmem' : 'native') === key;
                return el('button', {
                  type: 'button', class: 'cm-seg-btn' + (activeTheme ? ' active' : ''), 'aria-pressed': String(activeTheme),
                  'data-panel-theme': key, text, disabled: prefBusy, onclick: () => saveUi({ panelTheme: key }),
                });
              }))) : null,
          note(t('prefMenuVisible')),
          el('button', { type: 'button', class: 'cm-btn', 'data-action': 'reset-tools', disabled: prefBusy,
            text: t('prefResetLayout'), onclick: () => saveUi(defaults) }));
      }
      if (current === 'languages') {
        panel.append(note(features ? t('prefAgyLanguageHint') :
          t('prefLanguageScope')),
          el('div', { class: 'cm-lang-grid' }, ...UI_LANGS.map(l => el('button', {
            type: 'button', class: 'cm-lang-opt' + (state.lang === l.code ? ' active' : ''),
            'data-lang': l.code, 'aria-pressed': String(state.lang === l.code), disabled: prefBusy,
            onclick: () => { if (state.lang !== l.code) void saveUi({ lang: l.code }); },
          }, el('span', { class: 'cm-row' }, el('span', { class: 'cm-lang-code-tag', text: l.short }),
            el('span', { lang: l.code, text: l.native })), state.lang === l.code ? el('span', { 'aria-hidden': 'true', text: '✓' }) : null))));
        if (features) {
          panel.append(el('div', { class: 'cm-card', 'data-agy-lang-controls': '1' },
            toggle('domTranslationEnabled', t('domTranslationToggle'), uiPrefs.domTranslationEnabled !== false, t('domTranslationHint')),
            toggle('showLangPill', t('uiLangLbl'), Boolean(uiPrefs.showLangPill))));
        }
        panel.append(el('div', { class: 'cm-card', lang: state.lang }, note(t('prefPreview')),
          el('div', { class: 'cm-row' }, svgIcon('search'), t('navSearch'), svgIcon('book'), t('chatBookmarksLbl'))));
      }
      if (current === 'chat') {
        if (features) panel.append(adapter.renderAgyChatSettings({ makeSwitch, el, t, render, state }));
        const threshValEl = el('span', { class: 'cm-host-badge', text: ctxThresh + '%' });
        const width = uiPrefs.chatWidth || 'default';
        const widthOpts = [['default', t('chatWidthStd')], ['wide', '960px'], ['wider', '1200px'], ['full', t('chatWidthFull')]];
        appendSection(renderProfileScopeBar(['ui']),
          desktop ? el('div', { class: 'cm-card' }, el('strong', { text: t('chatWidthLbl') }),
            el('div', { class: 'cm-seg-group' }, ...widthOpts.map(([key, text]) => el('button', {
              type: 'button', class: 'cm-seg-btn' + (width === key ? ' active' : ''), 'aria-pressed': String(width === key),
              'data-chat-width': key, text, disabled: prefBusy, onclick: () => saveUi({ chatWidth: key }),
            })))) : null,
          el('div', { class: 'cm-card' },
            toggle('ctxEnabled', t('chatSecCtx'), ctxEnabled),
            ctxEnabled ? toggle('ctxAutoAlert', t('chatCtxAlert'), ctxAlertOn, t('chatCtxAlertSub')) : null,
            ctxEnabled && ctxAlertOn ? el('div', {},
              el('div', { class: 'cm-panel-head' }, el('span', { text: t('chatCtxThreshold') }), threshValEl),
              el('input', { type: 'range', class: 'cm-range', min: '50', max: '95', step: '5', value: String(ctxThresh),
                'data-pref': 'ctxAlertThreshold', disabled: prefBusy, 'aria-label': t('chatCtxThreshold'), 'aria-valuetext': ctxThresh + '%',
                oninput: e => { threshValEl.textContent = e.target.value + '%'; e.target.setAttribute('aria-valuetext', threshValEl.textContent); },
                onchange: e => saveUi({ ctxAlertThreshold: Number(e.target.value) }) })) : null),
          el('button', { type: 'button', class: 'cm-btn', 'data-action': 'open-chat-settings',
            onclick: () => { state.chatSetStep = 1; state.chatSetDone = false; state.chatSetWantProject = false; state.closeTabBlocked = false; state.view = 'chat-settings'; render(); void loadChronicle(true); },
          }, el('span', { text: t('chatSetOpenBtn') })),
          // Action 1: Export chat to Markdown (.md)
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'export-md',
            onclick: async () => {
              if (typeof adapter.exportChatMarkdown !== 'function') { showToast(t('errPrefix') + 'Unavailable', true); return; }
              const r = await adapter.exportChatMarkdown({ sessionUid: state.sessionUid || undefined });
              if (!r?.ok || !r.markdown) { showToast(t('errPrefix') + (r?.error || 'No chat'), true); return; }
              downloadBlob(r.filename || 'chat.md', r.markdown, 'text/markdown;charset=utf-8');
              showToast(t('chatExportDone'));
            },
          },
            el('span', { class: 'cm-row' }, svgIcon('download'), el('span', { text: t('chatExportMd') })),
            el('span', { class: 'cm-kbd-pill', text: '.md' }),
          ),

          // Action 2: Chat receipt / card (PNG)
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'chat-receipt',
            onclick: async () => {
              if (typeof adapter.getChatReceiptData !== 'function') { showToast(t('errPrefix') + 'Unavailable', true); return; }
              const r = await adapter.getChatReceiptData({ sessionUid: state.sessionUid || undefined });
              if (!r?.ok) { showToast(t('errPrefix') + (r?.error || 'Error'), true); return; }
              renderChatReceiptPng(r);
              showToast(t('chatReceiptDone'));
            },
          },
            el('span', { class: 'cm-row' }, svgIcon('receipt'), el('span', { text: t('chatReceiptBtn') })),
            el('span', { class: 'cm-kbd-pill', text: 'PNG' }),
          ),
        );
      }

      // ────────────────────────────────────────────────────────────────────────
      // TAB 2: ПОИСК (Per-IDE Search layers + Shared PC Embedding Engine + Rerank Engine!)
      // ────────────────────────────────────────────────────────────────────────
      if (state.settingsTab === 'search') {
        const bm25On = cfgSearch.smartSearch !== false;
        const graphOn = cfgSearch.graphEnabled !== false;
        const vecOn = Boolean(cfgSearch.vectorEnabled);
        const embProv = ['onnx', 'ollama', 'gemini'].includes(String(cfgSearch.embeddingProvider || 'onnx'))
          ? String(cfgSearch.embeddingProvider || 'onnx')
          : 'onnx';
        const vecModel = cfgSearch.vectorModel === 'bge-m3' ? 'bge-m3' : 'gemma-2';
        const ollamaEmbedModel = String(cfgSearch.ollamaEmbedModel || 'bge-m3');
        const geminiEmbedModel = String(cfgSearch.geminiEmbedModel || 'gemini-embedding-001');
        const rerankOn = Boolean(cfgSearch.rerankEnabled);
        const rerankEngine = ['decision', 'ollama', 'llm'].includes(String(cfgSearch.rerankEngine || 'decision'))
          ? String(cfgSearch.rerankEngine || 'decision')
          : 'decision';
        const vecSt = ov.vectorStatus || { phase: 'idle', indexedDocs: 0, profiles: [] };
        if (vecSt.busy) ensureVectorPolling();

        const layerParts = [];
        if (bm25On) layerParts.push('FTS5+');
        if (graphOn) layerParts.push('Graph');
        if (vecOn && (vecSt.phase === 'ready' || vecSt.indexedDocs > 0)) {
          layerParts.push(embProv === 'ollama' ? 'Ollama' : (embProv === 'gemini' ? 'Gemini' : 'ONNX'));
        }
        if (rerankOn) layerParts.push(rerankEngine === 'ollama' ? 'Rerank·Ollama' : (rerankEngine === 'llm' ? 'Rerank·LLM' : 'Rerank'));

        const saveSearchPref = async (patch) => {
          if (state.overview?.config) {
            state.overview.config.search = { ...(state.overview.config.search || {}), ...patch };
          }
          render();
          await adapter.saveConfig({
            ...patch,
            ...(ideNames[activeHostKey] ? { targetIde: activeHostKey } : {}),
          });
          showToast(t('saved'));
          await loadOverview(true);
        };

        const searchCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-subhdr', text: t('searchSecMem') }),
              makeHelpTip(t('searchSecMem'), t('searchBm25Sub')),
            ),
            el('span', { class: 'cm-kbd-pill', text: layerParts.join(' · ') }),
          ),
          // 1) Smart search (BM25+)
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchBm25Lbl') }),
              el('div', { class: 'cm-muted', text: t('searchBm25Sub') }),
            ),
            makeSwitch(bm25On, (v) => saveSearchPref({ smartSearch: v }), { 'data-search-pref': 'smartSearch' }),
          ),
          // 2) Chat relation graph
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchGraphLbl') }),
              el('div', { class: 'cm-muted', text: t('searchGraphSub') }),
            ),
            makeSwitch(graphOn, (v) => saveSearchPref({ graphEnabled: v }), { 'data-search-pref': 'graphEnabled' }),
          ),
          // 3) AI semantic search (ONNX CPU / Ollama GPU / Gemini API — shared index on PC)
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchVecLbl') }),
              el('div', {
                class: 'cm-muted',
                'data-search-vec-sub': embProv,
                text: embProv === 'ollama'
                  ? t('searchVecSubOllama')
                  : (embProv === 'gemini' ? t('searchVecSubGemini') : t('searchVecSubOnnx')),
              }),
            ),
            makeSwitch(vecOn, (v) => saveSearchPref({ vectorEnabled: v }), { 'data-search-pref': 'vectorEnabled' }),
          ),
        );

        if (vecOn) {
          const dotCls = vecSt.phase === 'ready' ? ' ok' : (vecSt.busy || vecSt.phase === 'cached' ? ' warn' : '');
          const cardsSuffix = Number(vecSt.indexedCards || 0) > 0
            ? ` · ${t('searchVecCardsBadge', { n: vecSt.indexedCards })}`
            : '';
          const statusTxt = vecSt.phase === 'installing_runtime'
            ? t('searchVecInstalling')
            : vecSt.phase === 'downloading_model'
              ? t('searchVecDownloading', { pct: vecSt.downloadPct || 0 })
              : vecSt.phase === 'indexing'
                ? t('searchVecIndexing', { done: vecSt.indexedDocs || 0, total: vecSt.totalDocs || 0 })
                : vecSt.phase === 'ready'
                  ? `${t('searchVecReady', { n: vecSt.indexedDocs || 0 })}${cardsSuffix}`
                  : vecSt.phase === 'cached'
                    ? t('searchVecCached')
                    : (vecSt.lastError ? `${t('errPrefix')}${vecSt.lastError}` : t('searchVecIdle'));
          const pctBar = vecSt.phase === 'indexing' ? (vecSt.indexPct || 5) : (vecSt.phase === 'downloading_model' ? (vecSt.downloadPct || 5) : 0);
          const unusedCount = Number(vecSt.unusedModelsCount || 0);
          const unusedTitle = Array.isArray(vecSt.unusedModels) && vecSt.unusedModels.length
            ? vecSt.unusedModels.map((m) => `${m.model} (${m.chunks || 0}/${m.cards || 0})`).join(', ')
            : '';

          const vecBox = el('div', { class: 'cm-vec-box', 'data-embed-box': embProv },
            el('div', { class: 'cm-muted', style: 'font-size:10.8px;', text: t('searchEmbedGlobalNote') }),
            el('div', { class: 'cm-seg-group' },
              ...[['onnx', t('searchEmbedOnnx')], ['ollama', t('searchEmbedOllama')], ['gemini', t('searchEmbedGemini')]].map(([pk, plbl]) => el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (embProv === pk ? ' active' : ''),
                'data-embed-provider': pk,
                text: plbl,
                onclick: () => saveSearchPref({ embeddingProvider: pk }),
              })),
            ),
          );

          if (embProv === 'onnx') {
            vecBox.append(
              el('div', { class: 'cm-seg-group' },
                el('button', {
                  type: 'button', class: 'cm-seg-btn' + (vecModel === 'gemma-2' ? ' active' : ''),
                  'data-onnx-model': 'gemma-2',
                  text: t('searchVecAcc'),
                  onclick: () => saveSearchPref({ vectorModel: 'gemma-2' }),
                }),
                el('button', {
                  type: 'button', class: 'cm-seg-btn' + (vecModel === 'bge-m3' ? ' active' : ''),
                  'data-onnx-model': 'bge-m3',
                  text: t('searchVecFast'),
                  onclick: () => saveSearchPref({ vectorModel: 'bge-m3' }),
                }),
              ),
            );
          } else if (embProv === 'ollama') {
            const olInp = el('input', {
              type: 'text',
              class: 'cm-input',
              style: 'height:28px;font-size:11.5px;',
              value: ollamaEmbedModel,
              placeholder: t('searchOllamaEmbedPh'),
              onchange: (e) => {
                const v = e.target.value.trim();
                if (v) void saveSearchPref({ ollamaEmbedModel: v });
              },
            });
            vecBox.append(
              el('div', { class: 'cm-pills' }, ...['bge-m3', 'qwen3-embedding', 'nomic-embed-text', 'mxbai-embed-large'].map((m) => el('button', {
                type: 'button',
                class: 'cm-pill' + (ollamaEmbedModel === m ? ' on' : ''),
                text: m,
                onclick: () => saveSearchPref({ ollamaEmbedModel: m }),
              }))),
              olInp,
            );
          } else {
            vecBox.append(
              el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('searchGeminiEmbedSub') }),
              el('div', { class: 'cm-muted', style: 'font-size:10.6px;opacity:0.86;', text: t('searchGeminiRadarNote') }),
            );
          }

          vecBox.append(
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + dotCls }),
              el('span', { class: 'cm-muted', style: 'font-size:11.5px;', text: statusTxt }),
            ),
          );
          if (vecSt.busy) {
            vecBox.append(
              el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(4, pctBar)}%` })),
            );
          }
          vecBox.append(
            el('div', { class: 'cm-row' },
              (embProv === 'gemini' && !hasGeminiKey)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm', text: t('searchSetupGo'),
                    onclick: () => navigate('models'),
                  })
                : (!vecSt.modelCached && !vecSt.busy && embProv === 'onnx')
                  ? el('button', {
                      type: 'button', class: 'cm-btn sm primary', text: t('searchVecInstallBtn'),
                      onclick: async () => {
                        if (typeof adapter.vectorInstall !== 'function') return;
                        const r = await adapter.vectorInstall({ embeddingProvider: embProv, modelProfile: vecModel, ollamaEmbedModel, geminiEmbedModel });
                        if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                        ensureVectorPolling();
                        render();
                      },
                    })
                  : (!vecSt.busy)
                    ? el('button', {
                        type: 'button', class: 'cm-btn sm primary', text: t('searchVecSyncBtn'),
                        onclick: async () => {
                          if (typeof adapter.vectorSync !== 'function') return;
                          const r = await adapter.vectorSync({ embeddingProvider: embProv, modelProfile: vecModel, ollamaEmbedModel, geminiEmbedModel });
                          if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                          ensureVectorPolling();
                          render();
                        },
                      })
                    : null,
              (unusedCount > 0 && !vecSt.busy && typeof adapter.vectorPrune === 'function')
                ? el('button', {
                    type: 'button',
                    class: 'cm-btn sm ghost',
                    'data-vec-prune': '1',
                    title: unusedTitle,
                    text: t('searchVecPruneBtn', { n: unusedCount }),
                    onclick: async () => {
                      const r = await adapter.vectorPrune({
                        embeddingProvider: embProv,
                        modelProfile: vecModel,
                        ollamaEmbedModel,
                        geminiEmbedModel,
                      });
                      if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                      if (r?.ok) {
                        const removedN = Array.isArray(r.removedModels) ? r.removedModels.length : unusedCount;
                        showToast(t('searchVecPruned', { n: removedN }));
                        await loadOverview(true);
                      } else if (r?.error) {
                        showToast(t('errPrefix') + r.error, true);
                      }
                    },
                  })
                : null,
              (embProv === 'onnx' && ((vecSt.runtimeInstalled && !vecSt.sharedWithAgy) || vecSt.indexedDocs > 0) && !vecSt.busy)
                ? el('button', {
                    type: 'button', class: 'cm-link-btn muted', text: t('searchVecRemoveBtn'),
                    onclick: async () => {
                      if (typeof adapter.vectorUninstall !== 'function') return;
                      const r = await adapter.vectorUninstall();
                      if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                      showToast(t('saved'));
                      await loadOverview(true);
                    },
                  })
                : null,
            ),
          );
          searchCard.append(vecBox);
        }

        // 4) Precision Rerank (per-IDE toggle + engine picker: Gemini Decision | Ollama offline | API LLM)
        searchCard.append(
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchRerankLbl') }),
              el('div', { class: 'cm-muted', text: (rerankEngine === 'decision' && !hasGeminiKey) ? t('searchRerankNeedKey') : t('searchRerankSub') }),
            ),
            makeSwitch(rerankOn, (v) => saveSearchPref({ rerankEnabled: v }), { 'data-search-pref': 'rerankEnabled' }),
          ),
        );
        if (rerankOn) {
          searchCard.append(
            el('div', { class: 'cm-vec-box', 'data-rerank-engine-box': rerankEngine },
              el('div', { class: 'cm-muted', style: 'font-size:11px;', text: t('searchRerankEngineLbl') }),
              el('div', { class: 'cm-seg-group' },
                ...[['decision', t('searchRerankDecision')], ['ollama', t('searchRerankOllama')], ['llm', t('searchRerankLlm')]].map(([ek, elbl]) => el('button', {
                  type: 'button',
                  class: 'cm-seg-btn' + (rerankEngine === ek ? ' active' : ''),
                  'data-rerank-engine': ek,
                  text: elbl,
                  onclick: () => saveSearchPref({ rerankEngine: ek }),
                })),
              ),
              (rerankEngine === 'decision' && !hasGeminiKey)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm', style: 'align-self:flex-start;', text: t('searchSetupGo'),
                    onclick: () => navigate('models'),
                  })
                : null,
            ),
          );
        }

        // Card 2: Cross-IDE indexing & isolation
        const enabled = new Set(Array.isArray(cfg.enabledSources) ? cfg.enabledSources : ['agy', 'codex', 'claude', 'opencode', 'kiro']);
        const crossCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-subhdr', text: t('searchCrossIdeSec') }),
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-row' },
              el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('strictLbl') }),
              makeHelpTip(t('strictLbl'), t('tipStrictWorkspace')),
            ),
            makeSwitch(cfg.strictWorkspace !== false, async (v) => {
              await adapter.saveConfig({ strictWorkspace: v });
              showToast(t('saved')); await loadOverview(true);
            }),
          ),
          el('div', { class: 'cm-row', style: 'padding-top:4px;border-top:1px solid var(--cm-border);' },
            el('span', { class: 'cm-muted', text: t('sourcesLbl') }),
            ...[['agy', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude'], ['opencode', 'OpenCode'], ['kiro', 'Kiro']].map(([s, lbl]) => el('label', { class: 'cm-chk' },
              el('input', {
                type: 'checkbox', checked: enabled.has(s),
                onchange: async (e) => {
                  if (e.target.checked) enabled.add(s); else enabled.delete(s);
                  if (enabled.size === 0) { e.target.checked = true; enabled.add(s); return; }
                  await adapter.saveConfig({ enabledSources: [...enabled] });
                  showToast(t('saved')); await loadOverview(true);
                },
              }),
              el('span', { text: lbl }), integrationBadge(s),
            )),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'align-self:flex-start;', text: t('reindexBtn'),
            onclick: async () => {
              const r = await adapter.reindex();
              showToast(r?.ok ? t('reindexed') : (r?.error || t('error')), !r?.ok);
              await loadOverview(true);
            },
          }),
        );

        panel.append(
          renderProfileScopeBar(['search']),
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'open-search-from-tab',
            onclick: () => { state.view = 'search'; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('search'), el('span', { text: t('searchOpenBtn') })),
            el('span', { class: 'cm-kbd-pill', text: (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '')) ? '⌘⇧F' : 'Ctrl+Shift+F' }),
          ),
          searchCard,
          crossCard,
          link('modules', 'folder', t('kbAddBtn')),
        );
      }

      if (state.settingsTab === 'models') {
        if (!state.cliChoicesRequested && cliTools.agy?.installed && !cliTools.agy.liveModels
            && typeof adapter.refreshCliStatus === 'function') {
          Promise.resolve().then(() => {
            if (state.view === 'settings' && state.settingsTab === 'models') void refreshCliChoices(true);
          });
        }
        const modelsTargetIde = state.modelsScope === 'ide' ? activeHostKey : 'all';
        const saveModelCfg = async (patch) => {
          await adapter.saveConfig({ ...patch, targetIde: modelsTargetIde });
          showToast(t('saved'));
          await loadOverview(true);
        };
        panel.append(
          el('div', { class: 'cm-profile-bar', 'data-models-scope': modelsTargetIde },
            el('span', { class: 'cm-profile-bar-lbl' },
              el('span', { class: 'cm-profile-dot' }),
              el('span', {
                text: modelsTargetIde === 'all'
                  ? t('modelsScopeAllBanner')
                  : t('profileScopeBanner', { ide: activeIdeName }),
              }),
            ),
            el('div', { class: 'cm-seg-group', style: 'flex:0 0 auto;' },
              el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (modelsTargetIde === 'all' ? ' active' : ''),
                'data-models-scope-btn': 'all',
                text: t('modelsScopeAllBtn'),
                onclick: () => { state.modelsScope = 'all'; render(); },
              }),
              el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (modelsTargetIde !== 'all' ? ' active' : ''),
                'data-models-scope-btn': 'ide',
                text: t('modelsScopeIdeBtn', { ide: activeIdeName }),
                onclick: () => { state.modelsScope = 'ide'; render(); },
              }),
            ),
          ),
        );
        // 1. Connect Models card
        const gemDraft = state.geminiKeyDraft || (state.geminiKeyDraft = { label: '', key: '' });
        const addKeyLbl = el('input', {
          class: 'cm-input', style: 'max-width:120px;', placeholder: t('keyLabelPh'), value: gemDraft.label || '',
          oninput: (e) => { gemDraft.label = e.target.value; },
        });
        const addKeyVal = el('input', {
          class: 'cm-input cm-grow', type: 'password', placeholder: 'AIzaSy…', value: gemDraft.key || '',
          oninput: (e) => { gemDraft.key = e.target.value; },
        });
        const connectCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-row' },
            el('span', { class: 'cm-subhdr', text: t('connectModelsTitle') }),
            makeHelpTip(t('connectModelsTitle'), t('connectModelsSub')),
          ),
          el('div', { class: 'cm-muted', text: t('connectModelsSub') }),
          el('div', { class: 'cm-conn-grid' },
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.showAddGeminiKey ? ' primary' : ''), text: '+ Gemini API',
              onclick: () => { state.showAddGeminiKey = !state.showAddGeminiKey; state.connFormProto = ''; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'openai-compat' ? ' primary' : ''), text: '+ OpenAI / Local',
              onclick: () => {
                const next = state.connFormProto === 'openai-compat' ? '' : 'openai-compat';
                if (next !== state.connFormProto) state.connFormDraft = { label: '', baseUrl: '', apiKey: '', model: '' };
                state.connFormProto = next; state.showAddGeminiKey = false; render();
              },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'anthropic' ? ' primary' : ''), text: '+ Anthropic',
              onclick: () => {
                const next = state.connFormProto === 'anthropic' ? '' : 'anthropic';
                if (next !== state.connFormProto) state.connFormDraft = { label: '', baseUrl: '', apiKey: '', model: '' };
                state.connFormProto = next; state.showAddGeminiKey = false; render();
              },
            }),
          ),
        );
        if (state.showAddGeminiKey) {
          connectCard.append(
            el('div', { class: 'cm-drawer-box' },
              el('div', { class: 'cm-row nowrap' },
                addKeyLbl, addKeyVal,
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', text: t('addKey'),
                  onclick: async () => {
                    if (!addKeyVal.value.trim()) return;
                    const r = await adapter.manageKey({ action: 'add', label: addKeyLbl.value.trim() || 'Primary', keyValue: addKeyVal.value.trim(), targetIde: state.hostSource || undefined });
                    showToast(r?.ok ? (r.autoActivated ? t('qsAutoActivatedToast') : t('saved')) : (r?.error || t('error')), !r?.ok);
                    if (r?.ok) {
                      state.showAddGeminiKey = false;
                      state.geminiKeyDraft = { label: '', key: '' };
                      await loadOverview(true);
                    }
                  },
                }),
              ),
            ),
          );
        }
        if (state.connFormProto) {
          const draft = state.connFormDraft || (state.connFormDraft = { label: '', baseUrl: '', apiKey: '', model: '' });
          const lb = el('input', {
            class: 'cm-input', placeholder: t('connLabelPh'), value: draft.label || '',
            oninput: (e) => { draft.label = e.target.value; },
          });
          const bu = el('input', {
            class: 'cm-input', placeholder: state.connFormProto === 'anthropic' ? 'https://…' : 'http://127.0.0.1:11434/v1', value: draft.baseUrl || '',
            oninput: (e) => { draft.baseUrl = e.target.value; },
          });
          const ak = el('input', {
            class: 'cm-input', type: 'password', placeholder: t('apiKeyPh'), value: draft.apiKey || '',
            oninput: (e) => { draft.apiKey = e.target.value; },
          });
          const looksSmallModel = (m) => {
            const raw = String(m || '').trim().toLowerCase();
            if (!raw) return false;
            const bm = raw.match(/(?:^|[:\-_/])(\d+(?:\.\d+)?)b(?:[^a-z]|$)/i);
            if (bm && Number(bm[1]) < 7) return true;
            if (/(?:^|[:\-_/])\d+(?:\.\d+)?m(?:[^a-z]|$)/i.test(raw)) return true;
            return /(?:tinyllama|smollm|phi3:mini|gemma2?:2b|orca-mini)/i.test(raw);
          };
          const mo = el('input', {
            class: 'cm-input', placeholder: t('modelLbl'), value: draft.model || '',
            oninput: (e) => {
              const prevSmall = looksSmallModel(draft.model);
              draft.model = e.target.value;
              if (prevSmall !== looksSmallModel(draft.model)) render();
            },
          });
          const presetBar = state.connFormProto === 'openai-compat'
            ? el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap' },
                ...[
                  { title: 'Ollama', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3:14b', hint: t('ollamaQualityHint') },
                  { title: 'OpenRouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'google/gemini-2.5-flash', hint: '' },
                  { title: 'NVIDIA NIM (~40 RPM)', label: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', model: 'nvidia/llama-3.3-nemotron-super-49b-v1', hint: t('nvidiaNimHint') },
                ].map((pr) => el('button', {
                  type: 'button', class: 'cm-pill', text: pr.title,
                  onclick: () => {
                    draft.label = pr.label; draft.baseUrl = pr.baseUrl; draft.model = pr.model; draft.presetHint = pr.hint;
                    render();
                  },
                })),
              )
            : null;
          const isSmallOllama = looksSmallModel(draft.model) && (/11434|ollama/i.test(draft.baseUrl || '') || /ollama/i.test(draft.label || ''));
          connectCard.append(
            el('div', { class: 'cm-drawer-box' },
              presetBar,
              draft.presetHint ? el('div', { class: 'cm-muted', style: 'font-size:11.5px', text: draft.presetHint }) : null,
              isSmallOllama ? el('div', { class: 'cm-pm-notice', role: 'alert', style: 'font-size:11.5px;color:var(--cm-amber)', text: t('ollamaTooSmallWarn') }) : null,
              lb, bu, ak, mo,
              el('div', { class: 'cm-row' },
                el('button', {
                  type: 'button', class: 'cm-btn sm', text: t('cancel'),
                  onclick: () => { state.connFormProto = ''; state.connFormDraft = { label: '', baseUrl: '', apiKey: '', model: '' }; render(); },
                }),
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', text: t('save'),
                  onclick: async () => {
                    const mVal = mo.value.trim();
                    const r = await adapter.saveConnection({
                      ...(draft.id ? { id: draft.id } : {}),
                      protocol: state.connFormProto,
                      label: lb.value.trim(),
                      baseUrl: bu.value.trim(),
                      apiKey: ak.value.trim(),
                      model: mVal,
                      liveModel: mVal,
                      backgroundModel: mVal,
                      targetIde: modelsTargetIde,
                      hostSource: state.hostSource,
                    });
                    if (r?.ok) {
                      state.connFormProto = '';
                      state.connFormDraft = { label: '', baseUrl: '', apiKey: '', model: '' };
                      showToast(t('saved'));
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                    } else {
                      showToast(t('errPrefix') + (r?.error || 'Error'), true);
                    }
                  },
                }),
              ),
            ),
          );
        }
        panel.append(connectCard);

        // 2. Connected Models + Cascade Selector + 2-row CLI Subscriptions & Tandem (frame_02_9s.jpg!)
        const namedConns = Array.isArray(cp.connections) ? cp.connections : [];
        const activeCount = (keys.length > 0 ? 1 : 0) + namedConns.length;
        const modelsCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('connectedModelsTitle') }),
            el('span', { class: 'cm-host-badge', text: String(activeCount) }),
          ),
          el('div', { class: 'cm-muted', text: t('connectedModelsSub') }),
        );

        const isGemActive = curProv === 'byok-gemini';
        const curGemModel = String(cfgCh.model || '');
        const gemModelOpts = [
          ['', t('autoCascadeLbl')],
          ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'],
          ['gemini-3.1-flash-lite-preview', 'Gemini 3.1 Flash Lite'],
          ['gemma-4-31b-it', 'Gemma 4 31B'],
          ['gemma-4-26b-a4b-it', 'Gemma 4 26B A4B'],
          ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite'],
        ];
        if (curGemModel && !gemModelOpts.some(([id]) => id === curGemModel)) {
          gemModelOpts.push([curGemModel, curGemModel]);
        }
        modelsCard.append(
          el('div', { class: 'cm-prov-block' + (isGemActive ? ' active' : '') },
            el('div', { class: 'cm-panel-head' },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
                el('strong', { style: 'font-size:12px;', text: 'Google Gemini API' }),
                el('span', { class: 'cm-host-badge', text: 'Gemini' }),
              ),
              el('button', {
                type: 'button', class: 'cm-btn sm' + (isGemActive ? ' primary' : ''),
                text: isGemActive ? t('activeBtn') : t('selectBtn'),
                onclick: async () => { await saveModelCfg({ provider: 'byok-gemini' }); },
              }),
            ),
            isGemActive
              ? el('select', {
                  class: 'cm-select',
                  onchange: async (e) => {
                    await saveModelCfg({ provider: 'byok-gemini', model: e.target.value });
                  },
                }, ...gemModelOpts.map(([id, lbl]) => el('option', { value: id, selected: id === curGemModel, text: lbl })))
              : null,
          ),
        );

        for (const cn of namedConns) {
          const isCnAct = curProv === cn.protocol && String(cp.activeConnectionId || '') === String(cn.id || '');
          const cnModel = String(cn.liveModel || cn.backgroundModel || '').trim();
          const cnMeta = [cnModel, cn.baseUrl].filter(Boolean).join(' · ');
          modelsCard.append(
            el('div', { class: 'cm-prov-row' + (isCnAct ? ' active' : '') },
              el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
                el('div', { class: 'cm-row' },
                  el('span', { class: 'cm-dot-sm ok' }),
                  el('strong', { style: 'font-size:12px;', text: cn.label || cn.protocol }),
                  el('span', { class: 'cm-host-badge', text: cn.protocol || 'API' }),
                ),
                cnMeta ? el('span', { class: 'cm-muted', style: 'font-size:10.6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', text: cnMeta }) : null,
              ),
              el('div', { class: 'cm-row', style: 'flex-shrink:0;gap:5px;' },
                typeof adapter.testProvider === 'function'
                  ? el('button', {
                      type: 'button', class: 'cm-btn sm',
                      'data-action': 'test-named-conn',
                      text: t('testBtn'),
                      onclick: async () => {
                        const r = await adapter.testProvider({
                          provider: cn.protocol,
                          connectionId: cn.id,
                          model: cnModel || undefined,
                          targetIde: modelsTargetIde,
                        });
                        showToast(
                          r?.ok
                            ? `✓ ${cn.label || cn.protocol} OK (${Number(r.elapsedMs || 0)}ms)`
                            : (r?.error || 'Failed'),
                          !r?.ok,
                        );
                        await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                      },
                    })
                  : null,
                el('button', {
                  type: 'button', class: 'cm-btn sm' + (isCnAct ? ' primary' : ''),
                  text: isCnAct ? t('activeBtn') : t('selectBtn'),
                  onclick: async () => {
                    const assigned = { ...routing.byTask };
                    const ids = { ...routing.connectionByTask };
                    for (const role of ['chronicle','compact','historySync']) {
                      assigned[role] = cn.protocol;
                      ids[role] = cn.id;
                    }
                    await saveModelCfg({ provider: cn.protocol, activeConnectionId: cn.id,
                      ...(cnModel ? { model: cnModel } : {}),
                      routing: { ...routing, byTask: assigned, connectionByTask: ids } });
                  },
                }),
                typeof adapter.deleteConnection === 'function'
                  ? el('button', {
                      type: 'button', class: 'cm-btn sm danger', title: t('del'),
                      'data-action': 'delete-named-conn',
                      text: '✕',
                      onclick: async () => {
                        const r = await adapter.deleteConnection({ id: cn.id, targetIde: modelsTargetIde, hostSource: state.hostSource });
                        showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                        await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                      },
                    })
                  : null,
              ),
            ),
          );
        }

        // CLI Subscriptions & Task Tandem box (2-row compact cards matching frame_02_9s.jpg!)
        const cliBox = el('div', { class: 'cm-cli-box' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { style: 'color:var(--cm-amber);display:inline-flex;' }, svgIcon('zap')),
              el('strong', { style: 'font-size:12px;', text: t('tandemTitle') }),
              makeHelpTip(t('tandemTitle'), t('tipCliModels')),
            ),
            el('div', { class: 'cm-row' },
              el('button', {
                type: 'button', class: 'cm-icon-btn ghost', title: t('refresh'),
                'data-action': 'refresh-cli-status', disabled: state.cliRefreshing, 'aria-busy': String(state.cliRefreshing),
                onclick: () => refreshCliChoices(),
              }, svgIcon('refresh')),
              el('span', { class: 'cm-host-badge', text: t('hotPoolBadge') }),
            ),
          ),
          el('div', { class: 'cm-muted', text: t('tandemSub') }),
        );

        const cliLabels = { agy: 'AntiGravity CLI (agy)', codex: 'Codex CLI', gemini: 'Gemini CLI', claude: 'Claude CLI' };
        const cliCmdDefaults = { agy: 'agy login', codex: 'codex login', claude: 'claude login', gemini: 'gemini' };
        const diagCliSignInSet = new Set(
          (state.diagData?.checks?.find((c) => c.id === 'ai_providers')?.summaryParams?.issues || [])
            .filter((it) => it?.key === 'diagProvCliSignIn' && it?.params?.cli)
            .map((it) => String(it.params.cli).toLowerCase())
        );
        const cliChecks = {};
        const cliModelSels = {};
        for (const cid of ['agy', 'codex', 'gemini', 'claude']) {
          const info = cliTools[cid] || { id: cid, installed: false, models: [] };
          const installed = Boolean(info.installed);
          const authRequired = Boolean(installed && (info.authRequired || diagCliSignInSet.has(cid)));
          const authCmd = String(info.authCommand || cliCmdDefaults[cid] || cid);
          const curEnabled = Array.isArray(routing.cliEnabled) && routing.cliEnabled.includes(cid);
          const curModel = String(routing.cliModels?.[cid] || info.defaultModel || '');
          const models = Array.isArray(info.models) && info.models.length
            ? [...info.models]
            : [{ id: info.defaultModel || '', label: info.defaultModel || `Default ${cid}` }];
          if (curModel && !models.some(m => m.id === curModel)) models.unshift({ id: curModel, label: curModel });
          const chk = el('input', { type: 'checkbox', checked: curEnabled, disabled: !installed });
          const sel = el('select', { class: 'cm-select', id: `cm-cli-model-${cid}`, style: 'max-width:210px;' },
            ...models.map((m) => el('option', { value: m.id, selected: m.id === curModel, text: m.label || m.id || `Default ${cid}` })),
          );
          cliChecks[cid] = chk;
          cliModelSels[cid] = sel;
          cliBox.append(
            el('div', { class: 'cm-cli-card' },
              el('label', { class: 'cm-chk', title: installed ? (authRequired ? t('cliAuthRequiredHint', { cmd: authCmd }) : (info.path || t('cliFound'))) : t('cliMissing') },
                chk,
                el('span', { class: 'cm-dot-sm' + (authRequired ? ' warn' : (installed ? ' ok' : '')) }),
                el('span', { style: installed ? 'font-weight:600;' : 'color:var(--cm-muted);', text: cliLabels[cid] }),
              ),
              authRequired
                ? el('div', {
                    class: 'cm-muted',
                    'data-cli-auth-warn': cid,
                    style: 'font-size:10.8px;color:var(--cm-amber);line-height:1.35;',
                    text: `⚠ ${t('cliAuthRequiredHint', { cmd: authCmd })}`,
                  })
                : null,
              el('div', { class: 'cm-cli-card-bottom' },
                sel,
                el('button', {
                  type: 'button', class: 'cm-btn sm', disabled: !installed, text: t('testBtn'),
                  onclick: async () => {
                    const r = await adapter.testProvider({ provider: `cli:${cid}`, model: sel.value });
                    if (r?.ok) {
                      showToast(`✓ ${cid} OK (${r.elapsedMs || 0}ms)`, false);
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                      render();
                    } else if (r?.authRequired) {
                      showToast(t('cliAuthRequiredHint', { cmd: r.authCommand || authCmd }), true);
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                      render();
                    } else {
                      showToast(r?.error || 'Failed', true);
                    }
                  },
                }),
              ),
            ),
          );
        }

        const taskOpts = [
          ['auto', t('roleAuto')],
          ['off', t('roleOff')],
          ['byok-gemini', 'Gemini API'],
          ...namedConns.map(c => ['connection:' + c.id, [c.label, c.liveModel || c.backgroundModel || c.protocol].filter(Boolean).join(' · ')]),
          ['ollama', 'Ollama'],
          ...(['agy', 'codex', 'claude', 'gemini'].filter((c) => cliTools[c]?.installed).map((c) => [`cli:${c}`, `${c} CLI`])),
        ];
        const byTask = routing.byTask || {};
        const mkRoleSel = (roleKey) => {
          const id = routing.connectionByTask?.[roleKey];
          const curVal = id && ['openai-compat','anthropic'].includes(byTask[roleKey])
            ? 'connection:' + id : String(byTask[roleKey] || 'auto');
          const choices = roleKey === 'radar' ? [...taskOpts, ['local-index', t('routeLocalIndex')]] : taskOpts;
          const optsList = choices.some(([v]) => v === curVal) ? choices : [...choices, [curVal, curVal]];
          return el('select', { class: 'cm-select' }, ...optsList.map(([v, lbl]) => el('option', { value: v, selected: v === curVal, text: lbl })));
        };
        const selRadar = mkRoleSel('radar');
        const selChr = mkRoleSel('chronicle');
        const selCmp = mkRoleSel('compact');
        const selSync = mkRoleSel('historySync');
        const warmChk = el('input', { type: 'checkbox', checked: routing.keepWarm !== false });
        const adaptive = el('input', { type: 'checkbox', checked: routing.adaptive !== false });
        const resident = el('input', { type: 'checkbox', checked: routing.resident === true });
        const reviewModels = new Set(['', routing.reviewModel || '', ...(cliTools.agy?.models || [])
          .map(m => m.id).filter(id => /^gemini-4-(?:neon|hydrogen)-(?:low|medium|high|xhigh)$/.test(id))]);
        const review = el('select', { class: 'cm-select' }, ...[...reviewModels].map(id =>
          el('option', { text:id || t('roleAuto'), value:id, selected:id === (routing.reviewModel || '') })));

        cliBox.append(
          el('div', { class: 'cm-tandem-grid' },
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleRadar') }), selRadar),
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleChronicle') }), selChr),
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleCompact') }), selCmp),
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleHistorySync') }), selSync),
          ),
          el('div', { class:'cm-muted', text:t('taskLocalHint') }),
          el('label', { class: 'cm-chk' }, adaptive, el('span', { text:t('routeAdaptive') })),
          el('div', { class:'cm-muted', text:t('routeAdaptiveHint') }),
          el('label', { class: 'cm-tandem-col' }, el('span', { class:'cm-tandem-lbl', text:t('routeReview') }), review),
          el('label', { class: 'cm-chk' }, resident, el('span', { text:t('routeResident') })),
          el('div', { class: 'cm-panel-head' },
            el('label', { class: 'cm-chk' }, warmChk, el('span', { text: t('hotDaemonChk') })),
            el('button', {
              type: 'button', class: 'cm-btn sm primary', text: t('saveCliTandem'),
              onclick: async () => {
                const nextEnabled = Object.entries(cliChecks).filter(([, c]) => c.checked).map(([k]) => k);
                const nextModels = Object.fromEntries(Object.entries(cliModelSels).map(([k, s]) => [k, s.value]));
                const nextByTask = {}, connectionByTask = {};
                for (const [role, sel] of Object.entries({radar:selRadar, chronicle:selChr, compact:selCmp, historySync:selSync})) {
                  const id = sel.value.startsWith('connection:') ? sel.value.slice(11) : '';
                  connectionByTask[role] = id;
                  nextByTask[role] = id ? namedConns.find(c => c.id === id)?.protocol || byTask[role]
                    : sel.value === 'auto' ? '' : sel.value;
                }
                // Keep priority list cleanly aligned with currently checked CLI runners (never leave stale unchecked CLI first!)
                const enabledCliSet = new Set(nextEnabled.map((k) => `cli:${k}`));
                const prevPriority = Array.isArray(routing.priority) ? routing.priority : [];
                const nextPriority = [];
                for (const item of prevPriority) {
                  if (item.startsWith('cli:') && !enabledCliSet.has(item)) continue;
                  if (!nextPriority.includes(item)) nextPriority.push(item);
                }
                for (const c of nextEnabled) {
                  const eng = `cli:${c}`;
                  if (!nextPriority.includes(eng)) nextPriority.unshift(eng);
                }
                if (hasGeminiKey && !nextPriority.includes('byok-gemini')) nextPriority.push('byok-gemini');
                await saveModelCfg({
                  routing: {
                    ...routing,
                    enabled: nextEnabled.length > 0 || Object.values(nextByTask).some(Boolean),
                    cliEnabled: nextEnabled,
                    cliModels: nextModels,
                    priority: nextPriority,
                    byTask: nextByTask,
                    connectionByTask, adaptive: adaptive.checked, resident: resident.checked, reviewModel:review.value,
                    keepWarm: Boolean(warmChk.checked),
                  },
                });
              },
            }),
          ),
        );
        const calls = (usage.recentCalls || cp.recentCalls || []).filter(c => c.usage?.totalTokens);
        if (calls.length) {
          cliBox.append(el('details', { class: 'cm-drawer-box' },
            el('summary', { text: t('routeMetrics') }),
            ...calls.map(c => el('div', { class:'cm-muted', style:'padding:5px 0;overflow-wrap:anywhere;' },
              el('strong', { text:[c.task,c.model].join(' · ') }),
              el('div', { text: t('routeMetricsLine', { sec:(c.ms/1000).toFixed(1), total:c.usage.totalTokens,
                cached:c.usage.cachedReadTokens ?? '—', thought:c.usage.thoughtTokens ?? '—' }) })))));
        }
        modelsCard.append(cliBox);
        panel.append(modelsCard);

        // 3. Google Gemini API · Limits & 6-model RPD/RPM quota table
        const usageModels = Array.isArray(usage.models) ? usage.models : [];
        const totalToday = Number(
          usage.totalRequestsToday !== undefined
            ? usage.totalRequestsToday
            : (usage.rpdUsed !== undefined ? usage.rpdUsed : keys.reduce((s, k) => s + Number(k.usedToday || k.rpdUsed || 0), 0)),
        );
        const totalCap = Math.max(1, usageModels.reduce((s, m) => s + Number(m.rpdLimit || 0), 0) || Number(usage.rpdLimit || 9500));
        const pctTot = Math.min(100, Math.round((totalToday / totalCap) * 100));
        const resetTxt = usage.resetInLabel ? ` · ${t('resetIn', { t: usage.resetInLabel })}` : '';

        const kLbl = el('input', { class: 'cm-input', style: 'max-width:120px;', placeholder: t('keyLabelPh') });
        const kVal = el('input', { class: 'cm-input cm-grow', type: 'password', placeholder: 'AIzaSy…' });
        const keyCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('geminiLimitsTitle') }),
            el('span', { class: 'cm-host-badge', text: `${totalToday} ${t('perDayShort')}` }),
          ),
          el('div', { class: 'cm-row' },
            el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
            el('span', { style: 'font-size:11.5px;font-weight:600;', text: t('totalReqs', { n: totalToday }) }),
            resetTxt ? el('span', { class: 'cm-muted', text: resetTxt }) : null,
          ),
          el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(totalToday > 0 ? 3 : 0, pctTot)}%` })),
        );

        const usageKeys = (Array.isArray(usage.keys) && usage.keys.length) ? usage.keys : keys;
        if (!usageKeys.length) {
          keyCard.append(el('div', { class: 'cm-muted', text: t('noKeys') }));
        } else {
          for (const k of usageKeys) {
            const kUsed = Number(k.usedToday || k.rpdUsed || 0);
            keyCard.append(
              el('div', { class: 'cm-prov-row' },
                el('div', { class: 'cm-row' },
                  el('span', { class: 'cm-dot-sm' + (!k.disabled ? ' ok' : '') }),
                  el('strong', { style: 'font-size:11.8px;', text: k.label || 'Primary' }),
                  el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:11px;', text: k.masked || '' }),
                ),
                el('div', { class: 'cm-row' },
                  el('span', { class: 'cm-muted', style: 'font-variant-numeric:tabular-nums;', text: `${kUsed} req` }),
                  typeof adapter.testProvider === 'function'
                    ? el('button', {
                        type: 'button', class: 'cm-btn sm',
                        'data-action': 'test-settings-gemini-key',
                        text: t('testBtn'),
                        onclick: async () => {
                          const r = await adapter.testProvider({ provider: 'byok-gemini', keyId: k.id });
                          showToast(
                            r?.ok
                              ? `✓ ${k.label || 'Gemini'} OK (${Number(r.elapsedMs || 0)}ms)`
                              : (r?.error || 'Failed'),
                            !r?.ok,
                          );
                          await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                        },
                      })
                    : null,
                  el('button', {
                    type: 'button', class: 'cm-btn sm', text: k.disabled ? t('enable') : t('disable'),
                    onclick: async () => {
                      await adapter.manageKey({ action: 'toggle', id: k.id });
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                    },
                  }),
                  el('button', {
                    type: 'button', class: 'cm-btn sm danger', text: '✕',
                    onclick: async () => {
                      await adapter.manageKey({ action: 'delete', id: k.id });
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                    },
                  }),
                ),
              ),
            );
          }
        }

        if (usageModels.length > 0) {
          const tbl = el('div', { class: 'cm-gtable' },
            el('div', { class: 'cm-gtable-head' },
              el('span', { text: t('colKeyModels') }),
              el('span', { style: 'text-align:right;', text: t('colRpd') }),
              el('span', { style: 'text-align:right;', text: t('colRpm') }),
            ),
          );
          for (const m of usageModels.slice(0, 8)) {
            const uDay = Number(m.usedToday || 0);
            const lDay = Number(m.rpdLimit || 0);
            const uMin = Number(m.rpmUsed || 0);
            const lMin = Number(m.rpmLimit || m.rpm || 0);
            const dPct = lDay > 0 ? Math.min(100, Math.round((uDay / lDay) * 100)) : 0;
            const mPct = lMin > 0 ? Math.min(100, Math.round((uMin / lMin) * 100)) : 0;
            const dayCls = m.exhausted ? 'err' : (dPct >= 80 ? 'warn' : (uDay > 0 ? '' : 'muted'));
            const minCls = uMin > 0 ? 'rpm' : 'muted';
            tbl.append(
              el('div', { class: 'cm-gtable-row' },
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: 'cm-gtable-name', text: m.label || m.id }),
                  m.category ? el('span', { class: 'cm-gtable-role', text: String(m.category) }) : null,
                ),
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: `cm-gtable-num ${dayCls}`, text: lDay > 0 ? `${uDay}/${fmtCompactCount(lDay)}` : String(uDay) }),
                  el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${dPct}%;${m.exhausted ? 'background:var(--cm-danger);' : ''}` })),
                ),
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: `cm-gtable-num ${minCls}`, text: lMin > 0 ? `${uMin}/${lMin}` : String(uMin) }),
                  el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${mPct}%;background:#60a5fa;` })),
                ),
              ),
            );
          }
          keyCard.append(tbl);
        }

        keyCard.append(
          el('div', { class: 'cm-row nowrap' },
            kLbl, kVal,
            el('button', {
              type: 'button', class: 'cm-btn sm primary', text: t('addKey'),
              onclick: async () => {
                if (!kVal.value.trim()) return;
                const r = await adapter.manageKey({ action: 'add', label: kLbl.value.trim() || 'Primary', keyValue: kVal.value.trim(), targetIde: state.hostSource || undefined });
                showToast(r?.ok ? (r.autoActivated ? t('qsAutoActivatedToast') : t('saved')) : (r?.error || 'Error'), !r?.ok);
                if (r?.ok) { kLbl.value = ''; kVal.value = ''; await loadOverview(true); }
              },
            }),
          ),
          el('div', { class: 'cm-tip-callout', text: t('multiKeyTip') }),
        );
        panel.append(keyCard);

        // 4. Advanced settings (Decision 1 cap, key rotation, 2-phase extraction — 1-in-1 AGY Features!)
        const curDecCap = Number(cfgCh.decisionCap || 9500);
        const curRot = String(cfgCh.keyRotation || 'failover');
        const twoPhaseOn = cfgCh.twoPhase !== false;
        panel.append(
          el('details', { class: 'cm-adv-details' },
            el('summary', { class: 'cm-adv-summary', text: t('advSettingsSum') }),
            el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:8px;' },
              el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                el('div', { class: 'cm-panel-head' },
                  el('span', { style: 'font-weight:600;font-size:12px;', text: t('advDecCapLbl') }),
                  el('span', { class: 'cm-host-badge', text: `${fmtCompactCount(curDecCap)} / d` }),
                ),
                el('div', { class: 'cm-seg-group' },
                  ...[5000, 9500, 25000, 100000].map((cap) => el('button', {
                    type: 'button',
                    class: 'cm-seg-btn' + (curDecCap === cap ? ' active' : ''),
                    text: cap >= 1000 ? `${cap / 1000}k` : String(cap),
                    onclick: async () => { await saveModelCfg({ decisionCap: cap }); },
                  })),
                ),
                el('div', { class: 'cm-muted', text: t('advDecCapSub') }),
              ),
              el('div', { style: 'display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid var(--cm-border);' },
                el('span', { style: 'font-weight:600;font-size:12px;', text: t('advKeyRotLbl') }),
                el('div', { class: 'cm-seg-group' },
                  ...[['failover', t('advKeyRotFail')], ['round-robin', t('advKeyRotRR')]].map(([rk, rl]) => el('button', {
                    type: 'button',
                    class: 'cm-seg-btn' + (curRot === rk ? ' active' : ''),
                    text: rl,
                    onclick: async () => { await saveModelCfg({ keyRotation: rk }); },
                  })),
                ),
              ),
              el('div', { class: 'cm-switch-row' },
                el('div', { class: 'cm-grow' },
                  el('div', { style: 'font-weight:600;font-size:12px;', text: t('advTwoPhaseLbl') }),
                  el('div', { class: 'cm-muted', text: t('advTwoPhaseSub') }),
                ),
                makeSwitch(twoPhaseOn, async (v) => {
                  await saveModelCfg({ twoPhase: v });
                }),
              ),
            ),
          ),
        );
      }

      // ────────────────────────────────────────────────────────────────────────
      // TAB 4: МОДУЛИ (1-in-1 AntiGravity Features Modules + Connected IDEs!)
      // ────────────────────────────────────────────────────────────────────────
      if (state.settingsTab === 'modules') {
        const tot = ov.database?.totals || {};
        const primaryRouted = (() => {
          if (routing.enabled) {
            const first = routing.byTask?.chronicle || routing.byTask?.compact || (Array.isArray(routing.priority) ? routing.priority[0] : '') || (Array.isArray(routing.cliEnabled) && routing.cliEnabled[0] ? `cli:${routing.cliEnabled[0]}` : '');
            if (first && first.startsWith('cli:')) {
              const cid = first.slice(4);
              const cm = routing.cliModels?.[cid] || cliTools?.[cid]?.defaultModel || '';
              return cm ? `${cm} (${cid.toUpperCase()})` : `${cid.toUpperCase()} CLI`;
            }
            if (first === 'byok-gemini') return cfgCh.model || 'Gemini API';
            if (first) return first;
          }
          return curProv === 'byok-gemini' ? (cfgCh.model || 'Gemini API')
            : curProv === 'anthropic' ? 'Anthropic API'
              : curProv === 'openai-compat' ? 'OpenAI / Local'
                : curProv === 'off' ? '—' : curProv;
        })();
        const provLabel = primaryRouted;

        const modDefs = [
          {
            key: 'smartSearch',
            name: t('modSmartSearchName'),
            desc: t('modSmartSearchDesc'),
            requiresModel: false,
            beta: false,
            enabled: cfgMods.smartSearch !== false,
          },
          {
            key: 'projectMemoryEnabled',
            name: t('modProjMemName'),
            desc: t('modProjMemDesc'),
            requiresModel: true,
            beta: true,
            enabled: cfgMods.projectMemoryEnabled !== false && hasAi,
          },
          {
            key: 'smartCompactEnabled',
            name: t('modSmartCmpName'),
            desc: t('modSmartCmpDesc'),
            requiresModel: true,
            beta: true,
            enabled: cfgMods.smartCompactEnabled !== false && hasAi,
          },
          {
            key: 'quotaEnabled',
            name: t('modQuotaName'),
            desc: t('modQuotaDesc'),
            requiresModel: false,
            beta: false,
            enabled: cfgMods.quotaEnabled !== false && uiPrefs.quotaEnabled !== false,
          },
        ];

        const modsCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('modSecTitle') }),
            el('button', {
              type: 'button', class: 'cm-btn sm', text: t('modModelPill', { m: provLabel }),
              onclick: () => navigate('models'),
            }),
          ),
          el('div', { class: 'cm-muted', text: t('modStatsLine', { chats: tot.sessions || 0, cards: tot.topics || 0 }) }),
        );

        for (const m of modDefs) {
          const reqBadge = m.requiresModel && !hasAi
            ? el('button', {
                type: 'button', class: 'cm-mod-req need', text: t('modReqNeed'),
                onclick: () => navigate('models'),
              })
            : el('span', { class: 'cm-mod-req' + (m.requiresModel ? ' ok' : ''), text: m.requiresModel ? t('modReqReady') : t('modReqBuiltin') });
          modsCard.append(
            el('div', { class: 'cm-mod-item' },
              el('div', { class: 'cm-grow', style: 'display:flex;flex-direction:column;gap:4px;' },
                el('div', { class: 'cm-row' },
                  el('strong', { style: 'font-size:12.4px;', text: m.name }),
                  reqBadge,
                  m.beta ? el('span', { class: 'cm-beta-pill', text: t('prefBetaTag') }) : null,
                ),
                el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: m.desc }),
              ),
              makeSwitch(m.enabled, async (v) => {
                if (m.requiresModel && v && !hasAi) {
                  showToast(t('modNeedAiFirst'), true);
                  navigate('models');
                  return;
                }
                if (state.overview) {
                  state.overview.modules = { ...(state.overview.modules || {}), [m.key]: v };
                  if (state.overview.config) {
                    state.overview.config.modules = { ...(state.overview.config.modules || {}), [m.key]: v };
                  }
                }
                const targetPatch = ideNames[activeHostKey] ? { targetIde: activeHostKey } : {};
                await adapter.saveConfig({ ...targetPatch, modules: { [m.key]: v } });
                if (m.key === 'quotaEnabled') await adapter.saveUiPrefs({ ...targetPatch, quotaEnabled: v });
                showToast(t('saved'));
                await loadOverview(true);
              }, { 'data-module-key': m.key }),
            ),
          );
        }

        if (!state.kbStatus && !state.kbLoading && typeof adapter.getKbStatus === 'function') {
          state.kbLoading = true;
          Promise.resolve(adapter.getKbStatus())
            .then((r) => { state.kbStatus = r && r.ok ? r : { dirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .catch(() => { state.kbStatus = { dirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .finally(() => { state.kbLoading = false; render(); });
        }
        const refreshKb = async () => {
          if (typeof adapter.getKbStatus !== 'function') return;
          try {
            const r = await adapter.getKbStatus();
            if (r && r.ok) state.kbStatus = r;
          } catch {}
          render();
        };
        const kbSt = state.kbStatus || {};
        const kbDirs = Array.isArray(kbSt.dirs) ? kbSt.dirs : [];
        const kbDirInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbAddPh'),
          style: 'flex:1;min-width:0;',
        });
        const kbMirrorInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbMirrorPh'),
          value: String(kbSt.mirrorDir || cfg?.knowledge?.mirrorDir || '.crossmem-kb'),
          style: 'flex:1;min-width:0;',
        });
        const kbImportInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbImportPh'),
          style: 'flex:1;min-width:0;',
        });
        const kbCard = (typeof adapter.kbManageDir === 'function' || typeof adapter.kbMirror === 'function')
          ? el('div', { class: 'cm-card', 'data-kb-card': '1' },
              el('div', { class: 'cm-panel-head' },
                el('span', { class: 'cm-subhdr', text: t('kbTitle') }),
                el('span', { class: 'cm-host-badge', text: t('kbStats', { docs: Number(kbSt.indexedDocs || 0), chunks: Number(kbSt.indexedChunks || 0) }) }),
              ),
              el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: t('kbSub') }),
              el('div', { class: 'cm-row nowrap', style: 'margin-top:4px;' },
                kbDirInput,
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', disabled: state.kbBusy,
                  text: t('kbAddBtn'),
                  onclick: async () => {
                    const dir = kbDirInput.value.trim();
                    if (!dir) return;
                    state.kbBusy = true; render();
                    try {
                      const r = await adapter.kbManageDir({ action: 'add', dir });
                      if (!r?.ok) showToast(t('errPrefix') + (r?.error || t('error')), true);
                      else { kbDirInput.value = ''; showToast(t('saved')); }
                    } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                    finally { state.kbBusy = false; await refreshKb(); }
                  },
                }),
              ),
              kbDirs.length
                ? el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                    ...kbDirs.map((d) => el('div', { class: 'cm-prov-row' },
                      el('span', { style: 'font-size:11.2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: d.dir, text: d.dir }),
                      el('button', {
                        type: 'button', class: 'cm-btn sm', text: t('kbRemove'),
                        onclick: async () => {
                          state.kbBusy = true; render();
                          try {
                            await adapter.kbManageDir({ action: 'remove', dir: d.dir, projectKey: d.projectKey || '' });
                            showToast(t('saved'));
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); }
                        },
                      }),
                    )),
                  )
                : el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('kbEmpty') }),
              el('div', { style: 'padding-top:8px;border-top:1px solid var(--cm-border);display:flex;flex-direction:column;gap:6px;' },
                el('div', { class: 'cm-switch-row' },
                  el('div', { class: 'cm-grow' },
                    el('div', { style: 'font-weight:600;font-size:12px;', text: t('kbMirrorTitle') }),
                    el('div', { class: 'cm-muted', text: t('kbAutoMirror') }),
                  ),
                  makeSwitch(Boolean(kbSt.mirrorEnabled || cfg?.knowledge?.mirrorEnabled), async (v) => {
                    state.kbBusy = true; render();
                    try {
                      const r = await adapter.kbMirror({ targetDir: kbMirrorInput.value.trim() || '.crossmem-kb', autoMirror: v });
                      showToast(r?.ok ? t('kbMirrorDone', { n: Number(r.totalCards || 0) }) : (r?.error || 'Error'), !r?.ok);
                    } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                    finally { state.kbBusy = false; await refreshKb(); }
                  }, { 'data-pref': 'kbMirrorEnabled' }),
                ),
                el('div', { class: 'cm-row nowrap' },
                  kbMirrorInput,
                  el('button', {
                    type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                    text: t('kbMirrorNow'),
                    onclick: async () => {
                      state.kbBusy = true; render();
                      try {
                        const r = await adapter.kbMirror({ targetDir: kbMirrorInput.value.trim() || '.crossmem-kb' });
                        showToast(r?.ok ? t('kbMirrorDone', { n: Number(r.totalCards || 0) }) : (r?.error || 'Error'), !r?.ok);
                      } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                      finally { state.kbBusy = false; await refreshKb(); }
                    },
                  }),
                ),
              ),
              typeof adapter.importMemory === 'function'
                ? el('div', { style: 'padding-top:8px;border-top:1px solid var(--cm-border);display:flex;flex-direction:column;gap:6px;' },
                    el('div', { style: 'font-weight:600;font-size:12px;', text: t('kbImportTitle') }),
                    kbImportInput,
                    el('div', { class: 'cm-row' },
                      el('button', {
                        type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                        text: t('kbImportClaudeMem'),
                        onclick: async () => {
                          state.kbBusy = true; render();
                          try {
                            const r = await adapter.importMemory({ from: 'claude-mem', path: kbImportInput.value.trim() });
                            showToast(r?.ok ? t('kbImportDone', { n: Number(r.sessionsImported || 0), cards: Number(r.cardsSaved || 0) }) : (r?.error || 'Error'), !r?.ok);
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); await loadOverview(true); }
                        },
                      }),
                      el('button', {
                        type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                        text: t('kbImportMd'),
                        onclick: async () => {
                          const pth = kbImportInput.value.trim();
                          if (!pth) return;
                          state.kbBusy = true; render();
                          try {
                            const r = await adapter.importMemory({ from: 'markdown-dir', path: pth, asCards: true });
                            showToast(r?.ok ? t('kbImportDone', { n: Number(r.indexed?.updated || r.indexed?.scanned || 0), cards: Number(r.cardsSaved || 0) }) : (r?.error || 'Error'), !r?.ok);
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); await loadOverview(true); }
                        },
                      }),
                    ),
                  )
                : null,
            )
          : null;

        panel.append(
          renderProfileScopeBar(['modules']),
          ...(desktop && !features ? [el('div', { class: 'cm-card' },
            toggle('overlayEnabled', t('chatOverlayLbl'), uiPrefs.overlayEnabled !== false, t('chatOverlaySub')),
            note(t('prefRestoreToolbar')),
            el('code', { text: 'crossmem config --overlay on --ide ' + activeHostKey }))] : []),
          modsCard,
          ...(kbCard ? [kbCard] : []),
          el('details', { class: 'cm-adv-details' },
            el('summary', { class: 'cm-adv-summary', text: `${t('enginesTitle')} ▾` }),
            el('div', { class: 'cm-eng-grid', style: 'margin-top:8px;' },
              el('div', { class: 'cm-eng-item' }, el('strong', { text: t('engOfflineTitle') }), el('div', { class: 'cm-muted', text: t('engOfflineDesc') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engFreeTitle') }), el('div', { class: 'cm-muted', text: t('engFreeDesc') })),
              el('div', { class: 'cm-eng-item warn' }, el('strong', { text: t('engCliTitle') }), el('div', { class: 'cm-muted', text: t('engCliDesc') }), el('div', { style: 'color:var(--cm-amber);font-size:10.8px;', text: t('engCliWarn') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engComboTitle') }), el('div', { class: 'cm-muted', text: t('engComboDesc') })),
            ),
          ),
        );
      }

      if (state.settingsTab === 'connections') {
        const suggestion = renderNewIdeBanner();
        if (suggestion) panel.append(suggestion);
        const apps = ov.desktopApps || {};
        const appCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('appsTitle') }),
          ),
        );
        const hostAppKey = activeHostKey === 'agy' ? 'antigravity' : activeHostKey;
        const appNames = [['antigravity', 'AntiGravity'], ['codex', 'Codex Desktop / CLI'], ['opencode', 'OpenCode Desktop / CLI'], ['claude', 'Claude Code'],
          ...(apps.claude?.desktopDetected || apps.claude?.desktopSettingsAvailable ? [['claude', 'Claude Desktop']] : []),
          ['kiro', 'Kiro IDE / CLI']];
        appNames.sort(([a], [b]) => Number(b === hostAppKey) - Number(a === hostAppKey));
        let detectedIdeCount = 0;
        let connectedIdeCount = 0;
        const availableIdeLabels = [];
        for (const [aid, lbl] of appNames) {
          const info = (apps && !Array.isArray(apps) ? apps[aid] : (Array.isArray(apps) ? apps.find((x) => x.id === aid || x.id?.startsWith(aid)) : null)) || {};
          const isCode = lbl === 'Claude Code';
          const isDetected = aid === 'claude' ? Boolean(isCode ? info.codeDetected : info.desktopDetected)
            : Boolean(info.detected || info.desktopDetected || info.installed);
          const hasSettings = aid === 'claude' ? (isCode ? info.codeSettingsAvailable : info.desktopSettingsAvailable) : info.settingsAvailable;
          const isConfigured = isDetected && (aid === 'claude' ? Boolean(isCode ? info.codeMcpConfigured : info.desktopMcpConfigured)
            : Boolean(info.mcpConfigured || info.configured));
          if (isCode && !isDetected && info.desktopDetected && !hasSettings) continue;
          if (isDetected) {
            detectedIdeCount++;
            if (isConfigured) connectedIdeCount++;
            else availableIdeLabels.push(lbl);
          }
          if (aid === 'antigravity' && isDetected && mcpWarning) {
            appCard.append(mcpNotice());
            continue;
          }
          appCard.append(
            el('div', { class: 'cm-prov-row' + (isConfigured ? ' active' : '') },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm' + (isConfigured ? ' ok' : '') }),
                el('strong', { style: 'font-size:12px;', text: lbl }),
                integrationBadge(aid === 'claude' && !isCode ? 'claudeDesktop' : aid),
                el('span', { class: 'cm-muted', text: isConfigured ? t('connected')
                  : isDetected ? t('detected') : hasSettings ? t('ideSettingsOnly') : t('notFound') }),
              ),
              el('button', {
                type: 'button', class: 'cm-btn sm' + (isConfigured ? '' : ' primary'), text: isConfigured ? t('resync') : t('connect'),
                disabled: typeof adapter.setupIde !== 'function' || Boolean(info.mcpDisabled),
                onclick: async () => {
                  try {
                    const target = aid === 'claude' ? (isCode ? 'claude-code' : 'claude-desktop') : aid;
                    const r = aid === 'antigravity' ? await connectAgyMemory(info) : await adapter.setupIde(target);
                    if (!r?.ok) throw r;
                    showToast(t('saved'));
                    await loadOverview(true);
                  } catch (err) { reportError(err); }
                },
              }),
            ),
          );
        }
        if (detectedIdeCount > 0) {
          panel.append(renderCompletenessStrip({
            id: 'connections',
            n: connectedIdeCount,
            total: detectedIdeCount,
            badge: t('compIdeBadge', { n: connectedIdeCount, total: detectedIdeCount }),
            text: availableIdeLabels.length > 0
              ? t('compIdeHintAvailable', { ides: availableIdeLabels.join(', ') })
              : t('compIdeFull'),
            stateKind: availableIdeLabels.length > 0 ? 'partial' : 'full',
          }));
        }

        const agyInfo = (apps && !Array.isArray(apps) ? apps.antigravity : (Array.isArray(apps) ? apps.find((x) => x.id === 'antigravity') : null)) || {};
        let agyUpgradeCard = null;
        if (agyInfo.detected && !agyInfo.featuresInstalled) {
          const isWin = String(ov.platform || (typeof navigator !== 'undefined' ? `${navigator.platform || ''} ${navigator.userAgent || ''}` : '')).toLowerCase().includes('win');
          const agyInstallCmd = isWin
            ? 'irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex'
            : 'curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash';
          agyUpgradeCard = el('div', { class: 'cm-card', style: 'border-color:rgba(16,185,129,0.34);background:rgba(16,185,129,0.06);' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { style: 'font-size:12.4px;', text: `🚀 ${t('agyUpgradeTitle')}` }),
              el('span', { class: 'cm-mod-req ok', text: t('agyUpgradeBadge') }),
            ),
            el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: t('agyUpgradeDesc') }),
            el('code', {
              style: 'display:block;font-size:10.8px;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,0.32);border:1px solid var(--cm-border);overflow-x:auto;white-space:nowrap;user-select:all;',
              text: agyInstallCmd,
            }),
            el('div', { class: 'cm-row' },
              el('button', {
                type: 'button', class: 'cm-btn sm primary',
                onclick: () => copyText(agyInstallCmd, t('agyUpgradeCopied')),
              }, el('span', { text: `📋 ${t('agyUpgradeCopy')}` })),
              el('button', {
                type: 'button', class: 'cm-btn sm',
                onclick: () => openExternal('https://github.com/WiseYaroslav28/antigravity-features-v2'),
              }, el('span', { text: 'GitHub ↗' })),
            ),
          );
        }
        panel.append(appCard);
        if (agyUpgradeCard) panel.append(agyUpgradeCard);
      }

      if (current === 'updates') {
        const checked = state.updateCheck?.channel === channel ? state.updateCheck : upd;
        const checkedAt = fmtTimeHHMM(checked.checkedAt);
        const updateAction = async apply => {
          if (state.updateBusy || state.settingsSaving) return;
          state.updateBusy = apply ? 'apply' : 'check';
          render();
          try {
            const result = await (apply ? adapter.applyUpdate(channel) : adapter.checkUpdate(channel));
            if (!result?.ok || result.error) throw result;
            if (apply) {
              state.updateCheck = null;
              await loadOverview(true);
              showToast(result.message || t('saved'));
            } else {
              const fresh = { ...result, channel, checkedAt: result.checkedAt || Date.now() };
              state.updateCheck = fresh;
              if (state.overview) state.overview.updateState = { ...upd, ...fresh };
            }
          } catch (err) {
            const error = err?.message || err?.error || t('prefUpdateError');
            state.updateCheck = { channel, error };
            reportError({ error });
          } finally { state.updateBusy = false; render(); }
        };
        const choice = (key, title, hint) => el('button', {
          type: 'button', class: 'cm-settings-choice', 'data-pref': 'updateChannel', 'data-channel': key,
          'aria-pressed': String(channel === key), disabled: prefBusy,
          onclick: () => { if (key !== channel) void saveUi({ updateChannel: key }); },
        }, el('span', { class: 'cm-settings-copy' }, el('span', { text: title }), note(hint)),
        el('span', { 'aria-hidden': 'true', text: channel === key ? '✓' : '○' }));
        const statusText = checked.error ? String(checked.error)
          : checked.updateAvailable ? t('updateAvail', { v: checked.latestVersion })
          : checkedAt && !checked.pendingCheck ? t('upToDate') + ' · ' + checkedAt : '';
        appendSection(
          note(features ? t('prefFeaturesScope')
            : t('prefSharedScope')),
          el('strong', { text: t('prefChannel') }),
          choice('stable', t('prefStable'), t('prefStableHint')),
          choice('beta', t('prefBeta'),
            t('prefBetaHint') + (autoUpdate
              ? ' ' + t('prefBetaAuto') : '')),
          channel === 'beta' ? note(t('prefNoDowngrade')) : null,
          el('div', { class: 'cm-card' },
            toggle('autoUpdate', t('prefAutoInstall'), autoUpdate,
              channel === 'beta' ? t('prefAutoBeta')
                : t('prefAutoStable'))),
          typeof adapter.checkUpdate === 'function' ? el('button', {
            type: 'button', class: 'cm-btn', 'data-action': 'check-update', disabled: Boolean(state.updateBusy || state.settingsSaving),
            onclick: () => updateAction(false),
          }, svgIcon('refresh'), el('span', { text: state.updateBusy === 'check' ? t('prefChecking') : t('checkUpdates') })) : null,
          statusText ? el('div', { class: 'cm-settings-note', role: checked.error ? 'alert' : 'status', text: statusText }) : null,
          checked.updateAvailable && !checked.error && typeof adapter.applyUpdate === 'function' ? el('button', {
            type: 'button', class: 'cm-btn primary', 'data-action': 'apply-update', disabled: Boolean(state.updateBusy || state.settingsSaving),
            onclick: () => updateAction(true),
          }, svgIcon('download'), el('span', { text: state.updateBusy === 'apply' ? t('updating') : t('updateNow', { v: checked.latestVersion }) })) : null,
          el('button', { type: 'button', class: 'cm-link-btn', text: t('allReleases'), onclick: openReleases }));
      }
      if (current === 'maintenance') {
        const session = state.sessionUid;
        const canCheckReceipt = session && !state.switchingChat && typeof adapter.getChronicle === 'function';
        if (canCheckReceipt && state.diagReceiptSession !== session && !state.chronicleLoading) {
          state.diagReceiptSession = session;
          queueMicrotask(() => {
            if (!disposed && state.view === 'settings' && state.settingsTab === 'maintenance'
                && session === state.sessionUid && !state.chronicleLoading) void loadChronicle(true);
          });
        }
        const tot = ov.database?.totals || {};
        if (!state.diagData && !state.diagLoading && !state.settingsDiagRequested && typeof adapter.getDiagnostics === 'function') {
          state.settingsDiagRequested = true;
          void loadDiagnostics(true);
        }
        const diag = state.diagData;
        const diagOverall = diag?.overall || 'unknown';
        const diagBadgeTxt = state.diagLoading
          ? t('diagRunning')
          : !diag ? t('diagRunBtn') : (diagOverall === 'error' ? t('diagErr') : (diagOverall === 'warn' ? t('diagWarn') : t('diagOk')));
        const diagChecks = Array.isArray(diag?.checks) ? diag.checks : [];
        const problem = diagChecks.find(c => c.status === 'error') || diagChecks.find(c => c.status === 'warn');
        const missingMcp = !agy.mcpConfigured && diagChecks.some(c => c.id === 'ide_integration' && c.repairAction === 'connect_agy_mcp');
        const diagCard = el('div', { class: 'cm-card', 'data-panel': 'self-diagnostics' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { style: `color:${diagOverall === 'error' ? 'var(--cm-danger)' : (diagOverall === 'warn' ? 'var(--cm-amber)' : 'var(--cm-emerald)')};display:inline-flex;` }, svgIcon(diagOverall === 'error' ? 'alertTriangle' : 'activity')),
              el('strong', { style: 'font-size:12.6px;', text: t('diagTitle') }),
            ),
            el('button', {
              type: 'button',
              class: `cm-diag-badge ${diagOverall}`,
              'data-action': 'diag-toggle',
              onclick: () => {
                state.diagExpanded = !state.diagExpanded;
                if (!state.diagData && !state.diagLoading) void loadDiagnostics(false);
                else render();
              },
            }, el('span', { text: diagBadgeTxt }), el('span', { text: state.diagExpanded ? '▴' : '▾' })),
          ),
          el('div', { class: 'cm-muted', text: problem && !state.diagExpanded
            ? formatDiagSummary(problem, t('diagSub'))
            : t('diagSub') }),
          missingMcp || (activeHostKey === 'agy' && (mcpWarning || mcpMissing)) ? mcpNotice() : null,
          ...(state.diagExpanded && diagChecks.length
            ? [el('div', { class: 'cm-diag-list' }, ...diagChecks.map((c) => {
                const lblKey = `diagCheck_${c.id}`;
                const chkTitle = t(lblKey) !== lblKey ? t(lblKey) : c.id;
                const summary = formatDiagSummary(c, '');
                const template = c.detailKey && t(c.detailKey);
                const detail = typeof template === 'string' && template !== c.detailKey
                    && [...template.matchAll(/\{(\w+)\}/g)].every(([, key]) => c.metrics?.codexOverview?.[key] != null)
                  ? t(c.detailKey, c.metrics?.codexOverview) : c.detail;
                const actKind = c.status !== 'ok' ? (c.actionKind || (c.fixable ? 'repair' : '')) : '';
                let inlineAction = null;
                if (actKind === 'open_models') {
                  const openModelsBtn = el('button', {
                    type: 'button', class: 'cm-btn sm', 'data-action': `diag-item-models-${c.id}`,
                    text: t('diagBannerOpenModels'),
                    onclick: () => navigate('models'),
                  });
                  inlineAction = (c.id === 'ai_providers' && c.geminiBroken)
                    ? el('div', { class: 'cm-row', style: 'margin-top:5px;gap:6px;flex-wrap:wrap;' },
                        openModelsBtn,
                        el('button', {
                          type: 'button', class: 'cm-btn sm', 'data-action': 'diag-item-disable-gemini',
                          disabled: state.settingsSaving || state.diagLoading,
                          text: t('diagDisableBrokenGeminiBtn'),
                          onclick: () => { void disableBrokenGeminiKeys(); },
                        }),
                      )
                    : el('div', { style: 'margin-top:5px;' }, openModelsBtn);
                } else if (actKind === 'open_connections') {
                  inlineAction = el('button', {
                    type: 'button', class: 'cm-btn sm', 'data-action': `diag-item-connections-${c.id}`,
                    style: 'margin-top:5px;', text: t('diagBannerOpenConnections'),
                    onclick: () => navigate('connections'),
                  });
                } else if (actKind === 'repair' && c.fixable && typeof adapter.repairDiagnostics === 'function') {
                  inlineAction = el('button', {
                    type: 'button', class: 'cm-btn sm primary', 'data-action': `diag-item-fix-${c.id}`,
                    style: 'margin-top:5px;', disabled: state.diagRepairing || state.diagLoading,
                    text: state.diagRepairing ? t('diagRepairing') : t('diagBannerFixNow'),
                    onclick: () => { state.diagDismissedSig = ''; void runDiagnosticsRepair(); },
                  });
                }
                return el('div', { class: 'cm-diag-item', 'data-diag-check': c.id, 'data-diag-status': c.status },
                  el('span', { class: `cm-diag-dot ${c.status || 'ok'}` }),
                  el('div', { class: 'cm-grow', style: 'min-width:0;' },
                    el('div', { style: 'font-weight:600;font-size:11.6px;', text: chkTitle }),
                    el('div', { class: 'cm-muted', style: 'font-size:11px;word-break:break-word;',
                      text: summary || '' }),
                    detail && c.status !== 'ok'
                      ? el('div', { class: 'cm-muted', style: 'font-size:10.4px;opacity:0.8;word-break:break-word;', text: detail })
                      : null,
                    inlineAction,
                  ),
                );
              }))]
            : []),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn sm', 'data-action': 'diag-run',
              disabled: state.diagLoading || typeof adapter.getDiagnostics !== 'function',
              onclick: () => {
                state.diagExpanded = true;
                void loadDiagnostics(false);
                void refreshTurnJobs();
                if (canCheckReceipt && !state.chronicleLoading) void loadChronicle(true);
              },
            }, svgIcon('refresh'), el('span', { text: state.diagLoading ? t('diagRunning') : t('diagRunBtn') })),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (diagOverall === 'error' ? ' primary' : ''), 'data-action': 'diag-repair',
              disabled: state.diagRepairing || state.diagLoading || typeof adapter.repairDiagnostics !== 'function',
              onclick: () => { state.diagExpanded = true; state.settingsRepairConfirm = true; render(); },
            }, svgIcon('wrench'), el('span', { text: state.diagRepairing ? t('diagRepairing') : t('diagRepairBtn') })),
          ),
        );
        const receipt = lastProcessingForChat();
        const readiness = diagChecks.find(c => c.id === 'ide_integration')?.readiness || {};
        const statuses = { sent: 'ideSent', installed: 'ideInstalled', manual: 'prefOnDemand', waiting: 'prefAwaitMessage',
          missing: 'ideHooksMissing', failed: 'ideHookError', permission: 'prefAwaitPermission', off: 'modePause', model: 'jobModel' };
        const healthRows = Object.entries(readiness).map(([ide, item]) => {
          const title = ide === 'claudeDesktop' ? 'Claude Desktop' : ide === 'claude' ? 'Claude Code' : ideNames[ide];
          const review = item.read === 'missing' || item.write === 'missing' || item.error || item.read === 'permission' || !item.mcp;
          return el('div', { class:'cm-job-row', 'data-health-ide':ide },
            el('div', { class:'cm-settings-copy' },
              el('strong', { text: title + ' · MCP ' + (item.mcp ? '✓' : '—') }, integrationBadge(ide)),
              el('span', { text:t('ideRead') + ' · ' + t(statuses[item.read]) }),
              el('span', { text:t('ideWrite') + ' · ' + t(statuses[item.write]) }),
              item.history != null ? el('span', { class: 'cm-muted', text: t('jobHistory') + ' · ' +
                t(item.history ? 'detected' : 'notFound') + (item.model ? ' · ' + item.model : '') }) : null,
              item.error ? el('span', { class:'cm-muted', text: item.error }) : null,
              item.ts && item.read === 'sent' ? el('span', { class:'cm-muted', text:new Date(item.ts).toLocaleString(state.lang) }) : null),
            review && (!isBetaIntegration(ide) || (ide === 'claudeDesktop' ? 'claude' : ide) === activeHostKey) ? el('button', { type:'button', class:'cm-btn sm', text:t('prefWizard'),
              onclick: () => {
                state.wizardOrigin = current;
                if (ide === 'claudeDesktop') return navigate('connections');
                resumeWizard(ide);
                render();
              } }) : null);
        });
        const hook = ov.lastHookInjection;
        const selection = hook?.sessionUid && hook.sessionUid === session && hook.selectionMethod;
        if (session && session === ov.activeSession?.sessionUid) healthRows.unshift(note(
          [ov.activeSession.projectLabel || ov.activeSession.projectKey, ov.activeSession.title].filter(Boolean).join(' · ')));
        if (selection) healthRows.push(note([
          t(selection.startsWith('semantic') ? 'ideSemantic' : 'ideLocal'),
          hook.localEvaluatedCount > 0 && t('pmTopicCount') + ' ' + hook.localEvaluatedCount,
          hook.fallbackReason && hook.fallbackReason !== 'semantic_disabled' && hook.fallbackReason,
        ].filter(Boolean).join(' · ')));
        appendSection(canCheckReceipt && (receipt ? renderProcessingStatus(receipt, () => {
          state.processingFromDiagnostics = true;
          state.openCardId = '';
          controller.setView('chronicle', { chrDrawer: 'changes' });
        }) : state.chronicle && !state.chronicleLoading && !adapter.getTurnJobs ? note(t('pmNoRun')) : null), diagCard,
          healthRows.length ? el('div', { class:'cm-card', 'data-panel':'ide-health' }, ...healthRows) : null,
          renderTurnJobs(navigate),
          state.settingsRepairConfirm ? el('div', { class: 'cm-card' },
            note(t('prefRestart')),
            el('div', { class: 'cm-row' },
              el('button', { type: 'button', class: 'cm-btn', text: t('cancel'), onclick: () => { state.settingsRepairConfirm = false; render(); } }),
              el('button', { type: 'button', class: 'cm-btn primary', text: t('diagRepairBtn'), 'data-action': 'diag-repair-confirm',
                onclick: () => { state.settingsRepairConfirm = false; void runDiagnosticsRepair(); } }))) : null,
          note((tot.sessions || 0) + ' ' + t('sessions') + ' · ' + (tot.topics || 0) + ' ' + t('topics')),
          group(link('connections', 'layers'), link('search', 'search'), link('models', 'sparkle'), updateLink(), wizardRow(), feedbackRow()),
          el('button', { type: 'button', class: 'cm-btn', 'data-action': 'reload-ui',
            onclick: async () => { await loadOverview(false); await loadChronicle(false); } },
            svgIcon('refresh'), el('span', { text: t('reloadUi') })));
      }

      if (current === 'about') {
        const latest = state.updateCheck?.channel === channel ? state.updateCheck : upd;
        const notes = (!latest.channel || latest.channel === channel) && typeof latest.changelog === 'string'
          ? latest.changelog.trim() : '';
        const title = t('whatsNewTitle').replace('CrossMem', product);
        panel.append(group(updateLink(), wizardRow(), feedbackRow()),
          notes ? el('details', { class: 'cm-card cm-settings-notes', 'data-action': 'release-notes' },
            el('summary', { text: title + (latest.latestVersion ? ' · v' + latest.latestVersion : '') }),
            el('div', { text: notes }),
            el('button', { type: 'button', class: 'cm-link-btn', text: t('allReleases'), onclick: openReleases }))
            : item('releases', 'sparkle', title, openReleases, t('allReleases'), '', 'release-notes'),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-guide',
            onclick: () => openExternal(guideUrlForLang(state.lang)),
          },
            el('span', { class: 'cm-row' }, svgIcon('book'), el('span', { text: t('guideBtn') })),
            el('span', { class: 'cm-muted', text: '↗' }),
          ),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-tour',
            onclick: () => { state.showTour = true; state.tourStep = 0; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('compass'), el('span', { text: t('tourBtn') })),
            el('span', { class: 'cm-kbd-pill', text: t('tourStepsBadge') }),
          ),
        );
      }
      if (current === 'feedback') {
        if (!state.submittedReportsRequested && !state.submittedReportsLoading && typeof adapter.getSubmittedBugReports === 'function') {
          state.submittedReportsRequested = true;
          void loadSubmittedReports(false, true);
        }
        const workerReady = Boolean(state.diagData?.reportChannels?.workerReady);
        const reportsList = Array.isArray(state.submittedReports) ? state.submittedReports : [];
        const fmtRepDate = (iso) => {
          if (!iso) return '';
          try {
            return new Date(iso).toLocaleString(state.lang || undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          } catch { return ''; }
        };
        const renderSubmittedReportsBox = () => {
          if (!reportsList.length && !state.submittedReportsLoading) return null;
          return el('div', { class: 'cm-card', 'data-panel': 'submitted-reports' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { text: t('repSectionTitle') + (reportsList.length ? ' · ' + reportsList.length : '') }),
              el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'reports-refresh',
                disabled: state.submittedReportsLoading || typeof adapter.getSubmittedBugReports !== 'function',
                text: state.submittedReportsLoading ? t('repChecking') : t('repCheckBtn'),
                onclick: () => void loadSubmittedReports(true, true),
              }),
            ),
            ...reportsList.map((rep) => {
              const replies = Array.isArray(rep.replies) ? rep.replies : [];
              const draft = String(state.reportReplyDrafts[rep.reportId] || '');
              const sending = Boolean(state.reportReplyBusy[rep.reportId]);
              const isClosed = rep.state === 'closed';
              return el('div', { class: 'cm-rep-card' + (rep.unread ? ' is-unread' : ''), 'data-report-id': rep.reportId },
                el('div', { class: 'cm-panel-head' },
                  el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap;' },
                    el('strong', { style: 'font-size:12.2px;', text: `#${rep.issueNumber}` }),
                    el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:10.8px;', text: rep.reportId }),
                    el('span', { class: 'cm-mod-req ' + (isClosed ? 'ok' : ''), text: isClosed ? t('repStateClosed') : t('repStateOpen') }),
                    rep.createdAt ? el('span', { class: 'cm-muted', style: 'font-size:10.6px;', text: fmtRepDate(rep.createdAt) }) : null,
                  ),
                  rep.issueUrl
                    ? el('button', {
                        type: 'button', class: 'cm-link-btn muted', style: 'font-size:11px;',
                        text: t('repOpenGh'),
                        onclick: () => openExternal(rep.issueUrl),
                      })
                    : null,
                ),
                rep.userNote
                  ? el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: rep.userNote })
                  : null,
                replies.length
                  ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;' },
                      ...replies.map((msg) => el('div', { class: 'cm-rep-msg' + (msg.role === 'maintainer' ? ' is-dev' : '') },
                        el('div', { class: 'cm-row', style: 'justify-content:space-between;gap:6px;' },
                          el('strong', {
                            style: `font-size:11px;color:${msg.role === 'maintainer' ? 'var(--cm-emerald)' : 'var(--cm-muted)'};`,
                            text: msg.role === 'maintainer' ? t('repDevBadge') : t('repYouBadge'),
                          }),
                          msg.createdAt ? el('span', { class: 'cm-muted', style: 'font-size:10.4px;', text: fmtRepDate(msg.createdAt) }) : null,
                        ),
                        el('div', { text: msg.body }),
                      )),
                    )
                  : el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('repNoReplies') }),
                isClosed
                  ? el('div', { class: 'cm-row', style: 'gap:6px;' },
                      el('button', {
                        type: 'button', class: 'cm-btn sm', 'data-action': 'report-check-update',
                        text: t('repCheckUpdateBtn'),
                        onclick: () => navigate('updates'),
                      }),
                    )
                  : null,
                rep.canReply && typeof adapter.replyBugReport === 'function'
                  ? el('div', { class: 'cm-row', style: 'gap:6px;' },
                      el('input', {
                        type: 'text',
                        class: 'cm-input',
                        style: 'flex:1;min-width:0;',
                        placeholder: t('repReplyPh'),
                        value: draft,
                        disabled: sending,
                        oninput: (e) => { state.reportReplyDrafts[rep.reportId] = e.target.value; },
                      }),
                      el('button', {
                        type: 'button',
                        class: 'cm-btn sm primary',
                        'data-action': 'report-reply-send',
                        disabled: sending,
                        text: sending ? t('diagSending') : t('repReplySend'),
                        onclick: async () => {
                          const textVal = String(state.reportReplyDrafts[rep.reportId] || '').trim();
                          if (!textVal) return;
                          state.reportReplyBusy[rep.reportId] = true;
                          render();
                          try {
                            const res = await adapter.replyBugReport({ reportId: rep.reportId, message: textVal });
                            if (res?.ok) {
                              state.reportReplyDrafts[rep.reportId] = '';
                              showToast(t('repReplySent', { n: rep.issueNumber }));
                              if (res.report && Array.isArray(state.submittedReports)) {
                                state.submittedReports = state.submittedReports.map((x) => (x.reportId === rep.reportId ? res.report : x));
                              }
                            } else {
                              showToast(t('errPrefix') + (res?.error || 'Error'), true);
                            }
                          } catch (err) {
                            showToast(t('errPrefix') + (err?.message || err), true);
                          } finally {
                            state.reportReplyBusy[rep.reportId] = false;
                            render();
                          }
                        },
                      }),
                    )
                  : null,
              );
            }),
          );
        };
        panel.append(
          item('idea', 'sparkle', t('prefIdea'),
            () => openExternal(LINKS.githubRepo + '/issues/new')),
            el('button', {
              type: 'button', class: 'cm-btn sm', 'data-action': 'diag-report-toggle',
              onclick: async () => {
                state.diagReportOpen = !state.diagReportOpen;
                if (!state.diagReportOpen) state.diagPrivacyWarn = false;
                state.diagSendResult = null;
                if (state.diagReportOpen) {
                  if (!state.diagData) await loadDiagnostics(false);
                  await prepareBugReportBundle();
                }
                render();
              },
            }, svgIcon('send'), el('span', { text: t('prefBug') })),
          ...(state.diagReportOpen
            ? [el('div', { class: 'cm-drawer-box', 'data-panel': 'diag-report-box' },
                el('div', { class: 'cm-muted', style: 'font-size:11px;color:var(--cm-emerald);', text: `🔒 ${t('diagReportPrivacy')}` }),
                state.diagPrivacyWarn
                  ? el('div', { class: 'cm-diag-privacy-warn', 'data-panel': 'diag-privacy-warn', text: `⚠ ${t('scReportPrivacyWarn')}` })
                  : null,
                el('textarea', {
                  class: 'cm-textarea',
                  rows: state.diagPrivacyWarn ? '6' : '3',
                  'data-field': 'diag-note',
                  placeholder: t('diagNotePh'),
                  value: state.diagNote,
                  oninput: (e) => { state.diagNote = e.target.value; scheduleBugReportPreview(); },
                }),
                state.diagReportBundle?.markdown
                  ? el('div', { class: 'cm-diag-preview', text: state.diagReportBundle.markdown })
                  : null,
                el('div', { class: 'cm-row' },
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm primary',
                    'data-action': 'diag-send-direct',
                    disabled: state.diagSending,
                    title: workerReady ? '' : t('diagWorkerNotReady'),
                    onclick: async () => {
                      if (typeof adapter.submitBugReport !== 'function') {
                        showToast(t('diagWorkerNotReady'), true);
                        return;
                      }
                      state.diagSending = true;
                      state.diagSendResult = null;
                      render();
                      try {
                        const r = await adapter.submitBugReport({
                          diagnostics: state.diagData || undefined,
                          hostSource: state.hostSource || opts.hostSource || 'webui',
                          userNote: state.diagNote || '',
                        });
                        state.diagSendResult = r;
                        if (r?.ok) {
                          showToast(t('diagSentOk', { id: r.reportId || 'ok' }));
                          void loadSubmittedReports(false, false);
                        } else if (r?.notConfigured) {
                          showToast(t('diagWorkerNotReady'), true);
                        } else {
                          showToast(t('errPrefix') + (r?.error || 'Error'), true);
                        }
                      } catch (err) {
                        showToast(t('errPrefix') + (err?.message || err), true);
                      } finally {
                        state.diagSending = false;
                        render();
                      }
                    },
                  }, svgIcon('send'), el('span', { text: state.diagSending ? t('diagSending') : t('diagSendDirect') })),
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm',
                    'data-action': 'diag-open-github',
                    onclick: async () => {
                      const b = await prepareBugReportBundle();
                      if (b?.markdown) copyText(b.markdown, t('diagReportCopied'));
                      if (b?.githubIssueUrl) openExternal(b.githubIssueUrl);
                    },
                  }, el('span', { text: t('diagOpenGithub') })),
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm',
                    'data-action': 'diag-copy-report',
                    onclick: async () => {
                      const b = await prepareBugReportBundle();
                      if (b?.markdown) copyText(b.markdown, t('diagReportCopied'));
                    },
                  }, el('span', { text: t('diagCopyReport') })),
                ),
                state.diagSendResult?.ok
                  ? el('div', { style: 'font-size:11.2px;color:var(--cm-emerald);', text: `✓ ${t('diagSentOk', { id: state.diagSendResult.reportId || '' })}${state.diagSendResult.issueUrl ? ' · ' + state.diagSendResult.issueUrl : ''}` })
                  : (state.diagSendResult?.notConfigured
                    ? el('div', { class: 'cm-muted', style: 'font-size:11px;color:var(--cm-amber);', text: t('diagWorkerNotReady') })
                    : null),
              )]
            : []),
          ...[renderSubmittedReportsBox()].filter(Boolean),
        );
      }
      if (current === 'about') {
        panel.append(
          el('div', { class: 'cm-uninstall-foot' },
            el('button', {
              type: 'button', class: 'cm-uninstall-link', 'data-action': 'info-uninstall-toggle',
              onclick: () => { state.showUninstallConfirm = !state.showUninstallConfirm; render(); },
            }, svgIcon('trash'), el('span', { text: t('uninstallBtn') })),
            state.showUninstallConfirm
              ? (() => {
                  const hostMeta = getCurrentHostUninstallMeta();
                  const curScope = hostMeta && state.uninstallScope === 'ide' ? 'ide' : 'all';
                  const warnMsg = curScope === 'ide' && hostMeta
                    ? t('uninstallWarnIde', { ide: hostMeta.label })
                    : t('uninstallWarn');
                  const cmdText = getUninstallCommand(curScope);
                  return el('div', { class: 'cm-uninstall-box', 'data-panel': 'uninstall-confirm' },
                    hostMeta
                      ? el('div', { class: 'cm-seg-group' },
                          el('button', {
                            type: 'button',
                            class: 'cm-seg-btn' + (curScope === 'ide' ? ' active' : ''),
                            'data-uninstall-scope': 'ide',
                            text: t('uninstallScopeIde', { ide: hostMeta.label }),
                            onclick: () => { state.uninstallScope = 'ide'; render(); },
                          }),
                          el('button', {
                            type: 'button',
                            class: 'cm-seg-btn' + (curScope === 'all' ? ' active' : ''),
                            'data-uninstall-scope': 'all',
                            text: t('uninstallScopeAll'),
                            onclick: () => { state.uninstallScope = 'all'; render(); },
                          }),
                        )
                      : null,
                    el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: warnMsg }),
                    el('div', { class: 'cm-uninstall-cmd', text: cmdText }),
                    el('div', { class: 'cm-row' },
                      el('button', {
                        type: 'button', class: 'cm-btn sm', 'data-action': 'copy-uninstall-cmd',
                        onclick: () => copyText(cmdText, t('uninstallCopied')),
                      }, el('span', { text: t('uninstallCopyCmd') })),
                      el('button', {
                        type: 'button', class: 'cm-btn sm',
                        onclick: () => { state.showUninstallConfirm = false; render(); },
                      }, el('span', { text: t('cancel') })),
                    ),
                  );
                })()
              : null,
          ),
        );
      }

      return panel;
    }
