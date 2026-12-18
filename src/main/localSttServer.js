const { spawn } = require('child_process');
const path = require('path');

/**
 * Adion Browse - Local Offline STT Server Manager
 *
 * Starts scripts/local_stt_server.py (faster-whisper) on loopback and exposes
 * a tiny status API for the main process. The HTTP endpoint is the same
 * /inference API STTEngine already uses for whisper.cpp-compatible servers.
 */
class LocalSttServer {
  constructor({ scriptPath, host = '127.0.0.1', port = 8080, log = () => {} } = {}) {
    this.scriptPath = scriptPath;
    this.host = host;
    this.port = port;
    this.log = log;
    this.child = null;
    this.starting = false;
    this.adopted = false;
    this.lastError = null;
  }

  get healthUrl() {
    return `http://${this.host}:${this.port}/health`;
  }

  get inferenceUrl() {
    return `http://${this.host}:${this.port}/inference`;
  }

  isRunning() {
    return Boolean(this.child && !this.child.killed && this.child.exitCode == null) || this.adopted;
  }

  async checkHealth(timeoutMs = 700) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.healthUrl, { signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      return { ok: true, ready: data.ready !== false, model: data.model || null };
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async waitHealthy(timeoutMs = 20000, child = null) {
    const deadline = Date.now() + timeoutMs;
    const proc = child || this.child;
    while (Date.now() < deadline) {
      if (proc && (proc.exitCode != null || proc.signalCode != null)) return null;
      const health = await this.checkHealth(700);
      if (health && health.ok) return health;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return null;
  }

  async start(waitMs = 20000) {
    if (this.isRunning() || this.starting) return this.status();

    // Adopt an already-running compatible server instead of fighting over :8080.
    const existing = await this.checkHealth(700);
    if (existing && existing.ok) {
      this.adopted = true;
      this.lastError = null;
      this.log(`Local STT already healthy on ${this.healthUrl}${existing.model ? ` (${existing.model})` : ''}`);
      return this.status();
    }

    this.starting = true;
    this.lastError = null;
    this.adopted = false;
    const deadline = Date.now() + waitMs;

    const candidates = [
      { cmd: 'py', args: ['-3', this.scriptPath] },
      { cmd: 'python', args: [this.scriptPath] },
      { cmd: 'python3', args: [this.scriptPath] }
    ];

    try {
      for (const candidate of candidates) {
        const child = spawn(candidate.cmd, candidate.args, {
          cwd: path.dirname(this.scriptPath),
          windowsHide: true,
          env: { ...process.env, ADION_LOCAL_STT_HOST: this.host, ADION_LOCAL_STT_PORT: String(this.port) }
        });
        this.child = child;

        const prefix = `[LocalSTT:${candidate.cmd}]`;
        child.stdout.on('data', (chunk) => {
          for (const line of String(chunk).split(/\r?\n/).filter(Boolean)) this.log(`${prefix} ${line}`);
        });
        child.stderr.on('data', (chunk) => {
          for (const line of String(chunk).split(/\r?\n/).filter(Boolean)) this.log(`${prefix} ${line}`);
        });
        child.on('error', (err) => {
          this.lastError = err;
          this.log(`${prefix} spawn error: ${err.message}`);
        });
        child.on('exit', (code) => {
          if (this.child === child) {
            this.child = null;
            this.starting = false;
          }
          this.log(`${prefix} exited with code ${code}`);
        });

        this.log(`Starting offline STT via ${candidate.cmd} ${candidate.args.join(' ')}...`);
        const remainingMs = Math.max(500, deadline - Date.now());
        const health = await this.waitHealthy(remainingMs, child);
        if (health && health.ok) {
          this.starting = false;
          this.lastError = null;
          this.log(`Offline STT ready on ${this.healthUrl}${health.model ? ` (${health.model})` : ''}`);
          return this.status();
        }

        try { child.kill(); } catch (_) {}
        if (this.child === child) this.child = null;
        this.lastError = new Error(`${candidate.cmd} did not become healthy within 20s`);
      }
    } finally {
      this.starting = false;
    }

    return this.status();
  }

  async ensureReady(timeoutMs = 4000) {
    if (this.isRunning() || this.starting || this.adopted) {
      const health = await this.waitHealthy(timeoutMs);
      if (!health && this.adopted) this.adopted = false;
      return this.status();
    }
    return this.start(timeoutMs);
  }

  async stop() {
    this.adopted = false;
    if (!this.child) return this.status();
    const child = this.child;
    this.child = null;
    try { child.kill(); } catch (_) {}
    this.log('Offline STT server stopped.');
    return this.status();
  }

  status() {
    return {
      running: this.isRunning(),
      starting: this.starting,
      healthy: this.adopted ? true : undefined,
      pid: this.child ? this.child.pid : null,
      adopted: this.adopted,
      host: this.host,
      port: this.port,
      healthUrl: this.healthUrl,
      inferenceUrl: this.inferenceUrl,
      lastError: this.lastError ? this.lastError.message : null
    };
  }
}

module.exports = LocalSttServer;
