import uiBundle from '../src/ui_bundle.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';
import {
  configureClaudeCodeHooks,
  getClaudeCodeHookStatus,
  isAnyCrystallizerLockActive,
  uninstallCrossmemIntegrations,
} from '../src/setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('v1.8.3 parity i18n keys exist across all 12 languages with zero empty strings', () => {
  const requiredKeys = [
    'ctxAlertTitle', 'ctxAlertBody', 'ctxAlertCompact', 'ctxAlertDismiss',
    'guideBtn', 'tourBtn', 'tourStepsBadge', 'tourStepOf', 'tourPrev', 'tourNext', 'tourDone',
    'tourS1Title', 'tourS1Desc', 'tourS2Title', 'tourS2Desc', 'tourS3Title', 'tourS3Desc',
    'tourS4Title', 'tourS4Desc', 'tourS5Title', 'tourS5Desc', 'tourS6Title', 'tourS6Desc',
    'uninstallBtn', 'uninstallWarn', 'uninstallCopyCmd', 'uninstallCopied',
    'uninstallScopeIde', 'uninstallScopeAll', 'uninstallWarnIde',
  ];
  assert.equal(UI_LANGS.length, 12);
  for (const l of UI_LANGS) {
    const dict = UI_STRINGS[l.code];
    assert.ok(dict, `Missing UI_STRINGS for ${l.code}`);
    for (const k of requiredKeys) {
      assert.equal(typeof dict[k], 'string', `Missing key ${k} in ${l.code}`);
      assert.ok(dict[k].trim().length > 0, `Empty key ${k} in ${l.code}`);
    }
  }
});

test('Codex topbar runtime & unified_ui maintain 1-in-1 AntiGravity UI parity', () => {
  const rtSrc = uiBundle.desktopSource() + fs.readFileSync(path.join(ROOT, 'src', 'codex_topbar_runtime.js'), 'utf8');
  assert.ok(rtSrc.includes('cm-ctx-alert-toast'), 'Codex topbar should include Context Auto-Alert toast');
  assert.ok(rtSrc.includes('up.ctxAlertThreshold'), 'Codex topbar should honor user ctxAlertThreshold');
  assert.ok(rtSrc.includes('cm-chr-busy-spin'), 'Codex topbar should include Project Memory busy hourglass badge');
  assert.ok(rtSrc.includes("createSvg('sliders')"), 'Codex topbar should use 2-line sliders settings icon');
  assert.ok(rtSrc.includes('rec-pulse'), 'Codex topbar should support hook injection halo pulse');

  const uiSrc = uiBundle.unifiedSource();
  assert.ok(uiSrc.includes('info-guide'), 'Info tab should include Full Guide row');
  assert.ok(uiSrc.includes('info-tour'), 'Info tab should include Quick Interface Tour row');
  assert.ok(uiSrc.includes('renderTourModal'), 'Unified UI should render 6-step Tour modal');
  assert.ok(uiSrc.includes('info-uninstall-toggle'), 'Info tab should include 2-step Uninstall section');
  assert.ok(uiSrc.includes('cm-chr-busy-spin'), 'Unified UI topbar should include hourglass busy badge');
  assert.ok(uiSrc.includes("svgIcon('sliders2')"), 'Unified UI topbar should use 2-line sliders icon');
});

test('Claude Code CLI hooks install, update, preserve user hooks, and cleanly uninstall', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-claude-hooks-'));
  try {
    const missingDirSettings = path.join(tmp, 'nonexistent-claude', 'settings.json');
    const skipRes = configureClaudeCodeHooks('every_turn', { settingsPath: missingDirSettings });
    assert.equal(skipRes.ok, true);
    assert.equal(skipRes.skipped, true);
    assert.equal(fs.existsSync(missingDirSettings), false);

    const claudeDir = path.join(tmp, '.claude');
    fs.mkdirSync(claudeDir, { recursive: true });
    const settingsPath = path.join(claudeDir, 'settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify({
      theme: 'dark',
      hooks: {
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo user-hook' }] }],
      },
    }, null, 2), 'utf8');

    // 1) every_turn installs SessionStart + UserPromptSubmit + Stop while keeping user-hook
    const rEvery = configureClaudeCodeHooks('every_turn', { settingsPath });
    assert.equal(rEvery.ok, true);
    assert.equal(rEvery.mode, 'every_turn');
    assert.ok(rEvery.backupPath && fs.existsSync(rEvery.backupPath));
    const stEvery = getClaudeCodeHookStatus(settingsPath);
    assert.equal(stEvery.installed, true);
    assert.equal(stEvery.mode, 'every_turn');
    assert.equal(stEvery.hasStop, true);

    const parsedEvery = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(parsedEvery.theme, 'dark');
    assert.equal(parsedEvery.hooks.UserPromptSubmit.length, 2, 'Should preserve existing user hook alongside CrossMem');

    // 2) session_start removes UserPromptSubmit CrossMem entry but keeps user hook + SessionStart + Stop
    const rStart = configureClaudeCodeHooks('session_start', { settingsPath, backup: false });
    assert.equal(rStart.ok, true);
    const stStart = getClaudeCodeHookStatus(settingsPath);
    assert.equal(stStart.mode, 'session_start');
    assert.equal(stStart.hasStop, true);

    // 3) on_demand + recordEnabled keeps Stop only
    const rRec = configureClaudeCodeHooks('on_demand', { settingsPath, recordEnabled: true, backup: false });
    assert.equal(rRec.ok, true);
    const stRec = getClaudeCodeHookStatus(settingsPath);
    assert.equal(stRec.mode, 'on_demand');
    assert.equal(stRec.injectEnabled, false);
    assert.equal(stRec.hasStop, true);

    // 4) on_demand + recordEnabled:false removes ALL CrossMem hooks while keeping user's own hook intact
    const rOff = configureClaudeCodeHooks('on_demand', { settingsPath, recordEnabled: false, backup: false });
    assert.equal(rOff.ok, true);
    const stOff = getClaudeCodeHookStatus(settingsPath);
    assert.equal(stOff.installed, false);
    assert.equal(stOff.hasStop, false);
    const parsedFinal = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(parsedFinal.hooks.UserPromptSubmit.length, 1);
    assert.equal(parsedFinal.hooks.UserPromptSubmit[0].hooks[0].command, 'echo user-hook');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('isAnyCrystallizerLockActive detects live PID write locks and ignores stale locks', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-lock-'));
  try {
    assert.equal(isAnyCrystallizerLockActive(tmp), false);
    // Stale lock (> 25s old) -> false
    fs.writeFileSync(path.join(tmp, 'write-stale123.lock'), JSON.stringify({
      pid: process.pid,
      startedAt: Date.now() - 40_000,
    }), 'utf8');
    assert.equal(isAnyCrystallizerLockActive(tmp), false);

    // Live lock for current process -> true
    fs.writeFileSync(path.join(tmp, 'write-live456.lock'), JSON.stringify({
      pid: process.pid,
      sessionUid: 'agy:conv-1',
      projectKey: 'proj-shared',
      source: 'agy',
      startedAt: Date.now(),
    }), 'utf8');
    assert.equal(isAnyCrystallizerLockActive(tmp), true);

    // Scoped check: AntiGravity lock must NEVER trigger busy hourglass in idle Codex chat or Settings screen
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: '', source: 'codex', requireSession: true }), false);
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: 'codex:thread-1', source: 'codex', requireSession: true }), false);
    assert.equal(isAnyCrystallizerLockActive(tmp, { source: 'codex', projectKey: 'proj-shared' }), false);
    // Same AntiGravity session matches
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: 'agy:conv-1', source: 'agy', requireSession: true }), true);
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: 'agy:conv-2', source: 'agy', requireSession: true }), false);

    // Live Codex lock only activates for that exact Codex chat
    fs.writeFileSync(path.join(tmp, 'write-codex789.lock'), JSON.stringify({
      pid: process.pid,
      sessionUid: 'codex:thread-1',
      projectKey: 'proj-shared',
      source: 'codex',
      startedAt: Date.now(),
    }), 'utf8');
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: 'codex:thread-1', source: 'codex', requireSession: true }), true);
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: 'codex:thread-2', source: 'codex', requireSession: true }), false);
    assert.equal(isAnyCrystallizerLockActive(tmp, { sessionUid: '', source: 'codex', requireSession: true }), false);

    // Contract guard: every isAnyCrystallizerLockActive() call in codex_launcher.js and webui.js must pass requireSession: true
    for (const rel of ['../src/codex_launcher.js', '../src/webui.js']) {
      const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
      const calls = [...src.matchAll(/isAnyCrystallizerLockActive\(/g)];
      assert.ok(calls.length >= 1, `${rel} must call isAnyCrystallizerLockActive`);
      for (const m of calls) {
        const snippet = src.slice(m.index, m.index + 240);
        assert.match(snippet, /requireSession:\s*true/, `${rel} must scope isAnyCrystallizerLockActive with requireSession: true`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('uninstallCrossmemIntegrations --target codex removes ONLY Codex while preserving AntiGravity & Claude', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-uninstall-'));
  try {
    const agyMcp = path.join(tmp, 'agy', 'mcp_config.json');
    const codexHome = path.join(tmp, '.codex');
    const codexToml = path.join(codexHome, 'config.toml');
    const claudeDir = path.join(tmp, '.claude');
    const claudeMcp = path.join(tmp, '.claude.json');
    const claudeSettings = path.join(claudeDir, 'settings.json');
    fs.mkdirSync(path.dirname(agyMcp), { recursive: true });
    fs.mkdirSync(path.join(codexHome, 'skills', 'crossmem'), { recursive: true });
    fs.mkdirSync(path.join(claudeDir, 'skills', 'crossmem'), { recursive: true });

    fs.writeFileSync(agyMcp, JSON.stringify({ mcpServers: { crossmem: { command: 'node' }, other: { command: 'x' } } }), 'utf8');
    fs.writeFileSync(codexToml, '[model]\nname = "gpt-5"\n\n[mcp_servers.crossmem]\ncommand = "node"\nargs = ["x"]\n\n[mcp_servers.other]\ncommand = "y"\n', 'utf8');
    fs.writeFileSync(claudeMcp, JSON.stringify({ mcpServers: { crossmem: { command: 'node' } } }), 'utf8');
    fs.writeFileSync(claudeSettings, JSON.stringify({ hooks: {} }), 'utf8');

    const locations = {
      agy: { mcpConfig: agyMcp },
      codex: { home: codexHome, configToml: codexToml },
      claude: { configDir: claudeDir, desktopConfig: '', codeMcpConfig: claudeMcp, settingsJson: claudeSettings },
    };

    const res = uninstallCrossmemIntegrations({ targets: ['codex'], locations, homeDir: tmp });
    assert.equal(res.ok, true);
    assert.deepEqual(res.targets, ['codex']);
    assert.equal(res.removed.mcp.codex.removed, true);
    assert.equal(res.removed.mcp.antigravity, undefined);
    assert.equal(res.removed.mcp.claudeCode, undefined);

    // Codex entry removed, other Codex MCP preserved
    const nextToml = fs.readFileSync(codexToml, 'utf8');
    assert.equal(nextToml.includes('[mcp_servers.crossmem]'), false);
    assert.equal(nextToml.includes('[mcp_servers.other]'), true);
    assert.equal(fs.existsSync(path.join(codexHome, 'skills', 'crossmem')), false);

    // AntiGravity & Claude completely untouched!
    assert.ok(JSON.parse(fs.readFileSync(agyMcp, 'utf8')).mcpServers.crossmem);
    assert.ok(JSON.parse(fs.readFileSync(claudeMcp, 'utf8')).mcpServers.crossmem);
    assert.equal(fs.existsSync(path.join(claudeDir, 'skills', 'crossmem')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
