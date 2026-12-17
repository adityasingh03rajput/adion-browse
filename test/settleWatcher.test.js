'use strict';

const assert = require('assert');
const { createSettleWatcher, distance, isStill } = require('../src/control-plane/settleWatcher');

const snap = (url, textLen = 10, nodes = 5) => ({ dom: { url, textLen, nodes } });

function fakeClock() {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms) => { t += ms; },
    tick: () => t
  };
}

async function runTests() {
  console.log('--- Running Settle Watcher Tests ---');

  console.log('Test 1: distance knows what changed...');
  assert.strictEqual(distance(snap('a'), snap('a')), 0);
  assert.strictEqual(distance(snap('a'), snap('b')), 1, 'a URL change is a full change');
  assert.strictEqual(distance(snap('a', 0, 5), snap('a', 400, 5)), 1, 'a big text change is a full change');
  assert.ok(isStill(snap('a'), snap('a')));
  assert.ok(!isStill(snap('a'), snap('b')));
  console.log('  ok');

  console.log('Test 2: screen moves then holds still -> changed and settled...');
  {
    const clock = fakeClock();
    const samples = [snap('a'), snap('b'), snap('b')];
    let i = 0;
    const watcher = createSettleWatcher({
      sample: async () => samples[Math.min(i++, samples.length - 1)],
      intervalMs: 100,
      now: clock.now,
      sleep: clock.sleep
    });
    const out = await watcher.waitForSettle(snap('a'), { timeoutMs: 1000, giveUpMs: 500, settleAfterMs: 500 });
    assert.strictEqual(out.changed, true);
    assert.strictEqual(out.settled, true);
  }
  console.log('  ok');

  console.log('Test 3: nothing ever moves -> gives up with changed false...');
  {
    const clock = fakeClock();
    const watcher = createSettleWatcher({
      sample: async () => snap('a'),
      intervalMs: 100,
      now: clock.now,
      sleep: clock.sleep
    });
    const out = await watcher.waitForSettle(snap('a'), { timeoutMs: 1000, giveUpMs: 200 });
    assert.strictEqual(out.changed, false);
    assert.strictEqual(out.gaveUp, true);
  }
  console.log('  ok');

  console.log('Test 4: screen keeps changing -> changed true, settled false...');
  {
    const clock = fakeClock();
    let n = 0;
    const watcher = createSettleWatcher({
      sample: async () => snap('state-' + (n++)),
      intervalMs: 100,
      now: clock.now,
      sleep: clock.sleep
    });
    const out = await watcher.waitForSettle(snap('state-start'), { timeoutMs: 2000, giveUpMs: 500, settleAfterMs: 200 });
    assert.strictEqual(out.changed, true);
    assert.strictEqual(out.settled, false, 'it reacted and is still busy; do not hold the run');
  }
  console.log('  ok');

  console.log('Test 5: a stale run stops the watch...');
  {
    const clock = fakeClock();
    const watcher = createSettleWatcher({
      sample: async () => snap('a'),
      intervalMs: 100,
      now: clock.now,
      sleep: clock.sleep
    });
    const out = await watcher.waitForSettle(snap('a'), { timeoutMs: 1000, isStale: () => true });
    assert.strictEqual(out.stale, true);
    assert.strictEqual(out.changed, false);
  }
  console.log('  ok');

  console.log('Test 6: a sample error does not crash the watch...');
  {
    const clock = fakeClock();
    let first = true;
    const watcher = createSettleWatcher({
      sample: async () => {
        if (first) { first = false; throw new Error('boom'); }
        return snap('b');
      },
      intervalMs: 100,
      now: clock.now,
      sleep: clock.sleep
    });
    const out = await watcher.waitForSettle(snap('a'), { timeoutMs: 1000, giveUpMs: 500, settleAfterMs: 400 });
    assert.strictEqual(out.changed, true);
  }
  console.log('  ok');

  console.log('--- All Settle Watcher Tests Passed ---');
}

runTests().catch((error) => {
  console.error('SETTLE WATCHER TEST FAILED:', error.message);
  console.error(error.stack);
  process.exit(1);
});
