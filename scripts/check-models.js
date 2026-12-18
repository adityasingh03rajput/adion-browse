/**
 * check-models.js
 * Tests every configured provider with a minimal live request and reports which pass.
 * Run with: node scripts/check-models.js
 */

const path = require('path');
// Bootstrap env from .env
const fs = require('fs');
const envPath = path.join(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
    const t = line.trim();
    if (t && !t.startsWith('#')) {
      const eq = t.indexOf('=');
      if (eq !== -1) process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  });
}

const TIMEOUT_MS = 15000;
const MINI_PROMPT = [{ role: 'user', content: 'Reply with valid JSON: {"ok":true}' }];

async function fetchWithTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    return r;
  } finally {
    clearTimeout(timer);
  }
}

// ── Provider test runners ────────────────────────────────────────────────────

async function testGroq() {
  const key = process.env.GROQ_API_KEY;
  const url = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  if (!key) return { pass: false, reason: 'No GROQ_API_KEY' };
  // Note: some Groq models don't support response_format json_object, use plain text probe
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say OK' }], max_tokens: 5 })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || '';
  return { pass: Boolean(content), model, reason: content.slice(0, 80) };
}

async function testMercury() {
  const key = process.env.MERCURY_API_KEY;
  const url = process.env.MERCURY_API_URL || 'https://api.inceptionlabs.ai/v1/chat/completions';
  const model = process.env.MERCURY_MODEL || 'mercury-3';
  if (!key) return { pass: false, reason: 'No MERCURY_API_KEY' };
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: MINI_PROMPT, max_tokens: 20, response_format: { type: 'json_object' } })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || '';
  return { pass: content.includes('ok') || content.includes('true'), model, reason: content.slice(0, 80) };
}

async function testFreeModel() {
  const key = process.env.FREEMODEL_API_KEY;
  const baseUrl = process.env.FREEMODEL_API_URL || 'https://freemodel.in/v1';
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const model = process.env.FREEMODEL_MODEL || 'deepseek-v4.1-flash';
  if (!key) return { pass: false, reason: 'No FREEMODEL_API_KEY' };
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: MINI_PROMPT, max_tokens: 20, response_format: { type: 'json_object' } })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || '';
  return { pass: content.includes('ok') || content.includes('true'), model, reason: content.slice(0, 80) };
}

async function testOpenAI() {
  const key = process.env.OPENAI_API_KEY;
  const url = process.env.OPENAI_API_URL || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.OPENAI_MODEL || 'gpt-4o';
  if (!key) return { pass: false, reason: 'No OPENAI_API_KEY' };
  // Standard OpenAI / Cloudflare AI Gateway (model must be in body for Cloudflare)
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Say OK in one word' }], max_tokens: 5 })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || '';
  return { pass: Boolean(content), model, reason: content.slice(0, 80) };
}

async function testAnthropic() {
  const key = process.env.ANTHROPIC_API_KEY;
  const url = process.env.ANTHROPIC_API_URL || 'https://api.anthropic.com/v1/messages';
  const model = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
  if (!key) return { pass: false, reason: 'No ANTHROPIC_API_KEY' };
  // FreeModel Anthropic-compatible endpoint
  const isFreeModel = url.includes('freemodel.in');
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(isFreeModel ? { Authorization: `Bearer ${key}` } : { 'x-api-key': key, 'anthropic-version': '2023-06-01' })
    },
    body: JSON.stringify({
      model,
      max_tokens: 50,
      system: 'You are a helpful assistant. Output only valid JSON.',
      messages: MINI_PROMPT
    })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.content?.[0]?.text || data.choices?.[0]?.message?.content || '';
  return { pass: Boolean(content), model, reason: content.slice(0, 80) };
}

async function testGemini() {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const baseUrl = process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/models';
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  if (!key) return { pass: false, reason: 'No GEMINI_API_KEY / GOOGLE_API_KEY' };
  const url = `${baseUrl.replace(/\/$/, '')}/${model}:generateContent?key=${key}`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'Reply with valid JSON: {"ok":true}' }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 20 }
    })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return { pass: content.includes('ok') || content.includes('true'), model, reason: content.slice(0, 80) };
}

async function testOpenRouter() {
  const key = process.env.OPENROUTER_API_KEY;
  const baseUrl = process.env.OPENROUTER_API_URL || 'https://openrouter.ai/api/v1';
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const model = process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-super-vl:free';
  if (!key) return { pass: false, reason: 'No OPENROUTER_API_KEY' };
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: MINI_PROMPT, max_tokens: 20 })
  }, TIMEOUT_MS);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    return { pass: false, reason: `HTTP ${res.status}: ${body.slice(0, 120)}` };
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || '';
  return { pass: Boolean(content), model, reason: content.slice(0, 80) };
}

// ── Main ─────────────────────────────────────────────────────────────────────

const PROVIDERS = [
  { name: 'groq',       displayName: 'Groq Cloud',              fn: testGroq },
  { name: 'mercury',    displayName: 'Mercury AI',              fn: testMercury },
  { name: 'freemodel',  displayName: 'FreeModel',               fn: testFreeModel },
  { name: 'openai',     displayName: 'OpenAI / Cloudflare',     fn: testOpenAI },
  { name: 'anthropic',  displayName: 'Anthropic (FreeModel)',   fn: testAnthropic },
  { name: 'gemini',     displayName: 'Google Gemini',           fn: testGemini },
  { name: 'openrouter', displayName: 'OpenRouter',              fn: testOpenRouter },
];

(async () => {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║          Adion Browse — Model Availability Check      ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  const results = await Promise.allSettled(
    PROVIDERS.map(async p => {
      process.stdout.write(`  Testing ${p.displayName.padEnd(30)} ... `);
      const start = Date.now();
      let r;
      try {
        r = await p.fn();
      } catch (e) {
        r = { pass: false, reason: e.message };
      }
      const ms = Date.now() - start;
      const icon = r.pass ? '✅ PASS' : '❌ FAIL';
      console.log(`${icon}  (${ms}ms)${r.pass ? `  model=${r.model}` : `  ${r.reason}`}`);
      return { ...p, ...r, ms };
    })
  );

  const working = results
    .map(r => r.value || r.reason)
    .filter(r => r && r.pass);

  console.log('\n──────────────────────────────────────────────────────');
  console.log(`Working providers: ${working.length} / ${PROVIDERS.length}`);
  console.log('Working names:    ', working.map(r => r.name).join(', ') || 'none');
  console.log('──────────────────────────────────────────────────────\n');

  // Output JSON for use by the caller
  const out = { working: working.map(r => r.name), all: results.map(r => r.value || {}) };
  fs.writeFileSync(path.join(__dirname, '../.data/model-check-results.json'), JSON.stringify(out, null, 2));
  console.log('Results saved to .data/model-check-results.json\n');
})();
