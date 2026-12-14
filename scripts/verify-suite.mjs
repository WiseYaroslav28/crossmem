// Local paired checkout check. It never starts either real service.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const core = fileURLToPath(new URL('../', import.meta.url));
const agy = path.resolve(core, '..', 'antigravity-features-v2');
for (const file of ['build.cjs', 'test/native-shell.html', 'test/server-memory.test.mjs']) {
  if (!fs.existsSync(path.join(agy, file))) throw Error('Missing paired checkout file: ' + path.join(agy, file));
}
const chrome = [
  process.env.CHROME_PATH, process.env.CROSSMEM_TEST_CHROMIUM,
  ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
    .filter(Boolean).map(base => path.join(base, 'Google/Chrome/Application/chrome.exe')),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(p => p && fs.existsSync(p));
if (!chrome) throw Error('Set CHROME_PATH to a local Chrome or Chromium executable.');
const env = { ...process.env, CROSSMEM_REQUIRE_AGY: '1', CHROME_PATH: chrome, CROSSMEM_TEST_CHROMIUM: chrome };
// Each test file is a Node process and can start real worker or browser
// children. Bound both checkouts, including on high core-count desktops.
const concurrency = process.env.CROSSMEM_TEST_CONCURRENCY || '1';
if (!/^[1-4]$/.test(concurrency)) throw Error('CROSSMEM_TEST_CONCURRENCY must be 1, 2, 3 or 4.');
const testLimit = '--test-concurrency=' + concurrency;

function run(cwd, ...args) {
  console.log(path.basename(cwd), 'node', ...args);
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
run(core, 'scripts/build-mcp-app.mjs', '--check');
run(agy, 'build.cjs', '--check');
run(agy, 'build.cjs', '--offline', '--check');
run(core, '--import', './test/isolate-home.js', '--test', testLimit, 'test/*.test.js');
const featuresTests = fs.readdirSync(path.join(agy, 'test'))
  .filter(name => /\.test\.[cm]?js$/.test(name)).sort().map(name => 'test/' + name);
run(agy, '--test', testLimit, ...featuresTests);
run(core, 'scripts/test-shared-ui.mjs');
run(core, 'scripts/test-panel-layout.mjs');
run(core, 'scripts/test-quota-ui.mjs');
run(core, 'scripts/test-search-ui.mjs');
run(core, 'scripts/test-project-memory.mjs');
run(core, 'scripts/test-wrapped-ui.mjs');
