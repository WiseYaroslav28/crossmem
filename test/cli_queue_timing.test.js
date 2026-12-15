import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { callCliJson, getHotCliPoolStatus, hasPendingCliWork, prewarmCliRunner, readCliWorkload, relieveIdleCliWorkers, startHotCliBroker, stopHotCliBroker } from '../src/cli_pool.js';
import { DEFAULT_CONFIG, loadProvidersSafe } from '../src/config.js';
import { callJsonLlm } from '../src/providers.js';

// Real loopback broker and scheduler. The only child process implementation
// in these tests is an in-memory RPC stub. No model, user data or API key.
async function fixture(t, {
  external = true, parallel = false, rejectNewAt = 0, duplicateIdAt = 0, rejectClose = '', initGate, unsafe,
} = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'cm-wait-'));
  const prev = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = tmp;
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    stopHotCliBroker();
    if (prev === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prev;
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3});
  });
  const exists = fs.existsSync, stat = fs.statSync;
  const fake = f => /[\\/](?:agy|codex)(?:\.exe|\.js)?$/i.test(String(f));
  t.mock.method(fs,'existsSync', f => fake(f) || exists(f));
  t.mock.method(fs,'statSync', f => fake(f) ? { isFile:()=>true } : stat(f));
  const hold = Promise.withResolvers(), started = Promise.withResolvers();
  const gates = new Map();
  function pause(label) {
    const gate = { entered:Promise.withResolvers(), release:Promise.withResolvers(), closed:Promise.withResolvers() };
    gates.set(label,gate);
    return gate;
  }
  const trace = { initialized:0, opened:[], closed:[], cancelled:[], prompts:[], replies:[], threads:[] };
  const memory = { freeMB:parallel ? 8192 : 1200 };
  t.mock.method(os,'totalmem',()=>32768*1048576);
  t.mock.method(os,'freemem',()=>memory.freeMB*1048576);
  const counts = { launches:0, stops:0, prompts:0 };
  const launches = [];
  const activeTimers = new Set();
  t.after(() => { for (const id of activeTimers) clearInterval(id); activeTimers.clear(); });
  t.mock.method(childProcess,'spawn', (_bin,args,options) => {
    counts.launches++;
    const profile = args[args.indexOf('--app-data-dir')+1];
    launches.push({profile,args,cwd:options.cwd,windowsHide:options.windowsHide,shell:options.shell});
    const proc = new EventEmitter();
    Object.assign(proc, { exitCode:null, stdin:new PassThrough(), stdout:new PassThrough(), stderr:new PassThrough() });
    proc.kill = () => { counts.stops++; proc.emit('exit'); };
    let seq = 0;
    const write = obj => proc.stdout.write(JSON.stringify(obj) + '\n');
    const chunk = (sessionId,text) => write({method:'session/update',params:{sessionId,update:{
      sessionUpdate:'agent_message_chunk',content:{type:'text',text},
    }}});
    proc.stdin.on('data', async bytes => {
      const packet = JSON.parse(bytes.toString());
      const {id,method,params} = packet;
      if (!method) return trace.replies.push(packet);
      if (method === 'turn/interrupt') trace.cancelled.push(params);
      if (method === 'thread/unsubscribe') {
        trace.closed.push(params.threadId);
        const prompt = trace.prompts.find(t=>t.threadId===params.threadId);
        gates.get(prompt?.label)?.closed.resolve();
      }
      if (method === 'session/cancel') trace.cancelled.push({id,sessionId:params.sessionId});
      if (method === 'session/close') {
        trace.closed.push(params.sessionId);
        const label = trace.prompts.findLast(p=>p.sessionId===params.sessionId)?.label;
        gates.get(label)?.closed.resolve();
        if (params.sessionId === rejectClose) return write({id,error:{code:-32002,message:'Close failed'}});
      }
      if (!id) return;
      if (method === 'config/read') {
        const features = {hooks:false,memories:false,apps:false,plugins:false,shell_tool:false,shell_snapshot:false,multi_agent:false};
        if (unsafe === 'hooks') features.hooks = true;
        return write({id,result:{config:{features,mcp_servers:{nested:{enabled:unsafe==='mcp'}}}}});
      }
      if (method === 'initialize') {
        trace.initialized++;
        // All callers arriving during cold startup must join this handshake.
        if (initGate) await initGate;
        else await wait(15);
        return write({id,result:{agentCapabilities:{sessionCapabilities:{close:{}}}}});
      }
      if (method === 'session/new' || method === 'thread/start') {
        await wait(8);
        if (method === 'thread/start') {
          trace.threads.push(params);
          return write({id,result:{thread:{id:'t' + ++seq,ephemeral:!unsafe},model:params.model || 'test-default'}});
        }
        const sessionId = 's' + ++seq;
        if (seq === rejectNewAt) return write({id,error:{code:-32000,message:'Authentication required'}});
        if (seq === duplicateIdAt) return write({id,result:{sessionId:'s1'}});
        trace.opened.push(sessionId);
        return write({id,result:{sessionId}});
      }
      if (method === 'session/prompt' || method === 'turn/start') {
        counts.prompts++;
        const sessionId = params.sessionId;
        const label = (params.prompt || params.input)[0].text.split('\n').at(-1);
        const threadId = params.threadId, turnId = 'turn-' + threadId;
        if (method === 'session/prompt') {
          trace.prompts.push({sessionId,label,effort:params.effort});
          if (label === 'permission') write({id,method:'session/request_permission',params:{sessionId}});
          // Place bad updates inside valid JSON so extractJsonObject cannot hide
          // incorrect routing by skipping a prefix or a trailing object.
          chunk(sessionId,'{"answer":"');
          chunk('stale-session','stale');
          chunk(undefined,'untagged');
          const gate = gates.get(label);
          if (gate) {
            gate.entered.resolve(sessionId);
            await gate.release.promise;
          }
          if (label === 'slow-stream') {
            for (let k = 0; k < 5; k++) {
              await wait(65);
              chunk(sessionId, k === 0 ? '' : '');
              write({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking-' + k } } } });
            }
            chunk(sessionId, sessionId + '"}');
            return write({ id, result: {} });
          }
          if (label === 'zombie-stream') {
            const huge = 'x'.repeat(70 * 1024);
            for (let k = 0; k < 9; k++) chunk(sessionId, huge);
            return;
          }
          if (label === 'endless-stream') {
            const iv = setInterval(() => {
              if (proc.exitCode != null) { clearInterval(iv); activeTimers.delete(iv); return; }
              chunk(sessionId, 'a');
            }, 35);
            activeTimers.add(iv);
            return;
          }
          if (label === 'reject-prompt') return write({id,error:{code:-32001,message:'Prompt rejected'}});
        } else {
          trace.prompts.push({threadId,label,effort:params.effort,model:params.model});
          const delta = (tid,turn,text)=>write({method:'item/agentMessage/delta',params:{threadId:tid,turnId:turn,delta:text}});
          delta(threadId,turnId,'{"answer":"');
          delta(undefined,turnId,'stale');
          delta(threadId,'wrong-turn','stale');
          write({method:'turn/completed',params:{threadId,turn:{id:'wrong-turn',status:'failed'}}});
          if (label !== 'early') write({id,result:{turn:{id:turnId}}});
          const gate = gates.get(label);
          if (gate) {
            gate.entered.resolve(threadId);
            await gate.release.promise;
          }
          if (label === 'slow-stream') {
            for (let k = 0; k < 5; k++) {
              await wait(65);
              write({ method: 'item/reasoning/summaryTextDelta', params: { threadId, turnId, delta: 'step-' + k } });
            }
            delta(threadId, turnId, threadId + '"}');
            write({ method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed' } } });
            return;
          }
          if (label === 'zombie-stream') {
            const huge = 'x'.repeat(70 * 1024);
            for (let k = 0; k < 9; k++) delta(threadId, turnId, huge);
            return;
          }
          if (label === 'endless-stream') {
            const iv = setInterval(() => {
              if (proc.exitCode != null) { clearInterval(iv); activeTimers.delete(iv); return; }
              delta(threadId, turnId, 'a');
            }, 35);
            activeTimers.add(iv);
            return;
          }
        }
        if (counts.prompts === 1) { started.resolve(); await hold.promise; }
        await wait(8);
        if (method === 'turn/start') {
          write({method:'item/agentMessage/delta',params:{threadId,turnId,delta:threadId+'"}'}});
          write({method:'thread/tokenUsage/updated',params:{threadId,turnId,tokenUsage:{total:{
            inputTokens:101,cachedInputTokens:60,outputTokens:33,reasoningOutputTokens:15,totalTokens:134,
          }}}});
          write({method:'turn/completed',params:{threadId,turn:{id:turnId,status:label==='failed'?'failed':'completed'}}});
          if (label === 'early') write({id,result:{turn:{id:turnId}}});
          return;
        }
        chunk(sessionId,sessionId+'"}');
        if (label === 'usage') return write({id,result:{usage:{
          inputTokens:41,cachedReadTokens:60,outputTokens:33,thoughtTokens:15,totalTokens:134,extra:'never forward',
        }}});
      }
      write({id,result:{}});
    });
    return proc;
  });
  syncBuiltinESMExports();
  const broker = await startHotCliBroker();
  assert.equal(broker.ok,true);
  const read = fs.readFileSync;
  // Make the same test process exercise the external HTTP transport.
  if (external) t.mock.method(fs,'readFileSync',(file,...args) => path.basename(String(file)) === 'cli-broker.json'
    ? JSON.stringify({...broker,pid:process.ppid}) : read(file,...args));
  const cfg = structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle,{provider:'cli:agy',routing:{enabled:true,priority:['cli:agy']}});
  return {counts, cfg, hold, started, broker, launches, pause, trace, memory};
}

for (const runner of ['agy','codex']) {
  test(runner + ' local queue events report only older requests on the same runner', {timeout:5000}, async t => {
    const {cfg,counts,started,hold} = await fixture(t,{external:false});
    const updates = [[],[],[],[],[]];
    const invoke = (i, engine = runner) => {
      const profile = structuredClone(cfg);
      profile.chronicle.provider = 'off';
      profile.chronicle.routing.priority = ['cli:' + engine];
      return callJsonLlm(profile,'test','synthetic-' + i,38000,{
        task:i ? 'compact:window' : 'chronicle:pack_l3',
        onQueue:(...args) => {
          updates[i].push(args);
          // A rejected observer must not interfere with any caller.
          if (i === 1) throw new Error('closed UI');
          if (i === 2) return Promise.reject(new Error('detached observer'));
        },
      });
    };
    const first = invoke(0);
    await started.promise;
    const queued = [invoke(1),invoke(2),invoke(3)];
    const independent = await invoke(4,runner === 'agy' ? 'codex' : 'agy');
    assert.equal(independent.ok,true);
    assert.deepEqual(updates,[[],[[1]],[[2]],[[3]],[]]);
    hold.resolve();
    const all = await Promise.all([first,...queued]);
    assert.ok(all.every(r=>r.ok));
    assert.deepEqual(updates,[[],[[1],[0]],[[2],[1],[0]],[[3],[2],[1],[0]],[]]);
    assert.equal(counts.launches,2);
    assert.equal(counts.prompts,5);
    assert.equal(getHotCliPoolStatus().workers[runner].queued,0);
  });
}

const expectedUsage = {inputTokens:41,cachedReadTokens:60,outputTokens:33,thoughtTokens:15,totalTokens:134};

test('one warm Codex process isolates interleaved threads and unbinds completed turns', {timeout:8000}, async t => {
  const {hold,counts,trace,pause,memory,launches} = await fixture(t,{parallel:true});
  hold.resolve();
  const boot = await Promise.all([prewarmCliRunner('codex'),prewarmCliRunner('cli:codex')]);
  assert.ok(boot.every(x=>x.ok));
  assert.equal(counts.prompts,0);
  assert.equal(trace.initialized,1);
  assert.equal(launches[0].windowsHide,true);
  assert.ok(launches[0].args.includes('app-server'));
  assert.ok(launches[0].args.includes('features.hooks=false'));
  assert.ok(launches[0].args.includes('features.shell_tool=false'));
  const gates = ['a','b','c','d'].map(pause);
  const tasks = ['a','b','c','d'].map(userPrompt=>callCliJson({runner:'codex',model:'synthetic',reasoningEffort:'high',userPrompt}));
  const ids = await Promise.all(gates.map(g=>g.entered.promise));
  assert.equal(new Set(ids).size,4);
  assert.ok(trace.threads.every(p=>p.ephemeral && p.approvalPolicy==='never' && p.sandbox==='read-only'));
  assert.ok(trace.prompts.every(p=>p.effort==='high' && p.model==='synthetic'));
  assert.deepEqual((await readCliWorkload()).codex,{active:4,queued:0,capacity:8,warm:true});
  assert.equal(getHotCliPoolStatus().workers.codex.activeSessions,4);
  for (let i=3;i>=0;i--) {
    gates[i].release.resolve();
    const r = await tasks[i];
    assert.ok(r.ok && r.viaBroker && r.warm);
    assert.equal(r.json.answer,ids[i]);
    assert.deepEqual(r.usage,expectedUsage);
  }
  assert.deepEqual(trace.closed,[...ids].reverse());
  assert.equal(trace.cancelled.length,0);
  assert.equal(getHotCliPoolStatus().workers.codex.activeSessions,0);
  assert.equal((await callCliJson({runner:'codex',userPrompt:'early'})).json.answer,'t5');
  assert.equal((await callCliJson({runner:'codex',userPrompt:'failed'})).ok,false);
  assert.equal(counts.launches,1);
  memory.freeMB = 4;
  assert.equal((await prewarmCliRunner('codex')).reason,'cli_low_memory');
  assert.equal(counts.stops,1);
});

test('Codex timeout and abort interrupt only their own turns and release subscriptions', {timeout:6000}, async t => {
  const {hold,started,pause,trace,counts} = await fixture(t,{parallel:true});
  const runner = 'codex';
  const first = callCliJson({runner,userPrompt:'survives'});
  await started.promise;
  const expires = pause('expires');
  const timeout = await callCliJson({runner,userPrompt:'expires',timeoutMs:130});
  assert.match(timeout.reason,/turn\/completed timeout/);
  const aborted = pause('cancel');
  const controller = new AbortController();
  const task = callCliJson({runner,userPrompt:'cancel',signal:controller.signal});
  await aborted.entered.promise;
  controller.abort();
  assert.equal((await task).reason,'cli_cancelled');
  await aborted.closed.promise;
  assert.deepEqual(trace.cancelled,[{threadId:'t2',turnId:'turn-t2'},{threadId:'t3',turnId:'turn-t3'}]);
  assert.deepEqual(trace.closed,['t2','t3']);
  expires.release.resolve();
  aborted.release.resolve();
  assert.equal((await callCliJson({runner})).json.answer,'t4');
  hold.resolve();
  assert.equal((await first).json.answer,'t1');
  assert.equal(getHotCliPoolStatus().workers.codex.activeSessions,0);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:4});
});

test('ACP uses the configured model effort and exposes only numeric usage through the broker', async t => {
  const {hold,trace} = await fixture(t,{parallel:true});
  hold.resolve();
  for (const [model,effort] of [['gemini-4-hydrogen-medium','medium'],['gemini-4-neon-high','high'],['gemini-4-neon-xhigh','xhigh'],['auto',undefined]]) {
    const r = await callCliJson({runner:'agy',model,userPrompt:'usage'});
    assert.equal(trace.prompts.at(-1).effort,effort);
    assert.ok(r.ok && r.viaBroker);
    assert.deepEqual(r.usage,expectedUsage);
  }
});

test('external workload probes report only counters and cannot redirect or start a worker', async t => {
  const {counts,broker} = await fixture(t);
  stopHotCliBroker();
  const fetch = globalThis.fetch;
  const mock = t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,'http://127.0.0.1:'+broker.port+'/status');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,'Bearer '+broker.token);
    assert.ok(opts.signal instanceof AbortSignal);
    return Response.json({ok:true,workers:{codex:{active:3,queued:1,capacity:3,alive:true,private:'never forward'}}});
  });
  assert.deepEqual(await readCliWorkload(),{codex:{active:3,queued:1,capacity:3,warm:true}});
  mock.mock.mockImplementation(async()=>{throw new Error('unavailable')});
  assert.deepEqual(await readCliWorkload(),{});
  assert.equal(counts.launches,0);
  assert.equal((await prewarmCliRunner('codex')).ok,false);
  mock.mock.restore();
  assert.equal(globalThis.fetch,fetch);
});

test('Codex queue drops an aborted caller immediately while memory is constrained', async t => {
  const {hold,started,trace} = await fixture(t,{external:false});
  const first = callCliJson({runner:'codex'});
  await started.promise;
  const controller = new AbortController();
  const second = callCliJson({runner:'codex',signal:controller.signal});
  assert.equal((await readCliWorkload()).codex.queued,1);
  controller.abort();
  assert.equal((await second).noFallback,true);
  assert.equal((await readCliWorkload()).codex.queued,0);
  hold.resolve();
  assert.equal((await first).ok,true);
  assert.equal(trace.prompts.length,1);
});

for (const unsafe of ['hooks','mcp','thread']) {
  test('Codex refuses a service request with unsafe ' + unsafe + ' before sending any prompt', async t => {
    const {counts,trace} = await fixture(t,{unsafe});
    const r = await callCliJson({runner:'codex', userPrompt:'only synthetic data'});
    assert.match(r.reason,/codex_(?:mcp_not_isolated|tools_not_isolated|thread_not_ephemeral)/);
    assert.equal(counts.prompts,0);
    assert.equal(trace.threads.length,unsafe==='thread'?1:0);
    assert.equal(getHotCliPoolStatus().workers.codex.activeSessions,0);
  });
}

test('a waiting compact request keeps its generation budget and one AGY process', {timeout:12000}, async t => {
  const {cfg,counts,hold,started} = await fixture(t);
  const first = callJsonLlm(cfg,'test','synthetic-a',42000,{task:'chronicle:pack_l3'});
  await started.promise;
  const headers = Promise.withResolvers();
  const realFetch = globalThis.fetch;
  let wire, events = 0;
  t.mock.method(globalThis,'fetch',async (...args) => {
    wire = JSON.parse(args[1].body);
    const r = await realFetch(...args);
    headers.resolve(Number(r.headers.get('x-crossmem-reserved-ms')));
    return r;
  });
  const second = callCliJson({runner:'agy',userPrompt:'synthetic-b',timeoutMs:150,
    onQueue:Object.assign(()=>{events++;},{toJSON:()=> 'do-not-serialize'})});
  assert.ok(await headers.promise > 42000);
  assert.equal('onQueue' in wire,false);
  const status = getHotCliPoolStatus().workers.agy;
  assert.equal(status.queued,1);
  assert.equal(status.phase,'generating');
  assert.equal(counts.prompts,1);
  // Exceed even the old HTTP timeout of generation + 2s.
  await wait(2250);
  hold.resolve();
  const [a,b] = await Promise.all([first,second]);
  assert.equal(a.viaBroker,true);
  assert.equal(a.warm,false);
  assert.equal(a.json.answer,'s1');
  assert.equal(b.viaBroker,true);
  assert.equal(events,0);
  assert.equal(b.warm,true);
  assert.equal(b.json.answer,'s2');
  assert.ok(b.queueMs >= 2150);
  assert.ok(a.generationMs >= 2150);
  assert.ok(b.generationMs > 0 && b.setupMs > 0);
  assert.equal(b.elapsedMs,b.queueMs+b.setupMs+b.generationMs);
  const third = await callJsonLlm(cfg,'test','synthetic-c',38000,{task:'compact:window'});
  assert.equal(third.json.answer,'s3');
  assert.deepEqual(counts,{launches:1,prompts:3,stops:0});
  const calls = loadProvidersSafe().recentCalls;
  assert.deepEqual(calls.map(c=>c.task),['compact:window','chronicle:pack_l3']);
  for (const c of calls) {
    assert.ok(c.ms >= c.queueMs+c.setupMs+c.generationMs && c.setupMs>0 && c.generationMs>0);
    assert.equal(c.viaBroker,true);
    assert.doesNotMatch(JSON.stringify(c),/synthetic-/u);
  }
  assert.equal(getHotCliPoolStatus().workers.agy.queued,0);
});

test('generation timeout cancels and closes just its session, retaining the warm process', {timeout:5000}, async t => {
  const {counts,hold,trace} = await fixture(t);
  const failure = await callCliJson({runner:'agy',timeoutMs:120});
  assert.equal(failure.ok,false);
  assert.match(failure.reason,/RPC timeout on session\/prompt/);
  assert.ok(failure.generationMs >= 100);
  assert.deepEqual(trace.cancelled,[{id:undefined,sessionId:'s1'}]);
  assert.deepEqual(trace.closed,['s1']);
  assert.deepEqual(counts,{launches:1,prompts:1,stops:0});
  hold.resolve();
  const recovered = await callCliJson({runner:'agy'});
  assert.equal(recovered.ok,true);
  assert.equal(recovered.warm,true);
  assert.equal(recovered.json.answer,'s2');
  assert.deepEqual(trace.closed,['s1','s2']);
  assert.deepEqual(counts,{launches:1,prompts:2,stops:0});
});

test('cancelled broker requests do not spend a prompt and deadlines do not queue', {timeout:10000}, async t => {
  const {counts,hold,started,broker} = await fixture(t);
  const first = callCliJson({runner:'agy',useBroker:false});
  await started.promise;
  const controller = new AbortController();
  const response = await fetch('http://127.0.0.1:' + broker.port + '/invoke',{
    method:'POST',signal:controller.signal,headers:{authorization:'Bearer ' + broker.token},
    body:JSON.stringify({runner:'agy',timeoutMs:38000}),
  });
  assert.equal(response.ok,true);
  const radar = await callCliJson({runner:'agy',deadlineMs:Date.now()+2000});
  assert.match(radar.reason,/cli_busy/);
  controller.abort();
  await assert.rejects(response.json());
  await wait(40);
  hold.resolve();
  assert.equal((await first).ok,true);
  const next = await callCliJson({runner:'agy'});
  assert.equal(next.json.answer,'s2');
  assert.deepEqual(counts,{launches:1,prompts:2,stops:0});
});

test('an ambiguous broker disconnect never replays locally or through the provider cascade', async t => {
  const {counts,cfg} = await fixture(t);
  cfg.chronicle.routing.priority.push('cli:codex');
  let calls = 0;
  t.mock.method(globalThis,'fetch',async () => {
    calls++;
    throw new TypeError('connection lost',{cause:{code:'ECONNRESET'}});
  });
  const r = await callJsonLlm(cfg,'test','synthetic',38000,{task:'compact:window'});
  assert.equal(r.deliveryUnknown,true);
  assert.equal(r.reason,'cli_broker_disconnected');
  assert.equal(calls,1);
  assert.equal(counts.launches,0);
});

test('shutdown cannot revive a queued AGY process', {timeout:5000}, async t => {
  const {counts,started,hold} = await fixture(t);
  const first = callCliJson({runner:'agy',useBroker:false});
  await started.promise;
  const events = [];
  const second = callCliJson({runner:'agy',useBroker:false,onQueue:n=>events.push(n)});
  stopHotCliBroker();
  const results = await Promise.all([first,second]);
  assert.equal(results[0].ok,false);
  assert.match(results[1].reason,/cli_cancelled/);
  assert.deepEqual(events,[1]);
  assert.deepEqual(counts,{launches:1,prompts:1,stops:1});
  hold.resolve();
});

test('one radar deadline cannot cancel a shared cold handshake needed by another job', {timeout:5000}, async t => {
  const gate = Promise.withResolvers();
  const {hold,counts,trace} = await fixture(t,{external:false,parallel:true,initGate:gate.promise});
  const short = callCliJson({deadlineMs:Date.now()+100});
  const ordinary = callCliJson();
  const first = await short;
  assert.match(first.reason,/cli_timeout/);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:0});
  gate.resolve();
  hold.resolve();
  assert.equal((await ordinary).json.answer,'s1');
  assert.equal(trace.initialized,1);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:1});
});

test('one cold AGY process multiplexes four HTTP dialogues and routes reversed completions', {timeout:6000}, async t => {
  const {cfg,hold,counts,launches,pause,trace,memory} = await fixture(t,{parallel:true});
  const status = () => getHotCliPoolStatus().workers.agy;
  assert.ok(status().capacity >= 4);
  assert.equal(counts.launches,0);
  hold.resolve();
  const labels = ['synthetic-a','synthetic-b','synthetic-c','synthetic-d'];
  const gates = labels.map(pause);
  const calls = labels.map((label,i) => callJsonLlm(cfg,'test',label,38000,{
    task:i ? 'compact:window' : 'chronicle:pack_l3',
  }));
  const ids = await Promise.all(gates.map(g => g.entered.promise));
  assert.equal(new Set(ids).size,4);
  assert.equal(trace.initialized,1);
  assert.equal(launches.length,1);
  assert.equal(launches[0].profile,'crossmem-cli-worker');
  assert.equal(launches[0].args.includes('--process-per-session'),false);
  assert.ok(launches[0].windowsHide && !launches[0].shell);
  assert.equal(hasPendingCliWork(),true);
  assert.equal(status().slots.length,1);
  assert.equal(status().slots[0].phase,'generating');
  assert.equal(status().active,4);
  assert.equal(status().queued,0);
  for (let i = calls.length-1; i >= 0; i--) {
    gates[i].release.resolve();
    const result = await calls[i];
    assert.equal(result.viaBroker,true);
    assert.equal(result.workerSlot,1);
    assert.deepEqual(result.json,{answer:ids[i]});
    assert.equal(status().active,i);
  }
  assert.deepEqual(trace.closed,[...ids].reverse());
  assert.deepEqual(trace.cancelled,[]);
  assert.equal(hasPendingCliWork(),false,'idle workers alone cannot block shutdown');
  assert.deepEqual(loadProvidersSafe().recentCalls.map(c=>c.workerSlot),[1,1,1,1]);
  assert.equal(status().turnsServed,4);
  const next = await callCliJson({runner:'agy'});
  assert.equal(next.warm,true);
  assert.equal(next.json.answer,'s5');
  assert.equal(trace.initialized,1);
  assert.deepEqual(trace.closed,[...ids].reverse().concat('s5'));
  memory.freeMB = 4;
  relieveIdleCliWorkers();
  assert.equal(status().alive,false);
  assert.match((await callCliJson({runner:'agy'})).reason,/cli_low_memory/);
  assert.deepEqual(counts,{launches:1,stops:1,prompts:5});
});

test('memory pressure throttles new sessions without terminating ongoing dialogues', {timeout:5000}, async t => {
  const {started,hold,counts,pause,memory} = await fixture(t,{external:false,parallel:true});
  const first = callCliJson();
  await started.promise;
  const gate = pause('second');
  const second = callCliJson({userPrompt:'second'});
  await gate.entered.promise;
  memory.freeMB = 1200;
  relieveIdleCliWorkers();
  assert.equal(getHotCliPoolStatus().workers.agy.capacity,1);
  const events = [[],[]];
  const third = callCliJson({onQueue:n=>events[0].push(n)});
  const fourth = callCliJson({onQueue:n=>events[1].push(n)});
  assert.equal(getHotCliPoolStatus().workers.agy.active,2);
  assert.equal(getHotCliPoolStatus().workers.agy.queued,2);
  assert.match((await callCliJson({deadlineMs:Date.now()+1000})).reason,/cli_busy/);
  memory.freeMB = 8192;
  gate.release.resolve();
  const results = await Promise.all([second,third,fourth]);
  assert.deepEqual(results.map(r=>r.json.answer),['s2','s3','s4']);
  for (const history of events) {
    assert.ok(history[0] > 0);
    assert.equal(history.at(-1),0);
  }
  assert.deepEqual(counts,{launches:1,stops:0,prompts:4});
  hold.resolve();
  assert.equal((await first).json.answer,'s1');
});

test('session/new and session/prompt rejections are scoped and never resubmit work', {timeout:5000}, async t => {
  const {started,hold,counts,trace} = await fixture(t,{parallel:true,rejectNewAt:2});
  const first = callCliJson({userPrompt:'survives'});
  await started.promise;
  const rejected = await callCliJson({userPrompt:'reject-session'});
  assert.equal(rejected.ok,false);
  assert.match(rejected.reason,/Authentication required/);
  assert.equal(counts.prompts,1);
  const error = await callCliJson({userPrompt:'reject-prompt'});
  assert.equal(error.ok,false);
  assert.match(error.reason,/Prompt rejected/);
  assert.equal(error.deliveryUnknown,true);
  const next = await callCliJson({userPrompt:'next'});
  assert.equal(next.warm,true);
  assert.equal(next.json.answer,'s4');
  assert.deepEqual(trace.closed,['s3','s4']);
  hold.resolve();
  assert.equal((await first).json.answer,'s1');
  assert.deepEqual(trace.prompts.map(p=>p.label),['survives','reject-prompt','next']);
  assert.deepEqual(trace.closed,['s3','s4','s1']);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:3});
});

test('timed-out session and late chunks cannot stop or contaminate its live neighbour', {timeout:5000}, async t => {
  const {started,hold,counts,trace,pause} = await fixture(t,{parallel:true});
  const first = callCliJson({userPrompt:'survives'});
  await started.promise;
  const gate = pause('expires');
  const timeout = await callCliJson({userPrompt:'expires',timeoutMs:150});
  assert.equal(timeout.ok,false);
  assert.equal(timeout.deliveryUnknown,true);
  assert.deepEqual(trace.cancelled,[{id:undefined,sessionId:'s2'}]);
  assert.deepEqual(trace.closed,['s2']);
  assert.equal(getHotCliPoolStatus().workers.agy.active,1);
  gate.release.resolve();
  const next = await callCliJson({userPrompt:'next'});
  assert.deepEqual(next.json,{answer:'s3'});
  hold.resolve();
  assert.deepEqual((await first).json,{answer:'s1'});
  assert.deepEqual(trace.closed,['s2','s3','s1']);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:3});
});

test('aborting an in-flight HTTP invocation cancels only its dialogue', {timeout:5000}, async t => {
  const {started,hold,counts,trace,pause,broker} = await fixture(t,{parallel:true});
  const first = callCliJson({userPrompt:'survives'});
  await started.promise;
  const gate = pause('aborted');
  const controller = new AbortController();
  const response = await fetch('http://127.0.0.1:' + broker.port + '/invoke',{
    method:'POST', signal:controller.signal, headers:{authorization:'Bearer ' + broker.token},
    body:JSON.stringify({runner:'agy',userPrompt:'aborted',timeoutMs:38000}),
  });
  assert.equal(response.ok,true);
  assert.equal(await gate.entered.promise,'s2');
  assert.equal(getHotCliPoolStatus().workers.agy.active,2);
  controller.abort();
  await assert.rejects(response.json());
  await gate.closed.promise;
  assert.deepEqual(trace.cancelled,[{id:undefined,sessionId:'s2'}]);
  assert.deepEqual(trace.closed,['s2']);
  gate.release.resolve();
  const next = await callCliJson({userPrompt:'next'});
  assert.deepEqual(next.json,{answer:'s3'});
  assert.equal(next.warm,true);
  hold.resolve();
  assert.deepEqual((await first).json,{answer:'s1'});
  assert.deepEqual(trace.closed,['s2','s3','s1']);
  assert.deepEqual(counts,{launches:1,stops:0,prompts:3});
});

test('an inbound permission request sharing a prompt id cannot resolve the prompt', {timeout:5000}, async t => {
  const {started,hold,counts,trace} = await fixture(t,{parallel:true});
  const first = callCliJson();
  await started.promise;
  const other = await callCliJson({userPrompt:'permission'});
  assert.equal(other.json.answer,'s2');
  assert.equal(trace.replies.length,1);
  assert.equal(trace.replies[0].result.outcome.outcome,'cancelled');
  hold.resolve();
  assert.equal((await first).json.answer,'s1');
  assert.deepEqual(counts,{launches:1,stops:0,prompts:2});
});

for (const fault of ['duplicate-id','close-failed']) {
  test(fault + ' drains the shared process without killing siblings or replaying a prompt', {timeout:5000}, async t => {
    const duplicate = fault === 'duplicate-id';
    const {started,hold,counts,trace} = await fixture(t,{
      parallel:true, duplicateIdAt:duplicate ? 2 : 0, rejectClose:duplicate ? '' : 's2',
    });
    const first = callCliJson({userPrompt:'survives'});
    await started.promise;
    const second = await callCliJson({userPrompt:'fault'});
    if (duplicate) {
      assert.equal(second.ok,false);
      assert.match(second.reason,/unique sessionId/);
      assert.deepEqual(trace.closed,[],'the original session still belongs to the first caller');
    } else {
      assert.equal(second.json.answer,'s2');
      assert.deepEqual(trace.closed,['s2']);
    }
    assert.equal(counts.stops,0);
    const waiting = [];
    const next = callCliJson({userPrompt:'next',useBroker:false,onQueue:n=>waiting.push(n)});
    assert.deepEqual(waiting,[1]);
    hold.resolve();
    assert.equal((await first).json.answer,'s1');
    const recovered = await next;
    assert.equal(recovered.ok,true);
    assert.equal(recovered.warm,false);
    assert.deepEqual(waiting,[1,0]);
    assert.deepEqual(trace.prompts.map(p=>p.label),duplicate ? ['survives','next'] : ['survives','fault','next']);
    assert.deepEqual(counts,{launches:2,stops:1,prompts:duplicate ? 2 : 3});
  });
}

test('keepWarm false leaves another active dialogue alone and stops the last idle worker', {timeout:5000}, async t => {
  const {started,hold,counts} = await fixture(t,{parallel:true});
  const first = callCliJson();
  await started.promise;
  const second = await callCliJson({keepWarm:false});
  assert.equal(second.viaBroker,true);
  assert.equal(second.workerSlot,1);
  assert.deepEqual(getHotCliPoolStatus().workers.agy.slots.map(s=>s.alive),[true]);
  assert.equal(counts.stops,0);
  hold.resolve();
  assert.equal((await first).json.answer,'s1');
  const last = await callCliJson({keepWarm:false});
  assert.equal(last.ok,true);
  assert.equal(getHotCliPoolStatus().workers.agy.alive,false);
  assert.equal(counts.launches,counts.stops);
  assert.equal(counts.prompts,3);
});

test('an unavailable shared broker never starts a competing local AGY worker or cascades', async t => {
  const {counts,cfg} = await fixture(t,{parallel:true});
  cfg.chronicle.routing.priority.push('cli:codex');
  let calls = 0;
  t.mock.method(globalThis,'fetch',async () => {
    calls++;
    throw new TypeError('broker stopped',{cause:{code:'ECONNREFUSED'}});
  });
  const r = await callJsonLlm(cfg,'test','synthetic',38000,{task:'compact:window'});
  assert.equal(r.reason,'cli_broker_unavailable');
  assert.equal(calls,1);
  assert.equal(counts.launches,0);
});

for (const runner of ['agy', 'codex']) {
  test(runner + ' activity watchdog keeps live streaming alive past idle timeout while enforcing hard cap, deadlineMs, and output cap', { timeout: 8000 }, async t => {
    const { hold, counts, trace } = await fixture(t, { parallel: true });
    hold.resolve();

    // 1) Streaming updates every 65ms (~325ms total) survive a 140ms idle budget!
    const live = await callCliJson({ runner, userPrompt: 'slow-stream', timeoutMs: 140 });
    assert.equal(live.ok, true);
    assert.equal(live.viaBroker, true);
    assert.ok(live.generationMs >= 260, `expected generationMs >= 260, got ${live.generationMs}`);
    assert.match(live.json.answer, /^[st]1$/);

    // 2) Explicit radar deadlineMs is NEVER extended even when chunks arrive every 35ms
    const radar = await callCliJson({ runner, userPrompt: 'endless-stream', timeoutMs: 1000, deadlineMs: Date.now() + 180 });
    assert.equal(radar.ok, false);
    assert.match(radar.reason, /(?:cli_timeout|RPC timeout|turn\/completed timeout)/);

    // 3) Endless stream without deadlineMs is still bounded by the hard safety ceiling (4x idle budget)
    const hardCapped = await callCliJson({ runner, userPrompt: 'endless-stream', timeoutMs: 110 });
    assert.equal(hardCapped.ok, false);
    assert.match(hardCapped.reason, /(?:RPC timeout|turn\/completed timeout)/);
    assert.ok(hardCapped.generationMs >= 380, `expected hardCapMs >= 380ms, got ${hardCapped.generationMs}`);

    // 4) Live zombie exceeding 512 KB output cap is aborted cleanly without killing the warm worker
    const zombie = await callCliJson({ runner, userPrompt: 'zombie-stream', timeoutMs: 2000 });
    assert.equal(zombie.ok, false);
    assert.match(zombie.reason, /output limit exceeded/);
    assert.ok(trace.cancelled.length >= 3);

    // 5) Warm worker recovers cleanly for the next normal call
    const recovered = await callCliJson({ runner, userPrompt: 'after-guards' });
    assert.equal(recovered.ok, true);
    assert.equal(recovered.warm, true);
    assert.equal(counts.launches, 1);
    assert.equal(counts.stops, 0);
  });
}
