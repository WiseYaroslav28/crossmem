import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { StringDecoder } from 'node:string_decoder';

// Keep counters only. A cold read is bounded, then only newly appended bytes
// (and the last incomplete JSONL line) are parsed. Never cache prompt bodies.
const MAX_READ = 8 * 1024 * 1024;
const BLOCK = 256 * 1024;
const cache = new Map();
const fileKey = file => createHash('sha256').update(file).digest('hex');
const categories = ['baseTokens', 'chatTokens', 'toolsTokens', 'mediaTokens'];
const count = (v) => Number.isSafeInteger(v) && v >= 0 ? v : null;

// Keep the native total authoritative. Largest remainders preserve the sum and
// never give a category a share if there was no evidence for it in the rollout.
export function reconcileContextBreakdown(xray, tokensUsed) {
  const total = count(tokensUsed);
  if (!total || !xray) return null;
  const weights = categories.map((key) => count(xray[key]) ?? 0);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return null;
  const exact = weights.map((v) => v / sum * total);
  const rounded = exact.map(Math.floor);
  const missing = total - rounded.reduce((a, b) => a + b, 0);
  const order = categories.map((_, i) => i).sort((a, b) => (exact[b] - rounded[b]) - (exact[a] - rounded[a]));
  for (const i of order.slice(0, missing)) rounded[i]++;
  return {
    ...Object.fromEntries(categories.map((key, i) => [key, rounded[i]])),
    userMsgs: count(xray.userMsgs) ?? 0,
    toolSteps: count(xray.toolSteps) ?? 0,
    totalImages: count(xray.totalImages) ?? 0,
    estimated: true,
  };
}

function emptyWindow(complete) {
  return {
    complete, compacted: false, awaitingUsage: false, hasBase: false, baseline: null,
    baseTokens: 0, chatTokens: 0, toolsTokens: 0, mediaTokens: 0,
    userMsgs: 0, calls: 0, results: 0, totalImages: 0,
    last: null, limit: null, hasTokenCount: false,
  };
}

// Same rough character weights as compact.js. Media counts are observations,
// but a token allocation per image is necessarily an estimate.
function textWeight(text) {
  if (typeof text !== 'string' || !text) return 0;
  let ascii = 0, cyr = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 128) ascii++;
    else if (c >= 0x0400 && c <= 0x04ff) cyr++;
  }
  return Math.ceil(ascii / 3.8 + cyr / 1.9 + (text.length - ascii - cyr) / 1.3);
}

function addContent(s, content, key) {
  for (const part of Array.isArray(content) ? content : [content]) {
    if (['image', 'input_image', 'output_image', 'localImage'].includes(part?.type) || part?.image_url) {
      s.totalImages++;
      s.mediaTokens += 1150;
    } else {
      s[key] += textWeight(typeof part === 'string' ? part : part?.text);
    }
  }
}

function addItem(s, item) {
  if (!item) return;
  const type = item.type;
  if (type === 'message' || type === 'agent_message') {
    const content = item.content ?? item.text ?? item.message;
    const head = Array.isArray(content) ? content[0]?.text : content;
    const isContext = item.role === 'user' && typeof head === 'string'
      && /^\s*(?:<environment_context>|<permissions instructions>|# AGENTS\.md instructions for )/.test(head);
    if (isContext || item.role === 'system' || item.role === 'developer') {
      s.hasBase = true;
      addContent(s, content, 'baseTokens');
    } else if (item.role === 'tool') {
      s.results++;
      addContent(s, content, 'toolsTokens');
    } else if (item.role === 'user' || item.role === 'assistant' || type === 'agent_message') {
      if (item.role === 'user') s.userMsgs++;
      addContent(s, content, 'chatTokens');
    }
  } else if (['function_call', 'custom_tool_call', 'web_search_call', 'local_shell_call'].includes(type)) {
    s.calls++;
    s.toolsTokens += textWeight(item.name);
    addContent(s, item.arguments ?? item.input, 'toolsTokens');
  } else if (['function_call_output', 'custom_tool_call_output', 'tool_result'].includes(type)) {
    s.results++;
    addContent(s, item.output ?? item.content, 'toolsTokens');
  } else if (type === 'compaction' || type === 'additional_tools') {
    s.hasBase = true;
  }
}

function observeUsage(s, usage) {
  const input = count(usage?.input_tokens);
  const output = count(usage?.output_tokens);
  const total = count(usage?.total_tokens) ?? (input != null && output != null ? input + output : null);
  if (total == null) return;
  s.awaitingUsage = false;
  const cached = count(usage.cached_input_tokens);
  const cacheReadTokens = cached == null || input == null ? null : Math.min(cached, input);
  // Infer the initial overhead once, excluding content already represented by
  // the other buckets. Do not add the first prompt a second time.
  if (s.baseline == null && input != null && s.hasBase) {
    s.baseline = Math.max(0, input - s.chatTokens - s.toolsTokens - s.mediaTokens - s.baseTokens);
  }
  s.last = {
    tokensUsed: total, inputTokens: input, outputTokens: output, cacheReadTokens,
    cacheHitRate: cacheReadTokens != null && input > 0 ? Math.round(cacheReadTokens * 100 / input) : null,
    reasoningOutputTokens: count(usage.reasoning_output_tokens),
    xray: s.complete ? reconcileContextBreakdown({
      ...s, baseTokens: s.baseTokens + (s.baseline ?? 0), toolSteps: Math.max(s.calls, s.results),
    }, total) : null,
  };
}

function consume(s, row) {
  const p = row?.payload ?? row;
  if (!p) return;
  const boundary = row.type === 'compacted' || p.type === 'context_compacted';
  if (boundary) {
    // Some clients emit context_compacted alongside a full compacted row.
    if (p.type === 'context_compacted' && s.compacted) return;
    const limit = s.limit;
    Object.assign(s, emptyWindow(true), { limit, compacted: true, awaitingUsage: true, hasBase: true,
      lastCompactAt: typeof row.timestamp === 'string' ? row.timestamp : undefined });
    // latest_token_usage_record belongs to the previous window. The replacement
    // items, when present, supersede all preceding response items.
    if (Array.isArray(p.replacement_history)) {
      for (const item of p.replacement_history) addItem(s, item);
    } else s.baseTokens = textWeight(p.message);
  } else if (row.type === 'session_meta') {
    s.hasBase = true;
  } else if (row.type === 'response_item') {
    s.compacted = false;
    addItem(s, p);
  } else if (p.type === 'token_count' && p.info) {
    s.limit = count(p.info.model_context_window) || s.limit;
    observeUsage(s, p.info.last_token_usage);
    if (p.info.last_token_usage && s.last) s.hasTokenCount = true;
  } else if (row.type === 'token_usage_record' && !s.hasTokenCount) {
    // Some versions write a usage record before the authoritative token_count.
    // Do not race ahead of the HUD or sum the two. Ignore cumulative turn/thread totals.
    observeUsage(s, p.usage);
  }
}

function readLine(state, bytes, provisional = false) {
  if (!bytes.length) return;
  let row;
  try { row = JSON.parse(bytes.toString('utf8')); } catch {
    if (!provisional && bytes.toString('utf8').trim()) state.complete = false;
    return;
  }
  consume(state, row);
}

function snapshot(current) {
  return current.last || current.awaitingUsage
    ? { ...current.last, contextLimit: current.limit, hasExactTokens: Boolean(current.last),
      ...(current.lastCompactAt ? { lastCompactAt: current.lastCompactAt } : {}) }
    : null;
}

function tailFingerprint(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

export function readCodexRolloutUsage(file) {
  if (!file || typeof file !== 'string' || file.startsWith('sqlite:')) return null;
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || !st.size) return null;
    const key = fileKey(file);
    const previous = cache.get(key);
    const sameFile = previous && previous.ino === st.ino && previous.birth === st.birthtimeMs;
    if (sameFile && st.size === previous.size && st.mtimeMs === previous.mtime) {
      return structuredClone(previous.value);
    }
    let append = sameFile && st.size > previous.size && st.size - previous.offset <= MAX_READ;
    let start, buf, fingerprint;
    const fd = fs.openSync(file, 'r');
    try {
      // A truncate and rewrite can keep the same inode and grow between
      // notifications. Check a small overlap without caching message bytes.
      const overlap = append ? Math.min(previous.offset, 64) : 0;
      start = append ? previous.offset : Math.max(0, st.size - MAX_READ);
      let bytes = Buffer.allocUnsafe(st.size - start + overlap);
      if (fs.readSync(fd, bytes, 0, bytes.length, start - overlap) !== bytes.length) return null;
      const cursor = append ? previous.size - start + overlap : 0;
      if (append && tailFingerprint(bytes.subarray(Math.max(0, cursor - 64), cursor)) !== previous.fingerprint) {
        append = false;
        start = Math.max(0, st.size - MAX_READ);
        bytes = Buffer.allocUnsafe(st.size - start);
        if (fs.readSync(fd, bytes, 0, bytes.length, start) !== bytes.length) return null;
      }
      fingerprint = tailFingerprint(bytes.subarray(-64));
      buf = append ? bytes.subarray(overlap) : bytes;
    } finally { fs.closeSync(fd); }
    const state = append ? { ...previous.state } : emptyWindow(start === 0);
    let from = 0;
    for (let end = buf.indexOf(10); end >= 0; end = buf.indexOf(10, from)) {
      if (append || !start || from > 0) readLine(state, buf.subarray(from, end));
      from = end + 1;
    }
    // Treat a final JSON item without LF as provisional. Re-read it when more
    // bytes arrive so an interrupted write never advances the committed cursor.
    const current = { ...state };
    if (from < buf.length && (append || !start || from > 0)) readLine(current, buf.subarray(from), true);
    const value = snapshot(current);
    if (cache.size >= 24 && !previous) cache.delete(cache.keys().next().value);
    cache.set(key, {
      ino: st.ino, birth: st.birthtimeMs, size: st.size, mtime: st.mtimeMs,
      offset: start + from, fingerprint, state, value, generation: append ? previous.generation : Symbol(),
      incomplete: !current.complete && (append ? previous.incomplete : start > 0),
    });
    return structuredClone(value);
  } catch {
    return null;
  }
}

// Read backwards only to the latest complete compaction header. Never search
// for bare words in tool output, or start halfway through a UTF-8 line.
async function findWindow(fd, end, signal) {
  const buf = Buffer.allocUnsafe(BLOCK + 512);
  for (let stop = end; stop > 0; stop -= BLOCK) {
    signal?.throwIfAborted();
    const start = Math.max(0, stop - BLOCK);
    const length = Math.min(end - start, buf.length);
    if ((await fd.read(buf, 0, length, start)).bytesRead !== length) throw new Error('rollout-changed');
    const part = buf.subarray(0, length);
    for (let at = part.lastIndexOf('"compacted"'); at >= 0; at = at ? part.lastIndexOf('"compacted"', at - 1) : -1) {
      const from = part.lastIndexOf(10, at) + 1;
      if ((!from && start) || at - from > 500) continue;
      if (/^\s*\{\s*(?:"(?:timestamp|ordinal|id)"\s*:\s*(?:"[^"]*"|\d+)\s*,\s*)*"type"\s*:\s*$/.test(part.toString('utf8', from, at))) {
        return start + from;
      }
    }
  }
  return 0;
}

// One asynchronous pass per subscribed file. Retain only counters between
// passes. Slice out opaque image/encryption bodies as chunks arrive, rather
// than accumulating a potentially huge JSON string for a single screenshot.
async function restoreWindow(file, key, initial, signal) {
  const fd = await fs.promises.open(file, 'r');
  try {
    // A not-yet-terminated marker can still be an interrupted JSON write.
    let start = await findWindow(fd, initial.offset, signal);
    const state = emptyWindow(true);
    const buf = Buffer.allocUnsafe(BLOCK);
    let offset = start, line = '', skipOpaque = false, oversized = false, hasPrefix = false;
    let decoder = new StringDecoder('utf8');
    function extend(part) {
      hasPrefix = true;
      if (oversized) return;
      let text = decoder.write(part);
      if (skipOpaque) {
        const end = text.indexOf('"');
        if (end < 0) return;
        text = text.slice(end);
        skipOpaque = false;
      }
      // A data URI can start on the seam between two reads.
      const seam = Math.max(0, line.length - 128);
      const reduced = (line.slice(seam) + text).replace(
        /(data:image\/[\w.+-]+;base64,|"encrypted_content"\s*:\s*")([a-zA-Z0-9+/=_-]+)/g,
        (match, prefix, _body, index, source) => {
          skipOpaque = index + match.length === source.length;
          return prefix;
        });
      line = line.slice(0, seam) + reduced;
      if (line.length > MAX_READ) { oversized = true; line = ''; }
    }
    let target = initial;
    for (;;) {
      while (start < target.size) {
        signal?.throwIfAborted();
        const len = Math.min(BLOCK, target.size - start);
        if ((await fd.read(buf, 0, len, start)).bytesRead !== len) return false;
        const part = buf.subarray(0, len);
        let from = 0;
        for (let end = part.indexOf(10); end >= 0; end = part.indexOf(10, from)) {
          if (!hasPrefix) {
            readLine(state, part.subarray(from, end));
          } else {
            extend(part.subarray(from, end));
            if (oversized || skipOpaque) state.complete = false;
            else readLine(state, line + decoder.end());
            decoder = new StringDecoder('utf8');
            line = ''; skipOpaque = oversized = hasPrefix = false;
          }
          from = end + 1;
          offset = start + from;
        }
        if (from < len) extend(part.subarray(from));
        start += len;
      }
      const stat = await fd.stat();
      signal?.throwIfAborted();
      const latest = cache.get(key);
      if (!latest?.incomplete) return false;
      if (latest.generation !== initial.generation) return true; // Recheck the replacement, never publish this pass.
      if (stat.ino !== initial.ino || stat.birthtimeMs !== initial.birth || stat.size < target.size) return false;
      // A notification can arrive during the scan. Catch up to its cursor,
      // never replace the newer total with the original snapshot.
      if (latest.size > target.size) { target = latest; continue; }
      if (latest.size !== target.size || latest.mtime !== target.mtime ||
          (stat.size === target.size && stat.mtimeMs !== target.mtime)) return false;
      const current = { ...state };
      if (!skipOpaque && !oversized) readLine(current, line + decoder.end(), true);
      cache.set(key, { ...latest, state, offset, value: snapshot(current), incomplete: false });
      return true;
    }
  } finally { await fd.close(); }
}

// Unsubscribing cancels outstanding I/O. Small files and already complete
// windows take the ordinary synchronous cache path without scheduling work.
export function restoreCodexBreakdown(file, signal) {
  if (!file) return null;
  const key = fileKey(file);
  const entry = cache.get(key);
  if (!entry?.incomplete) return null;
  return restoreWindow(file, key, entry, signal);
}

// Current Desktop indexes sessions as sqlite:... in CrossMem. Resolve only the
// native id to its rollout, without reading titles or chat text from threads.
export function findCodexRollout(home, nativeId) {
  let db;
  try {
    const file = fs.readdirSync(home).filter((name) => /^state_\d+\.sqlite$/.test(name))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
    if (!file) return null;
    db = new DatabaseSync(path.join(home, file), { readOnly: true });
    return db.prepare('SELECT rollout_path, model FROM threads WHERE id = ? LIMIT 1').get(nativeId) ?? null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
