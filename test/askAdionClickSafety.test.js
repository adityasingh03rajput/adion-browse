// Click-safety regressions. Run in the project's Node environment when permitted.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');

function fixture({ labels = ['Open'], changed = true, before = { state: 1 }, throwsOnDown = false } = {}) {
  let inspections = 0;
  const events = [];
  let cdpClicks = 0;
  const contents = {
    getURL: () => 'https://example.test/',
    executeJavaScript: async script => {
      if (script.includes('window.innerWidth')) return { w: 1000, h: 800 };
      const label = labels[Math.min(inspections++, labels.length - 1)];
      return { label, tag: 'BUTTON', type: '', id: 'target', role: '', href: '', disabled: false };
    },
    sendInputEvent: event => {
      events.push(event);
      if (throwsOnDown && event.type === 'mouseDown') throw new Error('uncertain dispatch');
    }
  };
  const tab = { id: 1, url: 'https://example.test/', view: { webContents: contents } };
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.tabManager = { getActiveTab: () => tab };
  runtime.cdp = { isAttached: true, attach: async () => {}, dispatchClick: async () => { cdpClicks++; } };
  runtime.setState = () => {};
  runtime.emit = () => {};
  runtime.actionHistory = [];
  runtime.captureInteractionState = async () => before;
  runtime.waitForPageChange = async () => changed;
  return { runtime, tab, events, cdpClicks: () => cdpClicks, inspections: () => inspections };
}

async function run() {
  let f = fixture();
  let result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' } });
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false, 'page changes do not prove the requested outcome');
  assert.deepStrictEqual(f.events.map(e => e.type), ['mouseMove', 'mouseDown', 'mouseUp']);
  assert.strictEqual(f.cdpClicks(), 0, 'a single action must never trigger a second CDP click');

  f = fixture({ changed: false });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' } });
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(result.dispatched, true);
  assert.ok(result.message.includes('before retrying'));
  assert.strictEqual(f.events.filter(e => e.type === 'mouseDown').length, 1);

  f = fixture({ before: null });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' } });
  assert.strictEqual(result.verified, false, 'missing observation must not imply success');

  f = fixture({ labels: ['Open', 'Delete'] });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' } });
  assert.strictEqual(result.success, false);
  assert.strictEqual(f.events.length, 0, 'changed target must not be clicked');

  f = fixture({ labels: ['Delete'] });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { intent: { raw: 'delete this' } });
  assert.strictEqual(result.success, false);
  assert.strictEqual(f.events.length, 0, 'risky resolved controls require approval');
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Delete', intent: { raw: 'delete this' }, checkpointApproved: true });
  assert.strictEqual(result.success, true);
  assert.strictEqual(f.events.filter(e => e.type === 'mouseDown').length, 1);

  f = fixture({ labels: ['Delete'] });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' }, checkpointApproved: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(f.events.length, 0, 'approval for one target must not authorize a different target');

  f = fixture({ throwsOnDown: true });
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' } });
  assert.strictEqual(result.dispatched, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(f.events.filter(e => e.type === 'mouseDown').length, 1);
  assert.strictEqual(f.cdpClicks(), 0);

  f = fixture();
  const cancelled = new AbortController(); cancelled.abort();
  result = await f.runtime.dispatchGroundedClick(f.tab, 10, 20, { query: 'Open', intent: { raw: 'open this' }, signal: cancelled.signal });
  assert.strictEqual(result.success, false);
  assert.strictEqual(f.events.length, 0);

  f = fixture();
  result = await f.runtime.executeIntent({ type: 'CLICK_COORDINATE', x: 20, y: 30, raw: 'click there', checkpointApproved: true });
  assert.strictEqual(result.success, false, 'model-supplied flags are not checkpoint approval');
  assert.strictEqual(f.events.length, 0);

  f = fixture();
  let fallbacks = 0;
  f.runtime.groundClickAX = async () => ({ success: true, verified: false, dispatched: true, message: 'Uncertain click' });
  f.runtime.autonomousInspectAndClick = async () => { fallbacks++; return { success: true }; };
  f.runtime.attemptVisionClick = async () => { fallbacks++; return { success: true }; };
  result = await f.runtime.executeIntent({ type: 'CLICK_SELECTOR', target: 'Open', raw: 'open this' });
  assert.strictEqual(result.verified, false);
  assert.strictEqual(fallbacks, 0, 'never retry a click whose effect is uncertain');
  // Visual fallback must observe only an explicitly shared active tab and
  // ask the selected model, then still pass through the single click guard.
  f = fixture();
  f.tab.view.webContents.executeJavaScript = async script => script.includes('window.innerWidth')
    ? { width: 1000, height: 800 }
    : { label: 'Open', tag: 'BUTTON', type: '', id: 'target', role: '', href: '', disabled: false };
  f.runtime.cdp.captureScreenshot = async () => 'viewport-png';
  let modelCalls = 0;
  f.runtime.model = { describeViewport: async () => { modelCalls++; return JSON.stringify({ found: true, label: 'Open', x: 10, y: 20, confidence: 0.9 }); } };
  f.runtime.isPageShared = false;
  result = await f.runtime.attemptVisionClick('Open', false, { intent: { raw: 'open this' } });
  assert.strictEqual(result.success, false);
  assert.strictEqual(modelCalls, 0);
  f.runtime.isPageShared = true;
  result = await f.runtime.attemptVisionClick('Open', false, { intent: { raw: 'open this' } });
  assert.strictEqual(result.dispatched, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(modelCalls, 1);
  assert.strictEqual(f.events.filter(e => e.type === 'mouseDown').length, 1);
  assert.strictEqual(f.cdpClicks(), 0);

  f = fixture();
  result = await f.runtime.executeIntent({ type: 'PLAY_VIDEO_FROM_THUMBNAIL', query: 'A specific video' });
  assert.strictEqual(result.success, false, 'video playback must not silently navigate or select an unrelated result');
  assert.strictEqual(f.events.length, 0);
  console.log('Ask Adion click safety tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
