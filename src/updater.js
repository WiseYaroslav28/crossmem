import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildActiveWindowSkeleton } from './compact.js';
import { loadConfig } from './config.js';
import { readLiveCodexThreads, readRolloutLastTokenUsage } from './hud.js';
import { syncBundledCrossmemSkills } from './setup.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const GITHUB_REPO = 'WiseYaroslav28/crossmem';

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

  // Standalone runtime install: download official GitHub release tarball and unpack cleanly
  const assetUrl = `https://github.com/${GITHUB_REPO}/releases/download/v${targetVer}/crossmem-v${targetVer}.tar.gz`;
  const tmpFile = path.join(os.tmpdir(), `crossmem-upd-${Date.now()}.tar.gz`);
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 30_000);
    timer.unref?.();
    const r = await fetch(assetUrl, {
      headers: { 'User-Agent': `CrossMem/${check.currentVersion}` },
      redirect: 'follow',
      signal: ac.signal,
    });
    clearTimeout(timer);
    if (!r.ok) {
      return { ok: false, applied: false, method: 'tarball', error: `Release asset HTTP ${r.status}` };
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 4096 || buf[0] !== 0x1f || buf[1] !== 0x8b) {
      return { ok: false, applied: false, method: 'tarball', error: 'Downloaded file is not a valid gzip archive.' };
    }
    fs.writeFileSync(tmpFile, buf);
    await execFileAsync('tar', ['-xzf', tmpFile, '-C', REPO_ROOT], { windowsHide: true, timeout: 25_000 });
    try { syncBundledCrossmemSkills({ cfg: c }); } catch {}
    const nextVer = getCurrentCrossmemVersion();
    cachedUpdateState.currentVersion = nextVer;
    cachedUpdateState.updateAvailable = compareSemver(targetVer, nextVer) > 0;
    return {
      ok: true,
      applied: true,
      method: 'tarball',
      currentVersion: nextVer,
      latestVersion: targetVer,
      needsRestart: true,
      message: `Updated to v${nextVer}`,
    };
  } catch (err) {
    return { ok: false, applied: false, method: 'tarball', error: String(err?.message || err).slice(0, 220) };
  } finally {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
  }
}

let bgCheckRunning = false;
export function maybeAutoUpdateInBackground(cfg = null) {
  if (process.env.CROSSMEM_NO_AUTO_SYNC === '1') return;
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

function readTranscriptTailTokenUsage(filePath, defaultLimit = 200_000) {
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
          const lim = Number(obj?.context_window || obj?.model_context_window || defaultLimit) || defaultLimit;
          return {
            tokensUsed: tot,
            contextLimit: lim,
            percent: Math.max(0, Math.min(99, Math.round((tot / lim) * 100))),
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
 * Computes real live context-window usage (`{ percent, tokensUsed, contextLimit, hasExactTokens, modelName }`)
 * for the active session across Codex Desktop, AntiGravity, and Claude Code.
 */
export function readSessionContextUsage(db, cfg, activeSession) {
  if (!activeSession) {
    return { available: false, percent: 0, tokensUsed: 0, contextLimit: 200_000, hasExactTokens: false, modelName: '' };
  }
  const src = String(activeSession.source || String(activeSession.sessionUid || '').split(':')[0] || '').toLowerCase();
  const defaultSrcLim = src === 'codex' ? 258_400 : 200_000;
  if (activeSession.isNewEmptyChat || !activeSession.sessionUid || activeSession.turnCount === 0) {
    return { available: true, percent: 0, tokensUsed: 0, contextLimit: defaultSrcLim, hasExactTokens: true, modelName: '' };
  }
  const uid = String(activeSession.sessionUid);
  const nativeId = uid.includes(':') ? uid.slice(uid.indexOf(':') + 1) : uid;

  // 1. Codex: exact live token_count + model_context_window from rollout JSONL!
  if (src === 'codex') {
    try {
      const liveThreads = readLiveCodexThreads(cfg, 1, { onlyThreadId: nativeId });
      const hit = liveThreads.find((t) => t.sessionUid === uid || t.rawId === nativeId || t.id === nativeId);
      if (hit && hit.contextLimit > 0) {
        return {
          available: true,
          percent: Math.max(0, Math.min(99, Math.round((Number(hit.tokensUsed || 0) / Number(hit.contextLimit)) * 100))),
          tokensUsed: Number(hit.tokensUsed || 0),
          contextLimit: Number(hit.contextLimit),
          hasExactTokens: Boolean(hit.hasExactTokens),
          modelName: String(hit.model || ''),
        };
      }
    } catch {}
    try {
      const row = db.prepare('SELECT file_path, model_hint FROM sessions WHERE session_uid = ? LIMIT 1').get(uid);
      if (row?.file_path && !String(row.file_path).startsWith('sqlite:')) {
        const live = readRolloutLastTokenUsage(row.file_path, 258_400);
        if (live) {
          return {
            available: true,
            percent: live.percent,
            tokensUsed: live.tokensUsed,
            contextLimit: live.contextLimit,
            hasExactTokens: true,
            modelName: String(row.model_hint || ''),
          };
        }
      }
    } catch {}
  }

  // 2. AntiGravity / Claude: exact token usage from transcript tail when available
  try {
    const row = db.prepare('SELECT file_path, model_hint FROM sessions WHERE session_uid = ? LIMIT 1').get(uid);
    const modelHint = String(row?.model_hint || '');
    const defaultLim = src === 'agy' && /gemini/i.test(modelHint) ? 1_000_000 : (src === 'codex' ? 258_400 : 200_000);
    const fromTail = readTranscriptTailTokenUsage(row?.file_path, defaultLim);
    if (fromTail) {
      let lim = fromTail.contextLimit;
      // AntiGravity Gemini chats often leave model_hint empty; >200k input tokens proves a 1M context model!
      if (src === 'agy' && !/claude/i.test(modelHint) && fromTail.tokensUsed > 200_000 && lim <= 200_000) {
        lim = 1_000_000;
      }
      return {
        available: true,
        ...fromTail,
        contextLimit: lim,
        percent: Math.max(0, Math.min(99, Math.round((fromTail.tokensUsed / lim) * 100))),
        modelName: modelHint,
      };
    }
    // Fallback: active window estimate from DB turns (never returns fake 0% when turns exist!)
    const skel = buildActiveWindowSkeleton(db, uid);
    const winTok = Number(skel?.windowTokens || skel?.skeletonTokens || 0);
    if (winTok > 0) {
      const est = Math.round(winTok * 1.45);
      return {
        available: true,
        percent: Math.max(1, Math.min(99, Math.round((est / defaultLim) * 100))),
        tokensUsed: est,
        contextLimit: defaultLim,
        hasExactTokens: false,
        modelName: modelHint,
      };
    }
  } catch {}

  return { available: true, percent: 0, tokensUsed: 0, contextLimit: src === 'codex' ? 258_400 : 200_000, hasExactTokens: false, modelName: '' };
}
