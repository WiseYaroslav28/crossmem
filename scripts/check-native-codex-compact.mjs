#!/usr/bin/env node
// Opt-in: exercise Codex's native compact RPC on a single synthetic ephemeral
// thread. --local uses a local Responses stub. --live uses the signed-in CLI
// with a temporary project; it can consume subscription quota.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { codexWorkerOverrides, verifyCodexWorkerConfig } from '../src/cli_pool.js';

const live = process.argv[2] === '--live';
if (process.argv.length !== 3 || (!live && process.argv[2] !== '--local')) {
  console.log('Usage: node scripts/check-native-codex-compact.mjs --local | --live (uses Codex quota)');
  process.exit(0);
}
if (os.freemem() < 3 * 1024 ** 3) throw Error('Insufficient memory for an isolated Codex process');
const exe = process.env.CODEX_EXE || (process.platform === 'win32'
  ? path.join(process.env.APPDATA,'npm','node_modules','@openai','codex','node_modules',
    '@openai','codex-win32-x64','vendor','x86_64-pc-windows-msvc','bin','codex.exe')
  : 'codex');
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'cm-native-codex-')));
const cwd = path.join(root,'orchid');
const home = path.join(root,'profile');
const cm = path.join(root,'cm');
for (const dir of [cwd, home, cm]) fs.mkdirSync(dir);
const env = {};
for (const k of ['WINDIR','SystemRoot','ComSpec','PATH','PATHEXT','ProgramFiles','OS','SystemDrive','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS']) {
  if (process.env[k]) env[k] = process.env[k];
}
Object.assign(env, {TEMP:root, TMP:root, HOME:root, USERPROFILE:root, LOCALAPPDATA:root, APPDATA:root,
  XDG_CONFIG_HOME:root, CODEX_HOME:home, CROSSMEM_HOME:cm, CROSSMEM_INTERNAL_CALL:'1',
  CROSSMEM_NO_AUTO_SYNC:'1', CROSSMEM_NO_DAEMON:'1', CROSSMEM_CLI_CHILD:'1'});
const marker = 'ORCHID-' + randomBytes(6).toString('hex');
const question = 'What was the exact verification label? Reply with only the label. No tools.';
const state = { mode:live?'live':'local', started:false, acknowledged:false, compacted:false, completed:false, recalled:false };
let localCalls = 0;
const server = http.createServer(async(req,res)=>{
  if (!req.url.endsWith('/responses')) {
    res.writeHead(200,{'content-type':'application/json'}); res.end('{"data":[]}'); return;
  }
  let raw = '';
  for await (const c of req) raw+=c;
  const hasMarker = raw.includes(marker);
  const answer = raw.includes(question);
  localCalls++;
  if (localCalls>2 || !hasMarker) {
    res.writeHead(400); res.end(); return;
  }
  const item = {type:'message',id:'msg_ema_'+localCalls,role:'assistant',status:'completed',
    content:[{type:'output_text',text:answer ? marker : 'Retain the verification label ' + marker}]};
  res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'close'});
  const send=(type,delta)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...delta})+'\n\n');
  send('response.created',{response:{id:'resp_'+localCalls,status:'in_progress'}});
  send('response.output_item.done',{output_index:0,item});
  send('response.completed',{response:{id:'resp_'+localCalls,status:'completed',output:[item]}});
  res.end();
});
let child, closed, timer;
let threadId, compactTurn, answerTurn;
let phase = 'init';
let answer = '';
const send = (method,params,id)=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id})+'\n');
const checkCompact = () => {
  if (phase==='compact' && state.acknowledged && state.compacted && state.completed) {
    phase='answer';
    send('turn/start',{threadId,cwd,input:[{type:'text',text:question,text_elements:[]}]},5);
  }
};
try {
  const args=['app-server','--stdio'];
  if (!live) {
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
    const block='http://127.0.0.1:1';
    Object.assign(env,{HTTP_PROXY:block,HTTPS_PROXY:block,ALL_PROXY:block,NO_PROXY:'localhost,127.0.0.1'});
    fs.writeFileSync(path.join(home,'config.toml'),[
      'model="gpt-5"','model_provider="probe"','[model_providers.probe]','name="probe"',
      'base_url="http://127.0.0.1:'+server.address().port+'/v1"','wire_api="responses"',
      'request_max_retries=0','stream_max_retries=0','[analytics]','enabled=false',
      '[mcp_servers.test_stub]','command="synthetic-only"',
    ].join('\n')+'\n');
  } else {
    // Let Codex handle its native sign-in. Preserve the associated sqlite_home
    // to avoid triggering a full historical reindex on a fresh database.
    env.CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(),'.codex');
  }
  args.push(...codexWorkerOverrides(env.CODEX_HOME),'-c','log_dir='+JSON.stringify(home));
  child = spawn(exe,args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
  closed = once(child,'close').catch(()=>{});
  child.stdin.on('error',()=>{});
  child.stderr.resume();
  timer = setTimeout(()=>child.kill(),live ? 120000 : 40000);
  send('initialize',{clientInfo:{name:'crossmem_probe',version:'1.0.0'},capabilities:{experimentalApi:true}},1);
  for await (const line of readline.createInterface({input:child.stdout})) {
    const msg = JSON.parse(line);
    if (msg.method && msg.id!=null) {
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:msg.id,error:{code:-32601,message:'No client tools'}})+'\n');
      continue;
    }
    if (msg.error) throw Error('RPC '+msg.id+' failed ('+msg.error.code+')');
    if (msg.id===1){
      send('initialized');
      send('config/read',{cwd,includeLayers:false},7);
    } else if (msg.id===7) {
      verifyCodexWorkerConfig(msg.result?.config);
      send('thread/start',{cwd,ephemeral:true,approvalPolicy:'never',sandbox:'read-only',
        baseInstructions:'Synthetic verification task. Only answer the exact question. Do not use any tools.',
        developerInstructions:'Never inspect files. Preserve exact identifiers.'},2);
    } else if (msg.id===2) {
      threadId=msg.result?.thread?.id;
      if (!threadId || !msg.result?.thread?.ephemeral) throw Error('Ephemeral thread required');
      phase='inject';
      send('thread/inject_items',{threadId,items:[
        {type:'message',role:'user',content:[{type:'input_text',text:'Fictional project. Remember the verification label '+marker+' verbatim. It will be needed in the next answer.'}]},
        {type:'message',role:'assistant',content:[{type:'output_text',text:'I will retain the exact verification label for this test.'}]},
      ]},3);
    } else if (msg.id===3) {
      phase='compact';
      send('thread/compact/start',{threadId},4);
    } else if (msg.id===4) {
      state.acknowledged=true;
      checkCompact();
    } else if (msg.id===5) {
      answerTurn=msg.result?.turn?.id;
    }
    const p=msg.params;
    if (!threadId || p?.threadId!==threadId) continue;
    const turnId=p.turnId||p.turn?.id;
    if (msg.method==='error' && !p.willRetry) throw Error('Codex error in '+phase);
    if (!turnId) continue;
    if (phase==='compact') {
      if (msg.method==='turn/started') {state.started=true;compactTurn=turnId;}
      if (turnId!==compactTurn) continue;
      if (msg.method==='item/completed' && p.item?.type==='contextCompaction') state.compacted=true;
      if (msg.method==='turn/completed') {
        if (p.turn.status!=='completed') throw Error('Compaction did not complete');
        state.completed=true;
      }
      checkCompact();
    } else if (phase==='answer' && turnId!==compactTurn) {
      if (msg.method==='turn/started') answerTurn=turnId;
      if (turnId!==answerTurn) continue;
      if (msg.method==='item/agentMessage/delta') answer+=p.delta;
      if (msg.method==='item/completed' && p.item?.type==='agentMessage') answer=p.item.text;
      if (msg.method==='turn/completed') {
        state.recalled=p.turn.status==='completed' && answer.trim()===marker;
        send('thread/unsubscribe',{threadId},6);
        break;
      }
    }
  }
  if (!state.recalled || (!live && localCalls!==2)) throw Error('Verification failed at '+phase);
} catch (err) {
  state.error=err instanceof SyntaxError ? 'Invalid JSON-RPC message' : String(err.message).slice(0,120);
  process.exitCode=1;
} finally {
  clearTimeout(timer);
  if (child) {
    child.stdin.end();
    const kill = setTimeout(()=>child.kill(),2500);
    await closed;
    clearTimeout(kill);
  }
  server.closeAllConnections();
  server.close();
  console.log(JSON.stringify({...state,...(!live?{localCalls}:{})}));
  await fs.promises.rm(root,{recursive:true,force:true,maxRetries:8});
}

