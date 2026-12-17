/**
 * Adion Browse — Agent API
 * Headless Chromium via Puppeteer-core + AI command execution.
 * Works on Render.com (no display needed).
 */

'use strict';

const puppeteer = require('puppeteer-core');
const fetch = require('cross-fetch');

// Find system Chromium on Linux (Render), fallback to env override
function findChromium() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  if (process.env.PUPPETEER_EXECUTABLE_PATH) return process.env.PUPPETEER_EXECUTABLE_PATH;

  // Render.com ships Chromium at these paths
  const candidates = [
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/snap/bin/chromium',
    '/usr/local/bin/chromium',
  ];

  const fs = require('fs');
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }

  return null; // Will install via puppeteer if null
}

class AgentAPI {
  constructor(wss) {
    this.wss   = wss;       // WebSocketServer for broadcasting
    this.browser = null;
    this.pages   = new Map(); // tabId → Puppeteer Page
    this.tabMeta = new Map(); // tabId → { url, title, id }
    this.activeTabId = null;
    this.tabCounter  = 0;
    this.busy = false;
    this.conversationHistory = [];

    // Model config — read from environment
    this.modelConfig = {
      provider:  process.env.AI_PROVIDER || 'freemodel',
      apiKey:    process.env.FREEMODEL_API_KEY || process.env.OPENAI_API_KEY || process.env.GROQ_API_KEY || '',
      apiUrl:    process.env.FREEMODEL_API_URL || 'https://freemodel.in/v1',
      model:     process.env.FREEMODEL_MODEL  || 'deepseek-v4.1-flash',
    };

    // Override with Groq if specifically configured
    if (process.env.GROQ_API_KEY && (!process.env.AI_PROVIDER || process.env.AI_PROVIDER === 'groq')) {
      this.modelConfig = {
        provider: 'groq',
        apiKey:   process.env.GROQ_API_KEY,
        apiUrl:   process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions',
        model:    process.env.GROQ_MODEL    || 'llama-3.3-70b-versatile',
      };
    }
  }

  // ── Init ─────────────────────────────────────────────────────────────────
  async init() {
    console.log('[AgentAPI] Initialising headless Chromium...');

    const executablePath = findChromium();

    const launchArgs = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-software-rasterizer',
      '--disable-extensions',
      '--no-first-run',
      '--no-zygote',
      '--single-process',       // Required on constrained Render instances
      '--disable-background-networking',
      '--disable-default-apps',
      '--disable-sync',
      '--metrics-recording-only',
      '--mute-audio',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--disable-translate',
    ];

    const launchOpts = {
      headless: 'new',
      args: launchArgs,
      defaultViewport: { width: 1280, height: 800 },
      ignoreHTTPSErrors: true,
      timeout: 60000,
    };

    if (executablePath) {
      launchOpts.executablePath = executablePath;
      console.log(`[AgentAPI] Using Chromium: ${executablePath}`);
    } else {
      // Let puppeteer-core download its bundled Chrome
      console.log('[AgentAPI] No system Chromium found — using puppeteer-core bundled Chrome');
      delete launchOpts.executablePath;
    }

    try {
      this.browser = await puppeteer.launch(launchOpts);
      console.log('[AgentAPI] ✅ Headless Chromium launched');

      // Open initial tab
      const initialPage = await this.browser.newPage();
      await this._setupPage(initialPage);
      const tabId = this._registerPage(initialPage);
      await this._safeNavigate(initialPage, 'https://www.google.com');
      this.activeTabId = tabId;

      this.broadcast({ type: 'ready', status: this.getStatus() });
      console.log('[AgentAPI] ✅ Initial tab ready — agent online');
    } catch (err) {
      console.error('[AgentAPI] ❌ Chromium launch failed:', err.message);
      console.log('[AgentAPI] Running in no-browser mode (AI-only responses)');
      this.browser = null;
      this.broadcast({ type: 'ready', status: this.getStatus() });
    }
  }

  // ── Page setup ───────────────────────────────────────────────────────────
  async _setupPage(page) {
    // Block heavy resources for performance on constrained server
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const type = req.resourceType();
      if (['font', 'media'].includes(type)) {
        req.abort();
      } else {
        req.continue();
      }
    });

    // Track navigation
    page.on('framenavigated', async (frame) => {
      if (frame !== page.mainFrame()) return;
      const url   = page.url();
      const title = await page.title().catch(() => url);
      const tabId = this._getTabId(page);
      if (tabId) {
        this.tabMeta.set(tabId, { id: tabId, url, title });
        this.broadcast({ type: 'tab-updated', tabId, url, title });
      }
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        this.broadcast({ type: 'console', level: 'error', message: msg.text() });
      }
    });
  }

  _registerPage(page) {
    const tabId = `tab_${++this.tabCounter}`;
    this.pages.set(tabId, page);
    this.tabMeta.set(tabId, { id: tabId, url: 'about:blank', title: 'New Tab' });
    return tabId;
  }

  _getTabId(page) {
    for (const [id, p] of this.pages.entries()) {
      if (p === page) return id;
    }
    return null;
  }

  _activePage() {
    if (!this.activeTabId) return null;
    return this.pages.get(this.activeTabId) || null;
  }

  async _safeNavigate(page, url) {
    try {
      if (!url.startsWith('http')) url = `https://${url}`;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      return { success: true, url: page.url() };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // ── Public API ───────────────────────────────────────────────────────────
  async navigate(url) {
    const page = this._activePage();
    if (!page) throw new Error('No active tab');
    const result = await this._safeNavigate(page, url);
    this.broadcast({ type: 'navigated', ...result });
    return result;
  }

  async newTab(url) {
    if (!this.browser) throw new Error('Browser not running');
    const page = await this.browser.newPage();
    await this._setupPage(page);
    const tabId = this._registerPage(page);
    this.activeTabId = tabId;
    if (url) await this._safeNavigate(page, url);
    this.broadcast({ type: 'tab-created', tabId, url: page.url() });
    return { tabId, url: page.url() };
  }

  async screenshot() {
    const page = this._activePage();
    if (!page) {
      // Return a placeholder PNG if no browser
      return Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      );
    }
    return page.screenshot({ type: 'png', fullPage: false });
  }

  getTabs() {
    return Array.from(this.tabMeta.values());
  }

  getStatus() {
    return {
      ready:        Boolean(this.browser),
      browserMode:  this.browser ? 'headless-chromium' : 'ai-only',
      busy:         this.busy,
      tabCount:     this.pages.size,
      activeTabId:  this.activeTabId,
      activeUrl:    this.activeTabId ? this.tabMeta.get(this.activeTabId)?.url : null,
      uptime:       process.uptime(),
    };
  }

  // ── AI Command ───────────────────────────────────────────────────────────
  async runCommand(command, tabId) {
    if (this.busy) {
      return { error: 'Agent is busy — please wait', busy: true };
    }
    this.busy = true;
    this.broadcast({ type: 'agent-start', command });

    try {
      // Get page context
      let pageContext = { url: 'about:blank', title: 'New Tab', text: '' };
      const page = tabId ? this.pages.get(tabId) : this._activePage();
      if (page) {
        try {
          pageContext.url   = page.url();
          pageContext.title = await page.title();
          pageContext.text  = await page.evaluate(() =>
            document.body?.innerText?.slice(0, 2000) || ''
          ).catch(() => '');
        } catch (_) {}
      }

      // Build AI plan
      const plan = await this._planActions(command, pageContext);
      this.broadcast({ type: 'agent-thought', thought: plan.thought });

      // Execute actions
      const results = [];
      for (const action of (plan.actions || [])) {
        this.broadcast({ type: 'agent-action', action });
        const r = await this._executeAction(action, page);
        results.push(r);
        this.broadcast({ type: 'agent-result', action, result: r });
        if (!r.success && r.stop) break;
      }

      // Store in history
      this.conversationHistory.push({ role: 'user',      content: command });
      this.conversationHistory.push({ role: 'assistant', content: plan.thought });
      if (this.conversationHistory.length > 40) {
        this.conversationHistory = this.conversationHistory.slice(-40);
      }

      const response = {
        success: true,
        thought: plan.thought,
        actions: results,
        url:     page ? page.url() : null,
      };
      this.broadcast({ type: 'agent-done', ...response });
      return response;

    } catch (err) {
      const errResp = { success: false, error: err.message };
      this.broadcast({ type: 'agent-error', error: err.message });
      return errResp;
    } finally {
      this.busy = false;
    }
  }

  // ── AI planning ──────────────────────────────────────────────────────────
  async _planActions(command, pageContext) {
    const history = this.conversationHistory.slice(-10);

    const systemPrompt = `You are Adion — an autonomous AI web browser agent.
You can control a headless Chromium browser to navigate, interact with, and extract information from websites.

Available actions (return as JSON array in "actions" field):
- { "type": "NAVIGATE", "url": "https://..." }
- { "type": "CLICK", "selector": "CSS selector or text" }
- { "type": "TYPE", "selector": "CSS selector", "text": "text to type" }
- { "type": "SCROLL", "direction": "down" | "up", "amount": 500 }
- { "type": "EXTRACT", "query": "what to extract from page" }
- { "type": "WAIT", "ms": 1000 }
- { "type": "ANSWER", "text": "direct answer (no browser action needed)" }

Rules:
- Always respond with valid JSON: { "thought": "...", "actions": [...], "goalAccomplished": true/false }
- Keep "thought" to 1-2 sentences explaining what you will do.
- For simple questions, use ANSWER with no other actions.
- Never hallucinate URLs — use real, known URLs.
- Max 5 actions per plan.`;

    const userMessage = `Current page: ${pageContext.url}
Page title: ${pageContext.title}
Page content (first 2000 chars): ${pageContext.text || '(empty)'}

User command: "${command}"

Respond with a JSON action plan.`;

    try {
      const payload = {
        model: this.modelConfig.model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: userMessage }
        ],
        max_tokens: 800,
        temperature: 0.3,
        response_format: { type: 'json_object' }
      };

      const response = await fetch(this.modelConfig.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${this.modelConfig.apiKey}`,
        },
        body: JSON.stringify(payload),
        timeout: 30000,
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Model API error ${response.status}: ${errText.slice(0, 200)}`);
      }

      const data = await response.json();
      const raw  = data?.choices?.[0]?.message?.content || '{}';

      let plan;
      try { plan = JSON.parse(raw); } catch {
        // Extract JSON from markdown code block if wrapped
        const match = raw.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
        plan = match ? JSON.parse(match[1]) : { thought: raw, actions: [] };
      }

      return {
        thought:          plan.thought          || 'Processing your request...',
        actions:          Array.isArray(plan.actions) ? plan.actions : [],
        goalAccomplished: plan.goalAccomplished  ?? false,
      };

    } catch (err) {
      console.error('[AgentAPI] Model error:', err.message);
      return {
        thought:          `I encountered an error: ${err.message}`,
        actions:          [],
        goalAccomplished: false,
      };
    }
  }

  // ── Action execution ─────────────────────────────────────────────────────
  async _executeAction(action, page) {
    if (!page) {
      // No browser — handle ANSWER type or return
      if (action.type === 'ANSWER') {
        return { success: true, type: 'ANSWER', answer: action.text };
      }
      return { success: false, error: 'No browser available', type: action.type };
    }

    try {
      switch (action.type) {
        case 'NAVIGATE': {
          const url = action.url?.startsWith('http') ? action.url : `https://${action.url}`;
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
          return { success: true, type: 'NAVIGATE', url: page.url() };
        }

        case 'CLICK': {
          const sel = action.selector;
          // Try CSS selector, then text match
          let clicked = false;
          try {
            await page.click(sel, { timeout: 5000 });
            clicked = true;
          } catch {
            // Try finding by text
            clicked = await page.evaluate((text) => {
              const el = Array.from(document.querySelectorAll('a,button,[role=button],input[type=submit]'))
                .find(e => e.textContent?.trim().toLowerCase().includes(text.toLowerCase()));
              if (el) { el.click(); return true; }
              return false;
            }, sel);
          }
          return { success: clicked, type: 'CLICK', selector: sel };
        }

        case 'TYPE': {
          await page.focus(action.selector).catch(() => {});
          await page.type(action.selector, action.text || '', { delay: 30 });
          return { success: true, type: 'TYPE' };
        }

        case 'SCROLL': {
          const amount = action.direction === 'up' ? -(action.amount || 400) : (action.amount || 400);
          await page.evaluate((y) => window.scrollBy(0, y), amount);
          return { success: true, type: 'SCROLL' };
        }

        case 'EXTRACT': {
          const text = await page.evaluate(() =>
            document.body?.innerText?.slice(0, 3000) || ''
          );
          return { success: true, type: 'EXTRACT', text };
        }

        case 'WAIT': {
          await new Promise(r => setTimeout(r, Math.min(action.ms || 1000, 5000)));
          return { success: true, type: 'WAIT' };
        }

        case 'ANSWER': {
          return { success: true, type: 'ANSWER', answer: action.text };
        }

        default:
          return { success: false, type: action.type, error: 'Unknown action type' };
      }
    } catch (err) {
      return { success: false, type: action.type, error: err.message };
    }
  }

  // ── Broadcast to all WS clients ──────────────────────────────────────────
  broadcast(data) {
    if (!this.wss) return;
    const msg = JSON.stringify(data);
    this.wss.clients.forEach((ws) => {
      if (ws.readyState === 1) {
        try { ws.send(msg); } catch (_) {}
      }
    });
  }

  // ── Cleanup ──────────────────────────────────────────────────────────────
  async destroy() {
    try {
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
      }
    } catch (_) {}
  }
}

module.exports = AgentAPI;
