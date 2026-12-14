import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { DEFAULT_CONFIG } from '../src/config.js';
import { codexHookCommand, configureCodexHooks, getCodexHookStatus, probeCodexHooksVerification } from '../src/setup.js';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-hook-command-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('Windows invokes the absolute Node and script paths as PowerShell literals', () => {
  const node = "C:\\Program Files\\O'Neil\\$tools\\node.exe";
  const bin = "D:\\CrossMem suite\\O'Neil's $home\\bin\\crossmem.js";
  assert.equal(codexHookCommand(node, bin, 'UserPromptSubmit', 'win32'),
    "& 'C:\\Program Files\\O''Neil\\$tools\\node.exe' --no-warnings " +
    "'D:\\CrossMem suite\\O''Neil''s $home\\bin\\crossmem.js' hook --event UserPromptSubmit --source codex");
});

test('PowerShell executes the generated command with the intended arguments', {
  skip: process.platform !== 'win32',
}, t => {
  // Only the disposable argument echo script is executed, never a real hook.
  const bin = path.join(tempDir(t), "O'Neil $HOME", 'crossmem.js');
  fs.mkdirSync(path.dirname(bin));
  fs.writeFileSync(bin, 'console.log(JSON.stringify(process.argv.slice(2)));');
  const command = codexHookCommand(process.execPath, bin, 'UserPromptSubmit');
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  assert.deepEqual(JSON.parse(result), ['hook', '--event', 'UserPromptSubmit', '--source', 'codex']);
});

test('POSIX keeps the existing quoted executable and script syntax', () => {
  for (const platform of ['linux', 'darwin']) {
    assert.equal(codexHookCommand('/opt/Node JS/bin/node', '/home/test user/bin/crossmem.js', 'Stop', platform),
      '"/opt/Node JS/bin/node" --no-warnings "/home/test user/bin/crossmem.js" hook --event Stop --source codex');
  }
});

test('reinstall replaces all four legacy commands once, preserving foreign hooks and the original bytes', async t => {
  const dir = tempDir(t);
  const hooksPath = path.join(dir, 'hooks.json');
  const binScript = path.join(dir, "O'Neil $home", 'bin', 'crossmem.js');
  const opts = { hooksPath, binScript, backup: true };
  const events = ['SessionStart', 'UserPromptSubmit', 'PostCompact', 'Stop'];
  const foreign = { type: 'command', command: 'other-tool', timeout: 7 };
  const hooks = { PreToolUse: [{ hooks: [foreign] }] };
  const expected = { ...hooks };
  for (const event of events) {
    const suffix = ' hook --event ' + event + ' --source codex';
    const old = { type: 'command', command:
      '"C:\\Program Files\\nodejs\\node.exe" --no-warnings "C:\\Old App\\bin\\crossmem.js"' + suffix };
    const similar = { type: 'command', command: 'node other-crossmem.js' + suffix };
    hooks[event] = [{ matcher: '*', hooks: [foreign, old, similar] }];
    expected[event] = [
      { matcher: '*', hooks: [foreign, similar] },
      { hooks: [{ type: 'command', command: codexHookCommand(process.execPath, binScript, event), timeout: 5 }] },
    ];
  }
  const original = Buffer.from(JSON.stringify({ version: 1, hooks }, null, 4).replaceAll('\n', '\r\n') + '\r\n');
  fs.writeFileSync(hooksPath, original);
  const inspect = () => probeCodexHooksVerification({
    cfg: { ...DEFAULT_CONFIG, chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn' } },
    hooksPath, locksDir: dir, codexHome: dir, mockProbe: async () => ({ ok: true, hooks: [] }),
  });
  if (process.platform === 'win32') {
    const before = await inspect();
    assert.equal(before.installedComplete, false);
    assert.equal(before.probeError, 'windows-command-needs-update');
    assert.equal(before.probedLive, false);
  }
  const first = configureCodexHooks('every_turn', opts);
  assert.equal(first.ok, true);
  assert.equal(first.changed, true);
  assert.equal((await inspect()).installedComplete, true);
  assert.equal(path.dirname(first.backupPath), dir);
  assert.deepEqual(fs.readFileSync(first.backupPath), original);
  const written = fs.readFileSync(hooksPath);
  assert.deepEqual(JSON.parse(written.toString('utf8')), { version: 1, hooks: expected });
  const status = getCodexHookStatus(hooksPath);
  assert.equal(status.mode, 'every_turn');
  assert.equal(status.hasPostCompact, true);
  assert.equal(status.hasStop, true);

  const second = configureCodexHooks('every_turn', opts);
  assert.equal(second.ok, true);
  assert.equal(second.changed, false);
  assert.equal(second.backupPath, '');
  assert.deepEqual(fs.readFileSync(hooksPath), written);
  assert.deepEqual(fs.readFileSync(first.backupPath), original);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['hooks.json', path.basename(first.backupPath)].sort());
});
