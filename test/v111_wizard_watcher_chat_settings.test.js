import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { saveChronicleCard } from '../src/chronicle.js';
import { loadConfig, patchAllIdeProfiles, patchConfig, resolveEffectiveConfig } from '../src/config.js';
import { maybeCreateCodexShortcutIfDetected } from '../src/codex_launcher.js';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { discoverSuggestedKnowledgeDirs, startKnowledgeFolderWatcher } from '../src/knowledge.js';
import { testProviderConnection } from '../src/providers.js';
import { searchMemory } from '../src/search.js';
import { syncBundledCrossmemSkills, uninstallCrossmemIntegrations } from '../src/setup.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function makeTempEnv(prefix = 'crossmem-v111-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const crossmemHome = path.join(root, '.crossmem');
  fs.mkdirSync(crossmemHome, { recursive: true });
  const prevHome = process.env.CROSSMEM_HOME;
  const prevNoSync = process.env.CROSSMEM_NO_AUTO_SYNC;
  process.env.CROSSMEM_HOME = crossmemHome;
  process.env.CROSSMEM_NO_AUTO_SYNC = '1';
  return {
    root,
    crossmemHome,
    dbPath: path.join(crossmemHome, 'memory.db'),
    cleanup() {
      if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
      else process.env.CROSSMEM_HOME = prevHome;
      if (prevNoSync === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
      else process.env.CROSSMEM_NO_AUTO_SYNC = prevNoSync;
      try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
    },
  };
}

test('v1.11 live fs.watch automatically re-indexes edited .md/Obsidian notes within ~200ms', async () => {
  const env = makeTempEnv('crossmem-watch-');
  const db = openDatabase(env.dbPath);
  let watcher = null;
  try {
    const vaultDir = path.join(env.root, 'live-vault');
    fs.mkdirSync(vaultDir, { recursive: true });
    const notePath = path.join(vaultDir, 'runbook.md');
    fs.writeFileSync(notePath, '# Initial Runbook\n\nAlpha baseline note.\n', 'utf8');

    patchConfig({ knowledge: { enabled: true, dirs: [vaultDir] } });
    let updateEvents = 0;
    watcher = startKnowledgeFolderWatcher(db, () => loadConfig(), {
      debounceMs: 120,
      onUpdated: () => { updateEvents++; },
    });

    const st = watcher.getStatus();
    assert.equal(st.active, true);
    assert.equal(st.watchingDirs.length, 1);

    // Edit note externally (simulating Obsidian save) without calling indexKnowledgeDirs manually!
    await new Promise((r) => setTimeout(r, 80));
    fs.writeFileSync(notePath, '# Updated Runbook\n\nUnique live watcher phrase: ZephyrQuartz9941.\n', 'utf8');

    // Wait up to 2.5s for debounced fs.watch trigger
    let found = false;
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      const res = searchMemory(db, loadConfig(), { query: 'ZephyrQuartz9941', sources: ['knowledge'], scope: 'all' });
      if (res.hits.length > 0) { found = true; break; }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(found, true, 'fs.watch must auto-reindex modified .md file into FTS5');
    assert.ok(updateEvents >= 1, 'onUpdated callback should fire after live file edit');
  } finally {
    watcher?.close();
    db.close();
    env.cleanup();
  }
});

test('v1.11 Core Daemon wires kbWatcher status, wizardCompleted pref & /api/kb/dirs live watcher refresh', async () => {
  const env = makeTempEnv('crossmem-daemon-v111-');
  const daemon = await startCrossmemCoreDaemon({
    port: 0,
    dbPath: env.dbPath,
    autoShutdown: false,
    disableCliBroker: true,
    disableCodexAutoAttach: true,
    skipSkillSync: true,
    writeLock: false,
    kbWatchDebounceMs: 100,
  });
  try {
    const base = `http://127.0.0.1:${daemon.port}`;

    // Save wizardCompleted & dismissedIdePrompts via /api/ui-prefs and verify persisted in memory.db
    const prefRes = await fetch(`${base}/api/ui-prefs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wizardCompleted: true, dismissedIdePrompts: ['claude', 'claude', 'unknown-ide'] }),
    }).then((r) => r.json());
    assert.equal(prefRes.ok, true);
    assert.equal(prefRes.uiPrefs.wizardCompleted, true);
    assert.deepEqual(prefRes.uiPrefs.dismissedIdePrompts, ['claude']);
    assert.equal(loadConfig().ui.wizardCompleted, true);
    assert.deepEqual(loadConfig().ui.dismissedIdePrompts, ['claude']);

    // Add a KB folder via HTTP API -> Core Daemon must automatically attach fs.watch to it!
    const vaultDir = path.join(env.root, 'daemon-vault');
    fs.mkdirSync(vaultDir, { recursive: true });
    fs.writeFileSync(path.join(vaultDir, 'doc1.md'), '# Doc One\n\nInitial content.\n', 'utf8');

    const addRes = await fetch(`${base}/api/kb/dirs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', dir: vaultDir }),
    }).then((r) => r.json());
    assert.equal(addRes.ok, true);

    const kbStatus = await fetch(`${base}/api/kb/status`).then((r) => r.json());
    assert.equal(kbStatus.ok, true);
    assert.equal(kbStatus.watcher?.active, true);
    assert.equal(kbStatus.watcher?.watchingDirs?.length, 1);

    // Verify webui.html supports ?view=wizard and ?view=chat-settings query routing + standaloneBrowser flag
    const html = await fetch(`${base}/?view=wizard`).then((r) => r.text());
    assert.ok(html.includes('initialView'));
    assert.ok(html.includes('initialSessionUid'));
    assert.ok(html.includes('standaloneBrowser: true'));

    // Verify GET /api/status?session=<uid> returns that exact requested session even when another session is newer
    const testDb = openDatabase(env.dbPath);
    try {
      upsertProject(testDb, { projectKey: 'global-unassigned', label: 'No folder' }, loadConfig());
      const ins = testDb.prepare(`
        INSERT INTO sessions (session_uid, source, native_id, project_key, title, file_path, turn_count, started_at, last_activity_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      ins.run('agy:older-target-chat', 'agy', 'older-target-chat', 'global-unassigned', 'Target AntiGravity Chat', '/tmp/a.jsonl', 3, '2026-12-10T10:00:00Z', '2026-12-10T10:05:00Z');
      ins.run('codex:newer-other-chat', 'codex', 'newer-other-chat', 'global-unassigned', 'Newer Codex Chat', '/tmp/b.jsonl', 5, '2026-12-12T10:00:00Z', '2026-12-12T10:05:00Z');
    } finally {
      testDb.close();
    }
    const defaultSt = await fetch(`${base}/api/status`).then((r) => r.json());
    assert.equal(defaultSt.activeSession?.sessionUid, 'codex:newer-other-chat');
    const targetedSt = await fetch(`${base}/api/status?session=${encodeURIComponent('agy:older-target-chat')}&host=agy`).then((r) => r.json());
    assert.equal(targetedSt.activeSession?.sessionUid, 'agy:older-target-chat');
    assert.equal(targetedSt.activeSession?.source, 'agy');
  } finally {
    await daemon.shutdown();
    env.cleanup();
  }
});

test('v1.11 all 149 Wizard, Chat-Settings & New-IDE Banner i18n keys exist across all 12 languages with zero empty strings', () => {
  const keys = [
    'wizOpenBtn', 'wizTitle', 'wizTitleAgy', 'wizStepOf', 'wizClose', 'wizBack', 'wizSkip', 'wizNext', 'wizFinish',
    'wizLiveBadge', 'wizLiveSub', 'wizScopeApplyLbl', 'wizScopeAll', 'wizScopeOnly', 'wizScopeSummaryAll',
    'wizBasicShort', 'wizScopeNoRestartHint', 'wizScopePerIdeToggle', 'wizScopePerIdeHide',
    'wizS1Title', 'wizS1Sub', 'wizModeFull', 'wizModeFullSub', 'wizModeMinimal', 'wizModeMinimalSub',
    'wizS2Title', 'wizS2Sub', 'wizS2Steps', 'wizS2OpenStudio', 'wizS2Video', 'wizS2ProjTipTitle', 'wizS2ProjTipBody',
    'wizS2KeyPh', 'wizS2AddKey', 'wizS2FoundKeys', 'wizS2NoKeys', 'wizS2KeysListHdr', 'wizS2KeyLabelPh',
    'wizS2TestBtn', 'wizS2Testing', 'wizS2TestOk', 'wizS2TestAuthErr', 'wizS2TestQuotaErr',
    'wizS2ImportToolkit', 'wizS2AddedDate', 'wizS2KeySharedNote', 'wizS2NoAccessNote',
    'wizS3Title', 'wizS3Sub', 'wizS3Detected', 'wizS3PresetGemini', 'wizS3PresetGeminiSub',
    'wizS3PresetTandem', 'wizS3PresetTandemSub', 'wizS3PresetOllama', 'wizS3PresetOllamaSub',
    'wizS3PresetAgent', 'wizS3PresetAgentSub', 'wizS3PickClisLbl', 'wizS3CliQuotaWarn',
    'wizS3CliNotFound', 'wizS3CliNeedPick', 'wizS3OllamaTestOk',
    'wizS3VecTitle', 'wizS3VecSub', 'wizS3VecPcWideNote', 'wizS3VecFast', 'wizS3VecFastSub', 'wizS3VecSmart', 'wizS3VecSmartSub',
    'wizS4Title', 'wizS4Sub', 'wizS4MirrorLbl', 'wizS4ChatsAuto', 'wizS4LaterHint',
    'wizS4ChatsReadyPill', 'wizS4ReadMdBtn', 'wizS4MdConnected', 'wizS4SuggestedTitle',
    'wizS4AddAllBtn', 'wizS4ManualTitle', 'wizS4ScopeGlobal', 'wizS4ScopeProject', 'wizS4MdCount',
    'wizS5Title', 'wizS5Sub', 'wizSumScope', 'wizSumLang', 'wizSumEngine', 'wizSumVec', 'wizSumKb',
    'wizSumHow', 'wizSumChatCmd', 'wizSumBrowser',
    'wizDoneThankYou', 'wizDoneCanClose', 'wizDoneFullTitle', 'wizDoneAgyReady', 'wizDoneAgyNeed',
    'wizDoneCodexHint', 'wizDoneOpencodeHint', 'wizDoneClaudeHint', 'wizDoneMinTitle', 'wizDoneMinBody',
    'wizDoneRestart', 'wizDoneOpenPanel', 'wizDoneCloseTabBtn', 'wizDoneCloseHint',
    'chatSetTitle', 'chatSetSub', 'chatSetOpenBtn', 'chatSetPicker',
    'chatSetScopeLbl', 'chatSetScopeHint', 'chatSetProjLbl', 'chatSetModeLbl', 'chatSetModeHint', 'chatSetLoading',
    'chatSetStep1Title', 'chatSetStep1Hint', 'chatSetBoundFromCmd', 'chatSetStep2Title',
    'chatSetScopeProjTitle', 'chatSetScopeProjSub', 'chatSetScopeIsoTitle', 'chatSetScopeIsoSub',
    'chatSetPickProjectPh', 'chatSetNeedProjectHint',
    'chatSetStep3Title', 'chatSetModeEveryTitle', 'chatSetModeEverySub',
    'chatSetModeStartTitle', 'chatSetModeStartSub', 'chatSetModeRecTitle', 'chatSetModeRecSub',
    'chatSetModeIdeNote', 'chatSetStep4Title', 'chatSetStep4Sub',
    'chatSetBadgeRec', 'chatSetMetaIde', 'chatSetMetaTurns', 'chatSetDoneBtn',
    'chatSetDoneThankYou', 'chatSetDoneEditAgain',
    'newIdeBannerTitle', 'newIdeBannerSub', 'newIdeConnectBtn', 'newIdeDismissBtn', 'newIdeConnectedToast',
  ];
  assert.equal(new Set(keys).size, keys.length, 'Duplicate i18n key in test list');
  assert.equal(keys.length, 149);
  assert.equal(UI_LANGS.length, 12);
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    assert.ok(dict, `Missing locale ${lang.code}`);
    for (const k of keys) {
      assert.equal(typeof dict[k], 'string', `Missing key ${lang.code}.${k}`);
      assert.ok(dict[k].trim().length > 0, `Empty key ${lang.code}.${k}`);
    }
    assert.ok(!/проще всего|simplest/i.test(dict.wizS3PresetAgent), `${lang.code}.wizS3PresetAgent must not lure users with "simplest"`);
    assert.ok(/Google/i.test(dict.wizS2ProjTipBody), `${lang.code}.wizS2ProjTipBody should clarify Google account vs projects`);
  }
});

test('v1.11 individual Gemini key test (keyId), targetIde scoping & auto-discovered project doc folders', async () => {
  const env = makeTempEnv('crossmem-v111-v2-');
  const db = openDatabase(env.dbPath);
  try {
    // 1. Individual Gemini key ping test via testProviderConnection({ provider: 'byok-gemini', keyId })
    const fakeProviders = {
      geminiKeys: [
        { id: 'k_good', label: 'Good Key', key: 'AIzaSyGoodKeyExample1234567890', disabled: false },
        { id: 'k_bad', label: 'Expired Key', key: 'AIzaSyBadKeyExample12345678901', disabled: false },
      ],
    };
    const mockFetch = async (url, init) => {
      const hdrKey = init?.headers?.['x-goog-api-key'] || '';
      if (hdrKey === 'AIzaSyGoodKeyExample1234567890') {
        return { ok: true, status: 200, async text() { return JSON.stringify({ answers: { ok: { noul: 0.99 } } }); } };
      }
      return { ok: false, status: 401, async text() { return JSON.stringify({ error: { message: 'API key not valid' } }); } };
    };
    const okRes = await testProviderConnection(loadConfig(), {
      provider: 'byok-gemini',
      keyId: 'k_good',
      providersOverride: fakeProviders,
      fetchImpl: mockFetch,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.keyId, 'k_good');

    const badRes = await testProviderConnection(loadConfig(), {
      provider: 'byok-gemini',
      keyId: 'k_bad',
      providersOverride: fakeProviders,
      fetchImpl: mockFetch,
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.code, 'AUTH_ERROR');
    assert.equal(badRes.keyId, 'k_bad');

    // 2. patchAllIdeProfiles propagates settings cleanly across all IDE profiles
    patchAllIdeProfiles({ ui: { overlayEnabled: false }, chronicle: { provider: 'byok-gemini' } });
    for (const ide of ['agy', 'codex', 'claude', 'opencode']) {
      const eff = resolveEffectiveConfig(loadConfig(), ide);
      assert.equal(eff.ui.overlayEnabled, false, `${ide} should get overlayEnabled=false`);
      assert.equal(eff.chronicle.provider, 'byok-gemini', `${ide} should get provider=byok-gemini`);
    }

    // 3. discoverSuggestedKnowledgeDirs finds project folders containing .md files automatically
    const projDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-demo-app-'));
    try {
      fs.writeFileSync(path.join(projDir, 'README.md'), '# Demo App\n\nDocs here.\n', 'utf8');
      fs.writeFileSync(path.join(projDir, 'SPEC.md'), '# Spec\n\nArchitecture.\n', 'utf8');
      upsertProject(db, {
        projectKey: 'agy:demo-app',
        label: 'Demo App',
        nativeSource: 'agy',
        nativeProjectId: 'demo-app',
        canonicalPaths: [projDir],
        canonicalPath: projDir,
      }, loadConfig());

      const suggested = discoverSuggestedKnowledgeDirs(db, loadConfig());
      const hit = suggested.find((d) => path.resolve(d.dir).toLowerCase() === path.resolve(projDir).toLowerCase());
      assert.ok(hit, 'Expected demo-app project folder to be auto-discovered');
      assert.equal(hit.mdCount, 2);
      assert.equal(hit.projectKey, 'agy:demo-app');
      assert.equal(hit.alreadyAdded, false);
    } finally {
      try { fs.rmSync(projDir, { recursive: true, force: true }); } catch {}
    }
  } finally {
    db.close();
    env.cleanup();
  }
});

test('v1.11 bundled slash prompts (/crossmem-setup, /crossmem-chat), setup sync, uninstall & CLI help', () => {
  const env = makeTempEnv('crossmem-prompts-');
  try {
    const fakeHome = path.join(env.root, 'home');
    const agySkills = path.join(fakeHome, '.gemini', 'config', 'skills');
    const codexHome = path.join(fakeHome, '.codex');
    const claudeDir = path.join(fakeHome, '.claude');
    const opencodeDir = path.join(fakeHome, '.config', 'opencode');
    fs.mkdirSync(path.join(agySkills, 'smartcompact'), { recursive: true });
    fs.mkdirSync(path.join(codexHome, 'skills', 'smartcompact'), { recursive: true });
    fs.mkdirSync(path.join(codexHome, 'prompts'), { recursive: true });
    fs.mkdirSync(claudeDir, { recursive: true });
    fs.mkdirSync(opencodeDir, { recursive: true });
    // Seed legacy CrossMem-managed smartcompact duplicates in GUI IDEs to verify automatic cleanup
    fs.writeFileSync(path.join(agySkills, 'smartcompact', 'SKILL.md'), '---\nname: smartcompact\n---\nCrossMem memory_app_open\n', 'utf8');
    fs.writeFileSync(path.join(codexHome, 'skills', 'smartcompact', 'SKILL.md'), '---\nname: smartcompact\n---\nCrossMem memory_app_open\n', 'utf8');
    fs.writeFileSync(path.join(codexHome, 'prompts', 'smartcompact.md'), 'Call memory_app_open for CrossMem\n', 'utf8');

    const synced = syncBundledCrossmemSkills({
      homeDir: fakeHome,
      codexHome,
      claudeConfigDir: claudeDir,
      opencodeConfigDir: opencodeDir,
    });
    assert.equal(synced.ok, true);
    assert.ok(fs.existsSync(path.join(codexHome, 'prompts', 'crossmem-setup.md')));
    assert.ok(fs.existsSync(path.join(codexHome, 'prompts', 'crossmem-chat.md')));
    assert.ok(!fs.existsSync(path.join(agySkills, 'smartcompact', 'SKILL.md')), 'GUI AntiGravity must clean up duplicate managed smartcompact skill');
    assert.ok(!fs.existsSync(path.join(codexHome, 'skills', 'smartcompact', 'SKILL.md')), 'GUI Codex must clean up duplicate managed smartcompact skill');
    assert.ok(!fs.existsSync(path.join(codexHome, 'prompts', 'smartcompact.md')), 'GUI Codex must clean up duplicate managed smartcompact prompt');
    assert.ok(fs.existsSync(path.join(claudeDir, 'skills', 'smartcompact', 'SKILL.md')), 'Claude Code keeps smartcompact skill');
    assert.ok(fs.existsSync(path.join(claudeDir, 'commands', 'smartcompact.md')), 'Claude Code keeps smartcompact command');
    assert.ok(fs.existsSync(path.join(opencodeDir, 'skills', 'smartcompact', 'SKILL.md')), 'OpenCode keeps smartcompact skill');
    assert.ok(fs.existsSync(path.join(opencodeDir, 'command', 'smartcompact.md')), 'OpenCode keeps smartcompact command');
    assert.ok(fs.existsSync(path.join(claudeDir, 'commands', 'crossmem-setup.md')));
    assert.ok(fs.existsSync(path.join(claudeDir, 'commands', 'crossmem-chat.md')));
    assert.ok(fs.existsSync(path.join(opencodeDir, 'command', 'crossmem-setup.md')));
    assert.ok(fs.existsSync(path.join(opencodeDir, 'command', 'crossmem-chat.md')));

    // Unmanaged custom user smartcompact skill must NEVER be deleted
    fs.mkdirSync(path.join(agySkills, 'smartcompact'), { recursive: true });
    fs.writeFileSync(path.join(agySkills, 'smartcompact', 'SKILL.md'), '---\nname: smartcompact\n---\nMy custom user workflow\n', 'utf8');
    syncBundledCrossmemSkills({ homeDir: fakeHome, codexHome, claudeConfigDir: claudeDir, opencodeConfigDir: opencodeDir });
    assert.ok(fs.existsSync(path.join(agySkills, 'smartcompact', 'SKILL.md')), 'Custom user skill must remain untouched');
    fs.rmSync(path.join(agySkills, 'smartcompact'), { recursive: true, force: true });

    // Uninstall removes extra prompts cleanly for targeted IDE only
    const un = uninstallCrossmemIntegrations({
      homeDir: fakeHome,
      targets: ['opencode'],
      unpatchAsar: false,
      cfg: {
        ...loadConfig(),
        customPaths: {
          ...loadConfig().customPaths,
          codexHome,
          claudeConfigDir: claudeDir,
          opencodeConfigDir: opencodeDir,
        },
      },
    });
    assert.equal(un.ok, true);
    assert.ok(!fs.existsSync(path.join(opencodeDir, 'command', 'crossmem-setup.md')));
    assert.ok(fs.existsSync(path.join(codexHome, 'prompts', 'crossmem-setup.md')), 'Codex prompt must remain untouched');

    // CLI --help advertises wizard (--if-fresh) and chat-settings
    const binPath = path.join(REPO_ROOT, 'bin', 'crossmem.js');
    const help = execFileSync(process.execPath, [binPath, '--help'], { encoding: 'utf8' });
    assert.ok(help.includes('crossmem wizard'));
    assert.ok(help.includes('--if-fresh'));
    assert.ok(help.includes('crossmem chat-settings'));

    // A global legacy preference cannot dismiss setup for a newly detected CLI.
    // Complete every fixture profile so PATH on the host cannot start a new wizard.
    patchAllIdeProfiles({ ui: { wizardCompleted: true } });
    const skipOut = JSON.parse(execFileSync(process.execPath, [binPath, 'wizard', '--if-fresh'], {
      encoding: 'utf8',
      env: { ...process.env, CROSSMEM_HOME: env.crossmemHome, CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_NO_OPEN: '1' },
    }));
    assert.equal(skipOut.ok, true);
    assert.equal(skipOut.skipped, true);
    assert.equal(skipOut.opened, false);

    // Installers wire auto-open on fresh install & install.sh stays pure LF
    const ps1 = fs.readFileSync(path.join(REPO_ROOT, 'install.ps1'), 'utf8');
    const sh = fs.readFileSync(path.join(REPO_ROOT, 'install.sh'), 'utf8');
    assert.ok(ps1.includes('wizard --if-fresh'), 'install.ps1 must auto-open wizard on fresh install');
    assert.ok(ps1.includes('CROSSMEM_NO_OPEN'), 'install.ps1 must respect CROSSMEM_NO_OPEN');
    assert.ok(sh.includes('wizard --if-fresh'), 'install.sh must auto-open wizard on fresh install');
    assert.ok(sh.includes('CROSSMEM_NO_OPEN'), 'install.sh must respect CROSSMEM_NO_OPEN');
    assert.ok(!sh.includes('\r\n'), 'install.sh must remain pure LF');

    // maybeCreateCodexShortcutIfDetected respects overlayEnabled=false and appInfo.found=false
    const skipNoApp = maybeCreateCodexShortcutIfDetected({ cfg: loadConfig(), appInfo: { found: false }, dryRun: true });
    assert.equal(skipNoApp.ok, true);
    assert.equal(skipNoApp.skipped, true);
    assert.equal(skipNoApp.reason, 'codex-desktop-not-found');

    patchConfig({ ui: { overlayEnabled: false } });
    const skipOverlayOff = maybeCreateCodexShortcutIfDetected({ cfg: loadConfig(), appInfo: { found: true }, dryRun: true });
    assert.equal(skipOverlayOff.ok, true);
    assert.equal(skipOverlayOff.skipped, true);
    assert.equal(skipOverlayOff.reason, 'overlay-disabled');

    patchConfig({ ui: { overlayEnabled: true } });
    const dryShortcut = maybeCreateCodexShortcutIfDetected({ cfg: loadConfig(), appInfo: { found: true }, dryRun: true, platform: 'darwin' });
    assert.equal(dryShortcut.ok, true);
    assert.equal(dryShortcut.dryRun, true);
    assert.equal(dryShortcut.platform, 'darwin');
  } finally {
    env.cleanup();
  }
});

test('v1.11.1 PR #1 regression: Claude Code hooks (--claude) resolve payload.session_id with claude: prefix & --source claude', () => {
  const env = makeTempEnv('crossmem-claude-hook-');
  const db = openDatabase(env.dbPath);
  try {
    const initCfg = loadConfig();
    upsertProject(db, { projectKey: 'claude-hook-demo', label: 'Claude Hook Demo' }, initCfg);
    db.prepare(`
      INSERT INTO sessions (session_uid, source, native_id, project_key, title, file_path, turn_count, started_at, last_activity_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run('claude:cc-sess-991', 'claude', 'cc-sess-991', 'claude-hook-demo', 'Billing DB', '/tmp/cc.jsonl', 2, '2026-12-12T10:00:00Z', '2026-12-12T10:05:00Z');
    const savedCard = saveChronicleCard(db, initCfg, {
      projectKey: 'claude-hook-demo',
      sessionUid: 'claude:cc-sess-991',
      source: 'claude',
      title: 'Use Postgres 16 for billing',
      summary: 'All billing tables run on Postgres 16 with strict serializable transactions.',
      kind: 'decision',
      state: 'foreground_active',
      trust: 'user_canon',
    });
    assert.equal(savedCard.ok, true);
  } finally {
    db.close();
  }

  try {
    patchConfig({
      chronicle: {
        provider: 'off',
        injectMode: 'every_turn',
        recordEnabled: true,
        decisionGate: false,
      },
    });
    const binPath = path.join(REPO_ROOT, 'bin', 'crossmem.js');
    const hookEnv = {
      ...process.env,
      CROSSMEM_HOME: env.crossmemHome,
      CROSSMEM_NO_AUTO_SYNC: '1',
    };

    // 1. UserPromptSubmit --claude with Claude Code's native `session_id` field (NO conversationId/sessionUid!)
    const rawPromptOut = execFileSync(process.execPath, [binPath, 'hook', '--event', 'UserPromptSubmit', '--claude'], {
      input: JSON.stringify({ session_id: 'cc-sess-991', prompt: 'Check our billing database rules' }),
      encoding: 'utf8',
      env: hookEnv,
    });
    const parsedPrompt = JSON.parse(rawPromptOut.trim());
    const injected = String(parsedPrompt?.hookSpecificOutput?.additionalContext || parsedPrompt?.additionalContext || '');
    assert.ok(injected.includes('Use Postgres 16 for billing'), 'Claude Code UserPromptSubmit hook must resolve project memory via payload.session_id');

    // Verify radar state records the exact `claude:` prefixed sessionUid (never `agy:`)
    const statePath = path.join(env.crossmemHome, 'locks', 'hook-radar-state.json');
    assert.ok(fs.existsSync(statePath), 'Expected hook-radar-state.json snapshot');
    const hState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(hState['claude:cc-sess-991']?.sessionUid, 'claude:cc-sess-991');
    assert.equal(hState['claude:cc-sess-991']?.projectKey, 'claude-hook-demo');

    // 2. Stop --claude executes cleanly with `session_id` and bin/crossmem.js passes `--source claude`
    const rawStopOut = execFileSync(process.execPath, [binPath, 'hook', '--event', 'Stop', '--claude'], {
      input: JSON.stringify({ session_id: 'cc-sess-991' }),
      encoding: 'utf8',
      env: hookEnv,
    });
    assert.equal(rawStopOut.trim(), '{}');
    const binSrc = fs.readFileSync(binPath, 'utf8');
    assert.ok(binSrc.includes('payload.session_id'), 'bin/crossmem.js must read payload.session_id for Claude/Codex hooks');
    assert.ok(binSrc.includes("'--source', hookHost"), 'Stop hook must pass normalized hookHost (--source claude/codex/kiro/opencode/agy) to crystallize-turn');
  } finally {
    env.cleanup();
  }
});
