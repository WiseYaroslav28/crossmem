// Verify what is actually delivered, including the adapter, shadow root and styles.
// --live reads the localhost widget only. Browser interactions never reach the user's data.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buildHttpHostTopbarBundle } from '../src/codex_launcher.js';

const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
const live = process.argv.includes('--live');
const shots = process.env.CROSSMEM_TEST_SCREENSHOTS;
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  headless: true, args: ['--disable-background-networking', '--disable-sync'],
});
const failures = [];
try {
  for (const host of ['codex', 'opencode']) {
    const expected = buildHttpHostTopbarBundle(host);
    const code = live ? await (await fetch('http://127.0.0.1:39229/api/ui/host-widget.js?host=' + host)).text() : expected.code;
    if (code !== expected.code) failures.push(host + ' served bundle differs from the checkout');
    for (const width of [960, 344]) {
      const page = await browser.newPage({ viewport: { width, height: 930 }, locale: 'ru-RU', colorScheme: 'dark' });
      page.setDefaultTimeout(4800);
      page.on('pageerror', error => failures.push(error.message));
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><html lang="ru"><body style="margin:0;background:#191919"><header></header><main><form><button type="button" data-composer-navigation-target="reasoning">Model</button></form></main></body></html>');
      await page.evaluate(host => {
        const main = '33333333-3333-4333-8333-333333333333';
        const sessionUid = host + ':' + main;
        if (host === 'codex') {
          const form = document.querySelector('form');
          form.style = 'position:fixed;bottom:10px;left:20px;width:300px';
          form.setAttribute('data-codex-composer-root', '');
          form.insertAdjacentHTML('beforeend', '<div class="ProseMirror" contenteditable="true" role="textbox" style="height:40px"></div>');
          form.insertAdjacentHTML('beforebegin', '<nav data-app-action-sidebar-thread-active="true" data-app-action-sidebar-thread-id="local:' + main + '"></nav>');
          window.setResponse = busy => {
            form.__reactFiber$test = { memoizedProps: { conversationId:'local:' + main, isResponseInProgress:busy } };
            form.dataset.state = busy ? 'streaming' : 'idle';
          };
        }
        const activeSession = { sessionUid, projectKey: 'CrossMem-Suite', displayTitle: 'Проверка хуков' };
        const cards = [
          ['Не сжимать чат во время ответа','Показывать причину блокировки до запуска анализа.', 'codex', true, 'rule'],
          ['Одна панель для всех сред', 'CrossMem задаёт интерфейс. Features добавляет перевод среды.', 'agy', true, 'decision'],
          ['Проверить первое включение хуков', 'Убедиться, что открывается раздел «Хуки» в Codex.', 'codex', false, 'task'],
          ['Длинное название без пробелов ' + 'Пример'.repeat(48), 'Подробный текст решения. '.repeat(48), 'kiro', false, 'decision'],
        ].map(([title,layer2Summary,lastSource,pinned,moduleTag],i) => ({
          title, layer2Summary, lastSource, pinned, moduleTag, kind: 'decision', state: 'foreground_active',
          projectKey: activeSession.projectKey, topicId: 'demo-' + i, scopeSessionUid:i===2 ? sessionUid : '',
        }));
        const contents = {
          getOverview: { hostSource: host, activeSession, version:'1.12.2', uiPrefs: { lang:'ru', wizardCompleted:true, updateChannel:'beta' },
            hookStatus: { ide: host, injectEnabled:true }, config:{ chronicle:{ injectMode:'every_turn', provider:'mock' } } },
          getChronicle: { activeSession, activeProjectKey:activeSession.projectKey, plane1:cards, plane2:[], plane3:[], archive:[],
            viewTotals:{ all:160, chat:3, focus:4 }, counts:{ plane1:4,plane2:3,plane3:56,archive:97,pinned:2 }, branchCardsCount:3 },
          verifyCodexHooks: { state:'trusted_unverified', installedComplete:true, wantAutoInject:true },
          getDiagnostics: { overall:'warn',checks:[{id:'ide_integration',status:'warn'}] },
          getBookmarks: { sessionUid, items:[] },
        };
        window.setMeter = async (percent, configured) => {
          contents.getOverview.hasAiProvider = configured;
          contents.getOverview.contextUsage = {available:true, percent, tokensUsed:percent * 2580, contextLimit:258000};
          await window.__crossmemCodexInstance.controller.loadOverview(true);
        };
        window.EventSource = class { addEventListener() {} close() {} };
        window.fetch = async (_, options) => {
          const method = options?.body ? JSON.parse(options.body).method : '';
          return new Response(JSON.stringify({ok:true,...contents[method]}));
        };
      }, host);
      await page.addScriptTag({ content:code });
      await page.waitForFunction(() => window.__crossmemCodexInstance?.controller.state.overview?.ok);
      const shot = async view => {
        const panel = page.locator('.cm-pop-card.open');
        await panel.waitFor();
        if (shots && host === 'codex') await panel.screenshot({ path:path.join(shots, (live ? 'served-' : 'preview-') + width + '-' + view + '.png'), animations:'disabled' });
        const problems = await panel.evaluate((el, view) => {
          const issues = [];
          const by = q => el.querySelector(q);
          if (el.scrollWidth > el.clientWidth + 1) issues.push('horizontal overflow');
          if (view === 'menu') {
            const copy = by('.cm-settings-copy');
            if (!copy || getComputedStyle(copy).flexDirection !== 'column' || getComputedStyle(copy).display !== 'flex') issues.push('menu text not stacked');
          }
          if (view === 'memory') {
            const item = by('.cm-pm-row');
            const subtitle = by('.cm-pm-abstract');
            if (!item || !subtitle || subtitle.getBoundingClientRect().top < item.querySelector('strong').getBoundingClientRect().bottom - 1) issues.push('summary beside title');
            if (getComputedStyle(by('.cm-pm-counts')).display !== 'grid') issues.push('missing count grid');
            if (Array.from(el.querySelectorAll('.cm-pm-row')).some(x => x.offsetHeight > 175)) issues.push('long topic not clamped');
          }
          return issues;
        }, view);
        failures.push(...problems.map(p => [host,width,view,p].join(' ')));
      };
      for (const [id, name, ready] of [['settings','menu','.cm-settings-copy'],['chronicle','memory','.cm-pm-row'],['search','search','input']]) {
        await page.locator('[data-cm-btn="' + id + '"]').click();
        await page.locator('.cm-pop-card.open ' + ready).first().waitFor();
        await shot(name);
      }
      if (host === 'codex') {
        await page.locator('[data-cm-btn="search"]').click();
        const notice = page.locator('[data-cm-ctx-alert-toast].open');
        const pill = page.locator('[data-cm-btn="context"]');
        await page.evaluate(() => window.setMeter(81, true));
        await pill.filter({ hasText:'81%' }).waitFor();
        assert.equal(await notice.count(), 0, 'unconfirmed composer state');
        await page.evaluate(async () => {
          await window.setMeter(82, false);
          window.setResponse(false);
        });
        await pill.filter({ hasText:'82%' }).waitFor();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await notice.count(), 0, 'no model for compression');
        await page.evaluate(() => { window.setResponse(true); return window.setMeter(87, true); });
        await pill.filter({ hasText:'87%' }).waitFor();
        assert.equal(await notice.count(), 0, 'busy chat');
        await page.evaluate(() => window.setResponse(false));
        await notice.waitFor();
        const rect = await notice.boundingBox(), anchor = await pill.boundingBox();
        assert.ok(rect.x >= 0 && rect.x + rect.width <= width);
        assert.ok(Math.abs(anchor.x + anchor.width - rect.x - rect.width) < 1, 'notice right edge');
        assert.ok(Math.abs(rect.y - anchor.y - anchor.height - 8) < 1, 'notice below meter');
        if (shots) {
          const x = Math.max(0, Math.floor(rect.x - 24));
          await page.screenshot({ path:path.join(shots, (live ? 'served-' : 'preview-') + width + '-notice.png'),
            animations:'disabled', clip: { x, y:0, width:Math.min(width-x, Math.ceil(rect.width+88)), height:Math.ceil(rect.y+rect.height+20) } });
        }
        await notice.locator('.cm-cst-x').click();
        await page.evaluate(() => window.setMeter(92, true));
        await pill.filter({ hasText:'92%' }).waitFor();
        assert.equal(await notice.count(), 0, 'no repeat above threshold');
      }
      await page.close();
      console.log(host, width, live ? 'live' : 'local', expected.sig);
    }
  }
} finally { await browser.close(); }
assert.deepEqual(failures, [], 'Panel delivery and layout');
