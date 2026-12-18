'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const { parsePlanResponse } = require('../src/control-plane/actionPlan');

function createRuntime(overrides = {}) {
  const runtime = Object.create(AgentRuntime.prototype);
  EventEmitter.call(runtime);
  Object.assign(runtime, {
    actionHistory: [],
    continuousVoice: false,
    setState() {},
    ...overrides
  });
  return runtime;
}

async function runTests() {
  console.log('--- Running Click Dispatch Safety Tests ---');

  // A successful webContents path must not also dispatch the same click via CDP.
  const inputEvents = [];
  let cdpDispatches = 0;
  const runtime = createRuntime({
    cdp: {
      isAttached: true,
      async dispatchClick() { cdpDispatches++; }
    }
  });
  const tab = {
    view: {
      webContents: {
        sendInputEvent(event) { inputEvents.push(event.type); }
      }
    }
  };
  const dispatched = await runtime.dispatchBrowserClickOnce(tab, 24, 36);
  assert.deepStrictEqual(inputEvents, ['mouseMove', 'mouseDown', 'mouseUp']);
  assert.strictEqual(cdpDispatches, 0, 'Do not fan a successful click out to a second input mechanism');
  assert.strictEqual(dispatched.actionDispatched, true);
  assert.strictEqual(dispatched.method, 'webContents.sendInputEvent');

  // Once mouse-down may have reached the page, an exception is uncertain. Never
  // retry via CDP, which could double-submit a form or repeat another side effect.
  let retryDispatches = 0;
  const uncertainRuntime = createRuntime({
    cdp: {
      isAttached: true,
      async dispatchClick() { retryDispatches++; }
    }
  });
  const uncertain = await uncertainRuntime.dispatchBrowserClickOnce({
    view: {
      webContents: {
        sendInputEvent(event) {
          if (event.type === 'mouseDown') throw new Error('renderer detached during click');
        }
      }
    }
  }, 10, 20);
  assert.strictEqual(uncertain.actionDispatched, true);
  assert.strictEqual(uncertain.success, false);
  assert.strictEqual(uncertain.reason, 'CLICK_DISPATCH_UNCERTAIN');
  assert.strictEqual(retryDispatches, 0, 'Do not retry a click after mouse-down may have been dispatched');

  // CDP is a fallback only when webContents cannot begin a click at all.
  let fallbackDispatches = 0;
  const fallbackRuntime = createRuntime({
    cdp: {
      isAttached: true,
      async dispatchClick(x, y) { fallbackDispatches++; assert.deepStrictEqual([x, y], [7, 9]); }
    }
  });
  const fallback = await fallbackRuntime.dispatchBrowserClickOnce({ view: { webContents: {} } }, 7, 9);
  assert.strictEqual(fallback.success, true);
  assert.strictEqual(fallback.method, 'cdp');
  assert.strictEqual(fallbackDispatches, 1);

  // Missing or unchanged evidence is explicitly UNVERIFIED, never success.
  const unverifiable = await runtime.verifyBrowserClick(null, {
    success: true,
    actionDispatched: true
  });
  assert.strictEqual(unverifiable.success, false);
  assert.strictEqual(unverifiable.status, 'UNVERIFIED');
  assert.strictEqual(unverifiable.reason, 'CLICK_STATE_UNAVAILABLE');

  const unchangedRuntime = createRuntime({
    async waitForPageChange() { return false; }
  });
  const unchanged = await unchangedRuntime.verifyBrowserClick({ url: 'https://example.test/' }, {
    success: true,
    actionDispatched: true
  });
  assert.strictEqual(unchanged.success, false);
  assert.strictEqual(unchanged.status, 'UNVERIFIED');
  assert.strictEqual(unchanged.reason, 'CLICK_NO_VISIBLE_CHANGE');

  // The selector orchestration must not try DOM, coordinate, or vision clicks
  // after an AX click may already have been sent but cannot be verified.
  const calls = { dom: 0, coordinate: 0, vision: 0 };
  const webContents = { executeJavaScript: async () => ({ width: 800, height: 600 }) };
  const executeRuntime = createRuntime({
    tabManager: {
      getActiveTab: () => ({ url: 'https://example.test/', view: { webContents } })
    },
    cdp: { isAttached: true, async attach() {} },
    actionAuthorized: () => ({ allowed: true }),
    async captureInteractionState() { return { dom: { url: 'https://example.test/' }, visual: null }; },
    async groundClickAX() {
      return {
        success: false,
        verified: false,
        actionDispatched: true,
        status: 'UNVERIFIED',
        reason: 'CLICK_NO_VISIBLE_CHANGE',
        label: 'Publish',
        x: 40,
        y: 50
      };
    },
    async autonomousInspectAndClick() { calls.dom++; return { success: false, reason: 'ELEMENT_NOT_FOUND' }; },
    async attemptCoordinateFallback() { calls.coordinate++; return { success: false, reason: 'NO_COORD_MATCH' }; },
    async attemptVisionClick() { calls.vision++; return { success: false, reason: 'vision-not-found' }; }
  });
  const clickResult = await executeRuntime.executeIntent({ type: 'CLICK_SELECTOR', target: 'Publish' });
  assert.strictEqual(clickResult.success, false);
  assert.strictEqual(clickResult.status, 'UNVERIFIED');
  assert.strictEqual(clickResult.actionDispatched, true);
  assert.deepStrictEqual(calls, { dom: 0, coordinate: 0, vision: 0 }, 'Do not dispatch a fallback click after an uncertain click');

  // Explicit user handoffs survive the common model-response parsing boundary.
  const handoff = parsePlanResponse(JSON.stringify({
    response: 'Which destination do you want?',
    awaitingUser: true,
    actions: []
  }));
  assert.strictEqual(handoff.awaitingUser, true);
  assert.strictEqual(parsePlanResponse('{"actions":[]}').awaitingUser, false);

  console.log('✓ Clicks use one input path, uncertain outcomes are not replayed, and verification gates success');
}

runTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
