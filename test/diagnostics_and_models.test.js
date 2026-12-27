import uiBundle from '../src/ui_bundle.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import {
  buildAnonymizedBugReport,
  checkSubmittedBugReportsStatus,
  getSubmittedBugReportsSummary,
  loadSubmittedBugReports,
  markBugReportSeen,
  resetDiagnosticsAutoHealState,
  runSelfDiagnostics,
  runSelfRepair,
  sanitizeForBugReport,
  sendBugReportFollowup,
  submitBugReportToWorker,
} from '../src/diagnostics.js';
import { DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS, probeCodexHooksVerification } from '../src/setup.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';
import { resolveNpmInvocation } from '../src/vectors.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('sanitizeForBugReport strips API keys, emails, usernames, home paths, and non-loopback IPs', () => {
  const sample = [
    'Failed with key AIzaSyB1234567890abcdefghijkLMNOPQRS1234 and sk-proj-abc1234567890123456789012345',
    'User email: test.person@example.com on C:\\Users\\AliceSmith\\Documents\\secret-project',
    'Mac path: /Users/bob_dev/private/repo and remote IP 192.168.1.42 vs local 127.0.0.1',
  ].join('\n');
  const clean = sanitizeForBugReport(sample);
  assert.doesNotMatch(clean, /AIzaSyB/);
  assert.doesNotMatch(clean, /sk-proj-abc/);
  assert.doesNotMatch(clean, /test\.person@example\.com/);
  assert.doesNotMatch(clean, /AliceSmith/i);
  assert.doesNotMatch(clean, /bob_dev/);
  assert.doesNotMatch(clean, /192\.168\.1\.42/);
  assert.match(clean, /127\.0\.0\.1/);
  assert.match(clean, /\[REDACTED:GOOGLE_API_KEY\]/);
  assert.match(clean, /\[REDACTED:EMAIL\]/);
  assert.match(clean, /\[REDACTED:IP\]/);
});

test('runSelfDiagnostics returns all 6 subsystem checks and builds safe GitHub Issue & Worker payload', async () => {
  const db = openDatabase(':memory:');
  try {
    const fakeFetch = async (url) => {
      if (String(url).includes(':39229/api/daemon/health')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, daemon: 'crossmem-core', version: '1.12.1' }) };
      }
      if (String(url).includes(':39228/status')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, version: '5.7.1' }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const diag = await runSelfDiagnostics({
      db,
      dbPath: ':memory:',
      hostSource: 'codex',
      fetchImpl: fakeFetch,
      cfg: {
        chronicle: {
          provider: 'off',
          routing: { enabled: false, cliEnabled: [], cliModels: {}, priority: [], byTask: {} },
        },
        search: { vectorEnabled: false },
      },
    });
    assert.equal(diag.ok, true);
    assert.equal(diag.checks.length, 6);
    const ids = diag.checks.map((c) => c.id);
    assert.deepEqual(ids, ['daemons', 'sqlite', 'ide_integration', 'ai_providers', 'search_index', 'recent_logs']);

    const oldHome = process.env.CROSSMEM_HOME;
    const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-diag-model-'));
    try {
      process.env.CROSSMEM_HOME = emptyHome;
      for (const recordEnabled of [true, false]) {
        const routed = await runSelfDiagnostics({
          db, dbPath: ':memory:', hostSource: 'codex', fetchImpl: fakeFetch,
          cfg: { chronicle: { provider: 'off', recordEnabled,
            routing: { enabled: true, byTask: { chronicle: 'byok-gemini' } } } },
        });
        const providers = routed.checks.find(c => c.id === 'ai_providers');
        assert.equal(providers.status, recordEnabled ? 'error' : 'ok');
        if (recordEnabled) assert.match(providers.detail, /chronicle=\[byok-gemini\]/);
      }
    } finally {
      if (oldHome === undefined) delete process.env.CROSSMEM_HOME;
      else process.env.CROSSMEM_HOME = oldHome;
      fs.rmSync(emptyHome, { recursive: true, force: true });
    }

    const bundle = buildAnonymizedBugReport(diag, {
      userNote: 'Key leaked? AIzaSyB9999999999abcdefghijkLMNOPQRS9999 email user@domain.org',
    });
    assert.equal(bundle.ok, true);
    assert.ok(bundle.githubIssueUrl.startsWith('https://github.com/WiseYaroslav28/crossmem/issues/new?'));
    assert.doesNotMatch(bundle.markdown, /AIzaSyB999/);
    assert.doesNotMatch(bundle.markdown, /user@domain\.org/);
    assert.doesNotMatch(bundle.githubIssueUrl, /AIzaSyB999/);
    assert.equal(bundle.payload.checks.length, 6);

    // Worker submit when URL not configured returns clean graceful notConfigured fallback
    const subNoUrl = await submitBugReportToWorker(diag, { workerUrl: '', userNote: 'test' });
    assert.equal(subNoUrl.ok, false);
    assert.equal(subNoUrl.notConfigured, true);
    assert.ok(subNoUrl.githubIssueUrl.includes('issues/new'));

    // Worker submit when URL configured POSTs sanitized JSON
    let postedBody = null;
    const subMock = await submitBugReportToWorker(diag, {
      workerUrl: 'https://crossmem-bug-report.example.workers.dev/v1/report',
      userNote: 'Test note',
      fetchImpl: async (_u, init) => {
        postedBody = JSON.parse(init.body);
        return { ok: true, status: 200, json: async () => ({ ok: true, reportId: postedBody.reportId, deliveredVia: ['cloudflare-log', 'github-issue'] }) };
      },
    });
    assert.equal(subMock.ok, true);
    assert.equal(postedBody.hostSource, 'codex');
    assert.equal(postedBody.checks.length, 6);

    // 1-click self-repair completes cleanly (isolated from developer's live IDE hook files)
    const rep = await runSelfRepair({
      db,
      dbPath: ':memory:',
      hostSource: 'codex',
      fetchImpl: fakeFetch,
      skipHookSync: true,
      cfg: { chronicle: { provider: 'off', injectMode: 'on_demand', routing: { enabled: false } }, search: { vectorEnabled: false } },
    });
    assert.equal(rep.ok, true);
    assert.equal(rep.diagnostics.checks.length, 6);
  } finally {
    db.close();
  }
});

test('12-language i18n includes all diagnostics & global models scope keys with zero missing locales', () => {
  const required = [
    'modelsScopeAllBanner', 'modelsScopeAllBtn', 'modelsScopeIdeBtn',
    'diagTitle', 'diagSub', 'diagOk', 'diagWarn', 'diagErr',
    'diagRunBtn', 'diagRepairBtn', 'diagReportBtn', 'diagReportPrivacy',
    'diagSendDirect', 'diagOpenGithub', 'diagCopyReport',
    'diagCheck_daemons', 'diagCheck_sqlite', 'diagCheck_ide_integration',
    'diagCheck_ai_providers', 'diagCheck_search_index', 'diagCheck_recent_logs',
  ];
  for (const lang of UI_LANGS) {
    const dict = UI_STRINGS[lang.code];
    assert.ok(dict, `Missing locale ${lang.code}`);
    for (const k of required) {
      assert.ok(typeof dict[k] === 'string' && dict[k].trim().length > 0, `Missing ${lang.code}.${k}`);
    }
  }
});

test('unified_ui.js resolves active routed Smart Compact model instead of falling back to gemini-3.5-flash-lite & defaults Models tab to global', () => {
  const src = uiBundle.unifiedSource();
  assert.match(src, /resolveActiveTaskModelLabel\(ov,\s*'compact'\)/);
  assert.match(src, /modelsScope:\s*'all'/);
  assert.match(src, /targetIde:\s*modelsTargetIde/);
  assert.match(src, /data-panel':\s*'self-diagnostics'/);
});

test('Cloudflare Worker bug-report receiver scrubs secrets and validates payload cleanly', async (t) => {
  const workerPath = path.resolve(ROOT, '..', 'workers', 'bug-report-worker', 'src', 'index.js');
  if (!fs.existsSync(workerPath)) {
    t.skip('Sibling workers/bug-report-worker directory not present in standalone crossmem checkout');
    return;
  }
  const mod = await import(`file:///${workerPath.replace(/\\/g, '/')}`);
  const scrubbed = mod.scrubText('Secret AIzaSyB1234567890abcdefghijkLMNOPQRS1234 C:\\Users\\TestUser\\app test@mail.com');
  assert.doesNotMatch(scrubbed, /AIzaSyB/);
  assert.doesNotMatch(scrubbed, /TestUser/);
  assert.doesNotMatch(scrubbed, /test@mail\.com/);

  const req = new Request('https://crossmem-bug-report.example.workers.dev/v1/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reportId: 'deadbeef',
      product: 'crossmem',
      crossmemVersion: '1.12.1',
      hostSource: 'codex',
      overall: 'error',
      userNote: 'Compact broke with AIzaSyB1234567890abcdefghijkLMNOPQRS1234',
      checks: [{ id: 'daemons', status: 'error', summary: 'down', detail: '' }],
      recentErrors: ['[core] EADDRINUSE on C:\\Users\\Yaroslav\\test'],
    }),
  });
  const resp = await mod.default.fetch(req, { GITHUB_REPO: 'WiseYaroslav28/crossmem' }, { waitUntil() {} });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.ok, true);
  assert.equal(data.reportId, 'deadbeef');
  assert.ok(data.deliveredVia.includes('cloudflare-log'));
});

test('an old quota failure stays in history without marking a recovered service unhealthy', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cm-diag-age-'));
  const file=path.join(dir,'sample.log');
  const db=openDatabase(':memory:');
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const inspect=async lines=>{
    fs.writeFileSync(file,lines.join('\n'));
    const d=await runSelfDiagnostics({db,dbPath:':memory:',apps:{},skipCodexTrustProbe:true,hostSource:'codex',
      extraLogPaths:[file],fetchImpl:async()=>({ok:true,status:200,json:async()=>({ok:true,version:'1.0'})})});
    return {...d.checks.find(c=>c.id==='recent_logs'),history:d.recentErrors};
  };
  const old='[2000-01-02T03:04:05Z] [Quota] agy usage failed';
  const recent='['+new Date().toISOString()+'] crash in the worker';
  const past=await inspect([old]);
  assert.equal((await inspect(['Port 39228 notice: listen EADDRINUSE: address already in use'])).status,'ok');
  assert.equal((await inspect(['Error: listen EADDRINUSE: address already in use 127.0.0.1:39228'])).status,'warn');
  assert.equal(past.status,'ok');
  assert.ok(past.history.some(s=>s.includes('agy usage failed')));
  assert.equal((await inspect([old,'Error in an undated entry'])).status,'warn');
  const active=await inspect([recent,recent,old]);
  assert.equal(active.status,'warn');
  assert.match(active.detail,/crash in the worker/);
  assert.equal((await inspect([recent+' 1',recent+' 2',recent+' 3',old])).status,'error');
});

test('untouched neighbor IDE stays ok with neutral unconnectedIdes while broken neighbor sets secondaryOnly', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.25-beta.1' }) });

  // 1) Untouched neighbor IDE detected on disk -> neutral info (status: 'ok'), NEVER a warning
  const dUntouched = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: false,
    apps: {
      agy: { detected: true, mcpConfigured: true, featuresDetected: false, configReadMode: 'modern' },
      claude: { detected: true, mcpConfigured: false },
      codex: { detected: true, mcpConfigured: false },
    },
    fetchImpl: okFetch,
  });
  const ideClean = dUntouched.checks.find((c) => c.id === 'ide_integration');
  assert.equal(ideClean.status, 'ok');
  assert.ok(Array.isArray(ideClean.unconnectedIdes) && ideClean.unconnectedIdes.includes('Codex'));
  assert.equal(dUntouched.overall, 'ok');

  // 2) Partially configured / disabled neighbor IDE -> secondaryOnly warn without failing overall health
  const dBrokenNeighbor = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: false,
    apps: {
      agy: { detected: true, mcpConfigured: true, featuresDetected: false, configReadMode: 'modern' },
      claude: { detected: true, mcpConfigured: false, mcpDisabled: true },
    },
    fetchImpl: okFetch,
  });
  const ideBroken = dBrokenNeighbor.checks.find((c) => c.id === 'ide_integration');
  assert.equal(ideBroken.status, 'warn');
  assert.equal(ideBroken.secondaryOnly, true);
  assert.equal(dBrokenNeighbor.overall, 'ok');
});

test('safe auto-heal removes stale dead boot lock, preserves live PID lock, and obeys cooldown', async t => {
  resetDiagnosticsAutoHealState();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-autoheal-'));
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = dir;
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    resetDiagnosticsAutoHealState();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const locksDir = path.join(dir, 'locks');
  fs.mkdirSync(locksDir, { recursive: true });
  const bootLock = path.join(locksDir, 'core.boot.lock');
  const writeAgedLock = (pid) => {
    fs.writeFileSync(bootLock, JSON.stringify({ pid, ts: Date.now() - 120_000 }));
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(bootLock, past, past);
  };
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.8' }) });
  writeAgedLock(999999);
  const first = await runSelfDiagnostics({ db, dbPath: ':memory:', apps: {}, hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch });
  assert.equal(fs.existsSync(bootLock), false, 'stale dead boot lock must be removed');
  assert.ok(first.autoHeal?.actions?.some((a) => a.includes('stale lockfile')));
  // Live PID lock must never be deleted even when aged
  writeAgedLock(process.pid);
  await runSelfDiagnostics({ db, dbPath: ':memory:', apps: {}, hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch });
  assert.equal(fs.existsSync(bootLock), true, 'live PID boot lock must never be deleted');
  fs.unlinkSync(bootLock);
  // Broken FTS5 auto-rebuild runs up to 2 attempts in window, then rate-limits the 3rd
  let rebuilds = 0;
  const fakeDb = {
    prepare: (sql) => {
      if (sql.includes('messages_fts')) return { get: () => { throw new Error('database disk image is malformed'); } };
      return { get: () => ({ c: 0, quick_check: 'ok' }) };
    },
    exec: (sql) => { if (sql.includes('rebuild')) rebuilds++; },
  };
  await runSelfDiagnostics({ db: fakeDb, dbPath: ':memory:', apps: {}, hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch });
  await runSelfDiagnostics({ db: fakeDb, dbPath: ':memory:', apps: {}, hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch });
  await runSelfDiagnostics({ db: fakeDb, dbPath: ':memory:', apps: {}, hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch });
  assert.equal(rebuilds, 2, 'third FTS5 auto-heal within 10m window must be rate-limited');
});

test('resolved CrossMemSync EPERM log from older updater does not trigger false warning (Issue #23)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sync-resolved-'));
  const logFile = path.join(dir, 'features_v2.log');
  const db = openDatabase(':memory:');
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const nowIso = new Date().toISOString();
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.11' }) });

  // 1) Failed sync for v1.12.10 followed by successful sync (or running version >= 1.12.10) -> recent_logs is OK
  fs.writeFileSync(logFile, [
    `[${nowIso}] [Index] [CrossMemSync] Sync failed for v1.12.10: EPERM: operation not permitted, rename`,
    `[${nowIso}] [Index] [CrossMemSync] Synced CrossMem v1.12.10 from WiseYaroslav28/crossmem (agy-bundle).`,
  ].join('\n'));
  const dOk = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dOk.checks.find((c) => c.id === 'recent_logs').status, 'ok');

  // 2) Failed sync for a FUTURE unreached version (v99.0.0) without subsequent success -> still warns!
  fs.writeFileSync(logFile, `[${nowIso}] [Index] [CrossMemSync] Sync failed for v99.0.0: EPERM: operation not permitted\n`);
  const dWarn = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dWarn.checks.find((c) => c.id === 'recent_logs').status, 'warn');
});

test('older agy CLI unsupported usage subcommand does not trigger false recent_logs warning (Issue #25)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-agy-usage-'));
  const logFile = path.join(dir, 'features_v2.log');
  const db = openDatabase(':memory:');
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const nowIso = new Date().toISOString();
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.12-beta.3' }) });

  fs.writeFileSync(logFile, [
    `[${nowIso}] [Index] [Quota] agy usage failed (#1, backoff 1m): Error: unexpected argument "usage".`,
    `[${nowIso}] [Index] [Quota] agy usage failed (#2, backoff 2m): Error: unexpected argument "usage".`,
    `[${nowIso}] [Index] [Quota] agy usage failed (#3, backoff 4m): Error: unexpected argument "usage".`,
  ].join('\n'));
  const dOk = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dOk.checks.find((c) => c.id === 'recent_logs').status, 'ok');
  assert.ok(dOk.recentErrors.some((l) => l.includes('unexpected argument "usage"')), 'line stays in historical diagnostic evidence');
});

test('undated stack leftovers expire via later timestamps or subsequent auto_patcher recovery (Issue #28)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue28-'));
  const logFile = path.join(dir, 'features_v2.log');
  const db = openDatabase(':memory:');
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.12' }) });
  const inspect = async (lines) => {
    fs.writeFileSync(logFile, lines.join('\n'), 'utf8');
    const d = await runSelfDiagnostics({
      db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
      hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
    });
    return { check: d.checks.find((c) => c.id === 'recent_logs'), history: d.recentErrors };
  };

  // 1) Undated ENOENT leftover from v5.8.3 followed by successful v5.8.5 auto_patcher build -> OK
  const nowIso = new Date().toISOString();
  const r1 = await inspect([
    "Error: ENOENT: no such file or directory, open 'C:\\Users\\u\\AppData\\Local\\Programs\\Antigravity\\resources\\app.asar.unpacked\\node_modules\\chrome-devtools-mcp\\skills\\troubleshooting\\SKILL.md'",
    `[${nowIso}] [Index] Auto-patcher built app.asar.patched safely (--build-only, activeAsarPatched=true, uiConnected=true)!`,
  ]);
  assert.equal(r1.check.status, 'ok');
  assert.ok(r1.history.some((l) => l.includes('troubleshooting')), 'resolved error stays in history');

  // 2) Undated error line followed by a dated log line older than 30 min -> proven expired (>30m)
  const oldIso = new Date(Date.now() - 45 * 60_000).toISOString();
  const r2 = await inspect([
    'Error: some undated multiline continuation from earlier boot',
    `[${oldIso}] [Index] Heartbeat ok`,
  ]);
  assert.equal(r2.check.status, 'ok');

  // 3) Transient background AutoUpdater network timeout behind proxy/VPN stays in history only (Issue #29 & #33)
  const r3 = await inspect([
    `[${nowIso}] [Index] [AutoUpdater] Check/update error: Timeout fetching https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/version.json`,
    `[${nowIso}] [Index] [AutoUpdater] Check/update error:`,
    `[${nowIso}] [Index] [AutoUpdater] Check/update error: AggregateError`,
  ]);
  assert.equal(r3.check.status, 'ok');
  assert.ok(r3.history.some((l) => l.includes('Timeout fetching')), 'network timeout stays in diagnostic history');
});

test('two-way bug report tracking: local save, status poll, unread badge, seen clear, and HMAC follow-up', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-reports-track-'));
  const reportsPath = path.join(dir, 'submitted-reports.json');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const diag = {
    overall: 'warn',
    env: { product: 'antigravity-features+crossmem', crossmemVersion: '1.12.11', hostSource: 'agy', os: 'win32', arch: 'x64', node: 'v24.0.0' },
    checks: [{ id: 'daemons', status: 'ok', summary: 'ok', detail: '' }],
    recentErrors: [],
  };

  let capturedReplyPayload = null;
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/v1/report')) {
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          reportId: body.reportId,
          repo: 'WiseYaroslav28/antigravity-features-v2',
          issueNumber: 23,
          issueUrl: 'https://github.com/WiseYaroslav28/antigravity-features-v2/issues/23',
          replyToken: 'deadbeef00112233445566778899aabb',
          deliveredVia: ['github-issue'],
        }),
      };
    }
    if (u.includes('/v1/report-status')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          state: 'closed',
          locked: false,
          closedAt: '2026-12-15T06:00:00Z',
          replies: [
            { id: 501, role: 'maintainer', author: 'WiseYaroslav28', createdAt: '2026-12-15T06:00:00Z', body: 'Fixed in v5.8.2!' },
          ],
        }),
      };
    }
    if (u.endsWith('/v1/report-reply')) {
      capturedReplyPayload = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          commentId: 502,
          commentUrl: 'https://github.com/WiseYaroslav28/antigravity-features-v2/issues/23#issuecomment-502',
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ ok: false }) };
  };

  const submitted = await submitBugReportToWorker(diag, {
    workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report',
    userNote: 'Warn banner stuck after update',
    reportsPath,
    fetchImpl: mockFetch,
  });
  assert.equal(submitted.ok, true);
  assert.equal(submitted.issueNumber, 23);
  assert.equal(loadSubmittedBugReports({ reportsPath }).length, 1);

  const polled = await checkSubmittedBugReportsStatus({
    workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report',
    reportsPath,
    force: true,
    fetchImpl: mockFetch,
  });
  assert.equal(polled.ok, true);
  assert.equal(polled.unreadCount, 1);
  assert.equal(polled.reports[0].state, 'closed');
  assert.equal(polled.reports[0].replies[0].body, 'Fixed in v5.8.2!');
  assert.equal(getSubmittedBugReportsSummary({ reportsPath }).unreadCount, 1);

  const seen = markBugReportSeen(submitted.reportId, { reportsPath });
  assert.equal(seen.unreadCount, 0);
  assert.equal(getSubmittedBugReportsSummary({ reportsPath }).unreadCount, 0);

  const follow = await sendBugReportFollowup(
    { reportId: submitted.reportId, message: 'Confirmed fixed! Key AIzaSyB1234567890abcdefghijkLMNOPQRS1234' },
    { workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report', reportsPath, fetchImpl: mockFetch },
  );
  assert.equal(follow.ok, true);
  assert.equal(capturedReplyPayload.replyToken, 'deadbeef00112233445566778899aabb');
  assert.doesNotMatch(capturedReplyPayload.message, /AIzaSyB/, 'Follow-up must redact secrets before leaving machine');
  assert.equal(follow.report.replies.length, 2);
});

test('Cloudflare Worker two-way endpoints enforce reportId ownership, maintainer-only comments, and HMAC replyToken', async (t) => {
  const workerPath = path.resolve(ROOT, '..', 'workers', 'bug-report-worker', 'src', 'index.js');
  if (!fs.existsSync(workerPath)) {
    t.skip('Sibling workers/bug-report-worker directory not present');
    return;
  }
  const mod = await import(`file:///${workerPath.replace(/\\/g, '/')}`);
  const prevFetch = globalThis.fetch;
  let createdComments = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/repos/WiseYaroslav28/crossmem/issues') && init.method === 'POST') {
      return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/WiseYaroslav28/crossmem/issues/42' }), { status: 201 });
    }
    if (u.endsWith('/repos/WiseYaroslav28/crossmem/issues/42')) {
      return new Response(JSON.stringify({
        number: 42,
        title: '[Diagnostics abc12345] agy · warn',
        state: 'closed',
        locked: false,
        html_url: 'https://github.com/WiseYaroslav28/crossmem/issues/42',
        updated_at: '2026-12-15T06:00:00Z',
        closed_at: '2026-12-15T06:00:00Z',
      }), { status: 200 });
    }
    if (u.includes('/repos/WiseYaroslav28/crossmem/issues/42/comments') && (!init.method || init.method === 'GET')) {
      return new Response(JSON.stringify([
        { id: 1, user: { login: 'WiseYaroslav28' }, body: 'Fixed in next release!', created_at: '2026-12-15T06:00:00Z' },
        { id: 2, user: { login: 'random-spammer' }, body: 'Click phishing link http://evil.example', created_at: '2026-12-15T06:01:00Z' },
      ]), { status: 200 });
    }
    if (u.endsWith('/repos/WiseYaroslav28/crossmem/issues/42/comments') && init.method === 'POST') {
      const payload = JSON.parse(init.body);
      createdComments.push(payload.body);
      return new Response(JSON.stringify({ id: 3, html_url: 'https://github.com/WiseYaroslav28/crossmem/issues/42#issuecomment-3' }), { status: 201 });
    }
    return new Response('not found', { status: 404 });
  };
  t.after(() => { globalThis.fetch = prevFetch; });

  const env = { GITHUB_REPO: 'WiseYaroslav28/crossmem', GITHUB_TOKEN: 'ghp_testtoken123456789012345678901234' };
  const ctx = { waitUntil() {} };

  // 1. Submit report -> returns issueNumber + HMAC replyToken
  const r1 = await mod.default.fetch(new Request('https://api.crossmem-reports.workers.dev/v1/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reportId: 'abc12345', product: 'crossmem', checks: [{ id: 'daemons', status: 'ok', summary: 'ok' }] }),
  }), env, ctx);
  assert.equal(r1.status, 200);
  const d1 = await r1.json();
  assert.equal(d1.issueNumber, 42);
  assert.ok(d1.replyToken && d1.replyToken.length === 32);

  // 2. Status check with wrong reportId -> 403
  const rWrong = await mod.default.fetch(new Request('https://api.crossmem-reports.workers.dev/v1/report-status?repo=WiseYaroslav28/crossmem&issue=42&reportId=wrong999'), env, ctx);
  assert.equal(rWrong.status, 403);

  // 3. Status check with right reportId -> returns ONLY maintainer reply (blocks random-spammer!)
  const rSt = await mod.default.fetch(new Request('https://api.crossmem-reports.workers.dev/v1/report-status?repo=WiseYaroslav28/crossmem&issue=42&reportId=abc12345'), env, ctx);
  assert.equal(rSt.status, 200);
  const dSt = await rSt.json();
  assert.equal(dSt.state, 'closed');
  assert.equal(dSt.replies.length, 1);
  assert.equal(dSt.replies[0].author, 'WiseYaroslav28');

  // 4. Follow-up reply with invalid token -> 403
  const rBadTok = await mod.default.fetch(new Request('https://api.crossmem-reports.workers.dev/v1/report-reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo: 'WiseYaroslav28/crossmem', issueNumber: 42, reportId: 'abc12345', replyToken: '00000000000000000000000000000000', message: 'spoof' }),
  }), env, ctx);
  assert.equal(rBadTok.status, 403);

  // 5. Follow-up reply with valid HMAC token -> posts scrubbed comment
  const rOk = await mod.default.fetch(new Request('https://api.crossmem-reports.workers.dev/v1/report-reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo: 'WiseYaroslav28/crossmem', issueNumber: 42, reportId: 'abc12345', replyToken: d1.replyToken, message: 'Works great now!' }),
  }), env, ctx);
  assert.equal(rOk.status, 200);
  assert.equal(createdComments.length, 1);
  assert.match(createdComments[0], /### User Follow-up \(`abc12345`\)/);
  assert.match(createdComments[0], /Works great now!/);
});

test('anonymized diagnostic reports include strictly validated uiLang code without PII', () => {
  const b1 = buildAnonymizedBugReport({
    overall: 'warn',
    env: { product: 'crossmem', crossmemVersion: '1.12.12-beta.1', hostSource: 'agy', uiLang: 'zh-CN', os: 'win32', arch: 'x64', node: 'v24.0.0' },
    checks: [{ id: 'daemons', status: 'ok', summary: 'ok', detail: '' }],
    recentErrors: [],
  });
  assert.equal(b1.payload.uiLang, 'zh-CN');
  assert.match(b1.markdown, /\*\*UI Language:\*\* `zh-CN`/);

  const b2 = buildAnonymizedBugReport({
    overall: 'warn',
    env: { product: 'crossmem', hostSource: 'agy', uiLang: 'secret/path/user@mail.com', os: 'win32', arch: 'x64', node: 'v24.0.0' },
    checks: [],
    recentErrors: [],
  });
  assert.equal(b2.payload.uiLang, '');
  assert.doesNotMatch(b2.markdown, /mail\.com/);
});

test('Issue #31: resolveNpmInvocation finds npm-cli.js alongside Node.js even with empty PATH and uses UTF-8 cmd fallback', () => {
  const winCli = 'C:\\Users\\Dev\\AppData\\Local\\Programs\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';
  const r1 = resolveNpmInvocation(['install', '@huggingface/transformers'], {
    platform: 'win32',
    execPath: 'C:\\Users\\Dev\\AppData\\Local\\Programs\\nodejs\\node.exe',
    env: { Path: '' },
    existsSync: (p) => p === winCli,
  });
  assert.equal(r1.strategy, 'node-npm-cli');
  assert.equal(r1.shell, false);
  assert.equal(r1.command, 'C:\\Users\\Dev\\AppData\\Local\\Programs\\nodejs\\node.exe');
  assert.equal(r1.args[0], winCli);
  assert.equal(r1.env.Path, undefined, 'must normalize Windows Path casing into PATH');
  assert.ok(r1.env.PATH.includes('C:\\Users\\Dev\\AppData\\Local\\Programs\\nodejs'));

  const voltaCmd = 'C:\\Users\\Dev\\AppData\\Local\\Volta\\bin\\npm.cmd';
  const r2 = resolveNpmInvocation(['install', '@huggingface/transformers'], {
    platform: 'win32',
    execPath: 'C:\\CustomNode\\node.exe',
    env: { PATH: '', LOCALAPPDATA: 'C:\\Users\\Dev\\AppData\\Local', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    existsSync: (p) => p === voltaCmd,
  });
  assert.equal(r2.strategy, 'win-cmd-path');
  assert.equal(r2.shell, false);
  assert.equal(r2.windowsVerbatimArguments, true);
  assert.match(r2.args[3], /chcp 65001>nul &/);
  assert.ok(r2.args[3].includes(voltaCmd));

  const posixCli = '/opt/homebrew/lib/node_modules/npm/bin/npm-cli.js';
  const r3 = resolveNpmInvocation(['install'], {
    platform: 'darwin',
    execPath: '/opt/homebrew/bin/node',
    env: { PATH: '' },
    existsSync: (p) => p === posixCli,
  });
  assert.equal(r3.strategy, 'node-npm-cli');
  assert.equal(r3.shell, false);
  assert.equal(r3.args[0], posixCli);
});

test('Issue #31: auto-heal installs missing AntiGravity recording hook when recordEnabled is on, while respecting manual disabled flag', async (t) => {
  resetDiagnosticsAutoHealState();
  const db = openDatabase(':memory:');
  const hooksFile = path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
  const prevHooks = fs.existsSync(hooksFile) ? fs.readFileSync(hooksFile, 'utf8') : null;
  t.after(() => {
    db.close();
    resetDiagnosticsAutoHealState();
    if (prevHooks === null) fs.rmSync(hooksFile, { force: true });
    else {
      fs.mkdirSync(path.dirname(hooksFile), { recursive: true });
      fs.writeFileSync(hooksFile, prevHooks, 'utf8');
    }
  });
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.19' }) });
  const baseCfg = {
    chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: true },
    search: { vectorEnabled: false },
  };
  const apps = {
    antigravity: { detected: true, mcpConfigured: true, mcpState: 'configured' },
  };

  // 1) Missing hooks.json after auto-update -> auto-heal installs Stop hook without enabling PreInvocation
  fs.rmSync(hooksFile, { force: true });
  const healed = await runSelfDiagnostics({
    db, dbPath: ':memory:', cfg: baseCfg, apps, hostSource: 'agy',
    skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch,
  });
  assert.equal(healed.checks.find((c) => c.id === 'ide_integration').status, 'ok');
  assert.ok(healed.autoHeal.resolvedIds.includes('ide_integration'));
  const installed = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
  assert.equal(installed['crossmem-radar']?.enabled, true);
  assert.ok(Array.isArray(installed['crossmem-radar']?.Stop) && installed['crossmem-radar'].Stop.length === 1);
  assert.equal(installed['crossmem-radar']?.PreInvocation, undefined);

  // 2) Manually disabled crossmem-radar (enabled: false) -> auto-heal respects user choice (preserveDisabled)
  resetDiagnosticsAutoHealState();
  fs.writeFileSync(hooksFile, JSON.stringify({ 'crossmem-radar': { enabled: false } }, null, 2), 'utf8');
  await runSelfDiagnostics({
    db, dbPath: ':memory:', cfg: baseCfg, apps, hostSource: 'agy',
    skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch,
  });
  const afterManual = JSON.parse(fs.readFileSync(hooksFile, 'utf8'));
  assert.equal(afterManual['crossmem-radar']?.enabled, false);
});

test('Issue #32: missing vectors.db is 1-click fixable, auto-heals when cached, stays ok while busy, and ignores agy CLI sign-in quota notice', async (t) => {
  const { openDatabase } = await import('../src/db.js');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue32-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  const missingVecPath = path.join(tmpDir, 'vectors.db');
  const fakeLogPath = path.join(tmpDir, 'features_v2.log');
  fs.writeFileSync(
    fakeLogPath,
    `[${new Date().toISOString()}] [Index] [Quota] agy usage failed (#1, backoff 1m): Error: Please sign in to view account usage. Launch the CLI without arguments to sign in.\n`,
    'utf8',
  );
  const db = openDatabase(dbPath);
  t.after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
    resetDiagnosticsAutoHealState();
  });

  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '5.8.10-beta.2' }) });
  const apps = { antigravity: { detected: true, mcpConfigured: true, featuresInstalled: true } };
  const cfg = {
    search: { vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'gemma2' },
    chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: false },
  };

  // 1) Runtime/model NOT cached yet -> sqlite:warn MUST expose fixable: true, repairAction: 'build_vectors', actionKind: 'repair'
  //    and recent_logs must NOT flag the agy CLI sign-in quota notice as an active error.
  resetDiagnosticsAutoHealState();
  const rMissing = await runSelfDiagnostics({
    db, dbPath, cfg, apps, hostSource: 'agy',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: false, phase: 'idle', runtimeInstalled: false, modelCached: false, indexedDocs: 0 },
    extraLogPaths: [fakeLogPath],
    skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch,
  });
  const sqlMissing = rMissing.checks.find((c) => c.id === 'sqlite');
  assert.equal(sqlMissing.status, 'warn');
  assert.equal(sqlMissing.fixable, true);
  assert.equal(sqlMissing.repairAction, 'build_vectors');
  assert.equal(sqlMissing.actionKind, 'repair');
  assert.equal(rMissing.checks.find((c) => c.id === 'recent_logs').status, 'ok');

  // 2) While vector build is actively busy -> sqlite check does NOT show false warning
  const rBusy = await runSelfDiagnostics({
    db, dbPath, cfg, apps, hostSource: 'agy',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: true, phase: 'indexing', runtimeInstalled: true, modelCached: true, indexedDocs: 0 },
    skipCodexTrustProbe: true, autoHeal: false, fetchImpl: okFetch,
  });
  assert.equal(rBusy.checks.find((c) => c.id === 'sqlite').status, 'ok');

  // 3) When runtime + model ARE already cached -> auto-heal kicks off build automatically and clears sqlite warn
  resetDiagnosticsAutoHealState();
  const autoBuilds = [];
  const rAuto = await runSelfDiagnostics({
    db, dbPath, cfg, apps, hostSource: 'agy',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: false, phase: 'idle', runtimeInstalled: true, modelCached: true, indexedDocs: 0 },
    syncVectorIndexImpl: async (_bgDb, opts) => { autoBuilds.push(opts); },
    skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch,
  });
  assert.equal(rAuto.checks.find((c) => c.id === 'sqlite').status, 'ok');
  assert.ok(rAuto.autoHeal.resolvedIds.includes('sqlite'));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(autoBuilds.length, 1);

  // 4) Explicit 1-click runSelfRepair triggers background syncVectorIndex even before model is cached
  const repairBuilds = [];
  const rep = await runSelfRepair({
    db, dbPath, cfg, hostSource: 'agy',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: false, phase: 'idle', runtimeInstalled: false, modelCached: false },
    syncVectorIndexImpl: async (_bgDb, opts) => { repairBuilds.push(opts); },
    skipHookSync: true, reloadAgy: false, fetchImpl: okFetch,
  });
  assert.ok(rep.actions.some((a) => /vector index build/i.test(a)));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(repairBuilds.length, 1);
});

test('Systemic Diagnostics Audit: CLI auth required (agy/codex/claude), Ollama health, OpenAI-compat checks & 12-lang summaryKey', async () => {
  const { recordCliAuthStatus, resetCliAuthStateForTests, isCliAuthErrorMessage } = await import('../src/cli_pool.js');
  const db = openDatabase(':memory:');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-sys-diag-'));
  const agyLog = path.join(tmpDir, 'features_v2.log');
  fs.writeFileSync(agyLog, `[${new Date().toISOString()}] [Index] [Quota] agy usage failed (#1, backoff 1m): Error: Please sign in to view account usage. Launch the CLI without arguments to sign in.\n`, 'utf8');

  assert.equal(isCliAuthErrorMessage('Please sign in to view account usage.'), true);
  assert.equal(isCliAuthErrorMessage('codex login required (HTTP 401)'), true);
  assert.equal(isCliAuthErrorMessage('Normal model output OK'), false);

  const mkFetch = ({ agyStatus = { version: '5.8.10-beta.2', agyCliAuthState: 'unknown' }, ollamaModels = null, ollamaFail = false } = {}) => async (url) => {
    const u = String(url);
    if (u.includes('/api/daemon/health')) return { ok: true, status: 200, async json() { return { ok: true }; } };
    if (u.includes('/status')) return { ok: true, status: 200, async json() { return agyStatus; } };
    if (u.includes('/api/tags')) {
      if (ollamaFail) throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
      return { ok: true, status: 200, async json() { return { models: ollamaModels || [] }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };

  try {
    resetCliAuthStateForTests();
    const baseAgyCfg = {
      chronicle: { provider: 'cli:agy', recordEnabled: true, routing: { enabled: true, cliEnabled: ['agy'], priority: ['cli:agy'] } },
      search: { vectorEnabled: false },
    };
    const installedAgy = {
      agy: { id: 'agy', installed: true, defaultModel: 'gemini-4-hydrogen-low', authRequired: false, authCommand: 'agy login' },
      codex: { id: 'codex', installed: true, defaultModel: '', authRequired: false, authCommand: 'codex login' },
      claude: { id: 'claude', installed: true, defaultModel: 'haiku', authRequired: false, authCommand: 'claude login' },
      gemini: { id: 'gemini', installed: false, defaultModel: '', authRequired: false, authCommand: 'gemini' },
    };

    // 1) AGY daemon reports agyCliAuthState='sign_in_required' -> ai_providers MUST be error with actionable localized summaryKey
    const rAgyDaemon = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: baseAgyCfg, hostSource: 'agy',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { geminiKeys: [], recentCalls: [] },
      cliToolsOverride: installedAgy,
      fetchImpl: mkFetch({ agyStatus: { version: '5.8.10-beta.2', agyCliAuthState: 'sign_in_required', agyCliAuthRequired: true } }),
    });
    const ai1 = rAgyDaemon.checks.find((c) => c.id === 'ai_providers');
    assert.equal(ai1.status, 'error');
    assert.equal(ai1.summaryKey, 'diagSumProvIssues');
    assert.equal(ai1.actionKind, 'open_models');
    assert.equal(ai1.summaryParams.issues[0].key, 'diagProvCliSignIn');
    assert.equal(ai1.summaryParams.issues[0].params.cmd, 'agy login');

    // 2) Historical log has 'Please sign in' while daemon state is 'unknown' -> STILL catches unauthenticated cli:agy!
    const rAgyLog = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: baseAgyCfg, hostSource: 'agy',
      extraLogPaths: [agyLog], autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { geminiKeys: [], recentCalls: [] },
      cliToolsOverride: installedAgy,
      fetchImpl: mkFetch({ agyStatus: { version: '5.8.10-beta.2', agyCliAuthState: 'unknown' } }),
    });
    const ai2 = rAgyLog.checks.find((c) => c.id === 'ai_providers');
    assert.equal(ai2.status, 'error');
    assert.equal(ai2.summaryParams.issues[0].key, 'diagProvCliSignIn');

    // 3) Once AGY daemon verifies sign-in ('ok'), stale log hint clears automatically
    const rAgyOk = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: baseAgyCfg, hostSource: 'agy',
      extraLogPaths: [agyLog], autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { geminiKeys: [], recentCalls: [] },
      cliToolsOverride: installedAgy,
      fetchImpl: mkFetch({ agyStatus: { version: '5.8.10-beta.2', agyCliAuthState: 'ok', agyCliAuthRequired: false } }),
    });
    const ai3 = rAgyOk.checks.find((c) => c.id === 'ai_providers');
    assert.equal(ai3.status, 'ok');
    assert.equal(ai3.summaryKey, 'diagSumProvRoute');

    // 4) Codex CLI auth failure via cli_pool status -> flags codex login; clears on ok
    recordCliAuthStatus('codex', false, 'Not logged in. Please run codex login');
    const codexCfg = {
      chronicle: { provider: 'cli:codex', recordEnabled: true, routing: { enabled: false } },
      search: { vectorEnabled: false },
    };
    const rCodexErr = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: codexCfg, hostSource: 'codex',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { geminiKeys: [], recentCalls: [] },
      cliToolsOverride: installedAgy,
      fetchImpl: mkFetch(),
    });
    const aiCdx = rCodexErr.checks.find((c) => c.id === 'ai_providers');
    assert.equal(aiCdx.status, 'error');
    assert.equal(aiCdx.summaryParams.issues[0].key, 'diagProvCliSignIn');
    assert.equal(aiCdx.summaryParams.issues[0].params.cmd, 'codex login');
    recordCliAuthStatus('codex', true);

    // 5) Ollama offline vs missing model vs installed model
    const ollamaCfg = {
      chronicle: { provider: 'ollama', liveModel: 'qwen3:14b', recordEnabled: true, routing: { enabled: false } },
      search: { vectorEnabled: false },
    };
    const rOlOff = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: ollamaCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { ollamaUrl: 'http://127.0.0.1:11434', recentCalls: [] },
      fetchImpl: mkFetch({ ollamaFail: true }),
    });
    assert.equal(rOlOff.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvOllamaOffline');

    const rOlNoModel = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: ollamaCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { ollamaUrl: 'http://127.0.0.1:11434', recentCalls: [] },
      fetchImpl: mkFetch({ ollamaModels: [{ name: 'llama3.1:8b' }] }),
    });
    assert.equal(rOlNoModel.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvOllamaNoModel');

    const rOlOk = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: ollamaCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { ollamaUrl: 'http://127.0.0.1:11434', recentCalls: [] },
      fetchImpl: mkFetch({ ollamaModels: [{ name: 'qwen3:14b' }] }),
    });
    assert.equal(rOlOk.checks.find((c) => c.id === 'ai_providers').status, 'ok');

    // 6) OpenAI-compat: missing Base URL, missing remote API key, local URL without key OK, and recent 401 auth error
    const oaiCfg = {
      chronicle: { provider: 'openai-compat', liveModel: 'gpt-4.1-mini', recordEnabled: true, routing: { enabled: false } },
      search: { vectorEnabled: false },
    };
    const rNoUrl = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: oaiCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { openaiBaseUrl: '', openaiApiKey: '', recentCalls: [] },
      fetchImpl: mkFetch(),
    });
    assert.equal(rNoUrl.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvMissingUrl');

    const rNoKey = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: oaiCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { openaiBaseUrl: 'https://api.example.com/v1', openaiApiKey: '', recentCalls: [] },
      fetchImpl: mkFetch(),
    });
    assert.equal(rNoKey.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvMissingKey');

    const rLocalOk = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: oaiCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: { openaiBaseUrl: 'http://127.0.0.1:1234/v1', openaiApiKey: '', recentCalls: [] },
      fetchImpl: mkFetch(),
    });
    assert.equal(rLocalOk.checks.find((c) => c.id === 'ai_providers').status, 'ok');

    const rAuth401 = await runSelfDiagnostics({
      db, dbPath: ':memory:', cfg: oaiCfg, hostSource: 'webui',
      autoHeal: false, skipCodexTrustProbe: true,
      providersOverride: {
        openaiBaseUrl: 'https://api.example.com/v1',
        openaiApiKey: 'sk-test-123456',
        recentCalls: [{ ts: Date.now() - 10_000, model: 'openai-compat:gpt-4.1-mini', ok: false, status: 401, error: 'Unauthorized' }],
      },
      fetchImpl: mkFetch(),
    });
    assert.equal(rAuth401.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvAuthErr');

    // 7) UI parity contract: header snapshot dismiss sig uses formatDiagSummary (identical to settings banner!)
    const uniSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'unified_ui.js'), 'utf8');
    assert.ok(uniSrc.includes("formatDiagSummary(pri, t('diagAlertBanner'))"), 'unified_ui.js must compute dismiss signature via formatDiagSummary');
    const setSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'settings.js'), 'utf8');
    assert.ok(setSrc.includes('diag-item-models-'), 'settings.js diagnostics list must expose inline open_models button');
    assert.ok(setSrc.includes('data-cli-auth-warn'), 'settings.js CLI cards must surface authRequired warning badge');
  } finally {
    resetCliAuthStateForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    db.close();
  }
});

test('Issue #12: per-IDE module toggles persist & halt Chronicle/Compact, and task routing supports Off for every role', async () => {
  const { normalizeRoutingConfig, resolveTaskEngineChain, runAsyncCrystallizer } = await import('../src/providers.js');
  const { hasCompactProvider } = await import('../src/profile_api.js');
  const { processCompletedTurns } = await import('../src/chronicle_turns.js');
  const { evaluateIdleConsolidation } = await import('../src/chronicle_sleep.js');
  const { patchIdeProfile, resolveEffectiveConfig, loadConfig } = await import('../src/config.js');
  const { analyzeCompact } = await import('../src/compact_api.js');

  // 1) Task routing "Off" stops the selected role without falling through to priority/CLI/base provider
  const norm = normalizeRoutingConfig({
    enabled: false,
    cliEnabled: ['claude'],
    priority: ['cli:claude', 'byok-gemini'],
    byTask: { chronicle: 'off', compact: 'cli:claude', historySync: 'off', radar: 'off' },
  });
  assert.equal(norm.enabled, true);
  assert.equal(norm.byTask.chronicle, 'off');
  assert.equal(norm.byTask.historySync, 'off');
  assert.equal(norm.byTask.radar, 'off');
  assert.equal(norm.byTask.compact, 'cli:claude');

  const cfgOffChr = {
    chronicle: {
      provider: 'cli:claude',
      recordEnabled: true,
      autoSleepDeep: true,
      routing: norm,
    },
    modules: { projectMemoryEnabled: true, smartCompactEnabled: true },
  };
  assert.deepEqual(resolveTaskEngineChain(cfgOffChr, 'chronicle').chain, []);
  assert.deepEqual(resolveTaskEngineChain(cfgOffChr, 'history-sync').chain, []);
  assert.deepEqual(resolveTaskEngineChain(cfgOffChr, 'radar').chain, []);
  assert.deepEqual(resolveTaskEngineChain(cfgOffChr, 'compact').chain, ['cli:claude', 'byok-gemini']);
  assert.equal(hasCompactProvider(cfgOffChr), true);

  // Turning compact off disables hasCompactProvider even when base provider is set
  const cfgOffCmp = {
    ...cfgOffChr,
    chronicle: { ...cfgOffChr.chronicle, routing: { ...norm, byTask: { ...norm.byTask, compact: 'off' } } },
  };
  assert.deepEqual(resolveTaskEngineChain(cfgOffCmp, 'compact').chain, []);
  assert.equal(hasCompactProvider(cfgOffCmp), false);

  // 2) Module toggles persist per-IDE (e.g. Claude Code profile) and override top-level true defaults
  patchIdeProfile('claude', { modules: { projectMemoryEnabled: true, smartCompactEnabled: true } });
  patchIdeProfile('claude', { modules: { projectMemoryEnabled: false, smartCompactEnabled: false } });
  const claudeEff = resolveEffectiveConfig(loadConfig(), 'claude');
  assert.equal(claudeEff.modules.projectMemoryEnabled, false);
  assert.equal(claudeEff.modules.smartCompactEnabled, false);

  // 3) Disabling projectMemoryEnabled halts crystallizer, turn processor, and deep sleep
  const db = openDatabase(':memory:');
  try {
    const cfgModOff = {
      chronicle: { provider: 'cli:claude', recordEnabled: true, autoSleepDeep: true, routing: { enabled: true, cliEnabled: ['claude'], priority: ['cli:claude'] } },
      modules: { projectMemoryEnabled: false, smartCompactEnabled: false },
    };
    const crystRes = await runAsyncCrystallizer(db, cfgModOff, { projectKey: 'proj-1', sessionUid: 'claude:s1', source: 'claude' });
    assert.equal(crystRes.ok, false);
    assert.equal(crystRes.skipped, 'record_disabled');

    const turnRes = await processCompletedTurns(db, cfgModOff, { sessionUid: 'claude:s1', source: 'claude' });
    assert.equal(turnRes.ok, false);
    assert.equal(turnRes.reason, 'record_disabled');

    const sleepPlan = evaluateIdleConsolidation(db, cfgModOff, {
      nowMs: Date.now() + 3_600_000,
      uptimeMs: 3_600_000,
      idleMs: 3_600_000,
      minIdleDeepMs: 1,
      minChangedDeep: 0,
      minDeepIntervalMs: 1,
    });
    assert.equal(sleepPlan.runDeep, false);
    assert.equal(sleepPlan.deepSkipReason, 'provider_off');

    // Disabling smartCompactEnabled prevents AI calls in analyzeCompact (falls back cleanly to offline)
    db.prepare(`INSERT INTO projects (project_key, label, updated_at) VALUES ('proj-1', 'Proj', ?)`).run(new Date().toISOString());
    db.prepare(`INSERT INTO sessions (session_uid, source, native_id, project_key, title, file_path, turn_count, is_subagent, last_activity_at) VALUES ('claude:s1', 'claude', 's1', 'proj-1', 'Test', '/tmp/s1.jsonl', 2, 0, ?)`).run(new Date().toISOString());
    db.prepare(`INSERT INTO messages (session_uid, turn_index, role, text, created_at) VALUES ('claude:s1', 0, 'user', 'Hello', ?), ('claude:s1', 1, 'assistant', 'Hi there', ?)`).run(new Date().toISOString(), new Date().toISOString());
    const cmpRes = await analyzeCompact(db, cfgModOff, { sessionUid: 'claude:s1', hostSource: 'claude', useAi: true });
    assert.equal(cmpRes.ok, true);
    assert.equal(Boolean(cmpRes.usedLlm), false);
    assert.equal(cmpRes.mode, 'offline');
  } finally {
    db.close();
  }

  // 4) UI + transport contract: Modules/Search pass targetIde, task selectors include roleOff, http_adapter preserves lastHost
  const setSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'settings.js'), 'utf8');
  assert.ok(setSrc.includes("['off', t('roleOff')]"), 'settings.js task selectors must offer Off option');
  assert.ok(setSrc.includes('const targetPatch = ideNames[activeHostKey] ? { targetIde: activeHostKey } : {};'),
    'settings.js Modules toggles must pass targetIde for per-IDE persistence');
  const httpSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'http_adapter.js'), 'utf8');
  assert.ok(httpSrc.includes('const effTarget = patch.targetIde || lastHost;'), 'http_adapter.js must forward active host as default targetIde');
});

test('Issue #35: honest region/VPN diagnostics for Gemini API & AGY CLI, clean offline logs, and 12-lang completeness strings', async (t) => {
  const db = openDatabase(':memory:');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue35-'));
  const agyLog = path.join(tmpDir, 'features_v2.log');
  fs.writeFileSync(
    agyLog,
    `[${new Date().toISOString()}] [Index] [Quota] agy usage failed (#1, backoff 1m): Error: Eligibility check failed: Post "https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist": User location is not supported for the API use.\n`,
    'utf8',
  );
  t.after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
    resetDiagnosticsAutoHealState();
  });

  const okFetch = async (url) => {
    const u = String(url);
    if (u.includes('/status')) return { ok: true, status: 200, json: async () => ({ ok: true, version: '5.8.19-beta.1', agyCliAuthState: 'region_blocked' }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.25-beta.1' }) };
  };
  const baseApps = {
    antigravity: { detected: true, mcpConfigured: true, featuresInstalled: true },
    codex: { detected: true, mcpConfigured: false },
  };

  // 1) Offline mode + AGY Eligibility check failed in logs -> recent_logs stays ok & ai_providers stays ok (offline)
  const rOffline = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', apps: baseApps,
    cfg: { chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: false }, search: { vectorEnabled: false } },
    extraLogPaths: [agyLog],
    skipCodexTrustProbe: true, autoHeal: false, fetchImpl: okFetch,
  });
  assert.equal(rOffline.checks.find((c) => c.id === 'recent_logs').status, 'ok');
  assert.equal(rOffline.checks.find((c) => c.id === 'ai_providers').status, 'ok');
  assert.equal(rOffline.checks.find((c) => c.id === 'ide_integration').status, 'ok');

  // 2) Enabled Gemini key blocked by Google region -> honest error + geminiBroken: true + diagProvGeminiRegionErr
  const rGemRegion = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', apps: baseApps,
    cfg: { chronicle: { provider: 'byok-gemini', recordEnabled: true }, search: { vectorEnabled: false } },
    providersOverride: {
      geminiKeys: [{ id: 'k1', label: 'Primary', key: 'AIzaSyFakeTestKey12345', disabled: false, lastError: 'HTTP 400 FAILED_PRECONDITION: User location is not supported for the API use.' }],
      recentCalls: [],
    },
    skipCodexTrustProbe: true, autoHeal: false, fetchImpl: okFetch,
  });
  const aiGemRegion = rGemRegion.checks.find((c) => c.id === 'ai_providers');
  assert.equal(aiGemRegion.status, 'error');
  assert.equal(aiGemRegion.geminiBroken, true);
  assert.equal(aiGemRegion.summaryParams.issues[0].key, 'diagProvGeminiRegionErr');

  // 3) Enabled Gemini key unreachable from background node.exe (split-tunnel VPN) -> honest error + geminiBroken: true + diagProvGeminiNetErr
  const rGemNet = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', apps: baseApps,
    cfg: { chronicle: { provider: 'byok-gemini', recordEnabled: true }, search: { vectorEnabled: false } },
    providersOverride: {
      geminiKeys: [{ id: 'k1', label: 'Primary', key: 'AIzaSyFakeTestKey12345', disabled: false, lastError: 'TypeError: fetch failed (ETIMEDOUT)' }],
      recentCalls: [],
    },
    skipCodexTrustProbe: true, autoHeal: false, fetchImpl: okFetch,
  });
  const aiGemNet = rGemNet.checks.find((c) => c.id === 'ai_providers');
  assert.equal(aiGemNet.status, 'error');
  assert.equal(aiGemNet.geminiBroken, true);
  assert.equal(aiGemNet.summaryParams.issues[0].key, 'diagProvGeminiNetErr');

  // 4) Enabled cli:agy when Google blocks agy.exe by region -> honest diagProvAgyRegionErr
  const rAgyRegion = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', apps: baseApps,
    cfg: { chronicle: { provider: 'cli:agy', recordEnabled: true, routing: { enabled: true, cliEnabled: ['agy'], priority: ['cli:agy'] } }, search: { vectorEnabled: false } },
    providersOverride: { geminiKeys: [], recentCalls: [] },
    cliToolsOverride: { agy: { id: 'agy', installed: true, defaultModel: 'default', authRequired: false } },
    extraLogPaths: [agyLog],
    skipCodexTrustProbe: true, autoHeal: false, fetchImpl: okFetch,
  });
  const aiAgyRegion = rAgyRegion.checks.find((c) => c.id === 'ai_providers');
  assert.equal(aiAgyRegion.status, 'error');
  assert.equal(aiAgyRegion.summaryParams.issues[0].key, 'diagProvAgyRegionErr');

  // 5) All 26 new UI strings exist across all 12 locales with zero em/en dashes or spaced hyphens in RU
  const requiredKeys = [
    'diagProvGeminiRegionErr', 'diagProvGeminiNetErr', 'diagProvAgyRegionErr',
    'diagDisableBrokenGeminiBtn', 'diagDisableGeminiDone',
    'quotaRegionBlockedAgy', 'quotaDisableWidgetBtn',
    'compSearchBadge', 'compSearchHintVec', 'compSearchHintRerank', 'compSearchFull',
    'compMemBadge', 'compMemHintOffline', 'compMemHintNoDecision', 'compMemFull', 'compMemErrHint',
    'compCtxBadge', 'compCtxHintOffline', 'compCtxFull', 'compCtxErrHint',
    'compIdeBadge', 'compIdeHintAvailable', 'compIdeFull',
    'compBtnSetupModel', 'compBtnSetupSearch', 'compBtnFixModel',
  ];
  assert.equal(UI_LANGS.length, 12);
  for (const l of UI_LANGS) {
    for (const k of requiredKeys) {
      const val = UI_STRINGS[l.code]?.[k];
      assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing ${l.code}.${k}`);
    }
  }
  for (const k of requiredKeys) {
    const ru = UI_STRINGS.ru[k];
    assert.ok(!ru.includes('—') && !ru.includes('–') && !ru.includes(' - '), `Forbidden dash in ru.${k}: ${ru}`);
  }
});

test('Issue #17: vector auto-bootstrap waits for install, orphan per-IDE vector flag auto-heals, and per-IDE repair works', async (t) => {
  const { maybeAutoBootstrapDefaultOnnxVectors } = await import('../src/vectors.js');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue17-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  const missingVecPath = path.join(tmpDir, 'vectors.db');
  const missingRtDir = path.join(tmpDir, 'vector-runtime');
  const db = openDatabase(dbPath);
  t.after(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
    resetDiagnosticsAutoHealState();
  });

  // 1) maybeAutoBootstrapDefaultOnnxVectors must NOT set vectorEnabled=true before install succeeds,
  //    and must clear a premature v1.12.26 vectorEnabled=true (!vectorUserToggled) when install fails.
  const patchesFail = [];
  const resFail = await maybeAutoBootstrapDefaultOnnxVectors(
    db,
    { search: { vectorEnabled: true, embeddingProvider: 'onnx', vectorModel: 'gemma-2' }, ui: {} },
    {
      force: true,
      runtimeDir: missingRtDir,
      vectorsDbPath: missingVecPath,
      patchConfigFn: (p) => patchesFail.push(p),
      startInstallFn: async () => ({ ok: false, error: 'network_blocked' }),
    },
  );
  assert.equal(resFail.ok, true);
  assert.equal(resFail.started, true);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(patchesFail.some((p) => p?.search?.vectorEnabled === false), 'must self-heal premature vectorEnabled=true');
  assert.equal(patchesFail.some((p) => p?.search?.vectorEnabled === true), false, 'must never enable vectorEnabled on failed install');

  // 2) maybeAutoBootstrapDefaultOnnxVectors sets vectorEnabled=true ONLY after startInstallFn resolves { ok: true }
  const patchesOk = [];
  let readyCalled = false;
  let resolveInstall = null;
  const resOk = await maybeAutoBootstrapDefaultOnnxVectors(
    db,
    { search: { vectorEnabled: false, embeddingProvider: 'onnx', vectorModel: 'gemma-2' }, ui: {} },
    {
      force: true,
      runtimeDir: missingRtDir,
      vectorsDbPath: missingVecPath,
      patchConfigFn: (p) => patchesOk.push(p),
      loadConfigFn: () => ({ search: { vectorEnabled: false }, ui: {} }),
      onReady: () => { readyCalled = true; },
      startInstallFn: () => new Promise((r) => { resolveInstall = r; }),
    },
  );
  assert.equal(resOk.ok, true);
  assert.equal(patchesOk.length, 0, 'must not patch vectorEnabled=true before install resolves');
  resolveInstall({ ok: true, indexedDocs: 12 });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(patchesOk.some((p) => p?.search?.vectorEnabled === true), true, 'must enable vectorEnabled after install succeeds');
  assert.equal(readyCalled, true);

  // 3) Orphaned v1.12.26 config (vectorAutoBootstrapOff=true, root vectorEnabled=false, profiles.opencode.search.vectorEnabled=true)
  //    auto-heals sqlite to ok in runSelfDiagnostics for hostSource='opencode'
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.27-beta.1' }) });
  const apps = { opencode: { detected: true, mcpConfigured: true } };
  resetDiagnosticsAutoHealState();
  const orphanCfg = {
    ui: { vectorAutoBootstrapOff: true, vectorUserToggled: true },
    search: { vectorEnabled: false, embeddingProvider: 'onnx', vectorModel: 'gemma-2' },
    chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: false },
    profiles: { opencode: { search: { vectorEnabled: true } } },
  };
  const rOrphan = await runSelfDiagnostics({
    db, dbPath, cfg: orphanCfg, apps, hostSource: 'opencode',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: false, phase: 'idle', runtimeInstalled: false, modelCached: false, indexedDocs: 0 },
    skipCodexTrustProbe: true, autoHeal: true, fetchImpl: okFetch,
  });
  assert.equal(rOrphan.checks.find((c) => c.id === 'sqlite').status, 'ok');
  assert.ok(rOrphan.autoHeal.resolvedIds.includes('sqlite'));
  assert.ok(rOrphan.autoHeal.actions.some((a) => /orphaned opencode semantic vector/i.test(a)));

  // 4) Explicit runSelfRepair for hostSource='opencode' resolves per-IDE profiles.opencode.search.vectorEnabled=true
  //    even when root search.vectorEnabled=false
  const repairBuilds = [];
  const perIdeCfg = {
    ui: { vectorAutoBootstrapOff: false, vectorUserToggled: true },
    search: { vectorEnabled: false, embeddingProvider: 'onnx', vectorModel: 'gemma-2' },
    chronicle: { provider: 'off', injectMode: 'on_demand', recordEnabled: false },
    profiles: { opencode: { search: { vectorEnabled: true } } },
  };
  const rep = await runSelfRepair({
    db, dbPath, cfg: perIdeCfg, hostSource: 'opencode',
    vectorsDbPath: missingVecPath,
    vectorStatus: { busy: false, phase: 'idle', runtimeInstalled: false, modelCached: false },
    syncVectorIndexImpl: async (_bgDb, opts) => { repairBuilds.push(opts); },
    skipHookSync: true, reloadAgy: false, fetchImpl: okFetch,
  });
  assert.ok(rep.actions.some((a) => /vector index build/i.test(a)));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(repairBuilds.length, 1);
});

test('Issue #38: quota timeout stays warn until genuine recovery, and Codex RPC timeout handles Windows cold start', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue38-'));
  const logFile = path.join(dir, 'features_v2.log');
  const db = openDatabase(':memory:');
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const nowIso = new Date().toISOString();
  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.28' }) });

  // 1) Unrecovered `[Quota] agy usage failed` MUST stay warn (zero masking)
  fs.writeFileSync(logFile, [
    `[${nowIso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
  ].join('\n'), 'utf8');
  const dUnrecovered = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dUnrecovered.checks.find((c) => c.id === 'recent_logs').status, 'warn');

  // 2) Same failure FOLLOWED BY `[Quota] agy usage recovered` clears to ok while preserving history
  fs.writeFileSync(logFile, [
    `[${nowIso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
    `[${nowIso}] [Index] [Quota] agy usage recovered after 1 failure(s).`,
  ].join('\n'), 'utf8');
  const dRecovered = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dRecovered.checks.find((c) => c.id === 'recent_logs').status, 'ok');
  assert.ok(dRecovered.recentErrors.some((l) => l.includes('agy usage failed')));

  // 3) New failure AFTER an earlier recovery MUST re-trigger warn
  fs.writeFileSync(logFile, [
    `[${nowIso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s)`,
    `[${nowIso}] [Index] [Quota] agy usage recovered after 1 failure(s).`,
    `[${nowIso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s)`,
  ].join('\n'), 'utf8');
  const dRelapsed = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dRelapsed.checks.find((c) => c.id === 'recent_logs').status, 'warn');

  // 4) Default Codex hooks RPC timeout accommodates Windows cold-start (~3.6s) without timing out at 3.5s
  if (process.platform === 'win32') {
    assert.ok(DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS >= 8000, `Expected win32 Codex RPC timeout >= 8000ms, got ${DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS}`);
  } else {
    assert.ok(DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS >= 5000, `Expected POSIX Codex RPC timeout >= 5000ms, got ${DEFAULT_CODEX_HOOK_RPC_TIMEOUT_MS}`);
  }

  const codexHome = path.join(dir, 'codex-home');
  fs.mkdirSync(codexHome, { recursive: true });
  const hooksPath = path.join(codexHome, 'hooks.json');
  const stopCmd = 'node crossmem.js hook --event Stop --source codex';
  fs.writeFileSync(hooksPath, JSON.stringify({
    hooks: {
      Stop: [{ hooks: [{ type: 'command', command: stopCmd }] }],
    },
  }), 'utf8');
  const probed = await probeCodexHooksVerification({
    cfg: { chronicle: { injectMode: 'on_demand' } },
    codexHome,
    hooksPath,
    locksDir: dir,
    force: true,
    mockProbe: async () => ({
      ok: true,
      hooks: [{ eventName: 'stop', command: stopCmd, sourcePath: hooksPath, source: 'user', enabled: true, trustStatus: 'trusted' }],
    }),
  });
  assert.equal(probed.state, 'trusted_unverified');
  assert.equal(probed.probeError, '');
});

test('Issue #39 & #40: panelTheme persists per-IDE in antigravity_store, and recent_logs clears AutoUpdater 503 / pre-restart Quota timeout only after genuine recovery', async (t) => {
  const { loadConfig, patchIdeProfile } = await import('../src/config.js');
  const { createAntigravityStore } = await import('../src/antigravity_store.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue39-40-'));
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = path.join(dir, 'cm-home');
  const store = createAntigravityStore({
    settingsFile: path.join(dir, 'legacy-settings.json'),
    bookmarksFile: path.join(dir, 'legacy-bookmarks.json'),
  });
  const logFile = path.join(dir, 'features_v2.log');
  const backupsDir = path.join(dir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const quotaCacheFile = path.join(backupsDir, 'quota-cache.json');
  const db = openDatabase(':memory:');
  t.after(() => {
    try { store.close(); } catch {}
    try { db.close(); } catch {}
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // Issue #39: panelTheme stays isolated per IDE profile and round-trips through antigravity_store
  assert.equal(store.getSettings().toolkitSettings.panelTheme, 'native');
  patchIdeProfile('agy', { ui: { panelTheme: 'crossmem' } });
  const cfgAfterPatch = loadConfig();
  assert.equal(cfgAfterPatch.profiles?.agy?.ui?.panelTheme, 'crossmem');
  assert.equal(cfgAfterPatch.profiles?.codex?.ui?.panelTheme, undefined);
  assert.equal(store.getSettings().toolkitSettings.panelTheme, 'crossmem');
  store.saveSettings({ toolkitSettings: { panelTheme: 'native' } });
  assert.equal(loadConfig().profiles?.agy?.ui?.panelTheme, 'native');
  assert.equal(store.getSettings().toolkitSettings.panelTheme, 'native');

  const okFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.30-beta.1' }) });
  const t1Ms = Date.now() - 120_000;
  const t1Iso = new Date(t1Ms).toISOString();
  const t2Iso = new Date(t1Ms + 30_000).toISOString();

  // Issue #40 (AutoUpdater HTTP 503): unrecovered 503 MUST stay warn (zero masking)
  fs.writeFileSync(logFile, [
    `[${t1Iso}] [Index] [AutoUpdater] Check/update error: HTTP 503 for https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/version.json?cb=1`,
  ].join('\n'), 'utf8');
  const d503Active = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(d503Active.checks.find((c) => c.id === 'recent_logs').status, 'warn');

  // Once a later AutoUpdater check genuinely succeeds, stale 503 clears to ok while staying in recentErrors history
  fs.writeFileSync(logFile, [
    `[${t1Iso}] [Index] [AutoUpdater] Check/update error: HTTP 503 for https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/version.json?cb=1`,
    `[${t2Iso}] [Index] [AutoUpdater] Local version v5.8.23 is up to date (GitHub: v5.8.23, cmp=0).`,
  ].join('\n'), 'utf8');
  const d503Recovered = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(d503Recovered.checks.find((c) => c.id === 'recent_logs').status, 'ok');
  assert.ok(d503Recovered.recentErrors.some((l) => l.includes('HTTP 503')));

  // Issue #40 (Pre-restart Quota timeout): cleared by post-boot `[Quota] agy usage ready`
  fs.writeFileSync(logFile, [
    `[${t1Iso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
    `[${t2Iso}] [Index] [Quota] agy usage ready (snapshot ok).`,
  ].join('\n'), 'utf8');
  const dQuotaReady = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dQuotaReady.checks.find((c) => c.id === 'recent_logs').status, 'ok');

  // Also cleared by sibling backups/quota-cache.json fetchedAt newer than the failure,
  // and re-triggers warn when a newer failure occurs after quota-cache.json fetchedAt
  fs.writeFileSync(logFile, [
    `[${t1Iso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
  ].join('\n'), 'utf8');
  fs.writeFileSync(quotaCacheFile, JSON.stringify({
    fetchedAt: t1Ms + 45_000,
    groups: [{ name: 'gemini', buckets: [] }],
  }), 'utf8');
  const dQuotaCacheOk = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dQuotaCacheOk.checks.find((c) => c.id === 'recent_logs').status, 'ok');

  const t3Iso = new Date(t1Ms + 90_000).toISOString();
  fs.writeFileSync(logFile, [
    `[${t1Iso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
    `[${t3Iso}] [Index] [Quota] agy usage failed (#1, backoff 1m): timeout (20s): Command failed: agy.exe usage --json`,
  ].join('\n'), 'utf8');
  const dQuotaNewFail = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, skipCodexTrustProbe: true, autoHeal: false,
    hostSource: 'agy', extraLogPaths: [logFile], fetchImpl: okFetch,
  });
  assert.equal(dQuotaNewFail.checks.find((c) => c.id === 'recent_logs').status, 'warn');
});

test('Issue #18: Core daemon auto-heal & repair on :39229 plus local Ollama openai-compat diagnostics & JSON 404/reasoning_content', async (t) => {
  const { callJsonLlm } = await import('../src/providers.js');
  const db = openDatabase(':memory:');
  t.after(() => {
    resetDiagnosticsAutoHealState();
    try { db.close(); } catch {}
  });
  resetDiagnosticsAutoHealState();

  // 1) Auto-heal starts :39229 when ensureCoreDaemonImpl succeeds and /api/daemon/health becomes reachable
  let coreUp = false;
  let coreStarts = 0;
  const dynamicFetch = async (url) => {
    const u = String(url);
    if (u.includes('/api/daemon/health')) {
      if (!coreUp) {
        const e = new Error('fetch failed');
        e.cause = { code: 'ECONNREFUSED' };
        throw e;
      }
      return { ok: true, status: 200, async json() { return { ok: true, daemon: 'crossmem-core' }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };
  const dHealed = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, autoHeal: true,
    cfg: { chronicle: { provider: 'off' }, search: { vectorEnabled: false } },
    fetchImpl: dynamicFetch,
    ensureCoreDaemonImpl: async () => {
      coreStarts++;
      coreUp = true;
      return { ok: true, port: 39229, pid: 4242 };
    },
  });
  assert.equal(coreStarts, 1);
  assert.equal(dHealed.checks.find((c) => c.id === 'daemons').status, 'ok');
  assert.ok(dHealed.autoHeal.resolvedIds.includes('daemons'));

  // 2) Honest error signaling (zero masking): if ensureCoreDaemonImpl fails, daemons stays error with start_failed
  resetDiagnosticsAutoHealState();
  coreUp = false;
  const dFailedStart = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, autoHeal: true,
    cfg: { chronicle: { provider: 'off' }, search: { vectorEnabled: false } },
    fetchImpl: dynamicFetch,
    ensureCoreDaemonImpl: async () => ({ ok: false, error: 'bind EACCES 127.0.0.1:39229' }),
  });
  const dmFail = dFailedStart.checks.find((c) => c.id === 'daemons');
  assert.equal(dmFail.status, 'error');
  assert.ok(dmFail.detail.includes('start_failed=bind EACCES 127.0.0.1:39229'));

  // 3) Explicit 1-click runSelfRepair invokes ensureCoreDaemonImpl when :39229 is offline
  resetDiagnosticsAutoHealState();
  coreUp = false;
  let repairStarts = 0;
  const repCore = await runSelfRepair({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, skipHookSync: true,
    cfg: { chronicle: { provider: 'off' }, search: { vectorEnabled: false } },
    fetchImpl: dynamicFetch,
    ensureCoreDaemonImpl: async () => {
      repairStarts++;
      coreUp = true;
      return { ok: true, port: 39229, pid: 4343 };
    },
  });
  assert.equal(repairStarts, 1);
  assert.ok(repCore.actions.some((a) => a.includes('Started CrossMem Core daemon (:39229)')));
  assert.equal(repCore.diagnostics.checks.find((c) => c.id === 'daemons').status, 'ok');

  // 4) Local Ollama via openai-compat (http://127.0.0.1:11434/v1): distinguishes offline vs missing model vs last_error
  const ollamaCompatCfg = {
    chronicle: {
      provider: 'openai-compat',
      activeConnectionId: 'conn_ollama',
      liveModel: 'qwen4:35b-a3b',
      recordEnabled: true,
      routing: { enabled: false },
    },
    search: { vectorEnabled: false },
  };
  const ollamaCompatProv = {
    connections: [{
      id: 'conn_ollama',
      protocol: 'openai-compat',
      label: 'Ollama',
      baseUrl: 'http://127.0.0.1:11434/v1',
      liveModel: 'qwen4:35b-a3b',
    }],
    recentCalls: [
      { ts: Date.now() - 5000, model: 'openai-compat:qwen4:35b-a3b', ok: false, status: 500, error: 'model crashed: OOM' },
      { ts: Date.now() - 10000, model: 'openai-compat:qwen4:35b-a3b', ok: false, status: 500, error: 'model crashed: OOM' },
    ],
  };
  const mkOllamaCompatFetch = ({ offline = false, models = [] } = {}) => async (url) => {
    const u = String(url);
    if (u.includes('/api/daemon/health')) return { ok: true, status: 200, async json() { return { ok: true }; } };
    if (u.includes('/api/tags')) {
      if (offline) throw new Error('connect ECONNREFUSED 127.0.0.1:11434');
      return { ok: true, status: 200, async json() { return { models }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };
  const dOlCompatOff = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, autoHeal: false,
    cfg: ollamaCompatCfg, providersOverride: ollamaCompatProv,
    fetchImpl: mkOllamaCompatFetch({ offline: true }),
  });
  assert.equal(dOlCompatOff.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvOllamaOffline');

  const dOlCompatMissing = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, autoHeal: false,
    cfg: ollamaCompatCfg, providersOverride: ollamaCompatProv,
    fetchImpl: mkOllamaCompatFetch({ models: [{ name: 'qwen3:14b' }] }),
  });
  assert.equal(dOlCompatMissing.checks.find((c) => c.id === 'ai_providers').summaryParams.issues[0].key, 'diagProvOllamaNoModel');

  const dOlCompatRecentErr = await runSelfDiagnostics({
    db, dbPath: ':memory:', apps: {}, hostSource: 'codex', skipCodexTrustProbe: true, autoHeal: false,
    cfg: ollamaCompatCfg, providersOverride: ollamaCompatProv,
    fetchImpl: mkOllamaCompatFetch({ models: [{ name: 'qwen4:35b-a3b' }] }),
  });
  const aiRecent = dOlCompatRecentErr.checks.find((c) => c.id === 'ai_providers');
  assert.equal(aiRecent.status, 'warn');
  assert.equal(aiRecent.summaryParams.issues[0].key, 'diagProvRecentFail');
  assert.ok(aiRecent.detail.includes('last_error=model crashed: OOM'));

  // 5) callJsonLlm preserves structured JSON 404 from /v1/chat/completions instead of clobbering with /chat/completions
  const callsSeen = [];
  const res404 = await callJsonLlm(
    { chronicle: { provider: 'openai-compat', activeConnectionId: 'conn_o', liveModel: 'qwen4:35b-a3b', routing: { enabled: false } } },
    'Return JSON',
    'ping',
    5000,
    {
      providersOverride: {
        connections: [{ id: 'conn_o', protocol: 'openai-compat', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434', liveModel: 'qwen4:35b-a3b' }],
      },
      fetchImpl: async (url) => {
        callsSeen.push(String(url));
        if (String(url).endsWith('/v1/chat/completions')) {
          const body = JSON.stringify({ error: { message: "model 'qwen4:35b-a3b' not found" } });
          return {
            ok: false, status: 404,
            headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json' : '') },
            clone() { return { async text() { return body; } }; },
            async text() { return body; },
          };
        }
        return {
          ok: false, status: 404,
          headers: { get: () => 'text/plain' },
          async text() { return '404 page not found'; },
        };
      },
    },
  );
  assert.equal(res404.ok, false);
  assert.deepEqual(callsSeen, ['http://127.0.0.1:11434/v1/chat/completions']);
  assert.ok(res404.detail.includes("model 'qwen4:35b-a3b' not found"));

  // 6) callJsonLlm extracts JSON from reasoning_content when content is empty on thinking models
  const resThink = await callJsonLlm(
    { chronicle: { provider: 'openai-compat', activeConnectionId: 'conn_o', liveModel: 'qwen4:35b-a3b', routing: { enabled: false } } },
    'Return JSON',
    'ping',
    5000,
    {
      providersOverride: {
        connections: [{ id: 'conn_o', protocol: 'openai-compat', label: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', liveModel: 'qwen4:35b-a3b' }],
      },
      fetchImpl: async () => ({
        ok: true, status: 200,
        headers: { get: () => 'application/json' },
        async text() {
          return JSON.stringify({
            choices: [{ message: { content: '', reasoning_content: 'Thinking...\n{"ok":true,"answer":42}' }, finish_reason: 'stop' }],
          });
        },
      }),
    },
  );
  assert.equal(resThink.ok, true);
  assert.deepEqual(resThink.json, { ok: true, answer: 42 });
});
