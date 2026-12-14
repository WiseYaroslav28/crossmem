import test from 'node:test';
import assert from 'node:assert/strict';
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
        vectors: useVectors ? { profile:VECTOR_PROFILES['gemma-300m'],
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
    vectors:{profile:VECTOR_PROFILES['gemma-300m'],scores:new Map([['Download',.93],['Upload',.93]])},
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
