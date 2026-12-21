import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function withIsolatedCrossmemHome(fn) {
  const prevHome = process.env.CROSSMEM_HOME;
  const prevSkipHooks = process.env.CROSSMEM_SKIP_HOOK_SYNC;
  const prevEnvGem = process.env.GEMINI_API_KEY;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crossmem-issue36-ub3-'));
  process.env.CROSSMEM_HOME = tmpDir;
  process.env.CROSSMEM_SKIP_HOOK_SYNC = '1';
  delete process.env.GEMINI_API_KEY;
  return Promise.resolve()
    .then(() => fn(tmpDir))
    .finally(() => {
      if (prevHome === undefined) delete process.env.CROSSMEM_HOME;
      else process.env.CROSSMEM_HOME = prevHome;
      if (prevSkipHooks === undefined) delete process.env.CROSSMEM_SKIP_HOOK_SYNC;
      else process.env.CROSSMEM_SKIP_HOOK_SYNC = prevSkipHooks;
      if (prevEnvGem === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevEnvGem;
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    });
}

test('Issue #36: re-adding or testing a disabled/errored Gemini key heals providers.json and diagnostics', async () => {
  await withIsolatedCrossmemHome(async () => {
    const { loadConfig, loadProvidersSafe, patchIdeProfile, resolveEffectiveConfig, saveProviders } = await import('../src/config.js');
    const { manageGeminiKey } = await import('../src/profile_api.js');
    const { testProviderConnection } = await import('../src/providers.js');
    const { checkAiProvidersHealth } = await import('../src/diagnostics.js');

    const rawKey1 = 'AIzaSyTestIssue36KeyOne1234567890';
    const rawKey2 = 'AIzaSyTestIssue36KeyTwo1234567890';

    saveProviders({
      geminiKeys: [
        {
          id: 'k_one',
          label: 'Key 1',
          key: rawKey1,
          disabled: true,
          lastError: 'fetch failed',
          lastUsedAt: 1_700_000_000_000,
          cooldownUntil: Date.now() + 60_000,
          models: {
            'gemini-3.5-flash-lite': {
              lastError: 'fetch failed',
              lastUsedAt: 1_700_000_000_000,
              cooldownUntil: Date.now() + 60_000,
            },
          },
        },
        {
          id: 'k_two',
          label: 'Key 2',
          key: rawKey2,
          disabled: true,
          lastError: 'fetch failed',
          lastUsedAt: 1_700_000_000_000,
          models: {
            'gemini-3.5-flash-lite': {
              lastError: 'fetch failed',
              lastUsedAt: 1_700_000_000_000,
            },
          },
        },
      ],
    });
    patchIdeProfile('agy', { chronicle: { provider: 'byok-gemini', recordEnabled: true } });

    const agyCfg = resolveEffectiveConfig(loadConfig(), 'agy');
    const before = checkAiProvidersHealth(agyCfg);
    assert.equal(before.status, 'error');
    assert.match(before.summary, /No enabled Gemini API keys/i);

    // Scenario A1: testing a disabled key from Wizard (reenableOnSuccess: true) clears errors AND re-enables it
    const okFetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ answers: { ok: { label: 'YES', score: 0.99 } } }),
      text: async () => JSON.stringify({ answers: { ok: { label: 'YES', score: 0.99 } } }),
    });
    const testRes = await testProviderConnection(agyCfg, {
      provider: 'byok-gemini',
      keyId: 'k_one',
      reenableOnSuccess: true,
      fetchImpl: okFetch,
    });
    assert.equal(testRes.ok, true);
    assert.equal(testRes.reenabled, true);

    const pAfterTest = loadProvidersSafe();
    const k1 = pAfterTest.geminiKeys.find((k) => k.id === 'k_one');
    assert.equal(k1.disabled, false);
    assert.equal(k1.lastError, '');
    assert.equal(k1.cooldownUntil, 0);
    assert.equal(k1.models['gemini-3.5-flash-lite'].lastError, '');

    const afterTestDiag = checkAiProvidersHealth(agyCfg);
    assert.equal(afterTestDiag.status, 'ok');

    // Scenario A2: re-adding an existing disabled key via manageGeminiKey({ action: 'add' }) re-enables and clears stale errors
    const reAdd = manageGeminiKey({ action: 'add', keyValue: rawKey2, label: 'Key 2 Fixed', targetIde: 'agy' }, { host: 'agy' });
    assert.equal(reAdd.ok, true);
    const k2 = loadProvidersSafe().geminiKeys.find((k) => k.id === 'k_two');
    assert.equal(k2.disabled, false);
    assert.equal(k2.label, 'Key 2 Fixed');
    assert.equal(k2.lastError, '');
    assert.equal(k2.models['gemini-3.5-flash-lite'].lastError, '');

    // Scenario A3: action 'enable-all' re-enables all disabled keys and clears errors
    const pMut = loadProvidersSafe();
    pMut.geminiKeys.forEach((k) => { k.disabled = true; k.lastError = 'ETIMEDOUT'; });
    saveProviders(pMut);
    const enAll = manageGeminiKey({ action: 'enable-all' }, { host: 'agy' });
    assert.equal(enAll.ok, true);
    assert.equal(loadProvidersSafe().geminiKeys.every((k) => !k.disabled && !k.lastError), true);
  });
});

test('Issue #36: older failed model bucket does not keep key marked broken after newer successful call', async () => {
  await withIsolatedCrossmemHome(async () => {
    const { loadConfig, patchIdeProfile, resolveEffectiveConfig, saveProviders } = await import('../src/config.js');
    const { checkAiProvidersHealth } = await import('../src/diagnostics.js');

    saveProviders({
      geminiKeys: [
        {
          id: 'k_stale',
          label: 'Primary',
          key: 'AIzaSyStaleModelBucketTest1234567890',
          disabled: false,
          lastError: '',
          lastUsedAt: 1_700_000_500_000,
          models: {
            'gemini-3.5-flash-lite': {
              lastError: 'fetch failed',
              lastUsedAt: 1_700_000_100_000,
            },
            'gemini-decision-2': {
              lastError: '',
              lastUsedAt: 1_700_000_500_000,
            },
          },
        },
      ],
    });
    patchIdeProfile('agy', { chronicle: { provider: 'byok-gemini', recordEnabled: true } });

    const diag = checkAiProvidersHealth(resolveEffectiveConfig(loadConfig(), 'agy'));
    assert.equal(diag.status, 'ok');
    assert.equal(diag.geminiBroken, false);
  });
});

test('UB3: saveNamedConnection updates per-IDE profile, routing, models, and normalizes bare /v1 OpenAI-compat URLs', async () => {
  await withIsolatedCrossmemHome(async () => {
    const { loadConfig, patchIdeProfile, resolveEffectiveConfig, saveProviders } = await import('../src/config.js');
    const {
      callJsonLlm,
      deleteNamedConnection,
      resolveOpenAiCompatEndpoints,
      resolveTaskEngineChain,
      saveNamedConnection,
    } = await import('../src/providers.js');

    // Pre-existing opencode profile stuck on 'off' + stale routing to byok-gemini
    saveProviders({ geminiKeys: [] });
    patchIdeProfile('opencode', {
      chronicle: {
        provider: 'off',
        recordEnabled: false,
        injectMode: 'on_demand',
        routing: {
          enabled: true,
          priority: ['byok-gemini'],
          byTask: { chronicle: 'byok-gemini', compact: 'byok-gemini', radar: 'byok-gemini' },
        },
      },
      search: { rerankEnabled: true, rerankEngine: 'decision' },
    });

    const saved = saveNamedConnection({
      protocol: 'openai-compat',
      label: 'PlusVibe',
      baseUrl: 'https://plusvibeapi.ru',
      apiKey: 'sk-plusvibe-secret-1234567890',
      liveModel: 'gpt-4.1-mini',
      backgroundModel: 'gpt-4.1-mini',
      targetIde: 'opencode',
      hostSource: 'opencode',
      activate: true,
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.connection.liveModel, 'gpt-4.1-mini');
    assert.equal(saved.connection.backgroundModel, 'gpt-4.1-mini');

    const eff = resolveEffectiveConfig(loadConfig(), 'opencode');
    assert.equal(eff.chronicle.provider, 'openai-compat');
    assert.equal(eff.chronicle.activeConnectionId, saved.connection.id);
    assert.equal(eff.chronicle.liveModel, 'gpt-4.1-mini');
    assert.equal(eff.chronicle.backgroundModel, 'gpt-4.1-mini');
    assert.equal(eff.chronicle.recordEnabled, true);
    assert.equal(eff.chronicle.injectMode, 'every_turn');
    assert.equal(eff.search.rerankEngine, 'llm');

    const chrChain = resolveTaskEngineChain(eff, 'chronicle');
    assert.equal(chrChain.chain[0], 'openai-compat');
    assert.equal(chrChain.routing.connectionByTask.chronicle, saved.connection.id);

    // Endpoint normalization for bare host vs /v1 vs /api/paas/v4
    assert.deepEqual(resolveOpenAiCompatEndpoints('https://plusvibeapi.ru'), [
      'https://plusvibeapi.ru/v1/chat/completions',
      'https://plusvibeapi.ru/chat/completions',
    ]);
    assert.deepEqual(resolveOpenAiCompatEndpoints('https://plusvibeapi.ru/v1'), [
      'https://plusvibeapi.ru/v1/chat/completions',
    ]);
    assert.deepEqual(resolveOpenAiCompatEndpoints('https://open.bigmodel.cn/api/paas/v4'), [
      'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    ]);

    // Live call resolves https://plusvibeapi.ru -> https://plusvibeapi.ru/v1/chat/completions
    const calledUrls = [];
    const okProxyFetch = async (url) => {
      calledUrls.push(String(url));
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({ choices: [{ message: { content: '{"pong":true}' } }], usage: { total_tokens: 18 } }),
      };
    };
    const okRes = await callJsonLlm(eff, 'Return JSON', 'ping', 5000, { task: 'test', fetchImpl: okProxyFetch });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.json.pong, true);
    assert.equal(calledUrls[0], 'https://plusvibeapi.ru/v1/chat/completions');

    // HTTP 200 with { error: ... } and no choices must fail instead of returning empty {}
    const err200Fetch = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ error: { message: 'Unknown model gpt-4.1-mini' } }),
    });
    const errRes = await callJsonLlm(eff, 'Return JSON', 'ping', 5000, { task: 'test', fetchImpl: err200Fetch });
    assert.equal(errRes.ok, false);
    assert.match(errRes.detail, /Unknown model/i);

    // Deleting the connection also cleans up cfg.profiles.opencode references
    const del = deleteNamedConnection(saved.connection.id, { targetIde: 'opencode', hostSource: 'opencode' });
    assert.equal(del.ok, true);
    const effAfterDel = resolveEffectiveConfig(loadConfig(), 'opencode');
    assert.equal(effAfterDel.chronicle.activeConnectionId, '');
    assert.equal(effAfterDel.chronicle.provider, 'off');
  });
});
