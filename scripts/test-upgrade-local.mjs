// Run from either checkout with Node 24, Git, tar and both locked node_modules.
// No published artefacts, product processes or home directories are used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import child from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire, syncBuiltinESMExports } from 'node:module';

const stable = { core: 'v1.12.2', features: 'v5.7.2' };
const self = fileURLToPath(import.meta.url);
const core = path.resolve(path.dirname(self), '..');
const features = path.resolve(core, '..', 'antigravity-features-v2');
const read = p => fs.readFileSync(p, 'utf8');
const json = p => JSON.parse(read(p).replace(/^\uFEFF/, ''));
const mkdir = p => fs.mkdirSync(p, { recursive: true });
const write = (p, content) => {
  mkdir(path.dirname(p));
  fs.writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n');
};
const load = file => import(pathToFileURL(file).href);
const hosts = process.argv.includes('--primary') ? ['agy', 'codex', 'claude', 'opencode'] : ['agy', 'codex', 'claude', 'opencode', 'kiro'];
const tar = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
const run = (cmd, args, opts) => child.execFileSync(cmd, args, { windowsHide: true, timeout: 90000, ...opts });

function packages(temp) {
  const old = path.join(temp, 'old');
  const local = path.join(temp, 'candidate');
  const distribution = ['package.json', 'package-lock.json', 'LICENSE', 'README.md', 'INSTALL.md',
    'bin', 'src', 'skills', 'scripts', 'integrations'];
  const toolkit = run('git', ['ls-tree', '--name-only', stable.features], { cwd: features, encoding: 'utf8' })
    .trim().split(/\r?\n/).filter(name => !name.startsWith('.') && !['docs','assets'].includes(name));
  for (const [name, repo, files] of [['core', core, distribution], ['features', features, toolkit]]) {
    const dir = path.join(old, name);
    mkdir(dir);
    const tag = stable[name];
    const archive = path.join(temp, name + '.tar');
    run('git', ['archive', '--format=tar', '--output=' + archive, 'refs/tags/' + tag, '--', ...files], { cwd: repo });
    run(tar, ['-xf', archive, '-C', dir]);
    assert.equal('v' + json(path.join(dir, 'package.json')).version, tag);
    // Assemble only runtime files. Do not invoke build scripts in the checkouts.
    const next = path.join(local, name);
    mkdir(next);
    for (const entry of files) fs.cpSync(path.join(repo, entry), path.join(next, entry), { recursive: true });
    const locked = json(path.join(next, 'package-lock.json')).packages;
    const previous = json(path.join(dir, 'package-lock.json')).packages;
    for (const [id, pkg] of Object.entries(locked)) {
      if (!id || pkg.optional || pkg.dev) continue;
      assert.equal(previous[id]?.version, pkg.version, 'Dependency change needs two offline installations: ' + id);
      assert.equal(json(path.join(repo, id, 'package.json')).version, pkg.version, 'Run npm ci in ' + repo + ' first: ' + id);
    }
    const modules = path.join(temp, 'runtime', name, 'node_modules');
    mkdir(path.dirname(modules));
    if (process.argv.includes('--linked-deps')) {
      // Read-only shortcut for development. It lies outside all child write grants.
      fs.symlinkSync(path.join(repo, 'node_modules'), modules, process.platform === 'win32' ? 'junction' : 'dir');
    } else {
      fs.cpSync(path.join(repo, 'node_modules'), modules, { recursive: true, filter: p => path.basename(p) !== '.bin' && !fs.lstatSync(p).isSymbolicLink() });
    }
  }
  return { old, local };
}

function deploy(temp, snapshot, channel) {
  const runtime = path.join(temp, 'runtime');
  const coreDir = path.join(runtime, 'core', 'app');
  const toolkitDir = path.join(runtime, 'features', 'antigravity-features-v2');
  const archive = path.join(temp, channel + '.tar.gz');
  run(tar, ['-czf', archive, '-C', path.join(snapshot, 'core'), '.']);
  if (fs.existsSync(coreDir)) fs.renameSync(coreDir, path.join(temp, 'backup-' + channel));
  mkdir(coreDir);
  run(tar, ['-xzf', archive, '-C', coreDir]);
  fs.cpSync(path.join(snapshot, 'features'), toolkitDir, { recursive: true });
  return { coreDir, toolkitDir, archive };
}

function stagedVersion(dir, version) {
  for (const file of ['package.json', 'package-lock.json']) {
    const target = path.join(dir, file);
    const p = json(target);
    p.version = version;
    if (p.packages) p.packages[''].version = version;
    write(target, p);
  }
}

function runMatrix() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-local-upgrade-'));
  try {
    const { old, local } = packages(temp);
    const script = path.join(temp, 'fixture.mjs');
    fs.copyFileSync(self, script);
    function check(stage, group, phase, selected = hosts) {
      for (const source of selected) {
        const home = path.join(temp, group, source + ' test home');
        mkdir(home);
        const env = {
          HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'Local'), APPDATA: path.join(home, 'Roaming'),
          TEMP: home, TMP: home, TMPDIR: home, PUBLIC: home, CODEX_HOME: path.join(home, '.codex'),
          CROSSMEM_HOME: path.join(home, '.crossmem'), CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_NO_CHANNEL_PING: '1',
          NODE_ENV: 'test', CI: '1', PATH: process.env.PATH,
        };
        for (const key of ['SystemRoot', 'WINDIR', 'ComSpec']) if (process.env[key]) env[key] = process.env[key];
        const options = ['--no-warnings','--permission','--allow-fs-read=' + temp,'--allow-fs-write=' + home];
        if (process.platform === 'win32') options.push('--allow-fs-read=' + tar);
        if (process.argv.includes('--linked-deps')) {
          options.push('--preserve-symlinks');
        }
        if (source === 'agy') options.push('--allow-child-process','--allow-fs-write=' + stage.toolkitDir);
        run(process.execPath, [...options, script, '--fixture', source, phase, home, stage.coreDir, stage.toolkitDir, stage.archive],
          { cwd: home, env, stdio: 'inherit' });
      }
      console.log(group + ' / ' + phase + ' OK · ' + selected.join(', '));
    }
    const current = deploy(temp, local, 'clean');
    check(current, 'clean', 'install');
    check(current, 'clean', 'reinstall');
    // Keep the clean bundle out of the stable install.
    fs.renameSync(current.toolkitDir, path.join(temp, 'clean-features'));
    const baseline = deploy(temp, old, 'stable');
    check(baseline, 'upgrade', 'stable');
    const manifestPath = path.join(local, 'features', 'version.json');
    const manifest = json(manifestPath);
    assert.equal(manifest.crossmemVersion, json(path.join(local, 'core', 'package.json')).version);
    if ('v' + manifest.crossmemVersion === stable.core) {
      // Only staged metadata changes. Verify the actual equal-version no-op
      // first, then exercise the real replacement path using a test version.
      fs.copyFileSync(path.join(local, 'features', 'crossmem_bridge.js'), path.join(baseline.toolkitDir, 'crossmem_bridge.js'));
      check(baseline, 'upgrade', 'same', ['agy']);
      const next = v => v.replace(/\d+$/, x => String(Number(x) + 1)) + '-local.0';
      manifest.crossmemVersion = next(manifest.crossmemVersion);
      manifest.version = next(manifest.version);
      stagedVersion(path.join(local, 'core'), manifest.crossmemVersion);
      stagedVersion(path.join(local, 'features'), manifest.version);
      write(manifestPath, manifest);
      console.log('Release blocker: equal versions skip bundle replacement. Testing staged versions only', manifest.crossmemVersion, manifest.version);
    }
    const updated = deploy(temp, local, 'upgrade');
    check(updated, 'upgrade', 'update');
    check(updated, 'upgrade', 'reinstall');
  } finally {
    assert.ok(path.basename(temp).startsWith('cm-local-upgrade-') && path.dirname(temp) === path.resolve(os.tmpdir()));
    for (const pkg of ['core','features']) {
      const link = path.join(temp, 'runtime', pkg, 'node_modules');
      if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link);
    }
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function fixture([source, phase, home, app, featuresDir, archive]) {
  assert.equal(os.homedir(), home);
  assert.equal(process.cwd(), home);
  assert.equal(os.tmpdir(), home);
  assert.ok(hosts.includes(source));
  const blocked = () => { throw Error('Unexpected network or external process in local installer test'); };
  net.Socket.prototype.connect = blocked;
  net.Server.prototype.listen = blocked;
  const exec = child.execFileSync;
  for (const op of ['exec','execFile','execSync','spawnSync','spawn','fork']) child[op] = blocked;
  child.execFileSync = (file, args, opts) => {
    const within = p => typeof p === 'string' && path.resolve(p).startsWith(home + path.sep);
    if (path.basename(file) === path.basename(tar) && args.length === 4 && args[0] === '-xzf' &&
        within(args[1]) && args[2] === '-C' && within(args[3])) return exec(tar, args, opts);
    if (file === process.execPath && args.length === 2 && args[0] === '--check' && within(args[1])) return exec(file, args, opts);
    return blocked();
  };
  syncBuiltinESMExports();
  let requests = 0;
  globalThis.fetch = async url => {
    if (source !== 'agy' || !String(url).includes('/crossmem-agy-bundle-v')) return blocked();
    requests++;
    return new Response(fs.readFileSync(archive));
  };
  const stableInstall = phase === 'stable';
  const first = stableInstall || phase === 'install';
  const base = path.join(home, '.crossmem');
  const files = ['config', 'antigravity'].map(dir => path.join(home, '.gemini', dir, 'mcp_config.json'));
  const mcp = {
    agy: files[0], codex: path.join(home, '.codex', 'config.toml'), claude: path.join(home, '.claude.json'),
    opencode: path.join(home, '.config', 'opencode', 'opencode.json'), kiro: path.join(home, '.kiro', 'settings', 'mcp.json'),
  }[source];
  const other = { command: 'unrelated-tool', args: ['retain-me'] };
  const config = path.join(base, 'config.json');
  if (first) {
    assert.ok(!fs.existsSync(base));
    if (source === 'codex') write(mcp, '[mcp_servers.unrelated]\ncommand = "retain-me"\n');
    else if (source === 'opencode') write(mcp, { mcp: { unrelated: { type: 'local', command: ['retain-me'] } } });
    else write(source === 'agy' && stableInstall ? files[1] : mcp, { mcpServers: { unrelated: other } });
  }
  if (source === 'agy') {
    const bridge = await load(path.join(featuresDir, 'crossmem_bridge.js'));
    const version = json(path.join(featuresDir, 'version.json')).crossmemVersion;
    if (phase === 'same') {
      const r = await bridge.syncCrossmemFromRelease(featuresDir, version);
      assert.equal(r.reason, 'up_to_date');
      assert.equal(requests, 0);
      return;
    }
    if (stableInstall) {
      const result = await bridge.syncCrossmemFromRelease(featuresDir, version);
      assert.ok(result.ok && result.updated, JSON.stringify(result));
      // Original installer registered Features in both files after sync.
      for (const file of files) {
        const obj = fs.existsSync(file) ? json(file) : { mcpServers: {} };
        obj.mcpServers['antigravity-features-v2'] = { command: 'node', args: [path.join(featuresDir, 'index.js')] };
        write(file, obj);
      }
    } else {
      await bridge.installFeaturesIntegration(featuresDir, files);
    }
    assert.equal(requests, phase === 'reinstall' ? 0 : 1);
    for (const file of files) assert.equal(json(file).mcpServers['antigravity-features-v2'].args[0], path.join(featuresDir, 'index.js'));
    assert.ok(files.some(p => json(p).mcpServers.unrelated?.args[0] === 'retain-me'));
    const resolved = bridge.resolveCrossmemRoot(featuresDir);
    assert.equal(resolved.bundled, true);
    app = resolved.root;
    assert.equal(json(path.join(app, 'package.json')).version, version);
  }
  const fromApp = name => load(path.join(app, 'src', name + '.js'));
  const cfgApi = await fromApp('config');
  const setup = await fromApp('setup');
  const dbApi = await fromApp('db');
  assert.equal(cfgApi.getPaths().home, base);
  const key = 'example-' + source;
  const sessionUid = source + ':sample';
  const marker = 'MigrationBeacon' + source;
  if (first) {
    const cfg = structuredClone(cfgApi.DEFAULT_CONFIG);
    cfg.enabledSources = [source];
    cfg.chronicle.injectMode = 'every_turn';
    cfg.chronicle.provider = 'off';
    cfg.chronicle.recordEnabled = true;
    cfg.search.vectorEnabled = false;
    cfg.ui.wizardCompleted = true;
    cfg.profiles = { [source]: { chronicle: { injectMode: 'every_turn' }, ui: { overlayEnabled: false } } };
    cfgApi.saveConfig(cfg);
    write(path.join(base, 'providers.json'), { localSentinel: marker });
  }
  const target = source === 'agy' ? 'antigravity' : source;
  const binScript = path.join(app, 'bin', 'crossmem.js');
  const install = setup.configureDesktopApps({ targets: [target], binScript, patchAsar: false, sidecar: false, forceClaudeCode: source === 'claude' });
  assert.ok(install.ok && install.results[target], JSON.stringify(install));
  const hooks = setup.syncAllIdeHooks('every_turn', { targets: [source], createIfMissing: true, binScript, usePerIdeConfig: true });
  assert.ok(hooks.results[source].ok, JSON.stringify(hooks));
  const hook = setup.getIdeHookStatus(source);
  assert.ok(hook.installed && hook.enabled && hook.hasStop, JSON.stringify(hook));
  assert.equal(hook.mode, 'every_turn');
  assert.equal(setup.detectDesktopApps()[target].mcpConfigured, true);
  if (source !== 'agy') assert.ok(read(mcp).includes('retain-me'));
  const cfg = cfgApi.loadConfig();
  assert.equal(json(config).ui.wizardCompleted, true);
  assert.equal(json(config).profiles[source].ui.overlayEnabled, false);
  assert.equal(json(path.join(base, 'providers.json')).localSentinel, marker);
  const db = dbApi.openDatabase();
  try {
    if (first) {
      dbApi.upsertProject(db, { projectKey: key, label: key }, cfg);
      db.prepare("INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count) VALUES(?,?,'sample',?,'sample',1)").run(sessionUid, source, key);
      db.prepare("INSERT INTO messages(session_uid,turn_index,role,text) VALUES(?,0,'user',?)").run(sessionUid, marker + ' preserve the original text');
      const { saveChronicleCard } = await fromApp('chronicle');
      const { saveBookmark } = await fromApp('bookmarks');
      assert.ok(saveChronicleCard(db, cfg, { actor: 'user', action: 'upsert', title: 'Original decision',
        source, projectKey: key, sessionUid, canonFacts: ['Preserved fact'] }).ok);
      assert.ok(saveBookmark(db, { source, sessionUid, projectKey: key, turnIndex: 0, anchorText: marker, note: 'Retained bookmark' }).ok);
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(db.prepare('SELECT count(*) AS n FROM chronicle_topics').get().n, 1);
    assert.ok(db.prepare('SELECT layer3_json FROM chronicle_topics').get().layer3_json.includes('Preserved fact'));
    assert.equal(db.prepare('SELECT note FROM bookmarks').get().note, 'Retained bookmark');
    assert.equal(db.prepare('SELECT text FROM messages').get().text, marker + ' preserve the original text');
    if (stableInstall) return;
    assert.equal(db.prepare("SELECT count(*) AS n FROM pragma_table_info('chronicle_jobs') WHERE name='retry_at'").get().n, 1);
    const require = createRequire(path.join(app, 'package.json'));
    const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
    const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
    const { createCrossmemServer } = await fromApp('mcp_server');
    const { server } = createCrossmemServer({ db, config: cfg });
    const client = new Client({ name: 'offline-test', version: '1' });
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const response = await client.callTool({ name: 'memory_search',
        arguments: { query: marker, sources: [source], workspace: key, minScore: 0, includeMedia: false } });
      assert.ok(!response.isError && JSON.stringify(response.content).includes('preserve the original text'), JSON.stringify(response));
    } finally {
      await client.close();
      await server.close();
    }
    const hookFile = hook.hooksPath || hook.settingsPath || hook.pluginPath || hook.hookFile;
    const snapshotPath = path.join(home, 'settings-snapshot.json');
    const state = [mcp, hookFile, config].map(read);
    if (phase === 'reinstall') assert.deepEqual(state, json(snapshotPath), 'Reinstall changed integration files for ' + source);
    else write(snapshotPath, state);
  } finally { db.close(); }
}

if (process.argv[2] === '--fixture') await fixture(process.argv.slice(3));
else runMatrix();
