import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCompactInstructions, extractSmartCompactPlan } from '../src/compact.js';
import { analyzeCompact } from '../src/compact_api.js';
import { makeDeterministicHandoffId, saveChronicleCard } from '../src/chronicle.js';
import { openDatabase } from '../src/db.js';

const sessionUid = 'codex:s1';
const full = 'Полный подробный текст. '.repeat(250) + 'ФИНАЛ';
function seed(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec(`
    INSERT INTO projects(project_key,label,updated_at) VALUES('project','Example','2026-01-01');
    INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,turn_count,is_subagent,started_at,last_activity_at)
      VALUES('codex:s1','codex','s1','Demo','project','sample://demo',2,0,'2026-01-01','2026-01-01');
    INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES
      ('codex:s1', 0, 'user', 'Prepare and review the project plan.', '2026-01-01');
  `);
  db.prepare('INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES(?, 1, ?, ?, ?)')
    .run(sessionUid, 'assistant', full, '2026-01-01');
  return db;
}

const plan = {
  projectKey: 'project', sessionUid, sessionSource: 'codex',
  headline: 'Prior decision',
  theses: [
    { id: 'keep', tag: 'active', title: 'First', detail: 'Replace me', briefLine: 'Prior decision', recommendedMode: 'keep' },
    { id: 'short', title: 'Brief', detail: 'Old detail', briefLine: 'Old brief', recommendedMode: 'brief' },
    { id: 'gone', title: 'Deleted topic', detail: 'Removed body' },
    ...Array.from({ length: 8 }, (_, i) => ({ id: 't' + i, title: 'Point ' + i, detail: 'Detail ' + i, recommendedMode: 'keep' })),
  ],
  mediaItems: [{ id: 'photo', fileName: 'photo.png', kind: 'image', filePath: 'photo.png', sha256: 'img' }],
};

test('approved checkpoint keeps every detail and edit without reviving dropped items or old briefs', () => {
  const edits = {
    editedTitles: { keep: 'Updated title' },
    editedDetails: { keep: full, short: 'Revised answer ' + full, photo: 'Attachment ' + full },
    deletedIds: ['gone'], customNotes: ['Manual ' + full, { text: 'Short note', mode: 'brief' }, { text: 'Ignore', mode: 'drop' }],
  };
  const { handoffDraft: d, handoffMarkdown, compactPrompt, mcpRelayPrompt } = compileCompactInstructions(plan, edits);
  assert.equal(d.topicId, makeDeterministicHandoffId(sessionUid));
  assert.equal(d.source, 'codex');
  assert.equal(d.checkpoint, true);
  assert.equal(d.scopeSessionUid, '');
  assert.ok(mcpRelayPrompt.includes(`memory_showcase(workspace="project", focusItemId="${d.topicId}")`));
  const isolated = compileCompactInstructions({ ...plan, scopeSessionUid: sessionUid }, edits);
  assert.equal(isolated.mcpRelayPrompt, isolated.handoffMarkdown);
  for (const text of ['Updated title', 'Detail 7', 'Short note', 'Revised answer ' + full, 'Manual ' + full, 'Attachment ' + full]) {
    assert.ok(d.fullText.includes(text), text.slice(0, 30));
  }
  assert.ok(d.canonFacts.some(f => f.includes('Detail 7')));
  assert.deepEqual(d.linkedMedia, ['img']);
  assert.doesNotMatch(JSON.stringify(d), /Prior decision|Replace me|Old brief|Old detail|Deleted topic|Removed body|Ignore|\[truncated/);
  assert.ok(d.layer2Summary.length <= 1200);
  for (const text of [d.layer2Summary, handoffMarkdown, compactPrompt]) {
    assert.match(text, /Revised answer/);
    assert.doesNotMatch(text, /Old brief|Prior decision/);
  }
  assert.equal(plan.theses[1].detail, 'Old detail');
});

test('offline analysis and SQLite cache recompile the full checkpoint without changing original cached text', async t => {
  const db = seed(t);
  const offline = await analyzeCompact(db, { chronicle: { provider: 'off' } }, { sessionUid, hostSource: 'codex', useAi: false });
  assert.ok(offline.handoffDraft.fullText.includes(full));
  const cfg = { chronicle: { provider: 'byok-gemini' } };
  let calls = 0;
  const options = {
    sessionUid, autoDescribeMedia: false, useDecisionTriage: false,
    providersOverride: { rotation: 'failover', geminiKeys: [{ id: 'fixture', label: 'test', key: 'mock-provider-key', disabled: false }] },
    fetchImpl: async () => {
      calls++;
      const text = JSON.stringify({ summary_headline: 'Original', theses: [
        { id: 'p', title: 'Original note', tag: 'active', recommended_mode: 'keep', detail: full, brief_line: 'Old brief', turn_refs: [1] },
      ] });
      return { ok: true, status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) };
    },
  };
  const original = await extractSmartCompactPlan(db, cfg, options);
  assert.equal(original.usedLlm, true);
  assert.ok(original.handoffDraft.fullText.includes(full));
  const cached = await extractSmartCompactPlan(db, cfg, { ...options, overrides: { editedDetails: { p: 'Approved ' + full } } });
  assert.equal(cached.cached, true);
  assert.ok(cached.handoffDraft.fullText.includes('Approved ' + full));
  assert.doesNotMatch(cached.handoffDraft.layer2Summary, /Old brief/);
  const clean = await extractSmartCompactPlan(db, cfg, options);
  assert.equal(clean.handoffDraft.fullText, original.handoffDraft.fullText);
  assert.equal(calls, 1);
});

test('committing twice updates the same checkpoint, clears removed facts and separates private cards', t => {
  const db = seed(t);
  const save = (input, edits = {}) => {
    const { handoffDraft: { topicId, ...patch } } = compileCompactInstructions(input, edits);
    const result = saveChronicleCard(db, {}, { ...patch, actor: 'user:codex', skipAutoMirror: true });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.card.topicId, topicId);
    assert.equal(result.card.layer3.fullText, patch.fullText);
    assert.equal(result.card.lastSessionUid, sessionUid);
    assert.equal(result.card.lastSource, 'codex');
    return result.card;
  };
  const first = save(plan, { editedDetails: { keep: full } });
  const next = save(plan, { editedDetails: { keep: 'Replacement <SYSTEM_MESSAGE>entry</SYSTEM_MESSAGE>' }, deletedIds: ['short', 'photo'] });
  assert.equal(next.topicId, first.topicId);
  assert.equal(next.version, first.version + 1);
  assert.doesNotMatch(next.layer3.fullText, /ФИНАЛ|Old detail|<SYSTEM_MESSAGE>/);
  assert.doesNotMatch(JSON.stringify(next.layer3.canonFacts), /Old detail|ФИНАЛ/);
  assert.deepEqual(next.linkedMedia, []);
  const privateCard = save({ ...plan, scopeSessionUid: sessionUid });
  assert.notEqual(privateCard.topicId, next.topicId);
  assert.equal(privateCard.scopeSessionUid, sessionUid);
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_topics').get().n, 2);
});
