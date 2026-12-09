// Source for src/mcp_app.html inline bundle. Rebuild with: npx esbuild scripts/mcp_app_client.js --bundle --format=iife --target=es2022 --minify (requires @modelcontextprotocol/ext-apps).
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import {
  CROSSMEM_LINKS,
  CROSSMEM_SPOTLIGHT_AUTO_POPUP,
  CROSSMEM_SPOTLIGHT_ID,
  CROSSMEM_SPOTLIGHT_MIN_AGE_MS,
  CROSSMEM_STAR_MIN_AGE_MS,
  CROSSMEM_WHATS_NEW_VERSION,
  UI_LANGS,
  UI_STRINGS,
  resolveUiLang,
} from '../src/ui_i18n.js';

const I18N = UI_STRINGS;

const state = {
  lang: 'en',
  langManual: false,
  tab: 'chronicle',
  busy: false,
  toast: '',
  toastErr: false,
  toastTimer: null,
  canMessage: false,
  overview: null,
  showWhatsNew: false,
  whatsNewChecked: false,
  starDismissedLocal: false,
  archiveQuery: '',
  archiveShowAll: false,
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
  sessionUid: '',
  chrDrawer: '', // '' | 'settings' | 'preview' | 'add'
  previewData: null,
  // Compact
  compactSessionUid: '',
  compactUseAi: true,
  compactData: null,
  compactModes: {},
  compactKeep: new Set(),
  compactCompiled: '',
  // Media
  mediaQuery: '',
  mediaKind: 'all',
  mediaItems: null,
  mediaL1: {},
  // Settings draft
  provDraft: '',
  connFormProto: '',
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

const app = new App({ name: 'CrossMem', version: '1.6.0' }, {});

async function callTool(name, args = {}) {
  const res = await app.callServerTool({ name, arguments: args });
  return parseToolPayload(res);
}

function openExternalSafe(url) {
  try {
    if (typeof app.openLink === 'function') {
      void app.openLink({ url });
      return;
    }
  } catch {}
  try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {}
}

function detectInitialLang(locale) {
  const nav = typeof navigator !== 'undefined' ? navigator.language : '';
  return resolveUiLang(locale || '', nav || '');
}

function applyUiPrefsFromOverview(ov) {
  const ui = ov?.uiPrefs || ov?.config?.ui || {};
  if (ui.lang && !state.langManual) {
    state.lang = resolveUiLang(ui.lang, '');
  }
  if (!state.whatsNewChecked && ov?.ok) {
    state.whatsNewChecked = true;
    const isPre = String(ov.version || '').includes('-');
    const firstSeen = Number(ui.firstSeenAt || 0);
    const oldEnough = firstSeen > 0 && (Date.now() - firstSeen) >= CROSSMEM_SPOTLIGHT_MIN_AGE_MS;
    const seen = String(ui.lastSeenWhatsNewVersion || '');
    if (CROSSMEM_SPOTLIGHT_AUTO_POPUP && CROSSMEM_SPOTLIGHT_ID && !isPre && oldEnough && seen !== CROSSMEM_SPOTLIGHT_ID && seen !== CROSSMEM_WHATS_NEW_VERSION) {
      state.showWhatsNew = true;
    }
  }
}

async function saveUiPrefsPatch(patch) {
  try {
    const r = await callTool('memory_app_settings', { action: 'ui_prefs', ...patch });
    if (r?.ok && r.uiPrefs && state.overview) {
      state.overview.uiPrefs = r.uiPrefs;
      if (state.overview.config) state.overview.config.ui = r.uiPrefs;
    }
  } catch {}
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
    const d = await callTool('memory_app_state', {
      action: 'overview',
      projectKey: state.projectKey || undefined,
      sessionUid: state.sessionUid || undefined,
    });
    if (!d.ok) {
      showToast(t('errPrefix') + (d.error || 'overview failed'), true);
      return;
    }
    state.overview = d;
    applyUiPrefsFromOverview(d);
    if (!state.sessionUid && d.activeSession?.sessionUid) {
      state.sessionUid = d.activeSession.sessionUid;
    }
    if (!state.projectKey) {
      if (d.activeSession?.projectKey) {
        state.projectKey = d.activeSession.projectKey;
      } else if (Array.isArray(d.projects) && d.projects.length) {
        const withCards = d.projects.find((p) => Number(p.cardCount || 0) > 0);
        state.projectKey = (withCards || d.projects[0]).projectKey || 'global-unassigned';
      }
    }
    if (!state.compactSessionUid) {
      state.compactSessionUid = state.sessionUid || d.recentSessions?.[0]?.session_uid || '';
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
    const sessRow = (state.overview?.recentSessions || []).find((s) => s.session_uid === state.sessionUid);
    const hostSrc = sessRow?.source || state.overview?.activeSession?.source || 'agy';
    const d = await callTool('memory_app_state', {
      action: 'chronicle',
      projectKey: state.projectKey || 'all',
      sessionUid: state.sessionUid || undefined,
      hostSource: ['agy', 'codex', 'claude'].includes(hostSrc) ? hostSrc : 'agy',
    });
    if (!d.ok) showToast(t('errPrefix') + (d.error || 'chronicle failed'), true);
    else {
      state.chronicle = d;
      if (!state.sessionUid && d.activeSession?.sessionUid) state.sessionUid = d.activeSession.sessionUid;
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
  const uid = state.compactSessionUid || state.sessionUid;
  if (!uid) return;
  state.compactSessionUid = uid;
  state.busy = true; render();
  try {
    const d = await callTool('memory_app_compact', {
      action: 'analyze',
      sessionUid: uid,
      useAi: true,
      lang: state.lang,
    });
    if (!d.ok) {
      showToast(t('errPrefix') + (d.error || 'compact failed'), true);
      return;
    }
    state.compactData = d;
    state.compactModes = {};
    for (const x of (d.theses || [])) state.compactModes[x.id] = x.recommendedMode || 'brief';
    state.compactKeep = new Set((d.theses || []).filter((x) => (x.recommendedMode || 'brief') !== 'drop').map((x) => x.id));
    state.compactCompiled = d.compiled || '';
  } catch (err) {
    showToast(t('errPrefix') + (err?.message || err), true);
  } finally {
    state.busy = false; render();
  }
}

async function rebuildCompiledCompact() {
  const plan = state.compactData?.plan;
  if (plan) {
    try {
      const r = await callTool('memory_app_compact', {
        action: 'compile',
        plan,
        overrides: { modes: state.compactModes },
      });
      if (r && r.ok) {
        state.compactCompiled = String(r.compactPrompt || r.rendered || '');
        if (state.compactData) {
          state.compactData.beforeTokens = Number(r.beforeTokens || state.compactData.beforeTokens || 0);
          state.compactData.afterTokens = Number(r.afterTokens || 0);
          state.compactData.savedPct = Number(r.savedPct || 0);
        }
        render();
        return;
      }
    } catch {}
  }
  const theses = Array.isArray(state.compactData?.theses) ? state.compactData.theses : [];
  if (!theses.length) return;
  const kept = theses.filter((x) => (state.compactModes[x.id] || 'brief') !== 'drop').map((x) => x.text || x.title);
  const dropped = theses.filter((x) => (state.compactModes[x.id] || 'brief') === 'drop').map((x) => x.title || x.text);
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

function fmtTimeShort(ts) {
  if (!ts) return '';
  try { return new Date(Number(ts)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}

function fmtTokShort(n) {
  const v = Number(n || 0);
  return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : String(v);
}

function renderChronicleTab() {
  const wrap = el('div', { class: 'cm-sec' });
  const isRu = state.lang === 'ru';
  const projects = state.chronicle?.projects || state.overview?.projects || [];
  const sessions = state.overview?.recentSessions || [];

  // Active Chat Selector + Project Selector (exact parity so user always knows WHICH chat & project are active!)
  const sessSel = el('select', {
    class: 'cm-select grow',
    title: isRu ? 'Активный чат (привязка радара и изоляции)' : 'Active chat (radar & chat-isolation scope)',
    onchange: (e) => {
      state.sessionUid = e.target.value;
      state.compactSessionUid = e.target.value;
      const hit = sessions.find((s) => s.session_uid === e.target.value);
      if (hit?.project_key) state.projectKey = hit.project_key;
      state.openCardId = '';
      void loadChronicle();
    },
  });
  for (const s of sessions.slice(0, 30)) {
    sessSel.append(el('option', {
      value: s.session_uid,
      text: `[${s.source}] ${(s.title || s.session_uid).slice(0, 52)}`,
      selected: s.session_uid === state.sessionUid,
    }));
  }

  const sel = el('select', {
    class: 'cm-select',
    style: 'max-width:190px;',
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
  wrap.append(el('div', { class: 'cm-row' }, sessSel, sel));

  const ch = state.chronicle;
  if (!ch) {
    wrap.append(el('div', { class: 'cm-empty', text: t('loading') }));
    return wrap;
  }

  const cnt = ch.counts || {};
  const hk = ch.lastHookInjection || state.overview?.lastHookInjection;
  const cfgCh = state.overview?.config?.chronicle || {};
  const cp = state.overview?.customProvider || {};
  const hasEngine = Boolean(state.overview?.hasAiProvider);
  const recOn = hasEngine && cfgCh.recordEnabled !== false;
  const injMode = String(cfgCh.injectMode || 'on_demand');
  const autoInj = recOn && injMode !== 'on_demand';

  // Status + Action buttons (Agent sees / Extract / Mode settings) — 1-in-1 AntiGravity Features layout
  const statTxt = `${t('agentSees')}: ${cnt.plane1 || 0} ${t('p1').toLowerCase()} · ${cnt.plane2 || 0} ${t('p2').toLowerCase()} · ${cnt.plane3 || 0} ${t('p3').toLowerCase()}${hk?.ts ? ` · ${fmtTimeShort(hk.ts)}` : ''}`;
  wrap.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;flex-wrap:wrap;' },
    el('span', { class: 'cm-muted', text: statTxt }),
    el('div', { class: 'cm-row', style: 'gap:4px;' },
      el('button', {
        type: 'button', class: 'cm-btn sm' + (state.chrDrawer === 'preview' ? ' active-emerald' : ''),
        text: `👁 ${t('agentCtx')}`,
        onclick: async () => {
          state.chrDrawer = state.chrDrawer === 'preview' ? '' : 'preview';
          if (state.chrDrawer === 'preview') {
            state.previewData = await callTool('memory_app_state', {
              action: 'context_preview',
              projectKey: state.projectKey || undefined,
              sessionUid: state.sessionUid || undefined,
            });
          }
          render();
        },
      }),
      el('button', {
        type: 'button', class: 'cm-btn sm', text: '↻',
        title: t('extractChat'),
        disabled: state.busy || !hasEngine || !state.sessionUid,
        onclick: async () => {
          state.busy = true; render();
          try {
            const r = await callTool('memory_app_settings', {
              action: 'extract_chronicle',
              sessionUid: state.sessionUid,
              projectKey: state.projectKey || undefined,
            });
            showToast(r.ok ? `+${r.appliedCount || 0} ✓` : (t('errPrefix') + (r.error || 'failed')), !r.ok);
            await loadChronicle();
          } finally { state.busy = false; render(); }
        },
      }),
      el('button', {
        type: 'button', class: 'cm-btn sm' + (state.chrDrawer === 'settings' ? ' active-emerald' : ''), text: '⚙',
        title: t('modeSettings'),
        onclick: () => { state.chrDrawer = state.chrDrawer === 'settings' ? '' : 'settings'; render(); },
      })
    )
  ));

  // Mode settings drawer
  if (state.chrDrawer === 'settings') {
    const saveMode = async (patch, okMsg) => {
      const r = await callTool('memory_app_settings', { action: 'config', ...patch });
      showToast(r.ok ? okMsg : (t('errPrefix') + (r.error || 'failed')), !r.ok);
      await loadOverview(true);
      await loadChronicle();
    };
    const wfmChk = el('input', { type: 'checkbox', checked: Boolean(cp.waitForFreshMemory) });
    wfmChk.onchange = () => void saveMode({ waitForFreshMemory: wfmChk.checked }, t('saved'));
    wrap.append(el('div', { class: 'cm-card' },
      el('div', { class: 'cm-card-title', text: t('modeTitle') }),
      el('div', { class: 'cm-pills' },
        el('button', { type: 'button', class: 'cm-pill' + (autoInj && injMode === 'every_turn' ? ' on' : ''), text: t('modeEvery'), onclick: () => void saveMode({ recordEnabled: true, injectMode: 'every_turn' }, `${t('modeEvery')} ✓`) }),
        el('button', { type: 'button', class: 'cm-pill' + (autoInj && injMode === 'session_start' ? ' on' : ''), text: t('modeStart'), onclick: () => void saveMode({ recordEnabled: true, injectMode: 'session_start' }, `${t('modeStart')} ✓`) }),
        el('button', { type: 'button', class: 'cm-pill' + (!autoInj && recOn ? ' on' : ''), text: t('modeRecOnly'), onclick: () => void saveMode({ recordEnabled: true, injectMode: 'on_demand' }, `${t('modeRecOnly')} ✓`) }),
        el('button', { type: 'button', class: 'cm-pill' + (!recOn ? ' on' : ''), text: t('modePause'), onclick: () => void saveMode({ recordEnabled: false, injectMode: 'on_demand' }, `${t('modePause')} ✓`) })
      ),
      ...(autoInj && injMode === 'every_turn'
        ? [el('label', { class: 'cm-chk', style: 'margin-top:6px;' }, wfmChk, el('span', { text: t('waitFresh') }))]
        : [])
    ));
  }

  // Context preview drawer
  if (state.chrDrawer === 'preview' && state.previewData) {
    const last = state.previewData.lastInjected;
    wrap.append(el('div', { class: 'cm-card' },
      el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
        el('div', { class: 'cm-card-title', text: t('ctxTitle') }),
        el('button', { type: 'button', class: 'cm-btn sm', text: '✕', onclick: () => { state.chrDrawer = ''; render(); } })
      ),
      el('div', { class: 'cm-card-meta', text: last?.ts ? `${t('lastHook')}: ${fmtTimeShort(last.ts)} · ~${last.approxTokens || 0} tok` : `${t('livePreview')}: ~${state.previewData.currentTokens || 0} tok` }),
      el('div', { class: 'cm-pre', style: 'max-height:240px;overflow:auto;', text: last?.rendered || state.previewData.currentRendered || '(empty)' })
    ));
  }

  // Scope toolbar (1-in-1 AntiGravity Features: emerald Whole Project vs indigo This Chat + external IDE chips hidden in chat-only)
  const pol = ch.memoryPolicy;
  if (pol && state.projectKey && state.projectKey !== 'all') {
    const extNames = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude' };
    const hostKey = String(pol.hostSource || 'agy').toLowerCase();
    const availExt = Array.isArray(pol.availableExternalSources) && pol.availableExternalSources.length
      ? pol.availableExternalSources.filter((s) => s !== hostKey)
      : ['agy', 'codex', 'claude'].filter((s) => s !== hostKey);
    const activeExt = new Set(pol.includeExternal && Array.isArray(pol.externalSources) ? pol.externalSources : []);
    const scopeRow = el('div', { class: 'cm-scope-bar', role: 'toolbar' },
      el('button', {
        type: 'button',
        class: 'cm-scope-btn',
        'aria-pressed': String(!pol.isChatIsolated),
        text: t('scopeProject'),
        onclick: async () => {
          await callTool('memory_app_settings', { action: 'policy', projectKey: state.projectKey, sessionUid: state.sessionUid || undefined, scope: 'project', hostSource: hostKey });
          void loadChronicle();
        },
      }),
      el('button', {
        type: 'button',
        class: 'cm-scope-btn is-chat',
        'aria-pressed': String(Boolean(pol.isChatIsolated)),
        text: t('scopeChat'),
        disabled: !state.sessionUid,
        onclick: async () => {
          await callTool('memory_app_settings', { action: 'policy', projectKey: state.projectKey, sessionUid: state.sessionUid, scope: 'chat', hostSource: hostKey });
          void loadChronicle();
        },
      })
    );
    if (!pol.isChatIsolated) {
      scopeRow.append(el('span', { class: 'cm-scope-sep', 'aria-hidden': 'true' }));
      for (const sk of availExt) {
        const on = activeExt.has(sk);
        scopeRow.append(el('button', {
          type: 'button',
          class: 'cm-scope-btn',
          'aria-pressed': String(on),
          text: extNames[sk] || sk,
          onclick: async () => {
            try {
              const nextExt = availExt.filter((x) => (x === sk ? !on : activeExt.has(x)));
              const r = await callTool('memory_app_settings', {
                action: 'policy',
                projectKey: state.projectKey,
                sessionUid: state.sessionUid || undefined,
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
    }
    wrap.append(scopeRow);
  }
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

  // 1-line explanation matching AntiGravity Features
  const hintKey = state.plane === 'plane1' ? 'p1Hint' : (state.plane === 'plane2' ? 'p2Hint' : (state.plane === 'plane3' ? 'p3Hint' : 'archHint'));
  wrap.append(el('div', { class: 'cm-plane-hint', text: t(hintKey) }));

  const rawCards = Array.isArray(ch[state.plane]) ? ch[state.plane] : [];
  if (state.plane === 'archive' && rawCards.length > 6) {
    wrap.append(el('input', {
      class: 'cm-input',
      type: 'search',
      placeholder: `${t('filterArch')} (${rawCards.length})`,
      value: state.archiveQuery,
      oninput: (e) => { state.archiveQuery = e.target.value; render(); },
    }));
  }
  const needle = state.plane === 'archive' ? state.archiveQuery.trim().toLowerCase() : '';
  const filteredCards = needle
    ? rawCards.filter((c) => `${c.title || ''} ${c.layer2Summary || ''} ${c.topicId || ''}`.toLowerCase().includes(needle))
    : rawCards;
  const visibleCap = (state.plane === 'archive' && !needle && !state.archiveShowAll) ? 12 : 40;
  const cards = filteredCards.slice(0, visibleCap);
  if (!cards.length) {
    wrap.append(el('div', { class: 'cm-empty', text: t('noCards') }));
    return wrap;
  }

  for (const c of cards) {
    const isOpen = state.openCardId === c.topicId;
    const l3 = c.layer3 || {};
    const facts = Array.isArray(l3.canonFacts) ? l3.canonFacts : [];
    const defs = Array.isArray(l3.knownDefects) ? l3.knownDefects : [];
    const openDefs = defs.filter((d) => d && d.status !== 'resolved').length;
    const linksCnt = Array.isArray(c.links) ? c.links.length : 0;
    const dotCls = (c.pinned || c.epistemicStatus === 'user_canon')
      ? 'rule'
      : (c.state === 'active_defect_subtask' || openDefs > 0
        ? 'bug'
        : (c.kind === 'decision' ? 'decision' : (c.kind === 'exploration' ? 'idea' : (state.plane === 'archive' ? 'done' : ''))));
    const metaBits = [];
    if (openDefs > 0) metaBits.push(`!${openDefs}`);
    if (facts.length > 0) metaBits.push(`${facts.length} ${t('factsShort')}`);
    if (linksCnt > 0) metaBits.push(`${linksCnt} ${t('linksShort')}`);

    const cardBox = el('div', { class: 'cm-pm-wrap' + (isOpen ? ' open' : '') + (c.pinned ? ' is-pinned' : '') });
    cardBox.append(el('button', {
      type: 'button',
      class: 'cm-pm-row' + (c.pinned ? ' is-pinned' : ''),
      onclick: () => { state.openCardId = isOpen ? '' : c.topicId; render(); },
    },
      el('span', { class: 'cm-pm-dot' + (dotCls ? ' ' + dotCls : '') }),
      el('span', { class: 'cm-pm-body' },
        el('span', { class: 'cm-pm-top' },
          el('span', { class: 'cm-pm-title', text: `${c.pinned ? '📌 ' : ''}${c.title}` }),
          c.inQuarantine ? el('span', { class: 'cm-tag-recent', text: t('recent') }) : null
        ),
        !isOpen && c.layer2Summary ? el('span', { class: 'cm-pm-sub', text: c.layer2Summary.replace(/\s+/g, ' ').trim() }) : null
      ),
      metaBits.length ? el('span', { class: 'cm-pm-meta', style: openDefs > 0 ? 'color:#f87171;' : '', text: metaBits.join(' · ') }) : null,
      el('span', { class: 'cm-pm-chev', text: isOpen ? '⌄' : '›' })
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

  // Inline "+ Add topic"
  if (state.chrDrawer === 'add') {
    const tInp = el('input', { class: 'cm-input', placeholder: isRu ? 'Заголовок темы / правила…' : 'Topic / rule title…' });
    const sInp = el('textarea', { class: 'cm-textarea', rows: 3, placeholder: isRu ? 'Суть (2–3 предложения)…' : 'Concise summary…' });
    wrap.append(el('div', { class: 'cm-card' },
      el('div', { class: 'cm-card-title', text: isRu ? '+ Новая карточка памяти' : '+ New memory card' }),
      tInp, sInp,
      el('div', { class: 'cm-row' },
        el('button', {
          type: 'button', class: 'cm-btn primary sm', text: t('save'),
          onclick: async () => {
            if (!tInp.value.trim()) return showToast(isRu ? 'Укажите заголовок' : 'Enter a title', true);
            const r = await callTool('memory_app_settings', {
              action: 'save_card',
              card: {
                workspace: state.projectKey || 'global-unassigned',
                title: tInp.value.trim(),
                layer2Summary: sInp.value.trim(),
                state: 'foreground_active',
                kind: 'decision',
                ...(pol?.isChatIsolated && state.sessionUid ? { scopeSessionUid: state.sessionUid } : {}),
              },
            });
            showToast(r.ok ? t('saved') : (t('errPrefix') + (r.error || 'failed')), !r.ok);
            state.chrDrawer = '';
            void loadChronicle();
          },
        }),
        el('button', { type: 'button', class: 'cm-btn sm', text: isRu ? 'Отмена' : 'Cancel', onclick: () => { state.chrDrawer = ''; render(); } })
      )
    ));
  } else {
    wrap.append(el('button', { type: 'button', class: 'cm-btn sm', text: isRu ? '+ Добавить тему' : '+ Add topic', onclick: () => { state.chrDrawer = 'add'; render(); } }));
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
    const isRu = state.lang === 'ru';
    const bef = Number(cd.beforeTokens || cd.window?.estimatedWindowTokens || 0);
    const aft = Number(cd.afterTokens || 0);
    const pct = Number(cd.savedPct || 0);
    wrap.append(el('div', { class: 'cm-card' },
      el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
        el('strong', { text: bef > 0 ? `${fmtTokShort(bef)} → ${fmtTokShort(aft)} tok (-${pct}%)` : (cd.summaryLine || 'Smart /compact') }),
        el('span', { class: 'cm-badge', text: cd.modelUsed || 'AI' })
      )
    ));
    for (const th of (cd.theses || [])) {
      const m = state.compactModes[th.id] || th.recommendedMode || 'brief';
      wrap.append(el('div', { class: 'cm-card' },
        el('div', { class: 'cm-row', style: 'justify-content:space-between;flex-wrap:wrap;' },
          el('div', { class: 'cm-card-title', text: th.title || '' }),
          el('div', { class: 'cm-pills' },
            ...[
              ['keep', isRu ? 'Оставить' : 'Keep'],
              ['brief', isRu ? 'Кратко' : 'Brief'],
              ['drop', isRu ? 'Убрать' : 'Drop'],
            ].map(([mv, ml]) => el('button', {
              type: 'button',
              class: 'cm-pill' + (m === mv ? ' on' : ''),
              text: ml,
              onclick: () => {
                state.compactModes[th.id] = mv;
                if (mv === 'drop') state.compactKeep.delete(th.id);
                else state.compactKeep.add(th.id);
                void rebuildCompiledCompact();
              },
            }))
          )
        ),
        th.text && th.text !== th.title ? el('div', { class: 'cm-card-body', text: th.text }) : null
      ));
    }
    const ta = el('textarea', {
      class: 'cm-textarea',
      rows: 7,
      value: state.compactCompiled,
      oninput: (e) => { state.compactCompiled = e.target.value; },
    });
    const isAgySess = String(state.compactSessionUid || state.compactData?.plan?.sessionUid || '').startsWith('agy:');
    const copyPayload = isAgySess
      ? String(state.compactCompiled || '').replace(/^\/compact[ \t]*/i, '[/compact](slashCommand;compact) ')
      : state.compactCompiled;
    const foot = el('div', { class: 'cm-row' },
      el('button', { type: 'button', class: 'cm-btn primary', text: t('copy'), onclick: () => void copyTextSafe(copyPayload) }),
      state.canMessage && !isAgySess ? el('button', {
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

  // 2. Gemini Quotas & Keys pool card
  const isRu = state.lang === 'ru';
  const ps = ov.provider || {};
  const kCard = el('div', { class: 'cm-card' });
  kCard.append(el('div', { class: 'cm-subhdr', text: isRu ? 'Google Gemini API · квоты и ключи (0600)' : t('keysTitle') }));
  const makeBar = (lbl, used, lim) => {
    const pct = lim > 0 ? Math.min(100, Math.round((used / lim) * 100)) : 0;
    return el('div', { style: 'margin:3px 0;' },
      el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
        el('span', { class: 'cm-muted', text: lbl }),
        el('span', { class: 'cm-card-meta', text: `${used} / ${lim} (${pct}%)` })
      ),
      el('div', { style: 'height:5px;border-radius:99px;background:var(--cm-bg3);overflow:hidden;margin-top:2px;' },
        el('div', { style: `height:100%;width:${pct}%;background:var(--cm-accent);` })
      )
    );
  };
  kCard.append(
    makeBar(isRu ? 'Запросов сегодня (RPD)' : 'Requests today (RPD)', Number(ps.rpdUsedToday || 0), Number(ps.softRpdLimit || 1500)),
    makeBar(isRu ? 'Запросов за минуту (RPM)' : 'Requests/min (RPM)', Number(ps.rpmUsed || 0), Number(ps.rpmLimit || 15))
  );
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

  // 2b. Named API Connections (+ OpenAI / Local, + Anthropic)
  const conns = Array.isArray(cp.connections) ? cp.connections : [];
  const cCard = el('div', { class: 'cm-card' });
  cCard.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;flex-wrap:wrap;' },
    el('div', { class: 'cm-subhdr', text: isRu ? 'Облачные и локальные API' : 'Cloud & Local APIs' }),
    el('div', { class: 'cm-row', style: 'gap:4px;' },
      el('button', { type: 'button', class: 'cm-btn sm', text: '+ OpenAI / Local', onclick: () => { state.connFormProto = state.connFormProto === 'openai-compat' ? '' : 'openai-compat'; render(); } }),
      el('button', { type: 'button', class: 'cm-btn sm', text: '+ Anthropic', onclick: () => { state.connFormProto = state.connFormProto === 'anthropic' ? '' : 'anthropic'; render(); } })
    )
  ));
  for (const c of conns) {
    const isAct = cp.activeConnectionId === c.id;
    cCard.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--cm-border);' },
      el('div', {},
        el('div', { class: 'cm-card-title', text: `${c.label} (${c.protocol})` }),
        el('div', { class: 'cm-card-meta', text: `${c.liveModel || 'default'} · ${c.apiKeyMasked || 'no key'}` })
      ),
      el('div', { class: 'cm-row', style: 'gap:4px;' },
        isAct
          ? el('span', { class: 'cm-badge', text: isRu ? 'Активен' : 'Active' })
          : el('button', { type: 'button', class: 'cm-btn sm', text: isRu ? 'Выбрать' : 'Use', onclick: async () => { await callTool('memory_app_settings', { action: 'config', activeConnectionId: c.id }); await loadOverview(true); } }),
        el('button', { type: 'button', class: 'cm-btn sm', text: isRu ? 'Тест' : 'Test', onclick: async () => { const r = await callTool('memory_app_settings', { action: 'test_provider', provider: c.protocol, connectionId: c.id, model: c.liveModel || undefined }); showToast(r.ok ? `✓ OK (${r.elapsedMs || 0} ms)` : `✕ ${r.error}`, !r.ok); } }),
        el('button', { type: 'button', class: 'cm-btn sm danger', text: '✕', onclick: async () => { await callTool('memory_app_settings', { action: 'delete_connection', connectionId: c.id }); await loadOverview(true); } })
      )
    ));
  }
  if (state.connFormProto) {
    const fLbl = el('input', { class: 'cm-input', placeholder: isRu ? 'Название (OpenRouter / Ollama / NIM)' : 'Label (OpenRouter / Ollama / NIM)' });
    const fUrl = el('input', { class: 'cm-input', type: 'url', value: state.connFormProto === 'anthropic' ? 'https://api.anthropic.com' : '', placeholder: 'https://openrouter.ai/api/v1' });
    const fKey = el('input', { class: 'cm-input', type: 'password', placeholder: 'API Key (sk-...)' });
    const fMod = el('input', { class: 'cm-input', placeholder: isRu ? 'Модель (необязательно)' : 'Model (optional)' });
    cCard.append(el('div', { style: 'display:grid;gap:5px;margin-top:6px;' },
      fLbl, fUrl, fKey, fMod,
      el('button', {
        type: 'button', class: 'cm-btn primary sm', text: isRu ? 'Сохранить подключение' : 'Save connection',
        onclick: async () => {
          const r = await callTool('memory_app_settings', {
            action: 'save_connection',
            connectionProtocol: state.connFormProto,
            connectionLabel: fLbl.value.trim(),
            connectionBaseUrl: fUrl.value.trim(),
            connectionApiKey: fKey.value.trim(),
            connectionModel: fMod.value.trim(),
          });
          showToast(r.ok ? t('saved') : (t('errPrefix') + (r.error || 'failed')), !r.ok);
          if (r.ok) { state.connFormProto = ''; await loadOverview(true); }
        },
      })
    ));
  }
  wrap.append(cCard);

  // 2c. Hot Subscription CLI Pool & Per-Task Tandem (v1.4.0+)
  const routing = cp.routing || {};
  const cliTools = ov.cliTools || {};
  const cliDefs = { agy: 'gemini-4-hydrogen-low', codex: '', gemini: '', claude: 'haiku' };
  const cliEnSet = new Set(Array.isArray(routing.cliEnabled) ? routing.cliEnabled : []);
  const cliChk = {};
  const cliMod = {};
  const cliCard = el('div', { class: 'cm-card' });
  cliCard.append(
    el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
      el('div', { class: 'cm-subhdr', text: isRu ? '⚡ Подписки CLI (Горячий пул) и тандем задач' : '⚡ Subscription CLIs (Warm Pool) & Task Tandem' }),
      el('span', { class: 'cm-badge', text: ov.hotPool?.brokerPort ? (isRu ? 'горячий пул' : 'warm pool') : 'CLI' })
    ),
    el('div', { class: 'cm-muted', text: isRu ? 'Используйте свою подписку agy / Codex / Gemini / Claude без API-ключей — или в тандеме с Gemini Decision API.' : 'Use your agy / Codex / Gemini / Claude subscription with zero API keys — or in tandem with Gemini Decision API.' })
  );
  for (const rk of ['agy', 'codex', 'gemini', 'claude']) {
    const info = cliTools[rk] || {};
    const inst = Boolean(info.installed);
    const liveList = Array.isArray(info.models) && info.models.length ? info.models : [{ id: '', label: 'Default' }];
    const recDef = info.defaultModel !== undefined ? info.defaultModel : cliDefs[rk];
    const savedV = routing.cliModels?.[rk];
    const curVal = (savedV !== undefined && (cliEnSet.has(rk) || liveList.some((m) => m.id === savedV))) ? savedV : recDef;
    const chk = el('input', { type: 'checkbox', checked: cliEnSet.has(rk) }); cliChk[rk] = chk;
    const mi = el('select', { class: 'cm-select', style: 'width:175px;max-width:46vw;padding:3px 6px;', title: info.modelsSource ? `Source: ${info.modelsSource}` : '' });
    if (curVal && !liveList.some((m) => m.id === curVal)) {
      mi.append(el('option', { value: curVal, text: `${curVal} (saved)`, selected: true }));
    }
    for (const m of liveList) {
      mi.append(el('option', { value: m.id, text: m.label || m.id || 'Default', selected: m.id === curVal }));
    }
    cliMod[rk] = mi;
    cliCard.append(el('div', { class: 'cm-row', style: 'justify-content:space-between;flex-wrap:wrap;padding:4px 0;border-bottom:1px solid var(--cm-border);' },
      el('label', { class: 'cm-chk' }, chk, el('strong', { text: `${rk} CLI` }), el('span', { class: 'cm-card-meta', text: inst ? (isRu ? '· найден' : '· found') : (isRu ? '· не найден' : '· missing') })),
      el('div', { class: 'cm-row', style: 'gap:4px;' },
        mi,
        el('button', {
          type: 'button', class: 'cm-btn sm', text: isRu ? 'Тест' : 'Test', disabled: !inst,
          onclick: async (ev) => {
            ev.currentTarget.disabled = true;
            try {
              const r = await callTool('memory_app_settings', { action: 'test_provider', provider: `cli:${rk}`, model: mi.value.trim() });
              showToast(r.ok ? `✓ ${rk}: ${((r.elapsedMs || 0) / 1000).toFixed(1)}s${r.warm ? ' (warm)' : ''}` : `✕ ${r.error}`, !r.ok);
            } finally { ev.currentTarget.disabled = false; }
          },
        })
      )
    ));
  }
  const mkRoleSel = (lbl, cur, opts) => {
    const s = el('select', { class: 'cm-select' });
    for (const [ovVal, ol] of opts) s.append(el('option', { value: ovVal, text: ol, selected: ovVal === (cur || '') }));
    return { wrap: el('label', { class: 'cm-lbl grow' }, lbl, s), sel: s };
  };
  const roleOpts = [['', isRu ? 'Авто' : 'Auto'], ['byok-gemini', 'Gemini API'], ['cli:agy', 'agy CLI'], ['cli:codex', 'codex CLI'], ['cli:gemini', 'gemini CLI'], ['cli:claude', 'claude CLI']];
  const bt = routing.byTask || {};
  const sRad = mkRoleSel(isRu ? '🎯 Радар' : '🎯 Radar', bt.radar, roleOpts);
  const sChr = mkRoleSel(isRu ? '🧠 Летописец' : '🧠 Chronicle', bt.chronicle, roleOpts);
  const sCmp = mkRoleSel(isRu ? '✂️ Сжатие' : '✂️ Compact', bt.compact, roleOpts);
  const kwChk = el('input', { type: 'checkbox', checked: routing.keepWarm !== false });
  cliCard.append(
    el('div', { class: 'cm-row', style: 'flex-wrap:wrap;margin-top:4px;' }, sRad.wrap, sChr.wrap, sCmp.wrap),
    el('div', { class: 'cm-row', style: 'justify-content:space-between;flex-wrap:wrap;margin-top:6px;' },
      el('label', { class: 'cm-chk' }, kwChk, el('span', { text: isRu ? 'Горячий демон (автосон 15м)' : 'Warm daemon (15m idle sleep)' })),
      el('button', {
        type: 'button', class: 'cm-btn primary sm', text: isRu ? 'Сохранить CLI и тандем' : 'Save CLI & tandem',
        onclick: async () => {
          const en = Object.entries(cliChk).filter(([, c]) => c.checked).map(([k]) => k);
          const mods = {}; for (const [k, i] of Object.entries(cliMod)) mods[k] = i.value.trim();
          const pri = [...en.map((e) => `cli:${e}`), ...(keys.length ? ['byok-gemini'] : [])];
          const r = await callTool('memory_app_settings', {
            action: 'config',
            routing: {
              enabled: Boolean(en.length || sRad.sel.value || sChr.sel.value || sCmp.sel.value),
              cliEnabled: en,
              cliModels: mods,
              keepWarm: kwChk.checked,
              priority: pri,
              byTask: { radar: sRad.sel.value, chronicle: sChr.sel.value, compact: sCmp.sel.value },
            },
          });
          showToast(r.ok ? t('saved') : (t('errPrefix') + (r.error || 'failed')), !r.ok);
          await loadOverview(true);
        },
      })
    )
  );
  wrap.append(cliCard);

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

  // 4. AI Engine comparison & honest quota trade-offs card (all 12 languages)
  wrap.append(el('div', { class: 'cm-card' },
    el('div', { class: 'cm-card-title', text: `⚡ ${t('enginesTitle')}` }),
    el('div', { class: 'cm-eng-grid' },
      el('div', { class: 'cm-eng-item' },
        el('div', { class: 'cm-eng-title', text: `🟢 ${t('engOfflineTitle')}` }),
        el('div', { class: 'cm-card-meta', text: t('engOfflineDesc') })
      ),
      el('div', { class: 'cm-eng-item' },
        el('div', { class: 'cm-eng-title', text: `✨ ${t('engFreeTitle')}` }),
        el('div', { class: 'cm-card-meta', text: t('engFreeDesc') })
      ),
      el('div', { class: 'cm-eng-item warn' },
        el('div', { class: 'cm-eng-title', text: `⚡ ${t('engCliTitle')}` }),
        el('div', { class: 'cm-card-meta', text: t('engCliDesc') }),
        el('div', { class: 'cm-eng-warn', text: `⚠ ${t('engCliWarn')}` })
      ),
      el('div', { class: 'cm-eng-item best' },
        el('div', { class: 'cm-eng-title', text: `🚀 ${t('engComboTitle')}` }),
        el('div', { class: 'cm-card-meta', text: t('engComboDesc') })
      )
    )
  ));

  // 5. Support & Donate card (Tribute Web + Telegram Stars + ETH/ERC-20 + GitHub Star)
  wrap.append(el('div', { class: 'cm-card cm-support-card' },
    el('div', { class: 'cm-card-title', text: `💜 ${t('supportTitle')}` }),
    el('div', { class: 'cm-pills', style: 'margin-top:4px;' },
      el('button', { type: 'button', class: 'cm-btn sm star', text: `⭐ ${t('starBtn')}`, onclick: () => openExternalSafe(CROSSMEM_LINKS.githubRepo) }),
      el('button', { type: 'button', class: 'cm-btn sm donate', text: `💳 ${t('tributeWeb')}`, onclick: () => openExternalSafe(CROSSMEM_LINKS.tributeWeb) }),
      el('button', { type: 'button', class: 'cm-btn sm', text: `✈️ ${t('tributeTg')}`, onclick: () => openExternalSafe(CROSSMEM_LINKS.tributeTg) })
    ),
    el('div', { class: 'cm-row', style: 'justify-content:space-between;margin-top:6px;gap:6px;flex-wrap:wrap;' },
      el('span', { class: 'cm-card-meta', style: 'font-family:ui-monospace,Consolas,monospace;', text: `💎 ${t('cryptoLbl')}: ${CROSSMEM_LINKS.cryptoEth}` }),
      el('button', {
        type: 'button', class: 'cm-btn sm', text: t('copyAddr'),
        onclick: async () => { await copyTextSafe(CROSSMEM_LINKS.cryptoEth); showToast(t('addrCopied')); },
      })
    )
  ));

  // 6. Optional AntiGravity Features companion card (ONLY when AntiGravity is detected without Features!)
  if (apps.antigravity?.detected && !apps.antigravity?.featuresInstalled) {
    wrap.append(el('div', { class: 'cm-card' },
      el('div', { class: 'cm-card-title', text: isRu ? '💡 Обнаружен Google AntiGravity — хотите панель прямо в шапке?' : '💡 Google AntiGravity detected — want topbar buttons & 12 languages?' }),
      el('div', { class: 'cm-card-body', text: isRu ? 'CrossMem не изменяет файлы IDE. Для кнопок в шапке AntiGravity, перевода на 12 языков и шкал квот 5h/1w можно отдельно поставить компаньон AntiGravity Features v2 (общая база ~/.crossmem/memory.db).' : 'CrossMem never patches IDE binaries. For topbar buttons, 12-language UI & 5h/1w quota gauges in AntiGravity, optionally install AntiGravity Features v2 (shares ~/.crossmem/memory.db).' }),
      el('button', {
        type: 'button', class: 'cm-btn sm', style: 'margin-top:6px;',
        text: isRu ? '📋 Скопировать фразу установки' : '📋 Copy install prompt',
        onclick: () => void copyTextSafe(isRu
          ? 'Установи AntiGravity Features v2 с https://github.com/WiseYaroslav28/antigravity-features-v2'
          : 'Install AntiGravity Features v2 from https://github.com/WiseYaroslav28/antigravity-features-v2'),
      })
    ));
  }
  return wrap;
}

function renderWhatsNewCard() {
  if (!state.showWhatsNew) return null;
  const dismiss = () => {
    state.showWhatsNew = false;
    void saveUiPrefsPatch({ lastSeenWhatsNewVersion: CROSSMEM_SPOTLIGHT_ID });
    render();
  };
  return el('div', { class: 'cm-card cm-wn-card' },
    el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
      el('div', { class: 'cm-card-title', text: `✨ ${t('whatsNewTitle')}` }),
      el('button', { type: 'button', class: 'cm-btn sm', text: '✕', onclick: dismiss })
    ),
    el('div', { class: 'cm-card-meta', text: t('whatsNewSub') }),
    el('div', { class: 'cm-wn-box' },
      el('div', { class: 'cm-subhdr', style: 'margin-top:0;', text: t('wnDefaultTitle') }),
      el('div', { class: 'cm-card-body', text: `✅ ${t('wnDefaultOn')}` }),
      el('div', { class: 'cm-card-body', text: `🔧 ${t('wnDefaultOff')}` })
    ),
    el('ul', { class: 'cm-list', style: 'margin-top:4px;' },
      el('li', { text: t('wnNew1') }),
      el('li', { text: t('wnNew2') }),
      el('li', { text: t('wnNew3') }),
      el('li', { text: t('wnNew4') })
    ),
    el('div', { class: 'cm-row', style: 'margin-top:6px;flex-wrap:wrap;' },
      el('button', {
        type: 'button', class: 'cm-btn primary sm', text: t('wnCtaSettings'),
        onclick: () => { state.tab = 'settings'; dismiss(); },
      }),
      el('button', { type: 'button', class: 'cm-btn sm', text: t('wnCtaGotIt'), onclick: dismiss })
    )
  );
}

function renderStarPromptBanner() {
  if (state.starDismissedLocal || state.showWhatsNew) return null;
  const ui = state.overview?.uiPrefs || state.overview?.config?.ui || {};
  if (ui.starPromptDone) return null;
  const firstSeen = Number(ui.firstSeenAt || 0);
  if (!firstSeen || (Date.now() - firstSeen) < CROSSMEM_STAR_MIN_AGE_MS) return null;
  const dismiss = (thanks) => {
    state.starDismissedLocal = true;
    void saveUiPrefsPatch({ starPromptDone: true });
    if (thanks) showToast(t('starThanks'));
    render();
  };
  return el('div', { class: 'cm-card cm-star-banner' },
    el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
      el('div', { class: 'cm-card-title', text: `⭐ ${t('starToastTitle')}` }),
      el('button', { type: 'button', class: 'cm-btn sm', text: '✕', onclick: () => dismiss(false) })
    ),
    el('div', { class: 'cm-card-body', text: t('starToastBody') }),
    el('div', { class: 'cm-row', style: 'margin-top:4px;flex-wrap:wrap;' },
      el('button', {
        type: 'button', class: 'cm-btn sm star', text: `⭐ ${t('starCta')}`,
        onclick: () => { openExternalSafe(CROSSMEM_LINKS.githubRepo); dismiss(true); },
      }),
      el('button', {
        type: 'button', class: 'cm-btn sm donate', text: `💜 ${t('donateBtn')}`,
        onclick: () => { openExternalSafe(CROSSMEM_LINKS.tributeWeb); dismiss(true); },
      }),
      el('button', { type: 'button', class: 'cm-btn sm', text: `✓ ${t('starAlready')}`, onclick: () => dismiss(true) })
    )
  );
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;
  const ov = state.overview;
  const tot = ov?.database?.totals || {};
  const sizeMb = ov?.database?.fileSizeBytes ? (ov.database.fileSizeBytes / 1048576).toFixed(1) + ' MB' : '';

  const langSel = el('select', {
    class: 'cm-lang-select',
    'aria-label': 'Language',
    onchange: (e) => {
      state.langManual = true;
      state.lang = resolveUiLang(e.target.value, 'en');
      void saveUiPrefsPatch({ uiLang: state.lang });
      render();
    },
  });
  for (const l of UI_LANGS) {
    langSel.append(el('option', { value: l.code, text: `${l.short} · ${l.native}`, selected: l.code === state.lang }));
  }

  const head = el('header', { class: 'cm-head' },
    el('div', {},
      el('div', { class: 'cm-brand' },
        el('span', { class: 'cm-dot' }),
        el('strong', { text: 'CrossMem' }),
        el('span', { class: 'cm-badge', text: `v${ov?.version || '1.6.0'}` }),
        tot.sessions !== undefined ? el('span', { class: 'cm-muted', text: `${tot.sessions} ${t('sessions')} · ${tot.topics || 0} ${t('topics')}${sizeMb ? ' · ' + sizeMb : ''}` }) : null
      ),
      el('div', { class: 'cm-muted', style: 'font-size:11px;', text: t('subtitle') })
    ),
    el('div', { class: 'cm-row', style: 'gap:5px;' },
      el('button', {
        type: 'button',
        class: 'cm-btn sm' + (state.showWhatsNew ? ' active-emerald' : ''),
        text: '✨',
        title: t('whatsNewBtn'),
        onclick: () => { state.showWhatsNew = !state.showWhatsNew; render(); },
      }),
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
      langSel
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
    el('main', { class: 'cm-main' }, renderWhatsNewCard(), renderStarPromptBanner(), body),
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
  if (typeof args.sessionUid === 'string' && args.sessionUid.trim()) {
    state.sessionUid = args.sessionUid.trim();
    state.compactSessionUid = args.sessionUid.trim();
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
    applyUiPrefsFromOverview(payload);
    if (payload.initialTab && ['search', 'chronicle', 'compact', 'media', 'settings'].includes(payload.initialTab)) {
      state.tab = payload.initialTab;
    }
    if (payload.initialSessionUid) {
      state.sessionUid = payload.initialSessionUid;
      state.compactSessionUid = payload.initialSessionUid;
    } else if (!state.sessionUid && payload.activeSession?.sessionUid) {
      state.sessionUid = payload.activeSession.sessionUid;
    }
    if (payload.initialWorkspace) state.projectKey = payload.initialWorkspace;
    if (!state.projectKey) {
      if (payload.activeSession?.projectKey) {
        state.projectKey = payload.activeSession.projectKey;
      } else if (Array.isArray(payload.projects) && payload.projects.length) {
        const withCards = payload.projects.find((p) => Number(p.cardCount || 0) > 0);
        state.projectKey = (withCards || payload.projects[0]).projectKey || 'global-unassigned';
      }
    }
    if (!state.compactSessionUid) {
      state.compactSessionUid = state.sessionUid || payload.recentSessions?.[0]?.session_uid || '';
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
