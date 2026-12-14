import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

test('a single host can keep Core resident and release it again without a lease or model request', async () => {
  const home=mkdtempSync(join(tmpdir(),'cm-test-resident-'));
  const old=process.env.CROSSMEM_HOME;
  process.env.CROSSMEM_HOME=home;
  let daemon, stopped=false;
  try {
    const { patchIdeProfile, getPaths }=await import('../src/config.js');
    const { startCrossmemCoreDaemon }=await import('../src/core_daemon.js');
    const { readCliWorkload }=await import('../src/cli_pool.js');
    const toggle=resident=>patchIdeProfile('opencode',{chronicle:{routing:{resident,keepWarm:false}}});
    toggle(true);
    daemon=await startCrossmemCoreDaemon({port:0,dbPath:getPaths().dbPath,
      idleGraceMs:350,watchdogIntervalMs:60,disableAutoUpdate:true,disableCodexAutoAttach:true,
      disableChronicleWatcher:true,disableCardVectors:true,disableKbWatcher:true,
      skipSkillSync:true,autoShutdown:true,onShutdown:()=>{stopped=true;}});
    await wait(850);
    assert.equal(stopped,false);
    const status=await readCliWorkload();
    for (const id of ['codex','agy']) {
      assert.equal(status[id]?.active,0);
      assert.equal(status[id]?.warm,false);
    }
    toggle(false);
    for (let i=0;i<60 && !stopped;i++) await wait(100);
    assert.equal(stopped,true);
  } finally {
    await daemon?.shutdown();
    if (old==null) delete process.env.CROSSMEM_HOME; else process.env.CROSSMEM_HOME=old;
    await rm(home,{recursive:true,force:true,maxRetries:5});
  }
});
