import test from 'node:test';
import assert from 'node:assert/strict';
import { saveChronicleCard } from '../src/chronicle.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { reconcileExistingPair } from '../src/topic_merge.js';
import { sameReport, reconcileStaged, reportMatcher } from '../src/topic_reconciliation.js';

const shared = ['The panel keeps stale handlers after closing the context menu.',
  'The same event handler starts delayed tasks on every layout change.'];
const a = {
  workspace:'project',title:'Утечка памяти и сбои дочерних процессов панели CrossMem',state:'active_defect_subtask',
  moduleTag:'mcp-ui',kind:'fact',parentTopicId:'EXP-ROOT',layer2Summary:'The old event handler stays alive.',
  canonFacts:[...shared,'A retained timeout calls the child twice.'],
  knownDefects:[{id:'DEF-1', title:'An open event handler'}], sourceAnchors:[{sessionUid:'codex:s',turnFrom:1,turnTo:2}],
};
const b = {
  workspace:'project',title:'Утечка обработчиков событий и дочерних процессов CrossMem',state:'parked_needs_return',
  moduleTag:'diagnostics',kind:'fact',layer2Summary:'The detached handler runs multiple times.',
  canonFacts:[...shared,'The panel failed to unsubscribe.'],
  knownDefects:[{id:'DEF-1', title:'A detached child'}], sourceAnchors:[{sessionUid:'codex:s',turnFrom:3,turnTo:4}],
};

test('corroborated reports coalesce without a top-k, losing a parent, separate defect IDs or references',()=>{
  const unrelated = Array.from({length:320}, (_,i)=>({payload:{...b,title:'Storage quota for partition '+i}}));
  const rows = reconcileStaged([{payload:{...b}},...unrelated,{payload:{...a}}]);
  assert.equal(rows.length,321);
  const {payload:p} = rows[0];
  assert.equal(p.title,a.title);
  assert.equal(p.parentTopicId,a.parentTopicId);
  assert.equal(p.state,a.state);
  assert.equal(p.sourceAnchors.length,2);
  assert.equal(new Set(p.knownDefects.map(d=>d.id)).size,2);
  assert.equal(p.canonFacts.length,4);
});

test('automatic report matching requires compatible subject, supporting facts, scope and intent',()=>{
  assert.ok(sameReport(a,b));
  for (const patch of [{state:'completed_archived'},{kind:'decision'},{workspace:'another'},
    {scopeSessionUid:'private'},{parentTopicId:'different'},{manual:true},{pinned:true},
    {isOperatorDirective:true},{isDecisionPivot:true},{adoptedBranch:{title:'Separate choice'}},
    {canonFacts:[shared[0]],layer2Summary:shared[1]},
    {canonFacts:[shared[0]],factOperations:[{op:'DELETE',text:shared[1]}]},
    {canonFacts:['Different issue']},{title:b.title+' v2'},{title:'Отключить '+b.title},
    {canonFacts:[...shared,'A retained timeout never calls the child twice.']},
  ]) assert.equal(sameReport(a,{...b,...patch}),false,JSON.stringify(patch));
  for (const [x,y] of [['Codex','OpenCode'],['Redis','SQLite'],['api → cli','cli → api']]) {
    assert.equal(sameReport({...a,title:a.title+' '+x},{...b,title:b.title+' '+y}),false);
  }
  assert.equal(sameReport({...a,kind:'decision',canonFacts:['Use direct delivery.']},
    {...a,kind:'decision',canonFacts:['Use an offline cache.']}),false);
  assert.equal(sameReport({...a,canonFacts:[...shared,'Default retry threshold 2']},
    {...b,canonFacts:[...shared,'Default retry threshold 5']}),false);
  assert.equal(sameReport({...a,adoptedBranch:{title:'Redis'}},{...a,adoptedBranch:{title:'SQLite'}}),false);
});

function fixture(t) {
  const db=openDatabase(':memory:');
  t.after(()=>db.close());
  const cfg=structuredClone(DEFAULT_CONFIG);
  upsertProject(db,{projectKey:'project',label:'Project'},cfg);
  const save=(payload,index)=>saveChronicleCard(db,cfg,{
    actor:'crystallizer:test',source:'codex',sessionUid:'codex:s',turnSeq:index,skipAutoMirror:true,
    ...payload,projectKey:'project',parentTopicId:'',linkedFiles:['src/module-'+index+'.js'],linkedMedia:['media-'+index],
    nextSteps:['action-'+index],fullDetail:'Additional independent detail '+index,
  }).card.topicId;
  const pair={projectKey:'project',keepId:save(a,1),retireId:save(b,2)};
  const rows=()=>db.prepare('SELECT * FROM chronicle_topics ORDER BY rowid').all();
  const run=(mode,confirm)=>reconcileExistingPair(db,{...pair,mode,confirm});
  return {db,rows,pair,run,save};
}

test('preview is read-only, merge retains every projection and both revisions can be undone together',t=>{
  const {db,rows,pair,run}=fixture(t);
  const before=rows();
  const preview=run();
  assert.deepEqual(rows(),before);
  assert.equal(preview.facts,4);
  assert.equal(preview.anchors,2);
  assert.equal(preview.defects,2);
  assert.throws(()=>run('merge'),/confirmation/);
  assert.throws(()=>reconcileExistingPair(db,{...pair,projectKey:'wrong'}),/scope/);
  const merged=run('merge',preview.token);
  const [winner,loser]=rows();
  const body=JSON.parse(winner.layer3_json);
  assert.equal(loser.superseded_by,pair.keepId);
  assert.equal(loser.state,'superseded_archived');
  assert.deepEqual(body.nextSteps,['action-1','action-2']);
  assert.deepEqual(body.canonFacts[0].steps,[1,2]);
  assert.equal(new Set(body.knownDefects.map(d=>d.id)).size,2);
  for (const f of [...a.canonFacts,...b.canonFacts,'Additional independent detail 1','Additional independent detail 2'])
    assert.ok(body.fullText.includes(f),f);
  for (const key of ['linked_files_json','linked_media_json','source_anchors_json']) assert.equal(JSON.parse(winner[key]).length,2,key);
  assert.throws(()=>run('merge',preview.token),/stale/);
  assert.deepEqual(run('undo',merged.undoToken).versions,[3,3]);
  const strip=({updated_at,version,...rest})=>rest;
  assert.deepEqual(rows().map(strip),before.map(strip));
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_links').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_revisions').get().n,6);
});

test('neither ambiguous nor protected matches are selected, and intervening changes invalidate an earlier preview',t=>{
  const {db,rows,pair,run}=fixture(t);
  const match=reportMatcher(db,rows());
  assert.equal(match({...a,parentTopicId:''},new Set()),'');
  assert.equal(match({...a,parentTopicId:''},new Set([pair.keepId])),pair.retireId);
  const preview=run();
  db.prepare("UPDATE chronicle_topics SET pinned=1 WHERE topic_id=?").run(pair.keepId);
  assert.throws(()=>run('merge',preview.token),/stale/);
  db.prepare("UPDATE chronicle_topics SET pinned=0 WHERE topic_id=?").run(pair.keepId);
  db.prepare("UPDATE chronicle_revisions SET actor='user' WHERE topic_id=?").run(pair.keepId);
  assert.throws(()=>run(),/manual_revision/);
  assert.equal(reportMatcher(db,rows())(b,new Set([pair.retireId])),'');
});

test('failed archival rolls back projections, both history writes and the new edge',t=>{
  const {db,rows,run}=fixture(t);
  const before=rows();
  const {token}=run();
  db.exec("CREATE TRIGGER fail_edge BEFORE INSERT ON chronicle_links BEGIN SELECT RAISE(ABORT,'edge unavailable'); END");
  assert.throws(()=>run('merge',token),/edge unavailable/);
  assert.deepEqual(rows(),before);
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_revisions').get().n,2);
});
