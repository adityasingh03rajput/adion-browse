'use strict';
const assert = require('assert');
const http = require('http');
const TerminalBridge = require('../src/terminal/terminalBridge');

function request(port, method, path, headers = {}, body = '') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  const bridge = new TerminalBridge({ port: 0, authToken: null });
  let commands = 0;
  bridge.executeCommand = async () => { commands++; return { success: true }; };
  try {
    const { port } = await bridge.start();
    const token = bridge.authToken;
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.strictEqual(bridge.server.address().address, '127.0.0.1');
    const auth = { Authorization: `Bearer ${token}` };
    const json = { ...auth, 'Content-Type': 'application/json' };
    const body = JSON.stringify({ command: 'test-command' });
    assert.strictEqual((await request(port, 'GET', '/status')).status, 401);
    assert.strictEqual((await request(port, 'POST', '/exec', { 'Content-Type': 'application/json' }, body)).status, 401);
    assert.strictEqual((await request(port, 'POST', '/exec', { ...json, Origin: 'https://example.test' }, body)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/exec', { ...json, 'Sec-Fetch-Site': 'cross-site' }, body)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/exec', { ...json, Host: `attacker.test:${port}` }, body)).status, 403);
    assert.strictEqual((await request(port, 'POST', '/exec', { ...auth, 'Content-Type': 'text/plain' }, body)).status, 415);
    assert.strictEqual(commands, 0);
    assert.strictEqual((await request(port, 'POST', '/exec', json, body)).status, 200);
    assert.strictEqual(commands, 1);
    await bridge.stop();
    await bridge.start();
    assert.notStrictEqual(bridge.authToken, token);
    assert.strictEqual((await request(bridge.port, 'GET', '/status', auth)).status, 401);
  } finally {
    await bridge.stop();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
