    // Smooth monotonic progress fill + live clock. Step counts come from the running job,
    // while the bar glides smoothly from 3% immediately so the UI never looks stuck at 0%.
    function computeSmoothProgressPct(stage, done, total, ms) {
      const sec = Math.max(0, ms / 1000);
      let floorPct = 3;
      let ceilPct = 16;
      if (stage === 'queued') {
        floorPct = 2;
        ceilPct = 9;
      } else if (stage === 'compile' || stage === 'verify') {
        floorPct = 92;
        ceilPct = 98;
      } else if (total > 0 && Number.isInteger(done) && done >= 0 && done <= total) {
        floorPct = Math.max(8, Math.round((done / total) * 84) + 6);
        ceilPct = done < total
          ? Math.min(91, Math.round(((done + 0.88) / total) * 84) + 6)
          : 94;
      } else if (stage === 'analysis') {
        floorPct = 8;
        ceilPct = 42;
      }
      const ease = 1 - Math.exp(-sec / (stage === 'analysis' ? 12 : 6));
      const target = floorPct + (ceilPct - floorPct) * ease;
      const prev = Number(selectedCompact.visualPct || 0);
      const next = Math.min(98, Math.max(prev, Math.round(target * 10) / 10));
      selectedCompact.visualPct = next;
      return next;
    }

    function renderCompactProgress(modelLabel) {
      const { stage, done, total, ahead } = state.compactProgress || {};
      const known = total > 0 && Number.isInteger(done) && done >= 0 && done <= total;
      const label = stage === 'queued' ? t('scQueued', { n: ahead }) : t(stage === 'compile' || stage === 'verify' ? 'scProgressBuild'
        : stage === 'analysis' ? 'scProgressAnalyze' : 'scProgressPrepare');
      const count = known ? t('scPartsDone', { n: done, total }) : '';
      const elapsed = el('span', { class: 'cm-sc-elapsed', role: 'timer' });
      const pctEl = el('strong', { class: 'cm-sc-progress-pct', text: count });
      const initialPct = computeSmoothProgressPct(stage, done, total, Math.max(0, Date.now() - (selectedCompact.startedAt || Date.now())));
      const fill = el('div', { class: 'cm-sc-progress-fill', style: 'width:' + initialPct + '%' });
      const track = el('div', {
        class: 'cm-sc-progress-track', role: 'progressbar', 'aria-label': t('scProgressTitle'),
        'aria-valuetext': count || label,
        ...(known ? { 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(done) } : {}),
      }, fill);
      const tick = () => {
        const ms = Math.max(0, Date.now() - (selectedCompact.startedAt || Date.now()));
        elapsed.textContent = t('scProgressElapsed', { n: Math.floor(ms / 1000) });
        const smoothPct = computeSmoothProgressPct(stage, done, total, ms);
        fill.style.width = smoothPct + '%';
        if (!known) pctEl.textContent = Math.max(1, Math.round(smoothPct)) + '%';
        if (!compactBackground) compactTick = setTimeout(tick, 350);
      };
      tick();
      const background = typeof opts.onCompactReady === 'function' && typeof opts.onClose === 'function'
        ? el('button', {
            type: 'button', class: 'cm-btn sm', 'data-action': 'compact-background', text: t('scProgressBackground'),
            onclick: () => {
              compactBackground = true;
              clearTimeout(compactTick);
              opts.onClose();
            },
          }) : null;
      return el('div', { class: 'cm-sc-progress' },
        el('div', { class: 'cm-sc-progress-line', role: 'status' },
          el('span', { text: label }), pctEl),
        track,
        el('div', { class: 'cm-sc-progress-foot' },
          modelLabel ? el('span', { class: 'cm-sc-progress-model', title: modelLabel },
            svgIcon('zap'), el('span', { text: modelLabel })) : null,
          elapsed),
        background ? el('div', { class: 'cm-sc-progress-foot', style: 'justify-content:flex-end' }, background) : null,
      );
    }

    function compactAvailability() {
      let busy;
      try { busy = adapter.isChatBusy?.(state.sessionUid); } catch {}
      if (busy === true) return 'busy';
      // OpenCode owns submission. A checkpoint is only a local write, including
      // when the host cannot expose busy/idle state. Never send text for it.
      if (state.hostSource === 'opencode' && adapter.compactDelivery === 'checkpoint'
          && typeof adapter.saveCard === 'function') return 'checkpoint';
      // Some hosts let the user review an unsent draft, but MCP Apps cannot
      // verify this. Unknown state must never trigger a command or a message.
      if (busy !== false || typeof adapter.sendToChat !== 'function') return 'copy';
      return adapter.compactDelivery || (state.hostSource === 'codex' ? 'native' : 'copy');
    }
    const compactChatBusy = () => compactAvailability() === 'busy';
    const compactBusyKey = () => state.hostSource === 'codex' ? 'scCodexBusy' : 'scHostBusy';

    function compactInputNotice(availability, uid = state.compactSessionUid || state.sessionUid) {
      if (state.hostSource !== 'codex' || availability !== 'native') return '';
      const issue = adapter.compactInputIssue?.(uid);
      return issue === 'attachment' ? 'scCodexAttachment' : issue ? 'scCodexDraft' : '';
    }

    function compactStatus() {
      return el('div', {
        class: 'cm-usage-note', role: 'status', hidden: true, id: 'cm-compact-status', 'data-compact-status': '',
      });
    }

    // Protect every entry point, including a click delivered before the host's
    // mutation observer runs. Never queue a request for when the turn ends.
    function blockBusyCompact() {
      if (!compactChatBusy()) return false;
      refreshCompactAction();
      if (!root.querySelector('[data-compact-status]')) showToast(t(compactBusyKey()));
      return true;
    }

    // Only update the controls and live region. Preserve the draft and scroll.
    function refreshCompactAction() {
      if (disposed || (state.view !== 'compact' && state.view !== 'context')) return;
      const availability = compactAvailability();
      const busy = availability === 'busy';
      const disabled = busy || Boolean(compactAction.pending);
      const issue = !disabled && state.view === 'compact' && root.querySelector('[data-action="compact-this-chat"]')
        ? compactInputNotice(availability) : '';
      const actions = state.view === 'context' ? ['context-compact']
        : ['compact-analyze', 'compact-refresh', 'compact-retry', 'compact-this-chat', 'move-new-chat'];
      for (const action of actions) {
        const button = root.querySelector('[data-action="' + action + '"]');
        if (!button) continue;
        const stale = (action === 'compact-this-chat' || action === 'move-new-chat') && compactIsStale();
        const inputBlocked = action === 'compact-this-chat' && Boolean(issue);
        const blocked = disabled || stale || inputBlocked || Boolean(state.compactEditingId);
        if (button.disabled !== blocked) button.disabled = blocked;
        button.setAttribute('aria-describedby', 'cm-compact-status');
        const title = busy ? t(compactBusyKey()) : stale ? t('scChangedChat') : inputBlocked ? t(issue) : action === 'compact-refresh' ? t('analyze') : '';
        if (button.title !== title) button.title = title;
        if (action === 'compact-this-chat') {
          const label = t(availability === 'checkpoint' ? 'scOpenCodeSave' : availability === 'copy' ? 'copy' : availability === 'draft' ? 'scInsertPrompt' : 'scCompactChat');
          const lblNode = button.firstElementChild || button.children?.[0];
          if (lblNode && lblNode !== button) {
            if (lblNode.textContent !== label) lblNode.textContent = label;
          } else if (button.textContent !== label) {
            button.textContent = label;
          }
        }
      }
      const status = root.querySelector('[data-compact-status]');
      if (!status) return;
      if (busy) compactAction.notice = '';
      const editing = state.view === 'compact';
      const fallback = state.hostSource === 'codex' ? 'scCodexUnconfirmed' : 'scHostUnknown';
      const notice = busy ? compactBusyKey() : issue || editing && (state.compactData?.ok && compactIsStale() && 'scChangedChat' || compactAction.notice || (availability === 'copy' && fallback));
      const text = notice ? compactActionMessage(notice, editing ? compactAction.saved : undefined) : '';
      if (status.textContent !== text) status.textContent = text;
      if (status.hidden !== !text) status.hidden = !text;
    }

    function compactActionMessage(notice, saved) {
      const prefix = saved === undefined ? '' : t(saved ? 'scCodexSaved' : 'scCodexUnsaved') + ' ';
      return prefix + t(notice);
    }

    // Relay references and native Codex /compact need a verified checkpoint.
    async function saveCompactCheckpoint(action, targetUid) {
      const draft = state.compactDraft;
      const source = state.hostSource;
      const projectKey = state.projectKey || state.overview?.projectKey || draft?.projectKey;
      if (!source || !targetUid?.startsWith(source + ':') || !projectKey || typeof adapter.saveCard !== 'function'
          || !draft?.fullText?.trim() || (draft.sessionUid && draft.sessionUid !== targetUid)
          || (draft.projectKey && draft.projectKey !== projectKey)
          || (draft.source && draft.source !== source)
          || (draft.scopeSessionUid && draft.scopeSessionUid !== targetUid)) return false;
      const policy = state.chronicle?.memoryPolicy || state.overview?.memoryPolicy;
      const isolated = policy?.isChatIsolated ?? (draft.scopeSessionUid === undefined || !!draft.scopeSessionUid);
      const scopeSessionUid = isolated ? targetUid : '';
      if (draft.scopeSessionUid !== undefined && draft.scopeSessionUid !== scopeSessionUid) return false;
      // Core owns the deterministic ID. Never accept a target ID from the UI.
      const opencodeCompactPrompt = source === 'opencode'
        ? String(state.compactCompiled || '').replace(/^\/compact[ \t]*/i, '').trim()
        : '';
      const card = {
        action: 'upsert', kind: 'handoff', checkpoint: true, state: 'foreground_active',
        projectKey, source, sessionUid: targetUid,
        scopeSessionUid, enforceScopeSessionUid: scopeSessionUid,
        title: draft.title, goal: draft.goal, epistemicStatus: draft.epistemicStatus,
        layer2Summary: draft.layer2Summary, fullText: draft.fullText, compactText: draft.compactText,
        ...(opencodeCompactPrompt ? { compactPrompt: opencodeCompactPrompt } : {}),
        canonFacts: draft.canonFacts,
        nextSteps: draft.nextSteps, linkedFiles: draft.linkedFiles, linkedMedia: draft.linkedMedia,
      };
      const key = JSON.stringify(card);
      if (action.savedKey === key) return true;
      try {
        const result = await adapter.saveCard(card);
        if (result?.ok && result.card?.layer3?.fullText === card.fullText) {
          action.savedKey = key;
          return true;
        }
      } catch {}
      return false;
    }

    async function submitCompact(move = false, submitOpts = {}) {
      const action = compactAction;
      if (disposed || action.pending || state.compactEditingId || compactIsStale()) return;
      if (blockBusyCompact()) return;
      const targetUid = state.compactSessionUid || state.sessionUid;
      // Recheck at every async boundary. A real draft blocks native /compact
      // only. The user can still edit the review or transfer it to a new chat.
      const hasInput = () => !move && compactInputNotice(compactAvailability(), targetUid);
      if (hasInput()) { refreshCompactAction(); return; }
      const initialSwitch = chatSwitchSeq;
      const current = () => !disposed && action === compactAction && initialSwitch === chatSwitchSeq && !compactIsStale();
      const codex = state.hostSource === 'codex';
      const agyNative = state.hostSource === 'agy' && compactAvailability() === 'native';
      action.pending = true;
      action.notice = '';
      action.manualText = '';
      action.saved = undefined;
      refreshCompactAction();
      const copySubmission = async text => {
        try {
          await navigator.clipboard.writeText(text);
          if (current()) showToast(t('copied'));
        } catch {
          if (!current()) return;
          state.compactShowRaw = true;
          action.manualText = text;
          action.notice = 'scCopyManual';
          render();
          root.querySelector('textarea.cm-textarea')?.select?.();
        }
      };
      try {
        // An edit can still be compiling when the user presses the button.
        if (action.edit?.error || (!action.edit && !state.compactCompiled)) recompileCompact();
        const edit = action.edit;
        if (edit) await edit.ready;
        if (!current() || action.edit !== edit || compactChatBusy()) return;
        if (edit?.error) return showReadError(edit.error, t('cmCtxRetry'));
        if (!state.compactCompiled || hasInput()) return;
        const promptText = state.compactCompiled;
        const draft = state.compactDraft;
        const handoffMarkdown = state.compactHandoff || '';
        const relay = state.compactShortRelay && !draft?.scopeSessionUid && state.compactRelay;

        // Native Codex /compact accepts no custom text. Persist the selected points
        // separately and reuse only a confirmed, identical checkpoint on a retry.
        const saveOnly = !move && compactAvailability() === 'checkpoint';
        if (move ? relay && adapter.handoffDelivery !== 'checkpoint-copy' : saveOnly || ((codex || agyNative) && compactAvailability() !== 'copy')) {
          const saved = await saveCompactCheckpoint(action, targetUid);
          if (!current() || action.edit !== edit || state.compactDraft !== draft) return;
          if (!saved) { action.notice = 'scCheckpointFailed'; return; }
          action.saved = true;
          if (saveOnly) { action.notice = 'scOpenCodeNext'; return; }
        }
        if (!current() || action.edit !== edit || state.compactCompiled !== promptText
            || state.compactHandoff !== handoffMarkdown || state.compactEditingId || compactChatBusy()) return;
        if (move) {
          const payload = relay || handoffMarkdown || promptText;
          if (typeof adapter.moveToNewChat !== 'function'
              || (compactAvailability() === 'copy' && adapter.handoffDelivery !== 'checkpoint-copy')) {
            return await copySubmission(payload);
          }
          try {
            const result = await adapter.moveToNewChat(payload, { sessionUid: targetUid, draft });
            if (current()) showToast(result?.message || t('copied'), result?.ok === false);
          } catch {
            if (current()) await copySubmission(handoffMarkdown || promptText);
          }
          return;
        }
        if (compactAvailability() === 'copy') {
          const text = codex ? draft?.compactText || handoffMarkdown || draft?.fullText : promptText;
          if (!text) { action.notice = 'scCodexUnconfirmed'; return; }
          return await copySubmission(text);
        }
        if (hasInput()) return;
        let result;
        const sendPrompt = promptText;
        try {
          result = await adapter.sendToChat(sendPrompt, {
            sessionUid: targetUid, handoffMarkdown: codex ? draft.fullText : handoffMarkdown,
            fullPromptText: promptText,
            checkpointSaved: Boolean(action.saved), hostSource: state.hostSource || '',
            autoSend: Boolean(agyNative || submitOpts?.autoSend),
          });
        } catch {
          if (!current()) return;
          if (codex && adapter.isChatBusy) { action.notice = 'scCodexRejected'; return; }
          return copyText(promptText, t('copied'));
        }
        if (!current()) return;
        if (codex && result?.inputIssue) return; // Live status clears on the next composer edit.
        if (codex && result?.unconfirmed) { action.notice = 'scCodexUnconfirmed'; return; }
        if (result?.busy || (codex && result?.rejected)) {
          action.notice = result.busy ? compactBusyKey() : 'scCodexRejected';
          return;
        }
        if (codex && result?.triggered) {
          action.savedKey = '';
          showToast(compactActionMessage('scCodexRequested', action.saved), action.saved === false);
          if (targetUid === state.sessionUid && !contextSubscription) void loadOverview(true);
          return;
        }
        showToast(result?.message || result?.error || t(result?.ok === false ? 'prefSaveError' : result?.inserted ? 'scInsertedPrompt' : 'sent'), result?.ok === false);
      } finally {
        action.pending = false;
        if (current()) refreshCompactAction();
      }
    }

    function renderCompactView() {
      const ov = state.overview || {};
      const hasAi = Boolean(ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off'));
      const cd = state.compactData;
      const theses = (cd?.ok && Array.isArray(cd.theses)) ? cd.theses : [];
      const mediaItems = (cd?.ok && Array.isArray(cd.mediaItems)) ? cd.mediaItems : [];
      const st = state.compactStats || cd?.stats || {};

      const beforeTok = Number(st.totalOrigTokens || cd?.beforeTokens || cd?.window?.totalOrigTokens || ov.contextUsage?.tokensUsed || 0);
      const afterTok = Number(st.afterTokens || cd?.afterTokens || 0);
      const savedPct = beforeTok > 0 && afterTok >= 0
        ? Math.max(0, Math.min(99, Number(st.savedPct ?? cd?.savedPct ?? Math.round(((beforeTok - afterTok) / beforeTok) * 100))))
        : 0;

      const panel = el('div', { class: 'cm-panel', 'data-view': 'compact' });

      // 1) Sticky Header row: ← Умное сжатие чата [BETA]   40k → 4.4k [-89%]  ✕
      panel.append(
        el('div', { class: 'cm-sticky-hdr' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-panel-title-wrap' },
              el('button', {
                type: 'button', class: 'cm-icon-btn ghost', title: t('back'), text: '←',
                'data-action': 'context-back',
                onclick: () => controller.setView(state.compactReturnView),
              }),
              el('span', { class: 'cm-panel-title', text: t('scHeaderTitle') }),
            ),
            el('div', { class: 'cm-row' },
              (!state.compactLoading && cd?.ok && beforeTok > 0)
                ? el('div', { class: 'cm-sc-delta' },
                    el('span', { text: fmtCompactCount(beforeTok) }),
                    el('span', { text: '→' }),
                    el('strong', { text: fmtCompactCount(afterTok) }),
                    el('span', { class: 'cm-sc-saved-pill', title: t('scEstimate'), text: `≈−${savedPct}%` }),
                  )
                : null,
              el('button', {
                type: 'button', class: 'cm-icon-btn ghost', text: '✕',
                onclick: () => {
                  if (typeof opts.onClose === 'function') opts.onClose();
                  else { state.view = 'chronicle'; render(); }
                },
              }),
            ),
          ),
        ),
      );

      // Never flash "Connect AI model" while overview/provider status is still loading!
      if (!state.overview && !state.compactLoading) {
        if (!selectedCompact.startedAt) selectedCompact.startedAt = Date.now();
        panel.append(renderCompactProgress(''));
        return panel;
      }

      if (!hasAi && !state.compactLoading) {
        panel.append(
          el('div', { class: 'cm-card' },
            el('div', { text: t('compactNeedsAi') }),
            el('button', {
              type: 'button', class: 'cm-btn primary sm', style: 'align-self:flex-start;',
              text: t('compactGoSettings'),
              onclick: () => { state.view = 'settings'; state.settingsTab = 'models'; render(); },
            }),
          ),
        );
        return panel;
      }

      const coverage = cd?.window?.coverage;
      if (!state.compactLoading && cd?.ok && cd.usedLlm && coverage?.includedTurns) {
        panel.append(el('div', { class: 'cm-muted cm-sc-coverage',
          text: t('scAnalyzed') + ' · ' + coverage.includedTurns +
            (coverage.reviewCount ? '   ·   ' + t('scReview') + ' · ' + coverage.reviewCount : '') }));
      }
      // 2) Subtitle / headline
      if (!state.compactLoading && cd?.ok && cd.headline) panel.append(el('div', { class: 'cm-muted cm-sc-summary', text: cd.headline }));

      // 3) Model bar: resolves real active routing chain (`byTask.compact` -> `priority[0]` -> `cliEnabled[0]` -> base provider)
      const resolveActiveTaskModelLabel = (ovObj, taskRole = 'compact') => {
        const cfgCh0 = ovObj?.config?.chronicle || {};
        const rt0 = cfgCh0.routing || {};
        const cliTools0 = ovObj?.cliTools || {};
        const cp0 = ovObj?.customProvider || {};
        const baseMode = String(cfgCh0.provider || ovObj?.provider?.mode || 'off').trim().toLowerCase();
        const chain = [];
        const pushU = (e) => {
          const s = String(e || '').trim().toLowerCase();
          if (!s || s === 'off') return;
          if (!chain.includes(s)) chain.push(s);
        };
        if (rt0.enabled) {
          if (rt0.byTask && rt0.byTask[taskRole]) pushU(rt0.byTask[taskRole]);
          if (Array.isArray(rt0.priority)) for (const pe of rt0.priority) pushU(pe);
          if (Array.isArray(rt0.cliEnabled)) for (const cid of rt0.cliEnabled) pushU(`cli:${cid}`);
        }
        pushU(baseMode);
        const primary = chain[0] || baseMode;
        if (!primary || primary === 'off') return 'Gemini API';
        if (primary.startsWith('cli:')) {
          const cid = primary.slice(4);
          const cliNames = { agy: 'AGY CLI', codex: 'Codex CLI', gemini: 'Gemini CLI', claude: 'Claude CLI' };
          const cliModel = String(rt0.cliModels?.[cid] || cliTools0?.[cid]?.defaultModel || '').trim();
          const name = cliNames[cid] || `${cid.toUpperCase()} CLI`;
          return cliModel ? `${name} · ${cliModel}` : name;
        }
        if (primary === 'byok-gemini') {
          return String(cfgCh0.liveModel || cfgCh0.model || ovObj?.provider?.model || 'gemini-3.5-flash-lite');
        }
        if (primary === 'openai-compat' || primary === 'anthropic') {
          const conns = Array.isArray(cp0.connections) ? cp0.connections : [];
          const hit = conns.find((c) => c.protocol === primary && String(c.id || '') === String(rt0.connectionByTask?.[taskRole] || cp0.activeConnectionId || ''))
            || conns.find((c) => c.protocol === primary);
          if (hit) return hit.liveModel ? `${hit.liveModel} · ${hit.label || primary}` : (hit.label || primary);
          return String(cfgCh0.model || (primary === 'anthropic' ? 'Anthropic API' : 'OpenAI / Local'));
        }
        if (primary === 'ollama') return String(cfgCh0.model || 'Ollama');
        return String(ovObj?.provider?.model || cfgCh0.model || primary);
      };
      const modelLabel = (cd?.ok && cd.modelLabel)
        ? cd.modelLabel
        : resolveActiveTaskModelLabel(ov, 'compact');
      if (state.compactLoading) {
        panel.append(renderCompactProgress(modelLabel));
        return panel;
      }
      if (!cd?.ok) panel.append(compactStatus());
      panel.append(
        el('div', { class: 'cm-sc-modelbar' },
          el('div', { class: 'cm-row' },
            el('span', { style: 'color:var(--cm-amber);display:inline-flex;' }, svgIcon('zap')),
            el('span', { style: 'font-size:11.8px;font-weight:600;', text: String(modelLabel) }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-link-btn muted', text: t('scModelCfg'),
              onclick: () => { state.view = 'settings'; state.settingsTab = 'models'; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-icon-btn', 'data-action': 'compact-refresh', title: t('analyze'),
              onclick: () => void runCompactAnalyze('', true),
            }, svgIcon('refresh')),
          ),
        ),
      );

      if (cd && !cd.ok) {
        panel.append(
          el('div', { class: 'cm-card' },
            el('div', { style: 'color:var(--cm-danger);', text: cd.error || t('scNoTurns') }),
            el('button', { type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;',
              'data-action': 'compact-retry', text: t('cmCtxRetry'), onclick: () => void runCompactAnalyze() }),
          ),
        );
        return panel;
      }

      if (!cd?.ok) {
        panel.append(
          el('div', { class: 'cm-empty' },
            el('button', { type: 'button', class: 'cm-btn primary', 'data-action': 'compact-analyze',
              text: t('analyze'), onclick: () => void runCompactAnalyze() }),
          ),
        );
        return panel;
      }

      // 4) 3-color proportional savings bar + legend + "Память проекта →"
      const deletedSet = new Set(state.compactDeletedIds);
      let kCnt = state.compactCustomNotes.length;
      let bCnt = 0;
      let dCnt = 0;
      for (const th of theses) {
        if (deletedSet.has(th.id)) { dCnt++; continue; }
        const m = state.compactModes[th.id] || th.recommendedMode || 'brief';
        if (m === 'keep') kCnt++;
        else if (m === 'brief') bCnt++;
        else dCnt++;
      }
      for (const mi of mediaItems) {
        const m = state.compactModes[mi.id] || mi.recommendedMode || 'brief';
        if (m === 'keep') kCnt++;
        else if (m === 'brief') bCnt++;
        else dCnt++;
      }
      const sumCnt = Math.max(1, kCnt + bCnt + dCnt);
      panel.append(
        el('div', { class: 'cm-sc-tribar' },
          el('div', { class: 'cm-sc-seg-keep', style: `width:${Math.round((kCnt / sumCnt) * 100)}%` }),
          el('div', { class: 'cm-sc-seg-brief', style: `width:${Math.round((bCnt / sumCnt) * 100)}%` }),
          el('div', { class: 'cm-sc-seg-drop', style: `width:${Math.max(0, 100 - Math.round((kCnt / sumCnt) * 100) - Math.round((bCnt / sumCnt) * 100))}%` }),
        ),
        el('div', { class: 'cm-sc-legend' },
          el('div', { class: 'cm-sc-leg-items' },
            el('span', { class: 'cm-sc-leg-item' }, el('span', { class: 'cm-pm-dot' }), el('span', { text: `${t('scKeepCnt')}:` }), el('strong', { text: String(kCnt) })),
            el('span', { class: 'cm-sc-leg-item' }, el('span', { class: 'cm-pm-dot rule' }), el('span', { text: `${t('scBriefCnt')}:` }), el('strong', { text: String(bCnt) })),
            el('span', { class: 'cm-sc-leg-item' }, el('span', { class: 'cm-pm-dot bug' }), el('span', { text: `${t('scDropCnt')}:` }), el('strong', { text: String(dCnt) })),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm',
            onclick: () => { state.view = 'chronicle'; render(); },
          }, svgIcon('dossierPen'), el('span', { text: t('scGoMemory') })),
        ),
      );

      // 5) Thesis Cards (exact match to frame_08_38s.jpg!)
      const modeLabel = (mv) => t(mv === 'keep' ? 'scKeepCnt' : (mv === 'drop' ? 'scDropCnt' : 'scBriefCnt'));
      const guardWhyText = (guard) => {
        const map = {
          tag_rule: 'scRecGuardTagRule',
          tag_active: 'scRecGuardTagActive',
          tag_todo: 'scRecGuardTagTodo',
          text_rule: 'scRecGuardTextRule',
          text_exception: 'scRecGuardTextException',
          tag_decision: 'scRecGuardTagDecision',
          text_pending: 'scRecGuardTextPending',
        };
        return map[guard] ? t(map[guard]) : '';
      };
      const buildRecFeedbackDraft = (item, recMode, chosenMode, isMedia) => {
        const meta = item.recommendationMeta || {};
        const usedModel = String(cd?.modelLabel || cd?.modelUsed || modelLabel || (meta.source === 'offline' ? 'offline' : 'auto')).trim();
        const rawTitle = String(isMedia
          ? (item.fileName || item.id || '')
          : (state.compactEditedTitles[item.id] ?? item.title ?? item.id ?? ''))
          .replace(/\s+/g, ' ').trim();
        const shortTitle = rawTitle.length > 76 ? rawTitle.slice(0, 75).trimEnd() + '…' : rawTitle;
        const rawReason = String(item.reason || '').replace(/\s+/g, ' ').trim();
        const shortReason = rawReason.length > 140 ? rawReason.slice(0, 139).trimEnd() + '…' : rawReason;
        const score = typeof meta.decisionScore === 'number'
          ? meta.decisionScore
          : (typeof item.decisionScore === 'number' ? item.decisionScore : null);
        const lines = [
          t('scReportDraftHeader'),
          t('scReportDraftModes', { rec: modeLabel(recMode), chosen: modeLabel(chosenMode) }),
          t('scReportDraftMeta', { tag: item.tag || (isMedia ? 'media' : 'note'), model: usedModel })
            + (score != null ? ` · Decision ${score}/3` : '')
            + (meta.guard ? ` · guard:${meta.guard}` : ''),
          ...(shortReason ? [t('scReportDraftReason', { reason: shortReason })] : []),
          ...(shortTitle ? [t('scReportDraftTopic', { title: shortTitle })] : []),
          t('scReportDraftComment') + ' ',
        ];
        return lines.join('\n');
      };
      const renderRecInfoControl = (item, chosenMode, isMedia = false) => {
        const recMode = item.recommendedMode || 'brief';
        const meta = item.recommendationMeta || {};
        const reasonText = String(item.reason || '').trim()
          || (isMedia ? t(item.inActiveWindow ? 'scMediaReasonActive' : 'scMediaReasonArchived') : t('scRecReasonFallback'));
        const score = typeof meta.decisionScore === 'number'
          ? meta.decisionScore
          : (typeof item.decisionScore === 'number' ? item.decisionScore : null);
        const metaLines = [];
        if (meta.guard && meta.guardFrom && meta.guardFrom !== recMode) {
          metaLines.push(t('scRecGuardLine', {
            from: modeLabel(meta.guardFrom),
            to: modeLabel(recMode),
            why: guardWhyText(meta.guard) || meta.guard,
          }));
        }
        if (score != null) {
          if (meta.decisionChanged && meta.decisionFrom && meta.decisionTo) {
            metaLines.push(t('scRecDecisionChanged', {
              score, from: modeLabel(meta.decisionFrom), to: modeLabel(meta.decisionTo),
            }));
          } else {
            metaLines.push(t('scRecDecisionScore', { score }));
          }
        }
        if (meta.decisionUncertain || item.decisionUncertain) {
          const confPct = typeof meta.decisionConfidence === 'number'
            ? meta.decisionConfidence
            : (typeof item.decisionConfidence === 'number' ? item.decisionConfidence : 65);
          metaLines.push(t('scRecDecisionUncertain', { conf: confPct }));
        }
        if (chosenMode && chosenMode !== recMode) {
          metaLines.push(t('scRecUserOverride', { mode: modeLabel(chosenMode) }));
        }
        return makeInfoPop({
          label: 'i',
          ariaLabel: t('scRecInfoAria'),
          title: t('scRecPopTitle', { mode: modeLabel(recMode) }),
          btnClass: 'cm-sc-reason-btn',
          popClass: 'cm-sc-reason-pop',
          btnAttrs: {
            'data-action': 'thesis-reason-info',
            'data-recommended-mode': recMode,
            'data-item-id': item.id || '',
          },
          buildBody: ({ close }) => {
            const frag = document.createDocumentFragment();
            frag.append(el('div', { class: 'cm-sc-pop-reason', text: reasonText }));
            if (metaLines.length) {
              frag.append(el('div', { class: 'cm-sc-pop-meta' }, ...metaLines.map((ln) => el('div', { text: ln }))));
            }
            frag.append(
              el('div', { class: 'cm-sc-pop-foot' },
                el('button', {
                  type: 'button',
                  class: 'cm-sc-pop-report',
                  'data-action': 'report-compact-rec',
                  'data-item-id': item.id || '',
                  text: t('scReportBadRec'),
                  onclick: (e) => {
                    e.stopPropagation();
                    close();
                    openCompactRecFeedback(buildRecFeedbackDraft(item, recMode, chosenMode, isMedia));
                  },
                }),
              ),
            );
            return frag;
          },
        });
      };

      panel.classList.add('cm-sc-ready');
      const cardsWrap = el('div', { class: 'cm-list-cards cm-sc-scroll', 'data-session': state.compactSessionUid });
      const dock = el('div', { class: 'cm-sc-dock' });
      for (const th of theses) {
        if (deletedSet.has(th.id)) continue;
        const mode = state.compactModes[th.id] || th.recommendedMode || 'brief';
        const curTitle = state.compactEditedTitles[th.id] ?? th.title ?? th.id;
        const curDetail = state.compactEditedDetails[th.id] ?? th.detail ?? th.text ?? '';
        const [tagTxt, tagCls] = th.review ? [t('scReview'), 'rule'] : tagLabelAndClass(th.tag, state.lang);
        const origT = Number(th.origTokens || th.tokensBefore || 0);
        const afterT = mode === 'drop'
          ? 0
          : (mode === 'keep' ? Number(th.keepTokens || Math.round(origT * 0.45)) : Number(th.briefTokens || th.tokensAfter || 50));

        const card = el('div', { class: 'cm-sc-card' + (mode === 'drop' ? ' mode-drop' : ''), 'data-thesis-id': th.id });
        if (state.compactEditingId === th.id) {
          const tInp = el('input', { class: 'cm-input', value: curTitle });
          const dInp = el('textarea', { class: 'cm-textarea', rows: '3', value: curDetail });
          card.append(
            tInp, dInp,
            el('div', { class: 'cm-row' },
              el('button', {
                type: 'button', class: 'cm-btn sm primary', text: t('save'),
                onclick: () => {
                  state.compactEditedTitles[th.id] = tInp.value.trim() || th.title;
                  state.compactEditedDetails[th.id] = dInp.value.trim();
                  state.compactEditingId = '';
                  void recompileCompact();
                },
              }),
              el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.compactEditingId = ''; render(); } }),
            ),
          );
        } else {
          card.append(
            el('div', { class: 'cm-panel-head', style: 'flex-wrap:nowrap;' },
              el('strong', { style: 'font-size:12.5px;min-width:0;', text: curTitle }),
              el('span', { class: `cm-sc-tag ${tagCls}`, text: tagTxt }),
            ),
            ...(curDetail ? [el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: curDetail })] : []),
            el('div', { class: 'cm-panel-head' },
              el('div', { class: 'cm-sc-seg-wrap' },
                el('div', { class: 'cm-sc-seg-group' },
                  ...[['keep', t('scKeepCnt')], ['brief', t('scBriefCnt')], ['drop', t('scDropCnt')]].map(([mv, lbl]) => {
                    const isRec = mv === (th.recommendedMode || 'brief');
                    return el('button', {
                      type: 'button',
                      class: 'cm-sc-seg-btn' + (mode === mv ? ` on-${mv}` : '') + (isRec ? ' is-recommended' : ''),
                      'data-thesis-mode': mv,
                      ...(isRec ? { 'data-recommended': 'true', title: t('scRecAutoBadge') } : {}),
                      onclick: () => { state.compactModes[th.id] = mv; render(); void recompileCompact(); },
                    }, isRec ? el('span', { class: 'cm-sc-rec-dot', 'aria-hidden': 'true' }) : null, el('span', { text: lbl }));
                  }),
                ),
                renderRecInfoControl(th, mode, false),
              ),
              el('div', { class: 'cm-row' },
                origT > 0
                  ? el('span', { class: 'cm-muted', style: 'font-variant-numeric:tabular-nums;', text: `~${fmtCompactCount(origT)} → ${afterT > 0 ? '~' + fmtCompactCount(afterT) : '0'}` })
                  : null,
                el('button', {
                  type: 'button', class: 'cm-link-btn muted', text: `${t('scEdit')} ✎`,
                  onclick: () => { state.compactEditingId = th.id; render(); },
                }),
              ),
            ),
          );
        }
        cardsWrap.append(card);
      }

      // User-added custom notes
      state.compactCustomNotes.forEach((cn, idx) => {
        cardsWrap.append(
          el('div', { class: 'cm-prov-row active' },
            el('span', { style: 'font-size:12px;', text: '✎ ' + cn.text }),
            el('button', {
              type: 'button', class: 'cm-icon-btn ghost', text: '✕',
              onclick: () => { state.compactCustomNotes.splice(idx, 1); render(); void recompileCompact(); },
            }),
          ),
        );
      });
      panel.append(cardsWrap, dock);

      // 6) Add custom note + Media count pill row
      dock.append(
        el('div', { class: 'cm-sc-add-row' },
          el('button', {
            type: 'button', class: 'cm-sc-add-btn', 'data-action': 'add-compact-note',
            text: t('scAddNote'),
            onclick: () => { state.compactShowAddNote = !state.compactShowAddNote; render(); },
          }),
          el('button', {
            type: 'button',
            class: 'cm-btn sm' + (state.compactShowMedia ? ' primary' : ''),
            onclick: () => { state.compactShowMedia = !state.compactShowMedia; render(); },
          }, svgIcon('clip'), el('span', { text: String(mediaItems.length) })),
        ),
      );

      if (state.compactShowAddNote) {
        const noteInp = el('input', { type: 'text', class: 'cm-input cm-grow', placeholder: t('scAddNotePh') });
        const addFn = () => {
          const val = noteInp.value.trim();
          if (!val) return;
          state.compactCustomNotes.push({ text: val, mode: 'keep' });
          state.compactShowAddNote = false;
          render();
          void recompileCompact();
        };
        noteInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') addFn(); });
        dock.append(
          el('div', { class: 'cm-row nowrap' },
            noteInp,
            el('button', { type: 'button', class: 'cm-btn sm primary', text: t('addKey'), onclick: addFn }),
          ),
        );
      }

      if (state.compactShowMedia && mediaItems.length) {
        const mb = el('div', { class: 'cm-drawer-box' });
        for (const m of mediaItems) {
          const mMode = state.compactModes[m.id] || m.recommendedMode || 'brief';
          mb.append(
            el('div', { class: 'cm-panel-head' },
              el('span', { style: 'font-size:11.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;', text: `[${m.kind || 'file'}] ${m.fileName || ''}` }),
              el('div', { class: 'cm-sc-seg-wrap' },
                el('div', { class: 'cm-sc-seg-group' },
                  ...[['keep', t('scKeepCnt')], ['brief', t('scBriefCnt')], ['drop', t('scDropCnt')]].map(([mv, lbl]) => {
                    const isRec = mv === (m.recommendedMode || 'brief');
                    return el('button', {
                      type: 'button',
                      class: 'cm-sc-seg-btn' + (mMode === mv ? ` on-${mv}` : '') + (isRec ? ' is-recommended' : ''),
                      ...(isRec ? { 'data-recommended': 'true', title: t('scRecAutoBadge') } : {}),
                      onclick: () => { state.compactModes[m.id] = mv; render(); void recompileCompact(); },
                    }, isRec ? el('span', { class: 'cm-sc-rec-dot', 'aria-hidden': 'true' }) : null, el('span', { text: lbl }));
                  }),
                ),
                renderRecInfoControl(m, mMode, true),
              ),
            ),
          );
        }
        cardsWrap.prepend(mb);
      }

      // 7) Optional raw compiled preview (when "Показать текст" clicked)
      if (state.compactShowRaw) {
        cardsWrap.prepend(
          el('textarea', {
            class: 'cm-textarea', rows: '6',
            ...(compactAction.manualText ? { value: compactAction.manualText, readonly: true }
              : state.hostSource === 'codex' || compactAvailability() === 'checkpoint'
              ? { value: state.compactDraft?.compactText || state.compactHandoff || state.compactDraft?.fullText, readonly: true }
              : { value: state.compactCompiled, oninput: (e) => { state.compactCompiled = e.target.value; } }),
          }),
        );
      }

      const hostKey = String(state.hostSource || ov.hostSource || 'agy').toLowerCase();
      const envKeyMap = { agy: 'scEnvAgy', codex: 'scEnvCodex', claude: 'scEnvClaude', opencode: 'scEnvOpencode', kiro: 'scEnvKiro' };
      const envNoteText = t(envKeyMap[hostKey] || 'scEnvAgy');
      const recAction = (hostKey === 'codex' || hostKey === 'kiro') ? 'move' : 'compact';

      dock.append(el('div', { class: 'cm-sc-env-note', 'data-sc-host': hostKey, text: envNoteText }));
      dock.append(compactStatus());
      dock.append(
        // A different chat cannot retrieve a private handoff by ID.
        state.compactDraft?.scopeSessionUid ? document.createDocumentFragment() : el('label', { class: 'cm-chk', style: 'align-items:flex-start;' },
          el('input', {
            type: 'checkbox', checked: state.compactShortRelay, style: 'margin-top:2px;',
            disabled: typeof adapter.saveCard !== 'function' && adapter.handoffDelivery !== 'checkpoint-copy',
            onchange: (e) => { state.compactShortRelay = Boolean(e.target.checked); render(); },
          }),
          el('span', { class: 'cm-muted', title: t('scShortRelaySub'), text: t('scShortRelayTitle') }),
        ),
        el('div', { class: 'cm-sc-footer' },
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn sm ghost', text: t('scReset'),
              onclick: () => {
                state.compactModes = {};
                state.compactEditedTitles = {};
                state.compactEditedDetails = {};
                state.compactDeletedIds = [];
                state.compactCustomNotes = [];
                for (const th of theses) state.compactModes[th.id] = th.recommendedMode || 'brief';
                render();
                void recompileCompact();
              },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm ghost',
              text: state.compactShowRaw ? t('scHideText') : t('scShowText'),
              onclick: () => { state.compactShowRaw = !state.compactShowRaw; render(); },
            }),
          ),
          el('div', { class: 'cm-row cm-sc-actions' },
            el('button', {
              type: 'button', class: 'cm-btn sm cm-sc-action-btn', 'data-action': 'move-new-chat',
              'data-recommended': recAction === 'move' ? 'true' : 'false',
              onclick: () => submitCompact(true),
            },
              el('span', { class: 'cm-sc-btn-lbl', text: t('scMoveNewChat') }),
              recAction === 'move' ? el('span', { class: 'cm-sc-rec-tag', text: t('scRecommended') }) : null,
            ),
            el('button', {
              type: 'button', class: 'cm-btn sm cm-sc-action-btn', 'data-action': 'compact-this-chat',
              'data-recommended': recAction === 'compact' ? 'true' : 'false',
              onclick: () => submitCompact(),
            },
              el('span', { class: 'cm-sc-btn-lbl', text: t('scCompactChat') }),
              recAction === 'compact' ? el('span', { class: 'cm-sc-rec-tag', text: t('scRecommended') }) : null,
            ),
          ),
        ),
      );
      return panel;
    }
