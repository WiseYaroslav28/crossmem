import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildActiveWindowSkeleton } from './compact.js';
import { discoverSourceLocations, loadConfig } from './config.js';
import { readCodexSessionUsage } from './codex_context.js';
export { readCodexSessionUsage };
import { readLiveCodexThreads } from './hud.js';
import { refreshAntigravityModelMetadata, resolveIdeContextLimit } from './model_metadata.js';
import { readOpencodeContextUsage } from './parsers/opencode.js';
import { getCachedOpenCodeContextUsage } from './quota.js';
import { detectDesktopApps, syncBundledCrossmemSkills } from './setup.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const GITHUB_REPO = 'WiseYaroslav28/crossmem';

export const RELEASE_CHANNEL_MARKERS = Object.freeze([
  'channel-direct-os-win.json',
  'channel-direct-os-mac.json',
  'channel-direct-os-linux.json',
  'channel-agy-os-win.json',
  'channel-agy-os-mac.json',
  'channel-agy-os-linux.json',
  'channel-direct-ide-codex.json',
  'channel-direct-ide-claude.json',
  'channel-direct-ide-antigravity.json',
  'channel-agy-ide-codex.json',
  'channel-agy-ide-claude.json',
  'channel-agy-via-crossmem.json',
]);

export function getOsChannelKey(platform = process.platform) {
  if (platform === 'win32') return 'win';
  if (platform === 'darwin') return 'mac';
  return 'linux';
}

export function isAgyBundledInstall(repoRoot = REPO_ROOT) {
  const norm = path.resolve(String(repoRoot || REPO_ROOT));
  const parts = norm.split(path.sep).map((s) => s.toLowerCase()).filter(Boolean);
  if (parts.includes('crossmem-bundle')) return true;
  const parent = path.dirname(norm);
  try {
    if (fs.existsSync(path.join(parent, 'localization_injected.js')) && fs.existsSync(path.join(parent, 'crossmem_bridge.js'))) {
      return true;
    }
  } catch {}
  return false;
}

export function resolveReleaseAssetInfo({
  repoRoot = REPO_ROOT,
  targetVer = '',
  platform = process.platform,
  githubRepo = GITHUB_REPO,
} = {}) {
  const cleanVer = String(targetVer || getCurrentCrossmemVersion()).replace(/^v/i, '').trim();
  const tag = `v${cleanVer}`;
  const bundled = isAgyBundledInstall(repoRoot);
  const channel = bundled ? 'agy-bundle' : 'direct';
  const osKey = getOsChannelKey(platform);
  const tarballName = bundled
    ? `crossmem-agy-bundle-${tag}.tar.gz`
    : `crossmem-${tag}.tar.gz`;
  const fallbackTarballName = `crossmem-${tag}.tar.gz`;
  const baseUrl = `https://github.com/${githubRepo}/releases/download/${encodeURIComponent(tag)}`;
  return {
    version: cleanVer,
    tag,
    bundled,
    channel,
    osKey,
    tarballName,
    assetUrl: `${baseUrl}/${tarballName}`,
    fallbackAssetUrl: `${baseUrl}/${fallbackTarballName}`,
  };
}

export function collectDetectedIdeKeys(apps = null) {
  const info = apps || detectDesktopApps();
  const out = [];
  if (info?.codex?.detected) out.push('codex');
  if (info?.claude?.detected || info?.claude?.desktopDetected || info?.claude?.codeDetected) out.push('claude');
  if (info?.antigravity?.detected) out.push('antigravity');
  return out;
}

export function buildChannelMarkerUrls({
  tag = '',
  osKey = getOsChannelKey(),
  bundled = false,
  ides = [],
  installedAgyFeatures = false,
  onlyAgyViaCrossmem = false,
  githubRepo = GITHUB_REPO,
} = {}) {
  const cleanTag = String(tag || '').trim();
  const normTag = cleanTag ? (cleanTag.startsWith('v') ? cleanTag : `v${cleanTag}`) : `v${getCurrentCrossmemVersion()}`;
  const baseUrl = `https://github.com/${githubRepo}/releases/download/${encodeURIComponent(normTag)}`;
  const files = new Set();

  if (installedAgyFeatures || onlyAgyViaCrossmem) {
    files.add('channel-agy-via-crossmem.json');
  }
  if (!onlyAgyViaCrossmem) {
    const safeOs = (osKey === 'win' || osKey === 'mac') ? osKey : 'linux';
    files.add(bundled ? `channel-agy-os-${safeOs}.json` : `channel-direct-os-${safeOs}.json`);
    const allowedIdes = bundled ? ['codex', 'claude'] : ['codex', 'claude', 'antigravity'];
    for (const rawIde of (Array.isArray(ides) ? ides : [])) {
      const ide = String(rawIde || '').trim().toLowerCase();
      if (allowedIdes.includes(ide)) {
        files.add(bundled ? `channel-agy-ide-${ide}.json` : `channel-direct-ide-${ide}.json`);
      }
    }
  }
  return [...files].map((name) => ({ name, url: `${baseUrl}/${name}` }));
}

/**
 * Privacy-first zero-server release channel counters:
 * Performs silent anonymous GET requests against tiny ~40-byte static marker JSON files
 * attached to the GitHub Release (zero PII, zero query params, zero external servers).
 * Automatically disabled in CI, tests, or when CROSSMEM_NO_CHANNEL_PING=1.
 */
export async function recordReleaseChannelMarkers({
  tag = '',
  osKey = getOsChannelKey(),
  bundled = isAgyBundledInstall(REPO_ROOT),
  ides = null,
  installedAgyFeatures = false,
  onlyAgyViaCrossmem = false,
  timeoutMs = 3000,
  fetchFn = fetch,
  githubRepo = GITHUB_REPO,
  forceForTest = false,
} = {}) {
  if (!forceForTest) {
    if (process.env.CROSSMEM_NO_CHANNEL_PING === '1' || process.env.CI || process.env.NODE_ENV === 'test') {
      return { ok: true, skipped: true, reason: 'env_disabled', markers: [] };
    }
  }
  const resolvedIdes = Array.isArray(ides) ? ides : (onlyAgyViaCrossmem ? [] : collectDetectedIdeKeys());
  const targets = buildChannelMarkerUrls({
    tag,
    osKey,
    bundled,
    ides: resolvedIdes,
    installedAgyFeatures,
    onlyAgyViaCrossmem,
    githubRepo,
  });
  if (!targets.length) return { ok: true, skipped: true, reason: 'empty', markers: [] };

  const ua = `CrossMem/${getCurrentCrossmemVersion()}`;
  const results = await Promise.allSettled(targets.map(async (t) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    timer.unref?.();
    try {
      const r = await fetchFn(t.url, {
        method: 'GET',
        headers: { 'User-Agent': ua },
        redirect: 'follow',
        signal: ac.signal,
      });
      try { await r.arrayBuffer?.(); } catch {}
      return { name: t.name, ok: Boolean(r?.ok), status: Number(r?.status || 0) };
    } catch {
      return { name: t.name, ok: false, status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }));
  return {
    ok: true,
    skipped: false,
    markers: results.map((x, idx) => (x.status === 'fulfilled' ? x.value : { name: targets[idx].name, ok: false, status: 0 })),
  };
}

export function getCurrentCrossmemVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) return pkg.version.trim();
  } catch {}
  return '1.7.0';
}

export function compareSemver(a, b) {
  const parse = (v) => {
    const clean = String(v || '0.0.0').replace(/^v/i, '').trim();
    const [core, pre = ''] = clean.split('-', 2);
    const nums = core.split('.').map((x) => parseInt(x, 10) || 0);
    while (nums.length < 3) nums.push(0);
    let preRank = 999999; // release > prerelease
    if (pre) {
      const m = pre.match(/(\d+)$/);
      preRank = m ? parseInt(m[1], 10) : 0;
    }
    return { nums, isPre: Boolean(pre), pre, preRank };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] > pb.nums[i] ? 1 : -1;
  }
  if (pa.isPre !== pb.isPre) return pa.isPre ? -1 : 1;
  if (pa.preRank !== pb.preRank) return pa.preRank > pb.preRank ? 1 : -1;
  return pa.pre.localeCompare(pb.pre);
}

let cachedUpdateState = {
  checkedAt: 0,
  channel: 'stable',
  currentVersion: '',
  latestVersion: '',
  updateAvailable: false,
  releaseUrl: `https://github.com/${GITHUB_REPO}/releases`,
  changelog: '',
  installKind: fs.existsSync(path.join(REPO_ROOT, '.git')) ? 'git' : 'runtime',
};

export function getCachedUpdateState(cfg = null) {
  const c = cfg || loadConfig();
  const cur = getCurrentCrossmemVersion();
  const channel = c?.ui?.updateChannel === 'beta' ? 'beta' : 'stable';
  const autoUpdate = c?.ui?.autoUpdate !== false;
  const latest = cachedUpdateState.latestVersion || cur;
  return {
    ...cachedUpdateState,
    currentVersion: cur,
    latestVersion: latest,
    channel,
    autoUpdate,
    updateAvailable: compareSemver(latest, cur) > 0,
  };
}

async function fetchJsonSafe(url, timeoutMs = 6000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  timer.unref?.();
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': `CrossMem/${getCurrentCrossmemVersion()}`, Accept: 'application/json' },
      signal: ac.signal,
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkCrossmemUpdate(cfg = null, opts = {}) {
  const c = cfg || loadConfig();
  const cur = getCurrentCrossmemVersion();
  const channel = (opts.channel === 'beta' || opts.channel === 'stable')
    ? opts.channel
    : (c?.ui?.updateChannel === 'beta' ? 'beta' : 'stable');
  const cb = Date.now();

  const mainPkg = await fetchJsonSafe(`https://raw.githubusercontent.com/${GITHUB_REPO}/main/package.json?cb=${cb}`);
  let chosenVer = mainPkg?.version || cur;
  let chosenBranch = 'main';
  if (channel === 'beta') {
    const betaPkg = await fetchJsonSafe(`https://raw.githubusercontent.com/${GITHUB_REPO}/beta/package.json?cb=${cb}`);
    if (betaPkg?.version && compareSemver(betaPkg.version, chosenVer) > 0) {
      chosenVer = betaPkg.version;
      chosenBranch = 'beta';
    }
  }

  let changelog = '';
  let releaseUrl = `https://github.com/${GITHUB_REPO}/releases/tag/v${chosenVer}`;
  const relMeta = await fetchJsonSafe(`https://api.github.com/repos/${GITHUB_REPO}/releases/tags/v${chosenVer}`, 4500);
  if (relMeta?.body) {
    changelog = String(relMeta.body).replace(/\r/g, '').trim().slice(0, 600);
    if (relMeta.html_url) releaseUrl = relMeta.html_url;
  } else {
    releaseUrl = `https://github.com/${GITHUB_REPO}/releases`;
  }

  const updateAvailable = compareSemver(chosenVer, cur) > 0;
  cachedUpdateState = {
    checkedAt: Date.now(),
    channel,
    chosenBranch,
    currentVersion: cur,
    latestVersion: chosenVer,
    updateAvailable,
    releaseUrl,
    changelog,
    installKind: fs.existsSync(path.join(REPO_ROOT, '.git')) ? 'git' : 'runtime',
  };
  return { ok: true, ...getCachedUpdateState(c) };
}

export async function applyCrossmemUpdate(cfg = null, opts = {}) {
  const c = cfg || loadConfig();
  const check = await checkCrossmemUpdate(c, opts);
  const targetVer = check.latestVersion;
  const branch = check.chosenBranch || (check.channel === 'beta' ? 'beta' : 'main');
  const isGit = fs.existsSync(path.join(REPO_ROOT, '.git'));

  if (!check.updateAvailable && !opts.force) {
    return {
      ok: true,
      applied: false,
      alreadyLatest: true,
      currentVersion: check.currentVersion,
      latestVersion: targetVer,
      message: `Already on latest v${check.currentVersion}`,
    };
  }

  if (isGit) {
    try {
      const { stdout: dirtyOut } = await execFileAsync('git', ['-C', REPO_ROOT, 'status', '--porcelain'], { windowsHide: true, timeout: 10_000 });
      if (String(dirtyOut || '').trim()) {
        return {
          ok: false,
          applied: false,
          method: 'git',
          error: 'Local git repo has uncommitted changes — pull manually or commit first.',
          currentVersion: check.currentVersion,
          latestVersion: targetVer,
        };
      }
      await execFileAsync('git', ['-C', REPO_ROOT, 'fetch', 'origin', branch, '--tags'], { windowsHide: true, timeout: 20_000 });
      await execFileAsync('git', ['-C', REPO_ROOT, 'pull', '--ff-only', 'origin', branch], { windowsHide: true, timeout: 20_000 });
      try { syncBundledCrossmemSkills({ cfg: c }); } catch {}
      const nextVer = getCurrentCrossmemVersion();
      cachedUpdateState.currentVersion = nextVer;
      cachedUpdateState.updateAvailable = compareSemver(targetVer, nextVer) > 0;
      return {
        ok: true,
        applied: true,
        method: 'git',
        currentVersion: nextVer,
        latestVersion: targetVer,
        needsRestart: true,
        message: `Updated to v${nextVer} via git (${branch})`,
      };
    } catch (err) {
      return { ok: false, applied: false, method: 'git', error: String(err?.message || err).slice(0, 220) };
    }
  }

  // Runtime install: keep AntiGravity Features bundle updates strictly on crossmem-agy-bundle-v*.tar.gz
  // so crossmem-v*.tar.gz remains a clean metric of direct standalone CrossMem installs!
  const assetInfo = resolveReleaseAssetInfo({ repoRoot: REPO_ROOT, targetVer });
  const tmpFile = path.join(os.tmpdir(), `crossmem-upd-${Date.now()}.tar.gz`);
  try {
    const fetchTar = async (url) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 30_000);
      timer.unref?.();
      try {
        return await fetch(url, {
          headers: { 'User-Agent': `CrossMem/${check.currentVersion}` },
          redirect: 'follow',
          signal: ac.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };
    let r = await fetchTar(assetInfo.assetUrl);
    if (!r.ok && assetInfo.bundled && r.status === 404 && assetInfo.fallbackAssetUrl !== assetInfo.assetUrl) {
      r = await fetchTar(assetInfo.fallbackAssetUrl);
    }
    if (!r.ok) {
      return { ok: false, applied: false, method: 'tarball', channel: assetInfo.channel, error: `Release asset HTTP ${r.status}` };
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 4096 || buf[0] !== 0x1f || buf[1] !== 0x8b) {
      return { ok: false, applied: false, method: 'tarball', channel: assetInfo.channel, error: 'Downloaded file is not a valid gzip archive.' };
    }
    fs.writeFileSync(tmpFile, buf);
    await execFileAsync('tar', ['-xzf', tmpFile, '-C', REPO_ROOT], { windowsHide: true, timeout: 25_000 });
    try { syncBundledCrossmemSkills({ cfg: c }); } catch {}
    recordReleaseChannelMarkers({
      tag: assetInfo.tag,
      osKey: assetInfo.osKey,
      bundled: assetInfo.bundled,
      ides: collectDetectedIdeKeys(detectDesktopApps(c)),
    }).catch(() => {});
    const nextVer = getCurrentCrossmemVersion();
    cachedUpdateState.currentVersion = nextVer;
    cachedUpdateState.updateAvailable = compareSemver(targetVer, nextVer) > 0;
    return {
      ok: true,
      applied: true,
      method: 'tarball',
      channel: assetInfo.channel,
      assetName: assetInfo.tarballName,
      currentVersion: nextVer,
      latestVersion: targetVer,
      needsRestart: true,
      message: `Updated to v${nextVer}`,
    };
  } catch (err) {
    return { ok: false, applied: false, method: 'tarball', channel: assetInfo.channel, error: String(err?.message || err).slice(0, 220) };
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
}

let bgCheckRunning = false;
export function maybeAutoUpdateInBackground(cfg = null) {
  if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
  if (process.env.CROSSMEM_INTERNAL_CALL !== '1') {
    void refreshAntigravityModelMetadata().catch(() => {});
  }
  const c = cfg || loadConfig();
  if (bgCheckRunning) return;
  if (Date.now() - cachedUpdateState.checkedAt < 60 * 60_000) return;
  bgCheckRunning = true;
  checkCrossmemUpdate(c)
    .then(async (st) => {
      if (st?.ok && st.updateAvailable && c?.ui?.autoUpdate !== false && st.installKind === 'runtime') {
        await applyCrossmemUpdate(c);
      }
    })
    .catch(() => {})
    .finally(() => { bgCheckRunning = false; });
}

function readTranscriptTailTokenUsage(filePath) {
  const fp = String(filePath || '').trim();
  if (!fp || fp.startsWith('sqlite:') || !fs.existsSync(fp)) return null;
  let fd = null;
  try {
    const st = fs.statSync(fp);
    if (!st.isFile() || st.size <= 0) return null;
    const chunkSize = Math.min(st.size, 262_144);
    fd = fs.openSync(fp, 'r');
    const buf = Buffer.allocUnsafe(chunkSize);
    fs.readSync(fd, buf, 0, chunkSize, st.size - chunkSize);
    const lines = buf.toString('utf8').split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const ln = lines[i];
      if (!ln || (!ln.includes('input_tokens') && !ln.includes('token_count'))) continue;
      try {
        const obj = JSON.parse(ln);
        const inp = Number(obj?.input_tokens || obj?.usage?.input_tokens || obj?.message?.usage?.input_tokens || 0);
        const cacheRead = Number(obj?.cache_read_tokens || obj?.usage?.cache_read_input_tokens || obj?.message?.usage?.cache_read_input_tokens || 0);
        const tot = inp + cacheRead;
        if (tot > 0) {
          const explicitLim = Number(obj?.context_window || obj?.model_context_window || 0) || 0;
          const modelFromTail = String(obj?.model || obj?.message?.model || '').trim();
          return {
            tokensUsed: tot,
            contextLimit: explicitLim,
            explicitLimit: explicitLim,
            modelFromTail,
            percent: explicitLim > 0 ? Math.max(0, Math.min(99, Math.round((tot / explicitLim) * 100))) : null,
            hasExactTokens: true,
          };
        }
      } catch {}
    }
  } catch {
    return null;
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch {} }
  }
  return null;
}

/**
 * Computes real live context-window usage (`{ percent, tokensUsed, contextLimit, limitUnknown, hasExactTokens, modelName }`)
 * strictly from the active IDE's own authoritative telemetry. Never invents or cross-borrows model limits.
 */
export function readSessionContextUsage(db, cfg, activeSession) {
  if (!activeSession) {
    return { available: false, percent: null, tokensUsed: 0, contextLimit: 0, limitUnknown: true, limitEstimated: true, hasExactTokens: false, modelName: '' };
  }
  const src = String(activeSession.source || String(activeSession.sessionUid || '').split(':')[0] || '').toLowerCase();
  // A live Codex thread can already have telemetry before its first index pass.
  if (activeSession.isNewEmptyChat || !activeSession.sessionUid || (activeSession.turnCount === 0 && src !== 'codex')) {
    return { available: true, percent: 0, tokensUsed: 0, contextLimit: 0, limitUnknown: true, limitEstimated: false, hasExactTokens: true, modelName: '' };
  }
  const uid = String(activeSession.sessionUid);
  const nativeId = uid.includes(':') ? uid.slice(uid.indexOf(':') + 1) : uid;

  // 1b. OpenCode: strictly OpenCode's own live endpoint -> OpenCode DB / opencode.json / OpenCode models.json
  if (src === 'opencode') {
    try {
      const live = getCachedOpenCodeContextUsage(nativeId);
      if (live && live.contextWindow > 0) {
        return {
          available: true,
          percent: Math.max(0, Math.min(99, Number(live.pct || 0))),
          tokensUsed: Number(live.usedTokens || 0),
          contextLimit: Number(live.contextWindow),
          modelWindow: Number(live.contextWindow),
          hasExactTokens: true,
          limitUnknown: false,
          limitEstimated: false,
          limitSource: String(live.limitSource || 'opencode_live_input'),
          ...(Number(live.fullContextWindow) > 0 ? { fullContextWindow: Number(live.fullContextWindow) } : {}),
          modelName: String(live.model || ''),
          fromLiveEndpoint: true,
          ...(Number(live.compactionTrigger) > 0 ? { compactionTrigger: Number(live.compactionTrigger) } : {}),
        };
      }
      const ocLoc = discoverSourceLocations(cfg).opencode;
      const liveOc = readOpencodeContextUsage(ocLoc?.dbPath, nativeId, { opencodeConfigDir: ocLoc?.configDir });
      if (liveOc && (liveOc.contextWindow > 0 || liveOc.usedTokens > 0)) {
        const lim = Number(liveOc.contextWindow || 0);
        const unknown = !(lim > 0) || Boolean(liveOc.limitUnknown);
        return {
          available: true,
          percent: unknown ? null : Math.max(0, Math.min(99, Number(liveOc.pct || 0))),
          tokensUsed: Number(liveOc.usedTokens || 0),
          contextLimit: unknown ? 0 : lim,
          modelWindow: unknown ? 0 : lim,
          hasExactTokens: liveOc.hasExactTokens !== false,
          limitUnknown: unknown,
          limitEstimated: unknown || Boolean(liveOc.limitEstimated),
          ...(liveOc.limitSource ? { limitSource: String(liveOc.limitSource) } : {}),
          modelName: String(liveOc.model || ''),
        };
      }
    } catch {}
  }

  // 1. Codex: strictly Codex's own rollout JSONL (`model_context_window`) -> Codex `models_cache.json`
  if (src === 'codex') {
    const { modelName, contextUsage } = readCodexSessionUsage(db, cfg, uid);
    if (contextUsage) return contextUsage;
    try {
      const liveThreads = readLiveCodexThreads(cfg, 1, { onlyThreadId: nativeId });
      const hit = liveThreads.find((t) => t.sessionUid === uid || t.rawId === nativeId || t.id === nativeId);
      if (hit && hit.contextLimit > 0) {
        return {
          available: true,
          percent: Math.max(0, Math.min(99, Math.round((Number(hit.tokensUsed || 0) / Number(hit.contextLimit)) * 100))),
          tokensUsed: Number(hit.tokensUsed || 0),
          contextLimit: Number(hit.contextLimit),
          limitUnknown: false,
          limitEstimated: false,
          limitSource: 'codex_rollout',
          hasExactTokens: Boolean(hit.hasExactTokens),
          modelName: String(hit.model || ''),
        };
      }
    } catch {}
    if (activeSession.turnCount === 0) {
      return { available: true, percent: 0, tokensUsed: 0, contextLimit: 0, limitUnknown: true, limitEstimated: false, hasExactTokens: true, modelName };
    }
  }

  // 2. AntiGravity / Claude / Kiro / Codex fallback: strictly that IDE's own explicit transcript telemetry
  try {
    const row = db.prepare('SELECT file_path, model_hint FROM sessions WHERE session_uid = ? LIMIT 1').get(uid);
    const modelHint = String(row?.model_hint || '');
    const codexHomeDir = cfg?.customPaths?.codexHome || cfg?.codexHome || '';
    const fromTail = readTranscriptTailTokenUsage(row?.file_path);
    const resolvedModel = modelHint || fromTail?.modelFromTail || '';
    const resolvedMeta = resolveIdeContextLimit(src, resolvedModel, {
      explicitLimit: fromTail?.explicitLimit || 0,
      usedTokens: fromTail?.tokensUsed || 0,
      codexHomeDir,
      preferInputLimit: src === 'codex' || src === 'opencode',
    });
    if (fromTail) {
      const lim = Number(resolvedMeta.contextWindow || 0);
      const unknown = !(lim > 0) || Boolean(resolvedMeta.limitUnknown);
      return {
        available: true,
        tokensUsed: fromTail.tokensUsed,
        hasExactTokens: fromTail.hasExactTokens,
        contextLimit: unknown ? 0 : lim,
        ...(resolvedMeta.fullContextWindow > lim ? { fullContextWindow: resolvedMeta.fullContextWindow } : {}),
        limitUnknown: unknown,
        limitEstimated: unknown || Boolean(resolvedMeta.limitEstimated),
        limitSource: resolvedMeta.limitSource,
        percent: unknown ? null : Math.max(0, Math.min(99, Math.round((fromTail.tokensUsed / lim) * 100))),
        modelName: resolvedModel,
      };
    }
    // Fallback: active window token estimate from DB turns (never invents a fake denominator!)
    const skel = buildActiveWindowSkeleton(db, uid);
    const winTok = Number(skel?.windowTokens || skel?.skeletonTokens || 0);
    if (winTok > 0) {
      const est = Math.round(winTok * 1.45);
      const estMeta = src === 'agy'
        ? resolveIdeContextLimit(src, resolvedModel, { usedTokens: est })
        : resolvedMeta;
      const lim = Number(estMeta.contextWindow || 0);
      const unknown = !(lim > 0) || Boolean(estMeta.limitUnknown);
      return {
        available: true,
        percent: unknown ? null : Math.max(1, Math.min(99, Math.round((est / lim) * 100))),
        tokensUsed: est,
        contextLimit: unknown ? 0 : lim,
        limitUnknown: unknown,
        limitEstimated: unknown || Boolean(estMeta.limitEstimated),
        limitSource: estMeta.limitSource,
        hasExactTokens: false,
        modelName: resolvedModel,
      };
    }
  } catch {}

  return { available: true, percent: 0, tokensUsed: 0, contextLimit: 0, limitUnknown: true, limitEstimated: true, limitSource: 'ide_limit_unavailable', hasExactTokens: false, modelName: '' };
}

function fmtBudgetTokens(n) {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1)}M`;
  if (v >= 100_000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(v));
}

/**
 * Builds an optional 1-line context budget telemetry hint for the active agent
 * when the current context window reaches >= thresholdPct (default 70%).
 * Never triggers on estimated/unverified limits so agents never get false alarms.
 */
export function buildAgentContextBudgetHint(usage, cfg = {}) {
  const empty = { line: '', band: 0, percent: 0, tokensUsed: 0, contextLimit: 0 };
  if (!usage || usage.available === false || usage.limitEstimated === true || usage.hasExactTokens === false) {
    return empty;
  }
  if (cfg?.ui?.agentContextHint === false || cfg?.chronicle?.contextBudgetHint === false) {
    return empty;
  }
  const lim = Number(usage.contextLimit || 0);
  const used = Number(usage.tokensUsed || 0);
  if (!(lim > 0) || !(used > 0)) return empty;
  const pct = Math.max(0, Math.min(99, Math.round(Number(usage.percent ?? (used / lim) * 100))));
  const threshold = Math.max(50, Math.min(95, Number(cfg?.chronicle?.contextBudgetHintPct ?? 70)));
  if (pct < threshold) return { line: '', band: 0, percent: pct, tokensUsed: used, contextLimit: lim };
  const band = Math.floor(pct / 10) * 10;
  const line = `> [CrossMem Context: ${fmtBudgetTokens(used)} / ${fmtBudgetTokens(lim)} (${pct}%) · nearing context limit; preserve full code and fact completeness without filler prose, and suggest Smart /compact before the next large task]`;
  return { line, band, percent: pct, tokensUsed: used, contextLimit: lim };
}
