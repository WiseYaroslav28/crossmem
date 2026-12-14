// Browser acceptance for the shared search renderer. No database, profiles or external requests.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import ui from '../src/ui_bundle.cjs';
import { IDE_IDS } from '../src/ide_registry.js';
import { renderBrowserI18nScript } from '../src/ui_i18n.js';
const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
const browser = await chromium.launch({
  headless: true, args: ['--disable-background-networking', '--disable-sync'],
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
});

async function check(host, width) {
  const page = await browser.newPage({ offline: true, locale: 'ru-RU', viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.setContent('<!doctype html><html lang="ru"><body><main></main></body></html>');
  await page.addScriptTag({ content: renderBrowserI18nScript() });
  await page.addScriptTag({ content: ui.unifiedSource() });
  await page.evaluate(async host => {
    const uid = host + ':test';
    const overview = { ok: true, hostSource: host, activeSession: { sessionUid: uid, projectKey: 'demo', projectLabel: 'CrossMem', title: 'Проверка поиска' },
      config: { chronicle: {} }, uiPrefs: { lang: 'ru', wizardCompleted: true } };
    const events = window.events = { searches: [], library: 0 };
    const adapter = {
      getOverview: async () => overview,
      async search(input) {
        events.searches.push(input);
        if (input.query === 'wait') await new Promise(r => { events.release = r; });
        return { ok: true, hits: [{ title: 'Обновление панели', snippet: input.query, source: host,
          sessionUid: uid, turnIndex: 1, projectLabel: 'CrossMem', role: 'user' }],
          chronicleHits: [{ title: 'Панель инструментов', summary: 'Видимость каждой кнопки можно настроить отдельно.', lastSource: 'codex' }],
          mediaHits: [{ file_name: 'panel.png', l0_summary: 'Панель поиска', kind: 'image' }] };
      },
      async getMedia() { events.library++; return { ok: true, items: [{ file_name: 'library.png', kind: 'image' }] }; },
    };
    window.ui = window.mountCrossmemUnifiedUi(adapter, { root: document.querySelector('main'), initialView: 'search',
      initialSessionUid: uid, hostSource: host, hideTopbar: true, onClose() {} });
    await window.ui.init(overview);
  }, host);
  const panel = page.locator('.cm-search');
  const control = (name, value) => page.locator('[data-search-' + name + '="' + value + '"]');
  const click = (name, value) => control(name, value).click();
  const filters = page.locator('[data-action="search-filters"]');
  const take = async stage => {
    assert.deepEqual(errors, []);
    assert.equal(await panel.evaluate(n => n.scrollWidth <= n.clientWidth + 1), true, host + ' overflow ' + stage);
    if (process.env.CROSSMEM_TEST_SCREENSHOTS) await panel.screenshot({
      path: path.join(process.env.CROSSMEM_TEST_SCREENSHOTS, 'search-' + host + '-' + width + '-' + stage + '.png'),
    });
  };
  await panel.waitFor();
  assert.equal(await filters.getAttribute('aria-expanded'), 'false');
  assert.equal(await panel.locator('.cm-find-choice').count(), 3);
  assert.equal(await panel.locator('.cm-find-toolbar').evaluate(n => getComputedStyle(n).display), 'grid');
  await take('initial');
  await click('area','project');
  await filters.click();
  await click('ide','codex');
  await click('ide','agy');
  await click('role','user');
  await panel.locator('.cm-find-agents input').check();
  await take('filters');
  await filters.click();
  const query = panel.getByRole('searchbox');
  await query.fill('wait');
  await query.press('Enter');
  await page.waitForFunction(() => !!events.release);
  await query.fill('Нужно обновить панель поиска');
  await query.press('Enter');
  await panel.getByText('Нужно обновить панель поиска').waitFor();
  await page.evaluate(() => events.release());
  assert.doesNotMatch(await panel.innerText(), /wait/);
  assert.equal(await query.evaluate(q => document.activeElement === q), true);
  const last = () => page.evaluate(() => events.searches.at(-1));
  assert.deepEqual((await last()).sources, ['codex', 'agy']);
  assert.equal((await last()).searchArea, 'project');
  assert.equal((await last()).role, 'user');
  assert.equal((await last()).includeSubagents, true);
  assert.match(await panel.innerText(), /Codex, AntiGravity/);
  await take('results');
  await click('area','chat');
  assert.equal((await last()).searchArea, 'current');
  assert.equal((await last()).includeSubagents, false);
  assert.equal((await last()).sessionUid, host + ':test');
  assert.equal(await panel.locator('.cm-find-hit').count(), 1);
  await click('area','project');
  await page.locator('[data-action=search-reset]').click();
  await filters.click();
  await click('scope','memory');
  assert.equal(await panel.locator('.cm-find-hit').count(), 1);
  await click('scope','media');
  await panel.getByText('panel.png', { exact:true }).waitFor();
  assert.equal(await page.evaluate(() => events.library), 0);
  await click('area','all');
  await panel.getByText('library.png', { exact:true }).waitFor();
  assert.equal(await page.evaluate(() => events.library), 1);
  await click('scope','chats');
  await page.locator('[data-action=search-settings]').click();
  await page.locator('[data-settings-tab="search"]').waitFor();
  await page.evaluate(() => window.ui.setView('search'));
  assert.equal(await query.inputValue(), 'Нужно обновить панель поиска');
  await query.fill('');
  await page.evaluate(() => window.ui.setView('media'));
  await panel.getByText('library.png', { exact:true }).waitFor();
  await click('kind', 'pdf');
  assert.equal(await page.evaluate(() => events.library), 3);
  await click('scope', 'all');
  await page.evaluate(() => window.ui.dispose());
  await page.close();
  assert.deepEqual(errors, []);
  console.log('Shared search passed', host, width);
}
try {
  for (const host of IDE_IDS) await check(host, ['kiro', 'opencode'].includes(host) ? 320 : 560);
} finally { await browser.close(); }
