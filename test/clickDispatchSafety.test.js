'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const { parsePlanResponse } = require('../src/control-plane/actionPlan');
const { buildDOMGroundingScript } = require('../src/control-plane/universalGrounder');
const { isSelectionControl, shouldAvoidSelectionControls } = require('../src/control-plane/clickIntent');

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

  // Opening/importing an item must not accidentally activate its checkbox.
  assert.strictEqual(shouldAvoidSelectionControls('Open Canva and import the first project'), true);
  assert.strictEqual(shouldAvoidSelectionControls('Open the first project, do not select it'), true);
  assert.strictEqual(shouldAvoidSelectionControls('Open Canva and check whether DECEMBER opened'), true);
  assert.strictEqual(shouldAvoidSelectionControls('Open Canva and check the checkbox for DECEMBER'), false);
  assert.strictEqual(shouldAvoidSelectionControls('Select the first project'), false);
  assert.strictEqual(isSelectionControl('checkbox', 'button', ''), true);
  assert.strictEqual(isSelectionControl('generic', 'input', 'checkbox'), true);
  assert.strictEqual(isSelectionControl('button', 'button', '', true), true);

  let resolvedNode = null;
  let groundedDispatches = 0;
  const roleRuntime = createRuntime({
    async captureAXScene() {
      return [
        { role: 'checkbox', name: 'DECEMBER', backendNodeId: 'selection-checkbox' },
        { role: 'button', name: 'DECEMBER', backendNodeId: 'open-project-button' }
      ];
    },
    cdp: {
      async getNodeCenter(nodeId) {
        resolvedNode = nodeId;
        return { x: 80, y: 90 };
      }
    },
    async captureInteractionState() { return { dom: { url: 'https://example.test/projects' } }; },
    async dispatchBrowserClickOnce() {
      groundedDispatches++;
      return { success: true, actionDispatched: true };
    },
    async verifyBrowserClick(_before, dispatch) {
      return { ...dispatch, success: true, verified: true };
    }
  });
  const roleClick = await roleRuntime.groundClickAX(
    { view: { webContents: {} } },
    'DECEMBER',
    { avoidSelectionControls: true }
  );
  assert.strictEqual(resolvedNode, 'open-project-button', 'Prefer the openable control over a matching selection checkbox');
  assert.strictEqual(roleClick.role, 'button');
  assert.strictEqual(groundedDispatches, 1);

  const checkboxOnlyRuntime = createRuntime({
    async captureAXScene() {
      return [{ role: 'checkbox', name: 'DECEMBER', backendNodeId: 'selection-checkbox' }];
    },
    cdp: {
      async getNodeCenter() { throw new Error('A selection control must never be dispatched'); }
    }
  });
  const refusedSelectionClick = await checkboxOnlyRuntime.groundClickAX(
    { view: { webContents: {} } },
    'DECEMBER',
    { avoidSelectionControls: true }
  );
  assert.strictEqual(refusedSelectionClick.reason, 'TARGET_ROLE_MISMATCH');
  assert.strictEqual(refusedSelectionClick.actionDispatched, false);

  const checkboxAndLabelRuntime = createRuntime({
    async captureAXScene() {
      return [
        { role: 'statictext', name: 'DECEMBER', backendNodeId: 'project-label' },
        { role: 'checkbox', name: 'DECEMBER', backendNodeId: 'selection-checkbox' }
      ];
    },
    cdp: {
      async getNodeCenter() { throw new Error('Static text inside a selection card must not be clicked as a fallback'); }
    }
  });
  const refusedLabelClick = await checkboxAndLabelRuntime.groundClickAX(
    { view: { webContents: {} } },
    'DECEMBER',
    { avoidSelectionControls: true }
  );
  assert.strictEqual(refusedLabelClick.reason, 'TARGET_ROLE_MISMATCH');
  assert.strictEqual(refusedLabelClick.actionDispatched, false, 'Do not click a static text label when only a checkbox-like target matched');

  const pressedButtonRuntime = createRuntime({
    cdp: {
      isAttached: true,
      async getAXTree() {
        return [{
          role: { value: 'button' },
          name: { value: 'DECEMBER' },
          backendDOMNodeId: 'toggle-selection-button',
          properties: [
            { name: 'focusable', value: { value: true } },
            { name: 'pressed', value: { value: false } }
          ]
        }];
      },
      async getNodeCenter() { throw new Error('A toggle button must not be clicked as an open target'); }
    }
  });
  const pressedScene = await pressedButtonRuntime.captureAXScene({ view: { webContents: {} } });
  assert.strictEqual(pressedScene[0].isSelectionControl, true);
  assert.strictEqual(pressedScene[0].selectionState, 'pressed=false');
  const refusedPressedClick = await pressedButtonRuntime.groundClickAX(
    { view: { webContents: {} } },
    'DECEMBER',
    { avoidSelectionControls: true }
  );
  assert.strictEqual(refusedPressedClick.reason, 'TARGET_ROLE_MISMATCH');
  assert.strictEqual(refusedPressedClick.actionDispatched, false, 'Treat ARIA toggle buttons as selection controls for open/import goals');

  const domGroundingScript = buildDOMGroundingScript('DECEMBER', { avoidSelectionControls: true });
  assert.ok(domGroundingScript.includes('opts.avoidSelectionControls'));
  assert.ok(domGroundingScript.includes('selectionAncestor'));
  assert.ok(domGroundingScript.includes('[aria-pressed]'));
  assert.ok(domGroundingScript.includes('TARGET_ROLE_MISMATCH'));
  assert.ok(!domGroundingScript.includes('bestMatch.dispatchEvent('), 'Grounding must observe and resolve, not click before the guarded dispatcher');
  assert.ok(!domGroundingScript.includes('clickableContainer.click()'), 'Grounding must never dispatch an unverified DOM click');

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

  const selectionFallbacks = { coordinate: 0, vision: 0 };
  const selectionRuntime = createRuntime({
    tabManager: {
      getActiveTab: () => ({ url: 'https://example.test/projects', view: { webContents } })
    },
    cdp: { isAttached: true, async attach() {} },
    actionAuthorized: () => ({ allowed: true }),
    async captureInteractionState() { return { dom: { url: 'https://example.test/projects' }, visual: null }; },
    async groundClickAX(_tab, _target, options) {
      assert.strictEqual(options.avoidSelectionControls, true);
      return { success: false, actionDispatched: false, reason: 'TARGET_ROLE_MISMATCH', role: 'checkbox' };
    },
    async autonomousInspectAndClick(_tab, _target, options) {
      assert.strictEqual(options.avoidSelectionControls, true);
      return { success: false, actionDispatched: false, reason: 'ELEMENT_NOT_FOUND' };
    },
    async attemptCoordinateFallback() { selectionFallbacks.coordinate++; return { success: false }; },
    async attemptVisionClick() { selectionFallbacks.vision++; return { success: true, visualGrounding: true }; }
  });
  const selectionResult = await selectionRuntime.executeIntent(
    { type: 'CLICK_SELECTOR', target: 'first project' },
    { userGoal: 'Open Canva and import the first project' }
  );
  assert.strictEqual(selectionResult.success, false);
  assert.strictEqual(selectionResult.status, 'NOT_PERFORMED');
  assert.strictEqual(selectionResult.reason, 'TARGET_ROLE_MISMATCH');
  assert.deepStrictEqual(selectionFallbacks, { coordinate: 0, vision: 0 }, 'Do not fall back to an untyped click when the matched control is a checkbox');

  const coordinateEvents = [];
  const coordinateWebContents = {
    sendInputEvent(event) { coordinateEvents.push(event.type); },
    async executeJavaScript(script) {
      if (script.includes('window.innerWidth')) return { w: 800, h: 600 };
      if (script.includes('document.elementFromPoint')) {
        return { role: 'button', tag: 'button', inputType: '', selectionControl: true, label: 'DECEMBER' };
      }
      throw new Error(`Unexpected coordinate guard probe: ${script.slice(0, 80)}`);
    }
  };
  const coordinateRuntime = createRuntime({
    tabManager: {
      getActiveTab: () => ({ url: 'https://example.test/projects', view: { webContents: coordinateWebContents } })
    },
    cdp: { isAttached: true, async attach() {} }
  });
  const coordinateResult = await coordinateRuntime.executeIntent(
    { type: 'CLICK_COORDINATE', x: 80, y: 90 },
    { userGoal: 'Open Canva and import the first project' }
  );
  assert.strictEqual(coordinateResult.status, 'NOT_PERFORMED');
  assert.strictEqual(coordinateResult.reason, 'TARGET_ROLE_MISMATCH');
  assert.deepStrictEqual(coordinateEvents, [], 'Coordinate clicks must not dispatch on a selection control for an open/import goal');

  let visionDispatches = 0;
  const visionRuntime = createRuntime({
    vision: {
      async groundElementVisually() {
        return { success: true, x: 80, y: 90, label: 'DECEMBER', confidence: 0.95 };
      }
    },
    tabManager: {
      getActiveTab: () => ({ url: 'https://example.test/projects', view: { webContents: {} } })
    },
    async capturePageBase64() { return { png: 'image', width: 800, height: 600, imageWidth: 800, imageHeight: 600 }; },
    async inspectClickTarget() { return { role: 'button', tag: 'button', inputType: '', selectionControl: true, label: 'DECEMBER' }; },
    async dispatchBrowserClickOnce() { visionDispatches++; return { success: true, actionDispatched: true }; }
  });
  const visionResult = await visionRuntime.attemptVisionClick(
    'DECEMBER',
    false,
    { avoidSelectionControls: true }
  );
  assert.strictEqual(visionResult.status, 'NOT_PERFORMED');
  assert.strictEqual(visionResult.reason, 'TARGET_ROLE_MISMATCH');
  assert.strictEqual(visionDispatches, 0, 'Vision-grounded clicks must also reject selection controls');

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
