import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setImmediate as yieldTurn } from 'node:timers/promises';
import { saveBookmark } from '../src/bookmarks.js';
import { createChronicleWatcher } from '../src/chronicle_watcher.js';
import { openDatabase } from '../src/db.js';

// Use an empty, temporary CrossMem home even when this file is run directly.
// None of the source directories, native projects or providers are real.
function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-index-'));
  const oldHome = process.env.CROSSMEM_HOME;
  const disabled = process.env.CROSSMEM_NO_AUTO_SYNC;
  process.env.CROSSMEM_HOME = home;
  delete process.env.CROSSMEM_NO_AUTO_SYNC;
  const watchers = [];
  t.after(async () => {
    for (const w of watchers) await w.stop();
    if (oldHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = oldHome;
    if (disabled === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
    else process.env.CROSSMEM_NO_AUTO_SYNC = disabled;
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  });
  const customPaths = Object.fromEntries(['agyBrainDir', 'agySummariesDb', 'agyProjectsDir', 'codexHome', 'claudeConfigDir']
    .map(name => [name, path.join(home, name)]));
  const cfg = {
    customPaths, enabledSources: ['agy', 'codex', 'claude'],
    chronicle: { provider: 'off', recordEnabled: false }, search: { vectorEnabled: false },
  };
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(cfg));
  const uploads = path.join(customPaths.agyBrainDir, 'fixture', '.user_uploaded');
  fs.mkdirSync(uploads, { recursive: true });
  fs.writeFileSync(path.join(uploads, 'local.txt'), 'Example text');
  fs.mkdirSync(customPaths.agyProjectsDir);
  fs.writeFileSync(path.join(customPaths.agyProjectsDir, 'demo.json'), JSON.stringify({ id: 'demo', name: 'Demo' }));
  function create(opts = {}) {
    const w = createChronicleWatcher({ schedule: false, isActive: () => true, ...opts });
    watchers.push(w);
    return w;
  }
  return { create, cfg, dbPath: path.join(home, 'memory.db') };
}

test('a single background pass leaves the event loop free and indexes local project and media metadata', async t => {
  const { create, dbPath } = fixture(t);
  // Worker threads share the daemon's PID but do not own its CLI broker.
  const lock = path.join(path.dirname(dbPath), 'locks', 'cli-broker.json');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, port: 1, token: 'fixture' }));
  const watcher = create();
  const first = watcher.tick();
  await watcher.tick(); // A concurrent tick must not schedule another worker.
  await yieldTurn();
  assert.equal(watcher.getState().indexWorkerActive, true);
  await first;
  const state = watcher.getState();
  assert.equal(state.indexWorkerActive, false);
  assert.equal(state.lastOutcome, 'record_disabled');
  assert.ok(fs.existsSync(lock), 'background indexing removed the broker lock');
  assert.ok(state.lastIndexAt > 0);
  const db = openDatabase(dbPath);
  try {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
    assert.equal(db.prepare("SELECT label FROM projects WHERE project_key='agy:demo'").get().label, 'Demo');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM media_index WHERE file_name='local.txt'").get().n, 1);
  } finally { db.close(); }
});

test('lease loss cancels further work and stop terminates an active worker', async t => {
  const { create } = fixture(t);
  let lease = false;
  const watcher = create({ isActive: () => lease });
  await watcher.tick();
  assert.equal(watcher.getState().lastTickAt, 0);
  lease = true;
  const first = watcher.tick();
  lease = false;
  await first;
  assert.equal(watcher.getState().lastOutcome, 'inactive');
  assert.equal(watcher.getState().lastIndexAt, 0);
  lease = true;
  const running = watcher.tick();
  assert.equal(watcher.getState().indexWorkerActive, true);
  await watcher.stop();
  assert.equal(watcher.getState().indexWorkerActive, false);
  await running;
  await watcher.tick();
  assert.equal(watcher.getState().running, false);
  assert.equal(watcher.getState().lastIndexAt, 0);
});

test('interactive bookmark writes can commit at every lease check between scan transactions', async t => {
  const { create, dbPath } = fixture(t);
  const writer = openDatabase(dbPath);
  try {
    writer.exec('PRAGMA busy_timeout = 0');
    let scanning = false;
    let writes = 0;
    const watcher = create({ isActive: () => {
      // Exercise the same timing as a UI request while the worker waits for
      // permission to take its next write lock. Waiting on SQLite is disabled.
      if (scanning && !writer.prepare('SELECT 1 FROM media_index').get()) {
        const saved = saveBookmark(writer, {
          sessionUid: 'codex:fixture', turnIndex: writes, anchorText: 'Example ' + writes,
        });
        assert.equal(saved.ok, true);
        writes++;
      }
      return true;
    } });
    const running = watcher.tick();
    scanning = true;
    await running;
    scanning = false;
    assert.equal(watcher.getState().lastOutcome, 'record_disabled');
    assert.equal(writes, 5); // Three independent source passes, project links, then media.
    assert.equal(writer.prepare('SELECT COUNT(*) AS n FROM bookmarks').get().n, writes);
  } finally { writer.close(); }
});

test('a failed worker surfaces one error and releases the watcher for another tick', async t => {
  const { create, dbPath } = fixture(t);
  fs.mkdirSync(dbPath); // An invalid SQLite file path, confined to the fixture.
  const messages = [];
  const watcher = create({ log: message => messages.push(message) });
  const running = watcher.tick();
  assert.equal(watcher.getState().indexWorkerActive, true);
  await running;
  assert.match(watcher.getState().lastOutcome, /^err:/);
  assert.equal(messages.length, 1);
  assert.equal(watcher.getState().indexWorkerActive, false);
  assert.equal(watcher.getState().lastIndexAt, 0);
  fs.rmdirSync(dbPath);
  await watcher.tick();
  assert.equal(watcher.getState().lastOutcome, 'record_disabled');
});

test('in-memory services keep one shared connection for all mocked sources', async t => {
  const { create, cfg } = fixture(t);
  const calls = [];
  let connection;
  const watcher = create({ services: {
    getPaths: () => ({ dbPath: ':memory:' }), loadConfig: () => cfg,
    indexAllSources(db, _cfg, opts) { connection = db; calls.push(opts.sources); },
    scanMediaSources(db, _cfg, opts) { assert.equal(db, connection); calls.push(opts.sources); },
  } });
  await watcher.tick();
  assert.equal(watcher.getState().lastOutcome, 'record_disabled');
  assert.deepEqual(calls, [['agy', 'codex', 'claude'], ['agy', 'codex']]);
});
