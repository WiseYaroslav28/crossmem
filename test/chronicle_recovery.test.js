import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { drainStops, enqueueStop, processCompletedTurns, nextMessage } from '../src/chronicle_turns.js';
import { createChronicleWatcher } from '../src/chronicle_watcher.js';
import { listTurnReceipts } from '../src/chronicle_receipts.js';

function fixture(t) {
  const locksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-recovery-'));
  const dbPath = path.join(locksDir, 'temporary.db');
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.profiles = {};
  cfg.search.vectorEnabled = false;
  Object.assign(cfg.chronicle, { provider: 'openrouter', recordEnabled: true, decisionGate: false });
  const db = openDatabase(dbPath);
  const previous = process.env.CROSSMEM_NO_AUTO_SYNC;
  delete process.env.CROSSMEM_NO_AUTO_SYNC;
  t.after(() => {
    if (previous === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
    else process.env.CROSSMEM_NO_AUTO_SYNC = previous;
    db.close();
    fs.rmSync(locksDir, { recursive: true, force: true, maxRetries: 5 });
  });
  const projectKey = 'test';
  const time = Date.now() - 100000;
  const stamp = n => new Date(time + n).toISOString();
  upsertProject(db, { projectKey, label: 'Example' }, cfg);
  const session = (source, id = 'thread') => {
    const sessionUid = source + ':' + id;
    db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,last_activity_at) VALUES(?,?,?,?,'',?)")
      .run(sessionUid, source, id, projectKey, '2020-06-03');
    const insert = (i, role, phase, text, ms) => {
      const tid = source === 'codex' ? 'turn-' + Math.floor(i / 2) : '';
      if (role === 'user' && tid) db.prepare("INSERT INTO native_turns VALUES(?,?,?,'started')").run(sessionUid, tid, i);
      db.prepare('INSERT INTO messages(session_uid,turn_index,turn_id,role,phase,text,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(sessionUid, i, tid, role, phase, text, stamp(ms));
      if (tid && phase === 'final_answer') db.prepare("UPDATE native_turns SET state='completed' WHERE session_uid=? AND turn_id=?").run(sessionUid, tid);
      db.prepare('UPDATE sessions SET turn_count=max(turn_count,?) WHERE session_uid=?').run(i+1, sessionUid);
      return tid;
    };
    const begin = i => insert(i*2, 'user', 'user', 'private question ' + i, i*10000 - 500);
    const end = (i, lag = -100) => insert(i*2+1, 'assistant', 'final_answer', 'private answer ' + i, i*10000 + lag);
    const stop = i => enqueueStop(db, sessionUid, source, source === 'codex' ? 'turn-' + i : '', time + i*10000);
    const params = { sessionUid, source, projectKey, locksDir };
    const run = (analyze, options = {}) => processCompletedTurns(db, cfg, { ...params, origin: 'watcher', analyze, ...options });
    const drain = analyze => drainStops(db, cfg, { ...params, analyze, index() {}, sleep: async () => {} });
    const history = (extra = {}) => listTurnReceipts(db, { ...params, ...extra });
    return { begin, end, stop, run, drain, history, params };
  };
  function watcher(analyze, isActive = () => false) {
    const w = createChronicleWatcher({ schedule: false, recoveryActive: () => true, isActive, services: {
      getPaths: () => ({ locksDir, dbPath }), loadConfig: () => cfg, indexAllSources() {}, scanMediaSources() {},
      runAsyncCrystallizer: analyze,
    } });
    t.after(() => w.stop());
    return w;
  }
  const due = () => db.exec('UPDATE chronicle_jobs SET retry_at=0 WHERE retry_at>0; UPDATE chronicle_stop_queue SET retry_at=0');
  return { cfg, db, session, due, watcher };
}

const success = { ok: true, applied: [{ topicId: 'card', created: true, factsChanged: 2 }] };

for (const source of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
  test(source + ' late final survives restart and a newer Stop without replay or borrowing an AGY profile', async t => {
    const { session, cfg, watcher, due } = fixture(t);
    const { begin, end, stop, drain, history } = session(source);
    const seen = [];
    const analyze = (_db, profile, p) => { seen.push([p.userText, profile.activeProfile, profile.chronicle.provider]); return success; };
    begin(0);
    stop(0);
    assert.equal((await drain(analyze)).reason, 'awaiting_final');
    const pending = history();
    assert.equal(pending.counts.awaiting_final, 1);
    assert.ok(pending.jobs[0].retryAt > 0);
    assert.deepEqual(seen, []);
    begin(1);
    end(1);
    stop(1);
    await drain(analyze);
    assert.deepEqual(seen.map(s => s[0]), ['private question 1']);
    assert.equal(history().counts.awaiting_final, 1);
    end(0, 8000); // earlier Stop, missing final flushed beyond the unlabelled-message allowance
    due();
    cfg.chronicle.provider = 'off';
    cfg.chronicle.recordEnabled = false;
    cfg.profiles[source] = { chronicle: { provider: 'ollama', recordEnabled: true } };
    const resumed = watcher(analyze);
    await resumed.tick();
    assert.deepEqual(seen[1], ['private question 0', source, 'ollama'], JSON.stringify(resumed.getState()));
    assert.equal(history().counts.awaiting_final, 0);
    assert.equal(history().counts.ok, 2);
    await resumed.tick();
    assert.equal(seen.length, 2);
  });
}

test('a failed old exchange cannot block newer work and manual retry targets just its original input', async t => {
  const { db, session, due, watcher } = fixture(t);
  const { begin, end, history, run, params } = session('codex');
  const calls = [];
  const analyze = (_db, _cfg, p) => {
    calls.push(p.turnId);
    if (p.turnId === 'turn-0' && !p.skipGate) return { ok: false, reason: 'provider_error' };
    return success;
  };
  begin(0); end(0);
  assert.equal((await run(analyze)).reason, 'provider_error');
  begin(1); end(1);
  assert.equal((await run(analyze)).ok, true);
  assert.equal(nextMessage(db, params.locksDir, params.sessionUid, params.projectKey), 4);
  const w = watcher(analyze);
  for (let i = 0; i < 4; i++) { due(); await w.tick(); }
  assert.deepEqual(calls, ['turn-0','turn-1','turn-0','turn-0']);
  assert.equal(history().counts.failed, 1);
  const [failed] = history().jobs.filter(job => job.status === 'failed');
  assert.equal(failed.reason, 'provider_error');
  assert.ok(failed.canRetry && !failed.retryAt);
  const manual = retryTurnId => run(analyze, { origin: 'manual', retryTurnId });
  assert.equal((await manual('turn-1')).reason, 'not_retryable');
  assert.equal((await manual(failed.turnId)).ok, true);
  assert.equal(history().counts.failed, 0);
  assert.equal(history().counts.ok, 2);
  assert.equal((await manual(failed.turnId)).reason, 'not_retryable');
  assert.equal(calls.length, 5);
});

test('a skipped gate can be rerun explicitly and a changed indexed exchange cannot be replayed', async t => {
  const { db, session } = fixture(t);
  const { begin, end, run, history } = session('kiro');
  begin(0); end(0);
  const analyze = (_, __, p) => p.skipGate ? success : { ok: true, applied: [], skippedByGate: true };
  await run(analyze);
  assert.equal(history().jobs[0].reason, 'gated_trivial');
  assert.equal((await run(analyze, { origin: 'manual', retryTurnId: 'message-0' })).ok, true);
  begin(1); end(1);
  await run(() => ({ ok: false, reason: 'a secret error string' }));
  assert.equal(history().jobs[0].reason, 'analysis_error');
  db.exec("UPDATE messages SET text='Overwritten' WHERE turn_index=3");
  assert.equal((await run(analyze, { origin: 'manual', retryTurnId: 'message-2' })).reason, 'source_changed');
  assert.equal(history().jobs[0].canRetry, false);
});

test('recovery without a live IDE or an enabled recorder leaves unrelated historical exchanges untouched', async t => {
  const { cfg, session, watcher } = fixture(t);
  const calls = [];
  const analyze = (_, __, p) => { calls.push(p.sessionUid); return success; };
  for (let n = 0; n < 32; n++) {
    const s = session('claude', 'old-' + n);
    s.begin(0); s.end(0);
    if (n === 0) s.stop(0);
  }
  cfg.profiles.claude = { chronicle: { recordEnabled: false } };
  const w = watcher(analyze);
  await w.tick();
  assert.deepEqual(calls, []);
  cfg.profiles.claude.chronicle.recordEnabled = true;
  await w.tick();
  assert.deepEqual(calls, ['claude:old-0']);
  await watcher(analyze, () => true).tick();
  assert.equal(calls.length, 1);
});

test('receipts page through the complete scoped history without storing or returning the transcript', t => {
  const { db, session } = fixture(t);
  const { history } = session('agy');
  const insert = db.prepare("INSERT INTO chronicle_jobs(session_uid,project_key,turn_id,turn_from,turn_to,status,ts) VALUES('agy:thread','test',?,?,?,'ok',1)");
  for (let i = 0; i < 141; i++) insert.run('turn-' + i, i*2, i*2+1);
  const ids = new Set();
  let offset = 0;
  do {
    const page = history({ offset, limit: 17 });
    assert.equal(page.total, 141);
    for (const job of page.jobs) ids.add(job.turnId);
    offset = page.nextOffset;
  } while (offset != null);
  assert.equal(ids.size, 141);
  assert.equal(history({ source: 'codex' }).ok, false);
  assert.equal(history({ projectKey: 'other' }).ok, false);
  assert.equal(history({ offset: -1 }).ok, false);
});

// Duplicate Stop signals, a delayed index and a new consumer after each
// interruption. WAL readers are independent, no application/CLI is launched.
test('primary profiles recover delayed indexing across 72 repeated consumer restarts without duplication', async t => {
  const { session, db, cfg, due } = fixture(t);
  const seen = new Set();
  const pathToDb = db.prepare('PRAGMA database_list').get().file;
  const apps = ['agy','codex','opencode'].map(host => session(host));
  const analyze = async (_db, _cfg, input) => {
    const key = input.sessionUid + ':' + input.userText;
    assert.ok(!seen.has(key), key + ' was processed twice');
    seen.add(key);
    assert.match(input.assistantText,/^private answer [0-9]+$/);
    return success;
  };
  for (let n=0;n<24;n++) {
    for (const app of apps) {
      app.begin(n);
      app.stop(n);
      app.stop(n);
      const before = seen.size;
      const consumer = openDatabase(pathToDb);
      try {
        await drainStops(consumer,cfg,{...app.params,recoveryOnly:true,analyze,index(){
          if (n%3===0) throw Error('index busy');
        }});
      } finally { consumer.close(); }
      assert.equal(seen.size,before);
      app.end(n, 4500);
    }
    due();
    for (const app of apps) {
      const restarted = openDatabase(pathToDb);
      try {
        await drainStops(restarted,cfg,{...app.params,recoveryOnly:true,analyze,index(){}});
        await drainStops(restarted,cfg,{...app.params,recoveryOnly:true,analyze,index(){}});
      } finally { restarted.close(); }
    }
    assert.equal(seen.size,(n+1)*3);
    assert.equal(db.prepare('SELECT count(*) AS n FROM chronicle_stop_queue').get().n,0);
  }
  assert.equal(db.prepare("SELECT count(*) AS n FROM chronicle_jobs WHERE status='ok'").get().n,72);
});
