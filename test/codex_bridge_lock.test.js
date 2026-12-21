import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { saveChronicleCard } from '../src/chronicle.js';
import {
  acquireCodexBridgeLock,
  acquireCodexLaunchLock,
  attachCodexCdpTopbar,
  readCodexBridgeOwner,
} from '../src/codex_launcher.js';
import { submitBugReportToWorker } from '../src/diagnostics.js';
import { recordAntigravityLiveModels } from '../src/model_metadata.js';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('saveChronicleCard uses BEGIN IMMEDIATE at top level so concurrent DB handles avoid SQLITE_BUSY_SNAPSHOT', () => {
  const dir = makeTempDir('cm-savecard-imm-');
  const dbPath = path.join(dir, 'memory.db');
  const dbA = openDatabase(dbPath);
  const dbB = openDatabase(dbPath);
  try {
    const cfg = { chronicle: {} };
    const base = {
      action: 'upsert',
      kind: 'handoff',
      checkpoint: true,
      projectKey: 'proj-concurrent',
      source: 'codex',
      sessionUid: 'codex:sess-concurrent',
      scopeSessionUid: 'codex:sess-concurrent',
      enforceScopeSessionUid: 'codex:sess-concurrent',
      title: 'Handoff: Concurrent save',
      fullText: 'Verified full checkpoint text',
      layer2Summary: 'Brief',
    };

    const r1 = saveChronicleCard(dbA, cfg, { ...base, actor: 'user:codex' });
    assert.equal(r1.ok, true);
    assert.equal(dbA.isTransaction, false);
    const savedBase = { ...base, projectKey: r1.card.projectKey };

    // Interleave a second connection right after a write on the first, plus verify nested SAVEPOINT works.
    const r2 = saveChronicleCard(dbB, cfg, { ...savedBase, fullText: 'Updated checkpoint text', actor: 'user:codex' });
    assert.equal(r2.ok, true);
    assert.equal(r2.card.layer3.fullText, 'Updated checkpoint text');
    assert.equal(dbB.isTransaction, false);

    // Nested transaction inside an outer BEGIN IMMEDIATE still uses SAVEPOINT cleanly.
    dbA.exec('BEGIN IMMEDIATE');
    try {
      const r3 = saveChronicleCard(dbA, cfg, { ...savedBase, fullText: 'Nested savepoint text', actor: 'user:codex' });
      assert.equal(r3.ok, true);
      assert.equal(dbA.isTransaction, true);
      const bad = saveChronicleCard(dbA, cfg, { action: 'upsert', kind: 'topic', title: '', projectKey: r1.card.projectKey, actor: 'user:codex' });
      assert.equal(bad.ok, false);
      assert.equal(dbA.isTransaction, true);
      dbA.exec('COMMIT');
    } catch (err) {
      try { dbA.exec('ROLLBACK'); } catch {}
      throw err;
    }
    assert.equal(dbA.isTransaction, false);
  } finally {
    try { dbA.close(); } catch {}
    try { dbB.close(); } catch {}
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

test('Codex launch and CDP bridge locks enforce single cross-process owner and recover stale dead-PID locks', async () => {
  const locksDir = makeTempDir('cm-codex-locks-');
  try {
    const port = 49235;
    const alivePids = new Set([1001, 1002]);
    const isAlive = (pid) => alivePids.has(pid);

    // 1. Launch lock blocks rapid second launcher PID while first is alive
    const l1 = acquireCodexLaunchLock(port, { locksDir, selfPid: 1001, isAlive });
    assert.equal(l1.acquired, true);
    const l2 = acquireCodexLaunchLock(port, { locksDir, selfPid: 1002, isAlive });
    assert.equal(l2.acquired, false);
    assert.equal(l2.ownerPid, 1001);

    // Dead PID lock is automatically recovered
    alivePids.delete(1001);
    const l3 = acquireCodexLaunchLock(port, { locksDir, selfPid: 1002, isAlive });
    assert.equal(l3.acquired, true);
    l3.release();

    // 2. CDP bridge lock blocks a second OS process from attaching via attachCodexCdpTopbar
    alivePids.add(1001);
    const b1 = acquireCodexBridgeLock(port, 'core-daemon', { locksDir, selfPid: 1001, isAlive });
    assert.equal(b1.acquired, true);
    const owner = readCodexBridgeOwner(port, { locksDir, isAlive });
    assert.equal(owner?.pid, 1001);
    assert.equal(owner?.ownerKind, 'core-daemon');

    const dupAttach = await attachCodexCdpTopbar({
      port,
      locksDir,
      selfPid: 1002,
      isAlive,
      bridgeOwner: 'standalone',
    });
    assert.equal(dupAttach.ok, false);
    assert.equal(dupAttach.alreadyAttachedExternal, true);
    assert.equal(dupAttach.ownerPid, 1001);

    // Same PID can replace its own bridge lock; releasing older handle must not delete newer token
    const b1Renewed = acquireCodexBridgeLock(port, 'core-daemon', { locksDir, selfPid: 1001, isAlive });
    assert.equal(b1Renewed.acquired, true);
    b1.release();
    assert.equal(readCodexBridgeOwner(port, { locksDir, isAlive })?.pid, 1001);
    b1Renewed.release();
    assert.equal(readCodexBridgeOwner(port, { locksDir, isAlive }), null);
  } finally {
    try { fs.rmSync(locksDir, { recursive: true, force: true }); } catch {}
  }
});

test('submitBugReportToWorker deduplicates 3 concurrent identical submissions into a single POST', async () => {
  const dir = makeTempDir('cm-report-dedupe-');
  const reportsPath = path.join(dir, 'submitted-reports.json');
  try {
    const diag = {
      ok: true,
      overall: 'error',
      hostSource: 'codex',
      env: { product: 'crossmem', crossmemVersion: '1.12.25-beta.1', hostSource: 'codex', os: 'win32', arch: 'x64', node: process.version },
      checks: [
        { id: 'daemons', status: 'error', summary: 'Codex panel connection issues', detail: 'lost' },
        { id: 'sqlite', status: 'ok', summary: 'SQLite healthy', detail: 'ok' },
      ],
      recentErrors: [],
    };
    let fetchCalls = 0;
    const mockFetch = async (_url, init) => {
      fetchCalls++;
      await new Promise((r) => setTimeout(r, 80));
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          reportId: body.reportId,
          repo: 'WiseYaroslav28/crossmem',
          issueNumber: 99,
          issueUrl: 'https://github.com/WiseYaroslav28/crossmem/issues/99',
          replyToken: 'tok-99',
          deliveredVia: ['github-issue'],
        }),
      };
    };

    const [r1, r2, r3] = await Promise.all([
      submitBugReportToWorker(diag, { workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report', userNote: 'compact failed', reportsPath, fetchImpl: mockFetch }),
      submitBugReportToWorker(diag, { workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report', userNote: 'compact failed', reportsPath, fetchImpl: mockFetch }),
      submitBugReportToWorker(diag, { workerUrl: 'https://api.crossmem-reports.workers.dev/v1/report', userNote: 'compact failed', reportsPath, fetchImpl: mockFetch }),
    ]);

    assert.equal(fetchCalls, 1, '3 simultaneous identical submissions must execute only 1 POST');
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r3.ok, true);
    assert.equal([r1, r2, r3].filter((r) => r.deduplicated).length, 2);
    assert.equal(r1.issueNumber, 99);
    assert.equal(r2.issueNumber, 99);
    assert.equal(r3.issueNumber, 99);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

test('writeAgyModelsCacheAtomic cleans up its temp file if renameSync fails', () => {
  const dir = makeTempDir('cm-agy-cache-tmp-');
  // Point agyCachePath at a directory path so fs.renameSync(file, dir) throws EISDIR/EPERM across OSes
  const blockingDir = path.join(dir, 'agy_models_cache.json');
  fs.mkdirSync(blockingDir, { recursive: true });
  try {
    const res = recordAntigravityLiveModels([{ id: 'gemini-helium-medium', label: 'Gemini Helium' }], { agyCachePath: blockingDir });
    assert.equal(res.ok, false);
    const leftoverTmp = fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'));
    assert.deepEqual(leftoverTmp, [], 'failed atomic rename must not leave stale .tmp files behind');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});
