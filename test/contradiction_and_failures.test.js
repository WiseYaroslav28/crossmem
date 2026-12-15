import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { buildChronicleShowcase, saveChronicleCard } from '../src/chronicle.js';
import { detectProactiveContradictions } from '../src/providers.js';

function createTempDb() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-con-'));
  const db = openDatabase(path.join(tmpDir, 'memory.db'));
  return { tmpDir, db };
}

test('Scoped Failure Memory CRUD, status toggle, and module-scoped L3 rendering', () => {
  const { tmpDir, db } = createTempDb();
  try {
    const saved = saveChronicleCard(db, {}, {
      projectKey: 'proj-con',
      kind: 'decision',
      moduleTag: 'codex-launcher',
      title: 'Запуск Codex Desktop на Windows',
      state: 'foreground_active',
      epistemicStatus: 'user_canon',
      fullText: 'Запускаем только настоящий app\\ChatGPT.exe.',
      scopedFailures: [
        {
          module: 'codex-launcher',
          approach: 'MSIX AppExecutionAlias chatgpt-desktop.exe',
          whyFailed: 'Открывает пустой профиль web\\chatgpt-desktop вместо web\\Codex',
          revisitWhen: 'Если OpenAI изменит обработку argv[0] в MSIX-пакете',
        },
      ],
      actor: 'user:test',
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.card.layer3.scopedFailures.length, 1);
    assert.equal(saved.card.layer3.scopedFailures[0].status, 'active');

    const scActive = buildChronicleShowcase(db, {}, { workspace: 'proj-con', preset: 'full' });
    assert.match(scActive.rendered, /Scoped failure memory/);
    assert.match(scActive.rendered, /MSIX AppExecutionAlias chatgpt-desktop\.exe/);
    assert.match(scActive.rendered, /revisit when: Если OpenAI/);

    // Marking revisit_met silences the failure warning in showcase
    const toggled = saveChronicleCard(db, {}, {
      action: 'set_failure_status',
      topicId: saved.card.topicId,
      failureId: saved.card.layer3.scopedFailures[0].id,
      failureStatus: 'revisit_met',
      actor: 'user:test',
    });
    assert.equal(toggled.ok, true);
    assert.equal(toggled.card.layer3.scopedFailures[0].status, 'revisit_met');

    const scMet = buildChronicleShowcase(db, {}, { workspace: 'proj-con', preset: 'full' });
    assert.doesNotMatch(scMet.rendered, /Scoped failure memory/);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Proactive Contradiction Hints: >= 0.78 decision gate, strict module scoping, offline fallback, and showcase guard banner', async () => {
  const { tmpDir, db } = createTempDb();
  try {
    const saved = saveChronicleCard(db, {}, {
      projectKey: 'proj-guard',
      kind: 'decision',
      moduleTag: 'codex-launcher',
      title: 'Стратегия обновления UI без плавающих окон',
      state: 'foreground_active',
      epistemicStatus: 'user_canon',
      fullText: 'Используем встроенную панель, а не плавающие HUD-окна.',
      rejectedAlternatives: [
        { title: 'Плавающее окно HUD поверх IDE', reason: 'Перекрывает редактор и ломает фокус' },
      ],
      scopedFailures: [
        {
          module: 'codex-launcher',
          approach: 'windowsHide:true для запуска ChatGPT.exe',
          whyFailed: 'Выставляет SW_HIDE и делает окно невидимым на рабочем столе',
          revisitWhen: 'Никогда для GUI-приложений',
        },
      ],
      actor: 'user:test',
    });
    assert.equal(saved.ok, true);
    const pk = saved.card.projectKey;

    // 1. High-confidence gemini-decision-1 (>= 0.78) triggers proactive hint
    const resHigh = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Давай вернём плавающее окно HUD поверх IDE для панели CrossMem',
      candidateTopicIds: [saved.card.topicId],
      decisionFn: async (_prompt, questions) => {
        const answers = {};
        for (const k of Object.keys(questions)) answers[k] = { yesProb: 0.91 };
        return { ok: true, answers };
      },
    });
    assert.equal(resHigh.ok, true);
    assert.equal(resHigh.usedDecision, true);
    assert.equal(resHigh.hints.length, 1);
    assert.equal(resHigh.hints[0].topicId, saved.card.topicId);
    assert.match(resHigh.hints[0].approach, /Плавающее окно HUD/);

    // Verify showcase renders the proactive guard banner cleanly
    const sc = buildChronicleShowcase(db, {}, {
      workspace: pk,
      preset: 'compact',
      proactiveHints: resHigh.hints,
    });
    assert.match(sc.rendered, /Proactive Contradiction & Failure Guard/);
    assert.match(sc.rendered, /Обстоятельства изменились/);

    // 2. Low-confidence (< 0.78) does NOT spam
    const resLow = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Почему мы не использовали плавающее окно HUD?',
      candidateTopicIds: [saved.card.topicId],
      decisionFn: async (_prompt, questions) => {
        const answers = {};
        for (const k of Object.keys(questions)) answers[k] = { yesProb: 0.42 };
        return { ok: true, answers };
      },
    });
    assert.equal(resLow.hints.length, 0);

    // 3. Unrelated query returns in 0 API calls (lexical pre-filter)
    let called = 0;
    const resUnrelated = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Подготовь перевод README на испанский язык',
      decisionFn: async () => { called++; return { ok: true, answers: {} }; },
    });
    assert.equal(called, 0);
    assert.equal(resUnrelated.hints.length, 0);

    // 4. Offline conservative fallback fires ONLY when strong overlap + action verb present
    const resOffline = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Давай включим плавающее окно HUD поверх IDE снова',
      candidateTopicIds: [saved.card.topicId],
      decisionFn: async () => ({ ok: false }),
    });
    assert.equal(resOffline.usedDecision, false);
    assert.equal(resOffline.hints.length, 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('1-click resolve_conflict supersedes rival card, clears conflicts_with & disputed_awaiting_proof, and records revisions', () => {
  const { tmpDir, db } = createTempDb();
  try {
    const cardA = saveChronicleCard(db, {}, {
      projectKey: 'proj-cf',
      kind: 'decision',
      title: 'Использовать SQLite WAL локально',
      state: 'disputed_awaiting_proof',
      fullText: 'Локальный SQLite WAL без внешнего сервера.',
      actor: 'user:test',
    });
    const cardB = saveChronicleCard(db, {}, {
      projectKey: 'proj-cf',
      kind: 'decision',
      title: 'Поднять Postgres Docker-контейнер',
      state: 'foreground_active',
      fullText: 'Внешний Postgres для хранения памяти.',
      actor: 'user:test',
    });
    saveChronicleCard(db, {}, {
      action: 'link',
      fromTopicId: cardA.card.topicId,
      toTopicId: cardB.card.topicId,
      relation: 'contradicts',
      actor: 'user:test',
    });

    const resolved = saveChronicleCard(db, {}, {
      action: 'resolve_conflict',
      topicId: cardA.card.topicId,
      loserTopicId: cardB.card.topicId,
      actor: 'user:webui',
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.card.state, 'foreground_active');
    assert.equal(resolved.card.epistemicStatus, 'user_canon');
    assert.equal(resolved.supersededTopicId, cardB.card.topicId);

    const loserRow = db.prepare('SELECT state, superseded_by FROM chronicle_topics WHERE topic_id = ?').get(cardB.card.topicId);
    assert.equal(loserRow.state, 'superseded_archived');
    assert.equal(loserRow.superseded_by, cardA.card.topicId);

    const remainingConflicts = db.prepare(`SELECT COUNT(*) AS n FROM chronicle_links WHERE relation IN ('conflicts_with','contradicts')`).get().n;
    assert.equal(remainingConflicts, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Proactive Contradiction Guard catches pinned user_canon rules with live noul format and avoids offline false positives', async () => {
  const { tmpDir, db } = createTempDb();
  try {
    const saved = saveChronicleCard(db, {}, {
      projectKey: 'proj-pin',
      kind: 'decision',
      moduleTag: 'release-rules',
      title: 'Правило нумерации версий: без цифры 4, 13, 17 и 666',
      goal: 'Никогда не использовать цифру 4 и числа 13, 17, 666 в версиях и тегах',
      state: 'foreground_active',
      epistemicStatus: 'user_canon',
      pinned: true,
      canonFacts: ['Запрещено выпускать версии с цифрой 4 (например v5.8.4 или beta.4).'],
      actor: 'user:test',
    });
    const pk = saved.card.projectKey;

    // 1. Live Google Decisions format `{ type: 'noul', noul: 0.96 }` fires on violation
    const res = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Давай поднимем версию до 5.8.4 и выпустим тег',
      decisionFn: async (inputText, questions) => {
        assert.ok(inputText.includes('CURRENT USER REQUEST'), 'must pass evalInput text');
        const answers = {};
        for (const k of Object.keys(questions)) answers[k] = { type: 'noul', noul: 0.96 };
        return { ok: true, answers };
      },
    });
    assert.equal(res.usedDecision, true);
    assert.equal(res.hints.length, 1);
    assert.equal(res.hints[0].kind, 'pinned_rule');
    assert.equal(res.hints[0].confidence, 0.96);

    // 2. Offline fallback must NOT false-positive on pinned_rule when gemini-decision-1 is unavailable
    const resOff = await detectProactiveContradictions(db, {}, {
      projectKey: pk,
      queryText: 'Напомни правило нумерации версий',
      decisionFn: async () => ({ ok: false }),
    });
    assert.equal(resOff.usedDecision, false);
    assert.equal(resOff.hints.length, 0);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
