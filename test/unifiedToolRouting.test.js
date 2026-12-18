'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { UnifiedToolRegistry } = require('../src/control-plane/toolRegistry');
const { resolveCapabilityRoute, ROUTES } = require('../src/control-plane/capabilityRouter');
const ModelClient = require('../src/control-plane/modelClient');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function main() {
  const registry = new UnifiedToolRegistry();

  // The capability router separates research, browser actions, local history,
  // and explicitly authorized computer-use requests.
  assert.strictEqual(resolveCapabilityRoute('What is the latest Mars mission update?', {
    source: 'jarvis-chat', anySearchEnabled: true
  }), ROUTES.RESEARCH);
  assert.strictEqual(resolveCapabilityRoute('open example.com', {
    source: 'jarvis-chat', anySearchEnabled: true
  }), ROUTES.BROWSER);
  assert.strictEqual(resolveCapabilityRoute('what does this page say about licensing?', {
    source: 'jarvis-chat', anySearchEnabled: true, pageContext: { pageText: 'x'.repeat(500), isShared: true }
  }), ROUTES.ASSISTANT);
  assert.strictEqual(resolveCapabilityRoute('What did I ask you earlier about project memory?', {
    source: 'jarvis-chat', anySearchEnabled: true
  }), ROUTES.MEMORY);
  assert.strictEqual(resolveCapabilityRoute('run this on my PC', {
    source: 'jarvis-chat', anySearchEnabled: true, isComputerUse: true
  }), ROUTES.COMPUTER);

  // Action schemas are shared with the model, while only executable tools are
  // exposed on the runtime route. Local computer and local-file paths stay out
  // of an ordinary Ask Jarvis request.
  assert.strictEqual(registry.validate('NAVIGATE', { url: 'https://example.com' }).valid, true);
  assert.strictEqual(registry.validate('TERMINAL_EXEC', { command: 'echo hello' }).valid, true);
  assert.strictEqual(registry.validate('TERMINAL_EXEC', {}).valid, false);

  const fakeTab = { id: 'tab_test', url: 'about:blank', title: 'Blank', view: null };
  const interactions = [];
  const sessionManager = {
    getHistory: () => ({ interactions }),
    recordInteraction: (entry) => { interactions.push(entry); },
    buildHistoryContext: () => 'Previous local conversation note.'
  };
  const chatDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-thread-routing-'));
  sessionManager.baseDataDir = chatDataDir;
  sessionManager.profileId = null;
  sessionManager.isDefaultProfile = true;
  const runtime = new AgentRuntime({
    getActiveTab: () => fakeTab,
    getAllTabs: () => [fakeTab]
  }, null, null, null, null, sessionManager, null);
  runtime.chatHistory.addTurn(runtime.chatHistory.getActiveConversationId(), 'Previous local question', 'Previous local conversation note.');
  runtime.taskModeEnabled = false;
  runtime.maxGoalIterations = 2;
  runtime.isAnySearchEnabled = () => false;
  let pageContextReads = 0;
  let searchCount = 0;
  runtime.getActivePageContext = async () => {
    pageContextReads++;
    return { url: fakeTab.url, title: fakeTab.title, pageText: '', buttons: [], scene: [], headings: [] };
  };
  runtime.anySearchClient = { async search() { searchCount++; return ''; } };

  const nativeDefinitions = runtime.getNativeToolDefinitions();
  const ordinaryToolNames = new Set(nativeDefinitions.map((tool) => tool.function.name));
  assert.ok(ordinaryToolNames.has('NAVIGATE'));
  assert.ok(!ordinaryToolNames.has('TERMINAL_EXEC'));
  assert.ok(!ordinaryToolNames.has('UPLOAD_FILE'));
  assert.ok(!ordinaryToolNames.has('ATTACH_FILE'));
  assert.ok(!ordinaryToolNames.has('FORGE_BUILD_TOOL'));
  assert.ok(runtime.getNativeToolDefinitions({ allowLocalComputer: true })
    .some((tool) => tool.function.name === 'TERMINAL_EXEC'));

  const routes = [];
  runtime.on('capability-route', (route) => routes.push(route));
  const planCalls = [];
  runtime.model = {
    toolRegistry: registry,
    async planActions(_prompt, _context, _history, options = {}) {
      planCalls.push(options);
      const call = { id: 'call_nav_test', type: 'function', function: { name: 'NAVIGATE', arguments: '{"url":"https://example.com"}' } };
      return {
        thought: 'Open the requested site.',
        assistantMessage: { role: 'assistant', content: null, tool_calls: [call] },
        actions: [{ id: call.id, toolCallId: call.id, type: 'NAVIGATE', params: { url: 'https://example.com' } }],
        goalAccomplished: true
      };
    }
  };
  const dispatched = [];
  runtime.executeIntent = async (intent) => {
    dispatched.push(intent.type);
    return { success: true, url: intent.url };
  };

  await runtime.processCommand('open example.com', 'jarvis-chat');
  assert.deepStrictEqual(dispatched, ['NAVIGATE']);
  assert.strictEqual(planCalls.length, 1);
  assert.strictEqual(planCalls[0].nativeTools, true);
  assert.ok(planCalls[0].tools.some((tool) => tool.function.name === 'NAVIGATE'));
  assert.ok(!planCalls[0].tools.some((tool) => tool.function.name === 'TERMINAL_EXEC'));
  assert.strictEqual(routes[0].route, ROUTES.BROWSER);
  assert.strictEqual(searchCount, 0, 'Browser actions never enter the AnySearch route.');

  // Explicit history questions are answered locally before active-page capture
  // or model/web-search calls.
  const readsBeforeMemory = pageContextReads;
  const plansBeforeMemory = planCalls.length;
  await runtime.processCommand('What did I ask you earlier about project memory?', 'jarvis-chat');
  assert.strictEqual(routes[routes.length - 1].route, ROUTES.MEMORY);
  assert.strictEqual(pageContextReads, readsBeforeMemory);
  assert.strictEqual(planCalls.length, plansBeforeMemory);
  assert.strictEqual(searchCount, 0);
  assert.ok(interactions[interactions.length - 1].feedback.includes('Previous local conversation note.'));

  // OpenAI-compatible provider payloads receive registered function schemas and
  // preserve assistant/tool message pairing across model turns.
  const model = new ModelClient();
  const groq = model.registry.getProvider('groq');
  groq.setApiKey('test-key');
  model.registry.setActiveProvider('groq');
  let capturedBody;
  groq.fetchFn = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      async json() {
        return { choices: [{ message: { content: null, tool_calls: [
          { id: 'call_provider_1', type: 'function', function: { name: 'NAVIGATE', arguments: '{"url":"https://example.com"}' } },
          { id: 'call_provider_bad', type: 'function', function: { name: 'CLICK_SELECTOR', arguments: '{bad' } }
        ] } }] };
      }
    };
  };
  const plan = await model.planActions('open example.com', {}, [], {
    nativeTools: true,
    toolMessages: [
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_previous', type: 'function', function: { name: 'SCROLL', arguments: '{"direction":"down"}' } }] },
      { role: 'tool', tool_call_id: 'call_previous', name: 'SCROLL', content: '{"status":"SUCCESS"}' }
    ]
  });
  assert.ok(capturedBody.tools.length > 0);
  assert.strictEqual(capturedBody.response_format, undefined);
  assert.deepStrictEqual(capturedBody.messages.slice(-2).map((message) => message.role), ['assistant', 'tool']);
  assert.strictEqual(plan.actions[0].toolCallId, 'call_provider_1');
  assert.strictEqual(plan.actions[1].parseError, true);
  assert.strictEqual(plan.assistantMessage.tool_calls.length, 2);

  if (runtime.skillManager?.destroy) runtime.skillManager.destroy();
  runtime.flushSessionState();
  runtime.jarvisSession?.destroy?.();
  fs.rmSync(chatDataDir, { recursive: true, force: true });
  console.log('Unified tool routing, Ask Jarvis scoping, local history recall, and native provider contract passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
