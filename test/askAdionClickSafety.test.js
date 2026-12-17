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
  console.log('Ask Adion click safety tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
