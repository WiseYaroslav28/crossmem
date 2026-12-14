import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { setImmediate as settle } from 'node:timers/promises';
import uiBundle from '../src/ui_bundle.cjs';
import { renderBrowserI18nScript, UI_STRINGS } from '../src/ui_i18n.js';

const script = new vm.Script(renderBrowserI18nScript() + '\n' + uiBundle.unifiedSource());
const labels = UI_STRINGS.ru;

function draft(fullText) {
  return {
    projectKey: 'project', sessionUid: 'codex:one', scopeSessionUid: 'codex:one', source: 'codex',
    title: 'Handoff: Plan', layer2Summary: 'Brief', fullText,
    canonFacts: ['Fact'], nextSteps: ['Next'], linkedFiles: ['test.js'], linkedMedia: ['media'],
  };
}
const savedCard = card => ({ ok: true, card: { layer3: { fullText: card.fullText } } });

// Only the DOM used by the production controller. All host operations are in memory.
class Element {
  children = [];
  style = { setProperty() {} };
  classList = { add() {} };
  setAttribute(key, value) { this[key] = value; }
  addEventListener(key, handler) { this[key] = handler; }
  append(...nodes) { this.children.push(...nodes); }
  prepend(...nodes) { this.children.unshift(...nodes); }
  appendChild(node) { this.append(node); }
  set innerHTML(_) { this.replaceChildren(); }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelector(selector) {
    if (selector.startsWith('#') && this.id === selector.slice(1)) return this;
    if (selector === '[data-compact-status]' && 'data-compact-status' in this) return this;
    if (selector === '[placeholder]' && this.placeholder) return this;
    if (this['data-action'] && selector === '[data-action="' + this['data-action'] + '"]') return this;
    for (const node of this.children) {
      const result = node.querySelector?.(selector);
      if (result) return result;
    }
  }
}

async function mount(t, opts = {}) {
  const root = new Element();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    head: new Element(), body: new Element(),
    createElement: () => new Element(), createDocumentFragment: () => new Element(),
    createTextNode: textContent => ({ textContent }),
  });
  script.runInNewContext({
    window, document, AbortController, navigator: { language: 'ru' },
    setTimeout() {}, clearTimeout() {},
  });
  const hostSource = opts.host || 'codex';
  const overview = (sessionUid = hostSource + ':one') => ({
    ok: true, hostSource, hasAiProvider: true, uiPrefs: { lang: 'ru' },
    activeSession: { sessionUid, projectKey: 'project' },
  });
  const calls = { saves: [], sends: [], moves: 0, analyses: 0, closes: 0, reads: 0 };
  const api = {
    async getOverview({ sessionUid }) { ++calls.reads; return overview(sessionUid); },
    async getChronicle() { return { ok: true }; },
    async compactAnalyze() {
      ++calls.analyses;
      return {
        ok: true, theses: [{ id: 'point', title: 'Plan' }], compiled: '/compact fixture',
        handoffMarkdown: 'Prepared text', mcpRelayPrompt: 'relay', stats: {},
        handoffDraft: opts.draft || draft('Prepared text'),
      };
    },
    isChatBusy: opts.busy || (() => false),
    compactInputIssue: opts.inputIssue,
    compactDelivery: hostSource === 'codex' ? 'native' : 'draft',
    moveToNewChat() { ++calls.moves; return { ok: true }; },
    compactCompile: opts.compile,
    saveCard(card) {
      calls.saves.push(card);
      return opts.save ? opts.save(card) : savedCard(card);
    },
    sendToChat(text, meta) {
      calls.sends.push({ text, ...meta });
      return opts.send ? opts.send() : { ok: true, triggered: true, message: 'Started!' };
    },
  };
  const ui = window.mountCrossmemUnifiedUi(api, {
    root, initialView: 'compact', hostSource, hideTopbar: true, onClose() { ++calls.closes; },
  });
  t.after(() => ui.dispose());
  await ui.init(overview());
  return {
    ui, calls, root, button: () => root.querySelector('[data-action="compact-this-chat"]'),
    status: () => root.querySelector('[data-compact-status]'),
    toast: () => document.body.querySelector('#cm-toast')?.textContent,
  };
}

test('an initially busy Codex chat never starts analysis or queues a future click', async t => {
  let busy = true;
  const f = await mount(t, { busy: () => busy });
  const analyze = f.root.querySelector('[data-action="compact-analyze"]');
  const refresh = f.root.querySelector('[data-action="compact-refresh"]');
  assert.ok(analyze.disabled && refresh.disabled);
  assert.equal(f.status().textContent, labels.scCodexBusy);
  analyze.click();
  refresh.click();
  assert.equal(f.calls.analyses, 0);
  assert.equal(f.calls.saves.length + f.calls.sends.length, 0);
  busy = false;
  f.ui.refreshCompactAction();
  assert.equal(f.calls.analyses, 0);
  assert.ok(!analyze.disabled && !refresh.disabled);
  assert.equal(f.status().hidden, true);
  analyze.click();
  await settle();
  assert.equal(f.calls.analyses, 1);
  assert.ok(f.button());
});

test('becoming busy preserves the existing editor but blocks refresh and native compaction', async t => {
  let busy = false;
  const f = await mount(t, { busy: () => busy });
  busy = true;
  f.ui.refreshCompactAction();
  const refresh = f.root.querySelector('[data-action="compact-refresh"]');
  assert.ok(refresh.disabled);
  refresh.click();
  assert.equal(f.calls.analyses, 1);
  assert.equal(f.status().textContent, labels.scCodexBusy);
  assert.ok(f.button().disabled);
  await f.button().click(); // guard a click delivered after the host became busy
  assert.equal(f.calls.saves.length, 0);
  assert.equal(f.calls.sends.length, 0);
  f.root.querySelector('[data-action="add-compact-note"]').click();
  assert.equal(f.ui.state.compactShowAddNote, true);
  const original = f.button();
  busy = false;
  f.ui.refreshCompactAction();
  assert.equal(f.button(), original, 'the host event must not replace the editor');
  assert.equal(f.button().disabled, false);
  assert.equal(f.status().hidden, true);
  busy = true;
  await original.click();
  assert.equal(f.calls.saves.length, 0);
  assert.equal(f.calls.sends.length, 0);
});

test('Codex never overwrites a draft that appeared during checkpoint persistence', async t => {
  let input = '', finish;
  const f = await mount(t, {
    inputIssue: uid => { assert.equal(uid, 'codex:one'); return input; },
    save: () => new Promise(resolve => { finish = resolve; }),
  });
  const pending = f.button().click();
  input = 'draft';
  finish(savedCard(f.calls.saves[0]));
  await pending;
  assert.equal(f.calls.sends.length, 0);
  assert.equal(f.status().textContent, labels.scCodexSaved + ' ' + labels.scCodexDraft);
  assert.ok(f.button().disabled);
  input = '';
  f.ui.refreshCompactAction();
  assert.ok(!f.button().disabled && f.status().hidden);
  assert.equal(f.calls.sends.length, 0);
  await f.button().click();
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.sends.length, 1);
});

test('busy during a save blocks submission, then retry reuses the confirmed session checkpoint', async t => {
  let busy = false, finish;
  const f = await mount(t, { busy: () => busy, save: () => new Promise(resolve => { finish = resolve; }) });
  const pending = f.button().click();
  assert.ok(f.button().disabled);
  await f.button().click();
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.saves[0].scopeSessionUid, 'codex:one');
  busy = true;
  finish(savedCard(f.calls.saves[0]));
  await pending;
  assert.equal(f.calls.sends.length, 0);
  assert.equal(f.status().textContent, labels.scCodexSaved + ' ' + labels.scCodexBusy);
  busy = false;
  f.ui.refreshCompactAction();
  await f.button().click();
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.sends[0].checkpointSaved, true);
  assert.equal(f.toast(), labels.scCodexSaved + ' ' + labels.scCodexRequested);
  assert.doesNotMatch(f.toast(), /запущено|started/i);
});

test('Codex refusals preserve edits, retry sends once and a changed handoff is saved separately', async t => {
  let result = { ok: false, busy: true, triggered: false };
  const f = await mount(t, { busy: () => false, send: () => result });
  f.ui.state.compactEditedTitles.point = 'Custom title';
  await f.button().click();
  assert.equal(f.status().textContent, labels.scCodexSaved + ' ' + labels.scCodexBusy);
  result = { ok: false, rejected: true, triggered: false, message: 'Started!' };
  await f.button().click();
  assert.equal(f.status().textContent, labels.scCodexSaved + ' ' + labels.scCodexRejected);
  assert.equal(f.calls.saves.length, 1);
  assert.equal(f.calls.reads, 0);
  assert.equal(f.calls.closes, 0);
  assert.equal(f.toast(), undefined);
  assert.equal(f.ui.state.view, 'compact');
  assert.equal(f.ui.state.compactEditedTitles.point, 'Custom title');
  assert.ok(!f.button().disabled);
  f.ui.state.compactDraft = draft('Revised text');
  let finish;
  result = new Promise(resolve => { finish = resolve; });
  const retry = f.button().click();
  await settle();
  assert.ok(f.button().disabled);
  await f.button().click();
  finish({ ok: true, triggered: true });
  await retry;
  assert.equal(f.calls.sends.length, 3);
  assert.deepEqual(f.calls.saves.map(x => x.fullText), ['Prepared text', 'Revised text']);
  assert.equal(f.calls.analyses, 1);
  assert.equal(f.toast(), labels.scCodexSaved + ' ' + labels.scCodexRequested);
});

test('unconfirmed checkpoint keeps the editor and blocks /compact until confirmed', async t => {
  let saved = false;
  const f = await mount(t, {
    save: card => saved ? savedCard(card) : { ok: false },
    send: () => ({ ok: saved, rejected: !saved, triggered: saved }),
  });
  await f.button().click();
  assert.equal(f.status().textContent, labels.scCheckpointFailed);
  assert.equal(f.calls.sends.length, 0);
  saved = true;
  await f.button().click();
  assert.equal(f.calls.saves.length, 2);
  assert.deepEqual(f.calls.sends.map(x => x.checkpointSaved), [true]);
  const failed = await mount(t, { save: () => { throw Error('offline'); } });
  await failed.button().click();
  assert.equal(failed.status().textContent, labels.scCheckpointFailed);
  assert.equal(failed.calls.sends.length, 0);
  const oldBridge = await mount(t, { save: () => savedCard({ fullText: 'truncated' }) });
  await oldBridge.button().click();
  assert.equal(oldBridge.status().textContent, labels.scCheckpointFailed);
  assert.equal(oldBridge.calls.sends.length, 0);
});

test('Codex saves all approved points separately from the brief and rejects a stale session', async t => {
  const text = 'Selected point\n'.repeat(500) + 'Final approved edit';
  const f = await mount(t, { draft: { ...draft(text), topicId: 'unknown-id' } });
  await f.button().click();
  const [card] = f.calls.saves;
  assert.equal(card.checkpoint, true);
  assert.equal(card.topicId, undefined);
  assert.equal(card.fullText, text);
  assert.equal(card.layer2Summary, 'Brief');
  assert.equal(card.sessionUid, 'codex:one');
  assert.equal(card.source, 'codex');
  assert.equal(card.enforceScopeSessionUid, 'codex:one');
  for (const field of ['canonFacts', 'nextSteps', 'linkedFiles', 'linkedMedia']) {
    assert.deepEqual(card[field], draft(text)[field]);
  }
  assert.equal(f.calls.sends[0].handoffMarkdown, text);
  const stale = await mount(t, { draft: { ...draft(text), sessionUid: 'codex:other' } });
  await stale.button().click();
  assert.equal(stale.calls.saves.length + stale.calls.sends.length, 0);
  assert.equal(stale.status().textContent, labels.scCheckpointFailed);
});

test('submitting during edits waits for the newest compiled checkpoint and ignores older output', async t => {
  const edits = [];
  const f = await mount(t, {
    compile: () => new Promise(resolve => edits.push(text => resolve({
      ok: true, compactPrompt: '/compact ' + text, handoffMarkdown: text, handoffDraft: draft(text),
    }))),
  });
  for (const note of ['first', 'second']) {
    f.root.querySelector('[data-action="add-compact-note"]').click();
    const input = f.root.querySelector('[placeholder]');
    input.value = note;
    input.keydown({ key: 'Enter' });
  }
  const pending = f.button().click();
  assert.ok(f.button().disabled);
  assert.equal(f.calls.saves.length, 0);
  edits[1]('latest');
  await pending;
  edits[0]('stale');
  await settle();
  assert.equal(f.ui.state.compactHandoff, 'latest');
  assert.deepEqual(f.calls.saves.map(card => card.fullText), ['latest']);
  assert.equal(f.calls.sends[0].text, '/compact latest');
});

test('changing chats invalidates an in-flight checkpoint and a late command result', async t => {
  for (const step of ['save', 'send']) {
    let finish;
    const f = await mount(t, { [step]: () => new Promise(resolve => { finish = resolve; }) });
    const pending = f.button().click();
    await settle();
    f.ui.setContext({ sessionUid: 'codex:two' });
    finish({ ok: true, triggered: true });
    await pending;
    assert.equal(f.calls.sends.length, Number(step === 'send'));
    assert.equal(f.toast(), undefined);
    assert.equal(f.ui.state.sessionUid, 'codex:two');
  }
});

test('AntiGravity retains its own handoff and never writes a Codex checkpoint', async t => {
  const f = await mount(t, { host: 'agy', send: () => ({ ok: true, message: 'Copied' }) });
  assert.equal(f.status().hidden, true);
  await f.button().click();
  assert.equal(f.calls.saves.length, 0);
  assert.equal(f.calls.sends[0].text, '/compact fixture');
  assert.equal(f.toast(), 'Copied');
});

test('all hosts block compaction during a reply and keep a local copy when host state is unknown', async t => {
  for (const host of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
    let busy = false;
    const f = await mount(t, { host, busy: () => busy });
    busy = true;
    f.ui.refreshCompactAction();
    assert.equal(f.button().disabled, true, host);
    assert.equal(f.status().hidden, false, host);
    await f.button().click();
    await f.root.querySelector('[data-action="move-new-chat"]').click();
    busy = undefined;
    f.ui.refreshCompactAction();
    assert.equal(f.button().disabled, false);
    await f.button().click();
    await f.root.querySelector('[data-action="move-new-chat"]').click();
    assert.equal(f.calls.moves, 0, host);
    assert.equal(f.calls.saves.length, 0, host);
    assert.equal(f.calls.sends.length, 0, host);
    assert.equal(f.ui.state.compactShowRaw, true);
  }
});

test('a public short handoff copies a verified reference on every host without touching an unknown composer', async t => {
  for (const host of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
    const shared = { ...draft('Prepared text'), sessionUid: host + ':one', source: host, scopeSessionUid: '' };
    const f = await mount(t, { host, busy: () => undefined, draft: shared });
    f.ui.state.compactShortRelay = true;
    await f.root.querySelector('[data-action="move-new-chat"]').click();
    assert.equal(f.calls.saves.length, 1, host);
    assert.equal(f.calls.saves[0].source, host);
    assert.equal(f.calls.saves[0].sessionUid, shared.sessionUid);
    assert.equal(f.calls.moves, 0, host);
    assert.equal(f.calls.sends.length, 0, host);
    assert.equal(f.ui.state.compactShowRaw, true);
  }
});

test('/smartcompact auto runs fresh analysis when missing/stale and auto-submits with autoSend', async t => {
  const fCodex = await mount(t, { host: 'codex' });
  assert.equal(fCodex.calls.analyses, 1);
  // 1) Fresh plan already exists -> autoSubmit delivers immediately without a duplicate LLM call
  fCodex.ui.setView('compact', { fromSlashCommand: true, autoSubmit: true });
  await settle();
  await settle();
  assert.equal(fCodex.calls.analyses, 1);
  assert.equal(fCodex.calls.saves.length, 1);
  assert.equal(fCodex.calls.sends.length, 1);
  assert.equal(fCodex.calls.sends[0].autoSend, true);

  // 2) Forced refresh + autoSubmit runs analyze -> compile -> auto-submit end-to-end
  const fAgy = await mount(t, { host: 'agy', send: () => ({ ok: true, inserted: false }) });
  assert.equal(fAgy.calls.analyses, 1);
  fAgy.ui.setView('compact', { fromSlashCommand: true, forceRefresh: true, autoSubmit: true });
  await settle();
  await settle();
  await settle();
  assert.equal(fAgy.calls.analyses, 2);
  assert.equal(fAgy.calls.sends.length, 1);
  assert.equal(fAgy.calls.sends[0].autoSend, true);
  assert.equal(fAgy.calls.sends[0].text, '/compact fixture');
});

test('Smart Compact action buttons keep identical order & style across all 5 IDEs with host-specific Recommended badge', async t => {
  const expectedRec = { agy: 'compact-this-chat', claude: 'compact-this-chat', opencode: 'compact-this-chat', codex: 'move-new-chat', kiro: 'move-new-chat' };
  for (const [host, recAction] of Object.entries(expectedRec)) {
    const f = await mount(t, { host });
    const moveBtn = f.root.querySelector('[data-action="move-new-chat"]');
    const compactBtn = f.root.querySelector('[data-action="compact-this-chat"]');
    assert.ok(moveBtn && compactBtn, host);
    assert.equal(moveBtn.className, 'cm-btn sm cm-sc-action-btn', `${host}: move button uses uniform action style`);
    assert.equal(compactBtn.className, 'cm-btn sm cm-sc-action-btn', `${host}: compact button uses identical action style`);
    assert.equal(moveBtn['data-recommended'], recAction === 'move-new-chat' ? 'true' : 'false', `${host}: move recommended`);
    assert.equal(compactBtn['data-recommended'], recAction === 'compact-this-chat' ? 'true' : 'false', `${host}: compact recommended`);
  }
});
