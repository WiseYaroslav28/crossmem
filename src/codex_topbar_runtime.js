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
      position: relative;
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
    .cm-chr.rec-sync .cm-dossier .cm-nib { stroke: var(--cm-amber); animation: cm-chr-pulse 1s ease-in-out infinite; }
    .cm-chr.rec-pulse { animation: cm-chr-halo 1.8s ease-out 2; }
    .cm-chr-busy-spin {
      display: none;
      position: absolute; top: -3px; right: -3px;
      width: 13px; height: 13px; border-radius: 9999px;
      background: #14161c; border: 1px solid rgba(251, 191, 36, 0.72);
      color: var(--cm-amber);
      align-items: center; justify-content: center;
      pointer-events: none;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
    }
    :host([data-theme="light"]) .cm-chr-busy-spin { background: #ffffff; }
    .cm-chr.rec-sync .cm-chr-busy-spin { display: inline-flex; }
    .cm-chr.rec-sync .cm-chr-busy-spin svg { animation: cm-chr-flip 1.6s ease-in-out infinite; }
    @keyframes cm-chr-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
    @keyframes cm-chr-flip { 0%, 15% { transform: rotate(0deg); } 45%, 65% { transform: rotate(180deg); } 95%, 100% { transform: rotate(360deg); } }
    @keyframes cm-chr-halo {
      0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.52); }
      70% { box-shadow: 0 0 0 6px rgba(52, 211, 153, 0); }
      100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
    }

    .cm-bm {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      min-width: 26px; height: 26px; padding: 0 7px; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd);
      background: var(--cm-pill-bg);
      color: var(--cm-fg); cursor: pointer; flex-shrink: 0;
      font: 700 11px/1 inherit; font-variant-numeric: tabular-nums;
      transition: background .14s, border-color .14s, color .14s;
    }
    .cm-bm:hover { background: var(--cm-pill-hover); border-color: rgba(255,255,255,0.26); }
    .cm-bm[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-bm.has-items svg { stroke: var(--cm-amber); }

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
      display: block; width: 24px; height: 5px; border-radius: 9999px;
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
    @keyframes cm-load-fade {
      0%, 100% { opacity: 0.55; }
      50% { opacity: 0.92; }
    }
    @keyframes cm-load-slide {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(240%); }
    }
    .cm-chr.is-loading,
    .cm-bm.is-loading,
    .cm-ctx.is-loading {
      color: var(--cm-muted) !important;
      border-color: var(--cm-pill-bd) !important;
      box-shadow: none !important;
      animation: cm-load-fade 1.05s ease-in-out infinite !important;
    }
    .cm-ctx.is-loading .cm-ctx-fill {
      width: 42% !important;
      background: rgba(148, 163, 184, 0.65) !important;
      animation: cm-load-slide 1.1s ease-in-out infinite;
    }

    .cm-info {
      appearance: none;
      position: relative;
      display: inline-flex; align-items: center; justify-content: center;
      width: 26px; height: 26px; padding: 0; border-radius: 9999px;
      border: 1px solid var(--cm-pill-bd); background: var(--cm-pill-bg);
      color: var(--cm-fg); cursor: pointer; flex-shrink: 0;
      transition: background .14s, border-color .14s, color .14s;
    }
    .cm-info:hover { background: var(--cm-pill-hover); border-color: rgba(255,255,255,0.26); }
    .cm-info[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-info.has-upd { border-color: rgba(251, 191, 36, 0.48); }
    .cm-info.has-warn { border-color: rgba(251, 191, 36, 0.72); color: #fde68a; }
    .cm-info.has-err { border-color: rgba(248, 113, 113, 0.72); color: #fca5a5; }
    .cm-idot {
      display: none;
      position: absolute; top: 2.5px; right: 2.5px;
      width: 6px; height: 6px; border-radius: 9999px;
      background: var(--cm-amber);
      box-shadow: 0 0 6px rgba(251, 191, 36, 0.9);
      pointer-events: none;
    }
    .cm-info.has-upd .cm-idot { display: block; }
    .cm-info.has-warn .cm-idot {
      display: block;
      background: var(--cm-amber);
      box-shadow: 0 0 8px rgba(251, 191, 36, 0.95);
      animation: cm-pulse 2.2s ease-in-out infinite;
    }
    .cm-info.has-err .cm-idot {
      display: block;
      background: #ef4444;
      box-shadow: 0 0 8px rgba(239, 68, 68, 0.95);
      animation: cm-pulse 1.5s ease-in-out infinite;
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
    .cm-bm-add { display: flex; gap: 6px; align-items: center; }
    .cm-bm-inp {
      flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 9px; border-radius: 8px;
      border: 1px solid rgba(160, 174, 192, 0.22); background: rgba(255,255,255,0.04);
      color: inherit; font: 500 12px/1 inherit; outline: none;
    }
    .cm-bm-inp:focus { border-color: rgba(52, 211, 153, 0.55); }
    .cm-bm-btn {
      appearance: none; height: 30px; padding: 0 11px; border-radius: 8px;
      border: 1px solid rgba(52, 211, 153, 0.48); background: rgba(16, 185, 129, 0.18);
      color: #6ee7b7; font: 600 11.5px/1 inherit; cursor: pointer; white-space: nowrap;
    }
    .cm-bm-btn:hover { background: rgba(16, 185, 129, 0.28); }
    .cm-bm-list { display: flex; flex-direction: column; gap: 6px; }
    .cm-bm-item {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid rgba(160, 174, 192, 0.16); background: rgba(255,255,255,0.025);
      cursor: pointer; transition: border-color .13s, background .13s;
    }
    .cm-bm-item:hover { border-color: rgba(52, 211, 153, 0.45); background: rgba(52, 211, 153, 0.06); }
    .cm-bm-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .cm-bm-note { font-size: 12px; font-weight: 600; color: inherit; }
    .cm-bm-snip { font-size: 11.2px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .cm-bm-del {
      appearance: none; border: 0; background: transparent; color: #94a3b8;
      width: 22px; height: 22px; border-radius: 6px; cursor: pointer; flex-shrink: 0;
      font-size: 14px; line-height: 1;
    }
    .cm-bm-del:hover { color: #f87171; background: rgba(248, 113, 113, 0.14); }
    .cm-q-row {
      display: flex; flex-direction: column; gap: 5px; padding: 9px 10px; border-radius: 9px;
      border: 1px solid rgba(160, 174, 192, 0.16); background: rgba(255,255,255,0.025);
    }
    .cm-q-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; }
    .cm-q-cap { display: flex; flex-direction: column; gap: 2px; width: 100%; }
    .cm-q-bar { width: 100%; height: 5px; border-radius: 999px; background: rgba(148,163,184,0.22); overflow: hidden; }
    .cm-q-fill { height: 100%; border-radius: 999px; background: #34d399; transition: width .25s ease; }
    .cm-q-fill.warn { background: #fbbf24; }
    .cm-q-fill.crit { background: #f87171; }
    .cm-q-time { width: 100%; height: 2px; border-radius: 999px; background: rgba(148,163,184,0.16); overflow: hidden; }
    .cm-q-time-fill { height: 100%; border-radius: 999px; background: #818cf8; transition: width .25s ease; }
    .cm-ibm-editor {
      position: fixed;
      pointer-events: auto !important;
      z-index: 2147483635;
      width: 276px;
      padding: 8px;
      border-radius: 10px;
      border: 1px solid rgba(160, 174, 192, 0.24);
      background: rgba(17, 19, 25, 0.97);
      color: #e4e4e7;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
      display: none;
      flex-direction: column;
      gap: 6px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    :host([data-theme="light"]) .cm-ibm-editor {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.16);
      box-shadow: 0 14px 32px rgba(15, 23, 42, 0.18);
    }
    .cm-ibm-editor.open { display: flex; }
    .cm-ibm-ed-inp {
      width: 100%; height: 28px; padding: 0 8px; border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.28); background: rgba(255, 255, 255, 0.05);
      color: inherit; font: 500 11.5px/1 inherit; outline: none; box-sizing: border-box;
    }
    .cm-ibm-ed-inp:focus { border-color: rgba(52, 211, 153, 0.6); }
    .cm-ibm-ed-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .cm-ibm-ed-btn {
      appearance: none; height: 24px; padding: 0 9px; border-radius: 6px;
      border: 1px solid rgba(52, 211, 153, 0.45); background: rgba(16, 185, 129, 0.16);
      color: #34d399; font: 600 11px/1 inherit; cursor: pointer;
    }
    .cm-ibm-ed-del {
      appearance: none; height: 24px; padding: 0 8px; border-radius: 6px;
      border: 1px solid rgba(248, 113, 113, 0.35); background: rgba(248, 113, 113, 0.1);
      color: #f87171; font: 600 11px/1 inherit; cursor: pointer;
    }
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
    .cm-cst-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .cm-cst-title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.6px; font-weight: 700; }
    .cm-cst-body { font-size: 11.5px; line-height: 1.42; color: #94a3b8; }
    :host([data-theme="light"]) .cm-cst-body { color: #475569; }
    .cm-cst-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .cm-cst-x {
      appearance: none; border: 0; background: transparent; color: #94a3b8;
      width: 22px; height: 22px; border-radius: 6px; cursor: pointer; font-size: 13px; line-height: 1;
    }
    .cm-cst-x:hover { color: inherit; background: rgba(148, 163, 184, 0.14); }
    .cm-cst-btn {
      appearance: none; height: 27px; padding: 0 10px; border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.28); background: rgba(255, 255, 255, 0.04);
      color: inherit; font: 600 11.4px/1 inherit; cursor: pointer;
      display: inline-flex; align-items: center; gap: 5px;
    }
    .cm-cst-btn:hover { background: rgba(148, 163, 184, 0.14); }
    .cm-cst-btn.star {
      border-color: rgba(251, 191, 36, 0.45);
      background: rgba(251, 191, 36, 0.14);
      color: #fde68a;
    }
    :host([data-theme="light"]) .cm-cst-btn.star {
      background: rgba(245, 158, 11, 0.14);
      color: #b45309;
    }
    .cm-cst-btn.star:hover { background: rgba(251, 191, 36, 0.24); }
    .cm-ctx-alert-toast {
      position: fixed;
      top: 44px;
      right: 18px;
      pointer-events: auto !important;
      z-index: 2147483630;
      width: min(334px, calc(100vw - 28px));
      padding: 12px 13px;
      border-radius: 13px;
      border: 1px solid rgba(248, 113, 113, 0.45);
      background: rgba(17, 19, 25, 0.96);
      color: #e4e4e7;
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52);
      display: none;
      flex-direction: column;
      gap: 8px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    :host([data-theme="light"]) .cm-ctx-alert-toast {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(220, 38, 38, 0.35);
      box-shadow: 0 16px 38px rgba(15, 23, 42, 0.18);
    }
    .cm-ctx-alert-toast.open { display: flex; }
    .cm-ctx-alert-dot {
      display: inline-block;
      width: 8px; height: 8px; border-radius: 9999px;
      background: #f87171; flex-shrink: 0;
    }
    .cm-ctx-alert-bar {
      width: 100%; height: 6px; border-radius: 9999px;
      background: rgba(148, 163, 184, 0.22); overflow: hidden;
    }
    .cm-ctx-alert-fill {
      height: 100%; border-radius: 9999px; background: #f87171;
      transition: width .25s ease;
    }
    .cm-cst-btn.primary {
      border-color: rgba(52, 211, 153, 0.48);
      background: rgba(16, 185, 129, 0.18);
      color: #6ee7b7;
    }
    :host([data-theme="light"]) .cm-cst-btn.primary {
      background: rgba(16, 185, 129, 0.14);
      color: #047857;
    }
    .cm-cst-btn.primary:hover { background: rgba(16, 185, 129, 0.28); }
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
    .cm-cq-dual {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
    }
    .cm-cq-line {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 10px;
      line-height: 1;
    }
    .cm-cq-tag {
      min-width: 16px;
      font-size: 8.6px;
      font-weight: 700;
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      letter-spacing: -0.02em;
      color: var(--cm-muted);
      text-align: end;
      flex-shrink: 0;
    }
    .cm-cq-cap {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 1px;
      width: 26px;
      height: 7px;
      flex-shrink: 0;
    }
    .cm-cq-rem {
      width: 100%;
      height: 4px;
      border-radius: 9999px;
      background: rgba(128, 128, 128, 0.24);
      overflow: hidden;
    }
    .cm-cq-rem-fill {
      display: block;
      height: 100%;
      border-radius: 9999px;
      transition: width .22s ease, background-color .22s ease;
    }
    .cm-cq-time {
      width: 100%;
      height: 2px;
      border-radius: 9999px;
      background: rgba(128, 128, 128, 0.16);
      overflow: hidden;
    }
    .cm-cq-time-fill {
      display: block;
      height: 100%;
      border-radius: 9999px;
      background: #818cf8;
      transition: width .22s ease;
    }
    .cm-cq-pct {
      min-width: 24px;
      font-size: 9px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      text-align: end;
      color: var(--cm-fg);
      flex-shrink: 0;
    }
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
    .cm-ibm-flag:hover {
      opacity: 1;
      border-color: rgba(251, 191, 36, 0.65);
      color: #fde68a;
      transform: translateY(-1px);
    }
    :host([data-theme="light"]) .cm-ibm-flag:hover { color: #b45309; }
    .cm-ibm-flag.saved {
      opacity: 1;
      border-color: rgba(251, 191, 36, 0.56);
      background: rgba(251, 191, 36, 0.14);
      color: #fbbf24;
    }
    :host([data-theme="light"]) .cm-ibm-flag.saved {
      background: rgba(251, 191, 36, 0.18);
      color: #b45309;
    }
    .cm-ibm-flag.saved svg { fill: rgba(251, 191, 36, 0.28); stroke: currentColor; }
    .cm-ibm-note-txt {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 120px;
    }
    .cm-ibm-editor {
      position: fixed;
      pointer-events: auto !important;
      z-index: 2147483610;
      width: 268px;
      padding: 8px;
      border-radius: 10px;
      border: 1px solid rgba(160, 174, 192, 0.24);
      background: rgba(17, 19, 25, 0.97);
      color: #e4e4e7;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.52);
      display: none;
      flex-direction: column;
      gap: 6px;
    }
    :host([data-theme="light"]) .cm-ibm-editor {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.16);
      box-shadow: 0 14px 32px rgba(15, 23, 42, 0.18);
    }
    .cm-ibm-editor.open { display: flex; }
    .cm-ibm-ed-inp {
      width: 100%;
      height: 28px;
      padding: 0 8px;
      border-radius: 7px;
      border: 1px solid rgba(148, 163, 184, 0.28);
      background: rgba(255, 255, 255, 0.05);
      color: inherit;
      font: 500 11.5px/1 inherit;
      outline: none;
    }
    .cm-ibm-ed-inp:focus { border-color: rgba(52, 211, 153, 0.6); }
    .cm-ibm-ed-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .cm-ibm-ed-btn {
      appearance: none;
      height: 24px;
      padding: 0 9px;
      border-radius: 6px;
      border: 1px solid rgba(52, 211, 153, 0.45);
      background: rgba(16, 185, 129, 0.16);
      color: #34d399;
      font: 600 11px/1 inherit;
      cursor: pointer;
    }
    .cm-ibm-ed-del {
      appearance: none;
      height: 24px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(248, 113, 113, 0.35);
      background: rgba(248, 113, 113, 0.1);
      color: #f87171;
      font: 600 11px/1 inherit;
      cursor: pointer;
    }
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
    } else if (kind === 'bookmark') {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z');
      svg.append(p);
    } else if (kind === 'sliders') {
      svg.setAttribute('width', '13.5');
      svg.setAttribute('height', '13.5');
      const segs = [
        ['4', '8.5', '7.1', '8.5'],
        ['11.9', '8.5', '20', '8.5'],
        ['4', '15.5', '12.1', '15.5'],
        ['16.9', '15.5', '20', '15.5'],
      ];
      for (const [x1, y1, x2, y2] of segs) {
        const l = document.createElementNS(ns, 'line');
        l.setAttribute('x1', x1); l.setAttribute('y1', y1);
        l.setAttribute('x2', x2); l.setAttribute('y2', y2);
        svg.append(l);
      }
      const c1 = document.createElementNS(ns, 'circle');
      c1.setAttribute('cx', '9.5'); c1.setAttribute('cy', '8.5'); c1.setAttribute('r', '2.4');
      const c2 = document.createElementNS(ns, 'circle');
      c2.setAttribute('cx', '14.5'); c2.setAttribute('cy', '15.5'); c2.setAttribute('r', '2.4');
      svg.append(c1, c2);
    } else if (kind === 'hourglass') {
      svg.setAttribute('width', '9.5');
      svg.setAttribute('height', '9.5');
      svg.setAttribute('stroke-width', '2.4');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M5 22h14M5 2h14');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22');
      const p3 = document.createElementNS(ns, 'path');
      p3.setAttribute('d', 'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2');
      svg.append(p1, p2, p3);
    }
    return svg;
  }

  function quotaRemainColor(pct) {
    const p = Number(pct ?? 100);
    if (p <= 15) return '#f87171';
    if (p <= 35) return '#fbbf24';
    return '#34d399';
  }

  /**
   * Computes exact remaining time % for a 5h (300m) or 1w (10080m) quota window
   * directly from `resetsAtMs` & `windowMinutes` (always accurate even if daemon cached older shape!).
   */
  function computeWindowTimePct(w) {
    const nowMs = Date.now();
    const resetsAtMs = Number(w?.resetsAtMs || 0);
    const windowMs = Number(w?.windowMinutes || 0) * 60_000;
    if (resetsAtMs > 0 && windowMs > 0) {
      if (resetsAtMs <= nowMs) return 0;
      return Math.max(2, Math.min(100, Math.round(((resetsAtMs - nowMs) / windowMs) * 100)));
    }
    if (Number.isFinite(Number(w?.timeRemainingPercent))) {
      return Math.max(0, Math.min(100, Number(w.timeRemainingPercent)));
    }
    return 100;
  }

  /**
   * Locates Codex Desktop's bottom composer toolbar right next to the model selector
   * (`button[data-composer-navigation-target="reasoning"]`) so the 5h/1w Quota HUD sits
   * in the exact same spot as in AntiGravity Features — never cluttering the top header!
   */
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

  function findCodexComposerQuotaTarget() {
    const vh = window.innerHeight || 800;
    let modelBtn = [...document.querySelectorAll('button[data-composer-navigation-target="reasoning"]')].find(isVisibleElement) || null;
    if (!modelBtn) {
      const btns = [...document.querySelectorAll('button')];
      modelBtn = btns.find((b) => {
        if (!isVisibleElement(b)) return false;
        const r = b.getBoundingClientRect();
        return r.width > 40 && r.height > 18 && r.top > vh * 0.52 && /GPT-|o3|o4|Astra|Spark|Codex/i.test(b.textContent || '');
      }) || null;
    }
    if (!modelBtn) return null;

    // Walk up past the model button's internal wrapper spans (`display:contents` or single-child flex wrappers)
    // until we reach the horizontal composer footer row that contains sibling controls (+ / Approve / Model / Mic / Send).
    let child = modelBtn;
    let parent = child.parentElement;
    for (let depth = 0; depth < 14 && parent && parent !== document.body; depth++) {
      const cs = getComputedStyle(parent);
      const isContents = cs.display === 'contents';
      const isSingleChild = parent.children.length <= 1;
      const isModelInnerSpan = parent.tagName === 'SPAN' && parent.children.length <= 2;
      if (!isContents && !isSingleChild && !isModelInnerSpan && cs.display.includes('flex') && cs.flexDirection !== 'column') {
        return { parent, before: child };
      }
      child = parent;
      parent = parent.parentElement;
    }
    return null;
  }

  function cleanCodexMsgText(raw) {
    return String(raw || '')
      .replace(/^(?:(?:Вы сказали|You said|ChatGPT сказал|ChatGPT said|Codex сказал|Codex said)\s*:?\s*(?:Вы|You|ChatGPT|Codex)?\s*)+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Inserts text cleanly into Codex Desktop's ProseMirror composer (`Работайте с Codex`),
   * focusing the editor and triggering native input events so Enter/Send works immediately.
   */
  function insertTextIntoCodexComposer(text) {
    const str = String(text || '');
    if (!str) return false;
    const ed = [...document.querySelectorAll('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea')].find(isVisibleElement)
      || document.querySelector('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea');
    if (!ed) return false;
    try {
      ed.focus();
      if (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT') {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(ed, str);
        else ed.value = str;
        ed.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      // ProseMirror / contenteditable: select existing text & run native insertText command
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(ed);
      sel.removeAllRanges();
      sel.addRange(range);
      let ok = false;
      try { ok = document.execCommand('insertText', false, str); } catch {}
      if (!ok || !(ed.textContent || '').trim()) {
        ed.textContent = str;
        ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: str }));
      }
      ed.focus();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Triggers Codex Desktop's genuine native `/compact` slash command (`thread/compact/start`).
   * Codex registers `id: "compact"` with `requiresEmptyComposer: true` and accepts ZERO extra text:
   * pasting `/compact \n<instructions>` sends it as a normal chat prompt instead of compacting!
   * Therefore we clear the composer, type strictly `/compact`, wait for the native slash listbox,
   * and click the Compact option so Codex actually compacts the thread context.
   */
  async function triggerNativeCodexCompact() {
    const ed = [...document.querySelectorAll('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea')].find(isVisibleElement)
      || document.querySelector('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea');
    if (!ed) return { inserted: false, triggered: false };
    try {
      ed.focus();
      // 1. Clear composer completely (required because `requiresEmptyComposer: true`)
      if (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT') {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(ed, '');
        else ed.value = '';
        ed.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(ed);
        sel.removeAllRanges();
        sel.addRange(range);
        try { document.execCommand('delete', false); } catch {}
      }
      await new Promise((r) => setTimeout(r, 35));

      // 2. Insert strictly `/compact` (zero trailing newline or prompt text!)
      let inserted = false;
      if (ed.tagName === 'TEXTAREA' || ed.tagName === 'INPUT') {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(ed, '/compact');
        else ed.value = '/compact';
        ed.dispatchEvent(new Event('input', { bubbles: true }));
        inserted = true;
      } else {
        ed.focus();
        try { inserted = document.execCommand('insertText', false, '/compact'); } catch {}
        if (!inserted || (ed.textContent || '').trim() !== '/compact') {
          ed.textContent = '/compact';
          ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '/compact' }));
          inserted = true;
        }
      }

      // 3. Poll briefly for Codex's native slash-command listbox (`[role="listbox"] [role="option"]`) and click Compact!
      const findCompactOption = () => {
        const listboxes = [...document.querySelectorAll('[role="listbox"]')].filter(isVisibleElement);
        for (const lb of listboxes) {
          const opts = [...lb.querySelectorAll('[role="option"], button')].filter(isVisibleElement);
          const match = opts.find((o) => {
            const t = (o.textContent || '').toLowerCase();
            return /\bcompact\b|компакт|сжать|сжатие|контекст.*%|context.*%/i.test(t);
          });
          if (match) return match;
          // When composer holds strictly `/compact`, Codex filters the slash listbox down to just the Compact command
          if (opts.length === 1) return opts[0];
        }
        return null;
      };

      for (let attempt = 0; attempt < 6; attempt++) {
        await new Promise((r) => setTimeout(r, 70));
        const opt = findCompactOption();
        if (opt) {
          try {
            opt.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
            opt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
            opt.click();
            return { inserted: true, triggered: true };
          } catch {}
        }
      }
      return { inserted, triggered: false };
    } catch {
      return { inserted: false, triggered: false };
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

  function collectCodexChatMessages() {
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
        items.push({ el, turnIndex: idx++, role, anchorText: text.slice(0, 260) });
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
          items.push({ el, role: 'user', anchorText: text.slice(0, 260), msgId });
        } else {
          // Keep the richest/last assistant text row per OpenCode message ID (skip duplicate thinking/tool sub-rows)
          const prev = msgId ? byAssistantMsgId.get(msgId) : null;
          if (!prev || text.length >= prev.anchorText.length) {
            const rec = { el, role: 'assistant', anchorText: text.slice(0, 260), msgId };
            if (msgId) byAssistantMsgId.set(msgId, rec);
            if (!prev) items.push(rec);
            else Object.assign(prev, rec);
          }
        }
      }
      return {
        scroller: ocScroller,
        items: items.map((it, idx) => ({ el: it.el, turnIndex: idx, role: it.role, anchorText: it.anchorText })),
      };
    }

    const scroller = [...document.querySelectorAll('.thread-scroll-container')].find(isVisibleElement)
      || [...document.querySelectorAll('main')].find((m) => isVisibleElement(m) && m.getBoundingClientRect().width > 200)
      || document.querySelector('.thread-scroll-container');
    const root = scroller || document;
    const primarySel = '[data-transcript-key^="user-item"], [data-transcript-key="assistant-item"][data-local-conversation-final-assistant="true"]';
    let nodes = [...root.querySelectorAll(primarySel)];
    if (!nodes.length) {
      const fallbackSels = [
        '[data-final-response="true"]',
        '[data-message-author-role]',
        'article',
      ];
      for (const sel of fallbackSels) {
        nodes = [...root.querySelectorAll(sel)];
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
      items.push({ el, turnIndex: idx++, role, anchorText });
    }
    return { scroller, items };
  }

  function findVisibleCodexMessages() {
    return collectCodexChatMessages().items.map((x) => x.el);
  }

  function captureActiveViewportMessage() {
    const { items } = collectCodexChatMessages();
    if (!items.length) return null;
    const midY = (window.innerHeight || 800) * 0.45;
    let best = items[items.length - 1];
    let bestDist = Infinity;
    for (const it of items) {
      const r = it.el.getBoundingClientRect();
      if (r.bottom < 40 || r.top > (window.innerHeight || 800)) continue;
      const d = Math.abs((r.top + r.bottom) / 2 - midY);
      if (d < bestDist) { bestDist = d; best = it; }
    }
    return {
      turnIndex: best.turnIndex,
      role: best.role,
      anchorText: best.anchorText,
    };
  }

  function scrollToCodexBookmark(item) {
    const { items } = collectCodexChatMessages();
    if (!items.length) return false;
    const needle = cleanCodexMsgText(item?.anchorText || '').slice(0, 64).toLowerCase();
    let hit = null;
    if (needle) {
      hit = items.find((m) => m.anchorText.toLowerCase().includes(needle));
    }
    if (!hit && Number.isInteger(item?.turnIndex) && item.turnIndex >= 0 && item.turnIndex < items.length) {
      hit = items[item.turnIndex];
    }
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

  /**
   * Walks React fiber from visible `[data-transcript-key]` turns anywhere in the document
   * (Codex Desktop renders multiple `<main>` containers; the active chat is often NOT the first `<main>`!).
   */
  function extractCodexFiberThread() {
    try {
      const visibleTKeys = [...document.querySelectorAll('[data-transcript-key]')].filter((el) => {
        if (!isVisibleElement(el)) return false;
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
  function detectLiveCodexRoute() {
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
        const rowTitle = String(activeRow.getAttribute('data-app-action-sidebar-thread-title') || document.title || '');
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
    // Codex Desktop already ships 65+ native UI languages; keep header ultra-clean (4 controls: Search, Memory, Context %, Info)
    // and auto-sync CrossMem language with Codex's active UI locale (manual override remains in `i -> Info`).
    const showLangPill = Boolean(opts.showLangPill);
    let popoverOpen = false;
    let activeSubPop = ''; // '' | 'bookmarks' | 'quota'
    let langMenuOpen = false;
    let lastNativeLocale = '';
    let activeAnchorEl = null;
    let liveBookmarks = [];
    let liveBookmarksLoaded = false;
    let liveQuota = null;
    let chatSwitching = false;
    let chatSwitchSafetyTimer = null;
    const dismissedCtxAlerts = new Set();
    let activeCtxAlertKey = '';
    let lastHookInjectSeenTs = 0;
    let chrPulseActive = false;
    let chrPulseTimer = null;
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

    // 1. Build Topbar Shadow Host (MUST explicitly override Codex toolbar's `pointer-events: none` + `drag`!)
    const barHost = document.createElement('div');
    barHost.id = 'crossmem-codex-topbar-host';
    barHost.className = 'no-drag pointer-events-auto';
    barHost.setAttribute('data-crossmem-topbar', '1');
    const BAR_INLINE_STYLE = 'pointer-events:auto !important;-webkit-app-region:no-drag !important;app-region:no-drag !important;';
    barHost.style.cssText = BAR_INLINE_STYLE;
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
    const chrBusySpin = document.createElement('span');
    chrBusySpin.className = 'cm-chr-busy-spin';
    chrBusySpin.setAttribute('aria-hidden', 'true');
    chrBusySpin.appendChild(createSvg('hourglass'));
    btnChr.append(createSvg('dossier'), chrCountEl, chrBusySpin);

    const btnBm = document.createElement('button');
    btnBm.type = 'button';
    btnBm.className = 'cm-bm';
    btnBm.setAttribute('data-cm-btn', 'bookmarks');
    const bmCountEl = document.createElement('span');
    bmCountEl.style.display = 'none';
    btnBm.append(createSvg('bookmark'), bmCountEl);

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
    idot.setAttribute('aria-hidden', 'true');
    btnInfo.append(createSvg('sliders'), idot);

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
    strip.append(btnSearch, btnChr, btnBm, btnCtx, btnInfo, langBox, sep);
    barShadow.append(barStyle, strip);

    // 1b. Build 1-in-1 AntiGravity Composer Quota HUD (mounts in bottom composer next to model selector!)
    const composerQuotaHost = document.createElement('span');
    composerQuotaHost.id = 'crossmem-codex-composer-quota-host';
    composerQuotaHost.className = 'no-drag pointer-events-auto';
    composerQuotaHost.setAttribute('data-crossmem-composer-quota', '1');
    composerQuotaHost.style.cssText = 'pointer-events:auto !important;-webkit-app-region:no-drag !important;';
    const composerQuotaShadow = composerQuotaHost.attachShadow({ mode: 'open' });
    const composerQuotaStyle = document.createElement('style');
    composerQuotaStyle.textContent = COMPOSER_QUOTA_STYLES;
    const btnQuota = document.createElement('button');
    btnQuota.type = 'button';
    btnQuota.className = 'cm-cq-btn hidden';
    btnQuota.setAttribute('data-cm-btn', 'quota');
    const quotaDualWrap = document.createElement('div');
    quotaDualWrap.className = 'cm-cq-dual';
    btnQuota.appendChild(quotaDualWrap);
    composerQuotaShadow.append(composerQuotaStyle, btnQuota);

    // 1c. Build Floating Per-Message Inline Bookmark Stage (1-in-1 AntiGravity Features: hover any chat message!)
    const bmStageHost = document.createElement('div');
    bmStageHost.id = 'crossmem-codex-bm-stage-host';
    bmStageHost.setAttribute('data-crossmem-bm-stage', '1');
    const bmStageShadow = bmStageHost.attachShadow({ mode: 'open' });
    const bmStageStyle = document.createElement('style');
    bmStageStyle.textContent = INLINE_BM_STAGE_STYLES;
    const bmBadgesLayer = document.createElement('div');
    bmBadgesLayer.style.cssText = 'position:relative;width:100%;height:100%;pointer-events:none;';
    const bmInlineEditor = document.createElement('div');
    bmInlineEditor.className = 'cm-ibm-editor';
    const bmEdInput = document.createElement('input');
    bmEdInput.type = 'text';
    bmEdInput.className = 'cm-ibm-ed-inp';
    const bmEdRow = document.createElement('div');
    bmEdRow.className = 'cm-ibm-ed-row';
    const bmEdSave = document.createElement('button');
    bmEdSave.type = 'button';
    bmEdSave.className = 'cm-ibm-ed-btn';
    const bmEdDel = document.createElement('button');
    bmEdDel.type = 'button';
    bmEdDel.className = 'cm-ibm-ed-del';
    bmEdRow.append(bmEdSave, bmEdDel);
    bmInlineEditor.append(bmEdInput, bmEdRow);
    bmStageShadow.append(bmStageStyle, bmBadgesLayer);

    // 2. Build Overlay Shadow Host (Floating Popover + Bookmarks/Quota Sub-popovers + 12-Lang Dropdown)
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

    const subPop = document.createElement('div');
    subPop.className = 'cm-subpop';
    subPop.setAttribute('role', 'dialog');

    const langPop = document.createElement('div');
    langPop.className = 'cm-lang-pop';
    langPop.setAttribute('role', 'menu');

    // One-time polite 72h GitHub Star prompt floating cleanly in bottom-right of Codex Desktop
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
    const cstStarBtn = document.createElement('button');
    cstStarBtn.type = 'button';
    cstStarBtn.className = 'cm-cst-btn star';
    const cstAlreadyBtn = document.createElement('button');
    cstAlreadyBtn.type = 'button';
    cstAlreadyBtn.className = 'cm-cst-btn';
    cstActions.append(cstStarBtn, cstAlreadyBtn);
    starToastEl.append(cstHead, cstBody, cstActions);

    // 1-in-1 AntiGravity Context Auto-Alert Toast (fires when chat context hits user's ctxAlertThreshold)
    const ctxAlertEl = document.createElement('div');
    ctxAlertEl.className = 'cm-ctx-alert-toast';
    ctxAlertEl.setAttribute('role', 'alert');
    ctxAlertEl.setAttribute('data-cm-ctx-alert-toast', '1');
    const caHead = document.createElement('div');
    caHead.className = 'cm-cst-head';
    const caTitle = document.createElement('span');
    caTitle.className = 'cm-cst-title';
    const caDot = document.createElement('span');
    caDot.className = 'cm-ctx-alert-dot';
    const caTitleTxt = document.createElement('span');
    caTitle.append(caDot, caTitleTxt);
    const caX = document.createElement('button');
    caX.type = 'button';
    caX.className = 'cm-cst-x';
    caX.setAttribute('aria-label', 'Close');
    caX.textContent = '✕';
    caHead.append(caTitle, caX);
    const caBar = document.createElement('div');
    caBar.className = 'cm-ctx-alert-bar';
    const caFill = document.createElement('div');
    caFill.className = 'cm-ctx-alert-fill';
    caBar.appendChild(caFill);
    const caBody = document.createElement('div');
    caBody.className = 'cm-cst-body';
    const caActions = document.createElement('div');
    caActions.className = 'cm-cst-actions';
    const caCompactBtn = document.createElement('button');
    caCompactBtn.type = 'button';
    caCompactBtn.className = 'cm-cst-btn primary';
    const caDismissBtn = document.createElement('button');
    caDismissBtn.type = 'button';
    caDismissBtn.className = 'cm-cst-btn';
    caActions.append(caCompactBtn, caDismissBtn);
    ctxAlertEl.append(caHead, caBar, caBody, caActions);

    popShadow.append(popShellStyle, popCard, subPop, langPop, bmInlineEditor, starToastEl, ctxAlertEl);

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

    function updateHeaderButtons() {
      const s = lastSnap;
      const lbl = s.labels || {};
      const up = s.uiPrefs || {};
      const mod = s.modules || {};

      // Explicit MCP + Web UI Only mode: hide all IDE overlay widgets cleanly while leaving MCP + 127.0.0.1:39229 live!
      if (up.overlayEnabled === false) {
        barHost.style.display = 'none';
        composerQuotaHost.style.display = 'none';
        bmStageHost.style.display = 'none';
        try { ctxAlertEl.classList.remove('open'); } catch {}
        return;
      }
      barHost.style.display = '';

      // Apply live Chat & Module visibility toggles 1-in-1 with AntiGravity Features!
      btnSearch.style.display = mod.smartSearch !== false ? '' : 'none';
      btnChr.style.display = mod.projectMemoryEnabled !== false ? '' : 'none';
      btnBm.style.display = up.bookmarksEnabled !== false ? '' : 'none';
      btnCtx.style.display = (up.ctxEnabled !== false && up.ctxTopbarIndicator !== false && mod.smartCompactEnabled !== false) ? '' : 'none';
      langBox.style.display = (showLangPill || up.showLangPill === true) ? '' : 'none';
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
        chrCountEl.textContent = '…';

        btnBm.className = 'cm-bm is-loading';
        btnBm.title = isRu ? 'Обновление закладок…' : 'Updating bookmarks…';
        btnBm.setAttribute('aria-label', btnBm.title);
        btnBm.setAttribute('aria-pressed', String(activeSubPop === 'bookmarks'));
        bmCountEl.textContent = '';
        bmCountEl.style.display = 'none';

        btnCtx.className = 'cm-ctx is-loading';
        btnCtx.title = isRu ? 'Загрузка контекста чата…' : 'Loading chat context…';
        btnCtx.setAttribute('aria-label', btnCtx.title);
        btnCtx.setAttribute('aria-pressed', String(popoverOpen && s.view === 'compact'));
        ctxFill.style.width = '42%';
        ctxPctEl.textContent = '…';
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
          const pulseNow = Boolean(chrPulseActive);
          btnChr.className = 'cm-chr' + (s.chrModeCls ? ` ${s.chrModeCls}` : '') + (isBusy ? ' rec-sync' : '') + (pulseNow ? ' rec-pulse' : '');
          const busyNote = isBusy ? (isRu ? ' · идёт разбор…' : ' · analyzing…') : '';
          btnChr.title = `${lbl.navMemory || 'Project Memory'}${s.projLabel ? ` · ${s.projLabel}` : ''}${busyNote}`;
          btnChr.setAttribute('aria-label', btnChr.title);
          btnChr.setAttribute('aria-pressed', String(popoverOpen && s.view === 'chronicle'));
          chrCountEl.textContent = String(s.focusCount || 0);
        }

        const bmCnt = liveBookmarksLoaded ? liveBookmarks.length : Number(controller.state?.overview?.bookmarksCount || 0);
        btnBm.className = 'cm-bm' + (bmCnt > 0 ? ' has-items' : '');
        btnBm.title = isRu ? `Закладки чата (${bmCnt})` : `Chat Bookmarks (${bmCnt})`;
        btnBm.setAttribute('aria-label', btnBm.title);
        btnBm.setAttribute('aria-pressed', String(activeSubPop === 'bookmarks'));
        bmCountEl.textContent = bmCnt > 0 ? String(bmCnt) : '';
        bmCountEl.style.display = bmCnt > 0 ? 'inline' : 'none';

        const pct = Math.max(0, Math.min(99, Number(s.ctxPct || 0)));
        const thresh = Math.max(50, Math.min(95, Number(up.ctxAlertThreshold || 80)));
        const warnAt = Math.max(45, thresh - 15);
        const lvl = pct >= thresh ? ' lvl-crit' : (pct >= warnAt ? ' lvl-warn' : '');
        btnCtx.className = 'cm-ctx' + lvl;
        btnCtx.title = s.ctxTooltip || `Context: ${pct}%`;
        btnCtx.setAttribute('aria-label', btnCtx.title);
        btnCtx.setAttribute('aria-pressed', String(popoverOpen && s.view === 'compact'));
        ctxFill.style.width = `${pct > 0 ? Math.max(8, pct) : 6}%`;
        ctxPctEl.textContent = `${pct}%`;
      }

      // Live Codex Quota HUD in bottom composer bar (1-in-1 AntiGravity 5h/1w dual-track bars!)
      const quotaVisible = up.overlayEnabled !== false && up.quotaEnabled !== false && mod.quotaEnabled !== false;
      const q = liveQuota || controller.state?.overview?.quota || null;
      if (quotaVisible && q && q.available && Array.isArray(q.windows) && q.windows.length > 0) {
        const ordered = [];
        if (q.fiveHour) ordered.push(q.fiveHour);
        if (q.weekly && q.weekly !== q.fiveHour) ordered.push(q.weekly);
        if (!ordered.length) ordered.push(...q.windows.slice(0, 2));

        btnQuota.className = 'cm-cq-btn';
        btnQuota.setAttribute('aria-pressed', String(activeSubPop === 'quota'));
        quotaDualWrap.innerHTML = '';
        for (const w of ordered) {
          const line = document.createElement('div');
          line.className = 'cm-cq-line';
          line.setAttribute('data-quota-win', w.shortLabel);
          const tag = document.createElement('span');
          tag.className = 'cm-cq-tag';
          tag.textContent = w.shortLabel;
          const cap = document.createElement('span');
          cap.className = 'cm-cq-cap';
          const remTrack = document.createElement('span');
          remTrack.className = 'cm-cq-rem';
          const remFill = document.createElement('span');
          remFill.className = 'cm-cq-rem-fill';
          remFill.style.width = `${Math.max(w.remainingPercent > 0 ? 3 : 0, Math.min(100, w.remainingPercent))}%`;
          remFill.style.background = quotaRemainColor(w.remainingPercent);
          remTrack.appendChild(remFill);
          const timeTrack = document.createElement('span');
          timeTrack.className = 'cm-cq-time';
          const timeFill = document.createElement('span');
          timeFill.className = 'cm-cq-time-fill';
          const tPct = computeWindowTimePct(w);
          timeFill.style.width = `${Math.max(2, Math.min(100, tPct))}%`;
          timeFill.style.opacity = w.resetsAtMs ? '0.92' : '0.32';
          timeTrack.appendChild(timeFill);
          cap.append(remTrack, timeTrack);
          const pctSpan = document.createElement('span');
          pctSpan.className = 'cm-cq-pct';
          pctSpan.textContent = `${w.remainingPercent}%`;
          line.append(tag, cap, pctSpan);
          quotaDualWrap.appendChild(line);
        }
        const parts = ordered.map((w) => `${w.shortLabel}: ${w.remainingPercent}%${w.resetsIn ? ` (${w.resetsIn})` : ''}`);
        const hostTitle = hostSource === 'opencode'
          ? (isRu ? 'Лимиты OpenCode' : 'OpenCode Limits')
          : (isRu ? 'Квота Codex' : 'Codex Quota');
        const legend = (hostSource === 'opencode' && q.limitMode === 'context_limit')
          ? (isRu ? 'верхняя полоска = остаток окна модели · нижняя = запас до автосжатия' : 'top bar = model context remaining · bottom = headroom before auto-compact')
          : (isRu ? 'верхняя полоска = остаток · нижняя индиго = время до сброса' : 'top bar = remaining · bottom indigo = time until reset');
        btnQuota.title = `${hostTitle} · ${parts.join(' · ')} · ${legend}`;
        btnQuota.setAttribute('aria-label', btnQuota.title);
        ensureComposerQuotaMounted();
      } else {
        btnQuota.className = 'cm-cq-btn hidden';
      }

      const hasDiagErr = s.diagOverall === 'error';
      const hasTrustWarn = Boolean(s.codexTrustPending);
      btnInfo.className = 'cm-info' + (hasDiagErr ? ' has-err' : (hasTrustWarn ? ' has-warn' : (s.hasUpdate ? ' has-upd' : '')));
      btnInfo.title = hasDiagErr
        ? (isRu ? '⚠ Обнаружен сбой — нажмите для самодиагностики' : '⚠ Issue detected — click for Self-Diagnostics')
        : (hasTrustWarn
          ? (s.codexTrustTip || (isRu ? '🔐 Автопамять Codex ждёт 1 клик Trust — нажмите для инструкции' : '🔐 Codex auto-memory needs 1-click Trust — click for steps'))
          : (lbl.navSettings || 'Settings & Info'));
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

    function closeSubPop() {
      activeSubPop = '';
      subPop.classList.remove('open');
      updateHeaderButtons();
    }

    function closePopover() {
      popoverOpen = false;
      popCard.classList.remove('open');
      closeSubPop();
      updateHeaderButtons();
    }

    let bmReqSeq = 0;
    async function refreshBookmarks() {
      if (typeof adapter.getBookmarks !== 'function') return;
      const myBmSeq = ++bmReqSeq;
      const sid = controller.state?.sessionUid || '';
      if (!sid) { liveBookmarks = []; liveBookmarksLoaded = true; updateHeaderButtons(); return; }
      try {
        const res = await adapter.getBookmarks({ sessionUid: sid });
        if (myBmSeq !== bmReqSeq) return;
        liveBookmarks = Array.isArray(res?.items) ? res.items : [];
        liveBookmarksLoaded = true;
      } catch {
        if (myBmSeq !== bmReqSeq) return;
        liveBookmarks = [];
      }
      updateHeaderButtons();
      if (activeSubPop === 'bookmarks') renderBookmarksSubPop();
      renderInlineBmStageNow();
    }

    async function refreshQuota(force = false) {
      if (typeof adapter.getQuota !== 'function') return;
      try {
        const res = await adapter.getQuota({
          source: hostSource,
          sessionUid: controller.state?.sessionUid || '',
          force,
        });
        if (res && res.available) liveQuota = res;
      } catch {}
      updateHeaderButtons();
      if (activeSubPop === 'quota') renderQuotaSubPop();
    }

    function renderBookmarksSubPop() {
      const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      const sid = controller.state?.sessionUid || '';
      subPop.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'cm-sp-head';
      const title = document.createElement('div');
      title.className = 'cm-sp-title';
      title.append(createSvg('bookmark'), document.createTextNode(isRu ? 'Закладки чата' : 'Chat Bookmarks'));
      const badge = document.createElement('span');
      badge.className = 'cm-sp-badge';
      badge.textContent = String(liveBookmarks.length);
      head.append(title, badge);
      subPop.appendChild(head);

      if (chatSwitching || lastSnap.switchingChat || (!liveBookmarksLoaded && sid)) {
        const loading = document.createElement('div');
        loading.className = 'cm-sp-muted';
        loading.textContent = isRu ? 'Обновление закладок чата…' : 'Updating chat bookmarks…';
        subPop.appendChild(loading);
        return;
      }

      if (!sid) {
        const empty = document.createElement('div');
        empty.className = 'cm-sp-muted';
        empty.textContent = isRu
          ? 'Откройте диалог с сообщениями, чтобы сохранять закладки.'
          : 'Open a chat with messages to save bookmarks.';
        subPop.appendChild(empty);
        return;
      }

      const addRow = document.createElement('div');
      addRow.className = 'cm-bm-add';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'cm-bm-inp';
      inp.placeholder = isRu ? 'Заметка (необяз.)…' : 'Note (optional)…';
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'cm-bm-btn';
      addBtn.textContent = isRu ? '+ Закладка' : '+ Bookmark';
      const doSave = async () => {
        const cap = captureActiveViewportMessage();
        const anchor = cap?.anchorText || (isRu ? 'Позиция в чате' : 'Chat position');
        await adapter.saveBookmark({
          sessionUid: sid,
          source: hostSource,
          projectKey: controller.state?.projectKey || '',
          turnIndex: cap ? cap.turnIndex : -1,
          role: cap ? cap.role : 'assistant',
          anchorText: anchor,
          note: inp.value.trim(),
        });
        inp.value = '';
        await refreshBookmarks();
      };
      addBtn.addEventListener('click', (e) => { e.stopPropagation(); void doSave(); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void doSave(); } });
      addRow.append(inp, addBtn);
      subPop.appendChild(addRow);

      if (!liveBookmarks.length) {
        const hint = document.createElement('div');
        hint.className = 'cm-sp-muted';
        hint.textContent = isRu
          ? 'Закладок в этом чате пока нет. Прокрутите к нужному ответу и нажмите «+ Закладка» — они сохранятся в общей базе CrossMem.'
          : 'No bookmarks in this chat yet. Scroll to any message and click "+ Bookmark" — stored in shared CrossMem DB.';
        subPop.appendChild(hint);
        return;
      }

      const list = document.createElement('div');
      list.className = 'cm-bm-list';
      for (const bm of liveBookmarks) {
        const row = document.createElement('div');
        row.className = 'cm-bm-item';
        const body = document.createElement('div');
        body.className = 'cm-bm-body';
        if (bm.note) {
          const n = document.createElement('div');
          n.className = 'cm-bm-note';
          n.textContent = bm.note;
          body.appendChild(n);
        }
        const sn = document.createElement('div');
        sn.className = 'cm-bm-snip';
        const cleanSnip = cleanCodexMsgText(bm.anchorText || '');
        sn.textContent = (bm.role === 'user' ? '👤 ' : '🤖 ') + (cleanSnip || `#${bm.turnIndex + 1}`);
        body.appendChild(sn);
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          scrollToCodexBookmark(bm);
          closeSubPop();
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'cm-bm-del';
        del.title = isRu ? 'Удалить закладку' : 'Delete bookmark';
        del.textContent = '×';
        del.addEventListener('click', async (e) => {
          e.stopPropagation();
          await adapter.deleteBookmark({ id: bm.id });
          await refreshBookmarks();
        });
        row.append(body, del);
        list.appendChild(row);
      }
      subPop.appendChild(list);
    }

    function renderQuotaSubPop() {
      const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      const q = liveQuota || controller.state?.overview?.quota || null;
      const isOc = hostSource === 'opencode';
      subPop.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'cm-sp-head';
      const title = document.createElement('div');
      title.className = 'cm-sp-title';
      title.textContent = isOc
        ? (isRu ? 'Лимиты OpenCode' : 'OpenCode Limits')
        : (isRu ? 'Лимиты Codex' : 'Codex Rate Limits');
      const badge = document.createElement('span');
      badge.className = 'cm-sp-badge';
      badge.textContent = String(q?.planType || (isOc ? 'opencode' : 'codex')).slice(0, 26).toUpperCase();
      head.append(title, badge);
      subPop.appendChild(head);

      const wins = Array.isArray(q?.windows) ? q.windows : [];
      for (const w of wins) {
        const card = document.createElement('div');
        card.className = 'cm-q-row';
        const top = document.createElement('div');
        top.className = 'cm-q-top';
        const name = w.kind === '5h'
          ? (isRu ? '5-часовой лимит (5h)' : '5-hour window (5h)')
          : (w.kind === '1w'
            ? (isRu ? 'Недельный лимит (1w)' : 'Weekly limit (1w)')
            : (w.kind === '30d'
              ? (isRu ? 'Месячный лимит (30d)' : 'Monthly limit (30d)')
              : (w.kind === 'budget'
                ? (isRu ? 'Бюджет провайдера' : 'Provider budget')
                : (w.kind === 'ctx'
                  ? (isRu ? 'Остаток окна контекста (ctx)' : 'Context window remaining (ctx)')
                  : `${w.shortLabel}`))));
        const leftLbl = document.createElement('span');
        leftLbl.textContent = name;
        const pctLbl = document.createElement('span');
        pctLbl.textContent = isRu ? `Осталось ${w.remainingPercent}%` : `${w.remainingPercent}% left`;
        top.append(leftLbl, pctLbl);

        const cap = document.createElement('div');
        cap.className = 'cm-q-cap';
        const bar = document.createElement('div');
        bar.className = 'cm-q-bar';
        const fill = document.createElement('div');
        const fillCls = w.remainingPercent <= 15 ? ' crit' : (w.remainingPercent <= 35 ? ' warn' : '');
        fill.className = 'cm-q-fill' + fillCls;
        fill.style.width = `${Math.max(3, w.remainingPercent)}%`;
        bar.appendChild(fill);
        const tBar = document.createElement('div');
        tBar.className = 'cm-q-time';
        const tFill = document.createElement('div');
        tFill.className = 'cm-q-time-fill';
        const tPct = computeWindowTimePct(w);
        tFill.style.width = `${Math.max(2, Math.min(100, tPct))}%`;
        tBar.appendChild(tFill);
        cap.append(bar, tBar);

        const meta = document.createElement('div');
        meta.className = 'cm-sp-muted';
        if (w.kind === 'ctx') {
          const remStr = fmtTok(w.remainingTokens || Math.max(0, (w.contextWindow || 0) - (w.usedTokens || 0)));
          const limStr = fmtTok(w.contextWindow || 0);
          const trigStr = w.compactionTrigger ? ` · ${isRu ? 'автосжатие при' : 'auto-compact at'} ${fmtTok(w.compactionTrigger)}` : '';
          meta.textContent = isRu
            ? `Свободно ${remStr} из ${limStr} токенов${trigStr}`
            : `${remStr} of ${limStr} tokens free${trigStr}`;
        } else {
          const winSpan = w.kind === '5h' ? '5h' : (w.kind === '1w' ? '7d' : (w.kind === '30d' ? '30d' : w.shortLabel));
          meta.textContent = (isRu ? `Использовано ${w.usedPercent}%` : `Used ${w.usedPercent}%`)
            + (w.resetsIn ? (isRu ? ` · сброс через ${w.resetsIn} (${tPct}% от ${winSpan})` : ` · resets in ${w.resetsIn} (${tPct}% of ${winSpan})`) : '');
        }
        card.append(top, cap, meta);
        subPop.appendChild(card);
      }

      const foot = document.createElement('div');
      foot.className = 'cm-sp-muted';
      if (isOc && q?.limitMode === 'context_limit') {
        foot.textContent = isRu
          ? 'Текущий провайдер в OpenCode не передаёт 5h/1w квоту — показан точный остаток окна модели. При переключении на провайдера с квотой 5h/1w появятся автоматически.'
          : 'Current OpenCode provider does not report 5h/1w rate limits — showing exact model context remaining. Switching to a rate-limited provider shows 5h/1w windows automatically.';
      } else if (isOc) {
        foot.textContent = isRu
          ? 'Верхняя полоска = остаток · нижняя индиго = время до сброса. Читается напрямую из локального сервиса OpenCode.'
          : 'Top bar = remaining · bottom indigo = time until reset. Read directly from local OpenCode service.';
      } else {
        foot.textContent = isRu
          ? 'Верхняя полоска = остаток · нижняя индиго = время до сброса. Читается локально из Codex (0 запросов к OpenAI).'
          : 'Top bar = remaining · bottom indigo = time until reset. Read locally from Codex telemetry (0 OpenAI calls).';
      }
      subPop.appendChild(foot);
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
      positionCard(activeAnchorEl, subPop, 390);
      subPop.classList.add('open');
      updateHeaderButtons();
    }

    function openOrToggleView(view, anchorEl) {
      langMenuOpen = false;
      langPop.classList.remove('open');
      if (activeSubPop) closeSubPop();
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

    // 3. Mount Unified CrossMem UI inside the floating Shadow-DOM popover
    //    with native Codex composer integration for Smart /compact & New-Chat Handoff!
    const wrappedAdapter = {
      ...adapter,
      async sendToChat(promptText, meta = {}) {
        const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
        const txt = String(promptText || '').trim();
        if (!txt) return { ok: false, message: isRu ? 'Пустая инструкция сжатия.' : 'Empty compact prompt.' };
        closePopover();
        await new Promise((r) => setTimeout(r, 80));

        // Codex Desktop's `/compact` (`requiresEmptyComposer: true` -> `thread/compact/start`) takes NO text instructions!
        // Pasting `/compact \n<3KB>` sends it as a normal user prompt instead of compacting the thread.
        if (hostSource === 'codex') {
          const backupTxt = String(meta?.handoffMarkdown || txt).trim();
          try { await navigator.clipboard?.writeText?.(backupTxt); } catch {}
          const res = await triggerNativeCodexCompact();
          if (res.triggered) {
            return {
              ok: true,
              inserted: true,
              triggered: true,
              message: isRu
                ? (meta?.checkpointSaved
                  ? '✓ Тезисы сохранены в память проекта · запущено нативное сжатие Codex (/compact)!'
                  : '✓ Запущено нативное сжатие Codex (/compact)!')
                : (meta?.checkpointSaved
                  ? '✓ Checkpoint saved to Project Memory · native Codex /compact triggered!'
                  : '✓ Native Codex /compact triggered!'),
            };
          }
          return {
            ok: true,
            inserted: res.inserted,
            triggered: false,
            message: isRu
              ? '✓ Тезисы сохранены · выберите «Компактизировать» (/compact) в пустом поле ввода и нажмите Enter'
              : '✓ Checkpoint saved · select Compact (/compact) from the empty composer slash menu and press Enter',
          };
        }

        try { await navigator.clipboard?.writeText?.(txt); } catch {}
        const inserted = insertTextIntoCodexComposer(txt);
        return {
          ok: true,
          inserted,
          message: inserted
            ? (isRu ? '✓ Инструкция /compact вставлена в поле ввода — нажмите Enter (↑)' : '✓ /compact inserted into composer — press Enter (↑)')
            : (isRu ? '✓ Инструкция /compact скопирована — вставьте (Ctrl+V) в поле ввода' : '✓ /compact copied — paste (Ctrl+V) into composer'),
        };
      },
      async moveToNewChat(handoffText) {
        const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
        const txt = String(handoffText || '').trim();
        if (!txt) return { ok: false, message: isRu ? 'Пустой конспект.' : 'Empty handoff brief.' };
        try { await navigator.clipboard?.writeText?.(txt); } catch {}
        closePopover();
        const newChatRe = /^(?:Новый чат|Новая тема|Новый поток|New chat|New thread)$/i;
        const newChatBtn = [...document.querySelectorAll('button, a')].find((b) => {
          const candidates = [b.textContent, b.getAttribute?.('aria-label'), b.getAttribute?.('title')];
          return candidates.some((c) => newChatRe.test(String(c || '').trim()));
        });
        if (newChatBtn) {
          try { newChatBtn.click(); } catch {}
          await new Promise((r) => setTimeout(r, 480));
          const inserted = insertTextIntoCodexComposer(txt);
          if (inserted) {
            return {
              ok: true,
              inserted: true,
              message: isRu ? '✓ Открыт новый чат — конспект вставлен в поле ввода' : '✓ New chat opened — handoff brief inserted',
            };
          }
        }
        return {
          ok: true,
          inserted: false,
          message: isRu ? '✓ Конспект скопирован — откройте «Новый чат» и нажмите Ctrl+V' : '✓ Handoff copied — open New chat and press Ctrl+V',
        };
      },
    };

    const fmtTok = (n) => {
      const v = Number(n || 0);
      if (v >= 100000) return `${Math.round(v / 1000)}k`;
      if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
      return String(Math.round(v));
    };

    const syncCtxAlertToast = () => {
      const s = lastSnap || {};
      const up = s.uiPrefs || {};
      const mod = s.modules || {};
      const pct = Math.max(0, Math.min(99, Number(s.ctxPct || 0)));
      const thresh = Math.max(50, Math.min(95, Number(up.ctxAlertThreshold || 80)));
      const isSwitching = chatSwitching || Boolean(s.switchingChat);
      const shouldShow = (
        up.overlayEnabled !== false
        && up.ctxEnabled !== false
        && up.ctxAutoAlert !== false
        && mod.smartCompactEnabled !== false
        && !isSwitching
        && !s.isNewEmptyChat
        && !popoverOpen
        && pct >= thresh
      );
      if (!shouldShow) {
        ctxAlertEl.classList.remove('open');
        return;
      }
      const key = `${s.sessionUid || 'chat'}:${thresh}:${Math.floor(pct / 10)}`;
      if (dismissedCtxAlerts.has(key)) {
        ctxAlertEl.classList.remove('open');
        return;
      }
      activeCtxAlertKey = key;
      const lbl = s.labels || {};
      const color = pct >= Math.min(95, thresh + 8) ? '#f87171' : '#fbbf24';
      caDot.style.background = color;
      caFill.style.background = color;
      caFill.style.width = `${pct}%`;
      caTitleTxt.textContent = String(lbl.ctxAlertTitle || 'Chat context at {pct}%').replace(/\{pct\}/g, String(pct));
      caBody.textContent = String(lbl.ctxAlertBody || '{used} / {limit} tokens used. Run Smart /compact to keep replies sharp.')
        .replace(/\{used\}/g, fmtTok(s.ctxTokensUsed))
        .replace(/\{limit\}/g, fmtTok(s.ctxLimit || 258400));
      caCompactBtn.textContent = `✂ ${lbl.ctxAlertCompact || 'Smart /compact'}`;
      caDismissBtn.textContent = lbl.ctxAlertDismiss || 'Later';
      caX.setAttribute('aria-label', lbl.close || (s.lang === 'ru' ? 'Закрыть' : 'Close'));
      ctxAlertEl.classList.add('open');
    };
    const dismissCtxAlert = () => {
      if (activeCtxAlertKey) dismissedCtxAlerts.add(activeCtxAlertKey);
      ctxAlertEl.classList.remove('open');
    };
    caX.addEventListener('click', (e) => { e.stopPropagation(); dismissCtxAlert(); });
    caDismissBtn.addEventListener('click', (e) => { e.stopPropagation(); dismissCtxAlert(); });
    caCompactBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissCtxAlert();
      openOrToggleView('compact', btnCtx);
    });

    const syncStarToast = () => {
      const due = Boolean(lastSnap?.starPromptDue);
      if (!due) {
        starToastEl.classList.remove('open');
        return;
      }
      const lbl = lastSnap.labels || {};
      cstTitleTxt.textContent = lbl.starToastTitle || 'Enjoying CrossMem?';
      cstBody.textContent = lbl.starToastBody || 'If shared cross-IDE memory saves you time, a quick GitHub Star helps keep this open-source tool growing!';
      cstStarBtn.textContent = `★ ${lbl.starCta || 'Star on GitHub'}`;
      cstAlreadyBtn.textContent = `✓ ${lbl.starAlready || 'Already starred'}`;
      cstX.setAttribute('aria-label', lbl.close || (lastSnap.lang === 'ru' ? 'Закрыть' : 'Close'));
      starToastEl.classList.add('open');
    };
    cstX.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: false, showThanks: false }); });
    cstStarBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: true, showThanks: true }); });
    cstAlreadyBtn.addEventListener('click', (e) => { e.stopPropagation(); starToastEl.classList.remove('open'); controller.dismissStarPrompt?.({ openRepo: false, showThanks: true }); });

    const controller = globalScope.mountCrossmemUnifiedUi(wrappedAdapter, {
      root: popInner,
      styleRoot: popShadow,
      hideTopbar: true,
      hostSource,
      allowSessionPicker: false,
      initialTab: 'chronicle',
      onClose: closePopover,
      onStateSync: (snap) => {
        lastSnap = snap;
        const hookTs = Number(snap?.lastHookInjectionTs || 0);
        if (hookTs > 0 && lastHookInjectSeenTs > 0 && hookTs > lastHookInjectSeenTs) {
          chrPulseActive = true;
          if (chrPulseTimer) clearTimeout(chrPulseTimer);
          chrPulseTimer = setTimeout(() => {
            chrPulseActive = false;
            chrPulseTimer = null;
            updateHeaderButtons();
          }, 3600);
        }
        if (hookTs > 0) lastHookInjectSeenTs = hookTs;
        if (snap && snap.switchingChat === false && chatSwitching) {
          chatSwitching = false;
          if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }
        }
        updateHeaderButtons();
        syncStarToast();
        syncCtxAlertToast();
      },
    });

    btnSearch.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('search', btnSearch); });
    btnChr.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('chronicle', btnChr); });
    btnBm.addEventListener('click', (e) => { e.stopPropagation(); toggleSubPop('bookmarks', btnBm); });
    btnCtx.addEventListener('click', (e) => { e.stopPropagation(); openOrToggleView('compact', btnCtx); });
    btnQuota.addEventListener('click', (e) => { e.stopPropagation(); toggleSubPop('quota', btnQuota); });
    btnInfo.addEventListener('click', (e) => {
      e.stopPropagation();
      if (lastSnap.diagOverall === 'error') {
        controller.setView('settings', { settingsTab: 'info' });
        if (!popoverOpen) openOrToggleView('settings', btnInfo);
        return;
      }
      openOrToggleView('settings', btnInfo);
    });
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
    let inlineEdState = null; // { msg, bm }
    let bmSyncRaf = 0;
    let boundScroller = null;

    function closeInlineBmEditor() {
      inlineEdState = null;
      bmInlineEditor.classList.remove('open');
    }

    function matchBookmarkForMessage(msg) {
      if (!liveBookmarks.length || !msg) return null;
      const needle = msg.anchorText.slice(0, 48).toLowerCase();
      for (const bm of liveBookmarks) {
        if (Number.isInteger(bm.turnIndex) && bm.turnIndex >= 0 && bm.turnIndex === msg.turnIndex && bm.role === msg.role) {
          return bm;
        }
        const bmNorm = cleanCodexMsgText(bm.anchorText || '').slice(0, 48).toLowerCase();
        if (bmNorm && needle && (needle.startsWith(bmNorm.slice(0, 32)) || bmNorm.startsWith(needle.slice(0, 32)))) {
          return bm;
        }
      }
      return null;
    }

    function openInlineBmEditor(msg, bm, anchorRectOrEl) {
      const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      inlineEdState = { msg, bm };
      bmEdInput.placeholder = isRu ? 'Заметка к закладке (необяз.)…' : 'Bookmark note (optional)…';
      bmEdInput.value = String(bm?.note || '');
      bmEdSave.textContent = isRu ? 'Сохранить' : 'Save';
      bmEdDel.textContent = isRu ? 'Удалить' : 'Remove';
      const r = (anchorRectOrEl && typeof anchorRectOrEl.getBoundingClientRect === 'function')
        ? anchorRectOrEl.getBoundingClientRect()
        : (anchorRectOrEl || { left: 400, right: 440, top: 140, bottom: 164 });
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      // Place directly BESIDE the clicked [🔖] flag (to its left so it sits right next to the mouse cursor!)
      const edW = 276;
      const preferLeft = Math.round(r.left - edW - 8);
      const left = preferLeft >= 12 ? preferLeft : Math.max(12, Math.min(vw - edW - 12, Math.round(r.right - edW)));
      const top = Math.max(46, Math.min(vh - 104, Math.round(r.top - 4)));
      bmInlineEditor.style.left = `${left}px`;
      bmInlineEditor.style.top = `${top}px`;
      bmInlineEditor.classList.add('open');
      setTimeout(() => { try { bmEdInput.focus(); bmEdInput.select(); } catch {} }, 10);
    }

    function getActiveBookmarkSessionUid() {
      const live = hostSource === 'opencode' ? detectLiveOpenCodeRoute() : detectLiveCodexRoute();
      if (live.isNewEmptyChat) return '';
      if (live.threadId) return `${hostSource}:${live.threadId}`;
      const s = String(controller.state?.sessionUid || '').trim();
      return s;
    }

    async function saveInlineBmNote() {
      if (!inlineEdState) return;
      const sid = getActiveBookmarkSessionUid();
      if (!sid) { closeInlineBmEditor(); return; }
      const { msg, bm } = inlineEdState;
      const note = bmEdInput.value.trim();
      closeInlineBmEditor();
      await adapter.saveBookmark({
        id: bm?.id || '',
        sessionUid: sid,
        source: hostSource,
        projectKey: controller.state?.projectKey || '',
        turnIndex: msg.turnIndex,
        role: msg.role,
        anchorText: msg.anchorText,
        note,
      });
      await refreshBookmarks();
    }

    bmEdSave.addEventListener('click', (e) => { e.stopPropagation(); void saveInlineBmNote(); });
    bmEdInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); void saveInlineBmNote(); }
      else if (e.key === 'Escape') { e.stopPropagation(); closeInlineBmEditor(); }
    });
    bmEdDel.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = inlineEdState?.bm?.id || '';
      closeInlineBmEditor();
      if (id) {
        await adapter.deleteBookmark({ id });
        await refreshBookmarks();
      }
    });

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

    function renderInlineBmStageNow() {
      bmSyncRaf = 0;
      const sid = getActiveBookmarkSessionUid();
      const { scroller, items } = collectCodexChatMessages();
      if (scroller && scroller !== boundScroller) {
        if (boundScroller) { try { boundScroller.removeEventListener('scroll', scheduleInlineBmSync); } catch {} }
        boundScroller = scroller;
        boundScroller.addEventListener('scroll', scheduleInlineBmSync, { passive: true });
      }
      if (!sid || !scroller || !items.length || lastSnap.uiPrefs?.overlayEnabled === false || lastSnap.uiPrefs?.bookmarksEnabled === false) {
        bmStageHost.style.display = 'none';
        return;
      }
      if (document.body && bmStageHost.parentElement !== document.body) {
        document.body.appendChild(bmStageHost);
      }
      const vp = scroller.getBoundingClientRect();
      if (vp.width < 120 || vp.height < 80) {
        bmStageHost.style.display = 'none';
        return;
      }
      bmStageHost.style.display = 'block';
      bmStageHost.style.top = `${Math.round(vp.top)}px`;
      bmStageHost.style.left = `${Math.round(vp.left)}px`;
      bmStageHost.style.width = `${Math.round(vp.width)}px`;
      bmStageHost.style.height = `${Math.round(vp.height)}px`;

      const isRu = lastSnap.lang === 'ru' || lastSnap.lang === 'uk';
      bmBadgesLayer.innerHTML = '';

      for (const msg of items) {
        const bm = matchBookmarkForMessage(msg);
        const isHovered = Boolean(hoveredMsgEl && (hoveredMsgEl === msg.el || msg.el.contains(hoveredMsgEl)));
        if (!bm && !isHovered) continue;
        const r = msg.el.getBoundingClientRect();
        if (r.bottom < vp.top + 8 || r.top > vp.bottom - 8) continue;

        const estBtnW = (bm && bm.note) ? Math.min(168, 34 + bm.note.length * 6.5) : 28;
        const estBtnH = 24;
        const pos = computeCodexBookmarkPlacement(msg, r, vp, estBtnW, estBtnH);
        if (!pos) continue;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cm-ibm-flag' + (bm ? ' saved' : '');
        btn.setAttribute('data-cm-ibm-turn', String(msg.turnIndex));
        btn.setAttribute('data-cm-ibm-saved', bm ? '1' : '0');
        btn.setAttribute('data-cm-ibm-mode', pos.mode);
        btn.title = bm
          ? (isRu ? 'Редактировать / удалить закладку' : 'Edit / remove bookmark')
          : (isRu ? 'Добавить сообщение в закладки' : 'Bookmark message');
        btn.appendChild(createSvg('bookmark'));
        if (bm && bm.note) {
          const nt = document.createElement('span');
          nt.className = 'cm-ibm-note-txt';
          nt.textContent = bm.note;
          btn.appendChild(nt);
        }

        if (typeof pos.left === 'number') btn.style.left = `${pos.left}px`;
        if (typeof pos.right === 'number') btn.style.right = `${pos.right}px`;
        btn.style.top = `${pos.top}px`;

        btn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          // Capture anchor rect BEFORE await refreshBookmarks() destroys & recreates `btn`!
          const br = btn.getBoundingClientRect();
          const snapRect = { left: br.left, right: br.right, top: br.top, bottom: br.bottom };
          if (bm) {
            openInlineBmEditor(msg, bm, snapRect);
            return;
          }
          const saved = await adapter.saveBookmark({
            sessionUid: sid,
            source: hostSource,
            projectKey: controller.state?.projectKey || '',
            turnIndex: msg.turnIndex,
            role: msg.role,
            anchorText: msg.anchorText,
            note: '',
          });
          await refreshBookmarks();
          if (saved?.ok && saved.item) {
            openInlineBmEditor(msg, saved.item, snapRect);
          }
        });
        bmBadgesLayer.appendChild(btn);
      }
    }

    function scheduleInlineBmSync() {
      if (bmSyncRaf) return;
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
          || tgt.closest('[data-final-response="true"]'))
        : null;
      // Margin-friendly fallback (hovering right beside, just below in action row, or just above any chat message keeps [🔖] active!)
      if (!msgEl && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
        const { scroller, items } = collectCodexChatMessages();
        if (scroller && items.length) {
          const vp = scroller.getBoundingClientRect();
          const cx = e.clientX;
          const cy = e.clientY;
          if (cx >= vp.left && cx <= vp.right && cy >= vp.top && cy <= vp.bottom) {
            let bestEl = null;
            let bestDist = Infinity;
            for (const it of items) {
              const r = it.el.getBoundingClientRect();
              if (cy >= r.top - 32 && cy <= r.bottom + 36 && cx >= r.left - 24 && cx <= r.right + 84) {
                const dist = cy < r.top ? (r.top - cy) : (cy > r.bottom ? (cy - r.bottom) : 0);
                if (dist < bestDist) {
                  bestDist = dist;
                  bestEl = it.el;
                }
              }
            }
            msgEl = bestEl;
          }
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
      const insideBmStage = path.includes(bmStageHost);
      const insideBmEd = path.includes(bmInlineEditor);
      if (!insideBmStage && !insideBmEd && inlineEdState) closeInlineBmEditor();
      if (!insideBar && !insidePop) {
        if (popoverOpen || activeSubPop) closePopover();
        if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
      } else if (!path.includes(langBox) && !path.includes(langPop) && langMenuOpen) {
        langMenuOpen = false;
        langPop.classList.remove('open');
        updateHeaderButtons();
      }
    };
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
        if (inlineEdState) closeInlineBmEditor();
        else if (langMenuOpen) { langMenuOpen = false; langPop.classList.remove('open'); updateHeaderButtons(); }
        else if (activeSubPop) closeSubPop();
        else if (popoverOpen) closePopover();
      }
    };
    const onResize = () => {
      if (popoverOpen) positionCard(activeAnchorEl || strip, popCard, 560);
      if (activeSubPop) positionCard(activeAnchorEl || strip, subPop, 390);
      if (langMenuOpen) positionCard(langBox, langPop, 224);
      scheduleInlineBmSync();
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);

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
        barHost.style.cssText = `position:fixed;top:6px;right:152px;z-index:2147483590;${BAR_INLINE_STYLE}`;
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

    function ensureComposerQuotaMounted() {
      if (globalScope.__crossmemCodexMountEpoch !== mountEpoch) {
        cleanup();
        return;
      }
      for (const el of document.querySelectorAll('#crossmem-codex-composer-quota-host, [data-crossmem-composer-quota]')) {
        if (el !== composerQuotaHost) { try { el.remove(); } catch {} }
      }
      if (btnQuota.classList.contains('hidden')) return;
      const target = hostSource === 'opencode' ? findOpenCodeComposerQuotaTarget() : findCodexComposerQuotaTarget();
      if (!target?.parent) return;
      if (composerQuotaHost.parentElement !== target.parent || (target.before && composerQuotaHost.nextSibling !== target.before)) {
        if (target.before && target.before.parentElement === target.parent) {
          target.parent.insertBefore(composerQuotaHost, target.before);
        } else {
          target.parent.appendChild(composerQuotaHost);
        }
      }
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
      liveBookmarks = [];
      liveBookmarksLoaded = false;
      closeInlineBmEditor();
      bmStageHost.style.display = 'none';
      if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }
      // Safety net: if user clicked the already-active sidebar item (route never changes), auto-clear after 850ms
      chatSwitchSafetyTimer = setTimeout(() => {
        chatSwitchSafetyTimer = null;
        if (chatSwitching && !controller.state?.switchingChat) {
          chatSwitching = false;
          updateHeaderButtons();
          scheduleInlineBmSync();
        }
      }, routeChanged ? 4500 : 850);
      updateHeaderButtons();
      if (activeSubPop === 'bookmarks') renderBookmarksSubPop();
    };
    const onSidebarNavClick = (e) => {
      const tgt = e.target;
      if (!tgt || typeof tgt.closest !== 'function') return;
      const row = tgt.closest('[data-app-action-sidebar-thread-id], a[href*="/local/"]');
      if (row) {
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
        beginChatSwitchLoading(false);
      }
    };
    document.addEventListener('click', onSidebarNavClick, true);

    const syncLiveRoute = (force = false) => {
      const parsed = hostSource === 'opencode' ? detectLiveOpenCodeRoute() : detectLiveCodexRoute();
      if (!force && parsed.key === lastRouteKey) return;
      lastRouteKey = parsed.key;
      beginChatSwitchLoading(true);
      if (!managedSlots) {
        ensureMountedInHeader();
        ensureComposerQuotaMounted();
      }
      if (parsed.isNewEmptyChat) {
        controller.setContext({ sessionUid: '', isNewEmptyChat: true, hostSource });
        liveBookmarks = [];
        liveBookmarksLoaded = true;
        updateHeaderButtons();
        scheduleInlineBmSync();
      } else if (parsed.threadId) {
        controller.setContext({ sessionUid: `${hostSource}:${parsed.threadId}`, isNewEmptyChat: false, hostSource });
        liveBookmarksLoaded = false;
        void refreshBookmarks();
        scheduleInlineBmSync();
      } else {
        void controller.loadOverview(true).finally(() => {
          chatSwitching = false;
          updateHeaderButtons();
        });
      }
      void refreshQuota(false);
    };

    let mutObs = null;
    if (!managedSlots) {
      ensureMountedInHeader();
      ensureComposerQuotaMounted();
      mutObs = new MutationObserver(() => {
        if (!barHost.isConnected || !isVisibleElement(barHost) || barHost.style.position === 'fixed') {
          ensureMountedInHeader();
        }
        if (!composerQuotaHost.isConnected || !isVisibleElement(composerQuotaHost) || document.querySelectorAll('#crossmem-codex-composer-quota-host, [data-crossmem-composer-quota]').length > 1) {
          ensureComposerQuotaMounted();
        }
        syncLiveRoute(false);
        scheduleInlineBmSync();
        syncTheme();
      });
      if (document.body) {
        mutObs.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-app-action-sidebar-thread-active', 'data-app-action-sidebar-thread-selected', 'aria-current'],
        });
      }
    }
    const routeTimer = setInterval(() => {
      if (!managedSlots && (!barHost.isConnected || !isVisibleElement(barHost))) ensureMountedInHeader();
      if (!composerQuotaHost.isConnected || !isVisibleElement(composerQuotaHost)) ensureComposerQuotaMounted();
      syncTheme();
      syncNativeLocale();
      syncLiveRoute(false);
    }, 550);
    const quotaPollTimer = setInterval(() => { void refreshQuota(false); }, 30_000);
    window.addEventListener('popstate', () => syncLiveRoute(true));

    // Initial data load (detect active Codex chat FIRST so initial render matches the open chat immediately!)
    const initTimer = setTimeout(() => {
      const initRoute = hostSource === 'opencode' ? detectLiveOpenCodeRoute() : detectLiveCodexRoute();
      lastRouteKey = initRoute.key;
      if (initRoute.isNewEmptyChat) {
        controller.state.pinnedLiveRoute = true;
        controller.state.liveIsNewEmptyChat = true;
        controller.state.sessionUid = '';
      } else if (initRoute.threadId) {
        controller.state.pinnedLiveRoute = true;
        controller.state.liveIsNewEmptyChat = false;
        controller.state.sessionUid = `${hostSource}:${initRoute.threadId}`;
      }
      void controller.init(null).then(() => {
        syncNativeLocale();
        void refreshQuota(false);
        void refreshBookmarks();
        scheduleInlineBmSync();
      });
    }, 60);

    const cleanup = () => {
      clearTimeout(initTimer);
      if (chatSwitchSafetyTimer) { clearTimeout(chatSwitchSafetyTimer); chatSwitchSafetyTimer = null; }
      if (chrPulseTimer) { clearTimeout(chrPulseTimer); chrPulseTimer = null; }
      clearInterval(routeTimer);
      clearInterval(quotaPollTimer);
      if (bmSyncRaf) cancelAnimationFrame(bmSyncRaf);
      if (bmHoverHideTimer) { clearTimeout(bmHoverHideTimer); bmHoverHideTimer = null; }
      if (boundScroller) { try { boundScroller.removeEventListener('scroll', scheduleInlineBmSync); } catch {} }
      try { mutObs?.disconnect(); } catch {}
      document.removeEventListener('mousemove', onChatMouseMove);
      document.removeEventListener('click', onSidebarNavClick, true);
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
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
