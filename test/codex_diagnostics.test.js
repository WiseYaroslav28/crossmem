import './isolate-home.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';
import {
  buildAnonymizedBugReport,
  codexBridgeIssue,
  registerCodexHealthProvider,
  runSelfDiagnostics,
} from '../src/diagnostics.js';

const failure = {
  received: 183, delivered: 12, lost: 171, timeouts: 78, stale: 93,
  thread: 'private-sample', title: 'private-sample', mounts: 11,
};
const healthy = { received: 20, delivered: 19, inFlight: 1 };
const daemon = diag => diag.checks.find(c => c.id === 'daemons');

test('Codex bridge counts distinguish sustained loss, backlog and obsolete requests from normal traffic', () => {
  for (const stats of [
    null, {}, healthy, { received: 1, lost: 1, stale: 1 },
    { received: 600, delivered: 595, lost: 5, stale: 2, timeouts: 3, obsolete: 8 },
    { received: 3, delivered: 3, mounts: 30, maxMs: 20_001 },
    { inFlight: '999', lost: -10, stale: NaN, obsolete: Infinity },
  ]) assert.equal(codexBridgeIssue(stats), null);
  assert.equal(codexBridgeIssue({ received: 10, delivered: 7, lost: 3 }).status, 'warn');
  assert.equal(codexBridgeIssue({ received: 20, delivered: 18, lost: 2, timeouts: 2 }).status, 'warn');
  assert.equal(codexBridgeIssue({ ...healthy, obsolete: 90 }).status, 'warn');
  assert.equal(codexBridgeIssue({ ...healthy, duplicates: 50 }).status, 'warn');
  assert.equal(codexBridgeIssue({ received: 5, inFlight: 5 }).status, 'warn');
  assert.equal(codexBridgeIssue({ received: 15, inFlight: 12 }).status, 'error');
  const issue = codexBridgeIssue(failure);
  assert.equal(issue.status, 'error');
  assert.equal(issue.metrics.codexOverview.lost, 171, 'timeout and stale counts already included in losses');
  assert.doesNotMatch(JSON.stringify(issue), /private-sample/);
});

function options(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  return {
    db, dbPath: ':memory:', hostSource: 'codex', apps: {}, skipCodexTrustProbe: true,
    cfg: { chronicle: { provider: 'off', routing: { enabled: false } }, search: { vectorEnabled: false } },
  };
}

test('remote health reuses a single probe, keeps six checks, and reports only anonymous connection counters', async t => {
  const opts = options(t);
  let connected = true, reachable = true;
  const probes = [];
  opts.fetchImpl = async url => {
    const core = url.endsWith('/api/daemon/health');
    probes.push(new URL(url).pathname);
    if (core && !reachable) return { ok: false, status: 503 };
    return { ok: true, status: 200, json: async () => core
      ? { ok: true, codexConnected: connected, codexOverview: failure } : { ok: true } };
  };
  const diag = await runSelfDiagnostics(opts);
  assert.deepEqual(probes.sort(), ['/api/daemon/health', '/status']);
  assert.equal(diag.checks.length, 6);
  assert.equal(diag.overall, 'error');
  const check = daemon(diag);
  assert.equal(check.summaryKey, 'diagCodexBridgeIssue');
  assert.equal(check.detailKey, 'diagCodexBridgeStats');
  assert.equal(check.fixable, false);
  assert.equal(check.metrics.codexOverview.timeouts, 78);
  const bundle = buildAnonymizedBugReport(diag);
  assert.match(bundle.markdown, /171 lost replies/);
  assert.doesNotMatch(JSON.stringify([diag, bundle]), /private-sample/);
  connected = false;
  assert.equal(daemon(await runSelfDiagnostics(opts)).status, 'ok');
  connected = true;
  reachable = false;
  const unreachable = daemon(await runSelfDiagnostics(opts));
  assert.equal(unreachable.repairAction, 'restart_daemon');
  assert.equal(unreachable.metrics, undefined);
});

test('in-process providers are keyed by connection and an old disposer cannot remove a newer provider', async t => {
  const a = options(t), b = options(t);
  const unregister = registerCodexHealthProvider(a.db, () => ({ codexConnected: true, codexOverview: healthy }));
  const remove = registerCodexHealthProvider(a.db, () => ({ codexConnected: true, codexOverview: failure }));
  const removeB = registerCodexHealthProvider(b.db, () => ({ codexConnected: true, codexOverview: healthy }));
  unregister();
  const probes = [];
  const check = async opts => daemon(await runSelfDiagnostics({ ...opts, inCoreDaemon: true,
    fetchImpl: async url => {
      probes.push(new URL(url).pathname);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  }));
  assert.equal((await check(a)).status, 'error');
  assert.equal((await check(b)).status, 'ok');
  remove();
  removeB();
  assert.equal((await check(a)).status, 'ok');
  assert.deepEqual(probes, ['/status', '/status', '/status']);
});

test('the daemon gives local diagnostics the live snapshot and releases it on shutdown', async t => {
  const opts = options(t);
  let connected = true, db;
  const core = await startCrossmemCoreDaemon({
    port: 0, dbPath: ':memory:', autoShutdown: false, disableCodexAutoAttach: true,
    disableAutoUpdate: true, disableCliBroker: true, disableResourceWatchdog: true,
    disableKbWatcher: true, disableChronicleWatcher: true, skipSkillSync: true,
    codexLauncher: { async attach(options) {
      db = options.db;
      return { ok: true, appInfo: { found: true }, isConnected: () => connected, getOverviewStats: () => failure };
    } },
  });
  t.after(() => core.shutdown());
  const res = await fetch(core.url + '/api/codex/attach', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(res.status, 200);
  const local = async () => daemon(await runSelfDiagnostics({ ...opts, db, inCoreDaemon: true,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
  }));
  assert.equal((await local()).status, 'error');
  connected = false;
  assert.equal((await local()).status, 'ok');
  connected = true;
  await core.shutdown();
  assert.equal((await local()).status, 'ok');
});
