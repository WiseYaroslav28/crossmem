import assert from 'node:assert/strict';
import test from 'node:test';
import { createClaimGuard, unsupportedClaimKinds } from '../src/claim_grounding.js';
import { projectCardContent } from '../src/card_content.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { openDatabase, upsertProject } from '../src/db.js';
import { runAsyncCrystallizer } from '../src/providers.js';

test('rejected extensions borrow only a local unit and never become current policy', () => {
  const source = 'Было 30 дней. С сегодняшнего дня это 23 дня, продлевать до 60 предлагали, но отказались.';
  const check = createClaimGuard(source);
  for (const summary of [
    'Срок сокращён до 23 дней. Предложение продлить до 60 дней отклонено.',
    'Срок 23 дня, от продления до 60 дней отказались.',
    'Вариант продления до 60 дней отклонён.',
    'Продлевать до 60 дней предлагали, но отказались.',
  ]) assert.deepEqual(check(summary), [], summary);
  for (const text of ['Срок теперь 60 дней.', 'Предложение продлить до 61 дня отклонено.',
    'Предложение продлить до 60 часов отклонено.', 'Срок 60 дней утвердили.', 'Срок 23 дня отклонили.']) {
    assert.deepEqual(check(text), ['duration'], text);
  }
  const guess = 'Предложение продлить до 60 дней отклонено.';
  assert.deepEqual(unsupportedClaimKinds('Срок 60 дней.', 'Продлевать до 60 дней предлагали, но отказались.'), ['duration']);
  for (const input of ['Срок 23 дня. Продлевать до 60 предлагали, но отказались.',
    'Срок 23 дня, лимит задач до 60 предлагали, но отказались.',
    'Срок 23 дня, продлевать до 60 часов предлагали, но отказались.',
    'Срок 23 дня, продлевать до 60 предлагали, но отказались?']) {
    assert.deepEqual(unsupportedClaimKinds(guess, input), ['duration'], input);
  }
});

test('mode, release and duration require support in source statements', () => {
  const evidence = 'Заказы удалять через 17 дней. А это произойдёт автоматически?';
  assert.deepEqual(unsupportedClaimKinds('Заказы автоматически удаляются через 17 дней.', evidence), ['automatic']);
  assert.deepEqual(unsupportedClaimKinds('Убрать вручную через 17 часов.', evidence).sort(), ['duration','manual']);
  assert.deepEqual(unsupportedClaimKinds('The feature was released.', 'It will be released.'), ['released']);
  assert.deepEqual(unsupportedClaimKinds('Отчёт выпущен.', 'Отчёт не выпущен.'), ['released']);
  assert.deepEqual(unsupportedClaimKinds('Export automatically in 3 hours.', 'Automated export in 3 hours.'), []);
  const status = createClaimGuard('В промышленную эксплуатацию ещё не запускали.');
  assert.deepEqual(status('Экспорт не запущен в промышленную эксплуатацию.'), []);
  assert.deepEqual(status('Экспорт запущен в промышленную эксплуатацию.'), ['released']);
  const check = createClaimGuard('Документы архивировать вручную.');
  assert.deepEqual(check('Срок хранения 3 дня.'), ['duration']);
  assert.deepEqual(check.withTarget('Срок хранения 3 дня.')('Срок хранения 3 дня.'), []);
  assert.deepEqual(check.withTarget('Срок хранения 3 дня.')('Срок хранения 4 дня.'), ['duration']);
  assert.deepEqual(createClaimGuard('Запускать не автоматически.').withTarget('Запускать автоматически.')('Автоматический запуск.'), ['automatic']);
});

test('generated views deduplicate whole facts, never substrings or the original structured evidence', () => {
  const facts = ['Смена 17', 'Смена 170', 'Оставить файл.', 'Оставить файл', 'Export reports', 'Run Foo', 'Run foo']
    .map((text,i) => ({ id: 'F' + (i + 1), text, steps:[i] }));
  const params = { fullDetail:'Смена 170.\n• Оставить файл.\nDo not Export reports.' };
  const project = (extra, automated) => projectCardContent({ previous:{}, title:'Test', facts, edits:[],
    clean:s=>s, automated, params:{ ...params, ...extra } });
  const body = project({}, true);
  assert.equal(body.fullText, params.fullDetail + '\n\nСмена 17\n\nExport reports\n\nRun Foo\n\nRun foo');
  assert.deepEqual(body.facts, facts);
  const human = 'Оставить файл. Оставить файл.';
  assert.equal(project({ fullText:human },false).fullText,human);
});

for (const source of ['agy', 'codex', 'opencode']) {
  test(source + ' checks the final source, saves a grounded index and rejects unsupported edits atomically', async t => {
    const db = openDatabase(':memory:');
    t.after(() => db.close());
    const cfg = structuredClone(DEFAULT_CONFIG);
    Object.assign(cfg.chronicle, { provider:'openrouter', twoPhase:true, decisionGate:false, autoEnrichMedia:false });
    upsertProject(db, { projectKey:'project', label:'Project' }, cfg);
    const user = 'Заказы удалять через 17 дней';
    const guessed = 'Заказы автоматически удаляются через 17 дней.';
    const detail = user + '. Старые отчёты сохранять.';
    const commits = [], requests = [];
    const cards = () => db.prepare('SELECT * FROM chronicle_topics ORDER BY rowid').all();
    const run = (text, packed, target = '') => runAsyncCrystallizer(db, cfg, {
      source, projectKey:'project', sessionUid:source + ':sample', turnId:target ? 'turn-2' : 'turn-1',
      turnIndex:3, messages:[
        { role:'user', turnIndex:1, text },
        { role:'assistant', turnIndex:2, text:guessed, phase:'commentary' },
        { role:'assistant', turnIndex:3, text:'Порядок обработки заказов согласован.', phase:'final_answer' },
      ],
      providersOverride:{ openrouterApiKey:'test-only', openrouterBaseUrl:'https://example.invalid' },
      fetchImpl:async (_,init) => {
        const first = JSON.parse(init.body).messages[0].content.includes('Phase-1');
        requests.push(first ? 1 : 2);
        const output = first ? { meaningful:true, thematic_blocks:[{
          topic_key:'retention', target_topic_id:target, fragment:guessed, module_tag:'orders',
          source_messages:[{index:1,quote:text}],
        }] } : { title:'Срок удаления заказов', ...packed };
        return new Response(JSON.stringify({ choices:[{ message:{ content:JSON.stringify(output) } }] }));
      },
      onCommit:r => commits.push(r.applied.length),
    });
    const saved = await run(detail, { full_text:detail, layer2_summary:guessed, fact_operations:[{op:'ADD',text:user}] });
    assert.equal(saved.ok,true,JSON.stringify(saved));
    const before = cards();
    assert.equal(before.length,1);
    const [card] = before;
    assert.equal(card.layer2_summary,detail);
    const content = JSON.parse(card.layer3_json);
    assert.equal(content.fullText,detail);
    assert.equal(content.canonFacts[0].text,user);
    assert.ok(JSON.parse(card.source_anchors_json).length);
    const update = fact => ({ full_text:fact, layer2_summary:fact, fact_operations:[{op:'UPDATE',target_fact_ids:['F1'],text:fact}] });
    const rejected = await run(detail, update(guessed), card.topic_id);
    assert.equal(rejected.reason,'unsupported_card_claim',JSON.stringify(rejected));
    assert.deepEqual(rejected.issues,['automatic']);
    assert.deepEqual(rejected.applied,[]);
    assert.deepEqual(cards(),before);
    assert.deepEqual(commits,[1]);
    const confirmed = await run(guessed, update(guessed), card.topic_id);
    assert.equal(confirmed.ok,true,JSON.stringify(confirmed));
    assert.deepEqual(commits,[1,1]);
    assert.deepEqual(requests,[1,2,1,2,1,2]);
    assert.equal(cards()[0].version,2);
    assert.equal(JSON.parse(cards()[0].layer3_json).canonFacts[0].text,guessed);
  });
}
