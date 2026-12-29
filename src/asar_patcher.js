import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveActiveCoreDaemonPort, resolveUserPorts } from './user_ports.js';

export const DEFAULT_CROSSMEM_CORE_PORT = resolveUserPorts().corePort;
export const OPENCODE_LOADER_BEGIN = '<!-- BEGIN CROSSMEM OPENCODE LOADER -->';
export const OPENCODE_LOADER_END = '<!-- END CROSSMEM OPENCODE LOADER -->';
const OPENCODE_INDEX_REL = 'out/renderer/index.html';
const ASAR_INTEGRITY_BLOCK_SIZE = 4 * 1024 * 1024;
const STREAM_CHUNK_BYTES = 4 * 1024 * 1024;

function computeAsarIntegrity(buf) {
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const blocks = [];
  if (buf.length === 0) {
    blocks.push(hash);
  } else {
    for (let off = 0; off < buf.length; off += ASAR_INTEGRITY_BLOCK_SIZE) {
      const slice = buf.subarray(off, Math.min(buf.length, off + ASAR_INTEGRITY_BLOCK_SIZE));
      blocks.push(crypto.createHash('sha256').update(slice).digest('hex'));
    }
  }
  return {
    algorithm: 'SHA256',
    hash,
    blockSize: ASAR_INTEGRITY_BLOCK_SIZE,
    blocks,
  };
}

function parseAsarHeaderFromFd(fd) {
  const hdr = Buffer.alloc(16);
  const bytesRead = fs.readSync(fd, hdr, 0, 16, 0);
  if (bytesRead < 16) throw new Error('Invalid ASAR archive (header shorter than 16 bytes)');
  const u0 = hdr.readUInt32LE(0);
  const headerSize = hdr.readUInt32LE(4);
  const jsonLen = hdr.readUInt32LE(12);
  if (u0 !== 4 || headerSize < 8 || jsonLen <= 0 || jsonLen > 64 * 1024 * 1024) {
    throw new Error(`Invalid ASAR Pickle header (u0=${u0}, headerSize=${headerSize}, jsonLen=${jsonLen})`);
  }
  const baseOffset = 8 + headerSize;
  const jsonBuf = Buffer.alloc(jsonLen);
  let readTotal = 0;
  while (readTotal < jsonLen) {
    const n = fs.readSync(fd, jsonBuf, readTotal, jsonLen - readTotal, 16 + readTotal);
    if (n <= 0) break;
    readTotal += n;
  }
  if (readTotal !== jsonLen) throw new Error('Truncated ASAR JSON header');
  const header = JSON.parse(jsonBuf.toString('utf8'));
  return { header, headerSize, jsonLen, baseOffset };
}

function lookupAsarEntry(header, relPosixPath) {
  const parts = String(relPosixPath || '').replace(/\\/g, '/').replace(/^\/+/, '').split('/').filter(Boolean);
  if (!parts.length) return null;
  let cur = header;
  for (const part of parts) {
    if (!cur || !cur.files || !Object.prototype.hasOwnProperty.call(cur.files, part)) return null;
    cur = cur.files[part];
  }
  return cur && typeof cur === 'object' && !cur.files ? cur : null;
}

/**
 * Reads a single file entry out of an Electron `app.asar` archive without unpacking.
 */
export function readAsarFile(asarPath, relPosixPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const { header, baseOffset } = parseAsarHeaderFromFd(fd);
    const entry = lookupAsarEntry(header, relPosixPath);
    if (!entry) return null;
    if (entry.unpacked) {
      const unpackedPath = path.join(`${asarPath}.unpacked`, ...relPosixPath.split('/'));
      return { header, entry, content: fs.readFileSync(unpackedPath) };
    }
    const size = Number(entry.size || 0);
    const offset = Number(entry.offset || 0);
    const buf = Buffer.alloc(size);
    let readTotal = 0;
    while (readTotal < size) {
      const n = fs.readSync(fd, buf, readTotal, size - readTotal, baseOffset + offset + readTotal);
      if (n <= 0) break;
      readTotal += n;
    }
    if (readTotal !== size) throw new Error(`Truncated ASAR entry read for ${relPosixPath}`);
    return { header, entry, content: buf };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Surgically replaces one or more text/binary entries inside an Electron `app.asar` archive
 * in pure zero-dependency Node.js (~200-400ms even for a 256MB archive).
 * Streams all unmodified payload bytes untouched, appends replacement payload bytes,
 * updates Pickle header + 4MB-block SHA256 integrity, and verifies read-back before atomic swap.
 */
export function patchAsarFileEntries(asarPath, replacements = {}, opts = {}) {
  const entries = Object.entries(replacements || {});
  if (!entries.length) return { ok: true, changed: false, asarPath };

  const stat = fs.statSync(asarPath);
  const srcFd = fs.openSync(asarPath, 'r');
  const tmpPath = opts.outputPath || `${asarPath}.crossmem.tmp.${process.pid}`;
  let dstFd = -1;

  try {
    const { header, baseOffset } = parseAsarHeaderFromFd(srcFd);
    const oldPayloadLen = stat.size - baseOffset;
    if (oldPayloadLen < 0) throw new Error('Corrupt ASAR size smaller than header');

    const appendedChunks = [];
    let nextOffset = oldPayloadLen;

    for (const [relPath, rawData] of entries) {
      const entry = lookupAsarEntry(header, relPath);
      if (!entry) throw new Error(`Entry not found inside ASAR: ${relPath}`);
      if (entry.unpacked) throw new Error(`Cannot patch unpacked ASAR entry via archive stream: ${relPath}`);
      const buf = Buffer.isBuffer(rawData) ? rawData : Buffer.from(String(rawData), 'utf8');
      entry.offset = String(nextOffset);
      entry.size = buf.length;
      if (entry.integrity || opts.includeIntegrity !== false) {
        entry.integrity = computeAsarIntegrity(buf);
      }
      appendedChunks.push(buf);
      nextOffset += buf.length;
    }

    const newJsonBuf = Buffer.from(JSON.stringify(header), 'utf8');
    const paddedJsonLen = Math.ceil(newJsonBuf.length / 4) * 4;
    const padLen = paddedJsonLen - newJsonBuf.length;
    const pickle = Buffer.alloc(16);
    pickle.writeUInt32LE(4, 0);
    pickle.writeUInt32LE(8 + paddedJsonLen, 4);
    pickle.writeUInt32LE(4 + paddedJsonLen, 8);
    pickle.writeUInt32LE(newJsonBuf.length, 12);

    dstFd = fs.openSync(tmpPath, 'w');
    fs.writeSync(dstFd, pickle, 0, pickle.length);
    fs.writeSync(dstFd, newJsonBuf, 0, newJsonBuf.length);
    if (padLen > 0) fs.writeSync(dstFd, Buffer.alloc(padLen, 0), 0, padLen);

    // Stream original payload untouched (preserves every single other file offset bit-for-bit)
    const copyBuf = Buffer.alloc(Math.min(STREAM_CHUNK_BYTES, Math.max(65536, oldPayloadLen || 65536)));
    let pos = baseOffset;
    let remaining = oldPayloadLen;
    while (remaining > 0) {
      const toRead = Math.min(copyBuf.length, remaining);
      const n = fs.readSync(srcFd, copyBuf, 0, toRead, pos);
      if (n <= 0) throw new Error('Unexpected EOF while copying ASAR payload');
      fs.writeSync(dstFd, copyBuf, 0, n);
      pos += n;
      remaining -= n;
    }

    for (const chunk of appendedChunks) {
      if (chunk.length > 0) fs.writeSync(dstFd, chunk, 0, chunk.length);
    }
    fs.fsyncSync(dstFd);
    fs.closeSync(dstFd);
    dstFd = -1;
    fs.closeSync(srcFd);

    // Verify read-back integrity of every patched entry on the temporary file before swapping!
    for (const [relPath, rawData] of entries) {
      const expected = Buffer.isBuffer(rawData) ? rawData : Buffer.from(String(rawData), 'utf8');
      const verified = readAsarFile(tmpPath, relPath);
      if (!verified || !verified.content.equals(expected)) {
        throw new Error(`ASAR post-write verification failed for ${relPath}`);
      }
    }

    if (opts.outputPath) {
      return { ok: true, changed: true, outputPath: tmpPath };
    }

    // Atomic replacement (on Windows, fails with EBUSY/EPERM if OpenCode.exe holds app.asar open)
    try {
      fs.renameSync(tmpPath, asarPath);
    } catch (renameErr) {
      if (renameErr && (renameErr.code === 'EPERM' || renameErr.code === 'EBUSY' || renameErr.code === 'EACCES')) {
        try { fs.rmSync(tmpPath, { force: true }); } catch {}
        const err = new Error(`Target ASAR is locked by running application (${renameErr.code})`);
        err.code = 'ASAR_LOCKED';
        throw err;
      }
      // Cross-device fallback
      fs.copyFileSync(tmpPath, asarPath);
      try { fs.rmSync(tmpPath, { force: true }); } catch {}
    }
    return { ok: true, changed: true, asarPath };
  } catch (err) {
    try { if (dstFd >= 0) fs.closeSync(dstFd); } catch {}
    try { fs.closeSync(srcFd); } catch {}
    try { if (!opts.outputPath && fs.existsSync(tmpPath)) fs.rmSync(tmpPath, { force: true }); } catch {}
    throw err;
  }
}

export function buildOpenCodeLoaderSnippet(opts = {}) {
  const port = Number(opts.port) || resolveActiveCoreDaemonPort();
  const host = 'opencode';
  const baseUrl = `http://127.0.0.1:${port}`;
  return [
    OPENCODE_LOADER_BEGIN,
    `<script id="crossmem-opencode-loader">`,
    `;(function crossmemOpenCodeBootstrap(){`,
    `  if (window.__crossmemOpenCodeBootstrapped) return;`,
    `  window.__crossmemOpenCodeBootstrapped = true;`,
    `  var BASE = ${JSON.stringify(baseUrl)};`,
    `  var HOST = ${JSON.stringify(host)};`,
    `  var loadedSig = '';`,
    `  var loading = false;`,
    `  var retryMs = 600;`,
    `  function injectBundle(sig) {`,
    `    if (loading) return;`,
    `    loading = true;`,
    `    var prev = document.getElementById('crossmem-host-widget-script');`,
    `    if (prev) { try { prev.remove(); } catch (e) {} }`,
    `    var s = document.createElement('script');`,
    `    s.id = 'crossmem-host-widget-script';`,
    `    s.async = true;`,
    `    s.src = BASE + '/api/ui/host-widget.js?host=' + HOST + '&t=' + Date.now();`,
    `    s.onload = function() {`,
    `      loading = false;`,
    `      retryMs = 600;`,
    `      loadedSig = String(window.__crossmemHostWidgetSig || sig || 'loaded');`,
    `    };`,
    `    s.onerror = function() {`,
    `      loading = false;`,
    `      retryMs = Math.min(10000, Math.round(retryMs * 1.6));`,
    `      setTimeout(checkAndLoad, retryMs);`,
    `    };`,
    `    (document.head || document.documentElement).appendChild(s);`,
    `  }`,
    `  function checkAndLoad() {`,
    `    if (loading) return;`,
    `    fetch(BASE + '/api/ui/host-widget-meta?host=' + HOST, { cache: 'no-store' })`,
    `      .then(function(r) { return r.ok ? r.json() : null; })`,
    `      .then(function(meta) {`,
    `        if (!meta || !meta.ok) throw new Error('offline');`,
    `        var sig = String(meta.sig || '');`,
    `        if (!window.__crossmemCodexTopbarAlive || (sig && sig !== loadedSig)) {`,
    `          injectBundle(sig);`,
    `        }`,
    `      })`,
    `      .catch(function() {`,
    `        if (!window.__crossmemCodexTopbarAlive) {`,
    `          retryMs = Math.min(10000, Math.round(retryMs * 1.5));`,
    `          setTimeout(checkAndLoad, retryMs);`,
    `        }`,
    `      });`,
    `  }`,
    `  if (document.readyState === 'loading') {`,
    `    document.addEventListener('DOMContentLoaded', checkAndLoad, { once: true });`,
    `  } else {`,
    `    setTimeout(checkAndLoad, 150);`,
    `  }`,
    `  setInterval(checkAndLoad, 60000);`,
    `  window.addEventListener('focus', function() { setTimeout(checkAndLoad, 400); });`,
    `})();`,
    `</script>`,
    OPENCODE_LOADER_END,
  ].join('\n');
}

export function injectOpenCodeLoaderIntoHtml(html, opts = {}) {
  const raw = String(html || '');
  const stripped = stripOpenCodeLoaderFromHtml(raw);
  const snippet = buildOpenCodeLoaderSnippet(opts);
  if (/<\/body>/i.test(stripped)) {
    return stripped.replace(/([ \t]*)<\/body>/i, `${snippet}\n$1</body>`);
  }
  if (/<\/html>/i.test(stripped)) {
    return stripped.replace(/([ \t]*)<\/html>/i, `${snippet}\n$1</html>`);
  }
  return `${stripped.replace(/\s*$/, '')}\n${snippet}\n`;
}

export function stripOpenCodeLoaderFromHtml(html) {
  const raw = String(html || '');
  const beginEsc = OPENCODE_LOADER_BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const endEsc = OPENCODE_LOADER_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${beginEsc}[\\s\\S]*?${endEsc}\\r?\\n?`, 'g');
  return raw.replace(re, '');
}

export function resolveOpenCodeAsarPath(homeDir = os.homedir(), explicitAsarPath = '') {
  if (explicitAsarPath && fs.existsSync(explicitAsarPath)) {
    return path.resolve(explicitAsarPath);
  }
  if (process.env.CROSSMEM_OPENCODE_ASAR && fs.existsSync(process.env.CROSSMEM_OPENCODE_ASAR)) {
    return path.resolve(process.env.CROSSMEM_OPENCODE_ASAR);
  }
  const candidates = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    candidates.push(
      path.join(localAppData, 'Programs', 'ai.opencode.desktop', 'resources', 'app.asar'),
      path.join(localAppData, 'Programs', 'OpenCode', 'resources', 'app.asar'),
      path.join('C:', 'Program Files', 'OpenCode', 'resources', 'app.asar'),
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/OpenCode.app/Contents/Resources/app.asar',
      path.join(homeDir, 'Applications', 'OpenCode.app', 'Contents', 'Resources', 'app.asar'),
    );
  } else {
    candidates.push(
      '/opt/OpenCode/resources/app.asar',
      '/usr/lib/opencode/resources/app.asar',
      '/usr/share/opencode/resources/app.asar',
      path.join(homeDir, '.local', 'share', 'opencode-desktop', 'resources', 'app.asar'),
    );
  }
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {}
  }
  return '';
}

export function getOpenCodeBackupPath(asarPath) {
  return `${asarPath}.crossmem.bak`;
}

export function isOpenCodeDesktopRunning() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq OpenCode.exe', '/NH', '/FO', 'CSV'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 2500,
      });
      return /"OpenCode\.exe"/i.test(out);
    }
    if (process.platform === 'darwin') {
      const out = execFileSync('pgrep', ['-x', 'OpenCode'], { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] });
      return out.trim().length > 0;
    }
    const out = execFileSync('pgrep', ['-f', 'opencode.*electron|OpenCode'], { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

export function stopOpenCodeDesktopProcess() {
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill.exe', ['/IM', 'OpenCode.exe', '/F'], { windowsHide: true, timeout: 5000, stdio: 'ignore' });
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline && isOpenCodeDesktopRunning()) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120);
      }
      return !isOpenCodeDesktopRunning();
    }
    if (process.platform === 'darwin') {
      execFileSync('osascript', ['-e', 'tell application "OpenCode" to quit'], { timeout: 4000, stdio: 'ignore' });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700);
      return true;
    }
    execFileSync('pkill', ['-f', 'OpenCode'], { timeout: 3000, stdio: 'ignore' });
    return true;
  } catch {
    return !isOpenCodeDesktopRunning();
  }
}

export function getOpenCodeAsarPatchStatus(opts = {}) {
  const asarPath = resolveOpenCodeAsarPath(opts.homeDir || os.homedir(), opts.asarPath || '');
  if (!asarPath) {
    return { ok: true, found: false, patched: false, hasBackup: false, asarPath: '', appVersion: '' };
  }
  const bakPath = getOpenCodeBackupPath(asarPath);
  const hasBackup = fs.existsSync(bakPath);
  let patched = false;
  let appVersion = '';
  try {
    const htmlRes = readAsarFile(asarPath, OPENCODE_INDEX_REL);
    if (htmlRes) {
      const txt = htmlRes.content.toString('utf8');
      patched = txt.includes(OPENCODE_LOADER_BEGIN) && txt.includes(OPENCODE_LOADER_END);
    }
    const pkgRes = readAsarFile(asarPath, 'package.json');
    if (pkgRes) {
      const pkg = JSON.parse(pkgRes.content.toString('utf8'));
      appVersion = String(pkg?.version || '');
    }
  } catch (err) {
    return { ok: false, found: true, patched: false, hasBackup, asarPath, appVersion, error: err.message };
  }
  return { ok: true, found: true, patched, hasBackup, asarPath, appVersion };
}

/**
 * Patches OpenCode Desktop's `resources/app.asar` with CrossMem's tiny self-healing loader
 * pointing to the single-source Core Daemon (`127.0.0.1:39229/api/ui/host-widget.js?host=opencode`).
 * Always creates an untouched `.crossmem.bak` backup before first modification.
 */
export function patchOpenCodeDesktopAsar(opts = {}) {
  const asarPath = resolveOpenCodeAsarPath(opts.homeDir || os.homedir(), opts.asarPath || '');
  if (!asarPath) {
    return { ok: false, found: false, patched: false, error: 'OpenCode Desktop resources/app.asar not found.' };
  }

  const htmlEntry = readAsarFile(asarPath, OPENCODE_INDEX_REL);
  if (!htmlEntry) {
    return { ok: false, found: true, patched: false, asarPath, error: `${OPENCODE_INDEX_REL} not found inside OpenCode app.asar.` };
  }
  const currentHtml = htmlEntry.content.toString('utf8');
  const nextHtml = injectOpenCodeLoaderIntoHtml(currentHtml, { port: opts.port || resolveActiveCoreDaemonPort() });

  if (currentHtml === nextHtml && !opts.force) {
    return {
      ok: true,
      found: true,
      patched: true,
      alreadyPatched: true,
      changed: false,
      asarPath,
      backupPath: getOpenCodeBackupPath(asarPath),
    };
  }

  const running = !opts.skipProcessCheck && isOpenCodeDesktopRunning();
  if (running) {
    if (!opts.restart) {
      return {
        ok: false,
        found: true,
        patched: currentHtml.includes(OPENCODE_LOADER_BEGIN),
        needsRestart: true,
        asarPath,
        error: 'OpenCode Desktop is currently running. Close OpenCode or pass --restart to apply the CrossMem UI patch safely.',
      };
    }
    stopOpenCodeDesktopProcess();
  }

  // Never overwrite an untouched backup with an already-patched file!
  const backupPath = getOpenCodeBackupPath(asarPath);
  const currentHasMarker = currentHtml.includes(OPENCODE_LOADER_BEGIN);
  if (!currentHasMarker) {
    try {
      fs.copyFileSync(asarPath, backupPath);
    } catch (err) {
      return { ok: false, found: true, patched: false, asarPath, error: `Failed to write backup ${backupPath}: ${err.message}` };
    }
  }

  try {
    patchAsarFileEntries(asarPath, { [OPENCODE_INDEX_REL]: Buffer.from(nextHtml, 'utf8') });
  } catch (err) {
    if (err && err.code === 'ASAR_LOCKED') {
      return {
        ok: false,
        found: true,
        patched: currentHasMarker,
        needsRestart: true,
        asarPath,
        error: 'OpenCode Desktop holds app.asar open. Close OpenCode or pass --restart to apply.',
      };
    }
    return { ok: false, found: true, patched: currentHasMarker, asarPath, error: err.message };
  }

  return {
    ok: true,
    found: true,
    patched: true,
    alreadyPatched: false,
    changed: true,
    restartedRequired: running,
    asarPath,
    backupPath,
  };
}

/**
 * Cleanly restores stock OpenCode Desktop `resources/app.asar`:
 * - Uses untouched `app.asar.crossmem.bak` when present and matching the same OpenCode version,
 * - Otherwise surgically removes only the CrossMem loader block from `out/renderer/index.html`.
 */
export function unpatchOpenCodeDesktopAsar(opts = {}) {
  const asarPath = resolveOpenCodeAsarPath(opts.homeDir || os.homedir(), opts.asarPath || '');
  if (!asarPath) {
    return { ok: true, found: false, unpatched: false, reason: 'OpenCode Desktop not installed.' };
  }

  const htmlEntry = readAsarFile(asarPath, OPENCODE_INDEX_REL);
  const currentHtml = htmlEntry ? htmlEntry.content.toString('utf8') : '';
  const hasMarker = currentHtml.includes(OPENCODE_LOADER_BEGIN);
  const backupPath = getOpenCodeBackupPath(asarPath);
  const hasBackup = fs.existsSync(backupPath);

  if (!hasMarker && !hasBackup) {
    return { ok: true, found: true, unpatched: false, alreadyClean: true, asarPath };
  }

  const running = !opts.skipProcessCheck && isOpenCodeDesktopRunning();
  if (running) {
    if (!opts.restart) {
      return {
        ok: false,
        found: true,
        unpatched: false,
        needsRestart: true,
        asarPath,
        error: 'OpenCode Desktop is currently running. Close OpenCode or pass --restart to restore stock app.asar.',
      };
    }
    stopOpenCodeDesktopProcess();
  }

  // Prefer restoring exact untouched backup if its OpenCode version matches current app.asar
  if (hasBackup && hasMarker) {
    let canRestoreBackup = false;
    try {
      const bakHtml = readAsarFile(backupPath, OPENCODE_INDEX_REL)?.content.toString('utf8') || '';
      const bakPkg = JSON.parse(readAsarFile(backupPath, 'package.json')?.content.toString('utf8') || '{}');
      const curPkg = JSON.parse(readAsarFile(asarPath, 'package.json')?.content.toString('utf8') || '{}');
      canRestoreBackup = !bakHtml.includes(OPENCODE_LOADER_BEGIN) && (!bakPkg.version || !curPkg.version || bakPkg.version === curPkg.version);
    } catch {}
    if (canRestoreBackup) {
      try {
        fs.copyFileSync(backupPath, asarPath);
        try { fs.rmSync(backupPath, { force: true }); } catch {}
        return { ok: true, found: true, unpatched: true, method: 'backup_restore', asarPath };
      } catch (err) {
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY')) {
          return { ok: false, found: true, unpatched: false, needsRestart: true, asarPath, error: 'OpenCode holds app.asar open.' };
        }
      }
    }
  }

  if (hasMarker) {
    const cleanHtml = stripOpenCodeLoaderFromHtml(currentHtml);
    try {
      patchAsarFileEntries(asarPath, { [OPENCODE_INDEX_REL]: Buffer.from(cleanHtml, 'utf8') });
    } catch (err) {
      if (err && err.code === 'ASAR_LOCKED') {
        return { ok: false, found: true, unpatched: false, needsRestart: true, asarPath, error: 'OpenCode holds app.asar open.' };
      }
      return { ok: false, found: true, unpatched: false, asarPath, error: err.message };
    }
  }

  if (hasBackup) {
    try { fs.rmSync(backupPath, { force: true }); } catch {}
  }

  return { ok: true, found: true, unpatched: hasMarker, method: hasMarker ? 'surgical_strip' : 'backup_cleanup', asarPath };
}
