// Opt-in test of the installed service. Uses only random labels, never opens a chat or database.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { getPaths } from '../src/config.js';

if (!process.argv.includes('--live')) {
  console.log('Use --live to send five synthetic AGY prompts through the running local broker. Uses model quota.');
  process.exit(0);
}
const { port, token, pid } = JSON.parse(readFileSync(join(getPaths().locksDir, 'cli-broker.json'), 'utf8'));
if (!Number.isInteger(port) || port <= 0 || port > 65535 || !token || !pid) throw Error('Invalid broker descriptor');
const model = 'gemini-4-hydrogen-low';
async function request(endpoint, data) {
  const response = await fetch('http://127.0.0.1:' + port + '/' + endpoint, {
    method: data ? 'POST' : 'GET', redirect: 'error',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(data ? 95000 : 4000),
  });
  if (!response.ok) throw Error('Broker HTTP ' + response.status);
  return response.json();
}

const start = Date.now();
const snapshots = [];
async function capture() {
  const status = await request('status');
  const w = status.workers?.agy;
  if (status.pid !== pid || !w || !Number.isInteger(w.activeSessions)) throw Error('Expected an ACP session-aware broker');
  const { pid: workerPid, capacity, active, activeSessions, queued, turnsServed } = w;
  snapshots.push({ ms: Date.now() - start, pid: workerPid, processes: w.slots.filter(s => s.alive).length,
    capacity, active, activeSessions, queued, turnsServed });
  return w;
}
async function probe(index) {
  const key = randomUUID();
  const r = await request('invoke', { runner: 'agy', model, keepWarm: true, timeoutMs: 45000,
    systemPrompt: 'Synthetic smoke test. No tools or commentary. Return only the exact JSON requested.',
    userPrompt: 'Return ' + JSON.stringify({ key }) + ' exactly.' });
  const to = Date.now() - start;
  const { workerSlot, warm, queueMs, setupMs, generationMs } = r;
  return { index, correct: !!r.ok && r.json?.key === key && Object.keys(r.json).length === 1,
    workerSlot, warm, queueMs, setupMs, generationMs, from: to - generationMs, to };
}

const before = await capture();
if (before.active || before.queued || before.capacity < 4) throw Error('The broker needs four free sessions for this test');
const [results] = await Promise.all([
  Promise.all([0, 1, 2, 3].map(probe)), delay(3000).then(capture),
]);
await capture();
const followup = await probe(4);
const after = await capture();
const overlapMs = Math.min(...results.map(r => r.to)) - Math.max(...results.map(r => r.from));
const ok = [...results, followup].every(r => r.correct && r.workerSlot === 1) &&
  overlapMs > 0 && followup.warm && after.alive && !after.active && !after.activeSessions && !after.queued &&
  snapshots.slice(1).every(s => s.pid === after.pid && s.processes === 1) &&
  after.turnsServed - before.turnsServed === 5;
console.log(JSON.stringify({ ok, model, snapshots, results, overlapMs, followup }, null, 2));
if (!ok) process.exitCode = 1;
