import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCompactInstructions, extractSmartCompactPlan, prepareCompactDigest, seedChronicleFromSession } from '../src/compact.js';
import { analyzeCompact } from '../src/compact_api.js';
import { openDatabase } from '../src/db.js';

const sessionUid = 'codex:compact';
const oldest = 'Rollback protocol in a frosted orchard';
const end = 'TRANSCRIPT_END_SENTINEL';
const privateNote = 'PRIVATE_SENTINEL';
const cfg = { chronicle: { provider: 'byok-gemini' } };

function fixture(t, count) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec(`
    INSERT INTO projects(project_key,label,updated_at) VALUES('test','Example',datetime('now'));
    INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count)
      VALUES('codex:compact','codex','compact','test','sample://compact',2);
  `);
  const addTurn = db.prepare('INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,?,?,?)');
  addTurn.run(sessionUid, 0, 'user', 'Please review topic_0 and ' + oldest);
  addTurn.run(sessionUid, 1, 'assistant', 'The review is complete. ' + end);
  const insert = db.prepare(`INSERT INTO chronicle_topics(topic_id,project_key,kind,title,state,last_source,
    last_session_uid,scope_session_uid,last_direct_touched_turn,last_touched_turn,pinned,layer2_summary,layer3_json,created_at,updated_at)
    VALUES(?,'test','decision',?,'foreground_active','codex',?,?,?,?,?,?,?,datetime('now'),datetime('now'))`);
  for (let i = 0; i < count; i++) {
    insert.run('topic_' + i, i ? 'Choice ' + i : oldest, sessionUid, '', i, i, 1,
      'A detailed explanation. '.repeat(12) + 'Final detail ' + i,
      JSON.stringify({ nextSteps: ['Verify ' + i], knownDefects: [{ id: 'd' + i, title: 'Bug ' + i, status: 'open' }] }));
  }
  insert.run('private_topic', privateNote, 'codex:private', 'codex:private', count, count, 1, privateNote, '{}');
  return db;
}

function mockOptions(result) {
  return {
    sessionUid, useCache: false, autoDescribeMedia: false, useDecisionTriage: false,
    providersOverride: { rotation: 'failover', geminiKeys: [{ id: 'fake', label: 'test', key: 'mock-provider-key', disabled: false }] },
    fetchImpl: async (_url, init) => {
      const prompt = JSON.parse(init.body).contents.at(-1).parts.at(-1).text;
      assert.ok(prompt.length <= 24_000);
      assert.ok(prompt.includes('topic_0 | '), 'relevant old card lost before model selection');
      assert.ok(prompt.includes(end), 'index displaced end of transcript');
      assert.ok(!prompt.includes(privateNote));
      const text = JSON.stringify(result);
      return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) };
    },
  };
}

test('compact keeps complete offline buckets, approval and project snapshot beyond the UI page', async t => {
  const db = fixture(t, 360);
  const offline = { chronicle: { provider: 'off' } };
  const digest = prepareCompactDigest(db, offline, { sessionUid });
  assert.equal(digest.stats.keepFullCards, 360);
  assert.equal(digest.stats.openDefects, 360);
  assert.ok(digest.compactPrompt.includes('[topic_0]'));
  assert.ok(digest.compactPrompt.includes('Bug 0'));
  assert.ok(digest.compactPrompt.includes(oldest));
  assert.ok(digest.handoffDraft.layer2Summary.includes('topic_350'));
  const plan = await extractSmartCompactPlan(db, offline, { sessionUid });
  assert.equal(plan.theses.filter(t => t.sourceTopicId).length, 360);
  assert.equal(plan.chronicleSnapshot.pinnedRules.length, 360);
  assert.equal(plan.chronicleSnapshot.openDefects.length, 360);
  assert.equal(plan.chronicleSnapshot.nextSteps.length, 360);
  assert.ok(plan.subagentPrompt.includes(end));
  assert.ok(plan.compactPrompt.length <= 46_000);
  for (const result of [plan, digest]) {
    assert.ok(!JSON.stringify(result).includes(privateNote));
    assert.ok(result.compactPrompt.includes(oldest));
    assert.ok(result.handoffDraft.fullText.includes('Final detail 0'));
    assert.ok(result.handoffDraft.fullText.includes('Final detail 359'));
  }
  const edited = compileCompactInstructions(plan, {
    deletedIds: ['card_topic_6'],
    editedDetails: { card_topic_5: 'New requirement' },
  });
  assert.ok(edited.handoffDraft.fullText.includes('New requirement'));
  assert.doesNotMatch(edited.handoffDraft.fullText, /(?:Choice 6|Final detail [56]|Bug 6|Verify 6)\b/);
});

test('offline API exposes every keep, defect and brief topic for editing', async t => {
  const db = fixture(t, 200);
  db.exec(`UPDATE chronicle_topics SET pinned = 0, state = 'deferred_backlog', layer3_json = '{}'
    WHERE last_touched_turn < 100 AND scope_session_uid = ''`);
  const plan = await analyzeCompact(db, { chronicle: { provider: 'off' } }, { sessionUid, useAi: false });
  const topics = plan.theses.filter(t => t.sourceTopicId);
  assert.equal(topics.filter(t => t.recommendedMode === 'keep').length, 200);
  assert.equal(topics.filter(t => t.recommendedMode === 'brief').length, 100);
  assert.equal(new Set(topics.map(t => t.sourceTopicId)).size, 200);
  assert.ok(topics.some(t => t.title === oldest && t.recommendedMode === 'brief'));
  assert.ok(!JSON.stringify(plan).includes(privateNote));
});

test('smart compaction accepts all model theses and keeps the last item on approval', async t => {
  const db = fixture(t, 640);
  const theses = Array.from({ length: 37 }, (_, i) => ({
    id: 'part' + i, title: 'Result ' + i, detail: 'Complete decision ' + i, recommended_mode: 'keep', tag: 'decision',
  }));
  const plan = await extractSmartCompactPlan(db, cfg, mockOptions({ theses }));
  assert.ok(plan.usedLlm, plan.providerErrorDetail || plan.providerError);
  assert.equal(plan.theses.length, 37);
  assert.ok(plan.compactPrompt.includes('Complete decision 36'));
  assert.ok(plan.handoffDraft.fullText.includes('Complete decision 36'));
});

test('manual session sync reuses an old topic and applies every returned operation', async t => {
  const db = fixture(t, 640);
  db.exec("UPDATE chronicle_topics SET pinned = 0 WHERE scope_session_uid = ''");
  const ops = Array.from({ length: 37 }, (_, i) => ({
    action: 'upsert', topicId: 'topic_' + i, title: i ? 'Choice ' + i : oldest,
    state: 'foreground_active', kind: 'decision', layer2Summary: 'Revised decision ' + i,
  }));
  const result = await seedChronicleFromSession(db, cfg, { ...mockOptions({ ops }), interactive: true });
  assert.ok(result.ok, result.error);
  assert.equal(result.appliedCount, 37);
  assert.equal(db.prepare("SELECT layer2_summary FROM chronicle_topics WHERE topic_id = 'topic_36'").get().layer2_summary, 'Revised decision 36');
});
