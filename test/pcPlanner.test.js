'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ModelClient = require('../src/control-plane/modelClient');
const { createPcPlanner, normalizeAction, planTitles, SYSTEM_PROMPT } = require('../src/pc/planner');
const { createPcSession } = require('../src/pc/pcSession');
const { createRunbooks } = require('../src/pc/runbooks');

const sleepNow = () => Promise.resolve();

function windowCtx(extra = {}) {
  return {
    goal: 'send pidduk a message on whatsapp saying i love her',
    window: { hwnd: 10, title: 'WhatsApp', process: 'WhatsApp', pid: 44 },
    elements: [
      { id: 1, name: 'Search', type: 'Edit', rect: { x: 10, y: 40, w: 200, h: 24 } },
      { id: 2, name: 'Send', type: 'Button', rect: { x: 500, y: 600, w: 60, h: 30 } }
    ],
    ocr: { lines: [], words: [], text: '' },
    capture: null,
    originPhys: { x: 0, y: 0 },
    history: [],
    note: '',
    ...extra
  };
}

const screen = {
  fg: { hwnd: 10, title: 'WhatsApp', process: 'WhatsApp', pid: 44 },
  elements: windowCtx().elements,
  ocr: { lines: [], words: [], text: '' },
  capture: null,
  originPhys: { x: 0, y: 0 }
};

async function runPcPlannerTests() {
  console.log('=== TEST SUITE: PC PLANNER ===\n');

  console.log('Test 1: A single request becomes numbered steps...');
  const prompts = [];
  const replies = [
    {
      thought: 'Start by opening WhatsApp',
      plan: ['Open WhatsApp', 'Search for Pidduk', 'Type the message', 'Send it'],
      step: 1,
      instruction: 'Open WhatsApp',
      actions: [{ name: 'open_app', args: { name: 'whatsapp' } }],
      done: false
    },
    {
      thought: 'Now search',
      plan: ['Open WhatsApp', 'Search for Pidduk', 'Type the message', 'Send it'],
      step: 2,
      instruction: 'Search for Pidduk',
      actions: [{ name: 'click', args: { text: 'Search' } }],
      done: false
    },
    { thought: 'Message sent', done: true, actions: [] }
  ];
  let call = 0;
  const modelClient = {
    queryJSON: async (prompt) => {
      prompts.push(prompt);
      return replies[Math.min(call++, replies.length - 1)];
    }
  };

  const planner = createPcPlanner({ modelClient, log: () => {} });
  const first = await planner.plan(windowCtx());
  assert.strictEqual(first.plan.length, 4, 'four numbered steps');
  assert.deepStrictEqual(first.actions, [{ name: 'open_app', args: { name: 'whatsapp' } }]);
  assert.strictEqual(first.step, 1);
  assert.ok(/first reply/i.test(prompts[0]), 'the model is told this is the planning turn');
  assert.ok(/whatsapp/i.test(prompts[0]), 'the request is in the prompt');
  assert.ok(/Search/.test(prompts[0]), 'controls are in the prompt');
  console.log('  ok: 4 steps, first action, goal and controls sent.');

  console.log('\nTest 2: Each turn carries progress and the screen reaction...');
  const second = await planner.plan(windowCtx({
    history: [{ action: 'open_app', ok: true, args: { name: 'whatsapp' }, report: 'opened whatsapp', changed: false }],
    note: 'Nothing on screen has changed for two steps.'
  }));
  assert.strictEqual(second.step, 2);
  assert.strictEqual(second.actions[0].name, 'click');
  assert.ok(/\[ACTIVE\] Search for Pidduk/.test(prompts[1]), 'the current step is marked');
  assert.ok(/THE SCREEN DID NOT CHANGE/.test(prompts[1]), 'a dead screen is told to the model');
  assert.ok(/Nothing on screen has changed/.test(prompts[1]), 'the watcher note is passed through');
  assert.ok(/opened whatsapp/.test(prompts[1]), 'the previous result is passed through');
  console.log('  ok: plan, reaction and note all reach the model.');

  console.log('\nTest 3: A finished plan has no actions...');
  const third = await planner.plan(windowCtx({
    history: [{ action: 'click', ok: true, args: { text: 'Send' }, report: 'clicked Send', changed: true }]
  }));
  assert.strictEqual(third.done, true);
  assert.strictEqual(third.actions.length, 0);
  console.log('  ok: done with no actions.');

  console.log('\nTest 3b: The plan is a draft and windows are not juggled...');
  assert.ok(/plan is a draft, not a contract/i.test(SYSTEM_PROMPT));
  assert.ok(/Alt\+Tab/i.test(SYSTEM_PROMPT));
  console.log('  ok: completion-first guidance present.');

  console.log('\nTest 4: Both action shapes normalise...');
  assert.deepStrictEqual(normalizeAction({ type: 'CLICK_SELECTOR', params: { target: 'File' } }), { name: 'click', args: { text: 'File' } });
  assert.deepStrictEqual(normalizeAction({ type: 'INPUT_TEXT', params: { text: 'hello', selector: 'x' } }), { name: 'type', args: { text: 'hello', enter: false, target: '' } });
  assert.strictEqual(normalizeAction({ name: 'open_app', args: { name: 'notepad' } }).name, 'open_app');
  assert.strictEqual(normalizeAction({ name: 'list_windows', args: {} }).name, 'list_windows');
  assert.strictEqual(normalizeAction({ name: 'teleport', args: {} }), null);
  assert.deepStrictEqual(planTitles({ tasks: [{ title: 'One' }, { title: 'Two' }] }), ['One', 'Two']);
  assert.deepStrictEqual(planTitles({ plan: ['A', 'B', 'C'] }), ['A', 'B', 'C']);
  console.log('  ok: browser shape and native shape both survive.');

  console.log('\nTest 5: The plan is revised when reality differs...');
  let revisionCall = 0;
  const revising = createPcPlanner({
    modelClient: {
      queryJSON: async () => {
        revisionCall++;
        if (revisionCall === 1) {
          return { plan: ['Open app', 'Click Send'], step: 1, actions: [{ name: 'click', args: { text: 'Send' } }] };
        }
        return { plan: ['Open app', 'Search first', 'Click Send'], step: 2, actions: [{ name: 'click', args: { text: 'Search' } }] };
      }
    },
    log: () => {}
  });
  await revising.plan(windowCtx());
  const revised = await revising.plan(windowCtx({
    history: [{ action: 'click', ok: false, args: { text: 'Send' }, report: 'no Send button', changed: false }]
  }));
  assert.strictEqual(revised.plan.length, 3, 'the plan grew a step');
  assert.strictEqual(revised.revisions, 1, 'the revision is counted');
  console.log('  ok: replanning recorded.');

  console.log('\nTest 6: A failed model call reports the real error...');
  const failing = createPcPlanner({
    modelClient: { queryJSON: async () => { throw new Error('model call failed — groq: Groq API error 401: invalid api key'); } },
    log: () => {}
  });
  const failed = await failing.plan(windowCtx());
  assert.strictEqual(failed.modelFailed, true);
  assert.strictEqual(failed.done, false, 'never claims done');
  assert.ok(/401/.test(failed.report), 'the provider error is surfaced');
  assert.ok(!/no model is configured/i.test(failed.report), 'it does not lie about the cause');
  console.log('  ok: 401 surfaced, not disguised.');

  console.log('\nTest 7: The session executes the plan and shows it...');
  const events = [];
  let engineCall = 0;
  const planned = createPcPlanner({
    modelClient: {
      queryJSON: async () => {
        engineCall++;
        if (engineCall === 1) {
          return { plan: ['Open WhatsApp', 'Type the message'], step: 1, instruction: 'Open WhatsApp', actions: [{ name: 'open_app', args: { name: 'whatsapp' } }] };
        }
        if (engineCall === 2) {
          return { plan: ['Open WhatsApp', 'Type the message'], step: 2, instruction: 'Type the message', actions: [{ name: 'type', args: { text: 'i love her' } }] };
        }
        return { done: true, thought: 'Message typed' };
      }
    },
    log: () => {}
  });
  const ran = [];
  const session = createPcSession({
    read: async () => screen,
    actions: { run: async (name, args) => { ran.push({ name, args }); return { ok: true, report: `${name} ok`, settle: 0 }; } },
    plan: (ctx) => planned.plan(ctx),
    send: (channel, payload) => events.push({ channel, payload }),
    log: () => {},
    sleep: sleepNow
  });
  const result = await session.run('send pidduk a message on whatsapp saying i love her');
  assert.deepStrictEqual(ran.map((entry) => entry.name), ['open_app', 'type'], 'steps ran in order');
  assert.deepStrictEqual(result.plan, ['Open WhatsApp', 'Type the message']);
  assert.ok(events.some((event) => event.channel === 'pc:plan' && event.payload.steps.length === 2), 'the plan reaches the UI');
  assert.strictEqual(result.outcome, 'ok');
  assert.deepStrictEqual(result.history[0].args, { name: 'whatsapp' }, 'history keeps what was asked for');
  console.log('  ok: two planned steps executed in order, plan published, args kept.');

  console.log('\nTest 8: The same dead action is refused...');
  let deadCalls = 0;
  const deadPlanner = createPcPlanner({
    modelClient: {
      queryJSON: async () => {
        deadCalls++;
        return { plan: ['Click Send'], step: 1, instruction: 'Click Send', actions: [{ name: 'click', args: { text: 'Send' } }] };
      }
    },
    log: () => {}
  });
  let executed = 0;
  const deadSession = createPcSession({
    read: async () => screen,
    actions: {
      run: async () => {
        executed++;
        return { ok: true, report: 'clicked', settle: 300 };
      }
    },
    plan: (ctx) => deadPlanner.plan(Object.assign({}, ctx, { note: ctx.note || '' })),
    send: () => {},
    log: () => {},
    sleep: sleepNow
  });
  const dead = await deadSession.run('click send');
  assert.strictEqual(dead.outcome, 'stuck', 'it stops instead of clicking forever');
  assert.ok(executed <= 2, `the dead action ran at most twice (ran ${executed})`);
  assert.ok(/did not change/.test(dead.report), 'it says why it stopped');
  console.log(`  ok: stopped after ${executed} execution(s) with the real reason.`);

  console.log('\nTest 9: History keeps target, so runbooks can be kept...');
  const runbooks = createRunbooks({ file: null });
  let keptCall = 0;
  const keepPlanner = {
    plan: async () => {
      keptCall++;
      if (keptCall === 1) return { instruction: 'Click Save', actions: [{ name: 'click', args: { text: 'Save' } }], done: false };
      return { instruction: '', actions: [], done: true, report: 'Saved.' };
    }
  };
  const keepSession = createPcSession({
    read: async () => screen,
    actions: {
      run: async () => ({ ok: true, report: 'clicked "Save"', target: { name: 'Save', type: 'Button', rect: { x: 1, y: 1, w: 2, h: 2 } }, settle: 0 })
    },
    plan: (ctx) => keepPlanner.plan(ctx),
    send: () => {},
    log: () => {},
    runbooks,
    sleep: sleepNow
  });
  const keptRun = await keepSession.run('click Save');
  assert.deepStrictEqual(keptRun.history[0].args, { text: 'Save' });
  assert.strictEqual(keptRun.history[0].target.name, 'Save', 'the session must keep the clicked control');
  const kept = keepSession.keep({ process: 'notepad', title: 'Untitled - Notepad' });
  assert.ok(kept && kept.steps.length === 1, 'a runbook was recorded');
  assert.strictEqual(kept.steps[0].target.name, 'Save');
  assert.ok(runbooks.find({ process: 'notepad', title: 'Untitled - Notepad', task: 'click Save' }), 'and can be found again');
  console.log('  ok: target kept, runbook stored.');

  console.log('\nTest 10: The engine hands the state observer to the session...');
  {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'pc', 'index.js'), 'utf8');
    const call = src.match(/createPcSession\(\{[\s\S]*?\}\);/);
    assert.ok(call && /\bstateObserver\b/.test(call[0]), 'stateObserver is passed into createPcSession');
  }
  console.log('  ok: observer wired.');

  console.log('\nTest 11: A wired observer replaces the settle wait...');
  {
    let started = 0;
    let stops = 0;
    let waits = 0;
    const fakeObserver = {
      start: async () => { started++; },
      stop: () => { stops++; },
      waitForStateChange: async () => { waits++; return { changed: true }; }
    };
    let callNo = 0;
    const obsSession = createPcSession({
      read: async () => screen,
      actions: { run: async () => ({ ok: true, report: 'clicked', settle: 800 }) },
      plan: async () => {
        callNo++;
        if (callNo === 1) return { instruction: 'Click', actions: [{ name: 'click', args: { text: 'Save' } }], done: false };
        return { actions: [], done: true, report: 'Done.' };
      },
      send: () => {},
      log: () => {},
      sleep: sleepNow,
      stateObserver: fakeObserver
    });
    const out = await obsSession.run('click Save');
    assert.strictEqual(out.outcome, 'ok');
    assert.ok(started >= 1, 'observer started');
    assert.ok(stops >= 1, 'observer stopped at the end');
    assert.ok(waits >= 1, 'the session waited on the observer');
    assert.strictEqual(out.history[0].changed, true, 'the observer reaction is recorded');
  }
  console.log('  ok: observer drove the wait.');

  console.log('\nTest 12: queryJSON sends the screenshot to Groq...');
  {
    const mc = new ModelClient();
    mc.setActiveProvider('groq');
    const groqProv = mc.registry.getProvider('groq');
    const originalKey = groqProv.apiKey;
    const originalFetch = groqProv.fetchFn;
    let sentBody = null;
    groqProv.apiKey = 'test-key';
    groqProv.fetchFn = async (url, opts) => {
      sentBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ choices: [{ message: { content: '{"plan":["A"],"actions":[],"done":false}' } }] })
      };
    };
    try {
      const out = await mc.queryJSON('Describe the screen', 'sys', {
        imageDataUrl: 'data:image/png;base64,AAAA',
        timeoutMs: 4000
      });
      assert.ok(out && typeof out === 'object', 'JSON came back');
      assert.ok(sentBody, 'a request was sent');
      const userMsg = [...sentBody.messages].reverse().find((m) => m.role === 'user');
      assert.ok(Array.isArray(userMsg.content), 'the user message carries the image parts');
      assert.ok(userMsg.content.some((part) => part.type === 'image_url' && part.image_url.url === 'data:image/png;base64,AAAA'));
      const expectedVision = process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
      assert.strictEqual(sentBody.model, expectedVision, 'the vision model goes first, not the text default');
      assert.strictEqual(sentBody.response_format, undefined, 'vision call does not force json_object mode');
    } finally {
      groqProv.apiKey = originalKey;
      groqProv.fetchFn = originalFetch;
    }
  }
  console.log('  ok: screenshot reached the Groq payload.');

  console.log('\nTest 12b: An image is never answered without the image...');
  {
    const mc = new ModelClient();
    mc.setActiveProvider('groq');
    const groqProv = mc.registry.getProvider('groq');
    const mercuryProv = mc.registry.getProvider('mercury');
    const original = { groqKey: mc.groqKey, mercuryKey: mc.mercuryKey, apiKey: groqProv.apiKey, fetchFn: mercuryProv.fetchFn };
    let mercuryCalls = 0;
    // Groq fails at once (no key), Mercury would answer in text only.
    mc.groqKey = 'test-key';
    mc.mercuryKey = 'test-key';
    groqProv.apiKey = '';
    mercuryProv.fetchFn = async () => { mercuryCalls++; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: '{"thought":"no image was provided"}' } }] }) }; };
    try {
      await assert.rejects(
        () => mc.queryJSON('Describe the screen', 'sys', { imageDataUrl: 'data:image/png;base64,AAAA' }),
        (err) => /model call failed/.test(err.message) && /screenshot/.test(err.message)
      );
      assert.strictEqual(mercuryCalls, 0, 'Mercury must not answer a vision question');
    } finally {
      mc.groqKey = original.groqKey;
      mc.mercuryKey = original.mercuryKey;
      groqProv.apiKey = original.apiKey;
      mercuryProv.fetchFn = original.fetchFn;
    }
  }
  console.log('  ok: Mercury skipped for images.');

  console.log('\n=== ALL PC PLANNER TESTS PASSED ===\n');
}

runPcPlannerTests().catch((error) => {
  console.error('\nPC PLANNER TEST FAILED:', error.message);
  console.error(error.stack);
  process.exit(1);
});
