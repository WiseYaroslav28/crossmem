import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSourceLocations, findClientExecutable, getCrossmemHome, getPaths, isCodexDesktopLauncher, loadConfig, patchConfig, resolveEffectiveConfig, stripJsoncComments, systemMemoryPressure } from './config.js';
import { IDE_APP_KEYS, IDE_IDS, IDE_CAPABILITIES, PRIMARY_IDE_IDS, normalizeIdeId } from './ide_registry.js';
import { patchOpenCodeDesktopAsar, unpatchOpenCodeDesktopAsar } from './asar_patcher.js';
import { renderBrowserI18nScript } from './ui_i18n.js';
import { resolveUserPorts } from './user_ports.js';
import uiBundle from './ui_bundle.cjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_SKILL_DIR = path.resolve(__dirname, '..', 'skills', 'crossmem');
const BUNDLED_SKILL_PATH = path.join(BUNDLED_SKILL_DIR, 'SKILL.md');
const BUNDLED_SMARTCOMPACT_SKILL_PATH = path.resolve(__dirname, '..', 'skills', 'smartcompact', 'SKILL.md');
const BUNDLED_REFS_DIR = path.join(BUNDLED_SKILL_DIR, 'references');
const BUNDLED_PROMPT_PATH = path.join(BUNDLED_SKILL_DIR, 'prompts', 'crossmem.md');
const BUNDLED_EXTRA_PROMPTS = Object.freeze(['crossmem-setup.md', 'crossmem-chat.md', 'smartcompact.md']);

/**
 * Resolves a stable, update-invariant path to `bin/crossmem.js` so IDE hook definitions
 * (especially Codex `$CODEX_HOME/hooks.json` trust hashes) remain byte-identical across
 * CrossMem updates and never force users to re-approve hook trust unnecessarily.
 */
export function resolveStableCrossmemBinPath(explicitBin = '') {
  if (explicitBin) return path.resolve(explicitBin);
  const localBin = path.resolve(__dirname, '..', 'bin', 'crossmem.js');
  const canonicalInstalled = path.join(getCrossmemHome(), 'app', 'bin', 'crossmem.js');
  const normLocal = localBin.replace(/\\/g, '/').toLowerCase();
  const isEphemeralCache = /\/_npx\/|\/\.npm\/|\/npm-cache\/|\/\.cache\/|\/temp\/|\/tmp\//.test(normLocal);
  if (isEphemeralCache && fs.existsSync(canonicalInstalled)) {
    return path.resolve(canonicalInstalled);
  }
  return localBin;
}

const MANAGED_SMARTCOMPACT_MARKER_RE = /CrossMem|memory_app_open/i;

function removeBundledManagedFile(filePath, dryRun = false) {
  if (!fs.existsSync(filePath)) return { removed: false, changed: false, path: filePath };
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    if (!MANAGED_SMARTCOMPACT_MARKER_RE.test(text)) {
      return { removed: false, changed: false, reason: 'unmanaged_custom_file', path: filePath };
    }
    if (dryRun) return { removed: true, changed: true, dryRun: true, path: filePath };
    fs.rmSync(filePath, { force: true });
    return { removed: true, changed: true, path: filePath };
  } catch {
    return { removed: false, changed: false, path: filePath };
  }
}

function removeBundledManagedSkillDir(skillDir, dryRun = false) {
  const res = removeBundledManagedFile(path.join(skillDir, 'SKILL.md'), dryRun);
  if (!dryRun && res.removed) {
    try {
      if (fs.existsSync(skillDir) && fs.readdirSync(skillDir).length === 0) {
        fs.rmdirSync(skillDir);
      }
    } catch {}
  }
  return res;
}

function syncSlashPrompts(destDir, dryRun = false, { includeSmartCompact = true } = {}) {
  const main = syncExactFile(BUNDLED_PROMPT_PATH, path.join(destDir, 'crossmem.md'), dryRun);
  let changed = Boolean(main.changed);
  const extras = [];
  for (const name of BUNDLED_EXTRA_PROMPTS) {
    if (!includeSmartCompact && name === 'smartcompact.md') {
      const rm = removeBundledManagedFile(path.join(destDir, name), dryRun);
      if (rm.changed) changed = true;
      continue;
    }
    const src = path.join(BUNDLED_SKILL_DIR, 'prompts', name);
    if (!fs.existsSync(src)) continue;
    const r = syncExactFile(src, path.join(destDir, name), dryRun);
    if (r.changed) changed = true;
    extras.push(r);
  }
  return { ...main, changed, extras };
}

function syncExactFile(srcPath, destPath, dryRun = false) {
  if (!fs.existsSync(srcPath)) return { installed: false, reason: 'source_missing', path: destPath };
  const src = fs.readFileSync(srcPath, 'utf8');
  if (fs.existsSync(destPath) && fs.readFileSync(destPath, 'utf8') === src) {
    return { installed: true, changed: false, path: destPath };
  }
  if (dryRun) return { installed: true, changed: true, dryRun: true, path: destPath };
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, src, 'utf8');
  return { installed: true, changed: true, path: destPath };
}

function syncReferencesDir(destRefsDir, dryRun = false) {
  if (!fs.existsSync(BUNDLED_REFS_DIR)) return { installed: false, changed: false, files: [] };
  const entries = fs.readdirSync(BUNDLED_REFS_DIR, { withFileTypes: true })
    .filter((d) => d.isFile() && /\.(md|txt|json)$/i.test(d.name));
  const files = [];
  let changed = false;
  for (const ent of entries) {
    const res = syncExactFile(path.join(BUNDLED_REFS_DIR, ent.name), path.join(destRefsDir, ent.name), dryRun);
    if (res.changed) changed = true;
    files.push(res);
  }
  return { installed: files.length > 0, changed, count: files.length, files };
}

function syncSkillFile(destSkillPath, dryRun = false) {
  const main = syncExactFile(BUNDLED_SKILL_PATH, destSkillPath, dryRun);
  const refs = syncReferencesDir(path.join(path.dirname(destSkillPath), 'references'), dryRun);
  return {
    ...main,
    changed: Boolean(main.changed || refs.changed),
    referencesCount: refs.count || 0,
  };
}

function syncCodexSkillBundle(codexHome, dryRun = false) {
  const destDir = path.join(codexHome, 'skills', 'crossmem');
  const main = syncExactFile(BUNDLED_SKILL_PATH, path.join(destDir, 'SKILL.md'), dryRun);
  const refs = syncReferencesDir(path.join(destDir, 'references'), dryRun);
  const agentYaml = syncExactFile(
    path.join(BUNDLED_SKILL_DIR, 'agents', 'openai.yaml'),
    path.join(destDir, 'agents', 'openai.yaml'),
    dryRun
  );
  const iconSm = syncExactFile(
    path.join(BUNDLED_SKILL_DIR, 'assets', 'crossmem-small.svg'),
    path.join(destDir, 'assets', 'crossmem-small.svg'),
    dryRun
  );
  const iconLg = syncExactFile(
    path.join(BUNDLED_SKILL_DIR, 'assets', 'crossmem.svg'),
    path.join(destDir, 'assets', 'crossmem.svg'),
    dryRun
  );
  const slashPrompt = syncSlashPrompts(path.join(codexHome, 'prompts'), dryRun, { includeSmartCompact: false });
  return {
    ...main,
    changed: Boolean(main.changed || refs.changed || agentYaml.changed || iconSm.changed || iconLg.changed || slashPrompt.changed),
    referencesCount: refs.count || 0,
    codexAgentCard: agentYaml,
    slashPrompt,
  };
}

/**
 * Lightweight idempotent skill refresher (SKILL.md + lazy references/*.md + slash prompts)
 * for primary IDEs. Beta clients require explicit selection. Never modifies MCP configs.
 */
export function syncBundledCrossmemSkills(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const dryRun = Boolean(opts.dryRun);
  const loc = discoverSourceLocations(cfg);
  const home = opts.homeDir || os.homedir();
  const out = { ok: true, dryRun, synced: {} };

  const agySkillsRoot = path.join(home, '.gemini', 'config', 'skills');
  if (opts.forceAll || loc.agy.exists || fs.existsSync(path.join(home, '.gemini', 'config'))) {
    const sk = syncSkillFile(path.join(agySkillsRoot, 'crossmem', 'SKILL.md'), dryRun);
    // AntiGravity uses our native 0-token /smartcompact overlay; remove legacy duplicate skill if present.
    const sc = removeBundledManagedSkillDir(path.join(agySkillsRoot, 'smartcompact'), dryRun);
    out.synced.antigravity = { ...sk, changed: Boolean(sk.changed || sc.changed), smartCompactSkill: sc };
  }
  const codexHome = opts.codexHome || loc.codex.home;
  if (codexHome && (opts.forceAll || loc.codex.exists || fs.existsSync(codexHome))) {
    const cx = syncCodexSkillBundle(codexHome, dryRun);
    // Codex Desktop uses our native 0-token /smartcompact overlay; remove legacy duplicate skill if present.
    const sc = removeBundledManagedSkillDir(path.join(codexHome, 'skills', 'smartcompact'), dryRun);
    out.synced.codex = { ...cx, changed: Boolean(cx.changed || sc.changed), smartCompactSkill: sc };
  }
  const claudeDir = opts.claudeConfigDir || loc.claude.configDir;
  if (claudeDir && (opts.forceAll || !IDE_CAPABILITIES.claude.beta || opts.claudeConfigDir) && (opts.forceAll || fs.existsSync(claudeDir))) {
    const sk = syncSkillFile(path.join(claudeDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
    const sc = syncExactFile(BUNDLED_SMARTCOMPACT_SKILL_PATH, path.join(claudeDir, 'skills', 'smartcompact', 'SKILL.md'), dryRun);
    const cmd = syncSlashPrompts(path.join(claudeDir, 'commands'), dryRun);
    out.synced.claude = { ...sk, changed: Boolean(sk.changed || sc.changed || cmd.changed), slashCommand: cmd, smartCompactSkill: sc };
  }
  const opencodeDir = opts.opencodeConfigDir || loc.opencode?.configDir;
  if (opencodeDir && (opts.forceAll || loc.opencode?.exists || fs.existsSync(opencodeDir))) {
    const sk = syncSkillFile(path.join(opencodeDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
    const sc = syncExactFile(BUNDLED_SMARTCOMPACT_SKILL_PATH, path.join(opencodeDir, 'skills', 'smartcompact', 'SKILL.md'), dryRun);
    const cmd = syncSlashPrompts(path.join(opencodeDir, 'command'), dryRun);
    out.synced.opencode = { ...sk, changed: Boolean(sk.changed || sc.changed || cmd.changed), slashCommand: cmd, smartCompactSkill: sc };
  }
  const kiroHome = opts.kiroConfigDir || loc.kiro?.home;
  if (kiroHome && (opts.forceAll || !IDE_CAPABILITIES.kiro.beta || opts.kiroConfigDir) && (opts.forceAll || loc.kiro?.exists || fs.existsSync(kiroHome))) {
    out.synced.kiro = syncSkillFile(path.join(kiroHome, 'skills', 'crossmem', 'SKILL.md'), dryRun);
  }
  return out;
}

function backupFile(filePath) {
  if (!fs.existsSync(filePath)) return '';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const bak = `${filePath}.crossmem-bak-${stamp}`;
  // Wizard, upgrade and rollback can run in the same second.
  for (let n = 0; ; n++) {
    const target = n ? bak + '-' + n : bak;
    try { fs.copyFileSync(filePath, target, fs.constants.COPYFILE_EXCL); return target; }
    catch (err) { if (err.code !== 'EEXIST') throw err; }
  }
}

const isMcpObject = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const readMcpJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

// A hook may work without a server. Only a missing entry can be safely added by the wizard.
export function inspectAntigravityMcp(file) {
  let mcpState = 'missing';
  let featuresConfigured = false;
  try {
    if (file && fs.existsSync(file)) {
      const obj = readMcpJson(file);
      if (!isMcpObject(obj) || ('mcpServers' in obj && !isMcpObject(obj.mcpServers))) throw Error();
      const servers = obj.mcpServers || {};
      featuresConfigured = Object.entries(servers).some(([key, server]) =>
        /antigravity-features/i.test(key) && isMcpObject(server) && server.disabled !== true && server.enabled !== false);
      if (Object.hasOwn(servers, 'crossmem')) {
        const entry = servers.crossmem;
        if (!isMcpObject(entry)) throw Error();
        if (entry.disabled === true || entry.enabled === false) mcpState = 'disabled';
        else if ([entry.command, entry.serverUrl, entry.url].some(value => typeof value === 'string' && value.trim())) mcpState = 'configured';
        else mcpState = 'invalid';
      }
    }
  } catch { mcpState = 'invalid'; }
  return { mcpState, mcpConfigured: mcpState === 'configured', mcpDisabled: mcpState === 'disabled', featuresConfigured };
}

function patchJsonMcpConfig(configPath, entry, dryRun = false) {
  let obj = {};
  if (fs.existsSync(configPath)) {
    obj = readMcpJson(configPath);
  }
  if (!obj.mcpServers || typeof obj.mcpServers !== 'object') {
    obj.mcpServers = {};
  }
  const already = JSON.stringify(obj.mcpServers.crossmem) === JSON.stringify(entry);
  if (already) return { changed: false, path: configPath, reason: 'already_configured' };
  if (dryRun) return { changed: true, dryRun: true, path: configPath };

  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const backup = backupFile(configPath);
  obj.mcpServers.crossmem = entry;
  const tmp = `${configPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, configPath);
  return { changed: true, path: configPath, backup };
}

function escapeTomlString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function patchCodexToml(configTomlPath, command, args, dryRun = false) {
  const raw = fs.existsSync(configTomlPath) ? fs.readFileSync(configTomlPath, 'utf8') : '';
  if (/^\s*\[mcp_servers\.crossmem\]\s*$/m.test(raw)) {
    return { changed: false, path: configTomlPath, reason: 'already_configured' };
  }
  const block = [
    '',
    '[mcp_servers.crossmem]',
    `command = ${escapeTomlString(command)}`,
    `args = [${args.map(escapeTomlString).join(', ')}]`,
    '',
  ].join('\n');

  if (dryRun) return { changed: true, dryRun: true, path: configTomlPath, preview: block.trim() };

  fs.mkdirSync(path.dirname(configTomlPath), { recursive: true });
  const backup = backupFile(configTomlPath);
  const next = (raw.endsWith('\n') || raw === '' ? raw : raw + '\n') + block;
  const tmp = `${configTomlPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, next, 'utf8');
  fs.renameSync(tmp, configTomlPath);
  return { changed: true, path: configTomlPath, backup };
}

const CROSSMEM_SIDECAR_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 3A3.5 3.5 0 0 0 6 6.5a3 3 0 0 0-2.5 3A3.5 3.5 0 0 0 5 15.8V17a3 3 0 0 0 3 3h1.5V3Z"/><path d="M14.5 3A3.5 3.5 0 0 1 18 6.5a3 3 0 0 1 2.5 3A3.5 3.5 0 0 1 19 15.8V17a3 3 0 0 1-3 3h-1.5V3Z"/><path d="M9.5 9h5"/><path d="M9.5 14h5"/></svg>\n`;

export function isRemoteSshServerEnv(env = process.env, platform = process.platform) {
  if (!env || typeof env !== 'object') return false;
  if (env.CROSSMEM_REMOTE_SSH === '0' || env.ANTIGRAVITY_REMOTE_SSH === '0') return false;
  if (env.CROSSMEM_REMOTE_SSH === '1' || env.ANTIGRAVITY_REMOTE_SSH === '1') return true;
  if (env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY) return true;
  if (platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY && !env.CI && !env.NODE_TEST_CONTEXT) return true;
  return false;
}

export function getAntigravitySidecarPluginDir(customHome = '') {
  const home = customHome || os.homedir();
  return path.join(home, '.gemini', 'config', 'plugins', 'crossmem-pane');
}

/**
 * Detects whether AntiGravity Features v2 (Toolkit) is already installed on this machine
 * by checking AntiGravity's MCP config (`antigravity-features-v2` entry) and verifying its folder.
 */
export function detectAntigravityFeaturesInstalled(cfg = loadConfig(), opts = {}) {
  const home = opts.homedir || os.homedir();
  const mcpCandidates = opts.mcpConfigPath
    ? [opts.mcpConfigPath]
    : (opts.homedir
      ? [
          path.join(home, '.gemini', 'antigravity', 'mcp_config.json'),
          path.join(home, '.gemini', 'config', 'mcp_config.json'),
        ]
      : [
          discoverSourceLocations(cfg)?.agy?.mcpConfig || '',
          path.join(home, '.gemini', 'antigravity', 'mcp_config.json'),
          path.join(home, '.gemini', 'config', 'mcp_config.json'),
        ].filter(Boolean));

  for (const cfgPath of new Set(mcpCandidates)) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const obj = readMcpJson(cfgPath);
      const servers = obj?.mcpServers && typeof obj.mcpServers === 'object' ? obj.mcpServers : {};
      for (const [name, def] of Object.entries(servers)) {
        // CrossMem's bundled executable lives below antigravity-features-v2
        // too. Its path does not imply an enabled Features daemon.
        if (name === 'crossmem' || def?.disabled === true || def?.enabled === false) continue;
        const args = Array.isArray(def?.args) ? def.args.map(String) : [];
        const isFeaturesName = /antigravity-features/i.test(name);
        const scriptArg = args.find((a) => /antigravity-features/i.test(a) && /\.m?js$/i.test(a));
        if (!isFeaturesName && !scriptArg) continue;
        const entryPath = scriptArg || args.find((a) => /\.m?js$/i.test(a)) || '';
        const dir = entryPath ? path.dirname(path.resolve(entryPath)) : '';
        if (dir && !fs.existsSync(dir)) continue;
        let version = '';
        if (dir) {
          for (const vf of ['version.json', 'package.json']) {
            try {
              const p = path.join(dir, vf);
              if (fs.existsSync(p)) {
                const parsed = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
                if (parsed?.version) { version = String(parsed.version).trim(); break; }
              }
            } catch {}
          }
        }
        return { installed: true, version, dir, mcpConfig: cfgPath };
      }
    } catch {}
  }
  return { installed: false, version: '', dir: '', mcpConfig: '' };
}

/**
 * Installs or cleanly removes the chat-bound AntiGravity Sidecar plugin (`~/.gemini/config/plugins/crossmem-pane/`).
 * - Uses ONLY `SIDECAR_UI_ENTRYPOINT_AUX_PANE` (strictly chat-bound like Swarm/«Рой», NEVER global sidebar!).
 * - Automatically removed when AntiGravity Features v2 is installed so the user never sees duplicate UI!
 */
export function syncAntigravitySidecarPlugin(opts = {}) {
  const pluginDir = opts.pluginDir || getAntigravitySidecarPluginDir(opts.homedir);
  const dryRun = Boolean(opts.dryRun);
  const remove = Boolean(opts.remove);

  if (remove) {
    const existed = fs.existsSync(pluginDir);
    if (existed && !dryRun) {
      try { fs.rmSync(pluginDir, { recursive: true, force: true }); } catch {}
    }
    return { ok: true, action: existed ? 'removed' : 'absent', pluginDir, dryRun };
  }

  const appRoot = opts.appRoot ? path.resolve(opts.appRoot) : path.resolve(__dirname, '..');
  const sidecarEntry = path.join(appRoot, 'src', 'agy_sidecar.js');
  if (!fs.existsSync(sidecarEntry)) {
    return { ok: false, action: 'skipped', reason: 'sidecar_entry_missing', pluginDir, sidecarEntry };
  }

  const pluginJson = {
    name: 'crossmem-pane',
    displayName: 'CrossMem',
    description: 'Chat-bound CrossMem project memory, Smart /compact & cross-IDE search.',
    logo: 'assets/logo.svg',
  };
  const sidecarJson = {
    command: process.execPath,
    args: ['--no-warnings', sidecarEntry],
    restart_policy: 'always',
    display_name: 'CrossMem',
    description: 'Live chat-bound CrossMem Chronicle memory, Smart /compact, search and model settings for the current conversation.',
    has_web_ui: true,
    agent_permissions: {
      allows_user_interactions: true,
    },
    ui_config: {
      display_name: 'CrossMem',
      views: [
        {
          path: '/',
          entrypoint: 'SIDECAR_UI_ENTRYPOINT_AUX_PANE',
          title: 'CrossMem',
        },
      ],
    },
  };

  if (dryRun) {
    return { ok: true, action: 'would_install', pluginDir, sidecarEntry, dryRun: true };
  }

  const assetsDir = path.join(pluginDir, 'assets');
  const sidecarDir = path.join(pluginDir, 'sidecars', 'crossmem_panel');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(sidecarDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'plugin.json'), JSON.stringify(pluginJson, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(assetsDir, 'logo.svg'), CROSSMEM_SIDECAR_LOGO_SVG, 'utf8');
  fs.writeFileSync(path.join(sidecarDir, 'sidecar.json'), JSON.stringify(sidecarJson, null, 2) + '\n', 'utf8');
  return { ok: true, action: 'installed', pluginDir, sidecarEntry };
}

/**
 * Inspect installed Desktop apps (AntiGravity, Codex Desktop, Claude Desktop incl. Windows MSIX)
 * and optionally register `crossmem` MCP server safely (always creates a timestamped backup first).
 */
export function detectOpenCodeDesktopExe(homeDir = os.homedir()) {
  const candidates = [];
  if (process.platform === 'win32') {
    for (const la of new Set([process.env.LOCALAPPDATA, path.join(homeDir, 'AppData', 'Local')].filter(Boolean))) {
      candidates.push(
        path.join(la, 'Programs', 'ai.opencode.desktop', 'OpenCode.exe'),
        path.join(la, 'Programs', 'OpenCode', 'OpenCode.exe'),
        path.join(la, 'opencode', 'OpenCode.exe'),
      );
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/OpenCode.app/Contents/MacOS/OpenCode',
      path.join(homeDir, 'Applications', 'OpenCode.app', 'Contents', 'MacOS', 'OpenCode'),
    );
  } else {
    candidates.push(
      '/opt/OpenCode/opencode',
      '/usr/bin/opencode-desktop',
      path.join(homeDir, '.local', 'bin', 'opencode-desktop'),
    );
  }
  for (const c of candidates) {
    try { if (c && fs.statSync(c, { throwIfNoEntry: false })?.isFile()) return c; } catch {}
  }
  return '';
}

function hasOpencodeMcpKey(configPath, serverName = 'crossmem') {
  if (!configPath || !fs.existsSync(configPath)) return false;
  try {
    const obj = JSON.parse(stripJsoncComments(fs.readFileSync(configPath, 'utf8') || '{}'));
    return Boolean(obj?.mcp && obj.mcp[serverName]);
  } catch {
    return false;
  }
}

function patchOpencodeJsonMcp(configPath, command, args, dryRun = false) {
  let obj = {};
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    if (raw.trim()) {
      try {
        obj = JSON.parse(stripJsoncComments(raw));
      } catch {
        return { ok: false, changed: false, path: configPath, error: 'Existing opencode.json contains invalid JSON; refusing to overwrite.' };
      }
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) obj = {};
  if (!obj.$schema) obj.$schema = 'https://opencode.ai/config.json';
  if (!obj.mcp || typeof obj.mcp !== 'object' || Array.isArray(obj.mcp)) obj.mcp = {};
  const entry = {
    type: 'local',
    command: [command, ...args],
    enabled: true,
  };
  if (JSON.stringify(obj.mcp.crossmem) === JSON.stringify(entry)) {
    return { ok: true, changed: false, path: configPath, reason: 'already_configured' };
  }
  if (dryRun) return { ok: true, changed: true, dryRun: true, path: configPath };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const backup = backupFile(configPath);
  obj.mcp.crossmem = entry;
  const tmp = `${configPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, configPath);
  return { ok: true, changed: true, path: configPath, backup };
}

function removeOpencodeJsonMcpKey(configPath, serverName = 'crossmem', dryRun = false) {
  if (!configPath || !fs.existsSync(configPath)) return { ok: true, removed: false, skipped: true };
  try {
    const obj = JSON.parse(stripJsoncComments(fs.readFileSync(configPath, 'utf8') || '{}'));
    if (!obj?.mcp || !Object.prototype.hasOwnProperty.call(obj.mcp, serverName)) {
      return { ok: true, removed: false };
    }
    if (dryRun) return { ok: true, removed: true, dryRun: true, configPath };
    const backupPath = backupFile(configPath);
    delete obj.mcp[serverName];
    const tmp = `${configPath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, configPath);
    return { ok: true, removed: true, configPath, backupPath };
  } catch (err) {
    return { ok: false, removed: false, error: err?.message || String(err) };
  }
}

export function getOpencodePluginHookStatus(customPluginPath = '') {
  const pluginPath = customPluginPath || discoverSourceLocations(loadConfig()).opencode?.pluginFile || path.join(os.homedir(), '.config', 'opencode', 'plugin', 'crossmem.js');
  if (!fs.existsSync(pluginPath)) {
    return { ok: true, pluginPath, exists: false, installed: false, enabled: false, mode: 'on_demand', hasStop: false };
  }
  try {
    const raw = fs.readFileSync(pluginPath, 'utf8');
    const modeMatch = raw.match(/const CROSSMEM_INJECT_MODE = '([^']+)'/);
    const recMatch = raw.match(/const CROSSMEM_RECORD_ENABLED = (true|false)/);
    const mode = modeMatch ? modeMatch[1] : 'on_demand';
    const recordEnabled = recMatch ? recMatch[1] === 'true' : true;
    const enabled = mode !== 'on_demand' || recordEnabled;
    return {
      ok: true,
      pluginPath,
      exists: true,
      installed: true,
      enabled,
      injectEnabled: mode === 'every_turn' || mode === 'session_start',
      mode,
      hasStop: recordEnabled,
    };
  } catch (err) {
    return { ok: false, pluginPath, exists: true, installed: false, enabled: false, error: err?.message || String(err) };
  }
}

/**
 * Installs, updates, or removes the zero-dependency OpenCode lifecycle plugin
 * (`~/.config/opencode/plugin/crossmem.js`) for Pre-Turn Radar injection & background Chronicle recording.
 */
export function configureOpencodePluginHook(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const recordEnabled = opts.recordEnabled !== false;
  const pluginPath = opts.pluginPath
    || discoverSourceLocations(loadConfig()).opencode?.pluginFile
    || path.join(os.homedir(), '.config', 'opencode', 'plugin', 'crossmem.js');
  const binScript = resolveStableCrossmemBinPath(opts.binScript);
  const nodeExe = process.execPath;
  const dryRun = Boolean(opts.dryRun);

  if (cleanMode === 'on_demand' && !recordEnabled) {
    if (!fs.existsSync(pluginPath)) return { ok: true, pluginPath, removed: false, mode: 'on_demand', enabled: false };
    if (dryRun) return { ok: true, pluginPath, removed: true, dryRun: true, mode: 'on_demand', enabled: false };
    const backupPath = backupFile(pluginPath);
    try { fs.unlinkSync(pluginPath); } catch {}
    return { ok: true, pluginPath, removed: true, backupPath, mode: 'on_demand', enabled: false };
  }

  const pluginSrc = `// CrossMem OpenCode Lifecycle Plugin (auto-managed by crossmem setup --target opencode)
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const CROSSMEM_NODE = ${JSON.stringify(nodeExe)};
const CROSSMEM_BIN = ${JSON.stringify(binScript)};
const CROSSMEM_INJECT_MODE = '${cleanMode}';
const CROSSMEM_RECORD_ENABLED = ${recordEnabled ? 'true' : 'false'};
const CROSSMEM_DEFAULT_CORE_PORT = ${Number(resolveUserPorts().corePort) || 39229};
const CROSSMEM_OWNER_ID = ${JSON.stringify(resolveUserPorts().ownerId || 'legacy-default')};

// V2 places its native summary in the first model message. Only collapse
// an entire, unchanged, previously approved handoff that appears there as
// a standalone statement. A paraphrase or partial summary is insufficient.
function nativeHandoff(text, receipt, first) {
  if (!receipt || first?.role !== 'user') return text;
  const body = Array.isArray(first.content) ? first.content[0]?.text : first.content;
  if (typeof body !== 'string' || !body.startsWith('<conversation-checkpoint>\\n')) return text;
  const summary = body.match(/\\n<summary>\\n([\\s\\S]*?)\\n<\\/summary>\\n<\\/conversation-checkpoint>\\s*$/)?.[1];
  if (!summary) return text;
  for (const header of text.matchAll(/^### \\[HND-[A-F0-9]+\\] [^\\n]*\\[(?:CHAT_)?HANDOFF\\]\\n/gm)) {
    const start = header.index + header[0].length;
    const end = start + receipt.size;
    if (end < text.length && text[end] !== '\\n') continue;
    const approved = text.slice(start, end);
    if (approved.length !== receipt.size || createHash('sha256').update(approved).digest('hex') !== receipt.hash) continue;
    const native = '\\n' + summary + '\\n';
    if (['', '- ', '* '].some(prefix => native.includes('\\n' + prefix + approved + '\\n'))) {
      return text.slice(0, start) + '(included in the native conversation summary)' + text.slice(end);
    }
  }
  return text;
}

const failures = path.join(process.env.CROSSMEM_HOME || path.join(os.homedir(), '.crossmem'), 'locks', 'opencode-hook-error.json');

function recordFailure(reason) {
  try {
    fs.mkdirSync(path.dirname(failures), { recursive: true });
    fs.writeFileSync(failures, JSON.stringify({ ts: Date.now(), reason }), { mode: 0o600 });
  } catch {}
}

async function runContextHook(payload, event = 'PreInvocation') {
  try {
    const stdout = await new Promise((resolve, reject) => {
      const child = execFile(CROSSMEM_NODE, ['--no-warnings', CROSSMEM_BIN, 'hook', '--event', event, '--source', 'opencode'], {
        encoding: 'utf8', timeout: 4000, windowsHide: true,
      }, (error, out) => error ? reject(error) : resolve(out));
      child.stdin?.on('error', reject);
      child.stdin?.end(JSON.stringify(payload));
    });
    const parsed = JSON.parse(String(stdout || '').trim());
    // Older CLIs may return the normal project showcase on an unknown event.
    // Never pass that to the compactor in place of the approved checkpoint.
    if (event === 'CompactCheckpoint' && parsed?.hookSpecificOutput?.hookEventName !== event) {
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !Object.keys(parsed).length) return '';
      throw new SyntaxError();
    }
    const text = parsed?.hookSpecificOutput?.additionalContext ?? parsed?.systemMessage ?? '';
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof text !== 'string') throw new SyntaxError();
    try { fs.unlinkSync(failures); } catch {}
    return text.trim();
  } catch (error) {
    recordFailure(error instanceof SyntaxError ? 'invalid_output' : error.killed || error.code === 'ETIMEDOUT' ? 'hook_timeout' : 'hook_failed');
    return null;
  }
}

async function triggerStopCrystallizer(payload) {
  try {
    // Wait for the short queue hand-off only. A detached stdin pipe can be
    // torn down by the CLI before it delivers Stop on Windows.
    const args = ['--no-warnings', CROSSMEM_BIN, 'hook', '--event', 'Stop', '--source', 'opencode'];
    if (process.argv.includes('--stdio') || process.argv.includes('run')) {
      // The one-shot server exits without calling the async plugin disposer.
      execFileSync(CROSSMEM_NODE, args, { input: JSON.stringify(payload), timeout: 4000, windowsHide: true });
      return;
    }
    await new Promise((resolve, reject) => {
      const child = execFile(CROSSMEM_NODE, args, {
        encoding: 'utf8', timeout: 4000, windowsHide: true,
      }, error => error ? reject(error) : resolve());
      child.stdin?.on('error', reject);
      child.stdin?.end(JSON.stringify(payload));
    });
  } catch (error) {
    recordFailure(error.killed || error.code === 'ETIMEDOUT' ? 'stop_timeout' : 'stop_failed');
  }
}

function readActiveCorePort() {
  try {
    const lockFile = path.join(process.env.CROSSMEM_HOME || path.join(os.homedir(), '.crossmem'), 'locks', 'core-daemon.json');
    if (fs.existsSync(lockFile)) {
      const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
      const p = Number(lock?.port || 0);
      if (p >= 1024 && p <= 65535 && (!lock?.ownerId || CROSSMEM_OWNER_ID === 'legacy-default' || lock.ownerId === CROSSMEM_OWNER_ID)) {
        return p;
      }
    }
  } catch {}
  return Number(process.env.CROSSMEM_DAEMON_PORT || CROSSMEM_DEFAULT_CORE_PORT) || 39229;
}

function ensureCoreDaemonInBackground() {
  if (process.env.CROSSMEM_NO_DAEMON === '1') return;
  try {
    const port = readActiveCorePort();
    fetch(\`http://127.0.0.1:\${port}/api/daemon/health\`, { cache: 'no-store' })
      .then((r) => {
        if (!r || !r.ok) throw new Error('down');
        return typeof r.json === 'function' ? r.json().catch(() => null) : null;
      })
      .then((d) => {
        if (d && (d.ok === false || (d.ownerId && CROSSMEM_OWNER_ID !== 'legacy-default' && d.ownerId !== CROSSMEM_OWNER_ID))) {
          throw new Error('foreign_or_down');
        }
      })
      .catch(() => {
        try {
          const child = spawn(CROSSMEM_NODE, ['--no-warnings', CROSSMEM_BIN, 'daemon', 'start'], {
            detached: true,
            windowsHide: true,
            stdio: 'ignore',
          });
          child.unref();
        } catch {}
      });
  } catch {}
}

export const CrossMemPlugin = async ({ directory }) => {
  const cwd = String(directory || process.cwd() || '');
  const seenSessions = new Set();
  const current = new Map();
  const compacting = new Map();
  ensureCoreDaemonInBackground();
  return {
    'experimental.session.compacting': async (input, output) => {
      if (CROSSMEM_INJECT_MODE === 'on_demand' || !Array.isArray(output?.context)) return;
      const id = input?.sessionID;
      if (typeof id !== 'string' || !id || /[:\\s]/u.test(id) || !directory || !path.isAbsolute(cwd)) return;
      // Share only a pending read. A later compaction may have a different
      // approved draft or a stricter visibility policy for the same chat.
      if (!compacting.has(id)) {
        const pending = runContextHook({
          source: 'opencode', conversation_id: 'opencode:' + id, cwd, workspace: cwd,
        }, 'CompactCheckpoint').finally(() => compacting.delete(id));
        compacting.set(id, pending);
      }
      const text = await compacting.get(id);
      if (!text) return;
      const context = '<crossmem_checkpoint>\\n' + text + '\\n</crossmem_checkpoint>';
      if (!output.context.includes(context)) output.context.push(context);
    },
    'experimental.chat.messages.transform': async (input, output) => {
      if (CROSSMEM_INJECT_MODE === 'on_demand') return;
      const msgs = Array.isArray(output?.messages) ? output.messages : [];
      if (!msgs.length) return;
      const lastUser = [...msgs].reverse().find((m) => (m?.info?.role || m?.role) === 'user');
      if (!Array.isArray(lastUser?.parts)) return;
      const sessionId = String(input?.sessionID || input?.sessionId || lastUser.info?.sessionID || msgs[0]?.info?.sessionID || '');
      const messageId = String(lastUser.info?.id || lastUser.id || input?.messageID || '');
      const prev = sessionId && current.get(sessionId);
      if (prev?.part && lastUser.parts.some(p => p?.text === prev.part)) return;
      const prompt = lastUser.parts.filter(p => p?.type === 'text').map(p => p.text).filter(Boolean).join('\\n');
      const digest = createHash('sha256').update(prompt).digest('hex');
      const same = prev && prev.digest === digest && (messageId ? prev.messageId === messageId : prev.user === lastUser);
      let turn = prev;
      if (!same) {
        if (CROSSMEM_INJECT_MODE === 'session_start' && sessionId && seenSessions.has(sessionId)) return;
        const result = runContextHook({
          conversation_id: sessionId ? ('opencode:' + sessionId) : '',
          message_id: messageId, cwd, workspace: cwd, prompt, source: 'opencode',
        });
        turn = { digest, messageId, user: messageId ? null : lastUser, result };
        if (sessionId) current.set(sessionId, turn);
      }
      const injected = await turn.result;
      if (injected === null) {
        if (current.get(sessionId) === turn) current.delete(sessionId);
        return;
      }
      if (injected) {
        if (sessionId && CROSSMEM_INJECT_MODE === 'session_start') seenSessions.add(sessionId);
        turn.part = '<crossmem_context>\\n' + nativeHandoff(injected, input?.receipt, input?.first) + '\\n</crossmem_context>';
        if (!lastUser.parts.some(p => p?.text === turn.part)) lastUser.parts.unshift({ type: 'text', text: turn.part });
      }
    },
    event: async ({ event }) => {
      if (!event) return;
      const sessionId = String(event.properties?.sessionID || event.properties?.sessionId || event.properties?.info?.id || '');
      if (event.type === 'session.idle' || event.type === 'session.deleted' || event.type === 'session.cancelled') current.delete(sessionId);
      if (event.type === 'session.deleted') seenSessions.delete(sessionId);
      if (!CROSSMEM_RECORD_ENABLED) return;
      if (event.type === 'session.idle') {
        await triggerStopCrystallizer({
          conversation_id: sessionId ? ('opencode:' + sessionId) : '',
          cwd,
          workspace: cwd,
          source: 'opencode',
        });
      }
    },
  };
};

// OpenCode v1 uses server(), v2 uses setup(). Only transform transient model
// input. Changing the v2 prompt hook would save injected memory in the chat.
export default {
  id: 'crossmem',
  server: CrossMemPlugin,
  async setup(ctx) {
    const plugin = await CrossMemPlugin({ directory: ctx.location?.directory });
    const active = new Set();
    const receipts = new Map();
    await ctx.session.hook('context', async (event) => {
      const sessionID = event.sessionID;
      if (!sessionID || !Array.isArray(event.messages)) return;
      const user = event.messages.findLast(m => m?.role === 'user');
      if (!user) return;
      active.add(sessionID);
      const parts = Array.isArray(user.content) ? user.content :
        typeof user.content === 'string' ? [{ type: 'text', text: user.content }] : null;
      if (!parts) return;
      await plugin['experimental.chat.messages.transform']({
        sessionID, receipt: receipts.get(sessionID), first: event.messages[0] !== user ? event.messages[0] : null,
      }, {
        messages: [{ role: 'user', id: user.id, parts }],
      });
      if (typeof user.content === 'string' && parts.length > 1) user.content = parts;
    });
    if (CROSSMEM_INJECT_MODE !== 'on_demand') {
      await ctx.session.hook('compaction', async (event) => {
        if (event?.result != null || !Array.isArray(event?.messages)) return;
        const output = { context: [] };
        await plugin['experimental.session.compacting'](event, output);
        const text = output.context[0];
        if (!text || event.result != null || event.messages.some(m => m?.role === 'user' &&
            (m.content === text || Array.isArray(m.content) && m.content.some(p => p?.text === text)))) return;
        // V2 appends its native summary prompt after this transient hook.
        // Use user data, never system instructions or a replacement result.
        event.messages.push({ role: 'user', content: [{ type: 'text', text }] });
        const approved = text.slice('<crossmem_checkpoint>\\n'.length, -'\\n</crossmem_checkpoint>'.length);
        receipts.set(event.sessionID, { size: approved.length, hash: createHash('sha256').update(approved).digest('hex') });
      });
    }
    const controller = new AbortController();
    const types = ['session.execution.succeeded', 'session.execution.failed', 'session.execution.interrupted',
      'session.deleted', 'session.idle'];
    const stream = (async () => {
      for await (const event of ctx.event.subscribe({ types, signal: controller.signal })) {
        const sessionID = event.data?.sessionID || event.properties?.sessionID;
        if (!sessionID) continue;
        if (event.type === 'session.deleted') receipts.delete(sessionID);
        // The stream can include sessions from other workspaces. Accept a
        // terminal event only once and only for a request handled here.
        if (!active.delete(sessionID) && event.type !== 'session.deleted') continue;
        const type = event.type === 'session.execution.succeeded' || event.type === 'session.idle'
          ? 'session.idle' : event.type === 'session.deleted' ? 'session.deleted' : 'session.cancelled';
        await plugin.event({ event: { type, properties: { sessionID } } });
      }
    })().catch(() => { if (!controller.signal.aborted) recordFailure('event_stream_failed'); });
    return async () => {
      controller.abort();
      await stream;
    };
  },
};
`;

  if (dryRun) {
    return { ok: true, dryRun: true, pluginPath, mode: cleanMode, enabled: true, hasStop: recordEnabled };
  }
  if (fs.existsSync(pluginPath) && fs.readFileSync(pluginPath, 'utf8') === pluginSrc) {
    return { ok: true, changed: false, pluginPath, backupPath: '', mode: cleanMode, enabled: true, hasStop: recordEnabled };
  }
  fs.mkdirSync(path.dirname(pluginPath), { recursive: true });
  const backupPath = fs.existsSync(pluginPath) ? backupFile(pluginPath) : '';
  fs.writeFileSync(pluginPath, pluginSrc, 'utf8');
  return { ok: true, changed: true, pluginPath, backupPath, mode: cleanMode, enabled: true, hasStop: recordEnabled };
}

// Several renderer/diagnostics transports can request the same overview in a
// burst. Cache the expensive PATH misses only, never a previous positive result
// or a config/hook status. There is no scheduled rescan.
let missingClients;
function clientProbe(force = false) {
  const key = [os.homedir(), process.env.LOCALAPPDATA, process.env.APPDATA, process.env.ProgramFiles, process.env.PATH].join('\0');
  const now = Date.now();
  if (force || missingClients?.key !== key || now >= missingClients.until) {
    missingClients = { key, until: now + 5000, ids: new Set() };
  }
  const { ids } = missingClients;
  return id => {
    // An IDE install can finish during a cached PATH miss in a long-lived
    // Core process. Recheck only the standard Windows install locations.
    if (ids.has(id)) return id === 'kiro-desktop' && process.platform === 'win32'
      ? findClientExecutable(id, { installedOnly: true }) : '';
    const file = findClientExecutable(id);
    if (!file) ids.add(id);
    return file;
  };
}

export function detectDesktopApps(cfg = loadConfig(), opts = {}) {
  const loc = opts.locations || discoverSourceLocations(cfg);
  const agyFeatures = detectAntigravityFeaturesInstalled(cfg);
  const sidecarDir = getAntigravitySidecarPluginDir();
  const sidecarInstalled = fs.existsSync(path.join(sidecarDir, 'plugin.json'));
  const executable = opts.findExecutable || clientProbe(opts.refreshClients);
  const opencodeDesktopExe = opts.opencodeDesktopExe ?? detectOpenCodeDesktopExe();
  const file = p => { try { return Boolean(p && fs.statSync(p, { throwIfNoEntry:false })?.isFile()); } catch { return false; } };
  const claudeCode = Boolean(executable('claude-code'));
  const claudeDesktop = Boolean(executable('claude-desktop'));
  const kiroDesktop = Boolean(executable('kiro-desktop'));
  const kiroCli = Boolean(executable('kiro-cli'));
  const codeSettings = file(loc.claude.codeMcpConfig) || file(loc.claude.settingsJson);
  const desktopSettings = file(loc.claude.desktopConfig);
  const codeMcp = hasJsonKey(loc.claude.codeMcpConfig, 'crossmem');
  const desktopMcp = hasJsonKey(loc.claude.desktopConfig, 'crossmem');
  return {
    antigravity: {
      detected: Boolean(executable('agy')),
      settingsAvailable: file(loc.agy.mcpConfig) || file(path.join(os.homedir(), '.gemini', 'config', 'hooks.json')),
      mcpConfig: loc.agy.mcpConfig,
      ...inspectAntigravityMcp(loc.agy.mcpConfig),
      historyDir: loc.agy.brainDir,
      historyAvailable: loc.agy.exists,
      featuresInstalled: agyFeatures.installed,
      featuresVersion: agyFeatures.version,
      featuresDir: agyFeatures.dir,
      sidecarInstalled,
      sidecarPluginDir: sidecarDir,
    },
    codex: {
      detected: Boolean(executable('codex')),
      settingsAvailable: file(loc.codex.configToml) || file(loc.codex.hooksJson),
      configToml: loc.codex.configToml,
      mcpConfigured: hasTomlSection(loc.codex.configToml, 'mcp_servers.crossmem'),
      hooksJson: loc.codex.hooksJson,
      hooks: getCodexHookStatus(loc.codex.hooksJson),
      historyDir: loc.codex.sessionsDir,
      historyAvailable: Boolean(loc.codex.sessionsDir && fs.existsSync(loc.codex.sessionsDir)),
    },
    claude: {
      beta: IDE_CAPABILITIES.claude.beta,
      detected: claudeDesktop || claudeCode,
      settingsAvailable: codeSettings || desktopSettings,
      desktopSettingsAvailable: desktopSettings,
      codeSettingsAvailable: codeSettings,
      desktopDetected: claudeDesktop,
      desktopConfig: loc.claude.desktopConfig,
      desktopMcpConfigured: desktopMcp,
      codeDetected: claudeCode,
      codeMcpConfig: loc.claude.codeMcpConfig,
      codeMcpConfigured: codeMcp,
      codeHooks: getClaudeCodeHookStatus(loc.claude.settingsJson),
      mcpConfigured: claudeCode ? codeMcp : claudeDesktop ? desktopMcp : (codeMcp || desktopMcp),
      codeHistoryDir: loc.claude.projectsDir,
      codeHistoryAvailable: loc.claude.projectsExist,
    },
    opencode: {
      beta: IDE_CAPABILITIES.opencode.beta,
      detected: Boolean(opencodeDesktopExe || executable('opencode')),
      settingsAvailable: file(loc.opencode?.configJson) || file(loc.opencode?.pluginFile),
      desktopDetected: Boolean(opencodeDesktopExe),
      desktopExe: opencodeDesktopExe,
      configJson: loc.opencode?.configJson || '',
      mcpConfigured: hasOpencodeMcpKey(loc.opencode?.configJson, 'crossmem'),
      pluginFile: loc.opencode?.pluginFile || '',
      pluginHook: getOpencodePluginHookStatus(loc.opencode?.pluginFile),
      dbPath: loc.opencode?.dbPath || '',
      dbExists: Boolean(loc.opencode?.dbExists),
      historyAvailable: Boolean(loc.opencode?.dbExists),
    },
    kiro: {
      beta: IDE_CAPABILITIES.kiro.beta,
      detected: kiroDesktop || kiroCli,
      desktopDetected: kiroDesktop,
      cliDetected: kiroCli,
      settingsAvailable: file(loc.kiro?.mcpConfig) || file(loc.kiro?.hookFile),
      home: loc.kiro?.home || '',
      mcpConfig: loc.kiro?.mcpConfig || '',
      mcpConfigured: hasJsonKey(loc.kiro?.mcpConfig, 'crossmem'),
      hookFile: loc.kiro?.hookFile || '',
      hooks: getKiroHookStatus(loc.kiro?.hookFile),
      historyDir: loc.kiro?.sessionsDir || '',
      historyAvailable: Boolean(loc.kiro?.sessionsExist),
    },
  };
}

function hasJsonKey(filePath, serverName) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    const obj = readMcpJson(filePath);
    return Boolean(obj?.mcpServers && obj.mcpServers[serverName]);
  } catch {
    return false;
  }
}

function hasTomlSection(filePath, section) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const escaped = section.replace(/\./g, '\\.');
    return new RegExp(`^\\s*\\[${escaped}\\]\\s*$`, 'm').test(raw);
  } catch {
    return false;
  }
}

export function configureDesktopApps(opts = {}) {
  const cfg = loadConfig();
  const loc = discoverSourceLocations(cfg);
  const explicit = opts.targets?.length > 0;
  const defaults = PRIMARY_IDE_IDS.map(id => IDE_CAPABILITIES[id].appKey);
  const targets = new Set((explicit ? opts.targets : defaults).map((t) => t.toLowerCase()));
  if (!explicit) {
    // Never revive an uninstalled IDE just because an earlier setup left a profile.
    const apps = detectDesktopApps(cfg, { locations: loc, refreshClients: true });
    for (const name of targets) if (!apps[name]?.detected) targets.delete(name);
    if (opts.forceKiro) targets.add('kiro');
    if (opts.forceOpencode) targets.add('opencode');
    if (opts.forceClaudeCode) targets.add('claude-code');
  }
  const dryRun = Boolean(opts.dryRun);
  const binScript = opts.binScript ? path.resolve(opts.binScript) : '';
  const command = opts.useNpx ? 'npx' : process.execPath;
  const args = opts.useNpx ? ['-y', 'crossmem'] : [binScript];

  const results = {};
  const installSkills = opts.skills !== false;
  const home = os.homedir();
  const agyFeatures = detectAntigravityFeaturesInstalled(cfg);
  const appRoot = binScript ? path.resolve(path.dirname(binScript), '..') : path.resolve(__dirname, '..');

  if (targets.has('antigravity') && (!explicit || loc.agy.exists || fs.existsSync(path.dirname(loc.agy.mcpConfig)) || findClientExecutable('agy'))) {
    const { mcpState } = inspectAntigravityMcp(loc.agy.mcpConfig);
    if (mcpState === 'invalid' || mcpState === 'disabled') {
      results.antigravity = { ok: false, changed: false, reason: 'mcp_' + mcpState };
      if (targets.size === 1) return { ok: false, error: 'AntiGravity MCP: ' + mcpState, results };
    } else {
      results.antigravity = patchJsonMcpConfig(loc.agy.mcpConfig, { command, args }, dryRun);
      results.antigravity.featuresInstalled = agyFeatures.installed;
      results.antigravity.featuresVersion = agyFeatures.version;
      if (opts.hooks !== false) {
        const profile = resolveEffectiveConfig(cfg, 'agy').chronicle;
        const hooks = configureAntigravityRadarHook(profile?.injectMode || 'on_demand', {
          recordEnabled: profile?.recordEnabled !== false, dryRun, binScript, preserveDisabled: !explicit,
        });
        results.antigravity.hooks = hooks;
        if (!hooks.ok && targets.size === 1) return { ok: false, error: hooks.error, results };
      }
      if (installSkills) {
        results.antigravity.skill = syncSkillFile(path.join(home, '.gemini', 'config', 'skills', 'crossmem', 'SKILL.md'), dryRun);
      }
      // Install chat-bound AUX_PANE Sidecar when AntiGravity Features is NOT installed OR on a Remote-SSH host
      // (in Remote-SSH windows AntiGravity's remoteWindowSecurity.js blocks 127.0.0.1 from the topbar popover,
      // whereas the official plugin:// sidecar & ui:// MCP App work natively over SSH!).
      if (opts.sidecar !== false) {
        const keepForSsh = Boolean(opts.remoteSsh || isRemoteSshServerEnv());
        results.antigravity.sidecar = syncAntigravitySidecarPlugin({
          appRoot,
          dryRun,
          remove: agyFeatures.installed && !keepForSsh,
        });
      }
    }
  }
  if (targets.has('codex') && (!explicit || loc.codex.exists || fs.existsSync(loc.codex.home))) {
    results.codex = patchCodexToml(loc.codex.configToml, command, args, dryRun);
    if (installSkills) {
      results.codex.skill = syncCodexSkillBundle(loc.codex.home, dryRun);
    }
    if (opts.hooks !== false) {
      const codexEff = resolveEffectiveConfig(cfg, 'codex');
      results.codex.hooks = configureCodexHooks(codexEff.chronicle?.injectMode || 'on_demand', {
        recordEnabled: codexEff.chronicle?.recordEnabled !== false,
        dryRun,
        binScript,
        hooksPath: loc.codex.hooksJson,
      });
    }
  }
  if (targets.has('claude') || targets.has('claude-code') || targets.has('claude-desktop')) {
    const hasDesktop = (targets.has('claude') || targets.has('claude-desktop')) &&
      Boolean((loc.claude.desktopInstalled || targets.has('claude-desktop')) && loc.claude.desktopConfig);
    const hasCodeCli = (targets.has('claude') || targets.has('claude-code')) &&
      Boolean(loc.claude.codeInstalled || targets.has('claude-code') || opts.forceClaudeCode);
    if (hasDesktop || hasCodeCli) {
      const claudeRes = { ok: true, beta: IDE_CAPABILITIES.claude.beta };
      if (hasDesktop) {
        claudeRes.desktop = patchJsonMcpConfig(loc.claude.desktopConfig, { command, args }, dryRun);
        claudeRes.configPath = loc.claude.desktopConfig;
        claudeRes.changed = Boolean(claudeRes.desktop?.changed);
      }
      if (hasCodeCli) {
        claudeRes.codeMcp = patchJsonMcpConfig(loc.claude.codeMcpConfig, { command, args }, dryRun);
        if (!claudeRes.configPath) claudeRes.configPath = loc.claude.codeMcpConfig;
        claudeRes.changed = Boolean(claudeRes.changed || claudeRes.codeMcp?.changed);
        if (installSkills) {
          claudeRes.skill = syncSkillFile(path.join(loc.claude.configDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
          claudeRes.slashCommand = syncSlashPrompts(path.join(loc.claude.configDir, 'commands'), dryRun);
        }
        if (opts.hooks !== false) {
          const claudeEff = resolveEffectiveConfig(cfg, 'claude');
          claudeRes.hooks = configureClaudeCodeHooks(claudeEff.chronicle?.injectMode || 'on_demand', {
            recordEnabled: claudeEff.chronicle?.recordEnabled !== false,
            dryRun,
            binScript,
            settingsPath: loc.claude.settingsJson,
            createIfMissing: true,
          });
        }
      }
      results.claude = claudeRes;
    }
  }
  if (targets.has('opencode')) {
    const ocExe = detectOpenCodeDesktopExe(home);
    if (loc.opencode?.configJson) {
      const ocRes = patchOpencodeJsonMcp(loc.opencode.configJson, command, args, dryRun);
      ocRes.beta = IDE_CAPABILITIES.opencode.beta;
      ocRes.desktopDetected = Boolean(ocExe);
      ocRes.desktopExe = ocExe;
      if (installSkills) {
        ocRes.skill = syncSkillFile(path.join(loc.opencode.configDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
        ocRes.slashCommand = syncSlashPrompts(path.join(loc.opencode.configDir, 'command'), dryRun);
      }
      if (opts.hooks !== false) {
        const ocEff = resolveEffectiveConfig(cfg, 'opencode');
        ocRes.hooks = configureOpencodePluginHook(ocEff.chronicle?.injectMode || 'on_demand', {
          recordEnabled: ocEff.chronicle?.recordEnabled !== false,
          dryRun,
          binScript,
          pluginPath: loc.opencode.pluginFile,
        });
      }
      const ocOverlayEnabled = resolveEffectiveConfig(cfg, 'opencode')?.ui?.overlayEnabled !== false;
      if (!dryRun && opts.patchAsar !== false && ocOverlayEnabled && ocExe) {
        ocRes.asarPatch = patchOpenCodeDesktopAsar({
          homeDir: home,
          restart: Boolean(opts.restart),
          skipProcessCheck: Boolean(opts.skipProcessCheck),
        });
      } else if (!dryRun && ocExe && (opts.patchAsar === false || !ocOverlayEnabled)) {
        ocRes.asarPatch = {
          skipped: true,
          reason: opts.patchAsar === false ? 'no-patch-flag' : 'overlay-disabled',
        };
      }
      if (!dryRun && Array.isArray(cfg.enabledSources) && !cfg.enabledSources.includes('opencode')) {
        try { patchConfig({ enabledSources: [...cfg.enabledSources, 'opencode'] }); } catch {}
      }
      results.opencode = ocRes;
    }
  }
  if (targets.has('kiro')) {
    const explicitKiro = Boolean(opts.forceKiro || (opts.targets && opts.targets.map((t) => String(t).toLowerCase()).includes('kiro')));
    if (loc.kiro?.mcpConfig) {
      const kiroRes = patchJsonMcpConfig(loc.kiro.mcpConfig, { command, args }, dryRun);
      kiroRes.beta = IDE_CAPABILITIES.kiro.beta;
      if (installSkills && loc.kiro.skillsDir) {
        kiroRes.skill = syncSkillFile(path.join(loc.kiro.skillsDir, 'crossmem', 'SKILL.md'), dryRun);
      }
      if (opts.hooks !== false) {
        const kiroEff = resolveEffectiveConfig(cfg, 'kiro');
        kiroRes.hooks = configureKiroHooks(kiroEff.chronicle?.injectMode || 'on_demand', {
          recordEnabled: kiroEff.chronicle?.recordEnabled !== false,
          dryRun,
          binScript,
          hookFile: loc.kiro.hookFile,
          createIfMissing: explicitKiro,
        });
        if (!kiroRes.hooks.ok) {
          kiroRes.ok = false;
          kiroRes.error = kiroRes.hooks.error;
          if (targets.size === 1) return { ok: false, error: kiroRes.error, results: { kiro: kiroRes } };
        }
      }
      results.kiro = kiroRes;
    }
  }
  const kiroCfg = loadConfig();
  if (!dryRun && results.kiro && results.kiro.ok !== false && results.kiro.hooks?.ok !== false && Array.isArray(kiroCfg.enabledSources) && !kiroCfg.enabledSources.includes('kiro')) {
    try { patchConfig({ enabledSources: [...kiroCfg.enabledSources, 'kiro'] }); } catch {}
  }
  return {
    ok: true,
    dryRun,
    command,
    args,
    antigravityFeatures: agyFeatures,
    results,
  };
}

/**
 * Returns status of the official AntiGravity 2.0 `crossmem-radar` hook inside `~/.gemini/config/hooks.json`.
 */
export function getAntigravityRadarHookStatus(customHooksPath = '') {
  const hooksPath = customHooksPath || path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
  if (!fs.existsSync(hooksPath)) {
    return { ok: true, hooksPath, exists: false, installed: false, enabled: false, mode: 'on_demand' };
  }
  try {
    const obj = readMcpJson(hooksPath);
    const entry = obj?.['crossmem-radar'];
    if (!entry) return { ok: true, hooksPath, exists: true, installed: false, enabled: false, mode: 'on_demand' };
    const enabled = entry.enabled !== false;
    const hasPre = Array.isArray(entry.PreInvocation) && entry.PreInvocation.length > 0;
    const hasStart = Array.isArray(entry.SessionStart) && entry.SessionStart.length > 0;
    const hasStop = enabled && Array.isArray(entry.Stop) && entry.Stop.length > 0;
    const injectEnabled = Boolean(enabled && (hasPre || hasStart));
    const mode = !enabled ? 'on_demand' : (hasPre ? 'every_turn' : (hasStart ? 'session_start' : 'on_demand'));
    return { ok: true, hooksPath, exists: true, installed: true, enabled, injectEnabled, mode, hasStop };
  } catch (err) {
    return { ok: false, hooksPath, exists: true, installed: false, enabled: false, error: err?.message || String(err) };
  }
}

/**
 * Installs, updates, or disables the official AntiGravity 2.0 lifecycle hook (`~/.gemini/config/hooks.json`)
 * for automatic project Chronicle injection (`on_demand` | `session_start` | `every_turn`).
 * Preserves all existing user hooks and writes a timestamped backup before modifying.
 */
export function configureAntigravityRadarHook(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const hooksPath = opts.hooksPath || path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
  const binScript = resolveStableCrossmemBinPath(opts.binScript);
  const nodeExe = process.execPath;
  const command = event => [{
    type: 'command', command: `"${nodeExe}" --no-warnings "${binScript}" hook --event ${event} --source agy`, timeout: 5,
  }];

  const exists = fs.existsSync(hooksPath);
  let root = {};
  if (exists) {
    try {
      root = readMcpJson(hooksPath);
      if (!isMcpObject(root) || ('crossmem-radar' in root && !isMcpObject(root['crossmem-radar']))) throw Error();
    } catch {
      return { ok: false, hooksPath, error: 'Invalid AntiGravity hooks.json. Existing file preserved.' };
    }
  }

  if (opts.preserveDisabled && root['crossmem-radar']?.enabled === false) {
    return { ok: true, hooksPath, changed: false, skipped: true, reason: 'disabled', enabled: false, injectEnabled: false, hasStop: false };
  }
  const injectEnabled = cleanMode !== 'on_demand';
  const hasStop = opts.recordEnabled ?? injectEnabled;
  const enabled = injectEnabled || hasStop;
  const status = { ok: true, mode: cleanMode, hooksPath, enabled, injectEnabled, hasStop, backupPath: '' };
  const before = JSON.stringify(root['crossmem-radar']);
  if (enabled) {
    root['crossmem-radar'] = {
      enabled: true,
      ...(injectEnabled && { SessionStart: command('SessionStart') }),
      ...(cleanMode === 'every_turn' && { PreInvocation: command('PreInvocation') }),
      ...(hasStop && { Stop: command('Stop') }),
    };
  } else if (root['crossmem-radar']) {
    root['crossmem-radar'].enabled = false;
  }
  const changed = before !== JSON.stringify(root['crossmem-radar']);
  if (!changed || opts.dryRun) return { ...status, changed, dryRun: Boolean(opts.dryRun) };

  fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
  const backupPath = exists && opts.backup !== false ? backupFile(hooksPath) : '';
  const tmpPath = `${hooksPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(root, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, hooksPath);
  return { ...status, changed, backupPath };
}

function isCrossmemClaudeHookEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const checkCmd = (c) => /crossmem\.js["']?\s+hook\b/i.test(String(c || ''));
  if (checkCmd(entry.command)) return true;
  if (Array.isArray(entry.hooks) && entry.hooks.some((h) => checkCmd(h?.command))) return true;
  return false;
}

function isCrossmemCodexHandler(h) {
  return typeof h?.command === 'string' && (!h.type || h.type === 'command')
    && /(?:^|[\s"'\\/])crossmem\.js["']?\s+hook\s+--event\s+\w+\s+--source\s+codex\s*$/i.test(h.command);
}

// Codex runs Windows command hooks through PowerShell. A quoted executable
// alone is a string expression. The call operator and literal quotes also
// avoid expansion of $ and backticks in paths chosen by the user.
export function codexHookCommand(nodeExe, binScript, eventName, platform = process.platform) {
  const psLiteral = value => "'" + value.replaceAll("'", "''") + "'";
  const runner = platform === 'win32'
    ? `& ${psLiteral(nodeExe)} --no-warnings ${psLiteral(binScript)}`
    : `"${nodeExe}" --no-warnings "${binScript}"`;
  return `${runner} hook --event ${eventName} --source codex`;
}

const CODEX_INJECTION_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PostCompact'];
const CODEX_HOOK_EVENTS = [...CODEX_INJECTION_EVENTS, 'Stop'];

// Read and hash the same bytes used to identify our commands. Never expose command
// strings, filesystem paths or process errors in the verification response.
function readCodexHooksSnapshot(hooksPath) {
  const commands = new Map();
  const status = {
    ok: true, hooksPath, exists: false, installed: false, enabled: false,
    injectEnabled: false, mode: 'on_demand', hasStop: false, hasPostCompact: false,
    requiresTrustApproval: true,
  };
  try {
    const stat = fs.statSync(hooksPath);
    const bytes = fs.readFileSync(hooksPath);
    const hooks = JSON.parse(bytes.toString('utf8'))?.hooks || {};
    for (const event of CODEX_HOOK_EVENTS) {
      const entries = Array.isArray(hooks[event]) ? hooks[event] : [];
      const handlers = entries.flatMap((entry) => Array.isArray(entry?.hooks) ? entry.hooks : [entry]);
      const ours = handlers.filter(isCrossmemCodexHandler);
      if (ours.length) commands.set(event, ours.map((h) => h.command));
    }
    status.exists = true;
    status.installed = status.enabled = commands.size > 0;
    status.injectEnabled = CODEX_INJECTION_EVENTS.some((event) => commands.has(event));
    status.hasStop = commands.has('Stop');
    status.hasPostCompact = commands.has('PostCompact');
    status.mode = commands.has('UserPromptSubmit') ? 'every_turn' : (commands.has('SessionStart') ? 'session_start' : 'on_demand');
    return {
      status, commands, mtimeMs: stat.mtimeMs,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  } catch (error) {
    if (error.code !== 'ENOENT') {
      status.exists = true;
      status.ok = false;
      status.error = 'hooks-file-unreadable';
    }
    return { status, commands, mtimeMs: 0, sha256: '' };
  }
}

/** Local registration only. Runtime trust must be verified through hooks/list. */
export function getCodexHookStatus(customHooksPath = '') {
  const hooksPath = customHooksPath
    || discoverSourceLocations(loadConfig()).codex?.hooksJson
    || path.join((process.env.CODEX_HOME || '').trim() || path.join(os.homedir(), '.codex'), 'hooks.json');
  return readCodexHooksSnapshot(hooksPath).status;
}

/**
 * Installs, updates, or cleanly removes CrossMem lifecycle hooks inside Codex's `$CODEX_HOME/hooks.json`
 * (`SessionStart`, `UserPromptSubmit`, `PostCompact`, `Stop`) while strictly preserving all other user hooks.
 */
export function configureCodexHooks(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const hooksPath = opts.hooksPath
    || discoverSourceLocations(loadConfig()).codex?.hooksJson
    || path.join((process.env.CODEX_HOME || '').trim() || path.join(os.homedir(), '.codex'), 'hooks.json');
  const dir = path.dirname(hooksPath);
  if (!opts.createIfMissing && !fs.existsSync(dir)) {
    return { ok: true, skipped: true, reason: 'codex-dir-not-found', hooksPath, mode: cleanMode, requiresTrustApproval: true };
  }

  const binScript = resolveStableCrossmemBinPath(opts.binScript);
  const nodeExe = process.execPath;
  const makeEntry = (eventName) => ({
    hooks: [{
      type: 'command',
      command: codexHookCommand(nodeExe, binScript, eventName),
      timeout: 5,
    }],
  });

  let root = {};
  if (fs.existsSync(hooksPath)) {
    try {
      root = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    } catch {
      return { ok: false, hooksPath, error: 'Existing Codex hooks.json contains invalid JSON; refusing to overwrite.' };
    }
  }

  const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const validHandler = (h) => isObject(h) && (h.command !== undefined || h.type === 'command'
    ? typeof h.command === 'string' && h.command.trim()
    : typeof h.type === 'string' && h.type.trim());
  const validGroup = (group) => isObject(group) && Array.isArray(group.hooks) && group.hooks.every(validHandler);
  if (!isObject(root) || (root.hooks !== undefined && (!isObject(root.hooks)
      || !Object.values(root.hooks).every((groups) => Array.isArray(groups) && groups.every(validGroup))))) {
    return { ok: false, hooksPath, error: 'Invalid Codex hooks.json structure; refusing to overwrite.' };
  }
  const hooks = { ...root.hooks };
  // Matcher groups can contain handlers from multiple tools. Only remove our own
  // Codex commands, leaving their neighbours, order and group metadata intact.
  const stripOurs = (groups = []) => groups.flatMap((group) => {
    const kept = group.hooks.filter((h) => !isCrossmemCodexHandler(h));
    if (kept.length === group.hooks.length) return [group];
    return kept.length ? [{ ...group, hooks: kept }] : [];
  });

  const nextStart = stripOurs(hooks.SessionStart);
  const nextPrompt = stripOurs(hooks.UserPromptSubmit);
  const nextPostCompact = stripOurs(hooks.PostCompact);
  const nextStop = stripOurs(hooks.Stop);

  const keepStopOnly = cleanMode === 'on_demand' && opts.recordEnabled === true;
  if (cleanMode === 'every_turn') {
    nextStart.push(makeEntry('SessionStart'));
    nextPrompt.push(makeEntry('UserPromptSubmit'));
    nextPostCompact.push(makeEntry('PostCompact'));
    nextStop.push(makeEntry('Stop'));
  } else if (cleanMode === 'session_start') {
    nextStart.push(makeEntry('SessionStart'));
    nextPostCompact.push(makeEntry('PostCompact'));
    nextStop.push(makeEntry('Stop'));
  } else if (keepStopOnly) {
    nextStop.push(makeEntry('Stop'));
  }

  if (nextStart.length) hooks.SessionStart = nextStart; else delete hooks.SessionStart;
  if (nextPrompt.length) hooks.UserPromptSubmit = nextPrompt; else delete hooks.UserPromptSubmit;
  if (nextPostCompact.length) hooks.PostCompact = nextPostCompact; else delete hooks.PostCompact;
  if (nextStop.length) hooks.Stop = nextStop; else delete hooks.Stop;

  if (Object.keys(hooks).length) root.hooks = hooks;
  else delete root.hooks;

  const hasPostCompact = cleanMode === 'every_turn' || cleanMode === 'session_start';
  if (opts.dryRun) {
    return {
      ok: true,
      dryRun: true,
      mode: cleanMode,
      hooksPath,
      enabled: cleanMode !== 'on_demand' || keepStopOnly,
      injectEnabled: cleanMode !== 'on_demand',
      hasStop: cleanMode !== 'on_demand' || keepStopOnly,
      hasPostCompact,
      requiresTrustApproval: true,
    };
  }

  const nextCodexContent = JSON.stringify(root, null, 2) + '\n';
  if (fs.existsSync(hooksPath) && fs.readFileSync(hooksPath, 'utf8') === nextCodexContent) {
    return {
      ok: true,
      changed: false,
      mode: cleanMode,
      hooksPath,
      backupPath: '',
      enabled: cleanMode !== 'on_demand' || keepStopOnly,
      injectEnabled: cleanMode !== 'on_demand',
      hasStop: cleanMode !== 'on_demand' || keepStopOnly,
      hasPostCompact,
      requiresTrustApproval: true,
    };
  }

  fs.mkdirSync(dir, { recursive: true });
  let backupPath = '';
  if (fs.existsSync(hooksPath) && opts.backup !== false) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = `${hooksPath}.crossmem-bak-${stamp}`;
    try {
      fs.copyFileSync(hooksPath, backupPath, fs.constants.COPYFILE_EXCL);
    } catch {
      return { ok: false, hooksPath, error: 'Could not back up Codex hooks. No changes made.' };
    }
  }
  const tmpPath = `${hooksPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, nextCodexContent, 'utf8');
  fs.renameSync(tmpPath, hooksPath);
  return {
    ok: true,
    changed: true,
    mode: cleanMode,
    hooksPath,
    backupPath,
    enabled: cleanMode !== 'on_demand' || keepStopOnly,
    injectEnabled: cleanMode !== 'on_demand',
    hasStop: cleanMode !== 'on_demand' || keepStopOnly,
    hasPostCompact,
    requiresTrustApproval: true,
  };
}

// Keep trust evidence separate from execution telemetry. Isolate test/embedded
// transports so no simulated approval can populate the native transport cache.
let codexProbeSources = new WeakMap();
const CODEX_HOOK_PROBE_TTL_TRUSTED_MS = 10 * 60_000;
const CODEX_HOOK_PROBE_TTL_UNTRUSTED_MS = 60_000;

export function clearCodexHooksProbeCache() {
  codexProbeSources = new WeakMap();
}

/**
 * Resolves the local `codex` CLI binary, strictly preferring the NATIVE executable
 * (`codex.exe` / `Codex.app/.../codex`) over JS/CMD wrappers so we spawn 1 fast process
 * (~650 ms) instead of 2 nested processes (`node.exe` -> `codex.js` -> `codex.exe`).
 */
export function resolveCodexCliExecutable(customBin = '') {
  if (customBin && isCodexDesktopLauncher(customBin)) return { bin: '', prefixArgs: [], found: false };
  if (customBin && fs.existsSync(customBin)) {
    return { bin: customBin, prefixArgs: [], found: true, native: !/\.(?:js|mjs|cjs|cmd|bat)$/i.test(customBin) };
  }
  const home = os.homedir();
  // 1. Check cached Codex Desktop discovery metadata (`~/.crossmem/locks/codex-app.json`)
  try {
    const cacheFile = path.join(getPaths().locksDir, 'codex-app.json');
    if (fs.existsSync(cacheFile)) {
      const info = JSON.parse(fs.readFileSync(cacheFile, 'utf8') || '{}');
      if (info?.installLocation) {
        const msixCodex = path.join(info.installLocation, 'app', 'resources', 'codex.exe');
        if (fs.existsSync(msixCodex)) return { bin: msixCodex, prefixArgs: [], found: true, native: true };
      }
      if (info?.appPath && process.platform === 'darwin') {
        for (const rel of [
          ['Contents', 'Resources', 'codex'],
          ['Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex'],
          ['Contents', 'Resources', 'codex-cli', 'bin', 'codex'],
        ]) {
          const macCodex = path.join(info.appPath, ...rel);
          if (fs.existsSync(macCodex)) return { bin: macCodex, prefixArgs: [], found: true, native: true };
        }
      }
    }
  } catch {}

  if (process.platform === 'win32') {
    // 2. Native Windows binaries FIRST (zero node.exe wrapper overhead!)
    const localAppDirs = [...new Set([process.env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')].filter(Boolean))];
    for (const la of localAppDirs) {
      for (const p of [
        path.join(la, 'Programs', 'Codex', 'resources', 'app.asar.unpacked', 'codex.exe'),
        path.join(la, 'Programs', 'Codex', 'resources', 'codex.exe'),
      ]) {
        if (fs.existsSync(p)) return { bin: p, prefixArgs: [], found: true, native: true };
      }
    }
    // 3. Best-effort scan of WindowsApps for OpenAI.Codex_* native embedded codex.exe
    try {
      const winApps = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WindowsApps');
      if (fs.existsSync(winApps)) {
        const entries = fs.readdirSync(winApps)
          .filter((n) => n.startsWith('OpenAI.Codex_'))
          .sort()
          .reverse();
        for (const name of entries) {
          const cand = path.join(winApps, name, 'app', 'resources', 'codex.exe');
          if (fs.existsSync(cand)) return { bin: cand, prefixArgs: [], found: true, native: true };
        }
      }
    } catch {}
    // 4. Native vendor codex.exe bundled inside npm @openai/codex-win32-* before falling back to JS wrapper
    const appDataDirs = [...new Set([process.env.APPDATA, path.join(home, 'AppData', 'Roaming')].filter(Boolean))];
    const winArch = process.arch === 'arm64' ? 'arm64' : 'x64';
    const winTriple = winArch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
    for (const ad of appDataDirs) {
      for (const nativeCand of [
        path.join(ad, 'npm', 'node_modules', '@openai', 'codex', 'node_modules', `@openai/codex-win32-${winArch}`, 'vendor', winTriple, 'bin', 'codex.exe'),
        path.join(ad, 'npm', 'node_modules', '@openai', 'codex', 'node_modules', `@openai/codex-win32-${winArch}`, 'vendor', winTriple, 'codex', 'codex.exe'),
        path.join(ad, 'npm', 'node_modules', `@openai/codex-win32-${winArch}`, 'vendor', winTriple, 'bin', 'codex.exe'),
        path.join(ad, 'npm', 'node_modules', `@openai/codex-win32-${winArch}`, 'vendor', winTriple, 'codex', 'codex.exe'),
      ]) {
        if (fs.existsSync(nativeCand)) return { bin: nativeCand, prefixArgs: [], found: true, native: true };
      }
    }
    // 5. Fallback to npm JS / CMD wrappers only if no native codex.exe was found
    for (const ad of appDataDirs) {
      const jsPath = path.join(ad, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
      if (fs.existsSync(jsPath)) return { bin: process.execPath, prefixArgs: [jsPath], found: true, native: false };
      const cmdPath = path.join(ad, 'npm', 'codex.cmd');
      if (fs.existsSync(cmdPath)) return { bin: cmdPath, prefixArgs: [], found: true, native: false };
    }
  } else if (process.platform === 'darwin') {
    for (const p of [
      '/Applications/Codex.app/Contents/Resources/codex',
      path.join(home, 'Applications', 'Codex.app', 'Contents', 'Resources', 'codex'),
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
      path.join(home, 'Applications', 'ChatGPT.app', 'Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex'),
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
      path.join(home, 'Applications', 'ChatGPT.app', 'Contents', 'Resources', 'codex-cli', 'bin', 'codex'),
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex',
    ]) {
      if (fs.existsSync(p)) return { bin: p, prefixArgs: [], found: true, native: true };
    }
  }

  // PATH scan
  const pathEnv = String(process.env.PATH || '');
  const sep = process.platform === 'win32' ? ';' : ':';
  const exts = process.platform === 'win32' ? ['.exe', '.EXE', '.cmd', '.CMD'] : [''];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const full = path.join(dir, `codex${ext}`);
      if (isCodexDesktopLauncher(full)) continue;
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return { bin: full, prefixArgs: [], found: true };
        }
      } catch {}
    }
  }
  // 6. Windows MSIX fallback when C:\Program Files\WindowsApps denies directory listing (EPERM)
  //    and codex-app.json has not been cached yet by codex_launcher.js.
  if (process.platform === 'win32' && process.env.CROSSMEM_TEST_NO_APPX !== '1') {
    try {
      const localAppDirs = [...new Set([process.env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')].filter(Boolean))];
      let hasMsixCodexFamily = false;
      for (const la of localAppDirs) {
        const userWinApps = path.join(la, 'Microsoft', 'WindowsApps');
        if (!fs.existsSync(userWinApps)) continue;
        try {
          if (fs.readdirSync(userWinApps).some((n) => n.startsWith('OpenAI.Codex_'))) {
            hasMsixCodexFamily = true;
            break;
          }
        } catch {}
      }
      if (hasMsixCodexFamily) {
        const installLocation = String(execFileSync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', '(Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation'],
          { windowsHide: true, timeout: 2500, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
        ) || '').trim();
        if (installLocation) {
          const msixCodex = path.join(installLocation, 'app', 'resources', 'codex.exe');
          if (fs.existsSync(msixCodex)) {
            try {
              const cacheFile = path.join(getPaths().locksDir, 'codex-app.json');
              let existing = {};
              if (fs.existsSync(cacheFile)) {
                try { existing = JSON.parse(fs.readFileSync(cacheFile, 'utf8') || '{}') || {}; } catch {}
              }
              if (existing.installLocation !== installLocation) {
                fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
                fs.writeFileSync(cacheFile, JSON.stringify({ ...existing, installLocation }, null, 2), 'utf8');
              }
            } catch {}
            return { bin: msixCodex, prefixArgs: [], found: true, native: true };
          }
        }
      }
    } catch {}
  }

  return { bin: '', prefixArgs: [], found: false };
}

/**
 * Find the latest actual context delivery, excluding Stop, empty, skipped and foreign events.
 */
export function readLatestCodexHookExecution(locksDir = '', events = CODEX_INJECTION_EVENTS) {
  try {
    const dir = locksDir || getPaths().locksDir;
    const sp = path.join(dir, 'hook-radar-state.json');
    if (!fs.existsSync(sp)) return { ts: 0, event: '', approxTokens: 0, sessionUid: '' };
    const obj = JSON.parse(fs.readFileSync(sp, 'utf8') || '{}');
    if (!obj || typeof obj !== 'object') return { ts: 0, event: '', approxTokens: 0, sessionUid: '' };
    let best = { ts: 0, event: '', approxTokens: 0, sessionUid: '' };
    for (const [k, v] of Object.entries(obj)) {
      if (!v || typeof v !== 'object') continue;
      const su = String(v.sessionUid || (k.startsWith('codex:') ? k : '') || '');
      if (!su.startsWith('codex:')) continue;
      const delivery = v.skippedUnchanged ? v.lastDelivery : v;
      if (!delivery || delivery.skippedUnchanged) continue;
      const ts = Number(delivery.ts || 0);
      const event = String(delivery.event || '').replace(/:compact$/, '');
      if (!events.includes(event) || !(Number(delivery.approxTokens) > 0) || ts > Date.now()) continue;
      if (ts > best.ts) {
        best = {
          ts,
          event: String(delivery.event || ''),
          approxTokens: Number(delivery.approxTokens || 0),
          sessionUid: su,
        };
      }
    }
    return best;
  } catch {
    return { ts: 0, event: '', approxTokens: 0, sessionUid: '' };
  }
}

function codexEmptyHookObservation(locksDir, events, after) {
  try {
    const { ts, event, reason } = JSON.parse(fs.readFileSync(path.join(locksDir, 'codex-hook-empty.json'), 'utf8'));
    if (Number.isFinite(ts) && ts >= after && ts <= Date.now() && events.includes(event)
        && ['unknown_chat', 'no_cards', 'mode', 'showcase_error'].includes(reason)) return { ts, event, reason };
  } catch {}
  return null;
}

export const DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS = process.platform === 'win32' ? 12000 : 6000;

async function queryCodexHooksListRpc(codexBinInfo, codexHome, timeoutMs = DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let result, killTimer, closeTimer;
    let stderrTail = '';
    // Keep concurrent probes joined through actual shutdown, including timeout
    // and malformed output. Give app-server a chance to shut down via EOF first.
    const complete = () => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      clearTimeout(closeTimer);
      resolve(result);
    };
    const finish = (val) => {
      if (result) return;
      result = val;
      clearTimeout(timer);
      if (!child) return complete();
      killTimer = setTimeout(() => {
        // A grandchild of a shim may hold open a pipe even after the child exits.
        closeTimer = setTimeout(() => {
          for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe?.destroy();
          child.unref?.();
          complete();
        }, 500);
        if (child.exitCode == null && child.signalCode == null && !child.killed) {
          try { child.kill('SIGKILL'); } catch {}
        }
      }, 200);
      try { child.stdin?.end(); } catch {}
    };
    let child = null;
    const timer = setTimeout(() => {
      const note = stderrTail ? `timeout (${stderrTail.trim().slice(0, 140)})` : 'timeout';
      finish({ ok: false, error: note, hooks: [] });
    }, Math.max(1000, timeoutMs));
    try {
      const env = { ...process.env, CROSSMEM_INTERNAL_CALL: '1', CROSSMEM_CLI_CHILD: '1',
        CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_NO_DAEMON: '1' };
      if (codexHome) env.CODEX_HOME = codexHome;
      const args = [...(codexBinInfo.prefixArgs || []), 'app-server'];
      const isCmd = process.platform === 'win32' && /\.cmd$/i.test(codexBinInfo.bin);
      child = spawn(codexBinInfo.bin, args, {
        env,
        windowsHide: true,
        shell: isCmd,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let buf = '';
      let initializedSent = false;
      child.on('error', (err) => finish({ ok: false, error: err?.message || String(err), hooks: [] }));
      child.stdin.on('error', () => finish({ ok: false, error: 'stdin-error', hooks: [] }));
      child.stdout.on('error', () => finish({ ok: false, error: 'stdout-error', hooks: [] }));
      child.stderr.on('error', () => finish({ ok: false, error: 'stderr-error', hooks: [] }));
      child.once('close', (code) => {
        const note = stderrTail ? `exited(${code}): ${stderrTail.trim().slice(0, 140)}` : `exited(${code})`;
        result ??= { ok: false, error: note, hooks: [] };
        complete();
      });
      child.stderr.on('data', (chunk) => {
        if (stderrTail.length < 400) stderrTail += chunk.toString('utf8').slice(0, 400 - stderrTail.length);
      });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        if (result) return;
        if (buf.length + chunk.length > 4 * 1024 * 1024) {
          return finish({ ok: false, error: 'hooks-response-too-large', hooks: [] });
        }
        buf += chunk;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const ln = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!ln) continue;
          try {
            const msg = JSON.parse(ln);
            // Strict JSON-RPC handshake: wait for `initialize` (id:1) reply BEFORE sending `initialized` + `hooks/list` (id:2)
            if (msg?.id === 1 && !initializedSent) {
              if (msg?.error) {
                finish({ ok: false, error: String(msg.error?.message || 'initialize-error'), hooks: [] });
                return;
              }
              initializedSent = true;
              try {
                child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n');
                child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'hooks/list', params: {} }) + '\n');
              } catch (wErr) {
                finish({ ok: false, error: wErr?.message || String(wErr), hooks: [] });
                return;
              }
              continue;
            }
            if (msg?.id === 2 && initializedSent) {
              if (msg?.error) {
                finish({ ok: false, error: String(msg.error?.message || 'hooks-list-error'), hooks: [] });
                return;
              }
              const groups = msg?.result?.data;
              if (!Array.isArray(groups) || groups.some((g) => !Array.isArray(g?.hooks) || g.errors?.length)) {
                finish({ ok: false, error: 'hooks-list-invalid', hooks: [] });
                return;
              }
              const hooks = [];
              for (const g of groups) {
                if (Array.isArray(g?.hooks)) hooks.push(...g.hooks);
              }
              finish({ ok: true, hooks });
              return;
            }
          } catch {}
        }
      });
      child.stdin.write(JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'crossmem-diag', version: '1.0' }, capabilities: { experimentalApi: true } },
      }) + '\n');
    } catch (err) {
      finish({ ok: false, error: err?.message || String(err), hooks: [] });
    }
  });
}

function codexEventsForMode(mode) {
  if (mode === 'every_turn') return CODEX_HOOK_EVENTS;
  if (mode === 'session_start') return ['SessionStart', 'PostCompact', 'Stop'];
  return ['Stop'];
}

function sameHooksPath(a, b) {
  if (typeof a !== 'string' || !path.isAbsolute(a)) return false;
  const normalize = (p) => process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
  if (normalize(a) === normalize(b)) return true;
  // Native Codex expands Windows 8.3 names and resolves linked profile directories.
  try {
    return normalize(fs.realpathSync.native(a)) === normalize(fs.realpathSync.native(b));
  } catch {
    return false;
  }
}

function summarizeCodexTrust(rows, snapshot, required) {
  const hooks = [];
  for (const name of required) {
    const command = snapshot.commands.get(name)[0];
    const eventName = name[0].toLowerCase() + name.slice(1);
    // A project/plugin hook or a duplicate Stop must never stand in for a user hook.
    const matches = rows.filter((h) =>
      (h?.eventName === eventName || h?.eventName === name) && h.command === command
      && (!h.sourcePath || sameHooksPath(h.sourcePath, snapshot.status.hooksPath))
      && (!h.source || h.source === 'user'));
    if (matches.length !== 1) continue;
    const { enabled, trustStatus } = matches[0];
    hooks.push({ eventName, enabled: enabled === true, trustStatus: String(trustStatus || 'unknown').toLowerCase() });
  }
  const enabledCount = hooks.filter((h) => h.enabled).length;
  const trustedCount = hooks.filter((h) => h.enabled && (h.trustStatus === 'trusted' || h.trustStatus === 'managed')).length;
  const untrustedCount = hooks.filter((h) => h.trustStatus === 'untrusted').length;
  const modifiedCount = hooks.filter((h) => h.trustStatus === 'modified').length;
  const complete = hooks.length === required.length;
  const known = complete && hooks.every((h) => ['trusted', 'managed', 'untrusted', 'modified'].includes(h.trustStatus));
  return {
    hooks, enabledCount, trustedCount, untrustedCount, modifiedCount,
    probeError: !complete ? 'hooks-list-incomplete' : (!known ? 'hooks-list-unknown' : ''),
  };
}

/**
 * Only a complete hooks/list response can establish trust. Reuse it briefly
 * for the exact file and mode, then evaluate fresh execution telemetry separately.
 * Failures (unknown) cannot establish trust or imply the user denied it.
 */
export async function probeCodexHooksVerification(opts = {}) {
  const t0 = Date.now();
  const cfg = opts.cfg || loadConfig();
  const loc = opts.locations || discoverSourceLocations(cfg);
  const codexHome = opts.codexHome || (opts.hooksPath && path.dirname(opts.hooksPath)) || loc.codex?.home || '';
  const hooksPath = opts.hooksPath || (codexHome ? path.join(codexHome, 'hooks.json') : loc.codex?.hooksJson || '');
  const locksDir = opts.locksDir || getPaths().locksDir;
  const mode = resolveEffectiveConfig(cfg, 'codex')?.chronicle?.injectMode || 'on_demand';
  const wantAutoInject = mode !== 'on_demand';
  const required = codexEventsForMode(mode);
  const snapshot = readCodexHooksSnapshot(hooksPath);
  const { status, sha256, commands, mtimeMs } = snapshot;
  // Older Windows installers produced a quoted expression PowerShell cannot run.
  // Trust alone cannot fix it. Offer the existing setup action before approval.
  const legacyWindowsCommand = process.platform === 'win32' && required.some(name =>
    commands.get(name)?.some(command => /^\s*"[^"]+"\s+--no-warnings\s+"/i.test(command)));
  const installedComplete = status.ok && !legacyWindowsCommand && required.every((name) => {
    const handlers = commands.get(name);
    return handlers?.length === 1 && handlers[0].includes('--event ' + name + ' --source codex');
  });
  const base = {
    ok: true, installed: status.installed, installedComplete, wantAutoInject,
    mode: status.mode, hasPostCompact: status.hasPostCompact, hasStop: status.hasStop,
    hooksSha256: sha256, hooksTotal: required.length, enabledCount: 0, trustedCount: 0,
    untrustedCount: 0, modifiedCount: 0, hooks: [], probedLive: false, codexBinFound: false,
    lastCodexExecutionTs: 0, lastCodexEvent: '', lastCodexTokens: 0,
    probeError: status.error || (legacyWindowsCommand ? 'windows-command-needs-update' : ''), elapsedMs: Date.now() - t0,
  };
  if (!installedComplete) return { ...base, state: status.ok ? 'not_installed' : 'unknown' };

  const source = opts.mockProbe || queryCodexHooksListRpc;
  if (!codexProbeSources.has(source)) codexProbeSources.set(source, { pending: new Map(), last: null });
  const cache = codexProbeSources.get(source);
  const key = JSON.stringify([codexHome, hooksPath, opts.codexBin || '', mode, sha256, mtimeMs]);
  const previous = cache.last?.key === key ? cache.last : null;
  const ttl = previous?.data.trustedCount === required.length
    ? CODEX_HOOK_PROBE_TTL_TRUSTED_MS
    : CODEX_HOOK_PROBE_TTL_UNTRUSTED_MS;

  async function runLive() {
    let rpc;
    try {
      if (opts.mockProbe) {
        rpc = await opts.mockProbe({ codexHome, hooksPath });
      } else {
        // Defer an optional CLI probe under severe system memory pressure.
        if (systemMemoryPressure().lowSystemMemory) return { probeError: 'low-system-memory' };
        const bin = resolveCodexCliExecutable(opts.codexBin || '');
        if (!bin.found) return { probeError: 'codex-bin-not-found' };
        rpc = await queryCodexHooksListRpc(bin, codexHome, Number(opts.timeoutMs || DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS));
      }
    } catch {
      return { probeError: 'hooks-list-failed' };
    }
    if (!rpc?.ok || !Array.isArray(rpc.hooks)) {
      const probeError = String(rpc?.error || '').startsWith('timeout') ? 'timeout' : 'hooks-list-failed';
      return { codexBinFound: true, probeError };
    }
    const current = readCodexHooksSnapshot(hooksPath);
    if (current.sha256 !== sha256 || current.mtimeMs !== mtimeMs) return { probeError: 'hooks-file-changed' };
    return { codexBinFound: true, ...summarizeCodexTrust(rpc.hooks, snapshot, required) };
  }

  let evidence;
  let cached = false;
  if (cache.pending.has(key)) {
    evidence = await cache.pending.get(key);
  } else if (!opts.force && previous && Date.now() - previous.ts < ttl) {
    evidence = previous.data;
    cached = true;
  } else {
    // A failed forced refresh invalidates old evidence, even if the bytes are unchanged.
    cache.last = null;
    const pending = runLive().finally(() => cache.pending.delete(key));
    cache.pending.set(key, pending);
    evidence = await pending;
    if (!evidence.probeError) cache.last = { key, ts: Date.now(), data: evidence };
  }

  const execution = readLatestCodexHookExecution(locksDir, required.filter((name) => name !== 'Stop'));
  const allTrusted = !evidence.probeError && evidence.trustedCount === required.length && evidence.enabledCount === required.length;
  const delivered = wantAutoInject && execution.ts > 0 && execution.ts >= Math.floor(mtimeMs);
  let state = 'unknown';
  if (!evidence.probeError) {
    if (!allTrusted) state = 'awaiting_trust';
    else state = delivered ? 'active_verified' : 'trusted_unverified';
  }
  return {
    ...base, ...evidence, state, cached,
    lastEmptyHook: state === 'trusted_unverified'
      ? codexEmptyHookObservation(locksDir, required, Math.floor(mtimeMs)) : null,
    hooks: (evidence.hooks || []).map((hook) => ({ ...hook })),
    ...(cached && allTrusted && delivered ? { fastPath: 'observed_execution' } : {}),
    probedLive: !cached && Boolean(evidence.hooks),
    lastCodexExecutionTs: execution.ts,
    lastCodexEvent: execution.event,
    lastCodexTokens: execution.approxTokens,
    elapsedMs: Date.now() - t0,
  };
}

// An existing file can also belong to the user. Only manage the two named
// commands emitted by our installer, including their pre-v1 trigger labels.
function isManagedKiroHook(h) {
  const events = h.name === 'CrossMem Pre-Turn Memory Radar' ? ['UserPromptSubmit', 'PromptSubmit']
    : h.name === 'CrossMem Chronicle Recorder' ? ['Stop', 'AgentStop'] : [];
  if (!events.includes(h.trigger) || h.action.type !== 'command') return false;
  const match = /(?:^|[\\/"'\s])crossmem\.js["']?\s+hook\s+--event\s+(\w+)\s+--source\s+kiro(?:\s+--trigger\s+session_start)?\s*$/i
    .exec(h.action.command);
  return Boolean(match && events.includes(match[1]));
}

function parseKiroHookDocument(raw) {
  let doc;
  try { doc = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Invalid Kiro hooks JSON'); }
  if (doc?.version !== 'v1' || !Array.isArray(doc.hooks) ||
      !doc.hooks.every(h => typeof h?.trigger === 'string' && typeof h?.action?.type === 'string' &&
        (h.action.type !== 'command' || typeof h.action.command === 'string'))) {
    throw new Error('Unsupported Kiro hooks document');
  }
  return doc;
}

/**
 * Returns status of CrossMem lifecycle hooks inside Kiro's `~/.kiro/hooks/crossmem.json`.
 */
export function getKiroHookStatus(customHookFile = '') {
  const hookFile = customHookFile
    || discoverSourceLocations(loadConfig()).kiro?.hookFile
    || path.join((process.env.KIRO_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.kiro'), 'hooks', 'crossmem.json');
  if (!fs.existsSync(hookFile)) {
    return { ok: true, hookFile, exists: false, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false };
  }
  try {
    const obj = parseKiroHookDocument(fs.readFileSync(hookFile, 'utf8'));
    const managed = obj.hooks.filter(isManagedKiroHook);
    // Older CrossMem files used UI labels instead of the v1 trigger names.
    // A mismatched trigger can invalidate the whole standalone document.
    const needsMigration = managed.some(h => h.trigger === 'PromptSubmit' || h.trigger === 'AgentStop');
    const active = needsMigration ? [] : managed.filter(h => h.enabled !== false
      && /\s--source\s+kiro(?:\s|$)/.test(h.action.command));
    const prompt = active.find(h => h.trigger === 'UserPromptSubmit'
      && /\s--event\s+(?:UserPromptSubmit|PromptSubmit)(?:\s|$)/.test(h.action.command));
    const hasPrompt = Boolean(prompt);
    const hasStop = active.some(h => h.trigger === 'Stop'
      && /\s--event\s+(?:Stop|AgentStop)(?:\s|$)/.test(h.action.command));
    const mode = !prompt ? 'on_demand'
      : /\s--trigger\s+session_start(?:\s|$)/.test(prompt.action.command) || obj.crossmemMode === 'session_start'
        ? 'session_start' : 'every_turn';
    const installed = Boolean(hasPrompt || hasStop);
    return {
      ok: true,
      hookFile,
      exists: true,
      needsMigration,
      ...(needsMigration ? { reason: 'kiro-hook-schema-outdated' } : {}),
      installed,
      enabled: installed,
      injectEnabled: hasPrompt,
      mode,
      hasStop,
    };
  } catch (err) {
    return { ok: false, hookFile, exists: true, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false, error: err?.message || String(err) };
  }
}

/**
 * Installs, updates, or removes Kiro v1 lifecycle hooks (`~/.kiro/hooks/crossmem.json`)
 * for Pre-Turn Memory Radar (`UserPromptSubmit`) and background Chronicle recording (`Stop`).
 * IDE 1.x and CLI V3 share https://kiro.dev/docs/ide/whats-new-v1/hooks/
 */
export function configureKiroHooks(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const recordEnabled = opts.recordEnabled !== false;
  const hookFile = opts.hookFile
    || discoverSourceLocations(loadConfig()).kiro?.hookFile
    || path.join((process.env.KIRO_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.kiro'), 'hooks', 'crossmem.json');
  const kiroRoot = path.dirname(path.dirname(hookFile));
  if (!opts.createIfMissing && !fs.existsSync(kiroRoot) && !fs.existsSync(hookFile)) {
    return { ok: true, skipped: true, reason: 'kiro-dir-not-found', hookFile, mode: cleanMode };
  }

  const dryRun = Boolean(opts.dryRun);
  const existing = fs.existsSync(hookFile);
  let raw, doc;
  try {
    raw = existing ? fs.readFileSync(hookFile, 'utf8') : '';
    doc = existing ? parseKiroHookDocument(raw) : { version: 'v1', hooks: [] };
  } catch (err) {
    return { ok: false, hookFile, dryRun, changed: false, removed: false, reason: 'kiro-hook-file-invalid', error: err.message };
  }

  const binScript = resolveStableCrossmemBinPath(opts.binScript);
  const nodeExe = process.execPath;
  const hooks = [];
  if (cleanMode === 'every_turn' || cleanMode === 'session_start') {
    hooks.push({
      name: 'CrossMem Pre-Turn Memory Radar',
      trigger: 'UserPromptSubmit',
      action: {
        type: 'command',
        command: `"${nodeExe}" --no-warnings "${binScript}" hook --event UserPromptSubmit --source kiro${cleanMode === 'session_start' ? ' --trigger session_start' : ''}`,
      },
    });
  }
  if (recordEnabled) hooks.push({
    name: 'CrossMem Chronicle Recorder',
    trigger: 'Stop',
    action: {
      type: 'command',
      command: `"${nodeExe}" --no-warnings "${binScript}" hook --event Stop --source kiro`,
    },
  });

  const hadManaged = doc.hooks.some(isManagedKiroHook);
  const enabled = hooks.length > 0;
  const result = {
    ok: true, dryRun, hookFile, mode: cleanMode, backupPath: '', enabled,
    injectEnabled: cleanMode !== 'on_demand', hasStop: recordEnabled,
    ...(!enabled ? { removed: hadManaged } : {}),
  };
  if (!enabled && !hadManaged) return { ...result, changed: false };

  // Replace managed entries in place, keeping custom hook order and metadata.
  const pending = new Map(hooks.map(h => [h.name, h]));
  doc.hooks = doc.hooks.flatMap(h => {
    if (!isManagedKiroHook(h)) return [h];
    const replacement = pending.get(h.name);
    pending.delete(h.name);
    return replacement ? [replacement] : [];
  });
  doc.hooks.push(...pending.values());
  if (hadManaged && Object.hasOwn(doc, 'crossmemMode')) {
    delete doc.crossmemMode;
    if (doc.$schema === 'https://kiro.dev/schemas/v1/hooks.json') delete doc.$schema;
  }
  const removeFile = !doc.hooks.length && Object.keys(doc).every(k => k === 'version' || k === 'hooks');
  const nextKiroContent = JSON.stringify(doc, null, 2) + '\n';
  result.changed = removeFile || raw !== nextKiroContent;
  if (dryRun || !result.changed) return result;

  fs.mkdirSync(path.dirname(hookFile), { recursive: true });
  if (existing && opts.backup !== false) result.backupPath = backupFile(hookFile);
  if (removeFile) {
    fs.unlinkSync(hookFile);
    return result;
  }
  const tmpPath = `${hookFile}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, nextKiroContent, 'utf8');
  fs.renameSync(tmpPath, hookFile);
  return result;
}

/**
 * Returns status of CrossMem lifecycle hooks inside Claude Code's `~/.claude/settings.json`.
 */
export function getClaudeCodeHookStatus(customSettingsPath = '') {
  const settingsPath = customSettingsPath
    || path.join((process.env.CLAUDE_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.claude'), 'settings.json');
  if (!fs.existsSync(settingsPath)) {
    return { ok: true, settingsPath, exists: false, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false, hasCompact: false };
  }
  try {
    const obj = JSON.parse(fs.readFileSync(settingsPath, 'utf8') || '{}');
    const hooks = obj && typeof obj.hooks === 'object' ? obj.hooks : {};
    const hasPrompt = Array.isArray(hooks.UserPromptSubmit) && hooks.UserPromptSubmit.some(isCrossmemClaudeHookEntry);
    const hasStart = Array.isArray(hooks.SessionStart) && hooks.SessionStart.some(isCrossmemClaudeHookEntry);
    const hasCompact = Array.isArray(hooks.SessionStart) && hooks.SessionStart.some(
      (e) => isCrossmemClaudeHookEntry(e) && String(e?.matcher || '').toLowerCase().includes('compact')
    );
    const hasStop = Array.isArray(hooks.Stop) && hooks.Stop.some(isCrossmemClaudeHookEntry);
    const installed = Boolean(hasPrompt || hasStart || hasStop);
    const injectEnabled = Boolean(hasPrompt || hasStart);
    const mode = hasPrompt ? 'every_turn' : (hasStart ? 'session_start' : 'on_demand');
    return { ok: true, settingsPath, exists: true, installed, enabled: installed, injectEnabled, mode, hasStop, hasCompact };
  } catch (err) {
    return { ok: false, settingsPath, exists: true, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false, hasCompact: false, error: err?.message || String(err) };
  }
}

/**
 * Installs, updates, or cleanly removes CrossMem hooks inside Claude Code's `~/.claude/settings.json`
 * (`SessionStart` incl. `matcher: "compact"`, `UserPromptSubmit`, `Stop`) while strictly preserving all other user hooks & settings.
 */
export function configureClaudeCodeHooks(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const settingsPath = opts.settingsPath
    || path.join((process.env.CLAUDE_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.claude'), 'settings.json');
  const dir = path.dirname(settingsPath);
  if (!opts.createIfMissing && !fs.existsSync(dir)) {
    return { ok: true, skipped: true, reason: 'claude-dir-not-found', settingsPath, mode: cleanMode };
  }

  const binScript = resolveStableCrossmemBinPath(opts.binScript);
  const nodeExe = process.execPath;
  const makeEntry = (eventName, matcher = '', extraFlags = '') => ({
    ...(matcher ? { matcher } : {}),
    hooks: [{
      type: 'command',
      command: `"${nodeExe}" --no-warnings "${binScript}" hook --event ${eventName} --source claude --claude${extraFlags ? ` ${extraFlags}` : ''}`,
      timeout: 5,
    }],
  });

  let root = {};
  if (fs.existsSync(settingsPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8') || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) root = parsed;
    } catch {
      return { ok: false, settingsPath, error: 'Existing Claude settings.json contains invalid JSON; refusing to overwrite.' };
    }
  }

  const hooks = (root.hooks && typeof root.hooks === 'object' && !Array.isArray(root.hooks))
    ? { ...root.hooks }
    : {};
  const stripOurs = (arr) => (Array.isArray(arr) ? arr.filter((e) => !isCrossmemClaudeHookEntry(e)) : []);

  const nextStart = stripOurs(hooks.SessionStart);
  const nextPrompt = stripOurs(hooks.UserPromptSubmit);
  const nextStop = stripOurs(hooks.Stop);

  const keepStopOnly = cleanMode === 'on_demand' && opts.recordEnabled === true;
  if (cleanMode === 'every_turn') {
    nextStart.push(makeEntry('SessionStart', 'startup|resume|clear'));
    nextStart.push(makeEntry('SessionStart', 'compact', '--trigger compact'));
    nextPrompt.push(makeEntry('UserPromptSubmit'));
    nextStop.push(makeEntry('Stop'));
  } else if (cleanMode === 'session_start') {
    nextStart.push(makeEntry('SessionStart', 'startup|resume|clear'));
    nextStart.push(makeEntry('SessionStart', 'compact', '--trigger compact'));
    nextStop.push(makeEntry('Stop'));
  } else if (keepStopOnly) {
    nextStop.push(makeEntry('Stop'));
  }

  if (nextStart.length) hooks.SessionStart = nextStart; else delete hooks.SessionStart;
  if (nextPrompt.length) hooks.UserPromptSubmit = nextPrompt; else delete hooks.UserPromptSubmit;
  if (nextStop.length) hooks.Stop = nextStop; else delete hooks.Stop;

  if (Object.keys(hooks).length) root.hooks = hooks;
  else delete root.hooks;

  const hasCompact = cleanMode === 'every_turn' || cleanMode === 'session_start';
  if (opts.dryRun) {
    return {
      ok: true,
      dryRun: true,
      mode: cleanMode,
      settingsPath,
      enabled: cleanMode !== 'on_demand' || keepStopOnly,
      injectEnabled: cleanMode !== 'on_demand',
      hasStop: cleanMode !== 'on_demand' || keepStopOnly,
      hasCompact,
    };
  }

  const nextClaudeContent = JSON.stringify(root, null, 2) + '\n';
  if (fs.existsSync(settingsPath) && fs.readFileSync(settingsPath, 'utf8') === nextClaudeContent) {
    return {
      ok: true,
      changed: false,
      mode: cleanMode,
      settingsPath,
      backupPath: '',
      enabled: cleanMode !== 'on_demand' || keepStopOnly,
      injectEnabled: cleanMode !== 'on_demand',
      hasStop: cleanMode !== 'on_demand' || keepStopOnly,
      hasCompact,
    };
  }

  fs.mkdirSync(dir, { recursive: true });
  let backupPath = '';
  if (fs.existsSync(settingsPath) && opts.backup !== false) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    backupPath = `${settingsPath}.crossmem-bak-${stamp}`;
    try { fs.copyFileSync(settingsPath, backupPath); } catch { backupPath = ''; }
  }
  const tmpPath = `${settingsPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, nextClaudeContent, 'utf8');
  fs.renameSync(tmpPath, settingsPath);
  return {
    ok: true,
    changed: true,
    mode: cleanMode,
    settingsPath,
    backupPath,
    enabled: cleanMode !== 'on_demand' || keepStopOnly,
    injectEnabled: cleanMode !== 'on_demand',
    hasStop: cleanMode !== 'on_demand' || keepStopOnly,
    hasCompact,
  };
}

/**
 * Returns the live hook status for a single canonical IDE (`agy | codex | claude | opencode | kiro`).
 */
export function getIdeHookStatus(hostIde = 'agy', opts = {}) {
  const ide = normalizeIdeId(hostIde) || 'agy';
  const cfg = opts.cfg || loadConfig();
  const loc = opts.locations || discoverSourceLocations(cfg);
  if (ide === 'codex') return { ide: 'codex', ...getCodexHookStatus(opts.codexHooksPath || loc.codex?.hooksJson) };
  if (ide === 'claude') return { ide: 'claude', ...getClaudeCodeHookStatus(opts.claudeSettingsPath || loc.claude?.settingsJson) };
  if (ide === 'opencode') return { ide: 'opencode', ...getOpencodePluginHookStatus(opts.opencodePluginPath || loc.opencode?.pluginFile) };
  if (ide === 'kiro') return { ide: 'kiro', ...getKiroHookStatus(opts.kiroHookFile || loc.kiro?.hookFile) };
  return { ide: 'agy', ...getAntigravityRadarHookStatus(opts.agyHooksPath) };
}

/**
 * Returns live hook statuses for every IDE registered in `IDE_IDS`.
 */
export function getAllIdeHookStatuses(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const loc = opts.locations || discoverSourceLocations(cfg);
  const out = {};
  for (const ide of IDE_IDS) {
    out[ide] = getIdeHookStatus(ide, { ...opts, cfg, locations: loc });
  }
  return out;
}

/**
 * Single centralized hook synchronizer for ALL 5 IDEs (`agy`, `codex`, `claude`, `opencode`, `kiro`).
 * Replaces duplicated per-IDE `configure*Hook` blocks across WebUI, Codex launcher, MCP server, and Diagnostics.
 *
 * Options:
 * - `targets`: `'all'` | single IDE ID | array of IDE IDs (default: `'all'`)
 * - `onlyDetected`: automatic setup skips absent IDEs and beta clients. Explicit IDE IDs opt in.
 * - `usePerIdeConfig`: when true, resolves each IDE's own `resolveEffectiveConfig(cfg, ide)` injectMode & recordEnabled
 * - `recordEnabled`, `dryRun`, `backup`, `binScript`, `cfg`
 */
export function syncAllIdeHooks(mode = 'on_demand', opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const loc = opts.locations || discoverSourceLocations(cfg);
  const apps = opts.apps || detectDesktopApps(cfg);
  const rawTargets = opts.targets;
  let targetIds;
  if (!rawTargets || rawTargets === 'all') {
    targetIds = [...IDE_IDS];
  } else {
    const arr = Array.isArray(rawTargets) ? rawTargets : [rawTargets];
    const norm = arr.map((x) => normalizeIdeId(x)).filter(Boolean);
    targetIds = [...new Set(norm)];
  }
  const onlyDetected = opts.onlyDetected !== undefined
    ? Boolean(opts.onlyDetected)
    : (!rawTargets || rawTargets === 'all');

  const results = {};
  for (const ide of targetIds) {
    // Automatic setup and repair run against detected clients. Leave beta
    // configurations intact, including an existing user's hooks. Targeting an
    // IDE by name or forcing a full install explicitly opts in.
    if (IDE_CAPABILITIES[ide].beta && (!rawTargets || (rawTargets === 'all' && onlyDetected))) {
      results[ide] = { ok: true, skipped: true, reason: 'beta-opt-in' };
      continue;
    }
    const eff = opts.usePerIdeConfig ? resolveEffectiveConfig(cfg, ide) : null;
    const ideMode = eff ? String(eff.chronicle?.injectMode || 'on_demand') : String(mode || 'on_demand');
    const ideRecord = eff ? (eff.chronicle?.recordEnabled !== false) : (opts.recordEnabled !== false);
    const common = {
      recordEnabled: ideRecord,
      dryRun: Boolean(opts.dryRun),
      backup: opts.backup,
      binScript: opts.binScript,
    };
    try {
      if (ide === 'agy') {
        if (onlyDetected && !apps.antigravity?.detected) {
          results.agy = { ok: true, skipped: true, reason: 'not-detected' };
          continue;
        }
        results.agy = configureAntigravityRadarHook(ideMode, {
          ...common,
          hooksPath: opts.agyHooksPath,
          ...(opts.preserveDisabled ? { preserveDisabled: true } : {}),
        });
      } else if (ide === 'codex') {
        if (onlyDetected && !apps.codex?.detected) {
          results.codex = { ok: true, skipped: true, reason: 'not-detected' };
          continue;
        }
        results.codex = configureCodexHooks(ideMode, {
          ...common,
          hooksPath: opts.codexHooksPath || loc.codex?.hooksJson,
          createIfMissing: Boolean(opts.createIfMissing),
        });
      } else if (ide === 'claude') {
        const desktopOnly = apps.claude?.desktopDetected && !apps.claude.codeDetected;
        if (desktopOnly || (onlyDetected && !apps.claude?.detected)) {
          results.claude = { ok: true, skipped: true, reason: desktopOnly ? 'desktop-only' : 'not-detected' };
          continue;
        }
        results.claude = configureClaudeCodeHooks(ideMode, {
          ...common,
          settingsPath: opts.claudeSettingsPath || loc.claude?.settingsJson,
          createIfMissing: Boolean(opts.createIfMissing || apps.claude?.codeDetected),
        });
      } else if (ide === 'opencode') {
        if (onlyDetected && !apps.opencode?.detected) {
          results.opencode = { ok: true, skipped: true, reason: 'not-detected' };
          continue;
        }
        results.opencode = configureOpencodePluginHook(ideMode, {
          ...common,
          pluginPath: opts.opencodePluginPath || loc.opencode?.pluginFile,
        });
      } else if (ide === 'kiro') {
        if (onlyDetected && !apps.kiro?.detected) {
          results.kiro = { ok: true, skipped: true, reason: 'not-detected' };
          continue;
        }
        results.kiro = configureKiroHooks(ideMode, {
          ...common,
          hookFile: opts.kiroHookFile || loc.kiro?.hookFile,
          createIfMissing: Boolean(opts.createIfMissing),
        });
      }
    } catch (err) {
      results[ide] = { ok: false, error: err?.message || String(err) };
    }
  }
  return { ok: true, targets: targetIds, results };
}

/**
 * Checks whether any detached `crossmem crystallize-turn` worker currently holds a live write lock.
 */
export function isAnyCrystallizerLockActive(locksDir = '', scope = null) {
  try {
    const filter = scope && typeof scope === 'object' ? scope : null;
    const wantSession = String(filter?.sessionUid || '').trim();
    const wantSource = String(filter?.source || '').trim().toLowerCase();
    const wantProject = String(filter?.projectKey || '').trim();
    if (filter?.requireSession && !wantSession) return false;
    const dir = locksDir || path.join((process.env.CROSSMEM_HOME || '').trim() || path.join(os.homedir(), '.crossmem'), 'locks');
    if (!fs.existsSync(dir)) return false;
    const now = Date.now();
    for (const name of fs.readdirSync(dir)) {
      if (!name.startsWith('write-') || !name.endsWith('.lock')) continue;
      const fp = path.join(dir, name);
      try {
        const j = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
        const age = now - Number(j.startedAt || 0);
        if (age < 0 || age > 25_000) continue;
        if (filter) {
          const lockSession = String(j.sessionUid || '').trim();
          const lockSource = String(j.source || (lockSession.includes(':') ? lockSession.split(':')[0] : '')).trim().toLowerCase();
          const lockProject = String(j.projectKey || '').trim();
          if (wantSession) {
            if (lockSession !== wantSession) continue;
          } else if (wantSource && wantProject) {
            if (lockSource !== wantSource || lockProject !== wantProject) continue;
          } else if (wantSource) {
            if (lockSource !== wantSource) continue;
          } else if (wantProject) {
            if (lockProject !== wantProject) continue;
          }
        }
        const pid = Number(j.pid || 0);
        if (pid > 0) {
          try { process.kill(pid, 0); return true; } catch {}
        } else {
          return true;
        }
      } catch {}
    }
  } catch {}
  return false;
}

function removeJsonMcpKey(configPath, serverName = 'crossmem', dryRun = false) {
  if (!configPath || !fs.existsSync(configPath)) return { ok: true, removed: false, configPath };
  let obj;
  try { obj = JSON.parse(fs.readFileSync(configPath, 'utf8') || '{}'); } catch { return { ok: false, configPath, error: 'Invalid JSON' }; }
  if (!obj?.mcpServers || !Object.prototype.hasOwnProperty.call(obj.mcpServers, serverName)) {
    return { ok: true, removed: false, configPath };
  }
  if (dryRun) return { ok: true, dryRun: true, removed: true, configPath };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupPath = `${configPath}.crossmem-bak-${stamp}`;
  try { fs.copyFileSync(configPath, backupPath); } catch {}
  delete obj.mcpServers[serverName];
  fs.writeFileSync(configPath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  return { ok: true, removed: true, configPath, backupPath };
}

function removeCodexTomlSection(tomlPath, dryRun = false) {
  if (!tomlPath || !fs.existsSync(tomlPath)) return { ok: true, removed: false, configPath: tomlPath };
  const raw = fs.readFileSync(tomlPath, 'utf8');
  if (!/^\s*\[mcp_servers\.crossmem\]\s*$/m.test(raw)) return { ok: true, removed: false, configPath: tomlPath };
  const lines = raw.split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const line of lines) {
    if (/^\s*\[mcp_servers\.crossmem\]\s*$/.test(line)) { skipping = true; continue; }
    if (skipping && /^\s*\[/.test(line)) { skipping = false; }
    if (!skipping) out.push(line);
  }
  const cleaned = out.join('\n').replace(/\n{3,}/g, '\n\n');
  if (dryRun) return { ok: true, dryRun: true, removed: true, configPath: tomlPath };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupPath = `${tomlPath}.crossmem-bak-${stamp}`;
  try { fs.copyFileSync(tomlPath, backupPath); } catch {}
  fs.writeFileSync(tomlPath, cleaned.trimEnd() + '\n', 'utf8');
  return { ok: true, removed: true, configPath: tomlPath, backupPath };
}

function normalizeUninstallTargets(rawTargets) {
  const all = [...IDE_APP_KEYS];
  if (!rawTargets || (Array.isArray(rawTargets) && !rawTargets.length)) return all;
  const arr = Array.isArray(rawTargets) ? rawTargets : String(rawTargets).split(',');
  const out = new Set();
  for (const item of arr) {
    const s = String(item || '').trim().toLowerCase();
    if (!s || s === 'all') return all;
    const id = normalizeIdeId(s);
    if (id === 'agy') out.add('antigravity');
    else if (id) out.add(id);
  }
  return out.size ? [...out] : all;
}

/**
 * Cleanly uninstalls CrossMem MCP registrations, hooks, skills, commands, sidecar, and shortcuts
 * for the selected IDE target(s) (`codex`, `claude`, `antigravity`, or all when omitted / `all`).
 * Always creates timestamped backups first and never deletes user chats or memory.db.
 */
export function uninstallCrossmemIntegrations(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const loc = opts.locations || discoverSourceLocations(cfg);
  const dryRun = Boolean(opts.dryRun);
  const home = opts.homeDir || os.homedir();
  const targets = new Set(normalizeUninstallTargets(opts.targets || opts.target));
  const removed = {
    targets: [...targets],
    mcp: {},
    hooks: {},
    paths: [],
  };

  const rmTargets = [];
  if (targets.has('antigravity')) {
    removed.mcp.antigravity = removeJsonMcpKey(loc.agy?.mcpConfig, 'crossmem', dryRun);
    const agyHooksPath = opts.agyHooksPath || path.join(home, '.gemini', 'config', 'hooks.json');
    removed.hooks.antigravity = fs.existsSync(agyHooksPath)
      ? (dryRun ? { ok: true, dryRun: true, hooksPath: agyHooksPath } : configureAntigravityRadarHook('on_demand', { recordEnabled: false, hooksPath: agyHooksPath }))
      : { ok: true, skipped: true };
    rmTargets.push(
      path.join(home, '.gemini', 'config', 'skills', 'crossmem'),
      path.join(home, '.gemini', 'config', 'skills', 'smartcompact'),
      path.join(home, '.gemini', 'config', 'plugins', 'crossmem-sidecar'),
    );
  }
  if (targets.has('codex')) {
    removed.mcp.codex = removeCodexTomlSection(loc.codex?.configToml, dryRun);
    removed.hooks.codex = loc.codex?.hooksJson && fs.existsSync(loc.codex.hooksJson)
      ? configureCodexHooks('on_demand', { recordEnabled: false, dryRun, hooksPath: loc.codex.hooksJson })
      : { ok: true, skipped: true };
    if (loc.codex?.home) {
      rmTargets.push(
        path.join(loc.codex.home, 'skills', 'crossmem'),
        path.join(loc.codex.home, 'skills', 'smartcompact'),
        path.join(loc.codex.home, 'prompts', 'crossmem.md'),
        ...BUNDLED_EXTRA_PROMPTS.map((n) => path.join(loc.codex.home, 'prompts', n)),
      );
    }
    if (process.platform === 'win32') {
      const startMenu = path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Codex (CrossMem).lnk');
      const desktop = path.join(home, 'Desktop', 'Codex (CrossMem).lnk');
      rmTargets.push(startMenu, desktop);
    } else if (process.platform === 'darwin') {
      rmTargets.push(path.join(home, 'Applications', 'Codex (CrossMem).app'));
    }
  }
  if (targets.has('claude')) {
    removed.mcp.claudeDesktop = removeJsonMcpKey(loc.claude?.desktopConfig, 'crossmem', dryRun);
    removed.mcp.claudeCode = removeJsonMcpKey(loc.claude?.codeMcpConfig, 'crossmem', dryRun);
    removed.hooks.claudeCode = loc.claude?.settingsJson && fs.existsSync(loc.claude.settingsJson)
      ? configureClaudeCodeHooks('on_demand', { recordEnabled: false, dryRun, settingsPath: loc.claude.settingsJson })
      : { ok: true, skipped: true };
    if (loc.claude?.configDir) {
      rmTargets.push(
        path.join(loc.claude.configDir, 'skills', 'crossmem'),
        path.join(loc.claude.configDir, 'skills', 'smartcompact'),
        path.join(loc.claude.configDir, 'commands', 'crossmem.md'),
        ...BUNDLED_EXTRA_PROMPTS.map((n) => path.join(loc.claude.configDir, 'commands', n)),
      );
    }
  }
  if (targets.has('opencode')) {
    removed.mcp.opencode = removeOpencodeJsonMcpKey(loc.opencode?.configJson, 'crossmem', dryRun);
    removed.hooks.opencode = loc.opencode?.pluginFile && fs.existsSync(loc.opencode.pluginFile)
      ? configureOpencodePluginHook('on_demand', { recordEnabled: false, dryRun, pluginPath: loc.opencode.pluginFile })
      : { ok: true, skipped: true };
    if (!dryRun && opts.unpatchAsar !== false) {
      removed.asar = removed.asar || {};
      removed.asar.opencode = unpatchOpenCodeDesktopAsar({
        homeDir: home,
        restart: Boolean(opts.restart),
        skipProcessCheck: Boolean(opts.skipProcessCheck),
      });
    }
    if (loc.opencode?.configDir) {
      rmTargets.push(
        path.join(loc.opencode.configDir, 'skills', 'crossmem'),
        path.join(loc.opencode.configDir, 'skills', 'smartcompact'),
        path.join(loc.opencode.configDir, 'command', 'crossmem.md'),
        ...BUNDLED_EXTRA_PROMPTS.map((n) => path.join(loc.opencode.configDir, 'command', n)),
      );
    }
    if (process.platform === 'win32') {
      const startMenu = path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'OpenCode (CrossMem).lnk');
      const desktop = path.join(home, 'Desktop', 'OpenCode (CrossMem).lnk');
      rmTargets.push(startMenu, desktop);
    } else if (process.platform === 'darwin') {
      rmTargets.push(path.join(home, 'Applications', 'OpenCode (CrossMem).app'));
    }
  }
  if (targets.has('kiro')) {
    removed.mcp.kiro = removeJsonMcpKey(loc.kiro?.mcpConfig, 'crossmem', dryRun);
    removed.hooks.kiro = loc.kiro?.hookFile && fs.existsSync(loc.kiro.hookFile)
      ? configureKiroHooks('on_demand', { recordEnabled: false, dryRun, hookFile: loc.kiro.hookFile })
      : { ok: true, skipped: true };
    if (loc.kiro?.skillsDir) {
      rmTargets.push(path.join(loc.kiro.skillsDir, 'crossmem'));
    }
  }

  for (const p of rmTargets) {
    if (!p || !fs.existsSync(p)) continue;
    removed.paths.push(p);
    if (!dryRun) {
      try { fs.rmSync(p, { recursive: true, force: true }); } catch {}
    }
  }
  const ok = [...Object.values(removed.mcp), ...Object.values(removed.hooks)].every(item => item?.ok !== false);
  return { ok, dryRun, targets: [...targets], removed };
}

// A missing session in the LRU must never display another chat's prompt or
// injected Markdown. Legacy files can have an exact key without an embedded ID.
function selectHookRecord(records, sessionUid, projectKey) {
  if (sessionUid) {
    const exact = records[sessionUid];
    if (exact && (!exact.sessionUid || exact.sessionUid === sessionUid)) return exact;
    if (projectKey && records[projectKey]?.sessionUid === sessionUid) return records[projectKey];
    return records._latest?.sessionUid === sessionUid ? records._latest : null;
  }
  if (projectKey) return records[projectKey] || (records._latest?.projectKey === projectKey ? records._latest : null);
  return records._latest || null;
}

// Cross-host diagnostics only consume timestamps and allowlisted status codes.
// Never return queries, topic IDs, project names or content from other chats.
export function readIdeHookHealth(locksDir, now = Date.now()) {
  const result = {};
  const read = file => {
    try { return JSON.parse(fs.readFileSync(path.join(locksDir, file), 'utf8')); }
    catch { return null; }
  };
  for (const entry of Object.values(read('hook-radar-state.json') || {})) {
    if (typeof entry?.sessionUid !== 'string') continue;
    const ide = entry.sessionUid.split(':', 1)[0];
    if (!IDE_IDS.includes(ide) || !entry.sessionUid.startsWith(ide + ':')) continue;
    const delivered = entry.skippedUnchanged ? entry.lastDelivery : entry;
    const ts = Number(delivered?.ts);
    if (!(ts > 0 && ts <= now && delivered?.approxTokens > 0) || ts <= (result[ide]?.ts || 0)) continue;
    result[ide] = { ts };
  }
  const oc = read('opencode-hook-error.json');
  if (['hook_failed','invalid_output','hook_timeout'].includes(oc?.reason)
      && oc.ts > (result.opencode?.ts || 0) && oc.ts <= now) {
    result.opencode = { ...result.opencode, error: oc.reason, failedAt: Number(oc.ts) };
  }
  return result;
}

/**
 * Reads the latest AntiGravity hook injection telemetry (0 API calls, 1 tiny JSON file).
 * Powers live pulse feedback, hover timestamps, and the "What the agent sees" inspector.
 */
export function getLastHookInjectionState(locksDir = '', sessionUid = '', projectKey = '') {
  try {
    const dir = locksDir || path.join((process.env.CROSSMEM_HOME || '').trim() || path.join(os.homedir(), '.crossmem'), 'locks');
    const sp = path.join(dir, 'hook-radar-state.json');
    if (!fs.existsSync(sp)) return null;
    const obj = JSON.parse(fs.readFileSync(sp, 'utf8') || '{}');
    if (!obj || typeof obj !== 'object') return null;
    const hit = selectHookRecord(obj, sessionUid, projectKey);
    if (!hit || (!hit.ts && !hit.lastCheckedTs)) return null;
    return {
      ts: Number(hit.ts || 0),
      lastCheckedTs: Number(hit.lastCheckedTs || hit.ts || 0),
      event: String(hit.event || ''),
      projectKey: String(hit.projectKey || ''),
      sessionUid: String(hit.sessionUid || ''),
      p1: Number(hit.p1 || 0),
      p2: Number(hit.p2 || 0),
      p3: Number(hit.p3 || 0),
      revived: Number(hit.revived || 0),
      approxTokens: Number(hit.approxTokens || 0),
      queryPreview: String(hit.queryPreview || ''),
      selectionMethod: String(hit.selectionMethod || ''),
      fallbackReason: String(hit.fallbackReason || ''),
      localEvaluatedCount: Number(hit.localEvaluatedCount || 0),
      skippedUnchanged: Boolean(hit.skippedUnchanged),
      activated: Array.isArray(hit.activated) ? hit.activated : [],
      revivedIds: Array.isArray(hit.revivedIds) ? hit.revivedIds : [],
      excluded: Array.isArray(hit.excluded) ? hit.excluded : [],
    };
  } catch {
    return null;
  }
}

/**
 * Reads the exact last rendered Markdown payload injected by the lifecycle hook
 * (SessionStart / PreInvocation / UserPromptSubmit) for transparent user inspection.
 */
export function getLastHookContextSnapshot(locksDir = '', sessionUid = '', projectKey = '') {
  try {
    const dir = locksDir || path.join((process.env.CROSSMEM_HOME || '').trim() || path.join(os.homedir(), '.crossmem'), 'locks');
    const sp = path.join(dir, 'hook-last-context.json');
    if (!fs.existsSync(sp)) return null;
    const obj = JSON.parse(fs.readFileSync(sp, 'utf8') || '{}');
    if (!obj || typeof obj !== 'object') return null;
    const hit = selectHookRecord(obj, sessionUid, projectKey);
    if (!hit || !hit.rendered) return null;
    return {
      ts: Number(hit.ts || 0),
      lastCheckedTs: Number(hit.lastCheckedTs || hit.ts || 0),
      event: String(hit.event || ''),
      projectKey: String(hit.projectKey || ''),
      sessionUid: String(hit.sessionUid || ''),
      queryPreview: String(hit.queryPreview || ''),
      skippedUnchanged: Boolean(hit.skippedUnchanged),
      approxTokens: Number(hit.approxTokens || 0),
      p1: Number(hit.p1 || 0),
      p2: Number(hit.p2 || 0),
      p3: Number(hit.p3 || 0),
      revived: Number(hit.revived || 0),
      activated: Array.isArray(hit.activated) ? hit.activated : [],
      revivedIds: Array.isArray(hit.revivedIds) ? hit.revivedIds : [],
      excluded: Array.isArray(hit.excluded) ? hit.excluded : [],
      rendered: String(hit.rendered || ''),
      semanticUsed: Boolean(hit.semanticUsed),
      selectionMethod: String(hit.selectionMethod || ''),
      planIncluded: Boolean(hit.planIncluded),
      evaluatedCount: Number(hit.evaluatedCount || 0),
      fallbackReason: String(hit.fallbackReason || ''),
      ...(hit.coverage && { coverage: Object.fromEntries(['full', 'summary', 'reference', 'omitted'].map(key =>
        [key, Array.isArray(hit.coverage[key]) ? hit.coverage[key].filter(id => typeof id === 'string') : []])) }),
      ...(hit.sessionUid?.startsWith('codex:') ? codexDeliveryFields(hit) : {}),
    };
  } catch {
    return null;
  }
}

function codexDeliveryFields(hit) {
  const fields = {};
  for (const key of ['startedAt', 'durationMs', 'waitingMs', 'radarMs', 'semanticMs']) {
    if (Number.isFinite(hit[key]) && hit[key] >= 0) fields[key] = hit[key];
  }
  if (typeof hit.turnId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(hit.turnId)) fields.turnId = hit.turnId;
  if (/^[a-f0-9]{64}$/.test(hit.contentSha256)) fields.contentSha256 = hit.contentSha256;
  if (['full', 'delta', 'session', 'post_compact'].includes(hit.packageKind)) fields.packageKind = hit.packageKind;
  const check = hit.lastCheck;
  if (hit.skippedUnchanged && check?.reason === 'skip-unchanged' && check.event === 'UserPromptSubmit'
      && Number.isFinite(check.ts) && check.ts >= hit.ts && check.ts === hit.lastCheckedTs) {
    fields.lastCheck = { event: check.event, ts: check.ts, reason: check.reason,
      durationMs: Number.isFinite(check.durationMs) ? check.durationMs : undefined };
  }
  return fields;
}

// An inspector can be opened before a route is known, for an explicitly
// selected project, or after an IDE / conversation switch. Only show the
// recorded payload for the exact conversation and project being inspected.
export function getSessionHookSnapshot(locksDir, sessionUid, projectKey, hostSource) {
  if (!sessionUid || !projectKey || !hostSource || !sessionUid.startsWith(hostSource + ':')) return null;
  const hit = getLastHookContextSnapshot(locksDir, sessionUid, projectKey);
  if (!hit || hit.sessionUid !== sessionUid || hit.projectKey !== projectKey
      || !(hit.ts > 0 && hit.ts <= Date.now()) || !hit.rendered.trim()) return null;
  if (hostSource === 'codex' && (!CODEX_INJECTION_EVENTS.includes(hit.event.replace(/:compact$/, ''))
      || !(hit.approxTokens > 0))) return null;
  return hit;
}

export async function inspectSessionHookSnapshot(locksDir, sessionUid, projectKey, hostSource, db, cfg) {
  const hit = getSessionHookSnapshot(locksDir, sessionUid, projectKey, hostSource);
  if (hit && hostSource === 'codex') {
    const { readCodexHostEvidence } = await import('./codex_delivery_evidence.js');
    hit.hostEvidence = await readCodexHostEvidence(hit, { db, cfg });
  }
  return hit;
}

export function getCodexPlusPlusUserScriptsDir() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Codex++', 'user_scripts');
  }
  return path.join(os.homedir(), '.config', 'Codex++', 'user_scripts');
}

/**
 * Installs or updates the CrossMem extension package inside Codex++ (`user_scripts/crossmem/`).
 * Bundles `ui_i18n.js` + `unified_ui.js` + `codex_topbar_runtime.js` + `renderer.js` into a single
 * CSP-clean `main.js` alongside `codexpp.json` and `backend/main.mjs` (zero eval, full hot-reload!).
 */
export function installCodexPlusPlusExtension(opts = {}) {
  const dryRun = Boolean(opts.dryRun);
  const appRoot = opts.appRoot ? path.resolve(opts.appRoot) : path.resolve(__dirname, '..');
  const srcExtDir = path.join(appRoot, 'integrations', 'codexpp');
  const userScriptsDir = opts.userScriptsDir || getCodexPlusPlusUserScriptsDir();
  const destDir = path.join(userScriptsDir, 'crossmem');

  const manifestSrc = path.join(srcExtDir, 'codexpp.json');
  const backendSrc = path.join(srcExtDir, 'backend', 'main.mjs');
  const rendererSrc = path.join(srcExtDir, 'renderer.js');
  if (!fs.existsSync(manifestSrc) || !fs.existsSync(backendSrc) || !fs.existsSync(rendererSrc)) {
    return { ok: false, error: 'Bundled Codex++ extension sources missing.' };
  }

  let pkgVer = '1.7.0';
  try {
    pkgVer = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8'))?.version || pkgVer;
  } catch {}
  const manifestObj = JSON.parse(fs.readFileSync(manifestSrc, 'utf8'));
  manifestObj.version = String(pkgVer).split('-')[0] || '1.7.0';

  const i18nSrc = renderBrowserI18nScript();
  const uiSrc = uiBundle.desktopSource(path.join(appRoot, 'src'));
  const rtSrc = fs.readFileSync(path.join(appRoot, 'src', 'codex_topbar_runtime.js'), 'utf8');
  const glueSrc = fs.readFileSync(rendererSrc, 'utf8');
  const bundledMainJs = `${i18nSrc}\n;\n${uiSrc}\n;\n${rtSrc}\n;\n${glueSrc}\n`;
  const backendJs = fs.readFileSync(backendSrc, 'utf8');
  const ptrJson = JSON.stringify({ crossmemRoot: appRoot, version: pkgVer }, null, 2) + '\n';

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      destDir,
      files: ['codexpp.json', 'main.js', 'backend/main.mjs', 'crossmem-root.json'],
    };
  }

  fs.mkdirSync(path.join(destDir, 'backend'), { recursive: true });
  fs.writeFileSync(path.join(destDir, 'codexpp.json'), JSON.stringify(manifestObj, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(destDir, 'main.js'), bundledMainJs, 'utf8');
  fs.writeFileSync(path.join(destDir, 'backend', 'main.mjs'), backendJs, 'utf8');
  fs.writeFileSync(path.join(destDir, 'crossmem-root.json'), ptrJson, 'utf8');

  return {
    ok: true,
    installed: true,
    destDir,
    version: pkgVer,
    files: ['codexpp.json', 'main.js', 'backend/main.mjs', 'crossmem-root.json'],
  };
}

/**
 * 1-click installer for AntiGravity Features (native topbar, 12-language UI, 5h/1w quotas)
 * triggered explicitly by user consent from CrossMem WebUI / Wizard / Sidecar when plain
 * Google AntiGravity is detected without AntiGravity Features.
 */
export async function installAntigravityFeaturesFromUi(opts = {}) {
  const existing = detectAntigravityFeaturesInstalled();
  if (existing.installed) {
    return { ok: true, alreadyInstalled: true, version: existing.version, restartRequired: false };
  }
  if (opts.dryRun) {
    return { ok: true, dryRun: true, platform: process.platform, restartRequired: true };
  }
  const isWin = process.platform === 'win32';
  const scriptUrl = isWin
    ? 'https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.ps1'
    : 'https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/install.sh';
  const fetchFn = opts.fetchImpl || fetch;
  let scriptText = '';
  try {
    const r = await fetchFn(scriptUrl, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { ok: false, error: `Download failed (HTTP ${r.status})` };
    scriptText = await r.text();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
  if (!scriptText || scriptText.length < 100) {
    return { ok: false, error: 'Downloaded installer script is empty' };
  }
  const tmpFile = path.join(os.tmpdir(), `agy-features-install-${Date.now()}.${isWin ? 'ps1' : 'sh'}`);
  fs.writeFileSync(tmpFile, scriptText, { mode: 0o700 });
  try {
    const cmd = isWin ? 'powershell.exe' : 'bash';
    const args = isWin
      ? ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile]
      : [tmpFile];
    const runRes = await new Promise((resolve) => {
      execFile(cmd, args, { timeout: 180000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({ ok: !err, code: err?.code || 0, stdout: String(stdout || ''), stderr: String(stderr || ''), err });
      });
    });
    if (!runRes.ok) {
      return { ok: false, error: (runRes.stderr || runRes.stdout || runRes.err?.message || 'Installer exited with error').trim().slice(-400) };
    }
    const binScript = opts.binScript || path.resolve(__dirname, '..', 'bin', 'crossmem.js');
    try {
      configureDesktopApps({ targets: ['antigravity'], binScript });
    } catch {}
    const after = detectAntigravityFeaturesInstalled();
    return {
      ok: true,
      installed: Boolean(after.installed),
      version: after.version || '',
      restartRequired: true,
    };
  } finally {
    try { fs.rmSync(tmpFile, { force: true }); } catch {}
  }
}
