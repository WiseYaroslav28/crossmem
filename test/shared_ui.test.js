import { getEventListeners } from 'node:events';
import uiBundle from '../src/ui_bundle.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';
import { renderBrowserI18nScript, UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';
import { chronicleViewOptions } from '../src/chronicle_view.js';

const read = (url) => fs.readFileSync(new URL(url, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const source = uiBundle.unifiedSource();
const bundle = renderBrowserI18nScript();

test('The self-contained chat card ships the shared menu, pinned actions and read-only verification', () => {
  const html = read('../src/mcp_app.html');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script && !html.includes('<script src='));
  assert.doesNotThrow(() => new vm.Script(script));
  for (const marker of ['data-settings-tab', 'cm-sc-dock', 'verify_codex_hooks', 'autoReviewHint']) {
    assert.ok(script.includes(marker), 'Rebuild the chat card with scripts/build-mcp-app.mjs');
  }
  assert.doesNotMatch(script, /codex-trust|info-whats-new|web\.tribute\.tg/);
});

// Exercise the production renderer without any browser packages or live IDE state.
// Geometry is checked separately by scripts/test-shared-ui.mjs in real Chromium.
class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.style = { setProperty() {} };
    this.handlers = {};
    this.className = '';
    this.classList = { add: (name) => { this.className += ' ' + name; } };
  }
  set innerHTML(_) { this.replaceChildren(); }
  setAttribute(key, value) {
    this.attrs[key] = value;
    if (key === 'data-session') this.dataset.session = value;
  }
  addEventListener(key, fn) { this.handlers[key] = fn; }
  click() { assert.ok(!this.disabled); this.handlers.click(); }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); }
  prepend(node) { this.children.unshift(node); }
  replaceChildren(...nodes) { this.children = nodes; }
  all() { return [this, ...this.children.flatMap((child) => child.all())]; }
  withAttr(name, value) {
    return this.all().filter((n) => name in n.attrs && (value === undefined || n.attrs[name] === value));
  }
  querySelector(selector) {
    if (selector.includes(':focus')) return null;
    const [tag, cls] = selector.split('.');
    return this.all().find((node) => (!tag || node.tag === tag) && node.className.split(' ').includes(cls));
  }
}

test('a partial upgrade cannot ship a view missing either history entry point', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-incomplete-ui-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'ui'));
  for (const name of uiBundle.uiFiles) fs.writeFileSync(path.join(dir, name), read('../src/' + name));
  assert.equal(uiBundle.unifiedSource(dir), source);
  for (const body of ['', 'function historyButton() {}', 'function historyPanel() {}']) {
    fs.writeFileSync(path.join(dir, 'ui', 'history.js'), body);
    assert.throws(() => uiBundle.unifiedSource(dir), /Incomplete panel view: history/);
  }
});

test('failed first render leaves no focus probes, subscriptions or tooltip listeners after repeated reloads', async () => {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new Element('head'), body: new Element('body'),
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    createTextNode: textContent => Object.assign(new Element('text'), { textContent }),
    createDocumentFragment: () => new Element('fragment'),
  });
  const timers = new Set();
  const context = vm.createContext({
    window, document, navigator: { language: 'en' }, AbortController, URLSearchParams, queueMicrotask,
    setTimeout: fn => { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn),
  });
  let events = 0;
  const adapter = { subscribeEvents() { events++; return () => { events--; }; } };
  const mount = src => {
    vm.runInContext(bundle + '\n' + src, context);
    return window.mountCrossmemUnifiedUi(adapter, { root: new Element('root'), initialView: 'chronicle', hostSource: 'codex', hideTopbar: true });
  };
  const broken = source.replace('function historyButton(', 'function missingHelper(');
  for (let i = 0; i < 7; i++) assert.throws(() => mount(broken), /historyButton/);
  window.dispatchEvent(new Event('focus'));
  document.dispatchEvent(new Event('visibilitychange'));
  const counts = () => [events, timers.size, getEventListeners(window, 'focus').length,
    ...['visibilitychange','keydown','click','toggle','beforetoggle'].map(key => getEventListeners(document, key).length)];
  assert.deepEqual(counts(), Array(8).fill(0));
  const live = mount(source);
  assert.equal(events, 1);
  assert.equal(getEventListeners(window, 'focus').length, 1);
  live.dispose();
  live.dispose();
  assert.deepEqual(counts(), Array(8).fill(0));
});

async function mount(t, hostSource, overrides = {}, options = {}) {
  const root = new Element('root');
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new Element('head'),
    body: new Element('body'),
    createElement: (tag) => new Element(tag),
    createElementNS: (namespaceURI, tag) => Object.assign(new Element(tag), { namespaceURI }),
    createTextNode: (textContent) => Object.assign(new Element('text'), { textContent }),
    createDocumentFragment: () => new Element('fragment'),
  });
  const timers = new Set();
  let now = 123456;
  vm.runInNewContext(bundle + '\n' + source, {
    window, document, navigator: { language: 'en' }, AbortController, URLSearchParams, queueMicrotask,
    Date: class extends Date { static now() { return now; } },
    setTimeout: (fn) => { timers.add(fn); return fn; }, clearTimeout: (fn) => timers.delete(fn),
  });
  const overview = {
    ok: true, hostSource, hasAiProvider: true,
    activeSession: { sessionUid: hostSource + ':fixture', projectKey: 'fixture' },
    config: { chronicle: { injectMode: 'on_demand', recordEnabled: false } },
  };
  const adapter = {
    getOverview: async () => overview,
    renderAgyChatSettings: ({ el }) => el('div', { 'data-agy-settings': 'yes' }),
    ...overrides,
  };
  const ui = window.mountCrossmemUnifiedUi(adapter, { root, initialView: 'settings', hostSource, hideTopbar: true, ...options });
  t.after(() => ui.dispose());
  await ui.init(overview);
  await settle();
  return {
    ui, root, window, css: document.head.children[0].textContent,
    timers, flush: async (ms = 0) => {
      now += ms;
      for (const fn of [...timers]) { timers.delete(fn); await fn(); }
      await settle();
    },
  };
}

test('Project memory separates chat origin from privacy, and an isolated fact edit preserves all text layers', async (t) => {
  const writes = [];
  const shared = {
    topicId: 'shared', projectKey: 'fixture', lastSessionUid: 'agy:fixture', version: 7,
    title: 'Title', layer2Summary: 'A short overview', kind: 'handoff', scopeSessionUid: '',
    layer3: { fullText: 'Full details '.repeat(500), autoSummary: true, canonFacts: [{ id: 'F1', text: 'First fact' }] },
  };
  const hidden = { ...shared, topicId: 'private-other', scopeSessionUid: 'agy:other' };
  const { root } = await mount(t, 'agy', {
    getChronicle: async () => ({
      ok: true, activeProjectKey: 'fixture', viewTotals: { all: 1, chat: 1 }, branchCardsCount: 0,
      plane1: [shared, hidden], counts: { plane1: 1 },
    }),
    saveCard: async patch => { writes.push(structuredClone(patch)); return { ok: true, card: shared }; },
  }, { initialView: 'chronicle' });
  const get = (key, value) => root.withAttr('data-pm-' + key, value)[0];
  assert.equal(get('view', 'chat').children[1].textContent, '1');
  assert.equal(get('open', 'private-other'), undefined);
  assert.equal(root.withAttr('data-action', 'branch-merge').length, 0);
  assert.ok(get('pin', 'shared').attrs['aria-label']);
  assert.equal(get('edit', 'shared').children[0].tag, 'svg');
  get('edit', 'shared').click();
  assert.equal(get('full').value, shared.layer3.fullText);
  assert.equal(get('kind').disabled, true);
  get('fact', 'F1').handlers.input({ target: { value: 'Revised fact' } });
  get('action', 'save').click();
  await settle();
  assert.deepEqual(writes, [{
    projectKey: 'fixture', sessionUid: 'agy:fixture', topicId: 'shared', scopeSessionUid: '', expectedVersion: 7,
    factOperations: [{ op: 'UPDATE', targetId: 'F1', text: 'Revised fact' }],
  }]);
});

test('Source zero and later pages survive HTTP, sidecar and MCP view transports', async () => {
  const fromPath = url => chronicleViewOptions(new URL(url, 'http://localhost').searchParams);
  const shared = vm.runInNewContext(read('../src/http_adapter.js') + '\ncreateCrossmemHttpAdapter(fromPath)', { URLSearchParams, fromPath });
  let sidecar;
  const capture = adapter => { sidecar = adapter; return { init() {} }; };
  const sidecarScript = read('../src/agy_sidecar_ui.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(sidecarScript, { URLSearchParams, window: { mountCrossmemUnifiedUi: capture, sidecar: { conversationId: 'fixture' } },
    fetch: async url => ({ json: async () => ({ ok: true, chronicle: fromPath(url) }) }) });
  const mcpSource = read('../scripts/mcp_app_client.js');
  const mcp = vm.runInNewContext(mcpSource.slice(mcpSource.indexOf('const adapter = {'), mcpSource.indexOf('const i18nBundle =')) + '\nadapter',
    { detectedHostSource: 'codex', callTool: (_name, params) => chronicleViewOptions(params) });
  for (const adapter of [shared, sidecar, mcp]) {
    for (const sourceOffset of [0, 12]) {
      const result = await adapter.getChronicle({ viewScope: 'all', cardId: 'topic-0', sourceAnchorIndex: 0, sourceOffset });
      assert.equal(result.cardId, 'topic-0');
      assert.equal(result.sourceAnchorIndex, 0);
      assert.equal(result.sourceOffset, sourceOffset);
    }
    const list = await adapter.getChronicle({ viewScope: 'all' });
    assert.equal(list.sourceAnchorIndex, undefined);
  }
});

test('Project Memory opens an authorized source on demand and keeps the active chat during pagination', async t => {
  const sessionUid = 'codex:fixture', origin = 'agy:origin';
  const source = { sessionUid: origin, source: 'agy', precision: 'message', turnFrom: 0, turnTo: 15, ranges: [{ start: 0, end: 9 }] };
  const card = { topicId: 'test-1', version: 1, title: 'Source test', projectKey: 'fixture', sourceAnchors: [source] };
  let mismatched = false, absent = false;
  const requests = [];
  const { root } = await mount(t, 'codex', {
    async getChronicle(args) {
      requests.push(structuredClone(args));
      const i = args.sourceOffset || 0;
      return { ok: true, activeProjectKey: 'fixture', activeSession: { sessionUid }, plane1: [card],
        selectedCard: args.cardId ? card : null,
        sourceExcerpt: absent ? null : { ...source, title: 'Source', sessionUid: mismatched ? 'codex:other' : origin,
          nextOffset: i ? null : 12, messages: [{ turnIndex: i, role: 'assistant', text: 'Protected quotation ' + i }] } };
    },
  }, { initialView: 'chronicle' });
  const get = (key, value) => root.withAttr('data-pm-' + key, value)[0];
  get('open', 'test-1').click();
  assert.equal(requests.length, 1);
  const read = async () => { get('anchor', '0').click(); await settle(); };
  await read();
  assert.equal(requests.at(-1).sourceAnchorIndex, 0);
  assert.equal(requests.at(-1).sessionUid, sessionUid);
  assert.equal(requests.at(-1).cardId, 'test-1');
  assert.ok(get('message', '0'));
  get('action', 'next-page').click();
  await settle();
  assert.ok(get('message', '12'));
  assert.equal(requests.at(-1).sourceOffset, 12);
  get('action', 'prev-page').click();
  await settle();
  assert.ok(get('message', '0'));
  get('action', 'back').click();
  mismatched = true;
  await read();
  assert.equal(get('message'), undefined);
  assert.ok(get('action', 'retry'));
  mismatched = false;
  absent = true;
  get('action', 'retry').click();
  await settle();
  assert.equal(get('message'), undefined);
  assert.ok(get('action', 'retry'));
});

test('Memory processing status follows the chat and opens changed topics from diagnostics in all five hosts', async t => {
  for (const locale of Object.keys(UI_STRINGS)) {
    for (const key of ['pmProcessed', 'pmRunning', 'pmLegacyRef', 'pmNoExcerpt', 'pmWholeTurn',
      'pmViewChanges', 'pmWaitingFinal', 'pmAlreadyProcessed']) assert.ok(UI_STRINGS[locale][key], locale + ' ' + key);
  }
  for (const host of ['codex', 'agy', 'kiro', 'opencode', 'claude']) {
    const sessionUid = host + ':fixture', projectKey = 'fixture';
    const card = { topicId: 'test', version: 2, projectKey, title: 'Updated from chat', layer3: { fullText: 'Details' } };
    let event, receipt = { sessionUid, projectKey, status: 'running' };
    const { ui, root, flush } = await mount(t, host, {
      subscribeEvents(fn) { event = fn; return () => {}; },
      async getChronicle(args) {
        return { ok: true, activeProjectKey: projectKey, activeSession: { sessionUid },
          plane1: [], selectedCard: args.cardId ? card : null, lastProcessing: args.viewScope ? receipt : null };
      },
    });
    ui.setView('settings', { settingsTab: 'maintenance' });
    await settle();
    const get = (key, value) => root.withAttr('data-pm-' + key, value)[0];
    assert.ok(get('processing', 'running'), host);
    receipt = { sessionUid, projectKey, status: 'ok', ts: 1700000000000, durationMs: 1500, topics: 1, created: 0, updated: 1,
      facts: 3, changes: [{ topicId: card.topicId, title: card.title, action: 'updated', version: 2, facts: 3 }] };
    event('chronicle_change');
    await flush();
    assert.equal(get('stat', 'facts').children.at(-1).textContent, '3');
    get('action', 'changes').click();
    await settle();
    const change = get('change', 'test');
    await change.handlers.click({ currentTarget: change });
    assert.ok(get('body'));
    assert.ok(get('processing', 'ok'));
    get('action', 'back').click();
    assert.ok(get('change', 'test'));
    get('action', 'back').click();
    assert.ok(root.withAttr('data-action', 'diag-run').length);
    receipt = { ...receipt, sessionUid: host + ':other' };
    event('chronicle_change');
    await flush();
    assert.equal(get('processing'), undefined);
    ui.setView('chronicle');
    await settle();
    assert.equal(get('action', 'changes'), undefined);
  }
});

test('Memory receipts show actual host evidence and per-hook timing without claiming model consumption', async (t) => {
  for (const locale of Object.keys(UI_STRINGS)) {
    for (const key of ['pmHostMatched','pmHostPartial','pmHostPending','pmTurnCurrent','pmTurnPrevious','pmHookOutput','pmHostOutput',
      'pmPackageFull','pmPackageDelta','pmPackageSession','pmPackageCompact','pmHookDuration','pmHookWait','pmHookRadar',
      'pmLastCheck','pmCheckUnchanged']) {
      assert.ok(UI_STRINGS[locale][key], locale + ' ' + key);
    }
  }
  for (const host of ['codex', 'agy']) {
    const receipt = {
      sessionUid: host + ':fixture', projectKey: 'fixture', ts: 1700000000000, rendered: 'Whole original payload',
      event: 'UserPromptSubmit', approxTokens: 55, durationMs: 302, waitingMs: 0, radarMs: 97, packageKind: 'delta',
      contentSha256: 'sensitive-digest', hostEvidence: { status: 'matched', currentTurn: true, recordedAt: 1700000000100 },
      lastCheck: { event:'UserPromptSubmit', ts:1700000001300, reason:'skip-unchanged', durationMs:44, waitingMs:31, radarMs:9 },
    };
    const { root } = await mount(t, host, {
      getChronicle: async () => ({ ok: true, activeProjectKey: 'fixture', counts: {} }),
      getContextPreview: async () => ({ ok:true, currentRendered:'Preview text', lastInjected:structuredClone(receipt) }),
    }, { initialView:'chronicle' });
    const get = (key, value) => root.withAttr('data-pm-' + key, value)[0];
    const labels = () => root.all().map(node => node.textContent).filter(Boolean).join(' ');
    const show = async () => {
      get('action','preview').click();
      await settle();
      assert.match(labels(), /Preview text/);
      assert.doesNotMatch(labels(), /Whole original payload/);
      assert.equal(get('proof'), undefined);
      get('preview','last').click();
      assert.doesNotMatch(labels(), /Preview text|sensitive-digest/);
    };
    await show();
    assert.match(labels(), /Whole original payload/);
    if (host !== 'codex') {
      assert.equal(get('proof','matched'), undefined);
      assert.doesNotMatch(labels(), /matches the Codex turn/);
      assert.equal(get('timing'), undefined);
      assert.equal(get('check'), undefined);
      continue;
    }
    assert.ok(get('proof','matched'));
    assert.ok(get('current-turn','true'));
    assert.match(labels(), /Changes only/);
    assert.equal(get('check','skip-unchanged').children[0].textContent,'Prompt check');
    assert.match(get('check','skip-unchanged').children.at(-1).textContent, /44 ms .*No changes/);
    for (const key of ['durationMs','waitingMs','radarMs']) {
      assert.equal(get('timing',key).children.at(-1).textContent, receipt[key] + ' ms');
    }
    get('action','back').click();
    receipt.hostEvidence = { status:'partial', currentTurn:false, previewText:'Codex partial excerpt' };
    receipt.lastCheck.ts = receipt.ts - 1;
    await show();
    assert.ok(get('proof','partial'));
    assert.equal(get('check'), undefined);
    assert.ok(get('current-turn','false'));
    assert.equal(root.all().find(n => n.tag === 'pre').textContent,'Codex partial excerpt');
    assert.equal(get('original','hook').children.at(-1).textContent,'Whole original payload');
    get('action','back').click();
    delete receipt.hostEvidence;
    delete receipt.durationMs;
    await show();
    assert.ok(get('proof','unverified'));
    assert.equal(get('current-turn'), undefined);
    assert.equal(get('timing','durationMs'), undefined);
    get('action','back').click();
    receipt.projectKey = 'other';
    await show();
    assert.equal(get('proof'), undefined);
    assert.doesNotMatch(labels(), /Whole original payload/);
    assert.equal(get('action','copy').disabled, true);
  }
});

test('Wrapped opens the invoking IDE, respects overrides and ignores unrelated sessions', async (t) => {
  for (const host of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
    let query;
    const { ui } = await mount(t, host, {
      openWrapped: (p) => { query = new URLSearchParams(p.query); },
    });
    ui.openWrappedPage();
    assert.equal(query.get('sources'), host);
    ui.openWrappedPage({ sources: 'all' });
    assert.equal(query.get('sources'), 'all');
    ui.openWrappedPage({ sources: 'codex,opencode', chats: 'opencode:ses_Test', scope: 'chats' });
    assert.equal(query.get('sources'), 'codex,opencode');
    assert.equal(query.get('chats'), 'opencode:ses_Test');
  }
  let link;
  const { ui } = await mount(t, 'agy', { openExternal: url => { link = url; } }, {
    hostSource: '', standaloneBrowser: true,
  });
  ui.openWrappedPage();
  assert.ok(link.startsWith('/wrapped?'));
  assert.equal(new URL(link, 'http://localhost').searchParams.get('sources'), 'all');
});

test('All 12 locales ship the entire shared dictionary without fallback or blank fields', () => {
  const { strings } = vm.runInNewContext(bundle + '\nwindow.CROSSMEM_I18N;', { window: {} });
  const keys = new Set(Object.values(UI_STRINGS).flatMap((dict) => Object.keys(dict)));
  assert.equal(UI_LANGS.length, 12);
  assert.equal(new Set(UI_LANGS.map(({ code }) => code)).size, 12);
  for (const { code } of UI_LANGS) {
    for (const key of keys) {
      const value = strings[code][key];
      assert.ok(typeof value === 'string' && value.trim(), code + '.' + key);
      assert.equal(value, UI_STRINGS[code][key], code + '.' + key);
    }
    for (const key of ['autoEnable', 'autoConfirm', 'autoWorking', 'autoFallback', 'autoUnavailable']) {
      assert.doesNotMatch(strings[code][key], /hooks\.json|every_turn|\bMCP\b|\/hooks/i);
    }
    assert.equal(strings[code].wrappedBtn, 'Wrapped {y}', code + '.wrappedBtn must stay uniform Wrapped {y}');
  }
});

test('Settings home shows top diagnostic alert banner on error/warn with 1-click fix and hides on ok', async (t) => {
  let repaired = 0;
  let diagPayload = {
    ok: true,
    overall: 'error',
    checks: [
      { id: 'sqlite', status: 'error', summary: 'SQLite WAL error', detail: 'large WAL', fixable: true, actionKind: 'repair' },
      { id: 'ide_integration', status: 'ok', summary: 'Connected', detail: '' },
    ],
    autoHeal: { attempted: false, actions: [], resolvedIds: [] },
  };
  const { root } = await mount(t, 'agy', {
    getDiagnostics: async () => structuredClone(diagPayload),
    repairDiagnostics: async () => {
      repaired++;
      diagPayload = { ok: true, overall: 'ok', checks: [{ id: 'sqlite', status: 'ok', summary: 'SQLite OK', detail: '' }], autoHeal: { attempted: false, actions: [], resolvedIds: [] } };
      return { ok: true, diagnostics: structuredClone(diagPayload) };
    },
  }, { initialView: 'settings', lang: 'ru' });
  await settle();
  const banner = root.withAttr('data-diag-alert-banner', 'sqlite')[0];
  assert.ok(banner, 'Error diagnostic banner must appear on settings home');
  const fixBtn = banner.withAttr('data-action', 'diag-banner-fix')[0];
  assert.ok(fixBtn, '1-click fix button must be present');
  assert.ok(banner.withAttr('data-action', 'diag-banner-recheck')[0], 'Re-check button must be present');
  fixBtn.click();
  await settle();
  assert.equal(repaired, 1);
  assert.equal(root.withAttr('data-diag-alert-banner').length, 0, 'Banner must disappear once diagnostics are ok');

  // Unfixable error shows re-check + send report actions
  const { root: root2 } = await mount(t, 'agy', {
    getDiagnostics: async () => ({
      ok: true,
      overall: 'error',
      checks: [{ id: 'recent_logs', status: 'error', summary: '3 errors in log', detail: 'boom', fixable: false, actionKind: 'recheck_report' }],
      autoHeal: { attempted: true, actions: [], resolvedIds: [] },
    }),
  }, { initialView: 'settings', lang: 'ru' });
  await settle();
  const banner2 = root2.withAttr('data-diag-alert-banner', 'recent_logs')[0];
  assert.ok(banner2, 'Unfixable error banner must appear');
  assert.ok(banner2.withAttr('data-action', 'diag-banner-report')[0], 'Send report shortcut must be present');
  const dismissBtn = banner2.withAttr('data-action', 'diag-banner-dismiss')[0];
  assert.ok(dismissBtn, 'Dismiss button must allow muting persistent alert banner');
  dismissBtn.click();
  await settle();
  assert.equal(root2.withAttr('data-diag-alert-banner').length, 0, 'Dismissed banner must stay hidden');
});

for (const host of ['codex', 'agy', 'opencode']) {
  test(host + ' retains simultaneous analyses, edits and progress per session', async t => {
    const A = host + ':fixture', B = host + ':other';
    let active = A, calls = 0;
    const jobs = new Map();
    const { ui, root } = await mount(t, host, {
      getOverview: async () => ({ ok: true, hostSource: host, hasAiProvider: true,
        activeSession: { sessionUid: active, projectKey: 'fixture', turnCount: 42 } }),
      getChronicle: async () => ({ ok: true, items: [] }),
      compactAnalyze: ({sessionUid}, progress) => new Promise(resolve => {
        calls++;
        jobs.set(sessionUid, { progress, finish: () => resolve({ ok: true, sessionUid, headline: sessionUid,
          theses: [], stats: {}, compiled: sessionUid, mcpRelayPrompt: sessionUid }) });
      }),
    });
    const visit = async uid => {
      active = uid;
      ui.setContext({sessionUid: uid, projectKey: 'fixture'});
      await settle();
      ui.setView('compact');
      await settle();
    };
    await visit(A);
    await visit(B);
    jobs.get(A).progress({stage:'analysis', done:3, total:7});
    jobs.get(B).progress({stage:'analysis', done:1, total:5});
    const count = () => root.withAttr('role', 'progressbar')[0]?.attrs['aria-valuenow'];
    assert.equal(count(), '1');
    await visit(A);
    assert.equal(count(), '3');
    jobs.get(B).finish();
    await settle();
    assert.equal(count(), '3');
    assert.equal(ui.state.compactData, null);
    await visit(B);
    assert.equal(ui.state.compactCompiled, B);
    ui.state.compactCustomNotes.push('B-only');
    jobs.get(A).finish();
    await settle();
    assert.equal(ui.state.compactCompiled, B);
    await visit(A);
    assert.equal(ui.state.compactCompiled, A);
    assert.equal(ui.state.compactCustomNotes.length, 0);
    await visit(B);
    assert.equal(ui.state.compactCustomNotes[0], 'B-only');
    assert.equal(calls, 2);
  });
}

test('Smart Compact reports completed parts independent of the clock and cleans up on completion', async (t) => {
  let calls = 0, finish, compiled, progress, minimized = 0, reopened = 0;
  const { ui, root, flush, timers } = await mount(t, 'codex', {
    compactAnalyze: (_, report) => { calls++; progress = report; return new Promise(resolve => { finish = resolve; }); },
    compactCompile: () => new Promise(resolve => { compiled = resolve; }),
  }, { onClose: () => minimized++, onCompactReady: () => reopened++ });
  const bar = () => root.withAttr('role', 'progressbar')[0];
  const elapsed = () => root.withAttr('role', 'timer')[0].textContent;
  const action = key => root.withAttr('data-action', key)[0];
  ui.setView('compact', { fromContext: true });
  assert.equal(bar().attrs['aria-valuenow'], undefined);
  progress({stage:'queued', done:0, total:5, ahead:3});
  assert.match(root.querySelector('.cm-sc-progress-line').children[0].textContent, /Waiting for the model · 3 ahead/);
  progress({stage:'analysis', done:1, total:5});
  assert.match(bar().attrs['aria-valuetext'], /1\/5/);
  assert.equal(root.querySelector('.cm-sc-modelbar'), undefined);
  await flush(8000);
  assert.equal(bar().attrs['aria-valuenow'], '1');
  progress({stage:'analysis', done:2, total:5});
  assert.equal(elapsed(), '8 s elapsed');
  action('context-back').click();
  await settle();
  assert.ok(!bar());
  await flush(10000);
  ui.setView('compact');
  assert.equal(calls, 1);
  assert.equal(elapsed(), '18 s elapsed');
  assert.equal(bar().attrs['aria-valuenow'], '2');
  await flush(80000);
  assert.equal(bar().attrs['aria-valuenow'], '2');
  assert.equal(elapsed(), '98 s elapsed');
  finish({ok: true, theses: []});
  await settle();
  assert.equal(bar().attrs['aria-valuenow'], undefined);
  action('compact-background').click();
  assert.equal(minimized, 1);
  assert.equal(reopened, 0);
  compiled({ok: true, stats: {}});
  await settle();
  assert.equal(reopened, 1);
  assert.equal(calls, 1);
  assert.ok(!bar());
  assert.equal(timers.size, 0);
});

test('Closing or navigating away from a running analysis cannot reopen it over another panel', async (t) => {
  let complete, reopened = 0;
  const { ui, root, timers } = await mount(t, 'agy', {
    compactAnalyze: () => new Promise(resolve => { complete = resolve; }),
  }, { onClose: () => {}, onCompactReady: () => reopened++ });
  ui.setView('compact');
  root.withAttr('data-action', 'compact-background')[0].click();
  ui.setView('search');
  complete({ok: true, theses: [], stats: {}, compiled: 'ok', mcpRelayPrompt: 'ok'});
  await settle();
  assert.equal(reopened, 0);
  assert.equal(ui.state.view, 'search');
  ui.state.compactData = null;
  ui.setView('compact');
  assert.equal(timers.size, 1);
  ui.dispose();
  complete({ok: true});
  await settle();
  assert.equal(timers.size, 0);
  assert.equal(reopened, 0);
});

test('Chat memory is local, opens on the current window, and clears a late plan when changing chats', async (t) => {
  let calls = 0, finish;
  const overview = {
    ok: true, hostSource: 'codex', hasAiProvider: true, uiPrefs: { ctxAlertThreshold: 75 },
    activeSession: { sessionUid: 'codex:fixture' },
    contextUsage: {
      available: true, tokensUsed: 900, contextLimit: 1000, percent: 90,
      inputTokens: 800, cacheReadTokens: 400, cacheHitRate: 50, outputTokens: 100,
      xray: { baseTokens: 200, chatTokens: 300, toolsTokens: 400, mediaTokens: 0, estimated: true },
    },
  };
  const { ui, root } = await mount(t, 'codex', {
    getOverview: async () => overview,
    getChronicle: async () => ({ ok: true, items: [] }),
    compactAnalyze: async ({ sessionUid }) => {
      calls++;
      assert.equal(sessionUid, 'codex:fixture');
      return new Promise(resolve => { finish = resolve; });
    },
  });
  const action = name => root.withAttr('data-action', name)[0];
  const categories = () => root.withAttr('data-ctx-category').map(n => n.attrs['data-ctx-category']);
  root.withAttr('data-page', 'connections')[0].click();
  root.withAttr('data-page', 'memory')[0].click();
  root.withAttr('data-page', 'context')[0].click();
  await settle();
  assert.deepEqual(categories(), ['base', 'chat', 'tools', 'media']);
  assert.equal(root.withAttr('data-threshold')[0].attrs['data-threshold'], '75');
  assert.equal(root.withAttr('data-metric', 'cmCtxFresh')[0].children.at(-1).textContent, '400');
  action('context-expand').click();
  assert.deepEqual(categories(), ['tools', 'chat', 'base', 'media']);
  assert.equal(calls, 0);
  action('context-compact').click();
  action('context-back').click();
  await settle();
  assert.equal(action('context-expand').attrs['aria-expanded'], 'true');
  action('context-compact').click();
  assert.equal(calls, 1);
  overview.activeSession = { sessionUid: 'codex:new' };
  overview.contextUsage = { available: true, tokensUsed: 80, contextLimit: 1000, percent: 8 };
  ui.setContext({ sessionUid: 'codex:new' });
  await settle();
  finish({ ok: true, headline: 'Stale response' });
  await settle();
  assert.equal(ui.state.compactData, null);
  assert.equal(ui.state.compactLoading, false);
  assert.equal(ui.state.view, 'context');
  assert.deepEqual(categories(), []);
  assert.equal(root.withAttr('data-metric').length, 0);
  assert.ok(action('context-expand'));
  action('context-expand').click();
  assert.equal(action('context-expand').attrs['aria-expanded'], 'true');
  assert.equal(calls, 1);
});

test('Search settings return to the previous query and an update is available without opening More', async (t) => {
  const { ui, root } = await mount(t, 'codex');
  ui.state.searchQuery = 'saved query';
  ui.setView('search');
  root.withAttr('data-action', 'search-settings')[0].click();
  assert.equal(ui.state.settingsTab, 'search');
  root.withAttr('aria-label', UI_STRINGS.en.back)[0].click();
  assert.equal(ui.state.view, 'search');
  assert.equal(ui.state.searchQuery, 'saved query');
  ui.state.overview.updateState = { updateAvailable: true, latestVersion: '2.0' };
  ui.setView('settings', { settingsTab: 'preferences' });
  assert.equal(root.withAttr('data-page', 'updates').length, 1);
});

test('Settings expose the same main routes with native additions only for the active host', async t => {
  for (const host of ['codex', 'agy', 'opencode', 'claude', 'kiro']) {
    const { ui, root } = await mount(t, host);
    const actions = id => root.withAttr('data-action', id);
    const page = id => root.withAttr('data-page', id)[0].click();
    const back = () => root.withAttr('aria-label', UI_STRINGS.en.back)[0].click();
    assert.equal(ui.state.settingsTab, 'preferences');
    for (const id of ['tools', 'languages', 'chat', 'models', 'connections', 'search', 'maintenance',
      'updates', 'wizard', 'feedback', 'about']) assert.equal(root.withAttr('data-page', id).length, 1, id);
    for (const id of ['enable-auto-memory', 'open-wrapped', 'donate', 'star']) assert.equal(actions(id).length, 1, id);
    assert.equal(actions('diag-run').length + actions('diag-report-toggle').length, 0);
    page('chat');
    assert.equal(root.withAttr('data-agy-settings').length, host === 'agy' ? 1 : 0);
    back();
    page('connections');
    page('memory');
    assert.deepEqual(root.withAttr('data-page').map(n => n.attrs['data-page']), ['find', 'history', 'manage', 'context']);
    back();
    assert.equal(ui.state.settingsTab, 'connections');
    back();
    page('maintenance');
    for (const id of ['diag-run', 'diag-repair', 'open-wizard']) assert.equal(actions(id).length, 1, id);
    assert.equal(actions('diag-report-toggle').length, 0);
    page('updates');
    back();
    assert.equal(ui.state.settingsTab, 'maintenance');
    back();
    page('about');
    for (const id of ['release-notes', 'info-guide', 'info-tour', 'info-uninstall-toggle']) assert.equal(actions(id).length, 1, id);
    page('updates');
    back();
    assert.equal(ui.state.settingsTab, 'about');
    page('feedback');
    assert.equal(actions('diag-report-toggle').length, 1);
    assert.equal(actions('diag-send-direct').length, 0);
  }
});

test('The settings reminder explains missing automatic memory only while it is off', async t => {
  const { ui, root } = await mount(t, 'kiro');
  const ov = ui.state.overview;
  ov.uiPrefs = { wizardDeferred: true };
  ov.activeSession.projectLabel = 'Sample project';
  const hasText = text => root.all().some(n => n.textContent === text);
  ui.render();
  assert.ok(hasText('Kiro · Sample project'));
  assert.ok(hasText(UI_STRINGS.en.setupPendingHint));
  assert.equal(root.withAttr('data-action', 'resume-setup').length, 1);
  assert.equal(root.withAttr('data-action', 'enable-auto-memory').length, 0);
  ov.config.chronicle.injectMode = 'every_turn';
  ui.render();
  assert.ok(!hasText(UI_STRINGS.en.setupPendingHint));
  assert.ok(hasText(UI_STRINGS.en.autoWorking));
  root.withAttr('data-action', 'resume-setup')[0].click();
  assert.equal(ui.state.view, 'wizard');
  assert.equal(ui.state.wizardTargetIde, 'kiro');
});

test('About shows release notes for the selected channel as plain text with a link to the product', async t => {
  for (const host of ['codex', 'agy']) {
    const targets = [];
    const { ui, root } = await mount(t, host, { openExternal: url => targets.push(url) });
    const notes = '<b>One change</b>';
    ui.state.overview.updateState = { channel: 'stable', changelog: notes, latestVersion: '1.2.3' };
    ui.setView('settings', { settingsTab: 'about' });
    const release = () => root.withAttr('data-action', 'release-notes')[0];
    assert.equal(release().tag, 'details');
    assert.ok(release().all().some(n => n.textContent === notes));
    ui.state.overview.uiPrefs = { updateChannel: 'beta' };
    ui.render();
    assert.equal(release().tag, 'button');
    release().click();
    await settle();
    assert.equal(targets.length, 1);
    assert.ok(targets[0].endsWith(host === 'agy' ? '/antigravity-features-v2/releases' : '/crossmem/releases'));
  }
});

test('Appearance edits stay independent, restore on failure, and keep language and thresholds intact', async t => {
  const writes = [], opened = [];
  let fail = true;
  const { ui, root } = await mount(t, 'codex', {
    saveUiPrefs: async patch => { writes.push(patch); return { ok: !fail }; },
    openHiddenTool: name => opened.push(name),
  });
  const page = id => root.withAttr('data-page', id)[0].click();
  const pref = key => root.withAttr('data-pref', key)[0];
  const back = () => root.withAttr('aria-label', UI_STRINGS[ui.state.lang].back)[0].click();
  const toggle = async (key, checked) => {
    pref(key).handlers.change({ target: { checked } });
    await settle();
  };
  page('tools');
  await toggle('showBookmarksButton', false);
  assert.ok(pref('showBookmarksButton').checked);
  fail = false;
  await toggle('showBookmarksButton', false);
  assert.ok(!pref('showBookmarksButton').checked);
  assert.ok(pref('bookmarksEnabled').checked);
  assert.deepEqual(Object.keys(writes.at(-1)), ['showBookmarksButton']);
  back();
  page('hidden-bookmarks');
  await settle();
  assert.deepEqual(opened, ['bookmarks']);
  page('languages');
  assert.equal(root.withAttr('data-lang').length, UI_LANGS.length);
  root.withAttr('data-lang', 'ru')[0].click();
  await settle();
  assert.equal(ui.state.lang, 'ru');
  assert.equal(root.withAttr('data-lang', 'ru')[0].attrs['aria-pressed'], 'true');
  back();
  page('chat');
  assert.equal(pref('ctxAlertThreshold').attrs.min, '50');
  assert.equal(pref('ctxAlertThreshold').attrs.max, '95');
  assert.equal(pref('ctxAlertThreshold').attrs.step, '5');
  await toggle('ctxAutoAlert', false);
  assert.equal(pref('ctxAlertThreshold'), undefined);
  back();
  page('tools');
  root.withAttr('data-action', 'reset-tools')[0].click();
  await settle();
  assert.ok(pref('showBookmarksButton').checked);
  assert.ok(!('lang' in writes.at(-1) || 'ctxAutoAlert' in writes.at(-1) || 'updateChannel' in writes.at(-1)));
});

test('All locales render settings, update warnings and wizard choices from the same dictionary', async t => {
  const views = read('../src/ui/settings.js') + read('../src/ui/wizard.js');
  const used = new Set([...views.matchAll(/\bt\('(pref[A-Z]\w+)'/g)].map(match => match[1]));
  assert.deepEqual(used, new Set(Object.keys(UI_STRINGS.en).filter(k => /^pref[A-Z]/.test(k))));
  assert.equal(UI_STRINGS.ru.prefStableTag, 'Стабильный');
  assert.equal(UI_STRINGS.ru.prefBetaTag, 'Бета');
  assert.doesNotMatch(views, /\btr\(|state\.lang === 'ru'/);
  for (const { code } of UI_LANGS) {
    const labels = UI_STRINGS[code];
    for (const key of used) {
      assert.ok(Object.hasOwn(labels, key) && labels[key].trim() === labels[key], code + '.' + key);
      if (code !== 'en' && UI_STRINGS.en[key].length > 20) {
        assert.notEqual(labels[key], UI_STRINGS.en[key], code + '.' + key);
      }
    }
    const agy = { detected: true, mcpConfigured: false, mcpState: 'missing' };
    const prefs = { lang: code, updateChannel: 'stable', autoUpdate: true };
    const overview = { ok: true, hostSource: 'agy', uiPrefs: prefs, desktopApps: { antigravity: agy } };
    const { root, ui } = await mount(t, 'agy', {
      getOverview: async () => overview,
      setupIde: async () => assert.fail('Translating a page must not connect an IDE'),
    });
    const check = (...keys) => {
      const text = root.all().map(n => n.textContent).filter(Boolean).join('\n');
      for (const key of keys) assert.ok(text.includes(labels[key].replace('{ide}', 'AntiGravity')), code + '.' + key);
    };
    const page = settingsTab => ui.setView('settings', { settingsTab });
    await ui.loadOverview(true);
    check('prefTools', 'prefAgyLanguage', 'prefConnectMcp', 'prefStableTag', 'prefWizard');
    page('updates');
    check('prefFeaturesScope', 'prefStable', 'prefBeta', 'prefBetaAuto', 'prefAutoStable');
    prefs.updateChannel = 'beta';
    prefs.autoUpdate = false;
    ui.render();
    check('prefNoDowngrade', 'prefAutoBeta');
    assert.ok(!root.all().some(n => n.textContent?.includes(labels.prefBetaAuto)));
    agy.mcpState = 'invalid';
    page('preferences');
    check('prefBetaTag', 'prefMcpInvalid');
    agy.mcpState = 'missing';
    root.withAttr('data-action', 'open-wizard')[0].click();
    check('prefHowToUse', 'prefAdvanced', 'prefLater', 'prefAuto', 'prefOnDemand');
    root.withAttr('data-wizard-mode', 'every_turn')[0].click();
    check('prefAutoConsent', 'prefAlsoMcp');
    root.withAttr('data-action', 'wiz-back')[0].click();
    root.withAttr('data-wizard-mode', 'on_demand')[0].click();
    check('prefDisableAuto', 'prefNeedMcp');
  }
});

test('Manual checks preserve the selected channel and never install a release', async t => {
  const checks = [], installs = [];
  const { root } = await mount(t, 'agy', {
    saveUiPrefs: async () => ({ ok: true }),
    checkUpdate: async ch => {
      checks.push(ch);
      return checks.length === 1 ? { ok: false, error: 'offline' } : { ok: true, updateAvailable: true, latestVersion: '10' };
    },
    applyUpdate: async ch => { installs.push(ch); return { ok: true }; },
  });
  root.withAttr('data-page', 'updates')[0].click();
  root.withAttr('data-channel', 'beta')[0].click();
  await settle();
  assert.deepEqual(checks, []);
  const check = async () => { root.withAttr('data-action', 'check-update')[0].click(); await settle(); };
  await check();
  assert.equal(root.withAttr('role', 'alert')[0].textContent, 'offline');
  assert.equal(root.withAttr('data-action', 'apply-update').length, 0);
  await check();
  assert.deepEqual(checks, ['beta', 'beta']);
  assert.equal(root.withAttr('data-action', 'apply-update').length, 1);
  root.withAttr('data-channel', 'stable')[0].click();
  await settle();
  assert.equal(root.withAttr('data-action', 'apply-update').length, 0);
  assert.deepEqual(installs, []);
});

test('Kiro wizard connects MCP and requires a usable recorder for the selected IDE before finishing', async t => {
  const calls = [];
  const kiro = { detected: true, mcpConfigured: false };
  const recorder = { engine: '', sourceEnabled: true, recordEnabled: true };
  const ov = { ok: true, hostSource: 'codex', desktopApps: { kiro }, hasAiProvider: true,
    config: { profiles: {}, chronicle: { provider: 'off' } }, uiPrefs: { lang: 'en' },
    recordingProfiles: { codex: { ...recorder, engine: 'cli:codex' }, kiro: recorder },
    provider: { cliTools: { agy: { installed: true } } },
    allHookStatuses: { kiro: { injectEnabled: true, hasStop: true } } };
  let success = false;
  const { ui, root } = await mount(t, 'codex', {
    getOverview: async () => ov,
    setupIde: async ide => { calls.push('setup-' + ide); kiro.mcpConfigured = true; return { ok: true }; },
    saveConfig: async patch => {
      calls.push([patch.targetIde, patch.provider || patch.injectMode]);
      if (patch.provider) recorder.engine = patch.provider;
      return { ok: true };
    },
    testProvider: async patch => {
      calls.push(['probe', patch.targetIde, patch.provider]);
      return { ok: success, error: success ? '' : 'probe failed' };
    },
  });
  const by = name => root.withAttr('data-action', name);
  const press = name => by(name)[0].click();
  await ui.loadOverview(true);
  press('open-wizard');
  root.withAttr('data-target-ide', 'kiro')[0].click();
  root.withAttr('data-wizard-mode', 'every_turn')[0].click();
  assert.ok(root.all().some(n => /Kiro through MCP/.test(n.textContent)));
  press('wiz-apply-mode');
  await settle();
  assert.deepEqual(calls, ['setup-kiro', ['kiro', 'every_turn']]);
  assert.equal(by('wiz-finish').length, 0);
  press('wiz-record-cli:agy');
  await settle();
  assert.equal(by('wiz-finish').length, 0);
  assert.equal(root.withAttr('role', 'alert').length, 1);
  assert.deepEqual(calls.at(-1), ['probe', 'kiro', 'cli:agy']);
  success = true;
  press('wiz-record-cli:agy');
  await settle();
  assert.deepEqual(calls.at(-1), ['kiro', 'cli:agy']);
  assert.equal(by('wiz-finish').length, 1);
  ov.allHookStatuses.kiro.hasStop = false;
  ui.render();
  assert.equal(by('wiz-finish').length, 0);
});

test('Wizard keeps close, defer and confirmed setup distinct and writes only the chosen profile', async t => {
  const writes = [];
  let fail = false;
  const { ui, root } = await mount(t, 'codex', {
    saveUiPrefs: async patch => { writes.push(patch); return { ok: !fail }; },
    saveConfig: async patch => { writes.push(patch); return { ok: true }; },
    setupIde: async id => ({ ok: id === 'opencode' }),
  });
  const press = id => root.withAttr('data-action', id)[0].click();
  press('open-wizard');
  press('wiz-close');
  assert.equal(writes.length, 0);
  press('open-wizard');
  press('wiz-auto-mem-later');
  await settle();
  assert.deepEqual({ ...writes[0] }, { targetIde: 'codex', wizardDeferred: true, wizardCompleted: false, wizardResume: 'start' });
  press('open-wizard');
  root.withAttr('data-target-ide', 'opencode')[0].click();
  root.withAttr('data-wizard-mode', 'on_demand')[0].click();
  assert.equal(writes.length, 1);
  press('wiz-apply-mode');
  await settle();
  assert.deepEqual({ ...writes[1] }, { targetIde: 'opencode', injectMode: 'on_demand' });
  fail = true;
  press('wiz-finish');
  await settle();
  assert.equal(ui.state.view, 'wizard');
  assert.notEqual(ui.state.overview.config?.profiles?.opencode?.ui?.wizardCompleted, true);
  fail = false;
  press('wiz-finish');
  await settle();
  assert.equal(ui.state.view, 'settings');
  assert.deepEqual({ ...writes.at(-1) }, { targetIde: 'opencode', wizardDeferred: false, wizardCompleted: true, wizardResume: 'start' });
});

test('a completed auto profile shows a repair action for a missing recorder or Stop, never for on-demand access', async t => {
  const profile = { ui: {wizardCompleted:true}, chronicle: {injectMode:'every_turn'} };
  const rec = { engine:'', recordEnabled:true, sourceEnabled:true };
  const hooks = { injectEnabled:true, hasStop:true };
  const overview = { ok:true, hostSource:'kiro', config:{profiles:{kiro:profile}},
    recordingProfiles:{kiro:rec}, allHookStatuses:{kiro:hooks}, uiPrefs:{},
    activeSession:{sessionUid:'kiro:fixture',projectKey:'fixture'} };
  const {root, ui} = await mount(t, 'kiro', { getOverview:async () => overview }, { initialView:'chronicle' });
  const check = async expected => {
    await ui.loadOverview(true);
    assert.equal(ui.state.view, 'chronicle');
    assert.equal(root.withAttr('data-action', 'resume-setup').length, expected);
  };
  await check(1);
  rec.engine = 'ollama';
  await check(0);
  hooks.hasStop = false;
  await check(1);
  profile.chronicle.injectMode = 'on_demand';
  await check(0);
});

test('setup follows the selected IDE even with a configured provider and resumes the deferred step', async t => {
  const config = { profiles: { codex: { ui: { wizardCompleted: true } } },
    chronicle: { provider: 'openrouter' }, ui: { wizardCompleted: true } };
  const overview = { ok:true, hostSource:'kiro', hasAiProvider:true, config,
    uiPrefs: config.ui, activeSession:{sessionUid:'kiro:fixture',projectKey:'fixture'} };
  const writes = [];
  const {root, ui} = await mount(t, 'kiro', {
    getOverview: async () => overview,
    saveUiPrefs: async patch => { writes.push(patch); return {ok:true}; },
  });
  await ui.loadOverview(true);
  const press = action => root.withAttr('data-action', action)[0].click();
  press('resume-setup');
  root.withAttr('data-wizard-mode', 'every_turn')[0].click();
  press('wiz-auto-mem-later');
  await settle();
  assert.equal(writes[0].targetIde, 'kiro');
  assert.equal(writes[0].wizardResume, 'connect_auto');
  press('resume-setup');
  assert.equal(ui.state.wizardStep, 2);
  assert.equal(ui.state.wizardMode, 'every_turn');
  assert.equal(config.profiles.codex.ui.wizardCompleted, true);
});

test('beta integrations stay selectable without a setup banner on primary hosts regardless of release channel', async t => {
  for (const hostSource of ['agy', 'codex', 'claude', 'opencode']) {
    const overview = { ok: true, hostSource, uiPrefs: { lang: 'en', updateChannel: hostSource === 'agy' ? 'beta' : 'stable' },
      desktopApps: { kiro: { detected: true } },
      config: { profiles: { [hostSource]: { ui: { wizardCompleted: true } } }, chronicle: {} } };
    const { root, ui } = await mount(t, hostSource, {
      getOverview: async () => overview, setupIde: () => assert.fail('unexpected setup'),
      getDiagnostics: async () => ({ ok: true, overall: 'ok', checks: [{ id: 'ide_integration', status: 'ok',
        readiness: Object.fromEntries(['kiro'].map(id => [id, { read: 'missing', write: 'missing' }])) }] }),
    });
    await ui.loadOverview(true);
    root.withAttr('data-page', 'connections')[0].click();
    assert.equal(root.withAttr('data-action', 'connect-new-ides').length, 0);
    assert.equal(root.withAttr('data-beta-ide', 'kiro').length, 1, 'kiro');
    for (const id of ['agy', 'codex', 'claude', 'opencode']) assert.equal(root.withAttr('data-beta-ide', id).length, 0, id);
    ui.setView('settings', { settingsTab: 'maintenance' });
    await settle();
    const row = root.withAttr('data-health-ide', 'kiro')[0];
    assert.equal(row.withAttr('data-beta-ide', 'kiro').length, 1, 'kiro');
    assert.ok(!row.all().some(node => node.tag === 'button'), 'kiro');
    ui.setView('wizard');
    for (const id of ['agy', 'codex', 'opencode', 'claude', 'kiro']) {
      const button = root.withAttr('data-target-ide', id)[0];
      assert.ok(button, id);
      assert.equal(button.withAttr('data-beta-ide', id).length, Number(id === 'kiro'), id);
    }
  }
});

test('MCP files and history without a client do not trigger onboarding or display Connected', async t => {
  const overview = { ok:true, hostSource:'codex', uiPrefs:{lang:'ru'}, desktopApps: {
    kiro: { detected:false, settingsAvailable:true, mcpConfigured:true },
    claude: { detected:false, codeDetected:false, codeSettingsAvailable:true,
      codeMcpConfigured:true, mcpConfigured:true, codeHistoryAvailable:true },
  }, config:{ profiles:{codex:{ui:{wizardCompleted:true}}}, chronicle:{} } };
  const { root, ui } = await mount(t, 'codex', {
    getOverview: async () => overview, setupIde: () => assert.fail('unexpected setup'),
  });
  await ui.loadOverview(true);
  root.withAttr('data-page', 'connections')[0].click();
  assert.equal(root.withAttr('data-action', 'connect-new-ides').length, 0);
  const rows = root.all().filter(n => n.className.split(' ').includes('cm-prov-row'));
  for (const name of ['Kiro', 'Claude Code']) {
    const row = rows.find(item => item.all().some(n => n.textContent?.startsWith(name)));
    assert.ok(row && !row.className.includes('active'), name);
    assert.ok(row.all().some(n => n.textContent === UI_STRINGS[ui.state.lang].ideSettingsOnly));
  }
});

test('Claude Desktop offers MCP without changing Claude Code hooks', async t => {
  const writes = [];
  const overview = { ok:true, hostSource:'claude', claudeVariant:'desktop',
    desktopApps: {claude:{ detected:true, desktopDetected:true, codeDetected:true, codeMcpConfigured:true }},
    config: { profiles:{}, chronicle:{} } };
  const {root, ui} = await mount(t, 'claude', {
    getOverview: async () => overview,
    setupIde: async target => { writes.push(target); return {ok:true}; },
    saveConfig: async () => assert.fail('Desktop must not change Code hooks'),
  });
  await ui.loadOverview(true);
  root.withAttr('data-action','open-wizard')[0].click();
  assert.equal(root.withAttr('data-wizard-mode','every_turn').length, 0);
  root.withAttr('data-wizard-mode','on_demand')[0].click();
  root.withAttr('data-action','wiz-apply-mode')[0].click();
  await settle();
  assert.deepEqual(writes, ['claude-desktop']);
});

test('diagnostics retry targets just the selected turn for every host', async t => {
  for (const host of ['agy','codex','claude','opencode','kiro']) {
    const retried = [];
    const reason = host === 'codex' ? 'invalid_fact_target' : 'timeout';
    const {root, ui} = await mount(t, host, {
      getTurnJobs: async params => ({ ...params, ok: true, total: 2, nextOffset:null,
        counts: { failed:1, pending:0, awaiting_final:0 },
        jobs: [{turnId:'old',status:'failed',reason,canRetry:true}, {turnId:'new',status:'ok'}] }),
      retryTurnJob: async params => { retried.push({...params}); return { ok:true }; },
    });
    ui.setView('settings',{settingsTab:'maintenance'});
    await settle();
    if (host === 'codex') assert.ok(root.all().some(node => node.textContent === UI_STRINGS.en.jobMissingFact));
    assert.equal(root.withAttr('data-action','job-retry').length, 1);
    root.withAttr('data-action','job-retry')[0].click();
    await settle();
    assert.deepEqual(retried, [{ sessionUid: host + ':fixture', projectKey:'fixture', hostSource:host, retryTurnId:'old' }]);
  }
});

test('AntiGravity wizard and diagnostics verify MCP setup and leave a disabled server alone', async t => {
  const app = { detected: true, mcpConfigured: false };
  const ov = { ok: true, hostSource: 'agy', desktopApps: { antigravity: app }, uiPrefs: {},
    hookStatus: { ide: 'agy', injectEnabled: true }, config: { chronicle: {} } };
  const calls = [];
  let reportReads = 0, overviewReads = 0, allow = false;
  const { root, ui } = await mount(t, 'agy', {
    getOverview: async () => { overviewReads++; return ov; },
    getDiagnostics: async () => {
      reportReads++;
      return { ok: true, overall: app.mcpConfigured ? 'ok' : 'warn', checks: app.mcpConfigured ? [] :
        [{ id: 'ide_integration', status: 'warn', repairAction: 'connect_agy_mcp' }] };
    },
    setupIde: async id => {
      calls.push(id);
      app.mcpConfigured = allow;
      return { ok: true, desktopApps: { antigravity: app } };
    },
    saveConfig: async patch => { calls.push(patch.injectMode); return { ok: true }; },
  });
  const press = id => root.withAttr('data-action', id)[0].click();
  await ui.loadOverview(true);
  press('open-wizard');
  root.withAttr('data-wizard-mode', 'every_turn')[0].click();
  assert.ok(root.all().some(n => /AntiGravity through MCP/.test(n.textContent)));
  press('wiz-apply-mode');
  await settle();
  assert.deepEqual(calls, ['antigravity']);
  assert.equal(ui.state.wizardStep, 2);
  assert.equal(root.withAttr('role', 'alert').length, 1);
  allow = true;
  press('wiz-apply-mode');
  await settle();
  assert.deepEqual(calls, ['antigravity', 'antigravity', 'every_turn']);
  assert.equal(ui.state.wizardStep, 3);
  press('wiz-close');
  app.mcpConfigured = allow = false;
  root.withAttr('data-page', 'maintenance')[0].click();
  await settle();
  const reads = [overviewReads, reportReads];
  press('connect-agy-mcp');
  await settle();
  assert.equal(root.withAttr('role', 'alert').length, 1);
  assert.ok(overviewReads > reads[0] && reportReads > reads[1]);
  app.mcpDisabled = true;
  ui.render();
  assert.equal(root.withAttr('data-action', 'connect-agy-mcp').length, 0);
  press('open-wizard');
  root.withAttr('data-wizard-mode', 'every_turn')[0].click();
  press('wiz-apply-mode');
  await settle();
  assert.deepEqual(calls.slice(3), ['antigravity', 'every_turn']);
});

test('AntiGravity menu offers missing MCP after setup or deferral without overwriting invalid settings', async t => {
  for (const wizardCompleted of [true, false]) {
    const agy = { detected: true, mcpConfigured: false, mcpState: 'missing' };
    const overview = { ok: true, hostSource: 'agy', desktopApps: { antigravity: agy },
      uiPrefs: { lang: 'ru', wizardCompleted, wizardDeferred: !wizardCompleted },
      hookStatus: { ide: 'agy', injectEnabled: true }, config: { chronicle: { injectMode: 'every_turn' } } };
    const calls = [];
    const { root, ui } = await mount(t, 'agy', {
      getOverview: async () => overview,
      setupIde: async id => {
        calls.push(id);
        Object.assign(agy, { mcpState: 'configured', mcpConfigured: true });
        return { ok: true, desktopApps: { antigravity: agy } };
      },
      saveConfig: async () => ({ ok: true }),
    });
    await ui.loadOverview(true);
    const connect = () => root.withAttr('data-action', 'connect-agy-mcp');
    assert.equal(ui.state.settingsTab, 'preferences');
    assert.equal(connect().length, 1);
    assert.deepEqual(calls, []);
    connect()[0].click();
    await settle();
    assert.equal(connect().length, 0);
    Object.assign(agy, { mcpState: 'invalid', mcpConfigured: false });
    ui.render();
    const protectedView = () => {
      assert.equal(connect().length, 0);
      assert.ok(root.all().some(n => /mcp_config\.json.+Файл оставлен без изменений/.test(n.textContent)));
    };
    protectedView();
    for (const settingsTab of ['connections', 'maintenance']) {
      ui.setView('settings', { settingsTab });
      protectedView();
      assert.equal(root.withAttr('data-action', 'connect-new-ides').length, 0);
    }
    root.withAttr('data-action', 'open-wizard')[0].click();
    protectedView();
    assert.equal(root.withAttr('data-wizard-mode', 'on_demand').length, 0);
    root.withAttr('data-wizard-mode', 'every_turn')[0].click();
    protectedView();
    root.withAttr('data-action', 'wiz-apply-mode')[0].click();
    await settle();
    assert.deepEqual(calls, ['antigravity']);
  }
});

test('Codex registration, review and automatic recheck preserve recording preference and never grant trust', async (t) => {
  const calls = [];
  let state = 'not_installed';
  let onReturn;
  const { root, window, flush } = await mount(t, 'codex', {
    verifyCodexHooks: async ({ force }) => {
      calls.push(force ? 'forced' : 'probe');
      return { ok: true, state, wantAutoInject: state !== 'not_installed', installedComplete: state !== 'not_installed' };
    },
    saveConfig: async (patch) => {
      calls.push({ ...patch });
      state = 'awaiting_trust';
      return { ok: true };
    },
    openCodexHookReview: async (options) => {
      calls.push(options.refreshHooks ? 'review new' : 'review existing');
      onReturn = options.onReturn;
      return true;
    },
  });
  const button = () => root.withAttr('data-action', 'enable-auto-memory')[0];
  assert.equal(button().textContent, UI_STRINGS.en.autoEnable);
  button().click();
  await settle();
  assert.deepEqual(calls, ['probe', { targetIde: 'codex', injectMode: 'every_turn' }, 'forced', 'review new']);
  assert.equal(button().textContent, UI_STRINGS.en.autoConfirm);
  onReturn();
  await flush();
  assert.equal(button().textContent, UI_STRINGS.en.autoConfirm);
  button().click();
  await settle();
  assert.equal(calls.at(-1), 'review existing');
  state = 'trusted_unverified';
  onReturn();
  window.dispatchEvent(new Event('focus'));
  await flush();
  const connectionStatus = () => root.withAttr('data-page', 'connections')[0].querySelector('.cm-muted').textContent;
  assert.equal(button(), undefined);
  assert.equal(connectionStatus(), UI_STRINGS.en.codexState_trusted_unverified);
  assert.equal(calls.filter((x) => x === 'forced').length, 3, 'focus and close are debounced');
  state = 'active_verified';
  window.dispatchEvent(new Event('focus'));
  await flush();
  assert.equal(button(), undefined);
  assert.equal(connectionStatus(), UI_STRINGS.en.autoWorking);
  root.withAttr('data-page', 'connections')[0].click();
  assert.equal(root.withAttr('data-action', 'verify-codex-hooks').length, 1);
  assert.equal(calls.filter((x) => typeof x === 'object').length, 1);
});

test('Surfaces without native navigation show a single read-only Codex hint after registration', async (t) => {
  const { root } = await mount(t, 'codex', {
    verifyCodexHooks: async () => ({ ok: true, state: 'awaiting_trust', wantAutoInject: true, installedComplete: true }),
  });
  const indicator = root.querySelector('.cm-auto-state');
  assert.equal(indicator.all().filter((n) => n.tag === 'button').length, 0);
  assert.equal(root.withAttr('data-memory-state').length, 1);
  assert.equal(indicator.withAttr('data-memory-state', 'awaiting_trust')[0].textContent, UI_STRINGS.en.codexState_awaiting_trust);
  assert.equal(indicator.all().filter((n) => n.textContent === UI_STRINGS.en.autoFallback).length, 1);
});

test('A focus refresh preserves an in-progress press on the memory action', async (t) => {
  const { root, window, flush } = await mount(t, 'codex', {
    verifyCodexHooks: async () => ({ ok: true, state: 'awaiting_trust', wantAutoInject: true, installedComplete: true }),
    openCodexHookReview: async () => true,
  });
  const button = root.withAttr('data-action', 'enable-auto-memory')[0];
  const query = root.querySelector.bind(root);
  root.querySelector = (selector) => selector === '.cm-auto-state button:active' ? button : query(selector);
  window.dispatchEvent(new Event('focus'));
  await flush();
  assert.equal(root.withAttr('data-action', 'enable-auto-memory')[0], button);
});

test('Failed Codex navigation gives one quiet hint and retries through settings', async (t) => {
  const attempts = [];
  const { root } = await mount(t, 'codex', {
    verifyCodexHooks: async () => ({ ok: true, state: 'awaiting_trust', wantAutoInject: true, installedComplete: true }),
    openCodexHookReview: async ({ refreshHooks }) => { attempts.push(refreshHooks); return false; },
  });
  root.withAttr('data-action', 'enable-auto-memory')[0].click();
  await settle();
  const indicator = root.querySelector('.cm-auto-state');
  assert.equal(indicator.all().filter((n) => n.tag === 'button').length, 1);
  assert.equal(indicator.all().filter((n) => n.textContent === UI_STRINGS.en.autoFallback).length, 1);
  assert.equal(root.withAttr('data-banner', 'codex-trust').length, 0);
  assert.equal(root.withAttr('data-action', 'verify-codex-hooks').length, 0);
  root.withAttr('data-action', 'enable-auto-memory')[0].click();
  await settle();
  assert.deepEqual(attempts, [false, true]);
});

test('Smart Compact header and entire action dock stay outside the scrollable thesis feed', async (t) => {
  for (const host of ['codex', 'agy']) {
    const { ui, root, css } = await mount(t, host);
    ui.state.compactData = {
      ok: true, mediaItems: [{ id: 'media' }],
      theses: Array.from({ length: 50 }, (_, i) => ({ id: String(i), title: 'Note ' + i })),
    };
    ui.setView('compact');
    const panel = root.querySelector('.cm-sc-ready');
    const feed = panel.querySelector('.cm-sc-scroll');
    const dock = panel.querySelector('.cm-sc-dock');
    assert.equal(panel.children[0], panel.querySelector('.cm-sticky-hdr'));
    assert.equal(panel.children.at(-2), feed);
    assert.equal(panel.children.at(-1), dock);
    assert.equal(feed.withAttr('data-thesis-id').length, 50);
    for (const action of ['add-compact-note', 'move-new-chat', 'compact-this-chat']) {
      assert.equal(dock.withAttr('data-action', action).length, 1);
    }
    for (const key of ['scReset', 'scShowText', 'scShortRelayTitle']) {
      assert.ok(dock.all().some((n) => n.textContent === UI_STRINGS.en[key]), key);
    }
    assert.equal(dock.withAttr('type', 'checkbox').length, 1);
    assert.equal(dock.querySelector('.cm-sc-add-row').children.length, 2, 'add note and media count');
    assert.match(css, /\.cm-panel\.cm-sc-ready\s*\{[^}]*overflow:\s*hidden/);
    assert.match(css, /\.cm-sc-scroll\s*\{[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/);
    assert.match(css, /\.cm-sc-ready\s*>\s*:not\(\.cm-sc-scroll\)\s*\{[^}]*flex:\s*none/);
    feed.scrollTop = 510;
    dock.withAttr('data-action', 'add-compact-note')[0].click();
    assert.equal(root.querySelector('.cm-sc-scroll').scrollTop, 510);
    assert.equal(root.querySelector('.cm-sc-dock').withAttr('type', 'text').length, 1);
  }
});

const sibling = '../../antigravity-features-v2/';
const snapshot = sibling + 'localization_injected.js';
if (fs.existsSync(new URL(sibling + 'src/topbar-ui.js', import.meta.url))) {
  test('Features checks release metadata for the current channel without invoking its installer', async () => {
    const topbar = read(sibling + 'src/topbar-ui.js');
    assert.match(topbar, /checkUpdate:\s*checkGithubRemoteVersion,/);
    const check = topbar.match(/async function checkGithubRemoteVersion\([^]*?\n    \}/)?.[0];
    assert.ok(check);
    const urls = [];
    let unavailable = false;
    const ctx = vm.createContext({
      window: {}, AGY_GITHUB_REPO: 'fixture', currentLocalVersion: '1.0.0', updateChannel: 'stable',
      controlDisposed: false, AbortSignal,
      compareSemverClient: (a, b) => a.localeCompare(b, undefined, { numeric: true }),
      renderVersionState: () => {},
      updateState: () => ({ ok: true, latestVersion: ctx.latestGithubVersion }),
      fetch: async url => {
        urls.push(url.split('?')[0]);
        const beta = url.includes('/beta/');
        return { ok: !beta || !unavailable, json: async () => ({ version: beta ? '1.2.0' : '1.1.0' }) };
      },
    });
    const run = vm.runInContext('(' + check + ')', ctx);
    const base = 'https://raw.githubusercontent.com/fixture/';
    assert.equal((await run('stable')).latestVersion, '1.1.0');
    assert.deepEqual(urls.splice(0), [base + 'main/version.json']);
    ctx.updateChannel = 'beta';
    assert.equal((await run('beta')).latestVersion, '1.2.0');
    assert.deepEqual(urls.splice(0), [base + 'main/version.json', base + 'beta/version.json']);
    unavailable = true;
    assert.equal((await run('beta')).ok, false);
    assert.deepEqual(urls.splice(0), [base + 'main/version.json', base + 'beta/version.json']);
    assert.equal((await run('stable')).ok, false);
    assert.equal(urls.length, 0);
  });
}
if (process.env.CROSSMEM_REQUIRE_AGY || (fs.existsSync(new URL(snapshot, import.meta.url)) && read(snapshot).includes(uiBundle.start))) {
  test('AntiGravity bundles the exact same renderer, browser dictionary and native host adapter', () => {
    const built = uiBundle.createAgyDelivery()(read(sibling + 'localization_injected.js')).content;
    const adapter = read('../src/agy_adapter.js').trim();
    assert.equal(built.split('function mountCrossmemUnifiedUi(').length, 2);
    assert.ok(built.includes(source), 'CrossMem must deliver the current unified_ui.js');
    assert.ok(built.includes(bundle), 'CrossMem must deliver the current the dictionary');
    assert.ok(built.includes(adapter), 'CrossMem must deliver the current the adapter');
    assert.match(adapter, /mountCrossmemUnifiedUi\(adapter,\s*\{\s*hostSource:\s*'agy'/);
    assert.match(adapter, /renderAgyChatSettings/);
  });
}

test('Desktop hosts share panelController and switch views synchronously before reveal (zero flicker)', async () => {
  const desktopSrc = read('../src/desktop_ui.js');
  const httpSrc = read('../src/http_adapter.js');
  const agySrc = read('../src/agy_adapter.js');
  const codexSrc = read('../src/codex_topbar_runtime.js');

  assert.match(agySrc, /window\.crossmemDesktop\.panelController\(/, 'agy_adapter.js must delegate panel lifecycle to desktop_ui.panelController');
  assert.match(codexSrc, /desktop\.panelController\(/, 'codex_topbar_runtime.js must delegate panel lifecycle to desktop_ui.panelController');
  if (fs.existsSync(new URL(sibling + 'src/topbar-ui.js', import.meta.url))) {
    const topbar = read(sibling + 'src/topbar-ui.js');
    const handlers = topbar.match(/handlers:\s*\{[\s\S]*?\n\s*\},/)?.[0] || '';
    assert.ok(handlers, 'topbar-ui.js must define topbar action handlers');
    assert.doesNotMatch(handlers, /chronicle\([^)]*\)\s*\{[^}]*closePopup\(/, 'chronicle handler must not close the shared panel before switching views');
    assert.doesNotMatch(handlers, /search\([^)]*\)\s*\{[^}]*closePopup\(/, 'search handler must not close the shared panel before switching views');
  }

  const events = [];
  const docListeners = new Map();
  let resolveOverview = null;
  let hostEl = null;
  let hiddenValue = true;
  const makeBtn = (id) => ({
    id,
    nodeType: 1,
    attrs: {},
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    contains(t) { return t === this; },
    getBoundingClientRect: () => ({ left: 400, right: 440, bottom: 32, top: 4, width: 40, height: 28 }),
    focus() {},
  });
  const btnCtx = makeBtn('agy-ctx-mini-bar');
  const btnChronicle = makeBtn('agy-chronicle-topbar-btn');
  const btnOutside = makeBtn('unrelated-node');

  const document = {
    getElementById(id) {
      if (id === 'agy-ctx-mini-bar') return btnCtx;
      if (id === 'agy-chronicle-topbar-btn') return btnChronicle;
      return null;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    body: { appendChild() {} },
    documentElement: { classList: { contains: () => false } },
    createElement(tag) {
      const el = {
        tag,
        style: { setProperty() {} },
        dataset: {},
        attrs: {},
        scrollTop: 0,
        offsetWidth: 560,
        setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
        attachShadow() { return { append() {} }; },
        querySelector() { return null; },
        remove() {},
      };
      if (tag === 'div' && !hostEl) {
        hostEl = el;
        Object.defineProperty(el, 'hidden', {
          get() { return hiddenValue; },
          set(v) {
            hiddenValue = Boolean(v);
            events.push(`hidden:${hiddenValue}:dom=${state.renderedView}:dataset=${el.dataset.view || ''}`);
          },
        });
      }
      return el;
    },
  };

  const state = { view: '', renderedView: '', lang: 'ru', settingsTab: 'memory', compactLoading: false };
  const window = {
    addEventListener() {},
    CROSSMEM_I18N: { strings: UI_STRINGS },
    mountCrossmemUnifiedUi(_adapter, opts) {
      state.view = opts.initialView;
      events.push(`mount:${opts.initialView}`);
      return {
        state,
        render() {
          state.renderedView = state.view;
          events.push(`render:${state.view}`);
        },
        init() {
          state.renderedView = state.view;
          events.push(`init:${state.view}`);
          return Promise.resolve();
        },
        setView(v) {
          state.view = v;
          state.renderedView = v;
          opts.onStateSync?.({ view: v, compactLoading: false, setupPending: false });
          events.push(`setView:${v}`);
          return true;
        },
        loadOverview() {
          events.push(`loadOverview:start:${state.view}`);
          return new Promise((resolve) => { resolveOverview = () => { events.push(`loadOverview:done:${state.view}`); resolve(); }; });
        },
        setLang(l) { state.lang = l; },
      };
    },
  };

  const mountAgy = vm.runInNewContext(
    desktopSrc + '\n' + httpSrc + '\n' + agySrc + '\nmountAgyCrossmemPanel',
    {
      URL, URLSearchParams, window, document, AbortController,
      fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }),
      installCrossmemUi() {}, innerWidth: 1200, innerHeight: 800, getComputedStyle: () => ({}),
    },
  );

  let panel;
  panel = mountAgy({
    getActiveConversationId: () => 'conv-1',
    getSavedLanguage: () => 'ru',
    isViewingBtwBranch: () => false,
    toolkit: {
      closePopovers(opts) { if (!opts?.keepPanel) panel?.close(); },
      getSettings: () => ({}),
      getLastContextData() {},
      usesCoreSettings: () => false,
    },
    updateState: () => ({}),
    onDiagnostic() {},
  });

  // 1. First open directly to 'chronicle' must NEVER mount or show 'settings'
  events.length = 0;
  await panel.open('chronicle', btnChronicle);
  assert.equal(state.renderedView, 'chronicle');
  const firstShow = events.find((e) => e.startsWith('hidden:false:'));
  assert.equal(firstShow, 'hidden:false:dom=chronicle:dataset=chronicle');
  assert.ok(!events.some((e) => e.includes('settings')), `settings must never flash on first open: ${events.join(', ')}`);

  // 2. Switch to 'context', then back to 'chronicle': DOM must switch synchronously BEFORE hidden=false,
  //    even while background loadOverview() has NOT resolved yet.
  await panel.open('context', btnCtx);
  assert.equal(panel.isOpen('context'), true);
  assert.equal(btnCtx.attrs['aria-expanded'], 'true');

  // Pointerdown on another owned topbar button must NOT blink-close the open panel.
  events.length = 0;
  for (const fn of docListeners.get('pointerdown') || []) {
    fn({ target: btnChronicle, composedPath: () => [btnChronicle] });
  }
  assert.equal(panel.isOpen('context'), true, 'pointerdown on chronicle button must not pre-close context panel');
  assert.equal(hiddenValue, false);

  // Now click opens chronicle while loadOverview stays pending.
  const openChroniclePromise = panel.open('chronicle', btnChronicle);
  assert.equal(state.view, 'chronicle');
  assert.equal(state.renderedView, 'chronicle', 'chronicle DOM must render synchronously before loadOverview finishes');
  assert.equal(hostEl.dataset.view, 'chronicle');
  assert.equal(btnCtx.attrs['aria-expanded'], 'false');
  const revealEvents = events.filter((e) => e.startsWith('hidden:false:'));
  assert.ok(revealEvents.length >= 1 && revealEvents.every((e) => e === 'hidden:false:dom=chronicle:dataset=chronicle'),
    `stale context must never be visible on reveal: ${events.join(', ')}`);
  resolveOverview?.();
  await openChroniclePromise;

  // 3. Clicking the same active trigger toggles the panel closed.
  await panel.open('chronicle', btnChronicle);
  assert.equal(panel.isOpen(), false);
  assert.equal(hiddenValue, true);

  // 4. Reopening after close from 'context' -> 'chronicle' also reveals 'chronicle' synchronously with zero stale frame.
  await panel.open('context', btnCtx);
  panel.close();
  events.length = 0;
  const reopenPromise = panel.open('chronicle', btnChronicle);
  assert.equal(state.renderedView, 'chronicle');
  assert.equal(events.find((e) => e.startsWith('hidden:false:')), 'hidden:false:dom=chronicle:dataset=chronicle');
  resolveOverview?.();
  await reopenPromise;

  // 5. Pointerdown on an unrelated outside element still closes the panel.
  for (const fn of docListeners.get('pointerdown') || []) {
    fn({ target: btnOutside, composedPath: () => [btnOutside] });
  }
  assert.equal(panel.isOpen(), false);
  panel.dispose();
});

test('Single-source desktop UI guard: slash menu, welcome & star toasts live solely in desktop_ui.js', () => {
  const desktopSrc = read('../src/desktop_ui.js');
  const codexSrc = read('../src/codex_topbar_runtime.js');

  assert.match(codexSrc, /desktop\.smartCompactSlash\(/, 'codex_topbar_runtime.js must reuse desktop.smartCompactSlash');
  assert.match(codexSrc, /desktop\.welcomeToast\(/, 'codex_topbar_runtime.js must reuse desktop.welcomeToast');
  assert.match(codexSrc, /desktop\.starToast\(/, 'codex_topbar_runtime.js must reuse desktop.starToast');
  for (const forbidden of [
    /function\s+matchSmartCompactSlashPrefix\s*\(/,
    /const\s+SMART_COMPACT_CMD_RE\s*=/,
    /const\s+NATIVE_SMART_COMPACT_OPT_RE\s*=/,
  ]) {
    assert.doesNotMatch(codexSrc, forbidden, `codex_topbar_runtime.js must not duplicate slash matcher (${forbidden})`);
  }

  if (fs.existsSync(new URL(sibling + 'src/toolkit-features.js', import.meta.url))) {
    const agyFeatSrc = read(sibling + 'src/toolkit-features.js');
    assert.match(agyFeatSrc, /desktop\.smartCompactSlash\(/, 'toolkit-features.js must reuse desktop.smartCompactSlash');
    assert.match(agyFeatSrc, /desktop\.welcomeToast\(/, 'toolkit-features.js must reuse desktop.welcomeToast');
    assert.match(agyFeatSrc, /desktop\.starToast\(/, 'toolkit-features.js must reuse desktop.starToast');
    assert.match(agyFeatSrc, /desktop\.formatStarReceipt\(/, 'toolkit-features.js must reuse desktop.formatStarReceipt');
    for (const forbidden of [
      /function\s+matchSmartCompactSlashPrefix\s*\(/,
      /function\s+buildAgyStarReceiptBody\s*\(/,
      /const\s+SMART_COMPACT_CMD_RE\s*=/,
      /const\s+NATIVE_SMART_COMPACT_OPT_RE\s*=/,
    ]) {
      assert.doesNotMatch(agyFeatSrc, forbidden, `toolkit-features.js must not duplicate shared desktop logic (${forbidden})`);
    }
  }

  // Behavioral check of shared formatStarReceipt, welcomeToast, starToast, and smartCompactSlash.matchPrefix
  const makeNode = (tag) => {
    const classes = new Set();
    const attrs = {};
    const handlers = {};
    const node = {
      tag,
      children: [],
      style: {},
      textContent: '',
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return attrs[k]; },
      append(...items) { this.children.push(...items); },
      appendChild(item) { this.children.push(item); return item; },
      replaceChildren(...items) { this.children = items; },
      addEventListener(type, fn) { handlers[type] = fn; },
      click() { handlers.click?.({ stopPropagation() {}, preventDefault() {} }); },
      remove() {},
      all() { return [this, ...this.children.flatMap((c) => (c.all ? c.all() : []))]; },
    };
    return node;
  };
  const winListeners = [];
  const win = {
    addEventListener(type, fn, opts) { winListeners.push({ type, fn, signal: opts?.signal }); },
    innerWidth: 1200,
    innerHeight: 800,
  };
  const doc = {
    body: makeNode('body'),
    createElement: makeNode,
    querySelectorAll: () => [],
  };
  vm.runInNewContext(desktopSrc, { window: win, document: doc, AbortController, setTimeout, clearTimeout });
  const desktop = win.crossmemDesktop;

  // 1. formatStarReceipt
  const receipt = desktop.formatStarReceipt(
    { receipt: { searchCount: 14, avgSearchMs: 11, agentMcpCalls: 9, cardsCount: 5 } },
    UI_STRINGS.en,
    { includeDualHint: true, fallbackBody: 'fallback' },
  );
  assert.match(receipt, /14/);
  assert.match(receipt, /11/);
  assert.match(receipt, /9/);
  assert.match(receipt, /5/);
  assert.equal(desktop.formatStarReceipt(null, UI_STRINGS.en, { fallbackBody: 'fallback' }), 'fallback');

  // 2. smartCompactSlash prefix matching & clean dispose
  const slash = desktop.smartCompactSlash({ mountTarget: doc.body, id: 'test-slash' });
  assert.deepEqual({ ...slash.matchPrefix('/sma') }, { exact: false, defaultIdx: 0 });
  assert.deepEqual({ ...slash.matchPrefix('/smartcompact') }, { exact: true, defaultIdx: 0 });
  assert.deepEqual({ ...slash.matchPrefix('/smartcompact au') }, { exact: false, defaultIdx: 1 });
  assert.deepEqual({ ...slash.matchPrefix('/smartcompact auto') }, { exact: true, defaultIdx: 1 });
  assert.equal(slash.matchPrefix('/other'), null);
  assert.equal(slash.matchPrefix('/sm\nline2'), null);
  assert.equal(winListeners.length, 7);
  slash.dispose();
  assert.ok(winListeners.every((l) => l.signal?.aborted), 'slash.dispose() must abort all 7 capture listeners');

  // 3. welcomeToast & starToast shared lifecycle
  const started = [];
  const dismissed = [];
  const welcome = desktop.welcomeToast({
    agy: true,
    onStart: () => started.push(true),
    onDismiss: (defer) => dismissed.push(defer),
  });
  welcome.update({ show: true, labels: UI_STRINGS.ru });
  assert.equal(welcome.isOpen(), true);
  const wStartBtn = welcome.el.all().find((n) => n.id === 'agy-wlt-start');
  assert.ok(wStartBtn);
  wStartBtn.click();
  assert.equal(started.length, 1);
  assert.equal(welcome.isOpen(), false);

  const starActions = [];
  const star = desktop.starToast({
    agy: false,
    onDismiss: (payload) => starActions.push(payload),
  });
  star.update({ show: true, both: true, labels: UI_STRINGS.en });
  assert.equal(star.isOpen(), true);
  star.showThanks('Thanks!', 5000);
  assert.equal(star.isShowingThanks(), true);
  star.hide();
  assert.equal(star.isShowingThanks(), false);
  assert.equal(star.isOpen(), false);
});

// Only opt in with an explicit native CLI path. Never search a real installation,
// read user credentials or exercise a permission-changing command.
const nativeBin = process.env.CROSSMEM_TEST_CODEX_BIN;
if (nativeBin) {
  test('Native Codex hooks/list sees four untrusted entries in an isolated profile', async () => {
    assert.ok(path.isAbsolute(nativeBin) && fs.existsSync(nativeBin));
    await import('./isolate-home.js');
    const { configureCodexHooks, probeCodexHooksVerification } = await import('../src/setup.js');
    const { DEFAULT_CONFIG } = await import('../src/config.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-fresh-profile-'));
    try {
      const hooksPath = path.join(dir, 'hooks.json');
      configureCodexHooks('every_turn', { hooksPath, backup: false });
      const cfg = { ...DEFAULT_CONFIG, chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn' } };
      const result = await probeCodexHooksVerification({ cfg, codexHome: dir, hooksPath, locksDir: dir, codexBin: nativeBin });
      assert.equal(result.probedLive, true, result.probeError);
      assert.equal(result.state, 'awaiting_trust');
      assert.equal(result.untrustedCount, 4);
      assert.equal(result.trustedCount, 0);
      assert.equal(result.enabledCount, 4);
    } finally {
      // The CLI may still be closing its SQLite handles after the RPC completes.
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    }
  });
}
