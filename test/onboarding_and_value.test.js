import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';
import uiBundle from '../src/ui_bundle.cjs';
import { DEFAULT_CONFIG, loadConfig, patchIdeProfile, resolveEffectiveConfig } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { scanProjectHistoryForSync } from '../src/history_sync.js';
import { computeOnboardingState, manageGeminiKey, saveUiProfile } from '../src/profile_api.js';
import { evaluateStarPromptEligibility, isGlobalStarPromptDone, readUsageValueStats, recordUsageEvent } from '../src/usage_value.js';
import { abortVectorInstall, getVectorStatus, maybeAutoBootstrapDefaultOnnxVectors, normalizeVectorProfile, VECTOR_PROFILES } from '../src/vectors.js';
import { renderBrowserI18nScript, UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('EmbeddingGemma 2 (gemma-2) and BGE-M3 (bge-m3) replace obsolete e5-small/gemma-300m and respect test/opt-out guards', async () => {
  assert.equal(DEFAULT_CONFIG.search.vectorModel, 'gemma-2');
  assert.deepEqual(Object.keys(VECTOR_PROFILES), ['gemma-2', 'bge-m3']);
  assert.equal('e5-small' in VECTOR_PROFILES, false);
  assert.equal('gemma-300m' in VECTOR_PROFILES, false);
  assert.equal(normalizeVectorProfile('e5-small'), 'gemma-2');
  assert.equal(normalizeVectorProfile('gemma-300m'), 'gemma-2');
  assert.equal(normalizeVectorProfile('bge-m3'), 'bge-m3');

  const tmp = makeTmpDir('cm-onnx-default-');
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = tmp;
  const dbPath = path.join(tmp, 'memory.db');
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ schemaVersion: 1, search: { vectorModel: 'e5-small', vectorEnabled: true } }));
  const migratedCfg = loadConfig();
  assert.equal(migratedCfg.search.vectorModel, 'gemma-2', 'Legacy e5-small in config.json must normalize to gemma-2');
  const db = openDatabase(dbPath);
  try {
    const st = getVectorStatus({ vectorsDbPath: path.join(tmp, 'vectors.db'), runtimeDir: path.join(tmp, 'rt') });
    assert.equal(st.modelProfile, 'gemma-2');
    assert.equal(st.activeModelKey, 'gemma-2');
    // Under node:test (NODE_TEST_CONTEXT), auto-bootstrap safely skips background network downloads
    const skippedTest = await maybeAutoBootstrapDefaultOnnxVectors(db);
    assert.equal(skippedTest.ok, false);
    assert.equal(skippedTest.skipped, 'test_or_ci');

    const optedOut = await maybeAutoBootstrapDefaultOnnxVectors(db, { ui: { vectorAutoBootstrapOff: true } }, { force: true });
    assert.equal(optedOut.ok, false);
    assert.equal(optedOut.skipped, 'user_opted_out');

    const abortRes = abortVectorInstall();
    assert.equal(abortRes.ok, true);
  } finally {
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    try { db.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('All 29 onboarding, readiness, Golden Standard wizard & dual-repo star receipt keys exist in 12 languages with clean RU typography', () => {
  const keys = [
    'setupShortBadge', 'welcomeTitle', 'welcomeBody', 'welcomeStartBtn',
    'rdTitle', 'rdVecReady', 'rdVecLoading', 'rdVecOff',
    'rdAiReady', 'rdAiMissing', 'rdIdeReady', 'rdCodexTrust',
    'rdAgyPanelMissing', 'rdAgyPanelBtn', 'rdAgyPanelDone', 'rdPauseBtn', 'rdEnableVecBtn',
    'wizGoldTitle', 'wizGoldSub', 'wizGetKeyBtn', 'wizUseEnvKeyBtn', 'wizCodexOpenPermBtn', 'wizCodexShortcutTip',
    'starReceiptIntro', 'starReceiptSearches', 'starReceiptAgents', 'starReceiptMemory', 'starReceiptDualHint', 'starBothBtn',
  ];
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    assert.ok(dict, `Missing locale ${lang.code}`);
    for (const k of keys) {
      assert.ok(typeof dict[k] === 'string' && dict[k].trim().length > 0, `Missing ${lang.code}.${k}`);
      if (lang.code === 'ru') {
        assert.ok(!dict[k].includes('—') && !dict[k].includes('–'), `Russian key ${k} must not contain em/en dashes: ${dict[k]}`);
      }
    }
  }
});

test('Usage-driven dual-repo star prompt: blocks idle/unconfigured users, fast-tracks Day-2 power users, and paces regular users across Days 3-5', () => {
  const tmp = makeTmpDir('cm-usage-value-');
  const db = openDatabase(path.join(tmp, 'memory.db'));
  try {
    const baseNow = Date.UTC(2026, 11, 14, 18, 0, 0);
    const tenDaysAgo = baseNow - 10 * 24 * 3600_000;

    // 1. Unconfigured & zero usage even after 10 days -> NEVER prompt!
    const res0 = evaluateStarPromptEligibility({
      stats: readUsageValueStats(db),
      uiPrefs: { firstSeenAt: tenDaysAgo },
      hasAiProvider: false,
      vectorEnabled: false,
      wizardCompleted: false,
      agyFeaturesInstalled: true,
      hostSource: 'agy',
      now: baseNow,
    });
    assert.equal(res0.due, false);
    assert.equal(res0.triggerReason, 'unconfigured');

    // 2. Configured user with very rare usage (2 searches total after 6 days) -> NOT due yet!
    const sixDaysAgo = baseNow - 6 * 24 * 3600_000;
    recordUsageEvent(db, 'search', { elapsedMs: 24, now: baseNow - 5 * 24 * 3600_000 });
    recordUsageEvent(db, 'search', { elapsedMs: 32, now: baseNow - 2 * 24 * 3600_000 });
    const resLight = evaluateStarPromptEligibility({
      stats: readUsageValueStats(db),
      uiPrefs: { firstSeenAt: sixDaysAgo },
      hasAiProvider: true,
      vectorEnabled: true,
      wizardCompleted: true,
      agyFeaturesInstalled: true,
      hostSource: 'agy',
      now: baseNow,
    });
    assert.equal(resLight.due, false);
    assert.equal(resLight.triggerReason, 'awaiting_usage');

    // 3. Heavy power user on Day 2 (20.5h after install, 2 active calendar days, active searches + agent skill calls + hooks + cards) -> FAST-TRACKED!
    const dbPower = openDatabase(path.join(tmp, 'power.db'));
    try {
      const day1 = Date.UTC(2026, 11, 13, 21, 0, 0);
      const day2 = Date.UTC(2026, 11, 14, 17, 30, 0); // 20.5h elapsed across 2 UTC days

      for (let i = 0; i < 6; i++) recordUsageEvent(dbPower, 'search', { elapsedMs: 26, now: day1 + i * 1000 });
      for (let i = 0; i < 5; i++) recordUsageEvent(dbPower, 'agent_mcp', { now: day1 + 10_000 + i * 1000 });
      for (let i = 0; i < 4; i++) recordUsageEvent(dbPower, 'hook_inject', { now: day2 - 3600_000 + i * 1000 });
      for (let i = 0; i < 3; i++) recordUsageEvent(dbPower, 'card', { count: 2, now: day2 - 1800_000 + i * 1000 });
      recordUsageEvent(dbPower, 'compaction', { now: day2 - 600_000 });

      const stats = readUsageValueStats(dbPower);
      assert.equal(stats.searchCount, 6);
      assert.equal(stats.avgSearchMs, 26);
      assert.equal(stats.agentMcpCalls, 5);
      assert.equal(stats.hookInjections, 4);
      assert.equal(stats.cardsUpdated, 6);
      assert.equal(stats.compactions, 1);
      assert.equal(stats.activeDays.length, 2);

      const resPower = evaluateStarPromptEligibility({
        stats,
        uiPrefs: { firstSeenAt: day1 },
        hasAiProvider: true,
        vectorEnabled: true,
        wizardCompleted: true,
        agyFeaturesInstalled: true,
        hostSource: 'agy',
        now: day2,
      });
      assert.equal(resPower.due, true);
      assert.equal(resPower.triggerReason, 'power_user_day2');
      assert.equal(resPower.bothRepos, true);
      assert.equal(resPower.repos.length, 2);
      assert.equal(resPower.receipt.searchCount, 6);
      assert.equal(resPower.receipt.avgSearchMs, 26);
      assert.equal(resPower.receipt.agentMcpCalls, 5);

      // Once starPromptDone is set, never prompts again
      const resDismissed = evaluateStarPromptEligibility({
        stats,
        uiPrefs: { firstSeenAt: day1, starPromptDone: true },
        hasAiProvider: true,
        vectorEnabled: true,
        wizardCompleted: true,
        agyFeaturesInstalled: true,
        hostSource: 'agy',
        now: day2,
      });
      assert.equal(resDismissed.due, false);
      assert.equal(resDismissed.triggerReason, 'already_done');
    } finally {
      try { dbPower.close(); } catch {}
    }

    // 4. Regular steady user reaches critical mass on Day 5+ (score >= 16, >= 5 events)
    for (let i = 0; i < 4; i++) recordUsageEvent(db, 'agent_mcp', { now: baseNow - 3600_000 });
    recordUsageEvent(db, 'card', { count: 3, now: baseNow - 1800_000 });
    const resDay5 = evaluateStarPromptEligibility({
      stats: readUsageValueStats(db),
      uiPrefs: { firstSeenAt: sixDaysAgo },
      hasAiProvider: true,
      vectorEnabled: true,
      wizardCompleted: true,
      hostSource: 'codex',
      now: baseNow,
    });
    assert.equal(resDay5.due, true);
    assert.equal(resDay5.bothRepos, false, 'Non-AntiGravity IDEs must offer ONLY CrossMem');
    assert.equal(resDay5.repos.length, 1);
    assert.equal(resDay5.repos[0].id, 'crossmem');

    // 5. Global Cross-IDE deduplication: reacting once in Codex silences AntiGravity, Claude, OpenCode, and Kiro forever
    const prevHome = process.env.CROSSMEM_HOME;
    process.env.CROSSMEM_HOME = tmp;
    try {
      saveUiProfile({ starPromptDone: true }, 'codex');
      const syncedCfg = loadConfig();
      assert.equal(isGlobalStarPromptDone({ cfg: syncedCfg, db }), true);
      for (const ide of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
        const afterReact = evaluateStarPromptEligibility({
          stats: readUsageValueStats(db),
          uiPrefs: { firstSeenAt: sixDaysAgo },
          cfg: syncedCfg,
          db,
          hasAiProvider: true,
          vectorEnabled: true,
          wizardCompleted: true,
          hostSource: ide,
          now: baseNow,
        });
        assert.equal(afterReact.due, false, `Star prompt must not repeat in ${ide} after Codex dismissal`);
        assert.equal(afterReact.alreadyDone, true);
        assert.equal(afterReact.triggerReason, 'already_done');
      }
    } finally {
      if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
      else process.env.CROSSMEM_HOME = prevHome;
    }
  } finally {
    try { db.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

class MiniEl {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.style = { setProperty() {} };
    this.handlers = {};
    this.className = '';
    this.textContent = '';
    this.value = '';
    this.classList = {
      add: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach((n) => set.add(n));
        this.className = [...set].join(' ');
      },
      remove: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach((n) => set.delete(n));
        this.className = [...set].join(' ');
      },
      toggle: (name, force) => {
        const has = this.className.split(/\s+/).includes(name);
        const want = force === undefined ? !has : Boolean(force);
        if (want) this.classList.add(name);
        else this.classList.remove(name);
        return want;
      },
      contains: (name) => this.className.split(/\s+/).includes(name),
    };
  }
  set innerHTML(_) { this.replaceChildren(); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, fn) { this.handlers[k] = fn; }
  click() { assert.ok(!this.disabled); this.handlers.click?.({ stopPropagation() {}, preventDefault() {} }); }
  append(...nodes) { this.children.push(...nodes.filter(Boolean)); }
  appendChild(node) { if (node) this.children.push(node); return node; }
  prepend(...nodes) { this.children.unshift(...nodes.filter(Boolean)); }
  replaceChildren(...nodes) { this.children = nodes.filter(Boolean); }
  all() { return [this, ...this.children.flatMap((c) => (c && typeof c.all === 'function' ? c.all() : []))]; }
  withAttr(name, value) {
    return this.all().filter((n) => n.attrs && name in n.attrs && (value === undefined || n.attrs[name] === value));
  }
  fullText() {
    return [this.textContent || '', ...this.children.map((c) => (typeof c?.fullText === 'function' ? c.fullText() : ''))].join(' ');
  }
  querySelector(selector) {
    if (selector.includes(':focus') || selector.includes(':active')) return null;
    if (selector.startsWith('[') && selector.endsWith(']')) {
      const m = selector.slice(1, -1).split('=');
      const k = m[0];
      const v = m[1]?.replace(/^"|"$/g, '');
      return this.withAttr(k, v)[0] || null;
    }
    const [tag, cls] = selector.split('.');
    return this.all().find((n) => (!tag || n.tag === tag) && (!cls || n.classList.contains(cls))) || null;
  }
}

test('Shared UI renders topbar setup badge, 4-row readiness checklist, Golden Standard Gemini wizard, and dual-repo receipt toast', async () => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new MiniEl('head'),
    body: new MiniEl('body'),
    createElement: (tag) => new MiniEl(tag),
    createElementNS: (_, tag) => new MiniEl(tag),
    createTextNode: (t) => Object.assign(new MiniEl('text'), { textContent: t }),
    createDocumentFragment: () => new MiniEl('fragment'),
  });
  const desktopSrc = fs.readFileSync(new URL('../src/desktop_ui.js', import.meta.url), 'utf8');
  const unifiedSrc = uiBundle.unifiedSource();
  const i18nJs = renderBrowserI18nScript();
  const timers = [];
  vm.runInNewContext(`${i18nJs}\n${desktopSrc}\n${unifiedSrc}`, {
    window,
    document,
    navigator: { language: 'ru' },
    AbortController,
    URLSearchParams,
    queueMicrotask,
    setTimeout: (fn) => { timers.push(fn); return fn; },
    clearTimeout: () => {},
  });

  // 1. Verify desktop.paintMemory renders visible setup pill when count === 0 and setupNeeded === true
  const { btnChr, chrCountEl } = window.crossmemDesktop.createButtons();
  window.crossmemDesktop.paintMemory(btnChr, { count: 0, setupNeeded: true, setupLabel: 'Настроить' });
  assert.ok(btnChr.classList.contains('cm-setup-needed'));
  assert.equal(chrCountEl.textContent, 'Настроить');
  assert.notEqual(chrCountEl.style.display, 'none');

  window.crossmemDesktop.paintMemory(btnChr, { count: 5, setupNeeded: false });
  assert.ok(!btnChr.classList.contains('cm-setup-needed'));
  assert.equal(chrCountEl.textContent, '5');

  // 2. Mount unified UI in fresh unconfigured state -> check 4-row readiness checklist + welcomeDue + setupShortBadge
  const savedKeys = [];
  let savedConfig = null;
  const openedUrls = [];
  let lastSnapshot = null;
  const root = new MiniEl('root');
  const freshOverview = {
    ok: true,
    hostSource: 'codex',
    hasAiProvider: false,
    envGeminiKeyAvailable: true,
    provider: { mode: 'off', geminiKeyCount: 0 },
    vectorStatus: { busy: true, indexPct: 42, modelProfile: 'gemma-2' },
    searchPrefs: { vectorEnabled: true, vectorModel: 'gemma-2' },
    desktopApps: {
      antigravity: { detected: true, featuresInstalled: false, mcpConfigured: true },
      codex: { detected: true, mcpConfigured: true },
    },
    recordingProfiles: {
      agy: { engine: '', recordEnabled: false, sourceEnabled: true },
      codex: { engine: '', recordEnabled: false, sourceEnabled: true },
    },
    config: {
      ui: { lang: 'ru', firstSeenAt: Date.now() - 24 * 3600_000, wizardCompleted: false, wizardDeferred: false, welcomeDismissed: false },
      search: { vectorEnabled: true, vectorModel: 'gemma-2' },
      chronicle: { provider: 'off', injectMode: 'on_demand', routing: { enabled: false, cliEnabled: [] } },
      profiles: { codex: { ui: { wizardCompleted: false, wizardDeferred: false }, chronicle: { provider: 'off', injectMode: 'on_demand' } } },
    },
    uiPrefs: { lang: 'ru', firstSeenAt: Date.now() - 24 * 3600_000, wizardCompleted: false, wizardDeferred: false, welcomeDismissed: false },
    usageValue: {
      due: false,
      bothRepos: true,
      receipt: { searchCount: 0, avgSearchMs: 0, agentMcpCalls: 0, cardsCount: 0, hookInjections: 0, compactions: 0 },
    },
  };

  const controller = window.mountCrossmemUnifiedUi({
    getOverview: async () => structuredClone(freshOverview),
    getChronicle: async () => ({ ok: true, plane1: [], plane2: [], plane3: [], counts: {} }),
    manageKey: async (payload) => { savedKeys.push(payload); return { ok: true, keyId: 'k1' }; },
    testProvider: async () => ({ ok: true }),
    saveConfig: async (patch) => { savedConfig = patch; return { ok: true }; },
    saveUiPrefs: async () => ({ ok: true }),
    installAgyFeatures: async () => ({ ok: true }),
    vectorInstall: async () => ({ ok: true }),
    openExternal: (url) => openedUrls.push(url),
  }, {
    root,
    hostSource: 'codex',
    initialView: 'chronicle',
    hideTopbar: false,
    onStateSync: (snap) => { lastSnapshot = snap; },
  });

  await controller.init(structuredClone(freshOverview));
  await settle();

  assert.equal(lastSnapshot.setupPending, true);
  assert.equal(lastSnapshot.welcomeDue, true);
  assert.equal(lastSnapshot.labels.setupShortBadge, 'Настроить');
  const reminder = root.querySelector('.cm-setup-reminder');
  assert.ok(reminder, 'Expected 4-row readiness checklist in Chronicle view');
  assert.match(reminder.fullText(), /EmbeddingGemma 2/);
  assert.equal(root.withAttr('data-action', 'install-agy-features').length, 1, 'Expected 1-click AntiGravity topbar install action');

  // Verify Settings -> Search tab exposes ONLY gemma-2 and bge-m3 (never e5-small)
  controller.setView('settings', { settingsTab: 'search' });
  assert.equal(root.withAttr('data-onnx-model', 'gemma-2').length, 1);
  assert.equal(root.withAttr('data-onnx-model', 'bge-m3').length, 1);
  assert.equal(root.withAttr('data-onnx-model', 'e5-small').length, 0);
  assert.doesNotMatch(root.fullText(), /e5-small|E5-Small|130 MB|130 МБ/i);

  // 3. Open Wizard -> Step 1 shows AntiGravity topbar banner; Step 3 shows Golden Standard Gemini API inline box
  controller.setView('wizard');
  assert.equal(root.withAttr('data-action', 'wiz-install-agy-features').length, 1);
  controller.state.wizardTargetIde = 'agy';
  controller.state.wizardMode = 'every_turn';
  controller.state.wizardStep = 3;
  controller.render();
  assert.equal(root.withAttr('data-wiz-gold-recipe', '1').length, 1);
  assert.equal(root.withAttr('data-action', 'wiz-use-env-gemini').length, 1);

  const keyInput = root.withAttr('data-action', 'wiz-inline-gemini-input')[0];
  keyInput.value = 'AIzaSyTestGoldenKey1234567890';
  root.withAttr('data-action', 'wiz-inline-gemini-save')[0].click();
  await settle();
  await settle();
  assert.equal(savedKeys.length, 1);
  assert.equal(savedKeys[0].keyValue, 'AIzaSyTestGoldenKey1234567890');
  assert.equal(savedConfig.provider, 'byok-gemini');
  assert.equal(savedConfig.rerankEnabled, true);
  assert.equal(savedConfig.vectorModel, 'gemma-2');

  // 4. Verify per-IDE repo offering: Codex shows ONLY CrossMem even when AntiGravity Features is installed; AntiGravity shows BOTH projects
  const starOverview = structuredClone(freshOverview);
  starOverview.hasAiProvider = true;
  starOverview.config.ui.wizardCompleted = true;
  starOverview.config.profiles.codex.ui.wizardCompleted = true;
  starOverview.uiPrefs.wizardCompleted = true;
  starOverview.desktopApps.antigravity.featuresInstalled = true;
  starOverview.usageValue = {
    due: true,
    triggerReason: 'power_user_day2',
    bothRepos: false,
    receipt: { searchCount: 12, avgSearchMs: 25, agentMcpCalls: 9, cardsCount: 18, hookInjections: 14, compactions: 2 },
  };
  await controller.init(starOverview);
  controller.setView('chronicle');
  await settle();
  assert.equal(lastSnapshot.starPromptDue, true);
  assert.equal(lastSnapshot.starBothRepos, false, 'Codex host must NOT offer AntiGravity Features');
  assert.equal(root.withAttr('data-action', 'star-both').length, 0);

  // Switch host context to AntiGravity -> offers BOTH projects with "Star both projects" CTA
  controller.setContext({ hostSource: 'agy' });
  const agyStarOverview = structuredClone(starOverview);
  agyStarOverview.hostSource = 'agy';
  agyStarOverview.usageValue.bothRepos = true;
  controller.state.starPromptChecked = false;
  controller.state.showStarPrompt = false;
  await controller.init(agyStarOverview);
  controller.setView('chronicle');
  await settle();

  assert.equal(lastSnapshot.starPromptDue, true);
  assert.equal(lastSnapshot.starBothRepos, true);
  assert.match(lastSnapshot.labels.starToastBody, /12/);
  assert.match(lastSnapshot.labels.starToastBody, /25/);
  const bothBtn = root.withAttr('data-action', 'star-both')[0];
  assert.ok(bothBtn, 'Expected Star both projects CTA button');
  bothBtn.click();
  // Drain the 220ms second-tab timer so both repo URLs open
  timers.splice(0).forEach((fn) => { try { fn(); } catch {} });
  assert.deepEqual(openedUrls, [
    'https://github.com/WiseYaroslav28/antigravity-features-v2',
    'https://github.com/WiseYaroslav28/crossmem',
  ]);

  controller.dispose();
});

test('Wizard basic widgets mode keeps CPU semantic search intact, clears yellow setupPending when Memory hidden, and renders developer report replies in Settings', async () => {
  const newKeys = [
    'wizBasicWidgetsTitle', 'wizBasicWidgetsSub', 'wizBasicWidgetsHint', 'wizBasicSaveBtn',
    'repBannerTitle', 'repBannerClosed', 'repBannerOpenBtn', 'repSectionTitle',
    'repCheckBtn', 'repChecking', 'repStateOpen', 'repStateClosed',
    'repNoReplies', 'repDevBadge', 'repYouBadge', 'repReplyPh',
    'repReplySend', 'repReplySent', 'repCheckUpdateBtn', 'repOpenGh',
  ];
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    for (const k of newKeys) {
      assert.ok(typeof dict[k] === 'string' && dict[k].trim().length > 0, `Missing ${lang.code}.${k}`);
      if (lang.code === 'ru') {
        assert.ok(!dict[k].includes('—') && !dict[k].includes('–'), `Russian key ${k} must not contain em/en dashes: ${dict[k]}`);
      }
    }
  }

  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attributes = {};
      this.listeners = {};
      this.style = { cssText: '', setProperty() {}, removeProperty() {} };
      this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
      this.textContent = '';
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.className = '';
      this.dataset = {};
    }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return this.attributes[k] ?? null; }
    removeAttribute(k) { delete this.attributes[k]; }
    append(...nodes) {
      for (const n of nodes) {
        if (n === null || n === undefined || n === false) continue;
        if (typeof n === 'string' || typeof n === 'number') this.textContent += String(n);
        else { n.parentNode = this; this.children.push(n); }
      }
    }
    appendChild(n) { this.append(n); return n; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    remove() {}
    focus() {}
    addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
    click() {
      if (this.disabled) return;
      if (this.tagName === 'INPUT' && this.attributes.type === 'checkbox') {
        this.checked = !this.checked;
        if (typeof this.onchange === 'function') this.onchange({ target: this });
        for (const fn of this.listeners.change || []) fn({ target: this });
        return;
      }
      if (typeof this.onclick === 'function') this.onclick({ target: this, preventDefault() {}, stopPropagation() {} });
      for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} });
    }
    set innerHTML(v) { this.children = []; this.textContent = v ? String(v) : ''; }
    querySelector() { return null; }
    all() { const out = [this]; for (const c of this.children) out.push(...c.all()); return out; }
    withAttr(k, v) { return this.all().filter((n) => n.attributes[k] === v); }
  }
  const fakeDoc = {
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    createTextNode: (txt) => String(txt),
    head: new FakeEl('head'),
    body: new FakeEl('body'),
    getElementById: () => null,
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
  };
  const ctx = vm.createContext({
    window: { innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {} },
    document: fakeDoc,
    navigator: { userAgent: 'Win64', platform: 'Win32' },
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null, setItem() {} },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    console,
    AbortController,
    URL,
    Date,
    Math,
    Promise,
  });
  ctx.window.document = fakeDoc;
  vm.runInContext(renderBrowserI18nScript(), ctx);
  vm.runInContext(uiBundle.unifiedSource(), ctx);

  let uiSaves = [];
  let cfgSaves = [];
  let markedSeen = [];
  let sentReplies = [];
  let lastSnap = null;
  let currentOv = {
    ok: true,
    version: '1.12.11',
    hostSource: 'agy',
    hasAiProvider: false,
    config: {
      ui: { lang: 'ru', wizardCompleted: false, wizardDeferred: true, showMemoryButton: true, showSearchButton: true },
      search: { vectorEnabled: true, vectorModel: 'gemma-2' },
      chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: false },
      modules: { smartSearch: true, projectMemoryEnabled: true, quotaEnabled: true },
      profiles: { agy: { ui: { wizardCompleted: false, wizardDeferred: true, showMemoryButton: true }, chronicle: { provider: 'off', injectMode: 'on_demand' } } },
    },
    uiPrefs: { lang: 'ru', wizardCompleted: false, wizardDeferred: true, showMemoryButton: true, showSearchButton: true, showBookmarksButton: true, showContextButton: true, ctxTopbarIndicator: true, quotaEnabled: true },
    modules: { smartSearch: true, projectMemoryEnabled: true, quotaEnabled: true },
    desktopApps: { antigravity: { detected: true, mcpConfigured: true, featuresInstalled: true } },
    submittedReports: { total: 1, unreadCount: 1, latestUnread: { reportId: '2e785087', repo: 'WiseYaroslav28/antigravity-features-v2', issueNumber: 23, state: 'closed', replyCount: 1 } },
    projects: [],
    activeSession: { sessionUid: 'agy:s1', projectKey: 'p1', projectLabel: 'Demo' },
  };
  const root = new FakeEl('div');
  const controller = ctx.window.mountCrossmemUnifiedUi({
    getOverview: async () => structuredClone(currentOv),
    saveUiPrefs: async (patch) => {
      uiSaves.push(patch);
      Object.assign(currentOv.uiPrefs, patch);
      Object.assign(currentOv.config.ui, patch);
      Object.assign(currentOv.config.profiles.agy.ui, patch);
      return { ok: true };
    },
    saveConfig: async (patch) => { cfgSaves.push(patch); return { ok: true }; },
    getSubmittedBugReports: async () => ({
      ok: true,
      unreadCount: 1,
      reports: [{
        reportId: '2e785087',
        repo: 'WiseYaroslav28/antigravity-features-v2',
        issueNumber: 23,
        issueUrl: 'https://github.com/WiseYaroslav28/antigravity-features-v2/issues/23',
        canReply: true,
        state: 'closed',
        unread: true,
        replies: [{ id: 10, role: 'maintainer', author: 'WiseYaroslav28', createdAt: '2026-12-15T06:00:00Z', body: 'Fixed in v5.8.2!' }],
      }],
    }),
    markBugReportSeen: async (d) => {
      markedSeen.push(d);
      currentOv.submittedReports.unreadCount = 0;
      currentOv.submittedReports.latestUnread = null;
      return { ok: true, unreadCount: 0, reports: [] };
    },
    replyBugReport: async (d) => {
      sentReplies.push(d);
      return { ok: true, report: { reportId: d.reportId, issueNumber: 23, state: 'closed', canReply: true, replies: [{ id: 10, role: 'maintainer', body: 'Fixed in v5.8.2!' }, { id: 11, role: 'user', body: d.message }] } };
    },
  }, {
    root,
    hostSource: 'agy',
    hideTopbar: true,
    onStateSync: (s) => { lastSnap = s; },
  });

  await controller.init(structuredClone(currentOv));
  controller.setView('settings');
  await settle();

  // 1. Developer reply banner shows on Settings home when unreadCount > 0, and setupPending starts true
  assert.equal(lastSnap.setupPending, true);
  assert.equal(root.withAttr('data-report-reply-banner', '2e785087').length, 1);

  // 2. Hiding Memory button immediately clears setupPending even while wizardCompleted === false
  currentOv.uiPrefs.showMemoryButton = false;
  currentOv.config.ui.showMemoryButton = false;
  currentOv.config.profiles.agy.ui.showMemoryButton = false;
  await controller.init(structuredClone(currentOv));
  assert.equal(lastSnap.setupPending, false, 'Hiding Memory button must clear setupPending yellow dot');

  // 3. Open Wizard -> pick basic_widgets -> uncheck Memory -> apply & finish (never disables vector search!)
  currentOv.uiPrefs.showMemoryButton = true;
  currentOv.config.ui.showMemoryButton = true;
  currentOv.config.profiles.agy.ui.showMemoryButton = true;
  await controller.init(structuredClone(currentOv));
  controller.setView('wizard');
  await settle();
  const basicBtn = root.withAttr('data-wizard-mode', 'basic_widgets')[0];
  assert.ok(basicBtn, 'Expected basic_widgets option on Wizard Step 1');
  basicBtn.click();
  assert.equal(root.withAttr('data-panel', 'wiz-basic-widgets').length, 1);
  const memSwitch = root.withAttr('data-wiz-widget', 'showMemoryButton')[0];
  assert.ok(memSwitch);
  memSwitch.click();
  const applyBtn = root.withAttr('data-action', 'wiz-basic-apply')[0];
  assert.ok(applyBtn);
  applyBtn.click();
  await settle();
  await settle();
  assert.equal(uiSaves.at(-1).wizardCompleted, true);
  assert.equal(uiSaves.at(-1).showMemoryButton, false);
  assert.equal(uiSaves.at(-1).vectorAutoBootstrapOff, undefined, 'Basic widgets mode must NOT opt out of local CPU vector search');
  assert.equal(cfgSaves.at(-1).injectMode, 'on_demand');
  assert.equal(lastSnap.setupPending, false);

  // 4. Open Feedback tab -> loads submitted reports, marks seen, sends follow-up reply
  controller.setView('settings', { settingsTab: 'feedback' });
  await settle();
  await settle();
  assert.equal(root.withAttr('data-panel', 'submitted-reports').length, 1);
  assert.ok(markedSeen.length >= 1, 'Viewing feedback tab should mark developer replies as seen');
  const replyInput = root.all().find((n) => n.tagName === 'INPUT' && n.attributes.placeholder === UI_STRINGS.ru.repReplyPh);
  assert.ok(replyInput, 'Expected follow-up reply input');
  replyInput.value = 'Спасибо, после обновления всё чисто!';
  if (typeof replyInput.oninput === 'function') replyInput.oninput({ target: replyInput });
  for (const fn of replyInput.listeners.input || []) fn({ target: replyInput });
  const sendBtn = root.withAttr('data-action', 'report-reply-send')[0];
  assert.ok(sendBtn, 'Expected follow-up reply send button');
  sendBtn.click();
  await settle();
  assert.equal(sentReplies.length, 1);
  assert.equal(sentReplies[0].reportId, '2e785087');
  assert.equal(sentReplies[0].message, 'Спасибо, после обновления всё чисто!');

  controller.dispose();
});

test('Unified manageGeminiKey auto-activates every_turn + decision rerank while respecting manual on_demand and fromWizard', () => {
  const tmp = makeTmpDir('cm-manage-key-');
  const prevHome = process.env.CROSSMEM_HOME;
  const prevSkip = process.env.CROSSMEM_SKIP_HOOK_SYNC;
  process.env.CROSSMEM_HOME = tmp;
  process.env.CROSSMEM_SKIP_HOOK_SYNC = '1';
  try {
    // 1. Fresh user adds first Gemini key outside wizard -> auto-enables byok-gemini, every_turn, decision rerank, wizardCompleted
    const r1 = manageGeminiKey({ action: 'add', label: 'Main', keyValue: 'AIzaSyTestAutoActivateKey0001' }, { host: 'agy', syncHooks: false });
    assert.equal(r1.ok, true);
    assert.equal(r1.autoActivated, true);
    assert.equal(r1.keys.length, 1);
    const effAgy = resolveEffectiveConfig(loadConfig(), 'agy');
    assert.equal(effAgy.chronicle.provider, 'byok-gemini');
    assert.equal(effAgy.chronicle.injectMode, 'every_turn');
    assert.equal(effAgy.chronicle.decisionGate, true);
    assert.equal(effAgy.search.rerankEnabled, true);
    assert.equal(effAgy.search.rerankEngine, 'decision');
    assert.equal(effAgy.ui.wizardCompleted, true);

    // 2. Manual on_demand opt-out (injectModeExplicit=true) on codex must NOT be overridden when adding a second key
    patchIdeProfile('codex', { chronicle: { provider: 'off', injectMode: 'on_demand', injectModeExplicit: true } });
    const r2 = manageGeminiKey({ action: 'add', label: 'Backup', keyValue: 'AIzaSyTestAutoActivateKey0002', targetIde: 'codex' }, { host: 'codex', syncHooks: false });
    assert.equal(r2.ok, true);
    assert.equal(r2.autoActivated, false);
    const effCodex = resolveEffectiveConfig(loadConfig(), 'codex');
    assert.equal(effCodex.chronicle.provider, 'byok-gemini');
    assert.equal(effCodex.chronicle.injectMode, 'on_demand', 'Manual on_demand choice must be preserved');

    // 3. Adding key from inside Wizard (fromWizard: true) does not prematurely set wizardCompleted
    patchIdeProfile('opencode', { chronicle: { provider: 'off', injectMode: 'on_demand', injectModeExplicit: false }, ui: { wizardCompleted: false } });
    const r3 = manageGeminiKey({ action: 'add', label: 'WizKey', keyValue: 'AIzaSyTestAutoActivateKey0003', targetIde: 'opencode', fromWizard: true }, { host: 'opencode', syncHooks: false });
    assert.equal(r3.ok, true);
    assert.equal(r3.autoActivated, true);
    const effOc = resolveEffectiveConfig(loadConfig(), 'opencode');
    assert.equal(effOc.ui.wizardCompleted, false);
  } finally {
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME; else process.env.CROSSMEM_HOME = prevHome;
    if (prevSkip === undefined) delete process.env.CROSSMEM_SKIP_HOOK_SYNC; else process.env.CROSSMEM_SKIP_HOOK_SYNC = prevSkip;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Unified computeOnboardingState never hides setupPending when key exists but injectMode is still on_demand', () => {
  // Key exists (hasAnyConfiguredProvider=true), but injectMode is still on_demand and wizard not completed -> MUST stay setupPending=true!
  const staleKey = computeOnboardingState({
    cfg: { ui: { wizardCompleted: false, wizardDeferred: false, welcomeDismissed: false }, modules: { projectMemoryEnabled: true }, chronicle: { provider: 'byok-gemini', recordEnabled: true, injectMode: 'on_demand' } },
    rawCfg: { profiles: {} },
    hostSource: 'agy',
    providerSettings: { hasAnyConfiguredProvider: true },
    hookStatus: { injectEnabled: false, hasStop: false },
  });
  assert.equal(staleKey.hasConfiguredAi, true);
  assert.equal(staleKey.autoMemoryActive, false);
  assert.equal(staleKey.setupPending, true, 'Having a key with injectMode=on_demand must still show setupPending');
  assert.equal(staleKey.welcomeDue, true);

  // Once every_turn + healthy hooks are active -> setupPending and welcomeDue clear automatically
  const active = computeOnboardingState({
    cfg: { ui: { wizardCompleted: false, wizardDeferred: false, welcomeDismissed: false }, modules: { projectMemoryEnabled: true }, chronicle: { provider: 'byok-gemini', recordEnabled: true, injectMode: 'every_turn' } },
    rawCfg: { profiles: {} },
    hostSource: 'agy',
    providerSettings: { hasAnyConfiguredProvider: true },
    hookStatus: { injectEnabled: true, hasStop: true, needsMigration: false },
  });
  assert.equal(active.autoMemoryActive, true);
  assert.equal(active.setupPending, false);
  assert.equal(active.welcomeDue, false);

  // Search-only user who completed wizard in on_demand -> clean, no nag
  const searchOnly = computeOnboardingState({
    cfg: { ui: { wizardCompleted: true }, modules: { projectMemoryEnabled: true }, chronicle: { provider: 'off', injectMode: 'on_demand' } },
    rawCfg: { profiles: {} },
    hostSource: 'agy',
    providerSettings: { hasAnyConfiguredProvider: false },
  });
  assert.equal(searchOnly.setupPending, false);
});

test('Empty Chronicle quick-start card, 5-chat warmup button, maxSessions scan limit, and all 11 quickStart12LangKeys across 12 languages', async () => {
  const qsKeys = [
    'qsPausedTitle', 'qsPausedSub', 'qsPausedSubEmpty', 'qsEnableGeminiBtn',
    'qsUseCliBtn', 'qsUseCliNote', 'qsSearchOnlyBtn',
    'qsWarmupTitle', 'qsWarmupSub', 'qsWarmupBtn', 'qsAutoActivatedToast',
  ];
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    for (const k of qsKeys) {
      assert.ok(typeof dict[k] === 'string' && dict[k].trim().length > 0, `Missing ${lang.code}.${k}`);
      if (lang.code === 'ru') {
        assert.ok(!dict[k].includes('—') && !dict[k].includes('–') && !dict[k].includes(' - '), `RU ${k} must have no dashes: ${dict[k]}`);
      }
    }
  }

  // Verify maxSessions=5 keeps only the 5 most recently active chats in chronological order
  const tmp = makeTmpDir('cm-max-sessions-');
  const db = openDatabase(path.join(tmp, 'memory.db'));
  try {
    upsertProject(db, { projectKey: 'proj:demo', label: 'Demo' });
    const insSess = db.prepare('INSERT INTO sessions (session_uid, source, native_id, title, project_key, file_path, turn_count, started_at, last_activity_at, is_subagent) VALUES (?, ?, ?, ?, ?, ?, 2, ?, ?, 0)');
    const insMsg = db.prepare('INSERT INTO messages (session_uid, turn_index, role, text, created_at) VALUES (?, ?, ?, ?, ?)');
    for (let i = 1; i <= 8; i++) {
      const uid = `agy:s${i}`;
      const ts = `2026-12-0${i}T12:00:00.000Z`;
      insSess.run(uid, 'agy', `s${i}`, `Chat ${i}`, 'proj:demo', `/tmp/s${i}.jsonl`, ts, ts);
      insMsg.run(uid, 0, 'user', `Question ${i}`, ts);
      insMsg.run(uid, 1, 'assistant', `Answer ${i}`, ts);
    }
    const scan5 = scanProjectHistoryForSync(db, DEFAULT_CONFIG, { projectKey: 'proj:demo', hostSource: 'agy', maxSessions: 5 });
    assert.equal(scan5.ok, true);
    assert.equal(scan5.sessionCount, 5, 'maxSessions=5 must cap scan to 5 most recent chats');
  } finally {
    try { db.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Verify empty Chronicle renders quick-start card when AI is off, and warmup 5-chat card once AI is connected
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new MiniEl('head'),
    body: new MiniEl('body'),
    createElement: (tag) => new MiniEl(tag),
    createElementNS: (_, tag) => new MiniEl(tag),
    createTextNode: (t) => Object.assign(new MiniEl('text'), { textContent: t }),
    createDocumentFragment: () => new MiniEl('fragment'),
  });
  vm.runInNewContext(`${renderBrowserI18nScript()}\n${uiBundle.unifiedSource()}`, {
    window,
    document,
    navigator: { language: 'ru' },
    AbortController,
    URL,
    URLSearchParams,
    Intl,
    console,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    structuredClone,
  });

  const root = new MiniEl('root');
  const historyCalls = [];
  let ovState = {
    ok: true,
    hostSource: 'agy',
    hasAiProvider: false,
    provider: { mode: 'off', geminiKeyCount: 0 },
    cliTools: { agy: { installed: true } },
    stats: { sessions: 41 },
    projects: [{ projectKey: 'proj:demo', label: 'Demo', sessionCount: 12, cardCount: 0 }],
    config: {
      ui: { lang: 'ru', wizardCompleted: false, wizardDeferred: false },
      chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: true, routing: { enabled: false, cliEnabled: [] } },
      profiles: { agy: { ui: { wizardCompleted: false }, chronicle: { provider: 'off', injectMode: 'on_demand' } } },
    },
    uiPrefs: { lang: 'ru', wizardCompleted: false, wizardDeferred: false },
  };
  const emptyChronicle = {
    ok: true, activeProjectKey: 'proj:demo', activeProjectLabel: 'Demo', siblingChatsCount: 12,
    plane1: [], plane2: [], plane3: [], archive: [], counts: { plane1: 0, plane2: 0, plane3: 0, archive: 0 },
    viewTotals: { project: 0, chat: 0 },
    projects: [{ projectKey: 'proj:demo', label: 'Demo', sessionCount: 12, cardCount: 0 }],
  };
  const controller = window.mountCrossmemUnifiedUi({
    getOverview: async () => structuredClone(ovState),
    getChronicle: async () => structuredClone(emptyChronicle),
    manageKey: async () => ({ ok: true, keyId: 'k1', autoActivated: true }),
    testProvider: async () => ({ ok: true }),
    saveConfig: async () => ({ ok: true }),
    saveUiPrefs: async () => ({ ok: true }),
    historySync: async (p) => {
      historyCalls.push(p);
      return { ok: true, sessionCount: 5, providerReady: true, state: { jobId: 'j1', status: 'running', percent: 10, totalChunks: 2, completedChunks: 0, projectKey: 'proj:demo' } };
    },
  }, { root, hostSource: 'agy', initialView: 'chronicle', hideTopbar: false });

  await controller.init(structuredClone(ovState));
  await settle();
  assert.equal(root.withAttr('data-panel', 'chronicle-quickstart').length, 1, 'Expected quick-start activation card on empty Chronicle when AI is off');
  assert.equal(root.withAttr('data-action', 'qs-gemini-save').length, 1);
  assert.equal(root.withAttr('data-action', 'qs-enable-cli').length, 1);
  assert.equal(root.withAttr('data-action', 'qs-search-only').length, 1);

  // Now flip to configured AI with 0 cards -> should render 1-click 5-chat Warmup card!
  ovState.hasAiProvider = true;
  ovState.provider.mode = 'byok-gemini';
  ovState.config.chronicle.provider = 'byok-gemini';
  ovState.config.chronicle.injectMode = 'every_turn';
  ovState.config.profiles.agy.chronicle.provider = 'byok-gemini';
  ovState.config.profiles.agy.chronicle.injectMode = 'every_turn';
  ovState.config.profiles.agy.ui.wizardCompleted = true;
  ovState.uiPrefs.wizardCompleted = true;
  await controller.init(structuredClone(ovState));
  await settle();
  assert.equal(root.withAttr('data-panel', 'chronicle-warmup').length, 1, 'Expected 5-chat Warmup card when AI is ready and project has 0 cards');
  root.withAttr('data-action', 'qs-warmup-5')[0].click();
  await settle();
  await settle();
  assert.ok(historyCalls.some((c) => c.op === 'scan' && c.maxSessions === 5), 'Warmup button must scan with maxSessions=5');
  assert.ok(historyCalls.some((c) => c.op === 'start' && c.maxSessions === 5), 'Warmup button must auto-start 5-chat sync');

  controller.dispose();
});
