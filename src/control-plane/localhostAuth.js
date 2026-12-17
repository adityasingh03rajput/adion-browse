/**
 * Adion Browse — Localhost HTTP Security Guard
 *
 * Provides per-session cryptographic Bearer token auth, timing-safe comparison,
 * DNS-rebinding Host validation, and strict Origin validation for local
 * IPC/HTTP servers (MCPServer and TerminalBridge).
 */

'use strict';

const crypto = require('crypto');

function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

function timingSafeTokenEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function extractBearerToken(req) {
  const auth = req && req.headers && req.headers.authorization;
  if (!auth || typeof auth !== 'string') return '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function isAllowedLocalHostHeader(hostHeader, expectedPort) {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  const normalized = hostHeader.trim().toLowerCase();
  const validHosts = new Set([
    '127.0.0.1',
    'localhost',
    '[::1]'
  ]);
  if (expectedPort) {
    validHosts.add(`127.0.0.1:${expectedPort}`);
    validHosts.add(`localhost:${expectedPort}`);
    validHosts.add(`[::1]:${expectedPort}`);
  }
  return validHosts.has(normalized);
}

function isAllowedOrigin(originHeader) {
  // Non-browser CLI / native MCP clients omit Origin.
  if (originHeader === undefined || originHeader === '') return true;
  const origin = String(originHeader).trim().toLowerCase();
  // Explicitly reject web origins (http://, https://) to block CSRF from visited pages.
  if (origin === 'null') return false;
  return origin.startsWith('file://') || origin.startsWith('chrome-extension://') || origin.startsWith('app://');
}

function validateLocalHttpRequest(req, { expectedToken, port, tokenExpiresAt } = {}) {
  const hostOk = isAllowedLocalHostHeader(req?.headers?.host, port);
  if (!hostOk) {
    return { ok: false, status: 403, error: 'Forbidden: invalid Host header (DNS rebinding protection)' };
  }

  const originHeader = req?.headers?.origin;
  if (!isAllowedOrigin(originHeader)) {
    return { ok: false, status: 403, error: 'Forbidden: untrusted Origin' };
  }

  if (tokenExpiresAt && Date.now() > tokenExpiresAt) {
    return { ok: false, status: 401, error: 'Unauthorized: session token expired' };
  }

  const provided = extractBearerToken(req);
  if (!provided) {
    return { ok: false, status: 401, error: 'Unauthorized: missing Bearer token' };
  }
  if (!timingSafeTokenEqual(provided, expectedToken)) {
    return { ok: false, status: 401, error: 'Unauthorized: invalid Bearer token' };
  }

  return { ok: true };
}

module.exports = {
  generateSessionToken,
  timingSafeTokenEqual,
  extractBearerToken,
  isAllowedLocalHostHeader,
  isAllowedOrigin,
  validateLocalHttpRequest
};
