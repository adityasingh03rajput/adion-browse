'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TaskTrace = require('../src/control-plane/taskTrace');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-task-trace-'));
const profile = 'prof_0123456789ab';
const other = 'prof_111111111111';
const task = { id: 'runtime-task-secret', status: 'PLANNING_NEXT', stepNumber: 0, goal: 'private prompt' };
const secret = 'private page text and recipient';
try {
  const history = new TaskTrace(dir);
  history.update(task, profile, false);
  history.action(task.id, { type: 'INPUT_TEXT', text: secret }, 'started', profile, false);
  history.update({ ...task, status: 'COMPLETED' }, profile, false);
  assert.deepStrictEqual(history.list(profile), []);
  assert.strictEqual(fs.existsSync(history.file(profile)), false);

  history.update(task, profile, true);
  history.action(task.id, { type: 'INPUT_TEXT', text: secret, selector: secret }, 'started', profile, true);
  history.action(task.id, { type: 'INPUT_TEXT', result: { success: true, verified: false, message: secret } }, 'finished', profile, true);
  history.action(task.id, { type: secret, result: { success: false, dispatched: true, reason: secret } }, 'finished', profile, true);
  history.action(task.id, { type: 'CLICK_SELECTOR', result: { success: true, verified: true } }, 'finished', profile, true);
  history.update({ ...task, status: 'FAILED', finalOutcome: secret }, profile, true);
  const entries = history.list(profile);
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].status, 'FAILED');
  assert.deepStrictEqual(entries[0].events.map(e => e.state), ['started', 'unverified', 'uncertain', 'verified']);
  assert.strictEqual(entries[0].events[2].type, 'OTHER');
  const disk = fs.readFileSync(history.file(profile), 'utf8');
  assert.ok(!disk.includes(secret) && !disk.includes(task.id) && !disk.includes(task.goal));
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(history.file(profile)).mode & 0o077, 0);
  assert.deepStrictEqual(history.list(other), []);

  history.update({ ...task, id: 'switched' }, profile, true);
  history.action('switched', { type: 'INPUT_TEXT' }, 'started', other, true);
  history.update({ id: 'switched', status: 'COMPLETED' }, other, true);
  assert.deepStrictEqual(history.list(other), []);
  history.update({ ...task, id: 'disabled' }, profile, true);
  history.discardActive();
  history.update({ id: 'disabled', status: 'COMPLETED' }, profile, true);
  assert.strictEqual(history.list(profile).length, 1);

  history.update({ id: 'partial', status: 'EXECUTING', stepNumber: 3 }, profile, true);
  for (let i = 0; i < 205; i++) history.action('partial', { type: 'SCROLL' }, 'started', profile, true);
  history.update({ id: 'partial', status: 'STOPPED' }, profile, true);
  const partial = history.list(profile)[1];
  assert.strictEqual(partial.partial, true);
  assert.strictEqual(partial.truncated, true);
  assert.strictEqual(partial.events.length, 200);
  assert.deepStrictEqual(history.list('../unsafe'), []);
  for (let i = 0; i < 35; i++) {
    history.update({ id: `run-${i}`, status: 'PLANNING_NEXT', stepNumber: 0 }, profile, true);
    history.update({ id: `run-${i}`, status: 'COMPLETED' }, profile, true);
  }
  assert.strictEqual(history.list(profile).length, 30, 'history retention is bounded');
  history.clear(profile);
  assert.deepStrictEqual(history.list(profile), []);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
