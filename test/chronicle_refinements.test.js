import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { saveChronicleCard } from '../src/chronicle.js';
import { runAsyncCrystallizer } from '../src/providers.js';

const title = 'Audit retention window';
const priorDetail = 'Maintain a sealed local copy of every completed batch.';
const rationale = 'A release may need to be reconstructed without network access.';
const pending = ['Validate the checksum', 'Sign the offline copy', 'Store an encrypted copy'];
const subject = 'The staging cluster is now exempt on weekdays.';

function setup(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle, { provider: 'openrouter', twoPhase: true, decisionGate: false, autoEnrichMedia: false });
  upsertProject(db, { projectKey: 'project', label: 'Project' }, cfg);
  const card = saveChronicleCard(db, cfg, {
    action: 'upsert', projectKey: 'project', actor: 'user', title,
    kind: 'decision', moduleTag: 'audit', layer2Summary: priorDetail, fullText: priorDetail,
    rationale, nextSteps: pending, canonFacts: ['Keep the original certificate.'], skipAutoMirror: true,
  }).card;
  const { topicId } = card;
  const prompts = [];
  async function refine(patch, { late = false, fragment = subject } = {}) {
    const result = await runAsyncCrystallizer(db, cfg, {
      source: 'codex', projectKey: 'project', sessionUid: 'codex:thread', turnId: 'turn', turnIndex: 2,
      messages: [{ role: 'user', turnIndex: 1, text: 'Is there an exception for staging?' },
        { role: 'assistant', turnIndex: 2, phase: 'final_answer', text: fragment }],
      providersOverride: { openrouterApiKey: 'test-only', openrouterBaseUrl: 'https://example.invalid' },
      fetchImpl: async (_url, init) => {
        const [system, request] = JSON.parse(init.body).messages;
        prompts.push(request.content);
        const data = system.content.includes('Phase-1') ? { meaningful: true, thematic_blocks: [{
          topic_key: 'weekdays', module_tag: 'audit', target_topic_id: late ? '' : topicId, fragment,
        }] } : { title, module_tag: 'audit', fact_operations: [], ...patch };
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(data) } }] }));
      },
    });
    assert.ok(result.ok, result.reason);
    assert.equal(result.applied.length, 1);
    assert.equal(result.applied[0].topicId, topicId);
    const rows = db.prepare('SELECT * FROM chronicle_topics').all();
    assert.equal(rows.length, 1);
    return JSON.parse(rows[0].layer3_json);
  }
  return { refine, prompts };
}

test('an unrelated refinement preserves open actions and shows the packer why the decision was made', async t => {
  const { refine, prompts } = setup(t);
  const saved = await refine({ layer2_summary: subject, next_steps: [], rationale: '' });
  assert.ok(prompts[1].includes(rationale));
  for (const action of pending) assert.ok(prompts[1].includes(action));
  assert.equal(saved.rationale, rationale);
  assert.deepEqual(saved.nextSteps, pending);
});

test('only explicitly resolved actions retire, and existing work is not duplicated on update', async t => {
  const { refine } = setup(t);
  const saved = await refine({
    resolved_next_steps: [pending[1], 'Validate', 'Unrelated action'],
    next_steps: ['Verify cloud availability', pending[2], 'Verify cloud availability'],
  }, { fragment: 'We signed the offline copy. Also check cloud availability.' });
  assert.deepEqual(saved.nextSteps, [pending[0], pending[2], 'Verify cloud availability']);
});

test('a duplicate recognized only by its packed title keeps new evidence without replacing older prose', async t => {
  const { refine, prompts } = setup(t);
  const detail = subject + ' This excludes payroll jobs.';
  const reason = 'Staging has a separate retention schedule.';
  const saved = await refine({
    full_text: detail, layer2_summary: subject, rationale: reason,
    next_steps: ['Verify staging'], resolved_next_steps: [pending[0]],
  }, { late: true });
  assert.equal(prompts.length, 2);
  assert.ok(prompts[1].includes('NEW CARD'));
  assert.equal(saved.fullText, priorDetail);
  assert.equal(saved.rationale, rationale);
  assert.deepEqual(saved.nextSteps, [...pending, 'Verify staging']);
  const facts = saved.canonFacts.map(f => f.text);
  assert.ok(facts.includes('Keep the original certificate.'));
  assert.ok(facts.includes(detail) && facts.includes(reason));
  assert.equal(facts.filter(text => text.includes(subject)).length, 1);
});

test('a late duplicate still records the decomposed fragment when the fact list is empty', async t => {
  const { refine } = setup(t);
  const saved = await refine({}, { late: true });
  assert.ok(saved.canonFacts.some(f => f.text === subject));
});
