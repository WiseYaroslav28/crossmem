import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readCodexRolloutUsage, reconcileContextBreakdown, restoreCodexBreakdown } from '../src/context_breakdown.js';
import { subscribeCodexContext } from '../src/codex_context.js';
import { readSessionContextUsage } from '../src/updater.js';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';

const fixture = () => path.join(fs.mkdtempSync(path.join(process.env.HOME, 'usage-')), 'rollout.jsonl');
const append = (file, ...rows) => fs.appendFileSync(file, rows.map((row) => JSON.stringify(row) + '\n').join(''));
const item = (payload) => ({ type: 'response_item', payload });
const message = (role, text) => item({ type: 'message', role, content: [{ type: 'input_text', text }] });
const counts = (n) => ({
  input_tokens: n - 20, cached_input_tokens: 50, output_tokens: 20, reasoning_output_tokens: 8, total_tokens: n,
});
const usage = (n) => ({ type: 'event_msg', payload: { type: 'token_count', info: {
  model_context_window: 5000, total_token_usage: counts(90000), last_token_usage: counts(n),
} } });
const sum = (x) => x.baseTokens + x.chatTokens + x.toolsTokens + x.mediaTokens;

test('Codex counts one request and one copy of each item and does not return text or paths', () => {
  const file = fixture();
  append(file, message('developer', 'private setup'), message('user', 'private user message'),
    { type: 'event_msg', payload: { type: 'user_message', message: 'private user message' } },
    item({ type: 'function_call', name: 'read', arguments: 'private argument' }),
    item({ type: 'function_call_output', output: [{ type: 'input_image', image_url: 'private image' }] }),
    { type: 'token_usage_record', payload: { usage: counts(2500), turn_token_usage: counts(39000) } }, usage(2500));
  const result = readCodexRolloutUsage(file);
  assert.equal(result.tokensUsed, 2500);
  assert.equal(result.cacheReadTokens, 50);
  assert.equal(result.outputTokens, 20);
  assert.equal(result.reasoningOutputTokens, 8);
  assert.equal(result.xray.estimated, true);
  assert.equal(result.xray.totalImages, 1);
  assert.equal(result.xray.userMsgs, 1);
  assert.equal(result.xray.toolSteps, 1);
  assert.equal(sum(result.xray), 2500);
  append(file, { type: 'token_usage_record', payload: { usage: counts(2800) } });
  assert.equal(readCodexRolloutUsage(file).tokensUsed, 2500, 'retain the HUD count during a pending request');
  assert.ok(Object.entries(result.xray).filter(([k]) => k.endsWith('Tokens')).every(([, v]) => v > 0));
  assert.doesNotMatch(JSON.stringify(result), /private|rollout|jsonl/);
  const scaled = reconcileContextBreakdown(result.xray, 401);
  assert.equal(sum(scaled), 401);
  assert.equal(sum(result.xray), 2500);
  assert.equal(reconcileContextBreakdown(null, 401), null);
});

test('A compacted rollout resets all old items and old usage, keeping replacement_history once', () => {
  const file = fixture();
  append(file, message('user', 'old'), item({ type: 'custom_tool_call', input: 'old' }), usage(4500));
  assert.equal(readCodexRolloutUsage(file).xray.toolSteps, 1);
  append(file, { type: 'compacted', payload: {
    latest_token_usage_record: { usage: counts(4500) },
    replacement_history: [message('user', 'retained').payload, { type: 'compaction' }],
  } }, { type: 'event_msg', payload: { type: 'context_compacted' } }, message('user', 'fresh'));
  const pending = readCodexRolloutUsage(file);
  assert.equal(pending.hasExactTokens, false);
  assert.equal(pending.tokensUsed, undefined);
  append(file, usage(120));
  const post = readCodexRolloutUsage(file);
  assert.equal(post.tokensUsed, 120);
  assert.equal(post.cacheHitRate, 50);
  assert.equal(post.xray.userMsgs, 2);
  assert.equal(post.xray.toolsTokens, 0);
  assert.equal(post.xray.mediaTokens, 0);
  assert.equal(sum(post.xray), 120);
  append(file, { type: 'event_msg', payload: { type: 'context_compacted' } }, usage(100));
  assert.equal(readCodexRolloutUsage(file).xray.userMsgs, 0);
});

test('A partial append resumes at the last line, without double counting or caching raw text', (t) => {
  const file = fixture();
  append(file, message('user', 'user'), usage(600));
  const line = JSON.stringify(message('user', 'second'));
  fs.appendFileSync(file, line.slice(0, 8));
  const first = readCodexRolloutUsage(file);
  const read = t.mock.method(fs, 'readSync');
  assert.deepEqual(readCodexRolloutUsage(file), first);
  assert.equal(read.mock.callCount(), 0);
  fs.appendFileSync(file, line.slice(8) + '\n' + JSON.stringify(usage(800)));
  const latest = readCodexRolloutUsage(file);
  assert.equal(latest.xray.userMsgs, 2);
  assert.ok(read.mock.calls[0].arguments[4] > 0);
  fs.appendFileSync(file, '\n');
  append(file, usage(900));
  assert.equal(readCodexRolloutUsage(file).xray.userMsgs, 2);
  fs.writeFileSync(file, JSON.stringify({ type: 'token_usage_record', payload: { usage: { total_tokens: 150 } } }));
  const bare = readCodexRolloutUsage(file);
  assert.equal(bare.tokensUsed, 150);
  assert.equal(bare.cacheReadTokens, null);
  assert.equal(bare.outputTokens, null);
  assert.equal(bare.xray, null);
});

test('Native SQLite resolves the selected rollout even for a sqlite: session row', () => {
  const file = fixture();
  const codexHome = path.dirname(file);
  append(file, message('assistant', 'answer'), usage(300));
  const state = new DatabaseSync(path.join(codexHome, 'state_9.sqlite'));
  state.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT, model TEXT)');
  state.prepare('INSERT INTO threads VALUES (?, ?, ?)').run('current', file, 'test-model');
  state.close();
  const db = { prepare: () => ({ get: () => ({ file_path: 'sqlite:history#current' }) }) };
  const result = readSessionContextUsage(db, { customPaths: { codexHome } }, { sessionUid: 'codex:current' });
  assert.equal(result.modelName, 'test-model');
  assert.equal(result.tokensUsed, 300);
  assert.equal(result.contextLimit, 5000);
  assert.equal(result.percent, 6);
  assert.equal(result.inputTokens, 280);
  assert.equal(result.outputTokens, 20);
  assert.equal(result.xray.chatTokens, 300);
  assert.equal(result.xray.baseTokens, 0);
  const pending = readSessionContextUsage(db, { customPaths: { codexHome } },
    { sessionUid: 'codex:current', turnCount: 0 });
  assert.deepEqual(pending, result, 'existing Codex chat may not have been indexed yet');
  const empty = readSessionContextUsage(db, { customPaths: { codexHome } },
    { sessionUid: 'codex:current', turnCount: 0, isNewEmptyChat: true });
  assert.equal(empty.tokensUsed, 0);
});

test('Desktop meter follows one Codex rollout across /compact without indexing or guessing a session', async () => {
  const file = fixture();
  const codexHome = path.dirname(file);
  const state = new DatabaseSync(path.join(codexHome, 'state_9.sqlite'));
  state.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT, model TEXT)');
  state.prepare('INSERT INTO threads VALUES (?, ?, ?)').run('side', file, 'test-model');
  state.close();
  const queries = [];
  const db = { prepare(sql) { queries.push(sql); return { get: () => undefined }; } };
  const config = { customPaths: { codexHome } };
  const bridge = createCrossmemHostBridge({ hostSource: 'codex', db, config });
  const sample = (sessionUid = 'codex:side', hostSource = 'codex') =>
    bridge.handle('getContextUsage', { sessionUid, hostSource });
  try {
    append(file, message('user', 'private chat'), usage(4000));
    const before = await sample();
    assert.equal(before.sessionUid, 'codex:side');
    assert.equal(before.contextUsage.percent, 80);
    assert.doesNotMatch(JSON.stringify(before), /private|rollout|jsonl/);
    append(file, { type: 'compacted', payload: { latest_token_usage_record: { usage: counts(4000) } } });
    const pending = (await sample()).contextUsage;
    assert.equal(pending.awaitingUsage, true);
    assert.equal(pending.available, false);
    assert.equal(pending.percent, undefined);
    append(file, usage(600));
    const after = (await sample()).contextUsage;
    assert.equal(after.percent, 12);
    assert.equal(after.xray.userMsgs, 0);
    assert.deepEqual(after, readSessionContextUsage(db, config, { sessionUid: 'codex:side' }));
    for (const invalid of ['', 'agy:side', 'codex:client-new-thread:side', 'codex:']) {
      assert.equal((await sample(invalid)).ok, false);
    }
    assert.equal((await sample('codex:side', 'opencode')).ok, false);
    assert.equal(queries.length, 0, 'no project discovery, indexing or other CrossMem queries');
    assert.equal((await sample('codex:missing')).contextUsage, null);
    assert.equal(queries.length, 1);
    assert.match(queries[0], /WHERE session_uid = \? AND source = 'codex'/);
  } finally {
    bridge.close();
  }
});

test('Large files need a visible window boundary before estimating category shares', () => {
  const file = fixture();
  fs.writeFileSync(file, ' '.repeat(8 * 1024 * 1024) + '\n');
  append(file, message('user', 'last part of a window'), usage(3500));
  const unknown = readCodexRolloutUsage(file);
  assert.equal(unknown.tokensUsed, 3500);
  assert.equal(unknown.xray, null);
  append(file, { type: 'compacted', payload: { message: 'summary' } }, message('user', 'new'), usage(750));
  const active = readCodexRolloutUsage(file);
  assert.equal(active.xray.userMsgs, 1);
  assert.equal(sum(active.xray), 750);
});

test('A subscribed large chat recovers from the last boundary, preserving late appends and image counts', async (t) => {
  const file = fixture();
  fs.writeFileSync(file, '');
  // A sparse old window makes an accidental full-file scan observable.
  fs.truncateSync(file, 206 * 1024 * 1024);
  fs.appendFileSync(file, '\n');
  append(file, { timestamp:'2026-12-14T00:00:00Z', type:'compacted', payload:{message:'summary'} },
    message('user', 'private question'), item({type:'function_call',name:'read',arguments:'private arguments'}));
  fs.appendFileSync(file, '{"type":"response_item","payload":{"type":"function_call_output","output":[{"type":"input_image","image_url":"data:image/png;base64,');
  const chunk = Buffer.alloc(256 * 1024, 65);
  for (let i = 0; i < 36; i++) fs.appendFileSync(file, chunk);
  fs.appendFileSync(file, '"}]}}\n');
  append(file, usage(3800));
  const fd = await fs.promises.open(file, 'r');
  const reads = t.mock.method(Object.getPrototypeOf(fd), 'read');
  await fd.close();
  const cfg = { customPaths: { codexHome: path.dirname(file) } };
  const db = {prepare: () => ({get: () => ({file_path:file,model_hint:'model'})})};
  const seen = [];
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no category update')), 6000);
    const stop = subscribeCodexContext(db, cfg, 'codex:large', ({contextUsage:ctx}) => {
      seen.push(ctx);
      if (seen.length === 1) {
        append(file, message('user', 'new question'), usage(4200));
        readCodexRolloutUsage(file);
      }
      if (ctx?.xray) resolve();
    });
    t.after(() => { clearTimeout(timer); stop(); });
  });
  const [first] = seen;
  assert.equal(first.tokensUsed, 3800);
  assert.equal(first.xray, null);
  assert.equal(first.breakdownPending, true);
  const latest = seen.at(-1);
  assert.equal(latest.tokensUsed, 4200);
  assert.equal(latest.lastCompactAt, '2026-12-14T00:00:00Z');
  assert.equal(latest.xray.totalImages, 1);
  assert.equal(latest.xray.userMsgs, 2);
  assert.equal(latest.xray.toolSteps, 1);
  assert.equal(sum(latest.xray), 4200);
  assert.doesNotMatch(JSON.stringify(seen), /private|rollout|jsonl/);
  assert.ok(reads.mock.callCount() > 1);
  assert.ok(reads.mock.calls.every(c => c.arguments[2] < 300000 && c.arguments[3] > 204 * 1024 * 1024));
  assert.equal(restoreCodexBreakdown(file), null, 'complete snapshots need no second scan');
});

test('Cold restore yields to the event loop, supports cancellation and never overwrites a replacement', async () => {
  const file = fixture();
  append(file, { type:'session_meta', payload:{} }, message('user','beginning'));
  for (let i = 0; i < 35; i++) append(file, item({type:'function_call_output',output:'x'.repeat(262100)}));
  append(file, message('assistant','last'), usage(3300));
  assert.equal(readCodexRolloutUsage(file).xray, null);
  const abort = new AbortController();
  const first = restoreCodexBreakdown(file, abort.signal);
  abort.abort();
  await assert.rejects(first, {name:'AbortError'});
  let yielded = false;
  const recovery = restoreCodexBreakdown(file);
  setImmediate(() => { yielded = true; });
  assert.equal(await recovery, true);
  assert.ok(yielded);
  const state = readCodexRolloutUsage(file);
  assert.equal(state.xray.userMsgs, 1);
  assert.equal(state.xray.toolSteps, 35);
  assert.equal(sum(state.xray), 3300);
  append(file, message('user','more'), usage(3900));
  assert.equal(readCodexRolloutUsage(file).xray.userMsgs, 2);
  fs.writeFileSync(file, ' '.repeat(9 * 1024 * 1024) + '\n');
  append(file, usage(3950));
  assert.equal(readCodexRolloutUsage(file).xray, null);
  const stale = restoreCodexBreakdown(file);
  fs.writeFileSync(file, '');
  append(file, message('user','replacement'), usage(70));
  const replaced = readCodexRolloutUsage(file);
  await stale.catch(error => assert.match(error.message, /rollout-changed/));
  assert.equal(replaced.tokensUsed, 70);
  assert.deepEqual(readCodexRolloutUsage(file), replaced);
});
