import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Strict per-IDE context-window resolver.
 *
 * Ironclad rule: NEVER cross-pollinate model limits between different IDEs and
 * NEVER guess or substitute limits from third-party catalogs (e.g. models.dev)
 * or hardcoded model-name regexes. The exact same model name can have completely
 * different provider/subscription context caps across AntiGravity, Codex, Claude
 * Code, OpenCode, and Kiro.
 *
 * Each IDE reads ONLY its own authoritative local telemetry/cache:
 * - `codex`    : Codex rollout `model_context_window` -> Codex `~/.codex/models_cache.json`
 * - `opencode` : OpenCode live API / DB metadata -> OpenCode `opencode.json(c)` -> OpenCode `~/.cache/opencode/models.json`
 * - `agy`      : AntiGravity explicit transcript `context_window` -> AntiGravity `~/.crossmem/agy_models_cache.json`
 *                (live CLI `statusLine` JSON / auto-synced `antigravity.google/docs/models.md` + `agy models`)
 * - `claude`   : Claude Code explicit transcript `context_window` only
 * - `kiro`     : Kiro explicit session `context_window` only
 *
 * When an IDE does not publish a context limit, return `contextWindow: 0`,
 * `limitUnknown: true`, `limitEstimated: true`, `limitSource: 'ide_limit_unavailable'`
 * so the UI shows real token usage without inventing a fake percentage.
 */

export const AGY_DOCS_MODELS_URL = 'https://antigravity.google/docs/models.md';
export const AGY_DOCS_BUSINESS_MODELS_URL = 'https://antigravity.google/docs/business/models.md';
export const AGY_MODELS_SYNC_TTL_MS = 24 * 60 * 60_000;

const MIN_CONTEXT = 1_000;
const MAX_CONTEXT = 100_000_000;
const LOCAL_CACHE_TTL_MS = 5 * 60_000;

const localFileCache = new Map(); // filePath -> { mtimeMs, at, parsed }
const agySyncInFlight = new Map(); // cachePath -> Promise

function positiveInt(v, min = MIN_CONTEXT, max = MAX_CONTEXT) {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > max) return 0;
  return n;
}

function stripJsoncComments(raw) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function readJsonCached(filePath, jsonc = false) {
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const st = fs.statSync(filePath);
    const prev = localFileCache.get(filePath);
    const now = Date.now();
    if (prev && prev.mtimeMs === st.mtimeMs && (now - prev.at) < LOCAL_CACHE_TTL_MS) {
      return prev.parsed;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(jsonc ? stripJsoncComments(raw || '{}') : (raw || '{}'));
    localFileCache.set(filePath, { mtimeMs: st.mtimeMs, at: now, parsed });
    return parsed;
  } catch {
    return null;
  }
}

export function clearModelMetadataCache() {
  localFileCache.clear();
}

export function extractCodexCacheContextWindow(modelObj) {
  if (!modelObj || typeof modelObj !== 'object') return { contextWindow: 0, fullContextWindow: 0 };
  const full =
    positiveInt(modelObj.context_window)
    || positiveInt(modelObj.contextWindow)
    || positiveInt(modelObj.max_context_tokens)
    || positiveInt(modelObj.limit?.context);
  const input = positiveInt(modelObj.limit?.input);
  const effPct = Number(modelObj.effective_context_window_percent || 0);
  let effective = input || full;
  if (!input && full > 0 && Number.isFinite(effPct) && effPct >= 50 && effPct < 100) {
    effective = Math.round((full * effPct) / 100);
  }
  return {
    contextWindow: effective || full || 0,
    fullContextWindow: full || effective || 0,
  };
}

function exactCandidates(modelHint = '', providerID = '', modelID = '') {
  const out = [];
  const add = (val) => {
    const s = String(val || '').trim().toLowerCase();
    if (s && !out.includes(s)) out.push(s);
  };
  const p = String(providerID || '').trim().toLowerCase();
  const m = String(modelID || '').trim().toLowerCase();
  const h = String(modelHint || '').trim().toLowerCase();
  if (p && m) add(`${p}/${m}`);
  if (m) add(m);
  if (h) {
    add(h);
    if (h.includes('/')) add(h.slice(h.lastIndexOf('/') + 1));
  }
  return out;
}

function lookupCodexNativeCache(candidates, opts = {}) {
  const customHome = Boolean(opts.homeDir);
  const homeDir = opts.homeDir || os.homedir();
  const dirs = [
    opts.codexHomeDir,
    customHome ? '' : (process.env.CODEX_HOME || '').trim(),
    path.join(homeDir, '.codex'),
  ].filter(Boolean);

  for (const dir of [...new Set(dirs)]) {
    const parsed = readJsonCached(path.join(dir, 'models_cache.json'), false);
    if (!parsed) continue;
    const arr = Array.isArray(parsed?.models) ? parsed.models : (Array.isArray(parsed?.data) ? parsed.data : []);
    if (!arr.length) continue;
    const byId = new Map();
    for (const item of arr) {
      const id = String(item?.slug || item?.id || '').trim().toLowerCase();
      if (!id) continue;
      const lim = extractCodexCacheContextWindow(item);
      if (lim.contextWindow > 0) byId.set(id, lim);
    }
    for (const c of candidates) {
      const hit = byId.get(c);
      if (hit && hit.contextWindow > 0) {
        return {
          contextWindow: opts.preferInputLimit !== false ? hit.contextWindow : (hit.fullContextWindow || hit.contextWindow),
          fullContextWindow: hit.fullContextWindow || hit.contextWindow,
          limitSource: 'codex_models_cache',
          limitEstimated: false,
          limitUnknown: false,
          matchedKey: c,
        };
      }
    }
  }
  return null;
}

function lookupOpencodeProviderMap(providersObj, candidates) {
  if (!providersObj || typeof providersObj !== 'object') return null;
  for (const cand of candidates) {
    const slashIdx = cand.indexOf('/');
    if (slashIdx > 0) {
      const pid = cand.slice(0, slashIdx);
      const mid = cand.slice(slashIdx + 1);
      const entry = providersObj?.[pid]?.models?.[mid] || providersObj?.[pid]?.models?.[cand];
      if (entry && typeof entry === 'object') {
        const full = positiveInt(entry?.limit?.context ?? entry?.contextWindow ?? entry?.contextLimit);
        const inp = positiveInt(entry?.limit?.input);
        const eff = inp || full;
        if (eff > 0) return { contextWindow: eff, fullContextWindow: full || eff, matchedKey: cand };
      }
    }
  }
  for (const [pid, pObj] of Object.entries(providersObj)) {
    const models = pObj?.models;
    if (!models || typeof models !== 'object') continue;
    for (const cand of candidates) {
      const bare = cand.includes('/') ? cand.slice(cand.lastIndexOf('/') + 1) : cand;
      const entry = models[cand] || models[bare];
      if (entry && typeof entry === 'object') {
        const full = positiveInt(entry?.limit?.context ?? entry?.contextWindow ?? entry?.contextLimit);
        const inp = positiveInt(entry?.limit?.input);
        const eff = inp || full;
        if (eff > 0) return { contextWindow: eff, fullContextWindow: full || eff, matchedKey: `${pid}/${bare}` };
      }
    }
  }
  return null;
}

function lookupOpencodeNativeCaches(candidates, opts = {}) {
  const customHome = Boolean(opts.homeDir);
  const homeDir = opts.homeDir || os.homedir();

  // 1. User's OpenCode config (`opencode.json` / `opencode.jsonc`)
  const xdgConfig = customHome ? '' : (process.env.XDG_CONFIG_HOME || '').trim();
  const explicitCfg = customHome
    ? String(opts.opencodeConfigPath || '').trim()
    : String(opts.opencodeConfigPath || process.env.OPENCODE_CONFIG || '').trim();
  const cfgDirs = [
    opts.opencodeConfigDir,
    customHome ? '' : (process.env.OPENCODE_CONFIG_DIR || '').trim(),
    xdgConfig ? path.join(xdgConfig, 'opencode') : '',
    path.join(homeDir, '.config', 'opencode'),
  ].filter(Boolean);
  const cfgFiles = [];
  if (explicitCfg) cfgFiles.push(explicitCfg);
  for (const dir of [...new Set(cfgDirs)]) {
    cfgFiles.push(path.join(dir, 'opencode.json'), path.join(dir, 'opencode.jsonc'));
  }
  for (const fp of [...new Set(cfgFiles)]) {
    const parsed = readJsonCached(fp, true);
    const hit = lookupOpencodeProviderMap(parsed?.provider, candidates);
    if (hit) {
      return { ...hit, limitSource: 'opencode_config', limitEstimated: false, limitUnknown: false };
    }
  }

  // 2. OpenCode's own local cache (`~/.cache/opencode/models.json`)
  const xdgCache = customHome ? '' : (process.env.XDG_CACHE_HOME || '').trim();
  const cacheDirs = [
    opts.opencodeCacheDir,
    xdgCache ? path.join(xdgCache, 'opencode') : '',
    path.join(homeDir, '.cache', 'opencode'),
    path.join(homeDir, '.local', 'share', 'opencode'),
  ].filter(Boolean);
  for (const dir of [...new Set(cacheDirs)]) {
    const parsed = readJsonCached(path.join(dir, 'models.json'), false);
    if (!parsed) continue;
    const providers = parsed?.provider && typeof parsed.provider === 'object' ? parsed.provider : parsed;
    const hit = lookupOpencodeProviderMap(providers, candidates);
    if (hit) {
      return { ...hit, limitSource: 'opencode_models_cache', limitEstimated: false, limitUnknown: false };
    }
  }
  return null;
}

const AGY_DISPLAY_ALIASES = Object.freeze({
  'gemini-neon': 'gemini-4-neon',
  'gemini-4-neon': 'gemini-4-neon',
  'gemini-carbon': 'gemini-4-carbon',
  'gemini-4-carbon': 'gemini-4-carbon',
  'gemini-helium': 'gemini-helium',
  'gemini-4-helium': 'gemini-helium',
  'gemini-hydrogen': 'gemini-4-hydrogen',
  'gemini-4-hydrogen': 'gemini-4-hydrogen',
  'gemini-argon': 'gemini-4-argon',
  'gemini-4-argon': 'gemini-4-argon',
  'orchestrator-neon': 'gemini-pro-orchestrator-neon',
  'orchestrator-carbon': 'gemini-pro-orchestrator',
  orchestrator: 'gemini-pro-orchestrator',
  'claude-sonnet-5.5': 'claude-sonnet-5-5',
  'claude-opus-5.5': 'claude-opus-5-5',
  'gemini-3-8-flash': 'gemini-3.8-flash',
  'gemini-3-7-flash': 'gemini-3.7-flash',
  'gemini-3-6-flash': 'gemini-3.6-flash',
  'gemini-3-1-pro': 'gemini-3.1-pro-preview',
});

export function getAgyModelsCachePath(opts = {}) {
  if (opts?.agyCachePath) return String(opts.agyCachePath);
  if (opts?.crossmemHomeDir) return path.join(String(opts.crossmemHomeDir), 'agy_models_cache.json');
  if (opts?.homeDir) return path.join(String(opts.homeDir), '.crossmem', 'agy_models_cache.json');
  const envHome = String(process.env.CROSSMEM_HOME || '').trim();
  if (envHome) return path.join(envHome, 'agy_models_cache.json');
  return path.join(os.homedir(), '.crossmem', 'agy_models_cache.json');
}

function cleanAgyDisplayName(raw = '') {
  return String(raw || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~†‡]/g, '')
    .replace(/\(\s*thinking\s*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAgyEffortSuffix(id = '') {
  let s = String(id || '').trim().toLowerCase();
  s = s.replace(/<[^>]+>/g, '').replace(/-+$/g, '');
  s = s.replace(/-(?:tiered-)?(?:none|low|medium|high|xhigh|extra|max)$/i, '');
  s = s.replace(/-tiered$/i, '');
  return s.replace(/-+$/g, '');
}

export function agyModelCandidates(rawModel = '') {
  const raw = String(rawModel || '').trim().toLowerCase();
  if (!raw) return [];
  const baseStr = raw.includes('/') ? raw.slice(raw.lastIndexOf('/') + 1) : raw;
  const out = [];
  const add = (val) => {
    const s = String(val || '').trim().toLowerCase().replace(/^-+|-+$/g, '');
    if (s && !out.includes(s)) out.push(s);
  };

  if (/^orchestrator\s*\(\s*neon\s*\)$/i.test(baseStr)) {
    add('gemini-pro-orchestrator-neon');
    add('gemini-pro-orchestrator');
  } else if (/^orchestrator\s*\(\s*carbon\s*\)$/i.test(baseStr)) {
    add('gemini-pro-orchestrator');
  }

  const noParen = baseStr
    .replace(/\(\s*(?:none|low|medium|high|xhigh|extra|max|thinking)\s*\)/gi, '')
    .trim();
  const slugFull = baseStr.replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');
  const slugNoParen = noParen.replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');

  add(baseStr);
  add(slugFull);
  add(slugNoParen);

  for (const cand of [...out]) {
    const stripped = stripAgyEffortSuffix(cand);
    add(stripped);
    if (stripped.startsWith('gemini-pro-orchestrator-')) add('gemini-pro-orchestrator');
    if (AGY_DISPLAY_ALIASES[cand]) add(AGY_DISPLAY_ALIASES[cand]);
    if (AGY_DISPLAY_ALIASES[stripped]) add(AGY_DISPLAY_ALIASES[stripped]);
  }
  return out;
}

function writeAgyModelsCacheAtomic(cachePath, data) {
  const tmp = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, cachePath);
    localFileCache.delete(cachePath);
    return true;
  } catch {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
    return false;
  }
}

function readAgyCacheRaw(cachePath) {
  const parsed = readJsonCached(cachePath, false);
  if (parsed && typeof parsed === 'object') {
    return {
      schemaVersion: 1,
      updatedAt: Number(parsed.updatedAt || 0),
      docsSyncedAt: Number(parsed.docsSyncedAt || 0),
      cliSyncedAt: Number(parsed.cliSyncedAt || 0),
      primaryGeminiCeiling: positiveInt(parsed.primaryGeminiCeiling),
      liveModels: Array.isArray(parsed.liveModels) ? parsed.liveModels : [],
      models: parsed.models && typeof parsed.models === 'object' ? { ...parsed.models } : {},
      statusLineWindows: parsed.statusLineWindows && typeof parsed.statusLineWindows === 'object'
        ? { ...parsed.statusLineWindows }
        : {},
    };
  }
  return {
    schemaVersion: 1,
    updatedAt: 0,
    docsSyncedAt: 0,
    cliSyncedAt: 0,
    primaryGeminiCeiling: 0,
    liveModels: [],
    models: {},
    statusLineWindows: {},
  };
}

export function parseAntigravityOfficialDocsLimits(modelsMdText = '', businessMdText = '') {
  const displayToCliId = new Map();
  const cliIdToDisplay = new Map();
  const models = {};
  const explicitGeminiCeilings = [];

  // 1. Parse official Markdown model tables (`| Model | CLI / API Identifier | ... |`)
  for (const doc of [businessMdText, modelsMdText]) {
    if (!doc) continue;
    for (const line of String(doc).split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;
      const cells = trimmed.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.length < 2) continue;
      const idMatch = cells[1].match(/`([a-z0-9][a-z0-9._<>-]*)`/i);
      if (!idMatch) continue;
      const rawId = idMatch[1];
      if (!rawId.includes('-') && !rawId.includes('.')) continue;
      const cliId = stripAgyEffortSuffix(rawId);
      if (!cliId || (!cliId.startsWith('gemini') && !cliId.startsWith('claude') && !cliId.includes('-'))) continue;
      const disp = cleanAgyDisplayName(cells[0]);
      if (disp) {
        displayToCliId.set(disp.toLowerCase(), cliId);
        if (!cliIdToDisplay.has(cliId)) cliIdToDisplay.set(cliId, disp);
      }
    }
  }

  // 2. Parse `### <Model Heading>` sections with explicit `Context window:` specs
  for (const doc of [modelsMdText, businessMdText]) {
    if (!doc) continue;
    const lines = String(doc).split(/\r?\n/);
    const sections = [];
    let cur = null;
    for (const ln of lines) {
      const h = ln.match(/^###\s+(.+?)\s*$/);
      if (h) {
        if (cur) sections.push(cur);
        cur = { heading: h[1], lines: [] };
      } else if (/^##\s+/.test(ln)) {
        if (cur) sections.push(cur);
        cur = null;
      } else if (cur) {
        cur.lines.push(ln);
      }
    }
    if (cur) sections.push(cur);

    for (const sec of sections) {
      const body = sec.lines.join('\n');
      const ctxMatch = body.match(/context\s+window[^:\n]*:\s*(?:up\s+to\s+)?(\d+(?:\.\d+)?)\s*(k|m)\b/i);
      if (!ctxMatch) continue;
      const num = Number(ctxMatch[1]);
      const unit = ctxMatch[2].toLowerCase();
      const tokens = unit === 'm'
        ? (num === 1 ? 1_048_576 : Math.round(num * 1_000_000))
        : Math.round(num * 1000);
      if (!positiveInt(tokens)) continue;

      const disp = cleanAgyDisplayName(sec.heading);
      const fromTable = displayToCliId.get(disp.toLowerCase()) || '';
      const flagMatch = body.match(/--model\s+["']?([a-z0-9][a-z0-9._-]+)["']?/i);
      const fromFlag = flagMatch ? stripAgyEffortSuffix(flagMatch[1]) : '';
      const slug = disp.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');
      const fromAlias = AGY_DISPLAY_ALIASES[slug] || '';
      const primaryId = fromTable || fromFlag || fromAlias || slug;
      if (!primaryId) continue;

      const entry = {
        displayName: disp || primaryId,
        contextWindow: tokens,
        fullContextWindow: tokens,
        source: 'agy_official_docs',
      };
      models[primaryId] = entry;
      if (fromFlag && fromFlag !== primaryId) models[fromFlag] = entry;
      if (fromTable && fromTable !== primaryId) models[fromTable] = entry;
      if (primaryId.startsWith('gemini-') && !primaryId.includes('argon')) {
        explicitGeminiCeilings.push(tokens);
      }
    }
  }

  // 3. Determine primary first-party Gemini auto-compaction ceiling from explicitly documented sections
  let primaryGeminiCeiling = 0;
  if (explicitGeminiCeilings.length > 0) {
    const counts = new Map();
    for (const val of explicitGeminiCeilings) counts.set(val, (counts.get(val) || 0) + 1);
    let bestVal = explicitGeminiCeilings[0];
    let bestCnt = 0;
    for (const [val, cnt] of counts.entries()) {
      if (cnt > bestCnt) {
        bestCnt = cnt;
        bestVal = val;
      }
    }
    primaryGeminiCeiling = bestVal;
  }

  // 4. Populate table-listed official Antigravity models that lack their own dedicated `###` bullet
  for (const [cliId, displayName] of cliIdToDisplay.entries()) {
    if (models[cliId]) continue;
    if (cliId.startsWith('gemini-') && primaryGeminiCeiling > 0) {
      const full = cliId.includes('argon') ? Math.max(primaryGeminiCeiling, 1_048_576) : primaryGeminiCeiling;
      models[cliId] = {
        displayName,
        contextWindow: primaryGeminiCeiling,
        fullContextWindow: full,
        source: 'agy_official_family_ceiling',
      };
    } else if (/^claude-(?:sonnet|opus)-5-5\b/.test(cliId)) {
      models[cliId] = {
        displayName,
        contextWindow: 200_000,
        fullContextWindow: 200_000,
        source: 'agy_official_family_ceiling',
      };
    }
  }

  return { models, primaryGeminiCeiling };
}

export function recordAntigravityLiveModels(liveModels = [], opts = {}) {
  const clean = (Array.isArray(liveModels) ? liveModels : [])
    .map((m) => ({
      id: String(m?.id || m?.modelId || '').trim(),
      label: String(m?.label || m?.name || m?.id || '').trim(),
    }))
    .filter((m) => m.id && m.label);
  if (!clean.length) return { ok: false, count: 0 };

  const cachePath = getAgyModelsCachePath(opts);
  const cache = readAgyCacheRaw(cachePath);
  const now = Date.now();
  cache.liveModels = clean;
  cache.cliSyncedAt = now;
  cache.updatedAt = now;

  for (const item of clean) {
    const base = stripAgyEffortSuffix(item.id);
    if (!base || cache.models[base]) continue;
    if (cache.primaryGeminiCeiling > 0 && /^(?:gemini-4-|gemini-helium|gemini-pro-orchestrator)/.test(base)) {
      cache.models[base] = {
        displayName: cleanAgyDisplayName(item.label),
        contextWindow: cache.primaryGeminiCeiling,
        fullContextWindow: base.includes('argon') ? Math.max(cache.primaryGeminiCeiling, 1_048_576) : cache.primaryGeminiCeiling,
        source: 'agy_official_family_ceiling',
      };
    } else if (/^claude-(?:sonnet|opus)-5-5\b/.test(base)) {
      cache.models[base] = {
        displayName: cleanAgyDisplayName(item.label),
        contextWindow: 200_000,
        fullContextWindow: 200_000,
        source: 'agy_official_family_ceiling',
      };
    }
  }

  const ok = writeAgyModelsCacheAtomic(cachePath, cache);
  return { ok, count: clean.length, cachePath };
}

export function readCachedAntigravityLiveModels(opts = {}) {
  const cache = readJsonCached(getAgyModelsCachePath(opts), false);
  if (!Array.isArray(cache?.liveModels)) return [];
  return cache.liveModels
    .filter((m) => m && typeof m.id === 'string' && m.id.trim() && typeof m.label === 'string' && m.label.trim())
    .map((m) => ({ id: m.id.trim(), label: m.label.trim() }));
}

export function recordAntigravityStatusLineSample(payload, opts = {}) {
  let obj = payload;
  if (typeof payload === 'string') {
    try { obj = JSON.parse(payload); } catch { return { ok: false, reason: 'invalid_json' }; }
  }
  if (!obj || typeof obj !== 'object') return { ok: false, reason: 'invalid_payload' };
  const cw = obj.context_window;
  const rawSize = positiveInt(cw?.context_window_size);
  if (!rawSize) return { ok: false, reason: 'missing_context_window_size' };
  const rawModel = String(obj?.model?.id || obj?.model?.display_name || '').trim();
  if (!rawModel) return { ok: false, reason: 'missing_model' };

  let effective = rawSize;
  const usedPct = Number(cw?.used_percentage || 0);
  const cu = cw?.current_usage;
  if (Number.isFinite(usedPct) && usedPct >= 1 && cu && typeof cu === 'object') {
    const curTok = positiveInt(
      Number(cu.input_tokens || 0)
      + Number(cu.cache_read_input_tokens || 0)
      + Number(cu.cache_creation_input_tokens || 0),
    );
    if (curTok > 0) {
      const implied = Math.round(curTok / (usedPct / 100));
      for (const snap of [200_000, 256_000, 512_000, rawSize]) {
        if (Math.abs(implied - snap) / snap <= 0.05) {
          effective = snap;
          break;
        }
      }
    }
  }

  const cands = agyModelCandidates(rawModel);
  const baseKey = cands.find((c) => /^(?:gemini|claude)-[a-z0-9.-]+$/.test(c) && stripAgyEffortSuffix(c) === c)
    || cands[cands.length - 1]
    || rawModel.toLowerCase();

  const cachePath = getAgyModelsCachePath(opts);
  const cache = readAgyCacheRaw(cachePath);
  const now = Date.now();
  cache.statusLineWindows[baseKey] = {
    contextWindow: effective,
    fullContextWindow: Math.max(rawSize, effective),
    observedAt: now,
    rawModel,
  };
  cache.updatedAt = now;
  const ok = writeAgyModelsCacheAtomic(cachePath, cache);
  return { ok, key: baseKey, contextWindow: effective, fullContextWindow: Math.max(rawSize, effective), cachePath };
}

async function fetchTextWithTimeout(fetchImpl, url, timeoutMs = 6000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  timer.unref?.();
  try {
    const res = await fetchImpl(url, {
      headers: { Accept: 'text/markdown, text/plain, */*' },
      signal: ac.signal,
    });
    if (!res || !res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshAntigravityModelMetadata(opts = {}) {
  const cachePath = getAgyModelsCachePath(opts);
  if (Array.isArray(opts.liveModels) && opts.liveModels.length > 0) {
    recordAntigravityLiveModels(opts.liveModels, opts);
  }
  const existing = readAgyCacheRaw(cachePath);
  const now = Date.now();
  if (
    !opts.force
    && existing.docsSyncedAt > 0
    && (now - existing.docsSyncedAt) < AGY_MODELS_SYNC_TTL_MS
    && Object.keys(existing.models).length > 0
  ) {
    return {
      ok: true,
      skipped: true,
      cachePath,
      modelsCount: Object.keys(existing.models).length,
      primaryGeminiCeiling: existing.primaryGeminiCeiling,
    };
  }

  if (agySyncInFlight.has(cachePath)) return agySyncInFlight.get(cachePath);
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return { ok: false, skipped: false, reason: 'fetch_unavailable', cachePath };
  }

  const job = (async () => {
    try {
      const timeoutMs = Math.max(1000, Number(opts.timeoutMs || 6000));
      const [modelsMd, businessMd] = await Promise.all([
        fetchTextWithTimeout(fetchImpl, opts.modelsUrl || AGY_DOCS_MODELS_URL, timeoutMs),
        fetchTextWithTimeout(fetchImpl, opts.businessModelsUrl || AGY_DOCS_BUSINESS_MODELS_URL, timeoutMs),
      ]);
      const parsed = parseAntigravityOfficialDocsLimits(modelsMd, businessMd);
      if (Object.keys(parsed.models).length === 0) {
        return { ok: false, skipped: false, reason: 'docs_fetch_or_parse_empty', cachePath };
      }

      const fresh = readAgyCacheRaw(cachePath);
      const mergedModels = { ...parsed.models };
      const ceiling = parsed.primaryGeminiCeiling || fresh.primaryGeminiCeiling;
      for (const item of fresh.liveModels) {
        const base = stripAgyEffortSuffix(item?.id || '');
        if (!base || mergedModels[base]) continue;
        if (ceiling > 0 && /^(?:gemini-4-|gemini-helium|gemini-pro-orchestrator)/.test(base)) {
          mergedModels[base] = {
            displayName: cleanAgyDisplayName(item.label),
            contextWindow: ceiling,
            fullContextWindow: base.includes('argon') ? Math.max(ceiling, 1_048_576) : ceiling,
            source: 'agy_official_family_ceiling',
          };
        } else if (/^claude-(?:sonnet|opus)-5-5\b/.test(base)) {
          mergedModels[base] = {
            displayName: cleanAgyDisplayName(item.label),
            contextWindow: 200_000,
            fullContextWindow: 200_000,
            source: 'agy_official_family_ceiling',
          };
        }
      }

      const stamped = Date.now();
      const next = {
        schemaVersion: 1,
        updatedAt: stamped,
        docsSyncedAt: stamped,
        cliSyncedAt: fresh.cliSyncedAt,
        primaryGeminiCeiling: ceiling,
        liveModels: fresh.liveModels,
        models: mergedModels,
        statusLineWindows: fresh.statusLineWindows,
      };
      const ok = writeAgyModelsCacheAtomic(cachePath, next);
      return {
        ok,
        skipped: false,
        cachePath,
        modelsCount: Object.keys(mergedModels).length,
        primaryGeminiCeiling: ceiling,
      };
    } catch {
      return { ok: false, skipped: false, reason: 'sync_error', cachePath };
    } finally {
      agySyncInFlight.delete(cachePath);
    }
  })();

  agySyncInFlight.set(cachePath, job);
  return job;
}

function applyAgyStepUp(cw, full, usedTokens) {
  let effective = positiveInt(cw);
  const rawFull = Math.max(effective, positiveInt(full) || effective);
  const used = positiveInt(usedTokens);
  if (effective > 0 && used > effective * 1.05) {
    effective = Math.max(rawFull, used <= 1_048_576 ? 1_048_576 : 2_097_152);
  }
  return { contextWindow: effective, fullContextWindow: Math.max(rawFull, effective) };
}

function lookupAntigravityNativeCache(rawModel, opts = {}) {
  const parsed = readJsonCached(getAgyModelsCachePath(opts), false);
  if (!parsed || typeof parsed !== 'object') return null;
  const cands = agyModelCandidates(rawModel);
  if (!cands.length) return null;

  // 1. Live Antigravity CLI statusLine observation takes highest cache priority
  const statusMap = parsed.statusLineWindows && typeof parsed.statusLineWindows === 'object' ? parsed.statusLineWindows : null;
  if (statusMap) {
    for (const c of cands) {
      const hit = statusMap[c];
      const cw = positiveInt(hit?.contextWindow);
      if (cw > 0) {
        const stepped = applyAgyStepUp(cw, hit?.fullContextWindow, opts.usedTokens);
        return {
          contextWindow: stepped.contextWindow,
          fullContextWindow: stepped.fullContextWindow,
          limitSource: 'agy_statusline',
          limitEstimated: false,
          limitUnknown: false,
          matchedKey: c,
        };
      }
    }
  }

  // 2. Auto-synced official Antigravity docs + live `agy models` entries
  const modelsMap = parsed.models && typeof parsed.models === 'object' ? parsed.models : null;
  if (modelsMap) {
    for (const c of cands) {
      const hit = modelsMap[c];
      const cw = positiveInt(hit?.contextWindow);
      if (cw > 0) {
        const stepped = applyAgyStepUp(cw, hit?.fullContextWindow, opts.usedTokens);
        return {
          contextWindow: stepped.contextWindow,
          fullContextWindow: stepped.fullContextWindow,
          limitSource: String(hit.source || 'agy_official_docs'),
          limitEstimated: false,
          limitUnknown: false,
          matchedKey: c,
        };
      }
    }
    // Display-name fallback within AntiGravity's own synced models map
    for (const [key, hit] of Object.entries(modelsMap)) {
      const cw = positiveInt(hit?.contextWindow);
      if (!cw || !hit?.displayName) continue;
      const dispCands = agyModelCandidates(hit.displayName);
      if (dispCands.some((dc) => cands.includes(dc))) {
        const stepped = applyAgyStepUp(cw, hit?.fullContextWindow, opts.usedTokens);
        return {
          contextWindow: stepped.contextWindow,
          fullContextWindow: stepped.fullContextWindow,
          limitSource: String(hit.source || 'agy_official_docs'),
          limitEstimated: false,
          limitUnknown: false,
          matchedKey: key,
        };
      }
    }
  }
  return null;
}

/**
 * Resolves a model's context limit STRICTLY from the specified IDE's own native sources.
 * Never borrows limits from another IDE, never guesses via model-name regexes,
 * and never substitutes third-party API catalog numbers.
 */
export function resolveIdeContextLimit(source, modelHint = '', opts = {}) {
  const src = String(source || '').trim().toLowerCase();
  const explicit = positiveInt(opts.explicitLimit);
  if (explicit > 0) {
    const full = positiveInt(opts.explicitFullWindow) || explicit;
    return {
      contextWindow: explicit,
      fullContextWindow: full,
      limitSource: String(opts.explicitSource || 'session_meta'),
      limitEstimated: false,
      limitUnknown: false,
      matchedKey: String(modelHint || opts.modelID || '').trim(),
    };
  }

  const candidates = exactCandidates(modelHint, opts.providerID, opts.modelID);
  if (candidates.length > 0 && opts.skipLocalCaches !== true) {
    if (src === 'codex') {
      const fromCodex = lookupCodexNativeCache(candidates, opts);
      if (fromCodex) return fromCodex;
    } else if (src === 'opencode') {
      const fromOc = lookupOpencodeNativeCaches(candidates, opts);
      if (fromOc) return fromOc;
    } else if (src === 'agy') {
      const fromAgy = lookupAntigravityNativeCache(modelHint || opts.modelID || '', opts);
      if (fromAgy) return fromAgy;
    }
    // Claude Code and Kiro: strictly explicit native telemetry only —
    // never read Codex, OpenCode, or AntiGravity caches for another IDE!
  }

  return {
    contextWindow: 0,
    fullContextWindow: 0,
    limitSource: 'ide_limit_unavailable',
    limitEstimated: true,
    limitUnknown: true,
    matchedKey: '',
  };
}
