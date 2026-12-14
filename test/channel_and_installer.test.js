import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildChannelMarkerUrls,
  collectDetectedIdeKeys,
  getOsChannelKey,
  isAgyBundledInstall,
  recordReleaseChannelMarkers,
  RELEASE_CHANNEL_MARKERS,
  resolveReleaseAssetInfo,
} from '../src/updater.js';

test('resolveReleaseAssetInfo isolates crossmem-bundle from direct CrossMem tarballs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-upd-chan-'));
  try {
    const bundleDir = path.join(tmp, 'antigravity-features-v2', 'crossmem-bundle');
    const directDir = path.join(tmp, '.crossmem', 'app');
    const parentAutoDir = path.join(tmp, 'custom-toolkit');
    const nestedCmDir = path.join(parentAutoDir, 'cm-runtime');
    fs.mkdirSync(bundleDir, { recursive: true });
    fs.mkdirSync(directDir, { recursive: true });
    fs.mkdirSync(nestedCmDir, { recursive: true });
    fs.writeFileSync(path.join(parentAutoDir, 'localization_injected.js'), '// stub\n');
    fs.writeFileSync(path.join(parentAutoDir, 'crossmem_bridge.js'), '// stub\n');

    assert.equal(isAgyBundledInstall(bundleDir), true);
    assert.equal(isAgyBundledInstall(directDir), false);
    assert.equal(isAgyBundledInstall(nestedCmDir), true);

    const bundledInfo = resolveReleaseAssetInfo({ repoRoot: bundleDir, targetVer: '1.8.2', platform: 'darwin' });
    assert.equal(bundledInfo.bundled, true);
    assert.equal(bundledInfo.channel, 'agy-bundle');
    assert.equal(bundledInfo.osKey, 'mac');
    assert.equal(bundledInfo.tarballName, 'crossmem-agy-bundle-v1.8.2.tar.gz');
    assert.ok(bundledInfo.assetUrl.endsWith('/v1.8.2/crossmem-agy-bundle-v1.8.2.tar.gz'));

    const directInfo = resolveReleaseAssetInfo({ repoRoot: directDir, targetVer: 'v1.8.2', platform: 'win32' });
    assert.equal(directInfo.bundled, false);
    assert.equal(directInfo.channel, 'direct');
    assert.equal(directInfo.osKey, 'win');
    assert.equal(directInfo.tarballName, 'crossmem-v1.8.2.tar.gz');
    assert.ok(directInfo.assetUrl.endsWith('/v1.8.2/crossmem-v1.8.2.tar.gz'));

    assert.equal(getOsChannelKey('win32'), 'win');
    assert.equal(getOsChannelKey('darwin'), 'mac');
    assert.equal(getOsChannelKey('linux'), 'linux');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});

test('channel markers cover direct/bundled OS, IDE & AGY-via-CrossMem cleanly with zero PII', async () => {
  const knownSet = new Set(RELEASE_CHANNEL_MARKERS);

  const directUrls = buildChannelMarkerUrls({
    tag: '1.8.2',
    osKey: 'win',
    bundled: false,
    ides: ['codex', 'antigravity', 'claude', 'unknown-ide'],
  });
  assert.deepEqual(directUrls.map((x) => x.name).sort(), [
    'channel-direct-ide-antigravity.json',
    'channel-direct-ide-claude.json',
    'channel-direct-ide-codex.json',
    'channel-direct-os-win.json',
  ]);
  for (const u of directUrls) {
    assert.ok(knownSet.has(u.name), `Unknown marker: ${u.name}`);
    assert.equal(u.url.includes('?'), false, 'Marker URL must contain zero query params');
  }

  const agyUrls = buildChannelMarkerUrls({
    tag: 'v1.8.2',
    osKey: 'mac',
    bundled: true,
    ides: ['antigravity', 'codex', 'claude'],
  });
  assert.deepEqual(agyUrls.map((x) => x.name).sort(), [
    'channel-agy-ide-claude.json',
    'channel-agy-ide-codex.json',
    'channel-agy-os-mac.json',
  ]);
  for (const u of agyUrls) assert.ok(knownSet.has(u.name));

  const convUrls = buildChannelMarkerUrls({ tag: 'v1.8.2', onlyAgyViaCrossmem: true });
  assert.deepEqual(convUrls.map((x) => x.name), ['channel-agy-via-crossmem.json']);

  const detected = collectDetectedIdeKeys({
    codex: { detected: true },
    claude: { desktopDetected: false, codeDetected: true },
    antigravity: { detected: true },
  });
  assert.deepEqual(detected, ['codex', 'claude', 'antigravity']);
  assert.deepEqual(collectDetectedIdeKeys({ claude: { codeHistoryAvailable: true, mcpConfigured: true } }), []);

  // Respect opt-out env guard
  const prevNoPing = process.env.CROSSMEM_NO_CHANNEL_PING;
  process.env.CROSSMEM_NO_CHANNEL_PING = '1';
  let called = 0;
  try {
    const skipped = await recordReleaseChannelMarkers({
      tag: 'v1.8.2',
      osKey: 'linux',
      bundled: false,
      ides: ['codex'],
      fetchFn: async () => { called++; return { ok: true, status: 200 }; },
    });
    assert.equal(skipped.skipped, true);
    assert.equal(called, 0);
  } finally {
    if (prevNoPing === undefined) delete process.env.CROSSMEM_NO_CHANNEL_PING;
    else process.env.CROSSMEM_NO_CHANNEL_PING = prevNoPing;
  }

  // Mock fetch execution with forceForTest
  const hitUrls = [];
  const res = await recordReleaseChannelMarkers({
    tag: 'v1.8.2',
    osKey: 'linux',
    bundled: false,
    ides: ['codex'],
    forceForTest: true,
    fetchFn: async (url) => {
      hitUrls.push(url);
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
    },
  });
  assert.equal(res.skipped, false);
  assert.equal(hitUrls.length, 2);
  assert.ok(hitUrls.some((u) => u.endsWith('/v1.8.2/channel-direct-os-linux.json')));
  assert.ok(hitUrls.some((u) => u.endsWith('/v1.8.2/channel-direct-ide-codex.json')));
});

test('install.ps1, install.sh, INSTALL.md & release.yml match unified entry point and all channel markers', () => {
  const ps1 = fs.readFileSync(new URL('../install.ps1', import.meta.url), 'utf8');
  const sh = fs.readFileSync(new URL('../install.sh', import.meta.url), 'utf8');
  const md = fs.readFileSync(new URL('../INSTALL.md', import.meta.url), 'utf8');
  const wf = fs.readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');

  assert.equal(sh.includes('\r\n'), false, 'install.sh must keep LF line endings');
  for (const [name, content] of [['install.ps1', ps1], ['install.sh', sh]]) {
    assert.ok(content.includes('[Y/n]'), `${name} should default to full AntiGravity UI [Y/n]`);
    assert.ok(content.includes('CROSSMEM_INSTALL_AGY_UI'), `${name} should support CROSSMEM_INSTALL_AGY_UI override`);
    assert.ok(content.includes('channel-ping'), `${name} should invoke channel-ping`);
    assert.ok(content.includes('--agy-via-crossmem'), `${name} should mark AGY-via-CrossMem upgrades`);
  }
  assert.ok(md.includes('--agy-via-crossmem'), 'INSTALL.md should mention channel-ping --agy-via-crossmem');
  for (const marker of RELEASE_CHANNEL_MARKERS) {
    assert.ok(wf.includes(marker), `release.yml must generate marker asset ${marker}`);
  }
});
