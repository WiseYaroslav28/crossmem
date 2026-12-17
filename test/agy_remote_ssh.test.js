import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { UI_STRINGS } from '../src/ui_i18n.js';

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const source = read('../src/desktop_ui.js') + '\n' + read('../src/http_adapter.js') + '\n' + read('../src/agy_adapter.js');
const topbar = new URL('../../antigravity-features-v2/src/topbar-ui.js', import.meta.url);

async function mount(kind, argv = []) {
  const requests = [], reachable = new Set(), diagnostics = [];
  const state = { view: 'settings', lang: 'ru', settingsTab: 'maintenance' };
  let adapter, notice;
  const api = { ok: true, overall: 'ok', checks: [], provider: { mode: 'local' } };
  const fetch = async url => {
    const route = new URL(url);
    requests.push(route);
    if (!reachable.has(route.port)) throw TypeError('Failed to fetch');
    return { ok: true, json: async () => ({ ...api }) };
  };
  const document = {
    getElementById() {}, addEventListener() {}, body: { appendChild() {} },
    documentElement: { classList: { contains: () => false } },
    createElement: () => ({
      style: { setProperty() {} }, dataset: {}, setAttribute() {}, offsetWidth: 560,
      attachShadow: () => ({ append(_style, warning) { notice = warning; } }),
    }),
  };
  const window = {
    addEventListener() {}, sshRemote: kind ? { kind } : undefined, CROSSMEM_I18N: { strings: UI_STRINGS },
    mountCrossmemUnifiedUi(value) {
      adapter = value;
      return { state, init() {}, setView() {} };
    },
  };
  const panel = vm.runInNewContext(source + '\nmountAgyCrossmemPanel', {
    URL, URLSearchParams, fetch, window, process: { argv }, document, AbortController,
    installCrossmemUi() {}, innerWidth: 920, innerHeight: 640, getComputedStyle: () => ({}),
  })({
    getActiveConversationId: () => '', getSavedLanguage: () => 'ru', isViewingBtwBranch: () => false,
    toolkit: { closePopovers() {}, getSettings: () => ({}), getLastContextData() {}, usesCoreSettings: () => false },
    updateState: () => ({}), onDiagnostic: report => diagnostics.push(report),
  });
  await panel.open('settings');
  return { adapter, panel, notice, reachable, diagnostics, requests, api, state };
}

test('AGY SSH shows a bridge warning only for blocked transport and recovers without reinstall', async () => {
  for (const [kind, argv] of [['ssh'], [undefined, ['--agy-backend=ssh']]]) {
    const { adapter, panel, notice, reachable, diagnostics, requests, api, state } = await mount(kind, argv);
    assert.equal(panel.remoteSsh, true);
    assert.equal((await adapter.getOverview()).ok, true);
    assert.equal(notice.hidden, false);
    const report = await adapter.getDiagnostics();
    assert.equal(report.overall, 'warn');
    assert.equal(report.checks[0].fixable, false);
    assert.match(report.checks[0].summary, /Remote SSH.*MCP/);
    assert.equal(adapter.repairDiagnostics, undefined);
    assert.equal(adapter.getChronicle, undefined);
    assert.equal(adapter.getTurnJobs, undefined);
    state.view = 'chronicle';
    assert.equal(typeof adapter.getChronicle, 'function');
    state.view = 'settings';
    assert.equal(diagnostics[0], report);
    assert.deepEqual(requests.map(r => r.port), ['39229', '39228', '39229']);
    assert.ok(requests.every(r => r.hostname === '127.0.0.1'));
    reachable.add('39229');
    assert.equal((await adapter.getOverview()).provider.mode, 'local');
    assert.equal(typeof adapter.getTurnJobs, 'function');
    assert.equal(typeof adapter.getChronicle, 'function');
    assert.equal((await adapter.getDiagnostics()).overall, 'ok');
    assert.equal(notice.hidden, false); // Features still unavailable
    reachable.add('39228');
    assert.equal((await adapter.getDiagnostics()).overall, 'ok');
    assert.equal(notice.hidden, true);
    assert.equal(typeof adapter.repairDiagnostics, 'function');
    api.overall = 'error';
    assert.equal((await adapter.getDiagnostics()).overall, 'error');
  }
});

test('AGY local window keeps offline errors even though sshRemote is present', async () => {
  const { adapter, panel, notice } = await mount('local');
  assert.equal(panel.remoteSsh, false);
  await assert.rejects(adapter.getOverview(), /Failed to fetch/);
  await assert.rejects(adapter.getDiagnostics(), /Failed to fetch/);
  assert.equal(notice.hidden, true);
  assert.equal(typeof adapter.repairDiagnostics, 'function');
});

test('AGY titlebar distinguishes blocked SSH requests, healthy bridges and real failures', {
  skip: !fs.existsSync(topbar),
}, async () => {
  const text = read(topbar);
  const part = (name, end) => text.slice(text.indexOf(name), text.indexOf(end, text.indexOf(name)));
  const render = part('function renderVersionState()', '// Mirror the update preferences');
  const readStatus = part('async function readUpdateStatus(signal)', '// Manual check reads manifests');
  const context = {
    panel: { remoteSsh: true }, controlDisposed: false, versionBtn: { classList: {
      remove() {}, add(name) { context.color = name; },
    } },
    topbarActions: { setLabel(_key, text) { context.label = text; } },
    window: { CROSSMEM_I18N: { strings: UI_STRINGS } }, getSavedLanguage: () => 'ru',
    currentLocalVersion: '1', latestGithubVersion: '1', compareSemverClient: () => 0,
    statusFailStreak: 0, setupPending: false, hasRemoteUpdate: false, isUpdatePending: false,
    diagOverall: 'ok', isBusyUpdating: false, serverLangHydrated: true, sshStatusBlocked: false,
    fetch: async () => { throw TypeError('Failed to fetch'); },
  };
  const probe = vm.runInNewContext(render + '\n' + readStatus + '\nreadUpdateStatus', context);
  await probe();
  await probe();
  assert.equal(context.color, 'state-attention');
  assert.match(context.label, /Remote SSH/);
  context.fetch = async () => ({ ok: true, json: async () => ({}) });
  await probe();
  assert.equal(context.color, 'state-ok');
  assert.doesNotMatch(context.label, /Remote SSH/);
  context.fetch = async () => ({ ok: false });
  await probe();
  await probe();
  assert.equal(context.color, 'state-error');
  context.panel.remoteSsh = false;
  context.fetch = async () => { throw TypeError('Failed to fetch'); };
  await probe();
  assert.equal(context.color, 'state-error');
});
