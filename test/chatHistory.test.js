'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ChatHistoryStore = require('../src/control-plane/chatHistoryStore');
const SessionManager = require('../src/control-plane/sessionManager');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function runTests() {
  console.log('--- Running Persistent, Isolated Chat History Tests ---');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-chat-history-'));
  let runtime = null;

  try {
    const migrated = new ChatHistoryStore({
      dataDir: path.join(dataDir, 'legacy'),
      legacyTurns: [{
        id: 'legacy_turn_1',
        timestamp: '2026-11-01T12:00:00.000Z',
        user: 'Continue my previous project chat',
        assistant: 'We were reviewing the project plan.',
        status: 'success',
        pageContext: { url: 'https://example.test', title: 'Example', pageText: 'Do not persist this page text.' }
      }]
    });
    const migratedChat = migrated.getConversation();
    assert.strictEqual(migratedChat.turns.length, 1, 'Existing single-session chat should migrate into a thread');
    assert.match(migratedChat.title, /Continue my previous project chat/);
    assert.strictEqual(JSON.stringify(migratedChat).includes('Do not persist this page text.'), false);

    const runtimeDataDir = path.join(dataDir, 'runtime');
    const sessionManager = new SessionManager(runtimeDataDir);
    runtime = new AgentRuntime({ getActiveTab: () => null, getAllTabs: () => [] }, null, null, null, null, sessionManager, null);
    runtime.isPageShared = false;
    const observedHistories = [];
    const synthesizedHistories = [];
    runtime.getActivePageContext = async () => ({});
    runtime.model = {
      toolRegistry: runtime.toolRegistry,
      async planActions(_prompt, _pageContext, history) {
        observedHistories.push(history.map((turn) => ({ ...turn })));
        return { thought: 'Answering from this chat only.', actions: [], response: 'Saved reply.' };
      },
      async synthesizeAnswer(_query, _pageContext, history) {
        synthesizedHistories.push(history.map((turn) => ({ ...turn })));
        return 'Isolated synthesis reply.';
      }
    };

    const firstChatId = runtime.chatHistory.getActiveConversationId();
    await runtime.processCommand('Alpha thread: discuss a private project', 'jarvis-chat', { conversationId: firstChatId });
    const secondChat = runtime.chatHistory.createConversation();
    await runtime.processCommand('Beta thread: start a different topic', 'jarvis-chat', { conversationId: secondChat.id });
    await runtime.processCommand('Continue the beta topic', 'jarvis-chat', { conversationId: secondChat.id });

    assert.deepStrictEqual(observedHistories[0], [], 'A new thread starts with no inherited context');
    assert.deepStrictEqual(observedHistories[1], [], 'A second thread must not receive the first thread history');
    assert.ok(observedHistories[2].some((turn) => turn.user.includes('Beta thread')));
    assert.ok(!JSON.stringify(observedHistories[2]).includes('Alpha thread'));

    await runtime.executeIntent({ type: 'PAGE_ANALYSIS_OR_QA', query: 'Continue this answer' }, { conversationId: secondChat.id });
    assert.ok(synthesizedHistories[0].some((turn) => turn.user.includes('Beta thread')));
    assert.ok(!JSON.stringify(synthesizedHistories[0]).includes('Alpha thread'), 'Answer synthesis must stay within the selected chat thread');

    const firstChat = runtime.chatHistory.getConversation(firstChatId);
    const betaChat = runtime.chatHistory.getConversation(secondChat.id);
    assert.strictEqual(firstChat.turns.length, 1);
    assert.strictEqual(betaChat.turns.length, 2);
    assert.notStrictEqual(firstChat.title, betaChat.title);

    runtime.chatHistory.selectConversation(firstChatId);
    runtime.chatHistory.flushToFile({ immediate: true });
    runtime.flushSessionState();
    const restored = new ChatHistoryStore(runtimeDataDir);
    assert.strictEqual(restored.getActiveConversationId(), firstChatId, 'The selected chat should remain active after restart');
    assert.strictEqual(restored.getConversation(firstChatId).turns[0].assistant, 'Saved reply.');
    assert.strictEqual(restored.getConversation(secondChat.id).turns.length, 2);
    assert.ok(!restored.buildHistoryContext(firstChatId, 'private project').includes('Beta thread'));

    const deleteResult = restored.deleteConversation(firstChatId);
    assert.strictEqual(deleteResult.success, true);
    assert.notStrictEqual(restored.getActiveConversationId(), firstChatId);
    assert.strictEqual(restored.getConversation(firstChatId), null);
    console.log('✓ Local persistence, legacy migration, thread switching, model-context isolation, and deletion verified');
  } finally {
    try { runtime?.skillManager?.destroy?.(); } catch (_) {}
    try { runtime?.flushSessionState?.(); } catch (_) {}
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
