/**
 * Adion Forge - Autonomous Tool-Building Pipeline (Optional Powerup)
 *
 * Implements the 5-stage autonomous capability builder:
 *   1. Understand  -> Parse user goal & input/output contract
 *   2. Research    -> Identify approach, APIs, and zero-dep/local libraries
 *   3. Build       -> Synthesize tool code, test suite, and manifest
 *   4. Test        -> Execute tests in ForgeSandbox (with self-heal repair loop)
 *   5. Register    -> Promote verified user-owned tools to ForgeToolRegistry
 *
 * Disabled by default unless enabled via Settings (`forgeEnabled`),
 * `ADION_FORGE_ENABLED=1`, or `/forge on`.
 */

const { EventEmitter } = require('events');
const { ForgeToolRegistry, sanitizeToolId } = require('./toolRegistry');
const { ForgeSandbox } = require('./forgeSandbox');

function extractJsonBlock(rawText) {
  const text = String(rawText || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Model response did not contain a valid JSON object.');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

class AdionForge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.runtime = options.runtime || null;
    this.enabled = options.enabled !== undefined
      ? Boolean(options.enabled)
      : process.env.ADION_FORGE_ENABLED === '1';

    this.registry = options.registry || new ForgeToolRegistry({ baseDir: options.toolsDir });
    this.sandbox = options.sandbox || new ForgeSandbox({
      sandboxRoot: options.sandboxRoot,
      defaultTimeoutMs: options.defaultTimeoutMs
    });
    this.maxRepairAttempts = options.maxRepairAttempts ?? 2;
  }

  init() {
    this.registry.init();
    this.emit('status', { enabled: this.enabled, toolCount: this.registry.tools.size });
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.emit('status', { enabled: this.enabled, toolCount: this.registry.tools.size });
    return { enabled: this.enabled };
  }

  listTools() {
    return this.registry.listTools();
  }

  getTool(id) {
    return this.registry.getTool(id);
  }

  toggleTool(id, enabled) {
    const updated = this.registry.toggleTool(id, enabled);
    if (updated) this.emit('updated', this.listTools());
    return updated;
  }

  deleteTool(id) {
    const res = this.registry.deleteTool(id);
    if (res.success) this.emit('updated', this.listTools());
    return res;
  }

  getToolSummaryForPrompt() {
    if (!this.enabled) return '';
    return this.registry.getToolSummaryForPrompt();
  }

  /**
   * Run a tool's test suite inside ForgeSandbox and record honest pass/fail status.
   */
  async testTool(id, options = {}) {
    if (!this.enabled && !options.bypassEnableCheck) {
      return {
        success: false,
        disabled: true,
        reason: 'Adion Forge powerup is disabled. Enable it in Settings or run `/forge on`.'
      };
    }

    const tool = this.registry.getTool(id);
    if (!tool) {
      return { success: false, reason: `Tool "${id}" not found.` };
    }
    if (!tool.testPath) {
      return { success: false, reason: `Tool "${tool.id}" has no test file configured.` };
    }

    const approvedPermissions = options.approvedPermissions || {};
    const requestedKeys = Object.keys(tool.permissions || {}).filter((key) => tool.permissions[key] === true);
    if (requestedKeys.some((key) => approvedPermissions[key] !== true)) {
      return { success: false, reason: 'Runtime permission approval does not match the tool manifest.' };
    }

    const res = await this.sandbox.executeFile({
      runtime: tool.runtime,
      filePath: tool.testPath,
      companionFiles: [tool.entryPath],
      timeoutMs: options.timeoutMs,
      requestedPermissions: tool.permissions,
      approvedPermissions
    });

    const combinedOutput = [res.stdout, res.stderr].filter(Boolean).join('\n');
    const updated = this.registry.updateTestResult(tool.id, res.success, combinedOutput);
    this.emit('updated', this.listTools());

    return {
      success: res.success,
      tool: updated,
      exitCode: res.exitCode,
      durationMs: res.durationMs,
      stdout: res.stdout,
      stderr: res.stderr
    };
  }

  /**
   * Execute a verified forged tool inside ForgeSandbox.
   */
  async runTool(id, input = {}, options = {}) {
    if (!this.enabled && !options.allowWhenForgeOff) {
      return {
        success: false,
        disabled: true,
        reason: 'Adion Forge powerup is disabled. Enable it in Settings or run `/forge on`.'
      };
    }

    const tool = this.registry.getTool(id);
    if (!tool) {
      return { success: false, reason: `Tool "${id}" not found.` };
    }
    if (!tool.enabled) {
      return { success: false, reason: `Tool "${tool.id}" is currently disabled.` };
    }
    const approvedPermissions = options.approvedPermissions || {};
    const requestedKeys = Object.keys(tool.permissions || {}).filter((key) => tool.permissions[key] === true);
    if (requestedKeys.some((key) => approvedPermissions[key] !== true)) {
      return { success: false, reason: 'Runtime permission approval does not match the tool manifest.' };
    }

    if (tool.testStatus !== 'passed' && !options.allowUntested) {
      return {
        success: false,
        reason: `Tool "${tool.id}" has testStatus="${tool.testStatus}". Run tests first before executing.`
      };
    }

    return this.sandbox.executeFile({
      runtime: tool.runtime,
      filePath: tool.entryPath,
      input,
      timeoutMs: options.timeoutMs,
      requestedPermissions: tool.permissions,
      approvedPermissions: options.approvedPermissions || {}
    });
  }

  /**
   * Build, test, and register a new tool from either explicit code or an LLM goal.
   */
  async buildTool(request = {}, options = {}) {
    if (!this.enabled) {
      return {
        success: false,
        disabled: true,
        reason: 'Adion Forge powerup is disabled. Enable it in Settings or run `/forge on`.'
      };
    }

    const goal = String(request.goal || request.description || '').trim();
    const hasDirectCode = typeof request.code === 'string' && typeof request.testCode === 'string';

    if (!goal && !hasDirectCode) {
      return { success: false, reason: 'A tool goal/description or direct code+testCode is required.' };
    }

    this.emit('build-progress', { stage: 'understand', goal });

    const requestedId = request.id || request.targetToolId || this._matchExistingToolForEdit(goal);
    const existingTool = requestedId ? this.registry.getToolWithSource(requestedId) : null;

    let spec = null;
    if (hasDirectCode) {
      spec = {
        id: sanitizeToolId(requestedId || request.name || goal),
        name: request.name || request.id || existingTool?.name || 'Custom Forged Tool',
        description: goal || request.description || existingTool?.description || 'User-forged tool',
        runtime: request.runtime || existingTool?.runtime || 'node',
        code: request.code,
        testCode: request.testCode,
        inputSchema: request.inputSchema || existingTool?.inputSchema || { type: 'object', properties: {} },
        permissions: request.permissions || existingTool?.permissions || {}
      };
    } else if (existingTool && existingTool.code) {
      spec = await this._editToolWithLLM(existingTool, goal, request);
    } else {
      spec = await this._synthesizeToolWithLLM(goal, request);
    }

    this.emit('build-progress', { stage: 'build', id: spec.id });
    let saved = this.registry.saveTool({ ...spec, testStatus: 'untested' });

    this.emit('build-progress', { stage: 'test', id: saved.id, attempt: 1 });
    let testResult = await this.testTool(saved.id, {
      timeoutMs: options.timeoutMs,
      approvedPermissions: options.approvedPermissions || saved.permissions
    });

    // Self-heal repair loop when LLM synthesis is available
    let attempt = 0;
    while (!testResult.success && !hasDirectCode && attempt < this.maxRepairAttempts && this._hasModelClient()) {
      attempt += 1;
      this.emit('build-progress', { stage: 'repair', id: saved.id, attempt });
      const repaired = await this._repairToolWithLLM(saved, spec, testResult);
      spec = { ...spec, ...repaired };
      saved = this.registry.saveTool({ ...spec, testStatus: 'untested' });
      testResult = await this.testTool(saved.id, {
        timeoutMs: options.timeoutMs,
        approvedPermissions: options.approvedPermissions || saved.permissions
      });
    }

    this.emit('build-progress', {
      stage: testResult.success ? 'registered' : 'failed',
      id: saved.id,
      passed: testResult.success
    });

    return {
      success: testResult.success,
      tool: testResult.tool || this.registry.getTool(saved.id),
      testResult
    };
  }

  _matchExistingToolForEdit(goal) {
    const text = String(goal || '').toLowerCase();
    if (!/\b(fix|update|edit|improve|modify|change|refactor|patch)\b/i.test(text)) {
      return null;
    }
    const matches = [];
    for (const tool of this.registry.listTools()) {
      const id = String(tool.id || '').toLowerCase();
      const name = String(tool.name || '').toLowerCase();
      if ((id && text.includes(id)) || (name && name.length >= 4 && text.includes(name))) {
        matches.push(tool.id);
      }
    }
    return matches.length === 1 ? matches[0] : null;
  }

  _getModelClient() {
    return (this.runtime && (this.runtime.model || this.runtime.modelClient)) || null;
  }

  _hasModelClient() {
    const client = this._getModelClient();
    return Boolean(
      client && (
        typeof client.complete === 'function' ||
        typeof client.chat === 'function' ||
        typeof client.queryJSON === 'function'
      )
    );
  }

  async _callModel(systemPrompt, userPrompt, options = {}) {
    const client = this._getModelClient();
    if (!client) {
      throw new Error('No LLM model client available to synthesize tool code.');
    }
    const callOpts = { maxTokens: 4096, ...options };
    if (typeof client.complete === 'function') {
      return await client.complete(systemPrompt, userPrompt, callOpts);
    }
    if (typeof client.chat === 'function') {
      const chatRes = await client.chat(userPrompt, systemPrompt, callOpts);
      if (chatRes && String(chatRes).trim()) return chatRes;
      const activeProv = client.registry?.getActiveProvider?.();
      const provName = activeProv ? `${activeProv.displayName || activeProv.name} (configured=${activeProv.isConfigured()})` : 'unknown provider';
      throw new Error(`LLM chat returned an empty response from ${provName}. Check your API key and network connection.`);
    }
    if (typeof client.queryJSON === 'function') {
      const jsonRes = await client.queryJSON(userPrompt, systemPrompt, callOpts);
      if (jsonRes) return typeof jsonRes === 'string' ? jsonRes : JSON.stringify(jsonRes);
    }
    throw new Error('Active LLM provider did not return a response.');
  }

  async _synthesizeToolWithLLM(goal, request = {}) {
    if (!this._hasModelClient()) {
      throw new Error('No LLM modelClient available to synthesize tool code.');
    }

    const runtime = request.runtime || 'node';
    const systemPrompt = [
      'You are Adion Forge, an autonomous tool-building engineer.',
      'Design a self-contained, zero-external-dependency tool and a thorough automated test file.',
      'For Node.js tools: read JSON input from process.env.ADION_TOOL_INPUT or stdin, write JSON result to stdout, export `{ run }` (`module.exports = { run }`), AND include `if (require.main === module) { Promise.resolve(run()).catch(e => { console.error(e); process.exit(1); }); }` at the bottom of `tool.js` so CLI/sandbox execution works.',
      'For browser-page extensions (modifying DOM, video, styles, or elements on the active tab), return `{ "script": "..." }` containing self-contained browser JS to execute on the active page.',
      'Design `inputSchema.properties` with human-friendly `title`, `type`, `default`, `minimum`, `maximum`, `enum`, and `description` so the extension popup renders real sliders, toggles, and inputs (never an empty schema).',
      'Respond ONLY with a valid JSON object matching:',
      '{ "id": "kebab-case-id", "name": "Human Name", "description": "What it does", "runtime": "node", "permissions": { "fsRead": false, "fsWrite": false, "network": false, "shell": false }, "inputSchema": { "type": "object", "properties": {} }, "code": "...", "testCode": "..." }'
    ].join('\n');

    const userPrompt = `Build a ${runtime} tool for this goal:\n${goal}`;
    const raw = await this._callModel(systemPrompt, userPrompt, { temperature: 0.2, maxTokens: 4096 });
    const parsed = typeof raw === 'object' && raw !== null ? raw : extractJsonBlock(raw);
    const code = String(parsed.code || '').trim();
    const testCode = String(parsed.testCode || '').trim();
    if (!code || !testCode) {
      throw new Error('Synthesized tool response was missing non-empty `code` or `testCode`.');
    }

    return {
      id: sanitizeToolId(request.id || parsed.id || parsed.name || goal),
      name: parsed.name || request.name || 'Forged Tool',
      description: parsed.description || goal,
      runtime: parsed.runtime || runtime,
      permissions: parsed.permissions || {},
      inputSchema: parsed.inputSchema || { type: 'object', properties: {} },
      code,
      testCode
    };
  }

  /**
   * Perform a surgical, incremental update to an existing tool while preserving
   * its domain logic, exports, and existing test coverage.
   */
  async _editToolWithLLM(existingTool, updateGoal, request = {}) {
    if (!this._hasModelClient()) {
      throw new Error('No LLM model client available to edit tool code.');
    }

    const systemPrompt = [
      'You are Adion Forge performing a SURGICAL UPDATE to an existing tool.',
      'CRITICAL RULES:',
      '1. Preserve ALL existing domain logic, helper functions, exports (`module.exports`), CLI entrypoint (`if (require.main === module)`), and working behavior.',
      '2. Do NOT replace the implementation with a generic key-value boilerplate template.',
      '3. Modify ONLY the lines/sections needed to satisfy the requested update, and extend `testCode` to verify both existing behavior and the new change.',
      '4. Respond ONLY with a valid JSON object matching:',
      '{ "name": "...", "description": "...", "permissions": { "fsRead": false, "fsWrite": false, "network": false, "shell": false }, "inputSchema": { "type": "object", "properties": {} }, "code": "...", "testCode": "..." }'
    ].join('\n');

    const userPrompt = [
      `Existing Tool ID: ${existingTool.id} (${existingTool.runtime})`,
      `Current Description: ${existingTool.description}`,
      `Current Input Schema:\n\`\`\`json\n${JSON.stringify(existingTool.inputSchema || {}, null, 2)}\n\`\`\``,
      `Current code:\n\`\`\`\n${existingTool.code}\n\`\`\``,
      `Current testCode:\n\`\`\`\n${existingTool.testCode || ''}\n\`\`\``,
      `Requested Surgical Update:\n${updateGoal}`
    ].join('\n\n');

    const raw = await this._callModel(systemPrompt, userPrompt, { temperature: 0.1, maxTokens: 4096 });
    const parsed = typeof raw === 'object' && raw !== null ? raw : extractJsonBlock(raw);
    const code = String(parsed.code || '').trim();
    const testCode = String(parsed.testCode || '').trim();
    if (!code || !testCode) {
      throw new Error('Edited tool response was missing non-empty `code` or `testCode`.');
    }

    return {
      id: existingTool.id,
      name: parsed.name || existingTool.name,
      description: parsed.description || existingTool.description,
      runtime: existingTool.runtime,
      permissions: parsed.permissions || existingTool.permissions || {},
      inputSchema: parsed.inputSchema || existingTool.inputSchema || { type: 'object', properties: {} },
      code,
      testCode
    };
  }

  async _repairToolWithLLM(savedTool, prevSpec, testResult) {
    const systemPrompt = [
      'You are Adion Forge debugging a failing tool.',
      'Fix the code and/or testCode so all assertions pass cleanly with exit code 0.',
      'Respond ONLY with JSON: { "code": "...", "testCode": "..." }'
    ].join('\n');

    const userPrompt = [
      `Tool: ${savedTool.id} (${savedTool.description})`,
      `Previous code:\n\`\`\`\n${prevSpec.code}\n\`\`\``,
      `Previous testCode:\n\`\`\`\n${prevSpec.testCode}\n\`\`\``,
      `Test failure (exitCode=${testResult.exitCode}):\nstdout:\n${testResult.stdout}\nstderr:\n${testResult.stderr}`
    ].join('\n\n');

    const raw = await this._callModel(systemPrompt, userPrompt, { temperature: 0.1 });
    const parsed = typeof raw === 'object' && raw !== null ? raw : extractJsonBlock(raw);
    return {
      code: typeof parsed.code === 'string' ? parsed.code : prevSpec.code,
      testCode: typeof parsed.testCode === 'string' ? parsed.testCode : prevSpec.testCode
    };
  }

  /**
   * Handle `/forge ...` slash commands from the Copilot chat bar.
   */
  async handleSlashCommand(rawText) {
    const trimmed = String(rawText || '').trim();
    const rest = trimmed.replace(/^\/forge\b/i, '').trim();

    if (!rest || /^status$/i.test(rest)) {
      const tools = this.listTools();
      return {
        handled: true,
        success: true,
        message: `Adion Forge Powerup is **${this.enabled ? 'ENABLED' : 'DISABLED'}** (${tools.length} forged tool(s) registered).`
      };
    }

    if (/^(on|enable)$/i.test(rest)) {
      this.setEnabled(true);
      return { handled: true, success: true, message: 'Adion Forge Powerup **enabled**. You can now run `/forge build <goal>`, `/forge list`, `/forge test <id>`, or `/forge run <id>`.' };
    }

    if (/^(off|disable)$/i.test(rest)) {
      this.setEnabled(false);
      return { handled: true, success: true, message: 'Adion Forge Powerup **disabled**.' };
    }

    if (/^list$/i.test(rest)) {
      const tools = this.listTools();
      if (tools.length === 0) {
        return { handled: true, success: true, message: 'No forged tools registered yet.' };
      }
      const lines = tools.map((t) => `- \`${t.id}\` (${t.runtime}, test: **${t.testStatus}**, ${t.enabled ? 'enabled' : 'disabled'}) — ${t.description}`);
      return { handled: true, success: true, message: `**Forged Tools (${tools.length}):**\n${lines.join('\n')}` };
    }

    const testMatch = rest.match(/^test\s+(\S+)$/i);
    if (testMatch) {
      const res = await this.testTool(testMatch[1]);
      return {
        handled: true,
        ...res,
        message: res.success
          ? `Tool \`${testMatch[1]}\` passed tests in ${res.durationMs}ms.`
          : (res.reason || `Tool \`${testMatch[1]}\` failed tests:\n\`\`\`\n${res.stderr || res.stdout}\n\`\`\``)
      };
    }

    const deleteMatch = rest.match(/^delete\s+(\S+)$/i);
    if (deleteMatch) {
      const res = this.deleteTool(deleteMatch[1]);
      return {
        handled: true,
        ...res,
        message: res.success ? `Deleted forged tool \`${res.id}\`.` : res.reason
      };
    }

    const runMatch = rest.match(/^run\s+(\S+)(?:\s+([\s\S]+))?$/i);
    if (runMatch) {
      let input = {};
      if (runMatch[2]) {
        try {
          input = JSON.parse(runMatch[2]);
        } catch (err) {
          return { handled: true, success: false, message: `Invalid JSON input: ${err.message}` };
        }
      }
      const res = await this.runTool(runMatch[1], input);
      return {
        handled: true,
        ...res,
        message: res.success
          ? `Tool \`${runMatch[1]}\` output:\n\`\`\`json\n${JSON.stringify(res.output, null, 2)}\n\`\`\``
          : (res.reason || res.stderr || 'Tool execution failed.')
      };
    }

    const editMatch = rest.match(/^(?:edit|update|fix)\s+(\S+)\s+([\s\S]+)$/i);
    if (editMatch) {
      const res = await this.buildTool({ id: editMatch[1], goal: editMatch[2].trim() });
      return {
        handled: true,
        ...res,
        message: res.success
          ? `Updated and verified tool \`${res.tool.id}\` (${res.tool.runtime}).`
          : (res.reason || `Failed to update tool \`${editMatch[1]}\`:\n\`\`\`\n${res.testResult?.stderr || res.testResult?.stdout || ''}\n\`\`\``)
      };
    }

    const goal = rest.replace(/^build\s+/i, '').trim();
    const res = await this.buildTool({ goal });
    return {
      handled: true,
      ...res,
      message: res.success
        ? `Forged and verified tool \`${res.tool.id}\` (${res.tool.runtime}). Run it with \`/forge run ${res.tool.id}\`.`
        : (res.reason || `Failed to verify forged tool:\n\`\`\`\n${res.testResult?.stderr || res.testResult?.stdout || ''}\n\`\`\``)
    };
  }
}

module.exports = {
  AdionForge,
  extractJsonBlock
};
