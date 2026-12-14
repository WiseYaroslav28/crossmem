// Isolate before loading either the database or the desktop discovery code, even
// when this file is run directly via node --test.
import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';
import { discoverSourceLocations, loadConfig, resolveEffectiveConfig } from '../src/config.js';

test('Codex activation writes all four events only in the requested isolated profile', async () => {
  const root = process.env.HOME;
  assert.match(path.basename(root), /^cm-test-home-/);
  const codex = path.join(root, '.codex');
  const hooks = path.join(codex, 'hooks.json');
  assert.equal(discoverSourceLocations(loadConfig()).codex.hooksJson, hooks);
  fs.mkdirSync(codex, { recursive: true });
  assert.equal(fs.existsSync(hooks), false);
  const before = loadConfig();
  const bridge = createCrossmemHostBridge({ hostSource: 'codex' });
  const request = { targetIde: 'codex', injectMode: 'every_turn' };
  try {
    // A missing file must short-circuit before spawning any Codex process.
    const absent = await bridge.handle('verifyCodexHooks', { force: true });
    assert.equal(absent.state, 'not_installed');
    assert.equal(absent.probedLive, false);
    const saved = await bridge.handle('saveConfig', request);
    assert.equal(saved.ok, true);
    assert.equal(saved.activeProfile, 'codex');
    const after = loadConfig();
    assert.equal(resolveEffectiveConfig(after, 'codex').chronicle.injectMode, 'every_turn');
    assert.equal(after.chronicle.injectMode, before.chronicle.injectMode);
    for (const host of ['agy', 'claude', 'opencode', 'kiro']) {
      assert.deepEqual(after.profiles?.[host], before.profiles?.[host]);
    }
    const installed = JSON.parse(fs.readFileSync(hooks, 'utf8')).hooks;
    assert.deepEqual(Object.keys(installed).sort(), ['PostCompact', 'SessionStart', 'Stop', 'UserPromptSubmit']);
    for (const [event, entries] of Object.entries(installed)) {
      assert.ok(entries[0].hooks[0].command.endsWith(' hook --event ' + event + ' --source codex'));
    }
    assert.equal((await bridge.handle('saveConfig', request)).ok, true);
    assert.equal(fs.readdirSync(codex).some((name) => name.includes('crossmem-bak-')), false);
    fs.writeFileSync(hooks, '{malformed');
    const rejected = await bridge.handle('saveConfig', request);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error, 'codex-hooks-not-synced');
    assert.equal(fs.readFileSync(hooks, 'utf8'), '{malformed');
  } finally {
    bridge.close();
  }
});

test('Codex++ sends verification and activation to its own backend', async () => {
  const calls = [];
  let adapter;
  const window = {
    codexPlus: { host: 'codex', extension: (register) => register({
      backend: { call: (name, data) => calls.push([name, data.method, data.hostSource, data.params]) },
    }) },
    mountCrossmemCodexTopbar: (api) => { adapter = api; return {}; },
  };
  vm.runInNewContext(fs.readFileSync(new URL('../integrations/codexpp/renderer.js', import.meta.url), 'utf8'), { window });
  const patch = { targetIde: 'codex', injectMode: 'every_turn' };
  await adapter.saveConfig(patch);
  await adapter.verifyCodexHooks({ force: true });
  await adapter.getContextUsage({ sessionUid: 'codex:active' });
  assert.deepEqual(calls, [
    ['dispatch', 'saveConfig', 'codex', patch],
    ['dispatch', 'verifyCodexHooks', 'codex', { force: true }],
    ['dispatch', 'getContextUsage', 'codex', { sessionUid: 'codex:active' }],
  ]);
});

test('HTTP and CDP bundles refresh when only the locale dictionary changes', async () => {
  // Make the launcher watch a private dictionary instead of modifying project files.
  const dir = fs.mkdtempSync(path.join(process.env.HOME, 'widget-'));
  const original = new URL('../src/codex_launcher.js', import.meta.url);
  const launcher = fs.readFileSync(original, 'utf8').replace(/from '(\.\/[^']+)'/g, (text, dependency) =>
    dependency === './ui_i18n.js' ? text : "from '" + new URL(dependency, original).href + "'");
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  const { default: uiBundle } = await import('../src/ui_bundle.cjs');
  fs.mkdirSync(path.join(dir, 'ui'));
  for (const name of ['ui_bundle.cjs', ...uiBundle.desktopFiles, 'codex_topbar_runtime.js']) {
    fs.copyFileSync(new URL(name, original), path.join(dir, name));
  }
  const file = path.join(dir, 'codex_launcher.js');
  fs.writeFileSync(file, launcher);
  const dictionary = path.join(dir, 'ui_i18n.js');
  fs.writeFileSync(dictionary, "export function renderBrowserI18nScript(){return '/*locale-old*/'}");
  const mod = await import(pathToFileURL(file).href);
  const opts = { port: 55555 };
  const first = mod.buildHttpHostTopbarBundle('codex', opts);
  assert.match(first.code, /locale-old/);
  for (const source of [first.code, mod.buildInjectedTopbarBundle('codex')]) {
    assert.match(source, /getContextUsage: \(d\) => callBridge\('getContextUsage', d\)/);
  }
  fs.writeFileSync(dictionary, "export function renderBrowserI18nScript(){return '/*locale-updated*/'}");
  await mod.refreshHostWidgetI18n();
  const meta = mod.getHostWidgetBundleMeta('codex', opts);
  const second = mod.buildHttpHostTopbarBundle('codex', opts);
  assert.notEqual(first.sig, second.sig);
  assert.equal(meta.sig, second.sig);
  assert.match(second.code, /locale-updated/);
  assert.match(mod.buildInjectedTopbarBundle('codex'), /locale-updated/);
  assert.equal(mod.buildHttpHostTopbarBundle('codex', opts), second);
});
