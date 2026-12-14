    function renderChatSettingsView() {
      const ov = state.overview;
      if (!ov || !ov.ok) {
        return el('div', { class: 'cm-card', 'data-view': 'chat-settings', style: 'max-width:640px;margin:0 auto;padding:18px;text-align:center;' },
          el('div', { class: 'cm-muted', text: t('chatSetLoading') }),
        );
      }
      const ch = state.chronicle || {};
      const cfg = ov.config || {};
      const recent = Array.isArray(ov.recentSessions) ? ov.recentSessions : [];
      const curSid = String(state.sessionUid || ov.activeSession?.sessionUid || recent[0]?.session_uid || '').trim();
      const curSessObj = recent.find((r) => r.session_uid === curSid) || null;
      const curIdeKey = String(curSessObj?.source || ov.activeSession?.source || state.hostSource || 'agy').toLowerCase();
      const curIdeLabel = curIdeKey === 'codex'
        ? 'Codex'
        : (curIdeKey === 'opencode' ? 'OpenCode' : (curIdeKey === 'claude' ? 'Claude Code' : (curIdeKey === 'kiro' ? 'Kiro' : 'AntiGravity')));
      const curPk = String(state.projectKey || curSessObj?.project_key || ch.activeProjectKey || ov.activeSession?.projectKey || 'global-unassigned').trim();
      const pol = ch.memoryPolicy || {};
      const isIso = Boolean(pol.isChatIsolated);
      const ideProfCh = (cfg.profiles && cfg.profiles[curIdeKey]?.chronicle) || {};
      const injectMode = String(ideProfCh.injectMode || cfg?.chronicle?.injectMode || 'on_demand');
      const allProjects = Array.isArray(ch.projects) && ch.projects.length ? ch.projects : (Array.isArray(ov.projects) ? ov.projects : []);
      const curProjLabel = curPk === 'global-unassigned'
        ? t('noWs')
        : (allProjects.find((p) => p.projectKey === curPk)?.label || curSessObj?.project_label || curPk);

      const totalSteps = 4;
      const step = Math.max(1, Math.min(totalSteps, Number(state.chatSetStep || 1)));

      const pushNodes = (parent, ...nodes) => {
        for (const n of nodes) {
          if (n !== null && n !== undefined && n !== false) parent.append(n);
        }
      };

      const makeOptCard = ({ active, title, sub, badge, onclick }) => el('button', {
        type: 'button',
        class: 'cm-wiz-opt' + (active ? ' active' : ''),
        'aria-pressed': String(Boolean(active)),
        onclick,
      },
        el('span', { class: 'cm-wiz-radio', 'aria-hidden': 'true' }),
        el('span', { class: 'cm-wiz-opt-body' },
          el('span', { class: 'cm-wiz-opt-title' },
            el('span', { text: title }),
            badge ? el('span', { class: 'cm-mod-req ok', text: badge }) : null,
          ),
          sub ? el('span', { class: 'cm-wiz-opt-sub', text: sub }) : null,
        ),
      );

      const wrap = el('div', { class: 'cm-card', 'data-view': 'chat-settings', 'data-chat-step': String(step), style: 'max-width:640px;margin:0 auto;padding:15px 17px;gap:12px;' });
      const stripQ = (s) => String(s || '').replace(/[?:：]+$/, '').trim();
      const modeHuman = injectMode === 'every_turn'
        ? t('chatSetModeEveryTitle')
        : (injectMode === 'session_start' ? t('chatSetModeStartTitle') : t('chatSetModeRecTitle'));
      const chatTitleStr = (curSessObj?.title || ov.activeSession?.title || curSid || '—').slice(0, 64);

      if (state.chatSetDone) {
        pushNodes(wrap,
          el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding:6px 0;' },
            el('strong', { style: 'font-size:17px;color:var(--cm-emerald);', text: `✓ ${t('chatSetDoneThankYou')}` }),
            el('div', { class: 'cm-muted', style: 'font-size:12.4px;line-height:1.48;', text: t('chatSetStep4Sub') }),
          ),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${stripQ(t('chatSetPicker'))}: [${curIdeLabel}] ${chatTitleStr}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetScopeLbl'))}: ${isIso ? t('chatSetScopeIsoTitle') : `${t('chatSetScopeProjTitle')} (${curProjLabel})`}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetModeLbl'))}: ${modeHuman}` }),
          ),
          state.closeTabBlocked
            ? el('div', { class: 'cm-info-callout', text: t('wizDoneCloseHint') })
            : null,
          el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
            el('div', { class: 'cm-row', style: 'gap:6px;' },
              el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'chatset-restart',
                text: `↺ ${t('chatSetDoneEditAgain')}`,
                onclick: () => { state.chatSetDone = false; state.chatSetStep = 1; state.closeTabBlocked = false; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-btn sm',
                text: `🚀 ${t('wizOpenBtn')}`,
                onclick: () => { state.chatSetDone = false; state.wizardDone = false; state.wizardStep = 1; state.view = 'wizard'; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-link-btn muted',
                text: `${t('wizDoneOpenPanel')} →`,
                onclick: () => { state.chatSetDone = false; state.view = 'chronicle'; render(); void loadChronicle(true); },
              }),
            ),
            el('button', {
              type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'chatset-close-tab',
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
        el('div', { class: 'cm-panel-head', style: 'align-items:flex-start;flex-wrap:nowrap;gap:10px;' },
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:15.5px;color:var(--cm-fg);', text: `💬 ${t('chatSetTitle')}` }),
            el('span', { class: 'cm-muted', text: t('wizStepOf', { cur: step, total: totalSteps }) }),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'flex-shrink:0;',
            text: `✕ ${t('wizClose')}`,
            onclick: () => {
              if (opts.standaloneBrowser) { state.chatSetDone = true; state.closeTabBlocked = false; render(); }
              else { state.view = 'chronicle'; render(); }
            },
          }),
        ),
        el('div', { style: 'display:flex;gap:6px;' },
          ...[1, 2, 3, 4].map((n) => el('button', {
            type: 'button',
            style: `flex:1;height:5px;border:none;border-radius:999px;cursor:pointer;padding:0;background:${n <= step ? 'var(--cm-emerald, #10b981)' : 'var(--cm-border)'};opacity:${n === step ? '1' : (n < step ? '0.65' : '0.45')};`,
            title: t('wizStepOf', { cur: n, total: totalSteps }),
            onclick: () => { state.chatSetStep = n; render(); },
          })),
        ),
        el('div', { class: 'cm-live-banner' },
          el('span', { class: 'cm-dot-sm ok', style: 'margin-top:4px;' }),
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:11.8px;color:var(--cm-emerald);', text: t('wizLiveBadge') }),
            el('span', { style: 'font-size:11.2px;color:var(--cm-muted);', text: t('chatSetSub') }),
          ),
        ),
      );

      if (step === 1) {
        const sessSelect = el('select', {
          class: 'cm-select',
          onchange: async (e) => {
            state.sessionUid = String(e.target.value || '');
            state.chatSetWantProject = false;
            const match = recent.find((r) => r.session_uid === state.sessionUid);
            if (opts.allowSessionPicker && match?.source) state.hostSource = match.source;
            state.projectKey = match?.project_key || 'global-unassigned';
            resetCompactSession(state.sessionUid);
            render();
            await Promise.all([loadOverview(true), loadChronicle(false)]);
          },
        });
        if (recent.length) {
          for (const s of recent.slice(0, 35)) {
            sessSelect.append(el('option', {
              value: s.session_uid,
              selected: s.session_uid === curSid,
              text: `[${String(s.source || '').toUpperCase()}] ${(s.title || s.session_uid).slice(0, 58)}${s.project_label ? ` · ${s.project_label}` : ''}`,
            }));
          }
        } else {
          sessSelect.append(el('option', { value: curSid, text: curSid || t('noWs') }));
        }
        const boundFromUrl = Boolean(opts.initialSessionUid && curSid === opts.initialSessionUid);
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep1Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: boundFromUrl ? t('chatSetBoundFromCmd', { ide: curIdeLabel }) : t('chatSetStep1Hint') }),
          sessSelect,
          el('div', { class: 'cm-drawer-box', style: 'font-size:12px;' },
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetMetaIde') }),
              el('span', { class: 'cm-mod-req ok', text: curIdeLabel }),
            ),
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetProjLbl') }),
              el('strong', { text: curProjLabel }),
            ),
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetMetaTurns') }),
              el('span', { text: String(curSessObj?.turn_count || ov.activeSession?.turnCount || 0) }),
            ),
          ),
        );
      } else if (step === 2) {
        const isProjectless = !curPk || curPk === 'global-unassigned';
        const showProjPicker = !isIso || state.chatSetWantProject;
        const projSelect = el('select', {
          class: 'cm-select',
          'data-chatset-proj-select': '1',
          onchange: async (e) => {
            if (!curSid) return;
            const targetProjectKey = String(e.target.value || 'global-unassigned');
            await adapter.assignProject({ sessionUid: curSid, targetProjectKey });
            state.projectKey = targetProjectKey;
            if (targetProjectKey && targetProjectKey !== 'global-unassigned') {
              await adapter.savePolicy({ projectKey: targetProjectKey, sessionUid: curSid, scope: 'project' });
              state.chatSetWantProject = false;
            }
            showToast(t('saved'));
            await loadOverview(true);
            await loadChronicle(true);
          },
        });
        projSelect.append(el('option', { value: 'global-unassigned', selected: curPk === 'global-unassigned', text: t('chatSetPickProjectPh') }));
        for (const pr of allProjects) {
          if (!pr?.projectKey || pr.projectKey === 'global-unassigned') continue;
          projSelect.append(el('option', {
            value: pr.projectKey,
            selected: pr.projectKey === curPk,
            text: pr.label || pr.projectKey,
          }));
        }
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep2Title') }),
          makeOptCard({
            active: !isIso || state.chatSetWantProject,
            title: t('chatSetScopeProjTitle'),
            sub: t('chatSetScopeProjSub'),
            badge: t('chatSetBadgeRec'),
            onclick: async () => {
              if (isProjectless) {
                state.chatSetWantProject = true;
                render();
                return;
              }
              state.chatSetWantProject = false;
              await adapter.savePolicy({ projectKey: curPk, sessionUid: curSid, scope: 'project' });
              showToast(t('saved'));
              await loadChronicle(true);
            },
          }),
          makeOptCard({
            active: isIso && !state.chatSetWantProject,
            title: t('chatSetScopeIsoTitle'),
            sub: t('chatSetScopeIsoSub'),
            onclick: async () => {
              state.chatSetWantProject = false;
              await adapter.savePolicy({ projectKey: curPk, sessionUid: curSid, scope: 'chat' });
              showToast(t('saved'));
              await loadChronicle(true);
            },
          }),
          showProjPicker
            ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--cm-border);' },
                isProjectless
                  ? el('div', { class: 'cm-warn-callout', style: 'padding:8px 10px;font-size:11.4px;', text: `💡 ${t('chatSetNeedProjectHint')}` })
                  : null,
                el('label', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);', text: t('chatSetProjLbl') }),
                projSelect,
              )
            : null,
        );
      } else if (step === 3) {
        const setMode = async (mk) => {
          if (curIdeKey === 'codex' && mk !== 'on_demand') {
            await enableMemory('codex', { injectMode: mk, recordEnabled: true });
            return;
          }
          await adapter.saveConfig({ targetIde: curIdeKey, injectMode: mk, recordEnabled: true });
          if (curIdeKey === 'codex') void verifyCodex(true);
          showToast(t('saved'));
          await loadOverview(true);
        };
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep3Title') }),
          el('div', { class: 'cm-muted', style: 'font-size:11.4px;', text: t('chatSetModeIdeNote', { ide: curIdeLabel }) }),
          curIdeKey === 'codex' && state.memoryFallback ? el('div', { class: 'cm-muted', text: t('autoFallback') }) : null,
          makeOptCard({
            active: injectMode === 'every_turn',
            title: t('chatSetModeEveryTitle'),
            sub: t('chatSetModeEverySub'),
            badge: t('chatSetBadgeRec'),
            onclick: () => void setMode('every_turn'),
          }),
          makeOptCard({
            active: injectMode === 'session_start',
            title: t('chatSetModeStartTitle'),
            sub: t('chatSetModeStartSub'),
            onclick: () => void setMode('session_start'),
          }),
          makeOptCard({
            active: injectMode === 'on_demand',
            title: t('chatSetModeRecTitle'),
            sub: t('chatSetModeRecSub'),
            onclick: () => void setMode('on_demand'),
          }),
        );
      } else {
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:15px;color:var(--cm-emerald);', text: `✓ ${t('chatSetStep4Title')}` }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('chatSetStep4Sub') }),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${stripQ(t('chatSetPicker'))}: [${curIdeLabel}] ${chatTitleStr}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetScopeLbl'))}: ${isIso ? t('chatSetScopeIsoTitle') : `${t('chatSetScopeProjTitle')} (${curProjLabel})`}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetModeLbl'))}: ${modeHuman}` }),
          ),
          el('div', { class: 'cm-row', style: 'gap:8px;' },
            el('button', {
              type: 'button', class: 'cm-btn sm',
              text: `✂ ${t('tabCompact')}`,
              onclick: () => { resetCompactSession(curSid); state.view = 'compact'; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm',
              text: `🚀 ${t('wizOpenBtn')}`,
              onclick: () => { state.wizardStep = 1; state.wizardDone = false; state.view = 'wizard'; render(); },
            }),
          ),
        );
      }

      const footRight = el('div', { class: 'cm-row' });
      if (step < totalSteps) {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn primary', 'data-action': 'chatset-next', text: `${t('wizNext')} →`, onclick: () => { state.chatSetStep = step + 1; render(); } }),
        );
      } else {
        pushNodes(footRight,
          el('button', {
            type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'chatset-done',
            text: `✓ ${t('chatSetDoneBtn')}`,
            onclick: () => {
              if (opts.standaloneBrowser) {
                state.chatSetDone = true;
                state.closeTabBlocked = false;
                render();
              } else {
                state.view = 'chronicle';
                render();
                void loadChronicle(true);
              }
            },
          }),
        );
      }
      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
          step > 1
            ? el('button', { type: 'button', class: 'cm-btn', 'data-action': 'chatset-back', text: `← ${t('wizBack')}`, onclick: () => { state.chatSetStep = step - 1; render(); } })
            : el('span', {}),
          footRight,
        ),
      );
      return wrap;
    }
