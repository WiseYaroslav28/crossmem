// npm run setup:ui, then node scripts/test-wrapped-ui.mjs (optional CHROME_PATH).
// Real Wrapped document, isolated Chrome context, offline routes and a memory-only clipboard.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { IDE_CAPABILITIES, IDE_IDS } from '../src/ide_registry.js';
import { UI_LANGS } from '../src/ui_i18n.js';
import { IDE_META } from '../src/wrapped.js';

const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
const template = readFileSync(new URL('../src/wrapped_ui.html', import.meta.url), 'utf8');
const marker = '/*__WRAPPED_IDES__*/null';
assert.ok(template.includes(marker), 'Keep the test and WebUI registry injection in sync');
const html = template.replace(marker, () => JSON.stringify(IDE_META));
const origin = 'https://wrapped.test';
const year = 2026;
const all = IDE_IDS;
assert.deepEqual(Object.keys(IDE_META), all);
assert.deepEqual(all, ['agy', 'codex', 'claude', 'opencode', 'kiro']);
const brand = ids => ids.length === all.length ? 'CrossMem' : ids.map(id => IDE_CAPABILITIES[id].label).join(' + ');
const sources = ids => ids.length === all.length ? null : ids.join(',');
// Every subset has a unique total, even after an out-of-order response.
const total = ids => ids.reduce((sum, id) => sum + 2 ** all.indexOf(id), 0);
function stats(ids, active) {
  const available = all.map(id => ({
    ...IDE_META[id], chats: 100 + total([id]), matchingChats: active.includes(id) ? total([id]) : 0,
    prompts: active.includes(id) ? total([id]) * 2 : 0, tokens: active.includes(id) ? total([id]) * 1000 : 0,
  }));
  const n = total(ids.filter(id => active.includes(id)));
  return {
    engine: 'crossmem', year, availableYears: [year], hasData: !!n, userName: 'Fixture-' + n,
    sources: { selected: ids, available },
    ideSplit: available.filter(i => i.matchingChats && ids.includes(i.id)).map(i => ({
      ...i, chats: i.matchingChats, sharePct: Math.round(i.matchingChats / n * 100), hours: i.matchingChats, peakHour: 9, totalUsd: 0,
    })),
    period: { mode: 'year' }, scope: { mode: 'all', availableProjects: [] },
    overview: { totalChats: n, prompts: 2 * n, totalHours: n, quizChoices: [1, 2, 3], quizAnswer: n },
    calendar: { activeDays: 0, longestStreak: 0 }, projects: { top: [] }, models: { top: [] },
    clock: { hours: Array(24).fill(n), peakHour: 9, nightPct: 0, twinCity: { emoji: '☀', name: 'Test' } },
    tokens: { total: n * 1000, input: n * 750, output: n * 250, cacheRead: 0, cacheHitPct: 0, checkpoints: 0 },
    receipt: { inputUsd: n, outputUsd: n, cacheReadUsd: 0, cacheSavingsUsd: 0, totalUsd: 2 * n, valueMultiplier: 1, activeMonths: 1 },
    toolbox: { totalCalls: 0 }, codebase: { topLanguages: [], topFiles: [] },
    vibe: { promptAge: 30, ageReasons: [], archetype: 'precisionSurgeon', thanksCount: 0 },
  };
}

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--disable-background-networking', '--disable-sync'],
});
let hold;
try {
  const page = await browser.newPage({
    offline: true, serviceWorkers: 'block', acceptDownloads: false, locale: 'ru-RU',
    viewport: { width: 1280, height: 1040 }, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(5000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  let active = all;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === 'GET') {
      if (url.pathname === '/wrapped') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      if (url.pathname === '/api/wrapped/progress') return route.fulfill({ json: { total: 0 } });
      if (url.pathname === '/api/wrapped') {
        const selected = url.searchParams.get('sources');
        requests.push(selected);
        const json = stats(selected ? selected.split(',') : all, active);
        if (hold && selected === 'opencode') await hold.promise;
        return route.fulfill({ json });
      }
    }
    errors.push('Unexpected request ' + request.url());
    return route.abort();
  });
  await page.addInitScript(() => {
    window.probe = { paint: [], copy: [] };
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.probe.copy.push(text); } },
    });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      const result = fillText.apply(this, args);
      if (this.canvas.id === 'share-canvas') window.probe.paint.push(String(args[0]));
      return result;
    };
  });

  const chip = (id, popup = false) => page.locator((popup ? '#ide-popover' : '#slide-inner') + ' .ide-chip[data-source="' + id + '"]');
  const allLabel = async () => (await chip('all').textContent()).trim();
  const tabs = page.locator('#progress-row [role=tab]');
  async function checkCover(ids) {
    await chip('all').waitFor();
    const isAll = ids.length === all.length;
    const name = brand(ids);
    const label = isAll ? await allLabel() : name;
    const mark = ids.length === 1 ? ids[0] : 'crossmem';
    assert.deepEqual(errors, []);
    assert.equal(requests.at(-1), sources(ids), 'API filter');
    assert.equal(new URL(page.url()).searchParams.get('sources'), sources(ids), 'URL filter');
    assert.equal(await page.locator('#hud-brand-name').textContent(), name);
    assert.equal(await page.locator('#hud-all').textContent(), isAll ? label : '');
    assert.equal(await page.locator('#hud-source-mark').getAttribute('data-id'), mark);
    assert.equal(await page.title(), (isAll ? name + ' · ' + label : name) + ' Wrapped');
    const heading = page.locator('#slide-inner .cover-identity');
    assert.equal(await heading.getAttribute('data-brand'), mark);
    assert.equal(await heading.locator('strong').textContent(), label);
    const chips = await page.locator('#slide-inner .ide-chip').evaluateAll(nodes =>
      nodes.map(n => [n.dataset.source, n.classList.contains('active'), n.getAttribute('aria-pressed')]));
    const counts = await page.locator('#slide-inner .ide-cnt').allTextContents();
    assert.deepEqual(counts, all.map(id => String(active.includes(id) ? total([id]) : 0)));
    assert.deepEqual(chips, ['all', ...all].map(id => {
      const pressed = isAll ? id === 'all' : ids.includes(id);
      return [id, pressed, String(pressed)];
    }));
    const n = total(ids.filter(id => active.includes(id)));
    if (!n) {
      assert.equal(await tabs.count(), 1);
      assert.equal(await page.locator('#card-name-inp, #share-canvas').count(), 0);
    } else {
      assert.equal(await page.locator('#card-name-inp').inputValue(), 'Fixture-' + n);
    }
  }

  async function checkQuizAndReceipt(ids) {
    const name = brand(ids);
    const title = ids.length === all.length ? name + ' · ' + await allLabel() : name;
    await tabs.nth(1).click();
    await page.locator('#slide-inner .quiz-stack').waitFor();
    const quiz = await page.locator('#slide-inner .h-title').textContent();
    assert.ok(quiz.includes(name) && quiz.includes(String(year)), quiz);
    assert.doesNotMatch(quiz, /anti\s*gravity|[{}]/i);
    // With these fixtures only the vibe and sharing slides follow the receipt.
    await tabs.nth(-3).click();
    assert.equal(await page.locator('.receipt .rec-title').textContent(), title.toUpperCase() + ' ' + year);
    assert.doesNotMatch(await page.locator('.receipt').textContent(), /anti\s*gravity|[{}]|undefined|NaN/i);
    await tabs.first().click();
  }

  async function checkShare(ids) {
    const name = brand(ids);
    const title = ids.length === all.length ? name + ' · ' + await allLabel() : name;
    await tabs.last().click();
    await page.locator('#share-canvas').waitFor();
    for (const [index, height] of [1920, 1080].entries()) {
      await page.evaluate(() => { window.probe.paint = []; window.probe.copy = []; });
      await page.locator('.share-fmt-btn').nth(index).click();
      await page.locator('.share-actions button').first().click();
      const result = await page.locator('#share-canvas').evaluate(c => ({
        width: c.width, height: c.height, alpha: c.getContext('2d').getImageData(0, 0, 1, 1).data[3],
        paint: window.probe.paint, copied: window.probe.copy,
      }));
      assert.deepEqual([result.width, result.height, result.alpha], [1080, height, 255]);
      assert.equal(result.copied.length, 1);
      assert.ok(result.paint.includes(title.toUpperCase()), 'Canvas brand ' + title);
      assert.ok(result.copied[0].includes(title), 'Clipboard brand ' + title);
      for (const text of [result.paint.join('\n'), result.copied[0]]) {
        assert.doesNotMatch(text, /\b(?:undefined|null|NaN)\b|\{\w+\}/);
      }
    }
    await tabs.first().click();
    await checkCover(ids);
  }

  await page.goto(origin + '/wrapped?lang=ru&year=' + year);
  await checkCover(all);
  assert.equal(await allLabel(), 'Все IDE');
  await checkShare(all);
  for (const id of all) {
    await chip(id).click();
    await checkCover([id]);
    await checkShare([id]);
  }
  await page.locator('#hud-ide').click();
  await chip('agy', true).click();
  await checkCover(['agy']);
  await page.locator('#hud-ide').click();
  await chip('codex', true).click();
  await checkCover(['codex']);
  const multi = page.locator('#ide-popover [data-ide-multi]');
  const beforeDraft = requests.length;
  await page.locator('#hud-ide').click();
  await multi.click();
  await chip('codex', true).click();
  assert.ok(await multi.isDisabled());
  await chip('opencode', true).click();
  await chip('kiro', true).click();
  assert.equal(requests.length, beforeDraft, 'draft changes do not fetch');
  await multi.click();
  await checkCover(['opencode', 'kiro']);
  assert.equal(requests.length, beforeDraft + 1);
  await checkShare(['opencode', 'kiro']);
  await chip('all').click();
  await checkCover(all);
  console.log('Five IDEs, combined filter, All and both share layouts passed.');

  assert.equal(UI_LANGS.length, 12);
  for (const { code } of UI_LANGS) {
    await page.locator('#lang-select').selectOption(code);
    assert.equal(await page.locator('html').getAttribute('lang'), code);
    const label = await allLabel();
    assert.ok(label && !/[{}]/.test(label), code);
    if (code !== 'en') assert.notEqual(label, 'All IDEs', code);
    await checkCover(all);
    await checkQuizAndReceipt(all);
    await checkShare(all);
    await chip('codex').click();
    await checkCover(['codex']);
    await checkQuizAndReceipt(['codex']);
    await chip('all').click();
    await checkCover(all);
  }
  console.log('Titles, quiz, receipt, canvas and clipboard passed in all 12 languages.');

  // Start a second selection before the first response arrives. A stale payload
  // must not replace the new totals, including when Chrome cancels the old fetch.
  hold = Promise.withResolvers();
  const first = page.waitForRequest(req => new URL(req.url()).searchParams.get('sources') === 'opencode');
  await chip('opencode').click();
  const delayed = await first;
  await page.locator('#hud-ide').click();
  await chip('all', true).click();
  await checkCover(all);
  hold.resolve();
  hold = null;
  const response = await delayed.response();
  if (response) await response.finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await checkCover(all);

  active = ['codex'];
  await page.goto(origin + '/wrapped?lang=ru&year=' + year);
  await checkCover(all);
  await checkShare(all);
  await chip('kiro').click();
  await checkCover(['kiro']);
  await chip('codex').click();
  await checkCover(['codex']);

  active = [];
  await page.goto(origin + '/wrapped?lang=ru&year=' + year + '&sources=kiro');
  await checkCover(['kiro']);
  await chip('opencode').click();
  await checkCover(['opencode']);
  await chip('all').click();
  await checkCover(all);
  assert.deepEqual(errors, []);
  console.log('Out-of-order responses and empty reports passed.');
} finally {
  hold?.resolve();
  await browser.close();
}
