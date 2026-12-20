import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { isMainThread } from 'node:worker_threads';
import { findClientExecutable, getPaths, isCodexDesktopLauncher, systemMemoryPressure } from './config.js';
import {
  extractCodexCacheContextWindow,
  readCachedAntigravityLiveModels,
  recordAntigravityLiveModels,
  refreshAntigravityModelMetadata,
} from './model_metadata.js';

/**
 * Hot Persistent CLI Worker Pool & Loopback Broker for Subscription CLIs:
 * - `agy`    : Warm `agy acp --stdio --app-data-dir crossmem-cli-worker --disable-telemetry` JSON-RPC daemon (~3.5s warm turns!)
 * - `codex`  : Warm `codex app-server --stdio` JSON-RPC daemon (resolving Windows @openai/codex/bin/codex.js directly, zero shell space bugs!)
 * - `gemini` : Stdin-piped Gemini CLI non-interactive worker (when installed)
 * - `claude` : Stdin-piped Claude Code CLI non-interactive worker (when installed)
 *
 * Security & Efficiency guarantees:
 * - Only enabled workers start on demand or on explicit prewarm by the broker owner.
 * - One process per runner. AGY multiplexes by sessionId, Codex by threadId and turnId.
 * - Isolated sandboxes: `agy` uses `--app-data-dir crossmem-cli-worker`; `codex` uses empty read-only `crossmem-cli-sandbox` cwd —
 *   internal JSON prompts NEVER pollute user chats or CrossMem memory index!
 * - Loopback broker (`127.0.0.1` + random 32-byte Bearer token in `~/.crossmem/locks/cli-broker.json`):
 *   allows short-lived `Stop`-hook `crystallize-turn` workers to reuse the ALREADY-WARM daemon without paying 10s cold boots!
 */

export const SUPPORTED_CLI_RUNNERS = Object.freeze(['agy', 'codex', 'gemini', 'claude']);

export const CLI_LOGIN_COMMANDS = Object.freeze({
  agy: 'agy login',
  codex: 'codex login',
  claude: 'claude login',
  gemini: 'gemini',
});

const CLI_AUTH_ERROR_RE = /(?:please\s+sign\s+in|launch\s+the\s+cli\s+without\s+arguments\s+to\s+sign\s+in|not\s+(?:signed|logged)\s+in|sign\s+in\s+required|login\s+required|please\s+(?:run\s+)?\/?login|run\s+(?:agy|codex|claude|gemini)\s+login|unauthenticated|authentication[_\s]+(?:required|failed|error)|unauthorized|invalid[_\s]+(?:api[_\s]+key|x-api-key|credentials|token)|credentials?\s+expired|oauth\s+(?:token\s+)?(?:expired|required|failed)|\bhttp\s*401\b|\bstatus[:\s]*401\b)/i;

export function isCliAuthErrorMessage(msg) {
  const s = String(msg || '').trim();
  if (!s) return false;
  return CLI_AUTH_ERROR_RE.test(s);
}

const cliAuthStatus = new Map(); // runner -> { authRequired: boolean, detail: string, at: number }

export function recordCliAuthStatus(runner, ok, detail = '') {
  const cid = String(runner || '').replace(/^cli:/i, '').trim().toLowerCase();
  if (!SUPPORTED_CLI_RUNNERS.includes(cid)) return;
  if (ok) {
    cliAuthStatus.set(cid, { authRequired: false, detail: '', at: Date.now() });
  } else {
    cliAuthStatus.set(cid, { authRequired: true, detail: String(detail || '').slice(0, 220), at: Date.now() });
  }
}

export function getCliAuthStatus() {
  const out = {};
  for (const cid of SUPPORTED_CLI_RUNNERS) {
    const st = cliAuthStatus.get(cid);
    out[cid] = {
      authRequired: Boolean(st?.authRequired),
      detail: String(st?.detail || ''),
      at: Number(st?.at || 0),
      authCommand: CLI_LOGIN_COMMANDS[cid] || cid,
    };
  }
  return out;
}

export function resetCliAuthStateForTests() {
  cliAuthStatus.clear();
}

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
    { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
    { id: 'gemini-helium-low', label: 'Gemini Helium (Low · fast)' },
    { id: 'gemini-helium-medium', label: 'Gemini Helium (Medium)' },
    { id: 'gemini-helium-high', label: 'Gemini Helium (High)' },
    { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
    { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
    { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
    { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
    { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
    { id: 'gemini-pro-orchestrator-neon', label: 'Orchestrator (Neon)' },
    { id: 'gemini-pro-orchestrator', label: 'Orchestrator (Carbon)' },
    { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)' },
    { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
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
const INIT_MS = 15_000;
const SESSION_MS = 20_000;
const MODEL_MS = 8000;
const TRANSPORT_GRACE_MS = 2000;
const STREAM_EXTENSION_MULTIPLIER = 4;
const MAX_STREAM_HARD_CAP_MS = 240_000;
const MAX_STREAM_CHARS = 512_000;
// Admission reserves memory per in-flight context, never one OS process per chat.
// Keep the existing low-memory guard for a cold start and throttle bursts before it kicks in.
const SESSION_HEADROOM = 512 * 1024 * 1024;
const CLOSE_MS = 2000;
// Streaming generation uses an inactivity watchdog reset on every live chunk,
// bounded by a hard safety ceiling (and never extended past an explicit radar deadline).
function streamHardCapMs(timeoutMs, deadlineMs = 0) {
  const base = Math.max(1, Number(timeoutMs || 1));
  if (deadlineMs) return base;
  return Math.min(MAX_STREAM_HARD_CAP_MS, Math.max(base, base * STREAM_EXTENSION_MULTIPLIER));
}
// A conservative bound for one serialized request, including a possible
// cold start and live streaming extension. A prompt's idle timeout starts only when it is sent.
function rpcBudgetMs(runner, timeoutMs) {
  if (runner !== 'agy' && runner !== 'codex') return timeoutMs;
  const genCap = streamHardCapMs(timeoutMs);
  return INIT_MS + Math.min(timeoutMs, SESSION_MS) + (runner === 'agy' ? MODEL_MS + CLOSE_MS : 2 * CLOSE_MS) + genCap;
}

// ACP separates cached reads from fresh input. Codex includes them in its
// input count. Both include reasoning in output. Never forward raw metadata.
function tokenUsage(raw, codex = false) {
  if (!raw || typeof raw !== 'object') return;
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  if (!['inputTokens', 'outputTokens', 'totalTokens'].some(k => Number.isSafeInteger(raw[k]))) return;
  const cachedReadTokens = count(codex ? raw.cachedInputTokens : raw.cachedReadTokens);
  const inputTokens = Math.max(0, count(raw.inputTokens) - (codex ? cachedReadTokens : 0));
  const outputTokens = count(raw.outputTokens);
  const thoughtTokens = count(codex ? raw.reasoningOutputTokens : raw.thoughtTokens);
  const totalTokens = count(raw.totalTokens) || inputTokens + cachedReadTokens + outputTokens;
  return { inputTokens, cachedReadTokens, outputTokens, thoughtTokens, totalTokens };
}

// Local progress observers receive only the number of older jobs. A closed
// UI or rejected async observer must never disrupt or delay the RPC queue.
function notifyQueue({ notify, ahead }) {
  try { Promise.resolve(notify(ahead)).catch(() => {}); } catch {}
}
const LIVE_MODELS_TTL_MS = 10 * 60_000;
let cachedCliDetection = null;
let cachedCliDetectionAt = 0;
const liveModelsCache = new Map(); // runner -> { models, defaultModel, live, source, at }
let agyModelRequest = null;
let agyRetryAfter = 0;

// A runner can load the user's MCP configuration even with mcpServers: [].
// Descendants must never register another broker, start a daemon or sync the DB.
function runnerEnvironment() {
  return {
    ...process.env, CROSSMEM_INTERNAL_CALL: '1', CROSSMEM_CLI_CHILD: '1',
    // agy's independent updater can create a visible terminal even if the
    // immediate child is hidden. Leave interactive launches unaffected.
    AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
    VITC_INTERNAL_CLI_CALL: '1', CROSSMEM_NO_DAEMON: '1', CROSSMEM_NO_AUTO_SYNC: '1',
  };
}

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
        const pkg = path.join(ad, 'npm', 'node_modules', '@openai', 'codex');
        // Direct ownership lets stop() terminate the app server itself, even
        // when the npm shim would otherwise leave an orphaned subprocess.
        const target = process.arch === 'arm64' ? 'aarch64' : 'x86_64';
        const binary = path.join(pkg,'node_modules','@openai','codex-win32-' + process.arch,
          'vendor',target + '-pc-windows-msvc','bin','codex.exe');
        if (fs.existsSync(binary)) return { bin: binary, prefixArgs: [], found: true, resolvedPath: binary };
        const jsPath = path.join(pkg, 'bin', 'codex.js');
        if (fs.existsSync(jsPath)) return { bin: process.execPath, prefixArgs: [jsPath], found: true, resolvedPath: jsPath };
        const cmdPath = path.join(ad, 'npm', 'codex.cmd');
        if (fs.existsSync(cmdPath)) return { bin: cmdPath, prefixArgs: [], found: true, resolvedPath: cmdPath };
      }
      for (const la of localAppDirs) {
        for (const p of [
          path.join(la, 'Programs', 'Codex', 'resources', 'app.asar.unpacked', 'codex.exe'),
          path.join(la, 'Programs', 'Codex', 'resources', 'codex.exe'),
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
      const file = findClientExecutable('claude-code');
      if (!file) return { bin: cmd, prefixArgs: [], found: false };
      if (file.endsWith('.js')) return { bin: process.execPath, prefixArgs: [file], found: true, resolvedPath: file };
      return { bin: file, prefixArgs: [], found: true };
    }
  }

  // Cross-platform PATH scan (no shell spawn!)
  const pathEnv = String(process.env.PATH || '');
  const sep = isWin ? ';' : ':';
  const exts = isWin ? ['.exe', '.EXE', '.cmd', '.CMD'] : [''];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const full = path.join(dir, `${cmd}${ext}`);
      if (cmd === 'codex' && isCodexDesktopLauncher(full)) continue;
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

// A slow or offline CLI must never stall the desktop bridge. All windows
// share the in-flight probe. Only explicit refresh waits for its result.
function requestAgyModels(resolvedBin, force = false) {
  if (!resolvedBin?.found || process.env.CROSSMEM_CLI_CHILD === '1' || systemMemoryPressure().lowSystemMemory) return;
  if (agyModelRequest) return agyModelRequest;
  const cached = liveModelsCache.get('agy');
  if (!force && (Date.now() < agyRetryAfter || (cached && Date.now() - cached.at < LIVE_MODELS_TTL_MS))) return;
  agyModelRequest = new Promise((resolve) => {
    execFile(resolvedBin.bin, [...resolvedBin.prefixArgs, 'models'], {
      windowsHide: true,
      timeout: 6000,
      encoding: 'utf8',
      env: runnerEnvironment(),
    }, (err, stdout, stderr) => resolve({ err, stdout: err ? '' : stdout, stderr: String(stderr || err?.message || '') }));
  }).catch(() => ({ err: null, stdout: '', stderr: '' })).then(({ err, stdout, stderr }) => {
    if (err && isCliAuthErrorMessage(stderr)) {
      recordCliAuthStatus('agy', false, stderr.trim().split(/\r?\n/)[0]);
    }
    const parsed = parseAgyModelsOutput(stdout);
    if (parsed.length < 2) {
      agyRetryAfter = Date.now() + 60_000;
      return;
    }
    recordCliAuthStatus('agy', true);
    liveModelsCache.set('agy', { models: parsed, defaultModel: parsed[0].id, live: true, source: 'agy models', at: Date.now() });
    recordAntigravityLiveModels(parsed);
    if (process.env.CROSSMEM_NO_AUTO_SYNC !== '1' && process.env.CROSSMEM_INTERNAL_CALL !== '1') {
      void refreshAntigravityModelMetadata({ liveModels: parsed }).catch(() => {});
    }
    agyRetryAfter = 0;
    cachedCliDetection = null;
  }).finally(() => { agyModelRequest = null; });
  return agyModelRequest;
}

export async function refreshInstalledClis({ force = false } = {}) {
  await requestAgyModels(resolveExecutable('agy'), force);
  return detectInstalledClis({ fetchModels: false, force });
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
        const { contextWindow, fullContextWindow } = extractCodexCacheContextWindow(m);
        items.push({ id, label: `${baseName}${tag}`, isLegacy, isFast, contextWindow, fullContextWindow });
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
        const models = [
          defEntry,
          ...items.map(({ id, label, contextWindow, fullContextWindow }) => ({
            id,
            label,
            ...(contextWindow > 0 ? { contextWindow } : {}),
            ...(fullContextWindow > 0 && fullContextWindow !== contextWindow ? { fullContextWindow } : {}),
          })),
        ];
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

function overlayLiveCliAuth(map) {
  const out = {};
  for (const runner of SUPPORTED_CLI_RUNNERS) {
    const base = map?.[runner];
    if (!base) continue;
    const st = cliAuthStatus.get(runner);
    out[runner] = {
      ...base,
      authRequired: Boolean(st?.authRequired),
      authCommand: CLI_LOGIN_COMMANDS[runner] || runner,
    };
  }
  return out;
}

export function detectInstalledClis(opts = {}) {
  const now = Date.now();
  const wantModels = opts.fetchModels !== false;
  if (!opts.force && cachedCliDetection && (now - cachedCliDetectionAt) < 60_000) {
    if (wantModels && cachedCliDetection.agy?.installed) void requestAgyModels(resolveExecutable('agy'));
    return overlayLiveCliAuth(cachedCliDetection);
  }
  const out = {};
  for (const runner of SUPPORTED_CLI_RUNNERS) {
    const res = resolveExecutable(runner);
    const supportsWarmDaemon = runner === 'agy' || runner === 'codex';
    let info;
    if (runner === 'agy') {
      if (wantModels) void requestAgyModels(res, Boolean(opts.force));
      const memAgy = liveModelsCache.get('agy');
      if (memAgy) {
        info = memAgy;
      } else {
        const diskAgy = readCachedAntigravityLiveModels();
        info = diskAgy.length >= 2
          ? { models: diskAgy, defaultModel: diskAgy[0].id, live: true, source: 'agy_models_cache.json' }
          : { models: CURATED_CLI_MODELS.agy, defaultModel: DEFAULT_CLI_MODELS.agy, live: false, source: 'curated' };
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
  return overlayLiveCliAuth(out);
}

function getIsolatedSandboxDir() {
  const dir = path.join(getPaths().home, 'locks', 'crossmem-cli-sandbox');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// These flags apply only to the internal app-server process. TOML overlays
// merge nested tables, so assigning an empty mcp_servers table is insufficient.
const disabledCodexFeatures = ['hooks','memories','apps','plugins','shell_tool','shell_snapshot','multi_agent'];
export function codexWorkerOverrides(home = process.env.CODEX_HOME || path.join(os.homedir(),'.codex')) {
  const settings = [
    ...disabledCodexFeatures.map(name => 'features.' + name + '=false'),
    'check_for_update_on_startup=false', 'history.persistence="none"',
    'web_search="disabled"', 'project_doc_max_bytes=0',
  ];
  const configPath = path.join(home,'config.toml');
  if (fs.existsSync(configPath)) {
    const names = /^\s*\[mcp_servers\.["']?([\w-]+)["']?\s*\]/gm;
    for (const [,name] of fs.readFileSync(configPath,'utf8').matchAll(names)) {
      settings.push('mcp_servers.' + name + '.enabled=false');
    }
  }
  return settings.flatMap(value => ['-c',value]);
}

export function verifyCodexWorkerConfig(config) {
  if (!config || Object.values(config.mcp_servers || {}).some(server => server?.enabled !== false)) {
    throw new Error('codex_mcp_not_isolated');
  }
  if (disabledCodexFeatures.some(name => config.features?.[name] !== false)) {
    throw new Error('codex_tools_not_isolated');
  }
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
    this.turns = new Map();
    this.sessions = new Map();
    this.starting = null;
    this.supportsClose = false;
    this.retiring = false;
    this.inFlight = new Set();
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
    if ((this.runner === 'codex' || this.supportsClose) && brokerServer?.listening) {
      this.idleTimer = null;
      return;
    }
    this.idleTimer = setTimeout(() => {
      if (!this.inFlight.size && Date.now() - this.lastUsedAt >= IDLE_SLEEP_MS - 1000) {
        this.stop();
      }
    }, IDLE_SLEEP_MS);
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref();
  }

  stop() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.ready = false;
    this.retiring = false;
    this.sessions.clear();
    for (const [, h] of this.pending) h.reject(new Error(`${this.runner} warm daemon stopped`));
    this.pending.clear();
    for (const turn of this.turns.values()) turn.reject(new Error('codex warm daemon stopped'));
    this.turns.clear();
    if (this.rl) { try { this.rl.close(); } catch {} this.rl = null; }
    if (this.proc) {
      const child = this.proc;
      this.proc = null;
      try { child.stdin.end(); } catch {}
      try { if (child.exitCode == null && child.signalCode == null) child.kill(); } catch {}
    }
  }

  sendRpc(method, params, timeoutMs = 25_000, signal, opts = null) {
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.proc.stdin || this.proc.exitCode !== null) {
        reject(new Error(`${this.runner} daemon stdin closed`));
        return;
      }
      if (signal?.aborted) return reject(new Error('cli_cancelled'));
      const id = this.reqId++;
      let timer = null;
      let hardTimer = null;
      const settle = (fn, value) => {
        if (!this.pending.delete(id)) return;
        clearTimeout(timer);
        clearTimeout(hardTimer);
        signal?.removeEventListener('abort', abort);
        fn(value);
      };
      const armIdle = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          settle(reject, new Error(`${this.runner} RPC timeout on ${method}`));
        }, timeoutMs);
      };
      const hardCapMs = Number(opts?.hardCapMs || 0);
      const canExtend = hardCapMs > timeoutMs;
      if (canExtend) {
        hardTimer = setTimeout(() => {
          settle(reject, new Error(`${this.runner} RPC timeout on ${method}`));
        }, hardCapMs);
      }
      const abort = () => settle(reject, new Error('cli_cancelled'));
      armIdle();
      const entry = {
        resolve: value => settle(resolve, value),
        reject: error => settle(reject, error),
        touch: () => {
          if (canExtend && this.pending.has(id)) armIdle();
        },
        fail: error => settle(reject, error instanceof Error ? error : new Error(String(error || 'rpc_failed'))),
      };
      this.pending.set(id, entry);
      opts?.onAttach?.({ touch: entry.touch, fail: entry.fail });
      signal?.addEventListener('abort', abort, { once: true });
      try {
        this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      } catch (err) {
        settle(reject, err);
      }
    });
  }

  ensureStarted() {
    if (this.isAlive()) return Promise.resolve();
    if (!this.starting) {
      this.starting = this.start().catch(error => {
        this.stop();
        throw error;
      }).finally(() => { this.starting = null; });
    }
    return this.starting;
  }

  async start() {
    this.stop();
    const resolved = resolveExecutable(this.runner);
    if (!resolved.found) throw new Error(`CLI "${this.runner}" is not installed on this machine.`);

    const appDataDir = 'crossmem-cli-worker';
    const args = this.runner === 'agy'
      ? [...resolved.prefixArgs, 'acp', '--stdio', '--app-data-dir', appDataDir, '--disable-telemetry', '--include-default-customizations=false']
      : [...resolved.prefixArgs, 'app-server', '--stdio', ...codexWorkerOverrides()];

    this.stderrTail = '';
    this.reqId = 1;
    this.proc = spawn(resolved.bin, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false,
      cwd: getIsolatedSandboxDir(),
      env: runnerEnvironment(),
    });
    this.proc.stderr.on('data', (c) => {
      this.stderrTail = (this.stderrTail + c.toString('utf8')).slice(-1200);
    });
    const child = this.proc;
    const fail = () => { if (this.proc === child) this.stop(); };
    child.once('error', fail);
    child.stdin.on('error', fail);
    child.stdout.on('error', fail);
    child.stderr.on('error', fail);
    child.on('exit', () => {
      if (this.proc !== child) return;
      this.ready = false;
      for (const [, h] of this.pending) h.reject(new Error(`${this.runner} exited unexpectedly`));
      this.pending.clear();
      for (const turn of this.turns.values()) turn.reject(new Error('codex exited during turn'));
      this.turns.clear();
    });

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('error', fail);
    this.rl.on('line', (ln) => {
      if (this.proc !== child) return;
      const s = ln.trim();
      if (!s.startsWith('{')) return;
      let msg;
      try { msg = JSON.parse(s); } catch { return; }
      if (!msg.method && this.pending.has(msg.id)) {
        const h = this.pending.get(msg.id);
        if (msg.error) h.reject(new Error(JSON.stringify(msg.error)));
        else h.resolve(msg.result);
        return;
      }
      if (!msg.method) return;
      if (this.runner === 'agy') {
        // Request IDs belong to a direction. A server request with an id
        // matching ours is not the response to session/prompt.
        if (msg.id != null) {
          const reply = msg.method === 'session/request_permission'
            ? { result: { outcome: { outcome: 'cancelled' } } }
            : { error: { code: -32601, message: 'Unsupported client method' } };
          try { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, ...reply }) + '\n'); } catch { fail(); }
          return;
        }
        if (msg.method !== 'session/update') return;
        const session = this.sessions.get(msg.params?.sessionId);
        if (!session) return;
        session.touch?.();
        const u = msg.params?.update || msg.params;
        if (u?.sessionUpdate === 'agent_message_chunk' && typeof u.content?.text === 'string') {
          session.chars += u.content.text.length;
          if (session.chars > session.maxChars) {
            session.fail?.(new Error('agy output limit exceeded'));
            return;
          }
          session.chunks.push(u.content.text);
        } else if (u?.sessionUpdate === 'usage_update') {
          session.usage = tokenUsage(u._meta?.antigravity?.turnUsage) ?? session.usage;
        }
      } else if (msg.id != null) {
        // Never approve server requests, including when the server happens
        // to use an ID matching a pending request from this client.
        try {
          child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id,
            error: { code: -32601, message: 'Unsupported client method' } }) + '\n');
        } catch { fail(); }
      } else {
        this.turns.get(msg.params?.threadId)?.notify(msg.method, msg.params);
      }
    });

    const initExpires = Date.now() + INIT_MS;
    const init = await this.sendRpc('initialize', {
      protocolVersion: 1,
      clientInfo: { name: 'crossmem', version: '1.4.0' },
      capabilities: {},
    }, INIT_MS);
    if (this.proc !== child || child.exitCode != null) throw new Error('CLI closed during initialization');
    this.supportsClose = !!init?.agentCapabilities?.sessionCapabilities?.close;
    this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n');
    if (this.runner === 'codex') {
      const effective = await this.sendRpc('config/read', {
        cwd: getIsolatedSandboxDir(), includeLayers: false,
      }, Math.max(1, initExpires - Date.now()));
      verifyCodexWorkerConfig(effective?.config);
      if (this.proc !== child || child.exitCode != null) throw new Error('Codex closed during verification');
    }
    this.ready = true;
    this.startedAt = Date.now();
    this.lastUsedAt = Date.now();
    this.touchIdleTimer();
  }

  async prepare({ deadlineMs, cancelled, signal }) {
    const warm = this.isAlive();
    const remaining = ms => {
      if (cancelled() || signal?.aborted) throw new Error('cli_cancelled');
      if (!deadlineMs) return ms;
      const left = deadlineMs - Date.now();
      if (left <= 0) throw new Error('cli_timeout');
      return Math.min(ms, left);
    };
    const initBudget = remaining(INIT_MS);
    const ready = this.ensureStarted();
    if (deadlineMs) {
      let timer;
      try {
        await Promise.race([ready, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('cli_timeout')), initBudget);
        })]);
      } finally { clearTimeout(timer); }
    } else await ready;

    return { warm, remaining, child: this.proc };
  }

  // One process owns the wire. Every service task starts a clean dialogue
  // with precisely the context assembled by CrossMem for this operation.
  async runAgy(job) {
    const { promptText, model, timeoutMs, timing, signal } = job;
    const { warm, remaining, child } = await this.prepare(job);
    const effectiveModel = model || DEFAULT_CLI_MODELS.agy;
    let sid;
    let finished = false;
    try {
      const sess = await this.sendRpc('session/new', {
        cwd: getIsolatedSandboxDir(), mcpServers: [],
      }, remaining(Math.min(timeoutMs, SESSION_MS)));
      if (this.proc !== child || !this.ready) throw new Error('agy session lost');
      if (typeof sess?.sessionId !== 'string' || !sess.sessionId || this.sessions.has(sess.sessionId)) {
        this.retiring = true;
        throw new Error('agy did not return a unique sessionId');
      }
      sid = sess.sessionId;
      if (Array.isArray(sess?.models?.availableModels) && sess.models.availableModels.length >= 2 && !liveModelsCache.has('agy')) {
        const harvested = sess.models.availableModels
          .map((m) => ({ id: String(m?.modelId || '').trim(), label: String(m?.name || m?.modelId || '').trim() }))
          .filter((m) => m.id && m.label);
        if (harvested.length >= 2) {
          liveModelsCache.set('agy', { models: harvested, defaultModel: harvested[0].id, live: true, source: 'agy acp', at: Date.now() });
          recordAntigravityLiveModels(harvested);
        }
      }
      const session = { chunks: [], chars: 0, maxChars: MAX_STREAM_CHARS, touch: null, fail: null };
      this.sessions.set(sid, session);
      if (effectiveModel) {
        await this.sendRpc('session/set_model', { sessionId: sid, modelId: effectiveModel }, remaining(MODEL_MS));
      }
      if (this.proc !== child || !this.ready) throw new Error('agy session lost');
      const budget = remaining(timeoutMs);
      const hardCapMs = streamHardCapMs(budget, job.deadlineMs);
      timing.generating = Date.now();
      const response = await this.sendRpc('session/prompt', {
        sessionId: sid, model: effectiveModel || undefined,
        effort: /-(none|low|medium|high|xhigh|max)$/i.exec(effectiveModel)?.[1].toLowerCase(),
        prompt: [{ type: 'text', text: promptText }],
      }, budget, signal, {
        hardCapMs,
        onAttach: ({ touch, fail }) => { session.touch = touch; session.fail = fail; },
      });
      finished = true;
      timing.usage = tokenUsage(response?.usage) ?? session.usage;
      if (response?.stopReason && response.stopReason !== 'end_turn') {
        throw new Error('agy stopped: ' + response.stopReason);
      }
      this.turnsServed++;
      return { text: session.chunks.join('').trim(), modelUsed: effectiveModel || sess?.models?.currentModelId || 'agy', warm };
    } catch (error) {
      // A lost new-session reply leaves an inaccessible session. Drain
      // siblings before replacing the transport instead of killing them.
      if (this.proc === child && /RPC timeout on session\/new/.test(error.message)) this.retiring = true;
      throw error;
    } finally {
      if (sid && this.proc === child) {
        this.sessions.delete(sid);
        if (timing.generating && !finished && this.ready) {
          try {
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: sid } }) + '\n');
          } catch { this.retiring = true; }
        }
        if (this.ready && this.supportsClose) {
          try {
            await this.sendRpc('session/close', { sessionId: sid }, CLOSE_MS);
          } catch {
            if (this.proc === child) this.retiring = true;
          }
        } else if (this.ready && !finished) this.retiring = true;
      }
    }
  }

  async runPrompt(job) {
    const { timing } = job;
    timing.started = Date.now();
    this.inFlight.add(timing);
    try {
      return await (this.runner === 'agy' ? this.runAgy(job) : this.runCodex(job));
    } finally {
      this.inFlight.delete(timing);
      this.lastUsedAt = Date.now();
      // A short radar deadline may expire while other dialogues are still
      // awaiting initialize. Only the last waiter can tear down a stalled start.
      if (!this.inFlight.size && this.starting && !this.ready) {
        const startup = this.starting;
        this.stop();
        await startup.catch(() => {});
      } else if (!this.inFlight.size && this.retiring) this.stop();
      else if (this.isAlive()) this.touchIdleTimer();
    }
  }

  async runCodex(job) {
    const { promptText, model, reasoningEffort, timeoutMs, timing, signal } = job;
    const { warm, remaining, child } = await this.prepare(job);
    const cwd = getIsolatedSandboxDir();
    const ensureLive = () => {
      if (this.proc !== child || !this.ready) throw new Error('codex thread lost');
    };
    let threadId;
    let turnId;
    let completed = false;
    try {
      const thread = await this.sendRpc('thread/start', {
        cwd, approvalPolicy: 'never', sandbox: 'read-only', ephemeral: true,
        baseInstructions: 'Process the supplied text only. Return one JSON object. Never use tools.',
        developerInstructions: 'No files, shell commands, other conversations or external data.',
        model: model || undefined,
      }, remaining(Math.min(timeoutMs, SESSION_MS)));
      ensureLive();
      const id = thread?.thread?.id || thread?.threadId;
      if (typeof id !== 'string' || !id || this.turns.has(id)) {
        this.retiring = true;
        throw new Error('codex did not return a unique threadId');
      }
      threadId = id;
      if (!thread.thread?.ephemeral) throw new Error('codex_thread_not_ephemeral');
      const budget = remaining(timeoutMs);
      const hardCapMs = streamHardCapMs(budget, job.deadlineMs);
      const canExtend = hardCapMs > budget;
      const done = Promise.withResolvers();
      const chunks = [];
      let totalChars = 0;
      let exceeded = false;
      let idleTimer = null;
      let hardTimer = null;
      const armIdle = () => {
        if (completed || exceeded) return;
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => done.reject(new Error('codex turn/completed timeout')), budget);
      };
      // Notifications can race the turn/start reply. Keep only response
      // events for this thread, then bind to the server-confirmed turn.
      const early = [];
      const notify = (method, params) => {
        if (completed || exceeded) return;
        const id = params.turnId ?? params.turn?.id;
        if (!id || (turnId && id !== turnId)) return;
        if (!turnId) {
          if (method === 'item/agentMessage/delta' || method === 'item/completed' ||
              method === 'thread/tokenUsage/updated' || method === 'turn/completed' ||
              method === 'item/reasoning/textDelta' || method === 'item/reasoning/summaryTextDelta') {
            early.push([method, params]);
          }
          return;
        }
        if (canExtend) armIdle();
        if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
          totalChars += params.delta.length;
          if (totalChars > MAX_STREAM_CHARS) {
            exceeded = true;
            done.reject(new Error('codex output limit exceeded'));
            return;
          }
          chunks.push(params.delta);
        } else if (method === 'item/completed' && params.item?.type === 'agentMessage' &&
                   typeof params.item.text === 'string') {
          // app-server can stream a commentary item before the final JSON.
          chunks.length = 0;
          if (params.item.phase !== 'commentary') {
            totalChars = Math.max(totalChars, params.item.text.length);
            if (totalChars > MAX_STREAM_CHARS) {
              exceeded = true;
              done.reject(new Error('codex output limit exceeded'));
              return;
            }
            chunks.push(params.item.text);
          }
        } else if (method === 'thread/tokenUsage/updated') {
          // Each ephemeral thread has exactly one turn, possibly several model responses.
          timing.usage = tokenUsage(params.tokenUsage?.total ?? params.tokenUsage?.last, true) ?? timing.usage;
        } else if (method === 'turn/completed') {
          completed = true;
          const turn = params.turn;
          if (turn?.status !== 'completed' || turn.error) {
            done.reject(new Error('codex turn ' + (turn?.status || 'failed')));
          } else {
            done.resolve();
          }
        }
      };
      this.turns.set(threadId, { notify, reject: done.reject });
      const abort = () => done.reject(new Error('cli_cancelled'));
      armIdle();
      if (hardCapMs > budget) {
        hardTimer = setTimeout(() => done.reject(new Error('codex turn/completed timeout')), hardCapMs);
      }
      signal?.addEventListener('abort', abort, { once: true });
      timing.generating = Date.now();
      try {
        const start = this.sendRpc('turn/start', {
          threadId, cwd, input: [{ type: 'text', text: promptText, text_elements: [] }],
          model: model || undefined, effort: reasoningEffort || undefined,
        }, Math.min(budget, 15_000), signal).then(response => {
          ensureLive();
          if (typeof response?.turn?.id !== 'string' || !response.turn.id) throw new Error('codex missing turnId');
          turnId = response.turn.id;
          for (const event of early) notify(...event);
          early.length = 0;
        });
        await Promise.all([start, done.promise]);
      } finally {
        clearTimeout(idleTimer);
        clearTimeout(hardTimer);
        signal?.removeEventListener('abort', abort);
      }
      this.turnsServed++;
      return { text: chunks.join('').trim(), modelUsed: thread.model || model || 'codex-default', warm };
    } catch (error) {
      // If creation went unacknowledged, drain siblings before recycling this
      // worker. Never interrupt someone else's turn or restart on mere timeout.
      if (this.proc === child && (/RPC timeout on thread\/start/.test(error.message) ||
          (timing.generating && !turnId))) this.retiring = true;
      throw error;
    } finally {
      if (threadId && this.proc === child) {
        this.turns.delete(threadId);
        if (turnId && !completed && this.ready) {
          try {
            await this.sendRpc('turn/interrupt', {threadId, turnId}, CLOSE_MS);
          } catch { if (this.proc === child) this.retiring = true; }
        }
        if (this.proc === child && this.ready) {
          try {
            await this.sendRpc('thread/unsubscribe', {threadId}, CLOSE_MS);
          } catch { if (this.proc === child) this.retiring = true; }
        }
      }
    }
  }

  getStatus() {
    const running = [...this.inFlight].find(t => t.generating) || this.inFlight.values().next().value;
    return {
      runner: this.runner,
      alive: this.isAlive(),
      pid: this.proc?.pid || 0,
      slot: 1,
      activeSessions: this.sessions.size + this.turns.size,
      phase: running ? (running.generating ? 'generating' : 'setup') : 'idle',
      activeMs: running ? Math.max(0, Date.now() - running.started) : 0,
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
      env: runnerEnvironment(),
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error(`${runner} CLI timeout (${timeoutMs}ms)`));
    }, timeoutMs);
    child.stdout.on('data', (c) => { out += c.toString('utf8'); });
    child.stderr.on('data', (c) => { if (err.length < 1200) err += c.toString('utf8').slice(0, 1200 - err.length); });
    child.stdin.on('error', () => {}); // a short-lived CLI can exit before reading the prompt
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

// The broker multiplexes dialogues on a single stream per provider.
// Independent jobs may overlap. Ordering within one analysis belongs to its caller.
class WarmRunnerQueue {
  constructor(runner) {
    this.runner = runner;
    this.worker = new WarmJsonRpcWorker(runner);
    this.active = new Set();
    this.queue = [];
    this.reservedMs = 0;
    this.closed = false;
    this.draining = false;
  }

  get capacity() {
    // Bound simultaneous provider work, not the number of dialogues or cards.
    const available = os.freemem() - 1024 * 1024 * 1024;
    return Math.max(1, Math.min(8, Math.floor(available / SESSION_HEADROOM)));
  }

  relieve() {
    if (!this.active.size && systemMemoryPressure().lowSystemMemory && this.worker.proc) this.worker.stop();
  }

  runPrompt(args) {
    return new Promise((resolve, reject) => {
      if (this.closed || args.cancelled()) return reject(new Error('cli_cancelled'));
      if (args.deadlineMs && this.queue.length) return reject(new Error('cli_busy'));
      const reserved = args.deadlineMs ? Math.max(0, args.deadlineMs - Date.now()) : rpcBudgetMs(this.runner, args.timeoutMs);
      this.reservedMs += reserved;
      const job = { ...args, resolve, reject, reserved };
      if (args.signal) {
        const abort = () => {
          const i = this.queue.indexOf(job);
          if (i < 0) return;
          this.queue.splice(i, 1);
          this.reservedMs -= job.reserved;
          reject(new Error('cli_cancelled'));
          this.drain();
        };
        job.unwatch = () => args.signal.removeEventListener('abort', abort);
        args.signal.addEventListener('abort', abort, { once: true });
      }
      this.queue.push(job);
      this.drain();
    });
  }

  rejectFirst(reason) {
    const job = this.queue.shift();
    job.unwatch?.();
    this.reservedMs -= job.reserved;
    job.reject(new Error(reason));
  }

  drain() {
    if (this.closed || this.draining) return;
    this.draining = true;
    try {
      this.relieve();
      while (!this.closed && this.queue.length) {
        const job = this.queue[0];
        if (job.cancelled()) { this.rejectFirst('cli_cancelled'); continue; }
        const worker = this.worker;
        if (systemMemoryPressure().lowSystemMemory && !worker.isAlive()) {
          if (this.active.size && !job.deadlineMs) break;
          this.rejectFirst('cli_low_memory');
          continue;
        }
        if (this.active.size >= this.capacity || worker.retiring) {
          if (!job.deadlineMs) break;
          this.rejectFirst('cli_busy');
          continue;
        }
        this.queue.shift();
        job.unwatch?.();
        this.active.add(job);
        job.timing.slot = 1;
        if (job.ahead) {
          job.ahead = 0;
          notifyQueue({ notify: job.onQueue, ahead: 0 });
        }
        void this.execute(worker, job);
      }
      for (const [i, job] of this.queue.entries()) {
        const ahead = this.active.size + i;
        if (!job.onQueue || job.ahead === ahead || job.cancelled()) continue;
        job.ahead = ahead;
        notifyQueue({ notify: job.onQueue, ahead });
      }
    } finally {
      this.draining = false;
    }
  }

  async execute(worker, job) {
    try {
      if (this.closed || job.cancelled()) throw new Error('cli_cancelled');
      job.resolve(await worker.runPrompt(job));
    } catch (error) {
      job.reject(this.closed || job.cancelled() ? new Error('cli_cancelled') : error);
    } finally {
      this.active.delete(job);
      this.reservedMs -= job.reserved;
      if (!this.active.size && (!job.keepWarm || this.closed)) worker.stop();
      this.drain();
    }
  }

  stop() {
    this.closed = true;
    while (this.queue.length) this.rejectFirst('cli_cancelled');
    this.worker.stop();
  }

  getStatus() {
    const processStatus = this.worker.getStatus();
    return {
      ...processStatus, slots: [processStatus], capacity: this.capacity,
      active: this.active.size, queued: this.queue.length,
    };
  }
}

class HotCliPool {
  constructor() {
    this.workers = new Map();
  }

  getWorker(runner) {
    if (runner !== 'agy' && runner !== 'codex') return null;
    if (!this.workers.has(runner)) this.workers.set(runner, new WarmRunnerQueue(runner));
    return this.workers.get(runner);
  }

  async invokeJson({ runner, model = '', reasoningEffort, systemPrompt = '', userPrompt = '', timeoutMs = 45_000, keepWarm = true, deadlineMs = 0 }, cancelled = () => false, onQueue, signal) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return { ok: false, reason: 'cli_timeout' };
    if (deadlineMs) {
      timeoutMs = Math.min(timeoutMs, deadlineMs - Date.now());
      if (timeoutMs <= 0) return { ok: false, reason: 'cli_timeout' };
    }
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

    const timing = { queued: Date.now() };
    const metrics = () => {
      const end = Date.now();
      const started = timing.started ?? end;
      const generating = timing.generating ?? end;
      return { elapsedMs: Math.max(0, end - timing.queued), queueMs: Math.max(0, started - timing.queued),
        setupMs: Math.max(0, generating - started), generationMs: Math.max(0, end - generating),
        ...(timing.slot ? { workerSlot: timing.slot } : {}),
        ...(timing.usage ? { usage: timing.usage } : {}) };
    };
    try {
      let res;
      if (cleanRunner === 'agy' || cleanRunner === 'codex') {
        const w = this.getWorker(cleanRunner);
        res = await w.runPrompt({ promptText: fullPrompt, model, reasoningEffort, timeoutMs, deadlineMs, timing, cancelled, onQueue, keepWarm, signal });
      } else {
        timing.started = timing.generating = Date.now();
        res = await runStdinOneShotCli(cleanRunner, fullPrompt, model, timeoutMs);
      }
      const parsed = extractJsonObject(res.text);
      if (!parsed || typeof parsed !== 'object') {
        if (isCliAuthErrorMessage(res.text)) {
          recordCliAuthStatus(cleanRunner, false, res.text.slice(0, 180));
          return {
            ok: false,
            authRequired: true,
            authCommand: CLI_LOGIN_COMMANDS[cleanRunner] || cleanRunner,
            reason: `cli_${cleanRunner}_auth_required: ${res.text.slice(0, 180)}`,
            ...metrics(),
            rawPreview: res.text.slice(0, 180),
          };
        }
        return { ok: false, reason: `cli_${cleanRunner}_invalid_json`, ...metrics(), rawPreview: res.text.slice(0, 180) };
      }
      recordCliAuthStatus(cleanRunner, true);
      return {
        ok: true,
        json: parsed,
        provider: `cli:${cleanRunner}`,
        modelUsed: res.modelUsed,
        modelLabel: `${cleanRunner.toUpperCase()} CLI · ${res.modelUsed}`,
        ...metrics(),
        warm: Boolean(res.warm),
      };
    } catch (err) {
      const workerStderr = (cleanRunner === 'agy' || cleanRunner === 'codex')
        ? String(this.workers.get(cleanRunner)?.worker?.stderrTail || '')
        : '';
      const rawErr = String(err?.message || err);
      const authFailed = isCliAuthErrorMessage(rawErr) || isCliAuthErrorMessage(workerStderr);
      if (authFailed) {
        const detailLine = (isCliAuthErrorMessage(workerStderr) ? workerStderr : rawErr).trim().split(/\r?\n/)[0];
        recordCliAuthStatus(cleanRunner, false, detailLine);
      }
      return { ok: false, ...metrics(), reason: `cli_${cleanRunner}_error: ${rawErr.slice(0, 200)}`,
        ...(authFailed ? { authRequired: true, authCommand: CLI_LOGIN_COMMANDS[cleanRunner] || cleanRunner } : {}),
        ...(timing.generating ? { deliveryUnknown: true } : {}),
        ...(/^cli_(busy|cancelled|low_memory)$/.test(err?.message) ? { noFallback: true } : {}) };
    }
  }

  getStatus() {
    const out = {};
    for (const r of ['agy', 'codex']) {
      out[r] = this.getWorker(r).getStatus();
    }
    return out;
  }

  stopAll() {
    for (const w of this.workers.values()) {
      w.stop();
    }
    this.workers.clear();
  }
}

const singletonPool = new HotCliPool();
let brokerServer = null;
let brokerInfo = null;
let brokerStarting;
let brokerEpoch = 0;

// A warm but unused process should not keep the daemon running after all clients exit.
export function hasPendingCliWork() {
  for (const queue of singletonPool.workers.values()) {
    if (queue.active.size || queue.queue.length) return true;
  }
  return false;
}

export function relieveIdleCliWorkers() {
  for (const queue of singletonPool.workers.values()) queue.relieve();
}

// Only the owner can launch a worker. The handshake starts no dialogue,
// sends no model requests and is shared with concurrent callers.
export async function prewarmCliRunner(runner) {
  if (!isMainThread || process.env.CROSSMEM_CLI_CHILD === '1' || !brokerServer?.listening) {
    return { ok: false, reason: 'cli_broker_unavailable' };
  }
  const key = String(runner).replace(/^cli:/i, '').toLowerCase();
  const queue = singletonPool.getWorker(key);
  if (!queue) return { ok: false, reason: 'unsupported_cli' };
  queue.relieve();
  if (systemMemoryPressure().lowSystemMemory) return { ok: false, reason: 'cli_low_memory' };
  if (queue.worker.retiring) return { ok: false, reason: 'cli_busy' };
  const warm = queue.worker.isAlive();
  try {
    await queue.worker.ensureStarted();
    if (!queue.worker.isAlive() || queue.closed) return { ok: false, reason: 'cli_cancelled' };
    return { ok: true, runner: key, warm };
  } catch (error) {
    return { ok: false, reason: /^codex_.*_not_isolated$/.test(error.message) ? error.message : 'cli_start_failed' };
  }
}

// Read only admission counters. No executable discovery, prewarm or retry.
export async function readCliWorkload() {
  try {
    let workers;
    if (brokerServer?.listening) {
      workers = singletonPool.getStatus();
    } else {
      const live = readLiveBrokerInfo();
      if (!live || !Number.isInteger(live.port) || live.port < 1 || live.port > 65535) return {};
      const response = await fetch(`http://127.0.0.1:${live.port}/status`, {
        headers: { authorization: `Bearer ${live.token}` },
        redirect: 'error', signal: AbortSignal.timeout(150),
      });
      if (!response.ok) return {};
      const body = await response.json();
      if (!body?.ok) return {};
      workers = body.workers;
    }
    const result = {};
    for (const runner of ['agy', 'codex']) {
      const w = workers?.[runner];
      if (!w || ![w.active, w.queued, w.capacity].every(n => Number.isSafeInteger(n) && n >= 0)) continue;
      result[runner] = { active: w.active, queued: w.queued, capacity: w.capacity, warm: Boolean(w.alive) };
    }
    return result;
  } catch { return {}; }
}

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
 * Spawns no CLI until demand. One warm AGY transport serves independent sessions.
 */
export function startHotCliBroker() {
  if (!brokerStarting) {
    const epoch = brokerEpoch;
    brokerStarting = openBroker(epoch).finally(() => {
      if (epoch === brokerEpoch) brokerStarting = undefined;
    });
  }
  return brokerStarting;
}

async function openBroker(epoch) {
  if (process.env.CROSSMEM_CLI_CHILD === '1') return { ok: false, reason: 'anti_recursion_guard' };
  if (brokerServer && brokerInfo) return { ok: true, ...brokerInfo, alreadyRunning: true };
  const existing = readLiveBrokerInfo();
  if (existing && (existing.pid !== process.pid || !isMainThread)) {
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
      res.end(JSON.stringify({ ok: true, pid: process.pid, brokerPort: brokerInfo?.port || 0, workers: singletonPool.getStatus(), authStatus: getCliAuthStatus() }));
      return;
    }
    if (req.method === 'POST' && req.url === '/invoke') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
      if (server !== brokerServer || epoch !== brokerEpoch) {
        res.writeHead(503);
        res.end();
        return;
      }
      // Admission synchronously reserves the worker before the first await.
      // Tell the client how much time is already reserved, including this
      // turn. No polling and no need to start another worker on contention.
      // Only the private model RPC can cancel its own dialogue. Closing a
      // compact panel merely detaches its view from the shared analysis.
      const controller = new AbortController();
      const disconnect = () => controller.abort();
      res.once('close', disconnect);
      const pending = singletonPool.invokeJson(body || {}, () => res.destroyed, undefined, controller.signal);
      const runner = String(body?.runner || '').replace(/^cli:/i, '').toLowerCase();
      const reserved = singletonPool.workers.get(runner)?.reservedMs || 0;
      res.writeHead(200, { 'content-type': 'application/json', 'x-crossmem-reserved-ms': String(reserved) });
      res.flushHeaders();
      const out = await pending;
      res.off('close', disconnect);
      if (!res.destroyed) res.end(JSON.stringify(out));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  server.requestTimeout = 0;
  const addr = server.address();
  const port = Number(addr?.port || 0);
  if (epoch !== brokerEpoch) {
    server.close();
    return { ok: false, reason: 'cli_cancelled' };
  }
  // Multiple desktop hosts may bind at once. Publish only one complete
  // descriptor and close the unused listeners before starting any worker.
  const file = getBrokerInfoPath();
  const gate = file + '.publishing';
  const candidate = { pid: process.pid, port, token, startedAt: Date.now() };
  let owned = false;
  try {
    try {
      if (fs.statSync(gate).mtimeMs < Date.now() - 30_000) fs.unlinkSync(gate);
    } catch {}
    try {
      fs.writeFileSync(gate, JSON.stringify(candidate), { flag: 'wx', mode: 0o600 });
      owned = true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // Only on a publication collision. This is one rendezvous, not a poll.
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const winner = readLiveBrokerInfo();
    if (winner) {
      server.close();
      return { ok: true, ...winner, external: true };
    }
    if (!owned) throw Error('cli_broker_busy');
    fs.renameSync(gate, file);
    owned = false;
    brokerServer = server;
    brokerInfo = candidate;
  } catch (error) {
    server.close();
    return { ok: false, reason: error.code || 'cli_broker_unavailable' };
  } finally {
    if (owned) try { fs.unlinkSync(gate); } catch {}
  }
  server.unref();
  return { ok: true, ...brokerInfo };
}

export function stopHotCliBroker() {
  brokerEpoch++;
  brokerStarting = undefined;
  singletonPool.stopAll();
  if (brokerServer) {
    try { brokerServer.close(); } catch {}
    brokerServer = null;
  }
  if (brokerInfo) {
    try {
      const cur = readLiveBrokerInfo();
      if (cur && cur.pid === process.pid && cur.token === brokerInfo.token) fs.unlinkSync(getBrokerInfoPath());
    } catch {}
  }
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
    reasoningEffort,
    signal,
    systemPrompt = '',
    userPrompt = '',
    timeoutMs = 45_000,
    deadlineMs = 0,
    keepWarm = true,
    useBroker = true,
    bypassInternalGuard = false,
  } = opts;

  if (!bypassInternalGuard && process.env.CROSSMEM_CLI_CHILD === '1') {
    return { ok: false, reason: 'anti_recursion_guard' };
  }
  const remaining = (grace = 0) => deadlineMs
    ? Math.min(timeoutMs, deadlineMs - Date.now()) : timeoutMs + grace;
  const expired = { ok: false, reason: 'cli_timeout' };
  if (remaining() <= 0) return expired;

  // Prefer shared warm broker in another long-lived process (e.g. antigravity-features-v2 daemon / crossmem ui)
  if (useBroker) {
    if (brokerStarting && !deadlineMs) await brokerStarting;
    const ext = readLiveBrokerInfo();
    const sharedRunner = /^(?:cli:)?(?:agy|codex)$/i.test(runner);
    const unavailable = { ok: false, reason: 'cli_broker_unavailable', noFallback: true };
    if (!ext && sharedRunner && !brokerServer?.listening &&
        (!isMainThread || process.env.CROSSMEM_INTERNAL_CALL === '1')) return unavailable;
    // Index workers share the daemon PID but have their own module instances.
    if (ext && (ext.pid !== process.pid || !isMainThread) && ext.port) {
      const ctrl = new AbortController();
      const start = Date.now();
      const arm = ms => setTimeout(() => ctrl.abort(), Math.min(2_147_483_647, ms));
      const budget = rpcBudgetMs(String(runner).replace(/^cli:/i, '').toLowerCase(), timeoutMs);
      let tid = arm(deadlineMs ? remaining() : budget + TRANSPORT_GRACE_MS);
      try {
        const r = await fetch(`http://127.0.0.1:${ext.port}/invoke`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${ext.token}`,
          },
          body: JSON.stringify({ runner, model, reasoningEffort, systemPrompt, userPrompt, timeoutMs: remaining(), deadlineMs, keepWarm }),
          signal: signal ? AbortSignal.any([signal, ctrl.signal]) : ctrl.signal,
          redirect: 'error',
        });
        if (r.ok) {
          const reserved = Number(r.headers?.get('x-crossmem-reserved-ms'));
          if (!deadlineMs && Number.isFinite(reserved) && reserved > budget) {
            clearTimeout(tid);
            tid = arm(reserved + TRANSPORT_GRACE_MS);
          }
          const j = await r.json();
          if (typeof j?.ok === 'boolean') {
            const cleanR = String(runner || '').replace(/^cli:/i, '').toLowerCase();
            if (j.ok) recordCliAuthStatus(cleanR, true);
            else if (j.authRequired || isCliAuthErrorMessage(j.reason)) recordCliAuthStatus(cleanR, false, j.reason || '');
            return { ...j, viaBroker: true };
          }
          return { ok: false, viaBroker: true, deliveryUnknown: true, elapsedMs: Date.now() - start, reason: 'cli_broker_invalid_output' };
        }
        return { ok: false, viaBroker: true, reason: 'cli_broker_rejected', elapsedMs: Date.now() - start };
      } catch (error) {
        // A disconnect after dispatch does not establish that the provider
        // stopped executing. Only a refused connection is safe to replay.
        if (signal?.aborted) return { ok: false, viaBroker: true, reason: 'cli_cancelled', noFallback: true, elapsedMs: Date.now() - start };
        if (ctrl.signal.aborted || error.cause?.code !== 'ECONNREFUSED') {
          return { ok: false, viaBroker: true, deliveryUnknown: true, elapsedMs: Date.now() - start,
            reason: ctrl.signal.aborted ? 'cli_timeout' : 'cli_broker_disconnected' };
        }
        if (sharedRunner) return { ...unavailable, viaBroker: true, elapsedMs: Date.now() - start };
      } finally {
        clearTimeout(tid);
      }
    }
  }

  const localTimeout = remaining();
  if (localTimeout <= 0) return expired;
  // Never take progress callbacks from, or send them to, the HTTP broker.
  return singletonPool.invokeJson({ runner, model, reasoningEffort, systemPrompt, userPrompt, timeoutMs: localTimeout, deadlineMs, keepWarm },
    () => Boolean(signal?.aborted), opts.onQueue, signal);
}

// Background index workers also import the provider module and share the
// daemon's PID. Their exit must not remove the main process's broker lock.
if (isMainThread) {
  process.once('exit', () => {
    try { stopHotCliBroker(); } catch {}
  });
}
