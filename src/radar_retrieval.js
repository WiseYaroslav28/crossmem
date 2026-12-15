import crypto from 'node:crypto';
import { CLOSED_STATES } from './chronicle.js';
import { IDE_IDS } from './ide_registry.js';

// The optional local encoder runs in Core. Ranking sees only allowed rows.
const COMMON = new Set(('мне нас его мой том моя мои был была были было какое какая такой такая такого таком такую почему поэтому потому вообще кажется вроде знаешь знаю скажи ничего просто теперь твой твоем никак случилось произошло пришлось полностью весь каждый каждая каждом раз два итого туда снова после между стоит пробуй попробуй реально прямо кстати именно каким образом может быть сделаем будем нужен нужна нужны хочешь хочу можешь сейчас вместо используются используется ' +
  'как что это для или при без про над надо можно нужно будет есть если тоже еще там тут вот все они она оно просто чтобы потом когда уже пока очень здесь также эту эти этого этот него того тот всем так тебя меня тебе давай теперь сделай сделал делай делаем правильно хорошо ладно согласен чини чени почини исправь подготовь подготовить проверь посмотри помоги какой какие какой где чем ' +
  'the and for with that this from have not are was were will can just also about then when did you your yours our ours his her hers they their theirs them its let what how where which should has all please check review update show only these those proceed continue yes done').split(' '));
const FOCUS_PHRASE = /(?<!\p{L})перв(?:ый|ом|ого|ому)\s+план(?:а|е|у)?(?!\p{L})/giu;
const PLAN = /(?:^|[^\p{L}])(?:план(?:а|у|ом|е|ы|ов)?|шаг(?:а|и|ов|ам)?|plan(?:s|ned)?|roadmap|steps?)(?!\p{L})/iu;
const FOLLOW = /(?:^|[^\p{L}])(?:да|дальше|продолж[а-яё]*|приступай|давай|готово|сделал[аи]?|закончил[аи]?|осталось|того|этому|этого|пункт[а-яё]*|continue|proceed|done|finish(?:ed)?|that|yes|go ahead|next|remaining)(?!\p{L})/iu;
const HOST_ALIASES = new Map([
  ['antigravity', 'agy'], ['антигравити', 'agy'], ['кодекс', 'codex'],
  ['киро', 'kiro'], ['клод', 'claude'], ['опенкод', 'opencode'],
]);
const OVERVIEW = new Set(['расскажи', 'обзор', 'сравни', 'сравнение', 'overview', 'compare', 'tell', 'versus']);

function terms(raw, sequence) {
  // Keep product names intact before splitting camel-case file and API names.
  const words = String(raw || '').replace(/карточек(?!\p{L})/giu, 'карточка')
    .replace(FOCUS_PHRASE, 'фокус')
    .replace(/(?<!\p{L})(?:хук(?:ами|ах|ам|и|ов|а|у|ом|е)?|hooks?)(?!\p{L})/giu, 'hook')
    .replace(/(?<![\p{L}\d])(?:plane[ -]?1|1-?(?:й|м) план(?:е)?)(?![\p{L}\d])/giu, 'фокус')
    .replace(/\b(?:OpenCode|AntiGravity|Claude Code|ChatGPT|CrossMem|GitHub|YouTube|PowerShell|OneDrive|DevTools|JavaScript|TypeScript|SQLite|macOS|WhatsApp|LangChain|LangGraph)\b/gi,
    name => name.toLowerCase().split(' ')[0]).replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\d]{3,}/gu) || [];
  const tokens = new Set();
  for (let word of words) {
    if (COMMON.has(word)) continue;
    if (word.length >= 5 && !HOST_ALIASES.has(word) && !OVERVIEW.has(word)) {
      const base = word.replace(/(?:иями|ями|ами|ией|иях|ого|ему|ому|ыми|ых|их|ая|ое|ые|ой|ий|ый|ов|ам|ах|ом|ем|ую|ию|ия|ии|ие|ы|а|у|я|е|о|и|ь|ing|ed|s)$/u, '');
      // Do not turn a specific English noun into a different short word
      // ("billing" → "bill", "booking" → "book"). The shortened token
      // would also cease to qualify as a distinctive heading match.
      if (base.length >= (/(?:ing|ed)$/.test(word) ? 5 : 4)) word = base;
    }
    // Keep a short plural noun usable as an object across cases.
    if (/^[а-я]{3}(?:ов|ы|и)$/u.test(word)) word = word.slice(0, 3);
    const token = HOST_ALIASES.get(word) || word;
    tokens.add(token);
    if (sequence && token !== sequence.at(-1)) sequence.push(token);
  }
  return tokens;
}

function mentionsPlan(text) {
  return PLAN.test(String(text || '').replace(FOCUS_PHRASE, 'фокус'));
}

// A general continuation ("Continue", "Review", "давай дальше") still
// needs the active work. A concrete question can legitimately match nothing.
export function hasRetrievalSubject(queryText) {
  return [...terms(queryText)].some(word => !OVERVIEW.has(word) && !FOLLOW.test(word));
}

// Long multi-question or voice-dictated prompts dilute a single embedding vector
// and cross-trigger lexical pairs across unrelated topics. Split them into focused
// topical sub-queries without dropping any part of the original prompt and without
// an artificial low clause quota (only a runaway-paste ceiling at 32 chunks).
export function decomposeQueryClauses(queryText, maxClauses = 0) {
  const raw = String(queryText || '').trim();
  if (!raw || raw.length < 95) return raw ? [raw] : [];
  const cap = Number(maxClauses) > 0 ? Math.max(2, Math.min(64, Number(maxClauses))) : 32;
  const rawParts = raw
    .split(/(?:\r?\n{2,}|(?:\r?\n|^)\s*(?:\d+[.)]|[-*•])\s+|(?<=[?!])\s+|(?<=\.)\s+(?=[А-ЯЁA-Z0-9])|,\s+(?=(?:а\s+также|и\s+(?:как|что|где|почему|какой|какие|сколько)|and\s+(?:how|what|why|where|which))(?![\p{L}\d])))/iu)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (rawParts.length < 2) return [raw];

  // Merge tiny fragments with their neighbors so every clause stays semantically coherent.
  const merged = [];
  for (const part of rawParts) {
    if (!merged.length) {
      merged.push(part);
      continue;
    }
    const prev = merged[merged.length - 1];
    if (part.length < 45 || prev.length < 45 || terms(part).size < 2) {
      merged[merged.length - 1] = `${prev} ${part}`;
    } else {
      merged.push(part);
    }
  }

  const substantive = merged.filter((c) => terms(c).size >= 2 && hasRetrievalSubject(c));
  if (substantive.length < 2) return [raw];
  if (substantive.length <= cap) return substantive;

  // Only huge paste dumps (>32 substantive sentences) are evenly grouped so nothing is dropped.
  const grouped = [];
  for (let i = 0; i < cap; i++) {
    const start = Math.floor((i * substantive.length) / cap);
    const end = Math.floor(((i + 1) * substantive.length) / cap);
    const chunk = substantive.slice(start, end).join(' ').trim();
    if (chunk) grouped.push(chunk);
  }
  return grouped.length >= 2 ? grouped : [raw];
}

// A property ("parallel task limit", "retry interval") is shared by
// unrelated operations. In a single scoped question require evidence about
// the object of that property as well. Leave multi-topic prompts, short
// objects, exact references and continuations to the ordinary ranking.
function scopedSubject(queryText) {
  const question = String(queryText || '').trim().replace(/[.?!]+$/, '');
  if (/[.?!;\n]/u.test(question)) return null;
  const groups = [...question.matchAll(/(?:^|\s)(?:для|касательно|относительно|for|about)\s+([^,;!?]+)/giu)];
  if (groups.length !== 1) return null;
  const phrase = groups[0][1].split(/\s+(?:в|во|на|под|при|по|из|через|in|on|at|when|with|under)\s+/iu)[0];
  const subject = [...terms(phrase)];
  // The head alone may name a generic object (e.g. a button), while
  // its qualifier names the particular workflow the question is about.
  if (subject.length < 2 || /\s(?:и|или|and|or)\s/iu.test(phrase)) return null;
  const object = /[а-яё]/iu.test(phrase) ? subject.at(-1) : subject[0];
  return { object, terms: subject };
}

// Operations with opposite directions can have almost identical embeddings
// and share the entire object name. Reject only an explicit opposite heading,
// never a neutral one or a question about both directions.
const DIRECTIONS = [
  [/^(?:export|экспорт|выгруз|выгруж)/u, /^(?:import(?:s|ing|ed)?$|импорт)/u],
  [/^upload/u, /^download/u],
  [/^(?:decrypt|расшифр)/u, /^(?:encrypt|шифрован|зашифр)/u],
  [/^(?:отправк|отправит|send$|sending$)/u, /^(?:получен|прием|receiv(?:e|ing|ed)?$)/u],
];
function oppositeDirections(query) {
  const words = [...query];
  const conflicts = [];
  for (const [a,b] of DIRECTIONS) {
    const left = words.some(t => a.test(t)), right = words.some(t => b.test(t));
    if (left !== right) conflicts.push(left ? [a,b] : [b,a]);
  }
  return conflicts;
}

// A question about a duration must be supported by both a duration and
// the item it applies to. Do not join the object in one card with another
// card's number. Keep broad, compound and conversational prompts eligible
// for semantic retrieval even when they use no words from the document.
const DURATION = /^(?:дн(?:ей|я|и)|день|суток|час|минут|секунд|недел|месяц|год|лет|days?|hours?|minutes?|seconds?|weeks?|months?|years?)$/u;
const TIME_PROPERTY = /^(?:скольк|через|каков|срок|врем|долг|должн|хран|удал|длительн|истеч|ретенш|long|many|keep|retain|delet|stor|retention|expiry|period)/u;
function durationObject(queryText, query) {
  if (/[.?!;\n,]|\s(?:и|или|and|or)\s/iu.test(queryText.trim().replace(/[.?!]+$/, ''))) return null;
  if (![...query].some(t => DURATION.test(t) || /^(?:срок|retention|expiry)$/u.test(t))) return null;
  // Require a named object; generic requests such as "show retention"
  // and references like "how long do we store them?" can use history.
  const nouns = [...query].filter(t => !DURATION.test(t) && !TIME_PROPERTY.test(t) &&
    !/^(?:напомн|покаж|укаж|подскаж|пожалуйст|наших|наш|этих|этим|этот|them|remind|give)$/u.test(t));
  return nouns.length && nouns.length <= 3 ? nouns : null;
}

function recentPlan(db, sessionUid) {
  // One earlier plan is useful when the most recent answer was an unrelated
  // aside. Do not search another chat or use internal tool / reasoning text.
  if (!db || !sessionUid) return '';
  const rows = db.prepare(`
    SELECT m.text FROM messages_fts f JOIN messages m ON m.rowid=f.rowid
    WHERE messages_fts MATCH 'text : (план* OR шаг* OR plan* OR roadmap OR steps*)'
    AND m.session_uid=? AND m.role='assistant' AND COALESCE(m.phase,'') IN ('','final_answer','final')
    ORDER BY m.turn_index DESC`);
  for (const row of rows.iterate(sessionUid)) if (mentionsPlan(row.text)) return row.text;
  return '';
}

// A passing mention of a plan cannot displace a structured checklist.
// Never read assistant commentary, another project or a neighboring chat.
export function requestedPlan(db, sessionUid, projectKey, queryText) {
  if (!db || !sessionUid || !projectKey || !mentionsPlan(queryText) ||
      !/(?:продолж|остал|сдела|исходн|предыдущ|длинн|забыл|нашег|напом|статус|earlier|original|previous|remaining|continue|progress|recap)/iu.test(queryText)) return '';
  const q = db.prepare("SELECT m.text FROM messages m JOIN sessions s ON s.session_uid=m.session_uid " +
    "WHERE m.session_uid=? AND s.project_key=? AND m.role='assistant' " +
    "AND COALESCE(m.phase,'') IN ('','final_answer','final') ORDER BY m.turn_index DESC");
  for (const {text} of q.iterate(sessionUid,projectKey)) {
    if (!mentionsPlan(text)) continue;
    const labels = text.split(/\r?\n/).filter(s => /^#{1,5}\s+(?:этап|шаг|phase|step|stage)\s*\d+/iu.test(s));
    if (labels.length > 1) return labels.map(s => s.replace(/^#+\s*/, '- ')).join('\n');
    const checklist = text.split(/\r?\n/).filter(s => /^[-*] \[[ x]\]/i.test(s));
    if (checklist.length) return checklist.join('\n');
  }
  return '';
}

export function rankLocalFallback(db, {
  candidates, localReport, sessionUid, queryText, prevAssistantText = '', prev = {}, vectors = null, outline = '',
  subQueries = null, _singleClause = false,
}) {
  if (!_singleClause) {
    const clauses = Array.isArray(subQueries) && subQueries.length >= 2
      ? subQueries
      : (Array.isArray(vectors?.perClauseScores) && vectors.perClauseScores.length >= 2
        ? vectors.perClauseScores.map((x) => x.query)
        : decomposeQueryClauses(queryText));
    if (clauses.length >= 2) {
      const mergedById = new Map();
      const exactSet = new Set(localReport?.exactActivated || []);
      const allExcluded = new Set(localReport?.excluded || []);
      let maxEval = 0;
      let localEval = 0;
      let semanticUsed = false;
      const hasPerClause = Array.isArray(vectors?.perClauseScores) && vectors.perClauseScores.length > 0;
      for (let i = 0; i < clauses.length; i++) {
        const sq = clauses[i];
        const subVecEntry = hasPerClause
          ? (vectors.perClauseScores.find((e) => e.query === sq) || vectors.perClauseScores[i])
          : null;
        const subVectors = subVecEntry?.scores
          ? { scores: subVecEntry.scores, profile: vectors.profile }
          : (hasPerClause ? null : (vectors?.scores ? vectors : null));
        const subRes = rankLocalFallback(db, {
          candidates,
          localReport,
          sessionUid,
          queryText: sq,
          prevAssistantText,
          prev,
          vectors: subVectors,
          outline: i === 0 ? outline : '',
          _singleClause: true,
        });
        maxEval = Math.max(maxEval, Number(subRes.evaluatedCount || 0));
        localEval = Math.max(localEval, Number(subRes.localEvaluatedCount || 0));
        if (subRes.semanticUsed) semanticUsed = true;
        for (const ex of subRes.excluded || []) allExcluded.add(ex);
        const itemList = subRes._acceptedItems || [];
        for (let pos = 0; pos < itemList.length; pos++) {
          const item = itemList[pos];
          const prevItem = mergedById.get(item.topicId);
          if (!prevItem) {
            mergedById.set(item.topicId, { ...item, clauseHits: 1, bestClausePos: pos });
          } else {
            prevItem.clauseHits += 1;
            prevItem.bestClausePos = Math.min(prevItem.bestClausePos, pos);
            if (item.rank < prevItem.rank || (item.rank === prevItem.rank && item.score > prevItem.score)) {
              prevItem.rank = item.rank;
              prevItem.score = item.score;
            }
          }
        }
      }
      // Fair round-robin interleaving across sub-queries: #1 winner of every topic comes before
      // #2..#N secondary matches of any single topic, so one busy topic cannot starve another.
      const mergedAccepted = [...mergedById.values()].sort(
        (a, b) => (a.rank === 0 ? 0 : 1) - (b.rank === 0 ? 0 : 1)
          || a.bestClausePos - b.bestClausePos
          || a.rank - b.rank
          || (b.score + (b.clauseHits - 1) * 4) - (a.score + (a.clauseHits - 1) * 4)
          || a.topicId.localeCompare(b.topicId)
      );
      const activated = mergedAccepted.map((x) => x.topicId);
      const revivedIds = mergedAccepted.filter((x) => x.isClosed).map((x) => x.topicId);
      const graph = candidates ? candidates.expandSeeds(mergedAccepted) : localReport?.exactGraph;
      return {
        ok: true, activated, revivedIds, revivedCount: revivedIds.length, shiftedAway: [],
        targeted: hasRetrievalSubject(queryText) || exactSet.size > 0, exactActivated: [...exactSet],
        indirectP2: graph?.indirectP2 || [], indirectP3: graph?.indirectP3 || [],
        excluded: [...allExcluded], semanticUsed, evaluatedCount: maxEval,
        localEvaluatedCount: localEval, subQueryCount: clauses.length,
        selectionMethod: semanticUsed ? 'local_vectors' : mergedAccepted.some((item) => item.rank) ? 'local_ranked' : exactSet.size ? 'local_exact' : 'local',
        rationale: `Multi-query retrieval (${clauses.length} sub-queries): ${activated.length} matches across ${localEval} eligible cards`,
      };
    }
  }
  const exact = new Set(localReport?.exactActivated || []);
  const excluded = new Set(localReport?.excluded || []);
  const ordered = [];
  const query = terms(queryText, ordered);
  const pairs = new Set(ordered.slice(1).map((word, i) => ordered[i] + ' ' + word));
  const planQuery = mentionsPlan(queryText);
  const scoped = scopedSubject(queryText);
  const directions = oppositeDirections(query);
  const durationFor = durationObject(queryText, query);
  const asksParallelism = query.has('одновременн') || query.has('concurrently');
  const historyQuery = /(?:архив|истори|прежн|устарев|отмен[её]н|верн[её]мся|\b(?:history|archive|former|superseded|obsolete|rejected)\b)/iu.test(queryText);
  const follow = (query.size <= 6 || planQuery && FOLLOW.test(queryText)) &&
    (FOLLOW.test(queryText) || planQuery);
  const hosts = [...query].filter(term => IDE_IDS.includes(term));
  const hostOverview = hosts.length && [...query].every(token => hosts.includes(token) || OVERVIEW.has(token));
  const wantsPlan = follow && planQuery;
  const previous = new Set(follow ? prev.activated : []);
  const planText = outline || (wantsPlan ? (mentionsPlan(prevAssistantText) ? prevAssistantText : recentPlan(db, sessionUid)) : '');
  const context = [];
  const support = follow ? terms(planText || [prev.queryPreview, prevAssistantText].join(' '), context) : new Set();
  const supportPairs = new Set(context.slice(1).map((word,i) => context[i] + ' ' + word));
  const interested = new Set([...query, ...support]);
  const freq = new Map();
  const titleFreq = new Map();
  const localScores = new Map((candidates?.scored || []).map(entry => [entry.topicId, entry.score]));
  const docs = [];
  let lastPlanTurn = -1;
  for (const row of candidates?.allRows || []) {
    const id = row.topic_id;
    if (excluded.has(id)) continue;
    const head = [row.title, row.module_tag, row.linked_files_json].join(' ');
    const isClosed = CLOSED_STATES.has(row.state);
    if (!exact.has(id) && !historyQuery && (row.state === 'superseded_archived' || row.state === 'rejected_obsolete')) {
      excluded.add(id);
      continue;
    }
    const inChat = Boolean(sessionUid && row.last_session_uid === sessionUid);
    const heading = [], body = [];
    const title = terms(head, heading);
    let l3;
    try { l3 = JSON.parse(row.layer3_json || '{}'); } catch {}
    const text = [row.layer2_summary, l3?.fullText, ...(
      Array.isArray(l3?.canonFacts) ? l3.canonFacts.map(f => f?.text || f) : []
    )].join(' ');
    const matched = new Set();
    const contents = terms(text, body);
    for (const set of [title, contents]) {
      for (const token of set) if (interested.has(token)) matched.add(token);
    }
    for (const token of matched) freq.set(token, 1 + (freq.get(token) || 0));
    for (const token of matched) if (title.has(token)) titleFreq.set(token, 1 + (titleFreq.get(token) || 0));
    const plan = wantsPlan && (mentionsPlan(row.title) || mentionsPlan(row.layer2_summary));
    const turn = Number(row.last_direct_touched_turn || 0);
    if (plan && !isClosed && inChat) lastPlanTurn = Math.max(lastPlanTurn, turn);
    const phrase = [heading, body].some(seq => seq.some((word, i) =>
      i > 0 && pairs.has(seq[i - 1] + ' ' + word)));
    const subjectPair = heading.some((word,i) => i && supportPairs.has(heading[i-1] + ' ' + word));
    const hasDuration = durationFor && [title,contents].some(set => [...set].some(t =>
      DURATION.test(t) || /^(?:срок|retention|expiry)$/u.test(t)));
    const parallel = asksParallelism && [title,contents].some(set => [...set].some(t =>
      /^(?:параллельн|одновременн|parallel|concurrent)/u.test(t)));
    docs.push({ row, id, title, inChat, matched, isClosed, plan, turn, phrase, subjectPair, hasDuration, parallel });
  }
  const accepted = [];
  const profile = vectors?.profile;
  // Similarities across a single project are strongly correlated. Calibrate
  // against this question's own background rather than treating the generic
  // document-search threshold as sufficient evidence of a direct match.
  let highest = -1, count = 0, mean = 0, spread = 0;
  for (const doc of docs) {
    const x = vectors?.scores.get(doc.id);
    if (!Number.isFinite(x)) continue;
    highest = Math.max(highest, x);
    const diff = x - mean;
    mean += diff / ++count;
    spread += diff * (x - mean);
  }
  const floor = profile ? Math.max(profile.strongCosine, highest - profile.maxGapFromTop / 5,
    Math.min(highest, mean + 2.5 * Math.sqrt(spread / (count || 1)))) : Infinity;
  const focusQuestion = query.has('фокус') && query.has('карточк');
  const asksHooks = hosts.length && query.has('hook');
  const subject = [...query].filter(token => !hosts.includes(token) && !OVERVIEW.has(token));
  const overviewWords = new Set(['problem','issue','проблем','вопрос','расскаж','сравн','работа']);
  for (const { row, id, title, inChat, matched, isClosed, plan, turn, phrase, subjectPair, hasDuration, parallel } of docs) {
    let hit = 0, strong = 0, headHits = 0, contextual = 0, rareHead = false, subjectHit = false, score = 0;
    for (const token of matched) {
      const df = freq.get(token);
      const specificity = Math.log2((docs.length + 1) / df);
      const distinctive = df === 1 || (docs.length >= 40 ? df * 5 <= docs.length : df * 3 <= docs.length);
      const inHeading = title.has(token);
      if (query.has(token)) {
        hit++;
        if (distinctive) strong++;
        if (inHeading) headHits++;
        if (!hosts.length || (!hosts.includes(token) && !OVERVIEW.has(token))) {
          subjectHit = true;
          if (inHeading && distinctive && token.length >= 5) rareHead = true;
        }
        score += (inHeading ? 2 : 1) * (1 + specificity);
      }
      if (support.has(token) && distinctive) contextual++;
    }
    // Loose BM25 matches, repeated boilerplate and the last assistant's
    // suggestions alone cannot resurrect an archived card.
    const explicit = exact.has(id);
    // Matching a list of host names in an arbitrary order is not a phrase
    // match on the actual topic. Weigh the subject above incidental mentions.
    if (hosts.length && !hostOverview) {
      const specific = subject.filter(t => !overviewWords.has(t));
      if (specific.length && !specific.some(t => matched.has(t))) subjectHit = false;
      if (asksHooks && !matched.has('hook')) subjectHit = false;
      for (const token of specific) if (title.has(token)) score += 12;
    }
    const hostHit = hosts.some(token => matched.has(token));
    const hostTitle = hosts.some(token => title.has(token));
    // When a subject is named, matching even several hosts alone is insufficient.
    // In prose two words can coincide anywhere across dozens of unrelated
    // facts. Require a matching phrase, corroborated heading or substantial
    // query overlap. This is a relevance test per row, not a top-K selection.
    // A concrete noun may also occur incidentally in another topic's
    // body. Prefer the topic that actually names it and corroborates a
    // second term, e.g. the retention period or a storage destination.
    const uniqueHeading = !isClosed && hit * 3 >= query.size && headHits &&
      [...matched].some(t => query.has(t) && title.has(t) && titleFreq.get(t) === 1 && !hosts.includes(t));
    const coherent = phrase || headHits >= 2 || uniqueHeading || (rareHead && strong >= 3 && hit * 3 >= query.size) ||
      (rareHead && strong >= 2 && query.size <= 6) ||
      (strong >= 2 && hit * 2 >= query.size);
    const lexical = coherent && (!hosts.length || subjectHit) && (strong > 0 || uniqueHeading || (phrase && headHits >= 2)) && hit >= 2 &&
      (!hosts.length || hostHit || (headHits >= 2 && strong >= 2));
    const subjectHeadHit = Boolean(hosts.length && !hostOverview && subject.some(t => !overviewWords.has(t) && title.has(t)));
    const hostTopic = !isClosed && !wantsPlan && hostTitle && subjectHit &&
      (coherent || (query.size <= 6 && (strong > 0 || subjectHeadHit)));
    const topical = !isClosed && !wantsPlan && ((hostTitle && hostOverview) ||
      (rareHead && (query.size <= 3 || parallel) && (!hosts.length || hostHit)));
    const priorPlan = wantsPlan && ((plan && inChat && turn === lastPlanTurn) ||
      (planText && inChat && contextual >= 2 && subjectPair));
    const continuation = !isClosed && follow && (wantsPlan ? priorPlan :
      (previous.has(id) && (query.size === 0 || hit || subjectPair)) || (inChat && contextual >= 2 && subjectPair));
    if (!explicit && !continuation) {
      // When a specific activity is explicitly scoped, match both the
      // qualifier and the head. "Order imports" and "order exports"
      // share an object but not the direction of the operation.
      if (scoped && (!matched.has(scoped.object) || !scoped.terms.some(t => t !== scoped.object && matched.has(t)))) continue;
      if (durationFor && (!hasDuration || !durationFor.some(t => matched.has(t)))) continue;
      if (directions.some(([want, opposite]) => [...title].some(t => opposite.test(t)) &&
          ![...title].some(t => want.test(t)))) continue;
    }
    const similarity = vectors?.scores.get(id) ?? -1;
    const close = profile && similarity >= Math.max(profile.minCosine, highest - profile.maxGapFromTop);
    const related = close && query.size > 0 && similarity >= floor &&
      (hit || similarity >= profile.strongCosine + profile.maxGapFromTop / 3) &&
      (!wantsPlan || plan || priorPlan) && (!hosts.length || (hostHit && (hostOverview || subjectHit))) &&
      (!isClosed || subjectHit);
    // An archived UI fix sharing one phrase with a long question about
    // several subsystems is not evidence about the present implementation.
    // A vector nearest neighbour alone cannot revive a closed topic, nor can
    // incidental body-text word overlap without a heading hit or vector match.
    const closedMatch = (lexical && (headHits >= 1 || related)) || (related && headHits >= 1 && hit >= 2);
    if (!explicit && isClosed && !historyQuery &&
        (!closedMatch || (query.size > 7 && hit <= 2))) continue;
    if (!explicit && focusQuestion && !matched.has('фокус') && !(related && similarity === highest)) continue;
    if (!explicit && hosts.length && !hostOverview && !subjectHit && !continuation) continue;
    // When local vectors are active, drop uncorroborated body-only lexical noise
    // that the semantic encoder ranks far below the top matches for this question.
    if (!explicit && !continuation && !headHits && profile && Number.isFinite(similarity) && !close) continue;
    if (focusQuestion && title.has('фокус')) score += 18;
    if (wantsPlan && plan && inChat) score += 24;
    if (!explicit && !lexical && !hostTopic && !topical && !continuation && !related) continue;
    const strongClosed = isClosed && (historyQuery || (related && headHits >= 1) || (headHits >= 2 && strong >= 1));
    const rank = explicit ? 0 : continuation && priorPlan ? 1
      : (strongClosed || (!isClosed && (related || headHits >= 1 || hostTopic))) ? 2
      : (!isClosed && (lexical || continuation)) ? 3
      : isClosed ? 5 : 4;
    score += (phrase ? 10 : 0) + (hostTitle ? 10 : hostHit ? 3 : 0) + (subjectPair ? 4 : 0)
      + Number(previous.has(id)) + Number(inChat) + (localScores.get(id) || 0) / 10
      + (close ? 40 * similarity : 0);
    accepted.push({ topicId: id, parentId: row.parent_topic_id, isClosed, rank, score });
  }
  accepted.sort((a, b) => a.rank - b.rank || b.score - a.score || a.topicId.localeCompare(b.topicId));
  const activated = accepted.map(item => item.topicId);
  const revivedIds = accepted.filter(item => item.isClosed).map(item => item.topicId);
  const graph = _singleClause ? null : (candidates ? candidates.expandSeeds(accepted) : localReport?.exactGraph);
  return {
    ok: true, activated, revivedIds, revivedCount: revivedIds.length, shiftedAway: [],
    targeted: hasRetrievalSubject(queryText) || exact.size > 0, exactActivated: [...exact],
    indirectP2: graph?.indirectP2 || [], indirectP3: graph?.indirectP3 || [],
    excluded: [...excluded], semanticUsed: Boolean(vectors), evaluatedCount: vectors?.scores.size || 0,
    localEvaluatedCount: docs.length,
    ...(_singleClause ? { _acceptedItems: accepted } : {}),
    selectionMethod: vectors ? 'local_vectors' : accepted.some(item => item.rank) ? 'local_ranked' : exact.size ? 'local_exact' : 'local',
    rationale: 'Local retrieval: ' + activated.length + ' matches across ' + docs.length + ' eligible cards',
  };
}

// Compare the effective input, not just the prompt. An edit, archive,
// attachment, new assistant reply or visibility change must invalidate reuse.
export function radarInputHash({ rows, projectKey, queryHash, prevAssistantText, cfg }) {
  const hash = crypto.createHash('sha256').update(JSON.stringify([
    'vector-card-v4', cfg.search?.embeddingProvider || 'onnx', cfg.search?.vectorModel, cfg.search?.ollamaEmbedModel, cfg.search?.vectorEnabled, projectKey, queryHash, prevAssistantText, cfg.chronicle?.provider, cfg.chronicle?.routing,
  ]));
  for (const row of rows || []) hash.update(JSON.stringify(row));
  return hash.digest('hex');
}
