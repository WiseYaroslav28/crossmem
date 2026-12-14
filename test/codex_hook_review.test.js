import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Run only the renderer adapter in a private realm. No daemon, profile, filesystem
// writes, Electron, or real native actions are involved in these tests.
const source = fs.readFileSync(new URL('../src/desktop_ui.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('../src/codex_topbar_runtime.js', import.meta.url), 'utf8');
function renderer() {
  const window = new EventTarget();
  const visible = { isConnected: true, getBoundingClientRect: () => ({ width: 22, height: 22 }) };
  const picker = { ...visible };
  const popups = [];
  const buttons = [];
  const clicks = [];
  const document = {
    body: {},
    querySelectorAll(selector) {
      if (selector === 'button[aria-label]') return buttons;
      if (selector.includes('data-composer-navigation-target')) return [picker];
      if (selector.includes('role="dialog"')) return popups;
      throw new Error('Unexpected selector ' + selector);
    },
  };
  const show = (title) => {
    const dialog = { ...visible, getAttribute: () => null, querySelector: selector => selector.startsWith('h1') ? { textContent: title } : null };
    popups.push(dialog);
    return dialog;
  };
  const add = (label, onClick, excluded = false) => {
    buttons.push({
      ...visible, getAttribute: () => label, closest: () => excluded,
      parentElement: { matches: () => false, querySelector: () => picker },
      click() { clicks.push(label); onClick?.(); },
    });
  };
  let mutation, expire, retry;
  const context = {
    window, document, URLSearchParams,
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe(target) { assert.equal(target, document.body); mutation = this.fn; }
      disconnect() { mutation = null; }
    },
    setTimeout(fn, ms) { if (ms === 850) retry = fn; else expire = fn; return fn; },
    clearTimeout(id) { if (id === retry) retry = null; if (id === expire) expire = null; },
  };
  vm.runInNewContext(source.replace('globalScope.mountCrossmemCodexTopbar =',
    'globalScope.review = createCodexHookReview(); globalScope.mountCrossmemCodexTopbar ='), context);
  return {
    window, review: window.review, clicks, picker, add, show, retry: () => retry?.(),
    focus: () => window.dispatchEvent(new Event('focus')), change: () => mutation?.(), expire: () => expire?.(),
    observing: () => !!mutation,
  };
}

test('Codex shows only its native review dialog and rechecks on focus and close', async () => {
  const view = renderer();
  const events = [];
  let dialog;
  view.add('Проверить хуки', () => { dialog = view.show('Проверка хуков'); });
  view.add('Разрешить все');
  view.add('Allow selected');
  view.add('Review hooks', null, true);
  const opened = await view.review.open({
    onReturn: () => events.push('check'),
    onLeave: () => events.push('hide'),
    onRestore: () => events.push('restore'),
  });
  assert.equal(opened, true);
  assert.deepEqual(view.clicks, ['Проверить хуки']);
  assert.deepEqual(events, ['hide']);
  view.focus();
  await Promise.resolve();
  dialog.isConnected = false;
  view.change();
  assert.equal(view.observing(), false);
  view.focus();
  await Promise.resolve();
  assert.deepEqual(events, ['hide', 'check', 'restore', 'check']);
});

test('Codex refuses ambiguous, obsolete and approval controls, restores after failed navigation', async () => {
  const view = renderer();
  for (const label of ['Allow all', 'Trust', 'Review hooks now', 'Разрешить выбранные']) view.add(label);
  assert.equal(await view.review.open(), false);
  view.add('Review hooks');
  view.add('Review hooks');
  assert.equal(await view.review.open(), false);
  assert.deepEqual(view.clicks, []);

  const changed = renderer();
  changed.add('Review hooks', () => changed.show('Other dialog'));
  let restored = false;
  const result = changed.review.open({ onRestore: () => { restored = true; } });
  changed.expire();
  assert.equal(await result, false);
  assert.equal(restored, true);
});

test('Codex settings fallback checks the registered route and limits navigation to local user hooks', async () => {
  const view = renderer();
  let routeChange;
  const router = {
    routes: [{ path: '/settings', children: [] }], state: { location: { pathname: '/' } },
    subscribe(fn) { routeChange = fn; return () => { routeChange = null; }; },
    navigate(path) {
      view.clicks.push(path);
      this.state.location = new URL(path, 'app://local');
      view.show('User config');
    },
  };
  view.picker.__reactFiber$mock = { memoizedProps: { value: { router, navigator: {} } } };
  assert.equal(await view.review.open(), false);
  assert.deepEqual(view.clicks, []);
  router.routes[0].children.push({ path: 'hooks-settings' });
  view.add('Review hooks'); // Could still contain the old one-hook list after installation.
  let checks = 0;
  assert.equal(await view.review.open({ onReturn: () => checks++, refreshHooks: true }), true);
  assert.deepEqual(view.clicks, ['/settings/hooks-settings?hostId=local&source=user']);
  router.state.location = { pathname: '/' };
  routeChange();
  assert.equal(routeChange, null);
  await Promise.resolve();
  assert.equal(checks, 1);
});

test('Codex renderer cleanup cancels the review observer and focus listeners', async () => {
  const view = renderer();
  view.add('Review hooks', () => view.show('Review hooks'));
  let calls = 0;
  assert.equal(await view.review.open({ onReturn: () => calls++ }), true);
  view.review.destroy();
  view.focus();
  view.change();
  assert.equal(view.observing(), false);
  await Promise.resolve();
  assert.equal(calls, 0);
});

test('Desktop without a composer icon uses the local settings dialog, even alongside a nonmodal panel', async () => {
  const view = renderer();
  const messages = [];
  view.show('Existing chat panel');
  view.window.top = view.window;
  view.window.electronBridge = {};
  view.window.postMessage = (data, origin) => messages.push([{ ...data }, origin]);
  let restored = 0, checked = 0;
  const pending = view.review.open({ onRestore: () => restored++, onReturn: () => checked++ });
  assert.deepEqual(messages, [[{
    type: 'navigate-to-route', path: '/settings/hooks-settings?hostId=local&source=user',
  }, '/']]);
  const overlay = view.show('Settings');
  overlay.matches = sel => sel === '.settings-dialog';
  view.change();
  assert.equal(await pending, true);
  view.expire();
  assert.equal(restored, 0);
  overlay.hidden = true;
  view.change();
  await Promise.resolve();
  assert.equal(restored, 1);
  assert.equal(checked, 1);
});

test('A stale composer control retries only the fixed settings path, never an approval button', async () => {
  const view = renderer();
  view.window.top = view.window;
  view.window.electronBridge = {};
  view.window.postMessage = data => view.clicks.push(data.path);
  view.add('Review hooks');
  view.add('Allow selected');
  const pending = view.review.open();
  view.retry();
  view.expire();
  assert.equal(await pending, false);
  assert.deepEqual(view.clicks, ['Review hooks', '/settings/hooks-settings?hostId=local&source=user']);
});

test('No cross-frame routing, and a modal already open is left alone', async () => {
  const view = renderer();
  view.window.top = {};
  view.window.electronBridge = {};
  view.window.postMessage = () => view.clicks.push('unexpected');
  assert.equal(await view.review.open(), false);
  view.window.top = view.window;
  view.show('Other').getAttribute = name => name === 'aria-modal' ? 'true' : null;
  assert.equal(await view.review.open(), false);
  assert.deepEqual(view.clicks, []);
});
