import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getPaths, isSourceDisabledForProject, KNOWN_CHRONICLE_SOURCES, loadConfig, loadProvidersSafe, resolveChronicleMemoryPolicy } from './config.js';
import {
  filterRowsByChroniclePolicy,
  normalizeLinkedFiles,
  saveChronicleCard,
  upsertChronicleLink,
} from './chronicle.js';
import { openDatabase } from './db.js';
import { registerMedia } from './media.js';
import {
  callGeminiDecisions,
  callJsonLlm,
  describeMediaBatchWithProvider,
  estimateModelChunkBudget,
  extractAnswerConfidence,
  GEMINI_MODEL_CATALOG,
  resolveTaskEngineChain,
} from './providers.js';
import { redactText } from './redactor.js';

const activeRunControllers = new Map(); // projectKey -> { paused: boolean, cancelled: boolean, promise: Promise }

function safeJsonParse(raw, fallback) {
  try { return JSON.parse(raw || ''); } catch { return fallback; }
}

function getSyncStatePath(projectKey) {
  const hash = crypto.createHash('sha256').update(String(projectKey || 'global-unassigned')).digest('hex').slice(0, 12);
  return path.join(getPaths().locksDir, `history-sync-${hash}.json`);
}

export function loadHistorySyncState(projectKey) {
  try {
    const sp = getSyncStatePath(projectKey);
    if (!fs.existsSync(sp)) return null;
    const parsed = JSON.parse(fs.readFileSync(sp, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveHistorySyncState(projectKey, state) {
  try {
    const { locksDir } = getPaths();
    fs.mkdirSync(locksDir, { recursive: true });
    const sp = getSyncStatePath(projectKey);
    const tmp = `${sp}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(state), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, sp);
    return true;
  } catch { return false; }
}

function extractCompactCheckpointText(raw) {
  const s = String(raw || '').trim();
  const a = s.indexOf('<summary>');
  const b = s.indexOf('</summary>');
  if (a >= 0 && b > a) {
    return s.slice(a + 9, b).trim().slice(0, 4200);
  }
  const cutArt = s.indexOf('# Artifacts');
  const trimmed = cutArt > 200 ? s.slice(0, cutArt) : s;
  return trimmed.slice(0, 3200);
}

/**
 * Strips ONLY giant technical bloat (long stdout/stderr code blocks, npm logs, base64,
 * huge unified diffs). NEVER drops short user replies ("да", "ок", "нет", "1 и 3", "запускаем")!
 */
export function sanitizeTurnForHistorySync(rawText, role = 'user') {
  let s = String(rawText || '').trim();
  if (!s) return '';
  if (role === 'checkpoint') return extractCompactCheckpointText(s);

  // Strip base64 / data URIs
  s = s.replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{120,}/gi, '[base64 omitted]');
  // Strip <thought> / <think> scratchpads
  s = s.replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '').trim();

  // Keep ALL user messages intact up to 2400 chars (never drop short confirmations!)
  if (role === 'user') {
    s = s.replace(/```[\s\S]*?```/g, (blk) => (blk.length > 700 ? `${blk.slice(0, 260)}\n...[trimmed ${blk.length}c]...\n${blk.slice(-140)}` : blk));
    return redactText(s.replace(/\n{3,}/g, '\n\n'), { maxLen: 2400 });
  }

  // For assistant turns: compress giant fenced logs / diffs while preserving decisions, proposals, SHAs, and paths
  s = s.replace(/```[\s\S]*?```/g, (blk) => {
    if (blk.length <= 520) return blk;
    return `${blk.slice(0, 200)}\n...[trimmed log/code ${blk.length}c]...\n${blk.slice(-120)}`;
  });
  // Compress long npm/diff line walls (>12 consecutive +/- or added packages lines)
  s = s.replace(/(?:^[+-]{1,3} .{0,200}\n){10,}/gm, (m) => `${m.slice(0, 280)}...[trimmed diff]...\n`);
  return redactText(s.replace(/\n{3,}/g, '\n\n'), { maxLen: 2600 });
}

function resolveConnectionAndModel(cfg, providers, opts = {}) {
  const ch = cfg?.chronicle || {};
  const { chain, routing } = resolveTaskEngineChain(cfg, 'history-sync');
  const historyOff = !opts.provider && routing?.byTask?.historySync === 'off';
  const preferred = historyOff ? 'off' : (opts.provider || chain[0] || ch.provider || 'off');
  const connId = String(opts.connectionId ?? (preferred !== 'off' && preferred === ch.provider ? ch.activeConnectionId : '') ?? '').trim();
  const conns = Array.isArray(providers?.connections) ? providers.connections : [];
  const conn = connId ? conns.find((c) => c.id === connId) || null : null;
  const protocol = conn ? conn.protocol : String(preferred);
  let model = String(opts.model || '').trim();
  if (!model || model === 'auto') {
    if (conn) {
      model = String(conn.backgroundModel || conn.liveModel || '').trim();
    } else if (protocol.startsWith('cli:')) {
      model = String(routing.cliModels?.[protocol.slice(4)] || '');
    } else if (protocol === 'byok-gemini') {
      model = String(ch.backgroundModel || ch.liveModel || ch.model || 'gemma-4-31b-it').trim();
      if (model === 'auto') model = 'gemma-4-31b-it';
    } else {
      model = String(ch.backgroundModel || ch.liveModel || ch.model || '').trim();
    }
  }
  const catHit = Object.values(GEMINI_MODEL_CATALOG).find((m) => m.id === model);
  const modelLabel = conn
    ? `${conn.label} · ${model || 'default'}`
    : (catHit ? catHit.label : (model || protocol));
  const hasGeminiKey = Boolean(
    (Array.isArray(providers?.geminiKeys) && providers.geminiKeys.some((k) => k?.key && !k.disabled))
    || (process.env.GEMINI_API_KEY || '').trim()
  );
  const providerReady = Boolean((!connId || conn)
    && (protocol.startsWith('cli:') || protocol === 'ollama'
      || (protocol === 'byok-gemini' && hasGeminiKey)
      || (protocol === 'openrouter' && (providers.openrouterApiKey || process.env.OPENROUTER_API_KEY))
      || (protocol === 'anthropic' && (conn?.apiKey || providers.anthropicApiKey || process.env.ANTHROPIC_API_KEY))
      || (protocol === 'openai-compat' && (conn?.baseUrl || providers.openaiBaseUrl || process.env.CROSSMEM_OPENAI_BASE_URL))));
  return {
    protocol, providerReady,
    connectionId: conn?.id || '',
    conn,
    model,
    modelLabel,
    hasGeminiKey,
  };
}

function periodToCutoffIso(period) {
  const p = String(period || 'all').toLowerCase();
  const now = Date.now();
  if (p === '30d') return new Date(now - 30 * 86400_000).toISOString();
  if (p === '90d') return new Date(now - 90 * 86400_000).toISOString();
  return '';
}

function splitUnitsIntoChunks(units, maxChars) {
  const limit = Math.max(3200, Number(maxChars || 12_000));
  const chunks = [];
  let cur = [];
  let curChars = 0;

  const flush = () => {
    if (!cur.length) return;
    const text = cur.map((u) => u.text).join('\n\n');
    const sources = [...new Set(cur.map((u) => u.source).filter(Boolean))];
    const sessionTitles = [...new Set(cur.map((u) => u.sessionTitle).filter(Boolean))];
    const sessionUids = [...new Set(cur.map((u) => u.sessionUid).filter(Boolean))];
    const mediaRefs = [];
    const seenSha = new Set();
    for (const u of cur) {
      for (const mr of (u.mediaRefs || [])) {
        if (mr.sha256 && !seenSha.has(mr.sha256)) {
          seenSha.add(mr.sha256);
          mediaRefs.push(mr);
        }
      }
    }
    chunks.push({
      index: chunks.length,
      text,
      chars: text.length,
      sources,
      sessionTitles,
      sessionUids,
      primaryTitle: sessionTitles[sessionTitles.length - 1] || sessionUids[0] || 'Чат',
      primarySource: sources[sources.length - 1] || 'ide',
      dateLabel: cur[0]?.dateLabel || '',
      mediaRefs,
    });
    cur = [];
    curChars = 0;
  };

  for (const u of units) {
    if (cur.length > 0 && curChars + u.text.length + 2 > limit) {
      flush();
    }
    if (u.text.length > limit) {
      // Split single oversized unit cleanly without losing header
      for (let off = 0; off < u.text.length; off += limit - 120) {
        const slice = u.text.slice(off, off + limit - 120);
        cur.push({ ...u, text: slice });
        curChars += slice.length;
        flush();
      }
      continue;
    }
    cur.push(u);
    curChars += u.text.length + 2;
  }
  flush();
  return chunks;
}

/**
 * Step 1 of Project History Sync (0 API calls, <2s):
 * Scans ALL non-subagent sessions of `projectKey` across AntiGravity, Codex & Claude
 * in strict chronological order, preserving short user replies paired with their
 * preceding assistant proposal and keeping every media/file SHA-256 reference.
 */
export function scanProjectHistoryForSync(db, cfg, opts = {}) {
  const projectKey = String(opts.projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const period = ['30d', '90d', 'all'].includes(String(opts.period || 'all')) ? String(opts.period || 'all') : 'all';
  const cutoff = periodToCutoffIso(period);
  const providers = opts.providersOverride || loadProvidersSafe();
  const resolved = resolveConnectionAndModel(cfg, providers, opts);

  const policy = opts.policy || resolveChronicleMemoryPolicy(cfg, {
    projectKey,
    sessionUid: opts.sessionUid || '',
    hostSource: opts.hostSource,
    scope: opts.scope,
    includeExternal: opts.includeExternal,
    externalSources: opts.externalSources,
  });
  const rawMaxSessions = Number(opts.maxSessions || 0);
  const maxSessions = Number.isFinite(rawMaxSessions) && rawMaxSessions > 0 ? Math.min(50, Math.trunc(rawMaxSessions)) : 0;
  // Filter before reading a single message or resolving attachments. A public
  // project can also contain individually isolated conversations.
  let sessions = db.prepare(`
    SELECT session_uid, source, title, git_branch, turn_count, started_at, last_activity_at
    FROM sessions
    WHERE project_key = ? AND coalesce(is_subagent, 0) = 0 AND source != 'knowledge'
      AND (? = '' OR last_activity_at >= ?)
    ORDER BY coalesce(nullif(started_at, ''), last_activity_at), session_uid
  `).all(projectKey, cutoff || '', cutoff || '').filter(s => {
    if (isSourceDisabledForProject(cfg, projectKey, s.source)
        || (Array.isArray(cfg.enabledSources) && !cfg.enabledSources.includes(s.source))) return false;
    if (policy.isChatIsolated) return s.session_uid === policy.sessionUid;
    if (!policy.allowedSources.includes(s.source)) return false;
    return !resolveChronicleMemoryPolicy(cfg, {
      projectKey, sessionUid: s.session_uid, hostSource: s.source,
    }).isChatIsolated;
  });
  if (maxSessions > 0 && sessions.length > maxSessions) {
    // Keep the N most recently active sessions, preserving chronological order.
    const recentSet = new Set(
      [...sessions]
        .sort((a, b) => String(b.last_activity_at || b.started_at || '').localeCompare(String(a.last_activity_at || a.started_at || '')))
        .slice(0, maxSessions)
        .map((s) => s.session_uid),
    );
    sessions = sessions.filter((s) => recentSet.has(s.session_uid));
  }

  const bySource = {};
  const mediaRows = db.prepare(`
    SELECT sha256, kind, mime, file_name, file_path, l0_summary, status, source_anchors_json, updated_at
    FROM media_index
    WHERE project_key = ?
    ORDER BY updated_at DESC
    LIMIT 300
  `).all(projectKey);

  const allowedSessionUidSet = new Set(sessions.map((s) => s.session_uid));
  let mediaTotal = 0;
  const mediaBySession = new Map();
  const unindexedVision = [];
  for (const mr of mediaRows) {
    const anchors = safeJsonParse(mr.source_anchors_json, []);
    const anchorArr = Array.isArray(anchors) ? anchors : [];
    const matchedSessions = anchorArr
      .map((a) => String(a?.sessionUid || '').trim())
      .filter((su) => allowedSessionUidSet.has(su));
    if (matchedSessions.length === 0) continue;
    mediaTotal++;
    const hasSum = Boolean(String(mr.l0_summary || '').trim());
    const ref = {
      sha256: mr.sha256,
      kind: mr.kind,
      mime: mr.mime || '',
      fileName: mr.file_name,
      filePath: mr.file_path,
      l0Summary: String(mr.l0_summary || '').slice(0, 220),
      hasSummary: hasSum,
    };
    if (!hasSum && (mr.kind === 'image' || mr.kind === 'pdf') && fs.existsSync(mr.file_path)) {
      unindexedVision.push(ref);
    }
    for (const su of matchedSessions) {
      if (!mediaBySession.has(su)) mediaBySession.set(su, []);
      mediaBySession.get(su).push(ref);
    }
  }

  // Build atomic narrative units — NEVER separate a short user confirmation from the preceding assistant message!
  const units = [];
  let totalTurns = 0;
  let totalChars = 0;
  let sampleBuf = '';

  const msgStmt = db.prepare(`
    SELECT turn_index, role, text, created_at
    FROM messages
    WHERE session_uid = ? AND role IN ('user', 'assistant', 'checkpoint')
    ORDER BY turn_index ASC
  `);

  for (const s of sessions) {
    bySource[s.source] = (bySource[s.source] || 0) + 1;
    const msgs = msgStmt.all(s.session_uid);
    if (!msgs.length) continue;

    // For massive sessions with checkpoints, take each checkpoint plus trailing messages after the latest checkpoint
    // AND keep user/assistant messages that come after checkpoints so nothing confirmed is dropped.
    const dateLabel = String(s.started_at || s.last_activity_at || '').slice(0, 10);
    const sMedia = mediaBySession.get(s.session_uid) || [];
    const mediaTag = sMedia.length
      ? `\n[Файлы чата: ${sMedia.slice(0, 6).map((m) => `${m.fileName}${m.hasSummary ? ` (${m.l0Summary.slice(0, 80)})` : ''} [sha:${m.sha256.slice(0, 8)}]`).join('; ')}]`
      : '';
    const sHeader = `=== [${String(s.source || 'ide').toUpperCase()} · ${dateLabel || '?'}] ${String(s.title || s.session_uid).slice(0, 90)}${s.git_branch ? ` (branch: ${s.git_branch})` : ''} ===${mediaTag}`;

    let lastCpIdx = -1;
    const cpIndices = [];
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i].role === 'checkpoint') { cpIndices.push(i); lastCpIdx = i; }
    }

    const picked = [];
    if (msgs.length > 80 && cpIndices.length > 0) {
      // Sample evenly up to 8 checkpoints + ALL messages after the last checkpoint
      const step = Math.max(1, Math.floor(cpIndices.length / 8));
      for (let i = 0; i < cpIndices.length; i += step) picked.push(msgs[cpIndices[i]]);
      if (picked[picked.length - 1] !== msgs[lastCpIdx]) picked.push(msgs[lastCpIdx]);
      for (let i = lastCpIdx + 1; i < msgs.length; i++) picked.push(msgs[i]);
    } else {
      for (const m of msgs) picked.push(m);
    }

    let attachedHeader = false;
    for (let i = 0; i < picked.length; i++) {
      const m = picked[i];
      const clean = sanitizeTurnForHistorySync(m.text, m.role);
      if (!clean) continue;
      totalTurns++;

      // Pair assistant message immediately followed by a short user reply ("да", "ок", "1 и 3", "нет") into ONE unit!
      const next = picked[i + 1];
      const nextClean = (m.role === 'assistant' && next && next.role === 'user')
        ? sanitizeTurnForHistorySync(next.text, 'user')
        : '';
      let body;
      if (nextClean && nextClean.length <= 120) {
        totalTurns++;
        body = `ASST (#${m.turn_index}): ${clean}\nUSER_REPLY (#${next.turn_index}): ${nextClean}`;
        i++;
      } else {
        const tag = m.role === 'checkpoint' ? 'SUMMARY' : (m.role === 'user' ? 'USER' : 'ASST');
        body = `${tag} (#${m.turn_index}): ${clean}`;
      }

      const full = attachedHeader ? body : `${sHeader}\n${body}`;
      attachedHeader = true;
      totalChars += full.length;
      if (sampleBuf.length < 3000) sampleBuf += full.slice(0, 600);
      units.push({
        sessionUid: s.session_uid,
        sessionTitle: String(s.title || s.session_uid).slice(0, 80),
        source: s.source || 'ide',
        dateLabel,
        text: full,
        mediaRefs: sMedia.slice(0, 6),
      });
    }
  }

  const budget = estimateModelChunkBudget({
    model: resolved.model,
    protocol: resolved.protocol,
    contextWindow: resolved.conn?.contextWindow || 0,
    tpmLimit: resolved.conn?.tpmLimit || 0,
    discoveredContextWindow: resolved.conn?.discoveredContextWindow || 0,
    sampleText: sampleBuf,
    lang: opts.lang || 'ru',
  });

  const chunks = splitUnitsIntoChunks(units, budget.chunkChars);
  const existingCards = filterRowsByChroniclePolicy(db.prepare(
    'SELECT scope_session_uid, last_source FROM chronicle_topics WHERE project_key = ?'
  ).all(projectKey), policy, { forWrite: true }).length;
  const savedState = loadHistorySyncState(opts.stateKey || projectKey);
  const estimatedRequests = chunks.length > 0
    ? chunks.length + (chunks.length > 1 ? 1 : 0) + (resolved.hasGeminiKey && opts.useDecisionHybrid !== false ? 1 : 0)
    : 0;
  const estimatedSeconds = Math.round(chunks.length * budget.estSecPerChunk + (chunks.length > 1 ? 6 : 0) + (resolved.hasGeminiKey ? 2 : 0));

  return {
    ok: true,
    projectKey,
    period,
    sessionCount: sessions.length,
    bySource,
    turnCount: totalTurns,
    totalChars,
    chunkCount: chunks.length,
    estimatedRequests,
    estimatedSeconds,
    mediaTotal,
    scope: policy.scope,
    providerReady: resolved.providerReady,
    unindexedMediaCount: unindexedVision.length,
    existingCardsCount: Number(existingCards),
    model: resolved.model,
    modelLabel: resolved.modelLabel,
    protocol: resolved.protocol,
    connectionId: resolved.connectionId,
    hasDecisionHybrid: resolved.hasGeminiKey,
    budget,
    resumableState: matchesHistoryScope(savedState, policy) ? summarizeStateForUi(savedState) : null,
    ...(opts.includeChunks ? { chunks, unindexedVision } : {}),
  };
}

function summarizeStateForUi(st) {
  if (!st) return null;
  return {
    jobId: st.jobId,
    projectKey: st.projectKey,
    scope: st.scope,
    status: st.status, // idle | enriching_media | running | rate_limit_wait | reducing | verifying | paused | review_ready | applied | error | cancelled
    period: st.period,
    mode: st.mode,
    model: st.model,
    modelLabel: st.modelLabel,
    enrichMedia: Boolean(st.enrichMedia),
    totalChunks: Number(st.totalChunks || 0),
    completedChunks: Number(st.completedChunks || 0),
    percent: st.totalChunks > 0
      ? Math.min(100, Math.round((Number(st.completedChunks || 0) / Number(st.totalChunks || 1)) * (st.status === 'review_ready' || st.status === 'applied' ? 100 : 92)))
      : (st.status === 'review_ready' || st.status === 'applied' ? 100 : 0),
    currentSessionTitle: st.currentSessionTitle || '',
    currentSource: st.currentSource || '',
    mediaTotalToEnrich: Number(st.mediaTotalToEnrich || 0),
    mediaEnriched: Number(st.mediaEnriched || 0),
    topicsFound: Array.isArray(st.draftItems) ? st.draftItems.length : Number(st.topicsFound || 0),
    chunkCharsBudget: Number(st.chunkCharsBudget || 0),
    rateLimitWaitSec: Number(st.rateLimitWaitSec || 0),
    etaSec: Number(st.etaSec || 0),
    hasDecisionHybrid: Boolean(st.hasDecisionHybrid),
    decisionVerified: Boolean(st.decisionVerified),
    error: st.error || '',
    startedAt: st.startedAt || 0,
    updatedAt: st.updatedAt || 0,
    appliedAt: st.appliedAt || 0,
    appliedSummary: st.appliedSummary || null,
    draftItems: st.status === 'review_ready' ? (st.draftItems || []) : undefined,
  };
}

const SYNC_CHUNK_SYSTEM = `You are a chronological Project Memory Builder.
You receive ONE chronological batch of project history (spanning AntiGravity / Codex / Claude) AND the compact index of already collected draft topics + existing cards.
CRITICAL RULES:
- Pay strict attention to paired "ASST ... / USER_REPLY: да / ок / нет / убирай" — short user replies CONFIRM or REJECT the assistant's proposal right above them!
- Preserve media references ([sha:...]) and exact file paths in linked_files / linked_media.
- Normalize obvious speech-to-text typos cleanly into clear literary wording.
- Track evolution: if a newer message supersedes, updates, or explicitly closes an earlier draft topic, update that draft_id instead of creating duplicates!
- Populate related_titles (1-4 titles of interacting/connected topics) and parent_title (if this is a subtopic).
- Do NOT mark a topic completed_archived if unresolved bugs/defects remain!
- Write in the SAME language as the user's messages (Russian if Russian).

Return ONLY strict JSON:
{
  "topics": [
    {
      "draft_id": "existing draft_id (e.g. D1) if updating, OR '' for new",
      "existing_topic_id": "existing DB topic_id if updating an already saved card, else ''",
      "title": "5-11 clear words",
      "kind": "topic | decision | fact | exploration",
      "state": "foreground_active | parked_needs_return | deferred_backlog | active_defect_subtask | completed_archived | superseded_archived",
      "layer2_summary": "2-3 concise sentences capturing what was decided/built and current state",
      "goal": "short goal or ''",
      "canon_facts": ["atomic verified fact <= 300c"],
      "rejected_alternatives": [{"title": "rejected approach", "reason": "why rejected"}],
      "open_defects": ["unresolved bug title if any"],
      "linked_files": ["relative/path.js"],
      "linked_media": ["sha8_or_filename"],
      "parent_title": "optional parent topic title or ''",
      "related_titles": ["up to 4 related topic titles"]
    }
  ]
}`;

const SYNC_REDUCE_SYSTEM = `You are consolidating a Project Memory draft built across multiple chronological batches and IDEs.
Merge duplicate topics that describe the same feature/bug across AntiGravity, Codex, and Claude.
Mark truly outdated/replaced decisions as "superseded_archived" or "completed_archived" ONLY if no open_defects remain.
Preserve pinned rules and ensure every topic connects via parent_title / related_titles where genuinely linked.
Return ONLY strict JSON:
{
  "topics": [
    {
      "draft_id": "D1",
      "existing_topic_id": "preserve if matched",
      "title": "5-11 clear words",
      "kind": "topic | decision | fact | exploration",
      "state": "foreground_active | parked_needs_return | deferred_backlog | active_defect_subtask | completed_archived | superseded_archived",
      "layer2_summary": "2-3 crisp sentences",
      "goal": "short goal",
      "canon_facts": ["atomic facts"],
      "rejected_alternatives": [{"title": "...", "reason": "..."}],
      "open_defects": ["unresolved bugs only"],
      "linked_files": ["clean relative paths"],
      "linked_media": ["filenames or sha"],
      "parent_title": "",
      "related_titles": ["related topic titles"]
    }
  ]
}`;

const draftSignature = text => String(text).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

function mergeDraftTopic(drafts, raw, sourceChats, chunkIdx, sourceUids = []) {
  if (!raw || typeof raw !== 'object') return;
  const title = redactText(String(raw.title || '').replace(/\s+/g, ' ').trim());
  if (!title || title.length < 3) return;
  const reqId = String(raw.draft_id || '').trim();
  const titleSig = draftSignature(title);
  const target = (reqId && drafts.find((d) => d.id === reqId))
    || drafts.find((d) => draftSignature(d.title) === titleSig);

  const facts = [...(target?.canonFacts || [])];
  const seen = new Set(facts.map(draftSignature));
  for (const f of Array.isArray(raw.canon_facts) ? raw.canon_facts : []) {
    const text = redactText(String(typeof f === 'string' ? f : (f?.text || '')).trim());
    const key = draftSignature(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    facts.push(text);
  }
  const openDefects = (Array.isArray(raw.open_defects) ? raw.open_defects : [])
    .map((d) => redactText(String(typeof d === 'string' ? d : (d?.title || '')).trim()))
    .filter(Boolean);
  const rejected = (Array.isArray(raw.rejected_alternatives) ? raw.rejected_alternatives : [])
    .map((r) => (typeof r === 'string' ? { title: r.trim(), reason: '' } : { title: String(r?.title || '').trim(), reason: String(r?.reason || '').trim() }))
    .filter((r) => r.title);
  const files = normalizeLinkedFiles([], Array.isArray(raw.linked_files) ? raw.linked_files : [], Infinity);
  const media = [...new Set((Array.isArray(raw.linked_media) ? raw.linked_media : []).map((x) => String(x || '').trim()).filter(Boolean))];
  const related = [...new Set((Array.isArray(raw.related_titles) ? raw.related_titles : []).map((x) => String(x || '').trim()).filter(Boolean))];
  const validKind = ['topic', 'decision', 'fact', 'exploration'].includes(raw.kind) ? raw.kind : 'topic';
  let validState = ['foreground_active', 'parked_needs_return', 'deferred_backlog', 'active_defect_subtask', 'completed_archived', 'superseded_archived'].includes(raw.state)
    ? raw.state
    : 'foreground_active';
  // Epistemic proof gate inside draft too: never auto-archive if open defects remain!
  if ((validState === 'completed_archived' || validState === 'superseded_archived') && openDefects.length > 0) {
    validState = 'active_defect_subtask';
  }

  if (target) {
    target.title = title;
    target.kind = validKind;
    target.state = validState;
    if (raw.existing_topic_id) target.existingTopicId = String(raw.existing_topic_id).trim();
    if (raw.layer2_summary) target.layer2Summary = redactText(String(raw.layer2_summary).trim());
    if (raw.goal) target.goal = redactText(String(raw.goal).trim());
    target.canonFacts = facts;
    target.openDefects = [...new Set([...target.openDefects, ...openDefects])];
    if (rejected.length) target.rejectedAlternatives = [...target.rejectedAlternatives, ...rejected];
    target.linkedFiles = normalizeLinkedFiles(target.linkedFiles, files, Infinity);
    target.linkedMedia = [...new Set([...target.linkedMedia, ...media])];
    if (raw.parent_title) target.parentTitle = String(raw.parent_title).trim();
    target.relatedTitles = [...new Set([...target.relatedTitles, ...related])];
    target.sourceChats = [...new Set([...target.sourceChats, ...sourceChats])];
    target.sourceUids = [...new Set([...(target.sourceUids || []), ...sourceUids])];
    target.lastChunkIdx = chunkIdx;
    target.group = target.state.endsWith('_archived') ? 'archive' : (target.existingTopicId ? 'update' : 'new');
    return;
  }

  const nextId = `D${drafts.length + 1}`;
  const existingTopicId = String(raw.existing_topic_id || '').trim();
  drafts.push({
    id: nextId,
    existingTopicId,
    title,
    kind: validKind,
    state: validState,
    group: validState.endsWith('_archived') ? 'archive' : (existingTopicId ? 'update' : 'new'),
    layer2Summary: redactText(String(raw.layer2_summary || '').trim()),
    goal: redactText(String(raw.goal || '').trim()),
    canonFacts: facts,
    rejectedAlternatives: rejected,
    openDefects,
    linkedFiles: files,
    linkedMedia: media,
    parentTitle: String(raw.parent_title || '').trim(),
    relatedTitles: related,
    sourceChats: [...new Set(sourceChats)],
    sourceUids: [...new Set(sourceUids)],
    lastChunkIdx: chunkIdx,
    recommendedAction: validState.endsWith('_archived') ? 'archive' : 'keep',
    decisionProbClosed: null,
    decisionProbActive: null,
    uncertain: false,
    decisionNote: '',
  });
}

function defaultSleep(ms) {
  return new Promise((r) => setTimeout(r, Math.max(0, ms)));
}

async function runDecisionHybridVerification(drafts, tailExcerpt, cfg, opts = {}) {
  if (!drafts.length || opts.useDecisionHybrid === false) return false;
  const targets = drafts.slice(0, 28);
  const questions = {};
  for (const d of targets) {
    questions[`closed_${d.id}`] = {
      type: 'noul',
      instructions: `Based on the latest project timeline below, is topic "${d.title}" (${d.layer2Summary.slice(0, 140)}) ALREADY completely finished, resolved, or replaced?`,
    };
  }
  try {
    const res = await callGeminiDecisions(cfg, {
      input: `Latest project history snapshot:\n${String(tailExcerpt || '').slice(-14_000)}`,
      questions,
      minReserveRpd: 20,
      fetchImpl: opts.fetchImpl,
      providersOverride: opts.providersOverride,
    });
    if (!res || !res.ok || !res.answers || typeof res.answers !== 'object') return false;
    for (const d of targets) {
      const ans = res.answers[`closed_${d.id}`];
      if (!ans || typeof ans !== 'object') continue;
      let pFloat = 0.5;
      if (typeof ans.noul === 'number' && Number.isFinite(ans.noul)) pFloat = ans.noul;
      else if (typeof ans.probability === 'number' && Number.isFinite(ans.probability)) pFloat = ans.probability;
      else if (typeof ans.yes_probability === 'number' && Number.isFinite(ans.yes_probability)) pFloat = ans.yes_probability;
      else if (typeof ans.score === 'number' && Number.isFinite(ans.score)) pFloat = ans.score > 1 ? ans.score / 3 : ans.score;
      else if (ans.answer === true || String(ans.answer || '').toLowerCase() === 'yes') pFloat = 0.9;
      else if (ans.answer === false || String(ans.answer || '').toLowerCase() === 'no') pFloat = 0.1;
      const ansConf = extractAnswerConfidence(ans);
      d.decisionProbClosed = Math.max(0, Math.min(100, Math.round(pFloat * 100)));
      d.decisionProbActive = 100 - d.decisionProbClosed;
      if (ansConf !== null) d.decisionConfidence = Math.round(ansConf * 100);
      const llmSaysClosed = d.state.endsWith('_archived');
      if (d.openDefects.length > 0 && llmSaysClosed) {
        d.state = 'active_defect_subtask';
        d.group = d.existingTopicId ? 'update' : 'new';
        d.recommendedAction = 'keep';
      }
      const lowModelConf = ansConf !== null && ansConf < 0.72;
      const inGrayZone = d.decisionProbClosed >= 40 && d.decisionProbClosed <= 72;
      const contradicts = (llmSaysClosed && d.decisionProbClosed < 45) || (!llmSaysClosed && d.decisionProbClosed > 78 && d.openDefects.length === 0);
      d.uncertain = Boolean(lowModelConf || inGrayZone || contradicts);
      if (d.uncertain) {
        d.decisionNote = `Уверенность закрытия: ${d.decisionProbClosed}% — проверьте статус`;
      } else if (d.decisionProbClosed >= 78 && d.openDefects.length === 0) {
        d.decisionNote = `Вероятно завершено (${d.decisionProbClosed}%)`;
      } else {
        d.decisionNote = `Актуально (${d.decisionProbActive}%)`;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function matchesHistoryScope(st, policy) {
  if (!st || st.projectKey !== policy.projectKey || st.scope !== policy.scope) return false;
  if (policy.isChatIsolated) return st.sessionUid === policy.sessionUid;
  return Array.isArray(st.allowedSources) && st.allowedSources.every(src => policy.allowedSources.includes(src));
}

// Common UI boundary. Never accept provider secrets, raw policies, storage
// keys, forcePinned or a destructive rebuild from a bridge payload.
export async function historySyncAction(db, cfg, data = {}, hostSource, onChange) {
  const projectKey = String(data.projectKey || '').trim();
  const sessionUid = String(data.sessionUid || '').trim();
  const op = data.op;
  const fail = error => ({ ok: false, error });
  if (!projectKey || projectKey === 'all' || !db.prepare('SELECT 1 FROM projects WHERE project_key=?').get(projectKey)) {
    return fail('Choose one indexed project.');
  }
  if (!KNOWN_CHRONICLE_SOURCES.includes(hostSource)) return fail('Unknown history source.');
  if (sessionUid && !db.prepare(`SELECT 1 FROM sessions WHERE session_uid=? AND project_key=?
    AND source=? AND coalesce(is_subagent,0)=0`).get(sessionUid, projectKey, hostSource)) {
    return fail('The selected chat does not belong to this project.');
  }
  const policy = resolveChronicleMemoryPolicy(cfg, { projectKey, sessionUid, hostSource });
  if (policy.requestedScope === 'chat' && !policy.hasSession) return fail('Select a chat first.');
  policy.allowedSources = policy.allowedSources.filter(src => !isSourceDisabledForProject(cfg, projectKey, src)
    && (!Array.isArray(cfg.enabledSources) || cfg.enabledSources.includes(src)));
  policy.allSourcesEnabled = policy.allowedSources.length === KNOWN_CHRONICLE_SOURCES.length;
  if (!policy.allowedSources.includes(hostSource)) return fail('This source is disabled.');
  // One isolated queue per private chat. Changing the source policy or making
  // a conversation private must never expose a previously collected draft.
  const assignments = cfg.chronicle?.sessionScopes || {};
  const stateKey = JSON.stringify(['history-ui', projectKey, policy.scope, policy.isChatIsolated
    ? sessionUid : [[...policy.allowedSources].sort(), db.prepare(
      'SELECT session_uid FROM sessions WHERE project_key=? ORDER BY session_uid'
    ).all(projectKey).filter(r => Object.hasOwn(assignments, r.session_uid))
      .map(r => [r.session_uid, assignments[r.session_uid]]),
      cfg.chronicle?.defaultScope, cfg.chronicle?.projectPolicies?.[projectKey]?.defaultScope]]);
  const st = loadHistorySyncState(stateKey);
  if (st && !matchesHistoryScope(st, policy)) return fail('The history scope has changed.');
  const opts = {
    projectKey, sessionUid, hostSource, policy, stateKey, mode: 'merge',
    period: data.resume ? st?.period : data.period, lang: data.lang,
    maxSessions: data.resume ? st?.maxSessions : (Number(data.maxSessions || 0) || 0),
    onChange, useDecisionHybrid: data.useDecisionHybrid === true,
    enrichMedia: data.enrichMedia === true,
  };
  if (op === 'scan') return scanProjectHistoryForSync(db, cfg, opts);
  if (op === 'status') return { ok: true, state: summarizeStateForUi(st) };
  if (op !== 'start' || data.resume) {
    if (!st || !st.jobId || st.jobId !== data.jobId) return fail('Refresh the history draft first.');
  }
  if (op === 'cancel' || op === 'pause') {
    const result = op === 'cancel'
      ? { ...cancelProjectHistorySyncJob(stateKey), state: null } : pauseProjectHistorySyncJob(stateKey);
    try { onChange?.(); } catch {}
    return result;
  }
  if (data.mode && data.mode !== 'merge') return fail('Only a reviewed merge is available.');
  if (op === 'start') {
    if (data.resume && st.status !== 'paused') return fail('Only a paused job can be resumed.');
    if (!data.resume && st && st.status !== 'applied') return fail('Review or cancel the existing draft first.');
    const previous = activeRunControllers.get(stateKey);
    if (previous && !previous.paused && !previous.cancelled) return fail('The previous request is still finishing.');
    if (previous) activeRunControllers.delete(stateKey);
    const resolved = resolveConnectionAndModel(cfg, loadProvidersSafe(), opts);
    if (!resolved.providerReady) return fail('Configure a model first.');
    if ((data.model && data.model !== resolved.model) || (data.connectionId != null && data.connectionId !== resolved.connectionId)
        || (data.resume && (resolved.protocol !== st.protocol || resolved.model !== st.model || resolved.connectionId !== st.connectionId))) {
      return fail('The model has changed. Review the scan before starting a new job.');
    }
    return startProjectHistorySyncJob({ ...opts, cfg, db, resume: Boolean(data.resume) });
  }
  if (op !== 'apply' || st.status !== 'review_ready' || st.mode !== 'merge') return fail('No reviewed draft to apply.');
  const decisions = Object.create(null);
  for (const item of st.draftItems) {
    const d = data.decisions?.[item.id];
    if (!d || !['keep', 'archive', 'drop'].includes(d.action)) return fail('Review each topic before applying.');
    decisions[item.id] = { action: d.action, title: d.title, layer2Summary: d.layer2Summary, kind: d.kind };
  }
  db.exec('SAVEPOINT cm_history_review');
  try {
    const result = applyProjectHistorySyncDraft(db, cfg, { ...opts, jobId: st.jobId, decisions });
    if (!result.ok) db.exec('ROLLBACK TO cm_history_review');
    else try { onChange?.(); } catch {}
    return result;
  } catch (error) {
    db.exec('ROLLBACK TO cm_history_review');
    throw error;
  } finally {
    db.exec('RELEASE cm_history_review');
  }
}

export function getProjectHistorySyncStatus(projectKey) {
  const pk = String(projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const st = loadHistorySyncState(pk);
  return { ok: true, state: summarizeStateForUi(st) };
}

export function pauseProjectHistorySyncJob(projectKey) {
  const pk = String(projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const ctrl = activeRunControllers.get(pk);
  if (ctrl) ctrl.paused = true;
  const st = loadHistorySyncState(pk);
  if (st && ['running', 'rate_limit_wait', 'enriching_media', 'reducing', 'verifying'].includes(st.status)) {
    st.status = 'paused';
    st.updatedAt = Date.now();
    saveHistorySyncState(pk, st);
  }
  return { ok: true, paused: true, state: summarizeStateForUi(loadHistorySyncState(pk)) };
}

export function cancelProjectHistorySyncJob(projectKey) {
  const pk = String(projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const ctrl = activeRunControllers.get(pk);
  if (ctrl) ctrl.cancelled = true;
  try {
    const sp = getSyncStatePath(pk);
    if (fs.existsSync(sp)) fs.unlinkSync(sp);
  } catch { return { ok: false, error: 'Could not remove the history draft.' }; }
  return { ok: true, cancelled: true };
}

/**
 * Starts or resumes a checkpointed, AIMD-adaptive Project History Sync job.
 * Runs asynchronously in background by default (`awaitCompletion: false`) so the UI
 * displays a live Progress Bar, ETA, rate-limit countdowns, and Pause/Resume.
 */
export async function startProjectHistorySyncJob(opts = {}) {
  const projectKey = String(opts.projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const stateKey = opts.stateKey || projectKey;
  if (activeRunControllers.has(stateKey)) {
    return { ok: true, alreadyRunning: true, state: summarizeStateForUi(loadHistorySyncState(stateKey)) };
  }

  const cfg = opts.cfg || loadConfig();
  const providers = opts.providersOverride || loadProvidersSafe();
  const resolved = resolveConnectionAndModel(cfg, providers, opts);
  if (resolved.protocol === 'off') {
    return { ok: false, error: 'Сначала подключите модель ИИ в разделе «Модели».' };
  }

  const sleep = typeof opts.sleepImpl === 'function' ? opts.sleepImpl : defaultSleep;
  const externalDb = opts.db || null;
  const dbForScan = externalDb || openDatabase(getPaths().dbPath);
  const syncPolicy = opts.policy || resolveChronicleMemoryPolicy(cfg, {
    projectKey,
    sessionUid: opts.sessionUid || '',
    hostSource: opts.hostSource,
    scope: opts.scope,
    includeExternal: opts.includeExternal,
    externalSources: opts.externalSources,
  });
  let scan;
  let existingCards;
  try {
    scan = scanProjectHistoryForSync(dbForScan, cfg, { ...opts, projectKey, policy: syncPolicy, includeChunks: true, providersOverride: providers });
    const rawExisting = dbForScan.prepare(
      'SELECT topic_id, version, title, kind, state, pinned, last_source, last_session_uid, scope_session_uid, source_anchors_json FROM chronicle_topics WHERE project_key = ? LIMIT 300'
    ).all(projectKey);
    existingCards = filterRowsByChroniclePolicy(rawExisting, syncPolicy, { forWrite: true }).slice(0, 120);
  } finally {
    if (!externalDb) try { dbForScan.close(); } catch {}
  }

  if (!scan.ok) return scan;
  if (!scan.chunks || scan.chunks.length === 0) {
    return { ok: false, error: 'Для этого проекта пока нет сообщений в выбранном периоде.' };
  }

  const resumeExisting = Boolean(opts.resume);
  const prev = resumeExisting ? loadHistorySyncState(stateKey) : null;
  const canResume = Boolean(
    prev
    && prev.status === 'paused'
    && Array.isArray(prev.pendingQueue)
    && matchesHistoryScope(prev, syncPolicy)
  );

  if (resumeExisting && !canResume) return { ok: false, error: 'No paused queue to resume.' };
  const state = canResume
    ? {
        ...prev,
        status: 'running',
        error: '',
        rateLimitWaitSec: 0,
        updatedAt: Date.now(),
      }
    : {
        jobId: `sync_${crypto.randomBytes(4).toString('hex')}`,
        topicVersions: Object.fromEntries(existingCards.slice(0, 60).map(c => [c.topic_id, c.version])),
        projectKey,
        sessionUid: syncPolicy.isChatIsolated ? syncPolicy.sessionUid : (String(opts.sessionUid || '').trim()),
        hostSource: syncPolicy.hostSource,
        scope: syncPolicy.scope,
        isChatIsolated: syncPolicy.isChatIsolated,
        allowedSources: [...syncPolicy.allowedSources],
        status: 'running',
        period: scan.period,
        maxSessions: Number(opts.maxSessions || 0) || 0,
        mode: opts.mode === 'rebuild' ? 'rebuild' : 'merge',
        protocol: resolved.protocol,
        connectionId: resolved.connectionId,
        model: resolved.model,
        modelLabel: resolved.modelLabel,
        enrichMedia: Boolean(opts.enrichMedia),
        totalChunks: scan.chunks.length,
        completedChunks: 0,
        currentSessionTitle: scan.chunks[0]?.primaryTitle || '',
        currentSource: scan.chunks[0]?.primarySource || '',
        mediaTotalToEnrich: opts.enrichMedia ? Math.min(18, (scan.unindexedVision || []).length) : 0,
        mediaEnriched: 0,
        chunkCharsBudget: scan.budget.chunkChars,
        minDelayMs: scan.budget.minDelayMs,
        rateLimitWaitSec: 0,
        recentDurationsMs: [],
        etaSec: scan.estimatedSeconds,
        hasDecisionHybrid: resolved.hasGeminiKey && opts.useDecisionHybrid !== false,
        decisionVerified: false,
        error: '',
        startedAt: Date.now(),
        updatedAt: Date.now(),
        draftItems: [],
        pendingQueue: scan.chunks.map((c) => ({
          text: c.text,
          primaryTitle: c.primaryTitle,
          primarySource: c.primarySource,
          sessionTitles: c.sessionTitles,
          sessionUids: c.sessionUids,
          dateLabel: c.dateLabel,
        })),
        tailExcerpt: scan.chunks.slice(-2).map((c) => c.text).join('\n\n').slice(-14_000),
      };

  const ctrl = { paused: false, cancelled: false, promise: null };
  // An MCP client and the desktop can be different processes. State files
  // are atomically replaced. Check ownership when an async request returns,
  // so an older response cannot restore a cancelled or resumed queue.
  const revision = () => {
    try {
      const stat = fs.statSync(getSyncStatePath(stateKey), { bigint: true });
      return stat.ino + '/' + stat.mtimeNs;
    } catch { return ''; }
  };
  let owner = '';
  const stale = () => ctrl.paused || ctrl.cancelled || owner !== revision();
  let lastSignal = '';
  const persist = () => {
    if (ctrl.cancelled) return;
    if (ctrl.paused) state.status = 'paused';
    if (!saveHistorySyncState(stateKey, state)) return false;
    owner = revision();
    const signal = [state.status, state.completedChunks, state.totalChunks, state.mediaEnriched].join(':');
    if (signal !== lastSignal) {
      lastSignal = signal;
      try { opts.onChange?.(); } catch {}
    }
    return true;
  };
  if (!persist()) return { ok: false, error: 'Could not save the history draft.' };
  const runCfg = structuredClone(cfg);
  runCfg.chronicle = {
    ...(runCfg.chronicle || {}),
    provider: resolved.protocol,
    activeConnectionId: resolved.connectionId,
    backgroundModel: resolved.model,
    liveModel: resolved.model,
  };

  const existingTocText = existingCards.length
    ? existingCards.slice(0, 60).map((c) => `- [${c.topic_id}] ${c.title} (${c.state}${c.pinned ? ', PINNED' : ''})`).join('\n')
    : '(пусто)';

  const worker = async () => {
    try {
      // Optional vision batch enrichment for important unindexed images/PDFs
      if (!canResume && state.enrichMedia && scan.unindexedVision?.length) {
        const todo = scan.unindexedVision.slice(0, 18);
        state.status = 'enriching_media';
        state.mediaTotalToEnrich = todo.length;
        persist();
        const mDb = externalDb || openDatabase(getPaths().dbPath);
        try {
          for (let i = 0; i < todo.length; i += 6) {
            if (ctrl.paused || ctrl.cancelled) break;
            const grp = todo.slice(i, i + 6);
            const bRes = await describeMediaBatchWithProvider(runCfg, grp, {
              lang: opts.lang || 'ru',
              batchSize: 6,
              fetchImpl: opts.fetchImpl,
              providersOverride: opts.providersOverride,
            });
            if (stale()) return;
            if (bRes && bRes.ok && Array.isArray(bRes.results)) {
              for (const r of bRes.results) {
                registerMedia(mDb, {
                  filePath: r.filePath,
                  l0Summary: r.l0Summary,
                  l1Structure: r.l1Structure,
                  providerUsed: r.providerUsed,
                });
                state.mediaEnriched++;
              }
            }
            state.updatedAt = Date.now();
            persist();
          }
        } finally {
          if (!externalDb) try { mDb.close(); } catch {}
        }
        if (ctrl.cancelled) return;
        if (ctrl.paused) {
          state.status = 'paused';
          persist();
          return;
        }
        state.status = 'running';
        persist();
      }

      // Chronological chunk processing with AIMD split-in-half + Retry-After countdown
      while (state.pendingQueue.length > 0) {
        if (ctrl.cancelled) return;
        if (ctrl.paused) {
          state.status = 'paused';
          state.updatedAt = Date.now();
          persist();
          return;
        }

        const chunk = state.pendingQueue[0];
        state.currentSessionTitle = chunk.primaryTitle || '';
        state.currentSource = chunk.primarySource || '';
        state.rateLimitWaitSec = 0;
        state.status = 'running';
        state.updatedAt = Date.now();
        persist();

        const draftToc = state.draftItems.length
          ? state.draftItems.slice(-45).map((d) => `- [${d.id}${d.existingTopicId ? ` / ${d.existingTopicId}` : ''}] ${d.title} (${d.state})`).join('\n')
          : '(пока пусто)';
        const prompt = [
          `EXISTING SAVED CARDS IN DB:\n${existingTocText}`,
          `COLLECTED DRAFT TOPICS SO FAR:\n${draftToc}`,
          `CHRONOLOGICAL BATCH (${state.completedChunks + 1}/${state.totalChunks} · ${chunk.dateLabel || ''}):\n${chunk.text}`,
        ].join('\n\n---\n\n');

        let succeeded = false;
        let rlRetries = 0;
        const tChunk = Date.now();

        while (!succeeded) {
          if (ctrl.cancelled) return;
          if (ctrl.paused) {
            state.status = 'paused';
            persist();
            return;
          }

          const res = await callJsonLlm(runCfg, SYNC_CHUNK_SYSTEM, prompt, 45_000, {
            task: 'history-sync:chunk',
            allowFallback: !opts.stateKey,
            cascadeKind: 'background',
            model: resolved.model || undefined,
            connectionId: resolved.connectionId || undefined,
            fetchImpl: opts.fetchImpl,
            providersOverride: opts.providersOverride,
          });

          if (stale()) return;
          if (res && res.ok && res.json) {
            const topics = Array.isArray(res.json.topics) ? res.json.topics : [];
            for (const t of topics) {
              mergeDraftTopic(state.draftItems, t, chunk.sessionTitles || [chunk.primaryTitle],
                state.completedChunks, chunk.sessionUids);
            }
            state.pendingQueue.shift();
            state.completedChunks++;
            const dur = Math.max(200, Date.now() - tChunk);
            state.recentDurationsMs.push(dur);
            if (state.recentDurationsMs.length > 5) state.recentDurationsMs.shift();
            const avgMs = state.recentDurationsMs.reduce((a, b) => a + b, 0) / state.recentDurationsMs.length;
            state.etaSec = Math.max(0, Math.round((state.pendingQueue.length * Math.max(avgMs, state.minDelayMs)) / 1000));
            state.updatedAt = Date.now();
            persist();
            succeeded = true;
            break;
          }

          // AIMD 1: Context window overflow -> split chunk in half automatically!
          const isCtx = Boolean(res?.isContextLengthError) || /context.{0,20}(length|limit|window)|too many tokens|413/i.test(String(res?.detail || res?.reason || ''));
          if (isCtx && chunk.text.length > 3600) {
            const mid = Math.floor(chunk.text.length / 2);
            const splitAt = chunk.text.indexOf('\n\n', Math.max(1200, mid - 400));
            const cut = (splitAt > 1000 && splitAt < chunk.text.length - 600) ? splitAt : mid;
            const partA = { ...chunk, text: chunk.text.slice(0, cut).trim() };
            const partB = { ...chunk, text: chunk.text.slice(cut).trim() };
            state.pendingQueue.splice(0, 1, partA, partB);
            state.totalChunks++;
            state.chunkCharsBudget = Math.max(3600, Math.round(state.chunkCharsBudget * 0.6));
            persist();
            succeeded = true; // outer loop immediately processes partA
            break;
          }

          // AIMD 2: Per-minute TPM rate limit -> countdown & retry up to 3 times, then pause safely!
          const isRl = Boolean(res?.isRateLimit) || /429|rate_limit|квот/i.test(String(res?.detail || res?.reason || ''));
          if (isRl && rlRetries < 3) {
            rlRetries++;
            const waitSec = Math.max(5, Math.min(65, Number(res?.retryAfterSec || (12 * rlRetries))));
            state.status = 'rate_limit_wait';
            state.rateLimitWaitSec = waitSec;
            state.minDelayMs = Math.min(30_000, Math.round((state.minDelayMs || 3000) * 1.35));
            state.chunkCharsBudget = Math.max(4500, Math.round(state.chunkCharsBudget * 0.8));
            persist();
            await sleep(typeof opts.sleepImpl === 'function' ? 10 : waitSec * 1000);
            if (stale()) return;
            continue;
          }

          // Transient / fatal error -> PAUSE cleanly preserving all already processed chunks!
          state.status = 'paused';
          state.error = String(res?.detail || res?.reason || 'Ошибка ответа модели — прогресс сохранён, можно продолжить.');
          state.updatedAt = Date.now();
          persist();
          return;
        }

        if (state.pendingQueue.length > 0 && state.minDelayMs > 500 && !ctrl.paused && !ctrl.cancelled) {
          await sleep(typeof opts.sleepImpl === 'function' ? 5 : Math.min(state.minDelayMs, 18_000));
          if (stale()) return;
        }
      }

      if (ctrl.cancelled || ctrl.paused) return;

      // Reduce pass (consolidate cross-IDE duplicates & strengthen graph links when >= 2 chunks)
      if (state.totalChunks > 1 && state.draftItems.length >= 2) {
        state.status = 'reducing';
        state.etaSec = 6;
        state.updatedAt = Date.now();
        persist();
        const reduceInput = JSON.stringify({ topics: state.draftItems.slice(0, 40).map((d) => ({
          draft_id: d.id,
          existing_topic_id: d.existingTopicId,
          title: d.title,
          kind: d.kind,
          state: d.state,
          layer2_summary: d.layer2Summary,
          goal: d.goal,
          canon_facts: d.canonFacts.slice(0, 8),
          rejected_alternatives: d.rejectedAlternatives.slice(0, 4),
          open_defects: d.openDefects,
          linked_files: d.linkedFiles.slice(0, 8),
          linked_media: d.linkedMedia.slice(0, 6),
          parent_title: d.parentTitle,
          related_titles: d.relatedTitles,
        })) });
        const rRes = await callJsonLlm(runCfg, SYNC_REDUCE_SYSTEM, reduceInput, 45_000, {
          task: 'history-sync:reduce',
          allowFallback: !opts.stateKey,
          cascadeKind: 'text',
          model: resolved.model || undefined,
          connectionId: resolved.connectionId || undefined,
          fetchImpl: opts.fetchImpl,
          providersOverride: opts.providersOverride,
        });
        if (stale()) return;
        if (rRes && rRes.ok && Array.isArray(rRes.json?.topics) && rRes.json.topics.length > 0) {
          const prevById = new Map(state.draftItems.map((d) => [d.id, d]));
          // The reduce prompt is a limited projection. A partial response
          // must never replace the complete queue or shorten stored text.
          for (const rt of rRes.json.topics) {
            const old = prevById.get(String(rt.draft_id || ''))
              || state.draftItems.find(d => draftSignature(d.title) === draftSignature(rt.title));
            mergeDraftTopic(state.draftItems, old ? {
              ...rt, draft_id: old.id, title: old.title,
              layer2_summary: old.layer2Summary, goal: old.goal, existing_topic_id: old.existingTopicId,
            } : rt, old?.sourceChats || [], state.completedChunks);
          }
        }
      }

      // Automatic gemini-decision-1 hybrid verification (when Gemini API key is configured!)
      if (state.hasDecisionHybrid && state.draftItems.length > 0) {
        state.status = 'verifying';
        state.etaSec = 2;
        state.updatedAt = Date.now();
        persist();
        state.decisionVerified = await runDecisionHybridVerification(state.draftItems, state.tailExcerpt, runCfg, opts);
      }

      if (stale()) return;
      state.status = 'review_ready';
      state.tailExcerpt = '';
      state.etaSec = 0;
      state.rateLimitWaitSec = 0;
      state.updatedAt = Date.now();
      persist();
    } catch (err) {
      if (stale()) return;
      state.status = 'paused';
      state.error = String(err?.message || err).slice(0, 220);
      state.updatedAt = Date.now();
      persist();
    } finally {
      if (activeRunControllers.get(stateKey) === ctrl) activeRunControllers.delete(stateKey);
    }
  };

  activeRunControllers.set(stateKey, ctrl);
  ctrl.promise = worker();
  if (opts.awaitCompletion) {
    await ctrl.promise;
  }
  return { ok: true, state: summarizeStateForUi(loadHistorySyncState(stateKey) || state) };
}

/**
 * Step 3 of Project History Sync:
 * Commits ONLY human-approved draft items into `chronicle_topics` & wires real `chronicle_links`.
 * Never overwrites `pinned` cards in merge or rebuild mode!
 */
export function applyProjectHistorySyncDraft(db, cfg, opts = {}) {
  const projectKey = String(opts.projectKey || 'global-unassigned').trim() || 'global-unassigned';
  const stateKey = opts.stateKey || projectKey;
  const st = loadHistorySyncState(stateKey);
  if (!st || st.projectKey !== projectKey || st.status !== 'review_ready' || !Array.isArray(st.draftItems)
      || (opts.jobId && opts.jobId !== st.jobId) || (opts.policy && !matchesHistoryScope(st, opts.policy))) {
    return { ok: false, error: 'Черновик сборки не найден — сначала запустите анализ истории.' };
  }
  const mode = (opts.mode || st.mode) === 'rebuild' ? 'rebuild' : 'merge';
  const decisions = (opts.decisions && typeof opts.decisions === 'object') ? opts.decisions : {};

  let created = 0;
  let updated = 0;
  let archived = 0;
  let dropped = 0;
  const savedByTitle = new Map();
  const touchedIds = new Set();

  for (const item of st.draftItems) {
    const dec = decisions[item.id] || {};
    const act = String(dec.action || item.recommendedAction || 'keep').toLowerCase();
    if (act === 'drop') { dropped++; continue; }

    const title = String(dec.title ?? item.title).trim() || item.title;
    const summary = String(dec.layer2Summary ?? item.layer2Summary).trim();
    const kind = ['topic', 'decision', 'fact', 'exploration'].includes(dec.kind) ? dec.kind : item.kind;
    const targetState = act === 'archive'
      ? 'completed_archived'
      : (item.state.endsWith('_archived') ? 'parked_needs_return' : item.state);

    const applyPolicy = opts.policy || resolveChronicleMemoryPolicy(cfg, {
      projectKey,
      sessionUid: st.isChatIsolated ? st.sessionUid : (opts.sessionUid || st.sessionUid || ''),
      hostSource: opts.hostSource || st.hostSource,
      ...(st.isChatIsolated ? { scope: 'chat' } : {}),
      ...(Array.isArray(st.allowedSources) && !st.isChatIsolated
        ? { externalSources: st.allowedSources.filter((s) => s !== (opts.hostSource || st.hostSource || 'agy')) }
        : {}),
    });
    // Protect pinned cards AND enforce scope boundary in BOTH isolated and project modes!
    let targetTopicId = item.existingTopicId || undefined;
    if (targetTopicId) {
      const ex = db.prepare('SELECT topic_id, version, pinned, scope_session_uid, last_source FROM chronicle_topics WHERE project_key=? AND topic_id=?').get(projectKey, targetTopicId);
      if (!ex || !filterRowsByChroniclePolicy([ex], applyPolicy, { forWrite: true }).length
          || (opts.jobId && !Object.hasOwn(st.topicVersions || {}, targetTopicId))) {
        targetTopicId = undefined;
      } else if (opts.jobId && (ex.pinned === 1 || st.topicVersions[targetTopicId] !== ex.version)) {
        return { ok: false, error: 'A target topic changed or is pinned. Exclude that topic and review again.' };
      } else if (ex.pinned === 1) {
        touchedIds.add(ex.topic_id);
        savedByTitle.set(title.toLowerCase(), ex.topic_id);
        continue;
      }
    }

    // A combined prompt is not evidence that each resulting topic came from
    // the open chat. Attach a conversation only when its origin is unambiguous.
    const onlyUid = item.sourceUids?.length === 1 ? item.sourceUids[0] : '';
    const origin = onlyUid && db.prepare(
      'SELECT source FROM sessions WHERE project_key=? AND session_uid=? AND coalesce(is_subagent,0)=0'
    ).get(projectKey, onlyUid);
    const res = saveChronicleCard(db, cfg, {
      action: 'upsert',
      topicId: targetTopicId,
      workspace: projectKey,
      enforceScopeSessionUid: applyPolicy.isChatIsolated ? applyPolicy.sessionUid : '',
      ...(applyPolicy.isChatIsolated ? { scopeSessionUid: applyPolicy.sessionUid, sessionUid: applyPolicy.sessionUid } : {}),
      kind,
      state: targetState,
      epistemicStatus: 'verified',
      title,
      goal: item.goal || '',
      ...(!targetTopicId ? { fullText: summary } : {}),
      layer2Summary: summary,
      canonFacts: item.canonFacts || [],
      rejectedAlternatives: item.rejectedAlternatives || [],
      knownDefects: (item.openDefects || []).map((t) => ({ title: t, status: 'open' })),
      linkedFiles: item.linkedFiles || [],
      linkedMedia: item.linkedMedia || [],
      changeReason: 'Первичная сборка памяти по истории проекта',
      ...(origin && applyPolicy.allowedSources.includes(origin.source)
        ? { source: origin.source, sessionUid: onlyUid, sourceAnchors: [{ sessionUid: onlyUid, source: origin.source }] }
        : { source: targetTopicId ? 'user' : 'sync' }),
      actor: 'user:history-sync',
    });
    if (opts.jobId && !res?.ok) return { ok: false, error: res?.error || 'The history draft could not be saved.' };
    if (res && res.ok && res.card) {
      touchedIds.add(res.card.topicId);
      savedByTitle.set(title.toLowerCase(), res.card.topicId);
      savedByTitle.set(item.title.toLowerCase(), res.card.topicId);
      if (targetTopicId) updated++;
      else created++;
      if (act === 'archive') archived++;
    }
  }

  // Wire hierarchical & lateral graph links between saved draft topics (using real titles!)
  let linked = 0;
  for (const item of st.draftItems) {
    const dec = decisions[item.id] || {};
    if (String(dec.action || item.recommendedAction || 'keep').toLowerCase() === 'drop') continue;
    const fromId = savedByTitle.get(String(dec.title ?? item.title).trim().toLowerCase()) || savedByTitle.get(item.title.toLowerCase());
    if (!fromId) continue;
    if (item.parentTitle) {
      const pid = savedByTitle.get(item.parentTitle.toLowerCase());
      if (pid && pid !== fromId) {
        const lr = upsertChronicleLink(db, fromId, pid, 'subtopic_of');
        if (lr && lr.ok) linked++;
      }
    }
    for (const rt of (item.relatedTitles || [])) {
      const tid = savedByTitle.get(String(rt || '').toLowerCase());
      if (tid && tid !== fromId) {
        const lr = upsertChronicleLink(db, fromId, tid, 'interacts');
        if (lr && lr.ok) linked++;
      }
    }
  }

  // In rebuild mode, archive ONLY untouched unpinned open cards inside the active scope & allowed sources!
  if (mode === 'rebuild') {
    const rebuildPolicy = opts.policy || resolveChronicleMemoryPolicy(cfg, {
      projectKey,
      sessionUid: st.isChatIsolated ? st.sessionUid : (opts.sessionUid || st.sessionUid || ''),
      hostSource: opts.hostSource || st.hostSource,
      ...(st.isChatIsolated ? { scope: 'chat' } : {}),
    });
    const rawOpen = db.prepare(`
      SELECT topic_id, last_source, last_session_uid, scope_session_uid, source_anchors_json
      FROM chronicle_topics
      WHERE project_key = ? AND pinned = 0 AND state NOT IN ('completed_archived', 'superseded_archived', 'rejected_obsolete')
    `).all(projectKey);
    const existingOpen = filterRowsByChroniclePolicy(rawOpen, rebuildPolicy, { forWrite: true });
    for (const r of existingOpen) {
      if (!touchedIds.has(r.topic_id)) {
        saveChronicleCard(db, cfg, {
          action: 'set_state',
          topicId: r.topic_id,
          state: 'completed_archived',
          reason: rebuildPolicy.isChatIsolated ? 'Пересборка памяти изолированного чата' : 'Пересборка памяти проекта',
          actor: 'user:history-sync',
        });
        archived++;
      }
    }
  }

  st.status = 'applied';
  st.appliedAt = Date.now();
  st.appliedSummary = { created, updated, archived, dropped, linked, mode };
  st.pendingQueue = [];
  if (!saveHistorySyncState(stateKey, st)) return { ok: false, error: 'Could not save the history review.' };

  return { ok: true, created, updated, archived, dropped, linked, mode, state: summarizeStateForUi(st) };
}
