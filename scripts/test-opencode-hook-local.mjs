// Run with the packaged OpenCode Desktop CLI or OPENCODE_EXE set to the CLI.
// No dependency downloads, actual profile, cloud credentials or model service.
// --compact exercises the OpenCode v2 server and verifies the next model input.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const cli = process.env.OPENCODE_EXE || (process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA, 'Programs', 'ai.opencode.desktop', 'resources', 'opencode-cli.exe')
  : 'opencode');
const tmp = fs.realpathSync.native(os.tmpdir());
const root = fs.mkdtempSync(path.join(tmp, 'cm-oc-'));
const work = path.join(root, '.acceptance', 'orchid');
const conf = path.join(root, '.config', 'opencode');
const cm = path.join(root, '.crossmem');
const log = path.join(root, 'events.log');
const env = {};
for (const k of ['SystemRoot','WINDIR','ComSpec','PATH','PATHEXT','PROCESSOR_ARCHITECTURE']) {
  if (process.env[k]) env[k] = process.env[k];
}
const blocked = 'http://127.0.0.1:9';
Object.assign(env, {
  HOME: root, USERPROFILE: root, PUBLIC: root, LOCALAPPDATA: path.join(root, 'Local'),
  APPDATA: path.join(root, 'Roaming'), TMP: root, TEMP: root, TMPDIR: root,
  XDG_CONFIG_HOME: path.dirname(conf), XDG_DATA_HOME: path.join(root, 'data'),
  XDG_CACHE_HOME: path.join(root, 'cache'), XDG_STATE_HOME: path.join(root, 'state'),
  OPENCODE_CONFIG_DIR: conf, OPENCODE_CONFIG: path.join(conf, 'opencode.json'),
  OPENCODE_DISABLE_DEFAULT_PLUGINS: '1', OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: '1', OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  OPENCODE_DISABLE_MODELS_FETCH: '1', OPENCODE_DISABLE_CLAUDE_CODE: '1',
  OPENCODE_DISABLE_CLAUDE_CODE_SKILLS: '1', OPENCODE_DISABLE_SHARE: '1',
  OPENCODE_DISABLE_PROJECT_CONFIG: '1', OPENCODE_DISABLE_PLUGIN_INSTALL: '1',
  NO_PROXY: '127.0.0.1,localhost', HTTP_PROXY: blocked, HTTPS_PROXY: blocked,
  ALL_PROXY: blocked, BUN_CONFIG_REGISTRY: blocked, npm_config_registry: blocked,
  OTEL_SDK_DISABLED: 'true', DO_NOT_TRACK: '1', CI: '1', NO_COLOR: '1',
  CROSSMEM_HOME: cm, CROSSMEM_NO_CHANNEL_PING: '1', CROSSMEM_NO_AUTO_SYNC: '1',
  CROSSMEM_SKIP_SEMANTIC_RADAR: '1',
});
const fact = 'Orchid relay uses port 4317, approval code LANTERN';
const secret = 'Other session ' + randomUUID();
const question = 'For our Orchid relay, which port and approval code were recorded?';
const reply = 'Orchid relay verified locally.';
const native = process.argv.includes('--compact');
const approval = 'Reviewed handoff ' + randomUUID();
const followup = 'Resume the reviewed handoff.';
const packets = [];
const requests = [];
const server = http.createServer(async (req, res) => {
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) raw += chunk;
  let data;
  try { data = JSON.parse(raw); } catch { res.writeHead(400).end(); return; }
  const messages = JSON.stringify(data.messages || []);
  const checkpoint = messages.includes('<crossmem_checkpoint>');
  const template = data.messages?.findLast(m => typeof m.content === 'string' && m.content.includes('<template>'))
    ?.content.split('<template>').at(-1).split('</template>')[0];
  const headings = template?.match(/^#{1,4} .+$/gm) || [];
  // Only return the marker if it actually reached this provider as part of
  // OpenCode's transient compaction request. Let OpenCode validate the shape.
  const receipt = 'Verified by simulator\n- ' + (checkpoint && messages.includes(approval) ? approval : 'missing');
  const response = native && checkpoint ? headings.map(title => title + '\n' +
    (title.includes('Important Context') ? '- ' + receipt : title.includes('Next Move') ? '1. (none)' : '- (none)'))
    .join('\n\n') : reply;
  if (native) packets.push(messages);
  if (messages.includes(question) && !checkpoint) requests.push({
    before: messages.includes(fact) && messages.indexOf(fact) < messages.indexOf(question),
    tags: messages.split('<crossmem_context>').length - 1,
  });
  if (raw.includes(secret)) requests.push({ leaked: true });
  const meta = { id: 'chatcmpl-local', created: Math.floor(Date.now()/1000), model: 'offline' };
  if (data.stream) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    for (const [delta, finish_reason] of [[{role:'assistant',content:response},null],[{},'stop']]) {
      res.write('data: ' + JSON.stringify({ ...meta, object: 'chat.completion.chunk',
        choices: [{ index: 0, delta, finish_reason }] }) + '\n\n');
    }
    res.end('data: [DONE]\n\n');
  } else {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ...meta, object: 'chat.completion',
      choices: [{index:0, message:{role:'assistant',content:response}, finish_reason:'stop'}] }));
  }
});
async function serve() {
  const probe = http.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(cli, ['serve', '--hostname', '127.0.0.1', '--port', String(port), '--print-logs'],
    {cwd:work, env, windowsHide:true, stdio:['ignore','pipe','pipe'], timeout:48000});
  let startError;
  child.on('error', err => { startError = err; });
  const closed = new Promise(resolve => child.once('close', resolve));
  const stop = async () => { child.kill(); await closed; };
  let log = '';
  const read = text => { if (!/server password \S+\s/.test(log)) log = (log + text).slice(-16384); };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  try {
    const deadline = Date.now() + 10000;
    while (!startError && !/server password \S+\s/.test(log) && child.exitCode === null && Date.now() < deadline) await delay(50);
    if (startError) throw startError;
    const password = log.match(/server password (\S+)/)?.[1];
    assert.ok(password, 'OpenCode v2 did not announce its local server');
    const request = async (route, input) => {
      const res = await fetch('http://127.0.0.1:' + port + '/api/' + route, {
        method: input ? 'POST' : 'GET', body: input ? JSON.stringify(input) : undefined,
        headers: {'Content-Type':'application/json', Authorization: 'Basic ' + Buffer.from('opencode:' + password).toString('base64')},
        signal: AbortSignal.timeout(12000),
      });
      assert.ok(res.ok, route + ' returned HTTP ' + res.status);
      const body = await res.text();
      return body ? JSON.parse(body).data : null;
    };
    const { id } = await request('session', {title:'Orchid compact acceptance'});
    const session = 'session/' + id;
    const run = async (action, payload) => {
      await request(session + '/' + action, payload);
      await request('experimental/' + session + '/wait', {});
      return request(session + '/message');
    };
    await run('prompt', {text:question});
    return { id, run, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

let db, app;
try {
  for (const d of [work, conf, cm, env.LOCALAPPDATA, env.APPDATA]) fs.mkdirSync(d, {recursive:true});
  Object.assign(process.env, env);
  delete process.env.OPENCODE_DATA;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const model = 'orchid/offline';
  const baseURL = 'http://127.0.0.1:' + server.address().port + '/v1';
  fs.writeFileSync(env.OPENCODE_CONFIG, JSON.stringify({
    model, small_model: model, enabled_providers: ['orchid'], permission: 'deny', share: 'disabled', autoupdate: false,
    provider: { orchid: { npm: '@ai-sdk/openai-compatible', name: 'Orchid offline',
      options: {baseURL, apiKey:'offline-synthetic-only'},
      models: {offline:{name:'Offline',limit:{context:32768,output:2048}}} } },
  }));
  const { DEFAULT_CONFIG, getPaths, saveConfig, discoverSourceLocations } = await import('../src/config.js');
  const { configureOpencodePluginHook } = await import('../src/setup.js');
  const { openDatabase, upsertProject } = await import('../src/db.js');
  const { resolveProjectKey } = await import('../src/project_key.js');
  const { saveChronicleCard } = await import('../src/chronicle.js');
  const { indexOpencodeSessions } = await import('../src/parsers/opencode.js');
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.profiles = {};
  cfg.enabledSources = ['opencode'];
  cfg.search.vectorEnabled = false;
  // Receive real Stop but disable external model jobs inside this profile.
  Object.assign(cfg.chronicle, { recordEnabled:false, injectMode:'every_turn', provider:'off',
    radarEnabled:true, radarSemantic:false, autoEnrichMedia:false });
  assert.ok(getPaths().dbPath.startsWith(cm + path.sep));
  saveConfig(cfg);
  db = openDatabase();
  const projectKey = upsertProject(db, resolveProjectKey(work, { skipGit: true }), cfg);
  for (const [value, scopeSessionUid] of [[fact, ''], [secret, 'opencode:other']]) {
    assert.ok(saveChronicleCard(db, cfg, { projectKey, source:'codex', actor:'user', action:'upsert',
      title:'Orchid relay settings', kind:'decision', layer2Summary:'Orchid relay routing credentials',
      canonFacts:[value], pinned:true, scopeSessionUid, skipAutoMirror:true }).ok);
  }
  const pluginPath = path.join(conf, 'plugin', 'crossmem.js');
  const binScript = path.join(root, 'trace.mjs');
  fs.writeFileSync(binScript, [
    "import fs from 'node:fs';",
    "const event = process.argv[process.argv.indexOf('--event') + 1];",
    "process.on('exit', code => fs.appendFileSync(" + JSON.stringify(log) + ", event + ' ' + code + '\\n'));",
    "await import(" + JSON.stringify(new URL('../bin/crossmem.js', import.meta.url).href) + ");",
  ].join('\n'));
  configureOpencodePluginHook('every_turn', { pluginPath, binScript, recordEnabled:true });
  const plugin = fs.readFileSync(pluginPath, 'utf8');
  assert.ok(plugin.includes('  ensureCoreDaemonInBackground();'));
  // Keep the generated plugin's actual hooks, do not connect to the user's daemon.
  fs.writeFileSync(pluginPath, plugin.replace('  ensureCoreDaemonInBackground();', ''));
  if (native) {
    app = await serve();
  } else {
    const child = spawn(cli, ['run', '--format', 'json', '--model', model, '--title', 'Orchid local acceptance', question],
      { cwd:work, env, windowsHide:true, stdio:['ignore','pipe','ignore'], timeout:48000 });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, 'OpenCode CLI did not finish');
    assert.ok(output.includes(reply));
  }
  assert.deepEqual(requests, [{before:true, tags:1}]);
  const events = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split(/\r?\n/) : [];
  const deadline = Date.now() + 10000;
  while (events().length < 2 && Date.now() < deadline) await delay(50);
  assert.deepEqual(events(), ['PreInvocation 0', 'Stop 0']);
  const loc = discoverSourceLocations(cfg).opencode;
  assert.ok(loc.dbPath.startsWith(root + path.sep) && fs.existsSync(loc.dbPath));
  const stats = indexOpencodeSessions(db, loc, cfg, {force:true, skipGit:true});
  assert.equal(stats.errors, 0);
  const transcript = db.prepare("SELECT role, text, phase FROM messages WHERE session_uid LIKE 'opencode:%' ORDER BY turn_index").all();
  assert.deepEqual(transcript.map(m => m.role), ['user', 'assistant']);
  assert.equal(transcript[0].text, question);
  assert.equal(transcript[1].text, reply);
  assert.equal(transcript[1].phase, 'final_answer');
  if (app) {
    const sessionUid = 'opencode:' + app.id;
    assert.ok(saveChronicleCard(db, cfg, {projectKey, sessionUid, source:'opencode', actor:'user',
      title:'Approved notes', kind:'handoff', checkpoint:true, fullText:approval,
      compactText:approval, skipAutoMirror:true}).ok);
    const compacted = (await app.run('compact', {})).find(m => m.type === 'compaction');
    assert.equal(compacted?.status, 'completed', compacted?.error?.message);
    assert.equal(compacted.reason, 'manual');
    assert.ok(compacted.summary.includes('Verified by simulator\n- ' + approval));
    assert.ok(events().includes('CompactCheckpoint 0'));
    const messages = await app.run('prompt', {text:followup});
    assert.equal(packets.length, 3);
    const [pre, compact, post] = packets;
    assert.ok(!pre.includes(approval));
    assert.equal(compact.split('<crossmem_checkpoint>').length - 1, 1);
    assert.ok(compact.includes(approval) && compact.includes(question));
    assert.ok(post.includes('Verified by simulator') && post.includes(followup));
    assert.equal(post.split(approval).length - 1, 1);
    assert.ok(!post.includes(question) && !post.includes('<crossmem_checkpoint>'));
    assert.ok(!packets.some(p => p.includes(secret)));
    assert.ok(!JSON.stringify(messages).includes('<crossmem_checkpoint>'));
    const stopped = Date.now() + 6000;
    while (events().length < 5 && Date.now() < stopped) await delay(50);
    assert.deepEqual(events(), ['PreInvocation 0', 'Stop 0', 'CompactCheckpoint 0', 'PreInvocation 0', 'Stop 0']);
    console.log({ native:compacted.status, reason:compacted.reason, nextPromptVerified:true,
      approvalCopies:post.split(approval).length - 1, provider:'local simulator' });
  }
  console.log({ hooks:events(), requests, isolated:true, transcriptClean:true, finalIndexed:true });
} finally {
  await app?.stop();
  db?.close();
  server.closeAllConnections();
  server.close();
  if (path.dirname(root) === tmp && path.basename(root).startsWith('cm-oc-')) {
    await fs.promises.rm(root, {recursive:true, force:true, maxRetries:12});
  }
}
