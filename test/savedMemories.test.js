'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const store = require('../src/main/store');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const ModelClient = require('../src/control-plane/modelClient');
const {
  MAX_PROMPT_MEMORY_CHARS,
  normalizeSavedMemoriesForPrompt,
  formatSavedMemorySection
} = require('../src/shared/savedMemories');

async function runTests() {
  console.log('--- Running Saved Memory Privacy, Persistence & Ask Jarvis Tests ---');
  const originalCwd = process.cwd();
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-saved-memory-test-'));
  const storePaths = {
    userDataPath: store.userDataPath,
    filePath: store.filePath,
    tempFilePath: store.tempFilePath
  };
  let runtime;

  try {
    // Store defaults, validation, durable CRUD, and load-time sanitation.
    store.initialized = false;
    store.data = store.getDefaults();
    store.userDataPath = path.join(tempRoot, 'profile-data');
    store.filePath = path.join(store.userDataPath, 'adion-profile.json');
    store.tempFilePath = path.join(store.userDataPath, 'adion-profile.tmp');
    store.init();
    assert.strictEqual(store.getSetting('useSavedMemories'), false, 'Saved memory use must be opt-in');
    assert.deepStrictEqual(store.listMemories(), []);

    const added = store.saveMemory({ type: 'preference', text: '  I prefer concise\n answers\t and metric units.  ' });
    assert.strictEqual(added.type, 'preference');
    assert.strictEqual(added.text, 'I prefer concise answers and metric units.');
    assert.match(added.id, /^[A-Za-z0-9_-]{1,80}$/);
    assert.ok(fs.existsSync(store.filePath), 'Saving a memory must persist immediately');

    const exposed = store.listMemories();
    exposed[0].text = 'renderer mutation';
    assert.strictEqual(store.listMemories()[0].text, added.text, 'List results must be copies');

    const updated = store.saveMemory({ id: added.id, type: 'fact', text: 'I live in Narsimhapur.' });
    assert.strictEqual(updated.id, added.id);
    assert.strictEqual(updated.type, 'fact');
    assert.strictEqual(updated.createdAt, added.createdAt);
    assert.ok(updated.updatedAt >= added.updatedAt);

    store.initialized = false;
    store.init();
    assert.strictEqual(store.listMemories()[0].text, 'I live in Narsimhapur.', 'Saved memories must survive reload');

    assert.throws(() => store.saveMemory({ text: 'x' }), /Enter a preference or fact/);
    assert.throws(() => store.saveMemory({ text: 'x'.repeat(601) }), /600 characters/);
    assert.throws(() => store.saveMemory({ text: 'My password is hunter2' }), /Do not save passwords/);
    assert.throws(() => store.saveMemory({ text: 'Token: sk-123456789012345678901234567890' }), /Do not save passwords/);
    assert.throws(() => store.saveMemory({ text: 'Bearer abcdefghijklmnopqrstuvwxyz123456' }), /Do not save passwords/);
    assert.throws(() => store.saveMemory(null), /Enter a preference or fact/);

    for (let i = 0; i < 99; i++) store.saveMemory({ text: `Saved note ${i}` });
    assert.strictEqual(store.listMemories().length, 100);
    assert.throws(() => store.saveMemory({ text: 'One too many' }), /up to 100/);
    assert.strictEqual(store.deleteMemory('not-a-memory'), false);
    assert.strictEqual(store.deleteMemory(added.id), true);
    assert.strictEqual(store.listMemories().length, 99);

    const sanitized = store.mergeWithDefaults(store.getDefaults(), {
      memories: [
        { id: 'valid_1', type: 'preference', text: '  Prefer dark mode  ', createdAt: 100, updatedAt: 200 },
        { id: 'bad id', type: 'fact', text: 'Not valid id' },
        { id: 'secret_1', type: 'fact', text: 'My API key is xyz123' },
        { id: 'dup', type: 'fact', text: 'Keep first duplicate' },
        { id: 'dup', type: 'fact', text: 'Drop second duplicate' },
        { id: 'long_1', type: 'fact', text: 'z'.repeat(601) }
      ]
    });
    assert.deepStrictEqual(sanitized.memories.map((item) => item.id), ['valid_1', 'dup']);
    assert.strictEqual(sanitized.memories[0].text, 'Prefer dark mode');
    assert.strictEqual(sanitized.memories[1].type, 'fact');
    assert.strictEqual(store.clearMemories(), 99);
    assert.deepStrictEqual(store.listMemories(), []);

    // Prompt formatting is bounded, safe as JSON data, and omits sensitive entries.
    const manyMemories = Array.from({ length: 30 }, (_, index) => ({
      type: index % 2 ? 'preference' : 'fact',
      text: `Saved memory ${index} ` + 'x'.repeat(580)
    }));
    const promptMemories = normalizeSavedMemoriesForPrompt(manyMemories);
    assert.ok(promptMemories.length <= 20);
    assert.ok(promptMemories.reduce((sum, item) => sum + item.text.length, 0) <= MAX_PROMPT_MEMORY_CHARS);
    assert.ok(promptMemories.some((item) => item.text.startsWith('Saved memory 10')));
    const section = formatSavedMemorySection([
      { type: 'preference', text: 'Use metric units.' },
      { type: 'fact', text: 'My password is secret' }
    ]);
    assert.ok(section.includes('USER-SAVED MEMORY'));
    assert.ok(section.includes('Use metric units.'));
    assert.ok(!section.includes('My password is secret'));
    assert.deepStrictEqual(normalizeSavedMemoriesForPrompt([{ type: 'fact', text: 'OTP 123456' }]), []);
    console.log('✓ Store CRUD, persistence, bounds, and secret filtering verified');

    // The ModelClient includes saved memory in both planning and conversational synthesis only when supplied.
    const model = new ModelClient();
    const plannerPrompts = [];
    model.requireActiveProvider = () => ({
      name: 'test-provider', displayName: 'Test Provider', model: 'test-model',
      async plan(prompt) {
        plannerPrompts.push(prompt);
        return { thought: 'Answering from context.', response: 'I will use metric units.', actions: [], goalAccomplished: true };
      }
    });
    await model.planActions('How should you report temperatures?', {}, [], {
      savedMemories: [{ id: 'pref', type: 'preference', text: 'Use metric units.' }]
    });
    await model.planActions('How should you report temperatures?', {}, [], {});
    assert.ok(plannerPrompts[0].includes('Use metric units.'));
    assert.ok(!plannerPrompts[1].includes('USER-SAVED MEMORY'));

    let synthesizedPrompt = '';
    model.chat = async (prompt) => { synthesizedPrompt = prompt; return 'I will use metric units.'; };
    await model.synthesizeAnswer('How should you report temperatures?', {}, [], {
      savedMemories: [{ type: 'preference', text: 'Use metric units.' }]
    });
    assert.ok(synthesizedPrompt.includes('Use metric units.'));
    console.log('✓ Model planning and answer synthesis include only supplied memory context');

    // AgentRuntime gates memory strictly to Ask Jarvis chat + explicit opt-in.
    process.chdir(tempRoot);
    const fakeTab = { id: 'tab_memory', url: 'adion://newtab', title: 'New Tab', view: null };
    runtime = new AgentRuntime({ getActiveTab: () => fakeTab, getAllTabs: () => [fakeTab] }, null, null, null, null, null, null);
    runtime.getActivePageContext = async () => ({ url: fakeTab.url, title: fakeTab.title, buttons: [], scene: [], headings: [] });
    runtime.computePageStateHash = async () => 'memory-test-hash';
    runtime.jarvisSession = { conversationHistory: [], recentEntities: null, addTurn() {} };
    runtime.sessionManager = {
      getHistory: () => ({ interactions: [] }),
      recordInteraction() {},
      buildHistoryContext: () => ''
    };
    runtime.isSavedMemoryEnabled = () => true;
    runtime.savedMemoryProvider = () => [{ id: 'pref', type: 'preference', text: 'Use metric units.' }];
    const runtimeOptions = [];
    runtime.model = {
      toolRegistry: runtime.toolRegistry,
      async planActions(_prompt, _context, _history, options = {}) {
        runtimeOptions.push(options);
        return { thought: 'Ready.', response: 'I can help.', actions: [], goalAccomplished: true };
      }
    };

    await runtime.processCommand('Help me plan dinner.', 'jarvis-chat');
    assert.deepStrictEqual(runtimeOptions[0].savedMemories, [{ type: 'preference', text: 'Use metric units.' }]);
    await runtime.processCommand('Help me plan dinner.', 'text');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(runtimeOptions[1], 'savedMemories'), false);
    runtime.isSavedMemoryEnabled = () => false;
    await runtime.processCommand('Help me plan dinner.', 'jarvis-chat');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(runtimeOptions[2], 'savedMemories'), false);
    assert.ok(!runtime.jarvisSession.pageContext, 'Saved memories must not be copied into persisted session context');

    if (runtime.skillManager && typeof runtime.skillManager.destroy === 'function') runtime.skillManager.destroy();
    runtime = null;
    console.log('✓ AgentRuntime keeps saved context opt-in and exclusive to Ask Jarvis chat');
    console.log('--- All Saved Memory Tests Passed ---');
  } finally {
    if (runtime && runtime.skillManager && typeof runtime.skillManager.destroy === 'function') {
      runtime.skillManager.destroy();
    }
    if (store.saveTimeout) clearTimeout(store.saveTimeout);
    store.initialized = false;
    store.data = store.getDefaults();
    store.userDataPath = storePaths.userDataPath;
    store.filePath = storePaths.filePath;
    store.tempFilePath = storePaths.tempFilePath;
    process.chdir(originalCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

runTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
