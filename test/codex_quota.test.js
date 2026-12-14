import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readCodexLiveQuota } from '../src/quota.js';

function fixture(t, order = 'updated_at_ms') {
  const home = fs.mkdtempSync(path.join(process.env.HOME, 'quota-'));
  const sessions = path.join(home, 'sessions');
  const cfg = { customPaths: { codexHome: home } };
  const now = Date.now();
  const state = new DatabaseSync(path.join(home, 'state_10.sqlite'));
  t.after(() => state.close());
  state.exec('CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT, ' + order + ' INTEGER)');
  const insert = state.prepare('INSERT INTO threads VALUES (?,?,?)');
  function append(file, used, age = 0, expired = false) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const row = {
      timestamp: new Date(now - age).toISOString(),
      payload: { type: 'token_count', rate_limits: {
        limit_id: 'codex', plan_type: 'plus',
        primary: { used_percent: used, window_minutes: 300, resets_at: Math.floor(now / 1000) + (expired ? -3600 : 7200) },
      } },
    };
    fs.appendFileSync(file, JSON.stringify(row) + '\n');
    return file;
  }
  return { home, sessions, cfg, now, append, insert, read: options => readCodexLiveQuota(cfg, options) };
}

test('quota uses the matching profile index, prefers fresh live events, and never walks cold archives', t => {
  const { home, sessions, append, insert, read, now } = fixture(t);
  fs.writeFileSync(path.join(home, 'state_9.sqlite'), 'older incompatible schema');
  const cold = path.join(sessions, '2001');
  fs.mkdirSync(cold, { recursive: true });
  const fresh = append(path.join(sessions, '2015', '01', '02', 'fresh.jsonl'), 23, 1000);
  const reopened = append(path.join(sessions, '2022', '01', '04', 'reopened.jsonl'), 59, 60_000);
  const expired = append(path.join(sessions, '2022', '01', '04', 'expired.jsonl'), 81, 0, true);
  const foreign = append(path.join(home, 'sessions-other', 'foreign.jsonl'), 96);
  const future = new Date(now + 20_000);
  fs.utimesSync(reopened, future, future);
  insert.run('fresh', path.toNamespacedPath(fresh), now - 4000);
  insert.run('reopened', reopened, now - 1000);
  insert.run('expired', expired, now);
  insert.run('foreign', foreign, now);
  const visit = t.mock.method(fs, 'readdirSync');
  const open = t.mock.method(fs, 'openSync');
  const q = read();
  assert.equal(q.fiveHour.usedPercent, 23);
  assert.equal(q.updatedAt, new Date(now - 1000).toISOString());
  assert.ok(!visit.mock.calls.some(({ arguments: [dir] }) => dir === cold));
  assert.ok(!open.mock.calls.some(({ arguments: [file] }) => file === foreign));
  assert.deepEqual(q, read({ force: true }));
  assert.ok(visit.mock.calls.some(({ arguments: [dir] }) => dir === cold), 'manual refresh includes fallback tree');
});

test('active thread may lag in SQL, and a continuation can precede its row', t => {
  const { sessions, append, insert, read } = fixture(t, 'updated_at');
  const active = append(path.join(sessions, '2020', '04', '01', 'active.jsonl'), 52, 9000);
  insert.run('active', active, 1);
  const other = append(path.join(sessions, '2021', '05', '02', 'other.jsonl'), 33, 16000);
  for (let id = 0; id < 50; id++) insert.run('other-' + id, other, 2000 + id);
  const opts = { sessionUid: 'codex:active' };
  assert.equal(read(opts).fiveHour.usedPercent, 52);
  const afterFirstRead = Date.now();
  const clock = t.mock.method(Date, 'now', () => afterFirstRead + 5000);
  const next = append(path.join(path.dirname(active), 'active_continuation.jsonl'), 66, 1000);
  const open = t.mock.method(fs, 'openSync');
  assert.equal(read(opts).fiveHour.usedPercent, 66);
  assert.deepEqual(open.mock.calls.map(call => call.arguments[0]), [next], 'reuse unchanged tails');
  clock.mock.mockImplementation(() => afterFirstRead + 10_000);
  append(active, 69);
  open.mock.resetCalls();
  assert.equal(read(opts).fiveHour.usedPercent, 69);
  assert.deepEqual(open.mock.calls.map(call => call.arguments[0]), [active]);
});

test('a new daily rollout is visible before SQLite catches up, and forced discoveries survive normal refresh', t => {
  const { sessions, insert, append, now, read } = fixture(t);
  const day = new Date(now);
  const current = path.join(sessions, String(day.getFullYear()),
    String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0'));
  insert.run('old', append(path.join(sessions, '2010', 'old.jsonl'), 36, 10_000), now);
  append(path.join(current, 'new.jsonl'), 57, 5000);
  assert.equal(read().fiveHour.usedPercent, 57);
  append(path.join(sessions, '2008', 'other.jsonl'), 64);
  assert.equal(read({ force: true }).fiveHour.usedPercent, 64);
  const afterForceRead = Date.now();
  t.mock.method(Date, 'now', () => afterForceRead + 6000);
  assert.equal(read().fiveHour.usedPercent, 64);
});

test('missing, foreign and expired SQLite entries fall back to local files only', t => {
  for (const kind of ['missing', 'foreign', 'expired', 'empty', 'unknown-schema']) {
    const { home, sessions, insert, append, now, read } = fixture(t, kind === 'unknown-schema' ? 'created_at' : 'updated_at_ms');
    append(path.join(sessions, '2020', '01', '03', 'local.jsonl'), 21, 9000);
    const file = path.join(kind === 'foreign' ? path.join(home, 'sessions-copy') : sessions, '2012', 'index.jsonl');
    if (kind === 'empty') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, '{"type":"session_meta"}\n');
    } else if (kind !== 'missing' && kind !== 'unknown-schema') append(file, 88, 1000, kind === 'expired');
    insert.run('index', file, now);
    assert.equal(read().fiveHour.usedPercent, 21, kind);
  }
});
