// Checkpoint ownership and takeover regression tests. Run in Node when permitted.
const assert = require('assert');
const AgentRuntime = require('../src/control-plane/agentRuntime');

async function run() {
  const runtime = Object.create(AgentRuntime.prototype);
  runtime.commandRunning = true;
  runtime.goalRunId = 1;
  runtime.continuousVoice = false;
  runtime.setState = () => {};
  runtime.emit = () => {};
  runtime.emitTaskModeUpdate = () => {};
  runtime.currentTask = { id: 'task-1', status: 'PAUSED_FOR_USER', checkpointId: 'check-1', approvable: true };
  let decision;
  runtime.taskPauseResolver = value => { decision = value; };
  assert.strictEqual(runtime.handleTaskModeUserAction('approve', { taskId: 'old', checkpointId: 'check-1' }).success, false);
  assert.strictEqual(runtime.handleTaskModeUserAction('approve', { taskId: 'task-1', checkpointId: 'old' }).success, false);
  assert.strictEqual(decision, undefined);
  assert.strictEqual(runtime.handleTaskModeUserAction('resume', { taskId: 'task-1', checkpointId: 'check-1' }).success, false);
  assert.strictEqual(runtime.handleTaskModeUserAction('takeover', { taskId: 'task-1', checkpointId: 'check-1' }).success, true);
  assert.strictEqual(runtime.currentTask.takeoverActive, true);
  assert.strictEqual(runtime.handleTaskModeUserAction('approve', { taskId: 'task-1', checkpointId: 'check-1' }).success, false);
  assert.strictEqual(runtime.handleTaskModeUserAction('resume', { taskId: 'task-1', checkpointId: 'check-1' }).success, true);
  assert.deepStrictEqual(decision, { replan: true }, 'manual takeover must discard the pending proposal');
  assert.strictEqual(runtime.handleTaskModeUserAction('approve', { taskId: 'task-1', checkpointId: 'check-1' }).success, false);

  runtime.currentTask = { id: 'task-2', status: 'PAUSED_FOR_USER', checkpointId: 'private', approvable: false };
  runtime.taskPauseResolver = value => { decision = value; };
  assert.strictEqual(runtime.handleTaskModeUserAction('approve', { taskId: 'task-2', checkpointId: 'private' }).success, false);
  runtime.currentTask.status = 'EXECUTING';
  assert.strictEqual(runtime.handleTaskModeUserAction('takeover', { taskId: 'task-2', checkpointId: 'private' }).success, false);

  // A takeover at a real checkpoint must lead to fresh planning, not execution
  // of the action proposed before the user changed the browser.
  const tab = { id: 1, url: 'https://example.test/', title: 'Example', view: null };
  const tabs = new Map([[tab.id, tab]]);
  const loop = new AgentRuntime({ tabs, getActiveTab: () => tab }, null, null, null, null, {
    getHistory: () => ({ interactions: [] }), recordInteraction: () => {}
  }, null);
  loop.jarvisSession = { conversationHistory: [], addTurn: () => {} };
  loop.skillManager = null;
  loop.taskModeEnabled = true;
  loop.computePageStateHash = async () => 'stable-state';
  loop.getActivePageContext = async () => ({ isShared: true, url: tab.url, title: tab.title, openTabs: [] });
  loop.isSensitiveActionForTaskMode = () => ({ reason: 'Confirm the action' });
  const executed = [];
  loop.executeIntent = async action => { executed.push(action); return { success: true, verified: true }; };
  let calls = 0;
  loop.model = { planActions: async () => {
    calls++;
    return calls === 1
      ? { actions: [{ type: 'CLICK_SELECTOR', params: { target: 'Send' } }] }
      : { actions: [], goalAccomplished: false, response: 'Please review the page.' };
  } };
  loop.on('task-mode:paused', task => {
    if (task.takeoverActive) return;
    const data = { taskId: task.id, checkpointId: task.checkpointId };
    assert.strictEqual(loop.handleTaskModeUserAction('takeover', data).success, true);
    assert.strictEqual(loop.handleTaskModeUserAction('resume', data).success, true);
  });
  await loop.processCommand('send the message', 'text');
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(executed, [], 'the old action was not dispatched after manual takeover');
  console.log('Ask Adion checkpoint tests passed');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
