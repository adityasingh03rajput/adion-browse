/**
 * Adion Browse - Groq Zero-Cost Default Provider
 * High-speed LPU inference with resilient exponential backoff and rotation across verified models:
 * openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b, allam-2-7b.
 */

const BaseProvider = require('./baseProvider');

class GroqProvider extends BaseProvider {
  constructor(options = {}) {
    super({
      name: 'groq',
      displayName: 'Groq Cloud (Default Zero-Cost)',
      apiKey: options.apiKey || process.env.GROQ_API_KEY || '',
      apiUrl: options.apiUrl || process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions',
      model: options.model || process.env.GROQ_MODEL || 'openai/gpt-oss-120b'
    });

    this.supportsNativeTools = true;
    this.zeroCostCandidates = [
      this.model || 'openai/gpt-oss-120b',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'qwen/qwen3.8-27b',
      'allam-2-7b'
    ].filter((m, idx, arr) => arr.indexOf(m) === idx);
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  async plan(prompt, systemPrompt, options = {}) {
    if (!this.isConfigured()) {
      throw new Error('Groq API key is not configured');
    }

    // Always include the zero-cost candidates: a pinned model
    // (allowModelFallback === false) still rotates to them on HTTP 429,
    // because each Groq model has an independent rate-limit bucket.
    const candidates = [
      options.model || this.model,
      ...this.zeroCostCandidates
    ].filter(Boolean).filter((m, idx, arr) => arr.indexOf(m) === idx);

    const maxRetries = candidates.length;
    const baseDelayMs = 400;
    let lastError = null;

    // If every candidate is cooling down after rate limits, wait for the
    // earliest recovery instead of burning through the loop in milliseconds.
    if (!this._cooldown) this._cooldown = new Map();
    const available = candidates.filter(m => (this._cooldown.get(m) || 0) <= Date.now());
    if (available.length === 0) {
      const earliest = Math.min(...candidates.map(m => this._cooldown.get(m) || Date.now()));
      const waitMs = Math.max(0, Math.min(earliest - Date.now(), 1500));
      if (waitMs > 0) await new Promise(r => setTimeout(r, waitMs));
      this._cooldown.clear();
    }

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const candidateModel = candidates[attempt % candidates.length];
      if (this._cooldown && (this._cooldown.get(candidateModel) || 0) > Date.now()) continue;

      try {
        const userPromptWithJson = prompt.includes('JSON') || prompt.includes('json')
          ? prompt
          : prompt + '\n\nOutput strictly as a valid RAW JSON object.';

        const payload = this.applyNativeTools({
          model: candidateModel,
          messages: this.planningMessages(
            systemPrompt + '\nRespond strictly with RAW JSON format. No markdown, no prose.',
            userPromptWithJson,
            options
          ),
          response_format: { type: 'json_object' },
          temperature: 0.1,
          max_tokens: 1400
        }, options);

        const res = await this.fetchFn(this.apiUrl, {
          method: 'POST',
          signal: options.signal,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`
          },
          body: JSON.stringify(payload)
        }).catch(err => {
          lastError = err;
          return null;
        });

        if (res && res.ok) {
          const data = await res.json();
          const choice = data.choices?.[0];
          const rawContent = choice?.message?.content || '';
          const parsed = this.parsePlanChoice(choice, rawContent);
          // If model returned a refusal (e.g. "I'm sorry, but I can't help with that") with 0 actions, failover to next candidate model
          const thoughtLower = (parsed?.thought || '').toLowerCase();
          const isRefusal = thoughtLower.includes("can't help") || thoughtLower.includes("cannot help") || thoughtLower.includes("i'm sorry");
          if (parsed && (!isRefusal || options.allowModelFallback === false) && (Array.isArray(parsed.actions) || parsed.thought || parsed.response)) {
            if (!Array.isArray(parsed.actions)) parsed.actions = [];
            return parsed;
          }
          if (isRefusal) {
            console.warn(`[GroqProvider Backoff] Model ${candidateModel} emitted safety refusal. Failing over to next candidate...`);
          }
        }

        const status = res ? res.status : 0;
        const errText = (lastError && lastError.message) || ('HTTP ' + status);
        lastError = new Error(`Groq API error ${status} on model ${candidateModel}: ${errText.slice(0, 120)}`);

        // Auth failures are fatal for every candidate; a single unsupported or
        // misconfigured model (400/404) must not abort failover for the rest.
        if (status === 401 || status === 403) break;

        if ([400, 404, 503, 502, 504, 429].includes(status) || !res) {
          // Pinned-model mode: only a rate limit justifies trying another
          // Groq model; every other failure stays fatal to honor the choice.
          if (options.allowModelFallback === false && status !== 429) break;
          const nextModel = candidates[(attempt + 1) % candidates.length];
          const retryHeader = res?.headers?.get ? res.headers.get('retry-after') : null;
          const retrySec = retryHeader ? parseFloat(retryHeader) : null;
          const delay = retrySec && !isNaN(retrySec)
            ? Math.min(Math.max(Math.round(retrySec * 1000), 400), 3000)
            : Math.round(baseDelayMs * Math.pow(1.5, attempt) + Math.random() * 200);

          console.warn(`[GroqProvider Backoff] Retryable condition on ${candidateModel} (HTTP ${status}). Failover to candidate: ${nextModel} in ${delay}ms...`);
          if (!this._cooldown) this._cooldown = new Map();
          // Set cooldown to short window (2-4 seconds), NOT 60 seconds
          this._cooldown.set(candidateModel, Date.now() + Math.max(delay, 2500));
          await new Promise(r => setTimeout(r, delay));
          continue;
        }

        continue;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('Max retries exceeded for Groq API');
  }
}

module.exports = GroqProvider;

