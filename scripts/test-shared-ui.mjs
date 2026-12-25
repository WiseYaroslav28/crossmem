// Optional browser regression check. Run with local Chrome and Playwright available
// to Node (or NODE_PATH): node scripts/test-shared-ui.mjs. No live profiles/daemon.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderBrowserI18nScript, UI_STRINGS } from '../src/ui_i18n.js';
import uiBundle from '../src/ui_bundle.cjs';
import { IDE_IDS } from '../src/ide_registry.js';

const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--disable-background-networking'],
});
const script = (name) => fileURLToPath(new URL('../src/' + name, import.meta.url));

async function capture(locator, name, options = {}) {
  const dir = process.env.CROSSMEM_TEST_SCREENSHOTS;
  if (dir) await locator.screenshot({ path: path.join(dir, name + '.png'), animations: 'disabled', ...options });
}

async function mount(host, srcDir) {
  const page = await browser.newPage({ offline: true, locale: 'ru-RU' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.setContent(`<!doctype html><html lang="ru"><body style="margin:0;background:#121318">
    <header></header><main><form>
      <button type="button" data-composer-navigation-target="reasoning">Model</button>
      <button type="button" aria-label="Проверить хуки" id="review">Review</button>
    </form></main><div id="mount" style="max-width:560px"></div></body></html>`);
  await page.addScriptTag({ content: renderBrowserI18nScript() });
  await page.addScriptTag({ content: uiBundle.desktopSource(srcDir) });
  if (host === 'codex') await page.addScriptTag({ path: script('codex_topbar_runtime.js') });
  await page.evaluate(async (hostSource) => {
    window.testState = { installed: false, approved: false, forced: 0, approvalClicks: 0, analyses: 0, usageRequests: [] };
    const mock = window.testState;
    const bookmarks = mock.bookmarks = { items: [], writes: [], deleted: [], hold: false };
    const prefs = { lang: 'ru' };
    const overview = () => ({
      ok: true, hostSource, hasAiProvider: true, version: '1.12.2', uiPrefs: { ...prefs },
      activeSession: { sessionUid: hostSource + ':test', projectKey: 'test' },
      contextUsage: mock.contextUsage,
      customProvider: {connections:[{id:'conn_qwen',protocol:'openai-compat',label:'Local GPU',
        baseUrl:'http://127.0.0.1:8088/v1',liveModel:'qwen-test'}]},
      cliTools: {agy:{installed:true,liveModels:true,models:[{id:'gemini-4-hydrogen-low'},{id:'gemini-4-neon-medium'}]}},
      config: { chronicle: { injectMode: mock.installed ? 'every_turn' : 'on_demand',
        routing: { enabled: true, cliEnabled: ['agy'], cliModels: { agy: 'gemini-4-hydrogen-low' } } } },
    });
    const adapter = {
      ...(hostSource === 'opencode' ? {compactDelivery:'checkpoint',sendToChat:()=>{mock.sent=true;}} : {}),
      saveUiPrefs: async patch => { Object.assign(prefs, patch); return { ok: true }; },
      getOverview: async ({ sessionUid } = {}) => {
        if (!mock.panes) return overview();
        mock.paneRequests.push(sessionUid);
        if (mock.holdUid && mock.holdUid === sessionUid) {
          mock.holdUid = null;
          await new Promise(resolve => { mock.release = resolve; });
        }
        if (mock.replyUid) {
          sessionUid = mock.replyUid;
          mock.replyUid = null;
        }
        return {
          ...overview(),
          activeSession: { sessionUid, projectKey: 'test', source: 'codex', isNewEmptyChat: !sessionUid || sessionUid === mock.emptyUid },
          contextUsage: mock.panes[sessionUid] || { available: false },
        };
      },
      subscribeContextUsage({ sessionUid }, notify) {
        mock.subscriptions = (mock.subscriptions || 0) + 1;
        if (mock.publish) mock.doubleSubscription = true;
        const publish = mock.publish = () => {
          mock.usageRequests.push(sessionUid);
          const contextUsage = structuredClone((mock.panes ? mock.panes[sessionUid] : mock.contextUsage) ?? null);
          const send = () => notify({ ok: true, sessionUid, contextUsage });
          if (sessionUid && mock.holdUsageUid === sessionUid) {
            delete mock.holdUsageUid;
            mock.releaseUsage = send;
          } else send();
        };
        return () => {
          mock.unsubscribed = (mock.unsubscribed || 0) + 1;
          if (mock.publish === publish) delete mock.publish;
        };
      },
      getContextUsage: async () => { mock.polls = (mock.polls || 0) + 1; },
      getChronicle: async ({ sessionUid } = {}) => ({ ok: true, items: [],
        memoryPolicy: { isChatIsolated: mock.isolateUid === sessionUid && !!sessionUid } }),
      saveCard: async card => {
        mock.checkpoint = card;
        mock.saves = (mock.saves || 0) + 1;
        return { ok: true, card: { layer3: { fullText: card.fullText } } };
      },
      getBookmarks: async ({ sessionUid }) => ({
        ok: true, sessionUid, items: structuredClone(bookmarks.items.filter(b => b.sessionUid === sessionUid)),
      }),
      saveBookmark: async data => {
        const request = structuredClone(data);
        bookmarks.writes.push(request);
        const hold = bookmarks.hold;
        bookmarks.hold = false;
        const wait = async () => {
          const result = await new Promise(resolve => { bookmarks.release = resolve; });
          delete bookmarks.release;
          return result;
        };
        const outcome = hold === 'write' ? await wait() : 'saved';
        if (outcome === 'denied') return { ok: false, error: 'Simulated bookmark write failure' };
        const { createOnly, deadlineAt, ...item } = request;
        if (Date.now() >= deadlineAt) return { ok: false, code: 'BOOKMARK_EXPIRED' };
        const existing = bookmarks.items.find(b => b.id === item.id);
        if (!item.id || (existing && (createOnly || item.sessionUid !== existing.sessionUid))) {
          return { ok: false, error: 'Missing or conflicting bookmark ID' };
        }
        bookmarks.items = bookmarks.items.filter(b => b.id !== item.id).concat(item);
        // The write may reach storage even when the bridge never receives an acknowledgement.
        if (outcome === 'timeout') throw new Error('Timeout');
        if (hold === 'reply') await wait();
        return { ok: true, item: structuredClone(item) };
      },
      deleteBookmark: async ({ id, sessionUid }) => {
        bookmarks.deleted.push({ id, sessionUid });
        if (bookmarks.failNextDelete) {
          bookmarks.failNextDelete = false;
          return { ok: false, error: 'Simulated bookmark delete failure' };
        }
        const existing = bookmarks.items.find(b => b.id === id);
        if (existing && existing.sessionUid !== sessionUid) return { ok: false, error: 'Wrong session' };
        bookmarks.items = bookmarks.items.filter(b => b.id !== id);
        return { ok: true, deleted: !!existing };
      },
      compactAnalyze: async ({ sessionUid }, onProgress) => {
        mock.report = onProgress;
        mock.analyses++;
        mock.analyzed = sessionUid;
        return new Promise(resolve => { mock.finish = resolve; });
      },
      compactCompile: async ({ plan }) => ({
        ok: true,
        stats: {},
        compactPrompt: 'Compiled preview',
        handoffDraft: { projectKey: 'test', sessionUid: plan?.sessionUid || (hostSource + ':test'), fullText: 'Approved plus detail', compactText: 'Approved' },
      }),
      saveConfig: async (patch) => {
        if (patch.routing) mock.savedRouting=patch.routing;
        if (patch.injectMode === 'every_turn' && patch.targetIde === hostSource) mock.installed = true;
        return { ok: true };
      },
      verifyCodexHooks: async ({ force }) => {
        if (force) mock.forced++;
        return {
          ok: true, installedComplete: mock.installed, wantAutoInject: mock.installed,
          state: mock.approved ? 'active_verified' : mock.installed ? 'awaiting_trust' : 'not_installed',
        };
      },
      renderAgyChatSettings: ({ el }) => el('div', { 'data-native-chat-settings': 'true' }),
    };
    if (hostSource === 'codex') {
      document.getElementById('review').onclick = () => {
        const dialog = document.createElement('div');
        dialog.role = 'dialog';
        dialog.innerHTML = '<h2>Проверка хуков</h2><button id="allow">Разрешить все</button>'
          + '<button id="dismiss">Закрыть</button>';
        dialog.querySelector('#allow').onclick = () => mock.approvalClicks++;
        dialog.querySelector('#dismiss').onclick = () => dialog.remove();
        document.body.append(dialog);
      };
      window.topbar = window.mountCrossmemCodexTopbar(adapter, { hostSource });
      window.ui = window.topbar.controller;
    } else {
      window.ui = window.mountCrossmemUnifiedUi(adapter, {
        root: document.getElementById('mount'), hostSource, hideTopbar: true,
      });
      await window.ui.init(overview());
      window.ui.setView('settings', { settingsTab: 'preferences' });
    }
  }, host);
  if (host === 'codex') {
    await page.waitForFunction(() => window.ui.state.overview?.ok);
    await page.locator('[data-cm-btn="settings"]').click();
  }
  return { page, errors };
}

async function checkMemory(page) {
  const action = page.locator('[data-action="enable-auto-memory"]');
  await action.click();
  await page.locator('#dismiss').waitFor();
  assert.equal(await page.locator('.cm-pop-card.open').count(), 0);
  await page.locator('#dismiss').click();
  await page.locator('.cm-pop-card.open').waitFor();
  await page.waitForFunction(() => window.testState.forced >= 2);
  assert.equal(await action.getAttribute('data-memory-state'), 'awaiting_trust');
  const tab = page.locator('[data-cm-btn="chronicle"]');
  assert.equal(await tab.innerText(), 'Память');
  assert.match(await tab.getAttribute('aria-label'), /Подтвердите в Codex/);
  assert.equal(await page.locator('.cm-auto-state .cm-muted').innerText(), 'Откроется окно Codex. Выберите только команды CrossMem.');
  await capture(page.locator('.cm-pop-card.open'), 'Codex-Memory');
  await page.locator('[data-cm-btn="settings"]').click();
  await capture(page.locator('#crossmem-codex-topbar-host'), 'Codex-Bar');
  await tab.click();
  await page.locator('.cm-panel[data-view="chronicle"]').waitFor();
  await page.locator('[data-action="chronicle-settings"]').click();
  await page.locator('[data-panel="chronicle-settings"]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-action="chronicle-settings"]').waitFor();
  assert.equal(await action.getAttribute('data-memory-state'), 'awaiting_trust');
  // The native review icon can be absent. Exercise same-window navigation and
  // the independent settings history without changing the outer chat location.
  await page.evaluate(() => {
    document.getElementById('review').hidden = true;
    window.electronBridge = {};
    window.testState.routes = [];
    const panel = document.createElement('aside');
    panel.role = 'dialog';
    panel.textContent = 'Nonmodal sidebar';
    document.body.append(panel);
    window.addEventListener('message', e => {
      if (e.source !== window || e.origin !== location.origin || e.data.type !== 'navigate-to-route') return;
      window.testState.routes.push(e.data.path);
      const dialog = document.createElement('div');
      dialog.className = 'settings-dialog';
      dialog.innerHTML = '<h2>Хуки</h2><button id="leave-settings">Закрыть</button>';
      dialog.querySelector('button').onclick = () => dialog.remove();
      document.body.append(dialog);
    });
  });
  const before = await page.evaluate(() => window.testState.forced);
  const bounds = await action.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.ui.render());
  await page.mouse.up();
  await page.locator('#leave-settings').waitFor();
  assert.deepEqual(await page.evaluate(() => window.testState.routes),
    ['/settings/hooks-settings?hostId=local&source=user']);
  assert.equal(await page.locator('.cm-pop-card.open').count(), 0);
  await page.locator('#leave-settings').click();
  await page.waitForFunction(n => window.testState.forced > n, before);
  await page.locator('.cm-pop-card.open').waitFor();
  await page.evaluate(() => { document.getElementById('review').hidden = false; });
  await action.click();
  await page.locator('#dismiss').waitFor();
  // Model an external decision. The adapter must never click either permission control.
  await page.evaluate(() => { window.testState.approved = true; });
  await page.locator('#dismiss').click();
  await page.locator('[data-memory-state="active_verified"]').waitFor();
  assert.equal(await action.count(), 0);
  assert.doesNotMatch(await tab.getAttribute('aria-label'), /Подтвердите в Codex/);
  assert.equal(await page.evaluate(() => window.testState.approvalClicks), 0);
  await page.locator('[data-cm-btn="settings"]').click();
  await page.locator('[data-settings-tab="preferences"]').waitFor();
  await page.locator('[data-page="connections"]').click();
  await page.locator('[data-page="memory"]').click();
  await page.locator('[data-memory-state="active_verified"]').waitFor();
}

async function checkContext(page) {
  // Counts from the same conversation on both sides of /compact.
  await page.evaluate(async () => {
    window.testState.contextUsage = {
      available: true, contextLimit: 512000, modelName: 'gemini-4-neon-xhigh',
      tokensUsed: 459568, percent: 90, inputTokens: 459568, cacheReadTokens: 456179,
      cacheHitRate: 99, outputTokens: 4021, xray: { estimated: true, baseTokens: 60349,
        chatTokens: 136323, toolsTokens: 229296, mediaTokens: 33600, userMsgs: 29, toolSteps: 273, totalImages: 14 },
    };
    await window.ui.loadOverview(true);
  });
  const trigger = page.locator('[data-cm-btn="context"]');
  await trigger.click();
  const panel = page.locator('[data-view="context"]');
  await panel.waitFor();
  assert.equal(await panel.locator('[data-ctx-category]').count(), 4);
  assert.equal(await panel.locator('[data-metric="cmCtxFresh"] strong').innerText(), '3.4k');
  await capture(page.locator('.cm-pop-card.open'), 'Context-before');
  await panel.locator('[data-action="context-expand"]').click();
  assert.equal(await panel.locator('[data-ctx-category]').first().getAttribute('data-ctx-category'), 'tools');
  await capture(page.locator('.cm-pop-card.open'), 'Context-detail');
  await page.evaluate(async () => {
    Object.assign(window.testState.contextUsage, {
      tokensUsed: 62968, percent: 12, inputTokens: 62968, cacheReadTokens: 0, cacheHitRate: 0, outputTokens: 645,
      xray: { estimated: true, baseTokens: 62968, chatTokens: 0, toolsTokens: 0, mediaTokens: 0 },
    });
    await window.ui.loadOverview(true);
  });
  assert.match(await panel.locator('[data-ctx-category="base"]').innerText(), /100%/);
  assert.equal(await trigger.locator('[data-cm-ctx-pct]').innerText(), '12%');
  assert.equal(await trigger.locator('[data-cm-ctx-saved]').innerText(), '−397k');
  assert.match(await panel.locator('[data-compact-savings="1"]').innerText(), /90% → 12%.*397k/);
  await capture(page.locator('.cm-pop-card.open'), 'Context-after');
  assert.equal(await page.evaluate(() => window.testState.analyses), 0);
  await panel.locator('[data-action="context-compact"]').click();
  const bar = page.locator('[role="progressbar"]');
  await bar.waitFor();
  assert.equal(await page.locator('.cm-sc-modelbar').count(), 0);
  assert.equal(await page.locator('.cm-ctx.is-analyzing').count(), 1);
  await page.mouse.click(15, 440);
  await bar.waitFor();
  assert.equal(await bar.getAttribute('aria-valuenow'), null);
  await page.evaluate(() => window.testState.report({ stage: 'analysis', done: 2, total: 5 }));
  assert.equal(await bar.getAttribute('aria-valuenow'), '2');
  assert.equal(await bar.getAttribute('aria-valuemax'), '5');
  await capture(page.locator('.cm-pop-card.open'), 'Codex-Compact-Progress');
  await page.evaluate(() => window.testState.finish({ ok: false, error: 'Test failure' }));
  await page.locator('[data-action="compact-retry"]').waitFor();
  assert.equal(await bar.count(), 0);
  assert.equal(await page.locator('.cm-ctx.is-analyzing').count(), 0);
  await page.locator('[data-action="compact-retry"]').click();
  await bar.waitFor();
  await page.locator('[data-action="compact-background"]').click();
  assert.equal(await page.locator('.cm-pop-card.open').count(), 0);
  await page.evaluate(() => window.testState.finish({ok: true, theses: [], stats: {}, compiled: 'ok', mcpRelayPrompt: 'ok'}));
  await page.locator('.cm-pop-card.open .cm-sc-ready').waitFor();
  assert.equal(await bar.count(), 0);
  await page.locator('[data-action="context-back"]').click();
  await panel.waitFor();
  assert.equal(await page.evaluate(() => window.testState.analyses), 2, 'only initial click and explicit retry');
  assert.equal(await page.evaluate(() => window.testState.analyzed), 'codex:test');
  await trigger.click();
  await page.locator('[data-cm-btn="settings"]').click();
}

async function checkCompact(page, host) {
  await page.evaluate(() => {
    const { state } = window.ui;
    state.overview.activeSession.isNewEmptyChat = false;
    state.compactSessionUid = state.sessionUid = state.hostSource + ':test';
    state.compactData = {
      ok:true, usedLlm:true, modelLabel:'Gemini Test', window:{coverage:{includedTurns:120,reviewCount:2}},
      theses: Array.from({ length: 70 }, (_, i) => ({
        id: String(i), title: 'Thesis ' + i, text: 'Content '.repeat(30),
        tag: i === 0 ? 'rule' : 'active',
        recommendedMode: i === 0 ? 'keep' : 'brief',
        reason: i === 0 ? 'Hard constraint active in this window.' : 'Useful reference context.',
        ...(i === 0 ? {
          decisionScore: 2.75,
          recommendationMeta: {
            source: 'llm', modelMode: 'brief', guard: 'tag_rule', guardFrom: 'brief',
            decisionScore: 2.75, decisionChanged: true, decisionFrom: 'brief', decisionTo: 'keep',
          },
        } : {}),
      })),
    };
    state.compactPlan = state.compactData;
    window.ui.setView('compact');
  });
  for (const [width, height] of [[1140, 780], [700, 480], [430, 560], [1280, 950]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const result = await page.locator('.cm-panel.cm-sc-ready').evaluate((panel) => {
      const list = panel.querySelector('.cm-sc-scroll');
      const header = panel.querySelector('.cm-sticky-hdr');
      const dock = panel.querySelector('.cm-sc-dock');
      const outer = panel.closest('.cm-pop-card') || panel;
      const positions = () => [header.getBoundingClientRect().top, dock.getBoundingClientRect().bottom];
      list.scrollTop = 0;
      const before = positions();
      list.scrollTop = 2000;
      return {
        before, after: positions(), scroll: list.scrollTop, listHeight: list.clientHeight,
        outerOverflow: outer.scrollHeight - outer.clientHeight,
      };
    });
    const details = host + ' ' + width + 'x' + height + ': ' + JSON.stringify(result);
    assert.deepEqual(result.before, result.after, details);
    assert.ok(result.scroll > 0 && result.listHeight > 0, details);
    assert.ok(result.before[0] >= 0 && result.before[1] <= height, details);
    assert.ok(result.outerOverflow <= 1, details);
    if (width === 1140) await capture(page.locator('.cm-panel.cm-sc-ready'), host + '-Compact');
    console.log(details);
  }
  const firstCard = page.locator('.cm-sc-card[data-thesis-id="0"]');
  await firstCard.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  assert.equal(await firstCard.locator('.cm-sc-seg-btn[data-thesis-mode="keep"][data-recommended="true"] .cm-sc-rec-dot').count(), 1);
  await firstCard.locator('.cm-sc-seg-btn[data-thesis-mode="drop"]').click();
  assert.equal(await firstCard.locator('.cm-sc-seg-btn[data-thesis-mode="keep"][data-recommended="true"]').count(), 1);
  const infoBtn = firstCard.locator('[data-action="thesis-reason-info"]');
  await infoBtn.click();
  const pop = firstCard.locator('.cm-sc-reason-pop');
  const popText = await pop.textContent();
  assert.match(popText, /Hard constraint active in this window/);
  assert.match(popText, /2\.75\/3/);
  await pop.locator('[data-action="report-compact-rec"]').click();
  await page.locator('[data-panel="diag-privacy-warn"]').waitFor();
  const noteVal = await page.locator('[data-field="diag-note"]').inputValue();
  assert.match(noteVal, /\[SmartCompact\]/);
  assert.match(noteVal, /Hard constraint active in this window/);
  assert.match(noteVal, /Thesis 0/);
  await page.locator('.cm-panel.cm-settings .cm-brand-hdr-left button.cm-icon-btn').first().click();
  await page.locator('.cm-panel.cm-sc-ready').waitFor();
}

async function checkComposerQuota(hostSource, managedSlots = false) {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  const codex = hostSource === 'codex';
  const toolbar = '<div id="footer" data-composer-footer-responsive style="display:flex">' +
    '<button type="button">+</button><button type="button" data-composer-navigation-target="reasoning">Model</button></div>';
  const editor = '<div id="editor" class="ProseMirror" role="textbox" contenteditable="true" style="height:40px"></div>';
  const composer = codex ? '<form>' + editor + toolbar + '</form>' :
    '<div data-slot="composer-face"><textarea></textarea><div id="footer" style="display:flex">' +
    '<button>Model</button><button>Send</button></div></div>';
  try {
    await page.setContent(`<!doctype html><header></header>
      <aside style="position:fixed;bottom:80px;left:0">
        <nav data-app-action-sidebar-thread-active="true"
          data-app-action-sidebar-thread-id="local:11111111-1111-4111-8111-111111111111" style="display:flex">
          <button>Codex GPT-5 conversation title</button><button>More</button>
        </nav>
      </aside>
      <main data-app-shell-main-pane style="position:fixed;bottom:40px;left:350px;width:600px">${composer}</main>`);
    await page.addScriptTag({ content: renderBrowserI18nScript() });
    await page.addScriptTag({ content: uiBundle.desktopSource() });
    await page.addScriptTag({ path: script('codex_topbar_runtime.js') });
    await page.evaluate(({ hostSource, managedSlots }) => {
      const quota = { available:true, windows:[{ shortLabel:'1w', remainingPercent:40 }] };
      window.topbar = window.mountCrossmemCodexTopbar({
        getOverview: async () => ({ ok:true, hostSource, quota, uiPrefs:{ lang:'ru' }, config:{} }),
        getChronicle: async () => ({ ok:true, items:[] }),
        getBookmarks: async () => ({ ok:true, items:[] }),
      }, { hostSource, managedSlots });
    }, { hostSource, managedSlots });
    const pill = page.locator('[data-cm-btn="quota"]');
    await pill.waitFor();
    const expectAnchor = async (footer = null) => {
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.deepEqual(await page.evaluate(() => {
        const el = window.topbar.composerQuotaHost;
        return [el.parentElement?.id ?? null, document.querySelectorAll('[data-crossmem-composer-quota]').length,
          !!document.querySelector('aside [data-crossmem-composer-quota]')];
      }), [footer, footer ? 1 : 0, false]);
      if (footer) assert.match(await pill.getAttribute('aria-label'), /Недельный лимит · Осталось 40%/);
    };
    await expectAnchor('footer');
    if (!codex) return;

    // The field disappears during dictation, but its footer can stay visible.
    await page.evaluate(() => { document.querySelector('#editor').style.display = 'none'; });
    await expectAnchor();
    await page.evaluate(() => { document.querySelector('#editor').style.display = ''; });
    await expectAnchor('footer');
    await page.evaluate(() => { document.querySelector('main form').style.opacity = '0'; });
    await expectAnchor();
    await page.evaluate(() => { document.querySelector('main form').style.opacity = ''; });
    await expectAnchor('footer');
    await page.evaluate(() => { document.querySelector('main form').style.transform = 'translateX(-200vw)'; });
    await expectAnchor();
    await page.evaluate(() => { document.querySelector('main form').style.transform = ''; });
    await expectAnchor('footer');
    await page.evaluate(() => document.querySelector('#editor').setAttribute('aria-disabled', 'true'));
    await expectAnchor();
    await page.evaluate(() => document.querySelector('#editor').removeAttribute('aria-disabled'));
    await expectAnchor('footer');
    await page.evaluate(() => { document.querySelector('#editor').remove(); });
    await expectAnchor();
    await page.evaluate(html => document.querySelector('main form').insertAdjacentHTML('afterbegin', html), editor);
    await expectAnchor('footer');
    // A stale target in a connected row must be detached without a click.
    await page.evaluate(() => document.querySelector('#footer [data-composer-navigation-target]').remove());
    await expectAnchor();
    await page.evaluate(() => { document.querySelector('main').innerHTML = '<div>Recording…</div>'; });
    await expectAnchor();
    await page.evaluate(html => {
      // Even a matching control in the history sidebar cannot own the widget.
      document.querySelector('aside').insertAdjacentHTML('beforeend', html.replaceAll('id="', 'id="decoy-'));
    }, composer);
    await expectAnchor();
    await page.evaluate(html => { document.querySelector('main').innerHTML = html; }, composer);
    await expectAnchor('footer');
    await page.evaluate(() => {
      document.querySelector('aside nav').append(window.topbar.composerQuotaHost);
    });
    await expectAnchor('footer');
    await page.evaluate(html => {
      document.querySelector('#footer').replaceWith(document.createElement('span'));
      document.querySelector('main form').insertAdjacentHTML('beforeend', html.replace('id="footer"', 'id="new-footer"'));
    }, toolbar);
    await expectAnchor('new-footer');
    // A separate native footer still shares a local wrapper with the input.
    await page.evaluate(({ editor, toolbar }) => {
      document.querySelector('main').innerHTML = '<section><form>' + editor + '</form>' + toolbar + '</section>';
    }, { editor, toolbar });
    await expectAnchor('footer');

    // A fixed-width model wrapper can have several visible children. Inserting
    // between the model name and effort button paints the pill over its label.
    await page.evaluate(() => {
      const footer = document.querySelector('#footer');
      footer.style.cssText = 'display:flex;align-items:center;gap:6px;height:40px;background:#333;color:white;font:14px Arial';
      footer.innerHTML = '<button style="margin-right:auto;width:32px">+</button>' +
        '<span id="modelGroup" style="display:flex;width:182px;flex:none;align-items:center">' +
        '<span style="width:0;position:relative;left:8px;white-space:nowrap;pointer-events:none">⚡ GPT-6.3 Astra <span style="color:#ad82ff">Ultra</span></span>' +
        '<button data-composer-navigation-target="reasoning" style="flex:none;width:182px;height:32px;background:transparent;border:0" aria-label="Model"></button>' +
        '</span><button style="width:32px">🎙</button><button style="width:32px">➤</button>';
    });
    const checkFit = async (width, mode) => {
      await page.evaluate(w => { document.querySelector('main').style.width = w + 'px'; }, width);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const result = await page.evaluate(() => {
        const host = window.topbar.composerQuotaHost;
        const button = host.shadowRoot.querySelector('button');
        const text = document.createRange();
        text.selectNodeContents(document.querySelector('#modelGroup > span:not([data-crossmem-composer-quota])'));
        const model = document.querySelector('#modelGroup').getBoundingClientRect();
        const quota = button.getBoundingClientRect();
        const footer = document.querySelector('#footer');
        const controls = [...footer.querySelectorAll('button')].map(b => b.getBoundingClientRect());
        const edge = Math.min(model.left, text.getBoundingClientRect().left);
        const full = button.querySelector('.cm-cq-cap').getBoundingClientRect().width > 0;
        return { mode: quota.width ? (full ? 'full' : 'compact') : 'hidden',
          gap: edge - quota.right, leftGap: quota.left - controls[0].right,
          clipped: controls.some(r => r.right > footer.getBoundingClientRect().right + 1),
          order: host.nextElementSibling?.id, count: footer.querySelectorAll('[data-crossmem-composer-quota]').length };
      });
      const details = width + 'px ' + JSON.stringify(result);
      assert.equal(result.mode, mode, details);
      assert.equal(result.clipped, false, details);
      if (mode !== 'hidden') {
        assert.equal(result.count, 1, details);
        assert.equal(result.order, 'modelGroup', details);
        assert.ok(result.gap >= 4 && result.leftGap >= 0, details);
      }
    };
    await checkFit(600, 'full');
    await checkFit(380, 'compact');
    await checkFit(325, 'hidden');
    await checkFit(600, 'full');
    // Some Codex layouts have no native gap and reset margins on every span.
    // At the same width there is now room for the full pill, with a safe gap.
    await page.addStyleTag({ content: '#footer { gap:0 !important } #footer span { margin:0 }' });
    await checkFit(380, 'full');
    await checkFit(600, 'full');
    await capture(page.locator('#footer'), 'Codex-Quota-Geometry');
    console.log('Codex quota fits beside the complete model selector at wide and narrow widths.');
  } finally {
    await page.evaluate(() => window.topbar?.destroy());
    await page.close();
    assert.deepEqual(errors, []);
  }
}

async function checkCodexBookmarks(page, main, side) {
  const mainUid = 'codex:' + main, sideUid = 'codex:' + side;
  const anchor = { main: 'Решение для основного чата', side: 'Вопрос в боковом чате' };
  await page.evaluate(texts => {
    window.topbar.close();
    for (const key of ['main', 'side']) {
      const list = document.createElement('div');
      list.className = 'thread-scroll-container';
      list.style.cssText = 'position:fixed;top:160px;height:360px;width:43vw;overflow:auto;left:' +
        (key === 'main' ? '3vw' : '52vw');
      const message = document.createElement('article');
      message.id = key + '-turn';
      message.dataset.transcriptKey = 'user-item-0';
      message.style.cssText = 'width:58%;height:72px;margin:100px 24px;color:white';
      message.textContent = texts[key];
      list.append(message);
      document.querySelector('#' + key + '-editor').before(list);
    }
  }, anchor);

  const button = page.locator('[data-cm-btn="bookmarks"]');
  const count = button.locator('span');
  const flag = page.locator('#crossmem-codex-bm-stage-host .cm-ibm-flag[data-cm-ibm-turn="0"]');
  const note = page.locator('[data-bm-note]:visible');
  const list = page.locator('[data-bm-jump]:visible');
  const select = async (pane, uid) => {
    await page.locator('#' + pane + '-editor').click();
    await page.waitForFunction(id => window.ui.state.sessionUid === id && !window.ui.state.switchingChat, uid);
    await page.locator('#' + pane + '-turn').hover();
    await flag.waitFor();
  };
  const hold = (phase = 'write') => page.evaluate(value => { window.testState.bookmarks.hold = value; }, phase);
  const paint = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const release = async (outcome = 'saved') => {
    await page.evaluate(reply => window.testState.bookmarks.release(reply), outcome);
    // Drain the bridge response and a subsequent paint without a timing threshold.
    await paint();
  };
  const records = () => page.evaluate(() => window.testState.bookmarks.items);
  const expectSaved = async (saved, busy = false) => {
    assert.deepEqual(await flag.evaluate(el => [el.dataset.cmIbmSaved, el.getAttribute('aria-pressed'),
      el.getAttribute('aria-busy')]), [saved ? '1' : '0', String(saved), String(busy)]);
    assert.equal(await count.textContent(), saved ? '1' : '');
  };
  const expectNoEditor = async () => {
    assert.equal(await page.locator('[data-bm-note]:visible, .cm-ibm-editor.open').count(), 0);
  };

  await select('main', mainUid);
  await hold();
  await flag.evaluate(el => {
    const stage = el.getRootNode();
    const bar = document.querySelector('#crossmem-codex-topbar-host').shadowRoot;
    stage.addEventListener('click', () => requestAnimationFrame(() => {
      const badge = stage.querySelector('[data-cm-ibm-turn="0"]');
      window.testState.bookmarks.firstPaint = [badge?.getAttribute('aria-pressed'),
        badge?.getAttribute('aria-busy'), bar.querySelector('[data-cm-btn="bookmarks"] span')?.textContent];
    }), { once: true, capture: true });
  });
  await flag.dblclick();
  // The second click of a native double-click must not undo the first.
  await page.waitForFunction(() => window.testState.bookmarks.firstPaint);
  assert.deepEqual(await page.evaluate(() => window.testState.bookmarks.firstPaint), ['true', 'true', '1']);
  await expectSaved(true, true);
  await expectNoEditor();
  assert.deepEqual(await page.evaluate(() => {
    const { writes, deleted, release } = window.testState.bookmarks;
    return [typeof release, writes.length, deleted.length, writes[0]?.sessionUid, writes[0]?.turnIndex,
      writes[0]?.role, writes[0]?.anchorText];
  }), ['function', 1, 0, mainUid, 0, 'user', anchor.main]);
  await release();
  await expectSaved(true);
  await expectNoEditor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'main-editor');

  // A note is opt-in. Exercise the quick action, then edit via the list.
  await page.locator('[data-bm-add-note]:visible').click();
  await note.fill('Первая заметка');
  await page.locator('[data-bm-save]:visible').click();
  await page.waitForFunction(() => window.testState.bookmarks.items[0]?.note === 'Первая заметка');
  if (!(await list.count())) await button.click();
  await capture(page.locator('.cm-subpop:has(> .cm-bk-root)'), 'Codex-Bookmarks');
  await capture(button, 'Codex-Bookmark-Button');
  await page.locator('[data-bm-edit]:visible').click();
  assert.equal(await note.inputValue(), 'Первая заметка');
  const edited = 'Уточнённое решение';
  await note.fill(edited);
  await note.press('Enter');
  await page.waitForFunction(value => window.testState.bookmarks.items[0]?.note === value, edited);
  const [original] = await records();
  if (!(await list.count())) await button.click();
  await page.locator('[data-bm-delete]:visible').click();
  const undo = page.locator('[data-bm-undo]:visible');
  await undo.waitFor();
  assert.deepEqual(await records(), []);
  assert.deepEqual(await page.evaluate(() => window.testState.bookmarks.deleted), [{ id: original.id, sessionUid: mainUid }]);
  await undo.click();
  await count.filter({ hasText: '1' }).waitFor();
  assert.deepEqual((await records()).map(b => [b.sessionUid, b.anchorText, b.note]), [[mainUid, anchor.main, edited]]);

  await select('side', sideUid);
  await expectSaved(false);
  const mainOnly = await records();
  const expectQuiet = async () => {
    await expectNoEditor();
    assert.equal(await page.locator('[data-bm-add-note]:visible, [data-bm-error]:visible, [data-bm-undo]:visible').count(), 0);
  };
  const requests = () => page.evaluate(() => {
    const { writes, deleted, release } = window.testState.bookmarks;
    return { writes, deleted, waiting: typeof release === 'function' };
  });
  for (const outcome of ['saved', 'denied', 'timeout']) {
    const before = await requests();
    await hold(outcome === 'timeout' ? 'reply' : 'write');
    await flag.click();
    await expectSaved(true, true);
    const pending = await requests();
    const { id, sessionUid, createOnly, deadlineAt } = pending.writes.at(-1);
    assert.match(id, /^bm_[0-9a-f]{24}$/);
    assert.ok(Number.isFinite(deadlineAt));
    assert.equal(sessionUid, sideUid);
    assert.equal(createOnly, true);
    assert.equal(pending.writes.length, before.writes.length + 1);
    assert.ok(!before.writes.some(b => b.id === id));
    assert.deepEqual(pending.deleted, before.deleted);
    assert.equal(pending.waiting, true);
    if (outcome === 'timeout') {
      // Cancel from the list too. The first compensating delete will fail.
      assert.equal((await records()).at(-1).id, id);
      await page.evaluate(() => { window.testState.bookmarks.failNextDelete = true; });
      await button.click();
      await list.waitFor();
      assert.ok(await page.locator('[data-bm-edit]:visible').isDisabled());
      await page.locator('[data-bm-delete]:visible').click();
      assert.equal(await list.count(), 0);
      await page.locator('[data-bm-close]:visible').click();
      await page.locator('#side-turn').hover();
    } else {
      // A separate click (detail=1) must survive a stage redraw between
      // pointer down and up. Recreating the target node eats the native click.
      await flag.hover();
      await page.mouse.down();
      await page.evaluate(() => document.querySelector('#side-turn').parentElement.dispatchEvent(new Event('scroll')));
      await paint();
      await page.mouse.up();
    }
    await expectSaved(false);
    await expectQuiet();
    assert.deepEqual(await requests(), pending, 'The bridge is still saving the cancelled bookmark');
    if (outcome === 'saved') {
      await select('main', mainUid);
      await expectSaved(true);
    }
    if (outcome !== 'timeout') await release(outcome);
    const attempts = outcome === 'timeout' ? 2 : 1;
    await page.waitForFunction(n => window.testState.bookmarks.deleted.length >= n,
      before.deleted.length + attempts, { timeout: 8500 });
    if (outcome === 'timeout') {
      // The real transport deadline elapsed while the successful response
      // was withheld. Releasing it now must not resurrect a deleted flag.
      assert.equal((await requests()).waiting, true);
      assert.deepEqual(await records(), mainOnly);
      await expectSaved(false);
      await expectQuiet();
      await release();
    }
    const after = await requests();
    assert.deepEqual(after.deleted.slice(before.deleted.length), Array(attempts).fill({ id, sessionUid: sideUid }));
    assert.deepEqual(after.writes, pending.writes);
    assert.deepEqual(await records(), mainOnly);
    await expectQuiet();
    if (outcome === 'saved') {
      await expectSaved(true);
      await select('side', sideUid);
    }
    await expectSaved(false);
    await button.click();
    await page.locator('.cm-bk-empty:visible').waitFor();
    assert.equal(await list.count(), 0);
    await page.locator('[data-bm-close]:visible').click();
    await page.locator('#side-turn').hover();
    await expectSaved(false);
    await expectQuiet();
  }

  // If the first write finishes between two native clicks, detail=2 still
  // belongs to the same action. A separate click now removes the saved row.
  const fast = await requests();
  await flag.dblclick();
  await expectSaved(true);
  const done = await requests();
  assert.equal(done.writes.length, fast.writes.length + 1);
  assert.deepEqual(done.deleted, fast.deleted);
  assert.equal((await records()).length, 2);
  await flag.click();
  await undo.waitFor();
  await expectSaved(false);
  assert.deepEqual(await records(), mainOnly);

  await hold();
  await flag.click();
  await expectSaved(true, true);
  await release('denied');
  await page.locator('[data-bm-error]:visible').waitFor();
  await page.locator('#side-turn').hover();
  await flag.waitFor();
  await expectSaved(false);
  assert.deepEqual((await records()).map(b => b.sessionUid), [mainUid]);

  // An unacknowledged write without a cancellation is still present on reload.
  await hold();
  await flag.click();
  await release('timeout');
  await expectSaved(true);
  assert.equal((await records()).at(-1).sessionUid, sideUid);
  await flag.click();
  await undo.waitFor();
  await expectSaved(false);
  assert.deepEqual(await records(), mainOnly);

  // Finish a slow side-chat write while the main editor is already active.
  await hold();
  await flag.click();
  await expectSaved(true, true);
  await select('main', mainUid);
  await expectSaved(true);
  await release();
  await expectNoEditor();
  await expectSaved(true);
  assert.equal(await page.locator('[data-bm-add-note]:visible').count(), 0);
  await button.click();
  await list.waitFor();
  assert.equal(await list.count(), 1);
  assert.ok((await list.innerText()).includes(anchor.main));
  await list.click();
  await list.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => ['main', 'side'].map(key =>
    Boolean(document.querySelector('#' + key + '-turn').style.outline))), [true, false]);
  await select('side', sideUid);
  await expectSaved(true);
  assert.deepEqual((await records()).map(b => [b.sessionUid, b.anchorText]),
    [[mainUid, anchor.main], [sideUid, anchor.side]]);

  // Virtualized long chat: off-screen unmounted bookmark remains clickable and seeks upward until mounted.
  await page.locator('#main-editor').click();
  await page.waitForFunction(id => window.ui.state.sessionUid === id && !window.ui.state.switchingChat, mainUid);
  await page.evaluate(() => {
    const turn = document.querySelector('#main-turn');
    const scroller = turn.closest('.thread-scroll-container');
    turn.style.outline = '';
    window.__virtualUnmountedTurn = turn;
    turn.remove();
    const spacer = document.createElement('div');
    spacer.id = 'virtual-spacer';
    spacer.style.height = '2200px';
    scroller.append(spacer);
    scroller.scrollTop = 1600;
    const onVirtualScroll = () => {
      if (scroller.scrollTop <= 280 && window.__virtualUnmountedTurn && !window.__virtualUnmountedTurn.isConnected) {
        scroller.prepend(window.__virtualUnmountedTurn);
      }
    };
    scroller.addEventListener('scroll', onVirtualScroll);
  });
  await button.click();
  await list.waitFor();
  assert.equal(await list.isDisabled(), false, 'Off-screen bookmark in scrollable chat must stay clickable');
  await list.click();
  await list.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const turn = document.querySelector('#main-turn');
    const scroller = turn?.closest('.thread-scroll-container');
    return Boolean(turn && turn.style.outline && scroller && scroller.scrollTop <= 280);
  }, { timeout: 5000 });

  await page.evaluate(() => document.querySelectorAll('.thread-scroll-container').forEach(el => el.remove()));
  console.log('Codex bookmark clicks, pending cancellation, timeout, notes, undo, rollback, virtualized seek and split-pane isolation passed.');
}

async function checkNoticeLifecycle(page) {
  const results = await page.evaluate(() => {
    let compactions = 0;
    const create = () => window.crossmemDesktop.contextAlert(null, () => { compactions++; });
    const notice = create();
    const update = (target, uid, pct, used = pct * 100, available = true) =>
      target.update({uid, threshold:80, pct, used, limit:10000, available, enabled:true});
    const first = update(notice, 'test:main', 87);
    notice.el.querySelector('button.primary').click();
    const closed = !notice.el.classList.contains('open');
    notice.el.querySelector('button.primary').click();
    const next = create();
    update(next, 'test:main', 0, 0, false);
    update(next, 'test:main', 0, 0);
    const afterRemount = update(next, 'test:main', 92);
    const side = update(next, 'test:side', 92);
    next.el.querySelector('button.cm-cst-x').click();
    update(next, 'test:main', 12);
    const rearmed = update(next, 'test:main', 80);
    const stillDismissed = update(next, 'test:side', 98);
    return {first, closed, compactions, afterRemount, side, rearmed, stillDismissed};
  });
  assert.deepEqual(results, { first:true, closed:true, compactions:1, afterRemount:false, side:true,
    rearmed:true, stillDismissed:false });
}

async function checkCodexPanes(page) {
  await checkNoticeLifecycle(page);
  const main = '11111111-1111-4111-8111-111111111111';
  const side = '22222222-2222-4222-8222-222222222222';
  const draft = '33333333-3333-4333-8333-333333333333';
  const mainTitle = 'Локализация интерфейса';
  const sideTitle = 'GitHub Activity And Email Review';
  await page.evaluate(({ main, side, draft, mainTitle, sideTitle }) => {
    window.topbar.close();
    const usage = (percent, xray) => ({
      available: true, hasExactTokens: true, contextLimit: 256000, tokensUsed: percent * 2560, percent, modelName: 'GPT-5.4',
      inputTokens: percent * 2560, cacheReadTokens: percent * 2400, cacheHitRate: 94, outputTokens: 786,
      xray: { estimated: true, ...xray },
    });
    window.testState.paneRequests = [];
    const sideUsage = window.testState.sideUsage = percent => usage(percent, {
      baseTokens: 12640, chatTokens: 9820 + (percent - 12) * 2560, toolsTokens: 6260,
      mediaTokens: 2000, userMsgs: 5, toolSteps: 12, totalImages: 1,
    });
    window.testState.panes = {
      ['codex:' + main]: usage(24, { baseTokens: 14400, chatTokens: 17540, toolsTokens: 23400,
        mediaTokens: 6100, userMsgs: 16, toolSteps: 35, totalImages: 3 }),
      ['codex:' + side]: sideUsage(12),
    };
    // The sidebar continues to identify the main chat while editing the side chat.
    document.querySelector('aside')?.remove();
    const editor = id => '<div id="' + id + '" contenteditable="true" class="ProseMirror" '
      + 'role="textbox" style="height:48px;width:260px"></div>';
    const panel = 'role="tabpanel" data-app-shell-tab-panel-controller="right"';
    document.querySelector('main').innerHTML = `
      <nav data-app-action-sidebar-thread-active="true" data-app-action-sidebar-thread-id="local:${main}"
        data-app-action-sidebar-thread-title="${mainTitle}"></nav>
      <div style="position:fixed;bottom:36px;left:40px;right:40px;display:flex;justify-content:space-between">
        <div data-app-shell-main-pane>${editor('main-editor')}</div>
        <div ${panel} data-tab-id="sidechat:${draft}" aria-hidden="true" hidden inert>${editor('hidden-editor')}</div>
        <div ${panel} id="side-panel" data-tab-id="sidechat:${side}" aria-label="${sideTitle}">${editor('side-editor')}</div>
      </div>`;
  }, { main, side, draft, mainTitle, sideTitle });
  const trigger = page.locator('[data-cm-btn="context"]');
  const card = page.locator('.cm-pop-card.open [data-view="context"]');
  const title = card.locator('.cm-usage-chat-name');
  const panel = page.locator('#side-panel');
  async function verify(name, value, pane) {
    await trigger.filter({ hasText: value }).waitFor();
    await title.filter({ hasText: name }).waitFor();
    assert.deepEqual(await title.allInnerTexts(), [name]);
    assert.equal(await trigger.locator('[data-cm-ctx-pct]').innerText(), value);
    assert.equal(await trigger.locator('.cm-ctx-panes').getAttribute('data-cm-pane'), pane || null);
    const label = await trigger.getAttribute('aria-label');
    assert.ok(label.includes(name), label);
    if (value === '—') {
      await card.getByText('Пока нет данных о контексте', { exact: true }).waitFor();
      assert.doesNotMatch(label, /\d+%/);
      assert.equal(await card.locator('.cm-usage-summary, [data-ctx-category], [data-metric], [data-action="context-compact"]').count(), 0);
    } else {
      assert.equal(await card.locator('.cm-usage-pct').innerText(), value);
      assert.equal(await card.locator('[data-ctx-category]').count(), 4);
      assert.equal(await card.locator('[data-action="context-compact"]').count(), 1);
    }
  }
  async function open(editor) {
    await page.locator(editor).click();
    await trigger.click();
    await card.waitFor();
  }
  async function capturePane(name) {
    if (!process.env.CROSSMEM_TEST_SCREENSHOTS) return;
    await page.mouse.move(1, 1);
    const bar = await page.locator('#crossmem-codex-topbar-host').boundingBox();
    const pop = await page.locator('.cm-pop-card.open, [data-cm-ctx-alert-toast].open').boundingBox();
    const x = Math.max(0, Math.floor(Math.min(bar.x, pop.x)) - 18);
    const width = Math.ceil(Math.max(bar.x + bar.width, pop.x + pop.width)) + 18 - x;
    await capture(page, name, { clip: { x, y: 0, width, height: Math.ceil(pop.y + pop.height) + 18 } });
  }
  await open('#main-editor');
  await verify(mainTitle, '24%', 'main');
  await capturePane('Codex-Main-Title');
  await open('#side-editor');
  await verify(sideTitle, '12%', 'side');
  await capturePane('Codex-Side-Title');
  // A late refresh for the previous pane must not overwrite the new selection.
  await page.evaluate(id => {
    window.testState.holdUid = 'codex:' + id;
    window.testState.lateRefresh = window.ui.loadOverview(true);
  }, side);
  await open('#main-editor');
  await verify(mainTitle, '24%', 'main');
  await page.evaluate(async () => {
    window.testState.release();
    await window.testState.lateRefresh;
  });
  await verify(mainTitle, '24%', 'main');
  await checkCodexBookmarks(page, main, side);
  await open('#side-editor');
  await verify(sideTitle, '12%', 'side');
  await panel.evaluate(el => el.setAttribute('aria-label', 'Обзор изменений'));
  await verify('Обзор изменений', '12%', 'side');
  await panel.evaluate((el, id) => el.setAttribute('data-tab-id', 'sidechat-loading:' + id), draft);
  await verify('Обзор изменений', '—', 'side');
  await panel.evaluate((el, id) => el.setAttribute('data-tab-id', 'sidechat:' + id), side);
  await verify('Обзор изменений', '12%', 'side');
  // An older bridge may report the main session when the side chat has no local index.
  await page.evaluate(async id => {
    window.testState.replyUid = 'codex:' + id;
    await window.ui.loadOverview(true);
  }, main);
  await verify('Обзор изменений', '—', 'side');
  assert.equal(await page.evaluate(() => window.ui.state.sessionUid), 'codex:' + side);
  await card.locator('[data-action="context-retry"]').click();
  await verify('Обзор изменений', '12%', 'side');
  // A side chat checkpoint and native compact must target only the selected pane.
  await page.evaluate(async id => {
    const mock = window.testState;
    mock.isolateUid = 'codex:' + id;
    mock.panes[mock.isolateUid] = mock.sideUsage(80);
    await window.ui.loadOverview(true);
    await window.ui.loadChronicle(true);
    document.querySelector('#main-editor').textContent = 'main draft';
    mock.textDispatches = 0;
    for (const name of ['main', 'side']) {
      const editor = document.querySelector('#' + name + '-editor');
      const box = document.createElement('div');
      box.role = 'listbox';
      box.innerHTML = '<button role="option">Компактный Сжать контекст этого чата (использовано 92%)</button>';
      box.firstChild.onclick = () => { mock.textDispatches++; };
      editor.after(box);
      editor.addEventListener('input', () => { if (editor.textContent.includes('/compact')) mock.textDispatches++; });
      editor.addEventListener('keydown', e => { if (e.key === 'Enter') mock.textDispatches++; });
    }
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
      writeText: async () => { mock.textDispatches++; },
    }});
    // Match the 26.1209 command group and registration. A localized label is
    // never a reliable action ID. The command resolves after native dispatch.
    mock.installCommand = (name, thread) => {
      const host = document.querySelector('#' + name + '-editor').parentElement;
      const conversationId = 'local:' + thread;
      const modes = { standardThreadActionsAvailable: true };
      const command = { id: 'compact', requiresEmptyComposer: true, enabled: true,
        dependencies: [{}, conversationId, {}, false], onSelect: async () => {
        mock.nativeClicks = (mock.nativeClicks || 0) + 1;
        if (mock.rejectNative) {
          await new Promise(resolve => setTimeout(resolve, 65));
          throw new Error('Native request rejected');
        }
        mock.compacted = name;
        mock.panes[mock.isolateUid] = { available: false, hasExactTokens: false, awaitingUsage: true };
        mock.usageSinceCompact = mock.usageRequests.length;
        mock.publish();
      }};
      const actionNode = { memoizedProps: { conversationId, isResponseInProgress: false },
        updateQueue: { memoCache: { data: [[null, command], [command, { ...command, dependencies: undefined }]] } } };
      const surface = {
        memoizedProps: {conversationId, commands: {modes}, interactionsEnabled:true},
        child: {memoizedProps:modes, child:actionNode},
      };
      surface.child.sibling = host.__reactFiber$test;
      host.__reactFiber$test.return = surface;
      // Nested ProseMirror root and a real-world path deeper than 256.
      let ancestor = surface;
      for (let i = 0; i < 320; i++) ancestor = ancestor.return = {};
      document.querySelector('#' + name + '-editor').__reactFiber$test = { memoizedProps:{} };
      mock.command = command;
    };
  }, side);
  await verify('Обзор изменений', '80%', 'side');
  const counts = () => page.evaluate(() => [window.testState.paneRequests.length, window.testState.analyses]);
  const initialAnalyses = (await counts())[1];
  const startCompact = card.locator('[data-action="context-compact"]');
  // A committed composer may reuse a child whose React return pointer still
  // points into the previous render. Check both transitions on the same pane.
  const workStates = await page.evaluate(side => {
    const host = document.querySelector('#side-panel');
    const stateNode = {};
    const current = { stateNode }, previous = { stateNode, alternate:current };
    current.alternate = previous;
    stateNode.current = current;
    const status = busy => ({ input:{status:{conversationId:'local:' + side, isResponseInProgress:busy}} });
    const old = previous.child = { return:previous, memoizedProps:status(true) };
    const active = current.child = { return:current, alternate:old, memoizedProps:status(false) };
    old.alternate = active;
    host.__reactFiber$test = old.child = active.child = { return:old, alternate:{ return:old } };
    const idle = window.topbar.getCompactGuard();
    active.memoizedProps = status(true);
    old.memoizedProps = status(false);
    const responding = window.topbar.getCompactGuard();
    active.child.memoizedProps = old.memoizedProps.input.status;
    const nested = window.topbar.getCompactGuard();
    active.child = null;
    const detached = window.topbar.getCompactGuard();
    delete host.__reactFiber$test;
    return [idle, responding, nested, detached];
  }, side);
  assert.deepEqual(workStates, ['idle', 'responding', 'responding', 'unknown'], 'trust the committed composer and reject detached React children');
  // The composer provides the status even without a native stop button.
  // Swap the React alternate, then deliver a click before the observer runs.
  await startCompact.evaluate((button, side) => {
    const editor = document.querySelector('#side-editor');
    const host = editor.parentElement;
    host.setAttribute('data-codex-composer-root', '');
    const stateNode = {};
    const root = { stateNode }, alt = { stateNode, alternate: root };
    root.alternate = alt;
    const node = (busy, parent) => ({
      memoizedProps: { input: { status: { conversationId: 'local:' + side, isResponseInProgress: busy } } },
      return: parent,
    });
    root.child = node(false, root);
    alt.child = node(true, alt);
    root.child.alternate = alt.child;
    alt.child.alternate = root.child;
    const current = alt.child.child = { return: alt.child };
    host.__reactFiber$test = root.child.child = { return: root.child, alternate: current };
    current.alternate = host.__reactFiber$test;
    stateNode.current = alt;
    button.click();
    window.ui.setView('compact');
  }, side);
  const hint = card.locator('[data-compact-status]');
  await hint.waitFor();
  assert.match(await hint.innerText(), /Codex.*ответ/i);
  assert.ok(await startCompact.isDisabled());
  assert.equal((await counts())[1], initialAnalyses);
  await capturePane('Codex-Compact-Busy');
  await trigger.click();
  await page.evaluate(() => {
    const m = window.testState;
    m.panes[m.isolateUid] = m.sideUsage(82);
    m.publish();
  });
  const alert = page.locator('[data-cm-ctx-alert-toast].open');
  await trigger.filter({ hasText: '82%' }).waitFor();
  assert.equal(await alert.count(), 0, 'do not offer compaction during a response');
  const shortcut = page.locator('[data-cm-ctx-alert-toast] button.primary');
  await shortcut.evaluate(btn => btn.click());
  await page.evaluate(() => {
    const host = document.querySelector('#side-panel');
    const root = host.__reactFiber$test.return.return;
    root.stateNode.current = root;
    host.dataset.state = 'idle';
  });
  await alert.waitFor();
  const checkAnchor = async () => {
    const pill = await trigger.boundingBox(), notice = await alert.boundingBox();
    assert.ok(Math.abs(pill.x + pill.width - notice.x - notice.width) < 1, 'match context pill right edge');
    assert.ok(Math.abs(notice.y - pill.y - pill.height - 8) < 1, 'open below context pill');
  };
  await checkAnchor();
  await capturePane('Codex-Context-Notice');
  const viewport = page.viewportSize();
  await page.setViewportSize({ ...viewport, width: viewport.width - 60 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await checkAnchor();
  await page.setViewportSize(viewport);
  const publish = async pct => {
    await page.evaluate(pct => {
      const m = window.testState;
      m.panes[m.isolateUid] = m.sideUsage(pct);
      m.publish();
    }, pct);
    await trigger.filter({ hasText: pct + '%' }).waitFor();
  };
  // A response can start between the last paint and the click.
  await shortcut.evaluate(btn => {
    const host = document.querySelector('#side-panel');
    host.dataset.state = 'streaming';
    btn.click();
  });
  assert.equal(await alert.count(), 0);
  await panel.evaluate(host => host.dataset.state = 'idle');
  await publish(86);
  assert.equal(await alert.count(), 0, 'a late click still consumes this warning');
  await publish(42);
  await publish(82);
  await alert.locator('button.cm-cst-x').click();
  await publish(87);
  assert.equal(await alert.count(), 0);
  await publish(42);
  await publish(87);
  await alert.locator('button.cm-cst-btn:not(.primary)').click();
  await publish(92);
  assert.equal(await alert.count(), 0);
  await publish(82);
  assert.equal(await alert.count(), 0);
  assert.equal((await counts())[1], initialAnalyses, 'never auto-start a blocked analysis');
  assert.deepEqual(await page.evaluate(() => [window.testState.saves || 0, window.testState.nativeClicks || 0,
    document.querySelector('#side-editor').textContent]), [0, 0, '']);
  await trigger.click();
  await verify('Обзор изменений', '82%', 'side');
  await page.evaluate(() => {
    const host = document.querySelector('#side-panel');
    delete host.__reactFiber$test;
    host.removeAttribute('data-codex-composer-root');
  });
  assert.ok(await startCompact.isEnabled());
  console.log('Codex busy blocked both entry points before analysis, with no checkpoint, native command or delayed action.');
  const [overviews, analyses] = await counts();
  await card.locator('[data-action="context-compact"]').click();
  await page.locator('[role="progressbar"]').waitFor();
  await page.evaluate(() => window.testState.finish({
    ok: true, theses: [], stats: {}, compiled: 'ok', mcpRelayPrompt: 'ok',
    handoffDraft: {
      source: 'codex', sessionUid: window.testState.analyzed, scopeSessionUid: window.testState.analyzed,
      title: 'Handoff: Side', fullText: 'approved '.repeat(500) + 'end', layer2Summary: 'Brief',
    },
  }));
  const send = page.locator('[data-action="compact-this-chat"]');
  const status = page.locator('[data-compact-status]');
  await send.waitFor();
  // Removing the composer's native status leaves a visible copy-only notice.
  // A stop button must replace that notice and disable both submission paths.
  const unknown = status.filter({ hasText: UI_STRINGS.ru.scCodexUnconfirmed });
  const busy = status.filter({ hasText: UI_STRINGS.ru.scCodexBusy });
  await unknown.waitFor();
  assert.ok(await send.isEnabled());
  assert.match(await send.innerText(), /Копировать/);
  await page.evaluate(() => {
    for (const pane of ['main', 'side']) {
      const stop = document.createElement('button');
      stop.id = pane + '-stop';
      stop.dataset.testid = 'stop-button';
      stop.setAttribute('aria-label', 'Остановить генерацию');
      stop.textContent = '■';
      document.querySelector('#' + pane + '-editor').after(stop);
    }
  });
  await busy.waitFor();
  assert.ok(await send.isDisabled(), 'stop control blocks the active pane');
  assert.ok(await page.locator('[data-action="move-new-chat"]').isDisabled(), 'stop also blocks the handoff');
  assert.equal(await page.evaluate(() => window.testState.saves || 0), 0);
  await page.evaluate(() => {
    document.querySelector('#side-stop').hidden = true;
    window.testState.rejectNative = true;
  });
  await unknown.waitFor();
  assert.match(await send.innerText(), /Копировать/);
  assert.equal(await page.evaluate(() => window.testState.nativeClicks || 0), 0);
  await page.evaluate(side => {
    const host = document.querySelector('#side-panel');
    host.__reactFiber$test = { memoizedProps: { input: { status: {
      conversationId: 'local:' + side, isResponseInProgress: false,
    } } } };
    host.setAttribute('data-codex-composer-root', '');
    host.dataset.state = 'idle';
    document.querySelector('#side-stop').removeAttribute('data-testid');
  }, side);
  await status.waitFor({ state: 'hidden' });
  assert.ok(await send.isEnabled(), 'other panes and hidden controls must not block');
  await page.evaluate(main => {
    const host = document.querySelector('#side-panel');
    host.setAttribute('aria-busy', 'true');
    const portal = document.createElement('div');
    portal.id = 'other-composer-progress';
    portal.setAttribute('data-above-composer-conversation-id', 'local:' + main);
    portal.innerHTML = '<span role="status" data-response-starting>Working</span><button data-testid="stop-button">Stop</button>';
    host.append(portal);
    window.ui.refreshCompactAction();
  }, main);
  assert.ok(await send.isEnabled(), 'a background portal and generic aria-busy do not supersede the verified idle pane');
  await page.locator('#other-composer-progress').evaluate((el, id) => {
    el.querySelector('button').remove();
    el.setAttribute('data-above-composer-conversation-id', 'local:' + id);
  }, side);
  await busy.waitFor();
  assert.ok(await send.isDisabled(), 'starting in the current composer blocks before response props update');
  await page.evaluate(() => {
    document.querySelector('#other-composer-progress').remove();
    document.querySelector('#side-panel').removeAttribute('aria-busy');
  });
  await status.waitFor({ state: 'hidden' });
  // Codex decorates an empty paragraph with a suggested follow-up (including
  // rich content). It is not part of the underlying ProseMirror document.
  const sideEditor = page.locator('#side-editor');
  const suggestion = '<span data-cumberbatch="" class="select-none ProseMirror-widget" inert aria-hidden="true" contenteditable="false"><span class="cumberbatch-content">Test suggestion<img alt=""></span></span>';
  // Chromium adds this caret hack as a sibling of the noneditable prediction,
  // immediately before ProseMirror-trailingBreak, even with an empty document.
  const separator = '<img class="ProseMirror-separator" alt="">';
  const prediction = suggestion + separator;
  const writeEditor = html => sideEditor.evaluate((editor, value) => {
    editor.innerHTML = '<p>' + value + '<br class="ProseMirror-trailingBreak"></p>';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }, html);
  // The same words, once accepted, are a real draft. Check the preflight
  // even if a click arrives before the browser has delivered mutations.
  await send.evaluate(button => {
    document.querySelector('#side-editor').textContent = 'Test suggestion';
    button.click();
  });
  await status.waitFor();
  assert.match(await status.innerText(), /черновик/);
  assert.ok(await send.isDisabled());
  assert.ok(await page.locator('[data-action="move-new-chat"]').isEnabled());
  await writeEditor(prediction);
  await status.waitFor({ state: 'hidden' });
  assert.ok(await send.isEnabled(), 'Chromium caret separator after an inert prediction is not a file');
  await writeEditor('<img class="ProseMirror-separator" mark-placeholder="true" alt=""><br>');
  assert.ok(await send.isEnabled(), 'an otherwise empty mark cursor is not a file');
  await writeEditor('typed' + prediction);
  await status.waitFor();
  assert.match(await status.innerText(), /черновик/);
  for (const html of [suggestion + ' typed', ' ', '<span contenteditable="false" aria-hidden="true">mention</span>',
    suggestion.replace('data-cumberbatch', 'data-other'), '<img alt="">', '<img alt="">' + prediction,
    suggestion + '<img class="ProseMirror-separator" alt="" src="data:,image">',
    suggestion + '<img class="ProseMirror-separator" alt="" srcset="data:,image">',
    separator + '<span></span>',
    suggestion + '<img class="ProseMirror-separator" alt="" data-attachment-id="file">']) {
    await writeEditor(html);
    assert.ok(await send.isDisabled(), 'protect user text and unknown rich content');
  }
  await sideEditor.evaluate(editor => {
    editor.insertAdjacentHTML('beforebegin', '<div id="cm-test-files" data-composer-attachments data-visible-attachments></div>');
  });
  await writeEditor(prediction);
  assert.ok(await send.isDisabled());
  assert.match(await status.innerText(), /вложение/);
  assert.deepEqual(await page.evaluate(() => [window.testState.saves || 0, window.testState.nativeClicks || 0]), [0, 0]);
  await page.locator('#cm-test-files').evaluate(el => el.removeAttribute('data-visible-attachments'));
  await status.waitFor({ state: 'hidden' });
  assert.ok(await send.isEnabled());
  console.log('Codex ignored only the inert prediction and protected drafts and attachments before saving.');
  // A matching menu alone is insufficient. Without a verified callback, or
  // with a stale registration for another pane, never fill the editor.
  const unconfirmed = status.filter({ hasText: UI_STRINGS.ru.scCodexUnconfirmed });
  await send.click();
  await unconfirmed.waitFor();
  assert.deepEqual(await page.evaluate(() => [window.testState.nativeClicks || 0, window.testState.textDispatches,
    document.querySelector('#side-editor').textContent]), [0, 0, 'Test suggestion']);
  await page.evaluate(([side, main]) => {
    window.testState.installCommand('side', side);
    window.testState.command.dependencies[1] = 'local:' + main;
  }, [side, main]);
  await send.click();
  await unconfirmed.waitFor();
  assert.equal(await page.evaluate(() => window.testState.nativeClicks || 0), 0);
  await page.evaluate(side => { window.testState.command.dependencies[1] = 'local:' + side; }, side);
  assert.equal(await page.evaluate(() => window.topbar.getCompactCapability()), 'registered');
  await send.click();
  await status.filter({ hasText: UI_STRINGS.ru.scCodexRejected }).waitFor({ timeout: 3500 });
  assert.equal(await page.locator('.cm-pop-card.open').count(), 1);
  assert.doesNotMatch(await status.innerText(), /запущено|запрошено/i);
  assert.deepEqual(await page.evaluate(() => [window.testState.nativeClicks, window.testState.saves,
    document.querySelector('#side-editor').textContent, document.querySelector('#main-editor').textContent]),
    [1, 1, 'Test suggestion', 'main draft']);
  assert.equal(await sideEditor.locator('[data-cumberbatch] img').count(), 1);
  await writeEditor('');
  await page.evaluate(() => {
    document.querySelector('#main-stop').remove();
    document.querySelector('#side-stop').remove();
    window.testState.rejectNative = false;
  });
  await send.click();
  await page.waitForFunction(() => window.testState.compacted);
  await page.locator('.cm-pop-card.open').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => [window.testState.nativeClicks, window.testState.saves]), [2, 1]);
  console.log('Codex busy and rejected /compact keep the editor open, with one checkpoint across the retry.');
  assert.deepEqual(await page.evaluate(() => {
    const c = window.testState.checkpoint;
    return [c.sessionUid, c.source, c.layer2Summary, c.fullText, c.checkpoint];
  }), ['codex:' + side, 'codex', 'Brief', 'approved '.repeat(500) + 'end', true]);
  assert.deepEqual(await page.evaluate(() => [window.testState.compacted, window.testState.checkpoint.scopeSessionUid,
    window.testState.analyzed, document.querySelector('#main-editor').textContent,
    document.querySelector('#side-editor').textContent, window.testState.textDispatches]),
    ['side', 'codex:' + side, 'codex:' + side, 'main draft', '', 0]);
  // The closed capsule must react to both the compact boundary and the next token_count
  // Pushes arrive without clicks, overview reloads or additional analyses.
  const fast = { timeout: 3500 }, normal = { timeout: 7500 };
  await page.waitForFunction(() => window.testState.usageRequests.length > window.testState.usageSinceCompact, null, fast);
  await trigger.filter({ hasText: '—' }).waitFor(fast);
  assert.equal(await page.locator('.cm-pop-card.open').count(), 0);
  await page.evaluate(() => {
    const m = window.testState;
    m.panes[m.isolateUid] = m.sideUsage(12);
    m.publish();
  });
  await trigger.filter({ hasText: '12%' }).waitFor(fast);
  assert.equal(await page.locator('.cm-pop-card.open').count(), 0);
  assert.deepEqual(await counts(), [overviews, analyses + 1]);
  const events = await page.evaluate(() => window.testState.usageRequests.slice(window.testState.usageSinceCompact));
  assert.deepEqual(events, ['codex:' + side, 'codex:' + side]);
  await trigger.click();
  await verify('Обзор изменений', '12%', 'side');
  assert.equal(await trigger.locator('[data-cm-ctx-saved]').innerText(), '−179k');
  assert.equal(await card.locator('.cm-usage-count').getAttribute('title'), '30720 / 256000');
  // A fresh sample while open updates the detailed card and the capsule together.
  const afterOpen = await counts();
  await page.evaluate(() => {
    const m = window.testState;
    m.panes[m.isolateUid] = m.sideUsage(13);
    m.publish();
  });
  await trigger.filter({ hasText: '13%' }).waitFor(normal);
  await verify('Обзор изменений', '13%', 'side');
  assert.equal(await card.locator('.cm-usage-count').getAttribute('title'), '33280 / 256000');
  // A temporarily unreadable source (null) is different from an explicit boundary.
  const beforeMiss = await page.evaluate(() => {
    const m = window.testState;
    m.panes[m.isolateUid] = null;
    m.publish();
    return m.usageRequests.length - 1;
  });
  await page.waitForFunction(n => window.testState.usageRequests.length > n, beforeMiss, normal);
  await verify('Обзор изменений', '13%', 'side');
  assert.deepEqual(await counts(), afterOpen);
  // Hold a distinct sample across a route change, then deliver it to the old request.
  await page.evaluate(() => {
    const m = window.testState;
    m.holdUsageUid = m.isolateUid;
    m.panes[m.isolateUid] = m.sideUsage(57);
    m.publish();
  });
  await page.waitForFunction(() => !!window.testState.releaseUsage, null, normal);
  await open('#main-editor');
  await verify(mainTitle, '24%', 'main');
  await page.evaluate(async () => {
    window.testState.releaseUsage();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await verify(mainTitle, '24%', 'main');
  assert.equal(await page.evaluate(() => window.ui.state.sessionUid), 'codex:' + main);
  await open('#side-editor');
  await verify('Обзор изменений', '57%', 'side');
  assert.deepEqual(await page.evaluate(() => {
    const m = window.testState;
    return [m.subscriptions - m.unsubscribed, !!m.doubleSubscription, m.polls || 0];
  }), [1, false, 0]);
  console.log('Codex refreshed usage after /compact via a single live subscription and ignored a stale pane response.');
  await page.evaluate(async id => {
    delete window.testState.panes['codex:' + id];
    await window.ui.loadOverview(true);
  }, side);
  await verify('Обзор изменений', '—', 'side');
  // A temporary chat may have a server ID and native usage but no local rollout.
  await panel.evaluate(async (el, id) => {
    window.testState.emptyUid = 'codex:' + id;
    const indicator = (container, percent, hidden = false) => {
      const span = document.createElement('span');
      span.role = 'img';
      span.setAttribute('aria-label', 'Context usage: ' + percent + '%');
      span.style.cssText = 'display:inline-block;width:16px;height:16px';
      if (hidden) span.style.display = 'none';
      const contextUsage = { usedTokens: percent * 1000, contextWindow: 100000, percent };
      span.__reactFiber$test = { return: { memoizedProps: { contextUsage } } };
      container.append(span);
    };
    indicator(document.querySelector('[data-app-shell-main-pane]'), 24);
    indicator(document.querySelector('#hidden-editor').parentElement, 36);
    indicator(el, 45, true);
    indicator(el, 17, true);
    await window.ui.loadOverview(true);
  }, side);
  await verify('Обзор изменений', '—', 'side');
  const native = panel.locator('span[role="img"][aria-label="Context usage: 17%"]');
  await native.evaluate(async el => {
    el.style.display = 'inline-block';
    await window.ui.loadOverview(true);
  });
  await trigger.filter({ hasText: '17%' }).waitFor();
  assert.equal(await page.evaluate(() => window.ui.state.sessionUid), 'codex:' + side);
  assert.deepEqual(await title.allInnerTexts(), ['Обзор изменений']);
  assert.equal(await card.locator('.cm-usage-pct').innerText(), '17%');
  assert.equal(await card.locator('.cm-usage-count').getAttribute('title'), '17000 / 100000');
  assert.equal(await card.locator('[data-ctx-category], [data-metric], [data-action="context-compact"]').count(), 0);
  await native.evaluate(async el => {
    el.remove();
    await window.ui.loadOverview(true);
  });
  await verify('Обзор изменений', '—', 'side');
  await panel.evaluate(el => el.remove());
  await verify(mainTitle, '24%');
  assert.ok(!(await page.evaluate(() => window.testState.paneRequests)).includes('codex:' + draft));
  console.log('Codex split view kept titles and context synchronized through focus, rename, loading and close.');

  // Main composer with the same visible suggestion before and after acceptance.
  await page.evaluate(async main => {
    const editor = document.querySelector('#main-editor');
    const root = editor.parentElement;
    const transcript = document.createElement('div');
    transcript.className = 'thread-scroll-container';
    transcript.innerHTML = '<span data-response-starting role="status">Completed search</span>';
    root.prepend(transcript);
    root.setAttribute('data-codex-composer-root', '');
    root.__reactFiber$test = { memoizedProps: { input: { status: {
      conversationId: 'local:' + main, isResponseInProgress: false,
    } } } };
    window.testState.installCommand('main', main);
    editor.textContent = 'Test suggestion';
    window.testState.isolateUid = 'codex:' + main;
    await window.ui.loadOverview(true);
    await window.ui.loadChronicle(true);
  }, main);
  assert.equal(await page.evaluate(() => window.topbar.getCompactGuard()), 'idle', 'historical activity in the transcript is not a live turn');
  // No observable DOM change on a React-only transition. A user moving
  // towards the button must refresh the guard, without queuing a click.
  await startCompact.evaluate(button => {
    const status = document.querySelector('#main-editor').parentElement.__reactFiber$test.memoizedProps.input.status;
    status.isResponseInProgress = true;
    window.ui.refreshCompactAction();
    if (!button.disabled) throw new Error('real activity must block compact');
    status.isResponseInProgress = false;
    button.dispatchEvent(new PointerEvent('pointerover', { bubbles:true }));
  });
  assert.ok(await startCompact.isEnabled(), 'a completed turn must not leave the button disabled');
  assert.equal(await page.evaluate(() => window.testState.nativeClicks), 2);
  await startCompact.click();
  await page.locator('[role="progressbar"]').waitFor();
  await page.evaluate(() => window.testState.finish({
    ok: true, theses: [], stats: {}, compiled: 'ok', mcpRelayPrompt: 'ok',
    handoffDraft: {
      source: 'codex', sessionUid: window.testState.analyzed, scopeSessionUid: window.testState.analyzed,
      title: 'Handoff: Main', fullText: 'Main details', layer2Summary: 'Main brief',
    },
  }));
  await status.filter({ hasText: UI_STRINGS.ru.scCodexDraft }).waitFor();
  assert.ok(await send.isDisabled());
  await page.locator('#main-editor').evaluate((editor, widget) => {
    editor.innerHTML = '<p data-empty-paragraph="true">' + widget + '<br class="ProseMirror-trailingBreak"></p>';
  }, prediction);
  await status.waitFor({ state: 'hidden' });
  await send.click();
  await page.waitForFunction(() => window.testState.compacted === 'main');
  await page.locator('.cm-pop-card.open').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => [window.testState.nativeClicks, window.testState.saves,
    window.testState.checkpoint.sessionUid, document.querySelector('#main-editor').textContent,
    window.testState.textDispatches]), [3, 2, 'codex:' + main, 'Test suggestion', 0]);
  console.log('Codex called the selected native action without any editor, Enter, clipboard or label interaction.');
}

async function checkChatCard(host) {
  const page = await browser.newPage({ offline: true, locale: 'ru-RU' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4500);
  // Reproduce the app-only postMessage transport in a disposable iframe.
  await page.evaluate(({ html, host }) => {
    const card = document.createElement('iframe');
    card.width = 660;
    card.height = 600;
    const overview = {
      ok: true, hostSource: host, initialTab: 'settings', hasAiProvider: true,
      uiPrefs: { lang: 'ru' }, config: { chronicle: { injectMode: 'every_turn' } },
    };
    window.requests = [];
    window.addEventListener('message', ({ source, data }) => {
      if (source !== card.contentWindow || !data.method) return;
      const send = value => source.postMessage({ jsonrpc: '2.0', ...value }, '*');
      if (data.method === 'ui/initialize') {
        send({ id: data.id, result: {
          protocolVersion: data.params.protocolVersion, hostCapabilities: {},
          hostInfo: { name: host, version: '1.0' }, hostContext: { theme: 'dark', locale: 'ru' },
        } });
      } else if (data.method === 'ui/notifications/initialized') {
        send({ method: 'ui/notifications/tool-result', params: { content: [], structuredContent: overview } });
      } else if (data.method === 'tools/call') {
        window.requests.push(data.params.arguments.action);
        const payload = data.params.arguments.action === 'verify_codex_hooks'
          ? { ok: true, state: 'awaiting_trust', installedComplete: true, wantAutoInject: true } : overview;
        send({ id: data.id, result: { content: [], structuredContent: payload } });
      }
    });
    card.srcdoc = html;
    document.body.append(card);
  }, { html: fs.readFileSync(script('mcp_app.html'), 'utf8'), host });
  const frame = page.frameLocator('iframe');
  await frame.locator('[data-settings-tab="preferences"]').waitFor();
  await frame.locator('[data-page="connections"]').click();
  await frame.locator('[data-page="memory"]').click();
  if (host === 'codex') {
    await frame.locator('[data-memory-state="awaiting_trust"]').waitFor();
    assert.match(await frame.locator('.cm-auto-state .cm-muted').innerText(), /CrossMem/);
  }
  assert.equal(await frame.locator('[data-settings-tab="memory"]').count(), 1);
  assert.equal((await page.evaluate(() => window.requests)).includes('verify_codex_hooks'), host === 'codex');
  assert.deepEqual(errors, []);
  await page.close();
  console.log(host + ' chat card and hook scope passed');
}

// Change a single shared control in an isolated copy. Neither renderer in
// the workspace nor the installed AntiGravity snapshot is edited or rebuilt.
async function checkPanelDelivery() {
  const agy = fileURLToPath(new URL('../../antigravity-features-v2/', import.meta.url));
  const snapshot = path.join(agy, 'localization_injected.js');
  if (!fs.existsSync(snapshot)) {
    if (process.env.CROSSMEM_REQUIRE_AGY) throw Error('Expected a sibling AntiGravity Features checkout');
    return;
  }
  const shell = fs.readFileSync(snapshot, 'utf8');
  if (!shell.includes(uiBundle.start) && !process.env.CROSSMEM_REQUIRE_AGY) {
    console.warn('Older sibling Features checkout. Skipping paired hot delivery check.');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-delivery-'));
  try {
    fs.mkdirSync(path.join(tmp, 'ui'));
    for (const name of uiBundle.agyFiles) fs.copyFileSync(script(name), path.join(tmp, name));
    const deliver = uiBundle.createAgyDelivery();
    const original = deliver(shell, tmp);
    const component = path.join(tmp, 'ui', 'context.js');
    const probe = 'CrossMem UI 731';
    const text = fs.readFileSync(component, 'utf8');
    assert.ok(text.includes("t('scHeaderTitle')"));
    fs.writeFileSync(component, text.replace("t('scHeaderTitle')", JSON.stringify(probe)));
    const revised = deliver(shell, tmp);
    assert.notEqual(revised.hash, original.hash);
    const { page, errors } = await mount('codex', tmp);
    await page.evaluate(() => { window.testState.contextUsage = { available:true, percent:20, tokensUsed:2000, contextLimit:10000 }; });
    await page.locator('[data-cm-btn="context"]').click();
    const compact = '[data-action="context-compact"]';
    await page.locator(compact).filter({ hasText: probe }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    const host = await browser.newPage({ offline:true, locale:'ru-RU' });
    host.setDefaultTimeout(6500);
    const fixture = fs.readFileSync(path.join(agy, 'test/native-shell.html'), 'utf8');
    const before = fixture.split('<script src="../localization_injected.js"></script>');
    assert.equal(before.length, 2);
    const pageFile = path.join(tmp, 'shell.html');
    fs.writeFileSync(path.join(tmp, 'panel.js'), revised.content);
    fs.writeFileSync(pageFile, before[0] + '<script src="panel.js"></script></body></html>');
    await host.goto(pathToFileURL(pageFile).href);
    await host.locator('#agy-ctx-mini-bar').click();
    await host.locator(compact).filter({ hasText: probe }).waitFor();
    assert.equal(await host.evaluate(() => window.__agy_crossmem_panel_hash), revised.hash);
    assert.deepEqual(await host.evaluate(() => errors), []);
    await host.close();
    assert.ok(fs.readFileSync(snapshot, 'utf8') === shell);
    console.log('One changed button reached Codex and AntiGravity without rebuilding Features.');
  } finally {
    fs.rmSync(tmp, { recursive:true, force:true, maxRetries:3 });
  }
}

async function runChecks() {
  if (process.argv.includes('--codex-panes')) {
    const { page, errors } = await mount('codex');
    await page.setViewportSize({ width: 1280, height: 950 });
    await checkCodexPanes(page);
    assert.deepEqual(errors, []);
    return;
  }
  await checkComposerQuota('codex');
  await checkComposerQuota('codex', true);
  await checkComposerQuota('opencode');
  console.log('Codex quota detaches during dictation, returns to its composer and leaves OpenCode intact.');
  await checkPanelDelivery();
  for (const host of IDE_IDS) {
    await checkChatCard(host);
    const { page, errors } = await mount(host);
    await page.locator('[data-settings-tab="preferences"]').waitFor();
    assert.equal(await page.locator('[data-banner="codex-trust"]').count(), 0);
    const openSettings = async () => {
      await page.evaluate(() => window.ui.setView('settings', { settingsTab:'preferences' }));
      await page.locator('[data-settings-tab="preferences"]').waitFor();
    };
    await capture(page.locator('[data-settings-tab="preferences"]'), 'release-' + host + '-menu');
    if (host === 'codex') { await checkMemory(page); await checkContext(page); }
    for (const subpage of ['chat', 'tools', 'languages', 'updates', 'models', 'connections', 'search', 'modules', 'maintenance', 'about', 'feedback']) {
      await openSettings();
      if (subpage === 'modules') await page.locator('[data-page="connections"]').click();
      await page.locator('[data-page="' + subpage + '"]').first().click();
      await page.locator('[data-settings-tab="' + subpage + '"]').waitFor();
      if (subpage === 'chat') assert.equal(await page.locator('[data-native-chat-settings]').count(), host === 'agy' ? 1 : 0);
      if (subpage === 'models' && ['agy','codex','opencode'].includes(host)) {
        const box=page.locator('[data-settings-tab="models"] .cm-cli-box');
        const roles=box.locator('.cm-tandem-grid select');
        assert.equal(await roles.count(),4);
        await roles.nth(0).selectOption('local-index');
        for(const i of [1,2,3]) await roles.nth(i).selectOption('connection:conn_qwen');
        await box.locator('label.cm-tandem-col select').selectOption('gemini-4-neon-medium');
        await box.locator('.cm-panel-head button.primary').last().click();
        const saved=await page.evaluate(()=>window.testState.savedRouting);
        assert.equal(saved.byTask.radar,'local-index');
        for (const role of ['chronicle','compact','historySync']) {
          assert.equal(saved.connectionByTask[role],'conn_qwen');
          assert.equal(saved.byTask[role],'openai-compat');
        }
        assert.equal(saved.reviewModel,'gemini-4-neon-medium');
      }
      if (host === 'codex' && subpage === 'tools') {
        await capture(page.locator('[data-settings-tab="tools"]'), 'release-codex-tools');
        for (const [key, target] of Object.entries({showSearchButton:'search',showMemoryButton:'chronicle',
          showBookmarksButton:'bookmarks',showContextButton:'context'})) {
          const button = page.locator('[data-cm-btn="' + target + '"]');
          const toggle = page.locator('[data-pref="' + key + '"] + .cm-switch-slider');
          await button.waitFor();
          await toggle.click();
          await button.waitFor({state:'hidden'});
          assert.ok(await page.locator('[data-cm-btn=settings]').isVisible(), 'settings must remain accessible');
          await toggle.click();
          await button.waitFor();
        }
      }
      if (subpage === 'updates') assert.equal(await page.locator('[data-channel]').count(), 2);
      if (subpage === 'languages') assert.equal(await page.locator('[data-lang]').count(), 12);
      assert.equal(await page.locator('[data-action="diag-report-toggle"]').count(), subpage === 'feedback' ? 1 : 0);
      assert.equal(await page.locator('[data-action="info-whats-new"]').count(), 0);
      assert.deepEqual(errors, [], host + ' ' + subpage + ': ' + errors.join(' | '));
    }
    await checkCompact(page, host);
    if (host === 'opencode') {
      await page.evaluate(() => {
        const { state } = window.ui;
        state.projectKey = 'test';
        state.compactCompiled = 'Native transport must not send this';
        state.compactDraft = { projectKey:'test', sessionUid:state.sessionUid, fullText:'Approved plus detail', compactText:'Approved' };
      });
      const save = page.locator('[data-action="compact-this-chat"]');
      assert.equal(await save.locator('.cm-sc-btn-lbl').innerText(), UI_STRINGS.ru.scOpenCodeSave);
      assert.equal(await save.locator('.cm-sc-rec-tag').innerText(), UI_STRINGS.ru.scRecommended);
      await save.click();
      await page.locator('[data-compact-status]').filter({hasText:UI_STRINGS.ru.scOpenCodeNext}).waitFor({timeout:2500});
      const result = await page.evaluate(() => [window.testState.checkpoint?.compactText, !!window.testState.sent]);
      assert.deepEqual(result,['Approved', false]);
    }
    if (host === 'codex') await checkCodexPanes(page);
    await page.evaluate(() => { if (window.topbar) window.topbar.destroy(); else window.ui.dispose(); });
    await page.close();
    assert.deepEqual(errors, []);
    console.log(host + ' shared menu and compact checks passed');
  }
}

try {
  await runChecks();
} finally {
  await browser.close();
}
