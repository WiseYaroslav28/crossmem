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
  if (!cmDir) {
    return {
      dispatch: async () => ({
        ok: false,
        error: 'CrossMem installation not found. Re-run `crossmem setup --codexpp`.',
      }),
    };
  }
  const modUrl = pathToFileURL(path.join(cmDir, 'src', 'codex_launcher.js')).href;
  const mod = await import(modUrl);
  const bridges = new Map();
  const getBridge = (hostSource = 'codex') => {
    const k = hostSource === 'claude' ? 'claude' : 'codex';
    if (!bridges.has(k)) bridges.set(k, mod.createCrossmemHostBridge({ hostSource: k }));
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
        const b = getBridge(hostSource || 'codex');
        return await b.handle(String(method || ''), params || {});
      } catch (err) {
        return { ok: false, error: String(err?.message || err) };
      }
    },
  };
}
