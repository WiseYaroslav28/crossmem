    // Track per-session context drops so Smart /compact savings (`84% → 22% (−124k)`)
    // appear immediately on the shared context card and WebUI header bar.
    function trackCompactionSavings(sessionUid, ctx) {
      const uid = String(sessionUid || '').trim();
      if (!uid || !ctx || ctx.loading || ctx.awaitingUsage || ctx.available === false || ctx.limitEstimated) {
        return null;
      }
      const used = Number(ctx.tokensUsed ?? ctx.contextUsed);
      const limit = Number(ctx.contextLimit);
      if (!(limit > 0) || !(used >= 0) || (ctx.hasExactTokens === false && !(used > 0))) return null;
      const pct = Math.max(0, Math.min(100, Math.round(ctx.percent ?? used / limit * 100)));
      const prev = state.ctxDropTrack;
      if (prev && prev.sessionUid === uid) {
        const dropPct = prev.pct - pct;
        const savedTokens = prev.used > 0 ? Math.max(0, prev.used - used) : 0;
        if (dropPct >= 15 && (prev.used > 0 ? savedTokens >= 10_000 : dropPct >= 25)) {
          state.lastCompactSavings = {
            sessionUid: uid,
            fromPct: prev.pct,
            toPct: pct,
            savedTokens,
            at: Date.now(),
          };
        } else if (state.lastCompactSavings?.sessionUid === uid && pct >= state.lastCompactSavings.fromPct - 5) {
          state.lastCompactSavings = null;
        }
      }
      state.ctxDropTrack = { sessionUid: uid, pct, used };
      return state.lastCompactSavings?.sessionUid === uid ? state.lastCompactSavings : null;
    }

    // Context monitor shared by all embedded panels.
    // A title and the numbers below it must refer to the same conversation.
    function currentUsage(ov) {
      const ctx = ov.contextUsage;
      if (ctx?.awaitingUsage) return ctx;
      if (state.liveChat?.isSideChat && (ov.activeSession?.isNewEmptyChat || !ctx?.available
          || !(ctx.contextLimit > 0) || !(ctx.tokensUsed > 0))) {
        return state.liveChat.nativeUsage || { available: false };
      }
      return ctx;
    }

    // A subscription belongs to exactly one visible, pinned pane. The adapter
    // sends an initial snapshot, so navigation and reconnects cannot miss a change.
    let contextSubscription;
    let contextRevision = 0;
    function stopContextRefresh() {
      const old = contextSubscription;
      contextSubscription = null;
      old?.dispose?.();
    }

    function syncContextSubscription() {
      const sessionUid = state.sessionUid;
      const ov = state.overview;
      const prefs = ov?.uiPrefs || ov?.config?.ui || {};
      if (disposed || typeof adapter.subscribeContextUsage !== 'function' || state.hostSource !== 'codex'
          || document.hidden || !state.pinnedLiveRoute || !sessionUid || sessionUid !== ov?.activeSession?.sessionUid
          || state.liveIsNewEmptyChat || prefs.overlayEnabled === false || prefs.ctxEnabled === false) {
        stopContextRefresh();
        return;
      }
      if (contextSubscription?.sessionUid === sessionUid) return;
      stopContextRefresh();
      const sub = contextSubscription = { sessionUid };
      try {
        sub.dispose = adapter.subscribeContextUsage({ sessionUid }, reply => {
          const next = reply?.contextUsage;
          const current = state.overview;
          if (disposed || sub !== contextSubscription || !state.pinnedLiveRoute
              || !reply?.ok || !next || reply.sessionUid !== sessionUid
              || state.sessionUid !== sessionUid || current?.activeSession?.sessionUid !== sessionUid) return;
          if (JSON.stringify(current.contextUsage) === JSON.stringify(next)) return;
          ++contextRevision;
          current.contextUsage = next;
          if (next.available && next.hasExactTokens && next.tokensUsed > 0) current.activeSession.isNewEmptyChat = false;
          if (state.view === 'context') render();
          else emitHeaderSnapshot();
        });
      } catch { stopContextRefresh(); }
    }

    function chatIdentity(ctx, active) {
      const live = state.liveChat?.sessionUid === state.sessionUid ? state.liveChat : null;
      const side = Boolean(ctx.isSideChat || live?.isSideChat || active?.isSideChat);
      const selected = !state.switchingChat && active?.sessionUid === state.sessionUid;
      const label = ctx.chatTitle || live?.title || (selected && (active?.displayTitle || active?.title));
      return {
        title: String(label || '').replace(/\s+/g, ' ').trim(),
        side, split: Boolean(side || ctx.hasBranches || live?.split || active?.hasBranches),
      };
    }

    function renderChatTitle(panel, ctx, active) {
      const { title, side, split } = chatIdentity(ctx, active);
      if (!title && !split) return;
      const name = title || t(side ? 'cmCtxBranchSide' : 'cmCtxBranchMain');
      const canPick = ctx.hasBranches && typeof adapter.renderContextBranches === 'function';
      const expanded = Boolean(canPick && state.contextBranchesOpen);
      panel.append(el(canPick ? 'button' : 'div', {
        class: 'cm-usage-chat', title: name, 'data-action': 'context-title', 'data-side': String(side),
        ...(canPick ? {
          type: 'button', 'aria-expanded': String(expanded), 'aria-label': t('cmCtxBranchPick') + ' · ' + name,
          onclick: () => {
            state.contextBranchesOpen = !expanded;
            render();
            root.querySelector('.cm-usage-chat')?.focus?.({ preventScroll: true });
          },
        } : {}),
      }, svgIcon(side ? 'sideChat' : 'chat'),
      el('span', { class: 'cm-usage-chat-name', dir: 'auto', text: name }),
      canPick ? svgIcon('chevron') : null));
      if (expanded) {
        const list = adapter.renderContextBranches();
        if (list) panel.append(list);
      }
    }

    // Viewing the current window is always local. Only the separate scissors action
    // can request a plan, and it must target the chat whose figures are on screen.
    function renderContextView() {
      const ov = state.overview || {};
      const prefs = ov.uiPrefs || ov.config?.ui || {};
      const ctx = (adapter.getChatContext ? adapter.getChatContext() : currentUsage(ov)) || {};
      const pending = state.switchingChat || ctx.loading || ctx.awaitingUsage || (!state.overview && state.busy && !adapter.getChatContext);
      const active = ov.activeSession;
      const used = Number(ctx.tokensUsed ?? ctx.contextUsed);
      const limit = Number(ctx.contextLimit);
      const limitUnknown = Boolean(ctx.limitUnknown || !(limit > 0));
      const available = !pending && ctx.available !== false && used >= 0
        && (limit > 0 || (used > 0 && limitUnknown))
        && (ctx.hasExactTokens !== false || used > 0);
      const model = !pending && (ctx.modelName || ctx.model);
      const panel = el('div', { class: 'cm-panel cm-context', 'data-view': 'context' });
      const headline = el('div', { class: 'cm-usage-head' },
        el('div', { class: 'cm-usage-title' }, svgIcon('gauge'), t('cmCtxTitle')),
        model ? el('span', { class: 'cm-usage-model', text: model, title: model }) : null,
        el('button', { type: 'button', class: 'cm-icon-btn ghost', text: '✕', 'aria-label': t('wizClose'),
          onclick: () => opts.onClose ? opts.onClose() : controller.setView('chronicle') }),
      );
      panel.append(headline);
      renderChatTitle(panel, ctx, active);
      const expanded = Boolean(state.contextExpanded);
      function detailsToggle(track, label) {
        panel.append(el('button', {
          class: 'cm-usage-scale', type: 'button', 'aria-expanded': String(expanded), 'data-action': 'context-expand',
          onclick: () => {
            state.contextExpanded = !expanded;
            render();
            root.querySelector('.cm-usage-scale')?.focus?.({ preventScroll: true });
          },
        }, track, el('div', { class: 'cm-usage-bar-label' },
          el('strong', {}, t(expanded ? 'cmCtxCollapse' : 'cmCtxExpand'), svgIcon('chevron')),
          label ? el('span', { text: label }) : null,
        )));
      }
      function knownDetails() {
        if (!expanded) return;
        const note = ctx.breakdownPending ? 'cmCtxRestoringBreakdown'
          : available && state.hostSource === 'codex' && used > 0 ? 'cmCtxSummaryOnly' : 'cmCtxNoBreakdown';
        panel.append(el('div', { class: 'cm-usage-note', role: 'status', text: t(note) }));
        if (available && used <= limit) {
          const remaining = (ctx.hasExactTokens === false ? '~' : '') + fmtCompactCount(limit - used);
          panel.append(el('div', { class: 'cm-usage-item', 'data-ctx-remaining': '' },
            el('span', { class: 'cm-usage-label', text: t('cmCtxRemaining') }),
            el('strong', { text: remaining })));
        }
      }
      if (pending) {
        panel.append(el('div', { class: 'cm-empty', role: 'status', text: t(ctx.awaitingUsage ? 'scAwaitTokens' : 'cmCtxLoading') }));
        if (ctx.awaitingUsage && !state.switchingChat) {
          detailsToggle();
          knownDetails();
        }
        return panel;
      }
      if (ctx.lastCompactAt && Number.isFinite(Date.parse(ctx.lastCompactAt))) {
        panel.append(el('div', { class: 'cm-usage-note', 'data-compact-confirmed': '',
          text: t('scConfirmed') + ' · ' + new Date(ctx.lastCompactAt).toLocaleString(state.lang, { dateStyle: 'short', timeStyle: 'short' }) }));
      }
      const hasChat = Boolean(active?.sessionUid || ctx.convId) && !active?.isNewEmptyChat
        && (!state.liveChat?.isSideChat || (available && !ctx.indicatorOnly));
      const xr = available && used > 0 ? ctx.xray : null;
      if (!available) {
        panel.append(el('div', { class: 'cm-panel-head' },
          el('span', { class: 'cm-muted', text: t('cmCtxNoData') }),
          el('button', { type: 'button', class: 'cm-btn sm', text: t('cmCtxRetry'), 'data-action': 'context-retry',
            onclick: () => adapter.refreshChatContext ? adapter.refreshChatContext() : loadOverview(false) }),
        ));
        detailsToggle();
        knownDetails();
      } else if (limitUnknown) {
        const label = (n) => (ctx.hasExactTokens === false ? '~' : '') + fmtCompactCount(n);
        panel.append(el('div', { class: 'cm-usage-summary' },
          el('strong', { class: 'cm-usage-pct', text: label(used) }),
          el('span', { class: 'cm-usage-status', style: '--cm-level:var(--cm-muted)', text: t('cmCtxEstimated') }),
        ));
        panel.append(el('div', { class: 'cm-usage-note', 'data-ctx-limit-basis': 'unknown', text: t('cmCtxBasisEstimated') }));
      } else {
        const pct = Math.max(0, Math.min(100, Math.round(ctx.percent ?? used / limit * 100)));
          const limitEstimated = Boolean(ctx.limitEstimated);
        const savings = trackCompactionSavings(active?.sessionUid || ctx.convId || state.sessionUid, ctx);
        const threshold = Math.min(100, Math.max(1, Number(ctx.threshold || prefs.ctxAlertThreshold || 80)));
        const [status, color] = limitEstimated ? ['cmCtxEstimated', 'muted']
          : pct >= threshold ? ['cmCtxCritical', 'danger']
          : pct >= Math.max(40, threshold - 15) ? ['cmCtxWarning', 'amber'] : ['cmCtxOK', 'emerald'];
        const label = (n) => (ctx.hasExactTokens === false ? '~' : '') + fmtCompactCount(n);
        const limLabel = (limitEstimated ? '~' : '') + fmtCompactCount(limit);
        panel.append(el('div', { class: 'cm-usage-summary' },
          el('strong', { class: 'cm-usage-pct', text: (limitEstimated ? '~' : '') + pct + '%' }),
          el('span', { class: 'cm-usage-status', style: '--cm-level:var(--cm-' + color + ')', text: t(status) }),
          el('span', { class: 'cm-usage-count', title: used + ' / ' + (limitEstimated ? '~' : '') + limit },
            el('strong', { text: label(used) }), ' / ' + limLabel),
        ));
        if (savings) {
          const savText = savings.savedTokens > 0
            ? t('cmCtxCompactedBadge', { from: savings.fromPct, to: savings.toPct, saved: fmtCompactCount(savings.savedTokens) })
            : t('cmCtxCompactedShort', { from: savings.fromPct, to: savings.toPct });
          panel.append(el('div', { class: 'cm-usage-compacted', 'data-compact-savings': '1', role: 'status' },
            svgIcon('zap'),
            el('span', { text: savText }),
          ));
        }
        if (limitEstimated) {
          panel.append(el('div', { class: 'cm-usage-note', 'data-ctx-limit-basis': 'estimated', text: t('cmCtxBasisEstimated') }));
        } else if (ctx.fromLiveEndpoint && ctx.limitSource === 'opencode_live_input') {
          const fullWin = Number(ctx.fullContextWindow || 0);
          const basisText = fullWin > limit
            ? `${t('cmCtxBasisInputLimit')} (${fmtCompactCount(limit)} / ${fmtCompactCount(fullWin)})`
            : t('cmCtxBasisInputLimit');
          panel.append(el('div', { class: 'cm-usage-note', 'data-ctx-limit-basis': 'opencode_live_input', text: basisText }));
        }

        const segments = xr ? [
          ['base', 'Base', '#a78bfa', null], ['chat', 'Chat', '#38bdf8', xr.userMsgs],
          ['tools', 'Tools', '#fb923c', xr.toolSteps], ['media', 'Media', '#f472b6', xr.totalImages],
        ].map(([key, suffix, color, count]) => {
          const tokens = Number(xr[key + 'Tokens']);
          const name = t('cmCtx' + suffix) + (count > 0 ? ' (' + count + ')' : '');
          return { key, name, color, hint: t('cmCtxHint' + suffix), tokens, share: Math.round(tokens * 100 / used) };
        }) : [];
        const breakdown = segments.length && segments.every(s => Number.isFinite(s.tokens) && s.tokens >= 0)
          && segments.reduce((sum, s) => sum + s.tokens, 0) === used;
        const track = el('div', { class: 'cm-usage-track', 'data-threshold': threshold,
          style: '--cm-threshold:' + threshold + '%', 'aria-hidden': 'true' });
        if (breakdown) {
          for (const s of segments) {
            if (s.tokens) track.append(el('i', {
              style: '--cm-cat:' + s.color + ';width:' + (s.tokens * 100 / Math.max(limit, used)) + '%',
              title: s.name + ' · ' + s.tokens + ' (' + s.share + '%)',
            }));
          }
        } else {
          track.append(el('i', { style: '--cm-cat:var(--cm-' + color + ');width:' + pct + '%' }));
        }
        detailsToggle(track, t('cmCtxThreshold') + ' ' + threshold + '%');
        if (breakdown) {
          if (expanded) segments.sort((a, b) => b.tokens - a.tokens);
          const grid = el('div', { class: 'cm-usage-grid' + (expanded ? ' expanded' : '') });
          for (const s of segments) {
            const row = el('div', { 'data-ctx-category': s.key, 'data-tokens': s.tokens,
              title: s.name + ' · ' + s.tokens + ' · ' + s.hint, style: '--cm-cat:' + s.color },
              el('div', { class: 'cm-usage-item' },
                el('span', { class: 'cm-usage-label' }, svgIcon(s.key), s.name),
                el('strong', { text: fmtCompactCount(s.tokens) }),
                expanded ? el('span', { text: s.share + '%' }) : null,
              ));
            if (expanded) row.append(
              el('div', { class: 'cm-usage-track' }, el('i', { style: 'width:' + (s.tokens * 100 / used) + '%' })),
              el('div', { class: 'cm-usage-note', text: s.hint }),
            );
            grid.append(row);
          }
          panel.append(grid);
          if (expanded && xr.estimated) panel.append(el('div', { class: 'cm-usage-note', text: t('cmCtxEstimate') }));
        } else knownDetails();
        const metrics = [];
        const metric = (key, value, icon) => el('span', { 'data-metric': key }, icon, t(key), el('strong', { text: value }));
        if (Number.isFinite(ctx.cacheHitRate)) metrics.push(metric('cmCtxCached', ctx.cacheHitRate + '%', svgIcon('zap')));
        // AGY exposes uncached input directly. Codex includes cached tokens in input_tokens.
        const fresh = (active?.source || state.hostSource) === 'codex'
          ? (Number.isFinite(ctx.inputTokens) && Number.isFinite(ctx.cacheReadTokens)
              ? Math.max(0, ctx.inputTokens - ctx.cacheReadTokens) : null)
          : ctx.inputTokens;
        if (Number.isFinite(fresh)) metrics.push(metric('cmCtxFresh', fmtCompactCount(fresh)));
        if (Number.isFinite(ctx.outputTokens)) metrics.push(metric('cmCtxLast', fmtCompactCount(ctx.outputTokens)));
        if (metrics.length) panel.append(el('div', { class: 'cm-usage-meta' }, ...metrics));
      }
      if (hasChat && (ov.modules || ov.config?.modules)?.smartCompactEnabled !== false) {
        const after = xr && (xr.afterCompactEst ?? Math.max(12000, Math.round(xr.baseTokens * 1.05)));
        const save = after > 0 ? Math.round(100 * (1 - after / used)) : 0;
        panel.append(el('button', { type: 'button', class: 'cm-usage-action', 'data-action': 'context-compact',
          onclick: () => {
            if (blockBusyCompact()) return;
            resetCompactSession(active?.sessionUid || state.sessionUid);
            openCompactView();
          } },
          svgIcon('scissors'), t('scHeaderTitle'),
          state.compactLoading ? el('span', { class: 'cm-usage-saving', text: state.compactProgress?.total
            ? t('scPartsDone', { n: state.compactProgress.done, total: state.compactProgress.total }) : t('scProgressTitle') })
          : save >= 10 ? el('span', { class: 'cm-usage-saving', title: t('scEstimate'), text: '≈−' + save + '% (~' + fmtCompactCount(after) + ')' }) : null,
        ));
        panel.append(compactStatus());
      }
      if (!pending && state.overview) {
        const cap = computeAiCapabilityState(ov);
        const smartCompactOn = (ov.modules || ov.config?.modules)?.smartCompactEnabled !== false;
        const openModels = () => {
          state.settingsFromView = 'compact';
          controller.setView('settings', { settingsTab: 'models' });
        };
        if (cap.provErr) {
          panel.append(renderCompletenessStrip({
            id: 'context',
            n: 1,
            total: 2,
            badge: t('compCtxBadge', { n: 1, total: 2 }),
            text: t('compCtxErrHint'),
            stateKind: 'error',
            actionLabel: t('compBtnFixModel'),
            actionId: 'comp-context-fix-model',
            onAction: openModels,
          }));
        } else if (!cap.hasAi || !smartCompactOn) {
          panel.append(renderCompletenessStrip({
            id: 'context',
            n: 1,
            total: 2,
            badge: t('compCtxBadge', { n: 1, total: 2 }),
            text: t('compCtxHintOffline'),
            stateKind: 'partial',
            actionLabel: t('compBtnSetupModel'),
            actionId: 'comp-context-setup-model',
            onAction: openModels,
          }));
        } else {
          panel.append(renderCompletenessStrip({
            id: 'context',
            n: 2,
            total: 2,
            badge: t('compCtxBadge', { n: 2, total: 2 }),
            text: t('compCtxFull'),
            stateKind: 'full',
          }));
        }
      }
      return panel;
    }
