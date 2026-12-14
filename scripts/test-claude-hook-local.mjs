// Run with CLAUDE_EXE pointing to an existing Claude Code installation.
// Full E2E on REAL Claude Code CLI: auto-setup (hooks + skills + commands + MCP),
// SessionStart/UserPromptSubmit injection, isolated-scope leak firewall, real .jsonl persistence
// & parser indexing, real stdio MCP `memory_app_open(tab="wizard")`, and Turn 2 --resume delta!
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const binScript = fileURLToPath(new URL('../bin/crossmem.js', import.meta.url));
const binary = process.env.CLAUDE_EXE || (process.platform === 'win32'
  ? path.join(process.env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')
  : 'claude');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-claude-'));
// Note: intentionally do NOT pre-create `.claude` dir so `configureDesktopApps` proves `createIfMissing: true`!
const profile = path.join(dir, '.claude');
const cwd = path.join(dir, 'orchid');
const cm = path.join(dir, 'cm');
for (const p of [cwd, cm]) fs.mkdirSync(p, { recursive: true });

const env = {};
for (const k of [
  'WINDIR', 'SystemRoot', 'ComSpec', 'PATH', 'PATHEXT', 'ProgramFiles',
  'OS', 'SystemDrive', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
]) {
  if (process.env[k]) env[k] = process.env[k];
}
Object.assign(env, {
  TEMP: dir,
  TMP: dir,
  CLAUDE_CONFIG_DIR: profile,
  CROSSMEM_HOME: cm,
  HOME: dir,
  USERPROFILE: dir,
  LOCALAPPDATA: dir,
  APPDATA: dir,
  XDG_CONFIG_HOME: dir,
  HTTP_PROXY: 'http://127.0.0.1:1',
  HTTPS_PROXY: 'http://127.0.0.1:1',
  ALL_PROXY: 'http://127.0.0.1:1',
  NO_PROXY: 'localhost,127.0.0.1',
  CROSSMEM_SKIP_SEMANTIC_RADAR: '1',
  CROSSMEM_NO_AUTO_SYNC: '1',
  CROSSMEM_NO_OPEN: '1',
  CROSSMEM_NO_DAEMON: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  ENABLE_TOOL_SEARCH: 'false',
  ANTHROPIC_API_KEY: 'sk-ant-local-test-only',
  DISABLE_AUTOUPDATER: '1',
  DISABLE_TELEMETRY: '1',
});
Object.assign(process.env, env);

const prompt1 = 'Configure CrossMem wizard and check Orchid relay setting ' + randomUUID();
const prompt2 = 'Confirm Orchid relay status on turn two ' + randomUUID();
const marker = 'Orchid relay uses port 4317, approval code LANTERN. ' + randomUUID();
const secret = 'hidden-' + randomUUID();

let turn1Requests = 0;
let turn2Requests = 0;
let delivered = false;
let leaked = false;
let wizardToolCalled = false;
let wizardUrlReturned = false;
let turn2FullBaselineRepeated = false;

function writeSseResponse(res, message, blocks, stopReason = 'end_turn') {
  const usage = { input_tokens: 24, output_tokens: 12 };
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.write('event: message_start\ndata: ' + JSON.stringify({ type: 'message_start', message }) + '\n\n');
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      res.write('event: content_block_start\ndata: ' + JSON.stringify({
        type: 'content_block_start', index, content_block: { type: 'text', text: '' },
      }) + '\n\n');
      res.write('event: content_block_delta\ndata: ' + JSON.stringify({
        type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text },
      }) + '\n\n');
      res.write('event: content_block_stop\ndata: ' + JSON.stringify({ type: 'content_block_stop', index }) + '\n\n');
    } else if (block.type === 'tool_use') {
      res.write('event: content_block_start\ndata: ' + JSON.stringify({
        type: 'content_block_start',
        index,
        content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
      }) + '\n\n');
      res.write('event: content_block_delta\ndata: ' + JSON.stringify({
        type: 'content_block_delta',
        index,
        delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input || {}) },
      }) + '\n\n');
      res.write('event: content_block_stop\ndata: ' + JSON.stringify({ type: 'content_block_stop', index }) + '\n\n');
    }
  });
  res.write('event: message_delta\ndata: ' + JSON.stringify({
    type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage,
  }) + '\n\n');
  res.write('event: message_stop\ndata: ' + JSON.stringify({ type: 'message_stop' }) + '\n\n');
  res.end();
}

const server = http.createServer(async (req, res) => {
  let raw = '';
  req.setEncoding('utf8');
  for await (const part of req) raw += part;
  const body = JSON.parse(raw || '{}');
  if (raw.includes(secret)) leaked = true;

  const isTurn2 = raw.includes(prompt2);
  const isTurn1 = !isTurn2 && raw.includes(prompt1);
  const hasToolResult = Array.isArray(body.messages) && body.messages.some((m) =>
    Array.isArray(m?.content) && m.content.some((c) => c?.type === 'tool_result')
  );
  const mcpWizardTool = Array.isArray(body.tools)
    ? body.tools.find((t) => typeof t?.name === 'string' && t.name.endsWith('memory_app_open'))
    : null;

  if (isTurn1) {
    turn1Requests++;
    delivered ||= raw.includes(marker);
    if (hasToolResult) {
      if (raw.includes('view=wizard') && raw.includes('host=claude')) {
        wizardUrlReturned = true;
      }
    }
  }
  if (isTurn2) {
    turn2Requests++;
    // Count occurrences of marker: Turn 1 injected it once in conversation history;
    // Turn 2 UserPromptSubmit MUST NOT re-inject a second full duplicate copy!
    const occurrences = raw.split(marker).length - 1;
    if (occurrences > 1) turn2FullBaselineRepeated = true;
  }

  const baseMsg = {
    id: 'msg_' + randomUUID().slice(0, 8),
    type: 'message',
    role: 'assistant',
    model: body.model || 'test',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 24, output_tokens: 12 },
  };

  // On Turn 1 first main model call, ask real claude.exe to invoke our MCP `memory_app_open(tab="wizard")`!
  if (isTurn1 && !hasToolResult && mcpWizardTool && !wizardToolCalled) {
    wizardToolCalled = true;
    const toolBlock = {
      type: 'tool_use',
      id: 'toolu_cm_wiz_1',
      name: mcpWizardTool.name,
      input: { tab: 'wizard', cwd },
    };
    if (!body.stream) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...baseMsg, content: [toolBlock], stop_reason: 'tool_use' }));
      return;
    }
    writeSseResponse(res, baseMsg, [toolBlock], 'tool_use');
    return;
  }

  const replyText = isTurn2 ? 'Turn two delta check complete.' : 'Local check complete.';
  if (!body.stream) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ...baseMsg, content: [{ type: 'text', text: replyText }], stop_reason: 'end_turn' }));
    return;
  }
  writeSseResponse(res, baseMsg, [{ type: 'text', text: replyText }], 'end_turn');
});

try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:' + server.address().port;

  const { DEFAULT_CONFIG, getPaths, saveConfig } = await import('../src/config.js');
  const { openDatabase, upsertProject } = await import('../src/db.js');
  const { resolveProjectKey } = await import('../src/project_key.js');
  const { saveChronicleCard } = await import('../src/chronicle.js');
  const { configureDesktopApps } = await import('../src/setup.js');
  const { indexAllSources } = await import('../src/parsers/index.js');

  const cfg = {
    ...DEFAULT_CONFIG,
    profiles: {},
    chronicle: {
      ...DEFAULT_CONFIG.chronicle,
      injectMode: 'every_turn',
      provider: 'off',
      recordEnabled: false,
    },
  };
  assert.ok(getPaths().dbPath.startsWith(cm + path.sep));
  saveConfig(cfg);

  const db = openDatabase(getPaths().dbPath);
  const projectKey = upsertProject(db, resolveProjectKey(cwd, { skipGit: true }), cfg);
  for (const [data, scopeSessionUid] of [[marker, ''], [secret, 'claude:neighbor']]) {
    const r = saveChronicleCard(db, cfg, {
      projectKey,
      source: 'codex',
      kind: 'decision',
      title: 'Orchid relay',
      actor: 'user',
      pinned: true,
      fullText: data,
      scopeSessionUid,
      skipAutoMirror: true,
    });
    assert.ok(r.ok, r.error);
  }
  db.close();

  // 1. Test full `configureDesktopApps` for Claude Code when `.claude/` does NOT exist yet!
  const setupRes = configureDesktopApps({
    targets: ['claude-code'],
    forceClaudeCode: true,
    binScript,
    patchAsar: false,
  });
  assert.equal(setupRes.ok, true);
  assert.equal(setupRes.results?.claude?.beta, false, 'Claude must no longer be gated as beta');
  assert.equal(setupRes.results?.claude?.hooks?.ok, true, 'Claude Code hooks must auto-create ~/.claude/settings.json');
  assert.ok(fs.existsSync(path.join(profile, 'settings.json')), 'settings.json must exist');
  assert.ok(fs.existsSync(path.join(profile, 'skills', 'crossmem', 'SKILL.md')), 'SKILL.md must be synced');
  assert.ok(fs.existsSync(path.join(profile, 'commands', 'crossmem-setup.md')), '/crossmem-setup command must be synced');
  assert.ok(fs.existsSync(path.join(profile, 'commands', 'crossmem.md')), '/crossmem command must be synced');

  const mcpConfigPath = path.join(dir, '.claude.json');
  assert.ok(fs.existsSync(mcpConfigPath), '.claude.json MCP config must be written');

  // 2. Turn 1: Run real claude.exe with session persistence AND real CrossMem MCP server!
  const runClaude = async (extraArgs) => {
    const p = execFileAsync(
      binary,
      [
        '--model', 'sonnet',
        '--mcp-config', mcpConfigPath,
        '--strict-mcp-config',
        '--allowedTools', 'mcp__crossmem__memory_app_open,mcp__crossmem__memory_search',
        '--output-format', 'json',
        ...extraArgs,
      ],
      { env, cwd, windowsHide: true, timeout: 55000, maxBuffer: 4e6 }
    );
    p.child.stdin.end();
    return p;
  };

  const out1 = await runClaude(['-p', prompt1]);
  const parsed1 = JSON.parse(out1.stdout);
  const received1 = parsed1.result === 'Local check complete.';
  const sessionId = String(parsed1.session_id || '').trim();
  assert.ok(sessionId, 'Real claude.exe must emit session_id in JSON output');

  // 3. Index the real `.jsonl` session file written by claude.exe 2.1.346!
  const dbCheck = openDatabase(getPaths().dbPath);
  const idxReport = indexAllSources(dbCheck, cfg, { sources: ['claude'], force: true, skipGit: true });
  const sessRow = dbCheck.prepare('SELECT session_uid, project_key, turn_count FROM sessions WHERE session_uid = ?').get(`claude:${sessionId}`);
  dbCheck.close();

  // 4. Turn 2: Resume the exact session (`--resume <sessionId>`) to verify Stop -> Turn 2 Delta deduplication!
  const out2 = await runClaude(['--resume', sessionId, '-p', prompt2]);
  const parsed2 = JSON.parse(out2.stdout);
  const received2 = parsed2.result === 'Turn two delta check complete.';

  const radarStatePath = path.join(getPaths().locksDir, 'hook-radar-state.json');
  const radarState = fs.existsSync(radarStatePath)
    ? JSON.parse(fs.readFileSync(radarStatePath, 'utf8'))
    : {};
  const sessRadar = radarState[`claude:${sessionId}`] || null;

  const summary = {
    turn1Requests,
    turn2Requests,
    delivered,
    leaked,
    received1,
    received2,
    wizardToolCalled,
    wizardUrlReturned,
    indexedTurns: Number(sessRow?.turn_count || 0),
    indexedSessions: Number(idxReport?.sources?.claude?.sessions ?? idxReport?.totals?.sessions ?? 0),
    turn2FullBaselineRepeated,
    deltaTracked: Boolean(sessRadar && (sessRadar.deltaMode || sessRadar.skippedUnchanged)),
  };
  console.log(summary);

  assert.ok(turn1Requests > 0 && delivered && !leaked && received1, 'Turn 1 hook delivery & isolation check failed');
  assert.ok(wizardToolCalled && wizardUrlReturned, 'Real claude.exe MCP memory_app_open(tab="wizard") round-trip failed');
  assert.ok(sessRow && Number(sessRow.turn_count) >= 2, 'Claude .jsonl parser failed to index real claude.exe transcript');
  assert.equal(sessRow.project_key, projectKey, 'Indexed Claude session must map to the exact workspace projectKey');
  assert.ok(turn2Requests > 0 && received2 && !turn2FullBaselineRepeated, 'Turn 2 --resume repeated full baseline instead of delta');
  assert.ok(summary.deltaTracked, 'hook-radar-state.json must track claude:<sessionId> delta state');
} catch (e) {
  console.error(String(e.stderr || e.stdout || e.stack || e.message).slice(0, 900));
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  server.close();
  await fs.promises.rm(dir, { force: true, recursive: true, maxRetries: 12 });
}
