// Explicit live acceptance test, independent of user chat history and configured MCP servers.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { freemem, tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
if (!process.argv.includes('--live')) {
  console.log('Use --live to create a synthetic AGY conversation and spend model quota.');
  process.exit(0);
}
assert.ok(freemem() > 3 * 1024 ** 3, 'Not enough free RAM');
const cwd = mkdtempSync(join(tmpdir(), 'cm-agy-native-'));
Object.assign(process.env, { CROSSMEM_HOME:cwd, CROSSMEM_NO_DAEMON:'1', CROSSMEM_NO_AUTO_SYNC:'1', AGY_CLI_DISABLE_AUTO_UPDATE:'true' });
const { openDatabase } = await import('../src/db.js');
const { DEFAULT_CONFIG } = await import('../src/config.js');
const { extractSmartCompactPlan } = await import('../src/compact.js');
const { stopHotCliBroker } = await import('../src/cli_pool.js');
const db = openDatabase(':memory:');
const model = 'gemini-4-hydrogen-low';
const child = spawn(process.env.AGY_BIN || (process.platform==='win32' ? 'agy.exe' : 'agy'),
  ['acp','--stdio','--app-data-dir','crossmem-cli-worker','--disable-telemetry','--include-default-customizations=false'],
  { cwd,windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,CROSSMEM_INTERNAL_CALL:'1',CROSSMEM_CLI_CHILD:'1',VITC_INTERNAL_CLI_CALL:'1'} });
let serial=0, sessionId, answerText='', compactSupported=false, used;
const pending=new Map();
const fail=err=>{for(const job of [...pending.values()]) job.finish(err);};
child.once('error',fail);
child.once('exit',()=>fail(Error('AGY closed')));
child.stdin.on('error',fail);
const lines=createInterface({input:child.stdout});
lines.on('line',line=>{
  let data;
  try { data=JSON.parse(line); } catch { return; }
  if (data.method && data.id != null) {
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:data.id,error:{code:-32601,message:'No client actions'}})+'\n');
    return;
  }
  if (data.id!=null) {
    pending.get(data.id)?.finish(data.error ? Error('ACP error '+data.error.code) : null,data.result);
    return;
  }
  if (data.method !== 'session/update' || (sessionId && data.params?.sessionId !== sessionId)) return;
  const u=data.params.update||data.params;
  if (u.sessionUpdate==='available_commands_update') compactSupported=u.availableCommands.some(c=>c.name==='compact');
  if (u.sessionUpdate==='agent_message_chunk') answerText+=u.content?.text||'';
  if (u.sessionUpdate==='usage_update') used=u.used;
});
function rpc(method,params) {
  return new Promise((resolve,reject)=>{
    const id=++serial;
    const timer=setTimeout(()=>finish(Error(method+' timeout')),90000);
    function finish(err,result) {clearTimeout(timer);pending.delete(id);if(err)reject(err);else resolve(result);}
    pending.set(id,{finish});
    child.stdin.write(JSON.stringify({id,jsonrpc:'2.0',method,params})+'\n');
  });
}
async function run(text) {
  answerText='';
  const r=await rpc('session/prompt',{sessionId,model,effort:'low',prompt:[{type:'text',text}]});
  assert.equal(r.stopReason,'end_turn');
  return answerText;
}
try {
  await rpc('initialize',{protocolVersion:1,clientCapabilities:{}});
  ({sessionId}=await rpc('session/new',{cwd,mcpServers:[]}));
  assert.match(sessionId,/^[\da-f]{8}-[\da-f-]{27}$/i);
  await rpc('session/set_model',{sessionId,modelId:model});
  for(let n=0;n<20 && !compactSupported;n++) await delay(100);
  assert.ok(compactSupported,'The CLI does not advertise compact');
  const key = 'CANARY-' + randomBytes(5).toString('hex');
  const prompt = '[CROSSMEM_INTERNAL] No tools. Fictional order. Permanent dispatch key is ' + key +
    '. Production is NOT approved. Retain packing slips for 23 days. Here are irrelevant synthetic log samples:\n' +
    Array.from({length:100},(_,i)=>'Simulated event '+i+': status ok, no order change.').join('\n') + '\nReply only ACK.';
  const initial = await run(prompt);
  const sessionUid = 'agy:' + sessionId;
  db.prepare("INSERT INTO projects(project_key,label,updated_at) VALUES('demo','Demo',datetime('now'))").run();
  db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,'agy',?,'demo','sample://demo',2)").run(sessionUid,sessionId);
  const insert=db.prepare("INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,?,?,?)");
  insert.run(sessionUid,0,'user',prompt);
  insert.run(sessionUid,1,'assistant',initial);
  const cfg=structuredClone(DEFAULT_CONFIG);
  Object.assign(cfg.chronicle,{provider:'cli:agy',recordEnabled:true,routing:{enabled:true,cliModels:{agy:model},byTask:{compact:'cli:agy'}}});
  const plan=await extractSmartCompactPlan(db,cfg,{sessionUid,hostSource:'agy',lang:'en',useCache:false,allowFallback:false,providersOverride:{},autoDescribeMedia:false});
  assert.ok(plan.usedLlm && plan.compactPrompt, String(plan.providerError||plan.error||'Empty compact plan'));
  console.log('Plan',plan.modelUsed,plan.theses.length,plan.compactPrompt.length);
  const before=used;
  await run('/compact '+plan.compactPrompt.replace(/^\/compact\s*/, ''));
  // A conversational reply is not a receipt. Read only the new synthetic session.
  const file=join(homedir(),'.gemini','crossmem-cli-worker','brain',sessionId,'.system_generated','logs','transcript_full.jsonl');
  let confirmed=false;
  for(let n=0;n<40 && !confirmed;n++) {
    await delay(250);
    try {
      const rows=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
      const command=rows.findIndex(r=>r.type==='USER_INPUT' && r.content?.includes('/compact '));
      confirmed=command>0 && rows.slice(command+1).some(r=>r.type==='CHECKPOINT' && r.status==='DONE' && r.content?.includes(key));
    } catch (e) { if(e.code!=='ENOENT' && !(e instanceof SyntaxError)) throw e; }
  }
  assert.ok(confirmed,'No completed native checkpoint with the synthetic key');
  console.log('CHECKPOINT DONE', {before,after:used,freed:before-used});
  const answer=await run('[CROSSMEM_INTERNAL] No tools. Give only JSON with the permanent key, retention in days and production approval as boolean: {"key":"...","days":0,"approved":true}.');
  const parsed=JSON.parse(answer.match(/\{[^{}]*\}/)?.[0]||'{}');
  assert.deepEqual(parsed,{key,days:23,approved:false});
  console.log('Independent follow-up: 3/3');
} finally {
  if (sessionId && child.exitCode===null) child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'session/cancel',params:{sessionId}})+'\n');
  child.stdin.end();
  lines.close();
  if (child.exitCode===null) {
    const closed=new Promise(resolve=>child.once('close',resolve));
    child.kill();
    await Promise.race([closed,delay(2500,undefined,{ref:false})]);
  }
  db.close();
  stopHotCliBroker();
  await rm(cwd,{recursive:true,force:true,maxRetries:8}).catch(e=>console.warn('Temporary sandbox cleanup:',e.code));
}
