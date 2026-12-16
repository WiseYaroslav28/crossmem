// Deterministic, local hints. No model invocation, excluded messages or extra transcript copies.
const signals = {
  rule: /(?:запре[тщ]|нельзя|не\s+(?:удал|передав|публиков|выгруж)|обязател|только после|must\b|never\b|prohibit|do not\b|only after)/iu,
  correction: /(?:вместо|замен[ия]|отмен|отказал|отклон|передум|поправк|исправля|устарел|было.{0,80}(?:стало|теперь)|instead|replac|supersed|reject|revert|no longer|changed? from)/iu,
  pending: /(?:не (?:утверд|соглас|реш|запус|подтвер)|пока не|жд[её]м|предла[гж]|обсуждал|осталось|TODO\b|pending|propos|unconfirmed|not (?:yet |approved|confirmed)|awaiting)/iu,
  exception: /(?:исключени|за исключением|кроме|даже (?:по|после)|except\b|unless\b|even after)/iu,
  extra: /(?:отдельн|другая тем|кроме того|также|а ещё|ещ[её] (?:од|по)|не связан|отдельно|separately|unrelated|in addition|another topic)/iu,
};
export function classifyMemoryInput(text) {
  const source = String(text || '');
  const tags = Object.fromEntries(Object.entries(signals).map(([key,re]) => [key, re.test(source)]));
  const sections = source.match(/^[ \t]*(?:#{1,4}\s|[-*•]\s|\d+[.)]\s)/gm)?.length || 0;
  const multiTopic = tags.extra || sections > 1 || source.length > 3000 ||
    (tags.pending && tags.rule) || (source.match(/\n\s*\n/g)?.length || 0) >= 3;
  return { ...tags, multiTopic, conflict: tags.correction || (tags.exception && (tags.rule || tags.pending)) };
}

export function memoryGuide(text) {
  const h = classifyMemoryInput(text);
  const guide = ['Group evidence by subject + action + scope. Link each change to its own source message.'];
  if (h.multiTopic) guide.push('Separate independent decisions. Avoid repeating facts across topics.');
  if (h.rule || h.exception) guide.push('Preserve constraints, conditions and exceptions together with their objects.');
  if (h.conflict) guide.push('Track old, current and rejected values separately. Supersede only matching scopes.');
  if (h.pending) guide.push('A proposal or pending approval is not a completed action.');
  return guide.join(' ');
}

// Only calibrate the automatic recommendation. A manual selection stays authoritative.
export function evaluateCompactModeProtection(thesis, proposed) {
  if (thesis.superseded || thesis.tag === 'dead_end') return { mode: proposed, guard: '' };
  if (['rule', 'active', 'todo'].includes(thesis.tag)) {
    return { mode: 'keep', guard: proposed === 'keep' ? '' : `tag_${thesis.tag}` };
  }
  const hints = classifyMemoryInput(thesis.detail);
  if (hints.rule || hints.exception) {
    return { mode: 'keep', guard: proposed === 'keep' ? '' : (hints.rule ? 'text_rule' : 'text_exception') };
  }
  if (proposed === 'drop' && (thesis.tag === 'decision' || hints.pending)) {
    return { mode: 'brief', guard: thesis.tag === 'decision' ? 'tag_decision' : 'text_pending' };
  }
  return { mode: proposed, guard: '' };
}

export function protectCompactMode(thesis, proposed) {
  return evaluateCompactModeProtection(thesis, proposed).mode;
}

export function memoryEffort(task, hints = {}) {
  if (task === 'compact:archive') return hints.conflict ? 'high' : 'medium';
  if (task === 'compact:window' || task === 'compact') return hints.multiPart ? 'low' : 'medium';
  if (task === 'chronicle:review') return hints.conflict ? 'high' : 'medium';
  if (/^chronicle:(?:decompose|pack_l3|sync|bg-seed)$/.test(task) || /^history/.test(task)) {
    return hints.conflict || hints.multiTopic ? 'medium' : 'low';
  }
  return '';
}

export function selectMemoryModel(routing, runner, task, opts = {}) {
  const explicit = opts.cliModel || (opts.model && opts.model !== 'auto' ? opts.model : '');
  const configured = routing.cliModels[runner] || '';
  const fixed = { model: String(explicit || configured).trim() };
  if (explicit || !routing.adaptive || opts.reasoningEffort) return fixed;
  const level = memoryEffort(task, opts.memoryHints);
  if (!level) return fixed;
  if (runner === 'codex') return { model: configured, reasoningEffort: level };
  if (runner !== 'agy') return fixed;
  // Never switch a subscription / family without an explicit preference, and never downgrade a user-chosen tier.
  if (task === 'chronicle:review' && routing.reviewModel) return { model: routing.reviewModel };
  const agyMatch = /^(gemini-4-(?:neon|hydrogen|carbon))-(low|medium)$/.exec(configured);
  if (!agyMatch) return fixed;
  const [, family, baseLevel] = agyMatch;
  const rank = { low: 1, medium: 2, high: 3 };
  if ((rank[level] || 0) <= (rank[baseLevel] || 0)) return fixed;
  return { model: `${family}-${level}` };
}

// Role pins, private routes and explicit provider order are boundaries.
// Load balancing stays within the enabled CLI group before any API fallback.
export function orderAvailableEngines(chain, routing, role, workload, installed) {
  if (!routing.adaptive || routing.byTask[role] || !chain[0]?.startsWith('cli:')) return chain;
  let end = 0;
  while (chain[end]?.startsWith('cli:')) end++;
  const rank = item => {
    const id = item.slice(4);
    if (installed[id]?.installed === false) return 2;
    const slot = workload[id];
    return slot && (slot.queued > 0 || slot.active >= (slot.capacity || 1)) ? 1 : 0;
  };
  return chain.slice(0, end).sort((a,b) => rank(a) - rank(b)).concat(chain.slice(end));
}

export function warmRunners(configs) {
  const result = new Set();
  for (const cfg of configs) {
    const ch = cfg?.chronicle || {};
    const rt = ch.routing || {};
    if (rt.keepWarm === false) continue;
    const engines = [ch.provider, ...(rt.priority || []), ...Object.values(rt.byTask || {}),
      ...(rt.cliEnabled || []).map(id => 'cli:' + id)];
    for (const engine of engines) if (engine === 'cli:agy' || engine === 'cli:codex') result.add(engine.slice(4));
  }
  return [...result];
}
