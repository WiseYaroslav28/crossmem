import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { inspectSessionHookSnapshot } from '../src/setup.js';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-evidence-'));
  const sessionUid = 'codex:example', projectKey = 'project';
  const cfg = { customPaths: { codexHome: home } };
  const receiptPath = path.join(home, 'hook-last-context.json');
  const file = path.join(home, 'sessions', 'rollout-2026-example.jsonl');
  fs.mkdirSync(path.dirname(file));
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE sessions(session_uid,source,project_key,file_path)');
  db.prepare("INSERT INTO sessions VALUES(?,'codex',?,?)").run(sessionUid, projectKey, file);
  t.after(() => {
    db.close();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  });
  const ts = Date.now() - 5000;
  const rendered = '# CrossMem\n' + 'Карточка 🧪 контекста. '.repeat(120) + '\nFinal note.';
  const hit = { ts, sessionUid, projectKey, event: 'UserPromptSubmit', turnId: 'turn1', rendered, approxTokens: 500,
    contentSha256: createHash('sha256').update(rendered).digest('hex'), durationMs: 99, packageKind: 'delta' };
  const save = edits => fs.writeFileSync(receiptPath, JSON.stringify({ [sessionUid]: { ...hit, ...edits } }));
  save({});
  const inspect = (id = sessionUid, pk = projectKey) => inspectSessionHookSnapshot(home, id, pk, 'codex', db, cfg);
  const proof = async () => (await inspect()).hostEvidence;
  const task = turn_id => ({ type: 'event_msg', payload: { type: 'task_started', turn_id } });
  const msg = (text = rendered) => ({ type: 'response_item', timestamp: new Date(ts + 40).toISOString(), payload: {
    type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'unrelated' }, { type: 'input_text', text }],
    internal_chat_message_metadata_passthrough: { turn_id: 'turn1', content_item_kinds: ['other', 'hooks.additional_context'],
      content_item_metadata: [null, { provenance: { type: 'harness', hook: true } }] },
  } });
  const write = (...rows) => fs.writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n') + '\n{');
  return { proof, inspect, save, task, msg, file, home, db, ts, write, rendered };
}

test('preview verifies the exact developer item and distinguishes previous and current turns', async t => {
  const { inspect, proof, msg, task, write, ts, save, file, home } = fixture(t);
  assert.equal((await proof()).status, 'unverified');
  write(task('turn1'), msg());
  const result = await inspect();
  assert.equal(result.durationMs, 99);
  assert.equal(result.packageKind, 'delta');
  assert.deepEqual(result.hostEvidence, { status: 'matched', recordedAt: ts + 40, currentTurn: true });
  assert.equal(await inspect('codex:other'), null);
  assert.equal(await inspect('codex:example', 'another-project'), null);
  write(task('turn1'), msg(), task('turn2'));
  assert.equal((await proof()).currentTurn, false);
  const native = new DatabaseSync(path.join(home, 'state_5.sqlite'));
  native.exec('CREATE TABLE threads(id, rollout_path, model)');
  native.prepare("INSERT INTO threads VALUES('example', ?, 'test')").run(file);
  native.close();
  save({ event: 'SessionStart', turnId: undefined });
  assert.equal((await proof()).status, 'matched');
  save({ event: 'SessionStart', turnId: undefined, ts: ts - 61000 });
  assert.equal((await proof()).status, 'unverified');
});

test('text alone, another turn, changed output or an unrelated file cannot prove delivery', async t => {
  const { proof, task, msg, write, rendered, save, home, db, file } = fixture(t);
  for (const change of [
    p => { p.role = 'user'; },
    p => { p.internal_chat_message_metadata_passthrough.turn_id = 'turn0'; },
    p => { p.internal_chat_message_metadata_passthrough.content_item_kinds.reverse(); },
    p => { p.internal_chat_message_metadata_passthrough.content_item_metadata[1].provenance.hook = false; },
    p => { p.content[1].text += '\nprivate suffix'; },
  ]) {
    const item = msg();
    change(item.payload);
    write(task('turn1'), item);
    assert.deepEqual(await proof(), { status: 'unverified', currentTurn: null });
  }
  write(task('turn1'), msg());
  save({ rendered: rendered + 'tampered' });
  assert.equal((await proof()).status, 'unverified');
  save({});
  for (const wrong of [path.join(home, 'rollout-example.jsonl'), path.join(home, 'sessions', 'rollout-another.jsonl')]) {
    fs.copyFileSync(file, wrong);
    db.prepare('UPDATE sessions SET file_path=?').run(wrong);
    assert.equal((await proof()).status, 'unverified');
  }
});

test('preview recognizes only matching shortened head and tail and never echoes a saved path', async t => {
  const { proof, task, msg, write, rendered } = fixture(t);
  const head = rendered.slice(0, 108), tail = rendered.slice(-79);
  const shortened = head + '…357 tokens truncated…' + tail;
  const wrap = text => 'Warning: truncated output (original token count: 440)\nTotal output lines: 3\n\n' +
    text + '\n\nFull hook output saved to: /private/path';
  write(task('turn1'), msg(wrap(shortened)));
  const actual = await proof();
  assert.equal(actual.status, 'partial');
  assert.equal(actual.previewText, shortened);
  assert.doesNotMatch(JSON.stringify(actual), /private|unrelated/);
  write(task('turn1'), msg(wrap(shortened + 'extra')));
  assert.equal((await proof()).status, 'unverified');
});
