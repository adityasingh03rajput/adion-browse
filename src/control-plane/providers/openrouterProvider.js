/** Explicit OpenRouter route. Model identity is the configured request model;
 * upstream routing/served identity is not independently verified here. */
const CustomProvider = require('./customProvider');

class OpenRouterProvider extends CustomProvider {
  constructor(options = {}) {
    super({
      apiKey: options.apiKey || process.env.OPENROUTER_API_KEY || '',
      apiUrl: options.apiUrl || process.env.OPENROUTER_API_URL || 'https://openrouter.ai/api/v1',
      model: options.model || process.env.OPENROUTER_MODEL || '',
      displayName: 'OpenRouter'
    });
    this.name = 'openrouter';
    // CustomProvider defaults to a generic model; OpenRouter requires an
    // explicit model and must never inherit CUSTOM_MODEL's selection.
    this.model = String(options.model || process.env.OPENROUTER_MODEL || '').trim();
    this.apiKey = String(options.apiKey || process.env.OPENROUTER_API_KEY || '').trim();
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiUrl && this.apiUrl.trim() && this.model);
  }
}

module.exports = OpenRouterProvider;
