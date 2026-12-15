import './isolate-home.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  readCodexLiveQuota,
  readCodexLiveQuotaAsync,
  scheduleCodexQuotaRpcRefresh,
  resetCodexQuotaCacheForTests,
} from '../src/quota.js';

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

test('live account/rateLimits/read RPC overrides stale 100%-used rollout before any message is sent, and yields to newer chat turns', async t => {
  resetCodexQuotaCacheForTests();
  t.after(() => resetCodexQuotaCacheForTests());
  const { home, sessions, cfg, now, append, insert } = fixture(t);
  // Stale rollout from 1 hour ago shows 100% used weekly limit
  const staleFile = append(path.join(sessions, '2026', '12', '14', 'stale.jsonl'), 100, 3_600_000);
  insert.run('stale', staleFile, now - 3_600_000);
  assert.equal(readCodexLiveQuota(cfg).fiveHour.usedPercent, 100);

  let probeCalls = 0;
  const rpcProbe = async () => {
    probeCalls++;
    await new Promise((r) => setTimeout(r, 20));
    return {
      result: {
        rateLimits: {
          limitId: 'codex',
          planType: 'prolite',
          primary: { usedPercent: 0, windowDurationMins: 10080, resetsAt: Math.floor(Date.now() / 1000) + 604800 },
          secondary: null,
          credits: { hasCredits: false, unlimited: false, balance: '0' },
        },
      },
    };
  };

  // Concurrent calls deduplicate into a single RPC probe and return fresh 100% remaining
  const [live1, live2] = await Promise.all([
    readCodexLiveQuotaAsync(cfg, { force: true, rpcProbe }),
    readCodexLiveQuotaAsync(cfg, { force: true, rpcProbe }),
  ]);
  assert.equal(probeCalls, 1, 'concurrent RPC requests must share one in-flight probe');
  assert.equal(live1.quotaSource, 'live_rpc');
  assert.equal(live1.planType, 'prolite');
  assert.equal(live1.weekly.usedPercent, 0);
  assert.equal(live1.weekly.remainingPercent, 100);
  assert.deepEqual(live2.weekly, live1.weekly);

  // Sync readCodexLiveQuota now also serves the fresh live RPC snapshot immediately
  const syncAfter = readCodexLiveQuota(cfg);
  assert.equal(syncAfter.quotaSource, 'live_rpc');
  assert.equal(syncAfter.weekly.remainingPercent, 100);

  // Once the user sends a brand-new message after the RPC, the fresher rollout wins automatically
  const newerTs = Date.now() + 5000;
  const clock = t.mock.method(Date, 'now', () => newerTs);
  fs.appendFileSync(staleFile, JSON.stringify({
    timestamp: new Date(newerTs).toISOString(),
    payload: {
      type: 'token_count',
      rate_limits: {
        limit_id: 'codex',
        plan_type: 'prolite',
        primary: { used_percent: 12, window_minutes: 10080, resets_at: Math.floor(newerTs / 1000) + 600000 },
      },
    },
  }) + '\n');
  const afterMsg = readCodexLiveQuota(cfg, { force: true });
  assert.equal(afterMsg.quotaSource, 'rollout');
  assert.equal(afterMsg.weekly.usedPercent, 12);
  assert.equal(afterMsg.weekly.remainingPercent, 88);
  clock.mock.restore();
});

test('scheduleCodexQuotaRpcRefresh notifies on update and offline RPC falls back cleanly to rollout', async t => {
  resetCodexQuotaCacheForTests();
  t.after(() => resetCodexQuotaCacheForTests());
  const { sessions, cfg, now, append, insert } = fixture(t);
  const f = append(path.join(sessions, '2026', '12', '14', 'roll.jsonl'), 77, 120_000);
  insert.run('roll', f, now - 120_000);

  // Failing RPC falls back cleanly to rollout without throwing
  const fallback = await readCodexLiveQuotaAsync(cfg, {
    force: true,
    rpcProbe: async () => { throw new Error('offline'); },
  });
  assert.equal(fallback.available, true);
  assert.equal(fallback.fiveHour.usedPercent, 77);

  // Background refresh notifies caller when fresh RPC arrives
  resetCodexQuotaCacheForTests();
  let notified = null;
  const started = scheduleCodexQuotaRpcRefresh(cfg, {
    rpcProbe: async () => ({
      rateLimits: {
        limitId: 'codex',
        planType: 'plus',
        primary: { usedPercent: 5, windowDurationMins: 300, resetsAt: Math.floor(Date.now() / 1000) + 18000 },
      },
    }),
    onUpdate: (q) => { notified = q; },
  });
  assert.equal(started, true);
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(notified && notified.fiveHour?.usedPercent === 5);
});
