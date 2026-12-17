'use strict';

const assert = require('assert');
const {
  CrossVerificationEngine,
  SpatialObjectTracker,
  BoardStateReasoner
} = require('../src/control-plane/crossVerificationEngine');

function runTests() {
  console.log('--- Running Phase 11 Cross-Verification & Spatial Reasoning Tests (14 Cases) ---');

  const engine = new CrossVerificationEngine({ coordTolerancePx: 40 });
  const now = 1000000;

  // 1. Two similar buttons with different meanings (Save vs Delete)
  const t1 = engine.verifyTarget('Save changes', {
    dom: [
      { label: 'Delete', role: 'button', bbox: { x: 100, y: 100, w: 80, h: 32 }, underlyingSource: 'dom' },
      { label: 'Save changes', role: 'button', bbox: { x: 220, y: 100, w: 100, h: 32 }, underlyingSource: 'dom' }
    ],
    ax: [
      { label: 'Delete', role: 'button', bbox: { x: 100, y: 100, w: 80, h: 32 }, underlyingSource: 'ax' },
      { label: 'Save changes', role: 'button', bbox: { x: 220, y: 100, w: 100, h: 32 }, underlyingSource: 'ax' }
    ]
  }, { now });
  assert.strictEqual(t1.decision, 'EXECUTE');
  assert.strictEqual(t1.target.label, 'Save changes');
  assert.strictEqual(t1.target.x, 270);
  console.log('✓ Test 1: Two similar buttons with different meanings resolved accurately');

  // 2. Multiple elements containing the same text ("2x") disambiguated by container context
  const t2 = engine.verifyTarget('2x', {
    dom: [
      { label: '2x', role: 'menuitem', container: 'comment thread badge', bbox: { x: 40, y: 600, w: 30, h: 20 }, underlyingSource: 'dom' },
      { label: '2x', role: 'menuitemradio', container: 'player settings speed menu', bbox: { x: 500, y: 320, w: 60, h: 28 }, underlyingSource: 'dom' }
    ],
    ax: [
      { label: '2x', role: 'menuitemradio', container: 'player settings speed menu', bbox: { x: 502, y: 321, w: 60, h: 28 }, underlyingSource: 'ax' }
    ]
  }, { containerHint: 'player settings', now });
  assert.strictEqual(t2.decision, 'EXECUTE');
  assert.strictEqual(t2.target.container, 'player settings speed menu');
  console.log('✓ Test 2: Duplicate text elements disambiguated by container context');

  // 3. DOM and accessibility tree disagreement
  const t3 = engine.verifyTarget('Submit form', {
    dom: { label: 'Submit form', role: 'button', bbox: { x: 100, y: 200, w: 90, h: 30 }, underlyingSource: 'dom' },
    ax: { label: 'Cancel', role: 'button', bbox: { x: 100, y: 200, w: 90, h: 30 }, underlyingSource: 'ax' }
  }, { now });
  assert.strictEqual(t3.agreed, false);
  assert.strictEqual(t3.decision, 'REOBSERVE');
  assert.ok(t3.disagreements.some((d) => d.startsWith('LABEL_MISMATCH')));
  console.log('✓ Test 3: DOM and AXTree semantic disagreement triggers REOBSERVE');

  // 4. Visual and semantic target disagreement (coordinates far apart)
  const t4 = engine.verifyTarget('Export', {
    ax: { label: 'Export', role: 'button', bbox: { x: 100, y: 100, w: 80, h: 30 }, underlyingSource: 'ax' },
    visual: { label: 'Export', role: 'button', bbox: { x: 600, y: 500, w: 80, h: 30 }, underlyingSource: 'visual' }
  }, { now });
  assert.strictEqual(t4.agreed, false);
  assert.ok(t4.disagreements.some((d) => d.startsWith('COORDINATE_MISMATCH')));
  console.log('✓ Test 4: Visual and semantic coordinate disagreement caught');

  // 5. Target moving after scrolling or resizing
  const t5 = engine.verifyTarget('Next', {
    dom: { label: 'Next', bbox: { x: 300, y: 400, w: 80, h: 32 }, scrollAtCapture: { x: 0, y: 0 }, viewportAtCapture: { width: 1280, height: 800 }, underlyingSource: 'dom' },
    ax: { label: 'Next', bbox: { x: 300, y: 400, w: 80, h: 32 }, scrollAtCapture: { x: 0, y: 0 }, viewportAtCapture: { width: 1280, height: 800 }, underlyingSource: 'ax' }
  }, { scroll: { x: 0, y: 240 }, viewport: { width: 1280, height: 800 }, now });
  assert.strictEqual(t5.agreed, false);
  assert.strictEqual(t5.decision, 'REOBSERVE');
  assert.ok(t5.disagreements.some((d) => d.includes('SCROLL_DRIFT')));
  console.log('✓ Test 5: Scroll/resize coordinate drift forces REOBSERVE');

  // 6. Overlapping objects in a visual editor
  const overlapScene = [
    { id: 'rect_main', kind: 'rectangle', label: 'Primary Box', bbox: { x: 100, y: 100, w: 200, h: 120 }, zIndex: 1 },
    { id: 'badge_overlay', kind: 'badge', label: 'Lock Icon', bbox: { x: 170, y: 130, w: 60, h: 60 }, zIndex: 5 }
  ];
  const overlapCheck = engine.tracker.checkOverlapRisk(overlapScene[0], overlapScene);
  assert.strictEqual(overlapCheck.centerOccluded, true);
  assert.ok(overlapCheck.safePoint && (overlapCheck.safePoint.x !== 200 || overlapCheck.safePoint.y !== 160));
  console.log('✓ Test 6: Overlapping object occlusion avoided with safe exposed click point');

  // 7. Selecting the correct rectangle among multiple shapes (ignoring nearby textbox)
  const editorObjects = [
    { id: 'r1', kind: 'rectangle', label: 'Left Box', bbox: { x: 50, y: 100, w: 100, h: 80 } },
    { id: 'r2', kind: 'rectangle', label: 'Right Box', bbox: { x: 400, y: 100, w: 100, h: 80 } },
    { id: 'txt1', kind: 'textbox', label: 'Caption Text', bbox: { x: 700, y: 100, w: 120, h: 40 } }
  ];
  const pickedRect = engine.tracker.resolveSpatialReference('Select the rectangle on the right', editorObjects);
  assert.strictEqual(pickedRect.id, 'r2');
  console.log('✓ Test 7: Spatial & shape filtering selects rightmost rectangle over nearby textbox');

  // 8. Dragging an object to a relative position ("upper-right corner")
  const dragPlan = engine.tracker.computeDragPlan(editorObjects[0], 'upper-right corner', { x: 0, y: 0, w: 1000, h: 700 });
  assert.ok(dragPlan.to.x > 850 && dragPlan.to.y < 120);
  const dragVerify = engine.verifyPostActionOutcome(
    { bbox: editorObjects[0].bbox },
    { bbox: { x: 870, y: 20, w: 100, h: 80 } },
    { bboxCenter: dragPlan.to, tolerancePx: 60 }
  );
  assert.strictEqual(dragVerify.verified, true);
  assert.strictEqual(dragVerify.classification, 'SPATIAL_MOVE_VERIFIED');
  console.log('✓ Test 8: Relative drag computation and post-drag spatial verification passed');

  // 9. Chessboard orientation and legal move verification
  const chessPieces = [
    { id: 'wn1', type: 'knight', color: 'white', file: 1, rank: 0 }, // b1 (left in white-bottom, right in black-bottom)
    { id: 'wn2', type: 'knight', color: 'white', file: 6, rank: 0 }  // g1 (right in white-bottom, left in black-bottom)
  ];
  const rightWhiteView = BoardStateReasoner.resolveRelativePiece({ pieces: chessPieces, turn: 'white', orientation: 'white-bottom' }, 'knight on the right');
  const rightBlackView = BoardStateReasoner.resolveRelativePiece({ pieces: chessPieces, turn: 'white', orientation: 'black-bottom' }, 'knight on the right');
  assert.strictEqual(rightWhiteView.id, 'wn2');
  assert.strictEqual(rightBlackView.id, 'wn1');
  assert.strictEqual(BoardStateReasoner.isLegalStep(rightWhiteView, 5, 2, chessPieces).legal, true);  // g1 -> f3 legal
  assert.strictEqual(BoardStateReasoner.isLegalStep(rightWhiteView, 6, 2, chessPieces).legal, false); // g1 -> g3 illegal
  console.log('✓ Test 9: Board orientation awareness & legal/illegal move distinction verified');

  // 10. Interface that changes after every interaction
  const tracker = new SpatialObjectTracker();
  tracker.updateScene([{ id: 'btn_a', kind: 'button', label: 'Step 1', bbox: { x: 10, y: 10, w: 50, h: 20 } }], { timestamp: 100 });
  tracker.updateScene([{ id: 'btn_b', kind: 'button', label: 'Step 2', bbox: { x: 200, y: 300, w: 80, h: 30 } }], { timestamp: 200 });
  assert.strictEqual(tracker.getObject('btn_a'), null);
  assert.strictEqual(tracker.getObject('btn_b').bbox.x, 200);
  console.log('✓ Test 10: Dynamic interface updates replace stale object state across turns');

  // 11. Stale screenshot with outdated coordinates
  const t11 = engine.verifyTarget('Apply', {
    dom: { label: 'Apply', bbox: { x: 100, y: 100, w: 70, h: 30 }, frameTimestamp: now - 25000, underlyingSource: 'dom' },
    ax: { label: 'Apply', bbox: { x: 100, y: 100, w: 70, h: 30 }, frameTimestamp: now - 25000, underlyingSource: 'ax' }
  }, { now, maxAgeMs: 10000 });
  assert.strictEqual(t11.agreed, false);
  assert.ok(t11.disagreements.some((d) => d.includes('STALE_SCREENSHOT_AGE')));
  console.log('✓ Test 11: Stale screenshot timestamps rejected with REOBSERVE');

  // 12. Click succeeds technically but selects the wrong object
  const postWrong = engine.verifyPostActionOutcome(
    { selectedId: 'none' },
    { selectedId: 'txt1' },
    { selectedId: 'r2' }
  );
  assert.strictEqual(postWrong.verified, false);
  assert.strictEqual(postWrong.classification, 'WRONG_OBJECT_SELECTED');
  console.log('✓ Test 12: Post-action verification catches wrong object selection despite click');

  // 13. Task requiring additional observation before safe action (single source only)
  const t13 = engine.verifyTarget('Confirm', {
    dom: { label: 'Confirm', bbox: { x: 100, y: 100, w: 80, h: 30 }, underlyingSource: 'dom' },
    domClone: { label: 'Confirm', bbox: { x: 100, y: 100, w: 80, h: 30 }, underlyingSource: 'dom' } // same origin!
  }, { now });
  assert.strictEqual(t13.agreed, false);
  assert.strictEqual(t13.decision, 'REOBSERVE');
  assert.ok(t13.disagreements.includes('INSUFFICIENT_INDEPENDENT_SOURCES'));
  console.log('✓ Test 13: Single/cloned source triggers REOBSERVE instead of blind click');

  // 14. High-impact action requiring user confirmation even at high confidence
  const t14 = engine.verifyTarget('Delete workspace permanently', {
    dom: { label: 'Delete workspace', role: 'button', bbox: { x: 400, y: 400, w: 140, h: 36 }, underlyingSource: 'dom' },
    ax: { label: 'Delete workspace', role: 'button', bbox: { x: 400, y: 400, w: 140, h: 36 }, underlyingSource: 'ax' }
  }, { now });
  assert.strictEqual(t14.agreed, true);
  assert.strictEqual(t14.requiresConfirmation, true);
  console.log('✓ Test 14: High-impact action preserves explicit confirmation requirement');

  console.log('--- All 14 Phase 11 Cross-Verification & Spatial Reasoning Tests Passed! ---');
}

runTests();
