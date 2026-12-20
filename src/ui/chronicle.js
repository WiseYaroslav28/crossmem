    /* ========================================================================
     * Project Memory. View filters are independent of the chat's read/write policy.
     * ======================================================================== */
    function lastProcessingForChat() {
      const ch = state.chronicle;
      const receipt = ch?.lastProcessing;
      const project = state.projectKey || ch?.activeProjectKey || ch?.filterProjectKey;
      if (!receipt || state.switchingChat || !state.sessionUid || receipt.sessionUid !== state.sessionUid
          || !project || receipt.projectKey !== project || (ch?.activeProjectKey && ch.activeProjectKey !== project)
          || !['ok', 'skipped', 'pending', 'running', 'failed'].includes(receipt.status)) return null;
      return receipt;
    }

    function renderProcessingStatus(receipt, open) {
      if (!receipt) return null;
      const { status, ts, durationMs } = receipt;
      const heading = t(({ ok: 'pmProcessed', skipped: 'pmSkipped', pending: 'pmQueued',
        running: 'pmRunning', failed: 'pmFailed' })[status]);
      const date = ts && !isNaN(new Date(ts).getTime()) && new Date(ts);
      const waiting = status === 'running' || status === 'pending';
      const duration = !waiting && Number.isFinite(durationMs) && durationMs >= 0 && new Intl.NumberFormat(state.lang || undefined, {
        style: 'unit', unit: durationMs < 1000 ? 'millisecond' : 'second', unitDisplay: 'short', maximumFractionDigits: 1,
      }).format(durationMs < 1000 ? durationMs : durationMs / 1000);
      const counts = [['topics','pmTopicCount'], ['created','pmNewCards'], ['updated','pmUpdatedCards'], ['facts','pmChangedFacts']]
        .filter(([field]) => Number.isFinite(receipt[field]) && receipt[field] >= 0);
      const canOpen = open && receipt.changes?.some(v => v.topicId);
      return el('div', { class: 'cm-pm-process', 'data-pm-processing': status },
        el('div', { class: 'cm-pm-result', role: 'status' },
          el('strong', { text: heading }),
          el('span', { class: 'cm-muted', title: date ? date.toLocaleString(state.lang || undefined) : '',
            text: [date && date.toLocaleString(state.lang || undefined, {
              ...(date.toDateString() === new Date().toDateString() ? {} : { day: 'numeric', month: 'short' }),
              hour: '2-digit', minute: '2-digit',
            }), duration].filter(Boolean).join(' · ') })),
        status === 'ok' && counts.length ? el('div', { class: 'cm-pm-stats' },
          ...counts.map(([field, label]) => el('span', { 'data-pm-stat': field }, t(label), ' ', el('b', { text: receipt[field] })))) : null,
        canOpen ? el('button', { type: 'button', class: 'cm-link-btn', 'data-pm-action': 'changes',
          onclick: open, text: t('pmViewChanges') + ' →' }) : null);
    }

    function renderChronicleView() {
      const ov = state.overview || {};
      const ch = state.chronicle || {};
      const cfgCh = ov.config?.chronicle || {};
      const provMode = String(cfgCh.provider || ov.provider?.mode || 'off');
      const recEnabled = cfgCh.recordEnabled !== false;
      const injMode = String(cfgCh.injectMode || 'on_demand');
      const waitFresh = Boolean(cfgCh.waitForFreshMemory);
      const decGate = cfgCh.decisionGate !== false;

      const activePk = String(ch.activeProjectKey || ch.filterProjectKey || state.projectKey || 'global-unassigned');
      const memPol = ch.memoryPolicy || {
        scope: activePk === 'global-unassigned' ? 'chat' : 'project',
        isChatIsolated: activePk === 'global-unassigned',
        isProjectless: activePk === 'global-unassigned',
        hostSource: state.hostSource || 'agy',
        includeExternal: true,
        availableExternalSources: ['agy', 'codex', 'claude', 'opencode', 'kiro'].filter((x) => x !== (state.hostSource || 'agy')),
        externalSources: ['agy', 'codex', 'claude', 'opencode', 'kiro'].filter((x) => x !== (state.hostSource || 'agy')),
      };
      const isProjectless = Boolean(memPol.isProjectless || activePk === 'global-unassigned');
      const branchCardsCount = Number(ch.branchCardsCount || 0);
      const counts = ch.counts || { plane1: 0, plane2: 0, plane3: 0, archive: 0 };

      // Codex already reports the verified state separately. A configured
      // injection preference alone isn't proof the native hooks can run.
      const hook = state.hostSource === 'codex' ? state.codexHookVerify : null;
      const verified = hook?.wantAutoInject && hook.state === 'active_verified';
      const waiting = hook?.wantAutoInject && hook.state === 'trusted_unverified';
      const paused = !recEnabled || (provMode === 'off' && !ov.hasAiProvider && !cfgCh.routing?.enabled);
      const automatic = !paused && injMode !== 'on_demand' && (state.hostSource !== 'codex' || verified);
      const statusBadgeLabel = paused ? t('modePause') : automatic ? t('pmAuto') : t('modeRecOnly');

      const session = state.sessionUid || '';
      const key = JSON.stringify([activePk, session, state.hostSource]);
      if (state.pm?.key !== key) {
        clearTimeout(state.pm?.searchTimer);
        if (state.pm) {
          state.openCardId = '';
          state.chrDrawer = '';
        }
        state.pm = { key, query: state.chrViewQuery || '' };
      }
      const pm = state.pm;
      const current = () => !disposed && state.pm === pm && session === (state.sessionUid || '');
      const host = memPol.hostSource || state.hostSource || 'agy';
      const sources = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude', opencode: 'OpenCode', kiro: 'Kiro' };
      const project = isProjectless ? t('noWs') : String(ch.filterProjectLabel || ch.activeProjectLabel || activePk);
      const planes = ['plane1', 'plane2', 'plane3', 'archive'];
      const names = { plane1: t('p1'), plane2: t('p2'), plane3: t('p3'), archive: t('arch'), pinned: t('pmPinned') };
      const statuses = { plane1: 'foreground_active', plane2: 'parked_needs_return', plane3: 'deferred_backlog', archive: 'completed_archived' };
      const drawer = state.chrDrawer;
      if (drawer === 'history') return historyPanel(ch, session, activePk);
      const panel = el('div', { class: 'cm-panel cm-memory', 'data-view': 'chronicle', 'data-pm-drawer': drawer || undefined,
        onkeydown: e => {
          if (e.key === 'Escape' && drawer && !e.defaultPrevented) {
            e.preventDefault(); e.stopPropagation(); back();
          }
        },
      });
      const btn = (label, click, attrs = {}, ...children) => el('button', {
        type: 'button', class: 'cm-btn sm', onclick: click, ...attrs,
      }, ...children, label ? el('span', { text: label }) : null);
      const action = (id, label, click, attrs = {}, ...children) =>
        btn(label, click, { 'data-pm-action': id, ...attrs }, ...children);
      const cardPlanes = new Map();
      const allCards = planes.flatMap(id => (ch[id] || []).filter(c => {
        if ((c.scopeSessionUid && c.scopeSessionUid !== session) || cardPlanes.has(c.topicId)) return false;
        cardPlanes.set(c.topicId, id);
        return true;
      }));
      const visible = c => c && (!c.scopeSessionUid || c.scopeSessionUid === session);
      const selected = visible(ch.selectedCard) && ch.selectedCard.topicId === state.openCardId
        ? ch.selectedCard : allCards.find(c => c.topicId === state.openCardId);
      const card = selected || pm.card;
      const kinds = {
        decision: t('pmDecision'), rule: t('pmRule'), task: t('pmTask'), fact: t('pmFact'),
        topic: t('pmTopic'), exploration: t('pmResearch'), handoff: t('pmHandoff'),
      };
      const kindOf = c => c.kind !== 'handoff' && ['rule', 'task'].includes(c.moduleTag) ? c.moduleTag : c.kind;
      const source = c => {
        const id = c.lastSource || c.source;
        const uidSource = (c.lastSessionUid || c.scopeSessionUid || '').split(':')[0];
        return sources[id] || !sources[uidSource] ? id : uidSource;
      };
      const sourceName = id => id === 'user' ? t('pmAuthorUser') : sources[id] || srcBadgeText(id) || t('pmUnknown');
      const stamp = raw => raw && !isNaN(new Date(raw).getTime()) ? new Date(raw).toLocaleString(state.lang || undefined) : '';
      const resolvedDefect = d => d.status === 'resolved' || d.status === 'closed';
      const planeOf = c => cardPlanes.get(c.topicId) || c.plane || pm.cardPlane;
      const tags = c => el('span', { class: 'cm-pm-meta-row' },
        el('span', { class: 'cm-pm-source-tag', 'data-ide': source(c), text: sourceName(source(c)) }),
        c.lastSource === 'user' && sources[source(c)] ? el('span', { text: t('pmAuthorUser') }) : null,
        c.scopeSessionUid || c.projectKey === 'global-unassigned' ? el('span', { class: 'is-private', text: t('pmPrivate') })
          : el('span', { text: c.projectKey !== activePk && c.projectLabel && c.projectLabel !== project ? c.projectLabel : t('pmProject') }),
        kinds[kindOf(c)] ? el('span', { text: kinds[kindOf(c)] }) : null,
        c.state === 'active_defect_subtask' ? el('span', { class: 'is-bug', text: t('pmBug') }) : null,
        c.layer3?.historicCheckpoint ? el('span', { text: t('pmHistoric') }) : null,
        (state.chrViewPinned || state.plane === 'all') ? el('span', { text: names[planeOf(c)] }) : null,
        !drawer && (c.factCount ?? c.layer3?.canonFacts?.length) ? el('span', { text: t('facts') + ' · ' + (c.factCount ?? c.layer3.canonFacts.length) }) : null,
        !drawer && c.links?.length ? el('span', { text: t('pmRelated') + ' · ' + c.links.length }) : null,
        c.conflictCount ? el('span', { text: '⚠ ' + c.conflictCount }) : null,
      );
      const focusLater = (selector, id) => {
        queueMicrotask(() => {
          if (!current()) return;
          const node = id ? [...root.querySelectorAll(selector)].find(n => n.dataset.pmOpen === id || n.dataset.pmPin === id)
            : root.querySelector(selector);
          node?.focus();
        });
      };
      function navigate(next) {
        if (pm.busy) return;
        pm.error = '';
        pm.notice = '';
        state.chrDrawer = next;
        render();
        if (next) focusLater(next === 'delete' ? '[data-pm-action="cancel"]' : '[data-pm-action="back"]');
      }
      function back() {
        if (pm.busy) return;
        if (drawer === 'excerpt') {
          const index = pm.reading?.index;
          pm.reading = null;
          pm.reopenSource = index;
          navigate('detail');
          focusLater('[data-pm-anchor="' + index + '"]');
          return;
        }
        if (drawer === 'changes' && state.processingFromDiagnostics) {
          state.processingFromDiagnostics = false;
          state.chrDrawer = '';
          controller.setView('settings', { settingsTab: 'maintenance' });
          return;
        }
        if (drawer === 'delete' || (drawer === 'edit' && !pm.quick)) {
          pm.draft = pm.target = null;
          navigate('detail');
          return;
        }
        if (drawer === 'detail' && pm.trail?.length) {
          const parent = pm.trail.pop();
          if (parent.changes) {
            state.openCardId = '';
            pm.card = null;
            navigate('changes');
            return;
          }
          pm.card = parent.card;
          pm.cardPlane = parent.plane;
          state.openCardId = pm.card.topicId;
          navigate('detail');
          return;
        }
        const id = state.openCardId;
        pm.quick = false;
        pm.policy = pm.target = pm.card = pm.draft = null;
        state.openCardId = '';
        navigate('');
        if (id) focusLater('[data-pm-open]', id);
      }
      const errText = r => r?.blocked === 'version_mismatch' || r?.conflict ? t('pmConflict') :
        r?.blocked === 'pinned' ? t('pmDeletePinned') : r?.error || r?.message || t('overviewTimeout');
      async function mutate(work, done) {
        if (!current() || pm.busy) return;
        pm.busy = true; pm.error = ''; pm.notice = '';
        render();
        try {
          const r = await work();
          if (!current()) return;
          if (!r?.ok) { pm.error = errText(r); return; }
          pm.undo = null;
          pm.notice = t('pmChanged');
          done?.(r);
          await loadChronicle(true);
        } catch (err) {
          if (current()) pm.error = errText(err);
        } finally {
          pm.busy = false;
          if (current()) render();
        }
      }
      function write(c, patch, done) {
        if (c && (!c.topicId || (c.scopeSessionUid && c.scopeSessionUid !== session))) return;
        const args = {
          projectKey: c?.projectKey || activePk, sessionUid: session,
          ...(c ? { topicId: c.topicId, scopeSessionUid: c.scopeSessionUid || '', expectedVersion: c.version } : {}),
          ...patch,
        };
        return mutate(() => adapter.saveCard(args), r => {
          if (r.card && state.openCardId === r.card.topicId) pm.card = r.card;
          done?.(r);
        });
      }
      function changeView(plane, patch = {}) {
        clearTimeout(pm.searchTimer);
        pm.notice = pm.error = '';
        // Keep the controls usable while a new filter is loading, without
        // displaying the previous selection under the new heading.
        pm.previousPage = state.chronicle;
        state.chrViewQuery = pm.query;
        state.plane = plane === 'pinned' ? 'all' : plane;
        state.chrViewPinned = plane === 'pinned';
        Object.assign(state, patch);
        return loadChronicle(true);
      }
      const move = (c, plane, status = statuses[plane]) => write(c, { action: 'set_state', state: status }, r => {
        if (r.card) pm.undo = { card: r.card, plane: planeOf(c) };
        state.chrDrawer = ''; state.openCardId = ''; pm.card = pm.target = null;
        state.plane = plane; state.chrViewPinned = false;
      });
      function toolIcon(name) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        path.setAttribute('d', name === 'pin'
          ? 'M8 3h8M9 3v6c0 3-4 3-4 7h14c0-4-4-4-4-7V3ZM12 16v6'
          : 'M15 5l4 4M3 21l5-1L21 7a2.8 2.8 0 0 0-4-4L4 16Z');
        if (name === 'pin') path.setAttribute('transform', 'rotate(35 12 12)');
        svg.append(path);
        return svg;
      }
      function edit(c, quick = false) {
        if (pm.busy) return;
        pm.quick = quick;
        if (quick) pm.trail = [];
        pm.card = pm.target = c; pm.cardPlane = planeOf(c); pm.draft = null;
        state.openCardId = c.topicId;
        navigate('edit');
      }
      const pin = (c, short = false) => {
        const label = c.pinned ? t('unpin') : t('pin');
        return btn(short ? '' : label, async () => {
          await write(c, { action: c.pinned ? 'unpin' : 'pin' });
          if (short) focusLater('[data-pm-pin]', c.topicId);
        }, {
          'data-pm-pin': c.topicId, class: 'cm-btn sm cm-pm-pin', disabled: pm.busy,
          'aria-label': label + ' · ' + c.title, 'aria-pressed': String(!!c.pinned), title: label + ' · ' + t('pmPinHint'),
        }, short ? toolIcon('pin') : null);
      };
      const loading = Boolean(state.chronicleLoading || state.switchingChat || (!state.chronicle && state.busy));
      const title = t('scGoMemory').replace(/\s*→\s*$/, '');
      const close = typeof opts.onClose === 'function'
        ? el('button', {
            type: 'button', class: 'cm-icon-btn ghost', 'data-pm-action': 'close',
            'aria-label': t('wizClose'), title: t('wizClose'), text: '✕',
            onclick: () => opts.onClose(),
          }) : null;
      if (drawer) {
        const detail = (drawer === 'detail' || drawer === 'excerpt') && card;
        panel.append(el('div', { class: 'cm-pm-bar cm-pm-topline' },
          el('button', {
            type: 'button', class: 'cm-icon-btn ghost', 'data-pm-action': 'back',
            'aria-label': t('wizBack'), title: t('wizBack'), text: '←',
            disabled: pm.busy, onclick: back,
          }),
          el('div', { class: 'cm-pm-grow' },
            el('strong', { class: 'cm-panel-title', text: detail ? card.title || card.topicId : project }),
            detail ? el('span', { class: 'cm-muted', text: [title, names[planeOf(card)]].filter(Boolean).join(' · ') }) : null),
          close,
        ));
      } else {
        panel.append(el('div', { class: 'cm-pm-bar cm-pm-topline' },
          el('span', { class: 'cm-pm-head-ico', 'aria-hidden': 'true' }, svgIcon('dossierPen')),
          el('div', { class: 'cm-pm-grow' },
            el('strong', { class: 'cm-panel-title', text: title }),
            btn(project, () => navigate('assign'), { class: 'cm-pm-project', 'data-action': 'project-chip', title: project }),
          ),
          action('add', t('addTopic').replace(/^\+\s*/, ''), () => navigate('add'), { disabled: loading || pm.busy }),
          close,
        ));
        if (state.hostSource === 'codex' && !verified && !waiting) panel.append(renderAutoMemory('codex'));
      }
      if ((!state.chronicle && loading) || state.switchingChat) {
        panel.append(el('div', { class: 'cm-empty', 'data-chronicle-loading': '1', text: t('loading') }));
        return panel;
      }
      if (pm.error || pm.notice || pm.busy) {
        panel.append(el('div', { class: 'cm-pm-bar cm-pm-notice', role: pm.error ? 'alert' : 'status' },
          el('span', { text: pm.error || pm.notice || t('loading') }),
          pm.undo && !pm.busy && !drawer ? action('undo', t('pmUndo'), () => {
            const prev = pm.undo;
            void write(prev.card, { action: 'undo' }, () => { state.plane = prev.plane; });
          }) : null,
          pm.undoConsolidationRunId && !pm.busy && !drawer && typeof adapter.consolidateMemory === 'function' ? action('consolidate-undo', t('pmTidyUndo'), () => {
            const rid = pm.undoConsolidationRunId;
            void mutate(() => adapter.consolidateMemory({ mode: 'undo', runId: rid, projectKey: activePk, hostSource: host }), r => {
              pm.undoConsolidationRunId = r.recentUndoRuns?.[0]?.runId || '';
              pm.notice = t('pmTidyUndone', { n: r.restoredCount || 0 });
            });
          }) : null,
        ));
      }

      // Re-check access in the active chat. The bridge resolves an anchor
      // from the permitted card, never from an arbitrary transcript path.
      async function readDetail(id, params = {}) {
        const r = await adapter.getChronicle({ sessionUid: session || undefined, hostSource: host, projectKey: activePk,
          viewScope: 'all', cardId: id, limit: 1, ...params });
        if (!r?.ok || (r.activeSession && (r.activeSession.sessionUid || '') !== session)
            || (r.activeProjectKey && r.activeProjectKey !== activePk)
            || !visible(r.selectedCard) || r.selectedCard.topicId !== id) return null;
        return r;
      }
      async function getDetail(id) { return (await readDetail(id))?.selectedCard || null; }

      if (drawer === 'changes') {
        const receipt = lastProcessingForChat();
        if (!receipt) {
          panel.append(el('div', { class: 'cm-muted', text: t(loading ? 'loading' : 'pmNoRun') }));
          return panel;
        }
        panel.append(renderProcessingStatus(receipt), el('div', { class: 'cm-muted', text: stamp(receipt.ts) }));
        for (const change of receipt.changes || []) {
          const id = change?.topicId;
          if (!id) continue;
          panel.append(btn('', async e => {
            const button = e.currentTarget;
            const live = () => current() && state.view === 'chronicle' && state.chrDrawer === 'changes'
              && receipt === lastProcessingForChat();
            button.disabled = true;
            try {
              const other = await getDetail(id);
              if (!live()) return;
              if (!other) { showToast(t('pmUnavailable'), true); return; }
              pm.trail = [{ changes: true }];
              state.openCardId = id; pm.card = other; pm.cardPlane = other.plane;
              navigate('detail');
            } catch { if (live()) showToast(t('pmUnavailable'), true); }
            finally { button.disabled = false; }
          }, { class: 'cm-pm-reference', 'data-pm-change': id },
          el('span', { class: 'cm-pm-grow' },
            el('strong', { text: change.title || id }),
            el('span', { class: 'cm-muted', text: [
              t(change.action === 'created' ? 'pmCreated' : 'pmModified'),
              change.version && 'v' + change.version,
              Number.isFinite(change.facts) && t('pmChangedFacts') + ' ' + change.facts,
            ].filter(Boolean).join(' · ') })),
          el('span', { 'aria-hidden': 'true', text: '›' })));
        }
        return panel;
      }

      const refLabel = a => a.turnFrom != null ? '#' + a.turnFrom +
        (a.turnTo != null && a.turnTo !== a.turnFrom ? '–' + a.turnTo : '') : '';
      const sameReference = (a, b) => !!a && !!b && (a.sessionUid || a.session_uid) === (b.sessionUid || b.session_uid)
        && a.turnFrom === b.turnFrom && a.turnTo === b.turnTo && a.turnId === b.turnId
        && a.startHash === b.startHash && a.endHash === b.endHash;
      async function readExcerpt(reading, offset = 0) {
        if (reading.busy || !current()) return;
        const active = () => current() && pm.reading === reading && state.chrDrawer === 'excerpt'
          && state.openCardId === reading.id && state.view === 'chronicle';
        reading.busy = true;
        reading.error = '';
        reading.requestedOffset = offset;
        render();
        try {
          const r = await readDetail(reading.id, { sourceAnchorIndex: reading.index, sourceOffset: offset });
          if (!active()) return;
          const x = r?.sourceExcerpt;
          if (!x?.messages?.length || x.sessionUid !== reading.uid ||
              x.turnFrom !== reading.anchor.turnFrom || x.turnTo !== reading.anchor.turnTo ||
              !sameReference(r.selectedCard.sourceAnchors?.[reading.index], reading.anchor)) {
            reading.error = 'pmNoExcerpt';
            return;
          }
          reading.data = x;
          reading.offset = offset;
          const page = reading.pages.indexOf(offset);
          if (page < 0) reading.pages.push(offset);
          else reading.pages.length = page + 1;
        } catch { if (active()) reading.error = 'pmNoExcerpt'; }
        finally {
          reading.busy = false;
          if (active()) {
            render();
            const first = root.querySelector('.cm-pm-excerpt mark') || root.querySelector('.cm-pm-excerpt[data-primary="true"]');
            if (first && first.getBoundingClientRect().top > window.innerHeight * 0.55) {
              first.scrollIntoView({ block: 'start' });
            }
          }
        }
      }
      if (drawer === 'excerpt') {
        const reading = pm.reading;
        const anchor = card?.sourceAnchors?.[reading?.index];
        if (!reading || card?.topicId !== reading.id || !sameReference(anchor, reading.anchor)) {
          panel.append(el('div', { class: 'cm-muted', text: t('pmNoExcerpt') }));
          return panel;
        }
        const x = reading.data;
        panel.append(el('div', { class: 'cm-pm-block' },
          el('strong', { text: x?.title || reading.title }),
          el('div', { class: 'cm-muted', text: [sourceName(anchor.source || reading.uid.split(':')[0]),
            refLabel(anchor), t(anchor.precision === 'message' ? 'pmOriginal' : anchor.precision === 'turn' ? 'pmWholeTurn' : 'pmLegacyRef')]
            .filter(Boolean).join(' · ') })));
        if (reading.busy) panel.append(el('div', { role: 'status', class: 'cm-muted', text: t('loading') }));
        else if (reading.error) panel.append(el('div', { role: 'status', class: 'cm-pm-bar' },
          el('span', { class: 'cm-muted cm-pm-grow', text: t(reading.error) }),
          action('retry', t('cmCtxRetry'), () => void readExcerpt(reading, reading.requestedOffset || 0))));
        else if (x) {
          for (const message of x.messages) {
            const index = message.turnIndex;
            const primary = index >= anchor.turnFrom && index <= (anchor.turnTo ?? anchor.turnFrom);
            const role = message.role === 'user' ? t('pmAuthorUser') :
              message.phase === 'commentary' ? t('pmCommentary') : t('pmAgent');
            const body = el('div', { class: 'cm-pm-content' });
            let pos = 0;
            if (primary && anchor.precision === 'message' && Array.isArray(anchor.ranges)) {
              for (const { start, end } of [...anchor.ranges].sort((a,b) => a.start - b.start)) {
                if (!Number.isInteger(start) || !Number.isInteger(end) || start < pos || end <= start || end > message.text.length) continue;
                body.append(document.createTextNode(message.text.slice(pos, start)),
                  el('mark', { text: message.text.slice(start, end) }));
                pos = end;
              }
            }
            body.append(document.createTextNode(message.text.slice(pos)));
            panel.append(el('div', { class: 'cm-pm-excerpt', 'data-pm-message': index, 'data-primary': String(primary) },
              el('div', { class: 'cm-pm-bar' }, el('strong', { text: role + ' · #' + index }),
                el('span', { class: 'cm-muted', text: stamp(message.createdAt) })),
              body));
          }
        }
        if (!reading.busy && (reading.offset || x?.nextOffset != null)) {
          panel.append(el('div', { class: 'cm-pm-bar' },
            reading.offset ? btn('← ' + t('wizBack'), () =>
              void readExcerpt(reading, reading.pages.at(-2) || 0), { 'data-pm-action': 'prev-page' }) : null,
            Number.isSafeInteger(x?.nextOffset) && x.nextOffset > reading.offset ?
              btn(t('pmMore') + ' →', () => void readExcerpt(reading, x.nextOffset), { 'data-pm-action': 'next-page' }) : null));
        }
        return panel;
      }

      // Drawer: Mode settings with rich ? toggletips
      if (state.chrDrawer === 'settings') {
        const saveChrMode = async (patch) => {
          if (!current() || pm.busy) return;
          pm.busy = true;
          try {
            if (host === 'codex' && patch.injectMode && patch.injectMode !== 'on_demand') {
              await enableMemory('codex', patch);
              if (current()) await loadChronicle(true);
              return;
            }
            const r = await adapter.saveConfig({ ...patch, targetIde: host });
            if (!current()) return;
            if (host === 'codex' && patch.injectMode) void verifyCodex(true);
            if (r?.ok) {
              showToast(t('saved'));
              await loadOverview(true);
              if (current()) await loadChronicle(true);
            } else {
              showToast(errText(r), true);
            }
          } catch (err) {
            if (current()) showToast(errText(err), true);
          } finally { pm.busy = false; if (current()) render(); }
        };

        const isInjectActive = recEnabled && injMode !== 'on_demand';
        const isRecOnlyActive = recEnabled && injMode === 'on_demand';

        const cardInject = el('div', {
          class: 'cm-mode-card' + (isInjectActive ? ' active' : ''),
        },
          el('div', { class: 'cm-mode-head' },
            el('span', { class: 'cm-mode-title' },
              btn(t('modeInjectTitle'), () => { if (!isInjectActive) void saveChrMode({ recordEnabled: true, injectMode: 'every_turn' }); },
                { class: 'cm-link-btn', 'aria-pressed': String(isInjectActive) }),
              makeHelpTip(t('modeInjectTitle'), t('tipModeInject')),
            ),
          ),
          el('div', { class: 'cm-mode-sub', text: t('modeInjectSub') }),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-scope-btn',
              'aria-pressed': String(isInjectActive && injMode === 'every_turn'),
              onclick: (e) => { e.stopPropagation(); void saveChrMode({ recordEnabled: true, injectMode: 'every_turn' }); },
            }, el('span', { text: t('modeEvery') })),
            makeHelpTip(t('modeEvery'), t('tipModeEvery')),
            el('button', {
              type: 'button', class: 'cm-scope-btn',
              'aria-pressed': String(isInjectActive && injMode === 'session_start'),
              onclick: (e) => { e.stopPropagation(); void saveChrMode({ recordEnabled: true, injectMode: 'session_start' }); },
            }, el('span', { text: t('modeStart') })),
            makeHelpTip(t('modeStart'), t('tipModeStart')),
          ),
          (isInjectActive && injMode === 'every_turn')
            ? el('div', { class: 'cm-row', onclick: (e) => e.stopPropagation() },
                el('label', { class: 'cm-chk' },
                  el('input', {
                    type: 'checkbox', checked: waitFresh,
                    onchange: (e) => void saveChrMode({ waitForFreshMemory: Boolean(e.target.checked) }),
                  }),
                  el('span', { text: t('waitFresh') }),
                ),
                makeHelpTip(t('waitFresh'), t('tipWaitFresh')),
              )
            : null,
        );

        const cardRecOnly = el('div', {
          class: 'cm-mode-card' + (isRecOnlyActive ? ' active' : ''),
        },
          el('div', { class: 'cm-mode-head' },
            el('span', { class: 'cm-mode-title' },
              btn(t('modeRecOnly'), () => { if (!isRecOnlyActive) void saveChrMode({ recordEnabled: true, injectMode: 'on_demand' }); },
                { class: 'cm-link-btn', 'aria-pressed': String(isRecOnlyActive) }),
              makeHelpTip(t('modeRecOnly'), t('tipModeRecOnly')),
            ),
          ),
          el('div', { class: 'cm-mode-sub', text: t('modeRecOnlySub') }),
        );

        panel.append(
          el('div', { class: 'cm-drawer-box', 'data-panel': 'chronicle-settings' },
            el('strong', { text: t('modeTitle') }),
            cardInject,
            cardRecOnly,
            el('div', { class: 'cm-row' },
              el('label', { class: 'cm-chk' },
                el('input', {
                  type: 'checkbox', checked: decGate,
                  onchange: (e) => void saveChrMode({ decisionGate: Boolean(e.target.checked) }),
                }),
                el('span', { text: t('gateLbl') }),
              ),
              makeHelpTip(t('gateLbl'), t('tipDecisionGate')),
            ),
            el('div', { class: 'cm-panel-head' },
              el('button', {
                type: 'button', class: 'cm-link-btn', text: `${provMode} · ${t('modelConfigureLink')}`,
                onclick: () => { state.view = 'settings'; state.settingsTab = 'models'; render(); },
              }),
              el('div', { class: 'cm-row' },
                el('button', {
                  type: 'button', class: 'cm-btn sm',
                  text: recEnabled ? t('modePauseBtn') : t('modeResumeBtn'),
                  onclick: () => void saveChrMode({ recordEnabled: !recEnabled }),
                }),
                makeHelpTip(t('modePauseBtn'), t('tipModePause')),
              ),
            ),
          ),
        );
        // Scope and source drafts are deliberately local until the user saves.
        if (!isProjectless) {
          const ext = Object.keys(sources).filter(id => id !== host && (!memPol.availableExternalSources?.length || memPol.availableExternalSources.includes(id)));
          const draft = pm.policy ||= {
            scope: memPol.isChatIsolated ? 'chat' : 'project',
            external: new Set(memPol.includeExternal ? memPol.externalSources || [] : []),
          };
          const policy = el('div', { class: 'cm-drawer-box', 'data-panel': 'chronicle-policy' },
            el('strong', { text: t('pmMode') }),
            el('div', { class: 'cm-muted', text: sources[host] + ' · ' + (ch.activeSession?.displayTitle || ov.activeSession?.displayTitle || t('boundChat')) }),
            el('div', { class: 'cm-pm-choice' }, ...['project','chat'].map(scope =>
              btn(scope === 'project' ? t('scopeProject') : t('pmPrivate'), () => {
                draft.scope = scope; render();
              }, { 'data-scope-mode': scope, 'aria-pressed': String(draft.scope === scope) }))),
            el('div', { class: 'cm-muted', text: draft.scope === 'chat' ? t('tipScopeBranch') : t('tipScopeProject') }),
          );
          if (draft.scope === 'project') {
            policy.append(
              el('div', { class: 'cm-row' }, el('strong', { text: t('extSources') }), makeHelpTip(t('extSources'), t('tipExtSources'))),
              el('div', { class: 'cm-pm-sources' }, ...ext.map(id => btn(sources[id], () => {
                if (draft.external.has(id)) draft.external.delete(id); else draft.external.add(id);
                render();
                focusLater('[data-ext-source="' + id + '"]');
              }, { class: 'cm-scope-btn', 'data-ext-source': id, 'aria-pressed': String(draft.external.has(id)) }))),
            );
          }
          policy.append(action('apply-policy', t('save'), () => {
            const externalSources = ext.filter(id => draft.external.has(id));
            void mutate(() => adapter.savePolicy({
              projectKey: activePk, sessionUid: session || undefined, hostSource: host, scope: draft.scope,
              ...(draft.scope === 'project' ? { includeExternal: !!externalSources.length, externalSources } : {}),
            }), () => { pm.policy = null; state.chrDrawer = ''; });
          }, { class: 'cm-btn primary', disabled: pm.busy || !session }));
          panel.insertBefore(policy, panel.querySelector('[data-panel="chronicle-settings"]'));
        }
        return panel;
      }
      if (drawer === 'preview') {
        const pd = state.previewData;
        const receipt = pd?.lastInjected;
        const last = pm.previewLast && session && receipt?.sessionUid === session
          && receipt.projectKey === activePk && receipt.rendered ? receipt : null;
        // A successful write into the hook pipe and a matching developer item
        // in the host transcript are distinct observations. Neither proves use.
        const codex = host === 'codex' && session.startsWith('codex:');
        const evidence = codex ? last?.hostEvidence : null;
        const status = ['matched', 'partial'].includes(evidence?.status) ? evidence.status : 'unverified';
        const recorded = status === 'partial' && typeof evidence.previewText === 'string' && evidence.previewText.trim()
          ? evidence.previewText : '';
        const shown = pm.previewLast ? recorded || last?.rendered : pd?.currentRendered;
        const statusLabel = !codex ? 'pmHookOutput' : status === 'matched' ? 'pmHostMatched'
          : status === 'partial' ? 'pmHostPartial' : 'pmHostPending';
        const kind = { full:'pmPackageFull', delta:'pmPackageDelta', session:'pmPackageSession', post_compact:'pmPackageCompact' }[last?.packageKind];
        const info = last ? [stamp(last.ts || evidence?.recordedAt), kind && t(kind), last.event,
          status === 'partial' && t('pmHookOutput'), last.approxTokens && '≈ ' + last.approxTokens + ' ' + t('pmTokens')]
          .filter(Boolean).join(' · ') : '';
        const levels = ['full', 'summary', 'reference', 'omitted'];
        const levelLabels = ['pmCoverageFull', 'pmCoverageSummary', 'pmCoverageRef', 'pmCoverageOmitted'];
        const sent = pm.previewLast && last?.coverage;
        const check = codex && last?.lastCheck?.event === 'UserPromptSubmit' && last.lastCheck.reason === 'skip-unchanged'
          && last.lastCheck.ts >= last.ts ? last.lastCheck : null;
        const times = codex && last ? [['durationMs','pmHookDuration'], ['waitingMs','pmHookWait'], ['radarMs','pmHookRadar']]
          .filter(([k]) => Number.isFinite(last[k]) && last[k] >= 0) : [];
        const ms = (times.length || check) && new Intl.NumberFormat(state.lang || undefined, {
          style: 'unit', unit: 'millisecond', unitDisplay: 'short', maximumFractionDigits: 1,
        });
        panel.append(el('div', { class: 'cm-drawer-box', 'data-panel': 'context-preview' },
          el('div', { class: 'cm-pm-bar' }, el('strong', { text: t('pmPreview') }),
            action('copy', t('copyAddr'), () => copyText(shown, t('copied')), { disabled: !shown })),
          el('div', { class: 'cm-pm-scope', role: 'group', 'aria-label': t('pmPreview') },
            ...[false, true].map(isLast => btn(t(isLast ? 'pmLast' : 'pmCurrent'), () => {
              pm.previewLast = isLast; render();
              focusLater('[data-pm-preview][aria-pressed=true]');
            }, { class: 'cm-pm-tab', 'data-pm-preview': isLast ? 'last' : 'current', 'aria-pressed': String(isLast === !!pm.previewLast) }))),
          last ? el('div', { class: 'cm-pm-block cm-pm-proof', 'data-pm-proof': status, role: 'status' },
            el('div', { class: 'cm-pm-meta-row' },
              typeof evidence?.currentTurn === 'boolean' ? el('strong', {
                class: 'cm-pm-source-tag', 'data-pm-current-turn': String(evidence.currentTurn),
                text: t(evidence.currentTurn ? 'pmTurnCurrent' : 'pmTurnPrevious'),
              }) : null,
              el('strong', { class: 'cm-pm-proof-label', text: t(statusLabel) })),
            times.length ? el('div', { class: 'cm-pm-timings' }, ...times.map(([key, title]) =>
              el('div', { 'data-pm-timing': key }, el('span', { class: 'cm-muted', text: t(title) }),
                el('strong', { text: ms.format(last[key]) })))) : null,
            info ? el('div', { class: 'cm-muted', text: info }) : null) : null,
          check ? el('div', { class: 'cm-muted', 'data-pm-check': check.reason },
            el('strong', { text: t('pmLastCheck') }),
            ' · ' + [stamp(check.ts), Number.isFinite(check.durationMs) && check.durationMs >= 0 && ms.format(check.durationMs),
              t('pmCheckUnchanged')].filter(Boolean).join(' · ')) : null,
          sent && last.selectionMethod === 'local_vectors'
            ? el('div', { class:'cm-muted', 'data-pm-radar':'vectors', text:t('pmLocalVectors') + ' · ' + last.evaluatedCount })
            : sent && last.fallbackReason ? el('div', { class:'cm-muted', 'data-pm-radar':'local',
              text:t(['semantic_disabled','no_semantic_provider','local_plan'].includes(last.fallbackReason)
                ? 'pmLocalTerms' : 'pmLocalMatches') }) : null,
          sent && last.planIncluded ? el('div', { class:'cm-muted', text:t('pmFromPlan') }) : null,
          sent ? el('details', { 'data-pm-coverage': 'hook' },
            el('summary', { text: t('pmCoverage') + ' · ' + levels.map((k, i) =>
              t(levelLabels[i]) + ' ' + (sent[k]?.length || 0)).join(' · ') }),
            ...levels.map((k, i) => sent[k]?.length ? el('div', { class: 'cm-pm-block' },
              el('strong', { text: t(levelLabels[i]) + ' · ' + sent[k].length }),
              el('div', { class: 'cm-muted', text: sent[k].join(', ') })) : null)) : null,
          status === 'partial' ? el('strong', { text: t(recorded ? 'pmHostOutput' : 'pmHookOutput') }) : null,
          !pd ? el('div', { class: 'cm-muted', text: t('loading') })
            : el('pre', { class: 'cm-pre', text: shown || pd.error || t(pm.previewLast ? 'pmNoReceipt' : 'noCards') }),
          recorded ? el('details', { 'data-pm-original': 'hook' },
            el('summary', { text: t('pmHookOutput') }),
            el('pre', { class: 'cm-pre', text: last.rendered })) : null,
        ));
        return panel;
      }

      // Drawer: Sleep Consolidation ("Tidy memory") — 2-phase preview, selection, apply & 1-click Undo
      async function runTidyPreview(deep = true) {
        if (!current() || typeof adapter.consolidateMemory !== 'function') return;
        pm.tidyBusy = true;
        pm.tidyError = '';
        pm.tidyDeep = Boolean(deep);
        render();
        try {
          const res = await adapter.consolidateMemory({ mode: 'preview', deep: Boolean(deep), projectKey: activePk, hostSource: host });
          if (!current()) return;
          if (!res?.ok) {
            pm.tidyError = errText(res);
          } else {
            pm.tidyPlan = res;
            pm.tidySelected = new Set((res.actions || []).filter(a => a.selected !== false).map(a => a.actionId));
            if (res.lastUndoRun?.runId) pm.undoConsolidationRunId = res.lastUndoRun.runId;
          }
        } catch (err) {
          if (current()) pm.tidyError = errText(err);
        } finally {
          pm.tidyBusy = false;
          if (current()) render();
        }
      }

      if (state.chrDrawer === 'consolidate') {
        const box = el('div', { class: 'cm-drawer-box cm-pm-tidy', 'data-panel': 'chronicle-consolidate' });
        const plan = pm.tidyPlan;
        const passLabel = (p) => ({
          archive_completed: t('pmTidyPassArchive'),
          merge_semantic_duplicate: t('pmTidyPassMerge'),
          merge_exact_duplicate: t('pmTidyPassMerge'),
          distill_summary: t('pmTidyPassDistill'),
          resolve_stale_defect: t('pmTidyPassStaleDefect'),
          flag_contradiction: t('pmTidyPassContradiction'),
        }[p] || t('pmTidyPassStale'));
        box.append(
          el('strong', { text: t('pmTidyTitle') }),
          el('div', { class: 'cm-muted', text: t('pmTidySub') }),
          el('div', { class: 'cm-row' },
            action('consolidate-scan-deep', t('pmTidyDeepBtn'), () => void runTidyPreview(true), {
              class: 'cm-btn sm' + (pm.tidyDeep !== false ? ' primary' : ''),
              disabled: pm.tidyBusy || pm.busy,
            }),
            action('consolidate-scan-fast', t('pmTidyFastBtn'), () => void runTidyPreview(false), {
              class: 'cm-btn sm' + (pm.tidyDeep === false ? ' primary' : ''),
              disabled: pm.tidyBusy || pm.busy,
            }),
            (plan?.lastUndoRun?.runId || pm.undoConsolidationRunId) ? action('consolidate-undo', t('pmTidyUndo'), () => {
              const rid = plan?.lastUndoRun?.runId || pm.undoConsolidationRunId;
              void mutate(() => adapter.consolidateMemory({ mode: 'undo', runId: rid, projectKey: activePk, hostSource: host }), r => {
                pm.tidyPlan = null;
                pm.undoConsolidationRunId = r.recentUndoRuns?.[0]?.runId || '';
                pm.notice = t('pmTidyUndone', { n: r.restoredCount || 0 });
                state.chrDrawer = '';
              });
            }, { disabled: pm.tidyBusy || pm.busy }) : null,
          ),
        );

        if (pm.tidyBusy) {
          box.append(
            el('div', { class: 'cm-pm-tidy-progress', 'aria-busy': 'true' },
              el('progress', { class: 'cm-progress', 'aria-label': t('pmTidyScanning') }),
              el('span', { class: 'cm-muted', text: t('pmTidyScanning') }),
            ),
          );
        } else if (pm.tidyError) {
          box.append(el('div', { class: 'cm-pm-notice', role: 'alert', text: pm.tidyError }));
        } else if (plan) {
          const actions = Array.isArray(plan.actions) ? plan.actions : [];
          const selected = pm.tidySelected instanceof Set ? pm.tidySelected : (pm.tidySelected = new Set(actions.map(a => a.actionId)));
          const modeNote = plan.deepUsed ? t('pmTidyModeDeep') + (plan.llmModel ? ' · ' + plan.llmModel : '') : t('pmTidyModeFast');
          const covNote = plan.coverage?.batchesRun > 0
            ? ' · ' + t('pmTidyCoverage', { a: plan.coverage.auditedThisRun || 0, t: plan.coverage.totalOpen || 0, b: plan.coverage.batchesRun })
            : '';
          box.append(el('div', { class: 'cm-muted', role: 'status', text: `${modeNote} · ${plan.stats?.openCards ?? 0} / ${plan.stats?.scannedCards ?? 0}${covNote}` }));
          if (plan.deepRequested && !plan.deepUsed && plan.llmReason === 'provider_off') {
            box.append(el('div', { class: 'cm-muted', style: 'font-size:11.2px', text: t('pmTidyNeedLlm') }));
          }
          if (plan.coverage?.remainingUnaudited > 0) {
            box.append(el('div', { class: 'cm-row' },
              action('consolidate-next-batch', t('pmTidyNextBatch', { n: plan.coverage.remainingUnaudited }), () => void runTidyPreview(true), {
                class: 'cm-btn sm', disabled: pm.tidyBusy || pm.busy,
              }),
            ));
          }

          if (!actions.length) {
            box.append(el('div', { class: 'cm-empty', text: t('pmTidyClean') }));
          } else {
            const applyBtn = action('consolidate-apply', t('pmTidyApply', { n: selected.size }), () => {
              const selectedIds = [...selected];
              if (!selectedIds.length || pm.busy || pm.tidyBusy) return;
              void mutate(() => adapter.consolidateMemory({
                mode: 'apply', projectKey: activePk, hostSource: host,
                actions, selectedIds, auditedTopicIds: plan.auditedTopicIds, deep: plan.deepUsed,
              }), r => {
                pm.tidyPlan = null;
                pm.tidySelected = null;
                pm.undoConsolidationRunId = r.runId || '';
                pm.notice = t('pmTidyApplied', { n: r.appliedCount || 0 });
                state.chrDrawer = '';
              });
            }, { class: 'cm-btn sm primary', disabled: !selected.size || pm.busy });

            const itemsWrap = el('div', { class: 'cm-pm-tidy-list' });
            for (const a of actions) {
              const inputId = 'cm-slp-' + String(a.actionId || '').replace(/[^a-z0-9_-]/gi, '');
              const cardBox = el('div', { class: 'cm-card cm-pm-tidy-item', 'data-tidy-pass': a.pass });
              const chk = el('input', {
                id: inputId, type: 'checkbox', checked: selected.has(a.actionId), disabled: pm.busy,
                onchange: (e) => {
                  if (e.target.checked) selected.add(a.actionId); else selected.delete(a.actionId);
                  applyBtn.disabled = !selected.size || pm.busy;
                  applyBtn.querySelector('span').textContent = t('pmTidyApply', { n: selected.size });
                },
              });
              const head = el('div', { class: 'cm-pm-tidy-head' },
                chk,
                el('label', { for: inputId, class: 'cm-pm-tidy-lbl' },
                  el('span', { class: 'cm-pm-tidy-badge', 'data-pass': a.pass, text: passLabel(a.pass) }),
                  el('strong', { text: a.duplicateTitle ? `${a.duplicateTitle} → ${a.title}` : a.title }),
                ),
              );
              cardBox.append(head);
              if (a.reason && a.pass !== 'distill_summary') {
                cardBox.append(el('div', { class: 'cm-muted', text: a.reason }));
              }
              if (a.pass === 'distill_summary') {
                if (a.before) cardBox.append(el('div', { class: 'cm-pm-tidy-diff is-before' }, el('b', { text: t('pmTidyBefore') + ': ' }), a.before));
                if (a.after) cardBox.append(el('div', { class: 'cm-pm-tidy-diff is-after' }, el('b', { text: t('pmTidyAfter') + ': ' }), a.after));
              }
              itemsWrap.append(cardBox);
            }
            box.append(itemsWrap);
            box.append(el('div', { class: 'cm-row' }, action('cancel', t('cancel'), back, { disabled: pm.busy }), applyBtn));
          }

          if (Array.isArray(plan.missingFiles) && plan.missingFiles.length) {
            const detMissing = el('details', { class: 'cm-pm-details' },
              el('summary', { text: t('pmTidyMissingFiles', { n: plan.missingFiles.length }) }),
              ...plan.missingFiles.slice(0, 12).map(mf => el('div', { class: 'cm-muted', text: `${mf.title}: ${(mf.missing || []).join(', ')}` })),
            );
            box.append(detMissing);
          }
        }
        if (typeof adapter.saveConfig === 'function') {
          const autoIdleOn = Boolean(state.overview?.config?.chronicle?.autoSleepDeep);
          const autoId = 'cm-slp-auto-idle';
          box.append(el('div', { class: 'cm-switch-row', style: 'margin-top:6px;padding-top:6px;border-top:1px solid var(--cm-border)' },
            el('label', { for: autoId, class: 'cm-grow', style: 'cursor:pointer' },
              el('div', { style: 'font-weight:600;font-size:11.8px', text: t('pmTidyAutoIdleLbl') }),
              el('div', { class: 'cm-muted', style: 'font-size:10.8px', text: t('pmTidyAutoIdleSub') }),
            ),
            el('input', {
              id: autoId, type: 'checkbox', checked: autoIdleOn, disabled: pm.busy || pm.tidyBusy,
              onchange: async (e) => {
                const v = Boolean(e.target.checked);
                if (state.overview?.config?.chronicle) state.overview.config.chronicle.autoSleepDeep = v;
                try { await adapter.saveConfig({ autoSleepDeep: v }); } catch {}
              },
            }),
          ));
        }
        panel.append(box);
        return panel;
      }

      // Drawer: Branch Merge & Conflict Resolution
      if (state.chrDrawer === 'merge') {
        const mb = el('div', { class: 'cm-drawer-box', 'data-panel': 'branch-merge' });
        mb.append(el('strong', { text: t('mergePanelTitle') }),
          el('span', { class: 'cm-muted', text: t('pmPrivate') + ' · ' + sources[host] + ' → ' + project }));
        if (state.mergeBusy) {
          mb.append(el('div', { class: 'cm-muted', text: t('mergeScanning') }));
        } else if (!state.mergePreview || !state.mergePreview.ok) {
          mb.append(el('div', { class: 'cm-muted', text: state.mergePreview?.error || t('mergeEmpty') }));
        } else if (!state.mergePreview.totalCount) {
          mb.append(el('div', { class: 'cm-muted', text: t('mergeEmpty') }));
        } else {
          const p = state.mergePreview;
          if (pm.mergePreview !== p) {
            pm.mergePreview = p;
            pm.mergeIds = new Set();
          }
          const choices = pm.mergeIds;
          mb.append(el('div', { class: 'cm-muted', text: t('mergeSummary', { total: p.totalCount, clean: p.cleanCount, conflicts: p.conflictCount }) }));
          const confMap = new Map((p.conflicts || []).map((c) => [c.branchTopicId, c]));
          const apply = action('merge', t('mergeApply'), () => {
            const topicIds = [...choices];
            if (!topicIds.length || pm.busy || state.mergePreview !== p) return;
            // Pass the exact preview selection. Never implicitly include new
            // private cards that appeared after this review was opened.
            const resolutions = Object.fromEntries(p.branchCards.map(bc => [bc.topicId,
              choices.has(bc.topicId) ? state.mergeResolutions[bc.topicId] || { action: 'promote' } : { action: 'skip' }]));
            void mutate(() => adapter.mergeBranch({
              projectKey: activePk, sessionUid: session, topicIds, resolutions, switchToProjectScope: true,
            }), r => {
              state.chrDrawer = '';
              state.mergePreview = pm.mergePreview = null;
              pm.notice = t('mergeDone', { promoted: r.promoted || 0, replaced: r.replaced || 0, kept: r.keptProject || 0 });
            });
          }, { class: 'cm-btn sm primary', disabled: !choices.size || pm.busy });
          for (const bc of (p.branchCards || [])) {
            const cf = confMap.get(bc.topicId);
            const select = checked => {
              if (checked) choices.add(bc.topicId); else choices.delete(bc.topicId);
              apply.disabled = !choices.size || pm.busy;
            };
            const row = el('div', { class: 'cm-card' });
            if (!cf) {
              row.append(el('label', { class: 'cm-chk' },
                el('input', { type: 'checkbox', 'data-pm-merge': bc.topicId, checked: choices.has(bc.topicId), disabled: pm.busy,
                  onchange: e => select(e.target.checked) }), el('strong', { text: bc.title })));
            } else row.append(el('strong', { text: '⚠ ' + bc.title }));
            if (bc.layer2Summary) row.append(el('div', { class: 'cm-muted', text: bc.layer2Summary }));
            if (cf) {
              row.append(el('div', { class: 'cm-muted', text: t('mergeConflictWith', { title: cf.projectTitle, reason: cf.reason }) }));
              const curAct = choices.has(bc.topicId) ? state.mergeResolutions[bc.topicId]?.action : 'skip';
              row.append(el('select', {
                class: 'cm-select', 'aria-label': bc.title, 'data-pm-merge': bc.topicId, disabled: pm.busy,
                onchange: (e) => {
                  state.mergeResolutions[bc.topicId] = { action: e.target.value, projectTopicId: cf.projectTopicId };
                  select(e.target.value !== 'skip');
                },
              },
                el('option', { value: 'replace_project', selected: curAct === 'replace_project', text: t('mergeActReplace') }),
                el('option', { value: 'promote', selected: curAct === 'promote', text: t('mergeActBoth') }),
                el('option', { value: 'keep_project', selected: curAct === 'keep_project', text: t('mergeActKeep') }),
                el('option', { value: 'skip', selected: curAct === 'skip', text: t('mergeActSkip') }),
              ));
            }
            mb.append(row);
          }
          mb.append(el('div', { class: 'cm-row' }, action('cancel', t('cancel'), back, { disabled: pm.busy }), apply));
        }
        panel.append(mb);
        return panel;
      }

      // Drawer: Assign Project & Cross-IDE Links
      if (state.chrDrawer === 'assign') {
        const ab = el('div', { class: 'cm-drawer-box', 'data-panel': 'assign-project' });
        ab.append(el('strong', { text: isProjectless ? t('assignTitleStandalone') : t('assignTitleProject') }));
        const projects = Array.isArray(ch.projects) && ch.projects.length ? ch.projects : (ov.projects || []);
        const prSel = el('select', { class: 'cm-select', 'aria-label': t('assignSelectPh') },
          el('option', { value: '', text: t('assignSelectPh') }),
          ...projects.map((pr) => {
            const sb = srcBadgeText(pr.nativeSource);
            const fCnt = Number(pr.folderCount || 0);
            const fTag = pr.nativeSource ? (fCnt === 0 ? ` · ${t('badgeZeroDirs')}` : (fCnt > 1 ? ` · ${fCnt} ${t('badgeDirsShort')}` : '')) : '';
            const tagPart = sb ? ` [${sb}${fTag}]` : '';
            return el('option', {
              value: pr.projectKey, selected: pr.projectKey === activePk,
              text: `${pr.label}${tagPart} (${pr.cardCount || 0} ${t('topics')} · ${pr.sessionCount || 0} ${t('sessions')})`,
            });
          }),
        );
        const newInp = el('input', { type: 'text', class: 'cm-input', placeholder: t('assignNewPh'), 'aria-label': t('assignNewPh') });
        const mvChk = el('input', { type: 'checkbox', checked: true });
        ab.append(prSel, newInp, el('label', { class: 'cm-chk' }, mvChk, el('span', { text: t('assignMoveChk') })));

        const foot = el('div', { class: 'cm-row' },
          el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: back }),
          el('button', {
            type: 'button', class: 'cm-btn sm primary', text: t('assignApply'),
            onclick: async () => {
              const target = newInp.value.trim() || prSel.value;
              if (!target) return;
              const r = await adapter.assignProject({
                sessionUid: state.sessionUid, targetProjectKey: target,
                moveSessionCards: mvChk.checked, createManual: Boolean(newInp.value.trim()),
              });
              if (r?.ok) {
                state.chrDrawer = ''; state.projectKey = r.projectKey || target;
                showToast(t('assignDone', { label: r.projectLabel || target, moved: r.movedCards || 0 }));
                await loadOverview(true); await loadChronicle(false);
              } else {
                showToast(t('errPrefix') + (r?.error || 'Failed'), true);
              }
            },
          }),
        );
        if (isProjectless) {
          foot.append(
            el('button', {
              type: 'button', class: 'cm-btn sm', text: t('assignMigrate'),
              onclick: async () => {
                const target = newInp.value.trim() || prSel.value;
                if (!target) return;
                const r = await adapter.migrateProject({
                  sessionUid: state.sessionUid, targetProjectKey: target,
                  moveSessionCards: mvChk.checked, createManual: Boolean(newInp.value.trim()),
                });
                if (r?.ok) {
                  state.chrDrawer = ''; state.projectKey = r.projectKey || target;
                  if (r.briefPrompt) copyText(r.briefPrompt, t('assignMigrateCopied', { label: r.projectLabel || target }));
                  else showToast(t('assignDone', { label: r.projectLabel || target, moved: r.movedCards || 0 }));
                  await loadOverview(true); await loadChronicle(false);
                } else {
                  showToast(t('errPrefix') + (r?.error || 'Failed'), true);
                }
              },
            }),
          );
        }
        ab.append(foot);

        if (!isProjectless && activePk) {
          const linkedList = Array.isArray(ch.activeProjectLinked) ? ch.activeProjectLinked : [];
          ab.append(el('div', { class: 'cm-muted', style: 'padding-top:6px;border-top:1px solid var(--cm-border);', text: t('linkedProjectsTitle') }));
          if (linkedList.length) {
            ab.append(el('div', { class: 'cm-row' }, ...linkedList.map((lp) => el('button', {
              type: 'button', class: 'cm-scope-btn', title: t('unlinkTip'),
              text: `${lp.label}${lp.nativeSource ? ` [${srcBadgeText(lp.nativeSource)}]` : ''} ×`,
              onclick: async () => {
                const r = await adapter.linkProject({ action: 'unlink', projectKeyA: activePk, projectKeyB: lp.projectKey });
                if (r?.ok) { showToast(t('unlinkedOk')); await loadChronicle(false); }
              },
            }))));
          }
          const linkedSet = new Set([activePk, ...linkedList.map((x) => x.projectKey)]);
          const linkable = projects.filter((p) => !linkedSet.has(p.projectKey));
          if (linkable.length) {
            const lSel = el('select', { class: 'cm-select cm-grow', 'aria-label': t('linkAnotherPh') },
              el('option', { value: '', text: t('linkAnotherPh') }),
              ...linkable.map((p) => el('option', {
                value: p.projectKey, text: `${p.label}${p.nativeSource ? ` [${srcBadgeText(p.nativeSource)}]` : ''}`,
              })),
            );
            ab.append(el('div', { class: 'cm-row nowrap' }, lSel, el('button', {
              type: 'button', class: 'cm-btn sm', text: t('linkBtn'),
              onclick: async () => {
                if (!lSel.value) return;
                const r = await adapter.linkProject({ action: 'link', projectKeyA: activePk, projectKeyB: lSel.value });
                if (r?.ok) { showToast(t('linkedOk')); await loadChronicle(false); }
              },
            })));
          }
          ab.append(el('button', {
            type: 'button', class: 'cm-link-btn muted', style: 'align-self:flex-start;', text: t('detachStandalone'),
            onclick: async () => {
              const r = await adapter.assignProject({ sessionUid: state.sessionUid, targetProjectKey: 'global-unassigned', moveSessionCards: false });
              if (r?.ok) { state.chrDrawer = ''; state.projectKey = 'global-unassigned'; showToast(t('detachedOk')); await loadChronicle(false); }
            },
          }));
        }
        panel.append(ab);
        return panel;
      }


      // Keep a separate immutable target for edits/removals. Background refreshes
      // must never silently switch a confirmed operation to a different revision.
      if (drawer === 'delete' && pm.target) {
        const c = pm.target;
        const stale = selected && selected.version !== c.version;
        panel.append(el('div', { class: 'cm-pm-block', 'data-panel': 'chronicle-delete' },
          el('strong', { class: 'cm-panel-title', text: t('pmDeleteTitle') }),
          el('strong', { text: c.title }), tags(c),
          el('div', { class: 'cm-muted', text: (c.projectLabel || project) + ' · v' + c.version }),
          c.pinned ? el('strong', { text: t('pmDeletePinned') }) : null,
          el('div', { role: 'alert', class: 'cm-pm-notice', text: stale ? t('pmConflict') : t('pmDeleteWarn') }),
          el('div', { class: 'cm-row' },
            action('cancel', t('cancel'), back, { disabled: pm.busy }),
            planeOf(c) !== 'archive' ? btn(t('toArchive'), () => move(c, 'archive'), {
              'data-pm-move': 'archive', disabled: pm.busy || stale,
            }) : null,
            action('confirm', t('pmDeleteConfirm'), e => {
              if (e.detail > 1 || pm.busy || c.pinned || stale || !Number.isSafeInteger(c.version)) return;
              void write(c, { action: 'delete', confirmDelete: true }, () => {
                state.openCardId = state.chrDrawer = '';
                pm.target = pm.card = null;
              });
            }, { class: 'cm-btn sm cm-pm-alert', disabled: pm.busy || c.pinned || stale || !Number.isSafeInteger(c.version) }),
          ),
        ));
        return panel;
      }

      if (drawer === 'add' || drawer === 'edit') {
        const c = drawer === 'edit' ? pm.target : null;
        const l3 = c?.layer3 || {};
        const facts = l3.canonFacts || [];
        const separateSummary = !l3.autoSummary && !!l3.fullText && l3.fullText !== c?.layer2Summary;
        const initial = {
          title: c?.title || '', summary: c?.layer2Summary || '', full: l3.fullText || c?.layer2Summary || '',
          goal: l3.goal || '', next: (l3.nextSteps || []).join('\n'), kind: c ? kindOf(c) || 'topic' : 'decision',
        };
        const draft = pm.draft ||= {
          ...initial, facts: facts.map(f => f.text), private: isProjectless || memPol.isChatIsolated, pinned: false,
        };
        const field = (label, input) => el('label', { class: 'cm-pm-field' }, el('span', { text: label }), input);
        const textArea = (label, key, rows, attrs = {}) => field(label, el('textarea', {
          class: 'cm-textarea', rows, ['data-pm-' + key]: '1', value: draft[key], disabled: pm.busy,
          oninput: e => { draft[key] = e.target.value; }, ...attrs,
        }));
        const stale = c && selected && c.version !== selected.version;
        const titleInput = el('input', { class: 'cm-input', type: 'text', 'data-pm-title': '1', disabled: pm.busy,
          placeholder: t('addTitlePh'), value: draft.title, oninput: e => { draft.title = e.target.value; } });
        const properties = el('div', { class: 'cm-pm-properties' },
          field(t('pmKind'), el('select', { class: 'cm-select', 'data-pm-kind': '1',
            disabled: pm.busy || initial.kind === 'handoff', onchange: e => { draft.kind = e.target.value; } },
            ...Object.entries(kinds).filter(([id]) => id !== 'handoff' || initial.kind === id).map(([id, label]) =>
              el('option', { value: id, selected: draft.kind === id, text: label })))));
        if (!c) {
          if (!isProjectless && session) properties.append(field(t('pmMode'), el('select', {
            class: 'cm-select', 'data-pm-destination': '1', disabled: pm.busy,
            onchange: e => { draft.private = e.target.value === 'chat'; },
          }, el('option', { value: 'project', selected: !draft.private, text: t('scopeProject') }),
          el('option', { value: 'chat', selected: draft.private, text: t('pmPrivate') }))));
        }
        panel.append(
          el('strong', { text: c ? t('pmEdit') : t('addTitle') }),
          field(t('pmTitle'), titleInput), properties,
          textArea(t('pmFull'), 'full', 6, { placeholder: t('addSumPh'), 'data-pm-summary': separateSummary ? undefined : '1' }),
        );
        if (c && initial.kind !== 'handoff') {
          const hint = el('div', { class: 'cm-muted', text: t('pmReplaceHint') });
          const update = () => { hint.hidden = !initial.full || !draft.full || draft.full.includes(initial.full); };
          panel.querySelector('[data-pm-full]')?.addEventListener('input', update);
          update();
          panel.append(hint);
        }
        if (separateSummary) panel.append(textArea(t('summary'), 'summary', 3));
        if (l3.truncated) panel.append(el('div', { class: 'cm-muted', text: t('pmTruncated') }));
        panel.append(textArea(t('goal'), 'goal', 2), textArea(t('pmNext'), 'next', 3, { placeholder: t('pmOnePerLine') }));
        if (!c) panel.append(el('label', { class: 'cm-chk', title: t('pmPinHint') },
          el('input', { type: 'checkbox', checked: draft.pinned, disabled: pm.busy, onchange: e => { draft.pinned = e.target.checked; } }),
          el('span', { text: t('pin') })));
        panel.append(el('div', { class: 'cm-pm-bar' }, el('strong', { text: t('facts') }),
          action('add-fact', '+ ' + t('pmAddFact'), () => {
            draft.facts.push(''); render();
            focusLater('[data-pm-fact-index="' + (draft.facts.length - 1) + '"]');
          }, { disabled: pm.busy })));
        draft.facts.forEach((text, i) => {
          if (text === null) return;
          const fact = facts[i];
          const ref = fact?.steps?.length ? ' · #' + fact.steps.join(', #') : '';
          const label = t('pmFact') + ' ' + (fact?.id || i + 1) + ref;
          panel.append(el('div', { class: 'cm-pm-fact' },
            field(label, el('textarea', {
              class: 'cm-textarea', rows: 2, 'data-pm-fact': fact?.id || 'new', 'data-pm-fact-index': i,
              value: text, disabled: pm.busy, oninput: e => { draft.facts[i] = e.target.value; },
            })),
            btn('×', () => {
              draft.facts[i] = null; render(); focusLater('[data-pm-action="add-fact"]');
            }, { title: t('pmDismissFact'), 'aria-label': t('pmDismissFact') + ' · ' + label, disabled: pm.busy })));
        });
        if (stale) panel.append(el('div', { role: 'alert', text: t('pmConflict') }));
        panel.append(el('div', { class: 'cm-pm-bar cm-pm-foot' },
          action('cancel', t('cancel'), back, { disabled: pm.busy }),
          action('save', t('addSave'), () => {
            if (!draft.title.trim()) { titleInput.focus(); return; }
            // Only send edited fields. A generated short form must never replace the original.
            const patch = {};
            if (draft.title.trim() !== initial.title) patch.title = draft.title.trim();
            if (draft.full !== initial.full) patch.fullText = draft.full.trim();
            if (separateSummary && draft.summary !== initial.summary) patch.layer2Summary = draft.summary.trim();
            if (draft.goal !== initial.goal) patch.goal = draft.goal.trim();
            if (draft.next !== initial.next) patch.nextSteps = draft.next.split(/\r?\n/).map(v => v.trim()).filter(Boolean);
            if (!c || draft.kind !== initial.kind) {
              patch.kind = draft.kind === 'rule' ? 'decision' : draft.kind === 'task' ? 'topic' : draft.kind;
              if (['task', 'rule'].includes(draft.kind)) patch.moduleTag = draft.kind;
              else if (['task', 'rule'].includes(initial.kind)) patch.moduleTag = '';
            }
            const ops = draft.facts.flatMap((raw, i) => {
              const text = (raw || '').trim(), fact = facts[i];
              if (!fact) return text ? [{ op: 'ADD', text }] : [];
              return text === fact.text ? [] : [{ op: text ? 'UPDATE' : 'SUPERSEDE', targetId: fact.id, text }];
            });
            if (ops.length) patch.factOperations = ops;
            if (!c) Object.assign(patch, {
              source: host, scopeSessionUid: draft.private ? session : '', pinned: draft.pinned, state: 'foreground_active',
            });
            if (!Object.keys(patch).length) { back(); return; }
            void write(c, patch, () => {
              pm.target = pm.draft = null; pm.quick = false;
              state.chrDrawer = c ? 'detail' : '';
              if (!c) {
                pm.query = state.chrViewQuery = '';
                state.plane = 'plane1'; state.chrViewPinned = false;
                state.chrViewSource = 'all'; state.chrViewScope = draft.private ? 'chat' : 'all';
              }
            });
          }, { class: 'cm-btn primary', disabled: pm.busy || stale || (!c && draft.private && !session) }),
        ));
        return panel;
      }

      if (drawer === 'detail' && card) {
        const c = card, l3 = c.layer3 || {}, plane = planeOf(c);
        const chatName = uid => uid && (ov.recentSessions?.find(s => s.session_uid === uid)?.title
          || (uid === session && (ch.activeSession?.displayTitle || ch.activeSession?.title || ov.activeSession?.displayTitle || ov.activeSession?.title)));
        const at = c.lastSessionUid || c.scopeSessionUid;
        const detail = (name, items, renderItem, open = false, extra = '') => {
          if (items?.length) panel.append(el('details', { class: 'cm-pm-details', open },
            el('summary', { text: name + ' (' + items.length + ')' + extra }),
            el('div', { class: 'cm-pm-block' }, ...items.map(renderItem))));
        };
        const lines = (...parts) => el('div', { class: 'cm-pm-content', text: parts.filter(Boolean).join(' · ') });
        const branch = b => el('div', { class: 'cm-pm-block' },
          el('strong', { text: b.title }), lines(b.summary, b.reason),
          ...(b.pros || []).map(v => lines('+ ' + v)), ...(b.cons || []).map(v => lines('− ' + v)));
        const isBug = c.state === 'active_defect_subtask';
        const chatLabel = chatName(at);
        panel.append(
          tags(c),
          el('div', { class: 'cm-muted', text: [c.projectLabel || project, chatLabel && t('cmCtxChat') + ' «' + chatLabel + '»',
            stamp(c.updatedAt), c.version && 'v' + c.version].filter(Boolean).join(' · ') }),
          el('div', { class: 'cm-pm-actions' }, pin(c),
            action('edit', t('pmEdit'), () => edit(c), { disabled: pm.busy }),
            action('delete', t('del'), () => { pm.target = c; navigate('delete'); }, {
              class: 'cm-btn sm cm-pm-alert', disabled: pm.busy || !Number.isSafeInteger(c.version),
            }),
          ),
          ...(c.pinned ? [el('div', { class: 'cm-muted', text: t('pmPinHint') })] : []),
          el('div', { class: 'cm-pm-choice cm-pm-move' },
            ...planes.map(p => {
              const active = p === plane && !isBug;
              const label = p === 'archive' && !active ? t('toArchive')
                : p === 'plane1' && l3.historicCheckpoint ? t('pmRestore') : names[p];
              return btn(label, () => move(c, p), { 'data-pm-move': p, 'aria-pressed': String(active),
                disabled: pm.busy || active || (p === 'plane2' && c.pinned) });
            }),
            btn(t('pmBug'), () => move(c, 'plane1', 'active_defect_subtask'), {
              'data-pm-move': 'bug', 'aria-pressed': String(isBug), disabled: pm.busy || isBug,
            })),
        );
        if (l3.truncated) panel.append(el('div', { class: 'cm-muted', text: t('pmTruncated') }));
        if (c.layer2Summary && c.layer2Summary !== l3.fullText) panel.append(lines(c.layer2Summary));
        const recent = lastProcessingForChat();
        if (recent?.changes?.some(row => row.topicId === c.topicId)) {
          panel.append(renderProcessingStatus(recent, () => {
            pm.trail = [];
            state.openCardId = '';
            pm.card = null;
            navigate('changes');
          }));
        }
        const reopen = pm.reopenSource != null;
        pm.reopenSource = null;
        detail(t('pmOrigin'), c.sourceAnchors, (a, index) => {
          const uid = a.sessionUid || a.session_uid;
          const title = a.title || chatName(uid) || t('cmCtxChat');
          const ide = sourceName(a.source || uid?.split(':')[0]);
          if (!uid || a.turnFrom == null) return lines(ide, title, t('pmNoExcerpt'));
          return btn('', () => {
            pm.reading = { id: c.topicId, uid, title, index, anchor: a, pages: [], offset: 0 };
            state.chrDrawer = 'excerpt';
            void readExcerpt(pm.reading);
          }, { class: 'cm-pm-reference', 'data-pm-anchor': index, disabled: pm.busy },
            el('span', { class: 'cm-pm-grow' },
              el('strong', { text: title }),
              el('span', { class: 'cm-muted', text: [ide, refLabel(a),
                t(a.precision === 'turn' ? 'pmWholeTurn' : a.precision === 'message' ? 'pmOriginal' : 'pmLegacyRef')]
                .filter(Boolean).join(' · ') })),
            el('span', { class: 'cm-pm-read', text: t('pmRead') + ' ›' }));
        }, reopen);
        if (!c.sourceAnchors?.length && (at || l3.historicCheckpoint) && c.lastSource !== 'user') {
          panel.append(el('div', { class: 'cm-muted', 'data-pm-missing-origin': '1', text: t('pmNoExcerpt') }));
        }
        if (l3.fullText) panel.append(el('div', { class: 'cm-pm-block', 'data-pm-body': '1' },
          el('strong', { text: t('pmFull') }), lines(l3.fullText)));
        if (l3.goal) panel.append(el('div', { class: 'cm-pm-block' }, el('strong', { text: t('goal') }), lines(l3.goal)));
        if (l3.rationale) panel.append(el('div', { class: 'cm-pm-block' }, el('strong', { text: t('pmWhy') }), lines(l3.rationale)));
        detail(t('facts'), l3.canonFacts, f => lines(f.id, f.text, f.steps?.length ? '#' + f.steps.join(', #') : ''), true);
        if (l3.nextSteps?.length) panel.append(el('div', { class: 'cm-pm-block' },
          el('strong', { text: t('pmNext') }), el('ol', { class: 'cm-pm-steps' }, ...l3.nextSteps.map(text => el('li', { text })))));
        if (l3.adoptedBranch) detail(t('adopted'), [l3.adoptedBranch], branch);
        detail(t('rejected'), l3.rejectedAlternatives, branch);
        detail(t('pmFailuresTitle'), l3.scopedFailures, fail => {
          const active = (fail.status || 'active') === 'active';
          return el('div', { class: 'cm-pm-bar' },
            el('div', { class: 'cm-pm-grow' },
              el('strong', { text: (fail.module ? `[${fail.module}] ` : '') + fail.approach }),
              lines(fail.whyFailed, fail.revisitWhen ? t('pmFailureRevisit') + ': ' + fail.revisitWhen : '')),
            btn(t(active ? 'pmFailureMarkMet' : 'pmFailureReactivate'), () => write(c, {
              action: 'set_failure_status', failureId: fail.id, failureStatus: active ? 'revisit_met' : 'active',
            }), { disabled: pm.busy }));
        }, true);
        const conflictLinks = (c.links || []).filter(l => l.relation === 'conflicts_with' || l.relation === 'contradicts');
        if (conflictLinks.length || c.state === 'disputed_awaiting_proof' || l3.sycophancyFlip) {
          const cfBox = el('div', { class: 'cm-card cm-pm-block', 'data-pm-conflict-resolver': '1' },
            el('strong', { text: '⚠ ' + t('pmConflictBoxTitle') }),
          );
          if (l3.sycophancyFlip) {
            cfBox.append(lines(l3.sycophancyFlip.originalClaim + ' → ' + l3.sycophancyFlip.flippedClaim));
          }
          if (conflictLinks.length) {
            for (const cl of conflictLinks) {
              cfBox.append(el('div', { class: 'cm-pm-bar' },
                el('span', { class: 'cm-muted', text: cl.title || cl.topicId }),
                action('resolve-conflict', t('pmConflictKeepThis'), () => write(c, {
                  action: 'resolve_conflict', loserTopicId: cl.topicId,
                }, () => { pm.notice = t('pmConflictResolved'); }), { class: 'cm-btn sm primary', disabled: pm.busy })));
            }
          } else {
            cfBox.append(action('resolve-conflict', t('pmConflictClearDispute'), () => write(c, {
              action: 'resolve_conflict',
            }, () => { pm.notice = t('pmConflictResolved'); }), { class: 'cm-btn sm primary', disabled: pm.busy }));
          }
          panel.append(cfBox);
        }
        detail(t('pmOptions'), l3.optionBranches?.filter(b => b.status !== 'adopted'
          && !l3.rejectedAlternatives?.some(r => r.id === b.id)), branch);
        const openDefects = l3.knownDefects?.filter(d => !resolvedDefect(d)).length;
        detail(t('defects'), l3.knownDefects, def => {
          const resolved = resolvedDefect(def);
          return el('div', { class: 'cm-pm-bar' }, lines(def.title, def.description, def.resolutionNote),
            btn(t(resolved ? 'pmReopen' : 'pmResolved'), () => write(c, {
              action: 'set_defect_status', defectId: def.id, defectStatus: resolved ? 'open' : 'resolved',
            }), { disabled: pm.busy }));
        }, false, openDefects && openDefects < l3.knownDefects.length ? ' · ' + t('pmOpenDefects') + ' ' + openDefects : '');
        const relation = link => {
          const incoming = link.direction === 'in';
          const labels = {
            subtopic_of: incoming ? 'pmSubtopic' : 'pmParent', parent_of: incoming ? 'pmParent' : 'pmSubtopic',
            depends_on: incoming ? 'pmRequired' : 'pmDepends', conflicts_with: 'pmConflicting',
            supersedes: incoming ? 'pmReplaced' : 'pmSupersedes', superseded_by: incoming ? 'pmSupersedes' : 'pmReplaced',
            defect_of: incoming ? 'pmBug' : 'pmParent',
          };
          return labels[link.relation] ? t(labels[link.relation]) : '';
        };
        async function follow(link, button) {
          const id = link.topicId;
          const live = () => current() && button.isConnected && state.openCardId === c.topicId && state.chrDrawer === 'detail';
          button.disabled = true;
          try {
            const other = allCards.find(x => x.topicId === id) || await getDetail(id);
            if (!live()) return;
            if (!other) { showToast(t('pmUnavailable'), true); return; }
            (pm.trail ||= []).push({ card: c, plane });
            state.openCardId = id; pm.card = other; pm.cardPlane = planeOf(other); navigate('detail');
          } catch (err) {
            if (live()) showToast(errText(err), true);
          } finally { if (live()) button.disabled = false; }
        }
        detail(t('pmRelated'), c.links, link => btn([relation(link), link.title || link.topicId].filter(Boolean).join(' · '),
          e => void follow(link, e.currentTarget), { 'data-pm-link': link.topicId, disabled: pm.busy }));
        detail(t('files'), c.linkedFiles, file => lines(file));
        detail(t('navMedia'), c.linkedMedia, media => btn(media, () => copyText(media, t('copied')), { title: t('copyAddr') }));
        detail(t('pmHistory'), l3.transformationLineage?.slice().reverse(), line => lines(line));
        const versions = c.revisions || [];
        if (versions.length) {
          // The list carries cheap revision metadata. Request old text only
          // when the user expands the history, and never mix two versions.
          const revision = v => {
            const heading = lines('v' + v.version, stamp(v.created_at), v.change_reason, v.actor);
            const before = v.facts || [];
            const after = (l3.canonFacts || []).map(f => f.text);
            const compare = (label, oldValue, newValue) => oldValue === newValue ? null :
              el('div', { class: 'cm-pm-block' },
                el('strong', { text: label }),
                oldValue ? el('div', { class: 'cm-muted' }, el('strong', { text: t('pmBefore') }), lines(oldValue)) : null,
                newValue ? el('div', {}, el('strong', { text: t('pmAfter') }), lines(newValue)) : null);
            return el('div', { class: 'cm-pm-block' }, heading,
              v.fullText !== undefined && v.version < c.version ? el('details', { 'data-pm-compare': v.version },
                el('summary', { text: t('pmCompare') + ' · v' + v.version + ' → v' + c.version }),
                compare(t('pmTitle'), v.title, c.title),
                compare(t('summary'), v.layer2Summary, c.layer2Summary),
                compare(t('facts'), before.filter(f => !after.includes(f)).join('\n'), after.filter(f => !before.includes(f)).join('\n')),
                compare(t('pmFull'), v.fullText, l3.fullText),
                action('restore-version', t('pmRestoreRevision') + ' v' + v.version, () =>
                  write(c, { action: 'undo', restoreVersion: v.version }), { disabled: pm.busy }))
                : v.fullText ? el('details', {}, el('summary', { text: t('pmFull') }), lines(v.fullText)) : null);
          };
          const rows = el('div', { class: 'cm-pm-block' }, ...versions.map(revision));
          let loaded = versions.some(v => v.fullText !== undefined);
          const status = el('div', { class: 'cm-muted', role: 'status' });
          const loadVersions = async e => {
            if (loaded || !e.currentTarget.open || !rows.isConnected) return;
            loaded = true;
            rows.setAttribute('aria-busy', 'true');
            status.textContent = t('loading');
            rows.append(status);
            try {
              const snapshot = await getDetail(c.topicId);
              if (!current() || !rows.isConnected) return;
              if (!snapshot || snapshot.version !== c.version) {
                status.textContent = t(snapshot ? 'pmConflict' : 'pmUnavailable');
              } else rows.replaceChildren(...(snapshot.revisions || versions).map(revision));
            } catch (err) {
              loaded = false;
              status.textContent = errText(err);
            } finally { rows.removeAttribute('aria-busy'); }
          };
          panel.append(el('details', { class: 'cm-pm-details', ontoggle: loadVersions },
            el('summary', { text: t('pmVersions') + ' (' + versions.length + ')' }), rows));
        }
        const prev = versions.find(v => v.version === c.version - 1);
        if (prev) panel.append(action('undo', t('undo') + ' → v' + prev.version, () =>
          write(c, { action: 'undo' }), { disabled: pm.busy }));
        return panel;
      }

      const scope = state.chrViewScope || 'all', filter = state.chrViewSource || 'all';
      const totals = ch.viewTotals || { all: counts.total || 0 };
      if (pm.previousPage !== state.chronicle) pm.previousPage = null;
      const awaitingView = !!pm.previousPage;
      const list = awaitingView ? [] : state.chrViewPinned ? allCards.filter(c => c.pinned)
        : state.plane === 'all' ? allCards : allCards.filter(c => planeOf(c) === state.plane);
      const isolated = memPol.isChatIsolated || isProjectless;
      const activeSources = [...new Set([host, ...(!isolated && memPol.includeExternal ? memPol.externalSources || [] : [])])];
      const chat = ch.activeSession?.displayTitle || ch.activeSession?.title || ov.activeSession?.displayTitle || ov.activeSession?.title || '';
      const chatLabel = chat && t('cmCtxChat') + ' «' + chat + '»';
      panel.append(
        el('div', { class: 'cm-pm-bar cm-pm-strip' },
          el('div', { class: 'cm-pm-grow' },
            el('div', { class: 'cm-pm-status', title: activeSources.map(k => sources[k]).join(' · '),
              'data-memory-state': verified || waiting ? hook.state : undefined },
              el('strong', { class: automatic ? 'is-active' : '', text: waiting && !paused ? t('pmAuto') : statusBadgeLabel }),
              ' · ' + (isProjectless ? t('standaloneChat') : isolated ? t('pmPrivate') : t('scopeProject')),
              !isolated ? ' · ' + t('pmEnvironmentCount', { n: activeSources.length }) : null),
            el('div', { class: 'cm-muted cm-pm-chat' },
              chatLabel ? el('span', { text: chatLabel, title: chatLabel }) : null,
              el('span', { text: (chatLabel ? '· ' : '') + (sources[host] || host) })),
            waiting ? el('div', { class: 'cm-muted cm-pm-verify' }, t('codexState_trusted_unverified'),
              btn(t('pmVerify'), () => {
                state.settingsFromView = 'chronicle';
                controller.setView('settings', { settingsTab: 'memory' });
              }, { class: 'cm-link-btn', 'data-action': 'verify-memory' })) : null,
          ),
          el('div', { class: 'cm-row' },
            action('preview', t('pmPreview'), () => { pm.previewLast = false; void openContextPreview(); }),
            btn(t('pmConfigure'), () => navigate('settings'), {
              title: t('modeSettings'), 'data-action': 'chronicle-settings',
            }),
          ),
        ),
      );
      const processing = renderProcessingStatus(lastProcessingForChat(), () => {
        state.processingFromDiagnostics = false;
        navigate('changes');
      });
      if (processing) panel.append(processing);
      if (isProjectless) {
        panel.append(el('div', { class: 'cm-pm-bar' },
          el('span', { class: 'cm-muted cm-pm-grow', text: t('standaloneHint') }),
          btn(t('linkToProject'), () => navigate('assign'), { 'data-action': 'assign-project' })));
      } else {
        panel.append(el('div', { class: 'cm-pm-scope-line' },
          el('div', { class: 'cm-pm-scope', role: 'group', 'aria-label': t('pmShow') },
          ...['all', 'chat'].map(id => btn('', () => {
            if (scope !== id) void changeView('all', { chrViewScope: id });
          }, { class: 'cm-pm-tab', 'data-pm-view': id, 'aria-pressed': String(scope === id), title: t('pmScopeHint') },
          el('span', { text: id === 'all' ? t('scopeProject') : t('pmFromChat') }), el('b', { text: totals[id] ?? '—' }))))));
      }
      const search = el('input', { class: 'cm-input', type: 'search', placeholder: t('pmSearch'), 'aria-label': t('pmSearch'),
        'data-pm-search': '1', value: pm.query, maxlength: 300, autocomplete: 'off',
        oninput: e => {
          pm.query = e.target.value;
          pm.caret = e.target.selectionStart;
          clearTimeout(pm.searchTimer);
          if (e.isComposing) return;
          pm.searchTimer = setTimeout(() => {
            if (!current() || state.view !== 'chronicle' || state.chrDrawer) return;
            void changeView(pm.query.trim() || scope !== 'all' || filter !== 'all' ? 'all' : 'plane1');
          }, 200);
        },
        onkeydown: e => {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault(); void changeView('all');
        },
        onfocus: () => { pm.searchFocus = true; },
        onblur: e => {
          // A controller refresh detaches the focused field as part of its render.
          // Only a deliberate focus change should end the user's search.
          const input = e.target;
          if (e.relatedTarget) pm.searchFocus = false;
          else queueMicrotask(() => { if (input.isConnected) pm.searchFocus = false; });
        },
        onselect: e => { pm.caret = e.target.selectionStart; },
      });
      if (pm.searchFocus) queueMicrotask(() => {
        if (!current() || !search.isConnected) return;
        search.focus({ preventScroll: true });
        const caret = pm.caret ?? pm.query.length;
        search.setSelectionRange(caret, caret);
      });
      const filtered = !!pm.query || filter !== 'all';
      const hints = { plane1: t('p1Hint'), plane2: t('p2Hint'), plane3: t('p3Hint'), archive: t('archHint') };
      const headings = { plane1: t('pmFocusHint'), plane2: t('pmParkHint'), plane3: t('pmLaterHint'), archive: t('pmArchiveHint') };
      const keyName = state.chrViewPinned ? 'pinned' : state.plane;
      const tab = id => btn('', () => {
        if (id === 'pinned' && state.chrViewPinned) void changeView('all');
        else if (id !== keyName) void changeView(id);
      }, { class: 'cm-pm-tab', 'data-pm-plane': id, 'aria-pressed': String(keyName === id),
        title: hints[id] || t('pmPinHint') },
      id === 'pinned' ? null : el('b', { text: awaitingView ? '—' : counts[id] || 0 }),
      el('span', { text: names[id] }), id === 'pinned' ? el('b', { text: awaitingView ? '—' : counts.pinned || 0 }) : null);
      const total = ch.page?.total ?? counts[keyName] ?? list.length;
      if (!drawer && !loading && state.overview) {
        const cap = computeAiCapabilityState(ov);
        const openModels = () => {
          state.settingsFromView = 'chronicle';
          controller.setView('settings', { settingsTab: 'models' });
        };
        if (cap.provErr) {
          panel.append(renderCompletenessStrip({
            id: 'chronicle',
            n: 1,
            total: 3,
            badge: t('compMemBadge', { n: 1, total: 3 }),
            text: t('compMemErrHint'),
            stateKind: 'error',
            actionLabel: t('compBtnFixModel'),
            actionId: 'comp-chronicle-fix-model',
            onAction: openModels,
          }));
        } else if (!cap.hasAi) {
          panel.append(renderCompletenessStrip({
            id: 'chronicle',
            n: 1,
            total: 3,
            badge: t('compMemBadge', { n: 1, total: 3 }),
            text: t('compMemHintOffline'),
            stateKind: 'partial',
            actionLabel: t('compBtnSetupModel'),
            actionId: 'comp-chronicle-setup-model',
            onAction: openModels,
          }));
        } else if (!cap.hasDecision2) {
          panel.append(renderCompletenessStrip({
            id: 'chronicle',
            n: 2,
            total: 3,
            badge: t('compMemBadge', { n: 2, total: 3 }),
            text: t('compMemHintNoDecision', { engine: cap.engineLabel }),
            stateKind: 'partial',
            actionLabel: t('compBtnSetupModel'),
            actionId: 'comp-chronicle-setup-model',
            onAction: openModels,
          }));
        } else {
          panel.append(renderCompletenessStrip({
            id: 'chronicle',
            n: 3,
            total: 3,
            badge: t('compMemBadge', { n: 3, total: 3 }),
            text: t('compMemFull', { engine: cap.engineLabel }),
            stateKind: 'full',
          }));
        }
      }
      panel.append(
        el('div', { class: 'cm-pm-controls' },
          search,
          el('select', { class: 'cm-select', 'aria-label': t('pmAllSources'), 'data-pm-source': '1',
            onchange: e => void changeView('all', { chrViewSource: e.target.value }),
          }, ...Object.entries({ all: t('pmAllSources'), ...sources }).map(([id, label]) => {
            const n = id === 'all' ? totals[scope] : ch.sourceCounts?.[id]?.cards;
            return el('option', { value: id, selected: id === filter, text: label + (n !== undefined ? ' · ' + n : '') });
          })),
        ),
        el('div', { class: 'cm-pm-counts', role: 'group', 'aria-label': title }, ...planes.map(tab)),
        el('div', { class: 'cm-pm-bar cm-pm-heading' },
          filtered ? action('clear', t('pmClear'), () => {
            pm.query = ''; pm.caret = 0;
            void changeView(scope === 'chat' ? 'all' : 'plane1', { chrViewSource: 'all' });
          }) : el('div', { class: 'cm-muted cm-pm-grow', 'aria-live': 'polite', title: t('pmShown', { n: list.length, total }),
            text: awaitingView ? t('loading') : headings[keyName] || t('pmShown', { n: list.length, total }) }),
          tab('pinned'),
        ),
      );
      if (awaitingView && !loading) {
        panel.append(action('retry', t('cmCtxRetry'), () => loadChronicle(true)));
      } else if (!list.length && !session && ['codex','claude'].includes(host) && !filtered) {
        panel.append(el('div', { class: 'cm-empty' }, el('strong', { text: t('noActiveChatTitle') }),
          el('div', { text: t('noActiveChatDesc') })));
      } else if (!list.length) {
        const totalProjectCards = Number(totals.project || 0) + Number(totals.chat || 0);
        const prefsHost = wizardPreferences(host);
        const projList = Array.isArray(ch.projects) && ch.projects.length ? ch.projects : (ov.projects || []);
        const curProjObj = Array.isArray(projList) ? projList.find((p) => p.projectKey === activePk) : null;
        const totalProjectChats = Math.max(
          Number(curProjObj?.sessionCount || 0),
          Number(ch.siblingChatsCount || 0),
          session ? 1 : 0,
        );
        const allIndexedChats = Number(ov.stats?.sessions || totalProjectChats || 0);
        const hasAiEngine = Boolean(
          ov.hasAiProvider
          || (provMode && provMode !== 'off')
          || (Array.isArray(cfgCh.routing?.cliEnabled) && cfgCh.routing.cliEnabled.length > 0)
          || ov.recordingProfiles?.[host]?.engine
        );
        const isSearchOnlyChoice = Boolean(prefsHost?.wizardCompleted && (!hasAiEngine || injMode === 'on_demand'));
        const showQuickStart = !loading && !filtered && totalProjectCards === 0 && (!hasAiEngine || (injMode === 'on_demand' && !cfgCh.injectModeExplicit)) && !isSearchOnlyChoice;
        const showWarmup = !loading && !filtered && !showQuickStart && totalProjectCards === 0 && hasAiEngine && !isProjectless && activePk && activePk !== 'all' && totalProjectChats >= 1 && typeof adapter.historySync === 'function';

        if (showQuickStart) {
          const qsCard = el('div', { class: 'cm-card', 'data-panel': 'chronicle-quickstart', style: 'gap:8px;padding:12px;' },
            el('strong', { style: 'font-size:12.6px;color:var(--cm-fg);', text: t('qsPausedTitle') }),
            el('div', {
              class: 'cm-muted',
              style: 'font-size:11.4px;line-height:1.45;',
              text: allIndexedChats > 0 ? t('qsPausedSub', { n: allIndexedChats }) : t('qsPausedSubEmpty'),
            }),
          );
          if (typeof adapter.manageKey === 'function') {
            const qsKeyInp = el('input', {
              type: 'password',
              class: 'cm-input',
              placeholder: t('wizS2KeyPh'),
              'data-action': 'qs-gemini-input',
              style: 'flex:1;min-width:140px;',
              disabled: pm.busy,
            });
            qsCard.append(
              el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap;' },
                qsKeyInp,
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm primary',
                  'data-action': 'qs-gemini-save',
                  disabled: pm.busy,
                  text: t('qsEnableGeminiBtn'),
                  onclick: async () => {
                    const kv = qsKeyInp.value.trim();
                    if (!kv) { showToast(t('wizS2KeyPh'), true); return; }
                    pm.busy = true; render();
                    try {
                      const r = await adapter.manageKey({ action: 'add', label: 'Primary', keyValue: kv, targetIde: host, markWizardCompleted: true });
                      if (!r?.ok) { showToast(r?.error || t('prefSaveError'), true); return; }
                      qsKeyInp.value = '';
                      showToast(r.autoActivated ? t('qsAutoActivatedToast') : t('saved'));
                      await loadOverview(true);
                      await loadChronicle(true);
                    } finally {
                      pm.busy = false; render();
                    }
                  },
                }),
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm ghost',
                  text: t('wizGetKeyBtn'),
                  onclick: () => openExternal('https://aistudio.google.com/apikey'),
                }),
              ),
            );
          }
          const cliMap = (ov.cliTools && typeof ov.cliTools === 'object') ? ov.cliTools : (ov.provider?.cliTools || {});
          const cliOrder = [host, 'agy', 'codex', 'claude', 'gemini'].filter((v, i, a) => a.indexOf(v) === i);
          const cliLabels = { agy: 'AntiGravity CLI (agy)', codex: 'Codex CLI', claude: 'Claude CLI', gemini: 'Gemini CLI' };
          const bestCliId = cliOrder.find((id) => cliLabels[id] && cliMap[id]?.installed) || '';
          if (bestCliId && typeof adapter.saveConfig === 'function') {
            qsCard.append(
              el('div', { style: 'display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid var(--cm-border);' },
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm',
                  'data-action': 'qs-enable-cli',
                  disabled: pm.busy,
                  text: t('qsUseCliBtn', { cli: cliLabels[bestCliId] }),
                  onclick: async () => {
                    pm.busy = true; render();
                    try {
                      if (typeof adapter.testProvider === 'function') {
                        const probe = await adapter.testProvider({ provider: 'cli:' + bestCliId, targetIde: host });
                        if (probe && !probe.ok) {
                          const msg = probe.authRequired
                            ? t('cliAuthRequiredHint', { cmd: probe.authCommand || bestCliId })
                            : (probe.error || t('prefSaveError'));
                          showToast(msg, true);
                          return;
                        }
                      }
                      const res = await adapter.saveConfig({
                        targetIde: host,
                        provider: 'cli:' + bestCliId,
                        recordEnabled: true,
                        injectMode: 'every_turn',
                      });
                      if (!res?.ok) { showToast(res?.error || t('prefSaveError'), true); return; }
                      if (typeof adapter.saveUiPrefs === 'function') {
                        await adapter.saveUiPrefs({ targetIde: host, wizardCompleted: true, wizardDeferred: false, welcomeDismissed: true });
                      }
                      showToast(t('saved'));
                      await loadOverview(true);
                      await loadChronicle(true);
                    } finally {
                      pm.busy = false; render();
                    }
                  },
                }),
                el('div', { class: 'cm-muted', style: 'font-size:10.8px;line-height:1.4;', text: t('qsUseCliNote') }),
              ),
            );
          }
          if (typeof adapter.saveUiPrefs === 'function') {
            qsCard.append(
              el('div', { class: 'cm-row', style: 'padding-top:4px;justify-content:flex-end;' },
                el('button', {
                  type: 'button',
                  class: 'cm-link-btn muted',
                  'data-action': 'qs-search-only',
                  disabled: pm.busy,
                  text: t('qsSearchOnlyBtn'),
                  onclick: async () => {
                    pm.busy = true; render();
                    try {
                      await adapter.saveUiPrefs({ targetIde: host, wizardCompleted: true, wizardDeferred: false, welcomeDismissed: true });
                      if (typeof adapter.saveConfig === 'function') {
                        await adapter.saveConfig({ targetIde: host, injectMode: 'on_demand' });
                      }
                      await loadOverview(true);
                    } finally {
                      pm.busy = false; render();
                    }
                  },
                }),
              ),
            );
          }
          panel.append(qsCard);
        } else if (showWarmup) {
          panel.append(
            el('div', { class: 'cm-card', 'data-panel': 'chronicle-warmup', style: 'gap:8px;padding:12px;' },
              el('strong', { style: 'font-size:12.6px;color:var(--cm-fg);', text: t('qsWarmupTitle') }),
              el('div', { class: 'cm-muted', style: 'font-size:11.4px;line-height:1.45;', text: t('qsWarmupSub', { n: totalProjectChats }) }),
              el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap;' },
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm primary',
                  'data-action': 'qs-warmup-5',
                  disabled: pm.busy || state.switchingChat,
                  text: t('qsWarmupBtn'),
                  onclick: () => { void startQuickHistorySync(ch, session, activePk, 5); },
                }),
              ),
            ),
          );
        } else {
          panel.append(el('div', { class: 'cm-empty', text: loading ? t('loading') : t('noCards') }));
        }
      } else {
        const cards = el('div', { 'aria-busy': String(loading) });
        for (const c of list) {
          const summary = c.layer2Summary || c.layer3?.fullText;
          cards.append(el('div', { class: 'cm-pm-line' },
            btn('', () => {
              pm.trail = []; pm.card = c; pm.cardPlane = planeOf(c);
              state.openCardId = c.topicId;
              navigate('detail');
            }, { class: 'cm-pm-row', 'data-pm-open': c.topicId },
              el('strong', { text: c.title || c.topicId }),
              summary && summary !== c.title ? el('span', { class: 'cm-pm-abstract', text: summary }) : null,
              tags(c)),
            el('div', { class: 'cm-pm-tools' },
              btn('', () => edit(c, true), { class: 'cm-btn sm', 'data-pm-edit': c.topicId, disabled: pm.busy,
                'aria-label': t('pmEdit') + ' · ' + c.title, title: t('pmEdit') }, toolIcon('edit')),
              pin(c, true))));
        }
        panel.append(cards);
      }
      if (!awaitingView && (ch.page?.hasMore || (ch.page?.offset || 0) > 0)) {
        panel.append(el('div', { class: 'cm-pm-bar' },
          el('span', { class: 'cm-muted', role: 'status', text: t('pmShown', { n: list.length, total }) }),
          ch.page.hasMore ? action('more', t('pmMore'), () => loadChronicle(true, { append: true }), { disabled: loading }) : null));
      }
      const canExtract = Boolean(session && typeof adapter.extractChronicle === 'function');
      panel.append(el('div', { class: 'cm-pm-bar cm-pm-foot' },
        action('refresh', t(canExtract ? 'pmRefresh' : 'refresh'), async () => {
          if (!canExtract) { await loadChronicle(false); return; }
          if (state.extractBusy) return;
          state.extractBusy = true; render();
          try {
            const r = await adapter.extractChronicle({ projectKey: activePk, sessionUid: session, hostSource: host });
            if (!current()) return;
            const note = { awaiting_final: 'pmWaitingFinal', already_processed: 'pmAlreadyProcessed' }[r?.reason || r?.skipped];
            if (note) showToast(t(note));
            else showToast(r?.ok ? t('pmChanged') + ' (+' + (r.appliedCount || 0) + ')' : errText(r), !r?.ok);
            await loadChronicle(false);
          } catch (err) {
            if (current()) showToast(errText(err), true);
          } finally { state.extractBusy = false; render(); }
        }, { title: t(canExtract ? 'extractChat' : 'refresh'), disabled: state.extractBusy || loading || pm.busy }),
        historyButton(ch, session, activePk),
        typeof adapter.consolidateMemory === 'function' ? action('consolidate', t('pmTidyBtn'), () => {
          pm.tidyPlan = null;
          pm.tidyError = '';
          navigate('consolidate');
          void runTidyPreview(true);
        }, { disabled: loading || pm.busy }) : null,
        !isProjectless && branchCardsCount > 0 ? btn(t('mergeBranch') + ' · ' + branchCardsCount, () => void openMergeDrawer(),
          { 'data-action': 'branch-merge', disabled: !session || loading || pm.busy }) : null,
      ));
      // WebUI-only optional session switcher (never shown inside Codex / AGY bound panes)
      if (ov.recentSessions && ov.recentSessions.length > 1 && opts.allowSessionPicker !== false) {
        panel.append(
          el('select', {
            class: 'cm-select', 'aria-label': t('boundChat'),
            onchange: (e) => {
              const chosen = (ov.recentSessions || []).find((s) => s.session_uid === e.target.value);
              state.sessionUid = e.target.value;
              state.chronicle = null;
              state.chrViewSource = state.chrViewScope = 'all'; state.plane = 'plane1';
              state.chrViewQuery = ''; state.chrViewPinned = false;
              if (opts.allowSessionPicker && chosen?.source) state.hostSource = chosen.source;
              resetCompactSession(e.target.value);
              state.projectKey = chosen?.project_key || 'global-unassigned';
              void loadOverview(true);
              void loadChronicle(false);
            },
          }, ...ov.recentSessions.slice(0, 25).map((s) => el('option', {
            value: s.session_uid, selected: s.session_uid === state.sessionUid,
            text: `[${String(s.source || '').toUpperCase()}] ${(s.title || s.session_uid).slice(0, 56)}`,
          }))),
        );
      }
      return panel;
    }
