import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { discoverSourceLocations } from './config.js';
import { openDatabase, runInTransaction } from './db.js';
import { indexAllSources } from './parsers/index.js';
import { syncNativeProjectsAndAutoLinks } from './projects.js';
import { scanMediaSources } from './media_indexer.js';

// The parent owns scheduling, leases and provider calls. This worker only
// performs a single local pass and never transfers transcripts to the parent.
async function indexOnce({ dbPath, cfg, sources, recoveryOnly }) {
  let db;
  const canContinue = async () => {
    // Leave a gap between write transactions for interactive SQLite clients.
    if (db) await pause(40);
    parentPort.postMessage('lease');
    const [active] = await once(parentPort, 'message');
    return active;
  };
  try {
    const locations = discoverSourceLocations(cfg);
    for (const source of sources) {
      if (!await canContinue()) return { inactive: true };
      db ??= openDatabase(dbPath);
      indexAllSources(db, cfg, { sources: [source], locations, skipGit: true, skipProjectSync: true });
    }
    // Link native projects exactly once after all enabled parsers commit.
    if (!await canContinue()) return { inactive: true };
    runInTransaction(db, () => syncNativeProjectsAndAutoLinks(db, cfg, {
      skipGit: true, codexHomes: [locations.codex.home], agyProjectsDir: locations.agy.projectsDir,
    }));
    const indexedAt = Date.now();
    const media = sources.filter(s => s !== 'claude');
    if (!recoveryOnly && media.length) {
      if (!await canContinue()) return { indexedAt, inactive: true };
      // Media registration already writes individual rows. Keep file hashing
      // outside a long transaction and avoid a second scan of the media table.
      try { scanMediaSources(db, cfg, { sources: media }); }
      catch (e) { return { indexedAt, mediaError: String(e.message || e) }; }
    }
    return { indexedAt };
  } finally { db?.close(); }
}

if (!isMainThread && parentPort && workerData?.dbPath && workerData.mode) {
  const { dbPath, cfg, mode, options } = workerData;
  const db = openDatabase(dbPath);
  try {
    const result = mode === 'projects'
      ? runInTransaction(db, () => syncNativeProjectsAndAutoLinks(db, cfg, { skipGit: true }))
      : indexAllSources(db, cfg, options);
    parentPort.postMessage(result);
  } finally { db.close(); }
} else if (!isMainThread && parentPort && workerData?.dbPath && workerData?.sources?.length) {
  parentPort.postMessage(await indexOnce(workerData));
}
