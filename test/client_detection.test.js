import './isolate-home.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { DEFAULT_CONFIG, discoverSourceLocations, findClientExecutable, isCodexDesktopLauncher, isMacCodexAppBundle } from '../src/config.js';
import { detectInstalledClis } from '../src/cli_pool.js';
import { IDE_IDS, IDE_CAPABILITIES, PRIMARY_IDE_IDS } from '../src/ide_registry.js';
import { configureDesktopApps, detectDesktopApps, detectOpenCodeDesktopExe, syncAllIdeHooks, syncBundledCrossmemSkills } from '../src/setup.js';
import { describeIdeReadiness, runSelfDiagnostics } from '../src/diagnostics.js';

function fixture(file, text = '') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode: 0o755 });
}

test('profile folders, MCP settings and old history do not report any installed clients', () => {
  const loc = discoverSourceLocations(DEFAULT_CONFIG);
  for (const dir of [loc.kiro.home, loc.claude.configDir, path.dirname(loc.claude.desktopConfig)]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const detect = () => detectDesktopApps(DEFAULT_CONFIG, { findExecutable: () => '', opencodeDesktopExe: '' });
  const bare = detect();
  assert.equal(bare.kiro.detected, false);
  assert.equal(bare.kiro.settingsAvailable, false);
  assert.equal(bare.claude.detected, false);
  assert.equal(bare.claude.settingsAvailable, false);
  for (const file of [loc.kiro.mcpConfig, loc.claude.codeMcpConfig, loc.claude.desktopConfig, loc.agy.mcpConfig]) {
    fixture(file, '{"mcpServers":{"crossmem":{"command":"crossmem"}}}');
  }
  fixture(loc.codex.configToml, '[mcp_servers.crossmem]');
  fixture(loc.opencode.configJson, '{"mcp":{"crossmem":{"type":"local"}}}');
  for (const dir of [loc.kiro.sessionsDir, loc.claude.projectsDir, loc.agy.brainDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const apps = detect();
  for (const [name, app] of Object.entries(apps)) {
    assert.equal(app.detected, false, name);
    assert.equal(app.settingsAvailable, true, name);
    assert.equal(app.mcpConfigured, true, name);
  }
  assert.equal(apps.codex.historyAvailable, false);
  assert.equal(apps.claude.codeHistoryAvailable, true);
  assert.equal(apps.kiro.historyAvailable, true);
  assert.deepEqual(describeIdeReadiness(DEFAULT_CONFIG, apps, {}, {}), {});
  const desktop = detectDesktopApps(DEFAULT_CONFIG, {
    findExecutable: id => id === 'claude-desktop' ? 'desktop' : '', opencodeDesktopExe: '',
  });
  assert.equal(desktop.claude.codeDetected, false);
  assert.deepEqual(Object.keys(describeIdeReadiness(DEFAULT_CONFIG, desktop, {}, {})), ['claudeDesktop']);
});

test('beta integrations require explicit setup and never trigger automatic repair in a primary host', async t => {
  assert.deepEqual(PRIMARY_IDE_IDS, ['agy', 'codex', 'claude', 'opencode']);
  assert.deepEqual(IDE_IDS.filter(id => IDE_CAPABILITIES[id].beta), ['kiro']);
  const apps = detectDesktopApps(DEFAULT_CONFIG, { findExecutable: id => /^(claude|kiro)/.test(id) ? id : '', opencodeDesktopExe: '' });
  assert.equal(apps.opencode.beta, false);
  assert.equal(apps.claude.beta, false);
  assert.equal(apps.claude.detected, true);
  assert.equal(apps.kiro.detected, true);
  assert.equal(apps.kiro.beta, true);
  const loc = discoverSourceLocations(DEFAULT_CONFIG);
  for (const dir of [loc.claude.configDir, loc.kiro.home]) fs.mkdirSync(dir, { recursive: true });
  for (const name of ['claude', 'kiro-cli', 'opencode']) {
    const exe = path.join(os.homedir(), '.local', 'bin', name + (process.platform === 'win32' ? '.exe' : ''));
    fixture(exe);
    t.after(() => fs.unlinkSync(exe));
  }
  const installed = detectDesktopApps(DEFAULT_CONFIG, { refreshClients: true });
  for (const id of ['claude', 'kiro', 'opencode']) assert.ok(installed[id].detected, id);
  const implicit = configureDesktopApps({ dryRun: true });
  assert.ok(implicit.results.opencode);
  assert.ok(implicit.results.claude);
  assert.equal(implicit.results.kiro, undefined);
  const skills = syncBundledCrossmemSkills({ dryRun: true });
  assert.ok(skills.synced.claude);
  assert.equal(skills.synced.kiro, undefined);
  const repair = syncAllIdeHooks('every_turn', { apps, targets: 'all', onlyDetected: true, dryRun: true });
  assert.equal(repair.results.claude.ok, true);
  assert.equal(repair.results.claude.skipped, undefined);
  assert.equal(repair.results.kiro.reason, 'beta-opt-in');
  const manual = configureDesktopApps({ targets: ['claude-code', 'kiro', 'opencode'], dryRun: true, patchAsar: false });
  assert.equal(manual.results.claude.beta, false);
  assert.equal(manual.results.opencode.beta, false);
  assert.equal(manual.results.kiro.beta, true);
  const diag = await runSelfDiagnostics({ hostSource: 'agy', inCoreDaemon: true, cfg: DEFAULT_CONFIG, apps,
    skipCodexTrustProbe: true, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) });
  const integration = diag.checks.find(c => c.id === 'ide_integration');
  // Since Claude is now a primary IDE and unconfigured in this synthetic fixture, diagnostics flags it as 1-click fixable!
  assert.equal(integration.status, 'warn', integration.summary);
  assert.equal(integration.fixable, true);
  for (const id of ['claude', 'claudeDesktop', 'kiro']) assert.ok(integration.readiness[id], id);
});

test('Windows discovery verifies executable files and separates npm Claude Code from Desktop', () => {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA;
  const npm = path.join(process.env.APPDATA, 'npm');
  const env = { LOCALAPPDATA: local, APPDATA: process.env.APPDATA, PATH: path.join(local, 'Programs', 'Claude') };
  const find = id => findClientExecutable(id, { home, env, platform: 'win32' });
  const desktop = path.join(local, 'Programs', 'Claude', 'Claude.exe');
  const cli = path.join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  fixture(desktop);
  assert.equal(find('claude-desktop'), desktop);
  assert.equal(find('claude-code'), '');
  fixture(path.join(npm, 'claude.cmd'));
  assert.equal(find('claude-code'), path.join(npm, 'claude.cmd'));
  fixture(cli);
  assert.equal(find('claude-code'), cli);
  if (process.platform === 'win32') {
    const apps = discoverSourceLocations(DEFAULT_CONFIG);
    assert.ok(apps.claude.codeInstalled);
    assert.ok(apps.claude.desktopInstalled);
    const tools = detectInstalledClis({ fetchModels: false, force: true });
    assert.equal(tools.claude.path, cli);
    assert.ok(!DEFAULT_CONFIG.chronicle.routing.cliEnabled.includes('claude'));
  }
  fs.mkdirSync(path.join(npm, 'kiro.cmd'), { recursive: true });
  assert.equal(find('kiro'), '');
  for (const [id, file] of [
    ['kiro', path.join(home, '.local', 'bin', 'kiro-cli.exe')],
    ['opencode', path.join(npm, 'opencode.cmd')],
    ['agy', path.join(local, 'agy', 'bin', 'agy.exe')],
    ['codex', path.join(npm, 'codex.cmd')],
  ]) {
    fixture(file);
    assert.equal(find(id), file);
  }
});

test('AppContainer redirection and a Store application alias do not hide real clients', t => {
  const home = path.join(os.homedir(), 'appcontainer');
  const local = path.join(home, 'AppData', 'Local');
  const pkg = path.join(local, 'Programs', 'ai.opencode.desktop');
  const env = { LOCALAPPDATA: path.join(home, 'sandbox'), PATH: '' };
  const opts = { home, platform: 'win32', env };
  const alias = path.join(local, 'Microsoft', 'WindowsApps', 'claude-desktop.exe');
  const target = path.join(home, 'WindowsApps', 'Claude_test', 'app', 'Claude.exe');
  const stat = fs.statSync;
  const readlink = fs.readlinkSync;
  t.mock.method(fs, 'statSync', (name, ...args) => {
    if (name === alias) throw Object.assign(new Error('alias'), { code: 'EACCES' });
    return stat(name, ...args);
  });
  t.mock.method(fs, 'readlinkSync', (name, ...args) => name === alias ? target : readlink(name, ...args));
  assert.equal(findClientExecutable('claude-desktop', opts), '');
  fixture(target);
  assert.equal(findClientExecutable('claude-desktop', opts), alias);
  assert.equal(findClientExecutable('claude-code', opts), '');
  fixture(path.join(pkg, 'OpenCode.exe'));
  fixture(path.join(pkg, 'resources', 'opencode-cli.exe'));
  assert.equal(findClientExecutable('opencode', opts), path.join(pkg, 'resources', 'opencode-cli.exe'));
  if (process.platform === 'win32') assert.equal(detectOpenCodeDesktopExe(home), path.join(pkg, 'OpenCode.exe'));
});

test('Claude Code vs Claude Desktop memory_app_open UI delivery and surgical memory_save MCP schema', async () => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
  const { createCrossmemServer } = await import('../src/mcp_server.js');
  const { openDatabase, upsertProject } = await import('../src/db.js');

  const dbPath = path.join(os.tmpdir(), `cm-claude-mcp-${process.pid}-${Date.now()}.db`);
  const db = openDatabase(dbPath);
  upsertProject(db, { projectKey: 'claude-proj', label: 'ClaudeProj' }, DEFAULT_CONFIG);
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO sessions(session_uid, source, native_id, title, project_key, cwd, file_path, turn_count, is_subagent, started_at, last_activity_at)
    VALUES ('claude:cc-101', 'claude', 'cc-101', 'Claude Code Setup', 'claude-proj', 'C:/dev/claude-proj', 'claude://101', 2, 0, ?, ?)
  `).run(nowIso, nowIso);

  const openedUrls = [];
  const runWithClient = async (clientName, fn) => {
    const { server } = createCrossmemServer({
      db,
      dbPath,
      config: DEFAULT_CONFIG,
      disableLiveHostIndex: true,
      disableCoreDaemon: true,
      openBrowserImpl: async (url, meta) => { openedUrls.push({ clientName, url, meta }); },
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: clientName, version: '2.1.346' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      await fn(client);
    } finally {
      await client.close();
      await server.close();
    }
  };

  try {
    // 1. Claude Code CLI (terminal client) auto-opens browser with view=wizard & host=claude & session=claude:cc-101
    await runWithClient('claude-code', async (client) => {
      const res = await client.callTool({
        name: 'memory_app_open',
        arguments: { tab: 'wizard', sessionUid: 'claude:cc-101' },
      });
      assert.equal(res.isError, undefined);
      assert.equal(res.structuredContent.browserOpened, true);
      assert.equal(openedUrls.length, 1);
      assert.match(openedUrls[0].url, /view=wizard/);
      assert.match(openedUrls[0].url, /host=claude/);
      assert.match(openedUrls[0].url, /session=claude%3Acc-101/);

      // 2. Surgical memory_save operations pass through MCP Zod schema intact
      const created = JSON.parse((await client.callTool({
        name: 'memory_save',
        arguments: {
          workspace: 'claude-proj',
          kind: 'decision',
          title: 'Claude Code UI onboarding policy',
          canonFacts: ['Initial draft fact one', 'Initial draft fact two'],
          knownDefects: [{ title: 'Missing wizard auto-open', status: 'open' }],
          source: 'claude',
          sessionUid: 'claude:cc-101',
        },
      })).content[0].text);
      assert.equal(created.ok, true);
      const tid = created.card.topicId;

      const updated = JSON.parse((await client.callTool({
        name: 'memory_save',
        arguments: {
          topicId: tid,
          expectedVersion: created.card.version,
          factOperations: [
            { op: 'UPDATE', targetId: 'F1', text: 'Claude Code auto-launches Web UI on memory_app_open.' },
            { op: 'ADD', text: 'Claude Desktop renders SEP-1865 MCP App inline.' },
          ],
          changeReason: 'Surgical MCP factOperations verification',
        },
      })).content[0].text);
      assert.equal(updated.ok, true);
      assert.equal(updated.card.layer3.canonFacts.length, 3);
      assert.match(updated.card.layer3.canonFacts[0].text, /auto-launches Web UI/);

      const resolved = JSON.parse((await client.callTool({
        name: 'memory_save',
        arguments: {
          action: 'resolve_defect',
          topicId: tid,
          defectTitle: 'Missing wizard auto-open',
          resolutionNote: 'Verified via InMemoryTransport & real claude.exe 2.1.346',
        },
      })).content[0].text);
      assert.equal(resolved.ok, true);
      assert.equal(resolved.card.layer3.knownDefects[0].status, 'resolved');
    });

    // 3. Claude Desktop GUI renders inline SEP-1865 MCP App without popping an external browser tab
    await runWithClient('claude-desktop', async (client) => {
      const res = await client.callTool({
        name: 'memory_app_open',
        arguments: { tab: 'wizard' },
      });
      assert.equal(res.structuredContent.claudeVariant, 'desktop');
      assert.equal(res.structuredContent.browserOpened, false);
      assert.equal(openedUrls.length, 1);
    });
  } finally {
    db.close();
    for (const ext of ['', '-wal', '-shm']) {
      try { fs.unlinkSync(dbPath + ext); } catch {}
    }
  }
});

test('PR #10: macOS ChatGPT.app Codex detection verifies bundle markers and ignores plain ChatGPT.app', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-mac-codex-'));
  try {
    const plainApp = path.join(tmpRoot, 'Plain', 'Applications', 'ChatGPT.app');
    fixture(path.join(plainApp, 'Contents', 'MacOS', 'ChatGPT'), '#!/bin/sh\n');
    fixture(path.join(plainApp, 'Contents', 'Info.plist'), '<dict><key>CFBundleIdentifier</key><string>com.openai.chat</string></dict>');
    assert.equal(isMacCodexAppBundle(plainApp), false);
    assert.equal(findClientExecutable('codex', { home: path.join(tmpRoot, 'Plain'), env: { PATH: '' }, platform: 'darwin' }), '');

    const plistHome = path.join(tmpRoot, 'Plist');
    const plistApp = path.join(plistHome, 'Applications', 'ChatGPT.app');
    const plistExe = path.join(plistApp, 'Contents', 'MacOS', 'ChatGPT');
    fixture(plistExe, '#!/bin/sh\n');
    fixture(path.join(plistApp, 'Contents', 'Info.plist'), '<dict><key>CFBundleIdentifier</key><string>com.openai.codex</string></dict>');
    assert.equal(isMacCodexAppBundle(plistApp), true);
    assert.equal(isCodexDesktopLauncher(plistExe), true);
    assert.equal(isCodexDesktopLauncher('/Applications/Codex.app/Contents/MacOS/Codex'), true);
    assert.equal(findClientExecutable('codex', { home: plistHome, env: { PATH: '' }, platform: 'darwin' }), plistExe);

    const cliHome = path.join(tmpRoot, 'BundledCli');
    const cliApp = path.join(cliHome, 'Applications', 'ChatGPT.app');
    const bundledCli = path.join(cliApp, 'Contents', 'Resources', 'codex-cli', 'bin', 'codex');
    fixture(bundledCli, '#!/bin/sh\n');
    assert.equal(isMacCodexAppBundle(cliApp), true);
    assert.equal(findClientExecutable('codex', { home: cliHome, env: { PATH: '' }, platform: 'darwin' }), bundledCli);
  } finally {
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
  }
});

test('Tray-restore activation planners support Windows MSIX/EXE, macOS, and Linux without alias or killing running apps', async () => {
  const {
    buildCodexWindowActivateCommand,
    buildWindowsRestoreWindowScript,
    activateCodexDesktopWindow,
  } = await import('../src/codex_launcher.js');
  const {
    buildOpenCodeWindowActivateCommand,
    activateOpenCodeDesktopWindow,
  } = await import('../src/opencode_launcher.js');

  const msixPlan = buildCodexWindowActivateCommand(
    { found: true, platform: 'win32-msix', packageFamilyName: 'OpenAI.Codex_2p2nqsd0c76g0', appId: 'App' },
    'win32',
  );
  assert.deepEqual(msixPlan, { method: 'win32-msix-win32-restore', command: '', args: [] });
  assert.ok(!JSON.stringify(msixPlan).includes('shell:AppsFolder'));
  assert.deepEqual(
    buildCodexWindowActivateCommand({ found: true, platform: 'win32-exe', exePath: 'C:\\Codex\\Codex.exe' }, 'win32'),
    { method: 'win32-exe-second-instance', command: 'C:\\Codex\\Codex.exe', args: [] },
  );
  assert.deepEqual(
    buildCodexWindowActivateCommand({ found: true, platform: 'darwin', appPath: '/Applications/ChatGPT.app' }, 'darwin'),
    { method: 'darwin-open-activate', command: 'open', args: ['-a', '/Applications/ChatGPT.app'] },
  );
  assert.deepEqual(
    buildCodexWindowActivateCommand({ found: true, platform: 'linux', exePath: '/usr/bin/codex' }, 'linux'),
    { method: 'linux-second-instance', command: '/usr/bin/codex', args: [] },
  );

  assert.deepEqual(
    buildOpenCodeWindowActivateCommand({ found: true, platform: 'win32-exe', exePath: 'C:\\OpenCode\\OpenCode.exe' }, 'win32'),
    { method: 'win32-second-instance', command: 'C:\\OpenCode\\OpenCode.exe', args: [] },
  );
  assert.deepEqual(
    buildOpenCodeWindowActivateCommand({ found: true, platform: 'darwin', appPath: '/Applications/OpenCode.app' }, 'darwin'),
    { method: 'darwin-open-activate', command: 'open', args: ['-a', '/Applications/OpenCode.app'] },
  );

  const psScript = buildWindowsRestoreWindowScript("*OpenAI.Codex*\\app\\ChatGPT.exe");
  assert.match(psScript, /EnumWindows/);
  assert.match(psScript, /Chrome_WidgetWin_1/);
  assert.match(psScript, /ShowWindow\(h, 5\)/);
  assert.match(psScript, /ShowWindow\(h, 9\)/);
  assert.match(psScript, /SetForegroundWindow\(h\)/);
  assert.ok(!psScript.includes('chatgpt-desktop.exe'));

  // Isolated custom profile skips OS window activation cleanly during tests
  const skippedCodex = await activateCodexDesktopWindow({ port: 1, userDataDir: 'C:\\tmp\\isolated' });
  assert.equal(skippedCodex.ok, true);
  assert.equal(skippedCodex.method, 'cdp-only');

  const skippedOc = await activateOpenCodeDesktopWindow({ found: true, exePath: 'C:\\OpenCode\\OpenCode.exe' }, { userDataDir: 'C:\\tmp\\isolated' });
  assert.equal(skippedOc.ok, true);
  assert.equal(skippedOc.method, 'skipped');
});

test('isCodexDesktopLauncher flags MSIX execution aliases and resolveUpgradedMsixCacheEntry detects Store updates', async () => {
  assert.equal(
    isCodexDesktopLauncher('C:/Users/me/AppData/Local/Microsoft/WindowsApps/chatgpt-desktop.exe'),
    true,
  );
  assert.equal(
    isCodexDesktopLauncher('C:/Users/me/AppData/Local/Microsoft/WindowsApps/OpenAI.Codex_2p2nqsd0c76g0/chatgpt-desktop.exe'),
    true,
  );
  assert.equal(
    isCodexDesktopLauncher('C:/Users/me/AppData/Local/Microsoft/WindowsApps/codex-desktop.exe'),
    true,
  );

  const { resolveUpgradedMsixCacheEntry } = await import('../src/codex_launcher.js');
  const cached = {
    found: true,
    platform: 'win32-msix',
    name: 'OpenAI.Codex',
    version: '26.1215.5372.0',
    packageFamilyName: 'OpenAI.Codex_2p2nqsd0c76g0',
    appId: 'App',
    installLocation: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0',
    exePath: 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe',
  };

  const upgraded = resolveUpgradedMsixCacheEntry(cached, {
    platform: 'win32',
    readActivePackageFullName: () => 'OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0',
    existsSync: (p) => p === 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe',
  });
  assert.equal(upgraded.upgraded, true);
  assert.equal(upgraded.stale, false);
  assert.equal(upgraded.entry.version, '26.1218.6710.0');
  assert.equal(upgraded.entry.packageFullName, 'OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0');
  assert.equal(
    upgraded.entry.installLocation,
    'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0',
  );
  assert.equal(
    upgraded.entry.exePath,
    'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe',
  );

  const unchanged = resolveUpgradedMsixCacheEntry(cached, {
    platform: 'win32',
    readActivePackageFullName: () => 'OpenAI.Codex_26.1215.5372.0_x64__2p2nqsd0c76g0',
    existsSync: () => true,
  });
  assert.equal(unchanged.upgraded, false);
  assert.equal(unchanged.stale, false);
  assert.equal(unchanged.entry, cached);

  const missingReg = resolveUpgradedMsixCacheEntry(cached, {
    platform: 'win32',
    readActivePackageFullName: () => '',
    existsSync: () => true,
  });
  assert.equal(missingReg.upgraded, false);
  assert.equal(missingReg.stale, false);
  assert.equal(missingReg.entry, cached);

  const stale = resolveUpgradedMsixCacheEntry(cached, {
    platform: 'win32',
    readActivePackageFullName: () => 'OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0',
    existsSync: () => false,
  });
  assert.equal(stale.upgraded, false);
  assert.equal(stale.stale, true);
  assert.equal(stale.entry, null);
});
