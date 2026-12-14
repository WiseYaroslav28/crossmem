import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { userMessageContent } from '../src/chronicle_input.js';
import { resolveKiroHome } from '../src/config.js';
import { rankLocalFallback } from '../src/radar_retrieval.js';

function rank(queryText, titles, localReport = {}) {
  const allRows = titles.map(([topic_id, title, layer2_summary, state = 'foreground_active']) =>
    ({ topic_id, title, layer2_summary, state }));
  return rankLocalFallback(null, {
    candidates: { allRows, scored: [], expandSeeds: () => ({}) },
    localReport, sessionUid: 'codex:tmp', queryText,
  }).activated;
}

test('possessive pronouns and short English stems do not displace the subject in a brief question', () => {
  const cards = [
    ['a', 'Use Postgres 16 for billing'],
    ['b', 'Bill of materials'],
    ['c', 'Their holiday calendar'],
    ['d', 'Book a hotel'],
    ['e', 'Booking service'],
  ];
  assert.deepEqual(rank('Check our billing database rules', cards), ['a']);
  assert.deepEqual(rank('Check their booking limits', cards), ['e']);
  assert.deepEqual(rank('Check our delivery rules', cards), []);
});

test('a specific request about Codex needs a subject match even when the host name is rare', () => {
  const cards = [
    ['other', 'Codex themes'], ['related', 'Codex preferences', 'Bookmarks are yellow'],
    ['exact', 'Unrelated title'], ['hidden', 'Codex bookmarks'],
    ['a', 'Git branches'], ['b', 'Notifications'], ['c', 'Calendar'], ['d', 'Archive'],
  ];
  assert.deepEqual(rank('Codex bookmarks', cards,
    { exactActivated: ['exact'], excluded: ['hidden'] }), ['exact', 'related']);
  assert.deepEqual(rank('How do I enable bookmarks in Codex?', cards, { excluded: ['hidden'] }), ['related']);
  assert.deepEqual(rank('Codex search', cards), []);
});

test('a comparison selects named hosts with the requested subject, including compound host names', () => {
  const cards = [
    ['a', 'Codex bookmarks'], ['b', 'OpenCode bookmarks'], ['c', 'AntiGravity bookmarks'],
    ['d', 'Claude Code bookmarks'], ['e', 'Kiro bookmarks'], ['f', 'Codex and OpenCode translation'],
    ['g', 'AntiGravity and OpenCode quotas', '', 'completed_archived'],
  ];
  assert.deepEqual(rank('Compare bookmarks in Codex, AntiGravity and OpenCode', cards).sort(), ['a', 'b', 'c']);
  assert.deepEqual(rank('Сравни Кодекс и Киро', cards).sort(), ['a', 'e', 'f']);
  assert.deepEqual(rank('Расскажи про Антигравити', cards), ['c']);
  assert.deepEqual(rank('Claude Code', cards), ['d']);
  assert.deepEqual(rank('Kiro', cards), ['e']);
});

test('ignore generated clipboard metadata in retrieval, keep the request and genuine file names', () => {
  const envelope = '# Files mentioned by the user:\r\n\r\n## codex-clipboard-0a9-d.png: C:/Temp/codex-clipboard-0a9-d.png\r\nImage attachment: true\r\n' +
    '## bug.js: D:/test/bug.js\r\n\r\n## My request:\r\n';
  assert.equal(userMessageContent(envelope + 'Проверь Kiro', { forRanking: true }), 'Проверь Kiro\nbug.js');
  assert.equal(userMessageContent(envelope + 'Проверь Kiro'), envelope + 'Проверь Kiro');
  assert.equal(userMessageContent(envelope, { forRanking: true }), envelope.trim());
});

test('a report in prose needs coherent evidence, with no limit on distinct matching cards', () => {
  const matches = Array.from({length: 105}, (_, i) => ['match-' + i, 'Утечка памяти процесса ' + i]);
  const unrelated = Array.from({length: 60}, (_, i) => ['other-' + i, 'Настройка', 'Процесс индексации запускался два раза. Профиль памяти.']);
  const query = 'Мне пришлось перезагрузить систему. Процесс два раза загружал приложения. Диспетчер задач завис. Утечка памяти.';
  assert.deepEqual(rank(query, matches.concat(unrelated)).sort(), matches.map(r => r[0]).sort());
});

test('first plane in the memory panel is not a request to continue an old plan', () => {
  const allRows = [
    {topic_id: 'bug', title: 'Карточки в фокусе', state: 'foreground_active'},
    {topic_id: 'old', title: 'План релиза', state: 'foreground_active', last_session_uid: 'codex:here'},
  ];
  const result = rankLocalFallback(null, {
    candidates: {allRows, expandSeeds: () => ({})}, sessionUid: 'codex:here',
    queryText: 'Почему столько карточек на первом плане?', prev: {activated: ['old']},
    prevAssistantText: 'План релиза',
  });
  assert.deepEqual(result.activated, ['bug']);
});

test('Codex reply envelopes keep the question for short answers and discard UI identifiers', () => {
  const raw = '<send_user_message_question_reply>\n' + JSON.stringify([
    { questionItemId: 'id_1', question: 'Подключить Codex?', answer: 'Да' },
    { questionItemId: 'id_2', question: 'Выбрать Codex или Kiro?', answer: 'Запустить вход в Kiro' },
  ]) + '\n</send_user_message_question_reply>';
  assert.equal(userMessageContent(raw), 'Подключить Codex?\nДа\n\nВыбрать Codex или Kiro?\nЗапустить вход в Kiro');
  assert.equal(userMessageContent(raw, { forRanking: true }), 'Подключить Codex?\nДа\n\nЗапустить вход в Kiro');
  for (const input of ['plain text', raw.replace('id_1', '"'), raw.replace('"answer"', '"note"')]) {
    assert.equal(userMessageContent(input, { forRanking: true }), input);
  }
});

test('Kiro home honors the V3 override and legacy fallback without targeting home or an ancestor', () => {
  const home = path.resolve('profiles', 'person');
  const legacy = path.join(home, 'legacy');
  const isolated = path.join(home, 'isolated');
  const fallback = path.join(home, '.kiro');
  assert.equal(resolveKiroHome(home, {}), fallback);
  assert.equal(resolveKiroHome(home, { KIRO_CONFIG_DIR: legacy }), legacy);
  assert.equal(resolveKiroHome(home, { KIRO_CONFIG_DIR: legacy, KIRO_HOME: isolated }), isolated);
  for (const candidate of ['relative', home, path.dirname(home), path.parse(home).root]) {
    assert.equal(resolveKiroHome(home, { KIRO_HOME: candidate, KIRO_CONFIG_DIR: legacy }), fallback);
    assert.equal(resolveKiroHome(home, { KIRO_CONFIG_DIR: candidate }), fallback);
  }
});
