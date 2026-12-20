import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import vm from 'node:vm';
import {
  getOpenCodeAsarPatchStatus,
  OPENCODE_LOADER_BEGIN,
  patchOpenCodeDesktopAsar,
  readAsarFile,
  unpatchOpenCodeDesktopAsar,
} from '../src/asar_patcher.js';
import { buildHttpHostTopbarBundle, createCrossmemHostBridge } from '../src/codex_launcher.js';
import { loadConfig, patchConfig, patchIdeProfile, resolveEffectiveConfig } from '../src/config.js';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';
import {
  discoverOpenCodeLocalService,
  getCachedOpenCodeContextUsage,
  readOpenCodeLiveQuota,
  resetOpenCodeQuotaCacheForTests,
} from '../src/quota.js';
import { readSessionContextUsage } from '../src/updater.js';
import { openDatabase } from '../src/db.js';
import { createOpenCodeDesktopShortcut } from '../src/opencode_launcher.js';
import { indexOpencodeSessions, readOpencodeContextUsage } from '../src/parsers/opencode.js';
import { indexAllSources } from '../src/parsers/index.js';
import { searchMemory } from '../src/search.js';
import {
  clearScopeSettings,
  deleteSetting,
  getScopeSettings,
  getSetting,
  listAllSettings,
  normalizeSettingScope,
  patchScopeSettings,
  setSetting,
} from '../src/settings_store.js';
import {
  configureDesktopApps,
  configureOpencodePluginHook,
  getOpencodePluginHookStatus,
  uninstallCrossmemIntegrations,
} from '../src/setup.js';
import { startWebUiServer } from '../src/webui.js';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createOpencodeV2Fixture(dbPath, projectDir) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const ocdb = new DatabaseSync(dbPath);
  ocdb.exec(`
    CREATE TABLE project (
      id TEXT PRIMARY KEY,
      worktree TEXT NOT NULL,
      name TEXT,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL
    );
    CREATE TABLE session_v2 (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      parent_id TEXT,
      fork_session_id TEXT,
      slug TEXT NOT NULL,
      directory TEXT NOT NULL,
      path TEXT,
      title TEXT,
      version TEXT NOT NULL,
      cost REAL DEFAULT 0 NOT NULL,
      tokens_input INTEGER DEFAULT 0 NOT NULL,
      tokens_output INTEGER DEFAULT 0 NOT NULL,
      tokens_reasoning INTEGER DEFAULT 0 NOT NULL,
      tokens_cache_read INTEGER DEFAULT 0 NOT NULL,
      tokens_cache_write INTEGER DEFAULT 0 NOT NULL,
      agent TEXT,
      model TEXT,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL,
      time_archived INTEGER
    );
    CREATE TABLE session_message (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL,
      seq INTEGER NOT NULL,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL,
      data TEXT NOT NULL
    );
    CREATE TABLE session_part (
      message_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      ordinal INTEGER NOT NULL,
      type TEXT NOT NULL,
      call_id TEXT,
      time_created INTEGER NOT NULL,
      time_updated INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (message_id, ordinal)
    );
  `);

  const now = Date.now();
  ocdb.prepare('INSERT INTO project VALUES (?, ?, ?, ?, ?)').run('proj_oc_1', projectDir, 'DemoApp', now - 5000, now);
  ocdb.prepare(`
    INSERT INTO session_v2(
      id, project_id, parent_id, fork_session_id, slug, directory, title, version,
      cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write,
      agent, model, time_created, time_updated
    ) VALUES (?, ?, NULL, NULL, 'demo-slug', ?, 'Fix SQLite settings store', '2.5.1', 0, 24000, 1800, 200, 14000, 0, 'build', ?, ?, ?)
  `).run('ses_opencode_test_001', 'proj_oc_1', projectDir, JSON.stringify({ id: 'claude-sonnet-4', providerID: 'anthropic' }), now - 4000, now - 1000);

  ocdb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_u1', 'ses_opencode_test_001', 'user', 1, now - 3000, now - 3000,
    JSON.stringify({ text: 'Migrate settings into unified memory.db and check token sk-proj-1234567890abcdefghijklmnop' })
  );
  ocdb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_a1', 'ses_opencode_test_001', 'assistant', 2, now - 2000, now - 2000,
    JSON.stringify({ agent: 'build', model: { id: 'claude-sonnet-4', providerID: 'anthropic' }, finish: 'stop' })
  );
  ocdb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    'msg_idle', 'ses_opencode_test_001', 'idle', 3, now - 1000, now - 1000,
    JSON.stringify({ outcome: 'succeeded' })
  );

  ocdb.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, NULL, ?, ?, ?)').run(
    'msg_a1', 'ses_opencode_test_001', 0, 'reasoning', now - 2000, now - 2000,
    JSON.stringify({ type: 'reasoning', text: 'Internal chain of thought that should not pollute search index' })
  );
  ocdb.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    'msg_a1', 'ses_opencode_test_001', 1, 'tool', 'call_1', now - 1900, now - 1900,
    JSON.stringify({ type: 'tool', tool: 'edit_file', state: { input: { filePath: 'src/settings_store.js' } } })
  );
  ocdb.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, NULL, ?, ?, ?)').run(
    'msg_a1', 'ses_opencode_test_001', 2, 'text', now - 1800, now - 1800,
    JSON.stringify({ type: 'text', text: 'Added unified settings table with global, ide:opencode, and chat scopes in memory.db.' })
  );

  ocdb.close();
}

test('Unified settings table in memory.db: CRUD, scopes, config migration, deletion & HTTP /api/settings', async () => {
  const tmp = makeTmpDir('crossmem-settings-db-');
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = tmp;
  let webui = null;
  try {
    // 1. Seed legacy config.json BEFORE memory.db exists -> loadConfig must auto-migrate into memory.db
    const legacyCfgPath = path.join(tmp, 'config.json');
    fs.writeFileSync(legacyCfgPath, JSON.stringify({
      schemaVersion: 1,
      ui: { updateChannel: 'beta', autoUpdate: true, lang: 'ru' },
      search: { vectorModel: 'bge-m3', vectorEnabled: true },
    }, null, 2));

    const migrated = loadConfig();
    assert.equal(migrated.ui.updateChannel, 'beta');
    assert.equal(migrated.search.vectorModel, 'bge-m3');

    // Even if config.json is deleted, memory.db remains the single source of truth!
    fs.unlinkSync(legacyCfgPath);
    const restoredFromDb = loadConfig();
    assert.equal(restoredFromDb.ui.updateChannel, 'beta');
    assert.equal(restoredFromDb.search.vectorModel, 'bge-m3');

    // 2. Scoped settings CRUD (global, ide:antigravity, ide:opencode, chat:<id>)
    const db = openDatabase(path.join(tmp, 'memory.db'));
    assert.equal(normalizeSettingScope('agy'), 'ide:antigravity');
    assert.equal(normalizeSettingScope('opencode'), 'ide:opencode');
    assert.equal(normalizeSettingScope('chat:ses_123'), 'chat:ses_123');

    patchScopeSettings(db, 'ide:antigravity', { uiLang: 'ru', chatWidth: 'wide' });
    patchScopeSettings(db, 'ide:opencode', { ctxAlertThreshold: 85, bookmarksEnabled: true });
    setSetting(db, 'chat:ses_123', 'pinnedTopic', 'TOP-1');

    assert.equal(getSetting(db, 'antigravity', 'uiLang'), 'ru');
    assert.equal(getSetting(db, 'opencode', 'ctxAlertThreshold'), 85);
    assert.equal(getSetting(db, 'chat:ses_123', 'pinnedTopic'), 'TOP-1');

    const all = listAllSettings(db, { scopes: ['global', 'ide:antigravity', 'ide:opencode', 'chat:ses_123'] });
    assert.equal(all.global.updateChannel, 'beta');
    assert.equal(all['ide:antigravity'].chatWidth, 'wide');
    assert.equal(all['ide:opencode'].bookmarksEnabled, true);
    assert.equal(all['chat:ses_123'].pinnedTopic, 'TOP-1');

    // Per-IDE profile write mirrors cleanly to memory.db
    patchIdeProfile('opencode', { ui: { chatWidth: 'full' } });
    const effOc = resolveEffectiveConfig(loadConfig(), 'opencode');
    assert.equal(effOc.ui.chatWidth, 'full');
    assert.equal(getScopeSettings(db, 'ide:opencode').profile?.ui?.chatWidth, 'full');

    deleteSetting(db, 'chat:ses_123', 'pinnedTopic');
    assert.equal(getSetting(db, 'chat:ses_123', 'pinnedTopic', null), null);
    clearScopeSettings(db, 'ide:opencode');
    assert.deepEqual(getScopeSettings(db, 'ide:opencode'), {});
    db.close();

    // 3. HTTP /api/settings endpoints on Web UI server
    webui = await startWebUiServer({ port: 0, dbPath: path.join(tmp, 'memory.db'), disableCliBroker: true });
    const postRes = await fetch(`${webui.url}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scopes: {
          global: { updateChannel: 'beta', autoUpdate: false },
          'ide:opencode': { ctxEnabled: true, lang: 'en' },
        },
      }),
    });
    assert.equal(postRes.status, 200);
    const getRes = await fetch(`${webui.url}/api/settings?scope=ide:opencode`);
    const getData = await getRes.json();
    assert.equal(getData.ok, true);
    assert.equal(getData.settings.ctxEnabled, true);
    assert.equal(loadConfig().ui.autoUpdate, false);

    // Restore patchConfig check
    patchConfig({ ui: { autoUpdate: true } });
    assert.equal(loadConfig().ui.autoUpdate, true);
  } finally {
    if (webui) await webui.close();
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }
});

test('OpenCode Beta parser (v2 + v1), live context usage, MCP/plugin setup & isolated per-IDE uninstall', () => {
  const tmp = makeTmpDir('crossmem-opencode-');
  const prevHome = process.env.CROSSMEM_HOME;
  const prevOcData = process.env.OPENCODE_DATA;
  const prevOcCfg = process.env.OPENCODE_CONFIG_DIR;
  try {
    const cmHome = path.join(tmp, '.crossmem');
    const ocData = path.join(tmp, 'opencode-data');
    const ocCfg = path.join(tmp, 'opencode-config');
    const projDir = path.join(tmp, 'workspace', 'DemoApp');
    fs.mkdirSync(projDir, { recursive: true });
    fs.mkdirSync(ocCfg, { recursive: true });
    process.env.CROSSMEM_HOME = cmHome;
    process.env.OPENCODE_DATA = ocData;
    process.env.OPENCODE_CONFIG_DIR = ocCfg;

    const ocDbPath = path.join(ocData, 'opencode.db');
    createOpencodeV2Fixture(ocDbPath, projDir);

    // 1. Live context usage reader directly from opencode.db (when OpenCode has no config/models.json, reports real tokens with limitUnknown: true instead of inventing 200k!)
    const liveCtx = readOpencodeContextUsage(ocDbPath, 'ses_opencode_test_001', { homeDir: tmp });
    assert.equal(liveCtx?.ok, true);
    assert.equal(liveCtx.model, 'anthropic/claude-sonnet-4');
    assert.equal(liveCtx.usedTokens, 40000);
    assert.equal(liveCtx.contextWindow, 0);
    assert.equal(liveCtx.pct, null);
    assert.equal(liveCtx.limitUnknown, true);
    assert.equal(readOpencodeContextUsage(ocDbPath, 'ses_missing'), null);
    assert.equal(readOpencodeContextUsage(ocDbPath)?.sessionId, liveCtx.sessionId);

    // 2. Incremental SQLite parser + secret redaction + FTS5 search
    const db = openDatabase(path.join(cmHome, 'memory.db'));
    const cfg = loadConfig();
    const res1 = indexOpencodeSessions(db, { dbPath: ocDbPath }, cfg, { skipGit: true });
    assert.equal(res1.scanned, 1);
    assert.equal(res1.updated, 1);
    assert.equal(res1.newTurns, 2);

    // Second pass skips unchanged session incrementally
    const res2 = indexOpencodeSessions(db, { dbPath: ocDbPath }, cfg, { skipGit: true });
    assert.equal(res2.skipped, 1);
    assert.equal(res2.updated, 0);

    // Secret was redacted and reasoning blob was excluded
    const msgs = db.prepare('SELECT role, text, tool_summary FROM messages WHERE session_uid = ? ORDER BY turn_index ASC').all('opencode:ses_opencode_test_001');
    assert.equal(msgs.length, 2);
    assert.doesNotMatch(msgs[0].text, /sk-proj-1234567890/);
    assert.doesNotMatch(msgs[1].text, /Internal chain of thought/);
    assert.match(msgs[1].tool_summary, /edit_file/);

    // Search via indexAllSources + searchMemory finds OpenCode session
    const hits = searchMemory(db, cfg, { query: 'unified settings table scopes', sources: ['opencode'], scope: 'all', limit: 5 });
    const list = hits.hits || hits.results || [];
    assert.ok(list.length >= 1);
    assert.equal(list[0].source, 'opencode');
    assert.equal(list[0].sessionUid, 'opencode:ses_opencode_test_001');

    // indexAllSources integrates OpenCode seamlessly
    const allIdx = indexAllSources(db, cfg, { sources: ['opencode'], skipGit: true });
    assert.equal(allIdx.ok, true);
    assert.equal(allIdx.bySource.opencode.scanned, 1);
    db.close();

    // 3. Setup OpenCode MCP (preserving existing JSONC comments/keys) + plugin hook
    const ocJsonPath = path.join(ocCfg, 'opencode.json');
    fs.writeFileSync(ocJsonPath, '{\n  // user comment\n  "theme": "dark",\n  "mcp": { "existing": { "type": "local", "command": ["echo", "hi"] } }\n}\n', 'utf8');
    const setupRes = configureDesktopApps({
      targets: ['opencode'],
      binScript: path.resolve('bin', 'crossmem.js'),
      patchAsar: false,
    });
    assert.equal(setupRes.ok, true);
    assert.equal(setupRes.results.opencode.changed, true);
    const parsedOc = JSON.parse(fs.readFileSync(ocJsonPath, 'utf8'));
    assert.equal(parsedOc.theme, 'dark');
    assert.ok(parsedOc.mcp.existing);
    assert.equal(parsedOc.mcp.crossmem.type, 'local');
    assert.equal(parsedOc.mcp.crossmem.enabled, true);

    const hookSt = getOpencodePluginHookStatus(path.join(ocCfg, 'plugin', 'crossmem.js'));
    assert.equal(hookSt.installed, true);
    assert.equal(hookSt.hasStop, true);

    // Update hook mode to every_turn
    const hUpd = configureOpencodePluginHook('every_turn', { recordEnabled: true, pluginPath: path.join(ocCfg, 'plugin', 'crossmem.js') });
    assert.equal(hUpd.ok, true);
    assert.equal(getOpencodePluginHookStatus(path.join(ocCfg, 'plugin', 'crossmem.js')).mode, 'every_turn');

    // 4. Isolated per-IDE uninstall (--target opencode) removes ONLY OpenCode while preserving Codex/Claude/AGY!
    const fakeCodexToml = path.join(tmp, '.codex', 'config.toml');
    fs.mkdirSync(path.dirname(fakeCodexToml), { recursive: true });
    fs.writeFileSync(fakeCodexToml, '[mcp_servers.crossmem]\ncommand = "node"\nargs = ["crossmem.js"]\n', 'utf8');

    const unRes = uninstallCrossmemIntegrations({
      targets: ['opencode'],
      homeDir: tmp,
      unpatchAsar: false,
      locations: {
        agy: { mcpConfig: path.join(tmp, '.gemini', 'config', 'mcp_config.json') },
        codex: { home: path.join(tmp, '.codex'), configToml: fakeCodexToml },
        claude: { configDir: path.join(tmp, '.claude') },
        opencode: { configDir: ocCfg, configJson: ocJsonPath, pluginFile: path.join(ocCfg, 'plugin', 'crossmem.js') },
      },
    });
    assert.equal(unRes.ok, true);
    assert.deepEqual(unRes.targets, ['opencode']);
    assert.equal(unRes.removed.mcp.opencode.removed, true);
    assert.equal(fs.existsSync(path.join(ocCfg, 'plugin', 'crossmem.js')), false);
    const afterUnOc = JSON.parse(fs.readFileSync(ocJsonPath, 'utf8'));
    assert.equal(afterUnOc.mcp.crossmem, undefined);
    assert.ok(afterUnOc.mcp.existing, 'Existing user MCP servers in opencode.json must survive uninstall');
    assert.match(fs.readFileSync(fakeCodexToml, 'utf8'), /mcp_servers\.crossmem/, 'Codex MCP config must NOT be touched when uninstalling --target opencode!');

    // 5. Shortcut dry-run works cleanly on Windows & macOS
    const scWin = createOpenCodeDesktopShortcut({ dryRun: true, platform: 'win32', homedir: tmp });
    assert.equal(scWin.ok, true);
    assert.ok(scWin.shortcuts.some((s) => s.endsWith('OpenCode (CrossMem).lnk')));
    const scMac = createOpenCodeDesktopShortcut({ dryRun: true, platform: 'darwin', homedir: tmp });
    assert.equal(scMac.ok, true);
    assert.ok(scMac.appBundlePath.endsWith('OpenCode (CrossMem).app'));
  } finally {
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME; else process.env.CROSSMEM_HOME = prevHome;
    if (prevOcData === undefined) delete process.env.OPENCODE_DATA; else process.env.OPENCODE_DATA = prevOcData;
    if (prevOcCfg === undefined) delete process.env.OPENCODE_CONFIG_DIR; else process.env.OPENCODE_CONFIG_DIR = prevOcCfg;
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }
});

function writeSyntheticAsar(asarPath, fileMap) {
  const header = { files: {} };
  const chunks = [];
  let offset = 0;
  for (const [relPath, raw] of Object.entries(fileMap)) {
    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
    const parts = relPath.split('/');
    let cur = header;
    for (let i = 0; i < parts.length - 1; i++) {
      cur.files[parts[i]] = cur.files[parts[i]] || { files: {} };
      cur = cur.files[parts[i]];
    }
    cur.files[parts[parts.length - 1]] = { size: buf.length, offset: String(offset) };
    chunks.push(buf);
    offset += buf.length;
  }
  const jsonBuf = Buffer.from(JSON.stringify(header), 'utf8');
  const padded = Math.ceil(jsonBuf.length / 4) * 4;
  const pickle = Buffer.alloc(16);
  pickle.writeUInt32LE(4, 0);
  pickle.writeUInt32LE(8 + padded, 4);
  pickle.writeUInt32LE(4 + padded, 8);
  pickle.writeUInt32LE(jsonBuf.length, 12);
  fs.mkdirSync(path.dirname(asarPath), { recursive: true });
  fs.writeFileSync(asarPath, Buffer.concat([pickle, jsonBuf, Buffer.alloc(padded - jsonBuf.length, 0), ...chunks]));
}

test('OpenCode ASAR surgical patcher/unpatcher + unified live host-widget.js endpoint & oc://renderer CORS', async () => {
  const tmp = makeTmpDir('crossmem-opencode-asar-');
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = path.join(tmp, '.crossmem');
  let daemon = null;
  try {
    const asarPath = path.join(tmp, 'resources', 'app.asar');
    const origHtml = '<!doctype html>\r\n<html>\r\n  <body>\r\n    <div id="root"></div>\r\n  </body>\r\n</html>\r\n';
    const origPreload = 'module.exports = { ok: true };';
    writeSyntheticAsar(asarPath, {
      'package.json': JSON.stringify({ name: '@opencode/desktop', version: '2.5.1' }),
      'out/preload/index.cjs': origPreload,
      'out/renderer/index.html': origHtml,
    });
    const origBytes = fs.readFileSync(asarPath);

    // 1. Initial status is unpatched
    const st0 = getOpenCodeAsarPatchStatus({ asarPath });
    assert.equal(st0.found, true);
    assert.equal(st0.patched, false);
    assert.equal(st0.appVersion, '2.5.1');

    // 2. Patch injects tiny loader, preserves untouched backup & every sibling file bit-for-bit
    const p1 = patchOpenCodeDesktopAsar({ asarPath, skipProcessCheck: true });
    assert.equal(p1.ok, true);
    assert.equal(p1.patched, true);
    assert.equal(p1.changed, true);
    assert.equal(fs.existsSync(p1.backupPath), true);
    assert.equal(readAsarFile(asarPath, 'out/preload/index.cjs').content.toString('utf8'), origPreload);
    const patchedHtml = readAsarFile(asarPath, 'out/renderer/index.html').content.toString('utf8');
    assert.ok(patchedHtml.includes(OPENCODE_LOADER_BEGIN));
    assert.ok(patchedHtml.includes('/api/ui/host-widget.js?host='));

    // 3. Second patch is 100% idempotent
    const p2 = patchOpenCodeDesktopAsar({ asarPath, skipProcessCheck: true });
    assert.equal(p2.ok, true);
    assert.equal(p2.alreadyPatched, true);
    assert.equal(p2.changed, false);

    // 4. Unpatch restores exact untouched original bytes via backup
    const u1 = unpatchOpenCodeDesktopAsar({ asarPath, skipProcessCheck: true });
    assert.equal(u1.ok, true);
    assert.equal(u1.unpatched, true);
    assert.equal(u1.method, 'backup_restore');
    assert.equal(fs.existsSync(p1.backupPath), false);
    assert.equal(fs.readFileSync(asarPath).equals(origBytes), true);

    // 5. Surgical strip fallback restores original HTML byte-for-byte even when .bak is removed
    patchOpenCodeDesktopAsar({ asarPath, skipProcessCheck: true });
    fs.unlinkSync(p1.backupPath);
    const u2 = unpatchOpenCodeDesktopAsar({ asarPath, skipProcessCheck: true });
    assert.equal(u2.ok, true);
    assert.equal(u2.method, 'surgical_strip');
    assert.equal(readAsarFile(asarPath, 'out/renderer/index.html').content.toString('utf8'), origHtml);

    // 6. Single-source HTTP host widget bundle compiles cleanly and Core Daemon allows oc://renderer while rejecting evil origins
    const built = buildHttpHostTopbarBundle('opencode', { port: 39229 });
    assert.doesNotThrow(() => new vm.Script(built.code, { filename: 'opencode-host-widget.js' }));

    daemon = await startCrossmemCoreDaemon({
      port: 0,
      dbPath: path.join(tmp, '.crossmem', 'memory.db'),
      autoShutdown: false,
      disableCliBroker: true,
      disableAutoUpdate: true,
      disableCodexAutoAttach: true,
      disableResourceWatchdog: true,
      skipSkillSync: true,
    });

    const metaRes = await fetch(`${daemon.url}/api/ui/host-widget-meta?host=opencode`, {
      headers: { Origin: 'oc://renderer' },
    });
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.headers.get('access-control-allow-origin'), 'oc://renderer');
    const metaJson = await metaRes.json();
    assert.equal(metaJson.ok, true);
    assert.equal(metaJson.host, 'opencode');
    assert.ok(metaJson.sig.length >= 8);

    const jsRes = await fetch(`${daemon.url}/api/ui/host-widget.js?host=opencode`, {
      headers: { Origin: 'oc://renderer' },
    });
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type') || '', /javascript/);
    const jsBody = await jsRes.text();
    assert.ok(jsBody.includes('mountCrossmemCodexTopbar'));

    const optRes = await fetch(`${daemon.url}/api/bridge`, {
      method: 'OPTIONS',
      headers: { Origin: 'oc://renderer', 'Access-Control-Request-Private-Network': 'true' },
    });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), 'oc://renderer');
    assert.equal(optRes.headers.get('access-control-allow-private-network'), 'true');

    const evilRes = await fetch(`${daemon.url}/api/ui/host-widget-meta?host=opencode`, {
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(evilRes.status, 403);

    // 7. OpenCode live quota supports BOTH provider 5h/1w windows AND free/BYOK context-limit fallback (zero vendor lock)
    const http = await import('node:http');
    let mockUsagePayload = {
      data: {
        rolling: { percent: 22, resetsAt: Date.now() + 90 * 60_000, limited: false },
        weekly: { percent: 45, resetsAt: Date.now() + 3 * 24 * 3600_000, limited: false },
      },
    };
    const mockOcSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url?.includes('/usage/limits')) {
        res.end(JSON.stringify(mockUsagePayload));
        return;
      }
      res.end(JSON.stringify({
        data: {
          estimatedTotal: 16000,
          window: {
            measured: 16000,
            limit: 160000,
            compactionTrigger: 136000,
            model: { providerID: 'custom-relay', id: 'deepseek-v3' },
          },
        },
      }));
    });
    await new Promise((r) => mockOcSrv.listen(0, '127.0.0.1', r));
    const mockPort = mockOcSrv.address().port;
    try {
      const svcOverride = { ok: true, port: mockPort, baseUrl: `http://127.0.0.1:${mockPort}`, authHeader: '' };
      const qRate = await readOpenCodeLiveQuota(loadConfig(), { force: true, sessionId: 'ses_demo_1', serviceOverride: svcOverride, opencodeDbPath: '' });
      assert.equal(qRate.available, true);
      assert.equal(qRate.limitMode, 'provider_quota');
      assert.equal(qRate.fiveHour?.remainingPercent, 78);
      assert.equal(qRate.weekly?.remainingPercent, 55);
      assert.equal(qRate.model, 'custom-relay/deepseek-v3');

      mockUsagePayload = { data: null };
      const qCtx = await readOpenCodeLiveQuota(loadConfig(), { force: true, sessionId: 'ses_demo_1', serviceOverride: svcOverride, opencodeDbPath: '' });
      assert.equal(qCtx.available, true);
      assert.equal(qCtx.limitMode, 'context_limit');
      assert.equal(qCtx.windows[0]?.shortLabel, 'ctx');
      assert.equal(qCtx.windows[0]?.remainingPercent, 90);
      assert.equal(qCtx.contextStats?.contextWindow, 160000);
    } finally {
      await new Promise((r) => mockOcSrv.close(r));
    }
  } finally {
    if (daemon) await daemon.shutdown();
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }
});

test('Issue #13: OpenCode session_v2 uses latest completed assistant tokens, config limits, post-compaction drops & live service priority', async () => {
  const http = await import('node:http');
  const tmp = makeTmpDir('crossmem-oc-issue13-');
  const prevHome = process.env.CROSSMEM_HOME;
  const prevOcData = process.env.OPENCODE_DATA;
  const prevOcCfg = process.env.OPENCODE_CONFIG_DIR;
  const prevUserHome = process.env.HOME;
  let webui = null;
  let mockOcSrv = null;
  try {
    resetOpenCodeQuotaCacheForTests();
    const cmHome = path.join(tmp, '.crossmem');
    const ocData = path.join(tmp, 'opencode-data');
    const ocCfg = path.join(tmp, 'opencode-config');
    const projDir = path.join(tmp, 'workspace', 'Issue13App');
    fs.mkdirSync(cmHome, { recursive: true });
    fs.mkdirSync(ocData, { recursive: true });
    fs.mkdirSync(ocCfg, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });

    process.env.CROSSMEM_HOME = cmHome;
    process.env.OPENCODE_DATA = ocData;
    process.env.OPENCODE_CONFIG_DIR = ocCfg;

    const ocDbPath = path.join(ocData, 'opencode.db');
    const ocdb = new DatabaseSync(ocDbPath);
    ocdb.exec(`
      CREATE TABLE project (
        id TEXT PRIMARY KEY, worktree TEXT NOT NULL, name TEXT,
        time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL
      );
      CREATE TABLE session_v2 (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL, parent_id TEXT, fork_session_id TEXT,
        slug TEXT NOT NULL, directory TEXT NOT NULL, path TEXT, title TEXT, version TEXT NOT NULL,
        cost REAL DEFAULT 0 NOT NULL, tokens_input INTEGER DEFAULT 0 NOT NULL,
        tokens_output INTEGER DEFAULT 0 NOT NULL, tokens_reasoning INTEGER DEFAULT 0 NOT NULL,
        tokens_cache_read INTEGER DEFAULT 0 NOT NULL, tokens_cache_write INTEGER DEFAULT 0 NOT NULL,
        agent TEXT, model TEXT, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, time_archived INTEGER
      );
      CREATE TABLE session_message (
        id TEXT PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, seq INTEGER NOT NULL,
        time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, data TEXT NOT NULL
      );
    `);

    const now = Date.now();
    ocdb.prepare('INSERT INTO project VALUES (?, ?, ?, ?, ?)').run('proj_13', projDir, 'Issue13App', now - 10_000, now);

    // 1. Multi-turn session_v2 with huge cumulative tokens_cache_read (6,864,852 / 7,157,944 total)
    const sesId = 'ses_issue13_long';
    ocdb.prepare(`
      INSERT INTO session_v2(
        id, project_id, parent_id, fork_session_id, slug, directory, title, version,
        cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write,
        agent, model, time_created, time_updated
      ) VALUES (?, ?, NULL, NULL, 'issue13', ?, 'Long OpenCode session', '2.6.4', 1.25, 263923, 15575, 13594, 6864852, 0, 'build', ?, ?, ?)
    `).run(sesId, 'proj_13', projDir, JSON.stringify({ providerID: 'deepseek', modelID: 'deepseek-flash' }), now - 9000, now - 1000);

    const insMsg = ocdb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)');
    insMsg.run('m1', sesId, 'user', 1, now - 8000, now - 8000, JSON.stringify({ text: 'First prompt' }));
    insMsg.run('m2', sesId, 'assistant', 2, now - 7000, now - 7000, JSON.stringify({
      role: 'assistant',
      model: { providerID: 'deepseek', modelID: 'deepseek-flash' },
      tokens: { input: 900, output: 150, reasoning: 200, cache: { read: 45000 } },
      finish: 'stop',
    }));
    insMsg.run('m3', sesId, 'user', 3, now - 5000, now - 5000, JSON.stringify({ text: 'Later prompt in long session' }));
    insMsg.run('m4', sesId, 'assistant', 4, now - 4000, now - 4000, JSON.stringify({
      role: 'assistant',
      model: { providerID: 'deepseek', modelID: 'deepseek-flash' },
      tokens: { input: 1478, output: 211, reasoning: 846, cache: { read: 178176 } },
      finish: 'stop',
    }));
    // Newer partial 0/0 placeholder message should be ignored in favor of latest completed turn m4
    insMsg.run('m5_pending', sesId, 'assistant', 5, now - 3000, now - 3000, JSON.stringify({
      role: 'assistant',
      model: { providerID: 'deepseek', modelID: 'deepseek-flash' },
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0 } },
    }));

    // Multi-turn session without per-message token telemetry must NOT leak cumulative millions
    const sesNoTok = 'ses_issue13_notok';
    ocdb.prepare(`
      INSERT INTO session_v2(
        id, project_id, parent_id, fork_session_id, slug, directory, title, version,
        cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write,
        agent, model, time_created, time_updated
      ) VALUES (?, ?, NULL, NULL, 'notok', ?, 'Multi-turn without msg tokens', '2.6.4', 0.9, 200000, 12000, 8000, 6500000, 0, 'build', ?, ?, ?)
    `).run(sesNoTok, 'proj_13', projDir, JSON.stringify({ providerID: 'deepseek', modelID: 'deepseek-flash' }), now - 9000, now - 2000);
    insMsg.run('nt1', sesNoTok, 'user', 1, now - 8000, now - 8000, JSON.stringify({ text: 'Turn 1' }));
    insMsg.run('nt2', sesNoTok, 'assistant', 2, now - 7000, now - 7000, JSON.stringify({ text: 'Answer 1' }));
    insMsg.run('nt3', sesNoTok, 'user', 3, now - 6000, now - 6000, JSON.stringify({ text: 'Turn 2' }));
    insMsg.run('nt4', sesNoTok, 'assistant', 4, now - 5000, now - 5000, JSON.stringify({ text: 'Answer 2' }));

    // Without opencode.json or OpenCode models.json, reports exact tokens with limitUnknown: true (never invents a fake %!)
    const ctxNoCfg = readOpencodeContextUsage(ocDbPath, sesId, { homeDir: tmp });
    assert.equal(ctxNoCfg?.ok, true);
    assert.equal(ctxNoCfg.usedTokens, 180711);
    assert.equal(ctxNoCfg.sessionTotalTokens, 7157944);
    assert.equal(ctxNoCfg.hasExactTokens, true);
    assert.equal(ctxNoCfg.contextWindow, 0);
    assert.equal(ctxNoCfg.pct, null);
    assert.equal(ctxNoCfg.limitUnknown, true);

    // 2. Explicit model context limit from opencode.json (256000)
    const ocJsonPath = path.join(ocCfg, 'opencode.json');
    fs.writeFileSync(ocJsonPath, JSON.stringify({
      provider: {
        deepseek: {
          models: {
            'deepseek-flash': { limit: { context: 256000 } },
          },
        },
      },
    }, null, 2), 'utf8');

    const ctxWithCfg = readOpencodeContextUsage(ocDbPath, sesId);
    assert.equal(ctxWithCfg.usedTokens, 180711);
    assert.equal(ctxWithCfg.contextWindow, 256000);
    assert.equal(ctxWithCfg.pct, Math.round((180711 / 256000) * 100));

    // 3. Post-compaction drop: newer completed assistant turn reports smaller active context even as cumulative cache grows
    ocdb.prepare('UPDATE session_v2 SET tokens_cache_read = ?, time_updated = ? WHERE id = ?').run(7_050_000, now, sesId);
    insMsg.run('m6_post_compact', sesId, 'assistant', 6, now - 500, now - 500, JSON.stringify({
      role: 'assistant',
      model: { providerID: 'deepseek', modelID: 'deepseek-flash' },
      tokens: { input: 1100, output: 300, reasoning: 0, cache: { read: 12000 } },
      finish: 'stop',
    }));

    const ctxAfterCompact = readOpencodeContextUsage(ocDbPath, sesId);
    assert.equal(ctxAfterCompact.usedTokens, 13400);
    assert.equal(ctxAfterCompact.contextWindow, 256000);
    assert.equal(ctxAfterCompact.pct, Math.round((13400 / 256000) * 100));

    // 4. Multi-turn session without per-message tokens -> 0 active tokens & hasExactTokens: false
    const ctxNoTok = readOpencodeContextUsage(ocDbPath, sesNoTok);
    assert.equal(ctxNoTok.hasExactTokens, false);
    assert.equal(ctxNoTok.usedTokens, 0);
    assert.equal(ctxNoTok.pct, 0);
    assert.ok(ctxNoTok.sessionTotalTokens > 6_000_000);
    ocdb.close();

    // 5. Live OpenCode service override + service.json discovery + updater cache + WebUI /api/status
    let liveMeasured = 42000;
    let liveLimit = 300000;
    mockOcSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url?.includes('/usage/limits')) {
        res.end(JSON.stringify({ data: null }));
        return;
      }
      res.end(JSON.stringify({
        data: {
          estimatedTotal: liveMeasured,
          window: {
            measured: liveMeasured,
            limit: liveLimit,
            compactionTrigger: 255000,
            model: { providerID: 'deepseek', id: 'deepseek-flash' },
          },
        },
      }));
    });
    await new Promise((r) => mockOcSrv.listen(0, '127.0.0.1', r));
    const mockPort = mockOcSrv.address().port;

    // Verify ~/.local/state/opencode/service.json discovery (OpenCode CLI/TUI runtime) + password fallback from ~/.config/opencode/service.json
    const svcStateHome = path.join(tmp, 'svc-state-home');
    fs.mkdirSync(path.join(svcStateHome, '.local', 'state', 'opencode'), { recursive: true });
    fs.mkdirSync(path.join(svcStateHome, '.config', 'opencode'), { recursive: true });
    fs.writeFileSync(path.join(svcStateHome, '.local', 'state', 'opencode', 'service.json'), JSON.stringify({
      id: 'srv-cli-test',
      version: '2.6.4',
      url: `http://127.0.0.1:${mockPort}`,
      pid: process.pid,
    }), 'utf8');
    fs.writeFileSync(path.join(svcStateHome, '.config', 'opencode', 'service.json'), JSON.stringify({
      password: 'cfg-password-only',
    }), 'utf8');
    const discoveredStateSvc = discoverOpenCodeLocalService(svcStateHome, true);
    assert.equal(discoveredStateSvc.ok, true);
    assert.equal(discoveredStateSvc.port, mockPort);
    assert.equal(discoveredStateSvc.baseUrl, `http://127.0.0.1:${mockPort}`);
    assert.equal(
      discoveredStateSvc.authHeader,
      `Basic ${Buffer.from('opencode:cfg-password-only').toString('base64')}`,
    );

    // Verify models.json catalog cache lookup (e.g. openai/gpt-6.2-sol -> input 500k) vs heuristic estimated fallback
    const solHome = path.join(tmp, 'sol-home');
    fs.mkdirSync(path.join(solHome, '.cache', 'opencode'), { recursive: true });
    const solDb = path.join(tmp, 'sol-opencode.db');
    const sdb = new DatabaseSync(solDb);
    sdb.exec(`
      CREATE TABLE session_v2 (
        id TEXT PRIMARY KEY, project_id TEXT, parent_id TEXT, fork_session_id TEXT,
        slug TEXT, directory TEXT, title TEXT, version TEXT, cost REAL,
        tokens_input INTEGER, tokens_output INTEGER, tokens_reasoning INTEGER,
        tokens_cache_read INTEGER, tokens_cache_write INTEGER, agent TEXT, model TEXT,
        time_created INTEGER, time_updated INTEGER, time_archived INTEGER
      );
      CREATE TABLE session_message (
        id TEXT PRIMARY KEY, session_id TEXT, type TEXT, seq INTEGER,
        time_created INTEGER, time_updated INTEGER, data TEXT
      );
    `);
    sdb.prepare(`
      INSERT INTO session_v2 VALUES (
        'ses_sol_1', 'p1', NULL, NULL, 'sol', ?, 'GPT-6.2-Sol session', '2.6.4', 0.4,
        181400, 3000, 1000, 900000, 0, 'build', ?, ?, ?, NULL
      )
    `).run(projDir, JSON.stringify({ providerID: 'openai', modelID: 'gpt-6.2-sol' }), now - 5000, now - 1000);
    sdb.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'ms1', 'ses_sol_1', 'assistant', 1, now - 2000, now - 2000,
      JSON.stringify({
        role: 'assistant',
        model: { providerID: 'openai', modelID: 'gpt-6.2-sol' },
        tokens: { input: 1400, output: 1000, reasoning: 0, cache: { read: 179000 } },
        finish: 'stop',
      }),
    );
    sdb.close();

    // Without OpenCode's own models.json or opencode.json, gpt-6.2-sol reports real tokens honestly with limitUnknown: true (zero invented or cross-IDE limits!)
    const solNoCache = readOpencodeContextUsage(solDb, 'ses_sol_1', { homeDir: solHome });
    assert.equal(solNoCache.usedTokens, 181400);
    assert.equal(solNoCache.contextWindow, 0);
    assert.equal(solNoCache.pct, null);
    assert.equal(solNoCache.limitUnknown, true);
    assert.equal(solNoCache.limitEstimated, true);
    assert.equal(solNoCache.limitSource, 'ide_limit_unavailable');

    // A genuinely unlisted/private model also reports real tokens with limitUnknown: true
    const sdbPriv = new DatabaseSync(solDb);
    sdbPriv.prepare(`
      INSERT INTO session_v2 VALUES (
        'ses_priv_1', 'p1', NULL, NULL, 'priv', ?, 'Private unlisted session', '2.6.4', 0.1,
        120000, 1000, 0, 0, 0, 'build', ?, ?, ?, NULL
      )
    `).run(projDir, JSON.stringify({ providerID: 'private-corp', modelID: 'internal-unlisted-9b' }), now - 5000, now - 1000);
    sdbPriv.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'mp1', 'ses_priv_1', 'assistant', 1, now - 2000, now - 2000,
      JSON.stringify({
        role: 'assistant',
        model: { providerID: 'private-corp', modelID: 'internal-unlisted-9b' },
        tokens: { input: 120000, output: 1000, reasoning: 0, cache: { read: 0 } },
        finish: 'stop',
      }),
    );
    sdbPriv.close();
    const privFallback = readOpencodeContextUsage(solDb, 'ses_priv_1', { homeDir: solHome });
    assert.equal(privFallback.usedTokens, 121000);
    assert.equal(privFallback.contextWindow, 0);
    assert.equal(privFallback.limitUnknown, true);
    assert.equal(privFallback.limitEstimated, true);
    assert.equal(privFallback.limitSource, 'ide_limit_unavailable');

    // With ~/.cache/opencode/models.json present, uses OpenCode's OWN authoritative input limit (500000 -> 36%, limitUnknown: false)
    fs.writeFileSync(path.join(solHome, '.cache', 'opencode', 'models.json'), JSON.stringify({
      openai: {
        models: {
          'gpt-6.2-sol': { limit: { context: 628000, input: 500000, output: 128000 } },
        },
      },
    }), 'utf8');
    const solCached = readOpencodeContextUsage(solDb, 'ses_sol_1', { homeDir: solHome });
    assert.equal(solCached.usedTokens, 181400);
    assert.equal(solCached.contextWindow, 500000);
    assert.equal(solCached.pct, 36);
    assert.equal(solCached.limitEstimated, false);
    assert.equal(solCached.limitSource, 'opencode_models_cache');

    // Verify service.json port discovery directly without log files
    const svcHome = path.join(tmp, 'svc-home');
    fs.mkdirSync(path.join(svcHome, '.config', 'opencode'), { recursive: true });
    fs.writeFileSync(path.join(svcHome, '.config', 'opencode', 'service.json'), JSON.stringify({
      port: mockPort,
      password: 'secret-pass',
    }), 'utf8');
    const discoveredSvc = discoverOpenCodeLocalService(svcHome, true);
    assert.equal(discoveredSvc.ok, true);
    assert.equal(discoveredSvc.port, mockPort);
    assert.equal(discoveredSvc.baseUrl, `http://127.0.0.1:${mockPort}`);

    const db = openDatabase(path.join(cmHome, 'memory.db'));
    const cfg = loadConfig();
    indexOpencodeSessions(db, { dbPath: ocDbPath }, cfg, { skipGit: true });

    // Before live quota fetch, readSessionContextUsage uses fixed DB reader (post-compaction 13400 / 256000)
    const dbFallbackUsage = readSessionContextUsage(db, cfg, { sessionUid: `opencode:${sesId}`, source: 'opencode', turnCount: 4 });
    assert.equal(dbFallbackUsage.tokensUsed, 13400);
    assert.equal(dbFallbackUsage.contextLimit, 256000);
    assert.equal(dbFallbackUsage.modelWindow, 256000);
    assert.equal(dbFallbackUsage.hasExactTokens, true);

    // Live quota populates short-TTL per-session cache -> readSessionContextUsage immediately prefers live endpoint
    const svcOverride = { ok: true, port: mockPort, baseUrl: `http://127.0.0.1:${mockPort}`, authHeader: '' };
    const qLive = await readOpenCodeLiveQuota(cfg, { force: true, sessionId: sesId, serviceOverride: svcOverride, opencodeDbPath: ocDbPath });
    assert.equal(qLive.contextStats?.usedTokens, 42000);
    assert.equal(qLive.contextStats?.contextWindow, 300000);

    const cachedLive = getCachedOpenCodeContextUsage(sesId);
    assert.equal(cachedLive?.fromLiveEndpoint, true);
    assert.equal(cachedLive?.usedTokens, 42000);
    assert.equal(cachedLive?.contextWindow, 300000);

    const liveUpdaterUsage = readSessionContextUsage(db, cfg, { sessionUid: `opencode:${sesId}`, source: 'opencode', turnCount: 4 });
    assert.equal(liveUpdaterUsage.fromLiveEndpoint, true);
    assert.equal(liveUpdaterUsage.tokensUsed, 42000);
    assert.equal(liveUpdaterUsage.contextLimit, 300000);
    assert.equal(liveUpdaterUsage.modelWindow, 300000);
    assert.equal(liveUpdaterUsage.percent, 14);
    db.close();

    // WebUI /api/status merges live OpenCode endpoint when service.json is present in os.homedir()
    resetOpenCodeQuotaCacheForTests();
    const prevOsHome = os.homedir();
    const realSvcFile = path.join(prevOsHome, '.config', 'opencode', 'service.json');
    const prevSvcBackup = fs.existsSync(realSvcFile) ? fs.readFileSync(realSvcFile, 'utf8') : null;
    fs.mkdirSync(path.dirname(realSvcFile), { recursive: true });
    fs.writeFileSync(realSvcFile, JSON.stringify({ url: `http://127.0.0.1:${mockPort}` }), 'utf8');
    try {
      liveMeasured = 36000;
      liveLimit = 240000;
      webui = await startWebUiServer({ port: 0, dbPath: path.join(cmHome, 'memory.db'), disableCliBroker: true });
      const statusRes = await fetch(`${webui.url}/api/status?host=opencode&session=${encodeURIComponent(`opencode:${sesId}`)}`);
      assert.equal(statusRes.status, 200);
      const statusJson = await statusRes.json();
      assert.equal(statusJson.ok, true);
      assert.equal(statusJson.contextUsage?.tokensUsed, 36000);
      assert.equal(statusJson.contextUsage?.contextLimit, 240000);
      assert.equal(statusJson.contextUsage?.percent, 15);
      assert.equal(statusJson.contextUsage?.fromLiveEndpoint, true);

      const bridgeDb = openDatabase(path.join(cmHome, 'memory.db'));
      const bridge = createCrossmemHostBridge({ hostSource: 'opencode', db: bridgeDb, config: cfg, disableAutoUpdate: true });
      try {
        const rc = await bridge.handle('getChatReceiptData', { sessionUid: `opencode:${sesId}`, hostSource: 'opencode' });
        assert.equal(rc.ok, true);
        assert.equal(rc.contextPct, 15);
        assert.equal(rc.tokensUsed, 36000);
        assert.equal(rc.modelWindow, 240000);
      } finally {
        bridge.close();
        bridgeDb.close();
      }
    } finally {
      if (prevSvcBackup === null) {
        try { fs.rmSync(realSvcFile, { force: true }); } catch {}
      } else {
        try { fs.writeFileSync(realSvcFile, prevSvcBackup, 'utf8'); } catch {}
      }
    }
  } finally {
    resetOpenCodeQuotaCacheForTests();
    if (webui) await webui.close();
    if (mockOcSrv) await new Promise((r) => mockOcSrv.close(r));
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME; else process.env.CROSSMEM_HOME = prevHome;
    if (prevOcData === undefined) delete process.env.OPENCODE_DATA; else process.env.OPENCODE_DATA = prevOcData;
    if (prevOcCfg === undefined) delete process.env.OPENCODE_CONFIG_DIR; else process.env.OPENCODE_CONFIG_DIR = prevOcCfg;
    if (prevUserHome !== undefined) process.env.HOME = prevUserHome;
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }
});
