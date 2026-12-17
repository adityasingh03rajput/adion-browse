/**
 * Adion Forge - Isolated Execution Sandbox
 *
 * Executes forged tools and their test suites in an isolated per-run directory
 * with sanitized environment variables, strict timeouts, and permission checks.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HIGH_RISK_PERMISSIONS = ['fsWrite', 'network', 'shell'];

const SECRET_ENV_PATTERN = /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTH)/i;

function buildSanitizedEnv(extraEnv = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (SECRET_ENV_PATTERN.test(k)) continue;
    if (v !== undefined) clean[k] = v;
  }
  return { ...clean, ...extraEnv };
}

function evaluatePermissions(requested = {}, approved = {}) {
  const missing = [];
  for (const perm of HIGH_RISK_PERMISSIONS) {
    if (requested[perm] && !approved[perm]) {
      missing.push(perm);
    }
  }
  return {
    allowed: missing.length === 0,
    requiresApproval: missing.length > 0,
    missingPermissions: missing
  };
}

function resolveRuntimeCommand(runtime, scriptPath) {
  switch (runtime) {
    case 'python':
      return { cmd: process.platform === 'win32' ? 'python' : 'python3', args: [scriptPath] };
    case 'powershell':
      return {
        cmd: 'powershell.exe',
        args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath]
      };
    case 'node':
    default:
      return { cmd: process.execPath, args: [scriptPath] };
  }
}

class ForgeSandbox {
  constructor(options = {}) {
    this.sandboxRoot = options.sandboxRoot || path.join(process.cwd(), '.data', 'forge', 'sandbox');
    this.defaultTimeoutMs = options.defaultTimeoutMs || 15000;
  }

  /**
   * Execute a script inside an isolated sandbox directory.
   */
  async executeFile({ runtime = 'node', filePath, companionFiles = [], input = {}, timeoutMs, approvedPermissions = {}, requestedPermissions = {} }) {
    if (!filePath || !fs.existsSync(filePath)) {
      return { success: false, exitCode: -1, stdout: '', stderr: `Script not found: ${filePath}` };
    }

    const permCheck = evaluatePermissions(requestedPermissions, approvedPermissions);
    if (!permCheck.allowed) {
      return {
        success: false,
        requiresApproval: true,
        missingPermissions: permCheck.missingPermissions,
        exitCode: -1,
        stdout: '',
        stderr: `Execution blocked: requires user approval for [${permCheck.missingPermissions.join(', ')}].`
      };
    }

    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const runDir = path.join(this.sandboxRoot, runId);
    fs.mkdirSync(runDir, { recursive: true });

    for (const extra of companionFiles) {
      if (extra && fs.existsSync(extra)) {
        fs.copyFileSync(extra, path.join(runDir, path.basename(extra)));
      }
    }
    const stagedScript = path.join(runDir, path.basename(filePath));
    fs.copyFileSync(filePath, stagedScript);

    const serializedInput = JSON.stringify(input ?? {});
    const env = buildSanitizedEnv({
      ADION_FORGE_SANDBOX: '1',
      ADION_TOOL_INPUT: serializedInput,
      ...(runtime === 'node' ? { ELECTRON_RUN_AS_NODE: '1' } : {})
    });

    const { cmd, args } = resolveRuntimeCommand(runtime, stagedScript);
    const limitMs = Math.max(500, Number(timeoutMs) || this.defaultTimeoutMs);
    const startTime = Date.now();

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      let settled = false;

      const child = spawn(cmd, args, {
        cwd: runDir,
        env,
        windowsHide: true
      });

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch (_) {
          // ignore kill error
        }
      }, limitMs);

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });

      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this._cleanup(runDir);
        resolve({
          success: false,
          exitCode: -1,
          durationMs: Date.now() - startTime,
          stdout,
          stderr: err.message
        });
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this._cleanup(runDir);

        const trimmedOut = stdout.trim();
        let parsedOutput = null;
        if (trimmedOut) {
          try {
            parsedOutput = JSON.parse(trimmedOut);
          } catch (_) {
            // Leave parsedOutput null if plain text
          }
        }

        const exitCode = typeof code === 'number' ? code : -1;
        resolve({
          success: !timedOut && exitCode === 0,
          timedOut,
          exitCode,
          durationMs: Date.now() - startTime,
          stdout: trimmedOut,
          stderr: timedOut ? `Execution timed out after ${limitMs}ms.\n${stderr}`.trim() : stderr.trim(),
          output: parsedOutput !== null ? parsedOutput : trimmedOut
        });
      });

      try {
        child.stdin.write(serializedInput);
        child.stdin.end();
      } catch (_) {
        // ignore closed stdin
      }
    });
  }

  _cleanup(runDir) {
    try {
      fs.rmSync(runDir, { recursive: true, force: true });
    } catch (_) {
      // best-effort cleanup
    }
  }
}

module.exports = {
  ForgeSandbox,
  buildSanitizedEnv,
  evaluatePermissions,
  HIGH_RISK_PERMISSIONS
};
