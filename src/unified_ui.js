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
    html { scroll-padding-top: calc(var(--cm-topbar-h) + 10px); scrollbar-gutter: stable; }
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
    .cm-ctx-mini-bar.is-compacted {
      border-color: var(--cm-emerald-bd);
      background: color-mix(in srgb, var(--cm-emerald) 14%, var(--cm-hover));
      color: var(--cm-emerald);
    }
    .cm-ctx-mini-saved {
      display: inline-flex; align-items: center;
      padding: 1px 5px; border-radius: 9999px;
      background: color-mix(in srgb, var(--cm-emerald) 20%, transparent);
      color: var(--cm-emerald);
      font-size: 10px; font-weight: 700; line-height: 1.2;
    }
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

    /* Context X-Ray. The main scale is relative to the window, each detail to the used tokens. */
    .cm-panel.cm-context {
      font-size: 13px; line-height: 1.4; gap: 14px; color: var(--cm-fg);
      font-variant-numeric: tabular-nums; container: cm-context / inline-size;
    }
    .cm-context :is(button, [role="meter"]) { font: inherit; color: inherit; }
    .cm-context button { cursor: pointer; }
    .cm-context button:focus-visible { outline: 2px solid var(--cm-indigo); outline-offset: 2px; }
    .cm-context .cm-svg { display: inline-flex; flex: none; align-items: center; }
    .cm-context .cm-svg svg { width: 15px; height: 15px; }
    .cm-usage-head, .cm-usage-title, .cm-usage-summary, .cm-usage-label,
    .cm-usage-bar-label, .cm-usage-item, .cm-usage-meta, .cm-usage-action {
      display: flex; align-items: center; gap: 8px; min-width: 0;
    }
    .cm-usage-head { gap: 10px; }
    .cm-context .cm-usage-chat {
      display:flex; align-items:center; gap:7px; width:100%; min-width:0; margin-top:-6px;
      padding:2px 0; background:none; border:0; text-align:start; color:var(--cm-fg);
      font:600 13px/1.45 var(--cm-font); border-radius:5px;
    }
    .cm-usage-chat-name { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; min-width:0; }
    .cm-usage-chat .cm-svg { color:var(--cm-muted); }
    .cm-usage-chat[data-side="true"] .cm-svg:first-child { color:var(--cm-purple); }
    .cm-usage-chat[aria-expanded="true"] .cm-svg:last-child { transform:rotate(180deg); }
    .cm-context button.cm-usage-chat:hover, .cm-context button.cm-usage-chat:hover .cm-svg { color:var(--cm-indigo); }
    .cm-usage-title { color: var(--cm-fg); font-weight: 600; font-size: 15px; letter-spacing: -.14px; margin-right: auto; }
    .cm-usage-title .cm-svg { color: var(--cm-emerald); }
    .cm-usage-model { min-width: 0; max-width: 55%; padding: 3px 8px; border-radius: 7px;
      font: 600 12px/1.4 ui-monospace, Consolas, monospace;
      overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
      border: 1px solid var(--cm-border); background: var(--cm-hover); }
    .cm-usage-summary { gap: 10px; align-items: baseline; flex-wrap: wrap; }
    .cm-usage-pct { font-size: 31px; line-height: 1.1; letter-spacing: -.035em; font-weight: 700; }
    .cm-usage-status, .cm-usage-saving { font-size: 12px; font-weight: 600; border-radius: 16px;
      padding: 2px 9px; color: var(--cm-level, var(--cm-emerald)); background: var(--cm-hover); }
    .cm-usage-compacted {
      display: inline-flex; align-items: center; gap: 6px; align-self: flex-start;
      padding: 4px 10px; border-radius: 9999px;
      border: 1px solid var(--cm-emerald-bd);
      background: var(--cm-emerald-bg);
      color: var(--cm-emerald);
      font-size: 12px; font-weight: 650; font-variant-numeric: tabular-nums;
    }
    .cm-usage-compacted .cm-svg { width: 13px; height: 13px; flex-shrink: 0; }
    .cm-usage-count { margin-left: auto; color: var(--cm-muted); font-size: 14px; white-space: nowrap; }
    .cm-context strong { font-weight: 650; color: var(--cm-fg); }
    .cm-usage-scale, .cm-usage-meta, .cm-usage-action {
      width: 100%; text-align: left; padding: 11px 12px; border-radius: 11px;
      border: 1px solid var(--cm-border); background: var(--cm-hover);
    }
    .cm-context button:is(.cm-usage-scale,.cm-usage-action):hover { background: var(--cm-card); border-color: var(--cm-border-strong); }
    .cm-usage-track { position: relative; display: flex; height: 10px;
      border-radius: 8px; background: color-mix(in srgb, var(--cm-muted) 15%, var(--cm-bg)); }
    .cm-usage-track > i { display: block; height: 100%; background: var(--cm-cat); }
    .cm-usage-track > i:first-child { border-radius: 8px 0 0 8px; }
    .cm-usage-track > i:last-child { border-top-right-radius: 8px; border-bottom-right-radius: 8px; }
    .cm-usage-track[data-threshold]::after { content: ""; position: absolute; inset: -3px auto -3px var(--cm-threshold);
      border-radius: 2px; width: 2px; background: var(--cm-muted); opacity: .85; }
    .cm-usage-bar-label { margin-top: 11px; justify-content: space-between; flex-wrap: wrap; color: var(--cm-muted); }
    .cm-usage-bar-label strong { display: inline-flex; align-items: center; gap: 6px; }
    .cm-usage-scale[aria-expanded="true"] .cm-svg { transform: rotate(180deg); }
    .cm-usage-grid { display: grid; gap: 10px 18px; grid-template-columns: repeat(2, minmax(0,1fr)); }
    .cm-usage-grid.expanded { grid-template-columns: 1fr; row-gap: 12px; }
    .cm-usage-item { gap: 6px; justify-content: space-between; color: var(--cm-muted); }
    .cm-usage-item .cm-svg { color: var(--cm-cat); }
    .cm-usage-item strong { margin-left: auto; white-space: nowrap; }
    .cm-usage-label { gap: 6px; overflow-wrap: anywhere; }
    .expanded .cm-usage-label { color: var(--cm-fg); font-weight: 600; }
    .cm-usage-grid .cm-usage-track { height: 6px; margin: 5px 0; }
    .cm-usage-note { font-size: 12px; color: var(--cm-muted); }
    [data-compact-status]:not([hidden]) { line-height: 1.4; color: var(--cm-fg); }
    button[aria-describedby="cm-compact-status"]:disabled { opacity: .55; cursor: not-allowed; }
    .cm-usage-meta { justify-content: space-between; flex-wrap: wrap; gap: 5px 8px; color: var(--cm-muted);
      padding: 8px 10px; font-size: 12px; border: none; }
    .cm-usage-meta span { display: inline-flex; align-items: center; gap: 4px; }
    .cm-usage-meta .cm-svg { color: var(--cm-emerald); }
    .cm-usage-action .cm-svg { color: var(--cm-amber); }
    .cm-usage-action .cm-usage-saving { margin-left: auto; flex: none; }
    .cm-context button.cm-usage-action { font-weight: 650; font-size: 13.5px; padding-block: 12px; }
    @container cm-context (max-width: 335px) {
      .cm-usage-grid { grid-template-columns: 1fr; }
      .cm-usage-head { flex-wrap: wrap; }
      .cm-usage-model { order: 1; max-width: 100%; }
      .cm-usage-action { flex-wrap: wrap; }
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
    :is(.cm-pill, strong) > .cm-beta-pill { margin-inline-start: 5px; }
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
    .cm-sc-pop-reason { color: inherit; line-height: 1.42; }
    .cm-sc-pop-meta {
      margin-top: 6px; padding-top: 5px; border-top: 1px solid rgba(148, 163, 184, 0.28);
      font-size: 10.8px; color: inherit; opacity: .78; display: flex; flex-direction: column; gap: 3px;
    }
    .cm-sc-pop-foot {
      margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(148, 163, 184, 0.28);
      display: flex; align-items: center; justify-content: flex-end; gap: 8px;
    }
    .cm-sc-pop-report {
      appearance: none; border: none; background: transparent; padding: 0;
      color: #93c5fd; font: 600 11px/1.2 var(--cm-font); cursor: pointer;
      text-decoration: underline; text-underline-offset: 2px;
    }
    .cm-sc-pop-report:hover, .cm-sc-pop-report:focus-visible { color: #bfdbfe; outline: none; }
    .cm-diag-privacy-warn {
      font-size: 11px; line-height: 1.38; padding: 6px 8px; border-radius: 8px;
      background: var(--cm-amber-bg); border: 1px solid var(--cm-amber-bd); color: var(--cm-amber);
    }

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
    /* The panel owns the height budget. Only the middle track may scroll. */
    .cm-panel.cm-sc-ready {
      max-height: var(--cm-compact-height, min(664px, calc(100dvh - 96px)));
      min-height: 0; gap: 8px; overflow: hidden; box-sizing: border-box;
    }
    .cm-sc-ready > :not(.cm-sc-scroll) { flex: none; min-width: 0; }
    .cm-sc-ready > .cm-sticky-hdr { position: static; }
    .cm-sc-summary { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .cm-sc-scroll {
      flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
      scrollbar-width: thin; padding-right: 3px; overflow-wrap: anywhere;
    }
    .cm-sc-scroll > * { flex-shrink: 0; }
    .cm-sc-dock { display: flex; flex-direction: column; gap: 8px; }
    .cm-sc-dock .cm-row { min-width: 0; }
    .cm-sc-ready .cm-sc-card { min-width: 0; }
    @media (max-height: 610px), (max-width: 430px) {
      .cm-sc-ready > .cm-sc-summary, .cm-sc-ready > .cm-sc-modelbar,
      .cm-sc-ready > .cm-sc-legend, .cm-sc-ready .cm-beta-pill { display: none; }
      .cm-sc-ready, .cm-sc-dock { gap: 5px !important; }
      .cm-sc-ready .cm-sc-footer { gap: 4px; }
      .cm-sc-ready .cm-panel-head { flex-wrap: wrap; }
    }
    .cm-quick-list { display:flex; flex-direction:column; }
    .cm-quick-list > button.cm-info-link-row {
      color:var(--cm-fg); padding:12px 9px; border:0; border-radius:7px;
      font-size:12.5px; background:transparent; text-align:left;
    }
    .cm-quick-list > button.cm-info-link-row:hover { background:var(--cm-hover); }
    .cm-quick-list > button + button { border-top:1px solid var(--cm-border); }
    .cm-auto-state { display:flex; flex-direction:column; gap:5px; align-items:stretch; }
    .cm-auto-state .cm-btn { justify-content:center; white-space:normal; padding:10px; }
    .cm-auto-state .cm-btn:disabled { opacity:1; cursor:default; }
    .cm-auto-state .cm-ready { color:var(--cm-emerald); border-color:var(--cm-emerald-bd); }
    .cm-auto-state .cm-muted { text-align:center; }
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
    .cm-sc-progress {
      display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 14px;
      border: 1px solid var(--cm-border); border-radius: 12px; background: var(--cm-card);
      font-variant-numeric: tabular-nums;
    }
    .cm-sc-progress-line, .cm-sc-progress-foot {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .cm-sc-progress-line { font-size: 13px; font-weight: 600; color: var(--cm-fg); }
    .cm-sc-progress-pct { color: var(--cm-emerald); flex: none; }
    .cm-sc-progress-track {
      position: relative; height: 8px; border-radius: 8px; overflow: hidden; background: rgba(148,163,184,.18);
    }
    .cm-sc-progress-fill {
      height: 100%; background: var(--cm-emerald-solid); border-radius: inherit; position: relative;
      overflow: hidden; transition: width .45s ease;
    }
    @media (prefers-reduced-motion: no-preference) {
      .cm-sc-progress-track:not([aria-valuenow])::after, .cm-sc-progress-track[aria-valuenow="0"]::after {
        content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, var(--cm-emerald), transparent);
        opacity: .5; animation: cm-sc-progress-light 1.65s linear infinite; transform: translateX(-100%);
      }
      .cm-sc-progress-fill::after {
        content: ""; position: absolute; inset: 0; transform: translateX(-100%);
        background: linear-gradient(100deg,transparent 20%,rgba(255,255,255,.35),transparent 80%);
        animation: cm-sc-progress-light 1.65s linear infinite;
      }
      @keyframes cm-sc-progress-light { to { transform: translateX(100%); } }
    }
    .cm-sc-progress-foot { flex-wrap: wrap; color: var(--cm-muted); font-size: 12px; }
    .cm-sc-progress-model { display: flex; align-items: center; gap: 5px; min-width: 0; flex: 1; }
    .cm-sc-progress-model .cm-svg { color: var(--cm-amber); flex: none; }
    .cm-sc-progress-model span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cm-sc-elapsed { white-space: nowrap; }
    .cm-sc-progress-foot:has(button) { border-top: 1px solid var(--cm-border); padding-top: 10px; }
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
    .cm-sc-seg-wrap { display: inline-flex; align-items: center; gap: 5px; flex-wrap: nowrap; }
    .cm-sc-seg-group {
      display: inline-flex; align-items: center; gap: 2px;
      padding: 2px; border-radius: 8px;
      background: rgba(0, 0, 0, 0.24); border: 1px solid var(--cm-border);
    }
    [data-theme="light"] .cm-sc-seg-group { background: rgba(15, 23, 42, 0.06); }
    .cm-sc-seg-btn {
      appearance: none; border: 1px solid transparent; background: transparent;
      display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 9px; border-radius: 6px;
      color: var(--cm-muted); font: 600 11px/1.1 var(--cm-font); cursor: pointer;
      transition: background .12s, color .12s, border-color .12s;
    }
    .cm-sc-seg-btn:hover { color: var(--cm-fg); }
    .cm-sc-rec-dot {
      width: 4px; height: 4px; border-radius: 999px; flex: none;
      background: currentColor; opacity: .55;
    }
    .cm-sc-seg-btn.on-keep .cm-sc-rec-dot,
    .cm-sc-seg-btn.on-brief .cm-sc-rec-dot,
    .cm-sc-seg-btn.on-drop .cm-sc-rec-dot { opacity: .95; }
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
    .cm-sc-env-note {
      font-size: 11px; line-height: 1.35; color: var(--cm-muted);
      padding: 5px 8px; border-radius: 8px;
      background: rgba(148, 163, 184, 0.08); border: 1px solid var(--cm-border);
    }
    .cm-sc-actions { display: inline-flex; align-items: stretch; gap: 6px; flex-wrap: wrap; }
    .cm-sc-action-btn {
      display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
      min-height: 36px; padding: 5px 12px;
      background: var(--cm-card); border: 1px solid var(--cm-border-strong); color: var(--cm-fg);
      font-weight: 600;
    }
    .cm-sc-action-btn:hover:not(:disabled) {
      border-color: var(--cm-emerald-bd); background: var(--cm-hover);
    }
    .cm-sc-btn-lbl { font-size: 12px; line-height: 1.15; }
    .cm-sc-rec-tag {
      font-size: 9.5px; line-height: 1.1; font-weight: 600; color: var(--cm-muted); letter-spacing: 0.01em;
    }
    .cm-btn.ghost { background: transparent; border-color: transparent; color: var(--cm-muted); }
    .cm-btn.ghost:hover:not(:disabled) { background: var(--cm-hover); color: var(--cm-fg); border-color: transparent; }
    .cm-btn-solid-emerald {
      appearance: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      background: var(--cm-emerald-solid); color: #052e16;
      border: 1px solid var(--cm-emerald); border-radius: var(--cm-control-radius, 9px);
      min-height: 32px; padding: 7px 14px; font: 700 12.5px/1.1 var(--cm-font);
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
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px;
      padding: 4px; border-radius: 10px;
      background: var(--cm-card); border: 1px solid var(--cm-border);
    }
    .cm-set-tab {
      appearance: none; position: relative;
      display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 5px;
      padding: 7px 4px; border-radius: 8px; border: 1px solid transparent;
      background: transparent; color: var(--cm-muted);
      font: 600 12px/1.25 var(--cm-font); cursor: pointer; overflow-wrap:anywhere;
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
    .cm-wrapped-sub { font-size: 10.8px; color: var(--cm-muted); white-space: normal; line-height: 1.4; }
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
    .cm-job-row {
      display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:10px 0;
      border-top:1px solid var(--cm-border); font-size:12px; overflow-wrap:anywhere;
    }
    .cm-job-row .cm-settings-copy { flex:1 1 170px; display:grid; gap:4px; }
    .cm-job-row[data-job-status="failed"] strong { color:var(--cm-danger); }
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
    sideChat: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4v10a2 2 0 0 0 2 2h12m-5-5 5 5-5 5"/></svg>',
    gauge: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>',
    base: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>',
    tools: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    media: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    scissors: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>',
    chevron: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><polyline points="6 9 12 15 18 9"/></svg>',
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
    x: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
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
    const css = STYLES + `/* @crossmem-styles */`;
    const st = existing || document.createElement('style');
    st.id = 'cm-unified-ui-styles';
    if (st.textContent !== css) st.textContent = css;
    if (!existing) target.appendChild(st);
  }

  let tipSeq = 0;
  function installTooltipSupport(signal) {
    const probe = document.createElement('div');
    try { probe.popover = 'hint'; } catch {}
    if (probe.popover !== 'hint') {
      document.addEventListener('beforetoggle', (ev) => {
        const tgt = ev.target;
        if (tgt && tgt.getAttribute && tgt.getAttribute('popover') === 'hint' && ev.newState === 'open') {
          try { tgt.popover = 'auto'; } catch {}
        }
      }, { capture: true, signal });
    }
    document.addEventListener('toggle', (ev) => {
      const tgt = ev.target;
      if (!tgt || !tgt.id || !tgt.classList || !tgt.classList.contains('cm-tip-pop')) return;
      const isOpen = ev.newState === 'open';
      document.querySelectorAll(`[popovertarget="${CSS.escape(tgt.id)}"], [interestfor="${CSS.escape(tgt.id)}"]`).forEach((btn) => {
        btn.setAttribute('aria-expanded', String(isOpen));
      });
    }, { capture: true, signal });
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

  function makeInfoPop({ label = 'i', ariaLabel = 'Info', title = '', btnClass = '', popClass = '', btnAttrs = {}, buildBody }) {
    const id = `cm-tip-${++tipSeq}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = ['cm-tip-btn', btnClass].filter(Boolean).join(' ');
    btn.textContent = label;
    btn.setAttribute('aria-label', ariaLabel || title || 'Info');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', id);
    for (const [k, v] of Object.entries(btnAttrs || {})) {
      if (v !== undefined && v !== null && v !== false) btn.setAttribute(k, String(v));
    }

    const pop = document.createElement('div');
    pop.id = id;
    pop.setAttribute('popover', 'auto');
    pop.setAttribute('role', 'dialog');
    pop.className = ['cm-tip-pop', popClass].filter(Boolean).join(' ');
    if (title) {
      const h = document.createElement('div');
      h.className = 'cm-tip-pop-title';
      h.textContent = title;
      pop.appendChild(h);
    }

    let closeTimer = null;
    let pinned = false;
    const isOpen = () => (typeof pop.showPopover === 'function' ? pop.matches(':popover-open') : pop.style.display === 'block');
    const hidePop = () => {
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      pinned = false;
      try {
        if (typeof pop.hidePopover === 'function') {
          if (pop.matches(':popover-open')) pop.hidePopover();
        } else {
          pop.style.display = 'none';
        }
      } catch {}
      btn.setAttribute('aria-expanded', 'false');
    };
    const showPop = (pin = false) => {
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      if (pin) pinned = true;
      try {
        if (typeof pop.showPopover === 'function') {
          if (!pop.matches(':popover-open')) pop.showPopover();
        } else {
          pop.style.display = 'block';
        }
        positionTipFallback(btn, pop);
        btn.setAttribute('aria-expanded', 'true');
      } catch {}
    };
    const scheduleHide = () => {
      if (pinned) return;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => { if (!pinned) hidePop(); }, 240);
    };

    if (typeof buildBody === 'function') {
      const built = buildBody({ close: hidePop });
      if (built) pop.append(built);
    }

    pop.addEventListener('toggle', (ev) => {
      const open = ev.newState === 'open';
      if (!open) pinned = false;
      btn.setAttribute('aria-expanded', String(open));
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen() && pinned) hidePop();
      else showPop(true);
    });
    btn.addEventListener('mouseenter', () => { if (!isOpen()) showPop(false); else if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; } });
    btn.addEventListener('mouseleave', scheduleHide);
    btn.addEventListener('focus', () => showPop(false));
    btn.addEventListener('blur', () => {
      setTimeout(() => {
        if (!pinned && !pop.contains(document.activeElement)) scheduleHide();
      }, 20);
    });
    pop.addEventListener('mouseenter', () => { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; } });
    pop.addEventListener('mouseleave', scheduleHide);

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
    const stringsMap = globalScope.CROSSMEM_I18N?.strings || {};
    const dict = stringsMap[lang] || stringsMap.en || {};
    if (k === 'active') return [dict.badgeActive || 'Active', 'active'];
    if (k === 'decision') return [dict.badgeDecision || 'Decision', 'decision'];
    if (k === 'rule') return [dict.badgeRule || 'Rule', 'rule'];
    if (k === 'todo' || k === 'bug') return [dict.badgeTodo || 'Todo', 'todo'];
    if (k === 'done') return [dict.badgeDone || 'Done', 'done'];
    if (k === 'dead_end') return [dict.badgeObsolete || 'Obsolete', 'done'];
    return [k, 'done'];
  }

  function mountCrossmemUnifiedUi(adapter, opts = {}) {
    injectStylesOnce(opts.styleRoot || null);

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
    const foreground = new Set();

    const state = {
      lang: initialLang,
      secondaryLang: initialLang !== 'en' ? initialLang : 'ru',
      langManual: false,
      langMenuOpen: false,
      view: initView, // 'chronicle' | 'search' | 'context' | 'compact' | 'settings' | 'wizard' | 'chat-settings'
      contextExpanded: false,
      contextBranchesOpen: false,
      liveChat: null,
      compactReturnView: 'chronicle',
      settingsTab: 'preferences',
      modelsScope: 'all', // 'all' (global across all IDEs by default) | 'ide' (current IDE override)
      diagData: null,
      diagDismissedSig: (() => { try { return sessionStorage.getItem('cm_diag_dismissed_sig') || ''; } catch { return ''; } })(),
      diagLoading: false,
      diagRepairing: false,
      diagExpanded: false,
      diagReportOpen: false,
      diagPrivacyWarn: false,
      diagNote: '',
      diagSending: false,
      diagSendResult: null,
      diagReportBundle: null,
      submittedReports: null,
      submittedReportsLoading: false,
      submittedReportsRequested: false,
      reportReplyDrafts: {},
      reportReplyBusy: {},
      connFormDraft: { label: '', baseUrl: '', apiKey: '', model: '' },
      geminiKeyDraft: { label: '', key: '' },
      wizardWidgets: null,
      wizardStep: 1,
      wizardAutoChecked: false,
      wizardBusy: false,
      wizardKeyMsg: '',
      newIdeBusy: false,
      dismissedIdePromptsLocal: [],
      memoryActionBusy: false,
      memoryFallback: false,
      get busy() { return foreground.size > 0; },
      vecPollTimer: null,
      overview: null,
      chronicle: null,
      chronicleLoading: false,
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
      hostSource: opts.hostSource || (opts.allowSessionPicker && opts.initialSessionUid?.includes(':')
        ? opts.initialSessionUid.split(':')[0] : ''),
      sessionUid: opts.initialSessionUid || '',
      pinnedLiveRoute: false,
      liveIsNewEmptyChat: false,
      projectKey: opts.initialProjectKey || '',
      // Chronicle UI
      plane: 'plane1',
      chrViewScope: 'all', chrViewSource: 'all', chrViewQuery: '', chrViewPinned: false,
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
      // Settings & Updater
      connFormProto: '',
      showAddGeminiKey: false,
      showInfoLangGrid: false,
      updateBusy: false,
      cliRefreshing: false,
      liveConnected: false,
      lastFocusSyncAt: 0,
      toastTimer: null,
      wizardTargetIde: opts.hostSource || '', // 'all' | 'agy' | 'codex' | 'opencode' | 'claude' | 'kiro'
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
      // A standalone overview may be populated from the last indexed session.
      // Its source isn't evidence that the user opened Wrapped from that IDE.
      const entry = String(opts.hostSource || adapter.getWrappedHost?.() || state.overview?.wrappedHost || '').trim().toLowerCase();
      const host = entry === 'antigravity' ? 'agy' : entry;
      const defaultSource = ['agy', 'codex', 'claude', 'opencode', 'kiro'].includes(host) ? host : 'all';
      params.set('sources', extra.sources == null ? defaultSource : String(extra.sources).trim() || 'all');
      if (extra.period) params.set('period', String(extra.period));
      if (extra.from) params.set('from', String(extra.from));
      if (extra.to) params.set('to', String(extra.to));
      if (extra.scope) params.set('scope', String(extra.scope));
      if (extra.project) params.set('project', String(extra.project));
      if (extra.chats) params.set('chats', String(extra.chats));
      if (extra.format) params.set('format', String(extra.format));
      if (extra.slide) params.set('slide', String(extra.slide));
      if (typeof adapter.openWrapped === 'function') {
        void adapter.openWrapped({ lang: state.lang || 'en', year: yr, ...extra, query: params.toString() });
        showToast(t('wrappedOpening'));
        return;
      }
      // A sidecar or MCP App is served in a separate origin without /wrapped.
      const port = Number(state.overview?.wrappedPort);
      const origin = opts.standaloneBrowser ? '' : 'http://127.0.0.1:' +
        (Number.isInteger(port) && port > 0 && port < 65536 ? port : 39229);
      openExternal(`${origin}/wrapped?${params.toString()}`);
    }

    function buildStarReceiptText(ov = state.overview) {
      const uv = ov?.usageValue;
      const rc = uv?.receipt;
      if (!rc) return '';
      const parts = [];
      if (rc.searchCount > 0) parts.push(t('starReceiptSearches', { n: rc.searchCount, ms: rc.avgSearchMs || 18 }));
      if (rc.agentMcpCalls > 0) parts.push(t('starReceiptAgents', { n: rc.agentMcpCalls }));
      if (rc.cardsCount > 0) parts.push(t('starReceiptMemory', { n: rc.cardsCount }));
      if (!parts.length) return '';
      const dual = (state.hostSource === 'agy' && (uv.bothRepos ?? true)) ? ` ${t('starReceiptDualHint')}` : '';
      return `${t('starReceiptIntro')} ${parts.join(', ')}.${dual}`;
    }

    function dismissStarPrompt({ openRepo = false, openBoth = false, repoUrl = '', showThanks = false } = {}) {
      state.showStarPrompt = false;
      state.starPromptChecked = true;
      try { localStorage.setItem('crossmem_star_prompt_done', '1'); } catch {}
      if (state.overview?.uiPrefs) state.overview.uiPrefs.starPromptDone = true;
      if (state.overview?.config?.ui) state.overview.config.ui.starPromptDone = true;
      if (state.overview?.usageValue) state.overview.usageValue.due = false;
      void adapter.saveUiPrefs({ starPromptDone: true });
      const cmUrl = LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem';
      const agyUrl = 'https://github.com/WiseYaroslav28/antigravity-features-v2';
      if (openBoth) {
        openExternal(agyUrl);
        setTimeout(() => openExternal(cmUrl), 220);
      } else if (repoUrl) {
        openExternal(repoUrl);
      } else if (openRepo) {
        openExternal(state.hostSource === 'agy' ? agyUrl : cmUrl);
      }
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
            if (!disposed && state.view === 'settings' && state.settingsTab === 'search') render();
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
      if (!state.starPromptChecked && ov?.ok) {
        let localDone = false;
        try { localDone = localStorage.getItem('crossmem_star_prompt_done') === '1'; } catch {}
        if (ui.starPromptDone || localDone) {
          state.starPromptChecked = true;
          state.showStarPrompt = false;
        } else if (ov.usageValue && typeof ov.usageValue.due === 'boolean') {
          if (ov.usageValue.due) {
            state.starPromptChecked = true;
            state.showStarPrompt = true;
          }
        } else {
          state.starPromptChecked = true;
          const firstSeen = Number(ui.firstSeenAt || 0);
          const starMinAge = Number(i18nBundle.starMinAgeMs || (72 * 60 * 60 * 1000));
          const starOldEnough = firstSeen > 0 && (Date.now() - firstSeen) >= starMinAge;
          const ideKey = ov.hostSource || state.hostSource;
          const configured = Boolean(
            wizardPreferences(ideKey)?.wizardCompleted
            || ui.wizardCompleted
            || ov.hasAiProvider
            || ov.searchPrefs?.vectorEnabled
          );
          if (starOldEnough && configured) {
            state.showStarPrompt = true;
          }
        }
      }
      const ide = ov.hostSource || state.hostSource;
      if (ov?.ok && ide && state.wizardAutoChecked !== ide) {
        state.wizardAutoChecked = ide;
        const prefs = wizardPreferences(ide);
        if (state.view === 'wizard' && opts.initialView === 'wizard') {
          resumeWizard(state.wizardTargetIde || ide);
        } else if (!opts.initialView && !opts.initialTab && !prefs.wizardCompleted && !prefs.wizardDeferred && needsMemorySetup(ide)) {
          resumeWizard(ide);
        }
      }
    }

    let overviewReqSeq = 0;
    let pendingOverview;
    let chronicleReqSeq = 0;
    let chatSwitchSeq = 0;
    let compactTick;
    let compactBackground = false;
    const compactSessions = new Map();
    function newCompactSession(uid) {
      return {
        compactSessionUid: uid, compactLoading: false, compactProgress: null, visualPct: 0,
        compactData: null, compactPlan: null, compactStats: null,
        compactModes: {}, compactEditedTitles: {}, compactEditedDetails: {},
        compactDeletedIds: [], compactCustomNotes: [], compactEditingId: '',
        compactShowAddNote: false, compactShowMedia: false, compactShowRaw: false,
        compactShortRelay: false, compactCompiled: '', compactDirect: '', compactHandoff: '',
        compactDraft: null, compactRelay: '', action: {}, startedAt: 0,
      };
    }
    let selectedCompact = newCompactSession('');
    let compactAction = selectedCompact.action;
    // Views read the selected session. Async callbacks keep the original
    // session object, even across A -> B -> A while the model is working.
    for (const key of Object.keys(selectedCompact).filter(k => k.startsWith('compact'))) {
      Object.defineProperty(state, key, { enumerable: true,
        get: () => selectedCompact[key],
        set: value => { selectedCompact[key] = value; },
      });
    }
    function trimCompactSessions() {
      // Bound completed view state only. Running jobs survive every switch.
      for (const [uid, job] of compactSessions) {
        if (compactSessions.size <= 6) break;
        if (job !== selectedCompact && !job.compactLoading && !job.action.pending) compactSessions.delete(uid);
      }
    }
    function resetCompactSession(uid) {
      if (uid && uid === selectedCompact.compactSessionUid) return;
      clearTimeout(compactTick);
      compactBackground = false;
      state.contextExpanded = false;
      selectedCompact = compactSessions.get(uid) || newCompactSession(uid);
      compactAction = selectedCompact.action;
      if (compactSessions.delete(uid)) compactSessions.set(uid, selectedCompact);
      trimCompactSessions();
    }
    function compactRevision() {
      const active = state.overview?.activeSession;
      return active?.sessionUid === state.compactSessionUid && active?.turnCount != null
        ? [active.projectKey, active.turnCount, active.lastActivityAt].join('|') : '';
    }
    function compactIsStale() {
      const rev = compactRevision();
      return !!(selectedCompact.revision && rev && selectedCompact.revision !== rev);
    }
    function showReadError(error, fallback) {
      const message = error?.message || error?.error || (typeof error === 'string' ? error : fallback);
      const timeout = /CrossMem bridge timeout\b/i.test(message)
        || ['BRIDGE_TIMEOUT', 'ETIMEDOUT'].includes(error?.code)
        || ['TimeoutError', 'AbortError'].includes(error?.name);
      showToast(timeout ? t('overviewTimeout') : t('errPrefix') + message, true);
    }

    // View actions call loadOverview after writes, so a new read is the default.
    // Background callers may join the latest matching request, never a previous
    // visit to the same chat or a cached result.
    function hasOpenInteractiveUi() {
      try {
        if (root.querySelector('input:focus, textarea:focus, select:focus, [contenteditable="true"]:focus')) return true;
        if (root.querySelector('.cm-tip-pop:popover-open')) return true;
        const srActive = root.getRootNode?.()?.activeElement;
        if (srActive && root.contains(srActive) && /^(INPUT|TEXTAREA|SELECT)$/i.test(srActive.tagName || '')) return true;
      } catch {}
      const d = state.connFormDraft;
      const hasConnDraft = Boolean(d && (d.label || d.baseUrl || d.apiKey || d.model));
      return Boolean(state.langMenuOpen || state.connFormProto || hasConnDraft || state.showAddGeminiKey || state.chrDrawer === 'consolidate' || state.wizardBusy || state.settingsSaving);
    }

    function loadOverview(silent = false, { join = false, background = false } = {}) {
      if (disposed) return Promise.resolve();
      const followLive = opts.allowSessionPicker === false;
      const usePinnedLive = followLive && state.pinnedLiveRoute;
      const params = {
        sessionUid: usePinnedLive
          ? (state.liveIsNewEmptyChat ? '' : (state.sessionUid || ''))
          : (followLive ? undefined : (state.sessionUid || undefined)),
        isNewEmptyChat: usePinnedLive ? Boolean(state.liveIsNewEmptyChat) : undefined,
        projectKey: followLive ? undefined : (state.projectKey || undefined),
        hostSource: state.hostSource || undefined,
      };
      const key = JSON.stringify(params);
      if (join && pendingOverview?.key === key) {
        const { promise } = pendingOverview;
        if (!silent && !foreground.has('overview')) { foreground.add('overview'); render(); }
        return promise;
      }
      const request = pendingOverview = { key };
      if (!silent) foreground.add('overview');
      request.promise = readOverview(++overviewReqSeq, params, followLive, { background });
      if (!silent && pendingOverview === request) render();
      return request.promise;
    }

    async function readOverview(mySeq, params, followLive, { background = false } = {}) {
      const startedAtRevision = contextRevision;
      try {
        let d = await adapter.getOverview(params);
        if (disposed || mySeq !== overviewReqSeq) return;
        if (!d || !d.ok) {
          showReadError(d, 'overview failed');
          return;
        }
        // A loading side tab has no server ID yet. Older bridges may also answer
        // an unindexed side ID with the parent's last-known session.
        const side = state.liveChat?.isSideChat && state.liveChat;
        if (side && (!side.sessionUid || side.sessionUid !== d.activeSession?.sessionUid)) {
          d = { ...d, activeSession: { sessionUid: side.sessionUid, source: 'codex', isNewEmptyChat: true,
            projectKey: d.activeSession?.projectKey }, contextUsage: { available: false } };
        }
        // A slow overview may still contain the sample from before a push.
        if (startedAtRevision !== contextRevision && state.overview?.activeSession?.sessionUid === d.activeSession?.sessionUid) {
          d.contextUsage = state.overview.contextUsage;
          if (d.contextUsage?.hasExactTokens && d.contextUsage.tokensUsed > 0) d.activeSession.isNewEmptyChat = false;
        }
        const previousDelivery = state.overview?.lastHookInjection?.ts || 0;
        state.overview = d;
        if (d.hostSource === 'codex' && state.codexHookVerify?.state === 'trusted_unverified'
            && d.lastHookInjection?.ts > previousDelivery) void verifyCodex(false);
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
          clearChronicleSession();
          resetCompactSession(nextUid);
        } else if (!state.compactSessionUid) {
          resetCompactSession(state.sessionUid || (followLive ? '' : (d.recentSessions?.[0]?.session_uid || '')));
        }
      } catch (err) {
        if (!disposed && mySeq === overviewReqSeq) showReadError(err, 'overview failed');
      } finally {
        if (!disposed && mySeq === overviewReqSeq) {
          pendingOverview = null;
          foreground.delete('overview');
          syncContextSubscription();
          if (background && hasOpenInteractiveUi()) emitHeaderSnapshot();
          else render();
        }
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
        if (!disposed && silent && state.view !== 'settings') emitHeaderSnapshot();
        else if (!disposed) render();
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

    async function loadSubmittedReports(force = false, markSeen = false) {
      if (typeof adapter.getSubmittedBugReports !== 'function') return null;
      state.submittedReportsLoading = true;
      if (force) render();
      try {
        const res = await adapter.getSubmittedBugReports({ force: Boolean(force) });
        if (res?.ok && Array.isArray(res.reports)) {
          state.submittedReports = res.reports;
          if (state.overview) {
            const unread = res.reports.filter((r) => r.unread);
            state.overview.submittedReports = {
              total: res.reports.length,
              unreadCount: unread.length,
              latestUnread: unread[0] ? {
                reportId: unread[0].reportId,
                repo: unread[0].repo,
                issueNumber: unread[0].issueNumber,
                issueUrl: unread[0].issueUrl,
                state: unread[0].state,
                replyCount: (unread[0].replies || []).filter((x) => x.role === 'maintainer').length,
              } : null,
            };
          }
          if (markSeen && res.reports.some((r) => r.unread) && typeof adapter.markBugReportSeen === 'function') {
            const seenRes = await adapter.markBugReportSeen({});
            if (seenRes?.ok) {
              if (Array.isArray(seenRes.reports) && seenRes.reports.length) {
                state.submittedReports = seenRes.reports;
              } else {
                state.submittedReports = res.reports.map((r) => ({ ...r, unread: false }));
              }
              if (state.overview) {
                state.overview.submittedReports = { total: state.submittedReports.length, unreadCount: 0, latestUnread: null };
              }
            }
          }
        }
        return res;
      } catch {
        return null;
      } finally {
        state.submittedReportsLoading = false;
        if (!disposed) render();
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
      const fallbackMd = `CrossMem Self-Diagnostics\nHost: ${state.hostSource || 'webui'}\nOverall: ${state.diagData?.overall || 'unknown'}`;
      const url = `${LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'}/issues/new?labels=bug,self-diagnostics&body=${encodeURIComponent(fallbackMd)}`;
      state.diagReportBundle = { ok: true, reportId: 'local', markdown: fallbackMd, githubIssueUrl: url };
      return state.diagReportBundle;
    }

    let diagPreviewTimer = null;
    function scheduleBugReportPreview() {
      clearTimeout(diagPreviewTimer);
      diagPreviewTimer = setTimeout(() => {
        void (async () => {
          if (disposed || !state.diagReportOpen) return;
          await prepareBugReportBundle();
          if (!disposed && state.diagReportOpen) {
            const box = root.querySelector('.cm-diag-preview');
            if (box && state.diagReportBundle?.markdown) box.textContent = state.diagReportBundle.markdown;
          }
        })();
      }, 260);
    }

    function openCompactRecFeedback(draftText) {
      state.diagNote = String(draftText || '').trim();
      state.diagPrivacyWarn = true;
      state.diagReportOpen = true;
      state.diagSendResult = null;
      state.settingsFromView = 'compact';
      state.settingsPath = ['feedback'];
      controller.setView('settings', { settingsTab: 'feedback' });
      void (async () => {
        if (!state.diagData) await loadDiagnostics(false);
        await prepareBugReportBundle();
        if (!disposed && state.view === 'settings' && state.settingsTab === 'feedback' && state.diagReportOpen) render();
      })();
    }

    let previewSeq = 0;
    let shownChronicleSession = '';
    function clearChronicleSession() {
      ++chronicleReqSeq;
      ++previewSeq;
      clearTimeout(state.pm?.searchTimer);
      state.pm = null;
      state.processingFromDiagnostics = false;
      state.diagReceiptSession = '';
      state.turnJobs = null;
      foreground.delete('chronicle');
      state.chronicle = null;
      state.chronicleLoading = state.mergeBusy = false;
      state.chrDrawer = state.openCardId = state.chrViewQuery = '';
      state.chrViewPinned = false;
      state.chrViewScope = state.chrViewSource = 'all';
      state.plane = 'plane1';
      state.mergePreview = state.previewData = null;
      state.mergeResolutions = {};
    }
    async function loadChronicle(silent = false, { append = false } = {}) {
      if (disposed) return;
      const requestedUid = state.sessionUid;
      if (shownChronicleSession && shownChronicleSession !== requestedUid) clearChronicleSession();
      shownChronicleSession = requestedUid;
      const previous = state.chronicle;
      if (append && !previous?.page?.hasMore) return;
      const filtered = state.view === 'chronicle' && (state.chrViewPinned || state.chrViewScope !== 'all'
        || state.chrViewSource !== 'all' || Boolean(state.chrViewQuery?.trim()));
      const myChrSeq = ++chronicleReqSeq;
      state.chronicleLoading = true;
      if (!silent) foreground.add('chronicle');
      render();
      try {
        const hostSrc = state.hostSource || state.overview?.activeSession?.source || 'agy';
        const d = await adapter.getChronicle({
          ...(state.view === 'chronicle' ? {
            viewScope: state.chrViewScope, viewSource: state.chrViewSource,
            ...(state.openCardId ? { cardId: state.openCardId } : {}),
            viewQuery: (state.chrViewQuery || '').slice(0, 300), viewPinned: !!state.chrViewPinned,
            ...(!state.chrViewPinned && state.plane !== 'all' ? { viewPlane: state.plane } : {}),
            offset: append ? previous.page.nextOffset : 0, limit: 36,
          } : state.view === 'settings' && state.settingsTab === 'maintenance' ? { viewScope: 'all', limit: 1 } : {}),
          // Pass undefined when projectKey isn't resolved yet so backend resolves from sessionUid instead of poisoning with 'global-unassigned'!
          projectKey: state.projectKey || undefined,
          sessionUid: state.sessionUid || undefined,
          isNewEmptyChat: state.pinnedLiveRoute ? Boolean(state.liveIsNewEmptyChat) : undefined,
          hostSource: ['agy', 'codex', 'claude', 'opencode', 'kiro'].includes(hostSrc) ? hostSrc : 'agy',
        });
        if (disposed || myChrSeq !== chronicleReqSeq || requestedUid !== state.sessionUid) return;
        if (!d || !d.ok) {
          showReadError(d, 'chronicle failed');
        } else {
          // A bridge can still reply from the previously selected thread. Some
          // older adapters omit activeSession entirely and rely on request IDs.
          const expectedUid = state.liveChat?.isSideChat ? state.liveChat.sessionUid : requestedUid;
          if (d.activeSession && (expectedUid || state.liveChat?.isSideChat || state.liveIsNewEmptyChat)
              && (d.activeSession.sessionUid || '') !== (expectedUid || '')) return;
          // Older servers only expose the filtered counter. Reuse the last
          // project total from this chat until the next unfiltered response.
          if (filtered && d.viewTotals?.focus == null && previous &&
              (previous.activeProjectKey || previous.filterProjectKey) === (d.activeProjectKey || d.filterProjectKey)) {
            const focus = previous.viewTotals?.focus ?? previous.counts?.plane1;
            if (focus != null) d.viewTotals = { ...d.viewTotals, focus };
          }
          if (append && previous) {
            for (const key of ['plane1', 'plane2', 'plane3', 'archive']) {
              const rows = [...(previous[key] || []), ...(d[key] || [])];
              d[key] = [...new Map(rows.map(c => [c.topicId, c])).values()];
            }
          }
          state.chronicle = d;
          if (d.activeSession?.sessionUid && !state.sessionUid) state.sessionUid = d.activeSession.sessionUid;
          if (d.activeProjectKey) state.projectKey = d.activeProjectKey;
          else if (d.filterProjectKey) state.projectKey = d.filterProjectKey;
        }
      } catch (err) {
        if (!disposed && myChrSeq === chronicleReqSeq) showReadError(err, 'chronicle failed');
      } finally {
        if (!disposed && myChrSeq === chronicleReqSeq) {
          state.chronicleLoading = false;
          foreground.delete('chronicle');
          render();
        }
      }
    }

    async function openMergeDrawer() {
      const seq = ++previewSeq, uid = state.sessionUid;
      const current = () => !disposed && seq === previewSeq && uid === state.sessionUid && state.chrDrawer === 'merge';
      state.chrDrawer = 'merge';
      state.mergeBusy = true;
      state.mergePreview = null;
      state.mergeResolutions = {};
      render();
      try {
        const d = await adapter.previewBranchMerge({ projectKey: state.projectKey, sessionUid: state.sessionUid });
        if (!current()) return;
        state.mergePreview = d && d.ok ? d : { ok: false, error: d?.error || 'Preview failed' };
        if (d?.ok && Array.isArray(d.conflicts)) {
          for (const cf of d.conflicts) {
            state.mergeResolutions[cf.branchTopicId] = { action: 'replace_project', projectTopicId: cf.projectTopicId };
          }
        }
      } catch (err) {
        if (current()) state.mergePreview = { ok: false, error: String(err?.message || err) };
      } finally {
        if (current()) { state.mergeBusy = false; render(); }
      }
    }

    async function openContextPreview() {
      const seq = ++previewSeq, uid = state.sessionUid;
      const current = () => !disposed && seq === previewSeq && uid === state.sessionUid && state.chrDrawer === 'preview';
      state.chrDrawer = 'preview';
      state.previewData = null;
      render();
      try {
        const data = await adapter.getContextPreview({
          projectKey: state.projectKey || undefined,
          sessionUid: state.sessionUid || undefined,
          hostSource: state.hostSource || 'agy',
        });
        if (!current()) return;
        state.previewData = data;
      } catch (err) {
        if (!current()) return;
        state.previewData = { ok: false, error: String(err?.message || err) };
      }
      render();
    }

    // The media library is global. Project searches use only the media hits
    // returned by the scoped search. A thread search cannot read the library.
    function globalMedia() { return state.searchScope === 'media' && state.searchArea === 'all'; }
    function searchKey() {
      const q = state.searchQuery.trim();
      if (globalMedia()) return JSON.stringify(['media', q, state.mediaKind]);
      return JSON.stringify(['search', q, state.searchArea, state.sessionUid, state.projectKey,
        state.searchRole, state.searchSubagents, state.searchSources]);
    }
    let searchSeq = 0;
    async function runSearch() {
      const q = state.searchQuery.trim();
      const library = globalMedia();
      const seq = ++searchSeq;
      const key = searchKey();
      const current = () => !disposed && seq === searchSeq && key === searchKey();
      const chatting = state.searchArea === 'chat';
      const active = state.view === 'search';
      if (!library && (!q || (chatting && !state.sessionUid) ||
          (state.searchArea === 'project' && (!state.projectKey || state.projectKey === 'global-unassigned')))) {
        state.searchRes = null;
        state.searchResultKey = '';
        foreground.delete('search');
        render();
        return;
      }
      foreground.add('search');
      refreshSearch();
      try {
        const result = library ? await adapter.getMedia({
          query: q,
          kind: state.mediaKind === 'all' ? undefined : state.mediaKind,
          limit: 30,
        }) : await adapter.search({
          query: q,
          // All transports accept current, including the MCP App schema.
          searchArea: chatting ? 'current' : state.searchArea || 'all',
          sources: chatting ? [state.hostSource || 'codex'] : state.searchSources,
          sessionUid: state.sessionUid || undefined,
          projectKey: state.projectKey || undefined,
          role: state.searchRole || 'all',
          includeSubagents: !chatting && Boolean(state.searchSubagents),
          limit: 18,
        });
        if (!current()) return;
        if (result?.ok === false) throw Error(result.error || t('noHits'));
        if (library) state.mediaItems = result?.items || [];
        else state.searchRes = result;
        state.searchResultKey = key;
      } catch (err) {
        if (current()) {
          state.searchResultKey = '';
          showToast(t('errPrefix') + (err?.message || err), true);
        }
      } finally {
        if (seq === searchSeq) {
          foreground.delete('search');
          if (active && state.view === 'search' && !disposed) refreshSearch();
        }
      }
    }

    function loadMedia() {
      return runSearch();
    }

    function recompileCompact(job = selectedCompact) {
      const action = job.action;
      const edit = action.edit = {};
      action.manualText = '';
      action.saved = undefined;
      action.notice = '';
      edit.ready = compileCompactEdit(job, edit);
      return edit.ready;
    }

    async function compileCompactEdit(job, edit) {
      const plan = job.compactPlan || job.compactData?.plan || job.compactData;
      if (!plan) return;
      try {
        const d = await adapter.compactCompile({
          plan,
          overrides: {
            modes: job.compactModes, editedTitles: job.compactEditedTitles,
            editedDetails: job.compactEditedDetails, deletedIds: job.compactDeletedIds,
            customNotes: job.compactCustomNotes,
          },
        });
        if (disposed || job.action.edit !== edit) return;
        if (d?.ok) {
          job.compactStats = d.stats || job.compactStats;
          job.compactCompiled = String(d.compactPrompt || d.rendered || '');
          job.compactDirect = String(d.compactDirectPrompt || '');
          job.compactHandoff = String(d.handoffMarkdown || '');
          job.compactDraft = d.handoffDraft || null;
          job.compactRelay = String(d.mcpRelayPrompt || '');
          if (job === selectedCompact) render();
        } else edit.error = d || {};
      } catch (error) { edit.error = error || {}; }
    }

    async function runCompactAnalyze(forceSessionUid = '', forceRefresh = false, analyzeOpts = {}) {
      if (disposed || compactAction.pending || blockBusyCompact()) return;
      const ov = state.overview || {};
      const sessUid = forceSessionUid || state.compactSessionUid || state.sessionUid
        || ov.activeSession?.sessionUid
        || (opts.allowSessionPicker !== false ? (ov.recentSessions?.[0]?.session_uid || '') : '');
      if (ov.activeSession?.isNewEmptyChat || !sessUid) {
        state.compactData = { ok: false, isEmptyChat: true, error: t('scNoTurns') };
        render();
        return;
      }
      resetCompactSession(sessUid);
      if (state.compactLoading) return;
      const job = selectedCompact = newCompactSession(sessUid);
      compactSessions.set(sessUid, job);
      trimCompactSessions();
      job.action.savedKey = compactAction.savedKey;
      compactAction = job.action;
      job.revision = compactRevision();
      job.startedAt = Date.now();
      job.compactLoading = true;
      compactBackground = false;
      render();
      const progress = update => {
        if (disposed || !job.compactLoading || !update?.stage) return;
        job.compactProgress = update;
        if (update.elapsedMs > 0) job.startedAt = Math.min(job.startedAt, Date.now() - update.elapsedMs);
        if (job === selectedCompact && state.view === 'compact' && !compactBackground) render();
      };
      try {
        const d = await adapter.compactAnalyze({
          sessionUid: sessUid,
          hostSource: state.hostSource || undefined,
          useAi: true,
          forceRefresh: Boolean(forceRefresh),
          lang: state.lang || 'en',
        }, progress);
        if (disposed) return;
        if (!d?.ok) throw Error(d?.error || 'Smart Compact failed');
        const plan = d.plan || d;
        if (plan.sessionUid && plan.sessionUid !== sessUid) throw Error(t('scChangedChat'));
        job.compactPlan = plan;
        job.compactData = {
          ...d,
          headline: d.headline || d.summaryHeadline || plan.headline || '',
          modelLabel: d.modelLabel || plan.modelLabel || d.modelUsed || plan.modelUsed || plan.engine || '',
          mediaItems: Array.isArray(d.mediaItems) ? d.mediaItems : (Array.isArray(plan.mediaItems) ? plan.mediaItems : []),
          theses: Array.isArray(d.theses) ? d.theses : (Array.isArray(plan.theses) ? plan.theses : []),
          window: d.window || plan.window || null,
        };
        for (const item of [...job.compactData.theses, ...job.compactData.mediaItems]) {
          if (item?.id) job.compactModes[item.id] = item.recommendedMode || 'brief';
        }
        job.compactStats = d.stats || null;
        job.compactCompiled = String(d.compiled || d.compactPrompt || '');
        job.compactDirect = String(d.compactDirectPrompt || '');
        job.compactHandoff = String(d.handoffMarkdown || '');
        job.compactDraft = d.handoffDraft || plan.handoffDraft || null;
        job.compactRelay = String(d.mcpRelayPrompt || '');
        if (!job.compactStats || !job.compactCompiled || !job.compactRelay) {
          progress({ stage: 'compile' });
          await recompileCompact(job);
        }
      } catch (err) {
        if (disposed) return;
        const error = String(err?.message || err);
        job.compactData = { ok: false, error };
        if (job === selectedCompact && state.view === 'compact') showToast(t('errPrefix') + error, true);
      } finally {
        job.compactLoading = false;
        trimCompactSessions();
        if (!disposed && job === selectedCompact) {
          const reopen = compactBackground && state.view === 'compact';
          compactBackground = false;
          render();
          if (reopen) opts.onCompactReady?.();
          if (analyzeOpts?.autoSubmit && state.view === 'compact' && job.compactData?.ok && job.compactCompiled && !compactIsStale()) {
            void submitCompact(false, { autoSend: true });
          }
        }
      }
    }

    function openCompactView() { controller.setView('compact'); }

    function srcBadgeText(ns) {
      if (ns === 'agy') return 'AGY';
      if (ns === 'codex') return 'Codex';
      if (ns === 'claude') return 'Claude';
      if (ns === 'opencode') return 'OpenCode';
      if (ns === 'kiro') return 'Kiro';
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

      const focusCount = Number(ch.viewTotals?.focus ?? ch.counts?.plane1 ?? 0);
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
      const ctx = ov.contextUsage || { available: true, percent: 0, tokensUsed: 0, contextLimit: 0, limitUnknown: true };
      const ctxUnknown = Boolean(ctx.limitUnknown || !(Number(ctx.contextLimit || 0) > 0));
      const ctxUsed = Number(ctx.tokensUsed || 0);
      const ctxPct = ctxUnknown ? 0 : Math.max(0, Math.min(99, Number(ctx.percent || 0)));
      const ctxEst = Boolean(ctx.limitEstimated);
      const ctxSavings = trackCompactionSavings(ov.activeSession?.sessionUid || state.sessionUid, ctx);
      const ctxFlash = ctxSavings && (Date.now() - ctxSavings.at) < 10_000 ? ctxSavings : null;
      const threshold = Number(ov.uiPrefs?.ctxAlertThreshold || ov.config?.ui?.ctxAlertThreshold || 80);
      const ctxLvlCls = ctxFlash ? ' is-compacted' : ((ctxEst || ctxUnknown) ? '' : (ctxPct >= threshold ? ' lvl-crit' : (ctxPct >= Math.max(40, threshold - 15) ? ' lvl-warn' : '')));
      const ctxFillW = ctxUnknown ? 0 : ctxPct;
      const ctxBasisTip = ctxEst
        ? ` · ${t('cmCtxEstimated')}`
        : (ctx.fromLiveEndpoint && ctx.limitSource === 'opencode_live_input' ? ` · ${t('cmCtxBasisInputLimit')}` : '');
      const ctxTip = ctxUnknown && ctxUsed > 0
        ? t('ctxTooltipTokensOnly', { used: fmtCompactCount(ctxUsed) })
        : t('ctxTooltip', {
            pct: (ctxEst ? '~' : '') + ctxPct,
            used: fmtCompactCount(ctxUsed),
            lim: (ctxEst ? '~' : '') + fmtCompactCount(ctx.contextLimit || 0),
          }) + ctxBasisTip;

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
            style: ov.uiPrefs?.showSearchButton === false ? 'display:none' : '',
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
            style: ov.uiPrefs?.showMemoryButton === false ? 'display:none' : '',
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
          // 3) Window usage is read-only. Analysis is a separate explicit action.
          el('button', {
            type: 'button',
            class: 'cm-ctx-mini-bar' + ctxLvlCls,
            'data-nav': 'context',
            style: ov.uiPrefs?.showContextButton === false ? 'display:none' : '',
            'aria-pressed': String(state.view === 'context' || state.view === 'compact'),
            'aria-label': t('cmCtxTitle'),
            title: ctxTip,
            onclick: () => controller.setView('context'),
          },
            el('span', { class: 'cm-ctx-mini-track' },
              el('span', { class: 'cm-ctx-mini-fill', style: `width:${ctxFillW}%` }),
            ),
            el('span', { class: 'cm-ctx-mini-pct', text: ctxUnknown ? (ctxUsed > 0 ? fmtCompactCount(ctxUsed) : '0%') : `${ctxEst ? '~' : ''}${ctxPct}%` }),
            ctxFlash ? el('span', {
              class: 'cm-ctx-mini-saved',
              'data-cm-ctx-saved': '1',
              text: ctxFlash.savedTokens > 0 ? `−${fmtCompactCount(ctxFlash.savedTokens)}` : `−${ctxFlash.fromPct - ctxFlash.toPct}%`,
            }) : null,
          ),
          // 4) [ 🎛 ] Settings Sliders Menu
          el('button', {
            type: 'button',
            class: 'cm-ver-btn' + (hasUpd ? ' has-update' : '') + (needsMemorySetup() ? ' cm-setup-pending' : ''),
            'data-nav': 'settings',
            'aria-pressed': String(state.view === 'settings'),
            'aria-label': needsMemorySetup() ? t('navSettings') + ' · ' + t('setupPending') : t('navSettings'),
            title: needsMemorySetup() ? t('setupPending') : hasUpd ? t('updateAvail', { v: upd.latestVersion }) : `CrossMem v${ov.version || i18nBundle.version || '1.7.0'}`,
            onclick: () => {
              controller.setView(state.view === 'settings' ? 'chronicle' : 'settings', { settingsTab: defaultSettingsTab() });
            },
          },
            svgIcon('sliders2'),
            el('span', { class: 'cm-info-dot', 'aria-hidden': 'true' }),
          ),
          // 5) [ EN | RU ▾ ] Language Switcher
          ov.uiPrefs?.showLangPill === false ? null : langWrap,
          dmBtn,
        ),
      );

      return el('div', { class: 'cm-sticky-shell' }, tb);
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

    function detectAiProviderError(ov = state.overview || {}) {
      const checks = Array.isArray(state.diagData?.checks) ? state.diagData.checks : [];
      const prov = checks.find((c) => c && c.id === 'ai_providers');
      if (prov) {
        return (prov.status === 'error' || prov.status === 'warn') ? prov : null;
      }
      const cfgCh = ov.config?.chronicle || {};
      const curProv = String(cfgCh.provider || ov.provider?.mode || 'off').trim().toLowerCase();
      const routing = cfgCh.routing || {};
      const usesGemini = curProv === 'byok-gemini'
        || (routing.enabled && (
          (Array.isArray(routing.priority) && routing.priority.includes('byok-gemini'))
          || Object.values(routing.byTask || {}).includes('byok-gemini')
        ));
      if (!usesGemini) return null;
      const allKeys = (Array.isArray(ov.usage?.keys) && ov.usage.keys.length) ? ov.usage.keys : (Array.isArray(ov.keys) ? ov.keys : []);
      const enabledKeys = allKeys.filter((k) => k && !k.disabled);
      if (!enabledKeys.length) return null;
      const errRe = /user\s+location\s+is\s+not\s+supported|failed_precondition|eligibility\s+check\s+failed|fetch\s+failed|network|etimedout|econnreset|econnrefused|enotfound|401|403|api_key_invalid|permission_denied/i;
      const allBroken = enabledKeys.every((k) => errRe.test(String(k.lastError || '')));
      return allBroken ? { id: 'ai_providers', status: 'error', geminiBroken: true } : null;
    }

    function computeAiCapabilityState(ov = state.overview || {}) {
      const cfg = ov.config || {};
      const cfgCh = cfg.chronicle || {};
      const routing = cfgCh.routing || {};
      const curProv = String(cfgCh.provider || ov.provider?.mode || 'off').trim().toLowerCase();
      const keys = (Array.isArray(ov.usage?.keys) && ov.usage.keys.length) ? ov.usage.keys : (Array.isArray(ov.keys) ? ov.keys : []);
      const enabledGeminiKeys = keys.filter((k) => k && !k.disabled);
      const hasGeminiKey = enabledGeminiKeys.length > 0;
      const cliEnabled = Array.isArray(routing.cliEnabled) ? routing.cliEnabled.filter(Boolean) : [];
      const hasRoutedEngine = Boolean(
        routing.enabled && (
          cliEnabled.length > 0
          || (Array.isArray(routing.priority) && routing.priority.some((p) => p && p !== 'off'))
          || Object.values(routing.byTask || {}).some((v) => v && v !== 'off' && v !== 'local-index')
        )
      );
      const hasAi = Boolean(ov.hasAiProvider || hasRoutedEngine || (curProv && curProv !== 'off'));
      let engineLabel = '';
      if (hasAi) {
        if (curProv === 'byok-gemini' || (hasGeminiKey && !cliEnabled.length)) engineLabel = 'Gemini API';
        else if (curProv === 'ollama') engineLabel = 'Ollama';
        else if (curProv.startsWith('cli:')) engineLabel = curProv.slice(4).toUpperCase() + ' CLI';
        else if (cliEnabled.length) engineLabel = cliEnabled[0].toUpperCase() + ' CLI';
        else if (curProv && curProv !== 'off') engineLabel = curProv;
        else engineLabel = 'AI';
      }
      const provErr = detectAiProviderError(ov);
      const hasDecision2 = Boolean(hasGeminiKey && !provErr?.geminiBroken);
      return { hasAi, hasGeminiKey, hasDecision2, engineLabel, provErr };
    }

    function renderCompletenessStrip({ id, n, total, badge, text, stateKind = '', actionLabel, actionId, onAction, extraAttrs = {} }) {
      const safeTotal = Math.max(1, Number(total) || 1);
      const safeN = Math.max(0, Math.min(safeTotal, Number(n) || 0));
      const kind = stateKind || (safeN >= safeTotal ? 'full' : 'partial');
      const dots = [];
      for (let i = 0; i < safeTotal; i++) {
        dots.push(el('i', { class: 'cm-comp-dot' + (i < safeN ? ' on' : '') }));
      }
      return el('div', {
        class: `cm-comp-strip is-${kind}`,
        'data-completeness': id,
        'data-completeness-state': kind,
        'data-completeness-count': `${safeN}/${safeTotal}`,
        role: kind === 'error' ? 'alert' : 'status',
        ...extraAttrs,
      },
        el('div', { class: 'cm-comp-top' },
          el('span', { class: 'cm-comp-badge' },
            el('span', { class: 'cm-comp-dots', 'aria-hidden': 'true' }, ...dots),
            el('strong', { text: badge }),
          ),
          actionLabel && typeof onAction === 'function'
            ? el('button', {
                type: 'button',
                class: 'cm-btn sm' + (kind === 'error' ? ' primary' : ''),
                'data-action': actionId || `comp-${id}`,
                text: actionLabel,
                onclick: onAction,
              })
            : null,
        ),
        text ? el('div', { class: 'cm-comp-desc', text }) : null,
      );
    }

    // @crossmem-view history
    // @crossmem-view chronicle


    // @crossmem-view search


    // @crossmem-view context


    // @crossmem-view compact


    // @crossmem-view settings


    function emitHeaderSnapshot() {
      if (typeof opts.onStateSync !== 'function') return;
      const ov = state.overview || {};
      const ch = state.chronicle || {};
      const cfgCh = ov.config?.chronicle || {};
      const provMode = String(cfgCh.provider || ov.provider?.mode || 'off');
      const recEnabled = cfgCh.recordEnabled !== false;
      const injMode = String(cfgCh.injectMode || 'on_demand');
      const focusCount = Number(ch.viewTotals?.focus ?? ch.counts?.plane1 ?? 0);
      const activePk = String(ch.activeProjectKey || ch.filterProjectKey || state.projectKey || 'global-unassigned');
      const isProjectless = Boolean(ch.memoryPolicy?.isProjectless || activePk === 'global-unassigned');
      const projLabel = isProjectless
        ? t('standaloneChat')
        : String(ch.filterProjectLabel || ch.activeProjectLabel || ov.activeSession?.projectLabel || activePk);
      const chrModeCls = (provMode === 'off' || !recEnabled)
        ? 'mode-pause'
        : (injMode === 'on_demand' ? 'mode-rec' : '');
      const ctx = currentUsage(ov) || { available: true, percent: 0, tokensUsed: 0, contextLimit: 0, limitUnknown: true };
      const ctxUnknown = Boolean(ctx.limitUnknown || !(Number(ctx.contextLimit || 0) > 0));
      const ctxUsed = Number(ctx.tokensUsed || 0);
      const ctxPct = ctxUnknown ? 0 : Math.max(0, Math.min(99, Number(ctx.percent || 0)));
      const ctxEst = Boolean(ctx.limitEstimated);
      const ctxBasisTip = ctxEst
        ? ` · ${t('cmCtxEstimated')}`
        : (ctx.fromLiveEndpoint && ctx.limitSource === 'opencode_live_input' ? ` · ${t('cmCtxBasisInputLimit')}` : '');
      const ctxTip = ctxUnknown && ctxUsed > 0
        ? t('ctxTooltipTokensOnly', { used: fmtCompactCount(ctxUsed) })
        : t('ctxTooltip', {
            pct: (ctxEst ? '~' : '') + ctxPct,
            used: fmtCompactCount(ctxUsed),
            lim: (ctxEst ? '~' : '') + fmtCompactCount(ctx.contextLimit || 0),
          }) + ctxBasisTip;
      const uiPrefs = ov.uiPrefs || ov.config?.ui || {};
      const modPrefs = ov.modules || ov.config?.modules || {};
      const identity = chatIdentity(ctx, ov.activeSession);
      try {
        opts.onStateSync({
          view: state.view,
          settingsTab: state.settingsTab,
          defaultSettingsTab: defaultSettingsTab(),
          setupPending: needsMemorySetup(),
          compactLoading: state.compactLoading,
          compactConfigured: Boolean(ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off')),
          lang: state.lang,
          secondaryLang: state.secondaryLang,
          langs: UI_LANGS,
          focusCount,
          sessionUid: state.sessionUid || ov.activeSession?.sessionUid || '',
          ctxPct,
          ctxLimitEstimated: ctxEst,
          ctxLimitUnknown: ctxUnknown,
          ctxTokensUsed: ctxUsed,
          ctxLimit: ctxUnknown ? 0 : Number(ctx.contextLimit || 0),
          ctxTooltip: ctxTip,
          projLabel,
          isProjectless,
          chrModeCls,
          awaitingMemoryReview: Boolean(state.hostSource === 'codex'
            && state.codexHookVerify?.wantAutoInject && state.codexHookVerify.state === 'awaiting_trust'),
          chronicleBusy: Boolean(state.extractBusy || ov.chronicleBusy),
          lastHookInjectionTs: Number(ov.lastHookInjection?.ts || ch.lastHookInjection?.ts || 0),
          hasUpdate: Boolean(ov.updateState?.updateAvailable),
          ...(() => {
            const d = state.diagData;
            const checks = Array.isArray(d?.checks) ? d.checks : [];
            const pri = checks.find(c => c.status === 'error') || checks.find(c => c.status === 'warn' && !c.secondaryOnly);
            const sumTxt = pri ? formatDiagSummary(pri, t('diagAlertBanner')) : '';
            const sig = pri ? `${pri.id}:${pri.status}:${sumTxt}` : '';
            const muted = Boolean(sig && state.diagDismissedSig && state.diagDismissedSig === sig);
            return {
              diagOverall: muted ? 'ok' : String(d?.overall || 'ok'),
              diagErrorCount: muted ? 0 : Number(d?.summary?.error || 0),
            };
          })(),
          version: ov.version || '',
          activeTitle: identity.title,
          isSideChat: identity.side,
          hasChatSplit: identity.split,
          ctxUnavailable: ctx.available === false || Boolean(ov.activeSession?.contextUnavailable),
          isNewEmptyChat: Boolean(ov.activeSession?.isNewEmptyChat || ctx.indicatorOnly),
          switchingChat: Boolean(state.switchingChat),
          chronicleLoading: Boolean(state.chronicleLoading || !state.chronicle),
          hasChronicle: Boolean(state.chronicle),
          uiPrefs: {
            ctxEnabled: uiPrefs.ctxEnabled !== false,
            ctxTopbarIndicator: uiPrefs.ctxTopbarIndicator !== false,
            ctxAutoAlert: uiPrefs.ctxAutoAlert !== false,
            ctxAlertThreshold: Number(uiPrefs.ctxAlertThreshold || 80),
            chatWidth: String(uiPrefs.chatWidth || 'default'),
            panelTheme: uiPrefs.panelTheme === 'crossmem' ? 'crossmem' : 'native',
            bookmarksEnabled: uiPrefs.bookmarksEnabled !== false,
            showSearchButton: uiPrefs.showSearchButton !== false,
            showMemoryButton: uiPrefs.showMemoryButton !== false,
            showBookmarksButton: uiPrefs.showBookmarksButton !== false,
            showContextButton: uiPrefs.showContextButton !== false,
            quotaEnabled: uiPrefs.quotaEnabled !== false,
            showLangPill: Boolean(uiPrefs.showLangPill),
            domTranslationEnabled: uiPrefs.domTranslationEnabled !== false,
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
            menuMemory: t('menuMemory'),
            mainChat: t('cmCtxBranchMain'),
            sideChat: t('cmCtxBranchSide'),
            noContext: t('cmCtxNoData'),
            autoConfirm: t('autoConfirm'),
            navSettings: t('navSettings'),
            setupPending: t('setupPending'),
            setupShortBadge: t('setupShortBadge'),
            welcomeTitle: t('welcomeTitle'),
            welcomeBody: t('welcomeBody'),
            welcomeStartBtn: t('welcomeStartBtn'),
            prefLater: t('prefLater'),
            langMenuTitle: t('langMenuTitle'),
            starToastTitle: t('starToastTitle'),
            starToastBody: buildStarReceiptText(ov) || t('starToastBody'),
            starCta: t('starCta'),
            starBothBtn: t('starBothBtn'),
            starAlready: t('starAlready'),
            ctxAlertTitle: t('ctxAlertTitle'),
            scProgressTitle: t('scProgressTitle'),
            ctxAlertBody: t('ctxAlertBody'),
            ctxAlertCompact: t('ctxAlertCompact'),
            scCodexBusy: t('scCodexBusy'),
            ctxAlertDismiss: t('ctxAlertDismiss'),
            close: t('close'),
            later: t('prefLater'),
            ttUpdatingChatMem: t('ttUpdatingChatMem'),
            ttUpdatingBookmarks: t('ttUpdatingBookmarks'),
            ttLoadingContext: t('ttLoadingContext'),
            ttLoadingProjectMem: t('ttLoadingProjectMem'),
            noteAnalyzing: t('noteAnalyzing'),
            quotaCodexTitle: t('quotaCodexTitle'),
            quotaOpencodeTitle: t('quotaOpencodeTitle'),
            quotaContextOnlyNote: t('quotaContextOnlyNote'),
            quotaSignInCodex: t('quotaSignInCodex'),
            quotaUnavailableHint: t('quotaUnavailableHint'),
            quotaRefreshBtn: t('quotaRefreshBtn'),
            quotaUnitD: t('quotaUnitD'),
            quotaUnitH: t('quotaUnitH'),
            quotaUnitM: t('quotaUnitM'),
            quotaWin5h: t('quotaWin5h'),
            quotaWin1w: t('quotaWin1w'),
            quotaWin24h: t('quotaWin24h'),
            quotaWin30d: t('quotaWin30d'),
            quotaWinBudget: t('quotaWinBudget'),
            quotaWinCtx: t('quotaWinCtx'),
            quotaLeftPct: t('quotaLeftPct'),
            quotaResetsIn: t('quotaResetsIn'),
            quotaAutoCompactAt: t('quotaAutoCompactAt'),
            quotaTokensFree: t('quotaTokensFree'),
            quotaAutoCompactHeadroom: t('quotaAutoCompactHeadroom'),
            quotaUsedPct: t('quotaUsedPct'),
            quotaTimeRemainPct: t('quotaTimeRemainPct'),
            bmOpenChatFirst: t('bmOpenChatFirst'),
            scEmptyPromptErr: t('scEmptyPromptErr'),
            scConfirmChatErr: t('scConfirmChatErr'),
            scSentCodex: t('scSentCodex'),
            scCopied: t('scCopied'),
            scEmptyHandoffErr: t('scEmptyHandoffErr'),
            scHandoffCopied: t('scHandoffCopied'),
            scHandoffPasteNew: t('scHandoffPasteNew'),
            slashSmartCompactDesc: t('slashSmartCompactDesc'),
            slashSmartCompactAutoDesc: t('slashSmartCompactAutoDesc'),
          },
          starPromptDue: Boolean(state.showStarPrompt),
          starBothRepos: Boolean(state.hostSource === 'agy' && (ov.usageValue?.bothRepos ?? true)),
          welcomeDue: Boolean(
            needsMemorySetup()
            && !wizardPreferences(state.hostSource)?.wizardCompleted
            && !wizardPreferences(state.hostSource)?.wizardDeferred
            && !wizardPreferences(state.hostSource)?.welcomeDismissed
            && !uiPrefs.welcomeDismissed
          ),
        });
      } catch {}
    }

    function renderStarPromptToast() {
      if (opts.hideTopbar || !state.showStarPrompt) return null;
      const ov = state.overview || {};
      const receiptText = buildStarReceiptText(ov) || t('starToastBody');
      const bothRepos = Boolean(state.hostSource === 'agy' && (ov.usageValue?.bothRepos ?? true));
      return el('div', { class: 'cm-star-toast', role: 'dialog', 'aria-label': t('starToastTitle'), 'data-cm-star-toast': '1' },
        el('div', { class: 'cm-star-toast-head' },
          el('span', { class: 'cm-star-toast-title' },
            el('span', { style: 'color:#fbbf24;display:inline-flex;' }, svgIcon('star')),
            el('span', { text: t('starToastTitle') }),
          ),
          el('button', {
            type: 'button',
            class: 'cm-star-toast-x',
            'aria-label': t('close'),
            text: '✕',
            onclick: () => dismissStarPrompt({ openRepo: false, showThanks: false }),
          }),
        ),
        el('div', { class: 'cm-star-toast-body', text: receiptText }),
        el('div', { class: 'cm-star-toast-actions', style: 'flex-wrap:wrap;gap:6px;' },
          bothRepos
            ? el('button', {
                type: 'button',
                class: 'cm-btn sm star',
                'data-action': 'star-both',
                onclick: () => dismissStarPrompt({ openBoth: true, showThanks: true }),
              }, svgIcon('star'), el('span', { text: t('starBothBtn') }))
            : el('button', {
                type: 'button',
                class: 'cm-btn sm star',
                onclick: () => dismissStarPrompt({ openRepo: true, showThanks: true }),
              }, svgIcon('star'), el('span', { text: t('starCta') })),
          bothRepos
            ? el('button', {
                type: 'button',
                class: 'cm-btn sm',
                text: '⭐ CrossMem',
                onclick: () => dismissStarPrompt({ repoUrl: 'https://github.com/WiseYaroslav28/crossmem', showThanks: true }),
              })
            : null,
          bothRepos
            ? el('button', {
                type: 'button',
                class: 'cm-btn sm',
                text: '⭐ AntiGravity Features',
                onclick: () => dismissStarPrompt({ repoUrl: 'https://github.com/WiseYaroslav28/antigravity-features-v2', showThanks: true }),
              })
            : null,
          el('button', {
            type: 'button',
            class: 'cm-btn sm',
            text: `✓ ${t('starAlready')}`,
            onclick: () => dismissStarPrompt({ openRepo: false, showThanks: true }),
          }),
        ),
      );
    }

    // @crossmem-view wizard


    // @crossmem-view chat_settings


    function isBetaIntegration(ide) {
      const id = ide === 'claudeDesktop' ? 'claude' : ide === 'antigravity' ? 'agy' : ide;
      // Hosts with an older bridge may not include the capabilities table.
      return state.overview?.ideCapabilities?.[id]?.beta ?? (id === 'kiro');
    }

    function integrationBadge(ide) {
      return isBetaIntegration(ide) ? el('span', { class: 'cm-beta-pill', 'data-beta-ide': ide, text: t('prefBetaTag') }) : null;
    }

    function wizardPreferences(ide) {
      const ov = state.overview || {};
      const prefs = ov.uiPrefs || ov.config?.ui || {};
      // A global key or an old web wizard is not consent for a newly detected IDE.
      if (ide && ov.config?.profiles) return ov.config.profiles[ide]?.ui || {};
      return prefs;
    }

    function resumeWizard(ide) {
      const prefs = wizardPreferences(ide);
      const resume = prefs.wizardDeferred && prefs.wizardResume || 'start';
      state.wizardTargetIde = ide;
      state.wizardStep = resume.startsWith('verify_') ? 3 : resume.startsWith('connect_') ? 2 : 1;
      state.wizardMode = resume.endsWith('_auto') ? 'every_turn' : resume.endsWith('_manual') ? 'on_demand' : '';
      state.wizardAdvanced = state.wizardDone = state.closeTabBlocked = false;
      state.wizardError = '';
      state.view = 'wizard';
      if (ide === 'codex' && state.wizardStep === 3 && state.wizardMode === 'every_turn') void verifyCodex(true);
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
        if (aid === 'antigravity' && (info.mcpDisabled || ['disabled', 'invalid'].includes(info.mcpState))) continue;
        const isDetected = Boolean(info.detected || info.desktopDetected || info.installed);
        const isConfigured = Boolean(info.mcpConfigured || info.configured);
        const ide = aid === 'antigravity' ? 'agy' : aid;
        if (isBetaIntegration(ide)) continue;
        const prefs = wizardPreferences(ide);
        if (isDetected && (!isConfigured || (ov.config?.profiles && !prefs.wizardCompleted && !prefs.wizardDeferred))) {
          pending.push({ id: aid, ide, label: aid === 'claude' && !info.codeDetected && info.desktopDetected ? 'Claude Desktop' : lbl });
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
            text: t('prefWizard'),
            onclick: () => {
              state.wizardOrigin = 'connections';
              resumeWizard(pending[0].ide);
              render();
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

    // The adapter can navigate to the host's review UI. Only Codex can grant trust.
    let codexRefreshTimer;
    let codexTrustPollTimer;
    let verification;
    async function verifyCodex(force) {
      if (disposed || typeof adapter.verifyCodexHooks !== 'function') return null;
      if (verification) {
        if (!force) return verification;
        await verification;
        if (disposed || verification) return verification;
      }
      state.codexHookVerifyLoading = true;
      verification = Promise.resolve().then(() => adapter.verifyCodexHooks({ force }))
        .catch(() => null)
        .then((result) => {
          state.codexHookVerify = result?.ok ? result : { state: 'unknown' };
          if (result?.state !== 'awaiting_trust') state.memoryFallback = false;
          return state.codexHookVerify;
        }).finally(() => {
          verification = null;
          state.codexHookVerifyLoading = false;
          if (state.view !== 'compact' && state.view !== 'search' && !root.querySelector('input:focus, textarea:focus, select:focus')) render();
        });
      return verification;
    }

    function queueCodexRefresh(force = true) {
      if (disposed) return;
      clearTimeout(codexRefreshTimer);
      codexRefreshTimer = setTimeout(() => {
        if (disposed) return;
        void verifyCodex(force);
      }, 180);
    }

    function autoLabel(target, includesCodex = target === 'codex', enabled = false) {
      if (!includesCodex) return t(enabled ? 'autoWorking' : 'autoEnable');
      const v = state.codexHookVerify;
      if (!v || v.wantAutoInject === false || v.state === 'not_installed') return t('autoEnable');
      if (v.state === 'awaiting_trust') return t('autoConfirm');
      if (v.state === 'active_verified') return t('autoWorking');
      if (v.state === 'trusted_unverified') return t('codexState_trusted_unverified');
      return t('autoEnable');
    }

    async function enableMemory(targetIde, patch = {}, includesCodex = targetIde === 'codex') {
      if (state.memoryActionBusy || disposed) return;
      const retrySettings = state.memoryFallback;
      state.memoryActionBusy = true;
      state.memoryFallback = false;
      render();
      try {
        let v = state.codexHookVerify;
        if (includesCodex && (!v || v.state === 'unknown')) v = await verifyCodex(true);
        const configured = v?.wantAutoInject && v.installedComplete;
        if (targetIde !== 'codex' || !configured || patch.injectMode) {
          const r = await adapter.saveConfig({ targetIde, injectMode: 'every_turn', ...patch });
          if (!r?.ok) throw new Error();
          await loadOverview(true);
          if (includesCodex) v = await verifyCodex(true);
        }
        if (!includesCodex || disposed) return;
        if (v?.state === 'awaiting_trust' || !v || v.state === 'unknown') {
          const opened = await adapter.openCodexHookReview?.({ onReturn: queueCodexRefresh, refreshHooks: retrySettings || !configured || Boolean(patch.injectMode) });
          state.memoryFallback = !opened;
        } else if (v.state === 'not_installed') {
          state.memoryFallback = true;
        }
      } catch {
        if (includesCodex) state.memoryFallback = true;
        else showToast(t('autoUnavailable'), true);
      } finally {
        state.memoryActionBusy = false;
        render();
      }
    }

    function renderAutoMemory(target, includesCodex = target === 'codex', wizard = false,
      enabled = ['every_turn', 'session_start'].includes(state.overview?.config?.chronicle?.injectMode)
        && (!state.overview?.hookStatus || Boolean(state.overview.hookStatus.injectEnabled))) {
      const v = includesCodex ? state.codexHookVerify : null;
      const confirmed = includesCodex
        ? v?.wantAutoInject && ['active_verified', 'trusted_unverified'].includes(v.state)
        : enabled;
      const busy = state.memoryActionBusy || (includesCodex && state.codexHookVerifyLoading && !v);
      const manualReview = v?.wantAutoInject && v.installedComplete && v.state === 'awaiting_trust'
        && typeof adapter.openCodexHookReview !== 'function';
      const hint = includesCodex && (state.memoryFallback || manualReview)
        ? t(v && v.state === 'not_installed' ? 'autoUnavailable' : 'autoFallback')
        : v?.state === 'unknown' ? t('autoUnavailable')
        : v?.wantAutoInject && v.state === 'awaiting_trust' ? (UI_STRINGS[state.lang]?.autoReviewHint || '') : '';
      if (manualReview && state.view === 'wizard' && !disposed && typeof adapter.verifyCodexHooks === 'function') {
        clearTimeout(codexTrustPollTimer);
        codexTrustPollTimer = setTimeout(() => {
          if (!disposed && state.codexHookVerify?.state === 'awaiting_trust' && state.view === 'wizard') {
            void verifyCodex(true);
          }
        }, 3000);
      }
      return el('div', { class: 'cm-auto-state', 'aria-live': 'polite',
        'data-wiz-codex-perm': includesCodex && state.view === 'wizard' ? '1' : null },
        manualReview ? el('span', {
          role: 'status', 'data-memory-state': v.state, text: t('codexState_awaiting_trust'),
        }) : el('button', {
          type: 'button', class: 'cm-btn ' + (confirmed ? 'cm-ready' : 'primary'),
          'data-action': wizard ? 'wiz-enable-auto-mem' : 'enable-auto-memory',
          'data-memory-state': v?.state || (confirmed ? 'enabled' : 'idle'),
          text: busy ? t('wizAutoVerifying') : autoLabel(target, includesCodex, enabled),
          disabled: busy || confirmed,
          onclick: () => void enableMemory(target, {}, includesCodex),
        }),
        includesCodex && confirmed && typeof adapter.verifyCodexHooks === 'function' ?
          el('button', { type: 'button', class: 'cm-btn sm', 'data-action': 'verify-codex-hooks',
            text: state.codexHookVerifyLoading ? t('wizAutoVerifying') : t('pmVerify'),
            disabled: state.codexHookVerifyLoading, onclick: () => void verifyCodex(true) }) : null,
        hint ? el('span', { class: 'cm-muted', text: hint }) : null,
      );
    }
    function needsMemorySetup(ide = state.hostSource) {
      const ov = state.overview, prefs = wizardPreferences(ide);
      if (!ov || (prefs.overlayEnabled ?? ov.uiPrefs?.overlayEnabled) === false) return false;
      const modPrefs = ov.config?.profiles?.[ide]?.modules || ov.config?.modules || ov.modules || {};
      if ((prefs.showMemoryButton ?? ov.uiPrefs?.showMemoryButton) === false || modPrefs.projectMemoryEnabled === false) {
        return false;
      }
      if (prefs.wizardCompleted === true) {
        // A previously working automatic profile may have lost its recorder or
        // stop hook. Keep the reminder visible without reopening a modal.
        const rec = ov.recordingProfiles?.[ide];
        const mode = ov.config?.profiles?.[ide]?.chronicle?.injectMode ?? ov.config?.chronicle?.injectMode;
        if (!rec || !mode || mode === 'on_demand') return false;
        const claude = ov.desktopApps?.claude;
        if (ide === 'claude' && (ov.claudeVariant === 'desktop' ||
            (claude?.desktopDetected && !claude.codeDetected && !ov.cliTools?.claude?.installed))) return false;
        const hooks = ov.allHookStatuses?.[ide] || (ov.hookStatus?.ide === ide ? ov.hookStatus : null);
        return !rec.engine || rec.recordEnabled === false || rec.sourceEnabled === false ||
          hooks?.injectEnabled === false || hooks?.hasStop === false || Boolean(hooks?.needsMigration);
      }
      if (prefs.wizardDeferred === true) return true;
      if (ide && ov.config?.profiles && ['agy','codex','claude','kiro','opencode'].includes(ide)) return true;
      const ch = ov.config?.chronicle;
      if (prefs.wizardCompleted !== false || !ch || ch.injectModeExplicit) return false;
      return (ch.provider || ov.provider?.mode || 'off') === 'off' && !ch.routing?.enabled && !ov.provider?.geminiKeyCount && !ov.provider?.hasOpenAiCompat;
    }
    function render() {
      if (!root || disposed) return;
      // Preserve the click target across async focus/overview refreshes between pointerdown and click.
      if (!state.memoryActionBusy && root.querySelector('.cm-auto-state button:active')) return;
      if (state.view === 'context' && root.querySelector('.cm-context button:active')) return;
      if (state.compactLoading && root.querySelector('.cm-sc-progress button:active')) return;
      clearTimeout(compactTick);
      const prevFeed = root.querySelector('.cm-sc-scroll');
      const feedTop = prevFeed?.scrollTop;
      const scrollHost = root.closest?.('.cm-pop-card') || (root.parentElement?.scrollTop ? root.parentElement : null);
      const prevHostScroll = scrollHost ? scrollHost.scrollTop : 0;
      const prevWinScroll = (opts.standaloneBrowser && typeof window !== 'undefined') ? (window.scrollY || 0) : 0;
      const openedPreview = (state.compactShowRaw && !prevFeed?.querySelector('textarea.cm-textarea'))
        || (state.compactShowMedia && !prevFeed?.querySelector('.cm-drawer-box'));
      root.innerHTML = '';
      const isStandaloneGuide = Boolean(opts.standaloneBrowser && (state.view === 'wizard' || state.view === 'chat-settings'));
      if (!opts.hideTopbar && !isStandaloneGuide) {
        root.append(renderStickyTopbar());
      }
      const body = el('div', { class: 'cm-body' });
      if (needsMemorySetup() && state.view === 'chronicle') {
        const ovR = state.overview || {};
        const vecStR = ovR.vectorStatus || {};
        const vecOnR = Boolean(ovR.searchPrefs?.vectorEnabled ?? ovR.config?.search?.vectorEnabled);
        const hasAiR = Boolean(ovR.hasAiProvider || (ovR.provider?.mode && ovR.provider.mode !== 'off'));
        const isCdxR = state.hostSource === 'codex';
        const cdxAwaitR = isCdxR && state.codexHookVerify?.state === 'awaiting_trust';
        const agyAppR = ovR.desktopApps?.antigravity;
        const agyPanelMissingR = Boolean(agyAppR?.detected && !agyAppR?.featuresInstalled && state.hostSource !== 'agy' && typeof adapter.installAgyFeatures === 'function');
        const mkItem = (ok, txt) => el('div', {
          style: `font-size:11.3px;line-height:1.38;color:${ok === true ? 'var(--cm-emerald)' : (ok === 'wait' ? 'var(--cm-amber,#fbbf24)' : 'var(--cm-muted)')};`,
          text: `${ok === true ? '✓' : (ok === 'wait' ? '⏳' : '⚠')} ${txt}`,
        });
        const listWrap = el('div', { style: 'display:flex;flex-direction:column;gap:3px;min-width:0;flex:1;' },
          el('strong', { style: 'font-size:12px;color:var(--cm-fg);', text: t('setupPending') }),
          vecStR.busy
            ? mkItem('wait', `${t('rdVecLoading')} (${Math.max(1, Math.min(99, Math.round(vecStR.indexPct || vecStR.downloadPct || 10)))}%)`)
            : (vecOnR ? mkItem(true, t('rdVecReady')) : mkItem(false, t('rdVecOff'))),
          hasAiR ? mkItem(true, t('rdAiReady')) : mkItem(false, t('rdAiMissing')),
          cdxAwaitR ? mkItem(false, t('rdCodexTrust')) : mkItem(true, t('rdIdeReady')),
          agyPanelMissingR ? mkItem(false, t('rdAgyPanelMissing')) : null,
        );
        const btnRow = el('div', { class: 'cm-row', style: 'gap:6px;flex-shrink:0;flex-wrap:wrap;' },
          agyPanelMissingR
            ? el('button', {
                type: 'button', class: 'cm-btn sm', 'data-action': 'install-agy-features',
                text: t('rdAgyPanelBtn'),
                onclick: async () => {
                  const r = await adapter.installAgyFeatures();
                  showToast(r?.ok ? t('rdAgyPanelDone') : (r?.error || t('prefFailed')), !r?.ok);
                  await loadOverview(true);
                  render();
                },
              })
            : null,
          el('button', {
            type: 'button', class: 'cm-btn sm primary', 'data-action': 'resume-setup', text: t('setupContinue'),
            onclick: () => {
              resumeWizard(state.hostSource || '');
              render();
            },
          }),
        );
        body.append(el('div', { class: 'cm-setup-reminder', role: 'status', style: 'align-items:flex-start;' }, listWrap, btnRow));
      }
      if (state.view === 'wizard') body.append(renderWizardView());
      else if (state.view === 'chat-settings') body.append(renderChatSettingsView());
      else if (state.view === 'chronicle') body.append(renderChronicleView());
      else if (state.view === 'search') body.append(renderSearchView());
      else if (state.view === 'context') body.append(renderContextView());
      else if (state.view === 'compact') body.append(renderCompactView());
      else body.append(renderSettingsView());

      root.append(body);
      if (state.view === 'compact' || state.view === 'context') refreshCompactAction();
      if (prevFeed && !openedPreview && prevFeed.dataset.session === state.compactSessionUid) {
        const feed = body.querySelector('.cm-sc-scroll');
        if (feed) feed.scrollTop = feedTop;
      }
      if (scrollHost && prevHostScroll > 0) scrollHost.scrollTop = prevHostScroll;
      if (prevWinScroll > 0 && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        try { window.scrollTo(0, prevWinScroll); } catch {}
      }
      const tour = renderTourModal();
      if (tour) root.append(tour);
      const stToast = renderStarPromptToast();
      if (stToast) root.append(stToast);
      emitHeaderSnapshot();
    }
    const listeners = new AbortController();
    const { signal } = listeners;
    let disposed = false;
    let unsubscribe;
    let diagnosticsTimer;
    // Unmounting an embedded host must also release document and window listeners.
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (state.showTour) { state.showTour = false; render(); }
          else if (state.langMenuOpen) { state.langMenuOpen = false; render(); }
        }
      }, { signal });
      document.addEventListener('click', (e) => {
        if (state.langMenuOpen && !e.target?.closest?.('.cm-lang-wrap')) {
          state.langMenuOpen = false;
          render();
        }
      }, { signal });
    }

    // Reactive live sync (SSE push when available + debounced focus/visibility sync, 0 polling!)
    let liveRefreshTimer = null;
    let invalidatedOverview;
    function scheduleSilentRefresh(event) {
      if (disposed) return;
      if (pendingOverview && ['db_change', 'chronicle_change', 'reconnected'].includes(event)) {
        invalidatedOverview = overviewReqSeq;
      }
      if (liveRefreshTimer) clearTimeout(liveRefreshTimer);
      if (hasOpenInteractiveUi()) { liveRefreshTimer = null; return; }
      liveRefreshTimer = setTimeout(async () => {
        liveRefreshTimer = null;
        if (disposed || hasOpenInteractiveUi()) return;
        const read = loadOverview(true, { join: true, background: true });
        const seq = overviewReqSeq;
        await read;
        if (disposed || seq !== overviewReqSeq || liveRefreshTimer || hasOpenInteractiveUi()) return;
        // A database event can arrive after the server has taken its snapshot.
        // Read once more after that request finishes, never in parallel with it.
        if (invalidatedOverview === seq) await loadOverview(true, { join: true, background: true });
        if (!disposed && !hasOpenInteractiveUi() && (state.view === 'chronicle' ||
            (state.view === 'settings' && state.settingsTab === 'maintenance' && state.sessionUid
              && typeof adapter.getChronicle === 'function' && ['db_change','chronicle_change','reconnected'].includes(event)))) {
          await loadChronicle(true);
          if (state.view === 'settings' && state.settingsTab === 'maintenance') void refreshTurnJobs();
        }
      }, 250);
    }
    if (typeof adapter.subscribeEvents === 'function') {
      try {
        unsubscribe = adapter.subscribeEvents(event => {
          if (disposed) return;
          state.liveConnected = true;
          if (event === 'history_sync') { historyUpdated(); return; }
          if (event === 'bridge_health') {
            clearTimeout(diagnosticsTimer);
            void loadDiagnostics(true);
            return;
          }
          scheduleSilentRefresh(event);
        });
        state.liveConnected = true;
      } catch {}
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const onRegainFocus = () => {
        if (document.hidden || disposed) return;
        // Only a pending review needs a fresh CLI process on return. Other
        // checks use the cached trust state and the live receipt on disk.
        const trust = state.codexHookVerify?.state;
        if (state.memoryFallback || trust === 'awaiting_trust') queueCodexRefresh(true);
        else if (state.hostSource === 'codex' && trust !== 'active_verified') queueCodexRefresh(false);
        const now = Date.now();
        if (now - state.lastFocusSyncAt < 1500) return;
        state.lastFocusSyncAt = now;
        scheduleSilentRefresh();
      };
      window.addEventListener('focus', onRegainFocus, { signal });
      document.addEventListener('visibilitychange', syncContextSubscription, { signal });
      document.addEventListener('visibilitychange', onRegainFocus, { signal });
    }

    const controller = {
      state,
      dispose() {
        if (disposed) return;
        disposed = true;
        pendingOverview = null;
        foreground.clear();
        compactSessions.clear();
        listeners.abort();
        clearTimeout(compactTick);
        try { stopContextRefresh(); } catch {}
        try { unsubscribe?.(); } catch {}
        unsubscribe = undefined;
        for (const timer of [diagnosticsTimer, diagPreviewTimer, liveRefreshTimer, codexRefreshTimer, codexTrustPollTimer, state.toastTimer, state.vecPollTimer]) clearTimeout(timer);
        root.replaceChildren();
      },
      render,
      refreshCompactAction,
      loadOverview(silent = false, { fresh = false } = {}) {
        return loadOverview(silent, { join: silent && !fresh });
      },
      loadChronicle,
      setLang,
      dismissStarPrompt,
      openWrappedPage,
      setView(nextView, viewOpts = {}) {
        const v = nextView === 'media' ? 'search' : String(nextView || 'chronicle');
        if (v === 'compact' && blockBusyCompact()) return false;
        compactBackground = false;
        if (v === 'compact' && state.view !== 'compact') {
          state.compactReturnView = state.view === 'context' || viewOpts.fromContext ? 'context' : 'chronicle';
        }
        if (v === 'context' && state.view !== 'compact') state.contextExpanded = false;
        state.contextBranchesOpen = false;
        state.view = v;
        if (v === 'wizard') { state.wizardDone = false; state.closeTabBlocked = false; }
        if (v === 'chat-settings') { state.chatSetStep = 1; state.chatSetDone = false; state.chatSetWantProject = false; state.closeTabBlocked = false; }
        if (nextView === 'media') state.searchScope = 'media';
        state.settingsFromSearch = Boolean(viewOpts.fromSearch);
        if (viewOpts.settingsTab) state.settingsTab = viewOpts.settingsTab;
        if ((v === 'settings' || v === 'chronicle') && state.hostSource === 'codex' && !state.memoryActionBusy) {
          void verifyCodex(false);
        }
        if (viewOpts.chrDrawer !== undefined) state.chrDrawer = viewOpts.chrDrawer;
        state.langMenuOpen = false;
        render();
        if (v === 'chronicle' || v === 'chat-settings') void loadChronicle(false);
        else if (v === 'context' && !adapter.getChatContext && !contextSubscription && !state.switchingChat) void loadOverview(true, { join: true });
        else if (v === 'search' && state.searchScope === 'media') void loadMedia();
        else if (v === 'compact') {
          const ov = state.overview || {};
          const autoSubmit = Boolean(viewOpts.autoSubmit);
          const forceRefresh = Boolean(viewOpts.forceRefresh);
          const staleOrMissing = !state.compactData?.ok || compactIsStale() || forceRefresh;
          const canRun = !state.compactLoading && !state.switchingChat && !ov.activeSession?.isNewEmptyChat
            && (ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off'));
          if (staleOrMissing && canRun) {
            void runCompactAnalyze('', forceRefresh, { autoSubmit });
          } else if (!staleOrMissing && autoSubmit && !state.compactLoading) {
            void submitCompact(false, { autoSend: true });
          } else if (!state.overview) {
            void loadOverview(true, { join: true }).then(() => {
              if (!disposed && state.view === 'compact' && !state.compactLoading) {
                const ov2 = state.overview || {};
                if (!ov2.activeSession?.isNewEmptyChat && (ov2.hasAiProvider || (ov2.provider?.mode && ov2.provider.mode !== 'off'))) {
                  void runCompactAnalyze('', forceRefresh, { autoSubmit });
                } else {
                  render();
                }
              }
            });
          }
        }
      },
      async init(initialPayload = null) {
        if (disposed) return;
        const initialSwitch = chatSwitchSeq;
        if (initialPayload && initialPayload.ok) {
          ++overviewReqSeq;
          pendingOverview = null;
          foreground.delete('overview');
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
            resetCompactSession('');
          } else {
            if (initialPayload.activeSession?.sessionUid) state.sessionUid = initialPayload.activeSession.sessionUid;
            resetCompactSession(state.sessionUid || (opts.allowSessionPicker !== false ? (initialPayload.recentSessions?.[0]?.session_uid || '') : ''));
          }
          if (initialPayload.activeSession?.projectKey) state.projectKey = initialPayload.activeSession.projectKey;
          else if (initialPayload.initialWorkspace) state.projectKey = initialPayload.initialWorkspace;
          syncContextSubscription();
          render();
        } else {
          await loadOverview(false, { join: true });
        }
        if (disposed || initialSwitch !== chatSwitchSeq) return;
        if (state.view === 'chronicle' || state.view === 'chat-settings') await loadChronicle(false);
        else if (state.view === 'search' && state.searchScope === 'media') await loadMedia();
        else if (state.view === 'search' && state.searchQuery) await runSearch();
        else if (state.view === 'compact') {
          const ov = state.overview || {};
          if (ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off')) await runCompactAnalyze();
        }
        if (disposed) return;
        // Silent background self-check 2.5s after mount so topbar ⚠ activates automatically if any subsystem failed
        if (typeof adapter.getDiagnostics === 'function') {
          diagnosticsTimer = setTimeout(() => { if (!state.diagData && !state.diagLoading) void loadDiagnostics(true); }, 2500);
        }
        if (state.hostSource === 'codex' || state.overview?.desktopApps?.codex?.detected) {
          void verifyCodex(false);
        }
      },
      setContext({ sessionUid, projectKey, hostSource, isNewEmptyChat, liveChat } = {}) {
        if (disposed) return;
        const mySwitch = ++chatSwitchSeq;
        stopContextRefresh();
        if (hostSource) state.hostSource = hostSource;
        state.pinnedLiveRoute = true;
        state.liveIsNewEmptyChat = Boolean(isNewEmptyChat);
        state.switchingChat = true;
        if (sessionUid !== undefined || isNewEmptyChat !== undefined) {
          state.sessionUid = state.liveIsNewEmptyChat ? '' : String(sessionUid || '');
          state.liveChat = liveChat || null;
          state.contextBranchesOpen = false;
          if (state.overview) {
            state.overview = { ...state.overview,
              activeSession: { sessionUid: state.sessionUid, isNewEmptyChat: state.liveIsNewEmptyChat },
              contextUsage: { available: false } };
          }
          resetCompactSession(state.sessionUid);
          if (state.view === 'compact') state.view = 'context';
          clearChronicleSession();
          shownChronicleSession = state.sessionUid;
        }
        state.projectKey = projectKey !== undefined ? String(projectKey || '') : '';
        render();
        void Promise.all([loadOverview(true, { join: true }), loadChronicle(true)]).finally(() => {
          if (!disposed && mySwitch === chatSwitchSeq) {
            state.switchingChat = false;
            render();
          }
        });
      },
    };

    // A failed first paint never returns its controller to the host. Release
    // everything here, including focus listeners and the bridge subscription.
    try {
      installTooltipSupport(signal);
      render();
      return controller;
    } catch (error) {
      controller.dispose();
      throw error;
    }
  }

  globalScope.mountCrossmemUnifiedUi = mountCrossmemUnifiedUi;
})(typeof window !== 'undefined' ? window : globalThis);
