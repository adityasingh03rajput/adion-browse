// Text-entry safety regression coverage. Run with the project's Node test environment.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const { classifyPageAction } = require('../src/control-plane/actionConsent');

function fakeTypingRuntime(domResult) {
  const events = [];
  const scripts = [];
  const contents = {
    executeJavaScript: async script => {
      scripts.push(script);
      if (script.includes('NO_EDITABLE_TARGET')) return domResult;
      if (script.includes('document.activeElement')) return true;
      if (script.includes('data-adion-input-token')) return true;
      return null;
    },
    sendInputEvent: event => events.push(event)
  };
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.emit = () => {};
  runtime.renderChromeInspectOverlay = async () => {};
  let state = 0;
  runtime.captureInteractionState = async () => ({ state: ++state });
  runtime.interactionStateChanged = (a, b) => a.state !== b.state;
  return { runtime, tab: { view: { webContents: contents } }, events, scripts };
}

async function run() {
  assert.strictEqual(classifyPageAction({ fieldName: 'Search or start new chat', submit: true }).class, 'safe');
  assert.strictEqual(classifyPageAction({ fieldName: 'Message', submit: true }).family, 'send');
  assert.strictEqual(classifyPageAction({ fieldName: '#q', submit: true }).class, 'commit');
  assert.strictEqual(classifyPageAction({ fieldName: 'Form', submit: false }).class, 'safe');

  const base = { found: true, field: 'Search', fieldMeta: 'Search', fieldType: 'search', verified: true };
  let instance = fakeTypingRuntime(base);
  let result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', {});
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, true);
  assert.strictEqual(instance.events.length, 0, 'typing must not imply Enter');
  const pageScript = instance.scripts[0];
  assert.ok(pageScript.indexOf("reason: 'SENSITIVE_TARGET'") < pageScript.indexOf('targetEl.focus()'));
  assert.ok(pageScript.includes('one-time-code') && pageScript.includes('autocomplete'));

  instance = fakeTypingRuntime({ found: false, reason: 'SENSITIVE_TARGET' });
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'secret', { submit: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(instance.events.length, 0);

  instance = fakeTypingRuntime(base);
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'Search', 'hello', { submit: true, rawPrompt: 'search for hello' });
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false, 'a page reaction cannot prove submission succeeded');
  assert.strictEqual(instance.events.filter(e => e.type === 'keyDown').length, 1);
  assert.strictEqual(instance.events.filter(e => e.keyCode === 'Enter').length, 2);
  assert.ok(!instance.scripts.some(s => s.includes('if (btn && !btn.disabled) btn.click()')), 'never also click a second send button');

  instance = fakeTypingRuntime({ ...base, field: 'Message', fieldMeta: 'Message', fieldType: 'text' });
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', { submit: true, rawPrompt: 'send hello' });
  assert.strictEqual(result.success, false);
  assert.strictEqual(instance.events.length, 0, 'a non-search submission requires a checkpoint');

  instance = fakeTypingRuntime({ ...base, field: 'Message', fieldMeta: 'Message', fieldType: 'text' });
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', { submit: true, rawPrompt: 'send hello', checkpointApproved: true });
  assert.strictEqual(result.success, true);
  assert.strictEqual(instance.events.filter(e => e.type === 'keyDown').length, 1);

  instance = fakeTypingRuntime({ found: false, reason: 'AMBIGUOUS_EDITABLE_TARGET' });
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', {});
  assert.strictEqual(result.success, false);
  assert.ok(result.reason.includes('More than one field'));
  assert.strictEqual(instance.scripts.filter(s => s.includes('NO_EDITABLE_TARGET')).length, 1);

  instance = fakeTypingRuntime({ found: false, reason: 'DISPATCH_UNCERTAIN' });
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', {});
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(instance.scripts.filter(s => s.includes('NO_EDITABLE_TARGET')).length, 1, 'uncertain mutations must never be retried');

  instance = fakeTypingRuntime(base);
  const originalExecute = instance.tab.view.webContents.executeJavaScript;
  instance.tab.view.webContents.executeJavaScript = async script => script.includes('el.isConnected') ? false : originalExecute(script);
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', { submit: true, rawPrompt: 'search for hello' });
  assert.strictEqual(result.verified, false);
  assert.strictEqual(instance.events.length, 0, 'do not submit if the value was reverted or field replaced');

  instance = fakeTypingRuntime(base);
  instance.tab.view.webContents.sendInputEvent = event => { instance.events.push(event); throw new Error('uncertain'); };
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'Search', 'hello', { submit: true, rawPrompt: 'search for hello' });
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(instance.events.length, 1, 'do not retry after an uncertain Enter');

  const entry = fakeTypingRuntime(base);
  entry.tab.id = 4;
  entry.runtime.tabManager = { getActiveTab: () => entry.tab };
  entry.runtime.setState = () => {};
  entry.runtime.actionHistory = [];
  let suppliedText;
  entry.runtime.autonomousTypeIntoElement = async (_tab, _selector, text) => { suppliedText = text; return { success: true, verified: true }; };
  await entry.runtime.executeIntent({ type: 'INPUT_TEXT', target: 'Search', text: '  two words  ', raw: 'type the text' });
  assert.strictEqual(suppliedText, '  two words  ', 'input dispatch must preserve the requested value exactly');

  const blockedUnlock = await instance.runtime.autonomousUnlockWithSecret(null, 'never-log-this');
  assert.strictEqual(blockedUnlock.success, false);
  assert.ok(!JSON.stringify(blockedUnlock).includes('never-log-this'));
  const blockedWhatsApp = await instance.runtime.sendWhatsAppChat(null, 'contact', 'hello', null, 'never-log-this');
  assert.strictEqual(blockedWhatsApp.success, false);
  assert.ok(!JSON.stringify(blockedWhatsApp).includes('never-log-this'));

  const cancelled = new AbortController(); cancelled.abort();
  instance = fakeTypingRuntime(base);
  result = await instance.runtime.autonomousTypeIntoElement(instance.tab, 'input', 'hello', { signal: cancelled.signal });
  assert.strictEqual(result.success, false);
  assert.strictEqual(instance.scripts.length, 0);
  console.log('Ask Adion input safety tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
