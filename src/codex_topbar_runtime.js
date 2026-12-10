/*
 * CrossMem Native Codex Topbar + Floating Popover Runtime
 * Shared by BOTH:
 *  - Variant A: CrossMem Zero-Patch CDP Launcher (`src/codex_launcher.js`)
 *  - Variant B: CrossMem Codex++ Extension (`integrations/codexpp/main.js`)
 *
 * Renders the exact 1-in-1 AntiGravity Features controls (`[🔍] [📝 N] [▓▓▓ N%] i [EN|RU ▾]`)
 * directly in Codex Desktop's right header bar with a Shadow-DOM floating popover over the chat
 * (preserving 100% of chat width, zero CSS leakage, zero CSP issues).
 */
(function initCrossmemCodexTopbar(globalScope) {
  'use strict';

  const BAR_STYLES = `
    :host {
      display: inline-flex !important;
      align-items: center !important;
      -webkit-app-region: no-drag !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --cm-emerald: #34d399;
      --cm-emerald-bg: rgba(16, 185, 129, 0.16);
      --cm-emerald-bd: rgba(52, 211, 153, 0.50);
      --cm-amber: #fbbf24;
      --cm-danger: #f87171;
      --cm-fg: #e4e4e7;
      --cm-muted: #a1a1aa;
      --cm-pill-bg: rgba(255, 255, 255, 0.055);
      --cm-pill-bd: rgba(255, 255, 255, 0.13);
      --cm-pill-hover: rgba(255, 255, 255, 0.11);
      --cm-ctx-bg: rgba(16, 17, 22, 0.85);
      --cm-seg-active-bg: rgba(255, 255, 255, 0.16);
      --cm-seg-active-fg: #ffffff;
      --cm-info-fg: #cbd5e1;
    }
    :host([data-theme="light"]) {
      --cm-fg: #0f172a;
      --cm-muted: #475569;
      --cm-pill-bg: rgba(15, 23, 42, 0.045);
      --cm-pill-bd: rgba(15, 23, 42, 0.16);
      --cm-pill-hover: rgba(15, 23, 42, 0.09);
      --cm-ctx-bg: #f1f5f9;
      --cm-seg-active-bg: #ffffff;
      --cm-seg-active-fg: #0f172a;
      --cm-info-fg: #475569;
    }
    * { box-sizing: border-box; }
    .cm-strip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: nowrap;
      -webkit-app-region: no-drag;
      margin-right: 2px;
    }
    .cm-sep {
      width: 1px;
      height: 15px;
      background: rgba(148, 163, 184, 0.24);
      margin: 0 4px 0 3px;
      flex-shrink: 0;
    }
    .cm-circle {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center;
      width: 26px; height: 26px; padding: 0; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd);
      background: var(--cm-pill-bg);
      color: var(--cm-fg); cursor: pointer; flex-shrink: 0;
      transition: background .14s, border-color .14s, color .14s;
    }
    .cm-circle:hover { background: var(--cm-pill-hover); border-color: rgba(255,255,255,0.26); }
    .cm-circle[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-chr {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      height: 26px; padding: 0 9px 0 7px; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd);
      background: var(--cm-pill-bg);
      color: var(--cm-fg); cursor: pointer; flex-shrink: 0;
      font: 700 11px/1 inherit; font-variant-numeric: tabular-nums;
      transition: background .14s, border-color .14s, color .14s;
    }
    .cm-chr:hover { background: var(--cm-pill-hover); border-color: rgba(255,255,255,0.26); }
    .cm-chr[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #ffffff;
    }
    :host([data-theme="light"]) .cm-chr[aria-pressed="true"] { color: #065f46; }
    .cm-dossier .cm-nib { stroke: var(--cm-emerald); transition: stroke .15s; }
    .cm-chr.mode-rec .cm-dossier .cm-nib { stroke: #e2e8f0; }
    .cm-chr.mode-pause .cm-dossier .cm-nib { stroke: var(--cm-muted); }

    .cm-ctx {
      appearance: none;
      display: inline-flex; align-items: center; gap: 6px;
      height: 26px; padding: 0 9px; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd);
      background: var(--cm-ctx-bg);
      color: var(--cm-muted); cursor: pointer; flex-shrink: 0;
      font: 600 11px/1 inherit; font-variant-numeric: tabular-nums;
      transition: background .15s, border-color .15s, box-shadow .15s, color .15s;
    }
    .cm-ctx:hover { border-color: rgba(255,255,255,0.28); color: var(--cm-fg); }
    .cm-ctx[aria-pressed="true"] { border-color: var(--cm-emerald-bd); background: var(--cm-emerald-bg); }
    .cm-ctx-track {
      display: block; width: 32px; height: 5px; border-radius: 9999px;
      background: rgba(148, 163, 184, 0.24); overflow: hidden; flex-shrink: 0;
    }
    .cm-ctx-fill {
      display: block; height: 100%; border-radius: 9999px;
      background: var(--cm-emerald); transition: width .25s ease, background-color .2s ease;
    }
    .cm-ctx.lvl-warn { border-color: rgba(251, 191, 36, 0.48); color: var(--cm-amber); }
    .cm-ctx.lvl-warn .cm-ctx-fill { background: var(--cm-amber); }
    .cm-ctx.lvl-crit {
      border-color: rgba(248, 113, 113, 0.58); color: var(--cm-danger);
      box-shadow: 0 0 0 2.5px rgba(248, 113, 113, 0.16);
      animation: cm-pulse 2.2s ease-in-out infinite;
    }
    .cm-ctx.lvl-crit .cm-ctx-fill { background: var(--cm-danger); }
    @keyframes cm-pulse {
      0%, 100% { box-shadow: 0 0 0 2px rgba(248, 113, 113, 0.14); }
      50% { box-shadow: 0 0 0 4px rgba(248, 113, 113, 0.28); }
    }

    .cm-info {
      appearance: none;
      display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 2.5px;
      width: 24px; height: 26px; padding: 0; border-radius: 9999px;
      border: 1px solid transparent; background: transparent;
      cursor: pointer; flex-shrink: 0; transition: background .14s, border-color .14s;
    }
    .cm-info:hover { background: var(--cm-pill-hover); }
    .cm-info[aria-pressed="true"] { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); }
    .cm-idot { width: 2.5px; height: 2.5px; border-radius: 9999px; background: var(--cm-info-fg); }
    .cm-istem { width: 2px; height: 7px; border-radius: 9999px; background: var(--cm-info-fg); }
    .cm-info[aria-pressed="true"] .cm-idot,
    .cm-info[aria-pressed="true"] .cm-istem { background: var(--cm-emerald); }
    .cm-info.has-upd .cm-idot {
      width: 5px; height: 5px; background: var(--cm-amber);
      box-shadow: 0 0 7px rgba(251, 191, 36, 0.85);
    }

    .cm-lang {
      display: inline-flex; align-items: center; gap: 1px;
      height: 26px; padding: 2px; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd); background: var(--cm-pill-bg);
    }
    .cm-lseg {
      appearance: none; border: 0; background: transparent;
      height: 20px; padding: 0 6px; border-radius: 9999px;
      color: var(--cm-muted); font: 600 10px/1 inherit; cursor: pointer;
      transition: background .14s, color .14s;
    }
    .cm-lseg:hover { color: var(--cm-fg); }
    .cm-lseg.active { background: var(--cm-seg-active-bg); color: var(--cm-seg-active-fg); }
    .cm-lcaret {
      appearance: none; border: 0; background: transparent;
      width: 18px; height: 20px; padding: 0; border-radius: 9999px;
      color: var(--cm-muted); font: 600 9px/1 inherit; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .cm-lcaret:hover { color: var(--cm-fg); background: var(--cm-pill-hover); }
  `;

  const POPOVER_SHELL_STYLES = `
    :host {
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483600 !important;
      pointer-events: none !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .cm-pop-card {
      position: fixed;
      pointer-events: auto;
      width: min(560px, calc(100vw - 24px));
      max-height: min(690px, calc(100vh - 62px));
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: 14px;
      border: 1px solid rgba(160, 174, 192, 0.24);
      background: #14161c;
      color: #eef2f6;
      box-shadow: 0 20px 56px rgba(0, 0, 0, 0.58), 0 0 0 1px rgba(255,255,255,0.04);
      display: none;
    }
    :host([data-theme="light"]) .cm-pop-card {
      background: #f8fafc;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.16);
      box-shadow: 0 18px 48px rgba(15, 23, 42, 0.22);
    }
    .cm-pop-card.open { display: block; animation: cm-pop-in .14s cubic-bezier(.16,1,.3,1); }
    @keyframes cm-pop-in {
      from { opacity: 0; transform: translateY(-5px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .cm-pop-inner .cm-body {
      padding: 8px 10px 14px !important;
      max-width: none !important;
    }
    .cm-pop-inner .cm-panel {
      border: 0 !important;
      box-shadow: none !important;
      background: transparent !important;
      padding: 6px 4px !important;
    }
    .cm-lang-pop {
      position: fixed;
      pointer-events: auto;
      width: 224px;
      max-height: 360px;
      overflow-y: auto;
      padding: 5px;
      border-radius: 11px;
      background: #1a1d25;
      border: 1px solid rgba(160, 174, 192, 0.28);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      display: none;
      flex-direction: column;
      gap: 2px;
      z-index: 2147483605;
    }
    :host([data-theme="light"]) .cm-lang-pop {
      background: #ffffff;
      border-color: rgba(15, 23, 42, 0.16);
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.18);
    }
    .cm-lang-pop.open { display: flex; }
    .cm-lopt {
      appearance: none; width: 100%; border: 0; background: transparent;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 8px; border-radius: 7px; color: #eef2f6;
      font: 500 11.8px/1.2 inherit; cursor: pointer; text-align: left;
    }
    :host([data-theme="light"]) .cm-lopt { color: #0f172a; }
    .cm-lopt:hover { background: rgba(255,255,255,0.07); }
    :host([data-theme="light"]) .cm-lopt:hover { background: rgba(15,23,42,0.06); }
    .cm-lopt.active { background: rgba(16, 185, 129, 0.16); color: #34d399; font-weight: 700; }
    .cm-lcode {
      display: inline-block; min-width: 30px; text-align: center;
      padding: 1px 4px; border-radius: 4px; font-size: 9.8px; font-weight: 700;
      background: rgba(148, 163, 184, 0.16); color: #94a3b8;
    }
    .cm-lopt.active .cm-lcode { background: rgba(52, 211, 153, 0.24); color: #34d399; }
  `;

  function createSvg(kind) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('width', kind === 'dossier' ? '14' : '13');
    svg.setAttribute('height', kind === 'dossier' ? '14' : '13');
    svg.style.flexShrink = '0';
    if (kind === 'search') {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '11'); c.setAttribute('cy', '11'); c.setAttribute('r', '7');
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', '21'); l.setAttribute('y1', '21'); l.setAttribute('x2', '16.65'); l.setAttribute('y2', '16.65');
      svg.append(c, l);
    } else if (kind === 'dossier') {
      svg.setAttribute('class', 'cm-dossier');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M8 10h4');
      const p3 = document.createElementNS(ns, 'path');
      p3.setAttribute('d', 'M8 14h3');
      const nib = document.createElementNS(ns, 'path');
      nib.setAttribute('class', 'cm-nib');
      nib.setAttribute('d', 'M18.5 2.5a2.1 2.1 0 0 1 3 3L14 13l-4 1 1-4 7.5-7.5z');
      svg.append(p1, p2, p3, nib);
    }
    return svg;
  }

  function detectCodexTheme() {
    try {
      const html = document.documentElement;
      if (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark') return 'dark';
      if (html.classList.contains('light') || html.getAttribute('data-theme') === 'light') return 'light';
      const bg = getComputedStyle(document.body || html).backgroundColor || '';
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
        return lum < 140 ? 'dark' : 'light';
      }
    } catch {}
    return 'dark';
  }

  function parseLiveCodexPathname(pathname) {
    const p = String(pathname || '').trim();
    const mUuid = p.match(/\/(?:local|thread|threads|codex|c)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i);
    if (mUuid) return { route: p, threadId: mUuid[1].toLowerCase(), isNewEmptyChat: false };
    const isNew = p === '/' || /^\/(?:new|home|local\/new|local\/client-new-thread:|project\/|projects\/)/i.test(p);
    return { route: p, threadId: '', isNewEmptyChat: isNew };
  }

  function isVisibleElement(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function detectCodexNativeLocale() {
    try {
      const cpLoc = globalScope.codexPlus?.locale?.current;
      if (typeof cpLoc === 'string' && cpLoc.trim()) return cpLoc.trim();
      const htmlLang = document.documentElement?.getAttribute?.('lang') || document.documentElement?.lang || '';
      if (htmlLang.trim()) return htmlLang.trim();
      const navLang = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
      if (navLang.trim()) return navLang.trim();
    } catch {}
    return '';
  }

  function findCodexHeaderMountTarget() {
    // 1. Primary: insert STRICTLY TO THE LEFT of Codex's entire native right button group
    //    (`[🔍] [📝 N] [▓▓ N%] i  |  ... ↑ ⋮ [▢]`), NEVER splitting Codex's own buttons!
    const clusters = [...document.querySelectorAll('[data-app-shell-header-toolbar] > .ms-auto')];
    const cluster = clusters.find(isVisibleElement);
    if (cluster) {
      const firstNative = [...cluster.children].find((ch) => !ch.hasAttribute?.('data-crossmem-topbar')) || cluster.firstChild;
      return { mode: 'inline', parent: cluster, before: firstNative };
    }
    // 2. Fallback: walk up from workspace layout toggle to the entire right-hand button cluster
    //    so we STILL mount before ALL Codex native controls (`...`, `↑`, `⋮`, `[▢]`) rather than between them!
    const layoutBtn = [...document.querySelectorAll('button[data-app-shell-workspace-layout-toggle]')].find(isVisibleElement);
    if (layoutBtn) {
      let cur = layoutBtn.parentElement;
      let bestGroup = null;
      for (let depth = 0; depth < 5 && cur && cur !== document.body; depth++) {
        if (cur.hasAttribute?.('data-app-shell-header-toolbar')) break;
        const cs = getComputedStyle(cur);
        if (cur.classList?.contains('ms-auto') || cs.marginLeft === 'auto' || cur.querySelectorAll('button').length >= 2) {
          bestGroup = cur;
        }
        cur = cur.parentElement;
      }
      if (bestGroup) {
        const firstNative = [...bestGroup.children].find((ch) => !ch.hasAttribute?.('data-crossmem-topbar')) || bestGroup.firstChild;
        return { mode: 'inline', parent: bestGroup, before: firstNative };
      }
      if (layoutBtn.parentElement?.parentElement) {
        return { mode: 'inline', parent: layoutBtn.parentElement.parentElement, before: layoutBtn.parentElement.parentElement.firstChild };
      }
    }
    // 3. Fallback: titlebar content row
    const tb = [...document.querySelectorAll('[data-app-shell-titlebar-content]')].find(isVisibleElement);
    if (tb?.parentElement) {
      return { mode: 'inline', parent: tb.parentElement, before: tb.nextSibling };
    }
    // 4. Floating top-right fallback (e.g. during initial splash/login screen)
    return { mode: 'fixed', parent: document.body || document.documentElement, before: null };
  }

  /**
   * Mounts CrossMem's 1-in-1 AntiGravity Features Topbar + Floating Popover into Codex Desktop.
   * Supports both standalone CDP auto-mounting AND explicit slot containers (for Codex++ extension).
   */
  function mountCrossmemCodexTopbar(adapter, opts = {}) {
    if (typeof globalScope.__crossmemCodexTopbarCleanup === 'function') {
      try { globalScope.__crossmemCodexTopbarCleanup(); } catch {}
    }

    const hostSource = opts.hostSource || 'codex';
    const managedSlots = Boolean(opts.managedSlots);
    // Codex Desktop already ships 65+ native UI languages; keep header ultra-clean (4 controls: Search, Memory, Context %, Info)
    // and auto-sync CrossMem language with Codex's active UI locale (manual override remains in `i -> Info`).
    const showLangPill = Boolean(opts.showLangPill);
    let popoverOpen = false;
    let langMenuOpen = false;
    let lastNativeLocale = '';
    let activeAnchorEl = null;
    let lastSnap = {
      view: 'chronicle',
      lang: 'en',
      secondaryLang: 'ru',
      langs: [
        { code: 'en', short: 'EN', native: 'English' },
        { code: 'ru', short: 'RU', native: 'Русский' },
      ],
      focusCount: 0,
      ctxPct: 0,
      ctxTooltip: 'Context: 0%',
      projLabel: 'CrossMem',
      chrModeCls: '',
      hasUpdate: false,
      labels: {
        navSearch: 'Search',
        navMemory: 'Project Memory',
        navSettings: 'Settings & Info',
        langMenuTitle: 'Language',
      },
    };

    // 1. Build Topbar Shadow Host
    const barHost = document.createElement('div');
    barHost.id = 'crossmem-codex-topbar-host';
    barHost.setAttribute('data-crossmem-topbar', '1');
    const barShadow = barHost.attachShadow({ mode: 'open' });
    const barStyle = document.createElement('style');
    barStyle.textContent = BAR_STYLES;
    const strip = document.createElement('div');
    strip.className = 'cm-strip';
    strip.setAttribute('role', 'toolbar');
    strip.setAttribute('aria-label', 'CrossMem');

    const btnSearch = document.createElement('button');
    btnSearch.type = 'button';
    btnSearch.className = 'cm-circle';
    btnSearch.setAttribute('data-cm-btn', 'search');
    btnSearch.appendChild(createSvg('search'));

    const btnChr = document.createElement('button');
    btnChr.type = 'button';
    btnChr.className = 'cm-chr';
    btnChr.setAttribute('data-cm-btn', 'chronicle');
    const chrCountEl = document.createElement('span');
    chrCountEl.textContent = '0';
    btnChr.append(createSvg('dossier'), chrCountEl);

    const btnCtx = document.createElement('button');
    btnCtx.type = 'button';
    btnCtx.className = 'cm-ctx';
    btnCtx.setAttribute('data-cm-btn', 'compact');
    const ctxTrack = document.createElement('span');
    ctxTrack.className = 'cm-ctx-track';
    const ctxFill = document.createElement('span');
    ctxFill.className = 'cm-ctx-fill';
    ctxFill.style.width = '6%';
    ctxTrack.appendChild(ctxFill);
    const ctxPctEl = document.createElement('span');
    ctxPctEl.textContent = '0%';
    btnCtx.append(ctxTrack, ctxPctEl);

    const btnInfo = document.createElement('button');
    btnInfo.type = 'button';
    btnInfo.className = 'cm-info';
    btnInfo.setAttribute('data-cm-btn', 'settings');
    const idot = document.createElement('span');
    idot.className = 'cm-idot';
    const istem = document.createElement('span');
    istem.className = 'cm-istem';
    btnInfo.append(idot, istem);

    const langBox = document.createElement('div');
    langBox.className = 'cm-lang';
    const btnEn = document.createElement('button');
    btnEn.type = 'button';
    btnEn.className = 'cm-lseg';
    btnEn.textContent = 'EN';
    const btnSec = document.createElement('button');
    btnSec.type = 'button';
    btnSec.className = 'cm-lseg';
    btnSec.textContent = 'RU';
    const btnCaret = document.createElement('button');
    btnCaret.type = 'button';
    btnCaret.className = 'cm-lcaret';
    btnCaret.textContent = '▾';
    langBox.append(btnEn, btnSec, btnCaret);

    const sep = document.createElement('span');
    sep.className = 'cm-sep';
    sep.setAttribute('aria-hidden', 'true');

    if (showLangPill) {
      strip.append(btnSearch, btnChr, btnCtx, btnInfo, langBox, sep);
    } else {
      strip.append(btnSearch, btnChr, btnCtx, btnInfo, sep);
    }
    barShadow.append(barStyle, strip);

    // 2. Build Overlay Shadow Host (Floating Popover + Unclipped 12-Lang Dropdown)
    const popHost = document.createElement('div');
    popHost.id = 'crossmem-codex-popover-host';
    popHost.setAttribute('data-crossmem-popover', '1');
    const popShadow = popHost.attachShadow({ mode: 'open' });
    const popShellStyle = document.createElement('style');
    popShellStyle.textContent = POPOVER_SHELL_STYLES;

    const popCard = document.createElement('div');
    popCard.className = 'cm-pop-card';
    popCard.setAttribute('role', 'dialog');
    popCard.setAttribute('aria-label', 'CrossMem');
    const popInner = document.createElement('div');
    popInner.className = 'cm-pop-inner';
    popCard.appendChild(popInner);

    const langPop = document.createElement('div');
    langPop.className = 'cm-lang-pop';
    langPop.setAttribute('role', 'menu');

    popShadow.append(popShellStyle, popCard, langPop);

    function syncTheme() {
      const th = detectCodexTheme();
      barHost.setAttribute('data-theme', th);
      popHost.setAttribute('data-theme', th);
      popInner.setAttribute('data-theme', th);
    }
    syncTheme();

    function positionCard(anchorEl, cardEl, preferredWidth = 560) {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const pad = 12;
      const w = Math.min(preferredWidth, vw - pad * 2);
      const r = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
        ? anchorEl.getBoundingClientRect()
        : { top: 6, bottom: 38, left: vw - w - pad, right: vw - pad, width: 32 };
      const top = Math.min(Math.max(40, Math.round(r.bottom + 8)), Math.max(40, vh - 220));
      let left = Math.round(r.right - w);
      if (left < pad) left = pad;
      if (left + w > vw - pad) left = Math.max(pad, vw - w - pad);
      cardEl.style.top = `${top}px`;
      cardEl.style.left = `${left}px`;
      cardEl.style.maxHeight = `${Math.max(240, vh - top - 16)}px`;
    }

    function renderLangDropdown() {
      langPop.innerHTML = '';
      const langs = Array.isArray(lastSnap.langs) ? lastSnap.langs : [];
      for (const l of langs) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cm-lopt' + (l.code === lastSnap.lang ? ' active' : '');
        const left = document.createElement('span');
        left.style.cssText = 'display:inline-flex;align-items:center;gap:6px;';
        const tag = document.createElement('span');
        tag.className = 'cm-lcode';
        tag.textContent = l.short;
        const nat = document.createElement('span');
        nat.textContent = l.native;
        left.append(tag, nat);
        b.appendChild(left);
        if (l.code === lastSnap.lang) {
          const chk = document.createElement('span');
          chk.textContent = '✓';
          b.appendChild(chk);
        }
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          langMenuOpen = false;
          langPop.classList.remove('open');
          controller.setLang(l.code);
        });
        langPop.appendChild(b);
      }
    }

    function updateHeaderButtons() {
      const s = lastSnap;
      const lbl = s.labels || {};
      btnSearch.title = lbl.navSearch || 'Search';
      btnSearch.setAttribute('aria-label', btnSearch.title);
      btnSearch.setAttribute('aria-pressed', String(popoverOpen && s.view === 'search'));

      btnChr.className = 'cm-chr' + (s.chrModeCls ? ` ${s.chrModeCls}` : '');
      btnChr.title = `${lbl.navMemory || 'Project Memory'}${s.projLabel ? ` · ${s.projLabel}` : ''}`;
      btnChr.setAttribute('aria-label', btnChr.title);
      btnChr.setAttribute('aria-pressed', String(popoverOpen && s.view === 'chronicle'));
      chrCountEl.textContent = String(s.focusCount || 0);

      const pct = Math.max(0, Math.min(99, Number(s.ctxPct || 0)));
      const lvl = pct >= 82 ? ' lvl-crit' : (pct >= 65 ? ' lvl-warn' : '');
      btnCtx.className = 'cm-ctx' + lvl;
      btnCtx.title = s.ctxTooltip || `Context: ${pct}%`;
      btnCtx.setAttribute('aria-label', btnCtx.title);
      btnCtx.setAttribute('aria-pressed', String(popoverOpen && s.view === 'compact'));
      ctxFill.style.width = `${pct > 0 ? Math.max(8, pct) : 6}%`;
      ctxPctEl.textContent = `${pct}%`;

      btnInfo.className = 'cm-info' + (s.hasUpdate ? ' has-upd' : '');
      btnInfo.title = lbl.navSettings || 'Settings & Info';
      btnInfo.setAttribute('aria-label', btnInfo.title);
      btnInfo.setAttribute('aria-pressed', String(popoverOpen && s.view === 'settings'));

      const secObj = (s.langs || []).find((x) => x.code === s.secondaryLang) || { code: 'ru', short: 'RU' };
      btnEn.className = 'cm-lseg' + (s.lang === 'en' ? ' active' : '');
      btnSec.className = 'cm-lseg' + (s.lang !== 'en' ? ' active' : '');
      btnSec.textContent = secObj.short;
      btnSec.dataset.code = secObj.code;
      btnCaret.title = lbl.langMenuTitle || 'Language';
      btnCaret.setAttribute('aria-expanded', String(langMenuOpen));
      if (langMenuOpen) renderLangDropdown();
    }

    function closePopover() {
      popoverOpen = false;
      popCard.classList.remove('open');
      updateHeaderButtons();
    }

    function openOrToggleView(view, anchorEl) {
      langMenuOpen = false;
      langPop.classList.remove('open');
      if (popoverOpen && lastSnap.view === view) {
        closePopover();
        return;
      }
      popoverOpen = true;
      activeAnchorEl = anchorEl || strip;
      syncTheme();
      controller.setView(view);
      positionCard(activeAnchorEl, popCard, 560);
      popCard.classList.add('open');
      updateHeaderButtons();
    }

    // 3. Mount Unified CrossMem UI inside the floating Shadow-DOM popover!
    const controller = globalScope.mountCrossmemUnifiedUi(adapter, {
      root: popInner,
      styleRoot: popShadow,
      hideTopbar: true,
      hostSource,
      allowSessionPicker: false,
      initialTab: 'chronicle',
      onStateSync: (snap) => {
        lastSnap = snap;
        updateHeaderButtons();
      },
    });

    btnSearch.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('search', btnSearch); });
    btnChr.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('chronicle', btnChr); });
    btnCtx.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('compact', btnCtx); });
    btnInfo.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('settings', btnInfo); });
    btnEn.addEventListener('click', (e) => { e.stopPropagation(); langMenuOpen = false; langPop.classList.remove('open'); controller.setLang('en'); });
    btnSec.addEventListener('click', (e) => {
      e.stopPropagation();
      langMenuOpen = false;
      langPop.classList.remove('open');
      controller.setLang(btnSec.dataset.code || lastSnap.secondaryLang || 'ru');
    });
    btnCaret.addEventListener('click', (e) => {
      e.stopPropagation();
      langMenuOpen = !langMenuOpen;
      if (langMenuOpen) {
        syncTheme();
        renderLangDropdown();
        positionCard(langBox, langPop, 224);
        langPop.classList.add('open');
      } else {
        langPop.classList.remove('open');
      }
      updateHeaderButtons();
    });

    // Close on outside click or Escape
    const onDocClick = (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      const insideBar = path.includes(barHost);
      const insidePop = path.includes(popHost);
      if (!insideBar && !insidePop) {
        if (popoverOpen) closePopover();
        if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
      } else if (!path.includes(langBox) && !path.includes(langPop) && langMenuOpen) {
        langMenuOpen = false;
        langPop.classList.remove('open');
        updateHeaderButtons();
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
        else if (popoverOpen) closePopover();
      }
    };
    const onResize = () => {
      if (popoverOpen) positionCard(activeAnchorEl || strip, popCard, 560);
      if (langMenuOpen) positionCard(langBox, langPop, 224);
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);

    // 4. Mount into Codex DOM (either standalone auto-anchor OR managed Codex++ slots)
    function ensureMountedInHeader() {
      if (managedSlots) return;
      const target = findCodexHeaderMountTarget();
      if (!target?.parent) return;
      if (target.mode === 'fixed') {
        barHost.style.cssText = 'position:fixed;top:6px;right:152px;z-index:2147483590;';
        if (barHost.parentElement !== target.parent) target.parent.appendChild(barHost);
      } else {
        barHost.style.cssText = '';
        if (barHost.parentElement !== target.parent || (target.before && barHost.nextSibling !== target.before)) {
          if (target.before && target.before.parentElement === target.parent) {
            target.parent.insertBefore(barHost, target.before);
          } else {
            target.parent.appendChild(barHost);
          }
        }
      }
      if (document.body && popHost.parentElement !== document.body) {
        document.body.appendChild(popHost);
      }
    }

    let mutObs = null;
    if (!managedSlots) {
      ensureMountedInHeader();
      mutObs = new MutationObserver(() => {
        if (!barHost.isConnected || barHost.style.position === 'fixed') {
          ensureMountedInHeader();
        }
        syncTheme();
      });
      if (document.body) mutObs.observe(document.body, { childList: true, subtree: true });
    }

    // 5. Live Codex route & native-locale watcher (instant sync on chat switch, /new, or Codex UI language change!)
    const syncNativeLocale = () => {
      const loc = detectCodexNativeLocale();
      if (!loc || loc === lastNativeLocale) return;
      lastNativeLocale = loc;
      // Only auto-follow Codex's native UI language when user hasn't explicitly pinned a separate CrossMem language in `i -> Info`
      const savedLang = String(controller.state?.overview?.uiPrefs?.lang || '').trim();
      if (!savedLang && !controller.state?.langManual) {
        controller.setLang(loc, { persist: false });
      }
    };
    let lastPathname = location.pathname;
    const syncLiveRoute = (force = false) => {
      const curPath = location.pathname;
      if (!force && curPath === lastPathname) return;
      lastPathname = curPath;
      const parsed = parseLiveCodexPathname(curPath);
      if (parsed.isNewEmptyChat) {
        controller.setContext({ sessionUid: '', hostSource });
      } else if (parsed.threadId) {
        controller.setContext({ sessionUid: `${hostSource}:${parsed.threadId}`, hostSource });
      } else {
        void controller.loadOverview(true);
      }
    };
    const routeTimer = setInterval(() => {
      if (!managedSlots && !barHost.isConnected) ensureMountedInHeader();
      syncTheme();
      syncNativeLocale();
      syncLiveRoute(false);
    }, 650);
    window.addEventListener('popstate', () => syncLiveRoute(true));

    // Initial data load (deferred 1 tick so synchronous mount returns immediately!)
    const initRoute = parseLiveCodexPathname(location.pathname);
    const initTimer = setTimeout(() => {
      void controller.init(null).then(() => {
        syncNativeLocale();
        if (initRoute.threadId || initRoute.isNewEmptyChat) syncLiveRoute(true);
      });
    }, 60);

    const cleanup = () => {
      clearTimeout(initTimer);
      clearInterval(routeTimer);
      try { mutObs?.disconnect(); } catch {}
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      try { barHost.remove(); } catch {}
      try { popHost.remove(); } catch {}
      if (globalScope.__crossmemCodexTopbarCleanup === cleanup) {
        delete globalScope.__crossmemCodexTopbarCleanup;
      }
    };
    globalScope.__crossmemCodexTopbarCleanup = cleanup;

    return {
      barHost,
      popHost,
      controller,
      mountTitlebarInto(container) {
        if (!container) return () => {};
        barHost.style.cssText = '';
        container.appendChild(barHost);
        syncTheme();
        return () => { try { barHost.remove(); } catch {} };
      },
      mountOverlayInto(container) {
        if (!container) return () => {};
        container.appendChild(popHost);
        syncTheme();
        return () => { try { popHost.remove(); } catch {} };
      },
      refresh() {
        syncTheme();
        void controller.loadOverview(true);
      },
      openView(v) { openOrToggleView(v, strip); },
      close: closePopover,
      destroy: cleanup,
    };
  }

  globalScope.mountCrossmemCodexTopbar = mountCrossmemCodexTopbar;
})(typeof window !== 'undefined' ? window : globalThis);
