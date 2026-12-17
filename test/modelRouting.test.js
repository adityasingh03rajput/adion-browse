// Regression coverage for provider routing. Run with the project's Node test
// environment when runtime verification is permitted.
const assert = require('assert');
const ModelClient = require('../src/control-plane/modelClient');
const GroqProvider = require('../src/control-plane/providers/groqProvider');
const ProviderRegistry = require('../src/control-plane/providers/providerRegistry');
const GeminiProvider = require('../src/control-plane/providers/geminiProvider');
const AnthropicProvider = require('../src/control-plane/providers/anthropicProvider');
const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=';

async function run() {
  // An unknown explicit provider must not resolve to Auto, even when another
  // provider is fully configured. Status must report the unresolved choice.
  const registry = new ProviderRegistry({ aiProvider: 'missing-provider', mercuryApiKey: 'test-key' });
  assert.strictEqual(registry.getActiveProvider(), null);
  assert.strictEqual(registry.listProviders().activeProvider, 'missing-provider');
  assert.ok(registry.listProviders().providers.every(p => !p.isActive));
  const unrecognized = new ModelClient();
  unrecognized.registry = registry;
  await assert.rejects(unrecognized.planActions('test', {}, []), e => e.code === 'MODEL_MISSING');

  const router = new ProviderRegistry({ aiProvider: 'openrouter', openrouterApiKey: 'router-test', openrouterApiUrl: 'https://example.test/v1', openrouterModel: 'vendor/model' });
  assert.strictEqual(router.getActiveProvider().name, 'openrouter');
  let seenUrl = '';
  const routerProvider = router.getActiveProvider();
  routerProvider.fetchFn = async (url, opts) => {
    seenUrl = url;
    assert.strictEqual(JSON.parse(opts.body).model, 'vendor/model');
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"actions":[]}' } }] }) };
  };
  await routerProvider.plan('hello', 'system');
  assert.strictEqual(seenUrl, 'https://example.test/v1/chat/completions');
  await routerProvider.chat('hello', 'system');
  assert.strictEqual(seenUrl, 'https://example.test/v1/chat/completions');
  let visionRequests = 0;
  routerProvider.fetchFn = async (url, options) => {
    visionRequests++;
    assert.strictEqual(url, 'https://example.test/v1/chat/completions');
    const payload = JSON.parse(options.body);
    assert.strictEqual(payload.model, 'vendor/model');
    assert.strictEqual(payload.messages[1].content[1].image_url.url, `data:image/png;base64,${tinyPng}`);
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'A viewport.' } }] }) };
  };
  const visionClient = new ModelClient();
  visionClient.registry = router;
  assert.strictEqual(await visionClient.describeViewport(tinyPng, 'Describe the page'), 'A viewport.');
  assert.strictEqual(visionRequests, 1);
  await assert.rejects(visionClient.describeViewport('not valid base64!', 'Describe'), e => e.code === 'VISION_INVALID_IMAGE');
  assert.strictEqual(visionRequests, 1, 'invalid images must not leave the device');
  for (const [Provider, providerName] of [[GeminiProvider, 'gemini'], [AnthropicProvider, 'anthropic']]) {
    const native = new Provider({ apiKey: 'test-key', apiUrl: 'https://example.test/v1', model: 'chosen-vision' });
    let calls = 0;
    native.fetchFn = async (url, options) => {
      calls++;
      assert.strictEqual(options.redirect, 'error');
      assert.ok(!url.includes('test-key'), 'credentials must not be placed in the URL');
      const payload = JSON.parse(options.body);
      if (providerName === 'gemini') {
        assert.ok(url.endsWith('/chosen-vision:generateContent'));
        assert.strictEqual(options.headers['x-goog-api-key'], 'test-key');
        assert.strictEqual(payload.contents[0].parts[0].inlineData.data, tinyPng);
        return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Gemini description' }] } }] }) };
      }
      assert.strictEqual(payload.model, 'chosen-vision');
      assert.strictEqual(payload.messages[0].content[0].source.data, tinyPng);
      return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Anthropic description' }] }) };
    };
    const description = await native.describeImage(tinyPng, 'What is shown?');
    assert.ok(description.includes('description'));
    assert.strictEqual(calls, 1);
    await assert.rejects(native.describeImage('aGVsbG8=', 'What is shown?'), e => e.code === 'VISION_INVALID_IMAGE');
    assert.strictEqual(calls, 1);
  }
  routerProvider.setApiKey('');
  assert.strictEqual(routerProvider.isConfigured(), false);

  const client = new ModelClient();
  client.configureProvider('groq', { apiKey: 'new-key', model: 'new-model', apiUrl: 'https://example.test/chat/completions' });
  assert.strictEqual(client.groqKey, 'new-key');
  assert.strictEqual(client.groqModel, 'new-model');
  assert.strictEqual(client.groqUrl, 'https://example.test/chat/completions');
  client.configureProvider('groq', { apiKey: '' });
  assert.strictEqual(client.groqKey, '');
  assert.strictEqual(client.groqModel, 'new-model');
  client.configureProvider('mercury', { apiKey: 'other-key', model: 'other-model', apiUrl: 'https://example.test/v1' });
  assert.strictEqual(client.mercuryKey, 'other-key');
  assert.strictEqual(client.mercuryModel, 'other-model');
  assert.strictEqual(client.mercuryUrl, 'https://example.test/v1');
  const calls = [];
  const selected = {
    name: 'selected', displayName: 'Selected', model: 'selected-model',
    isConfigured: () => true,
    plan: async (_prompt, _system, options) => {
      calls.push(['plan', options.allowModelFallback]);
      throw new Error('offline');
    },
    chat: async () => { calls.push(['chat']); throw new Error('offline'); }
  };
  client.registry = {
    activeProviderName: 'selected',
    getActiveProvider: () => selected,
    getProvider: () => { throw new Error('fallback provider was accessed'); }
  };
  client.groqKey = 'configured';
  client.mercuryKey = 'configured';
  client.queryGroq = async () => { throw new Error('Groq fallback called'); };
  client.queryMercury = async () => { throw new Error('Mercury fallback called'); };
  client.queryLocalModel = async () => { throw new Error('local fallback called'); };
  await assert.rejects(client.planActions('hello', {}, []), e => e.code === 'MODEL_FAILED');
  await assert.rejects(client.chat('hello'), e => e.code === 'MODEL_FAILED');
  await assert.rejects(client.queryJSON('hello', 'JSON only'), e => e.code === 'MODEL_FAILED');
  assert.deepStrictEqual(calls, [['plan', false], ['chat'], ['chat']]);

  // Cancellation is propagated to the selected provider and promptly releases
  // the caller even when that provider ignores AbortSignal.
  const alreadyCancelled = new AbortController();
  alreadyCancelled.abort();
  let invoked = 0;
  selected.plan = async () => { invoked++; return { actions: [] }; };
  await assert.rejects(client.planActions('hello', {}, [], { signal: alreadyCancelled.signal }), e => e.code === 'REQUEST_CANCELLED');
  assert.strictEqual(invoked, 0, 'a pre-cancelled request must never reach the provider');

  let providerSignal;
  let notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  selected.plan = async (_prompt, _system, options) => {
    providerSignal = options.signal;
    notifyStarted();
    return new Promise(() => {}); // provider deliberately ignores abort
  };
  const cancelPlan = new AbortController();
  const pendingPlan = client.planActions('hello', {}, [], { signal: cancelPlan.signal });
  await started;
  cancelPlan.abort();
  await assert.rejects(pendingPlan, e => e.code === 'REQUEST_CANCELLED');
  assert.strictEqual(providerSignal.aborted, true);

  let chatSignal;
  let notifyChatStarted;
  const chatStarted = new Promise(resolve => { notifyChatStarted = resolve; });
  selected.chat = async (_prompt, _system, options) => {
    chatSignal = options.signal;
    notifyChatStarted();
    return new Promise(() => {});
  };
  const cancelAnswer = new AbortController();
  const pendingAnswer = client.synthesizeAnswer('hello', {}, [], { signal: cancelAnswer.signal });
  await chatStarted;
  cancelAnswer.abort();
  await assert.rejects(pendingAnswer, e => e.code === 'REQUEST_CANCELLED');
  assert.strictEqual(chatSignal.aborted, true);

  selected.chat = async () => '{"ok":true}';
  assert.deepStrictEqual(await client.queryJSON('hello', 'JSON only'), { ok: true });
  selected.isConfigured = () => false;
  await assert.rejects(client.planActions('hello', {}, []), e => e.code === 'MODEL_MISSING');

  const groq = new GroqProvider({ apiKey: 'test-key', model: 'chosen-model' });
  const models = [];
  groq.fetchFn = async (_url, options) => {
    models.push(JSON.parse(options.body).model);
    return { ok: false, status: 401 };
  };
  await assert.rejects(groq.plan('hello', 'system', { allowModelFallback: false }));
  assert.deepStrictEqual(models, ['chosen-model']);
}

run().then(() => console.log('model routing tests passed')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
