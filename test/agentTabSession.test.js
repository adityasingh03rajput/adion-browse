'use strict';
const assert = require('assert');
const AgentTabSessions = require('../src/mcp/agentTabSession');
const MCPServer = require('../src/mcp/mcpServer');

async function main() {
  let profile = 'profile-one';
  let nextId = 0;
  const user = { id: 'user-tab', url: 'https://private.example/', title: 'Private', view: { webContents: {} } };
  const manager = {
    activeTabId: user.id,
    tabs: new Map([[user.id, user]]),
    createTab(url, options) {
      assert.strictEqual(options.activate, false);
      assert.strictEqual(options.blockPopups, true);
      assert.strictEqual(options.agentWorkspace, true);
      let current = url;
      const tab = { id: `owned-${++nextId}`, url, title: 'Owned', view: { webContents: {
        getURL: () => current,
        isDestroyed: () => false,
        loadURL: async value => { current = value; tab.url = value; },
        executeJavaScript: async () => ({ url: current, title: 'Owned', text: 'visible text' })
      } } };
      this.tabs.set(tab.id, tab);
      return tab;
    },
    closeTab(id) { this.tabs.delete(id); }
  };
  const sessions = new AgentTabSessions(manager, () => profile);
  const a = 'a'.repeat(48), b = 'b'.repeat(48);
  sessions.init(a); sessions.init(b);
  const created = await sessions.tool(a, 'browser_create_tab', { url: 'https://example.com/' });
  assert.strictEqual(created.navigationStatus, 'started');
  assert.strictEqual(created.verified, false);
  assert.strictEqual(manager.activeTabId, user.id);
  assert.strictEqual((await sessions.tool(a, 'browser_list_tabs')).count, 1);
  assert.strictEqual((await sessions.tool(b, 'browser_list_tabs')).count, 0);
  await assert.rejects(() => sessions.tool(b, 'browser_switch_tab', { target: created.tabId }));
  await assert.rejects(() => sessions.tool(a, 'browser_close_tab', { tabId: user.id }));
  await assert.rejects(() => sessions.tool(a, 'browser_navigate', { url: 'file:///etc/passwd' }));
  await assert.rejects(() => sessions.tool(a, 'browser_evaluate_javascript', { expression: '1' }));
  const text = await sessions.tool(a, 'browser_get_page_content', {});
  assert.strictEqual(text.content, 'visible text');
  const navigated = await sessions.tool(a, 'browser_navigate', { url: 'https://example.org/' });
  assert.strictEqual(navigated.verified, false);
  assert.strictEqual(manager.activeTabId, user.id);
  manager.activeTabId = created.tabId;
  await assert.rejects(() => sessions.tool(a, 'browser_navigate', { url: 'https://example.net/' }));
  await assert.rejects(() => sessions.tool(a, 'browser_close_tab', {}));
  manager.activeTabId = user.id;
  let finishRead;
  manager.tabs.get(created.tabId).view.webContents.executeJavaScript = () => new Promise(resolve => { finishRead = resolve; });
  const pending = sessions.tool(a, 'browser_get_page_content', {});
  profile = 'profile-two';
  finishRead({ url: 'https://example.org/', text: 'must not be returned', title: '' });
  await assert.rejects(() => pending, /profile changed/i);
  await assert.rejects(() => sessions.tool(a, 'browser_list_tabs'));
  assert.ok(manager.tabs.has(created.tabId), 'expiring a session never closes user tabs');

  profile = 'profile-one';
  const server = new MCPServer({ tabManager: manager, getProfileId: () => profile });
  const sid = 'c'.repeat(48);
  const init = await server.handleAgentTabRpc({ id: 1, method: 'initialize' }, sid);
  assert.strictEqual(init.result.serverInfo.name, 'adion-agent-tabs');
  const tools = await server.handleAgentTabRpc({ id: 2, method: 'tools/list' }, sid);
  assert.ok(tools.result.tools.some(t => t.name === 'browser_create_tab'));
  assert.ok(!tools.result.tools.some(t => t.name === 'browser_evaluate_javascript'));
  const blocked = await server.handleAgentTabRpc({ id: 3, method: 'tools/call', params: { name: 'browser_evaluate_javascript', arguments: {} } }, sid);
  assert.strictEqual(blocked.result.isError, true);
  const unsupported = await server.handleAgentTabRpc({ id: 4, method: 'resources/read' }, sid);
  assert.strictEqual(unsupported.error.code, -32601);
  await server.handleAgentTabRpc({ id: 5, method: 'adion/session-close' }, sid);
  const after = await server.handleAgentTabRpc({ id: 6, method: 'tools/list' }, sid);
  assert.ok(after.error);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
