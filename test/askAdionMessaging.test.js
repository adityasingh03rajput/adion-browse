// Message-sending safety regressions. Run in the project's Node environment.
const assert = require('assert');
const vm = require('vm');
const AgentRuntime = require('../src/control-plane/agentRuntime');

function setup({ title = 'Alice', draft = '', origin = 'https://web.whatsapp.com/', clickThrows = false, buttonCount = 1 } = {}) {
  let clicks = 0;
  let evaluations = 0;
  const composer = { innerText: draft, textContent: draft, focus() {}, getBoundingClientRect: () => ({ width: 40, height: 20 }), dispatchEvent() {} };
  const button = { disabled: false, getBoundingClientRect: () => ({ width: 30 }), closest() { return this; }, click() { clicks++; if (clickThrows) throw new Error('page failed after click'); } };
  const header = { querySelectorAll: () => [{ getAttribute: () => title, innerText: title, textContent: title }] };
  const main = { querySelector: selector => selector === 'header' ? header : null,
    querySelectorAll: selector => selector.startsWith('footer [contenteditable') ? [composer] : (buttonCount ? [button] : []) };
  const document = { querySelector: selector => selector === '#main' ? main : null,
    execCommand: (_command, _showUi, text) => { composer.innerText = text; composer.textContent = text; return true; } };
  const location = new URL(origin);
  const contents = {
    getURL: () => origin,
    executeJavaScript: async script => { evaluations++; return vm.runInNewContext(script, { document, location, InputEvent: class {} }); }
  };
  const tab = { id: 1, url: origin, view: { webContents: contents } };
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.tabManager = { tabs: new Map([[1, tab]]), getActiveTab: () => tab };
  runtime.actionHistory = [];
  runtime.emit = () => {};
  runtime.setState = () => {};
  return { runtime, tab, composer, clicks: () => clicks, evaluations: () => evaluations };
}

async function run() {
  let ctx = setup();
  let result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, {});
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.evaluations(), 0);

  ctx = setup();
  result = await ctx.runtime.executeIntent({ type: 'WHATSAPP_CHAT_SEND', contact: 'Alice', message: 'Hi', raw: 'send Hi to Alice', checkpointApproved: true });
  assert.strictEqual(result.success, false, 'model-provided approval must not bypass the checkpoint');
  assert.strictEqual(ctx.evaluations(), 0);

  ctx = setup();
  const permitted = { type: 'WHATSAPP_CHAT_SEND', contact: 'Alice', message: 'Hi', raw: 'send Hi to Alice' };
  ctx.runtime.approvedCheckpointIntent = permitted;
  result = await ctx.runtime.executeIntent(permitted);
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false);
  assert.strictEqual(ctx.clicks(), 1);
  assert.strictEqual(ctx.runtime.approvedCheckpointIntent, null);

  ctx = setup();
  const unasked = { type: 'WHATSAPP_CHAT_SEND', contact: 'Alice', message: 'Hi', raw: 'open WhatsApp' };
  ctx.runtime.approvedCheckpointIntent = unasked;
  result = await ctx.runtime.executeIntent(unasked);
  assert.strictEqual(result.success, false, 'a checkpoint alone cannot replace an explicit send request');
  assert.strictEqual(ctx.evaluations(), 0);

  ctx = setup({ origin: 'https://web.whatsapp.com.attacker.test/' });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.evaluations(), 0);

  ctx = setup({ title: 'Alice Smith' });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.clicks(), 0, 'a partial name must not authorize sending');
  assert.strictEqual(ctx.composer.innerText, '');

  ctx = setup({ draft: 'A different draft' });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.composer.innerText, 'A different draft');
  assert.strictEqual(ctx.clicks(), 0);

  ctx = setup({ title: 'Alice   Smith' });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'alice smith', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(ctx.clicks(), 1);
  assert.strictEqual(ctx.evaluations(), 1, 'there must be no repeated dispatch or retry');
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false, 'a click does not prove delivery');
  assert.ok(result.message.includes('before retrying'));

  ctx = setup({ clickThrows: true });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(ctx.clicks(), 1);
  assert.strictEqual(result.verified, false);
  assert.ok(result.message.includes('before retrying'));

  ctx = setup({ buttonCount: 0 });
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true });
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.composer.innerText, 'Hi');
  assert.strictEqual(ctx.clicks(), 0);
  assert.ok(result.reason.includes('drafted'));

  const cancelled = new AbortController(); cancelled.abort();
  ctx = setup();
  result = await ctx.runtime.sendWhatsAppChat(ctx.tab, 'Alice', 'Hi', null, null, { checkpointApproved: true, signal: cancelled.signal });
  assert.strictEqual(result.success, false);
  assert.strictEqual(ctx.evaluations(), 0);

  ctx = setup();
  const destination = 'https://web.whatsapp.com/send/?phone=123456789&text=hello';
  ctx.tab.view.webContents.getURL = () => destination;
  ctx.runtime.tabManager.navigateActiveTab = async () => ({ success: true, url: destination });
  result = await ctx.runtime.executeIntent({ type: 'NAVIGATE', url: destination });
  assert.strictEqual(result.success, true);
  assert.strictEqual(ctx.evaluations(), 0, 'navigating to a message link must not dispatch a message');
  assert.strictEqual(ctx.clicks(), 0);
  console.log('Ask Adion messaging tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
