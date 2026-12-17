import './isolate-home.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { setImmediate as nextTick } from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';
import { buildInjectedTopbarBundle, buildHttpHostTopbarBundle, createCrossmemHostBridge } from '../src/codex_launcher.js';
import { streamCompactAnalysis } from '../src/compact_bridge.js';
import { openDatabase } from '../src/db.js';
import { createWebUiServer } from '../src/webui.js';

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const transport = read('compact_transport.js');
const progress = (done, total = 4) => ({ stage: 'analysis', done, total, elapsedMs: done * 95000, cached: false });

test('Codex, OpenCode and AntiGravity dispatch real Core stages before one final result per transcript', async t => {
  const db = openDatabase(':memory:');
  const calls = [];
  const opts = {
    db, dbPath: ':memory:', config: { chronicle: { provider: 'byok-gemini' } }, detectAntigravityFeatures: false,
    async fetchImpl(url, init) {
      calls.push(JSON.parse(init.body).contents.at(-1).parts.at(-1).text);
      const text = JSON.stringify({ theses: [{ id: 'a', title: 'Orchard', detail: 'No changes', turn_refs: [0] }] });
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    },
  };
  const bridge = createCrossmemHostBridge(opts);
  const { server } = createWebUiServer(opts);
  t.mock.method(globalThis, 'fetch', async () => { throw Error('No network in compact tests'); });
  process.env.GEMINI_API_KEY = 'mock-provider-key';
  t.after(() => { delete process.env.GEMINI_API_KEY; server.emit('close'); bridge.close(); db.close(); });
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('p','Project',datetime('now'))");
  for (const hostSource of ['codex', 'opencode', 'agy']) {
    const sessionUid = hostSource + ':status';
    db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,?,'status','p','sample://compact',1)")
      .run(sessionUid, hostSource);
    db.prepare("INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,0,'user',?)")
      .run(sessionUid, 'Review orchard ' + sessionUid);
    const payload = { hostSource, sessionUid, useCache: false, allowFallback: false };
    const stages = [];
    let result;
    if (hostSource === 'agy') {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(payload))]),
        { headers: { accept: 'application/x-ndjson' }, method: 'POST', url: '/api/compact/plan' });
      result = await new Promise(resolve => server.emit('request', req, {
        writeHead() {}, write(line) { stages.push(JSON.parse(line).progress.stage); },
        end(line) { resolve(JSON.parse(line).result); },
      }));
    } else {
      result = await bridge.handle('compactAnalyze', payload, p => stages.push(p.stage));
    }
    assert.ok(result?.ok, hostSource + ': ' + result?.error);
    assert.equal(result.sessionUid, sessionUid);
    assert.ok(calls.at(-1).includes(sessionUid));
    assert.deepEqual(stages, ['prepare', 'analysis', 'verify', 'compile']);
  }
  assert.equal(calls.length, 3);
});

function sandbox(fetch) {
  const timers = new Map();
  const window = { mountCrossmemCodexTopbar: api => api, addEventListener() {} };
  return {
    window, fetch, AbortController, TextDecoder, URL, URLSearchParams, timers, setInterval() {},
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
}

function desktop(host, ctx) {
  const cdp = host === 'codex';
  const code = (cdp ? buildInjectedTopbarBundle() : buildHttpHostTopbarBundle(host).code).replace(/\r\n/g, '\n');
  const index = code.indexOf('(function bootstrapCrossmem' + (cdp ? 'Cdp' : 'HttpHost') + 'Topbar()');
  const normTransport = transport.replace(/\r\n/g, '\n').trim();
  assert.ok(index >= 0 && code.includes(normTransport));
  vm.runInNewContext(normTransport + '\n' + code.slice(index), ctx);
  return ctx.window.__crossmemCodexInstance;
}

test('Codex CDP extends only the progressing request across route changes, cleans up silent requests', async () => {
  const ctx = sandbox();
  const requests = [], seen = [];
  ctx.window.__crossmemCdpCall = raw => requests.push(JSON.parse(raw));
  const api = desktop('codex', ctx);
  const a = api.compactAnalyze({ sessionUid: 'codex:a' }, p => seen.push(p.done));
  const b = api.compactAnalyze({ sessionUid: 'codex:b' }, () => seen.push(-1));
  const [oldTimer, silentTimer] = ctx.timers.keys();
  const [aId, bId] = requests.map(r => r.id);
  assert.notEqual(aId, bId);
  for (let i = 1; i <= 4; ++i) ctx.window.__crossmemCdpProgress(aId, progress(i));
  assert.deepEqual(seen, [1, 2, 3, 4]);
  assert.equal(ctx.timers.has(oldTimer), false);
  assert.equal(ctx.timers.get(silentTimer), 180_000);
  ctx.clearTimeout(silentTimer);
  silentTimer();
  await assert.rejects(b, /timeout: compactAnalyze/);
  assert.equal(ctx.window.__crossmemCdpProgress(bId, progress(1)), false);
  ctx.window.__crossmemCdpResolve(aId, true, { ok: true, sessionUid: 'codex:a' });
  assert.equal((await a).sessionUid, 'codex:a');
  assert.equal(ctx.window.__crossmemCdpProgress(aId, progress(5)), false);
  assert.equal(ctx.timers.size, 0);
  assert.equal(ctx.window.__crossmemCdpChannel.pending.size, 0);
});

// In-memory response split at each byte, including the middle of UTF-8
// characters. The renderer has to process progress before the final frame.
function stream(run) {
  let writer, headers;
  const body = new ReadableStream({ start(c) { writer = c; } });
  const write = text => {
    for (const byte of new TextEncoder().encode(text)) writer.enqueue(Uint8Array.of(byte));
  };
  void streamCompactAnalysis({
    writeHead(status, h) { assert.equal(status, 200); headers = h; },
    write, end(text) { write(text); writer.close(); },
  }, run);
  return new Response(body, { headers });
}

test('OpenCode processes real streamed frames before completion and never replays a paid request', async () => {
  const calls = [], seen = [];
  let send, finish;
  const ctx = sandbox((url, options) => {
    if (url.endsWith('/api/daemon/lease')) return Promise.resolve(Response.json({ ok: true }));
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return stream(notify => new Promise(resolve => { send = notify; finish = resolve; }));
  });
  const api = desktop('opencode', ctx);
  const result = api.compactAnalyze({ sessionUid: 'opencode:a' }, value => { seen.push(value); throw Error('detached panel'); });
  const [firstTimer] = ctx.timers.keys();
  send({ ...progress(1), privateText: 'secret' });
  send(progress(2));
  await nextTick();
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [progress(1), progress(2)]);
  assert.equal(ctx.timers.has(firstTimer), false);
  assert.equal(ctx.timers.size, 1);
  finish({ ok: true, title: 'Полный конспект' });
  assert.equal((await result).title, 'Полный конспект');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/bridge$/);
  assert.equal(calls[0].headers.Accept, 'application/x-ndjson');
  assert.equal(calls[0].body.hostSource, 'opencode');
  assert.equal(calls[0].body.params.sessionUid, 'opencode:a');
  assert.equal(ctx.timers.size, 0);
});

test('Compact streaming handles earlier JSON servers, producer errors, disconnect, silence and disposal without retries', async () => {
  let n = 0;
  const ctx = sandbox((url, { signal }) => {
    switch (++n) {
      case 1: return Response.json({ ok: true, legacy: true });
      case 2: return stream(() => { throw Error('provider failed'); });
      case 3: return new Response('', { headers: { 'Content-Type': 'application/x-ndjson' } });
      default: return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    }
  });
  const post = vm.runInNewContext(transport + '\npostCompactAnalysis', ctx);
  assert.equal((await post('/', {})).legacy, true);
  assert.equal((await post('/', {})).error, 'provider failed');
  await assert.rejects(post('/', {}), /ended before the result/);
  const silent = post('/', {});
  [...ctx.timers.keys()][0]();
  await assert.rejects(silent, /timeout: compactAnalyze/);
  const stop = new AbortController();
  const canceled = post('/', {}, undefined, stop.signal);
  stop.abort();
  await assert.rejects(canceled, { name: 'AbortError' });
  assert.equal(n, 5);
  assert.equal(ctx.timers.size, 0);
});

test('AntiGravity keeps progress, plan and backend per conversation but only hands off the active draft', async t => {
  const log = [], pending = new Map(), copied = [], events = [];
  const ctx = sandbox((url, { body }) => {
    const { port, pathname } = new URL(url);
    const data = JSON.parse(body);
    log.push([port, pathname]);
    if (pathname === '/api/compact/plan') return stream(notify =>
      new Promise(resolve => pending.set(data.sessionUid, { notify, resolve })));
    if (pathname === '/api/compact/compile') {
      const { sessionUid } = data.plan;
      return Response.json({ ok: true, handoffDraft: { sessionUid, fullText: 'Edited ' + sessionUid } });
    }
    if (pathname === '/api/chronicle/save') return Response.json({ ok: true, card: { layer3: data } });
    throw Error('Unexpected request ' + url);
  });
  let active = 'a', api;
  const state = { lang: 'en', view: 'settings', overview: { features: { compactApi: 1 } } };
  const noop = () => {};
  Object.assign(ctx.window, {
    addEventListener: noop,
    CROSSMEM_I18N: { strings: { en: { cmCtxTitle: 'wrong session' } } },
    mountCrossmemUnifiedUi(adapter) {
      assert.equal(api, undefined, 'switching routes should reuse the controller');
      api = adapter;
      return { state, init: noop, loadOverview: noop, setView(v) { state.view = v; },
        setContext({ sessionUid }) { events.push(sessionUid); } };
    },
  });
  Object.assign(ctx, {
    installCrossmemUi: noop, innerWidth: 1000, innerHeight: 800, getComputedStyle: () => ({}),
    navigator: { clipboard: { writeText(text) { copied.push(text); } } },
    document: { addEventListener: noop, body: { appendChild: noop }, documentElement: { classList: { contains: () => false } },
      getElementById: () => null, createElement: () => ({ setAttribute: noop, style: { setProperty: noop }, dataset: {},
        attachShadow: () => ({ append: noop }), remove: noop, offsetWidth: 500 }) },
  });
  const mount = vm.runInNewContext([transport, read('desktop_ui.js'), read('http_adapter.js'), read('agy_adapter.js'), 'mountAgyCrossmemPanel'].join('\n'), ctx);
  const panel = mount({ getActiveConversationId: () => active, getSavedLanguage: () => 'en', toolkit: { closePopovers: noop } });
  t.after(() => panel.dispose());
  await panel.open('compact');
  const a = api.compactAnalyze({ sessionUid: 'agy:a' }, p => events.push('a' + p.done));
  active = 'b';
  panel.onRouteChange();
  state.overview.features = {};
  await panel.open('compact');
  const b = api.compactAnalyze({ sessionUid: 'agy:b' }, p => events.push('b' + p.done));
  for (const uid of ['agy:b', 'agy:a']) {
    pending.get(uid).notify(progress(uid === 'agy:a' ? 2 : 1));
    pending.get(uid).resolve({ ok: true, plan: { sessionUid: uid }, handoffDraft: { sessionUid: uid, fullText: uid } });
    await nextTick();
  }
  const [first, second] = await Promise.all([a, b]);
  assert.deepEqual(events, ['agy:b', 'b1', 'a2']);
  assert.equal(first.plan.sessionUid, 'agy:a');
  assert.equal(second.plan.sessionUid, 'agy:b');
  const move = draft => api.moveToNewChat('payload', { sessionUid: draft.sessionUid, draft });
  assert.equal((await move(first.handoffDraft)).ok, false);
  const revised = await api.compactCompile({ plan: first.plan });
  active = 'a';
  panel.onRouteChange();
  assert.equal((await move(first.handoffDraft)).ok, false);
  assert.equal((await move(revised.handoffDraft)).ok, true);
  assert.deepEqual(copied, ['payload']);
  assert.deepEqual(log, [['39229', '/api/compact/plan'], ['39228', '/api/compact/plan'],
    ['39229', '/api/compact/compile'], ['39229', '/api/chronicle/save']]);
  assert.equal(ctx.timers.size, 0);
});
