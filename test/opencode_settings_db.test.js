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
import { buildHttpHostTopbarBundle } from '../src/codex_launcher.js';
import { loadConfig, patchConfig, patchIdeProfile, resolveEffectiveConfig } from '../src/config.js';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';
import { readOpenCodeLiveQuota } from '../src/quota.js';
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
      search: { vectorModel: 'gemma-300m', vectorEnabled: true },
    }, null, 2));

    const migrated = loadConfig();
    assert.equal(migrated.ui.updateChannel, 'beta');
    assert.equal(migrated.search.vectorModel, 'gemma-300m');

    // Even if config.json is deleted, memory.db remains the single source of truth!
    fs.unlinkSync(legacyCfgPath);
    const restoredFromDb = loadConfig();
    assert.equal(restoredFromDb.ui.updateChannel, 'beta');
    assert.equal(restoredFromDb.search.vectorModel, 'gemma-300m');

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

    // 1. Live context usage reader directly from opencode.db
    const liveCtx = readOpencodeContextUsage(ocDbPath, 'ses_opencode_test_001');
    assert.equal(liveCtx?.ok, true);
    assert.equal(liveCtx.model, 'anthropic/claude-sonnet-4');
    assert.equal(liveCtx.usedTokens, 40000);
    assert.equal(liveCtx.contextWindow, 200000);
    assert.equal(liveCtx.pct, 20);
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
