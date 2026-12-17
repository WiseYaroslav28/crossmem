import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_CONFIG,
  openDatabase,
  upsertProject,
  saveChronicleCard,
  buildChronicleShowcase,
  callGeminiDecisions,
  callGeminiDecisionGate,
  classifyTurnRetrievalNeedsWithDecisions,
  DECISIONS_ENDPOINT,
  DECISIONS_MODEL,
  DECISIONS_FALLBACK_MODEL,
  getGeminiUsageReport,
  getPacificDateKey,
  refinePreTurnRadarWithDecisions,
  gateMediaItemsWithDecisions,
  enrichMediaItemsParallel,
  registerMedia,
} from '../src/index.js';
import { resetMinuteLedgerForTests } from '../src/providers.js';
import { extractSmartCompactPlan } from '../src/compact.js';
import { planDeepConsolidation, applyConsolidationPlan, undoChronicleConsolidation } from '../src/chronicle_sleep.js';

function makeTmpDir(prefix = 'crossmem-d2-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Gemini Decision 2 primary + independent Decision 1 fallback (404 & daily RPD exhaustion)', async () => {
  resetMinuteLedgerForTests();
  assert.equal(DECISIONS_MODEL, 'gemini-decision-2');
  assert.equal(DECISIONS_FALLBACK_MODEL, 'gemini-decision-1');

  const ptDay = getPacificDateKey();
  const fakeKey = 'AIzaSyDecision2DualBucketKey_1234567890';
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.chronicle.provider = 'byok-gemini';

  // 1. HTTP 404 on gemini-decision-2 falls back seamlessly to gemini-decision-1
  const providers404 = {
    rotation: 'failover',
    softRpdLimit: 9500,
    rpmLimit: 180,
    tpmLimit: 45000,
    geminiKeys: [{ id: 'k1', label: 'Primary', key: fakeKey, disabled: false, usageDay: ptDay, rpdUsed: 0 }],
  };
  const seenModels404 = [];
  const res404 = await callGeminiDecisions(cfg, {
    input: 'Test fallback on 404.',
    questions: { q1: { type: 'noul', instructions: 'Is this a test?' } },
    providersOverride: providers404,
    fetchImpl: async (url, init) => {
      assert.equal(url, DECISIONS_ENDPOINT);
      const body = JSON.parse(init.body);
      seenModels404.push(body.model);
      if (body.model === 'gemini-decision-2') {
        return { ok: false, status: 404, text: async () => JSON.stringify({ error: { message: 'Model not found' } }) };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          answers: { q1: { type: 'noul', noul: 0.95, confidence: 0.95 } },
          usage: { total_input_tokens: 42, total_output_tokens: 0 },
        }),
      };
    },
  });
  assert.equal(res404.ok, true);
  assert.deepEqual(seenModels404, ['gemini-decision-2', 'gemini-decision-1']);
  assert.equal(res404.model, 'gemini-decision-1');
  assert.equal(res404.fallbackUsed, true);

  // 2. When Decision 2 daily RPD is exhausted on all keys, Decision 1 independent bucket takes over!
  resetMinuteLedgerForTests();
  const providersDual = {
    rotation: 'failover',
    softRpdLimit: 100,
    rpmLimit: 180,
    tpmLimit: 45000,
    geminiKeys: [{
      id: 'k2',
      label: 'Primary',
      key: fakeKey,
      disabled: false,
      usageDay: ptDay,
      rpdUsed: 100,
      exhaustedPtDate: ptDay,
      models: {
        'gemini-decision-2': { usageDay: ptDay, rpdUsed: 100, tokensUsedToday: 50000, exhaustedPtDate: ptDay, cooldownUntil: 0 },
        'gemini-decision-1': { usageDay: ptDay, rpdUsed: 3, tokensUsedToday: 900, exhaustedPtDate: '', cooldownUntil: 0 },
      },
    }],
  };
  const seenModelsDual = [];
  const resDual = await callGeminiDecisions(cfg, {
    input: 'Test independent Decision 1 reserve bucket.',
    questions: { q1: { type: 'noul', instructions: 'Is this a test?' } },
    providersOverride: providersDual,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      seenModelsDual.push(body.model);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          answers: { q1: { type: 'noul', noul: 0.92, confidence: 0.92 } },
          usage: { total_input_tokens: 55, total_output_tokens: 0 },
        }),
      };
    },
  });
  assert.equal(resDual.ok, true);
  assert.deepEqual(seenModelsDual, ['gemini-decision-1']);
  assert.equal(resDual.model, 'gemini-decision-1');
  assert.equal(resDual.fallbackUsed, true);

  const report = getGeminiUsageReport(cfg, providersDual);
  const m2 = report.models.find((m) => m.id === 'gemini-decision-2');
  const m1 = report.models.find((m) => m.id === 'gemini-decision-1');
  assert.ok(m2 && m1, 'Both gemini-decision-2 and gemini-decision-1 must appear in usage report');
  assert.equal(m2.usedToday, 100);
  assert.equal(m1.usedToday, 4);
});

test('Decision 2 spread-aware confidence escalates ambiguous Write Gate turns safely', async () => {
  resetMinuteLedgerForTests();
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.chronicle.provider = 'byok-gemini';
  const providers = {
    softRpdLimit: 9500,
    geminiKeys: [{ id: 'kg', label: 'Gate', key: 'AIzaSyGateConfTestKey_1234567890AB', disabled: false }],
  };

  // Ambiguous borderline turn (score=0.95, low confidence=0.61) -> must fail-safe open!
  const ambig = await callGeminiDecisionGate(cfg, {
    userText: 'Maybe switch to option B later',
    assistantText: 'Noted.',
    providersOverride: providers,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        answers: {
          meaningful_delta: { type: 'score', score: 0.95, confidence: 0.61 },
          confirms_existing_topic: { type: 'noul', noul: 0.42, confidence: 0.58 },
        },
        usage: { total_input_tokens: 80, total_output_tokens: 0 },
      }),
    }),
  });
  assert.equal(ambig.ok, true);
  assert.equal(ambig.meaningful, true);
  assert.equal(ambig.escalatedLowConfidence, true);
  assert.equal(ambig.gateConfidence, 0.61);

  // Confident small-talk (score=0.1, high confidence=0.96) -> cleanly skipped!
  const clearSkip = await callGeminiDecisionGate(cfg, {
    userText: 'thanks!',
    assistantText: 'You are welcome!',
    providersOverride: providers,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        answers: {
          meaningful_delta: { type: 'score', score: 0.1, confidence: 0.96 },
          confirms_existing_topic: { type: 'noul', noul: 0.02, confidence: 0.98 },
        },
        usage: { total_input_tokens: 60, total_output_tokens: 0 },
      }),
    }),
  });
  assert.equal(clearSkip.ok, true);
  assert.equal(clearSkip.meaningful, false);
  assert.equal(clearSkip.escalatedLowConfidence, false);
});

test('Smart Compact uses Decision 2 choice triage & protects low-confidence ambiguous theses from downgrade', async () => {
  resetMinuteLedgerForTests();
  const tmp = makeTmpDir();
  const db = openDatabase(path.join(tmp, 'mem.db'));
  try {
    const nowIso = new Date().toISOString();
    upsertProject(db, { projectKey: 'proj-sc', label: 'CompactD2' });
    db.prepare(`
      INSERT INTO sessions(session_uid, source, native_id, project_key, title, cwd, file_path, started_at, last_activity_at, turn_count)
      VALUES ('agy:sc1', 'agy', 'sc1', 'proj-sc', 'Compact choice test', ?, 'f1', ?, ?, 2)
    `).run(tmp, nowIso, nowIso);
    db.prepare(`
      INSERT INTO messages(session_uid, turn_index, role, text, created_at)
      VALUES ('agy:sc1', 0, 'user', 'Check the payment flow and drop the old mockup.', ?),
             ('agy:sc1', 1, 'assistant', 'Payment flow has a subtle security issue; old mockup is done.', ?)
    `).run(nowIso, nowIso);

    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.chronicle.provider = 'byok-gemini';
    const providers = {
      softRpdLimit: 9500,
      geminiKeys: [{ id: 'kc', label: 'Compact', key: 'AIzaSyCompactD2TestKey_1234567890', disabled: false }],
    };

    let sawChoiceQuestions = false;
    const fetchImpl = async (url, init) => {
      if (String(url).includes('/decisions')) {
        const body = JSON.parse(init.body);
        assert.equal(body.model, 'gemini-decision-2');
        sawChoiceQuestions = body.questions?.th0?.type === 'choice' && Boolean(body.questions?.th0?.criteria?.keep);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            answers: {
              // Ambiguous low confidence (62%): tries to suggest drop, must NOT downgrade keep -> drop!
              th0: { type: 'choice', choice: 'drop', confidence: 0.62, probabilities: { keep: 0.31, brief: 0.07, drop: 0.62 } },
              // High confidence (92%): cleanly downgrades obsolete done draft from keep -> drop!
              th1: { type: 'choice', choice: 'drop', confidence: 0.92, probabilities: { keep: 0.02, brief: 0.06, drop: 0.92 } },
            },
            usage: { total_input_tokens: 150, total_output_tokens: 0 },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  headline: 'Payment & mockup review',
                  theses: [
                    {
                      id: 't0', title: 'Payment security check', tag: 'decision', recommended_mode: 'keep',
                      detail: 'Mixed design quality vs security flaw in checkout.', brief_line: 'Review checkout security.',
                      turn_refs: [0, 1], reason: 'Security review item.',
                    },
                    {
                      id: 't1', title: 'Old discarded mockup', tag: 'done', recommended_mode: 'keep',
                      detail: 'Old mockup replaced last week.', brief_line: 'Obsolete mockup.',
                      turn_refs: [1], reason: 'Completed obsolete work.',
                    },
                  ],
                }),
              }],
            },
          }],
        }),
      };
    };

    const res = await extractSmartCompactPlan(db, cfg, {
      sessionUid: 'agy:sc1',
      projectKey: 'proj-sc',
      useDecisionTriage: true,
      fetchImpl,
      providersOverride: providers,
    });
    assert.equal(res.ok, true, res.error);
    assert.equal(sawChoiceQuestions, true, 'Smart Compact triage must use Decision 2 choice questions');
    const t0 = res.theses.find((x) => x.id === 't0');
    const t1 = res.theses.find((x) => x.id === 't1');
    assert.equal(t0.recommendedMode, 'keep', 'Low-confidence choice must NOT silently downgrade keep to drop');
    assert.equal(t0.decisionUncertain, true);
    assert.equal(t0.decisionConfidence, 62);
    assert.equal(t1.recommendedMode, 'drop', 'High-confidence drop must downgrade obsolete done item');
    assert.equal(t1.recommendationMeta.decisionChoice, 'drop');
    assert.equal(t1.decisionConfidence, 92);
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Pre-Turn Radar piggybacks When2Call depth & retrieval hints onto page 0 (0 extra RPD) and surfaces them in showcase', async () => {
  resetMinuteLedgerForTests();
  const tmp = makeTmpDir();
  const db = openDatabase(path.join(tmp, 'mem.db'));
  try {
    upsertProject(db, { projectKey: 'proj-w2c', label: 'When2CallApp' });
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.chronicle.provider = 'byok-gemini';
    const card = saveChronicleCard(db, cfg, {
      workspace: 'proj-w2c',
      kind: 'decision',
      moduleTag: 'ui',
      title: 'Native theme color accents',
      layer2Summary: 'Inherit IDE palette CSS variables.',
      state: 'foreground_active',
      actor: 'user:test',
    }).card;

    const providers = {
      softRpdLimit: 9500,
      geminiKeys: [{ id: 'kw', label: 'Radar', key: 'AIzaSyRadarW2CTestKey_1234567890A', disabled: false }],
    };
    let httpCalls = 0;
    const sem = await refinePreTurnRadarWithDecisions(db, cfg, {
      projectKey: 'proj-w2c',
      sessionUid: 'agy:w1',
      queryText: 'Look at the screenshot I sent earlier and find the exact CSS error from our logs',
      persist: true,
      includeWhen2Call: true,
      providersOverride: providers,
      fetchImpl: async (_url, init) => {
        httpCalls++;
        const body = JSON.parse(init.body);
        assert.ok(body.questions.__w2c_depth && body.questions.__w2c_raw_turns && body.questions.__w2c_media);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            answers: {
              c_0: { type: 'noul', noul: 0.91, confidence: 0.95 },
              __w2c_depth: { type: 'choice', choice: 'full', confidence: 0.93 },
              __w2c_raw_turns: { type: 'noul', noul: 0.88, confidence: 0.91 },
              __w2c_media: { type: 'noul', noul: 0.94, confidence: 0.96 },
            },
            usage: { total_input_tokens: 180, total_output_tokens: 0 },
          }),
        };
      },
    });
    assert.equal(httpCalls, 1, 'When2Call hints must cost 0 extra HTTP requests');
    assert.equal(sem.ok, true);
    assert.equal(sem.when2Call.depth, 'full');
    assert.equal(sem.when2Call.needsRawTurns, true);
    assert.equal(sem.when2Call.needsMediaLookup, true);
    assert.ok(sem.activated.includes(card.topicId));

    const sc = buildChronicleShowcase(db, cfg, {
      workspace: 'proj-w2c',
      sessionUid: 'agy:w1',
      radarOverride: sem,
    });
    assert.match(sc.rendered, /Radar When2Call: verbatim prior chat turns/i);
    assert.match(sc.rendered, /Radar When2Call: prior screenshots, PDFs, or media/i);

    // 0ms pre-filter skips routine filler queries without wasting an API call
    let skippedCalls = 0;
    const skipRes = await classifyTurnRetrievalNeedsWithDecisions(cfg, {
      queryText: 'How should we proceed?',
      providersOverride: providers,
      fetchImpl: async () => { skippedCalls++; throw new Error('must not call network'); },
    });
    assert.equal(skipRes.ok, true);
    assert.equal(skipRes.skipped, 'no_retrieval_signal');
    assert.equal(skippedCalls, 0);
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Decision 2 Multimodal Media Gate skips confident low-value assets before spending Vision RPD', async () => {
  resetMinuteLedgerForTests();
  const tmp = makeTmpDir();
  const db = openDatabase(path.join(tmp, 'mem.db'));
  try {
    upsertProject(db, { projectKey: 'proj-mg', label: 'MediaGateApp' });
    const iconFile = path.join(tmp, 'tiny_spacer.png');
    const bugFile = path.join(tmp, 'stacktrace_bug.png');
    const uncertainFile = path.join(tmp, 'ambiguous_crop.png');
    fs.writeFileSync(iconFile, Buffer.from('89504e470d0a1a0a0000000d4948445201', 'hex'));
    fs.writeFileSync(bugFile, Buffer.from('89504e470d0a1a0a0000000d4948445202', 'hex'));
    fs.writeFileSync(uncertainFile, Buffer.from('89504e470d0a1a0a0000000d4948445203', 'hex'));

    registerMedia(db, { filePath: iconFile, projectKey: 'proj-mg' });
    registerMedia(db, { filePath: bugFile, projectKey: 'proj-mg' });
    registerMedia(db, { filePath: uncertainFile, projectKey: 'proj-mg' });

    const rows = db.prepare(`SELECT * FROM media_index WHERE project_key = 'proj-mg' ORDER BY file_name`).all();
    // Order: ambiguous_crop.png (0), stacktrace_bug.png (1), tiny_spacer.png (2)
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.chronicle.provider = 'byok-gemini';
    const providers = {
      softRpdLimit: 9500,
      geminiKeys: [{ id: 'kmg', label: 'MediaGate', key: 'AIzaSyMediaGateKey_1234567890ABCD', disabled: false }],
    };

    let visionFilesSeen = 0;
    const fetchImpl = async (url, init) => {
      if (String(url).includes('/decisions')) {
        const body = JSON.parse(init.body);
        assert.equal(body.model, 'gemini-decision-2');
        assert.ok(Array.isArray(body.input) && body.input.some((p) => p.type === 'image'));
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            answers: {
              m_0: { type: 'choice', choice: 'low_value', confidence: 0.64 }, // < 0.80 -> keep conservatively!
              m_1: { type: 'choice', choice: 'valuable', confidence: 0.96 },  // valuable -> keep!
              m_2: { type: 'choice', choice: 'low_value', confidence: 0.93 }, // >= 0.80 -> skip Vision!
            },
            usage: { total_input_tokens: 3400, total_output_tokens: 0 },
          }),
        };
      }
      const body = JSON.parse(init.body);
      const parts = body.contents?.[0]?.parts || [];
      visionFilesSeen = parts.filter((p) => p.inlineData).length;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  items: [
                    { index: 0, l0_summary: 'Ambiguous UI crop preserved safely.', l1_structure: { keywords: ['ui'] } },
                    { index: 1, l0_summary: 'Stacktrace showing TypeError in provider.', l1_structure: { keywords: ['TypeError'] } },
                  ],
                }),
              }],
            },
          }],
          usageMetadata: { promptTokenCount: 2200 },
        }),
      };
    };

    const res = await enrichMediaItemsParallel(db, cfg, rows, {
      projectKey: 'proj-mg',
      fetchImpl,
      providersOverride: providers,
    });
    assert.equal(res.gatedLowValue, 1, 'Confident low_value icon must be skipped by Media Gate');
    assert.equal(res.enriched, 2, 'Valuable + uncertain items must proceed to Vision');
    assert.equal(visionFilesSeen, 2, 'Vision API must receive only the 2 kept files');

    const skippedRow = db.prepare(`SELECT status, provider_used FROM media_index WHERE file_name = 'tiny_spacer.png'`).get();
    assert.equal(skippedRow.status, 'skipped_low_value');
    assert.match(skippedRow.provider_used, /gemini-decision-2/);
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Sleep Consolidation Decision 2 audit flags stale defects & contradictions with full 1-click Undo', async () => {
  const tmp = makeTmpDir();
  const db = openDatabase(path.join(tmp, 'mem.db'));
  try {
    upsertProject(db, { projectKey: 'proj-slp', label: 'SleepAuditApp' });
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.chronicle.provider = 'byok-gemini';

    const defCard = saveChronicleCard(db, cfg, {
      workspace: 'proj-slp',
      kind: 'topic',
      moduleTag: 'auth',
      title: 'Fix OAuth refresh race',
      layer2Summary: 'Double token refresh occurs on cold start.',
      state: 'active_defect_subtask',
      knownDefects: [{ title: 'Double 401 on cold wake', status: 'open' }],
      actor: 'user:test',
    }).card;
    const ruleOld = saveChronicleCard(db, cfg, {
      workspace: 'proj-slp',
      kind: 'decision',
      moduleTag: 'release',
      title: 'Push all hotfixes directly to main',
      layer2Summary: 'Always commit every small bugfix straight into main.',
      state: 'foreground_active',
      epistemicStatus: 'unverified',
      actor: 'user:test',
    }).card;
    // Ensure ruleNew has strictly newer timestamp
    db.prepare(`UPDATE chronicle_topics SET updated_at = '2026-12-01T10:00:00.000Z' WHERE topic_id = ?`).run(ruleOld.topicId);
    const ruleNew = saveChronicleCard(db, cfg, {
      workspace: 'proj-slp',
      kind: 'decision',
      moduleTag: 'release',
      title: 'Beta-first release policy',
      layer2Summary: 'Never push small bugfixes straight to main; always ship to beta first.',
      state: 'foreground_active',
      epistemicStatus: 'user_canon',
      actor: 'user:test',
    }).card;
    saveChronicleCard(db, cfg, {
      workspace: 'proj-slp',
      kind: 'topic',
      moduleTag: 'auth',
      title: 'Released v1.2 with OAuth mutex fix',
      layer2Summary: 'Double 401 on cold wake is completely resolved and verified in CI.',
      state: 'completed_archived',
      actor: 'user:test',
    });

    const plan = await planDeepConsolidation(db, cfg, {
      projectKey: 'proj-slp',
      deep: true,
      includeVeryFresh: true,
      llmFn: async () => ({ ok: true, json: { completedPlans: [], semanticMerges: [], summaryDistills: [] }, model: 'mock-llm' }),
      decisionFn: async (_input, questions) => {
        const answers = {};
        for (const [qk, qv] of Object.entries(questions)) {
          if (qk.startsWith('def_') && qv.instructions.includes(defCard.topicId)) {
            answers[qk] = { type: 'noul', noul: 0.94, confidence: 0.95 };
          } else if (qk.startsWith('ctr_') && qv.instructions.includes(ruleOld.topicId) && qv.instructions.includes(ruleNew.topicId)) {
            answers[qk] = { type: 'noul', noul: 0.91, confidence: 0.93 };
          } else {
            answers[qk] = { type: 'noul', noul: 0.05, confidence: 0.96 };
          }
        }
        return { ok: true, model: 'gemini-decision-2', answers };
      },
    });

    assert.equal(plan.ok, true);
    assert.equal(plan.stats.proposedStaleDefects, 1);
    assert.equal(plan.stats.proposedContradictions, 1);
    const defAct = plan.actions.find((a) => a.pass === 'resolve_stale_defect');
    const ctrAct = plan.actions.find((a) => a.pass === 'flag_contradiction');
    assert.equal(defAct.selected, true);
    assert.equal(ctrAct.selected, false, 'Contradiction flags must default to unchecked for explicit human review');
    assert.equal(ctrAct.topicId, ruleOld.topicId);

    // Apply BOTH actions explicitly and verify DB mutations
    const applied = applyConsolidationPlan(db, cfg, {
      actions: plan.actions,
      selectedIds: [defAct.actionId, ctrAct.actionId],
    });
    assert.equal(applied.ok, true);
    assert.equal(applied.appliedCount, 2);

    const afterDef = db.prepare(`SELECT state, layer3_json FROM chronicle_topics WHERE topic_id = ?`).get(defCard.topicId);
    assert.equal(afterDef.state, 'parked_needs_return');
    assert.equal(JSON.parse(afterDef.layer3_json).knownDefects[0].status, 'resolved');

    const afterCtr = db.prepare(`SELECT epistemic_status FROM chronicle_topics WHERE topic_id = ?`).get(ruleOld.topicId);
    assert.equal(afterCtr.epistemic_status, 'disputed');
    const link = db.prepare(`SELECT relation FROM chronicle_links WHERE from_topic_id = ? AND to_topic_id = ?`).get(ruleOld.topicId, ruleNew.topicId);
    assert.equal(link?.relation, 'contradicts_parallel');

    // 1-click Undo restores both cards completely
    const undone = undoChronicleConsolidation(db, applied.runId);
    assert.equal(undone.ok, true);
    const restoredDef = db.prepare(`SELECT state, layer3_json FROM chronicle_topics WHERE topic_id = ?`).get(defCard.topicId);
    assert.equal(restoredDef.state, 'active_defect_subtask');
    assert.equal(JSON.parse(restoredDef.layer3_json).knownDefects[0].status, 'open');
    const restoredCtr = db.prepare(`SELECT epistemic_status FROM chronicle_topics WHERE topic_id = ?`).get(ruleOld.topicId);
    assert.equal(restoredCtr.epistemic_status, 'unverified');
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
