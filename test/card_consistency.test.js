import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase, upsertProject } from '../src/db.js';
import { buildChronicleShowcase, listChronicleCardsByPlanes, saveChronicleCard } from '../src/chronicle.js';
import { equivalentSubject, reconcileStaged } from '../src/topic_reconciliation.js';
import { findDuplicateOpenTopic } from '../src/providers.js';

const key = 'notes', sessionUid = 'codex:policy';
function fixture(t) {
  const db = openDatabase(':memory:');
  upsertProject(db, {projectKey:key,label:key}, {});
  t.after(() => db.close());
  const save = params => {
    const r = saveChronicleCard(db, {}, { projectKey:key, actor:'user', source:'codex', sessionUid,
      scopeSessionUid:'', skipAutoMirror:true, ...params });
    assert.ok(r.ok, r.error);
    return r.card;
  };
  const read = opts => buildChronicleShowcase(db, {}, { workspace:key, sessionUid, ...opts });
  return { save, read, db };
}

test('typo corrections preserve human metadata and retirement removes just the affected sentence', t => {
  const { save, read } = fixture(t);
  const original = save({title:'Log policy', fullText:'Keep the orignial format.',
    nextSteps:['Review retention.'], rationale:'Device policy.', adoptedBranch:{title:'Local logs'},
    canonFacts:['Independent fact.']});
  const revision = save({topicId:original.topicId, fullText:'Keep the original format.'});
  assert.equal(revision.title, original.title);
  assert.equal(revision.layer3.adoptedBranch.title, 'Local logs');
  assert.deepEqual(revision.layer3.nextSteps, ['Review retention.']);
  assert.equal(revision.layer3.rationale, 'Device policy.');
  assert.equal(revision.layer3.canonFacts[0].text, 'Independent fact.');
  const first = save({title:'Storage policy',actor:'crystallizer:test',
      fullDetail:'Use local storage. Copy to cloud. Encrypt all backups.',
      layer2Summary:'Use local storage. Copy to cloud.',canonFacts:['Use local storage.', 'Copy to cloud.']});
  const final = save({topicId:first.topicId,actor:'crystallizer:test',
    factOperations:[{op:'DELETE',targetId:'F2'}]});
  assert.doesNotMatch(final.layer2Summary, /Copy to cloud/);
  assert.doesNotMatch(final.layer3.fullText, /Copy to cloud/);
  assert.match(final.layer3.fullText, /Encrypt all backups/);
  assert.doesNotMatch(read({focusItemId:first.topicId}).rendered, /Copy to cloud/);
});

test('Kiro carries the decision inside the inline portion without losing the complete card', t => {
  const {save,read}=fixture(t);
  const c=save({title:'Orchid',layer2Summary:'Port 4317 requires LANTERN',fullText:'Данные 🔐 '.repeat(1700)});
  for(let i=0;i<105;i++) save({title:'Unrelated '+i,layer2Summary:'Old information '.repeat(4),state:'deferred_backlog'});
  const wire=read({transportHost:'kiro',radarOverride:{activated:[c.topicId]}});
  assert.ok(wire.rendered.length+1<=3000);
  assert.match(wire.rendered,/LANTERN/);
  assert.equal(Object.values(wire.coverage).flat().length,106);
  assert.ok(read({focusItemId:c.topicId}).rendered.length>12000);
});

test('Codex baseline sends current substance even with a long unrelated map', t => {
  const {save,read} = fixture(t);
  for(let i=0;i<165;i++) save({title:'Long archived prior project discussion '+i,
    sessionUid:'codex:older',state:'deferred_backlog',layer2Summary:'Old item '+i});
  const current=save({title:'Current release',layer2Summary:'Wait for confirmation before changing DNS.'});
  const wire=read({transportHost:'codex',preset:'compact'});
  assert.match(wire.rendered,/Wait for confirmation/);
  assert.ok([...wire.coverage.full,...wire.coverage.summary].includes(current.topicId));
  assert.ok(Buffer.byteLength(wire.rendered)<=9400);
});

test('promotion does not retire a pending restriction', t => {
  const { save } = fixture(t);
  const original = save({title:'Approvals',canonFacts:['Review locally.', 'Production must stay blocked pending decision by QA.']});
  const current = save({topicId:original.topicId, actor:'crystallizer:test',factOperations:[
    {op:'ADD',text:'Keep feature flags disabled.'}]});
  assert.ok(current.layer3.canonFacts.some(f => f.text.includes('Production must stay blocked')));
});

test('opposite manual decision changes every rendered representation, with a scoped diff and reversible history', t => {
  const {db,save,read} = fixture(t);
  const before = save({ title:'Хранить журналы в облаке', fullText:'Журналы нужно выгружать в облако.',
    goal:'Сделать резерв в облаке', adoptedBranch:{title:'Облако'},
    canonFacts:['Облачное хранение журналов обязательно.'] });
  const topicId = before.topicId;
  const body = 'Решение изменили. Журналы храним только локально. Отправка в облако запрещена.';
  const after = save({topicId,expectedVersion:1,fullText:body});
  assert.match(after.title, /локально/);
  assert.equal(after.layer3.fullText, body);
  assert.match(after.layer2Summary, /запрещена/);
  const context = read({focusItemId:topicId});
  assert.doesNotMatch(context.rendered, /обязательно|нужно выгружать|Сделать резерв|Хранить журналы в облаке/);
  const detail = listChronicleCardsByPlanes(db,{cfg:{},projectKey:key,sessionUid,viewScope:'all',cardId:topicId}).selectedCard;
  assert.deepEqual(detail.revisions[1].facts,['Облачное хранение журналов обязательно.']);
  assert.equal(detail.revisions[1].title, before.title);
  save({topicId,expectedVersion:2,title:'Политика журналов'});
  const restored = save({topicId,action:'undo',expectedVersion:3,restoreVersion:1});
  assert.equal(restored.title, before.title);
  assert.equal(restored.version, 4);
  assert.match(restored.layer3.canonFacts[0].text, /обязательно/);
});

test('same-turn equivalent topics combine provenance and mixed payloads retain facts and independent details', t => {
  const {db,save,read} = fixture(t);
  const title = 'Единая бизнес-логика CrossMem для всех поддерживаемых IDE';
  const title2 = 'Единая логика CrossMem для всех сред';
  assert.ok(equivalentSubject(title,title2));
  assert.ok(!equivalentSubject('Открыть профиль 10','Открыть профиль 20'));
  const rows = reconcileStaged([
    {payload:{title,canonFacts:['One card for every topic'],sourceAnchors:[{sessionUid,turnFrom:1}],fullDetail:'Alpha detail'}},
    {payload:{title:title2,factOperations:[{op:'ADD',text:'Use shared rules'}],sourceAnchors:[{sessionUid,turnFrom:2}],fullDetail:'Beta detail'}},
  ]);
  assert.equal(rows.length, 1);
  const c = save({...rows[0].payload,layer2Summary:'Summary',actor:'crystallizer:test'});
  assert.equal(c.sourceAnchors.length,2);
  assert.deepEqual(new Set(c.layer3.canonFacts.map(f=>f.text)),new Set(['One card for every topic','Use shared rules']));
  assert.equal(findDuplicateOpenTopic(db,key,title2),c.topicId);
  for(const marker of ['Alpha detail','Beta detail']) {
    assert.ok(c.layer3.fullText.includes(marker));
    assert.ok(read({focusItemId:c.topicId}).rendered.includes(marker));
  }
});

test('delivery ranks direct matches and rules, batch retrieval respects chat isolation', t => {
  const {save,read} = fixture(t);
  const rule = save({title:'Конфиденциальность данных',moduleTag:'rule',pinned:true,layer2Summary:'Do not copy records into external reports.'});
  const sought = save({title:'Previous release plan',layer2Summary:'Restart when idle.',canonFacts:['Plan Alpha']});
  const secret = save({title:'Private note',scopeSessionUid:'codex:other',sessionUid:'codex:other',layer2Summary:'PRIVATE-ONLY'});
  for(let i=0;i<125;i++) save({title:'Release log '+i,layer2Summary:'Background work. '.repeat(15)});
  const activated = [sought.topicId];
  const wire = read({transportHost:'codex',preset:'compact',priorityIds:activated,radarOverride:{activated}});
  assert.match(wire.rendered,/Do not copy records/);
  assert.match(wire.rendered,/Plan Alpha/);
  assert.ok(Buffer.byteLength(wire.rendered)<=9400);
  const expanded=read({focusItemIds:[rule.topicId,secret.topicId,sought.topicId]});
  assert.match(expanded.rendered,/Plan Alpha/);
  assert.match(expanded.rendered,/Do not copy records/);
  assert.doesNotMatch(expanded.rendered,/PRIVATE-ONLY|Private note/);
  const unrelated = save({projectKey:'unrelated', title:'Other workspace', sessionUid:'codex:other', layer2Summary:'OTHER-PROJECT'});
  const batch=read({focusItemIds:[sought.topicId,unrelated.topicId]});
  assert.match(batch.rendered,/Plan Alpha/);
  assert.doesNotMatch(batch.rendered,/OTHER-PROJECT/);
  assert.equal(read({scope:'chat',sessionUid:'codex:other',focusItemIds:[sought.topicId]}).ok,false);
});
