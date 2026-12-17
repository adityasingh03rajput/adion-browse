// Truthfulness regressions; run with the project's Node test environment.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const MultiAgentPool = require('../src/control-plane/multiAgentPool');

async function run() {
  const pool = new MultiAgentPool(null, null);
  const shopping = await pool.executeComparativeShopping('shoes', [{ name: 'Store', basePrice: 10 }]);
  assert.strictEqual(shopping.success, false);
  assert.ok(!shopping.bestOption && !shopping.comparisons);
  const research = await pool.executeDeepResearch('anything');
  assert.strictEqual(research.success, false);
  assert.ok(!research.keyPoints && !research.summary);

  const tab = { id: 1, url: 'https://example.test/', title: 'Example', view: null };
  const tabs = new Map([[tab.id, tab]]);
  const closed = [];
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.tabManager = { tabs, getActiveTab: () => tab, closeTab: id => closed.push(id) };
  runtime.setState = () => {};
  runtime.emit = () => {};
  runtime.actionHistory = [];
  runtime.getActivePageContext = async () => ({ isShared: false });
  let synthCalls = 0;
  runtime.model = { synthesizeAnswer: async () => { synthCalls++; return 'Observed content'; } };
  const absent = await runtime.executeIntent({ type: 'CLOSE_TAB', target: 'not found' });
  assert.strictEqual(absent.success, false);
  assert.strictEqual(absent.reason, 'TARGET_NOT_FOUND');
  assert.deepStrictEqual(closed, [], 'never close the active tab when a named target is absent');
  tabs.set(2, { id: 2, title: 'Example second', url: 'https://example.test/second' });
  const ambiguous = await runtime.executeIntent({ type: 'CLOSE_TAB', target: 'example', raw: 'close the example tab' });
  assert.strictEqual(ambiguous.reason, 'AMBIGUOUS_TARGET');
  assert.deepStrictEqual(closed, [], 'do not close multiple tabs for an ambiguous singular request');

  const comparison = await runtime.executeIntent({ type: 'COMPARE_PRICES', query: 'shoes' });
  assert.strictEqual(comparison.success, false);
  assert.ok(!comparison.results);
  const paused = await runtime.summarizeSharedPages('topic');
  assert.strictEqual(paused.success, false);
  assert.strictEqual(synthCalls, 0);

  runtime.getActivePageContext = async () => ({
    isShared: true, url: 'https://example.test/', title: 'Example', pageText: 'Observed content', headings: [],
    openTabs: [{ id: 2, url: 'https://other.test/', title: 'Other' }],
    backgroundTabs: [
      { id: 2, url: 'https://other.test/', title: 'Other', snippet: 'Another excerpt' },
      { id: 3, url: 'https://private.test/', title: 'Private', snippet: 'private' }
    ]
  });
  const summary = await runtime.summarizeSharedPages('topic');
  assert.strictEqual(summary.success, true);
  assert.strictEqual(summary.verified, false);
  assert.ok(summary.report.includes('https://example.test/'));
  assert.ok(summary.report.includes('https://other.test/'));
  assert.ok(!summary.report.includes('https://private.test/'));
  assert.strictEqual(synthCalls, 1);

  // Re-planning must occur after a pre-action completion flag, rather than
  // stopping after the first navigation of a multi-step request.
  const commands = [];
  const loopRuntime = new AgentRuntime({ tabs, getActiveTab: () => tab }, null, null, null, null, {
    getHistory: () => ({ interactions: [] }), recordInteraction: () => {}
  }, null);
  loopRuntime.jarvisSession = { conversationHistory: [], addTurn: () => {} };
  loopRuntime.skillManager = null;
  loopRuntime.taskModeEnabled = false;
  loopRuntime.getActivePageContext = async () => ({ isShared: true, url: tab.url, title: tab.title, openTabs: [] });
  loopRuntime.executeIntent = async intent => { commands.push(intent.type); return { success: true, verified: true }; };
  let planCalls = 0;
  loopRuntime.model = { planActions: async () => {
    planCalls++;
    if (planCalls === 1) return { actions: [{ type: 'NAVIGATE', params: { url: 'https://example.test/' } }], goalAccomplished: true };
    if (planCalls === 2) return { actions: [{ type: 'CLICK_SELECTOR', params: { target: 'first video' } }], goalAccomplished: true };
    return { actions: [], goalAccomplished: true, response: 'The video is open.' };
  } };
  await loopRuntime.processCommand('Open example.test and play the first video', 'text');
  assert.deepStrictEqual(commands, ['NAVIGATE', 'CLICK_SELECTOR']);
  assert.strictEqual(planCalls, 3);
  console.log('Ask Adion truthfulness tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
