// Shared native controls. Hosts supply anchors and measurements, never HTML.
window.crossmemDesktop = (() => {
  'use strict';
  const barCss = `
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
    .cm-chr.cm-permission { color: #93c5fd; border-color: rgba(96,165,250,.55); white-space: nowrap; font-size: 11px; }
    :host([data-theme="light"]) .cm-chr.cm-permission { color: #1d4ed8; }
    .cm-chr.cm-permission .cm-dossier .cm-nib { stroke: currentColor; }
    .cm-chr.cm-setup-needed { color: var(--cm-amber, #fbbf24); border-color: rgba(251,191,36,.48); white-space: nowrap; font-size: 11px; }
    :host([data-theme="light"]) .cm-chr.cm-setup-needed { color: #b45309; border-color: rgba(180,83,9,.45); }
    .cm-chr.cm-setup-needed .cm-dossier .cm-nib { stroke: currentColor; }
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
    .cm-bm[aria-pressed="true"] { background: var(--cm-pill-hover); }
    .cm-bm.has-items svg { stroke: var(--cm-bm-gold,#facc15); fill: var(--cm-bm-gold,#facc15); }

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
    .cm-ctx-panes { display: none; gap: 2px; }
    .cm-ctx-panes[data-cm-pane] { display: inline-flex; }
    .cm-ctx-panes::before, .cm-ctx-panes::after {
      content: ""; height: 10px; width: 5px; box-sizing: border-box;
      border-radius: 1.5px; border: 1px solid currentColor; opacity: .5;
    }
    .cm-ctx-panes[data-cm-pane="main"]::before { opacity: 1; background: var(--cm-emerald); border-color: var(--cm-emerald); }
    .cm-ctx-panes[data-cm-pane="side"]::after { opacity: 1; background: #a78bfa; border-color: #a78bfa; }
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
    .cm-ctx.is-compacted {
      border-color: var(--cm-emerald-bd);
      background: color-mix(in srgb, var(--cm-emerald) 14%, var(--cm-ctx-bg));
      color: var(--cm-emerald);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--cm-emerald) 24%, transparent);
    }
    .cm-ctx-saved {
      display: inline-flex; align-items: center;
      padding: 1px 5px; border-radius: 9999px;
      background: color-mix(in srgb, var(--cm-emerald) 20%, transparent);
      color: var(--cm-emerald);
      font-size: 10px; font-weight: 700; line-height: 1.2;
      letter-spacing: -0.01em; white-space: nowrap;
    }
    .cm-ctx.is-analyzing { animation: none; box-shadow: 0 0 0 1.5px rgba(251,191,36,.72); }
    .cm-ctx.is-analyzing::before { content: ""; width: 9px; height: 9px; border-radius: 50%;
      border: 1.5px solid var(--cm-amber); border-right-color: transparent; }
    @media (prefers-reduced-motion: no-preference) {
      .cm-ctx.is-analyzing::before { animation: cm-compact-spin .9s linear infinite; }
      @keyframes cm-compact-spin { to { transform: rotate(360deg); } }
    }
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
    .cm-info:is(.has-update,.has-error)::after { content: ""; position: absolute; top: 0; right: 0;
      width: 6px; height: 6px; border-radius: 50%; background: var(--cm-amber, #fac649); }
    .cm-info.has-error::after { background: var(--cm-danger); }
    .cm-info[aria-pressed="true"] {
      background: var(--cm-emerald-bg); border-color: var(--cm-emerald-bd); color: var(--cm-emerald);
    }

    [data-cm-btn] .cm-count {font-size:11px; font-weight:700; line-height:1}
    .cm-ctx {font-size:11px; font-weight:600; line-height:1}
    .cm-ctx-panes[data-horizontal] { transform: rotate(90deg); }
    @media (prefers-reduced-motion: reduce) {
      [data-cm-btn], [data-cm-btn] * { animation:none !important; transition:none !important; }
    }`;
  const alertCss = `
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
    .cm-cst-thanks { font-size: 12px; font-weight: 600; color: var(--cm-emerald, #34d399); padding: 4px 2px; }
    .cm-ctx-alert-toast {
      position: fixed;
      box-sizing: border-box;
      overflow: auto;
      overscroll-behavior: contain;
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
    .cm-cst-btn.primary:disabled { opacity: .55; cursor: not-allowed; }
`;
  const quotaCss = `
    .cm-q-row {
      display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.14); background: rgba(255, 255, 255, 0.035);
    }
    .cm-q-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; }
    .cm-q-cap { display: flex; flex-direction: column; gap: 2px; width: 100%; }
    .cm-q-bar { width: 100%; height: 5px; border-radius: 999px; background: rgba(148,163,184,0.22); overflow: hidden; }
    .cm-q-fill { height: 100%; border-radius: 999px; background: #34d399; transition: width .25s ease; }
    .cm-q-fill.warn { background: #fbbf24; }
    .cm-q-fill.crit { background: #f87171; }
    .cm-q-time { width: 100%; height: 2px; border-radius: 999px; background: rgba(148,163,184,0.16); overflow: hidden; }
    .cm-q-time-fill { height: 100%; border-radius: 999px; background: #818cf8; transition: width .25s ease; }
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
    .cm-q-head {display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;letter-spacing:-.14px;}
    .cm-q-head-ico {display:inline-flex;align-items:center;justify-content:center;color:#34d399;flex:none;}
    .cm-q-head strong {flex:1}
    .cm-q-head button {display:grid;place-items:center;width:28px;height:28px;color:var(--cm-muted,#94a3b8);border:0;background:none;border-radius:8px;cursor:pointer;padding:0;font-size:15px;line-height:1;}
    .cm-q-head button:hover {background:rgba(148,163,184,.16);color:var(--cm-fg,#f1f5f9);}
    .cm-q-hint {font-size:11.5px;line-height:1.42;color:var(--cm-muted,#94a3b8);overflow-wrap:anywhere;}
    .cm-q-group {display:grid;gap:8px}
    .cm-q-group[data-active] {border-inline-start:2px solid #34d399;padding-inline-start:10px;}
    .cm-q-group b {font-size:12.5px;font-weight:600;}
    .cm-subpop.cm-q-panel {
      box-sizing:border-box; gap:0; padding:0; overscroll-behavior:contain;
      font-variant-numeric:tabular-nums; --cm-q-border:rgba(148,163,184,.2);
    }
    .cm-q-panel .cm-q-head {
      flex-wrap:wrap; gap:6px; padding:10px 12px 10px 15px;
      border-bottom:1px solid var(--cm-q-border);
    }
    .cm-q-panel .cm-q-head strong {flex:none; font-size:14px; font-weight:600; line-height:1.4; overflow-wrap:anywhere}
    .cm-q-panel .cm-sp-badge {
      font-size:11px; font-weight:500; color:inherit; background:rgba(148,163,184,.12);
      border:0; padding:3px 8px; overflow-wrap:anywhere; max-width:100%;
    }
    .cm-q-panel .cm-q-head button {
      display:grid; place-items:center; color:var(--cm-muted,#a1a1aa); padding:0;
      width:28px; height:28px; font-size:17px; line-height:1; border-radius:7px;
    }
    .cm-q-panel .cm-q-head button:first-of-type {margin-inline-start:auto}
    .cm-q-panel .cm-q-head button:focus-visible {outline:2px solid currentColor}
    .cm-q-panel .cm-q-group {gap:0; min-width:0}
    .cm-q-panel .cm-q-row {
      padding:14px 16px; gap:9px; background:none; border:0; border-radius:0; min-width:0;
    }
    .cm-q-panel .cm-q-row + .cm-q-row {border-top:1px solid var(--cm-q-border)}
    .cm-q-panel .cm-q-top,.cm-q-panel .cm-q-line {
      display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:3px 10px;
    }
    .cm-q-panel .cm-q-top {font-size:13px; font-weight:600}
    .cm-q-panel .cm-q-left {font-size:13px; font-weight:600}
    .cm-q-panel .cm-q-hint {font-size:12px; line-height:1.4}
    .cm-q-panel .cm-q-cap {gap:8px}
    .cm-q-panel .cm-q-bar {height:6px}
    .cm-q-panel .cm-q-time {height:3px}
    .cm-q-panel .cm-q-reset {display:inline-flex; align-items:center; gap:5px; color:inherit}
    .cm-q-panel .cm-q-reset::before {content:""; width:6px; height:6px; border-radius:50%; background:#818cf8}
    .cm-q-panel > .cm-q-hint {padding:0 16px 12px}
    .cm-q-actions {display:flex;align-items:center;gap:8px;padding-top:4px;flex-wrap:wrap;}
    .cm-q-panel > .cm-q-actions {padding:0 16px 14px}
    .cm-q-disable {
      display:inline-flex;align-items:center;justify-content:center;gap:6px;
      padding:5px 10px;border-radius:7px;font-size:11.5px;font-weight:500;cursor:pointer;
      color:var(--cm-fg,#f1f5f9);background:var(--cm-pill-bg,rgba(148,163,184,.14));
      border:1px solid var(--cm-pill-bd,rgba(148,163,184,.28));transition:background .15s ease;
    }
    .cm-q-disable:hover {background:var(--cm-pill-hover,rgba(148,163,184,.24));}
    .cm-q-disable:focus-visible {outline:2px solid currentColor;outline-offset:1px;}
    .agy-model-quota-wrap.is-blocked .cm-cq-pct {color:var(--cm-amber,#fbbf24);font-weight:700;}
    :host([data-theme="light"]) .cm-q-panel {--cm-muted:#526071;}
`;
  const agyCss = `
    #antigravity-topbar-controls,.agy-model-quota-wrap,#agy-quota-popover {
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
      --cm-info-fg:#cbd5e1;
    }
    #antigravity-topbar-controls [data-cm-btn] {box-sizing:border-box; font-family:inherit;}
    #antigravity-topbar-controls [data-cm-btn]:not(.visible):not(.cm-info){display:none}
    #agy-ctx-alert-toast:not(.visible){display:none} #agy-ctx-alert-toast.visible{display:flex}
    #agy-quota-popover.open {display:flex; flex-direction:column; gap:9px;}
    #agy-ctx-alert-toast {box-sizing:border-box}
  ` + barCss + quotaCss + alertCss;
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
    } else if (kind === 'gauge') {
      svg.setAttribute('width', '15');
      svg.setAttribute('height', '15');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M12 14l3.5-3.5');
      const p2 = document.createElementNS(ns, 'path');
      p2.setAttribute('d', 'M20.3 18A9 9 0 1 0 3.7 18');
      svg.append(p1, p2);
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


  function part(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function createButtons(agy = false) {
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
    btnCtx.setAttribute('data-cm-btn', 'context');
    const ctxPanes = document.createElement('span');
    ctxPanes.className = 'cm-ctx-panes';
    ctxPanes.setAttribute('aria-hidden', 'true');
    const ctxTrack = document.createElement('span');
    ctxTrack.className = 'cm-ctx-track';
    const ctxFill = document.createElement('span');
    ctxFill.className = 'cm-ctx-fill';
    ctxFill.style.width = '6%';
    ctxTrack.appendChild(ctxFill);
    const ctxPctEl = document.createElement('span');
    ctxPctEl.setAttribute('data-cm-ctx-pct', '1');
    ctxPctEl.textContent = '0%';
    const ctxSavedEl = document.createElement('span');
    ctxSavedEl.className = 'cm-ctx-saved';
    ctxSavedEl.setAttribute('data-cm-ctx-saved', '1');
    ctxSavedEl.style.display = 'none';
    btnCtx.append(ctxPanes, ctxTrack, ctxPctEl, ctxSavedEl);

    const btnInfo = document.createElement('button');
    btnInfo.type = 'button';
    btnInfo.className = 'cm-info';
    btnInfo.setAttribute('data-cm-btn', 'settings');
    btnInfo.append(createSvg('sliders'));
    chrCountEl.className = bmCountEl.className = 'cm-count';
    const controls = [btnSearch, btnChr, btnBm, btnCtx, btnInfo];
    if (agy) {
      const native = [
        ['agy-search-topbar-btn', 'agy-bm-topbar-btn visible agy-search-topbar-btn'],
        ['agy-chronicle-topbar-btn', 'agy-bm-topbar-btn agy-chr-topbar-btn'],
        ['agy-bm-topbar-btn','agy-bm-topbar-btn'],
        ['agy-ctx-mini-bar','agy-ctx-mini-bar'],
        ['antigravity-version-btn','version-status-btn state-ok'],
      ];
      controls.forEach((el,i) => { el.id = native[i][0]; el.className += ' ' + native[i][1]; });
      chrCountEl.id = 'agy-chronicle-topbar-count';
      chrCountEl.classList.add('agy-bm-topbar-count');
      bmCountEl.classList.add('agy-bm-topbar-count');
      chrCountEl.style.display = 'none';
      chrBusySpin.id = 'agy-chronicle-busy-spin';
      chrBusySpin.classList.add('agy-chr-busy-spin');
      ctxPanes.id = 'agy-ctx-split-glyph';
      ctxTrack.classList.add('agy-ctx-mini-track');
      ctxFill.classList.add('agy-ctx-mini-fill');
      ctxPctEl.className = 'agy-ctx-mini-pct';
      const dot = part('span','agy-info-dot');
      dot.id = 'version-btn-dot';
      dot.setAttribute('aria-hidden','true');
      btnInfo.append(dot);
    }
    return { controls, btnSearch, btnChr, btnCtx, btnBm, btnInfo, bmCountEl, chrCountEl, ctxPanes };
  }

  function paintMemory(button, {count, mode, busy, hookTs = 0, setupNeeded = false, setupLabel = ''}) {
    button.classList.remove('is-loading', 'cm-permission', 'cm-setup-needed');
    button.classList.toggle('mode-rec', mode === 'mode-rec');
    button.classList.toggle('mode-pause', mode === 'mode-pause' && !setupNeeded);
    button.classList.toggle('rec-sync', Boolean(busy));
    const badge = button.querySelector('.cm-count');
    const value = Math.max(0, Number(count || 0));
    const showSetup = Boolean(setupNeeded && value === 0 && !busy && setupLabel);
    button.classList.toggle('cm-setup-needed', showSetup);
    const text = showSetup ? String(setupLabel) : (value > 99 ? '99+' : String(value));
    if (badge.textContent !== text) badge.textContent = text;
    badge.style.display = (value > 0 || showSetup) ? '' : 'none';
    const previous = Number(button.dataset.lastHook || 0);
    if (hookTs > previous) {
      button.dataset.lastHook = String(hookTs);
      if (!mode && (previous || Date.now() - hookTs < 25000)) {
        button.classList.remove('rec-pulse');
        void button.offsetWidth;
        button.classList.add('rec-pulse');
      }
    }
  }

  function paintBookmarks(button, count, label, expanded) {
    button.classList.remove('is-loading');
    button.classList.toggle('has-items', count > 0);
    button.title = count ? label + ' (' + count + ')' : label;
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-expanded', String(expanded));
    const badge = button.querySelector('.cm-count');
    const text = count > 0 ? String(count) : '';
    if (badge.textContent !== text) badge.textContent = text;
    badge.style.display = count ? 'inline' : 'none';
  }

  function paintPane(glyph, split, side, horizontal = false) {
    if (split) glyph.dataset.cmPane = side ? 'side' : 'main';
    else delete glyph.dataset.cmPane;
    glyph.toggleAttribute('data-horizontal', horizontal);
  }

  const fmtTok = (n) => {
    const v = Number(n || 0);
    if (v >= 100000) return `${Math.round(v / 1000)}k`;
    if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return String(Math.round(v));
  };

  const meterHistory = new WeakMap();
  const COMPACT_FLASH_MS = 10_000;

  function detectCompactionDrop(prev, next) {
    if (!prev || !next) return null;
    const prevKey = String(prev.sessionKey || '').trim();
    const nextKey = String(next.sessionKey || '').trim();
    if (!prevKey || prevKey !== nextKey) return null;
    if (prev.loading || next.loading || prev.unavailable || next.unavailable) return null;
    const prevTok = Number(prev.tokensUsed || 0);
    const nextTok = Number(next.tokensUsed || 0);
    const hasToks = prevTok > 0 && nextTok >= 0;
    const savedTokens = hasToks ? Math.max(0, prevTok - nextTok) : 0;
    if (prev.limitUnknown || next.limitUnknown || prev.estimated || next.estimated) {
      // Even without a host context ceiling, a verified >=25% and >=10k token drop is a real factual reduction.
      if (!hasToks || savedTokens < 10_000 || (savedTokens / prevTok) < 0.25) return null;
      return { fromPct: null, toPct: null, savedTokens };
    }
    const dropPct = Number(prev.percent || 0) - Number(next.percent || 0);
    if (dropPct < 15) return null;
    if (hasToks ? savedTokens < 10_000 : dropPct < 25) return null;
    return { fromPct: Math.round(prev.percent), toPct: Math.round(next.percent), savedTokens };
  }

  function paintMeter(button, { percent, threshold, loading, unavailable, analyzing, estimated, limitUnknown, title, sessionKey = '', tokensUsed = 0 }) {
    const unknownLim = Boolean(limitUnknown);
    const pct = unknownLim ? 0 : Math.max(0, Math.min(100, Number(percent) || 0));
    const limit = Math.max(1, Math.min(100, Number(threshold) || 80));
    const noAlarm = Boolean(unavailable || loading || estimated || unknownLim);
    const danger = !noAlarm && pct >= limit;
    const warning = !noAlarm && !danger && pct >= Math.max(40, limit - 15);
    const key = String(sessionKey || '').trim();
    const used = Math.max(0, Number(tokensUsed || 0));
    const now = Date.now();
    let rec = meterHistory.get(button);
    if (!rec) {
      rec = { last: null, flash: null, timer: null };
      meterHistory.set(button, rec);
    }
    if (key && rec.flash && rec.flash.sessionKey && rec.flash.sessionKey !== key) {
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      rec.flash = null;
    }
    if (rec.flash && !loading && !unavailable && !unknownLim && (pct >= limit || (rec.flash.fromPct !== null && pct >= rec.flash.fromPct - 5))) {
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      rec.flash = null;
    }
    const curSample = { sessionKey: key, percent: pct, tokensUsed: used, loading: !!loading, unavailable: !!unavailable, estimated: !!estimated, limitUnknown: unknownLim };
    const drop = detectCompactionDrop(rec.last, curSample);
    if (drop) {
      if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
      rec.flash = { ...drop, sessionKey: key, until: now + COMPACT_FLASH_MS };
      rec.timer = setTimeout(() => {
        rec.flash = null;
        rec.timer = null;
        button.classList.remove('is-compacted');
        const chip = button.querySelector('[data-cm-ctx-saved]');
        if (chip) { chip.textContent = ''; chip.style.display = 'none'; }
      }, COMPACT_FLASH_MS);
    }
    if (key && !loading && !unavailable) {
      rec.last = curSample;
    }
    const activeFlash = rec.flash && rec.flash.until > now && !loading && !unavailable ? rec.flash : null;
    if (!activeFlash && rec.flash) {
      rec.flash = null;
    }
    button.classList.toggle('is-loading', !!loading);
    button.classList.toggle('lvl-warn', warning && !activeFlash);
    button.classList.toggle('lvl-crit', danger && !activeFlash);
    button.classList.toggle('is-compacted', Boolean(activeFlash));
    button.classList.toggle('is-analyzing', analyzing ?? (button.getAttribute('aria-busy') === 'true'));
    const flashSuffix = activeFlash
      ? (activeFlash.fromPct !== null && activeFlash.toPct !== null
        ? ` · ${activeFlash.fromPct}% → ${activeFlash.toPct}%${activeFlash.savedTokens > 0 ? ` (−${fmtTok(activeFlash.savedTokens)})` : ''}`
        : (activeFlash.savedTokens > 0 ? ` · −${fmtTok(activeFlash.savedTokens)}` : ''))
      : '';
    button.title = String(title || '') + flashSuffix;
    button.setAttribute('aria-label', button.title);
    const fill = button.querySelector('.cm-ctx-fill');
    const text = loading ? '…'
      : unavailable ? '—'
      : unknownLim ? (used > 0 ? fmtTok(used) : '0%')
      : (estimated ? '~' : '') + pct + '%';
    fill.style.width = (loading ? 42 : (unavailable || unknownLim) ? 0 : pct) + '%';
    const pctEl = button.querySelector('[data-cm-ctx-pct]') || button.querySelector('.agy-ctx-mini-pct') || button.lastChild;
    if (pctEl && pctEl.textContent !== text) pctEl.textContent = text;
    const savedEl = button.querySelector('[data-cm-ctx-saved]');
    if (savedEl) {
      if (activeFlash) {
        const chipText = activeFlash.savedTokens > 0 ? `−${fmtTok(activeFlash.savedTokens)}` : `−${activeFlash.fromPct - activeFlash.toPct}%`;
        if (savedEl.textContent !== chipText) savedEl.textContent = chipText;
        savedEl.style.display = '';
      } else {
        if (savedEl.textContent) savedEl.textContent = '';
        savedEl.style.display = 'none';
      }
    }
  }

  // Remember each presented warning across toolbar remounts in this window.
  // Only a real measurement below the threshold starts another cycle.
  const alertsKey = Symbol.for('crossmem.contextAlerts');
  const presented = window[alertsKey] ||= new Set();
  function contextAlert(container, onCompact, agy = false, canOffer = null, anchor = null) {
    const ctxAlertEl = container || part('div');
    ctxAlertEl.classList.add('cm-ctx-alert-toast');
    ctxAlertEl.setAttribute('role', 'region');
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
    let current = '';
    const visibleClass = agy ? 'visible' : 'open';
    if (agy) {
      caDismissBtn.id = 'agy-toast-dismiss';
      caX.id = 'agy-toast-x';
      caCompactBtn.id = 'agy-toast-copy';
    }
    function hide() {
      current = '';
      ctxAlertEl.classList.remove(visibleClass);
      return false;
    }
    function dismiss(e) {
      e?.stopPropagation();
      hide();
    }
    caX.onclick = caDismissBtn.onclick = dismiss;
    caCompactBtn.onclick = e => {
      e.stopPropagation();
      // Recheck synchronously. The host can start responding before its observer runs.
      if (!current || !ctxAlertEl.classList.contains(visibleClass) || (canOffer && !canOffer(current))) {
        hide();
        return;
      }
      dismiss();
      onCompact();
    };
    function position() {
      if (!anchor) return true;
      const r = anchor.getBoundingClientRect();
      if (!anchor.isConnected || !r.width || !r.height || r.bottom < 0 || r.bottom + 8 >= innerHeight) return false;
      const right = Math.max(0, innerWidth - r.right);
      // Preserve the right edge by shrinking first, then clamp on tiny windows.
      const width = Math.min(334, innerWidth - 24, Math.max(260, innerWidth - right - 12));
      const top = r.bottom + 8;
      const style = ctxAlertEl.style;
      style.width = width + 'px';
      style.right = Math.min(right, innerWidth - width - 12) + 'px';
      style.top = top + 'px';
      style.maxHeight = Math.max(0, innerHeight - top - 8) + 'px';
      return true;
    }
    function update({uid, threshold, pct, available, enabled, used, limit, labels = {}}) {
      if (!uid || !available || !Number.isFinite(pct) || !(used > 0) || !(limit > 0)) return hide();
      if (pct < threshold) {
        presented.delete(uid);
        return hide();
      }
      const alreadyOpen = uid === current && ctxAlertEl.classList.contains(visibleClass);
      if (!enabled || (!alreadyOpen && presented.has(uid)) || (canOffer && !canOffer(uid)) || !position()) return hide();
      if (!alreadyOpen) {
        current = uid;
        presented.add(uid);
        if (presented.size > 128) presented.delete(presented.values().next().value);
      }
      caDot.style.background = caFill.style.background = pct >= Math.min(95, threshold + 8) ? '#f87171' : '#fbbf24';
      caFill.style.width = Math.min(100, pct) + '%';
      const title = (labels.ctxAlertTitle || 'Chat context at {pct}%').replace('{pct}', pct);
      const body = (labels.ctxAlertBody || '{used} / {limit}').replace('{used}', fmtTok(used)).replace('{limit}', fmtTok(limit));
      if (caTitleTxt.textContent !== title) {
        caTitleTxt.textContent = title;
        ctxAlertEl.setAttribute('aria-label', title);
      }
      if (caBody.textContent !== body) caBody.textContent = body;
      const compact = '✂ ' + (labels.ctxAlertCompact || 'Smart /compact');
      const later = labels.ctxAlertDismiss || 'Later';
      if (caCompactBtn.textContent !== compact) caCompactBtn.textContent = compact;
      if (caDismissBtn.textContent !== later) caDismissBtn.textContent = later;
      caX.setAttribute('aria-label', labels.close || 'Close');
      ctxAlertEl.classList.add(visibleClass);
      return true;
    }
    return { el: ctxAlertEl, update };
  }

  function resolveQuotaLang(langOrLegacy) {
    if (typeof langOrLegacy === 'boolean') return langOrLegacy ? 'ru' : 'en';
    const raw = String(langOrLegacy || '').trim();
    if (!raw) return 'en';
    if (typeof window !== 'undefined' && typeof window.resolveCrossmemLang === 'function') {
      return window.resolveCrossmemLang(raw, '');
    }
    return raw;
  }

  function quotaDict(lang, labels) {
    const strings = typeof window !== 'undefined' ? window.CROSSMEM_I18N?.strings : null;
    const en = strings?.en || {};
    const cur = strings?.[lang] || {};
    return { ...en, ...cur, ...(labels && typeof labels === 'object' ? labels : {}) };
  }

  function quotaFmt(dict, key, fallback, vars) {
    let text = dict[key] || fallback;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v ?? ''));
    }
    return text;
  }

  // Prefer the timestamp to an old countdown string from a cached snapshot.
  // Compute on open/refresh only. The local quota reader remains language-neutral.
  function quotaCountdown(w, langOrLegacy, labels) {
    const lang = resolveQuotaLang(langOrLegacy);
    const d = quotaDict(lang, labels);
    if (Number.isFinite(w.resetsAtMs) && w.resetsAtMs > 0) {
      const left = w.resetsAtMs - Date.now();
      if (left <= 0) return '';
      const mins = Math.ceil(left / 60000);
      const days = Math.floor(mins / 1440);
      const hours = Math.floor(mins / 60) % 24;
      return [
        days && quotaFmt(d, 'quotaUnitD', '{n}d', { n: days }),
        hours && quotaFmt(d, 'quotaUnitH', '{n}h', { n: hours }),
        !days && mins % 60 && quotaFmt(d, 'quotaUnitM', '{n}m', { n: mins % 60 }),
      ].filter(Boolean).join(' ');
    }
    const raw = String(w.resetsIn || '').trim();
    const unitKey = { d: 'quotaUnitD', h: 'quotaUnitH', m: 'quotaUnitM' };
    return raw.replace(/(\d+)([dhm])\b/g, (_, n, unit) => quotaFmt(d, unitKey[unit], '{n}' + unit, { n }));
  }

  function quotaLabels(w, langOrLegacy, labels) {
    const lang = resolveQuotaLang(langOrLegacy);
    const d = quotaDict(lang, labels);
    const period = w.kind || w.shortLabel;
    const periodMap = {
      '5h': ['quotaWin5h', '5-hour limit'],
      '1w': ['quotaWin1w', 'Weekly limit'],
      '24h': ['quotaWin24h', 'Daily limit'],
      '30d': ['quotaWin30d', '30-day limit'],
      budget: ['quotaWinBudget', 'Provider budget'],
      ctx: ['quotaWinCtx', 'Context window'],
    };
    const mapped = periodMap[period];
    const shortMatch = String(w.shortLabel || '').match(/^(\d+)m$/);
    const name = w.name
      || (mapped ? quotaFmt(d, mapped[0], mapped[1]) : '')
      || (shortMatch ? quotaFmt(d, 'quotaUnitM', '{n}m', { n: shortMatch[1] }) : w.shortLabel);
    const pct = w.remainingPercent;
    const left = !Number.isFinite(pct) ? '—' : quotaFmt(d, 'quotaLeftPct', '{pct}% left', { pct });
    const countdown = quotaCountdown(w, lang, d);
    const reset = countdown ? quotaFmt(d, 'quotaResetsIn', 'Resets in {t}', { t: countdown }) : '';
    return { name, left, reset };
  }

  // The same two scales (remaining allowance and remaining time) are used
  // in the composer and in the expanded quota panel.
  function quotaBars(w, expanded, details) {
    const pct = Number.isFinite(w.remainingPercent) ? Math.max(0, Math.min(100,w.remainingPercent)) : null;
    const cap = part('div',expanded ? 'cm-q-cap' : 'cm-cq-cap');
    const rem = part('div',expanded ? 'cm-q-bar' : 'cm-cq-rem');
    const fill = part('div',expanded ? 'cm-q-fill' : 'cm-cq-rem-fill');
    fill.style.width = (pct > 0 ? Math.max(3,pct) : 0) + '%';
    fill.style.background = quotaRemainColor(pct);
    rem.append(fill);
    const time = part('div',expanded ? 'cm-q-time' : 'cm-cq-time');
    const timeFill = part('div',expanded ? 'cm-q-time-fill' : 'cm-cq-time-fill');
    timeFill.style.width = computeWindowTimePct(w) + '%';
    timeFill.style.opacity = (w.resetsAtMs || w.started) ? '0.92' : '0.32';
    time.append(timeFill);
    cap.append(rem);
    if (details?.line) cap.append(details.line);
    if (!details || details.time) {
      if (details?.time) time.title = details.time;
      cap.append(time);
    }
    return cap;
  }

  function quotaPill(root, windows) {
    const signature = JSON.stringify(windows.map(w => [w.shortLabel, w.remainingPercent, w.statusText || '', computeWindowTimePct(w), !!(w.started || w.resetsAtMs)]));
    if (root.dataset.cmQuota === signature) return;
    root.dataset.cmQuota = signature;
    const dual = part('div','cm-cq-dual');
    for (const w of windows) {
      const line = part('div','cm-cq-line');
      line.dataset.quotaWin = w.shortLabel;
      const pctTxt = w.statusText || (Number.isFinite(w.remainingPercent) ? w.remainingPercent + '%' : '…');
      line.append(part('span','cm-cq-tag',w.shortLabel),quotaBars(w,false),
        part('span','cm-cq-pct',pctTxt));
      dual.append(line);
    }
    root.replaceChildren(dual);
  }

  function quotaPanel(root,{ title, badge, groups, hint, refresh, close, disable, lang, labels, agy, loading }) {
    const locale = resolveQuotaLang(lang);
    const d = quotaDict(locale, labels);
    root.setAttribute('aria-label', title);
    if (!agy) root.classList.add('cm-q-panel');
    const head = part('div','cm-q-head');
    const icoWrap = part('span','cm-q-head-ico');
    icoWrap.append(createSvg('gauge'));
    head.append(icoWrap, part('strong','',title));
    if (badge) head.append(part('span','cm-sp-badge',badge));
    const action = (id, glyph, opts) => {
      if (!opts) return;
      const button = part('button','',glyph);
      button.type = 'button';
      button.dataset.action = id;
      button.setAttribute('aria-label',button.title = opts.label);
      if (agy) button.id = id === 'quota-refresh' ? 'agy-quota-refresh-btn' : 'agy-quota-pop-close';
      if (opts.run) button.onclick = event => { event.stopPropagation(); opts.run(); };
      if (id === 'quota-refresh') button.disabled = !!loading;
      head.append(button);
    };
    action('quota-refresh','↻',refresh);
    action('quota-close','✕',close);
    const content = [head];
    for (const group of groups) {
      const block = part('section','cm-q-group');
      if (group.active) block.dataset.active = '';
      if (group.name) block.append(part('b','',group.name));
      if (group.description) block.append(part('span','cm-q-hint',group.description));
      for (const w of group.windows) {
        const card = part('div','cm-q-row');
        const top = part('div','cm-q-top');
        const { name, left, reset } = quotaLabels(w, locale, d);
        const amount = agy && Number.isFinite(w.remainingPercent) ? w.remainingPercent + '%' : left;
        top.append(part('span','',name),part('span','cm-q-left',amount));
        card.append(top);
        if (w.meta != null || agy) {
          card.append(quotaBars(w,true), part('div','cm-q-hint',w.meta || ''));
        } else if (w.kind === 'ctx') {
          const remStr = fmtTok(w.remainingTokens ?? Math.max(0, (w.contextWindow || 0) - (w.usedTokens || 0)));
          const limStr = fmtTok(w.contextWindow || 0);
          const trigStr = w.compactionTrigger ? ` · ${quotaFmt(d, 'quotaAutoCompactAt', 'auto-compact at {t}', { t: fmtTok(w.compactionTrigger) })}` : '';
          const line = part('div','cm-q-hint', `${quotaFmt(d, 'quotaTokensFree', '{rem} of {lim} tokens free', { rem: remStr, lim: limStr })}${trigStr}`);
          const time = w.compactionTrigger && quotaFmt(d, 'quotaAutoCompactHeadroom', 'Headroom before auto-compact');
          card.append(quotaBars(w,true,{ line, time }));
        } else {
          const line = part('div','cm-q-hint cm-q-line');
          if (Number.isFinite(w.usedPercent)) line.append(part('span','', quotaFmt(d, 'quotaUsedPct', 'Used {pct}%', { pct: w.usedPercent })));
          const time = reset && w.windowMinutes > 0 && w.resetsAtMs > 0
            ? quotaFmt(d, 'quotaTimeRemainPct', 'Time remaining {pct}%', { pct: computeWindowTimePct(w) }) : '';
          if (reset) {
            const countdown = part('span',time ? 'cm-q-reset' : '',reset);
            if (w.resetsAtMs > 0) countdown.title = new Date(w.resetsAtMs).toLocaleString(locale, {
              weekday:'short', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit',
            });
            line.append(countdown);
          }
          card.append(quotaBars(w,true,{ line:line.childElementCount ? line : null, time }));
        }
        block.append(card);
      }
      content.push(block);
    }
    if (hint) content.push(part('div','cm-q-hint',hint));
    if (disable && disable.label && typeof disable.run === 'function') {
      const actionsWrap = part('div','cm-q-actions');
      const disBtn = part('button','cm-q-disable',disable.label);
      disBtn.type = 'button';
      disBtn.dataset.action = 'quota-disable';
      disBtn.onclick = event => { event.stopPropagation(); disable.run(); };
      actionsWrap.append(disBtn);
      content.push(actionsWrap);
    }
    const active = root.getRootNode().activeElement;
    const focused = root.contains(active) ? active?.dataset?.action : '';
    root.replaceChildren(...content);
    if (focused) head.querySelector('[data-action="' + focused + '"]')?.focus({ preventScroll:true });
  }

  // Coalesce native DOM changes into one pass per frame. Ignore our own
  // rendering to avoid feedback loops. A hidden window catches up on return.
  function observeSurface({ update, ignore, attributes, onMutations }) {
    let frame = 0;
    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(() => { frame = 0; update(); });
    };
    const observer = new MutationObserver(records => {
      onMutations?.(records);
      if (records.some(r => !ignore?.(r))) schedule();
    });
    observer.observe(document.documentElement, { childList:true, subtree:true,
      attributes:true, attributeFilter:attributes });
    window.addEventListener('resize',schedule);
    window.addEventListener('focus',schedule);
    document.addEventListener('visibilitychange',schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize',schedule);
      window.removeEventListener('focus',schedule);
      document.removeEventListener('visibilitychange',schedule);
    };
  }

  // Single shared floating-panel lifecycle for all desktop hosts (AntiGravity, Codex, OpenCode).
  // Always mounts or switches to the target view synchronously BEFORE revealing the panel so
  // the previously opened screen never flashes while background data refreshes.
  function panelController({
    getView,
    getSubTab,
    beforeCheck,
    beforeOpen,
    ensureMounted,
    setView,
    show,
    hide,
    position,
    afterShow,
    onClose,
    canClose,
    isInsidePanel,
    isOwnedTrigger,
    onEscapeCheck,
    focusOnEscape,
    signal,
    toggleRequiresSameAnchor = true,
    listenOutside = true,
    listenEscape = true,
  } = {}) {
    let openState = false;
    let activeAnchor = null;
    let generation = 0;

    const isOpen = (view) => openState && (!view || getView?.() === view);

    function close() {
      if (!openState) return false;
      generation++;
      openState = false;
      hide?.(activeAnchor);
      onClose?.(activeAnchor);
      return true;
    }

    function restore(anchor) {
      if (openState) return false;
      if (anchor) activeAnchor = anchor;
      openState = true;
      show?.(getView?.(), activeAnchor, { restored: true });
      position?.(getView?.(), activeAnchor);
      return true;
    }

    async function open(view, trigger, options = {}) {
      const opts = options || {};
      beforeCheck?.(view, trigger, opts);
      const sameAnchor = !toggleRequiresSameAnchor || trigger === undefined || trigger === activeAnchor;
      const sameSubTab = !opts.settingsTab || !getSubTab || opts.settingsTab === getSubTab();
      if (!opts.forceOpen && isOpen(view) && sameAnchor && sameSubTab) {
        close();
        return { toggledOff: true };
      }

      beforeOpen?.(view, trigger, opts);
      const prevAnchor = activeAnchor;
      if (trigger) activeAnchor = trigger;
      const requestId = ++generation;
      const isFresh = () => generation === requestId && openState;

      const mountResult = ensureMounted ? ensureMounted(view, opts, activeAnchor) : { mountedNow: false };
      const mountedNow = Boolean(mountResult?.mountedNow);
      if (!mountedNow && setView?.(view, opts, activeAnchor) === false) {
        activeAnchor = prevAnchor;
        return { blocked: true };
      }

      openState = true;
      show?.(view, activeAnchor, { mountedNow, options: opts });
      position?.(view, activeAnchor);

      if (afterShow) {
        await afterShow(view, opts, {
          mountedNow,
          requestId,
          isFresh,
          reposition: () => { if (isFresh()) position?.(getView?.() || view, activeAnchor); },
        });
      }
      return { opened: true, mountedNow };
    }

    if (listenOutside && typeof document !== 'undefined') {
      document.addEventListener('pointerdown', (e) => {
        if (!openState) return;
        if (canClose && !canClose(e)) return;
        const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
        if (isInsidePanel?.(e.target, path)) return;
        if (activeAnchor?.contains?.(e.target)) return;
        if (isOwnedTrigger?.(e.target, path)) return;
        close();
      }, { capture: true, signal });
    }

    if (listenEscape && typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || !openState || e.key !== 'Escape') return;
        if (onEscapeCheck && !onEscapeCheck(e)) return;
        close();
        if (focusOnEscape) activeAnchor?.focus?.();
      }, { signal });
    }

    return {
      open,
      close,
      restore,
      isOpen,
      getAnchor: () => activeAnchor,
      setAnchor: (el) => { activeAnchor = el; },
      getGeneration: () => generation,
      bumpGeneration: () => ++generation,
    };
  }

  // Single shared /smartcompact slash-command menu & submission interceptor for all desktop hosts.
  function smartCompactSlash({
    mountTarget,
    ensureMounted,
    id = '',
    isActive = () => true,
    getLabels = () => ({}),
    getEditor,
    readText,
    clearEditor,
    getAnchorRect,
    isIgnoredPopup,
    isIgnoredTarget,
    isSendButton,
    onExecute,
  } = {}) {
    const SMART_COMPACT_CMD_RE = /^\/smart-?compact(?:\s+(auto|now|fast|авто))?\s*$/i;
    const NATIVE_SMART_COMPACT_OPT_RE = /^(?:smartcompact|mcp:crossmem:crossmem-compact|crossmem-compact|prompts:smartcompact)(?:\s|$)/i;
    const autoWords = ['auto', 'авто', 'now', 'fast'];

    function matchPrefix(rawText) {
      const s = String(rawText || '').replace(/\u200B/g, '').trim();
      if (!s.startsWith('/') || s.length < 3 || /\r|\n/.test(s)) return null;
      const parts = s.slice(1).split(/\s+/);
      if (parts.length > 2) return null;
      const cmd = parts[0].toLowerCase().replace(/-/g, '');
      if (!cmd.startsWith('sm') || !'smartcompact'.startsWith(cmd)) return null;
      if (parts.length === 1) return { exact: cmd === 'smartcompact', defaultIdx: 0 };
      const arg = parts[1].toLowerCase();
      if (!autoWords.some((w) => w.startsWith(arg))) return null;
      return { exact: cmd === 'smartcompact' && autoWords.includes(arg), defaultIdx: 1 };
    }

    function readExactCommand(ed) {
      const raw = ed ? readText?.(ed) : null;
      if (raw == null) return null;
      const m = String(raw).replace(/\u200B/g, '').trim().match(SMART_COMPACT_CMD_RE);
      return m ? { auto: Boolean(m[1]) } : null;
    }

    const menuEl = document.createElement('div');
    if (id) menuEl.id = id;
    menuEl.setAttribute('role', 'listbox');
    menuEl.setAttribute('data-cm-slash-menu', '1');
    menuEl.setAttribute('translate', 'no');
    menuEl.style.cssText = [
      'position:fixed', 'z-index:2147483647', 'display:none', 'flex-direction:column', 'gap:3px',
      'padding:6px', 'border-radius:12px', 'background:var(--cm-surface,#141822)', 'color:var(--cm-fg,#e6edf3)',
      'border:1px solid var(--cm-emerald-bd,rgba(52,211,153,0.42))', 'box-shadow:0 16px 40px rgba(0,0,0,0.55)',
      'font:12.5px/1.38 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
      'box-sizing:border-box', 'pointer-events:auto', 'user-select:none',
    ].join(';');
    const hostMount = mountTarget || (typeof document !== 'undefined' ? document.body : null);
    if (hostMount) hostMount.appendChild(menuEl);

    let visible = false;
    let menuIdx = 0;
    let dismissedRaw = '';
    let lastRaw = '';
    let targetEd = null;
    let lastNativeInterceptAt = 0;
    let lastNativeTarget = null;

    function hide() {
      if (!visible && menuEl.style.display === 'none') {
        targetEd = null;
        return;
      }
      visible = false;
      targetEd = null;
      menuEl.style.display = 'none';
    }

    function stopEvent(e) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
    }

    function execute(ed, autoMode) {
      hide();
      dismissedRaw = '';
      if (ed) clearEditor?.(ed);
      onExecute?.(ed, Boolean(autoMode));
    }

    function render(ed) {
      targetEd = ed;
      const lbl = getLabels?.() || {};
      const items = [
        {
          icon: '✂',
          cmd: '/smartcompact',
          desc: lbl.slashSmartCompactDesc || 'CrossMem Smart Compact (review theses & compact in 1 click)',
          auto: false,
        },
        {
          icon: '⚡',
          cmd: '/smartcompact auto',
          desc: lbl.slashSmartCompactAutoDesc || 'Analyze and automatically compact this chat immediately',
          auto: true,
        },
      ];
      menuEl.replaceChildren();
      items.forEach((it, idx) => {
        const active = idx === menuIdx;
        const row = document.createElement('button');
        row.type = 'button';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(active));
        row.setAttribute('data-cm-slash-opt', it.auto ? 'auto' : 'review');
        row.style.cssText = [
          'display:flex', 'align-items:center', 'justify-content:space-between', 'gap:10px',
          'width:100%', 'padding:7px 10px', 'border-radius:8px', 'border:none', 'cursor:pointer',
          'text-align:left', 'font:inherit', 'color:var(--cm-fg,#e6edf3)',
          active
            ? 'background:var(--cm-emerald-bg,rgba(16,185,129,0.18));outline:1px solid var(--cm-emerald-bd,rgba(52,211,153,0.42))'
            : 'background:transparent',
        ].join(';');
        const left = document.createElement('span');
        left.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;';
        const badge = document.createElement('span');
        badge.textContent = it.icon;
        badge.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:var(--cm-emerald-bg,rgba(16,185,129,0.16));color:var(--cm-emerald,#34d399);font-size:11.5px;flex-shrink:0;';
        const title = document.createElement('strong');
        title.textContent = it.cmd;
        title.style.cssText = 'color:var(--cm-fg,#ecfdf5);font-weight:600;white-space:nowrap;flex-shrink:0;';
        const desc = document.createElement('span');
        desc.textContent = it.desc;
        desc.style.cssText = 'color:var(--cm-muted,#94a3b8);font-size:11.8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        left.append(badge, title, desc);
        const kbd = document.createElement('span');
        kbd.textContent = active ? '↵' : '';
        kbd.style.cssText = 'color:var(--cm-emerald,#34d399);font-size:11.5px;font-weight:700;flex-shrink:0;';
        row.append(left, kbd);
        row.addEventListener('pointerenter', () => {
          if (menuIdx !== idx) { menuIdx = idx; render(ed); }
        });
        row.addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
        row.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          execute(ed, it.auto);
        });
        menuEl.appendChild(row);
      });

      const anchorRect = getAnchorRect ? getAnchorRect(ed) : ed.getBoundingClientRect();
      let topEdge = anchorRect.top;
      for (const pop of document.querySelectorAll('[role="listbox"], [role="menu"]')) {
        if (pop === menuEl || isIgnoredPopup?.(pop)) continue;
        const r = pop.getBoundingClientRect();
        if (r.width > 180 && r.height > 24 && r.bottom <= anchorRect.top + 18 && r.bottom >= anchorRect.top - 48) {
          topEdge = Math.min(topEdge, r.top);
        }
      }
      const width = Math.min(540, Math.max(300, Math.round(anchorRect.width)));
      const leftPx = Math.max(10, Math.min(Math.round(anchorRect.left), window.innerWidth - width - 10));
      const bottomPx = Math.max(12, Math.round(window.innerHeight - topEdge + 6));
      menuEl.style.width = `${width}px`;
      menuEl.style.left = `${leftPx}px`;
      menuEl.style.bottom = `${bottomPx}px`;
      menuEl.style.top = 'auto';
      menuEl.style.display = 'flex';
      visible = true;
    }

    function sync(targetEl = null) {
      if (!isActive()) { hide(); return; }
      const ed = getEditor?.(targetEl);
      const raw = ed ? readText?.(ed) : null;
      if (raw == null) { hide(); return; }
      const trimmed = String(raw).replace(/\u200B/g, '').trim();
      if (dismissedRaw && trimmed !== dismissedRaw) dismissedRaw = '';
      if (dismissedRaw && trimmed === dismissedRaw) { hide(); return; }
      const hit = matchPrefix(raw);
      if (!hit) { lastRaw = ''; hide(); return; }
      if (trimmed !== lastRaw) { lastRaw = trimmed; menuIdx = hit.defaultIdx; }
      ensureMounted?.(menuEl);
      if (hostMount && !menuEl.isConnected) hostMount.appendChild(menuEl);
      render(ed);
    }

    function findNativeOption(target, ed) {
      if (!target || typeof target.closest !== 'function' || !ed) return null;
      if (menuEl.contains(target) || ed.contains(target)) return null;
      if (isIgnoredTarget?.(target, [target])) return null;
      const directOpt = target.closest('[role="option"], [role="menuitem"], button, li');
      if (directOpt && !directOpt.contains(menuEl) && !directOpt.contains(ed)) {
        const txt = String(directOpt.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length <= 320 && NATIVE_SMART_COMPACT_OPT_RE.test(txt)) return directOpt;
      }
      let el = target.nodeType === 1 ? target : target.parentElement;
      for (let depth = 0; el && el !== document.body && depth < 6; depth++, el = el.parentElement) {
        if (el.contains(ed) || el.contains(menuEl)) break;
        const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!txt || txt.length > 320 || !NATIVE_SMART_COMPACT_OPT_RE.test(txt)) continue;
        const r = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (!r || (r.height > 14 && r.height < 96 && r.width > 80) || (r.width === 0 && r.height === 0)) return el;
      }
      return null;
    }

    const ac = new AbortController();
    const { signal } = ac;

    const onInput = (e) => sync(e?.target || null);
    const onKeyDown = (e) => {
      if (!isActive() || !e || e.isComposing || e.keyCode === 229) return;
      if (visible) {
        const ed = targetEd || getEditor?.(e.target);
        if (ed) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            stopEvent(e);
            menuIdx = menuIdx === 0 ? 1 : 0;
            render(ed);
            return;
          }
          if (e.key === 'Escape') {
            const raw = readText?.(ed);
            dismissedRaw = String(raw || '').replace(/\u200B/g, '').trim();
            hide();
            return;
          }
          if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
            if (!e.target || e.target === ed || ed.contains(e.target)) {
              const exact = readExactCommand(ed);
              stopEvent(e);
              execute(ed, exact ? exact.auto : menuIdx === 1);
              return;
            }
          }
        }
      }
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      const ed = getEditor?.(e.target);
      if (!ed || (e.target && e.target !== ed && !ed.contains(e.target))) return;
      const cmd = readExactCommand(ed);
      if (cmd) {
        stopEvent(e);
        execute(ed, cmd.auto);
      }
    };

    const onNativeOption = (e) => {
      if (!isActive() || !e || !e.target?.closest) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      if (path.includes(menuEl) || menuEl.contains(e.target) || isIgnoredTarget?.(e.target, path)) return;
      const now = Date.now();
      if (now - lastNativeInterceptAt < 450 && e.type !== 'pointerdown') {
        const sameTarget = lastNativeTarget && (e.target === lastNativeTarget || lastNativeTarget.contains?.(e.target));
        if (sameTarget) { stopEvent(e); return; }
      }
      const ed = targetEd || getEditor?.(null);
      if (!ed) return;
      const raw = String(readText?.(ed) || '').replace(/\u200B/g, '').trim();
      if (!raw.startsWith('/')) return;
      const nativeOpt = findNativeOption(e.target, ed);
      if (!nativeOpt) return;
      stopEvent(e);
      lastNativeTarget = nativeOpt;
      if (now - lastNativeInterceptAt >= 450) {
        lastNativeInterceptAt = now;
        execute(ed, false);
      }
    };

    const onSendClick = (e) => {
      if (!isActive() || !e || !e.target?.closest) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      if (path.includes(menuEl) || menuEl.contains(e.target) || isIgnoredTarget?.(e.target, path)) return;
      if (Date.now() - lastNativeInterceptAt < 450 && lastNativeTarget
        && (e.target === lastNativeTarget || lastNativeTarget.contains?.(e.target))) {
        stopEvent(e);
        return;
      }
      const clickedBtn = e.target.closest('button, [role="button"]');
      if (!clickedBtn || clickedBtn.disabled || clickedBtn.getAttribute('aria-disabled') === 'true') {
        if (visible) {
          const ed = targetEd || getEditor?.(null);
          if (!ed || (e.target !== ed && !ed.contains(e.target))) hide();
        }
        return;
      }
      const ed = getEditor?.(clickedBtn) || targetEd;
      if (!ed) return;
      if (!isSendButton?.(clickedBtn, ed)) {
        if (visible && !ed.contains(e.target)) hide();
        return;
      }
      const cmd = readExactCommand(ed) || (visible ? { auto: menuIdx === 1 } : null);
      if (cmd) {
        stopEvent(e);
        execute(ed, cmd.auto);
      }
    };

    window.addEventListener('input', onInput, { capture: true, signal });
    window.addEventListener('keyup', onInput, { capture: true, signal });
    window.addEventListener('keydown', onKeyDown, { capture: true, signal });
    window.addEventListener('pointerdown', onNativeOption, { capture: true, signal });
    window.addEventListener('mousedown', onNativeOption, { capture: true, signal });
    window.addEventListener('click', onNativeOption, { capture: true, signal });
    window.addEventListener('click', onSendClick, { capture: true, signal });

    return {
      el: menuEl,
      matchPrefix,
      sync,
      hide,
      isVisible: () => visible,
      dispose() {
        ac.abort();
        hide();
        try { menuEl.remove(); } catch {}
      },
    };
  }

  function formatStarReceipt(usageValue, labels = {}, { includeDualHint = false, fallbackBody = '' } = {}) {
    const rc = usageValue?.receipt;
    if (!rc || !labels.starReceiptIntro) return fallbackBody || labels.starToastBody || '';
    const fmt = (tpl, vars = {}) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
    const parts = [];
    if (rc.searchCount > 0 && labels.starReceiptSearches) parts.push(fmt(labels.starReceiptSearches, { n: rc.searchCount, ms: rc.avgSearchMs || 18 }));
    if (rc.agentMcpCalls > 0 && labels.starReceiptAgents) parts.push(fmt(labels.starReceiptAgents, { n: rc.agentMcpCalls }));
    if (rc.cardsCount > 0 && labels.starReceiptMemory) parts.push(fmt(labels.starReceiptMemory, { n: rc.cardsCount }));
    if (!parts.length) return fallbackBody || labels.starToastBody || '';
    const dual = includeDualHint && labels.starReceiptDualHint ? ` ${labels.starReceiptDualHint}` : '';
    return `${labels.starReceiptIntro} ${parts.join(', ')}.${dual}`;
  }

  // Single shared first-run Welcome toast for all desktop hosts.
  function welcomeToast({
    container = null,
    className = 'cm-codex-star-toast',
    agy = false,
    onStart,
    onDismiss,
  } = {}) {
    const visibleClass = agy ? 'visible' : 'open';
    const el = container || document.createElement('div');
    if (!container && className) el.className = className;
    el.setAttribute('role', 'dialog');
    el.setAttribute('data-cm-welcome-toast', '1');
    if (!agy) el.setAttribute('data-cm-codex-welcome-toast', '1');
    el.style.borderColor = 'var(--cm-emerald-bd, rgba(52, 211, 153, 0.38))';

    const head = part('div', 'cm-cst-head');
    const titleWrap = part('span', 'cm-cst-title');
    const glyph = part('span', null, '✦');
    glyph.style.cssText = 'color:var(--cm-emerald,#34d399);display:inline-flex;';
    const titleTxt = part('span');
    titleWrap.append(glyph, titleTxt);
    const closeBtn = part('button', 'cm-cst-x', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    head.append(titleWrap, closeBtn);

    const body = part('div', 'cm-cst-body');
    const actions = part('div', 'cm-cst-actions');
    const startBtn = part('button', 'cm-cst-btn primary');
    startBtn.type = 'button';
    const laterBtn = part('button', 'cm-cst-btn');
    laterBtn.type = 'button';
    if (agy) {
      closeBtn.id = 'agy-wlt-x';
      startBtn.id = 'agy-wlt-start';
      laterBtn.id = 'agy-wlt-later';
    }
    actions.append(startBtn, laterBtn);
    el.replaceChildren(head, body, actions);

    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); onDismiss?.(true); });
    laterBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); onDismiss?.(true); });
    startBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); onStart?.(); });

    function hide() {
      el.classList.remove(visibleClass);
    }

    function update({ show = false, labels = {}, position = null } = {}) {
      if (!show) { hide(); return false; }
      const title = labels.welcomeTitle || 'Welcome to CrossMem';
      const msg = labels.welcomeBody
        || 'Local EmbeddingGemma 2 semantic search is preparing in the background. Connect a free Gemini API key or IDE CLI for automatic Project Memory.';
      const start = labels.welcomeStartBtn || 'Set up (30s)';
      const later = labels.later || labels.prefLater || 'Later';
      if (titleTxt.textContent !== title) {
        titleTxt.textContent = title;
        el.setAttribute('aria-label', title);
      }
      if (body.textContent !== msg) body.textContent = msg;
      if (startBtn.textContent !== start) startBtn.textContent = start;
      if (laterBtn.textContent !== later) laterBtn.textContent = later;
      closeBtn.setAttribute('aria-label', labels.close || 'Close');
      position?.(el);
      el.classList.add(visibleClass);
      return true;
    }

    return {
      el,
      update,
      hide,
      isOpen: () => el.classList.contains(visibleClass),
    };
  }

  // Single shared GitHub Star prompt toast (single-repo & dual-repo) for all desktop hosts.
  function starToast({
    container = null,
    className = 'cm-codex-star-toast',
    agy = false,
    primaryRepoUrl = 'https://github.com/WiseYaroslav28/crossmem',
    secondaryRepoUrl = 'https://github.com/WiseYaroslav28/antigravity-features-v2',
    primaryRepoLabel = 'CrossMem',
    secondaryRepoLabel = 'AntiGravity Features',
    onDismiss,
  } = {}) {
    const visibleClass = agy ? 'visible' : 'open';
    const el = container || document.createElement('div');
    if (!container && className) el.className = className;
    el.setAttribute('role', 'dialog');
    el.setAttribute('data-cm-star-toast', '1');
    if (!agy) el.setAttribute('data-cm-codex-star-toast', '1');

    const head = part('div', 'cm-cst-head');
    const titleWrap = part('span', 'cm-cst-title');
    const starGlyph = part('span', null, '★');
    starGlyph.style.cssText = 'color:#fbbf24;display:inline-flex;';
    const titleTxt = part('span');
    titleWrap.append(starGlyph, titleTxt);
    const closeBtn = part('button', 'cm-cst-x', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    head.append(titleWrap, closeBtn);

    const bodyEl = part('div', 'cm-cst-body');
    const actions = part('div', 'cm-cst-actions');
    const bothBtn = part('button', 'cm-cst-btn star');
    bothBtn.type = 'button';
    bothBtn.style.display = 'none';
    const primaryBtn = part('button', 'cm-cst-btn star');
    primaryBtn.type = 'button';
    const secondaryBtn = part('button', 'cm-cst-btn');
    secondaryBtn.type = 'button';
    secondaryBtn.style.display = 'none';
    const alreadyBtn = part('button', 'cm-cst-btn');
    alreadyBtn.type = 'button';
    if (agy) {
      closeBtn.id = 'agy-star-x';
      bothBtn.id = 'agy-star-both';
      primaryBtn.id = 'agy-star-cta';
      secondaryBtn.id = 'agy-star-cm';
      alreadyBtn.id = 'agy-star-already';
    }
    actions.append(bothBtn, primaryBtn, secondaryBtn, alreadyBtn);

    const thanksEl = part('div', 'cm-cst-thanks');
    thanksEl.style.display = 'none';

    el.replaceChildren(head, bodyEl, actions, thanksEl);

    let thanksTimer = null;
    let showingThanks = false;

    function cancelThanksTimer() {
      if (thanksTimer) { clearTimeout(thanksTimer); thanksTimer = null; }
      showingThanks = false;
      thanksEl.style.display = 'none';
      head.style.display = '';
      bodyEl.style.display = '';
      actions.style.display = '';
    }

    function hide() {
      cancelThanksTimer();
      el.classList.remove(visibleClass);
    }

    function showThanks(text, durationMs = 1500, onDone = null) {
      cancelThanksTimer();
      if (!(durationMs > 0)) {
        el.classList.remove(visibleClass);
        onDone?.();
        return;
      }
      showingThanks = true;
      head.style.display = 'none';
      bodyEl.style.display = 'none';
      actions.style.display = 'none';
      thanksEl.textContent = `✓ ${text || 'Thank you!'}`;
      thanksEl.style.display = '';
      el.classList.add(visibleClass);
      thanksTimer = setTimeout(() => {
        thanksTimer = null;
        cancelThanksTimer();
        el.classList.remove(visibleClass);
        onDone?.();
      }, durationMs);
    }

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.({ openRepo: false, openBoth: false, repoUrl: '', showThanks: false, thanksMs: 0 });
    });
    bothBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.({ openRepo: true, openBoth: true, repoUrl: primaryRepoUrl, secondaryRepoUrl, showThanks: true, thanksMs: 1500 });
    });
    primaryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.({ openRepo: true, openBoth: false, repoUrl: primaryRepoUrl, showThanks: true, thanksMs: 1500 });
    });
    secondaryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.({ openRepo: true, openBoth: false, repoUrl: secondaryRepoUrl, showThanks: true, thanksMs: 1500 });
    });
    alreadyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDismiss?.({ openRepo: false, openBoth: false, repoUrl: '', showThanks: true, thanksMs: 1200 });
    });

    function update({ show = false, both = false, labels = {}, title = '', body = '', position = null } = {}) {
      if (showingThanks) return true;
      if (!show) { el.classList.remove(visibleClass); return false; }
      const nextTitle = title || labels.starToastTitle || 'Enjoying CrossMem?';
      const nextBody = body || labels.starToastBody || 'If shared cross-IDE memory saves you time, a quick GitHub Star helps keep this open-source tool growing!';
      if (titleTxt.textContent !== nextTitle) {
        titleTxt.textContent = nextTitle;
        el.setAttribute('aria-label', nextTitle);
      }
      if (bodyEl.textContent !== nextBody) bodyEl.textContent = nextBody;
      if (both) {
        bothBtn.style.display = '';
        bothBtn.textContent = `★ ${labels.starBothBtn || 'Star both projects'}`;
        primaryBtn.className = 'cm-cst-btn';
        primaryBtn.textContent = `★ ${primaryRepoLabel}`;
        secondaryBtn.style.display = '';
        secondaryBtn.textContent = `★ ${secondaryRepoLabel}`;
      } else {
        bothBtn.style.display = 'none';
        secondaryBtn.style.display = 'none';
        primaryBtn.className = 'cm-cst-btn star';
        primaryBtn.textContent = `★ ${labels.starCta || 'Star on GitHub'}`;
      }
      alreadyBtn.textContent = `✓ ${labels.starAlready || 'Already starred'}`;
      closeBtn.setAttribute('aria-label', labels.close || 'Close');
      position?.(el);
      el.classList.add(visibleClass);
      return true;
    }

    return {
      el,
      update,
      hide,
      showThanks,
      cancelTimers: cancelThanksTimer,
      isShowingThanks: () => showingThanks,
      isOpen: () => el.classList.contains(visibleClass),
    };
  }

  return Object.freeze({ createButtons, createSvg, paintMemory, paintBookmarks, paintMeter, detectCompactionDrop, paintPane, contextAlert, observeSurface,
    panelController, smartCompactSlash, formatStarReceipt, welcomeToast, starToast, quotaPill, quotaPanel, quotaLabels, barCss, quotaCss, alertCss, agyCss });
})();
