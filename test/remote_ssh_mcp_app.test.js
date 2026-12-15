import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { isRemoteSshServerEnv } from '../src/setup.js';
import { createCrossmemServer } from '../src/mcp_server.js';

test('isRemoteSshServerEnv accurately detects SSH and headless remote Linux hosts', () => {
  assert.equal(isRemoteSshServerEnv({ SSH_CONNECTION: '1.2.3.4 50000 5.6.7.8 22' }, 'linux'), true);
  assert.equal(isRemoteSshServerEnv({ ANTIGRAVITY_REMOTE_SSH: '1' }, 'darwin'), true);
  assert.equal(isRemoteSshServerEnv({ CROSSMEM_REMOTE_SSH: '0', SSH_CONNECTION: '1.2.3.4' }, 'linux'), false);
  assert.equal(isRemoteSshServerEnv({ DISPLAY: ':0' }, 'linux'), false);
  assert.equal(isRemoteSshServerEnv({}, 'win32'), false);
});

test('Remote-SSH host automatically exposes official aux_pane MCP App entrypoint even when AGY Features is installed (Issue #20)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-ssh-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  const prevEnv = process.env.CROSSMEM_AGY_MCP_ENTRYPOINTS;
  delete process.env.CROSSMEM_AGY_MCP_ENTRYPOINTS;
  try {
    // 1. Remote-SSH env -> exposes aux_pane entrypoint with hideFloatingComposer: true
    const srvSsh = createCrossmemServer({
      dbPath,
      disableCoreDaemon: true,
      noOpenBrowser: true,
      detectAntigravityFeatures: false,
      env: { SSH_CONNECTION: '10.0.0.2 54321 10.0.0.1 22' },
      platform: 'linux',
    });
    const toolSsh = srvSsh.server._registeredTools?.memory_app_open;
    assert.ok(toolSsh, 'memory_app_open registered');
    const ep = toolSsh._meta?.['com.google.antigravity/ui']?.entrypoints;
    assert.ok(Array.isArray(ep) && ep.length === 1, 'aux_pane entrypoint must be exposed in Remote-SSH');
    assert.equal(ep[0].type, 'aux_pane');
    assert.equal(ep[0].title, 'CrossMem');
    assert.equal(ep[0].hideFloatingComposer, true);
    srvSsh.db.close();
  } finally {
    if (prevEnv !== undefined) process.env.CROSSMEM_AGY_MCP_ENTRYPOINTS = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
