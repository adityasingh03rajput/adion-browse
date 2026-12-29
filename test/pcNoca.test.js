'use strict';

const assert = require('assert');
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const SessionManager = require('../src/control-plane/sessionManager');
const {
  createNocaClient,
  parsePcNocaCommand
} = require('../src/pc/nocaClient');

function fakeSpawn(handler, calls = []) {
  return (command, args, options) => {
    calls.push({ command, args: args.slice(), options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {
      setImmediate(() => child.emit('close', null, 'SIGTERM'));
      return true;
    };
    setImmediate(() => {
      const result = handler(command, args) || {};
      if (result.stdout) child.stdout.emit('data', Buffer.from(result.stdout));
      if (result.stderr) child.stderr.emit('data', Buffer.from(result.stderr));
      child.emit('close', result.code === undefined ? 0 : result.code, result.signal || null);
    });
    return child;
  };
}

function createRuntime(dataDir) {
  const tabManager = { getActiveTab: () => null, getAllTabs: () => [] };
  const runtime = new AgentRuntime(tabManager, null, null, null, null, new SessionManager(dataDir), null);
  runtime.taskModeEnabled = false;
  return runtime;
}

async function disposeRuntime(runtime) {
  try { runtime?.skillManager?.destroy?.(); } catch (_) {}
  try { runtime?.flushSessionState?.(); } catch (_) {}
  try { runtime?.jarvisSession?.destroy?.(); } catch (_) {}
}

async function runTests() {
  console.log('--- Running NVIDIA NOCA PC Use Tests ---');

  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca open Notepad and type hello'), {
    action: 'run',
    goal: 'open Notepad and type hello',
    target: null
  });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca send hi to tillu'), {
    action: 'run',
    goal: 'send hi to tillu',
    target: null
  });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca setup'), { action: 'setup', target: null });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca use my-sandbox'), { action: 'select', target: 'my-sandbox' });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca --target=win-desktop status'), {
    action: 'status',
    taskId: null,
    target: 'win-desktop'
  });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca approve request-123'), {
    action: 'approve',
    requestId: 'request-123',
    taskId: null,
    target: null
  });
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca --target sandbox-a approve request-123 --task-id task-456'), {
    action: 'approve',
    requestId: 'request-123',
    taskId: 'task-456',
    target: 'sandbox-a'
  });
  assert.strictEqual(parsePcNocaCommand('/pc_noca approve request-123 extra').action, 'invalid');
  assert.deepStrictEqual(parsePcNocaCommand('/pc_noca reply input-1 continue with the next step --task-id task-456'), {
    action: 'reply',
    requestId: 'input-1',
    message: 'continue with the next step',
    taskId: 'task-456',
    target: null
  });
  assert.strictEqual(parsePcNocaCommand('/pc'), null);

  const noTargetCalls = [];
  const noTarget = createNocaClient({
    platform: 'linux',
    env: {},
    spawn: fakeSpawn((command, args) => {
      noTargetCalls.push(args.slice());
      if (args[0] === 'sandbox' && args[1] === 'list') return { stdout: '{"sandboxes":[]}' };
      return { code: 1, stderr: 'a task must not start without a selected sandbox' };
    })
  });
  await assert.rejects(() => noTarget.startTask('open settings'), /No ready sandbox linked/i);
  assert.strictEqual(noTargetCalls.some((args) => args[0] === 'task' && args[1] === 'start'), false, 'no task starts when there is no configured or discoverable desktop sandbox');

  const calls = [];
  let taskState = 'running';
  const client = createNocaClient({
    platform: 'linux',
    env: { ADION_NOCA_TARGET: 'test-desktop' },
    spawn: fakeSpawn((command, args) => {
      assert.strictEqual(command, 'noca');
      if (args[0] === 'task' && args[1] === 'start') return { stdout: 'Started harness task\n' };
      if (args[0] === 'task' && args[1] === 'status') {
        const requests = taskState === 'awaiting_feedback'
          ? [{ id: 'approval-42', kind: 'tool_approval', status: 'pending', payload: { approvals: [{ tool: 'computer.click' }] } }]
          : [];
        return { stdout: JSON.stringify({ task_id: args[4], state: taskState, reason: '', requests }) };
      }
      if (args[0] === 'task' && args[1] === 'result') return { stdout: '{"answer":"done"}' };
      if (args[0] === 'task' && args[1] === 'stop') return { stdout: 'Stopped\n' };
      if (args[0] === 'task' && args[1] === 'feedback' && args[2] === 'list') return { stdout: '[]' };
      if (args[0] === 'task' && args[1] === 'respond') return { stdout: 'Responded\n' };
      if (args[0] === 'sandbox' && args[1] === 'list') return { stdout: '{"sandboxes":[{"id":"test-desktop","state":"ready","linked_vm":"dev-vm"}]}' };
      return { stdout: 'ok\n' };
    }, calls)
  });

  const started = await client.startTask('Open Notepad and type hello');
  assert.strictEqual(started.target, 'test-desktop');
  assert.strictEqual(started.state, 'running');
  assert.match(started.taskId, /^adion-[a-z0-9]+-[a-f0-9]{6}$/);
  const startCall = calls.find((call) => call.args[0] === 'task' && call.args[1] === 'start');
  assert.ok(startCall);
  assert.strictEqual(startCall.options.shell, false, 'NOCA is called without a shell');
  assert.ok(!startCall.args.includes('--approve-tools'), 'NOCA approvals are never bypassed');
  assert.ok(startCall.args.includes('Open Notepad and type hello'));

  taskState = 'awaiting_feedback';
  const waiting = await client.getTaskStatus();
  assert.strictEqual(waiting.pendingRequests[0].requestId, 'approval-42');
  const feedback = await client.listFeedback();
  assert.match(feedback.output, /computer\.click/);

  taskState = 'completed';
  const status = await client.getTaskStatus();
  assert.strictEqual(status.state, 'completed');
  assert.strictEqual(status.resultText, '{"answer":"done"}');
  assert.ok(calls.some((call) => call.args[0] === 'task' && call.args[1] === 'result'));

  const noPendingFeedback = await client.listFeedback();
  assert.strictEqual(noPendingFeedback.output, '(No pending NOCA feedback or approval requests.)');
  const response = await client.respondToFeedback(null, null, 'request-123', { decision: 'deny' });
  assert.strictEqual(response.requestId, 'request-123');
  const stopped = await client.stopTask();
  assert.match(stopped.output, /Stopped/);
  const sandboxes = await client.listSandboxes();
  assert.match(sandboxes.output, /test-desktop/);
  assert.deepStrictEqual(sandboxes.sandboxes[0], {
    id: 'test-desktop', state: 'ready', linkedVM: 'dev-vm', agent: '', interface: ''
  });
  const selectedTarget = await client.selectTarget('test-desktop');
  assert.strictEqual(selectedTarget.target, 'test-desktop');

  let rememberedTarget = '';
  const autoTargetCalls = [];
  const autoTargetClient = createNocaClient({
    platform: 'linux',
    env: {},
    getSavedTarget: () => rememberedTarget,
    setSavedTarget: (target) => { rememberedTarget = target; },
    spawn: fakeSpawn((command, args) => {
      autoTargetCalls.push(args.slice());
      if (args[0] === 'sandbox' && args[1] === 'list') {
        return { stdout: '{"sandboxes":[{"id":"only-desktop","state":"ready","linked_vm":"vm-1"}]}' };
      }
      if (args[0] === 'task' && args[1] === 'start') return { stdout: 'Started harness task\\n' };
      if (args[0] === 'task' && args[1] === 'status') return { stdout: JSON.stringify({ state: 'running', requests: [] }) };
      return { stdout: 'ok\\n' };
    })
  });
  const autoStarted = await autoTargetClient.startTask('send hi to tillu');
  assert.strictEqual(autoStarted.target, 'only-desktop');
  assert.strictEqual(rememberedTarget, 'only-desktop', 'the unique ready linked sandbox is persisted as the default');
  assert.ok(autoTargetCalls.some((args) => args[0] === 'task' && args[1] === 'start' && args.includes('send hi to tillu')));
  const discoveryCount = autoTargetCalls.filter((args) => args[0] === 'sandbox' && args[1] === 'list').length;
  assert.strictEqual(discoveryCount, 1, 'first run auto-discovers the only ready linked target');
  await autoTargetClient.startTask('open Notepad');
  assert.strictEqual(autoTargetCalls.filter((args) => args[0] === 'sandbox' && args[1] === 'list').length, discoveryCount, 'the saved default prevents rediscovery for future short commands');

  const ambiguousCalls = [];
  const ambiguousClient = createNocaClient({
    platform: 'linux',
    env: {},
    spawn: fakeSpawn((command, args) => {
      ambiguousCalls.push(args.slice());
      if (args[0] === 'sandbox' && args[1] === 'list') {
        return { stdout: '{"sandboxes":[{"id":"desktop-a","state":"ready","linked_vm":"vm-a"},{"id":"desktop-b","state":"ready","linked_vm":"vm-b"}]}' };
      }
      return { code: 1, stderr: 'a task must not start while the target is ambiguous' };
    })
  });
  await assert.rejects(() => ambiguousClient.startTask('send hi to tillu'), /multiple ready, linked NOCA sandboxes/i);
  assert.strictEqual(ambiguousCalls.some((args) => args[0] === 'task' && args[1] === 'start'), false, 'ambiguous desktops never receive a task');

  let setupTarget = '';
  const setupCalls = [];
  const setupClient = createNocaClient({
    platform: 'linux',
    env: {},
    getSavedTarget: () => setupTarget,
    setSavedTarget: (target) => { setupTarget = target; },
    spawn: fakeSpawn((command, args) => {
      setupCalls.push(args.slice());
      if (args[0] === 'version') return { stdout: 'noca version 1.2.3\\n' };
      if (args[0] === 'gateway' && args[1] === 'status') return { stdout: '{"status":"running","service_state":"running"}' };
      if (args[0] === 'router' && args[1] === 'status') return { stdout: '{"healthy":true,"providers":1,"routes":2}' };
      if (args[0] === 'router' && args[1] === 'route' && args[2] === 'list') {
        return { stdout: '{"routes":[{"alias":"noca/planning"},{"alias":"noca/general"}]}' };
      }
      if (args[0] === 'sandbox' && args[1] === 'list') return { stdout: '{"sandboxes":[{"id":"setup-desktop","state":"ready","linked_vm":"vm-2"}]}' };
      return { code: 1, stderr: 'unexpected setup mutation' };
    })
  });
  const setupStatus = await setupClient.getSetupStatus();
  assert.strictEqual(setupStatus.version.ok, true);
  assert.strictEqual(setupStatus.gateway.ready, true);
  assert.strictEqual(setupStatus.router.healthy, true);
  assert.deepStrictEqual(setupStatus.routes.missingRequired, []);
  assert.strictEqual(setupStatus.autoSelected, 'setup-desktop');
  assert.strictEqual(setupStatus.selectedTargetUsable, true);
  assert.strictEqual(setupTarget, 'setup-desktop');
  assert.ok(!setupCalls.some((args) => args[0] === 'gateway' && args[1] === 'start'), 'setup check diagnoses only; it does not provision/start services');

  const wslCalls = [];
  const wslClient = createNocaClient({
    platform: 'win32',
    env: { ADION_NOCA_WSL_DISTRO: 'Ubuntu-24.04' },
    spawn: fakeSpawn(() => ({ stdout: 'noca version 1.0.0\n' }), wslCalls)
  });
  await wslClient.getVersion();
  assert.strictEqual(wslCalls[0].command, 'wsl.exe');
  assert.deepStrictEqual(wslCalls[0].args.slice(0, 8), [
    '--distribution', 'Ubuntu-24.04', '--exec', 'bash', '-lc', 'exec "$@"', '--', 'noca'
  ]);

  const failed = createNocaClient({
    platform: 'linux',
    env: { ADION_NOCA_TARGET: 'test-desktop' },
    spawn: fakeSpawn(() => ({ code: 2, stderr: 'sandbox not ready' }))
  });
  await assert.rejects(() => failed.startTask('open settings'), /sandbox not ready/);
  assert.strictEqual(failed.getLastTask().target, 'test-desktop', 'keep the generated task identity in case the CLI timed out after remote acceptance');

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-noca-runtime-'));
  const runtime = createRuntime(path.join(tempRoot, 'session'));
  try {
    const delegated = [];
    const feedbackMessages = [];
    runtime.nocaClient = {
      startTask: async (goal, target) => {
        delegated.push({ goal, target });
        return { target: target || 'sandbox-a', taskId: 'adion-test-123456', state: 'running' };
      },
      getTaskStatus: async () => ({ target: 'sandbox-a', taskId: 'adion-test-123456', state: 'awaiting_feedback', reason: '', pendingRequests: [{ requestId: 'approval-1', kind: 'tool_approval' }], statusText: '{}', resultText: '' }),
      listFeedback: async () => ({ target: 'sandbox-a', taskId: 'adion-test-123456', output: '[{"request_id":"approval-1"}]' }),
      respondToFeedback: async (target, taskId, requestId, value) => ({ target: target || 'sandbox-a', taskId: taskId || 'adion-test-123456', requestId, output: JSON.stringify(value) }),
      selectTarget: async (target) => ({ target }),
      getSavedTarget: () => 'sandbox-a',
      listSandboxes: async () => ({ sandboxes: [{ id: 'sandbox-a', state: 'ready', linkedVM: 'vm-a' }] }),
      getSetupStatus: async () => ({
        version: { ok: true, output: 'noca version 1.2.3' },
        gateway: { ok: true, ready: true, state: 'running' },
        router: { ok: true, healthy: true, state: 'running', providers: 1, routeCount: 2 },
        routes: { ok: true, aliases: ['noca/planning', 'noca/general'], missingRequired: [] },
        sandboxCheck: { ok: true },
        sandboxes: [{ id: 'sandbox-a', state: 'ready', linkedVM: 'vm-a' }],
        usableSandboxes: [{ id: 'sandbox-a', state: 'ready', linkedVM: 'vm-a' }],
        selectedTarget: 'sandbox-a',
        selectedTargetUsable: true,
        autoSelected: null
      })
    };
    runtime.model.planActions = async () => { throw new Error('browser planner must not run for /pc_noca'); };
    runtime.on('feedback', (payload) => feedbackMessages.push(payload.message));

    await runtime.processCommand('/pc_noca --target sandbox-a open Notepad', 'text');
    assert.deepStrictEqual(delegated, [{ goal: 'open Notepad', target: 'sandbox-a' }]);
    assert.ok(feedbackMessages.some((message) => message.includes('This is an asynchronous task')));

    await runtime.processCommand('/pc_noca send hi to tillu', 'text');
    assert.deepStrictEqual(delegated[1], { goal: 'send hi to tillu', target: null }, 'short natural-language tasks pass directly through NOCA without browser planning');
    await runtime.processCommand('/pc_noca use sandbox-a', 'text');
    assert.ok(feedbackMessages.some((message) => message.includes('Saved sandbox-a as your default')));
    await runtime.processCommand('/pc_noca setup', 'text');
    assert.ok(feedbackMessages.some((message) => message.includes('NOCA setup check') && message.includes('ready')));

    await runtime.processCommand('/pc_noca status', 'text');
    assert.ok(feedbackMessages.some((message) => message.includes('awaiting_feedback')));
    assert.ok(feedbackMessages.some((message) => message.includes('approval-1')));
    await runtime.processCommand('/pc_noca approvals', 'text');
    assert.ok(feedbackMessages.some((message) => message.includes('approval-1')));
    await runtime.processCommand('/pc_noca approve approval-1', 'text');
    assert.ok(feedbackMessages.some((message) => message.includes('Sent **approve**')));
  } finally {
    await disposeRuntime(runtime);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  console.log('All NOCA PC Use tests passed.');
}

runTests().catch((error) => {
  console.error('NOCA PC Use test failure:', error.stack || error.message || error);
  process.exitCode = 1;
});
