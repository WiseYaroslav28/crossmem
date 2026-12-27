import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { IDE_IDS, normalizeIdeId } from './ide_registry.js';
import { readConfigSnapshotFromDb, writeConfigSnapshotToDb } from './settings_store.js';

export const KNOWN_CHRONICLE_SOURCES = IDE_IDS;
export const KNOWN_IDE_PROFILES = IDE_IDS;

const PER_IDE_UI_KEYS = new Set([
  'ctxEnabled',
  'ctxTopbarIndicator',
  'ctxAutoAlert',
  'ctxAlertThreshold',
  'chatWidth',
  'panelTheme',
  'bookmarksEnabled',
  'quotaEnabled',
  'showLangPill',
  'domTranslationEnabled',
  'wizardCompleted', 'wizardDeferred', 'wizardResume', 'welcomeDismissed',
  'showSearchButton', 'showMemoryButton', 'showBookmarksButton', 'showContextButton',
  'overlayEnabled',
]);
const PER_IDE_MODULE_KEYS = new Set([
  'smartSearch',
  'projectMemoryEnabled',
  'smartCompactEnabled',
  'quotaEnabled',
]);
const PER_IDE_SEARCH_KEYS = new Set([
  'smartSearch',
  'graphEnabled',
  'vectorEnabled',
  'rerankEnabled',
  'rerankEngine',
]);
const GLOBAL_SEARCH_SYNC_KEYS = [
  'vectorModel',
  'embeddingProvider',
  'ollamaEmbedModel',
  'geminiEmbedModel',
];
const PER_IDE_CHRONICLE_KEYS = new Set([
  'provider',
  'activeConnectionId',
  'model',
  'liveModel',
  'backgroundModel',
  'visionModel',
  'recordEnabled',
  'injectMode',
  'injectModeExplicit',
  'twoPhase',
  'radarEnabled',
  'decisionGate',
  'realtimeStopHook',
  'waitForFreshMemory',
  'routing',
]);

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: 1,
  enabledSources: ['agy', 'codex', 'claude', 'opencode', 'kiro', 'knowledge'],
  strictWorkspace: true,
  showcasePreset: 'balanced', // compact | balanced | deep
  planes: {
    plane1MaxSteps: 3,
    plane2MaxSteps: 8,
    plane3MaxSteps: 15,
    indirectHighlightSteps: 2,
    completedQuarantineSteps: 10,
    activeDensityWindow: 10,
    totalWeightWindow: 100,
    parallelChatHours: 24,
  },
  chronicle: {
    provider: 'off', // off | byok-gemini | openai-compat | anthropic | openrouter | ollama | native-light
    activeConnectionId: '', // optional named connection id from providers.json
    model: '',
    liveModel: '',       // optional override for interactive Smart Compact
    backgroundModel: '', // optional override for async 2-phase Chronicle crystallizer
    visionModel: '',     // optional override for multimodal image description
    recordEnabled: true, // independent toggle: auto-record Chronicle cards in background
    injectMode: 'on_demand', // 'on_demand' | 'session_start' | 'every_turn'
    injectModeExplicit: false, // becomes true once user explicitly picks an injectMode (prevents overriding manual on_demand)
    twoPhase: true,      // M05 v1.29/v1.30 2-phase Decomposer -> isolated L3 Packer
    radarEnabled: true,
    decisionGate: true, // 0-output-token gemini-decision-1 gate before crystallizer
    decisionCap: 9500,  // soft RPD cap for gemini-decision-1 (keeps 500 reserve out of 10k free)
    keyRotation: 'failover', // 'failover' | 'round-robin'
    realtimeStopHook: true,     // detached near-realtime crystallization on AntiGravity Stop (fullyIdle)
    waitForFreshMemory: false,  // opt-in strict wait (up to 3.2s) if Stop worker is still writing
    radarRotateSteps: 15,
    routing: {
      enabled: false,
      cliEnabled: [], // e.g. ['agy', 'codex', 'gemini', 'claude']
      cliModels: {
        agy: 'gemini-4-hydrogen-low',
        codex: '',
        gemini: 'gemini-2.5-flash',
        claude: 'haiku',
      },
      keepWarm: true,
      adaptive: true,
      resident: false,
      connectionByTask: {},
      reviewModel: '',
      priority: [], // ordered engine fallback chain e.g. ['cli:agy', 'byok-gemini', 'ollama']
      byTask: {
        radar: '',       // '' = auto (gemini-decision-1), or 'byok-gemini' | 'cli:agy' ...
        chronicle: '',   // '' = priority/default provider, or 'cli:agy' | 'byok-gemini' ...
        compact: '',     // '' = priority/default provider, or 'cli:agy' | 'byok-gemini' ...
        historySync: '', // '' = priority/default provider, or 'cli:agy' | 'byok-gemini' ...
      },
    },
    autoIndexMediaText: true,
    autoEnrichMedia: true,
    autoSleepDeep: false,                  // opt-in idle Deep LLM consolidation (never burns subscription CLI unless autoSleepAllowCli=true)
    autoSleepAllowCli: false,              // explicit opt-in to allow idle auto-sleep to spend subscription CLI quota (cli:agy/codex/claude)
    defaultScope: 'project',               // 'project' | 'chat'
    includeExternalSources: true,          // cross-IDE project memory toggle (ignored in 'chat' scope)
    externalSources: null,                 // null = all non-host IDEs enabled; or array of preferred IDEs
    projectPolicies: {},                   // { [projectKey]: { includeExternal?: boolean, disabledSources?: string[], externalSources?: string[], defaultScope?: 'project'|'chat' } }
    sessionScopes: {},                     // { [sessionUid]: 'project' | 'chat' }
    manualProjectLinks: {},                // { [projectKey]: string[] } explicit cross-IDE/manual project links
    unlinkedProjects: {},                  // { [projectKey]: string[] } explicit opt-outs from folder auto-linking
  },
  search: {
    defaultLimit: 8,
    minScore: 0.12,
    recencyHalfLifeDays: 30,
    includeSubagents: false,
    smartSearch: true,            // BM25+ stemming, phrase ranking & MCP skill (per-IDE)
    graphEnabled: true,           // chat relation graph boost (~3 ms) (per-IDE)
    vectorEnabled: false,         // semantic embedding search toggle (per-IDE)
    embeddingProvider: 'onnx',    // 'onnx' | 'ollama' | 'gemini' (GLOBAL PC-level index)
    vectorModel: 'gemma-2',       // ONNX profile: 'gemma-2' (Gemma 4 Oct 2026, ~180 MB, 768d, 8192 tok) | 'bge-m3' (~545 MB, 1024d, 8192 tok) (GLOBAL)
    ollamaEmbedModel: 'bge-m3',   // Ollama embedding model on GPU/CPU (GLOBAL)
    geminiEmbedModel: 'gemini-embedding-001', // Cloud Gemini embedding model (GLOBAL)
    rerankEnabled: false,         // precision top-12 rerank toggle (per-IDE)
    rerankEngine: 'decision',     // 'decision' (gemini-decision-1) | 'ollama' | 'llm' (per-IDE)
    syncedAt: 0,
  },
  modules: {
    smartSearch: true,
    projectMemoryEnabled: true,
    smartCompactEnabled: true,
    quotaEnabled: true,
  },
  isolatedProjects: [], // project_key values never exposed in scope="all"
  linkedProjects: {},   // { [project_key]: [other_project_key, ...] }
  excludePaths: [],     // glob-like path substrings skipped during indexing
  customPaths: {
    agyBrainDir: '',
    agySummariesDb: '',
    codexHome: '',
    claudeConfigDir: '',
    opencodeDataDir: '',
    opencodeConfigDir: '',
    kiroConfigDir: '',
    kiroSessionsDir: '',
  },
  knowledge: {
    enabled: true,       // include indexed local Markdown / Obsidian / ticket folders in FTS5 & Pre-Turn Radar
    dirs: [],            // global folders: string[] or { path, projectKey? }[]
    projectDirs: {},     // { [projectKey]: string[] }
    mirrorEnabled: false,// optional auto-mirror of Chronicle cards into Git-friendly .md + _kb-index.md
    mirrorDir: '',       // default mirror directory (e.g. .crossmem-kb)
    projectMirrors: {},  // { [projectKey]: string } per-project mirror target folder
  },
  ui: {
    lang: '',
    firstSeenAt: 0,
    starPromptDone: false,
    lastSeenWhatsNewVersion: '',
    autoUpdate: true,
    updateChannel: 'stable',
    ctxEnabled: true,
    ctxTopbarIndicator: true,
    ctxAutoAlert: true,
    ctxAlertThreshold: 80,
    chatWidth: 'default', // 'default' | 'wide' | 'wider' | 'full'
    panelTheme: 'native', // 'native' | 'crossmem'
    bookmarksEnabled: true,
    quotaEnabled: true,
    showLangPill: false,
    domTranslationEnabled: true,
    showSearchButton: true, showMemoryButton: true,
    showBookmarksButton: true, showContextButton: true,
    overlayEnabled: true, // set false for pure MCP + Web UI mode (no IDE topbar/composer injection)
    wizardDeferred: false,
    wizardCompleted: false, // step-by-step first-run onboarding wizard completion flag
    welcomeDismissed: false, // per-IDE first-run welcome banner dismissed flag
    vectorAutoBootstrapOff: false, // set true if user explicitly pauses/cancels background EmbeddingGemma 2 bootstrap
    vectorUserToggled: false, // set true once user explicitly toggles vectorEnabled
    cliOnboardingNotifiedAt: 0, // one-time headless CLI onboarding hint timestamp
    dismissedIdePrompts: [], // IDE keys ('antigravity'|'codex'|'claude'|'opencode') dismissed in "New IDE detected" banner
    codexTrustBannerDismissed: false, // opt-out from topbar/popover Codex 1-click Trust reminder
  },
  // Per-IDE independent overrides (`profiles.agy`, `profiles.codex`, `profiles.claude`)
  // so changing UI toggles, CLI subscriptions, task routing, or Chronicle mode in one IDE
  // NEVER disrupts parallel work in another IDE!
  profiles: {},
});

export function getCrossmemHome() {
  const override = (process.env.CROSSMEM_HOME || '').trim();
  return override ? path.resolve(override) : path.join(os.homedir(), '.crossmem');
}

// Same threshold for daemon telemetry and optional child process probes.
export function systemMemoryPressure(free = os.freemem(), total = os.totalmem()) {
  // On macOS (darwin), os.freemem() only counts completely untouched Mach pages
  // and excludes gigabytes of immediately reclaimable inactive/speculative file cache,
  // routinely reporting 40-250 MB free on healthy 8-32 GB Macs.
  const isLiveDarwin = process.platform === 'darwin' && arguments.length === 0;
  const threshold = isLiveDarwin
    ? Math.min(8 * 1048576, total * 0.002)
    : Math.min(1024 * 1048576, total * 0.05);
  return {
    systemFreeMB: Math.floor(free / 1048576),
    systemTotalMB: Math.round(total / 1048576),
    lowSystemMemory: free < threshold,
  };
}

export function getPaths() {
  const home = getCrossmemHome();
  return {
    home,
    dbPath: path.join(home, 'memory.db'),
    configPath: path.join(home, 'config.json'),
    providersPath: path.join(home, 'providers.json'),
    locksDir: path.join(home, 'locks'),
    exportsDir: path.join(home, 'exports'),
    vectorRuntimeDir: path.join(home, 'vector-runtime'),
    vectorsDbPath: path.join(home, 'vectors.db'),
  };
}

export function ensureCrossmemDirs() {
  const p = getPaths();
  fs.mkdirSync(p.home, { recursive: true });
  fs.mkdirSync(p.locksDir, { recursive: true });
  fs.mkdirSync(p.exportsDir, { recursive: true });
  return p;
}

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return structuredClone(base);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function writeConfigAtomic(configPath, obj) {
  const uniq = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const tmp = `${configPath}.tmp-${uniq}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, configPath);
}

function sanitizeMergedVectorModel(cfg) {
  if (cfg && cfg.search && typeof cfg.search === 'object') {
    const vm = String(cfg.search.vectorModel || '').trim().toLowerCase();
    cfg.search.vectorModel = vm === 'bge-m3' ? 'bge-m3' : 'gemma-2';
  }
  return cfg;
}

function persistConfig(paths, obj) {
  sanitizeMergedVectorModel(obj);
  writeConfigSnapshotToDb(paths.dbPath, obj);
  writeConfigAtomic(paths.configPath, obj);
}

export function loadConfig() {
  const paths = ensureCrossmemDirs();
  const { configPath, dbPath } = paths;
  const dbSnap = readConfigSnapshotFromDb(dbPath);
  const hasJson = fs.existsSync(configPath);

  if (dbSnap && dbSnap.config) {
    // Honor external direct edits to config.json if newer than DB snapshot by >1.5s
    if (hasJson) {
      try {
        const st = fs.statSync(configPath);
        if (dbSnap.updatedAtMs > 0 && st.mtimeMs > dbSnap.updatedAtMs + 1500) {
          const rawJson = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          const mergedFromJson = sanitizeMergedVectorModel(deepMerge(DEFAULT_CONFIG, rawJson));
          writeConfigSnapshotToDb(dbPath, mergedFromJson);
          return mergedFromJson;
        }
      } catch {}
    }
    return sanitizeMergedVectorModel(deepMerge(DEFAULT_CONFIG, dbSnap.config));
  }

  if (!hasJson) {
    return structuredClone(DEFAULT_CONFIG);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const merged = sanitizeMergedVectorModel(deepMerge(DEFAULT_CONFIG, raw));
    // Automatic one-time migration from legacy config.json into memory.db settings table
    writeConfigSnapshotToDb(dbPath, merged);
    return merged;
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

/**
 * Safely merges a partial patch (e.g. `{ ui: { lang: 'ru' } }`) onto the existing
 * persisted config (stored in `memory.db` + mirrored to `config.json`) without EVER
 * resetting `chronicle.provider`, `routing`, `projectPolicies`, or any other saved preferences!
 */
export function patchConfig(patch) {
  const paths = ensureCrossmemDirs();
  const base = loadConfig();
  const merged = deepMerge(base, patch);
  if (patch && typeof patch.search === 'object' && patch.search !== null && Object.keys(patch.search).some((k) => GLOBAL_SEARCH_SYNC_KEYS.includes(k))) {
    if (!merged.search || typeof merged.search !== 'object') merged.search = structuredClone(DEFAULT_CONFIG.search);
    merged.search.syncedAt = Date.now();
  }
  persistConfig(paths, merged);
  return merged;
}

export function saveConfig(cfg) {
  const paths = ensureCrossmemDirs();
  const hasPrev = Boolean(readConfigSnapshotFromDb(paths.dbPath) || fs.existsSync(paths.configPath));
  const prevOnDisk = hasPrev ? loadConfig() : null;
  const isPartialPatch = Boolean(
    cfg && typeof cfg === 'object' && !Array.isArray(cfg)
    && (!Object.prototype.hasOwnProperty.call(cfg, 'chronicle') || !Object.prototype.hasOwnProperty.call(cfg, 'schemaVersion'))
  );
  // Self-defense: if ANY caller accidentally passes a partial object (like `{ ui }` without `chronicle`),
  // merge onto existing persisted config instead of wiping user settings back to DEFAULT_CONFIG!
  const base = (isPartialPatch && prevOnDisk) ? prevOnDisk : DEFAULT_CONFIG;
  const merged = deepMerge(base, cfg);
  if (cfg && typeof cfg.search === 'object' && cfg.search !== null) {
    const changed = GLOBAL_SEARCH_SYNC_KEYS.some((k) => {
      const nextVal = merged.search?.[k];
      const prevVal = prevOnDisk?.search?.[k];
      return prevOnDisk ? nextVal !== prevVal : Object.prototype.hasOwnProperty.call(cfg.search, k);
    });
    if (changed) {
      merged.search.syncedAt = Date.now();
    }
  }
  persistConfig(paths, merged);
  return merged;
}

/**
 * Normalizes an IDE identifier (`agy`, `antigravity`, `codex`, `claude`, `opencode`, `kiro`, `mcp-codex`, etc.)
 * into one of the canonical per-IDE profile keys (`'agy' | 'codex' | 'claude' | 'opencode' | 'kiro'`), or `''` for global.
 */
export function normalizeIdeProfileKey(hostIde) {
  return normalizeIdeId(hostIde);
}

/**
 * Resolves the effective configuration for a specific IDE (`agy` | `codex` | `claude`):
 * - Global layers stay shared across all IDEs (DB, search index, API key pool, decisionCap, keyRotation,
 *   autoUpdate, updateChannel, projectPolicies, sessionScopes, manualProjectLinks).
 * - Per-IDE layers (`ui` appearance toggles, `modules`, and `chronicle` provider/routing/mode)
 *   cleanly overlay `cfg.profiles[ide]` on top of global defaults with 100% backward compatibility.
 */
export function resolveEffectiveConfig(cfg, hostIde = '') {
  const base = (cfg && typeof cfg === 'object') ? structuredClone(cfg) : loadConfig();
  const ide = normalizeIdeProfileKey(hostIde);
  if (!ide) return base;
  const prof = (base.profiles && typeof base.profiles === 'object' && base.profiles[ide] && typeof base.profiles[ide] === 'object')
    ? base.profiles[ide]
    : null;
  if (!prof) {
    return { ...base, activeProfile: ide };
  }

  const out = { ...base, activeProfile: ide };
  if (prof.ui && typeof prof.ui === 'object') {
    const nextUi = { ...(base.ui || {}) };
    for (const k of PER_IDE_UI_KEYS) {
      if (Object.prototype.hasOwnProperty.call(prof.ui, k) && prof.ui[k] !== undefined) {
        nextUi[k] = prof.ui[k];
      }
    }
    out.ui = nextUi;
  }
  if (prof.modules && typeof prof.modules === 'object') {
    const nextMod = { ...(base.modules || {}) };
    for (const k of PER_IDE_MODULE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(prof.modules, k) && prof.modules[k] !== undefined) {
        nextMod[k] = prof.modules[k];
      }
    }
    out.modules = nextMod;
  }
  if (prof.chronicle && typeof prof.chronicle === 'object') {
    const nextCh = { ...(base.chronicle || {}) };
    for (const k of PER_IDE_CHRONICLE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(prof.chronicle, k) && prof.chronicle[k] !== undefined) {
        if (k === 'routing' && prof.chronicle.routing && typeof prof.chronicle.routing === 'object') {
          nextCh.routing = deepMerge(nextCh.routing || DEFAULT_CONFIG.chronicle.routing, prof.chronicle.routing);
        } else {
          nextCh[k] = prof.chronicle[k];
        }
      }
    }
    out.chronicle = nextCh;
  }
  if (prof.search && typeof prof.search === 'object') {
    const nextSearch = { ...(base.search || DEFAULT_CONFIG.search) };
    for (const k of PER_IDE_SEARCH_KEYS) {
      if (Object.prototype.hasOwnProperty.call(prof.search, k) && prof.search[k] !== undefined) {
        nextSearch[k] = prof.search[k];
      }
    }
    out.search = nextSearch;
  }
  return out;
}

/**
 * Patches ONLY the specified IDE's isolated profile (`profiles[ide]`) for per-IDE settings
 * (`ui` layout/toggles, `modules`, `chronicle` provider/routing/mode) while routing global
 * settings (`autoUpdate`, `updateChannel`, `decisionCap`, `keyRotation`, `search`, `enabledSources`,
 * `strictWorkspace`) to the shared top-level config.
 */
export function patchIdeProfile(hostIde, patch = {}) {
  const ide = normalizeIdeProfileKey(hostIde);
  if (!ide) return patchConfig(patch);

  const paths = ensureCrossmemDirs();
  const base = loadConfig();
  const next = structuredClone(base);
  if (!next.profiles || typeof next.profiles !== 'object' || Array.isArray(next.profiles)) {
    next.profiles = {};
  }
  if (!next.profiles[ide] || typeof next.profiles[ide] !== 'object') {
    next.profiles[ide] = {};
  }
  const prof = next.profiles[ide];

  if (patch.ui && typeof patch.ui === 'object') {
    for (const [k, v] of Object.entries(patch.ui)) {
      if (v === undefined) continue;
      if (PER_IDE_UI_KEYS.has(k)) {
        if (!prof.ui || typeof prof.ui !== 'object') prof.ui = {};
        prof.ui[k] = v;
      } else {
        if (!next.ui || typeof next.ui !== 'object') next.ui = {};
        next.ui[k] = v;
      }
    }
  }

  if (patch.modules && typeof patch.modules === 'object') {
    for (const [k, v] of Object.entries(patch.modules)) {
      if (v === undefined) continue;
      if (PER_IDE_MODULE_KEYS.has(k)) {
        if (!prof.modules || typeof prof.modules !== 'object') prof.modules = {};
        prof.modules[k] = v;
      } else {
        if (!next.modules || typeof next.modules !== 'object') next.modules = {};
        next.modules[k] = v;
      }
    }
  }

  if (patch.chronicle && typeof patch.chronicle === 'object') {
    for (const [k, v] of Object.entries(patch.chronicle)) {
      if (v === undefined) continue;
      if (PER_IDE_CHRONICLE_KEYS.has(k)) {
        if (!prof.chronicle || typeof prof.chronicle !== 'object') prof.chronicle = {};
        if (k === 'routing' && v && typeof v === 'object') {
          const curRouting = prof.chronicle.routing || next.chronicle?.routing || DEFAULT_CONFIG.chronicle.routing;
          prof.chronicle.routing = deepMerge(curRouting, v);
        } else {
          prof.chronicle[k] = v;
        }
      } else {
        if (!next.chronicle || typeof next.chronicle !== 'object') next.chronicle = {};
        next.chronicle[k] = v;
      }
    }
  }

  // Search: per-IDE layer toggles (`smartSearch`, `graphEnabled`, `vectorEnabled`, `rerankEnabled`, `rerankEngine`)
  // stay isolated in `profiles[ide].search`, while physical embedding model/provider (`embeddingProvider`, `vectorModel`,
  // `ollamaEmbedModel`, `geminiEmbedModel`) stays global on the machine so we NEVER duplicate indexes on disk!
  if (patch.search && typeof patch.search === 'object') {
    let globalSearchTouched = false;
    for (const [k, v] of Object.entries(patch.search)) {
      if (v === undefined) continue;
      if (PER_IDE_SEARCH_KEYS.has(k)) {
        if (!prof.search || typeof prof.search !== 'object') prof.search = {};
        prof.search[k] = v;
      } else {
        if (!next.search || typeof next.search !== 'object') next.search = structuredClone(DEFAULT_CONFIG.search);
        next.search[k] = v;
        if (GLOBAL_SEARCH_SYNC_KEYS.includes(k)) globalSearchTouched = true;
      }
    }
    if (globalSearchTouched) {
      if (!next.search || typeof next.search !== 'object') next.search = structuredClone(DEFAULT_CONFIG.search);
      next.search.syncedAt = Date.now();
    }
  }
  if (Array.isArray(patch.enabledSources)) next.enabledSources = patch.enabledSources;
  if (typeof patch.strictWorkspace === 'boolean') next.strictWorkspace = patch.strictWorkspace;
  if (patch.knowledge && typeof patch.knowledge === 'object') {
    next.knowledge = deepMerge(next.knowledge || DEFAULT_CONFIG.knowledge, patch.knowledge);
  }

  persistConfig(paths, next);
  return resolveEffectiveConfig(next, ide);
}

/**
 * Atomically applies a partial patch to BOTH the global top-level defaults AND every
 * per-IDE profile (`agy`, `codex`, `claude`, `opencode`) in one write — used by the
 * Setup Wizard when the user chooses "All IDEs" so stale per-IDE overrides never shadow it.
 */
export function patchAllIdeProfiles(patch = {}) {
  const paths = ensureCrossmemDirs();
  const next = structuredClone(loadConfig());
  if (!next.profiles || typeof next.profiles !== 'object' || Array.isArray(next.profiles)) {
    next.profiles = {};
  }
  const applyTarget = (target, onlyPerIde) => {
    if (patch.ui && typeof patch.ui === 'object') {
      if (!target.ui || typeof target.ui !== 'object') target.ui = {};
      for (const [k, v] of Object.entries(patch.ui)) {
        if (v === undefined) continue;
        if (onlyPerIde && !PER_IDE_UI_KEYS.has(k)) continue;
        target.ui[k] = structuredClone(v);
      }
    }
    if (patch.modules && typeof patch.modules === 'object') {
      if (!target.modules || typeof target.modules !== 'object') target.modules = {};
      for (const [k, v] of Object.entries(patch.modules)) {
        if (v === undefined) continue;
        if (onlyPerIde && !PER_IDE_MODULE_KEYS.has(k)) continue;
        target.modules[k] = v;
      }
    }
    if (patch.chronicle && typeof patch.chronicle === 'object') {
      if (!target.chronicle || typeof target.chronicle !== 'object') target.chronicle = {};
      for (const [k, v] of Object.entries(patch.chronicle)) {
        if (v === undefined) continue;
        if (onlyPerIde && !PER_IDE_CHRONICLE_KEYS.has(k)) continue;
        if (k === 'routing' && v && typeof v === 'object') {
          const curR = target.chronicle.routing || next.chronicle?.routing || DEFAULT_CONFIG.chronicle.routing;
          target.chronicle.routing = deepMerge(curR, v);
        } else {
          target.chronicle[k] = structuredClone(v);
        }
      }
    }
    if (patch.search && typeof patch.search === 'object') {
      if (!target.search || typeof target.search !== 'object') target.search = onlyPerIde ? {} : structuredClone(DEFAULT_CONFIG.search);
      for (const [k, v] of Object.entries(patch.search)) {
        if (v === undefined) continue;
        if (onlyPerIde && !PER_IDE_SEARCH_KEYS.has(k)) continue;
        target.search[k] = structuredClone(v);
      }
    }
  };

  applyTarget(next, false);
  for (const ide of KNOWN_IDE_PROFILES) {
    if (!next.profiles[ide] || typeof next.profiles[ide] !== 'object') next.profiles[ide] = {};
    applyTarget(next.profiles[ide], true);
  }
  if (Array.isArray(patch.enabledSources)) next.enabledSources = patch.enabledSources;
  if (typeof patch.strictWorkspace === 'boolean') next.strictWorkspace = patch.strictWorkspace;
  if (patch.knowledge && typeof patch.knowledge === 'object') {
    next.knowledge = deepMerge(next.knowledge || DEFAULT_CONFIG.knowledge, patch.knowledge);
  }
  if (patch.search && typeof patch.search === 'object' && Object.keys(patch.search).some((k) => GLOBAL_SEARCH_SYNC_KEYS.includes(k))) {
    if (!next.search || typeof next.search !== 'object') next.search = structuredClone(DEFAULT_CONFIG.search);
    next.search.syncedAt = Date.now();
  }
  persistConfig(paths, next);
  return next;
}

/**
 * Explicitly copies the active IDE's effective profile section(s) (`chronicle`, `ui`, `modules`, `search`)
 * to ALL IDEs (`agy`, `codex`, `claude`) + top-level defaults when the user clicks "Apply to all IDEs".
 */
export function applyProfileToAllIdes(sourceIde, sections = ['chronicle', 'ui', 'modules', 'search']) {
  const src = normalizeIdeProfileKey(sourceIde) || 'agy';
  const secSet = new Set(
    (Array.isArray(sections) ? sections : [sections])
      .flatMap((s) => (s === 'all' ? ['chronicle', 'ui', 'modules', 'search'] : [String(s || '').trim().toLowerCase()]))
      .filter((s) => ['chronicle', 'ui', 'modules', 'search'].includes(s))
  );
  if (!secSet.size) secSet.add('chronicle');

  const paths = ensureCrossmemDirs();
  const raw = loadConfig();
  const eff = resolveEffectiveConfig(raw, src);
  const next = structuredClone(raw);
  if (!next.profiles || typeof next.profiles !== 'object' || Array.isArray(next.profiles)) {
    next.profiles = {};
  }

  for (const ide of KNOWN_IDE_PROFILES) {
    if (!next.profiles[ide] || typeof next.profiles[ide] !== 'object') next.profiles[ide] = {};
    const p = next.profiles[ide];

    if (secSet.has('ui')) {
      if (!p.ui || typeof p.ui !== 'object') p.ui = {};
      for (const k of PER_IDE_UI_KEYS) {
        if (eff.ui && eff.ui[k] !== undefined) {
          p.ui[k] = structuredClone(eff.ui[k]);
          next.ui[k] = structuredClone(eff.ui[k]);
        }
      }
    }
    if (secSet.has('modules')) {
      if (!p.modules || typeof p.modules !== 'object') p.modules = {};
      for (const k of PER_IDE_MODULE_KEYS) {
        if (eff.modules && eff.modules[k] !== undefined) {
          p.modules[k] = eff.modules[k];
          next.modules[k] = eff.modules[k];
        }
      }
    }
    if (secSet.has('chronicle')) {
      if (!p.chronicle || typeof p.chronicle !== 'object') p.chronicle = {};
      for (const k of PER_IDE_CHRONICLE_KEYS) {
        if (eff.chronicle && eff.chronicle[k] !== undefined) {
          p.chronicle[k] = structuredClone(eff.chronicle[k]);
          next.chronicle[k] = structuredClone(eff.chronicle[k]);
        }
      }
    }
    if (secSet.has('search')) {
      if (!p.search || typeof p.search !== 'object') p.search = {};
      if (!next.search || typeof next.search !== 'object') next.search = structuredClone(DEFAULT_CONFIG.search);
      for (const k of PER_IDE_SEARCH_KEYS) {
        if (eff.search && eff.search[k] !== undefined) {
          p.search[k] = structuredClone(eff.search[k]);
          next.search[k] = structuredClone(eff.search[k]);
        }
      }
      next.search.syncedAt = Date.now();
    }
  }

  persistConfig(paths, next);
  return {
    ok: true,
    sourceIde: src,
    appliedSections: Array.from(secSet),
    targets: [...KNOWN_IDE_PROFILES],
    config: resolveEffectiveConfig(next, src),
  };
}

function inferHostSourceFromSession(sessionUid, explicitHost) {
  const exp = String(explicitHost || '').trim().toLowerCase();
  if (KNOWN_CHRONICLE_SOURCES.includes(exp)) return exp;
  const su = String(sessionUid || '').trim().toLowerCase();
  const idx = su.indexOf(':');
  if (idx > 0) {
    const pref = su.slice(0, idx);
    if (KNOWN_CHRONICLE_SOURCES.includes(pref)) return pref;
  }
  return 'agy';
}

const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function isSafeMapKey(k) {
  return typeof k === 'string' && k.length > 0 && k.length <= 200 && !FORBIDDEN_MAP_KEYS.has(k);
}
function ownGet(obj, key) {
  return (obj && typeof obj === 'object' && isSafeMapKey(key) && Object.prototype.hasOwnProperty.call(obj, key))
    ? obj[key]
    : undefined;
}

/**
 * Check whether an IDE source (`agy`/`codex`/`claude`) was explicitly disabled for a project.
 */
export function isSourceDisabledForProject(cfg, projectKey, source) {
  const src = String(source || '').trim().toLowerCase();
  if (!KNOWN_CHRONICLE_SOURCES.includes(src)) return false;
  const ch = (cfg && typeof cfg === 'object' && cfg.chronicle && typeof cfg.chronicle === 'object') ? cfg.chronicle : {};
  const projPol = ownGet(ch.projectPolicies, String(projectKey || '').trim());
  if (projPol && typeof projPol === 'object') {
    if (Array.isArray(projPol.disabledSources) && projPol.disabledSources.includes(src)) return true;
  }
  return false;
}

/**
 * Single source of truth resolving effective Chronicle memory scope & external IDE sources
 * for a given `(projectKey, sessionUid, hostSource)`.
 * - `scope === 'chat'`: strictly isolates to `sessionUid` (no sibling chats, no external IDEs).
 * - `scope === 'project'`: includes sibling project chats, plus enabled external IDEs when `includeExternal === true`.
 * Uses canonical `disabledSources` when present so disabling e.g. `claude` in AntiGravity
 * never silently drops `agy` when resolved from Codex/Claude or AGY's background watcher!
 */
export function resolveChronicleMemoryPolicy(cfg, opts = {}) {
  const ch = (cfg && typeof cfg === 'object' && cfg.chronicle && typeof cfg.chronicle === 'object') ? cfg.chronicle : {};
  const projectKey = String(opts.projectKey || opts.workspace || '').trim();
  const sessionUid = String(opts.sessionUid || '').trim();
  const hostSource = inferHostSourceFromSession(sessionUid, opts.hostSource);
  const availableExternalSources = KNOWN_CHRONICLE_SOURCES.filter((s) => s !== hostSource);

  const sessionScopes = (ch.sessionScopes && typeof ch.sessionScopes === 'object' && !Array.isArray(ch.sessionScopes))
    ? ch.sessionScopes : {};
  const projectPolicies = (ch.projectPolicies && typeof ch.projectPolicies === 'object' && !Array.isArray(ch.projectPolicies))
    ? ch.projectPolicies : {};
  const rawProjPol = ownGet(projectPolicies, projectKey);
  const projPol = (rawProjPol && typeof rawProjPol === 'object') ? rawProjPol : {};

  const normScope = (v) => (v === 'chat' || v === 'session' ? 'chat' : (v === 'project' ? 'project' : ''));
  const storedSessionScope = sessionUid ? normScope(ownGet(sessionScopes, sessionUid)) : '';
  const explicitScope = opts.forceScope ? normScope(opts.forceScope) : (normScope(opts.scope) === 'chat' ? 'chat' : '');
  const isExplicitUnassigned = projectKey === 'global-unassigned';
  const isProjectless = !projectKey || isExplicitUnassigned;
  const hasRealSession = Boolean(sessionUid && !sessionUid.includes(':hook-') && !sessionUid.startsWith('preview:'));
  // Projectless chats (`global-unassigned` / outside-of-project) are STRICTLY isolated per chat by default
  // so unrelated dialogues (and empty `/new` or projectless Codex/Claude chats) NEVER leak into one shared bucket!
  const requestedScope = ((isExplicitUnassigned || (isProjectless && hasRealSession)) && opts.forceScope !== 'project')
    ? 'chat'
    : (explicitScope
      || storedSessionScope
      || normScope(opts.scope)
      || normScope(projPol.defaultScope)
      || normScope(ch.defaultScope)
      || 'project');
  const isChatIsolated = Boolean(requestedScope === 'chat' && (hasRealSession || isExplicitUnassigned));
  const scope = isChatIsolated ? 'chat' : 'project';

  let configuredExternalSources;
  if (Array.isArray(opts.externalSources)) {
    configuredExternalSources = [...new Set(
      opts.externalSources.map((s) => String(s || '').trim().toLowerCase()).filter((s) => availableExternalSources.includes(s))
    )];
  } else if (Array.isArray(projPol.disabledSources)) {
    const disSet = new Set(projPol.disabledSources.map((s) => String(s || '').trim().toLowerCase()));
    configuredExternalSources = availableExternalSources.filter((s) => !disSet.has(s));
  } else if (Array.isArray(projPol.externalSources) && (!projPol.policyHost || projPol.policyHost === hostSource)) {
    configuredExternalSources = [...new Set(
      projPol.externalSources.map((s) => String(s || '').trim().toLowerCase()).filter((s) => availableExternalSources.includes(s))
    )];
  } else if (Array.isArray(ch.externalSources)) {
    configuredExternalSources = [...new Set(
      ch.externalSources.map((s) => String(s || '').trim().toLowerCase()).filter((s) => availableExternalSources.includes(s))
    )];
  } else {
    configuredExternalSources = [...availableExternalSources];
  }

  const configuredIncludeExternal = typeof opts.includeExternal === 'boolean'
    ? opts.includeExternal
    : (typeof projPol.includeExternal === 'boolean'
      ? projPol.includeExternal
      : (ch.includeExternalSources !== false));

  const effectiveExternalSources = (isChatIsolated || !configuredIncludeExternal) ? [] : configuredExternalSources;
  const includeExternal = !isChatIsolated && configuredIncludeExternal && effectiveExternalSources.length > 0;
  const allowedSources = [hostSource, ...effectiveExternalSources];

  return {
    scope,
    requestedScope,
    isChatIsolated,
    isProjectless,
    hasSession: hasRealSession,
    projectKey,
    sessionUid: hasRealSession ? sessionUid : '',
    hostSource,
    availableExternalSources,
    configuredIncludeExternal,
    configuredExternalSources,
    includeExternal,
    externalSources: effectiveExternalSources,
    allowedSources,
    disabledSources: KNOWN_CHRONICLE_SOURCES.filter((s) => !allowedSources.includes(s)),
    allSourcesEnabled: !isChatIsolated && allowedSources.length === KNOWN_CHRONICLE_SOURCES.length,
  };
}

/**
 * Persist quick Chronicle scope (`project` | `chat` per session) and/or external IDE source filters (per project).
 */
export function setChronicleMemoryPolicy(patch = {}, opts = {}) {
  if (!patch || typeof patch !== 'object') return { ok: false, error: 'Invalid policy patch.' };
  const hasScopePatch = patch.scope === 'chat' || patch.scope === 'project' || patch.scope === 'session';
  const hasExtPatch = typeof patch.includeExternal === 'boolean' || Array.isArray(patch.externalSources);
  if (!hasScopePatch && !hasExtPatch) {
    return { ok: false, error: 'At least one of scope, includeExternal, or externalSources is required.' };
  }

  const cfg = opts.cfg ? structuredClone(opts.cfg) : loadConfig();
  cfg.chronicle = (cfg.chronicle && typeof cfg.chronicle === 'object') ? cfg.chronicle : {};
  cfg.chronicle.projectPolicies = (cfg.chronicle.projectPolicies && typeof cfg.chronicle.projectPolicies === 'object' && !Array.isArray(cfg.chronicle.projectPolicies))
    ? { ...cfg.chronicle.projectPolicies } : {};
  cfg.chronicle.sessionScopes = (cfg.chronicle.sessionScopes && typeof cfg.chronicle.sessionScopes === 'object' && !Array.isArray(cfg.chronicle.sessionScopes))
    ? { ...cfg.chronicle.sessionScopes } : {};

  const rawPk = String(patch.projectKey || '').trim();
  const projectKey = isSafeMapKey(rawPk) ? rawPk : '';
  const rawSu = String(patch.sessionUid || '').trim();
  const sessionUid = isSafeMapKey(rawSu) ? rawSu : '';
  const hostSource = inferHostSourceFromSession(sessionUid, patch.hostSource);
  const availExt = KNOWN_CHRONICLE_SOURCES.filter((s) => s !== hostSource);
  const hasRealSession = Boolean(sessionUid && !sessionUid.includes(':hook-') && !sessionUid.startsWith('preview:'));

  if (hasScopePatch) {
    const normScope = patch.scope === 'session' ? 'chat' : patch.scope;
    if (hasRealSession) {
      // Delete before set to refresh insertion order (LRU behavior on eviction)
      delete cfg.chronicle.sessionScopes[sessionUid];
      if (normScope === 'chat') {
        cfg.chronicle.sessionScopes[sessionUid] = 'chat';
      } else {
        const projDef = projectKey ? ownGet(cfg.chronicle.projectPolicies, projectKey)?.defaultScope : '';
        if (projDef === 'chat' || cfg.chronicle.defaultScope === 'chat') {
          cfg.chronicle.sessionScopes[sessionUid] = 'project';
        }
      }
      const sKeys = Object.keys(cfg.chronicle.sessionScopes);
      if (sKeys.length > 400) {
        for (const k of sKeys.slice(0, sKeys.length - 400)) delete cfg.chronicle.sessionScopes[k];
      }
    } else if (projectKey && projectKey !== 'all') {
      const curP = { ...(ownGet(cfg.chronicle.projectPolicies, projectKey) || {}) };
      curP.defaultScope = normScope;
      delete cfg.chronicle.projectPolicies[projectKey];
      cfg.chronicle.projectPolicies[projectKey] = curP;
    } else {
      cfg.chronicle.defaultScope = normScope;
    }
  }

  if (hasExtPatch) {
    const target = (projectKey && projectKey !== 'all')
      ? { ...(ownGet(cfg.chronicle.projectPolicies, projectKey) || {}) }
      : null;
    const prevResolved = resolveChronicleMemoryPolicy(cfg, { projectKey, hostSource });
    let nextList = Array.isArray(patch.externalSources)
      ? [...new Set(patch.externalSources.map((s) => String(s || '').trim().toLowerCase()).filter((s) => availExt.includes(s)))]
      : [...prevResolved.configuredExternalSources];
    let nextInc = typeof patch.includeExternal === 'boolean'
      ? patch.includeExternal
      : prevResolved.configuredIncludeExternal;
    // Re-enabling master toggle when all external chips were unchecked -> restore all available external sources
    if (patch.includeExternal === true && !Array.isArray(patch.externalSources) && nextList.length === 0) {
      nextList = [...availExt];
    }
    // Selecting at least one external chip implicitly turns master toggle on unless caller explicitly sent false
    if (Array.isArray(patch.externalSources) && patch.includeExternal === undefined) {
      nextInc = nextList.length > 0;
    }
    const nextDisabled = nextInc
      ? availExt.filter((s) => !nextList.includes(s))
      : [...availExt];
    if (target) {
      target.includeExternal = nextInc;
      target.policyHost = hostSource;
      target.externalSources = nextList;
      target.disabledSources = nextDisabled;
      delete cfg.chronicle.projectPolicies[projectKey];
      cfg.chronicle.projectPolicies[projectKey] = target;
      const pKeys = Object.keys(cfg.chronicle.projectPolicies);
      if (pKeys.length > 200) {
        for (const k of pKeys.slice(0, pKeys.length - 200)) delete cfg.chronicle.projectPolicies[k];
      }
    } else {
      cfg.chronicle.includeExternalSources = nextInc;
      cfg.chronicle.externalSources = nextList.length === availExt.length ? null : nextList;
    }
  }

  const saved = opts.persist === false ? cfg : saveConfig(cfg);
  const policy = resolveChronicleMemoryPolicy(saved, { projectKey, sessionUid, hostSource });
  return { ok: true, policy, config: saved };
}

export function loadProvidersSafe() {
  const { providersPath } = ensureCrossmemDirs();
  if (!fs.existsSync(providersPath)) return { geminiKeys: [], rotation: 'failover', softRpdLimit: 9500 };
  try {
    return JSON.parse(fs.readFileSync(providersPath, 'utf8'));
  } catch {
    return { geminiKeys: [], rotation: 'failover', softRpdLimit: 9500 };
  }
}

export function saveProviders(data) {
  const { providersPath } = ensureCrossmemDirs();
  const tmp = `${providersPath}.tmp-${process.pid}-${randomUUID()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, providersPath);
  try { fs.chmodSync(providersPath, 0o600); } catch {}
}

// The live Codex meter needs just this directory, without scanning installed IDEs.
export function resolveCodexHome(cfg = loadConfig()) {
  const defaultDotCodex = path.join(os.homedir(), '.codex');
  const publicCodexHome = process.platform === 'win32'
    ? path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'CodexHome')
    : '';
  const hasCodexData = (dir) => Boolean(dir && (fs.existsSync(path.join(dir, 'config.toml')) || fs.existsSync(path.join(dir, 'sessions'))));
  return cfg.customPaths?.codexHome
    || (process.env.CODEX_HOME || '').trim()
    || (hasCodexData(defaultDotCodex) ? defaultDotCodex : (hasCodexData(publicCodexHome) ? publicCodexHome : defaultDotCodex));
}

// Codex Desktop and its CLI share a filename on Windows. Never run a desktop
// launcher (or its App Execution Alias) for a background stdio request.
export function isCodexDesktopLauncher(file) {
  const name = path.win32.normalize(String(file)).replaceAll('\\', '/');
  return /(?:^|\/)ChatGPT\.exe$/i.test(name)
    || /(?:^|\/)(?:chatgpt-desktop|codex-desktop)\.exe$/i.test(name)
    || /\/(?:Programs|Program Files(?: \(x86\))?)\/Codex\/Codex\.exe$/i.test(name)
    || /\/WindowsApps\/(?:OpenAI\.Codex_[^/]+\/(?:app\/)?)?Codex\.exe$/i.test(name)
    || /\/(?:Codex|ChatGPT)\.app\/Contents\/MacOS\/(?:Codex|ChatGPT|Electron)$/i.test(name);
}

/**
 * Проверяет, является ли macOS-бандл приложением Codex (включая объединённый ChatGPT.app с com.openai.codex).
 */
export function isMacCodexAppBundle(appPath) {
  if (!appPath) return false;
  try {
    if (
      fs.existsSync(path.join(appPath, 'Contents', 'Frameworks', 'Codex Framework.framework')) ||
      fs.existsSync(path.join(appPath, 'Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex')) ||
      fs.existsSync(path.join(appPath, 'Contents', 'Resources', 'codex-cli', 'bin', 'codex')) ||
      fs.existsSync(path.join(appPath, 'Contents', 'Resources', 'com.openai.codex.manifest'))
    ) return true;
    const plist = path.join(appPath, 'Contents', 'Info.plist');
    if (fs.existsSync(plist)) {
      const xml = fs.readFileSync(plist, 'utf8');
      if (/<key>CFBundleIdentifier<\/key>\s*<string>com\.openai\.codex<\/string>/i.test(xml)) return true;
    }
  } catch {}
  return false;
}

// Inspect launchers only. A previous install, an imported history or CrossMem
// itself can create all of an IDE's profile files without installing its client.
// This probe never runs the executable, queries providers or selects a model.
export function findClientExecutable(id, { home = os.homedir(), env = process.env, platform = process.platform, installedOnly = false } = {}) {
  const win = platform === 'win32';
  const mac = platform === 'darwin';
  // Embedded clients can redirect %LOCALAPPDATA% to an empty AppContainer.
  const locals = [...new Set([env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')].filter(Boolean))];
  const npmDirs = [...new Set([env.APPDATA, path.join(home, 'AppData', 'Roaming')].filter(Boolean))]
    .map(dir => path.join(dir, 'npm'));
  const candidates = [];
  const names = {
    agy: ['agy', 'antigravity'], codex: ['codex'], 'claude-code': ['claude'],
    'claude-desktop': ['claude-desktop'], opencode: ['opencode'], kiro: ['kiro-cli', 'kiro'],
    'kiro-desktop': ['kiro'], 'kiro-cli': ['kiro-cli'],
  }[id];
  if (!names) return '';
  const app = { agy: 'Antigravity', codex: 'Codex', 'claude-desktop': 'Claude', kiro: 'Kiro', 'kiro-desktop': 'Kiro' }[id];
  if (win) {
    if (id === 'claude-code') {
      candidates.push(path.join(home, '.local', 'bin', 'claude.exe'));
      for (const npm of npmDirs) {
        const pkg = path.join(npm, 'node_modules', '@anthropic-ai', 'claude-code');
        candidates.push(path.join(pkg, 'bin', 'claude.exe'), path.join(pkg, 'cli.js'));
      }
    }
    if (id === 'codex') {
      for (const npm of npmDirs) candidates.push(path.join(npm, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
    }
    for (const local of locals) {
      if (id === 'agy') candidates.push(path.join(local, 'agy', 'bin', 'agy.exe'));
      if (id === 'opencode') {
        candidates.push(path.join(local, 'Programs', 'ai.opencode.desktop', 'resources', 'opencode-cli.exe'));
      }
      if (app) {
        candidates.push(path.join(local, 'Programs', app, app + '.exe'), path.join(local, app, app + '.exe'));
      }
      if (id === 'claude-desktop') {
        // Squirrel installations keep the executable in a version directory.
        const root = path.join(local, 'AnthropicClaude');
        try {
          for (const dir of fs.readdirSync(root).filter(name => /^app-\d/.test(name))) {
            candidates.push(path.join(root, dir, 'Claude.exe'));
          }
        } catch {}
      }
    }
    if (app && env.ProgramFiles) candidates.push(path.join(env.ProgramFiles, app, app + '.exe'));
  } else if (mac && app) {
    for (const root of ['/Applications', path.join(home, 'Applications')]) {
      const bin = path.join(root, app + '.app', 'Contents', 'MacOS');
      candidates.push(path.join(bin, app), path.join(bin, 'Electron'));
      if (id === 'codex') {
        // OpenAI на macOS также поставляет Codex внутри ChatGPT.app (bundle id com.openai.codex)
        const chatApp = path.join(root, 'ChatGPT.app');
        if (isMacCodexAppBundle(chatApp)) {
          candidates.push(
            path.join(chatApp, 'Contents', 'MacOS', 'ChatGPT'),
            path.join(chatApp, 'Contents', 'Resources', 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS', 'codex'),
            path.join(chatApp, 'Contents', 'Resources', 'codex-cli', 'bin', 'codex'),
          );
        }
      }
    }
  } else if (app) {
    candidates.push(path.join('/opt', app, app.toLowerCase()), path.join('/opt', app.toLowerCase(), app.toLowerCase()));
  }
  const dirs = [path.join(home, '.local', 'bin')];
  if (id === 'opencode') dirs.push(path.join(home, '.opencode', 'bin'));
  if (id === 'kiro' || id === 'kiro-cli' || id === 'kiro-desktop') dirs.push(path.join(home, '.kiro', 'bin'));
  if (win) dirs.push(...npmDirs, ...locals.map(local => path.join(local, 'Microsoft', 'WindowsApps')));
  else dirs.push('/usr/local/bin', '/usr/bin', '/opt/homebrew/bin');
  for (const dir of String(env.PATH || '').split(win ? ';' : ':')) {
    const clean = dir.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(clean) || (win && clean.startsWith('\\\\'))) continue;
    if (id === 'claude-code' && /[\\/](Programs[\\/]Claude|AnthropicClaude[\\/]app-[^\\/]+|Claude\.app[\\/]Contents[\\/]MacOS)[\\/]?$/i.test(clean)) continue;
    dirs.push(clean);
  }
  for (const dir of installedOnly ? [] : new Set(dirs)) {
    for (const name of names) {
      for (const ext of win ? ['.exe', '.cmd'] : ['']) candidates.push(path.join(dir, name + ext));
    }
  }
  for (const file of candidates) {
    try {
      if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      if (!win) fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch (error) {
      // Windows app execution aliases can reject stat with EACCES. Confirm
      // the alias points to an existing binary, not just a leftover package.
      if (win && error?.code === 'EACCES' && /[\\/]Microsoft[\\/]WindowsApps[\\/]/i.test(file)) {
        try {
          const target = fs.readlinkSync(file);
          if (path.isAbsolute(target) && fs.statSync(target).isFile()) return file;
        } catch {}
      }
    }
  }
  return '';
}

// Kiro CLI V3 rejects a relative path, the drive root, home itself and
// ancestors of home. Never direct hook installation at those locations.
export function resolveKiroHome(home = os.homedir(), env = process.env) {
  const root = String(env.KIRO_HOME || '').trim() || String(env.KIRO_CONFIG_DIR || '').trim();
  if (root) {
    if (path.isAbsolute(root)) {
      const normalized = path.resolve(root);
      const relative = path.relative(normalized, home);
      if (normalized !== path.parse(normalized).root &&
          (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))) return normalized;
    }
  }
  return path.join(home, '.kiro');
}

/**
 * Resolve real desktop & CLI data locations across Windows (incl. MSIX Store apps),
 * macOS, and Linux, always honoring CODEX_HOME and CLAUDE_CONFIG_DIR first.
 */
export function discoverSourceLocations(cfg = loadConfig()) {
  const home = os.homedir();
  const cp = cfg.customPaths || {};

  const agyBase = path.join(home, '.gemini', 'antigravity');
  const agyBrainDir = cp.agyBrainDir || path.join(agyBase, 'brain');
  const agySummariesDb = cp.agySummariesDb || path.join(agyBase, 'conversation_summaries.db');
  const agyModernMcp = path.join(home, '.gemini', 'config', 'mcp_config.json');
  const agyLegacyMcp = path.join(agyBase, 'mcp_config.json');
  // Start fresh profiles beside hooks.json. A legacy file still takes
  // precedence over an empty directory when a user upgrades.
  const agyMcpConfig = (fs.existsSync(agyModernMcp) || !fs.existsSync(agyLegacyMcp))
    ? agyModernMcp
    : agyLegacyMcp;

  const codexHome = resolveCodexHome(cfg);
  const codexSessionsDir = path.join(codexHome, 'sessions');
  const codexSessionIndex = path.join(codexHome, 'session_index.jsonl');
  const codexConfigToml = path.join(codexHome, 'config.toml');

  const claudeConfigDir = cp.claudeConfigDir
    || (process.env.CLAUDE_CONFIG_DIR || '').trim()
    || path.join(home, '.claude');
  const claudeProjectsDir = path.join(claudeConfigDir, 'projects');

  const claudeDesktopConfigCandidates = [];
  if (process.platform === 'win32') {
    const appDataDirs = [...new Set([process.env.APPDATA, path.join(home, 'AppData', 'Roaming')].filter(Boolean))];
    const localAppDirs = [...new Set([process.env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')].filter(Boolean))];
    for (const ad of appDataDirs) {
      claudeDesktopConfigCandidates.push(path.join(ad, 'Claude', 'claude_desktop_config.json'));
    }
    for (const la of localAppDirs) {
      const pkgDir = path.join(la, 'Packages');
      if (fs.existsSync(pkgDir)) {
        try {
          for (const ent of fs.readdirSync(pkgDir, { withFileTypes: true })) {
            if (ent.isDirectory() && ent.name.startsWith('Claude_')) {
              const cand = path.join(pkgDir, ent.name, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
              if (!claudeDesktopConfigCandidates.includes(cand)) claudeDesktopConfigCandidates.push(cand);
            }
          }
        } catch {}
      }
    }
  } else if (process.platform === 'darwin') {
    claudeDesktopConfigCandidates.push(
      path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    );
  } else {
    claudeDesktopConfigCandidates.push(path.join(home, '.config', 'Claude', 'claude_desktop_config.json'));
  }

  const xdgData = (process.env.XDG_DATA_HOME || '').trim();
  const xdgConfig = (process.env.XDG_CONFIG_HOME || '').trim();
  const opencodeDataCandidates = [];
  if (cp.opencodeDataDir) opencodeDataCandidates.push(cp.opencodeDataDir);
  if ((process.env.OPENCODE_DATA || '').trim()) opencodeDataCandidates.push(process.env.OPENCODE_DATA.trim());
  if (xdgData) opencodeDataCandidates.push(path.join(xdgData, 'opencode'));
  if (process.platform === 'win32') {
    const la = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    opencodeDataCandidates.push(path.join(la, 'opencode'));
    opencodeDataCandidates.push(path.join(home, '.local', 'share', 'opencode'));
  } else {
    opencodeDataCandidates.push(path.join(home, '.local', 'share', 'opencode'));
    if (process.platform === 'darwin') {
      opencodeDataCandidates.push(path.join(home, 'Library', 'Application Support', 'opencode'));
    }
  }
  const opencodeDataDir = opencodeDataCandidates.find((d) => fs.existsSync(path.join(d, 'opencode.db')))
    || opencodeDataCandidates.find((d) => fs.existsSync(d))
    || opencodeDataCandidates[0]
    || path.join(home, '.local', 'share', 'opencode');
  const opencodeDbPath = path.join(opencodeDataDir, 'opencode.db');

  const opencodeConfigDir = cp.opencodeConfigDir
    || (process.env.OPENCODE_CONFIG_DIR || '').trim()
    || (xdgConfig ? path.join(xdgConfig, 'opencode') : path.join(home, '.config', 'opencode'));
  const opencodeConfigJsonc = path.join(opencodeConfigDir, 'opencode.jsonc');
  const opencodeConfigJson = fs.existsSync(opencodeConfigJsonc) && !fs.existsSync(path.join(opencodeConfigDir, 'opencode.json'))
    ? opencodeConfigJsonc
    : path.join(opencodeConfigDir, 'opencode.json');
  const opencodePluginDir = path.join(opencodeConfigDir, 'plugin');
  const kiroHome = cp.kiroConfigDir || resolveKiroHome(home);
  const kiroSessionsDir = cp.kiroSessionsDir || path.join(kiroHome, 'sessions');
  const kiroSettingsDir = path.join(kiroHome, 'settings');
  const kiroMcpConfig = path.join(kiroSettingsDir, 'mcp.json');
  const kiroHooksDir = path.join(kiroHome, 'hooks');
  const kiroHookFile = path.join(kiroHooksDir, 'crossmem.json');
  const kiroSkillsDir = path.join(kiroHome, 'skills');

  return {
    agy: {
      brainDir: agyBrainDir,
      summariesDb: agySummariesDb,
      mcpConfig: agyMcpConfig,
      exists: fs.existsSync(agyBrainDir),
    },
    codex: {
      home: codexHome,
      sessionsDir: codexSessionsDir,
      sessionIndex: codexSessionIndex,
      configToml: codexConfigToml,
      hooksJson: path.join(codexHome, 'hooks.json'),
      exists: fs.existsSync(codexSessionsDir) || fs.existsSync(codexConfigToml),
    },
    claude: {
      configDir: claudeConfigDir,
      projectsDir: claudeProjectsDir,
      projectsExist: fs.existsSync(claudeProjectsDir),
      codeMcpConfig: path.join(home, '.claude.json'),
      settingsJson: path.join(claudeConfigDir, 'settings.json'),
      codeProfileExists: fs.existsSync(claudeConfigDir) || fs.existsSync(path.join(home, '.claude.json')),
      get codeInstalled() { return Boolean(findClientExecutable('claude-code')); },
      desktopConfigCandidates: claudeDesktopConfigCandidates,
      desktopConfig: claudeDesktopConfigCandidates.find((p) => fs.existsSync(p))
        || claudeDesktopConfigCandidates.find((p) => fs.existsSync(path.dirname(p)))
        || claudeDesktopConfigCandidates[0]
        || '',
      desktopProfileExists: claudeDesktopConfigCandidates.some((p) => fs.existsSync(path.dirname(p))),
      get desktopInstalled() { return Boolean(findClientExecutable('claude-desktop')); },
    },
    opencode: {
      dataDir: opencodeDataDir,
      dbPath: opencodeDbPath,
      dbExists: fs.existsSync(opencodeDbPath),
      configDir: opencodeConfigDir,
      configJson: opencodeConfigJson,
      pluginDir: opencodePluginDir,
      pluginFile: path.join(opencodePluginDir, 'crossmem.js'),
      exists: fs.existsSync(opencodeDbPath) || fs.existsSync(opencodeConfigDir),
    },
    kiro: {
      home: kiroHome,
      sessionsDir: kiroSessionsDir,
      sessionsExist: fs.existsSync(kiroSessionsDir),
      settingsDir: kiroSettingsDir,
      mcpConfig: kiroMcpConfig,
      hooksDir: kiroHooksDir,
      hookFile: kiroHookFile,
      skillsDir: kiroSkillsDir,
      exists: fs.existsSync(kiroSessionsDir) || fs.existsSync(kiroSettingsDir) || fs.existsSync(kiroHome),
    },
  };
}

export function isPathExcluded(targetPath, cfg) {
  if (!targetPath) return false;
  const norm = String(targetPath).replace(/\\/g, '/').toLowerCase();
  // Always exclude CrossMem's internal hot CLI worker sandboxes so synthetic JSON prompts never leak into user memory!
  if (norm.includes('crossmem-cli-sandbox') || norm.includes('crossmem-cli-worker')) return true;
  const list = Array.isArray(cfg?.excludePaths) ? cfg.excludePaths : [];
  for (const pat of list) {
    const clean = String(pat || '').trim().replace(/\\/g, '/').toLowerCase();
    if (clean && norm.includes(clean)) return true;
  }
  return false;
}

/**
 * Strips // line comments, /* block comments, and trailing commas from JSONC text.
 */
export function stripJsoncComments(raw) {
  const src = String(raw || '');
  let out = '';
  let inStr = false;
  let esc = false;
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1] || '';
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
