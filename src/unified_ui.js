/*
 * CrossMem Unified 1-in-1 UI Engine (matches AntiGravity Features visual language)
 * Shared across SEP-1865 MCP App (Codex / Claude / Cursor), AntiGravity AUX_PANE Sidecar, and Localhost WebUI.
 * Uses Modern Web Guidance patterns: state-aware sticky topbar, accessible toolbar with focusgroup fallback,
 * and WCAG 1.4.13 rich ? toggletips (popover="hint" + interestfor + progressive hover/focus fallback).
 */
(function initCrossmemUnifiedUi(globalScope) {
  'use strict';

  const STYLES = `
    :root {
      --cm-bg: var(--color-background-primary, #111318);
      --cm-surface: var(--color-background-secondary, #161921);
      --cm-card: var(--color-background-tertiary, #1b1f29);
      --cm-hover: rgba(255, 255, 255, 0.05);
      --cm-fg: var(--color-text-primary, #eef2f6);
      --cm-muted: var(--color-text-secondary, #94a3b8);
      --cm-border: var(--color-border-primary, rgba(160, 174, 192, 0.18));
      --cm-border-strong: rgba(160, 174, 192, 0.30);
      --cm-emerald: #34d399;
      --cm-emerald-bg: rgba(16, 185, 129, 0.14);
      --cm-emerald-bd: rgba(52, 211, 153, 0.48);
      --cm-indigo: #818cf8;
      --cm-indigo-bg: rgba(129, 140, 248, 0.16);
      --cm-indigo-bd: rgba(129, 140, 248, 0.52);
      --cm-amber: #fbbf24;
      --cm-danger: #f87171;
      --cm-purple: #a78bfa;
      --cm-font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
      --cm-topbar-h: 46px;
    }
    [data-theme="light"] {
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

    /* Sticky Topbar mimicking AntiGravity Features topbar 1-in-1 */
    .cm-sticky-shell {
      position: sticky; top: 0; z-index: 40;
      container-type: scroll-state;
      container-name: cm-topbar;
    }
    .cm-topbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; flex-wrap: wrap;
      min-height: var(--cm-topbar-h);
      padding: 6px 12px;
      background: var(--cm-surface);
      border-bottom: 1px solid var(--cm-border);
      transition: box-shadow .18s ease, background-color .18s ease;
    }
    @container cm-topbar scroll-state(stuck: top) {
      .cm-topbar {
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.32);
      }
    }
    .cm-tb-left {
      display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto;
    }
    .cm-brand-pill {
      display: inline-flex; align-items: center; gap: 6px;
      font-weight: 700; font-size: 12.5px; color: var(--cm-fg);
      white-space: nowrap; flex-shrink: 0;
    }
    .cm-dot {
      width: 7px; height: 7px; border-radius: 999px;
      background: var(--cm-emerald);
      box-shadow: 0 0 8px rgba(52, 211, 153, 0.75);
      display: inline-block; flex-shrink: 0;
    }
    .cm-ver-tag {
      font-size: 10px; font-weight: 700;
      padding: 1px 6px; border-radius: 999px;
      background: var(--cm-emerald-bg);
      border: 1px solid var(--cm-emerald-bd);
      color: var(--cm-emerald);
      font-variant-numeric: tabular-nums;
    }
    .cm-ctx-chip {
      display: inline-flex; align-items: center; gap: 5px;
      max-width: 260px; min-width: 0;
      padding: 3px 8px; border-radius: 999px;
      border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.03);
      color: var(--cm-muted); font-size: 11px; font-weight: 600;
      cursor: pointer; appearance: none; font-family: inherit;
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

    /* AntiGravity-style topbar icon capsule */
    .cm-tb-actions {
      display: flex; align-items: center; gap: 4px; flex-wrap: nowrap; flex-shrink: 0;
    }
    .cm-tb-group {
      display: inline-flex; align-items: center; gap: 3px;
    }
    .cm-tb-sep {
      width: 1px; height: 18px; background: var(--cm-border); margin: 0 3px; flex-shrink: 0;
    }
    .cm-tb-btn {
      appearance: none;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      min-inline-size: 30px; min-block-size: 30px;
      padding: 0 8px; border-radius: 999px;
      border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.03);
      color: var(--cm-muted);
      font: 600 11.5px/1 var(--cm-font);
      cursor: pointer; white-space: nowrap;
      transition: background .14s, border-color .14s, color .14s;
    }
    .cm-tb-btn:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }
    @media (hover: hover) {
      .cm-tb-btn:hover { background: var(--cm-hover); border-color: var(--cm-border-strong); color: var(--cm-fg); }
    }
    .cm-tb-btn[aria-pressed="true"] {
      background: var(--cm-emerald-bg);
      border-color: var(--cm-emerald-bd);
      color: var(--cm-fg);
    }
    .cm-tb-btn.icon-only { padding: 0; min-inline-size: 30px; }
    .cm-tb-count {
      font-size: 10.5px; font-weight: 700; font-variant-numeric: tabular-nums;
      color: var(--cm-emerald);
    }
    .cm-tb-btn.wn-btn { border-color: rgba(251, 191, 36, 0.42); color: var(--cm-amber); background: rgba(251, 191, 36, 0.08); }
    .cm-lang-select {
      appearance: auto;
      height: 30px; padding: 0 7px; border-radius: 999px;
      border: 1px solid var(--cm-border);
      background: rgba(255, 255, 255, 0.03);
      color: var(--cm-fg); font: 600 11px/1 var(--cm-font);
      cursor: pointer; max-width: 108px;
    }
    .cm-lang-select:focus-visible { outline: 2px solid var(--cm-emerald); outline-offset: 2px; }

    /* Main content container */
    .cm-body {
      width: 100%; max-width: 920px; margin: 0 auto;
      padding: 12px 14px 28px;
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
      background: rgba(251, 191, 36, 0.16);
      border: 1px solid rgba(251, 191, 36, 0.42);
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
    .cm-icon-btn {
      appearance: none; display: inline-flex; align-items: center; justify-content: center;
      min-inline-size: 28px; min-block-size: 28px; padding: 0 7px;
      border-radius: 8px; border: 1px solid var(--cm-border);
      background: transparent; color: var(--cm-muted);
      font: 600 12.5px/1 var(--cm-font); cursor: pointer;
    }
    .cm-icon-btn:hover { background: var(--cm-hover); color: var(--cm-fg); border-color: var(--cm-border-strong); }
    .cm-icon-btn.active { background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald); }

    /* Sub-drawer boxes inside Chronicle (Mode settings, Merge, Assign, Context preview) */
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
    .cm-mode-head {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
    }
    .cm-mode-title {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 12.5px; font-weight: 700; color: var(--cm-fg);
    }
    .cm-mode-sub {
      font-size: 11.2px; color: var(--cm-muted); line-height: 1.38;
      white-space: normal; overflow: visible;
    }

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
      cursor: help; padding: 0; flex-shrink: 0;
      vertical-align: middle;
      transition: background .12s, color .12s, border-color .12s;
    }
    .cm-tip-btn:hover, .cm-tip-btn:focus-visible {
      background: var(--cm-emerald-bg);
      border-color: var(--cm-emerald-bd);
      color: var(--cm-emerald);
      outline: none;
    }
    [popover].cm-tip-pop {
      max-width: 310px; width: max-content;
      padding: 9px 11px; border-radius: 10px;
      background: #1c202a; color: #eef2f6;
      border: 1px solid rgba(52, 211, 153, 0.42);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.48);
      font: 400 11.5px/1.45 var(--cm-font);
      white-space: normal; z-index: 9999;
      inset: auto; margin: 0;
    }
    [data-theme="light"] [popover].cm-tip-pop {
      background: #0f172a; color: #f8fafc;
    }
    @supports (position-area: block-end) {
      [popover].cm-tip-pop:not(.cm-tip-js-pos) {
        margin: 6px 0 0 0;
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
      }
    }
    .cm-tip-pop-title { font-weight: 700; color: #6ee7b7; margin-bottom: 3px; font-size: 11.5px; }

    /* Scope toolbar (1-in-1 with AntiGravity Features) */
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
    .cm-scope-btn[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7;
    }
    .cm-scope-btn.is-chat[aria-pressed="true"], .cm-scope-btn.is-chat.static {
      background: var(--cm-indigo-bg); border-color: var(--cm-indigo-bd); color: #c7d2fe;
    }
    .cm-scope-btn.merge-cta {
      margin-left: auto; border-color: var(--cm-emerald-bd); color: var(--cm-emerald); background: rgba(16, 185, 129, 0.09);
    }
    .cm-scope-btn[aria-disabled="true"] { opacity: .45; cursor: not-allowed; }
    .cm-scope-badge { font-size: 10px; opacity: .8; font-variant-numeric: tabular-nums; }

    /* Plane tabs row + project chip */
    .cm-nav-row {
      display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
    }
    .cm-pills { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
    .cm-pill {
      appearance: none; padding: 4px 10px; border-radius: 999px;
      border: 1px solid var(--cm-border); background: transparent;
      color: var(--cm-muted); font: 600 11.2px/1.1 var(--cm-font);
      cursor: pointer; transition: all .13s;
    }
    .cm-pill:hover { color: var(--cm-fg); border-color: var(--cm-border-strong); }
    .cm-pill.on {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: #6ee7b7;
    }
    .cm-proj-chip {
      appearance: none; display: inline-flex; align-items: center; gap: 5px;
      max-width: 220px; padding: 4px 9px; border-radius: 8px;
      border: 1px solid var(--cm-border); background: var(--cm-card);
      color: var(--cm-fg); font: 600 11.2px/1.1 var(--cm-font); cursor: pointer;
    }
    .cm-proj-chip:hover { border-color: var(--cm-emerald-bd); }
    .cm-proj-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-plane-hint { font-size: 11px; color: var(--cm-muted); }

    /* 2-line calm Chronicle cards (1-in-1 with AntiGravity Features) */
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
    .cm-pm-dot.decision { background: #38bdf8; }
    .cm-pm-dot.idea { background: var(--cm-purple); }
    .cm-pm-dot.done { background: #64748b; }
    .cm-pm-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .cm-pm-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .cm-pm-title { font-size: 12.5px; font-weight: 600; color: var(--cm-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-pm-sub { font-size: 11.2px; color: var(--cm-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cm-pm-meta { flex-shrink: 0; font-size: 10.5px; color: var(--cm-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .cm-pm-chev { flex-shrink: 0; font-size: 14px; color: var(--cm-muted); }
    .cm-detail {
      padding: 8px 11px 10px; border-top: 1px solid var(--cm-border);
      display: flex; flex-direction: column; gap: 6px; font-size: 11.8px;
    }

    /* Settings 4-tab menu matching AntiGravity Features popup 1-in-1 */
    .cm-set-tabs {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px;
      padding: 4px; border-radius: 10px;
      background: var(--cm-card); border: 1px solid var(--cm-border);
    }
    .cm-set-tab {
      appearance: none; display: flex; flex-direction: column; align-items: center; gap: 3px;
      padding: 7px 6px; border-radius: 8px; border: 1px solid transparent;
      background: transparent; color: var(--cm-muted);
      font: 600 11px/1.1 var(--cm-font); cursor: pointer;
    }
    .cm-set-tab:hover { color: var(--cm-fg); background: var(--cm-hover); }
    .cm-set-tab.active {
      background: var(--cm-surface); border-color: var(--cm-border-strong); color: var(--cm-fg);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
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
    .cm-card.wn-card { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.07); }
    .cm-card.star-card { border-color: rgba(251, 191, 36, 0.45); background: rgba(251, 191, 36, 0.07); }
    .cm-card.support-card { border-color: rgba(167, 139, 250, 0.42); background: rgba(167, 139, 250, 0.06); }
    .cm-input, .cm-select, .cm-textarea {
      width: 100%; background: var(--cm-surface); color: var(--cm-fg);
      border: 1px solid var(--cm-border); border-radius: 8px;
      padding: 6px 9px; font: inherit; font-size: 12px; outline: none;
    }
    .cm-input:focus, .cm-select:focus, .cm-textarea:focus { border-color: var(--cm-emerald); }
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
    .cm-chk {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11.5px; color: var(--cm-fg); cursor: pointer;
    }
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

    /* Compact responsive topbar for 460px Codex / AntiGravity side panels */
    .cm-svg { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .cm-tb-btn .cm-tb-lbl { display: inline; }
    @media (max-width: 660px) {
      .cm-topbar { padding: 5px 8px; gap: 6px; }
      .cm-tb-btn { padding: 0 7px; min-inline-size: 28px; min-block-size: 28px; }
      .cm-tb-btn[data-nav="search"] .cm-tb-lbl,
      .cm-tb-btn[data-nav="media"] .cm-tb-lbl,
      .cm-tb-btn[data-nav="settings"] .cm-tb-lbl { display: none; }
      .cm-ctx-chip { max-width: 170px; }
      .cm-lang-select { max-width: 104px; padding: 0 6px; }
    }
    @media (max-width: 470px) {
      .cm-ver-tag { display: none; }
      .cm-tb-btn[data-nav="compact"] .cm-tb-lbl { display: none; }
    }

    /* Floating Modal Spotlight (1-in-1 with #agy-wn-toast) */
    .cm-modal-backdrop {
      position: fixed; inset: 0; z-index: 9500;
      background: rgba(5, 7, 11, 0.62);
      backdrop-filter: blur(5px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
    }
    .cm-modal-card {
      width: 100%; max-width: 440px; max-height: calc(100vh - 32px); overflow-y: auto;
      background: var(--cm-surface); border: 1px solid var(--cm-emerald-bd);
      border-radius: 14px; padding: 15px 16px;
      display: flex; flex-direction: column; gap: 10px;
      box-shadow: 0 22px 60px rgba(0, 0, 0, 0.58);
    }

    /* 1-in-1 AntiGravity Features Models & Info Cards */
    .cm-conn-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .cm-prov-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border-radius: 9px;
      border: 1px solid var(--cm-border); background: var(--cm-surface);
    }
    .cm-prov-row.active { border-color: var(--cm-emerald-bd); background: rgba(16, 185, 129, 0.06); }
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
    .cm-cli-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding: 6px 8px; border-radius: 8px;
      border: 1px solid rgba(160, 174, 192, 0.12); background: var(--cm-surface);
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
      display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(78px, 0.85fr) minmax(64px, 0.7fr);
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
  `;

  const SVG_ICONS = {
    search: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>',
    dossier: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6.5"/><line x1="8" y1="9" x2="11" y2="9"/><line x1="8" y1="13" x2="10" y2="13"/><path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12.5 14.5l-4 1 1-4Z"/></svg>',
    scissors: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>',
    image: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    sliders: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    sparkle: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>',
    layers: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>',
    star: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    heart: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
    folder: '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    zap: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    info: '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    pip: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg>',
    expand: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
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
    if (v >= 10000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(v);
  }

  function injectStylesOnce() {
    if (document.getElementById('cm-unified-ui-styles')) return;
    const st = document.createElement('style');
    st.id = 'cm-unified-ui-styles';
    st.textContent = STYLES;
    document.head.appendChild(st);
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
    // Always position deterministically right next to the ? trigger button, clamped inside viewport!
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

    // Progressive hover/focus support when native interestfor is unavailable (WCAG 1.4.13 hoverable + Escape)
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

  function mountCrossmemUnifiedUi(adapter, opts = {}) {
    injectStylesOnce();
    installTooltipSupport();

    const i18nBundle = opts.i18n || globalScope.CROSSMEM_I18N || {};
    const UI_LANGS = i18nBundle.langs || i18nBundle.UI_LANGS || [{ code: 'en', short: 'EN', native: 'English' }, { code: 'ru', short: 'RU', native: 'Русский' }];
    const UI_STRINGS = i18nBundle.strings || i18nBundle.UI_STRINGS || { en: {} };
    const LINKS = i18nBundle.links || i18nBundle.CROSSMEM_LINKS || {};
    const resolveLang = opts.resolveLang || globalScope.resolveCrossmemLang || ((p) => (UI_STRINGS[p] ? p : 'en'));
    const root = opts.root || document.getElementById('app');

    const state = {
      lang: resolveLang('', typeof navigator !== 'undefined' ? navigator.language : 'en'),
      langManual: false,
      view: opts.initialTab || 'chronicle', // 'chronicle' | 'search' | 'compact' | 'media' | 'settings'
      settingsTab: 'models', // 'search' | 'models' | 'apps' | 'info'
      busy: false,
      overview: null,
      chronicle: null,
      showWhatsNew: false,
      whatsNewChecked: false,
      starDismissedLocal: false,
      // Active context
      hostSource: opts.hostSource || '',
      sessionUid: opts.initialSessionUid || '',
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
      // Search
      searchQuery: opts.initialQuery || '',
      searchSource: 'all',
      searchRes: null,
      turnView: null,
      // Compact
      compactSessionUid: '',
      compactUseAi: true,
      compactData: null,
      compactModes: {},
      compactCompiled: '',
      // Media
      mediaQuery: '',
      mediaKind: 'all',
      mediaItems: null,
      mediaL1: {},
      // Settings
      connFormProto: '',
      showAddGeminiKey: false,
      showSupportBox: false,
      cliRefreshing: false,
      liveConnected: false,
      lastFocusSyncAt: 0,
      toastTimer: null,
    };

    const t = (k, vars) => {
      const raw = (UI_STRINGS[state.lang] && UI_STRINGS[state.lang][k]) || (UI_STRINGS.en && UI_STRINGS.en[k]) || k;
      return vars ? fmt(raw, vars) : raw;
    };

    function showToast(msg, isErr = false) {
      if (state.toastTimer) clearTimeout(state.toastTimer);
      let bar = document.getElementById('cm-toast');
      if (!bar) {
        bar = el('div', { id: 'cm-toast', class: 'cm-toast', role: 'status' });
        document.body.appendChild(bar);
      }
      bar.textContent = String(msg || '');
      bar.className = 'cm-toast show' + (isErr ? ' err' : '');
      state.toastTimer = setTimeout(() => {
        bar.className = 'cm-toast';
      }, 3200);
    }

    function openExternal(url) {
      if (adapter.openExternal) {
        adapter.openExternal(url);
        return;
      }
      try { window.open(url, '_blank', 'noopener,noreferrer'); } catch {}
    }

    function copyText(text, okMsg) {
      const s = String(text || '');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(s).then(() => showToast(okMsg || t('copied'))).catch(() => showToast(okMsg || t('copied')));
      } else {
        showToast(okMsg || t('copied'));
      }
    }

    function applyUiPrefsFromOverview(ov) {
      const ui = ov?.uiPrefs || ov?.config?.ui || {};
      if (ui.lang && !state.langManual) state.lang = resolveLang(ui.lang, '');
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
    }

    async function loadOverview(silent = false) {
      if (!silent) { state.busy = true; render(); }
      try {
        const d = await adapter.getOverview({
          sessionUid: state.sessionUid || undefined,
          projectKey: state.projectKey || undefined,
          hostSource: state.hostSource || undefined,
        });
        if (!d || !d.ok) {
          showToast(t('errPrefix') + (d?.error || 'overview failed'), true);
          return;
        }
        state.overview = d;
        applyUiPrefsFromOverview(d);
        if (d.hostSource) state.hostSource = d.hostSource;
        if (!state.sessionUid && d.activeSession?.sessionUid) {
          state.sessionUid = d.activeSession.sessionUid;
        }
        if (!state.projectKey) {
          if (d.activeSession?.projectKey) {
            state.projectKey = d.activeSession.projectKey;
          } else {
            state.projectKey = 'global-unassigned';
          }
        }
        if (!state.compactSessionUid) {
          state.compactSessionUid = state.sessionUid || d.recentSessions?.[0]?.session_uid || '';
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    async function loadChronicle(silent = false) {
      if (!silent) { state.busy = true; render(); }
      try {
        const hostSrc = state.hostSource || state.overview?.activeSession?.source || 'agy';
        const d = await adapter.getChronicle({
          projectKey: state.projectKey || 'global-unassigned',
          sessionUid: state.sessionUid || undefined,
          hostSource: ['agy', 'codex', 'claude'].includes(hostSrc) ? hostSrc : 'agy',
        });
        if (!d || !d.ok) {
          showToast(t('errPrefix') + (d?.error || 'chronicle failed'), true);
        } else {
          state.chronicle = d;
          if (d.activeSession?.sessionUid && !state.sessionUid) state.sessionUid = d.activeSession.sessionUid;
          if (d.activeProjectKey) state.projectKey = d.activeProjectKey;
          else if (d.filterProjectKey) state.projectKey = d.filterProjectKey;
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    async function openMergeDrawer() {
      state.chrDrawer = 'merge';
      state.mergeBusy = true;
      state.mergePreview = null;
      state.mergeResolutions = {};
      render();
      try {
        const d = await adapter.previewBranchMerge({
          projectKey: state.projectKey,
          sessionUid: state.sessionUid,
        });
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
        const d = await adapter.getContextPreview({
          projectKey: state.projectKey || 'global-unassigned',
          sessionUid: state.sessionUid || undefined,
          hostSource: state.hostSource || 'agy',
        });
        state.previewData = d;
      } catch (err) {
        state.previewData = { ok: false, error: String(err?.message || err) };
      }
      render();
    }

    async function runSearch() {
      const q = state.searchQuery.trim();
      if (!q) return;
      state.turnView = null;
      state.busy = true;
      render();
      try {
        state.searchRes = await adapter.search({
          query: q,
          source: state.searchSource === 'all' ? undefined : state.searchSource,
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
          query: state.mediaQuery.trim(),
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

    async function runCompactAnalyze() {
      const sessUid = state.compactSessionUid || state.sessionUid;
      if (!sessUid) return;
      state.busy = true;
      state.compactData = null;
      state.compactCompiled = '';
      render();
      try {
        const d = await adapter.compactAnalyze({
          sessionUid: sessUid,
          useAi: state.compactUseAi,
          lang: state.lang === 'ru' ? 'ru' : 'en',
        });
        if (!d?.ok) {
          showToast(t('errPrefix') + (d?.error || 'compact failed'), true);
        } else {
          state.compactData = d;
          state.compactModes = {};
          for (const th of (d.theses || [])) {
            state.compactModes[th.id] = th.recommendedMode || 'brief';
          }
          state.compactCompiled = String(d.compiled || '');
        }
      } catch (err) {
        showToast(t('errPrefix') + (err?.message || err), true);
      } finally {
        state.busy = false;
        render();
      }
    }

    async function recompileCompact() {
      if (!state.compactData?.plan) return;
      try {
        const d = await adapter.compactCompile({
          plan: state.compactData.plan,
          overrides: state.compactModes,
        });
        if (d?.ok) {
          state.compactCompiled = String(d.compactPrompt || d.rendered || '');
          render();
        }
      } catch {}
    }

    function srcBadgeText(ns) {
      if (ns === 'agy') return 'AGY';
      if (ns === 'codex') return 'Codex';
      if (ns === 'claude') return 'Claude';
      if (ns === 'manual') return t('badgeCustom');
      return '';
    }

    function renderStickyTopbar() {
      const ov = state.overview || {};
      const ch = state.chronicle || {};
      const counts = ch.counts || {};
      const activeCount = Number(counts.plane1 || 0) + Number(counts.plane2 || 0);
      const activePk = String(ch.activeProjectKey || ch.filterProjectKey || state.projectKey || 'global-unassigned');
      const isProjectless = Boolean(ch.memoryPolicy?.isProjectless || activePk === 'global-unassigned');
      const projLabel = isProjectless
        ? t('standaloneChat')
        : String(ch.filterProjectLabel || ch.activeProjectLabel || ov.activeSession?.projectLabel || activePk);
      const hostTag = srcBadgeText(state.hostSource || ov.hostSource || ov.activeSession?.source || '');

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

      const navBtn = (viewKey, iconName, label, extraBadge = null) => el('button', {
        type: 'button',
        class: 'cm-tb-btn',
        'data-nav': viewKey,
        'aria-pressed': String(state.view === viewKey),
        'aria-label': label,
        title: label,
        onclick: () => {
          state.view = viewKey;
          render();
          if (viewKey === 'chronicle' && !state.chronicle) void loadChronicle();
          if (viewKey === 'media' && state.mediaItems === null) void loadMedia();
        },
      },
        svgIcon(iconName),
        el('span', { class: 'cm-tb-lbl', text: label }),
        extraBadge,
      );

      const dmState = typeof adapter.getDisplayModeState === 'function' ? adapter.getDisplayModeState() : null;
      const canPip = Boolean(dmState && Array.isArray(dmState.available) && dmState.available.includes('pip'));
      const canFs = Boolean(dmState && Array.isArray(dmState.available) && dmState.available.includes('fullscreen'));
      const targetDm = dmState?.current && dmState.current !== 'inline'
        ? 'inline'
        : (canPip ? 'pip' : (canFs ? 'fullscreen' : ''));
      const dmBtn = targetDm
        ? el('button', {
            type: 'button',
            class: 'cm-tb-btn icon-only',
            'data-action': 'display-mode',
            'aria-label': targetDm === 'inline' ? t('modeInline') : (targetDm === 'pip' ? t('modePip') : t('modeFullscreen')),
            title: targetDm === 'inline' ? t('modeInline') : (targetDm === 'pip' ? t('modePip') : t('modeFullscreen')),
            onclick: async () => {
              await adapter.requestDisplayMode(targetDm);
              render();
            },
          }, svgIcon(targetDm === 'pip' ? 'pip' : 'expand'))
        : null;

      const langSel = el('select', {
        class: 'cm-lang-select',
        'aria-label': 'Language',
        onchange: (e) => {
          state.lang = e.target.value;
          state.langManual = true;
          void adapter.saveUiPrefs({ lang: state.lang });
          render();
        },
      }, ...UI_LANGS.map((l) => el('option', { value: l.code, selected: l.code === state.lang, text: `${l.short} · ${l.native}` })));

      const tb = el('div', {
        class: 'cm-topbar',
        role: 'toolbar',
        focusgroup: 'toolbar wrap',
        'aria-label': 'CrossMem toolbar',
      },
        el('div', { class: 'cm-tb-left' },
          el('div', { class: 'cm-brand-pill', title: state.liveConnected ? t('liveSyncTitle') : 'CrossMem' },
            el('span', { class: 'cm-dot' }),
            el('span', { text: 'CrossMem' }),
            el('span', { class: 'cm-ver-tag', text: 'v' + (ov.version || i18nBundle.version || '1.7.0') }),
          ),
          ctxChip,
        ),
        el('div', { class: 'cm-tb-actions' },
          el('div', { class: 'cm-tb-group', role: 'group', 'aria-label': 'Views' },
            navBtn('search', 'search', t('navSearch')),
            navBtn('chronicle', 'dossier', t('navMemory'), activeCount > 0 ? el('span', { class: 'cm-tb-count', text: String(activeCount) }) : null),
            navBtn('compact', 'scissors', t('navCompact')),
            navBtn('media', 'image', t('navMedia')),
            navBtn('settings', 'sliders', t('navSettings')),
          ),
          el('span', { class: 'cm-tb-sep', role: 'separator', 'aria-orientation': 'vertical' }),
          dmBtn,
          el('button', {
            type: 'button',
            class: 'cm-tb-btn icon-only wn-btn',
            'data-action': 'whats-new',
            'aria-label': t('whatsNewBtn'),
            title: t('whatsNewBtn'),
            onclick: () => { state.showWhatsNew = !state.showWhatsNew; render(); },
          }, svgIcon('sparkle')),
          el('button', {
            type: 'button',
            class: 'cm-tb-btn icon-only',
            'aria-label': t('refresh'),
            title: t('refresh'),
            onclick: async () => {
              await loadOverview(false);
              if (state.view === 'chronicle') await loadChronicle(false);
            },
          }, svgIcon('refresh')),
          langSel,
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
            el('button', {
              type: 'button', class: 'cm-icon-btn', text: '✕',
              onclick: () => closeWhatsNew(true),
            }),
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
              onclick: () => {
                state.view = 'settings';
                state.settingsTab = 'models';
                closeWhatsNew(true);
              },
            }, svgIcon('sliders'), el('span', { text: t('wnCtaSettings') })),
            el('button', {
              type: 'button', class: 'cm-btn sm', text: t('wnCtaGotIt'),
              onclick: () => closeWhatsNew(true),
            }),
          ),
        ),
      );
    }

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
      panel.append(
        el('div', { class: 'cm-panel-head' },
          el('div', { class: 'cm-panel-title-wrap' },
            svgIcon('dossier'),
            el('span', { class: 'cm-panel-title', text: t('navMemory') }),
            el('span', { class: 'cm-beta-pill', text: 'BETA' }),
            el('span', { class: 'cm-status-pill' + (provMode === 'off' || !recEnabled ? ' muted' : ''), text: statusBadgeLabel }),
          ),
          el('div', { class: 'cm-row' },
            el('button', {
              type: 'button', class: 'cm-icon-btn', title: t('extractChat'), text: '↻',
              onclick: async () => {
                if (!state.sessionUid) { await loadChronicle(false); return; }
                const r = await adapter.extractChronicle({ projectKey: activePk, sessionUid: state.sessionUid, hostSource: memPol.hostSource });
                showToast(r?.ok ? `${t('saved')} (+${r.appliedCount || 0})` : (r?.error || 'Error'), !r?.ok);
                await loadChronicle(false);
              },
            }),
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

      // Drawer: Mode settings with rich ? toggletips on EVERY option!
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
              type: 'button',
              class: 'cm-scope-btn',
              'aria-pressed': String(isInjectActive && injMode === 'every_turn'),
              onclick: (e) => { e.stopPropagation(); void saveChrMode({ recordEnabled: true, injectMode: 'every_turn' }); },
            }, el('span', { text: t('modeEvery') })),
            makeHelpTip(t('modeEvery'), t('tipModeEvery')),
            el('button', {
              type: 'button',
              class: 'cm-scope-btn',
              'aria-pressed': String(isInjectActive && injMode === 'session_start'),
              onclick: (e) => { e.stopPropagation(); void saveChrMode({ recordEnabled: true, injectMode: 'session_start' }); },
            }, el('span', { text: t('modeStart') })),
            makeHelpTip(t('modeStart'), t('tipModeStart')),
          ),
          (isInjectActive && injMode === 'every_turn')
            ? el('div', { class: 'cm-row', onclick: (e) => e.stopPropagation() },
                el('label', { class: 'cm-chk' },
                  el('input', {
                    type: 'checkbox',
                    checked: waitFresh,
                    onchange: (e) => void saveChrMode({ waitForFreshMemory: Boolean(e.target.checked) }),
                  }),
                  el('span', { text: t('waitFresh') }),
                ),
                makeHelpTip(t('waitFresh'), t('tipWaitFresh')),
              )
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
                  type: 'checkbox',
                  checked: decGate,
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

      // Drawer: Agent Context Preview
      if (state.chrDrawer === 'preview') {
        const pd = state.previewData;
        panel.append(
          el('div', { class: 'cm-drawer-box', 'data-panel': 'context-preview' },
            el('div', { class: 'cm-panel-head' },
              el('strong', { text: '👁 ' + t('ctxTitle') }),
              el('button', { type: 'button', class: 'cm-icon-btn', text: '✕', onclick: () => { state.chrDrawer = ''; render(); } }),
            ),
            !pd
              ? el('div', { class: 'cm-muted', text: t('loading') })
              : el('pre', { class: 'cm-pre', text: pd.currentRendered || pd.error || '(empty)' }),
          ),
        );
      }

      // Scope Toolbar (Stage 1 + Stage 2, 1-in-1 with AntiGravity Features!)
      const scopeBar = el('div', { class: 'cm-scope-bar', role: 'toolbar', 'aria-label': t('scopeProject') });
      if (isProjectless) {
        scopeBar.append(
          el('span', { class: 'cm-scope-btn is-chat static', text: t('standaloneChat') }),
          el('span', { class: 'cm-scope-hint', text: t('standaloneHint') }),
          el('button', {
            type: 'button',
            class: 'cm-scope-btn',
            'data-action': 'assign-project',
            style: 'margin-left:auto;',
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
          if (r?.ok) {
            showToast(t('saved'));
            await loadChronicle(true);
          } else {
            showToast(t('errPrefix') + (r?.error || 'Failed'), true);
          }
        };

        scopeBar.append(
          el('div', { class: 'cm-scope-group', role: 'group' },
            el('button', {
              type: 'button', class: 'cm-scope-btn',
              'data-scope-mode': 'project',
              'aria-pressed': String(!memPol.isChatIsolated),
              text: t('scopeProject'),
              onclick: () => { if (memPol.isChatIsolated) void savePol({ scope: 'project' }); },
            }),
            makeHelpTip(t('scopeProject'), t('tipScopeProject')),
            el('button', {
              type: 'button', class: 'cm-scope-btn is-chat',
              'data-scope-mode': 'chat',
              'aria-pressed': String(Boolean(memPol.isChatIsolated)),
              text: t('chatBranch'),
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
            : ['agy', 'codex', 'claude'].filter((s) => s !== hostKey);
          const activeExt = Array.isArray(memPol.externalSources) ? memPol.externalSources : [];
          const srcCounts = ch.sourceCounts || {};
          const extLbls = { agy: 'AntiGravity', codex: 'Codex', claude: 'Claude' };
          const grpExt = el('div', { class: 'cm-scope-group', role: 'group' },
            el('span', { class: 'cm-scope-hint', text: '+' }),
          );
          for (const sk of availExt) {
            const isOn = Boolean(memPol.includeExternal && activeExt.includes(sk));
            const sCnt = Number(srcCounts?.[sk]?.sessions || 0);
            grpExt.append(
              el('button', {
                type: 'button', class: 'cm-scope-btn',
                'data-ext-source': sk,
                'aria-pressed': String(isOn),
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
              type: 'button',
              class: 'cm-scope-btn merge-cta',
              'data-action': 'branch-merge',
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
      const projChipText = isProjectless
        ? t('noWs')
        : String(ch.filterProjectLabel || ch.activeProjectLabel || activePk);
      panel.append(
        el('div', { class: 'cm-nav-row' },
          el('div', { class: 'cm-pills' }, ...tabs.map(([pk, lbl]) => el('button', {
            type: 'button',
            class: 'cm-pill' + (state.plane === pk ? ' on' : ''),
            text: lbl,
            onclick: () => { state.plane = pk; render(); },
          }))),
          el('button', {
            type: 'button', class: 'cm-proj-chip', 'data-action': 'project-chip',
            onclick: () => { state.chrDrawer = state.chrDrawer === 'assign' ? '' : 'assign'; render(); },
          }, el('span', { text: `📁 ${projChipText} ▾` })),
        ),
      );

      // Drawer: Stage 2 Branch Merge & Conflict Resolution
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
            const row = el('div', { class: 'cm-card' },
              el('strong', { text: (cf ? '⚠ ' : '✓ ') + bc.title }),
            );
            if (cf) {
              row.append(el('div', { class: 'cm-muted', text: t('mergeConflictWith', { title: cf.projectTitle, reason: cf.reason }) }));
              const curAct = state.mergeResolutions[bc.topicId]?.action || 'replace_project';
              const sel = el('select', {
                class: 'cm-select',
                onchange: (e) => { state.mergeResolutions[bc.topicId] = { action: e.target.value, projectTopicId: cf.projectTopicId }; },
              },
                el('option', { value: 'replace_project', selected: curAct === 'replace_project', text: t('mergeActReplace') }),
                el('option', { value: 'promote', selected: curAct === 'promote', text: t('mergeActBoth') }),
                el('option', { value: 'keep_project', selected: curAct === 'keep_project', text: t('mergeActKeep') }),
                el('option', { value: 'skip', selected: curAct === 'skip', text: t('mergeActSkip') }),
              );
              row.append(sel);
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
                    projectKey: activePk,
                    sessionUid: state.sessionUid,
                    resolutions: state.mergeResolutions,
                    switchToProjectScope: true,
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

      // Drawer: Stage 1 & 2 Assign Project + Create 0-folder + Cross-IDE Manual Links + Migrate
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
              value: pr.projectKey,
              selected: pr.projectKey === activePk,
              text: `${pr.label}${tagPart} (${pr.cardCount || 0} ${t('topics')} · ${pr.sessionCount || 0} ${t('sessions')})`,
            });
          }),
        );
        const newInp = el('input', { type: 'text', class: 'cm-input', placeholder: t('assignNewPh') });
        const mvChk = el('input', { type: 'checkbox', checked: true });
        ab.append(
          prSel,
          newInp,
          el('label', { class: 'cm-chk' }, mvChk, el('span', { text: t('assignMoveChk') })),
        );

        const foot = el('div', { class: 'cm-row' },
          el('button', { type: 'button', class: 'cm-btn sm', text: t('cancel'), onclick: () => { state.chrDrawer = ''; render(); } }),
          el('button', {
            type: 'button', class: 'cm-btn sm primary', text: t('assignApply'),
            onclick: async () => {
              const target = newInp.value.trim() || prSel.value;
              if (!target) return;
              const r = await adapter.assignProject({
                sessionUid: state.sessionUid,
                targetProjectKey: target,
                moveSessionCards: mvChk.checked,
                createManual: Boolean(newInp.value.trim()),
              });
              if (r?.ok) {
                state.chrDrawer = '';
                state.projectKey = r.projectKey || target;
                showToast(t('assignDone', { label: r.projectLabel || target, moved: r.movedCards || 0 }));
                await loadOverview(true);
                await loadChronicle(false);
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
                  sessionUid: state.sessionUid,
                  targetProjectKey: target,
                  moveSessionCards: mvChk.checked,
                  createManual: Boolean(newInp.value.trim()),
                });
                if (r?.ok) {
                  state.chrDrawer = '';
                  state.projectKey = r.projectKey || target;
                  if (r.briefPrompt) copyText(r.briefPrompt, t('assignMigrateCopied', { label: r.projectLabel || target }));
                  else showToast(t('assignDone', { label: r.projectLabel || target, moved: r.movedCards || 0 }));
                  await loadOverview(true);
                  await loadChronicle(false);
                } else {
                  showToast(t('errPrefix') + (r?.error || 'Failed'), true);
                }
              },
            }),
          );
        }
        ab.append(foot);

        // Stage 2: Cross-IDE manual links + detach to standalone
        if (!isProjectless && activePk) {
          const linkedList = Array.isArray(ch.activeProjectLinked) ? ch.activeProjectLinked : [];
          ab.append(el('div', { class: 'cm-muted', style: 'padding-top:6px;border-top:1px solid var(--cm-border);', text: t('linkedProjectsTitle') }));
          if (linkedList.length) {
            ab.append(
              el('div', { class: 'cm-row' }, ...linkedList.map((lp) => el('button', {
                type: 'button', class: 'cm-scope-btn', title: t('unlinkTip'),
                text: `${lp.label}${lp.nativeSource ? ` [${srcBadgeText(lp.nativeSource)}]` : ''} ×`,
                onclick: async () => {
                  const r = await adapter.linkProject({ action: 'unlink', projectKeyA: activePk, projectKeyB: lp.projectKey });
                  if (r?.ok) { showToast(t('unlinkedOk')); await loadChronicle(false); }
                },
              }))),
            );
          }
          const linkedSet = new Set([activePk, ...linkedList.map((x) => x.projectKey)]);
          const linkable = projects.filter((p) => !linkedSet.has(p.projectKey));
          if (linkable.length) {
            const lSel = el('select', { class: 'cm-select cm-grow' },
              el('option', { value: '', text: t('linkAnotherPh') }),
              ...linkable.map((p) => el('option', {
                value: p.projectKey,
                text: `${p.label}${p.nativeSource ? ` [${srcBadgeText(p.nativeSource)}]` : ''}`,
              })),
            );
            ab.append(
              el('div', { class: 'cm-row nowrap' },
                lSel,
                el('button', {
                  type: 'button', class: 'cm-btn sm', text: t('linkBtn'),
                  onclick: async () => {
                    if (!lSel.value) return;
                    const r = await adapter.linkProject({ action: 'link', projectKeyA: activePk, projectKeyB: lSel.value });
                    if (r?.ok) { showToast(t('linkedOk')); await loadChronicle(false); }
                  },
                }),
              ),
            );
          }
          ab.append(
            el('button', {
              type: 'button', class: 'cm-link-btn', style: 'color:var(--cm-muted);align-self:flex-start;',
              text: t('detachStandalone'),
              onclick: async () => {
                const r = await adapter.assignProject({ sessionUid: state.sessionUid, targetProjectKey: 'global-unassigned', moveSessionCards: false });
                if (r?.ok) {
                  state.chrDrawer = '';
                  state.projectKey = 'global-unassigned';
                  showToast(t('detachedOk'));
                  await loadChronicle(false);
                }
              },
            }),
          );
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
                    projectKey: activePk,
                    title: ti.value.trim(),
                    layer2Summary: su.value.trim(),
                    kind: 'decision',
                    state: 'foreground_active',
                    scopeSessionUid: memPol.isChatIsolated ? state.sessionUid : '',
                  });
                  if (r?.ok) { state.chrDrawer = ''; showToast(t('saved')); await loadChronicle(false); }
                },
              }),
            ),
          ),
        );
      }

      // Cards list (2-line calm cards matching AntiGravity Features!)
      let list = Array.isArray(ch[state.plane]) ? ch[state.plane] : [];
      if (state.plane === 'archive' && list.length > 6) {
        panel.append(
          el('input', {
            type: 'text', class: 'cm-input', placeholder: t('filterArch'), value: state.archiveQuery,
            oninput: (e) => { state.archiveQuery = e.target.value; render(); },
          }),
        );
        if (state.archiveQuery.trim()) {
          const q = state.archiveQuery.trim().toLowerCase();
          list = list.filter((c) => `${c.title || ''} ${c.layer2Summary || ''}`.toLowerCase().includes(q));
        }
      }

      if (!state.sessionUid && !list.length && (state.hostSource === 'codex' || state.hostSource === 'claude')) {
        panel.append(
          el('div', { class: 'cm-empty' },
            el('strong', { text: t('noActiveChatTitle') }),
            el('div', { style: 'margin-top:4px;', text: t('noActiveChatDesc') }),
          ),
        );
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
              el('span', { class: 'cm-pm-meta', text: `${fCnt} ${t('factsShort')} · ${lCnt} ${t('linksShort')}` }),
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
                  onclick: async () => {
                    await adapter.saveCard({ topicId: c.topicId, projectKey: c.projectKey, pinned: !c.pinned });
                    await loadChronicle(true);
                  },
                }),
                el('button', {
                  type: 'button', class: 'cm-btn sm',
                  text: state.plane === 'archive' ? t('restore') : t('toArchive'),
                  onclick: async () => {
                    await adapter.saveCard({
                      topicId: c.topicId, projectKey: c.projectKey,
                      state: state.plane === 'archive' ? 'foreground_active' : 'completed_archived',
                    });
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

      // Footer
      panel.append(
        el('div', { class: 'cm-panel-head' },
          el('button', {
            type: 'button', class: 'cm-btn sm', text: t('addTopic'),
            onclick: () => { state.chrDrawer = state.chrDrawer === 'add' ? '' : 'add'; render(); },
          }),
          (ov.recentSessions && ov.recentSessions.length > 1 && opts.allowSessionPicker !== false)
            ? el('select', {
                class: 'cm-select', style: 'max-width:240px;',
                'aria-label': t('boundChat'),
                onchange: (e) => {
                  const chosen = (ov.recentSessions || []).find((s) => s.session_uid === e.target.value);
                  state.sessionUid = e.target.value;
                  state.projectKey = chosen?.project_key || 'global-unassigned';
                  void loadChronicle(false);
                },
              }, ...ov.recentSessions.slice(0, 25).map((s) => el('option', {
                value: s.session_uid,
                selected: s.session_uid === state.sessionUid,
                text: `[${String(s.source || '').toUpperCase()}] ${(s.title || s.session_uid).slice(0, 42)}`,
              })))
            : null,
        ),
      );
      return panel;
    }

    function renderSearchView() {
      const panel = el('div', { class: 'cm-panel', 'data-view': 'search' });
      const inp = el('input', {
        type: 'text', class: 'cm-input cm-grow', placeholder: t('searchPh'), value: state.searchQuery,
        oninput: (e) => { state.searchQuery = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') void runSearch(); },
      });
      panel.append(
        el('div', { class: 'cm-row nowrap' },
          inp,
          el('button', { type: 'button', class: 'cm-btn primary', text: t('find'), onclick: () => void runSearch() }),
        ),
        el('div', { class: 'cm-pills' }, ...[['all', t('all')], ['agy', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude']].map(([s, lbl]) => el('button', {
          type: 'button', class: 'cm-pill' + (state.searchSource === s ? ' on' : ''), text: lbl,
          onclick: () => { state.searchSource = s; if (state.searchQuery.trim()) void runSearch(); else render(); },
        }))),
      );
      if (!state.searchRes) {
        panel.append(el('div', { class: 'cm-empty', text: t('fallbackHint') }));
      } else {
        const sr = state.searchRes;
        const hits = sr.hits || [];
        const cHits = sr.chronicleHits || [];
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

    function renderCompactView() {
      const ov = state.overview || {};
      const hasAi = Boolean(ov.hasAiProvider || (ov.provider?.mode && ov.provider.mode !== 'off'));
      const panel = el('div', { class: 'cm-panel', 'data-view': 'compact' },
        el('div', { class: 'cm-panel-head' },
          el('div', { class: 'cm-panel-title-wrap' },
            svgIcon('scissors'),
            el('span', { class: 'cm-panel-title', text: t('compactTitle') }),
            el('span', { class: 'cm-beta-pill', text: 'BETA' }),
          ),
          hasAi
            ? el('div', { class: 'cm-pills' },
                el('button', {
                  type: 'button', class: 'cm-pill' + (state.compactUseAi ? ' on' : ''),
                  text: t('compactAi'),
                  onclick: () => { state.compactUseAi = true; render(); },
                }),
                el('button', {
                  type: 'button', class: 'cm-pill' + (!state.compactUseAi ? ' on' : ''),
                  text: t('compactOffline'),
                  onclick: () => { state.compactUseAi = false; render(); },
                }),
              )
            : null,
        ),
        el('div', { class: 'cm-muted', text: t('compactHint') }),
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
      } else {
        const sessions = ov.recentSessions || [];
        const sSel = el('select', {
          class: 'cm-select cm-grow',
          onchange: (e) => { state.compactSessionUid = e.target.value; },
        }, ...sessions.slice(0, 30).map((s) => el('option', {
          value: s.session_uid,
          selected: s.session_uid === (state.compactSessionUid || state.sessionUid),
          text: `[${String(s.source || '').toUpperCase()}] ${(s.title || s.session_uid).slice(0, 48)} (${s.turn_count || 0})`,
        })));
        panel.append(
          el('div', { class: 'cm-row nowrap' },
            sSel,
            el('button', { type: 'button', class: 'cm-btn primary', disabled: state.busy, text: t('analyze'), onclick: () => void runCompactAnalyze() }),
          ),
        );
        if (state.compactData?.ok) {
          const cd = state.compactData;
          panel.append(el('div', { class: 'cm-muted', text: cd.summaryLine || '' }));
          for (const th of (cd.theses || [])) {
            const mode = state.compactModes[th.id] || 'brief';
            panel.append(
              el('div', { class: 'cm-card' },
                el('div', { class: 'cm-panel-head' },
                  el('strong', { text: th.title || th.id }),
                  el('div', { class: 'cm-pills' }, ...[['keep', t('keepFull')], ['brief', t('brief')], ['drop', t('drop')]].map(([mv, lbl]) => el('button', {
                    type: 'button', class: 'cm-pill' + (mode === mv ? ' on' : ''), text: lbl,
                    onclick: () => { state.compactModes[th.id] = mv; void recompileCompact(); },
                  }))),
                ),
                th.detail ? el('div', { class: 'cm-muted', text: th.detail }) : null,
              ),
            );
          }
          if (state.compactCompiled) {
            panel.append(
              el('textarea', { class: 'cm-textarea', rows: '6', value: state.compactCompiled, oninput: (e) => { state.compactCompiled = e.target.value; } }),
              el('div', { class: 'cm-row' },
                el('button', { type: 'button', class: 'cm-btn primary', text: '📋 ' + t('copy'), onclick: () => copyText(state.compactCompiled, t('copied')) }),
                adapter.sendToChat
                  ? el('button', {
                      type: 'button', class: 'cm-btn', text: '↗ ' + t('sendChat'),
                      onclick: async () => { await adapter.sendToChat(state.compactCompiled); showToast(t('sent')); },
                    })
                  : null,
              ),
            );
          }
        }
      }
      return panel;
    }

    function renderMediaView() {
      const panel = el('div', { class: 'cm-panel', 'data-view': 'media' },
        el('div', { class: 'cm-row nowrap' },
          el('input', {
            type: 'text', class: 'cm-input cm-grow', placeholder: t('mediaPh'), value: state.mediaQuery,
            oninput: (e) => { state.mediaQuery = e.target.value; },
            onkeydown: (e) => { if (e.key === 'Enter') void loadMedia(); },
          }),
          el('button', { type: 'button', class: 'cm-btn primary', text: t('find'), onclick: () => void loadMedia() }),
        ),
        el('div', { class: 'cm-pills' }, ...[
          ['all', t('mediaAll')],
          ['image', t('mediaImages')],
          ['pdf', t('mediaPdf')],
          ['doc', t('mediaDocs')],
        ].map(([k, lbl]) => el('button', {
          type: 'button', class: 'cm-pill' + (state.mediaKind === k ? ' on' : ''), text: lbl,
          onclick: () => { state.mediaKind = k; void loadMedia(); },
        }))),
      );
      const items = state.mediaItems || [];
      if (!items.length) {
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
                  fpath
                    ? el('button', {
                        type: 'button', class: 'cm-btn sm', text: t('copyPath'),
                        onclick: () => copyText(fpath, t('pathCopied')),
                      })
                    : null,
                ),
                el('div', { class: 'cm-muted', style: 'line-height:1.38;', text: summary }),
              ),
            ),
          );
        }
      }
      return panel;
    }

    function renderSettingsView() {
      const ov = state.overview || {};
      const cfg = ov.config || {};
      const cfgCh = cfg.chronicle || {};
      const cp = ov.customProvider || {};
      const cliTools = ov.cliTools || {};
      const routing = cfgCh.routing || { enabled: false, cliEnabled: [], cliModels: {}, byTask: {}, keepWarm: true };
      const usage = ov.usage || {};
      const keys = ov.keys || [];
      const curProv = String(cfgCh.provider || ov.provider?.mode || 'off');

      const panel = el('div', { class: 'cm-panel', 'data-view': 'settings' });
      const sTabs = [
        ['search', 'search', t('setTabSearch')],
        ['models', 'sparkle', t('setTabModels')],
        ['apps', 'layers', t('setTabApps')],
        ['info', 'info', t('setTabInfo')],
      ];
      panel.append(
        el('div', { class: 'cm-set-tabs' }, ...sTabs.map(([k, ic, lbl]) => el('button', {
          type: 'button',
          class: 'cm-set-tab' + (state.settingsTab === k ? ' active' : ''),
          'data-settings-tab': k,
          onclick: () => { state.settingsTab = k; render(); },
        }, svgIcon(ic), el('span', { text: lbl })))),
      );

      if (state.settingsTab === 'search') {
        const enabled = new Set(Array.isArray(cfg.enabledSources) ? cfg.enabledSources : ['agy', 'codex', 'claude']);
        const strictChk = el('input', {
          type: 'checkbox', checked: cfg.strictWorkspace !== false,
          onchange: async (e) => {
            await adapter.saveConfig({ strictWorkspace: Boolean(e.target.checked) });
            showToast(t('saved'));
            await loadOverview(true);
          },
        });
        panel.append(
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-row' },
              el('label', { class: 'cm-chk' }, strictChk, el('span', { text: t('strictLbl') })),
              makeHelpTip(t('strictLbl'), t('tipStrictWorkspace')),
            ),
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-muted', text: t('sourcesLbl') }),
              ...[['agy', 'AntiGravity'], ['codex', 'Codex'], ['claude', 'Claude']].map(([s, lbl]) => el('label', { class: 'cm-chk' },
                el('input', {
                  type: 'checkbox', checked: enabled.has(s),
                  onchange: async (e) => {
                    if (e.target.checked) enabled.add(s); else enabled.delete(s);
                    if (enabled.size === 0) { e.target.checked = true; enabled.add(s); return; }
                    await adapter.saveConfig({ enabledSources: [...enabled] });
                    showToast(t('saved'));
                    await loadOverview(true);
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
          ),
        );
      }

      if (state.settingsTab === 'models') {
        // 1. Connect Models card — 1-in-1 with AntiGravity Features ("+ Gemini API | + OpenAI / ПК | + Anthropic")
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
              type: 'button', class: 'cm-btn sm' + (state.showAddGeminiKey ? ' primary' : ''),
              text: '+ Gemini API',
              onclick: () => { state.showAddGeminiKey = !state.showAddGeminiKey; state.connFormProto = ''; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'openai-compat' ? ' primary' : ''),
              text: '+ OpenAI / Local',
              onclick: () => { state.connFormProto = state.connFormProto === 'openai-compat' ? '' : 'openai-compat'; state.showAddGeminiKey = false; render(); },
            }),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (state.connFormProto === 'anthropic' ? ' primary' : ''),
              text: '+ Anthropic',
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

        // 2. Connected Models + CLI Subscriptions & Task Tandem (1-in-1 with AntiGravity Features!)
        const namedConns = Array.isArray(cp.connections) ? cp.connections : [];
        const activeCount = (keys.length > 0 ? 1 : 0) + namedConns.length;
        const modelsCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('connectedModelsTitle') }),
            el('span', { class: 'cm-host-badge', text: String(activeCount) }),
          ),
          el('div', { class: 'cm-muted', text: t('connectedModelsSub') }),
        );

        // Active provider row: Google Gemini API
        const isGemActive = curProv === 'byok-gemini';
        modelsCard.append(
          el('div', { class: 'cm-prov-row' + (isGemActive ? ' active' : '') },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
              el('strong', { style: 'font-size:12px;', text: 'Google Gemini API' }),
              el('span', { class: 'cm-host-badge', text: 'Gemini' }),
            ),
            el('button', {
              type: 'button', class: 'cm-btn sm' + (isGemActive ? ' primary' : ''),
              text: isGemActive ? t('activeBtn') : t('selectBtn'),
              onclick: async () => {
                await adapter.saveConfig({ provider: 'byok-gemini' });
                showToast(t('saved'));
                await loadOverview(true);
              },
            }),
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
                  await adapter.saveConfig({ provider: cn.protocol, activeConnectionId: cn.id });
                  showToast(t('saved'));
                  await loadOverview(true);
                },
              }),
            ),
          );
        }

        // CLI Subscriptions & Task Tandem box
        const cliBox = el('div', { class: 'cm-cli-box' },
          el('div', { class: 'cm-panel-head' },
            el('div', { class: 'cm-row' },
              svgIcon('zap'),
              el('strong', { style: 'font-size:12px;', text: t('tandemTitle') }),
              makeHelpTip(t('tandemTitle'), t('tipCliModels')),
            ),
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-host-badge', text: t('hotPoolBadge') }),
              el('button', {
                type: 'button', class: 'cm-icon-btn', title: t('refresh'),
                onclick: async () => {
                  state.cliRefreshing = true; render();
                  const r = await adapter.refreshCliStatus();
                  if (r?.ok && state.overview) state.overview.cliTools = r.cliTools;
                  state.cliRefreshing = false; render();
                },
              }, svgIcon('refresh')),
            ),
          ),
          el('div', { class: 'cm-muted', text: t('tandemSub') }),
        );

        const cliLabels = {
          agy: 'AntiGravity CLI (agy)',
          codex: 'Codex CLI',
          gemini: 'Gemini CLI',
          claude: 'Claude CLI',
        };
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
          const sel = el('select', { class: 'cm-select', id: `cm-cli-model-${cid}`, style: 'max-width:195px;' },
            ...models.map((m) => el('option', { value: m.id, selected: m.id === curModel, text: m.label || m.id || `Default ${cid}` })),
          );
          cliChecks[cid] = chk;
          cliModelSels[cid] = sel;
          cliBox.append(
            el('div', { class: 'cm-cli-row' },
              el('label', { class: 'cm-chk', title: installed ? (info.path || t('cliFound')) : t('cliMissing') },
                chk,
                el('span', { class: 'cm-dot-sm' + (installed ? ' ok' : '') }),
                el('span', { style: installed ? 'font-weight:600;' : 'color:var(--cm-muted);', text: cliLabels[cid] }),
              ),
              el('div', { class: 'cm-row nowrap' },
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

        // 3-role Tandem Task Routing (Radar / Chronicle / Compact) + Warm Daemon checkbox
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
                const nextByTask = {};
                if (selRadar.value !== 'auto') nextByTask.radar = selRadar.value;
                if (selChr.value !== 'auto') nextByTask.chronicle = selChr.value;
                if (selCmp.value !== 'auto') nextByTask.compact = selCmp.value;
                await adapter.saveConfig({
                  routing: {
                    ...routing,
                    enabled: nextEnabled.length > 0 || Object.keys(nextByTask).length > 0,
                    cliEnabled: nextEnabled,
                    cliModels: nextModels,
                    byTask: nextByTask,
                    keepWarm: Boolean(warmChk.checked),
                  },
                });
                showToast(t('saved'));
                await loadOverview(true);
              },
            }),
          ),
        );
        modelsCard.append(cliBox);
        panel.append(modelsCard);

        // 3. Google Gemini API · Limits & Keys (1-in-1 6-model RPD/RPM quota table!)
        const usageModels = Array.isArray(usage.models) ? usage.models : [];
        const totalToday = Number(
          usage.totalRequestsToday !== undefined
            ? usage.totalRequestsToday
            : (usage.rpdUsed !== undefined ? usage.rpdUsed : keys.reduce((s, k) => s + Number(k.usedToday || k.rpdUsed || 0), 0)),
        );
        const totalCap = Math.max(
          1,
          usageModels.reduce((s, m) => s + Number(m.rpdLimit || 0), 0) || Number(usage.rpdLimit || 9500),
        );
        const pctTot = Math.min(100, Math.round((totalToday / totalCap) * 100));
        const resetTxt = usage.resetInLabel ? ` · ${t('resetIn', { t: usage.resetInLabel })}` : '';

        const kLbl = el('input', { class: 'cm-input', style: 'max-width:120px;', placeholder: t('keyLabelPh') });
        const kVal = el('input', { class: 'cm-input cm-grow', type: 'password', placeholder: 'AIzaSy…' });
        const keyCard = el('div', { class: 'cm-card' },
          el('div', { class: 'cm-panel-head' },
            el('span', { class: 'cm-subhdr', text: t('geminiLimitsTitle') }),
            el('span', { class: 'cm-host-badge', text: `${totalToday} ${t('perDayShort')}` }),
          ),
          el('div', { class: 'cm-row', style: 'justify-content:space-between;' },
            el('div', { class: 'cm-row' },
              el('span', { class: 'cm-dot-sm' + (keys.length > 0 ? ' ok' : '') }),
              el('span', { style: 'font-size:11.5px;font-weight:600;', text: t('totalReqs', { n: totalToday }) }),
              resetTxt ? el('span', { class: 'cm-muted', text: resetTxt }) : null,
            ),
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

        // Full 6-model RPD/RPM quota table (exact match to AntiGravity Features!)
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
      }

      if (state.settingsTab === 'apps') {
        const apps = ov.desktopApps || {};
        const appCard = el('div', { class: 'cm-card' }, el('div', { class: 'cm-subhdr', text: t('appsTitle') }));
        for (const [aid, lbl] of [['antigravity', 'AntiGravity'], ['codex', 'Codex Desktop / CLI'], ['claude', 'Claude Desktop / Code']]) {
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
        panel.append(
          appCard,
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-subhdr', text: t('enginesTitle') }),
            el('div', { class: 'cm-eng-grid' },
              el('div', { class: 'cm-eng-item' }, el('strong', { text: t('engOfflineTitle') }), el('div', { class: 'cm-muted', text: t('engOfflineDesc') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engFreeTitle') }), el('div', { class: 'cm-muted', text: t('engFreeDesc') })),
              el('div', { class: 'cm-eng-item warn' }, el('strong', { text: t('engCliTitle') }), el('div', { class: 'cm-muted', text: t('engCliDesc') }), el('div', { style: 'color:var(--cm-amber);font-size:10.8px;', text: t('engCliWarn') })),
              el('div', { class: 'cm-eng-item best' }, el('strong', { text: t('engComboTitle') }), el('div', { class: 'cm-muted', text: t('engComboDesc') })),
            ),
          ),
        );
      }

      if (state.settingsTab === 'info') {
        const tot = ov.database?.totals || {};
        const verStr = 'v' + (ov.version || i18nBundle.version || '1.7.0');
        panel.append(
          el('div', { class: 'cm-card' },
            el('div', { class: 'cm-panel-head' },
              el('div', { class: 'cm-row' },
                el('span', { class: 'cm-dot-sm ok' }),
                el('strong', { style: 'font-size:13px;', text: t('installedLatest') }),
              ),
              el('span', { class: 'cm-ver-tag', text: verStr }),
            ),
            el('div', { class: 'cm-muted', text: `CrossMem ${verStr} · ${tot.sessions || 0} ${t('sessions')} · ${tot.topics || 0} ${t('topics')}` }),
          ),
          el('div', { class: 'cm-info-cta-grid' },
            el('button', {
              type: 'button', class: 'cm-btn star',
              onclick: () => openExternal(LINKS.githubRepo || 'https://github.com/WiseYaroslav28/crossmem'),
            }, svgIcon('star'), el('span', { text: t('starBtn') })),
            el('button', {
              type: 'button', class: 'cm-btn donate',
              onclick: () => { state.showSupportBox = !state.showSupportBox; render(); },
            }, svgIcon('heart'), el('span', { text: t('donateBtn') })),
          ),
          el('button', {
            type: 'button', class: 'cm-info-link-row',
            onclick: () => { state.showWhatsNew = true; render(); },
          },
            el('span', { class: 'cm-row' }, svgIcon('sparkle'), el('span', { text: t('whatsNewTitle') })),
            el('span', { class: 'cm-new-pill', text: 'NEW' }),
          ),
          el('div', { class: 'cm-card support-card' },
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
          ),
        );
      }

      return panel;
    }

    function render() {
      if (!root) return;
      root.innerHTML = '';
      root.append(renderStickyTopbar());
      const body = el('div', { class: 'cm-body' });

      if (state.view === 'chronicle') body.append(renderChronicleView());
      else if (state.view === 'search') body.append(renderSearchView());
      else if (state.view === 'compact') body.append(renderCompactView());
      else if (state.view === 'media') body.append(renderMediaView());
      else body.append(renderSettingsView());

      root.append(body);
      const wn = renderWhatsNewCard();
      if (wn) root.append(wn);
    }

    // Close floating Spotlight modal on Escape
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.showWhatsNew) closeWhatsNew(true);
      });
    }

    // Reactive live sync (SSE push when available + debounced focus/visibility sync, 0 polling!)
    let unsubEvents = null;
    let liveRefreshTimer = null;
    function scheduleSilentRefresh() {
      // Never clobber an actively edited text field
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
        unsubEvents = adapter.subscribeEvents(() => {
          state.liveConnected = true;
          scheduleSilentRefresh();
        });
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
      async init(initialPayload = null) {
        if (initialPayload && initialPayload.ok) {
          state.overview = initialPayload;
          applyUiPrefsFromOverview(initialPayload);
          if (initialPayload.hostSource) state.hostSource = initialPayload.hostSource;
          if (initialPayload.initialTab) state.view = initialPayload.initialTab;
          if (initialPayload.initialQuery) state.searchQuery = initialPayload.initialQuery;
          if (initialPayload.activeSession?.sessionUid) state.sessionUid = initialPayload.activeSession.sessionUid;
          if (initialPayload.activeSession?.projectKey) state.projectKey = initialPayload.activeSession.projectKey;
          else if (initialPayload.initialWorkspace) state.projectKey = initialPayload.initialWorkspace;
          state.compactSessionUid = state.sessionUid || initialPayload.recentSessions?.[0]?.session_uid || '';
          render();
        } else {
          await loadOverview(false);
        }
        if (state.view === 'chronicle') await loadChronicle(false);
        else if (state.view === 'search' && state.searchQuery) await runSearch();
        else if (state.view === 'media') await loadMedia();
      },
      setContext({ sessionUid, projectKey, hostSource } = {}) {
        if (hostSource) state.hostSource = hostSource;
        if (sessionUid !== undefined) state.sessionUid = String(sessionUid || '');
        if (projectKey !== undefined) state.projectKey = String(projectKey || '');
        void loadOverview(true).then(() => { if (state.view === 'chronicle') void loadChronicle(true); });
      },
    };

    render();
    return controller;
  }

  globalScope.mountCrossmemUnifiedUi = mountCrossmemUnifiedUi;
})(typeof window !== 'undefined' ? window : globalThis);
