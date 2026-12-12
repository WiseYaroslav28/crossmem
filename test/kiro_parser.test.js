import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { loadConfig, patchConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { indexAllSources } from '../src/parsers/index.js';
import { indexKiroSessions } from '../src/parsers/kiro.js';
import { readSessionTurns, searchMemory } from '../src/search.js';

function makeTempEnv(prefix = 'crossmem-kiro-') {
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

test('v1.12 Kiro IDE incremental parser indexes Say/user turns, links workflow-step subagents, redacts secrets & skips unchanged files', () => {
  const env = makeTempEnv();
  const db = openDatabase(env.dbPath);
  try {
    const kiroRoot = path.join(env.root, '.kiro', 'sessions');
    const wsHashDir = path.join(kiroRoot, 'ws_abc123');
    const mainDir = path.join(wsHashDir, 'sess_main-101');
    const subDir = path.join(wsHashDir, 'sess_sub-202');
    const projDir = path.join(env.root, 'demo-kiro-repo');
    fs.mkdirSync(mainDir, { recursive: true });
    fs.mkdirSync(subDir, { recursive: true });
    fs.mkdirSync(projDir, { recursive: true });

    fs.writeFileSync(path.join(mainDir, 'session.json'), JSON.stringify({
      id: 'main-101',
      title: 'Kiro Redis Caching Setup',
      workspacePaths: [projDir],
      modelId: 'claude-sonnet-4',
      createdAt: '2026-12-12T10:00:00.000Z',
      lastModifiedAt: '2026-12-12T10:05:00.000Z',
    }), 'utf8');

    const fakeSecret = 'sk-proj-TestSecretToken0123456789ABCDEFGH';
    const mainLines = [
      { id: '1', timestamp: '2026-12-12T10:00:01.000Z', payload: { type: 'session_start', content: 'SYSTEM_PROMPT_SKIP_ME' } },
      {
        id: '2',
        timestamp: '2026-12-12T10:00:05.000Z',
        payload: {
          type: 'user',
          content: `Configure KiroNebulaCache in src/cache/redis.ts with token ${fakeSecret}`,
          images: [{ data: 'BASE64_IGNORED' }],
          documents: [{ mimeType: 'application/pdf', data: 'PDF_IGNORED' }],
        },
      },
      { id: '3', timestamp: '2026-12-12T10:00:07.000Z', payload: { type: 'assistant', operationType: 'Reasoning', content: 'HIDDEN_THINKING_SKIP_ME' } },
      { id: '4', timestamp: '2026-12-12T10:00:09.000Z', payload: { type: 'tool_call', toolName: 'edit_file', args: { path: 'src/cache/redis.ts' } } },
      { id: '5', timestamp: '2026-12-12T10:00:10.000Z', payload: { type: 'tool_result', content: 'RAW_TOOL_RESULT_SKIP_ME' } },
      { id: '6', timestamp: '2026-12-12T10:00:12.000Z', payload: { type: 'assistant', operationType: 'Say', content: 'Wired KiroNebulaCache with TTL 300s in src/cache/redis.ts.' } },
    ];
    const mainJsonl = path.join(mainDir, 'messages.jsonl');
    fs.writeFileSync(mainJsonl, mainLines.map((o) => JSON.stringify(o)).join('\n') + '\n', 'utf8');

    fs.writeFileSync(path.join(subDir, 'session.json'), JSON.stringify({
      id: 'sub-202',
      rootConversationId: 'main-101',
      title: 'Subagent verification step',
      workspacePaths: [projDir],
      _meta: { kiro: { serverSession: { role: 'workflow-step' } } },
      createdAt: '2026-12-12T10:02:00.000Z',
      lastModifiedAt: '2026-12-12T10:03:00.000Z',
    }), 'utf8');
    fs.writeFileSync(path.join(subDir, 'messages.jsonl'), [
      { id: '1', timestamp: '2026-12-12T10:02:01.000Z', payload: { type: 'user', content: 'Verify cache tests' } },
      { id: '2', timestamp: '2026-12-12T10:02:05.000Z', payload: { type: 'tool_call', toolName: 'run_tests', args: { path: 'test/cache.test.ts' } } },
    ].map((o) => JSON.stringify(o)).join('\n') + '\n', 'utf8');

    const cfg = patchConfig({ customPaths: { kiroSessionsDir: kiroRoot } });

    // 1. First pass indexes both main and subagent sessions
    const r1 = indexKiroSessions(db, { sessionsDir: kiroRoot, exists: true }, cfg, { skipGit: true });
    assert.equal(r1.scanned, 2);
    assert.equal(r1.updated, 2);
    assert.equal(r1.errors, 0);

    // 2. Second pass skips both unchanged files (incremental!)
    const r2 = indexKiroSessions(db, { sessionsDir: kiroRoot, exists: true }, cfg, { skipGit: true });
    assert.equal(r2.scanned, 2);
    assert.equal(r2.updated, 0);
    assert.equal(r2.skipped, 2);

    // Verify parent/subagent linkage
    const mainSess = db.prepare('SELECT * FROM sessions WHERE session_uid = ?').get('kiro:main-101');
    const subSess = db.prepare('SELECT * FROM sessions WHERE session_uid = ?').get('kiro:sub-202');
    assert.ok(mainSess);
    assert.equal(mainSess.is_subagent, 0);
    assert.equal(mainSess.originator, 'Kiro IDE');
    assert.equal(mainSess.model_hint, 'claude-sonnet-4');
    assert.ok(subSess);
    assert.equal(subSess.is_subagent, 1);
    assert.equal(subSess.parent_session_uid, 'kiro:main-101');

    // Verify media markers, secret redaction, skipped noise, and tool_summary
    const turns = readSessionTurns(db, cfg, { sessionUid: 'kiro:main-101', turnFrom: 0, turnTo: 10 });
    assert.equal(turns.ok, true);
    assert.equal(turns.turns.length, 2);
    assert.ok(turns.turns[0].text.includes('[MEDIA_IMAGE]'));
    assert.ok(turns.turns[0].text.includes('[MEDIA_DOC:application/pdf]'));
    assert.ok(!turns.turns[0].text.includes('BASE64_IGNORED'));
    assert.ok(!turns.turns[0].text.includes(fakeSecret), 'Secret token must be redacted');
    assert.equal(turns.turns[1].toolSummary, 'edit_file');

    // Verify trailing standalone tool flush on subagent
    const subTurns = readSessionTurns(db, cfg, { sessionUid: 'kiro:sub-202', turnFrom: 0, turnTo: 10 });
    assert.equal(subTurns.ok, true);
    assert.equal(subTurns.turns.length, 2);
    assert.ok(subTurns.turns[1].text.includes('[tools: run_tests]'));

    // Verify searchMemory finds Kiro hits under sources: ['kiro'] and ignores skipped Reasoning/system text
    const hitRes = searchMemory(db, cfg, { query: 'KiroNebulaCache', sources: ['kiro'], scope: 'all' });
    assert.ok(hitRes.hits.some((h) => h.sessionUid === 'kiro:main-101'));
    const hiddenRes = searchMemory(db, cfg, { query: 'HIDDEN_THINKING_SKIP_ME', sources: ['kiro'], scope: 'all' });
    assert.equal(hiddenRes.hits.length, 0);

    // 3. Incremental append adds ONLY the new turn
    const extraLine = JSON.stringify({
      id: '7',
      timestamp: '2026-12-12T10:06:00.000Z',
      payload: { type: 'assistant', operationType: 'Say', content: 'Added KiroIncrementalMarker882.' },
    }) + '\n';
    fs.appendFileSync(mainJsonl, extraLine, 'utf8');
    const r3 = indexAllSources(db, loadConfig(), { sources: ['kiro'], skipGit: true });
    assert.equal(r3.bySource.kiro.updated, 1);
    assert.equal(r3.bySource.kiro.newTurns, 1);

    const incRes = searchMemory(db, loadConfig(), { query: 'KiroIncrementalMarker882', sources: ['kiro'], scope: 'all' });
    assert.ok(incRes.hits.some((h) => h.sessionUid === 'kiro:main-101'));
  } finally {
    db.close();
    env.cleanup();
  }
});
