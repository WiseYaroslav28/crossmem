import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createSidecarHandlers } from '../src/agy_sidecar.js';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';
import { DEFAULT_CONFIG, saveProviders } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { scanProjectHistoryForSync } from '../src/history_sync.js';

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sync-review-'));
  const previous = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = tmp;
  const db = openDatabase(':memory:');
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle, {
    provider: 'openai-compat', backgroundModel: 'offline-fixture',
    sessionScopes: { 'codex:secret': 'chat' },
    projectPolicies: { demo: { disabledSources: ['claude'] } },
  });
  saveProviders({ openaiBaseUrl: 'http://127.0.0.1:0/v1', openaiApiKey: 'fixture-only' });
  const bridge = createCrossmemHostBridge({ db, config: cfg, hostSource: 'codex' });
  const sidecar = createSidecarHandlers({ db, config: cfg });
  t.after(() => {
    bridge.close();
    db.close();
    if (previous == null) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = previous;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('demo','Project','2026-01-01'),('other','Elsewhere','2026-01-01')");
  for (const uid of ['codex:main', 'codex:secret', 'agy:main', 'claude:disabled', 'codex:helper', 'codex:other']) {
    const [source, native] = uid.split(':');
    db.prepare(`INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,
      turn_count,is_subagent,started_at,last_activity_at) VALUES(?,?,?,?,?,?,1,?,'2026-01-01','2026-01-02')`)
      .run(uid, source, native, native, native === 'other' ? 'other' : 'demo', uid, Number(native === 'helper'));
    db.prepare("INSERT INTO messages(session_uid,turn_index,role,text,created_at) VALUES(?,1,'user',?,'2026-01-01')")
      .run(uid, 'Include the complete instructions for ' + uid + ' and the final decision.');
  }
  const call = (op, data = {}, notify) => bridge.handle('historySync', {
    op, sessionUid: 'codex:main', projectKey: 'demo', ...data,
  }, notify);
  return { cfg, db, bridge, sidecar, call };
}

function reply(topics) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ topics }) } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('Local history estimate filters private chats, media, disabled sources, subagents and other projects', async t => {
  const { cfg, db, sidecar, call } = fixture(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('scan must stay offline'); });
  db.prepare(`INSERT INTO media_index(sha256,kind,file_name,file_path,project_key,source_anchors_json,updated_at)
    VALUES('secret','image','secret.png','','demo',?,'2026-01-02')`).run(JSON.stringify([{ sessionUid: 'codex:secret' }]));
  const scan = await call('scan', { includeChunks: true, policy: { allSourcesEnabled: true } });
  assert.equal(scan.ok, true);
  assert.equal(scan.scope, 'project');
  assert.deepEqual(scan.bySource, { codex: 1, agy: 1 });
  assert.equal(scan.mediaTotal, 0);
  assert.equal(scan.providerReady, true);
  assert.equal(scan.model, 'offline-fixture');
  assert.equal('chunks' in scan, false);
  const text = scanProjectHistoryForSync(db, cfg, {
    projectKey: 'demo', sessionUid: 'codex:main', includeChunks: true,
  }).chunks.map(c => c.text).join('');
  assert.match(text, /codex:main/);
  assert.doesNotMatch(text, /secret|disabled|helper|codex:other/);
  const privateScan = await call('scan', { sessionUid: 'codex:secret' });
  assert.equal(privateScan.scope, 'chat');
  assert.equal(privateScan.sessionCount, 1);
  assert.equal(privateScan.mediaTotal, 1);
  assert.equal((await sidecar.historySync({ op: 'scan', sessionUid: 'agy:main', projectKey: 'demo' })).sessionCount, 2);
  assert.equal((await call('scan', { sessionUid: 'codex:other' })).ok, false);
  assert.equal((await call('scan', { sessionUid: 'agy:main' })).ok, false);
  assert.equal((await call('start', { model: 'changed' })).ok, false);
  assert.equal((await call('start', { mode: 'rebuild' })).ok, false);
  assert.equal(fetch.mock.callCount(), 0);
});

test('History review keeps full draft text, emits completion and applies one reviewed merge only', async t => {
  const { db, call, bridge } = fixture(t);
  const original = await bridge.handle('saveCard', { projectKey: 'other', title: 'Keep original', source: 'codex' });
  const title = 'Two different topics with a common opening spanning more than sixty characters ';
  const summary = 'First decision. '.repeat(85) + 'Last detail.';
  const facts = Array.from({ length: 17 }, (_, n) => 'A shared factual statement. '.repeat(15) + n);
  const goal = 'Project requirements. '.repeat(20) + 'End.';
  const fetch = t.mock.method(globalThis, 'fetch', async (_, init) => {
    assert.match(init.body, /codex:main/);
    assert.doesNotMatch(init.body, /codex:secret|claude:disabled|codex:other|codex:helper/);
    return reply([
      { title: title + 'A', layer2_summary: summary, canon_facts: facts.slice(0, 13), goal,
        existing_topic_id: original.card.topicId },
      { title: title + 'A', canon_facts: facts.slice(12) },
      { title: title + 'B', layer2_summary: 'Excluded item' },
    ]);
  });
  const changed = [];
  const start = await call('start', {}, () => changed.push('changed'));
  assert.equal(start.ok, true, start.error);
  const jobId = start.state.jobId;
  await new Promise(resolve => setImmediate(resolve));
  const { state } = await call('status');
  assert.equal(state.status, 'review_ready', state.error);
  assert.ok(changed.length >= 2);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal((await call('status', { sessionUid: 'codex:secret' })).state, null);
  assert.equal((await call('scan', { sessionUid: 'codex:secret' })).resumableState, null);
  assert.equal((await call('scan')).resumableState.jobId, jobId);
  assert.equal((await call('apply', { jobId: 'wrong' })).ok, false);
  assert.equal((await call('apply', { jobId, mode: 'rebuild' })).ok, false);
  assert.equal((await call('apply', { jobId, decisions: {} })).ok, false);
  assert.equal(state.draftItems.length, 2);
  const [accepted, excluded] = state.draftItems;
  assert.equal(accepted.layer2Summary, summary);
  assert.equal(accepted.goal, goal);
  assert.deepEqual(accepted.canonFacts, facts);
  const edit = summary + ' Author’s correction.';
  const data = { jobId, decisions: {
    [accepted.id]: { action: 'keep', layer2Summary: edit, title: 'Reviewed' },
    [excluded.id]: { action: 'drop' },
  } };
  const saved = await call('apply', data);
  assert.equal(saved.ok, true, saved.error);
  assert.equal(saved.created, 1);
  assert.equal(saved.dropped, 1);
  assert.equal((await call('apply', data)).ok, false);
  const [row] = db.prepare("SELECT * FROM chronicle_topics WHERE project_key='demo'").all();
  assert.equal(row.title, 'Reviewed');
  assert.equal(JSON.parse(row.layer3_json).fullText, edit);
  assert.equal(JSON.parse(row.layer3_json).goal, goal);
  assert.deepEqual(JSON.parse(row.layer3_json).canonFacts.map(f => f.text), facts);
  assert.equal(db.prepare("SELECT title FROM chronicle_topics WHERE project_key='other'").get().title, 'Keep original');
});

test('Cancelling during an outstanding request cannot resurrect its draft', async t => {
  const { call } = fixture(t);
  const pending = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => pending.promise);
  const privateChat = { sessionUid: 'codex:secret' };
  const { state } = await call('start', privateChat);
  assert.equal(state.status, 'running');
  const job = { ...privateChat, jobId: state.jobId };
  assert.equal((await call('cancel', { jobId: state.jobId })).ok, false);
  assert.equal((await call('pause', job)).state.status, 'paused');
  assert.equal((await call('cancel', job)).ok, true);
  pending.resolve(reply([{ title: 'Late topic' }]));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await call('status', job)).state, null);
});

test('A resumed private draft keeps its own provenance and cannot update a pinned rule', async t => {
  const { db, bridge, call } = fixture(t);
  const sessionUid = 'codex:secret';
  const original = await bridge.handle('saveCard', {
    sessionUid, projectKey: 'demo', scopeSessionUid: sessionUid, source: 'codex', title: 'Protected rule',
  });
  const tid = original.card.topicId;
  await bridge.handle('saveCard', { action: 'pin', projectKey: 'demo', topicId: tid });
  const pending = Promise.withResolvers();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    assert.match(init.body, /codex:secret/);
    assert.doesNotMatch(init.body, /codex:main|agy:main/);
    if (!calls++) return pending.promise;
    return reply([
      { title: 'Private topic', layer2_summary: 'A private note.' },
      { title: 'Attempted replacement', existing_topic_id: tid, layer2_summary: 'Must not be saved.' },
    ]);
  });
  const started = await call('start', { sessionUid });
  const job = { sessionUid, jobId: started.state.jobId };
  assert.equal((await call('pause', job)).state.status, 'paused');
  pending.resolve(reply([{ title: 'Superseded response' }]));
  await new Promise(resolve => setImmediate(resolve));
  const resumed = await call('start', { ...job, resume: true });
  assert.equal(resumed.ok, true, resumed.error);
  await new Promise(resolve => setImmediate(resolve));
  const { state } = await call('status', job);
  assert.equal(state.status, 'review_ready', state.error);
  const decisions = { D1: { action: 'keep' }, D2: { action: 'keep', forcePinned: true } };
  assert.equal((await call('apply', { ...job, decisions })).ok, false);
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_topics').get().n, 1);
  decisions.D2.action = 'drop';
  const applied = await call('apply', { ...job, decisions });
  assert.equal(applied.ok, true, applied.error);
  const row = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id != ?').get(tid);
  assert.equal(row.scope_session_uid, sessionUid);
  assert.equal(row.last_source, 'codex');
  assert.equal(row.last_session_uid, sessionUid);
  assert.equal(row.title, 'Private topic');
});
