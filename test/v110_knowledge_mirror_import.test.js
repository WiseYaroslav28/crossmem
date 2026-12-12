import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildChronicleShowcase,
  buildLocalPreTurnRadar,
  saveChronicleCard,
} from '../src/chronicle.js';
import { loadConfig, patchConfig, patchIdeProfile } from '../src/config.js';
import { startCrossmemCoreDaemon } from '../src/core_daemon.js';
import { openDatabase } from '../src/db.js';
import { importFromClaudeMem, importFromMarkdownDir } from '../src/importer.js';
import {
  indexKnowledgeDirs,
  MANAGED_KB_MARKER,
  mirrorChronicleToMarkdown,
  parseMarkdownDocument,
  queryKnowledgeHitsForRadar,
} from '../src/knowledge.js';
import { indexAllSources } from '../src/parsers/index.js';
import { searchMemory } from '../src/search.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function makeTempCrossmemEnv(prefix = 'crossmem-v110-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const crossmemHome = path.join(root, '.crossmem');
  fs.mkdirSync(crossmemHome, { recursive: true });
  const prevHome = process.env.CROSSMEM_HOME;
  const prevNoSync = process.env.CROSSMEM_NO_AUTO_SYNC;
  process.env.CROSSMEM_HOME = crossmemHome;
  process.env.CROSSMEM_NO_AUTO_SYNC = '1';
  return {
    root,
    crossmemHome,
    dbPath: path.join(crossmemHome, 'memory.db'),
    cleanup() {
      if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
      else process.env.CROSSMEM_HOME = prevHome;
      if (prevNoSync === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
      else process.env.CROSSMEM_NO_AUTO_SYNC = prevNoSync;
      try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
    },
  };
}

test('v1.10 Feature #1: Local Knowledge Folders (.md/Obsidian) index, secret redaction, FTS5 search & Pre-Turn Radar', () => {
  const env = makeTempCrossmemEnv('crossmem-kb-');
  const db = openDatabase(env.dbPath);
  try {
    const vaultDir = path.join(env.root, 'obsidian-vault');
    fs.mkdirSync(path.join(vaultDir, 'tickets'), { recursive: true });

    fs.writeFileSync(path.join(vaultDir, 'architecture.md'), [
      '---',
      'title: Payment Webhook Idempotency Architecture',
      'module: payments',
      'tags: [stripe, webhook, idempotency]',
      '---',
      '# Payment Webhook Idempotency Architecture',
      '',
      'Always verify webhook signature before enqueueing to Redis outbox.',
      'Leaked test token must be scrubbed: AIzaSyDummySecretKeyValue123456789012345.',
    ].join('\n'), 'utf8');

    fs.writeFileSync(path.join(vaultDir, 'tickets', 'TICKET-402.md'), [
      '# Fix Basalt local endpoint timeout',
      '',
      'Local Qwen4 inference on 127.0.0.1:8081 needs a 90s keepalive window.',
    ].join('\n'), 'utf8');

    // Managed mirror file inside the same folder MUST be skipped (zero feedback loop!)
    fs.writeFileSync(path.join(vaultDir, 'mirrored-card.md'), [
      '---',
      'topic_id: DEC-LOOP0001',
      '---',
      MANAGED_KB_MARKER,
      '# Loop Guard Card',
      'Should never be re-indexed into sessions.',
    ].join('\n'), 'utf8');

    const parsed = parseMarkdownDocument(fs.readFileSync(path.join(vaultDir, 'architecture.md'), 'utf8'), 'architecture');
    assert.equal(parsed.title, 'Payment Webhook Idempotency Architecture');
    assert.deepEqual(parsed.tags, ['stripe', 'webhook', 'idempotency']);
    assert.equal(parsed.isManagedMirror, false);

    const cfg = patchConfig({ knowledge: { enabled: true, dirs: [vaultDir] } });
    const first = indexKnowledgeDirs(db, cfg, { skipGit: true });
    assert.equal(first.dirs, 1);
    assert.equal(first.updated, 2, 'Should index 2 real .md notes and skip managed mirror');
    assert.equal(first.skipped, 1, 'Managed mirror file must be skipped');

    // Incremental mtime cache: second run must skip both unchanged files
    const second = indexKnowledgeDirs(db, cfg, { skipGit: true });
    assert.equal(second.updated, 0);
    assert.equal(second.skipped, 3);

    // Verify secret redaction in stored SQLite text
    const storedRows = db.prepare("SELECT text FROM messages WHERE session_uid LIKE 'knowledge:%'").all();
    assert.ok(storedRows.length >= 2);
    assert.ok(storedRows.every((r) => !String(r.text).includes('AIzaSyDummySecretKeyValue123456789012345')));

    // Verify FTS5 searchMemory finds local knowledge notes both by explicit source and by default
    const kbOnly = searchMemory(db, cfg, { query: 'webhook idempotency outbox', sources: ['knowledge'], scope: 'all' });
    assert.equal(kbOnly.ok, true);
    assert.ok(kbOnly.hits.length >= 1);
    assert.equal(kbOnly.hits[0].source, 'knowledge');

    const defaultSearch = searchMemory(db, cfg, { query: 'Basalt keepalive Qwen4', scope: 'all' });
    assert.ok(defaultSearch.hits.some((h) => h.source === 'knowledge' && h.title.includes('Basalt')));

    // Verify Pre-Turn Radar & Showcase auto-surface local .md hits (even with 0 Chronicle cards!)
    const radarHits = queryKnowledgeHitsForRadar(db, { queryText: 'Check payment webhook idempotency' });
    assert.ok(radarHits.length >= 1);
    assert.ok(radarHits[0].title.includes('Payment Webhook Idempotency'));

    const radar = buildLocalPreTurnRadar(db, cfg, {
      projectKey: 'global-unassigned',
      queryText: 'Fix Basalt local endpoint timeout',
      persist: false,
    });
    assert.equal(radar.ok, true);
    assert.ok(Array.isArray(radar.knowledgeHits) && radar.knowledgeHits.length >= 1);

    const showcase = buildChronicleShowcase(db, cfg, {
      projectKey: 'global-unassigned',
      queryText: 'Basalt local endpoint timeout',
      radarOverride: radar,
    });
    assert.equal(showcase.ok, true);
    assert.ok(showcase.rendered.includes('## Local Knowledge (.md / Obsidian'));
    assert.equal(showcase.counts.parallelChats, 0, 'Indexed .md files must never pollute Parallel Active Chats');

    // Deleting a file cleans up its knowledge row on rescan
    fs.unlinkSync(path.join(vaultDir, 'tickets', 'TICKET-402.md'));
    const afterDel = indexKnowledgeDirs(db, cfg, { skipGit: true });
    assert.equal(afterDel.removed, 1);

    // indexAllSources includes knowledge automatically
    const allRep = indexAllSources(db, cfg, { sources: ['knowledge'], skipGit: true, skipProjectSync: true });
    assert.equal(allRep.ok, true);
    assert.ok(allRep.bySource.knowledge);
  } finally {
    db.close();
    env.cleanup();
  }
});

test('v1.10 Feature #2: Chronicle Markdown Mirror (_kb-index.md + Obsidian wikilinks + user file safety + auto-mirror)', () => {
  const env = makeTempCrossmemEnv('crossmem-mirror-');
  const db = openDatabase(env.dbPath);
  try {
    const mirrorDir = path.join(env.root, '.crossmem-kb');
    const cfg = patchConfig({
      knowledge: {
        enabled: true,
        mirrorEnabled: true,
        mirrorDir,
      },
    });

    // Save two Chronicle cards — auto-mirror should fire immediately on saveChronicleCard!
    const saved1 = saveChronicleCard(db, cfg, {
      topicId: 'DEC-MIR00001',
      projectKey: 'demo-proj',
      kind: 'decision',
      moduleTag: 'auth',
      title: 'Use Ed25519 JWT signing keys',
      state: 'foreground_active',
      epistemicStatus: 'user_canon',
      layer2Summary: 'All services validate Ed25519 tokens without shared HMAC secrets.',
      goal: 'Eliminate shared symmetric secret distribution.',
      canonFacts: ['Rotation runs every 30 days via JWKS'],
      adoptedBranch: { title: 'Ed25519 JWKS', summary: 'Asymmetric verification at edge' },
      rejectedAlternatives: [{ title: 'HS256 shared secret', reason: 'Too broad blast radius' }],
      linkedFiles: ['src/auth/jwt.js'],
      actor: 'user',
    });
    assert.equal(saved1.ok, true);

    const indexFile = path.join(mirrorDir, '_kb-index.md');
    const cardsDir = path.join(mirrorDir, 'cards');
    assert.ok(fs.existsSync(indexFile), 'Auto-mirror must generate _kb-index.md');
    const indexMd = fs.readFileSync(indexFile, 'utf8');
    assert.ok(indexMd.includes(MANAGED_KB_MARKER));
    assert.ok(indexMd.includes('DEC-MIR00001'));
    assert.ok(indexMd.includes('|Obsidian]]'), 'Must include Obsidian wikilink');

    // Place a user-authored manual note inside cards/ — CrossMem MUST NEVER delete it!
    const userNotePath = path.join(cardsDir, 'my-handwritten-notes.md');
    fs.writeFileSync(userNotePath, '# Personal architecture scratchpad\nDo not delete me.\n', 'utf8');

    // Place a stale CrossMem-managed file — CrossMem SHOULD clean it up!
    const staleManagedPath = path.join(cardsDir, 'dec-old99999-stale.md');
    fs.writeFileSync(staleManagedPath, `---\ntopic_id: DEC-OLD99999\n---\n${MANAGED_KB_MARKER}\n# Stale\n`, 'utf8');

    const rep = mirrorChronicleToMarkdown(db, cfg, { projectKey: 'demo-proj', targetDir: mirrorDir });
    assert.equal(rep.ok, true);
    assert.equal(rep.totalCards, 1);
    assert.equal(rep.removed, 1, 'Must remove only stale managed card');
    assert.ok(fs.existsSync(userNotePath), 'User-authored note MUST be preserved');
    assert.ok(!fs.existsSync(staleManagedPath), 'Stale managed mirror file must be pruned');

    const cardFiles = fs.readdirSync(cardsDir).filter((f) => f.startsWith('dec-mir00001'));
    assert.equal(cardFiles.length, 1);
    const cardMd = fs.readFileSync(path.join(cardsDir, cardFiles[0]), 'utf8');
    assert.ok(cardMd.includes('## Canon Facts'));
    assert.ok(cardMd.includes('## Adopted Decision'));
    assert.ok(cardMd.includes('## Rejected Alternatives'));
    assert.ok(cardMd.includes('src/auth/jwt.js'));
  } finally {
    db.close();
    env.cleanup();
  }
});

test('v1.10 Feature #4: One-shot Importers (claude-mem read-only SQLite + markdown-dir)', () => {
  const env = makeTempCrossmemEnv('crossmem-imp-');
  const db = openDatabase(env.dbPath);
  try {
    // 1. Build a synthetic claude-mem.db fixture
    const claudeMemDbPath = path.join(env.root, 'claude-mem.db');
    const cdb = new DatabaseSync(claudeMemDbPath);
    cdb.exec(`
      CREATE TABLE observations (
        id INTEGER PRIMARY KEY,
        project TEXT,
        type TEXT,
        title TEXT,
        narrative TEXT,
        facts TEXT,
        files_modified TEXT,
        created_at TEXT
      );
      CREATE TABLE session_summaries (
        id INTEGER PRIMARY KEY,
        project TEXT,
        request TEXT,
        completed TEXT,
        learned TEXT,
        created_at TEXT
      );
    `);
    cdb.prepare(`
      INSERT INTO observations(id, project, type, title, narrative, facts, files_modified, created_at)
      VALUES (1, 'checkout-app', 'decision', 'Switch cart store to SQLite WAL',
              'Moved ephemeral cart state to local WAL with token sk-proj-SecretOpenAiKey123456789012345678901234.',
              'Reduces checkout p99 from 140ms to 12ms', '["src/cart.js","src/db.js"]', '2026-12-01T10:00:00Z')
    `).run();
    cdb.prepare(`
      INSERT INTO session_summaries(id, project, request, completed, learned, created_at)
      VALUES (10, 'checkout-app', 'Fix tax rounding edge case', 'Added integer cents arithmetic', 'Never use IEEE float for VAT', '2026-12-02T12:00:00Z')
    `).run();
    cdb.close();

    const mtimeBefore = fs.statSync(claudeMemDbPath).mtimeMs;
    const cfg = loadConfig();

    const dry = importFromClaudeMem(db, cfg, { path: claudeMemDbPath, dryRun: true });
    assert.equal(dry.ok, true);
    assert.equal(dry.recordsFound, 2);
    assert.equal(dry.dryRun, true);

    const imp = importFromClaudeMem(db, cfg, { path: claudeMemDbPath, asCards: true });
    assert.equal(imp.ok, true);
    assert.equal(imp.sessionsImported, 2);
    assert.equal(imp.cardsSaved, 2);
    assert.equal(fs.statSync(claudeMemDbPath).mtimeMs, mtimeBefore, 'Source claude-mem.db must stay untouched (read-only)');

    // Search imported observation & verify secret redaction
    const hits = searchMemory(db, cfg, { query: 'cart store SQLite WAL checkout', scope: 'all' });
    assert.ok(hits.hits.length >= 1);
    assert.ok(!hits.hits[0].snippet.includes('sk-proj-SecretOpenAiKey'));

    // Re-running import is idempotent (no duplicate session rows)
    const countBefore = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE originator = 'claude-mem-import'").get().c;
    const imp2 = importFromClaudeMem(db, cfg, { path: claudeMemDbPath, asCards: true });
    assert.equal(imp2.ok, true);
    const countAfter = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE originator = 'claude-mem-import'").get().c;
    assert.equal(countAfter, countBefore);

    // 2. Import Markdown dir with registration + Chronicle cards
    const docsDir = path.join(env.root, 'project-docs');
    fs.mkdirSync(docsDir, { recursive: true });
    fs.writeFileSync(path.join(docsDir, 'deploy-runbook.md'), '# Production Deploy Runbook\n\nAlways run DB backup before blue-green switch.\n', 'utf8');

    const mdImp = importFromMarkdownDir(db, loadConfig(), { path: docsDir, projectKey: 'ops-proj', asCards: true, skipGit: true });
    assert.equal(mdImp.ok, true);
    assert.equal(mdImp.registered, true);
    assert.equal(mdImp.indexed.updated, 1);
    assert.equal(mdImp.cardsSaved, 1);
    assert.ok(loadConfig().knowledge.projectDirs['ops-proj'].includes(docsDir));
  } finally {
    db.close();
    env.cleanup();
  }
});

test('v1.10 Feature #3 & HTTP API: Overlay-free (MCP + Web UI Only) mode + /api/kb/* & /api/import endpoints', async () => {
  const env = makeTempCrossmemEnv('crossmem-daemon-v110-');
  const daemon = await startCrossmemCoreDaemon({
    port: 0,
    dbPath: env.dbPath,
    autoShutdown: false,
    disableCliBroker: true,
    disableCodexAutoAttach: true,
    skipSkillSync: true,
    writeLock: false,
  });
  try {
    const base = `http://127.0.0.1:${daemon.port}`;

    // Default: overlayEnabled === true -> real host widget bundle
    const metaOn = await fetch(`${base}/api/ui/host-widget-meta?host=opencode`).then((r) => r.json());
    assert.equal(metaOn.ok, true);
    assert.equal(metaOn.overlayEnabled, true);
    assert.notEqual(metaOn.sig, 'overlay-disabled');

    // Disable overlay specifically for opencode (pure MCP + Web UI mode)
    patchIdeProfile('opencode', { ui: { overlayEnabled: false } });
    const metaOff = await fetch(`${base}/api/ui/host-widget-meta?host=opencode`).then((r) => r.json());
    assert.equal(metaOff.ok, true);
    assert.equal(metaOff.overlayEnabled, false);
    assert.equal(metaOff.sig, 'overlay-disabled');

    const jsOff = await fetch(`${base}/api/ui/host-widget.js?host=opencode`).then((r) => r.text());
    assert.ok(jsOff.includes('__crossmemCodexTopbarCleanup'), 'Disabled overlay must emit self-cleaning stub');
    assert.ok(jsOff.includes('overlay-disabled'));

    // Codex profile stays unaffected (overlayEnabled still true!)
    const metaCodex = await fetch(`${base}/api/ui/host-widget-meta?host=codex`).then((r) => r.json());
    assert.equal(metaCodex.overlayEnabled, true);

    // Test HTTP /api/kb/status, /api/kb/dirs, /api/kb/mirror, /api/import
    const kbDir = path.join(env.root, 'api-kb');
    fs.mkdirSync(kbDir, { recursive: true });
    fs.writeFileSync(path.join(kbDir, 'api-note.md'), '# HTTP KB Note\n\nZero-latency local search via CrossMem daemon.\n', 'utf8');

    const addRes = await fetch(`${base}/api/kb/dirs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', dir: kbDir }),
    }).then((r) => r.json());
    assert.equal(addRes.ok, true);
    assert.equal(addRes.stats.updated, 1);

    const stRes = await fetch(`${base}/api/kb/status`).then((r) => r.json());
    assert.equal(stRes.ok, true);
    assert.equal(stRes.indexedDocs, 1);
    assert.equal(stRes.dirs.length, 1);

    const mirrorOut = path.join(env.root, 'api-mirror');
    const mirRes = await fetch(`${base}/api/kb/mirror`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDir: mirrorOut, autoMirror: true }),
    }).then((r) => r.json());
    assert.equal(mirRes.ok, true);
    assert.ok(fs.existsSync(path.join(mirrorOut, '_kb-index.md')));

    const impRes = await fetch(`${base}/api/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'markdown-dir', path: kbDir, asCards: true }),
    }).then((r) => r.json());
    assert.equal(impRes.ok, true);
    assert.equal(impRes.cardsSaved, 1);
  } finally {
    await daemon.shutdown();
    env.cleanup();
  }
});

test('v1.10 CLI smoke: --help includes mcp alias, kb, import, config & --no-patch/--no-overlay', () => {
  const binPath = path.join(REPO_ROOT, 'bin', 'crossmem.js');
  const out = execFileSync(process.execPath, [binPath, '--help'], { encoding: 'utf8' });
  assert.ok(out.includes('serve|mcp'));
  assert.ok(out.includes('crossmem kb'));
  assert.ok(out.includes('crossmem import'));
  assert.ok(out.includes('crossmem config'));
  assert.ok(out.includes('--no-patch'));
  assert.ok(out.includes('--no-overlay'));

  const env = makeTempCrossmemEnv('crossmem-cli-v110-');
  try {
    const cfgJson = execFileSync(process.execPath, [binPath, 'config', '--overlay', 'off', '--ide', 'opencode'], {
      encoding: 'utf8',
      env: { ...process.env, CROSSMEM_HOME: env.crossmemHome },
    });
    const parsed = JSON.parse(cfgJson);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.overlayEnabled, false);
    assert.equal(parsed.mode, 'mcp-webui-only');
  } finally {
    env.cleanup();
  }
});
