    // Keep keyboard focus when replacing a search panel after a filter or result change.
    function refreshSearch() {
      const focused = root.querySelector('.cm-search :focus');
      const key = focused?.dataset?.searchFocus;
      const caret = focused?.selectionStart;
      render();
      if (!key) return;
      const next = root.querySelector('[data-search-focus="' + key + '"]');
      next?.focus({ preventScroll: true });
      if (typeof caret === 'number') next?.setSelectionRange?.(caret, caret);
    }

    function renderSearchView() {
      const panel = el('div', { class: 'cm-panel cm-search', 'data-view': 'search' });
      const hasChat = Boolean(state.sessionUid && !state.liveIsNewEmptyChat);
      const hasProject = Boolean(state.projectKey && state.projectKey !== 'global-unassigned');
      const area = state.searchArea;
      const chat = area === 'chat';
      const media = state.searchScope === 'media';
      const sources = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude', opencode: 'OpenCode', kiro: 'Kiro', knowledge: '.md' };
      const all = Object.keys(sources);
      const selected = new Set(state.searchSources?.length ? state.searchSources : all);
      const allSources = all.every(s => selected.has(s));
      const kinds = { all: t('mediaAll'), image: t('mediaImages'), pdf: t('mediaPdf'), doc: t('mediaDocs') };
      const types = { all: t('searchTabAll'), chats: t('searchTabChats'), memory: t('searchTabMemory'), media: t('searchTabMedia') };
      const roles = { all: t('searchRoleAll'), user: t('searchRoleUser'), assistant: t('searchRoleAi') };
      const areas = { all: t('searchEverywhere'), project: t('searchAreaProject'), chat: t('searchAreaChat') };
      const unavailable = (chat && !hasChat) || (area === 'project' && !hasProject);
      const busy = foreground.has('search');
      const showRoles = !media && state.searchScope !== 'memory';
      const filters = [
        !chat && state.searchScope !== 'all' && types[state.searchScope],
        media && state.mediaKind !== 'all' && kinds[state.mediaKind],
        showRoles && state.searchRole !== 'all' && roles[state.searchRole],
        showRoles && !chat && state.searchSubagents && t('searchSubagents'),
        !media && !chat && !allSources && [...selected].map(s => sources[s]).join(', '),
      ].filter(Boolean);
      const expanded = !!state.searchFiltersOpen;
      const button = (attrs, ...children) => el('button', { type: 'button', ...attrs }, ...children);
      const update = () => {
        if (!unavailable && state.searchResultKey === searchKey()) refreshSearch();
        else if (state.searchQuery.trim() || globalMedia()) void runSearch();
        else refreshSearch();
      };
      const group = (kind, label, entries, active, change, disabled = []) => el('div', {
        class: 'cm-find-segment', role: 'group', 'aria-label': label, 'data-search-group': kind,
      }, ...Object.entries(entries).map(([key, text]) => button({
        class: 'cm-find-choice', text, 'aria-pressed': String(key === active),
        ['data-search-' + kind]: key, 'data-search-focus': kind + '-' + key, disabled: disabled.includes(key),
        onclick: () => { if (active !== key) { change(key); update(); } },
      })));
      const results = el('div', { class: 'cm-find-results', 'aria-live': 'polite', 'aria-busy': String(busy) });
      const inp = el('input', {
        type: 'search', class: 'cm-input', 'aria-label': t('navSearch'), 'data-search-focus': 'query',
        placeholder: media ? t('mediaPh') : t('searchQueryHint'), value: state.searchQuery,
        oninput: e => {
          state.searchQuery = e.target.value;
          results.hidden = state.searchResultKey !== searchKey();
        },
        onkeydown: e => {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault(); e.stopPropagation();
            if (!unavailable) void runSearch();
          }
        },
      });
      const areaOptions = group('area', t('searchAreaLabel'), areas, area, key => {
        state.searchArea = key;
        if (key === 'chat') state.searchScope = 'all';
      }, [!hasChat && 'chat', !hasProject && 'project']);
      const activeSession = state.overview?.activeSession;
      const where = chat ? activeSession?.displayTitle || activeSession?.title
        : area === 'project' ? activeSession?.projectLabel || state.chronicle?.activeProjectLabel : '';
      panel.append(
        el('div', { class: 'cm-find-heading' },
          el('h2', { class: 'cm-panel-title' }, svgIcon('search'), t('navSearch')),
          button({ class: 'cm-icon-btn ghost', 'data-action': 'search-settings',
            'aria-label': t('searchSettings'), title: t('searchSettings'),
            onclick: () => controller.setView('settings', { settingsTab: 'search', fromSearch: true }),
          }, svgIcon('sliders2')),
          typeof opts.onClose === 'function' ? button({ class: 'cm-icon-btn ghost',
            'aria-label': t('prefClose'), title: t('prefClose'), text: '✕', onclick: () => opts.onClose(),
          }) : null,
        ),
        el('div', { class: 'cm-find-query' }, inp,
          button({ class: 'cm-btn primary', text: t('find'), 'data-search-focus': 'submit',
            disabled: unavailable, onclick: () => void runSearch() })),
        el('div', { class: 'cm-find-toolbar', 'data-search-filters': 'scope' },
          areaOptions,
          button({ class: 'cm-btn cm-find-toggle', 'data-action': 'search-filters', 'data-search-focus': 'filters',
            'aria-expanded': String(expanded), onclick: () => { state.searchFiltersOpen = !expanded; refreshSearch(); } },
            t('searchFilters'), svgIcon('chevron'))),
      );
      const ovSearch = state.overview;
      const cfgSearch = ovSearch?.searchPrefs || ovSearch?.config?.search || {};
      const vecStSearch = ovSearch?.vectorStatus;
      const bm25OnSearch = cfgSearch.smartSearch !== false;
      const graphOnSearch = cfgSearch.graphEnabled !== false;
      const vecOnSearch = Boolean(cfgSearch.vectorEnabled);
      const rerankOnSearch = Boolean(cfgSearch.rerankEnabled);
      if (vecStSearch?.busy) {
        ensureVectorPolling();
        const pct = vecStSearch.phase === 'indexing' ? (vecStSearch.indexPct || 10) : (vecStSearch.downloadPct || 8);
        panel.append(el('div', {
          class: 'cm-find-summary',
          'data-search-vec-progress': '1',
          style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;',
        },
          el('span', { class: 'cm-muted', text: `⏳ ${t('rdVecLoading')} · ${Math.max(1, Math.min(99, Math.round(pct)))}%` }),
          typeof adapter.vectorAbort === 'function'
            ? button({
                class: 'cm-btn sm ghost',
                'data-action': 'pause-vec-bootstrap',
                text: t('rdPauseBtn'),
                onclick: async () => {
                  try { await adapter.vectorAbort(); } catch {}
                  await loadOverview(true);
                  render();
                },
              })
            : null,
        ));
      } else if (ovSearch) {
        const activeLayers = [];
        if (bm25OnSearch) activeLayers.push('FTS5+');
        if (graphOnSearch) activeLayers.push('Graph');
        if (vecOnSearch) activeLayers.push('Vector');
        if (rerankOnSearch) activeLayers.push('Rerank');
        const activeLabel = activeLayers.join(' + ') || 'FTS5+';
        const totalLayers = 4;
        if (!vecOnSearch) {
          panel.append(renderCompletenessStrip({
            id: 'search',
            n: activeLayers.length,
            total: totalLayers,
            badge: t('compSearchBadge', { n: activeLayers.length, total: totalLayers }),
            text: t('compSearchHintVec', { active: activeLabel }),
            stateKind: 'partial',
            extraAttrs: { 'data-search-vec-off': '1' },
            actionLabel: typeof adapter.vectorInstall === 'function' ? t('rdEnableVecBtn') : t('compBtnSetupSearch'),
            actionId: typeof adapter.vectorInstall === 'function' ? 'enable-vec-from-search' : 'open-search-layers',
            onAction: typeof adapter.vectorInstall === 'function'
              ? async () => {
                  try {
                    const r = await adapter.vectorInstall({ embeddingProvider: 'onnx', modelProfile: 'gemma-2', targetIde: state.hostSource });
                    if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                    ensureVectorPolling();
                  } catch {}
                  await loadOverview(true);
                  render();
                }
              : () => controller.setView('settings', { settingsTab: 'search', fromSearch: true }),
          }));
        } else if (activeLayers.length < totalLayers) {
          panel.append(renderCompletenessStrip({
            id: 'search',
            n: activeLayers.length,
            total: totalLayers,
            badge: t('compSearchBadge', { n: activeLayers.length, total: totalLayers }),
            text: t('compSearchHintRerank', { active: activeLabel }),
            stateKind: 'partial',
            actionLabel: t('compBtnSetupSearch'),
            actionId: 'open-search-layers',
            onAction: () => controller.setView('settings', { settingsTab: 'search', fromSearch: true }),
          }));
        } else {
          panel.append(renderCompletenessStrip({
            id: 'search',
            n: totalLayers,
            total: totalLayers,
            badge: t('compSearchBadge', { n: totalLayers, total: totalLayers }),
            text: t('compSearchFull', { active: activeLabel }),
            stateKind: 'full',
          }));
        }
      }
      if (filters.length || where || unavailable) {
        panel.append(el('div', { class: 'cm-find-summary' },
          el('span', { text: [unavailable ? (chat ? t('noActiveChatTitle') : t('noWs')) : where, ...filters].filter(Boolean).join(' · ') }),
          filters.length ? button({ class: 'cm-link-btn', 'data-action': 'search-reset', text: t('pmClear'), onclick: () => {
            state.searchScope = 'all'; state.searchRole = 'all'; state.searchSubagents = false;
            state.searchSources = all; state.mediaKind = 'all';
            update();
          } }) : null));
      }
      if (expanded) {
        const field = (label, ...controls) => el('div', { class: 'cm-find-field' }, el('span', { text: label }), ...controls);
        const options = el('div', { class: 'cm-find-options' });
        if (!chat) options.append(field(t('searchType'), group('scope', t('searchType'), types, state.searchScope,
          value => { state.searchScope = value; })));
        if (media) options.append(field(t('searchMediaKind'), group('kind', t('searchMediaKind'), kinds, state.mediaKind,
          value => { state.mediaKind = value; })));
        if (showRoles) {
          options.append(field(t('searchAuthor'), group('role', t('searchAuthor'), roles, state.searchRole,
            value => { state.searchRole = value; }),
            !chat ? el('label', { class: 'cm-find-agents' },
              el('input', { type: 'checkbox', 'data-search-focus': 'agents', checked: Boolean(state.searchSubagents),
                onchange: e => { state.searchSubagents = e.target.checked; update(); } }),
              t('searchSubagents')) : null));
        }
        if (!chat && !media) options.append(field(t('searchSourcesLabel'),
          el('div', { class: 'cm-find-sources', role: 'group', 'aria-label': t('searchSourcesLabel'), 'data-search-ide-multi': '1' },
            ...Object.entries({ all: t('all'), ...sources }).map(([key, text]) => button({
              class: 'cm-find-choice', 'data-search-ide': key, 'data-search-focus': 'ide-' + key,
              'aria-pressed': String(key === 'all' ? allSources : !allSources && selected.has(key)), text,
              onclick: () => {
                const next = allSources ? new Set() : new Set(selected);
                if (next.has(key)) next.delete(key); else next.add(key);
                state.searchSources = key === 'all' || !next.size ? all : [...next];
                update();
              },
            })))));
        panel.append(options);
      }

      panel.append(results);
      if (busy) { results.append(el('div', { class: 'cm-muted', text: t('loading') })); return panel; }
      if (unavailable || state.searchResultKey !== searchKey()) { results.hidden = true; return panel; }

      const sr = state.searchRes || {};
      const chatHits = showRoles ? sr.hits || [] : [];
      const memoryHits = !chat && (state.searchScope === 'all' || state.searchScope === 'memory')
        ? (sr.chronicleHits || []).filter(c => allSources || selected.has(c.lastSource)) : [];
      const mediaHits = globalMedia() ? state.mediaItems || [] : chat || (!media && (state.searchScope !== 'all' || !allSources))
        ? [] : (sr.mediaHits || []).filter(it => !media || state.mediaKind === 'all' || it.kind === state.mediaKind);
      const section = (label, count) => results.append(el('h3', { class: 'cm-find-count' }, label, el('span', { text: count })));
      const row = (title, snippet, meta, open) => el('article', { class: 'cm-find-hit' },
        open ? button({ class: 'cm-link-btn', text: title, onclick: open }) : el('strong', { text: title }),
        meta ? el('div', { class: 'cm-find-meta', text: meta }) : null,
        snippet ? el('div', { text: snippet }) : null);
      if (memoryHits.length) {
        section(t('chronicleHits'), memoryHits.length);
        for (const card of memoryHits) results.append(row(card.title || card.topicId, card.summary, sources[card.lastSource]));
      }
      if (chatHits.length) {
        section(t('turnHits'), chatHits.length);
        for (const hit of chatHits) results.append(row(hit.title || hit.sessionUid, hit.snippet,
          [sources[hit.source] || hit.source, hit.projectLabel, roles[hit.role], hit.turnIndex != null && '#' + hit.turnIndex].filter(Boolean).join(' · '),
          typeof adapter.openSearchResult === 'function' && hit.source === state.hostSource ? () => adapter.openSearchResult(hit) : null));
      }
      if (mediaHits.length) {
        section(t('mediaHits'), mediaHits.length);
        for (const it of mediaHits) {
          const file = it.file_path || it.filePath || '';
          const name = it.file_name || it.fileName || '';
          const thumb = it.kind === 'image' && it.sha256 && typeof adapter.mediaThumbUrl === 'function' ? adapter.mediaThumbUrl(it.sha256) : '';
          results.append(el('div', { class: 'cm-find-file' },
            thumb ? el('img', { class: 'cm-media-thumb', src: thumb, alt: name, loading: 'lazy' }) : null,
            row(name || file, it.l0_summary || it.l0Summary || file, it.kind),
            file ? button({ class: 'cm-btn sm', text: t('copyPath'), onclick: () => copyText(file, t('pathCopied')) }) : null));
        }
      }
      if (!chatHits.length && !memoryHits.length && !mediaHits.length) results.append(el('div', { class: 'cm-empty', text: media ? t('noMedia') : t('noHits') }));
      return panel;
    }
