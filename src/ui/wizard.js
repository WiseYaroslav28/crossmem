    function renderWizardView() {
      const ov = state.overview || {};
      const cfg = ov.config || {};
      const apps = ov.desktopApps || {};
      const getAppInfo = (aid) => (
        apps && !Array.isArray(apps)
          ? apps[aid]
          : (Array.isArray(apps) ? apps.find((x) => x.id === aid || String(x.id || '').startsWith(aid)) : null)
      ) || {};

      const ideCatalog = [
        { key: 'agy', appKey: 'antigravity', label: 'AntiGravity' },
        { key: 'codex', appKey: 'codex', label: 'Codex' },
        { key: 'opencode', appKey: 'opencode', label: 'OpenCode' },
        { key: 'claude', appKey: 'claude', label: 'Claude Code' },
        { key: 'kiro', appKey: 'kiro', label: 'Kiro' },
      ].map((item) => {
        const info = getAppInfo(item.appKey);
        const desktop = item.key === 'claude' && (ov.claudeVariant === 'desktop' || (info.desktopDetected &&
          !info.codeDetected && !ov.cliTools?.claude?.installed));
        if (item.key === 'claude') {
          item.appKey = desktop ? 'claude-desktop' : 'claude-code';
          if (desktop) item.label = 'Claude Desktop';
        }
        const connected = item.key === 'claude' ? Boolean(desktop ? info.desktopMcpConfigured : info.codeMcpConfigured)
          : Boolean(info.mcpConfigured || info.configured);
        const detected = Boolean(info.detected || info.desktopDetected || info.installed);
        return { ...item, connected, detected };
      });
      const activeIdesForLabel = ideCatalog;
      const preferred = state.wizardTargetIde || ov.hostSource || state.hostSource;
      const targetIde = state.wizardAdvanced && preferred === 'all' ? 'all'
        : ideCatalog.find(ide => ide.key === preferred)?.key || '';
      const targetIdeObj = ideCatalog.find((x) => x.key === targetIde) || null;
      const targetScopeSummary = targetIde === 'all'
        ? t('wizScopeSummaryAll', { ides: activeIdesForLabel.map((x) => x.label).join(' · ') })
        : t('wizScopeOnly', { ide: targetIdeObj ? targetIdeObj.label : targetIde.toUpperCase() });

      const profOverride = (targetIde !== 'all' && cfg.profiles && cfg.profiles[targetIde]) ? cfg.profiles[targetIde] : null;
      const uiPrefs = { ...(cfg.ui || {}), ...(ov.uiPrefs || {}), ...(profOverride?.ui || {}) };
      const effChronicle = {
        ...(cfg.chronicle || {}),
        ...(profOverride?.chronicle || {}),
        routing: { ...(cfg.chronicle?.routing || {}), ...(profOverride?.chronicle?.routing || {}) },
      };
      const effSearch = { ...(cfg.search || {}), ...(profOverride?.search || {}) };

      const agyInstalled = Boolean(getAppInfo('antigravity')?.featuresInstalled || state.hostSource === 'agy');
      const totalSteps = 6;
      const step = Math.max(1, Math.min(totalSteps, Number(state.wizardStep || 1)));
      const savedKeys = Array.isArray(ov.keys) ? ov.keys : [];
      const keyCount = savedKeys.length;
      const cliToolsMap = (ov.cliTools && typeof ov.cliTools === 'object') ? ov.cliTools : (ov.provider?.cliTools || {});
      const cliDefs = [
        { id: 'agy', label: 'AntiGravity CLI (agy)' },
        { id: 'codex', label: 'Codex CLI' },
        { id: 'claude', label: 'Claude CLI' },
        { id: 'gemini', label: 'Gemini CLI' },
      ];
      const installedClis = cliDefs.filter((c) => cliToolsMap[c.id]?.installed);
      const enabledClis = Array.isArray(effChronicle.routing?.cliEnabled)
        ? effChronicle.routing.cliEnabled.filter((id) => cliToolsMap[id]?.installed)
        : [];
      const overlayOn = uiPrefs.overlayEnabled !== false;
      const vecOn = Boolean(effSearch.vectorEnabled);
      const vecModel = effSearch.vectorModel === 'bge-m3' ? 'bge-m3' : 'gemma-2';
      const vecSt = ov.vectorStatus || { phase: 'idle', indexedDocs: 0 };
      if (vecSt.busy) ensureVectorPolling();

      const pushNodes = (parent, ...nodes) => {
        for (const n of nodes) {
          if (n !== null && n !== undefined && n !== false) parent.append(n);
        }
      };

      const makeWizOption = ({ active, title, sub, badge, badgeCls = 'ok', onclick }) => el('button', {
        type: 'button',
        class: 'cm-wiz-opt' + (active ? ' active' : ''),
        'aria-pressed': String(Boolean(active)),
        onclick,
      },
        el('span', { class: 'cm-wiz-radio', 'aria-hidden': 'true' }),
        el('span', { class: 'cm-wiz-opt-body' },
          el('span', { class: 'cm-wiz-opt-title' },
            el('span', { text: title }),
            badge ? el('span', { class: `cm-mod-req ${badgeCls}`, text: badge }) : null,
          ),
          sub ? el('span', { class: 'cm-wiz-opt-sub', text: sub }) : null,
        ),
      );

      const fmtAddedDate = (ts) => {
        if (!ts || !Number.isFinite(Number(ts))) return '';
        try {
          return new Date(Number(ts)).toLocaleDateString(state.lang || undefined, { day: 'numeric', month: 'short' });
        } catch {
          return '';
        }
      };

      const runGeminiKeyTest = async (keyId) => {
        if (!keyId || typeof adapter.testProvider !== 'function') return;
        state.wizardKeyTests[keyId] = { busy: true, ok: null, msg: t('wizS2Testing') };
        render();
        try {
          const r = await adapter.testProvider({ provider: 'byok-gemini', keyId, reenableOnSuccess: true });
          if (r?.ok) {
            state.wizardKeyTests[keyId] = { busy: false, ok: true, msg: `✓ ${t('wizS2TestOk', { ms: Number(r.elapsedMs || 0) })}` };
            await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          } else if (r?.code === 'AUTH_ERROR') {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${t('wizS2TestAuthErr')}` };
            await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          } else if (r?.code === 'RATE_LIMITED' || r?.code === 'QUOTA_EXHAUSTED') {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, warn: true, msg: `⚠ ${t('wizS2TestQuotaErr')}` };
          } else {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Failed').slice(0, 90)}` };
          }
        } catch (err) {
          state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 90)}` };
        }
        render();
      };

      const runCliTest = async (cid) => {
        if (!cid || typeof adapter.testProvider !== 'function') return;
        state.wizardCliTests[cid] = { busy: true, ok: null, msg: t('wizS2Testing') };
        render();
        try {
          const r = await adapter.testProvider({ provider: `cli:${cid}` });
          if (r?.ok) {
            state.wizardCliTests[cid] = { busy: false, ok: true, msg: `✓ ${t('wizS2TestOk', { ms: Number(r.elapsedMs || 0) })}` };
            await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          } else if (r?.authRequired) {
            state.wizardCliTests[cid] = { busy: false, ok: false, msg: `⚠ ${t('cliAuthRequiredHint', { cmd: r.authCommand || cid })}` };
            await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          } else {
            state.wizardCliTests[cid] = { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Failed').slice(0, 100)}` };
          }
        } catch (err) {
          state.wizardCliTests[cid] = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 100)}` };
        }
        render();
      };

      const stayOrSave = async (action, done) => {
        if (state.wizardBusy) return;
        state.wizardBusy = true;
        state.wizardError = '';
        render();
        try {
          const result = await action();
          if (!result?.ok) throw result;
          if (state.view === 'wizard') await done();
        } catch (error) {
          state.wizardError = error?.error || error?.message || t('prefSaveError');
          showToast(state.wizardError, true);
        } finally {
          state.wizardBusy = false;
          render();
        }
      };
      const leaveWizard = () => {
        state.wizardDone = false;
        state.wizardAdvanced = false;
        state.wizardMode = '';
        state.wizardWidgets = null;
        state.wizardError = '';
        state.wizardStep = 1;
        state.view = 'settings';
        state.settingsTab = state.wizardOrigin || 'preferences';
        state.wizardOrigin = '';
        render();
      };
      const finishWizard = (later = false) => {
        const resume = state.wizardAdvanced || !state.wizardMode || state.wizardStep === 1 ? 'start'
          : (state.wizardStep === 3 ? 'verify_' : 'connect_') + (state.wizardMode === 'every_turn' ? 'auto' : 'manual');
        const patch = later ? { wizardDeferred: true, wizardCompleted: false, wizardResume: resume }
          : { wizardCompleted: true, wizardDeferred: false, wizardResume: 'start' };
        if (targetIde) patch.targetIde = targetIde;
        return stayOrSave(() => adapter.saveUiPrefs(patch), () => {
          const { targetIde: target, ...saved } = patch;
          const targets = target === 'all' ? ideCatalog.map(item => item.key) : [target];
          for (const ide of targets) {
            if (ide && cfg.profiles) {
              const profile = cfg.profiles[ide] ||= {};
              Object.assign(profile.ui ||= {}, saved);
            }
          }
          if (!target || targets.includes(ov.hostSource || state.hostSource)) {
            if (ov.uiPrefs) Object.assign(ov.uiPrefs, saved);
            if (cfg.ui) Object.assign(cfg.ui, saved);
          }
          if (later || !opts.standaloneBrowser || !state.wizardAdvanced) leaveWizard();
          else { state.wizardDone = true; state.closeTabBlocked = false; }
        });
      };

      const shortEngineTagForIde = (ideKey) => {
        const pCh = (cfg.profiles && cfg.profiles[ideKey]?.chronicle) || cfg.chronicle || {};
        const pRout = pCh.routing || {};
        if (pRout.enabled && Array.isArray(pRout.cliEnabled) && pRout.cliEnabled.length) {
          return pRout.cliEnabled.map((x) => x.toUpperCase()).join('+');
        }
        const pm = String(pCh.provider || 'off');
        if (pm === 'byok-gemini') return 'Gemini';
        if (pm === 'ollama') return 'Ollama';
        if (pm === 'off') return t('wizBasicShort');
        return pm;
      };

      const renderTargetScopeStrip = () => {
        const strip = el('div', { class: 'cm-scope-strip', 'data-wizard-scope': targetIde });
        const pills = el('div', { class: 'cm-pills', style: 'gap:5px;' });
        pills.append(
          el('button', {
            type: 'button',
            class: 'cm-pill' + (targetIde === 'all' ? ' on' : ''),
            'data-target-ide': 'all',
            text: `✦ ${t('wizScopeAll')}`,
            onclick: () => { state.wizardTargetIde = 'all'; render(); },
          }),
        );
        for (const ide of activeIdesForLabel) {
          pills.append(
            el('button', {
              type: 'button',
              class: 'cm-pill' + (targetIde === ide.key ? ' on' : ''),
              'data-target-ide': ide.key,
              text: `${ide.label} · ${shortEngineTagForIde(ide.key)}`,
              onclick: () => { state.wizardTargetIde = ide.key; render(); },
            }, integrationBadge(ide.key)),
          );
        }
        pushNodes(strip,
          el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
            el('span', { style: 'font-size:11.4px;font-weight:700;color:var(--cm-fg);', text: t('wizScopeApplyLbl') }),
            el('span', { class: 'cm-muted', style: 'font-size:11px;', text: targetScopeSummary }),
          ),
          pills,
          el('div', { class: 'cm-muted', style: 'font-size:10.8px;line-height:1.4;', text: t('wizScopeNoRestartHint') }),
        );
        return strip;
      };

      const buildWizardPermissionsBox = () => {
        const agyDet = Boolean(getAppInfo('antigravity').detected);
        const codexDet = Boolean(getAppInfo('codex').detected || getAppInfo('codex').desktopDetected);
        const ocDet = Boolean(getAppInfo('opencode').detected);
        const claudeDet = Boolean(getAppInfo('claude').codeDetected);
        const kiroDet = Boolean(getAppInfo('kiro').detected);
        const inScope = (k) => targetIde === 'all' ? !isBetaIntegration(k) : targetIde === k;
        const showCodex = codexDet && inScope('codex');
        const mcpOnceNames = [];
        if (claudeDet && inScope('claude')) mcpOnceNames.push('Claude');
        if (kiroDet && inScope('kiro')) mcpOnceNames.push('Kiro');
        const autoReadyNames = [];
        if (agyDet && inScope('agy')) autoReadyNames.push('AntiGravity');
        if (ocDet && inScope('opencode')) autoReadyNames.push('OpenCode');
        if (!showCodex && !mcpOnceNames.length && !autoReadyNames.length) return null;

        const box = el('div', {
          'data-wiz-permissions': '1',
          style: 'display:flex;flex-direction:column;gap:8px;padding:11px 13px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:11.8px;line-height:1.45;color:var(--cm-fg);',
        },
          el('strong', { style: 'font-size:12.4px;color:var(--cm-fg);', text: `🔐 ${t('wizPermTitle')}` }),
        );
        if (showCodex) {
          box.append(renderAutoMemory('codex', true));
        }
        if (mcpOnceNames.length) {
          box.append(
            el('div', { style: 'font-size:11.5px;color:var(--cm-muted);' },
              el('strong', { style: 'color:var(--cm-fg);', text: `${mcpOnceNames.join(' / ')}: ` }),
              el('span', { text: t('wizPermMcpAllowOnce') }),
            ),
          );
        }
        if (autoReadyNames.length) {
          box.append(
            el('div', { style: 'font-size:11.5px;color:var(--cm-emerald);' },
              el('span', { text: `✓ ${autoReadyNames.join(' · ')}: ${t('wizPermAutoReady')}` }),
            ),
          );
        }
        return box;
      };

      const wrap = el('div', { class: 'cm-card', 'data-view': 'wizard', style: 'max-width:640px;margin:0 auto;padding:15px 17px;gap:12px;' });
      // Normal setup has one explicit write for the selected app. Advanced
      // configuration remains available without making keys or indexing mandatory.
      if (!state.wizardAdvanced) {
        const n = Math.min(3, step);
        const auto = state.wizardMode === 'every_turn';
        const busy = Boolean(state.wizardBusy || state.memoryActionBusy);
        const isCodex = targetIde === 'codex';
        const agyInfo = getAppInfo('antigravity');
        const mcpRestriction = targetIde === 'agy' ? agyMcpRestriction(agyInfo) : '';
        const isClaudeDesktop = targetIdeObj?.appKey === 'claude-desktop';
        const action = (id, text, onclick, primary = false, disabled = false) => el('button', {
          type: 'button', class: 'cm-btn' + (primary ? ' primary' : ''), 'data-action': id, text, disabled: busy || disabled, onclick,
        });
        const move = to => { state.wizardStep = to; state.wizardError = ''; render(); };
        const tip = text => el('div', { class: 'cm-muted cm-settings-note', text });
        const later = action('wiz-auto-mem-later', t('prefLater'), () => finishWizard(true));
        const advanced = action('wiz-advanced', t('prefAdvanced'), () => {
          state.wizardAdvanced = true;
          move(1);
        });
        const name = targetIdeObj?.label || '';
        wrap.setAttribute('data-wizard-step', n);
        pushNodes(wrap, el('div', { class: 'cm-panel-head' },
          el('strong', { text: t('wizStepOf', { cur: n, total: 3 }) }),
          action('wiz-close', '✕ ' + t('wizClose'), leaveWizard)),
          el('strong', { text: n === 1 ? t('prefHowToUse')
            : n === 2 ? t('prefConnect') : t('prefVerify') }));
        if (n === 1) {
          const scope = el('div', { class: 'cm-pills', 'data-wizard-scope': targetIde });
          for (const ide of ideCatalog) scope.append(el('button', {
            type: 'button', class: 'cm-pill' + (targetIde === ide.key ? ' on' : ''), disabled: busy,
            'aria-pressed': String(targetIde === ide.key), 'data-target-ide': ide.key, text: ide.label,
            onclick: () => { state.wizardTargetIde = ide.key; state.wizardMode = ''; move(1); },
          }, integrationBadge(ide.key)));
          const choose = (mode, text, sub) => el('button', {
            type: 'button', class: 'cm-wiz-opt', 'data-wizard-mode': mode, disabled: busy,
            onclick: () => { state.wizardMode = mode; move(2); },
          }, el('span', { class: 'cm-wiz-opt-body' },
            el('span', { class: 'cm-wiz-opt-title', text }),
            el('span', { class: 'cm-wiz-opt-sub', text: sub })));
          const agyNeedsTopbar = Boolean(agyInfo?.detected && !agyInfo?.featuresInstalled && state.hostSource !== 'agy' && typeof adapter.installAgyFeatures === 'function');
          pushNodes(wrap, scope,
            agyNeedsTopbar
              ? el('div', { class: 'cm-warn-callout', 'data-wiz-agy-panel': '1', style: 'display:flex;flex-direction:column;gap:6px;' },
                  el('span', { style: 'font-size:11.6px;', text: `⚠ ${t('rdAgyPanelMissing')}` }),
                  action('wiz-install-agy-features', t('rdAgyPanelBtn'), () => stayOrSave(
                    () => adapter.installAgyFeatures(),
                    async () => { showToast(t('rdAgyPanelDone')); await loadOverview(true); },
                  ), true),
                )
              : null,
            (isCodex && opts.standaloneBrowser) ? tip(`💡 ${t('wizCodexShortcutTip')}`) : null,
            el('select', { class: 'cm-input', 'aria-label': t('uiLangLbl'), disabled: busy,
              onchange: e => {
                const lang = e.target.value;
                void stayOrSave(() => adapter.saveUiPrefs({ lang }), () => {
                  state.langManual = true;
                  setLang(lang, { persist: false });
                });
              } }, ...UI_LANGS.map(l => el('option', { value: l.code, text: l.native, selected: l.code === state.lang }))),
            !name ? tip(t('prefChooseApp')) : tip(t('wizScopeOnly', { ide: name })),
            name && !isClaudeDesktop ? choose('every_turn', t('prefAuto'), t('chatSetModeEverySub')) : null,
            mcpRestriction ? tip(mcpRestriction)
              : name ? choose('on_demand', t('prefOnDemand'), t('prefRequestHint')) : null,
            name && !isClaudeDesktop ? el('button', {
              type: 'button', class: 'cm-wiz-opt', 'data-wizard-mode': 'basic_widgets', disabled: busy,
              onclick: () => {
                state.wizardMode = 'basic_widgets';
                state.wizardWidgets = {
                  showSearchButton: uiPrefs.showSearchButton !== false,
                  showMemoryButton: uiPrefs.showMemoryButton !== false,
                  showBookmarksButton: uiPrefs.showBookmarksButton !== false,
                  showContextButton: uiPrefs.showContextButton !== false && uiPrefs.ctxTopbarIndicator !== false,
                  quotaEnabled: uiPrefs.quotaEnabled !== false,
                };
                move(2);
              },
            }, el('span', { class: 'cm-wiz-opt-body' },
              el('span', { class: 'cm-wiz-opt-title', text: t('wizBasicWidgetsTitle') }),
              el('span', { class: 'cm-wiz-opt-sub', text: t('wizBasicWidgetsSub') }))) : null,
            name && !isClaudeDesktop ? advanced : null);
        } else if (n === 2 && state.wizardMode === 'basic_widgets') {
          const w = state.wizardWidgets || {
            showSearchButton: uiPrefs.showSearchButton !== false,
            showMemoryButton: uiPrefs.showMemoryButton !== false,
            showBookmarksButton: uiPrefs.showBookmarksButton !== false,
            showContextButton: uiPrefs.showContextButton !== false && uiPrefs.ctxTopbarIndicator !== false,
            quotaEnabled: uiPrefs.quotaEnabled !== false,
          };
          state.wizardWidgets = w;
          const isDesktopIde = ['agy', 'codex', 'opencode'].includes(targetIde);
          const widgetRows = [
            ['showSearchButton', t('navSearch')],
            ['showMemoryButton', t('menuMemory')],
            ...(isDesktopIde ? [['showBookmarksButton', t('prefBookmarks')]] : []),
            ['showContextButton', t('chatSecCtx') + ' · %'],
            ...(isDesktopIde ? [['quotaEnabled', t('prefQuota')]] : []),
          ];
          const widgetsCard = el('div', { class: 'cm-card', 'data-panel': 'wiz-basic-widgets' },
            el('strong', { text: t('prefToolbar') }),
            ...widgetRows.map(([k, lbl]) => el('div', { class: 'cm-switch-row' },
              el('span', { text: lbl }),
              makeSwitch(Boolean(w[k]), (val) => { w[k] = Boolean(val); render(); }, {
                'data-wiz-widget': k, 'aria-label': lbl, disabled: busy,
              }))),
          );
          pushNodes(wrap,
            tip(name + ' · ' + t('wizBasicWidgetsTitle')),
            tip(t('wizBasicWidgetsHint')),
            widgetsCard,
            action('wiz-basic-apply', t('wizBasicSaveBtn'), () => stayOrSave(async () => {
              const uiPatch = {
                targetIde,
                showSearchButton: Boolean(w.showSearchButton),
                showMemoryButton: Boolean(w.showMemoryButton),
                showContextButton: Boolean(w.showContextButton),
                ctxTopbarIndicator: Boolean(w.showContextButton),
                ...(isDesktopIde ? { showBookmarksButton: Boolean(w.showBookmarksButton), quotaEnabled: Boolean(w.quotaEnabled) } : {}),
                wizardCompleted: true,
                wizardDeferred: false,
                wizardResume: 'start',
              };
              const savedUi = await adapter.saveUiPrefs(uiPatch);
              if (!savedUi?.ok) return savedUi;
              if (typeof adapter.saveConfig === 'function') {
                await adapter.saveConfig({ targetIde, injectMode: 'on_demand' });
              }
              return { ok: true };
            }, async () => {
              await loadOverview(true);
              showToast(t('saved'));
              leaveWizard();
            }), true));
        } else if (n === 2) {
          const configured = targetIdeObj?.connected;
          const needsMcp = !mcpRestriction && !configured && (!auto || targetIde === 'kiro' || (targetIde === 'agy' && agyInfo.detected));
          pushNodes(wrap, tip(name + ' · ' + (auto ? t('prefAuto') : t('prefOnDemand'))),
            tip(auto ? t('prefAutoConsent')
              : isClaudeDesktop ? t('prefRequestHint') : t('prefDisableAuto')),
            mcpRestriction ? tip(mcpRestriction) : null,
            needsMcp ? tip(auto ? t('prefAlsoMcp', { ide: name })
              : t('prefNeedMcp')) : null,
            action('wiz-apply-mode', needsMcp ? t('connect') + ' MCP' : t('wizNext'), () => stayOrSave(async () => {
              if (needsMcp) {
                const connection = targetIde === 'agy' ? await connectAgyMemory(agyInfo) : await adapter.setupIde(targetIdeObj.appKey);
                if (!connection?.ok) return connection;
              }
              // Even in search/on-demand mode, automatically prepare EmbeddingGemma 2 CPU semantic search so search is never dumb keyword-only!
              if (!effSearch.vectorEnabled && !uiPrefs.vectorUserToggled && typeof adapter.vectorInstall === 'function') {
                void Promise.resolve(adapter.vectorInstall({ embeddingProvider: 'onnx', modelProfile: 'gemma-2', targetIde })).catch(() => {});
              }
              // Desktop exposes MCP tools only. Its wizard must not rewrite Code hooks.
              if (isClaudeDesktop) return { ok: true };
              return adapter.saveConfig({ targetIde, injectMode: state.wizardMode });
            }, async () => {
              await loadOverview(true);
              if (auto && isCodex) await verifyCodex(true);
              if (state.view === 'wizard') move(3);
            }), true, Boolean(!auto && mcpRestriction) || typeof adapter.saveConfig !== 'function' || (needsMcp && typeof adapter.setupIde !== 'function')),
            isClaudeDesktop ? null : advanced);
        } else {
          const verified = isCodex && state.codexHookVerify?.state === 'active_verified';
          const hooks = ov.allHookStatuses?.[targetIde] || (ov.hookStatus?.ide === targetIde ? ov.hookStatus : null);
          const connectionReady = auto && (isCodex ? ['trusted_unverified', 'active_verified'].includes(state.codexHookVerify?.state)
            : hooks?.injectEnabled && hooks.hasStop === true && !hooks.needsMigration);
          const rec = ov.recordingProfiles?.[targetIde];
          const engine = rec?.engine || '';
          const needsRecorder = auto && (!engine || !rec?.recordEnabled);
          const ready = connectionReady && !needsRecorder && rec?.sourceEnabled !== false
            && (targetIde !== 'kiro' || targetIdeObj.connected);
          const modelBox = el('div', { class: 'cm-card', 'data-wizard-recorder': targetIde });
          if (needsRecorder) {
            // Never silently use a paid account. A positive probe precedes the
            // profile write, and applies to the selected IDE only.
            const connect = (provider, label) => action('wiz-record-' + provider, label, () => stayOrSave(async () => {
              if (provider === 'byok-gemini' && savedKeys.length > 0 && savedKeys.every((k) => k.disabled) && typeof adapter.manageKey === 'function') {
                await adapter.manageKey({ action: 'enable-all' });
              }
              const probe = await adapter.testProvider({ provider, targetIde, ...(provider === 'byok-gemini' ? { reenableOnSuccess: true } : {}) });
              if (!probe?.ok) return probe;
              if (provider === 'ollama' && !probe.modelCount) return { ok: false, error: t('wizEmptyOllama') };
              if (!effSearch.vectorEnabled && !uiPrefs.vectorUserToggled && typeof adapter.vectorInstall === 'function') {
                void Promise.resolve(adapter.vectorInstall({ embeddingProvider: 'onnx', modelProfile: 'gemma-2', targetIde })).catch(() => {});
              }
              return adapter.saveConfig({ targetIde, recordEnabled: true, injectMode: 'every_turn',
                provider, ...(effChronicle.routing?.enabled ? { routing: { byTask: { ...effChronicle.routing.byTask, chronicle: provider } } } : {}) });
            }, () => Promise.all([loadOverview(true), loadDiagnostics(true)])), false, typeof adapter.testProvider !== 'function');

            const canInlineGemini = typeof adapter.manageKey === 'function';
            let goldBox = null;
            if (canInlineGemini) {
              const inlineKeyInput = el('input', {
                type: 'password',
                class: 'cm-input',
                placeholder: t('wizS2KeyPh'),
                'data-action': 'wiz-inline-gemini-input',
                style: 'flex:1;min-width:160px;',
              });
              goldBox = el('div', {
                class: 'cm-drawer-box',
                'data-wiz-gold-recipe': '1',
                style: 'display:flex;flex-direction:column;gap:6px;border-color:var(--cm-emerald-bd);',
              },
                el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
                  el('strong', { style: 'font-size:12.2px;color:var(--cm-emerald);', text: `🌟 ${t('wizGoldTitle')}` }),
                  el('span', { class: 'cm-mod-req ok', text: t('chatSetBadgeRec') }),
                ),
                el('div', { class: 'cm-muted', style: 'font-size:11.3px;line-height:1.42;', text: t('wizGoldSub') }),
                el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap;' },
                  inlineKeyInput,
                  action('wiz-inline-gemini-save', t('wizS2AddKey'), () => stayOrSave(async () => {
                    const kv = inlineKeyInput.value.trim();
                    if (!kv) return { ok: false, error: t('wizS2KeyPh') };
                    const added = await adapter.manageKey({ action: 'add', label: 'Primary', keyValue: kv, targetIde, fromWizard: true });
                    if (!added?.ok) return added;
                    if (typeof adapter.testProvider === 'function') {
                      const probe = await adapter.testProvider({ provider: 'byok-gemini', targetIde, keyId: added.keyId });
                      if (!probe?.ok && probe?.code === 'AUTH_ERROR') return { ok: false, error: t('wizS2TestAuthErr') };
                    }
                    if (!effSearch.vectorEnabled && !uiPrefs.vectorUserToggled && typeof adapter.vectorInstall === 'function') {
                      void Promise.resolve(adapter.vectorInstall({ embeddingProvider: 'onnx', modelProfile: 'gemma-2', targetIde })).catch(() => {});
                    }
                    return adapter.saveConfig({
                      targetIde,
                      provider: 'byok-gemini',
                      decisionGate: true,
                      recordEnabled: true,
                      injectMode: 'every_turn',
                      rerankEnabled: true,
                      rerankEngine: 'decision',
                      vectorEnabled: true,
                      vectorModel: 'gemma-2',
                    });
                  }, () => loadOverview(true)), true),
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm ghost',
                    text: t('wizGetKeyBtn'),
                    onclick: () => openExternal('https://aistudio.google.com/apikey'),
                  }),
                ),
                (ov.envGeminiKeyAvailable && !keyCount)
                  ? action('wiz-use-env-gemini', t('wizUseEnvKeyBtn'), () => stayOrSave(async () => {
                      const probe = typeof adapter.testProvider === 'function'
                        ? await adapter.testProvider({ provider: 'byok-gemini', targetIde })
                        : { ok: true };
                      if (!probe?.ok) return probe;
                      if (!effSearch.vectorEnabled && !uiPrefs.vectorUserToggled && typeof adapter.vectorInstall === 'function') {
                        void Promise.resolve(adapter.vectorInstall({ embeddingProvider: 'onnx', modelProfile: 'gemma-2', targetIde })).catch(() => {});
                      }
                      return adapter.saveConfig({
                        targetIde,
                        provider: 'byok-gemini',
                        decisionGate: true,
                        recordEnabled: true,
                        injectMode: 'every_turn',
                        rerankEnabled: true,
                        rerankEngine: 'decision',
                      });
                    }, () => loadOverview(true)))
                  : null,
              );
            }

            pushNodes(modelBox, el('strong', { text: t('wizRecorderTitle') }), tip(t('wizRecorderHint')),
              goldBox,
              ...installedClis.map(c => connect('cli:' + c.id, c.label)),
              keyCount || ov.provider?.geminiKeyCount ? connect('byok-gemini', 'Gemini') : null,
              connect('ollama', 'Ollama'),
              action('wiz-record-options', t('prefModels'), () => {
                state.wizardAdvanced = true;
                move(2);
              }));
          }
          pushNodes(wrap,
            tip(t('wizScopeOnly', { ide: name })),
            auto && isCodex ? renderAutoMemory('codex', true, true, true) : null,
            !auto ? tip(t('prefRequestSelected'))
              : verified ? null : tip(connectionReady
                ? t('prefAwaitMessage')
                : isCodex ? t('prefAwaitPermission') : t('ideHooksMissing')),
            needsRecorder ? modelBox : auto && engine ? tip(t('wizRecorderTitle') + ' · ' + engine) : null,
            auto && rec?.sourceEnabled === false ? tip(t('wizSourceDisabled')) : null,
            auto && targetIde === 'kiro' && !targetIdeObj.connected ? tip(t('prefNeedMcp')) : null,
            action('wiz-refresh', t('diagRunBtn'), async () => {
              await loadOverview(true);
              if (isCodex && auto) await verifyCodex(true);
            }),
            !auto || ready ? action('wiz-finish', t('wizFinish'), () => finishWizard(), true) : null);
        }
        if (state.wizardError) wrap.append(el('div', { role: 'alert', text: state.wizardError }));
        wrap.append(el('div', { class: 'cm-panel-head' }, n > 1 ? action('wiz-back', t('wizBack'), () => move(n - 1)) : null, later));
        return wrap;
      }

      if (state.wizardDone) {
        const agyApp = getAppInfo('antigravity');
        const codexApp = getAppInfo('codex');
        const opencodeApp = getAppInfo('opencode');
        const claudeApp = getAppInfo('claude');
        const kiroApp = getAppInfo('kiro');
        const isWin = String(ov.platform || (typeof navigator !== 'undefined' ? `${navigator.platform || ''} ${navigator.userAgent || ''}` : '')).toLowerCase().includes('win');
        const agyInstallCmd = isWin
          ? 'irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex'
          : 'curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash';

        const ideRows = [];
        if (agyApp.detected) {
          ideRows.push({
            key: 'agy',
            node: el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
              el('div', { text: agyApp.featuresInstalled ? `• AntiGravity: ${t('wizDoneAgyReady')}` : `• AntiGravity: ${t('wizDoneAgyNeed')}` }),
              !agyApp.featuresInstalled
                ? el('div', { class: 'cm-row', style: 'gap:6px;padding-left:10px;' },
                    el('code', { style: 'font-size:10.6px;padding:4px 7px;border-radius:6px;background:rgba(0,0,0,0.3);border:1px solid var(--cm-border);overflow-x:auto;white-space:nowrap;max-width:420px;', text: agyInstallCmd }),
                    el('button', { type: 'button', class: 'cm-btn sm', text: t('copyAddr'), onclick: () => copyText(agyInstallCmd, t('agyUpgradeCopied')) }),
                  )
                : null,
            ),
          });
        }
        if (codexApp.detected || codexApp.desktopDetected) {
          ideRows.push({ key: 'codex', node: el('div', { text: `• Codex Desktop: ${t('wizDoneCodexHint')}` }) });
        }
        if (opencodeApp.detected) {
          ideRows.push({ key: 'opencode', node: el('div', { text: `• OpenCode Desktop: ${t('wizDoneOpencodeHint')}` }) });
        }
        if (targetIde === 'claude' && claudeApp.codeDetected) {
          ideRows.push({ key: 'claude', node: el('div', { text: `• Claude Code: ${t('wizDoneClaudeHint')}` }) });
        }
        if (targetIde === 'kiro' && kiroApp.detected) {
          ideRows.push({ key: 'kiro', node: el('div', { text: `• Kiro: ${t('wizDoneKiroHint')}` }) });
        }
        const launchedHost = String(state.hostSource || opts.hostSource || '').toLowerCase();
        if (launchedHost) {
          ideRows.sort((a, b) => (a.key === launchedHost ? -1 : (b.key === launchedHost ? 1 : 0)));
        }

        const nextStepsBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px;padding:12px 13px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12px;line-height:1.48;color:var(--cm-fg);' });
        if (overlayOn) {
          pushNodes(nextStepsBox,
            el('strong', { style: 'font-size:12.6px;color:var(--cm-emerald);', text: t('wizDoneFullTitle') }),
            ...ideRows.map((r) => r.node),
            el('div', { class: 'cm-muted', style: 'padding-top:6px;border-top:1px solid var(--cm-border);font-size:11.4px;', text: `• ${t('wizSumChatCmd')}` }),
          );
        } else {
          pushNodes(nextStepsBox,
            el('strong', { style: 'font-size:12.6px;color:var(--cm-emerald);', text: t('wizDoneMinTitle') }),
            el('div', { text: `• ${t('wizDoneMinBody')}` }),
            el('div', { text: `• ${t('wizSumChatCmd')}` }),
            el('div', { text: `• ${t('wizSumBrowser')}` }),
          );
        }

        pushNodes(wrap,
          el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding:6px 0;' },
            el('strong', { style: 'font-size:17px;color:var(--cm-emerald);', text: `✓ ${t('wizDoneThankYou')}` }),
            el('div', { class: 'cm-muted', style: 'font-size:12.4px;line-height:1.48;', text: t('wizDoneCanClose') }),
          ),
          buildWizardPermissionsBox(),
          nextStepsBox,
          state.closeTabBlocked
            ? el('div', { class: 'cm-info-callout', text: t('wizDoneCloseHint') })
            : null,
          el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
            el('div', { class: 'cm-row', style: 'gap:6px;' },
              el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'wiz-restart',
                text: `↺ ${t('wizDoneRestart')}`,
                onclick: () => { state.wizardDone = false; state.wizardStep = 1; state.closeTabBlocked = false; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-link-btn muted', 'data-action': 'wiz-open-panel',
                text: `${t('wizDoneOpenPanel')} →`,
                onclick: () => { state.wizardDone = false; state.view = 'chronicle'; render(); void loadChronicle(true); },
              }),
            ),
            el('button', {
              type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'wiz-close-tab',
              text: t('wizDoneCloseTabBtn'),
              onclick: () => {
                try { window.close(); } catch {}
                setTimeout(() => { state.closeTabBlocked = true; render(); }, 120);
              },
            }),
          ),
        );
        return wrap;
      }

      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'align-items:flex-start;flex-wrap:nowrap;' },
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:15.5px;color:var(--cm-fg);', text: agyInstalled ? t('wizTitleAgy') : t('wizTitle') }),
            el('span', { class: 'cm-muted', text: t('wizStepOf', { cur: step, total: totalSteps }) }),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'flex-shrink:0;', 'data-action': 'wiz-close',
            text: `✕ ${t('wizClose')}`,
            onclick: leaveWizard,
          }),
        ),
        el('div', { style: 'display:flex;gap:6px;' },
          ...[1, 2, 3, 4, 5, 6].map((n) => el('button', {
            type: 'button',
            style: `flex:1;height:5px;border:none;border-radius:999px;cursor:pointer;padding:0;background:${n <= step ? 'var(--cm-emerald, #10b981)' : 'var(--cm-border)'};opacity:${n === step ? '1' : (n < step ? '0.65' : '0.45')};`,
            title: t('wizStepOf', { cur: n, total: totalSteps }),
            onclick: () => { state.wizardStep = n; render(); },
          })),
        ),
        el('div', { class: 'cm-live-banner' },
          el('span', { class: 'cm-dot-sm ok', style: 'margin-top:4px;' }),
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:11.8px;color:var(--cm-emerald);', text: t('wizLiveBadge') }),
            el('span', { style: 'font-size:11.2px;color:var(--cm-muted);', text: t('wizLiveSub') }),
          ),
        ),
      );

      if (step === 1) {
        pushNodes(wrap,
          renderTargetScopeStrip(),
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS1Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: t('wizS1Sub') }),
          el('div', { class: 'cm-pills', style: 'flex-wrap:wrap;gap:6px;' },
            ...UI_LANGS.map((l) => el('button', {
              type: 'button',
              class: 'cm-pill' + (state.lang === l.code ? ' on' : ''),
              text: `${l.short} · ${l.native}`,
              onclick: () => setLang(l.code, true),
            })),
          ),
          el('div', { style: 'display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid var(--cm-border);' },
            makeWizOption({
              active: overlayOn,
              title: t('wizModeFull'),
              sub: t('wizModeFullSub'),
              onclick: () => stayOrSave(() => adapter.saveUiPrefs({ overlayEnabled: true, targetIde }), () => loadOverview(true)),
            }),
            makeWizOption({
              active: !overlayOn,
              title: t('wizModeMinimal'),
              sub: t('wizModeMinimalSub'),
              onclick: () => stayOrSave(() => adapter.saveUiPrefs({ overlayEnabled: false, targetIde }), () => loadOverview(true)),
            }),
          ),
        );
      } else if (step === 2) {
        const keyLabelInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('wizS2KeyLabelPh'),
          style: 'width:170px;flex-shrink:0;',
        });
        const keyInput = el('input', {
          type: 'password', class: 'cm-input', placeholder: t('wizS2KeyPh'),
          style: 'flex:1;min-width:0;',
        });

        const keysBox = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' });
        if (keyCount === 0) {
          pushNodes(keysBox,
            el('div', { class: 'cm-key-row' },
              el('div', { style: 'font-size:11.8px;line-height:1.45;color:var(--cm-muted);', text: t('wizS2NoKeys') }),
              (Array.isArray(ov.toolkitSecretsFound) && ov.toolkitSecretsFound.length > 0)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;margin-top:4px;',
                    text: t('wizS2ImportToolkit'),
                    onclick: async () => {
                      const r = await adapter.manageKey({ action: 'import-toolkit' });
                      showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                      await loadOverview(true);
                    },
                  })
                : null,
            ),
          );
        } else {
          pushNodes(keysBox,
            el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
              el('strong', { style: 'font-size:12px;color:var(--cm-emerald);', text: `✓ ${t('wizS2KeysListHdr', { n: keyCount })}` }),
              el('span', { class: 'cm-muted', style: 'font-size:10.8px;', text: t('wizS2NoAccessNote') }),
            ),
          );
          for (const k of savedKeys) {
            const tst = state.wizardKeyTests[k.id] || null;
            const dateStr = fmtAddedDate(k.addedAt);
            const metaParts = [];
            if (dateStr) metaParts.push(t('wizS2AddedDate', { d: dateStr }));
            if (k.source === 'imported') metaParts.push('AntiGravity Features');
            metaParts.push(`${Number(k.rpdUsed || 0)} ${t('perDayShort')}`);
            const rowCls = 'cm-key-row' + (tst?.ok === true ? ' ok' : (tst?.ok === false ? ' err' : ''));
            const row = el('div', { class: rowCls, 'data-key-id': k.id },
              el('div', { class: 'cm-panel-head', style: 'flex-wrap:nowrap;gap:8px;' },
                el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
                  el('div', { class: 'cm-row', style: 'gap:6px;' },
                    el('span', { class: 'cm-dot-sm' + (!k.disabled ? ' ok' : '') }),
                    el('strong', { style: 'font-size:12px;', text: k.label || 'Primary' }),
                    el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:11px;', text: k.masked || '' }),
                    k.disabled ? el('span', { class: 'cm-host-badge', style: 'color:var(--cm-amber);', text: t('roleOff') }) : null,
                  ),
                  el('span', { class: 'cm-muted', style: 'font-size:10.8px;', text: metaParts.join(' · ') }),
                ),
                el('div', { class: 'cm-row', style: 'flex-shrink:0;gap:5px;' },
                  k.disabled
                    ? el('button', {
                        type: 'button', class: 'cm-btn sm primary',
                        'data-action': 'enable-gemini-key',
                        text: t('enable'),
                        onclick: async () => {
                          await adapter.manageKey({ action: 'toggle', id: k.id });
                          showToast(t('saved'));
                          await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                        },
                      })
                    : null,
                  el('button', {
                    type: 'button', class: 'cm-btn sm', disabled: Boolean(tst?.busy),
                    'data-action': 'test-gemini-key',
                    text: tst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
                    onclick: () => void runGeminiKeyTest(k.id),
                  }),
                  el('button', {
                    type: 'button', class: 'cm-btn sm danger', title: t('del'),
                    text: '✕',
                    onclick: async () => {
                      await adapter.manageKey({ action: 'delete', id: k.id });
                      delete state.wizardKeyTests[k.id];
                      showToast(t('saved'));
                      await Promise.all([loadOverview(true), loadDiagnostics(true)]);
                    },
                  }),
                ),
              ),
            );
            if (tst && tst.msg && !tst.busy) {
              row.append(
                el('span', {
                  class: 'cm-test-badge ' + (tst.ok ? 'ok' : (tst.warn ? 'warn' : 'err')),
                  style: 'align-self:flex-start;',
                  text: tst.msg,
                }),
              );
            }
            keysBox.append(row);
          }
        }

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS2Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizS2Sub') }),
          el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('wizS2KeySharedNote') }),
          keysBox,
          el('div', { style: 'padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--cm-border);font-size:11.6px;line-height:1.48;color:var(--cm-fg);', text: t('wizS2Steps') }),
          el('div', { class: 'cm-warn-callout' },
            el('strong', { style: 'display:block;font-size:12.2px;color:#fbbf24;margin-bottom:3px;', text: `💡 ${t('wizS2ProjTipTitle')}` }),
            el('div', { style: 'font-size:11.5px;opacity:0.95;', text: t('wizS2ProjTipBody') }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn sm primary',
              text: t('guideBtn'),
              onclick: () => openExternal(guideUrlForLang(state.lang)),
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm soon', disabled: true, 'aria-disabled': 'true',
              text: `🎬 ${t('wizS2Video')}`,
            }),
          ),
          el('div', { class: 'cm-row', style: 'gap:6px;' },
            keyLabelInput,
            keyInput,
            el('button', {
              type: 'button', class: 'cm-btn sm primary', disabled: state.wizardBusy,
              text: t('wizS2AddKey'),
              onclick: async () => {
                const kv = keyInput.value.trim();
                if (!kv) return;
                state.wizardBusy = true; state.wizardKeyMsg = ''; render();
                try {
                  const lbl = keyLabelInput.value.trim() || `Project #${keyCount + 1}`;
                  const r = await adapter.manageKey({ action: 'add', label: lbl, keyValue: kv });
                  if (!r?.ok) {
                    state.wizardKeyMsg = r?.error || 'Failed to add key';
                    showToast(state.wizardKeyMsg, true);
                  } else {
                    await adapter.saveConfig({ targetIde, provider: 'byok-gemini', decisionGate: true, recordEnabled: true });
                    keyInput.value = '';
                    state.wizardKeyMsg = '✓ ' + t('saved');
                    showToast(t('saved'));
                    await loadOverview(true);
                    const newKeyId = r.keyId || (Array.isArray(r.keys) && r.keys[r.keys.length - 1]?.id);
                    if (newKeyId) void runGeminiKeyTest(newKeyId);
                  }
                } catch (err) {
                  state.wizardKeyMsg = String(err?.message || err);
                  showToast(state.wizardKeyMsg, true);
                } finally { state.wizardBusy = false; render(); }
              },
            }),
          ),
          state.wizardKeyMsg ? el('div', { style: 'font-size:11.6px;color:var(--cm-emerald);', text: state.wizardKeyMsg }) : null,
        );
      } else if (step === 3) {
        const curProv = String(effChronicle.provider || 'off');
        const routingOn = Boolean(effChronicle.routing?.enabled);
        const applyPreset = async (patch) => {
          state.wizardBusy = true; render();
          try {
            if (patch?.provider === 'byok-gemini' && savedKeys.length > 0 && savedKeys.every((k) => k.disabled) && typeof adapter.manageKey === 'function') {
              await adapter.manageKey({ action: 'enable-all' });
            }
            await adapter.saveConfig({ ...patch, targetIde });
            showToast(t('saved'));
            await Promise.all([loadOverview(true), loadDiagnostics(true)]);
          } finally { state.wizardBusy = false; render(); }
        };

        const toggleCliSelection = async (cid, checked) => {
          const nextSet = new Set(enabledClis);
          if (checked) nextSet.add(cid);
          else nextSet.delete(cid);
          const nextList = [...nextSet];
          await applyPreset({
            provider: keyCount > 0 ? 'byok-gemini' : 'off',
            decisionGate: keyCount > 0,
            recordEnabled: true,
            routing: {
              enabled: nextList.length > 0,
              cliEnabled: nextList,
              priority: [...nextList.map((x) => `cli:${x}`), ...(keyCount > 0 ? ['byok-gemini'] : [])],
            },
          });
        };

        const optBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px;' });
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'byok-gemini' && !routingOn,
            title: t('wizS3PresetGemini'),
            sub: t('wizS3PresetGeminiSub'),
            badge: keyCount > 0 ? `🔑 ${keyCount}` : t('chatSetBadgeRec'),
            onclick: () => void applyPreset({ provider: 'byok-gemini', decisionGate: true, recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );

        const cliLabelSummary = enabledClis.length
          ? enabledClis.map((x) => x.toUpperCase()).join(' + ')
          : (installedClis.length ? installedClis.map((x) => x.id.toUpperCase()).join(' / ') : 'CLI');
        pushNodes(optBox,
          makeWizOption({
            active: routingOn,
            title: t('wizS3PresetTandem', { cli: cliLabelSummary }),
            sub: t('wizS3PresetTandemSub', { cli: cliLabelSummary }),
            badge: installedClis.length ? `${t('wizS3Detected')}: ${installedClis.length}` : '',
            onclick: () => {
              const chosen = enabledClis.length ? enabledClis
                : installedClis.filter(cli => state.wizardCliTests[cli.id]?.ok).map(cli => cli.id);
              if (!chosen.length) { showToast(t('wizS3CliNeedPick'), true); return; }
              void applyPreset({
                provider: keyCount > 0 ? 'byok-gemini' : 'off',
                decisionGate: keyCount > 0,
                recordEnabled: true,
                routing: { enabled: true, cliEnabled: chosen, priority: [...chosen.map((x) => `cli:${x}`), ...(keyCount > 0 ? ['byok-gemini'] : [])] },
              });
            },
          }),
        );

        // Always show individual CLI picker + live Test button + Subscription Quota warning when CLI mode is selected or CLIs are installed
        if (routingOn || installedClis.length > 0) {
          const cliListBox = el('div', { class: 'cm-drawer-box', 'data-wiz-cli-box': '1' });
          pushNodes(cliListBox,
            el('div', { style: 'font-size:11.6px;font-weight:700;color:var(--cm-fg);', text: t('wizS3PickClisLbl') }),
            el('div', { class: 'cm-warn-callout', style: 'padding:7px 9px;font-size:11.2px;', text: `⚠️ ${t('wizS3CliQuotaWarn')}` }),
          );
          const wizDiagCliSignIn = new Set(
            (state.diagData?.checks?.find((c) => c.id === 'ai_providers')?.summaryParams?.issues || [])
              .filter((it) => it?.key === 'diagProvCliSignIn' && it?.params?.cli)
              .map((it) => String(it.params.cli).toLowerCase())
          );
          const wizCliCmds = { agy: 'agy login', codex: 'codex login', claude: 'claude login', gemini: 'gemini' };
          for (const cd of cliDefs) {
            const info = cliToolsMap[cd.id] || { installed: false };
            const isInst = Boolean(info.installed);
            const authReq = Boolean(isInst && (info.authRequired || wizDiagCliSignIn.has(cd.id)));
            const authCmd = String(info.authCommand || wizCliCmds[cd.id] || cd.id);
            const isSel = routingOn && enabledClis.includes(cd.id);
            const tst = state.wizardCliTests[cd.id] || null;
            const cRow = el('div', { class: 'cm-key-row' + (isSel ? ' ok' : '') },
              el('div', { class: 'cm-panel-head', style: 'flex-wrap:nowrap;gap:8px;' },
                el('label', { class: 'cm-chk', style: 'min-width:0;' },
                  el('input', {
                    type: 'checkbox',
                    checked: isSel,
                    disabled: !isInst || state.wizardBusy,
                    onchange: (e) => void toggleCliSelection(cd.id, Boolean(e.target.checked)),
                  }),
                  el('span', { class: 'cm-dot-sm' + (authReq ? ' warn' : (isInst ? ' ok' : '')) }),
                  el('span', { style: isInst ? 'font-weight:600;color:var(--cm-fg);' : 'color:var(--cm-muted);', text: cd.label }),
                  el('span', {
                    class: 'cm-mod-req' + (isInst && !authReq ? ' ok' : ''),
                    text: isInst ? t('wizS3Detected') : t('wizS3CliNotFound'),
                  }),
                ),
                el('button', {
                  type: 'button', class: 'cm-btn sm', disabled: !isInst || Boolean(tst?.busy),
                  'data-action': `test-cli-${cd.id}`,
                  text: tst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
                  onclick: () => void runCliTest(cd.id),
                }),
              ),
            );
            if (authReq && (!tst || tst.ok !== true)) {
              cRow.append(
                el('span', {
                  class: 'cm-muted',
                  'data-wiz-cli-auth': cd.id,
                  style: 'font-size:10.8px;color:var(--cm-amber);align-self:flex-start;',
                  text: `⚠ ${t('cliAuthRequiredHint', { cmd: authCmd })}`,
                }),
              );
            }
            if (tst && tst.msg && !tst.busy) {
              cRow.append(
                el('span', { class: 'cm-test-badge ' + (tst.ok ? 'ok' : 'err'), style: 'align-self:flex-start;', text: tst.msg }),
              );
            }
            cliListBox.append(cRow);
          }
          optBox.append(cliListBox);
        }

        // Ollama option + Test Ollama button
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'ollama' && !routingOn,
            title: t('wizS3PresetOllama'),
            sub: t('wizS3PresetOllamaSub'),
            onclick: () => void applyPreset({ provider: 'ollama', recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );
        if (curProv === 'ollama' && !routingOn) {
          const oTst = state.wizardOllamaTest;
          const oBox = el('div', { class: 'cm-row', style: 'padding-left:8px;' },
            el('button', {
              type: 'button', class: 'cm-btn sm', disabled: Boolean(oTst?.busy),
              text: oTst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
              onclick: async () => {
                state.wizardOllamaTest = { busy: true, ok: null, msg: t('wizS2Testing') };
                render();
                try {
                  const r = await adapter.testProvider({ provider: 'ollama' });
                  state.wizardOllamaTest = r?.ok
                    ? { busy: false, ok: true, msg: `✓ ${t('wizS3OllamaTestOk', { n: Number(r.modelCount || 0) })}` }
                    : { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Ollama not running').slice(0, 90)}` };
                } catch (err) {
                  state.wizardOllamaTest = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 90)}` };
                }
                render();
              },
            }),
          );
          if (oTst && oTst.msg && !oTst.busy) {
            oBox.append(el('span', { class: 'cm-test-badge ' + (oTst.ok ? 'ok' : 'err'), text: oTst.msg }));
          }
          optBox.append(oBox);
        }

        // Honest basic mode (NO "simplest" label!)
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'off' && !routingOn,
            title: t('wizS3PresetAgent'),
            sub: t('wizS3PresetAgentSub'),
            onclick: () => void applyPreset({ provider: 'off', recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );

        // Section B: Local CPU Semantic Search (ONNX ~130 MB / ~210 MB — PC-wide shared index)
        const vecSection = el('div', { class: 'cm-drawer-box', style: 'margin-top:4px;', 'data-wiz-vec': '1' });
        pushNodes(vecSection,
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:700;font-size:12.6px;color:var(--cm-fg);', text: `🧠 ${t('wizS3VecTitle')}` }),
              el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: t('wizS3VecSub') }),
              el('div', { class: 'cm-muted', style: 'font-size:10.8px;margin-top:2px;color:var(--cm-emerald);opacity:0.9;', text: t('wizS3VecPcWideNote') }),
            ),
            makeSwitch(vecOn, async (v) => {
              await applyPreset({ vectorEnabled: v, embeddingProvider: 'onnx', vectorModel: vecModel });
            }),
          ),
        );
        if (vecOn) {
          const statusTxt = vecSt.phase === 'installing_runtime'
            ? t('searchVecInstalling')
            : vecSt.phase === 'downloading_model'
              ? t('searchVecDownloading', { pct: vecSt.downloadPct || 0 })
              : vecSt.phase === 'indexing'
                ? t('searchVecIndexing', { done: vecSt.indexedDocs || 0, total: vecSt.totalDocs || 0 })
                : vecSt.phase === 'ready'
                  ? t('searchVecReady', { n: vecSt.indexedDocs || 0 })
                  : vecSt.phase === 'cached'
                    ? t('searchVecCached')
                    : (vecSt.lastError ? `${t('errPrefix')}${vecSt.lastError}` : t('searchVecIdle'));
          const pctBar = vecSt.phase === 'indexing' ? (vecSt.indexPct || 5) : (vecSt.phase === 'downloading_model' ? (vecSt.downloadPct || 5) : 0);
          pushNodes(vecSection,
            makeWizOption({
              active: vecModel === 'gemma-2',
              title: t('wizS3VecSmart'),
              sub: t('wizS3VecSmartSub'),
              badge: t('chatSetBadgeRec'),
              onclick: () => void applyPreset({ vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'gemma-2' }),
            }),
            makeWizOption({
              active: vecModel === 'bge-m3',
              title: t('wizS3VecFast'),
              sub: t('wizS3VecFastSub'),
              onclick: () => void applyPreset({ vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'bge-m3' }),
            }),
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + (vecSt.phase === 'ready' ? ' ok' : (vecSt.busy || vecSt.phase === 'cached' ? ' warn' : '')) }),
              el('span', { class: 'cm-muted', style: 'font-size:11.4px;', text: statusTxt }),
            ),
            vecSt.busy
              ? el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(5, pctBar)}%` }))
              : null,
            (!vecSt.busy && typeof adapter.vectorInstall === 'function')
              ? el('button', {
                  type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;',
                  text: vecSt.modelCached ? t('searchVecSyncBtn') : t('searchVecInstallBtn'),
                  onclick: async () => {
                    const fn = vecSt.modelCached ? adapter.vectorSync : adapter.vectorInstall;
                    const r = await fn({ embeddingProvider: 'onnx', modelProfile: vecModel });
                    if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                    ensureVectorPolling();
                    render();
                  },
                })
              : null,
          );
        }

        const perIdeToggle = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' },
          el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
            el('span', { class: 'cm-muted', style: 'font-size:11.4px;', text: `${t('wizScopeApplyLbl')} ${targetScopeSummary}` }),
            el('button', {
              type: 'button',
              class: 'cm-link-btn muted',
              'data-action': 'wiz-toggle-per-ide',
              text: state.wizardShowPerIde ? `▾ ${t('wizScopePerIdeHide')}` : `⚙ ${t('wizScopePerIdeToggle')}`,
              onclick: () => {
                state.wizardShowPerIde = !state.wizardShowPerIde;
                if (!state.wizardShowPerIde) state.wizardTargetIde = 'all';
                render();
              },
            }),
          ),
          state.wizardShowPerIde ? renderTargetScopeStrip() : null,
        );

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS3Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: t('wizS3Sub') }),
          perIdeToggle,
          optBox,
          vecSection,
        );
      } else if (step === 4) {
        const autoOn = String(effChronicle.injectMode || 'on_demand') !== 'on_demand';
        const codexDetectedHere = Boolean((getAppInfo('codex').detected || getAppInfo('codex').desktopDetected) && (targetIde === 'all' || targetIde === 'codex'));
        if (codexDetectedHere && !state.codexHookVerify && !state.codexHookVerifyLoading && typeof adapter.verifyCodexHooks === 'function') {
          void verifyCodex(false);
        }
        const otherDetectedNames = [];
        if (getAppInfo('antigravity').detected && (targetIde === 'all' || targetIde === 'agy')) otherDetectedNames.push('AntiGravity');
        if (getAppInfo('opencode').detected && (targetIde === 'all' || targetIde === 'opencode')) otherDetectedNames.push('OpenCode');
        if (getAppInfo('claude').codeDetected && targetIde === 'claude') otherDetectedNames.push('Claude Code');
        if (getAppInfo('kiro').detected && targetIde === 'kiro') otherDetectedNames.push('Kiro');

        pushNodes(wrap,
          el('div', { 'data-wiz-auto-memory': '1', style: 'display:flex;flex-direction:column;gap:10px;' },
            el('div', { style: 'font-weight:700;font-size:14.5px;color:var(--cm-fg);', text: `🧠 ${t('wizAutoTitle')}` }),
            el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizAutoSub') }),
            renderAutoMemory(targetIde, codexDetectedHere, true, autoOn),
            el('button', { type: 'button', class: 'cm-link-btn muted', 'data-action': 'wiz-auto-mem-later',
              text: t('wizAutoLaterBtn'), onclick: () => finishWizard(true) }),
            autoOn && otherDetectedNames.length
              ? el('div', { class: 'cm-muted', text: otherDetectedNames.join(' · ') }) : null,
          ),
        );
      } else if (step === 5) {
        if (!state.kbStatus && !state.kbLoading && typeof adapter.getKbStatus === 'function') {
          state.kbLoading = true;
          Promise.resolve(adapter.getKbStatus())
            .then((r) => { state.kbStatus = r && r.ok ? r : { dirs: [], suggestedDirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .catch(() => { state.kbStatus = { dirs: [], suggestedDirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .finally(() => { state.kbLoading = false; render(); });
        }
        const refreshWizKb = async () => {
          if (typeof adapter.getKbStatus === 'function') {
            try {
              const r = await adapter.getKbStatus();
              if (r && r.ok) state.kbStatus = r;
            } catch {}
          }
          await loadOverview(true);
        };
        const kbSt = state.kbStatus || {};
        const kbDirs = Array.isArray(kbSt.dirs) ? kbSt.dirs : [];
        const suggestedDirs = (Array.isArray(kbSt.suggestedDirs) ? kbSt.suggestedDirs : []).slice(0, 12);
        const allProjects = Array.isArray(ov.projects) ? ov.projects : [];
        const projLabelByKey = new Map(allProjects.map((p) => [p.projectKey, p.label || p.projectKey]));

        const kbDirInp = el('input', { type: 'text', class: 'cm-input', placeholder: t('kbAddPh'), style: 'flex:1;min-width:0;' });
        const scopeSel = el('select', {
          class: 'cm-select',
          style: 'max-width:210px;',
          onchange: (e) => { state.wizardKbScope = String(e.target.value || 'global'); },
        },
          el('option', { value: 'global', selected: state.wizardKbScope === 'global', text: t('wizS4ScopeGlobal') }),
          ...allProjects.slice(0, 40).map((pr) => el('option', {
            value: pr.projectKey,
            selected: state.wizardKbScope === pr.projectKey,
            text: t('wizS4ScopeProject', { p: (pr.label || pr.projectKey).slice(0, 34) }),
          })),
        );

        const sugBox = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' });
        if (suggestedDirs.length > 0) {
          pushNodes(sugBox,
            el('div', { style: 'display:flex;flex-direction:column;gap:2px;' },
              el('strong', { style: 'font-size:12.2px;color:var(--cm-fg);', text: t('wizS4SuggestedTitle') }),
              el('span', { class: 'cm-muted', style: 'font-size:11px;line-height:1.4;', text: t('wizS4LaterHint') }),
            ),
          );
          for (const sd of suggestedDirs) {
            const isAdded = Boolean(sd.alreadyAdded);
            const srcBadge = sd.isObsidian ? 'Obsidian' : (sd.source ? String(sd.source).toUpperCase() : '');
            sugBox.append(
              el('div', {
                class: 'cm-dir-item' + (isAdded ? ' active' : ''),
                style: 'cursor:default;',
              },
                el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;' },
                  el('div', { class: 'cm-row', style: 'gap:6px;' },
                    el('strong', { style: 'font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', text: sd.label }),
                    srcBadge ? el('span', { class: 'cm-host-badge', text: srcBadge }) : null,
                    !sd.isObsidian
                      ? el('span', { class: 'cm-mod-req ok', text: t('wizS4ChatsReadyPill') })
                      : null,
                  ),
                  el('span', { class: 'cm-muted', style: 'font-size:10.6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: sd.dir, text: sd.dir }),
                ),
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm' + (isAdded ? '' : ' primary'),
                  style: 'flex-shrink:0;',
                  disabled: state.wizardBusy,
                  text: isAdded ? `✓ ${t('wizS4MdConnected')}` : `+ ${t('wizS4ReadMdBtn', { n: Number(sd.mdCount || 0) })}`,
                  onclick: async () => {
                    if (typeof adapter.kbManageDir !== 'function') return;
                    state.wizardBusy = true; render();
                    try {
                      const r = await adapter.kbManageDir({
                        action: isAdded ? 'remove' : 'add',
                        dir: sd.dir,
                        projectKey: sd.isObsidian ? '' : (sd.projectKey || ''),
                      });
                      showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                      await refreshWizKb();
                    } finally { state.wizardBusy = false; render(); }
                  },
                }),
              ),
            );
          }
        }

        const suggestedPathSet = new Set(suggestedDirs.map((d) => String(d.dir || '').toLowerCase()));
        const extraManualDirs = kbDirs.filter((d) => !suggestedPathSet.has(String(d.dir || '').toLowerCase()));

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS4Title') }),
          el('div', { class: 'cm-info-callout' },
            el('strong', { style: 'display:block;color:var(--cm-emerald);margin-bottom:3px;', text: `✓ ${t('wizS4ChatsAuto')}` }),
            el('div', { style: 'font-size:11.4px;color:var(--cm-muted);', text: t('wizS4Sub') }),
          ),
          suggestedDirs.length > 0 ? sugBox : null,
          extraManualDirs.length
            ? el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                ...extraManualDirs.map((d) => el('div', { class: 'cm-prov-row', style: 'font-size:11.5px;' },
                  el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
                    el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: d.dir, text: `📁 ${d.dir}` }),
                    el('span', { class: 'cm-muted', style: 'font-size:10.6px;', text: d.projectKey ? t('wizS4ScopeProject', { p: projLabelByKey.get(d.projectKey) || d.projectKey }) : t('wizS4ScopeGlobal') }),
                  ),
                  el('button', {
                    type: 'button', class: 'cm-btn sm', text: t('kbRemove'),
                    onclick: async () => {
                      await adapter.kbManageDir({ action: 'remove', dir: d.dir, projectKey: d.projectKey || '' });
                      showToast(t('saved'));
                      await refreshWizKb();
                    },
                  }),
                )),
              )
            : null,
          typeof adapter.kbManageDir === 'function'
            ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--cm-border);' },
                el('span', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);', text: t('wizS4ManualTitle') }),
                el('div', { class: 'cm-row', style: 'gap:6px;' },
                  kbDirInp,
                  scopeSel,
                  el('button', {
                    type: 'button', class: 'cm-btn sm primary', disabled: state.wizardBusy,
                    text: t('kbAddBtn'),
                    onclick: async () => {
                      const dir = kbDirInp.value.trim();
                      if (!dir) return;
                      state.wizardBusy = true; render();
                      try {
                        const pk = state.wizardKbScope === 'global' ? '' : state.wizardKbScope;
                        const r = await adapter.kbManageDir({ action: 'add', dir, projectKey: pk });
                        if (r?.ok) { kbDirInp.value = ''; showToast(t('saved')); await refreshWizKb(); }
                        else showToast(t('errPrefix') + (r?.error || 'Error'), true);
                      } finally { state.wizardBusy = false; render(); }
                    },
                  }),
                ),
              )
            : null,
          el('div', { class: 'cm-switch-row', style: 'padding-top:6px;border-top:1px solid var(--cm-border);' },
            el('span', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);line-height:1.4;', text: t('wizS4MirrorLbl') }),
            makeSwitch(Boolean(cfg?.knowledge?.mirrorEnabled), async (v) => {
              if (typeof adapter.kbMirror === 'function') {
                await adapter.kbMirror({ targetDir: cfg?.knowledge?.mirrorDir || '.crossmem-kb', autoMirror: v });
                showToast(t('saved'));
                await loadOverview(true);
              }
            }),
          ),
        );
      } else {
        const curProv = String(effChronicle.provider || 'off');
        const routingOn = Boolean(effChronicle.routing?.enabled);
        const cliSummary = enabledClis.length ? enabledClis.map((x) => x.toUpperCase()).join(' + ') : 'CLI';
        const humanEngine = routingOn
          ? t('wizS3PresetTandem', { cli: cliSummary })
          : curProv === 'byok-gemini'
            ? t('wizS3PresetGemini')
            : curProv === 'ollama'
              ? t('wizS3PresetOllama')
              : curProv === 'off'
                ? t('wizS3PresetAgent')
                : curProv;
        const langMeta = UI_LANGS.find((l) => l.code === state.lang);
        const kbCount = (Array.isArray(cfg?.knowledge?.dirs) ? cfg.knowledge.dirs.length : 0)
          + Object.values(cfg?.knowledge?.projectDirs || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:15px;color:var(--cm-emerald);', text: `✓ ${t('wizS5Title')}` }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizS5Sub') }),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${t('wizSumScope')}: ${targetScopeSummary}` }),
            el('div', { text: `✓ ${t('wizSumLang')}: ${langMeta ? langMeta.native : state.lang.toUpperCase()} · ${overlayOn ? t('wizModeFull') : t('wizModeMinimal')}` }),
            el('div', { text: `✓ ${t('wizSumEngine')}: ${humanEngine}` }),
            el('div', { text: t('wizSumAutoMem') + ' · ' + autoLabel(targetIde, (targetIde === 'codex' || targetIde === 'all') && Boolean(getAppInfo('codex').detected || getAppInfo('codex').desktopDetected), effChronicle.injectMode !== 'on_demand') }),
            el('div', { text: `✓ ${t('wizSumVec')}: ${vecOn ? (vecModel === 'gemma-2' ? t('wizS3VecSmart') : t('wizS3VecFast')) : t('disable')}` }),
            el('div', { text: `✓ ${t('wizSumKb')}: ${kbCount}` }),
            el('div', { style: 'padding-top:6px;border-top:1px solid var(--cm-border);color:var(--cm-muted);font-size:11.6px;display:flex;flex-direction:column;gap:4px;' },
              el('strong', { style: 'color:var(--cm-fg);font-size:12px;', text: t('wizSumHow') }),
              el('span', { text: `• ${t('wizSumChatCmd')}` }),
              el('span', { text: `• ${t('wizSumBrowser')}` }),
            ),
          ),
          buildWizardPermissionsBox(),
        );
      }

      const footRight = el('div', { class: 'cm-row' });
      if (step < totalSteps) {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn', text: t('prefLater'), onclick: () => finishWizard(true) }),
          el('button', { type: 'button', class: 'cm-btn primary', text: `${t('wizNext')} →`, onclick: () => { state.wizardStep = step + 1; render(); } }),
        );
      } else {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'wiz-finish', text: `✓ ${t('wizFinish')}`, onclick: () => void finishWizard() }),
        );
      }
      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
          step > 1
            ? el('button', { type: 'button', class: 'cm-btn', text: `← ${t('wizBack')}`, onclick: () => { state.wizardStep = step - 1; render(); } })
            : el('span', {}),
          footRight,
        ),
      );
      return wrap;
    }
