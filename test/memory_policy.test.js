import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMemoryInput, evaluateCompactModeProtection, memoryGuide, memoryEffort, protectCompactMode, selectMemoryModel, orderAvailableEngines, warmRunners } from '../src/memory_policy.js';
import { normalizeRoutingConfig, resolveTaskEngineChain, callJsonLlm } from '../src/providers.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { acceptsCardVectors } from '../src/card_vectors.js';
import { hasCompactProvider, getRecordingProfiles } from '../src/profile_api.js';

test('Gemma-only selection cannot consult a cloud fallback, even while its index is cold', () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.search, {vectorEnabled:true, embeddingProvider:'onnx',vectorModel:'gemma-2'});
  Object.assign(cfg.chronicle,{provider:'byok-gemini',routing:{byTask:{radar:'local-index'}}});
  for (const host of ['agy','codex','opencode']) assert.equal(acceptsCardVectors(cfg, host),true);
  assert.deepEqual(resolveTaskEngineChain(cfg,'radar').chain,[]);
  cfg.search.vectorEnabled=false;
  assert.deepEqual(resolveTaskEngineChain(cfg,'radar').chain,[]);
  assert.equal(acceptsCardVectors(cfg,'codex'),false);
  assert.deepEqual(resolveTaskEngineChain(cfg,'chronicle').chain,['byok-gemini']);
});

test('memory effort separates single edits, multiple scopes and disputed compaction', () => {
  const text = 'Нельзя удалять черновики. Отдельно обсуждали оплату. Вместо 20 дней теперь 30.';
  const h = classifyMemoryInput(text);
  assert.ok(h.rule && h.multiTopic && h.conflict && h.pending);
  assert.match(memoryGuide(text), /Separate independent/);
  assert.match(memoryGuide(text), /rejected/);
  assert.equal(memoryEffort('chronicle:decompose', h), 'medium');
  assert.equal(memoryEffort('chronicle:pack_l3', classifyMemoryInput('Код модели 116')), 'low');
  assert.equal(memoryEffort('compact:window'), 'medium');
  assert.equal(memoryEffort('compact:archive', h), 'high');
  assert.equal(memoryEffort('chronicle:review', h), 'high');
  assert.equal(memoryEffort('radar'), '');
});

test('active constraints stay intact, manual choices and obsolete options are separate', () => {
  for (const tag of ['active','todo','rule']) assert.equal(protectCompactMode({tag}, 'drop'), 'keep');
  assert.equal(protectCompactMode({tag:'note',detail:'Production not approved'}, 'drop'), 'brief');
  assert.equal(protectCompactMode({tag:'note',detail:'Нельзя менять план'}, 'brief'), 'keep');
  assert.equal(protectCompactMode({tag:'decision'}, 'drop'), 'brief');
  assert.equal(protectCompactMode({tag:'rule',superseded:true}, 'drop'), 'drop');
  assert.equal(protectCompactMode({tag:'dead_end'}, 'drop'), 'drop');
  assert.deepEqual(evaluateCompactModeProtection({tag:'rule'}, 'drop'), {mode:'keep', guard:'tag_rule'});
  assert.deepEqual(evaluateCompactModeProtection({tag:'note',detail:'Нельзя менять план'}, 'brief'), {mode:'keep', guard:'text_rule'});
  assert.deepEqual(evaluateCompactModeProtection({tag:'decision'}, 'drop'), {mode:'brief', guard:'tag_decision'});
  assert.deepEqual(evaluateCompactModeProtection({tag:'done',detail:'Shipped'}, 'drop'), {mode:'drop', guard:''});
});

test('adaptive reasoning respects model overrides and optional Neon reviewer', () => {
  const routing = normalizeRoutingConfig({cliModels:{agy:'gemini-4-hydrogen-low'}, reviewModel:'gemini-4-neon-medium'});
  assert.equal(selectMemoryModel(routing, 'agy', 'compact').model, 'gemini-4-hydrogen-medium');
  assert.equal(selectMemoryModel(routing, 'agy', 'chronicle:review').model, routing.reviewModel);
  assert.equal(selectMemoryModel(routing, 'agy', 'compact',{cliModel:'explicit'}).model, 'explicit');
  assert.equal(selectMemoryModel(routing, 'codex', 'compact').reasoningEffort, 'medium');
  assert.equal(selectMemoryModel({...routing,adaptive:false}, 'agy', 'compact').model, 'gemini-4-hydrogen-low');
});

test('routing balances eligible CLI sessions within boundaries and prewarms only configured runners', () => {
  const r = normalizeRoutingConfig({priority:['cli:agy','cli:codex','ollama']});
  const w = {agy:{active:2,capacity:2,queued:1}};
  assert.deepEqual(orderAvailableEngines(r.priority,r,'compact',w,{}), ['cli:codex','cli:agy','ollama']);
  assert.deepEqual(orderAvailableEngines(r.priority,r,'compact',w,{codex:{installed:false}}),r.priority);
  r.byTask.compact='cli:agy';
  assert.deepEqual(orderAvailableEngines(r.priority,r,'compact',w,{}),r.priority);
  const c = {chronicle:{routing:r}};
  assert.deepEqual(warmRunners([c,c]),['agy','codex']);
  r.keepWarm=false;
  assert.deepEqual(warmRunners([c]),[]);
});

test('named local endpoint receives all pinned roles without cross-provider fallback', async () => {
  const cfg = structuredClone(DEFAULT_CONFIG);
  const routing = {enabled:true, priority:['byok-gemini'], byTask:{}, connectionByTask:{}};
  Object.assign(cfg.chronicle,{provider:'byok-gemini', routing});
  const cn={id:'conn_lab',protocol:'openai-compat',baseUrl:'http://127.0.0.1:8088/v1',liveModel:'qwen-live',backgroundModel:'qwen-batch'};
  const providersOverride={connections:[cn]};
  let calls=0;
  for(const [task,role] of Object.entries({'chronicle:decompose':'chronicle','chronicle:review':'chronicle',
    'compact:window':'compact','chronicle:bg-seed':'historySync','chronicle:sync':'historySync','radar':'radar'})) {
    routing.byTask[role]=cn.protocol;
    routing.connectionByTask[role]=cn.id;
    assert.equal(resolveTaskEngineChain(cfg,task).role,role);
    let sent;
    const cascadeKind=task==='radar'?'text':'background';
    const res = await callJsonLlm(cfg,'JSON','Test',1000,{task,providersOverride,cascadeKind,
      fetchImpl:async(url,opts)=>{
        calls++;
        sent={url:String(url),model:JSON.parse(opts.body).model};
        return Response.json({choices:[{message:{content:'{"ok":true}'}}]});
      }});
    assert.deepEqual(sent,{url:cn.baseUrl+'/chat/completions',model:cascadeKind==='text'?'qwen-live':'qwen-batch'});
    assert.ok(res.ok,res.detail||res.reason);
  }
  assert.equal(calls,6);
  assert.equal(hasCompactProvider(cfg,{mode:'off'},providersOverride),true);
  assert.equal(hasCompactProvider(cfg,{mode:'byok-gemini',geminiKeyCount:1},{connections:[]}),false);
  assert.equal(getRecordingProfiles(cfg,{},providersOverride).agy.engine,'openai-compat');
  const endpoints=[];
  const failed = await callJsonLlm(cfg,'JSON','Test',1000,{task:'compact',providersOverride,
    fetchImpl:async(url)=>{endpoints.push(String(url));return new Response('Bad request',{status:400});}});
  assert.equal(failed.ok,false);
  // Retry without response_format is allowed only on the same local server.
  assert.deepEqual(endpoints, Array(2).fill(cn.baseUrl+'/chat/completions'));
  const gone = await callJsonLlm(cfg,'JSON','Test',1000,{task:'compact',providersOverride:{connections:[]},
    fetchImpl:async()=>{calls++;throw new Error('must not send');}});
  assert.equal(gone.reason,'missing_task_connection');
  assert.equal(calls,6);
});
