// node scripts/test-kiro-hook-local.mjs <absolute path to kiro-cli>
// 0 = real CLI recalled the fixture. 2 = Kiro requires a login before
// validating or running hooks. No existing profile, key, or login is used.
import assert from 'node:assert/strict';
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const win = process.platform === 'win32';
const exe = process.argv[2] || process.env.KIRO_CLI_EXE || '';
assert.ok(path.isAbsolute(exe) && fs.existsSync(exe), 'Specify the absolute path to kiro-cli');
const source = fileURLToPath(new URL('../', import.meta.url));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-kiro-'));
const app = path.join(temp, 'app');
const bin = path.join(app, 'bin','crossmem.js');
const prompt = 'What are the port and approval code for the Orchid relay? Only use the context provided. Do not call tools or access files. Answer with the two values or UNKNOWN.';
const fact = 'Orchid relay uses port 4317, approval code LANTERN';
const minimal = {};
for (const key of ['SystemRoot','ComSpec','WINDIR','SystemDrive','PATHEXT','OS','HOMEDRIVE','NUMBER_OF_PROCESSORS','PROCESSOR_ARCHITECTURE']) {
  if (process.env[key]) minimal[key] = process.env[key];
}
minimal.PATH = [path.dirname(process.execPath), ...(win ? [path.join(process.env.SystemRoot, 'System32'), process.env.SystemRoot] : ['/usr/bin', '/bin'])].join(path.delimiter);

async function check() {
  const work = path.join(temp, 'test');
  const home = path.join(work, 'home');
  const cwd = path.join(work, 'orchid');
  const cli = path.join(home, '.kiro');
  const env = {
    ...minimal, HOME: home, USERPROFILE: home, HOMEPATH: win ? home.slice(2) : home,
    PUBLIC: path.join(work, 'public'), LOCALAPPDATA: path.join(home, 'AppData','Local'), APPDATA: path.join(home, 'AppData','Roaming'),
    TEMP: work, TMP: work, TMPDIR: work, XDG_CONFIG_HOME: path.join(home, '.config'),
    CROSSMEM_HOME: path.join(home,'.crossmem'), CROSSMEM_SKIP_SEMANTIC_RADAR: '1', CROSSMEM_NO_AUTO_SYNC: '1',
    KIRO_HOME: cli, KIRO_CONFIG_DIR: cli, KIRO_RUNTIME_DIR: path.join(work, 'runtime'),
    NO_COLOR:'1', KIRO_LOG_NO_COLOR:'1', CI:'1', AWS_EC2_METADATA_DISABLED:'true', NO_PROXY:'localhost,127.0.0.1',
    HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', ALL_PROXY: 'http://127.0.0.1:1',
  };
  for (const p of [cwd,cli,env.PUBLIC,env.LOCALAPPDATA,env.APPDATA,env.XDG_CONFIG_HOME]) fs.mkdirSync(p, { recursive:true });
  Object.assign(process.env, env);
  const use = name => import(pathToFileURL(path.join(app, 'src', name + '.js')));
  const { configureKiroHooks } = await use('setup');
  const { openDatabase, upsertProject } = await use('db');
  const { DEFAULT_CONFIG, saveConfig, getPaths } = await use('config');
  const { resolveProjectKey } = await use('project_key');
  const { saveChronicleCard } = await use('chronicle');
  assert.ok(getPaths().dbPath.startsWith(home + path.sep));
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.enabledSources = ['kiro'];
  cfg.strictWorkspace = false;
  Object.assign(cfg.chronicle, { provider: 'off', recordEnabled: false, realtimeStopHook: false,
    injectMode: 'every_turn', radarEnabled: true, radarSemantic: false });
  saveConfig(cfg);
  const db = openDatabase(getPaths().dbPath);
  try {
    const workspace = resolveProjectKey(cwd, { skipGit: true });
    upsertProject(db, workspace, cfg);
    const saved = saveChronicleCard(db, cfg, {
      actor: 'user', projectKey: workspace.projectKey, action: 'upsert', title: 'Orchid relay',
      kind: 'decision', layer2Summary: fact, fullText: fact, source: 'kiro', sessionUid: 'kiro:previous',
      skipAutoMirror: true,
    });
    assert.ok(saved.ok, saved.error);
    assert.equal(db.prepare('SELECT count(*) n FROM chronicle_topics').get().n, 1);
  } finally { db.close(); }
  fs.mkdirSync(path.join(cli,'settings'), {recursive:true});
  fs.writeFileSync(path.join(cli,'settings','cli.json'), JSON.stringify({'telemetry.enabled':false}));
  const hookFile = path.join(cli,'hooks','crossmem.json');
  assert.ok(configureKiroHooks('every_turn', { hookFile, binScript:bin, recordEnabled:false }).ok);
  const { hooks } = JSON.parse(fs.readFileSync(hookFile, 'utf8'));
  assert.deepEqual(hooks.map(h => h.trigger), ['UserPromptSubmit']);
  const settings = { cwd, env, windowsHide:true, encoding:'utf8', input:'', timeout:30000, maxBuffer:1e6 };
  const direct = execSync(hooks[0].action.command, {
    ...settings, input:JSON.stringify({hook_event_name:'UserPromptSubmit', cwd, session_id:'fixture', prompt}),
  });
  assert.ok(direct.includes(fact), 'CrossMem hook did not return the fixture');
  console.log('Direct CrossMem hook delivered the synthetic card.');

  function run(args) {
    const r = spawnSync(exe, args, settings);
    if (r.error) throw r.error;
    const text = (r.stdout || '') + (r.stderr || '');
    return { code:r.status, text, needsLogin:r.status !== 0 && /not logged in|please log in|KIRO_API_KEY|kiro-cli login/i.test(text) };
  }
  const version = run(['--version']);
  assert.equal(version.code, 0);
  console.log(version.text.trim());
  // agent validate takes an agent profile, not the standalone hook file.
  const agent = path.join(work, 'orchid.json');
  fs.writeFileSync(agent, JSON.stringify({name:'orchid',description:'Orchid fixture',tools:[],hooks}));
  const validate = run(['--v3','agent','validate','--path',agent]);
  const chat = run(['chat','--v3','--no-interactive','--trust-tools=',prompt]);
  console.log({ validateExit:validate.code, validateNeedsLogin:validate.needsLogin,
    chatExit:chat.code, chatNeedsLogin:chat.needsLogin });
  if (validate.needsLogin || chat.needsLogin) {
    console.log('Kiro requires authentication. Client delivery is unverified.');
    process.exitCode = 2;
    return;
  }
  assert.equal(validate.code, 0, 'Native agent validation failed');
  assert.equal(chat.code, 0, 'Kiro CLI chat failed');
  assert.ok(chat.text.includes('4317') && chat.text.includes('LANTERN'), 'Missing fact in CLI response');
  console.log('Kiro CLI returned both values.');
}

try {
  // Avoid exposing the working checkout to the CLI, even via the hook path.
  for (const part of ['src','node_modules','bin/crossmem.js','package.json']) {
    fs.cpSync(path.join(source, part), path.join(app, part), {
      recursive: true, filter: file => !fs.lstatSync(file).isSymbolicLink() && !file.endsWith('.map'),
    });
  }
  await check();
} finally {
  await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 8 });
}
