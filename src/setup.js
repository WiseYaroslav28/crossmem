import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSourceLocations, loadConfig, patchConfig, resolveEffectiveConfig } from './config.js';
import { patchOpenCodeDesktopAsar, unpatchOpenCodeDesktopAsar } from './asar_patcher.js';
import { renderBrowserI18nScript } from './ui_i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_SKILL_DIR = path.resolve(__dirname, '..', 'skills', 'crossmem');
const BUNDLED_SKILL_PATH = path.join(BUNDLED_SKILL_DIR, 'SKILL.md');
const BUNDLED_REFS_DIR = path.join(BUNDLED_SKILL_DIR, 'references');
const BUNDLED_PROMPT_PATH = path.join(BUNDLED_SKILL_DIR, 'prompts', 'crossmem.md');
const BUNDLED_EXTRA_PROMPTS = Object.freeze(['crossmem-setup.md', 'crossmem-chat.md']);

function syncSlashPrompts(destDir, dryRun = false) {
  const main = syncExactFile(BUNDLED_PROMPT_PATH, path.join(destDir, 'crossmem.md'), dryRun);
  let changed = Boolean(main.changed);
  const extras = [];
  for (const name of BUNDLED_EXTRA_PROMPTS) {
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
  const slashPrompt = syncSlashPrompts(path.join(codexHome, 'prompts'), dryRun);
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
 * for all already-installed IDEs (AntiGravity, Codex, Claude). Never modifies MCP configs.
 */
export function syncBundledCrossmemSkills(opts = {}) {
  const cfg = opts.cfg || loadConfig();
  const dryRun = Boolean(opts.dryRun);
  const loc = discoverSourceLocations(cfg);
  const home = opts.homeDir || os.homedir();
  const out = { ok: true, dryRun, synced: {} };

  const agySkillsRoot = path.join(home, '.gemini', 'config', 'skills');
  if (opts.forceAll || loc.agy.exists || fs.existsSync(path.join(home, '.gemini', 'config'))) {
    out.synced.antigravity = syncSkillFile(path.join(agySkillsRoot, 'crossmem', 'SKILL.md'), dryRun);
  }
  const codexHome = opts.codexHome || loc.codex.home;
  if (codexHome && (opts.forceAll || loc.codex.exists || fs.existsSync(codexHome))) {
    out.synced.codex = syncCodexSkillBundle(codexHome, dryRun);
  }
  const claudeDir = opts.claudeConfigDir || loc.claude.configDir;
  if (claudeDir && (opts.forceAll || fs.existsSync(claudeDir))) {
    const sk = syncSkillFile(path.join(claudeDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
    const cmd = syncSlashPrompts(path.join(claudeDir, 'commands'), dryRun);
    out.synced.claude = { ...sk, changed: Boolean(sk.changed || cmd.changed), slashCommand: cmd };
  }
  const opencodeDir = opts.opencodeConfigDir || loc.opencode?.configDir;
  if (opencodeDir && (opts.forceAll || loc.opencode?.exists || fs.existsSync(opencodeDir))) {
    const sk = syncSkillFile(path.join(opencodeDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
    const cmd = syncSlashPrompts(path.join(opencodeDir, 'command'), dryRun);
    out.synced.opencode = { ...sk, changed: Boolean(sk.changed || cmd.changed), slashCommand: cmd };
  }
  return out;
}

function backupFile(filePath) {
  if (!fs.existsSync(filePath)) return '';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const bak = `${filePath}.crossmem-bak-${stamp}`;
  fs.copyFileSync(filePath, bak);
  return bak;
}

function patchJsonMcpConfig(configPath, entry, dryRun = false) {
  let obj = {};
  if (fs.existsSync(configPath)) {
    obj = JSON.parse(fs.readFileSync(configPath, 'utf8'));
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
      const obj = JSON.parse(fs.readFileSync(cfgPath, 'utf8') || '{}');
      const servers = obj?.mcpServers && typeof obj.mcpServers === 'object' ? obj.mcpServers : {};
      for (const [name, def] of Object.entries(servers)) {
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
function stripJsoncComments(raw) {
  let out = '';
  let inStr = false;
  let esc = false;
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1] || '';
    if (inLine) {
      if (ch === '\n') { inLine = false; out += ch; }
      continue;
    }
    if (inBlock) {
      if (ch === '*' && next === '/') { inBlock = false; i++; }
      continue;
    }
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '/' && next === '/') { inLine = true; i++; continue; }
    if (ch === '/' && next === '*') { inBlock = true; i++; continue; }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function detectOpenCodeDesktopExe(homeDir = os.homedir()) {
  const candidates = [];
  if (process.platform === 'win32') {
    const la = process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    candidates.push(
      path.join(la, 'Programs', 'ai.opencode.desktop', 'OpenCode.exe'),
      path.join(la, 'Programs', 'OpenCode', 'OpenCode.exe'),
      path.join(la, 'Programs', 'opencode', 'OpenCode.exe'),
      path.join(la, 'opencode', 'OpenCode.exe'),
    );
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
    if (c && fs.existsSync(c)) return c;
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
  const binScript = opts.binScript
    ? path.resolve(opts.binScript)
    : path.resolve(__dirname, '..', 'bin', 'crossmem.js');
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
import { execFileSync, spawn } from 'node:child_process';

const CROSSMEM_NODE = ${JSON.stringify(nodeExe)};
const CROSSMEM_BIN = ${JSON.stringify(binScript)};
const CROSSMEM_INJECT_MODE = '${cleanMode}';
const CROSSMEM_RECORD_ENABLED = ${recordEnabled ? 'true' : 'false'};

const seenSessions = new Set();

function runPreTurnHook(payload) {
  try {
    const out = execFileSync(CROSSMEM_NODE, ['--no-warnings', CROSSMEM_BIN, 'hook', '--event', 'PreInvocation', '--source', 'opencode'], {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      timeout: 4000,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const parsed = JSON.parse(String(out || '').trim() || '{}');
    return String(parsed?.hookSpecificOutput?.additionalContext || parsed?.systemMessage || '').trim();
  } catch {
    return '';
  }
}

function triggerStopCrystallizer(payload) {
  try {
    const child = spawn(CROSSMEM_NODE, ['--no-warnings', CROSSMEM_BIN, 'hook', '--event', 'Stop', '--source', 'opencode'], {
      detached: true,
      windowsHide: true,
      stdio: ['pipe', 'ignore', 'ignore'],
    });
    try { child.stdin.end(JSON.stringify(payload)); } catch {}
    child.unref();
  } catch {}
}

function ensureCoreDaemonInBackground() {
  try {
    fetch('http://127.0.0.1:39229/api/daemon/health', { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('down'); })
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
  ensureCoreDaemonInBackground();
  return {
    'experimental.chat.messages.transform': async (input, output) => {
      if (CROSSMEM_INJECT_MODE === 'on_demand') return;
      const msgs = Array.isArray(output?.messages) ? output.messages : [];
      if (!msgs.length) return;
      const sessionId = String(input?.sessionID || input?.sessionId || msgs[0]?.info?.sessionID || '');
      if (CROSSMEM_INJECT_MODE === 'session_start' && sessionId && seenSessions.has(sessionId)) return;
      if (sessionId) seenSessions.add(sessionId);
      const lastUser = [...msgs].reverse().find((m) => (m?.info?.role || m?.role) === 'user');
      const promptText = Array.isArray(lastUser?.parts)
        ? lastUser.parts.map((p) => (p?.type === 'text' ? p.text : '')).filter(Boolean).join('\\n')
        : '';
      const injected = runPreTurnHook({
        conversation_id: sessionId ? ('opencode:' + sessionId) : '',
        cwd,
        workspace: cwd,
        prompt: promptText.slice(0, 2000),
        source: 'opencode',
      });
      if (injected && lastUser && Array.isArray(lastUser.parts)) {
        lastUser.parts.unshift({ type: 'text', text: '<crossmem_context>\\n' + injected + '\\n</crossmem_context>' });
      }
    },
    event: async ({ event }) => {
      if (!CROSSMEM_RECORD_ENABLED || !event) return;
      if (event.type === 'session.idle') {
        const sessionId = String(event.properties?.sessionID || event.properties?.sessionId || '');
        triggerStopCrystallizer({
          conversation_id: sessionId ? ('opencode:' + sessionId) : '',
          cwd,
          workspace: cwd,
          source: 'opencode',
        });
      }
    },
  };
};

export default CrossMemPlugin;
`;

  if (dryRun) {
    return { ok: true, dryRun: true, pluginPath, mode: cleanMode, enabled: true, hasStop: recordEnabled };
  }
  fs.mkdirSync(path.dirname(pluginPath), { recursive: true });
  const backupPath = fs.existsSync(pluginPath) ? backupFile(pluginPath) : '';
  fs.writeFileSync(pluginPath, pluginSrc, 'utf8');
  return { ok: true, pluginPath, backupPath, mode: cleanMode, enabled: true, hasStop: recordEnabled };
}

export function detectDesktopApps(cfg = loadConfig()) {
  const loc = discoverSourceLocations(cfg);
  const agyFeatures = detectAntigravityFeaturesInstalled(cfg);
  const sidecarDir = getAntigravitySidecarPluginDir();
  const sidecarInstalled = fs.existsSync(path.join(sidecarDir, 'plugin.json'));
  const opencodeDesktopExe = detectOpenCodeDesktopExe();
  return {
    antigravity: {
      detected: loc.agy.exists || fs.existsSync(path.dirname(loc.agy.mcpConfig)),
      mcpConfig: loc.agy.mcpConfig,
      mcpConfigured: hasJsonKey(loc.agy.mcpConfig, 'crossmem'),
      historyDir: loc.agy.brainDir,
      historyAvailable: loc.agy.exists,
      featuresInstalled: agyFeatures.installed,
      featuresVersion: agyFeatures.version,
      featuresDir: agyFeatures.dir,
      sidecarInstalled,
      sidecarPluginDir: sidecarDir,
    },
    codex: {
      detected: loc.codex.exists || fs.existsSync(loc.codex.home),
      configToml: loc.codex.configToml,
      mcpConfigured: hasTomlSection(loc.codex.configToml, 'mcp_servers.crossmem'),
      historyDir: loc.codex.sessionsDir,
      historyAvailable: loc.codex.exists,
    },
    claude: {
      detected: Boolean(loc.claude.desktopInstalled || loc.claude.codeInstalled || loc.claude.projectsExist),
      desktopDetected: loc.claude.desktopInstalled,
      desktopConfig: loc.claude.desktopConfig,
      desktopMcpConfigured: hasJsonKey(loc.claude.desktopConfig, 'crossmem'),
      codeDetected: Boolean(loc.claude.codeInstalled || loc.claude.projectsExist),
      codeMcpConfig: loc.claude.codeMcpConfig,
      codeMcpConfigured: hasJsonKey(loc.claude.codeMcpConfig, 'crossmem'),
      codeHooks: getClaudeCodeHookStatus(loc.claude.settingsJson),
      mcpConfigured: hasJsonKey(loc.claude.desktopConfig, 'crossmem') || hasJsonKey(loc.claude.codeMcpConfig, 'crossmem'),
      codeHistoryDir: loc.claude.projectsDir,
      codeHistoryAvailable: loc.claude.projectsExist,
    },
    opencode: {
      beta: true,
      detected: Boolean(opencodeDesktopExe || loc.opencode?.exists),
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
  };
}

function hasJsonKey(filePath, serverName) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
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
  const targets = new Set((opts.targets && opts.targets.length ? opts.targets : ['antigravity', 'codex', 'claude', 'opencode']).map((t) => t.toLowerCase()));
  const dryRun = Boolean(opts.dryRun);
  const binScript = opts.binScript ? path.resolve(opts.binScript) : '';
  const command = opts.useNpx ? 'npx' : process.execPath;
  const args = opts.useNpx ? ['-y', 'crossmem'] : [binScript];

  const results = {};
  const installSkills = opts.skills !== false;
  const home = os.homedir();
  const agyFeatures = detectAntigravityFeaturesInstalled(cfg);
  const appRoot = binScript ? path.resolve(path.dirname(binScript), '..') : path.resolve(__dirname, '..');

  if (targets.has('antigravity') && (loc.agy.exists || fs.existsSync(path.dirname(loc.agy.mcpConfig)))) {
    results.antigravity = patchJsonMcpConfig(loc.agy.mcpConfig, { command, args }, dryRun);
    results.antigravity.featuresInstalled = agyFeatures.installed;
    results.antigravity.featuresVersion = agyFeatures.version;
    if (installSkills) {
      results.antigravity.skill = syncSkillFile(path.join(home, '.gemini', 'config', 'skills', 'crossmem', 'SKILL.md'), dryRun);
    }
    // Install chat-bound AUX_PANE Sidecar ONLY when AntiGravity Features is NOT installed;
    // remove any stale Sidecar when AntiGravity Features IS installed (zero duplicate UI!).
    if (opts.sidecar !== false) {
      results.antigravity.sidecar = syncAntigravitySidecarPlugin({
        appRoot,
        dryRun,
        remove: agyFeatures.installed,
      });
    }
  }
  if (targets.has('codex') && (loc.codex.exists || fs.existsSync(loc.codex.home))) {
    results.codex = patchCodexToml(loc.codex.configToml, command, args, dryRun);
    if (installSkills) {
      results.codex.skill = syncCodexSkillBundle(loc.codex.home, dryRun);
    }
  }
  if (targets.has('claude')) {
    const hasDesktop = Boolean(loc.claude.desktopInstalled && loc.claude.desktopConfig);
    const hasCodeCli = Boolean(loc.claude.codeInstalled || loc.claude.projectsExist || opts.forceClaudeCode);
    if (hasDesktop || hasCodeCli) {
      const claudeRes = { ok: true };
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
          claudeRes.hooks = configureClaudeCodeHooks(cfg.chronicle?.injectMode || 'on_demand', {
            recordEnabled: cfg.chronicle?.recordEnabled !== false,
            dryRun,
            binScript,
            settingsPath: loc.claude.settingsJson,
            createIfMissing: Boolean(opts.forceClaudeCode),
          });
        }
      }
      results.claude = claudeRes;
    }
  }
  if (targets.has('opencode')) {
    const ocExe = detectOpenCodeDesktopExe(home);
    const hasOpencode = Boolean(ocExe || loc.opencode?.exists || opts.forceOpencode || (opts.targets && opts.targets.map((t) => String(t).toLowerCase()).includes('opencode')));
    if (hasOpencode && loc.opencode?.configJson) {
      const ocRes = patchOpencodeJsonMcp(loc.opencode.configJson, command, args, dryRun);
      ocRes.beta = true;
      ocRes.desktopDetected = Boolean(ocExe);
      ocRes.desktopExe = ocExe;
      if (installSkills) {
        ocRes.skill = syncSkillFile(path.join(loc.opencode.configDir, 'skills', 'crossmem', 'SKILL.md'), dryRun);
        ocRes.slashCommand = syncSlashPrompts(path.join(loc.opencode.configDir, 'command'), dryRun);
      }
      if (opts.hooks !== false) {
        ocRes.hooks = configureOpencodePluginHook(cfg.chronicle?.injectMode || 'on_demand', {
          recordEnabled: cfg.chronicle?.recordEnabled !== false,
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
  const kiroCfg = loadConfig();
  if (!dryRun && loc.kiro?.exists && Array.isArray(kiroCfg.enabledSources) && !kiroCfg.enabledSources.includes('kiro')) {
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
    const obj = JSON.parse(fs.readFileSync(hooksPath, 'utf8') || '{}');
    const entry = obj && typeof obj === 'object' ? obj['crossmem-radar'] : null;
    if (!entry) return { ok: true, hooksPath, exists: true, installed: false, enabled: false, mode: 'on_demand' };
    const enabled = entry.enabled !== false;
    const hasPre = Array.isArray(entry.PreInvocation) && entry.PreInvocation.length > 0;
    const hasStart = Array.isArray(entry.SessionStart) && entry.SessionStart.length > 0;
    const hasStop = Array.isArray(entry.Stop) && entry.Stop.length > 0;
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
  const binScript = opts.binScript
    ? path.resolve(opts.binScript)
    : path.resolve(__dirname, '..', 'bin', 'crossmem.js');
  const nodeExe = process.execPath;
  const quoteCmd = (eventName) => `"${nodeExe}" --no-warnings "${binScript}" hook --event ${eventName}`;

  let root = {};
  if (fs.existsSync(hooksPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(hooksPath, 'utf8') || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) root = parsed;
    } catch {
      return { ok: false, hooksPath, error: 'Existing hooks.json contains invalid JSON; refusing to overwrite.' };
    }
  } else {
    fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
  }

  let backupPath = '';
  if (fs.existsSync(hooksPath) && opts.backup !== false) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    backupPath = `${hooksPath}.crossmem-bak-${stamp}`;
    try { fs.copyFileSync(hooksPath, backupPath); } catch { backupPath = ''; }
  }

  const keepStopOnly = cleanMode === 'on_demand' && opts.recordEnabled === true;
  if (cleanMode === 'on_demand' && !keepStopOnly) {
    if (root['crossmem-radar']) {
      root['crossmem-radar'].enabled = false;
    }
  } else if (keepStopOnly) {
    // Record-only mode: keep near-realtime Stop crystallization hook active,
    // with ZERO SessionStart / PreInvocation prompt injections.
    root['crossmem-radar'] = {
      enabled: true,
      Stop: [{ type: 'command', command: quoteCmd('Stop'), timeout: 5 }],
    };
  } else if (cleanMode === 'session_start') {
    root['crossmem-radar'] = {
      enabled: true,
      SessionStart: [{ type: 'command', command: quoteCmd('SessionStart'), timeout: 5 }],
      Stop: [{ type: 'command', command: quoteCmd('Stop'), timeout: 5 }],
    };
  } else {
    root['crossmem-radar'] = {
      enabled: true,
      SessionStart: [{ type: 'command', command: quoteCmd('SessionStart'), timeout: 5 }],
      PreInvocation: [{ type: 'command', command: quoteCmd('PreInvocation'), timeout: 5 }],
      Stop: [{ type: 'command', command: quoteCmd('Stop'), timeout: 5 }],
    };
  }

  const tmpPath = `${hooksPath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(root, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, hooksPath);
  return {
    ok: true,
    mode: cleanMode,
    hooksPath,
    backupPath,
    enabled: cleanMode !== 'on_demand' || keepStopOnly,
    injectEnabled: cleanMode !== 'on_demand',
    hasStop: cleanMode !== 'on_demand' || keepStopOnly,
  };
}

function isCrossmemClaudeHookEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const checkCmd = (c) => /crossmem\.js["']?\s+hook\b/i.test(String(c || ''));
  if (checkCmd(entry.command)) return true;
  if (Array.isArray(entry.hooks) && entry.hooks.some((h) => checkCmd(h?.command))) return true;
  return false;
}

/**
 * Returns status of CrossMem lifecycle hooks inside Claude Code's `~/.claude/settings.json`.
 */
export function getClaudeCodeHookStatus(customSettingsPath = '') {
  const settingsPath = customSettingsPath
    || path.join((process.env.CLAUDE_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.claude'), 'settings.json');
  if (!fs.existsSync(settingsPath)) {
    return { ok: true, settingsPath, exists: false, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false };
  }
  try {
    const obj = JSON.parse(fs.readFileSync(settingsPath, 'utf8') || '{}');
    const hooks = obj && typeof obj.hooks === 'object' ? obj.hooks : {};
    const hasPrompt = Array.isArray(hooks.UserPromptSubmit) && hooks.UserPromptSubmit.some(isCrossmemClaudeHookEntry);
    const hasStart = Array.isArray(hooks.SessionStart) && hooks.SessionStart.some(isCrossmemClaudeHookEntry);
    const hasStop = Array.isArray(hooks.Stop) && hooks.Stop.some(isCrossmemClaudeHookEntry);
    const installed = Boolean(hasPrompt || hasStart || hasStop);
    const injectEnabled = Boolean(hasPrompt || hasStart);
    const mode = hasPrompt ? 'every_turn' : (hasStart ? 'session_start' : 'on_demand');
    return { ok: true, settingsPath, exists: true, installed, enabled: installed, injectEnabled, mode, hasStop };
  } catch (err) {
    return { ok: false, settingsPath, exists: true, installed: false, enabled: false, injectEnabled: false, mode: 'on_demand', hasStop: false, error: err?.message || String(err) };
  }
}

/**
 * Installs, updates, or cleanly removes CrossMem hooks inside Claude Code's `~/.claude/settings.json`
 * (`SessionStart`, `UserPromptSubmit`, `Stop`) while strictly preserving all other user hooks & settings.
 */
export function configureClaudeCodeHooks(mode = 'on_demand', opts = {}) {
  const cleanMode = ['on_demand', 'session_start', 'every_turn'].includes(mode) ? mode : 'on_demand';
  const settingsPath = opts.settingsPath
    || path.join((process.env.CLAUDE_CONFIG_DIR || '').trim() || path.join(os.homedir(), '.claude'), 'settings.json');
  const dir = path.dirname(settingsPath);
  if (!opts.createIfMissing && !fs.existsSync(dir)) {
    return { ok: true, skipped: true, reason: 'claude-dir-not-found', settingsPath, mode: cleanMode };
  }

  const binScript = opts.binScript
    ? path.resolve(opts.binScript)
    : path.resolve(__dirname, '..', 'bin', 'crossmem.js');
  const nodeExe = process.execPath;
  const makeEntry = (eventName) => ({
    hooks: [{
      type: 'command',
      command: `"${nodeExe}" --no-warnings "${binScript}" hook --event ${eventName} --claude`,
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
    nextStart.push(makeEntry('SessionStart'));
    nextPrompt.push(makeEntry('UserPromptSubmit'));
    nextStop.push(makeEntry('Stop'));
  } else if (cleanMode === 'session_start') {
    nextStart.push(makeEntry('SessionStart'));
    nextStop.push(makeEntry('Stop'));
  } else if (keepStopOnly) {
    nextStop.push(makeEntry('Stop'));
  }

  if (nextStart.length) hooks.SessionStart = nextStart; else delete hooks.SessionStart;
  if (nextPrompt.length) hooks.UserPromptSubmit = nextPrompt; else delete hooks.UserPromptSubmit;
  if (nextStop.length) hooks.Stop = nextStop; else delete hooks.Stop;

  if (Object.keys(hooks).length) root.hooks = hooks;
  else delete root.hooks;

  if (opts.dryRun) {
    return {
      ok: true,
      dryRun: true,
      mode: cleanMode,
      settingsPath,
      enabled: cleanMode !== 'on_demand' || keepStopOnly,
      injectEnabled: cleanMode !== 'on_demand',
      hasStop: cleanMode !== 'on_demand' || keepStopOnly,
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
  fs.writeFileSync(tmpPath, JSON.stringify(root, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, settingsPath);
  return {
    ok: true,
    mode: cleanMode,
    settingsPath,
    backupPath,
    enabled: cleanMode !== 'on_demand' || keepStopOnly,
    injectEnabled: cleanMode !== 'on_demand',
    hasStop: cleanMode !== 'on_demand' || keepStopOnly,
  };
}

/**
 * Checks whether any detached `crossmem crystallize-turn` worker currently holds a live write lock.
 */
export function isAnyCrystallizerLockActive(locksDir = '') {
  try {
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
  const all = ['antigravity', 'codex', 'claude', 'opencode'];
  if (!rawTargets || (Array.isArray(rawTargets) && !rawTargets.length)) return all;
  const arr = Array.isArray(rawTargets) ? rawTargets : String(rawTargets).split(',');
  const out = new Set();
  for (const item of arr) {
    const s = String(item || '').trim().toLowerCase();
    if (!s || s === 'all') return all;
    if (s === 'agy' || s === 'antigravity') out.add('antigravity');
    else if (s === 'codex') out.add('codex');
    else if (s === 'claude' || s === 'claude-code' || s === 'claude-desktop') out.add('claude');
    else if (s === 'opencode' || s === 'open-code') out.add('opencode');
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
      path.join(home, '.gemini', 'config', 'plugins', 'crossmem-sidecar'),
    );
  }
  if (targets.has('codex')) {
    removed.mcp.codex = removeCodexTomlSection(loc.codex?.configToml, dryRun);
    if (loc.codex?.home) {
      rmTargets.push(
        path.join(loc.codex.home, 'skills', 'crossmem'),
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

  for (const p of rmTargets) {
    if (!p || !fs.existsSync(p)) continue;
    removed.paths.push(p);
    if (!dryRun) {
      try { fs.rmSync(p, { recursive: true, force: true }); } catch {}
    }
  }
  return { ok: true, dryRun, targets: [...targets], removed };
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
    const hit = (sessionUid && obj[sessionUid]) || (projectKey && obj[projectKey]) || obj._latest || null;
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
    const hit = (sessionUid && obj[sessionUid]) || (projectKey && obj[projectKey]) || obj._latest || null;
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
    };
  } catch {
    return null;
  }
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
  const uiSrc = fs.readFileSync(path.join(appRoot, 'src', 'unified_ui.js'), 'utf8');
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
