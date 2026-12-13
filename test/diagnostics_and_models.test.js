import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import {
  buildAnonymizedBugReport,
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
  const src = fs.readFileSync(path.join(ROOT, 'src', 'unified_ui.js'), 'utf8');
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
