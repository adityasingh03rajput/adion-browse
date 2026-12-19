/**
 * Adion Browse - Anthropic / Claude 3rd-Party Provider
 * Supports claude-3-5-sonnet, claude-3-5-haiku, claude-3-opus via Anthropic Messages API.
 */

const BaseProvider = require('./baseProvider');

class AnthropicProvider extends BaseProvider {
  constructor(options = {}) {
    super({
      name: 'anthropic',
      displayName: 'Claude / Anthropic',
      apiKey: options.apiKey || process.env.ANTHROPIC_API_KEY || '',
      apiUrl: options.apiUrl || process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages',
      model: options.model || process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022'
    });

    this.supportedModels = [
      'claude-3-5-sonnet-20241022',
      'claude-3-5-haiku-20241022',
      'claude-3-opus-20240229'
    ];
    // Opt-in prompt caching (ADION_PROMPT_CACHE=1 or options.promptCaching).
    // The system prompt is static, so an ephemeral cache breakpoint is safe.
    this.promptCaching = options.promptCaching === true ||
      ['1', 'true'].includes(String(process.env.ADION_PROMPT_CACHE || '').toLowerCase());
  }

  systemBlocks(systemPrompt, enabled) {
    if (!enabled) return systemPrompt;
    return [{
      type: 'text',
      text: systemPrompt,
      cache_control: { type: 'ephemeral' }
    }];
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  async plan(prompt, systemPrompt, options = {}) {
    if (!this.isConfigured()) {
      throw new Error('Anthropic API key is not configured');
    }

    const modelToUse = options.model || this.model || 'claude-3-5-sonnet-20241022';

    const payload = {
      model: modelToUse,
      max_tokens: 1600,
      system: this.systemBlocks(systemPrompt + '\nYou MUST respond strictly with raw JSON matching the required schema. Do NOT include markdown code blocks or explanations.', this.promptCaching || options.promptCaching === true),
      messages: [
        ...this.coalesceMessages(options.history).map((turn) => ({
          role: turn.role === 'assistant' ? 'assistant' : 'user',
          content: turn.content
        })),
        {
          role: 'user',
          content: prompt + '\n\nOutput strictly valid JSON only.'
        }
      ],
      temperature: 0.1
    };

    console.log(`[AnthropicProvider] Querying ${modelToUse}...`);

    const res = await this.fetchFn(this.apiUrl, {
      method: 'POST',
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Anthropic API error ${res.status}: ${errBody}`);
    }

    const data = await res.json();
    const rawContent = data.content?.[0]?.text || '';
    const parsed = this.parseJSONResponse(rawContent);

    if (!parsed || (!parsed.thought && !Array.isArray(parsed.actions))) {
      throw new Error(`Claude returned invalid plan schema: ${rawContent.slice(0, 100)}`);
    }

    if (!Array.isArray(parsed.actions)) {
      parsed.actions = [];
    }

    return parsed;
  }

  async chat(prompt, systemPrompt = 'You are Adion Copilot, the intelligent AI assistant in Adion Browse. Communicate directly, warmly, and helpfully with the user in natural language.', options = {}) {
    if (!this.isConfigured()) {
      throw new Error('Anthropic API key is not configured');
    }

    const modelToUse = options.model || this.model || 'claude-3-5-sonnet-20241022';
    const rawHistory = Array.isArray(options.history) ? options.history : [];
    const formattedHistory = rawHistory.map(h => {
      if (h.role && h.content) return h;
      return [
        h.user ? { role: 'user', content: h.user } : null,
        h.agent ? { role: 'assistant', content: h.agent } : null
      ].filter(Boolean);
    }).flat();

    const payload = {
      model: modelToUse,
      max_tokens: options.maxTokens || 1000,
      system: this.systemBlocks(systemPrompt, this.promptCaching || options.promptCaching === true),
      messages: [
        ...this.coalesceMessages(formattedHistory).map((turn) => ({
          role: turn.role === 'assistant' ? 'assistant' : 'user',
          content: turn.content
        })),
        { role: 'user', content: prompt }
      ],
      temperature: options.temperature ?? 0.7
    };

    console.log(`[AnthropicProvider] Conversational chat querying ${modelToUse}...`);

    const res = await this.fetchFn(this.apiUrl, {
      method: 'POST',
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Claude chat error ${res.status}: ${errBody}`);
    }

    const data = await res.json();
    const rawContent = data.content?.[0]?.text || '';
    return rawContent.trim();
  }
}

module.exports = AnthropicProvider;

