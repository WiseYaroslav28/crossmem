import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = process.platform === 'win32' && os.tmpdir().length > 180 ? process.cwd() : os.tmpdir();
const sandbox = fs.mkdtempSync(path.join(tmp, 'cm-scope-'));
for (const name of ['USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'CROSSMEM_HOME']) process.env[name] = sandbox;
const { DEFAULT_CONFIG, getPaths } = await import('../src/config.js');
const { openDatabase, upsertProject } = await import('../src/db.js');
const { searchMemoryEnhanced, searchMemory } = await import('../src/search.js');
const { searchVectorsLocal, syncVectorIndex } = await import('../src/vectors.js');
const { createAntigravityStore } = await import('../src/antigravity_store.js');
process.once('exit', () => {
  if (path.dirname(sandbox) === tmp && path.basename(sandbox).startsWith('cm-scope-')) {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(sandbox, 'case-'));
  process.env.CROSSMEM_HOME = dir;
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    process.env.CROSSMEM_HOME = sandbox;
  });
  const cfg = structuredClone(DEFAULT_CONFIG);
  const now = new Date().toISOString();
  const addSession = db.prepare(`INSERT INTO sessions(session_uid, source, native_id, project_key, title,
    turn_count, file_path, last_activity_at) VALUES(?, 'agy', ?, ?, ?, 1, '', ?)`);
  const addTurn = db.prepare(`INSERT INTO messages(session_uid, turn_index, role, text, created_at)
    VALUES(?, 0, 'user', ?, ?)`);
  const addMedia = db.prepare(`INSERT INTO media_index(sha256, kind, file_name, file_path, project_key,
    source_anchors_json, updated_at) VALUES(?, 'image', 'quartz-needle.png', '', ?, ?, ?)`);
  for (const key of ['alpha', 'beta', 'private']) {
    const uid = 'agy:' + key;
    upsertProject(db, { projectKey: key, label: key + '-workspace',
      canonicalPath: key === 'alpha' ? 'c:/scope/alpha' : '' });
    addSession.run(uid, key, key, key + ' title', now);
    addTurn.run(uid, 'quartz-needle conversation with ' + key, now);
    addMedia.run(key, key, JSON.stringify([{ sessionUid: uid }]), now);
  }
  db.exec("UPDATE projects SET isolated = 1 WHERE project_key = 'private'");
  addMedia.run('orphan', '', '[]', now);
  let calls = 0;
  const provider = {
    embeddingProvider: 'ollama',
    fetchImpl: async (url, init) => {
      calls++;
      const input = JSON.parse(init.body).input;
      const embeddings = input.map(() => [1, 0, 0, 0]);
      return { ok: true, status: 200, json: async () => ({ embeddings }), text: async () => JSON.stringify({ embeddings }) };
    },
  };
  return { db, cfg, provider, calls: () => calls, dir };
}

test('Unresolved project, linked and current scopes never start an embedding or broader search', async t => {
  const { db, cfg, provider, calls } = fixture(t);
  const sync = await syncVectorIndex(db, provider);
  assert.equal(sync.ok, true);
  const initial = calls();
  assert.ok(initial > 0);
  for (const filter of [
    { scope: 'project' }, { scope: 'linked' }, { scope: 'current' },
    { scope: 'project', activeSessionUid: 'agy:unknown' },
    { scope: 'project', workspace: '%' }, { scope: 'project', workspace: 'alpha-' },
    { scope: 'project', projectKey: 'global-unassigned' },
  ]) {
    const r = await searchMemoryEnhanced(db, cfg, { query: 'quartz', vectorEnabled: true, ...provider, ...filter });
    assert.equal(r.mode, 'blocked_project');
    assert.deepEqual([r.hits, r.mediaHits, r.chronicleHits], [[], [], []]);
  }
  assert.deepEqual((await searchVectorsLocal({ ...provider, query: 'quartz', allowedProjectKeys: new Set() })).results, []);
  assert.equal(calls(), initial);
});

test('Project keys, exact labels, attached directories, sessions and links remain searchable', async t => {
  const { db, cfg } = fixture(t);
  const query = filter => searchMemory(db, cfg, { scope: 'project', query: 'quartz', ...filter });
  for (const filter of [
    { projectKey: 'alpha' }, { workspace: 'ALPHA-workspace' }, { workspace: 'C:/scope/alpha' },
    { activeSessionUid: 'agy:alpha' }, { sessionUid: 'agy:alpha' },
  ]) {
    const r = query(filter);
    assert.deepEqual(r.hits.map(h => h.sessionUid), ['agy:alpha']);
    assert.deepEqual(r.mediaHits.map(m => m.sha256), ['alpha']);
  }
  cfg.linkedProjects = { alpha: ['beta'] };
  assert.deepEqual(query({ scope: 'linked', projectKey: 'alpha' }).hits.map(h => h.projectKey).sort(), ['alpha', 'beta']);
  db.exec("UPDATE projects SET label = 'ambiguous' WHERE project_key IN ('alpha', 'beta')");
  assert.equal(query({ workspace: 'ambiguous' }).mode, 'blocked_project');
  assert.deepEqual(query({ workspace: 'ambiguous', activeSessionUid: 'agy:alpha' }).hits.map(h => h.projectKey), ['alpha']);
  assert.deepEqual(query({ scope: 'current', activeSessionUid: 'agy:alpha' }).mediaHits.map(m => m.sha256), ['alpha']);
  assert.ok(!query({ scope: 'all' }).mediaHits.some(m => m.project_key === 'private'));
});

test('Isolated and moved chats cannot re-enter through a stale semantic index', async t => {
  const { db, cfg, provider, calls } = fixture(t);
  assert.equal((await syncVectorIndex(db, { ...provider, maxChunks: 1 })).added, 1);
  assert.equal((await syncVectorIndex(db, provider)).added, 2);
  const query = async opts => (await searchMemoryEnhanced(db, cfg, {
    query: 'synonymlocal', vectorEnabled: true, scope: 'all', ...provider, ...opts,
  })).hits.map(h => h.sessionUid).sort();
  assert.deepEqual(await query({}), ['agy:alpha','agy:beta']);
  assert.deepEqual(await query({ scope: 'project', projectKey: 'private' }), ['agy:private']);
  db.exec("UPDATE sessions SET project_key = 'private' WHERE session_uid = 'agy:alpha'");
  assert.deepEqual(await query({}), ['agy:beta']);
  const initial = calls();
  const resync = await syncVectorIndex(db, provider);
  assert.equal(resync.added, 0);
  assert.equal(calls(), initial);
  assert.deepEqual(await query({ scope: 'project', projectKey: 'private' }), ['agy:alpha', 'agy:private']);
  db.exec("DELETE FROM sessions WHERE session_uid = 'agy:beta'");
  assert.deepEqual(await query({}), []);
});

test('A damaged AGY backup is left intact and only the affected import is retried', t => {
  const { db, dir } = fixture(t);
  const bookmarksFile = path.join(dir, 'legacy.json');
  fs.writeFileSync(bookmarksFile, '{');
  assert.equal(getPaths().home, dir);
  const store = createAntigravityStore({ db, bookmarksFile });
  assert.throws(() => store.getBookmarks(), SyntaxError);
  assert.ok(store.getSettings().toolkitSettings);
  assert.equal(fs.readFileSync(bookmarksFile, 'utf8'), '{');
  fs.writeFileSync(bookmarksFile, JSON.stringify({ alpha: { items: { key: { preview: 'restored' } } } }));
  assert.equal(store.getBookmarks().alpha.items.key.preview, 'restored');
});

test('An empty initial AGY install accepts a browser-only snapshot once, even if the last bookmark is removed', t => {
  const { db } = fixture(t);
  let store = createAntigravityStore({ db });
  assert.equal(store.bookmarksAuthoritative(), false);
  store.saveBookmarks({ alpha: { items: { key: { preview: 'browser only' } } } });
  assert.equal(store.bookmarksAuthoritative(), true);
  assert.equal(store.getBookmarks().alpha.items.key.preview, 'browser only');
  store.saveBookmarks({}, { deleted: ['alpha::key'], changed: [] });
  store = createAntigravityStore({ db });
  assert.equal(store.bookmarksAuthoritative(), true);
  assert.deepEqual(Object.keys(store.getBookmarks()), []);
});

test('Multi-IDE native workspace shards sharing canonical path resolve in scope=project and MCP memory_related works', async t => {
  const { db, cfg } = fixture(t);
  const { syncNativeProjectsAndAutoLinks } = await import('../src/projects.js');
  const { createCrossmemServer } = await import('../src/mcp_server.js');
  const now = new Date().toISOString();
  const sharedPath = 'c:/antigravity projects/crossmem-suite';
  upsertProject(db, { projectKey: 'crossmem-suite-68d9547a', label: 'CrossMem-Suite', canonicalPath: sharedPath });
  upsertProject(db, { projectKey: 'agy:9b1a588c-aa90-45b6-98dd-9e6d9dc9367f', nativeSource: 'agy', nativeId: '9b1a588c-aa90-45b6-98dd-9e6d9dc9367f', label: 'CrossMem-Suite', canonicalPath: sharedPath });
  upsertProject(db, { projectKey: 'codex:2476f07d-cba8-4431-9cf8-e0ca84567436', nativeSource: 'codex', nativeId: '2476f07d-cba8-4431-9cf8-e0ca84567436', label: 'CrossMem-Suite', canonicalPath: sharedPath });
  syncNativeProjectsAndAutoLinks(db, cfg, { skipNativeScan: true, skipGit: true });

  db.prepare(`INSERT INTO sessions(session_uid, source, native_id, project_key, title, turn_count, file_path, last_activity_at)
    VALUES('agy:suite-1', 'agy', 'suite-1', 'agy:9b1a588c-aa90-45b6-98dd-9e6d9dc9367f', 'AGY Suite', 1, '', ?)`).run(now);
  db.prepare(`INSERT INTO sessions(session_uid, source, native_id, project_key, title, turn_count, file_path, last_activity_at)
    VALUES('codex:suite-2', 'codex', 'suite-2', 'codex:2476f07d-cba8-4431-9cf8-e0ca84567436', 'Codex Suite', 1, '', ?)`).run(now);
  db.prepare(`INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES('agy:suite-1', 0, 'user', ' emerald-beacon multi-ide token ', ?)`).run(now);
  db.prepare(`INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES('codex:suite-2', 0, 'user', ' emerald-beacon multi-ide token ', ?)`).run(now);

  for (const ws of ['c:\\Antigravity projects\\CrossMem-Suite', 'C:\\Antigravity projects\\CrossMem-Suite', 'CrossMem-Suite']) {
    const res = searchMemory(db, cfg, { query: 'emerald-beacon', scope: 'project', workspace: ws });
    assert.notEqual(res.mode, 'blocked_project', `workspace=${ws} must not be blocked`);
    assert.deepEqual(res.hits.map((h) => h.sessionUid).sort(), ['agy:suite-1', 'codex:suite-2']);
  }

  const srv = createCrossmemServer({ db, config: cfg });
  const relTool = srv.server?._registeredTools?.memory_related;
  const relFn = relTool?.handler || relTool?.callback;
  assert.ok(typeof relFn === 'function', 'memory_related tool registered');
  const relRes = await relFn({ files: ['src/search.js'], scope: 'project', workspace: 'c:\\Antigravity projects\\CrossMem-Suite' }, {});
  assert.equal(Boolean(relRes?.isError), false);
  assert.match(relRes?.content?.[0]?.text || '', /Cross-IDE Related Sessions/);
});
