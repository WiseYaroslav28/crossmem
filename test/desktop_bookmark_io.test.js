import assert from 'node:assert/strict';
import { test } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { setTimeout as pause } from 'node:timers/promises';
import { openDatabase } from '../src/db.js';
import { buildInjectedTopbarBundle, createCrossmemHostBridge } from '../src/codex_launcher.js';

const record = {
  sessionUid: 'codex:pending-thread', id: 'bm_126088811111002233445566', createOnly: true,
  turnIndex: 3, role: 'user', anchorText: 'Local test', note: 'test note',
};

function makeBridge(db) {
  return createCrossmemHostBridge({
    db, hostSource:'codex',
    get config() { throw Error('A bookmark request must not load config or run indexing.'); },
  });
}

test('a new unindexed chat accepts bookmarks immediately and rejects foreign and stale writes', async t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const { handle } = makeBridge(db);
  const rows = async () => (await handle('getBookmarks', { sessionUid:record.sessionUid })).items;
  assert.deepEqual(await rows(), []);
  const saved = await handle('saveBookmark', record);
  assert.equal(saved.item.id, record.id);
  assert.equal(saved.item.sessionUid, record.sessionUid);
  assert.equal((await handle('getBookmarks',record)).count,1);
  assert.equal((await handle('getBookmarks',{...record,id:'bm_000000'})).count,0);
  assert.equal((await handle('saveBookmark', { ...record, note:'other' })).conflict, true);
  for (const sessionUid of ['agy:foreign','codex:different']) {
    const other = { ...record, createOnly:false, sessionUid };
    assert.equal((await handle('deleteBookmark', other)).ok, false);
    assert.equal((await handle('saveBookmark', other)).ok, false);
  }
  assert.equal((await rows())[0].note, record.note);
  assert.equal((await handle('deleteBookmark', { sessionUid:record.sessionUid, id:record.id })).deleted, true);
  const timedOut = await handle('saveBookmark', { ...record, deadlineAt:Date.now() - 10 });
  assert.equal(timedOut.code,'BOOKMARK_EXPIRED');
  assert.deepEqual(await rows(), []);
  assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n, 0);
});

test('a competing SQLite writer yields to timers, leaves the connection usable and cannot cause a late insert', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-bookmark-lock-'));
  const file = path.join(dir,'test.db');
  const db = openDatabase(file), index = openDatabase(file);
  t.after(() => {
    index.close();
    db.close();
    fs.rmSync(dir, { recursive:true, force:true, maxRetries:3 });
  });
  const { handle } = makeBridge(db);
  db.exec('PRAGMA busy_timeout=1828');
  index.exec('BEGIN IMMEDIATE');
  const waiting = handle('saveBookmark', record);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 1828);
  assert.equal((await handle('getBookmarks', record)).count, 0);
  await pause(70);
  index.exec('COMMIT');
  assert.equal((await waiting).ok,true);
  const remove = { id:record.id, sessionUid:record.sessionUid };
  assert.equal((await handle('deleteBookmark',remove)).deleted, true);
  index.exec('BEGIN IMMEDIATE');
  const result = await handle('saveBookmark', { ...record, deadlineAt:Date.now() + 90 });
  assert.equal(result.code,'BOOKMARK_BUSY');
  index.exec('ROLLBACK');
  await pause(70);
  assert.equal((await handle('getBookmarks', record)).count, 0);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 1828);
});

test('a delayed desktop reply across hot reload resolves only the original bookmark call', async () => {
  const source = buildInjectedTopbarBundle();
  const start = source.indexOf('(function bootstrapCrossmemCdpTopbar()');
  assert.notEqual(start, -1);
  const requests = [];
  const mock = {
    __crossmemCdpCall: value => requests.push(JSON.parse(value)),
    mountCrossmemCodexTopbar: api => api,
  };
  const page = vm.createContext({window:mock,setTimeout,clearTimeout});
  const mount = () => {
    vm.runInContext(source.slice(start),page);
    return mock.__crossmemCodexInstance;
  };
  const old = mount().saveBookmark({ ...record, deadlineAt:Date.now() + 1000 });
  const next = mount().deleteBookmark({ id:record.id, deadlineAt:Date.now() + 1000 });
  mock.__crossmemCdpResolve(requests[1].id,true,{ deleted:true });
  mock.__crossmemCdpResolve(requests[0].id,true,{ item:record });
  assert.notEqual(requests[0].id,requests[1].id);
  assert.equal((await old).item.id,record.id);
  assert.equal((await next).deleted,true);
  assert.equal(mock.__crossmemCdpChannel.pending.size,0);
});
