'use strict';

/**
 * Adion Browse - Browser Telemetry Collector
 *
 * Captures live per-tab browser signals in the Electron main process and feeds
 * them to the ModelContextProvider so models can inspect:
 * - Programmatic console messages (log / info / warn / error / debug)
 * - Network requests completed or failed on every session
 * - Page performance metrics (navigation timing, resources, JS heap, DOM size)
 * - Live tab inventory
 *
 * All buffers are bounded ring buffers. Capture is defensive: any API that is
 * missing (headless tests, detached tabs) is skipped without throwing.
 */

const LEVEL_NAMES = { 0: 'debug', 1: 'info', 2: 'warn', 3: 'error', 4: 'debug' };

function normalizeConsoleLevel(level) {
  if (typeof level === 'string') {
    const l = level.toLowerCase();
    if (l === 'warning') return 'warn';
    if (l === 'verbose') return 'debug';
    return l;
  }
  return LEVEL_NAMES[level] || 'info';
}

class BrowserTelemetry {
  constructor({ contextProvider = null, maxConsole = 250, maxNetwork = 300 } = {}) {
    this.contextProvider = contextProvider;
    this.maxConsole = maxConsole;
    this.maxNetwork = maxNetwork;
    this.consoleLogs = []; // { timestamp, level, message, source, line, tabId, pageUrl }
    this.networkLogs = []; // { id, timestamp, method, url, statusCode, resourceType, fromCache, durationMs, failed, error, tabId, pageUrl }
    this.performance = new Map(); // tabId -> snapshot
    this._attachedWebContents = new WeakSet();
    this._attachedSessions = new WeakSet();
    this._requestStarts = new Map(); // request id -> startedAt ms
    this._wcToTab = new Map(); // webContentsId -> { tabId, url }
  }

  _pushBounded(list, entry, max) {
    list.push(entry);
    if (list.length > max) list.splice(0, list.length - max);
  }

  /**
   * Start observing one tab's webContents (console messages + page URL).
   */
  attachTab(tab) {
    if (!tab || !tab.view || !tab.view.webContents) return false;
    const wc = tab.view.webContents;
    if (typeof wc.on !== 'function' || typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return false;

    this._wcToTab.set(wc.id, { tabId: tab.id, url: tab.url || '' });

    if (!this._attachedWebContents.has(wc)) {
      this._attachedWebContents.add(wc);

      const onConsole = (...args) => {
        try {
          const first = args[0];
          let level;
          let message;
          let source = '';
          let line = 0;
          if (args.length <= 1 && first && typeof first === 'object') {
            // Electron 45+ single-object console-message event
            const d = first;
            level = normalizeConsoleLevel(d.level ?? d.severity);
            message = d.message ?? d.msg ?? '';
            source = d.sourceId ?? d.sourceURL ?? d.url ?? '';
            line = d.lineNumber ?? d.line ?? 0;
          } else {
            // Legacy signature: (event, level, message, line, sourceId)
            level = normalizeConsoleLevel(args[1]);
            message = args[2] ?? '';
            line = args[3] ?? 0;
            source = args[4] ?? '';
          }
          const meta = this._wcToTab.get(wc.id) || {};
          const entry = {
            timestamp: new Date().toISOString(),
            level,
            message: String(message).slice(0, 1000),
            source: String(source || '').slice(0, 300),
            line: Number(line) || 0,
            tabId: meta.tabId || null,
            pageUrl: meta.url || ''
          };
          this._pushBounded(this.consoleLogs, entry, this.maxConsole);
          if (this.contextProvider) {
            this.contextProvider.captureConsoleLogs(entry.level, entry.message, {
              source: entry.source,
              line: entry.line,
              tabId: entry.tabId,
              pageUrl: entry.pageUrl
            });
          }
        } catch (_) {}
      };
      try { wc.on('console-message', onConsole); } catch (_) {}

      const onNavigate = (_e, url) => {
        const meta = this._wcToTab.get(wc.id);
        if (meta) meta.url = url || meta.url;
      };
      try { wc.on('did-navigate', onNavigate); } catch (_) {}
      try { wc.on('did-navigate-in-page', onNavigate); } catch (_) {}
      try {
        wc.once('destroyed', () => {
          this._wcToTab.delete(wc.id);
        });
      } catch (_) {}
    }

    // Network observation is session-wide. Attach once per Electron session.
    try {
      this._attachSession(wc.session);
    } catch (_) {}

    return true;
  }

  attachTabManager(tabManager) {
    if (!tabManager) return;
    const hasTabs = tabManager.tabs && typeof tabManager.tabs.values === 'function';
    if (hasTabs) {
      for (const tab of tabManager.tabs.values()) this.attachTab(tab);
    }
    if (typeof tabManager.addTabListener === 'function' && !this._managerHooked) {
      this._managerHooked = true;
      tabManager.addTabListener((tab) => this.attachTab(tab));
    }
  }

  _attachSession(ses) {
    if (!ses || !ses.webRequest || this._attachedSessions.has(ses)) return;
    this._attachedSessions.add(ses);
    const filter = { urls: ['*://*/*'] };
    const tabInfoFor = (details) => {
      const meta = this._wcToTab.get(details.webContentsId);
      return { tabId: meta ? meta.tabId : null, pageUrl: meta ? meta.url : '' };
    };

    try {
      // onSendHeaders is not used by the Shield blocker (it uses onBeforeRequest),
      // so registering here does not replace any existing filter.
      // onSendHeaders takes only (details) in Electron; it has no callback.
      ses.webRequest.onSendHeaders(filter, (details) => {
        try {
          if (details && details.id !== undefined) {
            this._requestStarts.set(details.id, Date.now());
            if (this._requestStarts.size > 2000) {
              const firstKey = this._requestStarts.keys().next().value;
              this._requestStarts.delete(firstKey);
            }
          }
        } catch (_) {}
      });
    } catch (_) {}

    try {
      ses.webRequest.onCompleted(filter, (details) => {
        try {
          const startedAt = this._requestStarts.get(details.id);
          if (details.id !== undefined) this._requestStarts.delete(details.id);
          const durationMs = startedAt ? Date.now() - startedAt : 0;
          const info = tabInfoFor(details);
          const entry = {
            timestamp: new Date().toISOString(),
            method: details.method || 'GET',
            url: details.url || '',
            statusCode: details.statusCode ?? 0,
            resourceType: details.resourceType || 'other',
            fromCache: Boolean(details.fromCache),
            durationMs,
            failed: typeof details.statusCode === 'number' ? details.statusCode >= 400 : false,
            error: '',
            tabId: info.tabId,
            pageUrl: info.pageUrl
          };
          this._recordNetwork(entry);
        } catch (_) {}
      });
    } catch (_) {}

    try {
      ses.webRequest.onErrorOccurred(filter, (details) => {
        try {
          if (details.id !== undefined) this._requestStarts.delete(details.id);
          const info = tabInfoFor(details);
          const entry = {
            timestamp: new Date().toISOString(),
            method: details.method || 'GET',
            url: details.url || '',
            statusCode: 0,
            resourceType: details.resourceType || 'other',
            fromCache: false,
            durationMs: 0,
            failed: true,
            error: details.error || 'NETWORK_ERROR',
            tabId: info.tabId,
            pageUrl: info.pageUrl
          };
          this._recordNetwork(entry);
        } catch (_) {}
      });
    } catch (_) {}
  }

  _recordNetwork(entry) {
    this._pushBounded(this.networkLogs, entry, this.maxNetwork);
    if (this.contextProvider) {
      this.contextProvider.captureNetworkActivity(
        { method: entry.method, url: entry.url },
        { status: entry.statusCode || entry.error || 'failed', success: !entry.failed },
        entry.durationMs || 0
      );
    }
  }

  /**
   * Record a console message that came from outside a webpage (e.g. the agent itself).
   */
  recordConsole(level, message, metadata = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      level: normalizeConsoleLevel(level),
      message: String(message || '').slice(0, 1000),
      source: metadata.source || 'browser',
      line: 0,
      tabId: metadata.tabId || null,
      pageUrl: metadata.pageUrl || ''
    };
    this._pushBounded(this.consoleLogs, entry, this.maxConsole);
    if (this.contextProvider) {
      this.contextProvider.captureConsoleLogs(entry.level, entry.message, metadata);
    }
    return entry;
  }

  getConsoleLogs({ limit = 50, level = null, tabId = null } = {}) {
    let logs = this.consoleLogs;
    if (level) {
      const want = normalizeConsoleLevel(level);
      logs = logs.filter(l => l.level === want);
    }
    if (tabId) logs = logs.filter(l => l.tabId === tabId);
    return logs.slice(-Math.max(1, Number(limit) || 50));
  }

  getNetworkLogs({ limit = 50, filter = null, failedOnly = false, tabId = null } = {}) {
    let logs = this.networkLogs;
    if (failedOnly) logs = logs.filter(l => l.failed);
    if (tabId) logs = logs.filter(l => l.tabId === tabId);
    if (filter) {
      const needle = String(filter).toLowerCase();
      logs = logs.filter(l => (l.url || '').toLowerCase().includes(needle) || (l.resourceType || '').toLowerCase().includes(needle));
    }
    return logs.slice(-Math.max(1, Number(limit) || 50));
  }

  getSummary() {
    const consoleCounts = { debug: 0, info: 0, warn: 0, error: 0 };
    for (const l of this.consoleLogs) consoleCounts[l.level] = (consoleCounts[l.level] || 0) + 1;
    const failed = this.networkLogs.filter(r => r.failed).length;
    const durations = this.networkLogs.map(r => r.durationMs).filter(d => d > 0);
    const avgDurationMs = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
    return {
      consoleTotal: this.consoleLogs.length,
      consoleByLevel: consoleCounts,
      networkTotal: this.networkLogs.length,
      networkFailed: failed,
      networkAvgDurationMs: avgDurationMs,
      tabsMeasured: this.performance.size
    };
  }

  /**
   * Measure the live page inside a tab's webContents. Returns null when the tab
   * has no readable renderer (internal pages, destroyed tabs, mocks).
   */
  async measurePage(tab) {
    if (!tab || !tab.id) return null;
    const wc = tab.view && tab.view.webContents;
    if (!wc || typeof wc.executeJavaScript !== 'function') return null;
    if (typeof wc.isDestroyed === 'function' && wc.isDestroyed()) return null;
    if (typeof tab.url === 'string' && tab.url.startsWith('adion://')) return null;

    const script = `(() => {
      const nav = (performance.getEntriesByType && performance.getEntriesByType('navigation') && performance.getEntriesByType('navigation')[0]) || null;
      const resources = (performance.getEntriesByType && performance.getEntriesByType('resource')) || [];
      let transferBytes = 0;
      for (const r of resources) transferBytes += (r.transferSize || 0);
      const mem = performance.memory ? {
        usedJSHeapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2),
        totalJSHeapMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(2),
        jsHeapLimitMB: +(performance.memory.jsHeapSizeLimit / 1048576).toFixed(2)
      } : null;
      const round = (v) => Math.round(v || 0);
      return {
        url: location.href,
        title: document.title,
        domNodes: document.getElementsByTagName('*').length,
        resourceCount: resources.length,
        resourceTransferKB: Math.round(transferBytes / 1024),
        loadEventMs: nav ? round(nav.loadEventEnd || nav.loadEventStart) : 0,
        domContentLoadedMs: nav ? round(nav.domContentLoadedEventEnd) : 0,
        ttfbMs: nav ? round(nav.responseStart) : 0,
        durationMs: nav ? round(nav.duration) : 0,
        memory: mem,
        measuredAt: new Date().toISOString()
      };
    })()`;

    try {
      const result = await Promise.race([
        wc.executeJavaScript(script),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500))
      ]);
      if (!result || typeof result !== 'object') return null;
      const snapshot = { tabId: tab.id, tabTitle: tab.title || result.title || '', ...result };
      this.performance.set(tab.id, snapshot);
      if (this.performance.size > 30) {
        const oldest = this.performance.keys().next().value;
        this.performance.delete(oldest);
      }
      if (this.contextProvider && typeof this.contextProvider.updatePerformance === 'function') {
        this.contextProvider.updatePerformance(snapshot);
      }
      return snapshot;
    } catch (_) {
      return null;
    }
  }

  async refreshPerformance(tab) {
    return this.measurePage(tab);
  }

  getPerformanceSummary() {
    const snapshots = Array.from(this.performance.values());
    return {
      measuredTabs: snapshots.length,
      latest: snapshots[snapshots.length - 1] || null,
      process: {
        rssMB: Math.round(process.memoryUsage().rss / 1048576),
        heapUsedMB: Math.round(process.memoryUsage().heapUsed / 1048576),
        uptimeSec: Math.round(process.uptime()),
        node: process.version
      }
    };
  }

  clear() {
    this.consoleLogs = [];
    this.networkLogs = [];
    this.performance.clear();
    this._requestStarts.clear();
  }
}

module.exports = BrowserTelemetry;
