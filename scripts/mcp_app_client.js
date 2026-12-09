// Source for src/mcp_app.html inline bundle. Rebuild with: npx esbuild scripts/mcp_app_client.js --bundle --format=iife --target=es2022 --minify (requires @modelcontextprotocol/ext-apps).
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const I18N = {
  ru: {
    subtitle: 'Общая локальная память · AntiGravity · Codex · Claude',
    tabSearch: 'Поиск',
    tabChronicle: 'Память · BETA',
    tabCompact: '/compact · BETA',
    tabMedia: 'Медиа',
    tabSettings: 'Настройки',
    refresh: 'Обновить',
    sessions: 'чат.',
    topics: 'тем',
    media: 'медиа',
    searchPh: 'Найти решение, баг, файл или фразу во всех IDE…',
    all: 'Все',
    find: 'Найти',
    noHits: 'Ничего не найдено. Попробуйте более короткий запрос или переиндексацию в «Настройках».',
    chronicleHits: 'Карточки памяти',
    turnHits: 'Найденные реплики',
    mediaHits: 'Медиа и файлы',
    back: '← Назад',
    open: 'Открыть',
    p1: 'В фокусе',
    p2: 'В фоне',
    p3: 'Отлож.',
    arch: 'Архив',
    noCards: 'В этой вкладке пока пусто.',
    noWs: 'Без папки',
    pin: 'Закрепить',
    unpin: 'Открепить',
    undo: 'Откатить',
    toArchive: 'В архив',
    restore: 'Вернуть',
    goal: 'Цель',
    summary: 'Суть',
    facts: 'Факты',
    adopted: 'Принято',
    rejected: 'Отвергнуто',
    defects: 'Дефекты',
    files: 'Файлы',
    extSources: 'Внешние IDE:',
    compactHint: 'Выберите диалог, чтобы AI разобрал тезисы и собрал чистый /compact (проверьте пункты перед отправкой).',
    compactNeedsAi: 'Умное сжатие работает только при подключённом ИИ-провайдере (бесплатный ключ Gemini API, Ollama, OpenAI или Anthropic). Без ключа доступен быстрый поиск и статистика контекста.',
    compactGoSettings: 'Подключить ключ API →',
    compactOffline: 'Офлайн-каркас (0 API)',
    compactAi: '✨ AI-тезисы',
    analyze: 'Разобрать',
    copy: 'Копировать /compact',
    sendChat: 'Отправить в чат',
    copied: 'Скопировано в буфер ✓',
    sent: 'Отправлено в чат ✓',
    mediaPh: 'Поиск по скриншотам, PDF, аудио, документам…',
    noMedia: 'Медиафайлов по запросу нет.',
    provTitle: 'Провайдер ИИ (для Памяти и AI /compact)',
    provMode: 'Режим',
    modelLbl: 'Модель (пусто = auto)',
    baseUrlLbl: 'Base URL',
    apiKeyLbl: 'API Key',
    apiKeyPh: 'Оставьте пустым, чтобы не менять',
    gateLbl: 'Быстрый фильтр «ок / спасибо» (gemini-decision-1)',
    strictLbl: 'Строгая изоляция проектов по умолчанию',
    sourcesLbl: 'Источники истории:',
    save: 'Сохранить настройки',
    saved: 'Настройки сохранены ✓',
    keysTitle: 'Ключи Google Gemini API (локально, 0600)',
    keyLabelPh: 'Имя',
    addKey: 'Добавить',
    noKeys: 'Ключи не добавлены. Поиск и граф работают без ключей; ключ нужен только для авто-Летописца и AI /compact.',
    disable: 'Выкл',
    enable: 'Вкл',
    del: 'Удалить',
    appsTitle: 'Подключённые IDE на этом ПК',
    connected: '✓ Подключено (MCP)',
    detected: 'Найдено на ПК',
    notFound: 'Не найдено',
    connect: 'Подключить',
    resync: 'Обновить',
    reindexBtn: '↻ Переиндексировать все IDE (0 API)',
    reindexed: 'Индексация завершена ✓',
    loading: 'Загрузка…',
    errPrefix: 'Ошибка: ',
    fallbackHint: 'Полный офлайн-поиск работает без ключей. Ключи хранятся только в ~/.crossmem/providers.json (0600) и не передаются модели.',
  },
  en: {
    subtitle: 'Shared local memory · AntiGravity · Codex · Claude',
    tabSearch: 'Search',
    tabChronicle: 'Memory · BETA',
    tabCompact: '/compact · BETA',
    tabMedia: 'Media',
    tabSettings: 'Settings',
    refresh: 'Refresh',
    sessions: 'chats',
    topics: 'topics',
    media: 'media',
    searchPh: 'Search decisions, bugs, files, or phrases across all IDEs…',
    all: 'All',
    find: 'Search',
    noHits: 'No matches found. Try a shorter query or reindex in Settings.',
    chronicleHits: 'Chronicle cards',
    turnHits: 'Conversation turns',
    mediaHits: 'Media & files',
    back: '← Back',
    open: 'Open',
    p1: 'Focus',
    p2: 'Background',
    p3: 'Later',
    arch: 'Archive',
    noCards: 'No cards in this shelf yet.',
    noWs: 'No workspace',
    pin: 'Pin',
    unpin: 'Unpin',
    undo: 'Undo',
    toArchive: 'Archive',
    restore: 'Restore',
    goal: 'Goal',
    summary: 'Summary',
    facts: 'Canon facts',
    adopted: 'Adopted',
    rejected: 'Rejected',
    defects: 'Defects',
    files: 'Files',
    extSources: 'External IDEs:',
    compactHint: 'Pick a session to extract AI theses and build a clean /compact prompt (review before sending).',
    compactNeedsAi: 'Smart /compact requires a connected AI provider (free Gemini API key, Ollama, OpenAI, or Anthropic). Without a key, fast search & context telemetry stay available.',
    compactGoSettings: 'Connect API key →',
    compactOffline: 'Offline skeleton (0 API)',
    compactAi: '✨ AI theses',
    analyze: 'Analyze',
    copy: 'Copy /compact',
    sendChat: 'Send to chat',
    copied: 'Copied to clipboard ✓',
    sent: 'Sent to conversation ✓',
    mediaPh: 'Search screenshots, PDFs, audio, docs…',
    noMedia: 'No media items matched.',
    provTitle: 'AI Provider (for Chronicle & AI /compact)',
    provMode: 'Mode',
    modelLbl: 'Model (empty = auto)',
    baseUrlLbl: 'Base URL',
    apiKeyLbl: 'API Key',
    apiKeyPh: 'Leave blank to keep existing key',
    gateLbl: 'Fast small-talk filter (gemini-decision-1)',
    strictLbl: 'Strict project isolation by default',
    sourcesLbl: 'Indexed IDEs:',
    save: 'Save settings',
    saved: 'Settings saved ✓',
    keysTitle: 'Google Gemini API keys (local, 0600)',
    keyLabelPh: 'Label',
    addKey: 'Add',
    noKeys: 'No keys added. Search & relation graph work with 0 keys; an AI key is only needed for Chronicle & AI /compact.',
    disable: 'Disable',
    enable: 'Enable',
    del: 'Delete',
    appsTitle: 'Connected IDEs on this PC',
    connected: '✓ Connected (MCP)',
    detected: 'Detected on PC',
    notFound: 'Not detected',
    connect: 'Connect',
    resync: 'Re-sync',
    reindexBtn: '↻ Reindex all IDEs (0 API)',
    reindexed: 'Reindex complete ✓',
    loading: 'Loading…',
    errPrefix: 'Error: ',
    fallbackHint: 'Fast search runs 100% offline with 0 keys. API keys live strictly in ~/.crossmem/providers.json (0600) and are never exposed to the model.',
  },
};

const state = {
  lang: 'en',
  langManual: false,
  tab: 'search',
  busy: false,
  toast: '',
  toastErr: false,
  toastTimer: null,
  canMessage: false,
  overview: null,
  // Search
  searchQuery: '',
  searchSource: 'all',
  searchRes: null,
  turnView: null,
  // Chronicle
  projectKey: '',
  plane: 'plane1',
  chronicle: null,
  openCardId: '',
  // Compact
  compactSessionUid: '',
  compactUseAi: true,
  compactData: null,
  compactKeep: new Set(),
  compactCompiled: '',
  // Media
  mediaQuery: '',
  mediaKind: 'all',
  mediaItems: null,
  mediaL1: {},
  // Settings draft
  provDraft: '',
};

const t = (k) => (I18N[state.lang] || I18N.en)[k] || I18N.en[k] || k;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k === 'style') node.style.cssText = String(v);
    else if (k === 'text') node.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'value') node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const ch of children.flat()) {
    if (ch === undefined || ch === null || ch === false) continue;
    node.append(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
  }
  return node;
}

function showToast(msg, isErr = false) {
  state.toast = String(msg || '');
  state.toastErr = Boolean(isErr);
  if (state.toastTimer) clearTimeout(state.toastTimer);
  const bar = document.getElementById('cm-toast');
  if (bar) {
    bar.textContent = state.toast;
    bar.className = 'cm-toast show' + (state.toastErr ? ' err' : '');
  }
  state.toastTimer = setTimeout(() => {
    state.toast = '';
    const b = document.getElementById('cm-toast');
    if (b) b.className = 'cm-toast';
  }, 3200);
}

function parseToolPayload(res) {
  if (!res) return { ok: false, error: 'Empty response' };
  if (res.structuredContent && typeof res.structuredContent === 'object') {
    return res.structuredContent;
  }
  const txt = Array.isArray(res.content)
    ? res.content.map((c) => (c && c.type === 'text' ? c.text : '')).join('\n').trim()
    : '';
  try {
    return JSON.parse(txt);
  } catch {
    return { ok: !res.isError, text: txt, error: res.isError ? txt : undefined };
  }
}

const app = new App({ name: 'CrossMem', version: '1.4.0' }, {});

async function callTool(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args });
  return parseToolPayload(res);
}

function detectInitialLang(locale) {
  const loc = String(locale || (typeof navigator !== 'undefined' ? navigator.language : '') || '').toLowerCase();
  return (loc.startsWith('ru') || loc.startsWith('uk') || loc.startsWith('be')) ? 'ru' : 'en';
}

function applyThemeContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return;
  if (ctx.theme) {
    try { applyDocumentTheme(ctx.theme); } catch {}
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles && ctx.styles.variables) {
    try { applyHostStyleVariables(ctx.styles.variables); } catch {}
  }
}

async function loadOverview(silent = false) {
  if (!silent) { state.busy = true; render(); }
  try {
    const d = await callTool('memory_app_state', { action: 'overview', projectKey: state.projectKey || undefined });
    if (!d.ok) {
      showToast(t('errPrefix') + (d.error || 'overview failed'), true);
      return;
    }
    state.overview = d;
    if (!state.projectKey && Array.isArray(d.projects) && d.projects.length) {
      const withCards = d.projects.find((p) => Number(p.cardCount || 0) > 0);
      state.projectKey = (withCards || d.projects[0]).projectKey || 'global-unassigned';
    }
    if (!state.compactSessionUid && Array.isArray(d.recentSessions) && d.recentSessions.length) {
      state.compactSessionUid = d.recentSessions[0].session_uid || '';
    }
    state.provDraft = String(d.config?.chronicle?.provider || 'off');
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false;
    render();
  }
}

async function loadChronicle() {
  state.busy = true; render();
  try {
    const d = await callTool('memory_app_state', {
      action: 'chronicle',
      projectKey: state.projectKey || 'all',
    });
    if (!d.ok) showToast(t('errPrefix') + (d.error || 'chronicle failed'), true);
    else {
      state.chronicle = d;
      if (state.openCardId) {
        for (const pk of ['plane1', 'plane2', 'plane3', 'archive']) {
          if (Array.isArray(d[pk]) && d[pk].some((c) => c.topicId === state.openCardId)) {
            state.plane = pk;
            break;
          }
        }
      }
    }
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function runSearch() {
  const q = state.searchQuery.trim();
  if (!q) return;
  state.turnView = null;
  state.busy = true; render();
  try {
    const d = await callTool('memory_app_state', {
      action: 'search',
      query: q,
      source: state.searchSource === 'all' ? undefined : state.searchSource,
      limit: 16,
    });
    if (!d.ok) showToast(t('errPrefix') + (d.error || 'search failed'), true);
    else state.searchRes = d;
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function openSessionTurns(sessionUid, turnIndex) {
  state.busy = true; render();
  try {
    const from = Math.max(0, Number(turnIndex || 0) - 2);
    const d = await callTool('memory_app_state', {
      action: 'turns',
      sessionUid,
      turnFrom: from,
      turnTo: from + 11,
    });
    if (!d.ok) showToast(t('errPrefix') + (d.error || 'turns failed'), true);
    else state.turnView = d;
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function loadMedia() {
  state.busy = true; render();
  try {
    const d = await callTool('memory_app_state', {
      action: 'media',
      query: state.mediaQuery.trim() || undefined,
      kind: state.mediaKind === 'all' ? undefined : state.mediaKind,
      limit: 24,
    });
    if (!d.ok) showToast(t('errPrefix') + (d.error || 'media failed'), true);
    else state.mediaItems = d.items || [];
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function runCompactAnalyze() {
  if (!state.compactSessionUid) return;
  state.busy = true; render();
  try {
    const d = await callTool('memory_app_compact', {
      action: 'analyze',
      sessionUid: state.compactSessionUid,
      useAi: state.compactUseAi,
      lang: state.lang,
    });
    if (!d.ok) {
      showToast(t('errPrefix') + (d.error || 'compact failed'), true);
      return;
    }
    state.compactData = d;
    state.compactKeep = new Set((d.theses || []).map((x) => x.id));
    state.compactCompiled = d.compiled || '';
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function rebuildCompiledCompact() {
  const theses = Array.isArray(state.compactData?.theses) ? state.compactData.theses : [];
  if (!theses.length) return;
  const kept = theses.filter((x) => state.compactKeep.has(x.id)).map((x) => x.text || x.title);
  const dropped = theses.filter((x) => !state.compactKeep.has(x.id)).map((x) => x.title || x.text);
  const lines = [
    state.lang === 'ru' ? '/compact Сохрани обязательно:' : '/compact Preserve strictly:',
    ...kept.map((s) => `- ${s}`),
  ];
  if (dropped.length) {
    lines.push('', state.lang === 'ru' ? 'Можно опустить:' : 'Safe to drop:', ...dropped.map((s) => `- ${s}`));
  }
  state.compactCompiled = lines.join('\n');
  render();
}

async function copyTextSafe(txt) {
  try {
    await navigator.clipboard.writeText(txt);
    showToast(t('copied'));
    return;
  } catch {}
  try {
    const ta = el('textarea', { style: 'position:fixed;left:-9999px;', value: txt });
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) showToast(t('copied'));
    else showToast(t('errPrefix') + 'Clipboard blocked', true);
  } catch {
    showToast(t('errPrefix') + 'Clipboard blocked', true);
  }
}

function fmtProjLabel(pr) {
  const lbl = String(pr?.label || pr?.projectKey || '');
  if (!lbl || lbl === 'Global / No Workspace' || pr?.projectKey === 'global-unassigned') return t('noWs');
  return lbl;
}

function renderSearchTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const bar = el('div', { class: 'cm-row' });
  const inp = el('input', {
    class: 'cm-input grow',
    type: 'search',
    placeholder: t('searchPh'),
    value: state.searchQuery,
    oninput: (e) => { state.searchQuery = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') void runSearch(); },
  });
  const btn = el('button', {
    class: 'cm-btn primary',
    type: 'button',
    text: t('find'),
    disabled: state.busy,
    onclick: () => void runSearch(),
  });
  bar.append(inp, btn);

  const pills = el('div', { class: 'cm-pills' });
  for (const [key, lbl] of [['all', t('all')], ['agy', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude']]) {
    pills.append(el('button', {
      type: 'button',
      class: 'cm-pill' + (state.searchSource === key ? ' on' : ''),
      text: lbl,
      onclick: () => { state.searchSource = key; if (state.searchQuery.trim()) void runSearch(); else render(); },
    }));
  }
  wrap.append(bar, pills);

  if (state.turnView) {
    const tv = state.turnView;
    const hdr = el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
      el('button', { type: 'button', class: 'cm-btn sm', text: t('back'), onclick: () => { state.turnView = null; render(); } }),
      el('span', { class: 'cm-muted', text: `[${tv.session?.source || ''}] ${tv.session?.title || ''}` })
    );
    wrap.append(hdr);
    for (const tr of (tv.turns || [])) {
      wrap.append(el('div', { class: 'cm-card' },
        el('div', { class: 'cm-card-meta', text: `#${tr.turnIndex} · ${tr.role} · ${(tr.createdAt || '').slice(0, 16).replace('T', ' ')}` }),
        el('div', { class: 'cm-pre', text: String(tr.text ?? tr.content ?? '').slice(0, 1800) })
      ));
    }
    return wrap;
  }

  const res = state.searchRes;
  if (!res) {
    wrap.append(el('div', { class: 'cm-empty', text: t('fallbackHint') }));
    return wrap;
  }
  const total = (res.hits?.length || 0) + (res.chronicleHits?.length || 0) + (res.mediaHits?.length || 0);
  wrap.append(el('div', { class: 'cm-muted', text: `${total} · ${res.elapsedMs ?? 0} ms · ${res.mode || 'fts5'}` }));
  if (!total) {
    wrap.append(el('div', { class: 'cm-empty', text: t('noHits') }));
    return wrap;
  }

  if (res.chronicleHits?.length) {
    wrap.append(el('div', { class: 'cm-subhdr', text: t('chronicleHits') }));
    for (const c of res.chronicleHits) {
      wrap.append(el('button', {
        type: 'button',
        class: 'cm-card click',
        onclick: () => {
          state.tab = 'chronicle';
          if (c.projectKey) state.projectKey = c.projectKey;
          state.openCardId = c.topicId;
          void loadChronicle();
        },
      },
        el('div', { class: 'cm-card-title', text: `[${c.topicId}] ${c.title}` }),
        el('div', { class: 'cm-card-meta', text: `${c.state} · ${c.epistemicStatus}${c.lastSource ? ' · ' + c.lastSource : ''}` }),
        el('div', { class: 'cm-card-body', text: c.summary || '' })
      ));
    }
  }

  if (res.hits?.length) {
    wrap.append(el('div', { class: 'cm-subhdr', text: t('turnHits') }));
    for (const h of res.hits) {
      wrap.append(el('button', {
        type: 'button',
        class: 'cm-card click',
        onclick: () => void openSessionTurns(h.sessionUid, h.turnIndex),
      },
        el('div', { class: 'cm-card-title', text: `[${h.source}] ${h.title || h.sessionUid}` }),
        el('div', { class: 'cm-card-meta', text: `#${h.turnIndex} · ${h.role} · ${(h.createdAt || '').slice(0, 16).replace('T', ' ')}${h.projectLabel ? ' · ' + h.projectLabel : ''}` }),
        el('div', { class: 'cm-card-body', text: String(h.snippet || '').replace(/<\/?mark>/g, '') })
      ));
    }
  }

  if (res.mediaHits?.length) {
    wrap.append(el('div', { class: 'cm-subhdr', text: t('mediaHits') }));
    for (const m of res.mediaHits) {
      wrap.append(el('div', { class: 'cm-card' },
        el('div', { class: 'cm-card-title', text: `[${m.kind}] ${m.file_name}` }),
        el('div', { class: 'cm-card-body', text: m.l0_summary || m.file_path || '' })
      ));
    }
  }
  return wrap;
}

function renderChronicleTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const projects = state.chronicle?.projects || state.overview?.projects || [];
  const topRow = el('div', { class: 'cm-row' });
  const sel = el('select', {
    class: 'cm-select grow',
    onchange: (e) => { state.projectKey = e.target.value; state.openCardId = ''; void loadChronicle(); },
  });
  sel.append(el('option', { value: 'all', text: t('all'), selected: state.projectKey === 'all' }));
  for (const pr of projects) {
    if (!Number(pr.cardCount || 0) && pr.projectKey !== state.projectKey) continue;
    sel.append(el('option', {
      value: pr.projectKey,
      text: `${fmtProjLabel(pr)} (${pr.cardCount || 0})`,
      selected: pr.projectKey === state.projectKey,
    }));
  }
  topRow.append(sel);
  wrap.append(topRow);

  const ch = state.chronicle;
  if (!ch) {
    wrap.append(el('div', { class: 'cm-empty', text: t('loading') }));
    return wrap;
  }

  // External IDE filter chips for selected project (mirrors setChronicleMemoryPolicy contract)
  const pol = ch.memoryPolicy;
  if (pol && state.projectKey && state.projectKey !== 'all') {
    const extNames = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude' };
    const hostKey = String(pol.hostSource || 'agy').toLowerCase();
    const availExt = Array.isArray(pol.availableExternalSources) && pol.availableExternalSources.length
      ? pol.availableExternalSources.filter((s) => s !== hostKey)
      : ['agy', 'codex', 'claude'].filter((s) => s !== hostKey);
    const activeExt = new Set(pol.includeExternal && Array.isArray(pol.externalSources) ? pol.externalSources : []);
    const extRow = el('div', { class: 'cm-pills' }, el('span', { class: 'cm-muted', text: `${t('extSources')} +` }));
    for (const sk of availExt) {
      const on = activeExt.has(sk);
      extRow.append(el('button', {
        type: 'button',
        class: 'cm-pill' + (on ? ' on' : ''),
        text: extNames[sk] || sk,
        onclick: async () => {
          try {
            const nextExt = availExt.filter((x) => (x === sk ? !on : activeExt.has(x)));
            const r = await callTool('memory_app_settings', {
              action: 'policy',
              projectKey: state.projectKey,
              hostSource: hostKey,
              includeExternal: nextExt.length > 0,
              externalSources: nextExt,
            });
            if (r.ok) void loadChronicle();
            else showToast(t('errPrefix') + (r.error || 'policy error'), true);
          } catch (err) {
            showToast(t('errPrefix') + (err?.message || err), true);
          }
        },
      }));
    }
    wrap.append(extRow);
  }

  const cnt = ch.counts || {};
  const tabs = el('div', { class: 'cm-pills' });
  for (const [pk, lbl] of [
    ['plane1', `${t('p1')} (${cnt.plane1 || 0})`],
    ['plane2', `${t('p2')} (${cnt.plane2 || 0})`],
    ['plane3', `${t('p3')} (${cnt.plane3 || 0})`],
    ['archive', `${t('arch')} (${cnt.archive || 0})`],
  ]) {
    tabs.append(el('button', {
      type: 'button',
      class: 'cm-pill' + (state.plane === pk ? ' on' : ''),
      text: lbl,
      onclick: () => { state.plane = pk; state.openCardId = ''; render(); },
    }));
  }
  wrap.append(tabs);

  const cards = Array.isArray(ch[state.plane]) ? ch[state.plane] : [];
  if (!cards.length) {
    wrap.append(el('div', { class: 'cm-empty', text: t('noCards') }));
    return wrap;
  }

  for (const c of cards.slice(0, 40)) {
    const isOpen = state.openCardId === c.topicId;
    const l3 = c.layer3 || {};
    const facts = Array.isArray(l3.canonFacts) ? l3.canonFacts : [];
    const defs = Array.isArray(l3.knownDefects) ? l3.knownDefects : [];
    const openDefs = defs.filter((d) => d && d.status !== 'resolved').length;
    const cardBox = el('div', { class: 'cm-card' + (c.pinned ? ' pinned' : '') });
    cardBox.append(el('button', {
      type: 'button',
      class: 'cm-card-head',
      onclick: () => { state.openCardId = isOpen ? '' : c.topicId; render(); },
    },
      el('div', { class: 'cm-card-title', text: `${c.pinned ? '📌 ' : ''}${c.title}` }),
      el('div', { class: 'cm-card-meta', text: `${c.topicId} · ${c.epistemicStatus || ''} · ${facts.length}f${openDefs ? ` · !${openDefs}` : ''}${c.lastSource ? ' · ' + c.lastSource : ''} ${isOpen ? '▴' : '▾'}` }),
      !isOpen && c.layer2Summary ? el('div', { class: 'cm-card-body clamp', text: c.layer2Summary }) : null
    ));

    if (isOpen) {
      const det = el('div', { class: 'cm-detail' });
      if (l3.goal) det.append(el('div', {}, el('strong', { text: t('goal') + ': ' }), l3.goal));
      if (c.layer2Summary) det.append(el('div', {}, el('strong', { text: t('summary') + ': ' }), c.layer2Summary));
      if (facts.length) {
        det.append(el('div', { class: 'cm-subhdr', text: t('facts') }));
        const ul = el('ul', { class: 'cm-list' });
        for (const f of facts) {
          const txt = typeof f === 'string' ? f : (f.text || f.fact || '');
          if (txt) ul.append(el('li', { text: `${f.id ? `[${f.id}] ` : ''}${txt}` }));
        }
        det.append(ul);
      }
      if (l3.adoptedBranch?.title) {
        det.append(el('div', {}, el('strong', { text: t('adopted') + ': ' }), `${l3.adoptedBranch.title}${l3.adoptedBranch.summary ? ' — ' + l3.adoptedBranch.summary : ''}`));
      }
      if (Array.isArray(l3.rejectedAlternatives) && l3.rejectedAlternatives.length) {
        det.append(el('div', { class: 'cm-subhdr', text: t('rejected') }));
        const ul = el('ul', { class: 'cm-list' });
        for (const r of l3.rejectedAlternatives) {
          ul.append(el('li', { text: `${r.title || ''}${r.reason ? ' — ' + r.reason : ''}` }));
        }
        det.append(ul);
      }
      if (defs.length) {
        det.append(el('div', { class: 'cm-subhdr', text: t('defects') }));
        const ul = el('ul', { class: 'cm-list' });
        for (const d of defs) ul.append(el('li', { text: `[${d.status || 'open'}] ${d.title || ''}` }));
        det.append(ul);
      }
      const linkedFiles = Array.isArray(c.linkedFiles) && c.linkedFiles.length ? c.linkedFiles : (Array.isArray(l3.linkedFiles) ? l3.linkedFiles : []);
      if (linkedFiles.length) {
        det.append(el('div', { class: 'cm-card-meta', text: `${t('files')}: ${linkedFiles.join(', ')}` }));
      }

      const acts = el('div', { class: 'cm-row', style: 'margin-top:8px;flex-wrap:wrap;' });
      acts.append(el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: c.pinned ? t('unpin') : t('pin'),
        onclick: async () => {
          try {
            const r = await callTool('memory_save', { action: c.pinned ? 'unpin' : 'pin', topicId: c.topicId });
            if (r.ok === false || r.error) showToast(t('errPrefix') + (r.error || 'failed'), true);
            else void loadChronicle();
          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
        },
      }));
      acts.append(el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: t('undo'),
        onclick: async () => {
          try {
            const r = await callTool('memory_save', { action: 'undo', topicId: c.topicId });
            if (r.ok === false || r.error) showToast(t('errPrefix') + (r.error || 'undo failed'), true);
            else void loadChronicle();
          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
        },
      }));
      const isArch = state.plane === 'archive';
      acts.append(el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: isArch ? t('restore') : t('toArchive'),
        onclick: async () => {
          try {
            const r = await callTool('memory_save', {
              action: 'set_state',
              topicId: c.topicId,
              state: isArch ? 'foreground_active' : 'completed_archived',
            });
            if (r.ok === false || r.error) showToast(t('errPrefix') + (r.error || 'state failed'), true);
            else { state.openCardId = ''; void loadChronicle(); }
          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
        },
      }));
      det.append(acts);
      cardBox.append(det);
    }
    wrap.append(cardBox);
  }
  return wrap;
}

function renderCompactTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const hasAi = Boolean(state.overview?.hasAiProvider);
  const sessions = state.overview?.recentSessions || [];
  if (!hasAi) {
    const selInfo = sessions.find((s) => s.session_uid === state.compactSessionUid) || sessions[0];
    wrap.append(
      el('div', { class: 'cm-card' },
        el('div', { class: 'cm-card-title', text: '✨ Smart /compact · BETA' }),
        el('div', { class: 'cm-card-body', text: t('compactNeedsAi') }),
        selInfo ? el('div', { class: 'cm-card-meta', text: `[${selInfo.source}] ${(selInfo.title || selInfo.session_uid).slice(0, 62)} · ${selInfo.turn_count || 0} turns` }) : null,
        el('div', { class: 'cm-row', style: 'margin-top:8px;' },
          el('button', {
            type: 'button',
            class: 'cm-btn primary',
            text: t('compactGoSettings'),
            onclick: () => { state.tab = 'settings'; render(); },
          })
        )
      )
    );
    return wrap;
  }
  wrap.append(el('div', { class: 'cm-muted', text: t('compactHint') }));
  const sel = el('select', {
    class: 'cm-select',
    onchange: (e) => { state.compactSessionUid = e.target.value; },
  });
  for (const s of sessions) {
    sel.append(el('option', {
      value: s.session_uid,
      text: `[${s.source}] ${(s.title || s.session_uid).slice(0, 62)} (${s.turn_count || 0})`,
      selected: s.session_uid === state.compactSessionUid,
    }));
  }
  const modeRow = el('div', { class: 'cm-row', style: 'justify-content:flex-end;flex-wrap:wrap;' },
    el('button', {
      type: 'button',
      class: 'cm-btn primary',
      text: state.busy ? t('loading') : t('analyze'),
      disabled: state.busy || !state.compactSessionUid,
      onclick: () => { state.compactUseAi = true; void runCompactAnalyze(); },
    })
  );
  wrap.append(sel, modeRow);

  const cd = state.compactData;
  if (cd) {
    if (cd.summaryLine) wrap.append(el('div', { class: 'cm-card-meta', text: cd.summaryLine }));
    for (const th of (cd.theses || [])) {
      const checked = state.compactKeep.has(th.id);
      wrap.append(el('label', { class: 'cm-card cm-chk' },
        el('input', {
          type: 'checkbox',
          checked,
          onchange: () => {
            if (state.compactKeep.has(th.id)) state.compactKeep.delete(th.id);
            else state.compactKeep.add(th.id);
            void rebuildCompiledCompact();
          },
        }),
        el('div', {},
          el('div', { class: 'cm-card-title', text: th.title || '' }),
          th.text && th.text !== th.title ? el('div', { class: 'cm-card-body', text: th.text }) : null
        )
      ));
    }
    const ta = el('textarea', {
      class: 'cm-textarea',
      rows: 7,
      value: state.compactCompiled,
      oninput: (e) => { state.compactCompiled = e.target.value; },
    });
    const foot = el('div', { class: 'cm-row' },
      el('button', { type: 'button', class: 'cm-btn primary', text: t('copy'), onclick: () => void copyTextSafe(state.compactCompiled) }),
      state.canMessage ? el('button', {
        type: 'button',
        class: 'cm-btn',
        text: t('sendChat'),
        onclick: async () => {
          try {
            await app.sendMessage({ role: 'user', content: [{ type: 'text', text: state.compactCompiled }] });
            showToast(t('sent'));
          } catch (err) {
            showToast(t('errPrefix') + (err?.message || err), true);
          }
        },
      }) : null
    );
    wrap.append(ta, foot);
  }
  return wrap;
}

function renderMediaTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const bar = el('div', { class: 'cm-row' },
    el('input', {
      class: 'cm-input grow',
      type: 'search',
      placeholder: t('mediaPh'),
      value: state.mediaQuery,
      oninput: (e) => { state.mediaQuery = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter') void loadMedia(); },
    }),
    el('button', { type: 'button', class: 'cm-btn primary', text: t('find'), onclick: () => void loadMedia() })
  );
  const pills = el('div', { class: 'cm-pills' });
  for (const k of ['all', 'image', 'pdf', 'audio', 'doc']) {
    pills.append(el('button', {
      type: 'button',
      class: 'cm-pill' + (state.mediaKind === k ? ' on' : ''),
      text: k === 'all' ? t('all') : k,
      onclick: () => { state.mediaKind = k; void loadMedia(); },
    }));
  }
  wrap.append(bar, pills);
  const items = state.mediaItems;
  if (items === null) {
    wrap.append(el('div', { class: 'cm-empty', text: t('loading') }));
    return wrap;
  }
  if (!items.length) {
    wrap.append(el('div', { class: 'cm-empty', text: t('noMedia') }));
    return wrap;
  }
  for (const m of items) {
    const fName = m.fileName || m.file_name || m.sha256 || 'file';
    const fPath = m.filePath || m.file_path || '';
    const l0 = m.l0Summary || m.l0_summary || '';
    const l1 = state.mediaL1[m.sha256];
    wrap.append(el('button', {
      type: 'button',
      class: 'cm-card click',
      onclick: async () => {
        if (l1) { delete state.mediaL1[m.sha256]; render(); return; }
        try {
          const r = await callTool('memory_app_state', { action: 'media_l1', sha256: m.sha256 });
          if (r.ok && r.item) {
            const st = r.item.l1Structure;
            const stText = typeof st === 'string'
              ? st
              : (st && typeof st === 'object'
                  ? (Array.isArray(st.headings) && st.headings.length
                      ? st.headings.join(' · ')
                      : JSON.stringify(st, null, 2).slice(0, 900))
                  : '');
            state.mediaL1[m.sha256] = stText || r.item.l0Summary || r.item.filePath || fPath || 'OK';
            render();
          } else {
            showToast(t('errPrefix') + (r.error || 'L1 unavailable'), true);
          }
        } catch (err) {
          showToast(t('errPrefix') + (err?.message || err), true);
        }
      },
    },
      el('div', { class: 'cm-card-title', text: `[${m.kind}] ${fName}` }),
      el('div', { class: 'cm-card-meta', text: `${m.status} · sha:${String(m.sha256 || '').slice(0, 10)}` }),
      el('div', { class: l1 ? 'cm-pre' : 'cm-card-body', text: l1 || l0 || fPath })
    ));
  }
  return wrap;
}

function renderSettingsTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const ov = state.overview || {};
  const cfg = ov.config || {};
  const cp = ov.customProvider || {};
  const pv = state.provDraft || cfg.chronicle?.provider || 'off';

  // 1. Provider card
  const pCard = el('div', { class: 'cm-card' });
  pCard.append(el('div', { class: 'cm-subhdr', text: t('provTitle') }));
  const sel = el('select', {
    class: 'cm-select',
    id: 's-prov',
    onchange: (e) => { state.provDraft = e.target.value; render(); },
  },
    el('option', { value: 'off', text: 'off — 100% offline (0 network calls)', selected: pv === 'off' }),
    el('option', { value: 'byok-gemini', text: 'byok-gemini — Google AI Studio (free tier)', selected: pv === 'byok-gemini' }),
    el('option', { value: 'cli:agy', text: 'cli:agy — AntiGravity CLI (warm subscription)', selected: pv === 'cli:agy' }),
    el('option', { value: 'cli:codex', text: 'cli:codex — Codex CLI (warm subscription)', selected: pv === 'cli:codex' }),
    el('option', { value: 'cli:gemini', text: 'cli:gemini — Gemini CLI (subscription)', selected: pv === 'cli:gemini' }),
    el('option', { value: 'cli:claude', text: 'cli:claude — Claude Code CLI (subscription)', selected: pv === 'cli:claude' }),
    el('option', { value: 'openai-compat', text: 'openai-compat — OpenAI / OpenRouter / NVIDIA NIM / DeepSeek', selected: pv === 'openai-compat' }),
    el('option', { value: 'anthropic', text: 'anthropic — Anthropic Claude API', selected: pv === 'anthropic' }),
    el('option', { value: 'ollama', text: 'ollama — local PC model (127.0.0.1:11434)', selected: pv === 'ollama' }),
    el('option', { value: 'native-light', text: 'native-light — CLI subscription model', selected: pv === 'native-light' })
  );
  const modelInp = el('input', {
    class: 'cm-input',
    id: 's-model',
    type: 'text',
    value: cfg.chronicle?.model || '',
    placeholder: 'auto / gemini-3.5-flash-lite',
  });
  pCard.append(el('label', { class: 'cm-lbl', text: t('provMode') }, sel));
  pCard.append(el('label', { class: 'cm-lbl', text: t('modelLbl') }, modelInp));

  let urlInp = null;
  let keyInp = null;
  if (pv === 'openai-compat' || pv === 'anthropic' || pv === 'ollama') {
    const curUrl = pv === 'openai-compat' ? (cp.openaiBaseUrl || '') : (pv === 'anthropic' ? (cp.anthropicBaseUrl || 'https://api.anthropic.com') : (cp.ollamaUrl || 'http://127.0.0.1:11434'));
    const mask = pv === 'openai-compat' ? cp.openaiKeyMasked : (pv === 'anthropic' ? cp.anthropicKeyMasked : '');
    urlInp = el('input', {
      class: 'cm-input',
      type: 'url',
      value: curUrl,
      placeholder: pv === 'ollama' ? 'http://127.0.0.1:11434' : 'https://openrouter.ai/api/v1',
    });
    pCard.append(el('label', { class: 'cm-lbl', text: t('baseUrlLbl') }, urlInp));
    if (pv !== 'ollama') {
      keyInp = el('input', {
        class: 'cm-input',
        type: 'password',
        value: '',
        autocomplete: 'off',
        placeholder: mask ? `${mask} — ${t('apiKeyPh')}` : t('apiKeyPh'),
      });
      pCard.append(el('label', { class: 'cm-lbl', text: `${t('apiKeyLbl')}${mask ? ` (${mask})` : ''}` }, keyInp));
    }
  }

  const gateChk = el('input', { type: 'checkbox', checked: cfg.chronicle?.decisionGate !== false });
  const strictChk = el('input', { type: 'checkbox', checked: Boolean(cfg.strictWorkspace) });
  pCard.append(el('label', { class: 'cm-chk' }, gateChk, el('span', { text: t('gateLbl') })));
  pCard.append(el('label', { class: 'cm-chk' }, strictChk, el('span', { text: t('strictLbl') })));

  const srcSet = new Set(cfg.enabledSources || ['agy', 'codex', 'claude']);
  const cAgy = el('input', { type: 'checkbox', checked: srcSet.has('agy') });
  const cCdx = el('input', { type: 'checkbox', checked: srcSet.has('codex') });
  const cCld = el('input', { type: 'checkbox', checked: srcSet.has('claude') });
  pCard.append(el('div', { class: 'cm-row', style: 'gap:12px;flex-wrap:wrap;' },
    el('span', { class: 'cm-muted', text: t('sourcesLbl') }),
    el('label', { class: 'cm-chk' }, cAgy, 'AntiGravity'),
    el('label', { class: 'cm-chk' }, cCdx, 'Codex'),
    el('label', { class: 'cm-chk' }, cCld, 'Claude')
  ));

  pCard.append(el('button', {
    type: 'button',
    class: 'cm-btn primary',
    style: 'margin-top:6px;',
    text: t('save'),
    onclick: async () => {
      const enabledSources = [];
      if (cAgy.checked) enabledSources.push('agy');
      if (cCdx.checked) enabledSources.push('codex');
      if (cCld.checked) enabledSources.push('claude');
      const payload = {
        action: 'config',
        provider: pv,
        model: modelInp.value.trim(),
        decisionGate: gateChk.checked,
        strictWorkspace: strictChk.checked,
        enabledSources,
      };
      if (pv === 'openai-compat' && urlInp) {
        payload.openaiBaseUrl = urlInp.value.trim();
        if (keyInp?.value.trim()) payload.openaiApiKey = keyInp.value.trim();
      } else if (pv === 'anthropic' && urlInp) {
        payload.anthropicBaseUrl = urlInp.value.trim() || 'https://api.anthropic.com';
        if (keyInp?.value.trim()) payload.anthropicApiKey = keyInp.value.trim();
      } else if (pv === 'ollama' && urlInp) {
        payload.ollamaUrl = urlInp.value.trim() || 'http://127.0.0.1:11434';
      }
      try {
        const r = await callTool('memory_app_settings', payload);
        if (r.ok) {
          if (keyInp) keyInp.value = '';
          showToast(t('saved'));
          await loadOverview(true);
        } else {
          showToast(t('errPrefix') + (r.error || 'save failed'), true);
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      }
    },
  }));
  wrap.append(pCard);

  // 2. Gemini keys pool card
  const kCard = el('div', { class: 'cm-card' });
  kCard.append(el('div', { class: 'cm-subhdr', text: t('keysTitle') }));
  const keys = Array.isArray(ov.keys) ? ov.keys : [];
  if (!keys.length) {
    kCard.append(el('div', { class: 'cm-muted', text: t('noKeys') }));
  } else {
    for (const k of keys) {
      kCard.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--cm-border);' },
        el('div', {},
          el('strong', { text: k.label || k.id }),
          el('span', { class: 'cm-muted', text: ` · ${k.masked} · ${k.usedToday || 0} req` })
        ),
        el('div', { class: 'cm-row', style: 'gap:4px;' },
          el('button', {
            type: 'button',
            class: 'cm-btn sm',
            text: k.disabled ? t('enable') : t('disable'),
            onclick: async () => {
              try {
                const r = await callTool('memory_app_settings', { action: 'toggle_key', keyId: k.id });
                if (!r.ok) showToast(t('errPrefix') + (r.error || 'failed'), true);
                else await loadOverview(true);
              } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
            },
          }),
          el('button', {
            type: 'button',
            class: 'cm-btn sm danger',
            text: '✕',
            'aria-label': t('del'),
            onclick: async () => {
              try {
                const r = await callTool('memory_app_settings', { action: 'delete_key', keyId: k.id });
                if (!r.ok) showToast(t('errPrefix') + (r.error || 'failed'), true);
                else await loadOverview(true);
              } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
            },
          })
        )
      ));
    }
  }
  const kLbl = el('input', { class: 'cm-input', style: 'width:96px;', placeholder: t('keyLabelPh'), autocomplete: 'off' });
  const kVal = el('input', { class: 'cm-input grow', type: 'password', placeholder: 'AIzaSy...', autocomplete: 'off' });
  kCard.append(el('div', { class: 'cm-row', style: 'margin-top:8px;' },
    kLbl,
    kVal,
    el('button', {
      type: 'button',
      class: 'cm-btn primary sm',
      text: t('addKey'),
      onclick: async () => {
        const raw = kVal.value.trim();
        if (!raw) return;
        try {
          const r = await callTool('memory_app_settings', { action: 'add_key', keyLabel: kLbl.value.trim() || 'Primary', keyValue: raw });
          if (r.ok) { kLbl.value = ''; kVal.value = ''; showToast(t('saved')); await loadOverview(true); }
          else showToast(t('errPrefix') + (r.error || 'failed'), true);
        } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
      },
    })
  ));
  wrap.append(kCard);

  // 3. Connected IDEs card
  const aCard = el('div', { class: 'cm-card' });
  aCard.append(el('div', { class: 'cm-subhdr', text: t('appsTitle') }));
  const apps = ov.desktopApps || {};
  for (const [key, label, info] of [
    ['antigravity', 'AntiGravity 2.0', apps.antigravity],
    ['codex', 'Codex Desktop / CLI', apps.codex],
    ['claude', 'Claude Desktop', apps.claude],
  ]) {
    const found = Boolean(info?.detected || info?.desktopDetected || info?.historyAvailable);
    const cfgd = Boolean(info?.mcpConfigured);
    aCard.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--cm-border);' },
      el('div', {},
        el('div', { class: 'cm-card-title', text: label }),
        el('div', { class: 'cm-card-meta', text: found ? (cfgd ? t('connected') : t('detected')) : t('notFound') })
      ),
      el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: cfgd ? t('resync') : t('connect'),
        onclick: async () => {
          try {
            const r = await callTool('memory_app_settings', { action: 'setup_ide', setupTarget: key });
            showToast(r.ok ? `${label}: OK ✓` : (t('errPrefix') + (r.error || 'failed')), !r.ok);
            await loadOverview(true);
          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
        },
      })
    ));
  }
  aCard.append(el('button', {
    type: 'button',
    class: 'cm-btn sm',
    style: 'margin-top:8px;',
    text: state.busy ? t('loading') : t('reindexBtn'),
    disabled: state.busy,
    onclick: async () => {
      state.busy = true; render();
      try {
        const r = await callTool('memory_app_settings', { action: 'reindex' });
        showToast(r.ok ? `${t('reindexed')} (${r.elapsedMs ?? 0} ms)` : (t('errPrefix') + (r.error || 'failed')), !r.ok);
        await loadOverview(true);
      } finally { state.busy = false; render(); }
    },
  }));
  wrap.append(aCard);
  return wrap;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;
  const ov = state.overview;
  const tot = ov?.database?.totals || {};
  const sizeMb = ov?.database?.fileSizeBytes ? (ov.database.fileSizeBytes / 1048576).toFixed(1) + ' MB' : '';

  const head = el('header', { class: 'cm-head' },
    el('div', {},
      el('div', { class: 'cm-brand' },
        el('span', { class: 'cm-dot' }),
        el('strong', { text: 'CrossMem' }),
        el('span', { class: 'cm-badge', text: `v${ov?.version || '1.4.0'}` }),
        tot.sessions !== undefined ? el('span', { class: 'cm-muted', text: `${tot.sessions} ${t('sessions')} · ${tot.topics || 0} ${t('topics')}${sizeMb ? ' · ' + sizeMb : ''}` }) : null
      ),
      el('div', { class: 'cm-muted', style: 'font-size:11px;', text: t('subtitle') })
    ),
    el('div', { class: 'cm-row', style: 'gap:6px;' },
      el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: '↻',
        title: t('refresh'),
        onclick: () => {
          void loadOverview(true);
          if (state.tab === 'chronicle') void loadChronicle();
          if (state.tab === 'media') void loadMedia();
        },
      }),
      el('button', {
        type: 'button',
        class: 'cm-btn sm',
        text: state.lang === 'ru' ? 'EN' : 'RU',
        onclick: () => { state.langManual = true; state.lang = state.lang === 'ru' ? 'en' : 'ru'; render(); },
      })
    )
  );

  const nav = el('nav', { class: 'cm-tabs', role: 'tablist' });
  for (const [id, icon, key] of [
    ['search', '🔍', 'tabSearch'],
    ['chronicle', '🧠', 'tabChronicle'],
    ['compact', '✂️', 'tabCompact'],
    ['media', '🖼️', 'tabMedia'],
    ['settings', '⚙️', 'tabSettings'],
  ]) {
    nav.append(el('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(state.tab === id),
      class: 'cm-tab' + (state.tab === id ? ' active' : ''),
      text: `${icon} ${t(key)}`,
      onclick: () => {
        state.tab = id;
        if (id === 'chronicle' && !state.chronicle) void loadChronicle();
        else if (id === 'media' && state.mediaItems === null) void loadMedia();
        else render();
      },
    }));
  }

  let body;
  if (state.tab === 'search') body = renderSearchTab();
  else if (state.tab === 'chronicle') body = renderChronicleTab();
  else if (state.tab === 'compact') body = renderCompactTab();
  else if (state.tab === 'media') body = renderMediaTab();
  else body = renderSettingsTab();

  root.replaceChildren(
    head,
    nav,
    el('main', { class: 'cm-main' }, body),
    el('div', { id: 'cm-toast', role: 'status', class: 'cm-toast' + (state.toast ? ' show' + (state.toastErr ? ' err' : '') : ''), text: state.toast })
  );
}

function applyInitialArgs(args) {
  if (!args || typeof args !== 'object') return;
  if (['search', 'chronicle', 'compact', 'media', 'settings'].includes(args.tab)) {
    state.tab = args.tab;
  }
  if (typeof args.workspace === 'string' && args.workspace.trim()) {
    state.projectKey = args.workspace.trim();
  }
  if (typeof args.query === 'string' && args.query.trim()) {
    state.searchQuery = args.query.trim();
    state.tab = 'search';
  }
}

// Register ALL MCP Apps handlers BEFORE calling app.connect()!
app.ontoolinput = ({ arguments: args }) => {
  applyInitialArgs(args);
  render();
};

app.ontoolresult = (result) => {
  const payload = parseToolPayload(result);
  if (payload && payload.ok) {
    state.overview = payload;
    if (payload.initialTab && ['search', 'chronicle', 'compact', 'media', 'settings'].includes(payload.initialTab)) {
      state.tab = payload.initialTab;
    }
    if (payload.initialWorkspace) state.projectKey = payload.initialWorkspace;
    if (!state.projectKey && Array.isArray(payload.projects) && payload.projects.length) {
      const withCards = payload.projects.find((p) => Number(p.cardCount || 0) > 0);
      state.projectKey = (withCards || payload.projects[0]).projectKey || 'global-unassigned';
    }
    if (!state.compactSessionUid && Array.isArray(payload.recentSessions) && payload.recentSessions.length) {
      state.compactSessionUid = payload.recentSessions[0].session_uid || '';
    }
    state.provDraft = String(payload.config?.chronicle?.provider || 'off');
    if (payload.initialQuery) {
      state.searchQuery = payload.initialQuery;
      state.tab = 'search';
      void runSearch();
      return;
    }
    if (state.tab === 'chronicle') void loadChronicle();
    else if (state.tab === 'media') void loadMedia();
  }
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyThemeContext(ctx);
  if (ctx?.locale && !state.langManual) {
    const next = detectInitialLang(ctx.locale);
    if (next !== state.lang) { state.lang = next; render(); }
  }
};

async function boot() {
  state.lang = detectInitialLang('');
  render();
  try {
    await app.connect();
    const ctx = app.getHostContext?.();
    if (ctx) {
      applyThemeContext(ctx);
      if (ctx.locale) state.lang = detectInitialLang(ctx.locale);
    }
    const caps = app.getHostCapabilities?.() || {};
    state.canMessage = Boolean(caps.message);
    if (!state.overview) {
      await loadOverview(false);
    } else {
      render();
    }
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || 'MCP host handshake failed'), true);
  }
}

void boot();
