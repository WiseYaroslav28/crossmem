import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { getPaths, loadConfig, patchIdeProfile, resolveEffectiveConfig } from './config.js';
import { openDatabase, runInTransaction } from './db.js';
import { getSetting, setSetting } from './settings_store.js';
import { deleteBookmark, saveBookmark } from './bookmarks.js';

const scope = 'ide:antigravity';
const uiKeys = { showSearchButton:'showSearchButton', showMemoryButton:'showMemoryButton',
  showBookmarksButton:'showBookmarksButton', showContextButton:'showContextButton',
  contextEnabled: 'ctxEnabled', contextShowMiniBar: 'ctxTopbarIndicator',
  contextAutoPopup: 'ctxAutoAlert', contextThreshold: 'ctxAlertThreshold', chatWidth: 'chatWidth', panelTheme: 'panelTheme',
  promptNavEnabled: 'bookmarksEnabled', quotaEnabled: 'quotaEnabled', hideLangCapsule: 'showLangPill', domTranslationEnabled: 'domTranslationEnabled' };
const searchKeys = { smartSearch: 'smartSearch', graphEnabled: 'graphEnabled', vectorEnabled: 'vectorEnabled',
  vectorModel: 'vectorModel', embeddingProvider: 'embeddingProvider', ollamaEmbedModel: 'ollamaEmbedModel',
  geminiEmbedModel: 'geminiEmbedModel', decisionRerankEnabled: 'rerankEnabled', rerankEngine: 'rerankEngine' };
const moduleKeys = { projectMemoryEnabled: 'projectMemoryEnabled', smartCompactEnabled: 'smartCompactEnabled' };
const projection = { ui: uiKeys, modules: moduleKeys, search: searchKeys };
const invert = (key, val) => key === 'hideLangCapsule' ? !val : val;

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function readLegacy(file) {
  if (!file || !fs.existsSync(file)) return {};
  return object(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')));
}

function put(db, key, value) {
  const res = setSetting(db, scope, key, value);
  if (!res.ok) throw new Error(res.error);
}

function splitSettings(patch, cfg, migrating = false) {
  const native = { ...object(patch.toolkitSettings) };
  const shared = {};
  for (const [section, fields] of Object.entries(projection)) {
    for (const [field, name] of Object.entries(fields)) {
      if (!Object.hasOwn(native, field)) continue;
      const value = native[field];
      delete native[field];
      if (migrating) {
        if (cfg.profiles?.agy?.[section]?.[name] !== undefined) continue;
        if (section === 'search' && cfg.search?.syncedAt > (patch.searchSyncedAt || 0)) continue;
      }
      (shared[section] ||= {})[name] = invert(field, value);
    }
  }
  for (const key of ['autoUpdate', 'updateChannel']) {
    if (patch[key] !== undefined) (shared.ui ||= {})[key] = patch[key];
  }
  return { shared, native };
}

function getSettings(db) {
  const cfg = resolveEffectiveConfig(loadConfig(), 'agy');
  const toolkitSettings = { ...getSetting(db, scope, 'nativeToolkit', {}) };
  for (const [section, fields] of Object.entries(projection)) {
    for (const [key, name] of Object.entries(fields)) {
      const value = cfg[section]?.[name];
      if (value !== undefined) toolkitSettings[key] = invert(key, value);
    }
  }
  return {
    autoUpdate: cfg.ui?.autoUpdate !== false, updateChannel: cfg.ui?.updateChannel || 'stable',
    updateChannelExplicit: getSetting(db, scope, 'updateChannelExplicit', false) || cfg.ui?.updateChannel === 'beta',
    uiLang: getSetting(db, scope, 'uiLang'), preferredLocale: getSetting(db, scope, 'preferredLocale'),
    toolkitSettings,
  };
}

function writeSettings(db, patch, migrating = false) {
  const { shared, native } = splitSettings(patch, loadConfig(), migrating);
  if (Object.keys(shared).length) patchIdeProfile('agy', shared);
  runInTransaction(db, () => {
    if (Object.keys(native).length) put(db, 'nativeToolkit', { ...getSetting(db, scope, 'nativeToolkit', {}), ...native });
    for (const key of ['uiLang', 'preferredLocale']) if (patch[key]) put(db, key, patch[key]);
    if (patch.updateChannel) put(db, 'updateChannelExplicit', true);
    if (migrating) put(db, 'nativeSettingsVersion', 1);
  });
}

function migrateSettings(db, settingsFile) {
  if (getSetting(db, scope, 'nativeSettingsVersion')) return;
  const previous = getSetting(db, scope, 'toolkitSettings', {});
  let legacy;
  try { legacy = readLegacy(settingsFile); }
  catch (e) {
    if (!Object.keys(object(previous)).length) throw e;
    legacy = {};
  }
  loadConfig(); // Honour an existing config.json before applying any old AGY values.
  const rawCfg = getSetting(db, 'global', 'crossmem_config');
  const patch = {
    toolkitSettings: { ...object(legacy.toolkitSettings), ...object(previous) },
    searchSyncedAt: getSetting(db, scope, 'searchSyncedAt', legacy.searchSyncedAt),
    uiLang: getSetting(db, scope, 'uiLang', legacy.uiLang),
    preferredLocale: getSetting(db, scope, 'preferredLocale', legacy.preferredLocale),
  };
  if (!rawCfg?.ui) {
    patch.autoUpdate = getSetting(db, 'global', 'autoUpdate', legacy.autoUpdate);
    patch.updateChannel = getSetting(db, 'global', 'updateChannel', legacy.updateChannel);
  }
  // Preserve the original JSON and SQLite toolkitSettings. Also save the
  // pre-migration destinations once, in case the profile needs restoring.
  if (!getSetting(db, scope, 'beforeNativeSettings')) {
    const agy = rawCfg?.profiles?.agy;
    put(db, 'beforeNativeSettings', { ui: rawCfg?.ui, search: rawCfg?.search,
      profile: { ui: agy?.ui, search: agy?.search, modules: agy?.modules } });
  }
  writeSettings(db, patch, true);
}

// Only DOM-specific identifiers live here. The bookmark contents, timestamps and
// deletion lifecycle belong to the shared bookmarks table (including /btw chats).
function installBookmarkKeys(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS agy_bookmark_keys (
    bookmark_id TEXT PRIMARY KEY REFERENCES bookmarks(id) ON DELETE CASCADE,
    native_key TEXT NOT NULL
  )`);
}

function nativeKey(row) {
  const s = row.anchor_text.replace(/\s+/g, ' ').trim().slice(0, 180);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (row.role === 'assistant' ? 'a:' : '') + (h >>> 0).toString(36) + '#0';
}

function bookmarkId(uid, key) {
  return 'bm_agy_' + createHash('sha1').update(uid + '|' + key).digest('hex').slice(0, 12);
}

function listNative(db) {
  const entries = db.prepare(`SELECT b.*, k.native_key FROM bookmarks b
    LEFT JOIN agy_bookmark_keys k ON k.bookmark_id = b.id
    WHERE b.source = 'agy' AND b.session_uid LIKE 'agy:%'
    ORDER BY k.native_key IS NULL, b.created_at, b.id`).all();
  const store = Object.create(null);
  const ids = new Map();
  for (const row of entries) {
    const cid = row.session_uid.slice(4);
    const rec = store[cid] ||= { items: Object.create(null), updatedAt: 0 };
    const base = row.native_key || nativeKey(row);
    let key = base;
    let i = 1;
    while (rec.items[key]) key = base.replace(/#\d+$/, '') + '#' + i++;
    ids.set(cid + '::' + key, row.id);
    rec.updatedAt = Math.max(rec.updatedAt, Date.parse(row.updated_at) || 0);
    rec.items[key] = { preview: row.anchor_text, note: row.note, role: row.role === 'assistant' ? 'agent' : 'user',
      createdAt: Date.parse(row.created_at) || 0 };
  }
  return { store, ids };
}

function saveNative(db, store, { changed, deleted, migrating = false } = {}) {
  const ids = migrating ? null : listNative(db).ids;
  const changes = Array.isArray(changed) ? new Set(changed) : null;
  const removals = new Set(Array.isArray(deleted) ? deleted : []);
  const find = db.prepare('SELECT session_uid, source, updated_at, note FROM bookmarks WHERE id = ?');
  const attach = db.prepare('INSERT OR REPLACE INTO agy_bookmark_keys(bookmark_id, native_key) VALUES (?, ?)');
  for (const ref of removals) {
    if (ids?.has(ref)) deleteBookmark(db, ids.get(ref));
  }
  for (const [rawId, rec] of Object.entries(object(store))) {
    const cid = rawId.replace(/^agy:/, '');
    if (!cid || cid.includes(':')) continue;
    const uid = 'agy:' + cid;
    for (const [key, bm] of Object.entries(object(rec?.items))) {
      const ref = cid + '::' + key;
      if (!key || !bm || typeof bm !== 'object' || removals.has(ref) || (changes && !changes.has(ref))) continue;
      const id = ids?.get(ref) || bookmarkId(uid, key);
      const prev = find.get(id);
      if (prev && (prev.source !== 'agy' || prev.session_uid !== uid)) throw new Error('Bookmark ID conflict');
      const created = Number(bm.createdAt) || Number(rec.updatedAt) || Date.now();
      const updated = Number(rec.updatedAt) || created;
      // Old AGY mirrors used the same ID and sometimes mapped 'agent' to
      // 'user'. Preserve a later CrossMem note edit while repairing the role.
      const anchorText = String(bm.preview ?? bm.text ?? bm.note ?? key);
      const note = migrating && prev && Date.parse(prev.updated_at) > updated ? prev.note : String(bm.note || '');
      const role = ['agent', 'assistant'].includes(bm.role) || key.startsWith('a:') ? 'assistant' : 'user';
      const result = saveBookmark(db, { id, sessionUid: uid, source: 'agy', role, anchorText, note });
      if (!result.ok) throw new Error(result.error);
      attach.run(id, key);
      // Native bookmarks predate the common editor's length caps.
      db.prepare(`UPDATE bookmarks SET anchor_text=?, note=?, created_at=coalesce(?,created_at),
        updated_at=coalesce(?,updated_at) WHERE id=?`).run(anchorText, note, prev ? null : new Date(created).toISOString(),
        migrating ? new Date(Math.max(updated, Date.parse(prev?.updated_at) || 0)).toISOString() : null, id);
    }
  }
}

function migrateBookmarks(db, bookmarksFile) {
  if (getSetting(db, scope, 'nativeBookmarksVersion')) return;
  runInTransaction(db, () => {
    if (getSetting(db, scope, 'nativeBookmarksVersion')) return;
    const saved = getSetting(db, scope, 'bookmarks');
    if (saved == null && (!bookmarksFile || !fs.existsSync(bookmarksFile)) &&
        !db.prepare("SELECT 1 FROM bookmarks WHERE source='agy' LIMIT 1").get()) {
      // A pre-server AGY install may have bookmarks only in browser storage.
      // Ask for its first import once, never after an explicit empty snapshot.
      put(db, 'nativeBookmarkImportPending', true);
    }
    // Existing AGY SQLite snapshots took precedence over the JSON mirror.
    // Keep both originals for rollback. Never replay one on a later launch.
    saveNative(db, saved ?? readLegacy(bookmarksFile), { migrating: true });
    put(db, 'nativeBookmarksVersion', 1);
  });
}

export function createAntigravityStore({ settingsFile, bookmarksFile, db = openDatabase(getPaths().dbPath) } = {}) {
  // Migrate each legacy source on its first use. A damaged or locked backup
  // must not disable search or the other store. Failed migrations remain retryable.
  let settingsReady = false;
  let bookmarksReady = false;
  function ensureSettings() {
    if (!settingsReady) migrateSettings(db, settingsFile);
    settingsReady = true;
  }
  function ensureBookmarks() {
    if (bookmarksReady) return;
    installBookmarkKeys(db);
    migrateBookmarks(db, bookmarksFile);
    bookmarksReady = true;
  }
  return {
    db,
    getSettings() { ensureSettings(); return getSettings(db); },
    saveSettings(patch) { ensureSettings(); writeSettings(db, patch); return getSettings(db); },
    getBookmarks() { ensureBookmarks(); return listNative(db).store; },
    bookmarksAuthoritative() {
      ensureBookmarks();
      if (!getSetting(db, scope, 'nativeBookmarkImportPending')) return true;
      if (!db.prepare("SELECT 1 FROM bookmarks WHERE source='agy' LIMIT 1").get()) return false;
      put(db, 'nativeBookmarkImportPending', false);
      return true;
    },
    saveBookmarks(bookmarks, changes) {
      ensureBookmarks();
      return runInTransaction(db, () => {
        saveNative(db, bookmarks, changes);
        if (getSetting(db, scope, 'nativeBookmarkImportPending')) put(db, 'nativeBookmarkImportPending', false);
        return listNative(db).store;
      });
    },
    bookmarkRevision() {
      const row = db.prepare("SELECT count(*) AS n, max(updated_at) AS last FROM bookmarks WHERE source='agy'").get();
      return row.n + '/' + (row.last || '');
    },
    close() { db.close(); },
  };
}
