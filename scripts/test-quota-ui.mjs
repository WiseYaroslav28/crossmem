import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { renderBrowserI18nScript } from '../src/ui_i18n.js';
import uiBundle from '../src/ui_bundle.cjs';

test('quota labels translate the local snapshot across all 12 languages, preserve zero and ignore stale countdowns', () => {
  const window = {};
  vm.runInNewContext(renderBrowserI18nScript() + '\n' + fs.readFileSync(new URL('../src/desktop_ui.js', import.meta.url), 'utf8'), { window });
  const format = window.crossmemDesktop.quotaLabels;
  const w = { shortLabel:'1w', remainingPercent:0, resetsIn:'6d 1h' };
  assert.equal(format(w, 'ru').left, 'Осталось 0%');
  assert.equal(format(w, 'ru').reset, 'Сброс через 6 дн. 1 ч');
  assert.equal(format(w, 'uk').left, 'Залишилось 0%');
  assert.equal(format(w, 'de').left, '0% übrig');
  assert.equal(format(w, 'ja').left, '残り 0%');
  assert.equal(format(w, 'en').reset, 'Resets in 6d 1h');
  assert.equal(format({ ...w, resetsAtMs:Date.now()-100 }, 'ru').reset, '');
  assert.equal(format({ ...w, resetsAtMs:Date.now()+29*60000 }, 'ru').reset, 'Сброс через 29 мин');
  assert.equal(format({ kind:'24h' }, 'ru').left, '—');
});

// Run like test-shared-ui.mjs, with isolated Chromium and an offline page.
test('Codex and OpenCode keep the supplied periods on both the pill and the panel', async t => {
  const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
  const executablePath = process.env.CHROME_PATH || process.env.CROSSMEM_TEST_CHROMIUM;
  const browser = await chromium.launch({ headless:true, ...(executablePath ? { executablePath } : { channel:'chrome' }),
    args:['--disable-background-networking','--disable-sync'] });
  t.after(() => browser.close());
  const weekly = { kind:'1w', shortLabel:'1w', windowMinutes:10080, usedPercent:84, remainingPercent:16, minutes:8700 };
  const five = { kind:'5h', shortLabel:'5h', windowMinutes:300, usedPercent:26, remainingPercent:74, minutes:125 };
  const daily = { ...five, kind:'24h', shortLabel:'24h', windowMinutes:1440 };
  const context = { kind:'ctx', shortLabel:'ctx', contextWindow:100000, usedTokens:16000,
    remainingTokens:84000, compactionTrigger:80000, timeRemainingPercent:80, remainingPercent:84 };
  for (const [id, lang, windows, expected] of [
    ['weekly','ru',[weekly], /Сброс через 6 дн. 1 ч/],
    ['both','ru',[weekly,five], /Лимит на 5 часов/],
    ['daily','en',[daily,weekly], /Daily limit/],
    ['de_both','de',[weekly,five], /5-Stunden-Limit/],
    ['ja_both','ja',[weekly,five], /5 時間上限/],
    ['ctx','ru',[context], /Свободно 84k из 100k токенов/],
  ]) {
    const hostSource = id === 'ctx' ? 'opencode' : 'codex';
    const page = await browser.newPage({ offline:true, viewport:{ width:940, height:660 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    const editor = hostSource === 'codex' ? '<form><div class="ProseMirror" role="textbox" contenteditable="true" style="height:40px"></div>' +
      '<div data-composer-footer-responsive style="display:flex"><button>+</button>' +
      '<button data-composer-navigation-target="reasoning">Model</button></div></form>' :
      '<div data-slot="composer-face"><textarea></textarea><div style="display:flex"><button>Model</button><button>Send</button></div></div>';
    await page.setContent('<!doctype html><header></header><main data-app-shell-main-pane style="position:fixed;right:24px;bottom:36px;width:600px">' + editor + '</main>');
    await page.addScriptTag({ content:renderBrowserI18nScript() });
    await page.addScriptTag({ content:uiBundle.desktopSource() });
    await page.addScriptTag({ path:fileURLToPath(new URL('../src/codex_topbar_runtime.js', import.meta.url)) });
    await page.evaluate(({hostSource, lang, windows}) => {
      for (const item of windows) if (item.minutes) item.resetsAtMs = Date.now() + item.minutes*60000;
      const quota = { available:true, planType:'Prolite', windows,
        weekly:windows.find(w => w.kind === '1w'), fiveHour:windows.find(w => w.kind === '5h'),
        limitMode:hostSource === 'opencode' ? 'context_limit' : 'rate_limits' };
      window.topbar = window.mountCrossmemCodexTopbar({
        getOverview:async () => ({ ok:true, hostSource, quota, uiPrefs:{lang}, config:{} }),
        getChronicle:async () => ({ ok:true, items:[] }),
        getBookmarks:async () => ({ ok:true, items:[] }),
      }, { hostSource });
    }, { hostSource, lang, windows });
    const pill = page.locator('[data-cm-btn="quota"]');
    await pill.click();
    const popup = page.locator('.cm-q-panel.open');
    await popup.waitFor();
    assert.equal(await pill.locator('.cm-cq-line').count(), windows.length);
    assert.equal(await popup.locator('.cm-q-row').count(), windows.length);
    const copy = await popup.innerText();
    assert.match(copy, expected);
    assert.doesNotMatch(copy, /undefined|NaN|OpenAI|индиго/);
    if (lang === 'ru') assert.doesNotMatch(copy + await pill.getAttribute('title'), /\d+[dhm]\b/);
    if (id === 'weekly') assert.doesNotMatch(copy, /5 часов/);
    assert.equal(await popup.evaluate(node => node.scrollWidth - node.clientWidth), 0);
    if (process.env.CROSSMEM_TEST_SCREENSHOTS) await popup.screenshot({
      path:path.join(process.env.CROSSMEM_TEST_SCREENSHOTS, 'limits-' + id + '.png'), animations:'disabled',
    });
    await popup.locator('[data-action="quota-close"]').click();
    await popup.waitFor({ state:'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
  }
});
