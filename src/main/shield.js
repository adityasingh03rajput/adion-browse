const { ElectronBlocker } = require('@ghostery/adblocker-electron');
const store = require('./store');
const { URL } = require('url');

class AdionShieldEngine {
  constructor() {
    this.blocker = null;
    this.tabStats = new Map(); // tabId -> { domain: string, blockedCount: number, blockedUrls: [] }
    this.onBlockedCallback = null;
  }

  async init(session) {
    try {
      if (this.blocker) {
        // Blocker already loaded — just attach this session (e.g. profile partitions)
        this.attachSession(session);
        return;
      }
      console.log('[Adion Shields] Initializing tracker & ad blocking engine...');
      this.blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch);

      // Enable in the provided session
      this.attachSession(session);

      // Listen for blocked requests
      this.blocker.on('request-blocked', (request) => {
        this.handleBlockedRequest(request);
      });

      console.log('[Adion Shields] Shields engine active with EasyList & Ghostery databases.');
    } catch (err) {
      console.error('[Adion Shields] Failed to initialize blocker:', err);
      this.setupCustomRules(session);
    }
  }

  /** Attach blocking + custom rules to an additional session (profile partition). */
  attachSession(session) {
    if (!session) return;
    // Electron permits only one listener per webRequest event. Install one
    // pipeline per session instead of overwriting Ghostery's listener.
    this.setupCustomRules(session);
  }

  setupCustomRules(session) {
    if (!session) return;

    // Custom filtering for HTTPS upgrade & Script blocking
    session.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
      const { url, resourceType, webContentsId } = details;

      // Handle HTTPS upgrade
      if (store.getSetting('upgradeHttps') && url.startsWith('http://')) {
        try {
          const parsed = new URL(url);
          const hostname = parsed.hostname.toLowerCase();
          const loopback = hostname === 'localhost' || hostname.endsWith('.localhost') ||
            hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname);
          if (!loopback) {
            parsed.protocol = 'https:';
            return callback({ redirectURL: parsed.href });
          }
        } catch (_) {}
      }

      // Check per-site shield status against the TOP-LEVEL page: a tracker is
      // fetched from a third-party host, so keying policy off the request host
      // silently ignored the user's per-site choice.
      try {
        const parsed = new URL(url);
        let domain = parsed.hostname;
        try {
          const topUrl = this.siteResolver ? this.siteResolver(details.webContentsId) : '';
          if (topUrl) domain = new URL(topUrl).hostname;
        } catch (_) {}
        const siteConfig = store.getSiteShield(domain);

        // If scripts are blocked for this domain and resource is script
        if (siteConfig && siteConfig.blockScripts && (resourceType === 'script' || resourceType === 'mainFrame')) {
          if (resourceType === 'script') {
            this.recordBlocked(webContentsId, domain, url);
            return callback({ cancel: true });
          }
        }
      } catch (e) {
        // invalid url, pass through
      }

      // Delegate to Ghostery after the custom rules, honoring the site and
      // global switches. The callback is owned by exactly one branch.
      let enabled = false;
      try {
        const topUrl = resourceType === 'mainFrame' ? url :
          (this.siteResolver && this.siteResolver(webContentsId)) || details.referrer || url;
        const domain = new URL(topUrl).hostname;
        enabled = store.getSiteShield(domain).enabled && store.getSetting('blockTrackersAndAds');
      } catch (_) {}
      if (enabled && this.blocker) return this.blocker.onBeforeRequest(details, callback);
      callback({});
    });
  }

  handleBlockedRequest(request) {
    try {
      const url = request.url || '';
      const tabId = request.tabId || 0;
      let domain = '';
      try {
        domain = new URL(url).hostname;
      } catch (e) { }

      this.recordBlocked(tabId, domain, url);
    } catch (e) {
      console.error('Error handling blocked request:', e);
    }
  }

  recordBlocked(tabId, domain, url) {
    store.recordBlocked(1);

    if (tabId) {
      const stats = this.tabStats.get(tabId) || { domain, blockedCount: 0, blockedUrls: [] };
      stats.blockedCount += 1;
      if (stats.blockedUrls.length < 50) {
        stats.blockedUrls.push(url);
      }
      this.tabStats.set(tabId, stats);

      if (this.onBlockedCallback) {
        this.onBlockedCallback(tabId, stats);
      }
    }
  }

  resetTabStats(tabId, domain = '') {
    this.tabStats.set(tabId, { domain, blockedCount: 0, blockedUrls: [] });
    if (this.onBlockedCallback) {
      this.onBlockedCallback(tabId, this.tabStats.get(tabId));
    }
  }

  getTabStats(tabId) {
    return this.tabStats.get(tabId) || { domain: '', blockedCount: 0, blockedUrls: [] };
  }

  cleanTab(tabId) {
    this.tabStats.delete(tabId);
  }

  onBlocked(callback) {
    this.onBlockedCallback = callback;
  }

  /**
   * Provide a webContentsId -> top-level page URL resolver so shield policy is
   * evaluated for the site the user is actually on.
   */
  setSiteResolver(fn) {
    this.siteResolver = typeof fn === 'function' ? fn : null;
  }
}

module.exports = new AdionShieldEngine();

