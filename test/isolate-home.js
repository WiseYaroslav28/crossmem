// Setup/uninstall tests exercise the same discovery code as the desktop app.
// Give each test worker its own home before any app module is imported.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-test-home-'));
const dirs = {
  HOME: '.', USERPROFILE: '.', APPDATA: 'Roaming', LOCALAPPDATA: 'Local', PUBLIC: 'Public',
  CODEX_HOME: '.codex', CROSSMEM_HOME: '.crossmem', CLAUDE_CONFIG_DIR: '.claude',
  KIRO_CONFIG_DIR: '.kiro', OPENCODE_DATA: 'opencode-data', OPENCODE_CONFIG_DIR: 'opencode',
  XDG_CONFIG_HOME: '.config', XDG_DATA_HOME: '.local/share', XDG_STATE_HOME: '.local/state',
};
for (const [key, dir] of Object.entries(dirs)) process.env[key] = path.join(home, dir);
process.env.CROSSMEM_NO_AUTO_SYNC = '1';
// Stdio fixtures must not start a real IDE lease even if the caller opted
// in via its own environment. The daemon lifecycle test starts its own
// server explicitly on a private port and relies on idle shutdown.
process.env.CROSSMEM_NO_DAEMON = '1';
process.env.CROSSMEM_FIXED_DEFAULT_PORTS = '1';
process.env.CROSSMEM_DAEMON_AUTO_SHUTDOWN = '1';
process.env.CROSSMEM_NO_ACTIVATE_WINDOW = '1';
process.env.CROSSMEM_TEST_NO_APPX = '1';
delete process.env.CROSSMEM_ENABLE_DAEMON;

// Keep the OS and build tools on PATH, but keep desktop app aliases,
// npm's global shims and real AI clients out of automatic discovery.
// Explicit CROSSMEM_TEST_CODEX_BIN and test-local fixtures still work.
const win = process.platform === 'win32';
if (win) process.env.ProgramFiles = path.join(home, 'Programs');
const clients = ['agy', 'codex', 'claude', 'gemini', 'opencode', 'kiro', 'kiro-cli', 'chatgpt'];
const clientBins = win ? clients.flatMap(name => [name + '.exe', name + '.cmd']) : clients;
const buildBins = win ? ['git.exe', 'node.exe', 'powershell.exe', 'pwsh.exe'] : ['git', 'node', 'pwsh'];
process.env.PATH = (process.env.PATH || '').split(path.delimiter)
  .filter(value => {
    const dir = value.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(dir)) return false;
    if (win && (/^\\\\/.test(dir) || path.basename(dir).toLowerCase() === 'windowsapps')) return false;
    const exists = file => fs.existsSync(path.join(dir, file));
    return buildBins.some(exists) || !clientBins.some(exists);
  })
  .join(path.delimiter);
// Host auto-detection should see only the IDE identity supplied by a fixture.
for (const key of [
  'KIRO_HOME', 'CODEX_THREAD_ID', 'CODEX_SESSION_ID', 'CODEX_SANDBOX', 'CODEX_CI', 'CLAUDE_CODE',
  'CLAUDE_PROJECT_DIR', 'CLAUDE_CODE_SSE_PORT', 'OPENCODE', 'OPENCODE_CLIENT',
  'OPENCODE_SERVER', 'KIRO_SESSION_ID', 'KIRO_IDE', 'KIRO_CLI', 'AGY_SESSION_ID',
  'GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENROUTER_API_KEY',
  'CROSSMEM_OPENAI_API_KEY', 'CROSSMEM_OPENAI_BASE_URL', 'KIRO_API_KEY',
]) delete process.env[key];
process.on('exit', () => {
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 120 });
  } catch {}
});
