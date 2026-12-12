import { discoverSourceLocations, loadConfig } from '../config.js';
import { runInTransaction } from '../db.js';
import { syncNativeProjectsAndAutoLinks } from '../projects.js';
import { indexAntigravitySessions } from './antigravity.js';
import { indexClaudeSessions } from './claude.js';
import { indexCodexSessions } from './codex.js';
import { indexOpencodeSessions } from './opencode.js';

export function indexAllSources(db, cfg = loadConfig(), opts = {}) {
  const t0 = Date.now();
  const locations = opts.locations || discoverSourceLocations(cfg);
  const requested = Array.isArray(opts.sources) && opts.sources.length
    ? new Set(opts.sources.map((s) => String(s).toLowerCase()))
    : new Set((cfg.enabledSources || ['agy', 'codex', 'claude', 'opencode']).map((s) => String(s).toLowerCase()));

  const results = {};
  let projectSync = null;

  runInTransaction(db, () => {
    if (requested.has('agy') && locations.agy) {
      results.agy = indexAntigravitySessions(db, locations.agy, cfg, opts);
    }
    if (requested.has('codex') && locations.codex) {
      results.codex = indexCodexSessions(db, locations.codex, cfg, opts);
    }
    if (requested.has('claude') && locations.claude) {
      results.claude = indexClaudeSessions(db, locations.claude, cfg, opts);
    }
    if (requested.has('opencode') && locations.opencode) {
      results.opencode = indexOpencodeSessions(db, locations.opencode, cfg, opts);
    }
    if (!opts.skipProjectSync) {
      projectSync = syncNativeProjectsAndAutoLinks(db, cfg, {
        skipGit: Boolean(opts.skipGit),
        agyProjectsDir: opts.agyProjectsDir || locations?.agy?.projectsDir,
        codexHomes: locations?.codex?.home ? [locations.codex.home] : undefined,
        skipNativeScan: Boolean(opts.locations && !opts.agyProjectsDir && !opts.codexHomes),
      });
    }
  });

  const totals = { scanned: 0, updated: 0, skipped: 0, newTurns: 0, errors: 0 };
  for (const r of Object.values(results)) {
    totals.scanned += r.scanned || 0;
    totals.updated += r.updated || 0;
    totals.skipped += r.skipped || 0;
    totals.newTurns += r.newTurns || 0;
    totals.errors += r.errors || 0;
  }

  return {
    ok: true,
    elapsedMs: Date.now() - t0,
    totals,
    bySource: results,
    projectSync,
    locations,
  };
}
