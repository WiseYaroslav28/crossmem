import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { BACKGROUND_PS_ARGS } from '../src/windows_powershell.js';

const source = name => fs.readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');

test('Windows resource watchdog asks for a hidden noninteractive process without opening a shell', async () => {
  // Capture the real helper arguments. No daemon, local processes or OS commands.
  const helper = source('core_daemon').match(/^function reapDeadParentCrossmemHelpers\(\) \{[\s\S]*?^\}/m);
  assert.ok(helper);
  const calls = [];
  const run = vm.runInNewContext('(' + helper[0] + ')', {
    BACKGROUND_PS_ARGS, process: { platform: 'win32' },
    execFile(file, args, opts, callback) {
      calls.push({file, args:[...args], opts});
      callback(null, '[]');
    },
  });
  assert.equal(await run(), 0);
  assert.equal(calls.length, 1);
  const [{file,args,opts}] = calls;
  assert.equal(file, 'powershell.exe');
  assert.deepEqual(args.slice(0, -1), ['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command']);
  assert.equal(opts.windowsHide, true);
  assert.ok(!opts.shell && !opts.detached);
  assert.ok(opts.timeout > 0);
});

test('Codex and OpenCode keep GUI launches visible and hide only the helper consoles', () => {
  for (const name of ['codex_launcher','opencode_launcher']) {
    const code = source(name);
    const calls = [...code.matchAll(/(?:execFileSync|spawn)\('powershell\.exe',\s*\[([\s\S]*?)\],\s*\{([^}]*)\}/g)];
    assert.ok(calls.length > 0);
    for (const [,args,opts] of calls) {
      assert.match(args, /^\s*\.\.\.BACKGROUND_PS_ARGS,\s*'-(?:Encoded)?Command'/);
      assert.match(opts, /windowsHide:\s*true/);
      assert.doesNotMatch(opts, /detached:\s*true/);
    }
    assert.match(code, /spawn\(appInfo\.exePath,[^{]*\{[^}]*windowsHide:\s*false/);
  }
  const hud = source('hud');
  assert.match(hud, /const psArgs = \[\s*\.\.\.BACKGROUND_PS_ARGS,/);
  assert.match(hud, /spawn\(psExe, psArgs, \{[^}]*windowsHide:\s*true/);
});
