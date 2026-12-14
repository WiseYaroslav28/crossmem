import { IDE_IDS, normalizeIdeId } from './ide_registry.js';
import { configureDesktopApps, syncAllIdeHooks } from './setup.js';

// The profile has already been saved. Surface partial failures to every UI so
// a missing/skipped hook cannot be acknowledged as a successful activation.
export function syncAllIdeHooksForProfile(cfg, target, delta) {
  if (delta?.injectMode === undefined && delta?.recordEnabled === undefined) return null;
  const all = !target || target === 'all';
  if (!all && !IDE_IDS.includes(target)) return { ok: false, error: 'Unknown target IDE' };
  const failed = { ok: false, configSaved: true, activeProfile: target, error: 'hooks-not-synced' };
  try {
    const result = syncAllIdeHooks(cfg.chronicle?.injectMode || 'on_demand', {
      cfg, targets: all ? 'all' : target, onlyDetected: all,
      usePerIdeConfig: true, createIfMissing: !all && target === 'kiro',
    });
    const failures = [];
    for (const ide of all ? IDE_IDS : [target]) {
      const entry = result.results?.[ide];
      if (all && entry?.ok && entry.skipped && ['not-detected', 'desktop-only', 'beta-opt-in'].includes(entry.reason)) continue;
      if (!entry?.ok || entry.skipped) failures.push({ ide, reason: entry?.reason || 'hooks-not-synced' });
    }
    if (failures.length) return { ...failed, error: failures[0].ide + '-hooks-not-synced', failures };
    return result.ok ? null : failed;
  } catch {
    return failed;
  }
}

// setup may return a successful envelope while the selected MCP entry or
// a nested hook failed. Keep existing result details for the diagnostics UI.
export function setupProfileApps(options) {
  let result;
  try {
    result = configureDesktopApps(options);
  } catch {
    return { ok: false, error: 'ide-setup-failed' };
  }
  if (!result.ok) return result;
  for (const target of options.targets || []) {
    const ide = normalizeIdeId(target);
    const app = result.results?.[ide === 'agy' ? 'antigravity' : ide];
    // Legacy patchers return {path, changed} without an explicit ok flag.
    if (!app || app.ok === false || app.skipped || app.codeMcp?.ok === false || app.desktop?.ok === false) {
      return { ...result, ok: false, error: (ide || 'ide') + '-mcp-not-configured' };
    }
    if (app.hooks && (!app.hooks.ok || app.hooks.skipped)) {
      return { ...result, ok: false, error: ide + '-hooks-not-synced' };
    }
  }
  return result;
}
