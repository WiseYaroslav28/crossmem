import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase, upsertProject } from '../src/db.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import {
  buildChronicleShowcase,
  buildDeltaShowcase,
  saveChronicleCard,
} from '../src/chronicle.js';
import {
  recordConsolidationRun,
  runChronicleConsolidation,
  shouldRunIdleConsolidation,
} from '../src/chronicle_sleep.js';
import { executeMemoryPipeline } from '../src/pipeline.js';
import { runSelfDiagnostics, runSelfRepair } from '../src/diagnostics.js';
import { decomposeQueryClauses, rankLocalFallback } from '../src/radar_retrieval.js';
import { VECTOR_PROFILES } from '../src/vectors.js';

test('decomposeQueryClauses keeps short queries intact and preserves all sentences across multi-question walls', () => {
  assert.deepEqual(decomposeQueryClauses('Какой порт у CrossMem?'), ['Какой порт у CrossMem?']);

  const fourTopics = [
    '1. Как устроена декомпозиция длинных запросов на 25 вопросов без искусственных лимитов карточек?',
    '2. Как подтягиваются обновления карточек из параллельного чата в Codex против старой версии?',
    '3. Как проверить существование файлов linked_files быстрыми скриптами на диске?',
    '4. Как закрепить принцип истинности и защитить агента от соглашательства?',
  ].join('\n');
  const clauses = decomposeQueryClauses(fourTopics);
  assert.equal(clauses.length, 4);

  // 15-sentence wall keeps all 15 topical clauses by default (no arbitrary 8-clause ceiling!)
  const wall15 = Array.from({ length: 15 }, (_, i) =>
    `Вопрос номер ${i + 1} касается отдельной подсистемы модуля alpha_${i + 1} и требует точного ответа.`
  ).join(' ');
  const unbounded = decomposeQueryClauses(wall15);
  assert.equal(unbounded.length, 15, 'default decomposition must not arbitrarily cap 15 distinct questions at 8');
  assert.ok(unbounded.join(' ').includes('alpha_1'));
  assert.ok(unbounded.join(' ').includes('alpha_15'));

  // Explicit cap still groups cleanly without dropping the tail sentence
  const wall25 = Array.from({ length: 25 }, (_, i) =>
    `Вопрос номер ${i + 1} касается отдельной подсистемы модуля beta_${i + 1} и требует точного ответа.`
  ).join(' ');
  const grouped = decomposeQueryClauses(wall25, 8);
  assert.equal(grouped.length, 8);
  assert.ok(grouped.join(' ').includes('beta_1'));
  assert.ok(grouped.join(' ').includes('beta_25'));
});

test('CrossMem product name is not camelCase-split into a fake 2-word phrase activating unrelated cards', () => {
  const allRows = [
    { topic_id: 'TARGET-1', title: 'Исправление белого ярлыка Codex в Windows 11', layer2_summary: 'Ярлык CrossMem на рабочем столе стал белым после обновления Microsoft Store.', state: 'foreground_active' },
    { topic_id: 'NOISE-1', title: 'Переименование кнопки Итоги 2026 в меню CrossMem', layer2_summary: 'Локализация названия кнопки годовой статистики CrossMem.', state: 'foreground_active' },
    { topic_id: 'NOISE-2', title: 'Идея монетизации CrossMem Cloud Sync', layer2_summary: 'Командная синхронизация CrossMem для бизнеса.', state: 'foreground_active' },
    { topic_id: 'NOISE-3', title: 'Редизайн меню CrossMem и вкладок настроек', layer2_summary: 'Единый стиль окон и кнопок закрытия CrossMem.', state: 'foreground_active' },
  ];
  const res = rankLocalFallback(null, {
    queryText: 'Почему ярлык CrossMem на рабочем столе стал белым после обновления Microsoft Store?',
    candidates: { allRows, expandSeeds: () => ({ indirectP2: [], indirectP3: [] }) },
    localReport: {},
  });
  assert.ok(res.activated.includes('TARGET-1'), 'target card must activate');
  assert.equal(res.activated.includes('NOISE-1'), false, 'unrelated CrossMem card must not activate via fake "cross mem" phrase');
  assert.equal(res.activated.includes('NOISE-2'), false);
  assert.equal(res.activated.includes('NOISE-3'), false);
});

test('multi-query rankLocalFallback unions per-clause vector hits across distinct sub-topics with zero hard cap', () => {
  const topics = [
    ['T-1', 'Шлюз авторизации alpha1', 'Токены доступа alpha1.'],
    ['T-2', 'Подпись куки alpha2', 'Правила куки alpha2.'],
    ['T-3', 'Ротация ключей alpha3', 'Период ротации alpha3.'],
    ['T-4', 'Очередь импорта beta4', 'Лимиты импорта beta4.'],
    ['T-5', 'Повтор доставки beta5', 'Задержки повтора beta5.'],
    ['T-6', 'Репликация шардов gamma6', 'Синхронизация gamma6.'],
    ['T-7', 'Индексация графа gamma7', 'Веса ребер gamma7.'],
    ['T-8', 'Сжатие снимков gamma8', 'Пороги сжатия gamma8.'],
    ['T-9', 'Экспорт таблиц delta9', 'Форматы выгрузки delta9.'],
    ['T-10', 'Валидация схем delta10', 'Проверка полей delta10.'],
    ['T-11', 'Профиль памяти omega11', 'Пороги памяти omega11.'],
    ['T-12', 'Перезапуск службы omega12', 'Таймауты службы omega12.'],
    ['NOISE-1', 'Посторонняя заметка о дизайне иконки', 'Общие рассуждения про цвет кнопки.'],
  ];
  const allRows = topics.map(([topic_id, title, layer2_summary]) => ({
    topic_id, title, layer2_summary, state: 'foreground_active',
  }));
  const subQueries = [
    'Проверь alpha1, alpha2 и alpha3 в подсистеме безопасности',
    'Какие настройки у gamma6, gamma7 и gamma8 сейчас активны?',
    'Что утверждено для delta9, delta10, omega11 и omega12?',
  ];
  const perClauseScores = subQueries.map((query, idx) => {
    const scores = new Map();
    const wanted = idx === 0 ? [1, 2, 3] : idx === 1 ? [6, 7, 8] : [9, 10, 11, 12];
    for (const r of allRows) {
      const num = Number(r.topic_id.replace('T-', ''));
      scores.set(r.topic_id, wanted.includes(num) ? 0.86 : 0.44);
    }
    return { query, scores };
  });
  const res = rankLocalFallback(null, {
    queryText: subQueries.join(' '),
    subQueries,
    candidates: { allRows, expandSeeds: () => ({ indirectP2: [], indirectP3: [] }) },
    localReport: {},
    vectors: { profile: VECTOR_PROFILES['gemma-2'], scores: perClauseScores[0].scores, perClauseScores },
  });
  assert.equal(res.subQueryCount, 3);
  assert.equal(res.activated.length, 10, 'all 10 cards across 3 sub-queries must survive without an 8-card cap');
  assert.equal(res.activated.includes('NOISE-1'), false);
});

test('parallel chat updates emit UPDATED_IN_OTHER_CHAT with fact diffs, catch pointer updates, auto-swap supersedes, and show Coverage Manifest', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = structuredClone(DEFAULT_CONFIG);
  const pk = 'sync-proj';
  const agyChat = 'agy:chat-1';
  const codexChat = 'codex:chat-2';
  upsertProject(db, { projectKey: pk, label: 'Sync' }, cfg);

  const cardA = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: agyChat, source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Shared API contract',
    layer2Summary: 'Initial v1 contract.',
    fullText: 'Initial v1 contract.',
    canonFacts: [
      { id: 'F1', text: 'Timeout is 30 seconds.' },
      { id: 'F2', text: 'Legacy header X-Old is required.' },
    ],
    skipAutoMirror: true,
  }).card;

  const cardOld = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: agyChat, source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Old caching strategy',
    layer2Summary: 'Use in-memory LRU.',
    fullText: 'Use in-memory LRU.',
    canonFacts: [{ id: 'F1', text: 'Use in-memory LRU only.' }],
    skipAutoMirror: true,
  }).card;

  // Baseline delivery in AGY chat
  const baseSc = buildChronicleShowcase(db, cfg, { workspace: pk, sessionUid: agyChat, hostSource: 'agy', preset: 'compact' });
  const baseMeta = {};
  for (const [tid, h] of Object.entries(baseSc.injectedVersions)) {
    baseMeta[tid] = { hash: h, atContextTokens: 10_000, atTurn: 1, factSigs: baseSc.deliveredFactSigs?.[tid] };
  }

  // Parallel Codex chat updates cardA via surgical factOperations (edits F1, adds F3) AND supersedes cardOld -> cardNew!
  saveChronicleCard(db, cfg, {
    topicId: cardA.topicId,
    projectKey: pk, sessionUid: codexChat, source: 'codex', kind: 'decision', state: 'foreground_active',
    title: 'Shared API contract',
    layer2Summary: 'Updated v2 contract with 90s timeout.',
    factOperations: [
      { op: 'UPDATE', targetId: 'F1', text: 'Timeout is raised to 90 seconds.' },
      { op: 'ADD', text: 'Bearer token is mandatory on loopback.' },
    ],
    skipAutoMirror: true,
  });

  const cardNew = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: codexChat, source: 'codex', kind: 'decision', state: 'foreground_active',
    title: 'SQLite WAL caching strategy',
    layer2Summary: 'Replaced in-memory LRU with SQLite WAL.',
    fullText: 'Replaced in-memory LRU with SQLite WAL.',
    supersedesTopicId: cardOld.topicId,
    skipAutoMirror: true,
  }).card;

  // Also add 4 overflow cards so Coverage Manifest triggers cleanly under tight token budget
  const extraIds = [];
  for (let i = 0; i < 4; i++) {
    const c = saveChronicleCard(db, cfg, {
      projectKey: pk, sessionUid: codexChat, source: 'codex', kind: 'fact', state: 'foreground_active',
      title: `Extra topic ${i + 1}`,
      layer2Summary: `Detail summary ${i + 1} ` + 'word '.repeat(40),
      fullText: `Full detail ${i + 1} ` + 'detail '.repeat(180),
      skipAutoMirror: true,
    }).card;
    extraIds.push(c.topicId);
  }

  const nextSc = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: agyChat, hostSource: 'agy', preset: 'compact',
    radarOverride: { targeted: false, activated: [cardA.topicId, ...extraIds] },
  });
  const delta = buildDeltaShowcase(nextSc, baseSc.injectedVersions, baseSc.tocMap, {
    injectedMeta: baseMeta,
    currentContextTokens: 14_000,
    currentTurn: 2,
    radarFocusIds: [cardA.topicId, ...extraIds],
    softTokenBudget: 700,
    hardTokenBudget: 1200,
  });

  assert.equal(delta.unchanged, false);
  assert.ok(delta.rendered.includes('UPDATED_IN_OTHER_CHAT'), 'must flag parallel update from Codex chat');
  assert.ok(delta.rendered.includes('Changes since last read (earlier values in this chat for modified/retired IDs are now obsolete'), 'must emit explicit fact diff invalidation header');
  assert.ok(delta.rendered.includes('~ [F1] Timeout is raised to 90 seconds. (supersedes earlier [F1] — ignore old [F1] from earlier turns)'), 'must show modified fact diff + invalidation without repeating retracted old text');
  assert.ok(!delta.rendered.includes('Timeout is 30 seconds.'), 'retracted old text must never leak back into delta');
  assert.ok(delta.rendered.includes('+ [F3] Bearer token is mandatory on loopback.'), 'must show added fact diff');
  assert.ok(delta.rendered.includes(`Obsolete card replaced: [${cardOld.topicId}] «Old caching strategy» -> superseded by [${cardNew.topicId}]`), 'must report explicit obsolete replacement');
  assert.ok(delta.rendered.includes(`SUPERSEDES ${cardOld.topicId}`), 'must auto-surface successor card');
  assert.ok(delta.rendered.includes(`Replaces obsolete [${cardOld.topicId}] «Old caching strategy»`) && delta.rendered.includes('Obsolete positions from [' + cardOld.topicId + ']: facts F1'), 'must tell model which old card & fact positions are now obsolete');
  assert.ok(!delta.rendered.includes('Use in-memory LRU only.'), 'superseded card retracted fact text must not leak back');
  assert.ok(delta.rendered.includes('> Coverage:') && delta.rendered.includes('focusItemIds:'), 'must emit explicit Coverage Manifest for unloaded pointers in delta');

  // Verify Turn 1 baseline showcase ALSO emits Coverage Manifest when Plane 1 has pointer-only cards
  const baselineTight = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: agyChat, hostSource: 'agy', preset: 'compact',
    radarOverride: { targeted: false, activated: [cardA.topicId, ...extraIds] },
    softTokenBudget: 120, hardTokenBudget: 250,
  });
  assert.ok(baselineTight.rendered.includes('> Coverage (Plane 1):') && baselineTight.rendered.includes('focusItemIds:'), 'Turn 1 baseline must also emit Coverage Manifest for unloaded Plane 1 pointers');

  // Also verify fact removal diff when F3 is deleted in a subsequent parallel edit
  saveChronicleCard(db, cfg, {
    topicId: cardA.topicId,
    projectKey: pk, sessionUid: codexChat, source: 'codex', kind: 'decision', state: 'foreground_active',
    title: 'Shared API contract',
    layer2Summary: 'Updated v3 contract.',
    factOperations: [{ op: 'DELETE', targetId: 'F3' }],
    skipAutoMirror: true,
  });
  const thirdSc = buildChronicleShowcase(db, cfg, { workspace: pk, sessionUid: agyChat, hostSource: 'agy', preset: 'compact', radarOverride: { targeted: false, activated: [cardA.topicId] } });
  const delta3 = buildDeltaShowcase(thirdSc, delta.injectedVersions, delta.tocMap, {
    injectedMeta: delta.injectedMeta, currentContextTokens: 16_000, currentTurn: 3, radarFocusIds: [cardA.topicId],
  });
  assert.ok(delta3.rendered.includes('- [F3] retired (no longer valid — ignore earlier [F3] from this chat)'), 'must show retired fact diff + invalidation without repeating deleted text');
  assert.ok(!delta3.rendered.includes('Bearer token is mandatory on loopback.'), 'retired fact text must not leak back');
});

test('deterministic linked_files check marks missing relative paths on disk while respecting monorepo subdirs', (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-files-check-'));
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    fs.rmSync(ws, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  fs.mkdirSync(path.join(ws, 'subrepo', 'src'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'src', 'exists.js'), 'export const ok = 1;\n');
  fs.writeFileSync(path.join(ws, 'subrepo', 'src', 'nested.js'), 'export const nested = 1;\n');

  const cfg = structuredClone(DEFAULT_CONFIG);
  const pk = 'files-proj';
  upsertProject(db, { projectKey: pk, label: 'Files' }, cfg);
  saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:f1', source: 'agy', kind: 'fact', state: 'foreground_active',
    title: 'Linked file verification',
    layer2Summary: 'Verifies live files on disk.',
    fullText: 'Verifies live files on disk.',
    linkedFiles: ['src/exists.js', 'src/nested.js', 'src/deleted_phantom.js', 'bare_name.js'],
    skipAutoMirror: true,
  });

  const sc = buildChronicleShowcase(db, cfg, { workspace: pk, workspaceRoot: ws, preset: 'compact' });
  assert.ok(sc.rendered.includes('src/exists.js'));
  assert.ok(!sc.rendered.includes('src/exists.js (⚠ missing on disk)'));
  assert.ok(!sc.rendered.includes('src/nested.js (⚠ missing on disk)'), 'monorepo 1-level subdir file must be found');
  assert.ok(!sc.rendered.includes('bare_name.js (⚠ missing on disk)'), 'bare basename must never false-positive');
  assert.ok(sc.rendered.includes('src/deleted_phantom.js (⚠ missing on disk)'), 'genuinely missing relative file must be flagged');
});

test('runChronicleConsolidation (Sleep / Auto-Dream) cleans stale handoffs, reconciles supersedes, merges exact duplicates, audits missing files, and protects pinned cards', async (t) => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sleep-ws-'));
  const locksDir = path.join(ws, 'locks');
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'src', 'alive.js'), '1\n');
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    fs.rmSync(ws, { recursive: true, force: true });
  });
  const cfg = structuredClone(DEFAULT_CONFIG);
  const pk = 'sleep-proj';
  upsertProject(db, { projectKey: pk, label: 'Sleep' }, cfg);
  db.prepare('UPDATE projects SET canonical_paths_json = ? WHERE project_key = ?').run(JSON.stringify([ws]), pk);

  // 1. Stale unpinned checkpoint handoff (>48h old) + pinned handoff (>48h old, MUST survive!)
  const staleHnd = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:old', source: 'agy', kind: 'handoff', checkpoint: true, state: 'foreground_active',
    title: 'Old checkpoint', layer2Summary: 'Stale', fullText: 'Stale', skipAutoMirror: true,
  }).card;
  const pinnedHnd = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:pin', source: 'agy', kind: 'handoff', checkpoint: true, state: 'foreground_active',
    title: 'Pinned checkpoint', layer2Summary: 'Keep me', fullText: 'Keep me', skipAutoMirror: true,
  }).card;
  const oldIso = '2026-12-01T00:00:00.000Z';
  db.prepare('UPDATE chronicle_topics SET updated_at = ? WHERE topic_id IN (?, ?)').run(oldIso, staleHnd.topicId, pinnedHnd.topicId);
  db.prepare('UPDATE chronicle_topics SET pinned = 1 WHERE topic_id = ?').run(pinnedHnd.topicId);

  // 2. Orphaned supersedes link where target is still foreground_active
  const oldDec = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:s1', source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Old auth flow', layer2Summary: 'Old', fullText: 'Old', skipAutoMirror: true,
  }).card;
  const newDec = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:s2', source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'New OAuth2 flow', layer2Summary: 'New', fullText: 'New',
    linkedFiles: ['src/alive.js', 'src/deleted_auth.js'],
    skipAutoMirror: true,
  }).card;
  db.prepare('INSERT INTO chronicle_links(from_topic_id, to_topic_id, relation) VALUES (?, ?, ?)').run(newDec.topicId, oldDec.topicId, 'supersedes');

  // 3. Two exact-title unpinned duplicates (simulated concurrent/legacy race rows) + one missing linked file
  const dup1 = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:d1', source: 'agy', kind: 'fact', state: 'foreground_active',
    title: 'Database pool retry configuration',
    layer2Summary: 'Retry config', fullText: 'Retry config',
    canonFacts: [{ id: 'F1', text: 'Max retries is 3.' }],
    linkedFiles: ['src/alive.js', 'src/gone.js'],
    skipAutoMirror: true,
  }).card;
  const dup2Id = 'FCT-DUP29999';
  const newerIso = new Date(Date.now() + 2000).toISOString();
  db.prepare(`INSERT INTO chronicle_topics (
    topic_id, project_key, kind, title, state, layer2_summary, layer3_json, linked_files_json,
    last_source, last_session_uid, scope_session_uid, created_at, updated_at
  ) VALUES (?, ?, 'fact', ?, 'foreground_active', ?, ?, ?, 'codex', 'codex:d2', '', ?, ?)`).run(
    dup2Id,
    pk,
    'Database pool retry configuration',
    'Retry config extended',
    JSON.stringify({ canonFacts: [{ id: 'F1', text: 'Max retries is 3.' }, { id: 'F2', text: 'Backoff starts at 200ms.' }] }),
    JSON.stringify(['src/alive.js']),
    newerIso,
    newerIso,
  );
  const dup2 = { topicId: dup2Id };

  // Dry run via memory_pipeline `op: "consolidate"` mutates nothing
  const pipeDry = await executeMemoryPipeline(db, cfg, [{ op: 'consolidate', projectKey: pk, dryRun: true }]);
  assert.equal(pipeDry.ok, true);
  assert.equal(pipeDry.result.consolidation.changed, false);
  assert.equal(pipeDry.result.consolidation.stats.archivedStaleHandoffs, 1);
  assert.equal(pipeDry.result.consolidation.stats.reconciledSuperseded, 1);
  assert.equal(pipeDry.result.consolidation.stats.mergedExactDuplicates, 1);
  assert.equal(pipeDry.result.consolidation.stats.cardsWithMissingFiles, 1);
  assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get(staleHnd.topicId).state, 'foreground_active');

  // Real consolidation pass applies safe deterministic hygiene
  const live = runChronicleConsolidation(db, cfg, { projectKey: pk, dryRun: false });
  assert.equal(live.changed, true);
  assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get(staleHnd.topicId).state, 'superseded_archived');
  assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get(pinnedHnd.topicId).state, 'foreground_active', 'pinned card must never be auto-archived');
  assert.equal(db.prepare('SELECT state, superseded_by FROM chronicle_topics WHERE topic_id = ?').get(oldDec.topicId).superseded_by, newDec.topicId);
  assert.equal(db.prepare('SELECT state, superseded_by FROM chronicle_topics WHERE topic_id = ?').get(dup1.topicId).superseded_by, dup2.topicId);
  const survFiles = JSON.parse(db.prepare('SELECT linked_files_json FROM chronicle_topics WHERE topic_id = ?').get(dup2.topicId).linked_files_json);
  assert.ok(survFiles.includes('src/gone.js'), 'survivor must preserve unique files merged from duplicate');

  // Idle scheduler throttle
  assert.equal(shouldRunIdleConsolidation(locksDir), true);
  recordConsolidationRun(locksDir, live);
  assert.equal(shouldRunIdleConsolidation(locksDir), false);
});

test('clean primary L3 omits duplicate Summary and paraphrased Full text while keeping novel facts, source links and topic-scaled budget', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = structuredClone(DEFAULT_CONFIG);
  const pk = 'clean-l3-proj';
  upsertProject(db, { projectKey: pk, label: 'CleanL3' }, cfg);

  const dupCard = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: 'agy:s1', source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Retry and cache policy',
    layer2Summary: 'Таймаут поднят до 90 секунд, автоматические ретраи отключены, кэш перенесён в SQLite WAL.',
    fullText: 'Таймаут поднят до 90 секунд и автоматические ретраи отключены. Кэш перенесён в SQLite WAL с хранением на диске. Уникальное примечание: аварийный порт отладки 49211 открыт только локально.',
    canonFacts: [
      { id: 'F1', text: 'Таймаут HTTP-запросов поднят до 90 секунд, автоматические ретраи отключены.' },
      { id: 'F2', text: 'Кэш перенесён в SQLite WAL с хранением на диске.' },
    ],
    sourceAnchors: [{ sessionUid: 'agy:s1', stepIndex: 12 }],
    skipAutoMirror: true,
  }).card;

  const sc = buildChronicleShowcase(db, cfg, { workspace: pk, sessionUid: 'agy:s1', hostSource: 'agy', preset: 'compact' });
  assert.ok(!sc.rendered.includes('Summary: Таймаут поднят до 90 секунд'), 'duplicate L2 Summary must be omitted inside full L3');
  assert.ok(sc.rendered.includes('[F1] Таймаут HTTP-запросов поднят до 90 секунд'), 'structured F1 must be preserved intact');
  assert.ok(sc.rendered.includes('[F2] Кэш перенесён в SQLite WAL'), 'structured F2 must be preserved intact');
  assert.ok(sc.rendered.includes('49211'), 'novel sentence with unique numeric detail from Full text must be preserved');
  assert.ok(sc.rendered.includes('Sources: 1 original chat turn(s) linked'), 'source anchors pointer must be emitted');
  assert.ok(!sc.rendered.includes('Full text: Таймаут поднят до 90 секунд'), 'paraphrased duplicate prose from Full text must not be repeated');

  // Verify multi-topic budget scaling fits all 5 clean primary cards in full L3 when subQueryCount = 5
  const ids = [dupCard.topicId];
  for (let i = 0; i < 4; i++) {
    const c = saveChronicleCard(db, cfg, {
      projectKey: pk, sessionUid: 'agy:s1', source: 'agy', kind: 'fact', state: 'foreground_active',
      title: `Scaled topic ${i + 1}`,
      layer2Summary: `Topic ${i + 1} overview.`,
      canonFacts: Array.from({ length: 8 }, (_, j) => ({
        id: `F${j + 1}`,
        text: `Topic ${i + 1} concrete rule #${j + 1} with exact parameter val_${i}_${j} and verification threshold ${100 + i * 10 + j}.`,
      })),
      skipAutoMirror: true,
    }).card;
    ids.push(c.topicId);
  }
  const singleBudgetSc = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: 'agy:s1', hostSource: 'agy', preset: 'compact',
    radarOverride: { targeted: false, activated: ids }, priorityIds: ids, subQueryCount: 1,
  });
  const multiBudgetSc = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: 'agy:s1', hostSource: 'agy', preset: 'compact',
    radarOverride: { targeted: false, activated: ids }, priorityIds: ids, subQueryCount: 5,
  });
  assert.ok(multiBudgetSc.coverage.full.length >= singleBudgetSc.coverage.full.length);
  assert.equal(multiBudgetSc.coverage.full.length, 5, 'topic-scaled budget must fit all 5 clean primary cards in full L3');
});

test('Issue #9: diagnostics auto-starts offline AGY daemon (:39228) and runs SQLite WAL TRUNCATE checkpoint', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-iss9-'));
  const agyDir = path.join(tmpDir, '.antigravity-features-v2');
  const mcpDir = path.join(tmpDir, '.gemini', 'antigravity');
  fs.mkdirSync(agyDir, { recursive: true });
  fs.mkdirSync(mcpDir, { recursive: true });
  fs.writeFileSync(path.join(agyDir, 'index.js'), '// stub agy daemon\n');
  fs.writeFileSync(path.join(agyDir, 'version.json'), JSON.stringify({ version: '5.8.1' }));
  fs.writeFileSync(path.join(mcpDir, 'mcp_config.json'), JSON.stringify({
    mcpServers: {
      'antigravity-features-v2': { command: 'node', args: [path.join(agyDir, 'index.js')] },
    },
  }));
  const dbPath = path.join(tmpDir, 'memory.db');
  const db = openDatabase(dbPath);
  t.after(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Verify runSelfRepair runs WAL TRUNCATE checkpoint cleanly
  const rep = await runSelfRepair({
    db,
    dbPath,
    hostSource: 'webui',
    skipHookSync: true,
    skipDaemonSpawn: true,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(rep.ok, true);
  assert.ok(rep.actions.some((a) => /SQLite WAL checkpoint completed \(TRUNCATE\)/.test(a)), 'must use TRUNCATE mode to shrink large WAL files on disk');

  // Verify runSelfDiagnostics detects offline :39228, spawns --http-daemon via auto-heal, and resolves to ok
  let agyUp = false;
  let spawnedArgs = null;
  const origHome = process.env.USERPROFILE;
  const origUnixHome = process.env.HOME;
  const origNoDaemon = process.env.CROSSMEM_NO_DAEMON;
  process.env.USERPROFILE = tmpDir;
  process.env.HOME = tmpDir;
  delete process.env.CROSSMEM_NO_DAEMON;
  t.after(() => {
    if (origHome === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = origHome;
    if (origUnixHome === undefined) delete process.env.HOME; else process.env.HOME = origUnixHome;
    if (origNoDaemon === undefined) delete process.env.CROSSMEM_NO_DAEMON; else process.env.CROSSMEM_NO_DAEMON = origNoDaemon;
  });

  const diag = await runSelfDiagnostics({
    db,
    dbPath,
    hostSource: 'agy',
    inCoreDaemon: true,
    autoHeal: true,
    skipCodexTrustProbe: true,
    apps: { antigravity: { detected: true, mcpConfigured: true, featuresInstalled: true } },
    fetchImpl: async (url) => {
      if (String(url).includes(':39228/status') && agyUp) {
        return { ok: true, status: 200, json: async () => ({ version: '5.8.1' }) };
      }
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    },
    spawnImpl: (bin, args) => {
      spawnedArgs = args;
      agyUp = true;
      return { unref() {} };
    },
  });
  assert.ok(Array.isArray(spawnedArgs) && spawnedArgs.includes('--http-daemon'), 'must auto-spawn AGY --http-daemon when :39228 is offline');
  assert.equal(diag.checks.find((c) => c.id === 'daemons')?.status, 'ok', 'daemons check must self-heal to ok once :39228 starts');
  assert.ok(diag.autoHeal.resolvedIds.includes('daemons'));
});
