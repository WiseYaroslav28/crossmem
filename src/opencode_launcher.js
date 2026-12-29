import { execFileSync, spawn } from 'node:child_process';
import { BACKGROUND_PS_ARGS } from './windows_powershell.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHotCliBroker } from './cli_pool.js';
import { restoreWindowsAppWindowByExeLike } from './codex_launcher.js';
import { getPaths } from './config.js';
import {
  getOpenCodeAsarPatchStatus,
  isOpenCodeDesktopRunning,
  patchOpenCodeDesktopAsar,
  stopOpenCodeDesktopProcess,
} from './asar_patcher.js';
import { detectOpenCodeDesktopExe } from './setup.js';
import { resolveUserPorts } from './user_ports.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

export const DEFAULT_OPENCODE_CDP_PORT = resolveUserPorts().opencodeCdpPort;
const SCRUBBED_ELECTRON_ENV = ['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ASAR', 'NODE_OPTIONS'];

function buildScrubbedOpenCodeEnv(userDataDir = '') {
  const env = { ...process.env };
  for (const k of SCRUBBED_ELECTRON_ENV) delete env[k];
  if (userDataDir) env.OPENCODE_USER_DATA_DIR = userDataDir;
  return env;
}

export function discoverOpenCodeDesktopApp(homeDir = os.homedir()) {
  const exePath = detectOpenCodeDesktopExe(homeDir);
  if (process.platform === 'win32') {
    if (exePath) {
      return { found: true, platform: 'win32-exe', exePath, installDir: path.dirname(exePath) };
    }
    return { found: false, platform: 'win32', reason: 'OpenCode.exe not found in %LOCALAPPDATA%\\Programs\\ai.opencode.desktop' };
  }
  if (process.platform === 'darwin') {
    const appCandidates = ['/Applications/OpenCode.app', path.join(homeDir, 'Applications', 'OpenCode.app')];
    const appPath = appCandidates.find((p) => fs.existsSync(p)) || '';
    if (appPath) return { found: true, platform: 'darwin', appPath, exePath: exePath || path.join(appPath, 'Contents', 'MacOS', 'OpenCode') };
    return { found: false, platform: 'darwin', reason: 'OpenCode.app not found in /Applications' };
  }
  if (exePath) {
    return { found: true, platform: 'linux', exePath, installDir: path.dirname(exePath) };
  }
  return { found: false, platform: process.platform, reason: 'OpenCode Desktop executable not found' };
}

export function isOpenCodeRunningWindows() {
  if (process.platform !== 'win32') return false;
  try {
    const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq OpenCode.exe', '/NH', '/FO', 'CSV'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    return /"OpenCode\.exe"/i.test(out);
  } catch {
    return false;
  }
}

export function buildOpenCodeWindowActivateCommand(appInfo, platform = process.platform) {
  if (!appInfo || !appInfo.found) return null;
  if (platform === 'darwin' && appInfo.appPath) {
    return { method: 'darwin-open-activate', command: 'open', args: ['-a', appInfo.appPath] };
  }
  if ((platform === 'win32' || platform === 'linux') && appInfo.exePath) {
    return { method: `${platform}-second-instance`, command: appInfo.exePath, args: [] };
  }
  return null;
}

export async function activateOpenCodeDesktopWindow(appInfo, opts = {}) {
  if (opts.userDataDir || process.env.CROSSMEM_NO_ACTIVATE_WINDOW === '1') {
    return { ok: true, activated: false, method: 'skipped' };
  }
  const info = appInfo || discoverOpenCodeDesktopApp();
  const plan = buildOpenCodeWindowActivateCommand(info);
  if (plan) {
    try {
      const child = spawn(plan.command, plan.args, {
        detached: true,
        stdio: 'ignore',
        ...(process.platform === 'win32' ? { windowsHide: false } : {}),
        ...(plan.method !== 'darwin-open-activate' ? { env: buildScrubbedOpenCodeEnv('') } : {}),
      });
      child.unref?.();
    } catch {}
  }
  if (process.platform === 'win32') {
    await new Promise((r) => setTimeout(r, 180));
    restoreWindowsAppWindowByExeLike('*OpenCode.exe');
  }
  return { ok: true, activated: Boolean(plan || process.platform === 'win32'), method: plan?.method || 'win32-restore' };
}

export async function kickOffOpenCodeDesktopWindow(opts = {}) {
  const appInfo = discoverOpenCodeDesktopApp();
  if (!appInfo.found) return { ok: false, reason: appInfo.reason || 'not_found' };

  const patchStatus = getOpenCodeAsarPatchStatus();
  if (!patchStatus.patched) {
    const patchRes = patchOpenCodeDesktopAsar({
      restart: Boolean(opts.restart),
      port: Number(opts.daemonPort) || 39229,
    });
    if (!patchRes.ok) {
      return patchRes;
    }
  } else if (opts.force && isOpenCodeDesktopRunning()) {
    stopOpenCodeDesktopProcess();
  } else if (isOpenCodeDesktopRunning()) {
    // Already patched and running (possibly minimized to tray): restore & focus without killing the user's open session!
    const act = await activateOpenCodeDesktopWindow(appInfo, opts);
    return { ok: true, alreadyRunning: true, activated: Boolean(act.activated), method: act.method, launched: false, patched: true, appInfo };
  }

  if (appInfo.platform === 'win32-exe' || appInfo.platform === 'linux') {
    const child = spawn(appInfo.exePath, [], {
      detached: true,
      windowsHide: false,
      stdio: 'ignore',
      env: buildScrubbedOpenCodeEnv(opts.userDataDir || ''),
    });
    child.unref();
    return { ok: true, launched: true, patched: true, appInfo };
  }
  if (appInfo.platform === 'darwin' && appInfo.appPath) {
    const child = spawn('open', ['-a', appInfo.appPath], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return { ok: true, launched: true, patched: true, appInfo };
  }
  return { ok: false, reason: 'unsupported_platform' };
}

/**
 * OpenCode Desktop Launcher (AntiGravity Features style):
 * Ensures OpenCode's local `resources/app.asar` carries CrossMem's tiny self-healing loader
 * (pulling the single-source unified CrossMem widget live from Core Daemon 127.0.0.1:39229)
 * and launches standard OpenCode Desktop cleanly.
 */
export async function launchOpenCodeWithTopbar(opts = {}) {
  const log = typeof opts.log === 'function' ? opts.log : console.log;
  const appInfo = discoverOpenCodeDesktopApp();
  if (!appInfo.found) {
    return { ok: false, error: `OpenCode Desktop not found (${appInfo.reason || 'unknown'}).` };
  }

  const patchRes = patchOpenCodeDesktopAsar({
    restart: Boolean(opts.restart),
    force: Boolean(opts.force),
    port: Number(opts.daemonPort) || 39229,
  });
  if (!patchRes.ok) {
    return { ...patchRes, appInfo, target: 'opencode' };
  }

  if (opts.disableCliBroker !== true) {
    startHotCliBroker().catch(() => {});
  }

  let launched = false;
  if (!opts.attachOnly && !opts.launchedByClient) {
    const kick = await kickOffOpenCodeDesktopWindow({
      restart: Boolean(opts.restart),
      daemonPort: Number(opts.daemonPort) || 39229,
      userDataDir: opts.userDataDir || '',
    });
    if (!kick.ok) {
      return { ...kick, appInfo, target: 'opencode' };
    }
    launched = Boolean(kick.launched);
  }
  log(`[CrossMem] OpenCode Desktop ready with live unified CrossMem widget (mode=asar-live).`);
  return {
    ok: true,
    mode: 'asar-live',
    patched: true,
    launched,
    appInfo,
    patch: patchRes,
    target: 'opencode',
  };
}

function escapePosixSingleQuote(str) {
  return `'${String(str || '').replace(/'/g, `'\\''`)}'`;
}

export function createMacOpenCodeAppBundle(opts = {}) {
  const port = Math.max(1024, Math.min(65535, Number(opts.port) || DEFAULT_OPENCODE_CDP_PORT));
  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const nodePath = opts.nodePath || process.execPath;
  const home = opts.homedir || os.homedir();
  const appsDir = opts.appsDir || path.join(home, 'Applications');
  const appName = opts.appName || 'OpenCode (CrossMem).app';
  const bundleDir = path.join(appsDir, appName);
  const contentsDir = path.join(bundleDir, 'Contents');
  const macOsDir = path.join(contentsDir, 'MacOS');
  const resourcesDir = path.join(contentsDir, 'Resources');
  const execFile = path.join(macOsDir, 'OpenCodeCrossMem');
  const plistFile = path.join(contentsDir, 'Info.plist');
  const iconTarget = path.join(resourcesDir, 'AppIcon.icns');

  const sourceCandidates = [
    ...(opts.sourceAppPath ? [opts.sourceAppPath] : []),
    '/Applications/OpenCode.app',
    path.join(home, 'Applications', 'OpenCode.app'),
  ];
  let sourceIconPath = '';
  for (const cand of sourceCandidates) {
    const resDir = path.join(cand, 'Contents', 'Resources');
    if (!fs.existsSync(resDir)) continue;
    for (const iconName of ['AppIcon.icns', 'icon.icns', 'electron.icns']) {
      const p = path.join(resDir, iconName);
      if (fs.existsSync(p)) { sourceIconPath = p; break; }
    }
    if (!sourceIconPath) {
      try {
        const firstIcns = fs.readdirSync(resDir).find((f) => f.toLowerCase().endsWith('.icns'));
        if (firstIcns) sourceIconPath = path.join(resDir, firstIcns);
      } catch {}
    }
    if (sourceIconPath) break;
  }

  const plistXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>CFBundleDevelopmentRegion</key><string>en</string>',
    '  <key>CFBundleDisplayName</key><string>OpenCode (CrossMem)</string>',
    '  <key>CFBundleExecutable</key><string>OpenCodeCrossMem</string>',
    '  <key>CFBundleIconFile</key><string>AppIcon</string>',
    '  <key>CFBundleIdentifier</key><string>dev.crossmem.opencode-launcher</string>',
    '  <key>CFBundleName</key><string>OpenCode (CrossMem)</string>',
    '  <key>CFBundlePackageType</key><string>APPL</string>',
    '  <key>CFBundleShortVersionString</key><string>1.9.0-beta.1</string>',
    '  <key>LSUIElement</key><true/>',
    '  <key>NSHighResolutionCapable</key><true/>',
    '</dict>',
    '</plist>',
    '',
  ].join('\n');

  const launcherScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `PORT="\${CROSSMEM_OPENCODE_PORT:-${port}}"`,
    `BIN_SCRIPT=${escapePosixSingleQuote(binScript)}`,
    `SAVED_NODE=${escapePosixSingleQuote(nodePath)}`,
    'LOG_DIR="$HOME/.crossmem"',
    'LOG_FILE="$LOG_DIR/opencode-launcher.log"',
    'mkdir -p "$LOG_DIR"',
    'export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.asdf/shims:$HOME/.fnm/current/bin:$PATH"',
    'NODE_BIN=""',
    'for cand in "$SAVED_NODE" "$(command -v node 2>/dev/null || true)" /opt/homebrew/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/v*/bin/node; do',
    '  if [ -n "$cand" ] && [ -x "$cand" ]; then NODE_BIN="$cand"; break; fi',
    'done',
    'if [ -z "$NODE_BIN" ]; then exit 1; fi',
    'nohup "$NODE_BIN" "$BIN_SCRIPT" launch opencode --port "$PORT" --restart >> "$LOG_FILE" 2>&1 </dev/null &',
    '',
  ].join('\n');

  let iconCopied = false;
  if (!opts.dryRun) {
    fs.mkdirSync(macOsDir, { recursive: true });
    fs.mkdirSync(resourcesDir, { recursive: true });
    fs.writeFileSync(plistFile, plistXml, 'utf8');
    fs.writeFileSync(execFile, launcherScript, { encoding: 'utf8', mode: 0o755 });
    try { fs.chmodSync(execFile, 0o755); } catch {}
    if (sourceIconPath) {
      try { fs.copyFileSync(sourceIconPath, iconTarget); iconCopied = true; } catch {}
    }
  }

  return {
    ok: true,
    platform: 'darwin',
    appBundlePath: bundleDir,
    executablePath: execFile,
    plistPath: plistFile,
    iconCopied,
    shortcuts: [bundleDir],
    dryRun: Boolean(opts.dryRun),
  };
}

export function createOpenCodeDesktopShortcut(opts = {}) {
  const effectivePlatform = opts.platform || process.platform;
  if (effectivePlatform === 'darwin') return createMacOpenCodeAppBundle(opts);
  if (effectivePlatform !== 'win32') {
    return {
      ok: true,
      platform: effectivePlatform,
      command: `node "${opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js')}" launch opencode --restart`,
      note: 'Run this command to launch OpenCode Desktop with CrossMem Topbar.',
    };
  }
  const port = Number(opts.port) || DEFAULT_OPENCODE_CDP_PORT;
  const binScript = opts.binScript || path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const { locksDir } = getPaths();
  fs.mkdirSync(locksDir, { recursive: true });
  const vbsPath = path.join(locksDir, 'launch-opencode-crossmem.vbs');
  const nodeExe = process.execPath;
  const vbsBody = [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.Run """${nodeExe}"" ""${binScript}"" launch opencode --port ${port} --restart", 0, False`,
    '',
  ].join('\r\n');

  const appInfo = discoverOpenCodeDesktopApp();
  const iconLoc = appInfo.exePath ? `${appInfo.exePath},0` : 'shell32.dll,21';
  const home = opts.homedir || os.homedir();
  const desktopLnk = path.join(home, 'Desktop', 'OpenCode (CrossMem).lnk');
  const startMenuLnk = path.join(
    process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
    'Microsoft', 'Windows', 'Start Menu', 'Programs', 'OpenCode (CrossMem).lnk'
  );

  if (opts.dryRun) {
    return { ok: true, dryRun: true, platform: 'win32', vbsPath, shortcuts: [desktopLnk, startMenuLnk], iconLoc };
  }

  fs.writeFileSync(vbsPath, vbsBody, 'utf8');
  const deskExpr = opts.homedir
    ? `'${path.join(home, 'Desktop').replace(/'/g, "''")}'`
    : '[Environment]::GetFolderPath([Environment+SpecialFolder]::Desktop)';
  const progsExpr = opts.homedir
    ? `'${path.dirname(startMenuLnk).replace(/'/g, "''")}'`
    : '[Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)';
  const psLines = [
    `$deskLnk = Join-Path (${deskExpr}) 'OpenCode (CrossMem).lnk'`,
    `$progLnk = Join-Path (${progsExpr}) 'OpenCode (CrossMem).lnk'`,
    'foreach ($lnk in @($deskLnk, $progLnk)) {',
    '  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)',
    "  $s.TargetPath = 'wscript.exe'",
    `  $s.Arguments = '"${vbsPath}"'`,
    `  $s.IconLocation = '${iconLoc.replace(/'/g, "''")}'`,
    "  $s.Description = 'Launch OpenCode Desktop with CrossMem Unified Topbar (Zero-Patch)'",
    '  $s.Save()',
    '}',
  ].join('; ');

  try {
    execFileSync('powershell.exe', [...BACKGROUND_PS_ARGS, '-Command', psLines], { windowsHide: true, timeout: 10_000 });
  } catch (err) {
    return { ok: false, error: err?.message || String(err), vbsPath };
  }
  return { ok: true, platform: 'win32', vbsPath, shortcuts: [desktopLnk, startMenuLnk], iconLoc };
}
