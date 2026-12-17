const assert = require('assert');

const GroqProvider = require('../src/control-plane/providers/groqProvider');
const MercuryProvider = require('../src/control-plane/providers/mercuryProvider');
const ModelClient = require('../src/control-plane/modelClient');

async function runTests() {
  console.log('--- Running Phase 2 Provider Contract Tests ---');

  // 1. MercuryProvider: successful response + URL normalization
  const mercury = new MercuryProvider({ apiKey: 'test-key', apiUrl: 'https://api.inceptionlabs.ai/v1' });
  let seenUrl = '';
  mercury.fetchFn = async (url) => {
    seenUrl = url;
    return {
      ok: true,
      async json() {
        return {
          choices: [{
            finish_reason: 'stop',
            message: { content: JSON.stringify({ thought: 'ok', actions: [{ type: 'NAVIGATE', params: { url: 'https://example.com' } }] }) }
          }]
        };
      }
    };
  };
  const mRes = await mercury.plan('go to example.com', 'sys');
  assert.strictEqual(seenUrl, 'https://api.inceptionlabs.ai/v1/chat/completions');
  assert.strictEqual(mRes.actions[0].type, 'NAVIGATE');
  console.log('✓ Test 1: MercuryProvider normalizes URL and parses valid plan');

  // 2. MercuryProvider: truncated output (finish_reason=length) retries at 8192
  let mercuryCalls = 0;
  mercury.fetchFn = async () => {
    mercuryCalls += 1;
    return {
      ok: true,
      async json() {
        if (mercuryCalls === 1) {
          return { choices: [{ finish_reason: 'length', message: { content: '{"thought":"trunc' } }] };
        }
        return { choices: [{ finish_reason: 'stop', message: { content: '{"thought":"done","actions":[]}' } }] };
      }
    };
  };
  const mRetry = await mercury.plan('test', 'sys');
  assert.strictEqual(mercuryCalls, 2);
  assert.strictEqual(mRetry.thought, 'done');
  console.log('✓ Test 2: MercuryProvider retries truncated response at 8192 tokens');

  // 3. MercuryProvider: native tool_calls extraction
  mercury.fetchFn = async () => ({
    ok: true,
    async json() {
      return {
        choices: [{
          finish_reason: 'tool_calls',
          message: {
            content: 'Navigating',
            tool_calls: [{ function: { name: 'NAVIGATE', arguments: '{"url":"https://adion.test"}' } }]
          }
        }]
      };
    }
  });
  const mTool = await mercury.plan('open adion', 'sys', { tools: [{ type: 'function', function: { name: 'NAVIGATE' } }] });
  assert.strictEqual(mTool.actions[0].type, 'NAVIGATE');
  assert.strictEqual(mTool.actions[0].params.url, 'https://adion.test');
  console.log('✓ Test 3: Native tool_calls extracted cleanly');

  // 4. GroqProvider: 429 rate-limit failover across candidates
  const groq = new GroqProvider({ apiKey: 'test-groq' });
  let groqAttempts = 0;
  groq.fetchFn = async () => {
    groqAttempts += 1;
    if (groqAttempts === 1) {
      return { ok: false, status: 429, headers: { get: () => '0.1' }, async text() { return 'rate limited'; } };
    }
    return {
      ok: true,
      async json() {
        return { choices: [{ message: { content: '{"thought":"ok","actions":[{"type":"SCROLL","params":{"direction":"down"}}]}' } }] };
      }
    };
  };
  const gRes = await groq.plan('scroll down', 'sys');
  assert.strictEqual(groqAttempts, 2);
  assert.strictEqual(gRes.actions[0].type, 'SCROLL');
  console.log('✓ Test 4: GroqProvider fails over on 429 rate limit');

  // 5. Request cancellation via caller AbortSignal
  const abortController = new AbortController();
  mercury.fetchFn = async (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('aborted')));
  });
  setTimeout(() => abortController.abort(new Error('cancelled by user')), 30);
  await assert.rejects(
    () => mercury.plan('wait', 'sys', { signal: abortController.signal }),
    /cancelled by user/
  );
  console.log('✓ Test 5: Request cancellation via AbortSignal works');

  // 6. Timeout handling via AbortController
  mercury.fetchFn = async (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason || new Error('timed out')));
  });
  await assert.rejects(
    () => mercury.plan('slow', 'sys', { timeoutMs: 40 }),
    /timed out/
  );
  console.log('✓ Test 6: Timeout handling aborts cleanly');

  // 7. ModelClient delegates queryGroq/queryMercury through ProviderRegistry
  const mc = new ModelClient();
  const regGroq = mc.registry.getProvider('groq');
  regGroq.setApiKey('mock-key');
  regGroq.fetchFn = async () => ({
    ok: true,
    async json() {
      return { choices: [{ message: { content: '{"thought":"via registry","actions":[]}' } }] };
    }
  });
  const mcRes = await mc.queryGroq('hello', [], { raw: true });
  assert.strictEqual(mcRes.thought, 'via registry');
  console.log('✓ Test 7: ModelClient delegates queryGroq through ProviderRegistry');

  // 8. Native multi-turn tool calling preserves toolCallId, assistantMessage, and role:'tool' ordering
  let capturedMessages = null;
  let capturedTools = null;
  regGroq.fetchFn = async (_url, init) => {
    const body = JSON.parse(init.body);
    capturedMessages = body.messages;
    capturedTools = body.tools;
    return {
      ok: true,
      async json() {
        return {
          choices: [{
            message: {
              content: null,
              tool_calls: [
                { id: 'call_abc_1', type: 'function', function: { name: 'NAVIGATE', arguments: '{"url":"https://example.com"}' } },
                { id: 'call_bad_2', type: 'function', function: { name: 'CLICK_ELEMENT', arguments: '{not-valid-json' } }
              ]
            }
          }]
        };
      }
    };
  };
  mc.registry.setActiveProvider('groq');
  const toolPlan = await mc.planActions('open example.com', {}, [], {
    nativeTools: true,
    toolMessages: [
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_prev_0', type: 'function', function: { name: 'SCROLL', arguments: '{"direction":"down"}' } }] },
      { role: 'tool', tool_call_id: 'call_prev_0', name: 'SCROLL', content: '{"status":"SUCCESS"}' }
    ]
  });
  assert.ok(Array.isArray(capturedTools) && capturedTools.length > 0, 'Expected native OpenAI tools array');
  assert.strictEqual(capturedMessages[capturedMessages.length - 3].role, 'user');
  assert.strictEqual(capturedMessages[capturedMessages.length - 2].role, 'assistant');
  assert.strictEqual(capturedMessages[capturedMessages.length - 1].role, 'tool');
  assert.strictEqual(capturedMessages[capturedMessages.length - 1].tool_call_id, 'call_prev_0');
  assert.strictEqual(toolPlan.actions[0].toolCallId, 'call_abc_1');
  assert.strictEqual(toolPlan.actions[1].toolCallId, 'call_bad_2');
  assert.strictEqual(toolPlan.actions[1].parseError, true);
  assert.strictEqual(toolPlan.assistantMessage.tool_calls.length, 2);
  console.log('✓ Test 8: Native multi-turn tool calling preserves toolCallId and role:tool ordering');

  console.log('--- All Phase 2 Provider Contract Tests Passed Successfully! ---');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
