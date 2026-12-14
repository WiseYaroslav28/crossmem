import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';
import uiBundle from '../src/ui_bundle.cjs';
import { renderBrowserI18nScript, UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

const script = new vm.Script(renderBrowserI18nScript() + '\n' + uiBundle.unifiedSource());
const a = 'codex:first', b = 'codex:second';
const response = (sessionUid, extra = {}) => ({
  ok: true, hostSource: sessionUid.split(':')[0], activeSession: { sessionUid, projectKey: 'project' }, ...extra,
});

// Run actual controller and button callbacks with no browser, files or live RPCs.
class Element {
  children = [];
  style = { setProperty() {} };
  classList = { add() {} };
  setAttribute(key, value) { this[key] = value; }
  addEventListener(key, handler) { this[key] = handler; }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); }
  set innerHTML(_) { this.replaceChildren(); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelector(selector) {
    if (!selector.startsWith('#')) return null;
    return this.children.find(n => n.id === selector.slice(1));
  }
  action(key) {
    if (this['data-action'] === key) return this;
    for (const child of this.children) {
      const match = child.action?.(key);
      if (match) return match;
    }
  }
}
function pending() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function mount(t, adapter = {}, options = {}) {
  const root = new Element();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new Element(), body: new Element(),
    createElement: () => new Element(), createDocumentFragment: () => new Element(),
    createTextNode: textContent => ({ textContent }),
  });
  const timers = new Map(), reads = [];
  let notify, renders = 0;
  script.runInNewContext({
    window, document, AbortController, navigator: { language: 'en' },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  });
  const ui = window.mountCrossmemUnifiedUi({
    getOverview(params) {
      const task = pending();
      reads.push({ params, ...task });
      return task.promise;
    },
    getChronicle: async () => ({ ok: true }),
    subscribeEvents(fn) { notify = fn; },
    ...adapter,
  }, {
    root, initialView: 'settings', hideTopbar: true, allowSessionPicker: false,
    hostSource: 'codex', onStateSync() { ++renders; }, ...options,
  });
  t.after(() => ui.dispose());
  return {
    ui, root, window, reads, notify, timers,
    renders: () => renders, toast: () => document.body.querySelector('#cm-toast')?.textContent,
    debounce() {
      const matches = [...timers].filter(([, ms]) => ms === 250);
      assert.equal(matches.length, 1);
      const fn = matches[0][0];
      timers.delete(fn);
      return fn();
    },
  };
}

test('mount, pinned route, context view, focus and simultaneous reads share one ongoing overview', async t => {
  const f = mount(t);
  f.ui.setContext({ sessionUid: a });
  const init = f.ui.init();
  const request = f.ui.loadOverview(true);
  f.ui.setView('context');
  f.window.dispatchEvent(new Event('focus'));
  const focus = f.debounce();
  await settle();
  assert.equal(f.reads.length, 1);
  assert.equal(f.reads[0].params.sessionUid, a);
  assert.equal(f.ui.state.busy, true, 'a completed silent chronicle read cannot release a foreground overview');
  f.reads[0].resolve(response(a));
  await Promise.all([init, focus, request]);
  assert.equal(f.ui.state.busy, false);
  assert.equal(f.ui.state.overview.activeSession.sessionUid, a);
  const next = f.ui.loadOverview(true);
  assert.equal(f.reads.length, 2, 'no results cached after completion');
  f.reads[1].resolve(response(a));
  await next;
});

test('returning to a pane starts a new request and obsolete failures cannot show a toast or clear busy', async t => {
  const f = mount(t);
  for (const sessionUid of [a, b, a]) f.ui.setContext({ sessionUid });
  const firstVisit = f.reads[0], otherPane = f.reads[1];
  const init = f.ui.init();
  await settle();
  assert.deepEqual(f.reads.map(r => r.params.sessionUid), [a, b, a]);
  const before = f.renders();
  firstVisit.reject(Error('CrossMem bridge timeout: getOverview'));
  otherPane.resolve({ ok: false, error: 'Stale error' });
  await settle();
  assert.equal(f.renders(), before);
  assert.equal(f.toast(), undefined);
  assert.equal(f.ui.state.busy, true);
  f.reads[2].resolve(response(a));
  await init;
  assert.equal(f.ui.state.busy, false);
  assert.equal(f.ui.state.switchingChat, false);
  assert.equal(f.ui.state.sessionUid, a);
});

test('a new empty chat, a different host and a changed project have distinct request identities', async t => {
  const f = mount(t);
  f.ui.setContext({ sessionUid: a });
  f.ui.setContext({ isNewEmptyChat: true });
  f.ui.setContext({ hostSource: 'agy', isNewEmptyChat: true });
  assert.deepEqual(f.reads.map(r => [r.params.hostSource, r.params.sessionUid, r.params.isNewEmptyChat]),
    [['codex', a, false], ['codex', '', true], ['agy', '', true]]);
  for (const task of f.reads) task.resolve(response(task.params.sessionUid || 'agy:empty'));
  const picker = mount(t, {}, { allowSessionPicker: true, initialSessionUid: a, initialProjectKey: 'one' });
  const one = picker.ui.loadOverview(true);
  picker.ui.state.projectKey = 'two';
  const two = picker.ui.loadOverview(true);
  assert.deepEqual(picker.reads.map(r => r.params.projectKey), ['one', 'two']);
  picker.reads[1].resolve(response(a, { version: 'fresh' }));
  picker.reads[0].resolve(response(a, { version: 'old' }));
  await Promise.all([one, two]);
  assert.equal(picker.ui.state.overview.version, 'fresh');
});

test('a settings write always reads back fresh data even with an identical read in progress', async t => {
  const writes = [];
  const f = mount(t, {
    async saveConfig(patch) { writes.push(patch); return { ok: true }; },
  }, { hostSource: 'agy' });
  await f.ui.init(response('agy:one'));
  const old = f.ui.loadOverview(true);
  f.root.action('enable-auto-memory').click();
  await settle();
  assert.equal(writes[0].injectMode, 'every_turn');
  assert.equal(f.reads.length, 2);
  const fresh = f.ui.loadOverview(true);
  assert.equal(f.reads.length, 2, 'background work joins the post-save request');
  f.reads[1].resolve(response('agy:one', { config: { chronicle: { injectMode: 'every_turn' } } }));
  await fresh;
  f.reads[0].reject(Error('CrossMem bridge timeout: getOverview'));
  await old;
  assert.equal(f.toast(), undefined);
  assert.equal(f.ui.state.overview.config.chronicle.injectMode, 'every_turn');
});

test('only opening Models requests missing AGY choices, once per panel', async t => {
  let attempts = 0;
  const f = mount(t, {
    async refreshCliStatus() {
      attempts++;
      return { ok: true, cliTools: { agy: { installed: true, models: [{ id: 'fresh' }] } } };
    },
  });
  await f.ui.init(response(a, { cliTools: { agy: { installed: true } } }));
  f.ui.setView('settings');
  await settle();
  assert.equal(attempts, 0);
  f.ui.setView('settings', { settingsTab: 'models' });
  await settle();
  assert.equal(attempts, 1);
  assert.equal(f.ui.state.overview.cliTools.agy.models[0].id, 'fresh');
  f.ui.setView('settings', { settingsTab: 'models' });
  await settle();
  assert.equal(attempts, 1);
});

test('CLI refresh waits for the result, keeps the last list on failure and allows a retry', async t => {
  const attempts = [];
  const f = mount(t, {
    refreshCliStatus() {
      const request = pending();
      attempts.push(request);
      return request.promise;
    },
  });
  const old = { agy: { installed: false } };
  await f.ui.init(response(a, { cliTools: old }));
  f.ui.setView('settings', { settingsTab: 'models' });
  const button = () => f.root.action('refresh-cli-status');
  const request = button().click();
  assert.equal(button().disabled, true);
  await button().click();
  assert.equal(attempts.length, 1);
  attempts[0].reject(Error('CrossMem bridge timeout: refreshCliStatus'));
  await request;
  assert.equal(button()['aria-busy'], 'false');
  assert.equal(f.toast(), UI_STRINGS.en.overviewTimeout);
  assert.equal(f.ui.state.overview.cliTools, old);
  const failure = button().click();
  attempts[1].resolve({ ok: false, error: 'Unavailable' });
  await failure;
  assert.match(f.toast(), /Unavailable/);
  assert.equal(f.ui.state.overview.cliTools, old);
  const retry = button().click();
  const fresh = { agy: { installed: true, models: [{ id: 'new' }] } };
  attempts[2].resolve({ ok: true, cliTools: fresh });
  await retry;
  assert.equal(f.ui.state.overview.cliTools, fresh);
  assert.equal(f.ui.state.cliRefreshing, false);
  assert.ok(!button().disabled);
});

test('a burst of database changes during an older request triggers one deferred read', async t => {
  const f = mount(t);
  const old = f.ui.loadOverview(true);
  f.notify('db_change');
  f.notify('db_change');
  const events = f.debounce();
  assert.equal(f.reads.length, 1);
  f.reads[0].resolve(response(a));
  await old;
  await settle();
  assert.equal(f.reads.length, 2);
  f.reads[1].resolve(response(a, { version: 'latest' }));
  await events;
  assert.equal(f.ui.state.overview.version, 'latest');
  assert.equal(f.reads.length, 2);
});

test('a pushed context sample survives a late overview response and the subscription stays live', async t => {
  const subscriptions = [];
  const f = mount(t, {
    subscribeContextUsage(params, callback) {
      const sub = { params, callback, disposed: false };
      subscriptions.push(sub);
      return () => { sub.disposed = true; };
    },
  });
  f.ui.state.pinnedLiveRoute = true;
  await f.ui.init(response(a));
  const delayed = f.ui.loadOverview(true);
  const sample = { available: true, percent: 12, tokensUsed: 1200, contextLimit: 10000, hasExactTokens: true };
  subscriptions[0].callback({ ok: true, sessionUid: a, contextUsage: sample });
  f.reads[0].resolve(response(a, { activeSession: { sessionUid: a, isNewEmptyChat: true },
    contextUsage: { ...sample, percent: 80, tokensUsed: 8000 } }));
  await delayed;
  assert.equal(f.ui.state.overview.contextUsage.percent, 12);
  assert.equal(f.ui.state.overview.activeSession.isNewEmptyChat, false);
  assert.equal(subscriptions.length, 1);
  assert.equal(subscriptions[0].disposed, false);
});

test('current RPC failures remain visible, bridge timeouts use the active locale and retry guidance', async t => {
  const f = mount(t);
  for (const { code } of UI_LANGS) {
    f.ui.setLang(code, { persist: false });
    const request = f.ui.loadOverview(true);
    f.reads.at(-1).reject(Error('CrossMem bridge timeout: getOverview'));
    await request;
    assert.ok(UI_STRINGS[code].overviewTimeout?.trim(), code);
    assert.equal(f.toast(), UI_STRINGS[code].overviewTimeout);
    assert.doesNotMatch(f.toast(), /getOverview|bridge timeout/i);
  }
  f.ui.setLang('ru', { persist: false });
  const timeout = f.ui.loadOverview(true);
  f.reads.at(-1).resolve({ ok: false, error: 'CrossMem bridge timeout: getOverview' });
  await timeout;
  assert.match(f.toast(), /Повторите попытку/);
  const failure = f.ui.loadOverview(true);
  f.reads.at(-1).reject(Error('Database unavailable'));
  await failure;
  assert.match(f.toast(), /Database unavailable/);
});

test('disposing a pending mount prevents late errors, renders, follow-up requests and events', async t => {
  let chronicleCalls = 0;
  const f = mount(t, { getChronicle() { ++chronicleCalls; } }, { initialView: 'chronicle' });
  const init = f.ui.init();
  f.notify('db_change');
  f.ui.dispose();
  const before = f.renders();
  f.notify('db_change');
  f.reads[0].reject(Error('CrossMem bridge timeout: getOverview'));
  await init;
  assert.equal(f.toast(), undefined);
  assert.equal(f.renders(), before);
  assert.equal(f.ui.state.busy, false);
  assert.equal(chronicleCalls, 0);
  assert.equal(f.timers.size, 0);
});
