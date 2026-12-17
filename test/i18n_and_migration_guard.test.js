import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { UI_STRINGS, uiT } from '../src/ui_i18n.js';
import { openDatabase } from '../src/db.js';
import { runChronicleConsolidation, planDeepConsolidation } from '../src/chronicle_sleep.js';
import { registerMedia, searchMedia } from '../src/media.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_LOCALES = ['en', 'ru', 'uk', 'de', 'es', 'fr', 'pt-BR', 'tr', 'zh-CN', 'zh-TW', 'ja', 'ko'];

test('i18n Guard 1: all 12 locales in UI_STRINGS have 0 missing/empty/extra keys, matching placeholders, and working uiT()', () => {
  const en = UI_STRINGS.en;
  assert.ok(en && Object.keys(en).length > 1200, `EN dictionary must be loaded (got ${Object.keys(en || {}).length})`);
  const enKeys = Object.keys(en);

  for (const lang of REQUIRED_LOCALES) {
    const dict = UI_STRINGS[lang];
    assert.ok(dict && typeof dict === 'object', `Missing locale: ${lang}`);
    const missing = enKeys.filter((k) => !(k in dict) || typeof dict[k] !== 'string' || !dict[k].trim());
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

    // Verify uiT() interpolation works across all 12 locales
    const leftTxt = uiT(lang, 'quotaLeftPct', { pct: 75 });
    assert.ok(leftTxt.includes('75') && !leftTxt.includes('{pct}'), `uiT failed for ${lang}.quotaLeftPct: ${leftTxt}`);
  }
});

test('i18n Guard 2: zero half-measures (no binary isRu/lang==="ru" bypasses, no hardcoded Cyrillic UI strings, every t()/uiT()/diag key exists, wrapped_ui 12-lang parity)', () => {
  const strictRuntimeFiles = [
    'src/unified_ui.js',
    'src/desktop_ui.js',
    'src/agy_adapter.js',
    'src/codex_topbar_runtime.js',
    'src/agy_sidecar.js',
    'src/compact_api.js',
    'src/compact_coverage.js',
    'src/topbar_actions.js',
    'src/bookmark_ui.js',
    ...fs.readdirSync(path.join(ROOT, 'src', 'ui')).filter((f) => f.endsWith('.js')).map((f) => `src/ui/${f}`),
  ];

  const violations = [];
  const missingKeyRefs = [];
  for (const rel of strictRuntimeFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const lines = src.split('\n');
    lines.forEach((line, idx) => {
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      // 1. Forbid binary RU/EN branching in UI/runtime/sidecar/compact_api/compact_coverage
      if (/\b(?:isRu|wantRu)\b|\blang\s*===?\s*['"](?:ru|uk)['"]/.test(t)) {
        violations.push(`[binary-lang] ${rel}:${idx + 1} -> ${t.slice(0, 110)}`);
      }
      if (/\bru\s*\?\s*['"`]/.test(t)) {
        violations.push(`[binary-ru-ternary] ${rel}:${idx + 1} -> ${t.slice(0, 110)}`);
      }
      // 2. Forbid hardcoded Cyrillic string literals in UI output (allow only explicit native-IDE DOM/command/locale matchers)
      const isMatcherLine = /native:\s*'Русский'|querySelectorAll\(|REVIEW_HOOKS_|autoWords\s*=/.test(t);
      const isReviewHooksEntry = rel === 'src/codex_topbar_runtime.js' && /'Review hooks'/.test(t);
      if (!isMatcherLine && !isReviewHooksEntry) {
        const withoutRegex = t.replace(/\/(?:\\.|[^/\\])+\/[gimsuvy]*/g, '');
        const strMatches = [...withoutRegex.matchAll(/(['"`])([^'"`\\]*(?:\\.[^'"`\\]*)*)\1/g)];
        for (const m of strMatches) {
          if (/[А-Яа-яЁё]/.test(m[2])) {
            violations.push(`[hardcoded-cyrillic] ${rel}:${idx + 1} -> ${m[0].slice(0, 80)}`);
          }
        }
      }
    });

    // 3. Verify every complete t('key') and uiT(lang, 'key') call exists in UI_STRINGS.en
    for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_]+)['"]\s*[,)]/g)) {
      if (!(m[1] in UI_STRINGS.en)) missingKeyRefs.push(`${rel}: t('${m[1]}')`);
    }
    for (const m of src.matchAll(/\buiT\(\s*[^,]+,\s*['"]([a-zA-Z0-9_]+)['"]\s*[,)]/g)) {
      if (!(m[1] in UI_STRINGS.en)) missingKeyRefs.push(`${rel}: uiT(..., '${m[1]}')`);
    }
  }

  // Also check uiT() keys in src/compact.js (and ensure no Russian offline fallback strings remain)
  const compactSrc = fs.readFileSync(path.join(ROOT, 'src', 'compact.js'), 'utf8');
  for (const m of compactSrc.matchAll(/\buiT\(\s*[^,]+,\s*['"]([a-zA-Z0-9_]+)['"]\s*[,)]/g)) {
    if (!(m[1] in UI_STRINGS.en)) missingKeyRefs.push(`src/compact.js: uiT(..., '${m[1]}')`);
  }
  if (/Офлайн-разбор|Закрытая карточка|Не удалось проверить весь диалог/.test(compactSrc)) {
    violations.push('[hardcoded-cyrillic] src/compact.js still contains hardcoded Russian offline/error strings');
  }

  assert.deepEqual(violations, [], `i18n zero-half-measures contract violations:\n${violations.join('\n')}`);
  assert.deepEqual([...new Set(missingKeyRefs)], [], `Missing UI_STRINGS keys referenced in source:\n${[...new Set(missingKeyRefs)].join('\n')}`);

  // 4. Verify every diagSum*, diagIde*, and diagProv* key referenced in src/diagnostics.js exists in UI_STRINGS.en
  const diagSrc = fs.readFileSync(path.join(ROOT, 'src', 'diagnostics.js'), 'utf8');
  const diagKeys = [...diagSrc.matchAll(/'(diag(?:Sum|Ide|Prov)[A-Za-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(diagKeys.length >= 35, `Expected >= 35 localized diagnostic keys, got ${diagKeys.length}`);
  const unknown = [...new Set(diagKeys)].filter((k) => !(k in UI_STRINGS.en));
  assert.deepEqual(unknown, [], `Unknown diagnostic keys in diagnostics.js: ${unknown.join(', ')}`);
  assert.ok(!/summaryKey\s*:\s*[^,\n]*:\s*''/.test(diagSrc), 'diagnostics.js must never emit an empty summaryKey fallback');

  // 5. Verify wrapped_ui.html covers all 12 locales in its multi-lang tables
  const wrappedSrc = fs.readFileSync(path.join(ROOT, 'src', 'wrapped_ui.html'), 'utf8');
  for (const tableName of ['LOCALES', 'PERIOD_I18N', 'SCOPE_I18N', 'IDE_I18N', 'METERING_I18N']) {
    const start = wrappedSrc.indexOf(`const ${tableName} = {`);
    assert.ok(start >= 0, `wrapped_ui.html missing table ${tableName}`);
    const end = wrappedSrc.indexOf('\n  };', start);
    const slice = end > start ? wrappedSrc.slice(start, end + 5) : wrappedSrc.slice(start, start + 90000);
    for (const lang of REQUIRED_LOCALES) {
      const re = new RegExp(`(?:^|[,{\\s])['"]?${lang.replace('-', '\\-')}['"]?\\s*:`, 'm');
      assert.ok(re.test(slice), `wrapped_ui.html ${tableName} missing locale ${lang}`);
    }
  }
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
