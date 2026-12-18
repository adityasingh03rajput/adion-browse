const fs = require('fs');
const path = require('path');

/**
 * Lightweight Environment & Secret Config Loader
 * Loads `.env` secrets into process.env without external dependency overhead.
 */
function loadEnv() {
  const envPath = path.join(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      content.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx !== -1) {
            const key = trimmed.slice(0, eqIdx).trim();
            const val = trimmed.slice(eqIdx + 1).trim();
            if (val !== undefined) {
              process.env[key] = val;
            }
          }
        }
      });
    } catch (e) {
      console.warn('[Config] Failed to load .env file:', e.message);
    }
  }

  return {
    aiProvider: process.env.AI_PROVIDER || 'auto',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiApiUrl: process.env.OPENAI_API_URL || 'https://api.openai.com/v1/chat/completions',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
    anthropicApiUrl: process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages',
    anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022',
    geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
    geminiApiUrl: process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/models',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    customApiKey: process.env.CUSTOM_API_KEY || '',
    customApiUrl: process.env.CUSTOM_API_URL || '',
    customModel: process.env.CUSTOM_MODEL || '',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqApiUrl: process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions',
    groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    // Auto-switched in for screenshot/visual grounding when DOM grounding fails.
    groqVisionModel: process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
    groqWhisperUrl: process.env.GROQ_WHISPER_URL || 'https://api.groq.com/openai/v1/audio/transcriptions',
    // Live captions prioritize latency; final commands prioritize accuracy.
    groqWhisperModel: process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo',
    groqWhisperLiveModel: process.env.GROQ_WHISPER_LIVE_MODEL || process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo',
    groqWhisperFinalModel: process.env.GROQ_WHISPER_FINAL_MODEL || 'whisper-large-v3',
    mercuryApiKey: process.env.MERCURY_API_KEY || '',
    mercuryApiUrl: process.env.MERCURY_API_URL || 'https://api.inceptionlabs.ai/v1/chat/completions',
    mercuryModel: process.env.MERCURY_MODEL || 'mercury-3',
    localModelEndpoint: process.env.LOCAL_MODEL_ENDPOINT || 'http://127.0.0.1:11434/api/generate',
    freemodelApiKey: process.env.FREEMODEL_API_KEY || '',
    freemodelApiUrl: process.env.FREEMODEL_API_URL || 'https://freemodel.in/v1',
    freemodelModel: process.env.FREEMODEL_MODEL || 'deepseek-v4.1-flash',
    anySearchApiKey: process.env.ANYSEARCH_API_KEY || '',
  };
}

module.exports = loadEnv();
