import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startHotCliBroker, stopHotCliBroker } from '../src/cli_pool.js';

function home(t) {
  const prev = process.env.CROSSMEM_HOME;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'cm-hot-owner-'));
  process.env.CROSSMEM_HOME = tmp;
  t.after(() => {
    stopHotCliBroker();
    if (prev === undefined) delete process.env.CROSSMEM_HOME;
    else process.env.CROSSMEM_HOME = prev;
    fs.rmSync(tmp, { recursive:true, force:true });
  });
  return path.join(tmp, 'locks', 'cli-broker.json');
}

test('repeated starts join one broker and stop during bind cannot resurrect a worker', async t => {
  const file = home(t);
  const opening = startHotCliBroker();
  stopHotCliBroker();
  assert.equal((await opening).ok, false);
  assert.equal(fs.existsSync(file),false);
  const results = await Promise.all(Array.from({length:16}, () => startHotCliBroker()));
  assert.equal(new Set(results.map(r => r.port)).size, 1);
  assert.ok(results[0].ok);
  assert.equal(JSON.parse(fs.readFileSync(file)).port,results[0].port);
});

test('two desktop clients starting on a cold profile publish a single owner', { timeout: 12000 }, async t => {
  const file = home(t);
  const url = new URL('../src/cli_pool.js', import.meta.url).href;
  const script = `
    import { startHotCliBroker, stopHotCliBroker } from ${JSON.stringify(url)};
    process.on('message', async action => {
      if (action === 'bind') {
        const { pid, port, ok } = await startHotCliBroker();
        process.send({ pid, port, ok });
      } else { stopHotCliBroker(); process.disconnect(); }
    });
    process.send('ready');
  `;
  const clients = Array.from({ length:2 }, () => spawn(process.execPath, ['--input-type=module','-e',script],
    { windowsHide: true, stdio: ['ignore','ignore','inherit','ipc'] }));
  t.after(() => { for (const c of clients) if (c.exitCode === null) c.kill(); });
  await Promise.all(clients.map(c => once(c, 'message')));
  const results = await Promise.all(clients.map(async c => {
    const response = once(c, 'message');
    c.send('bind');
    return (await response)[0];
  }));
  assert.equal(results[0].ok,true);
  assert.deepEqual(results[0],results[1]);
  assert.equal(JSON.parse(fs.readFileSync(file)).pid, results[0].pid);
  for (const c of clients.sort((a,b) => Number(a.pid === results[0].pid) - Number(b.pid === results[0].pid))) {
    const done = once(c, 'exit');
    c.send('stop');
    await done;
    assert.equal(fs.existsSync(file), c.pid !== results[0].pid);
  }
});
