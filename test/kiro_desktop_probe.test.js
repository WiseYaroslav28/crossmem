import './isolate-home.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { DEFAULT_CONFIG, findClientExecutable } from '../src/config.js';
import { detectDesktopApps } from '../src/setup.js';

function fixture(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
}

test('Kiro for Windows separates the IDE and CLI with redirected AppData and no PATH entry', () => {
  const home = path.join(os.homedir(), 'kiro-user');
  const env = { LOCALAPPDATA: path.join(home, 'sandbox'), PATH: '' };
  const probe = () => {
    const { detected, desktopDetected, cliDetected } = detectDesktopApps(DEFAULT_CONFIG, {
      findExecutable: id => findClientExecutable(id, { home, env, platform: 'win32' }),
      opencodeDesktopExe: '',
    }).kiro;
    return [detected, desktopDetected, cliDetected];
  };
  const ide = path.join(home, 'AppData', 'Local', 'Programs', 'Kiro', 'Kiro.exe');
  const cli = path.join(home, '.kiro', 'bin', 'kiro-cli.exe');
  fixture(path.join(home, '.kiro', 'settings', 'mcp.json'));
  assert.deepEqual(probe(), [false, false, false]);
  fixture(cli);
  assert.deepEqual(probe(), [true, false, true]);
  fixture(ide);
  assert.deepEqual(probe(), [true, true, true]);
  fs.unlinkSync(cli);
  assert.deepEqual(probe(), [true, true, false]);
});

test('a running Windows Core sees a newly installed Kiro IDE during a cached PATH miss', {
  skip: process.platform !== 'win32',
}, t => {
  const before = { PATH: process.env.PATH, ProgramFiles: process.env.ProgramFiles };
  t.after(() => Object.assign(process.env, before));
  process.env.PATH = '';
  process.env.ProgramFiles = path.join(os.homedir(), 'temp-programs');
  const probe = () => detectDesktopApps(DEFAULT_CONFIG, { opencodeDesktopExe: '' }).kiro;
  assert.equal(probe().detected, false);
  fixture(path.join(process.env.LOCALAPPDATA, 'Programs', 'Kiro', 'Kiro.exe'));
  assert.equal(probe().desktopDetected, true);
  assert.equal(probe().cliDetected, false);
});
