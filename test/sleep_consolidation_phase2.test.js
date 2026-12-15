import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { openCardIndex, storeVector } from '../src/card_vectors.js';
import {
  applyConsolidationPlan,
  consolidateMemoryAction,
  evaluateIdleConsolidation,
  findVectorNearDuplicates,
  listConsolidationRuns,
  planDeepConsolidation,
  runChronicleConsolidation,
  undoChronicleConsolidation,
} from '../src/chronicle_sleep.js';
import { assessOllamaModelQuality } from '../src/providers.js';

function seedTopic(db, row) {
  const now = row.updated_at || new Date().toISOString();
  const pk = row.project_key || 'proj-sleep';
  db.prepare(`
    INSERT OR IGNORE INTO projects(project_key, label, updated_at)
    VALUES (?, ?, ?)
  `).run(pk, pk, now);
  db.prepare(`
    INSERT INTO chronicle_topics(
      topic_id, project_key, kind, module_tag, title, state, epistemic_status,
      pinned, confidence, layer2_summary, layer3_json, linked_files_json,
      linked_media_json, source_anchors_json, last_source, last_session_uid,
      scope_session_uid, last_touched_turn, last_direct_touched_turn, version,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'agy', ?, ?, 1, 1, 1, ?, ?)
  `).run(
    row.topic_id,
    row.project_key || 'proj-sleep',
    row.kind || 'topic',
    row.module_tag || 'core',
    row.title,
    row.state || 'foreground_active',
    row.epistemic_status || 'unverified',
    row.pinned ? 1 : 0,
    row.confidence ?? 0.7,
    row.layer2_summary || '',
    JSON.stringify(row.layer3 || {}),
    JSON.stringify(row.linked_files || []),
    JSON.stringify(row.source_anchors || []),
    row.last_session_uid || 'agy:s1',
    row.scope_session_uid || '',
    row.created_at || now,
    now,
  );
}

test('Phase 2 Sleep Consolidation: vector near-duplicates, LLM plan/merge/distill, pinned guard, selective apply, and 1-click batch undo', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sleep2-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  const vecPath = path.join(tmpDir, 'vectors.db');
  const db = openDatabase(dbPath);
  try {
    const oldTime = '2026-12-10T10:00:00.000Z';
    const midTime = '2026-12-12T10:00:00.000Z';
    const newTime = '2026-12-14T10:00:00.000Z';

    // 1. Old [ПЛАН] card with open defect (should be proposed for archive_completed)
    seedTopic(db, {
      topic_id: 'TOP-OLDPLAN',
      title: 'План фикса Issue #24 для автоподъёма службы Core',
      state: 'active_defect_subtask',
      layer2_summary: '[ПЛАН] Починить автоподъём службы :39229 после обновления на Windows.',
      layer3: {
        goal: 'Исправить автоподъём :39229',
        canonFacts: [{ id: 'F1', text: '[ПЛАН] Запускать :39229 после обновления на Windows' }],
        defects: [{ id: 'D1', text: 'Служба :39229 остаётся остановленной', status: 'open' }],
      },
      updated_at: oldTime,
    });

    // 2. Newer evidence card proving Issue #24 shipped
    seedTopic(db, {
      topic_id: 'FCT-SHIPPED24',
      kind: 'fact',
      title: 'Выпущен хотфикс v5.8.3 с автоподъёмом Core по Issue #24',
      state: 'foreground_active',
      layer2_summary: 'Issue #24 закрыт в v5.8.3, служба :39229 автоматически поднимается после обновления.',
      updated_at: newTime,
    });

    // 3. Pinned [ПЛАН] card (MUST NEVER be mutated even if LLM proposes it!)
    seedTopic(db, {
      topic_id: 'DEC-PINNED1',
      kind: 'decision',
      title: '[ПЛАН] Закреплённый долгосрочный канон',
      pinned: 1,
      state: 'foreground_active',
      layer2_summary: '[ПЛАН] Никогда не трогать эту карточку во сне памяти.',
      layer3: { canonFacts: [{ id: 'F1', text: '[ПЛАН] Закреплённое правило' }] },
      updated_at: oldTime,
    });

    // 4 & 5. Semantic near-duplicate pair with DIFFERENT titles (discovered via local card_vectors!)
    seedTopic(db, {
      topic_id: 'DEC-DUPA',
      kind: 'decision',
      title: 'Настройка безопасных локальных адресов веб-интерфейса',
      layer2_summary: 'Разрешить запросы с RFC1918 LAN IP без 403.',
      layer3: {
        canonFacts: [
          { id: 'F1', text: 'Разрешены адреса 192.168.x.x и 10.x.x.x' },
          { id: 'F2', text: 'Внешние сайты по-прежнему получают 403' },
        ],
      },
      linked_files: ['src/webui.js'],
      source_anchors: [{ sessionUid: 'agy:s1', turnFrom: 1, turnTo: 4 }],
      updated_at: newTime,
    });
    seedTopic(db, {
      topic_id: 'DEC-DUPB',
      kind: 'decision',
      title: 'Доступ к панели из домашней сети без ошибки CORS',
      layer2_summary: 'Правка проверки Origin для локальной сети.',
      layer3: {
        canonFacts: [
          { id: 'F1', text: 'Поддержаны хосты *.local и *.ts.net' },
        ],
      },
      linked_files: ['src/core_daemon.js'],
      source_anchors: [{ sessionUid: 'agy:s2', turnFrom: 2, turnTo: 5 }],
      updated_at: midTime,
    });

    // 6. Bloated L2 summary card (should be distilled while keeping 100% of L3 fullText intact)
    const longL2 = 'Очень длинная раздутая сводка с кучей повторяющихся подробностей про архитектуру поиска и индексации, '
      + 'которая занимает слишком много места в окне контекста на первом экране и повторяет одни и те же тезисы снова и снова, '
      + 'хотя все точные детали и пути к файлам уже аккуратно сохранены внутри третьего слоя карточки для раскрытия по требованию.';
    const fullL3Text = 'EXACT_L3_DETAIL_MUST_SURVIVE: FTS5 + EmbeddingGemma 2 + exact line anchors.';
    seedTopic(db, {
      topic_id: 'EXP-BLOATED',
      kind: 'exploration',
      title: 'Архитектура гибридного поиска',
      layer2_summary: longL2,
      layer3: {
        fullText: fullL3Text,
        canonFacts: [{ id: 'F1', text: 'FTS5 + EmbeddingGemma 2 на CPU за < 50 мс' }],
      },
      updated_at: midTime,
    });

    // Seed local card vectors (768-dim for gemma-2) so DEC-DUPA and DEC-DUPB have cosine ~0.99
    const makeVec = (head) => {
      const a = new Float32Array(768);
      head.forEach((v, i) => { a[i] = v; });
      return a;
    };
    const vdb = openCardIndex(vecPath);
    try {
      const rows = db.prepare('SELECT * FROM chronicle_topics').all();
      const byId = new Map(rows.map((r) => [r.topic_id, r]));
      storeVector(vdb, byId.get('DEC-DUPA'), 'gemma-2', makeVec([0.9, 0.43, 0.05, 0.01]));
      storeVector(vdb, byId.get('DEC-DUPB'), 'gemma-2', makeVec([0.91, 0.41, 0.04, 0.01]));
      storeVector(vdb, byId.get('EXP-BLOATED'), 'gemma-2', makeVec([0.02, 0.05, 0.98, 0.15]));
    } finally {
      vdb.close();
    }

    const vecPairs = findVectorNearDuplicates(vecPath, db.prepare('SELECT * FROM chronicle_topics').all(), 'gemma-2', { minCosine: 0.78 });
    assert.equal(vecPairs.length, 1);
    assert.equal(new Set([vecPairs[0].topicA, vecPairs[0].topicB]).has('DEC-DUPA'), true);
    assert.equal(new Set([vecPairs[0].topicA, vecPairs[0].topicB]).has('DEC-DUPB'), true);

    // Run Phase 2 preview with mock LLM (also maliciously trying to archive DEC-PINNED1!)
    const preview = await planDeepConsolidation(db, { search: { vectorModel: 'gemma-2' } }, {
      projectKey: 'proj-sleep',
      deep: true,
      vectorsDbPath: vecPath,
      includeVeryFresh: true,
      llmFn: async (_sp, up) => {
        const payload = JSON.parse(up);
        assert.ok(payload.planCandidates.some((c) => c.topicId === 'TOP-OLDPLAN'));
        assert.ok(!payload.planCandidates.some((c) => c.topicId === 'DEC-PINNED1'), 'pinned card must not even be sent as planCandidate');
        assert.ok(payload.semanticPairCandidates.length >= 1, 'vector pair must be passed to LLM');
        assert.ok(payload.distillCandidates.some((c) => c.topicId === 'EXP-BLOATED'));
        return {
          ok: true,
          model: 'mock-sleep-llm',
          json: {
            completedPlans: [
              { topicId: 'TOP-OLDPLAN', supersededBy: 'FCT-SHIPPED24', reason: 'Хотфикс v5.8.3 по Issue #24 уже выпущен.' },
              { topicId: 'DEC-PINNED1', supersededBy: null, reason: 'Attempt on pinned card must be ignored' },
            ],
            semanticMerges: [
              { survivorId: 'DEC-DUPA', duplicateId: 'DEC-DUPB', reason: 'Обе карточки описывают допуск LAN IP без 403.' },
            ],
            summaryDistills: [
              { topicId: 'EXP-BLOATED', newSummary: 'Гибридный поиск: SQLite FTS5 + локальная EmbeddingGemma 2 на CPU (< 50 мс).' },
            ],
          },
        };
      },
    });

    assert.equal(preview.ok, true);
    assert.equal(preview.deepUsed, true);
    assert.equal(preview.actions.length, 3);
    assert.ok(!preview.actions.some((a) => a.topicId === 'DEC-PINNED1'), 'pinned card rejected strictly');

    // Apply all 3 proposals via unified dispatcher
    let changedEvents = 0;
    const applied = await consolidateMemoryAction(db, {}, {
      mode: 'apply',
      projectKey: 'proj-sleep',
      actions: preview.actions,
      selectedIds: preview.actions.map((a) => a.actionId),
    }, () => { changedEvents++; });

    assert.equal(applied.ok, true);
    assert.equal(applied.appliedCount, 3);
    assert.equal(applied.undoAvailable, true);
    assert.ok(applied.runId?.startsWith('SLP-'));
    assert.equal(changedEvents, 1);

    // Verify DB mutations
    const oldPlanAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get('TOP-OLDPLAN');
    assert.equal(oldPlanAfter.state, 'superseded_archived');
    assert.equal(oldPlanAfter.superseded_by, 'FCT-SHIPPED24');
    assert.equal(JSON.parse(oldPlanAfter.layer3_json).defects[0].status, 'resolved');

    const dupBAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get('DEC-DUPB');
    assert.equal(dupBAfter.state, 'superseded_archived');
    assert.equal(dupBAfter.superseded_by, 'DEC-DUPA');

    const survAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get('DEC-DUPA');
    const survL3 = JSON.parse(survAfter.layer3_json);
    assert.equal(survL3.canonFacts.length, 3, 'unique fact merged from DEC-DUPB into DEC-DUPA');
    assert.ok(JSON.parse(survAfter.linked_files_json).includes('src/core_daemon.js'));
    assert.equal(JSON.parse(survAfter.source_anchors_json).length, 2, 'anchors preserved from both cards');

    const bloatedAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get('EXP-BLOATED');
    assert.equal(bloatedAfter.layer2_summary, 'Гибридный поиск: SQLite FTS5 + локальная EmbeddingGemma 2 на CPU (< 50 мс).');
    assert.equal(JSON.parse(bloatedAfter.layer3_json).fullText, fullL3Text, 'L3 fullText MUST remain 100% untouched');

    // Verify batch appears in listConsolidationRuns
    const runs = listConsolidationRuns(db, 'proj-sleep');
    assert.equal(runs.length, 1);
    assert.equal(runs[0].runId, applied.runId);
    assert.equal(runs[0].undoableCount, 4); // TOP-OLDPLAN, DEC-DUPA, DEC-DUPB, EXP-BLOATED

    // 1-click Undo restores ALL 4 touched cards cleanly
    const undone = await consolidateMemoryAction(db, {}, {
      mode: 'undo',
      projectKey: 'proj-sleep',
      runId: applied.runId,
    });
    assert.equal(undone.ok, true);
    assert.equal(undone.restoredCount, 4);

    assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get('TOP-OLDPLAN').state, 'active_defect_subtask');
    assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get('DEC-DUPB').state, 'foreground_active');
    assert.equal(JSON.parse(db.prepare('SELECT layer3_json FROM chronicle_topics WHERE topic_id = ?').get('DEC-DUPA').layer3_json).canonFacts.length, 2);
    assert.equal(db.prepare('SELECT layer2_summary FROM chronicle_topics WHERE topic_id = ?').get('EXP-BLOATED').layer2_summary, longL2);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 1 deterministic runChronicleConsolidation records revisions and supports 1-click undo', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sleep1-'));
  const db = openDatabase(path.join(tmpDir, 'memory.db'));
  try {
    seedTopic(db, {
      topic_id: 'HND-STALE1',
      kind: 'handoff',
      title: 'Old checkpoint',
      layer3: { checkpoint: true },
      updated_at: '2026-12-01T00:00:00.000Z',
    });
    const rep = runChronicleConsolidation(db, {}, { dryRun: false, staleHandoffHours: 24 });
    assert.equal(rep.ok, true);
    assert.equal(rep.changed, true);
    assert.ok(rep.runId?.startsWith('SLP-'));
    assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get('HND-STALE1').state, 'superseded_archived');

    const undo = undoChronicleConsolidation(db, rep.runId);
    assert.equal(undo.ok, true);
    assert.equal(undo.restoredCount, 1);
    assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get('HND-STALE1').state, 'foreground_active');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('1-click Undo restores exact pre-sleep state even after in-place cooling without version bump, and idle gate respects startup, CLI quota & Ollama >= 7B', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sleep-idle-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  const locksDir = path.join(tmpDir, 'locks');
  const db = openDatabase(dbPath);
  try {
    // Seed card at version 1 with existing v1 revision in foreground_active, then cool state in-place (NO version bump!)
    seedTopic(db, { topic_id: 'EXP-COOLED1', title: 'Остывшая карточка', state: 'foreground_active', layer2_summary: 'Очень длинная сводка. '.repeat(18) });
    const v1Row = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get('EXP-COOLED1');
    db.prepare(`INSERT INTO chronicle_revisions(topic_id, version, snapshot_json, change_reason, actor, created_at) VALUES (?, 1, ?, 'init', 'crystallizer:cli:agy', ?)`)
      .run('EXP-COOLED1', JSON.stringify(v1Row), v1Row.updated_at);
    // Simulate cooling in-place without changing version (version stays 1, state becomes parked_needs_return)
    db.prepare(`UPDATE chronicle_topics SET state = 'parked_needs_return' WHERE topic_id = 'EXP-COOLED1'`).run();

    const applied = applyConsolidationPlan(db, {}, {
      actions: [{
        actionId: 'slp_1', pass: 'distill_summary', topicId: 'EXP-COOLED1',
        newSummary: 'Короткая ёмкая сводка карточки после очистки сна.', selected: true,
      }],
    });
    assert.equal(applied.ok, true);
    assert.equal(applied.appliedCount, 1);

    const undone = undoChronicleConsolidation(db, applied.runId);
    assert.equal(undone.ok, true);
    assert.equal(undone.restoredCount, 1);
    assert.equal(db.prepare('SELECT state FROM chronicle_topics WHERE topic_id = ?').get('EXP-COOLED1').state, 'parked_needs_return', 'Undo MUST preserve parked_needs_return from pre_sleep snapshot instead of stale v1 foreground_active');

    // Seed 9 more cards to satisfy thresholds
    for (let i = 0; i < 9; i++) {
      seedTopic(db, { topic_id: `TOP-G${i}`, title: `Карточка #${i}`, state: 'foreground_active' });
    }
    const now = Date.now();
    // 1. Startup grace blocks even if idle
    assert.equal(evaluateIdleConsolidation(db, { chronicle: { provider: 'byok-gemini', autoSleepDeep: true } }, {
      locksDir, nowMs: now, daemonStartedAt: now - 60_000, lastActivityAt: now - 30 * 60_000,
    }).reason, 'startup_grace');

    // 2. Active user blocks
    assert.equal(evaluateIdleConsolidation(db, { chronicle: { provider: 'byok-gemini', autoSleepDeep: true } }, {
      locksDir, nowMs: now, daemonStartedAt: now - 60 * 60_000, lastActivityAt: now - 2 * 60_000,
    }).reason, 'user_active');

    // 3. Subscription CLI quota protected by default unless autoSleepAllowCli=true
    const cliGate = evaluateIdleConsolidation(db, { chronicle: { provider: 'cli:agy', autoSleepDeep: true, autoSleepAllowCli: false } }, {
      locksDir, nowMs: now, daemonStartedAt: now - 60 * 60_000, lastActivityAt: now - 25 * 60_000,
    });
    assert.equal(cliGate.runPhase1, true);
    assert.equal(cliGate.runDeep, false);
    assert.equal(cliGate.deepSkipReason, 'cli_quota_protected');

    // 4. Weak Ollama (<7B) blocked from background auto-deep
    const smallOlGate = evaluateIdleConsolidation(db, { chronicle: { provider: 'ollama', model: 'qwen2.5:3b', autoSleepDeep: true } }, {
      locksDir, nowMs: now, daemonStartedAt: now - 60 * 60_000, lastActivityAt: now - 25 * 60_000,
    });
    assert.equal(smallOlGate.runDeep, false);
    assert.equal(smallOlGate.deepSkipReason, 'ollama_model_too_small');

    // 5. Strong Ollama (>=12B) or free BYOK Gemini passes idle deep gate
    const strongOlGate = evaluateIdleConsolidation(db, { chronicle: { provider: 'ollama', model: 'qwen3:14b', autoSleepDeep: true } }, {
      locksDir, nowMs: now, daemonStartedAt: now - 60 * 60_000, lastActivityAt: now - 25 * 60_000,
    });
    assert.equal(strongOlGate.runDeep, true);

    assert.equal(assessOllamaModelQuality('gemma3:1b').tooSmall, true);
    assert.equal(assessOllamaModelQuality('qwen2.5:3b').tooSmall, true);
    assert.equal(assessOllamaModelQuality('llama3.1:8b').tooSmall, false);
    assert.equal(assessOllamaModelQuality('gemma4:12b').tier, 'recommended');
    assert.equal(assessOllamaModelQuality('gemma4:12b').visionCapable, true);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
