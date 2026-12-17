const assert = require('assert');
const { createDesktopActions } = require('../src/pc/desktopActions');
const GroqProvider = require('../src/control-plane/providers/groqProvider');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function run() {
  let physicalCalls = 0;
  const desktop = createDesktopActions({ input: { request: async () => { physicalCalls++; } }, log: () => {} });
  for (const name of ['click', 'type', 'press']) {
    assert.strictEqual((await desktop.actions[name]({ text: 'send', enter: true })).ok, false);
    assert.strictEqual((await desktop.run(name, { text: 'send', enter: true })).ok, false);
  }
  assert.strictEqual(physicalCalls, 0);

  let requests = 0;
  const provider = new GroqProvider({ apiKey: 'test' });
  provider.fetchFn = async () => { requests++; return { ok: false, status: 429, headers: { get: () => '3' } }; };
  await assert.rejects(() => provider.plan('test', 'test', { allowModelFallback: false }), error => error.status === 429);
  assert.strictEqual(requests, 1, 'selected model must not silently fail over or retry');

  const runtime = Object.create(AgentRuntime.prototype);
  let captures = 0;
  const tab = { id: 1, view: { webContents: { getURL: () => 'https://example.test/' } } };
  runtime.tabManager = { getActiveTab: () => tab };
  runtime.vision = { captureViewportFrame: async () => { captures++; return 'image'; } };
  runtime.cdp = { attach: async () => {} };
  runtime.setState = () => {};
  runtime.emit = () => {};
  runtime.actionHistory = [];
  runtime.sharedTabIds = [];
  let result = await runtime.executeIntent({ type: 'CAPTURE_VIEWPORT' });
  assert.strictEqual(result.success, false);
  assert.strictEqual(captures, 0);
  runtime.sharedTabIds = [1];
  result = await runtime.executeIntent({ type: 'CAPTURE_VIEWPORT' });
  assert.strictEqual(result.success, true);
  assert.strictEqual(result.verified, false);
  assert.ok(result.message.includes('not been visually analyzed'));
  let analyses = 0;
  runtime.model = { describeViewport: async (_image, question) => { analyses++; assert.ok(question.includes('see')); return 'A design editor.'; } };
  result = await runtime.executeIntent({ type: 'CAPTURE_VIEWPORT', raw: 'take a shot of the viewport and see' });
  assert.strictEqual(result.success, true);
  assert.ok(result.message.includes('A design editor.'));
  assert.strictEqual(analyses, 1);
  runtime.isPageShared = false;
  result = await runtime.executeIntent({ type: 'CAPTURE_VIEWPORT', raw: 'see the viewport' });
  assert.strictEqual(result.success, false);
  assert.strictEqual(analyses, 1);
  runtime.isPageShared = true;
  runtime.model.describeViewport = async () => { runtime.pageSharingRevision = 1; return 'secret result'; };
  result = await runtime.executeIntent({ type: 'CAPTURE_VIEWPORT', raw: 'see the viewport' });
  assert.strictEqual(result.success, false);
  assert.ok(!JSON.stringify(result).includes('secret result'));
  runtime.pageSharingRevision = 0;
  let deliveredSignal;
  let startAnalysis;
  const started = new Promise(resolve => { startAnalysis = resolve; });
  runtime.model.describeViewport = (_image, _question, options) => {
    deliveredSignal = options.signal;
    startAnalysis();
    return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Object.assign(new Error('cancelled'), { code: 'REQUEST_CANCELLED' })), { once: true }));
  };
  const pending = runtime.executeIntent({ type: 'CAPTURE_VIEWPORT', raw: 'see the viewport' });
  await started;
  runtime.viewportAnalysisAbort.abort();
  result = await pending;
  assert.strictEqual(result.success, false);
  assert.strictEqual(deliveredSignal.aborted, true);
  assert.strictEqual(runtime.viewportAnalysisAbort, null);
  console.log('Ask Adion runtime guards passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
