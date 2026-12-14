import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { buildChronicleShowcase, listChronicleCardsByPlanes, buildLocalPreTurnRadar, setEphemeralRadarState } from '../src/chronicle.js';
import { rankLocalFallback } from '../src/radar_retrieval.js';
import { callCliJson, startHotCliBroker } from '../src/cli_pool.js';
import { runPreTurnRadar, refinePreTurnRadarWithDecisions, diffCheckpointAgainstChronicle } from '../src/providers.js';

function fixture(t, source = 'codex', count = 479) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle, { provider: 'openrouter', radarEnabled: true, radarSemantic: true });
  const projectKey = 'radar', sessionUid = source + ':turn';
  upsertProject(db, { projectKey, label: 'Radar' }, cfg);
  const put = db.prepare(`INSERT INTO chronicle_topics (
    topic_id,project_key,kind,title,state,layer2_summary,layer3_json,last_source,scope_session_uid,
    last_direct_touched_turn,created_at,updated_at)
    VALUES(?,?,'decision',?,?,?,?,?,?,?,'2026-01-01','2026-01-01')`);
  // The oldest cards are archived, outside the former SQL and classifier windows.
  for (let i = 0; i < count; i++) {
    put.run('TOP-' + i, projectKey, 'Topic ' + i, i < 25 ? 'completed_archived' : 'foreground_active',
      'Context ' + 'decision '.repeat(14), JSON.stringify({ canonFacts: Array.from({ length: 6 }, (_, j) => ({ text: 'fact #' + j })) }),
      source, '', i);
  }
  put.run('HIDDEN', projectKey, 'Hidden topic', 'foreground_active', '', '{}', source, source + ':private', count);
  const opts = {
    projectKey, sessionUid, hostSource: source,
    queryText: Array.from({ length: 15 }, (_, i) => 'Part ' + i).join('\n\n'),
    localReport: { ok: true, activated: ['TOP-2'], exactActivated: ['TOP-2'], excluded: ['TOP-3'] },
    providersOverride: { geminiKeys: [{ key: 'offline-test', id: source }], tpmLimit: 1000000,
      openrouterApiKey: 'offline', openrouterBaseUrl: 'https://example.invalid' },
  };
  return { db, cfg, opts };
}

function decisionReply(answers) {
  return new Response(JSON.stringify({ answers, usage: { total_input_tokens: 100 } }));
}

test('a short follow-up recalls the prior plan after an unrelated aside without reviving unrelated or private plans', t => {
  const { db, cfg, opts } = fixture(t, 'codex', 32);
  const sessionUid = opts.sessionUid;
  db.prepare(`INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count)
    VALUES(?,'codex','turn','radar','no-real-transcript',2)`).run(sessionUid);
  const message = db.prepare("INSERT INTO messages(session_uid,turn_index,role,phase,text) VALUES(?,?,'assistant','final_answer',?)");
  message.run(sessionUid, 0, 'План работ. Настроить миграцию хранилища и резервное копирование.');
  message.run(sessionUid, 1, 'Сейчас отвечу на короткий вопрос о цветах.');
  const update = db.prepare('UPDATE chronicle_topics SET title=?,last_session_uid=? WHERE topic_id=?');
  update.run('Миграция хранилища и резервное копирование', sessionUid, 'TOP-25');
  update.run('План экспорта медиафайлов', 'codex:other', 'TOP-28');
  update.run('План резервного копирования', sessionUid, 'HIDDEN');
  update.run('Миграция хранилища и резервное копирование', sessionUid, 'TOP-4');
  let candidates;
  const queryText = 'А ты всё из того плана сделал?';
  const localReport = buildLocalPreTurnRadar(db, cfg, {
    ...opts, queryText, persist: false, onCandidates: matches => { candidates = matches; },
  });
  const result = rankLocalFallback(db, {
    candidates, localReport, queryText, sessionUid, prevAssistantText: 'Сейчас отвечу на короткий вопрос о цветах.',
  });
  assert.deepEqual(result.activated, ['TOP-25']);
  assert.equal(result.selectionMethod, 'local_ranked');
  assert.equal(result.revivedCount, 0);
});

for (const source of ['agy', 'codex', 'claude', 'opencode', 'kiro']) {
  test(source + ' linked IDE with a higher turn number cannot age out a fresh local card', t => {
    const { db, cfg, opts } = fixture(t, source, 32);
    const view = { ...opts, cfg, viewScope: 'all', queryText: '', limit: 150 };
    db.prepare("UPDATE chronicle_topics SET last_session_uid=? WHERE topic_id='TOP-31'").run(opts.sessionUid);
    upsertProject(db, { projectKey: 'linked', label: 'Other' }, cfg);
    db.prepare('UPDATE projects SET linked_keys_json=? WHERE project_key=?').run('["linked"]', opts.projectKey);
    db.exec("UPDATE chronicle_topics SET project_key='linked',last_touched_turn=433,last_direct_touched_turn=433,last_session_uid='other' WHERE topic_id='TOP-27'");
    const list = listChronicleCardsByPlanes(db, view);
    assert.equal(list.plane1.find(item => item.topicId === 'TOP-31')?.directStepsAgo, 0);
    assert.equal(list.currentTurn, 31);
    assert.ok(!list.plane1.some(item => item.topicId === 'TOP-27'));
    const preview = buildChronicleShowcase(db, cfg, { ...view, preset: 'compact' });
    assert.ok(preview.counts.plane1 > 0);
  });

  test(source + ' project focus and archive stay stable across temporary promotions in the agent context', t => {
    const { db, cfg, opts } = fixture(t, source, 140);
    const view = { ...opts, cfg, viewScope: 'all', queryText: '', limit: 150 };
    const read = () => listChronicleCardsByPlanes(db, view);
    const before = read();
    const promoted = Array.from({ length: 101 }, (_, i) => 'TOP-' + i);
    setEphemeralRadarState(db, opts.sessionUid, {
      activated: promoted, indirectP2: ['TOP-102'], indirectP3: ['TOP-139'], shiftedAway: ['TOP-138'],
    });
    const after = read();
    assert.deepEqual(after.counts, before.counts);
    assert.deepEqual(after.viewTotals, before.viewTotals);
    assert.equal(after.counts.archive, 25);
    const preview = buildChronicleShowcase(db, cfg, { ...view, preset: 'compact', priorityIds: promoted });
    assert.ok(preview.counts.plane1 >= promoted.length);
    assert.ok(preview.coverage.full.concat(preview.coverage.summary, preview.coverage.reference).includes(promoted[0]));
  });

  test(source + ' semantic radar traverses all permitted pages, including old archives and exact hits', async t => {
    const { db, cfg, opts } = fixture(t, source);
    const seen = new Set();
    const inputs = [];
    const result = await refinePreTurnRadarWithDecisions(db, cfg, {
      ...opts,
      fetchImpl: async (_url, init) => {
        const { input, questions } = JSON.parse(init.body);
        inputs.push(input);
        const answers = {};
        for (const [key, value] of Object.entries(questions)) {
          const id = value.instructions.match(/TOP-\d+/)?.[0];
          assert.ok(id && input.includes('[' + id + ']'));
          assert.ok(!seen.has(id));
          seen.add(id);
          answers[key] = { noul: id === 'TOP-2' ? 0.1 : 0.9 };
        }
        return decisionReply(answers);
      },
    });
    assert.ok(result.semanticUsed, result.fallbackReason);
    assert.equal(result.segmentCount, 15);
    assert.ok(inputs.length > 1);
    assert.ok(inputs.every(x => x.includes('[Subtopic 15] Part 14') && x.length <= 24000 && !x.includes('HIDDEN')));
    assert.equal(seen.size, 478);
    assert.equal(result.evaluatedCount, 478);
    assert.equal(result.activated.length, 478);
    assert.ok(result.activated.includes('TOP-2'));
    assert.ok(result.revivedIds.includes('TOP-0'));
    assert.equal(result.revivedIds.length, 24);
    assert.ok(!result.activated.includes('TOP-3'));
    const saved = db.prepare('SELECT activated_ids_json FROM ephemeral_radar_state WHERE session_uid=?').get(opts.sessionUid);
    assert.deepEqual(JSON.parse(saved.activated_ids_json), result.activated);
  });
}

test('CLI JSON radar merges full pages, validates IDs per page and keeps all groups', async t => {
  const { db, cfg, opts } = fixture(t);
  const pages = [];
  const result = await runPreTurnRadar(db, cfg, {
    ...opts,
    fetchImpl: async (_url, init) => {
      const prompt = JSON.parse(init.body).messages[1].content;
      pages.push(prompt);
      const ids = Array.from(prompt.matchAll(/^(TOP-\d+) \|/gm), m => m[1]);
      const report = {
        activated: [...ids.filter(x => Number(x.slice(4)) % 3 === 0), 'TOP-1', 'HIDDEN'],
        indirect_p2: ids.filter(x => Number(x.slice(4)) % 3 === 1),
        indirect_p3: ids.filter(x => Number(x.slice(4)) % 3 === 2),
        excluded: ['TOP-30'],
      };
      // Respond with a valid ID from the wrong page and ensure it is ignored.
      if (ids.includes('TOP-1')) report.activated = report.activated.filter(x => x !== 'TOP-1');
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(report) } }] }));
    },
  });
  assert.ok(result.ok, result.reason);
  assert.ok(pages.length > 1 && pages.every(x => x.length <= 46000 && !x.includes('HIDDEN')));
  const { activated, indirectP2, indirectP3, excluded } = result.report;
  assert.equal(result.evaluatedCount, 479);
  assert.ok(activated.includes('TOP-0') && activated.includes('TOP-2'));
  assert.ok(result.report.revivedIds.includes('TOP-0'));
  assert.equal(result.report.revivedCount, result.report.revivedIds.length);
  assert.ok(!activated.includes('TOP-1') && !activated.includes('TOP-30'));
  assert.ok(indirectP2.includes('TOP-1') && !indirectP3.includes('TOP-2'));
  assert.ok([activated, indirectP2, indirectP3].every(g => g.length > 100));
  assert.equal(new Set([...activated, ...indirectP2, ...indirectP3, ...excluded]).size, 479);
});

test('a missing decision on a later page keeps pre-existing state and returns the local result', async t => {
  const { db, cfg, opts } = fixture(t);
  setEphemeralRadarState(db, opts.sessionUid, { activated: ['TOP-48'] });
  const state = () => db.prepare('SELECT * FROM ephemeral_radar_state WHERE session_uid=?').get(opts.sessionUid);
  const before = state();
  let calls = 0;
  const result = await refinePreTurnRadarWithDecisions(db, cfg, {
    ...opts,
    fetchImpl: async (_url, init) => {
      calls++;
      const keys = Object.keys(JSON.parse(init.body).questions);
      if (calls === 2) keys.pop();
      return decisionReply(Object.fromEntries(keys.map(key => [key, { noul: 0.94 }])));
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.semanticUsed, false);
  assert.equal(result.fallbackReason, 'INCOMPLETE_ANSWERS');
  assert.deepEqual(result.activated, opts.localReport.activated);
  assert.deepEqual(state(), before);
});

test('empty projects do not invoke either provider', async t => {
  const { db, cfg, opts } = fixture(t, 'codex', 0);
  let calls = 0;
  opts.fetchImpl = async () => { calls++; throw new Error('unexpected provider call'); };
  assert.equal((await runPreTurnRadar(db, cfg, opts)).skipped, 'empty_toc');
  assert.equal((await refinePreTurnRadarWithDecisions(db, cfg, opts)).fallbackReason, 'no_cards');
  assert.equal(calls, 0);
});

test('one foreground deadline stops the page loop without starting more requests', async t => {
  const { db, cfg, opts } = fixture(t);
  let calls = 0;
  const result = await refinePreTurnRadarWithDecisions(db, cfg, {
    ...opts, timeoutMs: 300,
    fetchImpl: async (_url, { signal }) => {
      calls++;
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.fallbackReason, 'TIMEOUT');
  assert.deepEqual(result.activated, opts.localReport.activated);
  const expired = await callCliJson({ runner: 'codex', useBroker: false, deadlineMs: Date.now() - 1 });
  assert.equal(expired.reason, 'cli_timeout');
});

test('a rejected CLI handshake releases its child before the next job and disables nested brokers', async t => {
  const exists = fs.existsSync, stat = fs.statSync;
  const isStub = file => /[\\/]agy(?:\.exe)?$/i.test(String(file));
  t.mock.method(fs, 'existsSync', file => isStub(file) || exists(file));
  t.mock.method(fs, 'statSync', file => isStub(file) ? { isFile: () => true } : stat(file));
  let active = 0, starts = 0;
  const envs = [];
  t.mock.method(childProcess, 'spawn', (_bin, _args, {env}) => {
    assert.equal(active, 0);
    starts++;
    active++;
    envs.push(env);
    const proc = new EventEmitter();
    Object.assign(proc, {exitCode:null, stdin:new PassThrough(), stdout:new PassThrough(), stderr:new PassThrough()});
    proc.kill = () => { active--; proc.emit('exit'); };
    proc.stdin.once('data', () => proc.stdout.write('{"id":1,"error":{"message":"broken handshake"}}\n'));
    return proc;
  });
  syncBuiltinESMExports();
  const original = process.env.CROSSMEM_CLI_CHILD;
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    if (original === undefined) delete process.env.CROSSMEM_CLI_CHILD;
    else process.env.CROSSMEM_CLI_CHILD = original;
  });
  for (let i = 0; i < 4; i++) {
    const result = await callCliJson({runner:'agy', useBroker:false});
    assert.equal(result.ok, false);
    assert.match(result.reason, /broken handshake/);
    assert.equal(active, 0);
  }
  assert.equal(starts, 4);
  for (const env of envs) {
    assert.equal(env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
    for (const flag of ['CROSSMEM_CLI_CHILD','CROSSMEM_NO_DAEMON','CROSSMEM_NO_AUTO_SYNC']) assert.equal(env[flag], '1');
  }
  process.env.CROSSMEM_CLI_CHILD = '1';
  assert.equal((await startHotCliBroker()).reason, 'anti_recursion_guard');
});

test('with memory for one session a busy CLI skips stale radar work and aborts a stalled handshake', async t => {
  t.mock.method(os, 'freemem', () => 1200 * 1048576);
  const exists = fs.existsSync, stat = fs.statSync;
  const isStub = file => /[\\/]agy(?:\.exe)?$/i.test(String(file));
  t.mock.method(fs, 'existsSync', file => isStub(file) || exists(file));
  t.mock.method(fs, 'statSync', file => isStub(file) ? { isFile: () => true } : stat(file));
  let starts = 0, stops = 0;
  t.mock.method(childProcess, 'spawn', () => {
    starts++;
    const proc = new EventEmitter();
    Object.assign(proc, { exitCode: null, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
    proc.kill = () => { stops++; proc.emit('exit'); };
    return proc;
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const request = { runner: 'agy', useBroker: false, deadlineMs: Date.now() + 150 };
  const [first, second] = await Promise.all([callCliJson(request), callCliJson(request)]);
  assert.equal(first.ok, false);
  assert.match(second.reason, /cli_busy/);
  assert.equal(starts, 1);
  assert.equal(stops, 1);
});

test('checkpoint comparison covers every active card and fact, including contradictions on the final page', async t => {
  const { db, cfg, opts } = fixture(t);
  const inputs = [];
  const result = await diffCheckpointAgainstChronicle(db, cfg, {
    ...opts, checkpointText: 'We agreed to keep the original implementation in all deployments throughout the transition.',
    fetchImpl: async (_url, init) => {
      const { input, questions } = JSON.parse(init.body);
      inputs.push(input);
      const answers = {};
      for (const [key, q] of Object.entries(questions)) {
        answers[key] = { noul: key.startsWith('cov_') || q.instructions.includes('(TOP-25)') ? 0.9 : 0.1 };
      }
      return decisionReply(answers);
    },
  });
  assert.equal(result.usedDecision, true, result.reason);
  assert.ok(inputs.length > 1 && inputs.every(x => x.length <= 24000 && x.includes('fact #5') && !x.includes('HIDDEN')));
  assert.equal(result.evaluatedCount, 454);
  assert.equal(result.coveredIds.length, 453);
  assert.deepEqual(result.contradictionIds, ['TOP-25']);
});

test('Gemini per-request question limit is a page boundary, never a candidate limit', async t => {
  const { db, cfg, opts } = fixture(t, 'codex', 0);
  const counts = [];
  const result = await diffCheckpointAgainstChronicle(db, cfg, {
    ...opts, checkpointText: 'The current implementation of the reviewed components is up to date and remains in use.',
    candidateCards: Array.from({ length: 1137 }, (_, i) => ({ topicId: 'T' + i, title: 'A' })),
    fetchImpl: async (_url, init) => {
      const names = Object.keys(JSON.parse(init.body).questions);
      counts.push(names.length);
      return decisionReply(Object.fromEntries(names.map(name => [name, { noul: name.startsWith('cov_') ? 1 : 0 }])));
    },
  });
  assert.ok(result.usedDecision, result.reason);
  assert.equal(result.coveredIds.length, 1137);
  assert.deepEqual(counts, [1000, 1000, 274]);
});
