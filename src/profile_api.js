import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IDE_APP_KEYS, IDE_IDS, normalizeIdeId } from './ide_registry.js';
import { loadConfig, patchAllIdeProfiles, patchConfig, patchIdeProfile, resolveEffectiveConfig } from './config.js';
import { getCustomProviderSettings, getProviderStatus, normalizeRoutingConfig, resolveTaskEngineChain } from './providers.js';
import { getSetting, setSetting } from './settings_store.js';
import { getCachedUpdateState } from './updater.js';

export function hasCompactProvider(cfg, ps = getProviderStatus(cfg), cp = getCustomProviderSettings(cfg)) {
  const {chain, routing} = resolveTaskEngineChain(cfg, 'compact');
  const pin = routing.connectionByTask.compact;
  if (pin && ['openai-compat','anthropic'].includes(routing.byTask.compact)) {
    return Boolean(cp?.connections?.some(c => c.id === pin && c.protocol === chain[0] && c.baseUrl &&
      (c.protocol === 'openai-compat' || c.hasKey || c.hasCustomHeaders)));
  }
  if (routing.byTask.compact === 'ollama') return Boolean(ps.ollamaUrl || cp?.ollamaUrl);
  if (chain.some(e => e.startsWith('cli:'))) return true;
  switch (ps?.mode || 'off') {
    case 'off': return false;
    case 'byok-gemini': return Number(ps.geminiKeyCount || 0) > 0;
    case 'ollama': return Boolean(ps.ollamaUrl || cp?.ollamaUrl);
    case 'anthropic': return Boolean(cp?.hasAnthropicKey || cp?.hasApiKey || process.env.ANTHROPIC_API_KEY);
    case 'openai-compat':
    case 'openrouter': return Boolean(ps.hasOpenAiCompat || cp?.openaiBaseUrl || cp?.hasOpenaiKey || cp?.hasApiKey);
    default: return true;
  }
}

// Return only the configured route, never secrets or a claim of live delivery.
// Resolve the destination profile from the global config, even in a wizard
// opened in a different host. No model calls during overview refresh.
export function getRecordingProfiles(cfg = loadConfig(), status = getProviderStatus(cfg), custom = getCustomProviderSettings(cfg)) {
  return Object.fromEntries(IDE_IDS.map(id => {
    const profile = resolveEffectiveConfig(cfg, id);
    const { chain, routing } = resolveTaskEngineChain(profile, 'chronicle');
    const cli = name => Boolean(status.cliTools?.[name]?.installed);
    const pin = routing.connectionByTask.chronicle;
    const conn = custom.connections?.find(c => c.id === (pin || profile.chronicle?.activeConnectionId));
    const engine = chain.find(name => {
      if (pin && ['openai-compat','anthropic'].includes(name) && conn?.protocol !== name) return false;
      if (name.startsWith('cli:')) return cli(name.slice(4));
      if (name === 'native-light') return cli(custom.nativeLightRunner || 'agy');
      if (name === 'byok-gemini') return status.geminiKeyCount > 0;
      if (name === 'openrouter') return custom.openrouterHasKey;
      if (name === 'anthropic') return custom.anthropicHasKey || (conn?.protocol === name && (conn.hasKey || conn.hasCustomHeaders));
      if (name === 'openai-compat') return custom.openaiBaseUrl || custom.openaiHasKey || (conn?.protocol === name && conn.baseUrl);
      return name === 'ollama';
    }) || '';
    return [id, {
      engine,
      recordEnabled: profile.chronicle?.recordEnabled !== false,
      sourceEnabled: !Array.isArray(profile.enabledSources) || profile.enabledSources.includes(id),
    }];
  }));
}

export function profileTarget(value, fallback = '') {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'all') return raw;
  return normalizeIdeId(raw || fallback);
}

export function uiProfilePatch(input = {}) {
  const patch = {};
  const lang = input.uiLang || input.lang;
  if (['start', 'connect_auto', 'connect_manual', 'verify_auto', 'verify_manual'].includes(input.wizardResume)) {
    patch.wizardResume = input.wizardResume;
  }
  if (typeof lang === 'string' && lang.trim()) patch.lang = lang.trim().slice(0, 12);
  for (const key of ['starPromptDone', 'autoUpdate', 'ctxEnabled', 'ctxTopbarIndicator', 'ctxAutoAlert',
    'showSearchButton', 'showMemoryButton', 'showBookmarksButton', 'showContextButton',
    'bookmarksEnabled', 'quotaEnabled', 'showLangPill', 'overlayEnabled', 'wizardCompleted', 'wizardDeferred',
    'welcomeDismissed', 'vectorAutoBootstrapOff', 'vectorUserToggled', 'codexTrustBannerDismissed']) {
    if (typeof input[key] === 'boolean') patch[key] = input[key];
  }
  if (typeof input.lastSeenWhatsNewVersion === 'string') patch.lastSeenWhatsNewVersion = input.lastSeenWhatsNewVersion.trim().slice(0, 24);
  if (['stable', 'beta'].includes(input.updateChannel)) patch.updateChannel = input.updateChannel;
  if (['default', 'wide', 'wider', 'full'].includes(input.chatWidth)) patch.chatWidth = input.chatWidth;
  if (Number.isFinite(Number(input.ctxAlertThreshold))) {
    patch.ctxAlertThreshold = Math.max(50, Math.min(95, Math.round(Number(input.ctxAlertThreshold) / 5) * 5));
  }
  if (Array.isArray(input.dismissedIdePrompts)) {
    patch.dismissedIdePrompts = [...new Set(input.dismissedIdePrompts
      .map(s => String(s || '').trim().toLowerCase()).filter(s => IDE_APP_KEYS.includes(s)))];
  }
  return patch;
}

export function saveUiProfile(input = {}, host = '') {
  const target = profileTarget(input.targetIde, host);
  if (input.targetIde && !target) return { ok: false, error: 'Unknown target IDE' };
  const patch = { ui: uiProfilePatch(input) };
  const saved = target === 'all' ? patchAllIdeProfiles(patch) : target ? patchIdeProfile(target, patch) : patchConfig(patch);
  if (typeof patch.ui.starPromptDone === 'boolean') {
    const doneVal = patch.ui.starPromptDone;
    if (target !== 'all') {
      try { patchAllIdeProfiles({ ui: { starPromptDone: doneVal } }); } catch {}
    }
    try {
      setSetting(undefined, 'global', 'star_prompt_done', doneVal);
      if (doneVal) {
        const agyTk = getSetting(undefined, 'ide:antigravity', 'toolkitSettings', null);
        if (agyTk && typeof agyTk === 'object' && agyTk.starPromptDone !== true) {
          setSetting(undefined, 'ide:antigravity', 'toolkitSettings', { ...agyTk, starPromptDone: true });
        }
      }
    } catch {}
    const inIsolatedOrTest = Boolean(
      process.env.CROSSMEM_HOME
      || process.env.NODE_TEST_CONTEXT
      || process.argv.includes('--test')
      || process.execArgv.includes('--test')
    );
    if (doneVal && !inIsolatedOrTest) {
      try {
        const agySettingsPath = path.join(os.homedir(), '.antigravity-features-v2', 'settings.json');
        if (fs.existsSync(agySettingsPath)) {
          const parsed = JSON.parse(fs.readFileSync(agySettingsPath, 'utf8'));
          if (parsed && typeof parsed === 'object' && parsed.toolkitSettings?.starPromptDone !== true) {
            parsed.toolkitSettings = { ...(parsed.toolkitSettings || {}), starPromptDone: true };
            const tmp = `${agySettingsPath}.cm-${process.pid}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
            try { fs.renameSync(tmp, agySettingsPath); } catch {
              fs.writeFileSync(agySettingsPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
              try { fs.unlinkSync(tmp); } catch {}
            }
          }
        }
      } catch {}
    }
  }
  return { ok: true, uiPrefs: saved.ui, updateState: getCachedUpdateState(saved), targetIde: target || 'global', activeProfile: target };
}

// Merge routing against the destination profile, even when an IDE edits a
// different profile in the wizard. Preserve an explicit on-demand selection.
export function chronicleProfilePatch(input = {}, previous = {}) {
  const patch = {};
  for (const key of ['decisionGate', 'recordEnabled', 'twoPhase', 'realtimeStopHook', 'waitForFreshMemory', 'radarEnabled']) {
    if (typeof input[key] === 'boolean') patch[key] = input[key];
  }
  if (['off', 'byok-gemini', 'native-light', 'openai-compat', 'anthropic', 'ollama', 'openrouter',
    'cli:agy', 'cli:codex', 'cli:gemini', 'cli:claude'].includes(input.provider)) patch.provider = input.provider;
  if (typeof input.model === 'string') patch.model = input.model.trim().slice(0, 120);
  if (typeof input.activeConnectionId === 'string') patch.activeConnectionId = input.activeConnectionId.trim();
  if (Number.isFinite(Number(input.decisionCap)) && Number(input.decisionCap) >= 1000) patch.decisionCap = Math.trunc(Number(input.decisionCap));
  if (['failover', 'round-robin'].includes(input.keyRotation)) patch.keyRotation = input.keyRotation;
  if (input.routing && typeof input.routing === 'object' && !Array.isArray(input.routing)) {
    const prevR = normalizeRoutingConfig(previous.routing);
    patch.routing = normalizeRoutingConfig({
      ...prevR,
      ...input.routing,
      cliModels: { ...prevR.cliModels, ...(input.routing.cliModels || {}) },
      byTask: { ...prevR.byTask, ...(input.routing.byTask || {}) },
      connectionByTask: { ...(prevR.connectionByTask || {}), ...(input.routing.connectionByTask || {}) },
    });
  }
  if (['on_demand', 'session_start', 'every_turn'].includes(input.injectMode)) {
    patch.injectMode = input.injectMode;
    patch.injectModeExplicit = true;
  }
  return patch;
}
