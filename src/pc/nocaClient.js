'use strict';

const crypto = require('crypto');
const { spawn } = require('child_process');

const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_BYTES = 96 * 1024;
const MAX_GOAL_CHARS = 4_000;
const NOCA_SETUP_URL = 'https://github.com/NVIDIA/NOCA';
const SAFE_TARGET = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function stripTerminalFormatting(value) {
  return String(value || '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function readJson(text) {
  try {
    return JSON.parse(String(text || '').trim());
  } catch (_) {
    return null;
  }
}

function parsePcNocaCommand(input) {
  const match = String(input || '').trim().match(/^\/pc_noca(?:\s+([\s\S]*))?$/i);
  if (!match) return null;

  let args = (match[1] || '').trim();
  let target = null;
  const targetMatch = args.match(/^--target(?:=|\s+)([^\s]+)(?:\s+([\s\S]*))?$/i);
  if (targetMatch) {
    target = targetMatch[1];
    args = (targetMatch[2] || '').trim();
  }

  if (!args || /^(?:help|--help|-h)$/i.test(args)) return { action: 'help', target };
  if (/^setup$/i.test(args)) return { action: 'setup', target };
  const selectMatch = args.match(/^(?:use|select|target)\s+([A-Za-z0-9][A-Za-z0-9._-]{0,127})$/i);
  if (selectMatch) return { action: 'select', target: selectMatch[1] };
  if (/^(?:list|sandboxes)$/i.test(args)) return { action: 'list', target };
  if (/^status(?:\s+([A-Za-z0-9._-]+))?$/i.test(args)) {
    return { action: 'status', taskId: args.match(/^status(?:\s+([A-Za-z0-9._-]+))?$/i)?.[1] || null, target };
  }
  if (/^result(?:\s+([A-Za-z0-9._-]+))?$/i.test(args)) {
    return { action: 'result', taskId: args.match(/^result(?:\s+([A-Za-z0-9._-]+))?$/i)?.[1] || null, target };
  }
  if (/^stop(?:\s+([A-Za-z0-9._-]+))?$/i.test(args)) {
    return { action: 'stop', taskId: args.match(/^stop(?:\s+([A-Za-z0-9._-]+))?$/i)?.[1] || null, target };
  }
  if (/^(?:approvals|feedback)(?:\s+([A-Za-z0-9._-]+))?$/i.test(args)) {
    return { action: 'feedback', taskId: args.match(/^(?:approvals|feedback)(?:\s+([A-Za-z0-9._-]+))?$/i)?.[1] || null, target };
  }

  let actionMatch = args.match(/^(approve|deny)\s+(\S+?)(?:\s+--task-id(?:=|\s+)([A-Za-z0-9._-]+))?$/i);
  if (actionMatch) {
    return { action: actionMatch[1].toLowerCase(), requestId: actionMatch[2], taskId: actionMatch[3] || null, target };
  }
  actionMatch = args.match(/^reply\s+(\S+)\s+([\s\S]+?)(?:\s+--task-id(?:=|\s+)([A-Za-z0-9._-]+))?$/i);
  if (actionMatch) {
    return { action: 'reply', requestId: actionMatch[1], message: actionMatch[2].trim(), taskId: actionMatch[3] || null, target };
  }

  if (/^(?:help|--help|-h|setup|use|select|target|list|sandboxes|status|result|stop|approvals|feedback|approve|deny|reply)(?:\s|$)/i.test(args)) {
    return { action: 'invalid', target };
  }
  return { action: 'run', goal: args, target };
}

function createNocaClient(options = {}) {
  const env = options.env || process.env;
  const platform = options.platform || process.platform;
  const spawnProcess = options.spawn || spawn;
  const outputLimit = Number.isInteger(options.maxOutputBytes) && options.maxOutputBytes > 0
    ? options.maxOutputBytes
    : MAX_OUTPUT_BYTES;

  const explicitCommand = options.command || env.ADION_NOCA_CLI;
  const usesWsl = !explicitCommand && platform === 'win32';
  const command = explicitCommand || (usesWsl ? 'wsl.exe' : 'noca');
  const prefixArgs = Array.isArray(options.commandArgs)
    ? options.commandArgs.slice()
    : usesWsl
      ? [
          ...(env.ADION_NOCA_WSL_DISTRO ? ['--distribution', String(env.ADION_NOCA_WSL_DISTRO)] : []),
          '--exec',
          'bash',
          '-lc',
          'exec "$@"',
          '--',
          String(env.ADION_NOCA_WSL_BIN || 'noca')
        ]
      : [];

  let lastTask = null;

  function getSavedTarget() {
    try {
      return typeof options.getSavedTarget === 'function' ? String(options.getSavedTarget() || '').trim() : '';
    } catch (_) {
      return '';
    }
  }

  function rememberTarget(target) {
    try {
      if (typeof options.setSavedTarget === 'function') options.setSavedTarget(target);
    } catch (error) {
      throw new Error(`Sandbox selected for this session, but Adion could not save the default target: ${error.message || 'profile write failed'}`);
    }
  }

  function configuredTarget() {
    return String(env.ADION_NOCA_TARGET || env.NOCA_TARGET || getSavedTarget() || '').trim();
  }

  function validateTarget(targetValue) {
    const target = String(targetValue || '').trim();
    if (!target) throw new Error('Choose a NOCA sandbox with `/pc_noca use <sandbox>` or run `/pc_noca setup`.');
    if (!SAFE_TARGET.test(target)) {
      throw new Error('NOCA target must be a sandbox name or ID using letters, numbers, dots, underscores, or hyphens.');
    }
    return target;
  }

  function linkedReadySandboxes(sandboxes) {
    return (Array.isArray(sandboxes) ? sandboxes : []).filter((sandbox) =>
      String(sandbox.state || '').toLowerCase() === 'ready' && Boolean(sandbox.linkedVM)
    );
  }

  async function resolveTarget(targetOverride, optionsForTarget = {}) {
    const explicit = String(targetOverride || '').trim();
    const lastUsed = optionsForTarget.preferLastTask ? lastTask?.target : '';
    const target = explicit || lastUsed || configuredTarget() || lastTask?.target || '';
    if (target) return validateTarget(target);

    const { sandboxes } = await listSandboxes();
    const candidates = linkedReadySandboxes(sandboxes);
    if (candidates.length === 1) {
      const discovered = validateTarget(candidates[0].id);
      rememberTarget(discovered);
      return discovered;
    }
    if (candidates.length > 1) {
      const choices = candidates.map((sandbox) => sandbox.id).join(', ');
      throw new Error(`Found multiple ready, linked NOCA sandboxes (${choices}). Choose once with /pc_noca use <sandbox>, then just send short tasks such as /pc_noca send hi to tillu.`);
    }

    const ready = (Array.isArray(sandboxes) ? sandboxes : [])
      .filter((sandbox) => String(sandbox.state || '').toLowerCase() === 'ready');
    const detail = ready.length
      ? `Ready sandboxes are not linked to a target VM: ${ready.map((sandbox) => sandbox.id).join(', ')}. Link one with NOCA before sending a desktop task.`
      : 'No ready sandbox linked to a desktop target was found.';
    throw new Error(`${detail} Run /pc_noca setup for a checklist, or choose a ready sandbox with /pc_noca use <sandbox>.`);
  }

  function run(args, runOptions = {}) {
    if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string')) {
      return Promise.reject(new Error('Invalid NOCA CLI arguments.'));
    }
    const timeoutMs = Number.isFinite(runOptions.timeoutMs) && runOptions.timeoutMs > 0
      ? Math.min(runOptions.timeoutMs, 180_000)
      : DEFAULT_TIMEOUT_MS;
    const childArgs = [...prefixArgs, ...args];

    return new Promise((resolve, reject) => {
      let child;
      let settled = false;
      let timedOut = false;
      let stdout = '';
      let stderr = '';
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let truncated = false;

      const appendBounded = (current, chunk, currentBytes) => {
        const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
        const remaining = Math.max(0, outputLimit - currentBytes);
        const bytes = Buffer.byteLength(text, 'utf8');
        if (bytes > remaining) truncated = true;
        if (!remaining) return [current, currentBytes];
        const clipped = bytes > remaining
          ? Buffer.from(text, 'utf8').subarray(0, remaining).toString('utf8')
          : text;
        return [current + clipped, currentBytes + Buffer.byteLength(clipped, 'utf8')];
      };

      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (runOptions.signal) runOptions.signal.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve(result);
      };
      const onAbort = () => {
        try { child?.kill(); } catch (_) {}
        finish(new Error('NOCA command was cancelled.'));
      };

      const timer = setTimeout(() => {
        timedOut = true;
        try { child?.kill(); } catch (_) {}
      }, timeoutMs);
      timer.unref?.();

      try {
        child = spawnProcess(command, childArgs, {
          cwd: options.cwd,
          env: options.childEnv || env,
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        });
      } catch (error) {
        finish(new Error(error && error.code === 'ENOENT'
          ? `NOCA CLI was not found. Install and configure NOCA before using /pc_noca. See ${NOCA_SETUP_URL}.`
          : `Could not start NOCA CLI: ${error.message || 'unknown error'}`));
        return;
      }

      if (runOptions.signal) {
        if (runOptions.signal.aborted) {
          onAbort();
          return;
        }
        runOptions.signal.addEventListener('abort', onAbort, { once: true });
      }

      child.stdout?.on('data', (chunk) => {
        [stdout, stdoutBytes] = appendBounded(stdout, chunk, stdoutBytes);
      });
      child.stderr?.on('data', (chunk) => {
        [stderr, stderrBytes] = appendBounded(stderr, chunk, stderrBytes);
      });
      child.once('error', (error) => {
        finish(new Error(error && error.code === 'ENOENT'
          ? `NOCA CLI was not found. Install and configure NOCA before using /pc_noca. See ${NOCA_SETUP_URL}.`
          : `Could not start NOCA CLI: ${error.message || 'unknown error'}`));
      });
      child.once('close', (code, signal) => {
        if (timedOut) {
          finish(new Error(`NOCA CLI timed out after ${Math.round(timeoutMs / 1000)} seconds.`));
          return;
        }
        finish(null, {
          code: Number.isInteger(code) ? code : 1,
          signal: signal || null,
          stdout: stripTerminalFormatting(stdout),
          stderr: stripTerminalFormatting(stderr),
          truncated
        });
      });
    });
  }

  async function checkedRun(args, runOptions = {}) {
    const result = await run(args, runOptions);
    if (result.code !== 0) {
      const details = result.stderr || result.stdout || `exit code ${result.code}`;
      throw new Error(`NOCA command failed: ${details.slice(0, 2_000)}`);
    }
    return result;
  }

  async function resolveTask(targetOverride, taskIdOverride) {
    const target = await resolveTarget(targetOverride || lastTask?.target, { preferLastTask: true });
    const taskId = String(taskIdOverride || lastTask?.taskId || '').trim();
    if (!taskId) throw new Error('No NOCA task is selected. Start one with /pc_noca <task>, or pass a task ID to the command.');
    if (!SAFE_TASK_ID.test(taskId)) throw new Error('Invalid NOCA task ID.');
    return { target, taskId };
  }

  function createTaskId() {
    return `adion-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  }

  async function startTask(goal, targetOverride) {
    const query = String(goal || '').trim();
    if (!query) throw new Error('Add a desktop task after /pc_noca.');
    if (query.length > MAX_GOAL_CHARS) throw new Error(`NOCA task text must be ${MAX_GOAL_CHARS} characters or fewer.`);
    const target = await resolveTarget(targetOverride);
    const taskId = createTaskId();
    // Keep the generated identity even if the CLI times out after the remote
    // harness accepted the request; the user can still query or stop that task.
    lastTask = { target, taskId };

    // Deliberately do not pass --approve-tools: NOCA's own approval policy stays in control.
    const started = await checkedRun(
      ['task', 'start', target, '--task-id', taskId, '--query', query],
      { timeoutMs: 90_000 }
    );

    let currentStatus = null;
    let statusError = null;
    try {
      currentStatus = await getTaskStatus(target, taskId);
    } catch (error) {
      statusError = error.message;
    }

    return {
      target,
      taskId,
      state: currentStatus?.state || 'starting',
      startOutput: started.stdout,
      status: currentStatus,
      statusError
    };
  }

  async function getTaskStatus(targetOverride, taskIdOverride) {
    const { target, taskId } = await resolveTask(targetOverride, taskIdOverride);
    const result = await checkedRun(['task', 'status', target, '--task-id', taskId, '--output', 'json']);
    const payload = readJson(result.stdout);
    const state = String(payload?.state || payload?.status || 'unknown').trim().toLowerCase();
    const reason = String(payload?.reason || '').trim();
    const pendingRequests = Array.isArray(payload?.requests)
      ? payload.requests
          .filter((request) => request && String(request.status || '').toLowerCase() === 'pending')
          .map((request) => ({
            requestId: String(request.request_id || request.id || ''),
            kind: String(request.kind || 'request'),
            status: String(request.status || 'pending'),
            payload: request.payload && typeof request.payload === 'object' ? request.payload : {}
          }))
      : [];
    const terminal = ['completed', 'succeeded', 'done', 'failed', 'stopped', 'canceled', 'cancelled', 'interrupted', 'timeout', 'timed_out'].includes(state);
    let resultText = '';
    let resultError = '';
    if (terminal) {
      try {
        const taskResult = await checkedRun(['task', 'result', target, '--task-id', taskId, '--output', 'json']);
        resultText = taskResult.stdout;
      } catch (error) {
        resultError = error.message;
      }
    }
    lastTask = { target, taskId };
    return { target, taskId, state, reason, pendingRequests, statusText: result.stdout, resultText, resultError };
  }

  async function getTaskResult(targetOverride, taskIdOverride) {
    const { target, taskId } = await resolveTask(targetOverride, taskIdOverride);
    const result = await checkedRun(['task', 'result', target, '--task-id', taskId, '--output', 'json']);
    lastTask = { target, taskId };
    return { target, taskId, resultText: result.stdout };
  }

  async function stopTask(targetOverride, taskIdOverride) {
    const { target, taskId } = await resolveTask(targetOverride, taskIdOverride);
    const result = await checkedRun(['task', 'stop', target, '--task-id', taskId], { timeoutMs: 90_000 });
    lastTask = { target, taskId };
    return { target, taskId, output: result.stdout || 'Stop requested.' };
  }

  async function listFeedback(targetOverride, taskIdOverride) {
    const status = await getTaskStatus(targetOverride, taskIdOverride);
    const requests = status.pendingRequests || [];
    return {
      target: status.target,
      taskId: status.taskId,
      requests,
      output: requests.length ? JSON.stringify(requests, null, 2) : '(No pending NOCA feedback or approval requests.)'
    };
  }

  async function respondToFeedback(targetOverride, taskIdOverride, requestId, response) {
    const { target, taskId } = await resolveTask(targetOverride, taskIdOverride);
    const id = String(requestId || '').trim();
    if (!SAFE_REQUEST_ID.test(id)) throw new Error('Invalid NOCA feedback request ID.');

    let responseArgs;
    if (response && (response.decision === 'approve' || response.decision === 'deny')) {
      responseArgs = ['--decision', response.decision];
    } else {
      const message = String(response?.message || '').trim();
      if (!message || message.length > 2_000) throw new Error('Feedback reply must contain 1–2,000 characters.');
      responseArgs = ['--message', message];
    }

    const result = await checkedRun([
      'task', 'respond', target,
      '--task-id', taskId,
      '--request-id', id,
      ...responseArgs
    ], { timeoutMs: 60_000 });
    lastTask = { target, taskId };
    return { target, taskId, requestId: id, output: result.stdout || 'Response sent to NOCA.' };
  }

  async function listSandboxes() {
    const result = await checkedRun(['sandbox', 'list', '--output', 'json']);
    const payload = readJson(result.stdout);
    const records = Array.isArray(payload) ? payload : Array.isArray(payload?.sandboxes) ? payload.sandboxes : [];
    const sandboxes = records.map((record) => ({
      id: String(record?.id || record?.name || '').trim(),
      state: String(record?.state || record?.status || 'unknown').trim().toLowerCase(),
      linkedVM: String(record?.linked_vm || record?.linkedVM || '').trim(),
      agent: String(record?.agent || record?.agent_runtime || '').trim(),
      interface: String(record?.interface || '').trim()
    })).filter((record) => record.id);
    return {
      sandboxes,
      output: result.stdout || '(NOCA returned no sandbox entries.)'
    };
  }

  async function selectTarget(targetValue) {
    const target = validateTarget(targetValue);
    const { sandboxes } = await listSandboxes();
    const selected = sandboxes.find((sandbox) => sandbox.id === target);
    if (!selected) throw new Error(`NOCA sandbox ${target} was not found. Run /pc_noca list to see available sandboxes.`);
    if (selected.state !== 'ready') throw new Error(`NOCA sandbox ${target} is ${selected.state}, not ready. Start or repair it with the NOCA CLI first.`);
    if (!selected.linkedVM) throw new Error(`NOCA sandbox ${target} is not linked to a desktop target VM. Link it with the NOCA CLI first.`);
    rememberTarget(target);
    return { target, sandbox: selected };
  }

  async function getSetupStatus() {
    const runCheck = async (args) => {
      try {
        const result = await run(args, { timeoutMs: 30_000 });
        return {
          ok: result.code === 0,
          output: result.stdout || result.stderr || (result.code === 0 ? 'OK' : `exit code ${result.code}`)
        };
      } catch (error) {
        return { ok: false, output: error.message || 'check failed' };
      }
    };

    const [version, gateway, router, routesResult, sandboxResult] = await Promise.all([
      runCheck(['version']),
      runCheck(['gateway', 'status', '--output', 'json']),
      runCheck(['router', 'status', '--output', 'json']),
      runCheck(['router', 'route', 'list', '--output', 'json']),
      (async () => {
        try {
          return { ok: true, ...(await listSandboxes()) };
        } catch (error) {
          return { ok: false, output: error.message || 'sandbox list failed', sandboxes: [] };
        }
      })()
    ]);
    const gatewayPayload = readJson(gateway.output);
    const gatewayState = String(gatewayPayload?.status || gatewayPayload?.service_state || gatewayPayload?.lifecycle || '').toLowerCase();
    const gatewayReady = gateway.ok && ['running', 'connected', 'ready'].includes(gatewayState);
    const routerPayload = readJson(router.output);
    const routerHealthy = router.ok && routerPayload?.healthy === true;
    const routePayload = readJson(routesResult.output);
    const routes = Array.isArray(routePayload?.routes) ? routePayload.routes : [];
    const routeAliases = routes.map((route) => String(route?.alias || '').trim()).filter(Boolean);
    const requiredRoutes = ['noca/planning', 'noca/general'];
    const missingRoutes = requiredRoutes.filter((alias) => !routeAliases.includes(alias));
    const sandboxes = sandboxResult.sandboxes || [];
    const usableSandboxes = linkedReadySandboxes(sandboxes);
    let autoSelected = null;
    if (usableSandboxes.length === 1 && !configuredTarget()) {
      autoSelected = usableSandboxes[0].id;
      rememberTarget(autoSelected);
    }
    const selectedTarget = configuredTarget() || autoSelected || '';
    const selectedSandbox = selectedTarget ? sandboxes.find((sandbox) => sandbox.id === selectedTarget) : null;
    const selectedTargetUsable = Boolean(selectedSandbox && linkedReadySandboxes([selectedSandbox]).length === 1);
    return {
      version,
      gateway: { ...gateway, state: gatewayState || (gateway.ok ? 'unknown' : 'unavailable'), ready: gatewayReady },
      router: {
        ...router,
        healthy: routerHealthy,
        providers: Number.isFinite(routerPayload?.providers) ? routerPayload.providers : 0,
        routeCount: Number.isFinite(routerPayload?.routes) ? routerPayload.routes : routeAliases.length
      },
      routes: { ...routesResult, aliases: routeAliases, missingRequired: missingRoutes },
      sandboxCheck: { ok: sandboxResult.ok, output: sandboxResult.output },
      sandboxes,
      usableSandboxes,
      selectedTarget,
      selectedTargetUsable,
      autoSelected
    };
  }

  async function getVersion() {
    const result = await checkedRun(['version'], { timeoutMs: 15_000 });
    return { output: result.stdout || '(NOCA CLI version returned no output.)' };
  }

  function getLastTask() {
    return lastTask ? { ...lastTask } : null;
  }

  return {
    startTask,
    getTaskStatus,
    getTaskResult,
    stopTask,
    listFeedback,
    respondToFeedback,
    listSandboxes,
    selectTarget,
    getSetupStatus,
    getSavedTarget,
    getVersion,
    getLastTask,
    resolveTarget,
    run
  };
}

module.exports = {
  createNocaClient,
  parsePcNocaCommand,
  stripTerminalFormatting,
  NOCA_SETUP_URL,
  MAX_GOAL_CHARS
};
