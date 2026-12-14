import { redactText } from './redactor.js';

// Codex sends clarification replies as an envelope. Keep the actual choices
// and their questions, never use UI identifiers as retrieval terms.
export function userMessageContent(raw, { forRanking = false } = {}) {
  const value = String(raw || '').trim();
  // In a Codex screenshot request the generated clipboard path and instructions
  // mention Codex, Windows and files even if the question is about another host.
  // Keep actual user filenames and never discard an attachment-only request.
  if (forRanking && /^# Files mentioned by the user:\s*$/m.test(value.split('\n', 1)[0])) {
    const parts = /^([\s\S]*?)^## My request:\s*\r?\n([\s\S]*)$/m.exec(value);
    if (parts && parts[2].trim()) {
      const names = [...parts[1].matchAll(/^## (.+?):[ \t]+.+$/gm)].map(m => m[1])
        .filter(name => !/^codex-clipboard-[\da-f-]+\.\w+$/i.test(name));
      return [parts[2].trim(), ...names].join('\n');
    }
  }
  const match = /^<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>$/u.exec(value);
  if (!match) return value;
  try {
    const replies = JSON.parse(match[1]);
    if (!Array.isArray(replies) || !replies.length ||
        replies.some(r => typeof r?.answer !== 'string' || typeof r?.question !== 'string')) return value;
    return replies.map(({question,answer}) => {
      if (forRanking && answer.trim().split(/\s+/u).length >= 4) return answer.trim();
      return [question.trim(),answer.trim()].join('\n');
    }).join('\n\n');
  } catch { return value; }
}

// The dialogue itself is paged; shortening the TOC must never consume the space
// reserved for the query, an intervening correction or the final answer.
export function turnInput(params) {
  const rows = (Array.isArray(params.messages) ? params.messages : [])
    .filter(m => m && Number.isSafeInteger(m.turnIndex) && m.turnIndex >= 0 &&
      ['user', 'assistant'].includes(m.role) && typeof m.text === 'string' && m.text.trim())
    .map(m => ({ ...m, text: redactText(m.role === 'user' ? userMessageContent(m.text) : m.text) }))
    .sort((a, b) => a.turnIndex - b.turnIndex);
  const indexed = rows.length > 0;
  if (!indexed) {
    for (const role of ['user', 'assistant']) {
      const text = redactText(role === 'user' ? userMessageContent(params.userText) : params.assistantText);
      if (text.trim()) rows.push({ role, text });
    }
  }
  const last = rows.findLast(m => m.role === 'assistant' && m.phase === 'final_answer')
    || rows.findLast(m => m.role === 'assistant' && m.phase !== 'commentary');
  const userText = rows.filter(m => m.role === 'user').map(m => m.text).join('\n\n');
  const assistantText = rows.filter(m => m.role === 'assistant').map(m => m.text).join('\n\n');
  const labelled = rows.map(m => {
    const role = m.role === 'user' ? 'USER' : (m === last ? 'FINAL ANSWER' : 'PROGRESS');
    return { label: (indexed ? '[M' + m.turnIndex + '] ' : '') + role + ':', text: m.text };
  });
  return {
    rows, indexed, userText, assistantText, labelled, final: last?.text || '',
    transcript: labelled.map(m => m.label + '\n' + m.text).join('\n\n'),
  };
}

export function dialoguePages(input, limit = 9200) {
  return dialogueParts(input, limit).map(part => part.content);
}

// Keep the original role and message boundary for retries. Reconstructing it
// from text is unsafe: the user may quote lines resembling a message label.
export function dialogueParts(input, limit = 9200) {
  const pages = [];
  let page = '';
  let labelled = [];
  const flush = () => {
    pages.push({ content: page, labelled });
    page = '';
    labelled = [];
  };
  for (const { label, text, continued } of input.labelled) {
    for (let i = 0; i < text.length;) {
      const prefix = label + (continued || i ? ' (continued)' : '') + '\n';
      if (page && page.length + prefix.length + 2 + Math.min(400, text.length - i) > limit) {
        flush();
      }
      page += (page ? '\n\n' : '') + prefix;
      const available = Math.max(2, limit - page.length);
      let end = Math.min(text.length, i + available);
      if (end < text.length) {
        const slice = text.slice(i, end);
        const line = slice.lastIndexOf('\n');
        const lastBreak = line > available * 0.68 ? line : slice.lastIndexOf(' ');
        if (lastBreak > available * 0.68) end = i + lastBreak + 1;
        if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      }
      page += text.slice(i, end);
      labelled.push({ label, text: text.slice(i, end), continued: continued || i > 0 });
      i = end;
      if (i < text.length) flush();
    }
  }
  if (page) flush();
  return pages;
}

const tokens = text => new Set(text.toLowerCase().match(/[\p{L}\p{N}_-]+/gu) || []);

// Score the entire permitted index locally for each part of the exchange.
// Older exact matches must win over the first N rows, even when the provider
// cannot fit the whole index. Never produce an unusable, half-written ID.
export function compactToc(toc, maxChars, query = '') {
  if (toc.length <= maxChars) return toc;
  if (!toc || maxChars <= 0) return '';
  const evidence = String(query || '').toLowerCase();
  const words = tokens(evidence);
  const rows = toc.split('\n').map(line => {
    const fields = line.split(' | ');
    const id = fields[0];
    const title = fields.at(-1).split(' — ')[0];
    const mod = fields.find(x => x.startsWith('mod:'));
    const short = [id, title, mod, fields[2]].filter(Boolean).join(' | ');
    const name = title.toLowerCase();
    let score = words.has(id.toLowerCase()) ? 1e6 : 0;
    if (name && evidence.includes(name)) score += 1e4 + name.length;
    for (const w of tokens(line)) {
      if (words.has(w)) score += (name.includes(w) ? 4 : 1) * Math.log2(1 + w.length);
    }
    return { line, short, pointer: [id, title].filter(Boolean).join(' | '), score };
  }).sort((a, b) => b.score - a.score);
  let space = maxChars;
  const shown = [];
  // Prefer broad coverage, then spend remaining space restoring detail.
  for (const row of rows) {
    const separator = shown.length ? 1 : 0;
    if (row.short.length + separator > space) row.short = row.pointer;
    const size = row.short.length + separator;
    if (size > space) continue;
    space -= size;
    shown.push(row);
  }
  return shown.map(({ line, short }) => {
    if (line.length - short.length > space) return short;
    space -= line.length - short.length;
    return line;
  }).join('\n');
}

function cleanMarker(text) {
  return text
    .replace(/\[(?:шаги?(?: чата)?|steps?|turn|message|msg|M|сообщение)\s*#?\d+(?:[\s,#–-]+(?:M)?\d+)*\]/gi, '')
    .replace(/\[[^\]\n]*\]\((?:codex|antigravity|crossmem|claude|opencode|kiro):\/\/[^\s)]*\)/gi, '')
    .trim();
}

// Structured evidence is extracted separately. Never copy its locator or a
// generated pseudo-citation to the fields projected into the next prompt.
export function cleanCardFields(value) {
  if (typeof value === 'string') return cleanMarker(value);
  if (Array.isArray(value)) return value.map(cleanCardFields);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !['steps', 'step', 'source_messages', 'source_anchors', 'sourceAnchors'].includes(key))
    .map(([k, v]) => [k, cleanCardFields(v)]));
  return value;
}

const normalized = text => String(text || '').replace(/\s+/g, ' ').trim();

// No model-generated chat IDs, arbitrary ranges, paths or URLs. A verified
// quote binds an index to a real message in this chat. Missing/invalid evidence
// points to the full turn, explicitly labelled as less precise.
export function turnAnchors(input, params, citations = []) {
  const { sessionUid, source = '', turnIndex = 0, turnId } = params;
  if (!sessionUid) return [];
  const base = { source, sessionUid, ...(turnId ? { turnId } : {}) };
  const found = new Map();
  if (input.indexed && Array.isArray(citations)) {
    for (const ref of citations) {
      const m = input.rows.find(row => row.turnIndex === ref?.index);
      if (!m || typeof ref.quote !== 'string') continue;
      const quote = normalized(ref.quote);
      const text = normalized(m.text);
      if (!quote || (quote.length < 8 && quote !== text) || !text.includes(quote)) continue;
      const literal = ref.quote.trim();
      const start = m.text.indexOf(literal);
      // Repeated wording is ambiguous: link the message without highlighting a guess.
      const range = start >= 0 && m.text.lastIndexOf(literal) === start
        ? { start, end: start + literal.length } : null;
      const prior = found.get(m.turnIndex);
      if (prior) {
        if (range && !prior.ranges.some(r => r.start === start && r.end === range.end)) prior.ranges.push(range);
        continue;
      }
      found.set(m.turnIndex, {
        ...base, turnFrom: m.turnIndex, turnTo: m.turnIndex, precision: 'message', ranges: range ? [range] : [],
        ...(m.nativeStep != null ? { nativeStep: m.nativeStep } : {}),
      });
    }
  }
  if (found.size) return [...found.values()].sort((a,b) => a.turnFrom - b.turnFrom);
  return [{ ...base, turnFrom: input.rows[0]?.turnIndex ?? turnIndex,
    turnTo: input.rows.at(-1)?.turnIndex ?? turnIndex, precision: 'turn' }];
}

// Continuations of a topic need a single pack against the current facts.
// Different child topics may share a module. Module alone is never an identity.
export function mergeTurnBlocks(raw, validIds) {
  const map = new Map();
  const subjectKey = block => JSON.stringify([block.parent_topic_id || '', block.module_tag || '',
    normalized(block.topic_key).toLowerCase()]);
  const targets = new Map();
  // A continuing topic may receive its routing hint on only one page. Carry
  // it across fragments only when the same named subject has a unique target.
  for (const block of raw) {
    if (!block?.topic_key || String(block.action_taken).toUpperCase() === 'SKIP_NOISE') continue;
    const id = String(block.target_topic_id || '').trim();
    if (!validIds.has(id)) continue;
    const key = subjectKey(block);
    targets.set(key, targets.has(key) && targets.get(key) !== id ? '' : id);
  }
  const byTargetAcrossPages = new Map();
  for (const block of raw) {
    if (!block || typeof block !== 'object' || String(block.action_taken).toUpperCase() === 'SKIP_NOISE') continue;
    const fragment = cleanMarker(String(block.fragment || block.fragment_ru || ''));
    if (!fragment) continue;
    let target = String(block.target_topic_id || '').trim();
    if (!validIds.has(target) && block.topic_key) target = targets.get(subjectKey(block)) || '';
    const subject = normalized(block.topic_key).toLowerCase();
    const pageIdx = Number.isInteger(block._page) ? block._page : null;
    let key = validIds.has(target) ? JSON.stringify(['id', target, subject])
      : JSON.stringify([block.parent_topic_id || '', block.module_tag || '',
        subject || normalized(block.title || fragment).toLowerCase()]);
    // Across separate dialogue pages of the same long turn, two blocks explicitly
    // routed to the SAME existing target_topic_id (without declaring it as parent_topic_id)
    // are continuations of that card even when the model paraphrases topic_key.
    if (validIds.has(target) && block.parent_topic_id !== target && !map.has(key)) {
      const prior = byTargetAcrossPages.get(target);
      if (prior && pageIdx !== null && prior.pageIdx !== null && !prior.pages.has(pageIdx)) {
        key = prior.key;
      }
    }
    let entry = map.get(key);
    if (!entry) {
      const cleaned = cleanCardFields(block);
      delete cleaned._page;
      entry = { ...cleaned, target_topic_id: target, fragments: new Set(), source_messages: [], lateral_related_topic_ids: [], supersedes_topic_ids: [] };
      map.set(key, entry);
      if (validIds.has(target) && !byTargetAcrossPages.has(target)) {
        byTargetAcrossPages.set(target, { key, pageIdx, pages: new Set(pageIdx !== null ? [pageIdx] : []) });
      }
    } else if (validIds.has(target) && pageIdx !== null) {
      byTargetAcrossPages.get(target)?.pages.add(pageIdx);
    }
    entry.fragments.add(fragment);
    if (block.claim_nature === 'OPERATOR_DIRECTIVE') entry.claim_nature = 'OPERATOR_DIRECTIVE';
    for (const tag of ['source_messages', 'lateral_related_topic_ids', 'supersedes_topic_ids']) {
      if (Array.isArray(block[tag])) for (const item of block[tag]) entry[tag].push(item);
    }
  }
  return [...map.values()].map(({ fragments, ...block }) => ({ ...block, fragment: [...fragments].join('\n\n') }));
}
