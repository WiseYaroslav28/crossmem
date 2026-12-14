// AGY_EXE points to the installed agy executable. No real credentials or
// provider calls. The CLI receives a fresh home for each case and can only
// get a text response from our Gemini-compatible loopback endpoint.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const win = process.platform === 'win32';
const exe = process.env.AGY_EXE || (win ? path.join(os.homedir(), 'AppData','Local','agy','bin','agy.exe') : 'agy');
const source = fileURLToPath(new URL('../', import.meta.url));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-agy-'));
const app = path.join(temp, 'app');
const bin = path.join(app, 'bin','crossmem.js');
const prompt = 'What are the port and approval code for the Orchid relay? Only use the context provided. Do not call tools or access files. Answer with the two values or UNKNOWN.';
const fact = 'Orchid relay uses port 4317, approval code LANTERN';
const minimal = {};
for (const key of ['SystemRoot','ComSpec','WINDIR','SystemDrive','PATHEXT','OS','HOMEDRIVE','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE']) {
  if (process.env[key]) minimal[key] = process.env[key];
}
minimal.PATH = [path.dirname(process.execPath), ...(win ? [path.join(process.env.SystemRoot, 'System32'), process.env.SystemRoot] : ['/usr/bin', '/bin'])].join(path.delimiter);

async function check(mode) {
  const work = path.join(temp, mode);
  const home = path.join(work, 'home');
  const cwd = path.join(work, 'orchid');
  const cli = path.join(home, '.gemini', 'antigravity-cli');
  const log = path.join(work, 'hooks.log');
  const env = {
    ...minimal, HOME: home, USERPROFILE: home, HOMEPATH: win ? home.slice(2) : home,
    PUBLIC: path.join(work, 'public'), LOCALAPPDATA: path.join(home, 'AppData','Local'), APPDATA: path.join(home, 'AppData','Roaming'),
    TEMP: work, TMP: work, TMPDIR: work, XDG_CONFIG_HOME: path.join(home, '.config'),
    CROSSMEM_HOME: path.join(home,'.crossmem'), CROSSMEM_SKIP_SEMANTIC_RADAR: '1', CROSSMEM_NO_AUTO_SYNC: '1',
    GEMINI_API_KEY: 'local-test-only', NO_PROXY: '127.0.0.1,localhost',
    HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', ALL_PROXY: 'http://127.0.0.1:1',
  };
  for (const p of [cwd,cli,env.PUBLIC,env.LOCALAPPDATA,env.APPDATA,env.XDG_CONFIG_HOME]) fs.mkdirSync(p, { recursive:true });
  Object.assign(process.env, env);
  const use = name => import(pathToFileURL(path.join(app, 'src', name + '.js')));
  const { configureAntigravityRadarHook } = await use('setup');
  const { openDatabase, upsertProject } = await use('db');
  const { DEFAULT_CONFIG, saveConfig, getPaths } = await use('config');
  const { resolveProjectKey } = await use('project_key');
  const { saveChronicleCard } = await use('chronicle');
  assert.ok(getPaths().dbPath.startsWith(home + path.sep));
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.enabledSources = ['agy'];
  cfg.strictWorkspace = false;
  Object.assign(cfg.chronicle, { provider: 'off', recordEnabled: false, realtimeStopHook: false,
    injectMode: mode, radarEnabled: true, radarSemantic: false });
  saveConfig(cfg);
  const db = openDatabase(getPaths().dbPath);
  try {
    const workspace = resolveProjectKey(cwd, { skipGit: true });
    upsertProject(db, workspace, cfg);
    // No query is available at SessionStart. Pin the one card in this
    // case to test the entire payload, rather than an index-only reference.
    const saved = saveChronicleCard(db, cfg, {
      actor: 'user', projectKey: workspace.projectKey, action: 'upsert', title: 'Orchid relay',
      kind: 'decision', layer2Summary: fact, fullText: fact, source: 'agy', sessionUid: 'agy:previous',
      pinned: mode === 'session_start', skipAutoMirror: true,
    });
    assert.ok(saved.ok, saved.error);
    assert.equal(db.prepare('SELECT count(*) n FROM chronicle_topics').get().n, 1);
  } finally { db.close(); }
  fs.writeFileSync(path.join(cli, 'settings.json'), JSON.stringify({ modelProvider:'gemini' }));
  if (mode !== 'on_demand') {
    const hooksPath = path.join(home,'.gemini','config','hooks.json');
    assert.ok(configureAntigravityRadarHook(mode, {hooksPath, binScript:bin, recordEnabled:false}).ok);
  }

  const requests = [];
  const server = http.createServer(async (req, res) => {
    try {
      req.setEncoding('utf8');
      let raw = '';
      for await (const part of req) raw += part;
      const body = raw ? JSON.parse(raw) : {};
      const contents = JSON.stringify(body.contents || []);
      // The reply is derived only from the prompt that actually traversed
      // agy. The same server must return UNKNOWN in the control case.
      const match = contents.match(/Orchid relay uses port (\d+), approval code ([A-Z]+)/);
      const text = match ? match[1] + ' ' + match[2] : 'UNKNOWN';
      if (contents.includes(prompt)) requests.push({ delivered: contents.includes(fact), text });
      const stream = req.url.includes('streamGenerateContent');
      const reply = { candidates:[{index:0, content:{role:'model', parts:[{text}]}, finishReason:'STOP'}],
        usageMetadata:{promptTokenCount:42,candidatesTokenCount:6,totalTokenCount:48}, modelVersion:'gemini-3.1-pro-preview' };
      res.writeHead(200, {'Content-Type':stream ? 'text/event-stream' : 'application/json'});
      res.end(stream ? 'data: ' + JSON.stringify(reply) + '\n\n' : JSON.stringify(reply));
    } catch { res.writeHead(400); res.end(); }
  });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0,'127.0.0.1',resolve));
    env.GOOGLE_GEMINI_BASE_URL = 'http://127.0.0.1:' + server.address().port;
    const call = promisify(execFile)(exe, ['--mode','plan','--log-file',log,'--print-timeout','20s','--output-format','json','--print',prompt],
      { cwd, env, windowsHide:true, timeout:30000, maxBuffer:2e6 });
    call.child.stdin.end();
    const result = await call;
    const failedHook = /failed to unmarshal result from hook|jsonhook__crossmem-radar[^\n]*failed:/i.test(fs.readFileSync(log,'utf8'));
    const expected = mode !== 'on_demand';
    const reply = expected ? '4317 LANTERN' : 'UNKNOWN';
    const received = result.stdout.includes(reply);
    console.log({ mode, requests, received, failedHook });
    assert.equal(failedHook, false);
    assert.deepEqual(requests, [{ delivered: expected, text: reply }]);
    assert.ok(received);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

try {
  // Avoid exposing the working checkout to the CLI, even via the hook path.
  for (const part of ['src','node_modules','bin/crossmem.js','package.json']) {
    fs.cpSync(path.join(source, part), path.join(app, part), {
      recursive: true, filter: file => !fs.lstatSync(file).isSymbolicLink() && !file.endsWith('.map'),
    });
  }
  for (const mode of ['on_demand','session_start','every_turn']) await check(mode);
} finally {
  await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 8 });
}
