import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_CONFIG } from '../src/config.js';
import { listChronicleCardsByPlanes, reassignSessionProject, saveChronicleCard } from '../src/chronicle.js';
import { openDatabase } from '../src/db.js';
import {
  indexAntigravitySessions,
  listAntigravitySideChats,
  lookupAntigravityDisplayTitle,
  lookupAntigravitySideParent,
} from '../src/parsers/antigravity.js';

test('AGY display titles are redacted and bound to the exact parent and /btw UUID', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-btw-title-'));
  const file = path.join(tmp, 'conversation_summaries.db');
  const db = new DatabaseSync(file);
  const main = '11111111-1111-4111-8111-111111111111';
  const side = '22222222-2222-4222-8222-222222222222';
  const other = '33333333-3333-4333-8333-333333333333';
  const read = (id) => lookupAntigravityDisplayTitle(id, file);
  const varint = (n) => n < 128 ? [n] : [128 | (n & 127), ...varint(n >>> 7)];
  const field = (n, data) => {
    const bytes = Buffer.from(data);
    return Buffer.concat([Buffer.from([...varint(n * 8 + 2), ...varint(bytes.length)]), bytes]);
  };
  const branch = (id, title) => field(18, Buffer.concat([field(1, id), field(2, title)]));
  try {
    db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, raw_summary BLOB);' +
            'CREATE TABLE conversation_parents(conversation_id TEXT PRIMARY KEY, parent_id TEXT);');
    const summary = db.prepare('INSERT OR REPLACE INTO conversation_summaries VALUES (?, ?)');
    const parent = db.prepare('INSERT OR REPLACE INTO conversation_parents VALUES (?, ?)');
    const key = 'sk-' + 'x'.repeat(32);
    parent.run(side, main);
    summary.run(main, Buffer.concat([
      field(1, 'Главный чат'), Buffer.from([16, 128, 1]),
      field(15, Buffer.concat([branch(other, 'Other branch'), branch(side, 'Selected ' + key)])),
    ]));
    assert.equal(read(main), 'Главный чат');
    assert.equal(read(side), 'Selected [REDACTED:OPENAI_KEY]');
    assert.equal(read(other), '', 'A child record without a matching parent link is insufficient');
    parent.run(side, other);
    summary.run(other, Buffer.concat([field(1, 'Wrong parent'), field(15, branch(main, 'Wrong child'))]));
    assert.equal(read(side), '', 'Never fall back to the parent title or a sibling');
    summary.run(main, field(1, 'a'.repeat(180)));
    assert.match(read(main), /^a{140}…/);
    for (const invalid of [Buffer.from([10, 127, 65]), field(1, [255]), Buffer.alloc(256 * 1024 + 1), 'plain text']) {
      summary.run(main, invalid);
      assert.equal(read(main), '');
    }
  } finally {
    db.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

function writeMiniTranscript(brainDir, convId, promptText, tsIso) {
  const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  const tPath = path.join(logsDir, 'transcript.jsonl');
  fs.writeFileSync(tPath, [
    JSON.stringify({ type: 'USER_INPUT', source: 'USER_EXPLICIT', created_at: tsIso, content: `<USER_REQUEST>${promptText}</USER_REQUEST>` }),
    JSON.stringify({ type: 'PLANNER_RESPONSE', created_at: tsIso, response: `Answered: ${promptText}` }),
  ].join('\n') + '\n', 'utf8');
  return tPath;
}

test('/btw side-question parent detection, native & manual project inheritance, and per-chat Plane 1 focus', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-btw-test-'));
  const brainDir = path.join(tmp, 'brain');
  const summariesDb = path.join(tmp, 'conversation_summaries.db');
  const cmDbPath = path.join(tmp, 'memory.db');
  const cfgPath = path.join(tmp, 'config.json');

  const main1 = '11111111-1111-4111-8111-111111111111';
  const side1 = '22222222-2222-4222-8222-222222222222';
  const side1b = '33333333-3333-4333-8333-333333333333';
  const sub1 = '44444444-4444-4444-8444-444444444444';
  const main2 = '55555555-5555-4555-8555-555555555555';
  const side2 = '66666666-6666-4666-8666-666666666666';

  try {
    // 1. Create synthetic AntiGravity conversation_summaries.db with conversation_parents
    const adb = new DatabaseSync(summariesDb);
    adb.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT DEFAULT '',
        workspace_uris TEXT DEFAULT '',
        last_modified_time TEXT DEFAULT '',
        parent_conversation_id TEXT DEFAULT '',
        project_id TEXT DEFAULT '',
        agent_name TEXT DEFAULT '',
        nesting_depth INTEGER DEFAULT 0
      );
      CREATE TABLE conversation_parents (
        conversation_id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL
      ) WITHOUT ROWID;
    `);
    adb.prepare(`
      INSERT INTO conversation_summaries(conversation_id, title, workspace_uris, last_modified_time, parent_conversation_id, project_id, agent_name, nesting_depth)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(main1, 'Alpha Project Main', '["file:///work/alpha-app"]', '2026-12-11 10:00:00', '', 'proj-alpha-uuid', '', 0);
    adb.prepare(`
      INSERT INTO conversation_summaries(conversation_id, title, workspace_uris, last_modified_time, parent_conversation_id, project_id, agent_name, nesting_depth)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sub1, '', '', '2026-12-11 10:01:00', main1, 'proj-alpha-uuid', 'browser', 1);
    adb.prepare(`
      INSERT INTO conversation_summaries(conversation_id, title, workspace_uris, last_modified_time, parent_conversation_id, project_id, agent_name, nesting_depth)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(main2, 'Video Editing Main', '', '2026-12-11 11:00:00', '', 'outside-of-project', '', 0);

    // `/btw` edges (absent from conversation_summaries, present in conversation_parents!)
    adb.prepare('INSERT INTO conversation_parents(conversation_id, parent_id) VALUES (?, ?)').run(side1, main1);
    adb.prepare('INSERT INTO conversation_parents(conversation_id, parent_id) VALUES (?, ?)').run(side1b, side1);
    adb.prepare('INSERT INTO conversation_parents(conversation_id, parent_id) VALUES (?, ?)').run(side2, main2);
    // Also add subagent row to ensure subagents are strictly excluded from `/btw` list
    adb.prepare('INSERT INTO conversation_parents(conversation_id, parent_id) VALUES (?, ?)').run(sub1, main1);
    adb.close();

    // Verify lookupAntigravitySideParent & listAntigravitySideChats
    const pSide1 = lookupAntigravitySideParent(side1, summariesDb);
    assert.ok(pSide1);
    assert.equal(pSide1.parentId, main1);
    assert.equal(pSide1.rootParentId, main1);
    assert.equal(pSide1.parentProjectId, 'proj-alpha-uuid');
    assert.equal(pSide1.parentWorkspaceUri, 'file:///work/alpha-app');

    const pSide1b = lookupAntigravitySideParent(side1b, summariesDb);
    assert.ok(pSide1b);
    assert.equal(pSide1b.parentId, side1);
    assert.equal(pSide1b.rootParentId, main1);
    assert.equal(pSide1b.parentProjectId, 'proj-alpha-uuid');

    assert.equal(lookupAntigravitySideParent(main1, summariesDb), null);
    assert.equal(lookupAntigravitySideParent(sub1, summariesDb), null, 'Subagents must never be treated as /btw');
    assert.deepEqual(listAntigravitySideChats(main1, summariesDb), [side1]);

    // 2. Write transcripts for main & /btw chats and index them
    writeMiniTranscript(brainDir, main1, 'Build auth middleware', '2026-12-11T10:00:00.000Z');
    writeMiniTranscript(brainDir, side1, 'Quick side question about JWT', '2026-12-11T10:05:00.000Z');
    writeMiniTranscript(brainDir, main2, 'Edit YouTube intro timeline', '2026-12-11T11:00:00.000Z');
    writeMiniTranscript(brainDir, side2, 'Check release notes v1.8.2', '2026-12-11T11:10:00.000Z');

    const db = openDatabase(cmDbPath);
    const cfg = structuredClone(DEFAULT_CONFIG);
    try {
      const idxRes = indexAntigravitySessions(db, { brainDir, summariesDb, projectsDir: path.join(tmp, 'no-projects') }, cfg, { skipGit: true });
      assert.equal(idxRes.errors, 0);

      const sMain1 = db.prepare('SELECT project_key, parent_session_uid, is_subagent FROM sessions WHERE session_uid = ?').get(`agy:${main1}`);
      const sSide1 = db.prepare('SELECT project_key, parent_session_uid, is_subagent FROM sessions WHERE session_uid = ?').get(`agy:${side1}`);
      assert.equal(sMain1.project_key, 'agy:proj-alpha-uuid');
      assert.equal(sSide1.project_key, 'agy:proj-alpha-uuid', '/btw branch must automatically inherit native parent project');
      assert.equal(sSide1.parent_session_uid, `agy:${main1}`);
      assert.equal(sSide1.is_subagent, 0);

      const sMain2Before = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ?').get(`agy:${main2}`);
      const sSide2Before = db.prepare('SELECT project_key, parent_session_uid FROM sessions WHERE session_uid = ?').get(`agy:${side2}`);
      assert.equal(sMain2Before.project_key, 'global-unassigned');
      assert.equal(sSide2Before.project_key, 'global-unassigned');
      assert.equal(sSide2Before.parent_session_uid, `agy:${main2}`);

      // Create an unassigned card inside side2 before parent is manually linked
      saveChronicleCard(db, cfg, {
        projectKey: 'global-unassigned',
        sessionUid: `agy:${side2}`,
        scopeSessionUid: `agy:${side2}`,
        source: 'agy',
        title: 'Release v1.8.2 Checklist',
        kind: 'topic',
        state: 'foreground_active',
        turnSeq: 10,
      });

      // 3. Manually link parent main2 to a project -> side2 MUST automatically inherit it!
      const reRes = reassignSessionProject(db, cfg, {
        sessionUid: `agy:${main2}`,
        targetProjectKey: 'Studio Launch Project',
        createManual: true,
        configPath: cfgPath,
      });
      assert.equal(reRes.ok, true);
      assert.equal(reRes.propagatedSideChats, 1);

      const sSide2After = db.prepare('SELECT project_key, manual_project_lock FROM sessions WHERE session_uid = ?').get(`agy:${side2}`);
      assert.equal(sSide2After.project_key, reRes.projectKey, '/btw child must inherit parent manual project link');
      assert.equal(sSide2After.manual_project_lock, 0);

      // Re-run incremental index (unchanged files -> fast-skip path): side2 must retain inherited project!
      indexAntigravitySessions(db, { brainDir, summariesDb, projectsDir: path.join(tmp, 'no-projects') }, cfg, { skipGit: true });
      const sSide2Reindexed = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ?').get(`agy:${side2}`);
      assert.equal(sSide2Reindexed.project_key, reRes.projectKey);

      // 4. Add a main2 card + a pinned project rule into the shared project and verify:
      //    - Each chat keeps ONLY its own active card + pinned rules in Plane 1 (zero unprompted leakage!)
      //    - The other parallel chat's unpinned active card sits cleanly in Plane 2 (brief background)
      //    - Pre-Turn Radar can lift the foreign chat's card into Plane 1 the moment it's relevant!
      saveChronicleCard(db, cfg, {
        projectKey: reRes.projectKey,
        sessionUid: `agy:${main2}`,
        source: 'agy',
        title: 'YouTube Intro Cut & Narration',
        kind: 'topic',
        state: 'foreground_active',
        turnSeq: 11,
      });
      saveChronicleCard(db, cfg, {
        projectKey: reRes.projectKey,
        sessionUid: `agy:${main2}`,
        source: 'agy',
        title: 'No digit 4 in version numbers',
        kind: 'decision',
        state: 'foreground_active',
        pinned: true,
        turnSeq: 11,
      });

      const pMain2 = listChronicleCardsByPlanes(db, { projectKey: reRes.projectKey, sessionUid: `agy:${main2}`, cfg, scope: 'project' });
      const pSide2 = listChronicleCardsByPlanes(db, { projectKey: reRes.projectKey, sessionUid: `agy:${side2}`, cfg, scope: 'project' });

      assert.deepEqual(
        pMain2.plane1.map((c) => c.title).sort(),
        ['No digit 4 in version numbers', 'YouTube Intro Cut & Narration'].sort(),
        'Main chat Plane 1 keeps its own active card + pinned project rule without foreign unpinned leak'
      );
      assert.equal(pMain2.plane2.some((c) => c.title === 'Release v1.8.2 Checklist'), true, 'Side chat unpinned card sits in Main chat Plane 2 background');

      assert.deepEqual(
        pSide2.plane1.map((c) => c.title).sort(),
        ['No digit 4 in version numbers', 'Release v1.8.2 Checklist'].sort(),
        '/btw branch Plane 1 keeps its own active card + pinned project rule without foreign unpinned leak'
      );
      assert.equal(pSide2.plane2.some((c) => c.title === 'YouTube Intro Cut & Narration'), true, 'Main chat unpinned card sits in /btw Plane 2 background');
    } finally {
      db.close();
    }
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});
