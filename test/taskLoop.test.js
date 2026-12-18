'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AgentRuntime = require('../src/control-plane/agentRuntime');
const SessionManager = require('../src/control-plane/sessionManager');

function createRuntime(dataDir) {
  const tab = { id: 'tab_task_loop', url: 'https://canva.example/', title: 'Canva', view: null };
  const tabManager = { getActiveTab: () => tab, getAllTabs: () => [tab] };
  const sessionManager = new SessionManager(dataDir);
  const runtime = new AgentRuntime(tabManager, null, null, null, null, sessionManager, null);
  runtime.taskModeEnabled = false;
  runtime.maxGoalIterations = 12;
  runtime.isAnySearchEnabled = () => false;
  runtime.getActivePageContext = async () => ({
    url: tab.url,
    title: tab.title,
    buttons: [],
    scene: [],
    headings: []
  });
  return runtime;
}

async function disposeRuntime(runtime) {
  if (!runtime) return;
  try { runtime.skillManager?.destroy?.(); } catch (_) {}
  try { runtime.flushSessionState?.(); } catch (_) {}
  try { runtime.jarvisSession?.destroy?.(); } catch (_) {}
}

async function runTests() {
  console.log('--- Running Task Loop Completion & Stagnation Tests ---');
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'adion-task-loop-'));
  const runtimes = [];

  try {
    // A planner handoff must stop the current execution even if the model
    // accidentally includes another action alongside "wait for user".
    const handoffRuntime = createRuntime(path.join(tempRoot, 'handoff'));
    runtimes.push(handoffRuntime);
    const executed = [];
    const taskUpdates = [];
    const completions = [];
    let planCalls = 0;
    handoffRuntime.computePageStateHash = async () => 'canva-page';
    handoffRuntime.executeIntent = async (intent) => {
      executed.push(intent.type);
      return { success: true, url: 'https://canva.example/projects' };
    };
    handoffRuntime.on('task-breakdown', (event) => taskUpdates.push(event.tasks.map((task) => ({ ...task }))));
    handoffRuntime.on('feedback', (event) => {
      if (event && event.isCompletion) completions.push(event);
    });
    handoffRuntime.model = {
      toolRegistry: handoffRuntime.toolRegistry,
      async planActions() {
        planCalls++;
        if (planCalls === 1) {
          return {
            thought: 'Open the Projects page.',
            actions: [{ type: 'CLICK_SELECTOR', params: { target: 'Projects' } }],
            tasks: [{ id: 1, title: 'Open the Projects page', status: 'in_progress' }],
            goalAccomplished: false
          };
        }
        return {
          thought: 'The requested project page is ready.',
          response: 'The project page is open. What would you like me to do next?',
          next_goal: 'Wait for user direction.',
          actions: [{ type: 'CLICK_COORDINATE', params: { x: 180, y: 220 } }],
          goalAccomplished: true
        };
      }
    };

    await handoffRuntime.processCommand('Open the Canva projects page', 'text');
    assert.deepStrictEqual(executed, ['CLICK_SELECTOR'], 'Do not execute actions after the planner hands control back to the user');
    assert.strictEqual(planCalls, 2, 'The handoff should terminate replanning immediately');
    assert.ok(completions[0]?.message.includes('What would you like me to do next?'));
    assert.strictEqual(taskUpdates.at(-1)[0].status, 'completed', 'Verified completed tasks should be marked completed in the UI');

    // A model's completion flag on the same turn as a click is not enough,
    // even when the click reports a visible change or came from coordinates.
    // Re-observe the page so a selected card cannot be mistaken for an opened item.
    const clickReplanRuntime = createRuntime(path.join(tempRoot, 'click-replan'));
    runtimes.push(clickReplanRuntime);
    let clickReplanCalls = 0;
    let clickReplanActions = 0;
    const clickReplanCompletions = [];
    clickReplanRuntime.executeIntent = async () => {
      clickReplanActions++;
      return { success: true, verified: true, visualGrounding: true, role: 'button' };
    };
    clickReplanRuntime.getActivePageContext = async () => ({
      url: 'https://canva.example/projects',
      title: 'Canva',
      headings: ['All projects'],
      pageText: 'All projects. DECEMBER. 1 selected.',
      buttons: [],
      scene: []
    });
    clickReplanRuntime.on('feedback', (event) => {
      if (event && event.isCompletion) clickReplanCompletions.push(event);
    });
    clickReplanRuntime.model = {
      toolRegistry: clickReplanRuntime.toolRegistry,
      async planActions() {
        clickReplanCalls++;
        if (clickReplanCalls === 1) {
          return {
            thought: 'Open the DECEMBER project.',
            response: 'The DECEMBER project is open.',
            actions: [{ type: 'CLICK_SELECTOR', params: { target: 'DECEMBER' } }],
            goalAccomplished: true
          };
        }
        return {
          thought: 'DECEMBER is still selected in All projects, not open.',
          response: 'I can see DECEMBER is still selected in All projects, not open. What should I do next?',
          awaitingUser: true,
          actions: [],
          goalAccomplished: false
        };
      }
    };

    await clickReplanRuntime.processCommand('Open the DECEMBER project in Canva', 'text');
    assert.strictEqual(clickReplanActions, 1);
    assert.strictEqual(clickReplanCalls, 2, 'Do not accept same-plan completion after a click; re-observe first');
    assert.ok(clickReplanCompletions[0]?.message.includes('still selected in the project library'));

    const coordinateReplanRuntime = createRuntime(path.join(tempRoot, 'coordinate-replan'));
    runtimes.push(coordinateReplanRuntime);
    let coordinatePlanCalls = 0;
    const coordinateCompletions = [];
    coordinateReplanRuntime.executeIntent = async () => ({ success: true, verified: true });
    coordinateReplanRuntime.getActivePageContext = async () => ({
      url: 'https://canva.example/projects',
      title: 'Canva',
      headings: ['All projects'],
      pageText: 'All projects. DECEMBER. 1 selected.',
      buttons: [],
      scene: []
    });
    coordinateReplanRuntime.on('feedback', (event) => {
      if (event && event.isCompletion) coordinateCompletions.push(event);
    });
    coordinateReplanRuntime.model = {
      toolRegistry: coordinateReplanRuntime.toolRegistry,
      async planActions() {
        coordinatePlanCalls++;
        if (coordinatePlanCalls === 1) {
          return {
            thought: 'Open the first project.',
            actions: [{ type: 'CLICK_COORDINATE', params: { x: 320, y: 240 } }],
            goalAccomplished: true
          };
        }
        return {
          thought: 'The project view is open.',
          response: 'The project is open in the editor.',
          actions: [],
          goalAccomplished: true
        };
      }
    };

    await coordinateReplanRuntime.processCommand('Open the first project in Canva', 'text');
    assert.strictEqual(coordinatePlanCalls, 2, 'Coordinate clicks also require a post-action observation before completion');
    assert.ok(coordinateCompletions[0]?.message.includes('still selected in the project library'), 'Visible selection state overrides a post-click completion claim');

    const selectedCompletionRuntime = createRuntime(path.join(tempRoot, 'selected-completion'));
    runtimes.push(selectedCompletionRuntime);
    const selectedCompletions = [];
    selectedCompletionRuntime.getActivePageContext = async () => ({
      url: 'https://canva.example/projects',
      title: 'Canva',
      headings: ['All projects'],
      pageText: 'All projects. DECEMBER.',
      buttons: [],
      scene: [{
        tag: 'checkbox',
        role: 'checkbox',
        label: 'DECEMBER',
        selectionControl: true,
        selectionState: 'checked=true'
      }]
    });
    selectedCompletionRuntime.on('feedback', (event) => {
      if (event && event.isCompletion) selectedCompletions.push(event);
    });
    selectedCompletionRuntime.model = {
      toolRegistry: selectedCompletionRuntime.toolRegistry,
      async planActions() {
        return {
          thought: 'The project is open.',
          response: 'DECEMBER is open in the editor.',
          actions: [],
          goalAccomplished: true
        };
      }
    };

    await selectedCompletionRuntime.processCommand('Open the DECEMBER project in Canva', 'text');
    assert.ok(selectedCompletions[0]?.message.includes('still selected in the project library'));
    assert.strictEqual(selectedCompletions[0]?.level, 'warning', 'A visible selected-card state must override a planner completion claim');

    const initialHandoffRuntime = createRuntime(path.join(tempRoot, 'initial-handoff'));
    runtimes.push(initialHandoffRuntime);
    let initialHandoffActions = 0;
    let initialHandoffPlans = 0;
    initialHandoffRuntime.executeIntent = async () => {
      initialHandoffActions++;
      return { success: true };
    };
    initialHandoffRuntime.model = {
      toolRegistry: initialHandoffRuntime.toolRegistry,
      async planActions() {
        initialHandoffPlans++;
        return {
          response: 'Which destination do you prefer?',
          next_goal: 'Choose one of the available destinations.',
          awaitingUser: true,
          actions: [{ type: 'CLICK_SELECTOR', params: { target: 'First project' } }],
          goalAccomplished: false
        };
      }
    };
    await initialHandoffRuntime.processCommand('Open a project', 'text');
    assert.strictEqual(initialHandoffPlans, 1);
    assert.strictEqual(initialHandoffActions, 0, 'Never act on an initial plan that explicitly waits for user input');

    // Successful observation/click calls do not constitute progress if the DOM
    // fingerprint never changes. Stop well before the general iteration cap.
    const stagnantRuntime = createRuntime(path.join(tempRoot, 'stagnant'));
    runtimes.push(stagnantRuntime);
    const stagnantActions = [];
    const stagnantCompletions = [];
    let stagnantPlanCalls = 0;
    stagnantRuntime.computePageStateHash = async () => 'same-dom-state';
    stagnantRuntime.executeIntent = async (intent) => {
      stagnantActions.push(intent);
      return { success: true };
    };
    stagnantRuntime.on('feedback', (event) => {
      if (event && event.isCompletion) stagnantCompletions.push(event);
    });
    stagnantRuntime.model = {
      toolRegistry: stagnantRuntime.toolRegistry,
      async planActions() {
        stagnantPlanCalls++;
        return {
          thought: 'Try a different coordinate.',
          actions: [{
            type: 'CLICK_COORDINATE',
            params: { x: 100 + stagnantPlanCalls * 13, y: 150 }
          }],
          goalAccomplished: false
        };
      }
    };

    await stagnantRuntime.processCommand('Open the first project card', 'text');
    assert.strictEqual(stagnantActions.length, 4, 'Stop after three unchanged DOM iterations rather than consuming the full cap');
    assert.strictEqual(stagnantPlanCalls, 4);
    assert.ok(stagnantCompletions[0]?.message.includes('page stayed unchanged'));
    console.log('✓ User handoff stops stray actions, completed tasks finalize, and DOM stagnation terminates loops');
  } finally {
    await Promise.all(runtimes.map(disposeRuntime));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

runTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
