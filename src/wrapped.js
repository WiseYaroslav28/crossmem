// ---------------------------------------------------------------------------
// CrossMem Wrapped — Unified, 100% Local Multi-IDE Analytics Engine
// Uses local transcript files for AntiGravity, Codex and Claude, and the
// incremental CrossMem message index for OpenCode and Kiro.
// Zero network requests. Zero private data leaves the user's machine.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate as yieldToIo } from 'node:timers/promises';
import { DEFAULT_CONFIG, discoverSourceLocations, getPaths, isPathExcluded, loadConfig } from './config.js';
import { IDE_CAPABILITIES, IDE_IDS as ALL_SOURCES, normalizeIdeId } from './ide_registry.js';
import { openDatabase } from './db.js';

const CACHE_SCHEMA_VERSION = 5;
const SESSION_GAP_MS = 12 * 60 * 1000;
const MAX_LINE_PARSE_CHARS = 350_000;
const WAR_AND_PEACE_WORDS = 587_287;
const IDE_COLORS = { agy: '#38bdf8', codex: '#34d399', claude: '#fbbf24', opencode: '#a78bfa', kiro: '#fb7185' };
export const IDE_META = Object.freeze(Object.fromEntries(ALL_SOURCES.map((id) => {
  const { label, shortLabel: short } = IDE_CAPABILITIES[id];
  return [id, { id, label, short, color: IDE_COLORS[id] }];
})));

const SECRET_RE = /(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|gh[pousr]_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z-]{10,}|Bearer\s+[0-9A-Za-z._-]{20,}|-----BEGIN\s+[A-Z ]+KEY-----)/gi;

const STOP_WORDS = new Set([
  // RU
  'что', 'как', 'это', 'все', 'всё', 'для', 'или', 'так', 'уже', 'вот', 'еще', 'ещё',
  'если', 'надо', 'есть', 'нет', 'при', 'про', 'без', 'под', 'над', 'чтобы', 'тоже',
  'только', 'меня', 'мне', 'мой', 'моя', 'моё', 'мои', 'тебя', 'тебе', 'твой', 'его',
  'её', 'она', 'они', 'оно', 'нам', 'нас', 'наш', 'наша', 'наши', 'вам', 'вас', 'ваш',
  'там', 'тут', 'где', 'куда', 'когда', 'почему', 'зачем', 'потом', 'сейчас', 'здесь',
  'будет', 'будут', 'было', 'была', 'были', 'быть', 'можно', 'нужно', 'просто', 'очень',
  'давай', 'сделай', 'сделать', 'можешь', 'хочу', 'пока', 'через', 'после',
  'перед', 'между', 'который', 'которая', 'которые', 'которое', 'этого', 'этой', 'этом',
  'этих', 'этот', 'эту', 'эти', 'весь', 'вся', 'всех', 'всем', 'себя', 'себе', 'свой',
  'него', 'неё', 'них', 'ним', 'ней', 'тому', 'того', 'тем', 'чем', 'кто', 'кого',
  'какой', 'какая', 'какие', 'какое', 'раз', 'два', 'три', 'один', 'одна', 'одно',
  'даже', 'ведь', 'лишь', 'либо', 'нибудь', 'такой', 'такая', 'такие', 'такое',
  'тогда', 'опять', 'снова', 'вообще', 'кстати', 'ладно', 'короче', 'типа', 'вроде',
  'прямо', 'сразу', 'теперь', 'всегда', 'никогда', 'почти', 'чуть', 'более', 'менее',
  'больше', 'меньше', 'лучше', 'хуже', 'хорошо', 'ок', 'окей', 'привет', 'слушай',
  'смотри', 'скажи', 'подскажи', 'помоги', 'проверь', 'посмотри', 'напиши', 'добавь',
  'убери', 'удали', 'поменяй', 'измени', 'обнови', 'исправь', 'запусти', 'открой',
  'понял', 'понятно', 'знаю', 'думаю', 'кажется', 'вижу', 'точно', 'именно', 'значит',
  'потому', 'поэтому', 'хотя', 'разве', 'неужели', 'сколько', 'много', 'мало', 'пара',
  'штук', 'туда', 'сюда', 'оттуда', 'отсюда', 'иди', 'жми', 'бери', 'дело', 'будем',
  'нужен', 'нужна', 'нужны', 'должен', 'должна', 'может', 'могут', 'хочет', 'делай',
  'делаем', 'делает', 'сделал', 'сделано', 'работает', 'работать', 'стал', 'стало',
  // EN
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'from', 'they', 'them', 'their', 'what', 'when',
  'where', 'which', 'who', 'why', 'how', 'all', 'any', 'can', 'could', 'would', 'should',
  'will', 'just', 'like', 'into', 'out', 'about', 'then', 'than', 'also', 'more', 'some',
  'only', 'now', 'here', 'there', 'very', 'well', 'use', 'using', 'used', 'make', 'made',
  'need', 'want', 'please', 'thanks', 'thank', 'yes', 'yeah', 'okay', 'sure', 'hello',
  'hey', 'let', 'get', 'got', 'set', 'add', 'fix', 'run', 'check', 'look', 'see', 'try',
  'file', 'files', 'code', 'line', 'lines', 'one', 'two', 'new', 'old', 'still', 'same',
  'each', 'both', 'been', 'being', 'does', 'did', 'done', 'dont', 'cant', 'wont', 'its',
  'our', 'his', 'her', 'she', 'him', 'way', 'may', 'might', 'must', 'too', 'much', 'many',
  'most', 'other', 'after', 'before', 'over', 'under', 'again', 'back', 'down', 'off',
  'because', 'while', 'without', 'within', 'between', 'through', 'during',
  // UK / DE / FR / ES / PT / TR common glue
  'що', 'але', 'або', 'якщо', 'вона', 'вони', 'мене', 'мені', 'треба', 'можна', 'дуже',
  'der', 'die', 'das', 'und', 'ist', 'ein', 'eine', 'mit', 'für', 'auf', 'nicht', 'auch',
  'les', 'des', 'une', 'est', 'pour', 'que', 'qui', 'dans', 'pas', 'sur', 'avec', 'plus',
  'los', 'las', 'una', 'por', 'para', 'con', 'como', 'pero', 'más', 'está', 'esto',
  'não', 'com', 'uma', 'mais', 'mas', 'isso', 'dos', 'das',
  'bir', 'için', 'ile', 'ama', 'çok', 'daha', 'gibi', 'olan', 'olarak', 'var', 'yok', 'ise',
  // Tech/markup noise from IDE wrappers
  'user', 'request', 'quote', 'item', 'http', 'https', 'www', 'com', 'org', 'net', 'dev',
  'png', 'jpg', 'jpeg', 'webp', 'mp4', 'mp3', 'pdf', 'txt', 'json', 'jsonl', 'html', 'css',
  'localhost', '127', 'users', 'appdata', 'local', 'gemini', 'antigravity', 'brain', 'codex',
  'claude', 'attachment', 'image', 'media', 'uploaded', 'path', 'true', 'false', 'null',
  'undefined', 'utf', 'stdout', 'stderr', 'error', 'warning', 'info', 'step', 'steps',
  'system', 'message', 'context', 'summary', 'additional', 'metadata', 'current', 'time',
  'active', 'document', 'tab', 'agent', 'viewing', 'language', 'unspecified', 'mentioned',
  'items', 'virtual', 'company', 'projects', 'scratch', 'temp', 'tmp', 'program', 'windows',
]);

const THANKS_RE = /(?:^|[\s,!.?;"'(])(?:спасибо|спс|благодарю|дякую|thanks|thank\s+you|thx|ty|danke|merci|gracias|obrigad[oa]|teşekkür|ありがとう|감사|谢谢|謝謝)(?:$|[\s,!.?;"')])/i;
const PLEASE_RE = /(?:^|[\s,!.?;"'(])(?:пожалуйста|пж|будь\s+ласка|please|pls|bitte|s'il\s+vous\s+plaît|por\s+favor|lütfen|お願い|부탁|请|請)(?:$|[\s,!.?;"')])/i;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

const EXT_TO_LANG = {
  py: { name: 'Python', color: '#3b82f6' },
  js: { name: 'JavaScript', color: '#facc15' },
  mjs: { name: 'JavaScript', color: '#facc15' },
  cjs: { name: 'JavaScript', color: '#facc15' },
  jsx: { name: 'React JSX', color: '#38bdf8' },
  ts: { name: 'TypeScript', color: '#2563eb' },
  tsx: { name: 'TypeScript', color: '#2563eb' },
  rs: { name: 'Rust', color: '#f97316' },
  go: { name: 'Go', color: '#06b6d4' },
  html: { name: 'HTML', color: '#ef4444' },
  htm: { name: 'HTML', color: '#ef4444' },
  css: { name: 'CSS', color: '#a855f7' },
  scss: { name: 'SCSS', color: '#ec4899' },
  json: { name: 'JSON', color: '#94a3b8' },
  jsonc: { name: 'JSON', color: '#94a3b8' },
  md: { name: 'Markdown', color: '#64748b' },
  sql: { name: 'SQL', color: '#14b8a6' },
  sh: { name: 'Shell', color: '#22c55e' },
  bash: { name: 'Shell', color: '#22c55e' },
  ps1: { name: 'PowerShell', color: '#60a5fa' },
  bat: { name: 'Batch', color: '#4ade80' },
  java: { name: 'Java', color: '#ea580c' },
  kt: { name: 'Kotlin', color: '#8b5cf6' },
  cpp: { name: 'C++', color: '#0ea5e9' },
  cc: { name: 'C++', color: '#0ea5e9' },
  c: { name: 'C', color: '#0284c7' },
  h: { name: 'C/C++', color: '#0284c7' },
  cs: { name: 'C#', color: '#16a34a' },
  swift: { name: 'Swift', color: '#fb7185' },
  dart: { name: 'Dart', color: '#2dd4bf' },
  rb: { name: 'Ruby', color: '#e11d48' },
  php: { name: 'PHP', color: '#818cf8' },
  vue: { name: 'Vue', color: '#10b981' },
  svelte: { name: 'Svelte', color: '#ff3e00' },
  yml: { name: 'YAML', color: '#c084fc' },
  yaml: { name: 'YAML', color: '#c084fc' },
  toml: { name: 'TOML', color: '#cbd5e1' },
  proto: { name: 'Protobuf', color: '#34d399' },
};

const TWIN_CITIES = {
  '-10': { id: 'honolulu', name: 'Honolulu', country: 'US', lat: 21.3, lon: -157.8, emoji: '🌺' },
  '-9':  { id: 'anchorage', name: 'Anchorage', country: 'US', lat: 61.2, lon: -149.9, emoji: '🏔️' },
  '-8':  { id: 'san_francisco', name: 'San Francisco', country: 'US', lat: 37.8, lon: -122.4, emoji: '🌉' },
  '-7':  { id: 'denver', name: 'Denver', country: 'US', lat: 39.7, lon: -105.0, emoji: '⛰️' },
  '-6':  { id: 'mexico_city', name: 'Mexico City', country: 'MX', lat: 19.4, lon: -99.1, emoji: '🌮' },
  '-5':  { id: 'new_york', name: 'New York', country: 'US', lat: 40.7, lon: -74.0, emoji: '🗽' },
  '-4':  { id: 'santiago', name: 'Santiago', country: 'CL', lat: -33.4, lon: -70.6, emoji: '🍷' },
  '-3':  { id: 'sao_paulo', name: 'São Paulo', country: 'BR', lat: -23.5, lon: -46.6, emoji: '🇧🇷' },
  '-2':  { id: 'noronha', name: 'Fernando de Noronha', country: 'BR', lat: -3.8, lon: -32.4, emoji: '🏝️' },
  '-1':  { id: 'azores', name: 'Ponta Delgada', country: 'PT', lat: 37.7, lon: -25.7, emoji: '🌊' },
  '0':   { id: 'reykjavik', name: 'Reykjavík', country: 'IS', lat: 64.1, lon: -21.9, emoji: '🌌' },
  '1':   { id: 'berlin', name: 'Berlin', country: 'DE', lat: 52.5, lon: 13.4, emoji: '🎛️' },
  '2':   { id: 'athens', name: 'Athens', country: 'GR', lat: 37.9, lon: 23.7, emoji: '🏛️' },
  '3':   { id: 'istanbul', name: 'Istanbul', country: 'TR', lat: 41.0, lon: 28.9, emoji: '🌉' },
  '4':   { id: 'dubai', name: 'Dubai', country: 'AE', lat: 25.2, lon: 55.3, emoji: '🏙️' },
  '5':   { id: 'almaty', name: 'Almaty', country: 'KZ', lat: 43.2, lon: 76.9, emoji: '🍏' },
  '6':   { id: 'dhaka', name: 'Thimphu', country: 'BT', lat: 27.5, lon: 89.6, emoji: '🏔️' },
  '7':   { id: 'bangkok', name: 'Bangkok', country: 'TH', lat: 13.7, lon: 100.5, emoji: '🍜' },
  '8':   { id: 'singapore', name: 'Singapore', country: 'SG', lat: 1.3, lon: 103.8, emoji: '🦁' },
  '9':   { id: 'tokyo', name: 'Tokyo', country: 'JP', lat: 35.7, lon: 139.7, emoji: '🗼' },
  '10':  { id: 'sydney', name: 'Sydney', country: 'AU', lat: -33.9, lon: 151.2, emoji: '🏄' },
  '11':  { id: 'noumea', name: 'Nouméa', country: 'NC', lat: -22.3, lon: 166.5, emoji: '🐠' },
  '12':  { id: 'auckland', name: 'Auckland', country: 'NZ', lat: -36.8, lon: 174.8, emoji: '🥝' },
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PURE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_ID_RE = /^(?:[a-z]+:)?[a-z0-9._-]{1,160}$/i;
const VALID_PERIOD_MODES = new Set(['year', '7d', '30d', '90d', 'all', 'custom']);
const GENERIC_WS_RE = /^(sessions|tmp|temp|\.vitc|global-unassigned|global \/ no workspace|no workspace|default|codex|worktrees|github|new-chat)$/i;
const FILE_PATH_RE = /(?:[A-Za-z0-9_.\-\/\\]+\/)?([A-Za-z0-9_.\-]{2,64}\.(py|js|mjs|cjs|jsx|ts|tsx|rs|go|html|htm|css|scss|json|jsonc|md|sql|sh|bash|ps1|bat|java|kt|cpp|cc|c|h|cs|swift|dart|rb|php|vue|svelte|yml|yaml|toml|proto))\b/gi;

function sanitizePromptSnippet(text, maxLen = 190) {
  if (!text || typeof text !== 'string') return '';
  let s = text
    .replace(SECRET_RE, '[redacted]')
    .replace(/@\[[^\]]+\]/g, '')
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > maxLen) s = s.slice(0, maxLen - 1).trimEnd() + '…';
  return s;
}

function extractCleanUserRequest(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const m = raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  let text = m ? m[1] : raw;
  text = text
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, '')
    .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '')
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, '')
    .replace(/<permissions(?:\s[^>]*)?>[\s\S]*?<\/permissions>/gi, '')
    .replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/gi, '')
    .replace(/<collaboration_mode>[\s\S]*?<\/collaboration_mode>/gi, '')
    .replace(/<turn_aborted>[\s\S]*?<\/turn_aborted>/gi, '')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, '')
    .trim();
  if (!text) return '';
  if (/^\[Message\]\s+timestamp=/i.test(text)) return '';
  if (/^#\s*AGENTS\.md instructions/i.test(text)) return '';
  if (/^This session is being continued from a previous conversation/i.test(text)) return '';
  return text;
}

export function formatModelFamily(rawModel) {
  if (!rawModel || typeof rawModel !== 'string') return 'Unknown';
  let s = rawModel.trim()
    .replace(/^models\//i, '')
    .replace(/-(?:tiered|xhigh|high|medium|med|low|minimal|thinking|preview|latest|exp|\d{8})$/gi, '')
    .replace(/-(?:tiered|xhigh|high|medium|med|low|minimal|thinking)$/gi, '');
  const low = s.toLowerCase();
  if (low.includes('gemini')) {
    const gm = low.match(/gemini[- ]?(\d+(?:\.\d+)?)[- ]?([a-z]+)?[- ]?([a-z]+)?/);
    if (gm) {
      const parts = ['Gemini', gm[1]];
      if (gm[2]) parts.push(gm[2][0].toUpperCase() + gm[2].slice(1));
      if (gm[3] && !['tiered', 'preview', 'exp', 'latest', 'high', 'medium', 'low'].includes(gm[3])) {
        parts.push(gm[3][0].toUpperCase() + gm[3].slice(1));
      }
      return parts.join(' ');
    }
  }
  if (low.includes('claude')) {
    const cm = low.match(/claude[- ]?(opus|sonnet|haiku)[- ]?(\d+)(?:[-.](\d+))?/);
    if (cm) {
      const tier = cm[1][0].toUpperCase() + cm[1].slice(1);
      const ver = cm[3] ? `${cm[2]}.${cm[3]}` : cm[2];
      return `Claude ${tier} ${ver}`;
    }
  }
  if (low.includes('gpt')) {
    return s
      .replace(/-/g, ' ')
      .replace(/^gpt\s+/i, 'GPT-')
      .replace(/\b(codex|mini|nano|astra|pro|turbo)\b/gi, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32);
  }
  if (/^o[134](?:[- ]?mini|[- ]?pro)?$/i.test(low)) {
    return s.replace(/-/g, ' ').replace(/\bmini\b/i, 'mini').replace(/\bpro\b/i, 'Pro');
  }
  if (low.includes('codex')) {
    return s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 32);
  }
  return s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 32);
}

// Blended reference API rates ($ per 1M tokens) across Gemini, OpenAI/Codex, and Anthropic
export function getModelRefRates(modelFamily) {
  const low = String(modelFamily || '').toLowerCase();
  // Anthropic Claude
  if (low.includes('opus')) return { inPerM: 15.0, cachePerM: 1.5, outPerM: 75.0 };
  if (low.includes('sonnet')) return { inPerM: 3.0, cachePerM: 0.3, outPerM: 15.0 };
  if (low.includes('haiku')) return { inPerM: 0.8, cachePerM: 0.08, outPerM: 4.0 };
  // Google Gemini
  if (low.includes('flash lite') || low.includes('lite')) return { inPerM: 0.1, cachePerM: 0.01, outPerM: 0.4 };
  if (low.includes('flash') || low.includes('hydrogen')) return { inPerM: 0.5, cachePerM: 0.05, outPerM: 3.0 };
  if (low.includes('carbon')) return { inPerM: 1.5, cachePerM: 0.15, outPerM: 10.0 };
  if (low.includes('argon') || low.includes('neon') || low.includes('gemini') && low.includes('pro')) {
    return { inPerM: 2.5, cachePerM: 0.25, outPerM: 15.0 };
  }
  // OpenAI / Codex
  if (low.includes('gpt-5-mini') || low.includes('gpt 5 mini') || low.includes('codex mini') || low.includes('o4 mini') || low.includes('o4-mini')) {
    return { inPerM: 0.4, cachePerM: 0.1, outPerM: 1.6 };
  }
  if (low.includes('gpt-6') || low.includes('gpt 6')) return { inPerM: 2.5, cachePerM: 0.25, outPerM: 15.0 };
  if (low.includes('codex') || low.includes('gpt-5') || low.includes('gpt 5')) {
    return { inPerM: 1.75, cachePerM: 0.175, outPerM: 14.0 };
  }
  if (low.startsWith('o3') || low.includes(' o3')) return { inPerM: 2.0, cachePerM: 0.5, outPerM: 8.0 };
  if (low.includes('gpt')) return { inPerM: 2.5, cachePerM: 0.625, outPerM: 10.0 };
  if (low.includes('decision')) return { inPerM: 0.0, cachePerM: 0.0, outPerM: 0.0 };
  return { inPerM: 2.0, cachePerM: 0.2, outPerM: 12.0 };
}

function tokenizeWords(text, bag) {
  if (!text) return;
  const cleaned = text.replace(SECRET_RE, ' ').replace(/https?:\/\/\S+/gi, ' ').replace(/`[^`]*`/g, ' ');
  const matches = cleaned.match(/[\p{L}]{3,24}/gu);
  if (!matches) return;
  for (let i = 0; i < matches.length; i++) {
    const w = matches[i].toLowerCase();
    if (w.length < 3 || w.length > 18 || STOP_WORDS.has(w)) continue;
    bag[w] = (bag[w] || 0) + 1;
  }
}

function recordFileMentions(str, y) {
  if (!str || typeof str !== 'string') return;
  FILE_PATH_RE.lastIndex = 0;
  let m;
  let hits = 0;
  while ((m = FILE_PATH_RE.exec(str)) && hits < 12) {
    const base = m[1];
    const ext = m[2].toLowerCase();
    if (!base || base.length > 64 || !EXT_TO_LANG[ext]) continue;
    if (/^(package-lock\.json|tsconfig\.json|transcript\.jsonl|transcript_full\.jsonl)$/i.test(base)) continue;
    y.files[base] = (y.files[base] || 0) + 1;
    y.exts[ext] = (y.exts[ext] || 0) + 1;
    hits++;
  }
}

function topEntries(obj, limit) {
  return Object.entries(obj || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit);
}

function pruneTopMap(obj, limit) {
  const out = {};
  for (const [k, v] of topEntries(obj, limit)) out[k] = v;
  return out;
}

function shiftDateToTz(epochMs, tzOffsetMin) {
  const shifted = new Date(epochMs - tzOffsetMin * 60_000);
  const yr = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(shifted.getUTCDate()).padStart(2, '0');
  const hr = shifted.getUTCHours();
  return { yr, dayKey: `${yr}-${mo}-${dy}`, hr };
}

function addDaysToIsoKey(dayKey, deltaDays) {
  const base = Date.parse(dayKey + 'T00:00:00Z');
  if (!Number.isFinite(base)) return dayKey;
  return new Date(base + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

function diffDaysInclusive(fromKey, toKey) {
  const a = Date.parse(fromKey + 'T00:00:00Z');
  const b = Date.parse(toKey + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 1;
  return Math.floor((b - a) / 86_400_000) + 1;
}

function createEmptyBucket() {
  return {
    prompts: 0,
    responses: 0,
    checkpoints: 0,
    activeMs: 0,
    inTok: 0,
    cacheTok: 0,
    outTok: 0,
    thinkingCount: 0,
    thinkingChars: 0,
    toolCallsTotal: 0,
    tools: {},
    models: {},
    modelTokens: {},
    files: {},
    exts: {},
    hours: new Array(24).fill(0),
    userHours: new Array(24).fill(0),
    days: {},
    thanks: 0,
    please: 0,
    polite: 0,
    exclam: 0,
    questions: 0,
    emoji: 0,
    promptChars: 0,
    promptWords: 0,
    words: {},
    firstPrompt: null,
    firstTs: 0,
    lastTs: 0,
  };
}

function mergeBuckets(list) {
  if (!list || list.length === 0) return null;
  if (list.length === 1) return list[0];
  const out = createEmptyBucket();
  for (const b of list) {
    if (!b) continue;
    out.prompts += b.prompts || 0;
    out.responses += b.responses || 0;
    out.checkpoints += b.checkpoints || 0;
    out.activeMs += b.activeMs || 0;
    out.inTok += b.inTok || 0;
    out.cacheTok += b.cacheTok || 0;
    out.outTok += b.outTok || 0;
    out.thinkingCount += b.thinkingCount || 0;
    out.thinkingChars += b.thinkingChars || 0;
    out.toolCallsTotal += b.toolCallsTotal || 0;
    out.thanks += b.thanks || 0;
    out.please += b.please || 0;
    out.polite += b.polite || 0;
    out.exclam += b.exclam || 0;
    out.questions += b.questions || 0;
    out.emoji += b.emoji || 0;
    out.promptChars += b.promptChars || 0;
    out.promptWords += b.promptWords || 0;
    if (b.firstTs && (!out.firstTs || b.firstTs < out.firstTs)) out.firstTs = b.firstTs;
    if (b.lastTs && b.lastTs > out.lastTs) out.lastTs = b.lastTs;
    if (b.firstPrompt && (!out.firstPrompt || b.firstPrompt.ms < out.firstPrompt.ms)) out.firstPrompt = b.firstPrompt;
    for (const [k, v] of Object.entries(b.tools || {})) out.tools[k] = (out.tools[k] || 0) + v;
    for (const [k, v] of Object.entries(b.models || {})) out.models[k] = (out.models[k] || 0) + v;
    for (const [k, arr] of Object.entries(b.modelTokens || {})) {
      if (!out.modelTokens[k]) out.modelTokens[k] = [0, 0, 0];
      out.modelTokens[k][0] += arr[0] || 0;
      out.modelTokens[k][1] += arr[1] || 0;
      out.modelTokens[k][2] += arr[2] || 0;
    }
    for (const [k, v] of Object.entries(b.files || {})) out.files[k] = (out.files[k] || 0) + v;
    for (const [k, v] of Object.entries(b.exts || {})) out.exts[k] = (out.exts[k] || 0) + v;
    for (let h = 0; h < 24; h++) {
      out.hours[h] += (b.hours && b.hours[h]) || 0;
      out.userHours[h] += (b.userHours && b.userHours[h]) || 0;
    }
    for (const [dk, dv] of Object.entries(b.days || {})) {
      if (!out.days[dk]) out.days[dk] = { p: 0, r: 0, tok: 0, ms: 0 };
      out.days[dk].p += dv.p || 0;
      out.days[dk].r += dv.r || 0;
      out.days[dk].tok += dv.tok || 0;
      out.days[dk].ms += dv.ms || 0;
    }
    for (const [w, wc] of Object.entries(b.words || {})) out.words[w] = (out.words[w] || 0) + wc;
  }
  return out;
}

function recordUserPromptStats(y, d, hr, ms, iso, clean) {
  y.prompts++;
  d.p++;
  y.hours[hr]++;
  y.userHours[hr]++;
  if (!clean) return;
  const snippet = sanitizePromptSnippet(clean, 190);
  if (snippet && snippet.length >= 2 && (!y.firstPrompt || ms < y.firstPrompt.ms)) {
    y.firstPrompt = { ms, iso, text: snippet };
  }
  const len = Math.min(clean.length, 4000);
  y.promptChars += len;
  const wordCount = (clean.slice(0, 4000).match(/[\p{L}\p{N}]+/gu) || []).length;
  y.promptWords += wordCount;

  const hasThanks = THANKS_RE.test(clean);
  const hasPlease = PLEASE_RE.test(clean);
  if (hasThanks) y.thanks++;
  if (hasPlease) y.please++;
  if (hasThanks || hasPlease) y.polite++;
  if (clean.includes('!')) y.exclam++;
  if (clean.includes('?')) y.questions++;
  const em = clean.match(EMOJI_RE);
  if (em) y.emoji += Math.min(em.length, 6);
  tokenizeWords(clean.slice(0, 3000), y.words);
}

function pruneYearBuckets(byYear) {
  for (const key of Object.keys(byYear)) {
    byYear[key].words = pruneTopMap(byYear[key].words, 45);
    byYear[key].files = pruneTopMap(byYear[key].files, 30);
    byYear[key].exts = pruneTopMap(byYear[key].exts, 24);
  }
  return byYear;
}

// ---------------- 1. AntiGravity Transcript Scanner ----------------
function parseAgyHugeLineFast(line) {
  const typeM = line.match(/"type"\s*:\s*"(PLANNER_RESPONSE|USER_INPUT|CHECKPOINT)"/);
  if (!typeM) return null;
  const type = typeM[1];
  const tsM = line.match(/"created_at"\s*:\s*"([^"]{10,40})"/);
  const created_at = tsM ? tsM[1] : null;
  if (type === 'CHECKPOINT') return { type, created_at };
  if (type === 'PLANNER_RESPONSE') {
    const modelM = line.match(/"model"\s*:\s*"([^"]{2,80})"/);
    const inM = line.match(/"input_tokens"\s*:\s*(\d+)/);
    const cacheM = line.match(/"cache_read_tokens"\s*:\s*(\d+)/);
    const outM = line.match(/"output_tokens"\s*:\s*(\d+)/);
    const toolNames = [];
    const tcIdx = line.indexOf('"tool_calls"');
    if (tcIdx >= 0) {
      const slice = line.slice(tcIdx, tcIdx + 30_000);
      const re = /"name"\s*:\s*"([a-zA-Z0-9_:-]{2,64})"/g;
      let tm;
      while ((tm = re.exec(slice)) && toolNames.length < 40) toolNames.push(tm[1]);
    }
    return {
      type,
      created_at,
      model: modelM ? modelM[1] : undefined,
      input_tokens: inM ? Number(inM[1]) : 0,
      cache_read_tokens: cacheM ? Number(cacheM[1]) : 0,
      output_tokens: outM ? Number(outM[1]) : 0,
      thinking: line.includes('"thinking":"') ? '1' : '',
      tool_calls: toolNames.map((n) => ({ name: n })),
    };
  }
  const srcM = line.match(/"source"\s*:\s*"([^"]{2,40})"/);
  return { type, created_at, source: srcM ? srcM[1] : undefined, content: '' };
}

async function scanAgyTranscriptFile(filePath, tzOffsetMin, rangeFilter = null) {
  const byYear = {};
  const ensureYear = (yr) => {
    const key = rangeFilter ? 'range' : String(yr);
    if (!byYear[key]) byYear[key] = createEmptyBucket();
    return byYear[key];
  };

  let prevEventMs = 0;
  let prevYear = null;
  let cwd = '';

  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 128 * 1024 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line || line.length < 24) continue;
    const isPlanner = line.includes('"type":"PLANNER_RESPONSE"') || line.includes('"type": "PLANNER_RESPONSE"');
    const isUser = !isPlanner && (line.includes('"type":"USER_INPUT"') || line.includes('"type": "USER_INPUT"'));
    const isCheckpoint = !isPlanner && !isUser && (line.includes('"type":"CHECKPOINT"') || line.includes('"type": "CHECKPOINT"'));
    if (!isPlanner && !isUser && !isCheckpoint) continue;

    let obj = null;
    if (line.length <= MAX_LINE_PARSE_CHARS) {
      try { obj = JSON.parse(line); } catch { obj = parseAgyHugeLineFast(line); }
    } else {
      obj = parseAgyHugeLineFast(line);
    }
    if (!obj || !obj.created_at) continue;

    const ms = Date.parse(obj.created_at);
    if (!Number.isFinite(ms) || ms < 1_577_836_800_000) continue;

    const { yr, dayKey, hr } = shiftDateToTz(ms, tzOffsetMin);
    if (yr < 2020 || yr > 2035) continue;
    if (rangeFilter && (dayKey < rangeFilter.fromDate || dayKey > rangeFilter.toDate)) {
      prevEventMs = 0;
      prevYear = null;
      continue;
    }

    const bucketKey = rangeFilter ? 'range' : yr;
    const y = ensureYear(yr);
    if (!y.firstTs || ms < y.firstTs) y.firstTs = ms;
    if (ms > y.lastTs) y.lastTs = ms;

    let d = y.days[dayKey];
    if (!d) {
      d = { p: 0, r: 0, tok: 0, ms: 0 };
      y.days[dayKey] = d;
    }

    if (prevEventMs > 0 && prevYear === bucketKey) {
      const dt = ms - prevEventMs;
      if (dt > 0 && dt <= SESSION_GAP_MS) {
        y.activeMs += dt;
        d.ms += dt;
      } else if (isUser && dt > SESSION_GAP_MS) {
        y.activeMs += 90_000;
        d.ms += 90_000;
      }
    } else if (isUser) {
      y.activeMs += 90_000;
      d.ms += 90_000;
    }
    if (ms >= prevEventMs) {
      prevEventMs = ms;
      prevYear = bucketKey;
    }

    if (isCheckpoint) {
      y.checkpoints++;
      continue;
    }

    if (isUser) {
      if (obj.source && obj.source !== 'USER_EXPLICIT') continue;
      const contentStr = typeof obj.content === 'string' ? obj.content : '';
      const clean = extractCleanUserRequest(contentStr);
      if (!clean && contentStr.includes('<SYSTEM_MESSAGE>')) continue;
      if (!clean && !contentStr) {
        recordUserPromptStats(y, d, hr, ms, obj.created_at, '');
        continue;
      }
      if (!clean) continue;
      recordUserPromptStats(y, d, hr, ms, obj.created_at, clean);
      continue;
    }

    if (isPlanner) {
      y.responses++;
      d.r++;
      y.hours[hr]++;

      const inT = Number(obj.input_tokens) || 0;
      const cacheT = Number(obj.cache_read_tokens) || 0;
      const outT = Number(obj.output_tokens) || 0;
      y.inTok += inT;
      y.cacheTok += cacheT;
      y.outTok += outT;
      d.tok += inT + cacheT + outT;

      if (obj.model) {
        const fam = formatModelFamily(obj.model);
        y.models[fam] = (y.models[fam] || 0) + 1;
        if (!y.modelTokens[fam]) y.modelTokens[fam] = [0, 0, 0];
        y.modelTokens[fam][0] += inT;
        y.modelTokens[fam][1] += cacheT;
        y.modelTokens[fam][2] += outT;
      }

      if (obj.thinking && typeof obj.thinking === 'string' && obj.thinking.length > 0) {
        y.thinkingCount++;
        y.thinkingChars += Math.min(obj.thinking.length, 50_000);
      }

      if (Array.isArray(obj.tool_calls)) {
        for (let i = 0; i < obj.tool_calls.length; i++) {
          const tc = obj.tool_calls[i];
          const tn = tc && (tc.name || tc.tool);
          if (tn && typeof tn === 'string') {
            const cleanTool = tn.replace(/^default_api:/, '').slice(0, 50);
            y.tools[cleanTool] = (y.tools[cleanTool] || 0) + 1;
            y.toolCallsTotal++;
          }
          const args = tc && (tc.args || tc.arguments || tc.input);
          if (args) {
            const rawArg = typeof args === 'string' ? args.slice(0, 2000) : JSON.stringify(args).slice(0, 2000);
            recordFileMentions(rawArg, y);
          }
        }
      }
    }
  }

  return { byYear: pruneYearBuckets(byYear), cwd };
}

// ---------------- 2. Codex Desktop/CLI Transcript Scanner ----------------
function extractCodexMessageText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const item of content) {
    if (!item) continue;
    if (typeof item === 'string') parts.push(item);
    else if (typeof item.text === 'string' && item.text.trim()) parts.push(item.text);
  }
  return parts.join('\n').trim();
}

function inferCodexNativeId(filePath) {
  const base = path.basename(filePath, '.jsonl');
  const m = base.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:_[0-9a-f-]{36})?$/i);
  if (m) return m[1].toLowerCase();
  const anyUuid = base.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return anyUuid ? anyUuid[1].toLowerCase() : base.toLowerCase();
}

async function scanCodexTranscriptFile(filePath, tzOffsetMin, rangeFilter = null) {
  const byYear = {};
  const ensureYear = (yr) => {
    const key = rangeFilter ? 'range' : String(yr);
    if (!byYear[key]) byYear[key] = createEmptyBucket();
    return byYear[key];
  };

  let prevEventMs = 0;
  let prevYear = null;
  let cwd = '';
  let currentModel = '';

  // Monotonic total_token_usage tracker so Codex cumulative emissions NEVER double-count
  let hasTokenCountEvents = false;
  let prevTotIn = 0;
  let prevTotCache = 0;
  let prevTotOut = 0;
  const fallbackUsageRecords = []; // used ONLY if file emits token_usage_record without event_msg:token_count
  const seenRespIds = new Set();

  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 128 * 1024 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line || line.length < 28) continue;

    // Ultra-fast skip of ~92% of bytes in huge Codex rollouts (tool outputs, world_state, item_completed)
    const isTokenCount = line.includes('"token_count"');
    const isUsageRec = !isTokenCount && line.includes('"token_usage_record"');
    const isTurnCtx = !isTokenCount && !isUsageRec && line.includes('"turn_context"');
    const isSessMeta = !isTokenCount && !isUsageRec && !isTurnCtx && line.includes('"session_meta"');
    const isCompacted = !isTokenCount && !isUsageRec && !isTurnCtx && !isSessMeta && line.includes('"type":"compacted"');
    const isRespItem = !isTokenCount && !isUsageRec && !isTurnCtx && !isSessMeta && !isCompacted && line.includes('"response_item"');
    if (!isTokenCount && !isUsageRec && !isTurnCtx && !isSessMeta && !isCompacted && !isRespItem) continue;

    if (isRespItem) {
      // Skip function_call_output, custom_tool_call_output, additional_tools, configuration_update, agent_message
      if (
        line.includes('"function_call_output"')
        || line.includes('"custom_tool_call_output"')
        || line.includes('"additional_tools"')
        || line.includes('"configuration_update"')
        || line.includes('"agent_message"')
        || line.includes('"role":"developer"')
        || line.includes('"role":"system"')
      ) continue;
    }

    if (line.length > MAX_LINE_PARSE_CHARS) {
      // For oversized custom_tool_call lines, still grab tool name and file mentions quickly
      if (isRespItem && (line.includes('"function_call"') || line.includes('"custom_tool_call"'))) {
        const tsM = line.match(/"timestamp"\s*:\s*"([^"]{10,40})"/);
        const nameM = line.match(/"name"\s*:\s*"([a-zA-Z0-9_:-]{2,64})"/);
        if (tsM && nameM) {
          const ms = Date.parse(tsM[1]);
          if (Number.isFinite(ms) && ms >= 1_577_836_800_000) {
            const { yr, dayKey } = shiftDateToTz(ms, tzOffsetMin);
            if (yr >= 2020 && yr <= 2035 && (!rangeFilter || (dayKey >= rangeFilter.fromDate && dayKey <= rangeFilter.toDate))) {
              const y = ensureYear(yr);
              y.tools[nameM[1].slice(0, 50)] = (y.tools[nameM[1].slice(0, 50)] || 0) + 1;
              y.toolCallsTotal++;
              recordFileMentions(line.slice(0, 4000), y);
            }
          }
        }
      }
      continue;
    }

    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const p = obj.payload && typeof obj.payload === 'object' ? obj.payload : obj;

    if (obj.type === 'session_meta') {
      if (p.cwd && !cwd) cwd = String(p.cwd);
      if (p.model && !currentModel) currentModel = String(p.model);
      continue;
    }
    if (obj.type === 'turn_context') {
      if (p.cwd && !cwd) cwd = String(p.cwd);
      if (p.model) currentModel = String(p.model);
      continue;
    }

    const rawTs = obj.timestamp || p.timestamp || '';
    const ms = rawTs ? Date.parse(String(rawTs)) : NaN;
    if (!Number.isFinite(ms) || ms < 1_577_836_800_000) continue;

    const { yr, dayKey, hr } = shiftDateToTz(ms, tzOffsetMin);
    if (yr < 2020 || yr > 2035) continue;
    if (rangeFilter && (dayKey < rangeFilter.fromDate || dayKey > rangeFilter.toDate)) {
      // Still advance cumulative token baseline outside range so deltas inside range stay exact!
      if (obj.type === 'event_msg' && p.type === 'token_count' && p.info?.total_token_usage) {
        hasTokenCountEvents = true;
        const tot = p.info.total_token_usage;
        prevTotIn = Math.max(prevTotIn, Number(tot.input_tokens || 0));
        prevTotCache = Math.max(prevTotCache, Number(tot.cached_input_tokens || 0));
        prevTotOut = Math.max(prevTotOut, Number(tot.output_tokens || 0));
      }
      prevEventMs = 0;
      prevYear = null;
      continue;
    }

    const bucketKey = rangeFilter ? 'range' : yr;
    const y = ensureYear(yr);
    if (!y.firstTs || ms < y.firstTs) y.firstTs = ms;
    if (ms > y.lastTs) y.lastTs = ms;

    let d = y.days[dayKey];
    if (!d) {
      d = { p: 0, r: 0, tok: 0, ms: 0 };
      y.days[dayKey] = d;
    }

    const isUserMsg = obj.type === 'response_item' && p.type === 'message' && p.role === 'user';
    if (prevEventMs > 0 && prevYear === bucketKey) {
      const dt = ms - prevEventMs;
      if (dt > 0 && dt <= SESSION_GAP_MS) {
        y.activeMs += dt;
        d.ms += dt;
      } else if (isUserMsg && dt > SESSION_GAP_MS) {
        y.activeMs += 90_000;
        d.ms += 90_000;
      }
    } else if (isUserMsg) {
      y.activeMs += 90_000;
      d.ms += 90_000;
    }
    if (ms >= prevEventMs) {
      prevEventMs = ms;
      prevYear = bucketKey;
    }

    if (obj.type === 'compacted') {
      y.checkpoints++;
      continue;
    }

    if (obj.type === 'event_msg' && p.type === 'token_count') {
      const info = p.info;
      if (!info || typeof info !== 'object') continue;
      hasTokenCountEvents = true;
      const tot = info.total_token_usage;
      const last = info.last_token_usage;
      let dIn = 0;
      let dCache = 0;
      let dOut = 0;

      if (tot && typeof tot === 'object') {
        const tIn = Number(tot.input_tokens || 0);
        const tCache = Number(tot.cached_input_tokens || 0);
        const tOut = Number(tot.output_tokens || 0);
        if (tIn === prevTotIn && tCache === prevTotCache && tOut === prevTotOut) continue; // duplicate emission
        if (tIn >= prevTotIn && tOut >= prevTotOut) {
          dIn = tIn - prevTotIn;
          dCache = Math.max(0, tCache - prevTotCache);
          dOut = tOut - prevTotOut;
        } else if (last && typeof last === 'object') {
          dIn = Number(last.input_tokens || 0);
          dCache = Number(last.cached_input_tokens || 0);
          dOut = Number(last.output_tokens || 0);
        }
        prevTotIn = tIn;
        prevTotCache = tCache;
        prevTotOut = tOut;
      } else if (last && typeof last === 'object') {
        dIn = Number(last.input_tokens || 0);
        dCache = Number(last.cached_input_tokens || 0);
        dOut = Number(last.output_tokens || 0);
      }

      if (dIn <= 0 && dCache <= 0 && dOut <= 0) continue;
      // OpenAI/Codex input_tokens includes cached_input_tokens -> separate cleanly!
      const cacheT = Math.min(dIn, Math.max(0, dCache));
      const nonCachedIn = Math.max(0, dIn - cacheT);
      const outT = Math.max(0, dOut);

      y.inTok += nonCachedIn;
      y.cacheTok += cacheT;
      y.outTok += outT;
      d.tok += nonCachedIn + cacheT + outT;
      y.responses++;
      d.r++;
      y.hours[hr]++;

      const fam = formatModelFamily(currentModel || 'GPT-5 Codex');
      y.models[fam] = (y.models[fam] || 0) + 1;
      if (!y.modelTokens[fam]) y.modelTokens[fam] = [0, 0, 0];
      y.modelTokens[fam][0] += nonCachedIn;
      y.modelTokens[fam][1] += cacheT;
      y.modelTokens[fam][2] += outT;
      continue;
    }

    if (obj.type === 'token_usage_record' && p.usage && !hasTokenCountEvents) {
      const rid = String(p.response_id || '');
      if (rid && seenRespIds.has(rid)) continue;
      if (rid) seenRespIds.add(rid);
      fallbackUsageRecords.push({
        yr,
        dayKey,
        hr,
        model: currentModel || 'GPT-5 Codex',
        inRaw: Number(p.usage.input_tokens || 0),
        cacheRaw: Number(p.usage.cached_input_tokens || 0),
        outRaw: Number(p.usage.output_tokens || 0),
      });
      continue;
    }

    if (obj.type === 'response_item') {
      if (p.type === 'message' && p.role === 'user') {
        const raw = extractCodexMessageText(p.content);
        const clean = extractCleanUserRequest(raw);
        if (!clean) continue;
        recordUserPromptStats(y, d, hr, ms, String(rawTs), clean);
      } else if (p.type === 'reasoning') {
        y.thinkingCount++;
        const sum = Array.isArray(p.summary)
          ? p.summary.map((s) => (typeof s === 'string' ? s : s?.text || '')).join(' ')
          : '';
        if (sum) y.thinkingChars += Math.min(sum.length, 20_000);
      } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
        const name = String(p.name || '').trim().slice(0, 50);
        if (name) {
          y.tools[name] = (y.tools[name] || 0) + 1;
          y.toolCallsTotal++;
        }
        const rawArg = typeof p.arguments === 'string'
          ? p.arguments.slice(0, 3000)
          : (typeof p.input === 'string' ? p.input.slice(0, 3000) : '');
        if (rawArg) recordFileMentions(rawArg, y);
      }
    }
  }

  // Only apply fallback token_usage_record entries if the file had NO event_msg:token_count lines
  if (!hasTokenCountEvents && fallbackUsageRecords.length > 0) {
    for (const rec of fallbackUsageRecords) {
      const y = ensureYear(rec.yr);
      let d = y.days[rec.dayKey];
      if (!d) {
        d = { p: 0, r: 0, tok: 0, ms: 0 };
        y.days[rec.dayKey] = d;
      }
      const cacheT = Math.min(rec.inRaw, Math.max(0, rec.cacheRaw));
      const nonCachedIn = Math.max(0, rec.inRaw - cacheT);
      const outT = Math.max(0, rec.outRaw);
      y.inTok += nonCachedIn;
      y.cacheTok += cacheT;
      y.outTok += outT;
      d.tok += nonCachedIn + cacheT + outT;
      y.responses++;
      d.r++;
      y.hours[rec.hr]++;
      const fam = formatModelFamily(rec.model);
      y.models[fam] = (y.models[fam] || 0) + 1;
      if (!y.modelTokens[fam]) y.modelTokens[fam] = [0, 0, 0];
      y.modelTokens[fam][0] += nonCachedIn;
      y.modelTokens[fam][1] += cacheT;
      y.modelTokens[fam][2] += outT;
    }
  }

  return { byYear: pruneYearBuckets(byYear), cwd };
}

// ---------------- 3. Claude Code Transcript Scanner ----------------
async function scanClaudeTranscriptFile(filePath, tzOffsetMin, rangeFilter = null) {
  const byYear = {};
  const ensureYear = (yr) => {
    const key = rangeFilter ? 'range' : String(yr);
    if (!byYear[key]) byYear[key] = createEmptyBucket();
    return byYear[key];
  };

  let prevEventMs = 0;
  let prevYear = null;
  let cwd = '';
  // Claude streams multiple lines with the same message.id; keep the final usage per message.id
  const assistantByMsgId = new Map();

  const stream = fs.createReadStream(filePath, { encoding: 'utf8', highWaterMark: 128 * 1024 });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line || line.length < 24 || line.length > MAX_LINE_PARSE_CHARS) continue;
    const isUser = line.includes('"type":"user"') || line.includes('"type": "user"');
    const isAsst = !isUser && (line.includes('"type":"assistant"') || line.includes('"type": "assistant"'));
    const isSummary = !isUser && !isAsst && (line.includes('"type":"summary"') || line.includes('"compact_boundary"'));
    if (!isUser && !isAsst && !isSummary) continue;

    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.cwd && !cwd) cwd = String(obj.cwd);

    const rawTs = obj.timestamp || obj.created_at || '';
    const ms = rawTs ? Date.parse(String(rawTs)) : NaN;
    if (!Number.isFinite(ms) || ms < 1_577_836_800_000) continue;

    const { yr, dayKey, hr } = shiftDateToTz(ms, tzOffsetMin);
    if (yr < 2020 || yr > 2035) continue;
    if (rangeFilter && (dayKey < rangeFilter.fromDate || dayKey > rangeFilter.toDate)) {
      prevEventMs = 0;
      prevYear = null;
      continue;
    }

    const bucketKey = rangeFilter ? 'range' : yr;
    const y = ensureYear(yr);
    if (!y.firstTs || ms < y.firstTs) y.firstTs = ms;
    if (ms > y.lastTs) y.lastTs = ms;

    let d = y.days[dayKey];
    if (!d) {
      d = { p: 0, r: 0, tok: 0, ms: 0 };
      y.days[dayKey] = d;
    }

    if (prevEventMs > 0 && prevYear === bucketKey) {
      const dt = ms - prevEventMs;
      if (dt > 0 && dt <= SESSION_GAP_MS) {
        y.activeMs += dt;
        d.ms += dt;
      } else if (isUser && dt > SESSION_GAP_MS) {
        y.activeMs += 90_000;
        d.ms += 90_000;
      }
    } else if (isUser) {
      y.activeMs += 90_000;
      d.ms += 90_000;
    }
    if (ms >= prevEventMs) {
      prevEventMs = ms;
      prevYear = bucketKey;
    }

    if (isSummary) {
      y.checkpoints++;
      continue;
    }

    if (isUser) {
      if (obj.isMeta || obj.isCompactSummary) continue;
      const content = obj.message?.content ?? obj.content;
      let rawText = '';
      if (typeof content === 'string') {
        rawText = content;
      } else if (Array.isArray(content)) {
        const textBlocks = content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text);
        if (!textBlocks.length) continue; // skip pure tool_result user frames
        rawText = textBlocks.join('\n');
      }
      const clean = extractCleanUserRequest(rawText);
      if (!clean) continue;
      recordUserPromptStats(y, d, hr, ms, String(rawTs), clean);
      continue;
    }

    if (isAsst) {
      const msg = obj.message && typeof obj.message === 'object' ? obj.message : {};
      const msgId = String(msg.id || obj.uuid || `${ms}-${hr}`);
      const usage = msg.usage && typeof msg.usage === 'object' ? msg.usage : {};
      const inT = Number(usage.input_tokens || 0) + Number(usage.cache_creation_input_tokens || 0);
      const cacheT = Number(usage.cache_read_input_tokens || 0);
      const outT = Number(usage.output_tokens || 0);
      const model = String(msg.model || '');

      const prevRec = assistantByMsgId.get(msgId);
      if (!prevRec || outT >= prevRec.outT) {
        assistantByMsgId.set(msgId, { yr, dayKey, hr, inT, cacheT, outT, model });
      }

      if (Array.isArray(msg.content)) {
        for (const blk of msg.content) {
          if (!blk || typeof blk !== 'object') continue;
          if (blk.type === 'thinking' && typeof blk.thinking === 'string' && blk.thinking.length > 0) {
            y.thinkingCount++;
            y.thinkingChars += Math.min(blk.thinking.length, 50_000);
          } else if (blk.type === 'tool_use') {
            const name = String(blk.name || '').trim().slice(0, 50);
            if (name) {
              y.tools[name] = (y.tools[name] || 0) + 1;
              y.toolCallsTotal++;
            }
            if (blk.input && typeof blk.input === 'object') {
              for (const k of ['file_path', 'path', 'notebook_path']) {
                if (typeof blk.input[k] === 'string') recordFileMentions(blk.input[k], y);
              }
            }
          }
        }
      }
    }
  }

  for (const rec of assistantByMsgId.values()) {
    const y = ensureYear(rec.yr);
    let d = y.days[rec.dayKey];
    if (!d) {
      d = { p: 0, r: 0, tok: 0, ms: 0 };
      y.days[rec.dayKey] = d;
    }
    y.responses++;
    d.r++;
    y.hours[rec.hr]++;
    y.inTok += rec.inT;
    y.cacheTok += rec.cacheT;
    y.outTok += rec.outT;
    d.tok += rec.inT + rec.cacheT + rec.outT;
    if (rec.model) {
      const fam = formatModelFamily(rec.model);
      y.models[fam] = (y.models[fam] || 0) + 1;
      if (!y.modelTokens[fam]) y.modelTokens[fam] = [0, 0, 0];
      y.modelTokens[fam][0] += rec.inT;
      y.modelTokens[fam][1] += rec.cacheT;
      y.modelTokens[fam][2] += rec.outT;
    }
  }

  return { byYear: pruneYearBuckets(byYear), cwd };
}

// ---------------- Discovery & CrossMem SQLite Enrichment ----------------
function walkJsonlFiles(dir, out = [], maxDepth = 5, depth = 0) {
  if (!dir || depth > maxDepth || !fs.existsSync(dir)) return out;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkJsonlFiles(full, out, maxDepth, depth + 1);
    else if (ent.isFile() && ent.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

// A caller with an independent DB (tests, imports) must not pick up transcripts
// from the account running CrossMem. Only use explicitly supplied directories.
function isExternalIndex(db) {
  if (!db) return false;
  try {
    const main = db.prepare('PRAGMA database_list').all().find((row) => row.name === 'main');
    return !main?.file || path.relative(getPaths().dbPath, main.file) !== '';
  } catch { return true; }
}

function wrappedLocations(cfg, external) {
  const cp = cfg.customPaths || {};
  const loc = external ? {
    agy: { brainDir: cp.agyBrainDir },
    codex: { sessionsDir: cp.codexHome && path.join(cp.codexHome, 'sessions') },
    claude: { projectsDir: cp.claudeConfigDir && path.join(cp.claudeConfigDir, 'projects') },
    opencode: {},
  } : discoverSourceLocations(cfg);
  if (cp.opencodeDataDir) loc.opencode.dbPath = path.join(cp.opencodeDataDir, 'opencode.db');
  return loc;
}

function discoverAllTranscriptFiles(loc, enabled) {
  const items = [];

  // 1. AntiGravity
  if (enabled.has('agy') && loc.agy?.brainDir && fs.existsSync(loc.agy.brainDir)) {
    try {
      const dirs = fs.readdirSync(loc.agy.brainDir, { withFileTypes: true }).filter((d) => d.isDirectory());
      for (const d of dirs) {
        const tp = path.join(loc.agy.brainDir, d.name, '.system_generated', 'logs', 'transcript.jsonl');
        try {
          const st = fs.statSync(tp);
          if (st.size > 0) {
            const nativeId = d.name.toLowerCase();
            items.push({
              sessionUid: `agy:${nativeId}`,
              source: 'agy',
              nativeId,
              filePath: tp,
              mtimeMs: Math.round(st.mtimeMs),
              size: st.size,
            });
          }
        } catch {}
      }
    } catch {}
  }

  // 2. Codex Desktop / CLI
  if (enabled.has('codex') && loc.codex?.sessionsDir && fs.existsSync(loc.codex.sessionsDir)) {
    const codexFiles = walkJsonlFiles(loc.codex.sessionsDir, [], 5);
    // Keep the newest/largest file per native thread UUID so resumed rollouts don't clash
    const bestByUid = new Map();
    for (const fp of codexFiles) {
      try {
        const st = fs.statSync(fp);
        if (st.size <= 0) continue;
        const nativeId = inferCodexNativeId(fp);
        const sessionUid = `codex:${nativeId}`;
        const prev = bestByUid.get(sessionUid);
        if (!prev || st.size > prev.size || st.mtimeMs > prev.mtimeMs) {
          bestByUid.set(sessionUid, {
            sessionUid,
            source: 'codex',
            nativeId,
            filePath: fp,
            mtimeMs: Math.round(st.mtimeMs),
            size: st.size,
          });
        }
      } catch {}
    }
    for (const it of bestByUid.values()) items.push(it);
  }

  // 3. Claude Code / Claude Desktop Code tab
  if (enabled.has('claude') && loc.claude?.projectsDir && fs.existsSync(loc.claude.projectsDir)) {
    const claudeFiles = walkJsonlFiles(loc.claude.projectsDir, [], 4);
    for (const fp of claudeFiles) {
      try {
        const st = fs.statSync(fp);
        if (st.size <= 0) continue;
        const nativeId = path.basename(fp, '.jsonl').toLowerCase();
        items.push({
          sessionUid: `claude:${nativeId}`,
          source: 'claude',
          nativeId,
          filePath: fp,
          mtimeMs: Math.round(st.mtimeMs),
          size: st.size,
        });
      } catch {}
    }
  }

  return items;
}

function readCrossmemDbMetadata(db, cfg) {
  const chatMeta = new Map();
  if (!db) return chatMeta;
  try {
    const rows = db.prepare(`
      SELECT s.session_uid, s.source, s.native_id, s.title, s.cwd, s.is_subagent,
             s.file_path, s.file_size, s.mtime_ms, s.model_hint, s.turn_count, s.last_activity_at,
             s.project_key, COALESCE(p.label, '') AS project_label
      FROM sessions s
      LEFT JOIN projects p ON p.project_key = s.project_key
      WHERE s.source IN (${ALL_SOURCES.map(() => '?').join(',')})
    `).all(...ALL_SOURCES);
    for (const r of rows) {
      const indexed = r.source === 'opencode' || r.source === 'kiro';
      const uid = indexed ? r.session_uid : r.session_uid.toLowerCase();
      if (!uid.startsWith(r.source + ':')) continue;
      const ws = String(r.project_label || '').trim() || (r.cwd ? path.basename(String(r.cwd)) : '');
      const cleanWs = GENERIC_WS_RE.test(ws) ? '' : ws;
      const meta = {
        sessionUid: uid,
        source: String(r.source || ''),
        nativeId: r.native_id,
        title: String(r.title || '').trim(),
        workspace: cleanWs,
        isSubagent: Boolean(r.is_subagent),
        excluded: isPathExcluded(r.cwd, cfg) || isPathExcluded(r.file_path, cfg),
        ...(indexed && {
          indexed, filePath: r.file_path, size: r.turn_count, mtimeMs: r.mtime_ms,
          stamp: JSON.stringify([r.file_size, r.last_activity_at, r.model_hint]),
          model: r.model_hint,
        }),
      };
      chatMeta.set(uid, meta);
    }
  } catch {}
  return chatMeta;
}

async function readCrossmemSignals(db, includedUids) {
  const fileCounts = {};
  const extCounts = {};
  let totalLinks = 0;
  if (db) try {
    for (let pos = 0; pos < includedUids.length; pos += 250) {
      const ids = includedUids.slice(pos, pos + 250);
      const sigRows = db.prepare(`
        SELECT signal_key FROM session_signals
        WHERE signal_type = 'file' AND session_uid IN (${ids.map(() => '?').join(',')})
      `).all(...ids);
      for (const sr of sigRows) {
        totalLinks++;
        const base = path.win32.basename(String(sr.signal_key || ''));
        if (!base || base.length > 64) continue;
        const dot = base.lastIndexOf('.');
        const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
        if (EXT_TO_LANG[ext]) {
          extCounts[ext] = (extCounts[ext] || 0) + 1;
          fileCounts[base] = (fileCounts[base] || 0) + 1;
        }
      }
      if (pos + 250 < includedUids.length) await yieldToIo();
    }
  } catch {}
  return { fileCounts, extCounts, totalLinks };
}

function isGenericWorkspaceName(name) {
  const s = String(name || '').trim();
  if (!s || s.length < 2) return true;
  return GENERIC_WS_RE.test(s) || PURE_UUID_RE.test(s);
}

function resolveWorkspaceName(uid, entry, chatMeta) {
  const m = chatMeta.get(uid);
  if (m && m.workspace && !isGenericWorkspaceName(m.workspace)) return m.workspace;
  if (entry?.cwd) {
    const base = path.basename(String(entry.cwd).replace(/[\\/]+$/, ''));
    if (base && !isGenericWorkspaceName(base)) return base;
  }
  return '';
}

function normalizeRequestedSources(rawSources) {
  if (!rawSources) return [...ALL_SOURCES];
  const arr = Array.isArray(rawSources)
    ? rawSources
    : String(rawSources).split(',');
  if (arr.some((x) => String(x).trim().toLowerCase() === 'all')) return [...ALL_SOURCES];
  return [...new Set(arr.map(normalizeIdeId).filter(Boolean))];
}

// The index already contains redacted turns for both formats. Cache complete
// daily buckets for multi-day chats so period changes never re-read their text.
async function scanIndexedChat(readPage, item, tzMin) {
  const byDay = {};
  const hint = item.model?.split('/').at(-1)?.trim();
  const model = hint && !/^(auto|default|unknown)$/i.test(hint) ? formatModelFamily(hint) : '';
  let after = -1;
  for (;;) {
    const rows = readPage.all(item.sessionUid, after);
    for (const row of rows) {
      after = row.turn_index;
      const ms = Date.parse(row.created_at);
      if (!Number.isFinite(ms) || !['user', 'assistant'].includes(row.role)) continue;
      const { yr, dayKey, hr } = shiftDateToTz(ms, tzMin);
      if (yr < 2020 || yr > 2035) continue;
      const user = row.role === 'user';
      const text = user ? extractCleanUserRequest(row.text) : row.text;
      if (user && !text) continue;
      const y = byDay[dayKey] ??= createEmptyBucket();
      const d = y.days[dayKey] ??= { p: 0, r: 0, tok: 0, ms: 0 };
      const gap = ms - y.lastTs;
      y.activeMs += gap > SESSION_GAP_MS ? (user ? 90_000 : 0) : Math.max(0, gap);
      d.ms = y.activeMs;
      if (!y.firstTs || ms < y.firstTs) y.firstTs = ms;
      y.lastTs = Math.max(ms, y.lastTs);
      recordFileMentions(text, y);
      if (user) {
        recordUserPromptStats(y, d, hr, ms, new Date(ms).toISOString(), text);
      } else {
        for (const tool of row.tool_summary.split(',').map((s) => s.trim()).filter(Boolean)) {
          if (Object.hasOwn(Object.prototype, tool)) continue;
          y.tools[tool] = (y.tools[tool] || 0) + 1;
          y.toolCallsTotal++;
        }
        // Both parsers synthesize these records for tool-only turns.
        if (row.tool_summary && /^\[tools: .*\]$/.test(text)) continue;
        y.responses++;
        d.r++;
        y.hours[hr]++;
        if (model) y.models[model] = (y.models[model] || 0) + 1;
      }
    }
    if (rows.length < 128) break;
    await yieldToIo();
  }
  const years = {};
  for (const [key, y] of Object.entries(byDay)) (years[key.slice(0, 4)] ??= []).push(y);
  const byYear = Object.fromEntries(Object.entries(years).map(([yr, list]) => [yr, mergeBuckets(list)]));
  return {
    byYear: pruneYearBuckets(byYear),
    ...(Object.keys(byDay).length > 1 && { byDay: pruneYearBuckets(byDay) }),
  };
}

// OpenCode's v2 totals are per session, not per indexed turn. Never attribute
// them to a partial period or to a newer version of the conversation.
function openCodeTotalsReader(dbPath) {
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const stmt = db.prepare(`SELECT tokens_input, tokens_cache_read, tokens_output, tokens_reasoning,
      time_created, time_updated FROM session_v2 WHERE id = ?`);
    return {
      close: () => db.close(),
      read(item) {
        const row = stmt.get(item.nativeId);
        if (!row || Math.max(row.time_created, row.time_updated) !== item.mtimeMs) return;
        const numbers = [row.tokens_input, row.tokens_cache_read, row.tokens_output, row.tokens_reasoning];
        if (!numbers.every((n) => Number.isSafeInteger(n) && n >= 0) || !numbers.some(Boolean)) return;
        return [row.tokens_input, row.tokens_cache_read, row.tokens_output + row.tokens_reasoning];
      },
    };
  } catch {
    try { db?.close(); } catch {}
    return null;
  }
}

function wholeChatBucket(entry, bucket) {
  if (!entry.sessionTokens) return bucket;
  const [inTok, cacheTok, outTok] = entry.sessionTokens;
  const [model] = Object.keys(bucket.models);
  return { ...bucket, inTok, cacheTok, outTok,
    modelTokens: model ? { [model]: entry.sessionTokens } : {} };
}

// ---------------- Analytics Helpers (Streaks, Clock, Archetype) ----------------
function computeStreaks(daysMap, fromDate, toDate) {
  const activeDates = Object.keys(daysMap)
    .filter((k) => {
      const d = daysMap[k];
      if (!d || (d.p + d.r) <= 0) return false;
      if (fromDate && k < fromDate) return false;
      if (toDate && k > toDate) return false;
      return true;
    })
    .sort();

  if (activeDates.length === 0) {
    return { activeDays: 0, longestStreak: 0, longestStreakRange: null, currentStreak: 0, biggestDay: null };
  }

  let longest = 1;
  let longestStart = activeDates[0];
  let longestEnd = activeDates[0];
  let cur = 1;
  let curStart = activeDates[0];

  const toDayNum = (s) => Math.floor(Date.parse(s + 'T00:00:00Z') / 86_400_000);
  let prevNum = toDayNum(activeDates[0]);

  for (let i = 1; i < activeDates.length; i++) {
    const num = toDayNum(activeDates[i]);
    if (num === prevNum + 1) {
      cur++;
    } else {
      cur = 1;
      curStart = activeDates[i];
    }
    if (cur > longest) {
      longest = cur;
      longestStart = curStart;
      longestEnd = activeDates[i];
    }
    prevNum = num;
  }

  let biggestDay = null;
  for (const k of activeDates) {
    const d = daysMap[k];
    const score = d.p * 3 + d.r + d.tok / 200_000;
    if (!biggestDay || score > biggestDay._score) {
      biggestDay = {
        date: k,
        prompts: d.p,
        responses: d.r,
        tokens: d.tok,
        minutes: Math.round(d.ms / 60_000),
        _score: score,
      };
    }
  }
  if (biggestDay) delete biggestDay._score;

  return {
    activeDays: activeDates.length,
    longestStreak: longest,
    longestStreakRange: { from: longestStart, to: longestEnd },
    currentStreak: cur,
    biggestDay,
  };
}

function computeCircularAvgHour(hours) {
  let sinSum = 0;
  let cosSum = 0;
  let total = 0;
  for (let h = 0; h < 24; h++) {
    const w = hours[h] || 0;
    if (w <= 0) continue;
    const rad = ((h + 0.5) / 24) * 2 * Math.PI;
    sinSum += w * Math.sin(rad);
    cosSum += w * Math.cos(rad);
    total += w;
  }
  if (total === 0) return 14;
  let ang = Math.atan2(sinSum, cosSum);
  if (ang < 0) ang += 2 * Math.PI;
  return (ang / (2 * Math.PI)) * 24;
}

function pickTwinCity(avgLocalHour, tzOffsetMin) {
  const userUtcOffset = -tzOffsetMin / 60;
  let delta = Math.round(14 - avgLocalHour);
  let targetUtc = Math.round(userUtcOffset + delta);
  while (targetUtc > 12) targetUtc -= 24;
  while (targetUtc < -10) targetUtc += 24;
  const city = TWIN_CITIES[String(targetUtc)] || TWIN_CITIES['0'];
  return {
    ...city,
    utcOffset: targetUtc,
    avgLocalHour: Math.round(avgLocalHour * 10) / 10,
  };
}

function computePromptAgeAndArchetype(metrics) {
  const {
    prompts, politePct, nightPct, earlyPct, avgPromptChars,
    exclamPct, questionPct, emojiPer100, subagentCalls,
    totalTools, thinkingCount, responses, editCalls, longestStreak, totalHours,
  } = metrics;

  let age = 29;
  const reasons = [];

  if (politePct >= 22) {
    age += 9;
    reasons.push({ key: 'polite_high', val: Math.round(politePct) });
  } else if (politePct >= 10) {
    age += 4;
    reasons.push({ key: 'polite_mid', val: Math.round(politePct) });
  } else if (prompts >= 25 && politePct <= 2) {
    age -= 3;
    reasons.push({ key: 'terse_direct', val: Math.round(politePct) });
  }

  if (nightPct >= 28) {
    age -= 6;
    reasons.push({ key: 'night_owl', val: Math.round(nightPct) });
  } else if (nightPct >= 16) {
    age -= 3;
    reasons.push({ key: 'late_night', val: Math.round(nightPct) });
  } else if (earlyPct >= 26) {
    age += 6;
    reasons.push({ key: 'early_bird', val: Math.round(earlyPct) });
  }

  if (avgPromptChars >= 420) {
    age += 6;
    reasons.push({ key: 'architect_prompts', val: Math.round(avgPromptChars) });
  } else if (avgPromptChars > 0 && avgPromptChars <= 85) {
    age -= 4;
    reasons.push({ key: 'rapid_prompts', val: Math.round(avgPromptChars) });
  }

  if (emojiPer100 >= 25) {
    age -= 4;
    reasons.push({ key: 'emoji_rich', val: Math.round(emojiPer100) });
  }
  if (exclamPct >= 25) {
    age -= 2;
    reasons.push({ key: 'high_energy', val: Math.round(exclamPct) });
  }
  if (questionPct >= 45) {
    age += 3;
    reasons.push({ key: 'curious_mind', val: Math.round(questionPct) });
  }
  if (subagentCalls >= 20) {
    age += 3;
    reasons.push({ key: 'orchestrator', val: subagentCalls });
  }
  if (longestStreak >= 14) {
    age += 2;
    reasons.push({ key: 'iron_streak', val: longestStreak });
  }

  const promptAge = Math.max(19, Math.min(58, Math.round(age)));
  const thinkRatio = responses > 0 ? thinkingCount / responses : 0;

  let archetype = 'builder';
  if (subagentCalls >= 25) archetype = 'orchestrator';
  else if (nightPct >= 26) archetype = 'night_architect';
  else if (thinkRatio >= 0.45 && avgPromptChars >= 240) archetype = 'deep_thinker';
  else if (politePct >= 22) archetype = 'gentle_mentor';
  else if (editCalls >= 250 || totalTools >= 1500) archetype = 'ship_machine';
  else if (earlyPct >= 25) archetype = 'dawn_sprinter';
  else if (totalHours >= 80) archetype = 'marathon_dev';

  return { promptAge, ageReasons: reasons.slice(0, 3), archetype };
}

function estimateBucketCost(modelTokens, inTok, cacheTok, outTok) {
  let estInputCost = 0;
  let estCacheCost = 0;
  let estOutputCost = 0;
  let estNoCacheInputCost = 0;
  let taggedIn = 0;
  let taggedCache = 0;
  let taggedOut = 0;

  for (const [mName, [mi, mc, mo]] of Object.entries(modelTokens || {})) {
    const r = getModelRefRates(mName);
    taggedIn += mi;
    taggedCache += mc;
    taggedOut += mo;
    estInputCost += (mi / 1e6) * r.inPerM;
    estCacheCost += (mc / 1e6) * r.cachePerM;
    estOutputCost += (mo / 1e6) * r.outPerM;
    estNoCacheInputCost += ((mi + mc) / 1e6) * r.inPerM;
  }

  const remIn = Math.max(0, inTok - taggedIn);
  const remCache = Math.max(0, cacheTok - taggedCache);
  const remOut = Math.max(0, outTok - taggedOut);
  if (remIn || remCache || remOut) {
    const r = getModelRefRates('default');
    estInputCost += (remIn / 1e6) * r.inPerM;
    estCacheCost += (remCache / 1e6) * r.cachePerM;
    estOutputCost += (remOut / 1e6) * r.outPerM;
    estNoCacheInputCost += ((remIn + remCache) / 1e6) * r.inPerM;
  }
  const totalUsd = estInputCost + estCacheCost + estOutputCost;
  const cacheSavingsUsd = Math.max(0, estNoCacheInputCost - (estInputCost + estCacheCost));
  return {
    inputUsd: estInputCost,
    cacheReadUsd: estCacheCost,
    outputUsd: estOutputCost,
    totalUsd,
    cacheSavingsUsd,
  };
}

// ---------------- Progress & Shared Cache Manager ----------------
const progressState = {
  running: false,
  scanned: 0,
  total: 0,
  cachedHits: 0,
  startedAt: 0,
  finishedAt: 0,
  lastDurationMs: 0,
  error: null,
};

let currentJob = null;
const memoryCaches = new WeakMap();
let recentCache;

async function loadCache(cacheFile, db) {
  if (!cacheFile) return memoryCaches.get(db);
  try {
    const stat = await fs.promises.stat(cacheFile);
    const key = [cacheFile, stat.size, stat.mtimeMs, stat.ino].join('|');
    const hit = recentCache?.key === key && recentCache.ref.deref();
    if (hit) return hit;
    const cache = JSON.parse(await fs.promises.readFile(cacheFile, 'utf8'));
    // v4 transcript buckets are unchanged. Reuse them when adding indexed
    // sources instead of parsing an existing multi-gigabyte archive again.
    if (![4, CACHE_SCHEMA_VERSION].includes(cache?.version) || !cache.files || typeof cache.files !== 'object') return;
    recentCache = { key, ref: new WeakRef(cache) };
    return cache;
  } catch {}
}

async function saveCache(cacheFile, db, cache) {
  if (!cacheFile) return memoryCaches.set(db, cache);
  const tmp = `${cacheFile}.tmp-${process.pid}-${Date.now()}`;
  try {
    await fs.promises.mkdir(path.dirname(cacheFile), { recursive: true });
    await fs.promises.writeFile(tmp, JSON.stringify(cache), { mode: 0o600 });
    await fs.promises.rename(tmp, cacheFile);
    recentCache = null;
  } catch {
    await fs.promises.unlink(tmp).catch(() => {});
  }
}

export function getWrappedProgress() {
  return { ...progressState };
}

async function scanBySource(source, filePath, tzMin, rangeFilter = null) {
  if (source === 'codex') return scanCodexTranscriptFile(filePath, tzMin, rangeFilter);
  if (source === 'claude') return scanClaudeTranscriptFile(filePath, tzMin, rangeFilter);
  if (source === 'agy') return scanAgyTranscriptFile(filePath, tzMin, rangeFilter);
  throw new Error('Unsupported transcript format');
}

async function ensureCacheUpToDate(cfg, cacheFile, tzMin, forceRefresh, db, chatMeta, external) {
  const key = JSON.stringify([cacheFile, tzMin, cfg.customPaths, cfg.enabledSources, cfg.excludePaths]);
  while (currentJob) {
    if (currentJob.key === key && currentJob.db === db && (!forceRefresh || currentJob.forceRefresh)) {
      return currentJob.promise;
    }
    await currentJob.promise.catch(() => {});
  }

  const runScan = async () => {
    const t0 = Date.now();
    progressState.running = true;
    progressState.scanned = 0;
    progressState.total = 0;
    progressState.cachedHits = 0;
    progressState.startedAt = t0;
    progressState.error = null;

    const previous = !forceRefresh && await loadCache(cacheFile, db);
    const reusable = previous && previous.tzOffsetMin === tzMin;
    const cache = { version: CACHE_SCHEMA_VERSION, tzOffsetMin: tzMin, files: reusable ? { ...previous.files } : {} };
    const enabled = new Set(normalizeRequestedSources(cfg.enabledSources));
    const loc = wrappedLocations(cfg, external);
    const activeFiles = discoverAllTranscriptFiles(loc, enabled).filter((item) =>
      !isPathExcluded(item.filePath, cfg) && !chatMeta.get(item.sessionUid)?.excluded);
    for (const item of chatMeta.values()) {
      if (item.indexed && enabled.has(item.source) && !item.excluded) activeFiles.push(item);
    }
    progressState.total = activeFiles.length;
    const seen = new Set();
    let cacheDirty = !reusable || previous.version !== CACHE_SCHEMA_VERSION;
    let readPage;
    let totals;

    const CONCURRENCY = 6;
    let cursor = 0;
    const worker = async () => {
      while (cursor < activeFiles.length) {
        const item = activeFiles[cursor++];
        seen.add(item.sessionUid);
        const cached = cache.files[item.sessionUid];
        if (cached && cached.source === item.source && cached.filePath === item.filePath
            && cached.mtimeMs === item.mtimeMs && cached.size === item.size
            && cached.stamp === item.stamp && cached.byYear && !isPathExcluded(cached.cwd, cfg)) {
          progressState.cachedHits++;
          progressState.scanned++;
          continue;
        }
        try {
          let res;
          if (item.indexed) {
            readPage ??= db.prepare(`SELECT turn_index, role, text, created_at, tool_summary
              FROM messages WHERE session_uid = ? AND turn_index > ? ORDER BY turn_index LIMIT 128`);
            res = await scanIndexedChat(readPage, item, tzMin);
            if (item.source === 'opencode' && loc.opencode?.dbPath &&
                item.filePath === `${loc.opencode.dbPath}#${item.nativeId}`) {
              if (totals === undefined) totals = openCodeTotalsReader(loc.opencode.dbPath);
              try { res.sessionTokens = totals?.read(item); } catch {}
            }
            if (cursor % 32 === 0) await yieldToIo();
          } else {
            res = await scanBySource(item.source, item.filePath, tzMin);
          }
          if (isPathExcluded(res.cwd, cfg)) {
            seen.delete(item.sessionUid);
            continue;
          }
          cache.files[item.sessionUid] = {
            source: item.source,
            nativeId: item.nativeId,
            filePath: item.filePath,
            mtimeMs: item.mtimeMs,
            size: item.size,
            stamp: item.stamp,
            cwd: res.cwd || '',
            byYear: res.byYear,
            byDay: res.byDay,
            sessionTokens: res.sessionTokens,
          };
          cacheDirty = true;
        } catch {
          seen.delete(item.sessionUid);
        } finally { progressState.scanned++; }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, activeFiles.length)) }, worker));
    } finally { totals?.close(); }

    for (const key of Object.keys(cache.files)) {
      if (!seen.has(key)) {
        delete cache.files[key];
        cacheDirty = true;
      }
    }

    if (cacheDirty) await saveCache(cacheFile, db, cache);
    return cache;
  };

  const promise = runScan().finally(() => {
    progressState.running = false;
    progressState.finishedAt = Date.now();
    progressState.lastDurationMs = progressState.finishedAt - progressState.startedAt;
    currentJob = null;
  });
  currentJob = { key, db, promise, forceRefresh };
  return promise;
}

// ---------------- Public API: buildWrappedStats ----------------
export async function buildWrappedStats(options = {}) {
  const paths = getPaths();
  const external = isExternalIndex(options.db);
  const cfg = options.cfg || (external ? DEFAULT_CONFIG : loadConfig());
  const ownDb = !options.db;
  let db = options.db || null;
  if (!db) {
    try {
      if (fs.existsSync(paths.dbPath)) db = openDatabase(paths.dbPath);
    } catch {}
  }

  try {
    const cacheFile = options.cacheFile || (external ? null : path.join(paths.home, 'wrapped-cache-v2.json'));
    const yearNum = Math.max(2020, Math.min(2035, parseInt(options.year, 10) || new Date().getFullYear()));
    const tzMin = Number.isFinite(Number(options.tzOffsetMin))
      ? Math.max(-840, Math.min(840, Math.round(Number(options.tzOffsetMin))))
      : new Date().getTimezoneOffset();
    const forceRefresh = Boolean(options.forceRefresh);
    const requestedPeriod = String(options.period || 'year').toLowerCase();
    const periodMode = VALID_PERIOD_MODES.has(requestedPeriod) ? requestedPeriod : 'year';
    const requestedFrom = String(options.from || '').trim();
    const requestedTo = String(options.to || '').trim();

    const selectedSources = normalizeRequestedSources(options.sources);
    const selectedSourceSet = new Set(selectedSources);

    const rawScope = String(options.scope || 'all').toLowerCase();
    const scopeProject = String(options.project || '').trim().slice(0, 140);
    const rawConvArr = Array.isArray(options.convIds)
      ? options.convIds
      : String(options.convIds || '').split(',');
    const scopeMode = ['project', 'chats'].includes(rawScope) ? rawScope : 'all';
    const requestedIds = new Set(rawConvArr.map((x) => String(x || '').trim())
      .filter((x) => SESSION_ID_RE.test(x)).slice(0, 100));
    const chatMeta = readCrossmemDbMetadata(db, cfg);
    const cache = await ensureCacheUpToDate(cfg, cacheFile, tzMin, forceRefresh, db, chatMeta, external);
    const inScope = (uid, entry) => {
      if (scopeMode === 'chats') return requestedIds.has(uid) || requestedIds.has(entry.nativeId);
      if (scopeMode === 'project') return scopeProject && resolveWorkspaceName(uid, entry, chatMeta) === scopeProject;
      return true;
    };

    // 1. The source picker always describes all available IDEs. Dates and
    // activity, including an explicit chat selection, use the intersection.
    const availableYearsSet = new Set();
    let minDate = null;
    let maxDate = null;
    const allIdeOverview = Object.fromEntries(ALL_SOURCES.map((src) =>
      [src, { ...IDE_META[src], chats: 0, matchingChats: 0, prompts: 0, tokens: 0 }]));
    const scoped = [];
    for (const [uid, entry] of Object.entries(cache.files)) {
      if (!entry?.byYear || !ALL_SOURCES.includes(entry.source)) continue;
      const src = entry.source;
      const selected = selectedSourceSet.has(src) && inScope(uid, entry);
      let entryHasAny = false;
      let entryPrompts = 0;
      let entryTok = entry.sessionTokens?.reduce((a, b) => a + b, 0) || 0;
      for (const [yk, yv] of Object.entries(entry.byYear)) {
        if ((yv.prompts || 0) + (yv.responses || 0) <= 0) continue;
        entryHasAny = true;
        entryPrompts += yv.prompts || 0;
        entryTok += (yv.inTok || 0) + (yv.cacheTok || 0) + (yv.outTok || 0);
        if (selected) {
          availableYearsSet.add(Number(yk));
          for (const [dk, dv] of Object.entries(yv.days || {})) {
            if (((dv.p || 0) + (dv.r || 0)) <= 0) continue;
            if (!minDate || dk < minDate) minDate = dk;
            if (!maxDate || dk > maxDate) maxDate = dk;
          }
        }
      }
      if (entryHasAny) {
        if (selected) scoped.push({ uid, source: src, entry });
        allIdeOverview[src].chats++;
        allIdeOverview[src].prompts += entryPrompts;
        allIdeOverview[src].tokens += entryTok;
      }
    }

    const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);
    const targetYear = (options.year || availableYearsSet.has(yearNum)) ? yearNum : (availableYears[0] || yearNum);
    const yearStr = String(targetYear);
    const todayKey = shiftDateToTz(Date.now(), tzMin).dayKey;

    let fromDate = `${yearStr}-01-01`;
    let toDate = `${yearStr}-12-31`;
    if (periodMode === '7d') {
      toDate = todayKey;
      fromDate = addDaysToIsoKey(todayKey, -6);
    } else if (periodMode === '30d') {
      toDate = todayKey;
      fromDate = addDaysToIsoKey(todayKey, -29);
    } else if (periodMode === '90d') {
      toDate = todayKey;
      fromDate = addDaysToIsoKey(todayKey, -89);
    } else if (periodMode === 'all') {
      fromDate = minDate || `${yearStr}-01-01`;
      toDate = maxDate || todayKey;
    } else if (periodMode === 'custom') {
      const cleanFrom = ISO_DATE_RE.test(requestedFrom) ? requestedFrom : '';
      const cleanTo = ISO_DATE_RE.test(requestedTo) ? requestedTo : '';
      toDate = cleanTo || todayKey;
      fromDate = cleanFrom || addDaysToIsoKey(toDate, -29);
      if (fromDate > toDate) {
        const tmpD = fromDate;
        fromDate = toDate;
        toDate = tmpD;
      }
    }
    const spanDays = diffDaysInclusive(fromDate, toDate);

    // 2. Show how many chats each IDE would contribute with the current
    // date + project/chat filters, including IDEs outside the active selection.
    // The project picker is scoped to the chosen IDEs, before project filtering.
    const availProjMap = new Map();
    for (const [uid, entry] of Object.entries(cache.files)) {
      if (!entry || !entry.byYear) continue;
      const src = entry.source;
      if (!ALL_SOURCES.includes(src)) continue;
      let pCnt = 0;
      let hasAct = false;
      for (const yv of Object.values(entry.byYear)) {
        if (!yv || ((yv.prompts || 0) + (yv.responses || 0)) === 0) continue;
        for (const [key, day] of Object.entries(yv.days)) {
          if (periodMode !== 'all' && (key < fromDate || key > toDate)) continue;
          if (!(day.p || day.r)) continue;
          hasAct = true;
          pCnt += day.p || 0;
        }
      }
      if (!hasAct) continue;
      if (inScope(uid, entry)) allIdeOverview[src].matchingChats++;
      if (!selectedSourceSet.has(src)) continue;
      const ws = resolveWorkspaceName(uid, entry, chatMeta);
      if (!ws) continue;
      const prev = availProjMap.get(ws) || { name: ws, chats: 0, prompts: 0, sources: new Set() };
      prev.chats++;
      prev.prompts += pCnt;
      prev.sources.add(src);
      availProjMap.set(ws, prev);
    }
    const availableProjects = Array.from(availProjMap.values())
      .map((p) => ({ name: p.name, chats: p.chats, prompts: p.prompts, sources: Array.from(p.sources) }))
      .sort((a, b) => (b.prompts - a.prompts) || (b.chats - a.chats) || a.name.localeCompare(b.name))
      .slice(0, 60);

    // 3. Filter conversations by source, scope, and period (hybrid zero-cache-bust boundary scan)
    const convBuckets = [];
    const boundaryJobs = [];
    const wholeUids = [];
    for (const item of scoped) {
      const { uid, entry } = item;
      const years = Object.values(entry.byYear);
      if (periodMode === 'year') {
        const y = entry.byYear[yearStr];
        if (!y || !(y.prompts || y.responses)) continue;
        if (years.length === 1) wholeUids.push(uid);
        convBuckets.push({ ...item, y: years.length === 1 ? wholeChatBucket(entry, y) : y });
        continue;
      }
      if (periodMode === 'all') {
        wholeUids.push(uid);
        convBuckets.push({ ...item, y: wholeChatBucket(entry, mergeBuckets(years)) });
        continue;
      }

      const dateKeys = years.flatMap((y) => Object.keys(y.days));
      const inside = dateKeys.filter((dk) => dk >= fromDate && dk <= toDate);
      if (!inside.length) continue;
      if (inside.length === dateKeys.length) {
        wholeUids.push(uid);
        convBuckets.push({ ...item, y: wholeChatBucket(entry, mergeBuckets(years)) });
      } else if (entry.byDay) {
        const y = mergeBuckets(inside.map((key) => entry.byDay[key]));
        if (y?.prompts || y?.responses) convBuckets.push({ ...item, y });
      } else {
        boundaryJobs.push(item);
      }
    }

    let boundaryRescanned = 0;
    if (boundaryJobs.length > 0) {
      let bCursor = 0;
      const bWorker = async () => {
        while (bCursor < boundaryJobs.length) {
          const job = boundaryJobs[bCursor++];
          if (!job.entry?.filePath || !fs.existsSync(job.entry.filePath)) continue;
          try {
            const res = await scanBySource(job.source, job.entry.filePath, tzMin, { fromDate, toDate });
            const rBucket = res?.byYear?.range;
            boundaryRescanned++;
            if (rBucket && ((rBucket.prompts || 0) + (rBucket.responses || 0)) > 0) {
              convBuckets.push({ uid: job.uid, source: job.source, entry: job.entry, y: rBucket });
            }
          } catch {}
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, boundaryJobs.length) }, bWorker));
    }

    const scopeConvIds = scopeMode === 'chats' ? convBuckets.map(({ uid }) => uid) : [];
    // Signals have no timestamp. Partial periods rely on dated file mentions only.
    const { fileCounts, extCounts, totalLinks } = await readCrossmemSignals(db, wholeUids);

    // 4. Aggregate totals + per-IDE split
    let totalChats = 0;
    let humanChats = 0;
    let subagentChats = 0;
    let prompts = 0;
    let responses = 0;
    let checkpoints = 0;
    let activeMs = 0;
    let inTok = 0;
    let cacheTok = 0;
    let outTok = 0;
    let thinkingCount = 0;
    let thinkingChars = 0;
    let toolCallsTotal = 0;
    let thanks = 0;
    let please = 0;
    let polite = 0;
    let exclam = 0;
    let questions = 0;
    let emoji = 0;
    let promptChars = 0;
    let promptWords = 0;
    let firstPrompt = null;
    let longestChat = null;

    const tools = {};
    const models = {};
    const modelTokens = {};
    const hours = new Array(24).fill(0);
    const userHours = new Array(24).fill(0);
    const days = {};
    const words = {};
    const projects = {};

    const ideBuckets = {};
    for (const src of ALL_SOURCES) {
      ideBuckets[src] = {
        ...IDE_META[src],
        chats: 0,
        meteredChats: 0,
        humanChats: 0,
        prompts: 0,
        responses: 0,
        activeMs: 0,
        inTok: 0,
        cacheTok: 0,
        outTok: 0,
        models: {},
        modelTokens: {},
        hours: new Array(24).fill(0),
      };
    }

    for (const { uid, source, entry, y } of convBuckets) {
      if (!y || ((y.prompts || 0) + (y.responses || 0)) === 0) continue;

      const meta = chatMeta.get(uid) || {};
      const isHuman = (y.prompts || 0) > 0 && !meta.isSubagent;

      totalChats++;
      if (isHuman) humanChats++;
      else subagentChats++;

      prompts += y.prompts || 0;
      responses += y.responses || 0;
      checkpoints += y.checkpoints || 0;
      if (isHuman) activeMs += y.activeMs || 0;
      inTok += y.inTok || 0;
      cacheTok += y.cacheTok || 0;
      outTok += y.outTok || 0;
      thinkingCount += y.thinkingCount || 0;
      thinkingChars += y.thinkingChars || 0;
      toolCallsTotal += y.toolCallsTotal || 0;
      thanks += y.thanks || 0;
      please += y.please || 0;
      polite += y.polite || 0;
      exclam += y.exclam || 0;
      questions += y.questions || 0;
      emoji += y.emoji || 0;
      promptChars += y.promptChars || 0;
      promptWords += y.promptWords || 0;

      // Per-IDE accumulation
      const ib = ideBuckets[source];
      ib.chats++;
      if (y.inTok || y.cacheTok || y.outTok) ib.meteredChats++;
      if (isHuman) {
        ib.humanChats++;
        ib.activeMs += y.activeMs || 0;
      }
      ib.prompts += y.prompts || 0;
      ib.responses += y.responses || 0;
      ib.inTok += y.inTok || 0;
      ib.cacheTok += y.cacheTok || 0;
      ib.outTok += y.outTok || 0;

      const ws = resolveWorkspaceName(uid, entry, chatMeta);

      if (isHuman && y.firstPrompt && (!firstPrompt || y.firstPrompt.ms < firstPrompt.ms)) {
        firstPrompt = {
          ...y.firstPrompt,
          convId: uid,
          source,
          title: meta.title || '',
          workspace: ws,
        };
      }

      if (isHuman && (!longestChat || (y.prompts || 0) > longestChat.prompts)) {
        longestChat = {
          convId: uid,
          source,
          title: meta.title || (y.firstPrompt?.text?.slice(0, 64)) || 'Untitled',
          workspace: ws,
          prompts: y.prompts || 0,
          responses: y.responses || 0,
          minutes: Math.round((y.activeMs || 0) / 60_000),
        };
      }

      for (const [k, v] of Object.entries(y.tools || {})) tools[k] = (tools[k] || 0) + v;
      for (const [k, v] of Object.entries(y.models || {})) {
        models[k] = (models[k] || 0) + v;
        ib.models[k] = (ib.models[k] || 0) + v;
      }
      for (const [k, arr] of Object.entries(y.modelTokens || {})) {
        if (!modelTokens[k]) modelTokens[k] = [0, 0, 0];
        modelTokens[k][0] += arr[0] || 0;
        modelTokens[k][1] += arr[1] || 0;
        modelTokens[k][2] += arr[2] || 0;
        if (!ib.modelTokens[k]) ib.modelTokens[k] = [0, 0, 0];
        ib.modelTokens[k][0] += arr[0] || 0;
        ib.modelTokens[k][1] += arr[1] || 0;
        ib.modelTokens[k][2] += arr[2] || 0;
      }
      for (const [fn, fc] of Object.entries(y.files || {})) fileCounts[fn] = (fileCounts[fn] || 0) + fc;
      for (const [ex, ec] of Object.entries(y.exts || {})) extCounts[ex] = (extCounts[ex] || 0) + ec;

      for (let h = 0; h < 24; h++) {
        const hv = (y.hours && y.hours[h]) || 0;
        const uhv = (y.userHours && y.userHours[h]) || 0;
        hours[h] += hv;
        userHours[h] += uhv;
        ib.hours[h] += (uhv || hv);
      }
      for (const [dk, dv] of Object.entries(y.days || {})) {
        if (!days[dk]) days[dk] = { p: 0, r: 0, tok: 0, ms: 0 };
        days[dk].p += dv.p || 0;
        days[dk].r += dv.r || 0;
        days[dk].tok += dv.tok || 0;
        if (isHuman) days[dk].ms += dv.ms || 0;
      }
      for (const [w, wc] of Object.entries(y.words || {})) words[w] = (words[w] || 0) + wc;

      if (ws) {
        if (!projects[ws]) {
          projects[ws] = { name: ws, chats: 0, prompts: 0, responses: 0, activeMs: 0, tokens: 0, sources: new Set() };
        }
        projects[ws].chats++;
        projects[ws].prompts += y.prompts || 0;
        projects[ws].responses += y.responses || 0;
        if (isHuman) projects[ws].activeMs += y.activeMs || 0;
        projects[ws].tokens += (y.inTok || 0) + (y.cacheTok || 0) + (y.outTok || 0);
        projects[ws].sources.add(source);
      }
    }

    // Build IDE Split array (only IDEs with actual activity in this filtered view)
    const rawIdeActive = Object.values(ideBuckets).filter((ib) => ib.chats > 0 && (ib.prompts > 0 || ib.responses > 0));
    const totalIdeWeight = rawIdeActive.reduce((acc, ib) => acc + Math.max(ib.activeMs, ib.prompts * 90_000, ib.responses * 10_000), 0) || 1;
    const ideSplit = rawIdeActive
      .sort((a, b) => (b.activeMs + b.prompts * 90_000) - (a.activeMs + a.prompts * 90_000))
      .map((ib) => {
        const w = Math.max(ib.activeMs, ib.prompts * 90_000, ib.responses * 10_000);
        const cost = estimateBucketCost(ib.modelTokens, ib.inTok, ib.cacheTok, ib.outTok);
        let pkH = 14;
        for (let h = 0; h < 24; h++) {
          if (ib.hours[h] > ib.hours[pkH]) pkH = h;
        }
        const topMod = topEntries(ib.models, 1)[0];
        return {
          id: ib.id,
          label: ib.label,
          short: ib.short,
          color: ib.color,
          chats: ib.chats,
          humanChats: ib.humanChats,
          prompts: ib.prompts,
          responses: ib.responses,
          minutes: Math.max(1, Math.round(ib.activeMs / 60_000)),
          hours: Math.round((ib.activeMs / 3_600_000) * 10) / 10,
          inputTokens: ib.inTok,
          cacheReadTokens: ib.cacheTok,
          outputTokens: ib.outTok,
          tokens: ib.inTok + ib.cacheTok + ib.outTok,
          tokensAvailable: ib.meteredChats > 0,
          tokensPartial: ib.meteredChats > 0 && ib.meteredChats < ib.chats,
          totalUsd: Math.round(cost.totalUsd * 100) / 100,
          sharePct: Math.max(1, Math.round((w / totalIdeWeight) * 100)),
          peakHour: pkH,
          topModel: topMod ? topMod[0] : '',
        };
      });

    // Projects
    const projectList = Object.values(projects)
      .filter((p) => p.prompts > 0 || p.responses > 0)
      .sort((a, b) => (b.activeMs + b.prompts * 120_000) - (a.activeMs + a.prompts * 120_000));
    const totalProjectWeight = projectList.reduce((acc, p) => acc + Math.max(p.activeMs, p.prompts * 90_000), 0) || 1;
    const topProjects = projectList.slice(0, 6).map((p, idx) => {
      const w = Math.max(p.activeMs, p.prompts * 90_000);
      return {
        rank: idx + 1,
        name: p.name,
        chats: p.chats,
        prompts: p.prompts,
        responses: p.responses,
        minutes: Math.max(1, Math.round(p.activeMs / 60_000)),
        hours: Math.round((p.activeMs / 3_600_000) * 10) / 10,
        tokens: p.tokens,
        sharePct: Math.max(1, Math.round((w / totalProjectWeight) * 100)),
        sources: Array.from(p.sources),
      };
    });

    // Models & API Receipt
    const totalModelResp = Object.values(models).reduce((a, b) => a + b, 0) || 1;
    const topModels = topEntries(models, 6).map(([name, count], idx) => {
      const mt = modelTokens[name] || [0, 0, 0];
      return {
        rank: idx + 1,
        name,
        responses: count,
        sharePct: Math.max(1, Math.round((count / totalModelResp) * 100)),
        inputTokens: mt[0],
        cacheReadTokens: mt[1],
        outputTokens: mt[2],
        totalTokens: mt[0] + mt[1] + mt[2],
      };
    });

    const cost = estimateBucketCost(modelTokens, inTok, cacheTok, outTok);
    const totalTokens = inTok + cacheTok + outTok;
    const meteredChats = rawIdeActive.reduce((n, ib) => n + ib.meteredChats, 0);
    const cacheHitPct = (inTok + cacheTok) > 0 ? Math.round((cacheTok / (inTok + cacheTok)) * 1000) / 10 : 0;
    const approxBooks = Math.round(((totalTokens * 0.75) / WAR_AND_PEACE_WORDS) * 10) / 10;

    // Calendar & streaks
    const streakInfo = computeStreaks(days, fromDate, toDate);
    const calendarDays = {};
    let maxDayActivity = 1;
    for (const [dk, dv] of Object.entries(days)) {
      if (dk < fromDate || dk > toDate) continue;
      const act = (dv.p || 0) * 3 + (dv.r || 0);
      if (act > maxDayActivity) maxDayActivity = act;
      calendarDays[dk] = act;
    }

    const activeDayKeysSorted = Object.keys(calendarDays).sort();
    const activeMonthsSet = new Set(activeDayKeysSorted.map((k) => k.slice(0, 7)));
    const activeMonths = Math.max(1, activeMonthsSet.size);
    let billingDays = spanDays;
    let billingMonths = activeMonths;
    let isProRated = false;
    if (scopeMode === 'chats' && (periodMode === 'all' || periodMode === 'year') && activeDayKeysSorted.length > 0) {
      billingDays = diffDaysInclusive(activeDayKeysSorted[0], activeDayKeysSorted[activeDayKeysSorted.length - 1]);
      if (billingDays < 30) {
        billingMonths = Math.max(0.03, Math.round((billingDays / 30) * 100) / 100);
        isProRated = true;
      } else {
        const spanM = Math.round((billingDays / 30) * 10) / 10;
        billingMonths = Math.max(1, Math.min(activeMonths, spanM));
        isProRated = Math.abs(billingMonths - Math.round(billingMonths)) > 0.01;
      }
    } else if (periodMode !== 'year' && periodMode !== 'all') {
      if (spanDays < 30) {
        billingMonths = Math.max(0.03, Math.round((spanDays / 30) * 100) / 100);
        isProRated = true;
      } else if (spanDays === 30) {
        billingMonths = 1;
        isProRated = false;
      } else {
        const spanMonths = Math.round((spanDays / 30) * 10) / 10;
        billingMonths = Math.max(1, Math.min(activeMonths, spanMonths));
        isProRated = Math.abs(billingMonths - Math.round(billingMonths)) > 0.01;
      }
    }
    const activeIdeCount = ideSplit.length;
    const estSubCost = Math.round(billingMonths * 20 * activeIdeCount * 100) / 100;
    const estMultiplier = estSubCost > 0 ? Math.round((cost.totalUsd / estSubCost) * 10) / 10 : 0;

    let selectedTitle = '';
    if (scopeMode === 'project' && totalChats) {
      selectedTitle = scopeProject;
    } else if (scopeMode === 'chats' && scopeConvIds.length === 1) {
      const mSingle = chatMeta.get(scopeConvIds[0]);
      selectedTitle = (mSingle && mSingle.title) || (firstPrompt?.text ? firstPrompt.text.slice(0, 64) : '');
    }

    // Clock & Twin City
    const clockHours = userHours.some((v) => v > 0) ? userHours : hours;
    const clockTotal = clockHours.reduce((a, b) => a + b, 0) || 1;
    let peakHour = 14;
    for (let h = 0; h < 24; h++) {
      if (clockHours[h] > clockHours[peakHour]) peakHour = h;
    }
    const nightCount = clockHours[23] + clockHours[0] + clockHours[1] + clockHours[2] + clockHours[3] + clockHours[4];
    const earlyCount = clockHours[5] + clockHours[6] + clockHours[7] + clockHours[8] + clockHours[9];
    const nightPct = Math.round((nightCount / clockTotal) * 100);
    const earlyPct = Math.round((earlyCount / clockTotal) * 100);
    const avgLocalHour = computeCircularAvgHour(clockHours);
    const twinCity = pickTwinCity(avgLocalHour, tzMin);

    // Tools
    const topTools = topEntries(tools, 8).map(([name, count], idx) => ({
      rank: idx + 1,
      name,
      count,
      sharePct: toolCallsTotal > 0 ? Math.max(1, Math.round((count / toolCallsTotal) * 100)) : 0,
    }));
    const subagentCalls = (tools.invoke_subagent || 0) + (tools.swarm || 0) + (tools.spawn_agent || 0) + (tools.Agent || 0) + (tools.Task || 0);
    const editCalls = (tools.edit_file || 0) + (tools.write_file || 0) + (tools.replace_file_content || 0)
      + (tools.multi_replace_file_content || 0) + (tools.apply_patch || 0) + (tools.Edit || 0) + (tools.Write || 0);

    // Languages & files
    const langAgg = {};
    for (const [ext, cnt] of Object.entries(extCounts)) {
      const info = EXT_TO_LANG[ext];
      if (!info) continue;
      if (!langAgg[info.name]) langAgg[info.name] = { name: info.name, color: info.color, count: 0 };
      langAgg[info.name].count += cnt;
    }
    const langList = Object.values(langAgg).sort((a, b) => b.count - a.count);
    const totalLangHits = langList.reduce((a, l) => a + l.count, 0) || 1;
    const topLanguages = langList.slice(0, 6).map((l) => ({
      ...l,
      sharePct: Math.max(1, Math.round((l.count / totalLangHits) * 100)),
    }));
    const topFiles = topEntries(fileCounts, 6).map(([name, count], idx) => ({ rank: idx + 1, name, count }));

    // Vibe & Personality
    const topWords = topEntries(words, 10).map(([word, count]) => ({ word, count }));
    const totalMinutes = Math.round(activeMs / 60_000);
    const totalHours = Math.round((activeMs / 3_600_000) * 10) / 10;
    const safePrompts = Math.max(1, prompts);
    const avgPromptChars = prompts > 0 ? Math.round(promptChars / prompts) : 0;
    const politePct = Math.round((polite / safePrompts) * 100);
    const thanksPct = Math.round((thanks / safePrompts) * 100);
    const exclamPct = Math.round((exclam / safePrompts) * 100);
    const questionPct = Math.round((questions / safePrompts) * 100);
    const emojiPer100 = Math.round((emoji / safePrompts) * 100);

    const personality = computePromptAgeAndArchetype({
      prompts, politePct, thanksPct, nightPct, earlyPct, avgPromptChars,
      exclamPct, questionPct, emojiPer100, subagentCalls,
      totalTools: toolCallsTotal, thinkingCount, responses, editCalls,
      longestStreak: streakInfo.longestStreak, totalHours,
    });

    const realH = Math.max(1, Math.round(totalHours));
    const quizSet = new Set([realH]);
    const lowGuess = Math.max(1, Math.round(realH * 0.48));
    const highGuess = Math.max(realH + 5, Math.round(realH * 1.72));
    quizSet.add(lowGuess === realH ? Math.max(1, realH + 3) : lowGuess);
    quizSet.add(highGuess);
    const quizChoices = Array.from(quizSet).sort((a, b) => a - b);

    const osUser = (os.userInfo().username || 'Developer').trim();

    return {
      schemaVersion: CACHE_SCHEMA_VERSION,
      engine: 'crossmem',
      generatedAt: new Date().toISOString(),
      scanDurationMs: progressState.lastDurationMs,
      cachedFiles: progressState.cachedHits,
      scannedFiles: progressState.total,
      year: targetYear,
      availableYears: availableYears.length ? availableYears : [targetYear],
      sources: {
        selected: selectedSources,
        available: ALL_SOURCES.map((id) => allIdeOverview[id]),
      },
      ideSplit,
      period: {
        mode: periodMode,
        from: fromDate,
        to: toDate,
        spanDays,
        minDate: minDate || fromDate,
        maxDate: maxDate || todayKey,
        today: todayKey,
        boundaryRescanned,
      },
      scope: {
        mode: scopeMode,
        project: scopeMode === 'project' ? scopeProject : '',
        convIds: scopeMode === 'chats' ? scopeConvIds : [],
        selectedCount: scopeMode === 'chats' ? scopeConvIds.length : totalChats,
        selectedTitle,
        availableProjects,
      },
      tzOffsetMin: tzMin,
      userName: osUser,
      hasData: totalChats > 0,
      overview: {
        totalChats,
        humanChats,
        subagentChats,
        prompts,
        responses,
        checkpoints,
        totalMinutes,
        totalHours,
        avgPromptsPerChat: humanChats > 0 ? Math.round((prompts / humanChats) * 10) / 10 : 0,
        promptWords,
        avgPromptChars,
        thinkingCount,
        thinkingKChars: Math.round(thinkingChars / 1000),
        graphLinks: totalLinks,
        quizChoices,
        quizAnswer: realH,
      },
      firstPrompt,
      longestChat,
      calendar: {
        ...streakInfo,
        activeMonths,
        maxDayActivity,
        days: calendarDays,
      },
      clock: {
        hours: clockHours,
        allHours: hours,
        peakHour,
        nightPct,
        earlyPct,
        twinCity,
      },
      projects: {
        totalUnique: projectList.length,
        top: topProjects,
      },
      models: {
        totalUnique: Object.keys(models).length,
        top: topModels,
      },
      tokens: {
        available: meteredChats > 0,
        partial: meteredChats > 0 && meteredChats < totalChats,
        input: inTok,
        cacheRead: cacheTok,
        output: outTok,
        total: totalTokens,
        cacheHitPct,
        approxBooks,
        checkpoints,
      },
      receipt: {
        activeMonths,
        billingMonths,
        billingDays,
        activeIdeCount,
        isProRated,
        proPlanEstUsd: estSubCost,
        inputUsd: Math.round(cost.inputUsd * 100) / 100,
        cacheReadUsd: Math.round(cost.cacheReadUsd * 100) / 100,
        outputUsd: Math.round(cost.outputUsd * 100) / 100,
        totalUsd: Math.round(cost.totalUsd * 100) / 100,
        cacheSavingsUsd: Math.round(cost.cacheSavingsUsd * 100) / 100,
        valueMultiplier: estMultiplier,
      },
      toolbox: {
        totalCalls: toolCallsTotal,
        uniqueTools: Object.keys(tools).length,
        subagentCalls,
        editCalls,
        top: topTools,
      },
      codebase: {
        topLanguages,
        topFiles,
        totalUniqueFiles: Object.keys(fileCounts).length,
      },
      vibe: {
        ...personality,
        topWords,
        wordOfYear: topWords[0] || null,
        thanksCount: thanks,
        pleaseCount: please,
        politeCount: polite,
        politePct,
        thanksPct,
        exclamPct,
        questionPct,
        emojiCount: emoji,
      },
    };
  } finally {
    if (ownDb && db) {
      try { db.close(); } catch {}
    }
  }
}

// ---------------- Public API: listWrappedChats ----------------
export async function listWrappedChats(options = {}) {
  const paths = getPaths();
  const external = isExternalIndex(options.db);
  const cfg = options.cfg || (external ? DEFAULT_CONFIG : loadConfig());
  const ownDb = !options.db;
  let db = options.db || null;
  if (!db) {
    try {
      if (fs.existsSync(paths.dbPath)) db = openDatabase(paths.dbPath);
    } catch {}
  }

  try {
    const safeLimit = Math.max(10, Math.min(400, parseInt(options.limit, 10) || 200));
    const qLower = String(options.query || '').trim().toLowerCase();
    const projFilter = String(options.project || '').trim();
    const sourceSet = new Set(normalizeRequestedSources(options.sources));
    const enabled = new Set(normalizeRequestedSources(cfg.enabledSources));
    const cacheFile = options.cacheFile || (external ? null : path.join(paths.home, 'wrapped-cache-v2.json'));
    const chatMeta = readCrossmemDbMetadata(db, cfg);
    let cache = await loadCache(cacheFile, db);
    if (cache?.version !== CACHE_SCHEMA_VERSION || options.forceRefresh) {
      const tz = Number.isFinite(options.tzOffsetMin) ? options.tzOffsetMin : new Date().getTimezoneOffset();
      cache = await ensureCacheUpToDate(cfg, cacheFile, tz, Boolean(options.forceRefresh), db, chatMeta, external);
    }

    const rows = [];
    for (const [uid, entry] of Object.entries(cache.files)) {
      if (!entry || !entry.byYear) continue;
      const src = entry.source;
      if (!sourceSet.has(src) || !enabled.has(src)) continue;
      if (chatMeta.get(uid)?.excluded || isPathExcluded(entry.filePath, cfg) || isPathExcluded(entry.cwd, cfg)) continue;
      if ((src === 'opencode' || src === 'kiro') && !chatMeta.has(uid)) continue;

      let prompts = 0;
      let responses = 0;
      let activeMs = 0;
      let tokens = entry.sessionTokens?.reduce((a, b) => a + b, 0) || 0;
      let lastTs = 0;
      let firstDate = '';
      let lastDate = '';
      let fallbackSnippet = '';

      for (const yv of Object.values(entry.byYear)) {
        if (!yv) continue;
        prompts += yv.prompts || 0;
        responses += yv.responses || 0;
        activeMs += yv.activeMs || 0;
        tokens += (yv.inTok || 0) + (yv.cacheTok || 0) + (yv.outTok || 0);
        if ((yv.lastTs || 0) > lastTs) lastTs = yv.lastTs || 0;
        if (!fallbackSnippet && yv.firstPrompt?.text) fallbackSnippet = yv.firstPrompt.text;
        for (const dk of Object.keys(yv.days || {})) {
          if (!firstDate || dk < firstDate) firstDate = dk;
          if (!lastDate || dk > lastDate) lastDate = dk;
        }
      }
      if (prompts <= 0) continue;

      const meta = chatMeta.get(uid) || {};
      const cleanWs = resolveWorkspaceName(uid, entry, chatMeta);
      if (projFilter && cleanWs !== projFilter) continue;

      const title = (meta.title || fallbackSnippet || (entry.nativeId || uid).slice(0, 8)).slice(0, 96);
      if (qLower && !title.toLowerCase().includes(qLower) && !cleanWs.toLowerCase().includes(qLower) && !uid.toLowerCase().includes(qLower)) {
        continue;
      }
      rows.push({
        convId: uid,
        source: src,
        title,
        workspace: cleanWs,
        prompts,
        responses,
        minutes: Math.max(1, Math.round(activeMs / 60_000)),
        tokens,
        tokensAvailable: tokens > 0,
        firstDate,
        lastDate,
        lastTs: lastTs || entry.mtimeMs || 0,
      });
    }

    rows.sort((a, b) => (b.lastTs - a.lastTs) || (b.prompts - a.prompts));
    return {
      ok: true,
      total: rows.length,
      chats: rows.slice(0, safeLimit),
    };
  } finally {
    if (ownDb && db) {
      try { db.close(); } catch {}
    }
  }
}
