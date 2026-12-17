// Regression coverage for Ask Adion's model-context sharing boundary.
// Run with the project's Node test environment when runtime testing is allowed.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function run() {
  const privateTab = { id: 1, url: 'https://private.test/', title: 'Private' };
  const sharedTab = { id: 2, url: 'https://shared.test/', title: 'Shared' };
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.tabManager = {
    tabs: new Map([[1, privateTab], [2, sharedTab]]),
    activeTabId: 1,
    getActiveTab: () => privateTab
  };
  runtime.isPageShared = true;
  runtime.sharedTabIds = [];
  const empty = await runtime.getActivePageContext(privateTab);
  assert.strictEqual(empty.isShared, false);
  assert.strictEqual(empty.url, '');
  assert.deepStrictEqual(empty.openTabs, []);

  runtime.sharedTabIds = [2];
  const selected = await runtime.getActivePageContext(privateTab);
  assert.strictEqual(selected.url, sharedTab.url);
  assert.deepStrictEqual(selected.openTabs.map(tab => tab.id), [2]);
  assert.ok(!JSON.stringify(selected).includes('private.test'));

  // Revoking access while extraction is in flight discards the snapshot.
  let releaseScene;
  let notifySceneStarted;
  const sceneStarted = new Promise(resolve => { notifySceneStarted = resolve; });
  sharedTab.view = { webContents: { executeJavaScript: async () => ({ text: 'shared content' }) } };
  runtime.captureAXScene = () => new Promise(resolve => { releaseScene = resolve; notifySceneStarted(); });
  const extracting = runtime.getActivePageContext(sharedTab);
  await sceneStarted;
  runtime.isPageShared = false;
  runtime.pageSharingRevision = (runtime.pageSharingRevision || 0) + 1;
  releaseScene([]);
  const revoked = await extracting;
  assert.strictEqual(revoked.isShared, false);
  assert.strictEqual(revoked.url, '');
  assert.ok(!JSON.stringify(revoked).includes('shared content'));

  runtime.isPageShared = false;
  const paused = await runtime.getActivePageContext(privateTab);
  assert.strictEqual(paused.isShared, false);
  assert.strictEqual(paused.url, '');
  assert.deepStrictEqual(paused.openTabs, []);
}

run().then(() => console.log('Ask Adion context tests passed')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
