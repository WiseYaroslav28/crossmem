import uiBundle from '../src/ui_bundle.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UI_LANGS, getUiStrings } from '../src/ui_i18n.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('All 12 CrossMem locales translate previously English-fallback v1.8-v1.12 UI keys', () => {
  const en = getUiStrings('en');
  const keys = [
    'chatSecCtx', 'chatCtxTopbar', 'chatCtxAlert', 'chatSecUx', 'chatBookmarksLbl', 'chatQuotaLbl',
    'searchOpenBtn', 'searchSecMem', 'searchBm25Lbl', 'searchGraphLbl', 'searchVecLbl',
    'searchVecInstallBtn', 'searchRerankLbl', 'advSettingsSum', 'advKeyRotLbl', 'advTwoPhaseLbl',
    'modSecTitle', 'modSmartSearchName', 'modSmartSearchDesc', 'modProjMemName', 'modSmartCmpName',
    'modQuotaName', 'modStarCrossmem', 'modNeedAiFirst', 'scCodexNote', 'scEnvCodex', 'scRecommended',
  ];
  const cognates = new Set(['fr:modSecTitle']);
  assert.equal(UI_LANGS.length, 12);
  for (const l of UI_LANGS) {
    if (l.code === 'en') continue;
    const dict = getUiStrings(l.code);
    for (const k of keys) {
      assert.ok(dict[k] && dict[k].trim().length > 0, `Empty ${k} in ${l.code}`);
      if (!cognates.has(`${l.code}:${k}`)) {
        assert.notEqual(dict[k], en[k], `Untranslated fallback for ${k} in ${l.code}: ${dict[k]}`);
      }
    }
  }
  const ru = getUiStrings('ru');
  assert.equal(ru.apiKeyLbl, 'API-ключ');
  assert.equal(ru.baseUrlLbl, 'Базовый URL');
  assert.ok(ru.advKeyRotFail.includes('Резерв'));
  assert.ok(ru.advKeyRotRR.includes('По очереди'));
});

test('Codex bookmark runtime anchors into native .turn-action-controls and avoids text overlap', () => {
  const rtSrc = fs.readFileSync(path.join(ROOT, 'src', 'codex_topbar_runtime.js'), 'utf8');
  assert.ok(rtSrc.includes('findNativeMessageActionAnchor'), 'Should locate native Codex/OpenCode action row');
  assert.ok(rtSrc.includes('.turn-action-controls'), 'Should target Codex Desktop .turn-action-controls action bar');
  assert.ok(rtSrc.includes('computeCodexBookmarkPlacement'), 'Should compute scrollbar-safe non-overlapping placement');
  assert.ok(rtSrc.includes('SCROLLBAR_PAD'), 'Should reserve scrollbar width before using right gutter');
  assert.ok(rtSrc.includes("mode: 'action-row'"), 'Should support inline action-row docking in narrow layouts');
  assert.ok(rtSrc.includes("mode: 'above'"), 'Should tuck above tall messages when bottom is off-screen instead of clamping onto text');
  assert.ok(rtSrc.includes('return null;'), 'Should skip rendering rather than overlapping message text');
  assert.ok(rtSrc.includes('triggerNativeCodexCompact'), 'Should trigger native Codex /compact slash command on empty composer');
  const uiSrc = uiBundle.unifiedSource();
  assert.ok(uiSrc.includes("'scEnvCodex'"), 'Unified UI should explain Codex /compact behavior honestly');
  assert.ok(uiSrc.includes("kind: 'handoff'"), 'Unified UI should save curated checkpoint to Project Memory before Codex native /compact');
});
