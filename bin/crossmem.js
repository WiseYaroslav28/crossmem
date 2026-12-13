#!/usr/bin/env node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildChronicleShowcase, buildDeltaShowcase, buildLocalPreTurnRadar, setEphemeralRadarState } from '../src/chronicle.js';
import { resolveProjectKey } from '../src/project_key.js';
import { extractSmartCompactPlan, prepareCompactDigest } from '../src/compact.js';
import { discoverSourceLocations, getPaths, loadConfig, patchConfig, patchIdeProfile, resolveEffectiveConfig } from '../src/config.js';
import { normalizeIdeId } from '../src/ide_registry.js';
import { getDatabaseStats, openDatabase } from '../src/db.js';
import { importFromClaudeMem, importFromMarkdownDir } from '../src/importer.js';
import { collectConfiguredKnowledgeDirs, indexKnowledgeDirs, mirrorChronicleToMarkdown } from '../src/knowledge.js';
import { CROSSMEM_VERSION, startStdioMcpServer } from '../src/mcp_server.js';
import { enrichPendingMedia, getMediaStats, scanMediaSources } from '../src/media_indexer.js';
import { indexAllSources } from '../src/parsers/index.js';
import { lookupAntigravitySideParent } from '../src/parsers/antigravity.js';
import { diffCheckpointAgainstChronicle, getProviderStatus, importKeysFromToolkit, refinePreTurnRadarWithDecisions, resolveTaskEngineChain, runAsyncCrystallizer, runPreTurnRadar } from '../src/providers.js';
import { searchMemory } from '../src/search.js';
import { configureDesktopApps, detectDesktopApps, installCodexPlusPlusExtension, uninstallCrossmemIntegrations } from '../src/setup.js';
import { createCodexDesktopShortcut, DEFAULT_CODEX_CDP_PORT, kickOffCodexDesktopWindow, launchCodexWithTopbar, maybeCreateCodexShortcutIfDetected } from '../src/codex_launcher.js';
import {
  createOpenCodeDesktopShortcut,
  DEFAULT_OPENCODE_CDP_PORT,
  kickOffOpenCodeDesktopWindow,
  launchOpenCodeWithTopbar,
} from '../src/opencode_launcher.js';
import {
  getOpenCodeAsarPatchStatus,
  patchOpenCodeDesktopAsar,
  unpatchOpenCodeDesktopAsar,
} from '../src/asar_patcher.js';
import {
  DEFAULT_CORE_DAEMON_PORT,
  ensureCoreDaemonRunning,
  getCoreDaemonStatus,
  startCrossmemCoreDaemon,
  stopCoreDaemon,
} from '../src/core_daemon.js';
import { readCodexLiveQuota } from '../src/quota.js';
import { DEFAULT_WEBUI_PORT } from '../src/webui.js';
import { DEFAULT_HUD_PORT, getHudStatus, spawnWindowsHudCompanion, startHudServer, stopHudInstance } from '../src/hud.js';
import { collectDetectedIdeKeys, getOsChannelKey, isAgyBundledInstall, recordReleaseChannelMarkers } from '../src/updater.js';

const __filename = fileURLToPath(import.meta.url);
const args = process.argv.slice(2);
const cmd = (args[0] || '').toLowerCase();

function getFlag(name, fallback = '') {
  const idx = args.indexOf(name);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}

function hasFlag(name) {
  return args.includes(name);
}

async function readStdinText() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  // Default (no subcommand, `serve`, or `mcp`): stdio MCP server for AntiGravity, Codex, Claude Desktop, OpenCode
  if (!cmd || cmd === 'serve' || cmd === 'mcp') {
    await startStdioMcpServer();
    return;
  }

  if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
    console.log(`crossmem v${CROSSMEM_VERSION}`);
    return;
  }

  if (cmd === 'channel-ping') {
    const tag = getFlag('--tag', `v${CROSSMEM_VERSION}`);
    const onlyAgyViaCrossmem = hasFlag('--agy-via-crossmem');
    const bundled = hasFlag('--bundled') ? true : (hasFlag('--direct') ? false : isAgyBundledInstall());
    const ides = onlyAgyViaCrossmem ? [] : collectDetectedIdeKeys(detectDesktopApps());
    const res = await recordReleaseChannelMarkers({
      tag,
      osKey: getOsChannelKey(),
      bundled,
      ides,
      onlyAgyViaCrossmem,
      installedAgyFeatures: onlyAgyViaCrossmem,
    });
    if (hasFlag('--json')) console.log(JSON.stringify(res));
    return;
  }

  if (cmd === '--help' || cmd === '-h' || cmd === 'help') {
    console.log(`crossmem v${CROSSMEM_VERSION} — One local brain for all your AI coding apps

Usage:
  crossmem [serve|mcp]             Start stdio MCP server (8 tools)
  crossmem index [--force] [--sources agy,codex,claude,opencode,knowledge] [--skip-git]
  crossmem search "<query>" [--sources codex,knowledge] [--scope all|project] [--workspace <name>] [--limit 8]
  crossmem showcase [--workspace <name>] [--preset compact|balanced|deep]
  crossmem kb <add|remove|list|index|mirror> [--dir <path>] [--project <key>] [--target <dir>] [--auto on|off] [--dry-run]
  crossmem import --from <claude-mem|markdown-dir> [--path <file|dir>] [--project <key>] [--as-cards] [--no-register] [--dry-run]
  crossmem config [--overlay on|off] [--ide codex|opencode|agy|claude|all] [--show]
  crossmem compact-prep [--session <uid>] [--workspace <name>] [--full] [--no-media-enrich] [--offline] [--json]
  crossmem media <scan|enrich|stats> [--sources agy,codex] [--limit 10] [--since 7d] [--kinds image,pdf,audio] [--dry-run]
  crossmem ui [--port 39229]       Start unified CrossMem Core Daemon + Web UI on 127.0.0.1
  crossmem wizard [--port 39229] [--if-fresh] [--no-open]   Open the interactive 5-step Setup Wizard (works without IDE widgets)
  crossmem chat-settings [--session <uid>] [--port 39229] [--no-open]   Open per-chat memory settings in browser
  crossmem daemon [start|run|status|stop] [--port 39229]  Manage single shared CrossMem Core Daemon
  crossmem launch <codex|opencode> [--port 39235|39236] [--restart] [--attach-only] [--standalone]  Zero-Patch 1-in-1 CrossMem Topbar
  crossmem shortcut <codex|opencode> [--port 39235|39236] [--dry-run]  Create Desktop/Start Menu shortcut "(CrossMem)"
  crossmem hud [on|off|status] [--pin] [--terminals] [--port 39230]   Floating Overlay HUD for Codex / Claude
  crossmem import-keys --from <path/to/byok-secrets.json> [--dry-run]
  crossmem status                  Show DB stats, detected Desktop apps & provider status
  crossmem setup [--dry-run] [--npx] [--no-patch] [--no-overlay] [--targets antigravity,codex,claude,opencode] [--codexpp]
  crossmem uninstall [--target <codex|claude|antigravity|opencode> | --all] [--dry-run]   Cleanly remove CrossMem from one IDE or all IDEs
  crossmem hook --event <UserPromptSubmit|Stop>   Lightweight non-blocking IDE hook router
`);
    return;
  }

  let cfg = loadConfig();
  const { dbPath } = getPaths();

  if (cmd === 'setup') {
    const dryRun = hasFlag('--dry-run');
    const useNpx = hasFlag('--npx');
    const noPatch = hasFlag('--no-patch') || hasFlag('--no-overlay');
    const noOverlay = hasFlag('--no-overlay');
    const rawTargets = getFlag('--targets');
    const targets = rawTargets ? rawTargets.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const wantCodexPp = hasFlag('--codexpp') || targets.includes('codexpp');
    const appTargets = targets.filter((t) => t !== 'codexpp');
    if (noOverlay && !dryRun) {
      patchConfig({ ui: { overlayEnabled: false } });
    }
    const wantCodexShortcut = !noOverlay && (!appTargets.length || appTargets.map((s) => s.toLowerCase()).includes('codex'));
    const codexShortcut = (wantCodexShortcut && !(wantCodexPp && !appTargets.length && !rawTargets))
      ? maybeCreateCodexShortcutIfDetected({ dryRun, binScript: path.resolve(__filename) })
      : null;
    const res = (wantCodexPp && !appTargets.length && !rawTargets)
      ? { ok: true, codexPlusPlus: installCodexPlusPlusExtension({ dryRun }) }
      : {
          ...configureDesktopApps({
            dryRun,
            useNpx,
            patchAsar: !noPatch,
            targets: appTargets,
            binScript: path.resolve(__filename),
          }),
          ...(codexShortcut ? { codexShortcut } : {}),
          ...(wantCodexPp ? { codexPlusPlus: installCodexPlusPlusExtension({ dryRun }) } : {}),
          ...(noOverlay ? { overlayMode: 'mcp-webui-only' } : {}),
        };
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'config') {
    const overlayVal = getFlag('--overlay', '').toLowerCase();
    const ide = getFlag('--ide', 'all').toLowerCase();
    if (overlayVal === 'on' || overlayVal === 'off' || overlayVal === 'true' || overlayVal === 'false') {
      const enabled = overlayVal === 'on' || overlayVal === 'true';
      const saved = (ide && ide !== 'all')
        ? patchIdeProfile(ide, { ui: { overlayEnabled: enabled } })
        : patchConfig({ ui: { overlayEnabled: enabled } });
      console.log(JSON.stringify({
        ok: true,
        ide: ide || 'all',
        overlayEnabled: enabled,
        mode: enabled ? 'ide-overlay+mcp+webui' : 'mcp-webui-only',
        ui: saved.ui,
      }, null, 2));
      return;
    }
    const cur = (ide && ide !== 'all') ? resolveEffectiveConfig(loadConfig(), ide) : loadConfig();
    console.log(JSON.stringify({
      ok: true,
      ide: ide || 'global',
      overlayEnabled: cur?.ui?.overlayEnabled !== false,
      knowledge: cur?.knowledge || {},
      enabledSources: cur?.enabledSources || [],
    }, null, 2));
    return;
  }

  if (cmd === 'uninstall') {
    const dryRun = hasFlag('--dry-run');
    const wantAll = hasFlag('--all');
    const rawTarget = getFlag('--target') || getFlag('--targets') || '';
    const targets = wantAll ? ['antigravity', 'codex', 'claude', 'opencode'] : (rawTarget ? rawTarget.split(',').map((s) => s.trim()).filter(Boolean) : []);
    const res = uninstallCrossmemIntegrations({ dryRun, targets });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'wizard' || cmd === 'chat-settings') {
    const port = Number(getFlag('--port', String(DEFAULT_CORE_DAEMON_PORT)));
    const noOpen = hasFlag('--no-open') || process.env.CROSSMEM_NO_OPEN === '1' || Boolean(process.env.CI);
    const ifFresh = hasFlag('--if-fresh');
    if (cmd === 'wizard' && ifFresh) {
      const prov = getProviderStatus(cfg);
      const hasAi = Number(prov.geminiKeyCount || 0) > 0
        || Boolean(prov.hasOpenAiCompat)
        || String(cfg?.chronicle?.provider || 'off') !== 'off'
        || (Array.isArray(cfg?.chronicle?.routing?.cliEnabled) && cfg.chronicle.routing.cliEnabled.length > 0);
      if (cfg?.ui?.wizardCompleted === true || hasAi) {
        console.log(JSON.stringify({
          ok: true,
          view: 'wizard',
          skipped: true,
          opened: false,
          reason: cfg?.ui?.wizardCompleted === true ? 'already-completed' : 'already-configured',
        }, null, 2));
        return;
      }
    }
    const sessionUid = getFlag('--session') || getFlag('--session-uid') || '';
    const ensured = await ensureCoreDaemonRunning({ port, binScript: path.resolve(__filename) });
    const actualPort = ensured.port || port;
    const qs = new URLSearchParams({ view: cmd });
    if (cmd === 'chat-settings' && sessionUid) qs.set('session', sessionUid);
    const url = `http://127.0.0.1:${actualPort}/?${qs.toString()}`;
    let opened = false;
    if (!noOpen && ensured.ok) {
      try {
        if (process.platform === 'win32') {
          spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        } else if (process.platform === 'darwin') {
          spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
        } else {
          spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
        }
        opened = true;
      } catch {}
    }
    console.log(JSON.stringify({ ok: Boolean(ensured.ok), view: cmd, url, opened, port: actualPort, daemon: ensured }, null, 2));
    if (!ensured.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'daemon') {
    const sub = (args[1] && !args[1].startsWith('--') ? args[1] : 'start').toLowerCase();
    const port = Number(getFlag('--port', String(DEFAULT_CORE_DAEMON_PORT)));
    if (sub === 'status') {
      const st = await getCoreDaemonStatus(port);
      console.log(JSON.stringify(st, null, 2));
      return;
    }
    if (sub === 'stop' || sub === 'off') {
      const res = await stopCoreDaemon(port);
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (sub === 'run') {
      const noAutoShutdown = hasFlag('--no-auto-shutdown');
      const idleMsRaw = getFlag('--idle-ms');
      const watchdogMsRaw = getFlag('--watchdog-ms');
      try {
        const started = await startCrossmemCoreDaemon({
          port,
          autoShutdown: !noAutoShutdown,
          ...(idleMsRaw ? { idleGraceMs: Number(idleMsRaw) } : {}),
          ...(watchdogMsRaw ? { watchdogIntervalMs: Number(watchdogMsRaw) } : {}),
          log: (m) => console.error(m),
          onShutdown: () => process.exit(0),
        });
        console.log(JSON.stringify({ ok: true, mode: 'daemon-run', url: started.url, port: started.port, pid: started.pid, autoShutdown: !noAutoShutdown }, null, 2));
        const stop = () => { void started.shutdown(); };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
        return;
      } catch (err) {
        if (err?.code === 'EADDRINUSE') {
          const st = await getCoreDaemonStatus(port);
          if (st.running) {
            console.log(JSON.stringify({ ok: true, mode: 'daemon-yield', alreadyRunning: true, yielded: true, ...st }, null, 2));
            process.exit(0);
          }
        }
        throw err;
      }
    }
    const ensured = await ensureCoreDaemonRunning({ port, binScript: path.resolve(__filename) });
    console.log(JSON.stringify(ensured, null, 2));
    if (!ensured.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'opencode') {
    const sub = (args[1] || 'status').toLowerCase();
    const restart = hasFlag('--restart');
    const force = hasFlag('--force');
    const daemonPort = Number(getFlag('--daemon-port', String(DEFAULT_CORE_DAEMON_PORT)));
    if (sub === 'patch') {
      const daemon = await ensureCoreDaemonRunning({ port: daemonPort, binScript: path.resolve(__filename) });
      const res = patchOpenCodeDesktopAsar({ restart, force, port: daemon.port || daemonPort });
      console.log(JSON.stringify({ ...res, coreDaemon: daemon }, null, 2));
      if (!res.ok) process.exitCode = 1;
      return;
    }
    if (sub === 'unpatch') {
      const res = unpatchOpenCodeDesktopAsar({ restart });
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exitCode = 1;
      return;
    }
    const status = getOpenCodeAsarPatchStatus();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (cmd === 'launch') {
    const target = (args[1] && !args[1].startsWith('--') ? args[1] : 'codex').toLowerCase();
    if (target !== 'codex' && target !== 'opencode') {
      console.error(`Unsupported launch target: ${target}. Supported: codex, opencode`);
      process.exitCode = 1;
      return;
    }
    const isOpencode = target === 'opencode';
    const defaultPort = isOpencode ? DEFAULT_OPENCODE_CDP_PORT : DEFAULT_CODEX_CDP_PORT;
    const port = Number(getFlag('--port', String(defaultPort)));
    const daemonPort = Number(getFlag('--daemon-port', String(DEFAULT_CORE_DAEMON_PORT)));
    const restart = hasFlag('--restart');
    const attachOnly = hasFlag('--attach-only');
    const standalone = hasFlag('--standalone');

    // OpenCode Desktop uses AntiGravity-style live ASAR loader pulling unified widget from CrossMem Core Daemon!
    if (isOpencode) {
      const daemon = await ensureCoreDaemonRunning({ port: daemonPort, binScript: path.resolve(__filename) });
      const res = await launchOpenCodeWithTopbar({
        restart,
        attachOnly,
        daemonPort: daemon.port || daemonPort,
        log: (m) => console.error(m),
      });
      console.log(JSON.stringify({ ...res, target: 'opencode', managedBy: 'crossmem-core-daemon', daemonPort: daemon.port || daemonPort }, null, 2));
      if (!res.ok) process.exitCode = 1;
      return;
    }

    // Unified single-daemon mode (default):
    // Kick off Desktop window IMMEDIATELY in parallel with Core Daemon warm-up
    // so the user sees the app open at native speed while CrossMem attaches in the background!
    if (!standalone) {
      const kickPromise = attachOnly
        ? Promise.resolve({ ok: true, attachOnly: true })
        : (isOpencode
          ? kickOffOpenCodeDesktopWindow({ port, restart }).catch(() => ({ ok: false }))
          : kickOffCodexDesktopWindow({ port, restart }).catch(() => ({ ok: false })));
      const daemonPromise = ensureCoreDaemonRunning({ port: daemonPort, binScript: path.resolve(__filename) });
      const [kickRes, daemon] = await Promise.all([kickPromise, daemonPromise]);
      if (daemon.ok) {
        const endpoint = isOpencode
          ? (attachOnly ? '/api/opencode/attach' : '/api/opencode/launch')
          : (attachOnly ? '/api/codex/attach' : '/api/codex/launch');
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 46_000);
        try {
          const r = await fetch(`http://127.0.0.1:${daemon.port || daemonPort}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              port,
              restart: kickRes?.launched ? false : restart,
              attachOnly,
              launchedByClient: Boolean(kickRes?.launched),
            }),
            signal: ctrl.signal,
          });
          clearTimeout(t);
          const payload = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
          console.log(JSON.stringify({ ...payload, target, managedBy: 'crossmem-core-daemon', daemonPort: daemon.port || daemonPort }, null, 2));
          if (!payload.ok) process.exitCode = 1;
          return;
        } catch (err) {
          clearTimeout(t);
          console.error(`[CrossMem] Daemon delegation fallback: ${err?.message || err}`);
        }
      }
    }

    const res = isOpencode
      ? await launchOpenCodeWithTopbar({
          port,
          restart,
          attachOnly,
          exitWhenClosed: true,
          log: (m) => console.error(m),
          onExit: () => process.exit(0),
        })
      : await launchCodexWithTopbar({
          port,
          restart,
          attachOnly,
          exitWhenClosed: true,
          log: (m) => console.error(m),
          onExit: () => process.exit(0),
        });
    if (!res.ok) {
      console.log(JSON.stringify(res, null, 2));
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify({ ok: true, target, port: res.port, status: 'attached', managedBy: 'standalone' }, null, 2));
    process.on('SIGINT', () => { res.stop?.(); process.exit(0); });
    process.on('SIGTERM', () => { res.stop?.(); process.exit(0); });
    // Keep bridge alive until Desktop app exits
    await new Promise(() => {});
    return;
  }

  if (cmd === 'shortcut') {
    const target = (args[1] && !args[1].startsWith('--') ? args[1] : 'codex').toLowerCase();
    if (target !== 'codex' && target !== 'opencode') {
      console.error(`Unsupported shortcut target: ${target}. Supported: codex, opencode`);
      process.exitCode = 1;
      return;
    }
    const isOpencode = target === 'opencode';
    const port = Number(getFlag('--port', String(isOpencode ? DEFAULT_OPENCODE_CDP_PORT : DEFAULT_CODEX_CDP_PORT)));
    const res = isOpencode
      ? createOpenCodeDesktopShortcut({ port, dryRun: hasFlag('--dry-run'), binScript: path.resolve(__filename) })
      : createCodexDesktopShortcut({ port, dryRun: hasFlag('--dry-run'), binScript: path.resolve(__filename) });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'import-keys') {
    const fromPath = getFlag('--from');
    const res = importKeysFromToolkit({ sourcePath: fromPath, dryRun: hasFlag('--dry-run') });
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'hud') {
    const sub = (args[1] && !args[1].startsWith('--') ? args[1] : 'on').toLowerCase();
    const port = Number(getFlag('--port', String(DEFAULT_HUD_PORT)));
    if (sub === 'status') {
      const st = await getHudStatus(port);
      console.log(JSON.stringify(st, null, 2));
      return;
    }
    if (sub === 'off' || sub === 'stop') {
      const res = await stopHudInstance(port);
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    const existing = await getHudStatus(port);
    if (existing.running) {
      let respawned = null;
      if (!hasFlag('--no-window') && process.platform === 'win32' && !existing.companionAlive) {
        respawned = spawnWindowsHudCompanion({
          port: existing.port,
          pin: hasFlag('--pin') || existing.pinned,
          includeTerminals: hasFlag('--terminals'),
        });
      }
      console.log(JSON.stringify({ ok: true, alreadyRunning: true, ...(respawned ? { respawned } : {}), ...existing }, null, 2));
      return;
    }
    const pin = hasFlag('--pin');
    const includeTerminals = hasFlag('--terminals');
    const noWindow = hasFlag('--no-window');
    const started = await startHudServer({ port, pin });
    started.setShutdownCallback(() => process.exit(0));
    let companion = null;
    if (!noWindow && process.platform === 'win32') {
      companion = spawnWindowsHudCompanion({ port: started.port, pin, includeTerminals });
    }
    console.log(JSON.stringify({ ok: true, url: started.url, port: started.port, pin, companion }, null, 2));
    const onSig = () => {
      try { started.server.close(); } catch {}
      started.cleanup();
      process.exit(0);
    };
    process.on('SIGINT', onSig);
    process.on('SIGTERM', onSig);
    return;
  }

  if (cmd === 'ui' || cmd === 'dashboard') {
    const port = Number(getFlag('--port', String(DEFAULT_WEBUI_PORT)));
    const existing = await getCoreDaemonStatus(port);
    if (existing.running) {
      console.log(`CrossMem Core Daemon + Web UI is already running at http://127.0.0.1:${port} (PID ${existing.pid})`);
      return;
    }
    const started = await startCrossmemCoreDaemon({
      port,
      autoShutdown: false,
      log: (m) => console.error(m),
      onShutdown: () => process.exit(0),
    });
    console.log(`CrossMem Core Daemon + Web UI running locally at ${started.url} (127.0.0.1 only, press Ctrl+C to stop)`);
    const stop = () => { void started.shutdown(); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }

  const db = openDatabase(dbPath);
  try {
    if (cmd === 'index') {
      const force = hasFlag('--force');
      const skipGit = hasFlag('--skip-git');
      const rawSrc = getFlag('--sources');
      const sources = rawSrc ? rawSrc.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
      const res = indexAllSources(db, cfg, { force, skipGit, sources });
      console.log(JSON.stringify({
        ok: res.ok,
        elapsedMs: res.elapsedMs,
        totals: res.totals,
        bySource: res.bySource,
      }, null, 2));
      return;
    }

    if (cmd === 'status') {
      const daemon = await getCoreDaemonStatus(DEFAULT_CORE_DAEMON_PORT);
      console.log(JSON.stringify({
        ok: true,
        version: CROSSMEM_VERSION,
        coreDaemon: daemon,
        codexQuota: readCodexLiveQuota(cfg),
        database: getDatabaseStats(db, dbPath),
        media: getMediaStats(db),
        provider: getProviderStatus(cfg),
        desktopApps: detectDesktopApps(cfg),
      }, null, 2));
      return;
    }

    if (cmd === 'media') {
      const sub = (args[1] || 'stats').toLowerCase();
      if (sub === 'scan') {
        const rawSrc = getFlag('--sources');
        const sources = rawSrc ? rawSrc.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
        const res = scanMediaSources(db, cfg, {
          sources,
          force: hasFlag('--force'),
          includeAgyArtifacts: hasFlag('--artifacts'),
          includeBrowserEvidence: hasFlag('--browser-evidence'),
        });
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (sub === 'enrich') {
        const limit = Number(getFlag('--limit', '10'));
        const onlySince = getFlag('--since') || getFlag('--only-since') || '';
        const rawKinds = getFlag('--kinds');
        const kinds = rawKinds ? rawKinds.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
        const workspace = getFlag('--workspace') || undefined;
        const res = await enrichPendingMedia(db, cfg, {
          limit,
          onlySince,
          kinds,
          workspace,
          dryRun: hasFlag('--dry-run'),
        });
        console.log(JSON.stringify(res, null, 2));
        if (!res.ok) process.exitCode = 1;
        return;
      }
      if (sub === 'stats') {
        console.log(JSON.stringify({ ok: true, media: getMediaStats(db) }, null, 2));
        return;
      }
      console.error(`Unknown media subcommand: ${sub}. Use scan | enrich | stats.`);
      process.exitCode = 1;
      return;
    }

    if (cmd === 'compact-prep') {
      const sessionUid = getFlag('--session') || getFlag('--session-uid') || undefined;
      const workspace = getFlag('--workspace') || undefined;
      if (hasFlag('--offline')) {
        const recentTurnsKeep = Number(getFlag('--recent', '4'));
        const res = prepareCompactDigest(db, cfg, { sessionUid, workspace, recentTurnsKeep });
        if (!res.ok) {
          console.error(`Error: ${res.error}`);
          process.exitCode = 1;
          return;
        }
        console.log(hasFlag('--json') ? JSON.stringify(res, null, 2) : res.rendered);
        return;
      }
      const res = await extractSmartCompactPlan(db, cfg, {
        sessionUid,
        workspace,
        fullSession: hasFlag('--full'),
        autoDescribeMedia: !hasFlag('--no-media-enrich'),
        mediaEnrichLimit: Number(getFlag('--media-limit', '6')),
      });
      if (!res.ok) {
        console.error(`Error: ${res.error}`);
        process.exitCode = 1;
        return;
      }
      console.log(hasFlag('--json') ? JSON.stringify(res, null, 2) : res.rendered);
      return;
    }

    if (cmd === 'search') {
      const query = args[1] && !args[1].startsWith('--') ? args[1] : getFlag('--query');
      const rawSrc = getFlag('--sources');
      const sources = rawSrc ? rawSrc.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
      const scope = getFlag('--scope') || undefined;
      const workspace = getFlag('--workspace') || undefined;
      const limit = Number(getFlag('--limit', '8'));
      const res = searchMemory(db, cfg, { query, sources, scope, workspace, limit });
      console.log(JSON.stringify(res, null, 2));
      return;
    }

    if (cmd === 'showcase') {
      const workspace = getFlag('--workspace') || undefined;
      const preset = getFlag('--preset') || undefined;
      const res = buildChronicleShowcase(db, cfg, { workspace, preset, includeArchived: hasFlag('--archived') });
      console.log(res.ok ? res.rendered : `Error: ${res.error}`);
      return;
    }

    if (cmd === 'crystallize-turn') {
      const sessionUid = String(getFlag('--session', '')).trim();
      const projectKeyFlag = String(getFlag('--project', '')).trim();
      const sourceFlag = String(getFlag('--source', 'agy')).trim() || 'agy';
      const hasCrystEngine = resolveTaskEngineChain(cfg, 'chronicle').chain.length > 0;
      if (!sessionUid || !hasCrystEngine || cfg.chronicle?.recordEnabled === false) return;
      const locksDir = getPaths().locksDir;
      fs.mkdirSync(locksDir, { recursive: true });
      const lockHash = crypto.createHash('sha1').update(sessionUid).digest('hex').slice(0, 12);
      const lockPath = path.join(locksDir, `write-${lockHash}.lock`);
      const isPidAlive = (pid) => {
        if (!pid || pid <= 0) return false;
        try { process.kill(pid, 0); return true; } catch { return false; }
      };
      // Prevent concurrent crystallizers for the same session
      if (fs.existsSync(lockPath)) {
        try {
          const prevLock = JSON.parse(fs.readFileSync(lockPath, 'utf8') || '{}');
          const ageMs = Date.now() - Number(prevLock.startedAt || 0);
          if (ageMs >= 0 && ageMs < 25_000 && isPidAlive(Number(prevLock.pid))) return;
        } catch {}
      }
      try {
        fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: Date.now(), sessionUid, projectKey: projectKeyFlag }), 'utf8');
      } catch {}
      try {
        const watcherStatePath = path.join(locksDir, 'chronicle-watcher.json');
        let seen = {};
        try { if (fs.existsSync(watcherStatePath)) seen = JSON.parse(fs.readFileSync(watcherStatePath, 'utf8')) || {}; } catch {}
        const prevSeen = Number(seen[sessionUid] || 0);

        const loadReadyTurn = () => {
          try { indexAllSources(db, cfg, { sources: [sourceFlag], skipGit: true }); } catch {}
          const sRow = db.prepare('SELECT session_uid, source, project_key, turn_count, is_subagent FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
          if (!sRow || Number(sRow.is_subagent) === 1 || Number(sRow.turn_count || 0) < 2) return { sRow: null, tail: [], ready: false };
          if (Number(sRow.turn_count) <= prevSeen) return { sRow, tail: [], ready: false };
          const tail = db.prepare(`
            SELECT turn_index, role, text
            FROM messages
            WHERE session_uid = ? AND role IN ('user', 'assistant')
            ORDER BY turn_index DESC
            LIMIT 24
          `).all(sessionUid).reverse();
          const lastUser = [...tail].reverse().find((m) => m.role === 'user');
          const lastAsst = [...tail].reverse().find((m) => m.role === 'assistant');
          const ready = Boolean(lastAsst && String(lastAsst.text || '').trim() && (!lastUser || Number(lastAsst.turn_index) >= Number(lastUser.turn_index)));
          return { sRow, tail, lastUser, lastAsst, ready };
        };

        // AntiGravity's Stop hook can fire 200-800ms before the final PLANNER_RESPONSE line finishes
        // flushing to transcript.jsonl. Retry once after 1.2s so Stop captures 100% of completed turns
        // immediately instead of leaving them for the 2-minute fallback watcher!
        let snap = loadReadyTurn();
        if (!snap.ready) {
          await new Promise((r) => setTimeout(r, 1200));
          snap = loadReadyTurn();
        }
        if (!snap.ready || !snap.sRow) return;
        const { sRow, tail, lastUser } = snap;
        const targetProj = sRow.project_key || projectKeyFlag || 'global-unassigned';

        const freshTurns = tail.filter((m) => Number(m.turn_index) >= Math.max(0, prevSeen));
        const activeSlice = freshTurns.length >= 2 ? freshTurns : tail.slice(-6);
        const userChunk = activeSlice.filter((m) => m.role === 'user').slice(-6).map((m) => m.text).join('\n\n');
        const asstChunk = activeSlice.filter((m) => m.role === 'assistant').slice(-6).map((m) => m.text).join('\n\n');
        let prevAsst = '';
        if (lastUser) {
          const idx = tail.lastIndexOf(lastUser);
          for (let i = idx - 1; i >= 0; i--) {
            if (tail[i].role === 'assistant' && tail[i].text) { prevAsst = String(tail[i].text); break; }
          }
        }
        const res = await runAsyncCrystallizer(db, cfg, {
          projectKey: targetProj,
          sessionUid,
          source: sRow.source || sourceFlag,
          policyHostSource: sRow.source || sourceFlag,
          userText: userChunk,
          assistantText: asstChunk,
          prevAssistantText: prevAsst,
          turnIndex: Number(tail[tail.length - 1]?.turn_index || sRow.turn_count),
        });
        if (res?.ok) {
          seen[sessionUid] = Number(sRow.turn_count);
          const keys = Object.keys(seen);
          if (keys.length > 120) {
            for (const k of keys.slice(0, keys.length - 120)) delete seen[k];
          }
          const tmpW = `${watcherStatePath}.tmp-${process.pid}`;
          try {
            fs.writeFileSync(tmpW, JSON.stringify(seen, null, 2), 'utf8');
            fs.renameSync(tmpW, watcherStatePath);
          } catch {
            try { fs.unlinkSync(tmpW); } catch {}
          }
        }
      } finally {
        try { fs.unlinkSync(lockPath); } catch {}
      }
      return;
    }

    if (cmd === 'hook') {
      const explicitSource = normalizeIdeId(getFlag('--source', '') || (hasFlag('--claude') ? 'claude' : ''));
      const rawEvent = getFlag('--event', 'PreInvocation');
      const triggerFlag = String(getFlag('--trigger', '') || '').trim().toLowerCase();
      const event = rawEvent === 'PromptSubmit'
        ? 'UserPromptSubmit'
        : (rawEvent === 'AgentStop' ? 'Stop' : rawEvent);

      const emitHookEmpty = (host) => {
        if (host === 'kiro') return;
        console.log('{}');
      };
      if (process.env.CROSSMEM_INTERNAL_CALL === '1') {
        emitHookEmpty(explicitSource || 'agy');
        return;
      }
      const rawIn = await readStdinText();
      let payload = {};
      if (rawIn.trim()) {
        try { payload = JSON.parse(rawIn); } catch {}
      }
      const payloadIdeSource = normalizeIdeId(payload.source || '');
      const convId = String(
        payload.conversationId
        || payload.conversation_id
        || payload.sessionUid
        || payload.session_id
        || payload.sessionId
        || payload.thread_id
        || payload.threadId
        || ''
      ).trim();
      const convPrefixIde = convId.includes(':') ? normalizeIdeId(convId.split(':')[0]) : '';
      const hookHost = convPrefixIde
        || explicitSource
        || payloadIdeSource
        || (Boolean(payload.hook_event_name) ? 'claude' : '')
        || 'agy';
      const sessionUid = convId && !convId.includes(':') ? `${hookHost}:${convId}` : convId;
      const isCompactTrigger = Boolean(
        event === 'PostCompact'
        || triggerFlag === 'compact'
        || String(payload.source || '').trim().toLowerCase() === 'compact'
        || String(payload.trigger || '').trim().toLowerCase() === 'compact'
      );
      cfg = resolveEffectiveConfig(cfg, hookHost);
      const injectMode = String(cfg.chronicle?.injectMode || 'on_demand');
      const wsPath = (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0])
        ? String(payload.workspacePaths[0])
        : String(payload.projectKey || payload.workspace || payload.cwd || '').trim();
      let projectKey = '';
      let isChildManuallyLocked = false;
      if (sessionUid) {
        const sr = db.prepare('SELECT project_key, manual_project_lock, parent_session_uid FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
        isChildManuallyLocked = Number(sr?.manual_project_lock || 0) === 1;
        if (sr?.project_key && (sr.project_key !== 'global-unassigned' || isChildManuallyLocked)) {
          projectKey = sr.project_key;
        }
        // If this is a `/btw` side-question branch without its own project lock, inherit its parent chat's project!
        if (!projectKey && !isChildManuallyLocked && sr?.parent_session_uid) {
          const pr = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(sr.parent_session_uid);
          if (pr?.project_key && pr.project_key !== 'global-unassigned') {
            projectKey = pr.project_key;
          }
        }
      }
      // On Turn 1 (before incremental indexer runs), look up `/btw` parent directly in AntiGravity's `conversation_parents` table!
      let sideParentInfo = null;
      if (!projectKey && !isChildManuallyLocked && hookHost === 'agy' && convId) {
        try {
          const agyLoc = discoverSourceLocations(cfg).agy;
          sideParentInfo = lookupAntigravitySideParent(convId, agyLoc?.summariesDb);
          if (sideParentInfo) {
            for (const candPid of [sideParentInfo.parentId, sideParentInfo.rootParentId]) {
              if (!candPid) continue;
              const pr = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(`agy:${candPid}`);
              if (pr?.project_key && pr.project_key !== 'global-unassigned') {
                projectKey = pr.project_key;
                break;
              }
            }
            if (!projectKey && sideParentInfo.parentProjectId && sideParentInfo.parentProjectId !== 'outside-of-project') {
              const agyKey = `agy:${sideParentInfo.parentProjectId}`;
              const hit = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(agyKey);
              if (hit?.project_key) projectKey = hit.project_key;
            }
            if (!projectKey && sideParentInfo.parentWorkspaceUri) {
              try {
                projectKey = resolveProjectKey(sideParentInfo.parentWorkspaceUri).projectKey;
              } catch {
                projectKey = resolveProjectKey(sideParentInfo.parentWorkspaceUri, { skipGit: true }).projectKey;
              }
            }
            if (sessionUid && sideParentInfo.parentId) {
              try {
                db.prepare(
                  'UPDATE sessions SET parent_session_uid = ?, project_key = CASE WHEN manual_project_lock = 1 THEN project_key WHEN ? != \'\' THEN ? ELSE project_key END WHERE session_uid = ?'
                ).run(`agy:${sideParentInfo.parentId}`, projectKey, projectKey, sessionUid);
              } catch {}
            }
          }
        } catch {}
      }
      const rawNativeProjId = String(payload.projectId || payload.project_id || process.env.ANTIGRAVITY_PROJECT_ID || '').trim();
      if (!projectKey && rawNativeProjId && rawNativeProjId !== 'outside-of-project') {
        const agyKey = rawNativeProjId.startsWith('agy:') ? rawNativeProjId : `agy:${rawNativeProjId}`;
        const hit = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(agyKey);
        if (hit?.project_key) projectKey = hit.project_key;
      }
      if (!projectKey && wsPath) {
        try {
          projectKey = resolveProjectKey(wsPath).projectKey;
        } catch {
          projectKey = resolveProjectKey(wsPath, { skipGit: true }).projectKey;
        }
      }
      if (!projectKey && sessionUid) {
        const sr = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
        projectKey = sr?.project_key || 'global-unassigned';
      }
      if (!projectKey) projectKey = 'global-unassigned';

      const emitAgyInject = (msg) => {
        if (!msg) { console.log('{}'); return; }
        console.log(JSON.stringify({
          injectSteps: [{ systemMessage: { systemMessage: msg } }],
          terminationBehavior: '',
        }));
      };

      const emitHookContext = (hookEventName, msg) => {
        if (!msg) { emitHookEmpty(hookHost); return; }
        if (hookHost === 'kiro') {
          process.stdout.write(`${msg}\n`);
          return;
        }
        if (hookHost === 'codex') {
          console.log(JSON.stringify({
            hookSpecificOutput: { hookEventName, additionalContext: msg },
          }));
          return;
        }
        if (hookHost === 'claude' || hookHost === 'opencode' || hookEventName === 'UserPromptSubmit' || hookEventName === 'PostCompact') {
          console.log(JSON.stringify({
            hookSpecificOutput: { hookEventName, additionalContext: msg },
            additionalContext: msg,
          }));
          return;
        }
        emitAgyInject(msg);
      };

      const computeMaterialSig = (renderedText) => {
        const stripCosmetic = String(renderedText || '')
          .replace(/\[шаги?\s+#[0-9,\s#]+\]/gi, '')
          .replace(/^Lineage:.*обновлено\s*\([^)]*\)\s*$/gm, '')
          .replace(/\s+/g, ' ')
          .trim();
        return crypto.createHash('sha256').update(stripCosmetic).digest('hex').slice(0, 16);
      };

      const recordHookTelemetry = (evName, scObj, optsMeta = {}) => {
        try {
          const locksDir = getPaths().locksDir;
          fs.mkdirSync(locksDir, { recursive: true });
          const sp = path.join(locksDir, 'hook-radar-state.json');
          let hs = {};
          if (fs.existsSync(sp)) hs = JSON.parse(fs.readFileSync(sp, 'utf8')) || {};
          const nowMs = Date.now();
          const stateKey = sessionUid || projectKey;
          const prevMeta = hs[stateKey] || {};
          const skipped = Boolean(optsMeta.skippedUnchanged);
          const rInfo = optsMeta.radarInfo || null;
          const qPrev = String(optsMeta.queryPreview || '').replace(/\s+/g, ' ').trim().slice(0, 140);
          const writeJsonAtomic = (filePath, obj) => {
            const tmpPath = `${filePath}.tmp-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;
            try {
              fs.writeFileSync(tmpPath, JSON.stringify(obj), 'utf8');
              fs.renameSync(tmpPath, filePath);
            } catch {
              try { fs.unlinkSync(tmpPath); } catch {}
              fs.writeFileSync(filePath, JSON.stringify(obj), 'utf8');
            }
          };
          const pruneLruMap = (obj, maxKeys, ttlMs = 14 * 86400_000) => {
            const entries = Object.keys(obj)
              .filter((k) => k !== '_latest')
              .map((k) => [k, Number(obj[k]?.lastCheckedTs || obj[k]?.ts || 0)]);
            for (const [k, tsVal] of entries) {
              if (ttlMs > 0 && tsVal > 0 && (nowMs - tsVal) > ttlMs) delete obj[k];
            }
            const alive = Object.keys(obj)
              .filter((k) => k !== '_latest')
              .sort((a, b) => Number(obj[b]?.lastCheckedTs || obj[b]?.ts || 0) - Number(obj[a]?.lastCheckedTs || obj[a]?.ts || 0));
            for (const k of alive.slice(maxKeys)) delete obj[k];
          };
          const isFullBaseline = Boolean(!skipped && !optsMeta.deltaMode);
          const prevSinceFull = Number(prevMeta.turnsSinceFullBaseline || 0);
          const isIsolatedChat = Boolean(scObj?.memoryPolicy?.isChatIsolated);
          const telemetryMeta = {
            // Preserve the LAST ACTUALLY INJECTED digest/materialSig when skipping unchanged delta turns
            digest: skipped ? String(prevMeta.digest || '') : (optsMeta.digest !== undefined ? String(optsMeta.digest) : String(prevMeta.digest || '')),
            lastQueryHash: optsMeta.queryHash || String(prevMeta.lastQueryHash || ''),
            ts: skipped ? Number(prevMeta.ts || nowMs) : nowMs,
            lastCheckedTs: nowMs,
            event: evName,
            projectKey,
            sessionUid: sessionUid || '',
            p1: Number(scObj?.counts?.plane1 || 0) + Number(scObj?.counts?.handoffs || 0),
            p2: Number(scObj?.counts?.plane2 || 0),
            p3: Number(scObj?.counts?.plane3 || 0),
            revived: Number(rInfo?.revivedCount || 0),
            approxTokens: Number(scObj?.approxTokens || 0),
            queryPreview: qPrev || String(prevMeta.queryPreview || ''),
            skippedUnchanged: skipped,
            activated: Array.isArray(rInfo?.activated) ? rInfo.activated.slice(0, 8) : [],
            revivedIds: Array.isArray(rInfo?.revivedIds) ? rInfo.revivedIds.slice(0, 8) : [],
            excluded: Array.isArray(rInfo?.excluded) ? rInfo.excluded.slice(0, 8) : [],
            semanticUsed: Boolean(rInfo?.semanticUsed),
            semanticMs: Number(rInfo?.semanticMs || 0),
            materialSig: skipped ? String(prevMeta.materialSig || '') : (optsMeta.materialSig !== undefined ? String(optsMeta.materialSig) : String(prevMeta.materialSig || '')),
            turnsSinceInject: skipped ? (Number(prevMeta.turnsSinceInject || 0) + 1) : 0,
            turnsSinceFullBaseline: isFullBaseline ? 0 : (prevSinceFull + 1),
            lastCheckpointSig: optsMeta.checkpointSig !== undefined ? String(optsMeta.checkpointSig) : String(prevMeta.lastCheckpointSig || ''),
            policySig: optsMeta.policySig !== undefined ? String(optsMeta.policySig) : String(prevMeta.policySig || ''),
            isChatIsolated: isIsolatedChat,
            deltaMode: Boolean(optsMeta.deltaMode),
            qualityGateBypassedLocal: Boolean(optsMeta.qualityGateBypassedLocal),
            checkpointDiffUsed: Boolean(optsMeta.checkpointDiffUsed),
            turnCounter: Number(optsMeta.turnCounter ?? prevMeta.turnCounter ?? 0),
          };
          // Store delta baseline maps ONLY on session-scoped entries; NEVER mirror isolated chats onto projectKey/_latest!
          if (stateKey) {
            hs[stateKey] = sessionUid
              ? {
                  ...telemetryMeta,
                  injectedVersions: skipped ? (prevMeta.injectedVersions || {}) : (optsMeta.injectedVersions || prevMeta.injectedVersions || {}),
                  injectedMeta: skipped ? (prevMeta.injectedMeta || {}) : (optsMeta.injectedMeta || prevMeta.injectedMeta || {}),
                  tocMap: skipped ? (prevMeta.tocMap || {}) : (optsMeta.tocMap || prevMeta.tocMap || {}),
                }
              : telemetryMeta;
          }
          if (!isIsolatedChat) {
            if (projectKey && projectKey !== stateKey) hs[projectKey] = telemetryMeta;
            hs._latest = telemetryMeta;
          }
          pruneLruMap(hs, 80);
          writeJsonAtomic(sp, hs);

          // Save exact last injected Markdown snapshot for transparent "What the agent sees" inspection
          const snapPath = path.join(locksDir, 'hook-last-context.json');
          let snaps = {};
          if (fs.existsSync(snapPath)) {
            try { snaps = JSON.parse(fs.readFileSync(snapPath, 'utf8')) || {}; } catch { snaps = {}; }
          }
          const prevSnap = snaps[stateKey] || {};
          const clearEmpty = Boolean(optsMeta.clearSnapshot);
          const snap = skipped && prevSnap.rendered
            ? { ...prevSnap, lastCheckedTs: nowMs, skippedUnchanged: true, queryPreview: qPrev || prevSnap.queryPreview || '' }
            : { ...telemetryMeta, rendered: clearEmpty ? '' : String(scObj?.rendered || '').slice(0, 28_000) };
          if (snap.rendered || clearEmpty) {
            if (stateKey) snaps[stateKey] = snap;
            if (!isIsolatedChat) {
              if (projectKey && projectKey !== stateKey) snaps[projectKey] = snap;
              snaps._latest = snap;
            }
            pruneLruMap(snaps, 24);
            writeJsonAtomic(snapPath, snaps);
          }
        } catch {}
      };

      const readTranscriptLiveMeta = (sUid, explicitPath = '') => {
        if (!sUid && !explicitPath) return { checkpointSig: '', checkpointText: '', liveContextTokens: 0 };
        let dbMax = 0;
        let liveTailMark = '';
        let checkpointText = '';
        let liveContextTokens = 0;
        try {
          if (sUid) {
            const row = db.prepare(
              `SELECT COALESCE(MAX(turn_index), 0) AS m FROM messages WHERE session_uid = ? AND role = 'checkpoint'`
            ).get(sUid);
            dbMax = Number(row?.m || 0);
          }
        } catch {}
        // Scan tail (max 131 KB) of live AGY transcript.jsonl to catch auto-compaction CHECKPOINT text
        // AND real live input_tokens for token-distance attention-decay tracking!
        try {
          let tPath = String(explicitPath || '').trim();
          if (!tPath && sUid) {
            const sRow = db.prepare('SELECT file_path FROM sessions WHERE session_uid = ?').get(sUid);
            if (sRow?.file_path && String(sRow.file_path).endsWith('transcript.jsonl')) {
              tPath = String(sRow.file_path);
            } else if (String(sUid).startsWith('agy:')) {
              const cid = String(sUid).slice(4);
              if (/^[0-9a-f-]{32,40}$/i.test(cid)) {
                tPath = path.join(os.homedir(), '.gemini', 'antigravity', 'brain', cid, '.system_generated', 'logs', 'transcript.jsonl');
              }
            }
          }
          if (tPath && fs.existsSync(tPath)) {
            const st = fs.statSync(tPath);
            const readLen = Math.min(st.size, 131_072);
            if (readLen > 0) {
              const fd = fs.openSync(tPath, 'r');
              try {
                const buf = Buffer.alloc(readLen);
                fs.readSync(fd, buf, 0, readLen, st.size - readLen);
                const lines = buf.toString('utf8').split(/\r?\n/);
                for (let i = lines.length - 1; i >= 0; i--) {
                  const ln = lines[i];
                  if (!ln) continue;
                  if (!liveContextTokens && ln.includes('"input_tokens"')) {
                    try {
                      const obj = JSON.parse(ln);
                      const inTok = Number(obj?.input_tokens || 0);
                      if (inTok > 0) liveContextTokens = inTok;
                    } catch {}
                  }
                  if (!liveTailMark && ln.includes('"CHECKPOINT"')) {
                    try {
                      const obj = JSON.parse(ln);
                      if (obj?.type === 'CHECKPOINT') {
                        const mark = obj.step_index ?? obj.step ?? obj.timestamp ?? obj.created_at ?? '';
                        if (mark !== '') liveTailMark = String(mark);
                        const cpBody = String(obj.content || obj.text || obj.summary || '').trim();
                        if (cpBody) checkpointText = cpBody.slice(0, 6000);
                      }
                    } catch {}
                  }
                  if (liveContextTokens && liveTailMark) break;
                }
              } finally {
                fs.closeSync(fd);
              }
            }
          }
        } catch {}
        return { checkpointSig: `${dbMax}|${liveTailMark}`, checkpointText, liveContextTokens };
      };
      const getSessionCheckpointSig = (sUid) => readTranscriptLiveMeta(sUid, payload.transcriptPath || '').checkpointSig;

      const waitForSessionWriteLock = async (sUid) => {
        if (!sUid) return { waitedMs: 0, stillActive: false };
        const locksDir = getPaths().locksDir;
        const lockHash = crypto.createHash('sha1').update(sUid).digest('hex').slice(0, 12);
        const lockPath = path.join(locksDir, `write-${lockHash}.lock`);
        const isAlive = () => {
          if (!fs.existsSync(lockPath)) return false;
          try {
            const j = JSON.parse(fs.readFileSync(lockPath, 'utf8') || '{}');
            const age = Date.now() - Number(j.startedAt || 0);
            if (age < 0 || age > 25_000) return false;
            const pid = Number(j.pid || 0);
            if (pid > 0) {
              try { process.kill(pid, 0); return true; } catch { return false; }
            }
            return true;
          } catch { return false; }
        };
        if (!isAlive()) return { waitedMs: 0, stillActive: false };
        const maxWait = cfg.chronicle?.waitForFreshMemory === true ? 3200 : 1200;
        const t0 = Date.now();
        while ((Date.now() - t0) < maxWait) {
          await new Promise((r) => setTimeout(r, 120));
          if (!isAlive()) return { waitedMs: Date.now() - t0, stillActive: false };
        }
        return { waitedMs: Date.now() - t0, stillActive: isAlive() };
      };

      if (event === 'SessionStart' || event === 'PostCompact') {
        if (injectMode === 'on_demand' || !projectKey) { emitHookEmpty(hookHost); return; }
        if (sessionUid) {
          try {
            const subRow = db.prepare('SELECT is_subagent FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
            if (subRow && Number(subRow.is_subagent) === 1) { emitHookEmpty(hookHost); return; }
          } catch {}
        }
        const effectiveSessionUid = sessionUid || `${hookHost}:hook-${projectKey}`;
        const sc = buildChronicleShowcase(db, cfg, {
          workspace: projectKey,
          sessionUid: effectiveSessionUid,
          hostSource: hookHost,
          preset: isCompactTrigger ? 'balanced' : 'compact',
          stablePrefix: true,
        });
        const totalOpen = (sc.counts?.plane1 || 0) + (sc.counts?.plane2 || 0) + (sc.counts?.plane3 || 0) + (sc.counts?.handoffs || 0);
        if (sc.ok && totalOpen > 0) {
          const digest = crypto.createHash('sha256').update(sc.rendered).digest('hex').slice(0, 16);
          const materialSig = computeMaterialSig(sc.rendered);
          const outEventName = event === 'PostCompact' ? 'PostCompact' : 'SessionStart';
          recordHookTelemetry(isCompactTrigger ? `${outEventName}:compact` : outEventName, sc, {
            digest,
            materialSig,
            injectedVersions: sc.injectedVersions || {},
            tocMap: sc.tocMap || {},
            checkpointSig: getSessionCheckpointSig(sessionUid),
            policySig: String(sc.policySig || ''),
            deltaMode: false,
          });
          emitHookContext(outEventName, sc.rendered);
        } else {
          emitHookEmpty(hookHost);
        }
        return;
      }

      if (event === 'UserPromptSubmit' || event === 'PreInvocation') {
        const allowKiroSessionStart = hookHost === 'kiro' && injectMode === 'session_start';
        if ((injectMode !== 'every_turn' && !allowKiroSessionStart) || !projectKey) { emitHookEmpty(hookHost); return; }
        // Skip subagent sessions so helper subagents never eat main-project memory tokens!
        if (sessionUid) {
          try {
            const subRow = db.prepare('SELECT is_subagent FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
            if (subRow && Number(subRow.is_subagent) === 1) { emitHookEmpty(hookHost); return; }
          } catch {}
        }
        const queryText = String(payload.lastUserInput || payload.prompt || process.env.USER_PROMPT || '').trim();
        const queryHash = queryText
          ? crypto.createHash('sha256').update(queryText).digest('hex').slice(0, 16)
          : '';
        const statePath = path.join(getPaths().locksDir, 'hook-radar-state.json');
        let hState = {};
        try { if (fs.existsSync(statePath)) hState = JSON.parse(fs.readFileSync(statePath, 'utf8')) || {}; } catch {}
        const stateKey = sessionUid || projectKey;
        const prev = hState[stateKey];

        if (allowKiroSessionStart && prev && (prev.digest || prev.ts)) {
          emitHookEmpty(hookHost);
          return;
        }

        // Avoid re-running inside multi-tool loops AND on subagent/background system wakeups
        // where no new user message arrived (even if invocationNum resets to 1!),
        // while ALWAYS firing on a genuinely new user prompt!
        const invNum = Number(payload.invocationNum || 1);
        const isSameUserTurn = Boolean(queryHash && prev && prev.lastQueryHash === queryHash);
        const isInternalWakeup = Boolean(!queryHash && prev && (prev.lastCheckedTs || prev.ts || prev.digest));
        if (isSameUserTurn || isInternalWakeup || (invNum > 1 && !queryHash)) {
          emitHookEmpty(hookHost);
          return;
        }

        // Wait briefly if a Stop-hook realtime crystallizer is finishing a write for this exact session!
        const lockWait = await waitForSessionWriteLock(sessionUid);
        const writeInProgress = Boolean(lockWait.stillActive);

        let prevAsst = String(payload.prevAssistantText || '').trim();
        if (!prevAsst && sessionUid) {
          try {
            const lastA = db.prepare(
              `SELECT text FROM messages WHERE session_uid = ? AND role = 'assistant' ORDER BY turn_index DESC LIMIT 1`
            ).get(sessionUid);
            if (lastA?.text) prevAsst = String(lastA.text).slice(-1000);
          } catch {}
        }

        // Pre-Turn Radar with Strict Semantic Quality Gate:
        // 1) Local radar runs NON-PERSISTENTLY to extract negation exclusions & archived FTS5 hints.
        // 2) When semantic judge (gemini-decision-1) is available, it evaluates up to 64 OPEN cards directly
        //    (ZERO FTS5/regex blind spots!) + up to 20 archived candidates with multi-topic decomposition.
        // 3) Quality Gate: if NO semantic judge ran, NEVER lift cards on loose keyword/BM25 matches —
        //    ONLY allow exact explicit references (exact topicId, exact filename, or exact full title)!
        let radarInfo = null;
        let qualityGateBypassedLocal = false;
        const effectiveSessionUid = sessionUid || `${hookHost}:hook-${projectKey}`;
        if (cfg.chronicle?.radarEnabled !== false && queryText) {
          const localCandidate = buildLocalPreTurnRadar(db, cfg, {
            projectKey,
            sessionUid: effectiveSessionUid,
            queryText,
            prevAssistantText: prevAsst,
            persist: false,
          });
          const radarRoute = resolveTaskEngineChain(cfg, 'radar');
          const explicitCliRadar = String(radarRoute.routing?.byTask?.radar || '').startsWith('cli:');
          if (
            process.env.CROSSMEM_SKIP_SEMANTIC_RADAR !== '1'
            && cfg.chronicle?.radarSemantic !== false
            && !explicitCliRadar
            && radarRoute.chain.includes('byok-gemini')
          ) {
            try {
              const refined = await refinePreTurnRadarWithDecisions(db, cfg, {
                projectKey,
                sessionUid: effectiveSessionUid,
                queryText,
                prevAssistantText: prevAsst,
                localReport: localCandidate,
                timeoutMs: Number(cfg.chronicle?.radarSemanticTimeoutMs || 2200),
                persist: true,
              });
              if (refined && refined.ok && refined.semanticUsed) radarInfo = refined;
            } catch {}
          } else if (
            process.env.CROSSMEM_SKIP_SEMANTIC_RADAR !== '1'
            && cfg.chronicle?.radarSemantic !== false
            && explicitCliRadar
          ) {
            try {
              const cliRadar = await runPreTurnRadar(db, cfg, {
                projectKey,
                sessionUid: effectiveSessionUid,
                queryText,
                prevAssistantText: prevAsst,
              });
              if (cliRadar && cliRadar.ok && cliRadar.report) {
                radarInfo = {
                  ok: true,
                  ...cliRadar.report,
                  revivedIds: [],
                  revivedCount: 0,
                  semanticUsed: true,
                  semanticMs: 0,
                  engine: cliRadar.provider || radarRoute.routing.byTask.radar,
                };
              }
            } catch {}
          }
          if (!radarInfo) {
            // Strict Quality Gate: without semantic AI judge, drop all fuzzy keyword hits; keep ONLY exact ID/file/title refs!
            qualityGateBypassedLocal = true;
            const exactAct = Array.isArray(localCandidate?.exactActivated) ? localCandidate.exactActivated : [];
            const exactRev = Array.isArray(localCandidate?.exactRevivedIds) ? localCandidate.exactRevivedIds : [];
            const gatedReport = {
              ok: true,
              activated: exactAct,
              revivedIds: exactRev,
              revivedCount: exactRev.length,
              shiftedAway: [],
              indirectP2: exactAct.length ? (localCandidate?.indirectP2 || []) : [],
              indirectP3: exactAct.length ? (localCandidate?.indirectP3 || []) : [],
              excluded: localCandidate?.excluded || [],
              semanticUsed: false,
              semanticMs: 0,
              rationale: exactAct.length
                ? `Quality Gate (exact ref only): ${exactAct.length} exact hit(s)`
                : 'Quality Gate: fuzzy keyword auto-lift disabled without semantic AI judge',
            };
            setEphemeralRadarState(db, effectiveSessionUid, gatedReport);
            radarInfo = gatedReport;
          }
        }

        const liveMeta = readTranscriptLiveMeta(sessionUid, payload.transcriptPath || '');
        const curCheckpointSig = liveMeta.checkpointSig;
        const prevCheckpointSig = String(prev?.lastCheckpointSig || '');
        const checkpointAdvanced = Boolean(
          sessionUid && prevCheckpointSig && curCheckpointSig && curCheckpointSig !== prevCheckpointSig
          && (
            Number(curCheckpointSig.split('|')[0] || 0) > Number(prevCheckpointSig.split('|')[0] || 0)
            || (curCheckpointSig.split('|')[1] && curCheckpointSig.split('|')[1] !== prevCheckpointSig.split('|')[1])
          )
        );
        const periodicRefreshDue = Number(prev?.turnsSinceFullBaseline || 0) >= 25;
        const nextTurnCounter = Number(prev?.turnCounter || 0) + 1;

        // Post-/compact Smart Checkpoint Diff: avoid duplicating cards already in the fresh /compact summary,
        // and surface explicit freshness corrections for any outdated claim in the checkpoint!
        let checkpointDiff = null;
        const rawIsPostCompact = Boolean(payload.compacted || payload.isPostCompaction || checkpointAdvanced);
        const cpRadarRoute = resolveTaskEngineChain(cfg, 'radar');
        if (
          rawIsPostCompact
          && liveMeta.checkpointText
          && process.env.CROSSMEM_SKIP_SEMANTIC_RADAR !== '1'
          && cpRadarRoute.chain.includes('byok-gemini')
        ) {
          try {
            const cpRes = await diffCheckpointAgainstChronicle(db, cfg, {
              projectKey,
              sessionUid: effectiveSessionUid,
              checkpointText: liveMeta.checkpointText,
              timeoutMs: 1800,
            });
            if (cpRes?.ok && cpRes.usedDecision) checkpointDiff = cpRes;
          } catch {}
        }

        const sc = buildChronicleShowcase(db, cfg, {
          workspace: projectKey,
          sessionUid: effectiveSessionUid,
          hostSource: hookHost,
          preset: 'compact',
          stablePrefix: true,
          checkpointDiff,
        });
        const totalOpen = (sc.counts?.plane1 || 0) + (sc.counts?.plane2 || 0) + (sc.counts?.plane3 || 0) + (sc.counts?.handoffs || 0);
        const curPolicySig = String(sc.policySig || '');
        const prevPolicySig = String(prev?.policySig || '');
        const policyChanged = Boolean(sessionUid && prevPolicySig && curPolicySig && curPolicySig !== prevPolicySig);
        const isCompactionReset = Boolean(rawIsPostCompact || periodicRefreshDue || policyChanged);
        const prevHasToc = Boolean(sessionUid && prev && prev.tocMap && typeof prev.tocMap === 'object' && !Array.isArray(prev.tocMap) && Object.keys(prev.tocMap).length > 0);
        if (!sc.ok || (totalOpen === 0 && !prevHasToc && !policyChanged)) { emitHookEmpty(hookHost); return; }
        const hasBaseline = Boolean(!isCompactionReset && prevHasToc);
        if (totalOpen === 0 && !hasBaseline) {
          if (policyChanged) {
            recordHookTelemetry(event, { ...sc, rendered: '', approxTokens: 0 }, {
              digest: '',
              materialSig: '',
              queryHash,
              queryPreview: queryText,
              radarInfo,
              skippedUnchanged: false,
              injectedVersions: {},
              injectedMeta: {},
              tocMap: {},
              checkpointSig: curCheckpointSig,
              policySig: curPolicySig,
              clearSnapshot: true,
              deltaMode: false,
              qualityGateBypassedLocal,
              turnCounter: nextTurnCounter,
            });
          }
          emitHookEmpty(hookHost);
          return;
        }
        const digest = crypto.createHash('sha256').update(sc.rendered).digest('hex').slice(0, 16);
        const materialSig = computeMaterialSig(sc.rendered);

        let outRendered = sc.rendered;
        let outTokens = sc.approxTokens;
        let nextVers = sc.injectedVersions || {};
        let nextMeta = {};
        for (const [tid, hash] of Object.entries(nextVers)) {
          nextMeta[tid] = { hash, atContextTokens: liveMeta.liveContextTokens, atTurn: nextTurnCounter };
        }
        let nextToc = sc.tocMap || {};
        let isDelta = false;

        if (hasBaseline) {
          const delta = buildDeltaShowcase(sc, prev.injectedVersions || {}, prev.tocMap || {}, {
            injectedMeta: prev.injectedMeta || {},
            currentContextTokens: liveMeta.liveContextTokens,
            currentTurn: nextTurnCounter,
            writeInProgress,
            radarFocusIds: radarInfo?.semanticUsed ? (radarInfo.activated || []) : [],
          });
          if (delta.unchanged) {
            recordHookTelemetry(event, { ...sc, approxTokens: 0 }, {
              digest,
              materialSig,
              queryHash,
              queryPreview: queryText,
              radarInfo,
              checkpointSig: curCheckpointSig,
              policySig: curPolicySig,
              deltaMode: true,
              skippedUnchanged: true,
              qualityGateBypassedLocal,
              turnCounter: nextTurnCounter,
            });
            emitHookEmpty(hookHost);
            return;
          }
          outRendered = delta.rendered;
          outTokens = delta.approxTokens;
          nextVers = delta.injectedVersions;
          nextMeta = delta.injectedMeta || nextMeta;
          nextToc = delta.tocMap;
          isDelta = true;
        }

        const outObj = { ...sc, rendered: outRendered, approxTokens: outTokens };
        recordHookTelemetry(event, outObj, {
          digest,
          materialSig,
          queryHash,
          queryPreview: queryText,
          radarInfo,
          skippedUnchanged: false,
          injectedVersions: nextVers,
          injectedMeta: nextMeta,
          tocMap: nextToc,
          checkpointSig: curCheckpointSig,
          policySig: curPolicySig,
          deltaMode: isDelta,
          qualityGateBypassedLocal,
          checkpointDiffUsed: Boolean(checkpointDiff?.usedDecision),
          turnCounter: nextTurnCounter,
        });

        emitHookContext(event === 'UserPromptSubmit' ? 'UserPromptSubmit' : 'PreInvocation', outRendered);
        return;
      }

      if (event === 'Stop' || event === 'PostInvocation') {
        // Near-realtime non-blocking crystallization on IDE Stop hook:
        // Fire ONLY when the agent truly finished its reply (fullyIdle !== false & NO_TOOL_CALL),
        // immediately spawning a detached background worker (0 ms UI latency!) with a per-session write lock.
        if (event === 'Stop' && cfg.chronicle?.realtimeStopHook !== false) {
          const termReason = String(payload.terminationReason || '').trim();
          const isFinalReply = payload.fullyIdle !== false && (!termReason || termReason === 'NO_TOOL_CALL');
          let isSub = false;
          if (sessionUid) {
            try {
              const subRow = db.prepare('SELECT is_subagent FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
              if (subRow && Number(subRow.is_subagent) === 1) isSub = true;
            } catch {}
          }
          const hasStopCrystEngine = resolveTaskEngineChain(cfg, 'chronicle').chain.length > 0;
          if (
            isFinalReply
            && !isSub
            && sessionUid
            && hasStopCrystEngine
            && cfg.chronicle?.recordEnabled !== false
          ) {
            try {
              const child = spawn(
                process.execPath,
                ['--no-warnings', __filename, 'crystallize-turn', '--session', sessionUid, '--project', projectKey, '--source', hookHost],
                {
                  detached: true,
                  stdio: 'ignore',
                  windowsHide: true,
                  shell: false,
                  env: {
                    ...process.env,
                    CROSSMEM_INTERNAL_CALL: '1',
                    VITC_INTERNAL_CLI_CALL: '1',
                  },
                }
              );
              child.unref();
            } catch {}
          }
          emitHookEmpty(hookHost);
          return;
        }
        indexAllSources(db, cfg, { skipGit: true });
        if (resolveTaskEngineChain(cfg, 'chronicle').chain.length > 0 && cfg.chronicle?.recordEnabled !== false && projectKey && (payload.userText || payload.assistantText)) {
          await runAsyncCrystallizer(db, cfg, {
            projectKey,
            sessionUid,
            source: hookHost,
            prevAssistantText: String(payload.prevAssistantText || ''),
            userText: String(payload.userText || ''),
            assistantText: String(payload.assistantText || ''),
            turnIndex: Number(payload.turnIndex || 0),
          });
        }
        emitHookEmpty(hookHost);
      }
      return;
    }

    if (cmd === 'kb') {
      const sub = (args[1] && !args[1].startsWith('--') ? args[1] : 'list').toLowerCase();
      const rawDir = getFlag('--dir') || getFlag('--path') || (args[2] && !args[2].startsWith('--') ? args[2] : '');
      const projectKey = getFlag('--project') || getFlag('--workspace') || '';
      const dryRun = hasFlag('--dry-run');
      const force = hasFlag('--force');

      if (sub === 'list' || sub === 'status') {
        const configured = collectConfiguredKnowledgeDirs(cfg);
        const docRow = db.prepare("SELECT COUNT(*) AS docs, COALESCE(SUM(turn_count), 0) AS chunks FROM sessions WHERE source = 'knowledge'").get();
        console.log(JSON.stringify({
          ok: true,
          enabled: cfg?.knowledge?.enabled !== false,
          dirs: configured.map((e) => ({ dir: e.dir, projectKey: e.projectKey, exists: fs.existsSync(e.dir) })),
          mirrorEnabled: Boolean(cfg?.knowledge?.mirrorEnabled),
          mirrorDir: String(cfg?.knowledge?.mirrorDir || ''),
          indexedDocs: Number(docRow?.docs || 0),
          indexedChunks: Number(docRow?.chunks || 0),
        }, null, 2));
        return;
      }

      if (sub === 'add') {
        if (!rawDir) {
          console.error('Usage: crossmem kb add --dir <path/to/obsidian-or-docs> [--project <key>]');
          process.exitCode = 1;
          return;
        }
        const abs = path.resolve(rawDir);
        if (!fs.existsSync(abs)) {
          console.error(`Directory not found: ${abs}`);
          process.exitCode = 1;
          return;
        }
        const kb = (cfg.knowledge && typeof cfg.knowledge === 'object')
          ? structuredClone(cfg.knowledge)
          : { enabled: true, dirs: [], projectDirs: {}, mirrorEnabled: false, mirrorDir: '', projectMirrors: {} };
        const normEq = (x) => path.resolve(typeof x === 'string' ? x : x?.path || '').toLowerCase() === abs.toLowerCase();
        if (projectKey) {
          kb.projectDirs = kb.projectDirs && typeof kb.projectDirs === 'object' ? kb.projectDirs : {};
          const list = Array.isArray(kb.projectDirs[projectKey]) ? kb.projectDirs[projectKey] : [];
          if (!list.some(normEq)) kb.projectDirs[projectKey] = [...list, abs];
        } else {
          const list = Array.isArray(kb.dirs) ? kb.dirs : [];
          if (!list.some(normEq)) kb.dirs = [...list, abs];
        }
        const saved = dryRun ? cfg : patchConfig({ knowledge: kb });
        const stats = dryRun ? { dryRun: true } : indexKnowledgeDirs(db, saved, { dirs: [{ dir: abs, projectKey }], force, skipGit: hasFlag('--skip-git') });
        console.log(JSON.stringify({ ok: true, action: 'add', dryRun, dir: abs, projectKey, stats }, null, 2));
        return;
      }

      if (sub === 'remove' || sub === 'rm') {
        if (!rawDir) {
          console.error('Usage: crossmem kb remove --dir <path>');
          process.exitCode = 1;
          return;
        }
        const abs = path.resolve(rawDir);
        const kb = (cfg.knowledge && typeof cfg.knowledge === 'object') ? structuredClone(cfg.knowledge) : { dirs: [], projectDirs: {} };
        const normEq = (x) => path.resolve(typeof x === 'string' ? x : x?.path || '').toLowerCase() === abs.toLowerCase();
        kb.dirs = (Array.isArray(kb.dirs) ? kb.dirs : []).filter((d) => !normEq(d));
        if (kb.projectDirs && typeof kb.projectDirs === 'object') {
          for (const pk of Object.keys(kb.projectDirs)) {
            if (projectKey && pk !== projectKey) continue;
            kb.projectDirs[pk] = (Array.isArray(kb.projectDirs[pk]) ? kb.projectDirs[pk] : []).filter((d) => !normEq(d));
            if (!kb.projectDirs[pk].length) delete kb.projectDirs[pk];
          }
        }
        if (!dryRun) patchConfig({ knowledge: kb });
        console.log(JSON.stringify({ ok: true, action: 'remove', dryRun, dir: abs }, null, 2));
        return;
      }

      if (sub === 'index') {
        const stats = indexKnowledgeDirs(db, cfg, { force, skipGit: hasFlag('--skip-git') });
        console.log(JSON.stringify({ ok: true, action: 'index', stats }, null, 2));
        return;
      }

      if (sub === 'mirror') {
        const targetDir = getFlag('--target') || rawDir || cfg?.knowledge?.mirrorDir || '.crossmem-kb';
        const autoVal = getFlag('--auto', '').toLowerCase();
        if (!dryRun && (autoVal === 'on' || autoVal === 'off' || autoVal === 'true' || autoVal === 'false')) {
          const kb = (cfg.knowledge && typeof cfg.knowledge === 'object') ? structuredClone(cfg.knowledge) : {};
          kb.mirrorEnabled = autoVal === 'on' || autoVal === 'true';
          kb.mirrorDir = path.resolve(targetDir);
          cfg = patchConfig({ knowledge: kb });
        }
        const rep = mirrorChronicleToMarkdown(db, cfg, {
          projectKey,
          targetDir,
          includeArchived: !hasFlag('--active-only'),
          dryRun,
        });
        console.log(JSON.stringify(rep, null, 2));
        return;
      }

      console.error(`Unknown kb subcommand: ${sub}. Use add | remove | list | index | mirror.`);
      process.exitCode = 1;
      return;
    }

    if (cmd === 'import') {
      const from = (getFlag('--from') || (args[1] && !args[1].startsWith('--') ? args[1] : '')).toLowerCase();
      const targetPath = getFlag('--path') || getFlag('--dir') || '';
      const projectKey = getFlag('--project') || getFlag('--workspace') || '';
      const dryRun = hasFlag('--dry-run');
      if (from === 'claude-mem') {
        const rep = importFromClaudeMem(db, cfg, {
          path: targetPath,
          projectKey,
          asCards: !hasFlag('--no-cards'),
          dryRun,
        });
        console.log(JSON.stringify(rep, null, 2));
        if (!rep.ok) process.exitCode = 1;
        return;
      }
      if (from === 'markdown-dir' || from === 'obsidian' || from === 'markdown') {
        const rep = importFromMarkdownDir(db, cfg, {
          path: targetPath,
          projectKey,
          asCards: hasFlag('--as-cards'),
          register: !hasFlag('--no-register'),
          dryRun,
          force: hasFlag('--force'),
          skipGit: hasFlag('--skip-git'),
        });
        console.log(JSON.stringify(rep, null, 2));
        if (!rep.ok) process.exitCode = 1;
        return;
      }
      console.error('Usage: crossmem import --from <claude-mem|markdown-dir> [--path <file|dir>] [--project <key>] [--as-cards] [--dry-run]');
      process.exitCode = 1;
      return;
    }

    console.error(`Unknown command: ${cmd}. Run "crossmem --help".`);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
