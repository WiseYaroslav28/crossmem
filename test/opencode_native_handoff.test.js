import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { configureOpencodePluginHook } from '../src/setup.js';

test('OpenCode leaves unique instructions intact when the native summary only covers part of the handoff', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-oc-checkpoint-'));
  t.after(() => fs.rmSync(tmp, {recursive:true, force:true, maxRetries:3}));
  const approved = 'Use port 9000.\nDo not export logs.';
  const hook = '### [HND-BAADF00D] Approved [HANDOFF]\n' + approved +
    '\n\n### [DEC-76543210] Other rule\nKeep the root intact.';
  const pluginPath = path.join(tmp, 'crossmem.mjs');
  const binScript = path.join(tmp, 'fixture.mjs');
  fs.writeFileSync(binScript, [
    "const hookEventName=process.argv[process.argv.indexOf('--event')+1];",
    "const additionalContext=hookEventName==='CompactCheckpoint' ? " + JSON.stringify(approved) + ' : ' + JSON.stringify(hook) + ';',
    'console.log(JSON.stringify({hookSpecificOutput:{hookEventName,additionalContext}}));',
  ].join('\n'));
  configureOpencodePluginHook('every_turn', { pluginPath, binScript, recordEnabled:false });
  t.mock.method(globalThis, 'fetch', async () => ({ok:true}));
  const generated = await import(pathToFileURL(pluginPath));
  const handlers = {};
  const dispose = await generated.default.setup({
    location:{directory:tmp}, session:{hook:async (name, fn) => { handlers[name] = fn; }},
    event:{async *subscribe(){}},
  });
  t.after(dispose);
  const sessionID = 'synthetic';
  const event = {sessionID, messages:[]};
  await handlers.compaction(event);
  assert.ok(event.messages[0].content[0].text.includes(approved));
  const checkpoint = body => '<conversation-checkpoint>\nPrevious conversation\n<summary>\n' + body +
    '\n</summary>\n</conversation-checkpoint>';
  const next = async (summary, id = sessionID) => {
    const user = {role:'user', id:'followup', content:'Next step?'};
    await handlers.context({sessionID:id, messages:[{role:'user', content:summary}, user]});
    assert.ok(user.content[0].text.includes('Keep the root intact.'));
    return user.content[0].text;
  };
  assert.ok((await next(checkpoint('Use port 9000.'))).includes(approved));
  assert.ok((await next(checkpoint('Never ' + approved))).includes(approved));
  assert.ok((await next(approved)).includes(approved));
  assert.ok((await next(checkpoint(approved), 'another')).includes(approved));
  assert.ok(!(await next(checkpoint('- ' + approved))).includes(approved));
});
