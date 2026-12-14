import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase, upsertProject } from '../src/db.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { buildChronicleShowcase, saveChronicleCard } from '../src/chronicle.js';
import { callJsonLlm, runAsyncCrystallizer } from '../src/providers.js';
import { dialoguePages, turnInput } from '../src/chronicle_input.js';

function fixture(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE receipts (turn_id TEXT PRIMARY KEY, total INTEGER)');
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle, { provider: 'openrouter', twoPhase: true, decisionGate: false, autoEnrichMedia: false });
  upsertProject(db, { projectKey: 'project', label: 'Project' }, cfg);
  const prompts = [];
  const messages = [
    { role: 'user', turnIndex: 1, text: 'Compare the cache and export modules.' },
    { role: 'assistant', turnIndex: 2, text: 'I plan to apply the first option.', phase: 'commentary' },
    { role: 'user', turnIndex: 3, text: 'Use the second option for exports.', nativeStep: 33 },
    { role: 'assistant', turnIndex: 4, text: 'The export module now uses option two.', phase: 'final_answer', nativeStep: 40 },
  ];
  const run = (respond, extra = {}) => runAsyncCrystallizer(db, cfg, {
    source: 'codex', projectKey: 'project', sessionUid: 'codex:thread', turnId: 'turn-1', turnIndex: 4, messages,
    providersOverride: { openrouterApiKey: 'test-only', openrouterBaseUrl: 'https://example.invalid' },
    fetchImpl: async (_url, init) => {
      const [{ content: system }, { content: prompt }] = JSON.parse(init.body).messages;
      const phase = system.includes('Phase-1') ? 'decompose' : 'pack';
      prompts.push({ phase, prompt });
      const obj = respond(phase, prompt);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }));
    },
    onCommit: result => db.prepare('INSERT INTO receipts VALUES (?, ?)').run('turn-1', result.applied.length),
    ...extra,
  });
  const cards = () => db.prepare('SELECT * FROM chronicle_topics ORDER BY rowid').all();
  return { db, cfg, run, prompts, cards, messages };
}

const block = topic => ({ topic_key: topic, fragment: 'Confirmed change for ' + topic + '.', module_tag: topic });
const pack = topic => ({
  title: topic + ' documentation', layer2_summary: 'Latest summary for ' + topic,
  fact_operations: [{ op: 'ADD', text: 'Change confirmed for ' + topic }],
});

test('explicitly incomplete model output is split or rejected before any write', async t => {
  const { run, cards, db } = fixture(t);
  const result=await run(phase => phase === 'decompose'
    ? { meaningful:true, coverage_complete:false, thematic_blocks:[block('incomplete')] } : pack('incomplete'));
  assert.equal(result.ok,false);
  assert.equal(result.reason,'incomplete_decomposition');
  assert.equal(cards().length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,0);
});

test('two descriptions of the same independent topic preserve both sources and all details', async t => {
  const { run, cards } = fixture(t);
  let n=0;
  const subjects=['Единая бизнес-логика CrossMem для всех поддерживаемых IDE', 'Единая логика CrossMem для всех сред'];
  const result=await run(phase => {
    if(phase==='decompose') return {meaningful:true,coverage_complete:true,thematic_blocks:[
      {...block('exports'),module_tag:'core',source_messages:[{index:3,quote:'second option for exports'}]},
      {...block('formats'),module_tag:'core',source_messages:[{index:4,quote:'export module now uses option two'}]},
    ]};
    const i=n++;
    return {...pack('piece '+i),title:subjects[i],module_tag:'core',full_text:'Additional rule '+i};
  });
  assert.ok(result.ok,result.reason);
  assert.equal(cards().length,1);
  assert.equal(result.mergedBlocks,1);
  const saved=JSON.stringify(cards()[0]);
  for (const part of ['Additional rule 0','Additional rule 1','Change confirmed for piece 0','Change confirmed for piece 1']) assert.ok(saved.includes(part), part);
  const anchors=JSON.parse(cards()[0].source_anchors_json);
  assert.deepEqual(anchors.map(a=>[a.turnFrom,a.nativeStep]),[[3,33],[4,40]]);
  assert.ok(anchors.every(a=>!a.quote));
});

test('related reports across modules and turns reuse a single unverified card with independent source anchors', async t => {
  const { run, cards } = fixture(t);
  const shared = ['The stale context menu retained event handlers after the window closed.',
    'Background tasks kept starting additional command processes while idle.'];
  const topics = [
    ['mcp-ui','Утечка памяти и сбои дочерних процессов панели CrossMem','active_defect_subtask'],
    ['diagnostics','Утечка обработчиков событий и дочерних процессов CrossMem','parked_needs_return'],
  ];
  const refs = [{index:3,quote:'second option for exports'},{index:4,quote:'export module now uses option two'}];
  for (const [i,[module_tag,title,state]] of topics.entries()) {
    const result = await run(phase => phase === 'decompose'
      ? { meaningful:true, thematic_blocks:[{...block(module_tag),kind:'fact',source_messages:[refs[i]]}] }
      : { title, module_tag, state, kind:'fact', layer2_summary:'New details for '+module_tag,
        full_text:'Additional independent detail for '+module_tag,
        canon_facts:[...shared,'Confirmed observation for '+module_tag],
        known_defects:[{id:'DEF-1',title:'Defect in '+module_tag}] },
      {turnId:'case-'+i,onCommit(){}});
    assert.ok(result.ok,result.reason);
    assert.equal(result.applied.length,1);
    assert.equal(result.applied[0].created,i===0);
  }
  assert.equal(cards().length,1);
  const [card]=cards(), l3=JSON.parse(card.layer3_json);
  assert.equal(card.title,topics[0][1]);
  assert.equal(card.state,topics[0][2]);
  assert.equal(new Set(l3.knownDefects.map(d=>d.id)).size,2);
  for (const [tag] of topics) {
    assert.ok(l3.fullText.includes('Additional independent detail for '+tag));
    assert.ok(l3.canonFacts.some(f=>f.text==='Confirmed observation for '+tag));
  }
  assert.deepEqual(JSON.parse(card.source_anchors_json).map(a=>a.turnId),['case-0','case-1']);
});

for (const [when,previous,incoming] of [
  ['early fragment','Cache export is enabled.','Cache export is disabled.'],
  ['early match, late fact','TTL=30s','TTL=60s'],
  ['packed title','Экспорт журналов разрешён.','Экспорт журналов запрещён.'],
  ['packed service','Use Redis for storage.','Use SQLite for storage.'],
]) test('same title cannot override contradictory evidence at '+when, async t => {
  const {run,db,cfg,cards,prompts} = fixture(t);
  const title = 'Audit log settings';
  saveChronicleCard(db,cfg,{projectKey:'project',actor:'crystallizer:test',kind:'fact',title,moduleTag:'audit',
    canonFacts:[previous],layer2Summary:previous,skipAutoMirror:true});
  const [original]=cards();
  const result=await run(phase=>phase==='decompose' ? {thematic_blocks:[{
    topic_key:when.startsWith('early') ? title : 'New observation',kind:'fact',module_tag:'audit',
    fragment:when==='early fragment' ? incoming : 'Review a new observation.',
  }]} : {title,kind:'fact',module_tag:'audit',
    fact_operations:[
      {op:'SUPERSEDE',target_fact_ids:['F1'],fact:incoming},
      {op:'MERGE',target_fact_ids:['F1'],fact_text_ru:'Separate supporting detail.'},
      {op:'DELETE',target_fact_ids:['F1']},
    ]});
  assert.ok(result.ok,result.reason);
  assert.equal(result.applied[0].created,true);
  assert.equal(prompts[1].prompt.includes('NEW CARD'),when!=='early match, late fact');
  const [old,fork]=cards();
  assert.equal(cards().length,2);
  assert.deepEqual(old,original);
  assert.deepEqual(JSON.parse(fork.layer3_json).canonFacts.map(f=>f.text),[incoming,'Separate supporting detail.']);
});

test('an inferred title allows additive evidence only, preserving the original F1 and pending work',async t=>{
  const {run,db,cfg,cards}=fixture(t);
  const title='Audit log settings';
  const {card}=saveChronicleCard(db,cfg,{projectKey:'project',actor:'user',kind:'fact',title,moduleTag:'audit',
    canonFacts:['Keep the original.'],nextSteps:['Review retention.'],layer2Summary:'Approved policy.',skipAutoMirror:true});
  const result=await run(phase=>phase==='decompose'?{thematic_blocks:[{
    topic_key:title,kind:'fact',module_tag:'audit',fragment:'New evidence about the policy.',
  }]}:{title,kind:'fact',module_tag:'audit',resolved_next_steps:['Review retention.'],
    fact_operations:[{op:'UPDATE',target_fact_ids:['F1'],text:'Additional observation.'},
      {op:'DELETE_FACT',target_fact_ids:['F1']} ]});
  assert.ok(result.ok,result.reason);
  assert.equal(cards().length,1);
  assert.equal(result.applied[0].topicId,card.topicId);
  const body=JSON.parse(cards()[0].layer3_json);
  assert.deepEqual(body.canonFacts.map(f=>f.text),['Keep the original.','Additional observation.']);
  assert.deepEqual(body.nextSteps,['Review retention.']);
  assert.equal(cards()[0].layer2_summary,'Approved policy.');
});

for (const existing of [false,true]) test('opposing packs in one turn stay distinct ' +
  (existing ? 'against a neutral stored title' : 'with a bare title and no continuation key'),async t=>{
  const {run,db,cfg,cards}=fixture(t);
  const title='Audit log settings';
  if (existing) saveChronicleCard(db,cfg,{projectKey:'project',actor:'crystallizer:test',kind:'fact',
    moduleTag:'audit',title,canonFacts:['The audit log is recorded.'],skipAutoMirror:true});
  const versions=['Export is enabled.','Export is disabled.'];
  let i=0;
  const result=await run(phase=>phase==='decompose'?{thematic_blocks:versions.map((fragment,n)=>({
    ...(existing ? {topic_key:'observation '+n} : {title}),module_tag:'audit',kind:'fact',fragment,
  }))}:{title,module_tag:'audit',kind:'fact',fact_operations:[{op:'SUPERSEDE',target_fact_ids:['F1'],text:versions[i++]}]});
  assert.ok(result.ok,result.reason);
  assert.equal(i,2);
  assert.equal(cards().length,2);
  const statements=cards().map(row=>JSON.parse(row.layer3_json).canonFacts.map(f=>f.text));
  assert.deepEqual(statements,[existing ? ['The audit log is recorded.',versions[0]] : [versions[0]],[versions[1]]]);
});

test('one completed exchange keeps steering, phases, >4 topics and checked message provenance', async t => {
  const { run, db, cards, prompts } = fixture(t);
  const topics = ['export', 'cache', 'transport', 'widgets', 'storage', 'translation'];
  let n = 0;
  const result = await run(phase => {
    if (phase === 'pack') {
      const data = pack(topics[n++]);
      data.layer2_summary += ' [шаги #5, #9] [M5]';
      return data;
    }
    const thematic_blocks = topics.map(block);
    thematic_blocks[0].source_messages = [
      { index: 3, quote: 'second option for exports' },
      { index: 4, quote: 'export module now uses option two' },
      { index: 2, quote: 'not actually there' },
      { index: 129, quote: 'forged outside the turn' },
    ];
    return { meaningful: true, thematic_blocks };
  });
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.blocksDecomposed, 6);
  assert.equal(result.applied.length, 6);
  assert.equal(prompts.length, 7);
  assert.match(prompts[0].prompt, /\[M1\] USER:[\s\S]*\[M2\] PROGRESS:[\s\S]*\[M3\] USER:[\s\S]*\[M4\] FINAL ANSWER:/);
  assert.equal(db.prepare('SELECT total FROM receipts').get().total, 6);
  assert.ok(result.applied.every(r => r.created && r.factsChanged === 1 && r.version === 1));
  const rows = cards();
  const refs = JSON.parse(rows[0].source_anchors_json);
  assert.deepEqual(refs.map(a => [a.turnFrom, a.turnTo, a.precision, a.nativeStep]), [[3,3,'message',33],[4,4,'message',40]]);
  assert.ok(refs.every(a => a.sessionUid === 'codex:thread' && a.turnId === 'turn-1' && !a.quote));
  assert.doesNotMatch(rows[0].layer2_summary, /шаги|\[M5\]/);
  assert.doesNotMatch(rows[0].layer3_json, /шаги #5|source_messages|turn-1|codex:thread/);
  const fallback = JSON.parse(rows[1].source_anchors_json)[0];
  assert.deepEqual([fallback.turnFrom, fallback.turnTo, fallback.precision], [1, 4, 'turn']);
});

test('a long turn keeps all text, including its middle, and packs each continuing topic once', async t => {
  const { run, prompts, messages, cards } = fixture(t);
  messages[1].text = 'progress '.repeat(930) + 'EARLY_CHECKPOINT';
  messages[3].text = 'начало '.repeat(1500) + 'MIDDLE_MARKER ' + 'end 🌱 '.repeat(1850) + 'FINAL_MARKER';
  const pages = dialoguePages(turnInput({ messages }), 6200);
  assert.ok(pages.length > 3);
  assert.ok(pages.every(page => page.length <= 6200 && page.isWellFormed()));
  const content = text => text.replace(/\[M\d+\] (?:USER|PROGRESS|FINAL ANSWER):(?: \(continued\))?\n/g, '').replace(/\n/g, '');
  assert.equal(content(pages.join('')), messages.map(m => m.text).join(''));
  let parts = 0;
  const res = await run(phase => phase === 'decompose'
    ? { meaningful: true, thematic_blocks: [{ ...block('export'), fragment: 'Evidence from section ' + ++parts }] }
    : pack('export'));
  assert.equal(res.ok, true, res.reason);
  assert.equal(res.partsAnalyzed, pages.length);
  assert.equal(res.applied.length, 1);
  assert.equal(cards().length, 1);
  const decomposition = prompts.filter(p => p.phase === 'decompose').map(p => p.prompt).join('\n');
  assert.match(decomposition, /EARLY_CHECKPOINT/);
  assert.match(decomposition, /MIDDLE_MARKER/);
  assert.match(decomposition, /FINAL_MARKER/);
  for (let i = 1; i <= parts; i++) assert.ok(prompts.at(-1).prompt.includes('Evidence from section ' + i));
});

test('a delayed or failing packer cannot partially commit cards or the receipt', async t => {
  const { run, db, cards } = fixture(t);
  let n = 0;
  const decompose = { meaningful: true, thematic_blocks: [block('cache'), block('export')] };
  const bad = await run(phase => phase === 'decompose' ? decompose : (++n === 1 ? pack('cache') : {}));
  assert.equal(bad.ok, false);
  assert.equal(cards().length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n, 0);
  const retry = phase => phase === 'decompose' ? decompose : pack('retry ' + ++n);
  await assert.rejects(run(retry, { onCommit: () => { throw Error('receipt conflict'); } }), /receipt conflict/);
  assert.equal(cards().length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chronicle_revisions').get().n, 0);
  assert.equal((await run(retry)).applied.length, 2);
  assert.equal(cards().length, 2);
  assert.equal(db.prepare('SELECT total FROM receipts').get().total, 2);
});

test('a concurrent manual edit wins over a delayed pack and the next run sees the edited facts', async t => {
  const { run, cfg, db, cards, prompts } = fixture(t);
  const initial = saveChronicleCard(db, cfg, {
    action: 'upsert', workspace: 'project', title: 'Cache', actor: 'user', source: 'codex', canonFacts: ['Initial capacity 2.'],
  }).card;
  const topic = { ...block('cache'), target_topic_id: initial.topicId };
  let edit = true;
  const respond = phase => {
    if (phase === 'decompose') return { meaningful: true, thematic_blocks: [topic] };
    if (edit) {
      edit = false;
      saveChronicleCard(db, cfg, {
        action: 'upsert', workspace: 'project', topicId: initial.topicId, actor: 'user', canonFacts: ['Manual confirmation.'],
      });
    }
    return pack('cache');
  };
  const conflict = await run(respond);
  assert.equal(conflict.reason, 'card_changed');
  assert.equal(cards()[0].version, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n, 0);
  const success = await run(respond);
  assert.equal(success.applied[0].action, 'updated');
  assert.equal(success.applied[0].factsChanged, 1);
  assert.equal(success.applied[0].version, 3);
  assert.match(prompts.at(-1).prompt, /Manual confirmation/);
});

test('automated updates rebuild L1, L2 and full detail without repeating facts in the injected text', async t => {
  const { run, cards, cfg, db } = fixture(t);
  const initial = await run(phase => phase === 'decompose' ? { thematic_blocks: [block('routing')] } : {
    title: 'Local service 8080', layer2_summary: 'Use port 8080',
    fact_operations: [
      { op: 'ADD', text: 'Listen on 8080' },
      { op: 'ADD', text: 'Keep the original TLS certificate' },
    ],
  });
  const topicId = initial.applied[0].topicId;
  const old = JSON.parse(cards()[0].layer3_json);
  assert.equal(old.derivedBody, true);
  assert.match(old.fullText, /Listen on 8080/);
  const update = await run(phase => phase === 'decompose'
    ? { thematic_blocks: [{ ...block('routing'), target_topic_id: topicId }] }
    : {
      title: 'Unrelated renaming attempt', layer2_summary: 'Use port 9090 for local traffic',
      fact_operations: [{ op: 'UPDATE', target_fact_ids: ['F1'], text: 'Listen on 9090' }],
    }, { turnId: 'turn-2', onCommit() {} });
  assert.equal(update.applied[0].version, 2);
  const [row] = cards();
  const detail = JSON.parse(row.layer3_json);
  assert.equal(row.title, 'Local service 9090');
  assert.equal(row.layer2_summary, 'Use port 9090 for local traffic');
  assert.match(detail.fullText, /Listen on 9090/);
  assert.match(detail.fullText, /Keep the original TLS certificate/);
  assert.doesNotMatch(detail.fullText, /8080/);
  const actual = buildChronicleShowcase(db, cfg, { focusItemId: topicId, sessionUid: 'codex:thread', workspace: 'project' });
  assert.equal(actual.rendered.split('Keep the original TLS certificate').length, 2);
  assert.doesNotMatch(actual.rendered, /8080|turn-1|codex:thread/);
  // A deliberate manual replacement becomes independent prose, not a projection.
  const manual = saveChronicleCard(db, cfg, { action: 'upsert', actor: 'user', topicId,
    fullText: 'Keep this independently authored note and its exception.' });
  assert.equal(manual.card.layer3.derivedBody, false);
  await run(phase => phase === 'decompose' ? { thematic_blocks: [{ ...block('routing'), target_topic_id: topicId }] }
    : pack('routing'), { turnId: 'turn-3', onCommit() {} });
  assert.equal(JSON.parse(cards()[0].layer3_json).fullText, manual.card.layer3.fullText);
});

test('a large model-generated block keeps the middle of the evidence during packing', async t => {
  const { run, messages, prompts } = fixture(t);
  messages[3].text = 'first lines '.repeat(1300) + 'EXACT_MIDDLE_TEXT ' + 'later lines '.repeat(1300);
  let page = 0;
  const result = await run((phase, prompt) => {
    if (phase === 'pack') return pack('bridge');
    const b = { ...block('bridge'), fragment: 'part ' + ++page + ' ' + 'evidence '.repeat(270) };
    if (prompt.includes('EXACT_MIDDLE_TEXT')) {
      b.source_messages = [{ index: 4, quote: 'EXACT_MIDDLE_TEXT' }];
      b.fragment += ' INCLUDE_THE_MIDDLE';
    }
    return { thematic_blocks: [b] };
  });
  assert.equal(result.ok, true, result.reason);
  assert.ok(prompts.at(-1).prompt.length > 12500);
  assert.match(prompts.at(-1).prompt, /EXACT_MIDDLE_TEXT/);
  assert.match(prompts.at(-1).prompt, /INCLUDE_THE_MIDDLE/);
  assert.doesNotMatch(prompts.at(-1).prompt, /middle trimmed|truncated \d+ chars/);
});

test('a parent and a separate subtopic keep distinct references from one dialogue', async t => {
  const { run, db, cfg, cards } = fixture(t);
  const { topicId } = saveChronicleCard(db, cfg, {
    actor: 'user', projectKey: 'project', action: 'upsert', title: 'Project memory',
  }).card;
  let n = 0;
  const res = await run(phase => phase === 'decompose' ? { thematic_blocks: [
    { ...block('policy'), target_topic_id: topicId, source_messages: [{ index: 1, quote: 'cache and export' }] },
    { ...block('export'), target_topic_id: topicId, source_messages: [{ index: 3, quote: 'second option' }] },
  ] } : pack(++n === 1 ? 'policy' : 'export'));
  assert.equal(res.applied.length, 2);
  const [parent, child] = cards();
  assert.equal(child.parent_topic_id, parent.topic_id);
  assert.equal(JSON.parse(parent.source_anchors_json)[0].turnFrom, 1);
  assert.equal(JSON.parse(child.source_anchors_json)[0].turnFrom, 3);
});

test('multi-page continuation targeting the same existing card with paraphrased topic_key updates once without duplicate child card', async t => {
  const { run, db, cfg, cards, messages } = fixture(t);
  const { topicId } = saveChronicleCard(db, cfg, {
    actor: 'user', projectKey: 'project', action: 'upsert', kind: 'fact', moduleTag: 'github-issues',
    title: 'Ревизия GitHub issues в crossmem и antigravity-features-v2',
    canonFacts: ['На GitHub открыто 7 issues.'],
  }).card;
  messages[3].text = 'Первая часть длинного отчёта '.repeat(260) + 'Вторая часть отчёта '.repeat(260);
  let pageNum = 0;
  const res = await run(phase => phase === 'decompose' ? {
    meaningful: true,
    thematic_blocks: [{
      topic_key: ++pageNum === 1 ? 'Ревизия GitHub issues' : 'Состояние GitHub issues в обоих репо',
      target_topic_id: topicId,
      kind: 'fact',
      module_tag: 'github-issues',
      fragment: 'Подтверждение со страницы ' + pageNum,
    }],
  } : {
    title: 'Ревизия GitHub issues в crossmem и antigravity-features-v2',
    kind: 'fact',
    module_tag: 'github-issues',
    layer2_summary: 'Обновлённая сводка по 7 issues.',
    fact_operations: [{ op: 'ADD', text: 'Исправлен выбор локального Qwen.' }],
  });
  assert.equal(res.ok, true, res.reason);
  assert.ok(pageNum >= 2, 'must span multiple pages');
  assert.equal(cards().length, 1, 'must NOT spawn a duplicate child card');
  assert.equal(res.applied.length, 1);
  assert.equal(res.applied[0].topicId, topicId);
});

test('a packet larger than the configured provider cannot be silently truncated and committed', async t => {
  const { run, db, cards, prompts } = fixture(t);
  const result = await run(() => ({
    thematic_blocks: [{ ...block('storage'), fragment: 'long short '.repeat(4700) }],
  }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'prompt_too_large');
  assert.equal(prompts.length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n, 0);
  assert.equal(cards().length, 0);
});

test('an empty analysis commits an explicit no-op result', async t => {
  const { run, db, cards } = fixture(t);
  const res = await run(() => ({ meaningful: false, thematic_blocks: [] }));
  assert.equal(res.meaningful, false);
  assert.equal(db.prepare('SELECT total FROM receipts').get().total, 0);
  assert.equal(cards().length, 0);
});

test('each decomposed subject can update a writable topic beyond the index page, without leaking private topics', async t => {
  const { run, db, cfg, cards, prompts } = fixture(t);
  const create = (title, extra = {}) => saveChronicleCard(db, cfg, {
    action: 'upsert', projectKey: 'project', actor: 'user', source: 'codex', title, skipAutoMirror: true, ...extra,
  }).card.topicId;
  const explicit = create('Compare the cache and export modules', { canonFacts: ['First obligation.'] });
  const unlisted = create('Hydraulic migration journal', { canonFacts: ['Second obligation.'] });
  const privateId = create('Hidden evidence', { scopeSessionUid: 'codex:private' });
  const ids = Array.from({ length: 165 }, (_, i) => create('Public example serialNumber' + i));
  db.prepare("UPDATE chronicle_topics SET updated_at = '2000', last_direct_touched_turn = 0 WHERE topic_id IN (?, ?)")
    .run(explicit, unlisted);
  const links = ids.slice(-17);
  const res = await run((phase, prompt) => phase === 'decompose' ? { thematic_blocks: [
    { ...block('Compare the cache and export modules'), lateral_related_topic_ids: [...links, privateId],
      supersedes_topic_ids: [...links, privateId] },
    block('Hydraulic migration journal'), block('Public example serialNumber11'),
  ] } : { ...pack('shared'), superseded_topic_ids: [] });
  assert.equal(res.ok, true, res.reason);
  assert.deepEqual(res.applied.map(x => x.topicId), [explicit, unlisted, ids[11]]);
  assert.equal(cards().length, ids.length + 3);
  assert.equal(prompts.length, 4);
  assert.ok(prompts[0].prompt.includes(explicit));
  assert.ok(!prompts[0].prompt.includes(unlisted));
  assert.match(prompts[1].prompt, /First obligation/);
  assert.match(prompts[2].prompt, /Second obligation/);
  for (const id of links) assert.ok(prompts[1].prompt.includes(id));
  for (const { prompt } of prompts) assert.ok(!prompt.includes(privateId) && !prompt.includes('Hidden evidence'));
});

test('an oversized fact history is packed page by page and commits once, including its last fact', async t => {
  const { run, db, cfg, cards, prompts } = fixture(t);
  const facts = Array.from({ length: 250 }, (_, i) => 'Ownership rule ' + (i + 1) + ' ' + 'important detail '.repeat(14));
  const { topicId } = saveChronicleCard(db, cfg, {
    action: 'upsert', projectKey: 'project', actor: 'user', title: 'Ownership', canonFacts: facts,
  }).card;
  let n = 0;
  const res = await run(phase => phase === 'decompose'
    ? { thematic_blocks: [{ ...block('ownership'), target_topic_id: topicId }] }
    : pack('confirmed rule page ' + ++n));
  assert.equal(res.ok, true, res.reason);
  assert.ok(n > 1);
  assert.equal(res.applied.length, 1);
  assert.equal(cards()[0].version, 2);
  const parts = prompts.filter(x => x.phase === 'pack').map(x => x.prompt);
  assert.ok(parts.every(x => x.includes(topicId) && x.length <= 46000));
  for (let i = 1; i <= facts.length; i++) assert.ok(parts.some(x => x.includes('[F' + i + '] Ownership rule ' + i + ' ')));
  const saved = JSON.parse(cards()[0].layer3_json).canonFacts;
  for (let i = 1; i <= n; i++) assert.ok(saved.some(f => f.text.endsWith('confirmed rule page ' + i)));
});

test('a failure at topic 39 rolls back every topic and its receipt', async t => {
  const { run, db, cards } = fixture(t);
  const thematic_blocks = Array.from({ length: 39 }, (_, i) => block('rule ' + i));
  let count = 0;
  const res = await run(phase => phase === 'decompose' ? { thematic_blocks }
    : (++count === thematic_blocks.length ? {} : pack('rule ' + count)));
  assert.equal(count, thematic_blocks.length);
  assert.equal(res.reason, 'invalid_packer_response');
  assert.equal(cards().length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n, 0);
});

test('a provider output limit retries only affected evidence and combines a continuing topic with one routing hint', async t => {
  const { run, db, cfg, cards } = fixture(t);
  const { topicId } = saveChronicleCard(db, cfg, {
    action: 'upsert', projectKey: 'project', actor: 'user', title: 'Established topic',
  }).card;
  const parts = [], packed = [];
  const evidence = 'begin ' + 'context evidence 🌱 '.repeat(150) + 'end';
  const res = await run(null, {
    messages: [{ role: 'assistant', phase: 'final_answer', turnIndex: 42, text: evidence }],
    fetchImpl: async (_url, init) => {
      const [{ content: sys }, { content: prompt }] = JSON.parse(init.body).messages;
      const isStep1 = sys.includes('Phase-1');
      (isStep1 ? parts : packed).push(prompt);
      const truncated = isStep1 && parts.length === 1;
      const payload = isStep1 ? { thematic_blocks: [truncated ? block('ignored partial output') : {
        ...block('single subject'), fragment: 'Recovered detail ' + parts.length,
        ...(parts.length === 2 ? { target_topic_id: topicId } : {}),
      }] } : pack('single subject');
      return new Response(JSON.stringify({ choices: [{ finish_reason: truncated ? 'length' : 'stop',
        message: { content: JSON.stringify(payload) } }] }));
    },
  });
  assert.equal(res.ok, true, res.reason);
  assert.equal(res.applied.length, 1);
  assert.equal(res.applied[0].topicId, topicId);
  assert.equal(cards().length, 1);
  assert.equal(packed.length, 1);
  assert.equal(parts.length, 3);
  assert.equal(parts.slice(1).map(p => p.split(/\[M42\] FINAL ANSWER:(?: \(continued\))?\n/).at(-1)).join(''), evidence);
  assert.match(packed[0], /Recovered detail 2[\s\S]*Recovered detail 3/);
  assert.doesNotMatch(packed[0], /ignored partial output/);
});

test('explicit output exhaustion from each API rejects even syntactically valid partial JSON', async () => {
  const candidate = { finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{}' }] } };
  for (const [provider, body] of [
    ['byok-gemini', { candidates: [candidate] }],
    ['byok-gemini', 'data: ' + JSON.stringify({ candidates: [candidate] }) + '\n\n'],
    ['ollama', { done_reason: 'length', message: { content: '{}' } }],
    ['openrouter', { choices: [{ finish_reason: 'length', message: { content: '{}' } }] }],
    ['anthropic', { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{}' }] }],
  ]) {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.chronicle.provider = provider;
    const res = await callJsonLlm(cfg, 'system', 'user', 5000, {
      task: 'chronicle:decompose', requireWholePrompt: true,
      providersOverride: { geminiKeys: [{ id: 'kg', key: 'test-only' }], anthropicApiKey: 'test-only', openrouterApiKey: 'test-only' },
      fetchImpl: async () => typeof body === 'string'
        ? new Response(body, { headers: { 'content-type': 'text/event-stream' } }) : Response.json(body),
    });
    assert.equal(res.reason, 'output_truncated', provider + ' ' + JSON.stringify(res));
  }
});
