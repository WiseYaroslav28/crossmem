import { normalizeIdeId } from './ide_registry.js';
import { normalizeFsPathSafe } from './projects.js';

const SESSION = `
  SELECT s.session_uid AS sessionUid, s.source, s.title, s.cwd, s.project_key AS projectKey,
         p.label AS projectLabel, s.turn_count AS turnCount, s.last_activity_at AS lastActivityAt
  FROM sessions s LEFT JOIN projects p ON p.project_key = s.project_key`;

export function sessionSource(sessionUid) {
  const uid = String(sessionUid || '').trim();
  return uid.includes(':') ? normalizeIdeId(uid.split(':', 1)[0]) : '';
}

function emptySession(source, sessionUid = '', route = null) {
  return {
    source, sessionUid, isNewEmptyChat: true, title: '', turnCount: 0, lastActivityAt: '',
    cwd: route?.projectRoot || '', projectLabel: route?.projectName || '',
    projectKey: route?.projectId ? 'codex:' + route.projectId : route?.projectKey || 'global-unassigned',
  };
}

// Explicit IDs belong to one IDE. A missing pinned row is never permission to
// fetch the last chat, including another chat in the same IDE.
export function resolveActiveSession(db, options = {}) {
  const rawUid = String(options.sessionUid || '').trim();
  const host = normalizeIdeId(options.hostSource) || sessionSource(rawUid);
  const readRoute = () => host === 'codex' ? options.readCodexRoute?.() : null;
  const pick = uid => {
    const row = db.prepare(SESSION + ' WHERE s.session_uid = ? LIMIT 1').get(uid);
    return row && (!host || row.source === host) ? row : null;
  };
  if (options.isNewEmptyChat) return emptySession(host, '', readRoute());
  const isTempClientUid = /client-new-thread/i.test(rawUid);
  if (isTempClientUid || (host && rawUid.includes(':') && !rawUid.startsWith(host + ':'))) {
    return emptySession(host);
  }
  const route = rawUid ? null : readRoute();
  if (route?.isNewEmptyChat) return emptySession(host, '', route);
  const uid = rawUid || (route?.threadId ? 'codex:' + route.threadId : '');
  if (uid) {
    let row = pick(uid);
    if (!row && options.quickIndex && (host === 'opencode' || host === 'codex')) {
      options.quickIndex(host);
      row = pick(uid);
    }
    if (row) return row;
    const live = route || readRoute();
    const sameThread = live?.threadId && 'codex:' + live.threadId === uid;
    const pending = emptySession(host, uid, sameThread ? live : null);
    if (host === 'codex' && options.hasCodexRollout?.(uid.replace(/^codex:/, ''))) {
      pending.isNewEmptyChat = false;
    }
    return pending;
  }
  if (options.allowRecent === false) return emptySession(host);
  if (host === 'opencode') options.quickIndex?.(host);
  const hook = options.readHook?.();
  if (hook?.sessionUid && Date.now() - Number(hook.lastCheckedTs || hook.ts || 0) < 24 * 3600_000) {
    const row = pick(hook.sessionUid);
    if (row) return row;
  }
  const hint = normalizeFsPathSafe(options.cwd || options.workspace || '');
  const rows = db.prepare(SESSION + `
    WHERE coalesce(s.is_subagent, 0) = 0 AND s.source != 'knowledge'
    ${host ? 'AND s.source = ?' : ''}
    ORDER BY s.last_activity_at DESC LIMIT ?`).all(...(host ? [host] : []), hint ? 60 : 1);
  if (hint) {
    const exact = rows.find(row => normalizeFsPathSafe(row.cwd) === hint || row.projectKey === options.workspace);
    if (exact) return exact;
  }
  return rows[0] || (host ? emptySession(host) : null);
}

// Cross-IDE browsing remains intentional. Only the active chat is host-bound.
export function listRecentSessions(db, preferredSource = '', limit = 40) {
  return db.prepare(`
    SELECT s.session_uid, s.source, s.title, s.project_key, p.label AS project_label,
           s.turn_count, s.last_activity_at
    FROM sessions s LEFT JOIN projects p ON p.project_key = s.project_key
    WHERE coalesce(s.is_subagent, 0) = 0 AND s.source != 'knowledge'
    ORDER BY CASE WHEN s.source = ? THEN 0 ELSE 1 END, s.last_activity_at DESC LIMIT ?
  `).all(normalizeIdeId(preferredSource), limit);
}
