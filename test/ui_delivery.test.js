import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import ui from '../src/ui_bundle.cjs';
import { IDE_IDS } from '../src/ide_registry.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

test('desktop hosts use exactly one identical bookmark component in every locale', () => {
  const component = fs.readFileSync(new URL('../src/bookmark_ui.js', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n').trim();
  assert.equal(ui.capabilities.bookmarks, 1);
  for (const output of [ui.desktopSource(), ui.agyPanel().code]) {
    assert.equal(output.split(component).length, 2);
    assert.equal(output.split('function createCrossmemBookmarks(').length, 2);
  }
  const keys = Object.keys(UI_STRINGS.en).filter(k => k.startsWith('bmUi_'));
  assert.ok(keys.includes('bmUi_undo') && keys.includes('bmUi_addNote'));
  for (const { code } of UI_LANGS) {
    for (const key of keys) assert.ok(UI_STRINGS[code][key]?.trim(), code + ' ' + key);
  }
});

test('desktop hosts ship exactly one copy of the same header, quota and alert components', () => {
  const component = fs.readFileSync(new URL('../src/desktop_ui.js', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n').trim();
  assert.equal(ui.capabilities.desktop, 1);
  for (const output of [ui.desktopSource(), ui.agyPanel().code]) {
    assert.equal(output.split(component).length, 2);
    for (const method of ['createButtons', 'paintMemory', 'paintBookmarks', 'paintMeter', 'contextAlert', 'quotaPanel']) {
      assert.equal(output.split('function ' + method + '(').length, 2, method);
    }
  }
});

test('HTTP widget keeps each host identity, even for MCP-only profiles', async () => {
  const { buildHttpHostTopbarBundle } = await import('../src/codex_launcher.js');
  for (const host of IDE_IDS) {
    const bundle = buildHttpHostTopbarBundle(host);
    assert.equal(bundle.host, host);
    assert.ok(bundle.code.includes('const HOST_SOURCE = ' + JSON.stringify(host) + ';'));
    assert.ok(bundle.code.includes(ui.desktopSource()));
  }
});

const shell = ['(() => {', ui.start, '// snapshot', ui.end, '})();'].join('\n');

test('panel API refuses an incompatible version, missing boundaries or a duplicate slot', () => {
  const panel = ui.agyPanel();
  assert.throws(() => ui.replacePanel(shell, { ...panel, api: ui.api + 1 }), /API/);
  for (const malformed of [shell + '\n' + ui.start, shell + '\n' + ui.end, '', ui.end + ui.start]) {
    assert.throws(() => ui.replacePanel(malformed, panel), /API/);
  }
  assert.throws(() => ui.replacePanel(shell, { ...panel, code: 'syntax error' }), SyntaxError);
  const result = ui.replacePanel(shell, panel);
  assert.equal(result, ['(() => {', panel.code, '})();'].join('\n'));
  assert.equal(ui.replacePanel(result, panel), result);
  assert.equal(ui.replacePanel(shell.replaceAll('\n', '\r\n'), panel).includes(panel.code), true);
});

test('the installed panel survives a failed update, then picks up repaired files', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-views-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  fs.mkdirSync(path.join(dir, 'ui'));
  for (const file of ui.agyFiles) {
    fs.copyFileSync(new URL('../src/' + file, import.meta.url), path.join(dir, file));
  }
  const deliver = ui.createAgyDelivery();
  const first = deliver(shell, dir);
  assert.equal(deliver(shell, dir), first);
  const view = path.join(dir, 'ui', 'settings.js');
  const original = fs.readFileSync(view, 'utf8');
  fs.writeFileSync(view, '} invalid [');
  assert.throws(() => deliver(shell, dir), SyntaxError);
  assert.equal(first.hash, ui.agyPanel().hash);
  fs.writeFileSync(view, original + '\n    // updated view');
  const second = deliver(shell, dir);
  assert.notEqual(first.hash, second.hash);
  assert.ok(second.content.includes('// updated view'));
  const controller = path.join(dir, 'unified_ui.js');
  fs.appendFileSync(controller, '\n    // @crossmem-view settings\n');
  assert.throws(() => deliver(shell, dir), /repeated view/);
  fs.unlinkSync(view);
  assert.throws(() => deliver(shell, dir), /ENOENT/);
});
