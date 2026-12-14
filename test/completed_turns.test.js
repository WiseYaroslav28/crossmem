import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { indexCodexSessions } from '../src/parsers/codex.js';
import { indexAntigravitySessions } from '../src/parsers/antigravity.js';
import { indexClaudeSessions } from '../src/parsers/claude.js';
import { indexKiroSessions } from '../src/parsers/kiro.js';
import { indexOpencodeSessions } from '../src/parsers/opencode.js';
import { selectCompletedTurns } from '../src/completed_turns.js';

const id = '12345678-1234-4567-8899-aabbccddeeff';
const event = (type, turn_id) => ({ type: 'event_msg', payload: { type, turn_id } });
const message = (role, text, phase) => ({ type: 'response_item', payload: { type: 'message', role, phase, content: [{ text }] } });
const cfg = { ...DEFAULT_CONFIG, strictWorkspace: false };
const opts = { skipGit: true };

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-turn-'));
  const db = openDatabase(':memory:');
  t.after(() => { db.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }); });
  const file = path.join(home, 'sessions', 'rollout-2026-' + id + '.jsonl');
  const append = (filePath, ...rows) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  };
  const update = (...items) => {
    if (items.length) append(file, ...items);
    const result = indexCodexSessions(db, { home, sessionsDir: path.dirname(file) }, cfg, opts);
    assert.equal(result.errors, 0);
  };
  const get = (options = {}, source = 'codex') => selectCompletedTurns(db, { sessionUid: source + ':' + id, source, ...options });
  return { db, home, get, update, append };
}

test('Codex waits for a matching Stop or terminal event, preserving the prompt, steering messages and full final answer', t => {
  const { update, get } = fixture(t);
  const body = 'ready '.repeat(4100) + 'END';
  update(event('task_started', 'A'));
  update(message('user', 'Original'), ...Array.from({ length: 30 }, (_, i) => message('assistant', 'progress ' + i, 'commentary')));
  assert.deepEqual(get(), { turns: [], pending: true });
  assert.deepEqual(get({ origin: 'stop', stopTurnId: 'A' }), { turns: [], pending: true });
  assert.deepEqual(get({ origin: 'manual' }), { turns: [], pending: true });
  update(message('user', 'Steering'), message('assistant', body, 'final_answer'));
  assert.equal(get().turns.length, 0);
  assert.equal(get({ origin: 'stop', stopTurnId: 'other' }).turns.length, 0);
  const [turn] = get({ origin: 'stop', stopTurnId: 'A', cursor: 30 }).turns;
  assert.equal(turn.turnId, 'A');
  assert.equal(turn.from, 0);
  assert.equal(turn.to, 32);
  assert.equal(turn.messages[0].text, 'Original');
  assert.equal(turn.messages[31].text, 'Steering');
  assert.equal(turn.messages[30].phase, 'commentary');
  assert.equal(turn.messages.at(-1).phase, 'final_answer');
  assert.equal(turn.messages.at(-1).text, body);
  update(event('task_complete', 'A'));
  assert.deepEqual(get(), { turns: [turn], pending: false });
  assert.deepEqual(get({ cursor: 33 }), { turns: [], pending: false });
});

test('upgrade in the middle of a Codex turn restores just the verified tail without reindexing the old messages', t => {
  const { db, update, get } = fixture(t);
  update(event('task_started', 'old'), message('user', 'old'), message('assistant', 'done', 'final_answer'),
    event('task_complete', 'old'), event('task_started', 'new'), message('user', 'current'), message('assistant', 'progress', 'commentary'));
  db.exec("DELETE FROM native_turns; UPDATE messages SET phase='',turn_id=''");
  const before = db.prepare('SELECT id, text FROM messages ORDER BY turn_index').all();
  update(message('assistant', 'new final', 'final_answer'));
  const [turn] = get({ origin: 'stop', stopTurnId: 'new', cursor: 4 }).turns;
  assert.equal(remaining(), 2);
  assert.equal(turn.turnId, 'new');
  assert.deepEqual(turn.messages.map(m => m.text), ['current', 'progress', 'new final']);
  assert.deepEqual(db.prepare('SELECT id, text FROM messages WHERE turn_index<4 ORDER BY turn_index').all(), before);
  function remaining() { return db.prepare("SELECT count(*) AS n FROM messages WHERE turn_id=''").get().n; }
});

test('native cursor skips interrupted attempts and first use never replays a historical backlog', t => {
  const { get, update } = fixture(t);
  for (const id of ['A', 'B', 'C', 'D']) {
    update(event('task_started', id), message('user', 'Question ' + id), message('assistant', id, 'final_answer'),
      event(id === 'C' ? 'turn_aborted' : 'task_complete', id));
  }
  assert.deepEqual(get({ cursor: 2 }).turns.map(t => t.turnId), ['B', 'D']);
  assert.deepEqual(get({ origin: 'manual', cursor: 0 }).turns.map(t => t.turnId), ['D']);
  assert.deepEqual(get().turns.map(t => t.turnId), ['D']);
  assert.equal(get().turns[0].prevAssistantText, 'B');
  update(event('task_started', 'E'), message('user', 'Pending'), message('assistant', 'In progress', 'commentary'));
  assert.equal(get({ cursor: 2 }).pending, true);
  assert.deepEqual(get({ cursor: 2 }).turns.map(t => t.turnId), ['B', 'D']);
  const stop = stopTurnId => get({ origin: 'stop', stopTurnId, cursor: 2 });
  assert.deepEqual(stop('E'), { pending: true, turns: [] });
  assert.deepEqual(stop('absent'), { pending: true, turns: [] });
  assert.deepEqual(stop('B').turns.map(t => t.turnId), ['B']);
});

test('Codex SQLite completion can arrive with the same ordinal and modification time', t => {
  const { home, get, update, db } = fixture(t);
  const state = new DatabaseSync(path.join(home, 'state_1.sqlite'));
  state.exec('CREATE TABLE threads(id,rollout_path,created_at,updated_at,created_at_ms,updated_at_ms,source,thread_source,originator,model,cwd,title,name,first_user_message,git_branch,git_origin_url,attached_thread_parent_id,archived)');
  state.prepare('INSERT INTO threads(id,updated_at_ms,cwd) VALUES(?,?,?)').run(id, Date.now(), home);
  state.close();
  const hist = new DatabaseSync(path.join(home, 'thread_history_1.sqlite'));
  try {
    hist.exec('CREATE TABLE thread_items(thread_id,turn_id,rollout_ordinal,created_at_ms,item_type,item_json); CREATE TABLE thread_turns(thread_id,turn_id,status)');
    hist.prepare('INSERT INTO thread_turns VALUES(?,?,?)').run(id, 'T', 'inProgress');
    const insert = hist.prepare('INSERT INTO thread_items VALUES(?,?,?,?,?,?)');
    insert.run(id, 'T', 1, Date.now(), 'userMessage', JSON.stringify({ content: 'prompt' }));
    insert.run(id, 'T', 2, Date.now(), 'agentMessage', JSON.stringify({ text: 'progress', phase: 'commentary' }));
    update();
    db.exec("DELETE FROM native_turns; UPDATE messages SET phase='',turn_id=''");
    insert.run(id, 'T', 4, Date.now(), 'agentMessage', JSON.stringify({ text: 'done', phase: 'final_answer' }));
    update();
    assert.deepEqual(get(), { turns: [], pending: true });
    hist.exec("UPDATE thread_turns SET status='completed'");
    update();
    const [turn] = get().turns;
    assert.equal(turn.turnId, 'T');
    assert.equal(turn.messages[2].nativeStep, 4);
    assert.deepEqual(turn.messages.map(m => m.phase), ['user', 'commentary', 'final_answer']);
    // A newer raw rollout must not renumber the indexed Desktop thread.
    const stale = new DatabaseSync(path.join(home, 'state_1.sqlite'));
    stale.exec('UPDATE threads SET updated_at_ms=updated_at_ms-60000');
    stale.close();
    update(event('task_started', 'different'), message('user', 'not the projected turn'));
    assert.equal(get().turns[0]?.turnId, 'T');
    assert.equal(db.prepare('SELECT turn_count FROM sessions').get().turn_count, 3);
  } finally { hist.close(); }
});

test('Codex JSONL skips incoming agent coordination even when it follows the final answer', t => {
  const { update, get } = fixture(t);
  const inbound = { type: 'response_item', payload: { type: 'agent_message', content: [{ type: 'input_text', text: 'coordination' }] } };
  update(event('task_started', 'A'), message('user', 'prompt'), inbound, message('assistant', 'answer', 'final_answer'),
    inbound, event('task_complete', 'A'));
  assert.deepEqual(get().turns[0].messages.map(m => m.text), ['prompt', 'answer']);
});

test('no watcher accepts a legacy or tool-only message as a finished Codex turn', t => {
  const { db, update, get } = fixture(t);
  update(message('user', 'question'), message('assistant', 'looks like a response'));
  assert.deepEqual(get(), { turns: [], pending: true });
  db.exec('UPDATE sessions SET is_subagent=1');
  assert.equal(get({ origin: 'stop' }).turns.length, 0);
});

test('a delayed Stop outside Codex never claims the next question, even after the next reply starts', t => {
  const { db, get } = fixture(t);
  const requestedAt = Date.parse('2026-12-13T10:20:30.000Z');
  const stamp = offset => new Date(requestedAt + offset).toISOString();
  const stop = (source, options = {}) => get({ origin: 'stop', requestedAt, ...options }, source);
  for (const source of ['agy', 'claude', 'opencode', 'kiro']) {
    const uid = source + ':' + id;
    db.prepare("INSERT INTO sessions(session_uid,source,native_id,file_path,turn_count) VALUES(?,?,?,'',4)").run(uid,source,id);
    const msg = (idx, role, offset, text) => db.prepare(
      'INSERT INTO messages(session_uid,turn_index,role,created_at,text) VALUES(?,?,?,?,?)'
    ).run(uid, idx, role, stamp(offset), text);
    msg(0, 'user', -1000, 'A');
    msg(1, 'assistant', 800, 'A final, slightly delayed');
    msg(2, 'user', 900, 'B');
    msg(3, 'assistant', 930, 'B progress without native phase');
    const { turns } = stop(source);
    assert.equal(turns.length, 1, source);
    assert.deepEqual(turns[0].messages.map(m => m.text), ['A', 'A final, slightly delayed']);
    assert.deepEqual(stop(source, { cursor: 2 }), { turns: [], pending: true });
    assert.equal(stop(source, { stopTurnId: 'wrong' }).turns.length, 0);
    db.prepare("UPDATE messages SET created_at='' WHERE session_uid=? AND turn_index=2").run(uid);
    assert.equal(stop(source).turns.length, 0);
    db.prepare("UPDATE messages SET created_at=? WHERE session_uid=? AND turn_index=2").run(stamp(0), uid);
    assert.equal(stop(source).turns.length, 0);
    db.prepare("DELETE FROM messages WHERE session_uid=? AND turn_index>=2").run(uid);
    db.prepare("UPDATE messages SET created_at=? WHERE session_uid=? AND turn_index=1").run(stamp(30000), uid);
    assert.equal(stop(source).turns.length, 0);
  }
});

test('AntiGravity, Claude, OpenCode and Kiro use one selector with platform-specific completion evidence', t => {
  const { home, db, get, append } = fixture(t);
  const brainDir = path.join(home, 'brain');
  append(path.join(brainDir, id, '.system_generated', 'logs', 'transcript.jsonl'),
    { type: 'USER_INPUT', content: 'prompt' },
    { type: 'PLANNER_RESPONSE', content: 'progress', tool_calls: [{ name: 'test' }] });
  const agy = () => indexAntigravitySessions(db, { brainDir, projectsDir: path.join(home, 'projects') }, cfg, opts);
  assert.equal(agy().errors, 0);
  assert.deepEqual(get({ origin: 'stop' }, 'agy'), { turns: [], pending: true });
  append(path.join(brainDir, id, '.system_generated', 'logs', 'transcript.jsonl'),
    { type: 'PLANNER_RESPONSE', step_index: 42, content: 'done', terminationReason: 'NO_TOOL_CALL' });
  agy();
  assert.equal(get({}, 'agy').turns[0].messages.at(-1).nativeStep, 42);
  const projectsDir = path.join(home, 'claude');
  append(path.join(projectsDir, id + '.jsonl'),
    { type: 'user', message: { content: 'prompt' } },
    { type: 'assistant', message: { content: 'done', stop_reason: 'end_turn' } });
  indexClaudeSessions(db, { projectsDir }, cfg, opts);
  const sessionsDir = path.join(home, 'kiro');
  const dir = path.join(sessionsDir, 'workspace', 'sess_' + id);
  append(path.join(dir, 'messages.jsonl'),
    { payload: { type: 'user', content: 'prompt' } },
    { payload: { type: 'assistant', operationType: 'Say', content: 'done' } });
  fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify({ id }));
  indexKiroSessions(db, { sessionsDir }, cfg, opts);
  assert.deepEqual(get({}, 'kiro'), { turns: [], pending: true });
  const dbPath = path.join(home, 'opencode.db');
  const ocdb = new DatabaseSync(dbPath);
  ocdb.exec('CREATE TABLE session(id,time_updated); CREATE TABLE message(id,session_id,data,time_created)');
  ocdb.prepare('INSERT INTO session VALUES(?,?)').run(id, Date.now());
  const row = ocdb.prepare('INSERT INTO message VALUES(?,?,?,?)');
  row.run('user', id, JSON.stringify({ role: 'user', text: 'prompt' }), 1);
  row.run('asst', id, JSON.stringify({ role: 'assistant', text: 'done', finish: 'stop' }), 2);
  ocdb.close();
  indexOpencodeSessions(db, { dbPath }, cfg, opts);
  for (const source of ['agy', 'claude', 'kiro', 'opencode']) {
    const [turn] = get({ origin: 'stop' }, source).turns;
    if (source !== 'kiro') assert.deepEqual(get({}, source).turns, [turn]);
    else assert.equal(get({ origin: 'manual' }, source).turns.length, 0);
    assert.equal(turn?.messages[0].text, 'prompt', source);
    assert.equal(turn.messages.at(-1).phase, 'final_answer');
    assert.equal(turn.messages.at(-1).text, 'done');
  }
});

test('in-flight user steering outside Codex stays grouped with the original prompt and final reply', t => {
  const { home, db, get, append } = fixture(t);
  const brainDir = path.join(home, 'brain');
  const transcript = path.join(brainDir, id, '.system_generated', 'logs', 'transcript.jsonl');
  append(transcript,
    { type: 'USER_INPUT', content: 'Original AntiGravity request' },
    { type: 'PLANNER_RESPONSE', content: 'Running tool step', tool_calls: [{ name: 'read_file' }] },
    { type: 'USER_INPUT', content: 'Mid-turn steering note' },
    { type: 'PLANNER_RESPONSE', step_index: 9, content: 'Unified final answer', terminationReason: 'NO_TOOL_CALL' });
  assert.equal(indexAntigravitySessions(db, { brainDir, projectsDir: path.join(home, 'projects') }, cfg, opts).errors, 0);
  const [agyTurn] = get({ origin: 'stop' }, 'agy').turns;
  assert.deepEqual(agyTurn.messages.map(m => m.text), [
    'Original AntiGravity request',
    'Running tool step',
    'Mid-turn steering note',
    'Unified final answer',
  ]);
  assert.deepEqual(get({ cursor: 0, resume: true }, 'agy').turns[0].messages.map(m => m.text), [
    'Original AntiGravity request',
    'Running tool step',
    'Mid-turn steering note',
    'Unified final answer',
  ]);
});
