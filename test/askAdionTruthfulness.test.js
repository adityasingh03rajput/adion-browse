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

  const exceptAmbiguous = await runtime.executeIntent({ type: 'CLOSE_TAB', except: 'example', raw: 'close all tabs except example' });
  assert.strictEqual(exceptAmbiguous.success, false);
  assert.ok(exceptAmbiguous.reason.includes('More than one tab'));
  assert.deepStrictEqual(closed, [], 'ambiguous keep target must not close any tab');

  const unsupportedBulk = await runtime.executeIntent({ type: 'CLOSE_TAB', except: 'second', raw: 'show me the tabs' });
  assert.strictEqual(unsupportedBulk.success, false);
  assert.deepStrictEqual(closed, [], 'bulk closing must be explicitly requested');
  const stopped = new AbortController(); stopped.abort();
  runtime.commandAbortController = stopped;
  const cancelled = await runtime.executeIntent({ type: 'CLOSE_TAB', target: 'second', raw: 'close the second tab' });
  assert.strictEqual(cancelled.success, false);
  assert.deepStrictEqual(closed, [], 'a cancelled automation must not dispatch');
  runtime.commandAbortController = null;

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

  // A same-domain landing at a different path must not prove the intended page loaded.
  const navTab = { id: 3, view: { webContents: { getURL: () => 'https://example.test/login' } } };
  const nav = Object.create(AgentRuntime.prototype);
  nav.tabManager = { getActiveTab: () => navTab, navigateActiveTab: async () => ({ success: true, url: 'https://example.test/account' }) };
  nav.setState = () => {}; nav.emit = () => {}; nav.actionHistory = [];
  const redirected = await nav.executeIntent({ type: 'NAVIGATE', url: 'https://example.test/account' });
  assert.strictEqual(redirected.verified, false);
  assert.strictEqual(redirected.redirected, true);

  // Scroll verification must use the original scroll offset, not DOM node count.
  let y = 100;
  const scrollContents = { getURL: () => 'https://example.test/', isDestroyed: () => false, executeJavaScript: async () => y };
  const scrollTab = { id: 4, view: { webContents: scrollContents } };
  const scroller = Object.create(AgentRuntime.prototype);
  scroller.tabManager = { getActiveTab: () => scrollTab };
  scroller.cdp = { attach: async () => {}, dispatchScroll: async () => { y = 250; } };
  scroller.setState = () => {}; scroller.emit = () => {}; scroller.actionHistory = [];
  scroller.captureInteractionState = async () => ({ dom: { scrollY: 100, nodes: 250 } });
  const scrolled = await scroller.executeIntent({ type: 'SCROLL', direction: 'down', amount: 150 });
  assert.strictEqual(scrolled.success, true);
  assert.strictEqual(scrolled.verified, true);
  assert.notStrictEqual(scroller.fingerprintAction({ type: 'CLICK_COORDINATE' }, { x: 1, y: 2 }), scroller.fingerprintAction({ type: 'CLICK_COORDINATE' }, { x: 3, y: 4 }));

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
