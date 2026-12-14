// A retry receipt is a set of pointers, never a copy of the conversation,
// model output, guessed facts, private titles or provider diagnostics.
export function repairPointer(payload, issues, input, byId) {
  const id = payload.topicId || payload.topic_id;
  const previous = byId.get(id);
  const citations = [];
  for (const anchor of payload.sourceAnchors || []) {
    if (anchor.precision !== 'message') continue;
    for (const { start, end } of anchor.ranges || []) citations.push([anchor.turnFrom, start, end]);
  }
  // Some providers don't quote a source. Retain offsets of title words in
  // the checked source so the reviewer can distinguish neighbouring topics.
  const terms = new Set(String(payload.title || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu));
  const hints = [];
  for (const { turnIndex, role, text, phase } of input.rows) {
    if (!terms.size) break;
    if (!Number.isSafeInteger(turnIndex) || (role === 'assistant' && phase === 'commentary')) continue;
    for (const word of text.matchAll(/[\p{L}\p{N}]{3,}/gu)) {
      if (terms.delete(word[0].toLowerCase())) hints.push([turnIndex, word.index, word.index + word[0].length]);
    }
  }
  return { ...(previous ? { id, version: previous.version } : {}), citations, hints, issues };
}

export function reviewBlocks(pointers, input, byId, completed) {
  const rows = new Map(input.rows.map(r => [r.turnIndex, r.text]));
  const extract = ([index, start, end]) => {
    const text = rows.get(index);
    if (!text || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || end <= start || end > text.length) throw new Error('Invalid source range');
    return { index, quote: text.slice(start, end) };
  };
  const excluded = [...completed].map(id => byId.get(id)?.title).filter(Boolean);
  return pointers.map(({ id, version, citations, hints, issues }) => {
    if (id && (!byId.has(id) || byId.get(id).version !== version || completed.has(id)))
      throw new Error('Changed repair target');
    const refs = citations.map(extract);
    const words = hints.map(extract).map(ref => ref.quote);
    const issueGuides = {
      automatic: 'Do NOT use words automatic/automatically/automated/автоматически/автоматом unless literally written in the source.',
      manual: 'Do NOT use words manually/by hand/вручную/в ручном режиме unless literally written in the source.',
      released: 'Do NOT state deployed/shipped/released/выпущено/выкачено unless literally stated as completed in the source.',
      duration: 'Include only exact numeric durations (days/hours/minutes/seconds) explicitly supported by the source.',
    };
    const specificRules = issues.map(k => issueGuides[k]).filter(Boolean);
    const fragment = [
      'Review only this unresolved topic. Use the source messages as evidence. Omit unconfirmed assertions, preserve corrections and rejected proposals.',
      'Recheck: ' + issues.join(', '),
      ...specificRules,
      words.length && 'Source keywords: ' + words.join(' '),
      ...refs.map(ref => ref.quote),
      excluded.length && 'Other topics already recorded. Do not repeat or modify them: ' + JSON.stringify(excluded),
    ].filter(Boolean).join('\n');
    return { target_topic_id: id || '', fragment, source_messages: refs };
  });
}

// Resolve individual requests out of order, but combine the returned packs
// in dialogue order. Drain every sibling before relinquishing the writer lock.
export async function packIndependent(blocks, width, route, prepare) {
  if (!Number.isSafeInteger(width) || width < 1) throw new RangeError('Invalid pack concurrency');
  for (let i = 0; i < blocks.length;) {
    const batch = [], targets = new Set();
    while (i < blocks.length && batch.length < width) {
      const block = blocks[i];
      const supersedes = Array.isArray(block.supersedes_topic_ids) ? block.supersedes_topic_ids : [];
      const ids = [route(block), block.parent_topic_id, ...supersedes].filter(Boolean);
      if (ids.some(id => targets.has(id))) break;
      for (const id of ids) targets.add(id);
      batch.push(block);
      i++;
    }
    const results = await Promise.allSettled(batch.map(prepare));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
      if (result.value?.ok === false) return result.value;
      result.value();
    }
  }
  return null;
}
