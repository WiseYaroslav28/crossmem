import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCrossmemHostBridge } from '../src/codex_launcher.js';
import { buildChronicleShowcase, buildDeltaShowcase, saveChronicleCard } from '../src/chronicle.js';
import { DEFAULT_CONFIG, getPaths, saveConfig } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { resolveProjectKey } from '../src/project_key.js';
import { readLatestCodexHookExecution } from '../src/setup.js';

test('Codex CLI → actual context, skipped turn, edited card on repeated prompt and native compact', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-codex-delivery-'));
  const previous = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = path.join(tmp, '.crossmem');
  t.after(() => {
    if (previous == null) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = previous;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  });
  const cfg = {
    ...DEFAULT_CONFIG,
    profiles: {},
    chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn', provider: 'off', recordEnabled: false },
  };
  saveConfig(cfg);
  const { dbPath, locksDir } = getPaths();
  const db = openDatabase(dbPath);
  const bridge = createCrossmemHostBridge({ db, dbPath, config: cfg, hostSource: 'codex' });
  const projectKey = upsertProject(db, resolveProjectKey(tmp, { skipGit: true }), cfg);
  const sessionUid = 'codex:delivery';
  const preview = (extra = {}) => bridge.handle('getContextPreview', { sessionUid, projectKey, ...extra });
  const snapshot = (uid = sessionUid) => JSON.parse(fs.readFileSync(path.join(locksDir, 'hook-last-context.json'), 'utf8'))[uid];
  const lastEmpty = () => JSON.parse(fs.readFileSync(path.join(locksDir, 'codex-hook-empty.json'), 'utf8'));
  const assertTiming = (entry) => {
    assert.ok(entry.startedAt > 0 && entry.startedAt <= entry.ts);
    for (const key of ['durationMs', 'waitingMs', 'radarMs', 'semanticMs']) {
      assert.ok(Number.isInteger(entry[key]) && entry[key] >= 0, key);
    }
    assert.ok(entry.durationMs >= entry.waitingMs);
    assert.ok(entry.durationMs >= entry.radarMs);
    assert.equal(entry.semanticMs, 0); // no external inference in this test
  };
  const assertDelivery = (text, kind, turnId, uid) => {
    const entry = snapshot(uid);
    assertTiming(entry);
    assert.equal(entry.turnId, turnId);
    assert.equal(entry.packageKind, kind);
    assert.equal(entry.rendered, text);
    assert.equal(entry.contentSha256, createHash('sha256').update(text, 'utf8').digest('hex'));
    return entry;
  };
  const run = (prompt, event = 'UserPromptSubmit', session_id = 'delivery', turn_id, extra = {}) => {
    const bin = fileURLToPath(new URL('../bin/crossmem.js', import.meta.url));
    const stdout = execFileSync(process.execPath, ['--no-warnings', bin, 'hook', '--event', event, '--source', 'codex'], {
      input: JSON.stringify({ session_id, cwd: tmp, hook_event_name: event, prompt, turn_id, ...extra }),
      cwd: tmp, encoding: 'utf8', windowsHide: true, timeout: 20000,
      env: { ...process.env, HOME: tmp, USERPROFILE: tmp, CODEX_HOME: path.join(tmp, 'codex'),
        CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_INTERNAL_CALL: '', CROSSMEM_SKIP_SEMANTIC_RADAR: '1' },
    });
    const result = JSON.parse(stdout);
    if (!result.hookSpecificOutput) {
      assert.deepEqual(result, {});
      return '';
    }
    assert.equal(result.hookSpecificOutput.hookEventName, event);
    return result.hookSpecificOutput.additionalContext;
  };
  try {
    for (const id of ['delivery', 'neighbor']) {
      db.prepare(`INSERT INTO sessions(session_uid,source,native_id,title,project_key,file_path,
        turn_count,is_subagent,started_at,last_activity_at) VALUES(?,'codex',?,'Demo',?,'',2,0,'2026-01-01','2026-01-02')`)
        .run('codex:' + id, id, projectKey);
    }
    const card = { sessionUid, projectKey, source: 'codex', kind: 'decision', title: 'Approve prototype Alpha',
      layer2Summary: 'Use the Alpha prototype for this project.' };
    const saved = await bridge.handle('saveCard', card);
    assert.equal(saved.ok, true, saved.error);
    assert.equal((await preview()).lastInjected, null);
    const first = run('Continue', 'UserPromptSubmit', 'delivery', 'turn-1');
    assert.match(first, /Alpha/);
    const original = assertDelivery(first, 'full', 'turn-1');
    assert.equal(original.waitingMs, 0);
    assert.equal(original.digest, original.contentSha256.slice(0, 16));
    const receipt = (await preview()).lastInjected;
    assert.equal(receipt.rendered, first);
    assert.equal(receipt.sessionUid, sessionUid);
    assert.equal(receipt.queryPreview, 'Continue');
    assert.equal((await preview({ sessionUid: 'codex:neighbor' })).lastInjected, null);
    assert.equal((await preview({ projectKey: 'other' })).lastInjected, null);
    assert.equal((await preview({ sessionUid: '' })).lastInjected, null);
    assert.equal(run('Review', 'UserPromptSubmit', 'delivery', 'turn-2'), '');
    const empty = lastEmpty();
    assert.equal(empty.reason, 'skip-unchanged');
    assert.equal(empty.turnId, 'turn-2');
    assertTiming(empty);
    assert.doesNotMatch(JSON.stringify(empty), /Review|delivery|contentSha256|rendered|queryPreview/);
    const retained = assertDelivery(first, 'full', 'turn-1');
    assert.equal(retained.startedAt, original.startedAt);
    assert.equal(retained.durationMs, original.durationMs);
    const skipped = (await preview()).lastInjected;
    assert.equal(skipped.rendered, first);
    assert.equal(skipped.queryPreview, 'Continue');
    assert.equal(skipped.skippedUnchanged, true);
    assert.equal(skipped.lastCheck.reason, 'skip-unchanged');
    assert.equal(skipped.lastCheck.event, 'UserPromptSubmit');
    assert.ok(skipped.lastCheck.durationMs >= 0);
    assert.equal(skipped.lastCheck.ts, skipped.lastCheckedTs);
    assert.equal(skipped.turnId, 'turn-1');
    assert.equal(skipped.hostEvidence.status, 'unverified');
    assert.equal(readLatestCodexHookExecution(locksDir).ts, receipt.ts);
    const edited = await bridge.handle('saveCard', { card: { ...card, topicId: saved.card.topicId,
      expectedVersion: saved.card.version, title: 'Approve prototype Bravo', layer2Summary: 'Use Bravo instead.' } });
    assert.equal(edited.ok, true, edited.error);
    const pending = await preview();
    assert.equal(pending.lastInjected.rendered, first);
    assert.match(pending.currentRendered, /Bravo/);
    // A writer in this same temporary session forces the real bounded wait.
    const lockHash = createHash('sha1').update(sessionUid).digest('hex').slice(0, 12);
    const lockPath = path.join(locksDir, 'write-' + lockHash + '.lock');
    fs.writeFileSync(lockPath, JSON.stringify({ startedAt: Date.now(), pid: 0 }));
    const delta = run('Review', 'UserPromptSubmit', 'delivery', 'turn-3');
    fs.unlinkSync(lockPath);
    assert.match(delta, /Bravo/);
    const updated = assertDelivery(delta, 'delta', 'turn-3');
    assert.ok(updated.waitingMs >= 1200);
    assert.notEqual(updated.digest, updated.contentSha256.slice(0, 16));
    assert.equal((await preview()).lastInjected.rendered, delta);
    const compact = run('', 'PostCompact', 'local:delivery', 'unsafe/id\nignored');
    assert.match(compact, /Bravo/);
    assertDelivery(compact, 'post_compact', undefined);
    assert.equal((await preview()).lastInjected.rendered, compact);
    assert.equal(readLatestCodexHookExecution(locksDir).event, 'PostCompact:compact');
    const codex = path.join(tmp, 'codex');
    fs.mkdirSync(codex, { recursive: true });
    fs.writeFileSync(path.join(codex, '.codex-global-state.json'), JSON.stringify({
      'local-projects': { native: { id: 'native', rootPaths: [tmp] } },
      'thread-project-assignments': { fresh: { projectId: 'native' } },
      'projectless-thread-ids': ['unassigned'],
    }));
    upsertProject(db, { projectKey: 'codex:native', label: 'Native' }, cfg);
    await bridge.handle('saveCard', { projectKey: 'codex:native', title: 'Native project only', source: 'codex' });
    const fresh = run('', 'SessionStart', 'fresh');
    assert.match(fresh, /Native project only/);
    assertDelivery(fresh, 'session', undefined, 'codex:fresh');
    assert.equal(run('', 'SessionStart', 'unassigned'), '');
    assert.equal(lastEmpty().reason, 'no_cards');
    assertTiming(lastEmpty());
    assert.deepEqual(Object.keys(lastEmpty()).sort(),
      ['durationMs', 'event', 'radarMs', 'reason', 'semanticMs', 'startedAt', 'ts', 'waitingMs']);
    assert.equal(run('', 'SessionStart', 'agy:foreign'), '');
    assert.equal(run('', 'SessionStart', '', 'x'.repeat(129)), '');
    assert.equal(lastEmpty().reason, 'unknown_chat');
    assert.equal(lastEmpty().turnId, undefined);
    for (let i = 0; i < 65; i++) {
      saveChronicleCard(db, cfg, { ...card, title: 'Большая тема ' + i + ' 🌿', pinned: true,
        layer2Summary: 'Сверить параметры ' + i, layer3: { fullText: 'BEGIN' + 'ячейка '.repeat(300) + 'END' } });
    }
    const opts = { hostSource: 'codex', sessionUid, workspace: projectKey, preset: 'balanced', stablePrefix: true };
    const base = buildChronicleShowcase(db, cfg, opts);
    assert.ok(Buffer.byteLength(base.rendered) > 10000);
    const wire = buildChronicleShowcase(db, cfg, { ...opts, transportHost: 'codex' });
    const verifyWire = (v) => {
      assert.ok(Buffer.byteLength(v.rendered) <= 9400);
      assert.match(v.rendered, /Большая тема/);
      assert.match(v.rendered, /memory_showcase/);
      assert.equal((v.rendered.match(/BEGIN/g) || []).length, (v.rendered.match(/END/g) || []).length);
      for (const [key, hash] of Object.entries(v.injectedVersions)) {
        if (hash !== 'old') assert.ok(v.rendered.includes('### [' + key + ']'));
      }
    };
    verifyWire(wire);
    const post = run('', 'PostCompact');
    assert.equal(post, wire.rendered);
    const packed = assertDelivery(post, 'post_compact', undefined);
    assert.deepEqual(packed.coverage, wire.coverage);
    assert.deepEqual((await preview()).lastInjected.coverage, wire.coverage);
    assert.deepEqual(new Set(Object.values(packed.coverage).flat()), new Set(Object.keys(wire.tocMap)));
    assert.equal(packed.coverage.omitted.length, 0);
    for (const id of Object.keys(wire.tocMap)) assert.ok(post.includes('[' + id + ']'));
    const versions = Object.fromEntries(Object.keys(wire.tocMap).map(id => [id, 'old']));
    const budget = { hardTokenBudget: 50000, softTokenBudget: 50000 };
    assert.ok(Buffer.byteLength(buildDeltaShowcase(base, versions, {}, budget).rendered) > 10000);
    const deltaWire = buildDeltaShowcase(wire, versions, {}, budget);
    verifyWire(deltaWire);
    assert.equal(buildChronicleShowcase(db, cfg, opts).rendered, base.rendered);
    // An explicit reference must outrank many recent pinned cards.
    const focused = run('Revisit Approve prototype Bravo', 'UserPromptSubmit', 'neighbor', 'turn-focused');
    assert.ok(Buffer.byteLength(focused) <= 9400);
    assert.match(focused, /Use Bravo instead\./);

    // Both checkpoints are shared across the project. The sibling is newer,
    // but native compact must restore the chat in which the user clicked.
    const checkpoint = (uid, body, fact, compactText) => {
      const result = saveChronicleCard(db, cfg, {
        projectKey, source: 'codex', sessionUid: uid, scopeSessionUid: '', kind: 'handoff',
        checkpoint: true, title: 'Handoff: ' + uid, state: 'foreground_active',
        layer2Summary: 'Short heading', fullText: body, compactText, canonFacts: [fact], skipAutoMirror: true,
      });
      assert.ok(result.ok, result.error);
      assert.equal(result.card.scopeSessionUid, '');
      return result.card.topicId;
    };
    const fact = 'Never delete the sealed folder.';
    const main = checkpoint(sessionUid, 'Start. ' + 'Background. '.repeat(137) +
      '\n- **[rule] Storage** — ' + fact + '\nFull tail after 1200.', 'Storage: ' + fact);
    const sibling = checkpoint('codex:neighbor', 'Other branch only.', 'Other decision.');
    assert.match(buildChronicleShowcase(db, cfg, { ...opts, focusItemId: sibling }).rendered, /Other branch only/);
    for (const event of ['PostCompact', 'SessionStart']) {
      const text = run('', event, 'delivery', undefined, { trigger: 'compact' });
      assert.ok(Buffer.byteLength(text) <= 9400);
      assert.ok(text.indexOf(main) >= 0 && text.indexOf(main) < text.indexOf('Большая тема'));
      assert.match(text, /Full tail after 1200/);
      assert.equal(text.split(fact).length, 2, 'do not duplicate an approved statement in body and facts');
      assert.ok(!text.includes(sibling));
      assert.doesNotMatch(text, /Other branch only|Other decision/);
      assert.ok(snapshot().coverage.full.includes(main));
    }
    checkpoint(sessionUid, 'Body too large. '.repeat(820), 'Tail fact from structured data.');
    const over = run('', 'PostCompact');
    assert.match(over, /Tail fact from structured data/);
    assert.ok(snapshot().coverage.summary.includes(main));
    assert.ok(Buffer.byteLength(over) <= 9400);
    const approved = 'Approved brief.\n' + 'Important detail. '.repeat(100) + 'After L2.';
    checkpoint(sessionUid, approved + '\n## Подробности\nDo not inject this.', 'Approved brief.', approved);
    const restored = run('', 'PostCompact');
    assert.ok(restored.includes(approved));
    assert.doesNotMatch(restored, /Do not inject this/);
    const focusedCheckpoint = buildChronicleShowcase(db, cfg, { ...opts, focusItemId: main });
    assert.match(focusedCheckpoint.rendered, /Do not inject this/);
    const continuation = run('Continue');
    assert.doesNotMatch(continuation, /Other branch only|Other decision|Do not inject this/);
    assert.ok(!continuation.includes(sibling));
    const oversized = saveChronicleCard(db, cfg, { ...card, checkpoint: true, kind: 'handoff',
      title: 'Long approved checkpoint', fullText: 'Long. '.repeat(2100),
      canonFacts: ['Fact header ' + 'long clause '.repeat(910) + 'fact footer', 'A short final fact.'],
      skipAutoMirror: true });
    assert.ok(oversized.ok, oversized.error);
    const subset = run('', 'PostCompact');
    assert.ok(Buffer.byteLength(subset) <= 9400);
    assert.doesNotMatch(subset, /Fact header|fact footer/);
    assert.match(subset, /A short final fact/);
    assert.match(subset, /Missing facts: 1/);
    const overflowFile = path.join(tmp, '.crossmem', 'compact-handoff.md');
    assert.ok(fs.existsSync(overflowFile), 'oversized Codex PostCompact checkpoint writes full overflow handoff file');
    assert.match(fs.readFileSync(overflowFile, 'utf8'), /Long\. Long\./);
    assert.ok(subset.includes('compact-handoff.md'), 'PostCompact hook directs Codex to read full overflow handoff file');
  } finally {
    bridge.close();
    db.close();
  }
});

test('AntiGravity 2.0 nested protobuf HookArgs injects mandatory release rules once and skips mid-turn invocationNum > 1', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-agy-hookargs-'));
  const previous = process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME = path.join(tmp, '.crossmem');
  t.after(() => {
    if (previous == null) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = previous;
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  });
  const cfg = {
    ...DEFAULT_CONFIG,
    profiles: {},
    chronicle: { ...DEFAULT_CONFIG.chronicle, injectMode: 'every_turn', provider: 'off', recordEnabled: false, radarSemantic: false },
  };
  saveConfig(cfg);
  const { dbPath } = getPaths();
  const db = openDatabase(dbPath);
  try {
    const projectKey = upsertProject(db, resolveProjectKey(tmp, { skipGit: true }), cfg);
    saveChronicleCard(db, cfg, {
      projectKey,
      source: 'agy',
      sessionUid: 'agy:nested-1',
      kind: 'decision',
      moduleTag: 'release-rules',
      pinned: true,
      epistemicStatus: 'user_canon',
      state: 'foreground_active',
      title: 'Жёсткое правило нумерации версий: без 4, 13, 17 и 666',
      layer2Summary: 'Пропускать цифру 4, 13, 17 и 666 в любом сегменте версии.',
      skipAutoMirror: true,
    });
    const bin = fileURLToPath(new URL('../bin/crossmem.js', import.meta.url));
    const callAgy = (invocationNum) => JSON.parse(execFileSync(
      process.execPath,
      ['--no-warnings', bin, 'hook', '--event', 'PreInvocation', '--source', 'agy'],
      {
        input: JSON.stringify({
          common: {
            conversationId: 'nested-1',
            workspacePaths: [tmp],
            lastUserInput: '<USER_REQUEST>Подготовь следующий релиз</USER_REQUEST>',
          },
          preInvocationHookArgs: { invocationNum, initialNumSteps: 1 },
        }),
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, HOME: tmp, USERPROFILE: tmp, CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_INTERNAL_CALL: '', CROSSMEM_SKIP_SEMANTIC_RADAR: '1' },
      }
    ).trim());
    const turn1 = callAgy(1);
    assert.match(turn1.injectSteps?.[0]?.systemMessage?.systemMessage || '', /Пропускать цифру 4, 13, 17 и 666/);
    const midTurn = callAgy(2);
    assert.deepEqual(midTurn, {});
    const onCompactCmd = JSON.parse(execFileSync(
      process.execPath,
      ['--no-warnings', bin, 'hook', '--event', 'PreInvocation', '--source', 'agy'],
      {
        input: JSON.stringify({
          common: {
            conversationId: 'nested-1',
            workspacePaths: [tmp],
            lastUserInput: '<USER_REQUEST>/compact PRIORITY & FILTER MAP: Keep exact details...</USER_REQUEST>',
          },
          preInvocationHookArgs: { invocationNum: 1, initialNumSteps: 1 },
        }),
        encoding: 'utf8',
        windowsHide: true,
        env: { ...process.env, HOME: tmp, USERPROFILE: tmp, CROSSMEM_NO_AUTO_SYNC: '1', CROSSMEM_INTERNAL_CALL: '', CROSSMEM_SKIP_SEMANTIC_RADAR: '1' },
      }
    ).trim());
    assert.deepEqual(onCompactCmd, {}, 'PreInvocation must skip Radar injection on native /compact command itself');
  } finally {
    db.close();
  }
});
