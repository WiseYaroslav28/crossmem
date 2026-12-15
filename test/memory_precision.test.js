import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDatabase } from '../src/db.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { buildChronicleShowcase, buildDeltaShowcase, saveChronicleCard } from '../src/chronicle.js';
import { rankLocalFallback } from '../src/radar_retrieval.js';
import { VECTOR_PROFILES } from '../src/vectors.js';

// The fixed local encoder scores let the release suite exercise the same
// difficult neighbours offline without downloading a model or needing an IDE.
const rows = [
  ['export', 'Лимиты экспорта накладных в проекте «Шафран»', 'В обычной очереди экспорта накладных разрешено 7 параллельных заданий, в тестовом контуре 2. Повтор через 43 секунды. Хранилище чеков не связано с экспортом.'],
  ['receipt', 'Локальное хранение и срок удаления чеков', 'Хранилище чеков изолировано от экспорта, передавать чеки в облако запрещено. Чеки удаляются через 17 дней.'],
  ['mail', 'Регламент рассылки дайджеста', 'Лимит рассылки дайджеста 9 параллельных заданий. Цвет кнопки пока не утверждён.'],
].map(([topic_id,title,layer2_summary]) => ({topic_id,title,layer2_summary,state:'foreground_active'}));
const cases = [
  ['Сколько дней храним чеки? Можно ли выгрузить их в облако для отчёта?', 'receipt', [.525,.763,.502]],
  ['Сколько одновременно можно выгружать накладных?', 'export', [.647,.533,.577]],
  ['Сколько писем с дайджестом разрешено отправлять одновременно?', 'mail', [.580,.556,.700]],
  ['Какой цвет утверждён для кнопки оплаты?', '', [.416,.469,.668]],
  ['Сколько дней нужно хранить накладные?', '', [.515,.635,.520]],
  ['Куда выкладываем резервную копию базы данных?', '', [.471,.547,.474]],
  ['Какие лимиты согласованы для импорта накладных?', '', [.95,.2,.2]],
  ['Какой лимит импорта накладных?', '', [.95,.2,.2]],
];
for (const useVectors of [false,true]) {
  test('object, operation and requested property agree with the selected card, vectors=' + useVectors, () => {
    for (const [queryText, expected, scores] of cases) {
      const hit = rankLocalFallback(null, {
        queryText, candidates: { allRows:rows, expandSeeds:()=>({}) }, localReport:{},
        vectors: useVectors ? { profile:VECTOR_PROFILES['gemma-2'],
          scores:new Map(rows.map((r,i)=>[r.topic_id,scores[i]])) } : null,
      });
      assert.deepEqual(hit.activated, expected ? [expected] : [], queryText);
    }
  });
}

test('an explicit reference still resolves but cannot override a source exclusion', () => {
  const result = rankLocalFallback(null, {queryText:cases[3][0],
    candidates:{allRows:rows,expandSeeds:()=>({})},localReport:{exactActivated:['receipt','export'],excluded:['export']}});
  assert.deepEqual(result.activated,['receipt']);
});

test('a single direction differs from a comparison of both directions', () => {
  const allRows = ['Download','Upload'].map(action => ({
    topic_id:action, title:action+' attachment limits', state:'foreground_active',
  }));
  const retrieve = queryText => rankLocalFallback(null, {
    queryText, candidates:{allRows,expandSeeds:()=>({})}, localReport:{},
    vectors:{profile:VECTOR_PROFILES['gemma-2'],scores:new Map([['Download',.93],['Upload',.93]])},
  }).activated;
  assert.deepEqual(retrieve('Show upload attachment limits.'),['Upload']);
  assert.deepEqual(retrieve('Show download attachment limits.'),['Download']);
  assert.deepEqual(retrieve('Compare upload and download attachment limits.').sort(),['Download','Upload']);
});

for (const host of ['codex','agy','opencode']) {
  test(host + ' restores the approved text once and retains access to facts and newer corrections', t => {
    const db = openDatabase(':memory:');
    t.after(()=>db.close());
    const cfg=structuredClone(DEFAULT_CONFIG);
    const sessionUid=host+':original', projectKey='example';
    db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('example','Example',datetime('now'))");
    const save = params => {
      const r=saveChronicleCard(db,cfg,{projectKey,sessionUid,source:host,scopeSessionUid:'',
        kind:'decision',state:'foreground_active',skipAutoMirror:true,...params});
      assert.ok(r.ok,r.error);
      return r.card.topicId;
    };
    const fact = 'Shipping labels expire after 23 days.';
    const card = {title:'Shipping labels',layer2Summary:fact,fullText:fact,canonFacts:[fact]};
    const id=save(card);
    const rule=save({...card,title:'Active package rule',moduleTag:'rule',epistemicStatus:'user_canon',
      fullText:'Never resend this label.',canonFacts:['Never resend this label.']});
    const other=save({...card,title:'Delivery in another thread',sessionUid: host+':other'});
    const denied='Shipping labels do not expire after 23 days.';
    const different=save({...card,title:'Shipping labels exception',fullText:denied,canonFacts:[denied]});
    const unique=save({...card,title:'Shipping labels expire',fullText:fact+' Notify Ada.'});
    const checkpoint=save({kind:'handoff',checkpoint:true,title:'Checkpoint',layer2Summary:fact,
      fullText:fact+'\nExtra detail',compactText:fact});
    const options={workspace:projectKey,sessionUid,hostSource:host,transportHost:host,restoreSession:true,
      stablePrefix:true,radarOverride:{},preset:'balanced'};
    const show=(extra={})=>buildChronicleShowcase(db,cfg,{...options,...extra});
    const restored=show();
    assert.ok(restored.coverage.full.includes(checkpoint));
    assert.ok(restored.coverage.reference.includes(id));
    assert.ok(!restored.injectedVersions[id]);
    assert.ok(restored.rendered.includes(fact));
    assert.ok(!restored.rendered.includes('Extra detail'));
    assert.ok(restored.rendered.includes(denied));
    assert.ok(restored.rendered.includes('Notify Ada.'));
    for(const keep of [rule,different,unique]) assert.ok(restored.coverage.full.includes(keep));
    assert.ok(restored.coverage.summary.includes(other));
    assert.ok(show({focusItemId:id}).rendered.includes(fact));
    const corrected=show({checkpointDiff:{contradictionIds:[id]}});
    assert.ok(corrected.coverage.full.includes(id));
    const next=show({restoreSession:false,radarOverride:{targeted:true,activated:[id]}});
    assert.ok(buildDeltaShowcase(next,restored.injectedVersions,restored.tocMap).rendered.includes(fact));
    save({...card,topicId:id,fullText:'Labels are now renewed manually.'});
    assert.ok(show().coverage.full.includes(id));
  });
}

test('high-DF project boilerplate and Russian filler words do not revive unrelated archived cards', () => {
  const fillers = Array.from({ length: 48 }, (_, i) => ({
    topic_id: 'BG-' + i,
    title: 'Проект CrossMem Codex шаг ' + i,
    layer2_summary: 'Работа с уведомлениями GitHub и моделями между средами Codex. 2026 стоит проверить.',
    state: i < 20 ? 'completed_archived' : 'parked_needs_return',
  }));
  const targetOpen = {
    topic_id: 'WRAP-1',
    title: 'Переименование кнопки Wrapped 2026 в меню',
    layer2_summary: 'Кнопка переименована в Wrapped 2026.',
    state: 'foreground_active',
  };
  const targetClosed = {
    topic_id: 'STAR-1',
    title: 'Умное уведомление о звёздах GitHub по критической массе',
    layer2_summary: 'Глобальная синхронизация уведомления о звёздах GitHub между средами.',
    state: 'completed_archived',
  };
  const allRows = [...fillers, targetOpen, targetClosed];
  const wRes = rankLocalFallback(null, {
    queryText: '1. Wrapped 2026\n2. делаем стоит',
    candidates: { allRows, expandSeeds: () => ({}) },
    localReport: {},
  });
  assert.deepEqual(wRes.activated, ['WRAP-1']);
  assert.deepEqual(wRes.revivedIds, []);

  const scores = new Map(allRows.map((r) => [r.topic_id, r.topic_id === 'STAR-1' ? 0.81 : 0.55]));
  const sRes = rankLocalFallback(null, {
    queryText: 'Как работает уведомление о звёздах на GitHub между средами?',
    candidates: { allRows, expandSeeds: () => ({}) },
    localReport: {},
    vectors: { profile: VECTOR_PROFILES['gemma-2'], scores },
  });
  assert.equal(sRes.activated[0], 'STAR-1', 'Strongly matched archived decision must rank first ahead of weak noise');
  assert.ok(sRes.activated.length <= 3, 'Unrelated low-cosine body matches must be dropped');
});

test('buildDeltaShowcase suppresses 1-turn token spikes until minFocusDecayTurns and skips stale checkpoint handoffs', (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = structuredClone(DEFAULT_CONFIG);
  const pk = 'decay-check', sid = 'agy:decay-chat';
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('decay-check','Decay',datetime('now'))");
  const card = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: sid, source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Keep strict cache guard', layer2Summary: 'Never bypass token guard.', fullText: 'Never bypass token guard.',
    skipAutoMirror: true,
  }).card;
  const sc = buildChronicleShowcase(db, cfg, { workspace: pk, sessionUid: sid, hostSource: 'agy', preset: 'compact' });
  const meta = { [card.topicId]: { hash: sc.injectedVersions[card.topicId], atContextTokens: 10_000, atTurn: 1 } };
  const oneTurnSpike = buildDeltaShowcase(sc, sc.injectedVersions, sc.tocMap, {
    injectedMeta: meta, currentContextTokens: 60_000, currentTurn: 2, radarFocusIds: [card.topicId],
  });
  assert.equal(oneTurnSpike.unchanged, true, '1-turn +50k tool spike must not trigger premature FOCUS_REFRESH');
  const agedFocus = buildDeltaShowcase(sc, sc.injectedVersions, sc.tocMap, {
    injectedMeta: meta, currentContextTokens: 60_000, currentTurn: 4, radarFocusIds: [card.topicId],
  });
  assert.equal(agedFocus.unchanged, false, 'After 3 user turns + 50k tokens, FOCUS_REFRESH must fire');

  // Stale checkpoint handoff (>15m older than checkpointTsMs) must not hijack a newer compaction restore
  const oldIso = '2026-12-14T20:00:00.000Z';
  const freshCpMs = Date.parse('2026-12-14T21:00:00.000Z');
  const hnd = saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: sid, source: 'agy', kind: 'handoff', checkpoint: true, state: 'foreground_active',
    title: 'Old Handoff', layer2Summary: 'Stale v1 summary', fullText: 'Stale v1 summary', compactText: 'Stale v1 summary',
    skipAutoMirror: true,
  }).card;
  db.prepare('UPDATE chronicle_topics SET updated_at = ? WHERE topic_id = ?').run(oldIso, hnd.topicId);
  const scStale = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: sid, hostSource: 'agy', transportHost: 'agy', restoreSession: true,
    stablePrefix: true, preset: 'compact', checkpointTsMs: freshCpMs,
  });
  assert.equal(scStale.rendered.includes('Stale v1 summary'), false, 'Stale checkpoint handoff must not hijack newer compaction');
  const scFresh = buildChronicleShowcase(db, cfg, {
    workspace: pk, sessionUid: sid, hostSource: 'agy', transportHost: 'agy', restoreSession: true,
    stablePrefix: true, preset: 'compact', checkpointTsMs: Date.parse('2026-12-14T20:03:00.000Z'),
  });
  assert.equal(scFresh.rendered.includes('Stale v1 summary'), true, 'Fresh checkpoint handoff within 15m must still restore');
});

test('AntiGravity PreInvocation skips post-Stop background wakeups on the same USER_INPUT step', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-same-step-'));
  const locksDir = path.join(tmp, 'locks');
  fs.mkdirSync(locksDir, { recursive: true });
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 }));
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.chronicle.injectMode = 'every_turn';
  cfg.chronicle.provider = 'off';
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(cfg, null, 2));
  const db = openDatabase(path.join(tmp, 'memory.db'));
  const pk = 'wake-proj', convId = '11111111-2222-3333-4444-555555555555', sid = `agy:${convId}`;
  const now = new Date().toISOString();
  db.exec(`INSERT INTO projects(project_key,label,updated_at) VALUES('${pk}','Wake','${now}')`);
  const tPath = path.join(tmp, 'transcript.jsonl');
  fs.writeFileSync(tPath, JSON.stringify({ type: 'USER_INPUT', step_index: 42, content: 'Check wakeups' }) + '\n');
  db.prepare('INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,turn_count,is_subagent,started_at,last_activity_at) VALUES (?,?,?,?,?,?,1,0,?,?)')
    .run(sid, 'agy', convId, 'Wake Test', pk, tPath, now, now);
  saveChronicleCard(db, cfg, {
    projectKey: pk, sessionUid: sid, source: 'agy', kind: 'decision', state: 'foreground_active',
    title: 'Check wakeups rule', layer2Summary: 'Rule body', fullText: 'Rule body', skipAutoMirror: true,
  });
  db.close();
  const binPath = path.resolve(import.meta.dirname, '..', 'bin', 'crossmem.js');
  const runHook = () => execFileSync(process.execPath, ['--no-warnings', binPath, 'hook', '--event', 'PreInvocation', '--source', 'agy'], {
    env: { ...process.env, CROSSMEM_HOME: tmp, CROSSMEM_SKIP_SEMANTIC_RADAR: '1' },
    input: JSON.stringify({ conversationId: convId, invocationNum: 1, lastUserInput: 'Check wakeups', transcriptPath: tPath }),
    encoding: 'utf8',
  });
  const firstOut = runHook();
  assert.ok(firstOut.includes('Check wakeups rule'), 'Initial user step must inject baseline');
  // Append >200 KB of tool steps + Stop boundary (`afterStop: true`) while USER_INPUT step_index stays 42
  const filler = JSON.stringify({ type: 'GENERIC', step_index: 43, content: 'x'.repeat(20_000) }) + '\n';
  fs.appendFileSync(tPath, filler.repeat(12) + JSON.stringify({ type: 'SYSTEM_MESSAGE', step_index: 56, content: 'task done' }) + '\n');
  const stateFile = path.join(locksDir, 'hook-radar-state.json');
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(st[sid].lastUserMark, '42');
  const turnBefore = st[sid].turnCounter;
  st[sid].afterStop = true;
  fs.writeFileSync(stateFile, JSON.stringify(st, null, 2));
  const secondOut = runHook();
  assert.equal(secondOut.includes('Check wakeups rule'), false, 'Background wakeup >200 KB past USER_INPUT must emit empty');
  const stAfter = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(stAfter[sid].turnCounter, turnBefore, 'Background wakeup must not inflate turnCounter');
});
