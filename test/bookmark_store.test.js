import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const source = fs.readFileSync(new URL('../src/bookmark_ui.js', import.meta.url), 'utf8');
function renderer() {
  const events = new EventTarget();
  const window = Object.assign(events, { crypto: webcrypto });
  vm.runInNewContext(source, { window, setTimeout, clearTimeout });
  return window;
}
function held() {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release };
}
const main = 'codex:main', side = 'codex:side';
const message = { role: 'user', scope: main, turnIndex: 0, anchorText: 'First' };

test('desktop deduplicates reads and adds, then cancels only its own late write after a pane switch', async () => {
  const win = renderer(), saved = held(), listing = held();
  const original = { sessionUid: main, id: 'bm_original', role: 'user', turnIndex: 1, anchorText: 'Other' };
  const writes = [], deleted = [];
  let selected = main, reads = 0;
  const store = win.createCrossmemBookmarkStore({
    source: 'codex', current: id => id === selected, changed() {}, onError: assert.fail,
    adapter: {
      getBookmarks({sessionUid}) {
        ++reads;
        if (reads === 2) return listing.wait;
        return { ok: true, sessionUid, items: sessionUid === main ? [original] : [] };
      },
      saveBookmark(data) { writes.push(data); return saved.wait; },
      deleteBookmark({id, sessionUid}) {
        deleted.push([id, sessionUid]);
        return { ok: deleted.length > 1 };
      },
    },
  });
  store.bind(main);
  await store.refresh();
  const stale = store.refresh();
  assert.equal(stale, store.refresh());
  const done = store.add(message);
  assert.equal(store.items[0].canCancel, true);
  assert.equal((await store.add(message)).cancelled, true);
  assert.equal(writes.length, 1);
  assert.match(writes[0].id, /^bm_[a-f0-9]{24}$/);
  assert.equal(writes[0].createOnly, true);
  listing.release({ ok: true, sessionUid: main, items: [] });
  await stale;
  assert.equal(store.items.length, 2);
  store.bind(selected = side);
  await store.refresh();
  assert.equal(store.items.length, 0);
  store.bind(selected = main);
  await store.refresh();
  assert.equal(store.items[0].pending, true);
  assert.equal((await store.remove(store.items[0])).cancelled, true);
  assert.equal(store.items.length, 1);
  assert.equal(store.items[0].id, original.id);
  assert.deepEqual(deleted, []);
  store.bind(selected = side);
  await store.refresh();
  saved.release({ ok: false, code: 'BOOKMARK_TIMEOUT' });
  assert.equal((await done).cancelled, true);
  assert.deepEqual(deleted, [[writes[0].id, main], [writes[0].id, main]]);
  assert.equal(store.items.length, 0);
  store.destroy();
});

test('desktop reconciles a lost acknowledgement and rolls back failures without overwriting an existing flag', async () => {
  const win = renderer();
  let saved, deletes = 0;
  const store = win.createCrossmemBookmarkStore({
    source: 'codex', current: id => id === main, changed() {}, onError: assert.fail,
    adapter: {
      getBookmarks({sessionUid,id}) {
        if (saved) assert.equal(id, saved.id);
        return { ok: true, sessionUid, items: saved ? [saved] : [] };
      },
      saveBookmark(data) {
        if (saved) return { ok: false, code: 'BOOKMARK_BUSY' };
        saved = data;
        throw Error('Timeout');
      },
      deleteBookmark() { ++deletes; return { ok: false, code: 'BOOKMARK_EXPIRED' }; },
    },
  });
  store.bind(main);
  await store.refresh();
  const flag = await store.add(message);
  assert.equal(flag.id, saved.id);
  assert.equal((await store.edit(flag, 'unsaved')).code, 'BOOKMARK_BUSY');
  assert.equal(store.items[0].note, '');
  assert.equal((await store.remove(flag)).code, 'BOOKMARK_EXPIRED');
  assert.equal(store.items[0].id, saved.id);
  assert.equal(await store.restore(flag), false);
  assert.equal(deletes, 1);
  store.destroy();
});

test('disposal finishes only a cancelled create, and never compensates another bookmark on conflict', async () => {
  for (const conflict of [true, false]) {
    const win = renderer(), saving = held(), deleted = [];
    let request, closed = false;
    const store = win.createCrossmemBookmarkStore({
      source: 'codex', current: id => id === main, changed() { assert.equal(closed, false); }, onError: assert.fail,
      adapter: {
        getBookmarks: () => ({ ok: true, items: [] }),
        saveBookmark(data) { request = data; return saving.wait; },
        deleteBookmark({ id, sessionUid }) { deleted.push([id, sessionUid]); return { ok: true }; },
      },
    });
    store.bind(main);
    await store.refresh();
    const task = store.add(message);
    await store.remove(store.items[0]);
    store.destroy();
    closed = true;
    saving.release(conflict ? { ok: false, code: 'BOOKMARK_CONFLICT' } : { ok: true, item: request });
    assert.equal((await task).cancelled, true);
    assert.deepEqual(deleted, conflict ? [] : [[request.id, main]]);
  }
});

function local(t) {
  const win = renderer(), requests = [], warnings = [];
  const ctx = { local: {}, queue: null, selected: 'one', online: true };
  ctx.mount = () => {
    const adapter = win.createCrossmemBookmarkMirror({
      read: () => ctx.local,
      write(next) {
        if (ctx.full) throw Error('Storage full');
        ctx.local = structuredClone(next);
      },
      pending: () => ctx.queue,
      queue(value) { ctx.queue = structuredClone(value); },
      clear() { ctx.queue = null; },
      receive: () => ctx.response || { authoritative: true, bookmarks: {} },
      send(data) {
        requests.push(structuredClone(data));
        if (ctx.blocked) {
          const reply = ctx.blocked;
          ctx.blocked = null;
          reply.started.release();
          return reply.wait;
        }
        return ctx.online;
      },
      changed() {}, onError(code) { warnings.push(code); },
    });
    const model = win.createCrossmemBookmarkStore({
      source: 'agy', adapter, current: id => id === ctx.selected, changed() {}, onError: assert.fail,
    });
    const stop = () => { model.destroy(); adapter.destroy(); };
    t.after(stop);
    return { model, adapter, stop };
  };
  return Object.assign(ctx, { requests, warnings, win });
}
const native = { scope: 'one', messageKey: 'a:same#0', anchorText: 'First', role: 'assistant', native: { role: 'agent' } };

test('mirror combines edits, preserves notes and timestamps, and keeps newer changes while a push is outstanding', async t => {
  const ctx = local(t);
  const { adapter, model } = ctx.mount();
  await adapter.hydrate();
  const a = await model.add(native);
  const b = await model.add({ ...native, messageKey: 'b' });
  await model.add({ ...native, messageKey: 'unchanged' });
  const first = await model.edit(a, 'first');
  assert.equal((await model.add(native)).note, 'first');
  const blocked = ctx.blocked = { ...held(), started: held() };
  const delivery = adapter.flush();
  await blocked.started.wait;
  await model.edit(first, 'second');
  assert.equal(await model.remove(b), true);
  assert.equal((await model.restore(b)).native.createdAt, b.native.createdAt);
  ctx.selected = 'two';
  assert.equal(await model.remove(a), false);
  const other = await model.add({ ...native, scope: 'two' });
  assert.equal(ctx.requests.length, 1);
  blocked.release(true);
  await delivery;
  assert.equal(ctx.queue, null);
  assert.equal(ctx.requests.length, 2);
  const [before, after] = ctx.requests;
  assert.equal(before.bookmarks.one.items[a.id].note, 'first');
  assert.equal(after.bookmarks.one.items[a.id].note, 'second');
  assert.equal(after.bookmarks.two.items[other.id].note, '');
  assert.equal(after.deleted.length, 0);
  assert.equal(after.changed.length, 3);
  assert.ok(!Object.hasOwn(after.bookmarks.one.items, 'unchanged'));
  assert.equal(ctx.local.one.items[a.id].createdAt, a.native.createdAt);
  assert.equal(ctx.local.one.items[a.id].role, 'agent');
  await model.remove(other);
  await adapter.flush();
  assert.deepEqual(ctx.requests.at(-1), { bookmarks: {}, deleted: ['two::a:same#0'], changed: [] });
  assert.equal(ctx.local.one.items[a.id].note, 'second');
});

test('a storage failure rolls back, an offline mirror retries once per tick and survives pagehide and reload', async t => {
  const ctx = local(t);
  const { model, adapter, stop } = ctx.mount();
  await adapter.hydrate();
  ctx.full = true;
  assert.equal((await model.add(native)).ok, false);
  assert.equal(model.itemsIn('one').length, 0);
  assert.equal(ctx.queue, null);
  ctx.full = false;
  ctx.online = false;
  const record = await model.add(native);
  ctx.win.dispatchEvent(new Event('pagehide'));
  await adapter.flush();
  await adapter.flush();
  assert.deepEqual(ctx.warnings, ['BOOKMARK_OFFLINE']);
  assert.equal(ctx.requests.length, 2);
  assert.equal(ctx.local.one.items[record.id].preview, 'First');
  assert.deepEqual(ctx.queue.changed, ['one::a:same#0']);
  stop();
  ctx.online = true;
  const next = ctx.mount();
  assert.equal(await next.adapter.hydrate(), false);
  await next.adapter.flush();
  assert.equal(ctx.queue, null);
  assert.equal(ctx.requests.length, 3);
  assert.equal(next.model.itemsIn('one')[0].id, record.id);
});

test('a replacement shell serializes behind the previous POST and a racing GET cannot erase its successful write', async t => {
  const ctx = local(t);
  const first = ctx.mount();
  await first.adapter.hydrate();
  const row = await first.model.add(native);
  const blocked = ctx.blocked = { ...held(), started: held() };
  const sent = first.adapter.flush();
  await blocked.started.wait;
  first.stop();
  const second = ctx.mount();
  await second.model.edit(row, 'new note');
  const read = held();
  ctx.response = read.wait;
  const fetching = second.adapter.hydrate();
  const sending = second.adapter.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.requests.length, 1);
  blocked.release(true);
  await Promise.all([sent, sending]);
  assert.equal(ctx.requests.length, 2);
  assert.equal(ctx.queue, null);
  assert.equal(ctx.requests.at(-1).bookmarks.one.items[row.id].note, 'new note');
  read.release({ authoritative: true, bookmarks: {} });
  assert.equal(await fetching, false);
  assert.equal(second.model.itemsIn('one')[0].note, 'new note');
});
