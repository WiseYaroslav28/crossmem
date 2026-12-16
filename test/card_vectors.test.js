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
import { VECTOR_PROFILES, embedQueryVector } from '../src/vectors.js';

const model = 'gemma-2';
const vec = new Float32Array(768);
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
    vectors:{scores,profile:VECTOR_PROFILES['gemma-2']}});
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
      profile: VECTOR_PROFILES['gemma-2'] },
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

test('a burst of changes and simultaneous questions uses one encoder, queues in FIFO order, and releases all waiters under pressure', async t => {
  const {cfg} = fixture(t);
  let pressure=false;
  const children=[];
  const dispatched=[];
  const spawn=()=>{
    const child=new EventEmitter();
    Object.assign(child,{
      pid:23,
      connected:true,
      send(msg){ if (msg?.type === 'query') dispatched.push(msg); },
      kill(){ child.connected=false; child.emit('exit',0); },
    });
    children.push(child);
    return child;
  };
  const service=createCardVectorService({spawn,config:()=>cfg, runtime:()=>'.',installed:()=>true,
    pressure:()=>pressure, paths:()=>({vectorsDbPath:'memory'}), maxQueue:2});
  t.after(()=>service.stop());
  for(let i=0;i<500;i++)service.schedule();
  await wait(270);
  assert.equal(children.length,1);
  children[0].emit('message',{phase:'ready',indexed:114,total:114});

  // 1) Three simultaneous multi-IDE requests serialize strictly in FIFO order instead of dropping to null
  const q1 = service.query({host:'codex', text:'First', model});
  const q2 = service.query({host:'agy', text:'Second', model});
  const q3 = service.query({host:'mcp', purpose:'search', text:'Third', model});
  assert.equal(service.health().querying, true);
  assert.equal(service.health().queued, 2);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].text, 'First');
  // Queue cap (maxQueue=2) enforces bounded backpressure cleanly
  assert.equal(await service.query({host:'codex', text:'Overflow', model}), null);

  // Resolve each in FIFO order and confirm the next item dispatches automatically
  children[0].emit('message', { id: dispatched[0].id, vector: [1, 0, 0] });
  const r1 = await q1;
  assert.deepEqual(r1, { model, vector: [1, 0, 0] });
  assert.equal(dispatched.length, 2);
  assert.equal(dispatched[1].text, 'Second');

  children[0].emit('message', { id: dispatched[1].id, vector: [0, 1, 0] });
  const r2 = await q2;
  assert.deepEqual(r2, { model, vector: [0, 1, 0] });
  assert.equal(dispatched.length, 3);
  assert.equal(dispatched[2].text, 'Third');

  children[0].emit('message', { id: dispatched[2].id, vector: [0, 0, 1] });
  const r3 = await q3;
  assert.deepEqual(r3, { model, vector: [0, 0, 1] });
  assert.equal(service.health().querying, false);
  assert.equal(service.health().queued, 0);

  // 2) Memory pressure releases BOTH active pending and queued waiters immediately
  const pending = service.query({host:'codex', text:'Active', model});
  const queued = service.query({host:'agy', text:'Queued', model});
  assert.equal(service.health().querying, true);
  assert.equal(service.health().queued, 1);
  pressure = true;
  service.relieve();
  assert.equal(await pending, null);
  assert.equal(await queued, null);
  assert.equal(service.health().pid, 0);
  assert.equal(service.health().queued, 0);
  assert.equal(service.health().phase, 'low_memory');
});

test('search-only ONNX queries work at loaded phase with 0 cards and embedQueryVector delegates via Core Daemon', async t => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const { randomUUID } = await import('node:crypto');
  const { cfg } = fixture(t);
  // Turn radar OFF so only search vectors are enabled
  cfg.chronicle.radarEnabled = false;
  cfg.search.vectorEnabled = true;

  const sent = [];
  const children = [];
  const service = createCardVectorService({
    dbPath: ':memory:',
    config: () => cfg,
    runtime: () => '.',
    installed: () => true,
    pressure: () => false,
    paths: () => ({ vectorsDbPath: 'memory' }),
    spawn: () => {
      const child = new EventEmitter();
      Object.assign(child, {
        pid: 42,
        connected: true,
        send(msg) { sent.push(msg); },
        kill() { child.connected = false; child.emit('exit', 0); },
      });
      children.push(child);
      return child;
    },
  });
  t.after(() => service.stop());
  service.schedule();
  await wait(260);
  assert.equal(children.length, 1);
  // Loaded phase with 0 indexed Chronicle cards still serves purpose:'search'
  children[0].emit('message', { phase: 'loaded', indexed: 0, total: 0 });
  const searchP = service.query({ host: 'mcp', purpose: 'search', text: 'find release notes', model });
  const qMsg = sent.find((m) => m?.type === 'query');
  assert.ok(qMsg);
  children[0].emit('message', { id: qMsg.id, vector: Array.from(vec) });
  const searchRes = await searchP;
  assert.equal(searchRes?.model, model);
  assert.equal(searchRes?.vector?.length, 768);

  // Verify embedQueryVector delegates over loopback to Core Daemon without loading ONNX locally
  const auth = randomUUID();
  const seen = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    const ok = req.url === '/api/daemon/card-query' && req.headers.authorization === 'Bearer ' + auth
      && input.purpose === 'search' && input.model === model;
    if (ok) seen.push(input);
    res.writeHead(ok ? 200 : 403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(ok ? { model, vector: Array.from(vec) } : { ok: false }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-onnx-broker-'));
  fs.mkdirSync(path.join(tmpHome, 'locks'), { recursive: true });
  fs.writeFileSync(path.join(tmpHome, 'locks', 'core-daemon.json'), JSON.stringify({
    port: server.address().port, token: auth, cardVectors: true, pid: process.pid,
  }));
  const prevHome = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = tmpHome;
  t.after(async () => {
    if (prevHome == null) delete process.env.CROSSMEM_HOME; else process.env.CROSSMEM_HOME = prevHome;
    if (server.listening) { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
    fs.rmSync(tmpHome, { recursive: true, force: true, maxRetries: 5 });
  });

  // Pass a non-existent runtimeDir to PROVE embedQueryVector never touches local ONNX when daemon responds!
  const emb = await embedQueryVector('find release notes', {
    embeddingProvider: 'onnx',
    modelProfile: model,
    runtimeDir: path.join(tmpHome, 'missing-runtime'),
    allowDaemonInTest: true,
    host: 'mcp',
  });
  assert.equal(emb.ok, true);
  assert.equal(emb.viaDaemon, true);
  assert.equal(emb.vector.length, 768);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].text, 'find release notes');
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

test('search queries pause timeout while queued, support 64-item cap, and drop aborted waiters before dispatch', async t => {
  const { cfg } = fixture(t);
  const children = [];
  const dispatched = [];
  const spawn = () => {
    const child = new EventEmitter();
    Object.assign(child, {
      pid: 77,
      connected: true,
      send(msg) { if (msg?.type === 'query') dispatched.push(msg); },
      kill() { child.connected = false; child.emit('exit', 0); },
    });
    children.push(child);
    return child;
  };
  const service = createCardVectorService({
    spawn,
    config: () => cfg,
    runtime: () => '.',
    installed: () => true,
    pressure: () => false,
    paths: () => ({ vectorsDbPath: 'memory' }),
  });
  t.after(() => service.stop());
  service.schedule();
  await wait(260);
  children[0].emit('message', { phase: 'ready', indexed: 10, total: 10 });

  // 1) Default cap accepts >16 simultaneous search callers (e.g., 24-subagent burst)
  const burst = [];
  for (let i = 0; i < 24; i++) {
    burst.push(service.query({ host: 'mcp', purpose: 'search', text: 'burst-' + i, model, budgetMs: 800 }));
  }
  assert.equal(service.health().querying, true);
  assert.equal(service.health().queued, 23);
  for (let i = 0; i < 24; i++) {
    assert.equal(dispatched.length, i + 1);
    children[0].emit('message', { id: dispatched[i].id, vector: [1, 0, 0] });
    await Promise.resolve();
  }
  const burstRes = await Promise.all(burst);
  assert.equal(burstRes.filter((r) => r?.model === model).length, 24);
  assert.equal(service.health().queued, 0);

  // 2) Queued search query keeps its full execution budget after waiting longer than its budgetMs,
  //    while an aborted queued query is removed cleanly and never dispatched,
  //    and an interactive radar hook still expires on its tight wall-clock deadline.
  const baseCount = dispatched.length;
  const qFirst = service.query({ host: 'mcp', purpose: 'search', text: 'holder', model, budgetMs: 1200 });
  const abortCtrl = new AbortController();
  const qAborted = service.query({ host: 'mcp', purpose: 'search', text: 'aborted-in-queue', model, budgetMs: 400, signal: abortCtrl.signal });
  const qRadar = service.query({ host: 'codex', purpose: 'radar', text: 'radar-deadline', model, budgetMs: 400 });
  const qPatient = service.query({ host: 'mcp', purpose: 'search', text: 'patient-search', model, budgetMs: 400 });
  assert.equal(service.health().queued, 3);

  abortCtrl.abort();
  assert.equal(await qAborted, null);
  assert.equal(service.health().queued, 2);

  // Wait 560ms (> 400ms budget of both qRadar and qPatient) while holder occupies the worker
  await wait(560);
  assert.equal(await qRadar, null);
  assert.equal(service.health().queued, 1);

  // Finish holder: patient-search now dispatches with a FRESH 400ms execution deadline and succeeds
  children[0].emit('message', { id: dispatched[baseCount].id, vector: [0.5, 0.5, 0] });
  assert.deepEqual(await qFirst, { model, vector: [0.5, 0.5, 0] });
  assert.equal(dispatched.length, baseCount + 2);
  assert.equal(dispatched[baseCount + 1].text, 'patient-search');
  assert.ok(dispatched[baseCount + 1].until - Date.now() >= 250);
  children[0].emit('message', { id: dispatched[baseCount + 1].id, vector: [0, 0, 1] });
  assert.deepEqual(await qPatient, { model, vector: [0, 0, 1] });
  assert.equal(dispatched.some((m) => m.text === 'aborted-in-queue'), false);

  // 3) Once dispatched, a hung worker query still times out cleanly after execMs and advances the queue.
  // Keep Node 22's event loop referenced while awaiting the service's intentionally .unref()'d timer.
  const hangStart = dispatched.length;
  const qHung = service.query({ host: 'mcp', purpose: 'search', text: 'hung-exec', model, budgetMs: 400 });
  const qAfter = service.query({ host: 'mcp', purpose: 'search', text: 'after-hung', model, budgetMs: 800 });
  const keepAlive = setTimeout(() => {}, 1500);
  try {
    assert.equal(await qHung, null);
  } finally {
    clearTimeout(keepAlive);
  }
  assert.equal(dispatched.length, hangStart + 2);
  assert.equal(dispatched[hangStart + 1].text, 'after-hung');
  children[0].emit('message', { id: dispatched[hangStart + 1].id, vector: [0, 1, 0] });
  assert.deepEqual(await qAfter, { model, vector: [0, 1, 0] });
});
