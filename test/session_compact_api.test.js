import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createSidecarHandlers } from '../src/agy_sidecar.js';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';
import { analyzeCompact, compactOptions, compileCompact } from '../src/compact_api.js';
import { discoverSourceLocations, loadConfig, patchConfig, saveConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { describeIdeReadiness } from '../src/diagnostics.js';
import { IDE_CAPABILITIES, IDE_IDS } from '../src/ide_registry.js';
import { createCrossmemServer } from '../src/mcp_server.js';
import { chronicleProfilePatch, uiProfilePatch } from '../src/profile_api.js';
import { resolveActiveSession } from '../src/session_api.js';
import { getLastHookContextSnapshot, getLastHookInjectionState, readIdeHookHealth } from '../src/setup.js';
import { createWebUiServer } from '../src/webui.js';

const config = {
  ui: { autoUpdate: false, firstSeenAt: 1 },
  chronicle: { provider: 'off', routing: {}, model: 'global' },
  profiles: { agy: { chronicle: { provider: 'off', model: 'agy-model' } } },
};

function seed(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('test','Test','2026-01-01')");
  const insert = db.prepare(`INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,
    turn_count,is_subagent,started_at,last_activity_at) VALUES(?,?,?,?, 'test',?,2,?,'2026-01-01',?)`);
  for (const [i, source] of ['opencode', 'kiro', 'codex', 'agy', 'opencode'].entries()) {
    const id = source + ':' + i;
    insert.run(id, source, String(i), 'Example ' + i, 'sample://' + i, Number(i === 4), '2026-01-0' + (i + 1));
    for (const [index, role] of ['user', 'assistant'].entries()) {
      db.prepare('INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES(?,?,?,?,?)')
        .run(id, index, role, 'Review the new navigation and document the selected chat.', '2026-01-01');
    }
  }
  return db;
}

test('pinned IDs cannot fall back to another chat or IDE, even with a recent hook', t => {
  const db = seed(t);
  const resolve = (hostSource, sessionUid) => resolveActiveSession(db, {
    hostSource, sessionUid, readHook: () => ({ sessionUid: 'agy:3', ts: Date.now() }),
  });
  assert.equal(resolve('opencode').sessionUid, 'opencode:0');
  assert.equal(resolve('kiro').sessionUid, 'kiro:1');
  assert.equal(resolve('claude').sessionUid, '');
  assert.equal(resolve('kiro', 'agy:3').sessionUid, '');
  assert.equal(resolve('codex', 'codex:client-new-thread:1').sessionUid, '');
  for (const source of ['agy', 'codex', 'opencode', 'kiro', 'claude']) {
    const result = resolve(source, source + ':missing');
    assert.equal(result.sessionUid, source + ':missing');
    assert.equal(result.isNewEmptyChat, true);
  }
  const side = resolveActiveSession(db, {
    hostSource: 'codex', sessionUid: 'codex:unindexed',
    readCodexRoute: () => ({ threadId: '2', projectId: 'parent' }),
    hasCodexRollout: id => id === 'unindexed',
  });
  assert.equal(side.isNewEmptyChat, false);
  assert.equal(side.sessionUid, 'codex:unindexed');
  assert.equal(side.projectKey, 'global-unassigned');
});

test('only an explicit request enables media or decision calls, and explicit refresh flags win', () => {
  assert.equal(compactOptions().autoDescribeMedia, false);
  assert.equal(compactOptions().useDecisionTriage, false);
  const options = compactOptions({
    force: true, forceRefresh: false, useCache: false, fullSession: true,
    autoDescribeMedia: true, mediaEnrichLimit: 0, useDecisionTriage: true,
    hostSource: 'antigravity', sessionUid: 'agy:3', lang: 'ru', fetchImpl: 'bad',
  });
  assert.equal(options.forceRefresh, false);
  assert.equal(options.useCache, false);
  assert.equal(options.fullSession, true);
  assert.equal(options.autoDescribeMedia, true);
  assert.equal(options.mediaEnrichLimit, 0);
  assert.equal(options.useDecisionTriage, true);
  assert.equal(options.hostSource, 'agy');
  assert.equal(options.fetchImpl, undefined);
  assert.equal(compactOptions({ autoDescribeMedia: 'false' }).autoDescribeMedia, false);
  assert.equal(compactOptions({ force: true }).forceRefresh, true);
});

test('missing hook records never expose another chat in the same project or the latest IDE', t => {
  const locks = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-hook-stubs-'));
  t.after(() => fs.rmSync(locks, { recursive: true, force: true }));
  const item = { sessionUid: 'agy:3', projectKey: 'test', ts: 1, rendered: 'Mock context', queryPreview: 'Mock request' };
  const records = { 'agy:3': item, test: item, _latest: item };
  for (const file of ['hook-radar-state.json', 'hook-last-context.json']) {
    fs.writeFileSync(path.join(locks, file), JSON.stringify(records));
  }
  for (const read of [getLastHookInjectionState, getLastHookContextSnapshot]) {
    assert.equal(read(locks, 'agy:missing', 'test'), null);
    assert.equal(read(locks, 'kiro:1', 'test'), null);
    assert.equal(read(locks, '', 'other-project'), null);
    assert.equal(read(locks, 'agy:3', 'test').sessionUid, 'agy:3');
    assert.equal(read(locks).sessionUid, 'agy:3');
  }
});

test('consistent profile patches respect an explicit on-demand choice and filter unsupported preferences', () => {
  const explicit = chronicleProfilePatch({ injectMode: 'on_demand' });
  assert.equal(explicit.injectModeExplicit, true);
  assert.deepEqual(chronicleProfilePatch({ provider: 'ollama' }, explicit), { provider: 'ollama' });
  assert.deepEqual(uiProfilePatch({ uiLang: 'ru', ctxAlertThreshold: 96, wizardCompleted: true, arbitrary: 1 }),
    { lang: 'ru', ctxAlertThreshold: 95, wizardCompleted: true });
});

// Invoke the actual HTTP handler without opening a listening socket.
function request(server, url, body) {
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []),
    { headers: {}, url, method: body ? 'POST' : 'GET' });
  return new Promise(resolve => server.emit('request', req, {
    writeHead() {}, end(text) { resolve(JSON.parse(text)); },
  }));
}

async function openTestClients(t, customConfig = config) {
  const db = seed(t);
  const opts = { db, dbPath: ':memory:', hostSource: 'agy', config: customConfig, detectAntigravityFeatures: false };
  const { server: web } = createWebUiServer(opts);
  const sidecar = createSidecarHandlers(opts);
  const bridge = createCrossmemHostBridge(opts);
  const { server } = createCrossmemServer(opts);
  const [front, back] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  t.after(async () => { await client.close(); await server.close(); web.emit('close'); bridge.close(); });
  await server.connect(back);
  await client.connect(front);
  return { db, web, sidecar, bridge, client };
}

test('all overview adapters report the destination recording profile independently of the active IDE', async t => {
  const { web, sidecar, bridge, client } = await openTestClients(t, {
    ...config, profiles: {
      agy: { chronicle: { recordEnabled: false } },
      kiro: { chronicle: { provider: 'byok-gemini' } },
    },
  });
  const overview = (await client.callTool({
    name: 'memory_app_state', arguments: { action: 'overview', hostSource: 'agy' },
  })).structuredContent;
  for (const panel of [overview, await request(web, '/api/status?host=agy'), sidecar.getState(),
    await bridge.handle('getOverview', {})]) {
    assert.equal(panel.recordingProfiles.agy.recordEnabled, false);
    assert.equal(panel.recordingProfiles.kiro.recordEnabled, true);
    assert.ok(panel.allHookStatuses.kiro);
  }
  // The missing key stops the probe locally. Using the active host would
  // instead report that its provider is off.
  const probe = { targetIde: 'kiro', keyId: 'missing-test-key' };
  const mcpProbe = await client.callTool({
    name: 'memory_app_settings', arguments: { action: 'test_provider', hostSource: 'agy', ...probe },
  });
  for (const reply of [mcpProbe.structuredContent, await request(web, '/api/providers/test', probe),
    await sidecar.testProvider(probe), await bridge.handle('testProvider', probe)]) {
    assert.equal(reply.ok, false);
    assert.equal(reply.provider, 'byok-gemini');
    assert.equal(reply.error, 'Key not found');
  }
});

test('new Kiro setup from every UI creates just the selected hooks and surfaces invalid files', async t => {
  const { web, sidecar, bridge, client } = await openTestClients(t);
  const app = async args => (await client.callTool({
    name: 'memory_app_settings', arguments: { hostSource: 'agy', ...args },
  })).structuredContent;
  const savers = [
    patch => bridge.handle('saveConfig', patch),
    ({ targetIde, ...chronicle }) => request(web, '/api/config', { targetIde, chronicle }),
    patch => app({ action: 'config', ...patch }),
    patch => sidecar.saveProviders(patch),
  ];
  const setup = [
    () => bridge.handle('setupIde', { setupTarget: 'kiro' }),
    () => request(web, '/api/setup', { targets: ['kiro'] }),
    () => app({ action: 'setup_ide', setupTarget: 'kiro' }),
    () => sidecar.setupIde({ target: 'kiro' }),
  ];
  const originalHome = process.env.KIRO_HOME;
  t.after(() => {
    if (originalHome === undefined) delete process.env.KIRO_HOME;
    else process.env.KIRO_HOME = originalHome;
  });
  const before = loadConfig();
  t.after(() => saveConfig(before));
  const enabledSources = before.enabledSources.filter(source => source !== 'kiro');
  const loc = discoverSourceLocations(before);
  const others = [loc.codex.hooksJson, loc.claude.settingsJson, loc.opencode.pluginFile,
    path.join(os.homedir(), '.gemini', 'config', 'hooks.json')];
  const snapshot = () => others.map(file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
  const previous = snapshot();
  for (const [i, save] of savers.entries()) {
    patchConfig({ enabledSources });
    process.env.KIRO_HOME = path.join(os.homedir(), 'new-kiro-' + i);
    const file = discoverSourceLocations(before).kiro.hookFile;
    assert.equal(fs.existsSync(process.env.KIRO_HOME), false);
    const patch = { targetIde: 'kiro', injectMode: 'every_turn', recordEnabled: true };
    const enabled = await save(patch);
    assert.equal(enabled.ok, true, enabled.error);
    assert.equal(enabled.activeProfile, 'kiro');
    const hooks = JSON.parse(fs.readFileSync(file, 'utf8')).hooks;
    assert.deepEqual(hooks.map(h => h.trigger), IDE_CAPABILITIES.kiro.capabilities.hookEvents);
    assert.deepEqual(hooks.map(h => h.trigger), ['UserPromptSubmit', 'Stop']);
    assert.deepEqual(loadConfig().enabledSources, enabledSources);
    const connection = await setup[i]();
    assert.equal(connection.ok, true, connection.error);
    assert.deepEqual(loadConfig().enabledSources, [...enabledSources, 'kiro']);
    assert.ok(connection.desktopApps.kiro.mcpConfigured);
    assert.ok(connection.desktopApps.kiro.hooks.injectEnabled);
    fs.writeFileSync(file, '{broken');
    const invalidSetup = await setup[i]();
    assert.equal(invalidSetup.ok, false);
    assert.match(invalidSetup.error, /kiro.*hook/i);
    const failed = await save(patch);
    assert.equal(failed.ok, false);
    assert.equal(failed.configSaved, true);
    assert.equal(failed.error, 'kiro-hooks-not-synced');
    assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
    const now = loadConfig();
    assert.deepEqual(now.chronicle, before.chronicle);
    assert.deepEqual(now.enabledSources, [...enabledSources, 'kiro']);
    for (const id of IDE_IDS.filter(id => id !== 'kiro')) assert.deepEqual(now.profiles?.[id], before.profiles?.[id]);
    assert.deepEqual(snapshot(), previous);
  }
});

test('IDE diagnostics separate hook evidence, permissions, missing Stop, desktop and adapter errors', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-ide-health-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'hook-radar-state.json'), JSON.stringify({
    _latest: { sessionUid: 'kiro:1', ts: 50, approxTokens: 10, queryPreview: 'private' },
    test: { sessionUid: 'agy:3', ts: 60, skippedUnchanged: true, lastDelivery: { ts: 40, approxTokens: 5 } },
    empty: { sessionUid: 'claude:4', ts: 70, approxTokens: 0 },
    future: { sessionUid: 'opencode:1', ts: 150, approxTokens: 10 },
  }));
  fs.writeFileSync(path.join(dir, 'opencode-hook-error.json'), JSON.stringify({ ts: 90, reason: 'hook_timeout' }));
  const health = readIdeHookHealth(dir, 100);
  assert.deepEqual(health, { kiro: { ts: 50 }, agy: { ts: 40 }, opencode: { error: 'hook_timeout', failedAt: 90 } });
  const apps = { antigravity: { detected: true }, codex: { detected: true }, opencode: { detected: true },
    kiro: { detected: true }, claude: { detected: true, desktopDetected: true, codeDetected: true,
      desktopMcpConfigured: true, codeMcpConfigured: false } };
  const hooks = Object.fromEntries(['agy','codex','claude','opencode','kiro'].map(ide =>
    [ide, { injectEnabled: true, hasStop: ide !== 'kiro' }]));
  const report = describeIdeReadiness({ chronicle: { provider: 'off', injectMode: 'every_turn', recordEnabled: true } },
    apps, hooks, health, { state: 'awaiting_trust' });
  assert.equal(report.codex.read, 'permission');
  assert.equal(report.kiro.read, 'sent');
  assert.equal(report.kiro.write, 'missing');
  assert.equal(report.opencode.read, 'failed');
  assert.equal(report.claudeDesktop.read, 'manual');
  assert.equal(report.claude.mcp, false);
  assert.equal(report.agy.read, 'sent');
});

test('job pages and manual retries in all transports are bound to the active IDE, chat and project', async t => {
  const { db, web, sidecar, bridge, client } = await openTestClients(t);
  const insert = db.prepare(`INSERT INTO chronicle_jobs
    (session_uid,turn_id,project_key,turn_from,turn_to,status,ts,reason) VALUES('agy:3',?,'test',0,1,?,?,?)`);
  for (let i = 0; i < 21; i++) insert.run('f' + i, i === 20 ? 'failed' : 'ok', i + 1, i === 20 ? 'timeout' : '');
  const scope = { hostSource: 'agy', sessionUid: 'agy:3', projectKey: 'test' };
  const routes = [
    (p, retry) => bridge.handle(retry ? 'retryTurnJob' : 'getTurnJobs', p),
    (p, retry) => sidecar.turnJobs(p, retry),
    (p, retry) => retry ? request(web, '/api/chronicle/jobs', p)
      : request(web, '/api/chronicle/jobs?' + new URLSearchParams(p)),
    async (p, retry) => (await client.callTool({
      name: retry ? 'memory_app_settings' : 'memory_app_state',
      arguments: { action: retry ? 'retry_turn_job' : 'turn_jobs', ...p },
    })).structuredContent,
  ];
  for (const route of routes) {
    const page = await route(scope);
    assert.equal(page.total, 21);
    assert.equal(page.nextOffset, 20);
    assert.equal(page.jobs.length, 20);
    assert.equal(page.jobs[0].canRetry, true);
    assert.equal((await route({ ...scope, offset: page.nextOffset })).jobs[0].turnId, 'f0');
    assert.equal((await route({ ...scope, sessionUid: 'kiro:1' })).reason, 'scope_mismatch');
    assert.equal((await route({ ...scope, projectKey: 'another', retryTurnId: 'f20' }, true)).reason, 'scope_mismatch');
    assert.equal((await route({ ...scope, retryTurnId: 'f19' }, true)).reason, 'not_retryable');
  }
  assert.equal(db.prepare('SELECT sum(attempts) AS n FROM chronicle_jobs').get().n, 21);
});

test('All UI transports preserve checkpoint text, provenance, version and the offline history scan', async t => {
  const { web, sidecar, bridge, client } = await openTestClients(t);
  const hostSource = 'agy';
  const sessionUid = 'agy:3';
  const projectKey = 'test';
  const history = { op: 'scan', hostSource, sessionUid, projectKey };
  const app = async args => (await client.callTool({
    name: 'memory_app_settings', arguments: { ...args, hostSource },
  })).structuredContent;
  const scans = [
    await bridge.handle('historySync', history), await sidecar.historySync(history),
    await request(web, '/api/chronicle/history-sync', history), await app({ action: 'history_sync', history }),
  ];
  for (const scan of scans) {
    assert.equal(scan.ok, true, scan.error);
    assert.equal(scan.sessionCount, 4);
    assert.equal(scan.providerReady, false);
    assert.equal(scan.scope, 'project');
    assert.equal(scan.chunks, undefined);
  }
  const savers = [
    card => bridge.handle('saveCard', card),
    card => request(web, '/api/chronicle/save', card),
    card => app({ action: 'save_card', card }),
    card => sidecar.saveCard(card),
  ];
  let previous;
  for (const [i, save] of savers.entries()) {
    const fullText = 'Preserve each authored detail. '.repeat(140) + 'Final clause ' + i;
    const data = {
      projectKey, sessionUid, source: hostSource, checkpoint: true, kind: 'handoff', title: 'Continue work',
      fullText, layer2Summary: 'Next step ' + i, nextSteps: ['Run checks ' + i], skipAutoMirror: true,
      ...(previous && { topicId: previous.topicId, expectedVersion: previous.version }),
    };
    const result = await save(data);
    assert.equal(result.ok, true, result.error);
    const { card } = result;
    assert.equal(card.layer3.fullText, fullText);
    assert.deepEqual(card.layer3.nextSteps, data.nextSteps);
    assert.equal(card.lastSource, hostSource);
    assert.equal(card.lastSessionUid, sessionUid);
    assert.equal(card.version, i + 1);
    if (previous) {
      assert.equal(card.topicId, previous.topicId);
      assert.equal((await save(data)).ok, false);
    }
    previous = card;
  }
});

test('chat and project search stay within their requested boundaries across UI transports', async t => {
  const { db, web, sidecar, bridge, client } = await openTestClients(t);
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('other','Other','2026-01-01')");
  db.exec("UPDATE sessions SET project_key = 'other' WHERE session_uid = 'codex:2'");
  const query = 'navigation';
  const hostSource = 'agy';
  const searches = [
    args => sidecar.search({ query, ...args }),
    args => bridge.handle('search', { query, hostSource, ...args }),
    args => request(web, '/api/search?' + new URLSearchParams({ q: query, hostSource, ...args })),
    async args => (await client.callTool({
      name: 'memory_app_state', arguments: { action: 'search', hostSource, query, ...args },
    })).structuredContent,
  ];
  for (const search of searches) {
    const current = { scope: 'current', sessionUid: 'agy:3' };
    const one = await search(current);
    assert.deepEqual([...new Set(one.hits.map(hit => hit.sessionUid))], ['agy:3']);
    assert.deepEqual((await search({ ...current, isNewEmptyChat: true })).hits, []);
    assert.deepEqual((await search({ ...current, sessionUid: 'codex:2' })).hits, []);
    assert.deepEqual((await search({ scope: 'current' })).hits, []);
    const project = await search({ scope: 'project', projectKey: 'other' });
    assert.deepEqual([...new Set(project.hits.map(hit => hit.sessionUid))], ['codex:2']);
    assert.deepEqual((await search({ scope: 'project', sessionUid: 'agy:missing' })).hits, []);
    assert.deepEqual((await search({ scope: 'project' })).hits, []);
    const inferred = await search({ scope: 'project', sessionUid: current.sessionUid });
    assert.ok(inferred.hits.length && inferred.hits.every(hit => hit.projectKey === 'test'));
  }
});

test('bridge, Web UI, MCP and AGY return the same offline and edited handoff contract', async t => {
  const { db, web, sidecar, bridge, client } = await openTestClients(t);
  const call = async (action, args) => (await client.callTool({
    name: 'memory_app_compact', arguments: { ...args, action },
  })).structuredContent;
  const body = { sessionUid: 'agy:3', hostSource: 'agy', useAi: false, lang: 'en' };
  const empty = { sessionUid: 'agy:3', hostSource: 'agy', isNewEmptyChat: true };
  const getState = async action => (await client.callTool({
    name: 'memory_app_state', arguments: { ...empty, action },
  })).structuredContent;
  for (const result of [
    await getState('overview'),
    await getState('chronicle'),
    await request(web, '/api/status?host=agy&session=agy:3&isNewEmptyChat=1'),
    await request(web, '/api/chronicle/planes?hostSource=agy&sessionUid=agy:3&isNewEmptyChat=1'),
    await bridge.handle('getChronicle', empty),
  ]) {
    assert.equal(result.activeSession?.sessionUid, '');
    assert.equal(result.activeSession.isNewEmptyChat, true);
    assert.equal(result.lastHookInjection, null);
    if (result.contextUsage) assert.equal(result.features.compactApi, 1);
  }
  assert.equal((await call('analyze', { ...body, ...empty })).isEmptyChat, true);
  const plans = [
    await bridge.handle('compactAnalyze', body),
    await request(web, '/api/compact/plan', body),
    await call('analyze', body),
    await sidecar.compactPlan(body),
  ];
  for (const plan of plans) {
    assert.equal(plan.ok, true, plan.error);
    assert.equal(plan.mode, 'offline');
    assert.equal(plan.sessionUid, body.sessionUid);
    assert.equal(plan.compiled, plans[0].compactPrompt);
    assert.equal(plan.handoffDraft.sessionUid, body.sessionUid);
    assert.equal(plan.plan.buckets, undefined);
    assert.ok(plan.theses.length > 0);
    assert.ok(plan.stats.totalOrigTokens > 0);
    assert.ok(plan.mcpRelayPrompt && plan.agyCompactPrompt);
  }
  const edits = { plan: plans[0].plan, overrides: { customNotes: ['Retain the accessibility checklist.'] } };
  const outputs = [
    await bridge.handle('compactCompile', edits),
    await request(web, '/api/compact/compile', edits),
    await call('compile', edits),
    sidecar.compactCompile(edits),
  ];
  for (const result of outputs) {
    assert.equal(result.ok, true, result.error);
    assert.equal(result.compiled, outputs[0].compactPrompt);
    assert.match(result.compiled, /accessibility checklist/);
    assert.equal(result.handoffDraft.sessionUid, body.sessionUid);
  }
  const missing = { ...body, sessionUid: 'agy:missing' };
  assert.equal((await call('analyze', missing)).ok, false);
  assert.equal((await bridge.handle('compactAnalyze', missing)).ok, false);
  const foreign = { ...body, sessionUid: 'kiro:1' };
  assert.equal((await call('analyze', foreign)).isEmptyChat, true);
  assert.equal((await bridge.handle('compactAnalyze', foreign)).isEmptyChat, true);
  assert.equal((await request(web, '/api/compact/plan', { ...body, hostSource: 'codex' })).ok, false);
  assert.equal((await sidecar.compactPlan(foreign)).ok, false);
  assert.equal(compileCompact({ plan: [] }).ok, false);
  // No active provider or network transport. The MCP schema must preserve fullSession.
  const archived = await call('analyze', { ...body, useAi: true, fullSession: true });
  assert.equal(archived.scope, 'archive', archived.error);
  assert.equal(archived.configuredModel, 'agy-model');
  const current = await analyzeCompact(db, config, { sessionUid: 'agy:3' });
  assert.equal(current.scope, 'active', current.error);
  assert.equal(current.configuredModel, 'agy-model');
  assert.equal(current.usedLlm, false);
});
