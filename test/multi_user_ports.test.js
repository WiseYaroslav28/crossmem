import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  computeOwnerIdFromKey,
  computeUserPortSetForStep,
  getCandidateUserPortSets,
  isForeignOwnerId,
  LEGACY_PORTS,
  resolveOsUserKey,
  resolveUserPorts,
  USER_PORT_BASE,
} from '../src/user_ports.js';
import {
  getCoreDaemonStatus,
  startCrossmemCoreDaemon,
  stopCoreDaemon,
} from '../src/core_daemon.js';
import { runSelfDiagnostics } from '../src/diagnostics.js';

function mkTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-multiuser-'));
  t.after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });
  return dir;
}

test('resolveUserPorts assigns distinct deterministic 10-port blocks and non-PII ownerIds per OS user', () => {
  const winAlice = resolveUserPorts({
    platform: 'win32',
    env: { USERNAME: 'Alice', USERDOMAIN: 'WORKPC' },
  });
  const winBob = resolveUserPorts({
    platform: 'win32',
    env: { USERNAME: 'Bob', USERDOMAIN: 'WORKPC' },
  });
  const winAliceLower = resolveUserPorts({
    platform: 'win32',
    env: { USERNAME: 'alice', USERDOMAIN: 'workpc' },
  });

  // Case-insensitive stability on Windows
  assert.deepEqual(winAlice, winAliceLower);
  assert.equal(winAlice.isLegacy, false);
  assert.ok(winAlice.agyPort >= USER_PORT_BASE && winAlice.opencodeCdpPort < 49300);
  assert.ok(winBob.agyPort >= USER_PORT_BASE && winBob.opencodeCdpPort < 49300);
  assert.notEqual(winAlice.agyPort, winBob.agyPort);
  assert.notEqual(winAlice.corePort, winBob.corePort);
  assert.notEqual(winAlice.codexCdpPort, winBob.codexCdpPort);
  assert.notEqual(winAlice.ownerId, winBob.ownerId);

  // Zero PII in ownerId (16 lowercase hex chars)
  assert.match(winAlice.ownerId, /^[0-9a-f]{16}$/);
  assert.equal(winAlice.ownerId.includes('alice'), false);
  assert.equal(winAlice.ownerId.includes('workpc'), false);

  // 10-port block offsets stay disjoint and ordered
  assert.equal(winAlice.corePort, winAlice.agyPort + 1);
  assert.equal(winAlice.hudPort, winAlice.agyPort + 2);
  assert.equal(winAlice.codexCdpPort, winAlice.agyPort + 5);
  assert.equal(winAlice.opencodeCdpPort, winAlice.agyPort + 6);

  // Linux & macOS distinct users
  const linuxAlice = resolveUserPorts({ platform: 'linux', env: { USER: 'alice' } });
  const linuxBob = resolveUserPorts({ platform: 'linux', env: { USER: 'bob' } });
  const macAlice = resolveUserPorts({ platform: 'darwin', env: { USER: 'alice' } });
  assert.notEqual(linuxAlice.agyPort, linuxBob.agyPort);
  assert.notEqual(linuxAlice.ownerId, linuxBob.ownerId);
  assert.match(macAlice.ownerId, /^[0-9a-f]{16}$/);

  // Explicit env override wins
  const custom = resolveUserPorts({
    platform: 'win32',
    env: { USERNAME: 'Alice', USERDOMAIN: 'WORKPC', CROSSMEM_DAEMON_PORT: '45123', AGY_CONTROL_PORT: '45122' },
  });
  assert.equal(custom.corePort, 45123);
  assert.equal(custom.agyPort, 45122);

  // Fixed legacy opt-in returns classic 39228..39236
  const legacy = resolveUserPorts({ fixedLegacy: true, env: { USERNAME: 'Alice' } });
  assert.equal(legacy.isLegacy, true);
  assert.equal(legacy.agyPort, LEGACY_PORTS.agyPort);
  assert.equal(legacy.corePort, LEGACY_PORTS.corePort);
  assert.equal(legacy.ownerId, 'legacy-default');
  assert.equal(isForeignOwnerId(winAlice.ownerId, winBob.ownerId), true);
  assert.equal(isForeignOwnerId(winAlice.ownerId, 'legacy-default'), false);
  assert.equal(resolveOsUserKey({ fixedLegacy: true }), '');

  // Candidate probing increments deterministically by +10
  const cands = getCandidateUserPortSets({ userKey: 'win32:workpc\\alice' }, 4);
  assert.equal(cands.length, 4);
  assert.equal(cands[1].basePort, USER_PORT_BASE + ((cands[0].slot + 1) % 1000) * 10);
  assert.equal(computeOwnerIdFromKey('win32:workpc\\alice'), winAlice.ownerId);
});

test('Issue #42: Core Daemon detects foreign OS user on colliding port, steps to next slot, and refuses foreign stop', async (t) => {
  const dirA = mkTempDir(t);
  const dirB = mkTempDir(t);
  const userKeyA = 'win32:rds-host\\alice';
  const userKeyB = 'win32:rds-host\\bob';
  const setA = computeUserPortSetForStep(userKeyA, 0);
  const setB = computeUserPortSetForStep(userKeyB, 0);

  // Start User A on a private ephemeral port, then simulate User B colliding on that exact initial port
  const daemonA = await startCrossmemCoreDaemon({
    port: 0,
    dbPath: path.join(dirA, 'a.db'),
    ownerId: setA.ownerId,
    autoShutdown: false,
    disableCliBroker: true,
    disableKbWatcher: true,
    disableChronicleWatcher: true,
    disableCardVectors: true,
    disableCodexAutoAttach: true,
    skipSkillSync: true,
  });
  t.after(async () => { try { await daemonA.shutdown(); } catch {} });

  // Same owner sees daemonA as running
  const statusSame = await getCoreDaemonStatus(daemonA.port, { ownerId: setA.ownerId });
  assert.equal(statusSame.running, true);
  assert.equal(statusSame.ownerId, setA.ownerId);

  // Foreign owner MUST NOT treat daemonA as its own daemon
  const statusForeign = await getCoreDaemonStatus(daemonA.port, { ownerId: setB.ownerId });
  assert.equal(statusForeign.running, false);
  assert.equal(statusForeign.foreignOwner, true);

  // Foreign owner MUST NOT be able to stop daemonA
  const stopForeign = await stopCoreDaemon(daemonA.port, { ownerId: setB.ownerId });
  assert.equal(stopForeign.ok, false);
  assert.equal(stopForeign.foreignOwner, true);

  // Direct POST /api/daemon/stop with foreign x-crossmem-owner header gets HTTP 403
  const rawStop = await fetch(`http://127.0.0.1:${daemonA.port}/api/daemon/stop`, {
    method: 'POST',
    headers: { 'x-crossmem-owner': setB.ownerId },
  });
  assert.equal(rawStop.status, 403);

  // User B attempting to start on daemonA's occupied port with allowPortStep=true steps cleanly to its own candidate slot
  const daemonB = await startCrossmemCoreDaemon({
    port: daemonA.port,
    allowPortStep: true,
    userKey: userKeyB,
    ownerId: setB.ownerId,
    dbPath: path.join(dirB, 'b.db'),
    autoShutdown: false,
    disableCliBroker: true,
    disableKbWatcher: true,
    disableChronicleWatcher: true,
    disableCardVectors: true,
    disableCodexAutoAttach: true,
    skipSkillSync: true,
  });
  t.after(async () => { try { await daemonB.shutdown(); } catch {} });

  assert.notEqual(daemonB.port, daemonA.port);
  const statusB = await getCoreDaemonStatus(daemonB.port, { ownerId: setB.ownerId });
  assert.equal(statusB.running, true);
  assert.equal(statusB.ownerId, setB.ownerId);

  // Diagnostics for User B probing User A's port must flag foreign_user_port_conflict instead of ok
  const diagForeign = await runSelfDiagnostics({
    hostSource: 'agy',
    corePort: daemonA.port,
    agyPort: 1,
    ownerId: setB.ownerId,
    skipDaemonSpawn: true,
    skipCodexTrustProbe: true,
  });
  const dm = diagForeign.checks.find((c) => c.id === 'daemons');
  assert.equal(dm?.status, 'error');
  assert.ok(String(dm?.detail || '').includes('foreign_user_port_conflict'), `expected foreign_user_port_conflict in ${dm?.detail}`);
});

test('Shared UI defines SVG_ICONS.x for dismiss buttons and /api/status returns non-PII runtimePorts', async (t) => {
  const uiSrc = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'src', 'unified_ui.js'), 'utf8');
  assert.match(uiSrc, /\bx:\s*'<svg\b[^>]*>[\s\S]*?<\/svg>'/, 'SVG_ICONS.x must render a visible close icon');

  const dir = mkTempDir(t);
  const daemon = await startCrossmemCoreDaemon({
    port: 0,
    dbPath: path.join(dir, 'status.db'),
    autoShutdown: false,
    disableCliBroker: true,
    disableKbWatcher: true,
    disableChronicleWatcher: true,
    disableCardVectors: true,
    disableCodexAutoAttach: true,
    skipSkillSync: true,
  });
  t.after(async () => { try { await daemon.shutdown(); } catch {} });

  const resp = await fetch(`http://127.0.0.1:${daemon.port}/api/status?host=agy`);
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.equal(body.ok, true);
  assert.ok(body.runtimePorts && typeof body.runtimePorts === 'object');
  assert.ok(Number.isInteger(body.runtimePorts.corePort) && body.runtimePorts.corePort >= 1024);
  assert.ok(Number.isInteger(body.runtimePorts.agyPort) && body.runtimePorts.agyPort >= 1024);
  assert.match(String(body.runtimePorts.ownerId || ''), /^(?:legacy-default|[0-9a-f]{16})$/);
});
