import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG, setChronicleMemoryPolicy } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';

const bin = fileURLToPath(new URL('../bin/crossmem.js', import.meta.url));
import { PRIMARY_IDE_IDS } from '../src/ide_registry.js';
const projectKey = 'shared-release';
const title = 'Export worker concurrency';
const initial = 'Run exports with four workers.';
const corrected = 'Run exports with eight workers.';
const secret = 'Copper branch exception';

// Seed only the parser output. All prompt adapters, Stop queues, detached
// workers, card writes, edits, policy filtering and delta rendering are real.
// The preload also applies to worker processes and never makes a network call.
const transport = `
  import fs from 'node:fs';
  import path from 'node:path';
  globalThis.fetch = async (url, init) => {
    const req = JSON.parse(init.body);
    const row = JSON.parse(process.env.TEST_JOURNEY);
    const log = data => fs.appendFileSync(path.join(process.env.CROSSMEM_HOME, 'mock.log'), JSON.stringify(data) + '\\n');
    if (req.questions && row.timeout) {
      log({ event: 'timeout' });
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    }
    if (!row.fact || !req.messages) throw new Error('Unexpected provider request');
    const [{ content: system }, { content: prompt }] = req.messages;
    const first = system.includes('Phase-1');
    log({ event: first ? 'decompose' : 'apply', prompt, source: row.source });
    const value = first
      ? { meaningful: true, thematic_blocks: [{ topic_key: row.key, module_tag: row.key,
          target_topic_id: row.target || '', fragment: row.fact, source_messages: [{ index: 2, quote: row.fact }] }] }
      : { title: row.title, layer2_summary: row.fact, fact_operations: [row.target
          ? { op: 'UPDATE', target_fact_ids: ['F1'], text: row.fact }
          : { op: 'ADD', text: row.fact }] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) } }] }));
  };
`;

test('primary release path: Codex, AntiGravity, Claude and OpenCode, including a private branch and compact recovery',
  t => journey(t, PRIMARY_IDE_IDS));
test('shared project journeys through Codex, AntiGravity, Claude, OpenCode and Kiro with private branch and compact recovery',
  t => journey(t, ['codex','agy','claude','opencode','kiro']));

async function journey(t, hosts) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-journey-'));
  const home = path.join(tmp, 'cm');
  fs.mkdirSync(home);
  const preload = path.join(tmp, 'local-only.mjs');
  fs.writeFileSync(preload, transport);
  const env = {
    CROSSMEM_HOME: home, HOME: tmp, USERPROFILE: tmp, LOCALAPPDATA: tmp, PUBLIC: tmp, APPDATA: tmp,
    CODEX_HOME: path.join(tmp, 'codex'), TEMP: tmp, TMP: tmp, CROSSMEM_NO_AUTO_SYNC: '1',
    NODE_OPTIONS: '--import=' + pathToFileURL(preload).href, GEMINI_API_KEY: 'mock',
  };
  for (const k of ['SystemRoot','WINDIR','ComSpec']) if (process.env[k]) env[k] = process.env[k];
  let cfg = structuredClone(DEFAULT_CONFIG);
  cfg.enabledSources = hosts;
  cfg.strictWorkspace = false;
  Object.assign(cfg.chronicle, { provider: 'openrouter', recordEnabled: true, realtimeStopHook: true, injectMode: 'every_turn',
    decisionGate: false, autoEnrichMedia: false, twoPhase: true, radarEnabled: true, radarSemantic: true,
    radarSemanticTimeoutMs: 250, routing: { enabled: true, byTask: { chronicle: 'openrouter', radar: 'byok-gemini' } } });
  cfg = setChronicleMemoryPolicy({ projectKey, sessionUid: 'agy:private', hostSource: 'agy', scope: 'chat' }, { cfg, persist: false }).config;
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(home, 'providers.json'), JSON.stringify({ openrouterApiKey: 'local', openrouterBaseUrl: 'https://test.invalid' }));
  const db = openDatabase(path.join(home, 'memory.db'));
  t.after(() => {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 6 });
  });
  upsertProject(db, { projectKey, label: 'Shared release' }, cfg);
  for (const uid of [...hosts.map(h => h + ':thread'), 'agy:private']) {
    const [source, native] = uid.split(':');
    db.prepare(`INSERT INTO sessions(session_uid,source,native_id,project_key,file_path,turn_count,parent_session_uid)
      VALUES(?,?,?,?,?,0,?)`).run(uid, source, native, projectKey, path.join(tmp, source + native), native === 'private' ? 'agy:thread' : '');
  }
  const calls = () => fs.readFileSync(path.join(home, 'mock.log'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const card = id => db.prepare('SELECT * FROM chronicle_topics WHERE topic_id=?').get(id);
  const meta = uid => JSON.parse(fs.readFileSync(path.join(home, 'locks', 'hook-radar-state.json'), 'utf8'))[uid];
  const hook = (uid, { prompt = '', compact = false, stop = false, timeout = false, ...row }) => {
    const [source, id] = uid.split(':');
    const [event, payload] = {
      codex: [compact ? 'PostCompact' : stop ? 'Stop' : 'UserPromptSubmit', { session_id: 'local:' + id, turn_id: 'turn-1', prompt }],
      agy: [stop ? 'PostInvocation' : 'PreInvocation', { conversationId: id, lastUserInput: prompt, fullyIdle: true, invocationNum: 1 }],
      claude: [stop ? 'Stop' : 'UserPromptSubmit', { session_id: id, prompt }],
      opencode: [stop ? 'Stop' : 'PreInvocation', { conversation_id: uid, workspace: tmp, source, prompt }],
      kiro: [stop ? 'AgentStop' : 'PromptSubmit', { sessionId: id, prompt }],
    }[source];
    const text = execFileSync(process.execPath, ['--no-warnings', bin, 'hook', '--source', source, '--event', event], {
      cwd: tmp, encoding: 'utf8', windowsHide: true, timeout: 15000,
      input: JSON.stringify({ ...payload, cwd: tmp }),
      env: { ...env, TEST_JOURNEY: JSON.stringify({ ...row, source, timeout }), CROSSMEM_SKIP_SEMANTIC_RADAR: timeout ? '0' : '1' },
    }).trim();
    if (source === 'kiro') return text;
    const result = JSON.parse(text);
    return result.injectSteps?.[0]?.systemMessage.systemMessage || result.hookSpecificOutput?.additionalContext || '';
  };
  async function finish(uid, key, name, fact, target = '') {
    const turn = uid === 'codex:thread' ? 'turn-1' : '';
    const put = db.prepare('INSERT INTO messages(session_uid,turn_index,turn_id,role,phase,text,created_at) VALUES(?,?,?,?,?,?,?)');
    const at = n => new Date(Date.now() - 3000 + n * 1000).toISOString();
    put.run(uid, 0, turn, 'user', 'user', 'Please confirm ' + name, at(0));
    put.run(uid, 1, turn, 'assistant', 'commentary', 'This is progress only.', at(1));
    put.run(uid, 2, turn, 'assistant', 'final_answer', fact, at(2));
    if (turn) db.prepare("INSERT INTO native_turns VALUES(?,?,0,'completed')").run(uid, turn);
    db.prepare('UPDATE sessions SET turn_count=3 WHERE session_uid=?').run(uid);
    assert.equal(hook(uid, { stop: true, title: name, fact, target, key }), '');
    const queued = db.prepare('SELECT * FROM chronicle_stop_queue WHERE session_uid=?');
    const start = Date.now();
    while (queued.get(uid) && Date.now() - start < 15000) await delay(80);
    assert.equal(queued.get(uid), undefined, 'stop not drained for ' + uid);
    const receipt = db.prepare('SELECT * FROM chronicle_jobs WHERE session_uid=?').get(uid);
    assert.equal(receipt?.status, 'ok', uid + ' ' + JSON.stringify(receipt));
    const changes = JSON.parse(receipt.changes_json);
    assert.equal(changes.length, 1);
    assert.equal(card(changes[0].topicId).layer2_summary, fact);
    return changes[0].topicId;
  }

  const primary = await finish('codex:thread', 'workers', title, initial);
  const request = 'Show ' + primary;
  assert.ok(hook('codex:thread', { prompt: request }).includes(initial));
  assert.ok(hook('agy:thread', { prompt: request }).includes(initial));
  const retry = await finish('agy:thread', 'retry', 'Retry after interruption', 'Keep the cursor between retries.');

  assert.equal(hook('agy:private', { prompt: request }), '');
  const hidden = await finish('agy:private', 'secret', secret, 'The copper exception stays private.');
  assert.equal(card(hidden).scope_session_uid, 'agy:private');
  assert.ok(hook('agy:private', { prompt: 'Show ' + hidden }).includes(secret));

  const shared = 'Show ' + [primary, retry, hidden].join(' ');
  const visible = text => {
    assert.ok(!text.includes(hidden));
    assert.ok(!text.includes(secret));
    assert.ok(!text.includes('copper exception'));
    return text;
  };
  const hasClaude = hosts.includes('claude');
  const hasKiro = hosts.includes('kiro');
  const editor = hasClaude ? 'claude:thread' : 'opencode:thread';
  const before = visible(hook(editor, { prompt: shared }));
  assert.ok(before.includes(primary) && before.includes(retry));
  assert.equal(await finish(editor, 'workers', title, corrected, primary), primary);
  const facts = JSON.parse(card(primary).layer3_json).canonFacts;
  assert.deepEqual(facts.map(f => f.text), [corrected]);
  assert.equal(db.prepare('SELECT count(*) n FROM chronicle_topics WHERE title=?').get(title).n, 1);

  const expected = [primary, retry];
  if (hasClaude) {
    const edited = visible(hook('opencode:thread', { prompt: shared }));
    assert.ok(edited.includes(corrected) && !edited.includes(initial));
    const metric = await finish('opencode:thread', 'metrics', 'Latency histogram', 'Record the elapsed time per completed batch.');
    expected.push(metric);
    if (hasKiro) {
      const kiro = visible(hook('kiro:thread', { prompt: shared + ' ' + metric }));
      assert.ok(kiro.includes(corrected) && kiro.includes(metric));
      const audit = await finish('kiro:thread', 'audit', 'Audit retention', 'Keep final reports for the audit.');
      expected.push(audit);
    }
  } else {
    const again = visible(hook('agy:thread',{prompt:request}));
    assert.ok(again.includes(corrected) && !again.includes(initial));
  }

  const delta = visible(hook('codex:thread', { prompt: request, timeout: true }));
  assert.ok(delta.includes(corrected) && !delta.includes(initial));
  assert.equal(meta('codex:thread').fallbackReason, 'timeout');
  assert.equal(meta('codex:thread').deltaMode, true);
  const restored = visible(hook('codex:thread', { compact: true }));
  for (const id of expected) assert.ok(restored.includes(id), 'absent after compact: ' + id);
  assert.ok(restored.includes(corrected) && !restored.includes(initial));
  assert.equal(meta('codex:thread').deltaMode, false);
  assert.equal(db.prepare("SELECT count(*) n FROM chronicle_jobs WHERE status='ok'").get().n, hosts.length + 1);
  const log = calls();
  assert.equal(log.filter(r => r.event === 'timeout').length, 1);
  assert.equal(log.filter(r => r.event === 'decompose').length, hosts.length + 1);
  for (const row of log.filter(r => r.event === 'decompose' && r.source !== 'agy')) visible(row.prompt);
}
