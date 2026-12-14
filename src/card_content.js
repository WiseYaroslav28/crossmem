// Only the derived index is bounded. Never cut a sentence, identifier or rule
// to make it fit. An oversized sentence remains available in the original.
export function summarizeCard(text, title) {
  if (text.length <= 1200) return text;
  const lines = [];
  let size = 0;
  for (const part of text.split(/(?<=[.!?。！？])\s+|\n+/u)) {
    const line = part.trim();
    if (!line || lines.includes(line) || line.length > 1200) continue;
    if (size + line.length > 1200) break;
    lines.push(line);
    size += line.length + 1;
  }
  return lines.join('\n') || title;
}

export const hasLostTail = text => /…\s*\[truncated \d+ chars\]/u.test(text || '');

// Exact copies can be refreshed safely. A repeated value may represent a
// different fact, so never mass-replace numbers across the card.
function revisedText(value, before, after, literals = new Set()) {
  if (!value || !before || before === after) return value;
  if (value === before) return after;
  const replaceOne = (old, next) => {
    const at = value.indexOf(old);
    if (at < 0 || at !== value.lastIndexOf(old)) return value;
    const word = /[\p{L}\p{N}_]/u;
    if (word.test(value[at - 1] || '') || word.test(value[at + old.length] || '')) return value;
    return (value.slice(0, at) + next + value.slice(at + old.length)).trim();
  };
  if (!after && value.includes(before)) {
    // Remove a retired fact only as an independent sentence/line. Substrings
    // in exceptions, negations or identifiers are not the same assertion.
    const key = text => text.trim().replace(/^[-*•]\s+/, '').replace(/[.。]$/u, '');
    const parts = value.split(/((?<=[.!?。！？])\s+|\n+)/u);
    for (let i = 0; i < parts.length; i += 2) {
      if (key(parts[i]) !== key(before)) continue;
      parts[i] = '';
      if (i + 1 < parts.length) parts[i + 1] = '';
    }
    return parts.join('').trim();
  }
  if (before.length >= 6 && value.includes(before) && after) return replaceOne(before, after);
  const a = before.split(/\s+/u), b = after.split(/\s+/u);
  if (a.length !== b.length || !after) return value;
  const changed = a.map((x,i) => x === b[i] ? -1 : i).filter(i => i >= 0);
  if (changed.length !== 1) return value;
  const i = changed[0];
  if (literals.has(a[i]) && /^[\p{L}\p{N}._:/-]+$/u.test(b[i])) return replaceOne(a[i], b[i]);
  return value;
}

// A human replacement of the primary text also replaces its projections.
// Retain provenance only for statements that survive the edit. A separate
// explicit fact edit in the same save has precedence over generated fields.
function proseUnits(text) {
  return [...new Set(String(text || '').split(/(?<=[.!?。！？])\s+|\n+/u)
    .map(x => x.trim()).filter(Boolean))];
}

// Only collapse entire statements in generated prose. A substring can be a
// different assertion (including a negation), an identifier or part of a number.
// Keep the structured facts and their sources intact, including duplicate slots.
export function createStatementFilter() {
  const key = s => s.normalize('NFC').replace(/^[-*•]\s+/u, '').replace(/[.。]$/u, '').replace(/\s+/gu, ' ');
  const seen = new Set();
  return text => {
    const units = proseUnits(text).map(key);
    if (units.every(unit => seen.has(unit))) return false;
    for (const unit of units) seen.add(unit);
    return true;
  };
}

function headingFromBody(text, fallback) {
  const units = proseUnits(text);
  const useful = units.find(line => !/^(решение изменил[ио]?|новое решение|уточнение|update|decision changed)[.!:]?$/iu.test(line));
  const line = (useful || units[0] || fallback).replace(/^#+\s*/, '');
  if (line.length <= 130) return line;
  const prefix = line.match(/^.{1,125}(?=\s)/u)?.[0];
  return prefix ? prefix + '…' : line;
}

// Distinguish layout/spelling edits from replacing a decision. Never infer
// that a changed number, path or short negation is a spelling correction.
function editorialChange(before, after) {
  const tokens = text => text.normalize('NFC').match(/[\p{L}\p{N}_./:-]+/gu) || [];
  const a = tokens(before), b = tokens(after);
  if (a.length !== b.length) return false;
  const differing = a.map((word,i) => word !== b[i] ? i : -1).filter(i => i >= 0);
  if (!differing.length) return true;
  if (differing.length !== 1) return false;
  const i = differing[0];
  let x = a[i], y = b[i];
  if (x.length < 6 || y.length < 6 || !/^\p{L}+\.?$/u.test(x) || !/^\p{L}+\.?$/u.test(y)) return false;
  while (x && x[0] === y[0]) { x = x.slice(1); y = y.slice(1); }
  return x.slice(1) === y || y.slice(1) === x || x.slice(1) === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

function replaceProjections(previous, params, facts, body, title, prevTitle, summary, clean) {
  const old = previous.canonFacts || [];
  const norm = s => String(s || '').replace(/\s+/gu, ' ').trim().toLowerCase();
  const retained = facts.filter(f => norm(body).includes(norm(f.text)) ||
    !old.some(prior => norm(prior.text || prior) === norm(f.text)));
  const complete = proseUnits(body);
  // Infer independent statements only for short prose, not markdown tables,
  // code, headings or giant machine generated lines. The body stays intact.
  if (!params.factOperations?.length && !params.canonFacts?.length && old.length && !retained.length &&
      !/^```|^\||^#/mu.test(body)) {
    for (const line of complete) {
      if (line.length >= 12 && line.length <= 380) retained.push({ text: line, steps: [] });
    }
  }
  return {
    title: title !== prevTitle ? title : headingFromBody(body, title),
    layer2: summary || summarizeCard(body, headingFromBody(body, title)),
    fullText: body, autoSummary: !summary, bodyAuthored: true, derivedBody: false,
    goal: params.goal !== undefined ? clean(params.goal) : (body.includes(previous.goal) ? previous.goal : ''),
    rationale: params.rationale !== undefined ? clean(params.rationale) : (body.includes(previous.rationale) ? previous.rationale : ''),
    nextSteps: Array.isArray(params.nextSteps) ? params.nextSteps.map(clean).filter(Boolean)
      : (previous.nextSteps || []).filter(step => body.includes(step)),
    facts: retained.map((f,i) => ({ ...f, id: 'F' + (i+1) })),
    replaced: true,
  };
}

// Gather the edits before deriving projections, including UPDATE, MERGE and
// removed slots. An explicitly edited field always wins over an inherited one.
export function projectCardContent({ existing, previous, params, title, facts, edits, clean, automated = false }) {
  const prevTitle = existing?.title || '';
  const prevSummary = existing?.layer2_summary || '';
  const prevBody = previous.fullText ?? prevSummary;
  const changed = (key, old) => params[key] !== undefined && clean(params[key]) !== old;
  const bodyEdited = changed('fullText', prevBody);
  const summaryEdited = changed('layer2Summary', prevSummary);
  if (existing && !automated && bodyEdited && prevBody && !previous.checkpoint && clean(params.fullText)
      && !clean(params.fullText).includes(prevBody) && !editorialChange(prevBody, clean(params.fullText))) {
    return replaceProjections(previous, params, facts, clean(params.fullText), title, prevTitle,
      summaryEdited ? clean(params.layer2Summary) : '', clean);
  }
  const autoBefore = previous.autoSummary ?? (prevBody === prevSummary);
  const bodyAuthored = bodyEdited || !!previous.bodyAuthored;
  // A generated full view is a projection, never the input to its own next
  // revision. Preserve independent prose from older clients and human authors.
  const derivedBody = !bodyAuthored && (previous.derivedBody === true
    || (automated && (!prevBody || (autoBefore && prevBody === prevSummary))));
  // Older clients only send layer2Summary. Do not replace an independently
  // authored or long original when an indexer merely refreshes its summary.
  const body = bodyEdited ? clean(params.fullText)
    : (summaryEdited && !bodyAuthored && autoBefore && prevBody === prevSummary ? clean(params.layer2Summary) : prevBody);
  if (body !== prevBody && prevBody && (bodyEdited || !edits.length)) edits.push([prevBody, body]);
  // Infer a scalar binding only when the old identifier occurs once in BOTH
  // title and short form, and cannot refer to any other structured fact.
  const literals = new Set();
  for (const [before] of edits) {
    for (const part of before.split(/\s+/u)) {
      if (part.length < 3 || !/\d/u.test(part) || !/^[\p{L}\p{N}._:/-]+$/u.test(part)) continue;
      if (prevTitle.split(part).length !== 2 || prevSummary.split(part).length !== 2) continue;
      if (facts.some(f => f.text !== before && f.text.includes(part))) continue;
      if (edits.filter(([from]) => from.includes(part)).length !== 1) continue;
      literals.add(part);
    }
  }
  const update = (text, scalar = false) => edits.reduce((s, [from, to]) =>
    revisedText(s, from, to, scalar ? literals : undefined), text || '');
  const nextTitle = title !== prevTitle ? title : update(title, true) || title;
  const revisedBody = bodyEdited || (summaryEdited && body !== prevBody) ? body : update(body, true);
  const autoSummary = summaryEdited
    ? !params.layer2Summary || clean(params.layer2Summary) === revisedBody
    : bodyEdited || autoBefore;
  const summary = derivedBody
    ? (summaryEdited ? clean(params.layer2Summary) : update(prevSummary, true))
    : autoSummary ? summarizeCard(revisedBody, nextTitle)
      : summaryEdited ? clean(params.layer2Summary) : update(prevSummary, true);
  const oldDetail = previous.detail || '';
  const detail = derivedBody
    ? clean(params.fullDetail || '') || update(oldDetail, true) : '';
  const fullText = derivedBody
    ? [detail || summary, ...facts.map(f => f.text)].filter(createStatementFilter()).join('\n\n')
    : revisedBody;
  const inherit = key => changed(key, previous[key] || '') ? clean(params[key]) : update(previous[key], key === 'goal');
  const nextSteps = Array.isArray(params.nextSteps) ? params.nextSteps.map(clean).filter(Boolean) : previous.nextSteps || [];
  return {
    title: nextTitle, fullText, detail, autoSummary: derivedBody ? false : autoSummary, bodyAuthored, derivedBody, layer2: summary,
    goal: inherit('goal'), rationale: inherit('rationale'),
    nextSteps: nextSteps.map((x,i) => x === previous.nextSteps?.[i] ? update(x) : x).filter(Boolean),
    facts: bodyEdited ? facts.map(f => ({ ...f, text: revisedText(f.text, prevBody, body) || f.text })) : facts,
  };
}
