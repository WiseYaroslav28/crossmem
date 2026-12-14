import uiBundle from '../src/ui_bundle.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { CROSSMEM_STAR_MIN_AGE_MS, UI_LANGS, UI_STRINGS, renderBrowserI18nScript } from '../src/ui_i18n.js';
import { startWebUiServer } from '../src/webui.js';
import { buildWrappedStats, formatModelFamily, getModelRefRates, listWrappedChats } from '../src/wrapped.js';
import { IDE_IDS } from '../src/ide_registry.js';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTmpDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
}

test('3-day GitHub Star toast & Wrapped CTA have complete 12-language i18n and UI wiring', () => {
  assert.equal(CROSSMEM_STAR_MIN_AGE_MS, 72 * 60 * 60 * 1000);
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    assert.ok(dict, `Missing UI_STRINGS for ${lang.code}`);
    for (const k of ['starToastTitle', 'starToastBody', 'starCta', 'starAlready', 'starThanks', 'wrappedBtn', 'wrappedSub', 'wrappedOpening']) {
      assert.ok(typeof dict[k] === 'string' && dict[k].trim().length > 0, `Missing ${lang.code}.${k}`);
    }
  }
  const bundleJs = renderBrowserI18nScript();
  assert.ok(bundleJs.includes(`"starMinAgeMs":${CROSSMEM_STAR_MIN_AGE_MS}`));

  const unifiedSrc = uiBundle.unifiedSource();
  assert.ok(unifiedSrc.includes('renderStarPromptToast'), 'unified_ui.js must render 72h star toast');
  assert.ok(unifiedSrc.includes('dismissStarPrompt'), 'unified_ui.js must persist starPromptDone');
  assert.ok(unifiedSrc.includes('openWrappedPage'), 'unified_ui.js must expose Wrapped CTA');
  assert.ok(unifiedSrc.includes('starPromptDue'), 'unified_ui.js must emit starPromptDue to topbar hosts');

  const codexTopbarSrc = fs.readFileSync(new URL('../src/codex_topbar_runtime.js', import.meta.url), 'utf8');
  assert.ok(codexTopbarSrc.includes('cm-codex-star-toast'), 'codex_topbar_runtime.js must render floating 72h star toast');
  assert.ok(codexTopbarSrc.includes('syncStarToast'), 'codex_topbar_runtime.js must sync star toast with snapshot');
});

test('wrapped_ui.html inline script parses cleanly with multi-IDE controls and IDE Split slide', () => {
  const html = fs.readFileSync(new URL('../src/wrapped_ui.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="hud-ide"'), 'HUD must include IDE selector pill');
  assert.ok(html.includes('id="ide-popover"'), 'HUD must include IDE selector popover');
  assert.ok(html.includes("id === 'ideSplit'"), 'Must include IDE Split slide');
  const scriptMatches = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scriptMatches.length >= 1, 'Expected inline script block');
  for (const m of scriptMatches) {
    new vm.Script(m[1]);
  }
});

test('formatModelFamily & getModelRefRates support Gemini, OpenAI/Codex, and Claude cleanly', () => {
  assert.equal(formatModelFamily('gpt-6-astra'), 'GPT-6 Astra');
  assert.equal(formatModelFamily('gpt-5.3-codex-high'), 'GPT-5.3 Codex');
  assert.equal(formatModelFamily('claude-sonnet-4-5-20250929'), 'Claude Sonnet 4.5');
  assert.equal(formatModelFamily('gemini-4-hydrogen-low'), 'Gemini 4 Hydrogen');
  assert.ok(getModelRefRates('GPT-5.3 Codex').outPerM > 0);
  assert.ok(getModelRefRates('Claude Opus 4').inPerM >= 15);
  assert.ok(getModelRefRates('Gemini 4 Hydrogen').inPerM > 0);
});

test('Multi-IDE CrossMem Wrapped aggregates AGY + Codex + Claude with zero double-counting and IDE filtering', async () => {
  const tmp = makeTmpDir('crossmem-wrapped-multi-');
  const agyBrain = path.join(tmp, 'agy-brain');
  const codexHome = path.join(tmp, 'codex-home');
  const codexSess = path.join(codexHome, 'sessions', '2026', '12', '10');
  const claudeDir = path.join(tmp, 'claude-dir');
  const claudeProj = path.join(claudeDir, 'projects', 'shared-repo');
  const cacheFile = path.join(tmp, 'wrapped-cache-test.json');
  const dbPath = path.join(tmp, 'memory.db');

  fs.mkdirSync(path.join(agyBrain, '11111111-1111-4111-8111-111111111111', '.system_generated', 'logs'), { recursive: true });
  fs.mkdirSync(codexSess, { recursive: true });
  fs.mkdirSync(claudeProj, { recursive: true });

  // 1. AGY synthetic transcript
  const agyLog = path.join(agyBrain, '11111111-1111-4111-8111-111111111111', '.system_generated', 'logs', 'transcript.jsonl');
  fs.writeFileSync(agyLog, [
    JSON.stringify({
      type: 'USER_INPUT',
      source: 'USER_EXPLICIT',
      created_at: '2026-12-10T10:00:00.000Z',
      content: '<USER_REQUEST>Please optimize the SQLite search pipeline in src/search.js!</USER_REQUEST>',
    }),
    JSON.stringify({
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-10T10:02:00.000Z',
      model: 'gemini-4-hydrogen-low',
      input_tokens: 10000,
      cache_read_tokens: 40000,
      output_tokens: 2000,
      thinking: 'Analyzing query plan',
      tool_calls: [{ name: 'edit_file', args: { Path: '/repo/src/search.js' } }],
    }),
    JSON.stringify({
      type: 'CHECKPOINT',
      created_at: '2026-12-10T10:05:00.000Z',
    }),
  ].join('\n') + '\n', 'utf8');

  // 2. Codex synthetic transcript (tests cumulative total_token_usage + duplicate emission + inclusive cached_input_tokens!)
  const codexLog = path.join(codexSess, 'rollout-2026-12-10T15-00-00-22222222-2222-4222-8222-222222222222.jsonl');
  fs.writeFileSync(codexLog, [
    JSON.stringify({
      timestamp: '2026-12-10T15:00:00.000Z',
      type: 'session_meta',
      payload: { id: '22222222-2222-4222-8222-222222222222', cwd: '/work/MyUnifiedApp' },
    }),
    JSON.stringify({
      timestamp: '2026-12-10T15:00:01.000Z',
      type: 'turn_context',
      payload: { cwd: '/work/MyUnifiedApp', model: 'gpt-5.3-codex-high' },
    }),
    JSON.stringify({
      timestamp: '2026-12-10T15:00:02.000Z',
      type: 'response_item',
      payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'Developer boilerplate ignored' }] },
    }),
    JSON.stringify({
      timestamp: '2026-12-10T15:00:05.000Z',
      type: 'response_item',
      payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Thanks! Refactor src/app.ts to add retry logic.' }] },
    }),
    // Step 1: 100,000 total input (80,000 cached => 20,000 non-cached input!) + 1,000 output
    JSON.stringify({
      timestamp: '2026-12-10T15:02:00.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: { input_tokens: 100000, cached_input_tokens: 80000, output_tokens: 1000 },
          last_token_usage: { input_tokens: 100000, cached_input_tokens: 80000, output_tokens: 1000 },
        },
      },
    }),
    // Duplicate repeated emission with identical totals -> MUST be ignored!
    JSON.stringify({
      timestamp: '2026-12-10T15:02:01.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: { input_tokens: 100000, cached_input_tokens: 80000, output_tokens: 1000 },
          last_token_usage: { input_tokens: 100000, cached_input_tokens: 80000, output_tokens: 1000 },
        },
      },
    }),
    // Step 2: cumulative goes to 150,000 in (120,000 cached) + 1,500 out => delta = 50,000 in (40,000 cached => 10,000 non-cached) + 500 out
    JSON.stringify({
      timestamp: '2026-12-10T15:04:00.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: { input_tokens: 150000, cached_input_tokens: 120000, output_tokens: 1500 },
          last_token_usage: { input_tokens: 50000, cached_input_tokens: 40000, output_tokens: 500 },
        },
      },
    }),
    JSON.stringify({
      timestamp: '2026-12-10T15:04:10.000Z',
      type: 'response_item',
      payload: { type: 'custom_tool_call', name: 'apply_patch', input: 'Update File: src/app.ts' },
    }),
  ].join('\n') + '\n', 'utf8');

  // 3. Claude synthetic transcript (tests streaming duplicate message.id deduplication!)
  const claudeLog = path.join(claudeProj, '33333333-3333-4333-8333-333333333333.jsonl');
  fs.writeFileSync(claudeLog, [
    JSON.stringify({
      type: 'user',
      cwd: '/work/MyUnifiedApp',
      timestamp: '2026-12-10T19:00:00.000Z',
      message: { role: 'user', content: 'Review src/worker.py for race conditions please' },
    }),
    // Streaming chunk 1 (partial output_tokens: 200)
    JSON.stringify({
      type: 'assistant',
      cwd: '/work/MyUnifiedApp',
      timestamp: '2026-12-10T19:01:00.000Z',
      message: {
        id: 'msg_claude_001',
        model: 'claude-sonnet-4-5-20250929',
        usage: { input_tokens: 5000, cache_read_input_tokens: 15000, output_tokens: 200 },
        content: [{ type: 'thinking', thinking: 'Checking locks' }],
      },
    }),
    // Streaming final chunk with SAME message.id (final output_tokens: 800) -> MUST NOT double count!
    JSON.stringify({
      type: 'assistant',
      cwd: '/work/MyUnifiedApp',
      timestamp: '2026-12-10T19:02:00.000Z',
      message: {
        id: 'msg_claude_001',
        model: 'claude-sonnet-4-5-20250929',
        usage: { input_tokens: 5000, cache_read_input_tokens: 15000, output_tokens: 800 },
        content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/work/MyUnifiedApp/src/worker.py' } }],
      },
    }),
  ].join('\n') + '\n', 'utf8');

  const db = openDatabase(dbPath);
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.customPaths = {
    agyBrainDir: agyBrain,
    codexHome,
    claudeConfigDir: claudeDir,
  };

  try {
    upsertProject(db, { projectKey: 'proj-unified', label: 'MyUnifiedApp' });
    const iso = '2026-12-10T10:05:00.000Z';
    db.prepare(`
      INSERT INTO sessions(session_uid, source, native_id, project_key, title, cwd, file_path, turn_count, started_at, last_activity_at)
      VALUES ('agy:11111111-1111-4111-8111-111111111111', 'agy', '11111111-1111-4111-8111-111111111111', 'proj-unified', 'SQLite search optimization', '/work/MyUnifiedApp', ?, 2, ?, ?)
    `).run(agyLog, iso, iso);

    // 1. ALL 3 IDEs combined
    const allStats = await buildWrappedStats({
      db, cfg, cacheFile, year: 2026, period: 'year', sources: 'all', tzOffsetMin: 0, forceRefresh: true,
    });
    assert.equal(allStats.engine, 'crossmem');
    assert.equal(allStats.hasData, true);
    assert.equal(allStats.overview.totalChats, 3);
    assert.equal(allStats.overview.prompts, 3);
    assert.equal(allStats.ideSplit.length, 3, 'All 3 IDEs should appear in ideSplit');
    assert.deepEqual(allStats.sources.selected, IDE_IDS);
    assert.deepEqual(allStats.sources.available.map(({ id }) => id), IDE_IDS);
    assert.equal(allStats.projects.top[0].name, 'MyUnifiedApp');
    assert.deepEqual(allStats.projects.top[0].sources.sort(), ['agy', 'claude', 'codex']);

    // Verify exact summed tokens across all 3 IDEs:
    // AGY: in=10,000, cache=40,000, out=2,000
    // Codex: in=(20,000+10,000)=30,000, cache=(80,000+40,000)=120,000, out=(1,000+500)=1,500
    // Claude: in=5,000, cache=15,000, out=800 (deduplicated!)
    assert.equal(allStats.tokens.input, 45000);
    assert.equal(allStats.tokens.cacheRead, 175000);
    assert.equal(allStats.tokens.output, 4300);
    assert.equal(allStats.tokens.total, 224300);

    // 2. Codex ONLY filter
    const codexOnly = await buildWrappedStats({
      db, cfg, cacheFile, year: 2026, period: 'year', sources: 'codex', tzOffsetMin: 0,
    });
    assert.deepEqual(codexOnly.sources.selected, ['codex']);
    assert.equal(codexOnly.ideSplit.length, 1);
    assert.equal(codexOnly.ideSplit[0].id, 'codex');
    assert.equal(codexOnly.tokens.input, 30000);
    assert.equal(codexOnly.tokens.cacheRead, 120000);
    assert.equal(codexOnly.tokens.output, 1500);
    assert.equal(codexOnly.models.top[0].name, 'GPT-5.3 Codex');
    // Available sources STILL exposes all 3 IDEs so UI chips stay accurate!
    assert.equal(codexOnly.sources.available.find((x) => x.id === 'agy').chats, 1);
    assert.equal(codexOnly.sources.available.find((x) => x.id === 'claude').chats, 1);

    // 3. Subset AGY + Claude filter
    const agyClaude = await buildWrappedStats({
      db, cfg, cacheFile, year: 2026, period: 'year', sources: 'agy,claude', tzOffsetMin: 0,
    });
    assert.equal(agyClaude.ideSplit.length, 2);
    assert.equal(agyClaude.overview.totalChats, 2);
    assert.equal(agyClaude.tokens.input, 15000);
    assert.equal(agyClaude.tokens.output, 2800);

    // 4. listWrappedChats IDE filtering
    const codexChats = await listWrappedChats({ db, cacheFile, sources: 'codex' });
    assert.equal(codexChats.total, 1);
    assert.equal(codexChats.chats[0].source, 'codex');
    assert.ok(codexChats.chats[0].convId.startsWith('codex:'));

    // 5. HTTP routes on startWebUiServer
    const web = await startWebUiServer({ port: 0, disableCliBroker: true, db, dbPath, config: cfg, version: '1.8.0-test' });
    try {
      const ping = await fetch(`${web.url}/api/wrapped/ping`).then((r) => r.json());
      assert.equal(ping.ok, true);
      assert.equal(ping.engine, 'crossmem');
      const htmlRes = await fetch(`${web.url}/wrapped`);
      assert.equal(htmlRes.status, 200);
      const htmlBody = await htmlRes.text();
      assert.ok(htmlBody.includes('id="hud-ide"'));
      assert.ok(!htmlBody.includes('/*__WRAPPED_IDES__*/'));
      for (const id of IDE_IDS) assert.ok(htmlBody.includes(`"id":"${id}"`), id);
      for (const m of htmlBody.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(m[1]);
    } finally {
      await web.close();
    }
  } finally {
    db.close();
    cleanupTmpDir(tmp);
  }
});
