import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';

import { DEFAULT_CONFIG, isCodexDesktopLauncher } from '../src/config.js';
import { clearCodexHooksProbeCache, configureCodexHooks, getCodexHookStatus, probeCodexHooksVerification, resolveCodexCliExecutable } from '../src/setup.js';

// Explicit paths and a fake transport throughout: no real Codex process, home or backups.
function fixture(t, mode = 'every_turn') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-hook-test-'));
  t.after(() => {
    clearCodexHooksProbeCache();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const hooksPath = path.join(dir, 'hooks.json');
  const cfg = { ...DEFAULT_CONFIG, chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: mode } };
  const opts = { cfg, hooksPath, codexHome: dir, locksDir: dir };
  const install = (injectMode) => configureCodexHooks(injectMode, {
    hooksPath, recordEnabled: true, backup: false, binScript: path.join(dir, 'crossmem.js'),
  });
  install(mode);
  // NTFS and Date.now() need not advance in lockstep on Windows. Make the
  // fixture's installation unambiguously older than its first simulated run.
  const installedAt = new Date(Date.now() - 2000);
  fs.utimesSync(hooksPath, installedAt, installedAt);
  const response = (trustStatus = 'trusted') => {
    const entries = JSON.parse(fs.readFileSync(hooksPath, 'utf8')).hooks;
    const hooks = Object.entries(entries).map(([name, [entry]]) => ({
      eventName: name[0].toLowerCase() + name.slice(1), command: entry.hooks[0].command,
      source: 'user', sourcePath: hooksPath, enabled: true, trustStatus,
    }));
    return { ok: true, hooks };
  };
  function record(overrides = {}) {
    fs.writeFileSync(path.join(dir, 'hook-radar-state.json'), JSON.stringify({
      'codex:test': { ts: Date.now(), event: 'UserPromptSubmit', approxTokens: 25, ...overrides },
    }));
  }
  let calls = 0;
  const rpc = { run: response, count: () => calls };
  opts.mockProbe = async () => { calls++; return rpc.run(); };
  const probe = (force = false) => probeCodexHooksVerification({ ...opts, force });
  return { probe, hooksPath, response, record, rpc, install, opts };
}

test('Windows aliases and desktop launchers are distinct from the bundled Codex CLI', () => {
  for (const file of [
    'C:/Users/me/AppData/Local/Programs/Codex/Codex.exe',
    'C:/Users/me/AppData/Local/Microsoft/WindowsApps/CODEX.EXE',
    'C:/Users/me/AppData/Local/Microsoft/WindowsApps/OpenAI.Codex_xyz/codex.exe',
    'C:/Program Files/WindowsApps/OpenAI.Codex_xyz/app/Codex.exe',
    'C:/Program Files/WindowsApps/OpenAI.Codex_xyz/app/ChatGPT.exe',
  ]) {
    assert.equal(isCodexDesktopLauncher(file), true, file);
    assert.equal(resolveCodexCliExecutable(file).found, false);
  }
  for (const file of [
    'C:/Program Files/WindowsApps/OpenAI.Codex_xyz/app/resources/codex.exe',
    'C:/Users/me/AppData/Local/Programs/Codex/resources/codex.exe',
    'C:/npm/node_modules/@openai/codex/vendor/x86_64-pc-windows-msvc/codex/codex.exe',
    'C:/bin/codex.exe', 'C:/npm/codex.cmd', '/usr/local/bin/codex',
  ]) assert.equal(isCodexDesktopLauncher(file), false, file);
});

for (const mode of ['normal', 'stalled', 'oversized']) {
  test('Codex hooks/list waits for process cleanup and joins probes during EOF: ' + mode, async t => {
    const { opts, response } = fixture(t);
    const probe = () => probeCodexHooksVerification({
      ...opts, mockProbe: undefined, codexBin: opts.hooksPath, force: true,
    });
    let starts = 0, kills = 0, closes = 0, joined, env;
    t.mock.method(childProcess, 'spawn', (bin, args, options) => {
      starts++;
      env = options.env;
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      });
      const close = () => setImmediate(() => { closes++; child.emit('close', 0); });
      child.kill = () => { kills++; close(); };
      child.stdin.on('data', chunk => {
        const { id } = JSON.parse(chunk.toString());
        if (!id) return;
        queueMicrotask(() => {
          const result = id === 1 ? {} : { data: [response()] };
          child.stdout.write(mode === 'oversized' ? 'x'.repeat(4194305) : JSON.stringify({ id, result }) + '\n');
        });
      });
      child.stdin.once('finish', () => {
        if (starts === 1) joined = probe();
        if (mode !== 'stalled') close();
      });
      return child;
    });
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
    const first = await probe();
    assert.equal(closes, 1);
    assert.equal(first.state, mode === 'oversized' ? 'unknown' : 'trusted_unverified');
    assert.equal((await joined).state, first.state);
    assert.equal(starts, 1);
    assert.equal(kills, mode === 'stalled' ? 1 : 0);
    for (const flag of ['CROSSMEM_INTERNAL_CALL', 'CROSSMEM_CLI_CHILD', 'CROSSMEM_NO_AUTO_SYNC', 'CROSSMEM_NO_DAEMON']) {
      assert.equal(env[flag], '1');
    }
  });
}

test('Codex installation and removal preserve mixed matcher groups and unrelated handlers', async (t) => {
  const { hooksPath, install, rpc, response, probe } = fixture(t);
  const trusted = response();
  const read = () => JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
  const initial = read();
  const foreign = {
    version: 1,
    hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo check' }] }] },
  };
  for (const [event, [group]] of Object.entries(initial.hooks)) {
    const own = group.hooks[0];
    const left = { type: 'command', command: 'echo before', timeout: 11 };
    const right = { type: 'command', command: own.command.replace('crossmem.js', 'other-crossmem.js') };
    const tool = { type: 'mcp_tool', server: 'other', tool: 'observe' };
    const mixed = { matcher: '*', metadata: { label: 'local' }, hooks: [left, right, tool] };
    foreign.hooks[event] = [mixed, { hooks: [{ type: 'command', command: 'echo after' }] }];
  }
  const combined = structuredClone(foreign);
  for (const [event, [group]] of Object.entries(initial.hooks)) {
    combined.hooks[event][0].hooks.splice(1, 0, group.hooks[0]);
  }
  fs.writeFileSync(hooksPath, JSON.stringify(combined));
  assert.equal(install('every_turn').ok, true);
  const updated = read();
  for (const [event, [group]] of Object.entries(initial.hooks)) {
    assert.deepEqual(updated.hooks[event], [...foreign.hooks[event], group]);
  }
  rpc.run = () => trusted;
  assert.equal((await probe()).trustedCount, 4, 'lookalikes must not count as a second CrossMem installation');
  assert.equal(install('every_turn').changed, false);
  assert.equal(configureCodexHooks('on_demand', { hooksPath, recordEnabled: false, backup: false }).ok, true);
  assert.deepEqual(read(), foreign);
  assert.equal(getCodexHookStatus(hooksPath).installed, false);
});

test('Codex refuses malformed files and shapes without writing a backup or replacing any bytes', (t) => {
  const { hooksPath } = fixture(t);
  const invalid = ['', '{', 'null', '[]', '42', '{"hooks":null}', '{"hooks":[]}', '{"hooks":{"Stop":{}}}'];
  for (const group of [null, {}, { hooks: {} }, { hooks: [null] }, { hooks: [{}] }, { hooks: [{ type: 'command', command: 1 }] }]) {
    invalid.push(JSON.stringify({ hooks: { UserPromptSubmit: [group] } }));
  }
  for (const text of invalid) {
    fs.writeFileSync(hooksPath, text);
    assert.equal(configureCodexHooks('every_turn', { hooksPath }).ok, false, text);
    assert.equal(fs.readFileSync(hooksPath, 'utf8'), text);
    assert.deepEqual(fs.readdirSync(path.dirname(hooksPath)), ['hooks.json']);
  }
});

test('Codex 1/4: neither Stop nor a live prompt proves trust for other events', async (t) => {
  const { probe, record, rpc, response } = fixture(t);
  record({ event: 'Stop' });
  rpc.run = () => {
    const result = response('untrusted');
    result.hooks.find((h) => h.eventName === 'stop').trustStatus = 'trusted';
    return result;
  };
  const initial = await probe();
  assert.equal(initial.state, 'awaiting_trust');
  assert.equal(initial.trustedCount, 1);
  assert.equal(initial.hooksTotal, 4);
  record();
  const prompted = await probe();
  assert.equal(prompted.state, 'awaiting_trust');
  assert.equal(prompted.fastPath, undefined);
  assert.equal(prompted.trustedCount, 1);
  assert.equal(rpc.count(), 1);
  rpc.run = () => ({ ok: true, hooks: response().hooks.filter((h) => h.eventName === 'stop') });
  const missing = await probe(true);
  assert.equal(missing.state, 'unknown');
  assert.equal(missing.probeError, 'hooks-list-incomplete');
  assert.equal(missing.trustedCount, 1);
  assert.equal(missing.hooksTotal, 4);
});

test('Codex verifies each enabled command once and only in its own file', async (t) => {
  const { probe, rpc, response, record, hooksPath } = fixture(t);
  record();
  // Windows frequently returns a short 8.3 temporary path while Codex expands it.
  rpc.run = () => {
    const result = response('untrusted');
    for (const row of result.hooks) row.sourcePath = fs.realpathSync.native(hooksPath);
    return result;
  };
  assert.equal((await probe()).state, 'awaiting_trust');
  for (const corrupt of [
    (hooks) => { hooks[0] = { ...hooks[1] }; },
    (hooks) => { hooks[0].command = hooks[1].command; },
    (hooks) => { hooks[0].sourcePath = hooksPath + '.other'; },
    (hooks) => { hooks[0].source = 'project'; },
    (hooks) => { hooks[0].trustStatus = 'future-value'; },
  ]) {
    rpc.run = () => { const result = response(); corrupt(result.hooks); return result; };
    const r = await probe(true);
    assert.equal(r.state, 'unknown');
    assert.ok(r.trustedCount < 4);
    assert.equal(r.fastPath, undefined);
  }
  rpc.run = () => { const r = response(); r.hooks[1].enabled = false; return r; };
  const disabled = await probe(true);
  assert.equal(disabled.state, 'awaiting_trust');
  assert.equal(disabled.enabledCount, 3);
  assert.equal(disabled.trustedCount, 3);
  rpc.run = () => {
    const r = response();
    r.hooks.push({ ...r.hooks[0], source: 'project', trustStatus: 'untrusted' });
    return r;
  };
  const trusted = await probe(true);
  assert.equal(trusted.state, 'active_verified');
  assert.equal(trusted.trustedCount, 4);
  assert.ok(!JSON.stringify(trusted).includes(hooksPath));
});

test('Codex cache requires a complete hooks/list verdict for identical bytes, even with unchanged size and mtime', async (t) => {
  const { probe, hooksPath, rpc, record, response } = fixture(t);
  const clock = new Date(Date.now() - 3000);
  fs.utimesSync(hooksPath, clock, clock);
  const before = fs.statSync(hooksPath);
  const original = fs.readFileSync(hooksPath);
  const first = await probe();
  assert.equal(first.state, 'trusted_unverified');
  assert.equal(first.hooksSha256, createHash('sha256').update(original).digest('hex'));
  record();
  const fast = await probe();
  assert.equal(fast.state, 'active_verified');
  assert.equal(fast.fastPath, 'observed_execution');
  assert.equal(fast.probedLive, false);
  assert.equal(rpc.count(), 1);

  const replacement = original.toString('utf8').replace('"timeout": 5', '"timeout": 7');
  fs.writeFileSync(hooksPath, replacement);
  fs.utimesSync(hooksPath, clock, clock);
  assert.equal(fs.statSync(hooksPath).size, before.size);
  assert.equal(fs.statSync(hooksPath).mtimeMs, before.mtimeMs);
  rpc.run = () => response('modified');
  const changed = await probe();
  assert.notEqual(changed.hooksSha256, first.hooksSha256);
  assert.equal(changed.state, 'awaiting_trust');
  assert.equal(changed.probedLive, true);
  assert.equal(changed.fastPath, undefined);
  assert.equal(rpc.count(), 2);
});

test('Codex forced refresh bypasses cached trust. Probe failure never fabricates a verdict', async (t) => {
  const { probe, hooksPath, rpc, record, response } = fixture(t);
  record();
  assert.equal((await probe()).state, 'active_verified');
  rpc.run = () => ({ ok: false, error: 'timeout ' + hooksPath, hooks: [] });
  const failed = await probe(true);
  assert.equal(failed.state, 'unknown');
  assert.equal(failed.probedLive, false);
  assert.equal(failed.probeError, 'timeout');
  assert.equal(failed.trustedCount, 0);
  assert.ok(!JSON.stringify(failed).includes(hooksPath));
  rpc.run = () => response('untrusted');
  assert.equal((await probe()).state, 'awaiting_trust');
  rpc.run = response;
  assert.equal((await probe(true)).state, 'active_verified');
  clearCodexHooksProbeCache();
  rpc.run = () => { throw new Error('offline'); };
  assert.equal((await probe()).state, 'unknown');
  assert.equal(rpc.count(), 5);
});

test('Codex concurrent callers share a probe only for the same snapshot', async (t) => {
  const { probe, hooksPath, rpc, response } = fixture(t);
  let release;
  const ready = new Promise((resolve) => { release = resolve; });
  rpc.run = () => ready;
  const first = Promise.all([probe(), probe(), probe(true)]);
  assert.equal(rpc.count(), 1);
  const old = response();
  fs.appendFileSync(hooksPath, ' ');
  rpc.run = () => response('untrusted');
  const updated = await probe();
  assert.equal(updated.state, 'awaiting_trust');
  assert.equal(rpc.count(), 2);
  release(old);
  for (const r of await first) {
    assert.equal(r.state, 'unknown');
    assert.equal(r.probeError, 'hooks-file-changed');
  }
  assert.equal((await probe()).state, 'awaiting_trust');
  assert.equal(rpc.count(), 2);
});

test('An empty hook explains missing delivery without asserting a user has not spoken', async t => {
  const { probe, record, hooksPath } = fixture(t);
  const file = path.join(path.dirname(hooksPath), 'codex-hook-empty.json');
  const observation = { ts: Date.now(), reason: 'no_cards', event: 'UserPromptSubmit' };
  fs.writeFileSync(file, JSON.stringify(observation));
  const result = await probe();
  assert.equal(result.state, 'trusted_unverified');
  assert.deepEqual(result.lastEmptyHook, observation);
  for (const invalid of [{ ts: 1 }, { reason: 'untrusted' }, { event: 'PreToolUse' }]) {
    fs.writeFileSync(file, JSON.stringify({ ...observation, ...invalid }));
    assert.equal((await probe()).lastEmptyHook, null);
  }
  fs.writeFileSync(file, JSON.stringify(observation));
  record();
  const verified = await probe();
  assert.equal(verified.state, 'active_verified');
  assert.equal(verified.lastEmptyHook, null);
});

test('Codex actual delivery excludes old, empty, skipped, Stop and unrelated observations', async (t) => {
  const { probe, hooksPath, record, rpc } = fixture(t);
  for (const item of [
    { ts: Math.floor(fs.statSync(hooksPath).mtimeMs) - 1 }, { approxTokens: 0 },
    { skippedUnchanged: true }, { event: 'Stop' }, { sessionUid: 'agy:foreign' },
  ]) {
    record(item);
    assert.equal((await probe()).state, 'trusted_unverified');
  }
  record({ event: 'PostCompact:compact' });
  assert.equal((await probe()).state, 'active_verified');
  assert.equal(rpc.count(), 1);
});

test('Codex validates registration by requested mode before spawning a transport', async (t) => {
  const auto = fixture(t);
  auto.install('session_start');
  assert.equal((await auto.probe()).state, 'not_installed');
  auto.install('every_turn');
  const partial = JSON.parse(fs.readFileSync(auto.hooksPath, 'utf8'));
  delete partial.hooks.SessionStart;
  fs.writeFileSync(auto.hooksPath, JSON.stringify(partial));
  assert.equal((await auto.probe()).state, 'not_installed');
  fs.writeFileSync(auto.hooksPath, '{invalid');
  assert.equal((await auto.probe()).state, 'unknown');
  assert.equal(auto.rpc.count(), 0);
  const session = fixture(t, 'session_start');
  session.record({ event: 'SessionStart' });
  const atStart = await session.probe();
  assert.equal(atStart.hooksTotal, 3);
  assert.equal(atStart.state, 'active_verified');
  const recordOnly = fixture(t, 'on_demand');
  recordOnly.record({ event: 'Stop' });
  const result = await recordOnly.probe();
  assert.equal(result.wantAutoInject, false);
  assert.equal(result.hooksTotal, 1);
  assert.notEqual(result.state, 'active_verified');
});
