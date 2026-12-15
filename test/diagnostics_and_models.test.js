import uiBundle from '../src/ui_bundle.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import {
  buildAnonymizedBugReport,
  resetDiagnosticsAutoHealState,
  runSelfDiagnostics,
  runSelfRepair,
  sanitizeForBugReport,
  submitBugReportToWorker,
} from '../src/diagnostics.js';
import { UI_LANGS, UI_STRINGS } from '../src/ui_i18n.js';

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
