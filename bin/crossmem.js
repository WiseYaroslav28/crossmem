#!/usr/bin/env node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOOK_PLAN, buildChronicleShowcase, buildDeltaShowcase, buildLocalPreTurnRadar, makeDeterministicHandoffId,
  sanitizePromptTags, setEphemeralRadarState } from '../src/chronicle.js';
import { applyConsolidationPlan, planDeepConsolidation, recordConsolidationRun, runChronicleConsolidation, undoChronicleConsolidation } from '../src/chronicle_sleep.js';
import { userMessageContent } from '../src/chronicle_input.js';
import { decomposeQueryClauses, hasRetrievalSubject, radarInputHash, rankLocalFallback, requestedPlan } from '../src/radar_retrieval.js';
import { radarHosts, indexedMultiQuery } from '../src/card_vectors.js';
import { resolveProjectKey } from '../src/project_key.js';
import { extractSmartCompactPlan, prepareCompactDigest } from '../src/compact.js';
import { discoverSourceLocations, getPaths, loadConfig, patchConfig, patchIdeProfile, resolveChronicleMemoryPolicy, resolveEffectiveConfig } from '../src/config.js';
import { drainStops, enqueueStop } from '../src/chronicle_turns.js';
import { normalizeIdeId } from '../src/ide_registry.js';
import { getDatabaseStats, openDatabase } from '../src/db.js';
import { importFromClaudeMem, importFromMarkdownDir } from '../src/importer.js';
import { collectConfiguredKnowledgeDirs, indexKnowledgeDirs, mirrorChronicleToMarkdown } from '../src/knowledge.js';
import { CROSSMEM_VERSION, startStdioMcpServer } from '../src/mcp_server.js';
import { enrichPendingMedia, getMediaStats, scanMediaSources } from '../src/media_indexer.js';
import { indexAllSources } from '../src/parsers/index.js';
import { getLinkedProjectGroupKeys, loadCodexNativeProjects, normalizeFsPathSafe } from '../src/projects.js';
import { lookupAntigravityLiveSessionMeta, lookupAntigravitySideParent } from '../src/parsers/antigravity.js';
import { stopHotCliBroker } from '../src/cli_pool.js';
import { classifyTurnRetrievalNeedsWithDecisions, detectProactiveContradictions, diffCheckpointAgainstChronicle, getProviderStatus, importKeysFromToolkit, refinePreTurnRadarWithDecisions, resolveTaskEngineChain, runPreTurnRadar } from '../src/providers.js';
import { searchMemory } from '../src/search.js';
import { configureDesktopApps, detectDesktopApps, installCodexPlusPlusExtension, uninstallCrossmemIntegrations } from '../src/setup.js';
import {
  acquireCodexLaunchLock,
  activateCodexDesktopWindow,
  createCodexDesktopShortcut,
  DEFAULT_CODEX_CDP_PORT,
  kickOffCodexDesktopWindow,
  launchCodexWithTopbar,
  maybeCreateCodexShortcutIfDetected,
  probeCodexCdp,
  readCodexBridgeOwner,
} from '../src/codex_launcher.js';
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
import { recordAntigravityStatusLineSample } from '../src/model_metadata.js';
import { DEFAULT_WEBUI_PORT } from '../src/webui.js';
import { DEFAULT_HUD_PORT, getHudStatus, spawnWindowsHudCompanion, startHudServer, stopHudInstance } from '../src/hud.js';
import { resolveActiveCoreDaemonPort, resolveUserPorts } from '../src/user_ports.js';
import { buildAgentContextBudgetHint, collectDetectedIdeKeys, getOsChannelKey, isAgyBundledInstall, readSessionContextUsage, recordReleaseChannelMarkers } from '../src/updater.js';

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
  // Start before loading the profile and opening SQLite. Monotonic elapsed
  // time includes both, but excludes host dispatch and model latency.
  const hookStart = cmd === 'hook' ? { ts: Date.now(), clock: performance.now() } : null;
  // Default (no subcommand, `serve`, or `mcp`): stdio MCP server for AntiGravity, Codex, Claude Desktop, OpenCode
  if (!cmd || cmd === 'serve' || cmd === 'mcp') {
    await startStdioMcpServer();
    return;
  }

  if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
    console.log(`crossmem v${CROSSMEM_VERSION}`);
    return;
  }

  if (cmd === 'agy-statusline') {
    const raw = await readStdinText();
    const res = recordAntigravityStatusLineSample(raw);
    if (hasFlag('--json')) {
      console.log(JSON.stringify(res));
    } else if (hasFlag('--print') && res.ok) {
      let pctStr = '';
      try {
        const p = JSON.parse(raw);
        if (Number.isFinite(Number(p?.context_window?.used_percentage))) {
          pctStr = ` ${Math.round(Number(p.context_window.used_percentage))}%`;
        }
      } catch {}
      console.log(`ctx${pctStr} (${Math.round(res.contextWindow / 1000)}k)`);
    }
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
  crossmem [serve|mcp]             Start stdio MCP server (9 tools incl. interactive UI)
  crossmem index [--force] [--sources agy,codex,claude,opencode,kiro,knowledge] [--skip-git]
  crossmem search "<query>" [--sources codex,claude,knowledge] [--scope all|project] [--workspace <name>] [--limit 8]
  crossmem showcase [--workspace <name>] [--preset compact|balanced|deep]
  crossmem kb <add|remove|list|index|mirror> [--dir <path>] [--project <key>] [--target <dir>] [--auto on|off] [--dry-run]
  crossmem import --from <claude-mem|markdown-dir> [--path <file|dir>] [--project <key>] [--as-cards] [--no-register] [--dry-run]
  crossmem config [--overlay on|off] [--ide codex|opencode|agy|claude|kiro|all] [--show]
  crossmem compact-prep [--session <uid>] [--workspace <name>] [--full] [--no-media-enrich] [--offline] [--json]
  crossmem media <scan|enrich|stats> [--sources agy,codex,claude,opencode,kiro] [--limit 10] [--since 7d] [--kinds image,pdf,audio] [--dry-run]
  crossmem ui [--port 39229]       Start unified CrossMem Core Daemon + Web UI on 127.0.0.1
  crossmem wizard [--port 39229] [--if-fresh] [--no-open]   Open the interactive 5-step Setup Wizard (works without IDE widgets)
  crossmem chat-settings [--session <uid>] [--port 39229] [--no-open]   Open per-chat memory settings in browser
  crossmem daemon [start|run|status|stop] [--port 39229]  Manage single shared CrossMem Core Daemon
  crossmem launch <codex|opencode> [--port 39235|39236] [--restart] [--attach-only] [--standalone]  Zero-Patch 1-in-1 CrossMem Topbar
  crossmem shortcut <codex|opencode> [--port 39235|39236] [--dry-run]  Create Desktop/Start Menu shortcut "(CrossMem)"
  crossmem hud [on|off|status] [--pin] [--terminals] [--port 39230]   Floating Overlay HUD for Codex / Claude
  crossmem import-keys --from <path/to/byok-secrets.json> [--dry-run]
  crossmem status                  Show DB stats, detected Desktop apps & provider status
  crossmem setup [--dry-run] [--npx] [--no-patch] [--no-overlay] [--targets antigravity,codex,claude,opencode,kiro] [--codexpp]
  crossmem uninstall [--target <codex|claude|antigravity|opencode|kiro> | --all] [--dry-run]   Cleanly remove CrossMem from one IDE or all IDEs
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

  if (cmd === 'port' || cmd === 'ports') {
    const info = resolveUserPorts();
    const activeCorePort = resolveActiveCoreDaemonPort();
    if (cmd === 'port' && !hasFlag('--json')) {
      console.log(String(activeCorePort));
      return;
    }
    console.log(JSON.stringify({ ...info, activeCorePort }, null, 2));
    return;
  }

  if (cmd === 'uninstall') {
    const dryRun = hasFlag('--dry-run');
    const wantAll = hasFlag('--all');
    const rawTarget = getFlag('--target') || getFlag('--targets') || '';
    const targets = wantAll ? ['all'] : (rawTarget ? rawTarget.split(',').map((s) => s.trim()).filter(Boolean) : []);
    const res = uninstallCrossmemIntegrations({ dryRun, targets });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === 'wizard' || cmd === 'chat-settings') {
    const rawPortFlag = getFlag('--port', '');
    const port = rawPortFlag ? Number(rawPortFlag) : resolveActiveCoreDaemonPort();
    const noOpen = hasFlag('--no-open') || process.env.CROSSMEM_NO_OPEN === '1' || Boolean(process.env.CI);
    const ifFresh = hasFlag('--if-fresh');
    let wizardTarget = normalizeIdeId(getFlag('--source', ''));
    if (cmd === 'wizard' && ifFresh) {
      const detected = wizardTarget ? [] : Object.entries(detectDesktopApps(cfg)).filter(([,info]) => info.detected);
      const candidates = wizardTarget ? [wizardTarget] : detected.filter(([,info]) => !info.beta)
        .map(([app]) => normalizeIdeId(app)).filter(Boolean);
      if (!candidates.length && detected.length) {
        console.log(JSON.stringify({ok:true, view:'wizard', skipped:true, opened:false, reason:'beta-only'}));
        return;
      }
      const setup = ide => cfg.profiles?.[ide]?.ui || {};
      wizardTarget = candidates.find(ide => !setup(ide).wizardCompleted && !setup(ide).wizardDeferred) || '';
      const previous = candidates.length ? candidates.map(setup) : [cfg.ui || {}];
      if (!wizardTarget && previous.every(ui => ui.wizardCompleted || ui.wizardDeferred)) {
        console.log(JSON.stringify({
          ok: true,
          view: 'wizard',
          skipped: true,
          opened: false,
          reason: previous.some(ui => ui.wizardDeferred) ? 'deferred' : 'already-completed',
        }, null, 2));
        return;
      }
    }
    const sessionUid = getFlag('--session') || getFlag('--session-uid') || '';
    const ensured = await ensureCoreDaemonRunning({ port, ...(host ? { host } : {}), binScript: path.resolve(__filename) });
    const actualPort = ensured.port || port;
    const qs = new URLSearchParams({ view: cmd });
    if (cmd === 'wizard' && wizardTarget) qs.set('host', wizardTarget);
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
    const rawPortFlag = getFlag('--port', '');
    const port = rawPortFlag ? Number(rawPortFlag) : resolveActiveCoreDaemonPort();
    const host = getFlag('--host', '');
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
          ...(rawPortFlag ? { port } : {}),
          ...(host ? { host } : {}),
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
        try {
          const { home } = getPaths();
          fs.mkdirSync(home, { recursive: true });
          const cleanMsg = String(err?.message || err).replace(/[\r\n]+/g, ' ').slice(0, 300);
          fs.appendFileSync(path.join(home, 'daemon.log'), `[${new Date().toISOString()}] [CoreDaemon] Startup error on port ${port}: ${cleanMsg}\n`, 'utf8');
        } catch {}
        throw err;
      }
    }
    const ensured = await ensureCoreDaemonRunning({ port, ...(host ? { host } : {}), binScript: path.resolve(__filename) });
    console.log(JSON.stringify(ensured, null, 2));
    if (!ensured.ok) process.exitCode = 1;
    return;
  }

  if (cmd === 'opencode') {
    const sub = (args[1] || 'status').toLowerCase();
    const restart = hasFlag('--restart');
    const force = hasFlag('--force');
    const rawDaemonPort = getFlag('--daemon-port', '');
    const daemonPort = rawDaemonPort ? Number(rawDaemonPort) : resolveActiveCoreDaemonPort();
    if (sub === 'patch') {
      const daemon = await ensureCoreDaemonRunning({ ...(rawDaemonPort ? { port: daemonPort } : {}), binScript: path.resolve(__filename) });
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
    const rawDaemonPort = getFlag('--daemon-port', '');
    const daemonPort = rawDaemonPort ? Number(rawDaemonPort) : resolveActiveCoreDaemonPort();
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

    // Serialize rapid shortcut clicks for the same Codex CDP port so a second
    // click never kills a just-spawned Codex window or attaches a duplicate bridge.
    const launchLock = acquireCodexLaunchLock(port);
    if (!launchLock.acquired) {
      console.log(JSON.stringify({ ok: true, target, port, alreadyLaunching: true, ownerPid: launchLock.ownerPid }, null, 2));
      return;
    }

    let keepRunningStandalone = false;
    let standaloneRes = null;
    try {
      // Unified single-daemon mode (default):
      // Kick off Desktop window IMMEDIATELY in parallel with Core Daemon warm-up
      // so the user sees the app open at native speed while CrossMem attaches in the background!
      if (!standalone) {
        const kickPromise = attachOnly
          ? Promise.resolve({ ok: true, attachOnly: true })
          : kickOffCodexDesktopWindow({ port, restart }).catch(() => ({ ok: false }));
        const daemonPromise = ensureCoreDaemonRunning({ port: daemonPort, binScript: path.resolve(__filename) });
        const [kickRes, daemon] = await Promise.all([kickPromise, daemonPromise]);
        if (daemon.ok) {
          const activeDaemonPort = daemon.port || daemonPort;
          const endpoint = attachOnly ? '/api/codex/attach' : '/api/codex/launch';
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 55_000);
          try {
            const r = await fetch(`http://127.0.0.1:${activeDaemonPort}${endpoint}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                port,
                restart: (kickRes?.launched || kickRes?.alreadyRunningCdp) ? false : restart,
                attachOnly,
                launchedByClient: Boolean(kickRes?.launched || kickRes?.alreadyRunningCdp),
              }),
              signal: ctrl.signal,
            });
            clearTimeout(t);
            const payload = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
            console.log(JSON.stringify({ ...payload, target, managedBy: 'crossmem-core-daemon', daemonPort: activeDaemonPort }, null, 2));
            if (!payload.ok) process.exitCode = 1;
            return;
          } catch (err) {
            clearTimeout(t);
            console.error(`[CrossMem] Daemon delegation fallback: ${err?.message || err}`);
            // Never spawn a duplicate standalone bridge if Core Daemon is already
            // attached (or still attaching) to this Codex CDP port!
            const pollDeadline = Date.now() + 12_000;
            while (Date.now() < pollDeadline) {
              const owner = readCodexBridgeOwner(port);
              if (owner && owner.pid !== process.pid) {
                console.log(JSON.stringify({
                  ok: true,
                  target,
                  port,
                  alreadyAttached: true,
                  ownerPid: owner.pid,
                  managedBy: 'crossmem-core-daemon',
                  daemonPort: activeDaemonPort,
                }, null, 2));
                return;
              }
              try {
                const stCtrl = new AbortController();
                const stTimer = setTimeout(() => stCtrl.abort(), 3000);
                let st = null;
                try {
                  const sr = await fetch(`http://127.0.0.1:${activeDaemonPort}/api/codex/status`, { signal: stCtrl.signal });
                  if (sr.ok) st = await sr.json().catch(() => null);
                } finally {
                  clearTimeout(stTimer);
                }
                if (st?.attached && (!st.port || Number(st.port) === port)) {
                  console.log(JSON.stringify({
                    ok: true,
                    target,
                    port,
                    alreadyAttached: true,
                    managedBy: 'crossmem-core-daemon',
                    daemonPort: activeDaemonPort,
                  }, null, 2));
                  return;
                }
                if (st?.attaching) {
                  await new Promise((r) => setTimeout(r, 500));
                  continue;
                }
              } catch {}
              break;
            }
          }
        }
      }

      const existingOwner = readCodexBridgeOwner(port);
      if (existingOwner && existingOwner.pid !== process.pid) {
        console.log(JSON.stringify({ ok: true, target, port, alreadyAttached: true, ownerPid: existingOwner.pid }, null, 2));
        return;
      }

      const res = await launchCodexWithTopbar({
        port,
        restart,
        attachOnly,
        bridgeOwner: 'standalone',
        exitWhenClosed: true,
        log: (m) => console.error(m),
        onExit: () => process.exit(0),
      });
      if (res?.alreadyAttachedExternal) {
        console.log(JSON.stringify({ ok: true, target, port, alreadyAttached: true, ownerPid: res.ownerPid }, null, 2));
        return;
      }
      if (!res.ok) {
        console.log(JSON.stringify(res, null, 2));
        process.exitCode = 1;
        return;
      }
      standaloneRes = res;
      keepRunningStandalone = true;
    } finally {
      launchLock.release();
    }

    if (keepRunningStandalone && standaloneRes) {
      console.log(JSON.stringify({ ok: true, target, port: standaloneRes.port, status: 'attached', managedBy: 'standalone' }, null, 2));
      process.on('SIGINT', () => { standaloneRes.stop?.(); process.exit(0); });
      process.on('SIGTERM', () => { standaloneRes.stop?.(); process.exit(0); });
      // Keep bridge alive until Desktop app exits
      await new Promise(() => {});
    }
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
    const rawPortFlag = getFlag('--port', '');
    const port = rawPortFlag ? Number(rawPortFlag) : resolveActiveCoreDaemonPort();
    const existing = await getCoreDaemonStatus(port);
    if (existing.running) {
      console.log(`CrossMem Core Daemon + Web UI is already running at http://127.0.0.1:${port} (PID ${existing.pid})`);
      return;
    }
    const started = await startCrossmemCoreDaemon({
      ...(rawPortFlag ? { port } : {}),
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

    if (cmd === 'sleep' || cmd === 'consolidate') {
      const dryRun = hasFlag('--dry-run');
      const deep = hasFlag('--deep');
      const undoId = getFlag('--undo');
      const project = getFlag('--project') || getFlag('--workspace') || '';
      const staleHours = getFlag('--stale-hours') ? Number(getFlag('--stale-hours')) : undefined;
      if (undoId) {
        const res = undoChronicleConsolidation(db, undoId);
        console.log(JSON.stringify(res, null, 2));
        return;
      }
      if (deep) {
        const full = hasFlag('--full');
        const plan = await planDeepConsolidation(db, cfg, { projectKey: project, deep: true, full, staleHandoffHours: staleHours });
        if (dryRun) {
          console.log(JSON.stringify(plan, null, 2));
          return;
        }
        const applied = applyConsolidationPlan(db, cfg, { actions: plan.actions });
        if (applied.appliedCount > 0) recordConsolidationRun(getPaths().locksDir, { ...applied, auditedTopicIds: plan.auditedTopicIds, stats: plan.stats }, { deep: true });
        console.log(JSON.stringify({ ...applied, mode: plan.mode, llmModel: plan.llmModel, coverage: plan.coverage, missingFiles: plan.missingFiles }, null, 2));
        return;
      }
      const report = runChronicleConsolidation(db, cfg, {
        projectKey: project,
        dryRun,
        staleHandoffHours: staleHours,
      });
      if (!dryRun) recordConsolidationRun(getPaths().locksDir, report);
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (cmd === 'status') {
      const daemon = await getCoreDaemonStatus(resolveActiveCoreDaemonPort());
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
      const source = normalizeIdeId(getFlag('--source', 'agy'));
      if (!source || !sessionUid.startsWith(source + ':')) return;
      const own = resolveEffectiveConfig(cfg, source);
      if (own.chronicle?.recordEnabled === false || !resolveTaskEngineChain(own, 'chronicle').chain.length) return;
      if (!hasFlag('--drain')) enqueueStop(db, sessionUid, source);
      await drainStops(db, own, { sessionUid, source,
        index: () => indexAllSources(db, own, { sources: [source], skipGit: true }) });
      return;
    }

    if (cmd === 'hook') {
      const explicitSource = normalizeIdeId(getFlag('--source', '') || (hasFlag('--claude') ? 'claude' : ''));
      const rawEvent = getFlag('--event', 'PreInvocation');
      const triggerFlag = String(getFlag('--trigger', '') || '').trim().toLowerCase();
      const event = rawEvent === 'PromptSubmit'
        ? 'UserPromptSubmit'
        : (rawEvent === 'AgentStop' ? 'Stop' : rawEvent);

      const elapsed = since => Math.max(0, Math.round(performance.now() - since));
      const hookTiming = { startedAt: hookStart.ts, waitingMs: 0, radarMs: 0, semanticMs: 0 };
      const emitHookEmpty = (host, reason = '') => {
        if (host === 'kiro') return;
        // A missing receipt can mean the hook never ran or there was nothing
        // to send. Record timing and a safe turn ID, never prompt, path or chat ID.
        if (host === 'codex' && reason) {
          try {
            const dir = getPaths().locksDir;
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'codex-hook-empty.json'),
              JSON.stringify({ ts: Date.now(), event, reason, ...hookTiming,
                durationMs: elapsed(hookStart.clock) }), { mode: 0o600 });
          } catch {}
        }
        console.log('{}');
      };
      if (process.env.CROSSMEM_INTERNAL_CALL === '1') {
        emitHookEmpty(explicitSource || 'agy');
        return;
      }
      const rawIn = await readStdinText();
      let payload = {};
      if (rawIn.trim()) {
        try { payload = JSON.parse(rawIn.trim()); } catch {}
      }
      if (!payload || typeof payload !== 'object') payload = {};
      for (const sub of [
        payload.common,
        payload.preInvocationHookArgs,
        payload.pre_invocation_hook_args,
        payload.postInvocationHookArgs,
        payload.post_invocation_hook_args,
        payload.stopHookArgs,
        payload.stop_hook_args,
        payload.sessionStartHookArgs,
        payload.session_start_hook_args,
      ]) {
        if (!sub || typeof sub !== 'object' || Array.isArray(sub)) continue;
        for (const [k, v] of Object.entries(sub)) {
          if (v !== undefined && payload[k] === undefined) payload[k] = v;
        }
      }
      if (payload.workspacePaths === undefined && Array.isArray(payload.workspace_paths)) payload.workspacePaths = payload.workspace_paths;
      if (payload.transcriptPath === undefined && payload.transcript_path !== undefined) payload.transcriptPath = payload.transcript_path;
      if (payload.lastUserInput === undefined && payload.last_user_input !== undefined) payload.lastUserInput = payload.last_user_input;
      if (payload.invocationNum === undefined && payload.invocation_num !== undefined) payload.invocationNum = payload.invocation_num;
      if (payload.terminationReason === undefined && payload.termination_reason !== undefined) payload.terminationReason = payload.termination_reason;
      if (payload.fullyIdle === undefined && payload.fully_idle !== undefined) payload.fullyIdle = payload.fully_idle;
      if (explicitSource === 'codex' && typeof payload.turn_id === 'string'
          && /^[A-Za-z0-9_-]{1,128}$/.test(payload.turn_id)) {
        hookTiming.turnId = payload.turn_id;
      }
      const payloadIdeSource = normalizeIdeId(payload.source || '');
      const rawConversationId = String(
        payload.conversationId
        || payload.conversation_id
        || payload.sessionUid
        || payload.session_id
        || payload.sessionId
        || payload.thread_id
        || payload.threadId
        || ''
      ).trim();
      // The local desktop route and the native session id identify the same thread.
      const convId = explicitSource === 'codex' ? rawConversationId.replace(/^local:/, '') : rawConversationId;
      const convPrefixIde = convId.includes(':') ? normalizeIdeId(convId.split(':')[0]) : '';
      if (explicitSource === 'codex' && (!convId || (convId.includes(':') && convPrefixIde !== 'codex'))) {
        emitHookEmpty(explicitSource, 'unknown_chat');
        return;
      }
      const hookHost = convPrefixIde
        || explicitSource
        || payloadIdeSource
        || (Boolean(payload.hook_event_name) ? 'claude' : '')
        || 'agy';
      const sessionUid = convId && !convId.includes(':') ? `${hookHost}:${convId}` : convId;
      const promptId = String(payload.message_id || payload.messageId || payload.turn_id || payload.turnId || '').trim();
      const promptIdHash = promptId ? crypto.createHash('sha256').update(promptId).digest('hex') : '';
      const isCompactTrigger = Boolean(
        event === 'PostCompact'
        || triggerFlag === 'compact'
        || String(payload.source || '').trim().toLowerCase() === 'compact'
        || String(payload.trigger || '').trim().toLowerCase() === 'compact'
      );
      cfg = resolveEffectiveConfig(cfg, hookHost);
      const injectMode = String(cfg.chronicle?.injectMode || 'on_demand');
      if (event === 'CompactCheckpoint') {
        // OpenCode asks for the approved source document while compacting.
        // This is not a prompt or a new baseline: do not consume the radar,
        // emit unrelated project cards, or advance delta delivery receipts.
        const none = () => emitHookEmpty('opencode');
        if (explicitSource !== 'opencode' || hookHost !== explicitSource || payloadIdeSource !== explicitSource ||
            !['every_turn', 'session_start'].includes(injectMode) || !cfg.enabledSources?.includes('opencode') ||
            sessionUid !== payload.conversation_id || !/^opencode:[^:\s]+$/u.test(sessionUid)) return none();
        const { cwd, workspace } = payload;
        if (typeof cwd !== 'string' || typeof workspace !== 'string' || !path.isAbsolute(cwd) ||
            !path.isAbsolute(workspace) || path.relative(cwd, workspace)) return none();
        const sr = db.prepare(`SELECT project_key, cwd FROM sessions
          WHERE session_uid=? AND source=? AND native_id=? AND COALESCE(is_subagent,0)=0`)
          .get(sessionUid, hookHost, sessionUid.slice('opencode:'.length));
        if (!sr?.project_key || (payload.projectKey && payload.projectKey !== sr.project_key)) return none();
        // Use the recorded session root when available (manual project
        // assignments are supported), never a neighbouring linked workspace.
        if (sr.cwd ? path.relative(sr.cwd, cwd)
          : resolveProjectKey(cwd, { skipGit: true }).projectKey !== sr.project_key &&
            resolveProjectKey(cwd).projectKey !== sr.project_key) return none();
        const policy = resolveChronicleMemoryPolicy(cfg, { projectKey: sr.project_key, sessionUid, hostSource: hookHost });
        const scope = policy.isChatIsolated ? sessionUid : '';
        const id = makeDeterministicHandoffId(scope ? 'isolated:' + sessionUid : sessionUid);
        const saved = db.prepare(`SELECT layer3_json FROM chronicle_topics
          WHERE topic_id=? AND project_key=? AND kind='handoff' AND state='foreground_active'
            AND last_session_uid=? AND last_source=? AND scope_session_uid=?`)
          .get(id, sr.project_key, sessionUid, hookHost, scope);
        let draft;
        try { draft = JSON.parse(saved?.layer3_json || '{}'); } catch { return none(); }
        if (draft?.checkpoint !== true || typeof draft.fullText !== 'string' || !draft.fullText.trim()) return none();
        const approved = typeof draft.compactPrompt === 'string' && draft.compactPrompt.trim()
          ? draft.compactPrompt
          : (typeof draft.compactText === 'string' && draft.compactText.trim() ? draft.compactText : draft.fullText);
        const additionalContext = sanitizePromptTags(approved);
        console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext } }));
        return;
      }
      // Kiro IDE command hooks can have only USER_PROMPT. They run in
      // the project root. CLI V3 provides cwd and session_id on stdin.
      const wsPath = (Array.isArray(payload.workspacePaths) && payload.workspacePaths[0])
        ? String(payload.workspacePaths[0])
        : String(payload.projectKey || payload.workspace || payload.cwd || '').trim()
          || (hookHost === 'kiro' ? process.cwd() : '');
      let projectKey = '';
      let isChildManuallyLocked = false;
      let isKnownSubagent = false;
      if (sessionUid) {
        const sr = db.prepare('SELECT project_key, manual_project_lock, parent_session_uid, COALESCE(is_subagent, 0) AS is_subagent FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
        isChildManuallyLocked = Number(sr?.manual_project_lock || 0) === 1;
        if (Number(sr?.is_subagent || 0) === 1) isKnownSubagent = true;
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
      // Claude Code subagent transcripts use `agent-<hash>` session IDs even on Turn 1 before indexing.
      if (hookHost === 'claude' && /^agent[-_]/i.test(convId)) {
        isKnownSubagent = true;
      }
      // Detect unindexed AntiGravity subagents and native project_id on Turn 1 directly from conversation_summaries.db
      if (hookHost === 'agy' && convId && (!projectKey || !isKnownSubagent)) {
        try {
          const agyLoc = discoverSourceLocations(cfg).agy;
          const liveMeta = lookupAntigravityLiveSessionMeta(convId, agyLoc?.summariesDb);
          if (liveMeta?.isSubagent) isKnownSubagent = true;
          if (!projectKey && !isChildManuallyLocked && liveMeta?.projectId) {
            const agyKey = `agy:${liveMeta.projectId}`;
            const hit = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(agyKey);
            if (hit?.project_key) projectKey = hit.project_key;
          }
        } catch {}
      }
      // First turn can arrive before the indexer knows the thread. Use the
      // same native assignment as the Codex parser before falling back to cwd.
      if (!projectKey && hookHost === 'codex' && sessionUid) {
        const id = sessionUid.slice('codex:'.length);
        const home = discoverSourceLocations(cfg).codex?.home;
        const native = loadCodexNativeProjects({ codexHomes: home ? [home] : undefined, cfg, skipGit: true });
        const assigned = native.threadToProject.get(id);
        if (assigned) projectKey = native.projects.get(assigned)?.projectKey || '';
        else if (native.projectlessThreads.has(id)) projectKey = 'global-unassigned';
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
      if (hookHost === 'agy' && !projectKey && rawNativeProjId && rawNativeProjId !== 'outside-of-project') {
        const agyKey = rawNativeProjId.startsWith('agy:') ? rawNativeProjId : `agy:${rawNativeProjId}`;
        const hit = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(agyKey);
        if (hit?.project_key) projectKey = hit.project_key;
      }
      if (!projectKey && wsPath) {
        if (hookHost === 'agy') {
          try {
            const normWs = normalizeFsPathSafe(wsPath);
            if (normWs) {
              const agyMatches = db.prepare(`SELECT project_key FROM projects
                WHERE (native_source = 'agy' OR project_key LIKE 'agy:%') AND COALESCE(isolated, 0) = 0
                  AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(canonical_paths_json) THEN canonical_paths_json ELSE '[]' END)
                    WHERE LOWER(value) = LOWER(?))`).all(normWs);
              if (agyMatches.length === 1) projectKey = agyMatches[0].project_key;
            }
          } catch {}
        }
        if (!projectKey) {
          try {
            projectKey = resolveProjectKey(wsPath).projectKey;
          } catch {
            projectKey = resolveProjectKey(wsPath, { skipGit: true }).projectKey;
          }
        }
      }
      if (!projectKey && sessionUid) {
        const sr = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
        projectKey = sr?.project_key || 'global-unassigned';
      }
      if (!projectKey) projectKey = 'global-unassigned';

      const emitAgyInject = (msg) => {
        if (!msg) { console.log('{}'); return; }
        // SessionStart rejects unknown protobuf fields, including the
        // optional PreInvocation-only terminationBehavior control.
        console.log(JSON.stringify({
          injectSteps: [{ systemMessage: { systemMessage: msg } }],
        }));
      };

      const emitHookContext = async (hookEventName, msg) => {
        if (!msg) { emitHookEmpty(hookHost); return; }
        try {
          const { recordUsageEvent } = await import('../src/usage_value.js');
          recordUsageEvent(db, 'hook_inject');
        } catch {}
        if (hookHost === 'kiro') {
          process.stdout.write(`${msg}\n`);
          return;
        }
        if (hookHost === 'codex') {
          // The receipt records what we wrote to the host pipe, not merely a preview.
          const output = JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: msg } });
          return new Promise((resolve, reject) => {
            process.stdout.write(output + '\n', error => error ? reject(error) : resolve());
          });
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
          // An unchanged check is not a zero-token delivery. Keep the previous
          // successful write independently of the current radar observation.
          const lastDelivery = skipped
            ? prevMeta.lastDelivery || (!prevMeta.skippedUnchanged && prevMeta.approxTokens > 0
              ? { event: prevMeta.event, ts: prevMeta.ts, approxTokens: prevMeta.approxTokens } : null)
            : null;
          const telemetryMeta = {
            ...(lastDelivery ? { lastDelivery } : {}),
            // Preserve the LAST ACTUALLY INJECTED digest/materialSig when skipping unchanged delta turns
            digest: skipped ? String(prevMeta.digest || '') : (optsMeta.digest !== undefined ? String(optsMeta.digest) : String(prevMeta.digest || '')),
            lastQueryHash: optsMeta.queryHash || String(prevMeta.lastQueryHash || ''),
            ts: skipped ? Number(prevMeta.ts || nowMs) : nowMs,
            lastCheckedTs: nowMs,
            ...(hookHost === 'codex' ? { transportVersion: 3 } : {}),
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
            activated: Array.isArray(rInfo?.activated) ? rInfo.activated : [],
            revivedIds: Array.isArray(rInfo?.revivedIds) ? rInfo.revivedIds : [],
            excluded: Array.isArray(rInfo?.excluded) ? rInfo.excluded : [],
            semanticUsed: Boolean(rInfo?.semanticUsed),
            evaluatedCount: Number(rInfo?.evaluatedCount || 0),
            localEvaluatedCount: Number(rInfo?.localEvaluatedCount || 0),
            selectionMethod: rInfo?.selectionMethod || (rInfo?.semanticUsed ? 'semantic' : ''),
            ...(sessionUid && rInfo && {
              promptIdHash, radarSignature: rInfo.radarSignature,
              indirectP2: rInfo.indirectP2 || [], indirectP3: rInfo.indirectP3 || [],
            }),
            fallbackReason: rInfo?.fallbackReason || '',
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
            lastBudgetBand: optsMeta.contextBudgetBand !== undefined ? Number(optsMeta.contextBudgetBand) : Number(prevMeta.lastBudgetBand || 0),
            afterStop: false,
            lastUserMark: optsMeta.userMark ? String(optsMeta.userMark) : String(prevMeta.lastUserMark || ''),
          };
          const missing = new Set(scObj?.coverage?.omitted || []);
          const related = [...(scObj?._deltaSource?.plane2 || []), ...(scObj?._deltaSource?.plane3 || [])]
            .filter(x => x.revived && x.revived !== 'INDIRECT_TOUCH' && !missing.has(x.card.topicId))
            .map(x => x.card.topicId);
          // Store delta baseline maps ONLY on session-scoped entries; NEVER mirror isolated chats onto projectKey/_latest!
          if (stateKey) {
            hs[stateKey] = sessionUid
              ? {
                  ...telemetryMeta,
                  related: skipped ? (prevMeta.related || []) : related,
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
          const snap = skipped
            ? { ...prevSnap, lastCheckedTs: nowMs, skippedUnchanged: true,
                ...(hookHost === 'codex' ? { lastCheck: { event, ...hookTiming, ts: nowMs,
                  reason: 'skip-unchanged', durationMs: elapsed(hookStart.clock) } } : {}) }
            : { ...telemetryMeta, rendered: clearEmpty ? '' : String(scObj?.rendered || '') };
          if (!skipped && !clearEmpty && scObj?.coverage) snap.coverage = scObj.coverage;
          if (!skipped && !clearEmpty && snap.rendered.includes('### Earlier plan from this chat (historical, verify current status)'))
            snap.planIncluded = true;
          // digest above identifies the whole showcase even during a delta.
          // Fingerprint only the exact additionalContext written to stdout.
          if (hookHost === 'codex' && !skipped && snap.rendered) {
            Object.assign(snap, hookTiming, {
              packageKind: event === 'PostCompact' ? 'post_compact' : event === 'SessionStart' ? 'session'
                : optsMeta.deltaMode ? 'delta' : 'full',
              contentSha256: crypto.createHash('sha256').update(snap.rendered, 'utf8').digest('hex'),
            });
          }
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
        if (!sUid && !explicitPath) return { checkpointSig: '', checkpointText: '', checkpointTsMs: 0, liveContextTokens: 0, liveUserMark: '' };
        let dbMax = 0;
        let liveTailMark = '';
        let checkpointText = '';
        let checkpointTsMs = 0;
        let liveContextTokens = 0;
        let liveUserMark = '';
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
            if (st.size > 0) {
              const fd = fs.openSync(tPath, 'r');
              try {
                // Scan tail in backward chunks (128 KB fast path, up to 2 MB) so long multi-tool
                // turns never lose track of the latest USER_INPUT step_index.
                const maxScanBytes = Math.min(st.size, 2 * 1024 * 1024);
                let endPos = st.size;
                let scanned = 0;
                let firstChunk = true;
                let carry = '';
                while (endPos > 0 && scanned < maxScanBytes && !(liveContextTokens && liveTailMark && liveUserMark)) {
                  const chunkSize = Math.min(endPos, firstChunk ? 131_072 : 262_144, maxScanBytes - scanned);
                  firstChunk = false;
                  const startPos = endPos - chunkSize;
                  const buf = Buffer.alloc(chunkSize);
                  fs.readSync(fd, buf, 0, chunkSize, startPos);
                  const lines = (buf.toString('utf8') + carry).split(/\r?\n/);
                  carry = startPos > 0 ? lines[0] : '';
                  const minIdx = startPos > 0 ? 1 : 0;
                  for (let i = lines.length - 1; i >= minIdx; i--) {
                    const ln = lines[i];
                    if (!ln) continue;
                    if (!liveUserMark && ln.includes('"USER_INPUT"')) {
                      try {
                        const obj = JSON.parse(ln);
                        if (obj?.type === 'USER_INPUT') {
                          liveUserMark = String(obj.step_index ?? obj.step ?? obj.timestamp ?? obj.created_at ?? `pos:${startPos}:${i}`);
                        }
                      } catch {}
                    }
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
                          const cpTsRaw = obj.timestamp || obj.created_at || '';
                          const cpTsParsed = cpTsRaw ? Date.parse(cpTsRaw) : 0;
                          if (Number.isFinite(cpTsParsed) && cpTsParsed > 0) checkpointTsMs = cpTsParsed;
                          const cpBody = String(obj.content || obj.text || obj.summary || '').trim();
                          if (cpBody) checkpointText = cpBody.slice(0, 6000);
                        }
                      } catch {}
                    }
                    if (liveContextTokens && liveTailMark && liveUserMark) break;
                  }
                  endPos = startPos;
                  scanned += chunkSize;
                  // Once we have liveUserMark (the key turn dedup anchor) and already scanned >= 256 KB,
                  // don't keep scanning megabytes just looking for a CHECKPOINT that may not exist.
                  if (liveUserMark && liveContextTokens && scanned >= 262_144) break;
                }
              } finally {
                fs.closeSync(fd);
              }
            }
          }
        } catch {}
        return { checkpointSig: `${dbMax}|${liveTailMark}`, checkpointText, checkpointTsMs, liveContextTokens, liveUserMark };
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
            const pid = Number(j.pid || 0);
            if (age < 0 || (age > 25_000 && !(pid > 0 && j.token))) return false;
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
        if (injectMode === 'on_demand' || !projectKey) { emitHookEmpty(hookHost, 'mode'); return; }
        if (isKnownSubagent) { emitHookEmpty(hookHost); return; }
        const isResumeStart = !isCompactTrigger
          && event === 'SessionStart'
          && String(payload.source || '').trim().toLowerCase() === 'resume';
        if (isResumeStart && sessionUid) {
          try {
            const statePath = path.join(getPaths().locksDir, 'hook-radar-state.json');
            if (fs.existsSync(statePath)) {
              const hs = JSON.parse(fs.readFileSync(statePath, 'utf8')) || {};
              const prev = hs[sessionUid];
              if (prev && prev.digest && Object.keys(prev.injectedVersions || {}).length > 0) {
                if (injectMode === 'every_turn') {
                  // Resumed transcript already holds the Turn 1 baseline; let UserPromptSubmit deliver only the delta!
                  emitHookEmpty(hookHost, 'skip-resume-baseline');
                  return;
                }
              }
            }
          } catch {}
        }
        const writeCodexOverflowHandoff = (scObj, sessUid) => {
          if (hookHost !== 'codex' || !scObj?.ok) return '';
          const handoffs = scObj._deltaSource?.handoffs || [];
          const chatCp = handoffs.find((h) => h.layer3?.checkpoint && h.lastSessionUid === sessUid);
          if (!chatCp || scObj.coverage?.full?.includes(chatCp.topicId)) return '';
          const body = String(chatCp.layer3?.compactText || chatCp.layer3?.fullText || '').trim();
          if (!body) return '';
          const omit = Array.isArray(chatCp.layer3?.omittedTopics) && chatCp.layer3.omittedTopics.length
            ? `\n\n## Отброшенные темы (игнорировать из прошлого сжатия)\n${chatCp.layer3.omittedTopics.map((t) => `- ${t}`).join('\n')}\n`
            : '\n';
          let targetPath = '';
          const candidateDir = (wsPath && path.isAbsolute(wsPath) && fs.existsSync(wsPath) && fs.statSync(wsPath).isDirectory())
            ? wsPath
            : '';
          try {
            if (candidateDir) {
              const cmDir = path.join(candidateDir, '.crossmem');
              fs.mkdirSync(cmDir, { recursive: true });
              targetPath = path.join(cmDir, 'compact-handoff.md');
              fs.writeFileSync(targetPath, body + omit, 'utf8');
              const gitDir = path.join(candidateDir, '.git');
              if (fs.existsSync(gitDir) && fs.statSync(gitDir).isDirectory()) {
                const excludePath = path.join(gitDir, 'info', 'exclude');
                fs.mkdirSync(path.dirname(excludePath), { recursive: true });
                const prevEx = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
                if (!/^\s*\.crossmem\/?\s*$/m.test(prevEx)) {
                  fs.writeFileSync(excludePath, `${prevEx}${prevEx && !prevEx.endsWith('\n') ? '\n' : ''}.crossmem/\n`, 'utf8');
                }
              }
            } else {
              const fallbackDir = path.join(getPaths().home, 'handoffs');
              fs.mkdirSync(fallbackDir, { recursive: true });
              targetPath = path.join(fallbackDir, `${chatCp.topicId}.md`);
              fs.writeFileSync(targetPath, body + omit, 'utf8');
            }
          } catch {
            return '';
          }
          return targetPath;
        };

        const effectiveSessionUid = sessionUid || `${hookHost}:hook-${projectKey}`;
        const scOpts = {
          workspace: projectKey,
          sessionUid: effectiveSessionUid,
          hostSource: hookHost,
          transportHost: hookHost,
          preset: isCompactTrigger ? 'balanced' : 'compact',
          stablePrefix: true,
          restoreSession: isCompactTrigger,
          // An earlier prompt's transient exclusions and archive matches
          // must not replace the current chat checkpoint during recovery.
          radarOverride: isCompactTrigger ? {} : null,
        };
        let sc = buildChronicleShowcase(db, cfg, scOpts);
        if (isCompactTrigger && hookHost === 'codex') {
          const overflowFile = writeCodexOverflowHandoff(sc, effectiveSessionUid);
          if (overflowFile) sc = buildChronicleShowcase(db, cfg, { ...scOpts, checkpointOverflowFile: overflowFile });
        }
        const totalOpen = (sc.counts?.plane1 || 0) + (sc.counts?.plane2 || 0) + (sc.counts?.plane3 || 0) + (sc.counts?.handoffs || 0);
        if (sc.ok && totalOpen > 0) {
          const digest = crypto.createHash('sha256').update(sc.rendered).digest('hex').slice(0, 16);
          const materialSig = computeMaterialSig(sc.rendered);
          const outEventName = event === 'PostCompact' ? 'PostCompact' : 'SessionStart';
          await emitHookContext(outEventName, sc.rendered);
          hookTiming.durationMs = elapsed(hookStart.clock);
          recordHookTelemetry(isCompactTrigger ? `${outEventName}:compact` : outEventName, sc, {
            digest,
            materialSig,
            injectedVersions: sc.injectedVersions || {},
            tocMap: sc.tocMap || {},
            checkpointSig: getSessionCheckpointSig(sessionUid),
            policySig: String(sc.policySig || ''),
            deltaMode: false,
          });
        } else {
          emitHookEmpty(hookHost, sc.ok ? 'no_cards' : 'showcase_error');
        }
        return;
      }

      if (event === 'UserPromptSubmit' || event === 'PreInvocation') {
        // Kiro and OpenCode use the first submitted prompt for session_start.
        const firstPromptOnly = (hookHost === 'kiro' || hookHost === 'opencode') && injectMode === 'session_start';
        if ((injectMode !== 'every_turn' && !firstPromptOnly) || !projectKey) { emitHookEmpty(hookHost, 'mode'); return; }
        // Skip subagent sessions so helper subagents never eat main-project memory tokens!
        if (isKnownSubagent) { emitHookEmpty(hookHost); return; }
        let rawHookQuery = String(payload.lastUserInput || payload.prompt || '').trim()
          || (hookHost === 'kiro' ? String(process.env.USER_PROMPT || '').trim() : '');
        if (hookHost === 'agy' && rawHookQuery) {
          const userReqMatches = [...rawHookQuery.matchAll(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/g)]
            .map((m) => String(m[1] || '').trim())
            .filter(Boolean);
          if (userReqMatches.length) {
            rawHookQuery = userReqMatches[userReqMatches.length - 1];
          } else if (
            /^The following is a <SYSTEM_MESSAGE> not actually sent by the user\./.test(rawHookQuery)
            || /^<SYSTEM_MESSAGE>[\s\S]*<\/SYSTEM_MESSAGE>$/.test(rawHookQuery)
          ) {
            rawHookQuery = '';
          }
        }
        // Never run Radar retrieval against a native `/compact` command itself:
        // Smart Compact already passes the exact AI-compiled KEEP/BRIEF/OMIT instructions directly.
        if (/^\s*(?:\[\/compact\]\(slashCommand;compact\)|\/compact(?:\s|$))/i.test(rawHookQuery)) {
          emitHookEmpty(hookHost, 'compact_command');
          return;
        }
        const queryText = userMessageContent(rawHookQuery, { forRanking: true });
        const queryHash = queryText
          ? crypto.createHash('sha256').update(queryText).digest('hex').slice(0, 16)
          : '';
        const statePath = path.join(getPaths().locksDir, 'hook-radar-state.json');
        let hState = {};
        try { if (fs.existsSync(statePath)) hState = JSON.parse(fs.readFileSync(statePath, 'utf8')) || {}; } catch {}
        const stateKey = sessionUid || projectKey;
        const rawPrev = hState[stateKey] || null;
        const prev = (rawPrev && (
          rawPrev.projectKey === projectKey
          || (rawPrev.projectKey && projectKey && rawPrev.projectKey !== 'global-unassigned'
            && projectKey !== 'global-unassigned'
            && getLinkedProjectGroupKeys(db, projectKey).includes(rawPrev.projectKey))
        )) ? rawPrev : null;

        if (firstPromptOnly && sessionUid && prev?.digest) {
          emitHookEmpty(hookHost);
          return;
        }

        // Identical wording is not a turn identifier across separate user turns,
        // AFTER Stop/PostInvocation or a new USER_INPUT transcript entry.
        // Inside an active multi-tool loop of the SAME AntiGravity turn (invNum > 1,
        // no Stop boundary, no new USER_INPUT step), skip immediately so background
        // crystallization never floods mid-turn tool steps.
        const invNum = Number(payload.invocationNum || 1);
        const earlyLiveMeta = hookHost === 'agy' ? readTranscriptLiveMeta(sessionUid, payload.transcriptPath || '') : null;
        const earlyCheckpointAdvanced = Boolean(
          earlyLiveMeta && sessionUid && prev?.lastCheckpointSig && earlyLiveMeta.checkpointSig
          && earlyLiveMeta.checkpointSig !== String(prev.lastCheckpointSig)
          && (
            Number(earlyLiveMeta.checkpointSig.split('|')[0] || 0) > Number(String(prev.lastCheckpointSig).split('|')[0] || 0)
            || (earlyLiveMeta.checkpointSig.split('|')[1] && earlyLiveMeta.checkpointSig.split('|')[1] !== String(prev.lastCheckpointSig).split('|')[1])
          )
        );
        const isInternalWakeup = Boolean(!queryHash && prev && (prev.lastCheckedTs || prev.ts || prev.digest));
        if ((isInternalWakeup || (invNum > 1 && !queryHash)) && !isCompactTrigger && !payload.compacted && !payload.isPostCompaction && !earlyCheckpointAdvanced) {
          emitHookEmpty(hookHost);
          return;
        }
        const sameLiveUserStep = Boolean(
          hookHost === 'agy'
          && earlyLiveMeta?.liveUserMark
          && prev?.lastUserMark
          && earlyLiveMeta.liveUserMark === String(prev.lastUserMark)
        );
        if (
          event === 'PreInvocation'
          && hookHost === 'agy'
          && queryHash
          && prev
          && prev.lastQueryHash === queryHash
          && (sameLiveUserStep || (invNum > 1 && !prev.afterStop))
          && !isCompactTrigger
          && !payload.compacted
          && !payload.isPostCompaction
          && !earlyCheckpointAdvanced
          && (!earlyLiveMeta?.liveUserMark || !prev.lastUserMark || sameLiveUserStep)
        ) {
          emitHookEmpty(hookHost, sameLiveUserStep && prev.afterStop ? 'same_user_step_wakeup' : 'same_invocation');
          return;
        }

        // Wait briefly if a Stop-hook realtime crystallizer is finishing a write for this exact session!
        const lockWait = await waitForSessionWriteLock(sessionUid);
        hookTiming.waitingMs = lockWait.waitedMs;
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

        // Page over the policy-visible index under a single semantic deadline.
        // If a page fails, use the same visibility rules and all local cards.
        let fallbackReason = '';
        const transportTimeLeft = hookHost === 'opencode' ? 3050 - elapsed(hookStart.clock) : Infinity;
        const semanticBudgetMs = Math.min(Number(cfg.chronicle?.radarSemanticTimeoutMs || 2200), transportTimeLeft);
        let radarInfo = null;
        let qualityGateBypassedLocal = false;
        let planOutline = '';
        const effectiveSessionUid = sessionUid || `${hookHost}:hook-${projectKey}`;
        if (cfg.chronicle?.radarEnabled !== false && queryText) {
          const radarStart = performance.now();
          let candidates;
          const localCandidate = buildLocalPreTurnRadar(db, cfg, {
            projectKey,
            hostSource: hookHost,
            sessionUid: effectiveSessionUid,
            queryText,
            prevAssistantText: prevAsst,
            persist: false,
            onCandidates: data => { candidates = data; },
          });
          if (radarHosts.includes(hookHost) && sessionUid && candidates?.allRows?.length) {
            planOutline = requestedPlan(db, sessionUid, projectKey, queryText);
          }
          const radarRoute = resolveTaskEngineChain(cfg, 'radar');
          const radarEngine = radarRoute.routing.enabled && radarRoute.routing.byTask.radar;
          const localOnly = radarEngine === 'local-index';
          const explicitCliRadar = Boolean(radarEngine && !localOnly && radarEngine !== 'byok-gemini');
          const semanticEnabled = process.env.CROSSMEM_SKIP_SEMANTIC_RADAR !== '1' && cfg.chronicle?.radarSemantic !== false;
          const radarSignature = radarInputHash({ rows: candidates?.allRows, projectKey, queryHash, prevAssistantText: prevAsst, cfg });
          const sameInput = sessionUid && prev?.radarSignature === radarSignature && !isCompactTrigger && !payload.compacted && !payload.isPostCompaction;
          if (sameInput && event === 'PreInvocation' && (promptIdHash
            ? promptIdHash === prev.promptIdHash : hookHost === 'agy' && invNum > 1)) {
            emitHookEmpty(hookHost, 'same_invocation');
            return;
          }
          if (semanticEnabled && sameInput && prev.semanticUsed && prev.selectionMethod !== 'local_vectors' && !planOutline) {
            radarInfo = {
              ok: true, semanticUsed: true, semanticMs: 0, selectionMethod: 'semantic_cache',
              evaluatedCount: prev.evaluatedCount, activated: prev.activated, excluded: prev.excluded,
              revivedIds: prev.revivedIds, revivedCount: prev.revived, indirectP2: prev.indirectP2, indirectP3: prev.indirectP3,
            };
          }
          const semanticStart = performance.now();
          // Keep one deadline across local inference, remote fallback and checkpoint comparison.
          let triedLocal = false;
          const queryClauses = decomposeQueryClauses(queryText);
          if (!radarInfo && semanticEnabled && (localOnly || !radarEngine) && semanticBudgetMs > 50) {
            const vectors = await indexedMultiQuery({cfg, host:hookHost, rows:candidates?.allRows,
              excluded:localCandidate.excluded, text:queryText, subQueries:queryClauses,
              budgetMs:Math.min(1800,semanticBudgetMs-50),
              onLocalAttempt:() => { triedLocal = true; }});
            hookTiming.semanticMs = elapsed(semanticStart);
            if (vectors) {
              radarInfo = {
                ...rankLocalFallback(db, {candidates, localReport:localCandidate,
                  sessionUid:effectiveSessionUid, queryText, prevAssistantText:prevAsst,
                  prev:sessionUid && prev ? prev : {}, vectors, outline:planOutline, subQueries:queryClauses}),
                semanticMs:hookTiming.semanticMs,
              };
              setEphemeralRadarState(db, effectiveSessionUid, radarInfo);
            }
          }
          const remainingMs = semanticBudgetMs - hookTiming.semanticMs;
          if (!semanticEnabled) fallbackReason = 'semantic_disabled';
          else if (remainingMs <= 0) fallbackReason = 'timeout';
          else if (!radarRoute.routing?.byTask?.radar && planOutline) fallbackReason = 'local_plan';
          else if ((localOnly || (triedLocal && !explicitCliRadar && !radarRoute.chain.includes('byok-gemini'))) && !radarInfo) fallbackReason = 'local_unavailable';
          else if (!explicitCliRadar && !radarRoute.chain.includes('byok-gemini')) fallbackReason = 'no_semantic_provider';
          if (!radarInfo && !fallbackReason && !explicitCliRadar) {
            try {
              const refined = await refinePreTurnRadarWithDecisions(db, cfg, {
                projectKey,
                hostSource: hookHost,
                sessionUid: effectiveSessionUid,
                queryText,
                prevAssistantText: prevAsst,
                localReport: localCandidate,
                timeoutMs: remainingMs,
                persist: true,
              });
              if (refined?.ok && refined.semanticUsed) {
                radarInfo = refined;
                const w2cBudget = semanticBudgetMs - elapsed(semanticStart);
                if (w2cBudget >= 350 && !radarInfo.when2Call) {
                  try {
                    const w2c = await classifyTurnRetrievalNeedsWithDecisions(cfg, {
                      queryText,
                      prevAssistantText: prevAsst,
                      timeoutMs: Math.min(1200, w2cBudget),
                    });
                    if (w2c?.ok && w2c.when2Call) radarInfo = { ...radarInfo, when2Call: w2c.when2Call };
                  } catch {}
                }
              }
              else fallbackReason = String(refined?.fallbackReason || '').toLowerCase() === 'timeout' ? 'timeout' : 'semantic_unavailable';
            } catch { fallbackReason = 'semantic_error'; } finally { hookTiming.semanticMs = elapsed(semanticStart); }
          } else if (!radarInfo && !fallbackReason && explicitCliRadar) {
            try {
              const cliRadar = await runPreTurnRadar(db, cfg, {
                timeoutMs: semanticBudgetMs,
                localReport: localCandidate,
                projectKey,
                hostSource: hookHost,
                sessionUid: effectiveSessionUid,
                queryText,
                prevAssistantText: prevAsst,
              });
              if (cliRadar && cliRadar.ok && cliRadar.report) {
                radarInfo = {
                  ok: true,
                  ...cliRadar.report,
                  evaluatedCount: cliRadar.evaluatedCount,
                  semanticUsed: true,
                  semanticMs: elapsed(semanticStart),
                  engine: cliRadar.provider || radarRoute.routing.byTask.radar,
                };
              } else fallbackReason = cliRadar?.reason === 'radar_timeout' ? 'timeout' : 'semantic_unavailable';
            } catch { fallbackReason = 'semantic_error'; } finally { hookTiming.semanticMs = elapsed(semanticStart); }
          }
          if (!radarInfo) {
            qualityGateBypassedLocal = true;
            radarInfo = {
              ...rankLocalFallback(db, {
                candidates, localReport: localCandidate, sessionUid: effectiveSessionUid,
                queryText, prevAssistantText: prevAsst, prev: sessionUid && prev ? prev : {}, outline: planOutline,
              }),
              fallbackReason, semanticMs: hookTiming.semanticMs,
            };
            setEphemeralRadarState(db, effectiveSessionUid, radarInfo);
          }
          // Apply the same delivery policy to local, external and cached
          // rankings. Session-wide restores have their own full baseline.
          radarInfo.exactActivated = localCandidate.exactActivated || [];
          radarInfo.targeted = radarInfo.exactActivated.length > 0 || hasRetrievalSubject(queryText);
          radarInfo.radarSignature = radarSignature;
          hookTiming.radarMs = elapsed(radarStart);
        }

        const liveMeta = earlyLiveMeta || readTranscriptLiveMeta(sessionUid, payload.transcriptPath || '');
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
        const isSameAgStep = Boolean(
          hookHost === 'agy'
          && liveMeta.liveUserMark
          && prev?.lastUserMark
          && liveMeta.liveUserMark === String(prev.lastUserMark)
        );
        const nextTurnCounter = isSameAgStep
          ? Math.max(1, Number(prev?.turnCounter || 1))
          : (Number(prev?.turnCounter || 0) + 1);

        // Post-/compact Smart Checkpoint Diff: avoid duplicating cards already in the fresh /compact summary,
        // and surface explicit freshness corrections for any outdated claim in the checkpoint!
        let checkpointDiff = null;
        const rawIsPostCompact = Boolean(payload.compacted || payload.isPostCompaction || checkpointAdvanced);
        const cpRadarRoute = resolveTaskEngineChain(cfg, 'radar');
        if (
          rawIsPostCompact
          && liveMeta.checkpointText
          && cfg.chronicle?.radarSemantic !== false && cfg.chronicle?.radarEnabled !== false
          && semanticBudgetMs > hookTiming.semanticMs
          && process.env.CROSSMEM_SKIP_SEMANTIC_RADAR !== '1'
          && cpRadarRoute.chain.includes('byok-gemini')
        ) {
          try {
            const cpRes = await diffCheckpointAgainstChronicle(db, cfg, {
              projectKey,
              sessionUid: effectiveSessionUid,
              checkpointText: liveMeta.checkpointText,
              hostSource: hookHost,
              timeoutMs: Math.min(1800, semanticBudgetMs - hookTiming.semanticMs),
            });
            if (cpRes?.ok && cpRes.usedDecision) checkpointDiff = cpRes;
          } catch {}
        }

        // Proactive Contradiction & Scoped Failure Guard (0ms pre-filter; calls gemini-decision-1 >= 0.78 only on overlap)
        let proactiveHints = [];
        if (
          queryText
          && projectKey
          && cfg.chronicle?.radarEnabled !== false
          && process.env.CROSSMEM_SKIP_CONTRADICTION_HINTS !== '1'
        ) {
          try {
            const conBudget = Math.max(400, Math.min(1200, semanticBudgetMs - hookTiming.semanticMs));
            const conRes = await detectProactiveContradictions(db, cfg, {
              projectKey,
              sessionUid: effectiveSessionUid,
              hostSource: hookHost,
              queryText,
              candidateTopicIds: radarInfo?.activated || [],
              timeoutMs: conBudget,
            });
            if (conRes?.ok && Array.isArray(conRes.hints) && conRes.hints.length) {
              proactiveHints = conRes.hints;
            }
          } catch {}
        }

        const upsScOpts = {
          workspace: projectKey,
          sessionUid: effectiveSessionUid,
          hostSource: hookHost,
          transportHost: hookHost,
          preset: 'compact',
          stablePrefix: true,
          radarOverride: radarInfo && (rawIsPostCompact || firstPromptOnly)
            ? { ...radarInfo, targeted: false } : radarInfo || {},
          restoreSession: rawIsPostCompact,
          [HOOK_PLAN]: planOutline,
          priorityIds: radarInfo?.activated || [],
          checkpointDiff,
          proactiveHints,
          checkpointTsMs: liveMeta.checkpointTsMs || 0,
          workspaceRoot: (wsPath && path.isAbsolute(wsPath)) ? wsPath : '',
          subQueryCount: Math.max(1, Number(radarInfo?.subQueryCount || 1)),
        };
        let sc = buildChronicleShowcase(db, cfg, upsScOpts);
        if (rawIsPostCompact && hookHost === 'codex') {
          const handoffs = sc._deltaSource?.handoffs || [];
          const chatCp = handoffs.find((h) => h.layer3?.checkpoint && h.lastSessionUid === effectiveSessionUid);
          if (chatCp && !sc.coverage?.full?.includes(chatCp.topicId)) {
            const body = String(chatCp.layer3?.compactText || chatCp.layer3?.fullText || '').trim();
            if (body) {
              const omit = Array.isArray(chatCp.layer3?.omittedTopics) && chatCp.layer3.omittedTopics.length
                ? `\n\n## Отброшенные темы (игнорировать из прошлого сжатия)\n${chatCp.layer3.omittedTopics.map((t) => `- ${t}`).join('\n')}\n`
                : '\n';
              let overflowFile = '';
              try {
                const candidateDir = (wsPath && path.isAbsolute(wsPath) && fs.existsSync(wsPath) && fs.statSync(wsPath).isDirectory()) ? wsPath : '';
                if (candidateDir) {
                  const cmDir = path.join(candidateDir, '.crossmem');
                  fs.mkdirSync(cmDir, { recursive: true });
                  overflowFile = path.join(cmDir, 'compact-handoff.md');
                  fs.writeFileSync(overflowFile, body + omit, 'utf8');
                  const gitDir = path.join(candidateDir, '.git');
                  if (fs.existsSync(gitDir) && fs.statSync(gitDir).isDirectory()) {
                    const excludePath = path.join(gitDir, 'info', 'exclude');
                    fs.mkdirSync(path.dirname(excludePath), { recursive: true });
                    const prevEx = fs.existsSync(excludePath) ? fs.readFileSync(excludePath, 'utf8') : '';
                    if (!/^\s*\.crossmem\/?\s*$/m.test(prevEx)) {
                      fs.writeFileSync(excludePath, `${prevEx}${prevEx && !prevEx.endsWith('\n') ? '\n' : ''}.crossmem/\n`, 'utf8');
                    }
                  }
                } else {
                  const fallbackDir = path.join(getPaths().home, 'handoffs');
                  fs.mkdirSync(fallbackDir, { recursive: true });
                  overflowFile = path.join(fallbackDir, `${chatCp.topicId}.md`);
                  fs.writeFileSync(overflowFile, body + omit, 'utf8');
                }
              } catch { overflowFile = ''; }
              if (overflowFile) sc = buildChronicleShowcase(db, cfg, { ...upsScOpts, checkpointOverflowFile: overflowFile });
            }
          }
        }
        const totalOpen = (sc.counts?.plane1 || 0) + (sc.counts?.plane2 || 0) + (sc.counts?.plane3 || 0) + (sc.counts?.handoffs || 0);
        const curPolicySig = String(sc.policySig || '');
        const prevPolicySig = String(prev?.policySig || '');
        const policyChanged = Boolean(sessionUid && prevPolicySig && curPolicySig && curPolicySig !== prevPolicySig);
        const resetOldTransport = hookHost === 'codex' && prev && prev.transportVersion !== 3;
        const isCompactionReset = Boolean(rawIsPostCompact || periodicRefreshDue || policyChanged || resetOldTransport);
        const prevHasToc = Boolean(sessionUid && prev && prev.tocMap && typeof prev.tocMap === 'object' && !Array.isArray(prev.tocMap) && Object.keys(prev.tocMap).length > 0);
        const prevBudgetBand = isCompactionReset ? 0 : Number(prev?.lastBudgetBand || 0);
        let budgetHint = { line: '', band: 0, percent: 0, tokensUsed: 0, contextLimit: 0 };
        if (sessionUid && !rawIsPostCompact) {
          try {
            const liveUsage = readSessionContextUsage(db, cfg, {
              sessionUid: effectiveSessionUid,
              source: hookHost,
              turnCount: nextTurnCounter,
            });
            budgetHint = buildAgentContextBudgetHint(liveUsage, cfg);
          } catch {}
        }
        const budgetCrossedBand = Boolean(budgetHint.line && budgetHint.band > prevBudgetBand);
        if (!sc.ok || (totalOpen === 0 && !prevHasToc && !policyChanged)) {
          if (sc.ok && budgetCrossedBand) {
            await emitHookContext(event === 'UserPromptSubmit' ? 'UserPromptSubmit' : 'PreInvocation', budgetHint.line);
            hookTiming.durationMs = elapsed(hookStart.clock);
            recordHookTelemetry(event, { ...sc, rendered: budgetHint.line, approxTokens: 20 }, {
              digest: String(prev?.digest || ''),
              materialSig: String(prev?.materialSig || ''),
              queryHash,
              queryPreview: queryText,
              radarInfo,
              checkpointSig: curCheckpointSig,
              policySig: curPolicySig,
              deltaMode: true,
              skippedUnchanged: false,
              qualityGateBypassedLocal,
              turnCounter: nextTurnCounter,
              contextBudgetBand: budgetHint.band,
              userMark: liveMeta.liveUserMark || '',
            });
            return;
          }
          emitHookEmpty(hookHost, sc.ok ? 'no_cards' : 'showcase_error');
          return;
        }
        const hasBaseline = Boolean(!isCompactionReset && prevHasToc);
        if (!hasBaseline && !sc.rendered && !policyChanged) {
          emitHookEmpty(hookHost, 'no_matches');
          return;
        }
        if ((totalOpen === 0 || !sc.rendered) && !hasBaseline) {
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
              contextBudgetBand: budgetHint.band,
            });
          }
          emitHookEmpty(hookHost);
          return;
        }
        const digest = crypto.createHash('sha256').update(sc.rendered).digest('hex').slice(0, 16);
        const materialSig = computeMaterialSig(sc.rendered);

        let outRendered = sc.rendered;
        let outTokens = sc.approxTokens;
        let coverage = sc.coverage;
        let nextVers = sc.injectedVersions || {};
        let nextMeta = {};
        for (const [tid, hash] of Object.entries(sc.pointerVersions || {})) {
          if (!nextVers[tid]) {
            nextMeta[tid] = { hash, pointerOnly: true, atContextTokens: liveMeta.liveContextTokens, atTurn: nextTurnCounter };
          }
        }
        for (const [tid, hash] of Object.entries(nextVers)) {
          nextMeta[tid] = {
            hash,
            atContextTokens: liveMeta.liveContextTokens,
            atTurn: nextTurnCounter,
            ...(sc.deliveredFactSigs?.[tid] ? { factSigs: sc.deliveredFactSigs[tid] } : {}),
          };
        }
        let nextToc = sc.tocMap || {};
        let isDelta = false;

        if (hasBaseline) {
          const delta = buildDeltaShowcase(sc, prev.injectedVersions || {}, prev.tocMap || {}, {
            injectedMeta: prev.injectedMeta || {},
            currentContextTokens: liveMeta.liveContextTokens,
            currentTurn: nextTurnCounter,
            writeInProgress,
            radarFocusIds: radarInfo?.activated || [],
            previousRelatedIds: prev?.related || [],
            subQueryCount: Math.max(1, Number(radarInfo?.subQueryCount || 1)),
          });
          if (delta.unchanged) {
            if (budgetCrossedBand) {
              await emitHookContext(event === 'UserPromptSubmit' ? 'UserPromptSubmit' : 'PreInvocation', budgetHint.line);
              hookTiming.durationMs = elapsed(hookStart.clock);
              recordHookTelemetry(event, { ...sc, rendered: budgetHint.line, approxTokens: 20 }, {
                digest,
                materialSig,
                queryHash,
                queryPreview: queryText,
                radarInfo,
                checkpointSig: curCheckpointSig,
                policySig: curPolicySig,
                deltaMode: true,
                skippedUnchanged: false,
                injectedVersions: prev.injectedVersions || {},
                injectedMeta: prev.injectedMeta || {},
                tocMap: prev.tocMap || {},
                qualityGateBypassedLocal,
                turnCounter: nextTurnCounter,
                contextBudgetBand: budgetHint.band,
                userMark: liveMeta.liveUserMark || '',
              });
              return;
            }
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
              contextBudgetBand: budgetHint.band,
              userMark: liveMeta.liveUserMark || '',
            });
            emitHookEmpty(hookHost, 'skip-unchanged');
            return;
          }
          outRendered = delta.rendered;
          outTokens = delta.approxTokens;
          coverage = delta.coverage;
          nextVers = delta.injectedVersions;
          nextMeta = delta.injectedMeta || nextMeta;
          nextToc = delta.tocMap;
          isDelta = true;
        }

        if (budgetHint.line) {
          outRendered = `${outRendered}\n\n${budgetHint.line}`;
          outTokens = Number(outTokens || 0) + 20;
        }

        const outObj = { ...sc, coverage, rendered: outRendered, approxTokens: outTokens };
        await emitHookContext(event === 'UserPromptSubmit' ? 'UserPromptSubmit' : 'PreInvocation', outRendered);
        hookTiming.durationMs = elapsed(hookStart.clock);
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
          contextBudgetBand: budgetHint.band,
          checkpointDiffUsed: Boolean(checkpointDiff?.usedDecision),
          turnCounter: nextTurnCounter,
          userMark: liveMeta.liveUserMark || '',
        });

        return;
      }

      if (event === 'Stop' || event === 'PostInvocation') {
        // Stop signals are durable. The shared processor verifies the actual
        // transcript boundary and handles retries outside the host's time limit.
        if (event === 'PostInvocation' || cfg.chronicle?.realtimeStopHook !== false) {
          const termReason = String(payload.terminationReason || '').trim();
          const isFinalReply = payload.fullyIdle !== false && (!termReason || termReason === 'NO_TOOL_CALL');
          const isSub = isKnownSubagent;
          if (isFinalReply && !isSub && sessionUid) {
            try {
              const sp = path.join(getPaths().locksDir, 'hook-radar-state.json');
              if (fs.existsSync(sp)) {
                const hs = JSON.parse(fs.readFileSync(sp, 'utf8')) || {};
                if (hs[sessionUid] && typeof hs[sessionUid] === 'object') {
                  hs[sessionUid].afterStop = true;
                  const tmpSp = `${sp}.tmp-${process.pid}`;
                  fs.writeFileSync(tmpSp, JSON.stringify(hs), 'utf8');
                  try { fs.renameSync(tmpSp, sp); } catch { fs.writeFileSync(sp, JSON.stringify(hs), 'utf8'); }
                }
              }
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
              enqueueStop(db, sessionUid, hookHost, hookTiming.turnId, hookStart.ts);
              const child = spawn(
                process.execPath,
                ['--no-warnings', __filename, 'crystallize-turn', '--session', sessionUid, '--drain', '--source', hookHost],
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
    if (cmd === 'hook') stopHotCliBroker();
    db.close();
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
