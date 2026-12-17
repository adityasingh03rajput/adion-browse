'use strict';

const assert = require('assert');
const {
  tokenOverlap,
  iou,
  normRect,
  physRect,
  chooseElement,
  reconcileTarget,
  controlSignature
} = require('../src/pc/grounding');
const { parseKeys, findElement, createDesktopActions } = require('../src/pc/desktopActions');
const { createRunbooks } = require('../src/pc/runbooks');
const { createPcSession } = require('../src/pc/pcSession');
const { planByRules } = require('../src/pc');

const sleepNow = () => Promise.resolve();

function elements() {
  return [
    { id: 1, name: 'Save', type: 'Button', rect: { x: 100, y: 100, w: 60, h: 24 } },
    { id: 2, name: 'Save as', type: 'Button', rect: { x: 100, y: 200, w: 80, h: 24 } },
    { id: 3, name: 'Help', type: 'Button', rect: { x: 400, y: 400, w: 50, h: 24 } },
    { id: 4, name: 'Delete permanently', type: 'Button', rect: { x: 500, y: 500, w: 90, h: 24 } }
  ];
}

async function runPcLayerTests() {
  console.log('=== TEST SUITE: PC LAYER ===\n');

  console.log('Test 1: Coordinate spaces...');
  const capture = { pxWidth: 1920, pxHeight: 1080 };
  const origin = { x: 0, y: 0 };
  const normalised = normRect({ x: 192, y: 108, w: 96, h: 54 }, capture, origin);
  assert.ok(Math.abs(normalised.x - 0.1) < 1e-9);
  assert.deepStrictEqual(physRect(normalised, capture, origin), { x: 192, y: 108, w: 96, h: 54 });
  console.log('  ok: normalized <-> physical round trip.');

  console.log('\nTest 2: Token overlap, IoU, ambiguous refusal...');
  assert.strictEqual(tokenOverlap('Save changes', 'Save'), 1);
  assert.strictEqual(tokenOverlap('Delete', 'Save'), 0);
  assert.strictEqual(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 }), 1);
  assert.strictEqual(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 50, w: 10, h: 10 }), 0);

  const picked = chooseElement('Save', { x: 130, y: 112 }, elements());
  assert.ok(picked && picked.element.id === 1);
  const twins = [
    { id: 1, name: 'Open', type: 'Button', rect: { x: 0, y: 0, w: 40, h: 20 } },
    { id: 2, name: 'Open', type: 'Button', rect: { x: 0, y: 40, w: 40, h: 20 } }
  ];
  assert.strictEqual(chooseElement('Open', { x: 20, y: 20 }, twins), null, 'a tie must be refused');
  assert.strictEqual(chooseElement('Nonexistent thing', { x: 130, y: 112 }, elements()), null);
  console.log('  ok: picks the clear winner, refuses ties and misses.');

  console.log('\nTest 3: Reconciling a model target with Windows...');
  const byId = reconcileTarget({ target: { kind: 'element', id: 1 }, elements: elements() });
  assert.strictEqual(byId.verified, true);
  assert.strictEqual(byId.source, 'element');
  const byPoint = reconcileTarget({
    target: { kind: 'bbox', x: 0.1, y: 0.1, w: 0.05, h: 0.02, label: 'Save' },
    elements: elements(),
    bboxPhys: { x: 192, y: 108, w: 96, h: 21 },
    fromPoint: { name: 'Save', rect: { x: 190, y: 105, w: 70, h: 24 } }
  });
  assert.strictEqual(byPoint.verified, true);
  assert.strictEqual(byPoint.source, 'frompoint-name');
  const guess = reconcileTarget({
    target: { kind: 'bbox', x: 0.9, y: 0.9, w: 0.02, h: 0.02, label: 'Nothing' },
    elements: elements(),
    bboxPhys: { x: 1700, y: 900, w: 40, h: 20 },
    fromPoint: null,
    found: null
  });
  assert.strictEqual(guess.verified, false);
  assert.strictEqual(guess.source, 'model');
  console.log('  ok: confirmed targets verified, guesses flagged.');

  console.log('\nTest 4: Control signature ignores clocks and nudges...');
  const a = controlSignature([{ name: 'Clock 12:04', type: 'Text', rect: { x: 100, y: 10, w: 50, h: 20 } }]);
  const b = controlSignature([{ name: 'Clock 12:05', type: 'Text', rect: { x: 101, y: 11, w: 50, h: 20 } }]);
  assert.strictEqual(a, b);
  const c = controlSignature([{ name: 'Saved', type: 'Text', rect: { x: 300, y: 10, w: 50, h: 20 } }]);
  assert.notStrictEqual(a, c);
  console.log('  ok: signature is stable under noise.');

  console.log('\nTest 5: Key parsing and element lookup...');
  assert.deepStrictEqual(parseKeys('ctrl+s'), [0x11, 0x53]);
  assert.strictEqual(parseKeys('banana'), null);
  assert.strictEqual(parseKeys('win'), null);
  assert.strictEqual(findElement({ text: 'Save as' }, elements()).id, 2);
  assert.strictEqual(findElement({ text: 'Help' }, elements()).id, 3);
  console.log('  ok: chords parsed, unknown keys refused, elements resolved.');

  console.log('\nTest 6: Runbooks record, replay and retire...');
  const runbooks = createRunbooks({ file: null });
  const entry = runbooks.record({
    task: 'export the report',
    app: { process: 'notepad', title: 'Untitled - Notepad' },
    steps: [{ instruction: 'Click File', name: 'File', type: 'MenuItem' }]
  });
  assert.ok(entry && entry.key);
  assert.ok(runbooks.find({ process: 'notepad', title: 'Untitled - Notepad', task: 'export the report' }));
  assert.strictEqual(runbooks.find({ process: 'chrome', task: 'export the report' }), null);
  assert.strictEqual(runbooks.miss(entry.key), false);
  assert.strictEqual(runbooks.miss(entry.key), true);
  assert.strictEqual(runbooks.find({ process: 'notepad', title: 'Untitled - Notepad', task: 'export the report' }), null);
  console.log('  ok: kept, matched by app + task, retired after two misses.');

  console.log('\nTest 7: The no-model planner...');
  assert.deepStrictEqual(planByRules('open notepad').action, { name: 'open_app', args: { name: 'notepad' } });
  assert.strictEqual(planByRules('type hello world').action.name, 'type');
  assert.strictEqual(planByRules('click Save').action.name, 'click');
  assert.strictEqual(planByRules('press ctrl+s').action.name, 'press');
  assert.strictEqual(planByRules('scroll up').action.args.direction, 'up');
  assert.strictEqual(planByRules('summarize this').action.name, 'read');
  assert.strictEqual(planByRules('list open windows').action.name, 'list_windows');
  assert.strictEqual(planByRules('take a screenshot').action.name, 'screenshot');
  assert.strictEqual(planByRules('what is on my screen').action.name, 'describe_screen');
  assert.strictEqual(planByRules('make my essay better and print it'), null);
  assert.strictEqual(planByRules('open my whatsapp and text pidduk , that i love her .'), null);
  assert.strictEqual(planByRules('open spotify').action.args.name, 'spotify');
  console.log('  ok: clear verbs map to actions; the rest defers.');

  console.log('\nTest 8: Actions, consent and password refusal...');
  const calls = [];
  const fakeInput = {
    available: true,
    request: async (op, params) => {
      calls.push({ op, params });
      return { ok: true, verified: true, focus: 'Search' };
    }
  };
  const fakeProbe = {
    available: true,
    request: async (op) => {
      if (op === 'uia.focused') return { element: { name: 'Password', type: 'Edit', isPassword: true } };
      return { element: null };
    }
  };
  const actions = createDesktopActions({ probe: fakeProbe, input: fakeInput, sleep: sleepNow, selfPid: 1 });

  const blockedClick = await actions.run('click', { id: 4 }, { elements: elements(), prompt: 'open the folder' });
  assert.strictEqual(blockedClick.ok, false, 'a risky click with no authorization is refused');
  assert.ok(blockedClick.refused, 'the refusal names a reason');

  const authorizedClick = await actions.run('click', { text: 'Save' }, { elements: elements(), prompt: 'save the file' });
  assert.strictEqual(authorizedClick.ok, true);
  assert.ok(calls.some((call) => call.op === 'mouse.click'));

  const passwordType = await actions.run('type', { text: 'hunter2' }, { elements: [], prompt: 'log in' });
  assert.strictEqual(passwordType.ok, false);
  assert.strictEqual(passwordType.refused, 'password field');
  console.log('  ok: consent gate and password refusal both hold.');

  console.log('\nTest 9: open_app verifies a window appeared...');
  const launched = [];
  const openActions = (foundReply, verifyMs) => createDesktopActions({
    probe: { available: true, request: async (op) => (op === 'win.find' ? foundReply : { element: null }) },
    input: fakeInput,
    launchApp: async (name) => { launched.push(name); return { ok: true }; },
    sleep: sleepNow,
    openVerifyMs: verifyMs
  });

  const opened = await openActions({ found: true, title: 'Notepad', process: 'Notepad' }, 200).run('open_app', { name: 'notepad' }, { prompt: 'open notepad' });
  assert.strictEqual(opened.ok, true);
  assert.ok(/Notepad/.test(opened.report));

  const noWindow = await openActions({ found: false }, 0).run('open_app', { name: 'definitely-not-installed' }, { prompt: 'open it' });
  assert.strictEqual(noWindow.ok, false, 'spawning alone is not success');
  assert.ok(/no window/i.test(noWindow.report));

  const sentence = await openActions({ found: true }, 200).run('open_app', { name: 'my whatsapp and text pidduk , that i love her .' }, { prompt: 'x' });
  assert.strictEqual(sentence.ok, false, 'a sentence is not launched as an app');
  assert.ok(!launched.includes('my whatsapp and text pidduk , that i love her .'));
  console.log('  ok: verified window, honest failure, sentence refused.');

  console.log('\nTest 10: list_windows is a working action name...');
  const fakeWatch = {
    windows: async () => [
      { hwnd: 1, process: 'notepad', title: 'Untitled - Notepad' },
      { hwnd: 2, process: 'chrome', title: 'Example - Chrome' }
    ]
  };
  const watchActions = createDesktopActions({ probe: fakeProbe, input: fakeInput, sleep: sleepNow, watch: fakeWatch, selfPid: 1 });
  assert.strictEqual(watchActions.actions.list_windows, watchActions.actions.windows, 'the alias points at the same action');
  const listed = await watchActions.run('list_windows', {}, { prompt: 'list open windows' });
  assert.strictEqual(listed.ok, true, 'list_windows must resolve, not report unknown action');
  assert.ok(/2 windows/.test(listed.report));
  assert.ok(/Notepad/.test(listed.report));
  console.log('  ok: list_windows listed the windows.');

  console.log('\n=== ALL PC LAYER TESTS PASSED ===\n');
}

runPcLayerTests().catch((error) => {
  console.error('\nPC LAYER TEST FAILED:', error.message);
  console.error(error.stack);
  process.exit(1);
});
