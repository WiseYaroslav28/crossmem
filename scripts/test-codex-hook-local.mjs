// Real Codex CLI, disposable CODEX_HOME, artificial project and local Responses endpoint.
// No access to the user's hook approvals. This process never edits their configuration.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const exe = process.env.CODEX_EXE || (process.platform === 'win32'
  ? path.join(process.env.APPDATA,'npm','node_modules','@openai','codex','node_modules',
    '@openai','codex-win32-x64','vendor','x86_64-pc-windows-msvc','bin','codex.exe')
  : 'codex');
const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'cm-codex-')));
const home = path.join(root,'codex'), cm = path.join(root,'cm'), cwd = path.join(root,'orchid');
for (const p of [home, cm, cwd]) fs.mkdirSync(p);
const env = {};
for (const k of ['WINDIR','SystemRoot','ComSpec','PATH','PATHEXT','ProgramFiles','OS','SystemDrive','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS']) if (process.env[k]) env[k]=process.env[k];
Object.assign(env, {TEMP:root,TMP:root,CODEX_HOME:home,CROSSMEM_HOME:cm,HOME:root,USERPROFILE:root,LOCALAPPDATA:root,APPDATA:root,XDG_CONFIG_HOME:root,
  HTTP_PROXY:'http://127.0.0.1:1',HTTPS_PROXY:'http://127.0.0.1:1',ALL_PROXY:'http://127.0.0.1:1',NO_PROXY:'localhost,127.0.0.1',
  CROSSMEM_SKIP_SEMANTIC_RADAR:'1',CROSSMEM_NO_AUTO_SYNC:'1'});
Object.assign(process.env, env);
const opts = {env, windowsHide:true, cwd};
async function hookList() {
  const child=spawn(exe,['app-server'],opts);
  // Keep the two probes serial even when the first app-server takes time to
  // release its SQLite handles or emits an error during the handshake.
  const closed = new Promise(resolve => child.once('close', resolve));
  let error;
  child.once('error', err => { error = err; });
  child.stdin.on('error', err => { error ||= err; });
  const timer=setTimeout(()=>child.kill('SIGKILL'),16000);
  child.stderr.resume();
  const send=(method,id,params={})=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
  try {
    send('initialize',1,{clientInfo:{name:'local_test',version:'1.0.0'},capabilities:{experimentalApi:true}});
    for await (const line of readline.createInterface({input:child.stdout})) {
      const msg=JSON.parse(line);
      if(msg.id===1) { send('initialized'); send('hooks/list',2); }
      if(msg.id===2) return msg.result.data[0].hooks;
    }
    throw error || Error('Missing hooks/list');
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    const stop = setTimeout(() => child.kill('SIGKILL'), 1500);
    try { await closed; } finally { clearTimeout(stop); }
  }
}
const prompt='Обсудим Orchid 🧪 '+randomUUID();
const marker='Orchid relay uses port 4317, approval code LANTERN. Контрольная фраза '+randomUUID();
const secret='hidden-'+randomUUID();
let report;
const server=http.createServer(async (req,res) => {
  req.setEncoding('utf8');
  let raw='';
  for await(const part of req) raw+=part;
  if(!req.url.endsWith('/responses')) {
    res.writeHead(200,{'Content-Type':'application/json'}); res.end('{"data":[]}'); return;
  }
  const json=JSON.parse(raw);
  const sent=Object.values(JSON.parse(fs.readFileSync(report,'utf8')))[0].rendered;
  const texts=json.input.filter(i=>i.role==='developer').flatMap(i=>i.content.map(x=>x.text));
  const state={exact:!!sent && texts.includes(sent),prompt:raw.includes(prompt),delivered:raw.includes(marker),leaked:raw.includes(secret)};
  if (!state.delivered) console.log({size:Buffer.byteLength(sent), relevant:sent.split('\n').filter(t=>t.includes('Orchid')).map(t=>t.slice(0,135)), head:sent.slice(280,510)});
  console.log(state);
  passed = !!(state.exact && state.prompt && state.delivered && !state.leaked);
  res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'close'});
  const send=(type,delta)=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...delta})+'\n\n');
  const item={type:'message',id:'msg_orchid',role:'assistant',status:'completed',content:[{type:'output_text',text:'ok'}]};
  send('response.created',{response:{id:'resp_orchid',status:'in_progress'}});
  send('response.output_item.done',{output_index:0,item});
  send('response.completed',{response:{id:'resp_orchid',status:'completed',output:[item]}});
  res.end();
});
let passed=false;
try {
  const {DEFAULT_CONFIG,getPaths,saveConfig}=await import('../src/config.js');
  const {openDatabase,upsertProject}=await import('../src/db.js');
  const {resolveProjectKey}=await import('../src/project_key.js');
  const {saveChronicleCard}=await import('../src/chronicle.js');
  const {configureCodexHooks}=await import('../src/setup.js');
  const cfg={...DEFAULT_CONFIG,profiles:{},chronicle:{...DEFAULT_CONFIG.chronicle,injectMode:'every_turn',provider:'off',recordEnabled:false}};
  assert.ok(getPaths().dbPath.startsWith(cm+path.sep));
  saveConfig(cfg);
  report=path.join(getPaths().locksDir,'hook-last-context.json');
  const db=openDatabase(getPaths().dbPath);
  const projectKey=upsertProject(db,resolveProjectKey(cwd,{skipGit:true}),cfg);
  for(const [fullText, scopeSessionUid] of [[marker,''],[secret,'codex:neighbor']]) {
    const r=saveChronicleCard(db,cfg,{projectKey,source:'agy',kind:'decision',title:'Orchid',actor:'user',pinned:true,fullText,scopeSessionUid,skipAutoMirror:true});
    assert.ok(r.ok,r.error);
  }
  for(let i=0;i<96;i++) saveChronicleCard(db,cfg,{actor:'user',projectKey,source:'codex',title:'Пример 🧪 '+i+' '+ 'план '.repeat(10),state:'deferred_backlog',fullText:'A long note '+i,skipAutoMirror:true});
  db.close();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const hooksPath=path.join(home,'hooks.json');
  const binScript=fileURLToPath(new URL('../bin/crossmem.js',import.meta.url));
  const saved=configureCodexHooks('every_turn',{hooksPath,binScript,createIfMissing:true});
  assert.ok(saved.ok,saved.error);
  const submit=JSON.parse(fs.readFileSync(hooksPath)).hooks.UserPromptSubmit;
  fs.writeFileSync(hooksPath,JSON.stringify({hooks:{UserPromptSubmit:submit}}));
  const config=path.join(home,'config.toml');
  fs.writeFileSync(config,`model="gpt-5"
model_provider="probe"
check_for_update_on_startup=false
[model_providers.probe]
name="probe"
base_url="http://127.0.0.1:${server.address().port}/v1"
wire_api="responses"
request_max_retries=0
stream_max_retries=0
[analytics]
enabled=false
[feedback]
enabled=false
[features]
hooks=true
[projects.'${cwd}']
trust_level="trusted"
`);
  const ours=h=>h.sourcePath && fs.existsSync(h.sourcePath) &&
    fs.realpathSync.native(h.sourcePath)===fs.realpathSync.native(hooksPath) && h.command===submit[0].hooks[0].command;
  const local=(await hookList()).filter(ours);
  assert.equal(local.length,1);
  assert.ok(local[0].currentHash);
  fs.appendFileSync(config,'\n[hooks.state.'+JSON.stringify(local[0].key)+']\ntrusted_hash='+JSON.stringify(local[0].currentHash)+'\n');
  assert.ok((await hookList()).some(h=>ours(h) && h.trustStatus==='trusted' && h.enabled));
  const code=await new Promise((resolve,reject)=>{
    const child=spawn(exe,['exec','--skip-git-repo-check','--sandbox','read-only','--json',prompt],{...opts,timeout:30000});
    child.stdin.end(); child.stderr.resume(); child.stdout.resume();
    child.on('error',reject); child.on('close',resolve);
  });
  assert.equal(code,0);
  assert.ok(passed);
} finally {
  server.closeAllConnections();
  server.close();
  await fs.promises.rm(root,{recursive:true,force:true,maxRetries:12});
}
