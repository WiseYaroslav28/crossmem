import './isolate-home.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';
import { getPaths, loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { enqueueIndexJob, indexJobHealth, requestIndexRefresh } from '../src/index_jobs.js';

test('passive overviews never spawn AGY and concurrent model refreshes share one hidden probe', async t => {
  const bin = path.join(process.env.CROSSMEM_HOME, 'test-bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, process.platform === 'win32' ? 'agy.exe' : 'agy'), '');
  const oldPath = process.env.PATH;
  process.env.PATH = bin;
  const pending = [];
  let synchronous = 0;
  t.mock.method(childProcess, 'execFileSync', () => { synchronous++; throw Error('unexpected sync CLI'); });
  t.mock.method(childProcess, 'execFile', (_bin, args, _options, done) => {
    assert.deepEqual(args, ['models']);
    assert.equal(_options.windowsHide, true);
    assert.equal(_options.env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
    pending.push(done);
  });
  syncBuiltinESMExports();
  const bridge = createCrossmemHostBridge({ disableAutoUpdate: true });
  t.after(() => {
    bridge.close();
    process.env.PATH = oldPath;
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const read = () => bridge.handle('getOverview', { isNewEmptyChat: true });
  const results = await Promise.all([read(), read(), read()]);
  assert.ok(results.every(r => r.ok && !r.cliTools.agy.liveModels));
  assert.equal(pending.length, 0);
  const update = bridge.handle('refreshCliStatus');
  const joined = bridge.handle('refreshCliStatus');
  await read();
  assert.equal(synchronous, 0);
  assert.equal(pending.length, 1);
  pending[0](null, 'model-1\tOne\nmodel-2\tTwo\n');
  assert.equal((await update).cliTools.agy.models[0].id, 'model-1');
  assert.equal((await joined).cliTools.agy.models[0].id, 'model-1');
  assert.ok((await read()).cliTools.agy.liveModels);
  const failed = bridge.handle('refreshCliStatus');
  pending[1](Error('offline'));
  assert.ok((await failed).cliTools.agy.liveModels);
  assert.ok((await read()).cliTools.agy.liveModels);
  assert.equal(pending.length, 2);
});

test('a blocked index writer does not hold up snapshots, bookmarks or event delivery', async t => {
  const cfg = loadConfig();
  cfg.ui.firstSeenAt = 1;
  const id = '1ab5ff00-1256-4634-b143-c4bf0c10aef2';
  const sessionUid = 'codex:' + id;
  const home = process.env.CODEX_HOME;
  const dir = path.join(home, 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'rollout-' + id + '.jsonl'), [
    { type: 'session_meta', payload: { id, cwd: home } },
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'test message' }] } },
  ].map(row => JSON.stringify(row) + '\n').join(''));
  cfg.customPaths = { ...cfg.customPaths, codexHome: home };
  const file = getPaths().dbPath;
  const db = openDatabase(file);
  const bridge = createCrossmemHostBridge({ db, config: cfg, disableAutoUpdate: true });
  const writer = new DatabaseSync(file);
  const old = process.env.CROSSMEM_NO_AUTO_SYNC;
  delete process.env.CROSSMEM_NO_AUTO_SYNC;
  t.after(() => {
    if (old === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
    else process.env.CROSSMEM_NO_AUTO_SYNC = old;
    writer.close();
    bridge.close();
    db.close();
  });
  const notices = [];
  writer.exec('BEGIN IMMEDIATE');
  const before = indexJobHealth();
  let scan;
  try {
    const view = await bridge.handle('getOverview', { sessionUid }, uid => notices.push(uid));
    assert.equal(view.activeSession.sessionUid, sessionUid);
    assert.equal(view.activeSession.turnCount, 0);
    assert.ok((await bridge.handle('getChronicle', { sessionUid })).ok);
    assert.ok((await bridge.handle('getBookmarks', { sessionUid })).ok);
    scan = requestIndexRefresh(db, cfg, 'codex');
    assert.ok(scan);
    assert.equal(indexJobHealth().started - before.started, 1);
    assert.equal(indexJobHealth().joined - before.joined, 2);
    assert.equal(indexJobHealth().running, 1);
    assert.deepEqual(notices, []);
  } finally { writer.exec('ROLLBACK'); }
  await scan;
  assert.deepEqual(notices, [sessionUid]);
  assert.equal((await bridge.handle('getOverview', { sessionUid })).activeSession.turnCount, 1);
  assert.equal(indexJobHealth().running, 0);
});

test('index jobs for one file serialize, release on failure and do not block another file', async () => {
  const gate = Promise.withResolvers();
  const active = enqueueIndexJob('a', () => gate.promise);
  const log = [];
  const next = enqueueIndexJob('a', () => log.push('next'));
  await enqueueIndexJob('b', () => log.push('other'));
  assert.deepEqual(log, ['other']);
  gate.reject(Error('worker failure'));
  await assert.rejects(active, /worker failure/);
  await next;
  assert.deepEqual(log, ['other', 'next']);
  assert.equal(indexJobHealth().running, 0);
});
