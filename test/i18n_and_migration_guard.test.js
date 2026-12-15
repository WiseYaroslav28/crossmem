import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { UI_STRINGS } from '../src/ui_i18n.js';
import { openDatabase } from '../src/db.js';
import { runChronicleConsolidation, planDeepConsolidation } from '../src/chronicle_sleep.js';
import { registerMedia, searchMedia } from '../src/media.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_LOCALES = ['en', 'ru', 'uk', 'de', 'es', 'fr', 'pt-BR', 'tr', 'zh-CN', 'zh-TW', 'ja', 'ko'];

test('i18n Guard 1: all 12 locales in UI_STRINGS have 0 missing/empty/extra keys and matching placeholders', () => {
  const en = UI_STRINGS.en;
  assert.ok(en && Object.keys(en).length > 1000, 'EN dictionary must be loaded');
  const enKeys = Object.keys(en);

  for (const lang of REQUIRED_LOCALES) {
    const dict = UI_STRINGS[lang];
    assert.ok(dict && typeof dict === 'object', `Missing locale: ${lang}`);
    const missing = enKeys.filter((k) => !(k in dict) || !String(dict[k] || '').trim());
    const extra = Object.keys(dict).filter((k) => !(k in en));
    assert.deepEqual(missing, [], `${lang} has missing/empty keys: ${missing.slice(0, 10).join(', ')}`);
    assert.deepEqual(extra, [], `${lang} has extra unknown keys: ${extra.slice(0, 10).join(', ')}`);

    // Verify {placeholder} variables match EN (prevent runtime "{n}" drift!)
    const badPlaceholders = [];
    for (const k of enKeys) {
      const enVars = [...String(en[k]).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
      const locVars = [...String(dict[k]).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
      if (enVars.join(',') !== locVars.join(',')) {
        badPlaceholders.push(`${lang}.${k}: expected {${enVars.join(',')}} got {${locVars.join(',')}}`);
      }
    }
    assert.deepEqual(badPlaceholders, [], `Placeholder mismatch in ${lang}: ${badPlaceholders.slice(0, 8).join('; ')}`);
  }
});

test('i18n Guard 2: UI runtime files must NOT bypass UI_STRINGS with binary isRu/ru Cyrillic ternaries, and diagnostics.js summaryKeys must exist', () => {
  const uiFiles = [
    'src/unified_ui.js',
    'src/agy_adapter.js',
    'src/codex_topbar_runtime.js',
    ...fs.readdirSync(path.join(ROOT, 'src', 'ui')).filter((f) => f.endsWith('.js')).map((f) => `src/ui/${f}`),
  ];

  const violations = [];
  for (const rel of uiFiles) {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    lines.forEach((line, idx) => {
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      // Catch binary `isRu ? '...Кириллица...' : '...'` or `ru ? '...Кириллица...' : '...'`
      // while allowing legitimate DOM/locale matchers or `lbl.xxx || (isRu ? ...)` fallbacks
      if (/\b(?:isRu|ru)\s*\?\s*['"`][^'"`]*[А-Яа-яЁё]/.test(t) && !/(?:lbl|shared|strings\(\))\.\w+\s*\|\|/.test(t)) {
        violations.push(`${rel}:${idx + 1} -> ${t.slice(0, 110)}`);
      }
    });
  }
  assert.deepEqual(violations, [], `Binary RU/EN strings bypassing 12-lang UI_STRINGS:\n${violations.join('\n')}`);

  // Verify every summaryKey referenced in src/diagnostics.js exists in UI_STRINGS.en
  const diagSrc = fs.readFileSync(path.join(ROOT, 'src', 'diagnostics.js'), 'utf8');
  const keys = [...diagSrc.matchAll(/summaryKey\s*:\s*(?:[^,\n]*?)'(diagSum[A-Za-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 18, `Expected >= 18 localized diagnostic summaryKeys, got ${keys.length}`);
  const unknown = [...new Set(keys)].filter((k) => !(k in UI_STRINGS.en));
  assert.deepEqual(unknown, [], `Unknown summaryKeys in diagnostics.js: ${unknown.join(', ')}`);
});

test('Upgrade Migration Smoke: authentic v1.12.11 SQLite DB upgrades cleanly to v1.12.12 (media_fts + extracted_md) with zero data loss and safe provider=off behavior', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-mig-11211-'));
  const dbPath = path.join(tmpDir, 'memory.db');
  let legacy = null;
  let db = null;
  try {
    // 1. Create a pre-v1.12.12 database WITHOUT extracted_md and WITHOUT media_fts
    legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE projects (project_key TEXT PRIMARY KEY, label TEXT NOT NULL, canonical_paths_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE sessions (session_uid TEXT PRIMARY KEY, source TEXT NOT NULL, native_id TEXT NOT NULL, project_key TEXT, title TEXT NOT NULL DEFAULT '', cwd TEXT NOT NULL DEFAULT '', git_branch TEXT NOT NULL DEFAULT '', originator TEXT NOT NULL DEFAULT '', model_hint TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL, file_size INTEGER NOT NULL DEFAULT 0, mtime_ms INTEGER NOT NULL DEFAULT 0, byte_offset INTEGER NOT NULL DEFAULT 0, turn_count INTEGER NOT NULL DEFAULT 0, is_subagent INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL DEFAULT '', last_activity_at TEXT NOT NULL DEFAULT '');
      CREATE TABLE media_index (
        sha256 TEXT PRIMARY KEY, kind TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '',
        file_name TEXT NOT NULL, file_path TEXT NOT NULL, file_size INTEGER NOT NULL DEFAULT 0,
        l0_summary TEXT NOT NULL DEFAULT '', l1_structure_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'pending', provider_used TEXT NOT NULL DEFAULT '',
        project_key TEXT NOT NULL DEFAULT '', source_anchors_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
    `);
    const now = new Date().toISOString();
    legacy.prepare(`INSERT INTO projects VALUES ('proj-legacy', 'LegacyApp', '[]', ?, ?)`).run(now, now);
    legacy.prepare(`INSERT INTO media_index VALUES ('abc123legacy', 'image', 'image/png', 'a.png', '/tmp/a.png', 1024, 'Legacy architecture diagram', '{}', 'ready', 'byok-gemini', 'proj-legacy', '[]', ?)`).run(now);
    legacy.close();
    legacy = null;

    // 2. Upgrade via openDatabase()
    db = openDatabase(dbPath);
    const cols = db.prepare(`PRAGMA table_info(media_index)`).all().map((c) => c.name);
    assert.ok(cols.includes('extracted_md'), 'Migration must add media_index.extracted_md');
    const ftsRow = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='media_fts'`).get();
    assert.ok(ftsRow, 'Migration must create media_fts FTS5 virtual table');

    // Legacy media row preserved and immediately searchable via FTS5!
    const legacyHits = searchMedia(db, { query: 'Legacy architecture', projectKey: 'proj-legacy' });
    assert.equal(legacyHits.items.length, 1);
    assert.equal(legacyHits.items[0].sha256, 'abc123legacy');

    // New document extraction works on upgraded DB
    const htmlFile = path.join(tmpDir, 'notes.html');
    fs.writeFileSync(htmlFile, '<html><body><h1>Миграция v1.12.12</h1><p>Проверка таблицы media_fts прошла успешно.</p></body></html>', 'utf8');
    const reg = registerMedia(db, { filePath: htmlFile, projectKey: 'proj-legacy' });
    assert.equal(reg.ok, true);
    const newHits = searchMedia(db, { query: 'Миграция media_fts', projectKey: 'proj-legacy' });
    assert.equal(newHits.items.length, 1);

    // Offline provider='off' sleep consolidation never crashes
    const det = runChronicleConsolidation(db, { chronicle: { provider: 'off' } }, { dryRun: true });
    assert.equal(det.ok, true);
    const deepOff = await planDeepConsolidation(db, { chronicle: { provider: 'off' } }, { projectKey: 'proj-legacy', deep: true });
    assert.equal(deepOff.ok, true);
    assert.equal(deepOff.deepUsed, false);
  } finally {
    try { legacy?.close(); } catch {}
    try { db?.close(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});
