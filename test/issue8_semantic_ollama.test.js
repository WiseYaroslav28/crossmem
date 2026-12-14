import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { openDatabase, upsertProject } from '../src/db.js';
import { DEFAULT_CONFIG, resolveEffectiveConfig } from '../src/config.js';
import { saveChronicleCard } from '../src/chronicle.js';
import { searchMemoryEnhanced } from '../src/search.js';
import {
  getOllamaModelProfile,
  getVectorStatus,
  isLowSignalVectorChunk,
  listVectorModelStats,
  pruneUnusedVectorModels,
  searchVectorsLocal,
  syncVectorIndex,
} from '../src/vectors.js';
import {
  acceptsCardVectors,
  cardScores,
  openCardIndex,
  radarHosts,
  resolveCardVectorSpec,
} from '../src/card_vectors.js';
import { createCardVectorService } from '../src/card_vector_service.js';
import { createOllamaCardEncoder, indexCards } from '../src/card_vector_worker.js';

function makeFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-issue8-'));
  const vectorsDbPath = path.join(dir, 'vectors.db');
  const db = openDatabase(':memory:');
  const cfg = structuredClone(DEFAULT_CONFIG);
  upsertProject(db, { projectKey: 'proj-main', label: 'MainProj' }, cfg);
  upsertProject(db, { projectKey: 'proj-secret', label: 'SecretProj' }, cfg);
  db.exec("UPDATE projects SET isolated = 1 WHERE project_key = 'proj-secret'");
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  });
  return { dir, vectorsDbPath, db, cfg };
}

test('Issue #8.1: semantic search finds Chronicle cards by synonym ("мыло" -> "email") with qwen3-embedding query instruction and respects privacy scope', async (t) => {
  const { db, cfg, vectorsDbPath } = makeFixture(t);
  cfg.search.vectorEnabled = true;
  cfg.search.embeddingProvider = 'ollama';
  cfg.search.ollamaEmbedModel = 'qwen3-embedding:4b';

  const now = new Date().toISOString();
  const addSession = db.prepare(`INSERT INTO sessions(session_uid, source, native_id, project_key, title, turn_count, file_path, last_activity_at) VALUES(?, 'claude', ?, ?, ?, 2, '', ?)`);
  const addMsg = db.prepare(`INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES(?, ?, ?, ?, ?)`);

  addSession.run('claude:mail-chat', 'mail-chat', 'proj-main', 'GitHub identity setup', now);
  addMsg.run('claude:mail-chat', 0, 'user', 'Configure GitHub noreply email and SSH signing keys for public commits.', now);
  addMsg.run('claude:mail-chat', 1, 'assistant', 'Saved noreply email address in git config user.email globally.', now);

  // Low-signal noise chats reported in Issue #8
  addSession.run('claude:noise-ddd', 'noise-ddd', 'proj-main', 'ddd', now);
  addMsg.run('claude:noise-ddd', 0, 'user', 'ddd', now);
  addSession.run('claude:noise-clear', 'noise-clear', 'proj-main', '/clear', now);
  addMsg.run('claude:noise-clear', 0, 'user', '<command-name>/clear</command-name><local-command-stdout></local-command-stdout>', now);
  addSession.run('claude:noise-resume', 'noise-resume', 'proj-main', 'resume', now);
  addMsg.run('claude:noise-resume', 0, 'user', 'resume', now);
  addSession.run('claude:noise-tool', 'noise-tool', 'proj-main', 'tool stub', now);
  addMsg.run('claude:noise-tool', 0, 'assistant', '[tool_use] read_file [tool_result] ok', now);

  // 3 Chronicle cards containing "email" (no Russian word "мыло") + 1 private/isolated card
  const c1 = saveChronicleCard(db, cfg, {
    projectKey: 'proj-main', kind: 'fact', actor: 'user',
    title: 'GitHub identity for public repos',
    layer2Summary: 'Login devuser, noreply email devuser@users.noreply.github.com.',
  });
  const c2 = saveChronicleCard(db, cfg, {
    projectKey: 'proj-main', kind: 'decision', actor: 'user',
    title: 'Alert notification email routing',
    layer2Summary: 'Production alerts are sent to ops email inbox with SPF/DKIM enabled.',
  });
  const c3 = saveChronicleCard(db, cfg, {
    projectKey: 'proj-main', kind: 'fact', actor: 'user',
    title: 'Invoice billing email contact',
    layer2Summary: 'Monthly cloud receipts go to billing@example.com email address.',
  });
  const cPrivate = saveChronicleCard(db, cfg, {
    projectKey: 'proj-secret', kind: 'fact', actor: 'user',
    title: 'Secret NDA email credentials',
    layer2Summary: 'Confidential email credentials inside isolated project.',
  });
  const cOtherChat = saveChronicleCard(db, cfg, {
    projectKey: 'proj-main', kind: 'fact', actor: 'user',
    scopeSessionUid: 'claude:other-isolated-chat',
    title: 'Private chat email draft',
    layer2Summary: 'Email draft scoped strictly to another chat.',
  });
  assert.ok(c1.ok && c2.ok && c3.ok && cPrivate.ok && cOtherChat.ok);

  const seenInputs = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const inputs = Array.isArray(body.input) ? body.input : [String(body.input || '')];
    seenInputs.push(...inputs);
    const embeddings = inputs.map((txt) => {
      const s = String(txt).toLowerCase();
      // Semantic equivalence: "мыло" (with qwen3 Instruct prefix) and "email" share axis 0!
      if (s.includes('email') || (s.includes('instruct:') && s.includes('мыло'))) {
        return [0.95, 0.20, 0.05, 0.02, 0.01, 0.01];
      }
      return [0.02, 0.05, 0.95, 0.20, 0.01, 0.01];
    });
    return { ok: true, status: 200, json: async () => ({ embeddings }), text: async () => JSON.stringify({ embeddings }) };
  };

  const syncRes = await syncVectorIndex(db, {
    embeddingProvider: 'ollama',
    ollamaEmbedModel: 'qwen3-embedding:4b',
    vectorsDbPath,
    fetchImpl: mockFetch,
  });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.indexedDocs, 1, 'Low-signal noise chats (ddd, /clear, resume, tool-only) must not be indexed');
  assert.equal(syncRes.indexedCards, 5, 'All 5 Chronicle cards must be embedded into card_vectors on Sync');

  const queryCallsBefore = seenInputs.length;
  const res = await searchMemoryEnhanced(db, cfg, {
    query: 'мыло',
    scope: 'all',
    vectorEnabled: true,
    embeddingProvider: 'ollama',
    ollamaEmbedModel: 'qwen3-embedding:4b',
    vectorsDbPath,
    fetchImpl: mockFetch,
  });

  // Verify Qwen3 asymmetric query prefix was used and query was embedded ONCE for both chats & cards
  const queryTexts = seenInputs.slice(queryCallsBefore);
  assert.equal(queryTexts.length, 1, 'Query must be embedded exactly once and reused for chats + cards');
  assert.match(queryTexts[0], /^Instruct:[\s\S]*Query:\s*мыло$/);

  assert.equal(res.layers.vector, true);
  assert.equal(res.layers.cardVector, true);
  assert.equal(res.notice, '');

  const cardIds = res.chronicleHits.map((c) => c.topicId).sort();
  assert.deepEqual(cardIds, [c1.card.topicId, c2.card.topicId, c3.card.topicId].sort(),
    'Synonym "мыло" must return all 3 main "email" Chronicle cards and block isolated/private ones');
  assert.ok(res.chronicleHits.every((c) => c.semanticBoost === true && c.cosine > 0.9));
  assert.deepEqual(res.hits.map((h) => h.sessionUid), ['claude:mail-chat']);
});

test('Issue #8.1b: low-signal chunk filter blocks garbage stubs and pre-existing noisy rows at search time', () => {
  assert.equal(isLowSignalVectorChunk('ddd', 'ddd'), true);
  assert.equal(isLowSignalVectorChunk('/clear', '/clear'), true);
  assert.equal(isLowSignalVectorChunk('<command-name>/clear</command-name><local-command-stdout></local-command-stdout>'), true);
  assert.equal(isLowSignalVectorChunk('resume', 'resume'), true);
  assert.equal(isLowSignalVectorChunk('[tool_use] grep_search [tool_result] done'), true);
  assert.equal(isLowSignalVectorChunk('dddddddddddddddddddddddd', 'ddd'), true);
  assert.equal(isLowSignalVectorChunk('Configure GitHub noreply email in git config globally'), false);

  const qwenProf = getOllamaModelProfile('qwen3-embedding:4b');
  assert.match(qwenProf.formatQuery('мыло'), /^Instruct:.*\nQuery: мыло$/);
  assert.equal(qwenProf.formatDoc('Title', 'Body'), 'Title. Body');
  assert.equal(getOllamaModelProfile('nomic-embed-text').formatQuery('test'), 'search_query: test');
});

test('Issue #8.2: Ollama (GPU) is supported in acceptsCardVectors, cardScores (dynamic dim), indexCards, and createCardVectorService', async (t) => {
  const { db, cfg, vectorsDbPath } = makeFixture(t);
  cfg.search.vectorEnabled = true;
  cfg.search.embeddingProvider = 'ollama';
  cfg.search.ollamaEmbedModel = 'qwen3-embedding:4b';
  cfg.chronicle.radarEnabled = true;
  cfg.chronicle.radarSemantic = true;

  for (const host of radarHosts) {
    assert.equal(acceptsCardVectors(resolveEffectiveConfig(cfg, host), host), true, `Ollama must enable local Radar card vectors on ${host}`);
  }
  assert.equal(acceptsCardVectors(cfg, 'kiro'), false);

  // Gemini API stays excluded from offline background Radar card vectors
  const gemCfg = structuredClone(cfg);
  gemCfg.search.embeddingProvider = 'gemini';
  assert.equal(acceptsCardVectors(gemCfg, 'codex'), false);

  const spec = resolveCardVectorSpec(cfg);
  assert.equal(spec.provider, 'ollama');
  assert.equal(spec.modelKey, 'ollama:qwen3-embedding:4b');
  assert.equal(spec.modelName, 'qwen3-embedding:4b');

  // Verify arbitrary dimension (e.g. 16d standing in for 2560d qwen3-embedding:4b) works in indexCards + cardScores
  const saved = saveChronicleCard(db, cfg, {
    projectKey: 'proj-main', kind: 'fact', actor: 'user',
    title: 'GitHub noreply email', layer2Summary: 'Use noreply email for commits.',
  });
  assert.equal(saved.ok, true);
  const dim16 = Array.from({ length: 16 }, (_, i) => (i === 0 ? 1 : 0));
  const encoder = createOllamaCardEncoder('qwen3-embedding:4b', {
    fetchImpl: async (_url, init) => {
      const inputs = JSON.parse(init.body).input;
      return { ok: true, status: 200, json: async () => ({ embeddings: inputs.map(() => dim16) }) };
    },
  });
  const cache = openCardIndex(vectorsDbPath);
  try {
    await indexCards({
      source: db,
      cache,
      model: spec.modelKey,
      encode: encoder,
      batchSize: 6,
      yieldQueries: async () => {},
      stop: () => false,
      report: () => {},
    });
    const rows = db.prepare('SELECT * FROM chronicle_topics').all();
    const scores = cardScores(vectorsDbPath, rows, spec.modelKey, dim16);
    assert.ok(scores.get(saved.card.topicId) > 0.99);
  } finally {
    cache.close();
  }

  // Verify createCardVectorService spawns worker for Ollama WITHOUT requiring ONNX runtime to be installed!
  const sentMsgs = [];
  const service = createCardVectorService({
    dbPath: ':memory:',
    config: () => cfg,
    runtime: () => '',
    installed: () => false, // ONNX NOT installed!
    pressure: () => false,
    paths: () => ({ vectorsDbPath }),
    spawn: () => {
      const child = new EventEmitter();
      Object.assign(child, {
        pid: 777,
        connected: true,
        send(msg) { sentMsgs.push(msg); },
        kill() { child.connected = false; child.emit('exit', 0); },
      });
      return child;
    },
  });
  t.after(() => service.stop());
  service.schedule();
  await wait(260);
  assert.equal(sentMsgs.length, 1);
  assert.equal(sentMsgs[0].provider, 'ollama');
  assert.equal(sentMsgs[0].model, 'ollama:qwen3-embedding:4b');
  assert.equal(sentMsgs[0].ollamaEmbedModel, 'qwen3-embedding:4b');
});

test('Issue #8.3: listVectorModelStats & pruneUnusedVectorModels remove old model vectors from both tables and keep active model intact', async (t) => {
  const { db, cfg, vectorsDbPath } = makeFixture(t);
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO sessions(session_uid, source, native_id, project_key, title, turn_count, file_path, last_activity_at) VALUES('codex:s1', 'codex', 's1', 'proj-main', 'Email Setup', 1, '', ?)`).run(now);
  db.prepare(`INSERT INTO messages(session_uid, turn_index, role, text, created_at) VALUES('codex:s1', 0, 'user', 'Configure GitHub noreply email and notification alerts cleanly.', ?)`).run(now);
  saveChronicleCard(db, cfg, { projectKey: 'proj-main', kind: 'fact', actor: 'user', title: 'Email config', layer2Summary: 'Use noreply email.' });

  const mockFetch = async (_url, init) => {
    const inputs = JSON.parse(init.body).input;
    return { ok: true, status: 200, json: async () => ({ embeddings: inputs.map(() => [0.6, 0.8, 0, 0]) }) };
  };

  // Sync 3 different models sequentially (just like @Vldmrkh did)
  for (const m of ['bge-m3', 'nomic-embed-text', 'qwen3-embedding:4b']) {
    const r = await syncVectorIndex(db, {
      embeddingProvider: 'ollama',
      ollamaEmbedModel: m,
      vectorsDbPath,
      fetchImpl: mockFetch,
    });
    assert.equal(r.ok, true);
  }

  const beforeStatus = getVectorStatus({
    embeddingProvider: 'ollama',
    ollamaEmbedModel: 'qwen3-embedding:4b',
    vectorsDbPath,
  });
  assert.equal(beforeStatus.indexedDocs, 1);
  assert.equal(beforeStatus.indexedCards, 1);
  assert.equal(beforeStatus.unusedModelsCount, 2);
  assert.equal(beforeStatus.unusedChunks, 2);
  assert.equal(beforeStatus.unusedCards, 2);
  assert.deepEqual(beforeStatus.unusedModels.map((m) => m.model).sort(), ['ollama:bge-m3', 'ollama:nomic-embed-text']);

  const pruned = await pruneUnusedVectorModels({
    embeddingProvider: 'ollama',
    ollamaEmbedModel: 'qwen3-embedding:4b',
    vectorsDbPath,
  });
  assert.equal(pruned.ok, true);
  assert.deepEqual(pruned.removedModels.sort(), ['ollama:bge-m3', 'ollama:nomic-embed-text']);
  assert.equal(pruned.removedChunks, 2);
  assert.equal(pruned.removedCards, 2);

  const afterStats = listVectorModelStats(vectorsDbPath, 'ollama:qwen3-embedding:4b');
  assert.equal(afterStats.models.length, 1);
  assert.equal(afterStats.activeChunks, 1);
  assert.equal(afterStats.activeCards, 1);
  assert.equal(afterStats.unusedCount, 0);

  // Confirm active model search still works after prune + VACUUM
  const vecHit = await searchVectorsLocal({
    query: 'email',
    embeddingProvider: 'ollama',
    ollamaEmbedModel: 'qwen3-embedding:4b',
    vectorsDbPath,
    fetchImpl: mockFetch,
  });
  assert.equal(vecHit.ok, true);
  assert.equal(vecHit.results.length, 1);
});
