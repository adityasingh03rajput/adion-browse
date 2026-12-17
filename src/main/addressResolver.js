'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const net = require('net');

/** Resolve user-entered addresses without allowing arbitrary protocol handlers. */
function resolveAddress(input, { newTabUrl, dashboardUrl, search, cwd = process.cwd() }) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text || text === 'adion://newtab' || text === 'about:blank') return newTabUrl;
  if (['adion://dashboard', 'adion://metrics', 'adion://telemetry'].includes(text)) return dashboardUrl;

  // Preserve explicit local paths, encoding spaces, # and ? as filename characters.
  const windowsPath = /^[a-zA-Z]:[\\/]/.test(text);
  const pathLike = windowsPath || /^(?:\.{1,2}[\\/]|\/)/.test(text) || !/[\s/?#]/.test(text);
  if (pathLike) {
    const filename = path.resolve(cwd, text);
    try {
      if (fs.statSync(filename).isFile()) return pathToFileURL(filename).href;
    } catch (_) {}
    if (!path.extname(text)) {
      try {
        if (fs.statSync(`${filename}.html`).isFile()) return pathToFileURL(`${filename}.html`).href;
      } catch (_) {}
    }
    if (windowsPath && process.platform === 'win32') return pathToFileURL(filename).href;
  }

  // Explicit schemes are accepted only for web and local file URLs. A numeric
  // port is not a scheme (localhost:3000, example.com:8080).
  const scheme = text.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^\d+(?:[/?#]|$)/.test(text.slice(scheme[0].length))) {
    if (/^(https?|file)$/i.test(scheme[1])) {
      try {
        const parsed = new URL(text);
        if (parsed.protocol === 'file:' || parsed.hostname) return parsed.href;
      } catch (_) {}
    }
    return search(text);
  }

  if (!/\s/.test(text)) {
    try {
      const parsed = new URL(`http://${text}`);
      const host = parsed.hostname.toLowerCase();
      const bareHost = host.replace(/^\[|\]$/g, '');
      const isLocal = host === 'localhost' || host.endsWith('.localhost') || net.isIP(bareHost) !== 0;
      // Require a dotted hostname otherwise so ordinary words remain searches.
      if (!parsed.username && !parsed.password && (isLocal || host.includes('.')) && !host.endsWith('.')) {
        parsed.protocol = isLocal ? 'http:' : 'https:';
        return parsed.href;
      }
    } catch (_) {}
  }
  return search(text);
}

module.exports = { resolveAddress };
