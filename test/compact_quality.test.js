import test from 'node:test';
import { longFixture } from '../scripts/compact-recall-fixture.mjs';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { compileCompactInstructions, extractSmartCompactPlan, buildActiveWindowSkeleton, seedChronicleFromSession } from '../src/compact.js';
import { compactJobHealth } from '../src/compact_jobs.js';
import { analyzeCompact } from '../src/compact_api.js';
import { transcriptParts, analyzeTranscript } from '../src/compact_coverage.js';

const cfg = { chronicle: { provider: 'byok-gemini' } };
function fixture(t, source = 'codex') {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const sessionUid = source + ':saffron';
  db.exec("INSERT INTO projects(project_key,label,updated_at) VALUES('test','Example',datetime('now'))");
  db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,?,'saffron','test','sample://compact',0)").run(sessionUid, source);
  const add = db.prepare('INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,?,?,?)');
  let ix = 0;
  function push(role,text) { add.run(sessionUid, ix++, role, text); }
  const prompts = [];
  function options(respond) {
    return {
      sessionUid, hostSource: source, autoDescribeMedia: false, useDecisionTriage: false,
      providersOverride: { rotation:'failover', geminiKeys:[{id:'test',label:'test',key:'mock-provider-key'}] },
      fetchImpl: async (_url, init) => {
        const prompt = JSON.parse(init.body).contents.at(-1).parts.at(-1).text;
        prompts.push(prompt);
        const text = JSON.stringify(respond(prompt, prompts.length));
        return {ok:true, status:200, text:async()=>JSON.stringify({candidates:[{content:{parts:[{text}]}}]})};
      },
    };
  }
  return { db, sessionUid, push, prompts, options };
}

for (const source of ['agy','codex','opencode','claude','kiro']) {
  test(source + ' compact sends all in-budget turns and rescues missed user bans', async t => {
    const {db, push, prompts, options} = fixture(t,source);
    const names = longFixture(push);
    const opts = options(() => ({theses:[{id:'one', title:'Регион', detail:'Агава', turn_refs:[0,9999]}]}));
    const result = await extractSmartCompactPlan(db,cfg,opts);
    assert.equal(result.usedLlm, true, result.error);
    assert.equal(prompts.length, 1);
    for (const word of names) assert.ok(prompts[0].includes(word),word);
    assert.equal(result.window.coverage.includedTurns,120);
    assert.deepEqual(result.theses[0].turnRefs,[0]);
    for (const ban of ['Бархат','Тундра']) {
      assert.ok(result.theses.some(t=>t.detail.includes(ban) && t.review && t.recommendedMode === 'keep'));
      assert.ok(result.handoffDraft.compactText.includes(ban));
    }
    await extractSmartCompactPlan(db,cfg,opts);
    assert.equal(prompts.length, 1);
    db.exec("UPDATE messages SET text=replace(text,'Агава','Омега') WHERE turn_index=0");
    await extractSmartCompactPlan(db,cfg,opts);
    assert.equal(prompts.length, 2);
    assert.ok(prompts[1].includes('Омега'));
  });
}

test('400 placements survive intake and paging without repeating or splitting a surrogate', t => {
  const {db, sessionUid} = fixture(t);
  const insert = db.prepare('INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,?,?,?)');
  const cases = [
  ['Решение по срокам согласования заявок принимает группа Сапфир.','решение'],
  ['Категорически запрещено удалять папку Сапфир.','запрещено'],
  ['Никогда не удалять папку Сапфир.','никогда'],
  ['Для приёмки нужна подпись группы Сапфир.','обычная формулировка'],
  ['Для приёмки нужна подпись группы Сапфир.','длинное сообщение']
  ];
  for (const count of [40,80,120,240]) {
    db.exec('DELETE FROM messages');
    const filler = 'Проверь данные в макете. ';
    for (let j=0;j<count;j++) insert.run(sessionUid,j,j%2?'assistant':'user',filler);
    const update = db.prepare('UPDATE messages SET text=? WHERE turn_index=?');
    for (const [text,type] of cases) {
      for (let i=0;i<20;i++) {
        const ix = Math.floor(i*count/20/2)*2;
        const whole = (type==='длинное сообщение' ? '🌍'.repeat(1533) : '') + text;
        update.run(whole,ix);
        const {entries} = buildActiveWindowSkeleton(db,sessionUid);
        const pages = transcriptParts(entries,1200);
        assert.ok(pages.every(p=>p.text.length<=1200 && p.text.isWellFormed()));
        assert.equal(pages.flatMap(p=>p.rows).filter(r=>r.id===ix).map(r=>r.text).join(''),whole);
        update.run(filler,ix);
      }
    }
  }
});

test('retries and appends reuse only identical parts and never turn a partial run into a plan', async t => {
  const { db, push, prompts, options } = fixture(t);
  push('user', 'Start ' + 'sample paragraph '.repeat(3500) + ' End');
  const updates = [];
  let fail = true;
  const opts = { ...options((_, n) => fail && n === 2
    ? { theses: [] } : { theses: [{ id: 'ok', title: 'sample paragraph', turn_refs: [0] }] }),
    onProgress: p => updates.push(p) };
  assert.equal((await extractSmartCompactPlan(db, cfg, opts)).ok, false);
  assert.equal(db.prepare('select count(*) n from compact_plan_cache').get().n, 0);
  fail = false;
  prompts.length = updates.length = 0;
  const result = await extractSmartCompactPlan(db, cfg, opts);
  assert.equal(result.ok, true);
  const total = result.window.coverage.analysisParts;
  assert.equal(result.window.coverage.cachedParts, 1);
  assert.equal(prompts.length, total - 1);
  assert.equal(result.requestsMade, total - 1);
  assert.deepEqual(updates.filter(p => p.stage === 'analysis').map(p => p.done),
    Array.from({ length: total }, (_, i) => i));
  assert.equal(updates.at(-2).stage, 'verify');
  assert.equal(updates.at(-2).done, total);
  assert.equal(updates.at(-1).stage, 'compile');
  fail = true;
  prompts.length = 0;
  assert.equal((await extractSmartCompactPlan(db, cfg, { ...opts, forceRefresh: true })).ok, false);
  push('user', 'changed input');
  fail = false;
  prompts.length = 0;
  const appended = await extractSmartCompactPlan(db, cfg, opts);
  assert.equal(appended.ok, true);
  assert.ok(appended.window.coverage.cachedParts > 0);
  assert.ok(prompts.at(-1).includes('changed input'));
  assert.ok(!prompts.some(p => p.includes('Start sample paragraph')));
  db.exec("UPDATE messages SET text = 'Replaced ' || text WHERE turn_index = 0");
  prompts.length = 0;
  const next = await extractSmartCompactPlan(db, cfg, opts);
  assert.ok(prompts[0].includes('Replaced Start'));
  assert.ok(next.window.coverage.cachedParts < next.window.coverage.analysisParts);
});

test('two subscribers to one running analysis share requests and get isolated view data', async t => {
  const { db, push, options, prompts, sessionUid } = fixture(t);
  push('user', 'Make a sample');
  const { fetchImpl, providersOverride } = options(() => ({ theses: [{ title: 'sample', turn_refs: [0] }] }));
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const transport = { providersOverride, fetchImpl: async (...args) => { await held; return fetchImpl(...args); } };
  const first = analyzeCompact(db, cfg, { sessionUid }, { ...transport, onProgress() { throw Error('disconnected'); } });
  await new Promise(resolve => setImmediate(resolve));
  const events = [];
  const second = analyzeCompact(db, cfg, { sessionUid }, { ...transport, onProgress: p => events.push(p) });
  const health = compactJobHealth();
  assert.equal(health.active.length, 1);
  assert.equal(health.active[0].joined, 1);
  assert.doesNotMatch(JSON.stringify(health), /saffron|sample|mock-provider/);
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.notEqual(a.plan, b.plan);
  assert.equal(compactJobHealth().active.length, 0);
  assert.equal(compactJobHealth().recent[0].outcome, 'complete');
  assert.equal(prompts.length, 1);
  assert.equal(events[0].stage, 'analysis');
  assert.equal(events.at(-1).stage, 'compile');
  assert.ok(events.every(p => p.elapsedMs >= 0));
});

test('progress reports queue position without changing completed parts', async () => {
  const events = [];
  const result = await analyzeTranscript([{ label:'[user] ', text:'review', id:0 }], 1200, false,
    async (body, prior, onQueue) => {
      [2, 1, 0].forEach(onQueue);
      return { result: { ok:true, json:{ theses:[{ title:'review', turn_refs:[0] }] } } };
    }, p => events.push([p.stage, p.ahead, p.done]));
  assert.equal(result.ok, true);
  assert.deepEqual(events, [['analysis', undefined, 0], ['queued', 2, 0], ['queued', 1, 0],
    ['analysis', 0, 0], ['verify', undefined, 1]]);
});

test('long sessions stage every page in order, clean scoped IDs and never cache a partial result', async t => {
  const {db,push,prompts,options} = fixture(t);
  push('user','alpha ' + 'one two '.repeat(3000) + ' middle ' + 'foo bar '.repeat(3000) + ' omega');
  const result = await extractSmartCompactPlan(db,cfg,options((_,n)=>({
    theses: [{id:'a',title:'Segment '+n,detail:'Detail '+n,turn_refs:[0],recommended_mode:'keep'}],
  })));
  assert.ok(result.usedLlm);
  assert.ok(prompts.length>=3);
  assert.ok(prompts.every(p=>p.length<=24000));
  for (const token of ['alpha','middle','omega']) assert.ok(prompts.some(p=>p.includes(token)));
  assert.equal(new Set(result.theses.map(t=>t.id)).size, prompts.length);
  assert.equal(result.window.coverage.analysisParts,prompts.length);
  db.exec('DELETE FROM compact_plan_cache');
  prompts.length = 0;
  const failed = await extractSmartCompactPlan(db,cfg,options((_,n)=>n===1 ? {theses:[{title:'Start'}]} : {theses:[]}));
  assert.equal(failed.ok,false);
  assert.equal(failed.handoffDraft,undefined);
  assert.equal(db.prepare('SELECT count(*) n FROM compact_plan_cache').get().n,0);
  prompts.length = 0;
  const seeded = await seedChronicleFromSession(db,cfg,options(()=>({ops:[]})));
  assert.ok(seeded.ok);
  assert.ok(prompts.at(-1).includes('omega'));
  assert.ok(prompts.length>=3);
});

test('retry only truncated page, reject invented mechanisms, preserve later corrections', async () => {
  const entries = [1,2].map(id=>({id, label:'[#'+id+'] ', role:'user',
    text:'w'.repeat(650)+' '+(id===1?'Queue limit 4':'Queue limit 7. Keep receipts for 17 days.')}));
  let calls = 0;
  const r = await analyzeTranscript(entries,2400,false,async body=>{
    calls++;
    const t = calls===2 ? [{id:'a',title:'Queue',detail:'Limit 4',turn_refs:[1]}]
      : [{id:'b',title:'Queue',detail:'Limit 7',turn_refs:[2],supersedes:['p1_a']},
        {id:'c',title:'Receipts',detail:'Delete automatically after 17 days.',turn_refs:[2]}];
    return {result:calls===1?{ok:false,reason:'output_truncated'}:{ok:true,json:{theses:t}},
      priorIds:new Set(['p1_a']),cardsText:''};
  });
  assert.equal(r.ok,true);
  assert.ok(calls>2);
  assert.equal(r.json.theses[0].recommended_mode,'drop');
  assert.ok(r.json.theses.some(t=>t.review && t.detail.includes('17 days')));
  assert.doesNotMatch(JSON.stringify(r.json),/automatically/);
});

test('approved brief is restored as brief while source preserves detail and drops exclusions',()=>{
  const p = compileCompactInstructions({sessionUid:'codex:saffron',sessionSource:'codex',projectKey:'test',
    theses:[{id:'a',title:'Queue',detail:'Allowed long example',briefLine:'Concise',recommendedMode:'brief'},
      {id:'b',title:'Removed',detail:'hidden words',recommendedMode:'drop'},
      {id:'c',title:'Rule',detail:'Must be included.',recommendedMode:'keep'}]});
  const draft=p.handoffDraft;
  assert.match(draft.fullText,/Allowed long example/);
  assert.match(draft.compactText,/Concise/);
  assert.match(draft.compactText,/Must be included/);
  assert.doesNotMatch(draft.compactText+draft.canonFacts.join(' '),/Allowed long example|hidden words|Removed/);
  assert.equal(p.compactDirectPrompt, '');
  assert.doesNotMatch(JSON.stringify(draft), /hidden words|Removed/);
  assert.match(p.compactDirective, /KEEP IN FULL[\s\S]*Must be included/);
  assert.match(p.compactDirective, /COMPRESS TO BRIEF[\s\S]*Concise/);
  assert.match(p.compactDirective, /SILENTLY OMIT[\s\S]*Removed/);
  assert.deepEqual(p.omittedTopics, ['Removed']);
});

test('compileCompactInstructions preserves unbounded keep/brief/drop lists and custom notes without mid-word truncation',()=>{
  const theses = [
    ...Array.from({length:11},(_,i)=>({id:'k'+i,title:`Keep topic #${i+1} with exact path /etc/config/rule-${i+1}.conf`,detail:`Full detail for keep #${i+1} with causal rationale.`,recommendedMode:'keep'})),
    ...Array.from({length:9},(_,i)=>({id:'b'+i,title:`Brief topic #${i+1} infrastructure milestone`,briefLine:`Smart 1-line summary for brief #${i+1}.`,detail:'Long raw detail',recommendedMode:'brief'})),
    ...Array.from({length:10},(_,i)=>({id:'d'+i,title:`Dropped dead-end branch #${i+1} Cloudflare proxy`,detail:'Abandoned',recommendedMode:'drop'})),
  ];
  const customNotes = Array.from({length:6},(_,i)=>({text:`Custom operator rule #${i+1}: never edit production without explicit sign-off`,mode:'keep'}));
  const p = compileCompactInstructions({sessionUid:'agy:full-test',sessionSource:'agy',projectKey:'test',theses},{customNotes});
  assert.equal(p.compactDirectPrompt, '');
  assert.match(p.compactPrompt, /Keep topic #11 with exact path \/etc\/config\/rule-11\.conf/);
  assert.match(p.compactPrompt, /Full detail for keep #11 with causal rationale/);
  assert.match(p.compactPrompt, /Smart 1-line summary for brief #9/);
  assert.match(p.compactPrompt, /Dropped dead-end branch #10 Cloudflare proxy/);
  assert.match(p.compactPrompt, /Custom operator rule #6: never edit production without explicit sign-off/);
  assert.equal(p.omittedTopics.length, 10);
  assert.doesNotMatch(JSON.stringify(p.handoffDraft), /Dropped dead-end branch/);
});

test('extractSmartCompactPlan records UI-language reason prompt, rule guard, and Gemini Decision calibration', async t => {
  const { db, push, prompts, options } = fixture(t, 'agy');
  push('user', 'We agreed on the release pipeline and must never skip CI checks.');
  push('assistant', 'Understood, CI checks stay mandatory. Old draft branch can be ignored.');
  const baseOpts = options(() => ({
    summary_headline: 'Release pipeline setup',
    theses: [
      {
        id: 't1', title: 'Mandatory CI checks', tag: 'decision', recommended_mode: 'drop',
        detail: 'Never skip CI checks before publishing a tag.', brief_line: 'CI checks are mandatory.',
        turn_refs: [0], reason: 'Bestätigte Regel für Releases.',
      },
      {
        id: 't2', title: 'Old draft branch', tag: 'done', recommended_mode: 'keep',
        detail: 'Old draft branch is no longer used.', brief_line: 'Obsolete branch.',
        turn_refs: [1], reason: 'Abgeschlossener Entwurf.',
      },
    ],
  }));
  const fetchImpl = async (url, init) => {
    if (String(url).includes('gemini-decision-1') || String(init?.body || '').includes('"questions"')) {
      return {
        ok: true, status: 200,
        json: async () => ({
          answers: {
            th0: { score: 2.6 },
            th1: { score: 0.3 },
          },
        }),
        text: async () => JSON.stringify({
          answers: {
            th0: { score: 2.6 },
            th1: { score: 0.3 },
          },
        }),
      };
    }
    return baseOpts.fetchImpl(url, init);
  };
  const res = await extractSmartCompactPlan(db, cfg, {
    ...baseOpts,
    lang: 'de',
    useDecisionTriage: true,
    fetchImpl,
  });
  assert.equal(res.ok, true, res.error);
  assert.match(prompts[0], /ALWAYS write "reason" strictly in Deutsch/i);
  const t1 = res.theses.find(x => x.id === 't1');
  const t2 = res.theses.find(x => x.id === 't2');
  assert.ok(t1 && t2);
  assert.equal(t1.recommendedMode, 'keep');
  assert.equal(t1.reason, 'Bestätigte Regel für Releases.');
  assert.equal(t1.recommendationMeta.modelMode, 'drop');
  assert.equal(t1.recommendationMeta.guard, 'text_rule');
  assert.equal(t1.recommendationMeta.guardFrom, 'drop');
  assert.equal(t1.recommendationMeta.decisionScore, 2.6);
  assert.equal(t2.recommendedMode, 'drop');
  assert.equal(t2.recommendationMeta.modelMode, 'keep');
  assert.equal(t2.recommendationMeta.decisionScore, 0.3);
  assert.equal(t2.recommendationMeta.decisionChanged, true);
  assert.equal(t2.recommendationMeta.decisionFrom, 'keep');
  assert.equal(t2.recommendationMeta.decisionTo, 'drop');
});
