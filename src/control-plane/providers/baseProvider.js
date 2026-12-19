/**
 * Adion Browse - Abstract Base AI Model Provider
 */

const { parsePlanResponse, planFromToolCalls } = require('../actionPlan');
const { coalesceMessages } = require('../conversationWindow');

class BaseProvider {
  constructor(options = {}) {
    this.name = options.name || 'base';
    this.displayName = options.displayName || 'Base Provider';
    this.apiKey = options.apiKey || '';
    this.apiUrl = options.apiUrl || '';
    this.model = options.model || '';
    this.supportsNativeTools = false;
    this.fetchFn = globalThis.fetch || (typeof require !== 'undefined' ? require('cross-fetch') : null);
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiUrl);
  }

  /**
   * Fetch helper that composes caller cancellation with a per-request timeout.
   */
  async fetchWithTimeout(url, init = {}, timeoutMs = 0) {
    const controller = new AbortController();
    const parentSignal = init.signal;
    const abortFromParent = () => {
      if (!controller.signal.aborted) controller.abort(parentSignal?.reason || new Error('aborted'));
    };
    if (parentSignal?.aborted) abortFromParent();
    else parentSignal?.addEventListener?.('abort', abortFromParent, { once: true });

    let timer = null;
    if (Number(timeoutMs) > 0) {
      timer = setTimeout(() => {
        if (!controller.signal.aborted) controller.abort(new Error('timed out'));
      }, Number(timeoutMs));
    }

    try {
      return await this.fetchFn(url, { ...init, signal: controller.signal });
    } finally {
      if (timer) clearTimeout(timer);
      parentSignal?.removeEventListener?.('abort', abortFromParent);
    }
  }

  /**
   * Context budget advertised to the planner so history trimming adapts to the
   * active model instead of hardcoding one small window for every provider.
   */
  getContextBudget() {
    const defaults = {
      mercury: 128000,
      groq: 32768,
      openai: 128000,
      anthropic: 200000,
      gemini: 128000,
      custom: 128000,
      freemodel: 128000
    };
    const maxContextTokens = Number(this.contextWindowTokens) > 0
      ? Number(this.contextWindowTokens)
      : (defaults[this.name] || 32768);
    return {
      maxContextTokens,
      reservedOutputTokens: 2048
    };
  }

  setApiKey(key) {
    this.apiKey = String(key || '').trim();
  }

  setModel(model) {
    this.model = String(model || '').trim();
  }

  setApiUrl(url) {
    this.apiUrl = String(url || '').trim();
  }

  /**
   * Plan browser actions using this provider
   * Subclasses must implement this.
   */
  async plan(prompt, systemPrompt, options = {}) {
    throw new Error(`Provider ${this.name} must implement plan() method`);
  }

  /**
   * Conversational chat completion without JSON action schemas.
   * Direct human-facing dialogue between user and assistant.
   * Default implementation supports standard OpenAI-compatible endpoints.
   */
  async chat(prompt, systemPrompt = 'You are Adion Copilot, the intelligent AI assistant in Adion Browse. Communicate directly, warmly, and helpfully with the user in natural language.', options = {}) {
    if (!this.isConfigured()) {
      throw new Error(`Provider ${this.displayName} is not configured`);
    }

    const modelToUse = options.model || this.model;
    const rawHistory = Array.isArray(options.history) ? options.history : [];
    const formattedHistory = rawHistory.map(h => {
      if (h.role && h.content) return h;
      return [
        h.user ? { role: 'user', content: h.user } : null,
        h.agent ? { role: 'assistant', content: h.agent } : null
      ].filter(Boolean);
    }).flat();

    const userContent = typeof options.imageDataUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(options.imageDataUrl)
      ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: options.imageDataUrl } }
        ]
      : prompt;
    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.coalesceMessages(formattedHistory),
      { role: 'user', content: userContent }
    ];

    const payload = {
      model: modelToUse,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens || 1000
    };

    console.log(`[${this.displayName}] Conversational chat querying ${modelToUse}...`);

    const headers = {
      'Content-Type': 'application/json'
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    let targetUrl = (this.apiUrl || '').trim();
    if ((this.name === 'custom' || this.name === 'freemodel') && targetUrl &&
        !targetUrl.endsWith('/chat/completions') && !targetUrl.endsWith('/completions')) {
      targetUrl = targetUrl.replace(/\/+$/, '') + '/chat/completions';
    }
    const res = await this.fetchFn(targetUrl, {
      method: 'POST',
      signal: options.signal,
      headers,
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`${this.displayName} chat error ${res.status}: ${errBody}`);
    }

    const data = await res.json();
    const rawContent = data.choices?.[0]?.message?.content || data.response || '';
    return rawContent.trim();
  }

  /**
   * Merge consecutive same-role turns so the history stays valid for
   * providers that require strict user/assistant alternation.
   */
  coalesceMessages(messages) {
    return coalesceMessages(messages);
  }

  /**
   * OpenAI-style message list: system, prior conversation turns, current task.
   */
  conversationMessages(systemPrompt, prompt, history = []) {
    return [
      { role: 'system', content: systemPrompt + '\nRespond strictly with RAW JSON format. No markdown, no prose.' },
      ...this.coalesceMessages(history),
      { role: 'user', content: prompt }
    ];
  }

  /**
   * Flatten prior turns into text for single-prompt endpoints
   * (reasoning models, local completion endpoints).
   */
  historyTranscript(history = []) {
    const turns = this.coalesceMessages(history);
    if (turns.length === 0) return '(no earlier turns)';
    return turns.map(turn => `${turn.role === 'assistant' ? 'Assistant' : 'User'}: ${turn.content}`).join('\n');
  }

  /**
   * Native OpenAI-compatible tool calls are appended after the current user
   * turn. Keep these messages verbatim (especially tool_call_id) rather than
   * coalescing them into ordinary conversation text.
   */
  planningMessages(systemPrompt, prompt, options = {}) {
    const messages = this.conversationMessages(systemPrompt, prompt, options.history || []);
    const toolMessages = Array.isArray(options.toolMessages) ? options.toolMessages : [];
    for (const message of toolMessages) {
      if (!message || !['assistant', 'tool'].includes(message.role)) continue;
      if (message.role === 'assistant' && !Array.isArray(message.tool_calls)) continue;
      if (message.role === 'tool' && !message.tool_call_id) continue;
      messages.push(message);
    }
    return messages;
  }

  /** Add native function tools only when the caller explicitly enabled them. */
  applyNativeTools(payload, options = {}) {
    if (!Array.isArray(options.tools) || options.tools.length === 0) return payload;
    payload.tools = options.tools;
    payload.tool_choice = options.toolChoice || 'auto';
    // OpenAI-compatible providers generally reject JSON response mode together
    // with function calls. Tool schemas already constrain the returned shape.
    delete payload.response_format;
    return payload;
  }

  /** Prefer a provider's native function calls when present; otherwise parse JSON. */
  parsePlanChoice(choice, rawContent = '') {
    const message = choice?.message || {};
    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
      const plan = planFromToolCalls(message);
      if (plan) return plan;
    }
    return this.parseJSONResponse(rawContent || message.content || '');
  }

  /**
   * Robust JSON response parser with repair and plan normalization.
   */
  parseJSONResponse(rawContent) {
    return parsePlanResponse(rawContent);
  }
}

module.exports = BaseProvider;
