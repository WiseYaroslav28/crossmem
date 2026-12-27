import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { IDE_APP_KEYS, IDE_IDS, normalizeIdeId } from './ide_registry.js';
import { loadConfig, loadProvidersSafe, patchAllIdeProfiles, patchConfig, patchIdeProfile, resolveEffectiveConfig, saveProviders } from './config.js';
import { getCustomProviderSettings, getPacificDateKey, getProviderStatus, maskApiKey, normalizeRoutingConfig, resolveTaskEngineChain } from './providers.js';
import { syncAllIdeHooksForProfile } from './profile_hooks.js';
import { getSetting, setSetting } from './settings_store.js';
import { getCachedUpdateState } from './updater.js';

export function hasCompactProvider(cfg, ps = getProviderStatus(cfg), cp = getCustomProviderSettings(cfg)) {
  const {chain, routing} = resolveTaskEngineChain(cfg, 'compact');
  if (routing.byTask.compact === 'off') return false;
  const pin = routing.connectionByTask.compact;
  if (pin && ['openai-compat','anthropic'].includes(routing.byTask.compact)) {
    return Boolean(cp?.connections?.some(c => c.id === pin && c.protocol === chain[0] && c.baseUrl &&
      (c.protocol === 'openai-compat' || c.hasKey || c.hasCustomHeaders)));
  }
  if (routing.byTask.compact === 'ollama') return Boolean(ps.ollamaUrl || cp?.ollamaUrl);
  if (chain.some(e => e.startsWith('cli:'))) return true;
  if (!chain.length) return false;
  switch (chain[0] || ps?.mode || 'off') {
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
      recordEnabled: profile.chronicle?.recordEnabled !== false && profile.modules?.projectMemoryEnabled !== false,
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
    'bookmarksEnabled', 'quotaEnabled', 'showLangPill', 'domTranslationEnabled', 'overlayEnabled', 'wizardCompleted', 'wizardDeferred',
    'welcomeDismissed', 'vectorAutoBootstrapOff', 'vectorUserToggled', 'codexTrustBannerDismissed']) {
    if (typeof input[key] === 'boolean') patch[key] = input[key];
  }
  if (typeof input.lastSeenWhatsNewVersion === 'string') patch.lastSeenWhatsNewVersion = input.lastSeenWhatsNewVersion.trim().slice(0, 24);
  if (['stable', 'beta'].includes(input.updateChannel)) patch.updateChannel = input.updateChannel;
  if (['default', 'wide', 'wider', 'full'].includes(input.chatWidth)) patch.chatWidth = input.chatWidth;
  if (['native', 'crossmem'].includes(input.panelTheme)) patch.panelTheme = input.panelTheme;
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
  for (const key of ['decisionGate', 'recordEnabled', 'twoPhase', 'realtimeStopHook', 'waitForFreshMemory', 'radarEnabled', 'autoSleepDeep']) {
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

export function listMaskedGeminiKeys(providersOverride = null) {
  const p = providersOverride || loadProvidersSafe();
  const keys = Array.isArray(p.geminiKeys) ? p.geminiKeys : [];
  const today = getPacificDateKey();
  return keys.map((k, idx) => ({
    id: String(k?.id || `k_${idx}`),
    label: String(k?.label || `Key #${idx + 1}`),
    masked: maskApiKey(k?.key),
    disabled: Boolean(k?.disabled),
    lastError: String(k?.lastError || ''),
    rpdUsed: k?.usageDay === today ? Number(k?.rpdUsed || 0) : 0,
    addedAt: Number(k?.addedAt || 0) || 0,
    source: String(k?.source || 'manual'),
  }));
}

/**
 * Single source of truth for adding, toggling, or removing BYOK Gemini keys across
 * WebUI, Codex, AntiGravity Features, and the AntiGravity zero-patch sidecar.
 * When adding a first key and the user has NOT explicitly locked on_demand mode,
 * immediately activates byok-gemini + every_turn auto-memory + decision rerank + hooks.
 */
export function manageGeminiKey(input = {}, opts = {}) {
  const action = String(input.action || '').trim().toLowerCase();
  const providers = loadProvidersSafe();
  if (!Array.isArray(providers.geminiKeys)) providers.geminiKeys = [];
  const host = String(opts.host || '').trim().toLowerCase();
  const target = profileTarget(input.targetIde, host);

  if (action === 'add') {
    const rawKey = String(input.keyValue ?? input.apiKey ?? '').trim();
    if (rawKey.length < 16) return { ok: false, statusCode: 400, error: 'Key looks too short.' };
    const label = String(input.label || `Key #${providers.geminiKeys.length + 1}`).trim().slice(0, 40);
    const clearKeyErrors = (keyObj) => {
      if (!keyObj || typeof keyObj !== 'object') return;
      keyObj.lastError = '';
      keyObj.cooldownUntil = 0;
      if (keyObj.models && typeof keyObj.models === 'object') {
        for (const mb of Object.values(keyObj.models)) {
          if (mb && typeof mb === 'object') {
            mb.lastError = '';
            mb.cooldownUntil = 0;
          }
        }
      }
    };
    const existing = providers.geminiKeys.find((k) => String(k?.key || '').trim() === rawKey);
    let keyId = existing ? String(existing.id || '') : '';
    if (!existing) {
      keyId = `k_${crypto.randomBytes(4).toString('hex')}`;
      providers.geminiKeys.push({
        id: keyId,
        label,
        key: rawKey,
        disabled: false,
        usageDay: getPacificDateKey(),
        rpdUsed: 0,
        addedAt: Date.now(),
        source: String(input.source || 'manual'),
      });
      saveProviders(providers);
    } else {
      const explicitLabel = String(input.label || '').trim().slice(0, 40);
      const hadModelErr = existing.models && typeof existing.models === 'object'
        && Object.values(existing.models).some((mb) => mb?.lastError || Number(mb?.cooldownUntil || 0) > 0);
      if (existing.disabled || existing.lastError || Number(existing.cooldownUntil || 0) > 0 || hadModelErr || (explicitLabel && explicitLabel !== existing.label)) {
        existing.disabled = false;
        clearKeyErrors(existing);
        if (explicitLabel) existing.label = explicitLabel;
        saveProviders(providers);
      }
    }

    const curCfg = loadConfig();
    const effCfg = target && target !== 'all' ? resolveEffectiveConfig(curCfg, target) : curCfg;
    const effCh = effCfg.chronicle || {};
    const hadAiBefore = String(effCh.provider || 'off') !== 'off' || Boolean(effCh.routing?.enabled);
    const shouldAutoEnableMemory = input.autoActivate !== false
      && !effCh.injectModeExplicit
      && (!effCh.injectMode || effCh.injectMode === 'on_demand');

    const chPatch = {};
    if (!hadAiBefore) {
      chPatch.provider = 'byok-gemini';
      chPatch.decisionGate = true;
      chPatch.recordEnabled = true;
    }
    if (shouldAutoEnableMemory) {
      chPatch.injectMode = 'every_turn';
      chPatch.recordEnabled = true;
      chPatch.decisionGate = true;
    }
    const searchPatch = {};
    if (!effCfg.search?.rerankEnabled && !hadAiBefore) {
      searchPatch.rerankEnabled = true;
      searchPatch.rerankEngine = 'decision';
    }
    const uiPatch = {};
    if (input.markWizardCompleted === true || (shouldAutoEnableMemory && input.markWizardCompleted !== false && input.fromWizard !== true)) {
      uiPatch.wizardCompleted = true;
      uiPatch.wizardDeferred = false;
      uiPatch.welcomeDismissed = true;
    }

    let savedCfg = curCfg;
    let autoActivated = false;
    let hookWarning = null;
    if (Object.keys(chPatch).length || Object.keys(searchPatch).length || Object.keys(uiPatch).length) {
      const cfgDelta = {
        ...(Object.keys(chPatch).length ? { chronicle: chPatch } : {}),
        ...(Object.keys(searchPatch).length ? { search: searchPatch } : {}),
        ...(Object.keys(uiPatch).length ? { ui: uiPatch } : {}),
      };
      if (target === 'all') {
        savedCfg = patchAllIdeProfiles(cfgDelta);
      } else if (target) {
        if (!hadAiBefore && String(curCfg.chronicle?.provider || 'off') === 'off') {
          patchConfig({ chronicle: { provider: 'byok-gemini', decisionGate: true } });
        }
        savedCfg = patchIdeProfile(target, cfgDelta);
      } else {
        savedCfg = patchConfig(cfgDelta);
      }
      autoActivated = Boolean(chPatch.injectMode === 'every_turn');
      if (autoActivated && opts.syncHooks !== false && !process.env.CROSSMEM_SKIP_HOOK_SYNC) {
        try {
          const fail = syncAllIdeHooksForProfile(savedCfg, target || 'all', chPatch);
          if (fail) hookWarning = fail.error || 'hooks-not-synced';
        } catch {}
      }
    }
    const latestCfg = target && target !== 'all' ? resolveEffectiveConfig(savedCfg, target) : savedCfg;
    return {
      ok: true,
      keyId,
      autoActivated,
      ...(hookWarning ? { hookWarning } : {}),
      keys: listMaskedGeminiKeys(providers),
      provider: getProviderStatus(latestCfg),
    };
  }

  if (action === 'remove' || action === 'delete') {
    const id = String(input.id || '').trim();
    providers.geminiKeys = providers.geminiKeys.filter((k) => String(k?.id) !== id);
    saveProviders(providers);
    return { ok: true, keys: listMaskedGeminiKeys(providers), provider: getProviderStatus(loadConfig()) };
  }

  if (action === 'toggle') {
    const id = String(input.id || '').trim();
    const hit = providers.geminiKeys.find((k) => String(k?.id) === id);
    if (!hit) return { ok: false, statusCode: 404, error: 'Key not found' };
    hit.disabled = !hit.disabled;
    if (!hit.disabled) {
      hit.lastError = '';
      hit.cooldownUntil = 0;
      if (hit.models && typeof hit.models === 'object') {
        for (const mb of Object.values(hit.models)) {
          if (mb && typeof mb === 'object') {
            mb.lastError = '';
            mb.cooldownUntil = 0;
          }
        }
      }
    }
    saveProviders(providers);
    return { ok: true, keys: listMaskedGeminiKeys(providers), provider: getProviderStatus(loadConfig()) };
  }

  if (action === 'enable-all') {
    let changed = false;
    for (const k of providers.geminiKeys) {
      if (!k || !String(k.key || '').trim()) continue;
      if (k.disabled || k.lastError || Number(k.cooldownUntil || 0) > 0) changed = true;
      k.disabled = false;
      k.lastError = '';
      k.cooldownUntil = 0;
      if (k.models && typeof k.models === 'object') {
        for (const mb of Object.values(k.models)) {
          if (mb && typeof mb === 'object') {
            if (mb.lastError || Number(mb.cooldownUntil || 0) > 0) changed = true;
            mb.lastError = '';
            mb.cooldownUntil = 0;
          }
        }
      }
    }
    if (changed) saveProviders(providers);
    return { ok: true, keys: listMaskedGeminiKeys(providers), provider: getProviderStatus(loadConfig()) };
  }

  return { ok: false, statusCode: 400, error: 'Unknown key action' };
}

/**
 * Single source of truth for onboarding / setupPending / welcomeDue flags across
 * AntiGravity Features bridge and CrossMem core.
 * Never prematurely clears setupPending just because a key exists if injectMode is still
 * on_demand or hooks are missing, and clears it immediately once autoMemoryActive is true.
 */
export function computeOnboardingState({
  cfg = null,
  rawCfg = null,
  hostSource = 'agy',
  providerSettings = null,
  recordingProfiles = null,
  hookStatus = null,
} = {}) {
  const ide = normalizeIdeId(hostSource) || '';
  const baseRaw = rawCfg || loadConfig();
  const effCfg = cfg || (ide ? resolveEffectiveConfig(baseRaw, ide) : baseRaw);
  const ui = effCfg?.ui || {};
  const profUi = (ide && baseRaw?.profiles?.[ide]?.ui) ? baseRaw.profiles[ide].ui : {};
  const modules = effCfg?.modules || {};
  const ch = effCfg?.chronicle || {};

  const overlayDisabled = (profUi.overlayEnabled ?? ui.overlayEnabled) === false;
  const memoryHiddenOrOff = overlayDisabled
    || (profUi.showMemoryButton ?? ui.showMemoryButton) === false
    || modules.projectMemoryEnabled === false;

  const cliActiveCount = Array.isArray(ch.routing?.cliEnabled)
    ? ch.routing.cliEnabled.length
    : (Array.isArray(providerSettings?.routing?.cliEnabled) ? providerSettings.routing.cliEnabled.length : 0);
  const rec = ide ? recordingProfiles?.[ide] : null;
  const hasConfiguredAi = Boolean(
    rec?.engine
    || providerSettings?.hasAnyConfiguredProvider
    || (ch.provider && ch.provider !== 'off')
    || cliActiveCount > 0
  );

  const injectMode = String(ch.injectMode || 'on_demand');
  const recordEnabled = ch.recordEnabled !== false && rec?.recordEnabled !== false;
  const sourceEnabled = rec?.sourceEnabled !== false;
  const hooksHealthy = !hookStatus || (
    hookStatus.injectEnabled !== false
    && hookStatus.hasStop !== false
    && !hookStatus.needsMigration
  );
  const autoMemoryActive = Boolean(
    hasConfiguredAi
    && recordEnabled
    && sourceEnabled
    && injectMode !== 'on_demand'
    && hooksHealthy
  );

  const wizardCompleted = Boolean(profUi.wizardCompleted ?? ui.wizardCompleted);
  const wizardDeferred = Boolean(profUi.wizardDeferred ?? ui.wizardDeferred);
  const welcomeDismissed = Boolean(profUi.welcomeDismissed ?? ui.welcomeDismissed);

  if (memoryHiddenOrOff) {
    return {
      setupPending: false,
      welcomeDue: false,
      hasConfiguredAi,
      autoMemoryActive,
      wizardCompleted,
    };
  }

  let setupPending = false;
  if (wizardCompleted) {
    setupPending = injectMode !== 'on_demand' && !autoMemoryActive;
  } else {
    setupPending = !autoMemoryActive;
  }

  const welcomeDue = Boolean(
    setupPending
    && !wizardCompleted
    && !wizardDeferred
    && !welcomeDismissed
  );

  return {
    setupPending,
    welcomeDue,
    hasConfiguredAi,
    autoMemoryActive,
    wizardCompleted,
  };
}
