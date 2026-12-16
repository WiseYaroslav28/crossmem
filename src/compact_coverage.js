import { dialogueParts } from './chronicle_input.js';
import { createClaimGuard } from './claim_grounding.js';
import { resolveUiLang, uiT } from './ui_i18n.js';

const resolveCoverageLang = (langOrRu) => (typeof langOrRu === 'boolean' ? (langOrRu ? 'ru' : 'en') : resolveUiLang(langOrRu, 'en'));

// Prefer intact turns, including the whole current window if it fits. Split a
// single oversized message using the same Unicode-aware pager as recording.
// Labels are generated locally, never recovered by parsing a user's content.
export function transcriptParts(entries, capacity) {
  if (!Number.isFinite(capacity) || capacity < 512) throw Error('compact_input_budget');
  const pages = [];
  let current = [], size = 0;
  function flush() {
    if (!current.length) return;
    pages.push({ rows: current, text: current.map(r => r.label + r.text).join('\n') });
    current = [];
    size = 0;
  }
  for (const row of entries || []) {
    const len = row.label.length + row.text.length;
    if (size + (current.length ? 1 : 0) + len > capacity) flush();
    if (len > capacity) {
      for (const part of dialogueParts({ labelled: [row] }, capacity)) {
        pages.push({ rows: [{ ...row, text: part.labelled[0].text }], text: part.content });
      }
    } else {
      size += len + (current.length ? 1 : 0);
      current.push(row);
    }
  }
  flush();
  return pages.length ? pages : [{ rows: [], text: '' }];
}

const ban = /(?<![\p{L}\p{N}_])(?:никогда|нельзя|запре(?:т|щ)\p{L}*|не\s+(?:удал|трог|измен|выклад|публик|отправ|передав|запуска(?:ть|й(?:те)?)|пуш)\p{L}*|never|must not|do not|forbid\p{L}*|prohibit\p{L}*|don't|cannot|verboten|interdit|prohibido|proibido|заборон\p{L}*|yasak)(?!\p{L})|禁止|不得|금지/iu;
const commitment = /(?<!\p{L})(?:вместо|решили|согласова\p{L}*|обязательн\p{L}*|утвержд\p{L}*|лимит\p{L}*|срок\p{L}*|отмен\p{L}*|только|не более|следующ\p{L}* (?:шаг|этап)|must|decided|instead|limit|agreed|deadline|replaced|next step|only|exactly)(?!\p{L})/iu;
const terms = str => String(str).toLowerCase().match(/[\p{L}\p{N}_-]+/gu) || [];
const signature = str => String(str || '').trim().replace(/\s+/gu, ' ');
const facts = obj => [obj.title, obj.detail, obj.brief_line].filter(Boolean).join('\n');

// This is an evidence check, not a claim of semantic completeness. Rescue
// concrete uncovered source clauses as attributed excerpts for human review.
// A discarded thesis does not count as protection for a user prohibition.
function rescueExcerpts(rows, theses, langOrRu, retired) {
  const lang = resolveCoverageLang(langOrRu);
  const kept = theses.filter(t => t.recommended_mode !== 'drop');
  const evidence = kept.map(t => {
    const text = facts(t);
    return { refs: new Set(t.turn_refs), words: new Set(terms(text)), ban: ban.test(text) };
  });
  const seen = new Set();
  const extra = [];
  for (const { id, role, text } of rows) {
    if (role !== 'user' && role !== 'assistant') continue;
    for (const raw of text.split(/(?<=[.!?。！？])\s+|\n+/u)) {
      const line = raw.trim();
      if (!line || /[?？]$/u.test(line) || seen.has(line)) continue;
      const rule = ban.test(line) && !/(?:не\s+запуска(?:ли?|ла|ло)|не\s+удаля(?:ли?|ла|ло))(?!\p{L})/iu.test(line);
      if (!rule && retired.has(id)) continue;
      const measures = line.match(/(?<![\p{L}\p{N}_])\d+(?:[.,:]\d+)*(?=\s*(?:дн|сут|сек|мин|час|мс|задан|задач|поток|раз\b|%|days?|hours?|minutes?|seconds?|workers?|jobs?))/giu) || [];
      if (!rule && !measures.length && !(role === 'user' && commitment.test(line))) continue;
      const words = terms(line).filter(w => w.length >= 4 || /^\d/.test(w));
      if (words.length === 0) continue;
      const anchors = words.filter(w => /^\d/.test(w));
      const covered = evidence.some(e => {
        if (rule && !e.ban) return false;
        if (!anchors.every(a => e.words.has(a))) return false;
        const overlap = words.reduce((n,w) => n + Number(e.words.has(w)), 0);
        return overlap >= words.length * 0.6 || (e.refs.has(id) && overlap > 0);
      });
      if (covered) continue;
      seen.add(line);
      extra.push({
        title: uiT(lang, 'scCovReviewTitle', { id }),
        tag: rule ? 'rule' : 'note', recommended_mode: 'keep', review: true,
        turn_refs: [id], detail: line, brief_line: line,
        reason: uiT(lang, 'scCovReviewReason'),
        coverage_source: 'rescue',
      });
    }
  }
  return extra;
}

// Merge only identical statements. Similar titles do not establish identity.
// A numbered reference can only retire a thesis shown on an earlier page.
export function mergeAnalysis(pages, langOrRu, entries) {
  const lang = resolveCoverageLang(langOrRu);
  const all = [], ids = new Set(), seen = new Map();
  let headline = '';
  const retired = new Set();
  let review = 0;
  for (const [index, { rows, json, priorIds, cardsText }] of pages.entries()) {
    const text = rows.map(r => r.text).join('\n');
    const check = createClaimGuard(text || cardsText);
    const source = new Map(rows.map(r => [r.id, r.text]));
    if (json.summary_headline && !check(json.summary_headline).length) headline = json.summary_headline;
    for (const t of json.theses) {
      let item = { ...t };
      item.turn_refs = [...new Set((Array.isArray(t.turn_refs) ? t.turn_refs : [])
        .map(Number).filter(n => Number.isSafeInteger(n) && source.has(n)))];
      const cited = item.turn_refs.map(n => source.get(n)).join('\n');
      const verify = cited ? createClaimGuard(cited) : check;
      if (verify(facts(item)).length) {
        // Preserve source evidence in place of an invented mechanism/duration.
        if (!cited) return { error: 'unsupported_compact_claim' };
        item = { title: uiT(lang, 'scCovVerifyTitle', { ids: item.turn_refs.join(', ') }),
          turn_refs: item.turn_refs, detail: cited, tag: 'note', recommended_mode: 'keep', review: true,
          reason: uiT(lang, 'scCovVerifyReason'), coverage_source: 'verify' };
        headline = '';
        review++;
      }
      if (String(item.tag).toLowerCase() === 'rule') item.recommended_mode = 'keep';
      const key = JSON.stringify([signature(item.title), signature(item.detail), signature(item.brief_line)]);
      const old = seen.get(key);
      if (old && old.recommended_mode !== 'drop') {
        old.turn_refs = [...new Set([...old.turn_refs, ...item.turn_refs])];
        continue;
      }
      if (!item.review && item.turn_refs.length && item.recommended_mode !== 'drop' && Array.isArray(t.supersedes)) {
        for (const id of t.supersedes) {
          if (!priorIds.has(id)) continue;
          const prev = all.find(a => a.id === id);
          if (prev && prev.tag !== 'rule' && !prev.review) {
            prev.recommended_mode = 'drop';
            prev.superseded = true;
            for (const ref of prev.turn_refs) retired.add(ref);
          }
        }
      }
      const rawId = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g,'');
      const base = (pages.length > 1 ? 'p' + (index+1) + '_' : '') + (rawId || 't' + (all.length+1));
      item.id = base;
      for (let i = 2; ids.has(item.id); i++) item.id = base + '_' + i;
      ids.add(item.id);
      seen.set(key, item);
      all.push(item);
    }
  }
  const quotes = rescueExcerpts(entries, all, lang, retired);
  for (const entry of quotes) {
    let id = 'source_' + (all.length+1);
    while (ids.has(id)) id += '_';
    ids.add(id);
    all.push({ ...entry, id });
  }
  return { summary_headline: headline, theses: all, reviewCount: review + quotes.length };
}

// Deliberately serial. A failed page must never produce a successful partial
// handoff. Retry a truncated response only on strictly smaller inputs.
export async function analyzeTranscript(entries, capacity, langOrRu, call, onProgress) {
  const lang = resolveCoverageLang(langOrRu);
  const queue = transcriptParts(entries, capacity).reverse();
  const pages = [], prior = [], attempts = [];
  let requestsMade = 0, cached = 0, last;
  const report = stage => onProgress?.({ stage, done: pages.length, total: pages.length + queue.length, cached });
  while (queue.length) {
    report('analysis');
    const page = queue.pop();
    const onQueue = ahead => onProgress?.({ stage: ahead > 0 ? 'queued' : 'analysis',
      done: pages.length, total: pages.length + queue.length + 1, cached, ahead });
    const { result, priorIds, cardsText, accept, reused } = await call(page.text, prior.join('\n'), onQueue);
    last = result;
    attempts.push(...(result.attempts || []));
    if (reused) cached++;
    else requestsMade += Math.max(1, (result.attempts?.length || 0) + Number(result.ok));
    const incomplete = result.json?.coverage_complete === false || result.isContextLengthError ||
      ['prompt_too_large', 'output_truncated'].includes(result.reason);
    if (incomplete && page.text.length > 1024) {
      const smaller = transcriptParts(page.rows, Math.floor(page.text.length / 2));
      if (smaller.length > 1 && smaller.every(s => s.text.length < page.text.length)) {
        queue.push(...smaller.reverse());
        continue;
      }
    }
    const list = result.json?.theses;
    if (!result.ok || incomplete || !Array.isArray(list) ||
        (!list.length && result.json.coverage_complete !== true) ||
        list.some(t => !t || !(String(t.title || '').trim() || String(t.detail || '').trim()))) {
      return { ...result, ok: false, reason: result.reason || 'compact_incomplete', attempts, requestsMade,
        incomplete: !!(incomplete || pages.length || queue.length || result.ok), processedParts: pages.length };
    }
    if (pages.length || queue.length) accept?.();
    pages.push({ ...page, json: result.json, priorIds, cardsText });
    if (queue.length) {
      const ids = new Set();
      for (const t of list) {
        // Only unambiguous, explicit IDs may be referenced by later pages.
        if (!/^[a-zA-Z0-9_-]+$/.test(t.id || '') || ids.has(t.id)) continue;
        ids.add(t.id);
        prior.push(['p' + pages.length + '_' + t.id, t.tag, signature(t.title) + ' — ' + signature(t.brief_line || t.detail)].join(' | '));
      }
    }
  }
  report('verify');
  const json = mergeAnalysis(pages, lang, entries);
  return { ...last, ok: !json.error, reason: json.error, incomplete: !!json.error, json, attempts, requestsMade, cached,
    processedParts: pages.length };
}
