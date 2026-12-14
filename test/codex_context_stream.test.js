import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { codexContextHealth } from '../src/codex_context.js';
import { createCdpContextStreams, createContextSse } from '../src/codex_context_transport.js';
import { attachCodexCdpTopbar, buildHttpHostTopbarBundle, buildInjectedTopbarBundle, createCrossmemHostBridge } from '../src/codex_launcher.js';

const uid = 'codex:side';
const params = { sessionUid: uid };
const append = (file, row) => fs.appendFileSync(file, JSON.stringify(row) + '\n');
const usage = n => ({ type: 'event_msg', payload: { type: 'token_count', info: {
  model_context_window: 5000, last_token_usage: { input_tokens: n - 20, output_tokens: 20, total_tokens: n },
} } });
async function until(predicate) {
  const end = Date.now() + 4000;
  while (!predicate()) {
    if (Date.now() >= end) assert.fail('Timed out: ' + predicate);
    await delay(20);
  }
}
function fixture(t, empty = false) {
  const home = fs.mkdtempSync(path.join(process.env.HOME, 'meter-'));
  const file = path.join(home, 'sessions', '2026', 'side.jsonl');
  function addThread() {
    const db = new DatabaseSync(path.join(home, 'state_9.sqlite'));
    db.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT, model TEXT)');
    db.prepare('INSERT INTO threads VALUES (?, ?, ?)').run('side', file, 'test-model');
    db.close();
  }
  if (!empty) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    append(file, usage(4000));
    addThread();
  }
  function createBridge() {
    const db = { prepare: () => ({ get: () => undefined }) };
    const bridge = createCrossmemHostBridge({ db, config: { customPaths: { codexHome: home } } });
    t.after(() => bridge.close());
    return bridge;
  }
  return { file, home, bridge: createBridge(), createBridge, addThread };
}

test('one watch across bridges, change-only samples and no idle polling after /compact', async t => {
  const { bridge, createBridge, file } = fixture(t);
  const a = [], b = [];
  const initialReads = codexContextHealth().reads;
  const stop = bridge.subscribeContextUsage(params, data => a.push(data));
  assert.equal(typeof stop, 'function');
  const other = createBridge();
  const unsubscribe = other.subscribeContextUsage(params, data => b.push(data));
  await until(() => a.length && b.length);
  assert.deepEqual(a[0], await bridge.handle('getContextUsage', params));
  assert.equal(a[0].contextUsage.percent, 80);
  assert.deepEqual(b, a);
  assert.equal(codexContextHealth().reads - initialReads, 1);
  assert.equal(codexContextHealth().watchers, 1);
  assert.equal(codexContextHealth().subscribers, 2);
  assert.equal(codexContextHealth().sessions, 1);
  append(path.join(path.dirname(file), 'different.jsonl'), usage(999));
  await delay(260);
  assert.equal(codexContextHealth().reads - initialReads, 1, 'sibling traffic must be ignored');
  append(file, { type: 'event_msg', payload: { type: 'task_complete' } });
  await until(() => codexContextHealth().reads > initialReads + 1);
  assert.equal(a.length, 1);
  const when = '2026-12-14T00:49:57.000Z';
  append(file, { type: 'compacted', timestamp: when, payload: {} });
  await until(() => a.length === 2);
  assert.equal(a[1].contextUsage.awaitingUsage, true);
  assert.equal(a[1].contextUsage.lastCompactAt, when);
  bridge.close();
  stop();
  assert.equal(codexContextHealth().subscribers, 1);
  fs.appendFileSync(file, Array.from({ length: 101 }, (_, i) => JSON.stringify(usage(500 + i)) + '\n').join(''));
  await until(() => b.at(-1).contextUsage.tokensUsed === 600);
  assert.equal(a.length, 2);
  assert.equal(b.length, 3);
  assert.equal(b[2].contextUsage.tokensUsed, 600);
  assert.equal(b[2].contextUsage.lastCompactAt, when);
  const before = codexContextHealth().reads;
  await delay(350);
  assert.equal(codexContextHealth().reads, before);
  assert.doesNotMatch(JSON.stringify(codexContextHealth()), /side|codex|jsonl|test-model/i);
  unsubscribe();
  unsubscribe();
  assert.equal(codexContextHealth().watchers, 0);
  assert.equal(codexContextHealth().sessions, 0);
});

test('sustained writes publish intermediate samples and reassemble a split final token_count', async t => {
  const { bridge, file } = fixture(t);
  const tokens = [];
  bridge.subscribeContextUsage(params, data => tokens.push(data.contextUsage?.tokensUsed));
  await until(() => tokens.length === 1);
  const reads = codexContextHealth().reads;
  for (let i = 0; i < 16; i++) {
    append(file, usage(1000 + i));
    await delay(27);
  }
  assert.ok(tokens.length > 1, 'a continuous burst must not starve the renderer');
  const row = JSON.stringify(usage(3000));
  fs.appendFileSync(file, row.slice(0, 50));
  await until(() => tokens.at(-1) === 1015);
  fs.appendFileSync(file, row.slice(50) + '\n');
  await until(() => tokens.at(-1) === 3000);
  assert.equal(new Set(tokens).size, tokens.length, 'no duplicate or stale samples');
  assert.equal(tokens.includes(undefined), false);
  assert.ok(codexContextHealth().reads - reads < 18, 'burst coalesced');
});

test('missing state, missing directory, atomic replacement and cancellation before a pending read', async t => {
  const { bridge, file, addThread } = fixture(t, true);
  const events = [];
  for (const sessionUid of ['agy:side', 'codex:client-new-thread', '', 'codex:../foo']) {
    assert.throws(() => bridge.subscribeContextUsage({ sessionUid }, () => {}), /codex-session-required/);
  }
  assert.throws(() => bridge.subscribeContextUsage({ ...params, hostSource: 'kiro' }, () => {}), /codex-session-required/);
  bridge.subscribeContextUsage(params, data => events.push(data));
  await until(() => events.length);
  assert.equal(events[0].contextUsage, null);
  await delay(260);
  addThread();
  await until(() => codexContextHealth().watchers === 2);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  append(file, usage(2500));
  await until(() => events.at(-1)?.contextUsage?.percent === 50);
  assert.equal(codexContextHealth().watchers, 1);
  const next = file + '.new';
  append(next, usage(750));
  fs.renameSync(next, file);
  await until(() => events.at(-1)?.contextUsage?.percent === 15);
  append(file, usage(900));
  bridge.close();
  const cancel = fixture(t).bridge.subscribeContextUsage(params, data => events.push(data));
  cancel();
  await delay(260);
  assert.equal(events.length, 3);
  assert.equal(codexContextHealth().watchers, 0);
});

test('new thread appears in a live SQLite WAL and the meter stops listening to unrelated state', async t => {
  const { bridge, file, home } = fixture(t, true);
  const state = new DatabaseSync(path.join(home, 'state_9.sqlite'));
  t.after(() => state.close());
  state.exec('PRAGMA journal_mode=WAL; CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT, model TEXT)');
  const insert = state.prepare('INSERT INTO threads VALUES (?, ?, ?)');
  const events = [];
  bridge.subscribeContextUsage(params, data => events.push(data));
  await until(() => events.length);
  await delay(400);
  const settled = codexContextHealth().reads;
  await delay(400);
  assert.equal(codexContextHealth().reads, settled, 'a reader cannot trigger its own watch');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  append(file, usage(300));
  insert.run('side', file, 'test-model');
  await until(() => events.at(-1)?.contextUsage?.tokensUsed === 300);
  assert.equal(codexContextHealth().watchers, 1);
  const reads = codexContextHealth().reads;
  insert.run('other', 'other.jsonl', 'test-model');
  await delay(260);
  assert.equal(codexContextHealth().reads, reads);
});

test('CDP pushes target the requesting execution context and rebind after a socket reconnect', async t => {
  const { bridge, file } = fixture(t);
  const source = buildInjectedTopbarBundle();
  const code = source.slice(source.indexOf('(function bootstrapCrossmemCdpTopbar()'));
  const pages = new Map();
  let registry;
  function connect() {
    registry = createCdpContextStreams(bridge, async ({ contextId, expression }) => {
      const value = vm.runInContext(expression, pages.get(contextId));
      return { result: { result: { value } } };
    });
  }
  function mount(contextId) {
    if (!pages.has(contextId)) pages.set(contextId, vm.createContext({ window: {
      mountCrossmemCodexTopbar: api => api,
      __crossmemCdpCall: raw => registry.handle(contextId, JSON.parse(raw)),
    } }));
    vm.runInContext(code, pages.get(contextId));
    return pages.get(contextId).window;
  }
  connect();
  t.after(() => registry.clear());
  const first = mount(23), second = mount(24);
  const a = [], b = [];
  const stop = first.__crossmemCodexInstance.subscribeContextUsage(params, data => a.push(data));
  second.__crossmemCodexInstance.subscribeContextUsage(params, data => b.push(data));
  await until(() => a.length && b.length);
  assert.equal(registry.size, 2, 'same subscription id in two pages');
  assert.equal(codexContextHealth().watchers, 1);
  registry.clear(24);
  assert.equal(registry.size, 1);
  registry.clear();
  assert.equal(codexContextHealth().watchers, 0);
  connect();
  first.__crossmemCdpResume();
  await delay(40);
  assert.equal(a.length, 1, 'duplicate snapshot on reconnect');
  append(file, usage(1000));
  await until(() => a.at(-1).contextUsage.percent === 20);
  assert.equal(b.length, 1);
  mount(23);
  assert.equal(registry.size, 0, 'hot reload releases the old page');
  assert.equal(first.__crossmemCdpContext('cm_ctx_1', a[0]), false);
  stop();
  assert.equal(codexContextHealth().sessions, 0);
});

test('launcher drops CDP streams on context teardown and socket close even without renderer cleanup', async t => {
  const { file } = fixture(t);
  const saved = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  t.after(() => Object.assign(globalThis, saved));
  const contexts = [];
  let socket;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ type: 'page', webSocketDebuggerUrl: 'ws://fake' }] });
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    constructor() {
      super();
      socket = this;
      this.readyState = 1;
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    receive(message) {
      this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(message) }));
    }
    send(raw) {
      const { id, params } = JSON.parse(raw);
      if (params.expression?.startsWith('window.__crossmemCdpContext?.(')) contexts.push(params.contextId);
      queueMicrotask(() => this.receive({ id, result: { result: { value: true } } }));
    }
    subscribe(executionContextId) {
      const payload = JSON.stringify({ method: 'subscribeContextUsage', params: { ...params, subscriptionId: 'cm_ctx_1' } });
      this.receive({ method: 'Runtime.bindingCalled', params: { name: '__crossmemCdpCall', executionContextId, payload } });
    }
    close() {
      this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
  };
  const db = { prepare: () => ({ get: () => ({ file_path: file }) }) };
  const attached = await attachCodexCdpTopbar({ db, disableAutoUpdate: true });
  t.after(() => attached.stop());
  socket.subscribe(20);
  socket.subscribe(21);
  await until(() => attached.getContextStreamStats().cdpDelivered === 2);
  assert.deepEqual(contexts, [20, 21]);
  assert.equal(codexContextHealth().watchers, 1);
  socket.receive({ method: 'Runtime.executionContextDestroyed', params: { executionContextId: 20 } });
  assert.equal(attached.getContextStreamStats().cdpClients, 1);
  socket.receive({ method: 'Runtime.executionContextsCleared' });
  assert.equal(codexContextHealth().watchers, 0);
  socket.subscribe(22);
  socket.close();
  await delay(10);
  assert.deepEqual(contexts, [20, 21], 'pending initial read canceled');
  assert.equal(codexContextHealth().sessions, 0);
});

test('dedicated SSE only streams its selected Codex thread and releases a disconnected socket', async t => {
  const { bridge, file } = fixture(t);
  const sse = createContextSse();
  const server = http.createServer((req, res) => sse.open({
    res, urlObj: new URL(req.url, 'http://localhost'),
    sendJson(response, code, data) { response.writeHead(code).end(JSON.stringify(data)); },
  }, bridge));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { sse.close(); server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port + '/api/bridge/context-usage?sessionUid=';
  for (const invalid of ['', 'agy:side', uid + '&hostSource=kiro']) {
    assert.equal((await fetch(base + invalid)).status, 400);
  }
  const response = await fetch(base + uid, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const reader = response.body.getReader();
  async function read() {
    const frame = new TextDecoder().decode((await reader.read()).value);
    assert.match(frame, /^data: \{.+\}\n\n$/);
    assert.doesNotMatch(frame, /jsonl|rollout_path/);
    return JSON.parse(frame.slice(6));
  }
  assert.equal((await read()).contextUsage.percent, 80);
  assert.equal(sse.size, 1);
  append(file, usage(1000));
  assert.equal((await read()).contextUsage.percent, 20);
  await reader.cancel();
  await until(() => sse.size === 0);
  assert.equal(codexContextHealth().subscribers, 0);
});

test('HTTP and Codex++ dispose streams synchronously, filter stale frames and support legacy RPC', async () => {
  const source = buildHttpHostTopbarBundle('codex', { port: 53421 }).code;
  const httpCode = source.slice(source.indexOf('(function bootstrapCrossmemHttpHostTopbar()'));
  const codexPlus = fs.readFileSync(new URL('../integrations/codexpp/renderer.js', import.meta.url), 'utf8');
  for (const code of [httpCode, codexPlus]) {
    const opened = [], calls = [], delivered = [];
    let port = 53421;
    const frame = { ok: true, ...params, contextUsage: { percent: 80 } };
    let api;
    const window = {
      EventSource: class {
        constructor(url) { this.url = url; opened.push(this); }
        close() { this.closed = true; }
      },
      addEventListener() {},
      mountCrossmemCodexTopbar(adapter) { api = adapter; return {}; },
      codexPlus: { host: 'codex', extension: register => register({ backend: {
        async call(_, { method }) {
          calls.push(method);
          return method === 'contextStreamPort' ? { ok: true, port } : frame;
        },
      } }) },
    };
    vm.runInNewContext(code, { window, fetch: async () => ({}), setInterval: () => 1 });
    const stop = api.subscribeContextUsage(params, value => delivered.push(value));
    await delay(0);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].url, 'http://127.0.0.1:53421/api/bridge/context-usage?sessionUid=codex%3Aside');
    const emit = data => opened[0].onmessage({ data: JSON.stringify(data) });
    emit({ ...frame, sessionUid: 'codex:other' });
    emit(frame);
    emit(frame);
    stop();
    assert.equal(opened[0].closed, true);
    emit({ ...frame, contextUsage: null });
    assert.equal(delivered.length, 1);
    if (code === codexPlus) {
      api.subscribeContextUsage(params, () => {})();
      await delay(0);
      assert.equal(opened.length, 1, 'dispose before backend resolves');
      port = 0;
      const cancel = api.subscribeContextUsage(params, value => delivered.push(value));
      await delay(0);
      assert.equal(calls.filter(name => name === 'getContextUsage').length, 1);
      assert.equal(delivered.length, 2);
      cancel();
    }
  }
});
