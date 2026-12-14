#!/usr/bin/env node
// Offline inspection of old Codex checkpoints assembled by the AGY worker.
// No app hooks, writes to memory.db, indexing or automatic context injection.
// node scripts/recover-checkpoints.mjs --session codex:<uuid> HND-XXXXXXXX ... [--export-candidates]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { compileCompactInstructions } from '../src/compact.js';
import { getPaths } from '../src/config.js';
import { redactText } from '../src/redactor.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const windowMs = 180_000;
const validId = /^HND-[0-9A-F]{8}$/;
const codexSession = /^codex:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const workerName = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.db$/;
function check(ok) {
  if (!ok) throw new Error('Evidence missing, changed or ambiguous');
}

// Read a single expected field from the archived step protobuf. Never search
// the blob for arbitrary JSON, which may be another chat or an internal trace.
function field(bytes, number) {
  check(Buffer.isBuffer(bytes));
  let offset = 0, value;
  function integer() {
    let n = 0;
    for (let scale = 1; scale <= 2 ** 49 && offset < bytes.length; scale *= 128) {
      const byte = bytes[offset++];
      n += (byte & 127) * scale;
      if (byte < 128 && Number.isSafeInteger(n)) return n;
    }
    throw new Error('Invalid worker field');
  }
  while (offset < bytes.length) {
    const key = integer(), wire = key % 8;
    check(key >= 8 && [0, 1, 2, 5].includes(wire));
    let data;
    if (wire === 0) data = integer();
    else {
      const length = wire === 2 ? integer() : wire === 1 ? 8 : 4;
      check(length <= bytes.length - offset);
      data = bytes.subarray(offset, offset + length);
      offset += length;
    }
    if (Math.floor(key / 8) === number) {
      check(value === undefined);
      value = data;
    }
  }
  check(value !== undefined);
  return value;
}

function readPlan(file, created, sessionUid) {
  // Only finished, standalone worker snapshots. No WAL recovery or writable sidecars.
  check(!['-wal', '-journal'].some(ext => fs.existsSync(file + ext)));
  const uri = pathToFileURL(file);
  uri.search = '?immutable=1&mode=ro';
  const worker = new DatabaseSync(uri.href, { readOnly: true });
  let steps;
  try {
    steps = worker.prepare('SELECT idx,step_type,step_format,step_payload FROM steps ORDER BY idx LIMIT 3').all();
  } finally { worker.close(); }
  check(steps.length === 2 && steps.every((s, i) =>
    s.idx === i && s.step_type === 14 + i && s.step_format === 0));
  const [input, output] = steps.map(s => Buffer.from(s.step_payload));
  const generated = field(field(field(output, 5), 1), 1) * 1000;
  check(generated <= created && created - generated <= windowMs);
  const utf8 = new TextDecoder('utf8', { fatal: true });
  const prompt = utf8.decode(field(field(input, 19), 2));
  const sessions = [...prompt.matchAll(/^Session: .*$/gm)];
  const windows = [...prompt.matchAll(/^Active context window: \d+ turns \(#(\d+)\.\.#(\d+),/gm)];
  check(prompt.startsWith('[CROSSMEM_INTERNAL]') && sessions.length === 1 &&
    sessions[0][0].startsWith('Session: [codex] (' + sessionUid + ', branch: -)') && windows.length === 1);
  const answer = field(output, 20), raw = field(answer, 1);
  check(raw.equals(field(answer, 8)));
  const plan = JSON.parse(utf8.decode(raw));
  const sources = new Map();
  for (const [, n, role, line] of prompt.matchAll(/^\[#(\d+) (user|assistant)\] (.*)$/gm)) {
    check(!sources.has(+n));
    sources.set(+n, { role, line });
  }
  return { plan, sources, from: +windows[0][1], to: +windows[0][2], sha256: hash(raw), worker: path.basename(file) };
}

function verifyCandidate(row, sessionUid, evidence, message) {
  const { plan, sources, from, to, worker, sha256 } = evidence;
  check(row.title === 'Checkpoint: ' + plan.summary_headline.trim().slice(0, 96));
  const refs = new Set(), theses = [];
  const normalize = s => s.trim().replace(/\s+/g, ' ');
  for (const th of plan.theses) {
    if (th.recommended_mode === 'drop') continue;
    check(['keep', 'brief'].includes(th.recommended_mode));
    const text = th.recommended_mode === 'keep' ? th.detail : th.brief_line;
    check(typeof text === 'string' && text.trim() && Array.isArray(th.turn_refs) && th.turn_refs.length);
    for (const n of th.turn_refs) {
      check(Number.isSafeInteger(n) && n >= from && n <= to);
      if (refs.has(n)) continue;
      const src = sources.get(n), turn = message.get(sessionUid, n);
      check(src && turn && src.role === turn.role && normalize(src.line) &&
        normalize(turn.text).startsWith(normalize(src.line).slice(0, 38)));
      refs.add(n);
    }
    theses.push({ id: th.id, title: th.title, tag: th.tag, recommendedMode: th.recommended_mode,
      detail: redactText(text), briefLine: redactText(th.brief_line), turnRefs: th.turn_refs });
  }
  // The legacy file list was enriched at save time. Only use the header
  // actually stored in this card, never the project's current state.
  const lines = row.layer2_summary.split('\n');
  const projectLabel = lines[2].match(/^> Проект: \*\*(.+?)\*\*/)?.[1];
  check(projectLabel && lines[4].startsWith('**Ключевые файлы:** '));
  const linkedFiles = lines[4].slice('**Ключевые файлы:** '.length).replaceAll('\x60', '').split(', ');
  const { handoffMarkdown } = compileCompactInstructions({
    sessionUid, sessionSource: 'codex', projectKey: row.project_key, projectLabel,
    headline: plan.summary_headline, theses, chronicleSnapshot: { linkedFiles },
  });
  const text = redactText(handoffMarkdown.trim());
  check(text.length >= 3200 && redactText(text.slice(0, 3200), { maxLen: 1200 }) === row.layer2_summary);
  return {
    stats: { id: row.topic_id, matched: 1200, chars: text.length, topics: theses.length, references: refs.size, sha256 },
    worker, text, links: theses.map(t => ({ title: redactText(t.title), refs: t.turnRefs })),
  };
}

export function reconstruct({ db, workersDir, sessionUid, ids }) {
  check(codexSession.test(sessionUid) && ids.length && ids.every(id => validId.test(id)) && new Set(ids).size === ids.length);
  const project = db.prepare("SELECT project_key FROM sessions WHERE session_uid=? AND source='codex'").get(sessionUid);
  const topic = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id=? AND project_key=?');
  const message = db.prepare('SELECT role,text FROM messages WHERE session_uid=? AND turn_index=?');
  const files = fs.readdirSync(workersDir, { withFileTypes: true })
    .filter(f => f.isFile() && workerName.test(f.name))
    .map(f => path.join(workersDir, f.name))
    .map(file => ({ file, mtime: fs.statSync(file).mtimeMs }));
  return ids.map(id => {
    const row = topic.get(id, project?.project_key);
    check(row && row.kind === 'handoff' && row.version === 1 && row.created_at === row.updated_at &&
      !row.scope_session_uid && !row.last_session_uid && !row.last_source && !JSON.parse(row.layer3_json).fullText &&
      row.source_anchors_json === '[]' && row.layer2_summary.slice(1200) === '… [truncated 2000 chars]' &&
      row.layer2_summary.split('\n')[2].includes('Источник: **[codex]** \x60' + sessionUid + '\x60'));
    const created = Date.parse(row.created_at), candidates = [];
    for (const { file, mtime } of files) {
      if (Math.abs(mtime - created) > windowMs) continue;
      try {
        const evidence = readPlan(file, created, sessionUid);
        candidates.push(verifyCandidate(row, sessionUid, evidence, message));
      } catch { /* Other jobs may have finished in this time window. */ }
    }
    check(candidates.length === 1);
    return candidates[0];
  });
}

function render(sessionUid, reports) {
  const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CrossMem · Реконструкция точек продолжения</title>
<style>
body{max-width:800px;margin:auto;padding:20px;font:16px/1.6 system-ui,sans-serif;color:#192e34;overflow-wrap:anywhere}
section{margin:26px 0;border-top:1px solid #bfced2}h1,h2{line-height:1.25}
summary{cursor:pointer;font-weight:600;color:#096958}pre{white-space:pre-wrap;font:inherit}
li{margin-top:8px}small{color:#506064}
</style>
<h1>Реконструкция точек продолжения</h1>
<p>Частный отчёт по чату <code>${escape(sessionUid)}</code>. Первые 1 200 символов каждой точки совпали с сохранённым текстом.
Далее показана реконструкция по предложению модели. Последующие ручные правки, исключения и заметки неизвестны.
Восстановленный текст может содержать темы, которые вы позднее убрали. Проверьте его перед использованием.</p>
<p>CrossMem не менял карточки и не добавлял этот отчёт в контекст. Тезисы с отметкой drop исключены.
Для brief приведена только краткая версия. В списке источников указаны номера сообщений в этом чате.
Чтобы открыть сообщение, передайте его номер в turnFrom и turnTo инструмента memory_read_turns вместе с sessionUid выше.</p>
${reports.map(({ stats, worker, text, links }) => `<section>
<h2>${escape(stats.id)}</h2>
<p>${stats.chars} символов · ${stats.topics} тезисов · ${stats.references} сообщений</p>
<details><summary>Открыть предложение модели и источники</summary>
<pre>${escape(text)}</pre>
<h3>Сообщения по темам</h3>
<ul>${links.map(t => `<li>${escape(t.title)} · ${t.refs.map(n => '#' + n).join(', ')}</li>`).join('')}</ul>
<small>Архив CrossMem · ${escape(worker)} · шаг 1 · SHA-256 ответа ${escape(stats.sha256)}</small>
</details></section>`).join('\n')}</html>`;
}

// Publish one complete local report atomically. Do not overwrite an older
// report or follow a link placed at the destination.
export function saveReport(exportsDir, sessionUid, reports) {
  const html = render(sessionUid, reports);
  fs.mkdirSync(exportsDir, { recursive: true, mode: 0o700 });
  check(fs.lstatSync(exportsDir).isDirectory());
  const digest = hash(html);
  const target = path.join(exportsDir, 'checkpoint-review-' + digest.slice(0, 16) + '.html');
  const temp = path.join(exportsDir, '.' + randomUUID() + '.tmp');
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, html);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    try { fs.linkSync(temp, target); }
    catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const stat = fs.lstatSync(target);
      check(stat.isFile() && stat.nlink === 1 && stat.size === Buffer.byteLength(html) && hash(fs.readFileSync(target)) === digest);
    }
    return target;
  } finally { fs.unlinkSync(temp); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [flag, sessionUid, ...ids] = process.argv.slice(2);
  const write = ids.at(-1) === '--export-candidates';
  if (write) ids.pop();
  try {
    check(flag === '--session');
    const { dbPath, exportsDir } = getPaths();
    const workersDir = path.join(os.homedir(), '.gemini', 'crossmem-cli-worker', 'conversations');
    const db = new DatabaseSync(dbPath, { readOnly: true });
    let reports;
    try {
      db.exec('BEGIN');
      reports = reconstruct({ db, workersDir, sessionUid, ids });
    } finally { db.close(); }
    console.log(JSON.stringify({
      dryRun: !write, verified: reports.map(r => r.stats),
      report: write ? saveReport(exportsDir, sessionUid, reports) : undefined,
    }, null, 2));
  } catch {
    console.error('No report created. Verify session, checkpoint IDs, archives and output directory.');
    process.exitCode = 1;
  }
}
