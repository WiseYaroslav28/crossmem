import './isolate-home.js';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import uiBundle from '../src/ui_bundle.cjs';
import { buildInjectedTopbarBundle } from '../src/codex_launcher.js';

// Use real CJS loads from the disposable test home. Updating the assembler
// must not depend on restarting the launcher or changing the checkout.
async function widgetFixture() {
  const dir = path.join(fs.mkdtempSync(path.join(process.env.HOME, 'widget-')), 'src');
  fs.mkdirSync(path.join(dir, 'ui'), { recursive: true });
  const original = new URL('../src/codex_launcher.js', import.meta.url);
  const launcher = fs.readFileSync(original, 'utf8').replace(/from '(\.\/[^']+)'/g, (text, dependency) =>
    dependency === './ui_i18n.js' ? text : "from '" + new URL(dependency, original).href + "'");
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const name of ['ui_bundle.cjs', 'ui_i18n.js', ...uiBundle.desktopFiles, 'codex_topbar_runtime.js']) {
    fs.copyFileSync(new URL(name, original), path.join(dir, name));
  }
  const file = path.join(dir, 'codex_launcher.js');
  fs.writeFileSync(file, launcher);
  return { dir, launcher: await import(pathToFileURL(file).href) };
}

test('idle Codex attachment is event-driven, reconnects once after 4s and cancels pending work on stop', async t => {
  const { dir, launcher } = await widgetFixture();
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const advance = async ms => {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  };
  const original = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  t.after(() => Object.assign(globalThis, original));
  const sockets = [], requests = [], probes = [], watches = new Set();
  let revision = 0, stamp = 0, injections = 0, healthChanges = 0, lastInjection;
  const readFileSync = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    const contents = readFileSync(file, ...args);
    if (revision && path.basename(String(file)) === 'context.js' && typeof contents === 'string') {
      return contents + '\n    // test revision ' + revision + '\n';
    }
    return contents;
  });
  const statSync = fs.statSync;
  const stats = t.mock.method(fs, 'statSync', (file, ...args) => {
    const stat = statSync(file, ...args);
    // Simulate an editor saving the UI without touching the checkout.
    if (stamp && path.basename(String(file)) === 'context.js') stat.mtimeMs += stamp;
    return stat;
  });
  t.mock.method(fs, 'watch', (dir, options, listener) => {
    const watcher = new EventEmitter();
    watcher.dir = path.basename(dir);
    watcher.on('change', listener);
    watcher.unref = () => watcher;
    watcher.close = () => { if (watches.delete(watcher)) watcher.emit('close'); };
    watches.add(watcher);
    return watcher;
  });
  globalThis.fetch = async url => {
    probes.push(url);
    return { ok: true, json: async () => [{ type: 'page', webSocketDebuggerUrl: 'ws://fixture' }] };
  };
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    constructor() {
      super();
      sockets.push(this);
      this.readyState = 1;
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send(raw) {
      const { id, method, params } = JSON.parse(raw);
      requests.push(method);
      if (params.expression === 'window.__crossmemCdpHealthChanged?.()') healthChanges++;
      if (params.expression?.includes('(function bootstrapCrossmemCdpTopbar()')) {
        injections++;
        lastInjection = params.expression;
      }
      const firstMount = sockets.length === 1 && params.expression?.startsWith('Boolean(window.__crossmemCodexTopbarAlive');
      const data = JSON.stringify({ id, result: { result: { value: !firstMount } } });
      queueMicrotask(() => this.dispatchEvent(Object.assign(new Event('message'), { data })));
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
  };

  const session = await launcher.attachCodexCdpTopbar({ db: {}, disableAutoUpdate: true });
  t.after(() => session.stop());
  assert.ok(session.isConnected());
  assert.ok(requests.includes('Runtime.evaluate'));
  async function idle() {
    const before = requests.length;
    stats.mock.resetCalls();
    await advance(60_000);
    assert.equal(requests.length, before, 'no periodic CDP calls');
    assert.equal(stats.mock.calls.filter(({ arguments: [file] }) => String(file).endsWith('ui_i18n.js')).length,
      0, 'no periodic widget stamp reads');
  }
  await idle();
  assert.equal(probes.length, 1);
  assert.deepEqual([...watches].map(w => w.dir).sort(), ['src', 'ui']);
  const ui = [...watches].find(w => w.dir === 'ui');
  assert.equal(injections, 1);
  ui.emit('change', 'change', 'context.js');
  await advance(250);
  assert.equal(injections, 1, 'an unchanged stamp does not cause a reload');
  stamp++;
  ui.emit('change', 'change', 'context.js');
  await advance(250);
  assert.equal(injections, 1, 'changed mtime alone does not cause a reload');
  stamp++;
  revision++;
  ui.emit('change', 'change', 'unrelated.js');
  await advance(250);
  assert.equal(injections, 1, 'unrelated file ignored');
  ui.emit('change', 'rename', 'context.js');
  ui.emit('change', 'change', 'context.js');
  await advance(200);
  assert.equal(injections, 1, 'burst is debounced');
  await advance(50);
  assert.equal(injections, 2, 'one hot reload per saved revision');
  ui.emit('change', 'change', 'context.js');
  await advance(250);
  assert.equal(injections, 2, 'same saved revision ignored');

  const src = [...watches].find(w => w.dir === 'src');
  const builder = path.join(dir, 'ui_bundle.cjs');
  const originalBuilder = fs.readFileSync(builder, 'utf8');
  const before = launcher.buildHttpHostTopbarBundle('codex');
  const update = async (watcher, name, source) => {
    fs.writeFileSync(path.join(dir, watcher.dir === 'ui' ? 'ui' : '.', name), source);
    watcher.emit('change', 'rename', name);
    await advance(250);
  };
  fs.writeFileSync(path.join(dir, 'ui', 'extra.js'), '// extra module');
  await update(src, 'ui_bundle.cjs', originalBuilder + `
    styles.push('ui/extra.css');
    desktopModules.push('ui/extra.js');
    desktopFiles.push('ui/extra.css', 'ui/extra.js');
  `);
  assert.equal(injections, 2, 'incomplete update is ignored while the new stylesheet is missing');
  fs.appendFileSync(path.join(dir, 'ui_i18n.js'), '\n// new dictionary revision\n');
  await launcher.refreshHostWidgetI18n();
  assert.ok(launcher.buildHttpHostTopbarBundle('codex') === before);
  await update(ui, 'extra.css', '.new-widget { color: lime }');
  assert.equal(injections, 3, 'the existing watcher picks up a newly declared source');
  assert.ok(lastInjection.includes('.new-widget'));
  await update(ui, 'extra.css', '.revised-widget { color: salmon }');
  assert.equal(injections, 4);
  assert.ok(lastInjection.includes('.revised-widget'));
  await update(ui, 'extra.js', '// revised module');
  assert.equal(injections, 5);
  assert.ok(lastInjection.includes('// revised module'));
  const working = launcher.buildHttpHostTopbarBundle('codex');
  assert.ok(working.code.includes('.revised-widget'));
  for (const broken of [
    'module.exports = {',
    originalBuilder + "\nmodule.exports.desktopSource = () => 'function mountCrossmemUnifiedUi() {} /* @crossmem-styles */';",
    originalBuilder + "\nmodule.exports.desktopSource = () => 'function mountCrossmemUnifiedUi() {';",
  ]) {
    await update(src, 'ui_bundle.cjs', broken);
    assert.equal(injections, 5, 'broken revisions never reach the renderer');
    assert.ok(launcher.buildHttpHostTopbarBundle('codex') === working);
    assert.throws(() => launcher.buildHttpHostTopbarBundle('codex', { port: 44444 }));
  }
  await update(src, 'ui_bundle.cjs', originalBuilder);
  assert.equal(injections, 6, 'a repaired builder recovers without reconnecting');
  assert.ok(!lastInjection.includes('.revised-widget'));
  stats.mock.resetCalls();
  await update(ui, 'extra.css', '.removed {}');
  assert.equal(stats.mock.calls.length, 0, 'removed source is no longer watched');
  await idle();

  assert.equal(requests.filter(m => m === 'Runtime.addBinding').length, 1);
  const payload = JSON.stringify({ id: 'cm_v2_5', method: 'getOverview', params: {} });
  const data = JSON.stringify({ method: 'Runtime.bindingCalled',
    params: { executionContextId: 11, name: '__crossmemCdpCall', payload } });
  for (let i = 0; i < 100; i++) sockets[0].dispatchEvent(Object.assign(new Event('message'), { data }));
  await advance(0);
  assert.equal(session.getOverviewStats().received, 1);
  assert.equal(session.getOverviewStats().duplicates, 99);
  // Legacy focus listeners used their own cm_N IDs, whose callback maps
  // disappeared on hot reload. Do not run their reads or post large replies.
  const count = requests.length;
  for (let i = 0; i < 171; i++) {
    sockets[0].dispatchEvent(Object.assign(new Event('message'), { data: data.replace('cm_v2_5', 'cm_' + i) }));
  }
  await advance(0);
  assert.equal(session.getOverviewStats().obsolete, 171);
  assert.equal(session.getOverviewStats().received, 1);
  assert.equal(requests.length, count);
  await advance(400);
  assert.equal(healthChanges, 1, 'one health event for a burst of obsolete and duplicate calls');
  sockets[0].dispatchEvent(Object.assign(new Event('message'), { data }));
  await advance(1000);
  assert.equal(healthChanges, 1, 'same level does not trigger more diagnostics');

  sockets[0].close();
  assert.equal(session.isConnected(), false);
  await advance(3999);
  assert.equal(probes.length, 1);
  await advance(1);
  assert.ok(session.isConnected());
  await idle();
  assert.equal(sockets.length, 2);
  assert.equal(probes.length, 2);
  assert.equal(requests.filter(m => m === 'Runtime.addBinding').length, 2);
  assert.equal(watches.size, 2, 'reconnect does not duplicate directory watchers');

  sockets[1].close();
  await advance(3999);
  session.stop();
  await idle();
  assert.equal(sockets.length, 2);
  assert.equal(probes.length, 2);
  assert.equal(watches.size, 0);
});

test('CDP snapshots run one active and one latest read per method without holding commands', async () => {
  const source = buildInjectedTopbarBundle();
  const requests = [];
  const window = {
    __crossmemCdpCall: value => requests.push(JSON.parse(value)),
    mountCrossmemCodexTopbar: api => api,
  };
  vm.runInNewContext(source.slice(source.indexOf('(function bootstrapCrossmemCdpTopbar()')),
    { window, setTimeout, clearTimeout });
  const api = window.__crossmemCodexInstance;
  const reads = Array.from({ length: 100 }, (_, i) => api.getOverview({ sessionUid: 'codex:' + i }));
  const cards = [api.getChronicle({}), api.getChronicle({})];
  const write = api.saveCard({ title: 'checkpoint' });
  assert.deepEqual(requests.map(r => r.method), ['getOverview', 'getChronicle', 'saveCard']);
  requests.forEach(r => window.__crossmemCdpResolve(r.id, true, { ok: true }));
  await write;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 5);
  assert.equal(requests[3].params.sessionUid, 'codex:99');
  requests.slice(3).forEach(r => window.__crossmemCdpResolve(r.id, true, { ok: true }));
  assert.equal((await Promise.all(reads)).filter(r => r.superseded).length, 98);
  assert.ok((await Promise.all(cards)).every(r => r.ok));
});

test('a hot reload still resolves in-flight calls and cancels the old trailing snapshot', async () => {
  const source = buildInjectedTopbarBundle();
  const requests = [];
  const window = {
    __crossmemCdpCall: value => requests.push(JSON.parse(value)),
    mountCrossmemCodexTopbar: api => api,
  };
  const mount = () => vm.runInNewContext(source.slice(source.indexOf('(function bootstrapCrossmemCdpTopbar()')),
    { window, setTimeout, clearTimeout });
  mount();
  const old = window.__crossmemCodexInstance;
  const first = old.getOverview({}), queued = old.getOverview({});
  mount();
  const active = window.__crossmemCodexInstance.getOverview({});
  assert.deepEqual(requests.map(r => r.id), ['cm_v2_1', 'cm_v2_2']);
  for (const req of requests) window.__crossmemCdpResolve(req.id, true, { ok: true });
  assert.ok((await first).ok);
  assert.ok((await active).ok);
  assert.ok((await queued).superseded);
  assert.ok((await old.getOverview({})).superseded);
  assert.equal(requests.length, 2);
});
