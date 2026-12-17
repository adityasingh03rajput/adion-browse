'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const MCPServer = require('../src/mcp/mcpServer');

function request(port, method, target, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: target, headers }, res => {
      let content = '';
      res.on('data', chunk => { content += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: content }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-mcp-security-'));
  const discoveryPath = path.join(dir, 'discovery.json');
  const server = new MCPServer({ discoveryPath, getProfileId: () => 'test-profile' });
  try {
    const port = await server.start(0);
    assert.strictEqual(server.server.address().address, '127.0.0.1');
    const initialToken = server.authToken;
    assert.match(initialToken, /^[a-f0-9]{64}$/);
    assert.strictEqual(JSON.parse(fs.readFileSync(discoveryPath, 'utf8')).token, initialToken);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(discoveryPath).mode & 0o077, 0);
    const auth = { Authorization: `Bearer ${initialToken}` };
    const jsonHeaders = { ...auth, 'Content-Type': 'application/json' };
    const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
    let res = await request(port, 'POST', '/mcp', { 'Content-Type': 'application/json' }, ping);
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.headers['access-control-allow-origin'], undefined);
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...jsonHeaders, Origin: 'https://example.test' }, ping)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...jsonHeaders, Origin: 'chrome-extension://abc' }, ping)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...jsonHeaders, 'Sec-Fetch-Site': 'cross-site' }, ping)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...jsonHeaders, Host: `attacker.test:${port}` }, ping)).status, 403);
    assert.strictEqual((await request(port, 'OPTIONS', '/mcp', { Origin: 'https://example.test' })).status, 403);
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...auth, 'Content-Type': 'text/plain' }, ping)).status, 415);
    assert.strictEqual((await request(port, 'POST', '/message?sessionId=invalid', jsonHeaders, ping)).status, 404);
    assert.strictEqual((await request(port, 'POST', '/mcp', jsonHeaders, ping)).status, 200);
    const scoped = { ...jsonHeaders, 'X-Adion-Agent-Session': 'c'.repeat(48) };
    const init = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize', params: {} });
    assert.strictEqual((await request(port, 'POST', '/mcp', scoped, init)).status, 200);
    const list = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} });
    const scopedList = JSON.parse((await request(port, 'POST', '/mcp', scoped, list)).body);
    assert.ok(scopedList.result.tools.some(tool => tool.name === 'browser_create_tab'));
    assert.ok(!scopedList.result.tools.some(tool => tool.name === 'browser_evaluate_javascript'));
    const otherSession = JSON.parse((await request(port, 'POST', '/mcp', { ...jsonHeaders, 'X-Adion-Agent-Session': 'd'.repeat(48) }, list)).body);
    assert.ok(otherSession.error, 'unknown workspace must not fall through to unrestricted tools');
    assert.strictEqual((await request(port, 'POST', '/mcp', { ...jsonHeaders, 'X-Adion-Agent-Session': 'invalid' }, list)).status, 400);
    await server.stop();
    assert.strictEqual(fs.existsSync(discoveryPath), false);
    const nextPort = await server.start(0);
    assert.notStrictEqual(server.authToken, initialToken);
    assert.strictEqual((await request(nextPort, 'POST', '/mcp', jsonHeaders, ping)).status, 401);
  } finally {
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
