/*
 * CrossMem Unified 1-in-1 UI Engine (matches AntiGravity Features visual language)
 * Shared across SEP-1865 MCP App (Codex / Claude / Cursor), AntiGravity AUX_PANE Sidecar, and Localhost WebUI.
 * Uses Modern Web Guidance patterns: state-aware sticky topbar, accessible toolbar with focusgroup fallback,
 * and WCAG 1.4.13 rich ? toggletips (popover="hint" + interestfor + progressive hover/focus fallback).
 */
(function initCrossmemUnifiedUi(globalScope) {
  'use strict';

  const STYLES = `
    :root, :host {
      color-scheme: dark;
      --cm-bg: var(--color-background-primary, #111318);
      --cm-surface: var(--color-background-secondary, #16181e);
      --cm-card: var(--color-background-tertiary, #1b1e26);
      --cm-hover: rgba(255, 255, 255, 0.05);
      --cm-fg: var(--color-text-primary, #eef2f6);
      --cm-muted: var(--color-text-secondary, #94a3b8);
      --cm-border: var(--color-border-primary, rgba(160, 174, 192, 0.16));
      --cm-border-strong: rgba(160, 174, 192, 0.28);
      --cm-emerald: #34d399;
      --cm-emerald-solid: #10b981;
      --cm-emerald-bg: rgba(16, 185, 129, 0.14);
      --cm-emerald-bd: rgba(52, 211, 153, 0.48);
      --cm-indigo: #818cf8;
      --cm-indigo-bg: rgba(129, 140, 248, 0.16);
      --cm-indigo-bd: rgba(129, 140, 248, 0.52);
      --cm-amber: #fbbf24;
      --cm-amber-bg: rgba(251, 191, 36, 0.15);
      --cm-amber-bd: rgba(251, 191, 36, 0.44);
      --cm-danger: #f87171;
      --cm-danger-bg: rgba(248, 113, 113, 0.14);
      --cm-danger-bd: rgba(248, 113, 113, 0.46);
      --cm-blue: #38bdf8;
      --cm-purple: #a78bfa;
      --cm-font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      --cm-topbar-h: 44px;
    }
    [data-theme="light"], :host([data-theme="light"]) {
      color-scheme: light;
      --cm-bg: var(--color-background-primary, #f8fafc);
      --cm-surface: var(--color-background-secondary, #ffffff);
      --cm-card: var(--color-background-tertiary, #f1f5f9);
      --cm-hover: rgba(15, 23, 42, 0.05);
      --cm-fg: var(--color-text-primary, #0f172a);
      --cm-muted: var(--color-text-secondary, #475569);
      --cm-border: var(--color-border-primary, rgba(15, 23, 42, 0.14));
      --cm-border-strong: rgba(15, 23, 42, 0.24);
    }
    * { box-sizing: border-box; }
    html { scroll-padding-top: calc(var(--cm-topbar-h) + 10px); }
    html, body {
      margin: 0; padding: 0;
      background: var(--cm-bg); color: var(--cm-fg);
      font: 12.5px/1.42 var(--cm-font);
      -webkit-font-smoothing: antialiased;
    }
    #app {
      display: flex; flex-direction: column;
      min-height: 100vh; width: 100%;
      overflow-anchor: none;
    }

    /* ========================================================================
     * 1-in-1 AntiGravity Features Topbar: [🔍] [📝 9] [▓▓▓ 84%] i [EN|RU ▾]
     * ======================================================================== */
    .cm-sticky-shell {
      position: sticky; top: 0; z-index: 60;
      container-type: scroll-state;
      container-name: cm-topbar;
    }
    .cm-sticky-hdr {
      position: sticky; top: var(--cm-sub-sticky-top, 0px); z-index: 45;
      background: var(--cm-surface, #13151b);
      padding: 10px 12px 8px;
      margin: -10px -12px 4px;
      border-bottom: 1px solid var(--cm-border);
      display: flex; flex-direction: column; gap: 8px;
      backdrop-filter: blur(12px);
    }
    .cm-topbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; flex-wrap: nowrap;
      min-height: var(--cm-topbar-h);
      padding: 6px 12px;
      background: var(--cm-surface);
      border-bottom: 1px solid var(--cm-border);
      transition: box-shadow .18s ease, background-color .18s ease;
    }
    @container cm-topbar scroll-state(stuck: top) {
      .cm-topbar { box-shadow: 0 6px 20px rgba(0, 0, 0, 0.34); }
    }
    .cm-tb-left {
      display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; overflow: hidden;
    }
    .cm-ctx-chip {
      display: inline-flex; align-items: center; gap: 5px;
      max-width: 240px; min-width: 0;
      height: 28px; padding: 0 9px; border-radius: 9999px;
      border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.025);
      color: var(--cm-muted); font: 600 11px/1 var(--cm-font);
      cursor: pointer; appearance: none;
      transition: border-color .14s, color .14s, background .14s;
    }
    .cm-ctx-chip:hover { border-color: var(--cm-emerald-bd); color: var(--cm-fg); background: var(--cm-hover); }
    .cm-ctx-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-ctx-chip.is-isolated { border-color: var(--cm-indigo-bd); color: #c7d2fe; background: var(--cm-indigo-bg); }
    .cm-host-badge {
      font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em;
      padding: 1px 5px; border-radius: 5px;
      background: rgba(148, 163, 184, 0.16); color: var(--cm-fg); flex-shrink: 0;
    }
    .cm-tb-agy-bar {
      display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; flex-shrink: 0;
    }

    /* 1) Search circular button [🔍] */
    .cm-agy-circle-btn {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; padding: 0; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: #d4d4d8; cursor: pointer; flex-shrink: 0;
      transition: background .14s, border-color .14s, color .14s;
    }
    [data-theme="light"] .cm-agy-circle-btn {
      border-color: rgba(15, 23, 42, 0.16);
      background: rgba(15, 23, 42, 0.04); color: #334155;
    }
    .cm-agy-circle-btn:hover { background: rgba(255, 255, 255, 0.10); border-color: rgba(255, 255, 255, 0.24); color: var(--cm-fg); }
    .cm-agy-circle-btn[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-agy-circle-btn:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }

    /* 2) Project Memory dossier capsule [📝 9] */
    .cm-agy-chr-btn {
      appearance: none;
      position: relative;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      height: 28px; padding: 0 10px 0 8px; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: #e4e4e7; cursor: pointer; flex-shrink: 0;
      font: 700 11.5px/1 var(--cm-font); font-variant-numeric: tabular-nums;
      transition: background .14s, border-color .14s, color .14s;
    }
    [data-theme="light"] .cm-agy-chr-btn {
      border-color: rgba(15, 23, 42, 0.16);
      background: rgba(15, 23, 42, 0.04); color: #0f172a;
    }
    .cm-agy-chr-btn:hover { background: rgba(255, 255, 255, 0.10); border-color: rgba(255, 255, 255, 0.24); }
    .cm-agy-chr-btn[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #ffffff;
    }
    [data-theme="light"] .cm-agy-chr-btn[aria-pressed="true"] { color: #065f46; }
    .cm-agy-chr-btn:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }
    .cm-dossier-svg .cm-nib { stroke: var(--cm-emerald); transition: stroke .15s; }
    .cm-agy-chr-btn.mode-rec .cm-dossier-svg .cm-nib { stroke: #e2e8f0; }
    .cm-agy-chr-btn.mode-pause .cm-dossier-svg .cm-nib { stroke: var(--cm-muted); }
    .cm-agy-chr-btn.rec-sync .cm-dossier-svg .cm-nib { stroke: var(--cm-amber); }
    .cm-chr-busy-spin {
      display: none;
      position: absolute; top: -3px; right: -3px;
      width: 13px; height: 13px; border-radius: 9999px;
      background: var(--cm-bg, #14161c); border: 1px solid rgba(251, 191, 36, 0.72);
      color: var(--cm-amber); align-items: center; justify-content: center;
      pointer-events: none; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
    }
    .cm-agy-chr-btn.rec-sync .cm-chr-busy-spin { display: inline-flex; }
    .cm-agy-chr-btn.rec-sync .cm-chr-busy-spin svg { animation: cm-chr-flip 1.6s ease-in-out infinite; }
    @keyframes cm-chr-flip { 0%, 15% { transform: rotate(0deg); } 45%, 65% { transform: rotate(180deg); } 95%, 100% { transform: rotate(360deg); } }

    /* 3) Context window live capsule [▓▓▓ 84%] */
    .cm-ctx-mini-bar {
      appearance: none;
      display: inline-flex; align-items: center; gap: 7px;
      height: 28px; padding: 0 10px; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(16, 17, 22, 0.85);
      color: #a1a1aa; cursor: pointer; flex-shrink: 0;
      font: 600 11.5px/1 var(--cm-font); font-variant-numeric: tabular-nums;
      transition: background .15s, border-color .15s, box-shadow .15s, color .15s;
    }
    [data-theme="light"] .cm-ctx-mini-bar {
      background: #f1f5f9; border-color: rgba(15, 23, 42, 0.16); color: #475569;
    }
    .cm-ctx-mini-bar:hover { border-color: rgba(255, 255, 255, 0.28); color: var(--cm-fg); }
    .cm-ctx-mini-bar[aria-pressed="true"] { border-color: var(--cm-emerald-bd); background: var(--cm-emerald-bg); }
    .cm-ctx-mini-bar:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }
    .cm-ctx-mini-track {
      display: block;
      width: 24px; height: 5px; border-radius: 9999px;
      background: rgba(148, 163, 184, 0.22); overflow: hidden; flex-shrink: 0;
    }
    .cm-ctx-mini-fill {
      display: block;
      height: 100%; border-radius: 9999px;
      background: var(--cm-emerald);
      transition: width .25s ease, background-color .2s ease;
    }
    .cm-ctx-mini-bar.lvl-warn { border-color: rgba(251, 191, 36, 0.45); color: var(--cm-amber); }
    .cm-ctx-mini-bar.lvl-warn .cm-ctx-mini-fill { background: var(--cm-amber); }
    .cm-ctx-mini-bar.lvl-crit {
      border-color: rgba(248, 113, 113, 0.56);
      color: var(--cm-danger);
      box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.16);
      animation: cm-crit-pulse 2.2s ease-in-out infinite;
    }
    .cm-ctx-mini-bar.lvl-crit .cm-ctx-mini-fill { background: var(--cm-danger); }
    @keyframes cm-crit-pulse {
      0%, 100% { box-shadow: 0 0 0 2.5px rgba(248, 113, 113, 0.14); }
      50% { box-shadow: 0 0 0 4px rgba(248, 113, 113, 0.28); }
    }

    /* 4) Settings Sliders button (2-line Control Center style, 1-in-1 with AntiGravity & Codex) */
    .cm-ver-btn {
      appearance: none;
      position: relative;
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px; padding: 0; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: #d4d4d8; cursor: pointer; flex-shrink: 0;
      transition: background .14s, border-color .14s, color .14s;
    }
    [data-theme="light"] .cm-ver-btn {
      border-color: rgba(15, 23, 42, 0.16);
      background: rgba(15, 23, 42, 0.04); color: #334155;
    }
    .cm-ver-btn:hover { background: rgba(255, 255, 255, 0.10); border-color: rgba(255, 255, 255, 0.24); color: var(--cm-fg); }
    .cm-ver-btn[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-ver-btn.has-update { border-color: rgba(251, 191, 36, 0.48); }
    .cm-ver-btn:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }
    .cm-info-dot {
      display: none;
      position: absolute; top: 3px; right: 3px;
      width: 6px; height: 6px; border-radius: 9999px;
      background: var(--cm-amber);
      box-shadow: 0 0 8px rgba(251, 191, 36, 0.85);
      pointer-events: none;
    }
    .cm-ver-btn.has-update .cm-info-dot { display: block; }

    /* 5) 1-in-1 AntiGravity Language Switcher [ EN | RU ▾ ] + Floating 12-lang popover */
    .cm-lang-wrap { position: relative; flex-shrink: 0; }
    .cm-lang-switcher {
      display: inline-flex; align-items: center; gap: 1px;
      height: 28px; padding: 2px; border-radius: 9999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.04);
    }
    [data-theme="light"] .cm-lang-switcher {
      border-color: rgba(15, 23, 42, 0.16); background: #f1f5f9;
    }
    .cm-lang-seg {
      appearance: none; border: 0; background: transparent;
      height: 22px; padding: 0 7px; border-radius: 9999px;
      color: var(--cm-muted); font: 600 10.5px/1 var(--cm-font);
      cursor: pointer; white-space: nowrap;
      transition: background .14s, color .14s;
    }
    .cm-lang-seg:hover { color: var(--cm-fg); }
    .cm-lang-seg.active {
      background: rgba(255, 255, 255, 0.15); color: #ffffff;
    }
    [data-theme="light"] .cm-lang-seg.active {
      background: #ffffff; color: #0f172a; box-shadow: 0 1px 2px rgba(0,0,0,0.08);
    }
    .cm-lang-caret {
      appearance: none; border: 0; background: transparent;
      width: 20px; height: 22px; padding: 0; border-radius: 9999px;
      color: var(--cm-muted); font: 600 9px/1 var(--cm-font);
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
    }
    .cm-lang-caret:hover { color: var(--cm-fg); background: rgba(255, 255, 255, 0.08); }
    .cm-lang-dropdown {
      position: absolute; top: calc(100% + 6px); right: 0; z-index: 900;
      width: 228px; max-height: 360px; overflow-y: auto;
      padding: 5px; border-radius: 11px;
      background: #1a1d25; border: 1px solid var(--cm-border-strong);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      display: flex; flex-direction: column; gap: 2px;
    }
    [data-theme="light"] .cm-lang-dropdown {
      background: #ffffff; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16);
    }
    .cm-lang-opt {
      appearance: none; width: 100%; border: 0; background: transparent;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 8px; border-radius: 7px;
      color: var(--cm-fg); font: 500 11.8px/1.2 var(--cm-font);
      cursor: pointer; text-align: left;
    }
    .cm-lang-opt:hover { background: var(--cm-hover); }
    .cm-lang-opt.active { background: var(--cm-emerald-bg); color: var(--cm-emerald); font-weight: 700; }
    .cm-lang-code-tag {
      display: inline-block; min-width: 30px; text-align: center;
      padding: 1px 4px; border-radius: 4px; font-size: 9.8px; font-weight: 700;
      background: rgba(148, 163, 184, 0.14); color: var(--cm-muted);
    }
    .cm-lang-opt.active .cm-lang-code-tag { background: rgba(52, 211, 153, 0.22); color: var(--cm-emerald); }

    @media (max-width: 540px) {
      .cm-ctx-chip .cm-host-badge { display: none; }
    }
    @media (max-width: 440px) {
      .cm-topbar { padding: 5px 8px; gap: 5px; }
      .cm-tb-left { display: none; }
      .cm-topbar { justify-content: flex-end; }
    }

    /* Main content container */
    .cm-body {
      width: 100%; max-width: 920px; margin: 0 auto;
      padding: 10px 12px 26px;
      display: flex; flex-direction: column; gap: 10px;
    }

    /* AGY Features Popover / Panel card surface */
    .cm-panel {
      background: var(--cm-surface);
      border: 1px solid var(--cm-border);
      border-radius: 13px;
      padding: 12px 13px;
      display: flex; flex-direction: column; gap: 10px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
    }
    .cm-panel-head {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    }
    .cm-panel-title-wrap {
      display: flex; align-items: center; gap: 7px; flex-wrap: wrap; min-width: 0;
    }
    .cm-panel-title { font-size: 14px; font-weight: 700; color: var(--cm-fg); }
    .cm-beta-pill {
      font-size: 9.5px; font-weight: 800; letter-spacing: .04em;
      padding: 2px 6px; border-radius: 5px;
      background: var(--cm-amber-bg);
      border: 1px solid var(--cm-amber-bd);
      color: var(--cm-amber);
    }
    .cm-status-pill {
      font-size: 10.5px; font-weight: 600;
      padding: 2px 8px; border-radius: 999px;
      background: var(--cm-emerald-bg);
      border: 1px solid var(--cm-emerald-bd);
      color: #6ee7b7;
    }
    .cm-status-pill.muted {
      background: rgba(148, 163, 184, 0.12);
      border-color: var(--cm-border);
      color: var(--cm-muted);
    }
    .cm-ver-tag {
      font-size: 10.5px; font-weight: 700;
      padding: 2px 8px; border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid var(--cm-border);
      color: var(--cm-fg);
      font-variant-numeric: tabular-nums;
    }
    .cm-icon-btn {
      appearance: none; display: inline-flex; align-items: center; justify-content: center;
      min-inline-size: 28px; min-block-size: 28px; padding: 0 7px;
      border-radius: 8px; border: 1px solid var(--cm-border);
      background: transparent; color: var(--cm-muted);
      font: 600 12.5px/1 var(--cm-font); cursor: pointer;
    }
    .cm-icon-btn:hover { background: var(--cm-hover); color: var(--cm-fg); border-color: var(--cm-border-strong); }
    .cm-icon-btn.active { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald); }
    .cm-icon-btn.ghost { border-color: transparent; }

    /* Sub-drawer boxes inside Chronicle */
    .cm-drawer-box {
      background: var(--cm-card);
      border: 1px solid var(--cm-border);
      border-radius: 10px;
      padding: 10px 11px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .cm-mode-card {
      padding: 9px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.02);
      display: flex; flex-direction: column; gap: 6px;
      cursor: pointer; transition: border-color .14s, background .14s;
    }
    .cm-mode-card:hover { border-color: var(--cm-border-strong); }
    .cm-mode-card.active {
      border-color: var(--cm-emerald-bd);
      background: rgba(16, 185, 129, 0.08);
    }
    .cm-mode-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .cm-mode-title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--cm-fg); }
    .cm-mode-sub { font-size: 11.2px; color: var(--cm-muted); line-height: 1.38; }

    /* Rich ? Toggletip button & WCAG 1.4.13 Popover */
    .cm-tip-btn {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center;
      width: 17px; height: 17px; min-width: 17px;
      border-radius: 999px;
      border: 1px solid var(--cm-border-strong);
      background: rgba(148, 163, 184, 0.12);
      color: var(--cm-muted);
      font: 700 10px/1 var(--cm-font);
      cursor: help; padding: 0; flex-shrink: 0; vertical-align: middle;
      transition: background .12s, color .12s, border-color .12s;
    }
    .cm-tip-btn:hover, .cm-tip-btn:focus-visible {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald); outline: none;
    }
    [popover].cm-tip-pop {
      max-width: 310px; width: max-content;
      padding: 9px 11px; border-radius: 10px;
      background: #1c202a; color: #eef2f6;
      border: 1px solid rgba(52, 211, 153, 0.42);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
      font: 400 11.5px/1.45 var(--cm-font);
      white-space: normal; z-index: 9999; inset: auto; margin: 0;
    }
    [data-theme="light"] [popover].cm-tip-pop { background: #0f172a; color: #f8fafc; }
    @supports (position-area: block-end) {
      [popover].cm-tip-pop:not(.cm-tip-js-pos) {
        margin: 6px 0 0 0;
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
      }
    }
    .cm-tip-pop-title { font-weight: 700; color: #6ee7b7; margin-bottom: 3px; font-size: 11.5px; }

    /* Scope toolbar */
    .cm-scope-bar {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      padding: 6px 8px; border-radius: 9px;
      background: rgba(255, 255, 255, 0.025);
      border: 1px solid var(--cm-border);
    }
    .cm-scope-group { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
    .cm-scope-sep { width: 1px; height: 16px; background: var(--cm-border); margin: 0 2px; }
    .cm-scope-hint { font-size: 11px; color: var(--cm-muted); }
    .cm-scope-btn {
      appearance: none; display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 10px; border-radius: 7px;
      border: 1px solid var(--cm-border); background: transparent;
      color: var(--cm-muted); font: 600 11.2px/1.1 var(--cm-font);
      cursor: pointer; transition: all .13s ease;
    }
    .cm-scope-btn:hover:not([aria-disabled="true"]) { color: var(--cm-fg); border-color: var(--cm-border-strong); background: var(--cm-hover); }
    .cm-scope-btn[aria-pressed="true"] { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7; }
    .cm-scope-btn.is-chat[aria-pressed="true"], .cm-scope-btn.is-chat.static {
      background: var(--cm-indigo-bg); border-color: var(--cm-indigo-bd); color: #c7d2fe;
    }
    .cm-scope-btn.merge-cta {
      margin-left: auto; border-color: var(--cm-emerald-bd); color: var(--cm-emerald); background: rgba(16, 185, 129, 0.09);
    }
    .cm-scope-btn[aria-disabled="true"] { opacity: .45; cursor: not-allowed; }
    .cm-scope-badge { font-size: 10px; opacity: .8; font-variant-numeric: tabular-nums; }

    /* Plane tabs row + project chip */
    .cm-nav-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .cm-pills { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
    .cm-pill {
      appearance: none; padding: 4px 10px; border-radius: 999px;
      border: 1px solid var(--cm-border); background: transparent;
      color: var(--cm-muted); font: 600 11.2px/1.1 var(--cm-font);
      cursor: pointer; transition: all .13s;
    }
    .cm-pill:hover { color: var(--cm-fg); border-color: var(--cm-border-strong); }
    .cm-pill.on { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7; }
    .cm-proj-chip {
      appearance: none; display: inline-flex; align-items: center; gap: 5px;
      max-width: 220px; padding: 4px 9px; border-radius: 8px;
      border: 1px solid var(--cm-border); background: var(--cm-card);
      color: var(--cm-fg); font: 600 11.2px/1.1 var(--cm-font); cursor: pointer;
    }
    .cm-proj-chip:hover { border-color: var(--cm-emerald-bd); }
    .cm-proj-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-plane-hint { font-size: 11px; color: var(--cm-muted); }

    /* 2-line calm Chronicle cards */
    .cm-list-cards { display: flex; flex-direction: column; gap: 6px; }
    .cm-pm-wrap {
      display: flex; flex-direction: column;
      border-radius: 10px; border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.02);
      transition: border-color .13s, background .13s;
    }
    .cm-pm-wrap:hover { border-color: rgba(52, 211, 153, 0.38); background: rgba(52, 211, 153, 0.035); }
    .cm-pm-wrap.is-pinned { border-color: rgba(251, 191, 36, 0.38); }
    .cm-pm-wrap.open { background: var(--cm-card); border-color: var(--cm-emerald-bd); }
    .cm-pm-row {
      appearance: none; width: 100%; border: 0; background: transparent;
      color: inherit; font: inherit; text-align: left;
      display: flex; align-items: center; gap: 10px; padding: 8px 11px; cursor: pointer;
    }
    .cm-pm-dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; background: var(--cm-emerald); }
    .cm-pm-dot.rule { background: var(--cm-amber); }
    .cm-pm-dot.bug { background: var(--cm-danger); }
    .cm-pm-dot.decision { background: var(--cm-blue); }
    .cm-pm-dot.idea { background: var(--cm-purple); }
    .cm-pm-dot.done { background: #64748b; }
    .cm-pm-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .cm-pm-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .cm-pm-title { font-size: 12.5px; font-weight: 600; color: var(--cm-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-pm-sub { font-size: 11.2px; color: var(--cm-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-pm-meta { flex-shrink: 0; font-size: 10.5px; color: var(--cm-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .cm-pm-meta.has-warn { color: var(--cm-danger); font-weight: 600; }
    .cm-pm-chev { flex-shrink: 0; font-size: 14px; color: var(--cm-muted); }
    .cm-detail {
      padding: 8px 11px 10px; border-top: 1px solid var(--cm-border);
      display: flex; flex-direction: column; gap: 6px; font-size: 11.8px;
    }

    /* ========================================================================
     * 1-in-1 AntiGravity Features Smart Chat Compact (frame_08_38s.jpg)
     * ======================================================================== */
    .cm-sc-delta {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11.8px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--cm-muted);
    }
    .cm-sc-delta strong { color: var(--cm-fg); }
    .cm-sc-saved-pill {
      padding: 2px 7px; border-radius: 999px; font-size: 10.8px; font-weight: 700;
      background: var(--cm-emerald-bg); border: 1px solid var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-sc-modelbar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 10px; border-radius: 9px;
      background: var(--cm-card); border: 1px solid var(--cm-border);
    }
    .cm-sc-tribar {
      display: flex; width: 100%; height: 5px; border-radius: 999px; overflow: hidden;
      background: rgba(148, 163, 184, 0.16); gap: 1px;
    }
    .cm-sc-seg-keep { background: var(--cm-emerald); transition: width .2s ease; }
    .cm-sc-seg-brief { background: var(--cm-amber); transition: width .2s ease; }
    .cm-sc-seg-drop { background: var(--cm-danger); transition: width .2s ease; }
    .cm-sc-legend {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      font-size: 11.2px; color: var(--cm-muted); font-variant-numeric: tabular-nums;
    }
    .cm-sc-leg-items { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .cm-sc-leg-item { display: inline-flex; align-items: center; gap: 4px; }
    .cm-sc-leg-item strong { color: var(--cm-fg); }
    .cm-sc-card {
      background: var(--cm-card); border: 1px solid var(--cm-border);
      border-radius: 10px; padding: 10px 11px;
      display: flex; flex-direction: column; gap: 7px;
      transition: border-color .14s, opacity .14s;
    }
    .cm-sc-card.mode-drop { opacity: .62; }
    .cm-sc-tag {
      font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
      background: rgba(148, 163, 184, 0.15); color: var(--cm-muted); flex-shrink: 0;
    }
    .cm-sc-tag.active { background: var(--cm-emerald-bg); color: #6ee7b7; }
    .cm-sc-tag.decision { background: rgba(56, 189, 248, 0.16); color: #7dd3fc; }
    .cm-sc-tag.rule { background: var(--cm-amber-bg); color: var(--cm-amber); }
    .cm-sc-tag.todo, .cm-sc-tag.bug { background: var(--cm-danger-bg); color: var(--cm-danger); }
    .cm-sc-seg-group {
      display: inline-flex; align-items: center; gap: 2px;
      padding: 2px; border-radius: 8px;
      background: rgba(0, 0, 0, 0.24); border: 1px solid var(--cm-border);
    }
    [data-theme="light"] .cm-sc-seg-group { background: rgba(15, 23, 42, 0.06); }
    .cm-sc-seg-btn {
      appearance: none; border: 1px solid transparent; background: transparent;
      padding: 4px 9px; border-radius: 6px;
      color: var(--cm-muted); font: 600 11px/1.1 var(--cm-font); cursor: pointer;
      transition: background .12s, color .12s, border-color .12s;
    }
    .cm-sc-seg-btn:hover { color: var(--cm-fg); }
    .cm-sc-seg-btn.on-keep { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7; }
    .cm-sc-seg-btn.on-brief { background: var(--cm-amber-bg); border-color: var(--cm-amber-bd); color: var(--cm-amber); }
    .cm-sc-seg-btn.on-drop { background: var(--cm-danger-bg); border-color: var(--cm-danger-bd); color: var(--cm-danger); }
    .cm-sc-add-row { display: flex; align-items: center; gap: 7px; }
    .cm-sc-add-btn {
      appearance: none; flex: 1 1 auto; height: 32px;
      border-radius: 9px; border: 1px dashed var(--cm-border-strong);
      background: rgba(255, 255, 255, 0.02); color: var(--cm-muted);
      font: 600 11.5px/1 var(--cm-font); cursor: pointer;
      transition: border-color .14s, color .14s, background .14s;
    }
    .cm-sc-add-btn:hover { border-color: var(--cm-emerald-bd); color: var(--cm-fg); background: var(--cm-hover); }
    .cm-sc-footer {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding-top: 6px; border-top: 1px solid var(--cm-border);
    }
    .cm-btn-solid-emerald {
      appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      background: var(--cm-emerald-solid); color: #052e16;
      border: 1px solid var(--cm-emerald); border-radius: 8px;
      padding: 7px 14px; font: 700 12px/1.1 var(--cm-font);
      cursor: pointer; white-space: nowrap; transition: filter .13s;
    }
    .cm-btn-solid-emerald:hover:not(:disabled) { filter: brightness(1.08); }
    .cm-btn-solid-emerald:disabled { opacity: .45; cursor: not-allowed; }

    /* ========================================================================
     * 1-in-1 AntiGravity Features Settings Menu (frame_02_9s.jpg & Info tab)
     * ======================================================================== */
    .cm-brand-hdr {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .cm-brand-hdr-left { display: flex; align-items: center; gap: 9px; }
    .cm-brand-logo {
      width: 28px; height: 28px; border-radius: 8px;
      background: rgba(255, 255, 255, 0.06); border: 1px solid var(--cm-border);
      display: inline-flex; align-items: center; justify-content: center; color: var(--cm-fg);
    }
    .cm-set-tabs {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px;
      padding: 4px; border-radius: 10px;
      background: var(--cm-card); border: 1px solid var(--cm-border);
    }
    .cm-set-tab {
      appearance: none; position: relative;
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 7px 4px; border-radius: 8px; border: 1px solid transparent;
      background: transparent; color: var(--cm-muted);
      font: 600 10.6px/1.1 var(--cm-font); cursor: pointer; white-space: nowrap;
    }
    .cm-set-tab:hover { color: var(--cm-fg); background: var(--cm-hover); }
    .cm-set-tab.active {
      background: var(--cm-surface); border-color: var(--cm-border-strong); color: var(--cm-fg);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
    }
    .cm-tab-dot {
      position: absolute; top: 5px; right: 12%;
      width: 6px; height: 6px; border-radius: 999px;
      background: var(--cm-emerald); box-shadow: 0 0 6px rgba(52, 211, 153, 0.65);
    }
    .cm-tab-dot.amber { background: var(--cm-amber); box-shadow: 0 0 6px rgba(251, 191, 36, 0.75); }
    .cm-sub-opts {
      display: flex; flex-direction: column; gap: 4px;
      padding-left: 10px; margin-top: 2px;
      border-left: 2px solid var(--cm-border);
    }
    .cm-sub-opts.disabled { opacity: 0.45; pointer-events: none; }
    .cm-seg-group {
      display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px;
      padding: 3px; border-radius: 9px;
      background: var(--cm-surface); border: 1px solid var(--cm-border);
    }
    .cm-seg-btn {
      appearance: none; border: 1px solid transparent; background: transparent;
      color: var(--cm-muted); border-radius: 7px; padding: 6px 6px;
      font: 600 11.2px/1.1 var(--cm-font); cursor: pointer; text-align: center;
      transition: background .13s, color .13s, border-color .13s;
    }
    .cm-seg-btn:hover { color: var(--cm-fg); background: var(--cm-hover); }
    .cm-seg-btn.active {
      background: var(--cm-card); border-color: var(--cm-border-strong); color: var(--cm-fg);
      box-shadow: 0 1px 4px rgba(0,0,0,0.22);
    }
    .cm-range {
      width: 100%; accent-color: var(--cm-emerald-solid); cursor: pointer; margin: 2px 0;
    }
    .cm-export-row {
      appearance: none; width: 100%;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 10px 12px; border-radius: 10px;
      border: 1px solid var(--cm-border); background: var(--cm-card);
      color: var(--cm-fg); font: 600 12.2px/1.2 var(--cm-font); cursor: pointer;
      transition: border-color .13s, background .13s;
    }
    .cm-export-row:hover { border-color: var(--cm-border-strong); background: var(--cm-hover); }
    .cm-kbd-pill {
      font-size: 10px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      padding: 2px 7px; border-radius: 6px;
      background: rgba(148, 163, 184, 0.14); border: 1px solid var(--cm-border); color: var(--cm-muted);
    }
    .cm-vec-box {
      display: flex; flex-direction: column; gap: 8px;
      padding: 10px; border-radius: 10px;
      background: rgba(0, 0, 0, 0.24); border: 1px solid var(--cm-border);
    }
    [data-theme="light"] .cm-vec-box { background: rgba(15, 23, 42, 0.04); }
    .cm-mod-item {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
      padding: 9px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-mod-req {
      font-size: 9.8px; font-weight: 700; padding: 1.5px 6px; border-radius: 5px;
      background: rgba(148, 163, 184, 0.14); border: 1px solid var(--cm-border); color: var(--cm-muted);
    }
    .cm-mod-req.ok { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald); }
    .cm-mod-req.need { background: rgba(251, 191, 36, 0.12); border-color: rgba(251, 191, 36, 0.42); color: var(--cm-amber); cursor: pointer; }
    .cm-adv-details {
      background: var(--cm-card); border: 1px solid var(--cm-border); border-radius: 10px; padding: 9px 11px;
    }
    .cm-adv-summary {
      cursor: pointer; font-size: 11.8px; font-weight: 600; color: var(--cm-muted); user-select: none;
    }
    .cm-adv-summary:hover { color: var(--cm-fg); }

    /* Sliding toggle switch (exact match to AGY Features Info tab) */
    .cm-switch-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 6px 0;
    }
    .cm-switch-row + .cm-switch-row { border-top: 1px solid var(--cm-border); padding-top: 10px; }
    .cm-switch {
      position: relative; display: inline-block; width: 38px; height: 22px; flex-shrink: 0; cursor: pointer;
    }
    .cm-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .cm-switch-slider {
      position: absolute; inset: 0; border-radius: 999px;
      background: rgba(148, 163, 184, 0.28); transition: background .16s ease;
    }
    .cm-switch-slider::before {
      content: ""; position: absolute; left: 3px; top: 3px;
      width: 16px; height: 16px; border-radius: 999px;
      background: #ffffff; transition: transform .16s ease;
      box-shadow: 0 1px 3px rgba(0,0,0,0.35);
    }
    .cm-switch input:checked + .cm-switch-slider { background: var(--cm-emerald-solid); }
    .cm-switch input:checked + .cm-switch-slider::before { transform: translateX(16px); }
    .cm-lang-grid {
      display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px;
      padding: 8px; border-radius: 9px; background: var(--cm-surface); border: 1px solid var(--cm-border);
    }

    /* Controls & forms */
    .cm-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .cm-row.nowrap { flex-wrap: nowrap; }
    .cm-grow { flex: 1 1 auto; min-width: 0; }
    .cm-subhdr { font-size: 10.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--cm-muted); font-weight: 700; }
    .cm-card {
      background: var(--cm-card); border: 1px solid var(--cm-border);
      border-radius: 10px; padding: 10px 11px;
      display: flex; flex-direction: column; gap: 7px;
    }
    .cm-card.support-card { border-color: rgba(167, 139, 250, 0.42); background: rgba(167, 139, 250, 0.06); }
    .cm-profile-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding: 6px 10px; border-radius: 9px;
      background: rgba(16, 185, 129, 0.06); border: 1px solid rgba(16, 185, 129, 0.22);
      font-size: 11px; color: var(--cm-muted);
    }
    .cm-profile-bar-lbl { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--cm-fg); }
    .cm-profile-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--cm-emerald); flex-shrink: 0; }
    .cm-input, .cm-select, .cm-textarea {
      width: 100%; background: var(--cm-surface); color: var(--cm-fg);
      border: 1px solid var(--cm-border); border-radius: 8px;
      padding: 6px 9px; font: inherit; font-size: 12px; outline: none;
    }
    .cm-input:focus, .cm-select:focus, .cm-textarea:focus { border-color: var(--cm-emerald); }
    .cm-select option { background: var(--cm-surface); color: var(--cm-fg); }
    .cm-textarea { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.2px; resize: vertical; }
    .cm-btn {
      appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      background: var(--cm-surface); color: var(--cm-fg);
      border: 1px solid var(--cm-border); border-radius: 8px;
      padding: 6px 11px; font: 600 11.8px/1.1 var(--cm-font);
      cursor: pointer; white-space: nowrap; transition: background .13s, border-color .13s;
    }
    .cm-btn:hover:not(:disabled) { background: var(--cm-hover); border-color: var(--cm-border-strong); }
    .cm-btn:disabled { opacity: .45; cursor: not-allowed; }
    .cm-btn.primary { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7; }
    .cm-btn.primary:hover:not(:disabled) { background: rgba(16, 185, 129, 0.24); }
    .cm-btn.sm { padding: 4px 9px; font-size: 11px; border-radius: 7px; }
    .cm-btn.star { border-color: rgba(251, 191, 36, 0.45); color: var(--cm-amber); background: rgba(251, 191, 36, 0.09); }
    .cm-btn.donate { border-color: rgba(167, 139, 250, 0.48); color: #c4b5fd; background: rgba(167, 139, 250, 0.11); }
    .cm-btn.danger { border-color: rgba(248, 113, 113, 0.4); color: var(--cm-danger); }
    .cm-link-btn {
      appearance: none; border: 0; background: transparent; padding: 2px 0;
      color: var(--cm-emerald); font: 600 11.5px/1.2 var(--cm-font); cursor: pointer;
    }
    .cm-link-btn:hover { text-decoration: underline; }
    .cm-link-btn.muted { color: var(--cm-muted); font-weight: 500; }
    .cm-link-btn.muted:hover { color: var(--cm-fg); }
    .cm-chk { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--cm-fg); cursor: pointer; }
    .cm-chk input { accent-color: var(--cm-emerald); margin: 0; }
    .cm-muted { color: var(--cm-muted); font-size: 11.2px; }
    .cm-empty {
      padding: 16px; text-align: center; color: var(--cm-muted);
      background: rgba(255, 255, 255, 0.015); border: 1px dashed var(--cm-border);
      border-radius: 10px; font-size: 11.8px;
    }
    .cm-pre { white-space: pre-wrap; word-break: break-word; font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; margin: 0; }
    .cm-list { margin: 2px 0 2px 16px; padding: 0; display: flex; flex-direction: column; gap: 2px; }
    .cm-bar-track { height: 5px; border-radius: 999px; background: rgba(148, 163, 184, 0.18); overflow: hidden; }
    .cm-bar-fill { height: 100%; border-radius: 999px; background: var(--cm-emerald); }
    .cm-eng-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 6px; }
    .cm-eng-item { padding: 8px 9px; border-radius: 8px; border: 1px solid var(--cm-border); background: rgba(255, 255, 255, 0.02); display: flex; flex-direction: column; gap: 3px; }
    .cm-eng-item.best { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.06); }
    .cm-eng-item.warn { border-color: rgba(251, 191, 36, 0.4); background: rgba(251, 191, 36, 0.05); }
    .cm-toast {
      position: fixed; right: 14px; bottom: 14px; z-index: 9998;
      background: var(--cm-card); border: 1px solid var(--cm-emerald-bd);
      color: var(--cm-fg); padding: 8px 13px; border-radius: 9px;
      font-size: 11.8px; font-weight: 600;
      opacity: 0; pointer-events: none; transform: translateY(6px);
      transition: opacity .16s, transform .16s;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    }
    .cm-toast.show { opacity: 1; transform: translateY(0); }
    .cm-toast.err { border-color: rgba(248, 113, 113, 0.6); color: var(--cm-danger); }
    /* One-time polite 72h GitHub Star prompt (1-in-1 with AntiGravity Features) */
    .cm-star-toast {
      position: fixed; right: 18px; bottom: 18px; z-index: 9600;
      width: min(332px, calc(100vw - 28px));
      background: var(--cm-surface);
      border: 1px solid rgba(251, 191, 36, 0.36);
      border-radius: 13px; padding: 12px 13px;
      display: flex; flex-direction: column; gap: 8px;
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.48);
    }
    .cm-star-toast-head {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .cm-star-toast-title {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 12.6px; font-weight: 700; color: var(--cm-fg);
    }
    .cm-star-toast-body {
      font-size: 11.5px; line-height: 1.42; color: var(--cm-muted);
    }
    .cm-star-toast-actions {
      display: flex; align-items: center; gap: 7px; flex-wrap: wrap;
    }
    .cm-star-toast-x {
      appearance: none; border: 0; background: transparent; color: var(--cm-muted);
      width: 22px; height: 22px; border-radius: 6px; cursor: pointer; font-size: 13px; line-height: 1;
    }
    .cm-star-toast-x:hover { color: var(--cm-fg); background: rgba(148, 163, 184, 0.14); }
    /* Wrapped gradient banner CTA in Info tab (1-in-1 with AntiGravity Features) */
    .cm-wrapped-btn {
      appearance: none; width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: 11px; cursor: pointer; text-align: left;
      border: 1px solid rgba(168, 85, 247, 0.36);
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(168, 85, 247, 0.16) 52%, rgba(163, 230, 53, 0.13));
      color: var(--cm-fg); font-family: var(--cm-font);
      transition: transform .13s ease, border-color .15s ease, filter .15s ease;
    }
    .cm-wrapped-btn:hover { border-color: rgba(192, 132, 252, 0.65); filter: brightness(1.06); }
    .cm-wrapped-btn:active { transform: scale(0.985); }
    .cm-wrapped-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .cm-wrapped-ico {
      width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.28), rgba(168, 85, 247, 0.34));
      color: #e9d5ff; font-size: 14px;
    }
    .cm-wrapped-txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .cm-wrapped-title { font-size: 12.6px; font-weight: 700; color: var(--cm-fg); }
    .cm-wrapped-sub { font-size: 10.8px; color: var(--cm-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cm-svg { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }

    /* Floating Modal Spotlight (1-in-1 with #agy-wn-toast) */
    .cm-modal-backdrop {
      position: fixed; inset: 0; z-index: 9500;
      background: rgba(5, 7, 11, 0.62); backdrop-filter: blur(5px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .cm-modal-card {
      width: 100%; max-width: 440px; max-height: calc(100vh - 32px); overflow-y: auto;
      background: var(--cm-surface); border: 1px solid var(--cm-emerald-bd);
      border-radius: 14px; padding: 15px 16px;
      display: flex; flex-direction: column; gap: 10px;
      box-shadow: 0 22px 60px rgba(0, 0, 0, 0.58);
    }

    /* Models & Info Cards */
    .cm-conn-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .cm-prov-block {
      display: flex; flex-direction: column; gap: 7px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-prov-block.active { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.06); }
    .cm-prov-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
      color: var(--cm-fg); font-family: inherit;
    }
    .cm-prov-row.active { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.08); }
    /* High-contrast accessible Wizard option cards (dark & light safe) */
    .cm-wiz-opt {
      appearance: none; width: 100%; text-align: left;
      display: flex; align-items: flex-start; gap: 10px;
      padding: 11px 12px; border-radius: 10px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
      color: var(--cm-fg); font: 400 12.2px/1.4 var(--cm-font);
      cursor: pointer; transition: border-color .14s, background .14s;
    }
    .cm-wiz-opt:hover { border-color: var(--cm-border-strong); background: var(--cm-hover); }
    .cm-wiz-opt:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 1px; }
    .cm-wiz-opt.active { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.10); }
    .cm-wiz-radio {
      width: 16px; height: 16px; margin-top: 2px; border-radius: 999px; flex-shrink: 0;
      border: 2px solid var(--cm-border-strong);
      display: inline-flex; align-items: center; justify-content: center;
    }
    .cm-wiz-opt.active .cm-wiz-radio { border-color: var(--cm-emerald); background: rgba(16, 185, 129, 0.18); }
    .cm-wiz-opt.active .cm-wiz-radio::after { content: ""; width: 8px; height: 8px; border-radius: 999px; background: var(--cm-emerald); }
    .cm-wiz-opt-body { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
    .cm-wiz-opt-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-weight: 700; font-size: 12.8px; color: var(--cm-fg); }
    .cm-wiz-opt-sub { font-size: 11.4px; color: var(--cm-muted); line-height: 1.42; }
    .cm-live-banner {
      display: flex; align-items: flex-start; gap: 8px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid rgba(52, 211, 153, 0.34); background: rgba(16, 185, 129, 0.08);
      font-size: 11.4px; line-height: 1.4; color: var(--cm-fg);
    }
    .cm-scope-strip {
      display: flex; flex-direction: column; gap: 6px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-btn.soon {
      opacity: 0.56; cursor: not-allowed; border-style: dashed;
      color: var(--cm-muted); background: transparent;
    }
    .cm-key-row {
      display: flex; flex-direction: column; gap: 5px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
      color: var(--cm-fg);
    }
    .cm-key-row.ok { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.06); }
    .cm-key-row.err { border-color: var(--cm-danger-bd); background: rgba(248, 113, 113, 0.07); }
    .cm-test-badge {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 10.8px; font-weight: 600; padding: 2px 7px; border-radius: 6px;
    }
    .cm-test-badge.ok { background: var(--cm-emerald-bg); color: var(--cm-emerald); border: 1px solid var(--cm-emerald-bd); }
    .cm-test-badge.err { background: var(--cm-danger-bg); color: var(--cm-danger); border: 1px solid var(--cm-danger-bd); }
    .cm-test-badge.warn { background: var(--cm-amber-bg); color: var(--cm-amber); border: 1px solid var(--cm-amber-bd); }
    .cm-warn-callout {
      padding: 9px 11px; border-radius: 9px;
      border: 1px solid rgba(245, 158, 11, 0.44); background: rgba(245, 158, 11, 0.09);
      font-size: 11.4px; line-height: 1.44; color: var(--cm-fg);
    }
    .cm-info-callout {
      padding: 9px 11px; border-radius: 9px;
      border: 1px solid rgba(52, 211, 153, 0.36); background: rgba(16, 185, 129, 0.08);
      font-size: 11.6px; line-height: 1.44; color: var(--cm-fg);
    }
    .cm-dir-item {
      appearance: none; width: 100%; text-align: left;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
      color: var(--cm-fg); font: 400 11.8px/1.35 var(--cm-font); cursor: pointer;
      transition: border-color .13s, background .13s;
    }
    .cm-dir-item:hover { border-color: var(--cm-border-strong); background: var(--cm-hover); }
    .cm-dir-item.active { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.09); }
    .cm-dot-sm {
      width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0;
      background: rgba(148, 163, 184, 0.45); display: inline-block;
    }
    .cm-dot-sm.ok { background: var(--cm-emerald); box-shadow: 0 0 6px rgba(52, 211, 153, 0.55); }
    .cm-dot-sm.warn { background: var(--cm-amber); }
    .cm-cli-box {
      padding: 10px; border-radius: 10px;
      border: 1px solid var(--cm-border); background: rgba(255, 255, 255, 0.018);
      display: flex; flex-direction: column; gap: 8px;
    }
    /* Exact 2-row compact CLI item matching frame_02_9s.jpg */
    .cm-cli-card {
      display: flex; flex-direction: column; gap: 6px;
      padding: 8px 9px; border-radius: 8px;
      border: 1px solid rgba(160, 174, 192, 0.14); background: var(--cm-surface);
    }
    .cm-cli-card-bottom {
      display: flex; align-items: center; justify-content: flex-end; gap: 6px;
    }
    .cm-tandem-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .cm-tandem-col { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .cm-tandem-lbl { font-size: 10.5px; color: var(--cm-muted); font-weight: 600; display: inline-flex; align-items: center; gap: 4px; }
    .cm-gtable {
      display: flex; flex-direction: column; gap: 5px;
      padding: 9px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-gtable-head, .cm-gtable-row {
      display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(76px, 0.85fr) minmax(62px, 0.7fr);
      gap: 8px; align-items: center;
    }
    .cm-gtable-head { font-size: 9.8px; text-transform: uppercase; letter-spacing: .04em; color: var(--cm-muted); font-weight: 700; padding-bottom: 3px; border-bottom: 1px solid var(--cm-border); }
    .cm-gtable-cell { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .cm-gtable-name { font-size: 11.5px; font-weight: 600; color: var(--cm-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cm-gtable-role { font-size: 10px; color: var(--cm-muted); font-weight: 500; }
    .cm-gtable-num { font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; color: var(--cm-emerald); }
    .cm-gtable-num.rpm { color: #93c5fd; }
    .cm-gtable-num.muted { color: var(--cm-muted); font-weight: 500; }
    .cm-gtable-num.warn { color: var(--cm-amber); }
    .cm-gtable-num.err { color: var(--cm-danger); }
    .cm-tip-callout {
      padding: 8px 10px; border-radius: 8px;
      border: 1px solid rgba(52, 211, 153, 0.25); background: rgba(16, 185, 129, 0.06);
      font-size: 11px; color: var(--cm-muted); line-height: 1.4;
    }
    .cm-info-cta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .cm-info-link-row {
      appearance: none; width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 9px 11px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-card);
      color: var(--cm-fg); font: 600 12px/1.2 var(--cm-font); cursor: pointer;
      transition: border-color .13s, background .13s;
    }
    .cm-info-link-row:hover { border-color: var(--cm-border-strong); background: var(--cm-hover); }
    .cm-new-pill {
      font-size: 9.5px; font-weight: 800; padding: 2px 6px; border-radius: 5px;
      background: var(--cm-emerald-bg); border: 1px solid var(--cm-emerald-bd); color: var(--cm-emerald);
    }
    .cm-media-card {
      display: flex; align-items: flex-start; gap: 10px;
      background: var(--cm-card); border: 1px solid var(--cm-border);
      border-radius: 10px; padding: 9px 10px;
    }
    .cm-media-thumb {
      width: 64px; height: 48px; border-radius: 6px; object-fit: cover; flex-shrink: 0;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-kind-badge {
      font-size: 9.5px; font-weight: 700; text-transform: uppercase;
      padding: 1px 5px; border-radius: 4px;
      background: rgba(148, 163, 184, 0.14); color: var(--cm-muted); flex-shrink: 0;
    }
    .cm-tour-dots { display: flex; align-items: center; gap: 6px; padding: 2px 0; }
    .cm-tour-dot {
      appearance: none; border: 0; padding: 0; cursor: pointer;
      width: 7px; height: 7px; border-radius: 9999px;
      background: rgba(148, 163, 184, 0.32); transition: width .16s, background .16s;
    }
    .cm-tour-dot.active { width: 18px; background: var(--cm-emerald); }
    .cm-tour-icon-badge {
      width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      background: var(--cm-emerald-bg); border: 1px solid var(--cm-emerald-bd); color: var(--cm-emerald);
      font-size: 16px;
    }
    .cm-uninstall-foot {
      margin-top: 4px; padding-top: 8px;
      border-top: 1px solid var(--cm-border);
      display: flex; flex-direction: column; gap: 7px;
    }
    .cm-uninstall-link {
      appearance: none; border: 0; background: transparent; padding: 4px 2px;
      display: inline-flex; align-items: center; gap: 6px; align-self: flex-start;
      color: var(--cm-muted); font: 500 11.4px/1 var(--cm-font); cursor: pointer;
      transition: color .14s;
    }
    .cm-uninstall-link:hover { color: var(--cm-danger); }
    .cm-uninstall-box {
      padding: 10px 11px; border-radius: 10px;
      border: 1px solid rgba(248, 113, 113, 0.38);
      background: rgba(248, 113, 113, 0.08);
      display: flex; flex-direction: column; gap: 8px;
    }
    .cm-uninstall-cmd {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.6px; padding: 6px 8px; border-radius: 7px;
      background: rgba(0, 0, 0, 0.25); border: 1px solid var(--cm-border);
      color: var(--cm-fg); word-break: break-all; user-select: all;
    }
    [data-theme="light"] .cm-uninstall-cmd { background: rgba(15, 23, 42, 0.06); }
    .cm-new-ide-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      padding: 9px 11px; border-radius: 10px;
      border: 1px solid var(--cm-emerald-bd); background: var(--cm-emerald-bg);
      color: var(--cm-fg); font-size: 11.8px; line-height: 1.4;
    }
    .cm-diag-alert {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding: 8px 10px; border-radius: 10px;
      border: 1px solid rgba(248, 113, 113, 0.48); background: rgba(248, 113, 113, 0.12);
      color: var(--cm-fg); font-size: 11.6px; line-height: 1.35;
    }
    .cm-diag-badge {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 2px 8px; border-radius: 999px; font-size: 10.6px; font-weight: 700;
      border: 1px solid var(--cm-border); background: var(--cm-panel-soft);
    }
    .cm-diag-badge.ok { color: var(--cm-emerald); border-color: var(--cm-emerald-bd); background: var(--cm-emerald-bg); }
    .cm-diag-badge.warn { color: var(--cm-amber); border-color: rgba(251, 191, 36, 0.42); background: rgba(251, 191, 36, 0.12); }
    .cm-diag-badge.error { color: var(--cm-danger); border-color: rgba(248, 113, 113, 0.46); background: rgba(248, 113, 113, 0.14); }
    .cm-diag-list { display: flex; flex-direction: column; gap: 5px; }
    .cm-diag-item {
      display: flex; align-items: flex-start; gap: 7px;
      padding: 6px 8px; border-radius: 8px;
      border: 1px solid var(--cm-border); background: var(--cm-panel-soft);
      font-size: 11.4px; line-height: 1.35;
    }
    .cm-diag-dot {
      width: 7px; height: 7px; border-radius: 999px; flex: 0 0 7px; margin-top: 4px;
      background: #94a3b8;
    }
    .cm-diag-dot.ok { background: var(--cm-emerald); }
    .cm-diag-dot.warn { background: var(--cm-amber); }
    .cm-diag-dot.error { background: var(--cm-danger); box-shadow: 0 0 6px rgba(248, 113, 113, 0.7); }
    .cm-diag-preview {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.4px; line-height: 1.38; max-height: 150px; overflow-y: auto;
      padding: 7px 8px; border-radius: 8px; white-space: pre-wrap; word-break: break-word;
      border: 1px solid var(--cm-border); background: rgba(0, 0, 0, 0.24); color: var(--cm-fg);
    }
    [data-theme="light"] .cm-diag-preview { background: rgba(15, 23, 42, 0.05); }
  `;

  const SVG_ICONS = {
    search: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>',
    dossierPen: '<svg class="cm-dossier-svg" width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6.5"/><line x1="8" y1="9" x2="11" y2="9"/><line x1="8" y1="13" x2="10" y2="13"/><path class="cm-nib" d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12.5 14.5l-4 1 1-4Z"/></svg>',
    sparkle: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>',
    layers: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
    power: '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>',
    download: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    star: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    heart: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    folder: '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    zap: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    globe: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    chat: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    clip: '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
    pip: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg>',
    expand: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
    sliders: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    sliders2: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="8.5" x2="7.1" y2="8.5"/><circle cx="9.5" cy="8.5" r="2.4"/><line x1="11.9" y1="8.5" x2="20" y2="8.5"/><line x1="4" y1="15.5" x2="12.1" y2="15.5"/><circle cx="14.5" cy="15.5" r="2.4"/><line x1="16.9" y1="15.5" x2="20" y2="15.5"/></svg>',
    receipt: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>',
    book: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    compass: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    hourglass: '<svg width="9.5" height="9.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>',
    activity: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    alertTriangle: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    wrench: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
    send: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  };

  function svgIcon(name) {
    const sp = document.createElement('span');
    sp.className = 'cm-svg';
    sp.setAttribute('aria-hidden', 'true');
    sp.innerHTML = SVG_ICONS[name] || '';
    return sp;
  }

  function fmtCompactCount(n) {
    const v = Number(n || 0);
    if (v >= 100000) return Math.round(v / 1000) + 'k';
    if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(Math.round(v));
  }

  function fmtTimeHHMM(ts) {
    if (!ts) return '';
    try {
      const d = new Date(Number(ts));
      if (Number.isNaN(d.getTime())) return '';
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    } catch { return ''; }
  }

  function injectStylesOnce(styleRoot = null) {
    const target = styleRoot || document.head;
    if (!target) return;
    const existing = typeof target.querySelector === 'function'
      ? target.querySelector('#cm-unified-ui-styles')
      : document.getElementById('cm-unified-ui-styles');
    if (existing) return;
    const st = document.createElement('style');
    st.id = 'cm-unified-ui-styles';
    st.textContent = STYLES;
    target.appendChild(st);
  }

  let tipSeq = 0;
  let tipHandlersInstalled = false;
  function installTooltipSupport() {
    if (tipHandlersInstalled) return;
    tipHandlersInstalled = true;
    const probe = document.createElement('div');
    try { probe.popover = 'hint'; } catch {}
    if (probe.popover !== 'hint') {
      document.addEventListener('beforetoggle', (ev) => {
        const tgt = ev.target;
        if (tgt && tgt.getAttribute && tgt.getAttribute('popover') === 'hint' && ev.newState === 'open') {
          try { tgt.popover = 'auto'; } catch {}
        }
      }, true);
    }
    document.addEventListener('toggle', (ev) => {
      const tgt = ev.target;
      if (!tgt || !tgt.id || !tgt.classList || !tgt.classList.contains('cm-tip-pop')) return;
      const isOpen = ev.newState === 'open';
      document.querySelectorAll(`[popovertarget="${CSS.escape(tgt.id)}"], [interestfor="${CSS.escape(tgt.id)}"]`).forEach((btn) => {
        btn.setAttribute('aria-expanded', String(isOpen));
      });
    }, true);
  }

  function positionTipFallback(btn, pop) {
    pop.classList.add('cm-tip-js-pos');
    const br = btn.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const pad = 10;
    const w = pr.width || 290;
    const h = pr.height || 80;
    let top = br.bottom + 7;
    if (top + h > window.innerHeight - pad && br.top - h - 7 >= pad) {
      top = br.top - h - 7;
    }
    let left = br.left - 12;
    if (left + w > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - w - pad);
    }
    if (left < pad) left = pad;
    pop.style.position = 'fixed';
    pop.style.inset = 'auto';
    pop.style.margin = '0';
    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  function makeHelpTip(title, bodyText) {
    const id = `cm-tip-${++tipSeq}`;
    const anc = `--cm-anc-${tipSeq}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cm-tip-btn';
    btn.textContent = '?';
    btn.style.setProperty('anchor-name', anc);
    btn.setAttribute('aria-label', title || 'Help');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('interestfor', id);
    btn.setAttribute('popovertarget', id);
    btn.setAttribute('popovertargetaction', 'show');

    const pop = document.createElement('div');
    pop.id = id;
    pop.style.setProperty('position-anchor', anc);
    pop.setAttribute('popover', 'hint');
    pop.setAttribute('role', 'tooltip');
    pop.className = 'cm-tip-pop';
    if (title) {
      const h = document.createElement('div');
      h.className = 'cm-tip-pop-title';
      h.textContent = title;
      pop.appendChild(h);
    }
    const p = document.createElement('div');
    p.textContent = bodyText;
    pop.appendChild(p);

    const hasNativeInterest = typeof HTMLButtonElement !== 'undefined' && ('interestForElement' in HTMLButtonElement.prototype);
    let closeTimer = null;
    const showPop = () => {
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      try {
        if (typeof pop.showPopover === 'function') {
          if (!pop.matches(':popover-open')) pop.showPopover();
        } else {
          pop.style.display = 'block';
        }
        positionTipFallback(btn, pop);
      } catch {}
    };
    const scheduleHide = () => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        try {
          if (typeof pop.hidePopover === 'function') {
            if (pop.matches(':popover-open')) pop.hidePopover();
          } else {
            pop.style.display = 'none';
          }
        } catch {}
      }, 160);
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); showPop(); });
    if (!hasNativeInterest) {
      btn.addEventListener('mouseenter', showPop);
      btn.addEventListener('mouseleave', scheduleHide);
      btn.addEventListener('focus', showPop);
      btn.addEventListener('blur', scheduleHide);
      pop.addEventListener('mouseenter', () => { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; } });
      pop.addEventListener('mouseleave', scheduleHide);
    }

    const frag = document.createDocumentFragment();
    frag.append(btn, pop);
    return frag;
  }

  function el(tag, attrs, ...children) {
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

  function fmt(str, vars = {}) {
    return String(str || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
  }

  function dotClassFor(c) {
    const k = String(c?.kind || '').toLowerCase();
    const st = String(c?.state || '').toLowerCase();
    if (st.includes('archived') || st.includes('completed')) return 'done';
    if (k === 'rule' || k === 'constraint') return 'rule';
    if (k === 'bug' || k === 'defect') return 'bug';
    if (k === 'decision') return 'decision';
    if (k === 'idea' || k === 'exploration') return 'idea';
    return '';
  }

  function tagLabelAndClass(tag, lang) {
    const k = String(tag || 'note').toLowerCase();
    const isRu = lang === 'ru' || lang === 'uk';
    if (k === 'active') return [isRu ? 'Активно' : 'Active', 'active'];
    if (k === 'decision') return [isRu ? 'Решение' : 'Decision', 'decision'];
    if (k === 'rule') return [isRu ? 'Правило' : 'Rule', 'rule'];
    if (k === 'todo' || k === 'bug') return [isRu ? 'Задача' : 'Todo', 'todo'];
    if (k === 'done') return [isRu ? 'Готово' : 'Done', 'done'];
    if (k === 'dead_end') return [isRu ? 'Устарело' : 'Obsolete', 'done'];
    return [k, 'done'];
  }

  function mountCrossmemUnifiedUi(adapter, opts = {}) {
    injectStylesOnce(opts.styleRoot || null);
    installTooltipSupport();

    const i18nBundle = opts.i18n || globalScope.CROSSMEM_I18N || {};
    const UI_LANGS = i18nBundle.langs || i18nBundle.UI_LANGS || [
      { code: 'en', short: 'EN', native: 'English' },
      { code: 'ru', short: 'RU', native: 'Русский' },
    ];
    const UI_STRINGS = i18nBundle.strings || i18nBundle.UI_STRINGS || { en: {} };
    const LINKS = i18nBundle.links || i18nBundle.CROSSMEM_LINKS || {};
    const resolveLang = opts.resolveLang || globalScope.resolveCrossmemLang || ((p) => (UI_STRINGS[p] ? p : 'en'));
    const root = opts.root || document.getElementById('app');
    if (root && root.style) {
      root.style.setProperty('--cm-sub-sticky-top', opts.hideTopbar ? '0px' : 'var(--cm-topbar-h, 42px)');
    }

    const initialLang = resolveLang('', typeof navigator !== 'undefined' ? navigator.language : 'en');
    const rawInitialView = opts.initialView || opts.initialTab || 'chronicle';
    const initView = rawInitialView === 'media' ? 'search' : rawInitialView;

    const state = {
      lang: initialLang,
      secondaryLang: initialLang !== 'en' ? initialLang : 'ru',
      langManual: false,
      langMenuOpen: false,
      view: initView, // 'chronicle' | 'search' | 'compact' | 'settings' | 'wizard' | 'chat-settings'
      settingsTab: 'chat', // 'chat' | 'search' | 'models' | 'modules' | 'info'
      modelsScope: 'all', // 'all' (global across all IDEs by default) | 'ide' (current IDE override)
      diagData: null,
      diagLoading: false,
      diagRepairing: false,
      diagExpanded: false,
      diagReportOpen: false,
      diagNote: '',
      diagSending: false,
      diagSendResult: null,
      diagReportBundle: null,
      wizardStep: 1,
      wizardAutoChecked: false,
      wizardBusy: false,
      wizardKeyMsg: '',
      newIdeBusy: false,
      dismissedIdePromptsLocal: [],
      codexTrustBannerDismissedLocal: false,
      codexTrustBannerBusy: false,
      busy: false,
      vecPollTimer: null,
      overview: null,
      chronicle: null,
      chronicleLoading: false,
      showWhatsNew: false,
      whatsNewChecked: false,
      showTour: false,
      tourStep: 0,
      showUninstallConfirm: false,
      uninstallScope: (opts.hostSource === 'codex' || opts.hostSource === 'claude' || opts.hostSource === 'agy' || opts.hostSource === 'opencode' || opts.hostSource === 'kiro') ? 'ide' : 'all',
      kbStatus: null,
      kbLoading: false,
      kbBusy: false,
      extractBusy: false,
      showStarPrompt: false,
      starPromptChecked: false,
      // Active context
      hostSource: opts.hostSource || '',
      sessionUid: opts.initialSessionUid || '',
      pinnedLiveRoute: false,
      liveIsNewEmptyChat: false,
      projectKey: opts.initialProjectKey || '',
      // Chronicle UI
      plane: 'plane1',
      openCardId: '',
      chrDrawer: '', // '' | 'settings' | 'preview' | 'add' | 'assign' | 'merge'
      previewData: null,
      mergePreview: null,
      mergeBusy: false,
      mergeResolutions: {},
      archiveQuery: '',
      archiveShowAll: false,
      // Unified Search (All | Chats | Memory | Media + Narrow-First filters)
      searchQuery: opts.initialQuery || '',
      searchScope: rawInitialView === 'media' ? 'media' : 'all',
      searchArea: 'all', // 'all' | 'project' | 'chat'
      searchRole: 'all', // 'all' | 'user' | 'assistant'
      searchSubagents: false,
      searchSources: ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'], // multi-select IDE & local .md combination
      searchRes: null,
      mediaKind: 'all',
      mediaItems: null,
      // 1-in-1 Smart Chat Compact
      compactSessionUid: '',
      compactLoading: false,
      compactData: null,
      compactPlan: null,
      compactStats: null,
      compactModes: {},
      compactEditedTitles: {},
      compactEditedDetails: {},
      compactDeletedIds: [],
      compactCustomNotes: [],
      compactEditingId: '',
      compactShowAddNote: false,
      compactShowMedia: false,
      compactShowRaw: false,
      compactShortRelay: false,
      compactCompiled: '',
      compactHandoff: '',
      compactRelay: '',
      // Settings & Updater
      connFormProto: '',
      showAddGeminiKey: false,
      showSupportBox: false,
      showInfoLangGrid: false,
      updateBusy: false,
      cliRefreshing: false,
      liveConnected: false,
      lastFocusSyncAt: 0,
      toastTimer: null,
      wizardTargetIde: 'all', // 'all' | 'agy' | 'codex' | 'opencode' | 'claude' | 'kiro'
      wizardShowPerIde: false,
      wizardDone: false,
      wizardKeyTests: {},
      wizardCliTests: {},
      wizardOllamaTest: null,
      wizardKbScope: 'global',
      codexHookVerify: null,
      codexHookVerifyLoading: false,
      chatSetStep: 1,
      chatSetDone: false,
      chatSetWantProject: false,
      closeTabBlocked: false,
    };

    const t = (k, vars) => {
      const raw = (UI_STRINGS[state.lang] && UI_STRINGS[state.lang][k]) || (UI_STRINGS.en && UI_STRINGS.en[k]) || k;
      return vars ? fmt(raw, vars) : raw;
    };

    function setLang(code, langOpts = {}) {
      const resolved = resolveLang(code, 'en');
      state.lang = resolved;
      if (resolved !== 'en') state.secondaryLang = resolved;
      const persist = langOpts?.persist !== false;
      if (persist) {
        state.langManual = true;
        void adapter.saveUiPrefs({ lang: resolved });
      }
      state.langMenuOpen = false;
      render();
    }

    function showToast(msg, isErr = false) {
      if (state.toastTimer) clearTimeout(state.toastTimer);
      const toastHost = (opts.styleRoot && typeof opts.styleRoot.appendChild === 'function')
        ? opts.styleRoot
        : document.body;
      let bar = toastHost.querySelector ? toastHost.querySelector('#cm-toast') : document.getElementById('cm-toast');
      if (!bar) {
        bar = el('div', { id: 'cm-toast', class: 'cm-toast', role: 'status' });
        toastHost.appendChild(bar);
      }
      bar.textContent = String(msg || '');
      bar.className = 'cm-toast show' + (isErr ? ' err' : '');
      state.toastTimer = setTimeout(() => { bar.className = 'cm-toast'; }, 3800);
    }

    function openExternal(url) {
      if (adapter.openExternal) { adapter.openExternal(url); return; }
      try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {}
    }

    function openWrappedPage(extra = {}) {
      const yr = new Date().getFullYear();
      const params = new URLSearchParams({ lang: state.lang || 'en', year: String(yr) });
      if (extra.sources) params.set('sources', String(extra.sources));
      if (extra.period) params.set('period', String(extra.period));
      if (extra.scope) params.set('scope', String(extra.scope));
      if (extra.project) params.set('project', String(extra.project));
      if (extra.chats) params.set('chats', String(extra.chats));
      if (extra.format) params.set('format', String(extra.format));
      if (extra.slide) params.set('slide', String(extra.slide));
      if (typeof adapter.openWrapped === 'function') {
        void adapter.openWrapped({ query: params.toString(), lang: state.lang || 'en', year: yr, ...extra });
        showToast(t('wrappedOpening'));
        return;
      }
      openExternal(`/wrapped?${params.toString()}`);
    }

    function dismissStarPrompt({ openRepo = false, showThanks = false } = {}) {
      state.showStarPrompt = false;
      state.starPromptChecked = true;
      try { localStorage.setItem('crossmem_star_prompt_done', '1'); } catch {}
      if (state.overview?.uiPrefs) state.overview.uiPrefs.starPromptDone = true;
      if (state.overview?.config?.ui) state.overview.config.ui.starPromptDone = true;
      void adapter.saveUiPrefs({ starPromptDone: true });
      if (openRepo) openExternal(LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem');
      if (showThanks) showToast(t('starThanks'));
      render();
    }

    function copyText(text, okMsg) {
      const s = String(text || '');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(s).then(() => showToast(okMsg || t('copied'))).catch(() => showToast(okMsg || t('copied')));
      } else {
        showToast(okMsg || t('copied'));
      }
    }

    function downloadBlob(filename, content, mime = 'text/plain;charset=utf-8') {
      try {
        const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1500);
        return true;
      } catch {
        return false;
      }
    }

    function renderChatReceiptPng(data) {
      try {
        const cv = document.createElement('canvas');
        cv.width = 1080;
        cv.height = 680;
        const ctx = cv.getContext('2d');
        if (!ctx) return false;
        const grad = ctx.createLinearGradient(0, 0, 1080, 680);
        grad.addColorStop(0, '#0f1218');
        grad.addColorStop(1, '#181d27');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 680);
        ctx.strokeStyle = 'rgba(52,211,153,0.45)';
        ctx.lineWidth = 3;
        ctx.strokeRect(36, 36, 1008, 608);
        ctx.fillStyle = '#34d399';
        ctx.font = '700 22px "Segoe UI", sans-serif';
        ctx.fillText(`CROSSMEM · ${String(data.source || 'CODEX').toUpperCase()} RECEIPT`, 72, 96);
        ctx.fillStyle = '#f4f4f5';
        ctx.font = '700 38px "Segoe UI", sans-serif';
        const title = String(data.title || 'Active chat').slice(0, 44);
        ctx.fillText(title, 72, 162);
        ctx.fillStyle = '#9ca3af';
        ctx.font = '500 22px "Segoe UI", sans-serif';
        ctx.fillText(`${String(data.project || 'Workspace')} · ${String(data.generatedAt || '').slice(0, 10)}`, 72, 206);
        const metrics = [
          ['TURNS', String(data.turns || 0)],
          ['USER / AI', `${data.userMsgs || 0} / ${data.aiMsgs || 0}`],
          ['CONTEXT', `${Number(data.contextPct || 0)}%`],
          ['SIZE', `${Math.round(Number(data.totalChars || 0) / 1000 * 10) / 10}k chars`],
        ];
        metrics.forEach(([lbl, val], i) => {
          const x = 72 + (i % 2) * 475;
          const y = 264 + Math.floor(i / 2) * 140;
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fillRect(x, y, 445, 112);
          ctx.strokeStyle = 'rgba(148,163,184,0.2)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x, y, 445, 112);
          ctx.fillStyle = '#9ca3af';
          ctx.font = '700 16px "Segoe UI", sans-serif';
          ctx.fillText(lbl, x + 22, y + 36);
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 36px "Segoe UI", sans-serif';
          ctx.fillText(val, x + 22, y + 86);
        });
        ctx.fillStyle = '#6b7280';
        ctx.font = '500 18px "Segoe UI", sans-serif';
        ctx.fillText(`CrossMem v${data.version || '1.7'} · github.com/WiseYaroslav28/crossmem`, 72, 608);
        cv.toBlob((blob) => {
          if (blob) downloadBlob(`crossmem-receipt-${Date.now()}.png`, blob, 'image/png');
        }, 'image/png');
        return true;
      } catch {
        return false;
      }
    }

    function makeSwitch(checked, onToggle, attrs = {}) {
      return el('label', { class: 'cm-switch' },
        el('input', {
          type: 'checkbox',
          checked: Boolean(checked),
          ...attrs,
          onchange: (e) => { void onToggle(Boolean(e.target.checked), e); },
        }),
        el('span', { class: 'cm-switch-slider' }),
      );
    }

    function ensureVectorPolling() {
      if (state.vecPollTimer) return;
      if (typeof adapter.getVectorStatus !== 'function') return;
      state.vecPollTimer = setInterval(async () => {
        try {
          const s = state.overview?.config?.search || {};
          const st = await adapter.getVectorStatus({
            embeddingProvider: s.embeddingProvider,
            modelProfile: s.vectorModel,
            ollamaEmbedModel: s.ollamaEmbedModel,
            geminiEmbedModel: s.geminiEmbedModel,
          });
          if (st?.ok && state.overview) {
            state.overview.vectorStatus = st;
            if (state.view === 'settings' && state.settingsTab === 'search') render();
          }
          if (!st?.busy) {
            clearInterval(state.vecPollTimer);
            state.vecPollTimer = null;
          }
        } catch {
          clearInterval(state.vecPollTimer);
          state.vecPollTimer = null;
        }
      }, 1600);
    }

    function applyUiPrefsFromOverview(ov) {
      const ui = ov?.uiPrefs || ov?.config?.ui || {};
      if (ui.lang && !state.langManual) {
        state.lang = resolveLang(ui.lang, '');
        if (state.lang !== 'en') state.secondaryLang = state.lang;
      }
      if (!state.whatsNewChecked && ov?.ok) {
        state.whatsNewChecked = true;
        const isPre = String(ov.version || '').includes('-');
        const firstSeen = Number(ui.firstSeenAt || 0);
        const minAge = Number(i18nBundle.spotlightMinAgeMs || 86400000);
        const oldEnough = firstSeen > 0 && (Date.now() - firstSeen) >= minAge;
        const seen = String(ui.lastSeenWhatsNewVersion || '');
        const spotId = String(i18nBundle.spotlightId || '');
        if (i18nBundle.spotlightAutoPopup && spotId && !isPre && oldEnough && seen !== spotId && seen !== String(i18nBundle.version || '')) {
          state.showWhatsNew = true;
        }
      }
      if (!state.starPromptChecked && ov?.ok) {
        state.starPromptChecked = true;
        let localDone = false;
        try { localDone = localStorage.getItem('crossmem_star_prompt_done') === '1'; } catch {}
        const firstSeen = Number(ui.firstSeenAt || 0);
        const starMinAge = Number(i18nBundle.starMinAgeMs || (72 * 60 * 60 * 1000));
        const starOldEnough = firstSeen > 0 && (Date.now() - firstSeen) >= starMinAge;
        if (!ui.starPromptDone && !localDone && starOldEnough) {
          state.showStarPrompt = true;
        }
      }
      if (!state.wizardAutoChecked && ov?.ok) {
        state.wizardAutoChecked = true;
        const hasKey = Number(ov.provider?.geminiKeyCount || 0) > 0 || Boolean(ov.provider?.hasOpenAiCompat);
        const hasMode = String(ov.provider?.mode || ov.config?.chronicle?.provider || 'off') !== 'off';
        const hasCli = Array.isArray(ov.config?.chronicle?.routing?.cliEnabled) && ov.config.chronicle.routing.cliEnabled.length > 0;
        if (ui.wizardCompleted !== true && !hasKey && !hasMode && !hasCli && !opts.initialView && !opts.initialTab) {
          state.view = 'wizard';
          state.wizardStep = 1;
        }
      }
    }

    let overviewReqSeq = 0;
    let chronicleReqSeq = 0;
    let chatSwitchSeq = 0;
    async function loadOverview(silent = false) {
      const mySeq = ++overviewReqSeq;
      if (!silent) { state.busy = true; render(); }
      try {
        // In IDE-embedded panes (Codex/AGY/Claude), honor explicit live DOM context pushed via setContext()
        // (e.g. Codex Desktop's React MemoryRouter active thread!) while still allowing backend auto-discovery
        // when no DOM route has been pinned (e.g. SEP-1865 MCP App iframe).
        const followLive = opts.allowSessionPicker === false;
        const usePinnedLive = followLive && state.pinnedLiveRoute;
        const d = await adapter.getOverview({
          sessionUid: usePinnedLive
            ? (state.liveIsNewEmptyChat ? '' : (state.sessionUid || ''))
            : (followLive ? undefined : (state.sessionUid || undefined)),
          isNewEmptyChat: usePinnedLive ? Boolean(state.liveIsNewEmptyChat) : undefined,
          projectKey: followLive ? undefined : (state.projectKey || undefined),
          hostSource: state.hostSource || undefined,
        });
        if (mySeq !== overviewReqSeq) return;
        if (!d || !d.ok) {
          showToast(t('errPrefix') + (d?.error || 'overview failed'), true);
          return;
        }
        state.overview = d;
        applyUiPrefsFromOverview(d);
        if (d.hostSource) state.hostSource = d.hostSource;
        const nextUid = String(d.activeSession?.sessionUid || '');
        const nextPk = String(d.activeSession?.projectKey || 'global-unassigned');
        const switchedChat = followLive && (nextUid !== state.sessionUid || Boolean(d.activeSession?.isNewEmptyChat));
        if (followLive || !state.sessionUid) {
          state.sessionUid = nextUid;
        }
        if (followLive || !state.projectKey) {
          state.projectKey = nextPk;
        }
        if (switchedChat) {
          state.compactSessionUid = nextUid;
          state.compactData = null;
          state.compactPlan = null;
          state.compactStats = null;
        } else if (!state.compactSessionUid) {
          state.compactSessionUid = state.sessionUid || (followLive ? '' : (d.recentSessions?.[0]?.session_uid || ''));
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    async function loadDiagnostics(silent = false) {
      if (typeof adapter.getDiagnostics !== 'function') return null;
      if (!silent) { state.diagLoading = true; render(); }
      try {
        const d = await adapter.getDiagnostics({ hostSource: state.hostSource || opts.hostSource || 'webui' });
        if (d && d.ok) {
          state.diagData = d;
          if (d.overall === 'error') state.diagExpanded = true;
        }
        return d;
      } catch (err) {
        state.diagData = {
          ok: true,
          overall: 'error',
          summary: { ok: 0, warn: 0, error: 1 },
          checks: [{ id: 'daemons', status: 'error', summary: String(err?.message || 'Daemon unreachable'), detail: t('diagOfflineHint') }],
          recentErrors: [String(err?.message || err)],
          reportChannels: { githubIssueBase: `${LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'}/issues/new`, workerUrl: '', workerReady: false },
        };
        return state.diagData;
      } finally {
        state.diagLoading = false;
        render();
      }
    }

    async function runDiagnosticsRepair() {
      if (typeof adapter.repairDiagnostics !== 'function') {
        await loadOverview(false);
        return;
      }
      state.diagRepairing = true;
      render();
      try {
        const r = await adapter.repairDiagnostics({ hostSource: state.hostSource || opts.hostSource || 'webui', reloadAgy: state.hostSource === 'agy' });
        if (r?.diagnostics?.ok) state.diagData = r.diagnostics;
        showToast(r?.ok ? t('diagRepairDone') : (r?.error || 'Repair failed'), !r?.ok);
        await loadOverview(true);
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.diagRepairing = false;
        render();
      }
    }

    async function prepareBugReportBundle() {
      if (typeof adapter.buildBugReport === 'function') {
        try {
          const b = await adapter.buildBugReport({
            diagnostics: state.diagData || undefined,
            hostSource: state.hostSource || opts.hostSource || 'webui',
            userNote: state.diagNote || '',
          });
          if (b?.ok) {
            state.diagReportBundle = b;
            return b;
          }
        } catch {}
      }
      const fallbackMd = `CrossMem Self-Diagnostics\nHost: ${state.hostSource || 'webui'}\nOverall: ${state.diagData?.overall || 'unknown'}\nNote: ${state.diagNote || ''}`;
      const url = `${LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'}/issues/new?labels=bug,self-diagnostics&body=${encodeURIComponent(fallbackMd)}`;
      state.diagReportBundle = { ok: true, reportId: 'local', markdown: fallbackMd, githubIssueUrl: url };
      return state.diagReportBundle;
    }

    async function loadChronicle(silent = false) {
      const myChrSeq = ++chronicleReqSeq;
      state.chronicleLoading = true;
      if (!silent) { state.busy = true; }
      render();
      try {
        const hostSrc = state.hostSource || state.overview?.activeSession?.source || 'agy';
        const d = await adapter.getChronicle({
          // Pass undefined when projectKey isn't resolved yet so backend resolves from sessionUid instead of poisoning with 'global-unassigned'!
          projectKey: state.projectKey || undefined,
          sessionUid: state.sessionUid || undefined,
          isNewEmptyChat: state.pinnedLiveRoute ? Boolean(state.liveIsNewEmptyChat) : undefined,
          hostSource: ['agy', 'codex', 'claude'].includes(hostSrc) ? hostSrc : 'agy',
        });
        if (myChrSeq !== chronicleReqSeq) return;
        if (!d || !d.ok) {
          showToast(t('errPrefix') + (d?.error || 'chronicle failed'), true);
        } else {
          state.chronicle = d;
          if (d.activeSession?.sessionUid && !state.sessionUid) state.sessionUid = d.activeSession.sessionUid;
          if (d.activeProjectKey) state.projectKey = d.activeProjectKey;
          else if (d.filterProjectKey) state.projectKey = d.filterProjectKey;
        }
      } catch (err) {
        if (myChrSeq === chronicleReqSeq) showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        if (myChrSeq === chronicleReqSeq) {
          state.chronicleLoading = false;
          state.busy = false;
          render();
        }
      }
    }

    async function openMergeDrawer() {
      state.chrDrawer = 'merge';
      state.mergeBusy = true;
      state.mergePreview = null;
      state.mergeResolutions = {};
      render();
      try {
        const d = await adapter.previewBranchMerge({ projectKey: state.projectKey, sessionUid: state.sessionUid });
        state.mergePreview = d && d.ok ? d : { ok: false, error: d?.error || 'Preview failed' };
        if (d?.ok && Array.isArray(d.conflicts)) {
          for (const cf of d.conflicts) {
            state.mergeResolutions[cf.branchTopicId] = { action: 'replace_project', projectTopicId: cf.projectTopicId };
          }
        }
      } catch (err) {
        state.mergePreview = { ok: false, error: String(err?.message || err) };
      } finally {
        state.mergeBusy = false;
        render();
      }
    }

    async function openContextPreview() {
      state.chrDrawer = 'preview';
      state.previewData = null;
      render();
      try {
        state.previewData = await adapter.getContextPreview({
          projectKey: state.projectKey || undefined,
          sessionUid: state.sessionUid || undefined,
          hostSource: state.hostSource || 'agy',
        });
      } catch (err) {
        state.previewData = { ok: false, error: String(err?.message || err) };
      }
      render();
    }

    async function runSearch() {
      if (state.searchScope === 'media') {
        await loadMedia();
        return;
      }
      const q = state.searchQuery.trim();
      if (!q) return;
      state.busy = true;
      render();
      try {
        const activeSrcs = Array.isArray(state.searchSources) && state.searchSources.length
          ? state.searchSources
          : ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'];
        state.searchRes = await adapter.search({
          query: q,
          searchArea: state.searchArea || 'all',
          sources: state.searchArea === 'chat' ? [state.hostSource || 'codex'] : activeSrcs,
          sessionUid: state.sessionUid || undefined,
          projectKey: state.projectKey || undefined,
          role: state.searchRole || 'all',
          includeSubagents: Boolean(state.searchSubagents),
          limit: 18,
        });
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    async function loadMedia() {
      state.busy = true;
      render();
      try {
        const d = await adapter.getMedia({
          query: state.searchQuery.trim(),
          kind: state.mediaKind === 'all' ? undefined : state.mediaKind,
          limit: 30,
        });
        state.mediaItems = d?.ok ? (d.items || []) : [];
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    function buildCompactOverrides() {
      return {
        modes: state.compactModes,
        editedTitles: state.compactEditedTitles,
        editedDetails: state.compactEditedDetails,
        deletedIds: state.compactDeletedIds,
        customNotes: state.compactCustomNotes,
      };
    }

    async function recompileCompact() {
      const plan = state.compactPlan || state.compactData?.plan || state.compactData;
      if (!plan) return;
      try {
        const d = await adapter.compactCompile({
          plan,
          overrides: buildCompactOverrides(),
        });
        if (d?.ok) {
          state.compactStats = d.stats || state.compactStats;
          state.compactCompiled = String(d.compactPrompt || d.rendered || '');
          state.compactHandoff = String(d.handoffMarkdown || '');
          state.compactRelay = String(d.mcpRelayPrompt || '');
          render();
        }
      } catch {}
    }

    async function runCompactAnalyze(forceSessionUid = '', forceRefresh = false) {
      const ov = state.overview || {};
      const isLiveEmpty = Boolean(ov.activeSession?.isNewEmptyChat);
      const sessUid = forceSessionUid
        || state.compactSessionUid
        || state.sessionUid
        || ov.activeSession?.sessionUid
        || (opts.allowSessionPicker !== false ? (ov.recentSessions?.[0]?.session_uid || '') : '');
      if (isLiveEmpty || !sessUid) {
        state.compactLoading = false;
        state.compactData = { ok: false, isEmptyChat: true, error: t('scNoTurns') };
        render();
        return;
      }
      state.compactSessionUid = sessUid;
      state.compactLoading = true;
      state.compactData = null;
      state.compactPlan = null;
      state.compactStats = null;
      state.compactEditingId = '';
      render();
      try {
        const d = await adapter.compactAnalyze({
          sessionUid: sessUid,
          hostSource: state.hostSource || undefined,
          useAi: true,
          forceRefresh: Boolean(forceRefresh),
          lang: (state.lang === 'ru' || state.lang === 'uk') ? 'ru' : 'en',
        });
        if (!d?.ok) {
          showToast(t('errPrefix') + (d?.error || 'compact failed'), true);
          state.compactData = { ok: false, error: d?.error || 'Smart Compact failed' };
        } else {
          const planObj = d.plan || d;
          const theses = Array.isArray(d.theses) ? d.theses : (Array.isArray(planObj.theses) ? planObj.theses : []);
          state.compactPlan = planObj;
          state.compactData = {
            ...d,
            headline: d.headline || d.summaryHeadline || planObj.headline || '',
            modelLabel: d.modelLabel || planObj.modelLabel || d.modelUsed || planObj.modelUsed || planObj.engine || '',
            mediaItems: Array.isArray(d.mediaItems) ? d.mediaItems : (Array.isArray(planObj.mediaItems) ? planObj.mediaItems : []),
            theses,
            window: d.window || planObj.window || null,
          };
          state.compactModes = {};
          state.compactEditedTitles = {};
          state.compactEditedDetails = {};
          state.compactDeletedIds = [];
          state.compactCustomNotes = [];
          for (const th of theses) {
            state.compactModes[th.id] = th.recommendedMode || 'brief';
          }
          for (const mi of (state.compactData.mediaItems || [])) {
            if (mi?.id) state.compactModes[mi.id] = mi.recommendedMode || 'brief';
          }
          state.compactStats = d.stats || null;
          state.compactCompiled = String(d.compiled || d.compactPrompt || '');
          state.compactHandoff = String(d.handoffMarkdown || '');
          state.compactRelay = String(d.mcpRelayPrompt || '');
          // Always ensure compiled stats, compactPrompt, handoffMarkdown, and mcpRelayPrompt are freshly populated
          if (!state.compactStats || !state.compactCompiled || !state.compactRelay) {
            await recompileCompact();
          }
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
        state.compactData = { ok: false, error: String(err?.message || err) };
      } finally {
        state.compactLoading = false;
        render();
      }
    }

    function openCompactView() {
      const ov = state.overview || {};
      const hasAi = Boolean(ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off'));
      state.view = 'compact';
      state.langMenuOpen = false;
      render();
      if (hasAi && !state.compactData && !state.compactLoading) {
        void runCompactAnalyze();
      }
    }

    function srcBadgeText(ns) {
      if (ns === 'agy') return 'AGY';
      if (ns === 'codex') return 'Codex';
      if (ns === 'claude') return 'Claude';
      if (ns === 'manual') return t('badgeCustom');
      return '';
    }

    /* ========================================================================
     * 1-in-1 AntiGravity Features Topbar: [🔍] [📝 9] [▓▓▓ 84%] i [EN|RU ▾]
     * ======================================================================== */
    function renderStickyTopbar() {
      const ov = state.overview || {};
      const ch = state.chronicle || {};
      const cfgCh = ov.config?.chronicle || {};
      const provMode = String(cfgCh.provider || ov.provider?.mode || 'off');
      const recEnabled = cfgCh.recordEnabled !== false;
      const injMode = String(cfgCh.injectMode || 'on_demand');

      const counts = ch.counts || {};
      const focusCount = Number(counts.plane1 || 0);
      const activePk = String(ch.activeProjectKey || ch.filterProjectKey || state.projectKey || 'global-unassigned');
      const isProjectless = Boolean(ch.memoryPolicy?.isProjectless || activePk === 'global-unassigned');
      const projLabel = isProjectless
        ? t('standaloneChat')
        : String(ch.filterProjectLabel || ch.activeProjectLabel || ov.activeSession?.projectLabel || activePk);
      const hostTag = srcBadgeText(state.hostSource || ov.hostSource || ov.activeSession?.source || '');

      const chrModeCls = (provMode === 'off' || !recEnabled)
        ? ' mode-pause'
        : (injMode === 'on_demand' ? ' mode-rec' : '');

      // Live Context Window % capsule (exact AGY Features style!)
      const ctx = ov.contextUsage || { available: true, percent: 0, tokensUsed: 0, contextLimit: 200000 };
      const ctxPct = Math.max(0, Math.min(99, Number(ctx.percent || 0)));
      const ctxLvlCls = ctxPct >= 82 ? ' lvl-crit' : (ctxPct >= 65 ? ' lvl-warn' : '');
      const ctxFillW = ctxPct > 0 ? Math.max(8, ctxPct) : 6;
      const ctxTip = t('ctxTooltip', {
        pct: ctxPct,
        used: fmtCompactCount(ctx.tokensUsed || 0),
        lim: fmtCompactCount(ctx.contextLimit || 200000),
      });

      const upd = ov.updateState || {};
      const hasUpd = Boolean(upd.updateAvailable);

      const ctxChip = el('button', {
        type: 'button',
        class: 'cm-ctx-chip' + (isProjectless ? ' is-isolated' : ''),
        title: ov.activeSession?.title ? `${t('boundChat')}: ${ov.activeSession.title}` : projLabel,
        onclick: () => {
          state.view = 'chronicle';
          state.chrDrawer = state.chrDrawer === 'assign' ? '' : 'assign';
          render();
        },
      },
        isProjectless ? null : svgIcon('folder'),
        el('span', { text: projLabel }),
        hostTag ? el('span', { class: 'cm-host-badge', text: hostTag }) : null,
      );

      // Optional compact display-mode toggle (PiP / Fullscreen) only when host advertises it
      const dmState = typeof adapter.getDisplayModeState === 'function' ? adapter.getDisplayModeState() : null;
      const canPip = Boolean(dmState && Array.isArray(dmState.available) && dmState.available.includes('pip'));
      const canFs = Boolean(dmState && Array.isArray(dmState.available) && dmState.available.includes('fullscreen'));
      const targetDm = dmState?.current && dmState.current !== 'inline'
        ? 'inline'
        : (canPip ? 'pip' : (canFs ? 'fullscreen' : ''));
      const dmBtn = targetDm
        ? el('button', {
            type: 'button',
            class: 'cm-agy-circle-btn',
            'data-action': 'display-mode',
            'aria-label': targetDm === 'inline' ? t('modeInline') : (targetDm === 'pip' ? t('modePip') : t('modeFullscreen')),
            title: targetDm === 'inline' ? t('modeInline') : (targetDm === 'pip' ? t('modePip') : t('modeFullscreen')),
            onclick: async () => { await adapter.requestDisplayMode(targetDm); render(); },
          }, svgIcon(targetDm === 'pip' ? 'pip' : 'expand'))
        : null;

      // Exact 1-in-1 AntiGravity Language Switcher: [ EN | RU ▾ ] + floating 12-lang popover
      const secObj = UI_LANGS.find((l) => l.code === state.secondaryLang) || UI_LANGS[1] || { code: 'ru', short: 'RU' };
      const langDropdown = state.langMenuOpen
        ? el('div', { class: 'cm-lang-dropdown', role: 'menu', 'aria-label': t('langMenuTitle') },
            ...UI_LANGS.map((l) => el('button', {
              type: 'button',
              role: 'menuitemradio',
              'aria-checked': String(l.code === state.lang),
              'data-lang-opt': l.code,
              class: 'cm-lang-opt' + (l.code === state.lang ? ' active' : ''),
              onclick: (e) => { e.stopPropagation(); setLang(l.code); },
            },
              el('span', { class: 'cm-row' },
                el('span', { class: 'cm-lang-code-tag', text: l.short }),
                el('span', { text: l.native }),
              ),
              l.code === state.lang ? el('span', { text: '✓' }) : null,
            )),
          )
        : null;

      const langWrap = el('div', { class: 'cm-lang-wrap' },
        el('div', { class: 'cm-lang-switcher', role: 'group', 'aria-label': t('langMenuTitle') },
          el('button', {
            type: 'button',
            class: 'cm-lang-seg' + (state.lang === 'en' ? ' active' : ''),
            'data-lang-quick': 'en',
            text: 'EN',
            onclick: (e) => { e.stopPropagation(); setLang('en'); },
          }),
          el('button', {
            type: 'button',
            class: 'cm-lang-seg' + (state.lang !== 'en' ? ' active' : ''),
            'data-lang-quick': secObj.code,
            text: secObj.short,
            onclick: (e) => { e.stopPropagation(); setLang(secObj.code); },
          }),
          el('button', {
            type: 'button',
            class: 'cm-lang-caret',
            'data-action': 'lang-menu',
            'aria-expanded': String(state.langMenuOpen),
            'aria-label': t('langMenuTitle'),
            text: '▾',
            onclick: (e) => { e.stopPropagation(); state.langMenuOpen = !state.langMenuOpen; render(); },
          }),
        ),
        langDropdown,
      );

      const tb = el('div', {
        class: 'cm-topbar',
        role: 'toolbar',
        focusgroup: 'toolbar wrap',
        'aria-label': 'CrossMem toolbar',
      },
        el('div', { class: 'cm-tb-left' }, ctxChip),
        el('div', { class: 'cm-tb-agy-bar' },
          // 1) [ 🔍 ] Search
          el('button', {
            type: 'button',
            class: 'cm-agy-circle-btn',
            'data-nav': 'search',
            'aria-pressed': String(state.view === 'search'),
            'aria-label': t('navSearch'),
            title: t('navSearch'),
            onclick: () => { state.view = 'search'; state.langMenuOpen = false; render(); },
          }, svgIcon('search')),
          // 2) [ 📝 9 ] Project Memory
          el('button', {
            type: 'button',
            class: 'cm-agy-chr-btn' + chrModeCls + ((state.extractBusy || ov.chronicleBusy) ? ' rec-sync' : ''),
            'data-nav': 'chronicle',
            'aria-pressed': String(state.view === 'chronicle'),
            'aria-label': t('navMemory'),
            title: t('navMemory'),
            onclick: () => {
              state.view = 'chronicle';
              state.langMenuOpen = false;
              render();
              if (!state.chronicle) void loadChronicle();
            },
          },
            svgIcon('dossierPen'),
            el('span', { class: 'cm-chr-cnt', text: String(focusCount) }),
            el('span', { class: 'cm-chr-busy-spin', 'aria-hidden': 'true' }, svgIcon('hourglass')),
          ),
          // 3) [ ▓▓▓ 84% ] Context Window -> Smart Chat Compact
          el('button', {
            type: 'button',
            class: 'cm-ctx-mini-bar' + ctxLvlCls,
            'data-nav': 'compact',
            'aria-pressed': String(state.view === 'compact'),
            'aria-label': t('scHeaderTitle'),
            title: ctxTip,
            onclick: () => openCompactView(),
          },
            el('span', { class: 'cm-ctx-mini-track' },
              el('span', { class: 'cm-ctx-mini-fill', style: `width:${ctxFillW}%` }),
            ),
            el('span', { class: 'cm-ctx-mini-pct', text: `${ctxPct}%` }),
          ),
          // 4) [ 🎛 ] Settings Sliders Menu
          el('button', {
            type: 'button',
            class: 'cm-ver-btn' + (hasUpd ? ' has-update' : ''),
            'data-nav': 'settings',
            'aria-pressed': String(state.view === 'settings'),
            'aria-label': t('navSettings'),
            title: hasUpd ? t('updateAvail', { v: upd.latestVersion }) : `CrossMem v${ov.version || i18nBundle.version || '1.7.0'}`,
            onclick: () => {
              state.view = state.view === 'settings' ? 'chronicle' : 'settings';
              state.langMenuOpen = false;
              render();
            },
          },
            svgIcon('sliders2'),
            el('span', { class: 'cm-info-dot', 'aria-hidden': 'true' }),
          ),
          // 5) [ EN | RU ▾ ] Language Switcher
          langWrap,
          dmBtn,
        ),
      );

      return el('div', { class: 'cm-sticky-shell' }, tb);
    }

    function closeWhatsNew(markSeen = true) {
      state.showWhatsNew = false;
      if (markSeen) {
        void adapter.saveUiPrefs({ lastSeenWhatsNewVersion: i18nBundle.spotlightId || i18nBundle.version || '1.7.0' });
      }
      render();
    }

    function guideUrlForLang(langCode) {
      const repo = LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem';
      const map = {
        ru: 'README_RU.md',
        uk: 'README_UK.md',
        de: 'README_DE.md',
        es: 'README_ES.md',
        fr: 'README_FR.md',
        'pt-BR': 'README_PT_BR.md',
        tr: 'README_TR.md',
        'zh-CN': 'README_ZH_CN.md',
        'zh-TW': 'README_ZH_TW.md',
        ja: 'README_JA.md',
        ko: 'README_KO.md',
      };
      const file = map[langCode] || 'README.md';
      return `${repo}/blob/main/${file}`;
    }

    function getCurrentHostUninstallMeta() {
      const h = String(state.hostSource || state.overview?.hostSource || '').toLowerCase();
      if (h === 'codex') return { target: 'codex', label: 'Codex' };
      if (h === 'claude') return { target: 'claude', label: 'Claude' };
      if (h === 'opencode') return { target: 'opencode', label: 'OpenCode' };
      if (h === 'kiro') return { target: 'kiro', label: 'Kiro' };
      if (h === 'agy' || h === 'antigravity') return { target: 'antigravity', label: 'AntiGravity' };
      return null;
    }

    function getUninstallCommand(scope = state.uninstallScope) {
      const isWin = typeof navigator !== 'undefined' && /win/i.test(navigator.platform || navigator.userAgent || '');
      const base = isWin
        ? 'node "$env:USERPROFILE\\.crossmem\\app\\bin\\crossmem.js" uninstall'
        : 'node "$HOME/.crossmem/app/bin/crossmem.js" uninstall';
      const meta = getCurrentHostUninstallMeta();
      if (scope === 'ide' && meta) return `${base} --target ${meta.target}`;
      return `${base} --all`;
    }

    function renderTourModal() {
      if (!state.showTour) return null;
      const steps = [
        { icon: '🔍', title: t('tourS1Title'), desc: t('tourS1Desc') },
        { icon: '📝', title: t('tourS2Title'), desc: t('tourS2Desc') },
        { icon: '🔖', title: t('tourS3Title'), desc: t('tourS3Desc') },
        { icon: '⚡', title: t('tourS4Title'), desc: t('tourS4Desc') },
        { icon: '📊', title: t('tourS5Title'), desc: t('tourS5Desc') },
        { icon: '🎛', title: t('tourS6Title'), desc: t('tourS6Desc') },
      ];
      const idx = Math.max(0, Math.min(steps.length - 1, Number(state.tourStep || 0)));
      const cur = steps[idx];
      const isLast = idx >= steps.length - 1;
      return el('div', {
        class: 'cm-modal-backdrop',
        onclick: (e) => { if (e.target === e.currentTarget) { state.showTour = false; render(); } },
      },
        el('div', { class: 'cm-modal-card', 'data-panel': 'quick-tour', role: 'dialog', 'aria-modal': 'true' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-host-badge', text: t('tourStepOf', { cur: idx + 1, tot: steps.length }) }),
            el('button', {
              type: 'button', class: 'cm-close-x', text: '✕', 'aria-label': 'Close',
              onclick: () => { state.showTour = false; render(); },
            }),
          ),
          el('div', { class: 'cm-row', style: 'align-items:flex-start;gap:10px;margin:4px 0;' },
            el('span', { class: 'cm-tour-icon-badge', text: cur.icon }),
            el('div', { class: 'cm-grow', style: 'display:flex;flex-direction:column;gap:4px;' },
              el('strong', { style: 'font-size:13.5px;', text: cur.title }),
              el('div', { class: 'cm-muted', style: 'font-size:12px;line-height:1.48;', text: cur.desc }),
            ),
          ),
          el('div', { class: 'cm-tour-dots', role: 'tablist' },
            ...steps.map((_, i) => el('button', {
              type: 'button',
              class: 'cm-tour-dot' + (i === idx ? ' active' : ''),
              role: 'tab',
              'aria-selected': String(i === idx),
              'aria-label': `${i + 1}`,
              onclick: () => { state.tourStep = i; render(); },
            })),
          ),
          el('div', { class: 'cm-panel-head', style: 'margin-top:4px;' },
            el('button', {
              type: 'button', class: 'cm-btn sm',
              text: idx > 0 ? t('tourPrev') : t('cancel'),
              onclick: () => {
                if (idx > 0) { state.tourStep = idx - 1; render(); }
                else { state.showTour = false; render(); }
              },
            }),
            el('div', { class: 'cm-row' },
              isLast
                ? el('button', {
                    type: 'button', class: 'cm-btn sm',
                    text: `${t('guideBtn')} ↗`,
                    onclick: () => { state.showTour = false; render(); openExternal(guideUrlForLang(state.lang)); },
                  })
                : null,
              el('button', {
                type: 'button', class: 'cm-btn-solid-emerald sm',
                text: isLast ? t('tourDone') : t('tourNext'),
                onclick: () => {
                  if (isLast) { state.showTour = false; render(); }
                  else { state.tourStep = idx + 1; render(); }
                },
              }),
            ),
          ),
        ),
      );
    }

    function renderWhatsNewCard() {
      if (!state.showWhatsNew) return null;
      return el('div', {
        class: 'cm-modal-backdrop',
        onclick: (e) => { if (e.target === e.currentTarget) closeWhatsNew(true); },
      },
        el('div', { class: 'cm-modal-card', 'data-panel': 'whats-new', role: 'dialog', 'aria-modal': 'true' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-panel-title-wrap' },
              svgIcon('sparkle'),
              el('strong', { style: 'font-size:13.5px;', text: t('whatsNewTitle') }),
            ),
            el('button', { type: 'button', class: 'cm-icon-btn ghost', text: '✕', onclick: () => closeWhatsNew(true) }),
          ),
          el('div', { class: 'cm-muted', text: t('whatsNewSub') }),
          el('div', { class: 'cm-drawer-box' },
            el('strong', { style: 'font-size:11.8px;', text: t('wnDefaultTitle') }),
            el('div', { class: 'cm-muted', text: '✓ ' + t('wnDefaultOn') }),
            el('div', { class: 'cm-muted', text: '• ' + t('wnDefaultOff') }),
          ),
          el('ul', { class: 'cm-list' },
            el('li', { text: t('wnNew1') }),
            el('li', { text: t('wnNew2') }),
            el('li', { text: t('wnNew3') }),
            el('li', { text: t('wnNew4') }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn primary sm',
              onclick: () => { state.view = 'settings'; state.settingsTab = 'models'; closeWhatsNew(true); },
            }, el('span', { text: t('wnCtaSettings') })),
            el('button', { type: 'button', class: 'cm-btn sm', text: t('wnCtaGotIt'), onclick: () => closeWhatsNew(true) }),
          ),
        ),
      );
    }

    /* ========================================================================
     * 1-in-1 «Память проекта» (Chronicle View)
     * ======================================================================== */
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
        availableExternalSources: ['agy', 'codex', 'claude'].filter((x) => x !== (state.hostSource || 'agy')),
        externalSources: ['agy', 'codex', 'claude'].filter((x) => x !== (state.hostSource || 'agy')),
      };
      const isProjectless = Boolean(memPol.isProjectless || activePk === 'global-unassigned');
      const branchCardsCount = Number(ch.branchCardsCount || 0);
      const counts = ch.counts || { plane1: 0, plane2: 0, plane3: 0, archive: 0 };

      const statusBadgeLabel = provMode === 'off'
        ? t('modePause')
        : (!recEnabled ? t('modePause') : (injMode === 'on_demand' ? t('modeRecOnly') : t('modeAuto')));

      const panel = el('div', { class: 'cm-panel', 'data-view': 'chronicle' });

      // Header row (1-in-1 with AntiGravity Features popover header)
      const isChrLoading = Boolean(state.chronicleLoading || state.switchingChat || (!state.chronicle && state.busy));
      panel.append(
        el('div', { class: 'cm-panel-head' },
          el('div', { class: 'cm-panel-title-wrap' },
            svgIcon('dossierPen'),
            el('span', { class: 'cm-panel-title', text: t('scGoMemory').replace(/\s*→\s*$/, '') }),
            el('span', { class: 'cm-beta-pill', text: 'BETA' }),
            el('span', { class: 'cm-status-pill' + (provMode === 'off' || !recEnabled ? ' muted' : ''), text: statusBadgeLabel }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button',
              class: 'cm-icon-btn' + (isChrLoading ? ' is-loading' : ''),
              title: isChrLoading ? t('loading') : t('extractChat'),
              style: isChrLoading ? 'opacity:0.65;' : '',
              onclick: async () => {
                if (!state.sessionUid) { await loadChronicle(false); return; }
                const r = await adapter.extractChronicle({ projectKey: activePk, sessionUid: state.sessionUid, hostSource: memPol.hostSource });
                showToast(r?.ok ? `${t('saved')} (+${r.appliedCount || 0})` : (r?.error || 'Error'), !r?.ok);
                await loadChronicle(false);
              },
            }, svgIcon('refresh')),
            el('button', {
              type: 'button',
              class: 'cm-icon-btn' + (state.chrDrawer === 'settings' ? ' active' : ''),
              'data-action': 'chronicle-settings',
              title: t('modeSettings'),
              text: '⚙',
              onclick: () => { state.chrDrawer = state.chrDrawer === 'settings' ? '' : 'settings'; render(); },
            }),
          ),
        ),
      );

      // Never fabricate a fake 'Автономный чат · Без папки · 0' panel while Chronicle is still loading!
      if (!state.chronicle && isChrLoading) {
        panel.append(
          el('div', { class: 'cm-empty', 'data-chronicle-loading': '1', style: 'padding:22px 14px;display:flex;align-items:center;justify-content:center;gap:8px;' },
            el('span', { text: '⏳' }),
            el('span', { text: t('loading') || 'Loading…' }),
          ),
        );
        return panel;
      }

      // Drawer: Mode settings with rich ? toggletips
      if (state.chrDrawer === 'settings') {
        const saveChrMode = async (patch) => {
          const r = await adapter.saveConfig(patch);
          if (r?.ok) {
            showToast(t('saved'));
            await loadOverview(true);
            await loadChronicle(true);
          } else {
            showToast(t('errPrefix') + (r?.error || 'Failed'), true);
          }
        };

        const isInjectActive = recEnabled && injMode !== 'on_demand';
        const isRecOnlyActive = recEnabled && injMode === 'on_demand';

        const cardInject = el('div', {
          class: 'cm-mode-card' + (isInjectActive ? ' active' : ''),
          onclick: () => { if (!isInjectActive) void saveChrMode({ recordEnabled: true, injectMode: 'every_turn' }); },
        },
          el('div', { class: 'cm-mode-head' },
            el('span', { class: 'cm-mode-title' },
              el('span', { text: (isInjectActive ? '● ' : '○ ') + t('modeInjectTitle') }),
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
          (isInjectActive && (state.hostSource === 'codex' || state.overview?.hookStatus?.requiresTrustApproval))
            ? el('div', {
                class: 'cm-info-callout',
                style: 'margin-top:6px;font-size:11px;line-height:1.4;',
                'data-codex-hook-trust-tip': '1',
                onclick: (e) => e.stopPropagation(),
                text: `🔐 ${t('codexHooksTrustTip')}`,
              })
            : null,
        );

        const cardRecOnly = el('div', {
          class: 'cm-mode-card' + (isRecOnlyActive ? ' active' : ''),
          onclick: () => { if (!isRecOnlyActive) void saveChrMode({ recordEnabled: true, injectMode: 'on_demand' }); },
        },
          el('div', { class: 'cm-mode-head' },
            el('span', { class: 'cm-mode-title' },
              el('span', { text: (isRecOnlyActive ? '● ' : '○ ') + t('modeRecOnly') }),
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
      }

      // Status strip + Inspect Agent Context button
      panel.append(
        el('div', { class: 'cm-panel-head' },
          el('span', {
            class: 'cm-muted',
            text: `${t('agentSees')}: ${counts.plane1 || 0} ${t('p1').toLowerCase()} · ${counts.plane2 || 0} ${t('p2').toLowerCase()} · ${counts.plane3 || 0} ${t('p3').toLowerCase()}`,
          }),
          el('button', {
            type: 'button', class: 'cm-link-btn', text: '👁 ' + t('agentCtx'),
            onclick: () => void openContextPreview(),
          }),
        ),
      );

      if (state.chrDrawer === 'preview') {
        const pd = state.previewData;
        panel.append(
          el('div', { class: 'cm-drawer-box', 'data-panel': 'context-preview' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { text: '👁 ' + t('ctxTitle') }),
              el('button', { type: 'button', class: 'cm-icon-btn ghost', text: '✕', onclick: () => { state.chrDrawer = ''; render(); } }),
            ),
            !pd
              ? el('div', { class: 'cm-muted', text: t('loading') })
              : el('pre', { class: 'cm-pre', text: pd.currentRendered || pd.error || '(empty)' }),
          ),
        );
      }

      // Scope Toolbar (Stage 1 + Stage 2)
      const scopeBar = el('div', { class: 'cm-scope-bar', role: 'toolbar', 'aria-label': t('scopeProject') });
      if (isProjectless) {
        scopeBar.append(
          el('span', { class: 'cm-scope-btn is-chat static', text: t('standaloneChat') }),
          el('span', { class: 'cm-scope-hint', text: t('standaloneHint') }),
          el('button', {
            type: 'button', class: 'cm-scope-btn', 'data-action': 'assign-project', style: 'margin-left:auto;',
            text: t('linkToProject'),
            onclick: () => { state.chrDrawer = state.chrDrawer === 'assign' ? '' : 'assign'; render(); },
          }),
        );
      } else {
        const savePol = async (patch) => {
          const r = await adapter.savePolicy({
            projectKey: activePk,
            sessionUid: state.sessionUid || undefined,
            hostSource: memPol.hostSource || state.hostSource || 'agy',
            ...patch,
          });
          if (r?.ok) { showToast(t('saved')); await loadChronicle(true); }
          else showToast(t('errPrefix') + (r?.error || 'Failed'), true);
        };

        scopeBar.append(
          el('div', { class: 'cm-scope-group', role: 'group' },
            el('button', {
              type: 'button', class: 'cm-scope-btn', 'data-scope-mode': 'project',
              'aria-pressed': String(!memPol.isChatIsolated), text: t('scopeProject'),
              onclick: () => { if (memPol.isChatIsolated) void savePol({ scope: 'project' }); },
            }),
            makeHelpTip(t('scopeProject'), t('tipScopeProject')),
            el('button', {
              type: 'button', class: 'cm-scope-btn is-chat', 'data-scope-mode': 'chat',
              'aria-pressed': String(Boolean(memPol.isChatIsolated)), text: t('chatBranch'),
              onclick: () => { if (!memPol.isChatIsolated) void savePol({ scope: 'chat' }); },
            }),
            makeHelpTip(t('chatBranch'), t('tipScopeBranch')),
          ),
        );

        if (memPol.isChatIsolated) {
          scopeBar.append(el('span', { class: 'cm-scope-hint', text: t('branchHint') }));
        } else {
          const hostKey = String(memPol.hostSource || state.hostSource || 'agy').toLowerCase();
          const availExt = Array.isArray(memPol.availableExternalSources) && memPol.availableExternalSources.length
            ? memPol.availableExternalSources.filter((s) => s !== hostKey)
            : ['agy', 'codex', 'claude', 'opencode', 'kiro'].filter((s) => s !== hostKey);
          const activeExt = Array.isArray(memPol.externalSources) ? memPol.externalSources : [];
          const srcCounts = ch.sourceCounts || {};
          const extLbls = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude', opencode: 'OpenCode', kiro: 'Kiro' };
          const grpExt = el('div', { class: 'cm-scope-group', role: 'group' }, el('span', { class: 'cm-scope-hint', text: '+' }));
          for (const sk of availExt) {
            const isOn = Boolean(memPol.includeExternal && activeExt.includes(sk));
            const sCnt = Number(srcCounts?.[sk]?.sessions || 0);
            grpExt.append(
              el('button', {
                type: 'button', class: 'cm-scope-btn', 'data-ext-source': sk, 'aria-pressed': String(isOn),
                onclick: () => {
                  const base = memPol.includeExternal ? [...activeExt] : [];
                  const next = isOn ? base.filter((x) => x !== sk) : [...new Set([...base, sk])];
                  void savePol({ includeExternal: next.length > 0, externalSources: next });
                },
              },
                el('span', { text: extLbls[sk] || sk }),
                sCnt > 0 ? el('span', { class: 'cm-scope-badge', text: `·${sCnt}` }) : null,
              ),
            );
          }
          grpExt.append(makeHelpTip(t('extSources'), t('tipExtSources')));
          scopeBar.append(el('span', { class: 'cm-scope-sep', role: 'separator' }), grpExt);
        }

        if (branchCardsCount > 0) {
          scopeBar.append(
            el('button', {
              type: 'button', class: 'cm-scope-btn merge-cta', 'data-action': 'branch-merge',
              text: `${t('mergeBranch')} (${branchCardsCount})`,
              onclick: () => {
                if (state.chrDrawer === 'merge') { state.chrDrawer = ''; render(); }
                else void openMergeDrawer();
              },
            }),
          );
        }
      }
      panel.append(scopeBar);

      // Plane tabs + project selector chip
      const tabs = [
        ['plane1', `${t('p1')} (${counts.plane1 || 0})`],
        ['plane2', `${t('p2')} (${counts.plane2 || 0})`],
        ['plane3', `${t('p3')} (${counts.plane3 || 0})`],
        ['archive', `${t('arch')} (${counts.archive || 0})`],
      ];
      const projChipText = isProjectless ? t('noWs') : String(ch.filterProjectLabel || ch.activeProjectLabel || activePk);
      panel.append(
        el('div', { class: 'cm-nav-row' },
          el('div', { class: 'cm-pills' }, ...tabs.map(([pk, lbl]) => el('button', {
            type: 'button', class: 'cm-pill' + (state.plane === pk ? ' on' : ''), text: lbl,
            onclick: () => { state.plane = pk; render(); },
          }))),
          el('button', {
            type: 'button', class: 'cm-proj-chip', 'data-action': 'project-chip',
            onclick: () => { state.chrDrawer = state.chrDrawer === 'assign' ? '' : 'assign'; render(); },
          }, svgIcon('folder'), el('span', { text: `${projChipText} ▾` })),
        ),
      );

      // Drawer: Branch Merge & Conflict Resolution
      if (state.chrDrawer === 'merge') {
        const mb = el('div', { class: 'cm-drawer-box', 'data-panel': 'branch-merge' });
        mb.append(el('strong', { text: t('mergePanelTitle') }));
        if (state.mergeBusy) {
          mb.append(el('div', { class: 'cm-muted', text: t('mergeScanning') }));
        } else if (!state.mergePreview || !state.mergePreview.ok) {
          mb.append(el('div', { class: 'cm-muted', text: state.mergePreview?.error || t('mergeEmpty') }));
        } else if (!state.mergePreview.totalCount) {
          mb.append(el('div', { class: 'cm-muted', text: t('mergeEmpty') }));
        } else {
          const p = state.mergePreview;
          mb.append(el('div', { class: 'cm-muted', text: t('mergeSummary', { total: p.totalCount, clean: p.cleanCount, conflicts: p.conflictCount }) }));
          const confMap = new Map((p.conflicts || []).map((c) => [c.branchTopicId, c]));
          for (const bc of (p.branchCards || []).slice(0, 14)) {
            const cf = confMap.get(bc.topicId);
            const row = el('div', { class: 'cm-card' }, el('strong', { text: (cf ? '⚠ ' : '✓ ') + bc.title }));
            if (cf) {
              row.append(el('div', { class: 'cm-muted', text: t('mergeConflictWith', { title: cf.projectTitle, reason: cf.reason }) }));
              const curAct = state.mergeResolutions[bc.topicId]?.action || 'replace_project';
              row.append(el('select', {
                class: 'cm-select',
                onchange: (e) => { state.mergeResolutions[bc.topicId] = { action: e.target.value, projectTopicId: cf.projectTopicId }; },
              },
                el('option', { value: 'replace_project', selected: curAct === 'replace_project', text: t('mergeActReplace') }),
                el('option', { value: 'promote', selected: curAct === 'promote', text: t('mergeActBoth') }),
                el('option', { value: 'keep_project', selected: curAct === 'keep_project', text: t('mergeActKeep') }),
                el('option', { value: 'skip', selected: curAct === 'skip', text: t('mergeActSkip') }),
              ));
            }
            mb.append(row);
          }
          mb.append(
            el('div', { class: 'cm-row' },
              el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.chrDrawer = ''; render(); } }),
              el('button', {
                type: 'button', class: 'cm-btn sm primary', text: t('mergeApply'),
                onclick: async () => {
                  const r = await adapter.mergeBranch({
                    projectKey: activePk, sessionUid: state.sessionUid,
                    resolutions: state.mergeResolutions, switchToProjectScope: true,
                  });
                  if (r?.ok) {
                    state.chrDrawer = '';
                    showToast(t('mergeDone', { promoted: r.promoted || 0, replaced: r.replaced || 0, kept: r.keptProject || 0 }));
                    await loadChronicle(false);
                  } else {
                    showToast(t('errPrefix') + (r?.error || 'Merge failed'), true);
                  }
                },
              }),
            ),
          );
        }
        panel.append(mb);
      }

      // Drawer: Assign Project & Cross-IDE Links
      if (state.chrDrawer === 'assign') {
        const ab = el('div', { class: 'cm-drawer-box', 'data-panel': 'assign-project' });
        ab.append(el('strong', { text: isProjectless ? t('assignTitleStandalone') : t('assignTitleProject') }));
        const projects = Array.isArray(ch.projects) && ch.projects.length ? ch.projects : (ov.projects || []);
        const prSel = el('select', { class: 'cm-select' },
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
        const newInp = el('input', { type: 'text', class: 'cm-input', placeholder: t('assignNewPh') });
        const mvChk = el('input', { type: 'checkbox', checked: true });
        ab.append(prSel, newInp, el('label', { class: 'cm-chk' }, mvChk, el('span', { text: t('assignMoveChk') })));

        const foot = el('div', { class: 'cm-row' },
          el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.chrDrawer = ''; render(); } }),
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
            const lSel = el('select', { class: 'cm-select cm-grow' },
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
      }

      // Plane description hint
      const hints = { plane1: t('p1Hint'), plane2: t('p2Hint'), plane3: t('p3Hint'), archive: t('archHint') };
      panel.append(el('div', { class: 'cm-plane-hint', text: hints[state.plane] || '' }));

      // Add topic drawer
      if (state.chrDrawer === 'add') {
        const ti = el('input', { type: 'text', class: 'cm-input', placeholder: t('addTitlePh') });
        const su = el('textarea', { class: 'cm-textarea', rows: '3', placeholder: t('addSumPh') });
        panel.append(
          el('div', { class: 'cm-drawer-box' },
            el('strong', { text: t('addTitle') }),
            ti, su,
            el('div', { class: 'cm-row' },
              el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.chrDrawer = ''; render(); } }),
              el('button', {
                type: 'button', class: 'cm-btn sm primary', text: t('addSave'),
                onclick: async () => {
                  if (!ti.value.trim()) return;
                  const r = await adapter.saveCard({
                    projectKey: activePk, title: ti.value.trim(), layer2Summary: su.value.trim(),
                    kind: 'decision', state: 'foreground_active',
                    scopeSessionUid: memPol.isChatIsolated ? state.sessionUid : '',
                  });
                  if (r?.ok) { state.chrDrawer = ''; showToast(t('saved')); await loadChronicle(false); }
                },
              }),
            ),
          ),
        );
      }

      // Cards list
      let list = Array.isArray(ch[state.plane]) ? ch[state.plane] : [];
      if (state.plane === 'archive' && list.length > 6) {
        panel.append(el('input', {
          type: 'text', class: 'cm-input', placeholder: t('filterArch'), value: state.archiveQuery,
          oninput: (e) => { state.archiveQuery = e.target.value; render(); },
        }));
        if (state.archiveQuery.trim()) {
          const q = state.archiveQuery.trim().toLowerCase();
          list = list.filter((c) => `${c.title || ''} ${c.layer2Summary || ''}`.toLowerCase().includes(q));
        }
      }

      if (!state.sessionUid && !list.length && (state.hostSource === 'codex' || state.hostSource === 'claude')) {
        panel.append(el('div', { class: 'cm-empty' }, el('strong', { text: t('noActiveChatTitle') }), el('div', { style: 'margin-top:4px;', text: t('noActiveChatDesc') })));
      } else if (!list.length) {
        panel.append(el('div', { class: 'cm-empty', text: t('noCards') }));
      } else {
        const cardsBox = el('div', { class: 'cm-list-cards' });
        const shown = (state.plane === 'archive' && !state.archiveShowAll && !state.archiveQuery) ? list.slice(0, 12) : list;
        for (const c of shown) {
          const isOpen = state.openCardId === c.topicId;
          const l3 = c.layer3 || {};
          const fCnt = Array.isArray(l3.canonFacts) ? l3.canonFacts.length : 0;
          const lCnt = Array.isArray(c.links) ? c.links.length : 0;
          const confCnt = Number(c.conflictCount || 0);
          const metaStr = `${confCnt > 0 ? `!${confCnt} · ` : ''}${fCnt} ${t('factsShort')} · ${lCnt} ${t('linksShort')}`;
          const wrap = el('div', { class: 'cm-pm-wrap' + (c.pinned ? ' is-pinned' : '') + (isOpen ? ' open' : '') },
            el('button', {
              type: 'button', class: 'cm-pm-row',
              onclick: () => { state.openCardId = isOpen ? '' : c.topicId; render(); },
            },
              el('span', { class: 'cm-pm-dot ' + dotClassFor(c) }),
              el('div', { class: 'cm-pm-body' },
                el('div', { class: 'cm-pm-top' },
                  el('span', { class: 'cm-pm-title', text: (c.pinned ? '📌 ' : '') + (c.title || c.topicId) }),
                ),
                c.layer2Summary ? el('div', { class: 'cm-pm-sub', text: c.layer2Summary }) : null,
              ),
              el('span', { class: 'cm-pm-meta' + (confCnt > 0 ? ' has-warn' : ''), text: metaStr }),
              el('span', { class: 'cm-pm-chev', text: isOpen ? '⌄' : '›' }),
            ),
          );
          if (isOpen) {
            const det = el('div', { class: 'cm-detail' });
            if (l3.goal) det.append(el('div', {}, el('strong', { text: `${t('goal')}: ` }), l3.goal));
            if (c.layer2Summary) det.append(el('div', {}, el('strong', { text: `${t('summary')}: ` }), c.layer2Summary));
            if (Array.isArray(l3.canonFacts) && l3.canonFacts.length) {
              det.append(el('strong', { text: `${t('facts')} (${l3.canonFacts.length})` }));
              det.append(el('ul', { class: 'cm-list' }, ...l3.canonFacts.map((f) => el('li', { text: `[${f.id || 'F'}] ${f.text || ''}` }))));
            }
            if (Array.isArray(c.linkedFiles) && c.linkedFiles.length) {
              det.append(el('div', { class: 'cm-muted', text: `${t('files')}: ${c.linkedFiles.join(', ')}` }));
            }
            det.append(
              el('div', { class: 'cm-row' },
                el('button', {
                  type: 'button', class: 'cm-btn sm', text: c.pinned ? t('unpin') : t('pin'),
                  onclick: async () => { await adapter.saveCard({ topicId: c.topicId, projectKey: c.projectKey, pinned: !c.pinned }); await loadChronicle(true); },
                }),
                el('button', {
                  type: 'button', class: 'cm-btn sm', text: state.plane === 'archive' ? t('restore') : t('toArchive'),
                  onclick: async () => {
                    await adapter.saveCard({ topicId: c.topicId, projectKey: c.projectKey, state: state.plane === 'archive' ? 'foreground_active' : 'completed_archived' });
                    await loadChronicle(true);
                  },
                }),
              ),
            );
            wrap.append(det);
          }
          cardsBox.append(wrap);
        }
        panel.append(cardsBox);
      }

      // Exact AGY Features Footer: full-width [+ Добавить тему] + [↻ Вся история]
      panel.append(
        el('div', { class: 'cm-row nowrap' },
          el('button', {
            type: 'button', class: 'cm-btn cm-grow', text: t('addTopic'),
            onclick: () => { state.chrDrawer = state.chrDrawer === 'add' ? '' : 'add'; render(); },
          }),
          el('button', {
            type: 'button', class: 'cm-btn',
            title: t('extractChat'),
            onclick: async () => {
              if (!state.sessionUid) { await loadChronicle(false); return; }
              state.extractBusy = true;
              render();
              try {
                const r = await adapter.extractChronicle({ projectKey: activePk, sessionUid: state.sessionUid, hostSource: memPol.hostSource });
                showToast(r?.ok ? `${t('saved')} (+${r.appliedCount || 0})` : (r?.error || 'Error'), !r?.ok);
                await loadChronicle(false);
              } finally {
                state.extractBusy = false;
                render();
              }
            },
          }, svgIcon('refresh'), el('span', { text: t('refresh') })),
        ),
      );

      // WebUI-only optional session switcher (never shown inside Codex / AGY bound panes)
      if (ov.recentSessions && ov.recentSessions.length > 1 && opts.allowSessionPicker !== false) {
        panel.append(
          el('select', {
            class: 'cm-select', 'aria-label': t('boundChat'),
            onchange: (e) => {
              const chosen = (ov.recentSessions || []).find((s) => s.session_uid === e.target.value);
              state.sessionUid = e.target.value;
              state.compactSessionUid = e.target.value;
              state.compactData = null;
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

    /* ========================================================================
     * 1-in-1 Unified Search View (All | Chats | Memory | Media)
     * ======================================================================== */
    function renderSearchView() {
      const panel = el('div', { class: 'cm-panel', 'data-view': 'search' });
      const inp = el('input', {
        type: 'text', class: 'cm-input cm-grow',
        placeholder: state.searchScope === 'media' ? t('mediaPh') : t('searchPh'),
        value: state.searchQuery,
        oninput: (e) => { state.searchQuery = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') void runSearch(); },
      });

      const hasActiveChat = Boolean(state.sessionUid && !state.liveIsNewEmptyChat);
      const hasActiveProj = Boolean(state.projectKey && state.projectKey !== 'global-unassigned');
      if (state.searchArea === 'chat' && !hasActiveChat) state.searchArea = 'all';
      if (state.searchArea === 'project' && !hasActiveProj) state.searchArea = 'all';
      const selectedSrcs = new Set(Array.isArray(state.searchSources) && state.searchSources.length ? state.searchSources : ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge']);

      const areaTabs = [
        ['all', t('searchAreaAll'), false],
        ['project', t('searchAreaProject'), !hasActiveProj],
        ['chat', t('searchAreaChat'), !hasActiveChat],
      ];
      const roleTabs = [
        ['all', t('searchRoleAll')],
        ['user', t('searchRoleUser')],
        ['assistant', t('searchRoleAi')],
      ];
      const scopeTabs = [
        ['all', t('searchTabAll')],
        ['chats', t('searchTabChats')],
        ['memory', t('searchTabMemory')],
        ['media', t('searchTabMedia')],
      ];

      panel.append(
        el('div', { class: 'cm-row nowrap' },
          inp,
          el('button', { type: 'button', class: 'cm-btn primary', text: t('find'), onclick: () => void runSearch() }),
        ),
      );
      if (state.searchScope !== 'media') {
        // Row 1: Narrow-First scope (All | Project | Current chat) + Role (All | You | AI) + Subagents
        panel.append(
          el('div', { class: 'cm-nav-row', 'data-search-filters': 'scope' },
            el('div', { class: 'cm-pills' }, ...areaTabs.map(([ar, lbl, dis]) => el('button', {
              type: 'button',
              class: 'cm-pill' + (state.searchArea === ar ? ' on' : ''),
              'data-search-area': ar,
              disabled: dis ? 'disabled' : null,
              text: lbl,
              onclick: () => {
                if (dis) return;
                state.searchArea = ar;
                if (state.searchQuery.trim()) void runSearch();
                else render();
              },
            }))),
            el('div', { class: 'cm-row', style: 'gap:6px;' },
              el('div', { class: 'cm-pills' }, ...roleTabs.map(([rk, lbl]) => el('button', {
                type: 'button',
                class: 'cm-pill' + (state.searchRole === rk ? ' on' : ''),
                'data-search-role': rk,
                text: lbl,
                onclick: () => {
                  state.searchRole = rk;
                  if (state.searchQuery.trim()) void runSearch();
                  else render();
                },
              }))),
              state.searchArea !== 'chat'
                ? el('label', { class: 'cm-chk', style: 'font-size:11px;' },
                    el('input', {
                      type: 'checkbox',
                      checked: Boolean(state.searchSubagents),
                      onchange: (e) => {
                        state.searchSubagents = Boolean(e.target.checked);
                        if (state.searchQuery.trim()) void runSearch();
                        else render();
                      },
                    }),
                    el('span', { text: t('searchSubagents') }),
                  )
                : null,
            ),
          ),
        );
      }
      panel.append(
        // Row 2: Content type (All | Chats | Memory | Media) + Multi-select IDE combination (AGY + Codex + Claude)
        el('div', { class: 'cm-nav-row' },
          el('div', { class: 'cm-pills' }, ...scopeTabs.map(([sc, lbl]) => el('button', {
            type: 'button',
            class: 'cm-pill' + (state.searchScope === sc ? ' on' : ''),
            'data-search-scope': sc,
            text: lbl,
            onclick: () => {
              state.searchScope = sc;
              if (sc === 'media') void loadMedia();
              else render();
            },
          }))),
          state.searchScope !== 'media'
            ? (state.searchArea === 'chat'
                ? el('span', { class: 'cm-kbd-pill', text: String(state.hostSource || 'codex').toUpperCase() })
                : el('div', { class: 'cm-pills', 'data-search-ide-multi': '1' }, ...[['agy', 'AGY'], ['codex', 'Codex'], ['claude', 'Claude'], ['opencode', 'OpenCode'], ['kiro', 'Kiro'], ['knowledge', '.md']].map(([s, lbl]) => {
                    const isOn = selectedSrcs.has(s);
                    return el('button', {
                      type: 'button',
                      class: 'cm-pill' + (isOn ? ' on' : ''),
                      'data-search-ide': s,
                      'aria-pressed': String(isOn),
                      text: lbl,
                      onclick: () => {
                        const next = new Set(selectedSrcs);
                        if (next.has(s)) {
                          if (next.size > 1) next.delete(s);
                        } else {
                          next.add(s);
                        }
                        state.searchSources = [...next];
                        if (state.searchQuery.trim()) void runSearch();
                        else render();
                      },
                    });
                  })))
            : el('div', { class: 'cm-pills' }, ...[
                ['all', t('mediaAll')],
                ['image', t('mediaImages')],
                ['pdf', t('mediaPdf')],
                ['doc', t('mediaDocs')],
              ].map(([k, lbl]) => el('button', {
                type: 'button', class: 'cm-pill' + (state.mediaKind === k ? ' on' : ''), text: lbl,
                onclick: () => { state.mediaKind = k; void loadMedia(); },
              }))),
        ),
      );

      if (state.searchScope === 'media') {
        const items = state.mediaItems || [];
        if (state.mediaItems === null) {
          panel.append(el('div', { class: 'cm-empty', text: t('loading') }));
        } else if (!items.length) {
          panel.append(el('div', { class: 'cm-empty', text: t('noMedia') }));
        } else {
          for (const it of items) {
            const sha = it.sha256 || '';
            const kind = String(it.kind || 'file');
            const fname = it.file_name || it.fileName || '';
            const fpath = it.file_path || it.filePath || '';
            const summary = it.l0_summary || it.l0Summary || fpath;
            const thumbSrc = (kind === 'image' && sha && typeof adapter.mediaThumbUrl === 'function')
              ? adapter.mediaThumbUrl(sha)
              : '';
            panel.append(
              el('div', { class: 'cm-media-card' },
                thumbSrc ? el('img', { class: 'cm-media-thumb', src: thumbSrc, alt: fname, loading: 'lazy' }) : null,
                el('div', { class: 'cm-grow', style: 'display:flex;flex-direction:column;gap:4px;min-width:0;' },
                  el('div', { class: 'cm-panel-head' },
                    el('div', { class: 'cm-row', style: 'min-width:0;flex:1;' },
                      el('span', { class: 'cm-kind-badge', text: kind }),
                      el('strong', { style: 'font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', text: fname }),
                    ),
                    fpath ? el('button', { type: 'button', class: 'cm-btn sm', text: t('copyPath'), onclick: () => copyText(fpath, t('pathCopied')) }) : null,
                  ),
                  el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: summary }),
                ),
              ),
            );
          }
        }
        return panel;
      }

      if (!state.searchRes) {
        panel.append(el('div', { class: 'cm-empty', text: t('fallbackHint') }));
      } else {
        const sr = state.searchRes;
        const hits = (state.searchScope === 'all' || state.searchScope === 'chats') ? (sr.hits || []) : [];
        const cHits = (state.searchScope === 'all' || state.searchScope === 'memory') ? (sr.chronicleHits || []) : [];
        if (!hits.length && !cHits.length) {
          panel.append(el('div', { class: 'cm-empty', text: t('noHits') }));
        } else {
          if (cHits.length) {
            panel.append(el('div', { class: 'cm-subhdr', text: `${t('chronicleHits')} (${cHits.length})` }));
            for (const c of cHits) {
              panel.append(el('div', { class: 'cm-card' },
                el('strong', { text: c.title || c.topicId }),
                el('div', { class: 'cm-muted', text: c.summary || '' }),
              ));
            }
          }
          if (hits.length) {
            panel.append(el('div', { class: 'cm-subhdr', text: `${t('turnHits')} (${hits.length} · ${sr.elapsedMs || 0} ms)` }));
            for (const h of hits) {
              panel.append(el('div', { class: 'cm-card' },
                el('div', { class: 'cm-panel-head' },
                  el('strong', { text: `[${String(h.source || '').toUpperCase()}] ${h.title || h.sessionUid}` }),
                  el('span', { class: 'cm-muted', text: `#${h.turnIndex} · ${h.projectLabel || ''}` }),
                ),
                el('div', { class: 'cm-muted', text: h.snippet || '' }),
              ));
            }
          }
        }
      }
      return panel;
    }

    /* ========================================================================
     * 1-in-1 AntiGravity Features «Умное сжатие чата» (frame_08_38s.jpg)
     * ======================================================================== */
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
                onclick: () => { state.view = 'chronicle'; render(); },
              }),
              el('span', { class: 'cm-panel-title', text: t('scHeaderTitle') }),
              el('span', { class: 'cm-beta-pill', text: 'BETA' }),
            ),
            el('div', { class: 'cm-row' },
              (cd?.ok && beforeTok > 0)
                ? el('div', { class: 'cm-sc-delta' },
                    el('span', { text: fmtCompactCount(beforeTok) }),
                    el('span', { text: '→' }),
                    el('strong', { text: fmtCompactCount(afterTok) }),
                    el('span', { class: 'cm-sc-saved-pill', text: `−${savedPct}%` }),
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

      if (!hasAi) {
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

      // 2) Subtitle / headline
      panel.append(el('div', { class: 'cm-muted', text: (cd?.ok && cd.headline) ? cd.headline : t('compactHint') }));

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
          const cliNames = { agy: 'AntiGravity CLI', codex: 'Codex CLI', gemini: 'Gemini CLI', claude: 'Claude CLI' };
          const cliModel = String(rt0.cliModels?.[cid] || cliTools0?.[cid]?.defaultModel || '').trim();
          const name = cliNames[cid] || `${cid.toUpperCase()} CLI`;
          return cliModel ? `${cliModel} · ${name}` : name;
        }
        if (primary === 'byok-gemini') {
          return String(cfgCh0.liveModel || cfgCh0.model || ovObj?.provider?.model || 'gemini-3.5-flash-lite');
        }
        if (primary === 'openai-compat' || primary === 'anthropic') {
          const conns = Array.isArray(cp0.connections) ? cp0.connections : [];
          const hit = conns.find((c) => c.protocol === primary && String(c.id || '') === String(cp0.activeConnectionId || ''))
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
              type: 'button', class: 'cm-icon-btn', disabled: state.compactLoading, title: t('analyze'),
              onclick: () => void runCompactAnalyze('', true),
            }, svgIcon('refresh')),
          ),
        ),
      );

      if (state.compactLoading) {
        panel.append(el('div', { class: 'cm-empty', text: t('scAnalyzing') }));
        return panel;
      }

      if (cd && !cd.ok) {
        panel.append(
          el('div', { class: 'cm-card' },
            el('div', { style: 'color:var(--cm-danger);', text: cd.error || t('scNoTurns') }),
            el('button', { type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;', text: t('analyze'), onclick: () => void runCompactAnalyze() }),
          ),
        );
        return panel;
      }

      if (!cd?.ok) {
        panel.append(
          el('div', { class: 'cm-empty' },
            el('button', { type: 'button', class: 'cm-btn primary', text: t('analyze'), onclick: () => void runCompactAnalyze() }),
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
      const cardsWrap = el('div', { class: 'cm-list-cards' });
      for (const th of theses) {
        if (deletedSet.has(th.id)) continue;
        const mode = state.compactModes[th.id] || th.recommendedMode || 'brief';
        const curTitle = state.compactEditedTitles[th.id] ?? th.title ?? th.id;
        const curDetail = state.compactEditedDetails[th.id] ?? th.detail ?? th.text ?? '';
        const [tagTxt, tagCls] = tagLabelAndClass(th.tag, state.lang);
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
              el('div', { class: 'cm-sc-seg-group' },
                ...[['keep', t('scKeepCnt')], ['brief', t('scBriefCnt')], ['drop', t('scDropCnt')]].map(([mv, lbl]) => el('button', {
                  type: 'button',
                  class: 'cm-sc-seg-btn' + (mode === mv ? ` on-${mv}` : ''),
                  'data-thesis-mode': mv,
                  text: lbl,
                  onclick: () => { state.compactModes[th.id] = mv; render(); void recompileCompact(); },
                })),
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
      panel.append(cardsWrap);

      // 6) Add custom note + Media count pill row
      panel.append(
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
        panel.append(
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
              el('div', { class: 'cm-sc-seg-group' },
                ...[['keep', t('scKeepCnt')], ['brief', t('scBriefCnt')], ['drop', t('scDropCnt')]].map(([mv, lbl]) => el('button', {
                  type: 'button', class: 'cm-sc-seg-btn' + (mMode === mv ? ` on-${mv}` : ''), text: lbl,
                  onclick: () => { state.compactModes[m.id] = mv; render(); void recompileCompact(); },
                })),
              ),
            ),
          );
        }
        panel.append(mb);
      }

      // 7) Optional raw compiled preview (when "Показать текст" clicked)
      if (state.compactShowRaw) {
        panel.append(
          el('textarea', {
            class: 'cm-textarea', rows: '6', value: state.compactCompiled,
            oninput: (e) => { state.compactCompiled = e.target.value; },
          }),
        );
      }

      // 8) Footer Actions (exact match to frame_08_38s.jpg!)
      panel.append(
        el('div', { class: 'cm-sc-footer' },
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-link-btn muted', text: t('scReset'),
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
              type: 'button', class: 'cm-link-btn muted',
              text: state.compactShowRaw ? t('scHideText') : t('scShowText'),
              onclick: () => { state.compactShowRaw = !state.compactShowRaw; render(); },
            }),
          ),
          state.hostSource === 'codex'
            ? el('div', {
                class: 'cm-muted',
                style: 'font-size:11.5px;line-height:1.4;padding:6px 9px;border-radius:8px;background:rgba(148,163,184,0.08);border:1px solid rgba(148,163,184,0.18);margin-bottom:6px;',
                text: t('scCodexNote'),
              })
            : null,
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn', 'data-action': 'move-new-chat',
              text: t('scMoveNewChat'),
              onclick: async () => {
                if (!state.compactHandoff && !state.compactCompiled) await recompileCompact();
                const payload = state.compactShortRelay
                  ? (state.compactRelay || state.compactHandoff || state.compactCompiled)
                  : (state.compactHandoff || state.compactCompiled);
                if (!payload) return;
                if (typeof adapter.moveToNewChat === 'function') {
                  try {
                    const r = await adapter.moveToNewChat(payload);
                    showToast(r?.message || t('copied'), r?.ok === false);
                    return;
                  } catch {}
                }
                copyText(payload, t('copied'));
              },
            }),
            el('button', {
              type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'compact-this-chat',
              text: t('scCompactChat'),
              onclick: async () => {
                if (!state.compactCompiled) await recompileCompact();
                const promptText = state.compactCompiled;
                if (!promptText) return;
                // Codex Desktop's native /compact (`thread/compact/start`) takes no text prompt:
                // persist the user's curated checkpoint into Project Memory BEFORE running native /compact!
                let checkpointSaved = false;
                if (state.hostSource === 'codex' && typeof adapter.saveCard === 'function') {
                  try {
                    const handoffMd = String(state.compactHandoff || promptText).trim();
                    const activePk = state.projectKey || state.overview?.projectKey || '';
                    const memPol = state.overview?.memoryPolicy || {};
                    const titleBase = String(state.compactData?.headline || 'Smart Compact checkpoint').trim().slice(0, 96);
                    if (activePk && handoffMd) {
                      const sr = await adapter.saveCard({
                        projectKey: activePk,
                        title: `Checkpoint: ${titleBase}`,
                        layer2Summary: handoffMd.slice(0, 3200),
                        kind: 'handoff',
                        state: 'foreground_active',
                        scopeSessionUid: memPol.isChatIsolated ? (state.compactSessionUid || state.sessionUid || '') : '',
                      });
                      checkpointSaved = Boolean(sr?.ok);
                    }
                  } catch {}
                }
                if (typeof adapter.sendToChat === 'function') {
                  try {
                    const r = await adapter.sendToChat(promptText, {
                      handoffMarkdown: state.compactHandoff || '',
                      checkpointSaved,
                      hostSource: state.hostSource || '',
                    });
                    showToast(r?.message || t('sent'), r?.ok === false);
                    return;
                  } catch {}
                }
                copyText(promptText, t('copied'));
              },
            }),
          ),
        ),
        // 9) 6-line short relay checkbox (exact match to frame_08_38s.jpg!)
        el('label', { class: 'cm-chk', style: 'align-items:flex-start;' },
          el('input', {
            type: 'checkbox', checked: state.compactShortRelay, style: 'margin-top:2px;',
            onchange: (e) => { state.compactShortRelay = Boolean(e.target.checked); render(); },
          }),
          el('span', { class: 'cm-muted', style: 'line-height:1.35;', text: t('scShortRelayTitle') + t('scShortRelaySub') }),
        ),
      );
      return panel;
    }

    /* ========================================================================
     * 1-in-1 AntiGravity Features Settings Menu `i` (Чат | Поиск | Модели | Модули | Инфо)
     * ======================================================================== */
    function renderSettingsView() {
      const ov = state.overview || {};
      const cfg = ov.config || {};
      const cfgCh = cfg.chronicle || {};
      const cfgSearch = cfg.search || ov.searchPrefs || {};
      const cfgMods = cfg.modules || ov.modules || {};
      const uiPrefs = ov.uiPrefs || cfg.ui || {};
      const upd = ov.updateState || {};
      const cp = ov.customProvider || {};
      const cliTools = ov.cliTools || {};
      const routing = cfgCh.routing || { enabled: false, cliEnabled: [], cliModels: {}, byTask: {}, keepWarm: true };
      const usage = ov.usage || {};
      const keys = ov.keys || [];
      const curProv = String(cfgCh.provider || ov.provider?.mode || 'off');
      const hasAi = Boolean(ov.hasAiProvider || (curProv && curProv !== 'off'));
      const hasGeminiKey = Boolean(keys.length > 0 || (Array.isArray(usage.keys) && usage.keys.length > 0));
      const verStr = 'v' + (ov.version || i18nBundle.version || '1.7.0');

      // Backwards compatibility if anything sets 'apps'
      if (state.settingsTab === 'apps') state.settingsTab = 'modules';

      const sTabs = [
        ['chat', 'sliders', t('setTabChat')],
        ['search', 'search', t('setTabSearch')],
        ['models', 'sparkle', t('setTabModels')],
        ['modules', 'layers', t('setTabModules')],
        ['info', 'refresh', t('setTabInfo')],
      ];
      const curTabLbl = (sTabs.find(([k]) => k === state.settingsTab) || sTabs[0])[2];
      const activeHostKey = String(ov.hostSource || state.hostSource || opts.hostSource || 'agy').toLowerCase();
      const activeIdeName = activeHostKey === 'codex' ? 'Codex' : (activeHostKey === 'claude' ? 'Claude' : 'AntiGravity');

      const renderProfileScopeBar = (sections) => el('div', { class: 'cm-profile-bar', 'data-profile-ide': activeHostKey },
        el('span', { class: 'cm-profile-bar-lbl' },
          el('span', { class: 'cm-profile-dot' }),
          el('span', { text: t('profileScopeBanner', { ide: activeIdeName }) }),
        ),
        typeof adapter.applyProfileToAll === 'function'
          ? el('button', {
              type: 'button',
              class: 'cm-btn sm',
              'data-action': 'apply-profile-all',
              text: t('applyAllIdesBtn'),
              onclick: async () => {
                const r = await adapter.applyProfileToAll({ sourceIde: activeHostKey, sections });
                showToast(r?.ok ? t('applyAllIdesDone', { ide: activeIdeName }) : (r?.error || 'Error'), !r?.ok);
                await loadOverview(true);
              },
            })
          : null,
      );

      const panel = el('div', { class: 'cm-panel', 'data-view': 'settings' });

      // Sticky Brand header + exact 5-tab bar matching AntiGravity Features 1-in-1!
      panel.append(
        el('div', { class: 'cm-sticky-hdr' },
          el('div', { class: 'cm-brand-hdr' },
            el('div', { class: 'cm-brand-hdr-left' },
              el('div', { class: 'cm-brand-logo' }, svgIcon('layers')),
              el('div', {},
                el('div', { style: 'font-size:13.5px;font-weight:700;line-height:1.2;', text: 'CrossMem' }),
                el('div', { class: 'cm-muted', style: 'font-size:11px;', text: `${verStr} · ${curTabLbl}` }),
              ),
            ),
            el('button', {
              type: 'button', class: 'cm-icon-btn ghost', text: '✕',
              onclick: () => {
                if (typeof opts.onClose === 'function') opts.onClose();
                else { state.view = 'chronicle'; render(); }
              },
            }),
          ),
          el('div', { class: 'cm-set-tabs' }, ...sTabs.map(([k, ic, lbl]) => el('button', {
            type: 'button',
            class: 'cm-set-tab' + (state.settingsTab === k ? ' active' : ''),
            'data-settings-tab': k,
            onclick: () => { state.settingsTab = k; render(); },
          },
            svgIcon(ic),
            el('span', { text: lbl }),
            (k === 'models' && hasAi) ? el('span', { class: 'cm-tab-dot' }) : null,
            (k === 'info' && state.diagData?.overall === 'error')
              ? el('span', { class: 'cm-tab-dot', style: 'background:var(--cm-danger);box-shadow:0 0 6px rgba(248,113,113,0.9);' })
              : ((k === 'info' && upd.updateAvailable) ? el('span', { class: 'cm-tab-dot amber' }) : null),
          ))),
        ),
      );

      if (state.diagData?.overall === 'error' && state.settingsTab !== 'info') {
        panel.append(
          el('div', { class: 'cm-diag-alert', 'data-panel': 'diag-top-alert' },
            el('span', { class: 'cm-row' },
              el('span', { style: 'color:var(--cm-danger);display:inline-flex;' }, svgIcon('alertTriangle')),
              el('span', { text: t('diagAlertBanner') }),
            ),
            el('button', {
              type: 'button',
              class: 'cm-btn sm primary',
              text: t('diagTitle'),
              onclick: () => { state.settingsTab = 'info'; state.diagExpanded = true; render(); },
            }),
          ),
        );
      }

      // ────────────────────────────────────────────────────────────────────────
      // TAB 1: ЧАТ (Chat Context + Chat Interface + Export .md & Receipt PNG)
      // ────────────────────────────────────────────────────────────────────────
      if (state.settingsTab === 'chat') {
        const ctxEnabled = uiPrefs.ctxEnabled !== false;
        const ctxTopbarOn = uiPrefs.ctxTopbarIndicator !== false;
        const ctxAlertOn = uiPrefs.ctxAutoAlert !== false;
        const ctxThresh = Number(uiPrefs.ctxAlertThreshold || 80);
        const chatWidth = String(uiPrefs.chatWidth || 'default');
        const bmOn = uiPrefs.bookmarksEnabled !== false;
        const quotaOn = uiPrefs.quotaEnabled !== false && cfgMods.quotaEnabled !== false;
        const langPillOn = Boolean(uiPrefs.showLangPill);
        const overlayOn = uiPrefs.overlayEnabled !== false;

        const saveUi = async (patch) => {
          if (state.overview) {
            state.overview.uiPrefs = { ...(state.overview.uiPrefs || {}), ...patch };
            if (state.overview.config) state.overview.config.ui = { ...(state.overview.config.ui || {}), ...patch };
          }
          render();
          await adapter.saveUiPrefs(patch);
          showToast(t('saved'));
          await loadOverview(true);
        };

        const threshValEl = el('span', { class: 'cm-host-badge', text: `${ctxThresh}%` });
        const widthOpts = [
          ['default', t('chatWidthStd')],
          ['wide', '960px'],
          ['wider', '1200px'],
          ['full', t('chatWidthFull')],
        ];
        const curWidthLbl = (widthOpts.find(([k]) => k === chatWidth) || widthOpts[0])[1];

        panel.append(
          renderProfileScopeBar(['ui']),
          // Card 1: Chat Context
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-switch-row' },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-subhdr', text: t('chatSecCtx') }),
                makeHelpTip(t('chatSecCtx'), t('chatCtxTopbarSub')),
              ),
              makeSwitch(ctxEnabled, (v) => saveUi({ ctxEnabled: v }), { 'data-pref': 'ctxEnabled' }),
            ),
            el('div', { class: 'cm-sub-opts' + (ctxEnabled ? '' : ' disabled') },
              el('div', { class: 'cm-switch-row' },
                el('div', { class: 'cm-grow' },
                  el('div', { style: 'font-weight:600;font-size:12.2px;', text: t('chatCtxTopbar') }),
                  el('div', { class: 'cm-muted', text: t('chatCtxTopbarSub') }),
                ),
                makeSwitch(ctxTopbarOn, (v) => saveUi({ ctxTopbarIndicator: v }), { 'data-pref': 'ctxTopbarIndicator' }),
              ),
              el('div', { class: 'cm-switch-row' },
                el('div', { class: 'cm-grow' },
                  el('div', { style: 'font-weight:600;font-size:12.2px;', text: t('chatCtxAlert') }),
                  el('div', { class: 'cm-muted', text: t('chatCtxAlertSub') }),
                ),
                makeSwitch(ctxAlertOn, (v) => saveUi({ ctxAutoAlert: v }), { 'data-pref': 'ctxAutoAlert' }),
              ),
              el('div', { style: 'padding-top:6px;border-top:1px solid var(--cm-border);display:flex;flex-direction:column;gap:4px;' },
                el('div', { class: 'cm-panel-head' },
                  el('span', { style: 'font-weight:600;font-size:12px;', text: t('chatCtxThreshold') }),
                  threshValEl,
                ),
                el('input', {
                  type: 'range', class: 'cm-range', min: '50', max: '95', step: '5', value: String(ctxThresh),
                  'data-pref': 'ctxAlertThreshold',
                  oninput: (e) => { threshValEl.textContent = `${e.target.value}%`; },
                  onchange: (e) => saveUi({ ctxAlertThreshold: Number(e.target.value) }),
                }),
              ),
            ),
          ),

          // Card 2: Chat Interface
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-subhdr', text: t('chatSecUx') }),
              makeHelpTip(t('chatSecUx'), t('chatBookmarksLbl')),
            ),
            el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding:2px 0 4px;' },
              el('div', { class: 'cm-panel-head' },
                el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('chatWidthLbl') }),
                el('span', { class: 'cm-host-badge', text: curWidthLbl }),
              ),
              el('div', { class: 'cm-seg-group' },
                ...widthOpts.map(([k, lbl]) => el('button', {
                  type: 'button',
                  class: 'cm-seg-btn' + (chatWidth === k ? ' active' : ''),
                  'data-chat-width': k,
                  text: lbl,
                  onclick: () => saveUi({ chatWidth: k }),
                })),
              ),
            ),
            el('div', { class: 'cm-switch-row' },
              el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('chatBookmarksLbl') }),
              makeSwitch(bmOn, (v) => saveUi({ bookmarksEnabled: v }), { 'data-pref': 'bookmarksEnabled' }),
            ),
            el('div', { class: 'cm-switch-row' },
              el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('chatQuotaLbl') }),
              makeSwitch(quotaOn, async (v) => {
                await adapter.saveConfig({ modules: { quotaEnabled: v } });
                await saveUi({ quotaEnabled: v });
              }, { 'data-pref': 'quotaEnabled' }),
            ),
            el('div', { class: 'cm-switch-row' },
              el('div', { class: 'cm-grow' },
                el('div', { style: 'font-weight:600;font-size:12.2px;', text: t('chatLangPillLbl') }),
                el('div', { class: 'cm-muted', text: t('chatLangPillSub') }),
              ),
              makeSwitch(langPillOn, (v) => saveUi({ showLangPill: v }), { 'data-pref': 'showLangPill' }),
            ),
            el('div', { class: 'cm-switch-row' },
              el('div', { class: 'cm-grow' },
                el('div', { style: 'font-weight:600;font-size:12.2px;', text: t('chatOverlayLbl') }),
                el('div', { class: 'cm-muted', text: t('chatOverlaySub') }),
              ),
              makeSwitch(overlayOn, (v) => saveUi({ overlayEnabled: v }), { 'data-pref': 'overlayEnabled' }),
            ),
          ),

          // Action 1: Export chat to Markdown (.md)
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'export-md',
            onclick: async () => {
              if (typeof adapter.exportChatMarkdown !== 'function') { showToast(t('errPrefix') + 'Unavailable', true); return; }
              const r = await adapter.exportChatMarkdown({ sessionUid: state.sessionUid || undefined });
              if (!r?.ok || !r.markdown) { showToast(t('errPrefix') + (r?.error || 'No chat'), true); return; }
              downloadBlob(r.filename || 'chat.md', r.markdown, 'text/markdown;charset=utf-8');
              showToast(t('chatExportDone'));
            },
          },
            el('span', { class: 'cm-row' }, svgIcon('download'), el('span', { text: t('chatExportMd') })),
            el('span', { class: 'cm-kbd-pill', text: '.md' }),
          ),

          // Action 2: Chat receipt / card (PNG)
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'chat-receipt',
            onclick: async () => {
              if (typeof adapter.getChatReceiptData !== 'function') { showToast(t('errPrefix') + 'Unavailable', true); return; }
              const r = await adapter.getChatReceiptData({ sessionUid: state.sessionUid || undefined });
              if (!r?.ok) { showToast(t('errPrefix') + (r?.error || 'Error'), true); return; }
              renderChatReceiptPng(r);
              showToast(t('chatReceiptDone'));
            },
          },
            el('span', { class: 'cm-row' }, svgIcon('receipt'), el('span', { text: t('chatReceiptBtn') })),
            el('span', { class: 'cm-kbd-pill', text: 'PNG' }),
          ),
        );
      }

      // ────────────────────────────────────────────────────────────────────────
      // TAB 2: ПОИСК (Per-IDE Search layers + Shared PC Embedding Engine + Rerank Engine!)
      // ────────────────────────────────────────────────────────────────────────
      if (state.settingsTab === 'search') {
        const bm25On = cfgSearch.smartSearch !== false;
        const graphOn = cfgSearch.graphEnabled !== false;
        const vecOn = Boolean(cfgSearch.vectorEnabled);
        const embProv = ['onnx', 'ollama', 'gemini'].includes(String(cfgSearch.embeddingProvider || 'onnx'))
          ? String(cfgSearch.embeddingProvider || 'onnx')
          : 'onnx';
        const vecModel = String(cfgSearch.vectorModel || 'e5-small');
        const ollamaEmbedModel = String(cfgSearch.ollamaEmbedModel || 'bge-m3');
        const geminiEmbedModel = String(cfgSearch.geminiEmbedModel || 'gemini-embedding-001');
        const rerankOn = Boolean(cfgSearch.rerankEnabled);
        const rerankEngine = ['decision', 'ollama', 'llm'].includes(String(cfgSearch.rerankEngine || 'decision'))
          ? String(cfgSearch.rerankEngine || 'decision')
          : 'decision';
        const vecSt = ov.vectorStatus || { phase: 'idle', indexedDocs: 0, profiles: [] };
        if (vecSt.busy) ensureVectorPolling();

        const layerParts = [];
        if (bm25On) layerParts.push('FTS5+');
        if (graphOn) layerParts.push('Graph');
        if (vecOn && (vecSt.phase === 'ready' || vecSt.indexedDocs > 0)) {
          layerParts.push(embProv === 'ollama' ? 'Ollama' : (embProv === 'gemini' ? 'Gemini' : 'ONNX'));
        }
        if (rerankOn) layerParts.push(rerankEngine === 'ollama' ? 'Rerank·Ollama' : (rerankEngine === 'llm' ? 'Rerank·LLM' : 'Rerank'));
        layerParts.push('MCP');

        const saveSearchPref = async (patch) => {
          if (state.overview?.config) {
            state.overview.config.search = { ...(state.overview.config.search || {}), ...patch };
          }
          render();
          await adapter.saveConfig(patch);
          showToast(t('saved'));
          await loadOverview(true);
        };

        const searchCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-subhdr', text: t('searchSecMem') }),
              makeHelpTip(t('searchSecMem'), t('searchBm25Sub')),
            ),
            el('span', { class: 'cm-kbd-pill', text: layerParts.join(' · ') }),
          ),
          // 1) Smart search (BM25+)
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchBm25Lbl') }),
              el('div', { class: 'cm-muted', text: t('searchBm25Sub') }),
            ),
            makeSwitch(bm25On, (v) => saveSearchPref({ smartSearch: v }), { 'data-search-pref': 'smartSearch' }),
          ),
          // 2) Chat relation graph
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchGraphLbl') }),
              el('div', { class: 'cm-muted', text: t('searchGraphSub') }),
            ),
            makeSwitch(graphOn, (v) => saveSearchPref({ graphEnabled: v }), { 'data-search-pref': 'graphEnabled' }),
          ),
          // 3) AI semantic search (ONNX CPU / Ollama GPU / Gemini API — shared index on PC)
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchVecLbl') }),
              el('div', { class: 'cm-muted', text: t('searchVecSub') }),
            ),
            makeSwitch(vecOn, (v) => saveSearchPref({ vectorEnabled: v }), { 'data-search-pref': 'vectorEnabled' }),
          ),
        );

        if (vecOn) {
          const dotCls = vecSt.phase === 'ready' ? ' ok' : (vecSt.busy || vecSt.phase === 'cached' ? ' warn' : '');
          const statusTxt = vecSt.phase === 'installing_runtime'
            ? t('searchVecInstalling')
            : vecSt.phase === 'downloading_model'
              ? t('searchVecDownloading', { pct: vecSt.downloadPct || 0 })
              : vecSt.phase === 'indexing'
                ? t('searchVecIndexing', { done: vecSt.indexedDocs || 0, total: vecSt.totalDocs || 0 })
                : vecSt.phase === 'ready'
                  ? t('searchVecReady', { n: vecSt.indexedDocs || 0 })
                  : vecSt.phase === 'cached'
                    ? t('searchVecCached')
                    : (vecSt.lastError ? `${t('errPrefix')}${vecSt.lastError}` : t('searchVecIdle'));
          const pctBar = vecSt.phase === 'indexing' ? (vecSt.indexPct || 5) : (vecSt.phase === 'downloading_model' ? (vecSt.downloadPct || 5) : 0);

          const vecBox = el('div', { class: 'cm-vec-box', 'data-embed-box': embProv },
            el('div', { class: 'cm-muted', style: 'font-size:10.8px;', text: t('searchEmbedGlobalNote') }),
            el('div', { class: 'cm-seg-group' },
              ...[['onnx', t('searchEmbedOnnx')], ['ollama', t('searchEmbedOllama')], ['gemini', t('searchEmbedGemini')]].map(([pk, plbl]) => el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (embProv === pk ? ' active' : ''),
                'data-embed-provider': pk,
                text: plbl,
                onclick: () => saveSearchPref({ embeddingProvider: pk }),
              })),
            ),
          );

          if (embProv === 'onnx') {
            vecBox.append(
              el('div', { class: 'cm-seg-group' },
                el('button', {
                  type: 'button', class: 'cm-seg-btn' + (vecModel === 'e5-small' ? ' active' : ''),
                  text: t('searchVecFast'),
                  onclick: () => saveSearchPref({ vectorModel: 'e5-small' }),
                }),
                el('button', {
                  type: 'button', class: 'cm-seg-btn' + (vecModel === 'gemma-300m' ? ' active' : ''),
                  text: t('searchVecAcc'),
                  onclick: () => saveSearchPref({ vectorModel: 'gemma-300m' }),
                }),
              ),
            );
          } else if (embProv === 'ollama') {
            const olInp = el('input', {
              type: 'text',
              class: 'cm-input',
              style: 'height:28px;font-size:11.5px;',
              value: ollamaEmbedModel,
              placeholder: t('searchOllamaEmbedPh'),
              onchange: (e) => {
                const v = e.target.value.trim();
                if (v) void saveSearchPref({ ollamaEmbedModel: v });
              },
            });
            vecBox.append(
              el('div', { class: 'cm-pills' }, ...['bge-m3', 'qwen3-embedding', 'nomic-embed-text', 'mxbai-embed-large'].map((m) => el('button', {
                type: 'button',
                class: 'cm-pill' + (ollamaEmbedModel === m ? ' on' : ''),
                text: m,
                onclick: () => saveSearchPref({ ollamaEmbedModel: m }),
              }))),
              olInp,
            );
          } else {
            vecBox.append(
              el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('searchGeminiEmbedSub') }),
            );
          }

          vecBox.append(
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + dotCls }),
              el('span', { class: 'cm-muted', style: 'font-size:11.5px;', text: statusTxt }),
            ),
          );
          if (vecSt.busy) {
            vecBox.append(
              el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(4, pctBar)}%` })),
            );
          }
          vecBox.append(
            el('div', { class: 'cm-row' },
              (embProv === 'gemini' && !hasGeminiKey)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm', text: t('searchSetupGo'),
                    onclick: () => { state.settingsTab = 'models'; render(); },
                  })
                : (!vecSt.modelCached && !vecSt.busy && embProv === 'onnx')
                  ? el('button', {
                      type: 'button', class: 'cm-btn sm primary', text: t('searchVecInstallBtn'),
                      onclick: async () => {
                        if (typeof adapter.vectorInstall !== 'function') return;
                        const r = await adapter.vectorInstall({ embeddingProvider: embProv, modelProfile: vecModel, ollamaEmbedModel, geminiEmbedModel });
                        if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                        ensureVectorPolling();
                        render();
                      },
                    })
                  : (!vecSt.busy)
                    ? el('button', {
                        type: 'button', class: 'cm-btn sm primary', text: t('searchVecSyncBtn'),
                        onclick: async () => {
                          if (typeof adapter.vectorSync !== 'function') return;
                          const r = await adapter.vectorSync({ embeddingProvider: embProv, modelProfile: vecModel, ollamaEmbedModel, geminiEmbedModel });
                          if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                          ensureVectorPolling();
                          render();
                        },
                      })
                    : null,
              (embProv === 'onnx' && ((vecSt.runtimeInstalled && !vecSt.sharedWithAgy) || vecSt.indexedDocs > 0) && !vecSt.busy)
                ? el('button', {
                    type: 'button', class: 'cm-link-btn muted', text: t('searchVecRemoveBtn'),
                    onclick: async () => {
                      if (typeof adapter.vectorUninstall !== 'function') return;
                      const r = await adapter.vectorUninstall();
                      if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                      showToast(t('saved'));
                      await loadOverview(true);
                    },
                  })
                : null,
            ),
          );
          searchCard.append(vecBox);
        }

        // 4) Precision Rerank (per-IDE toggle + engine picker: Gemini Decision | Ollama offline | API LLM)
        searchCard.append(
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.4px;', text: t('searchRerankLbl') }),
              el('div', { class: 'cm-muted', text: (rerankEngine === 'decision' && !hasGeminiKey) ? t('searchRerankNeedKey') : t('searchRerankSub') }),
            ),
            makeSwitch(rerankOn, (v) => saveSearchPref({ rerankEnabled: v }), { 'data-search-pref': 'rerankEnabled' }),
          ),
        );
        if (rerankOn) {
          searchCard.append(
            el('div', { class: 'cm-vec-box', 'data-rerank-engine-box': rerankEngine },
              el('div', { class: 'cm-muted', style: 'font-size:11px;', text: t('searchRerankEngineLbl') }),
              el('div', { class: 'cm-seg-group' },
                ...[['decision', t('searchRerankDecision')], ['ollama', t('searchRerankOllama')], ['llm', t('searchRerankLlm')]].map(([ek, elbl]) => el('button', {
                  type: 'button',
                  class: 'cm-seg-btn' + (rerankEngine === ek ? ' active' : ''),
                  'data-rerank-engine': ek,
                  text: elbl,
                  onclick: () => saveSearchPref({ rerankEngine: ek }),
                })),
              ),
              (rerankEngine === 'decision' && !hasGeminiKey)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm', style: 'align-self:flex-start;', text: t('searchSetupGo'),
                    onclick: () => { state.settingsTab = 'models'; render(); },
                  })
                : null,
            ),
          );
        }

        // Card 2: Cross-IDE indexing & isolation
        const enabled = new Set(Array.isArray(cfg.enabledSources) ? cfg.enabledSources : ['agy', 'codex', 'claude', 'opencode', 'kiro']);
        const crossCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-subhdr', text: t('searchCrossIdeSec') }),
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-row' },
              el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('strictLbl') }),
              makeHelpTip(t('strictLbl'), t('tipStrictWorkspace')),
            ),
            makeSwitch(cfg.strictWorkspace !== false, async (v) => {
              await adapter.saveConfig({ strictWorkspace: v });
              showToast(t('saved')); await loadOverview(true);
            }),
          ),
          el('div', { class: 'cm-row', style: 'padding-top:4px;border-top:1px solid var(--cm-border);' },
            el('span', { class: 'cm-muted', text: t('sourcesLbl') }),
            ...[['agy', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude'], ['opencode', 'OpenCode'], ['kiro', 'Kiro']].map(([s, lbl]) => el('label', { class: 'cm-chk' },
              el('input', {
                type: 'checkbox', checked: enabled.has(s),
                onchange: async (e) => {
                  if (e.target.checked) enabled.add(s); else enabled.delete(s);
                  if (enabled.size === 0) { e.target.checked = true; enabled.add(s); return; }
                  await adapter.saveConfig({ enabledSources: [...enabled] });
                  showToast(t('saved')); await loadOverview(true);
                },
              }),
              el('span', { text: lbl }),
            )),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'align-self:flex-start;', text: t('reindexBtn'),
            onclick: async () => {
              const r = await adapter.reindex();
              showToast(r?.ok ? t('reindexed') : (r?.error || 'Error'), !r?.ok);
              await loadOverview(true);
            },
          }),
        );

        panel.append(
          renderProfileScopeBar(['search']),
          el('button', {
            type: 'button', class: 'cm-export-row', 'data-action': 'open-search-from-tab',
            onclick: () => { state.view = 'search'; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('search'), el('span', { text: t('searchOpenBtn') })),
            el('span', { class: 'cm-kbd-pill', text: 'Ctrl+Shift+F' }),
          ),
          searchCard,
          crossCard,
        );
      }

      if (state.settingsTab === 'models') {
        const modelsTargetIde = state.modelsScope === 'ide' ? activeHostKey : 'all';
        const saveModelCfg = async (patch) => {
          await adapter.saveConfig({ ...patch, targetIde: modelsTargetIde });
          showToast(t('saved'));
          await loadOverview(true);
        };
        panel.append(
          el('div', { class: 'cm-profile-bar', 'data-models-scope': modelsTargetIde },
            el('span', { class: 'cm-profile-bar-lbl' },
              el('span', { class: 'cm-profile-dot' }),
              el('span', {
                text: modelsTargetIde === 'all'
                  ? t('modelsScopeAllBanner')
                  : t('profileScopeBanner', { ide: activeIdeName }),
              }),
            ),
            el('div', { class: 'cm-seg-group', style: 'flex:0 0 auto;' },
              el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (modelsTargetIde === 'all' ? ' active' : ''),
                'data-models-scope-btn': 'all',
                text: t('modelsScopeAllBtn'),
                onclick: () => { state.modelsScope = 'all'; render(); },
              }),
              el('button', {
                type: 'button',
                class: 'cm-seg-btn' + (modelsTargetIde !== 'all' ? ' active' : ''),
                'data-models-scope-btn': 'ide',
                text: t('modelsScopeIdeBtn', { ide: activeIdeName }),
                onclick: () => { state.modelsScope = 'ide'; render(); },
              }),
            ),
          ),
        );
        // 1. Connect Models card
        const addKeyLbl = el('input', { class: 'cm-input', style: 'max-width:120px;', placeholder: t('keyLabelPh') });
        const addKeyVal = el('input', { class: 'cm-input cm-grow', type: 'password', placeholder: 'AIzaSy…' });
        const connectCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-row' },
            el('span', { class: 'cm-subhdr', text: t('connectModelsTitle') }),
            makeHelpTip(t('connectModelsTitle'), t('connectModelsSub')),
          ),
          el('div', { class: 'cm-muted', text: t('connectModelsSub') }),
          el('div', { class: 'cm-conn-grid' },
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.showAddGeminiKey ? ' primary' : ''), text: '+ Gemini API',
              onclick: () => { state.showAddGeminiKey = !state.showAddGeminiKey; state.connFormProto = ''; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'openai-compat' ? ' primary' : ''), text: '+ OpenAI / Local',
              onclick: () => { state.connFormProto = state.connFormProto === 'openai-compat' ? '' : 'openai-compat'; state.showAddGeminiKey = false; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'anthropic' ? ' primary' : ''), text: '+ Anthropic',
              onclick: () => { state.connFormProto = state.connFormProto === 'anthropic' ? '' : 'anthropic'; state.showAddGeminiKey = false; render(); },
            }),
          ),
        );
        if (state.showAddGeminiKey) {
          connectCard.append(
            el('div', { class: 'cm-drawer-box' },
              el('div', { class: 'cm-row nowrap' },
                addKeyLbl, addKeyVal,
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', text: t('addKey'),
                  onclick: async () => {
                    if (!addKeyVal.value.trim()) return;
                    const r = await adapter.manageKey({ action: 'add', label: addKeyLbl.value.trim() || 'Primary', keyValue: addKeyVal.value.trim() });
                    showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                    if (r?.ok) { state.showAddGeminiKey = false; await loadOverview(true); }
                  },
                }),
              ),
            ),
          );
        }
        if (state.connFormProto) {
          const lb = el('input', { class: 'cm-input', placeholder: 'Label (Ollama / OpenRouter / Claude)' });
          const bu = el('input', { class: 'cm-input', placeholder: state.connFormProto === 'anthropic' ? 'https://api.anthropic.com' : 'http://127.0.0.1:11434/v1' });
          const ak = el('input', { class: 'cm-input', type: 'password', placeholder: t('apiKeyPh') });
          const mo = el('input', { class: 'cm-input', placeholder: t('modelLbl') });
          connectCard.append(
            el('div', { class: 'cm-drawer-box' }, lb, bu, ak, mo,
              el('div', { class: 'cm-row' },
                el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.connFormProto = ''; render(); } }),
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', text: t('save'),
                  onclick: async () => {
                    const r = await adapter.saveConnection({
                      protocol: state.connFormProto, label: lb.value.trim(),
                      baseUrl: bu.value.trim(), apiKey: ak.value.trim(), model: mo.value.trim(),
                    });
                    if (r?.ok) { state.connFormProto = ''; showToast(t('saved')); await loadOverview(true); }
                    else showToast(t('errPrefix') + (r?.error || 'Error'), true);
                  },
                }),
              ),
            ),
          );
        }
        panel.append(connectCard);

        // 2. Connected Models + Cascade Selector + 2-row CLI Subscriptions & Tandem (frame_02_9s.jpg!)
        const namedConns = Array.isArray(cp.connections) ? cp.connections : [];
        const activeCount = (keys.length > 0 ? 1 : 0) + namedConns.length;
        const modelsCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('connectedModelsTitle') }),
            el('span', { class: 'cm-host-badge', text: String(activeCount) }),
          ),
          el('div', { class: 'cm-muted', text: t('connectedModelsSub') }),
        );

        const isGemActive = curProv === 'byok-gemini';
        const curGemModel = String(cfgCh.model || '');
        const gemModelOpts = [
          ['', t('autoCascadeLbl')],
          ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'],
          ['gemini-3.1-flash-lite-preview', 'Gemini 3.1 Flash Lite'],
          ['gemma-4-31b-it', 'Gemma 4 31B'],
          ['gemma-4-26b-a4b-it', 'Gemma 4 26B A4B'],
          ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite'],
        ];
        if (curGemModel && !gemModelOpts.some(([id]) => id === curGemModel)) {
          gemModelOpts.push([curGemModel, curGemModel]);
        }
        modelsCard.append(
          el('div', { class: 'cm-prov-block' + (isGemActive ? ' active' : '') },
            el('div', { class: 'cm-panel-head' },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
                el('strong', { style: 'font-size:12px;', text: 'Google Gemini API' }),
                el('span', { class: 'cm-host-badge', text: 'Gemini' }),
              ),
              el('button', {
                type: 'button', class: 'cm-btn sm' + (isGemActive ? ' primary' : ''),
                text: isGemActive ? t('activeBtn') : t('selectBtn'),
                onclick: async () => { await saveModelCfg({ provider: 'byok-gemini' }); },
              }),
            ),
            isGemActive
              ? el('select', {
                  class: 'cm-select',
                  onchange: async (e) => {
                    await saveModelCfg({ provider: 'byok-gemini', model: e.target.value });
                  },
                }, ...gemModelOpts.map(([id, lbl]) => el('option', { value: id, selected: id === curGemModel, text: lbl })))
              : null,
          ),
        );

        for (const cn of namedConns) {
          const isCnAct = curProv === cn.protocol && String(cp.activeConnectionId || '') === String(cn.id || '');
          modelsCard.append(
            el('div', { class: 'cm-prov-row' + (isCnAct ? ' active' : '') },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm ok' }),
                el('strong', { style: 'font-size:12px;', text: cn.label || cn.protocol }),
                el('span', { class: 'cm-host-badge', text: cn.protocol || 'API' }),
              ),
              el('button', {
                type: 'button', class: 'cm-btn sm' + (isCnAct ? ' primary' : ''),
                text: isCnAct ? t('activeBtn') : t('selectBtn'),
                onclick: async () => {
                  await saveModelCfg({ provider: cn.protocol, activeConnectionId: cn.id });
                },
              }),
            ),
          );
        }

        // CLI Subscriptions & Task Tandem box (2-row compact cards matching frame_02_9s.jpg!)
        const cliBox = el('div', { class: 'cm-cli-box' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { style: 'color:var(--cm-amber);display:inline-flex;' }, svgIcon('zap')),
              el('strong', { style: 'font-size:12px;', text: t('tandemTitle') }),
              makeHelpTip(t('tandemTitle'), t('tipCliModels')),
            ),
            el('div', { class: 'cm-row' },
              el('button', {
                type: 'button', class: 'cm-icon-btn ghost', title: t('refresh'),
                onclick: async () => {
                  state.cliRefreshing = true; render();
                  const r = await adapter.refreshCliStatus();
                  if (r?.ok && state.overview) state.overview.cliTools = r.cliTools;
                  state.cliRefreshing = false; render();
                },
              }, svgIcon('refresh')),
              el('span', { class: 'cm-host-badge', text: t('hotPoolBadge') }),
            ),
          ),
          el('div', { class: 'cm-muted', text: t('tandemSub') }),
        );

        const cliLabels = { agy: 'AntiGravity CLI (agy)', codex: 'Codex CLI', gemini: 'Gemini CLI', claude: 'Claude CLI' };
        const cliChecks = {};
        const cliModelSels = {};
        for (const cid of ['agy', 'codex', 'gemini', 'claude']) {
          const info = cliTools[cid] || { id: cid, installed: false, models: [] };
          const installed = Boolean(info.installed);
          const curEnabled = Array.isArray(routing.cliEnabled) && routing.cliEnabled.includes(cid);
          const curModel = String(routing.cliModels?.[cid] || info.defaultModel || '');
          const models = Array.isArray(info.models) && info.models.length
            ? info.models
            : [{ id: info.defaultModel || '', label: info.defaultModel || `Default ${cid}` }];
          const chk = el('input', { type: 'checkbox', checked: curEnabled, disabled: !installed });
          const sel = el('select', { class: 'cm-select', id: `cm-cli-model-${cid}`, style: 'max-width:210px;' },
            ...models.map((m) => el('option', { value: m.id, selected: m.id === curModel, text: m.label || m.id || `Default ${cid}` })),
          );
          cliChecks[cid] = chk;
          cliModelSels[cid] = sel;
          cliBox.append(
            el('div', { class: 'cm-cli-card' },
              el('label', { class: 'cm-chk', title: installed ? (info.path || t('cliFound')) : t('cliMissing') },
                chk,
                el('span', { class: 'cm-dot-sm' + (installed ? ' ok' : '') }),
                el('span', { style: installed ? 'font-weight:600;' : 'color:var(--cm-muted);', text: cliLabels[cid] }),
              ),
              el('div', { class: 'cm-cli-card-bottom' },
                sel,
                el('button', {
                  type: 'button', class: 'cm-btn sm', disabled: !installed, text: t('testBtn'),
                  onclick: async () => {
                    const r = await adapter.testProvider({ provider: `cli:${cid}`, model: sel.value });
                    showToast(r?.ok ? `✓ ${cid} OK (${r.elapsedMs || 0}ms)` : (r?.error || 'Failed'), !r?.ok);
                  },
                }),
              ),
            ),
          );
        }

        const taskOpts = [
          ['auto', t('roleAuto')],
          ['byok-gemini', 'Gemini API'],
          ...(['agy', 'codex', 'claude', 'gemini'].filter((c) => cliTools[c]?.installed).map((c) => [`cli:${c}`, `${c} CLI`])),
        ];
        const byTask = routing.byTask || {};
        const mkRoleSel = (roleKey) => {
          const curVal = String(byTask[roleKey] || 'auto');
          const optsList = taskOpts.some(([v]) => v === curVal) ? taskOpts : [...taskOpts, [curVal, curVal]];
          return el('select', { class: 'cm-select' }, ...optsList.map(([v, lbl]) => el('option', { value: v, selected: v === curVal, text: lbl })));
        };
        const selRadar = mkRoleSel('radar');
        const selChr = mkRoleSel('chronicle');
        const selCmp = mkRoleSel('compact');
        const warmChk = el('input', { type: 'checkbox', checked: routing.keepWarm !== false });

        cliBox.append(
          el('div', { class: 'cm-tandem-grid' },
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleRadar') }), selRadar),
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleChronicle') }), selChr),
            el('div', { class: 'cm-tandem-col' }, el('span', { class: 'cm-tandem-lbl', text: t('roleCompact') }), selCmp),
          ),
          el('div', { class: 'cm-panel-head' },
            el('label', { class: 'cm-chk' }, warmChk, el('span', { text: t('hotDaemonChk') })),
            el('button', {
              type: 'button', class: 'cm-btn sm primary', text: t('saveCliTandem'),
              onclick: async () => {
                const nextEnabled = Object.entries(cliChecks).filter(([, c]) => c.checked).map(([k]) => k);
                const nextModels = Object.fromEntries(Object.entries(cliModelSels).map(([k, s]) => [k, s.value]));
                const nextByTask = {
                  radar: selRadar.value !== 'auto' ? selRadar.value : '',
                  chronicle: selChr.value !== 'auto' ? selChr.value : '',
                  compact: selCmp.value !== 'auto' ? selCmp.value : '',
                  historySync: String(byTask.historySync || ''),
                };
                // Keep priority list cleanly aligned with currently checked CLI runners (never leave stale unchecked CLI first!)
                const enabledCliSet = new Set(nextEnabled.map((k) => `cli:${k}`));
                const prevPriority = Array.isArray(routing.priority) ? routing.priority : [];
                const nextPriority = [];
                for (const item of prevPriority) {
                  if (item.startsWith('cli:') && !enabledCliSet.has(item)) continue;
                  if (!nextPriority.includes(item)) nextPriority.push(item);
                }
                for (const c of nextEnabled) {
                  const eng = `cli:${c}`;
                  if (!nextPriority.includes(eng)) nextPriority.unshift(eng);
                }
                if (hasGeminiKey && !nextPriority.includes('byok-gemini')) nextPriority.push('byok-gemini');
                await saveModelCfg({
                  routing: {
                    ...routing,
                    enabled: nextEnabled.length > 0 || Object.values(nextByTask).some(Boolean),
                    cliEnabled: nextEnabled,
                    cliModels: nextModels,
                    priority: nextPriority,
                    byTask: nextByTask,
                    keepWarm: Boolean(warmChk.checked),
                  },
                });
              },
            }),
          ),
        );
        modelsCard.append(cliBox);
        panel.append(modelsCard);

        // 3. Google Gemini API · Limits & 6-model RPD/RPM quota table
        const usageModels = Array.isArray(usage.models) ? usage.models : [];
        const totalToday = Number(
          usage.totalRequestsToday !== undefined
            ? usage.totalRequestsToday
            : (usage.rpdUsed !== undefined ? usage.rpdUsed : keys.reduce((s, k) => s + Number(k.usedToday || k.rpdUsed || 0), 0)),
        );
        const totalCap = Math.max(1, usageModels.reduce((s, m) => s + Number(m.rpdLimit || 0), 0) || Number(usage.rpdLimit || 9500));
        const pctTot = Math.min(100, Math.round((totalToday / totalCap) * 100));
        const resetTxt = usage.resetInLabel ? ` · ${t('resetIn', { t: usage.resetInLabel })}` : '';

        const kLbl = el('input', { class: 'cm-input', style: 'max-width:120px;', placeholder: t('keyLabelPh') });
        const kVal = el('input', { class: 'cm-input cm-grow', type: 'password', placeholder: 'AIzaSy…' });
        const keyCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('geminiLimitsTitle') }),
            el('span', { class: 'cm-host-badge', text: `${totalToday} ${t('perDayShort')}` }),
          ),
          el('div', { class: 'cm-row' },
            el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
            el('span', { style: 'font-size:11.5px;font-weight:600;', text: t('totalReqs', { n: totalToday }) }),
            resetTxt ? el('span', { class: 'cm-muted', text: resetTxt }) : null,
          ),
          el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(totalToday > 0 ? 3 : 0, pctTot)}%` })),
        );

        const usageKeys = (Array.isArray(usage.keys) && usage.keys.length) ? usage.keys : keys;
        if (!usageKeys.length) {
          keyCard.append(el('div', { class: 'cm-muted', text: t('noKeys') }));
        } else {
          for (const k of usageKeys) {
            const kUsed = Number(k.usedToday || k.rpdUsed || 0);
            keyCard.append(
              el('div', { class: 'cm-prov-row' },
                el('div', { class: 'cm-row' },
                  el('span', { class: 'cm-dot-sm' + (!k.disabled ? ' ok' : '') }),
                  el('strong', { style: 'font-size:11.8px;', text: k.label || 'Primary' }),
                  el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:11px;', text: k.masked || '' }),
                ),
                el('div', { class: 'cm-row' },
                  el('span', { class: 'cm-muted', style: 'font-variant-numeric:tabular-nums;', text: `${kUsed} req` }),
                  el('button', {
                    type: 'button', class: 'cm-btn sm', text: k.disabled ? t('enable') : t('disable'),
                    onclick: async () => { await adapter.manageKey({ action: 'toggle', id: k.id }); await loadOverview(true); },
                  }),
                  el('button', {
                    type: 'button', class: 'cm-btn sm danger', text: '✕',
                    onclick: async () => { await adapter.manageKey({ action: 'delete', id: k.id }); await loadOverview(true); },
                  }),
                ),
              ),
            );
          }
        }

        if (usageModels.length > 0) {
          const tbl = el('div', { class: 'cm-gtable' },
            el('div', { class: 'cm-gtable-head' },
              el('span', { text: t('colKeyModels') }),
              el('span', { style: 'text-align:right;', text: t('colRpd') }),
              el('span', { style: 'text-align:right;', text: t('colRpm') }),
            ),
          );
          for (const m of usageModels.slice(0, 8)) {
            const uDay = Number(m.usedToday || 0);
            const lDay = Number(m.rpdLimit || 0);
            const uMin = Number(m.rpmUsed || 0);
            const lMin = Number(m.rpmLimit || m.rpm || 0);
            const dPct = lDay > 0 ? Math.min(100, Math.round((uDay / lDay) * 100)) : 0;
            const mPct = lMin > 0 ? Math.min(100, Math.round((uMin / lMin) * 100)) : 0;
            const dayCls = m.exhausted ? 'err' : (dPct >= 80 ? 'warn' : (uDay > 0 ? '' : 'muted'));
            const minCls = uMin > 0 ? 'rpm' : 'muted';
            tbl.append(
              el('div', { class: 'cm-gtable-row' },
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: 'cm-gtable-name', text: m.label || m.id }),
                  m.category ? el('span', { class: 'cm-gtable-role', text: String(m.category) }) : null,
                ),
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: `cm-gtable-num ${dayCls}`, text: lDay > 0 ? `${uDay}/${fmtCompactCount(lDay)}` : String(uDay) }),
                  el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${dPct}%;${m.exhausted ? 'background:var(--cm-danger);' : ''}` })),
                ),
                el('div', { class: 'cm-gtable-cell' },
                  el('span', { class: `cm-gtable-num ${minCls}`, text: lMin > 0 ? `${uMin}/${lMin}` : String(uMin) }),
                  el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${mPct}%;background:#60a5fa;` })),
                ),
              ),
            );
          }
          keyCard.append(tbl);
        }

        keyCard.append(
          el('div', { class: 'cm-row nowrap' },
            kLbl, kVal,
            el('button', {
              type: 'button', class: 'cm-btn sm primary', text: t('addKey'),
              onclick: async () => {
                if (!kVal.value.trim()) return;
                const r = await adapter.manageKey({ action: 'add', label: kLbl.value.trim() || 'Primary', keyValue: kVal.value.trim() });
                showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                if (r?.ok) { kLbl.value = ''; kVal.value = ''; await loadOverview(true); }
              },
            }),
          ),
          el('div', { class: 'cm-tip-callout', text: t('multiKeyTip') }),
        );
        panel.append(keyCard);

        // 4. Advanced settings (Decision 1 cap, key rotation, 2-phase extraction — 1-in-1 AGY Features!)
        const curDecCap = Number(cfgCh.decisionCap || 9500);
        const curRot = String(cfgCh.keyRotation || 'failover');
        const twoPhaseOn = cfgCh.twoPhase !== false;
        panel.append(
          el('details', { class: 'cm-adv-details' },
            el('summary', { class: 'cm-adv-summary', text: t('advSettingsSum') }),
            el('div', { style: 'display:flex;flex-direction:column;gap:8px;margin-top:8px;' },
              el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                el('div', { class: 'cm-panel-head' },
                  el('span', { style: 'font-weight:600;font-size:12px;', text: t('advDecCapLbl') }),
                  el('span', { class: 'cm-host-badge', text: `${fmtCompactCount(curDecCap)} / d` }),
                ),
                el('div', { class: 'cm-seg-group' },
                  ...[5000, 9500, 25000, 100000].map((cap) => el('button', {
                    type: 'button',
                    class: 'cm-seg-btn' + (curDecCap === cap ? ' active' : ''),
                    text: cap >= 1000 ? `${cap / 1000}k` : String(cap),
                    onclick: async () => { await saveModelCfg({ decisionCap: cap }); },
                  })),
                ),
                el('div', { class: 'cm-muted', text: t('advDecCapSub') }),
              ),
              el('div', { style: 'display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid var(--cm-border);' },
                el('span', { style: 'font-weight:600;font-size:12px;', text: t('advKeyRotLbl') }),
                el('div', { class: 'cm-seg-group' },
                  ...[['failover', t('advKeyRotFail')], ['round-robin', t('advKeyRotRR')]].map(([rk, rl]) => el('button', {
                    type: 'button',
                    class: 'cm-seg-btn' + (curRot === rk ? ' active' : ''),
                    text: rl,
                    onclick: async () => { await saveModelCfg({ keyRotation: rk }); },
                  })),
                ),
              ),
              el('div', { class: 'cm-switch-row' },
                el('div', { class: 'cm-grow' },
                  el('div', { style: 'font-weight:600;font-size:12px;', text: t('advTwoPhaseLbl') }),
                  el('div', { class: 'cm-muted', text: t('advTwoPhaseSub') }),
                ),
                makeSwitch(twoPhaseOn, async (v) => {
                  await saveModelCfg({ twoPhase: v });
                }),
              ),
            ),
          ),
        );
      }

      // ────────────────────────────────────────────────────────────────────────
      // TAB 4: МОДУЛИ (1-in-1 AntiGravity Features Modules + Connected IDEs!)
      // ────────────────────────────────────────────────────────────────────────
      if (state.settingsTab === 'modules') {
        const tot = ov.database?.totals || {};
        const primaryRouted = (() => {
          if (routing.enabled) {
            const first = routing.byTask?.chronicle || routing.byTask?.compact || (Array.isArray(routing.priority) ? routing.priority[0] : '') || (Array.isArray(routing.cliEnabled) && routing.cliEnabled[0] ? `cli:${routing.cliEnabled[0]}` : '');
            if (first && first.startsWith('cli:')) {
              const cid = first.slice(4);
              const cm = routing.cliModels?.[cid] || cliTools?.[cid]?.defaultModel || '';
              return cm ? `${cm} (${cid.toUpperCase()})` : `${cid.toUpperCase()} CLI`;
            }
            if (first === 'byok-gemini') return cfgCh.model || 'Gemini API';
            if (first) return first;
          }
          return curProv === 'byok-gemini' ? (cfgCh.model || 'Gemini API')
            : curProv === 'anthropic' ? 'Anthropic API'
              : curProv === 'openai-compat' ? 'OpenAI / Local'
                : curProv === 'off' ? '—' : curProv;
        })();
        const provLabel = primaryRouted;

        const modDefs = [
          {
            key: 'smartSearch',
            name: t('modSmartSearchName'),
            desc: t('modSmartSearchDesc'),
            requiresModel: false,
            beta: false,
            enabled: cfgMods.smartSearch !== false,
          },
          {
            key: 'projectMemoryEnabled',
            name: t('modProjMemName'),
            desc: t('modProjMemDesc'),
            requiresModel: true,
            beta: true,
            enabled: cfgMods.projectMemoryEnabled !== false && hasAi,
          },
          {
            key: 'smartCompactEnabled',
            name: t('modSmartCmpName'),
            desc: t('modSmartCmpDesc'),
            requiresModel: true,
            beta: true,
            enabled: cfgMods.smartCompactEnabled !== false && hasAi,
          },
          {
            key: 'quotaEnabled',
            name: t('modQuotaName'),
            desc: t('modQuotaDesc'),
            requiresModel: false,
            beta: false,
            enabled: cfgMods.quotaEnabled !== false && uiPrefs.quotaEnabled !== false,
          },
        ];

        const modsCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('modSecTitle') }),
            el('button', {
              type: 'button', class: 'cm-btn sm', text: t('modModelPill', { m: provLabel }),
              onclick: () => { state.settingsTab = 'models'; render(); },
            }),
          ),
          el('div', { class: 'cm-muted', text: t('modStatsLine', { chats: tot.sessions || 0, cards: tot.topics || 0 }) }),
        );

        for (const m of modDefs) {
          const reqBadge = m.requiresModel && !hasAi
            ? el('button', {
                type: 'button', class: 'cm-mod-req need', text: t('modReqNeed'),
                onclick: () => { state.settingsTab = 'models'; render(); },
              })
            : el('span', { class: 'cm-mod-req' + (m.requiresModel ? ' ok' : ''), text: m.requiresModel ? t('modReqReady') : t('modReqBuiltin') });
          modsCard.append(
            el('div', { class: 'cm-mod-item' },
              el('div', { class: 'cm-grow', style: 'display:flex;flex-direction:column;gap:4px;' },
                el('div', { class: 'cm-row' },
                  el('strong', { style: 'font-size:12.4px;', text: m.name }),
                  reqBadge,
                  m.beta ? el('span', { class: 'cm-beta-pill', text: 'BETA' }) : null,
                ),
                el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: m.desc }),
              ),
              makeSwitch(m.enabled, async (v) => {
                if (m.requiresModel && v && !hasAi) {
                  showToast(t('modNeedAiFirst'), true);
                  state.settingsTab = 'models';
                  render();
                  return;
                }
                if (state.overview?.config) {
                  state.overview.config.modules = { ...(state.overview.config.modules || {}), [m.key]: v };
                }
                await adapter.saveConfig({ modules: { [m.key]: v } });
                if (m.key === 'quotaEnabled') await adapter.saveUiPrefs({ quotaEnabled: v });
                showToast(t('saved'));
                await loadOverview(true);
              }, { 'data-module-key': m.key }),
            ),
          );
        }

        const apps = ov.desktopApps || {};
        const appCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('appsTitle') }),
            el('button', {
              type: 'button', class: 'cm-btn sm star',
              onclick: () => dismissStarPrompt({ openRepo: true, showThanks: false }),
            }, svgIcon('star'), el('span', { text: t('modStarCrossmem') + ' ↗' })),
          ),
        );
        for (const [aid, lbl] of [['antigravity', 'AntiGravity'], ['codex', 'Codex Desktop / CLI'], ['claude', 'Claude Desktop / Code'], ['opencode', 'OpenCode Desktop / CLI (Beta)'], ['kiro', 'Kiro IDE / CLI (Beta)']]) {
          const info = (apps && !Array.isArray(apps) ? apps[aid] : (Array.isArray(apps) ? apps.find((x) => x.id === aid || x.id?.startsWith(aid)) : null)) || {};
          const isConfigured = Boolean(info.mcpConfigured || info.configured);
          const isDetected = Boolean(info.detected || info.desktopDetected || info.codeHistoryAvailable || info.installed);
          appCard.append(
            el('div', { class: 'cm-prov-row' + (isConfigured ? ' active' : '') },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm' + (isConfigured ? ' ok' : (isDetected ? ' warn' : '')) }),
                el('strong', { style: 'font-size:12px;', text: lbl }),
                el('span', { class: 'cm-muted', text: isConfigured ? t('connected') : (isDetected ? t('detected') : t('notFound')) }),
              ),
              el('button', {
                type: 'button', class: 'cm-btn sm' + (isConfigured ? '' : ' primary'), text: isConfigured ? t('resync') : t('connect'),
                onclick: async () => {
                  const r = await adapter.setupIde(aid);
                  showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                  await loadOverview(true);
                },
              }),
            ),
          );
        }

        const agyInfo = (apps && !Array.isArray(apps) ? apps.antigravity : (Array.isArray(apps) ? apps.find((x) => x.id === 'antigravity') : null)) || {};
        let agyUpgradeCard = null;
        if (agyInfo.detected && !agyInfo.featuresInstalled) {
          const isWin = String(ov.platform || (typeof navigator !== 'undefined' ? `${navigator.platform || ''} ${navigator.userAgent || ''}` : '')).toLowerCase().includes('win');
          const agyInstallCmd = isWin
            ? 'irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex'
            : 'curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash';
          agyUpgradeCard = el('div', { class: 'cm-card', style: 'border-color:rgba(16,185,129,0.34);background:rgba(16,185,129,0.06);' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { style: 'font-size:12.4px;', text: `🚀 ${t('agyUpgradeTitle')}` }),
              el('span', { class: 'cm-mod-req ok', text: t('agyUpgradeBadge') }),
            ),
            el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: t('agyUpgradeDesc') }),
            el('code', {
              style: 'display:block;font-size:10.8px;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,0.32);border:1px solid var(--cm-border);overflow-x:auto;white-space:nowrap;user-select:all;',
              text: agyInstallCmd,
            }),
            el('div', { class: 'cm-row' },
              el('button', {
                type: 'button', class: 'cm-btn sm primary',
                onclick: () => copyText(agyInstallCmd, t('agyUpgradeCopied')),
              }, el('span', { text: `📋 ${t('agyUpgradeCopy')}` })),
              el('button', {
                type: 'button', class: 'cm-btn sm',
                onclick: () => openExternal('https://github.com/WiseYaroslav28/antigravity-features-v2'),
              }, el('span', { text: 'GitHub ↗' })),
            ),
          );
        }

        if (!state.kbStatus && !state.kbLoading && typeof adapter.getKbStatus === 'function') {
          state.kbLoading = true;
          Promise.resolve(adapter.getKbStatus())
            .then((r) => { state.kbStatus = r && r.ok ? r : { dirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .catch(() => { state.kbStatus = { dirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .finally(() => { state.kbLoading = false; render(); });
        }
        const refreshKb = async () => {
          if (typeof adapter.getKbStatus !== 'function') return;
          try {
            const r = await adapter.getKbStatus();
            if (r && r.ok) state.kbStatus = r;
          } catch {}
          render();
        };
        const kbSt = state.kbStatus || {};
        const kbDirs = Array.isArray(kbSt.dirs) ? kbSt.dirs : [];
        const kbDirInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbAddPh'),
          style: 'flex:1;min-width:0;',
        });
        const kbMirrorInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbMirrorPh'),
          value: String(kbSt.mirrorDir || cfg?.knowledge?.mirrorDir || '.crossmem-kb'),
          style: 'flex:1;min-width:0;',
        });
        const kbImportInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('kbImportPh'),
          style: 'flex:1;min-width:0;',
        });
        const kbCard = (typeof adapter.kbManageDir === 'function' || typeof adapter.kbMirror === 'function')
          ? el('div', { class: 'cm-card', 'data-kb-card': '1' },
              el('div', { class: 'cm-panel-head' },
                el('span', { class: 'cm-subhdr', text: t('kbTitle') }),
                el('span', { class: 'cm-host-badge', text: t('kbStats', { docs: Number(kbSt.indexedDocs || 0), chunks: Number(kbSt.indexedChunks || 0) }) }),
              ),
              el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: t('kbSub') }),
              el('div', { class: 'cm-row nowrap', style: 'margin-top:4px;' },
                kbDirInput,
                el('button', {
                  type: 'button', class: 'cm-btn sm primary', disabled: state.kbBusy,
                  text: t('kbAddBtn'),
                  onclick: async () => {
                    const dir = kbDirInput.value.trim();
                    if (!dir) return;
                    state.kbBusy = true; render();
                    try {
                      const r = await adapter.kbManageDir({ action: 'add', dir });
                      if (!r?.ok) showToast(t('errPrefix') + (r?.error || 'Error'), true);
                      else { kbDirInput.value = ''; showToast(t('saved')); }
                    } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                    finally { state.kbBusy = false; await refreshKb(); }
                  },
                }),
              ),
              kbDirs.length
                ? el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                    ...kbDirs.map((d) => el('div', { class: 'cm-prov-row' },
                      el('span', { style: 'font-size:11.2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: d.dir, text: d.dir }),
                      el('button', {
                        type: 'button', class: 'cm-btn sm', text: t('kbRemove'),
                        onclick: async () => {
                          state.kbBusy = true; render();
                          try {
                            await adapter.kbManageDir({ action: 'remove', dir: d.dir, projectKey: d.projectKey || '' });
                            showToast(t('saved'));
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); }
                        },
                      }),
                    )),
                  )
                : el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('kbEmpty') }),
              el('div', { style: 'padding-top:8px;border-top:1px solid var(--cm-border);display:flex;flex-direction:column;gap:6px;' },
                el('div', { class: 'cm-switch-row' },
                  el('div', { class: 'cm-grow' },
                    el('div', { style: 'font-weight:600;font-size:12px;', text: t('kbMirrorTitle') }),
                    el('div', { class: 'cm-muted', text: t('kbAutoMirror') }),
                  ),
                  makeSwitch(Boolean(kbSt.mirrorEnabled || cfg?.knowledge?.mirrorEnabled), async (v) => {
                    state.kbBusy = true; render();
                    try {
                      const r = await adapter.kbMirror({ targetDir: kbMirrorInput.value.trim() || '.crossmem-kb', autoMirror: v });
                      showToast(r?.ok ? t('kbMirrorDone', { n: Number(r.totalCards || 0) }) : (r?.error || 'Error'), !r?.ok);
                    } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                    finally { state.kbBusy = false; await refreshKb(); }
                  }, { 'data-pref': 'kbMirrorEnabled' }),
                ),
                el('div', { class: 'cm-row nowrap' },
                  kbMirrorInput,
                  el('button', {
                    type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                    text: t('kbMirrorNow'),
                    onclick: async () => {
                      state.kbBusy = true; render();
                      try {
                        const r = await adapter.kbMirror({ targetDir: kbMirrorInput.value.trim() || '.crossmem-kb' });
                        showToast(r?.ok ? t('kbMirrorDone', { n: Number(r.totalCards || 0) }) : (r?.error || 'Error'), !r?.ok);
                      } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                      finally { state.kbBusy = false; await refreshKb(); }
                    },
                  }),
                ),
              ),
              typeof adapter.importMemory === 'function'
                ? el('div', { style: 'padding-top:8px;border-top:1px solid var(--cm-border);display:flex;flex-direction:column;gap:6px;' },
                    el('div', { style: 'font-weight:600;font-size:12px;', text: t('kbImportTitle') }),
                    kbImportInput,
                    el('div', { class: 'cm-row' },
                      el('button', {
                        type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                        text: t('kbImportClaudeMem'),
                        onclick: async () => {
                          state.kbBusy = true; render();
                          try {
                            const r = await adapter.importMemory({ from: 'claude-mem', path: kbImportInput.value.trim() });
                            showToast(r?.ok ? t('kbImportDone', { n: Number(r.sessionsImported || 0), cards: Number(r.cardsSaved || 0) }) : (r?.error || 'Error'), !r?.ok);
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); await loadOverview(true); }
                        },
                      }),
                      el('button', {
                        type: 'button', class: 'cm-btn sm', disabled: state.kbBusy,
                        text: t('kbImportMd'),
                        onclick: async () => {
                          const pth = kbImportInput.value.trim();
                          if (!pth) return;
                          state.kbBusy = true; render();
                          try {
                            const r = await adapter.importMemory({ from: 'markdown-dir', path: pth, asCards: true });
                            showToast(r?.ok ? t('kbImportDone', { n: Number(r.indexed?.updated || r.indexed?.scanned || 0), cards: Number(r.cardsSaved || 0) }) : (r?.error || 'Error'), !r?.ok);
                          } catch (err) { showToast(t('errPrefix') + (err?.message || err), true); }
                          finally { state.kbBusy = false; await refreshKb(); await loadOverview(true); }
                        },
                      }),
                    ),
                  )
                : null,
            )
          : null;

        panel.append(
          renderProfileScopeBar(['modules']),
          modsCard,
          appCard,
          ...(kbCard ? [kbCard] : []),
          ...(agyUpgradeCard ? [agyUpgradeCard] : []),
          el('details', { class: 'cm-adv-details' },
            el('summary', { class: 'cm-adv-summary', text: `${t('enginesTitle')} ▾` }),
            el('div', { class: 'cm-eng-grid', style: 'margin-top:8px;' },
              el('div', { class: 'cm-eng-item' }, el('strong', { text: t('engOfflineTitle') }), el('div', { class: 'cm-muted', text: t('engOfflineDesc') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engFreeTitle') }), el('div', { class: 'cm-muted', text: t('engFreeDesc') })),
              el('div', { class: 'cm-eng-item warn' }, el('strong', { text: t('engCliTitle') }), el('div', { class: 'cm-muted', text: t('engCliDesc') }), el('div', { style: 'color:var(--cm-amber);font-size:10.8px;', text: t('engCliWarn') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engComboTitle') }), el('div', { class: 'cm-muted', text: t('engComboDesc') })),
            ),
          ),
        );
      }

      if (state.settingsTab === 'info') {
        // Exact 1-in-1 AntiGravity Features Info tab + Built-in Self-Diagnostics!
        if (!state.diagData && !state.diagLoading && typeof adapter.getDiagnostics === 'function') {
          void loadDiagnostics(true);
        }
        const tot = ov.database?.totals || {};
        const autoUpdOn = uiPrefs.autoUpdate !== false;
        const betaChOn = uiPrefs.updateChannel === 'beta';
        const checkedHhMm = fmtTimeHHMM(upd.checkedAt);
        const curLangObj = UI_LANGS.find((l) => l.code === state.lang) || UI_LANGS[0];

        const updCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm ' + (upd.updateAvailable ? 'warn' : 'ok') }),
              el('strong', {
                style: 'font-size:13px;',
                text: upd.updateAvailable ? t('updateAvail', { v: upd.latestVersion }) : t('upToDate'),
              }),
            ),
            el('span', { class: 'cm-ver-tag', text: verStr }),
          ),
          el('div', {
            class: 'cm-muted',
            text: `${verStr}${checkedHhMm ? ` · ${checkedHhMm}` : ''} · ${tot.sessions || 0} ${t('sessions')} · ${tot.topics || 0} ${t('topics')}`,
          }),
          el('div', {
            class: 'cm-muted',
            style: 'line-height:1.42;',
            text: (() => {
              const cleaned = String(upd.changelog || '')
                .replace(/\*\*Full Changelog\*\*:\s*https?:\/\/\S+/gi, '')
                .replace(/\*\*/g, '')
                .replace(/^#+\s*/gm, '')
                .replace(/\s+/g, ' ')
                .trim();
              return cleaned || t('whatsNewSub');
            })(),
          }),
          el('div', { style: 'display:flex;justify-content:flex-end;' },
            el('button', {
              type: 'button', class: 'cm-link-btn', style: 'color:#60a5fa;', text: t('allReleases'),
              onclick: () => openExternal(upd.releaseUrl || `${LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'}/releases`),
            }),
          ),
          el('div', { class: 'cm-row nowrap' },
            upd.updateAvailable
              ? el('button', {
                  type: 'button', class: 'cm-btn-solid-emerald cm-grow', 'data-action': 'apply-update',
                  disabled: state.updateBusy,
                  onclick: async () => {
                    if (typeof adapter.applyUpdate !== 'function') return;
                    state.updateBusy = true; render();
                    try {
                      const r = await adapter.applyUpdate(betaChOn ? 'beta' : 'stable');
                      showToast(r?.ok ? (r.message || t('saved')) : (r?.error || 'Update failed'), !r?.ok);
                      await loadOverview(true);
                    } finally { state.updateBusy = false; render(); }
                  },
                }, svgIcon('download'), el('span', { text: state.updateBusy ? t('updating') : t('updateNow', { v: upd.latestVersion }) }))
              : el('button', {
                  type: 'button', class: 'cm-btn cm-grow', 'data-action': 'check-update',
                  disabled: state.updateBusy,
                  onclick: async () => {
                    if (typeof adapter.checkUpdate !== 'function') return;
                    state.updateBusy = true; render();
                    try {
                      const r = await adapter.checkUpdate(betaChOn ? 'beta' : 'stable');
                      if (r?.ok && state.overview) state.overview.updateState = r;
                      showToast(r?.updateAvailable ? t('updateAvail', { v: r.latestVersion }) : t('upToDate'));
                    } finally { state.updateBusy = false; render(); }
                  },
                }, svgIcon('refresh'), el('span', { text: state.updateBusy ? t('updating') : t('checkUpdates') })),
            el('button', {
              type: 'button', class: 'cm-btn', 'data-action': 'reload-ui',
              onclick: async () => {
                await loadOverview(false);
                await loadChronicle(false);
                showToast(t('saved'));
              },
            }, svgIcon('power'), el('span', { text: t('reloadUi') })),
          ),
        );

        const switchCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:600;font-size:12.2px;', text: t('autoUpdateLbl') }),
              el('div', { class: 'cm-muted', text: t('autoUpdateSub') }),
            ),
            el('label', { class: 'cm-switch' },
              el('input', {
                type: 'checkbox', checked: autoUpdOn, 'data-pref': 'autoUpdate',
                onchange: async (e) => {
                  const val = Boolean(e.target.checked);
                  await adapter.saveUiPrefs({ autoUpdate: val });
                  showToast(t('saved')); await loadOverview(true);
                },
              }),
              el('span', { class: 'cm-switch-slider' }),
            ),
          ),
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { class: 'cm-row' },
                el('span', { style: 'font-weight:600;font-size:12.2px;', text: t('betaChannelLbl') }),
                el('span', { class: 'cm-beta-pill', text: 'BETA' }),
              ),
              el('div', { class: 'cm-muted', text: t('betaChannelSub') }),
            ),
            el('label', { class: 'cm-switch' },
              el('input', {
                type: 'checkbox', checked: betaChOn, 'data-pref': 'updateChannel',
                onchange: async (e) => {
                  const nextCh = e.target.checked ? 'beta' : 'stable';
                  await adapter.saveUiPrefs({ updateChannel: nextCh });
                  if (typeof adapter.checkUpdate === 'function') {
                    const r = await adapter.checkUpdate(nextCh);
                    if (r?.ok && state.overview) state.overview.updateState = r;
                  }
                  showToast(t('saved')); await loadOverview(true);
                },
              }),
              el('span', { class: 'cm-switch-slider' }),
            ),
          ),
        );

        // Built-in Self-Diagnostics card (6 checks · 1-click Fix/Restart · Anonymized Direct/GitHub Bug Report)
        const diag = state.diagData;
        const diagOverall = diag?.overall || 'ok';
        const diagBadgeTxt = state.diagLoading
          ? t('diagRunning')
          : (diagOverall === 'error' ? t('diagErr') : (diagOverall === 'warn' ? t('diagWarn') : t('diagOk')));
        const diagChecks = Array.isArray(diag?.checks) ? diag.checks : [];
        const workerReady = Boolean(diag?.reportChannels?.workerReady);

      const loadCodexHookVerify = async (force = false) => {
        if (typeof adapter.verifyCodexHooks !== 'function') return null;
        if (state.codexHookVerifyLoading) return state.codexHookVerify;
        state.codexHookVerifyLoading = true;
        render();
        try {
          const r = await adapter.verifyCodexHooks({ force });
          if (r && r.ok) state.codexHookVerify = r;
          return r;
        } catch {
          return null;
        } finally {
          state.codexHookVerifyLoading = false;
          render();
        }
      };

      const renderCodexVerificationCard = (verInput = null, cardOpts = {}) => {
        const ver = verInput || state.codexHookVerify || null;
        const stKey = ver?.state || 'awaiting_trust';
        const stateMeta = {
          not_installed: { icon: '⚪', color: 'var(--cm-muted)', cls: 'cm-info-callout' },
          awaiting_trust: { icon: '🟡', color: 'var(--cm-amber)', cls: 'cm-warn-callout' },
          trusted_unverified: { icon: '🟠', color: 'var(--cm-amber)', cls: 'cm-info-callout' },
          active_verified: { icon: '🟢', color: 'var(--cm-emerald)', cls: 'cm-info-callout' },
        }[stKey] || { icon: '🟡', color: 'var(--cm-amber)', cls: 'cm-warn-callout' };
        const stateLbl = t(`codexState_${stKey}`);
        const stateHint = t(`codexStateHint_${stKey}`);
        const countTag = ver && ver.probedLive && ver.hooksTotal > 0
          ? ` (${ver.trustedCount}/${ver.hooksTotal} trusted)`
          : '';
        return el('div', {
          class: stateMeta.cls,
          'data-codex-verify-state': stKey,
          style: `display:flex;flex-direction:column;gap:5px;padding:${cardOpts.compact ? '8px 10px' : '10px 12px'};font-size:${cardOpts.compact ? '11px' : '11.6px'};line-height:1.42;`,
        },
          el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
            el('strong', { style: `color:${stateMeta.color};font-size:${cardOpts.compact ? '11.4px' : '12px'};`, text: `${stateMeta.icon} Codex: ${stateLbl}${countTag}` }),
            typeof adapter.verifyCodexHooks === 'function'
              ? el('button', {
                  type: 'button',
                  class: 'cm-btn sm',
                  'data-action': 'verify-codex-hooks',
                  disabled: state.codexHookVerifyLoading,
                  text: state.codexHookVerifyLoading ? t('wizAutoVerifying') : `↻ ${t('wizAutoVerifyBtn')}`,
                  onclick: (e) => { e.stopPropagation(); void loadCodexHookVerify(true); },
                })
              : null,
          ),
          el('div', { style: 'color:var(--cm-fg);opacity:0.92;', text: stateHint }),
        );
      };

      const diagIdeCheck = diagChecks.find((c) => c.id === 'ide_integration');
      const diagCodexVer = state.codexHookVerify || diagIdeCheck?.codexVerification || null;
      const diagCard = el('div', { class: 'cm-card', 'data-panel': 'self-diagnostics' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              el('span', { style: `color:${diagOverall === 'error' ? 'var(--cm-danger)' : (diagOverall === 'warn' ? 'var(--cm-amber)' : 'var(--cm-emerald)')};display:inline-flex;` }, svgIcon(diagOverall === 'error' ? 'alertTriangle' : 'activity')),
              el('strong', { style: 'font-size:12.6px;', text: t('diagTitle') }),
            ),
            el('button', {
              type: 'button',
              class: `cm-diag-badge ${diagOverall}`,
              'data-action': 'diag-toggle',
              onclick: () => {
                state.diagExpanded = !state.diagExpanded;
                if (!state.diagData && !state.diagLoading) void loadDiagnostics(false);
                else render();
              },
            }, el('span', { text: diagBadgeTxt }), el('span', { text: state.diagExpanded ? '▴' : '▾' })),
          ),
          el('div', { class: 'cm-muted', text: t('diagSub') }),
          ...(state.diagExpanded && (state.hostSource === 'codex' || diagCodexVer)
            ? [renderCodexVerificationCard(diagCodexVer, { compact: true })]
            : []),
          ...(state.diagExpanded && diagChecks.length
            ? [el('div', { class: 'cm-diag-list' }, ...diagChecks.map((c) => {
                const lblKey = `diagCheck_${c.id}`;
                const chkTitle = t(lblKey) !== lblKey ? t(lblKey) : c.id;
                return el('div', { class: 'cm-diag-item', 'data-diag-check': c.id, 'data-diag-status': c.status },
                  el('span', { class: `cm-diag-dot ${c.status || 'ok'}` }),
                  el('div', { class: 'cm-grow', style: 'min-width:0;' },
                    el('div', { style: 'font-weight:600;font-size:11.6px;', text: chkTitle }),
                    el('div', { class: 'cm-muted', style: 'font-size:11px;word-break:break-word;', text: c.summary || '' }),
                    c.detail && c.status !== 'ok'
                      ? el('div', { class: 'cm-muted', style: 'font-size:10.4px;opacity:0.8;word-break:break-word;', text: c.detail })
                      : null,
                  ),
                );
              }))]
            : []),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn sm', 'data-action': 'diag-run',
              disabled: state.diagLoading,
              onclick: () => { state.diagExpanded = true; void loadDiagnostics(false); },
            }, svgIcon('refresh'), el('span', { text: state.diagLoading ? t('diagRunning') : t('diagRunBtn') })),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (diagOverall === 'error' ? ' primary' : ''), 'data-action': 'diag-repair',
              disabled: state.diagRepairing,
              onclick: () => { state.diagExpanded = true; void runDiagnosticsRepair(); },
            }, svgIcon('wrench'), el('span', { text: state.diagRepairing ? t('diagRepairing') : t('diagRepairBtn') })),
            el('button', {
              type: 'button', class: 'cm-btn sm', 'data-action': 'diag-report-toggle',
              onclick: async () => {
                state.diagReportOpen = !state.diagReportOpen;
                state.diagSendResult = null;
                if (state.diagReportOpen) {
                  if (!state.diagData) await loadDiagnostics(false);
                  await prepareBugReportBundle();
                }
                render();
              },
            }, svgIcon('send'), el('span', { text: t('diagReportBtn') })),
          ),
          ...(state.diagReportOpen
            ? [el('div', { class: 'cm-drawer-box', 'data-panel': 'diag-report-box' },
                el('div', { class: 'cm-muted', style: 'font-size:11px;color:var(--cm-emerald);', text: `🔒 ${t('diagReportPrivacy')}` }),
                el('input', {
                  type: 'text',
                  class: 'cm-input',
                  placeholder: t('diagNotePh'),
                  value: state.diagNote,
                  oninput: (e) => { state.diagNote = e.target.value; },
                }),
                state.diagReportBundle?.markdown
                  ? el('div', { class: 'cm-diag-preview', text: state.diagReportBundle.markdown })
                  : null,
                el('div', { class: 'cm-row' },
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm primary',
                    'data-action': 'diag-send-direct',
                    disabled: state.diagSending,
                    title: workerReady ? '' : t('diagWorkerNotReady'),
                    onclick: async () => {
                      if (typeof adapter.submitBugReport !== 'function') {
                        showToast(t('diagWorkerNotReady'), true);
                        return;
                      }
                      state.diagSending = true;
                      state.diagSendResult = null;
                      render();
                      try {
                        const r = await adapter.submitBugReport({
                          diagnostics: state.diagData || undefined,
                          hostSource: state.hostSource || opts.hostSource || 'webui',
                          userNote: state.diagNote || '',
                        });
                        state.diagSendResult = r;
                        if (r?.ok) {
                          showToast(t('diagSentOk', { id: r.reportId || 'ok' }));
                        } else if (r?.notConfigured) {
                          showToast(t('diagWorkerNotReady'), true);
                        } else {
                          showToast(t('errPrefix') + (r?.error || 'Error'), true);
                        }
                      } catch (err) {
                        showToast(t('errPrefix') + (err?.message || err), true);
                      } finally {
                        state.diagSending = false;
                        render();
                      }
                    },
                  }, svgIcon('send'), el('span', { text: state.diagSending ? t('diagSending') : t('diagSendDirect') })),
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm',
                    'data-action': 'diag-open-github',
                    onclick: async () => {
                      const b = await prepareBugReportBundle();
                      if (b?.markdown) copyText(b.markdown, t('diagReportCopied'));
                      if (b?.githubIssueUrl) openExternal(b.githubIssueUrl);
                    },
                  }, el('span', { text: t('diagOpenGithub') })),
                  el('button', {
                    type: 'button',
                    class: 'cm-btn sm',
                    'data-action': 'diag-copy-report',
                    onclick: async () => {
                      const b = await prepareBugReportBundle();
                      if (b?.markdown) copyText(b.markdown, t('diagReportCopied'));
                    },
                  }, el('span', { text: t('diagCopyReport') })),
                ),
                state.diagSendResult?.ok
                  ? el('div', { style: 'font-size:11.2px;color:var(--cm-emerald);', text: `✓ ${t('diagSentOk', { id: state.diagSendResult.reportId || '' })}${state.diagSendResult.issueUrl ? ' · ' + state.diagSendResult.issueUrl : ''}` })
                  : (state.diagSendResult?.notConfigured
                    ? el('div', { class: 'cm-muted', style: 'font-size:11px;color:var(--cm-amber);', text: t('diagWorkerNotReady') })
                    : null),
              )]
            : []),
        );

        panel.append(
          updCard,
          switchCard,
          diagCard,
          el('div', { class: 'cm-info-cta-grid' },
            el('button', {
              type: 'button', class: 'cm-btn primary', 'data-action': 'open-wizard',
              onclick: () => { state.wizardStep = 1; state.wizardDone = false; state.closeTabBlocked = false; state.view = 'wizard'; render(); },
            }, el('span', { text: `🚀 ${t('wizOpenBtn')}` })),
            el('button', {
              type: 'button', class: 'cm-btn', 'data-action': 'open-chat-settings',
              onclick: () => { state.chatSetStep = 1; state.chatSetDone = false; state.chatSetWantProject = false; state.closeTabBlocked = false; state.view = 'chat-settings'; render(); void loadChronicle(true); },
            }, el('span', { text: `💬 ${t('chatSetOpenBtn')}` })),
          ),
          el('button', {
            type: 'button',
            class: 'cm-wrapped-btn',
            'data-action': 'open-wrapped',
            onclick: () => openWrappedPage(),
          },
            el('span', { class: 'cm-wrapped-left' },
              el('span', { class: 'cm-wrapped-ico', text: '✨' }),
              el('span', { class: 'cm-wrapped-txt' },
                el('span', { class: 'cm-wrapped-title', text: t('wrappedBtn', { y: new Date().getFullYear() }) }),
                el('span', { class: 'cm-wrapped-sub', text: t('wrappedSub') }),
              ),
            ),
            el('span', { style: 'font-size:13px;opacity:0.8;flex-shrink:0;', text: '↗' }),
          ),
          el('div', { class: 'cm-info-cta-grid' },
            el('button', {
              type: 'button', class: 'cm-btn star',
              onclick: () => dismissStarPrompt({ openRepo: true, showThanks: false }),
            }, svgIcon('star'), el('span', { text: t('starBtn') })),
            el('button', {
              type: 'button', class: 'cm-btn donate',
              onclick: () => { state.showSupportBox = !state.showSupportBox; render(); },
            }, svgIcon('heart'), el('span', { text: t('donateBtn') })),
          ),
          ...(state.showSupportBox
            ? [el('div', { class: 'cm-card support-card', 'data-panel': 'support-box' },
                el('div', { class: 'cm-row' }, svgIcon('heart'), el('strong', { text: t('supportTitle') })),
                el('div', { class: 'cm-row' },
                  el('button', { type: 'button', class: 'cm-btn sm donate', text: t('tributeWeb'), onclick: () => openExternal(LINKS.tributeWeb || 'https://web.tribute.tg/d/SGR') }),
                  el('button', { type: 'button', class: 'cm-btn sm donate', text: t('tributeTg'), onclick: () => openExternal(LINKS.tributeTg || 'https://t.me/tribute/app?startapp=dSGR') }),
                ),
                LINKS.cryptoEth
                  ? el('div', { class: 'cm-row' },
                      el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:10.8px;', text: `${t('cryptoLbl')}: ${LINKS.cryptoEth}` }),
                      el('button', { type: 'button', class: 'cm-btn sm', text: t('copyAddr'), onclick: () => copyText(LINKS.cryptoEth, t('addrCopied')) }),
                    )
                  : null,
              )]
            : []),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-whats-new',
            onclick: () => { state.showWhatsNew = true; render(); },
          },
            el('span', { class: 'cm-row' }, el('span', { style: 'color:var(--cm-emerald);display:inline-flex;' }, svgIcon('sparkle')), el('span', { text: t('whatsNewTitle') })),
            el('span', { class: 'cm-new-pill', text: 'NEW' }),
          ),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-guide',
            onclick: () => openExternal(guideUrlForLang(state.lang)),
          },
            el('span', { class: 'cm-row' }, svgIcon('book'), el('span', { text: t('guideBtn') })),
            el('span', { class: 'cm-muted', text: '↗' }),
          ),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-tour',
            onclick: () => { state.showTour = true; state.tourStep = 0; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('compass'), el('span', { text: t('tourBtn') })),
            el('span', { class: 'cm-kbd-pill', text: t('tourStepsBadge') }),
          ),
          el('button', {
            type: 'button', class: 'cm-info-link-row', 'data-action': 'info-lang-toggle',
            onclick: () => { state.showInfoLangGrid = !state.showInfoLangGrid; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('globe'), el('span', { text: t('uiLangLbl') })),
            el('span', { class: 'cm-muted', text: `${curLangObj.short} ▾` }),
          ),
          ...(state.showInfoLangGrid
            ? [el('div', { class: 'cm-lang-grid' }, ...UI_LANGS.map((l) => el('button', {
                type: 'button',
                class: 'cm-lang-opt' + (l.code === state.lang ? ' active' : ''),
                onclick: () => { setLang(l.code); state.showInfoLangGrid = false; render(); },
              },
                el('span', { class: 'cm-row' }, el('span', { class: 'cm-lang-code-tag', text: l.short }), el('span', { text: l.native })),
                l.code === state.lang ? el('span', { text: '✓' }) : null,
              )))]
            : []),
          el('button', {
            type: 'button', class: 'cm-info-link-row',
            onclick: () => openExternal(`${LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'}/issues`),
          },
            el('span', { class: 'cm-row' }, svgIcon('chat'), el('span', { text: t('feedbackLbl') })),
            el('span', { class: 'cm-muted', text: '↗' }),
          ),
          el('div', { class: 'cm-uninstall-foot' },
            el('button', {
              type: 'button', class: 'cm-uninstall-link', 'data-action': 'info-uninstall-toggle',
              onclick: () => { state.showUninstallConfirm = !state.showUninstallConfirm; render(); },
            }, svgIcon('trash'), el('span', { text: t('uninstallBtn') })),
            state.showUninstallConfirm
              ? (() => {
                  const hostMeta = getCurrentHostUninstallMeta();
                  const curScope = hostMeta && state.uninstallScope === 'ide' ? 'ide' : 'all';
                  const warnMsg = curScope === 'ide' && hostMeta
                    ? t('uninstallWarnIde', { ide: hostMeta.label })
                    : t('uninstallWarn');
                  const cmdText = getUninstallCommand(curScope);
                  return el('div', { class: 'cm-uninstall-box', 'data-panel': 'uninstall-confirm' },
                    hostMeta
                      ? el('div', { class: 'cm-seg-group' },
                          el('button', {
                            type: 'button',
                            class: 'cm-seg-btn' + (curScope === 'ide' ? ' active' : ''),
                            'data-uninstall-scope': 'ide',
                            text: t('uninstallScopeIde', { ide: hostMeta.label }),
                            onclick: () => { state.uninstallScope = 'ide'; render(); },
                          }),
                          el('button', {
                            type: 'button',
                            class: 'cm-seg-btn' + (curScope === 'all' ? ' active' : ''),
                            'data-uninstall-scope': 'all',
                            text: t('uninstallScopeAll'),
                            onclick: () => { state.uninstallScope = 'all'; render(); },
                          }),
                        )
                      : null,
                    el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: warnMsg }),
                    el('div', { class: 'cm-uninstall-cmd', text: cmdText }),
                    el('div', { class: 'cm-row' },
                      el('button', {
                        type: 'button', class: 'cm-btn sm', 'data-action': 'copy-uninstall-cmd',
                        onclick: () => copyText(cmdText, t('uninstallCopied')),
                      }, el('span', { text: t('uninstallCopyCmd') })),
                      el('button', {
                        type: 'button', class: 'cm-btn sm',
                        onclick: () => { state.showUninstallConfirm = false; render(); },
                      }, el('span', { text: t('cancel') })),
                    ),
                  );
                })()
              : null,
          ),
        );
      }

      return panel;
    }

    function emitHeaderSnapshot() {
      if (typeof opts.onStateSync !== 'function') return;
      const ov = state.overview || {};
      const ch = state.chronicle || {};
      const cfgCh = ov.config?.chronicle || {};
      const provMode = String(cfgCh.provider || ov.provider?.mode || 'off');
      const recEnabled = cfgCh.recordEnabled !== false;
      const injMode = String(cfgCh.injectMode || 'on_demand');
      const counts = ch.counts || {};
      const focusCount = Number(counts.plane1 || 0);
      const activePk = String(ch.activeProjectKey || ch.filterProjectKey || state.projectKey || 'global-unassigned');
      const isProjectless = Boolean(ch.memoryPolicy?.isProjectless || activePk === 'global-unassigned');
      const projLabel = isProjectless
        ? t('standaloneChat')
        : String(ch.filterProjectLabel || ch.activeProjectLabel || ov.activeSession?.projectLabel || activePk);
      const chrModeCls = (provMode === 'off' || !recEnabled)
        ? 'mode-pause'
        : (injMode === 'on_demand' ? 'mode-rec' : '');
      const ctx = ov.contextUsage || { available: true, percent: 0, tokensUsed: 0, contextLimit: 258400 };
      const ctxPct = Math.max(0, Math.min(99, Number(ctx.percent || 0)));
      const ctxTip = t('ctxTooltip', {
        pct: ctxPct,
        used: fmtCompactCount(ctx.tokensUsed || 0),
        lim: fmtCompactCount(ctx.contextLimit || 258400),
      });
      const uiPrefs = ov.uiPrefs || ov.config?.ui || {};
      const modPrefs = ov.modules || ov.config?.modules || {};
      try {
        opts.onStateSync({
          view: state.view,
          settingsTab: state.settingsTab,
          lang: state.lang,
          secondaryLang: state.secondaryLang,
          langs: UI_LANGS,
          focusCount,
          sessionUid: state.sessionUid || ov.activeSession?.sessionUid || '',
          ctxPct,
          ctxTokensUsed: Number(ctx.tokensUsed || 0),
          ctxLimit: Number(ctx.contextLimit || 258400),
          ctxTooltip: ctxTip,
          projLabel,
          isProjectless,
          chrModeCls,
          chronicleBusy: Boolean(state.extractBusy || ov.chronicleBusy),
          lastHookInjectionTs: Number(ov.lastHookInjection?.ts || ch.lastHookInjection?.ts || 0),
          hasUpdate: Boolean(ov.updateState?.updateAvailable),
          diagOverall: String(state.diagData?.overall || 'ok'),
          diagErrorCount: Number(state.diagData?.summary?.error || 0),
          codexTrustPending: Boolean(getActiveCodexTrustBannerInfo()),
          codexTrustState: String(getActiveCodexTrustBannerInfo()?.state || ''),
          codexTrustTip: t('codexBannerTopbarTip'),
          version: ov.version || '',
          activeTitle: ov.activeSession?.title || '',
          isNewEmptyChat: Boolean(ov.activeSession?.isNewEmptyChat),
          switchingChat: Boolean(state.switchingChat),
          chronicleLoading: Boolean(state.chronicleLoading || !state.chronicle),
          hasChronicle: Boolean(state.chronicle),
          uiPrefs: {
            ctxEnabled: uiPrefs.ctxEnabled !== false,
            ctxTopbarIndicator: uiPrefs.ctxTopbarIndicator !== false,
            ctxAutoAlert: uiPrefs.ctxAutoAlert !== false,
            ctxAlertThreshold: Number(uiPrefs.ctxAlertThreshold || 80),
            chatWidth: String(uiPrefs.chatWidth || 'default'),
            bookmarksEnabled: uiPrefs.bookmarksEnabled !== false,
            quotaEnabled: uiPrefs.quotaEnabled !== false,
            showLangPill: Boolean(uiPrefs.showLangPill),
            overlayEnabled: uiPrefs.overlayEnabled !== false,
          },
          modules: {
            smartSearch: modPrefs.smartSearch !== false,
            projectMemoryEnabled: modPrefs.projectMemoryEnabled !== false,
            smartCompactEnabled: modPrefs.smartCompactEnabled !== false,
            quotaEnabled: modPrefs.quotaEnabled !== false,
          },
          labels: {
            navSearch: t('navSearch'),
            navMemory: t('navMemory'),
            navSettings: t('navSettings'),
            langMenuTitle: t('langMenuTitle'),
            starToastTitle: t('starToastTitle'),
            starToastBody: t('starToastBody'),
            starCta: t('starCta'),
            starAlready: t('starAlready'),
            ctxAlertTitle: t('ctxAlertTitle'),
            ctxAlertBody: t('ctxAlertBody'),
            ctxAlertCompact: t('ctxAlertCompact'),
            ctxAlertDismiss: t('ctxAlertDismiss'),
          },
          starPromptDue: Boolean(state.showStarPrompt && !state.showWhatsNew),
        });
      } catch {}
    }

    function renderStarPromptToast() {
      if (opts.hideTopbar || !state.showStarPrompt || state.showWhatsNew) return null;
      return el('div', { class: 'cm-star-toast', role: 'dialog', 'aria-label': t('starToastTitle'), 'data-cm-star-toast': '1' },
        el('div', { class: 'cm-star-toast-head' },
          el('span', { class: 'cm-star-toast-title' },
            el('span', { style: 'color:#fbbf24;display:inline-flex;' }, svgIcon('star')),
            el('span', { text: t('starToastTitle') }),
          ),
          el('button', {
            type: 'button',
            class: 'cm-star-toast-x',
            'aria-label': 'Close',
            text: '✕',
            onclick: () => dismissStarPrompt({ openRepo: false, showThanks: false }),
          }),
        ),
        el('div', { class: 'cm-star-toast-body', text: t('starToastBody') }),
        el('div', { class: 'cm-star-toast-actions' },
          el('button', {
            type: 'button',
            class: 'cm-btn sm star',
            onclick: () => dismissStarPrompt({ openRepo: true, showThanks: true }),
          }, svgIcon('star'), el('span', { text: t('starCta') })),
          el('button', {
            type: 'button',
            class: 'cm-btn sm',
            text: `✓ ${t('starAlready')}`,
            onclick: () => dismissStarPrompt({ openRepo: false, showThanks: true }),
          }),
        ),
      );
    }

    function renderWizardView() {
      const ov = state.overview || {};
      const cfg = ov.config || {};
      const apps = ov.desktopApps || {};
      const getAppInfo = (aid) => (
        apps && !Array.isArray(apps)
          ? apps[aid]
          : (Array.isArray(apps) ? apps.find((x) => x.id === aid || String(x.id || '').startsWith(aid)) : null)
      ) || {};

      const ideCatalog = [
        { key: 'agy', appKey: 'antigravity', label: 'AntiGravity' },
        { key: 'codex', appKey: 'codex', label: 'Codex' },
        { key: 'opencode', appKey: 'opencode', label: 'OpenCode' },
        { key: 'claude', appKey: 'claude', label: 'Claude Code' },
        { key: 'kiro', appKey: 'kiro', label: 'Kiro' },
      ].map((item) => {
        const info = getAppInfo(item.appKey);
        const connected = Boolean(info.mcpConfigured || info.configured);
        const detected = Boolean(connected || info.detected || info.desktopDetected || info.codeHistoryAvailable || info.installed);
        return { ...item, connected, detected };
      });
      const visibleIdes = ideCatalog.filter((x) => x.detected);
      const activeIdesForLabel = visibleIdes.length ? visibleIdes : ideCatalog.slice(0, 3);
      const targetIde = ['all', 'agy', 'codex', 'opencode', 'claude', 'kiro'].includes(state.wizardTargetIde)
        ? state.wizardTargetIde
        : 'all';
      const targetIdeObj = ideCatalog.find((x) => x.key === targetIde) || null;
      const targetScopeSummary = targetIde === 'all'
        ? t('wizScopeSummaryAll', { ides: activeIdesForLabel.map((x) => x.label).join(' · ') })
        : t('wizScopeOnly', { ide: targetIdeObj ? targetIdeObj.label : targetIde.toUpperCase() });

      const profOverride = (targetIde !== 'all' && cfg.profiles && cfg.profiles[targetIde]) ? cfg.profiles[targetIde] : null;
      const uiPrefs = { ...(cfg.ui || {}), ...(ov.uiPrefs || {}), ...(profOverride?.ui || {}) };
      const effChronicle = {
        ...(cfg.chronicle || {}),
        ...(profOverride?.chronicle || {}),
        routing: { ...(cfg.chronicle?.routing || {}), ...(profOverride?.chronicle?.routing || {}) },
      };
      const effSearch = { ...(cfg.search || {}), ...(profOverride?.search || {}) };

      const agyInstalled = Boolean(getAppInfo('antigravity')?.featuresInstalled || state.hostSource === 'agy');
      const totalSteps = 6;
      const step = Math.max(1, Math.min(totalSteps, Number(state.wizardStep || 1)));
      const savedKeys = Array.isArray(ov.keys) ? ov.keys : [];
      const keyCount = savedKeys.length;
      const cliToolsMap = (ov.cliTools && typeof ov.cliTools === 'object') ? ov.cliTools : {};
      const cliDefs = [
        { id: 'agy', label: 'AntiGravity CLI (agy)' },
        { id: 'codex', label: 'Codex CLI' },
        { id: 'claude', label: 'Claude CLI' },
        { id: 'gemini', label: 'Gemini CLI' },
      ];
      const installedClis = cliDefs.filter((c) => cliToolsMap[c.id]?.installed);
      const enabledClis = Array.isArray(effChronicle.routing?.cliEnabled)
        ? effChronicle.routing.cliEnabled.filter((id) => cliToolsMap[id]?.installed)
        : [];
      const overlayOn = uiPrefs.overlayEnabled !== false;
      const vecOn = Boolean(effSearch.vectorEnabled);
      const vecModel = String(effSearch.vectorModel || 'e5-small');
      const vecSt = ov.vectorStatus || { phase: 'idle', indexedDocs: 0 };
      if (vecSt.busy) ensureVectorPolling();

      const pushNodes = (parent, ...nodes) => {
        for (const n of nodes) {
          if (n !== null && n !== undefined && n !== false) parent.append(n);
        }
      };

      const makeWizOption = ({ active, title, sub, badge, badgeCls = 'ok', onclick }) => el('button', {
        type: 'button',
        class: 'cm-wiz-opt' + (active ? ' active' : ''),
        'aria-pressed': String(Boolean(active)),
        onclick,
      },
        el('span', { class: 'cm-wiz-radio', 'aria-hidden': 'true' }),
        el('span', { class: 'cm-wiz-opt-body' },
          el('span', { class: 'cm-wiz-opt-title' },
            el('span', { text: title }),
            badge ? el('span', { class: `cm-mod-req ${badgeCls}`, text: badge }) : null,
          ),
          sub ? el('span', { class: 'cm-wiz-opt-sub', text: sub }) : null,
        ),
      );

      const fmtAddedDate = (ts) => {
        if (!ts || !Number.isFinite(Number(ts))) return '';
        try {
          return new Date(Number(ts)).toLocaleDateString(state.lang || undefined, { day: 'numeric', month: 'short' });
        } catch {
          return '';
        }
      };

      const runGeminiKeyTest = async (keyId) => {
        if (!keyId || typeof adapter.testProvider !== 'function') return;
        state.wizardKeyTests[keyId] = { busy: true, ok: null, msg: t('wizS2Testing') };
        render();
        try {
          const r = await adapter.testProvider({ provider: 'byok-gemini', keyId });
          if (r?.ok) {
            state.wizardKeyTests[keyId] = { busy: false, ok: true, msg: `✓ ${t('wizS2TestOk', { ms: Number(r.elapsedMs || 0) })}` };
          } else if (r?.code === 'AUTH_ERROR') {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${t('wizS2TestAuthErr')}` };
          } else if (r?.code === 'RATE_LIMITED' || r?.code === 'QUOTA_EXHAUSTED') {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, warn: true, msg: `⚠ ${t('wizS2TestQuotaErr')}` };
          } else {
            state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Failed').slice(0, 90)}` };
          }
        } catch (err) {
          state.wizardKeyTests[keyId] = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 90)}` };
        }
        render();
      };

      const runCliTest = async (cid) => {
        if (!cid || typeof adapter.testProvider !== 'function') return;
        state.wizardCliTests[cid] = { busy: true, ok: null, msg: t('wizS2Testing') };
        render();
        try {
          const r = await adapter.testProvider({ provider: `cli:${cid}` });
          if (r?.ok) {
            state.wizardCliTests[cid] = { busy: false, ok: true, msg: `✓ ${t('wizS2TestOk', { ms: Number(r.elapsedMs || 0) })}` };
          } else {
            state.wizardCliTests[cid] = { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Failed').slice(0, 100)}` };
          }
        } catch (err) {
          state.wizardCliTests[cid] = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 100)}` };
        }
        render();
      };

      const finishWizard = async (goChronicle = false) => {
        try { await adapter.saveUiPrefs({ wizardCompleted: true }); } catch {}
        if (state.overview?.uiPrefs) state.overview.uiPrefs.wizardCompleted = true;
        if (state.overview?.config?.ui) state.overview.config.ui.wizardCompleted = true;
        if (goChronicle || !opts.standaloneBrowser) {
          state.wizardDone = false;
          state.view = 'chronicle';
          render();
          void loadChronicle(true);
        } else {
          state.wizardDone = true;
          state.closeTabBlocked = false;
          render();
        }
      };

      const shortEngineTagForIde = (ideKey) => {
        const pCh = (cfg.profiles && cfg.profiles[ideKey]?.chronicle) || cfg.chronicle || {};
        const pRout = pCh.routing || {};
        if (pRout.enabled && Array.isArray(pRout.cliEnabled) && pRout.cliEnabled.length) {
          return pRout.cliEnabled.map((x) => x.toUpperCase()).join('+');
        }
        const pm = String(pCh.provider || 'off');
        if (pm === 'byok-gemini') return 'Gemini';
        if (pm === 'ollama') return 'Ollama';
        if (pm === 'off') return t('wizBasicShort');
        return pm;
      };

      const renderTargetScopeStrip = () => {
        const strip = el('div', { class: 'cm-scope-strip', 'data-wizard-scope': targetIde });
        const pills = el('div', { class: 'cm-pills', style: 'gap:5px;' });
        pills.append(
          el('button', {
            type: 'button',
            class: 'cm-pill' + (targetIde === 'all' ? ' on' : ''),
            'data-target-ide': 'all',
            text: `✦ ${t('wizScopeAll')}`,
            onclick: () => { state.wizardTargetIde = 'all'; render(); },
          }),
        );
        for (const ide of activeIdesForLabel) {
          pills.append(
            el('button', {
              type: 'button',
              class: 'cm-pill' + (targetIde === ide.key ? ' on' : ''),
              'data-target-ide': ide.key,
              text: `${ide.label} · ${shortEngineTagForIde(ide.key)}`,
              onclick: () => { state.wizardTargetIde = ide.key; render(); },
            }),
          );
        }
        pushNodes(strip,
          el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
            el('span', { style: 'font-size:11.4px;font-weight:700;color:var(--cm-fg);', text: t('wizScopeApplyLbl') }),
            el('span', { class: 'cm-muted', style: 'font-size:11px;', text: targetScopeSummary }),
          ),
          pills,
          el('div', { class: 'cm-muted', style: 'font-size:10.8px;line-height:1.4;', text: t('wizScopeNoRestartHint') }),
        );
        return strip;
      };

      const loadWizCodexVerify = async (force = false) => {
        if (typeof adapter.verifyCodexHooks !== 'function') return null;
        if (state.codexHookVerifyLoading) return state.codexHookVerify;
        state.codexHookVerifyLoading = true;
        render();
        try {
          const r = await adapter.verifyCodexHooks({ force });
          if (r && r.ok) state.codexHookVerify = r;
          return r;
        } catch {
          return null;
        } finally {
          state.codexHookVerifyLoading = false;
          render();
        }
      };

      const renderWizCodexVerifyCard = (compact = false) => {
        const ver = state.codexHookVerify || null;
        const stKey = ver?.state || (String(effChronicle.injectMode || 'on_demand') === 'on_demand' ? 'not_installed' : 'awaiting_trust');
        const stateMeta = {
          not_installed: { icon: '⚪', color: 'var(--cm-muted)', cls: 'cm-info-callout' },
          awaiting_trust: { icon: '🟡', color: 'var(--cm-amber)', cls: 'cm-warn-callout' },
          trusted_unverified: { icon: '🟠', color: 'var(--cm-amber)', cls: 'cm-info-callout' },
          active_verified: { icon: '🟢', color: 'var(--cm-emerald)', cls: 'cm-info-callout' },
        }[stKey] || { icon: '🟡', color: 'var(--cm-amber)', cls: 'cm-warn-callout' };
        const countTag = ver && ver.probedLive && ver.hooksTotal > 0
          ? ` (${ver.trustedCount}/${ver.hooksTotal} trusted)`
          : '';
        return el('div', {
          class: stateMeta.cls,
          'data-wiz-codex-perm': '1',
          'data-codex-verify-state': stKey,
          style: `display:flex;flex-direction:column;gap:5px;padding:${compact ? '8px 10px' : '10px 12px'};font-size:${compact ? '11.2px' : '11.8px'};line-height:1.45;`,
        },
          el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
            el('strong', { style: `color:${stateMeta.color};font-size:${compact ? '11.6px' : '12.2px'};`, text: `${stateMeta.icon} Codex: ${t(`codexState_${stKey}`)}${countTag}` }),
            typeof adapter.verifyCodexHooks === 'function'
              ? el('button', {
                  type: 'button',
                  class: 'cm-btn sm',
                  'data-action': 'verify-codex-hooks',
                  disabled: state.codexHookVerifyLoading,
                  text: state.codexHookVerifyLoading ? t('wizAutoVerifying') : `↻ ${t('wizAutoVerifyBtn')}`,
                  onclick: () => void loadWizCodexVerify(true),
                })
              : null,
          ),
          el('div', { text: t(`codexStateHint_${stKey}`) }),
        );
      };

      const buildWizardPermissionsBox = () => {
        const agyDet = Boolean(getAppInfo('antigravity').detected);
        const codexDet = Boolean(getAppInfo('codex').detected || getAppInfo('codex').desktopDetected);
        const ocDet = Boolean(getAppInfo('opencode').detected);
        const claudeDet = Boolean(getAppInfo('claude').detected || getAppInfo('claude').codeHistoryAvailable);
        const kiroDet = Boolean(getAppInfo('kiro').detected);
        const inScope = (k) => targetIde === 'all' || targetIde === k;
        const showCodex = codexDet && inScope('codex');
        const mcpOnceNames = [];
        if (claudeDet && inScope('claude')) mcpOnceNames.push('Claude');
        if (kiroDet && inScope('kiro')) mcpOnceNames.push('Kiro');
        const autoReadyNames = [];
        if (agyDet && inScope('agy')) autoReadyNames.push('AntiGravity');
        if (ocDet && inScope('opencode')) autoReadyNames.push('OpenCode');
        if (!showCodex && !mcpOnceNames.length && !autoReadyNames.length) return null;

        const box = el('div', {
          'data-wiz-permissions': '1',
          style: 'display:flex;flex-direction:column;gap:8px;padding:11px 13px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:11.8px;line-height:1.45;color:var(--cm-fg);',
        },
          el('strong', { style: 'font-size:12.4px;color:var(--cm-fg);', text: `🔐 ${t('wizPermTitle')}` }),
        );
        if (showCodex) {
          box.append(renderWizCodexVerifyCard(true));
        }
        if (mcpOnceNames.length) {
          box.append(
            el('div', { style: 'font-size:11.5px;color:var(--cm-muted);' },
              el('strong', { style: 'color:var(--cm-fg);', text: `${mcpOnceNames.join(' / ')}: ` }),
              el('span', { text: t('wizPermMcpAllowOnce') }),
            ),
          );
        }
        if (autoReadyNames.length) {
          box.append(
            el('div', { style: 'font-size:11.5px;color:var(--cm-emerald);' },
              el('span', { text: `✓ ${autoReadyNames.join(' · ')}: ${t('wizPermAutoReady')}` }),
            ),
          );
        }
        return box;
      };

      const wrap = el('div', { class: 'cm-card', 'data-view': 'wizard', style: 'max-width:640px;margin:0 auto;padding:15px 17px;gap:12px;' });

      if (state.wizardDone) {
        const agyApp = getAppInfo('antigravity');
        const codexApp = getAppInfo('codex');
        const opencodeApp = getAppInfo('opencode');
        const claudeApp = getAppInfo('claude');
        const kiroApp = getAppInfo('kiro');
        const isWin = String(ov.platform || (typeof navigator !== 'undefined' ? `${navigator.platform || ''} ${navigator.userAgent || ''}` : '')).toLowerCase().includes('win');
        const agyInstallCmd = isWin
          ? 'irm https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1 | iex'
          : 'curl -fsSL https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh | bash';

        const ideRows = [];
        if (agyApp.detected) {
          ideRows.push({
            key: 'agy',
            node: el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
              el('div', { text: agyApp.featuresInstalled ? `• AntiGravity: ${t('wizDoneAgyReady')}` : `• AntiGravity: ${t('wizDoneAgyNeed')}` }),
              !agyApp.featuresInstalled
                ? el('div', { class: 'cm-row', style: 'gap:6px;padding-left:10px;' },
                    el('code', { style: 'font-size:10.6px;padding:4px 7px;border-radius:6px;background:rgba(0,0,0,0.3);border:1px solid var(--cm-border);overflow-x:auto;white-space:nowrap;max-width:420px;', text: agyInstallCmd }),
                    el('button', { type: 'button', class: 'cm-btn sm', text: t('copyAddr'), onclick: () => copyText(agyInstallCmd, t('agyUpgradeCopied')) }),
                  )
                : null,
            ),
          });
        }
        if (codexApp.detected || codexApp.desktopDetected) {
          ideRows.push({ key: 'codex', node: el('div', { text: `• Codex Desktop: ${t('wizDoneCodexHint')}` }) });
        }
        if (opencodeApp.detected) {
          ideRows.push({ key: 'opencode', node: el('div', { text: `• OpenCode Desktop: ${t('wizDoneOpencodeHint')}` }) });
        }
        if (claudeApp.detected || claudeApp.codeHistoryAvailable) {
          ideRows.push({ key: 'claude', node: el('div', { text: `• Claude Code: ${t('wizDoneClaudeHint')}` }) });
        }
        if (kiroApp.detected) {
          ideRows.push({ key: 'kiro', node: el('div', { text: `• Kiro: ${t('wizDoneKiroHint')}` }) });
        }
        const launchedHost = String(state.hostSource || opts.hostSource || '').toLowerCase();
        if (launchedHost) {
          ideRows.sort((a, b) => (a.key === launchedHost ? -1 : (b.key === launchedHost ? 1 : 0)));
        }

        const nextStepsBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px;padding:12px 13px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12px;line-height:1.48;color:var(--cm-fg);' });
        if (overlayOn) {
          pushNodes(nextStepsBox,
            el('strong', { style: 'font-size:12.6px;color:var(--cm-emerald);', text: t('wizDoneFullTitle') }),
            ...ideRows.map((r) => r.node),
            el('div', { class: 'cm-muted', style: 'padding-top:6px;border-top:1px solid var(--cm-border);font-size:11.4px;', text: `• ${t('wizSumChatCmd')}` }),
          );
        } else {
          pushNodes(nextStepsBox,
            el('strong', { style: 'font-size:12.6px;color:var(--cm-emerald);', text: t('wizDoneMinTitle') }),
            el('div', { text: `• ${t('wizDoneMinBody')}` }),
            el('div', { text: `• ${t('wizSumChatCmd')}` }),
            el('div', { text: `• ${t('wizSumBrowser')}` }),
          );
        }

        pushNodes(wrap,
          el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding:6px 0;' },
            el('strong', { style: 'font-size:17px;color:var(--cm-emerald);', text: `✓ ${t('wizDoneThankYou')}` }),
            el('div', { class: 'cm-muted', style: 'font-size:12.4px;line-height:1.48;', text: t('wizDoneCanClose') }),
          ),
          buildWizardPermissionsBox(),
          nextStepsBox,
          state.closeTabBlocked
            ? el('div', { class: 'cm-info-callout', text: t('wizDoneCloseHint') })
            : null,
          el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
            el('div', { class: 'cm-row', style: 'gap:6px;' },
              el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'wiz-restart',
                text: `↺ ${t('wizDoneRestart')}`,
                onclick: () => { state.wizardDone = false; state.wizardStep = 1; state.closeTabBlocked = false; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-link-btn muted', 'data-action': 'wiz-open-panel',
                text: `${t('wizDoneOpenPanel')} →`,
                onclick: () => { state.wizardDone = false; state.view = 'chronicle'; render(); void loadChronicle(true); },
              }),
            ),
            el('button', {
              type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'wiz-close-tab',
              text: t('wizDoneCloseTabBtn'),
              onclick: () => {
                try { window.close(); } catch {}
                setTimeout(() => { state.closeTabBlocked = true; render(); }, 120);
              },
            }),
          ),
        );
        return wrap;
      }

      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'align-items:flex-start;flex-wrap:nowrap;' },
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:15.5px;color:var(--cm-fg);', text: agyInstalled ? t('wizTitleAgy') : t('wizTitle') }),
            el('span', { class: 'cm-muted', text: t('wizStepOf', { cur: step, total: totalSteps }) }),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'flex-shrink:0;', 'data-action': 'wiz-close',
            text: `✕ ${t('wizClose')}`,
            onclick: () => void finishWizard(false),
          }),
        ),
        el('div', { style: 'display:flex;gap:6px;' },
          ...[1, 2, 3, 4, 5, 6].map((n) => el('button', {
            type: 'button',
            style: `flex:1;height:5px;border:none;border-radius:999px;cursor:pointer;padding:0;background:${n <= step ? 'var(--cm-emerald, #10b981)' : 'var(--cm-border)'};opacity:${n === step ? '1' : (n < step ? '0.65' : '0.45')};`,
            title: t('wizStepOf', { cur: n, total: totalSteps }),
            onclick: () => { state.wizardStep = n; render(); },
          })),
        ),
        el('div', { class: 'cm-live-banner' },
          el('span', { class: 'cm-dot-sm ok', style: 'margin-top:4px;' }),
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:11.8px;color:var(--cm-emerald);', text: t('wizLiveBadge') }),
            el('span', { style: 'font-size:11.2px;color:var(--cm-muted);', text: t('wizLiveSub') }),
          ),
        ),
      );

      if (step === 1) {
        pushNodes(wrap,
          el('div', { class: 'cm-muted', style: 'font-size:11.4px;', text: `${t('wizScopeApplyLbl')} ${t('wizScopeSummaryAll', { ides: activeIdesForLabel.map((x) => x.label).join(' · ') })}` }),
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS1Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: t('wizS1Sub') }),
          el('div', { class: 'cm-pills', style: 'flex-wrap:wrap;gap:6px;' },
            ...UI_LANGS.map((l) => el('button', {
              type: 'button',
              class: 'cm-pill' + (state.lang === l.code ? ' on' : ''),
              text: `${l.short} · ${l.native}`,
              onclick: () => setLang(l.code, true),
            })),
          ),
          el('div', { style: 'display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid var(--cm-border);' },
            makeWizOption({
              active: overlayOn,
              title: t('wizModeFull'),
              sub: t('wizModeFullSub'),
              onclick: async () => {
                await adapter.saveUiPrefs({ overlayEnabled: true, targetIde: 'all' });
                showToast(t('saved'));
                await loadOverview(true);
              },
            }),
            makeWizOption({
              active: !overlayOn,
              title: t('wizModeMinimal'),
              sub: t('wizModeMinimalSub'),
              onclick: async () => {
                await adapter.saveUiPrefs({ overlayEnabled: false, targetIde: 'all' });
                showToast(t('saved'));
                await loadOverview(true);
              },
            }),
          ),
        );
      } else if (step === 2) {
        const keyLabelInput = el('input', {
          type: 'text', class: 'cm-input', placeholder: t('wizS2KeyLabelPh'),
          style: 'width:170px;flex-shrink:0;',
        });
        const keyInput = el('input', {
          type: 'password', class: 'cm-input', placeholder: t('wizS2KeyPh'),
          style: 'flex:1;min-width:0;',
        });

        const keysBox = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' });
        if (keyCount === 0) {
          pushNodes(keysBox,
            el('div', { class: 'cm-key-row' },
              el('div', { style: 'font-size:11.8px;line-height:1.45;color:var(--cm-muted);', text: t('wizS2NoKeys') }),
              (Array.isArray(ov.toolkitSecretsFound) && ov.toolkitSecretsFound.length > 0)
                ? el('button', {
                    type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;margin-top:4px;',
                    text: t('wizS2ImportToolkit'),
                    onclick: async () => {
                      const r = await adapter.manageKey({ action: 'import-toolkit' });
                      showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                      await loadOverview(true);
                    },
                  })
                : null,
            ),
          );
        } else {
          pushNodes(keysBox,
            el('div', { style: 'display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;' },
              el('strong', { style: 'font-size:12px;color:var(--cm-emerald);', text: `✓ ${t('wizS2KeysListHdr', { n: keyCount })}` }),
              el('span', { class: 'cm-muted', style: 'font-size:10.8px;', text: t('wizS2NoAccessNote') }),
            ),
          );
          for (const k of savedKeys) {
            const tst = state.wizardKeyTests[k.id] || null;
            const dateStr = fmtAddedDate(k.addedAt);
            const metaParts = [];
            if (dateStr) metaParts.push(t('wizS2AddedDate', { d: dateStr }));
            if (k.source === 'imported') metaParts.push('AntiGravity Features');
            metaParts.push(`${Number(k.rpdUsed || 0)} ${t('perDayShort')}`);
            const rowCls = 'cm-key-row' + (tst?.ok === true ? ' ok' : (tst?.ok === false ? ' err' : ''));
            const row = el('div', { class: rowCls, 'data-key-id': k.id },
              el('div', { class: 'cm-panel-head', style: 'flex-wrap:nowrap;gap:8px;' },
                el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
                  el('div', { class: 'cm-row', style: 'gap:6px;' },
                    el('span', { class: 'cm-dot-sm' + (!k.disabled ? ' ok' : '') }),
                    el('strong', { style: 'font-size:12px;', text: k.label || 'Primary' }),
                    el('span', { class: 'cm-muted', style: 'font-family:ui-monospace,monospace;font-size:11px;', text: k.masked || '' }),
                  ),
                  el('span', { class: 'cm-muted', style: 'font-size:10.8px;', text: metaParts.join(' · ') }),
                ),
                el('div', { class: 'cm-row', style: 'flex-shrink:0;gap:5px;' },
                  el('button', {
                    type: 'button', class: 'cm-btn sm', disabled: Boolean(tst?.busy),
                    'data-action': 'test-gemini-key',
                    text: tst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
                    onclick: () => void runGeminiKeyTest(k.id),
                  }),
                  el('button', {
                    type: 'button', class: 'cm-btn sm danger', title: t('del'),
                    text: '✕',
                    onclick: async () => {
                      await adapter.manageKey({ action: 'delete', id: k.id });
                      delete state.wizardKeyTests[k.id];
                      showToast(t('saved'));
                      await loadOverview(true);
                    },
                  }),
                ),
              ),
            );
            if (tst && tst.msg && !tst.busy) {
              row.append(
                el('span', {
                  class: 'cm-test-badge ' + (tst.ok ? 'ok' : (tst.warn ? 'warn' : 'err')),
                  style: 'align-self:flex-start;',
                  text: tst.msg,
                }),
              );
            }
            keysBox.append(row);
          }
        }

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS2Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizS2Sub') }),
          el('div', { class: 'cm-muted', style: 'font-size:11.2px;', text: t('wizS2KeySharedNote') }),
          keysBox,
          el('div', { style: 'padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--cm-border);font-size:11.6px;line-height:1.48;color:var(--cm-fg);', text: t('wizS2Steps') }),
          el('div', { class: 'cm-warn-callout' },
            el('strong', { style: 'display:block;font-size:12.2px;color:#fbbf24;margin-bottom:3px;', text: `💡 ${t('wizS2ProjTipTitle')}` }),
            el('div', { style: 'font-size:11.5px;opacity:0.95;', text: t('wizS2ProjTipBody') }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-btn sm primary',
              text: t('wizS2OpenStudio'),
              onclick: () => openExternal('https://aistudio.google.com/apikey'),
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm soon', disabled: true, 'aria-disabled': 'true',
              text: `🎬 ${t('wizS2Video')}`,
            }),
          ),
          el('div', { class: 'cm-row', style: 'gap:6px;' },
            keyLabelInput,
            keyInput,
            el('button', {
              type: 'button', class: 'cm-btn sm primary', disabled: state.wizardBusy,
              text: t('wizS2AddKey'),
              onclick: async () => {
                const kv = keyInput.value.trim();
                if (!kv) return;
                state.wizardBusy = true; state.wizardKeyMsg = ''; render();
                try {
                  const lbl = keyLabelInput.value.trim() || `Project #${keyCount + 1}`;
                  const r = await adapter.manageKey({ action: 'add', label: lbl, keyValue: kv });
                  if (!r?.ok) {
                    state.wizardKeyMsg = r?.error || 'Failed to add key';
                    showToast(state.wizardKeyMsg, true);
                  } else {
                    await adapter.saveConfig({ targetIde, provider: 'byok-gemini', decisionGate: true, recordEnabled: true });
                    keyInput.value = '';
                    state.wizardKeyMsg = '✓ ' + t('saved');
                    showToast(t('saved'));
                    await loadOverview(true);
                    const newKeyId = r.keyId || (Array.isArray(r.keys) && r.keys[r.keys.length - 1]?.id);
                    if (newKeyId) void runGeminiKeyTest(newKeyId);
                  }
                } catch (err) {
                  state.wizardKeyMsg = String(err?.message || err);
                  showToast(state.wizardKeyMsg, true);
                } finally { state.wizardBusy = false; render(); }
              },
            }),
          ),
          state.wizardKeyMsg ? el('div', { style: 'font-size:11.6px;color:var(--cm-emerald);', text: state.wizardKeyMsg }) : null,
        );
      } else if (step === 3) {
        const curProv = String(effChronicle.provider || 'off');
        const routingOn = Boolean(effChronicle.routing?.enabled);
        const applyPreset = async (patch) => {
          state.wizardBusy = true; render();
          try {
            await adapter.saveConfig({ ...patch, targetIde });
            showToast(t('saved'));
            await loadOverview(true);
          } finally { state.wizardBusy = false; render(); }
        };

        const toggleCliSelection = async (cid, checked) => {
          const nextSet = new Set(enabledClis);
          if (checked) nextSet.add(cid);
          else nextSet.delete(cid);
          const nextList = [...nextSet];
          await applyPreset({
            provider: keyCount > 0 ? 'byok-gemini' : 'off',
            decisionGate: keyCount > 0,
            recordEnabled: true,
            routing: {
              enabled: nextList.length > 0,
              cliEnabled: nextList,
              priority: [...nextList.map((x) => `cli:${x}`), ...(keyCount > 0 ? ['byok-gemini'] : [])],
            },
          });
        };

        const optBox = el('div', { style: 'display:flex;flex-direction:column;gap:8px;' });
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'byok-gemini' && !routingOn,
            title: t('wizS3PresetGemini'),
            sub: t('wizS3PresetGeminiSub'),
            badge: keyCount > 0 ? `🔑 ${keyCount}` : t('chatSetBadgeRec'),
            onclick: () => void applyPreset({ provider: 'byok-gemini', decisionGate: true, recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );

        const cliLabelSummary = enabledClis.length
          ? enabledClis.map((x) => x.toUpperCase()).join(' + ')
          : (installedClis.length ? installedClis.map((x) => x.id.toUpperCase()).join(' / ') : 'CLI');
        pushNodes(optBox,
          makeWizOption({
            active: routingOn,
            title: t('wizS3PresetTandem', { cli: cliLabelSummary }),
            sub: t('wizS3PresetTandemSub', { cli: cliLabelSummary }),
            badge: installedClis.length ? `${t('wizS3Detected')}: ${installedClis.length}` : '',
            onclick: () => {
              const chosen = enabledClis.length ? enabledClis : (installedClis[0] ? [installedClis[0].id] : []);
              if (!chosen.length) { showToast(t('wizS3CliNeedPick'), true); return; }
              void applyPreset({
                provider: keyCount > 0 ? 'byok-gemini' : 'off',
                decisionGate: keyCount > 0,
                recordEnabled: true,
                routing: { enabled: true, cliEnabled: chosen, priority: [...chosen.map((x) => `cli:${x}`), ...(keyCount > 0 ? ['byok-gemini'] : [])] },
              });
            },
          }),
        );

        // Always show individual CLI picker + live Test button + Subscription Quota warning when CLI mode is selected or CLIs are installed
        if (routingOn || installedClis.length > 0) {
          const cliListBox = el('div', { class: 'cm-drawer-box', 'data-wiz-cli-box': '1' });
          pushNodes(cliListBox,
            el('div', { style: 'font-size:11.6px;font-weight:700;color:var(--cm-fg);', text: t('wizS3PickClisLbl') }),
            el('div', { class: 'cm-warn-callout', style: 'padding:7px 9px;font-size:11.2px;', text: `⚠️ ${t('wizS3CliQuotaWarn')}` }),
          );
          for (const cd of cliDefs) {
            const info = cliToolsMap[cd.id] || { installed: false };
            const isInst = Boolean(info.installed);
            const isSel = routingOn && enabledClis.includes(cd.id);
            const tst = state.wizardCliTests[cd.id] || null;
            const cRow = el('div', { class: 'cm-key-row' + (isSel ? ' ok' : '') },
              el('div', { class: 'cm-panel-head', style: 'flex-wrap:nowrap;gap:8px;' },
                el('label', { class: 'cm-chk', style: 'min-width:0;' },
                  el('input', {
                    type: 'checkbox',
                    checked: isSel,
                    disabled: !isInst || state.wizardBusy,
                    onchange: (e) => void toggleCliSelection(cd.id, Boolean(e.target.checked)),
                  }),
                  el('span', { class: 'cm-dot-sm' + (isInst ? ' ok' : '') }),
                  el('span', { style: isInst ? 'font-weight:600;color:var(--cm-fg);' : 'color:var(--cm-muted);', text: cd.label }),
                  el('span', {
                    class: 'cm-mod-req' + (isInst ? ' ok' : ''),
                    text: isInst ? t('wizS3Detected') : t('wizS3CliNotFound'),
                  }),
                ),
                el('button', {
                  type: 'button', class: 'cm-btn sm', disabled: !isInst || Boolean(tst?.busy),
                  'data-action': `test-cli-${cd.id}`,
                  text: tst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
                  onclick: () => void runCliTest(cd.id),
                }),
              ),
            );
            if (tst && tst.msg && !tst.busy) {
              cRow.append(
                el('span', { class: 'cm-test-badge ' + (tst.ok ? 'ok' : 'err'), style: 'align-self:flex-start;', text: tst.msg }),
              );
            }
            cliListBox.append(cRow);
          }
          optBox.append(cliListBox);
        }

        // Ollama option + Test Ollama button
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'ollama' && !routingOn,
            title: t('wizS3PresetOllama'),
            sub: t('wizS3PresetOllamaSub'),
            onclick: () => void applyPreset({ provider: 'ollama', recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );
        if (curProv === 'ollama' && !routingOn) {
          const oTst = state.wizardOllamaTest;
          const oBox = el('div', { class: 'cm-row', style: 'padding-left:8px;' },
            el('button', {
              type: 'button', class: 'cm-btn sm', disabled: Boolean(oTst?.busy),
              text: oTst?.busy ? t('wizS2Testing') : t('wizS2TestBtn'),
              onclick: async () => {
                state.wizardOllamaTest = { busy: true, ok: null, msg: t('wizS2Testing') };
                render();
                try {
                  const r = await adapter.testProvider({ provider: 'ollama' });
                  state.wizardOllamaTest = r?.ok
                    ? { busy: false, ok: true, msg: `✓ ${t('wizS3OllamaTestOk', { n: Number(r.modelCount || 0) })}` }
                    : { busy: false, ok: false, msg: `✕ ${String(r?.error || 'Ollama not running').slice(0, 90)}` };
                } catch (err) {
                  state.wizardOllamaTest = { busy: false, ok: false, msg: `✕ ${String(err?.message || err).slice(0, 90)}` };
                }
                render();
              },
            }),
          );
          if (oTst && oTst.msg && !oTst.busy) {
            oBox.append(el('span', { class: 'cm-test-badge ' + (oTst.ok ? 'ok' : 'err'), text: oTst.msg }));
          }
          optBox.append(oBox);
        }

        // Honest basic mode (NO "simplest" label!)
        pushNodes(optBox,
          makeWizOption({
            active: curProv === 'off' && !routingOn,
            title: t('wizS3PresetAgent'),
            sub: t('wizS3PresetAgentSub'),
            onclick: () => void applyPreset({ provider: 'off', recordEnabled: true, routing: { enabled: false, cliEnabled: [] } }),
          }),
        );

        // Section B: Local CPU Semantic Search (ONNX ~130 MB / ~210 MB — PC-wide shared index)
        const vecSection = el('div', { class: 'cm-drawer-box', style: 'margin-top:4px;', 'data-wiz-vec': '1' });
        pushNodes(vecSection,
          el('div', { class: 'cm-switch-row' },
            el('div', { class: 'cm-grow' },
              el('div', { style: 'font-weight:700;font-size:12.6px;color:var(--cm-fg);', text: `🧠 ${t('wizS3VecTitle')}` }),
              el('div', { class: 'cm-muted', style: 'line-height:1.42;', text: t('wizS3VecSub') }),
              el('div', { class: 'cm-muted', style: 'font-size:10.8px;margin-top:2px;color:var(--cm-emerald);opacity:0.9;', text: t('wizS3VecPcWideNote') }),
            ),
            makeSwitch(vecOn, async (v) => {
              await applyPreset({ vectorEnabled: v, embeddingProvider: 'onnx', vectorModel: vecModel });
            }),
          ),
        );
        if (vecOn) {
          const statusTxt = vecSt.phase === 'installing_runtime'
            ? t('searchVecInstalling')
            : vecSt.phase === 'downloading_model'
              ? t('searchVecDownloading', { pct: vecSt.downloadPct || 0 })
              : vecSt.phase === 'indexing'
                ? t('searchVecIndexing', { done: vecSt.indexedDocs || 0, total: vecSt.totalDocs || 0 })
                : vecSt.phase === 'ready'
                  ? t('searchVecReady', { n: vecSt.indexedDocs || 0 })
                  : vecSt.phase === 'cached'
                    ? t('searchVecCached')
                    : (vecSt.lastError ? `${t('errPrefix')}${vecSt.lastError}` : t('searchVecIdle'));
          const pctBar = vecSt.phase === 'indexing' ? (vecSt.indexPct || 5) : (vecSt.phase === 'downloading_model' ? (vecSt.downloadPct || 5) : 0);
          pushNodes(vecSection,
            makeWizOption({
              active: vecModel === 'e5-small',
              title: t('wizS3VecFast'),
              sub: t('wizS3VecFastSub'),
              badge: t('chatSetBadgeRec'),
              onclick: () => void applyPreset({ vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'e5-small' }),
            }),
            makeWizOption({
              active: vecModel === 'gemma-300m',
              title: t('wizS3VecSmart'),
              sub: t('wizS3VecSmartSub'),
              onclick: () => void applyPreset({ vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'gemma-300m' }),
            }),
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + (vecSt.phase === 'ready' ? ' ok' : (vecSt.busy || vecSt.phase === 'cached' ? ' warn' : '')) }),
              el('span', { class: 'cm-muted', style: 'font-size:11.4px;', text: statusTxt }),
            ),
            vecSt.busy
              ? el('div', { class: 'cm-bar-track' }, el('div', { class: 'cm-bar-fill', style: `width:${Math.max(5, pctBar)}%` }))
              : null,
            (!vecSt.busy && typeof adapter.vectorInstall === 'function')
              ? el('button', {
                  type: 'button', class: 'cm-btn sm primary', style: 'align-self:flex-start;',
                  text: vecSt.modelCached ? t('searchVecSyncBtn') : t('searchVecInstallBtn'),
                  onclick: async () => {
                    const fn = vecSt.modelCached ? adapter.vectorSync : adapter.vectorInstall;
                    const r = await fn({ embeddingProvider: 'onnx', modelProfile: vecModel });
                    if (r?.status && state.overview) state.overview.vectorStatus = r.status;
                    ensureVectorPolling();
                    render();
                  },
                })
              : null,
          );
        }

        const perIdeToggle = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' },
          el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
            el('span', { class: 'cm-muted', style: 'font-size:11.4px;', text: `${t('wizScopeApplyLbl')} ${targetScopeSummary}` }),
            el('button', {
              type: 'button',
              class: 'cm-link-btn muted',
              'data-action': 'wiz-toggle-per-ide',
              text: state.wizardShowPerIde ? `▾ ${t('wizScopePerIdeHide')}` : `⚙ ${t('wizScopePerIdeToggle')}`,
              onclick: () => {
                state.wizardShowPerIde = !state.wizardShowPerIde;
                if (!state.wizardShowPerIde) state.wizardTargetIde = 'all';
                render();
              },
            }),
          ),
          state.wizardShowPerIde ? renderTargetScopeStrip() : null,
        );

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS3Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: t('wizS3Sub') }),
          perIdeToggle,
          optBox,
          vecSection,
        );
      } else if (step === 4) {
        const autoOn = String(effChronicle.injectMode || 'on_demand') !== 'on_demand';
        const codexDetectedHere = Boolean((getAppInfo('codex').detected || getAppInfo('codex').desktopDetected) && (targetIde === 'all' || targetIde === 'codex'));
        if (codexDetectedHere && !state.codexHookVerify && !state.codexHookVerifyLoading && typeof adapter.verifyCodexHooks === 'function') {
          void loadWizCodexVerify(false);
        }
        const otherDetectedNames = [];
        if (getAppInfo('antigravity').detected && (targetIde === 'all' || targetIde === 'agy')) otherDetectedNames.push('AntiGravity');
        if (getAppInfo('opencode').detected && (targetIde === 'all' || targetIde === 'opencode')) otherDetectedNames.push('OpenCode');
        if ((getAppInfo('claude').detected || getAppInfo('claude').codeHistoryAvailable) && (targetIde === 'all' || targetIde === 'claude')) otherDetectedNames.push('Claude Code');
        if (getAppInfo('kiro').detected && (targetIde === 'all' || targetIde === 'kiro')) otherDetectedNames.push('Kiro');

        pushNodes(wrap,
          el('div', { 'data-wiz-auto-memory': '1', style: 'display:flex;flex-direction:column;gap:10px;' },
            el('div', { style: 'font-weight:700;font-size:14.5px;color:var(--cm-fg);', text: `🧠 ${t('wizAutoTitle')}` }),
            el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizAutoSub') }),
            el('div', { class: 'cm-info-callout', style: 'display:flex;flex-direction:column;gap:3px;padding:10px 12px;' },
              el('strong', { style: 'color:var(--cm-emerald);font-size:12.2px;', text: `🟢 ${t('wizAutoTier1Title')}` }),
              el('div', { style: 'font-size:11.4px;color:var(--cm-muted);', text: t('wizAutoTier1Sub') }),
            ),
            el('div', {
              style: `display:flex;flex-direction:column;gap:8px;padding:12px 13px;border-radius:10px;background:var(--cm-surface);border:1px solid ${autoOn ? 'var(--cm-emerald)' : 'var(--cm-border)'};`,
            },
              el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
                el('strong', { style: 'font-size:12.4px;color:var(--cm-fg);', text: `⚡ ${t('wizAutoTier2Title')}` }),
                autoOn ? el('span', { class: 'cm-mod-req ok', text: `✓ ${t('wizAutoEnabledBadge')}` }) : null,
              ),
              el('div', { class: 'cm-muted', style: 'font-size:11.6px;line-height:1.45;', text: t('wizAutoTier2Sub') }),
              el('div', { class: 'cm-row', style: 'gap:8px;margin-top:2px;flex-wrap:wrap;' },
                el('button', {
                  type: 'button',
                  class: autoOn ? 'cm-btn sm' : 'cm-btn-solid-emerald',
                  'data-action': 'wiz-enable-auto-mem',
                  disabled: state.wizardBusy,
                  text: autoOn ? `✓ ${t('wizAutoEnabledBadge')}` : t('wizAutoEnableBtn'),
                  onclick: async () => {
                    state.wizardBusy = true; render();
                    try {
                      await adapter.saveConfig({ targetIde, injectMode: 'every_turn', recordEnabled: true });
                      showToast(t('saved'));
                      await loadOverview(true);
                      if (codexDetectedHere) await loadWizCodexVerify(true);
                    } finally {
                      state.wizardBusy = false; render();
                    }
                  },
                }),
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm',
                  'data-action': 'wiz-auto-mem-later',
                  disabled: state.wizardBusy,
                  text: t('wizAutoLaterBtn'),
                  onclick: async () => {
                    if (autoOn) {
                      state.wizardStep = 5;
                      render();
                      return;
                    }
                    state.wizardStep = 5;
                    render();
                  },
                }),
              ),
            ),
            codexDetectedHere ? renderWizCodexVerifyCard(false) : null,
            (autoOn && otherDetectedNames.length)
              ? el('div', { style: 'font-size:11.6px;color:var(--cm-emerald);padding:2px 4px;', text: `🟢 ${otherDetectedNames.join(' · ')}: ${t('wizAutoOtherIdesReady')}` })
              : null,
          ),
        );
      } else if (step === 5) {
        if (!state.kbStatus && !state.kbLoading && typeof adapter.getKbStatus === 'function') {
          state.kbLoading = true;
          Promise.resolve(adapter.getKbStatus())
            .then((r) => { state.kbStatus = r && r.ok ? r : { dirs: [], suggestedDirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .catch(() => { state.kbStatus = { dirs: [], suggestedDirs: [], indexedDocs: 0, indexedChunks: 0 }; })
            .finally(() => { state.kbLoading = false; render(); });
        }
        const refreshWizKb = async () => {
          if (typeof adapter.getKbStatus === 'function') {
            try {
              const r = await adapter.getKbStatus();
              if (r && r.ok) state.kbStatus = r;
            } catch {}
          }
          await loadOverview(true);
        };
        const kbSt = state.kbStatus || {};
        const kbDirs = Array.isArray(kbSt.dirs) ? kbSt.dirs : [];
        const suggestedDirs = (Array.isArray(kbSt.suggestedDirs) ? kbSt.suggestedDirs : []).slice(0, 12);
        const allProjects = Array.isArray(ov.projects) ? ov.projects : [];
        const projLabelByKey = new Map(allProjects.map((p) => [p.projectKey, p.label || p.projectKey]));

        const kbDirInp = el('input', { type: 'text', class: 'cm-input', placeholder: t('kbAddPh'), style: 'flex:1;min-width:0;' });
        const scopeSel = el('select', {
          class: 'cm-select',
          style: 'max-width:210px;',
          onchange: (e) => { state.wizardKbScope = String(e.target.value || 'global'); },
        },
          el('option', { value: 'global', selected: state.wizardKbScope === 'global', text: t('wizS4ScopeGlobal') }),
          ...allProjects.slice(0, 40).map((pr) => el('option', {
            value: pr.projectKey,
            selected: state.wizardKbScope === pr.projectKey,
            text: t('wizS4ScopeProject', { p: (pr.label || pr.projectKey).slice(0, 34) }),
          })),
        );

        const sugBox = el('div', { style: 'display:flex;flex-direction:column;gap:6px;' });
        if (suggestedDirs.length > 0) {
          pushNodes(sugBox,
            el('div', { style: 'display:flex;flex-direction:column;gap:2px;' },
              el('strong', { style: 'font-size:12.2px;color:var(--cm-fg);', text: t('wizS4SuggestedTitle') }),
              el('span', { class: 'cm-muted', style: 'font-size:11px;line-height:1.4;', text: t('wizS4LaterHint') }),
            ),
          );
          for (const sd of suggestedDirs) {
            const isAdded = Boolean(sd.alreadyAdded);
            const srcBadge = sd.isObsidian ? 'Obsidian' : (sd.source ? String(sd.source).toUpperCase() : '');
            sugBox.append(
              el('div', {
                class: 'cm-dir-item' + (isAdded ? ' active' : ''),
                style: 'cursor:default;',
              },
                el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;' },
                  el('div', { class: 'cm-row', style: 'gap:6px;' },
                    el('strong', { style: 'font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', text: sd.label }),
                    srcBadge ? el('span', { class: 'cm-host-badge', text: srcBadge }) : null,
                    !sd.isObsidian
                      ? el('span', { class: 'cm-mod-req ok', text: t('wizS4ChatsReadyPill') })
                      : null,
                  ),
                  el('span', { class: 'cm-muted', style: 'font-size:10.6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: sd.dir, text: sd.dir }),
                ),
                el('button', {
                  type: 'button',
                  class: 'cm-btn sm' + (isAdded ? '' : ' primary'),
                  style: 'flex-shrink:0;',
                  disabled: state.wizardBusy,
                  text: isAdded ? `✓ ${t('wizS4MdConnected')}` : `+ ${t('wizS4ReadMdBtn', { n: Number(sd.mdCount || 0) })}`,
                  onclick: async () => {
                    if (typeof adapter.kbManageDir !== 'function') return;
                    state.wizardBusy = true; render();
                    try {
                      const r = await adapter.kbManageDir({
                        action: isAdded ? 'remove' : 'add',
                        dir: sd.dir,
                        projectKey: sd.isObsidian ? '' : (sd.projectKey || ''),
                      });
                      showToast(r?.ok ? t('saved') : (r?.error || 'Error'), !r?.ok);
                      await refreshWizKb();
                    } finally { state.wizardBusy = false; render(); }
                  },
                }),
              ),
            );
          }
        }

        const suggestedPathSet = new Set(suggestedDirs.map((d) => String(d.dir || '').toLowerCase()));
        const extraManualDirs = kbDirs.filter((d) => !suggestedPathSet.has(String(d.dir || '').toLowerCase()));

        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('wizS4Title') }),
          el('div', { class: 'cm-info-callout' },
            el('strong', { style: 'display:block;color:var(--cm-emerald);margin-bottom:3px;', text: `✓ ${t('wizS4ChatsAuto')}` }),
            el('div', { style: 'font-size:11.4px;color:var(--cm-muted);', text: t('wizS4Sub') }),
          ),
          suggestedDirs.length > 0 ? sugBox : null,
          extraManualDirs.length
            ? el('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
                ...extraManualDirs.map((d) => el('div', { class: 'cm-prov-row', style: 'font-size:11.5px;' },
                  el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
                    el('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', title: d.dir, text: `📁 ${d.dir}` }),
                    el('span', { class: 'cm-muted', style: 'font-size:10.6px;', text: d.projectKey ? t('wizS4ScopeProject', { p: projLabelByKey.get(d.projectKey) || d.projectKey }) : t('wizS4ScopeGlobal') }),
                  ),
                  el('button', {
                    type: 'button', class: 'cm-btn sm', text: t('kbRemove'),
                    onclick: async () => {
                      await adapter.kbManageDir({ action: 'remove', dir: d.dir, projectKey: d.projectKey || '' });
                      showToast(t('saved'));
                      await refreshWizKb();
                    },
                  }),
                )),
              )
            : null,
          typeof adapter.kbManageDir === 'function'
            ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--cm-border);' },
                el('span', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);', text: t('wizS4ManualTitle') }),
                el('div', { class: 'cm-row', style: 'gap:6px;' },
                  kbDirInp,
                  scopeSel,
                  el('button', {
                    type: 'button', class: 'cm-btn sm primary', disabled: state.wizardBusy,
                    text: t('kbAddBtn'),
                    onclick: async () => {
                      const dir = kbDirInp.value.trim();
                      if (!dir) return;
                      state.wizardBusy = true; render();
                      try {
                        const pk = state.wizardKbScope === 'global' ? '' : state.wizardKbScope;
                        const r = await adapter.kbManageDir({ action: 'add', dir, projectKey: pk });
                        if (r?.ok) { kbDirInp.value = ''; showToast(t('saved')); await refreshWizKb(); }
                        else showToast(t('errPrefix') + (r?.error || 'Error'), true);
                      } finally { state.wizardBusy = false; render(); }
                    },
                  }),
                ),
              )
            : null,
          el('div', { class: 'cm-switch-row', style: 'padding-top:6px;border-top:1px solid var(--cm-border);' },
            el('span', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);line-height:1.4;', text: t('wizS4MirrorLbl') }),
            makeSwitch(Boolean(cfg?.knowledge?.mirrorEnabled), async (v) => {
              if (typeof adapter.kbMirror === 'function') {
                await adapter.kbMirror({ targetDir: cfg?.knowledge?.mirrorDir || '.crossmem-kb', autoMirror: v });
                showToast(t('saved'));
                await loadOverview(true);
              }
            }),
          ),
        );
      } else {
        const curProv = String(effChronicle.provider || 'off');
        const routingOn = Boolean(effChronicle.routing?.enabled);
        const cliSummary = enabledClis.length ? enabledClis.map((x) => x.toUpperCase()).join(' + ') : 'CLI';
        const humanEngine = routingOn
          ? t('wizS3PresetTandem', { cli: cliSummary })
          : curProv === 'byok-gemini'
            ? t('wizS3PresetGemini')
            : curProv === 'ollama'
              ? t('wizS3PresetOllama')
              : curProv === 'off'
                ? t('wizS3PresetAgent')
                : curProv;
        const langMeta = UI_LANGS.find((l) => l.code === state.lang);
        const kbCount = (Array.isArray(cfg?.knowledge?.dirs) ? cfg.knowledge.dirs.length : 0)
          + Object.values(cfg?.knowledge?.projectDirs || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:15px;color:var(--cm-emerald);', text: `✓ ${t('wizS5Title')}` }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('wizS5Sub') }),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${t('wizSumScope')}: ${targetScopeSummary}` }),
            el('div', { text: `✓ ${t('wizSumLang')}: ${langMeta ? langMeta.native : state.lang.toUpperCase()} · ${overlayOn ? t('wizModeFull') : t('wizModeMinimal')}` }),
            el('div', { text: `✓ ${t('wizSumEngine')}: ${humanEngine}` }),
            el('div', { text: `✓ ${t('wizSumAutoMem')}: ${String(effChronicle.injectMode || 'on_demand') !== 'on_demand' ? t('wizAutoEnabledBadge') : t('wizAutoLaterBtn')}` }),
            el('div', { text: `✓ ${t('wizSumVec')}: ${vecOn ? (vecModel === 'gemma-300m' ? t('wizS3VecSmart') : t('wizS3VecFast')) : t('disable')}` }),
            el('div', { text: `✓ ${t('wizSumKb')}: ${kbCount}` }),
            el('div', { style: 'padding-top:6px;border-top:1px solid var(--cm-border);color:var(--cm-muted);font-size:11.6px;display:flex;flex-direction:column;gap:4px;' },
              el('strong', { style: 'color:var(--cm-fg);font-size:12px;', text: t('wizSumHow') }),
              el('span', { text: `• ${t('wizSumChatCmd')}` }),
              el('span', { text: `• ${t('wizSumBrowser')}` }),
            ),
          ),
          buildWizardPermissionsBox(),
        );
      }

      const footRight = el('div', { class: 'cm-row' });
      if (step < totalSteps) {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn', text: t('wizSkip'), onclick: () => { state.wizardStep = step + 1; render(); } }),
          el('button', { type: 'button', class: 'cm-btn primary', text: `${t('wizNext')} →`, onclick: () => { state.wizardStep = step + 1; render(); } }),
        );
      } else {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'wiz-finish', text: `✓ ${t('wizFinish')}`, onclick: () => void finishWizard() }),
        );
      }
      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
          step > 1
            ? el('button', { type: 'button', class: 'cm-btn', text: `← ${t('wizBack')}`, onclick: () => { state.wizardStep = step - 1; render(); } })
            : el('span', {}),
          footRight,
        ),
      );
      return wrap;
    }

    function renderChatSettingsView() {
      const ov = state.overview;
      if (!ov || !ov.ok) {
        return el('div', { class: 'cm-card', 'data-view': 'chat-settings', style: 'max-width:640px;margin:0 auto;padding:18px;text-align:center;' },
          el('div', { class: 'cm-muted', text: t('chatSetLoading') }),
        );
      }
      const ch = state.chronicle || {};
      const cfg = ov.config || {};
      const recent = Array.isArray(ov.recentSessions) ? ov.recentSessions : [];
      const curSid = String(state.sessionUid || ov.activeSession?.sessionUid || recent[0]?.session_uid || '').trim();
      const curSessObj = recent.find((r) => r.session_uid === curSid) || null;
      const curIdeKey = String(curSessObj?.source || ov.activeSession?.source || state.hostSource || 'agy').toLowerCase();
      const curIdeLabel = curIdeKey === 'codex'
        ? 'Codex'
        : (curIdeKey === 'opencode' ? 'OpenCode' : (curIdeKey === 'claude' ? 'Claude Code' : (curIdeKey === 'kiro' ? 'Kiro' : 'AntiGravity')));
      const curPk = String(state.projectKey || curSessObj?.project_key || ch.activeProjectKey || ov.activeSession?.projectKey || 'global-unassigned').trim();
      const pol = ch.memoryPolicy || {};
      const isIso = Boolean(pol.isChatIsolated);
      const ideProfCh = (cfg.profiles && cfg.profiles[curIdeKey]?.chronicle) || {};
      const injectMode = String(ideProfCh.injectMode || cfg?.chronicle?.injectMode || 'on_demand');
      const allProjects = Array.isArray(ch.projects) && ch.projects.length ? ch.projects : (Array.isArray(ov.projects) ? ov.projects : []);
      const curProjLabel = curPk === 'global-unassigned'
        ? t('noWs')
        : (allProjects.find((p) => p.projectKey === curPk)?.label || curSessObj?.project_label || curPk);

      const totalSteps = 4;
      const step = Math.max(1, Math.min(totalSteps, Number(state.chatSetStep || 1)));

      const pushNodes = (parent, ...nodes) => {
        for (const n of nodes) {
          if (n !== null && n !== undefined && n !== false) parent.append(n);
        }
      };

      const makeOptCard = ({ active, title, sub, badge, onclick }) => el('button', {
        type: 'button',
        class: 'cm-wiz-opt' + (active ? ' active' : ''),
        'aria-pressed': String(Boolean(active)),
        onclick,
      },
        el('span', { class: 'cm-wiz-radio', 'aria-hidden': 'true' }),
        el('span', { class: 'cm-wiz-opt-body' },
          el('span', { class: 'cm-wiz-opt-title' },
            el('span', { text: title }),
            badge ? el('span', { class: 'cm-mod-req ok', text: badge }) : null,
          ),
          sub ? el('span', { class: 'cm-wiz-opt-sub', text: sub }) : null,
        ),
      );

      const wrap = el('div', { class: 'cm-card', 'data-view': 'chat-settings', 'data-chat-step': String(step), style: 'max-width:640px;margin:0 auto;padding:15px 17px;gap:12px;' });
      const stripQ = (s) => String(s || '').replace(/[?:：]+$/, '').trim();
      const modeHuman = injectMode === 'every_turn'
        ? t('chatSetModeEveryTitle')
        : (injectMode === 'session_start' ? t('chatSetModeStartTitle') : t('chatSetModeRecTitle'));
      const chatTitleStr = (curSessObj?.title || ov.activeSession?.title || curSid || '—').slice(0, 64);

      if (state.chatSetDone) {
        pushNodes(wrap,
          el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding:6px 0;' },
            el('strong', { style: 'font-size:17px;color:var(--cm-emerald);', text: `✓ ${t('chatSetDoneThankYou')}` }),
            el('div', { class: 'cm-muted', style: 'font-size:12.4px;line-height:1.48;', text: t('chatSetStep4Sub') }),
          ),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${stripQ(t('chatSetPicker'))}: [${curIdeLabel}] ${chatTitleStr}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetScopeLbl'))}: ${isIso ? t('chatSetScopeIsoTitle') : `${t('chatSetScopeProjTitle')} (${curProjLabel})`}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetModeLbl'))}: ${modeHuman}` }),
          ),
          state.closeTabBlocked
            ? el('div', { class: 'cm-info-callout', text: t('wizDoneCloseHint') })
            : null,
          el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
            el('div', { class: 'cm-row', style: 'gap:6px;' },
              el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'chatset-restart',
                text: `↺ ${t('chatSetDoneEditAgain')}`,
                onclick: () => { state.chatSetDone = false; state.chatSetStep = 1; state.closeTabBlocked = false; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-btn sm',
                text: `🚀 ${t('wizOpenBtn')}`,
                onclick: () => { state.chatSetDone = false; state.wizardDone = false; state.wizardStep = 1; state.view = 'wizard'; render(); },
              }),
              el('button', {
                type: 'button', class: 'cm-link-btn muted',
                text: `${t('wizDoneOpenPanel')} →`,
                onclick: () => { state.chatSetDone = false; state.view = 'chronicle'; render(); void loadChronicle(true); },
              }),
            ),
            el('button', {
              type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'chatset-close-tab',
              text: t('wizDoneCloseTabBtn'),
              onclick: () => {
                try { window.close(); } catch {}
                setTimeout(() => { state.closeTabBlocked = true; render(); }, 120);
              },
            }),
          ),
        );
        return wrap;
      }

      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'align-items:flex-start;flex-wrap:nowrap;gap:10px;' },
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:15.5px;color:var(--cm-fg);', text: `💬 ${t('chatSetTitle')}` }),
            el('span', { class: 'cm-muted', text: t('wizStepOf', { cur: step, total: totalSteps }) }),
          ),
          el('button', {
            type: 'button', class: 'cm-btn sm', style: 'flex-shrink:0;',
            text: `✕ ${t('wizClose')}`,
            onclick: () => {
              if (opts.standaloneBrowser) { state.chatSetDone = true; state.closeTabBlocked = false; render(); }
              else { state.view = 'chronicle'; render(); }
            },
          }),
        ),
        el('div', { style: 'display:flex;gap:6px;' },
          ...[1, 2, 3, 4].map((n) => el('button', {
            type: 'button',
            style: `flex:1;height:5px;border:none;border-radius:999px;cursor:pointer;padding:0;background:${n <= step ? 'var(--cm-emerald, #10b981)' : 'var(--cm-border)'};opacity:${n === step ? '1' : (n < step ? '0.65' : '0.45')};`,
            title: t('wizStepOf', { cur: n, total: totalSteps }),
            onclick: () => { state.chatSetStep = n; render(); },
          })),
        ),
        el('div', { class: 'cm-live-banner' },
          el('span', { class: 'cm-dot-sm ok', style: 'margin-top:4px;' }),
          el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;' },
            el('strong', { style: 'font-size:11.8px;color:var(--cm-emerald);', text: t('wizLiveBadge') }),
            el('span', { style: 'font-size:11.2px;color:var(--cm-muted);', text: t('chatSetSub') }),
          ),
        ),
      );

      if (step === 1) {
        const sessSelect = el('select', {
          class: 'cm-select',
          onchange: async (e) => {
            state.sessionUid = String(e.target.value || '');
            state.chatSetWantProject = false;
            const match = recent.find((r) => r.session_uid === state.sessionUid);
            state.projectKey = match?.project_key || 'global-unassigned';
            render();
            await loadChronicle(false);
          },
        });
        if (recent.length) {
          for (const s of recent.slice(0, 35)) {
            sessSelect.append(el('option', {
              value: s.session_uid,
              selected: s.session_uid === curSid,
              text: `[${String(s.source || '').toUpperCase()}] ${(s.title || s.session_uid).slice(0, 58)}${s.project_label ? ` · ${s.project_label}` : ''}`,
            }));
          }
        } else {
          sessSelect.append(el('option', { value: curSid, text: curSid || t('noWs') }));
        }
        const boundFromUrl = Boolean(opts.initialSessionUid && curSid === opts.initialSessionUid);
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep1Title') }),
          el('div', { class: 'cm-muted', style: 'line-height:1.45;', text: boundFromUrl ? t('chatSetBoundFromCmd', { ide: curIdeLabel }) : t('chatSetStep1Hint') }),
          sessSelect,
          el('div', { class: 'cm-drawer-box', style: 'font-size:12px;' },
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetMetaIde') }),
              el('span', { class: 'cm-mod-req ok', text: curIdeLabel }),
            ),
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetProjLbl') }),
              el('strong', { text: curProjLabel }),
            ),
            el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
              el('span', { class: 'cm-muted', text: t('chatSetMetaTurns') }),
              el('span', { text: String(curSessObj?.turn_count || ov.activeSession?.turnCount || 0) }),
            ),
          ),
        );
      } else if (step === 2) {
        const isProjectless = !curPk || curPk === 'global-unassigned';
        const showProjPicker = !isIso || state.chatSetWantProject;
        const projSelect = el('select', {
          class: 'cm-select',
          'data-chatset-proj-select': '1',
          onchange: async (e) => {
            if (!curSid) return;
            const targetProjectKey = String(e.target.value || 'global-unassigned');
            await adapter.assignProject({ sessionUid: curSid, targetProjectKey });
            state.projectKey = targetProjectKey;
            if (targetProjectKey && targetProjectKey !== 'global-unassigned') {
              await adapter.savePolicy({ projectKey: targetProjectKey, sessionUid: curSid, scope: 'project' });
              state.chatSetWantProject = false;
            }
            showToast(t('saved'));
            await loadOverview(true);
            await loadChronicle(true);
          },
        });
        projSelect.append(el('option', { value: 'global-unassigned', selected: curPk === 'global-unassigned', text: t('chatSetPickProjectPh') }));
        for (const pr of allProjects) {
          if (!pr?.projectKey || pr.projectKey === 'global-unassigned') continue;
          projSelect.append(el('option', {
            value: pr.projectKey,
            selected: pr.projectKey === curPk,
            text: pr.label || pr.projectKey,
          }));
        }
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep2Title') }),
          makeOptCard({
            active: !isIso || state.chatSetWantProject,
            title: t('chatSetScopeProjTitle'),
            sub: t('chatSetScopeProjSub'),
            badge: t('chatSetBadgeRec'),
            onclick: async () => {
              if (isProjectless) {
                state.chatSetWantProject = true;
                render();
                return;
              }
              state.chatSetWantProject = false;
              await adapter.savePolicy({ projectKey: curPk, sessionUid: curSid, scope: 'project' });
              showToast(t('saved'));
              await loadChronicle(true);
            },
          }),
          makeOptCard({
            active: isIso && !state.chatSetWantProject,
            title: t('chatSetScopeIsoTitle'),
            sub: t('chatSetScopeIsoSub'),
            onclick: async () => {
              state.chatSetWantProject = false;
              await adapter.savePolicy({ projectKey: curPk, sessionUid: curSid, scope: 'chat' });
              showToast(t('saved'));
              await loadChronicle(true);
            },
          }),
          showProjPicker
            ? el('div', { style: 'display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--cm-border);' },
                isProjectless
                  ? el('div', { class: 'cm-warn-callout', style: 'padding:8px 10px;font-size:11.4px;', text: `💡 ${t('chatSetNeedProjectHint')}` })
                  : null,
                el('label', { style: 'font-weight:600;font-size:12px;color:var(--cm-fg);', text: t('chatSetProjLbl') }),
                projSelect,
              )
            : null,
        );
      } else if (step === 3) {
        const setMode = async (mk) => {
          await adapter.saveConfig({ targetIde: curIdeKey, injectMode: mk, recordEnabled: true });
          showToast(t('saved'));
          await loadOverview(true);
        };
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:14px;color:var(--cm-fg);', text: t('chatSetStep3Title') }),
          el('div', { class: 'cm-muted', style: 'font-size:11.4px;', text: t('chatSetModeIdeNote', { ide: curIdeLabel }) }),
          makeOptCard({
            active: injectMode === 'every_turn',
            title: t('chatSetModeEveryTitle'),
            sub: t('chatSetModeEverySub'),
            badge: t('chatSetBadgeRec'),
            onclick: () => void setMode('every_turn'),
          }),
          makeOptCard({
            active: injectMode === 'session_start',
            title: t('chatSetModeStartTitle'),
            sub: t('chatSetModeStartSub'),
            onclick: () => void setMode('session_start'),
          }),
          makeOptCard({
            active: injectMode === 'on_demand',
            title: t('chatSetModeRecTitle'),
            sub: t('chatSetModeRecSub'),
            onclick: () => void setMode('on_demand'),
          }),
        );
      } else {
        pushNodes(wrap,
          el('div', { style: 'font-weight:700;font-size:15px;color:var(--cm-emerald);', text: `✓ ${t('chatSetStep4Title')}` }),
          el('div', { class: 'cm-muted', style: 'line-height:1.48;', text: t('chatSetStep4Sub') }),
          el('div', { style: 'display:flex;flex-direction:column;gap:7px;padding:11px 12px;border-radius:10px;background:var(--cm-surface);border:1px solid var(--cm-border);font-size:12.2px;line-height:1.45;color:var(--cm-fg);' },
            el('div', { text: `✓ ${stripQ(t('chatSetPicker'))}: [${curIdeLabel}] ${chatTitleStr}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetScopeLbl'))}: ${isIso ? t('chatSetScopeIsoTitle') : `${t('chatSetScopeProjTitle')} (${curProjLabel})`}` }),
            el('div', { text: `✓ ${stripQ(t('chatSetModeLbl'))}: ${modeHuman}` }),
          ),
          el('div', { class: 'cm-row', style: 'gap:8px;' },
            el('button', {
              type: 'button', class: 'cm-btn sm',
              text: `✂ ${t('tabCompact')}`,
              onclick: () => { state.compactSessionUid = curSid; state.view = 'compact'; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm',
              text: `🚀 ${t('wizOpenBtn')}`,
              onclick: () => { state.wizardStep = 1; state.wizardDone = false; state.view = 'wizard'; render(); },
            }),
          ),
        );
      }

      const footRight = el('div', { class: 'cm-row' });
      if (step < totalSteps) {
        pushNodes(footRight,
          el('button', { type: 'button', class: 'cm-btn primary', 'data-action': 'chatset-next', text: `${t('wizNext')} →`, onclick: () => { state.chatSetStep = step + 1; render(); } }),
        );
      } else {
        pushNodes(footRight,
          el('button', {
            type: 'button', class: 'cm-btn-solid-emerald', 'data-action': 'chatset-done',
            text: `✓ ${t('chatSetDoneBtn')}`,
            onclick: () => {
              if (opts.standaloneBrowser) {
                state.chatSetDone = true;
                state.closeTabBlocked = false;
                render();
              } else {
                state.view = 'chronicle';
                render();
                void loadChronicle(true);
              }
            },
          }),
        );
      }
      pushNodes(wrap,
        el('div', { class: 'cm-panel-head', style: 'padding-top:10px;border-top:1px solid var(--cm-border);' },
          step > 1
            ? el('button', { type: 'button', class: 'cm-btn', 'data-action': 'chatset-back', text: `← ${t('wizBack')}`, onclick: () => { state.chatSetStep = step - 1; render(); } })
            : el('span', {}),
          footRight,
        ),
      );
      return wrap;
    }

    function renderNewIdeBanner() {
      const ov = state.overview;
      if (!ov || !ov.ok || typeof adapter.setupIde !== 'function') return null;
      if (state.view === 'wizard' || state.view === 'chat-settings') return null;
      const apps = ov.desktopApps || {};
      const uiPrefs = ov.uiPrefs || ov.config?.ui || {};
      const dismissed = new Set([
        ...(Array.isArray(uiPrefs.dismissedIdePrompts) ? uiPrefs.dismissedIdePrompts : []),
        ...(Array.isArray(state.dismissedIdePromptsLocal) ? state.dismissedIdePromptsLocal : []),
      ].map((s) => String(s || '').trim().toLowerCase()));

      const pending = [];
      for (const [aid, lbl] of [['antigravity', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude Code'], ['opencode', 'OpenCode'], ['kiro', 'Kiro']]) {
        if (dismissed.has(aid)) continue;
        const info = (apps && !Array.isArray(apps) ? apps[aid] : (Array.isArray(apps) ? apps.find((x) => x.id === aid || x.id?.startsWith(aid)) : null)) || {};
        const isDetected = Boolean(info.detected || info.desktopDetected || info.codeHistoryAvailable || info.installed);
        const isConfigured = Boolean(info.mcpConfigured || info.configured);
        if (isDetected && !isConfigured) {
          pending.push({ id: aid, label: lbl });
        }
      }
      if (!pending.length) return null;
      const namesStr = pending.map((x) => x.label).join(', ');

      return el('div', { class: 'cm-new-ide-banner', 'data-new-ide-banner': pending.map((x) => x.id).join(',') },
        el('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;' },
          el('strong', { style: 'font-size:12.2px;color:var(--cm-emerald);', text: `✨ ${t('newIdeBannerTitle', { ides: namesStr })}` }),
          el('span', { class: 'cm-muted', style: 'font-size:11.3px;line-height:1.38;', text: t('newIdeBannerSub') }),
        ),
        el('div', { class: 'cm-row', style: 'gap:6px;flex-shrink:0;' },
          el('button', {
            type: 'button',
            class: 'cm-btn sm primary',
            'data-action': 'connect-new-ides',
            disabled: state.newIdeBusy,
            text: state.newIdeBusy ? t('loading') : t('newIdeConnectBtn'),
            onclick: async () => {
              state.newIdeBusy = true;
              render();
              try {
                let anyOk = false;
                for (const item of pending) {
                  try {
                    const r = await adapter.setupIde(item.id);
                    if (r?.ok !== false) anyOk = true;
                  } catch {}
                }
                showToast(anyOk ? t('newIdeConnectedToast', { ides: namesStr }) : t('errPrefix') + 'setup failed', !anyOk);
                await loadOverview(true);
              } finally {
                state.newIdeBusy = false;
                render();
              }
            },
          }),
          el('button', {
            type: 'button',
            class: 'cm-btn sm',
            'data-action': 'dismiss-new-ides',
            disabled: state.newIdeBusy,
            text: t('newIdeDismissBtn'),
            onclick: async () => {
              const merged = [...new Set([...dismissed, ...pending.map((x) => x.id)])];
              state.dismissedIdePromptsLocal = merged;
              if (state.overview?.uiPrefs) state.overview.uiPrefs.dismissedIdePrompts = merged;
              if (state.overview?.config?.ui) state.overview.config.ui.dismissedIdePrompts = merged;
              render();
              if (typeof adapter.saveUiPrefs === 'function') {
                try { await adapter.saveUiPrefs({ dismissedIdePrompts: merged }); } catch {}
              }
            },
          }),
        ),
      );
    }

    function getActiveCodexTrustBannerInfo() {
      const ov = state.overview || {};
      const uiPrefs = ov.uiPrefs || ov.config?.ui || {};
      if (state.codexTrustBannerDismissedLocal || uiPrefs.codexTrustBannerDismissed === true) return null;
      const apps = ov.desktopApps || {};
      const isCodexHost = state.hostSource === 'codex';
      const codexDetected = Boolean(isCodexHost || apps.codex?.detected || apps.codex?.desktopDetected);
      if (!codexDetected) return null;
      const diagIde = Array.isArray(state.diagData?.checks)
        ? state.diagData.checks.find((c) => c.id === 'ide_integration')
        : null;
      const ver = state.codexHookVerify || diagIde?.codexVerification || null;
      const st = String(ver?.state || '');
      if (st === 'active_verified' || st === 'trusted_unverified') return null;
      if (st === 'awaiting_trust' || st === 'not_installed') {
        return { state: st, ver };
      }
      // If Codex host hasn't completed probe yet, check static hook status so user sees immediate guidance if hooks missing
      if (isCodexHost && apps.codex?.hooks && !apps.codex.hooks.installed) {
        return { state: 'not_installed', ver: null };
      }
      return null;
    }

    function renderCodexTrustBanner() {
      if (state.view === 'wizard' || state.view === 'chat-settings') return null;
      const info = getActiveCodexTrustBannerInfo();
      if (!info) return null;
      const stKey = info.state;
      const isAwaiting = stKey === 'awaiting_trust';
      return el('div', {
        class: 'cm-warn-callout',
        'data-banner': 'codex-trust',
        style: 'display:flex;flex-direction:column;gap:7px;padding:10px 12px;margin-bottom:8px;border-radius:10px;',
      },
        el('div', { class: 'cm-panel-head', style: 'gap:8px;' },
          el('strong', { style: 'font-size:12.4px;color:var(--cm-amber);', text: `🔐 ${t('codexBannerTitle')}` }),
          el('span', { class: 'cm-host-badge', text: t(`codexState_${stKey}`) }),
        ),
        el('div', { style: 'font-size:11.5px;color:var(--cm-fg);line-height:1.45;', text: t(`codexStateHint_${stKey}`) }),
        el('div', { class: 'cm-row', style: 'gap:6px;flex-wrap:wrap;' },
          !isAwaiting
            ? el('button', {
                type: 'button',
                class: 'cm-btn sm primary',
                'data-action': 'codex-banner-enable',
                disabled: state.codexTrustBannerBusy,
                text: `⚡ ${t('wizAutoEnableBtn')}`,
                onclick: async () => {
                  state.codexTrustBannerBusy = true; render();
                  try {
                    await adapter.saveConfig({ targetIde: 'codex', injectMode: 'every_turn', recordEnabled: true });
                    if (typeof adapter.verifyCodexHooks === 'function') {
                      const r = await adapter.verifyCodexHooks({ force: true });
                      if (r && r.ok) state.codexHookVerify = r;
                    }
                    await loadOverview(true);
                  } finally {
                    state.codexTrustBannerBusy = false; render();
                  }
                },
              })
            : el('button', {
                type: 'button',
                class: 'cm-btn sm primary',
                'data-action': 'codex-banner-verify',
                disabled: state.codexHookVerifyLoading || state.codexTrustBannerBusy,
                text: state.codexHookVerifyLoading ? t('wizAutoVerifying') : `↻ ${t('wizAutoVerifyBtn')}`,
                onclick: async () => {
                  if (typeof adapter.verifyCodexHooks !== 'function') return;
                  state.codexHookVerifyLoading = true; render();
                  try {
                    const r = await adapter.verifyCodexHooks({ force: true });
                    if (r && r.ok) {
                      state.codexHookVerify = r;
                      if (r.state === 'trusted_unverified' || r.state === 'active_verified') {
                        showToast(`✓ ${t('codexBannerVerifiedToast')}`);
                      }
                    }
                  } finally {
                    state.codexHookVerifyLoading = false; render();
                  }
                },
              }),
          el('button', {
            type: 'button',
            class: 'cm-btn sm',
            'data-action': 'codex-banner-dismiss',
            disabled: state.codexTrustBannerBusy,
            text: t('codexBannerDismissBtn'),
            onclick: async () => {
              state.codexTrustBannerDismissedLocal = true;
              if (state.overview?.uiPrefs) state.overview.uiPrefs.codexTrustBannerDismissed = true;
              if (state.overview?.config?.ui) state.overview.config.ui.codexTrustBannerDismissed = true;
              render();
              if (typeof adapter.saveUiPrefs === 'function') {
                try { await adapter.saveUiPrefs({ codexTrustBannerDismissed: true }); } catch {}
              }
            },
          }),
        ),
      );
    }

    function render() {
      if (!root) return;
      root.innerHTML = '';
      const isStandaloneGuide = Boolean(opts.standaloneBrowser && (state.view === 'wizard' || state.view === 'chat-settings'));
      if (!opts.hideTopbar && !isStandaloneGuide) {
        root.append(renderStickyTopbar());
      }
      const body = el('div', { class: 'cm-body' });
      const newIdeBanner = renderNewIdeBanner();
      if (newIdeBanner) body.append(newIdeBanner);
      const codexTrustBanner = renderCodexTrustBanner();
      if (codexTrustBanner) body.append(codexTrustBanner);

      if (state.view === 'wizard') body.append(renderWizardView());
      else if (state.view === 'chat-settings') body.append(renderChatSettingsView());
      else if (state.view === 'chronicle') body.append(renderChronicleView());
      else if (state.view === 'search') body.append(renderSearchView());
      else if (state.view === 'compact') body.append(renderCompactView());
      else body.append(renderSettingsView());

      root.append(body);
      const wn = renderWhatsNewCard();
      if (wn) root.append(wn);
      const tour = renderTourModal();
      if (tour) root.append(tour);
      const stToast = renderStarPromptToast();
      if (stToast) root.append(stToast);
      emitHeaderSnapshot();
    }

    // Close floating language dropdown, Tour & Spotlight modal on Escape or outside click
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (state.showTour) { state.showTour = false; render(); }
          else if (state.showWhatsNew) closeWhatsNew(true);
          else if (state.langMenuOpen) { state.langMenuOpen = false; render(); }
        }
      });
      document.addEventListener('click', (e) => {
        if (state.langMenuOpen && !e.target?.closest?.('.cm-lang-wrap')) {
          state.langMenuOpen = false;
          render();
        }
      });
    }

    // Reactive live sync (SSE push when available + debounced focus/visibility sync, 0 polling!)
    let liveRefreshTimer = null;
    function scheduleSilentRefresh() {
      const ae = typeof document !== 'undefined' ? document.activeElement : null;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
      if (liveRefreshTimer) clearTimeout(liveRefreshTimer);
      liveRefreshTimer = setTimeout(async () => {
        liveRefreshTimer = null;
        await loadOverview(true);
        if (state.view === 'chronicle') await loadChronicle(true);
      }, 250);
    }
    if (typeof adapter.subscribeEvents === 'function') {
      try {
        adapter.subscribeEvents(() => { state.liveConnected = true; scheduleSilentRefresh(); });
        state.liveConnected = true;
      } catch {}
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const onRegainFocus = () => {
        if (document.hidden) return;
        const now = Date.now();
        if (now - state.lastFocusSyncAt < 1500) return;
        state.lastFocusSyncAt = now;
        scheduleSilentRefresh();
      };
      window.addEventListener('focus', onRegainFocus);
      document.addEventListener('visibilitychange', onRegainFocus);
    }

    const controller = {
      state,
      render,
      loadOverview,
      loadChronicle,
      setLang,
      dismissStarPrompt,
      openWrappedPage,
      setView(nextView, viewOpts = {}) {
        const v = nextView === 'media' ? 'search' : String(nextView || 'chronicle');
        state.view = v;
        if (v === 'wizard') { state.wizardDone = false; state.closeTabBlocked = false; }
        if (v === 'chat-settings') { state.chatSetStep = 1; state.chatSetDone = false; state.chatSetWantProject = false; state.closeTabBlocked = false; }
        if (nextView === 'media') state.searchScope = 'media';
        if (viewOpts.settingsTab) state.settingsTab = viewOpts.settingsTab;
        if (viewOpts.chrDrawer !== undefined) state.chrDrawer = viewOpts.chrDrawer;
        state.langMenuOpen = false;
        render();
        if (v === 'chronicle' || v === 'chat-settings') void loadChronicle(false);
        else if (v === 'search' && state.searchScope === 'media') void loadMedia();
        else if (v === 'compact') {
          const ov = state.overview || {};
          if (!state.compactData && !ov.activeSession?.isNewEmptyChat && (ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off'))) {
            void runCompactAnalyze();
          }
        }
      },
      async init(initialPayload = null) {
        if (initialPayload && initialPayload.ok) {
          state.overview = initialPayload;
          applyUiPrefsFromOverview(initialPayload);
          if (initialPayload.hostSource) state.hostSource = initialPayload.hostSource;
          if (initialPayload.initialTab) {
            if (initialPayload.initialTab === 'media') { state.view = 'search'; state.searchScope = 'media'; }
            else state.view = initialPayload.initialTab;
          }
          if (initialPayload.initialQuery) state.searchQuery = initialPayload.initialQuery;
          if (initialPayload.activeSession?.isNewEmptyChat) {
            state.sessionUid = '';
            state.compactSessionUid = '';
          } else {
            if (initialPayload.activeSession?.sessionUid) state.sessionUid = initialPayload.activeSession.sessionUid;
            state.compactSessionUid = state.sessionUid || (opts.allowSessionPicker !== false ? (initialPayload.recentSessions?.[0]?.session_uid || '') : '');
          }
          if (initialPayload.activeSession?.projectKey) state.projectKey = initialPayload.activeSession.projectKey;
          else if (initialPayload.initialWorkspace) state.projectKey = initialPayload.initialWorkspace;
          render();
        } else {
          await loadOverview(false);
        }
        if (state.view === 'chronicle' || state.view === 'chat-settings') await loadChronicle(false);
        else if (state.view === 'search' && state.searchScope === 'media') await loadMedia();
        else if (state.view === 'search' && state.searchQuery) await runSearch();
        else if (state.view === 'compact') {
          const ov = state.overview || {};
          if (ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off')) await runCompactAnalyze();
        }
        // Silent background self-check 2.5s after mount so topbar ⚠ activates automatically if any subsystem failed
        if (typeof adapter.getDiagnostics === 'function') {
          setTimeout(() => { if (!state.diagData && !state.diagLoading) void loadDiagnostics(true); }, 2500);
        }
        // Fast Codex hook verification on mount (0-ms fast-path if already active; 60s cached if awaiting Trust)
        if (typeof adapter.verifyCodexHooks === 'function') {
          const ovNow = state.overview || {};
          const uiNow = ovNow.uiPrefs || ovNow.config?.ui || {};
          const codexHere = state.hostSource === 'codex' || Boolean(ovNow.desktopApps?.codex?.detected);
          if (codexHere && uiNow.codexTrustBannerDismissed !== true && !state.codexHookVerify && !state.codexHookVerifyLoading) {
            state.codexHookVerifyLoading = true;
            Promise.resolve(adapter.verifyCodexHooks({ force: false }))
              .then((r) => { if (r && r.ok) state.codexHookVerify = r; })
              .catch(() => {})
              .finally(() => { state.codexHookVerifyLoading = false; render(); });
          }
        }
      },
      setContext({ sessionUid, projectKey, hostSource, isNewEmptyChat } = {}) {
        const mySwitch = ++chatSwitchSeq;
        if (hostSource) state.hostSource = hostSource;
        state.pinnedLiveRoute = true;
        state.liveIsNewEmptyChat = Boolean(isNewEmptyChat);
        state.switchingChat = true;
        if (sessionUid !== undefined || isNewEmptyChat !== undefined) {
          state.sessionUid = state.liveIsNewEmptyChat ? '' : String(sessionUid || '');
          state.compactSessionUid = state.sessionUid;
          state.compactData = null;
          state.compactPlan = null;
          state.compactStats = null;
          state.chronicle = null;
        }
        state.projectKey = projectKey !== undefined ? String(projectKey || '') : '';
        render();
        void Promise.all([loadOverview(true), loadChronicle(true)]).finally(() => {
          if (mySwitch === chatSwitchSeq) {
            state.switchingChat = false;
            render();
          }
        });
      },
    };

    render();
    return controller;
  }

  globalScope.mountCrossmemUnifiedUi = mountCrossmemUnifiedUi;
})(typeof window !== 'undefined' ? window : globalThis);
