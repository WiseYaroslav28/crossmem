import {
  compileCompactInstructions, extractSmartCompactPlan, formatAgySlashCompact, prepareCompactDigest,
} from './compact.js';
import { resolveEffectiveConfig } from './config.js';
import { normalizeIdeId } from './ide_registry.js';
import { sessionSource } from './session_api.js';
import { runCompactJob } from './compact_jobs.js';
import { resolveUiLang, uiT } from './ui_i18n.js';

export const UI_FEATURES = Object.freeze({ compactApi: 1 });

// The lower-level extractor is also used by offline/indexing jobs. Interactive
// clients must explicitly opt into additional provider calls for media or triage.
export function compactOptions(input = {}) {
  const sessionUid = String(input.sessionUid || '').trim();
  const limit = Number(input.mediaEnrichLimit ?? 6);
  return {
    sessionUid,
    hostSource: normalizeIdeId(input.hostSource || input.source) || sessionSource(sessionUid),
    workspace: String(input.workspace || input.projectKey || '').trim(),
    lang: resolveUiLang(input.lang, 'en'),
    model: typeof input.model === 'string' ? input.model.trim().slice(0, 120) : undefined,
    allowFallback: input.allowFallback !== false,
    fullSession: input.fullSession === true,
    useAi: input.useAi !== false,
    forceRefresh: (input.forceRefresh ?? input.force) === true,
    useCache: input.useCache !== false,
    autoDescribeMedia: input.autoDescribeMedia === true,
    mediaEnrichLimit: Number.isFinite(limit) ? Math.max(0, Math.min(48, Math.trunc(limit))) : 6,
    useDecisionTriage: input.useDecisionTriage === true,
    overrides: input.overrides || {},
  };
}

export function compileCompact({ plan, overrides } = {}) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return { ok: false, error: 'plan object is required' };
  try {
    const result = compileCompactInstructions(plan, overrides || {});
    return { ok: true, ...result, compiled: result.compactPrompt };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function offlinePlan(db, cfg, options) {
  const digest = prepareCompactDigest(db, cfg, options);
  if (!digest.ok) return digest;
  const { keepFull, briefAnchors } = digest.buckets;
  const theses = [];
  const add = (item, title, detail, mode, reasonKey) => {
    const text = String(detail || title || '').trim();
    if (!text) return;
    theses.push({
      id: 't' + (theses.length + 1), tag: 'note', title: String(title || text),
      text, detail: text, briefLine: text.slice(0, 200), recommendedMode: mode,
      reason: reasonKey ? uiT(options.lang, reasonKey) : '',
      recommendationMeta: { source: 'offline', modelMode: mode },
      ...(item.topicId && { sourceTopicId: item.topicId }),
      origTokens: Number(item.estTokens || item.origTokens || 0),
      turnRefs: item.turnIndex == null ? [] : [item.turnIndex],
    });
  };
  for (const c of keepFull.cards) add(c, c.title || c.topicId, c.layer2Summary || c.summary, 'keep', 'scOfflineCardActive');
  for (const d of keepFull.openDefects) add(d, d.title, d.description, 'keep', 'scOfflineCardActive');
  for (const t of keepFull.recentTurns.slice(-8)) add(t, '#' + t.turnIndex + ' (' + t.role + ')', t.text, 'keep', 'scOfflineRecentReason');
  for (const c of briefAnchors.cards) add(c, c.title || c.topicId, c.oneLiner || c.title, 'brief', 'scOfflineCardOpen');
  for (const t of briefAnchors.turns.slice(0, 8)) add(t, '#' + t.turnIndex, t.preview, 'brief', 'scOfflineChunkReason');
  const plan = {
    ok: true, mode: 'offline', usedLlm: false, sessionSource: digest.handoffDraft.source || options.hostSource,
    scopeSessionUid: digest.handoffDraft.scopeSessionUid,
    chronicleSnapshot: { nextSteps: digest.handoffDraft.nextSteps, linkedFiles: digest.handoffDraft.linkedFiles },
    sessionUid: digest.sessionUid, projectKey: digest.projectKey, theses, mediaItems: [],
    window: { totalOrigTokens: digest.stats.estimatedCurrentTokens, totalSessionTurns: digest.stats.totalTurns },
  };
  const compiled = compileCompact({ plan, overrides: options.overrides });
  if (!compiled.ok) return compiled;
  if (Object.keys(options.overrides).length) return { ...plan, ...compiled };
  // Preserve the original deterministic offline digest, including its archive links.
  return {
    ...plan, ...compiled, compiled: digest.compactPrompt, compactPrompt: digest.compactPrompt,
    rendered: digest.rendered, approxTokens: digest.approxTokens,
    agyCompactPrompt: formatAgySlashCompact(digest.compactPrompt),
    stats: { ...digest.stats, totalOrigTokens: digest.stats.estimatedCurrentTokens,
      afterTokens: digest.stats.estimatedAfterCompactTokens, savedTokens: digest.stats.estimatedSavedTokens },
  };
}

/** Shared API for the IDE bridge, MCP Apps, sidecar, HUD and HTTP clients. */
export async function analyzeCompact(db, cfg, input = {}, { fetchImpl, providersOverride, previewUrl, onProgress } = {}) {
  const options = compactOptions(input);
  const { sessionUid, hostSource, lang } = options;
  const source = sessionSource(sessionUid);
  if (input.isNewEmptyChat || (!sessionUid && !options.workspace)
      || (hostSource && source && source !== hostSource) || /client-new-thread/i.test(sessionUid)) {
    return { ok: false, isEmptyChat: true, error: uiT(lang, 'errEmptyActiveChat') };
  }
  // Never let a request supply provider credentials or executable transport options.
  try {
    const effective = hostSource ? resolveEffectiveConfig(cfg, hostSource) : cfg;
    const effectiveUseAi = Boolean(options.useAi && effective?.modules?.smartCompactEnabled !== false);
    const base = effectiveUseAi
      ? await runCompactJob(db, effective, options, { fetchImpl, providersOverride, onProgress },
          report => extractSmartCompactPlan(db, effective, { ...options, fetchImpl, providersOverride, onProgress: report }))
      : offlinePlan(db, effective, options);
    const plan = { ...base };
    if (!plan.ok) {
      return { ...plan, ok: false, error: plan.error || plan.providerErrorDetail || plan.providerError || 'Smart /compact failed' };
    }
    if (previewUrl && Array.isArray(plan.mediaItems)) {
      plan.mediaItems = plan.mediaItems.map(item => ({ ...item, previewUrl: previewUrl(item) }));
    }
    const theses = (plan.theses || []).map((t, i) => ({
      ...t, id: String(t.id || 't' + (i + 1)), tag: t.tag || 'note', recommendedMode: t.recommendedMode || 'brief',
      title: t.title || t.briefLine || t.detail || '', detail: t.detail || t.briefLine || t.title || '',
      briefLine: t.briefLine || t.title || '', text: t.detail || t.briefLine || t.title || '',
      origTokens: Number(t.origTokens || 0), keepTokens: Number(t.keepTokens || 0), briefTokens: Number(t.briefTokens || 0),
    }));
    const model = plan.modelLabel || plan.modelUsed || plan.engine || '';
    const stats = plan.stats || {};
    return {
      ...plan, plan, theses, mode: effectiveUseAi ? (plan.usedLlm ? 'ai' : 'no_ai') : 'offline',
      providerMode: plan.providerMode || effective?.chronicle?.provider || 'off', providerError: plan.providerError || '',
      modelUsed: plan.modelUsed || plan.engine || '', modelLabel: model, summaryHeadline: plan.headline || '',
      beforeTokens: Number(stats.totalOrigTokens ?? plan.window?.totalOrigTokens ?? plan.window?.windowTextTokens ?? 0),
      afterTokens: Number(stats.afterTokens || 0), savedPct: Number(stats.savedPct || 0),
      compiled: String(plan.compactPrompt || plan.rendered || ''),
      summaryLine: plan.usedLlm ? `AI (${model || 'auto'}) · ${theses.length} theses`
        : effectiveUseAi ? 'Local telemetry only (connect AI or CLI)' : `Offline · ${theses.length} key items`,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
