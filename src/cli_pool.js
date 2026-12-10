import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { getPaths } from './config.js';

/**
 * Hot Persistent CLI Worker Pool & Loopback Broker for Subscription CLIs:
 * - `agy`    : Warm `agy acp --stdio --app-data-dir crossmem-cli-worker --disable-telemetry` JSON-RPC daemon (~3.5s warm turns!)
 * - `codex`  : Warm `codex app-server --stdio` JSON-RPC daemon (resolving Windows @openai/codex/bin/codex.js directly, zero shell space bugs!)
 * - `gemini` : Stdin-piped Gemini CLI non-interactive worker (when installed)
 * - `claude` : Stdin-piped Claude Code CLI non-interactive worker (when installed)
 *
 * Security & Efficiency guarantees:
 * - Lazy start: ZERO background processes / RAM / CPU until a CLI runner is actually enabled & invoked.
 * - Idle auto-sleep: shuts down warm daemons after 15 minutes of inactivity (zero laptop battery drain).
 * - Isolated sandboxes: `agy` uses `--app-data-dir crossmem-cli-worker`; `codex` uses empty read-only `crossmem-cli-sandbox` cwd —
 *   internal JSON prompts NEVER pollute user chats or CrossMem memory index!
 * - Loopback broker (`127.0.0.1` + random 32-byte Bearer token in `~/.crossmem/locks/cli-broker.json`):
 *   allows short-lived `Stop`-hook `crystallize-turn` workers to reuse the ALREADY-WARM daemon without paying 10s cold boots!
 */

export const SUPPORTED_CLI_RUNNERS = Object.freeze(['agy', 'codex', 'gemini', 'claude']);

export const DEFAULT_CLI_MODELS = Object.freeze({
  agy: 'gemini-4-hydrogen-low',
  codex: '',
  gemini: '',
  claude: 'haiku',
});

export const CURATED_CLI_MODELS = Object.freeze({
  agy: [
    { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low · fast)' },
    { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
    { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
    { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
    { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
    { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
  ],
  codex: [
    { id: '', label: 'Default Codex (config.toml)' },
  ],
  gemini: [
    { id: '', label: 'Default Gemini CLI' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite (fast)' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  ],
  claude: [
    { id: 'haiku', label: 'Claude Haiku (fast · latest)' },
    { id: 'sonnet', label: 'Claude Sonnet (balanced · latest)' },
    { id: 'opus', label: 'Claude Opus (strongest · latest)' },
    { id: '', label: 'Default Claude CLI' },
  ],
});

const IDLE_SLEEP_MS = 15 * 60_000;
const LIVE_MODELS_TTL_MS = 10 * 60_000;
let cachedCliDetection = null;
let cachedCliDetectionAt = 0;
const liveModelsCache = new Map(); // runner -> { models, defaultModel, live, source, at }
let agyBgFetchRunning = false;

function resolveExecutable(cmd) {
  const isWin = process.platform === 'win32';
  // On Windows, prefer direct Node entrypoint for npm global packages (`codex`, `gemini`, `claude`)
  // so `spawn(..., { shell: false })` NEVER breaks on spaces in home directory paths!
  if (isWin) {
    // Check BOTH env APPDATA/LOCALAPPDATA AND real os.homedir() AppData paths!
    // Sandboxed MCP hosts (e.g. Codex Desktop) often override APPDATA/LOCALAPPDATA to a temp dir.
    const realHome = os.homedir();
    const appDataDirs = [...new Set([
      process.env.APPDATA,
      path.join(realHome, 'AppData', 'Roaming'),
    ].filter(Boolean))];
    const localAppDirs = [...new Set([
      process.env.LOCALAPPDATA,
      path.join(realHome, 'AppData', 'Local'),
    ].filter(Boolean))];
    if (cmd === 'agy') {
      for (const la of localAppDirs) {
        for (const name of ['agy.exe', 'agy.EXE']) {
          const p = path.join(la, 'agy', 'bin', name);
          if (fs.existsSync(p)) return { bin: p, prefixArgs: [], found: true };
        }
      }
    }
    if (cmd === 'codex') {
      for (const ad of appDataDirs) {
        const jsPath = path.join(ad, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
        if (fs.existsSync(jsPath)) return { bin: process.execPath, prefixArgs: [jsPath], found: true, resolvedPath: jsPath };
        const cmdPath = path.join(ad, 'npm', 'codex.cmd');
        if (fs.existsSync(cmdPath)) return { bin: cmdPath, prefixArgs: [], found: true, resolvedPath: cmdPath };
      }
      for (const la of localAppDirs) {
        for (const p of [
          path.join(la, 'Programs', 'Codex', 'resources', 'app.asar.unpacked', 'codex.exe'),
          path.join(la, 'Programs', 'Codex', 'codex.exe'),
        ]) {
          if (fs.existsSync(p)) return { bin: p, prefixArgs: [], found: true, resolvedPath: p };
        }
      }
    }
    if (cmd === 'gemini') {
      for (const ad of appDataDirs) {
        for (const p of [
          path.join(ad, 'npm', 'node_modules', '@google', 'gemini-cli', 'dist', 'index.js'),
          path.join(ad, 'npm', 'node_modules', '@google', 'gemini-cli', 'bundle', 'gemini.js'),
        ]) {
          if (fs.existsSync(p)) return { bin: process.execPath, prefixArgs: [p], found: true, resolvedPath: p };
        }
      }
    }
    if (cmd === 'claude') {
      const cands = [path.join(realHome, '.local', 'bin', 'claude.exe')];
      for (const la of localAppDirs) cands.push(path.join(la, 'Programs', 'claude', 'claude.exe'));
      for (const p of cands) {
        if (fs.existsSync(p)) return { bin: p, prefixArgs: [], found: true };
      }
      for (const ad of appDataDirs) {
        const jsPath = path.join(ad, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js');
        if (fs.existsSync(jsPath)) return { bin: process.execPath, prefixArgs: [jsPath], found: true, resolvedPath: jsPath };
      }
    }
  }

  // Cross-platform PATH scan (no shell spawn!)
  const pathEnv = String(process.env.PATH || '');
  const sep = isWin ? ';' : ':';
  const exts = isWin ? ['.exe', '.EXE', '.cmd', '.CMD'] : [''];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const full = path.join(dir, `${cmd}${ext}`);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return { bin: full, prefixArgs: [], found: true };
        }
      } catch {}
    }
  }
  return { bin: cmd, prefixArgs: [], found: false };
}

function parseAgyModelsOutput(out) {
  const parsed = [];
  const seen = new Set();
  for (const ln of String(out || '').split(/\r?\n/)) {
    const m = ln.trim().match(/^([a-z0-9][a-z0-9._-]+)\t+(.+)$/i);
    if (!m) continue;
    const id = m[1].trim();
    const label = m[2].trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    parsed.push({ id, label });
  }
  if (!parsed.length) return [];
  const rank = (m) => {
    const id = m.id.toLowerCase();
    if (id.includes('hydrogen') && id.endsWith('-low')) return 0;
    if (id.endsWith('-low') && !id.includes('opus')) return 1;
    if (id.includes('hydrogen') && id.endsWith('-medium')) return 2;
    if (id.endsWith('-medium') && !id.includes('opus')) return 3;
    if (id.includes('orchestrator')) return 6;
    if (id.includes('opus')) return 5;
    return 4;
  };
  parsed.sort((a, b) => rank(a) - rank(b));
  return parsed;
}

function fetchAgyLiveModels(resolvedBin, force = false) {
  const now = Date.now();
  const cached = liveModelsCache.get('agy');
  if (!force && cached && (now - cached.at) < LIVE_MODELS_TTL_MS) return cached;
  if (!resolvedBin?.found) {
    return { models: CURATED_CLI_MODELS.agy, defaultModel: DEFAULT_CLI_MODELS.agy, live: false, source: 'curated', at: now };
  }
  try {
    const out = execFileSync(resolvedBin.bin, [...resolvedBin.prefixArgs, 'models'], {
      windowsHide: true,
      timeout: 5000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, CROSSMEM_INTERNAL_CALL: '1', CROSSMEM_CLI_CHILD: '1', VITC_INTERNAL_CLI_CALL: '1' },
    });
    const parsed = parseAgyModelsOutput(out);
    if (parsed.length >= 2) {
      const def = parsed[0]?.id || DEFAULT_CLI_MODELS.agy;
      const entry = { models: parsed, defaultModel: def, live: true, source: 'agy models', at: now };
      liveModelsCache.set('agy', entry);
      return entry;
    }
  } catch {}
  return cached || { models: CURATED_CLI_MODELS.agy, defaultModel: DEFAULT_CLI_MODELS.agy, live: false, source: 'curated', at: now };
}

function warmAgyModelsInBackground(resolvedBin) {
  if (agyBgFetchRunning || !resolvedBin?.found) return;
  const cached = liveModelsCache.get('agy');
  if (cached && (Date.now() - cached.at) < LIVE_MODELS_TTL_MS) return;
  agyBgFetchRunning = true;
  try {
    execFile(resolvedBin.bin, [...resolvedBin.prefixArgs, 'models'], {
      windowsHide: true,
      timeout: 6000,
      encoding: 'utf8',
      env: { ...process.env, CROSSMEM_INTERNAL_CALL: '1', CROSSMEM_CLI_CHILD: '1', VITC_INTERNAL_CLI_CALL: '1' },
    }, (err, stdout) => {
      agyBgFetchRunning = false;
      if (err) return;
      const parsed = parseAgyModelsOutput(stdout);
      if (parsed.length >= 2) {
        liveModelsCache.set('agy', { models: parsed, defaultModel: parsed[0].id, live: true, source: 'agy models', at: Date.now() });
        cachedCliDetection = null;
      }
    });
  } catch {
    agyBgFetchRunning = false;
  }
}

function findCodexHomeDirs() {
  const dirs = [];
  const push = (d) => {
    if (!d) return;
    const norm = path.resolve(d);
    if (!dirs.includes(norm) && fs.existsSync(norm)) dirs.push(norm);
  };
  if (process.env.CODEX_HOME) push(process.env.CODEX_HOME);
  push(path.join(os.homedir(), '.codex'));
  if (process.platform === 'win32') {
    push(path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'CodexHome'));
  }
  return dirs;
}

function readCodexConfigDefaultModel(dir) {
  try {
    const cfgPath = path.join(dir, 'config.toml');
    if (!fs.existsSync(cfgPath)) return '';
    const txt = fs.readFileSync(cfgPath, 'utf8');
    const m = txt.match(/^\s*model\s*=\s*["']([^"']+)["']/m);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

export function fetchCodexLiveModels(force = false) {
  const now = Date.now();
  const cached = liveModelsCache.get('codex');
  if (!force && cached && (now - cached.at) < LIVE_MODELS_TTL_MS) return cached;
  const dirs = findCodexHomeDirs();
  let bestCacheFile = '';
  let bestMtime = 0;
  let configuredModel = '';
  for (const d of dirs) {
    if (!configuredModel) configuredModel = readCodexConfigDefaultModel(d);
    const f = path.join(d, 'models_cache.json');
    try {
      if (fs.existsSync(f)) {
        const st = fs.statSync(f);
        if (st.mtimeMs >= bestMtime) {
          bestMtime = st.mtimeMs;
          bestCacheFile = f;
        }
      }
    } catch {}
  }

  const defEntry = {
    id: '',
    label: configuredModel ? `Default Codex (${configuredModel})` : 'Default Codex (config.toml)',
  };

  if (bestCacheFile) {
    try {
      const raw = JSON.parse(fs.readFileSync(bestCacheFile, 'utf8'));
      const arr = Array.isArray(raw?.models) ? raw.models : (Array.isArray(raw?.data) ? raw.data : []);
      const visible = arr.filter((m) => m && (m.slug || m.id) && (!m.visibility || m.visibility === 'list'));
      const list = visible.length ? visible : arr.filter((m) => m && (m.slug || m.id));
      const items = [];
      const seen = new Set();
      for (const m of list) {
        const id = String(m.slug || m.id).trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const desc = String(m.description || '');
        const isLegacy = /\blegacy\b/i.test(desc);
        const isFast = /\bfast\b|\baffordable\b|\bsimpler\b|\beasier\b/i.test(desc) || /luna|mini|spark/i.test(id);
        const baseName = String(m.display_name || id).trim();
        const tag = isLegacy ? ' · legacy' : (isFast ? ' · fast' : '');
        items.push({ id, label: `${baseName}${tag}`, isLegacy, isFast });
      }
      if (items.length > 0) {
        // Put fastest non-legacy economical models near the top, legacy models at the bottom
        const rank = (it) => {
          if (it.isFast && !it.isLegacy && /luna|mini|spark/i.test(it.id)) return 0;
          if (it.isFast && !it.isLegacy) return 1;
          if (!it.isLegacy) return 2;
          return 3;
        };
        items.sort((a, b) => rank(a) - rank(b));
        const recommended = items.find((it) => it.isFast && !it.isLegacy && /luna|mini|spark/i.test(it.id))
          || items.find((it) => it.isFast && !it.isLegacy)
          || null;
        const models = [defEntry, ...items.map(({ id, label }) => ({ id, label }))];
        const entry = {
          models,
          defaultModel: recommended ? recommended.id : '',
          live: true,
          source: 'models_cache.json',
          at: now,
        };
        liveModelsCache.set('codex', entry);
        return entry;
      }
    } catch {}
  }

  return {
    models: [defEntry],
    defaultModel: '',
    live: false,
    source: 'config.toml',
    at: now,
  };
}

function fetchClaudeLiveModels() {
  const models = [...CURATED_CLI_MODELS.claude];
  let configured = '';
  try {
    const p = path.join(os.homedir(), '.claude', 'settings.json');
    if (fs.existsSync(p)) {
      const s = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (typeof s?.model === 'string' && s.model.trim()) configured = s.model.trim();
    }
  } catch {}
  if (configured && !models.some((m) => m.id === configured)) {
    models.unshift({ id: configured, label: `${configured} (settings.json)` });
  }
  return { models, defaultModel: 'haiku', live: Boolean(configured), source: configured ? 'settings.json' : 'aliases', at: Date.now() };
}

function fetchGeminiCliLiveModels() {
  const models = [...CURATED_CLI_MODELS.gemini];
  let configured = '';
  try {
    const p = path.join(os.homedir(), '.gemini', 'settings.json');
    if (fs.existsSync(p)) {
      const s = JSON.parse(fs.readFileSync(p, 'utf8'));
      const mv = typeof s?.model === 'string' ? s.model.trim() : (typeof s?.model?.name === 'string' ? s.model.name.trim() : '');
      if (mv) configured = mv;
    }
  } catch {}
  if (configured && !models.some((m) => m.id === configured)) {
    models.unshift({ id: configured, label: `${configured} (settings.json)` });
  }
  return { models, defaultModel: '', live: Boolean(configured), source: configured ? 'settings.json' : 'curated', at: Date.now() };
}

export function detectInstalledClis(opts = {}) {
  const now = Date.now();
  const wantModels = opts.fetchModels !== false;
  if (!opts.force && cachedCliDetection && (now - cachedCliDetectionAt) < 60_000) {
    // If caller wants live agy models and cache only had fallback, refresh agy models once!
    const agyCached = cachedCliDetection.agy;
    if (!wantModels || !agyCached?.installed || agyCached.liveModels) {
      return cachedCliDetection;
    }
  }
  const out = {};
  for (const runner of SUPPORTED_CLI_RUNNERS) {
    const res = resolveExecutable(runner);
    const supportsWarmDaemon = runner === 'agy' || runner === 'codex';
    let info;
    if (runner === 'agy') {
      if (res.found && wantModels) {
        info = fetchAgyLiveModels(res, Boolean(opts.force));
      } else {
        const prev = liveModelsCache.get('agy');
        if (res.found && !prev) warmAgyModelsInBackground(res);
        info = prev || { models: CURATED_CLI_MODELS.agy, defaultModel: DEFAULT_CLI_MODELS.agy, live: false, source: 'curated' };
      }
    } else if (runner === 'codex') {
      info = fetchCodexLiveModels(Boolean(opts.force));
    } else if (runner === 'claude') {
      info = fetchClaudeLiveModels();
    } else {
      info = fetchGeminiCliLiveModels();
    }
    out[runner] = {
      id: runner,
      installed: Boolean(res.found),
      path: res.found ? (res.resolvedPath || res.bin) : '',
      supportsWarmDaemon,
      defaultModel: info.defaultModel ?? DEFAULT_CLI_MODELS[runner],
      models: Array.isArray(info.models) && info.models.length ? info.models : CURATED_CLI_MODELS[runner],
      liveModels: Boolean(info.live),
      modelsSource: info.source || 'curated',
    };
  }
  cachedCliDetection = out;
  cachedCliDetectionAt = now;
  return out;
}

function getIsolatedSandboxDir() {
  const dir = path.join(getPaths().home, 'locks', 'crossmem-cli-sandbox');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function extractJsonObject(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : s;
  try { return JSON.parse(body); } catch {}
  const first = body.indexOf('{');
  const last = body.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try { return JSON.parse(body.slice(first, last + 1)); } catch {}
  }
  return null;
}

/**
 * Persistent Warm JSON-RPC Daemon for `agy acp --stdio` or `codex app-server --stdio`.
 */
class WarmJsonRpcWorker {
  constructor(runner) {
    this.runner = runner; // 'agy' | 'codex'
    this.proc = null;
    this.rl = null;
    this.ready = false;
    this.reqId = 1;
    this.pending = new Map();
    this.activeTurn = null;
    this.queue = Promise.resolve();
    this.lastUsedAt = 0;
    this.startedAt = 0;
    this.turnsServed = 0;
    this.idleTimer = null;
    this.stderrTail = '';
  }

  isAlive() {
    return Boolean(this.proc && this.proc.exitCode === null && !this.proc.killed && this.ready);
  }

  touchIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (Date.now() - this.lastUsedAt >= IDLE_SLEEP_MS - 1000) {
        this.stop();
      }
    }, IDLE_SLEEP_MS);
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref();
  }

  stop() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.ready = false;
    for (const [, h] of this.pending) h.reject(new Error(`${this.runner} warm daemon stopped`));
    this.pending.clear();
    if (this.activeTurn) {
      this.activeTurn.reject(new Error(`${this.runner} warm daemon stopped`));
      this.activeTurn = null;
    }
    if (this.rl) { try { this.rl.close(); } catch {} this.rl = null; }
    if (this.proc) {
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
  }

  sendRpc(method, params, timeoutMs = 25_000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.proc.stdin || this.proc.exitCode !== null) {
        reject(new Error(`${this.runner} daemon stdin closed`));
        return;
      }
      const id = this.reqId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${this.runner} RPC timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      try {
        this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async ensureStarted() {
    if (this.isAlive()) return;
    this.stop();
    const resolved = resolveExecutable(this.runner);
    if (!resolved.found) throw new Error(`CLI "${this.runner}" is not installed on this machine.`);

    const args = this.runner === 'agy'
      ? [...resolved.prefixArgs, 'acp', '--stdio', '--app-data-dir', 'crossmem-cli-worker', '--disable-telemetry', '--include-default-customizations=false']
      : [...resolved.prefixArgs, 'app-server', '--stdio'];

    this.stderrTail = '';
    this.reqId = 1;
    this.proc = spawn(resolved.bin, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
      env: {
        ...process.env,
        CROSSMEM_INTERNAL_CALL: '1',
        CROSSMEM_CLI_CHILD: '1',
        VITC_INTERNAL_CLI_CALL: '1',
      },
    });
    this.proc.stderr.on('data', (c) => {
      this.stderrTail = (this.stderrTail + c.toString('utf8')).slice(-1200);
    });
    this.proc.on('exit', () => {
      this.ready = false;
      for (const [, h] of this.pending) h.reject(new Error(`${this.runner} exited unexpectedly`));
      this.pending.clear();
      if (this.activeTurn) {
        this.activeTurn.reject(new Error(`${this.runner} exited during turn`));
        this.activeTurn = null;
      }
    });

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('line', (ln) => {
      const s = ln.trim();
      if (!s.startsWith('{')) return;
      let msg;
      try { msg = JSON.parse(s); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const h = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
        return;
      }
      if (!msg.method || !this.activeTurn) return;
      if (this.runner === 'agy' && msg.method === 'session/update') {
        const u = msg.params?.update || msg.params;
        if (u?.sessionUpdate === 'agent_message_chunk' && u?.content?.text) {
          this.activeTurn.chunks.push(u.content.text);
        }
      } else if (this.runner === 'codex') {
        if (msg.method === 'item/agentMessage/delta' && msg.params?.delta) {
          this.activeTurn.chunks.push(msg.params.delta);
        } else if (msg.method === 'turn/completed') {
          const t = this.activeTurn;
          this.activeTurn = null;
          t.resolve(msg.params);
        }
      }
    });

    await this.sendRpc('initialize', {
      protocolVersion: 1,
      clientInfo: { name: 'crossmem', version: '1.4.0' },
      capabilities: {},
    }, 15_000);
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n');
    this.ready = true;
    this.startedAt = Date.now();
    this.lastUsedAt = Date.now();
    this.touchIdleTimer();
  }

  runPrompt(promptText, model = '', timeoutMs = 45_000) {
    const task = async () => {
      const t0 = Date.now();
      await this.ensureStarted();
      const sandboxDir = getIsolatedSandboxDir();
      const chunks = [];
      this.activeTurn = { chunks, resolve: () => {}, reject: () => {} };

      try {
        if (this.runner === 'agy') {
          const effModel = model || DEFAULT_CLI_MODELS.agy;
          const sess = await this.sendRpc('session/new', { cwd: sandboxDir, mcpServers: [] }, Math.min(timeoutMs, 20_000));
          const sid = sess?.sessionId;
          if (!sid) throw new Error('agy session/new returned no sessionId');
          if (effModel) {
            try { await this.sendRpc('session/set_model', { sessionId: sid, modelId: effModel }, 8000); } catch {}
          }
          await this.sendRpc('session/prompt', {
            sessionId: sid,
            model: effModel || undefined,
            effort: 'low',
            prompt: [{ type: 'text', text: promptText }],
          }, timeoutMs);
          this.lastUsedAt = Date.now();
          this.turnsServed++;
          this.touchIdleTimer();
          return { text: chunks.join('').trim(), elapsedMs: Date.now() - t0, modelUsed: effModel || sess?.models?.currentModelId || 'agy', warm: this.turnsServed > 1 };
        }

        // Codex app-server (ephemeral: true so internal JSON calls never pollute Codex Desktop's Recent sidebar!)
        const thParams = { cwd: sandboxDir, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true };
        if (model) thParams.model = model;
        const th = await this.sendRpc('thread/start', thParams, Math.min(timeoutMs, 20_000));
        const tid = th?.thread?.id || th?.threadId || th?.id;
        if (!tid) throw new Error('codex thread/start returned no threadId');

        const donePromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (this.activeTurn) this.activeTurn = null;
            reject(new Error('codex turn/completed timeout'));
          }, timeoutMs);
          this.activeTurn = {
            chunks,
            resolve: (v) => { clearTimeout(timer); resolve(v); },
            reject: (e) => { clearTimeout(timer); reject(e); },
          };
        });
        const turnParams = { threadId: tid, cwd: sandboxDir, input: [{ type: 'text', text: promptText }] };
        if (model) turnParams.model = model;
        await this.sendRpc('turn/start', turnParams, Math.min(timeoutMs, 15_000));
        await donePromise;
        this.lastUsedAt = Date.now();
        this.turnsServed++;
        this.touchIdleTimer();
        return { text: chunks.join('').trim(), elapsedMs: Date.now() - t0, modelUsed: model || 'codex-default', warm: this.turnsServed > 1 };
      } catch (err) {
        // On broken pipe / timeout, reset daemon cleanly so next call recovers
        this.stop();
        throw err;
      } finally {
        this.activeTurn = null;
      }
    };

    const next = this.queue.then(task, task);
    this.queue = next.catch(() => {});
    return next;
  }

  getStatus() {
    return {
      runner: this.runner,
      alive: this.isAlive(),
      pid: this.proc?.pid || 0,
      turnsServed: this.turnsServed,
      startedAt: this.startedAt,
      lastUsedAt: this.lastUsedAt,
    };
  }
}

async function runStdinOneShotCli(runner, promptText, model = '', timeoutMs = 45_000) {
  const t0 = Date.now();
  const resolved = resolveExecutable(runner);
  if (!resolved.found) throw new Error(`CLI "${runner}" is not installed.`);

  let args;
  if (runner === 'gemini') {
    const m = model || DEFAULT_CLI_MODELS.gemini;
    args = [...resolved.prefixArgs, '-p', '', '--output-format', 'json', ...(m ? ['-m', m] : [])];
  } else if (runner === 'claude') {
    const m = model || DEFAULT_CLI_MODELS.claude;
    args = [...resolved.prefixArgs, '-p', '--output-format', 'json', ...(m ? ['--model', m] : [])];
  } else {
    throw new Error(`Unsupported one-shot CLI runner: ${runner}`);
  }

  const sandboxDir = getIsolatedSandboxDir();
  const raw = await new Promise((resolve, reject) => {
    const child = spawn(resolved.bin, args, {
      cwd: sandboxDir,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
      env: { ...process.env, CROSSMEM_INTERNAL_CALL: '1', CROSSMEM_CLI_CHILD: '1', VITC_INTERNAL_CLI_CALL: '1' },
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error(`${runner} CLI timeout (${timeoutMs}ms)`));
    }, timeoutMs);
    child.stdout.on('data', (c) => { out += c.toString('utf8'); });
    child.stderr.on('data', (c) => { err += c.toString('utf8'); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && !out.trim()) reject(new Error(`${runner} exited ${code}: ${err.slice(0, 300)}`));
      else resolve(out.trim());
    });
    child.stdin.end(promptText);
  });

  // Unwrap {"response":"..."} or {"result":"..."} envelope if present
  let text = raw;
  try {
    const envObj = JSON.parse(raw);
    if (typeof envObj?.response === 'string') text = envObj.response;
    else if (typeof envObj?.result === 'string') text = envObj.result;
  } catch {}

  return { text, elapsedMs: Date.now() - t0, modelUsed: model || DEFAULT_CLI_MODELS[runner], warm: false };
}

class HotCliPool {
  constructor() {
    this.workers = new Map();
  }

  getWorker(runner) {
    if (runner !== 'agy' && runner !== 'codex') return null;
    if (!this.workers.has(runner)) this.workers.set(runner, new WarmJsonRpcWorker(runner));
    return this.workers.get(runner);
  }

  async invokeJson({ runner, model = '', systemPrompt = '', userPrompt = '', timeoutMs = 45_000, keepWarm = true }) {
    const cleanRunner = String(runner || '').replace(/^cli:/i, '').toLowerCase();
    if (!SUPPORTED_CLI_RUNNERS.includes(cleanRunner)) {
      return { ok: false, reason: `unsupported_cli_${cleanRunner}` };
    }
    const fullPrompt = [
      '[CROSSMEM_INTERNAL] Do NOT call any tools, shell commands, or file operations.',
      'Return ONLY a single strict JSON object without markdown fences or prose.',
      '',
      String(systemPrompt || '').trim(),
      '',
      String(userPrompt || '').trim(),
    ].join('\n').trim();

    try {
      let res;
      if (cleanRunner === 'agy' || cleanRunner === 'codex') {
        const w = this.getWorker(cleanRunner);
        res = await w.runPrompt(fullPrompt, model, timeoutMs);
        if (!keepWarm) w.stop();
      } else {
        res = await runStdinOneShotCli(cleanRunner, fullPrompt, model, timeoutMs);
      }
      const parsed = extractJsonObject(res.text);
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, reason: `cli_${cleanRunner}_invalid_json`, elapsedMs: res.elapsedMs, rawPreview: res.text.slice(0, 180) };
      }
      return {
        ok: true,
        json: parsed,
        provider: `cli:${cleanRunner}`,
        modelUsed: res.modelUsed,
        modelLabel: `${cleanRunner.toUpperCase()} CLI · ${res.modelUsed}`,
        elapsedMs: res.elapsedMs,
        warm: Boolean(res.warm),
      };
    } catch (err) {
      return { ok: false, reason: `cli_${cleanRunner}_error: ${String(err?.message || err).slice(0, 200)}` };
    }
  }

  getStatus() {
    const out = {};
    for (const r of ['agy', 'codex']) {
      out[r] = this.workers.has(r) ? this.workers.get(r).getStatus() : { runner: r, alive: false, pid: 0, turnsServed: 0 };
    }
    return out;
  }

  stopAll() {
    for (const w of this.workers.values()) w.stop();
    this.workers.clear();
  }
}

const singletonPool = new HotCliPool();
let brokerServer = null;
let brokerInfo = null;

function getBrokerInfoPath() {
  const dir = getPaths().locksDir;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'cli-broker.json');
}

function readLiveBrokerInfo() {
  try {
    const p = getBrokerInfoPath();
    if (!fs.existsSync(p)) return null;
    const j = JSON.parse(fs.readFileSync(p, 'utf8') || '{}');
    if (!j?.port || !j?.token || !j?.pid) return null;
    try { process.kill(Number(j.pid), 0); } catch { return null; }
    return j;
  } catch {
    return null;
  }
}

/**
 * Starts the lightweight loopback Hot CLI Broker (127.0.0.1 + Bearer token).
 * Consumes ~0 RAM/CPU when idle (daemons are spawned lazily only on first CLI call and auto-sleep after 15m).
 */
export async function startHotCliBroker() {
  if (brokerServer && brokerInfo) return { ok: true, ...brokerInfo, alreadyRunning: true };
  const existing = readLiveBrokerInfo();
  if (existing && existing.pid !== process.pid) {
    return { ok: true, ...existing, external: true };
  }

  const token = crypto.randomBytes(24).toString('hex');
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
      return;
    }
    if (req.method === 'GET' && (req.url === '/status' || req.url === '/health')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pid: process.pid, brokerPort: brokerInfo?.port || 0, workers: singletonPool.getStatus() }));
      return;
    }
    if (req.method === 'POST' && req.url === '/invoke') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
      const out = await singletonPool.invokeJson(body);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  const port = Number(addr?.port || 0);
  brokerServer = server;
  brokerInfo = { pid: process.pid, port, token, startedAt: Date.now() };
  try {
    fs.writeFileSync(getBrokerInfoPath(), JSON.stringify(brokerInfo), { encoding: 'utf8', mode: 0o600 });
  } catch {}
  server.unref();
  return { ok: true, ...brokerInfo };
}

export function stopHotCliBroker() {
  singletonPool.stopAll();
  if (brokerServer) {
    try { brokerServer.close(); } catch {}
    brokerServer = null;
  }
  try {
    const cur = readLiveBrokerInfo();
    if (cur && cur.pid === process.pid) fs.unlinkSync(getBrokerInfoPath());
  } catch {}
  brokerInfo = null;
}

export function getHotCliPoolStatus() {
  const live = readLiveBrokerInfo();
  return {
    brokerRunning: Boolean(live),
    brokerPid: live?.pid || 0,
    brokerPort: live?.port || 0,
    workers: singletonPool.getStatus(),
    installedClis: detectInstalledClis({ fetchModels: false }),
  };
}

/**
 * Primary entry point used by `callJsonLlm`:
 * Routes to an existing warm loopback Hot CLI Broker if running in another process (e.g. from short-lived Stop-hook workers),
 * or executes cleanly via the in-process `HotCliPool`!
 */
export async function callCliJson(opts = {}) {
  const {
    runner = 'agy',
    model = '',
    systemPrompt = '',
    userPrompt = '',
    timeoutMs = 45_000,
    keepWarm = true,
    useBroker = true,
    bypassInternalGuard = false,
  } = opts;

  if (!bypassInternalGuard && process.env.CROSSMEM_CLI_CHILD === '1') {
    return { ok: false, reason: 'anti_recursion_guard' };
  }

  // Prefer shared warm broker in another long-lived process (e.g. antigravity-features-v2 daemon / crossmem ui)
  if (useBroker && keepWarm) {
    const ext = readLiveBrokerInfo();
    if (ext && ext.pid !== process.pid && ext.port) {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), timeoutMs + 2000);
        const r = await fetch(`http://127.0.0.1:${ext.port}/invoke`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${ext.token}`,
          },
          body: JSON.stringify({ runner, model, systemPrompt, userPrompt, timeoutMs, keepWarm: true }),
          signal: ctrl.signal,
        });
        clearTimeout(tid);
        if (r.ok) {
          const j = await r.json();
          if (j && typeof j === 'object') return { ...j, viaBroker: true };
        }
      } catch {
        // Broker unreachable — fall back seamlessly to local in-process pool!
      }
    }
  }

  return singletonPool.invokeJson({ runner, model, systemPrompt, userPrompt, timeoutMs, keepWarm });
}

process.once('exit', () => {
  try { stopHotCliBroker(); } catch {}
});
