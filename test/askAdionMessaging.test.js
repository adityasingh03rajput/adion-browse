// Messaging is deliberately fail-closed until recipient identity is verifiable.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function run() {
  let calls = 0;
  const tab = { id: 1, url: 'https://web.whatsapp.com/', view: { webContents: {
    getURL: () => 'https://web.whatsapp.com/',
    executeJavaScript: async () => { calls++; throw new Error('must not access composer'); }
  } } };
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.tabManager = { getActiveTab: () => tab };
  runtime.setState = () => {};
  const audit = [];
  runtime.emit = (event, data) => { if (event === 'messaging-audit') audit.push(data); };
  runtime.actionHistory = [];
  for (const name of ['Alice', 'Mother', '+15551234567', 'Alice']) {
    const result = await runtime.sendWhatsAppChat(tab, name, 'private message', null, null, { checkpointApproved: true });
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.verified, false);
  }
  assert.strictEqual(calls, 0, 'even approved names and phone numbers must not be sent without verified identity');
  assert.ok(audit.every(entry => entry.stage === 'blocked' && entry.dispatched === false));
  assert.ok(!JSON.stringify(audit).includes('private message'), 'audit events must not expose message content');
  assert.ok(!JSON.stringify(audit).includes('Alice'), 'audit events must not expose recipient names');

  for (const type of ['CLICK_SELECTOR', 'CLICK_COORDINATE', 'INPUT_TEXT', 'WHATSAPP_UNREAD_CLICK', 'MODIFY_DOM']) {
    const result = await runtime.executeIntent({ type, target: 'Send', text: 'private message', x: 1, y: 1 });
    assert.strictEqual(result.success, false, `${type} must not bypass the WhatsApp safety guard`);
  }
  assert.strictEqual(calls, 0);
  const intended = { type: 'WHATSAPP_CHAT_SEND', contact: 'Alice', message: 'private message', raw: 'send a message to Alice' };
  runtime.approvedCheckpointIntent = intended;
  const result = await runtime.executeIntent(intended);
  assert.strictEqual(result.success, false);
  assert.strictEqual(calls, 0);
  console.log('Ask Adion messaging safety tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
