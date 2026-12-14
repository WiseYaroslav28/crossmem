import { createStatementFilter } from './card_content.js';

// The model resolves references within each prompt page. This second pass
// resolves duplicate subjects across pages, before the write transaction.
const words = value => String(value || '').toLowerCase().normalize('NFKC')
  .match(/[\p{L}\p{N}]+/gu) || [];
const ignored = new Set('the and of to for in all supported supporting по и с в у по для всех все всего каждой поддерживаемых'.split(' '));
const aliases = new Map([
  ['ide', 'environment'], ['ides', 'environment'], ['сред', 'environment'], ['средах', 'environment'],
  ['среды', 'environment'], ['среду', 'environment'], ['environments', 'environment'],
  ['единая', 'shared'], ['единой', 'shared'], ['единый', 'shared'], ['общая', 'shared'],
  ['общий', 'shared'], ['unified', 'shared'], ['common', 'shared'],
  ['решения', 'решение'], ['интеграции', 'интеграция'], ['логика', 'logic'], ['логики', 'logic'],
]);
function concepts(text) {
  const tokens = words(text.replace(/\b(?:business)[ -]logic\b/giu, 'logic').replace(/бизнес[ -]логик/giu, 'логик'));
  return new Set(tokens.filter(w => !ignored.has(w)).map(w => aliases.get(w) || w));
}

export function equivalentSubject(a, b) {
  if (!a || !b) return false;
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  if (/(?:→|->|←|<-)/u.test(a + b)) return false;
  const x = concepts(a), y = concepts(b);
  return x.size >= 3 && x.size === y.size && [...x].every(w => y.has(w));
}

const neutralModule = s => /^(general|misc)$/i.test(s) ? '' : String(s || '').trim().toLowerCase();
const movable = new Set(['foreground_active','parked_needs_return','active_defect_subtask']);
const negative = /(?:^|[^\p{L}])(?:не|нет|без|нельзя|not|no|never|without|запрет\p{L}*|запрещ\p{L}*|forbid\p{L}*|выключ\p{L}*|отключ\p{L}*|disabled?|deny|denied|disallow|blocked|prohibited|remove|delete|logout|signout|удалить|скрыть)(?!\p{L})/iu;
const termList = str => words(str).filter(w => !ignored.has(w) && w.length >= 4)
  .map(w => aliases.get(w) || (w.length >= 7 ? w.replace(/(?:иями|ями|ами|ого|ему|ому|ыми|ой|ая|ых|ую|ий|ов|ам|ах|ом|ем|ии|ие|ы|а|у|я|е|о|и|ь)$/u, '') : w));
const numbers = str => String(str).replace(/(\d)[ \u00a0\u202f](?=\d{3}(?:\D|$))/gu, '$1')
  .match(/\d+(?:[.,]\d+)*/gu) || [];
const overlap = (a,b) => {
  let n = 0;
  for (const value of a) if (b.has(value)) n++;
  return n;
};
const factText = f => typeof f === 'string' ? f :
  f?.fact_text_ru || f?.fact_text || f?.text || f?.fact || f?.new_text || f?.content || '';

// Local corroboration for differently worded reports. An independent heading,
// a shared subject and multiple fact-level matches are required to cross a
// module boundary. Never treat a shared source turn alone as proof.
const component = /^(?:codex|antigravity|kiro|opencode|claude|windows|linux|macos|sqlite|postgres(?:ql)?|redis|mysql)$/iu;
const operators = /^(?:allow(?:ed)?|enabled?|required|permit(?:ted)?|forbidden|разреш\p{L}*|обязател\p{L}*|включ\p{L}*)$/iu;
function evidence(card,includeDetail = false) {
  const tokens = new Set(), phrases = new Set(), figures = new Set(), facts = [];
  const operations = (card.factOperations || []).filter(f => !/^(?:DELETE|REMOVE|RETRACT)/iu.test(f?.op || f?.action || ''));
  const body = [card.layer2Summary,...new Set([...(card.canonFacts || []), ...operations].map(factText))];
  if (includeDetail && card.fullDetail) body.push(...String(card.fullDetail).split(/\n+|(?<=[.!?])\s+/u));
  for (const [index,text] of body.entries()) {
    if (!text) continue;
    const seq = termList(text);
    seq.forEach((word,i) => {
      tokens.add(word);
      if (i) phrases.add(seq[i-1] + ' ' + word);
    });
    const nums = numbers(text);
    nums.forEach(n => figures.add(n));
    // Short identifiers like TTL and units must survive a polarity/quantity
    // comparison even though they are not useful as fuzzy matching tokens.
    const terms = words(String(text).replace(/\d+(?:[.,]\d+)*/gu,' '))
      .filter(w => !ignored.has(w) && !negative.test(w) && !operators.test(w));
    const claim = terms.join(' ');
    const slot = terms.map(w=>component.test(w) ? '*' : w).join(' ');
    const assignment = String(text).trim().toLowerCase().match(/^([\p{L}_][\p{L}\p{N}_.-]*)\s*=\s*([\p{L}\p{N}_.-]+)$/u);
    facts.push({ summary:index===0, words:new Set(seq), claim, slot, assignment,
      numbers:nums.join(','), negative:negative.test(text) });
  }
  return { tokens, phrases, figures, facts };
}

export function incompatibleTitles(left, right) {
  const titles = [left,right].map(str => words(str).filter(w=>component.test(w)).sort().join(','));
  return negative.test(left) !== negative.test(right) ||
    numbers(left).join(',') !== numbers(right).join(',') ||
    (titles[0] && titles[1] && titles[0] !== titles[1]) ||
    (/(?:→|->|←|<-)/u.test(left + right) && !equivalentSubject(left,right));
}

function excludedPair(a,b) {
  const left = a.title || '', right = b.title || '';
  if (!left || !right || incompatibleTitles(left,right)) return true;
  // An identical issue title is not enough to identify its chosen solution.
  // Prose-only decisions with no named choice need explicit routing by ID.
  if (a.kind === 'decision' || a.adoptedBranch?.title || b.adoptedBranch?.title) {
    if (!equivalentSubject(a.adoptedBranch?.title, b.adoptedBranch?.title)) return true;
  }
  if (a.workspace !== b.workspace || (a.scopeSessionUid || '') !== (b.scopeSessionUid || '') ||
      a.kind !== b.kind || a.kind === 'handoff' || a.pinned || b.pinned || a.manual || b.manual) return true;
  if (a.epistemicStatus && b.epistemicStatus && a.epistemicStatus !== b.epistemicStatus) return true;
  if (a.parentTopicId && b.parentTopicId && a.parentTopicId !== b.parentTopicId) return true;
  if (a.state && b.state && a.state !== b.state && !(movable.has(a.state) && movable.has(b.state))) return true;
  return false;
}

function contradictory(x,y,kind,strict = false) {
  for (const a of x.facts) for (const b of y.facts) {
    if (a.assignment && b.assignment && a.assignment[1] === b.assignment[1] && a.assignment[2] !== b.assignment[2]) return true;
    if (a.slot.includes('*') && a.slot === b.slot && a.claim !== b.claim) return true;
    if (a.negative === b.negative && (!a.numbers || !b.numbers || a.numbers === b.numbers)) continue;
    if (a.claim && a.claim === b.claim && (strict || a.negative !== b.negative)) return true;
    const common = overlap(a.words,b.words);
    const minWords = kind === 'fact' || a.negative !== b.negative || /\d\d/.test(a.numbers + ' ' + b.numbers) ? 2 : 4;
    if (common >= minWords && common >= Math.max(a.words.size,b.words.size) * 0.8) return true;
  }
  return false;
}

export function conflictingClaims(a,b) {
  return contradictory(evidence(a,true),evidence(b,true),a.kind,true);
}

// Shared boilerplate in a summary, or one identical fact copied to several
// related cards, does not constitute two independent points of agreement.
function corroborated(x,y) {
  const left = new Set(), right = new Set();
  for (const a of x.facts) for (const b of y.facts) {
    if (a.summary || b.summary || a.negative !== b.negative) continue;
    if (a.numbers && b.numbers && a.numbers !== b.numbers) continue;
    const common = overlap(a.words,b.words);
    if (common < 3 || common < 0.4 * Math.min(a.words.size,b.words.size)) continue;
    left.add(a);
    right.add(b);
    if (left.size >= 2 && right.size >= 2) return true;
  }
  return false;
}

export function sameReport(a,b, { requireEvidence = false } = {}) {
  if (excludedPair(a,b)) return false;
  const left = concepts(a.title), right = concepts(b.title);
  const exact = equivalentSubject(a.title,b.title);
  const ma = neutralModule(a.moduleTag), mb = neutralModule(b.moduleTag);
  const compatible = (!ma || !mb || ma === mb) && (a.parentTopicId || '') === (b.parentTopicId || '')
    && (!a.state || !b.state || a.state === b.state);
  if (!exact || !compatible || requireEvidence) {
    // Do not combine separate decisions, directives, or rival hypotheses
    // merely because the same supporting material occurs in both.
    if (!['fact','topic','bug'].includes(a.kind) || a.adoptedBranch?.title || b.adoptedBranch?.title ||
        a.isOperatorDirective || b.isOperatorDirective || a.isDecisionPivot || b.isDecisionPivot ||
        a.suspectedSycophancyFlip || b.suspectedSycophancyFlip ||
        a.rejectedAlternatives?.length || b.rejectedAlternatives?.length ||
        a.supersededTopicIds?.length || b.supersededTopicIds?.length) return false;
    const common = overlap(left,right);
    if (common < 3 || common * 4 < left.size + right.size) return false;
  }
  const x = evidence(a), y = evidence(b);
  if (contradictory(x,y,a.kind, a.title.trim().toLowerCase() === b.title.trim().toLowerCase())) return false;
  if (exact && compatible && !requireEvidence) {
    return !(a.fullDetail || b.fullDetail) || contradictory(evidence(a,true),evidence(b,true),a.kind) === false;
  }
  const common = overlap(x.tokens,y.tokens);
  if (common < 6 || common < Math.min(x.tokens.size,y.tokens.size) * 0.45) return false;
  // Repeated counts (e.g. 3 092 and 3092) are only a secondary signal.
  const sharedMetric = [...x.figures].some(v => v.length >= 3 && y.figures.has(v));
  return overlap(x.phrases,y.phrases) >= (sharedMetric || exact ? 2 : 4) && corroborated(x,y);
}

export function reportFromRow(row) {
  let l3;
  try { l3 = JSON.parse(row.layer3_json || '{}'); } catch { return null; }
  if (!l3 || !Array.isArray(l3.canonFacts || []) || !Array.isArray(l3.optionBranches || [])) return null;
  return {
    workspace: row.project_key, title: row.title, moduleTag: row.module_tag, kind: row.kind,
    parentTopicId: row.parent_topic_id, scopeSessionUid: row.scope_session_uid, state: row.state,
    layer2Summary: row.layer2_summary, canonFacts: l3.canonFacts, epistemicStatus: row.epistemic_status,
    fullDetail: l3.detail || (l3.bodyAuthored ? l3.fullText : ''),
    adoptedBranch: l3.optionBranches?.find?.(b => b?.status === 'adopted'),
    pinned: !!row.pinned,
    manual: !!(row.manual || l3.manualPlacement || l3.bodyAuthored || l3.checkpoint || l3.sycophancyFlip ||
      l3.disputedPositions?.length || l3.optionBranches?.length || row.epistemic_status !== 'unverified'),
  };
}

// Narrow by heading before loading the full bodies. This index lives only for
// one turn and never limits the number of eligible candidates.
export function reportMatcher(db, rows) {
  const index = new Map(), cache = new Map();
  const read = db.prepare(`SELECT layer3_json, pinned, EXISTS (
    SELECT 1 FROM chronicle_revisions WHERE topic_id = chronicle_topics.topic_id
    AND actor NOT LIKE 'crystallizer:%') AS manual FROM chronicle_topics
    WHERE topic_id=? AND project_key=? AND version=?`);
  for (const row of rows) {
    if (row.pinned || row.epistemic_status !== 'unverified') continue;
    for (const word of concepts(row.title)) {
      if (!index.has(word)) index.set(word, []);
      index.get(word).push(row);
    }
  }
  function load(row,workspace) {
    const id = row.topic_id;
    if (!cache.has(id)) {
      const rowProject = row.project_key || workspace;
      const detail = read.get(id,rowProject,row.version);
      cache.set(id, detail && reportFromRow({ ...row, ...detail, project_key:workspace }));
    }
    return cache.get(id);
  }
  return (subject, excluded, namedRow) => {
    // A title is a routing hint only. Reject collisions both before packing
    // and after seeing the actual proposed fact edits. A named hit is always
    // additive in the caller, including when the original was user-authored.
    if (namedRow) {
      const other = load(namedRow,subject.workspace);
      if (!other || other.pinned || excluded.has(namedRow.topic_id) ||
          (other.scopeSessionUid || '') !== (subject.scopeSessionUid || '') ||
          subject.isDecisionPivot || subject.suspectedSycophancyFlip ||
          subject.adoptedBranch?.title && !equivalentSubject(subject.adoptedBranch.title,other.adoptedBranch?.title) ||
          conflictingClaims(other,subject)) return '';
      return namedRow.topic_id;
    }
    const hits = new Map();
    for (const word of concepts(subject.title)) {
      for (const r of index.get(word) || []) hits.set(r,(hits.get(r) || 0) + 1);
    }
    let match = '';
    for (const [row,count] of hits) {
      const id = row.topic_id;
      if (count < 3 || excluded.has(id) || subject.parentTopicId === id || subject.kind !== row.kind) continue;
      const other = load(row,subject.workspace);
      if (!other || !sameReport(subject, other, { requireEvidence:true })) continue;
      if (match) return ''; // Multiple credible targets require an explicit choice.
      match = id;
    }
    return match;
  };
}

// DEF-1 is local to each independently packed report. Preserve stable IDs for
// existing defects and issue fresh ones only on a collision.
export function disambiguateDefects(previous, incoming) {
  const used = new Map();
  let seq = 1;
  const name = d => String(typeof d === 'string' ? d : d?.title_ru || d?.title || d?.summary || '').trim().toLowerCase();
  for (const d of previous || []) used.set(d.id, name(d));
  return incoming.map((d,i) => {
    if (!d) return d;
    let id = String(d.defect_id || d.id || ('DEF-' + (i+1)));
    if (used.has(id) && used.get(id) !== name(d)) {
      while (used.has('DEF-' + seq)) seq++;
      id = 'DEF-' + seq++;
      d = { ...(typeof d === 'string' ? { title:d } : d), id, defect_id:id };
    }
    used.set(id,name(d));
    return d;
  });
}

const union = (...parts) => [...new Map(parts.flat().filter(x => x != null).map(x => [JSON.stringify(x), x])).values()];
// Continuation pages often restate an earlier paragraph alongside genuinely
// new detail. Deduplicate generated prose independently from operations and
// anchors. Never splice a sentence or merge fact IDs based on this comparison.
export function mergeGeneratedProse(first, second) {
  const novel = createStatementFilter();
  return [first,second].filter(Boolean).flatMap(text => String(text).split('\n')).filter(novel).join('\n');
}

export function combineDecision(a, b) {
  if (!a || !b) return b || a;
  // Different choices are alternatives, never attribute the pros of the
  // superseded option to its replacement.
  if (a.title && b.title && !equivalentSubject(a.title, b.title)) return b;
  return { ...a, ...b,
    summary: mergeGeneratedProse(a.summary, b.summary),
    pros: union(a.pros, b.pros), cons: union(a.cons, b.cons) };
}

export function reconcileStaged(staged) {
  const result = [], byId = new Map(), byVersion = new Map();
  for (const entry of staged) {
    const b = entry.payload;
    // A version or phase mismatch always rules out a new-card match. Index
    // this inexpensive check once instead of re-tokenizing every numbered row.
    const key = numbers(b.title).join(',');
    const group = byVersion.get(key) || [];
    let prior = byId.get(b.topicId);
    if (!b.topicId) for (const candidate of group) {
      if (!sameReport(candidate.payload,b)) continue;
      if (prior) { prior = null; break; }
      prior = candidate;
    }
    if (!prior) {
      result.push(entry);
      if (b.topicId) byId.set(b.topicId,entry);
      else { group.push(entry); byVersion.set(key,group); }
      continue;
    }
    const a = prior.payload;
    if (!a.topicId) {
      if (!a.parentTopicId && b.parentTopicId) {
        a.parentTopicId = b.parentTopicId;
        a.moduleTag = b.moduleTag || a.moduleTag;
        a.title = b.title;
      }
      if (!a.state || b.state === 'active_defect_subtask' ||
          (a.state === 'parked_needs_return' && b.state === 'foreground_active')) a.state = b.state;
    }
    for (const key of ['sourceAnchors','linkedFiles','linkedMedia','canonFacts','factOperations','nextSteps','knownDefects',
        'rejectedAlternatives','lateralTopicIds','supersededTopicIds']) {
      if (a[key]?.length || b[key]?.length) a[key] = union(a[key], b[key]);
    }
    for (const key of ['fullDetail', 'goal', 'layer2Summary', 'rationale']) {
      if (b[key]) a[key] = mergeGeneratedProse(a[key], b[key]);
    }
    if (a.knownDefects?.length) a.knownDefects = disambiguateDefects([], a.knownDefects);
    if (a.parentTopicId && a.lateralTopicIds) a.lateralTopicIds = a.lateralTopicIds.filter(id => id !== a.parentTopicId);
    a.adoptedBranch = combineDecision(a.adoptedBranch, b.adoptedBranch);
    if (b.isOperatorDirective) { a.isOperatorDirective = true; a.epistemicStatus = b.epistemicStatus; }
    a.isDecisionPivot ||= b.isDecisionPivot;
    a.suspectedSycophancyFlip ||= b.suspectedSycophancyFlip;
  }
  return result;
}
