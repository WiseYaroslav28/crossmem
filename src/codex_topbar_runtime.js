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
      pointer-events: auto !important;
      -webkit-app-region: no-drag !important;
      app-region: no-drag !important;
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
      pointer-events: auto !important;
      -webkit-app-region: no-drag !important;
      app-region: no-drag !important;
      margin-right: 2px;
    }
    .cm-strip * {
      pointer-events: auto !important;
      -webkit-app-region: no-drag !important;
      app-region: no-drag !important;
    }
    .cm-sep {
      width: 1px;
      height: 15px;
      background: rgba(148, 163, 184, 0.24);
      margin: 0 4px 0 3px;
      flex-shrink: 0;
    }
    ${globalScope.crossmemDesktop.barCss}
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
      scrollbar-gutter: stable;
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
    .cm-pop-card:has(.cm-panel.cm-sc-ready) { overflow: hidden; }
    @keyframes cm-pop-in {
      from { opacity: 0; transform: translateY(-5px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .cm-pop-inner .cm-body {
      padding: 0 10px 14px !important;
      max-width: none !important;
    }
    .cm-pop-inner .cm-panel {
      border: 0 !important;
      box-shadow: none !important;
      background: transparent !important;
      padding: 0 4px 6px !important;
    }
    .cm-pop-inner .cm-panel:not(:has(> .cm-sticky-hdr)) {
      padding-top: 10px !important;
    }
    .cm-pop-inner .cm-sticky-hdr {
      top: 0 !important;
      margin: 0 -14px 4px !important;
      padding: 11px 14px 9px !important;
      background: #14161c !important;
      border-radius: 0 !important;
    }
    :host([data-theme="light"]) .cm-pop-inner .cm-sticky-hdr {
      background: #f8fafc !important;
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

    /* Dedicated Bookmarks & Quota floating popovers */
    .cm-subpop {
      position: fixed;
      pointer-events: auto;
      width: min(390px, calc(100vw - 24px));
      max-height: min(520px, calc(100vh - 68px));
      overflow-y: auto;
      padding: 12px 13px;
      border-radius: 13px;
      border: 1px solid rgba(160, 174, 192, 0.24);
      background: #14161c;
      color: #eef2f6;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.56);
      display: none;
      flex-direction: column;
      gap: 10px;
      z-index: 2147483603;
    }
    :host([data-theme="light"]) .cm-subpop {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.16);
      box-shadow: 0 14px 40px rgba(15, 23, 42, 0.20);
    }
    .cm-subpop.open { display: flex; animation: cm-pop-in .14s cubic-bezier(.16,1,.3,1); }
    .cm-sp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .cm-sp-title { font-size: 13.5px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; }
    .cm-sp-badge {
      font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px;
      background: rgba(52, 211, 153, 0.14); border: 1px solid rgba(52, 211, 153, 0.36); color: #34d399;
    }
    .cm-sp-muted { font-size: 11.5px; color: #94a3b8; line-height: 1.4; }
    ${globalScope.crossmemDesktop.quotaCss}
    .cm-codex-star-toast {
      position: fixed;
      right: 18px;
      bottom: 18px;
      pointer-events: auto !important;
      z-index: 2147483632;
      width: min(330px, calc(100vw - 28px));
      padding: 12px 13px;
      border-radius: 13px;
      border: 1px solid rgba(251, 191, 36, 0.38);
      background: rgba(17, 19, 25, 0.96);
      color: #e4e4e7;
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52);
      display: none;
      flex-direction: column;
      gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    :host([data-theme="light"]) .cm-codex-star-toast {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(217, 119, 6, 0.35);
      box-shadow: 0 16px 38px rgba(15, 23, 42, 0.18);
    }
    .cm-codex-star-toast.open { display: flex; }
    ${globalScope.crossmemDesktop.alertCss}
  `;

  // 1-in-1 AntiGravity Features bottom-composer 5h/1w Quota HUD (mounts next to Codex's model selector!)
  const COMPOSER_QUOTA_STYLES = `
    :host {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      margin-right: 4px;
      pointer-events: auto !important;
      -webkit-app-region: no-drag !important;
      app-region: no-drag !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      --cm-fg: #e8eaed;
      --cm-muted: #9aa0a6;
      --cm-hover-bg: rgba(128, 128, 128, 0.14);
      --cm-hover-bd: rgba(128, 128, 128, 0.24);
    }
    :host([data-theme="light"]) {
      --cm-fg: #18181b;
      --cm-muted: #52525b;
      --cm-hover-bg: rgba(0, 0, 0, 0.06);
      --cm-hover-bd: rgba(0, 0, 0, 0.14);
    }
    .cm-cq-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      padding: 3px 7px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--cm-fg);
      cursor: pointer;
      font-family: inherit;
      transition: border-color .14s ease, background-color .14s ease;
    }
    .cm-cq-btn:hover,
    .cm-cq-btn[aria-pressed="true"] {
      background: var(--cm-hover-bg);
      border-color: var(--cm-hover-bd);
    }
    .cm-cq-btn.hidden { display: none; }
    :host([data-fit]) {
      flex: none !important;
      position: static !important;
      margin-inline-end: 6px !important;
      min-width: max-content !important;
      align-self: center;
      white-space: nowrap;
    }
    :host([data-fit="compact"]) .cm-cq-cap { display: none; }
    :host([data-fit="compact"]) .cm-cq-btn { padding-inline: 4px; }
    :host([data-fit="hidden"]) { display: none !important; }
    ${globalScope.crossmemDesktop.quotaCss}
  `;

  // Floating per-message inline Bookmark stage (1-in-1 AntiGravity Features: zero mutation of Codex React DOM!)
  const INLINE_BM_STAGE_STYLES = `
    :host {
      position: fixed !important;
      pointer-events: none !important;
      overflow: hidden !important;
      z-index: 2147483580 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    .cm-ibm-flag {
      position: absolute;
      pointer-events: auto !important;
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 24px;
      max-width: 170px;
      padding: 0 7px;
      border-radius: 9999px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(18, 20, 27, 0.86);
      color: #cbd5e1;
      cursor: pointer;
      font: 600 10.5px/1 inherit;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
      backdrop-filter: blur(8px);
      opacity: 0.9;
      transition: opacity .13s ease, border-color .13s ease, background .13s ease, transform .13s ease;
    }
    :host([data-theme="light"]) .cm-ibm-flag {
      background: rgba(255, 255, 255, 0.94);
      border-color: rgba(15, 23, 42, 0.18);
      color: #334155;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
    }
    .cm-ibm-flag:hover, .cm-ibm-flag.saved { opacity: 1; }
    .cm-ibm-flag:hover svg { stroke: var(--cm-bm-gold,#facc15); }
    .cm-ibm-flag.saved svg { fill: var(--cm-bm-gold,#facc15); stroke: var(--cm-bm-gold,#facc15); }
    .cm-ibm-flag[aria-busy="true"] { cursor: progress; }
    .cm-ibm-flag:focus-visible { outline: 2px solid var(--cm-bm-gold,#facc15); outline-offset: 2px; }
    .cm-ibm-note-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 120px; }
  `;

  const desktop = globalScope.crossmemDesktop;
  const { createSvg } = desktop;

  /**
   * Locates OpenCode Desktop's bottom composer toolbar right beside the model picker
   * (`+  Build v  Big Pickle v   [CrossMem Limits]   [↑]`) on BOTH open chats and the welcome screen.
   */
  function findOpenCodeComposerQuotaTarget() {
    const composerRoot = [
      ...document.querySelectorAll('[data-slot="composer-face"], [data-slot="new-session-composer"], [data-component="session-composer-dock"]'),
    ].find(isVisibleElement)
      || (() => {
        const inp = [...document.querySelectorAll('textarea, [contenteditable="true"]')].find(isVisibleElement);
        if (!inp) return null;
        return inp.closest('form') || inp.parentElement?.parentElement || inp.parentElement;
      })();
    if (!composerRoot) return null;

    const inp = [...composerRoot.querySelectorAll('textarea, [contenteditable="true"]')].find(isVisibleElement);
    const inpBottom = inp ? inp.getBoundingClientRect().top : 0;
    const btns = [...composerRoot.querySelectorAll('button, [role="button"]')]
      .filter((b) => isVisibleElement(b) && !b.closest?.('[data-crossmem-composer-quota]'));
    if (!btns.length) return null;

    // Pick buttons sitting in the bottom action strip of the composer (below the input top)
    const maxY = Math.max(...btns.map((b) => b.getBoundingClientRect().top));
    const footerBtns = btns.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.top >= Math.max(inpBottom, maxY - 22) && r.height >= 18 && r.height <= 44;
    });
    if (!footerBtns.length) return null;

    // Sort left-to-right: left group = [+ / Agent / Model picker], rightmost = Submit button [↑]
    footerBtns.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const rootRect = composerRoot.getBoundingClientRect();
    const submitBtn = footerBtns[footerBtns.length - 1];
    const leftBtns = footerBtns.filter((b) => b !== submitBtn && b.getBoundingClientRect().right < rootRect.left + rootRect.width * 0.82);
    const modelBtn = leftBtns[leftBtns.length - 1] || footerBtns[0];

    // Walk up from the model selector button to its horizontal flex container inside the composer footer
    let child = modelBtn;
    let parent = child.parentElement;
    for (let depth = 0; depth < 8 && parent && parent !== document.body && composerRoot.contains(parent); depth++) {
      const cs = getComputedStyle(parent);
      const isContents = cs.display === 'contents';
      const isSingleChild = parent.children.length <= 1;
      if (!isContents && !isSingleChild && cs.display.includes('flex') && cs.flexDirection !== 'column') {
        return { parent, before: child.nextSibling || null };
      }
      child = parent;
      parent = parent.parentElement;
    }
    if (submitBtn?.parentElement) {
      return { parent: submitBtn.parentElement, before: submitBtn };
    }
    return null;
  }

  const CODEX_MODEL = 'button:is([data-composer-navigation-target="reasoning"],[data-composer-navigation-target="model"])';
  const CODEX_FOOTER = '[data-composer-footer-responsive]';
  const CODEX_FORM = 'form,[data-composer-root],[data-testid="composer"]';
  const NON_COMPOSER = 'aside,nav,header,[role="navigation"],[role="dialog"],[role="menu"],' +
    '[data-app-shell-sidebar],[data-app-action-sidebar-thread-id],[data-testid="sidebar"],[data-transcript-key]';

  // Dictation can replace only the editor, only the controls, or the entire
  // composer. Never infer an anchor from model names in conversation titles.
  function findCodexComposerQuotaTarget(pane) {
    const visible = el => {
      if (el.closest(CODEX_INACTIVE + ',' + NON_COMPOSER) || el.closest(CODEX_SIDE_PANE) !== pane) return false;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
      return el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : isVisibleElement(el);
    };
    for (const model of document.querySelectorAll(CODEX_MODEL)) {
      if (!visible(model)) continue;
      const footer = model.closest(CODEX_FOOTER);
      const form = model.closest(CODEX_FORM);
      if (!footer && !form) continue;
      let row = null;
      for (let child = model; child.parentElement; child = child.parentElement) {
        const root = child.parentElement;
        if (root.matches('body,main,[role="main"],[role="tabpanel"],[data-app-shell-main-pane]')) break;
        if (!row && (!footer || footer.contains(root))) {
          const css = getComputedStyle(root);
          // The model name, icon and reasoning control may be separate
          // children of a fixed-width flex wrapper. Keep them together.
          if (css.display.includes('flex') && css.flexDirection === 'row' &&
              !root.matches('button,[role="button"]') && !child.matches('[data-crossmem-composer-quota]') &&
              [...root.querySelectorAll('button,[role="button"]')].some(el =>
                !child.contains(el) && !el.matches(CODEX_MODEL) && visible(el))) {
            row = { parent: root, before: child, model, footer: footer || root };
          }
        }
        // Some versions render the footer just outside the editor's form.
        // Stop at the closest composer boundary, even if it is empty.
        if (row && (root === form || (footer && root.contains(footer)))) {
          const editor = [...root.querySelectorAll(CODEX_INPUT)].find(el => visible(el) && el.getAttribute('aria-disabled') !== 'true' &&
            (el.isContentEditable || el.matches('textarea:enabled')) && (!form || el.closest(CODEX_FORM) === form));
          if (editor) return { ...row, editor };
        }
        if (root === form) break;
      }
    }
    return null;
  }

  function cleanCodexMsgText(raw) {
    return String(raw || '')
      .replace(/^(?:(?:Вы сказали|You said|ChatGPT сказал|ChatGPT said|Codex сказал|Codex said)\s*:?\s*(?:Вы|You|ChatGPT|Codex)?\s*)+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function compactVisible(el) {
    return isVisibleElement(el) && !el.closest(CODEX_INACTIVE)
      && (!el.checkVisibility || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  }

  function compactEditor(pane) {
    const candidates = [...(pane || document).querySelectorAll(CODEX_INPUT)].filter(ed => {
      if (ed.closest(CODEX_SIDE_PANE) !== pane || ed.closest(NON_COMPOSER) || !compactVisible(ed)) return false;
      const r = ed.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    });
    return candidates.find(ed => ed === document.activeElement) || (candidates.length === 1 ? candidates[0] : null);
  }

  // React can share a child between two renders without rewriting its
  // return pointer. Flipping only the leaf to .alternate in that case reads
  // stale response state in both directions. Validate each reused child
  // by walking down from the committed root.
  function committedComposerPath(fiber) {
    const path = [];
    const seen = new Set();
    for (let node = fiber; node; node = node.return) {
      if (seen.has(node)) return [];
      seen.add(node);
      path.push(node);
    }
    const top = path.at(-1);
    const committed = top.stateNode?.current;
    if (!committed) return path;
    if (committed !== top && committed !== top.alternate) return [];
    path[path.length - 1] = committed;
    for (let i = path.length - 2; i >= 0; i--) {
      const node = path[i];
      let child = path[i + 1].child;
      while (child && child !== node && child !== node.alternate) child = child.sibling;
      if (!child) return []; // Detached editor, e.g. while switching threads.
      path[i] = child;
    }
    return path;
  }

  function composerReactPath(root, pane) {
    // The editor can be mounted in a separate React root. Join only
    // committed paths for its own DOM ancestors, stopping at the pane.
    const path = [], seen = new Set();
    for (let el = root; el && el !== document.body; el = el.parentElement) {
      const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
      if (key && el[key] && !seen.has(el[key])) {
        const branch = committedComposerPath(el[key]);
        if (!branch.length) return [];
        for (const node of branch) {
          if (seen.has(node)) break;
          seen.add(node);
          if (node.alternate) seen.add(node.alternate);
          path.push(node);
        }
      }
      if (el === pane) break;
    }
    return path;
  }

  // The native /compact option can remain enabled until it is clicked.
  // Read the same response flag from the *committed* composer for this thread.
  // Treat a changed or inaccessible host implementation as unknown.
  function nativeResponseInProgress(editor, pane, threadId) {
    if (!threadId) return null;
    try {
      const roots = editor ? [editor] : (pane || document).querySelectorAll('[data-codex-composer-root]');
      for (const root of roots) {
        if (!editor && (root.closest(CODEX_SIDE_PANE) !== pane || !compactVisible(root))) continue;
        let fallback = null;
        for (const node of composerReactPath(root, pane)) {
          const props = node.memoizedProps;
          const status = props?.input?.status || props;
          if (typeof status?.isResponseInProgress !== 'boolean' || !status.conversationId) continue;
          if (codexRealId(status.conversationId) !== threadId) {
            fallback = null;
            break;
          }
          if (status !== props) return status.isResponseInProgress;
          // A nested action can retain the preceding render's props. Prefer
          // the editor input's own status and keep direct props for older hosts.
          fallback ??= status.isResponseInProgress;
        }
        if (fallback !== null) return fallback;
      }
    } catch {}
    return null;
  }

  function compactComposerBusy(ed, threadId, pane = ed?.closest(CODEX_SIDE_PANE) || null,
      response = nativeResponseInProgress(ed, pane, threadId)) {
    if (response === true) return true;
    if (!ed) return false;
    const form = ed.closest(CODEX_FORM);
    const composer = ed.closest('[data-codex-composer-root]');
    const area = composer || form || ed.parentElement;
    const active = '[data-state="streaming"],[data-state="generating"],[data-is-streaming="true"]';
    if (ed.matches(active) || area?.matches(active)) return true;
    // aria-busy also covers unrelated attachment, model and UI work.
    if (response !== false && (ed.matches('[aria-busy="true"]') || area?.matches('[aria-busy="true"]'))) return true;
    // A footer can be adjacent to the editor. Don't treat a control in the
    // transcript, a different form or the other pane as this chat's stop button.
    const owner = pane || ed.closest('[data-app-shell-main-pane],main,[role="main"]') || area;
    const roots = composer ? [composer] : new Set([area, ...owner.querySelectorAll(CODEX_FOOTER)]);
    for (const root of roots) {
      for (const el of root.querySelectorAll('button,[role="button"],[role="progressbar"],[data-testid="composer-progress"],[data-response-starting][role="status"]')) {
        if (el.closest(CODEX_SIDE_PANE) !== pane || el.closest(NON_COMPOSER + ',[role="listbox"]')
          || (el.closest(CODEX_FORM) && el.closest(CODEX_FORM) !== form) || !compactVisible(el)) continue;
        const portal = el.closest('[data-above-composer-conversation-id]');
        const portalId = codexRealId(portal?.getAttribute('data-above-composer-conversation-id'));
        if (portalId && portalId !== threadId) continue;
        // Codex also marks historical activity, including a finished web
        // search, with data-response-starting. It is not a thread-wide flag.
        if (el.matches('[data-response-starting][role="status"]')) {
          const history = el.closest('.thread-scroll-container,[data-thread-find-target="conversation"]');
          if (el.getAttribute('data-response-starting') !== 'false' &&
              (!history || history.contains(ed)) &&
              (portal || composer || form || el.closest(CODEX_FOOTER))) return true;
          continue;
        }
        const labels = [el.getAttribute('aria-label'), el.title, el.textContent].filter(Boolean);
        if (labels.some(t => /запис|диктов|микрофон|record|dictat|microphone|voice/i.test(t))) continue;
        if (el.matches('[data-testid="stop-button"],[data-testid="stop-generating-button"],[data-composer-navigation-target="stop"],[data-testid="composer-progress"]')
          || labels.some(t => /^(?:stop(?: (?:turn|streaming|response|answer|generation|generating|working|task))?|остановить(?: (?:ответ|ход|работу|генерацию|выполнение|задачу))?)(?:\s*\(?esc(?:ape)?\)?)?$/i.test(t.trim()))) return true;
        if (el.matches('[role="progressbar"]') && labels.some(t => /generating|streaming|генераци|формирование ответа/i.test(t))) return true;
      }
    }
    return false;
  }

  // Codex 26.1209 renders its predicted follow-up inside the empty editor as a
  // ProseMirror decoration. Accepted suggestions become ordinary editable text.
  function compactComposerContent(ed) {
    const composer = ed.closest('[data-codex-composer-root]');
    const attachments = '[data-composer-attachments][data-visible-attachments],button[data-composer-attachment-pill],[data-appshot-capture-request-id]';
    const result = { text: '', protectedContent: false };
    if (composer) {
      result.protectedContent = [...composer.querySelectorAll(attachments)].some(el =>
        !ed.contains(el) && el.closest('[data-codex-composer-root]') === composer &&
        !el.closest('[hidden],[inert],[role="alert"]'));
    }
    if (typeof ed.value === 'string') {
      result.text = ed.value;
      return result;
    }
    const widget = 'span[data-cumberbatch].ProseMirror-widget[inert][aria-hidden="true"][contenteditable="false"]';
    const nodes = document.createTreeWalker(ed, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      if (node.matches(widget) && node.querySelector('.cumberbatch-content')) return NodeFilter.FILTER_REJECT;
      // ProseMirror adds a source-less IMG *beside* the widget for Chromium's
      // caret. Skip only the editor's own spacer, never an image with a payload.
      if (node.matches('img.ProseMirror-separator[alt=""]:not([src],[srcset],[data-attachment-id],[data-appshot-capture-request-id])')
          && (node.nextSibling?.matches?.('br.ProseMirror-trailingBreak') || node.hasAttribute('mark-placeholder'))) {
        return NodeFilter.FILTER_REJECT;
      }
      if (node.matches('img,[contenteditable="false"],[data-attachment-id]')) result.protectedContent = true;
      return NodeFilter.FILTER_SKIP;
    });
    for (let node; (node = nodes.nextNode());) {
      result.text += node.data;
    }
    return result;
  }

  function compactInputIssueFor(ed) {
    const content = compactComposerContent(ed);
    return content.protectedContent ? 'attachment' : content.text ? 'draft' : '';
  }

  // Codex Desktop 26.1209 registers its own asynchronous slash action beside
  // the composer. The action awaits compactThread(threadId). Calling it keeps
  // the editor, clipboard and chat message queue untouched, in every locale.
  // Resolve only within the committed editor's command group. If the host
  // changes shape, leave the checkpoint available and ask for a manual action.
  function nativeCompactAction(ed, threadId, probe = {}) {
    const pane = ed.closest(CODEX_SIDE_PANE);
    const surface = composerReactPath(ed, pane).find(node => node.memoizedProps?.commands?.modes);
    const props = surface?.memoizedProps;
    probe.state = surface ? 'different-thread' : 'no-surface';
    if (codexRealId(props?.conversationId) !== threadId) return null;
    probe.state = 'disabled';
    if (!props?.interactionsEnabled ||
        !props.commands.modes.standardThreadActionsAvailable || props.isDictationActive) return null;
    const matches = new Set();
    probe.state = 'no-group';
    for (let group = surface.child; group; group = group.sibling) {
      if (!group.memoizedProps?.standardThreadActionsAvailable) continue;
      if (probe.state === 'no-group') probe.state = 'no-action';
      for (let node = group.child; node; node = node.sibling) {
        const state = node.memoizedProps;
        if (state?.conversationId !== props.conversationId) continue;
        // React Compiler stores the original registration object, including
        // the captured conversation and response state, in the memo cache.
        // Never rely on minified names, localized titles or fixed slot numbers.
        const rows = node.updateQueue?.memoCache?.data;
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          if (!Array.isArray(row)) continue;
          for (const item of row) {
            if (item?.id !== 'compact') continue;
            // The host also memoizes a dependency-free copy of this
            // registration. It must not hide the verified original.
            if (probe.state === 'no-action') probe.state = 'unverified';
            if (item.requiresEmptyComposer !== true ||
                typeof item.onSelect !== 'function' || !Array.isArray(item.dependencies)) continue;
            const [, conversationId, , busy] = item.dependencies;
            if (conversationId !== state.conversationId) continue;
            if (state.isResponseInProgress === true && busy === true) probe.state = 'registered-busy';
            if (item.enabled === true && state.isResponseInProgress === false && busy === false) matches.add(item.onSelect);
          }
        }
      }
    }
    if (matches.size) probe.state = matches.size === 1 ? 'registered' : 'ambiguous';
    return matches.size === 1 ? matches.values().next().value : null;
  }

  const pendingNativeCompacts = new Set();
  async function triggerNativeCodexCompact(ed, threadId, isCurrent) {
    const unconfirmed = { triggered: false, unconfirmed: true, rejected: true };
    if (!ed || !isCurrent() || ed.matches(':disabled,[readonly],[aria-disabled="true"],[contenteditable="false"]')) return unconfirmed;
    if (pendingNativeCompacts.has(threadId) || compactComposerBusy(ed, threadId)) return { triggered: false, busy: true };
    const inputIssue = compactInputIssueFor(ed);
    if (inputIssue) return { triggered: false, inputIssue };
    if (nativeResponseInProgress(ed, ed.closest(CODEX_SIDE_PANE), threadId) !== false) return unconfirmed;
    const select = nativeCompactAction(ed, threadId);
    if (!select || !isCurrent()) return unconfirmed;
    pendingNativeCompacts.add(threadId);
    let timer;
    try {
      const request = select();
      if (typeof request?.then !== 'function') return unconfirmed;
      // A timeout is not acceptance. Keep the duplicate guard until the
      // original request settles, even if the user reopens the popup.
      const sent = Promise.resolve(request).then(
        () => ({ triggered: true }),
        () => ({ triggered: false, rejected: true }),
      ).finally(() => pendingNativeCompacts.delete(threadId));
      return await Promise.race([sent, new Promise(resolve => {
        timer = setTimeout(() => resolve(unconfirmed), 15000);
      })]);
    } catch {
      return { triggered: false, rejected: true };
    } finally {
      clearTimeout(timer);
      if (!timer) pendingNativeCompacts.delete(threadId);
    }
  }

  /**
   * Collects every real visible user prompt and final assistant reply inside Codex Desktop's
   * `.thread-scroll-container` using Codex's semantic `data-transcript-key` attributes.
   */
  function findNearestScrollContainer(el) {
    let cur = el ? el.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.hasAttribute?.('data-scrollable')) return cur;
      try {
        const cs = getComputedStyle(cur);
        if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && cur.clientHeight > 120) {
          return cur;
        }
      } catch {}
      cur = cur.parentElement;
    }
    return document.querySelector('[data-scrollable]') || document.querySelector('main') || null;
  }

  function collectCodexChatMessages(sidePane = null) {
    // 1. OpenCode Desktop default timeline DOM (`[data-slot="user-message-body"]` + `[data-slot="session-turn-assistant-content"]`)
    const ocDefaultNodes = [...document.querySelectorAll('[data-slot="user-message-body"], [data-slot="session-turn-assistant-content"]')];
    if (ocDefaultNodes.length) {
      const ocScroller = [...document.querySelectorAll('[data-scrollable]')].find((s) => isVisibleElement(s) && s.querySelector('[data-slot="user-message-body"], [data-slot="session-turn-assistant-content"]'))
        || ocDefaultNodes[0].closest('[data-scrollable]')
        || findNearestScrollContainer(ocDefaultNodes[0]);
      const items = [];
      let idx = 0;
      for (const el of ocDefaultNodes) {
        if (!isVisibleElement(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 32 || r.height < 14) continue;
        const text = cleanCodexMsgText(el.innerText || el.textContent || '');
        if (text.length < 2) continue;
        const slotName = String(el.getAttribute('data-slot') || '');
        const role = slotName === 'user-message-body' ? 'user' : 'assistant';
        items.push({ el, rect: r, turnIndex: idx++, role, anchorText: text.slice(0, 260) });
      }
      return { scroller: ocScroller, items };
    }

    // 2. OpenCode Desktop newTimeline DOM (`[data-timeline-row][data-message-id]` inside `[data-scrollable]`)
    const ocRows = [...document.querySelectorAll('[data-timeline-row][data-message-id]')];
    if (ocRows.length) {
      const ocScroller = [...document.querySelectorAll('[data-scrollable]')].find((s) => isVisibleElement(s) && s.querySelector('[data-timeline-row][data-message-id]'))
        || ocRows[0].closest('[data-scrollable]')
        || findNearestScrollContainer(ocRows[0]);
      const items = [];
      const byAssistantMsgId = new Map();
      for (const el of ocRows) {
        const r = el.getBoundingClientRect();
        if (r.width < 32 || r.height < 14) continue;
        const text = cleanCodexMsgText(el.innerText || el.textContent || '');
        if (text.length < 2) continue;
        const rowKind = String(el.getAttribute('data-timeline-row') || '');
        const msgId = String(el.getAttribute('data-message-id') || '');
        const isUser = rowKind === 'UserMessage';
        if (isUser) {
          items.push({ el, rect: r, role: 'user', anchorText: text.slice(0, 260), msgId });
        } else {
          // Keep the richest/last assistant text row per OpenCode message ID (skip duplicate thinking/tool sub-rows)
          const prev = msgId ? byAssistantMsgId.get(msgId) : null;
          if (!prev || text.length >= prev.anchorText.length) {
            const rec = { el, rect: r, role: 'assistant', anchorText: text.slice(0, 260), msgId };
            if (msgId) byAssistantMsgId.set(msgId, rec);
            if (!prev) items.push(rec);
            else Object.assign(prev, rec);
          }
        }
      }
      return {
        scroller: ocScroller,
        items: items.map((it, idx) => ({ ...it, turnIndex: idx })),
      };
    }

    const scope = sidePane || document;
    const inPane = (el) => el.closest(CODEX_SIDE_PANE) === sidePane && !el.closest(CODEX_INACTIVE);
    const scroller = [...scope.querySelectorAll('.thread-scroll-container')].find((el) => inPane(el) && isVisibleElement(el))
      || [...scope.querySelectorAll('main')].find((m) => inPane(m) && isVisibleElement(m) && m.getBoundingClientRect().width > 200)
      || sidePane;
    const root = scroller || scope;
    const primarySel = '[data-transcript-key^="user-item"], [data-transcript-key="assistant-item"][data-local-conversation-final-assistant="true"]';
    let nodes = [...root.querySelectorAll(primarySel)].filter(inPane);
    if (!nodes.length) {
      const fallbackSels = [
        '[data-final-response="true"]',
        '[data-message-author-role]',
        'article',
      ];
      for (const sel of fallbackSels) {
        nodes = [...root.querySelectorAll(sel)].filter(inPane);
        if (nodes.length) break;
      }
    }
    const items = [];
    let idx = 0;
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (r.width < 80 || r.height < 16) continue;
      const text = cleanCodexMsgText(el.innerText || el.textContent || '');
      if (text.length < 2) continue;
      const tKey = String(el.getAttribute('data-transcript-key') || '');
      const roleAttr = String(el.getAttribute('data-message-author-role') || '').toLowerCase();
      const role = tKey.startsWith('user-item') || roleAttr === 'user' ? 'user' : 'assistant';
      const anchorText = text.slice(0, 260);
      items.push({ el, rect: r, turnIndex: idx++, role, anchorText });
    }
    return { scroller, items };
  }

  function captureActiveViewportMessage(sidePane) {
    const { items, scroller } = collectCodexChatMessages(sidePane);
    if (!items.length || !scroller) return null;
    const vp = scroller.getBoundingClientRect();
    const top = Math.max(0, vp.top);
    const bottom = Math.min(window.innerHeight, vp.bottom);
    const midY = (top + bottom) / 2;
    let best = null;
    let bestDist = Infinity;
    for (const it of items) {
      const r = it.rect;
      if (r.bottom <= top || r.top >= bottom) continue;
      const d = Math.abs((r.top + r.bottom) / 2 - midY);
      if (d < bestDist) { bestDist = d; best = it; }
    }
    return best && {
      turnIndex: best.turnIndex,
      role: best.role,
      anchorText: best.anchorText,
    };
  }

  // Virtualized transcripts can shift turn indexes. Never jump to a different
  // message just because it occupies the same position in the current DOM.
  function bookmarkMessage(item, items) {
    const anchor = cleanCodexMsgText(item.anchorText).toLowerCase();
    const matches = msg => msg?.role === item.role && (!anchor || msg.anchorText.toLowerCase().startsWith(anchor.slice(0, 260)));
    const indexed = items[item.turnIndex];
    if (matches(indexed)) return indexed;
    return anchor ? items.find(matches) : null;
  }

  function scrollToCodexBookmark(item, sidePane) {
    const { items } = collectCodexChatMessages(sidePane);
    const hit = bookmarkMessage(item, items);
    const target = hit?.el || null;
    if (!target) return false;
    try {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const prevOutline = target.style.outline;
      const prevRadius = target.style.borderRadius;
      const prevTrans = target.style.transition;
      target.style.transition = 'outline-color .25s ease';
      target.style.outline = '2px solid rgba(52, 211, 153, 0.85)';
      target.style.borderRadius = '10px';
      setTimeout(() => {
        target.style.outline = prevOutline;
        target.style.borderRadius = prevRadius;
        target.style.transition = prevTrans;
      }, 1800);
      return true;
    } catch {
      return false;
    }
  }

  function detectCodexTheme() {
    try {
      const html = document.documentElement;
      const colorScheme = (html.getAttribute('data-color-scheme') || '').toLowerCase();
      if (colorScheme === 'dark' || colorScheme === 'light') return colorScheme;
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

  const CODEX_UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
  const OPENCODE_SES_RE = /(ses_[a-zA-Z0-9_-]{8,})/;

  function detectLiveOpenCodeRoute() {
    const fullUrl = `${location.pathname || ''} ${location.search || ''} ${location.hash || ''}`;
    const mUrl = fullUrl.match(OPENCODE_SES_RE);
    if (mUrl) {
      return { key: `thread:${mUrl[1]}`, threadId: mUrl[1], isNewEmptyChat: false, source: 'opencode-url' };
    }
    try {
      const activeEl = document.querySelector('[data-session-id], [data-active="true"] a[href*="ses_"], a[aria-current="page"][href*="ses_"]');
      if (activeEl) {
        const raw = `${activeEl.getAttribute('data-session-id') || ''} ${activeEl.getAttribute('href') || ''}`;
        const mEl = raw.match(OPENCODE_SES_RE);
        if (mEl) return { key: `thread:${mEl[1]}`, threadId: mEl[1], isNewEmptyChat: false, source: 'opencode-dom' };
      }
      // On OpenCode welcome screen (no session header / no user messages rendered) -> honest 0% empty chat
      const hasInput = Boolean(document.querySelector('textarea, [contenteditable="true"]'));
      const hasTimeline = Boolean(document.querySelector('[data-slot="user-message-body"], [data-slot="session-turn-assistant-content"], [data-timeline-row][data-message-id]'));
      const subBar = findOpenCodeSubheaderRow();
      if (hasInput && !subBar && !hasTimeline) {
        return { key: 'new-empty', threadId: '', isNewEmptyChat: true, source: 'opencode-welcome' };
      }
    } catch {}
    return { key: `title:${document.title || ''}`, threadId: '', isNewEmptyChat: false, source: 'opencode-latest' };
  }

  function findOpenCodeSubheaderRow() {
    // OpenCode Desktop layout:
    //   Row 1 (y ≈ 0..38px): Top chrome tab strip (`[data-tab-group-header]` + window buttons `- □ ×`) — DO NOT mount here!
    //   Row 2 (y ≈ 38..92px): Chat subheader bar (`Project / Session title ...` left, `○ 5k  ⊞  ▯` right) — IDEAL mount!
    const reviewToggle = [...document.querySelectorAll('[data-slot="session-review-panel-toggle"]')].find(isVisibleElement);
    if (reviewToggle) {
      let cur = reviewToggle.parentElement;
      for (let d = 0; d < 5 && cur && cur !== document.body; d++) {
        const r = cur.getBoundingClientRect();
        if (r.top >= 24 && r.top <= 104 && r.height >= 26 && r.height <= 68 && r.width >= Math.max(420, (window.innerWidth || 1200) * 0.5)) {
          return cur;
        }
        cur = cur.parentElement;
      }
    }
    const vw = window.innerWidth || 1200;
    const candidates = [...document.querySelectorAll('header, [role="banner"], [data-slot="header"], [data-component="session-header"], div')];
    let best = null;
    let bestScore = -1;
    for (const el of candidates) {
      if (!isVisibleElement(el)) continue;
      if (el.hasAttribute?.('data-crossmem-topbar') || el.closest?.('[data-crossmem-topbar]')) continue;
      if (el.hasAttribute?.('data-tab-group-header') || el.closest?.('[data-tab-group-header]')) continue;
      const r = el.getBoundingClientRect();
      if (r.top < 28 || r.top > 96) continue;
      if (r.height < 26 || r.height > 66) continue;
      if (r.width < Math.max(420, vw * 0.55)) continue;
      const cs = getComputedStyle(el);
      if (cs.display !== 'flex' && cs.display !== 'inline-flex' && cs.display !== 'grid') continue;
      const btns = [...el.querySelectorAll('button, [role="button"]')].filter((b) => isVisibleElement(b) && !b.closest?.('[data-crossmem-topbar]'));
      if (btns.length < 2) continue;
      const hasRightControls = btns.some((b) => b.getBoundingClientRect().left > vw * 0.6);
      const hasLeftText = (el.textContent || '').trim().length > 2;
      if (!hasRightControls || !hasLeftText) continue;
      const score = (hasRightControls ? 50 : 0) + (r.height <= 52 ? 20 : 0) - btns.length;
      if (score > bestScore || (score === bestScore && best && best.contains(el))) {
        best = el;
        bestScore = score;
      }
    }
    return best;
  }

  function findOpenCodeHeaderMountTarget() {
    // 1. Exact semantic anchor in Row 2: `[data-slot="session-review-panel-toggle"]` sits right inside the right-hand cluster (`○ 5k  ⊞  ▯`).
    const reviewToggle = [...document.querySelectorAll('[data-slot="session-review-panel-toggle"]')].find(isVisibleElement);
    if (reviewToggle) {
      const vw = window.innerWidth || 1200;
      let cur = reviewToggle.parentElement;
      let bestCluster = null;
      for (let d = 0; d < 4 && cur && cur !== document.body; d++) {
        const cr = cur.getBoundingClientRect();
        const cs = getComputedStyle(cur);
        if (cr.width > vw * 0.55) break;
        if ((cs.display === 'flex' || cs.display === 'inline-flex') && cr.left > vw * 0.45) {
          bestCluster = cur;
        }
        cur = cur.parentElement;
      }
      if (bestCluster) {
        const firstNative = [...bestCluster.children].find((c) => !c.hasAttribute?.('data-crossmem-topbar')) || bestCluster.firstChild;
        return { mode: 'inline', parent: bestCluster, before: firstNative };
      }
    }
    const row = findOpenCodeSubheaderRow();
    if (row) {
      const vw = window.innerWidth || 1200;
      const directChildren = [...row.children].filter((ch) => isVisibleElement(ch) && !ch.hasAttribute?.('data-crossmem-topbar'));
      const rightCluster = directChildren.find((ch) => {
        const cr = ch.getBoundingClientRect();
        return cr.left > vw * 0.5 && cr.width < vw * 0.45;
      });
      if (rightCluster) {
        const cs = getComputedStyle(rightCluster);
        if (cs.display === 'flex' || cs.display === 'inline-flex') {
          const firstNative = [...rightCluster.children].find((c) => !c.hasAttribute?.('data-crossmem-topbar')) || rightCluster.firstChild;
          return { mode: 'inline', parent: rightCluster, before: firstNative };
        }
        return { mode: 'inline', parent: row, before: rightCluster };
      }
      return { mode: 'inline', parent: row, before: null };
    }
    // Welcome screen (before first chat opens, Row 2 does not exist yet): float cleanly BELOW Row 1 tab bar!
    return { mode: 'fixed-opencode', parent: document.body || document.documentElement, before: null };
  }

  function parseLiveCodexPathname(pathname) {
    const p = String(pathname || '').trim();
    const mUuid = p.match(/\/(?:local|thread|threads|codex|c)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i);
    if (mUuid) return { route: p, threadId: mUuid[1].toLowerCase(), isNewEmptyChat: false };
    const isNew = p === '/' || /^\/(?:new|home|local\/new|local\/client-new-thread:|project\/|projects\/)/i.test(p);
    return { route: p, threadId: '', isNewEmptyChat: isNew };
  }

  function isVisibleElement(el) {
    if (!el || !el.isConnected || typeof el.getBoundingClientRect !== 'function') return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    } catch {}
    return true;
  }

  // Exact accessibility labels from Codex Desktop, independent of CrossMem's language.
  // Never search chat text, press a permission button or select anything in a dialog.
  const REVIEW_HOOKS_LABELS = new Set([
    'Review hooks', 'Проверить хуки', 'Переглянути хуки', 'Hooks prüfen', 'Revisar hooks',
    'Examiner les hooks', 'Rever hooks', 'Kancaları incele', '审查钩子', '檢閱 hook',
    '審核 hook', 'フックを確認', '훅 검토',
  ]);
  const REVIEW_HOOKS_TITLES = new Set([...REVIEW_HOOKS_LABELS, 'Проверка хуков', 'フックの確認']);
  const HOOK_SETTINGS_PATH = '/settings/hooks-settings';
  const HOOK_SETTINGS_DESTINATION = HOOK_SETTINGS_PATH + '?hostId=local&source=user';
  const HOOK_OVERLAYS = '[role="dialog"],dialog[open],.settings-dialog';
  const COMPOSER_CONTROL = 'button[data-composer-navigation-target], div.ProseMirror[role="textbox"]';

  function findHookReviewButton() {
    const matches = [...document.querySelectorAll('button[aria-label]')].filter((button) => {
      if (!REVIEW_HOOKS_LABELS.has(button.getAttribute('aria-label')) || !isVisibleElement(button)) return false;
      if (button.disabled || (button.form && button.type !== 'button')
          || button.closest('[inert],[aria-disabled="true"],[role="dialog"],[data-transcript-key],[contenteditable="true"]')) return false;
      // Desktop can render the review icon outside the editor's form.
      if (button.closest('[data-composer-footer-responsive]')
          || button.querySelector?.('span[aria-hidden="true"].bg-yellow.rounded-full')) return true;
      for (let root = button.parentElement, depth = 0; root && depth < 12; root = root.parentElement, depth++) {
        if (root === document.body || root.matches('main, [role="main"]')) break;
        if (root.querySelector(COMPOSER_CONTROL)) return true;
      }
      return false;
    });
    return matches.length === 1 ? matches[0] : null;
  }

  // The composer caches its hook list. After first installation its action may be
  // missing. Use only the local settings page, which refreshes that list on mount.
  // codex://settings/... doesn't support Hooks. Fail closed on a different router.
  function findCodexSettingsRouter() {
    const control = [...document.querySelectorAll(COMPOSER_CONTROL)].find(isVisibleElement);
    if (!control) return null;
    const key = Object.keys(control).find((name) => name.startsWith('__reactFiber$'));
    if (!key) return null;
    const hasHooksPage = (routes) => Array.isArray(routes) && routes.some((route) =>
      route.path === HOOK_SETTINGS_PATH
      || (route.path === '/settings' && route.children?.some((item) => item.path === 'hooks-settings'))
      || hasHooksPage(route.children));
    for (let fiber = control[key], i = 0; fiber && i < 250; fiber = fiber.return, i++) {
      const value = fiber.memoizedProps?.value;
      const router = value?.router;
      if (value?.navigator && router?.state?.location && typeof router.navigate === 'function'
          && typeof router.subscribe === 'function' && hasHooksPage(router.routes)) return router;
    }
    return null;
  }

  // Codex Desktop opens Settings via its own command-menu navigation. The
  // dialog has an independent history, so the chat pathname can stay unchanged.
  // This message has one constant local destination, no command or trust action.
  function canOpenDesktopSettings() {
    return window === window.top && Boolean(window.electronBridge) && typeof window.postMessage === 'function';
  }

  function createCodexHookReview() {
    let cancel = null;
    function open({ onReturn, onLeave, onRestore, refreshHooks = false } = {}) {
      cancel?.();
      return new Promise((resolve) => {
        let dialog = null;
        let router = null;
        let unsubscribeRouter = null;
        let deadline = null;
        let retry = null;
        let dialogObserver = null;
        let active = true;
        let left = false;
        const visibleDialogs = () => [...document.querySelectorAll(HOOK_OVERLAYS)]
          .filter(el => isVisibleElement(el) && el.getAttribute('data-state') !== 'closed');
        const isSettings = el => el.matches?.('.settings-dialog')
          || Boolean(el.querySelector('.settings-dialog, [data-settings-search-entry="hooks-from-config"]'));
        const reviewTitle = el => REVIEW_HOOKS_TITLES.has(el.querySelector('h1,h2,h3,[role="heading"]')?.textContent?.trim());
        const existing = new Set(visibleDialogs());
        const notify = () => { Promise.resolve().then(() => onReturn?.()).catch(() => {}); };
        function stopWaiting() {
          clearTimeout(deadline);
          clearTimeout(retry);
        }
        function finish(recheck, restore) {
          if (!active) return;
          active = false;
          dialogObserver?.disconnect();
          unsubscribeRouter?.();
          stopWaiting();
          window.removeEventListener('focus', notify);
          cancel = null;
          if (restore && left) onRestore?.();
          if (recheck) notify();
          resolve(false);
        }
        cancel = () => finish(false, false);
        function check() {
          if (!active) return;
          const location = router?.state?.location;
          const inSettings = location?.pathname === HOOK_SETTINGS_PATH
            && new URLSearchParams(location.search).get('source') === 'user';
          if (dialog) {
            if (!dialog.isConnected || dialog.hidden || dialog.getAttribute('data-state') === 'closed'
                || (dialog.matches?.('dialog') && !dialog.open)
                || (router && !inSettings && !isSettings(dialog))) finish(true, true);
            return;
          }
          for (const el of visibleDialogs()) {
            if (existing.has(el) || !(isSettings(el) || inSettings || reviewTitle(el))) continue;
            dialog = el;
            stopWaiting();
            window.addEventListener('focus', notify);
            resolve(true);
            return;
          }
        }
        function navigate() {
          if (!active || dialog) return;
          try {
            if (canOpenDesktopSettings()) {
              // '/' restricts delivery to the current origin, including the app protocol.
              window.postMessage({ type: 'navigate-to-route', path: HOOK_SETTINGS_DESTINATION }, '/');
            } else if (router) {
              Promise.resolve(router.navigate(HOOK_SETTINGS_DESTINATION)).catch(() => finish(false, true));
            } else {
              finish(false, true);
              return;
            }
            check();
          } catch { finish(false, true); }
        }
        try {
          // Some desktop layouts keep non-modal role=dialog panels around the
          // composer. Do not let those hide the entry point or count as success.
          if ([...existing].some(el => isSettings(el) || reviewTitle(el)
              || el.getAttribute('aria-modal') === 'true' || el.matches?.('dialog[open]'))) {
            finish(false, false);
            return;
          }
          const button = findHookReviewButton();
          const desktop = canOpenDesktopSettings();
          if (!desktop) router = findCodexSettingsRouter();
          if (!button && !desktop && !router) { finish(false, false); return; }
          left = true;
          onLeave?.();
          deadline = setTimeout(() => finish(false, true), 3000);
          // Settings may close by unmounting the dialog, changing its state,
          // or navigating away. Listen only for this review's lifetime.
          if (typeof MutationObserver === 'function' && document.body) {
            dialogObserver = new MutationObserver(check);
            dialogObserver.observe(document.body, {
              childList: true, subtree: true, attributeFilter: ['data-state', 'hidden', 'open'],
            });
          }
          if (router?.subscribe) unsubscribeRouter = router.subscribe(check);
          if (!button || (refreshHooks && (desktop || router))) {
            navigate();
          } else {
            button.click();
            check();
            // The composer can retain a stale control. Try the settings page
            // only if the click left the UI unchanged and no modal appeared.
            if (!dialog && (desktop || router)) retry = setTimeout(() => {
              check();
              if (!dialog && !visibleDialogs().some(el => !existing.has(el))) navigate();
            }, 850);
          }
        } catch { finish(false, true); }
      });
    }
    return { open, destroy: () => cancel?.() };
  }

  // A side chat lives in a native tab panel. The sidebar stays on the main
  // conversation. Only the settled tab ID names a session, never a loading ID.
  const CODEX_SIDE_PANE = '[role="tabpanel"][data-app-shell-tab-panel-controller]:is([data-tab-id^="sidechat:"],[data-tab-id^="sidechat-loading:"])';
  const CODEX_INACTIVE = '[inert],[hidden],[aria-hidden="true"],[data-codex-inactive-chat-pane]';
  const CODEX_INPUT = 'div.ProseMirror[role="textbox"],[contenteditable="true"][role="textbox"],textarea[data-conversation-id]';
  function codexRealId(value) {
    const id = typeof value === 'string' ? value.replace(/^local:/, '') : '';
    return id.match(CODEX_UUID_RE)?.[1] === id ? id.toLowerCase() : '';
  }
  function visibleSidePane(pane) {
    return pane?.matches(CODEX_SIDE_PANE) && !pane.closest(CODEX_INACTIVE) && isVisibleElement(pane);
  }
  function sidePaneInfo(pane) {
    const tabId = pane.getAttribute('data-tab-id') || '';
    const labelledBy = pane.getAttribute('aria-labelledby');
    const title = pane.getAttribute('aria-label') || (labelledBy && document.getElementById(labelledBy)?.textContent) || '';
    const tid = tabId.startsWith('sidechat:') ? codexRealId(tabId.slice('sidechat:'.length)) : '';
    return { key: tid ? 'side:' + tid : 'side-pending:' + tabId, threadId: tid, isNewEmptyChat: !tid,
      isSideChat: true, split: true, title: title.trim(), source: 'sidechat' };
  }

  // Some temporary side chats have no local rollout. The native context
  // indicator, when enabled in Codex, still carries that pane's token totals.
  function sideIndicatorUsage(pane) {
    if (!visibleSidePane(pane)) return null;
    const indicators = pane.querySelectorAll('span[role="img"][aria-label]');
    for (const icon of indicators) {
      if (icon.closest(CODEX_SIDE_PANE) !== pane || icon.closest(CODEX_INACTIVE)
          || icon.closest('[data-transcript-key]') || !isVisibleElement(icon)) continue;
      const key = Object.keys(icon).find(k => k.startsWith('__reactFiber$'));
      if (!key) continue;
      let fiber = icon[key];
      for (let depth = 0; fiber && depth < 8 && fiber.stateNode !== pane; depth++, fiber = fiber.return) {
        const usage = fiber.memoizedProps?.contextUsage;
        if (!usage) continue;
        const { usedTokens, contextWindow, percent } = usage;
        if (!Number.isSafeInteger(usedTokens) || usedTokens < 0 || !Number.isSafeInteger(contextWindow)
            || contextWindow <= 0 || !Number.isFinite(percent) || percent < 0 || percent > 100
            || Math.abs(percent - 100 * usedTokens / contextWindow) > 1) continue;
        // React may keep the previous render on the alternate fiber.
        const shown = icon.getAttribute('aria-label').match(/(\d+)\s*%/);
        if (shown && Number(shown[1]) !== Math.round(percent)) continue;
        return { available: true, hasExactTokens: true, indicatorOnly: true,
          tokensUsed: usedTokens, contextLimit: contextWindow, percent: Math.round(percent) };
      }
    }
    return null;
  }

  /**
   * Walks React fiber from visible `[data-transcript-key]` turns anywhere in the document
   * (Codex Desktop renders multiple `<main>` containers; the active chat is often NOT the first `<main>`!).
   */
  function extractCodexFiberThread() {
    try {
      const visibleTKeys = [...document.querySelectorAll('[data-transcript-key]')].filter((el) => {
        if (!isVisibleElement(el) || el.closest(CODEX_SIDE_PANE) || el.closest(CODEX_INACTIVE)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 80 && r.height > 10;
      });
      for (const turnEl of visibleTKeys.slice(0, 3)) {
        const fk = Object.keys(turnEl).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        if (!fk) continue;
        let f = turnEl[fk];
        for (let d = 0; d < 35 && f; d++, f = f.return) {
          const pr = f.memoizedProps;
          const cand = pr && (pr.conversationId || pr.threadId);
          if (typeof cand === 'string' && !/client-new-thread/i.test(cand)) {
            const m = cand.match(CODEX_UUID_RE);
            if (m) return { tid: m[1].toLowerCase(), hasVisibleTranscript: true };
          }
        }
      }
      return { tid: '', hasVisibleTranscript: visibleTKeys.length > 0 };
    } catch {
      return { tid: '', hasVisibleTranscript: false };
    }
  }

  /**
   * Detects the TRUE currently visible chat inside Codex Desktop even though Codex uses
   * `app://-/index.html` with React MemoryRouter (`location.pathname` never changes!).
   * Priority:
   *   1. Real URL pathname (web/non-MemoryRouter builds)
   *   2. Active sidebar thread attribute (`[data-app-action-sidebar-thread-active="true"]`),
   *      EXCLUDING temporary `local:client-new-thread:<uuid>` client placeholders!
   *   3. React fiber `conversationId` inside ANY visible `[data-transcript-key]` (works with multiple `<main>` elements & collapsed sidebar)
   *   4. Visible composer with 0 transcript turns -> honest New Empty Chat (`0%`)
   */
  function detectMainCodexRoute() {
    const pathRoute = parseLiveCodexPathname(location.pathname);
    if (pathRoute.threadId) {
      return { key: `thread:${pathRoute.threadId}`, threadId: pathRoute.threadId, isNewEmptyChat: false, source: 'pathname' };
    }
    try {
      const activeRow = document.querySelector('[data-app-action-sidebar-thread-active="true"]')
        || document.querySelector('[data-app-action-sidebar-thread-selected="true"]');
      if (activeRow) {
        const rawId = String(activeRow.getAttribute('data-app-action-sidebar-thread-id') || '');
        const isTempClientId = /client-new-thread/i.test(rawId);
        const rowTitle = String(activeRow.getAttribute('data-app-action-sidebar-thread-title') || '');
        if (!isTempClientId) {
          const m = rawId.match(CODEX_UUID_RE);
          if (m) {
            const tid = m[1].toLowerCase();
            return {
              key: `thread:${tid}`,
              threadId: tid,
              isNewEmptyChat: false,
              title: rowTitle,
              source: 'sidebar-dom',
            };
          }
        }
        // Sidebar row still carries a temporary `local:client-new-thread:<uuid>` placeholder:
        // resolve the real persisted `conversationId` from the visible transcript's React fiber!
        const fiber = extractCodexFiberThread();
        if (fiber.tid) {
          return { key: `thread:${fiber.tid}`, threadId: fiber.tid, isNewEmptyChat: false, title: rowTitle, source: 'react-fiber' };
        }
        if (fiber.hasVisibleTranscript) {
          return { key: `title:${rowTitle}`, threadId: '', isNewEmptyChat: false, title: rowTitle, source: 'sidebar-temp-active' };
        }
      }
      const fiber = extractCodexFiberThread();
      if (fiber.tid) {
        return { key: `thread:${fiber.tid}`, threadId: fiber.tid, isNewEmptyChat: false, source: 'react-fiber' };
      }
      if (fiber.hasVisibleTranscript) {
        return { key: `title:${document.title || ''}`, threadId: '', isNewEmptyChat: false, source: 'visible-transcript' };
      }
      const hasVisibleComposer = [...document.querySelectorAll('main')].some((m) => (
        isVisibleElement(m)
        && m.getBoundingClientRect().width > 200
        && Boolean(m.querySelector('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea'))
      ));
      if (hasVisibleComposer) {
        return { key: 'new-empty', threadId: '', isNewEmptyChat: true, source: 'empty-main' };
      }
    } catch {}
    if (pathRoute.isNewEmptyChat) {
      return { key: 'new-empty', threadId: '', isNewEmptyChat: true, source: 'pathname-new' };
    }
    return { key: `title:${document.title || ''}`, threadId: '', isNewEmptyChat: false, source: 'unknown' };
  }

  function detectLiveCodexRoute(preferredPane) {
    if (visibleSidePane(preferredPane)) return sidePaneInfo(preferredPane);
    const split = [...document.querySelectorAll(CODEX_SIDE_PANE)].some(visibleSidePane);
    const main = detectMainCodexRoute();
    if (main.threadId && !main.title) {
      const row = document.querySelector('[data-app-action-sidebar-thread-active="true"]');
      if (codexRealId(row?.getAttribute('data-app-action-sidebar-thread-id')) === main.threadId) {
        main.title = row.getAttribute('data-app-action-sidebar-thread-title') || '';
      }
    }
    return { ...main, split, isSideChat: false };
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
    const mountEpoch = (globalScope.__crossmemCodexMountEpoch = (Number(globalScope.__crossmemCodexMountEpoch) || 0) + 1);
    if (typeof globalScope.__crossmemCodexTopbarCleanup === 'function') {
      try { globalScope.__crossmemCodexTopbarCleanup(); } catch {}
    }
    // Always purge any stale CrossMem host elements left over from an earlier daemon/version reload
    for (const sel of [
      '#crossmem-codex-topbar-host', '[data-crossmem-topbar]',
      '#crossmem-codex-composer-quota-host', '[data-crossmem-composer-quota]',
      '#crossmem-codex-bm-stage-host', '[data-crossmem-bm-stage]',
      '#crossmem-codex-popover-host', '[data-crossmem-popover]',
    ]) {
      try { document.querySelectorAll(sel).forEach((el) => el.remove()); } catch {}
    }

    const hostSource = opts.hostSource || 'codex';
    const managedSlots = Boolean(opts.managedSlots);
    // Moving focus to the CrossMem toolbar must not select the parent composer.
    let selectedSidePane = document.activeElement?.closest(CODEX_SIDE_PANE) || null;
    function currentRoute() {
      if (hostSource === 'opencode') return detectLiveOpenCodeRoute();
      if (selectedSidePane && !visibleSidePane(selectedSidePane)) {
        // The shell can replace the loading panel instead of renaming it.
        const wasLoading = selectedSidePane.getAttribute('data-tab-id')?.startsWith('sidechat-loading:');
        const replacements = wasLoading ? [...document.querySelectorAll(CODEX_SIDE_PANE)].filter(visibleSidePane) : [];
        selectedSidePane = replacements.length === 1 ? replacements[0] : null;
      }
      return detectLiveCodexRoute(selectedSidePane);
    }
    function liveIdentity(route, sampleIndicator = true) {
      if (hostSource !== 'codex') return null;
      return {
        sessionUid: route.threadId ? 'codex:' + route.threadId : '',
        title: route.title || '', split: !!route.split, isSideChat: !!route.isSideChat,
        nativeUsage: route.isSideChat && route.threadId && sampleIndicator ? sideIndicatorUsage(selectedSidePane) : null,
      };
    }
    // Codex Desktop already ships 65+ native UI languages; keep header ultra-clean (4 controls: Search, Memory, Context %, Info)
    // and auto-sync CrossMem language with Codex's active UI locale.
    const showLangPill = Boolean(opts.showLangPill);
    let popoverOpen = false;
    let activeSubPop = ''; // '' | 'bookmarks' | 'quota'
    let langMenuOpen = false;
    let lastNativeLocale = '';
    let activeAnchorEl = null;
    const bmFlags = new Map();
    let bmEpoch = 0;
    let bmDisposed = false;
    let liveQuota = null;
    let chatSwitching = false;
    let chatSwitchSafetyTimer = null;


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
        navSettings: 'Settings',
        langMenuTitle: 'Language',
      },
    };

    // 1. Build Topbar Shadow Host (MUST explicitly override Codex toolbar's `pointer-events: none` + `drag`!)
    const barHost = document.createElement('div');
    barHost.id = 'crossmem-codex-topbar-host';
    barHost.className = 'no-drag pointer-events-auto';
    barHost.setAttribute('data-crossmem-topbar', '1');
    const BAR_INLINE_STYLE = 'pointer-events:auto !important;-webkit-app-region:no-drag !important;app-region:no-drag !important;';
    barHost.style.cssText = BAR_INLINE_STYLE;
    const barShadow = barHost.attachShadow({ mode: 'open' });
    const barStyle = document.createElement('style');
    barStyle.textContent = BAR_STYLES + (globalScope.crossmemBookmarkTheme || '');
    const strip = document.createElement('div');
    strip.className = 'cm-strip';
    strip.setAttribute('role', 'toolbar');
    strip.setAttribute('aria-label', 'CrossMem');

    const { controls, btnSearch, btnChr, btnBm, btnCtx, btnInfo, chrCountEl, bmCountEl, ctxPanes } = desktop.createButtons();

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

    langBox.style.display = showLangPill ? '' : 'none';
    strip.append(...controls, langBox, sep);
    barShadow.append(barStyle, strip);

    // 1b. Build 1-in-1 AntiGravity Composer Quota HUD (mounts in bottom composer next to model selector!)
    const composerQuotaHost = document.createElement('span');
    composerQuotaHost.id = 'crossmem-codex-composer-quota-host';
    composerQuotaHost.className = 'no-drag pointer-events-auto';
    composerQuotaHost.setAttribute('data-crossmem-composer-quota', '1');
    composerQuotaHost.style.cssText = 'pointer-events:auto !important;-webkit-app-region:no-drag !important;';
    let quotaAnchor = null, quotaLayout = null, quotaFrame = 0;
    const quotaResize = hostSource === 'codex' && typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
        if (bmDisposed || quotaFrame) return;
        quotaFrame = requestAnimationFrame(() => {
          quotaFrame = 0;
          if (!bmDisposed) ensureComposerQuotaMounted();
        });
      }) : null;
    const composerQuotaShadow = composerQuotaHost.attachShadow({ mode: 'open' });
    const composerQuotaStyle = document.createElement('style');
    composerQuotaStyle.textContent = COMPOSER_QUOTA_STYLES;
    const btnQuota = document.createElement('button');
    btnQuota.type = 'button';
    btnQuota.className = 'cm-cq-btn hidden';
    btnQuota.setAttribute('data-cm-btn', 'quota');

    composerQuotaShadow.append(composerQuotaStyle, btnQuota);

    // 1c. Build Floating Per-Message Inline Bookmark Stage (1-in-1 AntiGravity Features: hover any chat message!)
    const bmStageHost = document.createElement('div');
    bmStageHost.id = 'crossmem-codex-bm-stage-host';
    bmStageHost.setAttribute('data-crossmem-bm-stage', '1');
    const bmStageShadow = bmStageHost.attachShadow({ mode: 'open' });
    const bmStageStyle = document.createElement('style');
    bmStageStyle.textContent = INLINE_BM_STAGE_STYLES + (globalScope.crossmemBookmarkTheme || '');
    const bmBadgesLayer = document.createElement('div');
    bmBadgesLayer.style.cssText = 'position:relative;width:100%;height:100%;pointer-events:none;';
    bmStageShadow.append(bmStageStyle, bmBadgesLayer);

    // 2. Build Overlay Shadow Host (Floating Popover + Bookmarks/Quota Sub-popovers + 12-Lang Dropdown)
    const popHost = document.createElement('div');
    popHost.id = 'crossmem-codex-popover-host';
    popHost.setAttribute('data-crossmem-popover', '1');
    const popShadow = popHost.attachShadow({ mode: 'open' });
    const popShellStyle = document.createElement('style');
    popShellStyle.textContent = POPOVER_SHELL_STYLES + (globalScope.crossmemBookmarkCss || '');

    const popCard = document.createElement('div');
    popCard.className = 'cm-pop-card';
    popCard.setAttribute('role', 'dialog');
    popCard.setAttribute('aria-label', 'CrossMem');
    const popInner = document.createElement('div');
    popInner.className = 'cm-pop-inner';
    popCard.appendChild(popInner);

    const subPop = document.createElement('div');
    subPop.className = 'cm-subpop';
    subPop.setAttribute('role', 'dialog');
    // Quota refreshes replace all their children. Keep the bookmark draft mounted separately.
    const quotaPop = subPop.cloneNode(false);

    const langPop = document.createElement('div');
    langPop.className = 'cm-lang-pop';
    langPop.setAttribute('role', 'menu');

    // One-time usage-driven GitHub Star prompt floating cleanly in bottom-right of Codex / OpenCode Desktop
    const starToastEl = document.createElement('div');
    starToastEl.className = 'cm-codex-star-toast';
    starToastEl.setAttribute('role', 'dialog');
    starToastEl.setAttribute('data-cm-codex-star-toast', '1');
    const cstHead = document.createElement('div');
    cstHead.className = 'cm-cst-head';
    const cstTitle = document.createElement('span');
    cstTitle.className = 'cm-cst-title';
    const cstTitleTxt = document.createElement('span');
    cstTitle.append(
      (() => { const sp = document.createElement('span'); sp.style.color = '#fbbf24'; sp.textContent = '★'; return sp; })(),
      cstTitleTxt,
    );
    const cstX = document.createElement('button');
    cstX.type = 'button';
    cstX.className = 'cm-cst-x';
    cstX.setAttribute('aria-label', 'Close');
    cstX.textContent = '✕';
    cstHead.append(cstTitle, cstX);
    const cstBody = document.createElement('div');
    cstBody.className = 'cm-cst-body';
    const cstActions = document.createElement('div');
    cstActions.className = 'cm-cst-actions';
    cstActions.style.flexWrap = 'wrap';
    const cstStarBothBtn = document.createElement('button');
    cstStarBothBtn.type = 'button';
    cstStarBothBtn.className = 'cm-cst-btn star';
    cstStarBothBtn.style.display = 'none';
    const cstStarBtn = document.createElement('button');
    cstStarBtn.type = 'button';
    cstStarBtn.className = 'cm-cst-btn star';
    const cstStarAgyBtn = document.createElement('button');
    cstStarAgyBtn.type = 'button';
    cstStarAgyBtn.className = 'cm-cst-btn';
    cstStarAgyBtn.style.display = 'none';
    const cstAlreadyBtn = document.createElement('button');
    cstAlreadyBtn.type = 'button';
    cstAlreadyBtn.className = 'cm-cst-btn';
    cstActions.append(cstStarBothBtn, cstStarBtn, cstStarAgyBtn, cstAlreadyBtn);
    starToastEl.append(cstHead, cstBody, cstActions);

    // Non-blocking first-run onboarding welcome card (shown once when CrossMem is not yet configured)
    const welcomeToastEl = document.createElement('div');
    welcomeToastEl.className = 'cm-codex-star-toast';
    welcomeToastEl.setAttribute('role', 'dialog');
    welcomeToastEl.setAttribute('data-cm-codex-welcome-toast', '1');
    welcomeToastEl.style.borderColor = 'rgba(52, 211, 153, 0.38)';
    const wltHead = document.createElement('div');
    wltHead.className = 'cm-cst-head';
    const wltTitle = document.createElement('span');
    wltTitle.className = 'cm-cst-title';
    const wltTitleTxt = document.createElement('span');
    wltTitle.append(
      (() => { const sp = document.createElement('span'); sp.style.color = '#34d399'; sp.textContent = '✦'; return sp; })(),
      wltTitleTxt,
    );
    const wltX = document.createElement('button');
    wltX.type = 'button';
    wltX.className = 'cm-cst-x';
    wltX.setAttribute('aria-label', 'Close');
    wltX.textContent = '✕';
    wltHead.append(wltTitle, wltX);
    const wltBody = document.createElement('div');
    wltBody.className = 'cm-cst-body';
    const wltActions = document.createElement('div');
    wltActions.className = 'cm-cst-actions';
    const wltStartBtn = document.createElement('button');
    wltStartBtn.type = 'button';
    wltStartBtn.className = 'cm-cst-btn star';
    wltStartBtn.style.borderColor = 'rgba(52, 211, 153, 0.48)';
    wltStartBtn.style.background = 'rgba(16, 185, 129, 0.16)';
    wltStartBtn.style.color = '#34d399';
    const wltLaterBtn = document.createElement('button');
    wltLaterBtn.type = 'button';
    wltLaterBtn.className = 'cm-cst-btn';
    wltActions.append(wltStartBtn, wltLaterBtn);
    welcomeToastEl.append(wltHead, wltBody, wltActions);

    const meterAlert = desktop.contextAlert(null, () => openOrToggleView('compact', btnCtx), false,
      hostSource === 'codex' ? uid => !chatSwitching && uid === lastSnap.sessionUid
        && compactGuard(uid) === 'idle' : null, btnCtx);
    const ctxAlertEl = meterAlert.el;

    popShadow.append(popShellStyle, popCard, subPop, quotaPop, langPop, starToastEl, welcomeToastEl, ctxAlertEl);

    const bookmarks = globalScope.createCrossmemBookmarkStore({
      adapter, source: hostSource,
      current: sid => !bmDisposed && sid === getActiveBookmarkSessionUid(),
      changed(key, item, pending) {
        const flag = bmFlags.get(key);
        if (flag) paintBookmarkFlag(flag, item, pending);
        syncBookmarkUi();
      },
      onError(code, kind) {
        if (kind !== 'read' || activeSubPop === 'bookmarks') bp.error(code);
      },
    });
    const bp = globalScope.createCrossmemBookmarks({
      store: bookmarks, container: subPop, lang: () => lastSnap.lang, onClose: closeSubPop,
      onJump(item) {
        if (item.scope !== getActiveBookmarkSessionUid() || !scrollToCodexBookmark(item, selectedSidePane)) return false;
        closeSubPop();
        return true;
      },
      capture: () => bookmarkMessageData(captureActiveViewportMessage(selectedSidePane)),
    });

    function syncTheme() {
      const th = detectCodexTheme();
      barHost.setAttribute('data-theme', th);
      composerQuotaHost.setAttribute('data-theme', th);
      bmStageHost.setAttribute('data-theme', th);
      popHost.setAttribute('data-theme', th);
      popInner.setAttribute('data-theme', th);
    }
    syncTheme();

    function positionCard(anchorEl, cardEl, preferredWidth = 560) {
      if (cardEl === popCard) {
        if (lastSnap.view === 'context') preferredWidth = 420;
        cardEl.style.width = `min(${preferredWidth}px, calc(100vw - 24px))`;
      }
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const pad = 12;
      const w = Math.min(preferredWidth, vw - pad * 2);
      const r = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
        ? anchorEl.getBoundingClientRect()
        : { top: 6, bottom: 38, left: vw - w - pad, right: vw - pad, width: 32 };
      let left = Math.round(r.right - w);
      if (left < pad) left = pad;
      if (left + w > vw - pad) left = Math.max(pad, vw - w - pad);
      cardEl.style.left = `${left}px`;
      // Anchors in the lower half (like the bottom composer Quota HUD) open cleanly ABOVE the trigger!
      if (r.top > vh * 0.55) {
        const bottomPx = Math.max(pad, Math.round(vh - r.top + 8));
        cardEl.style.top = 'auto';
        cardEl.style.bottom = `${bottomPx}px`;
        cardEl.style.maxHeight = `${Math.max(200, Math.round(r.top - pad - 16))}px`;
      } else {
        const top = Math.min(Math.max(40, Math.round(r.bottom + 8)), Math.max(40, vh - 220));
        cardEl.style.bottom = 'auto';
        cardEl.style.top = `${top}px`;
        cardEl.style.maxHeight = `${Math.max(240, vh - top - 16)}px`;
      }
      if (cardEl === popCard) {
        // Leave room for the popover frame and padding. Only the thesis list scrolls.
        cardEl.style.setProperty('--cm-compact-height', `calc(${cardEl.style.maxHeight} - 20px)`);
      }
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

    function applyCodexChatWidth(widthKey) {
      const id = 'crossmem-codex-width-override';
      let st = document.getElementById(id);
      const map = { wide: '960px', wider: '1200px', full: 'min(100%, 100vw - 64px)' };
      const val = map[widthKey];
      if (!val) {
        if (st) { try { st.remove(); } catch {} }
        return;
      }
      if (!st) {
        st = document.createElement('style');
        st.id = id;
        (document.head || document.documentElement).appendChild(st);
      }
      st.textContent = `
        [class*="transcriptContent"], [class*="containTurnInlineSize"], .thread-scroll-container [style*="--thread-content-max-width"] {
          --thread-content-max-width: ${val} !important;
          max-width: ${val} !important;
        }
        [class*="ComposerLayoutRoot"], [class*="FooterInput"] {
          max-width: ${val} !important;
        }
      `;
    }

    let welcomeDismissedLocal = false;
    function updateHeaderButtons() {
      const s = lastSnap;
      const lbl = s.labels || {};
      const up = s.uiPrefs || {};
      const mod = s.modules || {};

      // Explicit MCP + Web UI Only mode: hide all IDE overlay widgets cleanly while leaving MCP + 127.0.0.1:39229 live!
      if (up.overlayEnabled === false) {
        barHost.style.display = 'none';
        btnQuota.className = 'cm-cq-btn hidden';
        ensureComposerQuotaMounted();
        bmStageHost.style.display = 'none';
        try { ctxAlertEl.classList.remove('open'); welcomeToastEl.classList.remove('open'); } catch {}
        return;
      }
      barHost.style.display = '';

      // Apply live Chat & Module visibility toggles 1-in-1 with AntiGravity Features!
      btnSearch.style.display = up.showSearchButton !== false && mod.smartSearch !== false ? '' : 'none';
      btnChr.style.display = up.showMemoryButton !== false && mod.projectMemoryEnabled !== false ? '' : 'none';
      btnBm.style.display = up.showBookmarksButton !== false ? '' : 'none';
      btnCtx.style.display = (up.showContextButton !== false && up.ctxEnabled !== false && up.ctxTopbarIndicator !== false) ? '' : 'none';
      desktop.paintPane(ctxPanes, s.hasChatSplit, s.isSideChat);
      langBox.style.display = (up.showLangPill ?? showLangPill) ? '' : 'none';
      applyCodexChatWidth(up.chatWidth || 'default');
      if (up.bookmarksEnabled === false) {
        bmStageHost.style.display = 'none';
      }

      const isRu = s.lang === 'ru' || s.lang === 'uk';
      const isSwitching = chatSwitching || Boolean(s.switchingChat);

      btnSearch.title = lbl.navSearch || 'Search';
      btnSearch.setAttribute('aria-label', btnSearch.title);
      btnSearch.setAttribute('aria-pressed', String(popoverOpen && s.view === 'search'));

      if (isSwitching) {
        btnChr.className = 'cm-chr is-loading';
        btnChr.title = isRu ? 'Обновление памяти чата…' : 'Updating chat memory…';
        btnChr.setAttribute('aria-label', btnChr.title);
        btnChr.setAttribute('aria-pressed', String(popoverOpen && s.view === 'chronicle'));
        chrCountEl.style.display = '';
        chrCountEl.textContent = '…';

        btnBm.className = 'cm-bm is-loading';
        btnBm.title = isRu ? 'Обновление закладок…' : 'Updating bookmarks…';
        btnBm.setAttribute('aria-label', btnBm.title);
        btnBm.setAttribute('aria-pressed', String(activeSubPop === 'bookmarks'));
        bmCountEl.textContent = '';
        bmCountEl.style.display = 'none';

        desktop.paintMeter(btnCtx, { loading:true, title:isRu ? 'Загрузка контекста чата…' : 'Loading chat context…' });
        btnCtx.setAttribute('aria-pressed', String(popoverOpen && (s.view === 'context' || s.view === 'compact')));
        bmStageHost.style.display = 'none';
      } else {
        const chrPending = Boolean(s.chronicleLoading && !s.hasChronicle);
        if (chrPending) {
          btnChr.className = 'cm-chr is-loading';
          btnChr.title = isRu ? 'Загрузка памяти проекта…' : 'Loading project memory…';
          btnChr.setAttribute('aria-label', btnChr.title);
          btnChr.setAttribute('aria-pressed', String(popoverOpen && s.view === 'chronicle'));
          chrCountEl.textContent = '…';
        } else {
          const isBusy = Boolean(s.chronicleBusy);
          const setupNeeded = Boolean(s.setupPending && !s.awaitingMemoryReview);
          desktop.paintMemory(btnChr, {
            count: s.focusCount,
            mode: s.chrModeCls,
            busy: isBusy,
            hookTs: s.lastHookInjectionTs,
            setupNeeded,
            setupLabel: lbl.setupShortBadge || (isRu ? 'Настроить' : 'Set up'),
          });
          const busyNote = isBusy ? (isRu ? ' · идёт разбор…' : ' · analyzing…') : '';
          const setupNote = setupNeeded ? ` · ${lbl.setupPending || (isRu ? 'Настройка не завершена' : 'Setup incomplete')}` : '';
          btnChr.title = `${lbl.navMemory || 'Project Memory'}${s.projLabel ? ` · ${s.projLabel}` : ''}${busyNote}${setupNote}`;
          btnChr.setAttribute('aria-label', btnChr.title);
          btnChr.setAttribute('aria-pressed', String(popoverOpen && s.view === 'chronicle'));

        }

        // Give the existing memory control a name until Codex has reviewed it.
        if (s.awaitingMemoryReview) {
          btnChr.className = 'cm-chr cm-permission';
          chrCountEl.style.display = '';
          chrCountEl.textContent = lbl.menuMemory;
          btnChr.title = [lbl.navMemory, lbl.autoConfirm].join(' · ');
          btnChr.setAttribute('aria-label', btnChr.title);
        }
        updateBookmarkCount();

        const pct = Math.max(0, Math.min(99, Number(s.ctxPct || 0)));
        desktop.paintMeter(btnCtx, {
          percent: pct, threshold: up.ctxAlertThreshold, unavailable: s.ctxUnavailable, analyzing: s.compactLoading,
          title: [s.hasChatSplit && (s.isSideChat ? lbl.sideChat : lbl.mainChat),
            s.activeTitle, s.compactLoading && lbl.scProgressTitle,
            s.ctxUnavailable ? lbl.noContext : (s.ctxTooltip || 'Context ' + pct + '%')].filter(Boolean).join(' · '),
        });
        btnCtx.setAttribute('aria-pressed', String(popoverOpen && (s.view === 'context' || s.view === 'compact')));
      }

      // Live Codex Quota HUD in bottom composer bar (1-in-1 AntiGravity 5h/1w dual-track bars!)
      const quotaVisible = up.overlayEnabled !== false && up.quotaEnabled !== false && mod.quotaEnabled !== false;
      const q = pickNewestQuota(liveQuota, controller.state?.overview?.quota);
      const ordered = quotaWindows(q);
      if (quotaVisible && q?.available && ordered.length) {

        btnQuota.className = 'cm-cq-btn';
        btnQuota.setAttribute('aria-pressed', String(activeSubPop === 'quota'));
        desktop.quotaPill(btnQuota, ordered);
        const hostTitle = hostSource === 'opencode'
          ? (isRu ? 'Лимиты OpenCode' : 'OpenCode limits')
          : (isRu ? 'Лимиты Codex' : 'Codex limits');
        btnQuota.title = [hostTitle, ...ordered.map(w => {
          const { name, left, reset } = desktop.quotaLabels(w, isRu);
          return [name, left, reset].filter(Boolean).join(' · ');
        })].join('\n');
        btnQuota.setAttribute('aria-label', btnQuota.title);
      } else {
        btnQuota.className = 'cm-cq-btn hidden';
      }
      ensureComposerQuotaMounted();

      btnInfo.title = [lbl.navSettings || 'Settings', s.setupPending && lbl.setupPending].filter(Boolean).join(' · ');
      btnInfo.classList.toggle('has-error', s.diagOverall === 'error');
      btnInfo.classList.toggle('has-update', Boolean(s.setupPending || s.hasUpdate));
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
      syncCtxAlertToast();
      syncWelcomeToast();
    }

    function closeSubPop() {
      activeSubPop = '';
      subPop.classList.remove('open');
      quotaPop.classList.remove('open');
      updateHeaderButtons();
    }

    function closePopover() {
      popoverOpen = false;
      popCard.classList.remove('open');
      closeSubPop();
      updateHeaderButtons();
    }

    function updateBookmarkCount() {
      desktop.paintBookmarks(btnBm, bookmarks.items.length, bp.label('title'), activeSubPop === 'bookmarks');
      btnBm.setAttribute('aria-pressed', String(activeSubPop === 'bookmarks'));
    }

    function bindBookmarks(scope) {
      ++bmEpoch;
      bp.reset();
      bookmarks.bind(scope);
      hoveredMsgEl = null;
      hoverTargets = [];
      boundScroller?.removeEventListener('scroll', scheduleInlineBmSync);
      boundScroller = null;
      bmFlags.clear();
      bmBadgesLayer.replaceChildren();
      bmStageHost.style.display = 'none';
    }

    function syncBookmarkUi() {
      if (bmDisposed) return;
      if (!chatSwitching && !lastSnap.switchingChat) updateBookmarkCount();
      if (activeSubPop === 'bookmarks') renderBookmarksSubPop();
      scheduleInlineBmSync();
    }

    function refreshBookmarks() {
      if (bmDisposed) return;
      const sid = getActiveBookmarkSessionUid();
      if (sid !== bookmarks.scope) {
        bindBookmarks(sid);
        if (activeSubPop === 'bookmarks') renderBookmarksSubPop();
      }
      return bookmarks.refresh();
    }

    function bookmarkMessageData(msg) {
      if (!msg || chatSwitching) return null;
      return {
        scope: bookmarks.scope, role: msg.role, turnIndex: msg.turnIndex,
        anchorText: msg.anchorText, projectKey: controller.state?.projectKey || '',
      };
    }

    let quotaChangeTimer;
    let readingQuota = false;
    let quotaQueued = false;
    function scheduleQuotaRefresh() {
      clearTimeout(quotaChangeTimer);
      quotaChangeTimer = setTimeout(() => { void refreshQuota(false); }, 1200);
    }
    async function refreshQuota(force = false) {
      if (bmDisposed || typeof adapter.getQuota !== 'function' || lastSnap.uiPrefs?.quotaEnabled === false
          || lastSnap.modules?.quotaEnabled === false || lastSnap.uiPrefs?.overlayEnabled === false) return;
      if (readingQuota) { quotaQueued = true; return; }
      const sessionUid = controller.state.sessionUid || '';
      const scope = bmEpoch;
      readingQuota = true;
      try {
        const res = await adapter.getQuota({ source: hostSource, sessionUid, force });
        if (bmDisposed || scope !== bmEpoch || sessionUid !== controller.state.sessionUid) return;
        if (res?.available) liveQuota = res;
        updateHeaderButtons();
        if (activeSubPop === 'quota') renderQuotaSubPop();
      } catch {} finally {
        readingQuota = false;
        if (quotaQueued) { quotaQueued = false; void refreshQuota(activeSubPop === 'quota'); }
      }
    }

    function renderBookmarksSubPop() {
      const { scope, items, loaded } = bookmarks;
      const loading = chatSwitching || lastSnap.switchingChat || !loaded;
      const messages = !loading && items.length ? collectCodexChatMessages(selectedSidePane).items : [];
      bp.render({
        scope, loading,
        empty: scope ? undefined : (/^(ru|uk)$/.test(lastSnap.lang)
          ? 'Откройте диалог с сообщениями, чтобы сохранять закладки.'
          : 'Open a chat with messages to save bookmarks.'),
        items: loading ? [] : items.map(item => ({
          ...item, preview: cleanCodexMsgText(item.anchorText), orphan: !bookmarkMessage(item, messages),
        })),
      });
    }

    function pickNewestQuota(a, b) {
      if (!a?.available) return b?.available ? b : (a || b || null);
      if (!b?.available) return a;
      const ta = Date.parse(a.updatedAt || '') || 0;
      const tb = Date.parse(b.updatedAt || '') || 0;
      return tb > ta ? b : a;
    }

    function quotaWindows(q) {
      // Aliases only exist for 5h and weekly. Never drop a reported daily,
      // monthly or custom window when it is paired with a familiar one.
      const windows = Array.isArray(q?.windows) && q.windows.length ? q.windows : [q?.fiveHour, q?.weekly];
      return windows.filter(Boolean).sort((a,b) => (a.windowMinutes || Infinity) - (b.windowMinutes || Infinity));
    }

    function renderQuotaSubPop() {
      const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      const q = pickNewestQuota(liveQuota, controller.state?.overview?.quota);
      const isOc = hostSource === 'opencode';
      const hint = isOc && q?.limitMode === 'context_limit'
        ? (isRu ? 'Провайдер передаёт только размер контекста.' : 'The provider only reports context usage.') : '';
      const plan = String(q?.planType || '').trim();
      desktop.quotaPanel(quotaPop, {
        title: isOc ? (isRu ? 'Лимиты OpenCode' : 'OpenCode limits') : (isRu ? 'Лимиты Codex' : 'Codex limits'),
        badge: plan.toLowerCase() === hostSource ? '' : plan.slice(0,26).toUpperCase(), isRu, hint,
        groups: [{ windows:quotaWindows(q) }],
        refresh: { label: isRu ? 'Обновить' : 'Refresh', run:() => refreshQuota(true) },
        close: { label: lastSnap.labels?.close || 'Close', run: closeSubPop },
      });
    }

    function toggleSubPop(kind, anchorEl) {
      langMenuOpen = false;
      langPop.classList.remove('open');
      if (popoverOpen) { popoverOpen = false; popCard.classList.remove('open'); }
      if (activeSubPop === kind) {
        closeSubPop();
        return;
      }
      activeSubPop = kind;
      activeAnchorEl = anchorEl || strip;
      syncTheme();
      if (kind === 'bookmarks') {
        renderBookmarksSubPop();
        void refreshBookmarks();
      } else if (kind === 'quota') {
        renderQuotaSubPop();
        void refreshQuota(true);
      }
      const isBookmark = kind === 'bookmarks';
      positionCard(activeAnchorEl, isBookmark ? subPop : quotaPop, isBookmark ? 360 : 390);
      subPop.classList.toggle('open', isBookmark);
      quotaPop.classList.toggle('open', !isBookmark);
      updateHeaderButtons();
    }

    function openOrToggleView(view, anchorEl, viewOpts = null) {
      langMenuOpen = false;
      langPop.classList.remove('open');
      if (activeSubPop) closeSubPop();
      if (!viewOpts?.forceOpen && popoverOpen && lastSnap.view === view) {
        closePopover();
        return;
      }
      popoverOpen = true;
      activeAnchorEl = anchorEl || strip;
      syncTheme();
      controller.setView(view, view === 'settings'
        ? { settingsTab: lastSnap.defaultSettingsTab || 'memory', ...(viewOpts || {}) }
        : { fromContext: view === 'compact' && anchorEl === btnCtx && !viewOpts?.fromSlashCommand, ...(viewOpts || {}) });
      positionCard(activeAnchorEl, popCard, 560);
      popCard.classList.add('open');
      updateHeaderButtons();
    }

    // 3. Mount Unified CrossMem UI inside the floating Shadow-DOM popover
    //    with native Codex composer integration for Smart /compact & New-Chat Handoff!
    // Keep hook review renderer-local for both CDP and Codex++. A renderer callback
    // must never be serialized or made callable as a daemon command.
    const hookReview = hostSource === 'codex' ? createCodexHookReview() : null;
    function compactGuard(expectedUid) {
      if (hostSource !== 'codex') return 'unsupported';
      const route = currentRoute();
      if (expectedUid && expectedUid !== 'codex:' + route.threadId) return 'unknown';
      const pane = route.isSideChat ? selectedSidePane : null;
      const editor = compactEditor(pane);
      if (expectedUid && (!editor || editor.matches(':disabled,[aria-disabled="true"],[contenteditable="false"]'))) return 'unknown';
      const response = nativeResponseInProgress(editor, pane, route.threadId);
      if (response === true) return 'responding';
      if (compactComposerBusy(editor, route.threadId, pane, response)) return 'busy-control';
      return response === false ? 'idle' : 'unknown';
    }
    const wrappedAdapter = {
      ...adapter,
      openHiddenTool(tool) {
        if (tool === 'bookmarks') toggleSubPop('bookmarks', btnInfo);
        else if (['search','chronicle','context'].includes(tool)) openOrToggleView(tool, btnInfo);
        else return {ok:false};
        return {ok:true};
      },
      compactDelivery: hostSource === 'codex' ? 'native' : hostSource === 'opencode' ? 'checkpoint' : 'draft',
      isChatBusy(uid) {
        const status = compactGuard(uid);
        return status === 'idle' ? false : status === 'responding' || status === 'busy-control' ? true : undefined;
      },
      compactInputIssue(uid) {
        const route = currentRoute();
        if (hostSource !== 'codex' || uid !== 'codex:' + route.threadId) return '';
        const editor = compactEditor(route.isSideChat ? selectedSidePane : null);
        return editor ? compactInputIssueFor(editor) : '';
      },
      openCodexHookReview: hookReview ? async ({ onReturn, refreshHooks } = {}) => {
        if (!popoverOpen || globalScope.__crossmemCodexMountEpoch !== mountEpoch) return false;
        const anchor = activeAnchorEl;
        return hookReview.open({
          onReturn,
          refreshHooks,
          onLeave: closePopover,
          onRestore: () => {
            if (popoverOpen || activeSubPop || globalScope.__crossmemCodexMountEpoch !== mountEpoch) return;
            // Keep the mounted view and its scroll position, including the setup wizard.
            popoverOpen = true;
            activeAnchorEl = anchor?.isConnected ? anchor : btnInfo;
            positionCard(activeAnchorEl, popCard, 560);
            popCard.classList.add('open');
            updateHeaderButtons();
          },
        });
      } : undefined,
      async sendToChat(promptText, meta = {}) {
        const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
        const txt = String(promptText || '').trim();
        if (!txt) return { ok: false, message: isRu ? 'Пустая инструкция сжатия.' : 'Empty compact prompt.' };

        if (hostSource === 'codex') {
          const route = currentRoute();
          const target = meta.sessionUid || lastSnap.sessionUid;
          const pane = route.isSideChat ? selectedSidePane : null;
          const editor = compactEditor(pane);
          const sameChat = () => !bmDisposed && !chatSwitching && !!route.threadId && target === 'codex:' + route.threadId
            && currentRoute().key === route.key && (!pane || pane === selectedSidePane);
          const isCurrent = () => sameChat() && !!editor && compactEditor(pane) === editor;
          const changed = { ok: false, triggered: false, message: isRu
            ? 'Не удалось подтвердить активный чат. Проверьте состояние чата в Codex.'
            : 'Could not verify the active chat. Check its status in Codex.' };
          if (!isCurrent()) return changed;
          if (compactComposerBusy(editor, route.threadId)) return { ok: false, busy: true, triggered: false };
          const inputIssue = compactInputIssueFor(editor);
          if (inputIssue) return { ok: false, triggered: false, inputIssue };
          const res = await triggerNativeCodexCompact(editor, route.threadId, isCurrent);
          if (!sameChat()) return changed;
          if (!res.triggered) return { ok: false, ...res };
          if (popoverOpen && lastSnap.view === 'compact') closePopover();
          return {
            ok: true,
            ...res,
            message: isRu ? 'Команда /compact передана Codex.' : 'Sent /compact to Codex.',
          };
        }

        // No reliable OpenCode turn signal. Do not touch a live composer.
        await navigator.clipboard.writeText(txt);
        return { ok: true, message: isRu ? 'Инструкция /compact скопирована.' : '/compact copied.' };
      },
      async moveToNewChat(handoffText) {
        const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
        const txt = String(handoffText || '').trim();
        if (!txt) return { ok: false, message: isRu ? 'Пустой конспект.' : 'Empty handoff brief.' };
        const origin = currentRoute();
        const uid = lastSnap.sessionUid;
        await navigator.clipboard.writeText(txt);
        // A brand new thread has no verifiable ID or idle signal. Leave its
        // composer untouched. Never paste into the previous editor on a delay.
        if (bmDisposed || chatSwitching || !uid || origin.key !== currentRoute().key || compactGuard(uid) !== 'idle') {
          return { ok: true, inserted: false, message: isRu ? 'Конспект скопирован.' : 'Handoff copied.' };
        }
        const newChatRe = /^(?:Новый чат|Новая тема|Новый поток|New chat|New thread)$/i;
        const newChatBtn = [...document.querySelectorAll('button, a')].find((b) => {
          if (!isVisibleElement(b) || b.closest('[data-transcript-key], [role="dialog"],[aria-disabled="true"],:disabled')) return false;
          const candidates = [b.textContent, b.getAttribute?.('aria-label'), b.getAttribute?.('title')];
          return candidates.some((c) => newChatRe.test(String(c || '').trim()));
        });
        if (newChatBtn) {
          closePopover();
          try { newChatBtn.click(); } catch {}
        }
        return {
          ok: true,
          inserted: false,
          message: isRu ? 'Конспект скопирован. Вставьте его в новый чат.' : 'Handoff copied. Paste it in the new chat.',
        };
      },
    };

    function syncCtxAlertToast() {
      const s = lastSnap || {};
      const up = s.uiPrefs || {};
      meterAlert.update({
        uid:s.sessionUid, threshold: Number(up.ctxAlertThreshold || 80), pct:s.ctxPct,
        used:s.ctxTokensUsed, limit:s.ctxLimit, labels:s.labels,
        enabled:up.overlayEnabled !== false && up.ctxEnabled !== false && up.ctxAutoAlert !== false
          && s.modules?.smartCompactEnabled !== false && s.compactConfigured && !s.compactLoading
          && !popoverOpen && !activeSubPop && !langMenuOpen,
        available:!chatSwitching && !s.switchingChat && !s.isNewEmptyChat && !s.ctxUnavailable,
      });
    }

    const dismissWelcomeToast = (deferWizard = true) => {
      welcomeDismissedLocal = true;
      welcomeToastEl.classList.remove('open');
      if (typeof wrappedAdapter.saveUiPrefs === 'function') {
        void Promise.resolve(wrappedAdapter.saveUiPrefs({
          targetIde: hostSource,
          welcomeDismissed: true,
          ...(deferWizard ? { wizardDeferred: true } : {}),
        })).catch(() => {});
      }
    };
    function syncWelcomeToast() {
      const show = !welcomeDismissedLocal
        && Boolean(lastSnap?.welcomeDue)
        && !lastSnap?.starPromptDue
        && !popoverOpen
        && !activeSubPop
        && lastSnap?.uiPrefs?.overlayEnabled !== false;
      if (!show) {
        welcomeToastEl.classList.remove('open');
        return;
      }
      const lbl = lastSnap.labels || {};
      wltTitleTxt.textContent = lbl.welcomeTitle || 'Welcome to CrossMem';
      wltBody.textContent = lbl.welcomeBody || 'Local EmbeddingGemma 2 semantic search is preparing in the background. Connect a free Gemini API key or IDE CLI for automatic Project Memory.';
      wltStartBtn.textContent = lbl.welcomeStartBtn || 'Set up (30s)';
      wltLaterBtn.textContent = lbl.later || (lastSnap.lang === 'ru' ? 'Позже' : 'Later');
      wltX.setAttribute('aria-label', lbl.close || (lastSnap.lang === 'ru' ? 'Закрыть' : 'Close'));
      welcomeToastEl.classList.add('open');
    };
    wltX.addEventListener('click', (e) => { e.stopPropagation(); dismissWelcomeToast(true); });
    wltLaterBtn.addEventListener('click', (e) => { e.stopPropagation(); dismissWelcomeToast(true); });
    wltStartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissWelcomeToast(false);
      openOrToggleView('wizard', btnChr, { forceOpen: true });
    });

    const syncStarToast = () => {
      const due = Boolean(lastSnap?.starPromptDue) && lastSnap?.uiPrefs?.overlayEnabled !== false;
      if (!due) {
        starToastEl.classList.remove('open');
        return;
      }
      welcomeToastEl.classList.remove('open');
      const lbl = lastSnap.labels || {};
      const both = Boolean(lastSnap.starBothRepos);
      cstTitleTxt.textContent = lbl.starToastTitle || 'Enjoying CrossMem?';
      cstBody.textContent = lbl.starToastBody || 'If shared cross-IDE memory saves you time, a quick GitHub Star helps keep this open-source tool growing!';
      if (both) {
        cstStarBothBtn.style.display = '';
        cstStarBothBtn.textContent = `★ ${lbl.starBothBtn || 'Star both projects'}`;
        cstStarBtn.className = 'cm-cst-btn';
        cstStarBtn.textContent = '★ CrossMem';
        cstStarAgyBtn.style.display = '';
        cstStarAgyBtn.textContent = '★ AntiGravity Features';
      } else {
        cstStarBothBtn.style.display = 'none';
        cstStarAgyBtn.style.display = 'none';
        cstStarBtn.className = 'cm-cst-btn star';
        cstStarBtn.textContent = `★ ${lbl.starCta || 'Star on GitHub'}`;
      }
      cstAlreadyBtn.textContent = `✓ ${lbl.starAlready || 'Already starred'}`;
      cstX.setAttribute('aria-label', lbl.close || (lastSnap.lang === 'ru' ? 'Закрыть' : 'Close'));
      starToastEl.classList.add('open');
    };
    cstX.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: false, showThanks: false }); });
    cstStarBothBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: true, openBoth: true, showThanks: true }); });
    cstStarBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: true, repoUrl: 'https://github.com/WiseYaroslav28/crossmem', showThanks: true }); });
    cstStarAgyBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: true, repoUrl: 'https://github.com/WiseYaroslav28/antigravity-features-v2', showThanks: true }); });
    cstAlreadyBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: false, showThanks: true }); });

    const controller = globalScope.mountCrossmemUnifiedUi(wrappedAdapter, {
      root: popInner,
      styleRoot: popShadow,
      hideTopbar: true,
      hostSource,
      allowSessionPicker: false,
      initialTab: 'chronicle',
      onClose: closePopover,
      onCompactReady: () => {
        if (popoverOpen || activeSubPop || langMenuOpen || chatSwitching || lastSnap.view !== 'compact'
            || globalScope.__crossmemCodexMountEpoch !== mountEpoch) return;
        // The controller has already rendered the finished plan or the retry action.
        // Showing it must not call setView/compactAnalyze a second time.
        popoverOpen = true;
        activeAnchorEl = btnCtx;
        syncTheme();
        positionCard(activeAnchorEl, popCard);
        popCard.scrollTop = 0;
        popCard.classList.add('open');
        updateHeaderButtons();
      },
      onStateSync: (snap) => {
        const changed = lastSnap.view !== snap.view;
        const bookmarkUiChanged = lastSnap.lang !== snap.lang
          || lastSnap.uiPrefs?.bookmarksEnabled !== snap.uiPrefs?.bookmarksEnabled
          || lastSnap.uiPrefs?.overlayEnabled !== snap.uiPrefs?.overlayEnabled;
        if (snap.sessionUid && snap.sessionUid === lastSnap.sessionUid && !snap.switchingChat
            && !snap.ctxUnavailable && snap.ctxTokensUsed !== lastSnap.ctxTokensUsed) {
          scheduleQuotaRefresh();
        }
        lastSnap = snap;
        if (changed && popoverOpen) {
          popCard.scrollTop = 0;
          positionCard(activeAnchorEl, popCard);
        }
        const switched = chatSwitching && snap.switchingChat === false;
        if (switched) {
          chatSwitching = false;
          if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }
        }
        if (switched || (bookmarkUiChanged && bookmarks.scope)) syncBookmarkUi();
        updateHeaderButtons();
        syncStarToast();
        syncWelcomeToast();
      },
    });

    const topbarActions = globalScope.bindCrossmemTopbar({
      buttons: { search: btnSearch, chronicle: btnChr, bookmarks: btnBm, context: btnCtx, settings: btnInfo },
      handlers: {
        search: btn => openOrToggleView('search', btn),
        chronicle: btn => openOrToggleView('chronicle', btn),
        bookmarks: btn => toggleSubPop('bookmarks', btn),
        context: btn => { syncLiveRoute(); openOrToggleView('context', btn); },
        settings: btn => openOrToggleView('settings', btn),
      },
    });
    btnQuota.addEventListener('click', (e) => { e.stopPropagation(); toggleSubPop('quota', btnQuota); });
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

    // 3b. Floating per-message Bookmark Flags inside Codex chat (hover ANY message to bookmark 1-in-1!)
    let hoveredMsgEl = null;
    let hoverTargets = [];
    let bmSyncRaf = 0;
    let boundScroller = null;

    function getActiveBookmarkSessionUid() {
      const live = currentRoute();
      if (live.isNewEmptyChat) return '';
      if (live.threadId) return `${hostSource}:${live.threadId}`;
      const s = String(controller.state?.sessionUid || '').trim();
      return s;
    }

    // Locate native message action bar (Codex `.turn-action-controls` Copy/Branch/Like/Dislike row,
    // Codex user Copy/Edit row, or OpenCode bottom Copy row) so narrow layouts dock [🔖] right beside native actions.
    function findNativeMessageActionAnchor(msg, msgRect) {
      const el = msg?.el;
      if (!el || typeof el.querySelector !== 'function') return null;
      const isLayoutPresent = (node) => {
        if (!node || typeof node.getBoundingClientRect !== 'function') return false;
        const rr = node.getBoundingClientRect();
        if (rr.width <= 0 || rr.height <= 0) return false;
        try {
          const cs = getComputedStyle(node);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        } catch {}
        return true;
      };
      const collectActionButtons = (container) => {
        if (!container || typeof container.querySelectorAll !== 'function') return [];
        const out = [];
        for (const b of container.querySelectorAll('button, [role="button"]')) {
          if (!isLayoutPresent(b)) continue;
          const br = b.getBoundingClientRect();
          if (br.width >= 14 && br.width <= 120 && br.height >= 14 && br.height <= 40) {
            out.push(br);
          }
        }
        return out;
      };

      // 1. Codex Desktop Assistant native action row: `.turn-action-controls` (Copy / Branch / Thumbs Up / Thumbs Down)
      if (msg.role !== 'user') {
        const actionRow = el.querySelector('.turn-action-controls')
          || (el.nextElementSibling && el.nextElementSibling.matches?.('.turn-action-controls') ? el.nextElementSibling : null);
        if (actionRow && isLayoutPresent(actionRow)) {
          const rowRect = actionRow.getBoundingClientRect();
          const btnRects = collectActionButtons(actionRow);
          const lastRight = btnRects.length ? Math.max(...btnRects.map((x) => x.right)) : rowRect.left;
          const centerY = btnRects.length
            ? (Math.min(...btnRects.map((x) => x.top)) + Math.max(...btnRects.map((x) => x.bottom))) / 2
            : (rowRect.top + rowRect.bottom) / 2;
          return {
            side: 'after',
            rowRect,
            anchorX: btnRects.length ? lastRight + 6 : rowRect.left,
            centerY,
          };
        }
      }

      // 2. Codex User message Copy/Edit row OR OpenCode compact icon bar inside/right below msg.el
      const iconBtns = [];
      for (const b of el.querySelectorAll('button')) {
        if (!isLayoutPresent(b)) continue;
        if (b.closest('pre, code, table')) continue;
        const br = b.getBoundingClientRect();
        if (br.width >= 16 && br.width <= 42 && br.height >= 16 && br.height <= 42) {
          // Prefer buttons in the bottom action strip (near msgRect.bottom) or inline beside a compact user bubble
          if (br.bottom >= msgRect.bottom - 42 || (msg.role === 'user' && msgRect.height <= 88)) {
            iconBtns.push(br);
          }
        }
      }
      // OpenCode fallback: check immediate sibling right below msg.el (within 34px)
      if (!iconBtns.length && el.nextElementSibling && isLayoutPresent(el.nextElementSibling)) {
        const sibRect = el.nextElementSibling.getBoundingClientRect();
        if (sibRect.top >= msgRect.bottom - 4 && sibRect.top <= msgRect.bottom + 34 && sibRect.height <= 44) {
          for (const br of collectActionButtons(el.nextElementSibling)) {
            if (br.width <= 44 && br.height <= 40) iconBtns.push(br);
          }
        }
      }
      if (iconBtns.length) {
        // Cluster on the lowest horizontal row of icon buttons
        const maxBottom = Math.max(...iconBtns.map((x) => x.bottom));
        const rowBtns = iconBtns.filter((x) => Math.abs(x.bottom - maxBottom) <= 12);
        const minLeft = Math.min(...rowBtns.map((x) => x.left));
        const maxRight = Math.max(...rowBtns.map((x) => x.right));
        const minTop = Math.min(...rowBtns.map((x) => x.top));
        const centerY = (minTop + maxBottom) / 2;
        const rowRect = { left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, width: maxRight - minLeft, height: maxBottom - minTop };
        if (msg.role === 'user') {
          return { side: 'before', rowRect, anchorX: minLeft - 6, centerY };
        }
        return { side: 'after', rowRect, anchorX: maxRight + 6, centerY };
      }
      return null;
    }

    function computeCodexBookmarkPlacement(msg, r, vp, estBtnW, estBtnH) {
      const SCROLLBAR_PAD = 16;
      const safeRight = vp.right - SCROLLBAR_PAD;
      const rightGutter = safeRight - r.right;

      // Mode 1: Wide right gutter (>= btnW + 14px clear of scrollbar) -> sit completely outside message text
      if (rightGutter >= estBtnW + 14) {
        const relLeft = Math.max(6, Math.round(r.right - vp.left + 8));
        let relTop;
        if (r.height <= estBtnH + 14) {
          relTop = Math.round((r.top + r.bottom) / 2 - estBtnH / 2 - vp.top);
        } else if (r.height <= 320) {
          relTop = Math.round(r.top - vp.top + 6);
        } else {
          // Tall message: track softly near top of visible slice while staying inside message vertical span
          const absY = Math.max(r.top + 6, Math.min(vp.top + 10, r.bottom - estBtnH - 6));
          relTop = Math.round(absY - vp.top);
        }
        relTop = Math.max(4, Math.min(Math.round(vp.height - estBtnH - 4), relTop));
        return { left: relLeft, top: relTop, mode: 'gutter' };
      }

      // Mode 2: Tight right gutter -> dock inline in native Copy / Like / Dislike action row (NEVER clamp onto text!)
      const actionAnchor = findNativeMessageActionAnchor(msg, r);
      if (actionAnchor) {
        const relTop = Math.round(actionAnchor.centerY - estBtnH / 2 - vp.top);
        if (relTop >= 4 && relTop <= vp.height - estBtnH - 2) {
          const maxLeft = Math.max(8, Math.round(vp.width - SCROLLBAR_PAD - estBtnW - 6));
          let relLeft;
          if (actionAnchor.side === 'before') {
            relLeft = Math.round(actionAnchor.anchorX - estBtnW - vp.left);
            // If user row has no room on the left, place cleanly to the right of it if space exists
            if (relLeft < 8) {
              relLeft = Math.min(maxLeft, Math.round(actionAnchor.rowRect.right + 6 - vp.left));
            }
          } else {
            relLeft = Math.round(actionAnchor.anchorX - vp.left);
          }
          relLeft = Math.max(8, Math.min(maxLeft, relLeft));
          return { left: relLeft, top: relTop, mode: 'action-row' };
        }
      }

      // Mode 3: Below message (aligned left for assistant, right for user) ONLY if it fits without overlapping text
      const belowTop = Math.round(r.bottom - vp.top + 3);
      if (belowTop >= 4 && belowTop <= vp.height - estBtnH - 2) {
        if (msg.role === 'user') {
          const relRight = Math.max(SCROLLBAR_PAD + 4, Math.round(vp.right - r.right));
          return { right: relRight, top: belowTop, mode: 'below' };
        }
        const relLeft = Math.max(8, Math.min(Math.round(r.left - vp.left), Math.round(vp.width - SCROLLBAR_PAD - estBtnW - 6)));
        return { left: relLeft, top: belowTop, mode: 'below' };
      }

      // Mode 4: Tall message whose bottom/action bar is scrolled below viewport -> tuck cleanly above message if visible
      const aboveTop = Math.round(r.top - vp.top - estBtnH - 4);
      if (aboveTop >= 4 && aboveTop <= vp.height - estBtnH - 2) {
        const relRight = Math.max(SCROLLBAR_PAD + 4, Math.round(vp.right - r.right));
        return { right: relRight, top: aboveTop, mode: 'above' };
      }

      // Neither gutter nor top/bottom gap is visible in viewport -> skip rather than overlapping message text!
      return null;
    }

    function paintBookmarkFlag(btn, item, pending) {
      btn.cmBookmark = item;
      btn.classList.toggle('saved', !!item);
      btn.setAttribute('data-cm-ibm-saved', item ? '1' : '0');
      btn.setAttribute('aria-pressed', String(!!item));
      btn.setAttribute('aria-busy', String(pending));
      btn.title = item?.canCancel ? bp.label('saving') + ' · ' + bp.label('undo')
        : bp.label(pending ? 'saving' : item ? 'remove' : 'add');
      btn.setAttribute('aria-label', btn.title);
      const label = btn.lastElementChild;
      const note = item?.note || '';
      label.hidden = !note;
      if (label.textContent !== note) label.textContent = note;
    }

    function makeBookmarkFlag(key, sid) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cm-ibm-flag';
      const note = document.createElement('span');
      note.className = 'cm-ibm-note-txt';
      btn.append(createSvg('bookmark'), note);
      // Keep keyboard focus (and any selection) in the native composer.
      btn.addEventListener('mousedown', e => {
        e.preventDefault();
        clearTimeout(bmHoverHideTimer);
        bmHoverHideTimer = null;
        hoveredMsgEl = btn.cmMessage.el;
      });
      btn.addEventListener('click', e => {
        e.stopPropagation();
        if (chatSwitching || (btn.getAttribute('aria-busy') === 'true' && !btn.cmBookmark?.canCancel) || sid !== bookmarks.scope
            || sid !== getActiveBookmarkSessionUid() || !btn.cmMessage.el.isConnected) return;
        void bp.toggle(btn.cmBookmark, bookmarkMessageData(btn.cmMessage), e.detail);
      });
      bmFlags.set(key, btn);
      bmBadgesLayer.appendChild(btn);
      return btn;
    }

    function renderInlineBmStageNow() {
      bmSyncRaf = 0;
      hoverTargets = [];
      const sid = bookmarks.scope;
      if (bmDisposed || !sid || !bookmarks.loaded || chatSwitching || lastSnap.switchingChat
          || sid !== getActiveBookmarkSessionUid() || lastSnap.uiPrefs?.overlayEnabled === false
          || lastSnap.uiPrefs?.bookmarksEnabled === false) {
        bmStageHost.style.display = 'none';
        return;
      }
      const { scroller, items } = collectCodexChatMessages(selectedSidePane);
      if (scroller && scroller !== boundScroller) {
        if (boundScroller) { try { boundScroller.removeEventListener('scroll', scheduleInlineBmSync); } catch {} }
        boundScroller = scroller;
        boundScroller.addEventListener('scroll', scheduleInlineBmSync, { passive: true });
      }
      if (!scroller || !items.length) {
        bmStageHost.style.display = 'none';
        return;
      }
      if (document.body && bmStageHost.parentElement !== document.body) {
        document.body.appendChild(bmStageHost);
      }
      const rawVp = scroller.getBoundingClientRect();
      let safeTop = rawVp.top;
      if (barHost.isConnected && isVisibleElement(barHost)) {
        const br = barHost.getBoundingClientRect();
        let hdrBottom = br.bottom;
        const barPar = barHost.parentElement;
        if (barPar && barPar !== document.body && barPar !== document.documentElement) {
          const pr = barPar.getBoundingClientRect();
          if (pr.height > 0 && pr.height <= 76 && pr.top <= br.top + 8) {
            hdrBottom = Math.max(hdrBottom, pr.bottom);
          }
        }
        if (hdrBottom > safeTop && hdrBottom < rawVp.bottom - 56) {
          safeTop = Math.ceil(hdrBottom) + 6;
        }
      }
      const vp = {
        left: rawVp.left,
        right: rawVp.right,
        top: safeTop,
        bottom: rawVp.bottom,
        width: rawVp.width,
        height: rawVp.bottom - safeTop,
      };
      if (vp.width < 120 || vp.height < 80) {
        bmStageHost.style.display = 'none';
        return;
      }
      bmStageHost.style.display = 'block';
      bmStageHost.style.top = `${Math.round(vp.top)}px`;
      bmStageHost.style.left = `${Math.round(vp.left)}px`;
      bmStageHost.style.width = `${Math.round(vp.width)}px`;
      bmStageHost.style.height = `${Math.round(vp.height)}px`;

      // Reuse the actual buttons. Replacing them between mousedown and mouseup
      // cancels clicks whenever a scroll or transcript mutation schedules a frame.
      const visible = new Set();
      const byMessage = new Map();
      for (const item of bookmarks.items) {
        const message = bookmarkMessage(item, items);
        if (message) byMessage.set(message, item);
      }
      for (const msg of items) {
        const r = msg.rect;
        if (r.bottom < vp.top + 8 || r.top > vp.bottom - 8) continue;
        hoverTargets.push({ el: msg.el, rect: r });
        const bm = byMessage.get(msg);
        const key = bookmarks.key(msg);
        const write = bookmarks.pending(bm || msg);
        const pending = !!write && !write.cancelled;
        if (!bm && !pending && hoveredMsgEl !== msg.el && !msg.el.contains(hoveredMsgEl)) continue;
        const width = bm?.note ? Math.min(168, 34 + bm.note.length * 6.5) : 30;
        const pos = computeCodexBookmarkPlacement(msg, r, vp, width, 24);
        if (!pos) continue;
        visible.add(key);
        const btn = bmFlags.get(key) || makeBookmarkFlag(key, sid);
        btn.cmMessage = msg;
        btn.setAttribute('data-cm-ibm-turn', String(msg.turnIndex));
        btn.setAttribute('data-cm-ibm-mode', pos.mode);
        paintBookmarkFlag(btn, bm, pending);
        btn.style.left = pos.left == null ? '' : pos.left + 'px';
        btn.style.right = pos.right == null ? '' : pos.right + 'px';
        btn.style.top = pos.top + 'px';
      }
      for (const [key, btn] of bmFlags) {
        if (visible.has(key)) continue;
        btn.remove();
        bmFlags.delete(key);
      }
    }

    function scheduleInlineBmSync() {
      if (bmSyncRaf || bmDisposed) return;
      bmSyncRaf = requestAnimationFrame(renderInlineBmStageNow);
    }

    let bmHoverHideTimer = null;
    const onChatMouseMove = (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      if (path.includes(bmStageHost)) {
        if (bmHoverHideTimer) { clearTimeout(bmHoverHideTimer); bmHoverHideTimer = null; }
        return; // keep hover active while moving cursor onto the [🔖] badge!
      }
      const tgt = e.target;
      let msgEl = tgt && typeof tgt.closest === 'function'
        ? (tgt.closest('[data-slot="user-message-body"], [data-slot="session-turn-assistant-content"], [data-timeline-row][data-message-id]')
          || tgt.closest('[data-transcript-key^="user-item"], [data-transcript-key="assistant-item"][data-local-conversation-final-assistant="true"]')
          || tgt.closest('[data-final-response="true"], [data-message-author-role], article'))
        : null;
      // Hit-test only visible rows measured in the last frame. Mouse moves
      // over the gutter must not re-read every message in a long transcript.
      if (!msgEl && boundScroller?.contains(tgt)) {
        const { clientX: x, clientY: y } = e;
        let bestDist = Infinity;
        for (const { el, rect: r } of hoverTargets) {
          if (y < r.top - 32 || y > r.bottom + 36 || x < r.left - 24 || x > r.right + 84) continue;
          const d = Math.max(0, r.top - y, y - r.bottom);
          if (d < bestDist) { bestDist = d; msgEl = el; }
        }
      }
      if (msgEl) {
        if (bmHoverHideTimer) { clearTimeout(bmHoverHideTimer); bmHoverHideTimer = null; }
        if (msgEl !== hoveredMsgEl) {
          hoveredMsgEl = msgEl;
          scheduleInlineBmSync();
        }
      } else if (hoveredMsgEl && !bmHoverHideTimer) {
        bmHoverHideTimer = setTimeout(() => {
          bmHoverHideTimer = null;
          hoveredMsgEl = null;
          scheduleInlineBmSync();
        }, 260);
      }
    };
    document.addEventListener('mousemove', onChatMouseMove, { passive: true });

    // Close on outside click or Escape
    const onDocClick = (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      const insideBar = path.includes(barHost) || path.includes(composerQuotaHost);
      const insidePop = path.includes(popHost);
      if (path.includes(bmStageHost) || path.some(el => el?.hasAttribute?.('data-cm-bm-surface'))) return;
      if (!insideBar && !insidePop) {
        const analyzing = popoverOpen && lastSnap.view === 'compact' && lastSnap.compactLoading;
        if ((popoverOpen || activeSubPop) && !analyzing) closePopover();
        if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
      } else if (!path.includes(langBox) && !path.includes(langPop) && langMenuOpen) {
        langMenuOpen = false;
        langPop.classList.remove('open');
        updateHeaderButtons();
      }
    };
    const SMART_COMPACT_CMD_RE = /^\/smart-?compact(?:\s+(auto|now|fast|авто))?\s*$/i;
    function matchSmartCompactSlashPrefix(rawText) {
      const s = String(rawText || '').replace(/\u200B/g, '').trim();
      if (!s.startsWith('/') || s.length < 3 || /\r|\n/.test(s)) return null;
      const parts = s.slice(1).split(/\s+/);
      if (parts.length > 2) return null;
      const cmd = parts[0].toLowerCase().replace(/-/g, '');
      if (!cmd.startsWith('sm') || !'smartcompact'.startsWith(cmd)) return null;
      if (parts.length === 1) return { exact: cmd === 'smartcompact', defaultIdx: 0 };
      const arg = parts[1].toLowerCase();
      const autoWords = ['auto', 'авто', 'now', 'fast'];
      if (!autoWords.some((w) => w.startsWith(arg))) return null;
      return { exact: cmd === 'smartcompact' && autoWords.includes(arg), defaultIdx: 1 };
    }
    function readRawEditorText(ed) {
      if (!ed || lastSnap.modules?.smartCompactEnabled === false) return null;
      if (ed.closest('#crossmem-codex-popover-host, [data-crossmem-popover], #crossmem-codex-topbar-host')) return null;
      if (hostSource === 'codex') {
        if (ed.closest(CODEX_INACTIVE)) return null;
        const content = compactComposerContent(ed);
        if (content.protectedContent) return null;
        return String(content.text || '');
      }
      return typeof ed.value === 'string' ? ed.value : String(ed.innerText || ed.textContent || '');
    }
    function readSlashCommandFromEditor(ed) {
      const raw = readRawEditorText(ed);
      if (raw == null) return null;
      const m = raw.replace(/\u200B/g, '').trim().match(SMART_COMPACT_CMD_RE);
      return m ? { auto: Boolean(m[1]) } : null;
    }
    const slashMenuEl = document.createElement('div');
    slashMenuEl.setAttribute('role', 'listbox');
    slashMenuEl.setAttribute('data-cm-slash-menu', '1');
    slashMenuEl.style.cssText = [
      'position:fixed', 'z-index:2147483647', 'display:none', 'flex-direction:column', 'gap:3px',
      'padding:6px', 'border-radius:12px', 'background:#141822', 'color:#e6edf3',
      'border:1px solid rgba(52,211,153,0.42)', 'box-shadow:0 16px 40px rgba(0,0,0,0.55)',
      'font:12.5px/1.38 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'box-sizing:border-box', 'pointer-events:auto', 'user-select:none',
    ].join(';');
    popShadow.appendChild(slashMenuEl);
    let slashMenuVisible = false;
    let slashMenuIdx = 0;
    let slashDismissedRaw = '';
    let slashLastRaw = '';
    let slashTargetEd = null;
    function hideSlashMenu() {
      slashMenuVisible = false;
      slashTargetEd = null;
      slashMenuEl.style.display = 'none';
    }
    function clearComposerEditor(ed) {
      if (!ed) return;
      try {
        ed.focus();
        if (typeof ed.value === 'string') {
          const proto = Object.getOwnPropertyDescriptor(
            ed.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLTextAreaElement.prototype,
            'value',
          );
          if (proto && proto.set) proto.set.call(ed, '');
          else ed.value = '';
          ed.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        try {
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(ed);
          sel.removeAllRanges();
          sel.addRange(range);
          if (document.execCommand) {
            document.execCommand('selectAll', false);
            document.execCommand('delete', false);
          }
        } catch {}
        const remaining = hostSource === 'codex'
          ? String(compactComposerContent(ed).text || '').replace(/\u200B/g, '').trim()
          : String(ed.innerText || ed.textContent || '').replace(/\u200B/g, '').trim();
        if (remaining) {
          ed.textContent = '';
          ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
        }
      } catch {}
    }
    const runSlashSmartCompact = (ed, autoMode) => {
      hideSlashMenu();
      slashDismissedRaw = '';
      clearComposerEditor(ed);
      const anchor = (btnCtx && btnCtx.style.display !== 'none') ? btnCtx : strip;
      openOrToggleView('compact', anchor, {
        forceOpen: true,
        fromSlashCommand: true,
        autoSubmit: Boolean(autoMode),
      });
    };
    function renderSlashMenu(ed) {
      slashTargetEd = ed;
      const ru = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      const items = [
        {
          icon: '✂',
          cmd: '/smartcompact',
          desc: ru ? 'Умное сжатие чата CrossMem (выбор тезисов и сжатие в 1 клик)' : 'CrossMem Smart Compact (review theses & compact in 1 click)',
          auto: false,
        },
        {
          icon: '⚡',
          cmd: '/smartcompact auto',
          desc: ru ? 'Проанализировать и сразу автоматически сжать чат' : 'Analyze and automatically compact this chat immediately',
          auto: true,
        },
      ];
      slashMenuEl.replaceChildren();
      items.forEach((it, idx) => {
        const active = idx === slashMenuIdx;
        const row = document.createElement('button');
        row.type = 'button';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(active));
        row.setAttribute('data-cm-slash-opt', it.auto ? 'auto' : 'review');
        row.style.cssText = [
          'display:flex', 'align-items:center', 'justify-content:space-between', 'gap:10px',
          'width:100%', 'padding:7px 10px', 'border-radius:8px', 'border:none', 'cursor:pointer',
          'text-align:left', 'font:inherit', 'color:#e6edf3',
          active ? 'background:rgba(16,185,129,0.18);outline:1px solid rgba(52,211,153,0.42)' : 'background:transparent',
        ].join(';');
        const left = document.createElement('span');
        left.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;';
        const badge = document.createElement('span');
        badge.textContent = it.icon;
        badge.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:rgba(16,185,129,0.16);color:#34d399;font-size:11.5px;flex-shrink:0;';
        const title = document.createElement('strong');
        title.textContent = it.cmd;
        title.style.cssText = 'color:#ecfdf5;font-weight:600;white-space:nowrap;flex-shrink:0;';
        const desc = document.createElement('span');
        desc.textContent = it.desc;
        desc.style.cssText = 'color:#94a3b8;font-size:11.8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        left.append(badge, title, desc);
        const kbd = document.createElement('span');
        kbd.textContent = active ? '↵' : '';
        kbd.style.cssText = 'color:#34d399;font-size:11.5px;font-weight:700;flex-shrink:0;';
        row.append(left, kbd);
        row.addEventListener('pointerenter', () => {
          if (slashMenuIdx !== idx) { slashMenuIdx = idx; renderSlashMenu(ed); }
        });
        row.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
        row.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          runSlashSmartCompact(ed, it.auto);
        });
        slashMenuEl.appendChild(row);
      });
      const frame = ed.closest('[data-codex-composer-root], ' + CODEX_FORM + ', form') || ed;
      const anchorRect = frame.getBoundingClientRect();
      let topEdge = anchorRect.top;
      for (const pop of document.querySelectorAll('[role="listbox"], [role="menu"]')) {
        if (pop.closest('#crossmem-codex-popover-host, [data-crossmem-popover]')) continue;
        const r = pop.getBoundingClientRect();
        if (r.width > 180 && r.height > 24 && r.bottom <= anchorRect.top + 18 && r.bottom >= anchorRect.top - 48) {
          topEdge = Math.min(topEdge, r.top);
        }
      }
      const width = Math.min(540, Math.max(300, Math.round(anchorRect.width)));
      const leftPx = Math.max(10, Math.min(Math.round(anchorRect.left), window.innerWidth - width - 10));
      const bottomPx = Math.max(12, Math.round(window.innerHeight - topEdge + 6));
      slashMenuEl.style.width = `${width}px`;
      slashMenuEl.style.left = `${leftPx}px`;
      slashMenuEl.style.bottom = `${bottomPx}px`;
      slashMenuEl.style.top = 'auto';
      slashMenuEl.style.display = 'flex';
      slashMenuVisible = true;
    }
    const syncComposerSlashMenu = (targetEl = null) => {
      if (bmDisposed || lastSnap.modules?.smartCompactEnabled === false) { hideSlashMenu(); return; }
      const sel = hostSource === 'codex' ? CODEX_INPUT : 'textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]';
      const ed = targetEl?.closest?.(sel)
        || (hostSource === 'codex'
          ? compactEditor(currentRoute().isSideChat ? selectedSidePane : null)
          : [...document.querySelectorAll(sel)].find(isVisibleElement));
      const raw = readRawEditorText(ed);
      if (raw == null) { hideSlashMenu(); return; }
      const trimmed = raw.replace(/\u200B/g, '').trim();
      if (slashDismissedRaw && trimmed !== slashDismissedRaw) slashDismissedRaw = '';
      if (slashDismissedRaw && trimmed === slashDismissedRaw) { hideSlashMenu(); return; }
      const hit = matchSmartCompactSlashPrefix(raw);
      if (!hit) { slashLastRaw = ''; hideSlashMenu(); return; }
      if (trimmed !== slashLastRaw) { slashLastRaw = trimmed; slashMenuIdx = hit.defaultIdx; }
      if (document.body && popHost.parentElement !== document.body) document.body.appendChild(popHost);
      renderSlashMenu(ed);
    };
    const triggerInterceptedSmartCompact = (e, ed, cmd) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      runSlashSmartCompact(ed, Boolean(cmd.auto));
    };
    const onComposerSlashInput = (e) => syncComposerSlashMenu(e?.target || null);
    const onComposerSlashKeyDown = (e) => {
      if (bmDisposed || !e || e.isComposing || e.keyCode === 229) return;
      if (slashMenuVisible && slashTargetEd) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation?.();
          slashMenuIdx = slashMenuIdx === 0 ? 1 : 0;
          renderSlashMenu(slashTargetEd);
          return;
        }
        if (e.key === 'Escape') {
          const raw = readRawEditorText(slashTargetEd);
          slashDismissedRaw = String(raw || '').replace(/\u200B/g, '').trim();
          hideSlashMenu();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
          triggerInterceptedSmartCompact(e, slashTargetEd, { auto: slashMenuIdx === 1 });
          return;
        }
      }
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      const sel = hostSource === 'codex' ? CODEX_INPUT : 'textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]';
      const ed = e.target?.closest?.(sel);
      if (!ed) return;
      const cmd = readSlashCommandFromEditor(ed);
      if (cmd) triggerInterceptedSmartCompact(e, ed, cmd);
    };
    const NATIVE_SMART_COMPACT_OPT_RE = /^(?:smartcompact|mcp:crossmem:crossmem-compact|crossmem-compact|prompts:smartcompact)(?:\s|$)/i;
    let lastNativeSmartCompactInterceptAt = 0;
    let lastNativeSmartCompactTarget = null;
    const findNativeSmartCompactOption = (target, ed) => {
      if (!target || typeof target.closest !== 'function' || !ed) return null;
      if (ed.contains(target)) return null;
      const directOpt = target.closest('[role="option"], [role="menuitem"], button, li');
      if (directOpt && !directOpt.contains(ed)) {
        const txt = String(directOpt.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length <= 320 && NATIVE_SMART_COMPACT_OPT_RE.test(txt)) return directOpt;
      }
      let el = target.nodeType === 1 ? target : target.parentElement;
      for (let depth = 0; el && el !== document.body && depth < 6; depth++, el = el.parentElement) {
        if (el.contains(ed)) break;
        const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt || txt.length > 320 || !NATIVE_SMART_COMPACT_OPT_RE.test(txt)) continue;
        const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (!r || (r.height > 14 && r.height < 96 && r.width > 80) || (r.width === 0 && r.height === 0)) return el;
      }
      return null;
    };
    const onNativeSmartCompactOptionPointer = (e) => {
      if (bmDisposed || !e || !e.target?.closest) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      if (path.includes(slashMenuEl) || path.includes(barHost) || path.includes(popHost) || path.includes(composerQuotaHost) || path.includes(bmStageHost)) return;
      const now = Date.now();
      if (now - lastNativeSmartCompactInterceptAt < 450 && e.type !== 'pointerdown') {
        const sameTarget = lastNativeSmartCompactTarget && (e.target === lastNativeSmartCompactTarget || lastNativeSmartCompactTarget.contains?.(e.target));
        if (sameTarget) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation?.();
          return;
        }
      }
      const ed = slashTargetEd || (hostSource === 'codex'
        ? compactEditor(currentRoute().isSideChat ? selectedSidePane : null)
        : [...document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"]')].find(isVisibleElement));
      if (!ed) return;
      const raw = String(readRawEditorText(ed) || '').replace(/\u200B/g, '').trim();
      if (!raw.startsWith('/')) return;
      const nativeOpt = findNativeSmartCompactOption(e.target, ed);
      if (!nativeOpt) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      lastNativeSmartCompactTarget = nativeOpt;
      if (now - lastNativeSmartCompactInterceptAt >= 450) {
        lastNativeSmartCompactInterceptAt = now;
        runSlashSmartCompact(ed, false);
      }
    };
    const onComposerSendClick = (e) => {
      if (bmDisposed || !e || !e.target?.closest) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      if (path.includes(slashMenuEl)) return;
      if (path.includes(barHost) || path.includes(popHost) || path.includes(composerQuotaHost) || path.includes(bmStageHost)) return;
      if (Date.now() - lastNativeSmartCompactInterceptAt < 450 && lastNativeSmartCompactTarget
        && (e.target === lastNativeSmartCompactTarget || lastNativeSmartCompactTarget.contains?.(e.target))) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        return;
      }
      const btn = e.target.closest('button, [role="button"]');
      if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
        if (slashMenuVisible && slashTargetEd && !slashTargetEd.contains(e.target)) hideSlashMenu();
        return;
      }
      const lbl = [btn.getAttribute('aria-label'), btn.title, btn.getAttribute('data-testid')].filter(Boolean).join(' ');
      const isSend = btn.matches('button[type="submit"], [data-composer-navigation-target="send"], [data-testid*="send" i], [data-testid*="submit" i]')
        || /^(?:send|submit|отправить)\b/i.test(lbl.trim());
      if (!isSend || /stop|cancel|voice|dictat|record|останов|отмен|диктов|запис/i.test(lbl)) return;
      const ed = hostSource === 'codex'
        ? compactEditor(currentRoute().isSideChat ? selectedSidePane : null)
        : (btn.closest('form')?.querySelector('textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]')
          || [...document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"]')].find(isVisibleElement));
      const cmd = readSlashCommandFromEditor(ed) || (slashMenuVisible ? { auto: slashMenuIdx === 1 } : null);
      if (cmd && ed) triggerInterceptedSmartCompact(e, ed, cmd);
    };
    window.addEventListener('input', onComposerSlashInput, true);
    window.addEventListener('keyup', onComposerSlashInput, true);
    window.addEventListener('keydown', onComposerSlashKeyDown, true);
    window.addEventListener('pointerdown', onNativeSmartCompactOptionPointer, true);
    window.addEventListener('mousedown', onNativeSmartCompactOptionPointer, true);
    window.addEventListener('click', onNativeSmartCompactOptionPointer, true);
    window.addEventListener('click', onComposerSendClick, true);

    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && String(e.key || '').toLowerCase() === 'f') {
        if (lastSnap.modules?.smartSearch !== false) {
          e.preventDefault();
          e.stopPropagation();
          openOrToggleView('search', btnSearch);
        }
        return;
      }
      if (e.key === 'Escape') {
        // The nested view handles its own Escape before the host closes the panel.
        if (e.composedPath().some(el => el?.hasAttribute?.('data-cm-bm-surface') || el?.hasAttribute?.('data-pm-drawer'))) return;
        if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
        else if (activeSubPop) closeSubPop();
        else if (popoverOpen) closePopover();
      }
    };
    const onResize = () => {
      syncCtxAlertToast();
      if (popoverOpen) positionCard(activeAnchorEl || strip, popCard, 560);
      if (activeSubPop === 'bookmarks') positionCard(activeAnchorEl || strip, subPop, 360);
      if (activeSubPop === 'quota') positionCard(activeAnchorEl || strip, quotaPop, 390);
      if (langMenuOpen) positionCard(langBox, langPop, 224);
      scheduleInlineBmSync();
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    const barResize = typeof ResizeObserver === 'function' ? new ResizeObserver(syncCtxAlertToast) : null;
    barResize?.observe(barHost);

    // 4. Mount into Codex DOM (either standalone auto-anchor OR managed Codex++ slots)
    function ensureMountedInHeader() {
      if (managedSlots) return;
      if (globalScope.__crossmemCodexMountEpoch !== mountEpoch) {
        cleanup();
        return;
      }
      for (const el of document.querySelectorAll('#crossmem-codex-topbar-host, [data-crossmem-topbar]')) {
        if (el !== barHost) { try { el.remove(); } catch {} }
      }
      const target = hostSource === 'opencode' ? findOpenCodeHeaderMountTarget() : findCodexHeaderMountTarget();
      if (!target?.parent) return;
      if (target.mode === 'fixed-opencode') {
        barHost.style.cssText = `position:fixed;top:46px;right:18px;z-index:2147483590;${BAR_INLINE_STYLE}`;
        if (barHost.parentElement !== target.parent) target.parent.appendChild(barHost);
      } else if (target.mode === 'fixed') {
        // A narrow fallback header cannot fit all tools alongside the window controls.
        const compact = window.innerWidth < 460;
        barHost.style.cssText = `position:fixed;top:${compact ? 46 : 6}px;right:${compact ? 12 : 152}px;z-index:2147483590;${BAR_INLINE_STYLE}`;
        if (barHost.parentElement !== target.parent) target.parent.appendChild(barHost);
      } else {
        barHost.style.cssText = BAR_INLINE_STYLE;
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

    function fitComposerQuota(target, moved) {
      const { model, before, footer, editor } = target;
      const changed = moved || !quotaAnchor || quotaAnchor.model !== model || quotaAnchor.footer !== footer ||
        quotaAnchor.editor !== editor || quotaAnchor.before !== before;
      if (changed) {
        quotaResize?.disconnect();
        quotaAnchor = target;
        for (const el of new Set([footer, model, editor])) quotaResize?.observe(el);
      }
      // Measure the native label as well as its hit area. Some versions
      // draw the label in a sibling span extending outside the button.
      const box = footer.getBoundingClientRect();
      const bounds = box.width ? box : editor.getBoundingClientRect();
      let measuredGap = null;
      const measure = () => {
        const pill = btnQuota.getBoundingClientRect();
        if (!pill.width || !pill.height) return null;
        const mr = model.getBoundingClientRect();
        if (mr.bottom <= pill.top || mr.top >= pill.bottom) return null;
        let edge = mr.left;
        const range = document.createRange();
        range.selectNodeContents(before);
        for (const rect of range.getClientRects()) {
          if (rect.width && rect.bottom > pill.top && rect.top < pill.bottom) edge = Math.min(edge, rect.left);
        }
        measuredGap = Math.round(edge - pill.right);
        if (edge - pill.right < 3.5 || pill.left < Math.max(0, bounds.left) - 1 ||
            pill.right > Math.min(innerWidth, bounds.right) + 1) return null;
        for (const control of footer.querySelectorAll('button,[role="button"]')) {
          const rect = control.getBoundingClientRect();
          if (!rect.width || rect.bottom <= pill.top || rect.top >= pill.bottom) continue;
          if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
              (rect.right > pill.left && rect.left < pill.right)) return null;
        }
        return measuredGap;
      };
      const signature = [bounds.width, editor.clientWidth, model.offsetWidth, before.textContent, btnQuota.dataset.cmQuota].join('|');
      const retry = changed || signature !== quotaLayout?.signature;
      const previous = composerQuotaHost.dataset.fit;
      if (!retry && previous === 'hidden') return;
      const modes = !retry && previous === 'compact' ? ['compact'] : ['full', 'compact'];
      for (const mode of modes) {
        if (composerQuotaHost.dataset.fit !== mode) composerQuotaHost.dataset.fit = mode;
        const gap = measure();
        if (gap !== null) {
          quotaLayout = { signature, mode, gap };
          return;
        }
      }
      // Keep the anchor without consuming any space. A resize can restore
      // it without remove/insert mutations triggering another measurement.
      composerQuotaHost.dataset.fit = 'hidden';
      quotaLayout = { signature, mode: 'hidden', gap: measuredGap };
      if (activeSubPop === 'quota') closeSubPop();
    }

    function ensureComposerQuotaMounted() {
      if (globalScope.__crossmemCodexMountEpoch !== mountEpoch) {
        cleanup();
        return;
      }
      for (const el of document.querySelectorAll('#crossmem-codex-composer-quota-host, [data-crossmem-composer-quota]')) {
        if (el !== composerQuotaHost) { try { el.remove(); } catch {} }
      }
      const target = btnQuota.classList.contains('hidden') ? null :
        hostSource === 'opencode' ? findOpenCodeComposerQuotaTarget() : findCodexComposerQuotaTarget(selectedSidePane);
      if (!target?.parent) {
        quotaResize?.disconnect();
        quotaAnchor = quotaLayout = null;
        composerQuotaHost.remove();
        if (activeAnchorEl === btnQuota) activeAnchorEl = null;
        if (activeSubPop === 'quota') closeSubPop();
        return;
      }
      const moved = composerQuotaHost.parentElement !== target.parent || (target.before && composerQuotaHost.nextSibling !== target.before);
      if (moved) {
        if (target.before && target.before.parentElement === target.parent) {
          target.parent.insertBefore(composerQuotaHost, target.before);
        } else {
          target.parent.appendChild(composerQuotaHost);
        }
      }
      if (hostSource === 'codex') fitComposerQuota(target, moved);
      if (moved && activeSubPop === 'quota') positionCard(btnQuota, quotaPop, 390);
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
    let lastRouteKey = '';
    const beginChatSwitchLoading = (routeChanged = false) => {
      chatSwitching = true;
      if (routeChanged) bindBookmarks('');
      bmStageHost.style.display = 'none';
      if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }
      // Safety net: if user clicked the already-active sidebar item (route never changes), auto-clear after 850ms
      chatSwitchSafetyTimer = setTimeout(() => {
        chatSwitchSafetyTimer = null;
        if (chatSwitching && !controller.state?.switchingChat) {
          chatSwitching = false;
          updateHeaderButtons();
          syncBookmarkUi();
        }
      }, routeChanged ? 4500 : 850);
      updateHeaderButtons();
      if (activeSubPop === 'bookmarks') renderBookmarksSubPop();
    };
    const onSidebarNavClick = (e) => {
      const tgt = e.target;
      if (!tgt || typeof tgt.closest !== 'function') return;
      const row = tgt.closest('[data-app-action-sidebar-thread-id], a[href*="/local/"]');
      if (row && !row.closest(CODEX_SIDE_PANE)) {
        selectedSidePane = null;
        const rawId = String(row.getAttribute('data-app-action-sidebar-thread-id') || row.getAttribute('href') || '');
        const m = /client-new-thread/i.test(rawId) ? null : rawId.match(CODEX_UUID_RE);
        const clickedKey = m ? `thread:${m[1].toLowerCase()}` : '';
        if (!clickedKey || clickedKey !== lastRouteKey) {
          beginChatSwitchLoading(false);
        }
        return;
      }
      const btn = tgt.closest('button, a');
      if (btn && /^(?:Новый чат|New chat|New thread)$/i.test((btn.textContent || '').trim()) && lastRouteKey !== 'new-empty') {
        selectedSidePane = null;
        beginChatSwitchLoading(false);
      }
    };
    document.addEventListener('click', onSidebarNavClick, true);

    const syncLiveRoute = (force = false, sampleIndicator = false) => {
      const parsed = currentRoute();
      const sample = sampleIndicator || force || parsed.key !== lastRouteKey;
      const liveChat = liveIdentity(parsed, sample);
      if (!force && parsed.key === lastRouteKey) {
        // The overview may supply a session later if there was no native thread ID.
        if (!chatSwitching && !parsed.threadId && !parsed.isNewEmptyChat
            && bookmarks.scope !== String(controller.state.sessionUid || '')) void refreshBookmarks();
        const prev = controller.state.liveChat;
        if (liveChat && !sample) liveChat.nativeUsage = prev?.nativeUsage;
        if (liveChat && (prev?.title !== liveChat.title || prev?.split !== liveChat.split
            || prev?.nativeUsage?.tokensUsed !== liveChat.nativeUsage?.tokensUsed
            || prev?.nativeUsage?.contextLimit !== liveChat.nativeUsage?.contextLimit)) {
          controller.state.liveChat = liveChat;
          controller.render();
        }
        return;
      }
      lastRouteKey = parsed.key;
      clearTimeout(quotaChangeTimer);
      liveQuota = null;
      beginChatSwitchLoading(true);
      if (!managedSlots) {
        ensureMountedInHeader();
        ensureComposerQuotaMounted();
      }
      if (parsed.isNewEmptyChat) {
        controller.setContext({ sessionUid: '', isNewEmptyChat: true, hostSource, liveChat });
        syncBookmarkUi();
      } else if (parsed.threadId) {
        controller.setContext({ sessionUid: `${hostSource}:${parsed.threadId}`, isNewEmptyChat: false, hostSource, liveChat });
        void refreshBookmarks();
      } else {
        controller.state.liveChat = liveChat;
        controller.state.pinnedLiveRoute = false;
        controller.state.liveIsNewEmptyChat = false;
        const epoch = bmEpoch;
        void controller.loadOverview(true).finally(() => {
          if (bmDisposed || epoch !== bmEpoch || lastRouteKey !== parsed.key) return;
          chatSwitching = false;
          updateHeaderButtons();
          void refreshBookmarks();
        });
      }
    };

    const onComposerInput = (event) => {
      if (popoverOpen && lastSnap.view === 'compact' && event.target?.closest?.(CODEX_INPUT)) {
        controller.refreshCompactAction?.();
      }
    };
    // A response can finish without a mutation in the observed light DOM.
    // Re-read on approach, even when the disabled button cannot receive a click.
    const syncCompactControls = () => {
      if (!bmDisposed && popoverOpen && (lastSnap.view === 'compact' || lastSnap.view === 'context')) {
        controller.refreshCompactAction?.();
      }
    };
    const onPaneFocus = (e) => {
      const target = e.target;
      if (!target?.closest || target === barHost || target === popHost || target === composerQuotaHost
          || target === bmStageHost || target.closest(CODEX_INACTIVE)) return;
      const side = target.closest(CODEX_SIDE_PANE);
      if (side ? !visibleSidePane(side) : !target.closest(
        '[data-app-shell-main-pane],[data-thread-find-target="conversation"],[data-transcript-key],' + CODEX_INPUT
      )) return;
      if (side === selectedSidePane) return;
      selectedSidePane = side;
      syncLiveRoute();
    };
    if (hostSource === 'codex') {
      popCard.addEventListener('pointerover', syncCompactControls, true);
      popCard.addEventListener('pointerdown', syncCompactControls, true);
      popCard.addEventListener('focusin', syncCompactControls, true);
      document.addEventListener('input', onComposerInput, true);
      document.addEventListener('pointerdown', onPaneFocus, true);
      document.addEventListener('focusin', onPaneFocus, true);
    }

    if (!managedSlots) {
      ensureMountedInHeader();
      ensureComposerQuotaMounted();
    }
    // OpenCode does not emit Codex token_count events. Both of its native
    // timelines insert message rows. Use the existing observer and wait for
    // the burst of rendered content to settle before refreshing limits.
    const messageRow = '[data-slot="session-turn-assistant-content"],[data-timeline-row][data-message-id]';
    const stopSurface = desktop.observeSurface({
      onMutations: hostSource === 'opencode' ? records => {
        if (bmDisposed || chatSwitching || !lastSnap.sessionUid) return;
        const changed = records.some(r => r.type === 'childList' && (
          r.target.closest?.(messageRow) || [...r.addedNodes].some(node =>
            node.matches?.(messageRow) || node.querySelector?.(messageRow))));
        if (changed) scheduleQuotaRefresh();
      } : null,
      attributes: ['data-app-action-sidebar-thread-active', 'data-app-action-sidebar-thread-selected',
        'data-app-action-sidebar-thread-title','data-app-action-sidebar-thread-id','data-tab-id',
        'aria-current','aria-label','aria-hidden','inert','hidden','data-codex-inactive-chat-pane',
        'style','lang','dir','data-theme','class','contenteditable','role','disabled','aria-disabled',
        'aria-busy','data-state','data-testid','data-is-streaming','data-response-starting','data-above-composer-conversation-id',
        'data-composer-voice-start','data-dictation-button',
        'data-cumberbatch','data-visible-attachments','data-attachment-id','data-composer-attachments','data-composer-attachment-pill','data-appshot-capture-request-id',
        'data-composer-navigation-target','data-composer-footer-responsive','data-composer-root','data-codex-composer-root'],
      ignore: record => {
        const target = record.target;
        if ([barHost, composerQuotaHost, popHost, bmStageHost].includes(target)) return true;
        if (record.attributeName === 'style' || record.attributeName === 'class') {
          if (hostSource === 'codex' && (target.closest?.(CODEX_FORM + ',' + CODEX_FOOTER + ',[data-codex-composer-root]')
              || target.matches?.(CODEX_INPUT + ',' + CODEX_MODEL)
              || target.querySelector?.(CODEX_MODEL + ',' + CODEX_INPUT))) return false;
          return target !== document.documentElement && target !== document.body &&
            !target.closest?.(CODEX_SIDE_PANE) && !target.matches?.('header,[data-testid="app-header"]');
        }
        return false;
      },
      update() {
        if (bmDisposed) return;
        if (!managedSlots && (!barHost.isConnected || !isVisibleElement(barHost) || barHost.style.position === 'fixed')) ensureMountedInHeader();
        syncNativeLocale();
        syncLiveRoute(false,true);
        if (hostSource === 'codex') syncCompactControls();
        if (!popoverOpen) syncCtxAlertToast();
        // React can leave the old row connected and visible while it records.
        if (hostSource === 'codex' || !composerQuotaHost.isConnected || !isVisibleElement(composerQuotaHost)) {
          ensureComposerQuotaMounted();
        }
        scheduleInlineBmSync();
        syncTheme();
      },
    });
    const onPopState = () => syncLiveRoute(true);
    window.addEventListener('popstate', onPopState);
    let lastQuotaFocusRefreshAt = 0;
    const onQuotaFocusRefresh = () => {
      if (bmDisposed || document.hidden) return;
      const now = Date.now();
      if ((now - lastQuotaFocusRefreshAt) < 60_000) return;
      lastQuotaFocusRefreshAt = now;
      void refreshQuota(false);
    };
    window.addEventListener('focus', onQuotaFocusRefresh);
    document.addEventListener('visibilitychange', onQuotaFocusRefresh);
    const quotaPollTimer = setInterval(() => {
      if (!bmDisposed && !document.hidden) void refreshQuota(false);
    }, 180_000);

    // Initial data load (detect active Codex chat FIRST so initial render matches the open chat immediately!)
    const initTimer = setTimeout(() => {
      const initRoute = currentRoute();
      lastRouteKey = initRoute.key;
      controller.state.liveChat = liveIdentity(initRoute);
      if (initRoute.isNewEmptyChat) {
        controller.state.pinnedLiveRoute = true;
        controller.state.liveIsNewEmptyChat = true;
        controller.state.sessionUid = '';
      } else if (initRoute.threadId) {
        controller.state.pinnedLiveRoute = true;
        controller.state.liveIsNewEmptyChat = false;
        controller.state.sessionUid = `${hostSource}:${initRoute.threadId}`;
      }
      // A known route can fetch flags immediately, independently of the slower overview.
      if (initRoute.threadId) void refreshBookmarks();
      void controller.init(null).then(() => {
        if (bmDisposed) return;
        syncNativeLocale();
        lastQuotaFocusRefreshAt = Date.now();
        void refreshQuota(false);
        if (!initRoute.threadId && initRoute.key === lastRouteKey) void refreshBookmarks();
        scheduleInlineBmSync();
      });
    }, 60);

    const cleanup = () => {
      if (bmDisposed) return;
      bmDisposed = true;
      ++bmEpoch;
      bp.destroy();
      bmFlags.clear();
      topbarActions.dispose();
      hookReview?.destroy();
      controller.dispose?.();
      clearTimeout(initTimer);
      if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }

      stopSurface();
      quotaResize?.disconnect();
      if (quotaFrame) cancelAnimationFrame(quotaFrame);
      clearTimeout(quotaChangeTimer);
      clearInterval(quotaPollTimer);
      window.removeEventListener('focus', onQuotaFocusRefresh);
      document.removeEventListener('visibilitychange', onQuotaFocusRefresh);
      if (bmSyncRaf) cancelAnimationFrame(bmSyncRaf);
      if (bmHoverHideTimer) { clearTimeout(bmHoverHideTimer); bmHoverHideTimer = null; }
      if (boundScroller) { try { boundScroller.removeEventListener('scroll', scheduleInlineBmSync); } catch {} }

      document.removeEventListener('mousemove', onChatMouseMove);
      document.removeEventListener('click', onSidebarNavClick, true);
      popCard.removeEventListener('pointerover', syncCompactControls, true);
      popCard.removeEventListener('pointerdown', syncCompactControls, true);
      popCard.removeEventListener('focusin', syncCompactControls, true);
      document.removeEventListener('input', onComposerInput, true);
      document.removeEventListener('pointerdown', onPaneFocus, true);
      document.removeEventListener('focusin', onPaneFocus, true);
      window.removeEventListener('input', onComposerSlashInput, true);
      window.removeEventListener('keyup', onComposerSlashInput, true);
      window.removeEventListener('keydown', onComposerSlashKeyDown, true);
      window.removeEventListener('pointerdown', onNativeSmartCompactOptionPointer, true);
      window.removeEventListener('mousedown', onNativeSmartCompactOptionPointer, true);
      window.removeEventListener('click', onNativeSmartCompactOptionPointer, true);
      window.removeEventListener('click', onComposerSendClick, true);
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      barResize?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('popstate', onPopState);
      try { document.getElementById('crossmem-codex-width-override')?.remove(); } catch {}
      try { barHost.remove(); } catch {}
      try { composerQuotaHost.remove(); } catch {}
      try { bmStageHost.remove(); } catch {}
      try { popHost.remove(); } catch {}
      if (globalScope.__crossmemCodexTopbarCleanup === cleanup) {
        delete globalScope.__crossmemCodexTopbarCleanup;
      }
    };
    globalScope.__crossmemCodexTopbarCleanup = cleanup;

    return {
      barHost,
      composerQuotaHost,
      getCompactGuard: compactGuard,
      // Diagnostics only. No identifiers, keystrokes, editor text or commands.
      getCompactCapability() {
        if (hostSource !== 'codex') return 'unsupported';
        const route = currentRoute();
        const ed = compactEditor(route.isSideChat ? selectedSidePane : null);
        if (!route.threadId || !ed) return 'unknown';
        const probe = {};
        nativeCompactAction(ed, route.threadId, probe);
        return probe.state;
      },
      getQuotaLayout: () => ({ mode: quotaLayout?.mode || 'unmounted', gap: quotaLayout?.gap ?? null }),
      bmStageHost,
      popHost,
      controller,
      mountTitlebarInto(container) {
        if (!container) return () => {};
        barHost.style.cssText = BAR_INLINE_STYLE;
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
