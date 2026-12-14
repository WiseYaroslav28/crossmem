import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { listChronicleCardsByPlanes } from '../src/chronicle.js';

test('real Codex Stop child reads completed transcript and commits only once against a loopback model', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-stop-'));
  const home = path.join(tmp,'cm'), codex = path.join(tmp,'codex');
  fs.mkdirSync(home);
  fs.mkdirSync(path.join(codex,'sessions'), { recursive: true });
  const reactions = [];
  const server = http.createServer(async (req, res) => {
    let data = '';
    for await (const part of req) data += part;
    const [{content: system},{content: prompt}] = JSON.parse(data).messages;
    reactions.push(prompt);
    const payload = system.includes('Phase-1')
      ? { meaningful: true, thematic_blocks: [{ topic_key: 'export', fragment: 'Export approved.',
        source_messages: [{ index: 2, quote: 'Export confirmed for Alpha' }] }] }
      : { title: 'Alpha export', layer2_summary: 'Alpha export approved.', fact_operations: [{ op: 'ADD', text: 'Export confirmed for Alpha' }] };
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(payload)}}]}));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const db = openDatabase(path.join(home,'memory.db'));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    db.close();
    // On Windows the detached process may still own its cwd after the queue commits.
    await fs.promises.rm(tmp, { force:true, recursive:true, maxRetries:14, retryDelay:100 });
  });
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.profiles = {};
  cfg.enabledSources = ['codex'];
  cfg.strictWorkspace = false;
  Object.assign(cfg.chronicle, { provider:'openrouter', recordEnabled:true, realtimeStopHook:true, decisionGate:false,
    autoEnrichMedia:false, twoPhase:true, routing:{ enabled:false } });
  fs.writeFileSync(path.join(home,'config.json'),JSON.stringify(cfg));
  fs.writeFileSync(path.join(home,'providers.json'),JSON.stringify({openrouterApiKey:'test-only',
    openrouterBaseUrl:'http://127.0.0.1:' + server.address().port}));
  const id='01987654-1234-7123-8123-000000111222', uid='codex:'+id;
  const turn_id='turn-finish';
  const msg=(role,text,phase)=>({type:'response_item',payload:{type:'message',role,phase,content:[{type:'input_text',text}]}});
  const rows=[
    {type:'session_meta',payload:{id,cwd:tmp}},
    {type:'event_msg',payload:{type:'task_started',turn_id}},
    msg('user','What about Alpha exports?'),
    msg('assistant','Please wait for analysis','commentary'),
    msg('assistant','Export confirmed for Alpha','final_answer'),
    {type:'event_msg',payload:{type:'task_complete',turn_id}},
  ];
  fs.writeFileSync(path.join(codex,'sessions','rollout-2026-'+id+'.jsonl'),rows.map(r=>JSON.stringify({...r,timestamp:new Date().toISOString()})).join('\n')+'\n');
  const env={HOME:tmp,USERPROFILE:tmp,LOCALAPPDATA:tmp,PUBLIC:tmp,APPDATA:tmp,CODEX_HOME:codex,CROSSMEM_HOME:home,
    CROSSMEM_NO_AUTO_SYNC:'1',CROSSMEM_SKIP_SEMANTIC_RADAR:'1',TEMP:tmp,TMP:tmp};
  for (const key of ['SystemRoot','ComSpec','WINDIR','SYSTEMROOT']) if(process.env[key]) env[key]=process.env[key];
  const bin=fileURLToPath(new URL('../bin/crossmem.js',import.meta.url));
  const hook = extra => JSON.parse(execFileSync(process.execPath,['--no-warnings',bin,'hook','--event','Stop','--source','codex'],{
    env, cwd:tmp, windowsHide:true,timeout:15000, encoding:'utf8',
    input:JSON.stringify({session_id:id,turn_id,cwd:tmp,...extra}),
  }));
  const count = table => db.prepare('SELECT count(*) AS n FROM ' + table).get().n;
  assert.deepEqual(hook({fullyIdle:false}),{});
  assert.equal(count('chronicle_stop_queue'),0);
  const flush = async () => {
    assert.deepEqual(hook({}),{});
    const start=Date.now();
    while(Date.now()-start<16000 && count('chronicle_stop_queue')) await delay(80);
    assert.equal(count('chronicle_stop_queue'),0);
  };
  await flush();
  const session = db.prepare('SELECT project_key FROM sessions WHERE session_uid=?').get(uid);
  assert.ok(session);
  const opts={projectKey:session.project_key,sessionUid:uid,hostSource:'codex',cfg,viewScope:'all'};
  const receipt=listChronicleCardsByPlanes(db,opts).lastProcessing;
  assert.equal(receipt?.status,'ok');
  assert.equal(receipt.created,1);
  const page=listChronicleCardsByPlanes(db,{...opts,cardId:receipt.changes[0].topicId,sourceAnchorIndex:0});
  assert.equal(page.sourceExcerpt.messages.at(-1).text,'Export confirmed for Alpha');
  assert.match(reactions[0],/USER:[\s\S]*PROGRESS:[\s\S]*FINAL ANSWER:/);
  await flush();
  assert.equal(reactions.length,2);
  assert.equal(count('chronicle_jobs'),1);
  assert.equal(count('chronicle_topics'),1);
});
