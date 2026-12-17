'use strict';

// A separate, deliberately narrow MCP workspace. It is a productivity
// boundary, not a security sandbox: another client with the shared MCP bearer
// token can still use the full, non-scoped MCP interface.
const MAX_SESSIONS = 32;
const MAX_TABS = 20;
const IDLE_MS = 30 * 60 * 1000;
const SCHEMAS = [
  { name: 'browser_create_tab', description: 'Open an agent-owned background tab. HTTP(S) only; popups are blocked.', inputSchema: { type: 'object', properties: { url: { type: 'string' } } } },
  { name: 'browser_list_tabs', description: 'List only this workspace\'s tabs.', inputSchema: { type: 'object', properties: {} } },
  { name: 'browser_switch_tab', description: 'Choose an owned tab by its exact ID without changing the user\'s focused tab.', inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] } },
  { name: 'browser_navigate', description: 'Navigate the selected owned tab; never changes the focused browser tab.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, newTab: { type: 'boolean' } }, required: ['url'] } },
  { name: 'browser_get_page_content', description: 'Read visible text in the selected owned tab. The browser profile and signed-in sessions are shared.', inputSchema: { type: 'object', properties: { maxLength: { type: 'number' } } } },
  { name: 'browser_close_tab', description: 'Close an owned tab by ID, or the selected owned tab. A tab the user is viewing cannot be closed.', inputSchema: { type: 'object', properties: { tabId: { type: 'string' } } } }
];

class AgentTabSessions {
  constructor(tabManager, profileId) {
    this.tabManager = tabManager;
    this.profileId = profileId;
    this.sessions = new Map();
  }
  validSessionId(id) { return typeof id === 'string' && /^[a-f0-9]{48}$/.test(id); }
  currentProfile() { const id = this.profileId(); if (!id || typeof id !== 'string') throw new Error('No active browser profile'); return id; }
  init(id) {
    if (!this.validSessionId(id)) throw new Error('Invalid workspace ID');
    const now = Date.now();
    for (const [key, session] of this.sessions) if (now - session.lastUsed > IDLE_MS) this.sessions.delete(key);
    if (!this.sessions.has(id)) {
      if (this.sessions.size >= MAX_SESSIONS) throw new Error('Too many agent workspaces');
      this.sessions.set(id, { profile: this.currentProfile(), tabs: new Map(), selected: null, lastUsed: now });
    }
    return this.get(id);
  }
  get(id) {
    const session = this.sessions.get(id);
    if (!session || Date.now() - session.lastUsed > IDLE_MS) { this.sessions.delete(id); throw new Error('Agent workspace expired; reconnect'); }
    if (session.profile !== this.currentProfile()) { this.sessions.delete(id); throw new Error('Browser profile changed; reconnect'); }
    session.lastUsed = Date.now();
    return session;
  }
  tab(session, id) {
    const tab = session.tabs.get(id);
    if (!tab || this.tabManager?.tabs?.get(id) !== tab || !tab.view?.webContents || tab.view.webContents.isDestroyed?.()) {
      session.tabs.delete(id);
      if (session.selected === id) session.selected = null;
      throw new Error('Owned tab is no longer available');
    }
    return tab;
  }
  notUserFocused(tab) {
    if (this.tabManager.activeTabId === tab.id) throw new Error('The user is viewing this tab; agent mutation is paused.');
  }
  url(input) {
    if (typeof input !== 'string' || input.length > 2048) throw new Error('Provide an HTTP(S) URL');
    let url; try { url = new URL(input); } catch (_) { throw new Error('Provide an HTTP(S) URL'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Only HTTP(S) URLs without credentials are supported');
    return url.toString();
  }
  create(session, destination) {
    if (!this.tabManager) throw new Error('Browser unavailable');
    for (const id of [...session.tabs.keys()]) {
      if (this.tabManager.tabs.get(id) !== session.tabs.get(id)) session.tabs.delete(id);
    }
    if (session.tabs.size >= MAX_TABS) throw new Error('Agent workspace tab limit reached');
    const tab = this.tabManager.createTab(destination || 'adion://newtab', { activate: false, blockPopups: true, agentWorkspace: true });
    if (!tab?.id) throw new Error('Tab creation failed');
    session.tabs.set(tab.id, tab);
    session.selected = tab.id;
    return tab;
  }
  ensureCurrent(session, id, tab) {
    if (this.sessions.get(id) !== session || session.profile !== this.currentProfile()) throw new Error('Workspace or browser profile changed');
    if (tab && this.tab(session, tab.id) !== tab) throw new Error('Tab changed');
  }
  async tool(id, name, args = {}) {
    const session = this.get(id);
    if (name === 'browser_list_tabs') {
      const tabs = [];
      for (const [tabId, tab] of session.tabs) {
        if (this.tabManager.tabs.get(tabId) === tab) tabs.push({ id: tabId, url: tab.url, title: tab.title, selected: tabId === session.selected, userViewing: tabId === this.tabManager.activeTabId });
      }
      return { tabs, count: tabs.length };
    }
    if (name === 'browser_switch_tab') {
      const tab = this.tab(session, args.target);
      session.selected = tab.id;
      return { success: true, selectedTabId: tab.id, userFocusChanged: false };
    }
    if (name === 'browser_close_tab') {
      const tab = this.tab(session, args.tabId || session.selected);
      this.notUserFocused(tab);
      this.ensureCurrent(session, id, tab);
      this.tabManager.closeTab(tab.id);
      session.tabs.delete(tab.id);
      if (session.selected === tab.id) session.selected = null;
      return { success: true, closedTabId: tab.id };
    }
    if (name === 'browser_create_tab' || name === 'browser_navigate') {
      const destination = args.url ? this.url(args.url) : (name === 'browser_create_tab' ? null : this.url(args.url));
      if (name === 'browser_create_tab' || args.newTab) {
        const tab = this.create(session, destination);
        return { success: true, verified: false, tabId: tab.id, dispatched: Boolean(destination), navigationStatus: destination ? 'started' : 'not requested' };
      }
      const tab = this.tab(session, session.selected);
      this.notUserFocused(tab);
      this.ensureCurrent(session, id, tab);
      try { await tab.view.webContents.loadURL(destination); }
      catch (_) { return { success: true, verified: false, dispatched: true, tabId: tab.id, message: 'Navigation may have occurred but did not complete. Check the tab before retrying.' }; }
      try {
        this.ensureCurrent(session, id, tab);
        this.notUserFocused(tab);
        const actual = tab.view.webContents.getURL();
        return { success: true, verified: false, dispatched: true, tabId: tab.id, url: actual, message: 'Navigation completed; redirects or page content require inspection.' };
      } catch (_) { return { success: true, verified: false, dispatched: true, tabId: tab.id, message: 'Navigation was dispatched, but the tab or profile changed. Check before retrying.' }; }
    }
    if (name === 'browser_get_page_content') {
      const tab = this.tab(session, session.selected);
      const contents = tab.view.webContents;
      const before = contents.getURL();
      if (!/^https?:\/\//i.test(before)) throw new Error('The selected tab is not on an HTTP(S) page');
      const max = Number.isFinite(args.maxLength) ? Math.max(1, Math.min(12000, Math.floor(args.maxLength))) : 8000;
      const result = await contents.executeJavaScript(`(() => ({ title: document.title, url: location.href, text: (document.body?.innerText || '').slice(0, ${max}) }))()`);
      this.ensureCurrent(session, id, tab);
      if (contents.getURL() !== before || result?.url !== before) throw new Error('Page changed during observation; inspect again');
      return { format: 'text', tabId: tab.id, url: before, title: result.title, content: result.text };
    }
    throw new Error('Tool is not available in the agent-tab workspace');
  }
  close(id) { this.sessions.delete(id); }
  clear() { this.sessions.clear(); }
}
AgentTabSessions.schemas = SCHEMAS;
module.exports = AgentTabSessions;
