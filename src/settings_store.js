import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SCOPE_RE = /^[a-z0-9][a-z0-9:._/-]{0,119}$/i;

export const SETTINGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, key)
);
CREATE INDEX IF NOT EXISTS idx_settings_scope ON settings(scope, updated_at DESC);
`;

export function resolveSettingsDbPath(customDbPath = '') {
  if (customDbPath) return customDbPath;
  const override = (process.env.CROSSMEM_HOME || '').trim();
  const home = override ? path.resolve(override) : path.join(os.homedir(), '.crossmem');
  return path.join(home, 'memory.db');
}

/**
 * Normalizes a settings scope into canonical form:
 * - `'global'` -> `'global'`
 * - `'agy' | 'antigravity' | 'ide:agy' | 'ide:antigravity'` -> `'ide:antigravity'`
 * - `'codex' | 'ide:codex'` -> `'ide:codex'`
 * - `'claude' | 'ide:claude'` -> `'ide:claude'`
 * - `'opencode' | 'ide:opencode'` -> `'ide:opencode'`
 * - `'chat:<id>'` -> `'chat:<id>'`
 */
export function normalizeSettingScope(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'global';
  const low = s.toLowerCase();
  if (low === 'global') return 'global';
  if (low === 'agy' || low === 'antigravity' || low === 'ide:agy' || low === 'ide:antigravity') return 'ide:antigravity';
  if (low === 'codex' || low === 'ide:codex') return 'ide:codex';
  if (low === 'claude' || low === 'ide:claude') return 'ide:claude';
  if (low === 'opencode' || low === 'ide:opencode') return 'ide:opencode';
  if (low.startsWith('chat:')) {
    const id = s.slice(5).trim().slice(0, 110);
    if (id && VALID_SCOPE_RE.test(`chat:${id}`)) return `chat:${id}`;
    return '';
  }
  if (VALID_SCOPE_RE.test(low)) return low;
  return '';
}

export function ideKeyToSettingsScope(ideKey) {
  const s = String(ideKey || '').trim().toLowerCase();
  if (s === 'agy' || s === 'antigravity') return 'ide:antigravity';
  if (s === 'codex') return 'ide:codex';
  if (s === 'claude') return 'ide:claude';
  if (s === 'opencode') return 'ide:opencode';
  return normalizeSettingScope(s);
}

export function isValidSettingKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 120 && !FORBIDDEN_KEYS.has(key);
}

export function ensureSettingsTable(db) {
  db.exec(SETTINGS_TABLE_SQL);
}

function isDbHandle(x) {
  return Boolean(x && typeof x === 'object' && typeof x.prepare === 'function' && typeof x.exec === 'function');
}

function withSettingsDb(dbOrOpts, fn) {
  if (isDbHandle(dbOrOpts)) {
    ensureSettingsTable(dbOrOpts);
    return fn(dbOrOpts);
  }
  const dbPath = resolveSettingsDbPath(typeof dbOrOpts === 'string' ? dbOrOpts : (dbOrOpts?.dbPath || ''));
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  try {
    if (dbPath !== ':memory:') {
      try { db.exec('PRAGMA journal_mode = WAL;'); } catch {}
      try { db.exec('PRAGMA synchronous = NORMAL;'); } catch {}
    }
    try { db.exec('PRAGMA busy_timeout = 5000;'); } catch {}
    ensureSettingsTable(db);
    return fn(db);
  } finally {
    try { db.close(); } catch {}
  }
}

function safeParseJson(raw, fallback = undefined) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getSetting(dbOrOpts, scope, key, fallback = undefined) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope || !isValidSettingKey(key)) return fallback;
  return withSettingsDb(dbOrOpts, (db) => {
    const row = db.prepare('SELECT value_json FROM settings WHERE scope = ? AND key = ?').get(normScope, key);
    if (!row) return fallback;
    return safeParseJson(row.value_json, fallback);
  });
}

export function getSettingWithMeta(dbOrOpts, scope, key) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope || !isValidSettingKey(key)) return null;
  return withSettingsDb(dbOrOpts, (db) => {
    const row = db.prepare('SELECT value_json, updated_at FROM settings WHERE scope = ? AND key = ?').get(normScope, key);
    if (!row) return null;
    return {
      scope: normScope,
      key,
      value: safeParseJson(row.value_json, null),
      updatedAt: row.updated_at || '',
    };
  });
}

export function getScopeSettings(dbOrOpts, scope) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope) return {};
  return withSettingsDb(dbOrOpts, (db) => {
    const rows = db.prepare('SELECT key, value_json FROM settings WHERE scope = ? ORDER BY key ASC').all(normScope);
    const out = {};
    for (const r of rows) {
      if (!isValidSettingKey(r.key)) continue;
      out[r.key] = safeParseJson(r.value_json, null);
    }
    return out;
  });
}

export function listAllSettings(dbOrOpts, opts = {}) {
  return withSettingsDb(dbOrOpts, (db) => {
    const scopesFilter = Array.isArray(opts.scopes) && opts.scopes.length
      ? opts.scopes.map((s) => normalizeSettingScope(s)).filter(Boolean)
      : null;
    let rows;
    if (scopesFilter && scopesFilter.length) {
      const ph = scopesFilter.map(() => '?').join(',');
      rows = db.prepare(`SELECT scope, key, value_json, updated_at FROM settings WHERE scope IN (${ph}) ORDER BY scope ASC, key ASC`).all(...scopesFilter);
    } else {
      rows = db.prepare('SELECT scope, key, value_json, updated_at FROM settings ORDER BY scope ASC, key ASC').all();
    }
    const grouped = {};
    for (const r of rows) {
      if (!isValidSettingKey(r.key)) continue;
      if (!grouped[r.scope]) grouped[r.scope] = {};
      grouped[r.scope][r.key] = safeParseJson(r.value_json, null);
    }
    return grouped;
  });
}

export function setSetting(dbOrOpts, scope, key, value) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope) return { ok: false, error: 'Invalid settings scope.' };
  if (!isValidSettingKey(key)) return { ok: false, error: 'Invalid settings key.' };
  const now = new Date().toISOString();
  const serialized = JSON.stringify(value === undefined ? null : value);
  return withSettingsDb(dbOrOpts, (db) => {
    db.prepare(`
      INSERT INTO settings(scope, key, value_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(scope, key) DO UPDATE SET
        value_json = excluded.value_json,
        updated_at = excluded.updated_at
    `).run(normScope, key, serialized, now);
    return { ok: true, scope: normScope, key, value, updatedAt: now };
  });
}

export function patchScopeSettings(dbOrOpts, scope, patch = {}, opts = {}) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope) return { ok: false, error: 'Invalid settings scope.' };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, error: 'Invalid settings patch object.' };
  }
  const now = new Date().toISOString();
  const deleteNull = Boolean(opts.deleteNull);
  return withSettingsDb(dbOrOpts, (db) => {
    const upsertStmt = db.prepare(`
      INSERT INTO settings(scope, key, value_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(scope, key) DO UPDATE SET
        value_json = excluded.value_json,
        updated_at = excluded.updated_at
    `);
    const delStmt = db.prepare('DELETE FROM settings WHERE scope = ? AND key = ?');
    const updatedKeys = [];
    const deletedKeys = [];

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const [k, v] of Object.entries(patch)) {
        if (!isValidSettingKey(k) || v === undefined) continue;
        if (v === null && deleteNull) {
          delStmt.run(normScope, k);
          deletedKeys.push(k);
        } else {
          upsertStmt.run(normScope, k, JSON.stringify(v), now);
          updatedKeys.push(k);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }

    const rows = db.prepare('SELECT key, value_json FROM settings WHERE scope = ? ORDER BY key ASC').all(normScope);
    const settings = {};
    for (const r of rows) {
      if (isValidSettingKey(r.key)) settings[r.key] = safeParseJson(r.value_json, null);
    }
    return { ok: true, scope: normScope, updatedKeys, deletedKeys, updatedAt: now, settings };
  });
}

export function deleteSetting(dbOrOpts, scope, key) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope || !isValidSettingKey(key)) return { ok: false, deleted: 0 };
  return withSettingsDb(dbOrOpts, (db) => {
    const info = db.prepare('DELETE FROM settings WHERE scope = ? AND key = ?').run(normScope, key);
    return { ok: true, scope: normScope, key, deleted: Number(info?.changes || 0) };
  });
}

export function clearScopeSettings(dbOrOpts, scope) {
  const normScope = normalizeSettingScope(scope);
  if (!normScope) return { ok: false, deletedCount: 0 };
  return withSettingsDb(dbOrOpts, (db) => {
    const info = db.prepare('DELETE FROM settings WHERE scope = ?').run(normScope);
    return { ok: true, scope: normScope, deletedCount: Number(info?.changes || 0) };
  });
}

/**
 * Reads the canonical CrossMem config snapshot from `memory.db` (`scope='global', key='crossmem_config'`).
 * Returns `{ config, updatedAtMs }` or `null` if not stored yet.
 */
export function readConfigSnapshotFromDb(dbPath = '') {
  try {
    const resolved = resolveSettingsDbPath(dbPath);
    if (resolved !== ':memory:' && !fs.existsSync(resolved)) return null;
    const meta = getSettingWithMeta(resolved, 'global', 'crossmem_config');
    if (!meta || !meta.value || typeof meta.value !== 'object' || Array.isArray(meta.value)) return null;
    const updatedAtMs = Date.parse(meta.updatedAt || '') || 0;
    return { config: meta.value, updatedAtMs };
  } catch {
    return null;
  }
}

/**
 * Atomically writes the canonical CrossMem config snapshot plus clean scoped mirrors
 * (`global` + `ide:*`) into `memory.db`'s `settings` table.
 */
export function writeConfigSnapshotToDb(dbPath = '', cfg = {}) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return false;
  try {
    const resolved = resolveSettingsDbPath(dbPath);
    const now = new Date().toISOString();
    withSettingsDb(resolved, (db) => {
      const upsertStmt = db.prepare(`
        INSERT INTO settings(scope, key, value_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(scope, key) DO UPDATE SET
          value_json = excluded.value_json,
          updated_at = excluded.updated_at
      `);
      db.exec('BEGIN IMMEDIATE');
      try {
        upsertStmt.run('global', 'crossmem_config', JSON.stringify(cfg), now);
        upsertStmt.run('global', 'autoUpdate', JSON.stringify(cfg.ui?.autoUpdate !== false), now);
        upsertStmt.run('global', 'updateChannel', JSON.stringify(cfg.ui?.updateChannel === 'beta' ? 'beta' : 'stable'), now);
        if (cfg.search && typeof cfg.search === 'object') {
          upsertStmt.run('global', 'search', JSON.stringify(cfg.search), now);
        }
        if (Array.isArray(cfg.enabledSources)) {
          upsertStmt.run('global', 'enabledSources', JSON.stringify(cfg.enabledSources), now);
        }
        if (typeof cfg.strictWorkspace === 'boolean') {
          upsertStmt.run('global', 'strictWorkspace', JSON.stringify(cfg.strictWorkspace), now);
        }
        if (typeof cfg.showcasePreset === 'string') {
          upsertStmt.run('global', 'showcasePreset', JSON.stringify(cfg.showcasePreset), now);
        }
        if (cfg.profiles && typeof cfg.profiles === 'object' && !Array.isArray(cfg.profiles)) {
          for (const [ide, prof] of Object.entries(cfg.profiles)) {
            const ideScope = ideKeyToSettingsScope(ide);
            if (!ideScope || ideScope === 'global') continue;
            if (prof && typeof prof === 'object' && !Array.isArray(prof)) {
              upsertStmt.run(ideScope, 'profile', JSON.stringify(prof), now);
            }
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch {}
        throw err;
      }
    });
    return true;
  } catch {
    return false;
  }
}
