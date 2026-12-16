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

test('neighbor-only IDE warning sets secondaryOnly without failing overall health', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const d = await runSelfDiagnostics({
    db, dbPath: ':memory:', hostSource: 'agy', skipCodexTrustProbe: true, autoHeal: false,
    apps: {
      agy: { detected: true, mcpConfigured: true, featuresDetected: false, configReadMode: 'modern' },
      claude: { detected: true, mcpConfigured: false },
    },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, version: '1.12.8' }) }),
  });
  const ide = d.checks.find((c) => c.id === 'ide_integration');
  assert.equal(ide.status, 'warn');
  assert.equal(ide.secondaryOnly, true);
  assert.equal(d.overall, 'ok');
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

  // 3) Transient background AutoUpdater network timeout behind proxy/VPN stays in history only (Issue #29)
  const r3 = await inspect([
    `[${nowIso}] [Index] [AutoUpdater] Check/update error: Timeout fetching https://raw.githubusercontent.com/WiseYaroslav28/antigravity-features-v2/main/version.json`,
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
