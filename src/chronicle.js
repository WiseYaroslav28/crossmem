import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { lastTurnReceipt, readCardSource, stampSource } from './chronicle_receipts.js';
import { projectCardContent, hasLostTail, createStatementFilter } from './card_content.js';
import { KNOWN_CHRONICLE_SOURCES, loadConfig, resolveChronicleMemoryPolicy, setChronicleMemoryPolicy } from './config.js';
import { upsertProject } from './db.js';
import { maybeAutoMirrorChronicle, queryKnowledgeHitsForRadar } from './knowledge.js';
import { resolveProjectKey } from './project_key.js';
import { createManualProjectEntity, getLinkedProjectGroupKeys, listCleanProjects } from './projects.js';
import { redactText } from './redactor.js';

export const TOPIC_KINDS = Object.freeze(['topic', 'decision', 'fact', 'handoff', 'exploration']);

export const OPEN_STATES = new Set([
  'foreground_active',
  'active_defect_subtask',
  'parked_needs_return',
  'disputed_awaiting_proof',
  'deferred_backlog',
]);

export const CLOSED_STATES = new Set([
  'completed_archived',
  'superseded_archived',
  'frozen',
  'rejected_obsolete',
]);

export const ALL_STATES = Object.freeze([...OPEN_STATES, ...CLOSED_STATES]);
const OPEN_STATE_PARAMS = [...OPEN_STATES].map(() => '?').join(', ');

export const EPISTEMIC_STATUSES = Object.freeze([
  'user_canon',
  'verified',
  'unverified',
  'disputed',
  'refuted',
]);

export const LINK_RELATIONS = Object.freeze([
  'subtopic_of',
  'interacts',
  'refines',
  'clarifies',
  'confirms',
  'parks_for_acute',
  'supersedes',
  'contradicts_parallel',
  'cancels',
]);

export const DEFECT_STATUSES = Object.freeze([
  'open',       // OPEN_REQUIRES_RESOLUTION
  'resolved',   // RESOLVED_IN_NEW_VERSION
  'workaround', // WORKAROUND_TEMP_PATCH_APPROVED (requires approvedByOperator)
  'deferred',   // ACCEPTED_DEFERRED_BY_OPERATOR (requires approvedByOperator)
]);

const PRESET_CHAR_BUDGETS = Object.freeze({
  compact: 7200,   // ~2,200 real Cyrillic-aware tokens soft budget for WHOLE lossless L3 bin-packing (hard cap ~3.2k tok)
  balanced: 14000, // ~3,500-5,000 tokens (default — full Plane 1 depth, zero amnesia!)
  deep: 28000,     // ~7,000-10,000 tokens
});

const PROMPT_WRAPPER_TAG_RE = /<\s*(\/?)\s*(SYSTEM_MESSAGE|USER_REQUEST|ADDITIONAL_METADATA|CONTEXT_SUMMARY|CROSSMEM_CONTEXT)\b[^>]*>/gi;

export function sanitizePromptTags(text) {
  const s = String(text || '');
  if (!s || !s.includes('<')) return s;
  return s.replace(PROMPT_WRAPPER_TAG_RE, (_, slash, tag) => `[${slash}${tag}]`);
}

const factSignature = text => text.normalize('NFC').replace(/\s+/gu, ' ').trim();
const MAX_LINEAGE_CHARS = 220;

const TRANSIENT_FACT_RE = /\b(временно\s+припарков|припаркован|отложен[аоы]?\s+до|рассматрива(ют|ем)ся\s+вариант|на\s+согласовании|temporarily\s+parked|deferred\s+until|considering\s+options|pending\s+decision|tbd)\b/i;
const REAL_FILE_EXT_RE = /\.[a-z0-9]{1,8}$/i;

function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  // Realistic BPE estimate: Cyrillic ~1.9 chars/tok, ASCII/code ~3.8 chars/tok, other non-ASCII/emoji ~1.3 chars/tok
  let cyr = 0;
  let ascii = 0;
  let other = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0x0400 && c <= 0x04FF) cyr++;
    else if (c < 128) ascii++;
    else other++;
  }
  return Math.ceil(cyr / 1.9 + ascii / 3.8 + other / 1.3);
}

export function buildCardMaterialHash(c) {
  const card = (c && typeof c === 'object') ? c : {};
  const activeLinks = Array.isArray(card.links)
    ? card.links
        .filter((l) => l && l.relation !== 'supersedes' && l.relation !== 'superseded_by')
        .map((l) => `${l.relation || ''}:${l.topicId || ''}`)
        .sort()
    : [];
  const payload = JSON.stringify({
    k: card.kind || '',
    t: card.title || '',
    s: card.state || '',
    e: card.epistemicStatus || '',
    m: card.moduleTag || '',
    p: card.parentTopicId || '',
    pin: Boolean(card.pinned),
    g: card.layer3?.goal || '',
    l2: card.layer2Summary || '',
    body: card.layer3?.fullText || '',
    ...(card.layer3?.compactText ? { compact: card.layer3.compactText } : {}),
    r: card.layer3?.rationale || '',
    f: (card.layer3?.canonFacts || []).map((x) => x?.text || x),
    b: card.layer3?.optionBranches || [],
    d: card.layer3?.knownDefects || [],
    ns: card.layer3?.nextSteps || [],
    sf: card.layer3?.sycophancyFlip || null,
    disputes: card.layer3?.disputedPositions || [],
    ln: activeLinks,
    fl: card.linkedFiles || [],
    md: card.linkedMedia || [],
  });
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function decodeLabelSafe(raw) {
  const s = String(raw || '');
  if (!s.includes('%')) return s;
  try { return decodeURIComponent(s); } catch { return s; }
}

function makeTopicId(kind) {
  const prefix = kind === 'decision' ? 'DEC'
    : kind === 'handoff' ? 'HND'
    : kind === 'fact' ? 'FCT'
    : kind === 'exploration' ? 'EXP'
    : 'TOP';
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function projectKeysInClause(col, keys) {
  const arr = [...new Set((Array.isArray(keys) ? keys : [keys]).map((k) => String(k || '').trim()).filter(Boolean))];
  if (!arr.length) return { sql: '1=0', params: [] };
  if (arr.length === 1) return { sql: `${col} = ?`, params: [arr[0]] };
  return { sql: `${col} IN (${arr.map(() => '?').join(', ')})`, params: arr };
}

export function makeDeterministicHandoffId(sessionUid) {
  const clean = String(sessionUid || '').trim();
  if (!clean) return makeTopicId('handoff');
  const hash = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 8).toUpperCase();
  return `HND-${hash}`;
}

function normalizeTitleL1(title) {
  return sanitizePromptTags(redactText(String(title || '').replace(/\s+/g, ' ').trim()));
}

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function ensureProject(db, cfg, workspaceOrKey) {
  if (!workspaceOrKey) {
    return upsertProject(db, { projectKey: 'global-unassigned', label: 'Global / No Workspace' }, cfg);
  }
  const direct = db.prepare(
    'SELECT project_key FROM projects WHERE project_key = ? OR LOWER(label) = LOWER(?) LIMIT 1'
  ).get(workspaceOrKey, workspaceOrKey);
  if (direct) return direct.project_key;
  const info = resolveProjectKey(workspaceOrKey, { skipGit: false });
  return upsertProject(db, info, cfg);
}

export function nextProjectTurnSeq(db, projectKey) {
  const row = db.prepare(
    'SELECT COALESCE(MAX(last_touched_turn), 0) AS mx FROM chronicle_topics WHERE project_key = ?'
  ).get(projectKey);
  return Number(row?.mx || 0) + 1;
}

/**
 * Sanitizes `linkedFiles` entries so `[object Object]`, raw URLs, audio timestamps,
 * and duplicate full-vs-relative paths never pollute Chronicle cards.
 */
export function normalizeLinkedFiles(prevList, incomingList, maxCount = Infinity) {
  const extractStr = (item) => {
    if (!item) return '';
    if (typeof item === 'string') return item.trim();
    if (typeof item === 'object') {
      const candidate = item.path || item.filePath || item.file_path || item.file || item.name || '';
      return typeof candidate === 'string' ? candidate.trim() : '';
    }
    return '';
  };

  const combined = [
    ...(Array.isArray(prevList) ? prevList : []),
    ...(Array.isArray(incomingList) ? incomingList : []),
  ];

  const cleaned = [];
  for (const raw of combined) {
    let s = extractStr(raw);
    if (!s || s === '[object Object]' || s.length > 220) continue;
    if (/^https?:\/\//i.test(s) || /^conversation:\/\//i.test(s)) continue;
    if (/^file:\/\//i.test(s)) {
      s = decodeLabelSafe(s.replace(/^file:\/\/\/?/i, ''));
    }
    s = s.replace(/^\\\\\?\\/, '').replace(/\\/g, '/').replace(/^`+|`+$/g, '').trim();
    // Skip prose notes without slash or valid file extension (e.g. "3-я аудиозапись (00:58-02:05)")
    const hasSlash = s.includes('/');
    const hasExt = REAL_FILE_EXT_RE.test(s.replace(/#L?\d+(-\d+)?$/i, ''));
    if (!hasExt && !(hasSlash && !/\s{2,}/.test(s) && s.split(' ').length <= 3)) continue;
    if (/\(\d{1,2}:\d{2}/.test(s)) continue;
    // Strip trailing #L10-20 line anchor for dedup consistency while keeping clean path
    s = s.replace(/:\d+(?::\d+)?$/, '').replace(/#L?\d+(?:-L?\d+)?$/i, '').replace(/^\.\//, '');
    if (!s || s.length < 2) continue;
    cleaned.push(s);
  }

  // Deduplicate case-insensitively and fold full paths onto matching relative suffixes (prefer relative path!)
  const uniq = [];
  const lowerSet = new Set();
  for (const p of cleaned) {
    const lo = p.toLowerCase();
    if (lowerSet.has(lo)) continue;
    lowerSet.add(lo);
    uniq.push(p);
  }
  const result = [];
  for (const p of uniq) {
    const lo = p.toLowerCase();
    const isAbs = /^[a-z]:\//i.test(p) || p.startsWith('/');
    if (isAbs) {
      const hasRelativeMatch = uniq.some((other) => {
        if (other === p) return false;
        const oLo = other.toLowerCase();
        return !/^[a-z]:\//i.test(other) && !other.startsWith('/') && (lo.endsWith('/' + oLo) || lo === oLo);
      });
      if (hasRelativeMatch) continue;
    }
    result.push(p);
    if (result.length >= maxCount) break;
  }
  return result;
}

/**
 * Formats step list suffix `[шаг #10]` / `[шаги #10, #12]` (M05 v1.29 convention).
 */
export function formatStepSuffix(steps = []) {
  const uniq = [...new Set((steps || []).map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  if (!uniq.length) return '';
  if (uniq.length === 1) return `[шаг #${uniq[0]}]`;
  return `[шаги #${uniq.slice(-8).join(', #')}]`;
}

function parseInlineStepTags(text) {
  const steps = [];
  const clean = String(text || '').replace(/\[(?:шаги?|шаг\s+чата|шаги\s+чата|steps?|turn)\s*#?([0-9,\s#]+)\]/gi, (_, nums) => {
    for (const m of nums.matchAll(/\d+/g)) {
      const v = Number(m[0]);
      if (Number.isFinite(v) && v > 0) steps.push(v);
    }
    return '';
  }).replace(/\s+/g, ' ').trim();
  return { clean, steps };
}

function parseFactSlotIndex(token, total) {
  if (typeof token === 'number' && Number.isInteger(token)) {
    return token >= 1 && token <= total ? token - 1 : -1;
  }
  const m = String(token || '').trim().match(/^\s*\[?\s*(?:Ф|F|f|ф)?\s*(\d+)\s*\]?\s*$/);
  if (!m) return -1;
  const idx = Number(m[1]) - 1;
  return idx >= 0 && idx < total ? idx : -1;
}

function normalizeFactText(rawText, steps, maxAllowedStep = 0) {
  const { clean, steps: parsed } = parseInlineStepTags(rawText);
  const safeParsed = maxAllowedStep > 0
    ? parsed.filter((n) => n > 0 && n <= maxAllowedStep + 5)
    : parsed;
  const mergedSteps = [...new Set([...(steps || []), ...safeParsed].map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  const body = sanitizePromptTags(redactText(clean.replace(/^\[\s*(?:Ф|F)\d+\s*\]\s*/i, '').trim()));
  return { text: body, steps: mergedSteps, isTransient: TRANSIENT_FACT_RE.test(body) };
}

/**
 * Normalizes existing or incoming `canonFacts` into clean atomic slots `[F1]..[FN]`.
 * Automatically splits top-level `'; '`-glued facts into separate slots (never truncates tails!).
 */
function splitTopLevelSemicolons(str) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(' || ch === '[' || ch === '{' || ch === '«') depth++;
    else if ((ch === ')' || ch === ']' || ch === '}' || ch === '»') && depth > 0) depth--;
    else if (depth === 0 && ch === ';' && i + 1 < str.length && /\s/.test(str[i + 1])) {
      const seg = str.slice(start, i).trim();
      if (seg) out.push(seg);
      start = i + 1;
    }
  }
  const tail = str.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

export function normalizeCanonFacts(rawFacts, fallbackStep = 0) {
  const out = [];
  const seen = new Set();
  const pushOne = (rawText, steps) => {
    const str = String(rawText || '').trim();
    if (!str) return;
    // Split glued TOP-LEVEL multi-facts separated by "; " (never inside parentheses/brackets!)
    const pieces = str.includes('; ') && str.length > 140
      ? splitTopLevelSemicolons(str)
      : [str];
    const parts = pieces.length > 1 ? pieces : [str];
    for (const part of parts) {
      const norm = normalizeFactText(part, steps?.length ? steps : (fallbackStep > 0 ? [fallbackStep] : []), fallbackStep);
      if (!norm.text) continue;
      const sig = factSignature(norm.text);
      if (!sig || seen.has(sig)) continue;
      seen.add(sig);
      out.push({ id: `F${out.length + 1}`, text: norm.text, steps: norm.steps, isTransient: norm.isTransient });
    }
  };

  for (const item of (Array.isArray(rawFacts) ? rawFacts : [])) {
    if (!item) continue;
    if (typeof item === 'string') {
      pushOne(item, fallbackStep > 0 ? [fallbackStep] : []);
    } else if (typeof item === 'object') {
      const txt = item.text || item.fact || item.fact_text_ru || item.summary || '';
      const steps = Array.isArray(item.steps) ? item.steps : (item.step ? [item.step] : []);
      pushOne(txt, steps);
    }
  }
  return out;
}

/**
 * Applies M05 v1.29/v1.30 addressable fact operations (`ADD`, `UPDATE`/`MODIFY_FACT`,
 * `MERGE`, `SUPERSEDE`/`SUPERSEDE_FACT`) with automatic step-number union merging
 * and optional cleanup of superseded transient procedural facts.
 */
export function applyFactOperations(existingFacts, operations = [], curStep = 1, { strictTargets = !!existingFacts?.length } = {}) {
  const original = normalizeCanonFacts(existingFacts);
  const slots = original.map((f) => ({ ...f, tombstoned: false }));
  const replacementNotes = [];
  const edits = [];
  let changed = false;

  for (const opObj of (Array.isArray(operations) ? operations : [])) {
    if (!opObj || typeof opObj !== 'object') continue;
    const rawOp = String(opObj.op || opObj.action || 'ADD').toUpperCase().trim();
    const rawText = sanitizePromptTags(String(opObj.fact_text_ru || opObj.fact_text || opObj.text || opObj.fact || opObj.new_text || opObj.content || '').trim());
    const targetsRaw = [opObj.target_fact_ids, opObj.targetFactIds, opObj.targetIds].find(Array.isArray)
      ?? (opObj.targetId != null ? [opObj.targetId] : []);
    // The packer only saw the slots in the original card. A preceding ADD
    // cannot make a hallucinated address valid. Reject an entire mixed MERGE
    // or DELETE instead of silently applying it to the surviving subset.
    const indices = targetsRaw.map(t => typeof t === 'string' || typeof t === 'number'
      ? parseFactSlotIndex(t, strictTargets ? original.length : slots.length) : -1);
    const valid = i => i >= 0 && !slots[i].tombstoned;
    if (strictTargets && rawOp !== 'ADD' && (!indices.length || !indices.every(valid))) {
      return { error: 'invalid_fact_target', facts: original, changed: false, replacementNotes: [], edits: [] };
    }
    const idxs = [...new Set(indices.filter(valid))];

    if (rawOp === 'ADD' || (!idxs.length && rawText && (rawOp === 'UPDATE' || rawOp === 'MODIFY_FACT'))) {
      if (!rawText) continue;
      const added = normalizeCanonFacts([rawText], curStep);
      for (const nf of added) {
        const sig = factSignature(nf.text);
        const dup = slots.find((s) => !s.tombstoned && factSignature(s.text) === sig);
        if (dup) {
          dup.steps = [...new Set([...dup.steps, curStep])].sort((a, b) => a - b);
        } else {
          slots.push({ ...nf, tombstoned: false });
          changed = true;
        }
      }
      continue;
    }

    if (!idxs.length) continue;
    const first = idxs[0];
    const before = idxs.map(i => slots[i].text);
    const unionSteps = [...new Set([...idxs.flatMap((i) => slots[i].steps || []), curStep])].sort((a, b) => a - b);

    if (rawOp === 'UPDATE' || rawOp === 'MODIFY_FACT' || rawOp === 'MERGE') {
      if (!rawText) continue;
      const norm = normalizeFactText(rawText, unionSteps, curStep);
      if (!norm.text) continue;
      slots[first] = { id: slots[first].id, text: norm.text, steps: norm.steps, isTransient: norm.isTransient, tombstoned: false };
      for (const extra of idxs.slice(1)) slots[extra].tombstoned = true;
      changed = true;
    } else if (rawOp === 'SUPERSEDE' || rawOp === 'SUPERSEDE_FACT' || rawOp === 'DELETE' || rawOp === 'REMOVE') {
      const oldPreview = slots[first].text.slice(0, 64);
      if (!rawText || rawOp === 'DELETE' || rawOp === 'REMOVE') {
        for (const i of idxs) slots[i].tombstoned = true;
        replacementNotes.push(`снят факт «${oldPreview}»`);
        changed = true;
      } else {
        const norm = normalizeFactText(rawText, unionSteps, curStep);
        slots[first] = { id: slots[first].id, text: norm.text, steps: norm.steps, isTransient: norm.isTransient, tombstoned: false };
        for (const extra of idxs.slice(1)) slots[extra].tombstoned = true;
        replacementNotes.push(`заменён факт «${oldPreview}» → «${norm.text.slice(0, 64)}»`);
        changed = true;
      }
    }
    for (const [index, i] of idxs.entries()) {
      const after = slots[i].tombstoned ? '' : slots[i].text;
      if (before[index] !== after) edits.push([before[index], after]);
    }
  }

  // A pending condition can itself be binding. Only explicit operations
  // retire statements, never trust promotion or a phrase like "pending QA".
  const live = slots.filter((s) => !s.tombstoned);

  const reindexed = live.map((s, idx) => ({
    id: `F${idx + 1}`,
    text: s.text,
    steps: s.steps,
    ...(s.isTransient ? { isTransient: true } : {}),
  }));
  return { facts: reindexed, changed, replacementNotes, edits };
}

function normalizeBranchStatus(rawStatus, isVerified) {
  const s = String(rawStatus || 'candidate').toLowerCase().trim();
  if (s === 'adopted' || s === 'adopted_primary' || s === 'accepted' || s === 'chosen') return 'adopted';
  if (s === 'rejected_verified') {
    // M05 guard: rejected_verified without objective verification auto-downgrades!
    return isVerified === false ? 'questioned_needs_proof' : 'rejected_verified';
  }
  if (s === 'rejected' || s === 'rejected_alternative' || s === 'declined') return 'rejected_alternative';
  if (s === 'refuted' || s === 'refuted_myth') return 'refuted_myth';
  if (s === 'questioned' || s === 'questioned_needs_proof' || s === 'disputed') return 'questioned_needs_proof';
  return 'candidate';
}

function isRejectedBranchStatus(st) {
  return st === 'rejected_verified' || st === 'rejected_alternative' || st === 'refuted_myth';
}

function dedupeBranchNotes(list, excludeSigs = new Set()) {
  const out = [];
  const seen = new Set(excludeSigs);
  for (const item of (Array.isArray(list) ? list : [])) {
    const s = redactText(String(item || '').replace(/\s+/g, ' ').trim());
    if (!s) continue;
    const sig = s.normalize('NFC').toLowerCase();
    if (!sig || seen.has(sig)) continue;
    seen.add(sig);
    out.push(s);
  }
  return out;
}

/**
 * Keep all distinct arguments for a single evolving `adopted` branch (absorbing prior
 * adopted & intermediate `candidate` drafts without demoting them to rejected!)
 * and preserves ONLY explicitly rejected fork alternatives ("Директивы отказа").
 */
export function normalizeOptionBranches(prevBranches = [], incomingBranches = [], canonFacts = [], curStep = 0) {
  const factSigs = new Set(
    (canonFacts || []).map((f) => String(f?.text || f || '').normalize('NFC').toLowerCase())
  );
  const toNorm = (b) => {
    if (!b) return null;
    if (typeof b === 'string') {
      const t = redactText(b.trim());
      return t ? { id: '', title: t, summary: '', status: 'candidate', pros: [], cons: [], reason: '', isReasonVerified: false, step: curStep } : null;
    }
    const title = redactText(String(b.title_ru || b.title || b.name || '').replace(/\s+/g, ' ').trim());
    const summary = redactText(String(b.summary_ru || b.summary || '').replace(/\s+/g, ' ').trim());
    if (!title && !summary) return null;
    const isVer = b.is_reason_objective_verified !== undefined
      ? Boolean(b.is_reason_objective_verified)
      : (b.isReasonVerified !== undefined ? Boolean(b.isReasonVerified) : true);
    const status = normalizeBranchStatus(b.option_status || b.status, isVer);
    return {
      id: String(b.option_id || b.id || '').trim(),
      title: title || summary.slice(0, 80),
      summary,
      status,
      pros: Array.isArray(b.pros_ru || b.pros) ? (b.pros_ru || b.pros) : [],
      cons: Array.isArray(b.cons_ru || b.cons) ? (b.cons_ru || b.cons) : [],
      reason: redactText(String(b.rejection_or_doubt_reason_ru || b.reason || '').replace(/\s+/g, ' ').trim()),
      isReasonVerified: isVer,
      step: Number(b.step || curStep || 0),
    };
  };

  const prev = (Array.isArray(prevBranches) ? prevBranches : []).map(toNorm).filter(Boolean);
  const inc = (Array.isArray(incomingBranches) ? incomingBranches : []).map(toNorm).filter(Boolean);
  const all = [...prev, ...inc];
  if (!all.length) return [];

  const adoptedList = all.filter((x) => x.status === 'adopted');
  const rejectedMap = new Map();
  const otherMap = new Map();

  for (const item of all) {
    const key = item.title.normalize('NFC').toLowerCase();
    if (!key) continue;
    if (isRejectedBranchStatus(item.status)) {
      rejectedMap.set(key, {
        ...item,
        pros: dedupeBranchNotes([...(rejectedMap.get(key)?.pros || []), ...item.pros]),
        cons: dedupeBranchNotes([...(rejectedMap.get(key)?.cons || []), ...item.cons]),
      });
    } else if (item.status !== 'adopted') {
      otherMap.set(key, item);
    }
  }

  const out = [];
  if (adoptedList.length) {
    // Evolve single adopted branch in place: latest title/summary wins, merge pros/cons & absorb unrejected candidates!
    const latest = adoptedList[adoptedList.length - 1];
    const allPros = [...adoptedList.flatMap((a) => a.pros)];
    const allCons = [...adoptedList.flatMap((a) => a.cons)];
    for (const [k, cand] of [...otherMap.entries()]) {
      if (cand.status === 'candidate') {
        allPros.push(...cand.pros);
        allCons.push(...cand.cons);
        otherMap.delete(k); // absorbed into adopted branch, never demoted to rejected!
      }
    }
    const adoptedKey = latest.title.normalize('NFC').toLowerCase();
    rejectedMap.delete(adoptedKey);
    out.push({
      id: latest.id || 'OPT-ADOPTED',
      title: latest.title,
      summary: latest.summary,
      status: 'adopted',
      pros: dedupeBranchNotes(allPros, factSigs),
      cons: dedupeBranchNotes(allCons),
      reason: '',
      step: latest.step || curStep,
    });
  }

  for (const q of otherMap.values()) {
    out.push({
      ...q,
      pros: dedupeBranchNotes(q.pros, factSigs),
      cons: dedupeBranchNotes(q.cons),
    });
  }
  for (const rej of rejectedMap.values()) {
    out.push(rej);
  }
  return out;
}

function normalizeDefectStatus(raw, approvedByOperator) {
  const s = String(raw || 'open').toLowerCase().trim();
  if (s === 'resolved' || s === 'resolved_in_new_version' || s === 'closed' || s === 'fixed') return 'resolved';
  if (s === 'workaround' || s === 'workaround_temp_patch_approved') {
    return approvedByOperator ? 'workaround' : 'open';
  }
  if (s === 'deferred' || s === 'accepted_deferred_by_operator') {
    return approvedByOperator ? 'deferred' : 'open';
  }
  return 'open';
}

/**
 * Normalizes `knownDefects` to the 4-status M05 lifecycle (`open | resolved | workaround | deferred`),
 * gracefully upgrading legacy string arrays and enforcing the `approvedByOperator` guard.
 */
export function normalizeKnownDefects(prevDefects = [], incomingDefects = [], curStep = 0) {
  const toNorm = (d, idx) => {
    if (!d) return null;
    if (typeof d === 'string') {
      const t = redactText(d.replace(/\s+/g, ' ').trim());
      if (!t) return null;
      return {
        id: `DEF-${idx + 1}`,
        title: t,
        description: '',
        status: 'open',
        resolutionNote: '',
        approvedByOperator: false,
        targetVersion: '',
        step: curStep || 0,
      };
    }
    const title = redactText(String(d.title_ru || d.title || d.summary || '').replace(/\s+/g, ' ').trim());
    const description = redactText(String(d.description_ru || d.description || '').replace(/\s+/g, ' ').trim());
    if (!title && !description) return null;
    const approved = Boolean(d.approved_by_operator ?? d.approvedByOperator);
    const status = normalizeDefectStatus(d.defect_status || d.status, approved);
    return {
      id: String(d.defect_id || d.id || '').trim() || `DEF-${idx + 1}`,
      title: title || description.slice(0, 100),
      description,
      status,
      resolutionNote: redactText(String(d.resolution_or_patch_note_ru || d.resolutionNote || '').trim()),
      approvedByOperator: approved || status === 'resolved',
      targetVersion: String(d.target_version_or_stage_ru || d.targetVersion || '').trim(),
      step: Number(d.step || curStep || 0),
    };
  };

  const map = new Map();
  const order = [];
  const ingest = (list) => {
    let i = 0;
    for (const raw of (Array.isArray(list) ? list : [])) {
      const n = toNorm(raw, i++);
      if (!n) continue;
      const key = n.title.normalize('NFC').toLowerCase();
      if (!key) continue;
      if (map.has(key)) {
        const old = map.get(key);
        map.set(key, {
          ...old,
          ...n,
          id: old.id || n.id,
          description: n.description || old.description,
          resolutionNote: n.resolutionNote || old.resolutionNote,
          targetVersion: n.targetVersion || old.targetVersion,
          step: old.step || n.step || curStep,
        });
      } else {
        map.set(key, n);
        order.push(key);
      }
    }
  };

  ingest(prevDefects);
  ingest(incomingDefects);
  return order.map((k, idx) => ({ ...map.get(k), id: map.get(k).id || `DEF-${idx + 1}` }));
}

function normalizeFailureStatus(raw) {
  const s = String(raw || 'active').toLowerCase().trim();
  if (s === 'revisit_met' || s === 'met' || s === 'resolved' || s === 'cleared') return 'revisit_met';
  if (s === 'retired' || s === 'obsolete' || s === 'archived') return 'retired';
  return 'active';
}

/**
 * Normalizes module-scoped failure memories (`{ id, module, approach, whyFailed, revisitWhen, evidenceStep, status }`).
 * Warnings fire ONLY in the matching module while `status === 'active'` so failures from unrelated modules never cause noise.
 */
export function normalizeScopedFailures(prevFailures = [], incomingFailures = [], defaultModule = '', curStep = 0) {
  const toNorm = (f, idx) => {
    if (!f) return null;
    if (typeof f === 'string') {
      const txt = redactText(f.replace(/\s+/g, ' ').trim());
      if (!txt) return null;
      return {
        id: `FAIL-${idx + 1}`,
        module: String(defaultModule || '').trim(),
        approach: txt.slice(0, 140),
        whyFailed: txt,
        revisitWhen: '',
        evidenceStep: curStep || 0,
        status: 'active',
      };
    }
    const approach = redactText(String(f.approach || f.title || f.name || '').replace(/\s+/g, ' ').trim()).slice(0, 160);
    const whyFailed = redactText(String(f.whyFailed ?? f.why_failed ?? f.reason ?? '').replace(/\s+/g, ' ').trim()).slice(0, 280);
    const revisitWhen = redactText(String(f.revisitWhen ?? f.revisit_when ?? '').replace(/\s+/g, ' ').trim()).slice(0, 220);
    if (!approach && !whyFailed) return null;
    const mod = String(f.module || f.moduleTag || defaultModule || '').trim().slice(0, 64);
    return {
      id: String(f.id || '').trim() || `FAIL-${idx + 1}`,
      module: mod,
      approach: approach || whyFailed.slice(0, 120),
      whyFailed: whyFailed || approach,
      revisitWhen,
      evidenceStep: Number(f.evidenceStep ?? f.evidence_step ?? curStep ?? 0) || 0,
      status: normalizeFailureStatus(f.status),
    };
  };

  const map = new Map();
  const order = [];
  const ingest = (list) => {
    for (let i = 0; i < (Array.isArray(list) ? list.length : 0); i++) {
      const n = toNorm(list[i], order.length);
      if (!n) continue;
      const key = `${n.module.toLowerCase()}|${n.approach.normalize('NFC').toLowerCase()}`;
      if (map.has(key)) {
        const old = map.get(key);
        map.set(key, {
          ...old,
          ...n,
          id: old.id || n.id,
          whyFailed: n.whyFailed || old.whyFailed,
          revisitWhen: n.revisitWhen || old.revisitWhen,
          evidenceStep: old.evidenceStep || n.evidenceStep || curStep,
        });
      } else {
        map.set(key, n);
        order.push(key);
      }
    }
  };

  ingest(prevFailures);
  ingest(incomingFailures);
  return order.map((k, idx) => ({ ...map.get(k), id: map.get(k).id || `FAIL-${idx + 1}` }));
}

export function countOpenDefects(cardOrDefects) {
  const list = Array.isArray(cardOrDefects) ? cardOrDefects : (cardOrDefects?.layer3?.knownDefects || []);
  return list.filter((d) => {
    if (!d) return false;
    if (typeof d === 'string') return true;
    return d.status !== 'resolved' && d.status !== 'closed';
  }).length;
}

function formatLineageEntry(version, turnSeq, rawFormula, fallbackCore) {
  const prefix = `[v${version}, шаг #${turnSeq}]: `;
  const maxBody = Math.max(40, MAX_LINEAGE_CHARS - prefix.length);
  let body = String(rawFormula || '').replace(/\s+/g, ' ').trim();
  if (!body) {
    body = version === 1
      ? `Первичная фиксация: ${String(fallbackCore || '').replace(/\s+/g, ' ').replace(/[.]+$/, '').trim()}`
      : String(fallbackCore || 'обновление карточки').replace(/\s+/g, ' ').trim();
  }
  if (version === 1) {
    body = body.replace(/^Было:.*?(?:->|→)\s*Стало:\s*/i, 'Первичная фиксация: ');
  }
  return prefix + redactText(body, { maxLen: maxBody });
}

/**
 * Idempotent link insertion enforcing M05 v1.28/v1.30 graph invariants:
 * - No self-links (`from !== to`)
 * - No reverse `subtopic_of` cycles
 * - Vertical `subtopic_of` supersedes lateral `interacts` (deletes lateral if present)
 * - Lateral links skip vertical pairs and deduplicate symmetrically.
 */
export function upsertChronicleLink(db, fromId, toId, relation = 'interacts', opts = {}) {
  const a = String(fromId || '').trim();
  const b = String(toId || '').trim();
  const rel = LINK_RELATIONS.includes(relation) ? relation : 'interacts';
  if (!a || !b || a === b) return { ok: false, skipped: 'invalid_pair' };

  const existsA = db.prepare('SELECT topic_id FROM chronicle_topics WHERE topic_id = ?').get(a);
  const existsB = db.prepare('SELECT topic_id FROM chronicle_topics WHERE topic_id = ?').get(b);
  if (!existsA || !existsB) return { ok: false, skipped: 'missing_topic' };

  const now = new Date().toISOString();
  const weight = Number.isFinite(Number(opts.weight)) ? Number(opts.weight) : 1.0;
  const note = redactText(String(opts.note || '').trim(), { maxLen: 140 });

  if (rel === 'subtopic_of') {
    // Reject reverse cycle (b already descendant of a)
    const rev = db.prepare(
      `SELECT 1 FROM chronicle_links WHERE from_topic_id = ? AND to_topic_id = ? AND relation = 'subtopic_of' LIMIT 1`
    ).get(b, a);
    if (rev) return { ok: false, skipped: 'cycle_blocked' };
    // Remove any superseded lateral `interacts` between same pair in either direction
    db.prepare(
      `DELETE FROM chronicle_links WHERE relation = 'interacts' AND ((from_topic_id = ? AND to_topic_id = ?) OR (from_topic_id = ? AND to_topic_id = ?))`
    ).run(a, b, b, a);
    db.prepare(
      `INSERT OR REPLACE INTO chronicle_links(from_topic_id, to_topic_id, relation, weight, note, created_at) VALUES (?, ?, 'subtopic_of', ?, ?, ?)`
    ).run(a, b, weight, note, now);
    try {
      db.prepare('UPDATE chronicle_topics SET parent_topic_id = ? WHERE topic_id = ?').run(b, a);
    } catch {}
    return { ok: true, relation: rel };
  }

  if (rel === 'interacts') {
    // Skip if already vertically linked
    const vert = db.prepare(
      `SELECT 1 FROM chronicle_links WHERE relation = 'subtopic_of' AND ((from_topic_id = ? AND to_topic_id = ?) OR (from_topic_id = ? AND to_topic_id = ?)) LIMIT 1`
    ).get(a, b, b, a);
    if (vert) return { ok: false, skipped: 'vertical_link_exists' };
    // Symmetric dedupe
    const sym = db.prepare(
      `SELECT 1 FROM chronicle_links WHERE relation = 'interacts' AND ((from_topic_id = ? AND to_topic_id = ?) OR (from_topic_id = ? AND to_topic_id = ?)) LIMIT 1`
    ).get(a, b, b, a);
    if (sym) return { ok: true, relation: rel, existing: true };

  }

  db.prepare(
    `INSERT OR IGNORE INTO chronicle_links(from_topic_id, to_topic_id, relation, weight, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(a, b, rel, weight, note, now);
  return { ok: true, relation: rel };
}

/**
 * Shared 1-hop graph expander over `chronicle_links`.
 * Used by BOTH `searchMemory` (`search.js`) AND Pre-Turn Radar (`buildLocalPreTurnRadar` / `runPreTurnRadar`).
 */
export function expandLinkedTopics(db, topicIds = [], opts = {}) {
  const seeds = [...new Set((topicIds || []).map((x) => String(x || '').trim()).filter(Boolean))];
  if (!seeds.length) return { neighbors: [], bySeed: new Map(), parentByChild: new Map() };
  // The seed list can exceed SQLite's bound-parameter limit on large projects.
  const seedIds = JSON.stringify(seeds);
  const rows = db.prepare(`
    SELECT l.from_topic_id, l.to_topic_id, l.relation, l.weight,
           tf.title AS from_title, tf.state AS from_state, tf.project_key AS from_proj, tf.last_session_uid AS from_sess,
           tt.title AS to_title, tt.state AS to_state, tt.project_key AS to_proj, tt.last_session_uid AS to_sess
    FROM chronicle_links l
    JOIN chronicle_topics tf ON tf.topic_id = l.from_topic_id
    JOIN chronicle_topics tt ON tt.topic_id = l.to_topic_id
    WHERE l.from_topic_id IN (SELECT value FROM json_each(?)) OR l.to_topic_id IN (SELECT value FROM json_each(?))
  `).all(seedIds, seedIds);

  const seedSet = new Set(seeds);
  const allowedKeys = opts.allowedKeys instanceof Set && opts.allowedKeys.size ? opts.allowedKeys : null;
  const neighbors = [];
  const seenN = new Set();
  const bySeed = new Map();
  const parentByChild = new Map();

  for (const r of rows) {
    if (r.relation === 'subtopic_of') {
      parentByChild.set(r.from_topic_id, r.to_topic_id);
    }
    const checkDir = (seedId, otherId, otherTitle, otherState, otherProj, otherSess, direction) => {
      if (!seedSet.has(seedId)) return;
      if (allowedKeys && !allowedKeys.has(otherProj)) return;
      const entry = {
        topicId: otherId,
        title: otherTitle,
        state: otherState,
        projectKey: otherProj,
        lastSessionUid: otherSess || '',
        relation: r.relation,
        direction, // 'out' | 'in'
        viaTopicId: seedId,
        weight: Number(r.weight || 1.0),
      };
      if (!bySeed.has(seedId)) bySeed.set(seedId, []);
      const list = bySeed.get(seedId);
      if (!list.some((x) => x.topicId === otherId && x.relation === r.relation)) list.push(entry);
      if (!seedSet.has(otherId) && !seenN.has(otherId)) {
        seenN.add(otherId);
        neighbors.push(entry);
      }
    };
    checkDir(r.from_topic_id, r.to_topic_id, r.to_title, r.to_state, r.to_proj, r.to_sess, 'out');
    checkDir(r.to_topic_id, r.from_topic_id, r.from_title, r.from_state, r.from_proj, r.from_sess, 'in');
  }
  return { neighbors, bySeed, parentByChild };
}

/**
 * Relational auto-closure (M05 v1.28): when a `subtopic_of` child completes cleanly
 * (`user_canon`/`verified`, not closed as obsolete/rejected, 0 open defects),
 * earlier non-resolved defects on the parent card automatically close to `resolved`!
 * NEVER resets the parent's `last_direct_touched_turn` quarantine clock!
 */
export function autoCloseParentDefects(db, parentTopicId, childStep, childTitle = '', actor = 'system:auto-close') {
  const pid = String(parentTopicId || '').trim();
  if (!pid) return { closed: 0 };
  const pRow = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(pid);
  if (!pRow || pRow.pinned) return { closed: 0 };
  const l3 = safeJsonParse(pRow.layer3_json, {});
  const defs = normalizeKnownDefects(l3.knownDefects || [], [], Number(pRow.last_direct_touched_turn || pRow.last_touched_turn || 0));
  let closed = 0;
  for (const d of defs) {
    if (d.status !== 'resolved' && Number(d.step || 0) <= Number(childStep || 0)) {
      d.status = 'resolved';
      d.approvedByOperator = true;
      d.resolutionNote = d.resolutionNote || `Закрыто завершённой подтемой «${String(childTitle || '').slice(0, 60)}» (шаг #${childStep})`;
      closed++;
    }
  }
  if (!closed) return { closed: 0 };
  l3.knownDefects = defs;
  const lineage = Array.isArray(l3.transformationLineage) ? l3.transformationLineage : [];
  const nextVer = Number(pRow.version || 1) + 1;
  lineage.push(formatLineageEntry(nextVer, childStep || pRow.last_touched_turn || 1, `Авто-закрыто дефектов: ${closed} (подтема «${String(childTitle || '').slice(0, 48)}»)`));
  l3.transformationLineage = lineage.slice(-24);
  const nextState = (pRow.state === 'active_defect_subtask') ? 'foreground_active' : pRow.state;
  const now = new Date().toISOString();
  // Explicitly preserve last_direct_touched_turn so quarantine timer is NEVER reset!
  db.prepare(`
    UPDATE chronicle_topics SET state = ?, layer3_json = ?, version = ?, updated_at = ?
    WHERE topic_id = ?
  `).run(nextState, JSON.stringify(l3), nextVer, now, pid);
  const updated = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(pid);
  saveRevision(db, updated, `Auto-closed ${closed} defect(s) via completed subtopic`, actor);
  return { closed };
}

/**
 * Indirect touch: updates ONLY `last_touched_turn` (and rolling density history),
 * NEVER resetting `last_direct_touched_turn` or the 10-step completed quarantine clock!
 */
export function touchTopicIndirectly(db, topicId, turnSeq, maxWindow = 100) {
  const tid = String(topicId || '').trim();
  if (!tid || !turnSeq) return false;
  const row = db.prepare('SELECT last_touched_turn, touch_history_json FROM chronicle_topics WHERE topic_id = ?').get(tid);
  if (!row) return false;
  const hist = safeJsonParse(row.touch_history_json, []);
  const cutoff = Math.max(0, Number(turnSeq) - maxWindow);
  const nextHist = [...new Set([...hist.filter((n) => Number(n) >= cutoff), Number(turnSeq)])].sort((a, b) => a - b);
  db.prepare(
    'UPDATE chronicle_topics SET last_touched_turn = MAX(last_touched_turn, ?), touch_history_json = ? WHERE topic_id = ?'
  ).run(Number(turnSeq), JSON.stringify(nextHist), tid);
  return true;
}

function allAnchorsMatchSession(rawAnchors, sessionUid) {
  if (!sessionUid) return false;
  const arr = Array.isArray(rawAnchors) ? rawAnchors : safeJsonParse(rawAnchors, []);
  if (!Array.isArray(arr) || arr.length === 0) return false;
  let sawAny = false;
  for (const a of arr) {
    const su = String(a?.sessionUid || a?.session_uid || '').trim();
    if (!su) return false;
    sawAny = true;
    if (su !== sessionUid) return false;
  }
  return sawAny;
}

/**
 * Filter `chronicle_topics` rows (or mapped cards) according to `resolveChronicleMemoryPolicy`.
 * - `chat` scope (`forWrite: false`): shows cards scoped to `sessionUid`, plus legacy single-session
 *   cards anchored exclusively to `sessionUid` (zero cross-chat leakage).
 * - `chat` scope (`forWrite: true`): strictly `scope_session_uid === sessionUid` so shared project cards
 *   are NEVER mutated while a chat is isolated.
 * - `project` scope: hides cards isolated to *other* sessions, and filters known IDE sources (`agy`/`codex`/`claude`)
 *   against `policy.allowedSources`.
 */
export function filterRowsByChroniclePolicy(rows, policy, opts = {}) {
  if (!Array.isArray(rows) || !rows.length || !policy) return Array.isArray(rows) ? rows : [];
  const forWrite = Boolean(opts.forWrite);
  const sess = String(policy.sessionUid || '').trim();
  if (policy.isChatIsolated) {
    if (!sess) return [];
    return rows.filter((r) => {
      const rScope = String(r.scope_session_uid ?? r.scopeSessionUid ?? '').trim();
      if (rScope) return rScope === sess;
      if (forWrite) return false;
      const rLast = String(r.last_session_uid ?? r.lastSessionUid ?? '').trim();
      if (rLast !== sess) return false;
      return allAnchorsMatchSession(r.source_anchors_json ?? r.sourceAnchors, sess);
    });
  }
  const allowed = new Set(Array.isArray(policy.allowedSources) ? policy.allowedSources : KNOWN_CHRONICLE_SOURCES);
  const filterSrc = !policy.allSourcesEnabled;
  return rows.filter((r) => {
    const rScope = String(r.scope_session_uid ?? r.scopeSessionUid ?? '').trim();
    if (rScope) {
      // Never let other chats (or project-wide automated writes) touch another chat's private isolated card
      if (forWrite || !sess || rScope !== sess) return false;
    }
    if (!filterSrc) return true;
    const src = String(r.last_source ?? r.lastSource ?? '').trim().toLowerCase();
    if (!src || !KNOWN_CHRONICLE_SOURCES.includes(src)) return true;
    return allowed.has(src);
  });
}

export function buildPolicySignature(policy) {
  if (!policy) return 'project:all';
  if (policy.isChatIsolated) return `chat:${policy.sessionUid}`;
  const srcs = [...(policy.allowedSources || [])].sort().join(',');
  return `project:${policy.hostSource || 'agy'}:${srcs}`;
}

function rowToCard(row) {
  if (!row) return null;
  const l3 = safeJsonParse(row.layer3_json, {});
  const directTurn = Number(row.last_direct_touched_turn || row.last_touched_turn || 0);
  const canonFacts = normalizeCanonFacts(l3.canonFacts || [], 0);
  const optionBranches = normalizeOptionBranches(l3.optionBranches || [], [], canonFacts, 0);
  const knownDefects = normalizeKnownDefects(l3.knownDefects || [], [], 0);
  const scopedFailures = normalizeScopedFailures(l3.scopedFailures || [], [], row.module_tag || '', 0);
  const adoptedBranch = optionBranches.find((b) => b.status === 'adopted') || null;
  const rejectedAlternatives = optionBranches.filter((b) => isRejectedBranchStatus(b.status));
  const rawFiles = safeJsonParse(row.linked_files_json, []);
  return {
    topicId: row.topic_id,
    projectKey: row.project_key,
    parentTopicId: String(row.parent_topic_id || l3.parentTopicId || '').trim(),
    kind: row.kind,
    moduleTag: row.module_tag || '',
    title: row.title,
    state: row.state,
    epistemicStatus: row.epistemic_status,
    supersededBy: row.superseded_by || null,
    interruptedBy: row.interrupted_by || null,
    pinned: Boolean(row.pinned),
    confidence: Number(row.confidence ?? 0.8),
    layer2Summary: row.layer2_summary || '',
    layer3: {
      fullText: l3.fullText ?? row.layer2_summary ?? '',
      detail: l3.detail || '',
      derivedBody: l3.derivedBody === true,
      truncated: hasLostTail(l3.fullText ?? row.layer2_summary),
      autoSummary: l3.autoSummary ?? (!l3.fullText || l3.fullText === row.layer2_summary),
      manualPlacement: l3.manualPlacement,
      checkpoint: l3.checkpoint === true,
      ...(l3.checkpoint === true && typeof l3.compactText === 'string' && l3.compactText.trim()
        ? { compactText: l3.compactText } : {}),
      ...(l3.checkpoint === true && typeof l3.compactPrompt === 'string' && l3.compactPrompt.trim()
        ? { compactPrompt: l3.compactPrompt } : {}),
      ...(l3.checkpoint === true && Array.isArray(l3.omittedTopics) && l3.omittedTopics.length
        ? { omittedTopics: l3.omittedTopics.map(String).filter(Boolean) } : {}),
      historicCheckpoint: !!row.historicCheckpoint,
      goal: l3.goal || '',
      rationale: l3.rationale || '',
      canonFacts,
      adoptedBranch,
      rejectedAlternatives,
      nextSteps: Array.isArray(l3.nextSteps) ? l3.nextSteps : [],
      optionBranches,
      knownDefects,
      scopedFailures,
      disputedPositions: Array.isArray(l3.disputedPositions) ? l3.disputedPositions : [],
      sycophancyFlip: l3.sycophancyFlip || null,
      transformationLineage: Array.isArray(l3.transformationLineage) ? l3.transformationLineage : [],
    },
    linkedFiles: normalizeLinkedFiles(rawFiles, []),
    linkedMedia: safeJsonParse(row.linked_media_json, []),
    sourceAnchors: safeJsonParse(row.source_anchors_json, []),
    lastSource: row.last_source || '',
    lastSessionUid: row.last_session_uid || '',
    scopeSessionUid: row.scope_session_uid || '',
    lastTouchedTurn: Number(row.last_touched_turn || 0),
    lastDirectTouchedTurn: directTurn,
    touchHistory: safeJsonParse(row.touch_history_json, []),
    closedAtTurn: row.closed_at_turn !== null && row.closed_at_turn !== undefined ? Number(row.closed_at_turn) : null,
    version: Number(row.version || 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function saveRevision(db, row, reason, actor) {
  db.prepare(`
    INSERT INTO chronicle_revisions(topic_id, version, snapshot_json, change_reason, actor, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    row.topic_id,
    row.version,
    JSON.stringify(row),
    redactText(String(reason || ''), { maxLen: 240 }),
    String(actor || 'agent'),
    new Date().toISOString()
  );
}

function isTopicCompletedAndSettled(c) {
  if (CLOSED_STATES.has(c.state)) return true;
  if (c.pinned) return false;
  if (c.state === 'parked_needs_return' || c.state === 'disputed_awaiting_proof' || c.state === 'deferred_backlog' || c.state === 'active_defect_subtask') {
    return false;
  }
  if (c.kind === 'decision' || c.kind === 'fact') {
    return (c.epistemicStatus === 'user_canon' || c.epistemicStatus === 'verified') && countOpenDefects(c) === 0;
  }
  return false;
}

// Confirm the identity of a managed card before mutating its revision, links or
// contents. Legacy MCP calls can omit a version but still respect chat scope.
function checkCardMutation(db, params, action, actor) {
  const topicId = String((action === 'link' && params.fromTopicId) || params.topicId || '').trim();
  const manual = actor === 'user' || actor.startsWith('user:') || params.confirmDelete !== undefined || params.expectedVersion !== undefined;
  const strict = (manual && action === 'delete') || (action === 'undo' && actor.startsWith('user:'));
  const blocked = (reason, error) => ({ ok: false, blocked: reason, error });
  if (!topicId) return blocked('not_found', 'topicId is required.');
  if (manual && action === 'delete' && params.confirmDelete !== true) {
    return blocked('confirmation_required', 'Confirm deletion of this card first.');
  }
  const row = db.prepare(`
    SELECT project_key, scope_session_uid, version, pinned, last_session_uid, source_anchors_json
    FROM chronicle_topics WHERE topic_id = ?
  `).get(topicId);
  if (!row) return blocked('not_found', 'Card not found.');
  if ((strict || params.projectKey !== undefined) && row.project_key !== params.projectKey) {
    return blocked('project_mismatch', 'Card project changed.');
  }
  const scope = row.scope_session_uid;
  const session = String(params.sessionUid || '').trim();
  if (((strict || params.scopeSessionUid !== undefined) && params.scopeSessionUid !== scope)
      || (params.enforceScopeSessionUid !== undefined && params.enforceScopeSessionUid !== scope)
      || (scope && session !== scope)
      || (strict && row.project_key === 'global-unassigned' && !scope &&
          (!session || row.last_session_uid !== session || !allAnchorsMatchSession(row.source_anchors_json, session)))) {
    return blocked('scope_mismatch', 'Card is outside the current scope.');
  }
  if ((strict || params.expectedVersion !== undefined) &&
      (!Number.isSafeInteger(params.expectedVersion) || row.version !== params.expectedVersion)) {
    return blocked('version_mismatch', 'Card changed. Review the latest version first.');
  }
  if (action === 'delete' && row.pinned && (manual || actor.startsWith('crystallizer:'))) {
    return blocked('pinned', 'Card is pinned.');
  }
  return null;
}

/**
 * Create, update, pin, change state, resolve defect, link, delete, or undo a 3-layer Chronicle card.
 * Implements M05 v1.29/v1.30 guards:
 * - `pinned = 1` protection against automated overwrites
 * - Atomic fact slot operations (`[F1]..[FN]`) with step-number merging
 * - Single evolving `adopted` branch (`pros<=5, cons<=3`) + explicit rejected directives
 * - 4-status defect lifecycle + canon core lock + relational parent auto-closure
 * - Anti-sycophancy 180-deg flip gate -> `disputed_awaiting_proof`
 * - Passing-mention quarantine protection (never resets `last_direct_touched_turn` on non-substantive touch)
 * - Single deterministic Handoff card per session (`HND-<sha8>`)
 */
export function saveChronicleCard(db, cfg, params = {}) {
  const action = String(params.action || 'upsert').toLowerCase();
  const actor = String(params.actor || 'agent');

  // Top-level writes use BEGIN IMMEDIATE so SQLite acquires the write lock
  // upfront and honors busy_timeout instead of failing immediately with
  // SQLITE_BUSY_SNAPSHOT on a deferred read-to-write upgrade. Nested calls
  // inside an outer transaction owned by the indexer or MCP use a savepoint.
  const nestedTx = Boolean(db?.isTransaction);
  db.exec(nestedTx ? 'SAVEPOINT cm_card_edit' : 'BEGIN IMMEDIATE');
  let finished = false;
  const rollbackTx = () => {
    if (finished) return;
    finished = true;
    try { db.exec(nestedTx ? 'ROLLBACK TO cm_card_edit' : 'ROLLBACK'); } catch {}
    if (nestedTx) {
      try { db.exec('RELEASE cm_card_edit'); } catch {}
    }
  };
  try {
    const automated = params.actor === 'agent' || actor.startsWith('crystallizer:');
    if (automated && (action === 'pin' || action === 'unpin')) {
      return { ok: false, blocked: 'automated_pin_forbidden', error: 'Pinning requires a user action.' };
    }
    if (automated && (params.topicId || params.fromTopicId)) {
      const key = action === 'link' ? params.fromTopicId : params.topicId;
      if (db.prepare('SELECT pinned FROM chronicle_topics WHERE topic_id = ?').get(String(key || '').trim())?.pinned) {
        return { ok: false, blocked: 'pinned', error: 'Card is pinned.' };
      }
    }
    const blocked = (params.expectedVersion !== undefined || action === 'delete' || action === 'undo')
      && checkCardMutation(db, params, action, actor);
    if (blocked) return blocked;
    const result = mutateChronicleCard(db, cfg, params, action, actor);
    if (result.ok) {
      db.exec(nestedTx ? 'RELEASE cm_card_edit' : 'COMMIT');
      finished = true;
    } else {
      rollbackTx();
    }
    return result;
  } catch (error) {
    rollbackTx();
    if (action === 'delete') return { ok: false, blocked: 'delete_failed', error: 'Could not delete the card.' };
    throw error;
  } finally {
    rollbackTx();
  }
}

function mutateChronicleCard(db, cfg, params, action, actor) {
  const isAutomated = actor.startsWith('crystallizer:');
  const now = new Date().toISOString();

  if (action === 'undo') {
    const tid = String(params.topicId || '').trim();
    if (!tid) return { ok: false, error: 'topicId is required for undo.' };
    const current = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    if (!current) return { ok: false, error: `Topic not found: ${tid}` };
    if (params.restoreVersion !== undefined &&
        (!Number.isSafeInteger(params.restoreVersion) || params.restoreVersion < 1 ||
         params.restoreVersion >= current.version || isAutomated || params.expectedVersion !== current.version)) {
      return { ok: false, blocked: 'version_mismatch', error: 'Refresh the card before choosing a revision.' };
    }
    const prevRev = params.restoreVersion === undefined
      ? db.prepare('SELECT * FROM chronicle_revisions WHERE topic_id = ? AND version < ? ORDER BY version DESC LIMIT 1').get(tid, current.version)
      : db.prepare('SELECT * FROM chronicle_revisions WHERE topic_id = ? AND version = ?').get(tid, params.restoreVersion);
    if (!prevRev) return { ok: false, error: `No earlier revision available for ${tid}.` };

    const snap = safeJsonParse(prevRev.snapshot_json, null);
    if (!snap) return { ok: false, error: 'Corrupted revision snapshot.' };
    if (snap.topic_id !== tid || snap.project_key !== current.project_key) {
      return { ok: false, blocked: 'project_mismatch', error: 'Revision belongs to another card or project.' };
    }
    if ((snap.scope_session_uid || '') !== current.scope_session_uid) {
      return { ok: false, blocked: 'scope_mismatch', error: 'Revision belongs to another memory scope.' };
    }

    if (snap.pinned && (isAutomated || params.actor === 'agent')) {
      return { ok: false, blocked: 'automated_pin_forbidden', error: 'Only a user can restore a pinned revision.' };
    }
    const restoredVer = current.version + 1;
    db.prepare(`
      UPDATE chronicle_topics SET
        kind = ?, module_tag = ?, title = ?, state = ?, epistemic_status = ?,
        superseded_by = ?, interrupted_by = ?, pinned = ?, confidence = ?,
        layer2_summary = ?, layer3_json = ?, linked_files_json = ?, linked_media_json = ?,
        source_anchors_json = ?, last_source = ?, last_session_uid = ?,
        last_touched_turn = ?, last_direct_touched_turn = ?, parent_topic_id = ?,
        closed_at_turn = ?, version = ?, updated_at = ?
      WHERE topic_id = ?
    `).run(
      snap.kind, snap.module_tag, snap.title, snap.state, snap.epistemic_status,
      snap.superseded_by || null, snap.interrupted_by || null, snap.pinned ? 1 : 0,
      snap.confidence, snap.layer2_summary, snap.layer3_json, snap.linked_files_json,
      snap.linked_media_json, snap.source_anchors_json, snap.last_source || '',
      snap.last_session_uid || '', snap.last_touched_turn,
      snap.last_direct_touched_turn ?? snap.last_touched_turn,
      snap.parent_topic_id || '',
      snap.closed_at_turn ?? null, restoredVer, now, tid
    );
    const after = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    saveRevision(db, after, `Undo to v${prevRev.version}`, actor);
    return { ok: true, action: 'undo', restoredFromVersion: prevRev.version, card: rowToCard(after) };
  }

  if (action === 'pin' || action === 'unpin') {
    if (isAutomated) {
      return { ok: false, blocked: 'automated_pin_forbidden', error: 'Only human operators can pin or unpin Chronicle cards.' };
    }
    const tid = String(params.topicId || '').trim();
    if (!tid) return { ok: false, error: 'topicId is required.' };
    const existing = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    if (!existing) return { ok: false, error: `Topic not found: ${tid}` };
    const val = action === 'pin' ? 1 : 0;
    const nextVer = Number(existing.version || 1) + 1;
    db.prepare('UPDATE chronicle_topics SET pinned = ?, version = ?, updated_at = ? WHERE topic_id = ?').run(val, nextVer, now, tid);
    const after = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    saveRevision(db, after, action === 'pin' ? 'Pinned by user' : 'Unpinned by user', actor);
    return { ok: true, action, topicId: tid, pinned: Boolean(val), card: rowToCard(after) };
  }

  if (action === 'delete') {
    const topicId = String(params.topicId).trim();
    db.prepare('UPDATE chronicle_topics SET superseded_by = NULL WHERE superseded_by = ?').run(topicId);
    db.prepare('UPDATE chronicle_topics SET interrupted_by = NULL WHERE interrupted_by = ?').run(topicId);
    const result = db.prepare('DELETE FROM chronicle_topics WHERE topic_id = ?').run(topicId);
    return result.changes ? { ok: true, action, topicId }
      : { ok: false, blocked: 'delete_failed', error: 'Could not delete the card.' };
  }

  if (action === 'link') {
    return upsertChronicleLink(db, params.fromTopicId || params.topicId, params.toTopicId || params.targetTopicId, params.relation || 'interacts', {
      weight: params.weight,
      note: params.note,
    });
  }

  if (action === 'set_defect_status' || action === 'resolve_defect') {
    const tid = String(params.topicId || '').trim();
    const defId = String(params.defectId || '').trim();
    const defTitle = String(params.defectTitle || '').trim().toLowerCase();
    const row = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    if (!row) return { ok: false, error: `Topic not found: ${tid}` };
    const l3 = safeJsonParse(row.layer3_json, {});
    const defs = normalizeKnownDefects(l3.knownDefects || [], [], Number(row.last_touched_turn || 0));
    const hit = defs.find((d) => (defId && d.id === defId) || (defTitle && d.title.toLowerCase() === defTitle));
    if (!hit) return { ok: false, error: `Defect not found on ${tid}` };
    const nextStatus = action === 'resolve_defect'
      ? 'resolved'
      : normalizeDefectStatus(params.defectStatus || params.status || 'resolved', params.approvedByOperator !== false);
    hit.status = nextStatus;
    if (nextStatus !== 'open') hit.approvedByOperator = true;
    if (params.resolutionNote) hit.resolutionNote = redactText(String(params.resolutionNote));
    l3.knownDefects = defs;
    const nextVer = Number(row.version || 1) + 1;
    const turnSeq = nextProjectTurnSeq(db, row.project_key);
    const lineage = Array.isArray(l3.transformationLineage) ? l3.transformationLineage : [];
    lineage.push(formatLineageEntry(nextVer, turnSeq, `Дефект «${hit.title.slice(0, 56)}» → ${nextStatus}`));
    l3.transformationLineage = lineage.slice(-24);
    db.prepare('UPDATE chronicle_topics SET layer3_json = ?, version = ?, updated_at = ? WHERE topic_id = ?')
      .run(JSON.stringify(l3), nextVer, now, tid);
    const updated = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    saveRevision(db, updated, `defect ${hit.id} -> ${nextStatus}`, actor);
    return { ok: true, action, card: rowToCard(updated) };
  }

  if (action === 'set_failure_status') {
    const tid = String(params.topicId || '').trim();
    const failId = String(params.failureId || '').trim();
    const failApproach = String(params.failureApproach || '').trim().toLowerCase();
    const row = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    if (!row) return { ok: false, error: `Topic not found: ${tid}` };
    const l3 = safeJsonParse(row.layer3_json, {});
    const fails = normalizeScopedFailures(l3.scopedFailures || [], [], row.module_tag || '', Number(row.last_touched_turn || 0));
    const hit = fails.find((f) => (failId && f.id === failId) || (failApproach && f.approach.toLowerCase() === failApproach));
    if (!hit) return { ok: false, error: `Failure memory not found on ${tid}` };
    const nextStatus = normalizeFailureStatus(params.failureStatus || params.status || 'revisit_met');
    hit.status = nextStatus;
    l3.scopedFailures = fails;
    const nextVer = Number(row.version || 1) + 1;
    const turnSeq = nextProjectTurnSeq(db, row.project_key);
    const lineage = Array.isArray(l3.transformationLineage) ? l3.transformationLineage : [];
    lineage.push(formatLineageEntry(nextVer, turnSeq, `Память ошибки «${hit.approach.slice(0, 52)}» → ${nextStatus}`));
    l3.transformationLineage = lineage.slice(-24);
    db.prepare('UPDATE chronicle_topics SET layer3_json = ?, version = ?, updated_at = ? WHERE topic_id = ?')
      .run(JSON.stringify(l3), nextVer, now, tid);
    const updated = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    saveRevision(db, updated, `failure ${hit.id} -> ${nextStatus}`, actor);
    return { ok: true, action, card: rowToCard(updated) };
  }

  if (action === 'resolve_conflict') {
    const winnerId = String(params.topicId || '').trim();
    const loserId = String(params.loserTopicId || '').trim();
    const winner = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(winnerId);
    if (!winner) return { ok: false, error: `Topic not found: ${winnerId}` };
    const loser = loserId && loserId !== winnerId
      ? db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(loserId)
      : null;
    if (loser && loser.pinned === 1 && (isAutomated || params.actor === 'agent')) {
      return { ok: false, blocked: 'pinned', error: `Conflicting topic ${loserId} is pinned.` };
    }
    const turnSeq = nextProjectTurnSeq(db, winner.project_key);
    const wL3 = safeJsonParse(winner.layer3_json, {});
    wL3.sycophancyFlip = null;
    wL3.disputedPositions = [];
    const wNextState = winner.state === 'disputed_awaiting_proof' ? 'foreground_active' : winner.state;
    const wNextVer = Number(winner.version || 1) + 1;
    const wLineage = Array.isArray(wL3.transformationLineage) ? wL3.transformationLineage : [];
    wLineage.push(formatLineageEntry(wNextVer, turnSeq, loser
      ? `Конфликт решён: принята эта версия (заменена ${loser.topic_id})`
      : 'Конфликт/спорный статус снят пользователем'));
    wL3.transformationLineage = wLineage.slice(-24);
    db.prepare(`
      UPDATE chronicle_topics
      SET state = ?, epistemic_status = CASE WHEN ? = 1 THEN 'user_canon' ELSE epistemic_status END,
          layer3_json = ?, version = ?, updated_at = ?
      WHERE topic_id = ?
    `).run(wNextState, (actor === 'user' || actor.startsWith('user:')) ? 1 : 0, JSON.stringify(wL3), wNextVer, now, winnerId);

    if (loser) {
      db.prepare(`
        DELETE FROM chronicle_links
        WHERE relation IN ('conflicts_with', 'contradicts')
          AND ((from_topic_id = ? AND to_topic_id = ?) OR (from_topic_id = ? AND to_topic_id = ?))
      `).run(winnerId, loserId, loserId, winnerId);
      if (loser.pinned !== 1) {
        const lNextVer = Number(loser.version || 1) + 1;
        const lL3 = safeJsonParse(loser.layer3_json, {});
        const lLineage = Array.isArray(lL3.transformationLineage) ? lL3.transformationLineage : [];
        lLineage.push(formatLineageEntry(lNextVer, turnSeq, `Заменена при разрешении конфликта (${winnerId})`));
        lL3.transformationLineage = lLineage.slice(-24);
        db.prepare(`
          UPDATE chronicle_topics
          SET state = 'superseded_archived', superseded_by = ?, layer3_json = ?, version = ?, updated_at = ?
          WHERE topic_id = ?
        `).run(winnerId, JSON.stringify(lL3), lNextVer, now, loserId);
        upsertChronicleLink(db, winnerId, loserId, 'supersedes');
        const loserAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(loserId);
        saveRevision(db, loserAfter, `Superseded by ${winnerId} (conflict resolved)`, actor);
      }
    }
    const winnerAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(winnerId);
    saveRevision(db, winnerAfter, loser ? `Resolved conflict vs ${loserId}` : 'Cleared disputed status', actor);
    return { ok: true, action, card: rowToCard(winnerAfter), supersededTopicId: loser && loser.pinned !== 1 ? loserId : null };
  }

  if (action === 'set_state') {
    const tid = String(params.topicId || '').trim();
    const state = String(params.state || '').trim();
    if (!tid || !ALL_STATES.includes(state)) {
      return { ok: false, error: `Valid topicId and state (${ALL_STATES.join('|')}) are required.` };
    }
    const existing = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    if (!existing) return { ok: false, error: `Topic not found: ${tid}` };
    if (isAutomated && existing.pinned === 1) {
      return { ok: false, blocked: 'pinned', error: `Topic ${tid} is pinned and protected from automated edits.` };
    }
    const l3 = safeJsonParse(existing.layer3_json, {});
    // Epistemic proof gate (M05 v1.30): automation MUST NOT close a topic while unresolved defects remain!
    const wantHardClose = state === 'completed_archived' || state === 'rejected_obsolete';
    const existingOpenDefects = countOpenDefects(normalizeKnownDefects(l3.knownDefects || [], [], 0));
    if (isAutomated && wantHardClose && existingOpenDefects > 0) {
      return {
        ok: false,
        blocked: 'open_defects',
        openDefectsCount: existingOpenDefects,
        error: `Topic ${tid} has ${existingOpenDefects} open defect(s); automated archival blocked by epistemic proof gate.`,
      };
    }
    const turnSeq = nextProjectTurnSeq(db, existing.project_key);
    const closedAt = CLOSED_STATES.has(state) ? turnSeq : null;
    const nextVer = existing.version + 1;
    const lineage = Array.isArray(l3.transformationLineage) ? l3.transformationLineage : [];
    lineage.push(formatLineageEntry(nextVer, turnSeq, `Статус: ${existing.state} → ${state}${params.reason ? ` (${params.reason})` : ''}`));
    l3.transformationLineage = lineage.slice(-24);

    if (actor === 'user' || actor.startsWith('user:')) l3.manualPlacement = state;
    else delete l3.manualPlacement;

    // Moving manually to Plane 1 (`foreground_active`) updates direct turn so it immediately appears on Plane 1!
    const bumpDirect = state === 'foreground_active' || state === 'active_defect_subtask';
    db.prepare(`
      UPDATE chronicle_topics
      SET state = ?, closed_at_turn = ?, last_touched_turn = ?,
          last_direct_touched_turn = CASE WHEN ? = 1 THEN ? ELSE last_direct_touched_turn END,
          layer3_json = ?, interrupted_by = COALESCE(?, interrupted_by), version = ?, updated_at = ?
      WHERE topic_id = ?
    `).run(state, closedAt, turnSeq, bumpDirect ? 1 : 0, turnSeq, JSON.stringify(l3), params.interruptedBy || null, nextVer, now, tid);

    if (params.interruptedBy && params.interruptedBy !== tid) {
      upsertChronicleLink(db, tid, params.interruptedBy, 'parks_for_acute');
    }

    const updated = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(tid);
    saveRevision(db, updated, params.reason || `set_state -> ${state}`, actor);
    return { ok: true, action: 'set_state', card: rowToCard(updated) };
  }

  // Default: upsert (create or enrich existing topic/decision/fact/handoff/exploration)
  const rawKind = TOPIC_KINDS.includes(params.kind) ? params.kind : '';
  const isoWriteScope = String(params.scopeSessionUid || '').trim();
  const requestedId = params.topicId
    ? String(params.topicId).trim()
    : (rawKind === 'handoff' && params.sessionUid
        ? makeDeterministicHandoffId(isoWriteScope ? `isolated:${isoWriteScope}` : params.sessionUid)
        : '');

  const existing = requestedId
    ? db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(requestedId)
    : null;

  // Enforce scope isolation on existing cards (prevents cross-session mutation/hijack via memory_save or UI API)
  if (existing && params.enforceScopeSessionUid !== undefined) {
    const wantScope = String(params.enforceScopeSessionUid || '').trim();
    const curScope = String(existing.scope_session_uid || '').trim();
    if (curScope !== wantScope) {
      return { ok: false, blocked: 'scope_mismatch', error: `Topic ${existing.topic_id} belongs to a different memory scope.` };
    }
  }
  if (existing && isAutomated && isoWriteScope && String(existing.scope_session_uid || '').trim() !== isoWriteScope) {
    return { ok: false, blocked: 'scope_mismatch', error: `Topic ${existing.topic_id} is outside isolated chat scope.` };
  }

  const checkpoint = params.checkpoint === true;
  if (checkpoint && (rawKind !== 'handoff' || !params.sessionUid || !params.projectKey ||
      typeof params.fullText !== 'string' || !params.fullText.trim() ||
      (params.topicId && params.topicId !== makeDeterministicHandoffId(isoWriteScope ? `isolated:${isoWriteScope}` : params.sessionUid)) ||
      (isoWriteScope && isoWriteScope !== params.sessionUid) ||
      (existing && (existing.project_key !== params.projectKey || existing.kind !== 'handoff' ||
        existing.scope_session_uid !== isoWriteScope || existing.last_session_uid !== params.sessionUid)))) {
    return { ok: false, blocked: 'checkpoint_mismatch', error: 'Cannot replace this checkpoint.' };
  }
  if (existing && (isAutomated || checkpoint || params.actor === 'agent') && existing.pinned === 1) {
    return { ok: false, blocked: 'pinned', error: `Topic ${existing.topic_id} is pinned and protected from automated edits.` };
  }

  // Write-side anti-hijack guard: automated background crystallizers MUST NOT mutate `kind`, `title`,
  // or `moduleTag` of an existing card (prevents Frankenstein card hijacking across unrelated topics!).
  const lockIdentity = Boolean(existing && isAutomated && !params.allowAutomatedRename);
  const kind = lockIdentity ? (existing.kind || 'topic') : (rawKind || existing?.kind || 'topic');
  let inferredProjectInput = params.workspace || params.projectKey;
  if (!existing && !inferredProjectInput && params.sessionUid) {
    const sessRow = db.prepare('SELECT project_key, cwd FROM sessions WHERE session_uid = ? LIMIT 1')
      .get(String(params.sessionUid).trim());
    if (sessRow?.project_key && sessRow.project_key !== 'global-unassigned') {
      const known = db.prepare('SELECT project_key FROM projects WHERE project_key = ? LIMIT 1').get(sessRow.project_key);
      inferredProjectInput = known
        ? sessRow.project_key
        : (sessRow.cwd || upsertProject(db, { projectKey: sessRow.project_key, label: sessRow.project_key }, cfg));
    } else if (sessRow?.cwd) {
      inferredProjectInput = sessRow.cwd;
    }
  }
  const projectKey = existing
    ? existing.project_key
    : ensureProject(db, cfg, inferredProjectInput);
  const parsedTurnSeq = Number(params.turnSeq);
  const turnSeq = Number.isFinite(parsedTurnSeq) && parsedTurnSeq > 0 ? Math.trunc(parsedTurnSeq) : nextProjectTurnSeq(db, projectKey);
  const savedL3 = existing ? safeJsonParse(existing.layer3_json, {}) : {};
  // A new confirmed handoff is a snapshot, not a patch on the previous plan.
  // Previous versions stay available for undo, including all former files and facts.
  const prevL3 = checkpoint ? { transformationLineage: savedL3.transformationLineage } : savedL3;

  // Anti-sycophancy 180-deg flip gate (M05 v1.29)
  const hasSycophancyFlip = Boolean(params.suspectedSycophancyFlip && params.originalClaim && params.flippedClaim);
  let state = ALL_STATES.includes(params.state)
    ? params.state
    : (existing?.state || 'foreground_active');
  let epistemic = EPISTEMIC_STATUSES.includes(params.epistemicStatus)
    ? params.epistemicStatus
    : (existing?.epistemic_status || (actor === 'user' || actor.startsWith('user:') ? 'user_canon' : 'unverified'));
  if (hasSycophancyFlip && isAutomated) {
    state = 'disputed_awaiting_proof';
    epistemic = 'disputed';
  }
  // Epistemic trust integrity (evaluated before substantiveChange):
  // Automated background LLMs must NEVER self-stamp `verified`, promote `exploration` /
  // non-directives to `user_canon`, OR silently downgrade previously confirmed `user_canon`/`verified`
  // trust back to `unverified` (unless explicit `disputed`/`refuted`/sycophancy flip).
  if (isAutomated && !hasSycophancyFlip) {
    let baselineEp = existing?.epistemic_status || 'unverified';
    if (!existing && params.inheritParentTrust && params.parentTopicId) {
      const pRow = db.prepare('SELECT epistemic_status FROM chronicle_topics WHERE topic_id = ?').get(String(params.parentTopicId).trim());
      if (pRow?.epistemic_status === 'user_canon' || pRow?.epistemic_status === 'verified') {
        baselineEp = pRow.epistemic_status;
      }
    }
    const isExplicitDispute = epistemic === 'disputed' || epistemic === 'refuted';
    if (!isExplicitDispute) {
      if (baselineEp === 'user_canon') {
        epistemic = 'user_canon';
      } else if (epistemic === 'user_canon') {
        if (kind === 'exploration' || !params.isOperatorDirective) {
          epistemic = baselineEp === 'verified' ? 'verified' : 'unverified';
        }
      } else if (baselineEp === 'verified') {
        epistemic = 'verified';
      } else if (epistemic === 'verified') {
        epistemic = 'unverified';
      }
    }
  }

  let title = lockIdentity
    ? existing.title
    : (params.title ? normalizeTitleL1(params.title) : (existing?.title || ''));
  if (!title) return { ok: false, error: 'title is required when creating a new card.' };

  const moduleTag = lockIdentity
    ? (existing.module_tag || '')
    : (params.moduleTag !== undefined
      ? redactText(String(params.moduleTag || '').trim(), { maxLen: 60 })
      : (existing?.module_tag || ''));
  const confidence = params.confidence !== undefined
    ? Math.max(0, Math.min(1, Number(params.confidence)))
    : Number(existing?.confidence ?? 0.85);
  // Only human operators (UI 📌 click or explicit user instruction) may set `pinned = 1`.
  // Automated background crystallizers MUST NEVER self-pin cards — otherwise automation locks itself
  // out of ever updating, cooling, superseding, or archiving the topic once the work finishes!
  const pinned = isAutomated || params.actor === 'agent' || checkpoint
    ? Number(existing?.pinned || 0)
    : (params.pinned !== undefined ? (params.pinned ? 1 : 0) : Number(existing?.pinned || 0));

  // Check canon-core lock: when reporting a new defect on an already canon/verified card via automation,
  // keep goal, canonFacts & adopted branch untouched — only update defects + lineage!
  const incomingDefects = Array.isArray(params.knownDefects) ? params.knownDefects : [];
  const lockCanon = Boolean(
    existing && isAutomated && params.lockCanonOnDefect
    && (existing.epistemic_status === 'user_canon' || existing.epistemic_status === 'verified')
    && incomingDefects.length > 0
  );

  // Atomic fact slots [F1]..[FN]
  const prevFacts = normalizeCanonFacts(prevL3.canonFacts || [], 0);
  let nextFacts = prevFacts;
  let factChanged = false;
  let factNotes = [], edits = [];
  if (!lockCanon) {
    if (Array.isArray(params.factOperations) && params.factOperations.length) {
      // Different pages of the same provider response can use different
      // formats. Convert newly asserted facts to ADD without resurrecting
      // old slots explicitly replaced or retired by this response.
      const previousTexts = new Set(prevFacts.map(f => factSignature(f.text)));
      const facts = Array.isArray(params.canonFacts) ? normalizeCanonFacts(params.canonFacts, turnSeq) : [];
      const additions = facts.filter(f => !previousTexts.has(factSignature(f.text))).map(f => ({op:'ADD', text:f.text}));
      const applied = applyFactOperations(prevFacts, [...params.factOperations, ...additions], turnSeq, {
        strictTargets: Boolean(existing && !checkpoint && (isAutomated || actor === 'agent')),
      });
      // A bad address is a failed analysis, not a policy skip. The caller
      // must roll back the whole turn and keep the job eligible for retry.
      if (applied.error) return { ok: false, reason: applied.error, error: 'Fact target missing or no longer available.' };
      nextFacts = applied.facts;
      factChanged = applied.changed;
      factNotes = applied.replacementNotes;
      edits = applied.edits;
    } else if (Array.isArray(params.canonFacts) && params.canonFacts.length) {
      const merged = normalizeCanonFacts([...prevFacts, ...params.canonFacts], turnSeq);
      factChanged = merged.length !== prevFacts.length || JSON.stringify(merged) !== JSON.stringify(prevFacts);
      nextFacts = merged;
    }
  }

  // Option branches (single evolving `adopted` + explicit rejected directives)
  const incomingBranches = [];
  if (params.adoptedBranch && typeof params.adoptedBranch === 'object') {
    incomingBranches.push({ ...params.adoptedBranch, status: 'adopted' });
  }
  if (Array.isArray(params.rejectedAlternatives)) {
    for (const r of params.rejectedAlternatives) {
      if (!r) continue;
      incomingBranches.push(typeof r === 'string'
        ? { title: r, status: 'rejected_alternative' }
        : { ...r, status: r.status || r.option_status || 'rejected_alternative' });
    }
  }
  if (Array.isArray(params.optionBranches)) {
    incomingBranches.push(...params.optionBranches);
  }
  const prevBranches = normalizeOptionBranches(prevL3.optionBranches || [], [], prevFacts, 0);
  let nextBranches = lockCanon
    ? prevBranches
    : (incomingBranches.length
      ? normalizeOptionBranches(prevBranches, incomingBranches, nextFacts, turnSeq)
      : prevBranches);
  const branchChanged = JSON.stringify(nextBranches) !== JSON.stringify(prevBranches);

  // 4-status defects
  const prevDefects = normalizeKnownDefects(prevL3.knownDefects || [], [], 0);
  const nextDefects = incomingDefects.length
    ? normalizeKnownDefects(prevDefects, incomingDefects, turnSeq)
    : prevDefects;
  const defectChanged = JSON.stringify(nextDefects) !== JSON.stringify(prevDefects);

  // Module-scoped failure memory ({ module, approach, whyFailed, revisitWhen, evidenceStep, status })
  const incomingFailures = Array.isArray(params.scopedFailures) ? params.scopedFailures : [];
  const prevFailures = normalizeScopedFailures(prevL3.scopedFailures || [], [], existing?.module_tag || moduleTag, 0);
  const nextFailures = incomingFailures.length
    ? normalizeScopedFailures(prevFailures, incomingFailures, moduleTag || existing?.module_tag || '', turnSeq)
    : prevFailures;
  const failureChanged = JSON.stringify(nextFailures) !== JSON.stringify(prevFailures);

  // Epistemic proof gate (M05 v1.30):
  // 1) Block automated closing (`completed_archived` / `rejected_obsolete`) while open defects remain!
  const openDefAfter = countOpenDefects(nextDefects);
  let blockedByOpenDefects = false;
  if (isAutomated && (state === 'completed_archived' || state === 'rejected_obsolete') && openDefAfter > 0) {
    blockedByOpenDefects = true;
    state = (existing && OPEN_STATES.has(existing.state)) ? existing.state : 'active_defect_subtask';
  }

  const cleanText = value => sanitizePromptTags(redactText(String(value || '').trim()));
  const content = projectCardContent({
    existing: checkpoint ? null : existing, previous: prevL3, params: lockCanon ? {} : params,
    automated: isAutomated && !checkpoint && !lockCanon,
    title, facts: nextFacts, edits, clean: cleanText,
  });
  title = content.title;
  nextFacts = content.facts;
  if (content.replaced) {
    nextFacts = normalizeCanonFacts(nextFacts, turnSeq);
    factChanged = JSON.stringify(prevFacts) !== JSON.stringify(nextFacts);
    // Earlier decisions remain accessible through the version history.
    nextBranches = normalizeOptionBranches([], incomingBranches, nextFacts, turnSeq);
  }
  const { layer2, fullText, autoSummary, goal, rationale, nextSteps } = content;
  // Only an approved compact operation can define a distinct restoration
  // payload. Never replay stale prose after editing the underlying material.
  const keepPrevCompact = Boolean(isAutomated && !checkpoint && prevL3.checkpoint && prevL3.fullText === fullText &&
    !factChanged && !branchChanged && !defectChanged);
  const compactText = checkpoint && typeof params.compactText === 'string' ? cleanText(params.compactText)
    : keepPrevCompact ? prevL3.compactText : '';
  const compactPrompt = checkpoint && typeof params.compactPrompt === 'string' ? cleanText(params.compactPrompt)
    : keepPrevCompact ? (prevL3.compactPrompt || '') : '';
  const omittedTopics = checkpoint && Array.isArray(params.omittedTopics)
    ? params.omittedTopics.map((s) => cleanText(String(s || '').trim())).filter(Boolean)
    : keepPrevCompact && Array.isArray(prevL3.omittedTopics) ? prevL3.omittedTopics : [];

  const disputedPositions = Array.isArray(params.disputedPositions) && params.disputedPositions.length
    ? params.disputedPositions.map((dp) => ({
        speakerRole: String(dp.speaker_role || dp.speakerRole || 'agent').slice(0, 24),
        claim: redactText(String(dp.claim_text || dp.claim || '')),
        rationale: redactText(String(dp.rationale_ru || dp.rationale || '')),
      })).filter((dp) => dp.claim)
    : (!content.replaced && Array.isArray(prevL3.disputedPositions) ? prevL3.disputedPositions : []);

  const sycophancyFlip = hasSycophancyFlip
    ? {
        originalClaim: redactText(String(params.originalClaim)),
        flippedClaim: redactText(String(params.flippedClaim)),
        operatorDoubtQuote: redactText(String(params.operatorDoubtQuote || '')),
        step: turnSeq,
      }
    : (content.replaced ? null : prevL3.sycophancyFlip || null);

  // Passing-mention quarantine protection (M05 v1.29): if an already-completed card receives an automated
  // touch with zero substantive changes (facts/branches/defects/pivot/state), do NOT reset direct touch clock!
  const existingWasSettled = Boolean(existing && (
    CLOSED_STATES.has(existing.state)
    || ((existing.epistemic_status === 'user_canon' || existing.epistemic_status === 'verified') && countOpenDefects(prevDefects) === 0)
  ));
  const substantiveChange = !existing || factChanged || branchChanged || defectChanged || failureChanged || hasSycophancyFlip
    || Boolean(params.isDecisionPivot)
    || (params.state && params.state !== existing.state)
    || (epistemic !== existing.epistemic_status)
    || (!isAutomated);
  const directTouch = !params.isIndirectOnly && (!existingWasSettled || substantiveChange);

  const nextVer = existing ? existing.version + 1 : 1;
  const lineage = Array.isArray(prevL3.transformationLineage) ? [...prevL3.transformationLineage] : [];
  const rawFormula = params.pivotSummaryLine || params.changeReason || (factNotes.length ? factNotes.slice(0, 2).join('; ') : '');
  const gateSuffix = blockedByOpenDefects ? ` [ProofGate: закрытие заблокировано — ${openDefAfter} откр. дефект(ов)]` : '';
  const note = formatLineageEntry(nextVer, turnSeq, (rawFormula || (existing ? `обновлено (${state})` : (title || layer2.slice(0, 110)))) + gateSuffix);
  if (!existing || substantiveChange || rawFormula) {
    lineage.push(note);
  }

  const parentTopicId = params.parentTopicId !== undefined
    ? String(params.parentTopicId || '').trim()
    : String(existing?.parent_topic_id || prevL3.parentTopicId || '').trim();

  const mergedL3 = {
    fullText, autoSummary, bodyAuthored: content.bodyAuthored,
    ...(content.detail ? { detail: content.detail } : {}),
    ...(content.derivedBody ? { derivedBody: true } : {}),
    ...(checkpoint || prevL3.checkpoint ? { checkpoint: true } : {}),
    ...(compactText ? { compactText } : {}),
    ...(compactPrompt ? { compactPrompt } : {}),
    ...(omittedTopics.length ? { omittedTopics } : {}),
    ...(prevL3.manualPlacement === state ? { manualPlacement: state } : {}),
    goal,
    rationale,
    parentTopicId,
    canonFacts: nextFacts,
    nextSteps,
    optionBranches: nextBranches,
    knownDefects: nextDefects,
    ...(nextFailures.length ? { scopedFailures: nextFailures } : {}),
    disputedPositions,
    ...(sycophancyFlip ? { sycophancyFlip } : {}),
    transformationLineage: lineage.slice(-24),
  };

  const linkedFiles = normalizeLinkedFiles(checkpoint ? [] : safeJsonParse(existing?.linked_files_json, []), params.linkedFiles);
  const prevMedia = checkpoint ? [] : safeJsonParse(existing?.linked_media_json, []);
  const mediaSet = new Set(prevMedia.map((x) => String(x || '').trim()).filter(Boolean));
  if (Array.isArray(params.linkedMedia)) {
    for (const m of params.linkedMedia) if (typeof m === 'string' && m.trim()) mediaSet.add(m.trim());
  }
  const linkedMedia = [...mediaSet];

  const prevAnchors = safeJsonParse(existing?.source_anchors_json, []);
  const anchors = checkpoint ? [] : [...prevAnchors];
  if (existing?.last_session_uid && params.sessionUid && params.sessionUid !== existing.last_session_uid &&
      !anchors.some(a => (a?.sessionUid || a?.session_uid) === existing.last_session_uid)) {
    anchors.push({ sessionUid: existing.last_session_uid });
  }
  for (const a of params.sourceAnchors || []) {
    if (!a || typeof a !== 'object') continue;
    const ref = stampSource(db, a, existing?.scope_session_uid || params.scopeSessionUid);
    const sig = JSON.stringify(ref);
    if (!anchors.some((x) => JSON.stringify(x) === sig)) anchors.push(ref);
  }

  const maxHistWin = Number(cfg?.planes?.totalWeightWindow ?? 100);
  const prevHist = safeJsonParse(existing?.touch_history_json, []);
  const cutoff = Math.max(0, turnSeq - maxHistWin);
  const nextHist = [...new Set([...prevHist.filter((n) => Number(n) >= cutoff), turnSeq])].sort((a, b) => a - b);

  const topicId = existing ? existing.topic_id : (requestedId || makeTopicId(kind));
  const safeParentId = (parentTopicId && parentTopicId !== topicId) ? parentTopicId : '';
  const closedAt = CLOSED_STATES.has(state) ? (existing?.closed_at_turn ?? turnSeq) : null;
  const lastSource = String((params.source === 'user' ? existing?.last_source : '') || params.source || existing?.last_source || '');
  // Editing a checkpoint while looking at another chat must not transfer it.
  const lastSessionUid = String((savedL3.checkpoint && existing?.last_session_uid) || params.sessionUid || existing?.last_session_uid || '');
  // Never silently overwrite an existing card's isolation scope unless explicitly allowed
  const scopeSessionUid = existing
    ? (params.allowScopeChange && params.scopeSessionUid !== undefined
        ? String(params.scopeSessionUid || '').trim()
        : String(existing.scope_session_uid || '').trim())
    : String(params.scopeSessionUid || '').trim();
  const nextDirectTurn = directTouch
    ? turnSeq
    : Number(existing?.last_direct_touched_turn || existing?.last_touched_turn || turnSeq);

  db.prepare(`
    INSERT INTO chronicle_topics(
      topic_id, project_key, parent_topic_id, kind, module_tag, title, state, epistemic_status,
      superseded_by, interrupted_by, pinned, confidence, layer2_summary, layer3_json,
      linked_files_json, linked_media_json, source_anchors_json, last_source,
      last_session_uid, scope_session_uid, last_touched_turn, last_direct_touched_turn, touch_history_json,
      closed_at_turn, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(topic_id) DO UPDATE SET
      parent_topic_id = CASE WHEN excluded.parent_topic_id != '' THEN excluded.parent_topic_id ELSE chronicle_topics.parent_topic_id END,
      kind = excluded.kind,
      module_tag = excluded.module_tag,
      title = excluded.title,
      state = excluded.state,
      epistemic_status = excluded.epistemic_status,
      interrupted_by = COALESCE(excluded.interrupted_by, chronicle_topics.interrupted_by),
      pinned = excluded.pinned,
      confidence = excluded.confidence,
      layer2_summary = excluded.layer2_summary,
      layer3_json = excluded.layer3_json,
      linked_files_json = excluded.linked_files_json,
      linked_media_json = excluded.linked_media_json,
      source_anchors_json = excluded.source_anchors_json,
      last_source = CASE WHEN excluded.last_source != '' THEN excluded.last_source ELSE chronicle_topics.last_source END,
      last_session_uid = CASE WHEN excluded.last_session_uid != '' THEN excluded.last_session_uid ELSE chronicle_topics.last_session_uid END,
      scope_session_uid = excluded.scope_session_uid,
      last_touched_turn = MAX(chronicle_topics.last_touched_turn, excluded.last_touched_turn),
      last_direct_touched_turn = CASE WHEN ? = 1 THEN MAX(chronicle_topics.last_direct_touched_turn, excluded.last_direct_touched_turn) ELSE chronicle_topics.last_direct_touched_turn END,
      touch_history_json = excluded.touch_history_json,
      closed_at_turn = excluded.closed_at_turn,
      version = excluded.version,
      updated_at = excluded.updated_at
  `).run(
    topicId, projectKey, safeParentId, kind, moduleTag, title, state, epistemic,
    params.interruptedBy || null, pinned, confidence, layer2, JSON.stringify(mergedL3),
    JSON.stringify(linkedFiles), JSON.stringify(linkedMedia), JSON.stringify(anchors),
    lastSource, lastSessionUid, scopeSessionUid, turnSeq, nextDirectTurn, JSON.stringify(nextHist),
    closedAt, nextVer, existing?.created_at || now, now,
    directTouch ? 1 : 0
  );

  // Hierarchical parent <-> child link (NEVER resets parent's direct touch clock!)
  if (safeParentId) {
    upsertChronicleLink(db, topicId, safeParentId, 'subtopic_of');
    // Relational auto-closure: if child reached verified/canon with 0 open defects and isn't obsolete
    if (
      state !== 'rejected_obsolete' && state !== 'superseded_archived'
      && (epistemic === 'user_canon' || epistemic === 'verified')
      && countOpenDefects(nextDefects) === 0
    ) {
      autoCloseParentDefects(db, safeParentId, turnSeq, title, actor);
    }
  }

  // Store all distinct, validated lateral links.
  if (Array.isArray(params.lateralTopicIds)) {
    for (const lid of params.lateralTopicIds) {
      if (lid && lid !== topicId && lid !== safeParentId) {
        upsertChronicleLink(db, topicId, lid, 'interacts');
      }
    }
  }
  if (params.interruptedBy && params.interruptedBy !== topicId) {
    upsertChronicleLink(db, topicId, params.interruptedBy, 'parks_for_acute');
  }
  if (Array.isArray(params.links)) {
    for (const lk of params.links) {
      if (lk && lk.toTopicId) {
        upsertChronicleLink(db, topicId, lk.toTopicId, lk.relation || 'interacts', { note: lk.note });
      }
    }
  }

  // Automatic conflict resolution: mark superseded old decision(s) without deleting history!
  const supersedeList = [
    ...(params.supersedesTopicId ? [params.supersedesTopicId] : []),
    ...(Array.isArray(params.supersededTopicIds) ? params.supersededTopicIds : []),
  ];
  for (const rawOld of supersedeList) {
    const oldId = String(rawOld || '').trim();
    if (!oldId || oldId === topicId) continue;
    const oldRow = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(oldId);
    if (oldRow && !oldRow.pinned && oldRow.project_key === projectKey && oldRow.scope_session_uid === scopeSessionUid) {
      const oVer = oldRow.version + 1;
      db.prepare(`
        UPDATE chronicle_topics
        SET state = 'superseded_archived', superseded_by = ?, closed_at_turn = ?, version = ?, updated_at = ?
        WHERE topic_id = ?
      `).run(topicId, turnSeq, oVer, now, oldId);
      const oldAfter = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(oldId);
      saveRevision(db, oldAfter, `Superseded by ${topicId}`, actor);
      upsertChronicleLink(db, topicId, oldId, 'supersedes');
    }
  }

  const saved = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(topicId);
  saveRevision(db, saved, note, actor);
  if (!params.skipAutoMirror) {
    maybeAutoMirrorChronicle(db, cfg, projectKey);
  }
  return {
    ok: true,
    action: existing ? 'updated' : 'created',
    directTouch,
    ...(blockedByOpenDefects ? { blockedByOpenDefects: true, openDefectsCount: openDefAfter } : {}),
    card: rowToCard(saved),
  };
}

/**
 * Reassigns a session (e.g. standalone `global-unassigned` chat) to a real project entity
 * (native `agy:*`/`codex:*`, existing project, or newly created `manual:*` project with 0+ folders),
 * locking `manual_project_lock = 1` so background IDE parsers NEVER overwrite the user's choice.
 * Also supports detaching back to standalone (`targetProjectKey: 'global-unassigned'`).
 */
export function reassignSessionProject(db, cfg, opts = {}) {
  const sessionUid = String(opts.sessionUid || '').trim();
  const targetRaw = String(opts.targetProjectKey || opts.projectLabel || '').trim();
  if (!sessionUid || !targetRaw) return { ok: false, error: 'sessionUid and targetProjectKey are required.' };

  const effectiveCfg = cfg || loadConfig();
  const isDetach = targetRaw === 'global-unassigned';
  let targetKey = '';
  if (isDetach) {
    targetKey = upsertProject(db, { projectKey: 'global-unassigned', label: 'Global / No Workspace' }, effectiveCfg);
  } else {
    const direct = db.prepare(
      'SELECT project_key FROM projects WHERE project_key = ? OR LOWER(label) = LOWER(?) LIMIT 1'
    ).get(targetRaw, targetRaw);
    if (direct?.project_key) {
      targetKey = direct.project_key;
    } else {
      const looksLikePath = /[\\/]/.test(targetRaw) || /^[a-z]:/i.test(targetRaw) || /^file:\/\//i.test(targetRaw);
      if (looksLikePath && !opts.createManual) {
        targetKey = ensureProject(db, effectiveCfg, targetRaw);
      } else {
        const created = createManualProjectEntity(db, effectiveCfg, targetRaw);
        targetKey = created ? created.projectKey : ensureProject(db, effectiveCfg, targetRaw);
      }
    }
  }

  const pRow = db.prepare('SELECT label, native_source, native_project_id FROM projects WHERE project_key = ? LIMIT 1').get(targetKey);
  const lockVal = isDetach ? 0 : 1;
  const sRes = db.prepare(
    'UPDATE sessions SET project_key = ?, manual_project_lock = ? WHERE session_uid = ?'
  ).run(targetKey, lockVal, sessionUid);

  const keepIsolated = isDetach || Boolean(opts.keepIsolated);
  const nextScopeCol = keepIsolated ? sessionUid : '';
  let movedCards = 0;
  if (opts.moveSessionCards !== false) {
    const cRes = db.prepare(
      'UPDATE chronicle_topics SET project_key = ?, scope_session_uid = ? WHERE last_session_uid = ? OR scope_session_uid = ?'
    ).run(targetKey, nextScopeCol, sessionUid, sessionUid);
    movedCards = Number(cRes?.changes || 0);
  }

  // Propagate manual project attachment to `/btw` side-question child sessions
  // that do NOT have their own explicit manual lock, so parent + `/btw` share one project card pool
  // while keeping independent per-chat Plane 1 focus via Pre-Turn Radar!
  let propagatedSideChats = 0;
  if (!isDetach && opts.propagateSideChats !== false) {
    try {
      const childRows = db.prepare(
        'SELECT session_uid FROM sessions WHERE parent_session_uid = ? AND coalesce(manual_project_lock, 0) = 0'
      ).all(sessionUid);
      const updChild = db.prepare('UPDATE sessions SET project_key = ? WHERE session_uid = ?');
      const updChildCards = db.prepare(
        'UPDATE chronicle_topics SET project_key = ?, scope_session_uid = ? WHERE (last_session_uid = ? OR scope_session_uid = ?) AND (project_key = ? OR scope_session_uid = ?)'
      );
      for (const ch of childRows) {
        const childUid = String(ch.session_uid || '').trim();
        if (!childUid || childUid === sessionUid) continue;
        updChild.run(targetKey, childUid);
        propagatedSideChats++;
        if (opts.moveSessionCards !== false) {
          const cc = updChildCards.run(targetKey, keepIsolated ? childUid : '', childUid, childUid, 'global-unassigned', childUid);
          movedCards += Number(cc?.changes || 0);
        }
        try {
          setChronicleMemoryPolicy({
            projectKey: targetKey,
            sessionUid: childUid,
            scope: keepIsolated ? 'chat' : 'project',
          }, { configPath: opts.configPath });
        } catch {}
      }
    } catch {}
  }

  // Persist matching session scope so attaching to a real project immediately enables shared project memory
  try {
    setChronicleMemoryPolicy({
      projectKey: targetKey,
      sessionUid,
      scope: keepIsolated ? 'chat' : 'project',
    }, { configPath: opts.configPath });
  } catch {}

  return {
    ok: true,
    sessionUid,
    projectKey: targetKey,
    projectLabel: decodeLabelSafe(pRow?.label || targetKey),
    nativeSource: String(pRow?.native_source || ''),
    nativeProjectId: String(pRow?.native_project_id || ''),
    sessionUpdated: Number(sRes?.changes || 0) > 0,
    movedCards,
    propagatedSideChats,
    isolated: keepIsolated,
  };
}

function tokenizeConflictText(str) {
  return new Set(
    String(str || '')
      .toLowerCase()
      .replace(/[^a-zа-яё0-9_]+/gi, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
}

function jaccardSimilarity(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  for (const x of setA) if (setB.has(x)) inter++;
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Stage 2: Previews merging an isolated chat branch (`scope_session_uid = sessionUid`)
 * into its parent project's shared memory, flagging overlapping/conflicting project cards.
 */
export function previewBranchMerge(db, cfg, opts = {}) {
  const sessionUid = String(opts.sessionUid || '').trim();
  const rawProj = String(opts.projectKey || '').trim();
  if (!sessionUid) return { ok: false, error: 'sessionUid is required.' };
  let projectKey = rawProj;
  if (!projectKey) {
    const s = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
    projectKey = String(s?.project_key || '');
  }
  if (!projectKey || projectKey === 'global-unassigned') {
    return { ok: false, error: 'Assign this chat to a real project before merging a branch.' };
  }

  const branchRows = db.prepare(`
    SELECT * FROM chronicle_topics
    WHERE project_key = ? AND scope_session_uid = ?
      AND state IN (${OPEN_STATE_PARAMS})
    ORDER BY pinned DESC, last_direct_touched_turn DESC, updated_at DESC
  `).all(projectKey, sessionUid, ...OPEN_STATES);

  const groupKeys = getLinkedProjectGroupKeys(db, projectKey);
  const pkClause = projectKeysInClause('project_key', groupKeys);
  const sharedRows = db.prepare(`
    SELECT * FROM chronicle_topics
    WHERE ${pkClause.sql} AND coalesce(scope_session_uid, '') = ''
      AND state IN (${OPEN_STATE_PARAMS})
    ORDER BY pinned DESC, last_direct_touched_turn DESC, updated_at DESC
    LIMIT 240
  `).all(...pkClause.params, ...OPEN_STATES);

  const branchCards = branchRows.map(rowToCard);
  const sharedCards = sharedRows.map(rowToCard);

  const sharedIndex = sharedCards.map((sc) => ({
    card: sc,
    titleTokens: tokenizeConflictText(sc.title),
    bodyTokens: tokenizeConflictText(`${sc.title} ${sc.layer2Summary} ${sc.layer3?.goal || ''}`),
    files: new Set((sc.linkedFiles || []).map((f) => String(f || '').toLowerCase())),
    mod: String(sc.moduleTag || '').toLowerCase(),
  }));

  const conflicts = [];
  const conflictIds = new Set();
  for (const bc of branchCards) {
    const bTitle = tokenizeConflictText(bc.title);
    const bBody = tokenizeConflictText(`${bc.title} ${bc.layer2Summary} ${bc.layer3?.goal || ''}`);
    const bFiles = new Set((bc.linkedFiles || []).map((f) => String(f || '').toLowerCase()));
    const bMod = String(bc.moduleTag || '').toLowerCase();

    let bestMatch = null;
    for (const si of sharedIndex) {
      const titleSim = jaccardSimilarity(bTitle, si.titleTokens);
      const bodySim = jaccardSimilarity(bBody, si.bodyTokens);
      const sameMod = Boolean(bMod && si.mod && bMod === si.mod);
      let sharedFiles = 0;
      for (const f of bFiles) if (si.files.has(f)) sharedFiles++;

      let score = Math.max(titleSim, bodySim * 0.9);
      if (sameMod && bodySim >= 0.25) score = Math.max(score, bodySim + 0.2);
      if (sharedFiles > 0 && bodySim >= 0.2) score = Math.max(score, 0.52);

      if (score >= 0.42 && (!bestMatch || score > bestMatch.score)) {
        const reasons = [];
        if (titleSim >= 0.42) reasons.push('похожая тема');
        if (sameMod) reasons.push(`общий модуль (${bc.moduleTag})`);
        if (sharedFiles > 0) reasons.push(`общие файлы (${sharedFiles})`);
        if (!reasons.length) reasons.push('пересечение фактов');
        bestMatch = {
          branchTopicId: bc.topicId,
          projectTopicId: si.card.topicId,
          branchTitle: bc.title,
          branchSummary: bc.layer2Summary,
          projectTitle: si.card.title,
          projectSummary: si.card.layer2Summary,
          projectState: si.card.state,
          similarity: Math.round(score * 100) / 100,
          reason: reasons.join(' · '),
        };
      }
    }
    if (bestMatch) {
      conflicts.push(bestMatch);
      conflictIds.add(bc.topicId);
    }
  }

  return {
    ok: true,
    projectKey,
    sessionUid,
    branchCards: branchCards.map((c) => ({
      topicId: c.topicId,
      title: c.title,
      kind: c.kind,
      state: c.state,
      moduleTag: c.moduleTag,
      layer2Summary: c.layer2Summary,
      hasConflict: conflictIds.has(c.topicId),
    })),
    conflicts,
    cleanCount: branchCards.length - conflictIds.size,
    conflictCount: conflicts.length,
    totalCount: branchCards.length,
  };
}

/**
 * Stage 2: Executes merging isolated branch cards into shared project memory with explicit
 * per-card conflict resolutions (`promote` | `replace_project` | `keep_project` | `skip`).
 */
export function mergeBranchToProject(db, cfg, opts = {}) {
  const sessionUid = String(opts.sessionUid || '').trim();
  let projectKey = String(opts.projectKey || '').trim();
  if (!sessionUid) return { ok: false, error: 'sessionUid is required.' };
  if (!projectKey) {
    const s = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid);
    projectKey = String(s?.project_key || '');
  }
  if (!projectKey || projectKey === 'global-unassigned') {
    return { ok: false, error: 'Assign this chat to a real project before merging.' };
  }

  const branchRows = db.prepare(`
    SELECT * FROM chronicle_topics
    WHERE project_key = ? AND scope_session_uid = ?
      AND state IN (${OPEN_STATE_PARAMS})
  `).all(projectKey, sessionUid, ...OPEN_STATES);

  // An explicitly empty selection must never promote the entire private branch.
  const filterIds = Array.isArray(opts.topicIds) ? new Set(opts.topicIds) : null;
  const resolutions = (opts.resolutions && typeof opts.resolutions === 'object') ? opts.resolutions : {};
  const now = new Date().toISOString();

  let promoted = 0;
  let replaced = 0;
  let keptProject = 0;
  let skipped = 0;

  const updPromote = db.prepare(
    `UPDATE chronicle_topics SET scope_session_uid = '', layer3_json = ?, source_anchors_json = ?, version = ?, updated_at = ? WHERE topic_id = ?`
  );
  const updSupersede = db.prepare(
    `UPDATE chronicle_topics SET state = 'superseded_archived', superseded_by = ?, layer3_json = ?, version = ?, updated_at = ? WHERE topic_id = ?`
  );
  const insLink = db.prepare(
    `INSERT OR REPLACE INTO chronicle_links(from_topic_id, to_topic_id, relation, weight, note, created_at) VALUES (?, ?, 'supersedes', 1.0, ?, ?)`
  );

  for (const row of branchRows) {
    if (filterIds && !filterIds.has(row.topic_id)) {
      skipped++;
      continue;
    }
    const rawRes = resolutions[row.topic_id];
    const action = typeof rawRes === 'string' ? rawRes : String(rawRes?.action || 'promote');
    const targetProjectCardId = typeof rawRes === 'object' ? String(rawRes?.projectTopicId || '').trim() : '';

    if (action === 'skip') {
      skipped++;
      continue;
    }

    const l3 = safeJsonParse(row.layer3_json, {});
    const lineage = Array.isArray(l3.transformationLineage) ? [...l3.transformationLineage] : [];
    const nextVer = Number(row.version || 1) + 1;

    if (action === 'keep_project') {
      lineage.push(formatLineageEntry(nextVer, row.last_touched_turn || 1, `Оставлена версия проекта${targetProjectCardId ? ` (${targetProjectCardId})` : ''}; ветка архивирована`));
      l3.transformationLineage = lineage.slice(-24);
      updSupersede.run(targetProjectCardId || null, JSON.stringify(l3), nextVer, now, row.topic_id);
      const afterRow = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(row.topic_id);
      if (afterRow) saveRevision(db, afterRow, 'Branch merge: kept existing project card', 'user:branch_merge');
      keptProject++;
      continue;
    }

    // promote or replace_project
    lineage.push(formatLineageEntry(
      nextVer,
      row.last_touched_turn || 1,
      action === 'replace_project' && targetProjectCardId
        ? `Влито из ветки чата (заменило ${targetProjectCardId})`
        : 'Влито из ветки чата в общую память проекта'
    ));
    l3.transformationLineage = lineage.slice(-24);
    // Promoting the card does not grant access to a private conversation.
    const refs = safeJsonParse(row.source_anchors_json, []).map(a => ({ ...a, privateSource: true }));
    updPromote.run(JSON.stringify(l3), JSON.stringify(refs), nextVer, now, row.topic_id);
    const afterBranch = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(row.topic_id);
    if (afterBranch) saveRevision(db, afterBranch, `Branch merge: ${action}`, 'user:branch_merge');

    if (action === 'replace_project' && targetProjectCardId && targetProjectCardId !== row.topic_id) {
      const oldRow = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(targetProjectCardId);
      if (oldRow) {
        const oldL3 = safeJsonParse(oldRow.layer3_json, {});
        const oldLin = Array.isArray(oldL3.transformationLineage) ? [...oldL3.transformationLineage] : [];
        const oldNextVer = Number(oldRow.version || 1) + 1;
        oldLin.push(formatLineageEntry(oldNextVer, oldRow.last_touched_turn || 1, `Заменено при слиянии ветки карточкой ${row.topic_id}`));
        oldL3.transformationLineage = oldLin.slice(-24);
        updSupersede.run(row.topic_id, JSON.stringify(oldL3), oldNextVer, now, oldRow.topic_id);
        insLink.run(row.topic_id, oldRow.topic_id, 'branch_merge_replace', now);
        const afterOld = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(oldRow.topic_id);
        if (afterOld) saveRevision(db, afterOld, `Superseded by branch merge (${row.topic_id})`, 'user:branch_merge');
        replaced++;
      } else {
        promoted++;
      }
    } else {
      promoted++;
    }
  }

  let switchedToProject = false;
  if (opts.switchToProjectScope !== false && skipped === 0) {
    try {
      setChronicleMemoryPolicy({ projectKey, sessionUid, scope: 'project' }, { configPath: opts.configPath });
      switchedToProject = true;
    } catch {}
  }

  return {
    ok: true,
    projectKey,
    sessionUid,
    promoted,
    replaced,
    keptProject,
    skipped,
    switchedToProject,
  };
}

/**
 * Compiles a crisp handoff prompt when migrating a standalone chat into a native project conversation.
 */
export function compileProjectMigrationBrief(db, cfg, opts = {}) {
  const sessionUid = String(opts.sessionUid || '').trim();
  const projectKey = String(opts.projectKey || '').trim();
  const targetLabel = String(opts.targetProjectLabel || projectKey || 'Project').trim();
  const sc = buildChronicleShowcase(db, cfg || loadConfig(), {
    workspace: projectKey || 'global-unassigned',
    sessionUid,
    preset: 'compact',
    stablePrefix: true,
  });
  const sess = sessionUid ? db.prepare('SELECT title FROM sessions WHERE session_uid = ? LIMIT 1').get(sessionUid) : null;
  const header = [
    `Продолжаем работу над проектом «${targetLabel}» (перенесено из диалога «${sess?.title || sessionUid || 'чат'}»).`,
    'Ниже — актуальный срез памяти CrossMem по этому диалогу и проекту. Подтверди кратко, что контекст принят, и жди следующую задачу.',
  ].join('\n');
  const body = sc?.rendered ? `\n\n${sc.rendered}` : '';
  return {
    ok: true,
    title: sess?.title ? `${sess.title} (${targetLabel})` : targetLabel,
    prompt: `${header}${body}`.slice(0, 12_000),
    approxTokens: estimateTokens(`${header}${body}`),
  };
}

/**
 * Store ephemeral Pre-Turn Radar promotions for a session WITHOUT mutating `chronicle_topics.state`.
 * Allows closed/archived cards to temporarily revive into Plane 1/2/3 when the user revisits them.
 */
export function setEphemeralRadarState(db, sessionUid, report = {}) {
  const sid = String(sessionUid || '').trim();
  if (!sid) return { ok: false, error: 'sessionUid is required.' };
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ephemeral_radar_state(
      session_uid, activated_ids_json, shifted_away_ids_json,
      indirect_p2_ids_json, indirect_p3_ids_json, excluded_ids_json, rationale, computed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_uid) DO UPDATE SET
      activated_ids_json = excluded.activated_ids_json,
      shifted_away_ids_json = excluded.shifted_away_ids_json,
      indirect_p2_ids_json = excluded.indirect_p2_ids_json,
      indirect_p3_ids_json = excluded.indirect_p3_ids_json,
      excluded_ids_json = excluded.excluded_ids_json,
      rationale = excluded.rationale,
      computed_at = excluded.computed_at
  `).run(
    sid,
    JSON.stringify(report.activated || []),
    JSON.stringify(report.shiftedAway || []),
    JSON.stringify(report.indirectP2 || []),
    JSON.stringify(report.indirectP3 || []),
    JSON.stringify(report.excluded || []),
    redactText(String(report.rationale || ''), { maxLen: 300 }),
    now
  );
  return { ok: true, sessionUid: sid, computedAt: now };
}

/**
 * Fast, synchronous, ZERO-API-CALL local Pre-Turn Radar (`<25ms`) combining:
 * - `chronicle_fts` BM25 + token/file-path overlap over `(prevAssistantText + queryText)`
 * - Negation filter (`не трогай X`, `без X`, `without X`, `ignore X`)
 * - 1-hop `chronicle_links` graph expansion (`subtopic_of` parent -> P2, `supersedes`/`contradicts`/`parks_for_acute` -> P2, `interacts`/`refines` -> P3)
 * - Ephemeral storage (never mutates DB states or resets quarantine timers!)
 */
export function buildLocalPreTurnRadar(db, cfg, opts = {}) {
  const projectKey = String(opts.projectKey || '').trim();
  const sessionUid = String(opts.sessionUid || '').trim();
  const queryText = String(opts.queryText || '').trim();
  const prevAssistantText = String(opts.prevAssistantText || '').trim();
  if (!projectKey || !queryText) {
    return { ok: true, activated: [], revivedIds: [], indirectP2: [], indirectP3: [], excluded: [], revivedCount: 0, rationale: 'empty' };
  }

  const stopRe = /^(как|что|это|для|или|при|без|про|надо|можно|нужно|будет|есть|если|тоже|ещё|еще|там|тут|вот|все|всё|они|она|оно|просто|чтобы|потом|когда|уже|пока|очень|здесь|также|the|and|for|with|that|this|from|have|not|are|was|were|will|can|just|also|about|then|when)$/i;
  const tokenizeRadar = (txt, maxN = Infinity) => [...new Set((String(txt || '').toLowerCase().match(/[a-zа-яё0-9_./-]{3,}/gi) || [])
    .map((t) => t.replace(/^[-./]+|[-./]+$/g, ''))
    .filter((t) => t.length >= 3 && !stopRe.test(t))
  )].slice(0, maxN);

  const queryTokens = tokenizeRadar(queryText);
  const queryTokSet = new Set(queryTokens);
  // Previous assistant tail is ONLY a soft tie-breaker (for short replies) and must NEVER revive archived cards!
  const isShortFollowUp = queryTokens.length <= 4;
  const prevTokens = prevAssistantText
    ? tokenizeRadar(prevAssistantText.slice(-500), isShortFollowUp ? 12 : 6).filter((t) => !queryTokSet.has(t))
    : [];

  // Detect explicit negation clauses ("не трогай HUD", "without auth", "кроме тестов")
  const negatedTerms = [];
  const negRe = /(?:не\s+трога[йть]*|не\s+меня[йть]*|не\s+про|кроме|без\s+учёта|игнорируй|without\s+touching|don'?t\s+touch|ignore|skip)\s+([a-zа-яё0-9_.-]{3,32})/gi;
  for (const m of queryText.matchAll(negRe)) {
    negatedTerms.push(m[1].toLowerCase());
  }

  const radarPolicy = opts.policy || resolveChronicleMemoryPolicy(cfg, {
    projectKey,
    sessionUid,
    hostSource: opts.hostSource,
    scope: opts.scope,
    includeExternal: opts.includeExternal,
    externalSources: opts.externalSources,
  });
  const radarGroupKeys = radarPolicy.isChatIsolated ? [projectKey] : getLinkedProjectGroupKeys(db, projectKey);
  const radarPk = projectKeysInClause('project_key', radarGroupKeys);
  const rawRows = db.prepare(
    `SELECT topic_id, title, module_tag, state, superseded_by, epistemic_status, layer2_summary, layer3_json, linked_files_json, parent_topic_id, last_source, last_session_uid, scope_session_uid, source_anchors_json, pinned, last_direct_touched_turn, updated_at FROM chronicle_topics WHERE ${radarPk.sql}`
  ).all(...radarPk.params);
  const knowledgeHits = (cfg?.knowledge?.enabled !== false)
    ? queryKnowledgeHitsForRadar(db, { queryText, projectKeys: radarGroupKeys, limit: 3 })
    : [];
  const allRows = filterRowsByChroniclePolicy(rawRows, radarPolicy);
  if (!allRows.length) {
    return {
      ok: true,
      activated: [],
      revivedIds: [],
      indirectP2: [],
      indirectP3: [],
      excluded: [],
      knowledgeHits,
      revivedCount: 0,
      rationale: knowledgeHits.length ? `Local knowledge radar matched ${knowledgeHits.length} note(s)` : 'no_cards',
    };
  }
  const allowedRowIdSet = new Set(allRows.map((r) => r.topic_id));

  const scored = [];
  const excluded = new Set();

  // FTS5 BM25 boost driven by the user's actual query tokens (fallback to prevTokens only on short confirmations)
  const ftsScoreMap = new Map();
  const queryFtsHits = new Set();
  const ftsSeed = queryTokens.length ? queryTokens : prevTokens;
  if (ftsSeed.length) {
    try {
      // Bound each FTS expression, never the number of terms or matching cards.
      const radarFtsPk = projectKeysInClause('t.project_key', radarGroupKeys);
      const search = db.prepare(`
        SELECT t.topic_id, bm25(chronicle_fts, 2.5, 1.5, 1.0, 0.8) AS raw_bm25
        FROM chronicle_fts
        JOIN chronicle_topics t ON t.rowid = chronicle_fts.rowid
        WHERE ${radarFtsPk.sql} AND chronicle_fts MATCH ?
      `);
      for (let i = 0; i < ftsSeed.length; i += 64) {
        const expr = ftsSeed.slice(i, i + 64).map(t => '"' + t.replace(/"/g, '') + '"*').join(' OR ');
        for (const h of search.iterate(...radarFtsPk.params, expr)) {
          if (!allowedRowIdSet.has(h.topic_id)) continue;
          const boost = Math.max(0.5, 4.0 / (1 + Math.abs(Number(h.raw_bm25 || 0)) * 0.25));
          ftsScoreMap.set(h.topic_id, Math.max(ftsScoreMap.get(h.topic_id) || 0, queryTokens.length ? boost : boost * 0.45));
          if (queryTokens.length) queryFtsHits.add(h.topic_id);
        }
      }
    } catch {}
  }

  const queryLow = queryText.toLowerCase();
  for (const r of allRows) {
    const titleLow = String(r.title || '').toLowerCase();
    const modLow = String(r.module_tag || '').toLowerCase();
    const idLow = String(r.topic_id || '').toLowerCase();
    if (negatedTerms.some((nt) => idLow === nt || titleLow.includes(nt) || (modLow && modLow.includes(nt)))) {
      excluded.add(r.topic_id);
      continue;
    }
    const isClosed = CLOSED_STATES.has(r.state);
    let score = ftsScoreMap.get(r.topic_id) || 0;
    let queryFileHit = false;
    const queryIdHit = Boolean(idLow && queryLow.includes(idLow));
    const queryExactTitleHit = Boolean(titleLow.length >= 10 && queryLow.includes(titleLow));
    // A merged machine report can no longer compete with its own successor.
    // Retain exact and deliberate history lookup on the archived record.
    if (r.state === 'superseded_archived' && allowedRowIdSet.has(r.superseded_by)
        && !queryIdHit && !queryExactTitleHit && !/(?:архив|истори|прежн|устарев|отменён|\b(?:history|archive|former|superseded)\b)/iu.test(queryLow)) {
      excluded.add(r.topic_id);
      continue;
    }
    if (queryIdHit) score += 6.0;
    if (queryExactTitleHit) score += 4.0;
    const files = safeJsonParse(r.linked_files_json, []);
    const isSupersededOrRejected = r.state === 'superseded_archived' || r.state === 'rejected_obsolete';
    if (!isSupersededOrRejected) {
      for (const f of files) {
        const norm = String(f || '').replace(/\\/g, '/').toLowerCase();
        const base = norm.split('/').pop() || '';
        const isRealFile = /\.[a-z0-9]{1,8}$/i.test(base) || /^(?:dockerfile|makefile|procfile)$/.test(base);
        if (isRealFile && base.length >= 4 && queryLow.includes(base)) {
          score += 4.5;
          queryFileHit = true;
        }
      }
    }
    const isExactRef = queryIdHit || queryFileHit || queryExactTitleHit;
    const l3 = safeJsonParse(r.layer3_json, {});
    const factBlob = (Array.isArray(l3.canonFacts) ? l3.canonFacts.map((x) => x?.text || x).join(' ') : '').toLowerCase();
    const hay = `${titleLow} ${modLow} ${String(r.layer2_summary || '').toLowerCase()} ${factBlob}`;
    let queryTitleHits = 0;
    let queryTokHits = 0;
    let prevTokHits = 0;
    for (const tok of queryTokens) {
      if (tok.length < 3) continue;
      if (titleLow.includes(tok)) { score += 1.7; queryTitleHits++; queryTokHits++; }
      else if (modLow && modLow === tok) { score += 1.4; queryTokHits++; }
      else if (hay.includes(tok)) { score += 0.65; queryTokHits++; }
    }
    if (!isClosed) {
      for (const tok of prevTokens) {
        if (tok.length < 3) continue;
        if (titleLow.includes(tok)) { score += isShortFollowUp ? 0.9 : 0.4; prevTokHits++; }
        else if (hay.includes(tok)) { score += isShortFollowUp ? 0.35 : 0.15; prevTokHits++; }
      }
    }
    const epMult = r.epistemic_status === 'user_canon' ? 1.18
      : r.epistemic_status === 'verified' ? 1.08
      : r.epistemic_status === 'disputed' || r.epistemic_status === 'refuted' ? 0.65
      : 0.92;
    const weightedScore = score * epMult;
    if (isClosed) {
      // Closed/archived cards require DIRECT match in user's query (never revived by prevAssistantText noise!)
      const hasDirectQuerySignal = queryIdHit || queryFileHit || queryExactTitleHit || queryTitleHits >= 1 || (queryTokHits >= 2 && queryFtsHits.has(r.topic_id));
      if (hasDirectQuerySignal && score >= 2.0) {
        scored.push({ topicId: r.topic_id, score: weightedScore, isClosed: true, isExactRef, parentId: String(r.parent_topic_id || '') });
      }
    } else if (isExactRef || (score >= 1.8 && (queryTokHits >= 1 || prevTokHits >= 1 || ftsScoreMap.has(r.topic_id)))) {
      scored.push({ topicId: r.topic_id, score: weightedScore, isClosed: false, isExactRef, parentId: String(r.parent_topic_id || '') });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const activated = scored.map((x) => x.topicId);
  // Expand the exact-only fallback from its own seeds. Otherwise a single
  // exact hit can pull in every neighbour of unrelated fuzzy matches.
  function expandSeeds(hits) {
    const seeds = new Set(hits.map(hit => hit.topicId));
    const p2 = new Set(), p3 = new Set();
    const eligible = id => id && allowedRowIdSet.has(id) && !seeds.has(id) && !excluded.has(id);
    for (const hit of hits) if (eligible(hit.parentId)) p2.add(hit.parentId);
    if (seeds.size) {
      const exp = expandLinkedTopics(db, [...seeds], { allowedKeys: new Set(radarGroupKeys) });
      for (const n of exp.neighbors) {
        if (!eligible(n.topicId)) continue;
        if (['subtopic_of', 'supersedes', 'contradicts_parallel', 'parks_for_acute'].includes(n.relation)) {
          p2.add(n.topicId);
        } else p3.add(n.topicId);
      }
    }
    return { indirectP2: [...p2], indirectP3: [...p3].filter(id => !p2.has(id)) };
  }
  if (typeof opts.onCandidates === 'function') opts.onCandidates({ allRows, scored, excluded, expandSeeds });
  const graph = expandSeeds(scored);
  const revivedIds = scored.filter((x) => x.isClosed).map((x) => x.topicId);
  const exactHits = scored.filter((x) => x.isExactRef);
  const exactActivated = exactHits.map((x) => x.topicId);
  const exactRevivedIds = exactHits.filter((x) => x.isClosed).map((x) => x.topicId);
  const revivedCount = revivedIds.length;
  const report = {
    activated,
    revivedIds,
    exactActivated,
    exactRevivedIds,
    shiftedAway: [],
    ...graph,
    exactGraph: exactHits.length === scored.length ? graph : expandSeeds(exactHits),
    excluded: [...excluded],
    knowledgeHits,
    rationale: activated.length
      ? `Local graph+FTS radar matched ${activated.length} topic(s), +${graph.indirectP2.length} P2 parent/graph link(s)${knowledgeHits.length ? `, +${knowledgeHits.length} local .md note(s)` : ''}`
      : (knowledgeHits.length ? `Local knowledge radar matched ${knowledgeHits.length} note(s)` : 'no strong radar match'),
  };
  if (sessionUid && opts.persist !== false) {
    setEphemeralRadarState(db, sessionUid, report);
  }
  return { ok: true, ...report, revivedCount };
}

function computeRollingDensities(card, currentTurn, activeWin = 10, totalWin = 100) {
  const hist = Array.isArray(card.touchHistory) && card.touchHistory.length
    ? card.touchHistory
    : (card.lastTouchedTurn > 0 ? [card.lastTouchedTurn] : []);
  const cutA = Math.max(0, currentTurn - activeWin);
  const cutT = Math.max(0, currentTurn - totalWin);
  let d10 = 0;
  let d100 = 0;
  for (const t of hist) {
    const v = Number(t);
    if (v >= cutT) d100++;
    if (v >= cutA) d10++;
  }
  return { activeDensity10: d10, totalWeight100: d100 };
}

/**
 * Shared deterministic M05 v1.29/v1.30 3-plane + quarantine classifier used by BOTH
 * `buildChronicleShowcase` (MCP / hooks) AND `listChronicleCardsByPlanes` (AntiGravity & HUD UI)!
 * Enforces:
 * - Dual step clock (`lastDirectTouchedTurn` vs `lastTouchedTurn`)
 * - Thresholds `3 / 8 / 15`, indirect highlight `2`, completed quarantine `10`
 * - Rolling density tie-breakers (`10 / 100`)
 * - Ephemeral Pre-Turn Radar promotions with honest transparency label
 * - Automatic parent placement on Plane 2 when a child subtopic sits on Plane 1
 */
function classifyCardsIntoPlanes(db, cards, cfg, opts = {}) {
  const planesCfg = cfg?.planes || {};
  const p1Max = Number(planesCfg.plane1MaxSteps ?? 3);
  const p2Max = Number(planesCfg.plane2MaxSteps ?? 8);
  const p3Max = Number(planesCfg.plane3MaxSteps ?? 15);
  const indirectWin = Number(planesCfg.indirectHighlightSteps ?? 2);
  const quarantineSteps = Number(planesCfg.completedQuarantineSteps ?? 10);
  const activeWin = Number(planesCfg.activeDensityWindow ?? 10);
  const totalWin = Number(planesCfg.totalWeightWindow ?? 100);
  const forUi = Boolean(opts.forUi);

  // nextProjectTurnSeq is per project key. Linking IDEs combines visibility
  // but does not put their independent turn counters on a shared clock.
  const clocks = new Map();
  for (const c of cards) {
    clocks.set(c.projectKey, Math.max(clocks.get(c.projectKey) || 0, c.lastTouchedTurn, c.lastDirectTouchedTurn));
  }
  const projectTurn = opts.projectKey ? clocks.get(opts.projectKey) || 0 :
    [...clocks.values()].reduce((max, value) => Math.max(max, value), 0);

  let radar = { activated: new Set(), shiftedAway: new Set(), indirectP2: new Set(), indirectP3: new Set(), excluded: new Set(), hasActive: false };
  // Per-request promotions belong to the agent preview only. Inspecting the
  // project must never move an archived topic, hide a pin or change the badge.
  if (!forUi && opts.radarOverride && typeof opts.radarOverride === 'object') {
    const act = Array.isArray(opts.radarOverride.activated) ? opts.radarOverride.activated : [];
    const ip2 = Array.isArray(opts.radarOverride.indirectP2) ? opts.radarOverride.indirectP2 : [];
    const ip3 = Array.isArray(opts.radarOverride.indirectP3) ? opts.radarOverride.indirectP3 : [];
    const sa = Array.isArray(opts.radarOverride.shiftedAway) ? opts.radarOverride.shiftedAway : [];
    const ex = Array.isArray(opts.radarOverride.excluded) ? opts.radarOverride.excluded : [];
    radar = {
      activated: new Set(act),
      shiftedAway: new Set(sa),
      indirectP2: new Set(ip2),
      indirectP3: new Set(ip3),
      excluded: new Set(ex),
      hasActive: act.length + ip2.length + ip3.length > 0,
    };
  } else if (!forUi && opts.sessionUid) {
    const rRow = db.prepare('SELECT * FROM ephemeral_radar_state WHERE session_uid = ?').get(opts.sessionUid);
    if (rRow) {
      const act = safeJsonParse(rRow.activated_ids_json, []);
      const ip2 = safeJsonParse(rRow.indirect_p2_ids_json, []);
      const ip3 = safeJsonParse(rRow.indirect_p3_ids_json, []);
      const sa = safeJsonParse(rRow.shifted_away_ids_json, []);
      const ex = safeJsonParse(rRow.excluded_ids_json, []);
      radar = {
        activated: new Set(act),
        shiftedAway: new Set(sa),
        indirectP2: new Set(ip2),
        indirectP3: new Set(ip3),
        excluded: new Set(ex),
        hasActive: act.length + ip2.length + ip3.length > 0,
      };
    }
  }

  // Build parent lookup from both `parentTopicId` column & `chronicle_links(subtopic_of)`
  // Restrict links/parents to cards visible under the active memory policy so excluded IDs/titles never leak!
  const visibleIdSet = new Set(cards.filter(c => forUi || !radar.excluded.has(c.topicId)).map(c => c.topicId));
  const linkInfo = opts.linkInfo || expandLinkedTopics(db, cards.map((c) => c.topicId));

  const handoffs = [];
  const plane1 = [];
  const plane2 = [];
  const plane3 = [];
  const quarantine = [];
  const archived = [];

  for (const c of cards) {
    if (!forUi && radar.excluded.has(c.topicId)) continue;
    const currentTurn = clocks.get(c.projectKey) || 0;
    const directDelta = Math.max(0, currentTurn - (c.lastDirectTouchedTurn || c.lastTouchedTurn));
    const touchDelta = Math.max(0, currentTurn - c.lastTouchedTurn);
    const hasRecentIndirect = c.lastTouchedTurn > (c.lastDirectTouchedTurn || 0) && touchDelta <= indirectWin;
    const density = computeRollingDensities(c, currentTurn, activeWin, totalWin);
    const links = (linkInfo.bySeed.get(c.topicId) || []).filter((l) => visibleIdSet.has(l.topicId));
    const rawParentId = c.parentTopicId || linkInfo.parentByChild.get(c.topicId) || '';
    const parentId = (rawParentId && visibleIdSet.has(rawParentId)) ? rawParentId : '';
    const enriched = {
      ...c,
      parentTopicId: parentId,
      directStepsAgo: directDelta,
      stepsAgo: touchDelta,
      activeDensity10: density.activeDensity10,
      totalWeight100: density.totalWeight100,
      links,
      openDefectsCount: countOpenDefects(c),
      factCount: c.layer3.canonFacts.length,
    };

    if (c.layer3.historicCheckpoint) {
      archived.push({ ...enriched, inQuarantine: false });
      continue;
    }
    if (c.layer3.manualPlacement === c.state && (forUi || !radar.activated.has(c.topicId))) {
      const target = { parked_needs_return: plane2, deferred_backlog: plane3,
        foreground_active: c.kind === 'handoff' ? null : plane1 }[c.state];
      if (target) {
        target.push({ card: enriched, revived: '' });
        continue;
      }
    }
    if (c.kind === 'handoff' && c.state === 'foreground_active') {
      if (forUi) plane1.push({ card: enriched, revived: '' });
      else handoffs.push(enriched);
      continue;
    }

    const isClosed = CLOSED_STATES.has(c.state);
    const isSettled = isTopicCompletedAndSettled(c);

    // 1. Ephemeral radar promotions (with honest transparency label!)
    if (radar.activated.has(c.topicId)) {
      const revived = isClosed
        ? 'REVIVED_FROM_ARCHIVE'
        : (directDelta > p1Max ? 'RADAR_LIFTED' : 'RADAR_FOCUS');
      plane1.push({ card: { ...enriched, radarNote: revived }, revived });
      continue;
    }
    if (radar.indirectP2.has(c.topicId)) {
      const revived = isClosed ? 'REVIVED_P2' : 'RADAR_P2';
      plane2.push({ card: { ...enriched, radarNote: revived }, revived });
      continue;
    }
    if (radar.indirectP3.has(c.topicId)) {
      const revived = isClosed ? 'REVIVED_P3' : 'RADAR_P3';
      plane3.push({ card: { ...enriched, radarNote: revived }, revived });
      continue;
    }

    // 2. Closed cards -> 10-step quarantine -> deep archive
    if (isClosed) {
      const closedDelta = c.closedAtTurn !== null ? Math.max(0, currentTurn - c.closedAtTurn) : directDelta;
      if (closedDelta <= quarantineSteps) {
        quarantine.push({ ...enriched, inQuarantine: true, quarantineRemaining: quarantineSteps - closedDelta });
      } else {
        archived.push({ ...enriched, inQuarantine: false });
      }
      continue;
    }

    // 3. Pinned active canon/rules stay on Plane 1 — EXCEPT explicit `deferred_backlog` cards
    //    (still locked against automated edits/deletion, staying on Plane 3 until radar lifts them!)
    if (c.pinned && c.state !== 'deferred_backlog' && !radar.shiftedAway.has(c.topicId)) {
      plane1.push({ card: enriched, revived: '' });
      continue;
    }

    // 4. Settled (verified/canon non-pinned) decisions/facts cool faster once directDelta > p1Max
    if (isSettled && directDelta > p1Max) {
      if (directDelta <= p2Max) plane2.push({ card: enriched, revived: '' });
      else plane3.push({ card: enriched, revived: '' });
      continue;
    }

    // 5. Open unfinished cards: NEVER lost until explicitly closed!
    // Parallel-chat focus hygiene: an unpinned card authored in a DIFFERENT chat session
    // that was NOT promoted by Pre-Turn Radar stays in Plane 2 (brief 1-line background)
    // or Plane 3 (title-only ~0 tokens) instead of leaking into this chat's Plane 1 focus.
    const isForeignSessionCard = Boolean(
      opts.sessionUid
      && c.lastSessionUid
      && c.lastSessionUid !== opts.sessionUid
    );
    if (c.state === 'deferred_backlog') {
      if (forUi && currentTurn <= p2Max) plane2.push({ card: enriched, revived: '' });
      else plane3.push({ card: enriched, revived: '' });
    } else if (c.state === 'parked_needs_return' || c.state === 'disputed_awaiting_proof') {
      if (directDelta <= p2Max) plane2.push({ card: enriched, revived: '' });
      else plane3.push({ card: enriched, revived: '' });
    } else if (
      !radar.shiftedAway.has(c.topicId)
      && !isForeignSessionCard
      && (c.state === 'foreground_active' || c.state === 'active_defect_subtask')
      && (
        directDelta <= p1Max
        || (c.openDefectsCount > 0 && directDelta <= p1Max + 2)
        || (Boolean(opts.sessionUid) && c.lastSessionUid === opts.sessionUid && directDelta <= p2Max)
      )
    ) {
      plane1.push({ card: enriched, revived: '' });
    } else if (directDelta <= p2Max) {
      plane2.push({ card: enriched, revived: '' });
    } else if (directDelta <= p3Max || (hasRecentIndirect && !radar.hasActive)) {
      plane3.push({ card: enriched, revived: hasRecentIndirect ? 'INDIRECT_TOUCH' : '' });
    } else {
      plane3.push({ card: enriched, revived: '' });
    }
  }

  // Auto parent-on-Plane-2 rule (M05 v1.29): if a child subtopic sits on Plane 1
  // and its parent wasn't directly touched on this exact turn (`directStepsAgo >= 1`),
  // move parent onto Plane 2 ("откуда ноги растут")!
  const p1ParentIds = new Set(
    plane1.map((x) => x.card.parentTopicId).filter(Boolean)
  );
  if (p1ParentIds.size) {
    const moveToP2 = (arr) => {
      for (let i = arr.length - 1; i >= 0; i--) {
        const it = arr[i];
        const card = it.card || it;
        if (p1ParentIds.has(card.topicId) && !radar.activated.has(card.topicId) && !card.pinned && !card.layer3.manualPlacement && card.directStepsAgo >= 1) {
          arr.splice(i, 1);
          if (!plane2.some((x) => x.card.topicId === card.topicId)) {
            plane2.push({ card: { ...card, radarNote: 'PARENT_OF_ACTIVE' }, revived: 'PARENT_CONTEXT' });
          }
        }
      }
    };
    moveToP2(plane1);
    moveToP2(plane3);
  }

  // Strict-weak-order (transitive) sort: radar-active -> pinned -> current-session focus -> 6-step recency bucket -> trust -> exact step -> density
  const epistemicRank = (ep) => (
    ep === 'user_canon' ? 0 : ep === 'verified' ? 1 : ep === 'unverified' ? 2 : ep === 'disputed' ? 3 : 4
  );
  const stepBucket = (s) => Math.floor(Math.max(0, Number(s ?? 99)) / 6);
  const focusSessionUid = String(opts.sessionUid || '').trim();
  const byPriority = (a, b) => {
    const ca = a.card || a;
    const cb = b.card || b;
    const ra = radar.activated.has(ca.topicId) ? 0 : 1;
    const rb = radar.activated.has(cb.topicId) ? 0 : 1;
    if (ra !== rb) return ra - rb;
    if (Boolean(cb.pinned) !== Boolean(ca.pinned)) return cb.pinned ? 1 : -1;
    if (focusSessionUid) {
      const sa = ca.lastSessionUid === focusSessionUid ? 0 : 1;
      const sb = cb.lastSessionUid === focusSessionUid ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    const bDiff = stepBucket(ca.directStepsAgo) - stepBucket(cb.directStepsAgo);
    if (bDiff !== 0) return bDiff;
    const epDiff = epistemicRank(ca.epistemicStatus) - epistemicRank(cb.epistemicStatus);
    if (epDiff !== 0) return epDiff;
    if (ca.directStepsAgo !== cb.directStepsAgo) return ca.directStepsAgo - cb.directStepsAgo;
    if (cb.activeDensity10 !== ca.activeDensity10) return cb.activeDensity10 - ca.activeDensity10;
    if (cb.totalWeight100 !== ca.totalWeight100) return cb.totalWeight100 - ca.totalWeight100;
    return String(cb.updatedAt || '').localeCompare(String(ca.updatedAt || ''));
  };
  plane1.sort(byPriority);
  plane2.sort(byPriority);
  plane3.sort(byPriority);

  return { currentTurn: projectTurn, handoffs, plane1, plane2, plane3, quarantine, archived, radarExcluded: [...radar.excluded] };
}

function formatL1Line(c, revivedTag = '') {
  const factsN = c.layer3.canonFacts.length;
  const rejN = c.layer3.rejectedAlternatives.length;
  const openDef = countOpenDefects(c);
  const meta = [c.state, c.epistemicStatus];
  if (c.moduleTag) meta.push(`mod:${c.moduleTag}`);
  if (factsN) meta.push(`${factsN} facts`);
  if (rejN) meta.push(`${rejN} rejected`);
  if (openDef) meta.push(`!${openDef} defects`);
  if (c.parentTopicId) meta.push(`parent:${c.parentTopicId}`);
  if (c.lastSource) meta.push(c.lastSource);
  if (c.pinned) meta.push('PINNED');
  if (c.interruptedBy) meta.push(`parked_by:${c.interruptedBy}`);
  if (revivedTag) meta.push(revivedTag);
  const title = c.title.length > 160 ? (c.title.match(/^.{1,155}(?=\s)/u)?.[0] || c.kind) + '…' : c.title;
  if (title !== c.title && !revivedTag.includes('focusItemId')) meta.push(`focusItemId="${c.topicId}"`);
  return `- [${c.topicId}] ${title} (${meta.join(' · ')})`;
}

function clipAtWord(raw, maxLen) {
  const flat = String(raw || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLen) return flat;
  const sub = flat.slice(0, maxLen + 1);
  const lastSpace = sub.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? sub.slice(0, lastSpace) : flat.slice(0, maxLen);
  return `${cut.replace(/[\s,;:.·\-–—«"(\[]+$/u, '')}…`;
}

function formatPointer(c, label) {
  return formatL1Line(c, [label, `memory_showcase(focusItemId="${c.topicId}")`].filter(Boolean).join(' · '));
}

function buildCardFactSigs(card) {
  const facts = card?.layer3?.canonFacts;
  if (!Array.isArray(facts) || !facts.length) return {};
  const out = {};
  for (const f of facts.slice(0, 24)) {
    if (!f?.id || !f?.text) continue;
    out[String(f.id)] = clipAtWord(f.text, 120);
  }
  return out;
}

function diffCardFacts(prevFactSigs, nextCanonFacts) {
  if (!prevFactSigs || typeof prevFactSigs !== 'object' || !Object.keys(prevFactSigs).length) return [];
  const nextFacts = Array.isArray(nextCanonFacts) ? nextCanonFacts : [];
  const nextIds = new Set();
  const diffs = [];
  for (const f of nextFacts) {
    if (!f?.id || !f?.text) continue;
    const id = String(f.id);
    nextIds.add(id);
    const sig = clipAtWord(f.text, 120);
    if (prevFactSigs[id] === undefined) {
      diffs.push(`  + [${id}] ${f.text}`);
    } else if (prevFactSigs[id] !== sig) {
      diffs.push(`  ~ [${id}] ${f.text} (supersedes earlier [${id}] — ignore old [${id}] from earlier turns)`);
    }
  }
  for (const id of Object.keys(prevFactSigs)) {
    if (!nextIds.has(id)) {
      diffs.push(`  - [${id}] retired (no longer valid — ignore earlier [${id}] from this chat)`);
    }
  }
  return diffs.slice(0, 12);
}

function resolveProjectWorkspaceRoot(db, params = {}, groupKeys = []) {
  const candidates = [];
  if (typeof params.workspaceRoot === 'string' && params.workspaceRoot.trim()) candidates.push(params.workspaceRoot.trim());
  if (typeof params.workspace === 'string' && path.isAbsolute(params.workspace.trim())) candidates.push(params.workspace.trim());
  if (db && Array.isArray(groupKeys) && groupKeys.length) {
    try {
      const pkW = projectKeysInClause('project_key', groupKeys);
      const rows = db.prepare(`SELECT canonical_paths_json FROM projects WHERE ${pkW.sql}`).all(...pkW.params);
      for (const r of rows) {
        const arr = safeJsonParse(r?.canonical_paths_json, []);
        if (Array.isArray(arr)) {
          for (const p of arr) if (typeof p === 'string' && path.isAbsolute(p)) candidates.push(p);
        }
      }
    } catch {}
  }
  for (const cand of candidates) {
    try {
      if (path.isAbsolute(cand) && fs.existsSync(cand) && fs.statSync(cand).isDirectory()) return cand;
    } catch {}
  }
  return '';
}

function listImmediateSubdirs(root) {
  const out = [];
  try {
    for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      if (ent.name.startsWith('.') || /^(?:node_modules|dist|build|coverage|tmp|vendor)$/i.test(ent.name)) continue;
      const full = path.join(root, ent.name);
      try {
        if (fs.statSync(full).isDirectory()) out.push(full);
      } catch {}
      if (out.length >= 16) break;
    }
  } catch {}
  return out;
}

function annotateLinkedFiles(files, workspaceRoot, cache = null) {
  if (!Array.isArray(files) || !files.length) return [];
  if (!workspaceRoot) return files;
  const memo = cache || new Map();
  const parentRoot = path.dirname(workspaceRoot);
  if (!memo.has('__subdirs__')) memo.set('__subdirs__', listImmediateSubdirs(workspaceRoot));
  const subdirs = memo.get('__subdirs__');
  const existsRel = (norm) => {
    if (memo.has(norm)) return memo.get(norm);
    let ok = false;
    try {
      if (fs.existsSync(path.resolve(workspaceRoot, norm))) ok = true;
      else if (subdirs.some((sub) => fs.existsSync(path.resolve(sub, norm)))) ok = true;
      else if (norm.includes('/')) {
        const withoutPrefix = norm.slice(norm.indexOf('/') + 1);
        if (withoutPrefix && (fs.existsSync(path.resolve(workspaceRoot, withoutPrefix))
          || subdirs.some((sub) => fs.existsSync(path.resolve(sub, withoutPrefix))))) ok = true;
        else if (parentRoot && parentRoot !== workspaceRoot && fs.existsSync(path.resolve(parentRoot, norm))) ok = true;
      }
    } catch {}
    memo.set(norm, ok);
    return ok;
  };
  return files.map((raw) => {
    const clean = String(raw || '').trim();
    const norm = clean.replace(/\\/g, '/').replace(/^\.\//, '');
    // Only check explicit relative repo paths (containing '/' + real file extension) to avoid false positives on bare basenames or URLs.
    if (!norm || /^[a-z]+:\/\//i.test(norm) || path.isAbsolute(clean) || !norm.includes('/')) return clean;
    const base = norm.split('/').pop() || '';
    const hasFileExt = /\.[a-z0-9]{1,8}$/i.test(base) || /^(?:dockerfile|makefile|procfile)$/i.test(base);
    if (!hasFileExt) return clean;
    return existsRel(norm) ? clean : `${clean} (⚠ missing on disk)`;
  });
}

function formatL2Block(c, revivedTag = '', formatOpts = null) {
  const lines = [formatL1Line(c, revivedTag)];
  if (c.layer2Summary) {
    if (c.layer2Summary.length > 1600) return formatPointer(c, revivedTag);
    lines.push(`  Summary: ${c.layer2Summary}`);
  }
  const depthHints = [];
  if (c.layer3.canonFacts.length) depthHints.push(`фактов: ${c.layer3.canonFacts.length}`);
  if (c.layer3.rejectedAlternatives.length) {
    depthHints.push(`отвергнуто: ${c.layer3.rejectedAlternatives.map((r) => `«${clipAtWord(r.title, 44)}»`).slice(0, 3).join(', ')}`);
  }
  const openDefs = c.layer3.knownDefects.filter((d) => d.status !== 'resolved');
  if (openDefs.length) {
    depthHints.push(`дефекты: ${openDefs.map((d) => `«${clipAtWord(d.title, 44)}»`).slice(0, 3).join(', ')}`);
  }
  if (depthHints.length) lines.push(`  L3: ${depthHints.join(' | ')}`);
  if (c.layer3.adoptedBranch) {
    lines.push(`  Adopted: ${c.layer3.adoptedBranch.title}${c.layer3.adoptedBranch.summary ? ` — ${clipAtWord(c.layer3.adoptedBranch.summary, 145)}` : ''}`);
  }
  if (c.linkedFiles.length) {
    const shown = annotateLinkedFiles(c.linkedFiles.slice(0, 6), formatOpts?.workspaceRoot, formatOpts?.fileCheckCache);
    lines.push(`  Files: ${shown.join(', ')}`);
  }
  return lines.join('\n');
}

// Legacy topic summaries can contain old inline project step counters.
// Native source references are resolved on demand in the inspector only.
function renderForAgent(text) {
  return sanitizePromptTags(text)
    .replace(/[ \t]*\[(?:шаги?|шаги? чата|steps?|turn)\s*#\d+(?:,\s*#?\d+)*\]/gi, '')
    .replace(/^(> Проект: [^\n]+?) · Источник: \[[a-z]+\] `[a-z]+:[^`\n]+`/gm, '$1');
}

function extractDedupeTokens(text) {
  const words = new Set();
  const codes = new Set();
  const raw = String(text || '').toLowerCase().replace(/ё/g, 'е');
  const parts = raw.split(/[^a-zа-я0-9]+/iu).filter(Boolean);
  for (const p of parts) {
    if (/^\d{3,}$/.test(p) || (/\d/.test(p) && /[a-zа-я]/iu.test(p) && p.length >= 4 && !/^[f]\d+$/.test(p))) {
      codes.add(p);
    }
    if (p.length >= 4) words.add(p.slice(0, 6));
  }
  return { words, codes };
}

function isRedundantAgainst(candidate, refTokens, threshold = 0.52) {
  const c = String(candidate || '').trim();
  if (!c) return true;
  const { words, codes } = extractDedupeTokens(c);
  if (!words.size && !codes.size) return true;
  // Never drop text carrying a distinct 3+ digit number or code absent from the primary body.
  for (const code of codes) {
    if (!refTokens.codes.has(code)) return false;
  }
  if (!words.size) return true;
  let covered = 0;
  for (const w of words) {
    if (refTokens.words.has(w)) covered++;
  }
  return (covered / words.size) >= threshold;
}

function filterNovelBodySentences(bodyText, refTokens) {
  const raw = String(bodyText || '').trim();
  if (!raw) return '';
  const sentences = raw
    .split(/(?<=[.!?])\s+|\r?\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!sentences.length) return '';
  const kept = sentences.filter((s) => !isRedundantAgainst(s, refTokens, 0.50));
  if (!kept.length) return '';
  if (kept.length === sentences.length) return raw;
  return kept.join(' ');
}

function formatL3Block(c, revivedTag = '', titleMap = null, formatOpts = null) {
  // Whole-card atomicity: NEVER slice canonFacts/PRO/CON/reasons mid-card (prevents illusion of completeness!).
  const liftedBanner = revivedTag === 'REVIVED_FROM_ARCHIVE'
    ? ` [REVIVED_FROM_ARCHIVE · статус: ${c.state} — поднято Быстрым Радаром на 1-й план]`
    : (revivedTag === 'RADAR_LIFTED'
      ? ` [RADAR_LIFTED · статус: ${c.state} — поднято Быстрым Радаром на 1-й план]`
      : (revivedTag ? ` [${revivedTag}]` : ''));
  const lines = [`### [${c.topicId}] ${c.title}${liftedBanner}`];
  if (formatOpts?.invalidationNote) {
    lines.push(`> ${formatOpts.invalidationNote}`);
  }
  if (Array.isArray(formatOpts?.factDiffLines) && formatOpts.factDiffLines.length) {
    lines.push('Changes since last read (earlier values in this chat for modified/retired IDs are now obsolete — ignore them):');
    lines.push(...formatOpts.factDiffLines);
  }
  // Handoffs restore the exact approved keep/brief choices. A deliberate
  // MCP drill-down (no handoff banner) can still read the entire source.
  if (c.layer3.checkpoint && c.layer3.compactText && /^(?:CHAT_)?HANDOFF(?: |$)/.test(revivedTag)) {
    const omit = Array.isArray(c.layer3.omittedTopics) && c.layer3.omittedTopics.length && revivedTag.startsWith('CHAT_HANDOFF')
      ? `\n\n## Отброшенные темы (игнорировать из прошлого сжатия)\n${c.layer3.omittedTopics.map((t) => `- ${t}`).join('\n')}`
      : '';
    return lines[0] + '\n' + c.layer3.compactText + omit;
  }
  lines.push(`State: ${c.state} | Trust: ${c.epistemicStatus} | Kind: ${c.kind}${c.moduleTag ? ` | Module: ${c.moduleTag}` : ''}${c.parentTopicId ? ` | Parent: ${c.parentTopicId}` : ''}${c.pinned ? ' | PINNED' : ''}${c.lastSource ? ` | Source: ${c.lastSource}` : ''}`);
  if (c.layer3.goal) lines.push(`Goal: ${c.layer3.goal}`);
  // Render one clean primary body without repeating L2 Summary + paraphrased Full text + Canon facts.
  // Never drop novel facts, numbers, paths or unique narrative sentences.
  const body = c.layer3.derivedBody ? c.layer3.detail : c.layer3.fullText;
  const rawFacts = Array.isArray(c.layer3.canonFacts) ? c.layer3.canonFacts.filter((f) => f && f.text) : [];
  const novel = createStatementFilter();
  const structuredPrimary = rawFacts.length >= 2 && !c.layer3.checkpoint && !formatOpts?.explicitInspect;

  let emittedBody = '';
  let emittedFacts = [];
  if (structuredPrimary) {
    // Structured card: Canon facts (with full [F1]..[Fn] IDs) are the primary body;
    // keep only genuinely novel sentences from Full text not already covered by Canon facts.
    emittedFacts = rawFacts.filter((f) => novel(f.text));
    const factsRef = extractDedupeTokens(emittedFacts.map((f) => f.text).join(' '));
    if (body && body !== c.layer2Summary) {
      const novelBody = filterNovelBodySentences(body, factsRef);
      if (novelBody && novel(novelBody)) emittedBody = novelBody;
    }
    const primaryRef = extractDedupeTokens([emittedFacts.map((f) => f.text).join(' '), emittedBody].join(' '));
    if (c.layer2Summary && !(emittedBody && c.layer3.autoSummary) && !isRedundantAgainst(c.layer2Summary, primaryRef, 0.52) && novel(c.layer2Summary)) {
      lines.push(`Summary: ${c.layer2Summary}`);
    }
    if (emittedBody) lines.push(`Details: ${emittedBody}`);
    if (c.layer3.truncated) lines.push('[Legacy record: the missing original tail is unavailable.]');
    if (c.layer3.rationale && !isRedundantAgainst(c.layer3.rationale, primaryRef, 0.62)) lines.push(`Rationale: ${c.layer3.rationale}`);
    if (emittedFacts.length) {
      lines.push('Canon facts:');
      for (const f of emittedFacts) {
        lines.push(`  [${f.id}] ${f.text}`);
      }
    }
  } else {
    const showBody = body && body !== c.layer2Summary && novel(body);
    if (showBody && c.layer3.checkpoint) {
      novel(body.replace(/^- \*\*(?:\[[^\]\n]+\] )?(.+?)\*\* — /gm, '$1: ')
        .replace(/^- \*\*\[Заметка\]\*\* /gm, ''));
    }
    const facts = rawFacts.filter((f) => novel(f.text));
    const primaryRef = extractDedupeTokens([showBody ? body : '', facts.map((f) => f.text).join(' ')].join(' '));
    const hasPrimary = Boolean(showBody || facts.length);
    const summaryNovel = Boolean(c.layer2Summary) && (
      !hasPrimary
      || (!formatOpts?.explicitInspect && !(showBody && (c.layer3.autoSummary || c.layer3.checkpoint)) && !isRedundantAgainst(c.layer2Summary, primaryRef, 0.52))
      || (formatOpts?.explicitInspect && (!showBody || (!c.layer3.autoSummary && !c.layer3.checkpoint)))
    );
    if (summaryNovel && novel(c.layer2Summary)) lines.push(`Summary: ${c.layer2Summary}`);
    if (showBody) lines.push(`Full text: ${body}`);
    if (c.layer3.truncated) lines.push('[Legacy record: the missing original tail is unavailable.]');
    if (c.layer3.rationale && (formatOpts?.explicitInspect || !hasPrimary || !isRedundantAgainst(c.layer3.rationale, primaryRef, 0.62))) lines.push(`Rationale: ${c.layer3.rationale}`);
    if (facts.length) {
      lines.push('Canon facts:');
      for (const f of facts) {
        lines.push(`  [${f.id}] ${f.text}`);
      }
    }
  }
  if (c.layer3.adoptedBranch) {
    const ab = c.layer3.adoptedBranch;
    lines.push(`Adopted branch: ${ab.title}${ab.summary ? ` — ${ab.summary}` : ''}`);
    if (ab.pros?.length) lines.push(`  PRO: ${ab.pros.join('; ')}`);
    if (ab.cons?.length) lines.push(`  CON: ${ab.cons.join('; ')}`);
  }
  if (c.layer3.rejectedAlternatives.length) {
    lines.push('Rejected directives (do NOT re-propose without new evidence):');
    for (const r of c.layer3.rejectedAlternatives) {
      const flaw = r.cons?.length ? ` — Изъян: ${r.cons.join(', ')}` : '';
      const why = r.reason ? ` | Причина: ${r.reason}` : '';
      lines.push(`  - Отвергнуто: «${r.title}»${flaw}${why}`);
    }
  }
  const activeFailures = (c.layer3.scopedFailures || []).filter((f) => f && f.status === 'active');
  if (activeFailures.length) {
    lines.push('Scoped failure memory (module-bound — do NOT repeat until revisit condition is met):');
    for (const f of activeFailures) {
      const mod = f.module ? `[mod:${f.module}] ` : '';
      const rev = f.revisitWhen ? ` | revisit when: ${f.revisitWhen}` : '';
      lines.push(`  - ${mod}«${f.approach}» — why failed: ${f.whyFailed}${rev}`);
    }
  }
  if (c.layer3.sycophancyFlip) {
    const sf = c.layer3.sycophancyFlip;
    lines.push(`⚠ DISPUTED 180° FLIP (verify with physical proof!): was "${sf.originalClaim}" -> flipped to "${sf.flippedClaim}"`);
  }
  if (c.layer3.knownDefects.length) {
    const staleUnverified = (c.directStepsAgo ?? 0) > 12 && c.epistemicStatus !== 'user_canon';
    lines.push('Defects:');
    for (const d of c.layer3.knownDefects) {
      if (!d) continue;
      const st = d.status || 'open';
      const stLabel = (staleUnverified && st === 'open')
        ? `open · older ${c.directStepsAgo}t — verify live`
        : st;
      lines.push(`  - [${stLabel}] ${d.title}${d.resolutionNote ? ` (${d.resolutionNote})` : ''}`);
    }
  }
  const isClosedState = c.state === 'completed_archived' || c.state === 'superseded_archived' || c.state === 'rejected_obsolete';
  if (c.layer3.nextSteps.length && !isClosedState) {
    const staleNext = (c.directStepsAgo ?? 0) > 12 && c.epistemicStatus !== 'user_canon';
    lines.push(`${staleNext ? 'Historical next steps (older — verify if still open)' : 'Next steps'}: ${c.layer3.nextSteps.join(' -> ')}`);
  }
  if (c.links?.length) {
    const activeLinks = c.links.filter((l) => l.relation !== 'supersedes' && l.relation !== 'superseded_by');
    const supersededLinks = c.links.filter((l) => l.relation === 'supersedes');
    const fmtLink = (l) => {
      const rawT = titleMap?.get(l.topicId);
      const shortT = rawT ? ` «${rawT.length > 36 ? rawT.slice(0, 35) + '…' : rawT}»` : '';
      return `${l.relation}:${l.topicId}${shortT}`;
    };
    if (supersededLinks.length) {
      const supStr = supersededLinks.map((l) => {
        const rawT = titleMap?.get(l.topicId);
        const shortT = rawT ? ` «${rawT.length > 42 ? rawT.slice(0, 41) + '…' : rawT}»` : '';
        return `[${l.topicId}]${shortT} (why replaced: focusItemId="${l.topicId}")`;
      }).join('; ');
      lines.push(`Supersedes: ${supStr}`);
    }
    if (activeLinks.length) {
      lines.push(`Links: ${activeLinks.map(fmtLink).join(', ')}`);
    }
  }
  if (c.supersededBy) {
    const newerT = titleMap?.get(c.supersededBy);
    lines.push(`Superseded by: [${c.supersededBy}]${newerT ? ` «${newerT}»` : ''}`);
  }
  if (c.linkedFiles.length) {
    const annotated = annotateLinkedFiles(c.linkedFiles, formatOpts?.workspaceRoot, formatOpts?.fileCheckCache);
    lines.push(`Files: ${annotated.join(', ')}`);
  }
  if (c.linkedMedia.length) lines.push(`Media refs (use memory_media): ${c.linkedMedia.join(', ')}`);
  if (Array.isArray(c.sourceAnchors) && c.sourceAnchors.length) {
    lines.push(`Sources: ${c.sourceAnchors.length} original chat turn(s) linked (inspect via memory_showcase focusItemId="${c.topicId}")`);
  }
  // Revision notes can include replaced facts. They remain available in the
  // revision inspector, never in the current answer's factual context.
  return lines.join('\n');
}

const CHRONICLE_PLANES = ['plane1', 'plane2', 'plane3', 'archive'];

function topicSource(row) {
  const from = (row.last_session_uid || row.scope_session_uid || '').split(':')[0];
  return String(KNOWN_CHRONICLE_SOURCES.includes(row.last_source) ? row.last_source : from || row.last_source || '')
    .trim().toLowerCase();
}

// v1.12.1 could write a checkpoint without any provenance except the
// generated handoff header. Read-only compatibility: never infer ACLs from prose.
// Require an actual session in that exact project. Ignore arbitrary pasted UIDs.
function projectCheckpointHistory(db, rows) {
  const current = new Map(), prior = [];
  const lookup = db.prepare('SELECT 1 FROM sessions WHERE session_uid=? AND source=? AND project_key=?');
  for (const r of rows) {
    if (r.kind !== 'handoff' || r.scope_session_uid || r.project_key === 'global-unassigned') continue;
    let legacy = false;
    if (!r.last_session_uid && !r.last_source && r.title?.startsWith('Checkpoint: ') &&
        !safeJsonParse(r.source_anchors_json, []).length) {
      const [title, hint, header] = String(r.layer2_summary || '').split(/\r?\n/, 3);
      if (!title.startsWith('# Продолжение задачи: ') || !hint?.startsWith('> Продолжай работу с этой точки')) continue;
      const meta = /^> Проект: (?:\*\*.+?\*\* \()?\x60([^\x60]+)\x60\)? \| Источник: \*\*\[([a-z]+)\]\*\* \x60([^\x60]+)\x60(?: \||$)/u.exec(header || '');
      if (!meta || meta[1] !== r.project_key || !KNOWN_CHRONICLE_SOURCES.includes(meta[2]) ||
          !meta[3].startsWith(meta[2]+':') || !lookup.get(meta[3], meta[2], meta[1])) continue;
      r.last_session_uid = meta[3];
      r.last_source = meta[2];
      legacy = true;
    }
    if (!r.last_session_uid || r.state !== 'foreground_active') continue;
    if (!legacy && r.topic_id !== makeDeterministicHandoffId(r.last_session_uid)) continue;
    const key = JSON.stringify([r.project_key, r.last_session_uid]);
    if (legacy && !r.pinned && !(safeJsonParse(r.placement, [])?.[2] || safeJsonParse(r.layer3_json, {})?.manualPlacement)) {
      prior.push([key, r]);
    }
    const newest = current.get(key);
    if (!newest || newest.created_at < r.created_at || (newest.created_at === r.created_at && newest.topic_id < r.topic_id)) current.set(key, r);
  }
  for (const [key, r] of prior) {
    if (r !== current.get(key)) {
      r.state = 'superseded_archived';
      r.historicCheckpoint = true;
    }
  }
  return rows;
}

function fromSession(r, session) {
  if (!session) return false;
  if (r.scope_session_uid) return r.scope_session_uid === session;
  if (r.last_session_uid === session) return true;
  const anchors = safeJsonParse(r.source_anchors_json, []);
  return Array.isArray(anchors) && anchors.some(a => (a?.sessionUid || a?.session_uid) === session);
}

// Read only placement and filter fields across the visible project. Large facts,
// media, file arrays and the rest of layer 3 are loaded for the requested page.
function readPlacementRows(db, keys, session, query) {
  const project = keys.length ? projectKeysInClause('c.project_key', keys) : { sql: '1', params: [] };
  const rows = db.prepare(`
    SELECT c.topic_id, c.project_key, c.parent_topic_id, c.kind, c.state, c.pinned, c.epistemic_status,
      c.last_source, c.scope_session_uid, c.last_session_uid, c.updated_at, c.closed_at_turn,
      c.last_direct_touched_turn, c.last_touched_turn, c.touch_history_json,
      c.created_at, c.source_anchors_json,
      CASE WHEN ${query ? 1 : 0} OR c.kind = 'handoff' THEN c.title END AS title,
      CASE WHEN ${query ? 1 : 0} OR c.kind = 'handoff' THEN c.layer2_summary END AS layer2_summary,
      ${query ? "CASE WHEN json_valid(c.layer3_json) THEN json_extract(c.layer3_json, '$.fullText', '$.canonFacts', '$.goal', '$.nextSteps') END AS detail_search," : ''}
      CASE WHEN json_valid(c.layer3_json) THEN json_extract(c.layer3_json, '$.knownDefects', '$.parentTopicId', '$.manualPlacement') END AS placement
    FROM chronicle_topics c
    WHERE ${project.sql} AND (c.scope_session_uid = '' OR c.scope_session_uid = ?)
    ORDER BY c.pinned DESC, c.last_direct_touched_turn DESC, c.updated_at DESC, c.topic_id
  `).all(...project.params, session);
  projectCheckpointHistory(db, rows);
  // A projectless chat is never a shared workspace, even in the explicit "all"
  // view. Older records may predate scope_session_uid but have exclusive anchors.
  return rows.filter((r) => r.project_key !== 'global-unassigned' || (session && (
    r.scope_session_uid === session || (r.last_session_uid === session && allAnchorsMatchSession(r.source_anchors_json, session))
  )));
}

function placementCard(r) {
  const [defects, parent, manualPlacement] = safeJsonParse(r.placement, []) || [];
  return {
    topicId: r.topic_id,
    projectKey: r.project_key,
    parentTopicId: r.parent_topic_id || parent || '',
    kind: r.kind,
    state: r.state,
    pinned: Boolean(r.pinned),
    epistemicStatus: r.epistemic_status,
    lastSessionUid: r.last_session_uid,
    lastTouchedTurn: r.last_touched_turn,
    lastDirectTouchedTurn: r.last_direct_touched_turn || r.last_touched_turn,
    closedAtTurn: r.closed_at_turn,
    updatedAt: r.updated_at,
    touchHistory: safeJsonParse(r.touch_history_json, []),
    lastSource: r.last_source,
    layer3: { manualPlacement, historicCheckpoint: r.historicCheckpoint, knownDefects: defects?.length ? normalizeKnownDefects(defects) : [], canonFacts: [] },
  };
}

// Placement needs only parent relations. Use a single JSON parameter so large
// projects cannot exceed SQLite's host-parameter limit during classification.
function placementLinks(db, ids) {
  const parentByChild = new Map();
  if (ids.length) {
    const rows = db.prepare(`
      SELECT from_topic_id, to_topic_id FROM chronicle_links
      WHERE relation = 'subtopic_of' AND from_topic_id IN (SELECT value FROM json_each(?))
    `).all(JSON.stringify(ids));
    for (const r of rows) parentByChild.set(r.from_topic_id, r.to_topic_id);
  }
  return { parentByChild, bySeed: new Map() };
}

function readPageRevisions(db, ids, includeBody = false, limit = 5) {
  const revisions = new Map();
  // Promoting a branch keeps the same topic ID. Never include private audit
  // entries in the shared card or history from a former project.
  const rows = db.prepare(`
    SELECT topic_id, version, change_reason, actor, created_at${includeBody ? ', snapshot_json' : ''} FROM (
      SELECT r.topic_id, r.version, r.change_reason, r.actor, r.created_at${includeBody ? ', r.snapshot_json' : ''},
        row_number() OVER (PARTITION BY r.topic_id ORDER BY r.version DESC, r.id DESC) AS n
      FROM chronicle_revisions r JOIN chronicle_topics t ON t.topic_id = r.topic_id
      WHERE r.topic_id IN (SELECT value FROM json_each(?))
        AND CASE WHEN json_valid(r.snapshot_json) THEN
          json_extract(r.snapshot_json, '$.project_key') = t.project_key
          AND coalesce(json_extract(r.snapshot_json, '$.scope_session_uid'), '') = t.scope_session_uid
        ELSE 0 END
    ) WHERE n <= ? ORDER BY topic_id, n
  `).all(JSON.stringify(ids), limit);
  for (const { topic_id, snapshot_json, ...entry } of rows) {
    if (includeBody) {
      const snapshot = safeJsonParse(snapshot_json, {});
      const details = safeJsonParse(snapshot.layer3_json, {});
      entry.fullText = details.fullText ?? snapshot.layer2_summary ?? '';
      entry.title = snapshot.title || '';
      entry.layer2Summary = snapshot.layer2_summary || '';
      entry.facts = normalizeCanonFacts(details.canonFacts || []).map(f => f.text);
    }
    if (!revisions.has(topic_id)) revisions.set(topic_id, []);
    revisions.get(topic_id).push(entry);
  }
  return revisions;
}

function hydrateChroniclePage(db, pageItems, visibleIds, withRevisions) {
  const groups = { plane1: [], plane2: [], plane3: [], archive: [], quarantine: [] };
  if (!pageItems.length) return groups;
  const ids = pageItems.map(({ card }) => card.topicId);
  const rows = db.prepare(`
    SELECT c.*, p.label AS project_label FROM chronicle_topics c
    LEFT JOIN projects p ON p.project_key = c.project_key
    WHERE c.topic_id IN (SELECT value FROM json_each(?))
  `).all(JSON.stringify(ids));
  const details = new Map(rows.map((r) => [r.topic_id, r]));
  const links = expandLinkedTopics(db, ids).bySeed;
  const revisions = withRevisions ? readPageRevisions(db, ids, withRevisions === 'detail') : null;
  for (const { plane, card } of pageItems) {
    const r = details.get(card.topicId);
    const data = rowToCard({ ...r, state: card.state, last_source: card.lastSource,
      last_session_uid: card.lastSessionUid, historicCheckpoint: card.layer3.historicCheckpoint });
    const item = {
      ...card,
      ...data,
      projectLabel: decodeLabelSafe(r.project_label || r.project_key),
      parentTopicId: visibleIds.has(card.parentTopicId) ? card.parentTopicId : '',
      supersededBy: visibleIds.has(data.supersededBy) ? data.supersededBy : null,
      interruptedBy: visibleIds.has(data.interruptedBy) ? data.interruptedBy : null,
      links: (links.get(card.topicId) || []).filter((link) => visibleIds.has(link.topicId)),
      factCount: data.layer3.canonFacts.length,
      ...(revisions && { revisions: revisions.get(card.topicId) || [] }),
    };
    groups[plane].push(item);
    if (item.inQuarantine) groups.quarantine.push(item);
  }
  return groups;
}

/**
 * Lists Chronicle cards grouped cleanly by honest M05 v1.29/v1.30 step-based cooling:
 * - `plane1`: active focus (`0..3` direct steps), pinned rules, active handoff & radar-lifted cards
 * - `plane2`: cooled (`4..8` steps), parked/disputed, and auto-lifted parent context cards
 * - `plane3`: open radar (`9..15+` steps & deferred backlog — never forgotten until explicitly closed!)
 * - `archive`: 10-step quarantine (tagged `inQuarantine: true`) + deep archived/superseded cards
 */
export function listChronicleCardsByPlanes(db, opts = {}) {
  // Keep classification, hydration and visibility checks on one SQLite snapshot.
  db.exec('SAVEPOINT cm_chronicle_list');
  try { return readChroniclePage(db, opts); }
  finally { db.exec('RELEASE cm_chronicle_list'); }
}

function readChroniclePage(db, opts) {
  const scope = String(opts.viewScope || '').trim();
  const source = String(opts.viewSource || '').trim().toLowerCase();
  const query = String(opts.viewQuery || '').trim().toLowerCase();
  const plane = String(opts.viewPlane || '').trim();
  const pinnedOnly = opts.viewPinned === true || String(opts.viewPinned) === '1';
  const limit = Math.max(1, Math.min(300, Math.trunc(Number(opts.limit)) || 160));
  const offset = Math.max(0, Math.trunc(Number(opts.offset)) || 0);
  if ((scope && !['all', 'project', 'chat'].includes(scope))
      || (source && source !== 'all' && !KNOWN_CHRONICLE_SOURCES.includes(source))
      || (plane && plane !== 'all' && !CHRONICLE_PLANES.includes(plane))) {
    return { ok: false, error: 'Invalid Chronicle view filter.' };
  }
  const explicitView = Boolean(scope);
  let rawProj = String(opts.projectKey || opts.workspace || '').trim();
  if (!rawProj && explicitView) {
    rawProj = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ?').get(String(opts.sessionUid || ''))?.project_key
      || 'global-unassigned';
  }
  let resolvedProj = '';
  if (rawProj && rawProj !== 'all') {
    const hit = db.prepare(
      'SELECT project_key FROM projects WHERE project_key = ? OR LOWER(label) = LOWER(?) ORDER BY project_key = ? DESC LIMIT 1'
    ).get(rawProj, rawProj, rawProj);
    resolvedProj = hit ? hit.project_key : rawProj;
  }

  const policy = opts.policy || resolveChronicleMemoryPolicy(opts.cfg || null, {
    projectKey: resolvedProj,
    sessionUid: opts.sessionUid || '',
    hostSource: opts.hostSource,
    scope: opts.scope,
    includeExternal: opts.includeExternal,
    externalSources: opts.externalSources,
  });
  const session = String(policy.sessionUid || '').trim();
  const groupKeys = getLinkedProjectGroupKeys(db, resolvedProj);
  const rows = readPlacementRows(db, groupKeys, session, query);
  const isPrivate = (r) => Boolean(r.scope_session_uid || r.project_key === 'global-unassigned');
  const chat = rows.filter(r => fromSession(r, session)).length;
  const viewTotals = { all: rows.length, chat, project: rows.length - rows.filter(isPrivate).length };

  // Explicit management views inspect the project without changing what the
  // agent receives. Old callers still honor the configured injection policy.
  const candidates = explicitView ? rows : filterRowsByChroniclePolicy(
    policy.isChatIsolated && resolvedProj ? rows.filter((r) => r.project_key === resolvedProj) : rows, policy);
  const inScope = (r) => scope === 'project' ? !isPrivate(r) : scope !== 'chat' || fromSession(r, session);
  const visible = candidates.filter((r) => inScope(r) && (!source || source === 'all' || topicSource(r) === source));
  const visibleIds = new Set(visible.map((r) => r.topic_id));
  const searchIds = query && new Set(visible.filter((r) =>
    r.title.toLowerCase().includes(query) || r.layer2_summary.toLowerCase().includes(query) ||
    r.detail_search?.toLowerCase().includes(query)).map((r) => r.topic_id));
  const classified = classifyCardsIntoPlanes(db, candidates.map(placementCard), opts.cfg || null, {
    projectKey: resolvedProj, sessionUid: session, forUi: true, linkInfo: placementLinks(db, candidates.map((r) => r.topic_id)),
  });
  const full = {
    plane1: classified.plane1, plane2: classified.plane2, plane3: classified.plane3,
    archive: [...classified.quarantine, ...classified.archived],
  };
  // The toolbar reflects the active project's focus, independent of list filters.
  viewTotals.focus = full.plane1.length;
  const counts = { plane1: 0, plane2: 0, plane3: 0, quarantine: 0, archive: 0, pinned: 0, total: 0 };
  const items = [];
  let total = 0;
  for (const name of CHRONICLE_PLANES) {
    for (const entry of full[name]) {
      const card = entry.card || entry;
      if (!visibleIds.has(card.topicId) || (searchIds && !searchIds.has(card.topicId))) continue;
      if (card.pinned) counts.pinned++;
      else if (pinnedOnly) continue;
      counts[name]++;
      counts.total++;
      if (card.inQuarantine) counts.quarantine++;
      if (plane && plane !== 'all' && plane !== name) continue;
      if (total >= offset && items.length < limit) items.push({ plane: name, card });
      total++;
    }
  }
  const hasMore = offset + items.length < total;
  const page = { offset, limit, total, hasMore, nextOffset: hasMore ? offset + items.length : null };
  const groups = hydrateChroniclePage(db, items, visibleIds, explicitView);
  let selectedCard = null;
  if (explicitView && opts.cardId) {
    const permitted = new Set(candidates.map(r => r.topic_id));
    for (const name of CHRONICLE_PLANES) {
      const entry = full[name].find(x => (x.card || x).topicId === opts.cardId);
      if (!entry || !permitted.has(opts.cardId)) continue;
      const selected = hydrateChroniclePage(db, [{ plane: name, card: entry.card || entry }], permitted, 'detail');
      selectedCard = { ...selected[name][0], plane: name };
      // Resolve display labels lazily and only for this topic's allowed sessions.
      const refs = selectedCard.sourceAnchors;
      if (Array.isArray(refs) && refs.length) {
        const ids = [...new Set(refs.map(ref => ref?.sessionUid || ref?.session_uid).filter(Boolean))];
        const titles = new Map(db.prepare(
          'SELECT session_uid,title FROM sessions WHERE project_key=? AND session_uid IN (SELECT value FROM json_each(?))'
        ).all(selectedCard.projectKey, JSON.stringify(ids)).map(r => [r.session_uid, r.title]));
        selectedCard.sourceAnchors = refs.map(ref => {
          const uid = ref?.sessionUid || ref?.session_uid;
          if (!uid || !titles.has(uid)) return ref;
          if (uid !== session && (ref.privateSource || resolveChronicleMemoryPolicy(opts.cfg, {
            sessionUid: uid, projectKey: selectedCard.projectKey, hostSource: ref.source,
          }).isChatIsolated)) return { privateSource: true };
          return { ...ref, title: titles.get(uid) };
        });
      }
      break;
    }
  }

  const projects = listCleanProjects(db, { includeUnassigned: false, activeProjectKey: resolvedProj, limit: 80 });

  let filterProjectLabel = '';
  let siblingChatsCount = 0;
  const branchCardsCount = resolvedProj && resolvedProj !== 'global-unassigned' && session
    ? rows.filter((r) => r.project_key === resolvedProj && r.scope_session_uid === session && OPEN_STATES.has(r.state)).length
    : 0;
  let activeProjectLinked = [];
  let activeProjectMeta = null;
  const sourceCounts = Object.fromEntries(KNOWN_CHRONICLE_SOURCES.map((id) => [id, { sessions: 0, cards: 0 }]));
  for (const r of rows) {
    if (explicitView ? !inScope(r) : (isPrivate(r) || (policy.isChatIsolated && r.project_key !== resolvedProj))) continue;
    const k = topicSource(r);
    if (Object.hasOwn(sourceCounts, k)) sourceCounts[k].cards++;
  }
  if (resolvedProj) {
    const pRow = db.prepare('SELECT label, native_source, native_project_id, canonical_paths_json FROM projects WHERE project_key = ? LIMIT 1').get(resolvedProj);
    filterProjectLabel = decodeLabelSafe(pRow?.label || resolvedProj);
    let canonPaths = [];
    try { canonPaths = JSON.parse(pRow?.canonical_paths_json || '[]'); } catch {}
    activeProjectMeta = {
      projectKey: resolvedProj,
      label: filterProjectLabel,
      nativeSource: String(pRow?.native_source || ''),
      nativeProjectId: String(pRow?.native_project_id || ''),
      canonicalPaths: Array.isArray(canonPaths) ? canonPaths : [],
    };
    const countKeys = (explicitView || !policy.isChatIsolated) ? groupKeys : [resolvedProj];
    if (countKeys.length > 1) {
      const otherKeys = countKeys.filter((k) => k !== resolvedProj);
      const lkClause = projectKeysInClause('project_key', otherKeys);
      const rawLinked = db.prepare(`SELECT project_key AS projectKey, label, native_source AS nativeSource, is_ephemeral AS isEphemeral FROM projects WHERE ${lkClause.sql} AND coalesce(is_ephemeral, 0) = 0`)
        .all(...lkClause.params)
        .map((x) => ({ projectKey: x.projectKey, label: decodeLabelSafe(x.label), nativeSource: String(x.nativeSource || '') }));
      const nativeLabels = new Set(
        rawLinked.filter((x) => x.nativeSource).map((x) => x.label.toLowerCase())
      );
      if (filterProjectLabel) nativeLabels.add(filterProjectLabel.toLowerCase());
      const seenDisplay = new Set();
      activeProjectLinked = rawLinked.filter((x) => {
        // Suppress legacy path-hash duplicates (nativeSource === '') when a native project with same label already exists
        if (!x.nativeSource && nativeLabels.has(x.label.toLowerCase())) return false;
        const sig = `${x.nativeSource}:${x.label.toLowerCase()}`;
        if (seenDisplay.has(sig)) return false;
        seenDisplay.add(sig);
        return true;
      });
    }
    const sessPk = projectKeysInClause('project_key', countKeys);
    const projectless = resolvedProj === 'global-unassigned';
    const bySrcSess = db.prepare(`
      SELECT source, COUNT(*) AS n FROM sessions WHERE ${sessPk.sql}
        ${projectless ? 'AND session_uid = ?' : ''}
        AND coalesce(is_subagent, 0) = 0 AND coalesce(turn_count, 0) > 0 GROUP BY source
    `).all(...sessPk.params, ...(projectless ? [session] : []));
    for (const sr of bySrcSess) {
      const k = String(sr.source || '').toLowerCase();
      if (Object.hasOwn(sourceCounts, k)) sourceCounts[k].sessions = Number(sr.n || 0);
    }
    if (policy.isChatIsolated) {
      siblingChatsCount = 1;
    } else {
      const allowSet = new Set(policy.allowedSources);
      siblingChatsCount = bySrcSess
        .filter((sr) => allowSet.has(String(sr.source || '').toLowerCase()))
        .reduce((acc, sr) => acc + Number(sr.n || 0), 0);
    }
  }

  return {
    ok: true,
    filterProjectKey: resolvedProj || 'all',
    filterProjectLabel,
    activeProjectMeta,
    activeProjectLinked,
    branchCardsCount,
    siblingChatsCount,
    memoryPolicy: policy,
    policySig: buildPolicySignature(policy),
    sourceCounts,
    currentTurn: classified.currentTurn,
    counts,
    viewTotals,
    ...(opts.cardId && { selectedCard }),
    ...(explicitView && { lastProcessing: lastTurnReceipt(db, session, resolvedProj, new Set(candidates.map(r => r.topic_id))) }),
    ...(explicitView && Number.isInteger(opts.sourceAnchorIndex) && { sourceExcerpt: readCardSource(db, selectedCard, opts, session) }),
    page,
    ...groups,
    projects,
  };
}

// This Desktop build kept about 9.8 KB of UTF-8 hook text (including the
// headings) in its native record. Leave margin for host framing. The ceiling
// is a transport capability, not a limit on stored content or MCP drill-down.
export const HOOK_PLAN = Symbol('requestedChatPlan');
function hookTransport(host) {
  // Kiro CLI 3.6+ moves the tail to a file after 3,000 characters. Measure
  // conservatively in UTF-16 units and reserve the newline on stdout.
  if (host === 'kiro') return { limit: 2999, measure: value => value.length };
  return { limit: host === 'codex' ? 9400 : Infinity, measure: value => Buffer.byteLength(value) };
}

// Pack whole representations in relevance order. A lower-priority group can
// only use bytes left after the higher priority group was considered. Within
// a group first reserve a reference for every match, then add detail.
function emptyCoverage() {
  return { full: [], summary: [], reference: [], omitted: [] };
}

function mandatoryCard(c) {
  if (!c || CLOSED_STATES.has(c.state) || c.state === 'deferred_backlog' || c.epistemicStatus !== 'user_canon') return false;
  return /^(?:rule|rules|policy|[a-z0-9_-]+-(?:rule|rules|policy))$/i.test(String(c.moduleTag || ''))
    || (c.pinned && c.kind === 'decision' &&
      /(?:запрет|обязател|запрещ|никогда|без соглас|правил|регламент|инвариант|нельзя|строго|пропускать|\bmust\b|\bnever\b|\brequired\b|\brule\b|\bpolicy\b|\bforbid)/iu.test(c.title + ' ' + c.layer2Summary));
}

// A freshly approved checkpoint is the primary representation of this
// chat during restoration. Leave older overlapping material accessible by
// ID, without recording a full L3 delivery. Other chats, direct requests,
// later edits, rules and unresolved conflicts keep their normal priority.
function restoreReferences(checkpoint, entries, priority, corrections) {
  const refs = new Set();
  const words = text => String(text).toLowerCase().replace(/ё/g, 'е')
    .match(/[\p{L}\p{N}_]+(?:[./:-][\p{L}\p{N}_]+)*/gu) || [];
  const filler = new Set(['чего', 'составляет', 'составляют', 'которые', 'which', 'that', 'this']);
  const keys = text => words(text).filter(t => (t.length >= 4 && !filler.has(t)) || /\d/u.test(t)).map(t =>
    /^[а-я]{3}(?:ов|ы|и)$/u.test(t) ? t.slice(0, 3) :
      /^[а-я]{6,}$/u.test(t) ? t.replace(/(?:ого|ому|ами|ыми|ая|ый|ий|ое|ые|ой|ов|ах|ем|ом|ых|ия|ию|ие|у|а|и|е|ы|я|о|ь)$/u, '') : t);
  const approved = checkpoint.layer3.compactText;
  const present = new Set(keys(approved));
  const overlap = text => {
    const tokens = new Set(keys(text));
    let hits = 0;
    for (const word of tokens) {
      if (present.has(word)) hits++;
      else if (/\d|[./:_-]/u.test(word)) return false;
    }
    return hits >= 2 && hits * 3 >= tokens.size * 2;
  };
  const normalize = s => s.trim().replace(/[.。]$/u,'').replace(/\s+/gu, ' ');
  const statements = new Set(approved.replace(/^- \*\*.+?\*\* — /gm, '')
    .split(/(?<=[.!?。！？])\s+|\n+/u).map(normalize).filter(Boolean));
  const protectedWords = /(?<!\p{L})(?:не|без|нет|запрещ\p{L}*|никогда|нельзя|только|обязател\p{L}*|no|not|never|must|only|forbidden|without)(?!\p{L})/giu;
  const protectedTerms = text => new Set((text.toLowerCase().match(protectedWords) || [])
    .map(w => w.replace(/^(запрещ|обязател).+/u, '$1')));
  const constraints = protectedTerms(approved);
  // A value or a negation elsewhere in the handoff is not evidence for
  // this fact (e.g. different retention times for two queues).
  const evidence = approved.split(/(?<=[.!?。！？])\s+|\n+/u).filter(Boolean)
    .flatMap(line => /[,;]\s/u.test(line) ? [line, ...line.split(/[,;]\s+/u)] : [line])
    .map(line => {
      const polarity = protectedTerms(line);
      return { tokens:new Set(keys(line)), polarity, negated:[...polarity].some(w =>
        /^(?:не|нет|никогда|нельзя|запрещ|no|not|never|forbidden)$/u.test(w)) };
    });
  const supported = unit => {
    if (statements.has(normalize(unit))) return true;
    if (!overlap(unit)) return false;
    const tokens = [...new Set(keys(unit))];
    const polarity = [...protectedTerms(unit)];
    const numbers = tokens.filter(t => /\d/u.test(t));
    return evidence.some(line => numbers.every(n => line.tokens.has(n)) &&
      polarity.every(w => line.polarity.has(w)) &&
      (polarity.length || !line.negated) &&
      tokens.filter(t => line.tokens.has(t)).length * 2 >= tokens.length);
  };
  const covered = unit => typeof unit === 'string' &&
    (supported(unit) || unit.split(/[,;]\s+/u).every(supported));
  for (const {card, revived} of entries) {
    const l3 = card.layer3;
    if (revived || card.pinned || mandatoryCard(card) || priority.has(card.topicId) || corrections.has(card.topicId) ||
        card.projectKey !== checkpoint.projectKey || card.lastSessionUid !== checkpoint.lastSessionUid ||
        card.updatedAt > checkpoint.updatedAt || card.lastDirectTouchedTurn > checkpoint.lastDirectTouchedTurn ||
        (card.sourceAnchors.length && !allAnchorsMatchSession(card.sourceAnchors, checkpoint.lastSessionUid)) ||
        CLOSED_STATES.has(card.state) || card.epistemicStatus === 'disputed' || l3.truncated ||
        card.linkedFiles.length || card.linkedMedia.length || l3.knownDefects.length || l3.sycophancyFlip ||
        l3.disputedPositions.length || l3.rejectedAlternatives.length) continue;
    const body = l3.fullText || card.layer2Summary;
    const units = [...l3.canonFacts.map(f => f.text), ...l3.nextSteps];
    const exact = body && statements.has(normalize(body));
    if (!exact && (!units.length || !overlap(card.title) || !overlap(body))) continue;
    if (!units.every(covered)) continue;
    // Free-form edits can include a new instruction not represented in
    // canonFacts. A long duplicated paragraph must not hide that sentence.
    if (!exact && !body.split(/(?<=[.!?。！？])\s+|\n+/u).filter(Boolean).every(covered)) continue;
    if ([...protectedTerms(body + ' ' + units.join(' '))].some(w => !constraints.has(w))) continue;
    refs.add(card.topicId);
  }
  return refs;
}

const RESTORE_RANK = 0.75; // after corrections and project rules, ahead of transient radar hits
function hookRank({ card, label = '' }) {
  if (mandatoryCard(card)) return 0.5;
  if (/^CHECKPOINT_CORRECTION/.test(label)) return 0;
  if (label === 'CHAT_HANDOFF') return RESTORE_RANK;
  if (/^(RADAR_FOCUS|RADAR_LIFTED|REVIVED_FROM_ARCHIVE|FOCUS_REFRESH)/.test(label)) return 1;
  if (/^(RADAR_P|REVIVED_P|PARENT_CONTEXT|UPDATED)/.test(label)) return 2;
  if (label === 'HANDOFF' || label === 'CURRENT_CHAT') return 2;
  if (card.pinned) return 3;
  return 4;
}

function checkpointEvidence(item, left, cost, overflowFile = '') {
  const facts = item.card.layer3.canonFacts.map(f => '- ' + f.text);
  const omitList = Array.isArray(item.card.layer3.omittedTopics) && item.card.layer3.omittedTopics.length
    ? '\nOmitted/ignored topics (do not pull back from prior summary): ' + item.card.layer3.omittedTopics.join('; ') + '.'
    : '';
  const fileNote = overflowFile
    ? `\nFull approved Smart Compact context exceeds the hook size limit and is saved verbatim at "${overflowFile}". Read that file first before answering.`
    : '';
  const header = item.titleLine + ' [CHAT_HANDOFF]\n';
  if (!facts.length) return fileNote ? (header.trimEnd() + omitList + fileNote) : '';
  const all = header + facts.join('\n') + omitList + fileNote;
  if (cost(all) <= left) return all;
  // Never cut a statement in half. Count what did not fit and provide the
  // exact recovery route even when a single large fact exhausts the pipe.
  const note = count => '\nMissing facts: ' + count + '. See memory_showcase(focusItemId="' + item.card.topicId + '").' + fileNote;
  let remaining = left - cost(header + omitList + note(facts.length));
  const useOmit = remaining >= 0 ? omitList : '';
  if (!useOmit) remaining = left - cost(header + note(facts.length));
  const included = [];
  for (const fact of facts) {
    const size = cost(fact);
    if (size > remaining) continue;
    remaining -= size;
    included.push(fact);
  }
  if (included.length) return header + included.join('\n') + useOmit + note(facts.length - included.length);
  return fileNote && cost(header.trimEnd() + useOmit + fileNote) <= left ? (header.trimEnd() + useOmit + fileNote) : '';
}

function packHookCards({limit,measure}, items, titleMap, { delta = false, note = '', extras = [], exact = null, checkpointOverflowFile = '', detailShare = 0.55 } = {}) {
  const header = '# CrossMem ' + (delta ? 'Memory Delta' : 'Project Memory') +
    '\n> Latest user instructions take precedence. Verify unverified facts. Use memory_showcase(focusItemId="ID") for full cards. If important details are missing, load them together with memory_showcase(focusItemIds=["ID", ...]) before relying on a reference.' + note;
  const blocks = [header];
  const coverage = emptyCoverage();
  const seen = new Set();
  const byPriority = new Map();
  for (const item of [...items].sort((a, b) => hookRank(a) - hookRank(b)
    || Number(mandatoryCard(b.card)) - Number(mandatoryCard(a.card)))) {
    if (seen.has(item.card.topicId)) continue;
    seen.add(item.card.topicId);
    const rank = Math.min(hookRank(item), 3);
    if (!byPriority.has(rank)) byPriority.set(rank, []);
    byPriority.get(rank).push({ ...item, bytes: 0, text: '', kind: 'omitted' });
  }
  const footer = n => 'Additional entries: ' + n + '. Use memory_search or memory_showcase for the full map.';
  const cost = s => measure(s) + 2;
  let left = limit - measure(header) - cost(footer(seen.size + extras.length));
  function put(item, raw, kind) {
    const text = renderForAgent(raw);
    const bytes = cost(text);
    if (bytes - item.bytes > left) return false;
    left += item.bytes - bytes;
    Object.assign(item, { bytes, text, kind });
    return true;
  }
  for (const [rank, group] of byPriority) {
    // Compete on byte cost, not card count. A list of bare titles must
    // never consume the space needed to state the decision itself.
    for (const item of group) {
      const prefix = rank === 0 ? 'CHECKPOINT_CORRECTION ' : '';
      item.idLine = prefix + '- [' + item.card.topicId + ']';
      item.titleLine = item.idLine + ' ' + item.card.title;
      const { card, label, level } = item;
      if (label === 'CHAT_HANDOFF') item.brief = checkpointEvidence(item, left, cost, checkpointOverflowFile);
      if (mandatoryCard(card)) {
        const rule = card.layer2Summary || card.layer3.canonFacts.map(f => f.text).join(' ');
        if (rule) item.brief = item.idLine + ' Rule: ' + rule;
      } else if (!item.brief && (level >= 2 || card.pinned) && card.layer2Summary && card.layer2Summary.length <= 1600) {
        item.brief = item.titleLine + '\n  Summary: ' + card.layer2Summary;
      }
      // Bare IDs only help if the caller already knows which topic they
      // refer to. Preserve the full-map fallback for explicit bulk requests.
      item.mayUseId = exact ? exact.has(card.topicId)
        : rank < 3 && label !== 'CURRENT_CHAT' && !label.endsWith('HANDOFF');
    }
    const briefSize = item => item.brief ? cost(item.brief) : 0;
    const fit = group.find(item => item.brief && briefSize(item) <= left);
    const reserve = fit ? Math.max(briefSize(fit), Math.min(Math.floor(left * 0.4),
      group.reduce((total, item) => total + briefSize(item), 0))) : 0;
    const titlesFit = group.reduce((total,item) => total + cost(item.titleLine), 0) <= left - reserve;
    const baseline = item => !titlesFit && (item.mayUseId || item.card.pinned) ? item.idLine : item.titleLine;
    const baselineBytes = group.reduce((total, item) => total + cost(baseline(item)), 0);
    // Explicit direct hits and pins retain a route to every topic whenever
    // feasible, even if that leaves less room for detailed descriptions.
    const preserveAll = baselineBytes <= left - (fit ? briefSize(fit) - cost(baseline(fit)) : 0);
    for (const item of group) {
      if (!preserveAll && left - cost(baseline(item)) < reserve) continue;
      put(item, baseline(item), 'reference');
    }
    // Let a high-confidence match carry complete evidence where it fits.
    // Allocate a share of spare space by size, never by a number of topics.
    if (rank === 1 && preserveAll) {
      const share = Math.max(0.35, Math.min(0.75, Number(detailShare) || 0.55));
      const detailBudget = left * share;
      let spent = 0;
      for (const item of group) {
        if (item.level < 2) continue;
        const full = formatL3Block(item.card, item.label, titleMap);
        const extra = cost(renderForAgent(full)) - item.bytes;
        if (spent + extra <= detailBudget && put(item, full, 'full')) spent += extra;
      }
    }
    for (const item of group) {
      if (item.kind !== 'full' && item.brief) put(item, item.brief, 'summary');
    }
    for (const item of group) {
      if (item.kind === 'full') continue;
      if (item.kind === 'summary') {
        const {card, label} = item;
        if (mandatoryCard(card)) put(item, item.brief.replace(item.idLine, () => item.titleLine), 'summary');
        else if (label !== 'CHAT_HANDOFF') put(item, formatL2Block(card, label), 'summary');
      } else if (!put(item, item.titleLine, 'reference') && !item.text && item.mayUseId) {
        put(item, item.idLine, 'reference');
      }
    }
    for (const item of group) {
      const { card, label, level } = item;
      // Keep room for directly matched topics after carrying the rules.
      if ((level === 3 || (level === 2 && rank === 1)) && !(mandatoryCard(card) && item.kind === 'summary'
          && (byPriority.has(1) || byPriority.has(RESTORE_RANK)))) {
        const full = put(item, formatL3Block(card, label, titleMap), 'full');
        if (!full && label === 'CHAT_HANDOFF' && card.layer3.compactText) {
          put(item, '### [' + card.topicId + ']\n' + card.layer3.compactText, 'full');
        }
      }
      if (item.text) blocks.push(item.text);
      coverage[item.kind].push(card.topicId);
    }
  }
  let omitted = coverage.omitted.length;
  for (const block of extras) {
    const text = renderForAgent(block);
    if (cost(text) > left) omitted++;
    else { blocks.push(text); left -= cost(text); }
  }
  if (omitted) blocks.push(footer(omitted));
  return { rendered: blocks.join('\n\n'), full: new Set(coverage.full), coverage };
}

/**
 * Build the 3-plane Chronicle Showcase (`DOC-REV-CHRONICLER-V30`):
 * - Supports lazy single-card L3 drill-down via `focusItemId`
 * - Preserves ALL open topics (at least Layer 1 line — zero accidental forgetting!)
 * - Applies ephemeral Pre-Turn Radar archive revivals with transparency notes & parent-on-P2
 * - Adaptive preset token budgets: compact (~1.4K) | balanced (~3.5K, default) | deep (~7K)
 */
export function buildChronicleShowcase(db, cfg, params = {}) {
  if (Array.isArray(params.focusItemIds)) {
    const ids = [...new Set(params.focusItemIds.map(id => String(id).trim()).filter(Boolean))];
    const blocks = [];
    for (const focusItemId of ids) {
      const hit = buildChronicleShowcase(db, cfg, { ...params, focusItemIds: undefined, focusItemId });
      // The same visibility check is performed for every ID, even when the
      // caller supplied a reference from an older, less restrictive scope.
      if (hit.ok) blocks.push(hit.rendered);
    }
    if (!blocks.length) return { ok: false, error: 'No accessible topics in this scope.' };
    const rendered = blocks.join('\n\n');
    return { ok: true, mode:'focus_many', rendered, approxTokens:estimateTokens(rendered) };
  }
  if (params.focusItemId) {
    const row = db.prepare('SELECT * FROM chronicle_topics WHERE topic_id = ?').get(String(params.focusItemId).trim());
    if (!row) return { ok: false, error: `Topic not found: ${params.focusItemId}` };
    const callerSess = String(params.sessionUid || '').trim();
    const sessionKey = callerSess && db.prepare('SELECT project_key FROM sessions WHERE session_uid=?').get(callerSess)?.project_key;
    const requested = String(params.workspace || params.projectKey || '').trim();
    const workspaceKey = requested && requested !== 'all'
      ? db.prepare('SELECT project_key FROM projects WHERE project_key=? OR LOWER(label)=LOWER(?) ORDER BY project_key=? DESC LIMIT 1')
        .get(requested, requested, requested)?.project_key || resolveProjectKey(requested, {skipGit:true}).projectKey
      : '';
    const baseKey = sessionKey || workspaceKey || row.project_key;
    const policy = params.policy || resolveChronicleMemoryPolicy(cfg, { projectKey: baseKey,
      sessionUid: callerSess, hostSource: params.hostSource || callerSess.split(':')[0],
      scope: ['chat','session'].includes(params.scope) ? 'chat' : undefined,
      forceScope: params.forceScope, includeExternal: params.includeExternal, externalSources: params.externalSources });
    const allowedKeys = new Set(policy.isChatIsolated ? [baseKey] : getLinkedProjectGroupKeys(db, baseKey));
    const permitted = r => !!r && allowedKeys.has(r.project_key) && filterRowsByChroniclePolicy([r], policy).length > 0;
    if (!permitted(row)) return { ok: false, error: 'Topic is outside the current memory scope.' };
    const card = rowToCard(row);
    const curProjTurn = Math.max(0, nextProjectTurnSeq(db, card.projectKey) - 1);
    card.directStepsAgo = Math.max(0, curProjTurn - (card.lastDirectTouchedTurn || card.lastTouchedTurn || 0));
    const exp = expandLinkedTopics(db, [card.topicId]);
    const rawLinks = exp.bySeed.get(card.topicId) || [];
    const checkLink = db.prepare('SELECT project_key, scope_session_uid, last_source, last_session_uid, source_anchors_json FROM chronicle_topics WHERE topic_id = ?');
    const allowedLink = id => !id || permitted(checkLink.get(id));
    card.links = rawLinks.filter(l => allowedLink(l.topicId));
    if (!allowedLink(card.parentTopicId)) card.parentTopicId = '';
    if (!allowedLink(card.supersededBy)) card.supersededBy = null;
    if (!allowedLink(card.interruptedBy)) card.interruptedBy = null;
    const revisions = readPageRevisions(db, [card.topicId], false, 12).get(card.topicId) || [];
    const links = db.prepare(
      'SELECT from_topic_id, to_topic_id, relation, note FROM chronicle_links WHERE from_topic_id = ? OR to_topic_id = ?'
    ).all(card.topicId, card.topicId).filter(link => allowedLink(
      link.from_topic_id === card.topicId ? link.to_topic_id : link.from_topic_id));
    const rendered = renderForAgent(formatL3Block(card, '', null, { explicitInspect: true }));
    return {
      ok: true,
      mode: 'focus_l3',
      card,
      revisions,
      links,
      rendered,
      approxTokens: estimateTokens(rendered),
    };
  }

  const scope = String(params.scope || 'project').toLowerCase();
  const preset = PRESET_CHAR_BUDGETS[params.preset] ? params.preset : (cfg?.showcasePreset || 'balanced');
  const charBudget = PRESET_CHAR_BUDGETS[preset] || PRESET_CHAR_BUDGETS.balanced;
  const planesCfg = cfg?.planes || {};
  const quarantineSteps = Number(planesCfg.completedQuarantineSteps ?? 10);
  const parallelHours = Number(planesCfg.parallelChatHours ?? 24);

  let projectKey = '';
  const rawWs = String(params.workspace || params.projectKey || '').trim();
  if (rawWs && rawWs !== 'all') {
    const direct = db.prepare(
      'SELECT project_key FROM projects WHERE project_key = ? OR LOWER(label) = LOWER(?) LIMIT 1'
    ).get(rawWs, rawWs);
    projectKey = direct ? direct.project_key : resolveProjectKey(rawWs, { skipGit: true }).projectKey;
  } else if (params.sessionUid) {
    const s = db.prepare('SELECT project_key FROM sessions WHERE session_uid = ?').get(params.sessionUid);
    if (s?.project_key) projectKey = s.project_key;
  }

  const policy = params.policy || resolveChronicleMemoryPolicy(cfg, {
    projectKey,
    sessionUid: params.sessionUid || '',
    hostSource: params.hostSource,
    scope: (params.scope === 'chat' || params.scope === 'session') ? 'chat' : undefined,
    forceScope: params.forceScope,
    includeExternal: params.includeExternal,
    externalSources: params.externalSources,
  });
  const allowedSrcSet = new Set(policy.allowedSources);

  const scGroupKeys = (projectKey && !policy.isChatIsolated)
    ? getLinkedProjectGroupKeys(db, projectKey)
    : (projectKey ? [projectKey] : []);
  const parallelCutoff = new Date(Date.now() - parallelHours * 3600e3).toISOString();
  const parPk = scGroupKeys.length ? projectKeysInClause('project_key', scGroupKeys) : null;
  const rawParallelRows = policy.isChatIsolated
    ? []
    : (parPk
        ? db.prepare(`
            SELECT session_uid, source, title, git_branch, originator, last_activity_at, turn_count, project_key
            FROM sessions
            WHERE ${parPk.sql} AND is_subagent = 0 AND source != 'knowledge' AND last_activity_at >= ? AND session_uid != ?
            ORDER BY last_activity_at DESC LIMIT 12
          `).all(...parPk.params, parallelCutoff, params.sessionUid || '')
        : db.prepare(`
            SELECT session_uid, source, title, git_branch, originator, last_activity_at, turn_count, project_key
            FROM sessions
            WHERE is_subagent = 0 AND source != 'knowledge' AND last_activity_at >= ?
            ORDER BY last_activity_at DESC LIMIT 12
          `).all(parallelCutoff));
  const parallelRows = rawParallelRows.filter(r => {
    const src = String(r.source || '').toLowerCase();
    if (!policy.allSourcesEnabled && KNOWN_CHRONICLE_SOURCES.includes(src) && !allowedSrcSet.has(src)) return false;
    return !resolveChronicleMemoryPolicy(cfg, { projectKey: r.project_key || projectKey,
      sessionUid: r.session_uid, hostSource: src }).isChatIsolated;
  });

  if (scope === 'active-chats') {
    const lines = parallelRows.length
      ? parallelRows.map((r) => `- [${r.source}] ${r.title || r.session_uid} (${r.turn_count} turns, branch:${r.git_branch || '-'}, updated:${r.last_activity_at.slice(0, 16)}) -> ${r.session_uid}`)
      : ['(No parallel active chats in the last 24h)'];
    const rendered = sanitizePromptTags(`## Parallel Active Chats (${parallelHours}h)\n` + lines.join('\n'));
    return {
      ok: true,
      mode: 'active-chats',
      projectKey,
      parallelChats: parallelRows,
      rendered,
      approxTokens: estimateTokens(rendered),
    };
  }

  const where = [];
  const args = [];
  if (scGroupKeys.length) {
    const pkW = projectKeysInClause('project_key', scGroupKeys);
    where.push(pkW.sql);
    args.push(...pkW.params);
  }
  if (params.module) { where.push('LOWER(module_tag) = LOWER(?)'); args.push(String(params.module)); }
  const rawAllRows = db.prepare(`
    SELECT * FROM chronicle_topics
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY last_direct_touched_turn DESC, last_touched_turn DESC, updated_at DESC, topic_id
  `).all(...args);
  const allowedRows = filterRowsByChroniclePolicy(rawAllRows, policy);
  // Source filters apply to validated legacy origins too. They can only narrow
  // the records that already passed the original scope check.
  const allRows = filterRowsByChroniclePolicy(projectCheckpointHistory(db, allowedRows), policy);

  const cards = allRows.map(rowToCard);
  const allCardById = new Map(cards.map((c) => [c.topicId, c]));
  const supersededMap = new Map();
  for (const c of cards) {
    if (c.state === 'superseded_archived' && c.supersededBy) {
      supersededMap.set(c.topicId, {
        supersededBy: c.supersededBy,
        oldTitle: c.title || '',
        oldFactIds: Array.isArray(c.layer3?.canonFacts) ? c.layer3.canonFacts.map((f) => f?.id).filter(Boolean).slice(0, 16) : [],
        hadAdoptedBranch: Boolean(c.layer3?.adoptedBranch?.title),
        hadNextSteps: Array.isArray(c.layer3?.nextSteps) && c.layer3.nextSteps.length > 0,
        hadFiles: Array.isArray(c.linkedFiles) && c.linkedFiles.length > 0,
        successorCard: allCardById.get(c.supersededBy) || null,
      });
    }
  }
  const workspaceRoot = resolveProjectWorkspaceRoot(db, params, scGroupKeys);
  const fileCheckCache = new Map();
  const fmtOpts = workspaceRoot ? { workspaceRoot, fileCheckCache } : null;
  const titleMap = new Map(cards.map((c) => [c.topicId, c.title]));
  const classifiedPlanes = classifyCardsIntoPlanes(db, cards, cfg, {
    projectKey, sessionUid: params.sessionUid || '',
    forUi: false,
    radarOverride: params.radarOverride || null,
  });
  const allHandoffs = classifiedPlanes.handoffs.filter(h => !policy.isChatIsolated ||
    h.scopeSessionUid === policy.sessionUid).sort((a, b) =>
      Number(b.lastSessionUid === policy.sessionUid) - Number(a.lastSessionUid === policy.sessionUid));
  const { quarantine, archived: archivedToc, radarExcluded = [] } = classifiedPlanes;
  const cpDiff = (params.checkpointDiff && typeof params.checkpointDiff === 'object') ? params.checkpointDiff : null;
  const cpCoveredSet = new Set(Array.isArray(cpDiff?.coveredIds) ? cpDiff.coveredIds : []);
  const cpContradictionSet = new Set(Array.isArray(cpDiff?.contradictionIds) ? cpDiff.contradictionIds : []);
  // A project's map is not an answer to every question. Keep the complete
  // allowed map for navigation and invalidation, but send only the ranked
  // subject, live dependencies, explicit pins, rules and corrections.
  // No selection is applied to the inspector, MCP or a compaction restore.
  const targeted = params.transportHost && params.radarOverride?.targeted === true;
  const selection = targeted ? new Set([...(params.radarOverride.activated || []), ...cpContradictionSet]) : null;
  const exact = targeted ? new Set(params.radarOverride.exactActivated || []) : null;
  const selected = (card, revived) => {
    if (!selection || selection.has(card.topicId)) return true;
    if (CLOSED_STATES.has(card.state)) return false;
    if (!card.pinned && !mandatoryCard(card) && !/^RADAR_P[23]$/.test(revived)) return false;
    selection.add(card.topicId);
    return true;
  };
  const restoring = params.transportHost && params.stablePrefix && (params.restoreSession ||
    (preset === 'balanced' && !params.radarOverride));
  const chatHandoff = h => Boolean(params.stablePrefix && params.transportHost && policy.sessionUid &&
    h.lastSessionUid === policy.sessionUid);
  const cpTsMs = Number(params.checkpointTsMs || 0);
  const isStaleCheckpointHandoff = (card) => Boolean(
    cpTsMs > 0
    && card?.layer3?.checkpoint
    && !card.pinned
    && card.updatedAt
    && Number.isFinite(Date.parse(card.updatedAt))
    && (cpTsMs - Date.parse(card.updatedAt)) > 15 * 60_000
  );
  const activeHandoffs = allHandoffs.filter((card) => !isStaleCheckpointHandoff(card));
  const ownsCheckpoint = activeHandoffs.some(h => chatHandoff(h) && h.layer3.checkpoint);
  // A later "continue" must not inject a sibling's task just because its
  // checkpoint was (correctly) absent from the restore receipt.
  const eligibleHandoffs = !restoring && !ownsCheckpoint ? activeHandoffs : activeHandoffs.filter(card =>
    chatHandoff(card) || card.pinned || !card.layer3.checkpoint || (!restoring && selection?.has(card.topicId)));
  const handoffs = eligibleHandoffs.filter(card => selected(card, ''));
  const plane1 = classifiedPlanes.plane1.filter(({card,revived}) => selected(card,revived));
  const [plane2, plane3] = [classifiedPlanes.plane2, classifiedPlanes.plane3].map(plane =>
    plane.filter(item => {
      if (!selected(item.card, item.revived)) return false;
      if ((!targeted && !restoring) || !mandatoryCard(item.card)) return true;
      plane1.push(item); // A live constraint needs substance even when parked.
      return false;
    }));

  const priority = new Map((params.priorityIds || []).map((id,i) => [id,i]));
  const approvedCheckpoint = restoring && handoffs.find(h => chatHandoff(h) && h.layer3.checkpoint && h.layer3.compactText);
  const restoreRefs = approvedCheckpoint
    ? restoreReferences(approvedCheckpoint, [...plane1, ...plane2], priority, cpContradictionSet) : new Set();
  const rankId = c => (targeted || restoring) && mandatoryCard(c) ? -1 : priority.get(c.topicId) ?? Infinity;
  plane1.sort((a,b) => rankId(a.card) - rankId(b.card));
  const sections = [];
  let usedChars = 0;
  const pushSection = (title, items) => {
    if (!items.length) return;
    const block = `${title}\n${items.join('\n')}`;
    sections.push(block);
    usedChars += block.length;
  };

  let coverage = emptyCoverage();
  const recorded = new Set();
  const record = (card, block) => {
    if (!recorded.has(card.topicId)) {
      recorded.add(card.topicId);
      const level = !block ? 'omitted' : block.startsWith('### [') ? 'full'
        : block.includes('\n  Summary: ') ? 'summary' : 'reference';
      coverage[level].push(card.topicId);
    }
    return block;
  };
  const isCompact = preset === 'compact';
  const topicCount = Math.max(1, Number(params.subQueryCount || 1));
  const maxDynamicHard = params.transportHost === 'codex' ? 3400 : 12000;
  const dynamicSoft = Math.min(maxDynamicHard, Math.max(1800, 1000 + topicCount * 850));
  const dynamicHard = Math.min(maxDynamicHard, Math.max(2600, 1600 + topicCount * 1000));
  const hardBudget = Number(params.hardTokenBudget || (isCompact ? dynamicHard : charBudget));
  let priorDetailTokens = 0;
  function includeDetail(c, label) {
    const detail = formatL3Block(c, label, titleMap, fmtOpts);
    const cost = estimateTokens(detail);
    if (cost + priorDetailTokens > hardBudget) return formatPointer(c, label);
    priorDetailTokens += cost;
    injectedVersions[c.topicId] = buildCardMaterialHash(c);
    return detail;
  }
  const stablePrefix = Boolean(params.stablePrefix);
  const injectedVersions = {};
  const tocMap = {};
  const recordToc = (c) => { tocMap[c.topicId] = `${c.title}|${c.state}|${c.epistemicStatus}`; };
  for (const h of allHandoffs) recordToc(h);
  for (const plane of [classifiedPlanes.plane1, classifiedPlanes.plane2, classifiedPlanes.plane3]) {
    for (const x of plane) recordToc(x.card);
  }
  const epOrder = (ep) => (ep === 'user_canon' ? 0 : ep === 'verified' ? 1 : ep === 'unverified' ? 2 : 3);
  const orderedP3All = [...plane3].sort((a, b) => {
    const rA = a.revived ? 0 : (a.card.pinned ? 1 : (countOpenDefects(a.card) > 0 ? 2 : (a.card.state === 'deferred_backlog' ? 4 : 3)));
    const rB = b.revived ? 0 : (b.card.pinned ? 1 : (countOpenDefects(b.card) > 0 ? 2 : (b.card.state === 'deferred_backlog' ? 4 : 3)));
    if (rA !== rB) return rA - rB;
    const eDiff = epOrder(a.card.epistemicStatus) - epOrder(b.card.epistemicStatus);
    if (eDiff !== 0) return eDiff;
    return (a.card.directStepsAgo ?? 999) - (b.card.directStepsAgo ?? 999);
  });
  if (handoffs.length) {
    let bytes = 0;
    const hBlocks = handoffs.map(h => {
      const detail = chatHandoff(h) && restoring ? formatL3Block(h, 'HANDOFF', titleMap)
        : isCompact || chatHandoff(h) ? includeDetail(h, 'HANDOFF') : formatL2Block(h, 'HANDOFF');
      if (chatHandoff(h) && restoring) {
        priorDetailTokens += estimateTokens(detail);
        injectedVersions[h.topicId] = buildCardMaterialHash(h);
        bytes += detail.length;
        return record(h, detail);
      }
      if (!isCompact && bytes + detail.length > charBudget) {
        delete injectedVersions[h.topicId];
        return record(h, chatHandoff(h) ? formatL2Block(h, 'HANDOFF') : formatPointer(h, 'HANDOFF'));
      }
      bytes += detail.length;
      return record(h, detail);
    });
    pushSection('## Active Cross-IDE Handoffs', hBlocks);
  }

  if (Array.isArray(params.proactiveHints) && params.proactiveHints.length) {
    const hintLines = params.proactiveHints.slice(0, 4).map((h) => {
      const mod = h.moduleTag ? `в модуле \`${h.moduleTag}\`` : 'в проекте';
      const rev = h.revisitWhen ? ` (условие пересмотра: ${h.revisitWhen})` : '';
      if (h.kind === 'pinned_rule') {
        return `- **[${h.topicId}]** (закреплённое правило): «${h.approach}». Причина: ${h.reason}. Перед выполнением мягко уточни у пользователя: «${mod} закреплено правило «${h.approach}». Хочешь сделать исключение (обновить правило) или следуем ему?»`;
      }
      return `- **[${h.topicId}]** «${h.approach}»: ${h.reason}${rev}. Перед тем как выполнять, мягко уточни у пользователя: «Раньше ${mod} мы отказались от «${h.approach}» из-за: ${h.reason}. Обстоятельства изменились (обновить память) или идём по старому решению?»`;
    });
    pushSection('## ⚠ Proactive Contradiction & Failure Guard', hintLines);
  }

  if (cpContradictionSet.size) {
    const corrBlocks = [];
    for (const x of [...plane1, ...plane2, ...plane3]) {
      if (!cpContradictionSet.has(x.card.topicId)) continue;
      corrBlocks.push(record(x.card, includeDetail(x.card, 'CHECKPOINT_CORRECTION — supersedes outdated claim in /compact summary above')));
    }
    if (corrBlocks.length) {
      pushSection('## ⚠ Checkpoint Freshness Corrections (Supersedes Outdated Summary Above)', corrBlocks);
    }
  }

  if (plane1.length) {
    const p1Blocks = [];
    // Whole L3, prepared L2 summary, or explicit L1 reference. No count quota.
    const orderedP1 = isCompact
      ? [...plane1].sort((a, b) => {
          const order = rankId(a.card) - rankId(b.card);
          if (order) return order;
          const rank = (x) => (x.revived ? 0 : (x.card.pinned && (x.card.directStepsAgo ?? 0) <= 10 ? 1 : ((x.card.directStepsAgo ?? 99) <= 4 ? 2 : 3)));
          const rDiff = rank(a) - rank(b);
          if (rDiff !== 0) return rDiff;
          const eDiff = epOrder(a.card.epistemicStatus) - epOrder(b.card.epistemicStatus);
          if (eDiff !== 0) return eDiff;
          return (a.card.directStepsAgo ?? 999) - (b.card.directStepsAgo ?? 999);
        })
      : plane1;
    const softL3Tok = Number(params.softTokenBudget || dynamicSoft);
    const hardL3Tok = hardBudget;
    let l3Count = 0;
    let l3Tokens = priorDetailTokens;
    let p1Chars = 0;
    const p1FullIds = [];
    const p1PointerIds = [];
    for (const { card, revived } of orderedP1) {
      if (cpContradictionSet.has(card.topicId)) continue; // already emitted under Checkpoint Freshness Corrections
      let text;
      if (restoreRefs.has(card.topicId)) {
        text = '- [' + card.topicId + '] ' + card.title;
      } else if (isCompact) {
        // Post-/compact smart diff: skip full L3 duplication for cards already accurately covered in the fresh checkpoint!
        if (cpCoveredSet.has(card.topicId)) {
          injectedVersions[card.topicId] = buildCardMaterialHash(card);
          text = formatL1Line(card, `ALREADY_IN_CHECKPOINT · focusItemId="${card.topicId}"`);
        } else {
          const isStalePinned = Boolean(card.pinned && !revived && !mandatoryCard(card) && (card.directStepsAgo ?? 0) > 10);
          const fullL3 = formatL3Block(card, revived, titleMap, fmtOpts);
          const cardTok = estimateTokens(fullL3);
          const fitsSoft = (l3Tokens + cardTok) <= softL3Tok;
          const fitsHardMust = Boolean(revived) && (l3Tokens + cardTok) <= hardL3Tok;
          const isFirstTop = l3Count === 0 && (!isStalePinned || orderedP1.length === 1);
          if (l3Tokens + cardTok <= hardL3Tok && (isFirstTop || (!isStalePinned && (fitsSoft || fitsHardMust)))) {
            text = fullL3;
            l3Count++;
            l3Tokens += cardTok;
            injectedVersions[card.topicId] = buildCardMaterialHash(card);
            p1FullIds.push(card.topicId);
          } else {
            const hintTag = revived ? `${revived} · HIGH_MATCH -> focusItemId="${card.topicId}"` : `focusItemId="${card.topicId}"`;
            const summary = (revived || card.pinned || mandatoryCard(card)) && card.layer2Summary && card.layer2Summary.length <= 1600
              ? formatL2Block(card, hintTag, fmtOpts) : '';
            const cost = summary ? estimateTokens(summary) : Infinity;
            if (l3Tokens + cost <= hardL3Tok) {
              text = summary;
              l3Tokens += cost;
            } else text = formatL1Line(card, hintTag);
            p1PointerIds.push(card.topicId);
          }
        }
      } else {
        const curTotal = usedChars + p1Chars;
        if (revived || curTotal < charBudget * 0.65) {
          text = includeDetail(card, revived);
          if (text.startsWith('### [')) p1FullIds.push(card.topicId);
          else p1PointerIds.push(card.topicId);
        } else {
          text = formatL2Block(card, revived);
          p1PointerIds.push(card.topicId);
        }
      }
      p1Blocks.push(record(card, text));
      p1Chars += text.length;
    }
    if (p1PointerIds.length) {
      const batchIds = p1PointerIds.slice(0, 12);
      const moreNote = p1PointerIds.length > batchIds.length ? ` (+${p1PointerIds.length - batchIds.length} more)` : '';
      p1Blocks.unshift(`> Coverage (Plane 1): ${p1FullIds.length} full (L3) loaded · ${p1PointerIds.length} pointer-only (L1/L2, full details NOT loaded). Before answering on pointer-only topics, batch-load in 1 call: \`memory_showcase({ focusItemIds: ${JSON.stringify(batchIds)} })\`${moreNote}`);
    }
    pushSection('## Plane 1 — Foreground Active (Lossless L3 — use focusItemId for L1 pointers)', p1Blocks);
  }

  if (plane2.length) {
    const p2Blocks = [];
    let p2Chars = 0;
    // Full L1 Map invariant: NEVER drop open cards silently!
    for (const { card, revived } of plane2) {
      if (cpContradictionSet.has(card.topicId)) continue;
      const text = (!isCompact && !restoreRefs.has(card.topicId) && (usedChars + p2Chars) < charBudget * 0.80)
        ? formatL2Block(card, revived)
        : formatL1Line(card, revived);
      p2Blocks.push(record(card, text));
      p2Chars += text.length;
    }
    pushSection('## Plane 2 — Context & Recent / Parent Cards (All listed · focusItemId for full L3)', p2Blocks);
  }

  if (plane3.length) {
    // Unrelated cooled topics may share a module summary. Never fold a
    // match, an explicit pin, or an indirect dependency into that summary.
    const lines = [];
    const grouped = new Map();
    let remaining = Math.max(0, charBudget - usedChars);
    for (const { card, revived } of orderedP3All) {
      const text = formatL1Line(card, revived);
      if (revived || card.pinned || countOpenDefects(card) || text.length <= remaining) {
        lines.push(record(card, text));
        remaining -= text.length + 1;
      } else {
        record(card, '');
        const key = card.moduleTag || 'general';
        grouped.set(key, (grouped.get(key) || 0) + 1);
      }
    }
    if (grouped.size) {
      const modules = [...grouped].map(([key, n]) => key + ':' + n).join(', ');
      const n = [...grouped.values()].reduce((a, b) => a + b, 0);
      lines.push(`- (+${n} cooled open topics [${modules}] — use memory_search or memory_showcase(module="..."))`);
    }
    pushSection('## Plane 3 — Open Radar', lines);
  }

  if (!targeted && quarantine.length && (!isCompact || usedChars < charBudget)) {
    pushSection(`## Recently Closed (Quarantine <= ${quarantineSteps} turns)`, quarantine.map(c => formatL1Line(c)));
  }

  if (!targeted && parallelRows.length) {
    pushSection(
      `## Parallel Active Chats (${parallelHours}h across IDEs)`,
      parallelRows.slice(0, isCompact ? 3 : 6).map((r) => (
        stablePrefix
          ? `- [${r.source}] ${r.title || r.session_uid}`
          : `- [${r.source}] ${r.title || r.session_uid} (${r.turn_count} turns, ${r.last_activity_at.slice(0, 16)})`
      ))
    );
  }

  const knowledgeHits = Array.isArray(params.radarOverride?.knowledgeHits)
    ? params.radarOverride.knowledgeHits
    : (params.queryText && cfg?.knowledge?.enabled !== false
      ? queryKnowledgeHitsForRadar(db, { queryText: params.queryText, projectKeys: scGroupKeys, limit: 3 })
      : []);
  if (knowledgeHits.length) {
    pushSection(
      '## Local Knowledge (.md / Obsidian — auto-surfaced by Radar)',
      knowledgeHits.map((k) => `- **${k.title}** (\`${k.meta || k.filePath}\`, uid=\`${k.sessionUid}\`): ${k.snippet}`)
    );
  }

  if (!targeted && params.includeArchived && archivedToc.length) {
    pushSection('## Archived Topics TOC (Drill down via focusItemId)', archivedToc.map((c) => formatL1Line(c)));
  } else if (!targeted && archivedToc.length) {
    pushSection('## Deep Archive', [`(${archivedToc.length} archived cards — retrieve via memory_search or memory_showcase includeArchived=true)`]);
  }

  const scopeLabel = policy.isChatIsolated
    ? ' · scope=chat-only (isolated)'
    : (!policy.allSourcesEnabled ? ` · sources=${policy.allowedSources.join(',')}` : '');
  const w2c = params.radarOverride?.when2Call || null;
  const w2cLines = [];
  if (w2c?.needsRawTurns) {
    w2cLines.push('> Radar When2Call: verbatim prior chat turns or exact logs are likely needed; call memory_read_turns / memory_search if details are missing.');
  }
  if (w2c?.needsMediaLookup) {
    w2cLines.push('> Radar When2Call: prior screenshots, PDFs, or media files are likely relevant; call memory_media(action="search") to inspect them.');
  }
  const w2cNote = w2cLines.length ? '\n' + w2cLines.join('\n') : '';
  const header = `# CrossMem Chronicle Showcase (preset=${preset} · project=${projectKey || 'all'}${scopeLabel} · open=${plane1.length + plane2.length + plane3.length + handoffs.length} · quarantine=${quarantine.length} · archived=${archivedToc.length})\n> Tip: When citing a fact from this project memory, mention the source briefly & naturally (e.g. «из памяти проекта»); skip if irrelevant. Verify unverified cards against live files before editing. Latest turns in THIS live chat always supersede earlier background cards if a task/fix was just completed.${w2cNote}`;
  let rendered = renderForAgent(sections.length
    ? `${header}\n\n${sections.join('\n\n')}`
    : `${header}\n\n(No Chronicle cards saved yet for this ${policy.isChatIsolated ? 'isolated chat' : 'project'}.)`);

  const transport = hookTransport(params.transportHost);
  let planNote = '';
  if (params[HOOK_PLAN] && policy.sessionUid && params.transportHost) {
    const history = renderForAgent(redactText(String(params[HOOK_PLAN])));
    const note = '\n\n### Earlier plan from this chat (historical, verify current status)\n' + history;
    // Never let an incomplete checklist masquerade as the whole plan.
    if (transport.measure(note) <= Math.min(6000, transport.limit / 4)) {
      planNote = note;
      rendered += planNote;
    }
  }
  if (targeted && !sections.length && !planNote) {
    rendered = '';
  } else if (transport.measure(rendered) > transport.limit) {
    const corrections = [...plane1, ...plane2, ...plane3].filter(x => cpContradictionSet.has(x.card.topicId));
    const active = [
      ...plane1.filter(x => x.revived || x.card.pinned),
      ...handoffs.map(card => ({ card, revived: chatHandoff(card) ? 'CHAT_HANDOFF' : 'HANDOFF' })),
      ...plane1.filter(x => !x.revived && !x.card.pinned),
    ];
    const cards = [
      ...corrections.map(({ card }) => ({ card, label: 'CHECKPOINT_CORRECTION', level: 3 })),
      ...active.map(({ card, revived }) => ({ card, label: revived ||
        (!card.pinned && card.layer2Summary && policy.sessionUid && card.lastSessionUid === policy.sessionUid ? 'CURRENT_CHAT' : ''),
        level: cpCoveredSet.has(card.topicId) || restoreRefs.has(card.topicId) ? 1 : injectedVersions[card.topicId] ? 3 : 2 })),
      ...plane2.map(({ card, revived }) => ({ card, label: revived || '', level: isCompact || restoreRefs.has(card.topicId) ? 1 : 2 })),
      ...orderedP3All.map(({ card, revived }) => ({ card, label: revived || '', level: 1 })),
    ];
    const extras = sections.filter(s => /^## (Local Knowledge|Recently Closed|Parallel Active Chats|Deep Archive)/.test(s));
    const checkpointOverflowFile = String(params.checkpointOverflowFile || '').trim();
    const detailShare = w2c?.depth === 'full' && (w2c.depthConfidence ?? 1) >= 0.65
      ? 0.68
      : (w2c?.depth === 'minimal' && (w2c.depthConfidence ?? 1) >= 0.75 ? 0.40 : 0.55);
    const packedNote = (w2cNote ? w2cNote : '') + planNote;
    let packed = packHookCards(transport, cards, titleMap, { extras, note: packedNote, exact, checkpointOverflowFile, detailShare });
    if (restoreRefs.size && !packed.full.has(approvedCheckpoint.topicId)) {
      // Short pipes may carry only selected checkpoint facts. In that case
      // its presence cannot justify reducing other cards to references.
      for (const item of cards) if (restoreRefs.has(item.card.topicId)) item.level = 3;
      packed = packHookCards(transport, cards, titleMap, { extras, note: packedNote, exact, checkpointOverflowFile, detailShare });
    }
    rendered = packed.rendered;
    coverage = packed.coverage;
    for (const id of Object.keys(injectedVersions)) if (!packed.full.has(id)) delete injectedVersions[id];
    for (const {card} of cards) if (packed.full.has(card.topicId))
      injectedVersions[card.topicId] = buildCardMaterialHash(card);
  }

  const pointerVersions = {};
  const deliveredFactSigs = {};
  const pointerSet = new Set([...(coverage?.summary || []), ...(coverage?.reference || [])]);
  for (const c of [...allHandoffs, ...classifiedPlanes.plane1.map(x => x.card), ...classifiedPlanes.plane2.map(x => x.card), ...classifiedPlanes.plane3.map(x => x.card)]) {
    if (injectedVersions[c.topicId]) {
      deliveredFactSigs[c.topicId] = buildCardFactSigs(c);
    } else if (pointerSet.has(c.topicId)) {
      pointerVersions[c.topicId] = buildCardMaterialHash(c);
    }
  }

  return {
    ok: true,
    mode: 'showcase',
    ...(coverage && { coverage }),
    preset,
    projectKey: projectKey || 'all',
    memoryPolicy: policy,
    policySig: buildPolicySignature(policy),
    counts: {
      handoffs: eligibleHandoffs.length,
      plane1: classifiedPlanes.plane1.length,
      plane2: classifiedPlanes.plane2.length,
      plane3: classifiedPlanes.plane3.length,
      quarantine: quarantine.length,
      archived: archivedToc.length,
      parallelChats: parallelRows.length,
      knowledgeHits: knowledgeHits.length,
    },
    knowledgeHits,
    rendered,
    approxTokens: estimateTokens(rendered),
    injectedVersions,
    pointerVersions,
    deliveredFactSigs,
    tocMap,
    _deltaSource: { planNote, handoffs: eligibleHandoffs, plane1: classifiedPlanes.plane1, plane2: classifiedPlanes.plane2,
      plane3: classifiedPlanes.plane3, selection, exact, cpContradictionSet, titleMap, radarExcluded, priority,
      transportHost: params.transportHost, sessionUid: policy.sessionUid || '', workspaceRoot, supersededMap },
  };
}

/**
 * Delta-only PreInvocation showcase: given previously injected card hashes, token/turn distances & TOC map,
 * emits ONLY newly radar-activated/revived, materially updated, or attention-decayed cards in 100% lossless L3,
 * plus compact anti-recency background reminders and added/closed L1 TOC lines.
 * Returns `{ unchanged: true, rendered: '' }` when nothing changed (0 tokens!).
 */
export function buildDeltaShowcase(fullShowcase, prevInjectedVersions = {}, prevTocMap = {}, opts = {}) {
  const prevVers = (prevInjectedVersions && typeof prevInjectedVersions === 'object' && !Array.isArray(prevInjectedVersions))
    ? prevInjectedVersions : {};
  const prevToc = (prevTocMap && typeof prevTocMap === 'object' && !Array.isArray(prevTocMap))
    ? prevTocMap : {};
  const prevMetaRaw = (opts.injectedMeta && typeof opts.injectedMeta === 'object' && !Array.isArray(opts.injectedMeta))
    ? opts.injectedMeta : {};
  const nextVers = { ...prevVers };
  const nextMeta = { ...prevMetaRaw };
  const nextToc = { ...(fullShowcase?.tocMap || {}) };
  const src = fullShowcase?._deltaSource;
  if (!src) {
    return { ok: true, unchanged: true, rendered: '', approxTokens: 0, injectedVersions: nextVers, injectedMeta: nextMeta, tocMap: nextToc };
  }

  const curCtxTok = Number(opts.currentContextTokens || 0);
  const curTurn = Number(opts.currentTurn || 0);
  const focusTokenDecay = Number(opts.focusTokenDecay || 35_000);
  const bgTokenDecay = Number(opts.bgTokenDecay || 90_000);
  const focusTurnDecay = Number(opts.focusTurnDecay || 10);
  const bgTurnDecay = Number(opts.bgTurnDecay || 25);
  const minFocusDecayTurns = Number(opts.minFocusDecayTurns ?? 3);
  const minBgDecayTurns = Number(opts.minBgDecayTurns ?? 6);
  const writeInProgress = Boolean(opts.writeInProgress);
  const radarFocusSet = new Set(Array.isArray(opts.radarFocusIds) ? opts.radarFocusIds : []);
  // Older callers provide just a TOC. On those calls an unchanged baseline
  // already contains the references. Hooks explicitly track delivered IDs.
  const priorRelated = new Set(Array.isArray(opts.previousRelatedIds) ? opts.previousRelatedIds : Object.keys(prevToc));

  const calcDecay = (tid, isFocusNow) => {
    const m = prevMetaRaw[tid];
    if (!m || typeof m !== 'object') return false;
    const prevTok = Number(m.atContextTokens || 0);
    const prevT = Number(m.atTurn || 0);
    const hasTurnDelta = curTurn > 0 && prevT > 0 && curTurn >= prevT;
    const turnDelta = hasTurnDelta ? (curTurn - prevT) : null;
    if (curCtxTok > 0 && prevTok > 0 && curCtxTok >= prevTok) {
      const minTurns = isFocusNow ? minFocusDecayTurns : minBgDecayTurns;
      if (turnDelta !== null && turnDelta < minTurns) return false;
      return (curCtxTok - prevTok) >= (isFocusNow ? focusTokenDecay : bgTokenDecay);
    }
    if (hasTurnDelta) {
      return turnDelta >= (isFocusNow ? focusTurnDecay : bgTurnDecay);
    }
    return false;
  };
  const deltaFmtOpts = src.workspaceRoot ? { workspaceRoot: src.workspaceRoot, fileCheckCache: new Map() } : null;
  const stampMeta = (tid, hash, card = null) => {
    nextVers[tid] = hash;
    const factSigs = card ? buildCardFactSigs(card) : prevMetaRaw[tid]?.factSigs;
    nextMeta[tid] = { hash, atContextTokens: curCtxTok, atTurn: curTurn, ...(factSigs && Object.keys(factSigs).length ? { factSigs } : {}) };
  };
  const stampPointerMeta = (tid, hash) => {
    nextMeta[tid] = { hash, pointerOnly: true, atContextTokens: curCtxTok, atTurn: curTurn };
  };

  const deltaTopics = Math.max(1, Number(opts.subQueryCount || 1));
  const maxDeltaHard = src.transportHost === 'codex' ? 3400 : 12000;
  const softTok = Number(opts.softTokenBudget || Math.min(maxDeltaHard, Math.max(2000, 1200 + deltaTopics * 850)));
  const hardTok = Number(opts.hardTokenBudget || Math.min(maxDeltaHard, Math.max(3200, 2200 + deltaTopics * 1000)));
  const epOrderDelta = (ep) => (ep === 'user_canon' ? 0 : ep === 'verified' ? 1 : ep === 'unverified' ? 2 : 3);
  const l3Blocks = [];
  const bgRefreshLines = [];
  const overflowPointers = [];
  const emittedThisTurn = new Set();
  const delivery = [];
  let coverage = emptyCoverage();
  let tokUsed = 0;

  // Consider all active Plane 1 cards and handoffs,
  // AND any previously L3-injected cards that cooled to Plane 2/3 if their material hash changed!
  const isCorrection = card => src.cpContradictionSet?.has(card.topicId);
  const isSelected = id => !src.selection || src.selection.has(id);
  const cooledUpdates = [...(src.plane2 || []), ...(src.plane3 || [])]
    .filter(({card}) => {
      if (isCorrection(card) || (src.selection && isSelected(card.topicId) && mandatoryCard(card))) return true;
      const curH = buildCardMaterialHash(card);
      if (prevVers[card.topicId] && curH !== prevVers[card.topicId]) return true;
      const pm = prevMetaRaw[card.topicId];
      return Boolean(pm?.pointerOnly && pm?.hash && pm.hash !== curH);
    })
    .map((x) => ({ card: x.card, revived: x.revived || 'UPDATED' }));
  const handoffCands = (src.handoffs || [])
    .map((h) => ({ card: h, revived: 'HANDOFF' }));
  const supersededBySuccessor = new Map();
  if (src.supersededMap?.size) {
    for (const [oldId, sup] of src.supersededMap.entries()) {
      if (!sup?.successorCard) continue;
      if (!prevVers[oldId] && !prevMetaRaw[oldId] && !prevToc[oldId]) continue;
      const prevFactIds = Object.keys(prevMetaRaw[oldId]?.factSigs || {});
      const factIdsList = prevFactIds.length ? prevFactIds : (sup.oldFactIds || []);
      const obsoleteParts = [];
      if (factIdsList.length) obsoleteParts.push(`facts ${factIdsList.join(', ')}`);
      if (sup.hadAdoptedBranch) obsoleteParts.push('earlier adopted decision');
      if (sup.hadNextSteps) obsoleteParts.push('earlier next steps');
      if (sup.hadFiles) obsoleteParts.push('earlier linked files');
      supersededBySuccessor.set(sup.successorCard.topicId, {
        oldId,
        sup,
        factIdsList,
        obsoleteParts,
        sTag: `SUPERSEDES ${oldId} · replaces obsolete card`,
        invalidationNote: `Replaces obsolete [${oldId}]${sup.oldTitle ? ` «${sup.oldTitle}»` : ''} (now archived).${obsoleteParts.length ? ` Obsolete positions from [${oldId}]: ${obsoleteParts.join(', ')}.` : ''} Do NOT rely on [${oldId}] from earlier turns in this chat; treat ONLY [${sup.successorCard.topicId}] below as authoritative.`,
      });
    }
  }
  const isPriorUpdate = (c) => {
    if (supersededBySuccessor.has(c.topicId)) return true;
    const h = buildCardMaterialHash(c);
    if (prevVers[c.topicId] && prevVers[c.topicId] !== h) return true;
    const pm = prevMetaRaw[c.topicId];
    return Boolean(pm?.pointerOnly && pm?.hash && pm.hash !== h);
  };
  const supersededCands = [...supersededBySuccessor.values()].map((entry) => ({
    card: entry.sup.successorCard,
    revived: entry.sTag,
  }));
  const candidates = [
    ...handoffCands,
    ...supersededCands,
    ...(src.plane1 || []),
    ...cooledUpdates,
  ].sort((a, b) => {
    const updDiff = Number(isPriorUpdate(b.card)) - Number(isPriorUpdate(a.card));
    if (updDiff) return updDiff;
    const byMatch = (src.priority?.get(a.card.topicId) ?? Infinity) - (src.priority?.get(b.card.topicId) ?? Infinity);
    if (byMatch) return byMatch;
    const rDiff = hookRank({ card: a.card, label: a.revived }) - hookRank({ card: b.card, label: b.revived });
    if (rDiff !== 0) return rDiff;
    return epOrderDelta(a.card.epistemicStatus) - epOrderDelta(b.card.epistemicStatus);
  });

  for (const { card, revived: promotion } of candidates) {
    if (emittedThisTurn.has(card.topicId)) continue;
    const revived = isCorrection(card) ? 'CHECKPOINT_CORRECTION' : promotion;
    const hash = buildCardMaterialHash(card);
    const prevFullHash = String(prevVers[card.topicId] || '');
    const prevPtrMeta = prevMetaRaw[card.topicId];
    const wasPointerOnly = !prevFullHash && Boolean(prevPtrMeta?.pointerOnly && prevPtrMeta?.hash);
    const alreadySame = Boolean(prevFullHash) && prevFullHash === hash;
    const alreadySamePointer = wasPointerOnly && String(prevPtrMeta.hash) === hash;
    const supEntry = supersededBySuccessor.get(card.topicId) || null;
    const isUpdatedPreviouslyInjected = (Boolean(prevFullHash) && prevFullHash !== hash)
      || (wasPointerOnly && String(prevPtrMeta.hash) !== hash);
    if (!isSelected(card.topicId) && !isUpdatedPreviouslyInjected && !supEntry) continue;
    const isNowRadarFocus = Boolean(revived) || Boolean(supEntry) || radarFocusSet.has(card.topicId)
      || (src.selection && (card.pinned || mandatoryCard(card)));
    const isFocusDecayed = (alreadySame || alreadySamePointer) && isNowRadarFocus && calcDecay(card.topicId, true);
    const isBgDecayed = (alreadySame || alreadySamePointer) && !isNowRadarFocus && Boolean(prevFullHash || wasPointerOnly) && calcDecay(card.topicId, false);
    const isFreshRevival = revived === 'REVIVED_FROM_ARCHIVE' && (!alreadySame || isFocusDecayed);
    const isRadarFocus = isNowRadarFocus && (!alreadySame || isFocusDecayed);
    const isBrandNewPlane1 = !prevToc[card.topicId] && !alreadySame && !alreadySamePointer && (card.directStepsAgo ?? 99) <= 2;

    // Background cards buried by >= 90K tokens get a compact 1-line anti-recency reminder (never full L3 hijack!)
    if (isBgDecayed) {
      delivery.push({ card, label: 'BG_REFRESH', level: 1 });
      coverage.reference.push(card.topicId);
      bgRefreshLines.push(formatL1Line(card, `BG_REFRESH · focusItemId="${card.topicId}"`));
      if (wasPointerOnly) stampPointerMeta(card.topicId, hash);
      else stampMeta(card.topicId, hash, card);
      emittedThisTurn.add(card.topicId);
      continue;
    }

    if (!isFreshRevival && !isRadarFocus && !isUpdatedPreviouslyInjected && !isBrandNewPlane1 && !isFocusDecayed) continue;

    const updatedElsewhere = Boolean(isUpdatedPreviouslyInjected && src.sessionUid && card.lastSessionUid && card.lastSessionUid !== src.sessionUid);
    const factDiffLines = isUpdatedPreviouslyInjected ? diffCardFacts(prevPtrMeta?.factSigs, card.layer3?.canonFacts) : [];
    const updateInvalidationNote = supEntry
      ? supEntry.invalidationNote
      : (isUpdatedPreviouslyInjected && !factDiffLines.length
        ? `Earlier version of [${card.topicId}] from previous turns in this chat is now obsolete${updatedElsewhere ? ' (updated in another chat)' : ''}; ignore earlier summary/decision/steps for [${card.topicId}] and use ONLY this updated card.`
        : '');
    const baseTag = supEntry
      ? supEntry.sTag
      : (updatedElsewhere ? 'UPDATED_IN_OTHER_CHAT' : (revived || (isUpdatedPreviouslyInjected ? 'UPDATED' : '')));
    const bannerTag = isFocusDecayed ? `${baseTag || 'FOCUS_REFRESH'} · refreshed after context growth` : baseTag;
    const full = formatL3Block(card, bannerTag, src.titleMap, { ...(deltaFmtOpts || {}), factDiffLines, invalidationNote: updateInvalidationNote });
    const t = estimateTokens(full);
    if (tokUsed + t <= hardTok && (!tokUsed || tokUsed + t <= softTok || isNowRadarFocus || isUpdatedPreviouslyInjected)) {
      delivery.push({ card, label: bannerTag || '', level: 3 });
      coverage.full.push(card.topicId);
      l3Blocks.push(full);
      tokUsed += t;
      stampMeta(card.topicId, hash, card);
      emittedThisTurn.add(card.topicId);
    } else {
      // Already emitted as an identical Additional High-Match Pointer in this chat: do not re-dump every turn!
      if (alreadySamePointer && !isFocusDecayed) {
        emittedThisTurn.add(card.topicId);
        continue;
      }
      delivery.push({ card, label: baseTag || 'UPDATED', level: 2 });
      const tag = `${baseTag || 'UPDATED'} · HIGH_MATCH -> focusItemId="${card.topicId}"`;
      const summary = card.layer2Summary && card.layer2Summary.length <= 1600 ? formatL2Block(card, tag, deltaFmtOpts) : '';
      const cost = summary ? estimateTokens(summary) : Infinity;
      if (tokUsed + cost <= hardTok) {
        overflowPointers.push(summary);
        coverage.summary.push(card.topicId);
        tokUsed += cost;
      } else {
        overflowPointers.push(formatL1Line(card, tag));
        coverage.reference.push(card.topicId);
      }
      stampPointerMeta(card.topicId, hash);
      emittedThisTurn.add(card.topicId);
    }
  }

  // A known TOC entry can become relevant through a new parent/graph match.
  // Compare these independently of title/state changes and full L3 receipts.
  for (const { card, revived } of [...(src.plane2 || []), ...(src.plane3 || [])]) {
    if (!isSelected(card.topicId)) continue;
    if (!revived || revived === 'INDIRECT_TOUCH' || emittedThisTurn.has(card.topicId)) continue;
    if (priorRelated.has(card.topicId) && prevToc[card.topicId] === nextToc[card.topicId]) continue;
    const pHash = buildCardMaterialHash(card);
    if (prevVers[card.topicId] === pHash || (prevMetaRaw[card.topicId]?.pointerOnly && prevMetaRaw[card.topicId]?.hash === pHash)) continue;
    const summary = !revived.endsWith('_P3') && card.layer2Summary && card.layer2Summary.length <= 1600
      ? formatL2Block(card, revived, deltaFmtOpts) : '';
    const cost = summary ? estimateTokens(summary) : Infinity;
    const fits = tokUsed + cost <= hardTok;
    if (fits) tokUsed += cost;
    delivery.push({ card, label: revived, level: fits ? 2 : 1 });
    coverage[fits ? 'summary' : 'reference'].push(card.topicId);
    overflowPointers.push(fits ? summary : formatL1Line(card, revived));
    stampPointerMeta(card.topicId, pHash);
    emittedThisTurn.add(card.topicId);
  }

  // Keep ephemerally radar-excluded IDs out of "Closed/archived" (preserve their prior TOC signature!)
  const excludedSet = new Set(Array.isArray(src.radarExcluded) ? src.radarExcluded : []);
  for (const tid of excludedSet) {
    if (prevToc[tid] && !nextToc[tid]) nextToc[tid] = prevToc[tid];
  }

  // Compute minimal L1 TOC diff (gate on emittedThisTurn so Plane 2/3 mutations & reopens are NEVER swallowed!)
  const cardById = new Map();
  for (const h of (src.handoffs || [])) cardById.set(h.topicId, h);
  for (const x of [...(src.plane1 || []), ...(src.plane2 || []), ...(src.plane3 || [])]) cardById.set(x.card.topicId, x.card);
  const addedToc = [];
  for (const [tid, sig] of Object.entries(nextToc)) {
    if (emittedThisTurn.has(tid)) continue;
    if (!isSelected(tid) && !prevVers[tid] && !priorRelated.has(tid)) continue;
    if (prevToc[tid] !== sig) {
      const card = cardById.get(tid);
      if (!card) continue;
      addedToc.push((prevToc[tid] ? '~ ' : '+ ') + formatL1Line(card));
      delivery.push({ card, label: prevToc[tid] ? 'MAP_CHANGED' : 'MAP_NEW', level: 1 });
      coverage.reference.push(tid);
    }
  }
  // Never report still-open cards (e.g. collapsed into compact Plane 3 module summary) as "Closed/archived"!
  const removedIds = [];
  const supersededLines = [];
  for (const tid of new Set([...Object.keys(prevToc), ...Object.keys(prevVers)])) {
    if (nextToc[tid] || excludedSet.has(tid) || cardById.has(tid)) continue;
    const sup = src.supersededMap?.get(tid);
    if (sup && (prevVers[tid] || prevMetaRaw[tid] || isSelected(tid) || priorRelated.has(tid))) {
      const prevFactIds = Object.keys(prevMetaRaw[tid]?.factSigs || {});
      const factIdsList = prevFactIds.length ? prevFactIds : (sup.oldFactIds || []);
      const obsoleteParts = [];
      if (factIdsList.length) obsoleteParts.push(`facts ${factIdsList.join(', ')}`);
      if (sup.hadAdoptedBranch) obsoleteParts.push('earlier adopted decision');
      if (sup.hadNextSteps) obsoleteParts.push('earlier next steps');
      if (sup.hadFiles) obsoleteParts.push('earlier linked files');
      const posSummary = obsoleteParts.length ? ` (obsolete positions: ${obsoleteParts.join(', ')})` : '';
      supersededLines.push(`- Obsolete card replaced: [${tid}]${sup.oldTitle ? ` «${sup.oldTitle}»` : ''} -> superseded by [${sup.supersededBy}]${posSummary}. Do NOT rely on [${tid}] from earlier turns in this chat.`);
      const succ = sup.successorCard;
      if (succ && !emittedThisTurn.has(succ.topicId)) {
        const sHash = buildCardMaterialHash(succ);
        if (prevVers[succ.topicId] !== sHash) {
          const sTag = `SUPERSEDES ${tid} · replaces obsolete card`;
          const invalidationNote = `Replaces obsolete [${tid}]${sup.oldTitle ? ` «${sup.oldTitle}»` : ''} (now archived).${obsoleteParts.length ? ` Obsolete positions from [${tid}]: ${obsoleteParts.join(', ')}.` : ''} Do NOT rely on [${tid}] from earlier turns in this chat; treat ONLY [${succ.topicId}] below as authoritative.`;
          const sFull = formatL3Block(succ, sTag, src.titleMap, { ...(deltaFmtOpts || {}), invalidationNote });
          const sTok = estimateTokens(sFull);
          if (tokUsed + sTok <= hardTok) {
            delivery.push({ card: succ, label: sTag, level: 3 });
            coverage.full.push(succ.topicId);
            l3Blocks.push(sFull);
            tokUsed += sTok;
            stampMeta(succ.topicId, sHash, succ);
          } else {
            delivery.push({ card: succ, label: sTag, level: 1 });
            coverage.reference.push(succ.topicId);
            overflowPointers.push(formatL1Line(succ, `${sTag} · focusItemId="${succ.topicId}"`));
            stampPointerMeta(succ.topicId, sHash);
          }
          emittedThisTurn.add(succ.topicId);
        }
      }
      delete nextVers[tid];
      delete nextMeta[tid];
      continue;
    }
    // Losing a transient archive match on a new subject is not a closure.
    const wasClosed = prevToc[tid] ? CLOSED_STATES.has(String(prevToc[tid]).split('|').at(-2)) : false;
    if (!wasClosed && (isSelected(tid) || prevVers[tid] || priorRelated.has(tid))) removedIds.push(tid);
    delete nextVers[tid];
    delete nextMeta[tid];
  }

  if (!l3Blocks.length && !bgRefreshLines.length && !overflowPointers.length && !addedToc.length && !removedIds.length && !supersededLines.length && !src.planNote) {
    return { ok: true, unchanged: true, rendered: '', approxTokens: 0, injectedVersions: nextVers, injectedMeta: nextMeta, tocMap: nextToc };
  }

  const syncNote = writeInProgress ? ' (Note: background memory sync for the previous turn is still finalizing — trust your latest live chat messages above.)' : '';
  const parts = [`# CrossMem Memory Delta (project=${fullShowcase.projectKey || 'all'} · lossless update)\n> Precedence: Latest turns in THIS live chat always supersede earlier background cards if a task/fix was just completed.${syncNote}`];
  if (l3Blocks.length) parts.push(l3Blocks.join('\n\n'));
  if (src.planNote) parts.push(src.planNote.trim());
  if (bgRefreshLines.length) {
    parts.push(`### Background Context Reminder (Reference Only — Keep Your Active Task Above as Primary Focus)\n${bgRefreshLines.join('\n')}`);
  }
  if (overflowPointers.length) {
    const unloadedIds = [...new Set([...coverage.summary, ...coverage.reference])].filter((id) => !coverage.full.includes(id));
    const manifestLine = unloadedIds.length
      ? `> Coverage: ${coverage.full.length} full (L3) loaded · ${unloadedIds.length} pointer-only (L1/L2, full details NOT loaded). Before answering on pointer-only topics, batch-load in 1 call: \`memory_showcase({ focusItemIds: ${JSON.stringify(unloadedIds.slice(0, 12))} })\`\n`
      : '';
    parts.push(`### Additional High-Match Pointers\n${manifestLine}${overflowPointers.join('\n')}`);
  }
  if (addedToc.length || removedIds.length || supersededLines.length) {
    const tLines = [...addedToc, ...supersededLines];
    if (removedIds.length) {
      tLines.push(`- Closed/archived since last map: ${removedIds.join(', ')}`);
    }
    parts.push(`### Map Updates\n${tLines.join('\n')}`);
  }
  let rendered = renderForAgent(parts.join('\n\n'));
  const transport = hookTransport(src.transportHost);
  let deliveredFull = l3Blocks.length;
  if (transport.measure(rendered) > transport.limit) {
    const note = syncNote + (src.planNote || '');
    const extras = [
      ...supersededLines.map((l) => l.replace(/^- /, '')),
      ...(removedIds.length ? ['Closed/archived: ' + removedIds.join(', ')] : []),
    ];
    const packed = packHookCards(transport, delivery.sort((a, b) => b.level - a.level), src.titleMap,
      { delta: true, note, extras, exact: src.exact });
    rendered = packed.rendered;
    coverage = packed.coverage;
    deliveredFull = packed.full.size;
    for (const { card } of delivery) {
      const id = card.topicId;
      if (packed.full.has(id)) { stampMeta(id, buildCardMaterialHash(card), card); continue; }
      if (prevVers[id]) nextVers[id] = prevVers[id]; else delete nextVers[id];
      if (prevMetaRaw[id]) nextMeta[id] = prevMetaRaw[id]; else delete nextMeta[id];
    }
  }
  return {
    ok: true,
    unchanged: false,
    mode: 'delta',
    rendered,
    approxTokens: estimateTokens(rendered),
    ...(coverage && { coverage }),
    deltaCardCount: deliveredFull,
    bgRefreshCount: bgRefreshLines.length,
    injectedVersions: nextVers,
    injectedMeta: nextMeta,
    tocMap: nextToc,
  };
}

/**
 * Deterministic stale-card cooling sweep: parks untouched non-pinned, 0-defect `foreground_active`
 * cards older than `maxAgeTurns` (default 35 project turns) so open card lists never bloat endlessly.
 */
export function autoCoolStaleCards(db, projectKey, currentTurn = 0, opts = {}) {
  if (!projectKey) return { parked: 0, ids: [] };
  const maxAge = Math.max(12, Number(opts.maxAgeTurns ?? 24));
  const curT = Number(currentTurn) || nextProjectTurnSeq(db, projectKey) - 1;
  if (curT <= maxAge) return { parked: 0, ids: [] };
  const cutoff = curT - maxAge;
  const hardCutoff = curT - Math.round(maxAge * 1.8);
  const rows = db.prepare(`
    SELECT topic_id, epistemic_status, layer3_json, last_direct_touched_turn, last_touched_turn
    FROM chronicle_topics
    WHERE project_key = ?
      AND state = 'foreground_active'
      AND kind != 'handoff'
      AND pinned = 0
      AND COALESCE(NULLIF(last_direct_touched_turn, 0), last_touched_turn, 0) <= ?
    LIMIT 60
  `).all(projectKey, cutoff);
  const now = new Date().toISOString();
  const upd = db.prepare(`UPDATE chronicle_topics SET state = 'parked_needs_return', updated_at = ? WHERE topic_id = ?`);
  const parkedIds = [];
  for (const r of rows) {
    const l3 = safeJsonParse(r.layer3_json, {});
    const openDefs = Array.isArray(l3.knownDefects)
      ? l3.knownDefects.filter((d) => d && d.status !== 'resolved' && d.status !== 'closed').length
      : 0;
    const touched = Number(r.last_direct_touched_turn || r.last_touched_turn || 0);
    const isTrusted = r.epistemic_status === 'user_canon' || r.epistemic_status === 'verified';
    // Keep trusted cards with open defects warm longer; cool stale unverified or ancient cards cleanly so Plane 1 never rots.
    if (openDefs > 0 && isTrusted && touched > hardCutoff) continue;
    upd.run(now, r.topic_id);
    parkedIds.push(r.topic_id);
  }
  return { parked: parkedIds.length, ids: parkedIds };
}

/**
 * Slim hierarchical Table of Contents (M05 v1.30 style — NEVER sends full Layer 3!)
 * Includes fact counts, `[>=12 SPLIT]` density flag, parent/lateral IDs, L2 preview,
 * and slim `{id, title, status}` defect refs for Phase-1 Decomposer & Pre-Turn Radar.
 */
export function buildHierarchicalToc(db, projectKey, limit = Infinity, policy = null, opts = {}) {
  const tocKeys = (projectKey && !opts.writableOnly && (!policy || !policy.isChatIsolated))
    ? getLinkedProjectGroupKeys(db, projectKey)
    : [projectKey];
  const tocPk = projectKeysInClause('project_key', tocKeys);
  const rawRows = db.prepare(`
    SELECT topic_id, parent_topic_id, kind, module_tag, title, state, epistemic_status,
           layer2_summary, layer3_json, last_source, last_session_uid, scope_session_uid, source_anchors_json, pinned
    FROM chronicle_topics
    WHERE ${tocPk.sql}
    ORDER BY
      CASE WHEN state IN ('foreground_active','active_defect_subtask','parked_needs_return','disputed_awaiting_proof') THEN 0
           WHEN state = 'deferred_backlog' THEN 1
           ELSE 2 END ASC,
      pinned DESC,
      last_direct_touched_turn DESC,
      last_touched_turn DESC, topic_id
  `).all(...tocPk.params);
  const rows = (policy ? filterRowsByChroniclePolicy(rawRows, policy, { forWrite: opts.forWrite !== false }) : rawRows).slice(0, limit);
  if (!rows.length) return '';

  const allowedTocIdSet = new Set(rows.map((r) => r.topic_id));
  const exp = expandLinkedTopics(db, rows.map((r) => r.topic_id), { allowedKeys: new Set(tocKeys) });

  return rows.map((r) => {
    const l3 = safeJsonParse(r.layer3_json, {});
    const factCount = Array.isArray(l3.canonFacts) ? l3.canonFacts.length : 0;
    const densityFlag = factCount >= 12 ? ' [>=12 SPLIT]' : '';
    const rawParentId = String(r.parent_topic_id || exp.parentByChild.get(r.topic_id) || '');
    const parentId = (rawParentId && allowedTocIdSet.has(rawParentId)) ? rawParentId : '';
    const links = (exp.bySeed.get(r.topic_id) || []).filter((l) => allowedTocIdSet.has(l.topicId));
    const latIds = links.filter((l) => l.relation === 'interacts').map((l) => l.topicId);
    const defs = normalizeKnownDefects(l3.knownDefects || [], []).filter((d) => d.status !== 'resolved');
    const defStr = defs.length
      ? ` | defects:[${defs.map((d) => `${d.id}:${clipAtWord(d.title, 40)}(${d.status})`).join('; ')}]`
      : '';
    const linkStr = `${parentId ? ` | parent:${parentId}` : ''}${latIds.length ? ` | lat:[${latIds.join(',')}]` : ''}`;
    const l2 = r.layer2_summary ? ` — ${clipAtWord(r.layer2_summary, 145)}` : '';
    return `${r.topic_id} | ${r.kind} | ${r.state} | ${r.epistemic_status}${r.pinned ? ' | PIN' : ''} | mod:${r.module_tag || '-'} | facts:${factCount}${densityFlag}${linkStr}${defStr} | ${r.title}${l2}`.replace(/[\r\n\u2028\u2029]+/g, ' ');
  }).join('\n');
}
