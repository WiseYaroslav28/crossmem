import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { configureKiroHooks, getKiroHookStatus, uninstallCrossmemIntegrations } from '../src/setup.js';
import { DEFAULT_CONFIG, getPaths, saveConfig } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { resolveProjectKey } from '../src/project_key.js';
import { saveChronicleCard } from '../src/chronicle.js';

const binScript = fileURLToPath(new URL('../bin/crossmem.js', import.meta.url));
function fixture(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'cm kiro '));
  const previous = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = path.join(cwd, 'cm');
  t.after(() => {
    if (previous == null) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = previous;
    fs.rmSync(cwd, { recursive:true, force:true, maxRetries:5 });
  });
  const hookFile = path.join(cwd, '.kiro', 'hooks', 'crossmem.json');
  const hooks = () => JSON.parse(fs.readFileSync(hookFile, 'utf8'));
  const setup = (mode, recordEnabled) => configureKiroHooks(mode, { hookFile, binScript, createIfMissing:true, recordEnabled });
  return { cwd, hookFile, setup, hooks };
}

test('Kiro v1 file migrates legacy labels, honours disabled hooks and the recording switch', t => {
  const { hookFile, setup, hooks } = fixture(t);
  setup('every_turn', true);
  const doc = hooks();
  assert.deepEqual(Object.keys(doc), ['version','hooks']);
  assert.equal(doc.version, 'v1');
  assert.deepEqual(doc.hooks.map(h => h.trigger), ['UserPromptSubmit','Stop']);
  for (const h of doc.hooks) assert.ok(h.action.command.includes('--event ' + h.trigger + ' --source kiro'));
  assert.equal(getKiroHookStatus(hookFile).injectEnabled, true);
  assert.equal(setup('every_turn', true).changed, false);
  doc.hooks[0].enabled = false;
  fs.writeFileSync(hookFile, JSON.stringify(doc));
  assert.equal(getKiroHookStatus(hookFile).injectEnabled, false);
  assert.equal(getKiroHookStatus(hookFile).hasStop, true);
  for (const h of doc.hooks) {
    const old = h.trigger === 'Stop' ? 'AgentStop' : 'PromptSubmit';
    delete h.enabled;
    h.action.command = h.action.command.replace('--event ' + h.trigger, '--event ' + old);
    h.trigger = old;
  }
  doc.crossmemMode = 'every_turn';
  fs.writeFileSync(hookFile, JSON.stringify(doc));
  const stale = getKiroHookStatus(hookFile);
  assert.equal(stale.needsMigration, true);
  assert.equal(stale.installed, false);
  assert.equal(stale.enabled, false);
  assert.equal(stale.hasStop, false);
  const result = setup('session_start', false);
  assert.deepEqual(JSON.parse(fs.readFileSync(result.backupPath, 'utf8')), doc);
  assert.equal(result.hasStop, false);
  assert.equal(getKiroHookStatus(hookFile).mode, 'session_start');
  assert.deepEqual(hooks().hooks.map(h => h.trigger), ['UserPromptSubmit']);
  setup('on_demand', true);
  assert.deepEqual(hooks().hooks.map(h => h.trigger), ['Stop']);
  assert.equal(getKiroHookStatus(hookFile).mode, 'on_demand');
  assert.equal(setup('on_demand', false).removed, true);
  assert.equal(fs.existsSync(hookFile), false);
});

test('Kiro preserves custom hooks, order and metadata on first setup, update, disable and uninstall', t => {
  const { hookFile, setup, hooks } = fixture(t);
  const a = { name:'Run checks', trigger:'Stop', enabled:false, action:{type:'command', command:'node check.js'} };
  const b = { name:'My custom script', trigger:'Stop', action:{type:'command',
    command:'node crossmem.js hook --event Stop --source kiro'} };
  const original = { version:'v1', owner:{name:'team'}, hooks:[a,b] };
  fs.mkdirSync(path.dirname(hookFile), { recursive:true });
  const raw = '\uFEFF' + JSON.stringify(original);
  fs.writeFileSync(hookFile, raw);
  assert.equal(getKiroHookStatus(hookFile).installed, false);
  assert.equal(setup('on_demand', false).changed, false);
  assert.equal(fs.readFileSync(hookFile, 'utf8'), raw);
  const installed = setup('every_turn', true);
  const [,, prompt, stop] = hooks().hooks;
  assert.deepEqual(hooks().hooks, [a,b,prompt,stop]);
  const mixed = { ...original, hooks:[a,prompt,b,stop,stop] };
  fs.writeFileSync(hookFile, JSON.stringify(mixed));
  const updated = setup('session_start', true);
  assert.notEqual(installed.backupPath, updated.backupPath);
  assert.equal(fs.readFileSync(installed.backupPath, 'utf8'), raw);
  assert.deepEqual(JSON.parse(fs.readFileSync(updated.backupPath, 'utf8')), mixed);
  const current = hooks();
  assert.equal(current.hooks.length, 4);
  assert.deepEqual(current.hooks[0], a);
  assert.deepEqual(current.hooks[2], b);
  assert.equal(getKiroHookStatus(hookFile).mode, 'session_start');
  assert.equal(setup('session_start', true).changed, false);
  const uninstall = dryRun => uninstallCrossmemIntegrations({ cfg:DEFAULT_CONFIG,
    targets:['kiro'], locations:{ kiro:{ hookFile } }, dryRun });
  assert.equal(uninstall(true).removed.hooks.kiro.removed, true);
  assert.deepEqual(hooks(), current);
  setup('on_demand', true);
  assert.deepEqual(hooks().hooks, [a,b,stop]);
  assert.equal(setup('on_demand', false).removed, true);
  assert.deepEqual(hooks(), original);
  setup('every_turn', true);
  assert.equal(uninstall(false).removed.hooks.kiro.removed, true);
  assert.deepEqual(hooks(), original);
  assert.equal(uninstall(false).removed.hooks.kiro.removed, false);
  assert.equal(getKiroHookStatus(hookFile).installed, false);
});

test('Kiro leaves invalid and unknown hook files intact and reports failure even on uninstall', t => {
  const { hookFile, setup } = fixture(t);
  fs.mkdirSync(path.dirname(hookFile), { recursive:true });
  for (const raw of ['', '{invalid', 'null', '{}', '{"version":"v2","hooks":[]}',
    '{"version":"v1","hooks":{}}', '{"version":"v1","hooks":[null]}']) {
    fs.writeFileSync(hookFile, raw);
    assert.equal(getKiroHookStatus(hookFile).ok, false);
    for (const result of [setup('every_turn', true), setup('on_demand', false)]) {
      assert.equal(result.ok, false);
      assert.equal(result.changed, false);
      assert.equal(result.reason, 'kiro-hook-file-invalid');
    }
    const result = uninstallCrossmemIntegrations({ cfg:DEFAULT_CONFIG,
      targets:['kiro'], locations:{ kiro:{ hookFile } } });
    assert.equal(result.ok, false);
    assert.equal(result.removed.hooks.kiro.removed, false);
    assert.equal(fs.readFileSync(hookFile, 'utf8'), raw);
    assert.deepEqual(fs.readdirSync(path.dirname(hookFile)), ['crossmem.json']);
  }
});

test('Kiro generated commands accept CLI V3 stdin and IDE USER_PROMPT in the project root', t => {
  const { cwd, setup, hooks } = fixture(t);
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.enabledSources = ['kiro'];
  Object.assign(cfg.chronicle, { injectMode:'every_turn', recordEnabled:false, provider:'off',
    realtimeStopHook:false, radarEnabled:true, radarSemantic:false });
  saveConfig(cfg);
  const fact = 'Orchid relay uses port 4317, approval code LANTERN';
  const prompt = 'What are the port and approval code for the Orchid relay?';
  const db = openDatabase(getPaths().dbPath);
  try {
    const ws = resolveProjectKey(cwd, { skipGit:true });
    upsertProject(db, ws, cfg);
    const r = saveChronicleCard(db, cfg, { actor:'user', projectKey:ws.projectKey, action:'upsert',
      title:'Orchid relay', kind:'decision', layer2Summary:fact, fullText:fact, source:'kiro',
      sessionUid:'kiro:previous', skipAutoMirror:true });
    assert.ok(r.ok, r.error);
  } finally { db.close(); }
  setup('every_turn', true);
  const [submit, stop] = hooks().hooks;
  const call = (hook, payload, question='') => execSync(hook.action.command, {
    cwd, input: payload ? JSON.stringify(payload) : '', encoding:'utf8', windowsHide:true, timeout:15000,
    env: { ...process.env, HOME:cwd, USERPROFILE:cwd, KIRO_HOME:path.join(cwd,'.kiro'), USER_PROMPT:question,
      KIRO_CONFIG_DIR:path.join(cwd,'.kiro'), CROSSMEM_SKIP_SEMANTIC_RADAR:'1', CROSSMEM_NO_AUTO_SYNC:'1', CROSSMEM_INTERNAL_CALL:'' },
  });
  for (const text of [
    call(submit, { hook_event_name:'UserPromptSubmit', cwd, session_id:'thread', prompt }),
    call(submit, null, prompt),
  ]) {
    assert.ok(text.includes(fact), text);
    assert.ok(!text.trimStart().startsWith('{'));
  }
  assert.equal(call(stop, { hook_event_name:'Stop', cwd, session_id:'thread' }), '');
});
