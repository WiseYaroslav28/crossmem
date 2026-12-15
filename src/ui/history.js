// Project history. Never start model calls on open or when switching projects.
    // Each draft belongs to the current project, chat and specific server job.
    function historyButton(ch, session, projectKey) {
      if (!adapter.historySync || projectKey === 'global-unassigned' || !projectKey || projectKey === 'all') return null;
      return el('button', {
        class: 'cm-btn sm', type: 'button', 'data-pm-action': 'history', text: t('hsOpen'),
        disabled: state.pm.busy || state.chronicleLoading || state.switchingChat,
        onclick: () => {
          state.chrDrawer = 'history';
          const h = state.pm.history ||= {
            session, projectKey, period: 'all', maxSessions: 0, decisions: Object.create(null),
            hostSource: ch.memoryPolicy?.hostSource || state.hostSource || 'agy',
          };
          h.maxSessions = 0;
          if (h.busy) { render(); return; }
          void historyCall(h, h.job?.jobId && h.job.status !== 'applied' ? 'status' : 'scan');
        },
      });
    }

    async function startQuickHistorySync(ch, session, projectKey, maxSessions = 5) {
      if (!adapter.historySync || !projectKey || projectKey === 'global-unassigned' || projectKey === 'all') return;
      state.chrDrawer = 'history';
      const h = state.pm.history = {
        session, projectKey, period: 'all', maxSessions: Math.max(1, Number(maxSessions) || 5),
        decisions: Object.create(null),
        hostSource: ch.memoryPolicy?.hostSource || state.hostSource || 'agy',
      };
      await historyCall(h, 'scan');
      if (state.pm?.history === h && h.scan?.ok && h.scan.sessionCount > 0 && h.scan.providerReady && !h.job) {
        await historyCall(h, 'start');
      }
    }

    async function historyCall(h, op, extra = {}) {
      if (!h || !adapter.historySync || h.busy || disposed) return;
      const session = state.overview?.activeSession;
      const uid = session?.projectKey && session.projectKey !== h.projectKey ? undefined : h.session || undefined;
      const current = () => !disposed && state.pm?.history === h && (state.sessionUid || '') === h.session;
      if (!current()) return;
      h.error = ''; h.busy = true; h.confirm = false;
      if (op === 'scan') h.scan = null;
      render();
      try {
        const result = await adapter.historySync({
          op, sessionUid: uid, hostSource: h.hostSource, projectKey: h.projectKey,
          period: h.period, mode: 'merge',
          ...(h.maxSessions > 0 ? { maxSessions: h.maxSessions } : {}),
          ...(op !== 'scan' && h.job?.jobId ? { jobId: h.job.jobId } : {}),
          ...(op === 'start' ? { model: h.scan?.model || h.job?.model, connectionId: h.scan?.connectionId, lang: state.lang } : {}),
          ...extra,
        });
        if (!current()) return;
        if (!result?.ok) throw Error(result?.error || t('error'));
        const job = op === 'scan' ? result.resumableState : result.state;
        if (job?.projectKey && job.projectKey !== h.projectKey) throw Error(t('pmConflict'));
        if (op === 'scan') h.scan = result;
        if (h.job?.jobId !== job?.jobId) h.decisions = Object.create(null);
        h.job = op === 'cancel' || (op === 'scan' && ['cancelled', 'applied'].includes(job?.status)) ? null : job;
        if (op === 'apply') {
          h.job = { ...job, status: 'applied' };
          await loadChronicle(true);
        }
      } catch (error) {
        h.error = error.message || String(error);
      } finally {
        h.busy = false;
        if (current() && state.view === 'chronicle' && state.chrDrawer === 'history') {
          render();
          if (h.pending) historyUpdated();
        }
      }
    }

    function historyUpdated() {
      const h = state.pm?.history;
      if (!h || state.view !== 'chronicle' || state.chrDrawer !== 'history') return;
      h.pending = !!h.busy;
      if (!h.busy && h.job?.jobId && !['applied','review_ready','cancelled'].includes(h.job.status)) {
        void historyCall(h, 'status');
      }
    }

    function historyPanel(ch, session, projectKey) {
      const h = state.pm?.history;
      const back = () => { state.chrDrawer = ''; render(); root.querySelector('[data-pm-action="history"]')?.focus(); };
      const panel = el('div', { class: 'cm-panel cm-memory', 'data-view': 'chronicle', 'data-pm-drawer': 'history',
        onkeydown: e => {
          if (e.key === 'Escape' && !e.defaultPrevented) {
            e.preventDefault(); e.stopPropagation(); back();
          }
        },
      });
      const line = (...children) => el('div', { class: 'cm-pm-bar' }, ...children);
      const label = (text, strong = false) => el(strong ? 'strong' : 'span', { text, class: strong ? '' : 'cm-muted' });
      const button = (id, text, onclick, disabled = false, primary = false) => el('button', {
        class: 'cm-btn sm' + (primary ? ' primary' : ''), type: 'button', text, onclick,
        'data-history': id, disabled: h?.busy || disabled,
      });
      panel.append(el('div', { class: 'cm-pm-bar cm-pm-topline' },
        el('button', {
          type: 'button', class: 'cm-icon-btn ghost', 'data-history': 'back',
          'aria-label': t('wizBack'), title: t('wizBack'), text: '←', onclick: back,
        }),
        el('div', { class: 'cm-pm-grow' }, el('strong', { class: 'cm-panel-title', text: t('hsOpen') }),
          label(ch.filterProjectLabel || ch.activeProjectLabel || projectKey)),
        typeof opts.onClose === 'function' ? el('button', {
          type: 'button', class: 'cm-icon-btn ghost',
          'aria-label': t('wizClose'), title: t('wizClose'), text: '✕', onclick: () => opts.onClose(),
        }) : null));
      if (!h || h.projectKey !== projectKey || h.session !== session) return panel;
      const s = h.scan, j = h.job;
      const select = (pairs, value, onchange, attrs = {}) => el('select', {
        class: 'cm-select', onchange: e => onchange(e.target.value), disabled: h.busy, ...attrs,
      }, pairs.map(([id, key]) => el('option', { value: id, text: t(key), selected: value === id })));
      if (h.error) panel.append(el('div', { class: 'cm-pm-notice', role: 'alert', text: h.error }));
      if (h.busy) panel.append(el('div', { role: 'status', text: t('loading') }));
      if (!j) {
        panel.append(label(t('hsLocal')), el('div', { class: 'cm-hs-period' }, label(t('hsPeriod'), true),
          select([['30d','hsDays30'],['90d','hsDays90'],['all','hsAll']], h.period, value => {
            h.period = value; void historyCall(h, 'scan');
          }, { 'aria-label': t('hsPeriod'), 'data-history': 'period' }),
          button('scan', t('hsEstimate'), () => void historyCall(h, 'scan'))));
        if (s) {
          panel.append(el('div', { class: 'cm-pm-strip cm-pm-block' },
            line(label(s.scope === 'chat' ? t('pmFromChat') : t('scopeProject'), true), label(s.modelLabel || s.model || '—', true)),
            ...[['hsChats', s.sessionCount], ['hsMessages', s.turnCount], ['hsRequests', s.estimatedRequests]]
              .map(([key,n]) => line(label(t(key)), label(String(n ?? '—'), true))),
            el('div', { class: 'cm-pm-meta-row' }, ...Object.entries(s.bySource || {}).map(([k,v]) =>
              el('span', { class: 'cm-pm-source-tag', 'data-ide': k,
                text: (srcBadgeText(k) || k) + ' · ' + (v.sessions ?? v.sessionCount ?? v) })))));
          if (!s.sessionCount) panel.append(label(t('hsEmpty')));
          else if (!s.providerReady) panel.append(button('setup', t('hsSetup'), () => {
            state.view = 'settings'; state.settingsTab = 'models'; render();
          }));
          else panel.append(label(t('hsSend')), button('start', t('hsStart'), () => void historyCall(h, 'start'), false, true));
        }
        return panel;
      }
      if (j.status === 'applied') {
        panel.append(el('div', { role: 'status', class: 'cm-pm-notice', text: t('hsDone') }));
        return panel;
      }
      const review = j.status === 'review_ready';
      const paused = j.status === 'paused';
      panel.append(line(label(t(review ? 'hsReview' : paused ? 'hsPaused' : 'hsRunning'), true), label(j.modelLabel || j.model || '')),
        el('progress', { max: '100', value: j.percent || 0, class: 'cm-hs-progress', 'aria-label': t('hsRunning') }),
        line(label([j.completedChunks || 0, j.totalChunks || 0].join(' / ')), label((j.percent || 0) + '%', true)));
      if (j.error) panel.append(el('div', { role: 'alert', text: j.error }));
      const discard = button('cancel', t(h.confirm ? 'hsConfirm' : 'hsDiscard'), () => {
        if (!h.confirm) { h.confirm = true; render(); }
        else void historyCall(h, 'cancel');
      });
      if (!review) {
        panel.append(line(button('refresh', t('refresh'), () => void historyCall(h, 'status')),
          j.status === 'error' ? null : paused ? button('resume', t('hsResume'), () => void historyCall(h, 'start', { resume: true }))
            : button('pause', t('hsPause'), () => void historyCall(h, 'pause')), discard));
        return panel;
      }
      const drafts = j.draftItems || [];
      if (!drafts.length) panel.append(label(t('hsNoItems')));
      for (const d of drafts) {
        const v = h.decisions[d.id] ||= {
          title: d.title, layer2Summary: d.layer2Summary, kind: d.kind,
          action: d.state?.endsWith('_archived') ? 'archive' : 'keep',
        };
        panel.append(el('div', { class: 'cm-pm-strip cm-pm-block', 'data-history-draft': d.id },
          d.sourceChats?.length ? label(t('pmOrigin') + ' · ' + d.sourceChats.join(' · ')) : null,
          el('label', { class: 'cm-pm-field' }, label(t('pmTitle'), true),
            el('input', { class: 'cm-input', value: v.title, disabled: h.busy,
              oninput: e => { v.title = e.target.value; } })),
          el('label', { class: 'cm-pm-field' }, label(t('summary'), true),
            el('textarea', { class: 'cm-textarea', rows: 3, value: v.layer2Summary || '', disabled: h.busy,
              oninput: e => { v.layer2Summary = e.target.value; } })),
          ...(d.canonFacts || []).map(f => label('• ' + (f.text || f))),
          el('div', { class: 'cm-pm-properties' },
            select([['topic','pmTopic'],['decision','pmDecision'],['fact','pmFact'],['exploration','pmResearch']],
              v.kind, value => { v.kind = value; }, { 'aria-label': t('pmKind'), 'data-history-kind': d.id }),
            select([['keep','hsKeep'],['archive','hsArchive'],['drop','hsDrop']], v.action, value => { v.action = value; },
              { 'aria-label': d.title, 'data-history-item': d.id }))));
      }
      panel.append(el('div', { class: 'cm-pm-bar cm-pm-foot' }, discard, button('apply', t('hsApply'), () => {
        void historyCall(h, 'apply', { decisions: h.decisions });
      }, !drafts.length, true)));
      return panel;
    }
