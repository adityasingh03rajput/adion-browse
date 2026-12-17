// Regression coverage for provider routing. Run with the project's Node test
// environment when runtime verification is permitted.
const assert = require('assert');
const ModelClient = require('../src/control-plane/modelClient');
const GroqProvider = require('../src/control-plane/providers/groqProvider');

async function run() {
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
