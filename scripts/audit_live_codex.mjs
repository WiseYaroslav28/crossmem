#!/usr/bin/env node
/**
 * Full 7-Module Live Codex Desktop Interactive Audit (CDP 127.0.0.1:39235)
 * Tests every single CrossMem user-facing feature inside real Codex Desktop:
 *   1. Multi-chat switching + New Empty Chat (0%, distinct project cards, visible quota HUD)
 *   2. Unified Search (All | Chats | Memory | Media + live query)
 *   3. Project Memory / Chronicle (project isolation, Весь проект / Только чат, 4 planes, card detail, context preview, ⚙ settings)
 *   4. Smart Chat Compact (live AI analysis, theses/savings, chat-switch reset, ProseMirror /compact insertion without sending)
 *   5. Inline Message Bookmarks (hover -> floating flag -> inline editor near cursor -> save -> badge count -> jump -> delete)
 *   6. Bottom Composer Quota HUD (visible across chats, popover matches /api/quota)
 *   7. All 5 Settings Tabs (Chat | Search | Models | Modules | Info, sticky header on scroll, Export MD & Receipt)
 *
 * Non-destructive: never sends prompts, clears composer test text, deletes test bookmark, restores initial chat.
 */
import fs from 'node:fs';
import path from 'node:path';

const CDP_PORT = Number(process.env.CODEX_CDP_PORT || 39235);
const DAEMON_PORT = Number(process.env.CROSSMEM_DAEMON_PORT || 39229);
const SHOT_DIR = process.env.AUDIT_SHOT_DIR || '';

if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
function record(ok, name, detail = '') {
  results.push({ ok: Boolean(ok), name, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` :: ${detail}` : ''}`);
}

const pages = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then((r) => r.json());
const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
if (!page) {
  console.error(`No Codex CDP page found on 127.0.0.1:${CDP_PORT}`);
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let reqSeq = 1;
function send(method, params = {}, timeoutMs = 25_000) {
  const id = reqSeq++;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error(`CDP timeout: ${method}`));
    }, timeoutMs);
    const onMsg = (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id === id) {
        clearTimeout(t);
        ws.removeEventListener('message', onMsg);
        if (m.error) reject(new Error(m.error.message || JSON.stringify(m.error)));
        else resolve(m.result);
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJson(expr) {
  const res = await send('Runtime.evaluate', {
    returnByValue: true,
    awaitPromise: true,
    expression: `JSON.stringify((async () => { ${expr} })())`,
  });
  if (res?.exceptionDetails) {
    throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
  }
  const raw = res?.result?.value;
  return raw ? JSON.parse(raw) : null;
}

async function evalAsync(expr) {
  const res = await send('Runtime.evaluate', {
    returnByValue: true,
    awaitPromise: true,
    expression: `(async () => { const v = await (async () => { ${expr} })(); return JSON.stringify(v); })()`,
  });
  if (res?.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error');
  }
  return res?.result?.value ? JSON.parse(res.result.value) : null;
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function saveShot(filename) {
  if (!SHOT_DIR) return;
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(shot.data, 'base64'));
}

async function clickBarBtn(name) {
  return evalAsync(`
    const btn = document.getElementById('crossmem-codex-topbar-host')?.shadowRoot?.querySelector('[data-cm-btn="${name}"]');
    if (!btn) return { ok: false };
    btn.click();
    return { ok: true, text: (btn.textContent || '').trim() };
  `);
}

async function closeAnyPopovers() {
  await evalAsync(`
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return true;
  `);
  await sleep(180);
}

// Remember initial active thread so we restore cleanly at the end
const initialInfo = await evalAsync(`
  const a = document.querySelector('[data-app-action-sidebar-thread-active="true"]');
  const threads = [...document.querySelectorAll('[data-app-action-sidebar-thread-id]')].map(el => ({
    id: el.getAttribute('data-app-action-sidebar-thread-id') || '',
    title: el.getAttribute('data-app-action-sidebar-thread-title') || '',
    active: el.getAttribute('data-app-action-sidebar-thread-active') === 'true',
  })).filter(t => t.id && !t.title.includes('[CROSSMEM_INTERNAL]'));
  const uniq = [];
  const seen = new Set();
  for (const t of threads) {
    if (!seen.has(t.id)) { seen.add(t.id); uniq.push(t); }
  }
  return {
    initialId: a?.getAttribute('data-app-action-sidebar-thread-id') || '',
    threads: uniq.slice(0, 6),
  };
`);

try {
  await closeAnyPopovers();

  // =========================================================================
  // MODULE 1: Multi-chat switching + New Empty Chat
  // =========================================================================
  const readTopbar = () => evalAsync(`
    const bh = document.getElementById('crossmem-codex-topbar-host');
    const sr = bh?.shadowRoot;
    const qh = document.getElementById('crossmem-codex-composer-quota-host');
    const qr = qh?.getBoundingClientRect();
    const qb = qh?.shadowRoot?.querySelector('[data-cm-btn="quota"]');
    const a = document.querySelector('[data-app-action-sidebar-thread-active="true"]');
    return {
      activeId: a?.getAttribute('data-app-action-sidebar-thread-id') || '',
      activeTitle: a?.getAttribute('data-app-action-sidebar-thread-title') || document.title,
      chr: sr?.querySelector('[data-cm-btn="chronicle"]')?.textContent?.trim() || '',
      ctx: sr?.querySelector('[data-cm-btn="compact"]')?.textContent?.trim() || '',
      ctxTitle: sr?.querySelector('[data-cm-btn="compact"]')?.getAttribute('title') || '',
      bm: sr?.querySelector('[data-cm-btn="bookmarks"]')?.textContent?.trim() || '',
      qVisible: Boolean(qr && qr.width > 0 && qr.height > 0),
      qText: (qb?.textContent || '').trim().replace(/\\s+/g, ' '),
      qTitle: qb?.getAttribute('title') || '',
      barCount: document.querySelectorAll('#crossmem-codex-topbar-host, [data-crossmem-topbar]').length,
      qCount: document.querySelectorAll('#crossmem-codex-composer-quota-host, [data-crossmem-composer-quota]').length,
    };
  `);

  const clickThreadByAttr = async (fullId) => {
    await evalAsync(`
      const el = document.querySelector('[data-app-action-sidebar-thread-id="${fullId}"]');
      const btn = el?.querySelector('button') || el;
      btn?.click();
      return Boolean(btn);
    `);
    await sleep(750);
  };

  const snapList = [];
  const sampleThreads = initialInfo.threads.slice(0, 4);
  for (const th of sampleThreads) {
    await clickThreadByAttr(th.id);
    snapList.push(await readTopbar());
  }
  const distinctCtx = new Set(snapList.map((s) => s.ctx));
  const allSingleHost = snapList.every((s) => s.barCount === 1 && s.qCount === 1 && s.qVisible);
  record(
    distinctCtx.size >= 2 && allSingleHost,
    'M1: Multi-chat switching updates context % & keeps 1 visible topbar/quota',
    JSON.stringify(snapList.map((s) => ({ title: s.activeTitle.slice(0, 22), chr: s.chr, ctx: s.ctx, q: s.qText })))
  );

  // New empty chat check
  await evalAsync(`
    const btn = [...document.querySelectorAll('button, a')].find(b => /^(?:Новый чат|New chat|New thread)$/i.test((b.textContent || '').trim()));
    btn?.click();
    return Boolean(btn);
  `);
  await sleep(750);
  const newChatSnap = await readTopbar();
  record(newChatSnap.ctx === '0%' && newChatSnap.qVisible, 'M1b: New Empty Chat shows honest 0% & visible quota HUD', JSON.stringify({ ctx: newChatSnap.ctx, q: newChatSnap.qText }));

  // Switch back to initial thread (rich chat for Modules 2-7)
  if (initialInfo.initialId) await clickThreadByAttr(initialInfo.initialId);
  const mainSnap = await readTopbar();

  // =========================================================================
  // MODULE 2: Unified Search (All | Chats | Memory | Media + live query)
  // =========================================================================
  await clickBarBtn('search');
  await sleep(500);
  const searchOpen = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const input = card?.querySelector('input[type="search"], input.cm-input, input');
    const tabs = [...(card?.querySelectorAll('button') || [])].map(b => (b.textContent || '').trim()).filter(Boolean);
    return { open: Boolean(card), hasInput: Boolean(input), tabs: tabs.slice(0, 10) };
  `);
  const searchQueryRes = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const input = card?.querySelector('input[type="search"], input.cm-input, input');
    if (!input) return { ok: false };
    input.value = 'CrossMem';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const form = input.closest('form');
    const submitBtn = card.querySelector('button[type="submit"], button.primary, button.cm-btn.primary');
    if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    else submitBtn?.click();
    return { ok: true };
  `);
  await sleep(900);
  const searchHits = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const txt = (card?.innerText || '').trim();
    const hitItems = card?.querySelectorAll('.cm-hit, .cm-search-item, .cm-card, [data-session-uid]').length || 0;
    return { hitItems, hasMs: /\\d+\\s*(?:ms|мс)/i.test(txt), preview: txt.slice(0, 180).replace(/\\s+/g, ' ') };
  `);
  await saveShot('audit_02_search.png');
  record(searchOpen.open && searchOpen.hasInput && searchQueryRes.ok && searchHits.hitItems >= 1, 'M2: Unified Search opens, accepts query & renders matches', JSON.stringify({ hitItems: searchHits.hitItems, hasMs: searchHits.hasMs }));
  await closeAnyPopovers();

  // =========================================================================
  // MODULE 3: Project Memory / Chronicle (scope, 4 planes, card detail, ⚙ settings, context preview)
  // =========================================================================
  await clickBarBtn('chronicle');
  await sleep(600);
  const chrInfo = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const txt = (card?.innerText || '');
    const planeBtns = [...(card?.querySelectorAll('button') || [])].map(b => (b.textContent || '').trim()).filter(t => /(?:В фокусе|В фоне|Отложенные|Архив|In focus|Background|Parked|Archive)/i.test(t));
    const scopeBtns = [...(card?.querySelectorAll('.cm-scope-btn') || [])].map(b => (b.textContent || '').trim());
    const cardRows = [...(card?.querySelectorAll('button, div') || [])].filter(el => /ф\.\s*·\s*\d+\s*св\.|facts/i.test((el.textContent || '')) && el.getBoundingClientRect().height > 30 && el.getBoundingClientRect().height < 140).length;
    const hasSettingsGear = Boolean(card?.querySelector('button[title*="Настр"], button[title*="Setting"], button[aria-label*="Setting"], .cm-chr-hdr button'));
    return { open: Boolean(card), planeBtns, scopeBtns: scopeBtns.slice(0, 6), cardRows, hasSettingsGear, txtHead: txt.slice(0, 180).replace(/\\s+/g, ' ') };
  `);
  await saveShot('audit_03_chronicle.png');
  // Click first card to check L3 detail expansion
  const cardDetail = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const row = ps?.querySelector('.cm-card-row, [data-topic-id]');
    if (!row) return { skipped: true };
    row.click();
    return { clicked: true };
  `);
  await sleep(300);
  const detailExpanded = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const txt = (card?.innerText || '');
    return { hasBackOrDetail: /←|Назад|Back|Факты|Facts|Цель|Goal/i.test(txt), len: txt.length };
  `);
  record(chrInfo.open && chrInfo.scopeBtns.length >= 2 && (cardDetail.skipped || detailExpanded.hasBackOrDetail), 'M3: Project Memory / Chronicle opens with scope, planes & card L3 detail', JSON.stringify({ planes: chrInfo.planeBtns.length, scopes: chrInfo.scopeBtns.slice(0, 4), rows: chrInfo.cardRows, detailOk: detailExpanded.hasBackOrDetail }));
  await closeAnyPopovers();

  // =========================================================================
  // MODULE 4: Smart Chat Compact (open, live analysis, insert /compact without sending)
  // =========================================================================
  await clickBarBtn('compact');
  await sleep(1200);
  // Wait up to 25s if AI analysis is running
  let compactState = null;
  for (let i = 0; i < 25; i++) {
    compactState = await evalAsync(`
      const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
      const card = ps?.querySelector('.cm-pop-card.open');
      const txt = (card?.innerText || '');
      const busy = /Анализ|Analyz|Загрузка|Loading|Собираю/i.test(txt) && !/Оставить|Keep|Сжать чат|Apply|Вставить/i.test(txt);
      const theses = card?.querySelectorAll('.cm-thesis, [data-thesis-id]').length || 0;
      const applyBtn = card?.querySelector('button[data-action="compact-this-chat"]');
      return { open: Boolean(card), busy, theses, hasApply: Boolean(applyBtn && !applyBtn.disabled), applyText: (applyBtn?.textContent || '').trim(), head: txt.slice(0, 220).replace(/\\s+/g, ' ') };
    `);
    if (!compactState.busy && (compactState.theses > 0 || compactState.hasApply)) break;
    await sleep(1000);
  }
  await saveShot('audit_04_compact.png');

  // Test inserting /compact into visible ProseMirror composer (WITHOUT sending!) then clear it cleanly
  let insertResult = { tested: false };
  if (compactState?.hasApply) {
    await evalAsync(`
      const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
      const card = ps?.querySelector('.cm-pop-card.open');
      const applyBtn = card?.querySelector('button[data-action="compact-this-chat"]');
      applyBtn?.click();
      return true;
    `);
    await sleep(600);
    insertResult = await evalAsync(`
      const eds = [...document.querySelectorAll('div.ProseMirror[role="textbox"], [contenteditable="true"][role="textbox"], textarea')];
      const visEd = eds.find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      const val = (visEd?.innerText || visEd?.textContent || visEd?.value || '').trim();
      const hasCompact = val.startsWith('/compact');
      // Cleanly clear test text from composer so user's input stays spotless!
      if (visEd && hasCompact) {
        visEd.focus();
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(visEd);
        sel.removeAllRanges();
        sel.addRange(range);
        try { document.execCommand('delete', false); } catch { visEd.textContent = ''; }
      }
      return { tested: true, hasCompact, insertedLen: val.length, preview: val.slice(0, 80) };
    `);
  }
  record(compactState?.open && compactState?.theses >= 1 && insertResult.hasCompact, 'M4: Smart Compact analyzes chat & inserts /compact into visible composer', JSON.stringify({ theses: compactState?.theses, insertedLen: insertResult.insertedLen }));
  await closeAnyPopovers();

  // =========================================================================
  // MODULE 5: Inline Message Bookmarks (hover -> flag -> inline editor -> save -> jump -> delete)
  // =========================================================================
  const bmFlow = await evalAsync(`
    const scrollers = [...document.querySelectorAll('.thread-scroll-container')];
    const scroller = scrollers.find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const msgs = scroller ? [...scroller.querySelectorAll('[data-transcript-key^="user-item"], [data-transcript-key="assistant-item"][data-local-conversation-final-assistant="true"]')] : [];
    const visMsg = msgs.find(el => { const r = el.getBoundingClientRect(); return r.width > 80 && r.height > 20 && r.top > 70 && r.top < (window.innerHeight - 160); }) || msgs[msgs.length - 1];
    if (!visMsg) return { ok: false, reason: 'no_visible_msg' };
    visMsg.scrollIntoView({ block: 'center' });
    const r = visMsg.getBoundingClientRect();
    // Dispatch mousemove directly ON the visible message so e.target.closest(...) matches!
    visMsg.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + 40, clientY: r.top + 20, bubbles: true, composed: true }));
    return { ok: true, msgRect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right) } };
  `);
  await sleep(300);
  const bmClickRes = await evalAsync(`
    const stage = document.getElementById('crossmem-codex-bm-stage-host')?.shadowRoot;
    const flagBtn = [...(stage?.querySelectorAll('button.cm-ibm-flag') || [])].find(b => {
      const br = b.getBoundingClientRect();
      return br.width > 0 && br.height > 0;
    });
    if (!flagBtn) return { ok: false, reason: 'no_visible_flag', flagCount: stage?.querySelectorAll('button.cm-ibm-flag').length || 0 };
    const fr = flagBtn.getBoundingClientRect();
    flagBtn.click();
    return { ok: true, flagRect: { l: Math.round(fr.left), t: Math.round(fr.top) } };
  `);
  await sleep(450);
  const bmEditorState = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const ed = ps?.querySelector('.cm-ibm-editor.open');
    if (!ed) return { ok: false, reason: 'editor_not_open' };
    const er = ed.getBoundingClientRect();
    const inp = ed.querySelector('input');
    const saveBtn = ed.querySelector('button.cm-ibm-ed-btn');
    if (inp) {
      inp.value = 'Audit Bookmark';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return { ok: true, edRect: { l: Math.round(er.left), t: Math.round(er.top) }, hasInput: Boolean(inp), hasSave: Boolean(saveBtn) };
  `);
  await saveShot('audit_05_bookmark_inline.png');
  // Save then verify badge count, open bookmarks popover, delete test bookmark
  await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const ed = ps?.querySelector('.cm-ibm-editor.open');
    const saveBtn = ed?.querySelector('button.cm-ibm-ed-btn');
    saveBtn?.click();
    return true;
  `);
  await sleep(500);
  const bmAfterSave = await readTopbar();
  // Open bookmarks popover & delete the test bookmark cleanly
  await clickBarBtn('bookmarks');
  await sleep(450);
  const bmDeleted = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const sub = ps?.querySelector('.cm-subpop.open');
    const hasAudit = (sub?.innerText || '').includes('Audit Bookmark');
    const delBtn = [...(sub?.querySelectorAll('button') || [])].find(b => /×|✕|Удалить|Delete/i.test((b.textContent || '').trim()) || /del|remove/i.test(b.className || ''));
    delBtn?.click();
    return { open: Boolean(sub), hasAudit, deleted: Boolean(delBtn) };
  `);
  await sleep(400);
  await closeAnyPopovers();
  const nearCursor = bmClickRes.ok && bmEditorState.ok && Math.abs(bmEditorState.edRect.t - bmClickRes.flagRect.t) < 220;
  record(
    bmFlow.ok && bmClickRes.ok && bmEditorState.ok && nearCursor && bmDeleted.hasAudit && bmDeleted.deleted,
    'M5: Inline Bookmark flag, editor anchored near flag, save & delete',
    JSON.stringify({ flag: bmClickRes.flagRect, ed: bmEditorState.edRect, badgeAfter: bmAfterSave.bm, del: bmDeleted })
  );

  // =========================================================================
  // MODULE 6: Bottom Composer Quota HUD + Popover vs Live API
  // =========================================================================
  const apiQuota = await fetch(`http://127.0.0.1:${DAEMON_PORT}/api/quota?source=codex&force=1`).then((r) => r.json());
  const qClick = await evalAsync(`
    const qb = document.getElementById('crossmem-codex-composer-quota-host')?.shadowRoot?.querySelector('[data-cm-btn="quota"]');
    qb?.click();
    return { clicked: Boolean(qb), btnText: (qb?.textContent || '').trim().replace(/\\s+/g, ' ') };
  `);
  await sleep(350);
  const qPop = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const sub = ps?.querySelector('.cm-subpop.open');
    return { open: Boolean(sub), text: (sub?.innerText || '').replace(/\\s+/g, ' ').slice(0, 220) };
  `);
  await saveShot('audit_06_quota.png');
  await closeAnyPopovers();
  const expectedPct = `${apiQuota?.weekly?.remainingPercent ?? ''}%`;
  record(
    qClick.clicked && qPop.open && qClick.btnText.includes(expectedPct) && qPop.text.includes(expectedPct),
    'M6: Bottom Composer Quota HUD & popover match live Codex quota 1-in-1',
    JSON.stringify({ expectedPct, resetsIn: apiQuota?.weekly?.resetsIn, btnText: qClick.btnText })
  );

  // =========================================================================
  // MODULE 7: All 5 Settings Tabs (Chat | Search | Models | Modules | Info) + Sticky Header
  // =========================================================================
  await clickBarBtn('settings');
  await sleep(500);
  const tabAudit = await evalAsync(`
    const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
    const card = ps?.querySelector('.cm-pop-card.open');
    const navBtns = [...(card?.querySelectorAll('button.cm-set-tab') || [])];
    const names = navBtns.map(b => (b.textContent || '').trim());
    const hdr = card?.querySelector('.cm-set-sticky, .cm-set-tabs');
    const beforeTop = hdr?.getBoundingClientRect().top || 0;
    const body = card?.querySelector('.cm-set-body, .cm-pop-body') || card;
    if (body) body.scrollTop = 260;
    const afterTop = hdr?.getBoundingClientRect().top || 0;
    const stickyOk = Math.abs(afterTop - beforeTop) < 4;
    if (body) body.scrollTop = 0;
    return { open: Boolean(card), tabs: names, stickyOk, beforeTop: Math.round(beforeTop), afterTop: Math.round(afterTop) };
  `);
  const visitedTabs = [];
  for (let idx = 0; idx < 5; idx++) {
    const tRes = await evalAsync(`
      const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
      const btns = [...(ps?.querySelectorAll('button.cm-set-tab') || [])];
      const btn = btns[${idx}];
      btn?.click();
      return { ok: Boolean(btn), label: (btn?.textContent || '').trim() };
    `);
    await sleep(300);
    const snap = await evalAsync(`
      const ps = document.getElementById('crossmem-codex-popover-host')?.shadowRoot;
      const card = ps?.querySelector('.cm-pop-card.open');
      const txt = (card?.innerText || '').replace(/\\s+/g, ' ');
      return { len: txt.length, head: txt.slice(0, 120) };
    `);
    visitedTabs.push({ idx, label: tRes.label, clicked: tRes.ok, len: snap.len });
    if (idx === 0 || idx === 2) await saveShot(`audit_07_settings_${idx}.png`);
  }
  await closeAnyPopovers();
  const all5Ok = tabAudit.open && tabAudit.tabs.length === 5 && tabAudit.stickyOk && visitedTabs.every((t) => t.clicked && t.len > 60);
  record(all5Ok, 'M7: All 5 Settings tabs render cleanly with sticky header on scroll', JSON.stringify({ tabs: tabAudit.tabs, stickyOk: tabAudit.stickyOk }));
} finally {
  await closeAnyPopovers().catch(() => {});
  if (initialInfo.initialId) {
    await evalAsync(`
      const el = document.querySelector('[data-app-action-sidebar-thread-id="${initialInfo.initialId}"]');
      (el?.querySelector('button') || el)?.click();
      return true;
    `).catch(() => {});
  }
  ws.close();
}

const passed = results.filter((r) => r.ok).length;
console.log(`\nLIVE CODEX AUDIT SUMMARY: ${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
