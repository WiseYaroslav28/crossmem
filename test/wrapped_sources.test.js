import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { IDE_IDS } from '../src/ide_registry.js';
import { buildWrappedStats, IDE_META, listWrappedChats } from '../src/wrapped.js';

const day1 = '2026-01-01T22:00:00Z';
const day2 = '2026-01-02T22:00:00Z';
const oc = 'opencode:ses_XyZ';
const kiro = 'kiro:Main-101';

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-wrapped-'));
  const db = openDatabase(':memory:');
  t.after(() => {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const cfg = { customPaths: { agyBrainDir: tmp, codexHome: tmp, claudeConfigDir: tmp, opencodeDataDir: tmp } };
  const write = (rel, record) => {
    const file = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(record) + '\n');
  };
  write('agy-test/.system_generated/logs/transcript.jsonl', {
    type: 'USER_INPUT', source: 'USER_EXPLICIT', created_at: day1, content: '<USER_REQUEST>Plan deployment</USER_REQUEST>',
  });
  write('sessions/codex-test.jsonl', {
    type: 'response_item', timestamp: day1,
    payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Find regression' }] },
  });
  write('projects/claude-test.jsonl', {
    type: 'user', timestamp: day1, message: { role: 'user', content: 'Inspect traffic' },
  });
  const ocPath = path.join(tmp, 'opencode.db');
  const native = new DatabaseSync(ocPath);
  native.exec(`CREATE TABLE session_v2(id TEXT PRIMARY KEY, tokens_input INTEGER, tokens_output INTEGER,
    tokens_cache_read INTEGER, tokens_reasoning INTEGER, time_created INTEGER, time_updated INTEGER)`);
  native.prepare('INSERT INTO session_v2 VALUES (?, 500, 30, 200, 4, ?, ?)').run('ses_XyZ', Date.parse(day1), Date.parse(day2));
  native.close();
  const session = db.prepare(`INSERT INTO sessions(session_uid, source, native_id, file_path, title, cwd,
    model_hint, mtime_ms, turn_count, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 4, ?)`);
  const turn = db.prepare('INSERT INTO messages(session_uid, turn_index, role, text, tool_summary, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  for (const uid of [oc, kiro]) {
    const [source, id] = uid.split(':');
    const file = uid === oc ? ocPath + '#' + id : path.join(tmp, 'kiro', 'messages.jsonl');
    session.run(uid, source, id, file, source + ' title', path.join(tmp, source + '-project'),
      uid === oc ? 'anthropic/claude-sonnet-4' : '', Date.parse(day2), day2);
    turn.run(uid, 0, 'user', 'First day ' + source + ' in first.py', '', day1);
    turn.run(uid, 1, 'assistant', 'Created scaffold', 'Write', day1);
    turn.run(uid, 2, 'user', 'Second day ' + source + ' in second.js', '', day2);
    turn.run(uid, 3, 'assistant', 'Final check', 'Read, Edit', day2);
    db.prepare("INSERT INTO session_signals VALUES (?, 'file', ?, 1)").run(uid, source + '-private.ts');
  }
  return { db, cfg, cacheFile: path.join(tmp, 'cache.json'), period: 'all', tzOffsetMin: 0 };
}

test('Wrapped combines five real source formats, preserving case and token coverage', async (t) => {
  const options = fixture(t);
  const all = await buildWrappedStats(options);
  assert.deepEqual(Object.keys(IDE_META), IDE_IDS);
  assert.deepEqual(all.sources.selected, IDE_IDS);
  assert.deepEqual(all.sources.available.map((s) => s.chats), [1, 1, 1, 1, 1]);
  assert.deepEqual(all.ideSplit.map((s) => s.id).sort(), [...IDE_IDS].sort());
  assert.equal(all.overview.totalChats, 5);
  assert.equal(all.overview.prompts, 7);
  assert.equal(all.overview.responses, 4);
  assert.equal(all.tokens.total, 734);
  assert.equal(all.tokens.partial, true);
  assert.equal(all.ideSplit.find((s) => s.id === 'kiro').tokensAvailable, false);
  assert.equal(all.ideSplit.find((s) => s.id === 'opencode').topModel, 'Claude Sonnet 4');
  const legacy = JSON.parse(fs.readFileSync(options.cacheFile, 'utf8'));
  legacy.version = 4;
  delete legacy.files[kiro];
  delete legacy.files[oc];
  fs.writeFileSync(options.cacheFile, JSON.stringify(legacy));
  const upgraded = await buildWrappedStats(options);
  assert.equal(upgraded.cachedFiles, 3, 'existing JSONL archives need no migration scan');
  assert.equal(upgraded.overview.totalChats, 5);
  const list = await listWrappedChats({ ...options, sources: 'opencode' });
  assert.deepEqual(list.chats.map((x) => [x.convId, x.tokens]), [[oc, 734]]);
  const single = await buildWrappedStats({ ...options, scope: 'chats', convIds: [kiro, oc], sources: 'opencode' });
  assert.equal(single.cachedFiles, 5);
  assert.deepEqual(single.scope.convIds, [oc]);
  assert.equal(single.scope.selectedTitle, 'opencode title');
  assert.equal(single.overview.graphLinks, 1);
  assert.equal(single.toolbox.totalCalls, 3);
  assert.equal(single.tokens.partial, false);
  assert.equal(single.models.top[0].totalTokens, 734);
  assert.deepEqual(single.scope.availableProjects.map((p) => p.name), ['opencode-project']);
  assert.ok(!JSON.stringify(single.codebase).includes('kiro-private'));
  const noTokens = await buildWrappedStats({ ...options, scope: 'project', project: 'kiro-project', sources: 'kiro' });
  assert.equal(noTokens.tokens.available, false);
  assert.deepEqual(noTokens.models.top, []);
  assert.equal(noTokens.overview.totalChats, 1);
});

test('Wrapped never broadens an unmatched source, selected chat or year', async (t) => {
  const options = fixture(t);
  for (const filter of [
    { sources: 'unsupported' }, { sources: 'kiro', scope: 'chats', convIds: [oc] },
    { scope: 'chats', convIds: ['bad id'] }, { scope: 'chats', convIds: [] },
    { sources: 'opencode', scope: 'project', project: 'kiro-project' },
    { period: 'year', year: 2025 },
  ]) {
    const result = await buildWrappedStats({ ...options, ...filter });
    assert.equal(result.hasData, false, JSON.stringify(filter));
    assert.equal(result.scope.selectedTitle, '');
    assert.equal(result.overview.graphLinks, 0);
    assert.deepEqual(result.codebase.topFiles, []);
    assert.deepEqual(result.scope.convIds, []);
  }
});

test('Indexed period slices use cached days and never prorate whole-chat token counters', async (t) => {
  const options = fixture(t);
  const first = await listWrappedChats({ ...options, sources: 'kiro' });
  assert.equal(first.chats[0].convId, kiro);
  const period = { ...options, period: 'custom', from: '2026-01-02', to: '2026-01-02', sources: ['opencode', 'kiro'] };
  const partial = await buildWrappedStats(period);
  assert.equal(partial.cachedFiles, 5);
  assert.equal(partial.period.boundaryRescanned, 0);
  assert.equal(partial.overview.prompts, 2);
  for (const id of ['opencode', 'kiro']) {
    assert.equal(partial.sources.available.find(s => s.id === id).matchingChats, 1);
  }
  const otherYear = await buildWrappedStats({ ...options, sources: 'codex', period: 'year', year: 2024 });
  assert.equal(otherYear.sources.available.find(s => s.id === 'kiro').matchingChats, 0);
  assert.equal(partial.overview.responses, 2);
  assert.equal(partial.tokens.available, false);
  assert.equal(partial.toolbox.totalCalls, 4);
  assert.deepEqual(partial.codebase.topFiles.map((f) => f.name), ['second.js']);
  const shifted = await buildWrappedStats({ ...period, tzOffsetMin: -180 });
  assert.equal(shifted.cachedFiles, 0);
  assert.deepEqual(shifted.codebase.topFiles.map((f) => f.name), ['first.py']);
  const { db } = options;
  db.prepare("INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES (?, 4, 'user', 'More work', ?)").run(kiro, day1);
  db.prepare('UPDATE sessions SET turn_count = 5 WHERE session_uid = ?').run(kiro);
  const newer = await buildWrappedStats({ ...period, tzOffsetMin: -180 });
  assert.equal(newer.cachedFiles, 4);
  assert.equal(newer.overview.prompts, 3);
  const restricted = await buildWrappedStats({ ...options, cfg: { enabledSources: ['kiro'] } });
  assert.deepEqual(restricted.ideSplit.map((s) => s.id), ['kiro']);
  assert.equal(restricted.overview.prompts, 3);
  const empty = await buildWrappedStats({ db, cfg: { excludePaths: ['kiro-project', 'opencode-project'] } });
  assert.equal(empty.hasData, false, 'isolated DB never reads the external profile');
});
