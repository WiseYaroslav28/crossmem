import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { saveChronicleCard } from '../src/chronicle.js';
import { buildActiveWindowSkeleton } from '../src/compact.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { indexCodexSessions } from '../src/parsers/codex.js';

const id = '01a25c3a-90e9-7251-b220-42001403dcc3';
const uid = 'codex:' + id;
const at = sec => Date.UTC(2026, 1, 1, 0, 0, sec);
const iso = sec => new Date(at(sec)).toISOString();

function fixture(t, mode) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-codex-compaction-'));
  const db = openDatabase(':memory:');
  let history;
  t.after(() => {
    history?.close();
    db.close();
    fs.rmSync(home, {recursive:true, force:true});
  });
  const sessionsDir = path.join(home, 'sessions');
  const file = path.join(sessionsDir, 'rollout-' + id + '.jsonl');
  const append = data => fs.appendFileSync(file, JSON.stringify(data) + '\n');
  if (mode === 'SQLite') {
    const state = new DatabaseSync(path.join(home, 'state_5.sqlite'));
    state.exec(`CREATE TABLE threads (
      id TEXT PRIMARY KEY, rollout_path TEXT, created_at INTEGER, updated_at INTEGER,
      created_at_ms INTEGER, updated_at_ms INTEGER, source TEXT, thread_source TEXT,
      originator TEXT, model TEXT, cwd TEXT, title TEXT, name TEXT, first_user_message TEXT,
      git_branch TEXT, git_origin_url TEXT, attached_thread_parent_id TEXT, archived INTEGER
    )`);
    state.prepare('INSERT INTO threads(id,cwd,title,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?)')
      .run(id, home, 'Project', at(0), at(10));
    state.close();
    history = new DatabaseSync(path.join(home, 'thread_history_1.sqlite'));
    history.exec('CREATE TABLE thread_items(thread_id TEXT, rollout_ordinal INTEGER, created_at_ms INTEGER, item_type TEXT, item_json TEXT)');
  } else {
    fs.mkdirSync(sessionsDir);
    append({type:'session_meta', payload:{id, cwd:home}});
  }
  const cfg = {...DEFAULT_CONFIG, strictWorkspace:false};
  function put(step, value) {
    const user = typeof value === 'string';
    const obj = user ? {type:'message', role:'user', content:[{type:'input_text',text:value}]} : value;
    if (history) {
      history.prepare('INSERT INTO thread_items VALUES(?,?,?,?,?)').run(
        id, step, at(step), user ? 'userMessage' : 'contextCompaction', JSON.stringify(obj));
    } else {
      const type = user ? 'response_item' : obj.type === 'context_compacted' ? 'event_msg' : 'compacted';
      append({timestamp:iso(step), ordinal:step, type, payload:obj});
    }
  }
  function index(force = false) {
    const result = indexCodexSessions(db, {home,sessionsDir}, cfg, {skipGit:true, force});
    assert.equal(result.errors, 0);
    return buildActiveWindowSkeleton(db, uid);
  }
  function save(sessionUid, step, fullText) {
    const projectKey = db.prepare('SELECT project_key FROM sessions WHERE session_uid=?').get(uid).project_key;
    const saved = saveChronicleCard(db, cfg, {actor:'user', source:'codex', sessionUid, projectKey,
      title:'Turn summary', kind:'handoff', state:'foreground_active', scopeSessionUid:sessionUid,
      checkpoint:true, fullText, skipAutoMirror:true});
    assert.ok(saved.ok, saved.error);
    db.prepare('UPDATE chronicle_topics SET updated_at=? WHERE last_session_uid=?').run(iso(step), sessionUid);
  }
  return {put, index, save, db};
}

for (const mode of ['SQLite', 'JSONL']) {
  test('Codex ' + mode + ' uses a readable checkpoint without deleting searchable history', t => {
    const {put, index, db} = fixture(t, mode);
    put(1, 'old message');
    const text = 'Long summary. '.repeat(1600) + 'preserve this last fact';
    put(2, {message:text});
    put(3, {type:'context_compacted'});
    put(4, 'new message');
    const active = index();
    assert.deepEqual(active.entries.map(e => [e.role,e.text]), [['checkpoint',text],['user','new message']]);
    assert.equal(active.coverage.totalCheckpoints, 1);
    assert.match(buildActiveWindowSkeleton(db,uid,{fullSession:true}).skeletonText, /old message/);
    assert.deepEqual(index().entries, active.entries);
    put(5, {replacement_history:[{type:'compaction', summary:'Second context'}]});
    put(6, 'follow-up');
    assert.deepEqual(index().entries.map(e => e.text), ['Second context','follow-up']);
    assert.deepEqual(index(true).entries.map(e => e.text), ['Second context','follow-up']);
  });

  test('Codex ' + mode + ' never treats an empty marker or stale/foreign handoff as a summary', t => {
    const {put, index, save} = fixture(t, mode);
    put(1, 'retain all');
    index();
    save(uid, 2, 'stale');
    put(3, 'added after save');
    put(4, {type:'context_compacted'});
    save('codex:other', 5, 'another session');
    put(6, {message:'Context compacted', replacement_history:[
      {type:'message',role:'user',content:'an old question'}, {type:'compaction',encrypted_content:'opaque'},
    ]});
    assert.deepEqual(index().entries.map(e => e.text), ['retain all', 'added after save']);
    save(uid, 7, 'curated decisions');
    put(8, {});
    put(9, {type:'context_compacted'});
    put(10, 'continue');
    const active = index();
    assert.deepEqual(active.entries.map(e => e.text), ['curated decisions','continue']);
    assert.deepEqual(index(true).entries, active.entries);
  });
}
