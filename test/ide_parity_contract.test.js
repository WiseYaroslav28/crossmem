import uiBundle from '../src/ui_bundle.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { saveChronicleCard } from '../src/chronicle.js';
import {
  DEFAULT_CONFIG,
  KNOWN_CHRONICLE_SOURCES,
  KNOWN_IDE_PROFILES,
  discoverSourceLocations,
  normalizeIdeProfileKey,
  saveConfig,
} from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { runSelfDiagnostics } from '../src/diagnostics.js';
import {
  IDE_APP_KEYS,
  IDE_CAPABILITIES,
  IDE_IDS,
  getIdeCapability,
  ideIdToAppKey,
  ideIdToSettingsScope,
  normalizeIdeId,
} from '../src/ide_registry.js';
import { resolveProjectKey } from '../src/project_key.js';
import { ideKeyToSettingsScope, normalizeSettingScope } from '../src/settings_store.js';
import {
  configureClaudeCodeHooks,
  configureCodexHooks,
  configureKiroHooks,
  detectDesktopApps,
  getAllIdeHookStatuses,
  getClaudeCodeHookStatus,
  getCodexHookStatus,
  getKiroHookStatus,
  probeCodexHooksVerification,
  syncAllIdeHooks,
  uninstallCrossmemIntegrations,
} from '../src/setup.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BIN_PATH = path.join(ROOT_DIR, 'bin', 'crossmem.js');

function codexTrustFixture(hooksPath, trustStatus) {
  const hooks = JSON.parse(fs.readFileSync(hooksPath, 'utf8')).hooks;
  return {
    ok: true,
    hooks: Object.entries(hooks).map(([name, entries]) => ({
      eventName: name[0].toLowerCase() + name.slice(1),
      command: entries[0].hooks[0].command, enabled: true, trustStatus, source: 'user', sourcePath: hooksPath,
    })),
  };
}

test('IDE Parity Contract: every parser in src/parsers/ is registered across registry, config, settings, setup, and UI', () => {
  const parserFiles = fs.readdirSync(path.join(ROOT_DIR, 'src', 'parsers'))
    .filter((f) => f.endsWith('.js') && f !== 'index.js')
    .sort();
  const registeredParsers = Object.values(IDE_CAPABILITIES)
    .map((c) => c.parserFile)
    .sort();

  assert.deepEqual(
    registeredParsers,
    parserFiles,
    'Every parser file in src/parsers/ MUST have a matching entry in IDE_CAPABILITIES (src/ide_registry.js)',
  );

  const locs = discoverSourceLocations(DEFAULT_CONFIG);
  const apps = detectDesktopApps(DEFAULT_CONFIG);
  const allHooks = getAllIdeHookStatuses({ cfg: DEFAULT_CONFIG, locations: locs });
  const unifiedUiSrc = uiBundle.unifiedSource();

  for (const id of IDE_IDS) {
    const cap = getIdeCapability(id);
    assert.ok(cap, `Missing capability entry for ${id}`);
    assert.ok(KNOWN_IDE_PROFILES.includes(id), `KNOWN_IDE_PROFILES missing ${id}`);
    assert.ok(KNOWN_CHRONICLE_SOURCES.includes(id), `KNOWN_CHRONICLE_SOURCES missing ${id}`);
    assert.ok(DEFAULT_CONFIG.enabledSources.includes(id), `DEFAULT_CONFIG.enabledSources missing ${id}`);
    assert.equal(normalizeIdeId(id), id);
    assert.equal(normalizeIdeId(cap.appKey), id);
    assert.equal(normalizeIdeProfileKey(id), id);
    assert.equal(normalizeIdeProfileKey(cap.appKey), id);
    assert.equal(ideIdToAppKey(id), cap.appKey);
    assert.equal(ideIdToSettingsScope(id), cap.settingsScope);
    assert.equal(ideKeyToSettingsScope(id), cap.settingsScope);
    assert.equal(normalizeSettingScope(cap.settingsScope), cap.settingsScope);
    assert.ok(locs[id], `discoverSourceLocations() missing ${id}`);
    assert.ok(apps[cap.appKey], `detectDesktopApps() missing ${cap.appKey}`);
    assert.ok(allHooks[id], `getAllIdeHookStatuses() missing ${id}`);
    assert.ok(
      unifiedUiSrc.includes(`'${cap.appKey}'`),
      `src/unified_ui.js missing appKey '${cap.appKey}' for IDE ${id}`,
    );
  }

  assert.equal(IDE_APP_KEYS.length, IDE_IDS.length);

  // All 12 UI languages must include Codex hook trust guidance, Kiro wizard hint, Wizard permissions checklist, contextual Auto-Memory & 4-state Codex labels
  assert.ok(unifiedUiSrc.includes('data-wiz-permissions'), 'src/unified_ui.js must render Onboarding Wizard IDE permissions checklist');
  assert.ok(unifiedUiSrc.includes('data-wiz-codex-perm'), 'src/unified_ui.js must explain one-time Codex hook trust clearly without confusing copy buttons');
  assert.ok(unifiedUiSrc.includes('data-wiz-auto-memory'), 'src/unified_ui.js must render contextual Automatic Memory step');
  assert.ok(unifiedUiSrc.includes('wiz-enable-auto-mem'), 'src/unified_ui.js must include 1-click Enable automatic memory button');
  // Manual rechecks are available in connection details, never a second wizard step.
  const wizard = fs.readFileSync(new URL('../src/ui/wizard.js', import.meta.url), 'utf8');
  assert.doesNotMatch(wizard, /verify-codex-hooks|wizAutoVerifyBtn/);
  assert.doesNotMatch(unifiedUiSrc, /wizAutoVerifyBtn/);
  assert.match(unifiedUiSrc, /adapter\.verifyCodexHooks\(/);
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    assert.ok(dict, `Missing UI_STRINGS for ${lang.code}`);
    assert.ok(dict.autoFallback && dict.autoFallback.length > 20, `Missing autoFallback for ${lang.code}`);
    assert.ok(dict.wizDoneKiroHint && dict.wizDoneKiroHint.includes('Kiro'), `Missing wizDoneKiroHint for ${lang.code}`);
    assert.ok(dict.modelsScopeAllBanner && dict.modelsScopeAllBanner.includes('Kiro'), `modelsScopeAllBanner missing Kiro for ${lang.code}`);
    for (const k of [
      'wizPermTitle', 'autoConfirm', 'autoFallback', 'wizPermMcpAllowOnce', 'wizPermAutoReady',
      'wizAutoTitle', 'wizAutoSub', 'autoEnable', 'autoWorking', 'wizAutoLaterBtn', 'wizAutoVerifying',
      'codexState_not_installed', 'codexState_awaiting_trust', 'codexState_trusted_unverified', 'codexState_active_verified',
      'autoUnavailable', 'menuMaintenance', 'menuMemory', 'menuAbout',
    ]) {
      assert.ok(dict[k] && dict[k].trim().length >= 2, `Missing ${k} for ${lang.code}`);
    }
  }
});

test('IDE Parity Contract: orchestrator modules use central syncAllIdeHooks (no duplicated raw hook calls)', () => {
  const orchestrators = ['src/webui.js', 'src/codex_launcher.js', 'src/mcp_server.js', 'src/diagnostics.js'];
  for (const rel of orchestrators) {
    const src = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    assert.ok(src.includes('syncAllIdeHooks'), `${rel} must use centralized syncAllIdeHooks()`);
    assert.ok(
      !/configureAntigravityRadarHook\(|configureClaudeCodeHooks\(|configureOpencodePluginHook\(/.test(src),
      `${rel} must NOT duplicate raw per-IDE configure*Hook() calls`,
    );
  }
});

test('Codex native hooks.json lifecycle preserves user hooks and supports UserPromptSubmit, PostCompact, Stop', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-codex-hooks-'));
  try {
    const codexDir = path.join(tmp, 'CodexHome');
    fs.mkdirSync(codexDir, { recursive: true });
    const hooksPath = path.join(codexDir, 'hooks.json');
    fs.writeFileSync(hooksPath, JSON.stringify({
      hooks: {
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo foreign-codex-hook' }] }],
      },
    }, null, 2), 'utf8');

    const rEvery = configureCodexHooks('every_turn', { hooksPath, binScript: BIN_PATH });
    assert.equal(rEvery.ok, true);
    assert.equal(rEvery.hasPostCompact, true);
    assert.equal(rEvery.requiresTrustApproval, true);
    assert.ok(rEvery.backupPath && fs.existsSync(rEvery.backupPath));

    const stEvery = getCodexHookStatus(hooksPath);
    assert.equal(stEvery.installed, true);
    assert.equal(stEvery.mode, 'every_turn');
    assert.equal(stEvery.hasPostCompact, true);
    assert.equal(stEvery.hasStop, true);
    assert.equal(stEvery.requiresTrustApproval, true);

    const parsedEvery = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    assert.equal(parsedEvery.hooks.UserPromptSubmit.length, 2, 'Foreign Codex hook must be preserved');
    assert.equal(parsedEvery.hooks.PostCompact.length, 1);
    assert.ok(parsedEvery.hooks.PostCompact[0].hooks[0].command.includes('--event PostCompact --source codex'));

    // on_demand + recordEnabled:true -> Stop only (zero prompt/compact injections)
    const rRec = configureCodexHooks('on_demand', { hooksPath, recordEnabled: true, backup: false, binScript: BIN_PATH });
    assert.equal(rRec.ok, true);
    const stRec = getCodexHookStatus(hooksPath);
    assert.equal(stRec.mode, 'on_demand');
    assert.equal(stRec.injectEnabled, false);
    assert.equal(stRec.hasPostCompact, false);
    assert.equal(stRec.hasStop, true);

    // on_demand + recordEnabled:false -> removes all CrossMem hooks, keeps foreign hook
    const rOff = configureCodexHooks('on_demand', { hooksPath, recordEnabled: false, backup: false });
    assert.equal(rOff.ok, true);
    const stOff = getCodexHookStatus(hooksPath);
    assert.equal(stOff.installed, false);
    const parsedOff = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    assert.equal(parsedOff.hooks.UserPromptSubmit.length, 1);
    assert.equal(parsedOff.hooks.UserPromptSubmit[0].hooks[0].command, 'echo foreign-codex-hook');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Claude Code SessionStart installs compact matcher and Kiro v1 hooks + syncAllIdeHooks cover all 5 IDEs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-5ide-sync-'));
  try {
    const agyHooksPath = path.join(tmp, 'agy', 'hooks.json');
    const codexHooksPath = path.join(tmp, 'codex', 'hooks.json');
    const claudeSettingsPath = path.join(tmp, 'claude', 'settings.json');
    const opencodePluginPath = path.join(tmp, 'opencode', 'plugin', 'crossmem.js');
    const kiroHome = path.join(tmp, '.kiro');
    const kiroHookFile = path.join(kiroHome, 'hooks', 'crossmem.json');
    fs.mkdirSync(path.dirname(codexHooksPath), { recursive: true });
    fs.mkdirSync(path.dirname(claudeSettingsPath), { recursive: true });
    fs.mkdirSync(kiroHome, { recursive: true });

    const syncRes = syncAllIdeHooks('every_turn', {
      targets: 'all',
      onlyDetected: false,
      recordEnabled: true,
      backup: false,
      binScript: BIN_PATH,
      agyHooksPath,
      codexHooksPath,
      claudeSettingsPath,
      opencodePluginPath,
      kiroHookFile,
      createIfMissing: true,
    });

    assert.equal(syncRes.ok, true);
    for (const id of IDE_IDS) {
      assert.equal(syncRes.results[id]?.ok, true, `syncAllIdeHooks failed for ${id}`);
    }

    // Claude SessionStart must include explicit compact matcher
    const claudeSt = getClaudeCodeHookStatus(claudeSettingsPath);
    assert.equal(claudeSt.hasCompact, true);
    const claudeJson = JSON.parse(fs.readFileSync(claudeSettingsPath, 'utf8'));
    assert.ok(
      claudeJson.hooks.SessionStart.some((e) => e.matcher === 'compact' && e.hooks[0].command.includes('--trigger compact')),
      'Claude settings.json must include SessionStart compact matcher',
    );

    // Kiro hook file must match v1 schema
    const kiroSt = getKiroHookStatus(kiroHookFile);
    assert.equal(kiroSt.installed, true);
    assert.equal(kiroSt.mode, 'every_turn');
    assert.equal(kiroSt.hasStop, true);
    const kiroJson = JSON.parse(fs.readFileSync(kiroHookFile, 'utf8'));
    assert.equal(kiroJson.version, 'v1');
    assert.ok(kiroJson.hooks.some((h) => h.trigger === 'UserPromptSubmit'));
    assert.ok(kiroJson.hooks.some((h) => h.trigger === 'Stop'));

    // Kiro uninstall cleanly removes Kiro MCP + hooks + skill only
    const kiroMcp = path.join(kiroHome, 'settings', 'mcp.json');
    fs.mkdirSync(path.dirname(kiroMcp), { recursive: true });
    fs.writeFileSync(kiroMcp, JSON.stringify({ mcpServers: { crossmem: { command: 'node', args: [BIN_PATH] }, other: { command: 'x' } } }), 'utf8');
    const kiroSkillDir = path.join(kiroHome, 'skills', 'crossmem');
    fs.mkdirSync(kiroSkillDir, { recursive: true });
    fs.writeFileSync(path.join(kiroSkillDir, 'SKILL.md'), '# test', 'utf8');

    const unRes = uninstallCrossmemIntegrations({
      targets: ['kiro'],
      locations: {
        kiro: {
          home: kiroHome,
          mcpConfig: kiroMcp,
          hookFile: kiroHookFile,
          skillsDir: path.join(kiroHome, 'skills'),
        },
      },
    });
    assert.equal(unRes.ok, true);
    assert.equal(unRes.removed.mcp.kiro.removed, true);
    assert.equal(fs.existsSync(kiroHookFile), false);
    assert.equal(fs.existsSync(kiroSkillDir), false);
    const remainingMcp = JSON.parse(fs.readFileSync(kiroMcp, 'utf8'));
    assert.ok(remainingMcp.mcpServers.other, 'Uninstall must preserve other Kiro MCP servers');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Live CLI hook router handles Codex PostCompact, Claude SessionStart(compact), and Kiro PromptSubmit stdout', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-hook-live-'));
  const prevHome = process.env.CROSSMEM_HOME;
  try {
    const cmHome = path.join(tmp, '.crossmem');
    const wsDir = path.join(tmp, 'demo-proj');
    fs.mkdirSync(wsDir, { recursive: true });
    process.env.CROSSMEM_HOME = cmHome;

    saveConfig({
      ...DEFAULT_CONFIG,
      chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn', recordEnabled: true },
    });

    const db = openDatabase(path.join(cmHome, 'memory.db'));
    try {
      const proj = resolveProjectKey(wsDir, { skipGit: true });
      const pk = upsertProject(db, proj, DEFAULT_CONFIG);
      const r1 = saveChronicleCard(db, DEFAULT_CONFIG, {
        projectKey: pk,
        sessionUid: 'codex:sess-1',
        source: 'codex',
        kind: 'decision',
        title: 'Strict parity across 5 IDEs',
        summary: 'All five IDEs share unified hook routing and SQLite memory.',
        state: 'ACTIVE',
      });
      assert.equal(r1.ok, true);
      const r2 = saveChronicleCard(db, DEFAULT_CONFIG, {
        projectKey: pk,
        sessionUid: 'codex:sess-1',
        source: 'codex',
        kind: 'handoff',
        title: 'Checkpoint before /compact',
        summary: 'Finish parity contract test and run full test suite.',
        state: 'ACTIVE',
      });
      assert.equal(r2.ok, true);
    } finally {
      db.close();
    }

    const env = { ...process.env, CROSSMEM_HOME: cmHome, CROSSMEM_SKIP_SEMANTIC_RADAR: '1' };

    // 1. Codex PostCompact -> strict hookSpecificOutput only (no unknown top-level keys)
    const codexOut = execFileSync(process.execPath, ['--no-warnings', BIN_PATH, 'hook', '--event', 'PostCompact', '--source', 'codex'], {
      input: JSON.stringify({ session_id: 'sess-1', cwd: wsDir, hook_event_name: 'PostCompact' }),
      encoding: 'utf8',
      env,
    });
    const codexJson = JSON.parse(codexOut.trim());
    assert.deepEqual(Object.keys(codexJson), ['hookSpecificOutput'], 'Codex hook JSON must not include unknown top-level keys');
    assert.equal(codexJson.hookSpecificOutput.hookEventName, 'PostCompact');
    assert.ok(codexJson.hookSpecificOutput.additionalContext.includes('Strict parity across 5 IDEs'));
    assert.ok(codexJson.hookSpecificOutput.additionalContext.includes('Checkpoint before /compact'));

    // 2. Claude SessionStart with --trigger compact
    const claudeOut = execFileSync(process.execPath, ['--no-warnings', BIN_PATH, 'hook', '--event', 'SessionStart', '--source', 'claude', '--claude', '--trigger', 'compact'], {
      input: JSON.stringify({ session_id: 'cl-1', source: 'compact', cwd: wsDir, hook_event_name: 'SessionStart' }),
      encoding: 'utf8',
      env,
    });
    const claudeJson = JSON.parse(claudeOut.trim());
    assert.equal(claudeJson.hookSpecificOutput.hookEventName, 'SessionStart');
    assert.ok(claudeJson.hookSpecificOutput.additionalContext.includes('Strict parity across 5 IDEs'));

    // 3. Kiro PromptSubmit -> raw Markdown stdout (NOT JSON `{}`)
    const kiroOut = execFileSync(process.execPath, ['--no-warnings', BIN_PATH, 'hook', '--event', 'PromptSubmit', '--source', 'kiro'], {
      input: JSON.stringify({ sessionId: 'k-1', cwd: wsDir, prompt: 'Continue parity check' }),
      encoding: 'utf8',
      env,
    });
    assert.ok(!kiroOut.trim().startsWith('{'), 'Kiro PromptSubmit must output plain Markdown text, not JSON wrapper');
    assert.ok(kiroOut.includes('Strict parity across 5 IDEs'));

    // 4. Kiro AgentStop -> empty stdout (never pollutes stdout with `{}`)
    const kiroStopOut = execFileSync(process.execPath, ['--no-warnings', BIN_PATH, 'hook', '--event', 'AgentStop', '--source', 'kiro'], {
      input: JSON.stringify({ sessionId: 'k-1', cwd: wsDir }),
      encoding: 'utf8',
      env,
    });
    assert.equal(kiroStopOut.trim(), '', 'Kiro AgentStop must output empty stdout');
  } finally {
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Codex 4-state hook verification (not_installed -> awaiting_trust -> trusted_unverified -> active_verified) & idempotency', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-codex-4state-'));
  try {
    const codexHome = path.join(tmp, 'CodexHome');
    const locksDir = path.join(tmp, 'locks');
    fs.mkdirSync(codexHome, { recursive: true });
    fs.mkdirSync(locksDir, { recursive: true });
    const hooksPath = path.join(codexHome, 'hooks.json');
    const cfgAuto = {
      ...DEFAULT_CONFIG,
      chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn', recordEnabled: true },
    };

    // State 1: not_installed (missing hooks.json)
    const s1 = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true });
    assert.equal(s1.state, 'not_installed');

    // Only Stop installed while every_turn wanted -> still not_installed (incomplete)
    configureCodexHooks('on_demand', { recordEnabled: true, hooksPath, binScript: BIN_PATH, backup: false });
    const s1b = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true });
    assert.equal(s1b.state, 'not_installed');

    // Install all 4 hooks + verify strict idempotency (second call creates 0 backups and changed:false)
    const rFirst = configureCodexHooks('every_turn', { recordEnabled: true, hooksPath, binScript: BIN_PATH, backup: false });
    assert.equal(rFirst.ok, true);
    assert.equal(rFirst.changed, true);
    const rSecond = configureCodexHooks('every_turn', { recordEnabled: true, hooksPath, binScript: BIN_PATH, backup: true });
    assert.equal(rSecond.ok, true);
    assert.equal(rSecond.changed, false, 'Identical hooks.json must NOT be rewritten');
    assert.equal(rSecond.backupPath, '', 'Idempotent call must NOT create duplicate backup files');

    const mkRpc = (trustStatus) => async () => codexTrustFixture(hooksPath, trustStatus);

    // State 2: awaiting_trust (untrusted or modified)
    const s2 = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true, mockProbe: mkRpc('untrusted') });
    assert.equal(s2.state, 'awaiting_trust');
    assert.equal(s2.untrustedCount, 4);
    assert.equal(s2.trustedCount, 0);

    const s2Mod = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true, mockProbe: mkRpc('modified') });
    assert.equal(s2Mod.state, 'awaiting_trust');
    assert.equal(s2Mod.modifiedCount, 4);

    // State 3: trusted_unverified (trusted by Codex, but no codex:* execution recorded yet)
    const s3 = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true, mockProbe: mkRpc('trusted') });
    assert.equal(s3.state, 'trusted_unverified');
    assert.equal(s3.trustedCount, 4);
    assert.equal(s3.lastCodexExecutionTs, 0);

    const pastHooks = new Date(Date.now() - 2000);
    fs.utimesSync(hooksPath, pastHooks, pastHooks);
    // State 4: active_verified (trusted + verified codex:* execution in hook-radar-state.json)
    fs.writeFileSync(path.join(locksDir, 'hook-radar-state.json'), JSON.stringify({
      'codex:thread-777': { ts: Date.now(), event: 'UserPromptSubmit', sessionUid: 'codex:thread-777', approxTokens: 180 },
    }), 'utf8');
    const s4 = await probeCodexHooksVerification({ cfg: cfgAuto, codexHome, hooksPath, locksDir, force: true, mockProbe: mkRpc('trusted') });
    assert.equal(s4.state, 'active_verified');
    assert.ok(s4.lastCodexExecutionTs > 0);

    // Diagnostics honesty: untrusted hooks MUST surface warn (never silently claim "ready")
    const db = openDatabase(':memory:');
    try {
      const diagUntrusted = await runSelfDiagnostics({
        db,
        dbPath: ':memory:',
        hostSource: 'codex',
        inCoreDaemon: true,
        cfg: cfgAuto,
        apps: { codex: { detected: true, mcpConfigured: true } },
        codexHome,
        codexHooksPath: hooksPath,
        locksDir: path.join(tmp, 'empty-locks'),
        codexHookProbe: mkRpc('untrusted'),
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
      });
      const ideChk = diagUntrusted.checks.find((c) => c.id === 'ide_integration');
      assert.equal(ideChk.codexVerification?.state, 'awaiting_trust');
      assert.equal(ideChk.status, 'warn', 'Untrusted Codex hooks must report warn in diagnostics');
      assert.match(ideChk.summary, /Codex automatic memory awaiting confirmation/i);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v1.12.2: Codex client-new-thread route fix, 0-ms observed-execution fast-path, strict JSON-RPC & 12-lang memory action', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-v1122-'));
  try {
    // 1. First confirm every required event with hooks/list, then reuse the result
    //    after real delivery. Execution alone must never establish trust.
    const codexHome = path.join(tmp, 'CodexHome');
    const locksDir = path.join(tmp, 'locks');
    fs.mkdirSync(codexHome, { recursive: true });
    fs.mkdirSync(locksDir, { recursive: true });
    const hooksPath = path.join(codexHome, 'hooks.json');
    const cfgAuto = {
      ...DEFAULT_CONFIG,
      chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn', recordEnabled: true },
    };
    configureCodexHooks('every_turn', { recordEnabled: true, hooksPath, binScript: BIN_PATH, backup: false });
    const pastFastHooks = new Date(Date.now() - 2000);
    fs.utimesSync(hooksPath, pastFastHooks, pastFastHooks);
    let calls = 0;
    const mockProbe = async () => { calls++; return codexTrustFixture(hooksPath, 'trusted'); };
    const opts = { cfg: cfgAuto, codexHome, hooksPath, locksDir, mockProbe };
    assert.equal((await probeCodexHooksVerification(opts)).state, 'trusted_unverified');
    fs.writeFileSync(path.join(locksDir, 'hook-radar-state.json'), JSON.stringify({
      'codex:thread-fast': { ts: Date.now(), event: 'UserPromptSubmit', sessionUid: 'codex:thread-fast', approxTokens: 210 },
    }), 'utf8');
    const fastRes = await probeCodexHooksVerification(opts);
    assert.equal(calls, 1);
    assert.equal(fastRes.state, 'active_verified');
    assert.equal(fastRes.fastPath, 'observed_execution');
    assert.equal(fastRes.probedLive, false);
    assert.ok(fastRes.elapsedMs < 250, `Expected 0-ms fast-path (<250ms), got ${fastRes.elapsedMs}ms`);

    // 2. Source contracts: strict JSON-RPC handshake (wait for id===1 before hooks/list),
    //    client-new-thread filter across codex_topbar_runtime + codex_launcher, and memory action in unified_ui + topbar
    const setupSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'setup.js'), 'utf8');
    assert.match(setupSrc, /msg\?\.id === 1 && !initializedSent/);
    assert.match(setupSrc, /fastPath:\s*'observed_execution'/);
    assert.match(setupSrc, /codex-win32-/);

    const topbarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'codex_topbar_runtime.js'), 'utf8');
    assert.match(topbarSrc, /function extractCodexFiberThread\(/);
    assert.match(topbarSrc, /\/client-new-thread\/i\.test\(rawId\)/);
    assert.doesNotMatch(topbarSrc, /\.cm-info\.has-warn\b/);
    assert.match(topbarSrc, /openCodexHookReview/);

    const launcherSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'codex_launcher.js'), 'utf8');
    assert.match(launcherSrc, /resolveActiveSession\(db,/);
    const resolverSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'session_api.js'), 'utf8');
    assert.match(resolverSrc, /isTempClientUid = \/client-new-thread\/i\.test\(rawUid\)/);
    assert.match(resolverSrc, /host === 'opencode' \|\| host === 'codex'/);

    const uiSrc = uiBundle.unifiedSource();
    assert.doesNotMatch(uiSrc, /data-banner':\s*'codex-trust'/);
    assert.match(uiSrc, /onReturn: queueCodexRefresh/);

    // 3. All 12 locales have all 4 new Codex memory action keys non-empty
    for (const lang of UI_LANGS) {
      const dict = UI_STRINGS[lang.code];
      assert.ok(dict, `Missing locale ${lang.code}`);
      for (const k of ['autoEnable', 'autoConfirm', 'autoWorking', 'autoFallback']) {
        assert.ok(typeof dict[k] === 'string' && dict[k].trim().length >= 2, `Missing ${lang.code}.${k}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
