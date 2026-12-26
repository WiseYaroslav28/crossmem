import './isolate-home.js';
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';

// Only the test daemon's loopback HTTP server is real. Neither code path
// probes a desktop or starts an IDE, even on a failed attachment.
async function fixture(t, { includeActivate = true } = {}) {
  const calls = [], stopped = [], activated = [];
  const connect = kind => options => {
    const gate = Promise.withResolvers();
    calls.push({ kind, options, fail: gate.reject, finish(ok = true) {
      gate.resolve(ok ? {
        ok: true, port: options.port, appInfo: { found: true },
        isConnected: () => true, stop: () => stopped.push(options.port),
      } : { ok: false, error: 'fake offline' });
    } });
    return gate.promise;
  };
  const listen = t.mock.method(http, 'createServer');
  const codexLauncher = {
    attach: connect('attach'),
    launch: connect('launch'),
    ...(includeActivate ? {
      activate: async (opts) => {
        activated.push(opts.port);
        return { ok: true, activated: true, method: 'mock' };
      },
    } : {}),
  };
  const daemon = await startCrossmemCoreDaemon({
    port: 0, dbPath: ':memory:', autoShutdown: false,
    disableCodexAutoAttach: true, disableAutoUpdate: true, disableResourceWatchdog: true,
    disableKbWatcher: true, disableChronicleWatcher: true, disableCliBroker: true, skipSkillSync: true,
    codexLauncher,
  });
  t.after(() => daemon.shutdown());
  const server = listen.mock.calls[0].result;
  listen.mock.restore();
  async function begin(action, params = {}) {
    // Wait until this request has reached its handler, without arbitrary
    // wall-clock delays or releasing the blocked launcher.
    const entered = Promise.withResolvers();
    server.once('request', req => req.once('end', entered.resolve));
    const reply = fetch(daemon.url + '/api/codex/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ port: 41823, ...params }),
    }).then(res => res.json()).catch(() => ({ closed: true }));
    await entered.promise;
    await nextTurn();
    return { reply };
  }
  return { calls, stopped, activated, begin, shutdown: daemon.shutdown };
}

test('overlapping Codex attach and launch share a single socket and preserve explicit restart', async t => {
  const { calls, stopped, activated, begin, shutdown } = await fixture(t);
  const a = await begin('attach');
  const b = await begin('attach');
  const c = await begin('launch');
  assert.equal(calls.length, 1);
  calls[0].finish();
  assert.ok((await a.reply).ok);
  assert.ok((await b.reply).ok);
  assert.ok((await c.reply).alreadyAttached);
  assert.deepEqual(activated, [41823]);
  assert.equal(calls.length, 1);
  const d = await begin('launch', { restart: true });
  const e = await begin('launch', { restart: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.restart, true);
  assert.deepEqual(stopped, [41823]);
  calls[1].finish();
  assert.ok((await d.reply).ok);
  assert.ok((await e.reply).ok);
  await shutdown();
  assert.deepEqual(stopped, [41823, 41823]);
});

test('mocked codexLauncher without activate never falls back to real OS window activation', async t => {
  const { calls, activated, begin, shutdown } = await fixture(t, { includeActivate: false });
  const a = await begin('attach');
  calls[0].finish();
  assert.ok((await a.reply).ok);
  const b = await begin('launch');
  const res = await b.reply;
  assert.equal(res.ok, true);
  assert.equal(res.alreadyAttached, true);
  assert.deepEqual(activated, []);
  await shutdown();
});

test('unsuccessful attach-only requests never consume or race a queued launch', async t => {
  const { calls, begin } = await fixture(t);
  const attach = await begin('attach');
  const launch = await begin('launch', { userDataDir: 'fixture' });
  assert.equal(calls.length, 1);
  calls[0].finish(false);
  assert.equal((await attach.reply).ok, false);
  assert.deepEqual(calls.map(c => c.kind), ['attach', 'launch']);
  assert.equal(calls[1].options.userDataDir, 'fixture');
  calls[1].finish();
  assert.ok((await launch.reply).ok);
});

test('a rejected connection allows the next port to attach and ignores old disconnect callbacks', async t => {
  const { calls, stopped, begin, shutdown } = await fixture(t);
  const initial = await begin('launch');
  calls[0].finish();
  assert.ok((await initial.reply).ok);
  const replacement = await begin('attach', { port: 41824 });
  const retry = await begin('launch', { port: 41824 });
  assert.deepEqual(stopped, [41823]);
  assert.equal(calls.length, 2);
  calls[1].fail(new Error('fake socket failure'));
  assert.equal((await replacement.reply).ok, false);
  calls[2].finish();
  assert.ok((await retry.reply).ok);
  calls[0].options.onDisconnected();
  await shutdown();
  assert.deepEqual(stopped, [41823, 41824]);
});

test('shutdown stops a late Codex socket and suppresses the queued replacement', async t => {
  const { calls, stopped, begin, shutdown } = await fixture(t);
  const launch = await begin('launch');
  const attach = await begin('attach', { port: 41824 });
  assert.equal(calls.length, 1);
  await shutdown();
  calls[0].finish();
  await Promise.all([launch.reply, attach.reply]);
  await nextTurn();
  assert.deepEqual(stopped, [41823]);
  assert.equal(calls.length, 1);
});
