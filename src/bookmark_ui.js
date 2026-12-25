// CDP, HTTP and Codex++ share a single deadline. A late request must not
// create a bookmark after the user has already been told that it failed.
window.createCrossmemBookmarkTransport = function createCrossmemBookmarkTransport(adapter) {
  async function run(method, data) {
    const verifyOnly = method === 'getBookmarks' && !!data?.id;
    const deadlineAt = Date.now() + (verifyOnly ? 800 : 3000);
    let timer;
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => resolve({ ok: false, code: 'BOOKMARK_TIMEOUT' }), verifyOnly ? 900 : 3800);
    });
    try {
      return await Promise.race([adapter[method]({ ...data, deadlineAt }), timeout]);
    } catch (err) {
      const expired = err?.name === 'AbortError' || /timeout/i.test(err?.message);
      return { ok: false, code: expired ? 'BOOKMARK_TIMEOUT' : 'BOOKMARK_OFFLINE' };
    } finally { clearTimeout(timer); }
  }
  return {
    getBookmarks: d => run('getBookmarks', d),
    saveBookmark: d => run('saveBookmark', d),
    deleteBookmark: d => run('deleteBookmark', d),
  };
};

// One model for the desktop and the local mirror. A key identifies a message
// within a chat. Storage IDs can differ (the desktop allocates a random ID).
window.createCrossmemBookmarkStore = function createCrossmemBookmarkStore(options) {
  const { adapter, source, current, changed, onError } = options;
  const api = window.createCrossmemBookmarkTransport(adapter);
  const writers = new Map();
  let disposed = false;
  let active = empty('');
  function empty(scope) {
    return { scope, loaded: !scope, items: [], pending: new Map(), reading: null };
  }
  function key(item) {
    return item.messageKey || (item.turnIndex >= 0 ? item.role + ':' + item.turnIndex : item.id);
  }
  function isCurrent(state) {
    return !disposed && (adapter.localItems || state === active) && current(state.scope);
  }
  function stateFor(scope) {
    if (writers.has(scope)) return writers.get(scope);
    if (!adapter.localItems) return active;
    // Native mirrors can render two panes at the same time.
    return { ...empty(scope), loaded: true, items: adapter.localItems(scope) };
  }
  function bind(scope) {
    active.reading = null;
    active = writers.get(scope) || empty(scope);
  }
  function refresh() {
    const state = active;
    const { scope } = state;
    if (disposed) return;
    if (!scope || state.pending.size || typeof adapter.getBookmarks !== 'function') {
      state.loaded = true;
      changed();
      return;
    }
    if (state.reading) return state.reading;
    const request = api.getBookmarks({ sessionUid: scope, limit: 200 }).then(res => {
      if (state.reading !== request) return;
      state.reading = null;
      if (!isCurrent(state)) return;
      if (Array.isArray(res?.items) && res.ok !== false && (!res.sessionUid || res.sessionUid === scope)) {
        state.items = res.items.filter(b => b.id && (!b.sessionUid || b.sessionUid === scope))
          .map(b => ({ ...b, scope }));
      } else onError(res?.code, 'read');
      state.loaded = true;
      changed();
    });
    state.reading = request;
    return request;
  }
  // A timed-out write might have committed. Reconcile just its ID, never
  // assign another pane's list or replace unrelated optimistic changes.
  async function readBack(scope, id) {
    const res = await api.getBookmarks({ sessionUid: scope, id, limit: 200 });
    if (!res?.ok || !Array.isArray(res.items) || (res.sessionUid && res.sessionUid !== scope)) return;
    const found = res.items.find(b => b.id === id && (!b.sessionUid || b.sessionUid === scope));
    return found || (res.items.length < 200 ? null : undefined);
  }
  function add(message) {
    if (!message?.scope) return false;
    const state = stateFor(message.scope);
    if (message.scope !== state.scope || !isCurrent(state)) return false;
    const prior = state.items.find(b => key(b) === key(message) &&
      (message.messageKey || b.anchorText === message.anchorText));
    if (prior) return prior.pending ? { cancelled: true } : prior;
    return write(state, message, 'add');
  }
  async function write(state, item, action) {
    const { scope, pending } = state;
    if (!scope || !state.loaded || item.scope !== scope || !isCurrent(state)) return false;
    const k = key(item);
    const create = action === 'add';
    const remove = action === 'remove';
    const activeWrite = pending.get(k);
    if (activeWrite) {
      // Only an unconfirmed new flag can be cancelled. A note edit or
      // restoration must never trigger deletion of the original bookmark.
      if (!activeWrite.setCancelled || (remove ? item.id !== activeWrite.id :
          !create || !activeWrite.cancelled || item.anchorText !== activeWrite.anchorText)) return false;
      activeWrite.setCancelled(remove);
      return { cancelled: true };
    }
    const previous = state.items.find(b => b.id === item.id);
    if ((remove || action === 'edit') && (!previous || key(previous) !== k)) return false;
    if (action === 'restore' && state.items.some(b => b.id === item.id || key(b) === k)) return false;
    if (action === 'edit' && previous.note === item.note) return previous;
    const id = item.id || item.messageKey || 'bm_' + Array.from(window.crypto.getRandomValues(new Uint8Array(12)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    const operation = { id, anchorText: item.anchorText, cancelled: false };
    state.reading = null;
    writers.set(scope, state);
    pending.set(k, operation);
    const payload = {
      id, sessionUid: scope, source, projectKey: item.projectKey,
      turnIndex: item.turnIndex, role: item.role, anchorText: item.anchorText, note: item.note || '',
    };
    if (adapter.localItems) payload.native = item.native;
    const draft = { ...item, ...payload, scope, pending: true, canCancel: create };
    const replace = next => {
      state.items = state.items.filter(b => b.id !== id);
      if (next) {
        state.items.push(next);
        if (!adapter.localItems) state.items.sort((a, b) => a.turnIndex - b.turnIndex);
      }
      if (isCurrent(state)) changed(k, next, pending.has(k) && !operation.cancelled);
    };
    if (create) operation.setCancelled = value => {
      operation.cancelled = value;
      replace(value ? null : draft);
    };
    replace(remove ? null : draft);
    const deleteById = () => api.deleteBookmark({ id, sessionUid: scope });
    const createOnly = create || action === 'restore';
    let result, saved;
    // A repeated add revives a cancelled save. If its compensating delete
    // already started, wait for it before issuing a replacement insert.
    for (;;) {
      result = await (remove ? deleteById() :
        api.saveBookmark(createOnly ? { ...payload, createOnly: true } : payload));
      const conflict = result?.conflict || result?.code === 'BOOKMARK_CONFLICT' || (createOnly && result?.updated)
        || (result?.item && (result.item.id !== id || (result.item.sessionUid && result.item.sessionUid !== scope)));
      if (conflict) { result = { ok: false, code: 'BOOKMARK_CONFLICT' }; break; }
      if (result?.code === 'BOOKMARK_BUSY' || result?.code === 'BOOKMARK_EXPIRED' || result?.notCommitted) {
        if (operation.cancelled) result = { ok: true };
        saved = null;
        break;
      }
      saved = !remove && result?.ok ? result.item : null;
      if (!operation.cancelled && (!result?.ok || (!remove && !saved))) {
        const actual = await readBack(scope, id);
        if (remove ? actual === null : actual && actual.anchorText === payload.anchorText &&
            (actual.note || '') === payload.note) {
          result = { ok: true };
          saved = actual;
        } else result = { ok: false, code: result?.code };
      }
      if (!operation.cancelled) break;

      // A lost acknowledgement is not a guarantee the insert failed. Delete
      // only the ID allocated for this operation, after the transport settles.
      let cleared;
      for (let attempt = 0; attempt < 2; attempt++) {
        cleared = await deleteById();
        if (cleared?.ok || cleared?.conflict || cleared?.code === 'BOOKMARK_CONFLICT') break;
      }
      const actual = cleared?.ok ? null : await readBack(scope, id);
      if (!operation.cancelled && actual === null) continue;
      if (actual === null) { saved = null; result = { ok: true }; }
      else {
        saved = actual || saved;
        result = { ok: Boolean(saved) };
        if (isCurrent(state) && (operation.cancelled || !saved)) onError(cleared?.code, 'write');
      }
      break;
    }
    pending.delete(k);
    if (!pending.size) writers.delete(scope);
    const confirmed = saved ? { ...payload, ...saved, scope } : null;
    replace(result?.ok ? confirmed : previous);
    if (operation.cancelled || !isCurrent(state)) return { cancelled: true };
    return result?.ok ? confirmed || true : result || false;
  }
  return {
    bind, refresh, key, add,
    get scope() { return active.scope; },
    get items() { return active.items; },
    get loaded() { return active.loaded; },
    itemsIn: scope => stateFor(scope).items,
    pending(item) { return active.pending.get(key(item)); },
    edit: (item, note) => write(stateFor(item.scope), { ...item, note }, 'edit'),
    remove: item => write(stateFor(item.scope), item, 'remove'),
    restore: item => write(stateFor(item.scope), item, 'restore'),
    destroy() { disposed = true; active.reading = null; writers.clear(); },
  };
};

// Local-first transport for hosts with a browser mirror. Commit locally before
// reporting success. A failed network push remains durable for the next sync.
window.createCrossmemBookmarkMirror = function createCrossmemBookmarkMirror(io) {
  const removed = new Set();
  const valid = data => data && typeof data === 'object' && !Array.isArray(data);
  const gate = Symbol.for('crossmem.bookmarkPush');
  const instance = window.crypto.randomUUID();
  let authoritative = false, closed = false, timer, sending, revision = 0, readSeq = 0;
  let lastFailure;

  function localItems(scope) {
    let store;
    try { store = io.read(); } catch { return []; }
    return Object.entries(store[scope]?.items || {}).filter(([, value]) => valid(value)).map(([id, value]) =>
      row(scope, id, value));
  }
  function row(scope, id, native) {
    return {
      id, messageKey: id, sessionUid: scope, scope, native,
      anchorText: native.preview || '', note: native.note || '',
      role: /^(agent|assistant)$/.test(native.role) || id.startsWith('a:') ? 'assistant' : 'user',
    };
  }
  function stage(ref, remove) {
    const pending = io.pending();
    const changed = new Set(pending?.changed || []);
    const deleted = new Set(pending?.deleted || []);
    if (remove) { deleted.add(ref); changed.delete(ref); removed.add(ref); }
    else { changed.add(ref); deleted.delete(ref); removed.delete(ref); }
    // Mark individual changes. An older POST may finish while a newer note on
    // the same message is queued, even if the set of IDs did not change.
    const stamp = instance + ':' + (++revision);
    io.queue({ changed: [...changed], deleted: [...deleted], stamp, marks: { ...pending?.marks, [ref]: stamp },
      migrate: pending === 1 || pending?.migrate === true });
    clearTimeout(timer);
    timer = setTimeout(flush, 180);
  }
  function persist(input, remove) {
    const { id, sessionUid: scope } = input;
    if (!scope || !id || closed) return { ok: false, notCommitted: true };
    try {
      const store = io.read();
      const items = { ...store[scope]?.items };
      const existing = Object.hasOwn(items, id) ? items[id] : null;
      if (remove && !existing) return { ok: true, deleted: false };
      if (!remove && (input.createOnly ? !!existing : !existing)) {
        return { ok: false, code: 'BOOKMARK_CONFLICT', conflict: true };
      }
      if (remove) delete items[id];
      else items[id] = {
        createdAt: Date.now(), preview: input.anchorText || '', role: input.role,
        ...(existing || input.native), note: input.note || '',
      };
      const next = { ...store, [scope]: { updatedAt: Date.now(), items } };
      if (!Object.keys(items).length) delete next[scope];
      io.write(next);
      stage(scope + '::' + id, remove);
      return remove ? { ok: true, deleted: true } : { ok: true, item: row(scope, id, items[id]) };
    } catch {
      return { ok: false, notCommitted: true, code: 'BOOKMARK_OFFLINE' };
    }
  }
  function payload(pending) {
    const data = { bookmarks: io.read() };
    if (Array.isArray(pending.deleted)) data.deleted = pending.deleted;
    if (!pending.migrate && Array.isArray(pending.changed)) data.changed = pending.changed;
    if (authoritative && data.changed) {
      const edits = Object.create(null);
      for (const ref of data.changed) {
        const sep = ref.indexOf('::');
        const scope = ref.slice(0, sep), key = ref.slice(sep + 2);
        const rec = data.bookmarks[scope];
        if (sep < 1 || !rec?.items?.[key]) continue;
        edits[scope] ||= { updatedAt: rec.updatedAt, items: Object.create(null) };
        edits[scope].items[key] = rec.items[key];
      }
      data.bookmarks = edits;
    }
    return data;
  }
  function acknowledge(sent) {
    const next = io.pending();
    if (!next) return;
    if (JSON.stringify(next) === JSON.stringify(sent)) { io.clear(); return; }
    if (!next.marks) return;
    const marks = { ...next.marks };
    for (const [ref, stamp] of Object.entries(sent.marks || {})) {
      if (marks[ref] === stamp) delete marks[ref];
    }
    const changed = next.changed.filter(ref => marks[ref]);
    const deleted = next.deleted.filter(ref => marks[ref]);
    if (changed.length || deleted.length) io.queue({ ...next, marks, changed, deleted, migrate: false });
    else io.clear();
  }
  function flush() {
    if (closed || sending || !io.pending()) return sending;
    clearTimeout(timer);
    // A hot-reloaded shell must wait for the previous shell's in-flight POST.
    // Re-read the queue only when it is our turn, preserving the latest edit.
    let sent;
    const send = async () => {
      if (closed || !(sent = io.pending())) return;
      if (!await io.send(payload(sent))) throw Error('Bookmark mirror offline');
      acknowledge(sent);
    };
    const task = Promise.resolve(window[gate]).then(() => {
      const locks = window.navigator?.locks;
      return locks?.request ? locks.request('crossmem-bookmarks', send) : send();
    }).catch(() => {
      if (!closed && sent && lastFailure !== sent.stamp && io.pending()?.stamp === sent.stamp) {
        lastFailure = sent.stamp;
        io.onError?.('BOOKMARK_OFFLINE', [...(sent.changed || []), ...(sent.deleted || [])]);
      }
    });
    window[gate] = task;
    sending = task.finally(() => {
      if (window[gate] === task) delete window[gate];
      sending = null;
      // Retry failures on the next status tick, and send any intervening
      // changes immediately. Never create a tight loop against a failed host.
      const next = io.pending();
      if (!closed && sent && next && JSON.stringify(next) !== JSON.stringify(sent)) return flush();
    });
    return sending;
  }
  function mergeLegacy(local, remote) {
    const merged = { ...local };
    for (const [scope, rec] of Object.entries(remote)) {
      if (!valid(rec?.items)) continue;
      const prior = local[scope];
      const items = { ...prior?.items };
      const newer = Number(rec.updatedAt || 0) > Number(prior?.updatedAt || 0);
      for (const [id, item] of Object.entries(rec.items)) {
        if (!removed.has(scope + '::' + id) && (newer || !Object.hasOwn(items, id))) items[id] = item;
      }
      if (Object.keys(items).length) merged[scope] = {
        updatedAt: Math.max(prior?.updatedAt || 0, rec.updatedAt || 0), items,
      };
    }
    return merged;
  }
  async function hydrate() {
    const seq = ++readSeq, before = revision;
    const hadPending = !!io.pending();
    const data = await io.receive();
    if (closed || seq !== readSeq || before !== revision || !valid(data?.bookmarks)) return false;
    authoritative = !!data.authoritative;
    // A GET racing with a successful push can still contain the older snapshot.
    if (hadPending || io.pending()) { void flush(); return false; }
    const local = io.read();
    if (!authoritative && !Object.keys(data.bookmarks).length && Object.keys(local).length) {
      io.queue(1);
      void flush();
      return true;
    }
    const next = authoritative ? data.bookmarks : mergeLegacy(local, data.bookmarks);
    if (JSON.stringify(local) !== JSON.stringify(next)) { io.write(next); io.changed(); }
    return true;
  }
  window.addEventListener?.('pagehide', flush);
  return {
    localItems, hydrate, flush,
    getBookmarks({sessionUid, id}) {
      return { ok: true, sessionUid, items: localItems(sessionUid).filter(b => !id || b.id === id) };
    },
    saveBookmark: input => persist(input, false),
    deleteBookmark: input => persist(input, true),
    destroy() {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener?.('pagehide', flush);
    },
  };
};

// This script runs unchanged in an IDE document and in a desktop shadow root.
// Hosts own message anchors and storage. Neither user text nor notes are HTML.
window.crossmemBookmarkTheme = `
  :is(.cm-bm,.cm-ibm-flag,.cm-bk-root,.cm-bk-floating,#agy-bm-topbar-btn,.agy-msg-bm-hover,.agy-msg-bm-badge) { --cm-bm-gold:#facc15; }
  :host([data-theme="light"]) :is(.cm-bm,.cm-ibm-flag,.cm-bk-root,.cm-bk-floating),
  :is(html.light,body.light,[data-theme="light"],.vscode-light) :is(#agy-bm-topbar-btn,.agy-msg-bm-hover,.agy-msg-bm-badge,.cm-bk-root,.cm-bk-floating) { --cm-bm-gold:#a16800; }
  .cm-bm.has-items, #agy-bm-topbar-btn.has-bm { color:var(--cm-bm-gold); }
`;
window.crossmemBookmarkCss = window.crossmemBookmarkTheme + `
  .cm-bk-root, .cm-bk-floating {
    --bk-hover:rgba(148,163,184,.12); --bk-edge:rgba(148,163,184,.23);
    --bk-muted:#a7aebc; --bk-bg:#191b21; --bk-fg:#edf0f6; --bk-danger:#ff8088;
    font:normal 13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    color:var(--bk-fg); text-align:start; letter-spacing:normal; pointer-events:auto;
    -webkit-app-region:no-drag; box-sizing:border-box;
  }
  :host([data-theme="light"]) :is(.cm-bk-root,.cm-bk-floating),
  :is(html.light,body.light,[data-theme="light"],.vscode-light) :is(.cm-bk-root,.cm-bk-floating) {
    --bk-bg:#fff; --bk-muted:#596579; --bk-fg:#1e293b; --bk-danger:#bc293b;
  }
  .cm-subpop:has(> .cm-bk-root), .agy-bm-popover:has(> .cm-bk-root) {
    width:min(360px,calc(100vw - 24px)); padding:0; gap:0; overflow:hidden;
  }
  .cm-bk-root { display:flex; flex-direction:column; width:100%; min-height:0; max-height:min(510px,calc(100vh - 86px)); }
  .cm-bk-head, .cm-bk-row, .cm-bk-floating { display:flex; align-items:center; gap:6px; }
  .cm-bk-head { padding:10px 10px 10px 15px; border-bottom:1px solid var(--bk-edge); font-size:14px; font-weight:600; }
  .cm-bk-head>svg, .cm-bk-floating>svg { color:var(--cm-bm-gold); }
  .cm-bk-count { font-size:12px; color:var(--bk-muted); margin-inline-end:auto; font-variant-numeric:tabular-nums; }
  .cm-bk-root svg, .cm-bk-floating svg { display:block; width:16px; height:16px; flex:none; }
  .cm-bk-list { overflow:auto; padding:5px; overscroll-behavior:contain; scrollbar-width:thin; }
  .cm-bk-row { padding:5px; gap:2px; border-radius:9px; }
  .cm-bk-row:hover, .cm-bk-row:focus-within { background:var(--bk-hover); }
  .cm-bk-button[hidden] { display:none; }
  .cm-bk-field { width:0; flex:1; min-width:0; height:32px; background:var(--bk-hover); border:1px solid var(--bk-edge);
    border-radius:8px; padding:0 9px; color:inherit; font:inherit; box-sizing:border-box; }
  .cm-bk-field::placeholder { color:var(--bk-muted); }
  .cm-bk-button { display:inline-flex; flex:none; align-items:center; justify-content:center; gap:5px;
    color:var(--bk-muted); font:inherit; font-size:12px; line-height:1.35; cursor:pointer;
    appearance:none; border-radius:7px; border:0; box-shadow:none; background:transparent;
    margin:0; padding:6px; min-width:30px; min-height:30px; }
  .cm-bk-button:hover { color:var(--bk-fg); background:var(--bk-hover); }
  .cm-bk-button[data-bm-delete]:is(:hover,:focus-visible) { color:var(--bk-danger); background:rgba(239,68,68,.10); }
  .cm-bk-button:disabled { opacity:.58; cursor:default; }
  .cm-bk-button:focus-visible,.cm-bk-field:focus-visible { outline:2px solid var(--cm-bm-gold); outline-offset:1px; }
  .cm-bk-button[data-bm-jump] { flex:1; align-items:flex-start; justify-content:flex-start; min-width:0; text-align:start; gap:9px; }
  .cm-bk-button[data-bm-jump]>svg { margin-top:1px; width:14px; }
  .cm-bk-copy { display:flex; flex-direction:column; flex:1; min-width:0; gap:2px; }
  .cm-bk-preview,.cm-bk-title { overflow:hidden; overflow-wrap:anywhere; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; }
  .cm-bk-title { color:var(--bk-fg); font-size:13px; line-height:1.45; font-weight:500; }
  .cm-bk-empty { padding:15px 12px; color:var(--bk-muted); }
  .cm-bk-floating {
    position:fixed; left:50%; bottom:24px; transform:translateX(-50%); box-shadow:0 6px 24px rgba(0,0,0,.26);
    width:max-content; max-width:calc(100vw - 24px); border:1px solid var(--bk-edge); background:var(--bk-bg);
    z-index:2147483646; border-radius:12px; padding:8px 9px 8px 14px; gap:9px;
  }
  .cm-bk-floating span { min-width:0; overflow-wrap:anywhere; }
  .cm-bk-floating[data-bm-editor] { width:min(394px,calc(100vw - 24px)); padding:10px; gap:5px; }
  .cm-bk-floating .cm-bk-button:not([data-bm-close]) { color:var(--cm-bm-gold); font-weight:600; }
  .cm-bk-floating[data-bm-error], .cm-bk-floating [data-bm-error] { color:var(--bk-danger); }
`;

window.createCrossmemBookmarks = function createCrossmemBookmarks(options) {
  const { container, lang, onClose, onJump, store, capture } = options;
  // A newly delivered panel can also be hosted by a previous AntiGravity shell.
  const { onEdit = store?.edit, onRemove = store?.remove, onRestore = store?.restore } = options;
  const paths = {
    flag: 'M6 3h12v18l-6-4.5L6 21V3Z',
    pencil: 'M14 5l5 5M4 20l4.5-1 12-12a1.5 1.5 0 0 0 0-2L19 3.5a1.5 1.5 0 0 0-2 0L5 15.5 4 20Z',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7M14 10v7',
    close: 'M6 6l12 12M6 18 18 6',
    plus: 'M5 12h14M12 5v14',
    user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
    assistant: 'M12 3v4M6 7h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3ZM9 12v2M15 12v2',
    check: 'M4 12l5 5L20 6',
  };
  const icon = name => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', paths[name]);
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('fill', name === 'flag' ? 'currentColor' : 'none');
    svg.append(path);
    return svg;
  };
  function label(key) {
    const dict = window.CROSSMEM_I18N?.strings;
    const preferred = lang?.() || 'en';
    const code = window.resolveCrossmemLang?.(preferred) || preferred;
    const name = key === 'loading' ? key : 'bmUi_' + key;
    return dict?.[code]?.[name] || dict?.en?.[name] || key;
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(key, title, svg, click, withText = false) {
    const b = el('button', 'cm-bk-button');
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.setAttribute('data-bm-' + key, '');
    if (svg) b.append(icon(svg));
    if (withText) b.append(el('span', '', title));
    b.addEventListener('click', e => { e.stopPropagation(); if (!b.disabled && e.detail <= 1) click(b); });
    return b;
  }
  function field(value, submit) {
    const input = el('input', 'cm-bk-field');
    input.type = 'text';
    input.value = value;
    input.maxLength = options.maxNoteLength || 240;
    input.placeholder = label('placeholder');
    input.setAttribute('aria-label', input.placeholder);
    input.autocomplete = 'off';
    input.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      if (e.key !== 'Escape') e.stopPropagation();
    });
    return input;
  }
  let epoch = 0, feedback = 0, destroyed = false, currentScope, signature, list, root, notice, editor, timer, last;
  let pending = new Set();
  function checked(result) {
    if (result === false || result?.ok === false) throw Object.assign(Error('Bookmark write failed'), { code: result?.code });
    return result;
  }
  const alive = version => !destroyed && epoch === version;
  function dismiss() {
    clearTimeout(timer);
    notice?.remove();
    notice = null;
  }
  function endEdit() {
    editor?.remove();
    editor = null;
    document.removeEventListener('pointerdown', outside, true);
  }
  function outside(e) {
    if (!e.composedPath().includes(editor)) endEdit();
  }
  function float(node) {
    node.setAttribute('data-cm-bm-surface', '');
    node.setAttribute('translate', 'no');
    const target = container.getRootNode();
    (target.host ? target : document.body).append(node);
  }
  function tell(text, action, isError = false) {
    if (destroyed || editor) return;
    dismiss();
    const box = notice = el('div', 'cm-bk-floating');
    box.setAttribute('role', isError ? 'alert' : 'status');
    if (isError) box.setAttribute('data-bm-error', '');
    else box.append(icon('flag'));
    box.append(el('span', '', text));
    if (action) box.append(action);
    box.append(button('close', label('close'), 'close', dismiss));
    const expire = () => { clearTimeout(timer); timer = setTimeout(dismiss, action ? 5500 : 3200); };
    box.addEventListener('pointerenter', () => clearTimeout(timer));
    box.addEventListener('pointerleave', expire);
    box.addEventListener('focusin', () => clearTimeout(timer));
    box.addEventListener('focusout', expire);
    float(box);
    expire();
  }
  function errorLabel(code) {
    if (code === 'BOOKMARK_ORPHAN') return label('orphan');
    if (code === 'BOOKMARK_OFFLINE') return label('offline');
    if (['BOOKMARK_BUSY', 'BOOKMARK_EXPIRED', 'BOOKMARK_TIMEOUT'].includes(code)) return label('busy');
    return label('error');
  }
  function error(code) { tell(errorLabel(code), null, true); }
  function syncPending() {
    // Retain the undo/note action while the local change awaits delivery.
    const text = notice?.querySelector(':scope > span');
    if (text && !notice.hasAttribute('data-bm-error')) text.textContent = label('syncPending');
    else if (!notice) tell(label('syncPending'));
  }
  function edit(item, anchor) {
    if (destroyed || item.pending) return;
    const version = epoch;
    ++feedback;
    endEdit();
    dismiss();
    const box = editor = el('div', 'cm-bk-floating');
    box.setAttribute('data-bm-editor', '');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', label(item.note ? 'edit' : 'addNote'));
    const input = field(item.note || '', submit);
    input.setAttribute('data-bm-note', '');
    const save = button('save', label('save'), 'check', submit);
    const cancel = () => { endEdit(); if (anchor?.isConnected) anchor.focus({preventScroll:true}); };
    box.append(icon('flag'), input, save, button('close', label('close'), 'close', cancel));
    box.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); cancel(); }
    });
    float(box);
    if (anchor?.isConnected) {
      const rect = anchor.getBoundingClientRect();
      const { width, height } = box.getBoundingClientRect();
      box.style.left = Math.max(10, Math.min(innerWidth - width - 10, rect.right - width + 36)) + 'px';
      box.style.transform = 'none';
      box.style.bottom = 'auto';
      box.style.top = Math.max(8, rect.bottom + height + 16 < innerHeight ? rect.bottom + 6 : rect.top - height - 6) + 'px';
    }
    document.addEventListener('pointerdown', outside, true);
    input.focus({preventScroll:true});
    input.select();
    async function submit() {
      if (save.disabled || !alive(version)) return;
      save.disabled = input.disabled = true;
      box.setAttribute('aria-busy', 'true');
      try {
        checked(await onEdit(item, input.value.trim()));
        if (editor === box) cancel();
      } catch (err) {
        if (!alive(version)) return;
        if (editor !== box) { error(err?.code); return; }
        save.disabled = input.disabled = false;
        box.setAttribute('aria-busy', 'false');
        input.setAttribute('aria-invalid', 'true');
        let warning = box.querySelector('[data-bm-error]');
        if (!warning) {
          warning = el('span','');
          warning.setAttribute('role','alert');
          warning.setAttribute('data-bm-error','');
          box.append(warning);
        }
        warning.textContent = errorLabel(err?.code);
        input.focus({preventScroll:true});
      }
    }
  }
  function added(item) {
    if (destroyed || !item) return;
    tell(label('added'), button('add-note', label(item.note ? 'edit' : 'addNote'), '', () => edit(item), true));
  }
  async function add(message) {
    const version = epoch;
    const ticket = ++feedback;
    try {
      const result = checked(await (store ? store.add(message) : options.onAdd('')));
      if (!alive(version) || ticket !== feedback || result?.cancelled) return;
      if (result?.id) added(result); else tell(label('added'));
    } catch (err) { if (alive(version)) error(err?.code); }
  }
  function toggle(item, message, detail) {
    if (destroyed || detail > 1 || (item?.pending && !item.canCancel)) return;
    return item ? remove(item) : add(message);
  }
  async function remove(item) {
    if (destroyed || !item || (item.pending && !item.canCancel) || pending.has(item.id)) return;
    const version = epoch;
    const ticket = ++feedback;
    pending.add(item.id);
    dismiss();
    try {
      const result = checked(await onRemove(item));
      if (!alive(version) || ticket !== feedback || result?.cancelled) return;
      const undo = button('undo', label('undo'), '', async b => {
        if (!alive(version)) return;
        b.disabled = true;
        try {
          checked(await onRestore(item));
          if (alive(version) && ticket === feedback) tell(label('restored'));
        } catch (err) { if (alive(version)) error(err?.code); }
      }, true);
      tell(label('removed'), undo);
    } catch (err) { if (alive(version)) error(err?.code); }
    finally { if (alive(version)) pending.delete(item.id); }
  }
  function build(scope) {
    root = el('div', 'cm-bk-root');
    root.setAttribute('translate', 'no');
    const header = el('div', 'cm-bk-head');
    const count = el('span','cm-bk-count');
    header.append(icon('flag'), el('span', '', label('title')), count);
    root.append(header);
    if (scope && (capture || options.onAdd)) {
      const version = epoch;
      const plus = button('add', label('add'), 'plus', submit);
      header.append(plus);
      async function submit() {
        if (!alive(version) || plus.disabled) return;
        plus.disabled = true;
        plus.setAttribute('aria-busy','true');
        try {
          await add(capture?.());
        }
        finally {
          plus.disabled = false;
          plus.setAttribute('aria-busy','false');
        }
      }
    }
    header.append(button('close',label('close'),'close',onClose));
    list = el('div','cm-bk-list');
    root.append(list);
    container.replaceChildren(root);
    signature = null;
  }
  function row(item) {
    const wrap = el('div', 'cm-bk-row');
    const current = () => last.get(item.id);
    const role = item.role === 'user' ? 'user' : 'assistant';
    const title = item.note || item.preview || label(role);
    const jump = button('jump', item.orphan ? label('orphan') : label(role) + ' · ' + title, role, () => onJump(current()));
    const copy = el('span','cm-bk-copy');
    copy.append(el('span','cm-bk-title',title));
    if (item.note && item.preview) copy.append(el('span','cm-bk-preview',item.preview));
    if (item.pending) copy.append(el('span','cm-bk-preview',label('saving')));
    jump.append(copy);
    jump.disabled = !!item.orphan;
    const pencil = button('edit',label(item.note ? 'edit' : 'addNote'),'pencil', b => edit(current(), b));
    const trash = button('delete',label(item.canCancel ? 'undo' : 'remove'),'trash',() => remove(current()));
    if (item.pending) {
      wrap.setAttribute('aria-busy','true');
      pencil.disabled = true;
      trash.disabled = !item.canCancel;
    }
    wrap.append(jump,pencil,trash);
    return wrap;
  }
  function render({ scope, items = [], loading = false, empty = '' }) {
    if (destroyed) return;
    if (currentScope !== undefined && scope !== currentScope) reset();
    currentScope = scope;
    if (!root || root.parentNode !== container || root.lang !== lang()) {
      build(scope);
      root.lang = lang();
    }
    const count = root.querySelector('.cm-bk-count');
    count.textContent = loading ? '' : String(items.length);
    const add = root.querySelector('[data-bm-add]');
    if (add) add.hidden = loading;
    last = new Map(items.map(item => [item.id, item]));
    const key = JSON.stringify([loading,empty,items.map(i => [i.id,i.role,i.note,i.preview,i.orphan,i.pending,i.canCancel])]);
    if (key === signature) return;
    const top = list.scrollTop;
    if (!loading && items.length) list.replaceChildren(...items.map(row));
    else list.replaceChildren(el('div','cm-bk-empty',loading ? label('loading') : empty || label('empty')));
    list.scrollTop = top;
    signature = key;
  }
  function reset() {
    ++epoch;
    pending = new Set();
    dismiss();
    endEdit();
    root?.remove();
    root = list = signature = last = null;
    currentScope = undefined;
  }
  function destroy() { reset(); destroyed = true; store?.destroy(); }
  return { render, toggle, added, remove, error, syncPending, label, reset, destroy };
};

(() => {
  const LOAD_EARLIER_RE = /\b(?:load|show|view|fetch)\s+(?:earlier|older|previous|more)\b|(?:загрузить|показать)\s+(?:ранн|предыдущ|стар|ещ[её])/i;
  let activeSeekCancel = null;

  function findLoadEarlierControl(scroller) {
    if (!scroller || !scroller.isConnected) return null;
    try {
      const buttons = scroller.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < buttons.length; i++) {
        const b = buttons[i];
        if (!b || b.disabled || !b.isConnected) continue;
        if (b.closest('form, [data-testid="chat-composer"], [data-cm-bm-surface]')) continue;
        const r = b.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const txt = String(b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length <= 100 && LOAD_EARLIER_RE.test(txt)) return b;
      }
    } catch {}
    return null;
  }

  window.canCrossmemVirtualSeek = function canCrossmemVirtualSeek(scroller) {
    if (!scroller || !scroller.isConnected) return false;
    if ((scroller.scrollTop || 0) > 2) return true;
    if (((scroller.scrollHeight || 0) - (scroller.clientHeight || 0)) > 8) return true;
    return Boolean(findLoadEarlierControl(scroller));
  };

  window.seekCrossmemVirtualBookmark = function seekCrossmemVirtualBookmark(options) {
    const {
      getScroller,
      findTarget,
      onFound,
      onNotFound,
      scrollRatio,
      isAlive = () => true,
    } = options || {};

    if (typeof activeSeekCancel === 'function') {
      try { activeSeekCancel(); } catch {}
      activeSeekCancel = null;
    }

    const initialScroller = typeof getScroller === 'function' ? getScroller() : null;
    if (!initialScroller || !initialScroller.isConnected || !isAlive()) return Promise.resolve(false);

    const direct = typeof findTarget === 'function' ? findTarget(initialScroller) : null;
    if (direct && direct.isConnected) {
      try { onFound?.(direct, initialScroller); } catch {}
      return Promise.resolve(true);
    }

    if (!window.canCrossmemVirtualSeek(initialScroller)) {
      try { onNotFound?.(initialScroller); } catch {}
      return Promise.resolve(false);
    }

    let cancelled = false;
    const cancel = () => { cancelled = true; };
    activeSeekCancel = cancel;

    const onWheel = () => { cancelled = true; };
    const onTouchMove = () => { cancelled = true; };
    const onKeyDown = (e) => {
      if (['Escape', 'PageUp', 'PageDown', 'Home', 'End'].includes(e?.key)) cancelled = true;
    };
    const onPointerDown = (e) => {
      const sc = typeof getScroller === 'function' ? getScroller() : null;
      if (sc && e?.target && sc.contains(e.target)) cancelled = true;
    };

    let pointerAttached = false;
    window.addEventListener('wheel', onWheel, { passive: true, capture: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true, capture: true });
    window.addEventListener('keydown', onKeyDown, true);
    queueMicrotask(() => {
      if (cancelled) return;
      pointerAttached = true;
      window.addEventListener('pointerdown', onPointerDown, true);
    });

    const cleanup = () => {
      if (activeSeekCancel === cancel) activeSeekCancel = null;
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('touchmove', onTouchMove, { capture: true });
      window.removeEventListener('keydown', onKeyDown, true);
      if (pointerAttached) window.removeEventListener('pointerdown', onPointerDown, true);
    };

    const waitTick = (ms = 20) => new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      setTimeout(() => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(finish);
          setTimeout(finish, 16);
        } else {
          finish();
        }
      }, ms);
    });

    const scrollToAndCommit = async (scroller, nextTop) => {
      const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
      scroller.scrollTop = Math.max(0, Math.min(maxTop, Math.round(nextTop)));
      try { scroller.dispatchEvent(new Event('scroll')); } catch {}
      await waitTick(18);
    };

    const run = async () => {
      const originTop = initialScroller.scrollTop || 0;
      const deadline = Date.now() + 4500;
      const maxSteps = 160;
      let steps = 0;
      let loadClicks = 0;

      const checkNow = () => {
        const sc = typeof getScroller === 'function' ? getScroller() : null;
        if (!sc || !sc.isConnected) return null;
        const hit = typeof findTarget === 'function' ? findTarget(sc) : null;
        return (hit && hit.isConnected) ? { hit, sc } : null;
      };

      const sweepUp = async (fromTop) => {
        let sc = typeof getScroller === 'function' ? getScroller() : null;
        if (!sc || !sc.isConnected) return null;
        const startTop = Math.max(0, Math.min(fromTop, Math.max(0, sc.scrollHeight - sc.clientHeight)));
        if (Math.abs((sc.scrollTop || 0) - startTop) > 2) {
          steps++;
          await scrollToAndCommit(sc, startTop);
          const found = checkNow();
          if (found) return found;
        }
        while (!cancelled && isAlive() && Date.now() < deadline && steps < maxSteps) {
          sc = typeof getScroller === 'function' ? getScroller() : null;
          if (!sc || !sc.isConnected) return null;
          const foundBefore = checkNow();
          if (foundBefore) return foundBefore;
          const stepPx = Math.max(180, Math.floor((sc.clientHeight || 360) * 0.78));
          if ((sc.scrollTop || 0) <= 2) {
            const loadBtn = findLoadEarlierControl(sc);
            if (loadBtn && loadClicks < 6) {
              loadClicks++;
              try { loadBtn.click(); } catch {}
              await waitTick(80);
              const afterLoad = checkNow();
              if (afterLoad) return afterLoad;
              if ((sc.scrollTop || 0) > 2) continue;
            }
            const prevHAtTop = sc.scrollHeight || 0;
            await waitTick(35);
            const afterSettle = checkNow();
            if (afterSettle) return afterSettle;
            if ((sc.scrollHeight || 0) > prevHAtTop + 8 && (sc.scrollTop || 0) > 2) continue;
            break;
          }
          const prevH = sc.scrollHeight || 0;
          const prevTop = sc.scrollTop || 0;
          const targetTop = Math.max(0, prevTop - stepPx);
          steps++;
          await scrollToAndCommit(sc, targetTop);
          const foundAfter = checkNow();
          if (foundAfter) return foundAfter;
          if ((sc.scrollHeight || 0) > prevH + 40 && (sc.scrollTop || 0) >= prevTop && targetTop > 0) {
            steps++;
            await scrollToAndCommit(sc, Math.max(0, (sc.scrollTop || 0) - stepPx));
            const foundNudge = checkNow();
            if (foundNudge) return foundNudge;
          }
        }
        return null;
      };

      const sweepDown = async (fromTop) => {
        let sc = typeof getScroller === 'function' ? getScroller() : null;
        if (!sc || !sc.isConnected) return null;
        const maxInit = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
        const startTop = Math.max(0, Math.min(fromTop, maxInit));
        if (Math.abs((sc.scrollTop || 0) - startTop) > 2) {
          steps++;
          await scrollToAndCommit(sc, startTop);
          const found = checkNow();
          if (found) return found;
        }
        while (!cancelled && isAlive() && Date.now() < deadline && steps < maxSteps) {
          sc = typeof getScroller === 'function' ? getScroller() : null;
          if (!sc || !sc.isConnected) return null;
          const foundBefore = checkNow();
          if (foundBefore) return foundBefore;
          const maxTop = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
          if ((sc.scrollTop || 0) >= maxTop - 2) {
            await waitTick(30);
            const afterSettle = checkNow();
            if (afterSettle) return afterSettle;
            const nextMax = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
            if (nextMax <= maxTop + 8) break;
          }
          const stepPx = Math.max(180, Math.floor((sc.clientHeight || 360) * 0.78));
          const targetTop = Math.min(maxTop, (sc.scrollTop || 0) + stepPx);
          steps++;
          await scrollToAndCommit(sc, targetTop);
          const foundAfter = checkNow();
          if (foundAfter) return foundAfter;
        }
        return null;
      };

      try {
        let result = null;
        if (Number.isFinite(scrollRatio) && scrollRatio >= 0 && scrollRatio <= 1) {
          const sc = typeof getScroller === 'function' ? getScroller() : null;
          if (sc && sc.isConnected) {
            const maxTop = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
            steps++;
            await scrollToAndCommit(sc, scrollRatio * maxTop);
            result = checkNow();
          }
        }
        if (!result && !cancelled && isAlive()) {
          if (originTop > 4) {
            result = await sweepUp(originTop);
            if (!result && !cancelled && isAlive()) {
              const sc = typeof getScroller === 'function' ? getScroller() : null;
              const maxTop = sc ? Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0)) : 0;
              if (originTop < maxTop - 4) {
                result = await sweepDown(Math.min(maxTop, originTop + 180));
              }
            }
          } else {
            result = await sweepDown(0);
            if (!result && !cancelled && isAlive()) {
              const sc = typeof getScroller === 'function' ? getScroller() : null;
              if (sc && (sc.scrollTop || 0) > 2) {
                result = await sweepUp(sc.scrollTop);
              }
            }
          }
        }
        if (result && result.hit?.isConnected && !cancelled && isAlive()) {
          try { onFound?.(result.hit, result.sc); } catch {}
          setTimeout(() => {
            if (!cancelled && isAlive() && result.hit.isConnected) {
              try { result.hit.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
            }
          }, 120);
          return true;
        }
        if (!cancelled && isAlive()) {
          const sc = typeof getScroller === 'function' ? getScroller() : initialScroller;
          if (sc && sc.isConnected) {
            sc.scrollTop = originTop;
            try { sc.dispatchEvent(new Event('scroll')); } catch {}
          }
          try { onNotFound?.(sc); } catch {}
        }
        return false;
      } finally {
        cleanup();
      }
    };

    return run();
  };
})();
