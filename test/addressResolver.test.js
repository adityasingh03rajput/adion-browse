'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { resolveAddress } = require('../src/main/addressResolver');

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-address-'));
const options = { cwd, newTabUrl: 'new-tab', dashboardUrl: 'dashboard', search: q => `search:${q}` };
const resolve = text => resolveAddress(text, options);
try {
  assert.strictEqual(resolve('  '), 'new-tab');
  assert.strictEqual(resolve('adion://dashboard'), 'dashboard');
  assert.strictEqual(resolve('example.com?q=hello#top'), 'https://example.com/?q=hello#top');
  assert.strictEqual(resolve('localhost:3000/path'), 'http://localhost:3000/path');
  assert.strictEqual(resolve('127.0.0.1:8080'), 'http://127.0.0.1:8080/');
  assert.strictEqual(resolve('[::1]:8080'), 'http://[::1]:8080/');
  assert.strictEqual(resolve('https://example.com/a'), 'https://example.com/a');
  assert.strictEqual(resolve('javascript:alert(1)'), 'search:javascript:alert(1)');
  assert.strictEqual(resolve('custom:launch'), 'search:custom:launch');
  assert.strictEqual(resolve('how to bake bread'), 'search:how to bake bread');
  assert.strictEqual(resolve('http://'), 'search:http://');
  const file = path.join(cwd, 'a #test.html');
  fs.writeFileSync(file, 'test');
  assert.strictEqual(resolve('./a #test.html'), pathToFileURL(file).href);
  fs.writeFileSync(path.join(cwd, 'audio.html'), 'test');
  assert.strictEqual(resolve('audio'), pathToFileURL(path.join(cwd, 'audio.html')).href);
  console.log('Address resolver tests passed');
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}
