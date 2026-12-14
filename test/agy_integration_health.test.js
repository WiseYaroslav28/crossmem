import './isolate-home.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { loadConfig, discoverSourceLocations, patchIdeProfile } from '../src/config.js';
import { configureDesktopApps, configureAntigravityRadarHook, detectDesktopApps } from '../src/setup.js';
import { runSelfDiagnostics } from '../src/diagnostics.js';

const modern = path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json');
const legacy = path.join(os.homedir(), '.gemini', 'antigravity', 'mcp_config.json');
// Model a client separately from its config (which may outlive the app).
const executable = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'agy.exe' : 'agy');
fs.mkdirSync(path.dirname(executable), { recursive: true });
fs.writeFileSync(executable, '', { mode: 0o755 });
const setup = () => configureDesktopApps({
  targets: ['antigravity'], skills: false, sidecar: false, binScript: 'bin/crossmem.js',
});
const diagnose = async (app, online = true) => {
  const diag = await runSelfDiagnostics({
    hostSource: 'agy', inCoreDaemon: true, cfg: loadConfig(), apps: { antigravity: app },
    skipCodexTrustProbe: true, fetchImpl: async () => {
      if (!online) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      if (online === 'invalid') return { ok: true, status: 200, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ ok: true, version: '5.7.2' }) };
    },
  });
  return Object.fromEntries(diag.checks.map(check => [check.id, check]));
};

test('Features #21: first setup works when only the AGY executable is installed', () => {
  assert.equal(fs.existsSync(modern), false);
  assert.equal(fs.existsSync(legacy), false);
  const result = setup();
  assert.equal(result.ok, true);
  assert.equal(result.results.antigravity.path, modern);
  assert.equal(detectDesktopApps().antigravity.mcpConfigured, true);
  fs.unlinkSync(modern);
});

test('AGY discovery prefers an existing legacy config over an empty modern directory, then the modern file', () => {
  for (const file of [modern, legacy]) fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(legacy, '\uFEFF' + JSON.stringify({ mcpServers: { crossmem: { command: 'crossmem' } } }));
  assert.equal(discoverSourceLocations().agy.mcpConfig, legacy);
  assert.equal(detectDesktopApps().antigravity.mcpConfigured, true);
  fs.writeFileSync(modern, '{}');
  assert.equal(discoverSourceLocations().agy.mcpConfig, modern);
  assert.equal(detectDesktopApps().antigravity.mcpConfigured, false);
});

test('Features #18/#19: hooks on with Features only is repairable, registration preserves other servers and is idempotent', async () => {
  const other = { 'antigravity-features-v2': { command: 'features' }, custom: { command: 'other' } };
  fs.mkdirSync(path.dirname(modern), { recursive: true });
  fs.writeFileSync(modern, '\uFEFF' + JSON.stringify({ mcpServers: other, local: 'keep' }));
  configureAntigravityRadarHook('every_turn');
  const app = detectDesktopApps().antigravity;
  assert.equal(app.featuresConfigured, true);
  assert.equal(app.mcpState, 'missing');
  const before = (await diagnose(app)).ide_integration;
  assert.equal(before.status, 'error');
  assert.match(before.detail, /MCP=missing.*Hooks: .*agy=on/);
  assert.equal(before.repairAction, 'connect_agy_mcp');
  const result = setup();
  assert.equal(result.ok, true);
  assert.equal(result.results.antigravity.changed, true);
  assert.ok(fs.existsSync(result.results.antigravity.backup));
  const data = JSON.parse(fs.readFileSync(modern, 'utf8'));
  assert.equal(data.local, 'keep');
  assert.equal(data.mcpServers.crossmem.command, process.execPath);
  delete data.mcpServers.crossmem;
  assert.deepEqual(data.mcpServers, other);
  assert.equal(setup().results.antigravity.changed, false);
  const after = (await diagnose(detectDesktopApps().antigravity)).ide_integration;
  assert.equal(after.status, 'ok');
  assert.match(after.detail, /MCP=configured/);
});

test('AGY setup honors profile read and write modes, dry runs, and unrelated hook files', () => {
  const hooks = path.join(path.dirname(modern), 'hooks.json');
  const other = { enabled: true, Stop: [{ type: 'command', command: 'other' }] };
  const original = '\uFEFF' + JSON.stringify({ unrelated: other });
  fs.mkdirSync(path.dirname(modern), { recursive: true });
  fs.writeFileSync(modern, '{}');
  fs.writeFileSync(hooks, original);
  patchIdeProfile('agy', { chronicle: { injectMode: 'every_turn', recordEnabled: false } });
  const preview = configureDesktopApps({ dryRun: true, skills: false, sidecar: false, binScript: 'bin/crossmem.js' });
  assert.equal(preview.results.antigravity.hooks.changed, true);
  assert.equal(fs.readFileSync(modern, 'utf8'), '{}');
  assert.equal(fs.readFileSync(hooks, 'utf8'), original);
  const installed = setup().results.antigravity.hooks;
  assert.equal(installed.injectEnabled, true);
  assert.equal(installed.hasStop, false);
  assert.equal(fs.readFileSync(installed.backupPath, 'utf8'), original);
  const read = () => JSON.parse(fs.readFileSync(hooks, 'utf8'));
  assert.deepEqual(read().unrelated, other);
  assert.match(read()['crossmem-radar'].PreInvocation[0].command, /--event PreInvocation --source agy$/);
  assert.equal(read()['crossmem-radar'].Stop, undefined);
  assert.equal(setup().results.antigravity.hooks.changed, false);
  patchIdeProfile('agy', { chronicle: { injectMode: 'on_demand', recordEnabled: true } });
  assert.equal(setup().results.antigravity.hooks.hasStop, true);
  assert.equal(read()['crossmem-radar'].PreInvocation, undefined);
  assert.equal(read()['crossmem-radar'].SessionStart, undefined);
  assert.match(read()['crossmem-radar'].Stop[0].command, /--event Stop --source agy$/);
  assert.equal(fs.readFileSync(installed.backupPath, 'utf8'), original);
  const disabled = JSON.stringify({ 'crossmem-radar': { enabled: false } });
  fs.writeFileSync(hooks, disabled);
  const automatic = configureDesktopApps({ skills: false, sidecar: false, binScript: 'bin/crossmem.js' });
  assert.equal(automatic.results.antigravity.hooks.reason, 'disabled');
  assert.equal(fs.readFileSync(hooks, 'utf8'), disabled);
  for (const malformed of ['{', '[]', '{"crossmem-radar":42}']) {
    fs.writeFileSync(hooks, malformed);
    assert.equal(setup().ok, false);
    assert.equal(fs.readFileSync(hooks, 'utf8'), malformed);
  }
  fs.writeFileSync(hooks, original);
  assert.ok(setup().ok);
});

test('AGY disabled and malformed configs are never overwritten by setup', async () => {
  fs.mkdirSync(path.dirname(modern), { recursive: true });
  for (const [content, expected] of [
    ['{"mcpServers":{"crossmem":{"command":"node","disabled":true}}}', 'disabled'],
    ['{"mcpServers":{"crossmem":{"enabled":false}}}', 'disabled'],
    ['{"mcpServers":[1]}', 'invalid'], ['{"mcpServers":{"crossmem":{}}}', 'invalid'], ['{', 'invalid'],
  ]) {
    fs.writeFileSync(modern, content);
    const app = detectDesktopApps().antigravity;
    assert.equal(app.mcpState, expected);
    assert.equal(app.mcpConfigured, false);
    assert.notEqual((await diagnose(app)).ide_integration.repairAction, 'connect_agy_mcp');
    assert.equal(setup().ok, false);
    assert.equal(fs.readFileSync(modern, 'utf8'), content);
  }
});

test('CrossMem #7: offline installed Features is separate from standalone AGY with a healthy Core', async () => {
  const app = { detected: true, featuresInstalled: true, mcpConfigured: false };
  const broken = await diagnose(app, false);
  assert.equal(broken.daemons.status, 'error');
  assert.match(broken.daemons.summary, /39228/);
  assert.equal(broken.daemons.fixable, false);
  assert.match(broken.daemons.detail, /ECONNREFUSED/);
  const mismatch = await diagnose(app, 'invalid');
  assert.equal(mismatch.daemons.status, 'error');
  assert.match(mismatch.daemons.detail, /invalid \/status/);
  assert.equal(broken.ide_integration.repairAction, 'connect_agy_mcp');
  const standalone = await diagnose({ ...app, featuresInstalled: false, mcpConfigured: true }, false);
  assert.equal(standalone.daemons.status, 'ok');
});

test('CrossMem #7: disabled Features with bundled CrossMem does not require a live Features service', async () => {
  fs.mkdirSync(path.dirname(modern), { recursive: true });
  const bundle = path.join(os.homedir(), '.antigravity-features-v2', 'crossmem-bundle', 'bin');
  fs.mkdirSync(bundle, { recursive: true });
  fs.writeFileSync(modern, JSON.stringify({ mcpServers: {
    'antigravity-features-v2': { disabled: true },
    crossmem: { command: process.execPath, args: [path.join(bundle, 'crossmem.js')] },
  } }));
  const app = detectDesktopApps().antigravity;
  assert.equal(app.mcpConfigured, true);
  assert.equal(app.featuresInstalled, false);
  assert.equal((await diagnose(app, false)).daemons.status, 'ok');
});
