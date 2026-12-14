import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { openDatabase, upsertProject } from '../src/db.js';
import { DEFAULT_CONFIG, resolveEffectiveConfig } from '../src/config.js';
import { HOOK_PLAN, buildLocalPreTurnRadar, buildChronicleShowcase, buildDeltaShowcase, saveChronicleCard } from '../src/chronicle.js';
import { requestedPlan, rankLocalFallback } from '../src/radar_retrieval.js';
import { acceptsCardVectors, cardScores, openCardIndex, radarHosts } from '../src/card_vectors.js';
import { createCardVectorService } from '../src/card_vector_service.js';
import { indexCards } from '../src/card_vector_worker.js';
import { VECTOR_PROFILES } from '../src/vectors.js';

const model = 'e5-small';
const vec = new Float32Array(384);
vec[0] = 1;
function fixture(t) {
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.search, {vectorEnabled:true,vectorModel:model,embeddingProvider:'onnx'});
  Object.assign(cfg.chronicle, {radarEnabled:true, radarSemantic:true,injectMode:'every_turn'});
  const db = openDatabase(':memory:');
  upsertProject(db, {projectKey:'example',label:'Test'},cfg);
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'cm-cv-'));
  const file = path.join(base,'vectors.db');
  const cache = openCardIndex(file);
  t.after(() => {cache.close();db.close();fs.rmSync(base,{recursive:true,force:true,maxRetries:3});});
  return {cfg,db,cache,file};
}

test('shared local semantic index checks fresh content and visible IDs per request', async t => {
  const {cfg,db,cache,file} = fixture(t);
  const getRows = () => db.prepare('SELECT * FROM chronicle_topics').all();
  for (let i=0;i<114;i++) {
    const saved = saveChronicleCard(db,cfg,{projectKey:'example', workspace:'example',title:'Orchid '+i,
      layer2Summary:'Backups are rotated yearly.',kind:'fact',actor:'user'});
    assert.equal(saved.ok,true,saved.error);
  }
  let encoded = 0;
  const reindex = () => indexCards({model, source:db,cache, encode:async () => {encoded++;return vec;},
    stop:()=>false,report:()=>{},yieldQueries:async()=>{}});
  await reindex();
  await reindex();
  assert.equal(encoded,114);
  const [foreign,hidden,...allowed] = getRows();
  const scores = cardScores(file,[hidden,...allowed], model, vec, [hidden.topic_id]);
  assert.equal(scores.size,112);
  assert.ok(!scores.has(foreign.topic_id) && !scores.has(hidden.topic_id));
  for (const host of radarHosts) {
    assert.ok(acceptsCardVectors(resolveEffectiveConfig(cfg,host),host));
    const hit = rankLocalFallback(db,{queryText:'When should we replace our recovery copies?',
      sessionUid:host+':test', localReport:{excluded:[hidden.topic_id]},
      candidates:{allRows:[hidden,...allowed],expandSeeds:()=>({})},
      vectors:{scores, profile:VECTOR_PROFILES[model]}});
    assert.equal(hit.activated.length,112);
    assert.equal(hit.selectionMethod,'local_vectors');
  }
  for (const provider of ['byok-gemini','cli:agy']) {
    const manual = structuredClone(cfg);
    manual.chronicle.routing = {byTask:{radar:provider}};
    assert.ok(!acceptsCardVectors(manual,'codex'));
  }
  assert.ok(!acceptsCardVectors(cfg,'kiro'));
  db.prepare("UPDATE chronicle_topics SET layer2_summary='changed' WHERE topic_id=?").run(allowed[0].topic_id);
  assert.equal(cardScores(file,getRows(),model,vec).size,113);
  db.prepare('DELETE FROM chronicle_topics WHERE topic_id=?').run(foreign.topic_id);
  await reindex();
  assert.equal(encoded,115);
  assert.equal(cache.prepare('SELECT COUNT(*) AS n FROM card_vectors').get().n,113);
});

test('only the requested previous plan in the same project and chat survives full and delta packing', t => {
  const {cfg,db} = fixture(t);
  for (const host of radarHosts) {
    const sid = host + ':thread';
    db.prepare('INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,?,?,?,?,3)')
      .run(sid,host,'thread','example','/file/'+host);
    const insert=db.prepare("INSERT INTO messages(session_uid,turn_index,role,phase,text) VALUES(?,?,'assistant',?,?)");
    insert.run(sid,1,'final_answer','Наш план\n## Этап 1. История '+host+'\nbody only\n## Этап 2. Проверка');
    insert.run(sid,2,'commentary','План\n## Этап 1. wrong\n## Этап 2. wrong');
    insert.run(sid,3,'final_answer','Отдельный план позже.');
    const query='Что осталось от исходного плана?';
    const outline=requestedPlan(db,sid,'example',query);
    assert.equal(outline,'- Этап 1. История '+host+'\n- Этап 2. Проверка');
    assert.equal(requestedPlan(db,sid,'other',query),'');
    assert.equal(requestedPlan(db,sid,'example','Что осталось на первом плане?'),'');
    assert.equal(requestedPlan(db,sid,'example','Наша задача'),'');
    const opt={workspace:'example',sessionUid:sid,hostSource:host,preset:'compact',transportHost:host,[HOOK_PLAN]:outline};
    const sc=buildChronicleShowcase(db,cfg,opt);
    const delta=buildDeltaShowcase(sc,sc.injectedVersions,sc.tocMap);
    for (const result of [sc,delta]) {
      assert.ok(result.rendered?.includes(outline));
      assert.doesNotMatch(result.rendered,/body only|wrong/);
      assert.ok(Buffer.byteLength(result.rendered)<9401);
    }
  }
});

test('the semantic background of the project is not a foreground match or a card quota', () => {
  const allRows = Array.from({length:363},(_,i)=>({topic_id:'row-'+i,title:'Orchid '+i,state:'foreground_active'}));
  const scores = new Map(allRows.map((r,i)=>[r.topic_id,i<310 ? 0.57 : 0.73]));
  const hit = rankLocalFallback(null,{queryText:'When should we replace our recovery copies?',
    sessionUid:'codex:test',localReport:{},candidates:{allRows, expandSeeds:()=>({})},
    vectors:{scores,profile:VECTOR_PROFILES['gemma-300m']}});
  assert.equal(hit.evaluatedCount,363);
  assert.deepEqual(hit.activated.sort(),allRows.slice(310).map(row=>row.topic_id).sort());
});

test('high similarity cannot transfer a limit to a different operation, revive old UI work or override an ID', () => {
  const allRows = [
    { topic_id: 'digest', title: 'Правила рассылки', layer2_summary: 'Согласован лимит в 9 параллельных заданий.' },
    { topic_id: 'timer', title: 'Кнопка умного сжатия чата', state: 'completed_archived' },
    { topic_id: 'old', title: 'Проверка умного сжатия чата', state: 'rejected_obsolete' },
  ];
  const run = (queryText, exactActivated = []) => rankLocalFallback(null, {
    queryText, localReport: { exactActivated }, candidates: { allRows, expandSeeds: () => ({}) },
    vectors: { scores: new Map([['digest', 0.91], ['timer', 0.94], ['old', 0.99]]),
      profile: VECTOR_PROFILES['gemma-300m'] },
  }).activated;
  assert.deepEqual(run('Какой лимит параллельных задач согласован для импорта заказов?'), []);
  assert.deepEqual(run('Какое качество формирования карточек, подмешиваемого контекста и ответов? Как идёт процесс умного сжатия?'), []);
  assert.deepEqual(run('Show by ID', ['old']), ['old']);
});

test('a replaced report cannot reappear by association, but can be requested by its ID', t => {
  const {db,cfg} = fixture(t);
  const create = title => saveChronicleCard(db,cfg,{projectKey:'example',title,
    layer2Summary:'Orchid relay fact',kind:'fact',actor:'user'}).card.topicId;
  const current = create('Current Orchid relay');
  const previous = create('Historical Orchid relay');
  db.prepare("UPDATE chronicle_topics SET state='superseded_archived',superseded_by=? WHERE topic_id=?").run(current,previous);
  for (const host of radarHosts) {
    const query = queryText => buildLocalPreTurnRadar(db,cfg,{projectKey:'example',hostSource:host,sessionUid:host+':s',
      queryText,persist:false});
    assert.ok(query('Orchid relay').excluded.includes(previous));
    assert.ok(query('Show '+previous).exactActivated.includes(previous));
    assert.ok(query('Orchid relay').activated.includes(current));
  }
});

test('a burst of changes and simultaneous questions uses one encoder, releases waiters under pressure', async t => {
  const {cfg} = fixture(t);
  let pressure=false;
  const children=[];
  const spawn=()=>{
    const child=new EventEmitter();
    Object.assign(child,{pid:23, connected:true,send(){},kill(){child.connected=false;child.emit('exit',0);}});
    children.push(child);
    return child;
  };
  const service=createCardVectorService({spawn,config:()=>cfg, runtime:()=>'.',installed:()=>true,
    pressure:()=>pressure, paths:()=>({vectorsDbPath:'memory'})});
  t.after(()=>service.stop());
  for(let i=0;i<500;i++)service.schedule();
  await wait(270);
  assert.equal(children.length,1);
  children[0].emit('message',{phase:'ready',indexed:114,total:114});
  const request={host:'codex',text:'Question',model};
  const pending=service.query(request);
  assert.equal(service.health().querying,true);
  assert.equal(await service.query(request),null);
  pressure=true;
  service.relieve();
  assert.equal(await pending,null);
  assert.equal(service.health().pid,0);
  assert.equal(service.health().phase,'low_memory');
});

test('primary native hook formats consume an authenticated local match and retain the receipt', async t => {
  const {execFile} = await import('node:child_process');
  const {fileURLToPath} = await import('node:url');
  const {createServer} = await import('node:http');
  const {once} = await import('node:events');
  const {randomUUID}=await import('node:crypto');
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cm-three-radar-'));
  const home=path.join(tmp,'cm');
  fs.mkdirSync(path.join(home,'locks'),{recursive:true});
  const cfg=structuredClone(DEFAULT_CONFIG);
  cfg.profiles={};
  Object.assign(cfg.search,{vectorEnabled:true,vectorModel:model,embeddingProvider:'onnx'});
  Object.assign(cfg.chronicle,{radarEnabled:true,radarSemantic:true,recordEnabled:true,
    injectMode:'every_turn',provider:'off',routing:{enabled:false}});
  fs.writeFileSync(path.join(home,'config.json'),JSON.stringify(cfg));
  const db=openDatabase(path.join(home,'memory.db'));
  const cache=openCardIndex(path.join(home,'vectors.db'));
  const auth=randomUUID(),calls=[];
  const prompt='How should we replace our recovery copies?';
  const server=createServer(async (req,res)=>{
    let body='';
    for await(const chunk of req)body+=chunk;
    const input=JSON.parse(body);
    const valid=req.url==='/api/daemon/card-query' && req.headers.authorization==='Bearer '+auth
        && input.model===model && input.text===prompt;
    if (valid) calls.push(input.host);
    res.writeHead(valid?200:403,{'Content-Type':'application/json'});
    res.end(JSON.stringify(valid?{model,vector:Array.from(vec)}:{}));
  });
  t.after(async()=>{
    if (server.listening) {server.closeAllConnections();await new Promise(r=>server.close(r));}
    db.close();
    cache.close();
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  fs.writeFileSync(path.join(home,'locks','core-daemon.json'),JSON.stringify({
    port:server.address().port,token:auth,cardVectors:true,pid:process.pid,
  }));
  const projectKey='sample';
  upsertProject(db,{projectKey,label:'Orchid'},cfg);
  for (const source of radarHosts) {
    db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,?,'thread',?,?,1)")
      .run(source+':thread',source,projectKey,path.join(tmp,source));
  }
  const saved=saveChronicleCard(db,cfg,{actor:'user',projectKey,kind:'fact',title:'Orchid storage',
    layer2Summary:'Archive rotation occurs every Friday.',state:'parked_needs_return'});
  assert.equal(saved.ok,true);
  await indexCards({source:db,cache,model,encode:async()=>vec,yieldQueries:async()=>{},stop:()=>false,report:()=>{}});
  const hooks={
    agy:['PreInvocation',{conversationId:'thread',workspacePaths:[tmp],lastUserInput:prompt,invocationNum:1}],
    codex:['UserPromptSubmit',{session_id:'local:thread',turn_id:'request',hook_event_name:'UserPromptSubmit',prompt}],
    claude:['UserPromptSubmit',{session_id:'thread',hook_event_name:'UserPromptSubmit',prompt}],
    opencode:['PreInvocation',{conversation_id:'opencode:thread',workspace:tmp,source:'opencode',prompt}],
  };
  const bin=fileURLToPath(new URL('../bin/crossmem.js',import.meta.url));
  for(const source of radarHosts) {
    const [event,payload]=hooks[source];
    const env={HOME:tmp,USERPROFILE:tmp,LOCALAPPDATA:tmp,PUBLIC:tmp,APPDATA:tmp,TEMP:tmp,TMP:tmp,
      CROSSMEM_HOME:home,CODEX_HOME:path.join(tmp,'codex'),CROSSMEM_NO_AUTO_SYNC:'1',CROSSMEM_NO_CHANNEL_PING:'1'};
    for(const key of ['SystemRoot','WINDIR','ComSpec']) if(process.env[key])env[key]=process.env[key];
    const out=await new Promise((resolve,reject)=>{
      const child=execFile(process.execPath,['--no-warnings',bin,'hook','--event',event,'--source',source],
        {cwd:tmp,timeout:15000,windowsHide:true,env}, (err,data)=>err?reject(err):resolve(data));
      child.stdin.end(JSON.stringify({...payload,cwd:tmp}));
    });
    const result=JSON.parse(out);
    const text=source==='agy'? result.injectSteps?.[0]?.systemMessage?.systemMessage : result.hookSpecificOutput?.additionalContext;
    assert.match(text,/Archive rotation occurs every Friday/);
    const snapshot=JSON.parse(fs.readFileSync(path.join(home,'locks','hook-last-context.json'),'utf8'))[source+':thread'];
    assert.equal(snapshot?.selectionMethod,'local_vectors',source);
    assert.equal(snapshot.evaluatedCount,1);
    assert.ok(snapshot.activated.includes(saved.card.topicId));
    assert.equal(snapshot.rendered,text);
  }
  assert.deepEqual(calls,radarHosts);
});
