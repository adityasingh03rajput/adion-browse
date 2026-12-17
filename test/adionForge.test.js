const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { AdionForge } = require('../src/control-plane/forge/forgePipeline');
const { buildSanitizedEnv, evaluatePermissions } = require('../src/control-plane/forge/forgeSandbox');
const McpServer = require('../src/mcp/mcpServer');

async function runTests() {
  console.log('--- Running Adion Forge Unit Tests ---');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-forge-test-'));
  const toolsDir = path.join(tmpRoot, 'tools');
  const sandboxRoot = path.join(tmpRoot, 'sandbox');

  try {
    // Test 1: Disabled by default (opt-in powerup)
    const forge = new AdionForge({ toolsDir, sandboxRoot });
    forge.init();
    assert.strictEqual(forge.isEnabled(), false, 'Forge must be disabled by default');

    const disabledBuild = await forge.buildTool({ goal: 'add two numbers' });
    assert.strictEqual(disabledBuild.success, false);
    assert.strictEqual(disabledBuild.disabled, true);
    console.log('✓ Test 1: Adion Forge is opt-in (disabled by default) and refuses cleanly when off');

    // Test 2: Enable, build, test, and run a Node tool in isolated sandbox
    forge.setEnabled(true);
    const buildRes = await forge.buildTool({
      id: 'sum-numbers',
      name: 'Sum Numbers',
      goal: 'Sum an array of numbers',
      runtime: 'node',
      code: [
        'function run(input) {',
        '  const nums = Array.isArray(input?.numbers) ? input.numbers : [];',
        '  return { total: nums.reduce((a, b) => a + Number(b), 0) };',
        '}',
        'if (require.main === module) {',
        '  const input = JSON.parse(process.env.ADION_TOOL_INPUT || "{}");',
        '  console.log(JSON.stringify(run(input)));',
        '}',
        'module.exports = { run };'
      ].join('\n'),
      testCode: [
        'const assert = require("assert");',
        'const { run } = require("./tool.js");',
        'assert.deepStrictEqual(run({ numbers: [2, 3, 5] }), { total: 10 });',
        'console.log("ok");'
      ].join('\n')
    });

    assert.strictEqual(buildRes.success, true, 'Direct tool build + test should pass');
    assert.strictEqual(buildRes.tool.testStatus, 'passed');
    assert.strictEqual(buildRes.tool.ownership.owner, 'user');

    const runRes = await forge.runTool('sum-numbers', { numbers: [10, 20, 12] });
    assert.strictEqual(runRes.success, true);
    assert.deepStrictEqual(runRes.output, { total: 42 });
    console.log('✓ Test 2: Tool built, tested in sandbox, registered as user-owned, and executed');

    // Test 3: Failing tests are reported honestly and tool cannot run unverified
    const failRes = await forge.buildTool({
      id: 'broken-tool',
      name: 'Broken Tool',
      goal: 'Intentionally failing tool',
      runtime: 'node',
      code: 'module.exports = { run: () => ({ ok: false }) };',
      testCode: 'const assert = require("assert"); const { run } = require("./tool.js"); assert.strictEqual(run().ok, true);'
    });
    assert.strictEqual(failRes.success, false);
    assert.strictEqual(failRes.tool.testStatus, 'failed');

    const blockedRun = await forge.runTool('broken-tool', {});
    assert.strictEqual(blockedRun.success, false);
    assert.ok(blockedRun.reason.includes('testStatus="failed"'));
    console.log('✓ Test 3: Failing tests never fake success and block execution');

    // Test 4: LLM synthesis + self-heal repair loop
    let callCount = 0;
    const mockRuntime = {
      modelClient: {
        async complete() {
          callCount += 1;
          if (callCount === 1) {
            return JSON.stringify({
              id: 'greeter-tool',
              name: 'Greeter Tool',
              description: 'Greet a user',
              runtime: 'node',
              permissions: {},
              code: 'function run(input) { return { greeting: "Bye " + input.name }; }\nif (require.main === module) { console.log(JSON.stringify(run(JSON.parse(process.env.ADION_TOOL_INPUT || "{}")))); }\nmodule.exports = { run };',
              testCode: 'const assert = require("assert"); const { run } = require("./tool.js"); assert.strictEqual(run({ name: "Adion" }).greeting, "Hello Adion");'
            });
          }
          return JSON.stringify({
            code: 'function run(input) { return { greeting: "Hello " + input.name }; }\nif (require.main === module) { console.log(JSON.stringify(run(JSON.parse(process.env.ADION_TOOL_INPUT || "{}")))); }\nmodule.exports = { run };'
          });
        }
      }
    };

    const llmForge = new AdionForge({ runtime: mockRuntime, toolsDir, sandboxRoot, enabled: true });
    llmForge.init();
    const healRes = await llmForge.buildTool({ goal: 'Create a greeter tool' });
    assert.strictEqual(healRes.success, true, 'Self-heal repair loop should fix failing test on attempt 2');
    assert.strictEqual(callCount, 2);
    const greetOut = await llmForge.runTool('greeter-tool', { name: 'Adion' });
    assert.deepStrictEqual(greetOut.output, { greeting: 'Hello Adion' });
    console.log('✓ Test 4: LLM synthesis and self-heal repair loop verified');

    // Test 5: Sandbox strips secret env vars & enforces permission approval
    process.env.TEST_FAKE_API_KEY = 'super-secret-value';
    const sanitized = buildSanitizedEnv();
    assert.strictEqual(sanitized.TEST_FAKE_API_KEY, undefined, 'Secrets must be stripped from sandbox env');
    delete process.env.TEST_FAKE_API_KEY;

    const permBlocked = evaluatePermissions({ network: true, shell: true }, { network: true });
    assert.strictEqual(permBlocked.allowed, false);
    assert.deepStrictEqual(permBlocked.missingPermissions, ['shell']);
    console.log('✓ Test 5: Sandbox strips secrets and enforces high-risk permission approval');

    // Test 6: Slash command interface
    const slashList = await forge.handleSlashCommand('/forge list');
    assert.strictEqual(slashList.handled, true);
    assert.ok(slashList.message.includes('sum-numbers'));
    const slashOff = await forge.handleSlashCommand('/forge off');
    assert.strictEqual(slashOff.handled, true);
    assert.strictEqual(forge.isEnabled(), false);
    console.log('✓ Test 6: /forge slash commands work cleanly');

    // Test 7: ModelClient.chat() integration + MCP tools/list & tools/call
    const chatRuntime = {
      model: {
        async chat() {
          return JSON.stringify({
            id: 'word-count',
            name: 'Word Count',
            description: 'Count words in text',
            runtime: 'node',
            permissions: {},
            code: 'function run(input) { const words = String(input?.text || "").trim().split(/\\s+/).filter(Boolean); return { count: words.length }; }\nif (require.main === module) { console.log(JSON.stringify(run(JSON.parse(process.env.ADION_TOOL_INPUT || "{}")))); }\nmodule.exports = { run };',
            testCode: 'const assert = require("assert"); const { run } = require("./tool.js"); assert.strictEqual(run({ text: "hello adion forge" }).count, 3);'
          });
        }
      }
    };
    const mcpForge = new AdionForge({ runtime: chatRuntime, toolsDir, sandboxRoot, enabled: true });
    mcpForge.init();
    chatRuntime.forge = mcpForge;

    const mcp = new McpServer({ runtime: chatRuntime });
    const listRpc = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
    const toolNames = listRpc.result.tools.map((t) => t.name);
    const forgeToolNames = toolNames.filter((n) => n.startsWith('forge_'));
    assert.deepStrictEqual(forgeToolNames, ['forge_list_tools', 'forge_build_tool', 'forge_run_tool']);
    for (const expected of ['browser_get_state', 'browser_type_text', 'desktop_get_ui_tree', 'interact_element']) {
      assert.ok(toolNames.includes(expected), `MCP tools/list must include ${expected}`);
    }

    const buildRpc = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'forge_build_tool', arguments: { goal: 'Count words in text' } }
    });
    const buildParsed = JSON.parse(buildRpc.result.content[0].text);
    assert.strictEqual(buildParsed.success, true);

    const runRpc = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'forge_run_tool', arguments: { id: 'word-count', input: { text: 'one two three four' } } }
    });
    const runParsed = JSON.parse(runRpc.result.content[0].text);
    assert.strictEqual(runParsed.success, true);
    assert.deepStrictEqual(runParsed.output, { count: 4 });
    console.log('✓ Test 7: ModelClient.chat() + MCP forge_list_tools/forge_build_tool/forge_run_tool verified');

    // Test 8: Surgical update preserves existing domain logic instead of replacing with boilerplate
    let seenSystemPrompt = '';
    let seenUserPrompt = '';
    const editRuntime = {
      model: {
        async chat(userPrompt, systemPrompt) {
          seenUserPrompt = userPrompt;
          seenSystemPrompt = systemPrompt;
          return JSON.stringify({
            name: 'Video Speed Extension',
            description: 'Sets video playbackRate with optional maxSpeed clamp',
            code: [
              'function generateScript({ speed, maxSpeed = 16 }) {',
              '  const clamped = Math.min(speed, maxSpeed);',
              '  return { script: `document.querySelectorAll("video").forEach(v=>v.playbackRate=${clamped});` };',
              '}',
              'function run(input) { return generateScript(input); }',
              'if (require.main === module) { console.log(JSON.stringify(run(JSON.parse(process.env.ADION_TOOL_INPUT || "{}")))); }',
              'module.exports = { run, generateScript };'
            ].join('\n'),
            testCode: [
              'const assert = require("assert");',
              'const { generateScript } = require("./tool.js");',
              'assert.ok(generateScript({ speed: 2 }).script.includes("playbackRate=2"));',
              'assert.ok(generateScript({ speed: 20, maxSpeed: 8 }).script.includes("playbackRate=8"));'
            ].join('\n')
          });
        }
      }
    };
    const editForge = new AdionForge({ runtime: editRuntime, toolsDir, sandboxRoot, enabled: true });
    editForge.init();
    await editForge.buildTool({
      id: 'video-speed-test',
      name: 'Video Speed Extension',
      goal: 'Set video playbackRate',
      code: 'function generateScript({ speed }) { return { script: `document.querySelectorAll("video").forEach(v=>v.playbackRate=${speed});` }; }\nfunction run(input) { return generateScript(input); }\nmodule.exports = { run, generateScript };',
      testCode: 'const assert = require("assert"); const { generateScript } = require("./tool.js"); assert.ok(generateScript({ speed: 2 }).script.includes("playbackRate=2"));'
    });

    const editRes = await editForge.buildTool({
      id: 'video-speed-test',
      goal: 'Add optional maxSpeed clamp while preserving generateScript'
    });
    assert.strictEqual(editRes.success, true);
    assert.ok(seenSystemPrompt.includes('SURGICAL UPDATE'), 'Must use surgical update prompt');
    assert.ok(seenUserPrompt.includes('function generateScript'), 'Must pass existing implementation to model');
    const clampedOut = await editForge.runTool('video-speed-test', { speed: 20, maxSpeed: 8 });
    assert.ok(clampedOut.output.script.includes('playbackRate=8'));
    console.log('✓ Test 8: Surgical update preserves existing domain logic and tests');

    console.log('--- All Adion Forge Tests Passed Successfully! ---');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
