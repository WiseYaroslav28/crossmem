import crypto from 'node:crypto';

function cleanStr(v, max = 500) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    sessionUid: r.session_uid,
    source: r.source,
    projectKey: r.project_key || '',
    turnIndex: Number(r.turn_index ?? -1),
    role: r.role || 'assistant',
    anchorText: r.anchor_text || '',
    note: r.note || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Lists bookmarks for a specific chat session (`sessionUid`) or across a source (`codex`/`agy`/`claude`).
 */
export function listBookmarks(db, opts = {}) {
  const sessionUid = String(opts.sessionUid || '').trim();
  const source = String(opts.source || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(200, Number(opts.limit || 80)));

  let rows;
  if (sessionUid) {
    rows = db.prepare(`
      SELECT * FROM bookmarks
      WHERE session_uid = ?
      ORDER BY CASE WHEN turn_index >= 0 THEN turn_index ELSE 999999 END ASC, created_at DESC
      LIMIT ?
    `).all(sessionUid, limit);
  } else if (source) {
    rows = db.prepare(`
      SELECT * FROM bookmarks
      WHERE source = ?
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(source, limit);
  } else {
    rows = db.prepare('SELECT * FROM bookmarks ORDER BY updated_at DESC LIMIT ?').all(limit);
  }
  return {
    ok: true,
    sessionUid,
    count: rows.length,
    items: rows.map(normalizeRow),
  };
}

/**
 * Creates or updates a bookmark inside the shared SQLite `bookmarks` table.
 * Deduplicates by `(session_uid, anchor_text)` if no explicit `id` is passed.
 */
export function saveBookmark(db, input = {}) {
  const sessionUid = String(input.sessionUid || '').trim();
  if (!sessionUid) return { ok: false, error: 'sessionUid is required' };

  const source = String(input.source || (sessionUid.includes(':') ? sessionUid.split(':')[0] : 'codex')).trim().toLowerCase();
  const projectKey = String(input.projectKey || '').trim();
  const turnIndex = Number.isFinite(Number(input.turnIndex)) ? Math.trunc(Number(input.turnIndex)) : -1;
  const role = ['user', 'assistant', 'system'].includes(String(input.role || '').toLowerCase())
    ? String(input.role).toLowerCase()
    : 'assistant';
  const anchorText = cleanStr(input.anchorText || input.snippet || input.preview || '', 420);
  const note = cleanStr(input.note || input.label || '', 240);
  const now = new Date().toISOString();

  let id = String(input.id || '').trim();
  if (!id && anchorText) {
    const existing = db.prepare(`
      SELECT id FROM bookmarks
      WHERE session_uid = ? AND (
        (turn_index >= 0 AND turn_index = ?)
        OR (anchor_text != '' AND anchor_text = ?)
      )
      LIMIT 1
    `).get(sessionUid, turnIndex, anchorText);
    if (existing?.id) id = existing.id;
  }

  if (id) {
    const cur = db.prepare('SELECT * FROM bookmarks WHERE id = ? LIMIT 1').get(id);
    if (cur) {
      db.prepare(`
        UPDATE bookmarks
        SET project_key = ?, turn_index = ?, role = ?, anchor_text = ?, note = ?, updated_at = ?
        WHERE id = ?
      `).run(
        projectKey || cur.project_key,
        turnIndex >= 0 ? turnIndex : cur.turn_index,
        role || cur.role,
        anchorText || cur.anchor_text,
        input.note !== undefined || input.label !== undefined ? note : cur.note,
        now,
        id
      );
      return { ok: true, updated: true, item: normalizeRow(db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(id)) };
    }
  }

  const newId = id || `bm_${crypto.randomBytes(6).toString('hex')}`;
  db.prepare(`
    INSERT INTO bookmarks(id, session_uid, source, project_key, turn_index, role, anchor_text, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(newId, sessionUid, source, projectKey, turnIndex, role, anchorText, note, now, now);
  return { ok: true, created: true, item: normalizeRow(db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(newId)) };
}

export function deleteBookmark(db, id = '') {
  const cleanId = String(id || '').trim();
  if (!cleanId) return { ok: false, error: 'id is required' };
  const res = db.prepare('DELETE FROM bookmarks WHERE id = ?').run(cleanId);
  return { ok: true, deleted: Number(res.changes || 0) > 0, id: cleanId };
}
