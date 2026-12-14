import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOSED_STATES, listChronicleCardsByPlanes, mergeBranchToProject,
  buildChronicleShowcase, buildDeltaShowcase, buildCardMaterialHash,
  previewBranchMerge, saveChronicleCard, setEphemeralRadarState,
} from '../src/chronicle.js';
import { openDatabase } from '../src/db.js';
import { IDE_IDS } from '../src/ide_registry.js';

const projectKey = 'project-main';
const sessionUid = 'codex:one';
const other = 'codex:private-neighbor';
const planes = ['plane1', 'plane2', 'plane3', 'archive'];
const cards = (result) => planes.flatMap((key) => result[key]);

function fixture(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const cfg = { chronicle: { sessionScopes: { [sessionUid]: 'chat' }, includeExternalSources: false } };
  const project = db.prepare('INSERT INTO projects(project_key, label, linked_keys_json, updated_at) VALUES (?, ?, ?, ?)');
  project.run(projectKey, 'Main', '["linked"]', '2026-01-01');
  project.run('linked', 'Linked', '[]', '2026-01-01');
  project.run('global-unassigned', 'Other', '[]', '2026-01-01');
  const session = db.prepare('INSERT INTO sessions(session_uid, source, native_id, project_key, turn_count, file_path) VALUES (?, ?, ?, ?, ?, ?)');
  for (const id of IDE_IDS) session.run(id + ':one', id, 'one', projectKey, 2, '');
  session.run('kiro:empty', 'kiro', 'empty', projectKey, 0, '');
  const insert = db.prepare(`
    INSERT INTO chronicle_topics(topic_id, project_key, kind, title, state, pinned, last_source,
      last_session_uid, scope_session_uid, last_touched_turn, last_direct_touched_turn,
      closed_at_turn, layer2_summary, created_at, updated_at)
    VALUES (?, ?, 'topic', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')
  `);
  const add = (id, state = 'foreground_active', opts = {}) => insert.run(
    id, opts.projectKey || projectKey, opts.title || id, state, Number(Boolean(opts.pinned)), opts.source ?? 'codex',
    opts.session || opts.scope || sessionUid, opts.scope || '', opts.turn ?? 40, opts.turn ?? 40,
    opts.closedAt ?? null, opts.summary || '',
  );
  const list = (opts) => listChronicleCardsByPlanes(db, { cfg, projectKey, sessionUid, viewScope: 'all', ...opts });
  const save = (opts) => saveChronicleCard(db, cfg, { actor: 'user:webui', skipAutoMirror: true, ...opts });
  return { db, cfg, add, save, list };
}

test('Chat provenance is independent of access, merge and paging, including legacy checkpoints', t => {
  const { db, add, list, save } = fixture(t);
  add('from-peer', undefined, { session: other });
  add('mine');
  add('foreign', undefined, { scope: other });
  const anchors = JSON.stringify([{ sessionUid }, { sessionUid: other }]);
  db.prepare("UPDATE chronicle_topics SET source_anchors_json=? WHERE topic_id IN ('from-peer','foreign')").run(anchors);
  const legacy = (key, pk, stamp) => {
    const summary = '# Продолжение задачи: Итоги\n> Продолжай работу с этой точки — проверь.\n' +
      '> Проект: **Main** (`' + pk + '`) | Источник: **[codex]** `' + sessionUid + '`\nСлово… [truncated 2000 chars]';
    add(key, undefined, { title: 'Checkpoint: Тест', source: '', summary });
    db.prepare("UPDATE chronicle_topics SET last_session_uid='', kind='handoff', created_at=? WHERE topic_id=?").run(stamp, key);
  };
  legacy('older', projectKey, '2026-01-01');
  legacy('latest', projectKey, '2026-01-02');
  legacy('other-project', 'other', '2026-01-03');
  const own = list({ viewScope: 'chat', cardId: 'foreign' });
  assert.equal(own.selectedCard, null);
  assert.equal(own.branchCardsCount, 0);
  assert.deepEqual(cards(own).map(c => c.topicId).sort(), ['from-peer', 'latest', 'mine', 'older']);
  assert.equal(own.viewTotals.chat, 4);
  assert.equal(own.archive[0].topicId, 'older');
  assert.equal(own.archive[0].layer3.historicCheckpoint, true);
  assert.equal(own.archive[0].layer3.truncated, true);
  assert.equal(own.plane1.find(c => c.topicId === 'latest').lastSource, 'codex');
  assert.equal(list({ viewPlane: 'plane1', cardId: 'older' }).selectedCard.plane, 'archive');
  assert.equal(db.prepare("SELECT last_session_uid FROM chronicle_topics WHERE topic_id='older'").get().last_session_uid, '');
  assert.equal(save({ action:'set_state',topicId:'older', state:'foreground_active' }).ok, true);
  assert.ok(list().plane1.some(c => c.topicId === 'older'));
});

test('Large cards keep the original, search its tail, point to it on overflow, and restore an earlier version', t => {
  const { db, list, save } = fixture(t);
  const prefix = 'Разрешение действует только для этой операции. '.repeat(160);
  const fullText = prefix + 'Контрольное окончание.';
  const common = { projectKey, sessionUid, scopeSessionUid: '' };
  const create = save({ ...common, title: 'Хранение карточек', fullText, goal: prefix,
    nextSteps: Array.from({length: 15}, (_,i) => prefix + i),
    canonFacts: [prefix + 'A', prefix + 'B', '日本語'] });
  const { card } = create;
  const { topicId } = card;
  assert.equal(card.layer3.fullText, fullText);
  assert.equal(card.layer3.autoSummary, true);
  assert.equal(card.layer3.nextSteps.length, 15);
  assert.equal(card.layer3.canonFacts.length, 3);
  assert.ok(card.layer2Summary.length <= 1200 && !card.layer2Summary.includes('truncated'));
  assert.equal(list({ viewQuery: 'Контрольное окончание' }).counts.total, 1);
  const compact = buildChronicleShowcase(db, {}, { ...common, preset:'compact', hardTokenBudget:50 });
  assert.ok(compact.rendered.includes('focusItemId="' + topicId + '"'));
  assert.equal(compact.injectedVersions[topicId], undefined);
  const delta = buildDeltaShowcase(compact, {}, {}, { hardTokenBudget:50 });
  assert.equal(delta.injectedVersions[topicId], undefined);
  const detailed = buildChronicleShowcase(db, {}, { sessionUid, focusItemId: topicId });
  assert.ok(detailed.rendered.includes(fullText));
  assert.ok(detailed.rendered.includes(prefix + 'B'));
  const patch = save({ ...common, topicId, fullText: 'Новый текст', expectedVersion: card.version });
  assert.notEqual(buildCardMaterialHash(card), buildCardMaterialHash(patch.card));
  assert.equal(patch.card.layer2Summary, 'Новый текст');
  const selected = list({ cardId: topicId, viewQuery: 'NO_MATCH' }).selectedCard;
  assert.equal(selected.revisions[1].fullText, fullText);
  const undone = save({ ...common, topicId, action:'undo', expectedVersion: patch.card.version });
  assert.equal(undone.card.layer3.fullText, fullText);
});

test('A fact update refreshes copies, never replays old lineage and never rewrites longer identifiers', t => {
  const { db, save } = fixture(t);
  const common = { projectKey, sessionUid, scopeSessionUid: '' };
  const original = save({ ...common, title:'Служба 8080', goal:'Порт 8080',
    layer2Summary: 'Открыть 8080', canonFacts:['Слушать 8080'], nextSteps:['Заказ 180803'] }).card;
  const {topicId} = original;
  const update = save({ ...common, topicId, expectedVersion:original.version, title:original.title,
    layer2Summary:original.layer2Summary, factOperations:[{ op:'UPDATE', targetId:'F1', text:'Слушать 9090' }] });
  assert.equal(update.card.title, 'Служба 9090');
  assert.equal(update.card.layer2Summary, 'Открыть 9090');
  assert.equal(update.card.layer3.goal, 'Порт 9090');
  assert.deepEqual(update.card.layer3.nextSteps,['Заказ 180803']);
  assert.doesNotMatch(buildChronicleShowcase(db, {}, {focusItemId: topicId, sessionUid}).rendered, /\b8080\b/);
  const later = save({ ...common, topicId, fullText:'Новый текст. Важное уточнение.',
    layer2Summary:'Уточнение', expectedVersion: update.card.version }).card;
  assert.equal(later.layer2Summary,'Уточнение');
  assert.equal(later.layer3.fullText,'Новый текст. Важное уточнение.');
});

test('Manual parking affects handoffs and a pinned card cannot be changed indirectly by an agent', t => {
  const { save, list } = fixture(t);
  const common = {projectKey, sessionUid, scopeSessionUid:''};
  const card = save({ ...common, kind:'handoff', title:'Work' }).card;
  const {topicId} = card;
  for (const [state, plane] of [['parked_needs_return','plane2'],['deferred_backlog','plane3'],['foreground_active','plane1']]) {
    assert.equal(save({ ...common, topicId, action:'set_state', state }).ok, true);
    assert.equal(list()[plane][0].topicId, topicId);
  }
  assert.equal(save({ ...common, topicId, action:'pin', actor:'agent' }).blocked, 'automated_pin_forbidden');
  assert.equal(save({ ...common, topicId, action:'pin' }).ok, true);
  for (const action of ['upsert','set_state','delete','undo','unpin']) {
    assert.equal(save({ ...common, topicId, action, actor:'agent' }).ok, false);
  }
  assert.equal(save({ ...common, title:'Another decision', actor:'agent', supersedesTopicId:topicId }).ok,true);
  assert.equal(list({ cardId:topicId }).selectedCard.state,'foreground_active');
});

test('Chronicle counts the entire visible project, with stable pages and independent plane filters', (t) => {
  const { db, add, list } = fixture(t);
  db.exec('BEGIN');
  for (let n = 0; n < 950; n++) {
    add('recent-' + n, 'foreground_active', { pinned: n % 2 === 0 });
    add('hidden-' + n, 'foreground_active', { scope: other, pinned: true });
  }
  add('parked', 'parked_needs_return', { turn: 35 });
  add('later', 'deferred_backlog', { turn: 2, summary: 'Проверить расчёт стоимости' });
  add('archive', 'completed_archived', { turn: 3 });
  add('quarantine', 'frozen', { turn: 37 });
  db.exec('COMMIT');
  const first = list();
  assert.equal(cards(first).length, 160);
  assert.deepEqual(first.counts, { plane1: 950, plane2: 1, plane3: 1, archive: 2, quarantine: 1, pinned: 475, total: 954 });
  assert.equal(first.page.total, 954);
  assert.equal(first.page.nextOffset, 160);
  assert.equal(first.page.hasMore, true);
  const ids = [];
  for (let offset = 0; offset !== null;) {
    const part = list({ offset, limit: 350 });
    assert.deepEqual(part.counts, first.counts);
    assert.equal(part.page.limit, 300);
    ids.push(...cards(part).map((c) => c.topicId));
    offset = part.page.nextOffset;
  }
  assert.equal(ids.length, 954);
  assert.equal(new Set(ids).size, 954);
  assert.equal(ids.some((id) => id.startsWith('hidden-')), false);
  assert.equal(ids.at(-1), 'archive');
  const archive = list({ viewPlane: 'archive', limit: 1 });
  assert.deepEqual(archive.counts, first.counts);
  assert.equal(archive.page.total, 2);
  assert.equal(archive.archive[0].topicId, 'quarantine');
  assert.equal(archive.quarantine.length, 1);
  assert.equal(archive.plane1.length, 0);
  const next = list({ viewPlane: 'archive', limit: 1, offset: archive.page.nextOffset });
  assert.equal(next.archive[0].topicId, 'archive');
  assert.deepEqual(next.quarantine, []);
  assert.equal(next.page.nextOffset, null);
  assert.equal(list({ viewPinned: '1' }).counts.total, 475);
  const old = list({ viewQuery: 'РАСЧЁТ' });
  assert.equal(old.counts.total, 1);
  assert.equal(old.counts.plane1, 0);
  assert.equal(old.viewTotals.focus, 950, 'search filters the list, not the toolbar badge');
  assert.equal(old.plane3[0].topicId, 'later');
  assert.equal(old.currentTurn, 40, 'search does not change the placement clock');
  assert.equal(list({ viewQuery: 'recent-', viewPinned: true }).counts.pinned, 475);
  assert.equal(list({ viewSource: 'unknown' }).ok, false);
  setEphemeralRadarState(db, sessionUid, { activated: ['archive'] });
  const revived = list({ viewQuery: 'archive', viewPlane: 'plane1', limit: 1 });
  assert.deepEqual(revived.plane1, [], 'query-time context never reopens a topic in the manager');
  assert.equal(revived.counts.archive, 1);
  assert.equal(revived.viewTotals.focus, 950);
  assert.equal(list({ viewQuery: 'archive', viewPlane: 'archive' }).archive[0].topicId, 'archive');
});

test('Management scopes inspect all five IDEs and linked projects without changing the injection policy', (t) => {
  const { db, add, cfg, list } = fixture(t);
  const oldConfig = structuredClone(cfg);
  for (const source of IDE_IDS) add('shared-' + source, 'foreground_active', { source, session: source + ':one' });
  add('shared-linked', 'foreground_active', { projectKey: 'linked', session: 'kiro:one', source: '' });
  add('own', 'foreground_active', { scope: sessionUid });
  add('private-card', 'foreground_active', { scope: other });
  add('private-linked', 'foreground_active', { scope: other, projectKey: 'linked' });
  db.exec(`
    UPDATE chronicle_topics SET interrupted_by = 'private-card', superseded_by = 'private-card',
      parent_topic_id = 'private-card' WHERE topic_id = 'shared-codex';
    INSERT INTO chronicle_links(from_topic_id, to_topic_id, relation) VALUES
      ('shared-codex', 'private-card', 'interacts'), ('shared-codex', 'shared-kiro', 'interacts');
  `);
  const all = list();
  assert.deepEqual(all.viewTotals, { all: 7, project: 6, chat: 2, focus: all.counts.plane1 });
  assert.equal(all.branchCardsCount, 1);
  assert.equal(all.memoryPolicy.isChatIsolated, true);
  assert.deepEqual(all.memoryPolicy.allowedSources, ['codex']);
  assert.equal(JSON.stringify(all).includes('private-card'), false);
  assert.equal(JSON.stringify(all).includes('private-linked'), false);
  assert.equal(cards(all).find((c) => c.topicId === 'shared-codex').links.length, 1);
  for (const id of IDE_IDS) {
    assert.equal(all.sourceCounts[id].sessions, 1);
    assert.equal(all.sourceCounts[id].cards, ['codex', 'kiro'].includes(id) ? 2 : 1);
    const perIde = list({ viewScope: 'project', viewSource: id });
    assert.equal(perIde.counts.total, perIde.sourceCounts[id].cards);
    assert.equal(perIde.viewTotals.focus, all.counts.plane1);
    assert.equal(cards(perIde).every((c) => c.links.length === 0), true);
  }
  assert.deepEqual(cards(list({ viewScope: 'chat' })).map((x) => x.topicId).sort(), ['own', 'shared-codex']);
  assert.equal(list({ viewScope: 'chat', viewQuery: 'unused' }).sourceCounts.codex.cards, 2);
  assert.equal(list({ viewScope: 'chat', sessionUid: '' }).counts.total, 0);
  const legacy = listChronicleCardsByPlanes(db, { projectKey, sessionUid, cfg });
  assert.deepEqual(cards(legacy).map((x) => x.topicId), ['own']);
  assert.equal('revisions' in cards(legacy)[0], false);
  assert.deepEqual(cfg, oldConfig);
});

test('Projectless management cannot reveal other sessions, even via an unassigned legacy record', (t) => {
  const { db, add, list } = fixture(t);
  const pk = 'global-unassigned';
  add('private', 'foreground_active', { projectKey: pk, scope: sessionUid });
  add('other', 'foreground_active', { projectKey: pk, scope: other });
  add('bad-anchor', 'foreground_active', { projectKey: pk });
  add('legacy', 'foreground_active', { projectKey: pk });
  db.prepare("UPDATE chronicle_topics SET source_anchors_json = ? WHERE topic_id = 'legacy'").run(JSON.stringify([{ sessionUid }]));
  assert.deepEqual(list({ projectKey: pk }).viewTotals, { all: 2, project: 0, chat: 2, focus: 2 });
  assert.equal(list({ projectKey: pk, viewScope: 'project' }).counts.total, 0);
  assert.equal(list({ projectKey: pk, sessionUid: '' }).counts.total, 0);
  assert.equal(list({ projectKey: '', sessionUid: '' }).counts.total, 0);
});

test('Only open branch cards can merge, and private revisions never follow them into a shared view or undo', (t) => {
  const { db, add, list, save, cfg } = fixture(t);
  for (const state of CLOSED_STATES) add('closed-' + state, state, { scope: sessionUid });
  const identity = { projectKey, sessionUid, scopeSessionUid: sessionUid };
  const created = save({ ...identity, title: 'New branch topic', changeReason: 'private-note' }).card;
  assert.equal(list().branchCardsCount, 1);
  assert.equal(previewBranchMerge(db, cfg, identity).totalCount, 1);
  assert.equal(mergeBranchToProject(db, cfg, { ...identity, switchToProjectScope: false }).promoted, 1);
  const merged = cards(list({ viewScope: 'project', sessionUid: other }))[0];
  assert.equal(merged.topicId, created.topicId);
  assert.equal(merged.revisions.length, 1);
  assert.equal(JSON.stringify(merged.revisions).includes('private-note'), false);
  assert.equal(list().branchCardsCount, 0);
  const undo = save({ ...identity, action: 'undo', topicId: created.topicId, expectedVersion: merged.version, scopeSessionUid: '' });
  assert.equal(undo.blocked, 'scope_mismatch');
  // Promotion changes access, not provenance.
  assert.equal(list({ viewScope: 'chat' }).counts.total, CLOSED_STATES.size + 1);
});

test('Manual mutations are versioned and deletion requires confirmation for the exact unpinned target', (t) => {
  const { db, save, list } = fixture(t);
  const identity = { projectKey, sessionUid, scopeSessionUid: sessionUid };
  const created = save({ ...identity, title: 'Visible title', layer2Summary: 'Body', canonFacts: ['A fact'] }).card;
  const request = { ...identity, topicId: created.topicId, expectedVersion: created.version };
  const del = { ...request, action: 'delete', confirmDelete: true };
  for (const [patch, blocked] of [
    [{ confirmDelete: false }, 'confirmation_required'], [{ expectedVersion: undefined }, 'version_mismatch'],
    [{ sessionUid: other }, 'scope_mismatch'], [{ scopeSessionUid: '' }, 'scope_mismatch'],
    [{ projectKey: 'linked' }, 'project_mismatch'], [{ topicId: 'absent' }, 'not_found'],
  ]) assert.equal(save({ ...del, ...patch }).blocked, blocked);
  const pin = save({ ...request, action: 'pin' });
  assert.equal(pin.card.pinned, true);
  assert.equal(save({ ...del, expectedVersion: pin.card.version }).blocked, 'pinned');
  for (const action of ['pin', 'unpin', 'undo', 'upsert', 'set_state', 'set_defect_status', 'delete']) {
    assert.equal(save({ ...del, action }).blocked, 'version_mismatch', action);
  }
  let current = pin.card;
  for (let i = 0; i < 5; i++) {
    current = save({ ...request, action: 'upsert', expectedVersion: current.version, title: 'Edit ' + i }).card;
  }
  const card = cards(list())[0];
  assert.equal(card.factCount, 1);
  assert.deepEqual(card.revisions.map((r) => r.version), [7, 6, 5, 4, 3]);
  assert.deepEqual(Object.keys(card.revisions[0]).sort(), ['actor', 'change_reason', 'created_at', 'version']);
  const undo = save({ ...request, action: 'undo', expectedVersion: current.version });
  assert.equal(undo.card.title, 'Edit 3');
  const unpin = save({ ...request, action: 'unpin', expectedVersion: undo.card.version });
  assert.equal(unpin.card.pinned, false);
  const confirmed = { ...del, expectedVersion: unpin.card.version };
  assert.equal(save(confirmed).ok, true);
  assert.equal(save({ ...confirmed, action: 'upsert', title: 'Do not recreate' }).blocked, 'not_found');
  assert.equal(list().counts.total, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM chronicle_revisions').get().n, 0);
});

test('Delete rolls back dependent references on failure and legacy unversioned MCP deletion still works', (t) => {
  const { db, add, save } = fixture(t);
  add('target');
  add('sibling');
  db.exec(`
    UPDATE chronicle_topics SET superseded_by = 'target' WHERE topic_id = 'sibling';
    CREATE TRIGGER fail_delete BEFORE DELETE ON chronicle_topics BEGIN SELECT RAISE(ABORT, 'test failure'); END;
  `);
  const result = save({ action: 'delete', topicId: 'target', projectKey, sessionUid, scopeSessionUid: '', expectedVersion: 1, confirmDelete: true });
  assert.equal(result.blocked, 'delete_failed');
  assert.equal(db.prepare("SELECT superseded_by FROM chronicle_topics WHERE topic_id='sibling'").get().superseded_by, 'target');
  db.exec('DROP TRIGGER fail_delete');
  assert.equal(save({ action: 'delete', topicId: 'target', actor: 'agent', enforceScopeSessionUid: '' }).ok, true);
});

test('Pinned project rules saved via sessionUid inherit the session project and inject as mandatory rules while pinned backlog stays non-rule', (t) => {
  const { db, cfg, save } = fixture(t);
  const sharedSession = 'agy:one';
  const rule = save({
    sessionUid: sharedSession,
    kind: 'decision',
    moduleTag: 'release-rules',
    pinned: true,
    epistemicStatus: 'user_canon',
    state: 'foreground_active',
    title: 'Жёсткое правило нумерации версий: без 4, 13, 17 и 666',
    layer2Summary: 'Постоянное правило оператора: пропускать цифру 4, 13, 17 и 666.',
    canonFacts: ['После v5.7.3 идёт сразу v5.7.5.'],
  });
  assert.equal(rule.ok, true);
  assert.equal(rule.card.projectKey, projectKey);
  const backlog = save({
    sessionUid: sharedSession,
    kind: 'decision',
    moduleTag: 'pro-roadmap',
    pinned: true,
    epistemicStatus: 'user_canon',
    state: 'deferred_backlog',
    title: 'Платная Pro-фича: Remote Control',
    layer2Summary: 'Идея бэклога.',
  });
  assert.equal(backlog.ok, true);
  assert.equal(backlog.card.projectKey, projectKey);
  const agyWire = buildChronicleShowcase(db, cfg, {
    hostSource: 'agy',
    transportHost: 'agy',
    sessionUid: sharedSession,
    workspace: projectKey,
    preset: 'balanced',
    stablePrefix: true,
    radarOverride: { targeted: true, activated: [], exactActivated: [] },
  });
  assert.match(agyWire.rendered, /## Plane 1 — Foreground Active[\s\S]*Постоянное правило оператора: пропускать цифру 4, 13, 17 и 666\./);
  assert.match(agyWire.rendered, /## Plane 3 — Open Radar[\s\S]*Платная Pro-фича: Remote Control/);
  const filler = save({
    sessionUid: sharedSession,
    kind: 'topic',
    state: 'foreground_active',
    title: 'Big context filler',
    layer2Summary: 'Filler '.repeat(450),
  });
  const tightWire = buildChronicleShowcase(db, { ...cfg, chronicle: { ...cfg.chronicle, includeExternalSources: true } }, {
    hostSource: 'kiro',
    transportHost: 'kiro',
    sessionUid: 'kiro:one',
    workspace: projectKey,
    preset: 'balanced',
    stablePrefix: true,
    radarOverride: { targeted: true, activated: [filler.card.topicId], exactActivated: [] },
  });
  assert.match(tightWire.rendered, /Rule: Постоянное правило оператора: пропускать цифру 4, 13, 17 и 666\./);
  assert.doesNotMatch(tightWire.rendered, /Rule: Идея бэклога\./);
});
