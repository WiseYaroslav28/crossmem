import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { buildChronicleShowcase, saveChronicleCard, listChronicleCardsByPlanes } from '../src/chronicle.js';
import { chronicleViewOptions } from '../src/chronicle_view.js';
import { processCompletedTurns, drainStops, enqueueStop, nextMessage } from '../src/chronicle_turns.js';
import { runAsyncCrystallizer } from '../src/providers.js';

function fixture(t, source = 'codex') {
  const locksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-write-'));
  const db = openDatabase(':memory:');
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle, { recordEnabled: true, provider: 'openrouter', decisionGate: false, autoEnrichMedia: false });
  t.after(() => { db.close(); fs.rmSync(locksDir, { recursive: true, force: true }); });
  const projectKey = 'workspace', sessionUid = source + ':thread';
  upsertProject(db, { projectKey, label: 'Workspace' }, cfg);
  db.prepare('INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,turn_count,is_subagent,started_at,last_activity_at) VALUES(?,?,?,?,?,?,3,0,?,?)')
    .run(sessionUid, source, 'thread', 'Example', projectKey, '', '2026-01-01', '2026-01-02');
  const turnId = source === 'codex' ? 'turn-1' : '';
  const add = (n, role, phase, text) => db.prepare('INSERT INTO messages(session_uid,turn_index,turn_id,role,phase,text) VALUES(?,?,?,?,?,?)')
    .run(sessionUid, n, turnId, role, phase, text);
  add(0, 'user', 'user', 'Please retain the example export.');
  add(1, 'assistant', 'commentary', 'About to inspect the file');
  if (turnId) db.prepare("INSERT INTO native_turns VALUES(?,?,0,'started')").run(sessionUid, turnId);
  const finish = () => {
    add(2, 'assistant', 'final_answer', 'Export is retained in the example.');
    db.exec("UPDATE native_turns SET state='completed'");
  };
  const opts = { sessionUid, source, projectKey, locksDir, origin: 'stop', stopTurnId: turnId };
  const view = (extra = {}) => listChronicleCardsByPlanes(db, { cfg, projectKey, hostSource: source, sessionUid,
    ...chronicleViewOptions({ viewScope: 'all', ...extra }) });
  return { db, cfg, opts, add, finish, view };
}

function disputed(t, source) {
  const { db, cfg, opts, finish, view } = fixture(t, source);
  cfg.chronicle.packConcurrency = 2;
  const input = 'Archive receipts after 17 days. Export the report locally.';
  db.prepare("UPDATE messages SET text=? WHERE turn_index=0").run(input);
  finish();
  let duration = 99, active = 0, peak = 0;
  const requests = [];
  const fetchImpl = async (_, init) => {
    const [{ content: system }, { content: prompt }] = JSON.parse(init.body).messages;
    const route = system.includes('Phase-1') ? 'decompose' : prompt.includes('Review only this unresolved topic')
      ? 'review' : prompt.includes('Extracted fragment:\nReport export') ? 'report' : 'archive';
    requests.push(route);
    const out = route === 'decompose' ? { meaningful: true, thematic_blocks: [
      { topic_key: 'reports', fragment: 'Report export', source_messages: [{ index: 0, quote: 'Export the report locally.' }] },
      { topic_key: 'receipts', fragment: 'Receipt archiving', source_messages: [{ index: 0, quote: 'Archive receipts after 17 days.' }] },
    ] } : { title: route === 'report' ? 'Report export' : 'Receipt archiving',
      full_text: route === 'report' ? 'Export the report locally.' : 'Archive receipts after ' + duration + ' days.' };
    if (route !== 'decompose') {
      active++;
      peak = Math.max(active, peak);
      await new Promise(resolve => setTimeout(resolve, route === 'report' ? 12 : 1));
      active--;
    }
    return Response.json({ choices: [{ message: { content: JSON.stringify(out) } }] });
  };
  const analyze = (db, cfg, params) => runAsyncCrystallizer(db, cfg, {
    ...params, fetchImpl, providersOverride: { openrouterApiKey: 'test', openrouterBaseUrl: 'https://example.invalid' },
  });
  const run = extra => processCompletedTurns(db, cfg, { ...opts, analyze, ...extra });
  const cards = () => db.prepare('SELECT topic_id,version,title,layer3_json,source_anchors_json FROM chronicle_topics ORDER BY rowid').all();
  const receipt = () => db.prepare('SELECT * FROM chronicle_jobs').get();
  const due = () => db.exec('UPDATE chronicle_jobs SET retry_at=0 WHERE retry_at>0');
  return { db, view, cards, receipt, run, due, requests, correct: () => { duration = 17; }, peak: () => peak };
}

for (const source of ['agy','codex','opencode']) {
  test(source + ' commits independently grounded topics and durably retries only the rejected topic', async t => {
    const { db, view, cards, receipt, run, due, requests, correct, peak } = disputed(t, source);
    const first = await run();
    assert.equal(first.reason, 'unsupported_card_claim', JSON.stringify(first));
    assert.equal(first.partial, true);
    assert.equal(first.appliedCount, 1);
    assert.equal(peak(), 2);
    const before = cards();
    assert.equal(before.length, 1);
    assert.equal(before[0].title, 'Report export');
    assert.equal(receipt().status, 'failed');
    assert.ok(receipt().retry_at > Date.now());
    assert.equal(JSON.parse(receipt().repair_json).length, 1);
    assert.doesNotMatch(JSON.stringify(receipt()), /archive|receipt|report|99 days|17 days/i);
    assert.equal(view().lastProcessing.canRetry, true);
    assert.equal(view().lastProcessing.created, 1);
    await run();
    assert.deepEqual(requests, ['decompose', 'report', 'archive']);
    correct();
    due();
    const result = await run({ origin: 'recovery' });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.appliedCount, 1);
    assert.deepEqual(requests, ['decompose', 'report', 'archive', 'review']);
    assert.equal(cards().length, 2);
    assert.deepEqual(cards()[0], before[0]);
    assert.match(cards()[1].layer3_json, /17 days/);
    assert.doesNotMatch(cards()[1].layer3_json, /99 days|unresolved topic/);
    assert.deepEqual(JSON.parse(cards()[1].source_anchors_json)[0].ranges, [{ start: 0, end: 31 }]);
    assert.equal(receipt().status, 'ok');
    assert.equal(receipt().repair_json, '[]');
    assert.equal(view().lastProcessing.created, 2);
    assert.equal(db.prepare('SELECT count(*) AS n FROM chronicle_revisions').get().n, 2);
  });
}

test('disputed evidence has bounded unattended retries and remains recoverable by explicit turn id', async t => {
  const { run, due, receipt, cards, requests, correct } = disputed(t, 'codex');
  await run();
  due();
  await run({ origin: 'recovery' });
  assert.equal(receipt().retry_at, -1);
  assert.equal(receipt().attempts, 2);
  assert.equal(cards().length, 1);
  const turnId = receipt().turn_id;
  await run({ origin: 'recovery' });
  await run({ origin: 'watcher' });
  assert.equal(requests.length, 4);
  correct();
  const recovered = await run({ origin: 'manual', retryTurnId: turnId });
  assert.equal(recovered.ok, true);
  assert.equal(requests.length, 5);
  assert.equal(requests.at(-1), 'review');
  assert.equal(cards().length, 2);
  assert.equal(cards()[0].version, 1);
});

test('disputed topic recovery never reuses stale offsets after the chat has changed', async t => {
  const { db, run, due, cards, requests, receipt } = disputed(t, 'codex');
  await run();
  const before = cards();
  db.exec("UPDATE messages SET text='Changed message' WHERE turn_index=0");
  due();
  await run({ origin: 'recovery' });
  assert.equal(receipt().reason, 'source_changed');
  assert.equal(requests.length, 3);
  assert.deepEqual(cards(), before);
});

test('an invalid automatic fact address rejects the entire patch, including mixed MERGE and DELETE targets', t => {
  const { db, cfg, opts } = fixture(t);
  const save = payload => saveChronicleCard(db, cfg, {
    workspace: opts.projectKey, source: opts.source, sessionUid: opts.sessionUid,
    actor: 'crystallizer:test', skipAutoMirror: true, ...payload,
  });
  const { topicId } = save({ title: 'Export', canonFacts: ['Local storage', 'Daily snapshot'] }).card;
  const snapshot = () => db.prepare('SELECT * FROM chronicle_topics WHERE topic_id=?').get(topicId);
  const original = snapshot();
  for (const op of [
    { op: 'UPDATE', targetId: 'F999', text: 'New storage' },
    { action: 'MODIFY_FACT', targetId: 0, new_text: 'Invalid' },
    { op: 'DELETE', targetFactIds: ['F2', 'F999'] },
    { op: 'MERGE', targetIds: ['F2', 'F999'], text: 'Mixed targets' },
    { op: 'SUPERSEDE', target_fact_ids: ['F999'] },
    { op: 'SUPERSEDE_FACT', targetId: 'F3', text: 'Just added by this patch' },
    { op: 'REMOVE', targetId: '[Ф1]' },
  ]) {
    const patch = save({ topicId, layer2Summary: 'Do not publish', factOperations: [
      { op: 'ADD', text: 'New note' }, { op: 'DELETE', targetId: 'F1' }, op,
    ] });
    assert.equal(patch.ok, false);
    assert.equal(patch.reason, 'invalid_fact_target');
    assert.deepEqual(snapshot(), original);
  }
  const valid = save({ topicId, factOperations: [
    { action: 'MODIFY_FACT', targetFactIds: ['[Ф1]'], new_text: 'Local only' },
    { op: 'MERGE', targetIds: [1, 'f2'], fact_text_ru: 'Daily local snapshot' },
  ] });
  assert.deepEqual(valid.card.layer3.canonFacts.map(f => f.text), ['Daily local snapshot']);
});

for (const source of ['agy', 'codex', 'opencode']) {
  test(source + ' invalid fact target rolls back earlier writes and leaves a retryable receipt', async t => {
    const { db, cfg, opts, finish } = fixture(t, source);
    finish();
    const { topicId } = saveChronicleCard(db, cfg, {
      workspace: opts.projectKey, source, sessionUid: opts.sessionUid, actor: 'crystallizer:test',
      title: 'Export', canonFacts: ['Export is disabled'], skipAutoMirror: true,
    }).card;
    let target = 'F999';
    const analyze = (db, cfg, params) => runAsyncCrystallizer(db, cfg, { ...params,
      providersOverride: { openrouterApiKey: 'test-key', openrouterBaseUrl: 'https://example.invalid' },
      fetchImpl: async (_url, init) => {
        const [{content: system}, {content: prompt}] = JSON.parse(init.body).messages;
        const value = system.includes('Phase-1')
          ? { meaningful: true, thematic_blocks: [
            { topic_key: 'retention', module_tag: 'retention', fragment: 'Keep daily backups' },
            { topic_key: 'export', target_topic_id: topicId, module_tag: 'export', fragment: 'Enable the example export' },
          ] }
          : prompt.includes('Keep daily backups')
            ? { title: 'Retention', fact_operations: [{ op: 'ADD', text: 'Keep daily backups' }] }
            : { title: 'Export', fact_operations: [{ op: 'UPDATE', target_fact_ids: [target], text: 'Export is enabled' }] };
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
      } });
    const run = more => processCompletedTurns(db, cfg, { ...opts, analyze, ...more });
    const failed = await run();
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, 'invalid_fact_target');
    const job = db.prepare('SELECT * FROM chronicle_jobs').get();
    assert.equal(job.reason, failed.reason);
    assert.equal(job.status, 'failed');
    assert.ok(job.retry_at > 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chronicle_topics').get().n, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chronicle_revisions').get().n, 1);
    target = 'F1';
    const retried = await run({ origin: 'manual', retryTurnId: job.turn_id });
    assert.equal(retried.appliedCount, 2);
    const row = db.prepare('SELECT version, layer3_json FROM chronicle_topics WHERE topic_id=?').get(topicId);
    assert.equal(row.version, 2);
    assert.deepEqual(JSON.parse(row.layer3_json).canonFacts.map(f => f.text), ['Export is enabled']);
    assert.equal(db.prepare('SELECT status FROM chronicle_jobs').get().status, 'ok');
  });
}

for (const source of ['codex','claude','agy','opencode','kiro']) {
  test(source + ' completed turn → themed source → UI receipt and no source markers in prompt', async t => {
    const { db, cfg, opts, view, finish } = fixture(t, source);
    let calls = 0;
    const analyze = (db, cfg, params) => runAsyncCrystallizer(db, cfg, { ...params,
      providersOverride: { openrouterApiKey: 'test-key', openrouterBaseUrl: 'https://example.invalid' },
      fetchImpl: async (_url, init) => {
        calls++;
        const [{content: system}] = JSON.parse(init.body).messages;
        const value = system.includes('Phase-1')
          ? { meaningful: true, thematic_blocks: [{ fragment: 'Retain example export', topic_key: 'export', module_tag: 'data',
            source_messages: [{ index: 0, quote: 'retain the example export' }] }] }
          : { title: 'Export decision', layer2_summary: 'Keep export [M0]', fact_operations: [{ op: 'ADD', text: 'Export stays available [шаг #6]' }] };
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
      } });
    const run = more => processCompletedTurns(db, cfg, { ...opts, analyze, ...more });
    assert.equal((await run({ origin: 'watcher' })).reason, 'awaiting_final');
    assert.equal(calls, 0);
    finish();
    const result = await run();
    assert.equal(result.ok, true, result.reason);
    assert.equal(result.appliedCount, 1);
    const cardId = result.applied[0].topicId;
    const page = view({ cardId });
    assert.equal(page.sourceExcerpt, undefined);
    assert.equal(page.lastProcessing.created, 1);
    assert.equal(page.lastProcessing.facts, 1);
    assert.equal(page.lastProcessing.changes[0].topicId, cardId);
    assert.equal(page.selectedCard.sourceAnchors[0].precision, 'message');
    const detail = view({ cardId, sourceAnchorIndex: 0 });
    assert.equal(detail.sourceExcerpt.messages[0].text, 'Please retain the example export.');
    assert.equal(detail.sourceExcerpt.messages[1].phase, 'commentary');
    const [{ start, end }] = detail.selectedCard.sourceAnchors[0].ranges;
    assert.equal(detail.sourceExcerpt.messages[0].text.slice(start,end), 'retain the example export');
    const rendered = buildChronicleShowcase(db, cfg, { sessionUid: opts.sessionUid, hostSource: source, workspace: 'workspace' }).rendered;
    assert.match(rendered, /Export decision/);
    assert.doesNotMatch(rendered, /turn-1|:thread|\[M0\]|шаг #|Please retain|startHash/);
    assert.equal((await run({ origin: 'manual' })).reason, 'already_processed');
    assert.equal(calls, 2);
    assert.equal(view({ cardId, sourceAnchorIndex: 1 }).sourceExcerpt, null);
    db.exec("UPDATE messages SET text='This is a different record' WHERE turn_index=0");
    assert.equal(view({ cardId, sourceAnchorIndex: 0 }).sourceExcerpt, null);
  });
}

test('a legacy raw Codex cursor cannot hide a new native Stop or replay unrelated exchanges', async t => {
  for (const cursor of [1, 807]) {
    const { db, cfg, opts, finish } = fixture(t);
    finish();
    fs.writeFileSync(path.join(opts.locksDir, 'chronicle-watcher.json'), JSON.stringify({ [opts.sessionUid]: cursor }));
    db.exec(`INSERT INTO native_turns VALUES('codex:thread','turn-2',3,'completed');
      INSERT INTO messages(session_uid,turn_index,turn_id,role,phase,text) VALUES
      ('codex:thread',3,'turn-2','user','','new prompt'), ('codex:thread',4,'turn-2','assistant','final_answer','new reply');
      UPDATE sessions SET turn_count=5`);
    const calls = [];
    await processCompletedTurns(db, cfg, { ...opts, stopTurnId: 'turn-2', analyze(_db, _cfg, input) {
      calls.push(input.turnId);
      return { ok: true, applied: [] };
    } });
    assert.deepEqual(calls, ['turn-2']);
    assert.equal(nextMessage(db, opts.locksDir, opts.sessionUid, opts.projectKey), 5);
  }
});

test('failed processing keeps the cursor; the next attempt commits once even with concurrent delivery', async t => {
  const { db, cfg, opts, finish, view } = fixture(t);
  finish();
  let runs = 0;
  const analyze = async (_db, _cfg, p) => {
    runs++;
    if (runs === 1) return { ok: false, reason: 'provider_error' };
    const other = await processCompletedTurns(db, cfg, { ...opts, origin: 'watcher', analyze });
    assert.equal(other.reason, 'session_locked');
    const ok = { ok: true, applied: [] };
    p.onCommit(ok);
    return ok;
  };
  const cursor = () => nextMessage(db, opts.locksDir, opts.sessionUid, opts.projectKey);
  assert.equal((await processCompletedTurns(db, cfg, { ...opts, analyze })).ok, false);
  assert.equal(view().lastProcessing.status, 'failed');
  assert.equal(cursor(), 0);
  enqueueStop(db, opts.sessionUid, opts.source, opts.stopTurnId);
  enqueueStop(db, opts.sessionUid, opts.source, opts.stopTurnId);
  const drained = await drainStops(db, cfg, { ...opts, analyze, sleep: async () => {}, index: () => {} });
  assert.ok(drained.ok);
  assert.equal(view().lastProcessing.status, 'skipped');
  assert.equal(cursor(), 3);
  assert.equal(db.prepare('SELECT count(*) AS n FROM chronicle_stop_queue').get().n, 0);
  assert.equal(db.prepare('SELECT attempts FROM chronicle_jobs').get().attempts, 2);
  assert.equal(runs, 2);
});

test('crash recovery and a late Stop do not strand the next completed turn', async t => {
  const { db, cfg, opts, finish, view } = fixture(t);
  finish();
  db.exec("INSERT INTO chronicle_jobs(session_uid,project_key,turn_id,turn_from,turn_to,ts,status,owner) VALUES('codex:thread','workspace','turn-1',0,2,1,'running','dead')");
  // A missing row is not evidence of cancellation — it might be a late flush.
  db.exec("INSERT INTO native_turns VALUES('codex:thread','aborted',3,'aborted')");
  db.exec("INSERT INTO native_turns VALUES('codex:thread','turn-2',3,'completed')");
  db.exec("INSERT INTO messages(session_uid,turn_index,turn_id,role,text,phase) VALUES('codex:thread',3,'turn-2','user','Next task','user'),('codex:thread',4,'turn-2','assistant','Second answer','final_answer')");
  const seen = [];
  const analyze = async (_db, _cfg, p) => {
    seen.push(p.turnId);
    const answer = { ok:true, applied:[] };
    p.onCommit(answer);
    return answer;
  };
  enqueueStop(db, opts.sessionUid, opts.source, 'aborted');
  enqueueStop(db, opts.sessionUid, opts.source, 'turn-2');
  await drainStops(db, cfg, { ...opts, analyze, sleep: async () => {}, index: () => {} });
  assert.deepEqual(seen, ['turn-1','turn-2']);
  assert.equal(view().lastProcessing.status, 'skipped');
  assert.equal(db.prepare('SELECT count(*) AS n FROM chronicle_stop_queue').get().n, 0);
  assert.equal(nextMessage(db, opts.locksDir, opts.sessionUid, opts.projectKey), 5);
});

test('source paging stays inside stored bounds and refuses another project or private source', t => {
  const { db, cfg, opts, view, add } = fixture(t);
  const { projectKey, sessionUid, source } = opts;
  for (let i=2; i<=30; i++) add(i, 'assistant', 'commentary', 'Example ' + i);
  const card = saveChronicleCard(db, cfg, { projectKey, sessionUid, source, kind: 'topic', title: 'Paging', actor:'user',
    sourceAnchors: [{ sessionUid, source, turnId: 'turn-1', precision: 'turn', turnFrom: 1, turnTo: 25 }] }).card;
  const read = offset => view({ cardId: card.topicId, sourceAnchorIndex: 0, sourceOffset: offset }).sourceExcerpt;
  assert.equal(read(0).nextOffset, 12);
  assert.equal(read(12).messages[0].turnIndex, 12);
  assert.equal(read(24).nextOffset, null);
  assert.equal(read(24).messages.at(-1).turnIndex, 26);
  assert.equal(read(28), null);
  cfg.chronicle.sessionScopes = { [sessionUid]: 'chat' };
  const other = listChronicleCardsByPlanes(db, { cfg, projectKey, sessionUid: 'codex:another', hostSource: source,
    viewScope:'all', cardId:card.topicId, sourceAnchorIndex:0 });
  assert.equal(other.sourceExcerpt, null);
  assert.equal(other.lastProcessing, null);
  upsertProject(db, { projectKey: 'different', label: 'Different' }, cfg);
  db.exec("UPDATE sessions SET project_key='different'");
  assert.equal(read(0), null);
});
