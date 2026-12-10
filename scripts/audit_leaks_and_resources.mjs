#!/usr/bin/env node
/**
 * Pre-Release Leak, Resource & Version Policy Audit Gate for CrossMem + AntiGravity Features.
 *
 * Verifies:
 *  1) Cultural Lucky Version Policy (NO digit `4`, `13`, `17`, or `666` in any numeric version segment)
 *  2) Zero-duplicate-MCP Hot CLI worker flag + dynamic MSIX/cross-OS Codex alias discovery
 *  3) Isolated Core Daemon 150-request load test: bounded RSS delta, live health telemetry, zero leftover locks
 *  4) Cross-process ONNX indexing mutex contention & cleanup
 *  5) Local hygiene snapshot (stale %TEMP%\cm-cx-* count)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acquireOnnxIndexLock,
  getOnnxIndexLockStatus,
  releaseOnnxIndexLock,
  startCrossmemCoreDaemon,
} from '../src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CROSSMEM_ROOT = path.resolve(__dirname, '..');
const AGY_ROOT = path.resolve(CROSSMEM_ROOT, '..', 'antigravity-features-v2');

const FORBIDDEN_NUMS = new Set(['13', '17', '666']);

export function checkLuckyVersion(ver, label = 'version') {
  const nums = String(ver || '').match(/\d+/g) || [];
  if (!nums.length) throw new Error(`[${label}] Empty version string: "${ver}"`);
  for (const seg of nums) {
    if (seg.includes('4') || FORBIDDEN_NUMS.has(seg)) {
      throw new Error(`[${label}] Forbidden version "${ver}" (segment "${seg}" violates no-4/13/17/666 policy)`);
    }
  }
  return true;
}

async function main() {
  const results = [];
  const pass = (name, detail) => {
    results.push({ name, ok: true, detail });
    console.log(`PASS  ${name} — ${detail}`);
  };
  const fail = (name, err) => {
    results.push({ name, ok: false, detail: String(err?.message || err) });
    console.error(`FAIL  ${name} — ${String(err?.message || err)}`);
  };

  // 1. Cultural Lucky Version Policy across both repos
  try {
    const cmPkg = JSON.parse(fs.readFileSync(path.join(CROSSMEM_ROOT, 'package.json'), 'utf8'));
    checkLuckyVersion(cmPkg.version, 'crossmem/package.json');
    let agySummary = 'not-present';
    const agyVerPath = path.join(AGY_ROOT, 'version.json');
    if (fs.existsSync(agyVerPath)) {
      const agyVer = JSON.parse(fs.readFileSync(agyVerPath, 'utf8'));
      const agyPkg = JSON.parse(fs.readFileSync(path.join(AGY_ROOT, 'package.json'), 'utf8'));
      checkLuckyVersion(agyVer.version, 'antigravity-features-v2/version.json');
      checkLuckyVersion(agyPkg.version, 'antigravity-features-v2/package.json');
      if (agyVer.crossmemVersion) checkLuckyVersion(agyVer.crossmemVersion, 'version.json.crossmemVersion');
      assert.equal(agyVer.version, agyPkg.version, 'version.json and package.json must match');
      agySummary = `agy=${agyVer.version}, pinned-cm=${agyVer.crossmemVersion || 'none'}`;
    }
    pass('1. Lucky Version Policy', `crossmem=${cmPkg.version}, ${agySummary}`);
  } catch (err) {
    fail('1. Lucky Version Policy', err);
  }

  // 2. Zero-duplicate-MCP worker & dynamic alias guard
  try {
    const cliPoolSrc = fs.readFileSync(path.join(CROSSMEM_ROOT, 'src', 'cli_pool.js'), 'utf8');
    assert.ok(cliPoolSrc.includes('--include-default-customizations=false'), 'Missing --include-default-customizations=false in cli_pool.js');
    const launcherSrc = fs.readFileSync(path.join(CROSSMEM_ROOT, 'src', 'codex_launcher.js'), 'utf8');
    assert.ok(launcherSrc.includes('windowsHide: false'), 'Direct GUI exe spawn must keep windowsHide: false');
    assert.ok(!launcherSrc.includes("method: 'app-execution-alias'"), 'Must NEVER launch MSIX Codex via chatgpt-desktop.exe alias');
    assert.ok(!launcherSrc.includes("Command 'cmd.exe'"), 'Visible cmd.exe fallback must remain removed');
    pass('2. Worker & Launcher Guards', '0-MCP agy worker + real MSIX app/ChatGPT.exe launcher (no alias/SW_HIDE)');
  } catch (err) {
    fail('2. Worker & Launcher Guards', err);
  }

  // 3. Isolated Core Daemon 150-request memory & leak load test
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-audit-'));
  const prevHome = process.env.CROSSMEM_HOME;
  const prevNoSync = process.env.CROSSMEM_NO_AUTO_SYNC;
  process.env.CROSSMEM_HOME = tmpHome;
  process.env.CROSSMEM_NO_AUTO_SYNC = '1';
  let daemon = null;
  try {
    daemon = await startCrossmemCoreDaemon({
      port: 0,
      writeLock: true,
      autoShutdown: false,
      disableCliBroker: true,
      disableAutoUpdate: true,
      disableCodexAutoAttach: true,
      disableOrphanReaper: true,
      skipSkillSync: true,
      resourceWatchdogIntervalMs: 60_000,
    });

    const beforeRes = await fetch(`${daemon.url}/api/daemon/health`);
    assert.equal(beforeRes.status, 200);
    const beforeJson = await beforeRes.json();
    assert.ok(beforeJson.health && typeof beforeJson.health.rssMB === 'number', 'GET /api/daemon/health must expose health telemetry');
    const rssStart = beforeJson.health.rssMB;

    // 150 sequential requests across core routes (health, leases, vectors status, bookmarks)
    const routes = ['/api/daemon/health', '/api/daemon/leases', '/api/vectors/status', '/api/bookmarks'];
    for (let i = 0; i < 150; i++) {
      const r = await fetch(`${daemon.url}${routes[i % routes.length]}`);
      assert.equal(r.status, 200, `Request #${i} to ${routes[i % routes.length]} returned ${r.status}`);
      await r.arrayBuffer();
    }

    const afterRes = await fetch(`${daemon.url}/api/daemon/health`);
    const afterJson = await afterRes.json();
    const rssEnd = afterJson.health.rssMB;
    const rssDelta = rssEnd - rssStart;
    assert.ok(rssDelta < 45, `RSS grew too much under 150 requests: +${rssDelta} MB (${rssStart} -> ${rssEnd} MB)`);
    assert.ok(rssEnd < 260, `Isolated Core Daemon RSS too high: ${rssEnd} MB`);

    const telPath = path.join(tmpHome, 'locks', 'health-telemetry.json');
    assert.ok(fs.existsSync(telPath), 'health-telemetry.json must be written by watchdog');
    const tel = JSON.parse(fs.readFileSync(telPath, 'utf8'));
    assert.equal(tel.pid, process.pid);

    await daemon.shutdown();
    daemon = null;
    const lockPath = path.join(tmpHome, 'locks', 'core-daemon.lock');
    assert.ok(!fs.existsSync(lockPath), 'core-daemon.lock must be removed cleanly on shutdown');

    pass('3. Core Daemon 150-Req Load & Leak Test', `RSS ${rssStart} MB -> ${rssEnd} MB (delta ${rssDelta >= 0 ? '+' : ''}${rssDelta} MB), telemetry OK, clean shutdown`);
  } catch (err) {
    fail('3. Core Daemon 150-Req Load & Leak Test', err);
    if (daemon) { try { await daemon.shutdown(); } catch {} }
  }

  // 4. Cross-process ONNX indexing mutex test
  try {
    const h1 = await acquireOnnxIndexLock('audit-a', { modelProfile: 'gemma-300m', lockWaitMs: 0 });
    assert.equal(h1.acquired, true);
    const st = getOnnxIndexLockStatus();
    assert.equal(st.locked, true);
    assert.equal(st.owner, 'audit-a');
    const h2 = await acquireOnnxIndexLock('audit-b', { modelProfile: 'gemma-300m', lockWaitMs: 0 });
    assert.equal(h2.acquired, false);
    assert.equal(h2.deferred, true);
    assert.equal(h2.lockedByPid, process.pid);
    assert.equal(releaseOnnxIndexLock(h1), true);
    assert.equal(getOnnxIndexLockStatus().locked, false);
    pass('4. Cross-Process ONNX Lock', 'Exclusive lock acquired, concurrent holder deferred cleanly, lock released');
  } catch (err) {
    fail('4. Cross-Process ONNX Lock', err);
  } finally {
    if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prevHome;
    if (prevNoSync === undefined) delete process.env.CROSSMEM_NO_AUTO_SYNC;
    else process.env.CROSSMEM_NO_AUTO_SYNC = prevNoSync;
    try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch {}
  }

  // 5. Temp hygiene snapshot
  try {
    const staleDirs = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('cm-cx-'));
    assert.ok(staleDirs.length <= 3, `Too many leftover %TEMP%/cm-cx-* dirs: ${staleDirs.length}`);
    pass('5. Temp Hygiene', `stale cm-cx-* dirs = ${staleDirs.length}`);
  } catch (err) {
    fail('5. Temp Hygiene', err);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\nLEAK & RESOURCE AUDIT SUMMARY: ${results.length - failed.length}/${results.length} PASS`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
