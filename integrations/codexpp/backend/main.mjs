import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXT_ROOT = path.resolve(__dirname, '..');

function resolveCrossmemDir() {
  const envRoot = String(process.env.CROSSMEM_ROOT || '').trim();
  if (envRoot && fs.existsSync(path.join(envRoot, 'src', 'codex_launcher.js'))) {
    return envRoot;
  }
  const ptrFile = path.join(EXT_ROOT, 'crossmem-root.json');
  if (fs.existsSync(ptrFile)) {
    try {
      const obj = JSON.parse(fs.readFileSync(ptrFile, 'utf8'));
      if (obj?.crossmemRoot && fs.existsSync(path.join(obj.crossmemRoot, 'src', 'codex_launcher.js'))) {
        return obj.crossmemRoot;
      }
    } catch {}
  }
  // Relative dev fallback (`integrations/codexpp/backend` -> repo root)
  const devRoot = path.resolve(EXT_ROOT, '..', '..');
  if (fs.existsSync(path.join(devRoot, 'src', 'codex_launcher.js'))) {
    return devRoot;
  }
  return '';
}

export default async function initCrossmemCodexPlusBackend(ctx = {}) {
  const cmDir = resolveCrossmemDir();
  const daemonPort = Number(process.env.CROSSMEM_DAEMON_PORT || 39229);
  let daemonProbe = { checkedAt: 0, alive: false };

  async function probeDaemonFast() {
    const now = Date.now();
    if (now - daemonProbe.checkedAt < 15_000) return daemonProbe.alive;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 700);
      const r = await fetch(`http://127.0.0.1:${daemonPort}/api/daemon/health`, { signal: ctrl.signal });
      clearTimeout(t);
      const data = r.ok ? await r.json().catch(() => null) : null;
      daemonProbe = {
        checkedAt: now, alive: Boolean(data?.ok && data?.daemon === 'crossmem-core'),
        contextStream: Boolean(data?.codexContextStream),
      };
    } catch {
      daemonProbe = { checkedAt: now, alive: false };
    }
    return daemonProbe.alive;
  }

  async function callCoreDaemon(method, params, hostSource) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), params?.deadlineAt ? 3500 : 25_000);
    try {
      const r = await fetch(`http://127.0.0.1:${daemonPort}/api/bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method, params: params || {}, hostSource: hostSource || 'codex' }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!r.ok) {
        daemonProbe = { checkedAt: Date.now(), alive: false };
        return null;
      }
      return await r.json();
    } catch {
      clearTimeout(t);
      daemonProbe = { checkedAt: Date.now(), alive: false };
      return null;
    }
  }

  let localMod = null;
  const bridges = new Map();
  const getLocalBridge = async (hostSource = 'codex') => {
    if (!localMod) {
      if (!cmDir) return null;
      const modUrl = pathToFileURL(path.join(cmDir, 'src', 'codex_launcher.js')).href;
      localMod = await import(modUrl);
    }
    const k = hostSource === 'claude' ? 'claude' : 'codex';
    if (!bridges.has(k)) bridges.set(k, localMod.createCrossmemHostBridge({ hostSource: k }));
    return bridges.get(k);
  };

  if (typeof ctx.onDispose === 'function') {
    ctx.onDispose(() => {
      for (const b of bridges.values()) {
        try { b.close(); } catch {}
      }
      bridges.clear();
    });
  }

  return {
    async dispatch({ method, params, hostSource } = {}) {
      try {
        const rpcMethod = String(method || '');
        const host = hostSource || 'codex';
        if (rpcMethod === 'contextStreamPort') {
          const supported = host === 'codex' && await probeDaemonFast() && daemonProbe.contextStream;
          return { ok: true, port: supported ? daemonPort : 0 };
        }
        // Prefer the unified CrossMem Core Daemon (127.0.0.1:39229) when running so all IDEs share 1 engine!
        if (await probeDaemonFast()) {
          const viaDaemon = await callCoreDaemon(rpcMethod, params, host);
          if (viaDaemon && typeof viaDaemon === 'object') return viaDaemon;
          // Do not replay a write into a second connection after a lost reply.
          if (params?.deadlineAt) return { ok: false, code: 'BOOKMARK_TIMEOUT' };
        }
        const b = await getLocalBridge(host);
        if (!b) {
          return {
            ok: false,
            error: 'CrossMem installation not found. Re-run `crossmem setup --codexpp`.',
          };
        }
        return await b.handle(rpcMethod, params || {});
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    },
  };
}
