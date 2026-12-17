'use strict';
const assert = require('assert');
const { scoreTokenOverlap } = require('../src/control-plane/tokenMatch');
assert.strictEqual(scoreTokenOverlap('click search field', 'Search'), 1);
assert.strictEqual(scoreTokenOverlap('search settings', 'Search'), 0.5);
assert.strictEqual(scoreTokenOverlap('click the button', 'Submit'), 0);
assert.strictEqual(scoreTokenOverlap('профиль', 'Открыть профиль'), 1);
assert.strictEqual(scoreTokenOverlap('搜索', '搜索'), 1);
assert.strictEqual(scoreTokenOverlap('खोजें', 'खोजें'), 1);
// The function is also serialized into a page context by agentRuntime.
const injected = new Function(`return (${scoreTokenOverlap.toString()})`)();
assert.strictEqual(injected('café', 'Café'), 1);
console.log('Token matching tests passed');
