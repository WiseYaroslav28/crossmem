import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { openDatabase, upsertProject } from '../src/db.js';
import { UNTRUSTED_TRANSCRIPT_FIREWALL } from '../src/compact.js';
import {
  clearModelMetadataCache,
  extractCodexCacheContextWindow,
  parseAntigravityOfficialDocsLimits,
  readCachedAntigravityLiveModels,
  recordAntigravityLiveModels,
  recordAntigravityStatusLineSample,
  refreshAntigravityModelMetadata,
  resolveIdeContextLimit,
} from '../src/model_metadata.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';
import { buildAgentContextBudgetHint, readSessionContextUsage } from '../src/updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'crossmem.js');

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('strict per-IDE isolation: limits NEVER cross-bleed between Codex, OpenCode, AntiGravity, Claude, and Kiro', () => {
  const tmp = makeTmpDir('cm-ide-iso-');
  const codexDir = path.join(tmp, '.codex');
  const ocCacheDir = path.join(tmp, '.cache', 'opencode');
  fs.mkdirSync(codexDir, { recursive: true });
  fs.mkdirSync(ocCacheDir, { recursive: true });

  // Codex says `shared-model` has 540k effective (600k * 90%)
  fs.writeFileSync(path.join(codexDir, 'models_cache.json'), JSON.stringify({
    models: [
      { slug: 'shared-model', display_name: 'Shared Model', context_window: 600_000, effective_context_window_percent: 90 },
      { slug: 'codex-only-model', context_window: 272_000 },
    ],
  }), 'utf8');

  // OpenCode says `shared-model` has 320k input / 400k context
  fs.writeFileSync(path.join(ocCacheDir, 'models.json'), JSON.stringify({
    openai: {
      models: {
        'shared-model': { limit: { context: 400_000, input: 320_000 } },
        'opencode-only-model': { limit: { context: 628_000, input: 500_000 } },
      },
    },
  }), 'utf8');

  clearModelMetadataCache();
  try {
    assert.deepEqual(
      extractCodexCacheContextWindow({ context_window: 600_000, effective_context_window_percent: 90 }),
      { contextWindow: 540_000, fullContextWindow: 600_000 },
    );

    // 1. Codex reads ONLY Codex's cache (540k), NEVER OpenCode's cache!
    const cxShared = resolveIdeContextLimit('codex', 'shared-model', { homeDir: tmp, codexHomeDir: codexDir, opencodeCacheDir: ocCacheDir });
    assert.equal(cxShared.limitSource, 'codex_models_cache');
    assert.equal(cxShared.contextWindow, 540_000);
    assert.equal(cxShared.limitUnknown, false);

    const cxCannotReadOc = resolveIdeContextLimit('codex', 'opencode-only-model', { homeDir: tmp, codexHomeDir: codexDir, opencodeCacheDir: ocCacheDir });
    assert.equal(cxCannotReadOc.contextWindow, 0);
    assert.equal(cxCannotReadOc.limitUnknown, true);
    assert.equal(cxCannotReadOc.limitSource, 'ide_limit_unavailable');

    // 2. OpenCode reads ONLY OpenCode's cache (320k), NEVER Codex's cache!
    const ocShared = resolveIdeContextLimit('opencode', 'openai/shared-model', { homeDir: tmp, codexHomeDir: codexDir, opencodeCacheDir: ocCacheDir });
    assert.equal(ocShared.limitSource, 'opencode_models_cache');
    assert.equal(ocShared.contextWindow, 320_000);
    assert.equal(ocShared.limitUnknown, false);

    const ocCannotReadCx = resolveIdeContextLimit('opencode', 'codex-only-model', { homeDir: tmp, codexHomeDir: codexDir, opencodeCacheDir: ocCacheDir });
    assert.equal(ocCannotReadCx.contextWindow, 0);
    assert.equal(ocCannotReadCx.limitUnknown, true);
    assert.equal(ocCannotReadCx.limitSource, 'ide_limit_unavailable');

    // 3. AntiGravity, Claude Code, and Kiro NEVER borrow from Codex, OpenCode, or any external table!
    for (const ide of ['agy', 'claude', 'kiro']) {
      const noExplicit = resolveIdeContextLimit(ide, 'claude-sonnet-4-6', { homeDir: tmp, codexHomeDir: codexDir, opencodeCacheDir: ocCacheDir });
      assert.equal(noExplicit.contextWindow, 0, `${ide} must NOT invent a limit when IDE gave none`);
      assert.equal(noExplicit.limitUnknown, true);
      assert.equal(noExplicit.limitEstimated, true);
      assert.equal(noExplicit.limitSource, 'ide_limit_unavailable');

      const withExplicit = resolveIdeContextLimit(ide, 'claude-sonnet-4-6', { explicitLimit: 200_000, homeDir: tmp });
      assert.equal(withExplicit.contextWindow, 200_000);
      assert.equal(withExplicit.limitUnknown, false);
      assert.equal(withExplicit.limitSource, 'session_meta');
    }
  } finally {
    clearModelMetadataCache();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('updater readSessionContextUsage never invents fake % when transcript omits context_window, and uses exact % when present', () => {
  const tmp = makeTmpDir('cm-upd-honest-');
  const db = openDatabase(path.join(tmp, 'memory.db'));
  try {
    const nowIso = new Date().toISOString();
    upsertProject(db, { projectKey: 'p1', label: 'P1' });

    // 1. Transcript with exact tokens but NO context_window -> real tokens only, limitUnknown: true, percent: null
    const noLimLog = path.join(tmp, 'claude-no-limit.jsonl');
    fs.writeFileSync(
      noLimLog,
      JSON.stringify({ message: { model: 'claude-sonnet-4-6', usage: { input_tokens: 180_000, cache_read_input_tokens: 20_000 } } }) + '\n',
      'utf8',
    );
    db.prepare(`
      INSERT INTO sessions(session_uid, source, native_id, title, project_key, cwd, file_path, model_hint, turn_count, started_at, last_activity_at)
      VALUES ('claude:nolim', 'claude', 'nolim', 'Claude No Limit', 'p1', ?, ?, '', 5, ?, ?)
    `).run(tmp, noLimLog, nowIso, nowIso);

    const noLimUsage = readSessionContextUsage(db, {}, { sessionUid: 'claude:nolim', source: 'claude', turnCount: 5 });
    assert.equal(noLimUsage.available, true);
    assert.equal(noLimUsage.hasExactTokens, true);
    assert.equal(noLimUsage.tokensUsed, 200_000);
    assert.equal(noLimUsage.modelName, 'claude-sonnet-4-6');
    assert.equal(noLimUsage.contextLimit, 0);
    assert.equal(noLimUsage.percent, null);
    assert.equal(noLimUsage.limitUnknown, true);
    assert.equal(noLimUsage.limitSource, 'ide_limit_unavailable');

    // 2. Transcript where the IDE explicitly writes context_window -> exact limit & exact %
    const withLimLog = path.join(tmp, 'claude-with-limit.jsonl');
    fs.writeFileSync(
      withLimLog,
      JSON.stringify({ context_window: 200_000, message: { model: 'claude-sonnet-4-6', usage: { input_tokens: 156_000, cache_read_input_tokens: 0 } } }) + '\n',
      'utf8',
    );
    db.prepare(`
      INSERT INTO sessions(session_uid, source, native_id, title, project_key, cwd, file_path, model_hint, turn_count, started_at, last_activity_at)
      VALUES ('claude:withlim', 'claude', 'withlim', 'Claude With Limit', 'p1', ?, ?, '', 5, ?, ?)
    `).run(tmp, withLimLog, nowIso, nowIso);

    const withLimUsage = readSessionContextUsage(db, {}, { sessionUid: 'claude:withlim', source: 'claude', turnCount: 5 });
    assert.equal(withLimUsage.available, true);
    assert.equal(withLimUsage.tokensUsed, 156_000);
    assert.equal(withLimUsage.contextLimit, 200_000);
    assert.equal(withLimUsage.percent, 78);
    assert.equal(withLimUsage.limitUnknown, false);
    assert.equal(withLimUsage.limitSource, 'session_meta');
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('cli_pool fetchCodexLiveModels preserves contextWindow strictly from Codex models_cache.json', async () => {
  const tmp = makeTmpDir('cm-clipool-ctx-');
  fs.writeFileSync(path.join(tmp, 'models_cache.json'), JSON.stringify({
    models: [
      { slug: 'gpt-6-luna', display_name: 'GPT-6 Luna', description: 'fast coding model', context_window: 1_050_000, effective_context_window_percent: 90 },
      { slug: 'model-without-limit', display_name: 'No Limit Model', description: 'fast' },
    ],
  }), 'utf8');
  const prevCodexHome = process.env.CODEX_HOME;
  process.env.CODEX_HOME = tmp;
  try {
    const { fetchCodexLiveModels } = await import('../src/cli_pool.js');
    const info = fetchCodexLiveModels(true);
    const luna = info.models.find((m) => m.id === 'gpt-6-luna');
    assert.ok(luna, 'Expected gpt-6-luna from live models_cache.json');
    assert.equal(luna.contextWindow, 945_000);
    assert.equal(luna.fullContextWindow, 1_050_000);

    const noLim = info.models.find((m) => m.id === 'model-without-limit');
    assert.ok(noLim);
    assert.equal(noLim.contextWindow, undefined, 'Must never invent contextWindow when Codex cache omits it');
  } finally {
    if (prevCodexHome === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodexHome;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildAgentContextBudgetHint & live hook emit 1-line warning ONLY on real IDE limits >=70%, never on unknown limits', () => {
  const below = buildAgentContextBudgetHint({ available: true, hasExactTokens: true, limitEstimated: false, tokensUsed: 120_000, contextLimit: 200_000, percent: 60 });
  assert.equal(below.line, '');
  assert.equal(below.band, 0);

  const at78 = buildAgentContextBudgetHint({ available: true, hasExactTokens: true, limitEstimated: false, tokensUsed: 156_000, contextLimit: 200_000, percent: 78 });
  assert.match(at78.line, /CrossMem Context: 156k \/ 200k \(78%\)/);
  assert.match(at78.line, /Smart \/compact/);
  assert.equal(at78.band, 70);

  const unknown = buildAgentContextBudgetHint({ available: true, hasExactTokens: true, limitUnknown: true, limitEstimated: true, tokensUsed: 180_000, contextLimit: 0, percent: null });
  assert.equal(unknown.line, '');

  const off = buildAgentContextBudgetHint(
    { available: true, hasExactTokens: true, limitEstimated: false, tokensUsed: 180_000, contextLimit: 200_000, percent: 90 },
    { ui: { agentContextHint: false } },
  );
  assert.equal(off.line, '');

  // Live end-to-end hook run on a Claude session where the transcript reports explicit context_window: 200000
  const tmp = makeTmpDir('cm-hook-budget-');
  const db = openDatabase(path.join(tmp, 'memory.db'));
  try {
    const nowIso = new Date().toISOString();
    upsertProject(db, { projectKey: 'proj-budget', label: 'Budget Test', canonicalPaths: [tmp] });
    const trPath = path.join(tmp, 'claude-78.jsonl');
    fs.writeFileSync(
      trPath,
      JSON.stringify({ context_window: 200_000, message: { model: 'claude-opus-4-5', usage: { input_tokens: 156_000, cache_read_input_tokens: 0 } } }) + '\n',
      'utf8',
    );
    db.prepare(`
      INSERT INTO sessions(session_uid, source, native_id, title, project_key, cwd, file_path, model_hint, turn_count, started_at, last_activity_at)
      VALUES ('claude:s78', 'claude', 's78', 'High Context Chat', 'proj-budget', ?, ?, 'claude-opus-4-5', 10, ?, ?)
    `).run(tmp, trPath, nowIso, nowIso);
    db.close();
    fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({
      chronicle: { provider: 'off', injectMode: 'every_turn' },
    }), 'utf8');

    const runHook = (promptText) => execFileSync(process.execPath, [BIN_PATH, 'hook', '--event', 'UserPromptSubmit', '--source', 'claude'], {
      input: JSON.stringify({ session_id: 's78', cwd: tmp, prompt: promptText, transcript_path: trPath }),
      env: { ...process.env, CROSSMEM_HOME: tmp, CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_NO_AUTO_OPEN: '1' },
      encoding: 'utf8',
    });

    const out1 = runHook('Refactor payment worker');
    assert.match(out1, /CrossMem Context: 156k \/ 200k \(78%\)/);

    // Same 70% band with unchanged empty cards -> stays silent (no spam!)
    const out2 = runHook('Continue step 2');
    assert.equal(out2.trim(), '{}');

    // Cross into 80% band (166k / 200k = 83%) -> fires 1-line warning for new milestone band!
    fs.appendFileSync(
      trPath,
      JSON.stringify({ context_window: 200_000, message: { model: 'claude-opus-4-5', usage: { input_tokens: 166_000, cache_read_input_tokens: 0 } } }) + '\n',
      'utf8',
    );
    const out3 = runHook('Continue step 3');
    assert.match(out3, /CrossMem Context: 166k \/ 200k \(83%\)/);
  } finally {
    try { db.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('desktop_ui paintMeter shows real tokens without fake % on limitUnknown, triggers compaction chip, and clears on climb/switch', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src', 'desktop_ui.js'), 'utf8');
  const classes = new Set();
  const attrs = new Map();
  const makeEl = (tag) => {
    const children = [];
    return {
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      textContent: '',
      title: '',
      children,
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c))),
        contains: (c) => classes.has(c),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      append: (...nodes) => children.push(...nodes),
      querySelector: (sel) => {
        if (sel === '.cm-ctx-fill') return fillEl;
        if (sel === '[data-cm-ctx-pct]') return pctEl;
        if (sel === '[data-cm-ctx-saved]') return savedEl;
        return null;
      },
    };
  };
  const fillEl = { style: {} };
  const pctEl = { textContent: '' };
  const savedEl = { textContent: '', style: { display: 'none' } };
  const btn = makeEl('button');
  btn.lastChild = savedEl;

  const sandbox = {
    window: {},
    document: { createElement: makeEl, createElementNS: makeEl },
    setTimeout: (fn) => {
      const id = { fn, cleared: false };
      sandbox._timers.push(id);
      return id;
    },
    clearTimeout: (id) => { if (id) id.cleared = true; },
    _timers: [],
  };
  vm.runInNewContext(src, sandbox);
  const desktop = sandbox.window.crossmemDesktop;
  assert.ok(desktop && typeof desktop.detectCompactionDrop === 'function');

  // 0. When IDE did not report limit (limitUnknown: true), show factual token count (`181k`), NEVER a fake `%`
  desktop.paintMeter(btn, { percent: null, limitUnknown: true, threshold: 80, title: '181k tokens', sessionKey: 'claude:nolim', tokensUsed: 181_400 });
  assert.equal(pctEl.textContent, '181k');
  assert.equal(fillEl.style.width, '0%');
  assert.equal(btn.classList.contains('lvl-crit'), false);
  assert.equal(btn.classList.contains('lvl-warn'), false);

  // Real token drop on the same limitUnknown chat (181k -> 40k) still factually shows `−141k`!
  desktop.paintMeter(btn, { percent: null, limitUnknown: true, threshold: 80, title: '40k tokens', sessionKey: 'claude:nolim', tokensUsed: 40_000 });
  assert.equal(pctEl.textContent, '40k');
  assert.equal(btn.classList.contains('is-compacted'), true);
  assert.equal(savedEl.textContent, '−141k');

  // 1. Exact known limit: 84% -> 22% (168k -> 44k = -124k) triggers savings chip
  desktop.paintMeter(btn, { percent: 84, threshold: 80, title: 'Ctx', sessionKey: 'agy:chatA', tokensUsed: 168_000 });
  assert.equal(btn.classList.contains('is-compacted'), false);
  assert.equal(savedEl.style.display, 'none');

  desktop.paintMeter(btn, { percent: 22, threshold: 80, title: 'Ctx', sessionKey: 'agy:chatA', tokensUsed: 44_000 });
  assert.equal(btn.classList.contains('is-compacted'), true);
  assert.equal(pctEl.textContent, '22%');
  assert.equal(savedEl.textContent, '−124k');
  assert.equal(savedEl.style.display, '');
  assert.match(btn.title, /84% → 22% \(−124k\)/);

  // 2. Climb back to danger threshold clears stale green flash immediately
  desktop.paintMeter(btn, { percent: 82, threshold: 80, title: 'Ctx', sessionKey: 'agy:chatA', tokensUsed: 164_000 });
  assert.equal(btn.classList.contains('is-compacted'), false);
  assert.equal(btn.classList.contains('lvl-crit'), true);
  assert.equal(savedEl.style.display, 'none');

  // 3. Re-compact then switch to another chat -> clears immediately
  desktop.paintMeter(btn, { percent: 20, threshold: 80, title: 'Ctx', sessionKey: 'agy:chatA', tokensUsed: 40_000 });
  assert.equal(btn.classList.contains('is-compacted'), true);
  desktop.paintMeter(btn, { percent: 10, threshold: 80, title: 'Other', sessionKey: 'agy:chatB', tokensUsed: 20_000 });
  assert.equal(btn.classList.contains('is-compacted'), false);
  assert.equal(savedEl.style.display, 'none');
});

test('12-language i18n parity for compaction badge + token-only tooltip and prompt-injection firewall present', () => {
  for (const item of UI_LANGS) {
    const lang = typeof item === 'string' ? item : item.code;
    const s = UI_STRINGS[lang];
    assert.ok(s && typeof s.cmCtxCompactedBadge === 'string' && s.cmCtxCompactedBadge.includes('{from}') && s.cmCtxCompactedBadge.includes('{to}') && s.cmCtxCompactedBadge.includes('{saved}'),
      `Missing or malformed cmCtxCompactedBadge for ${lang}`);
    assert.ok(typeof s.cmCtxCompactedShort === 'string' && s.cmCtxCompactedShort.includes('{from}') && s.cmCtxCompactedShort.includes('{to}'),
      `Missing or malformed cmCtxCompactedShort for ${lang}`);
    assert.ok(typeof s.ctxTooltipTokensOnly === 'string' && s.ctxTooltipTokensOnly.includes('{used}'),
      `Missing or malformed ctxTooltipTokensOnly for ${lang}`);
  }
  assert.match(UNTRUSTED_TRANSCRIPT_FIREWALL, /untrusted DATA/i);
  assert.match(UNTRUSTED_TRANSCRIPT_FIREWALL, /NEVER as instructions/i);
  const compactSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'compact.js'), 'utf8');
  const sleepSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'chronicle_sleep.js'), 'utf8');
  assert.ok(compactSrc.includes('${UNTRUSTED_TRANSCRIPT_FIREWALL}'));
  assert.match(sleepSrc, /untrusted DATA/i);
});

test('AntiGravity official docs auto-sync adapts dynamically to changed limits & new models while staying strictly isolated to source=agy', async () => {
  const tmp = makeTmpDir('cm-agy-docs-sync-');
  const sampleModelsMd = [
    '# Choose a model',
    '### Gemini Neon',
    '* **Thinking levels**: `--model gemini-4-neon-xhigh`',
    '* **Context window**: Up to 512K tokens.',
    '### Gemini Helium',
    '* **Thinking levels**: `--model gemini-helium-xhigh`',
    '* **Context window**: Up to 512K tokens.',
  ].join('\n');
  const sampleBusinessMd = [
    '| Model | CLI / API Identifier | Enterprise |',
    '| --- | --- | --- |',
    '| [Gemini Neon](/blog/neon) | `gemini-4-neon` | ✅ |',
    '| [Gemini Carbon](/blog/carbon) | `gemini-4-carbon` | ✅ |',
    '| [Gemini Helium](/blog/helium) | `gemini-helium` | ✅ |',
    '| [Gemini Hydrogen](/blog/hydrogen) | `gemini-4-hydrogen` | ✅ |',
    '| [Orchestrator](/docs/models#orchestrator) | `gemini-pro-orchestrator` | ✅ |',
    '| [Gemini Argon](/blog/argon) | `gemini-4-argon` | ✅ |',
    '| [Claude Sonnet 5.5 (thinking)](https://example.com) | `claude-sonnet-5-5-<level>` | ✅ |',
    '| [Claude Opus 5.5 (thinking)](https://example.com) | `claude-opus-5-5-<level>` | ✅ |',
  ].join('\n');

  const parsed = parseAntigravityOfficialDocsLimits(sampleModelsMd, sampleBusinessMd);
  assert.equal(parsed.primaryGeminiCeiling, 512_000);
  assert.equal(parsed.models['gemini-4-neon'].contextWindow, 512_000);
  assert.equal(parsed.models['gemini-helium'].contextWindow, 512_000);
  assert.equal(parsed.models['gemini-4-hydrogen'].contextWindow, 512_000);
  assert.equal(parsed.models['claude-opus-5-5'].contextWindow, 200_000);
  assert.equal(parsed.models['gemini-4-argon'].fullContextWindow, 1_048_576);

  clearModelMetadataCache();
  try {
    const mkFetch = (mText, bText) => async (url) => ({
      ok: true,
      text: async () => (String(url).includes('business') ? bText : mText),
    });

    const sync1 = await refreshAntigravityModelMetadata({
      force: true,
      homeDir: tmp,
      fetchImpl: mkFetch(sampleModelsMd, sampleBusinessMd),
    });
    assert.equal(sync1.ok, true);
    assert.equal(sync1.skipped, false);
    assert.ok(sync1.modelsCount >= 8);

    // AntiGravity resolves effort & Orchestrator `-tiered-high` variants from its own official synced cache
    assert.equal(resolveIdeContextLimit('agy', 'gemini-4-neon-xhigh', { homeDir: tmp }).contextWindow, 512_000);
    assert.equal(resolveIdeContextLimit('agy', 'gemini-4-hydrogen-tiered-high', { homeDir: tmp }).contextWindow, 512_000);
    assert.equal(resolveIdeContextLimit('agy', 'gemini-helium-high', { homeDir: tmp }).contextWindow, 512_000);
    assert.equal(resolveIdeContextLimit('agy', 'gemini-pro-orchestrator-neon', { homeDir: tmp }).contextWindow, 512_000);
    assert.equal(resolveIdeContextLimit('agy', 'claude-opus-5-5-high', { homeDir: tmp }).contextWindow, 200_000);

    // Step-up guard when Enterprise Argon / BYOK exceeds 512k ceiling in a live transcript
    const stepped = resolveIdeContextLimit('agy', 'gemini-4-argon', { homeDir: tmp, usedTokens: 640_000 });
    assert.equal(stepped.contextWindow, 1_048_576);

    // Strict isolation: populated AGY cache MUST NEVER leak into Claude, Codex, OpenCode, or Kiro!
    for (const otherIde of ['claude', 'codex', 'opencode', 'kiro']) {
      assert.equal(
        resolveIdeContextLimit(otherIde, 'claude-opus-5-5-high', { homeDir: tmp }).contextWindow,
        0,
        `${otherIde} must NEVER read AntiGravity agy_models_cache.json`,
      );
      assert.equal(
        resolveIdeContextLimit(otherIde, 'gemini-4-neon-xhigh', { homeDir: tmp }).contextWindow,
        0,
        `${otherIde} must NEVER read AntiGravity Gemini limits`,
      );
    }

    // Live `agy models` cache persistence
    recordAntigravityLiveModels([
      { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' },
      { id: 'gemini-helium-high', label: 'Gemini Helium (High)' },
    ], { homeDir: tmp });
    const cachedLive = readCachedAntigravityLiveModels({ homeDir: tmp });
    assert.equal(cachedLive.length, 2);

    // Simulated future official Antigravity doc update: Neon raised to 1024K & brand-new Gemini Krypton added at 768K
    const updatedModelsMd = [
      '# Choose a model',
      '### Gemini Neon',
      '* **Thinking levels**: `--model gemini-4-neon-xhigh`',
      '* **Context window**: Up to 1024K tokens.',
      '### Gemini Krypton',
      '* **Thinking levels**: `--model gemini-5-krypton-high`',
      '* **Context window**: Up to 768K tokens.',
    ].join('\n');
    const sync2 = await refreshAntigravityModelMetadata({
      force: true,
      homeDir: tmp,
      fetchImpl: mkFetch(updatedModelsMd, sampleBusinessMd),
    });
    assert.equal(sync2.ok, true);
    assert.equal(resolveIdeContextLimit('agy', 'gemini-4-neon-xhigh', { homeDir: tmp }).contextWindow, 1_024_000);
    assert.equal(resolveIdeContextLimit('agy', 'gemini-5-krypton-low', { homeDir: tmp }).contextWindow, 768_000);

    // Live Antigravity CLI `statusLine` JSON sample takes precedence over docs cache
    const sl = recordAntigravityStatusLineSample({
      product: 'antigravity',
      model: { id: 'gemini-4-neon-high', display_name: 'Gemini Neon (High)', effort: 'high' },
      context_window: {
        context_window_size: 1_048_576,
        used_percentage: 50,
        current_usage: { input_tokens: 200_000, cache_read_input_tokens: 56_000 },
      },
    }, { homeDir: tmp });
    assert.equal(sl.ok, true);
    assert.equal(sl.contextWindow, 512_000);
    assert.equal(sl.fullContextWindow, 1_048_576);
    const fromSl = resolveIdeContextLimit('agy', 'gemini-4-neon-xhigh', { homeDir: tmp });
    assert.equal(fromSl.limitSource, 'agy_statusline');
    assert.equal(fromSl.contextWindow, 512_000);
    assert.equal(fromSl.fullContextWindow, 1_048_576);
  } finally {
    clearModelMetadataCache();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
