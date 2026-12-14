// Offline browser acceptance test. Run after npm run setup:ui. No profile, RPC or database is used.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { IDE_IDS } from '../src/ide_registry.js';
import { renderBrowserI18nScript } from '../src/ui_i18n.js';
import uiBundle from '../src/ui_bundle.cjs';

const { chromium } = createRequire(new URL('../dev/ui-tools/package.json', import.meta.url))('playwright');
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--disable-background-networking', '--disable-sync'],
});

async function mount({ host, sources }) {
  const planes = ['plane1', 'plane2', 'plane3', 'archive'];
  const states = ['foreground_active', 'parked_needs_return', 'deferred_backlog', 'completed_archived'];
  const sourceSession = host + ':main', projectKey = 'fixture';
  const samples = [
    ['Память боковой ветки', 'Черновики доступны в этой ветке. Для переноса в проект выберите нужные темы.'],
    ['Единое меню CrossMem', 'Поиск, память и настройки доступны из верхней панели.'],
    ['Первый запуск', 'При пропуске настройки оставляем в меню кнопку «Продолжить».'],
    ['Обновление индикатора контекста', 'После сжатия обновляем процент по событию активного чата.'],
    ['Проверка перед выпуском', 'Прогнать сценарии установки и обновления для пяти сред.'],
    ['Закладки', 'Удалённую закладку можно вернуть сразу после удаления.'],
    ['Канал обновлений', 'Выбор бета-версии хранится в настройках.'],
  ];
  const fixture = window.fixture = { writes: [], policies: [], merges: [], reads: [], cards: [], history: [] };
  for (const [i, n] of [28, 32, 80, 40].entries()) {
    for (let j = 0; j < n; j++) {
      const topicId = planes[i] + '-' + j;
      fixture.cards.push({
        topicId, projectKey, state: states[i], title: (i === 0 && samples[j]?.[0]) || 'Тема ' + topicId,
        pinned: j === 1, version: 3, lastSource: j === 0 || j === 2 ? host : sources[j % sources.length],
        kind: j === 2 ? 'handoff' : 'decision',
        lastSessionUid: j === 0 || (i === 0 && j === 2) ? sourceSession : '',
        layer2Summary: (i === 0 && samples[j]?.[1]) || 'Решение ' + topicId, scopeSessionUid: j === 0 ? sourceSession : '',
        layer3: { canonFacts: [{ id: 'F1', text: 'Перенос темы требует подтверждения.', steps: [7] }],
          knownDefects: [{ id: 'D1', status: 'open', title: 'Проверить видимость после смены ветки' }] },
        revisions: [{ version: 3, change_reason: 'latest' }, { version: 2, change_reason: 'previous', fullText: 'Снимок версии 2' }],
      });
    }
  }
  const original = fixture.cards[0];
  Object.assign(original.layer3, {
    fullText: 'В этом чате обсуждаем вариант интерфейса, доступный только участникам текущего диалога.',
    autoSummary: false, goal: 'Поделиться готовыми решениями с командой.', rationale: 'Приватные записи видны в этом чате.',
    nextSteps: ['Проверить факты', 'Объединить ветку'], transformationLineage: ['Первая правка'],
  });
  original.sourceAnchors = [{ source: host, sessionUid: sourceSession, turnFrom: 12, turnTo: 14 }];
  original.linkedMedia = ['media-01'];
  original.links = [{ relation: 'depends_on', topicId: 'archive-39', title: 'Тема archive-39' }];
  Object.assign(fixture.cards[2].layer3, { fullText: 'Контекст '.repeat(600) + 'хвост сводки', autoSummary: true });
  fixture.cards[10].title = 'Приглашение к обсуждению правил хранения закладок в разных средах '.repeat(3);
  fixture.cards[10].layer2Summary = 'Подробное описание изменений для узких экранов '.repeat(4);
  Object.assign(fixture.cards.at(-1).layer3, { fullText: 'Старый текст', truncated: true, historicCheckpoint: true });
  fixture.cards.at(-1).lastSource = 'user';
  const overview = (sessionUid = sourceSession) => ({
    ok: true, hostSource: host, activeSession: { sessionUid, projectKey, displayTitle: 'Демо' },
    config: { chronicle: { provider: 'local', injectMode: 'every_turn' } }, uiPrefs: { lang: 'ru' },
  });
  const adapter = {
    getOverview: async ({ sessionUid }) => overview(sessionUid),
    subscribeEvents: handler => { fixture.emit = handler; return () => { fixture.emit = null; }; },
    async historySync(args) {
      fixture.history.push(structuredClone(args));
      const state = { projectKey, jobId: 'mock-job', model: 'local-test', completedChunks: 1, totalChunks: 2, percent: 46 };
      if (args.op === 'scan') return { ok: true, model: state.model, providerReady: true, scope: 'project', connectionId: 'fixture',
        bySource: { [host]: 3 }, sessionCount: 3, turnCount: 19, estimatedRequests: 2 };
      if (args.op === 'start') return { ok: true, state: { ...state, status: 'running' } };
      if (args.op === 'status') return { ok: true, state: { ...state, percent: 100, completedChunks: 2, status: 'review_ready',
        draftItems: [
          { id: 'D1', title: 'Вторая стадия обновления', layer2Summary: 'Проверить настройки автообновления',
            kind: 'topic', state: 'foreground_active', sourceChats: ['Демо'], canonFacts: [{ text: 'Выбор канала сохраняется' }] },
          { id: 'D2', title: 'Обсуждение архива', layer2Summary: 'Проверить доступность старых записей',
            kind: 'decision', state: 'completed_archived' },
        ] } };
      if (args.op === 'apply') return { ok: true, state: { ...state, status: 'applied' } };
      throw Error('Unexpected history operation ' + args.op);
    },
    async getChronicle(args) {
      fixture.reads.push(args);
      const { sessionUid, viewScope, viewSource, viewQuery, viewPinned, viewPlane, offset, limit } = args;
      const all = fixture.cards.filter(c => !c.scopeSessionUid || c.scopeSessionUid === sessionUid);
      const chat = all.filter(c => c.scopeSessionUid === sessionUid || c.lastSessionUid === sessionUid);
      const visible = viewScope === 'chat' ? chat : all;
      const matches = visible.filter(c => (!viewPinned || c.pinned)
        && (!viewSource || viewSource === 'all' || c.lastSource === viewSource)
        && (!viewQuery || c.title.includes(viewQuery)));
      const where = c => c.state === 'active_defect_subtask' ? 'plane1' : planes[states.indexOf(c.state)];
      const counts = Object.fromEntries(planes.map(id => [id, matches.filter(c => where(c) === id).length]));
      counts.pinned = matches.filter(c => c.pinned).length;
      const rows = matches.filter(c => !viewPlane || where(c) === viewPlane);
      const shown = rows.slice(offset, offset + limit);
      const result = structuredClone({
        ok: true, counts, activeProjectKey: projectKey, activeProjectLabel: 'Демо', branchCardsCount: all.filter(c => c.scopeSessionUid).length,
        activeSession: overview(sessionUid).activeSession,
        // Kiro simulates an older core that lacks the independent toolbar count.
        viewTotals: { all: all.length, chat: chat.length,
          ...(host === 'kiro' ? {} : { focus: all.filter(c => where(c) === 'plane1').length }) },
        page: { offset, total: rows.length, hasMore: rows.length > offset + limit, nextOffset: offset + limit },
        ...Object.fromEntries(planes.map(id => [id, shown.filter(c => where(c) === id)])),
        memoryPolicy: { scope: 'project', hostSource: host, includeExternal: true, externalSources: sources.filter(k => k !== host) },
        sourceCounts: Object.fromEntries(sources.map(id => [id, { cards: visible.filter(c => c.lastSource === id).length }])),
      });
      for (const key of planes) for (const c of result[key]) for (const v of c.revisions || []) delete v.fullText;
      const related = viewScope && all.find(c => c.topicId === args.cardId);
      if (related) result.selectedCard = structuredClone({ ...related, plane: where(related) });
      if (fixture.hold) {
        fixture.hold = false;
        await new Promise(resolve => { fixture.release = resolve; });
      }
      if (fixture.wrongThread) {
        fixture.wrongThread = false;
        result.activeSession.sessionUid = host + ':stale';
        result.plane1[0].title = 'Unexpected session';
        result.viewTotals.focus = 999;
      }
      return result;
    },
    async saveCard(patch) {
      fixture.writes.push(patch);
      if (fixture.reject) { fixture.reject = false; return { ok: false, blocked: 'version_mismatch' }; }
      const c = fixture.cards.find(c => c.topicId === patch.topicId);
      if (patch.projectKey !== projectKey || patch.sessionUid !== sourceSession) throw Error('Wrong scope');
      if (!patch.topicId) {
        const created = { ...patch, topicId: 'created', version: 1, lastSource: patch.source };
        fixture.cards.push(created);
        return { ok: true, card: structuredClone(created) };
      }
      if (!c || c.version !== patch.expectedVersion || c.scopeSessionUid !== patch.scopeSessionUid) throw Error('Stale write');
      if (patch.action === 'delete') {
        if (!patch.confirmDelete || c.pinned) throw Error('Unsafe delete');
        fixture.cards.splice(fixture.cards.indexOf(c), 1);
        return { ok: true };
      }
      if (['pin', 'unpin'].includes(patch.action)) c.pinned = patch.action === 'pin';
      else if (patch.action === 'set_state') { c.prev = c.state; c.state = patch.state; }
      else if (patch.action === 'undo') c.state = c.prev;
      else if (patch.action === 'set_defect_status') c.layer3.knownDefects[0].status = patch.defectStatus;
      else {
        for (const key of ['title', 'layer2Summary', 'kind', 'moduleTag']) if (key in patch) c[key] = patch[key];
        for (const key of ['fullText', 'goal', 'nextSteps']) if (key in patch) c.layer3[key] = patch[key];
        for (const op of patch.factOperations || []) {
          const facts = c.layer3.canonFacts;
          const target = facts.find(f => f.id === op.targetId);
          if (op.op === 'ADD') facts.push({ id: 'F' + (facts.length + 1), text: op.text });
          else if (op.op === 'UPDATE') target.text = op.text;
          else if (op.op === 'SUPERSEDE') facts.splice(facts.indexOf(target), 1);
        }
      }
      c.version++;
      return { ok: true, card: structuredClone(c) };
    },
    async savePolicy(patch) { fixture.policies.push(patch); return { ok: true }; },
    async getContextPreview() {
      return { ok: true, currentRendered: 'Только данные этой ветки',
        lastInjected: { sessionUid: fixture.foreign ? host + ':other' : sourceSession, projectKey,
          coverage: { full: ['DEC-12345678'], summary: ['EXP-22345678'], reference: ['TOP-32345678'],
            omitted: Array.from({ length: 120 }, (_, i) => 'TOP-' + (10000000 + i)) },
          fallbackReason: 'timeout',
          rendered: 'Уже переданный текст', ts: 1700000000000, approxTokens: 57, event: 'SessionStart' } };
    },
    async previewBranchMerge() {
      const branchCards = fixture.cards.filter(c => c.scopeSessionUid && c.state !== states[3]);
      return { ok: true, totalCount: branchCards.length, branchCards, cleanCount: branchCards.length - 1,
        conflictCount: 1, conflicts: [{ branchTopicId: 'plane2-0', projectTopicId: 'plane2-1', projectTitle: 'Конфликт', reason: 'test' }] };
    },
    async mergeBranch(data) { fixture.merges.push(data); return { ok: true, promoted: data.topicIds.length }; },
  };
  const ui = window.ui = window.mountCrossmemUnifiedUi(adapter, {
    root: document.getElementById('app'), initialView: 'chronicle', hostSource: host,
    allowSessionPicker: false, hideTopbar: host !== 'agy',
    onStateSync(snapshot) { fixture.badge = snapshot.focusCount; },
  });
  await ui.init(overview());
}

async function check(host, width) {
  const errors = [];
  const page = await browser.newPage({ locale: 'ru-RU', offline: true, viewport: { width, height: 950 } });
  page.setDefaultTimeout(4000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => { errors.push('Unexpected network request'); return route.abort(); });
  await page.setContent('<!doctype html><html lang="ru"><body><main id="app"></main></body></html>');
  await page.addScriptTag({ content: renderBrowserI18nScript() });
  await page.addScriptTag({ content: uiBundle.unifiedSource() });
  await page.evaluate(mount, { host, sources: IDE_IDS });
  const pm = (attr, value) => page.locator('[data-pm-' + attr + (value === undefined ? '' : '="' + value + '"') + ']');
  const action = id => pm('action', id).click();
  const inspect = async stage => {
    assert.deepEqual(errors, [], stage);
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      text: document.querySelector('.cm-memory').innerText,
      labels: [...document.querySelectorAll('.cm-memory button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.title).map(b => b.outerHTML.slice(0, 140)),
    }));
    assert.ok(layout.overflow <= 1, host + ' ' + stage + ' overflow ' + layout.overflow);
    assert.deepEqual(layout.labels, [], stage);
    assert.doesNotMatch(layout.text, /\b(?:undefined|null|NaN|pm[A-Z]\w*)\b|\[object Object\]/);
  };
  const counts = () => page.locator('[data-pm-plane] b').evaluateAll(nodes => nodes.map(n => Number(n.innerText)));
  const badge = async expected => {
    assert.equal(await page.evaluate(() => fixture.badge), expected, 'desktop header');
    if (host === 'agy') assert.equal(await page.locator('.cm-chr-cnt').innerText(), String(expected), 'Web UI header');
  };
  const snapshot = async stage => {
    if (process.env.CROSSMEM_TEST_SCREENSHOTS) await page.screenshot({
      path: path.join(process.env.CROSSMEM_TEST_SCREENSHOTS, 'memory-' + host + '-' + width + '-' + stage + '.png'),
    });
  };
  await inspect('overview');
  assert.ok(await page.locator('.cm-pm-line').evaluateAll(lines => lines.every(line => {
    const by = selector => line.querySelector(selector);
    const pin = by('[data-pm-pin]'), edit = by('[data-pm-edit]');
    const rect = selector => by(selector).getBoundingClientRect();
    const title = rect('strong'), description = rect('.cm-pm-abstract'), tools = rect('.cm-pm-tools');
    return [pin, edit].every(button => button.querySelector('svg') && button.title && button.getAttribute('aria-label'))
      && title.width - parseFloat(getComputedStyle(by('strong')).paddingInlineEnd) <= tools.left - title.left
      && description.top > tools.bottom && description.width >= line.clientWidth - 14 && line.offsetHeight < 200;
  })), 'toolbar reserves space in the title only, leaving the full width for the description');
  await snapshot('overview');
  assert.deepEqual(await page.evaluate(() => fixture.history), []);
  const history = id => page.locator('[data-history="' + id + '"]');
  const historyOps = () => page.evaluate(() => fixture.history.map(h => h.op));
  await action('history');
  await inspect('history estimate');
  await history('period').selectOption('30d');
  await snapshot('estimate');
  assert.deepEqual(await historyOps(), ['scan', 'scan'], 'model requires an explicit start');
  await history('start').click();
  assert.equal(await page.locator('progress').getAttribute('max'), '100');
  assert.equal(await page.locator('progress').evaluate(e => e.value), 46);
  assert.deepEqual(await historyOps(), ['scan', 'scan', 'start']);
  await page.evaluate(() => fixture.emit('history_sync'));
  await history('apply').waitFor();
  await inspect('history review');
  await snapshot('review');
  assert.equal(await page.locator('[data-history-item=D2]').inputValue(), 'archive');
  await page.locator('[data-history-draft=D1] input').fill('Проверка обновлений');
  await page.locator('[data-history-draft=D1] textarea').fill('Версия и канал сохранены');
  await page.locator('[data-history-kind=D1]').selectOption('fact');
  await page.locator('[data-history-item=D2]').selectOption('drop');
  await page.keyboard.press('Escape');
  await action('history');
  assert.equal(await page.locator('[data-history-draft=D1] input').inputValue(), 'Проверка обновлений');
  assert.deepEqual(await historyOps(), ['scan', 'scan', 'start', 'status', 'status'], 'no writes before approval');
  await history('apply').click();
  await page.getByText('Карточки сохранены', { exact: true }).waitFor();
  const applied = await page.evaluate(() => fixture.history.at(-1));
  assert.deepEqual([applied.op, applied.projectKey, applied.sessionUid, applied.jobId, applied.period],
    ['apply', 'fixture', host + ':main', 'mock-job', '30d']);
  assert.deepEqual(applied.decisions.D1, { title: 'Проверка обновлений', layer2Summary: 'Версия и канал сохранены', kind: 'fact', action: 'keep' });
  assert.equal(applied.decisions.D2.action, 'drop');
  await history('back').click();
  assert.deepEqual(await counts(), [28, 32, 80, 40, 4]);
  await badge(28);
  await page.evaluate(() => { fixture.wrongThread = true; return ui.loadChronicle(true); });
  assert.doesNotMatch(await pm('open', 'plane1-0').innerText(), /Unexpected session/);
  await badge(28);
  await page.evaluate(() => { fixture.hold = true; });
  await pm('view', 'chat').click();
  assert.equal(await pm('open').count(), 0, 'old scope is hidden while the branch loads');
  await page.evaluate(() => fixture.release());
  await pm('open', 'plane1-0').waitFor();
  assert.deepEqual(await counts(), [2, 1, 1, 1, 0]);
  await badge(28);
  assert.equal(await pm('open').count(), 5);
  assert.match(await pm('view', 'chat').innerText(), /Из этого чата\s*5/);
  assert.match(await pm('open', 'plane1-0').innerText(), /Только в этом чате/);
  assert.match(await pm('open', 'plane1-2').innerText(), /Продолжение работы/);
  assert.doesNotMatch(await pm('open', 'plane1-2').innerText(), /Только в этом чате/);
  assert.match(await page.locator('[data-action=branch-merge]').innerText(), /4/);
  await pm('view', 'all').click();
  await pm('source').selectOption(host);
  assert.equal(await pm('open').count(), await page.locator('.cm-pm-source-tag[data-ide="' + host + '"]').count());
  await action('clear');
  await pm('search').fill('archive-39');
  await pm('open', 'archive-39').waitFor();
  assert.equal(await pm('open').count(), 1);
  await badge(28);
  assert.equal(await pm('search').evaluate(el => document.activeElement === el), true, 'search loses keyboard focus');
  await action('clear');
  await pm('plane', 'archive').click();
  assert.equal(await pm('open').count(), 36);
  await action('more');
  assert.equal(await pm('open').count(), 40);
  await pm('open', 'archive-39').click();
  await inspect('archive detail');
  await page.keyboard.press('Escape');
  await pm('plane', 'pinned').click();
  assert.equal(await pm('open').count(), 4);
  await badge(28);
  await pm('open', 'archive-1').click();
  await action('delete');
  assert.ok(await pm('action', 'confirm').isDisabled(), 'pin protects deletion');
  await action('cancel');
  await action('back');
  await pm('plane', 'plane1').click();
  await action('preview');
  assert.match(await page.locator('[data-panel=context-preview]').innerText(), /этой ветки/);
  await pm('preview', 'last').click();
  await inspect('last delivery');
  const preview = page.locator('[data-panel=context-preview]');
  assert.match(await preview.innerText(), /SessionStart.*57/);
  assert.match(await preview.innerText(), /Уже переданный текст/);
  assert.match(await preview.innerText(), /точные локальные совпадения/);
  const coverage = pm('coverage', 'hook');
  assert.match(await coverage.innerText(), /Полностью 1.*Сводка 1.*Ссылка 1.*120/);
  await coverage.locator('summary').click();
  assert.match(await coverage.innerText(), /TOP-10000119/);
  await inspect('delivery coverage');
  assert.ok(await pm('action', 'copy').isEnabled());
  await action('back');
  await page.evaluate(() => { fixture.foreign = true; });
  await action('preview');
  await pm('preview', 'last').click();
  assert.doesNotMatch(await page.locator('[data-panel=context-preview]').innerText(), /Уже переданный текст/);
  assert.equal(await pm('coverage').count(), 0);
  assert.ok(await pm('action', 'copy').isDisabled());
  await action('back');
  await page.locator('[data-action=branch-merge]').click();
  assert.ok(await pm('action', 'merge').isDisabled());
  await pm('merge', 'plane1-0').check();
  await action('cancel');
  assert.equal(await page.evaluate(() => fixture.merges.length), 0);
  await page.locator('[data-action=chronicle-settings]').click();
  await inspect('settings');
  await page.locator('[data-scope-mode=chat]').click();
  await action('back');
  assert.deepEqual(await page.evaluate(() => [fixture.writes, fixture.policies]), [[], []], 'read filters and policy cancel are non-mutating');
  await page.locator('[data-action=chronicle-settings]').click();
  await page.locator('[data-scope-mode=chat]').click();
  await action('apply-policy');
  assert.deepEqual(await page.evaluate(() => fixture.policies), [{ projectKey: 'fixture', sessionUid: host + ':main', hostSource: host, scope: 'chat' }]);
  await pm('pin', 'plane1-0').click();
  assert.equal((await counts()).at(-1), 5);
  await pm('pin', 'plane1-0').click();
  assert.equal((await counts()).at(-1), 4);
  await pm('edit', 'plane1-2').click();
  assert.ok(await pm('kind').isDisabled(), 'checkpoint identity is stable');
  assert.match(await pm('full').inputValue(), /хвост сводки$/);
  assert.equal(await page.locator('[data-pm-summary]:not([data-pm-full])').count(), 0);
  await action('cancel');
  await pm('edit', 'plane1-2').click();
  await action('add-fact');
  await pm('fact', 'new').fill('Дополнительный факт');
  await action('save');
  const added = await page.evaluate(() => fixture.writes.at(-1));
  assert.deepEqual(added.factOperations, [{ op: 'ADD', text: 'Дополнительный факт' }]);
  for (const key of ['title','layer2Summary','kind','goal','fullText','nextSteps']) assert.ok(!(key in added), key);
  assert.match(await pm('body').innerText(), /хвост сводки$/);
  await action('back');
  await pm('open', 'plane1-0').click();
  await inspect('detail');
  await snapshot('detail');
  assert.equal(await page.evaluate(() => fixture.reads.some(read => read.cardId === 'plane1-0')), false,
    'the list opens immediately and requests revision bodies only when expanded');
  await page.locator('summary').filter({ hasText: 'Источники' }).click();
  await page.getByText(/#12–14/).waitFor();
  await page.locator('summary').filter({ hasText: 'Связанные темы' }).click();
  await pm('link', 'archive-39').click();
  assert.match(await page.locator('.cm-memory').innerText(), /Старая запись сохранена не полностью/);
  assert.match(await page.locator('.cm-memory').innerText(), /Пользователь/);
  assert.match(await pm('move', 'plane1').innerText(), /Восстановить/);
  await action('back');
  await page.locator('summary').filter({ hasText: 'Версии' }).click();
  await page.getByText('previous', { exact: false }).waitFor();
  await page.locator('[data-pm-compare="2"] > summary').click();
  assert.match(await page.locator('[data-pm-compare="2"]').innerText(), /Снимок версии 2/);
  assert.ok(await pm('action', 'restore-version').isEnabled());
  await page.getByText('Снимок версии 2').waitFor();
  assert.equal(await page.evaluate(() => fixture.reads.at(-1).cardId), 'plane1-0');
  await page.locator('summary').filter({ hasText: 'Дефекты' }).click();
  await page.getByRole('button', { name: 'Исправлено' }).click();
  assert.equal(await page.evaluate(() => fixture.writes.at(-1).defectStatus), 'resolved');
  await action('edit');
  await inspect('edit');
  await snapshot('edit');
  await pm('kind').selectOption('task');
  await pm('full').fill('Полная версия, включая результаты проверки');
  await pm('goal').fill('Проверить выпуск');
  await pm('next').fill('Первая задача\nВторая задача');
  await pm('title').fill('Исправленный заголовок');
  await pm('summary').fill('Исправленная сводка');
  await pm('fact', 'F1').fill('Изменённый факт');
  await page.evaluate(() => { fixture.reject = true; });
  await action('save');
  assert.equal(await pm('title').inputValue(), 'Исправленный заголовок');
  assert.ok(await page.locator('[role=alert]').isVisible());
  await action('save');
  assert.deepEqual(await page.evaluate(() => fixture.writes.at(-1).factOperations), [{ op: 'UPDATE', targetId: 'F1', text: 'Изменённый факт' }]);
  const edited = await page.evaluate(() => fixture.writes.at(-1));
  assert.deepEqual([edited.kind, edited.moduleTag, edited.fullText, edited.layer2Summary, edited.goal, edited.nextSteps],
    ['topic', 'task', 'Полная версия, включая результаты проверки', 'Исправленная сводка', 'Проверить выпуск', ['Первая задача', 'Вторая задача']]);
  await pm('move', 'bug').click();
  assert.equal(await page.evaluate(() => fixture.writes.at(-1).state), 'active_defect_subtask');
  await pm('open', 'plane1-0').click();
  await pm('move', 'plane1').click();
  await pm('open', 'plane1-0').click();
  await pm('move', 'archive').click();
  assert.deepEqual(await counts(), [27, 32, 80, 41, 4]);
  await badge(27);
  await action('undo');
  assert.deepEqual(await counts(), [28, 32, 80, 40, 4]);
  await pm('open', 'plane1-0').click();
  await action('delete');
  await inspect('confirm');
  assert.equal(await pm('action', 'cancel').evaluate(el => document.activeElement === el), true);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => fixture.writes.some(w => w.action === 'delete')), false);
  await action('delete');
  await action('confirm');
  assert.equal(await page.evaluate(() => fixture.writes.filter(w => w.action === 'delete').length), 1);
  assert.equal(await pm('open', 'plane1-0').count(), 0);
  await action('add');
  await pm('title').fill('Приватное правило');
  await pm('summary').fill('Только для текущего чата');
  await pm('kind').selectOption('rule');
  await pm('destination').selectOption('chat');
  await action('save');
  await pm('open', 'created').waitFor();
  assert.deepEqual(await page.evaluate(() => {
    const c = fixture.writes.at(-1);
    return [c.kind, c.moduleTag, c.source, c.scopeSessionUid];
  }), ['decision', 'rule', host, host + ':main']);
  await page.locator('[data-action=branch-merge]').click();
  await pm('merge', 'plane2-0').selectOption('promote');
  await action('merge');
  assert.deepEqual(await page.evaluate(() => fixture.merges.at(-1).topicIds), ['plane2-0']);
  assert.equal(await page.evaluate(() => fixture.merges.at(-1).resolutions.created.action), 'skip');
  await page.evaluate(() => { fixture.hold = true; void ui.loadChronicle(true); });
  await page.evaluate(host => ui.setContext({ sessionUid: host + ':other', projectKey: 'fixture' }), host);
  await page.waitForFunction(() => !ui.state.switchingChat);
  await page.evaluate(() => fixture.release());
  assert.equal(await pm('open', 'created').count(), 0, 'late response cannot restore another conversation’s private card');
  await pm('view', 'chat').click();
  assert.equal(await pm('open').count(), 0, 'No stale private topics in another conversation');
  await inspect('empty branch');
  await page.close();
  console.log('Project Memory passed:', host, width);
}

try {
  await check('codex', 560);
  for (const host of IDE_IDS) await check(host, ['codex', 'kiro'].includes(host) ? 320 : 736);
} finally {
  await browser.close();
}
