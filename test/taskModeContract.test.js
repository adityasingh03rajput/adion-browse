'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const { createTaskModeStatus } = require('../src/shared/taskModeContract');

async function runTests() {
  console.log('--- Running Task Mode Status, Events & Work Panel Contract Tests ---');

  const currentTask = { id: 'task-1', goal: 'Open a page', status: 'EXECUTING' };
  const status = createTaskModeStatus({ taskModeEnabled: true, currentTask });
  assert.strictEqual(status.enabled, true);
  assert.strictEqual(status.currentTask, currentTask, 'Expose the key consumed by the renderer');
  assert.strictEqual(status.activeTask, currentTask, 'Keep the older status key as a compatibility alias');
  assert.deepStrictEqual(createTaskModeStatus({ taskModeEnabled: false }).currentTask, null);

  const runtime = Object.create(AgentRuntime.prototype);
  EventEmitter.call(runtime);
  runtime.currentTask = { id: 'task-2', goal: 'Review a page', status: 'EXECUTING' };
  runtime.setState = () => {};
  let updatePayload;
  let pausedPayload;
  let resumedPayload;
  runtime.on('task-mode:update', (payload) => { updatePayload = payload; });
  runtime.on('task-mode:paused', (payload) => { pausedPayload = payload; });
  runtime.on('task-mode:resumed', (payload) => { resumedPayload = payload; });

  runtime.emitTaskModeUpdate();
  assert.strictEqual(updatePayload.id, 'task-2');
  assert.strictEqual(updatePayload.status, 'EXECUTING');
  assert.strictEqual(updatePayload.task, undefined, 'Task updates are emitted as flat task snapshots');

  await runtime.handleTaskModeUserAction('takeover');
  assert.strictEqual(pausedPayload.id, 'task-2');
  assert.strictEqual(pausedPayload.status, 'PAUSED_FOR_USER');
  assert.strictEqual(pausedPayload.task, undefined, 'Pause events use the same flat task contract');

  await runtime.handleTaskModeUserAction('resume');
  assert.strictEqual(resumedPayload.id, 'task-2');
  assert.strictEqual(resumedPayload.status, 'PLANNING_NEXT');
  assert.strictEqual(resumedPayload.task, undefined, 'Resume events use the same flat task contract');

  const app = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '../src/renderer/styles.css'), 'utf8');
  assert.ok(app.includes('taskStatus.currentTask || taskStatus.activeTask'), 'Renderer accepts the canonical status field and its compatibility alias');
  assert.ok(app.includes('data?.task || data'), 'Renderer accepts both flat event tasks and wrapped legacy payloads');
  for (const selector of [
    '.task-step-row', '.step-icon', '.step-info', '.step-title', '.step-target',
    '.step-outcome', '.step-meta', '.step-spinner', '.task-steps-empty'
  ]) {
    assert.ok(styles.includes(selector), `Work Panel step markup needs a matching style for ${selector}`);
  }
  assert.ok(app.includes('st.summary || st.expectedOutcome'), 'Completed task rows display the runtime summary');
  assert.ok(app.includes('rem.title || rem.description'), 'Pending rows display planner task titles');

  console.log('✓ Task status aliases, flat event payloads, and rendered step classes stay in sync');
}

runTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
