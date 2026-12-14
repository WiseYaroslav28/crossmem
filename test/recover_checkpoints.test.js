import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compileCompactInstructions } from '../src/compact.js';
import { redactText } from '../src/redactor.js';
import { reconstruct, saveReport } from '../scripts/recover-checkpoints.mjs';

function integer(n) {
  const bytes = [];
  while (n >= 128) { bytes.push(128 + n % 128); n = Math.floor(n / 128); }
  return Buffer.from([...bytes, n]);
}
function field(id, value) {
  if (typeof value === 'number') return Buffer.concat([integer(id * 8), integer(value)]);
  const bytes = Buffer.from(value);
  return Buffer.concat([integer(id * 8 + 2), integer(bytes.length), bytes]);
}

function fixture(t, { other = false, ref = 1, age = 0, corrupt = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-recover-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => { db.close(); fs.rmSync(root, { force: true, recursive: true }); });
  const sessionUid = 'codex:' + randomUUID(), id = 'HND-1010ABCD';
  const opts = { db, workersDir: root, ids: [id], sessionUid };
  const projectKey = 'project', headline = 'Sample';
  const theses = [
    { id: 't1', title: 'First', tag: 'active', detail: 'Lots of detail. '.repeat(220) + 'END.', brief_line: 'A',
      recommended_mode: 'keep', turn_refs: [0] },
    { id: 't2', title: '<script>fake()</script>', tag: 'todo', detail: 'HIDE_BRIEF_DETAIL', brief_line: 'B sk-' + 'x'.repeat(32),
      recommended_mode: 'brief', turn_refs: [ref] },
    { id: 't3', title: 'HIDE_DROPPED', tag: 'rule', detail: 'HIDE_DROPPED_BODY', brief_line: 'HIDE_DROPPED_LINE',
      recommended_mode: 'drop', turn_refs: [2] },
  ];
  const plan = { sessionUid, sessionSource: 'codex', projectLabel: 'Fixture', projectKey, headline,
    chronicleSnapshot: { linkedFiles: ['src/example.js'] },
    theses: theses.map(th => ({ ...th, recommendedMode: th.recommended_mode, briefLine: th.brief_line, turnRefs: th.turn_refs })) };
  const summary = redactText(compileCompactInstructions(plan).handoffMarkdown.slice(0, 3200), { maxLen: 1200 });
  db.exec(`CREATE TABLE sessions(session_uid, project_key, source);
    CREATE TABLE chronicle_topics(topic_id, project_key, title, kind, version, layer2_summary, layer3_json,
      source_anchors_json, created_at, updated_at, last_session_uid, last_source, scope_session_uid);
    CREATE TABLE messages(session_uid, turn_index, role, text);`);
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sessionUid, projectKey, 'codex');
  const now = Date.now(), iso = new Date(now).toISOString();
  db.prepare(`INSERT INTO chronicle_topics VALUES (?, ?, ?, 'handoff', 1, ?, '{}', '[]', ?, ?, '', '', '')`)
    .run(id, projectKey, 'Checkpoint: ' + headline, summary, iso, iso);
  db.prepare("INSERT INTO messages VALUES (?, 0, 'user', 'First request'), (?, 1, 'assistant', 'Private chat text')")
    .run(sessionUid, sessionUid);
  const sid = other ? 'codex:' + randomUUID() : sessionUid;
  const prompt = `[CROSSMEM_INTERNAL]
Session: [codex] (${sid}, branch: -)
Active context window: 2 turns (#0..#1, no prior compaction)
[#0 user] First request
[#1 assistant] Private chat text`;
  const raw = JSON.stringify({ summary_headline: headline, theses });
  const file = path.join(root, randomUUID() + '.db');
  const worker = new DatabaseSync(file);
  worker.exec('CREATE TABLE steps(idx,step_type,step_format,step_payload)');
  worker.prepare('INSERT INTO steps VALUES (0,14,0,?), (1,15,0,?)').run(
    field(19, field(2, prompt)), Buffer.concat([
      field(5, field(1, field(1, Math.floor(now / 1000) - age))),
      field(20, Buffer.concat([field(1, raw), field(8, corrupt ? '{}' : raw)])),
    ]));
  worker.close();
  return { opts, file, out: path.join(root, 'out') };
}

test('preview is read-only, private report is idempotent and never includes excluded topics or raw messages', t => {
  const { opts, out } = fixture(t);
  opts.db.exec('PRAGMA query_only=1');
  const reports = reconstruct(opts);
  assert.equal(reports[0].stats.references, 2);
  assert.equal(reports[0].stats.topics, 2);
  assert.equal(reports[0].stats.matched, 1200);
  assert.equal(fs.existsSync(out), false);
  const file = saveReport(out, opts.sessionUid, reports);
  assert.equal(saveReport(out, opts.sessionUid, reports), file);
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /END\./);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /\[REDACTED:OPENAI_KEY\]/);
  assert.match(html, /#1/);
  assert.doesNotMatch(html, /HIDE_|Private chat text|<script>|sk-xxxxxxxx/);
  fs.writeFileSync(file, 'changed');
  assert.throws(() => saveReport(out, opts.sessionUid, reports));
  assert.equal(fs.readFileSync(file, 'utf8'), 'changed');
  assert.deepEqual(fs.readdirSync(out), [path.basename(file)]);
});

test('reject different session, invalid reference, stale output or conflicting protobuf fields', t => {
  for (const option of [{ other: true }, { ref: 3 }, { age: 400 }, { corrupt: true }]) {
    const { opts } = fixture(t, option);
    assert.throws(() => reconstruct(opts));
  }
});

test('reject wrong project, ordinary L2, edited card, mismatched text or source and ambiguous worker jobs', t => {
  for (const sql of [
    "UPDATE sessions SET project_key='different'",
    "UPDATE chronicle_topics SET kind='topic'",
    "UPDATE chronicle_topics SET layer3_json='{\"fullText\":\"authoritative\"}'",
    'UPDATE chronicle_topics SET version=2',
    "UPDATE chronicle_topics SET layer2_summary=replace(layer2_summary, 'Lots', 'Lost')",
    "UPDATE messages SET role='assistant' WHERE turn_index=0",
    "UPDATE messages SET text='Unrelated text' WHERE turn_index=1",
  ]) {
    const { opts } = fixture(t);
    opts.db.exec(sql);
    assert.throws(() => reconstruct(opts), sql);
  }
  const { opts, file } = fixture(t);
  fs.copyFileSync(file, path.join(opts.workersDir, randomUUID() + '.db'));
  assert.throws(() => reconstruct(opts));
});
