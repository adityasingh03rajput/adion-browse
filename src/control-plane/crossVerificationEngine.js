'use strict';

/**
 * Adion Browse - Universal Cross-Verification, Target Grounding & Spatial Reasoning Engine
 *
 * Site-agnostic engine implementing:
 *  1. Independent two-method cross-verification (DOM / AXTree / Visual / OCR / AppState / Focus)
 *  2. Persistent spatial object tracking, overlap/occlusion checks, drag vectors & coordinate drift detection
 *  3. Generic 2D grid/board orientation & legal-move verification
 *  4. Action confidence + high-impact safety gate + post-action outcome verification
 */

const { scoreTokenOverlap } = require('./tokenMatch');

const HIGH_IMPACT_RE = /\b(delete|remove|erase|destroy|pay|purchase|buy|checkout|transfer|send|publish|post|submit\s+order|confirm\s+payment|wipe|format)\b/i;

function normalizeText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function bboxCenter(b) {
  if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return null;
  const w = Number.isFinite(b.w) ? b.w : (Number.isFinite(b.width) ? b.width : 0);
  const h = Number.isFinite(b.h) ? b.h : (Number.isFinite(b.height) ? b.height : 0);
  return {
    x: Number.isFinite(b.cx) ? b.cx : Math.round(b.x + w / 2),
    y: Number.isFinite(b.cy) ? b.cy : Math.round(b.y + h / 2),
    w,
    h
  };
}

function normalizeBbox(raw) {
  if (!raw) return null;
  if (raw.bbox) raw = raw.bbox;
  const w = Number.isFinite(raw.w) ? raw.w : (Number.isFinite(raw.width) ? raw.width : 0);
  const h = Number.isFinite(raw.h) ? raw.h : (Number.isFinite(raw.height) ? raw.height : 0);
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null;
  return {
    x: Math.round(raw.x),
    y: Math.round(raw.y),
    w: Math.round(w),
    h: Math.round(h),
    cx: Math.round(raw.x + w / 2),
    cy: Math.round(raw.y + h / 2)
  };
}

function boxesDistance(a, b) {
  const ca = bboxCenter(a);
  const cb = bboxCenter(b);
  if (!ca || !cb) return Infinity;
  return Math.hypot(ca.x - cb.x, ca.y - cb.y);
}

function pointInBox(px, py, box) {
  const b = normalizeBbox(box);
  if (!b || b.w <= 0 || b.h <= 0) return false;
  return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
}

/**
 * Tracks object identities, spatial relationships, selection state, and
 * coordinate freshness across turns without hardcoding any application.
 */
class SpatialObjectTracker {
  constructor() {
    this.objects = new Map(); // id -> tracked object
    this.lastViewport = null;
    this.lastScroll = { x: 0, y: 0 };
    this.lastUpdatedAt = 0;
    this.lastInteraction = null;
    this.history = [];
  }

  updateScene(rawObjects = [], { viewport = null, scroll = null, timestamp = Date.now() } = {}) {
    if (viewport) this.lastViewport = { ...viewport };
    if (scroll) this.lastScroll = { x: scroll.x || 0, y: scroll.y || 0 };
    this.lastUpdatedAt = timestamp;

    const next = new Map();
    rawObjects.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const bbox = normalizeBbox(raw.bbox || raw);
      const id = String(raw.id || raw.objectId || raw.selector || `obj_${idx}`);
      const kind = normalizeText(raw.kind || raw.shape || raw.role || raw.tag || 'element');
      const label = String(raw.label || raw.name || raw.text || '').trim();
      const prev = this.objects.get(id);
      const entry = {
        id,
        kind,
        role: normalizeText(raw.role || raw.tag || ''),
        label,
        container: String(raw.container || raw.parent || '').trim(),
        bbox,
        zIndex: Number.isFinite(raw.zIndex) ? raw.zIndex : idx,
        selected: Boolean(raw.selected),
        visible: raw.visible !== false,
        disabled: Boolean(raw.disabled),
        frameTimestamp: Number.isFinite(raw.timestamp) ? raw.timestamp : timestamp,
        scrollAtCapture: scroll ? { x: scroll.x || 0, y: scroll.y || 0 } : { ...this.lastScroll },
        viewportAtCapture: viewport ? { ...viewport } : (this.lastViewport ? { ...this.lastViewport } : null),
        previousBbox: prev?.bbox || null
      };
      next.set(id, entry);
    });
    this.objects = next;
    return Array.from(this.objects.values());
  }

  getAll() {
    return Array.from(this.objects.values());
  }

  getObject(id) {
    return this.objects.get(String(id)) || null;
  }

  recordInteraction(interaction) {
    this.lastInteraction = { ...interaction, timestamp: Date.now() };
    this.history.push(this.lastInteraction);
    if (this.history.length > 50) this.history.shift();
  }

  /**
   * Detects stale coordinates caused by scroll offset changes, viewport resize,
   * or expired frame timestamps.
   */
  detectCoordinateDrift(targetObj, { viewport = null, scroll = null, now = Date.now(), maxAgeMs = 10000 } = {}) {
    if (!targetObj || !targetObj.bbox) return { stale: true, reason: 'MISSING_BBOX' };
    if (targetObj.frameTimestamp && now - targetObj.frameTimestamp > maxAgeMs) {
      return { stale: true, reason: 'STALE_SCREENSHOT_AGE', ageMs: now - targetObj.frameTimestamp };
    }
    if (scroll && targetObj.scrollAtCapture) {
      const dx = Math.abs((scroll.x || 0) - (targetObj.scrollAtCapture.x || 0));
      const dy = Math.abs((scroll.y || 0) - (targetObj.scrollAtCapture.y || 0));
      if (dx > 8 || dy > 8) {
        return { stale: true, reason: 'SCROLL_DRIFT', dx, dy };
      }
    }
    if (viewport && targetObj.viewportAtCapture) {
      const dw = Math.abs((viewport.width || 0) - (targetObj.viewportAtCapture.width || 0));
      const dh = Math.abs((viewport.height || 0) - (targetObj.viewportAtCapture.height || 0));
      if (dw > 16 || dh > 16) {
        return { stale: true, reason: 'VIEWPORT_RESIZED', dw, dh };
      }
    }
    return { stale: false };
  }

  /**
   * Detects whether an overlapping higher-z object covers the center of `targetObj`
   * and returns a safe exposed click coordinate if one exists.
   */
  checkOverlapRisk(targetObj, allObjects = this.getAll()) {
    const tb = normalizeBbox(targetObj?.bbox || targetObj);
    if (!tb) return { occluded: false, safePoint: null };
    const overlapping = allObjects.filter((o) => {
      if (!o || o.id === targetObj.id || o.visible === false || !o.bbox) return false;
      const zOther = Number.isFinite(o.zIndex) ? o.zIndex : 0;
      const zTarget = Number.isFinite(targetObj.zIndex) ? targetObj.zIndex : 0;
      if (zOther <= zTarget) return false;
      return pointInBox(tb.cx, tb.cy, o.bbox);
    });
    if (overlapping.length === 0) {
      return { occluded: false, safePoint: { x: tb.cx, y: tb.cy }, occluders: [] };
    }
    // Probe 8 perimeter/quadrant sample points inside targetObj to find an unoccluded point
    const offsets = [
      [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8],
      [0.5, 0.15], [0.5, 0.85], [0.15, 0.5], [0.85, 0.5]
    ];
    for (const [fx, fy] of offsets) {
      const px = Math.round(tb.x + tb.w * fx);
      const py = Math.round(tb.y + tb.h * fy);
      const covered = allObjects.some((o) => {
        if (!o || o.id === targetObj.id || o.visible === false || !o.bbox) return false;
        const zOther = Number.isFinite(o.zIndex) ? o.zIndex : 0;
        const zTarget = Number.isFinite(targetObj.zIndex) ? targetObj.zIndex : 0;
        return zOther > zTarget && pointInBox(px, py, o.bbox);
      });
      if (!covered) {
        return {
          occluded: true,
          centerOccluded: true,
          safePoint: { x: px, y: py },
          occluders: overlapping.map((o) => o.id)
        };
      }
    }
    return {
      occluded: true,
      centerOccluded: true,
      fullyOccluded: true,
      safePoint: null,
      occluders: overlapping.map((o) => o.id)
    };
  }

  /**
   * Resolves spatial & type-filtered queries such as:
   *  - "the rectangle on the right"
   *  - "top-left button"
   *  - "the piece on the right"
   */
  resolveSpatialReference(query, candidates = this.getAll()) {
    const q = normalizeText(query);
    if (!q || !Array.isArray(candidates) || candidates.length === 0) return null;

    const shapeKinds = ['rectangle', 'rect', 'circle', 'square', 'triangle', 'textbox', 'text', 'button', 'link', 'input', 'video', 'player', 'piece', 'shape'];
    const requestedKinds = shapeKinds.filter((k) => new RegExp(`\\b${k}s?\\b`, 'i').test(q));

    let pool = candidates.filter((c) => c && c.visible !== false && normalizeBbox(c.bbox || c));
    if (requestedKinds.length > 0) {
      const kindFiltered = pool.filter((c) => {
        const ck = normalizeText(`${c.kind || ''} ${c.shape || ''} ${c.role || ''} ${c.tag || ''} ${c.label || ''}`);
        return requestedKinds.some((rk) => ck.includes(rk) || (rk === 'rectangle' && ck.includes('rect')));
      });
      if (kindFiltered.length > 0) pool = kindFiltered;
    }

    if (pool.length === 0) return null;

    const scored = pool.map((c) => {
      const b = normalizeBbox(c.bbox || c);
      let spatialScore = 0;
      if (/\b(right|rightmost|on the right)\b/.test(q)) spatialScore += b.cx;
      if (/\b(left|leftmost|on the left)\b/.test(q)) spatialScore -= b.cx;
      if (/\b(bottom|lower|down)\b/.test(q)) spatialScore += b.cy;
      if (/\b(top|upper|above)\b/.test(q)) spatialScore -= b.cy;
      const textScore = scoreTokenOverlap(q, `${c.label || ''} ${c.kind || ''} ${c.container || ''}`);
      return { obj: { ...c, bbox: b }, spatialScore, textScore };
    });

    const hasSpatialTerm = /\b(right|rightmost|left|leftmost|top|upper|bottom|lower)\b/.test(q);
    scored.sort((a, b) => {
      if (hasSpatialTerm && b.spatialScore !== a.spatialScore) return b.spatialScore - a.spatialScore;
      return b.textScore - a.textScore;
    });
    return scored[0].obj;
  }

  /**
   * Computes drag start/end coordinates for relative destination instructions
   * such as "upper-right corner", "bottom-left", "center".
   */
  computeDragPlan(sourceObj, destinationQuery, containerBox) {
    const src = normalizeBbox(sourceObj?.bbox || sourceObj);
    const box = normalizeBbox(containerBox);
    if (!src || !box) return null;
    const q = normalizeText(destinationQuery);
    const padX = Math.max(Math.round(src.w / 2) + 8, 24);
    const padY = Math.max(Math.round(src.h / 2) + 8, 24);

    let destX = box.cx;
    let destY = box.cy;
    if (/\bright\b/.test(q)) destX = box.x + box.w - padX;
    if (/\bleft\b/.test(q)) destX = box.x + padX;
    if (/\b(upper|top)\b/.test(q)) destY = box.y + padY;
    if (/\b(lower|bottom)\b/.test(q)) destY = box.y + box.h - padY;

    return {
      sourceId: sourceObj.id,
      from: { x: src.cx, y: src.cy },
      to: { x: Math.round(destX), y: Math.round(destY) },
      expectedRegion: q
    };
  }
}

/**
 * Generic 2D grid / board reasoning helper (e.g., chess, checkers, spreadsheets):
 * handles orientation normalization ("white-bottom" vs "black-bottom"),
 * relative spatial selection ("piece on the right"), and legal vs illegal moves.
 */
class BoardStateReasoner {
  /**
   * @param {{ pieces: Array<{id:string, type:string, color:string, file:number, rank:number, bbox?:object}>, turn: string, orientation?: 'white-bottom'|'black-bottom' }} state
   */
  static screenOrderX(piece, orientation = 'white-bottom') {
    // file 0..7 is a..h. On black-bottom orientation, h (7) is on the left, a (0) on the right.
    return orientation === 'black-bottom' ? (7 - piece.file) : piece.file;
  }

  static resolveRelativePiece(state, query) {
    const pieces = (state?.pieces || []).filter((p) => !state.turn || p.color === state.turn);
    if (pieces.length === 0) return null;
    const q = normalizeText(query);
    const orient = state.orientation || 'white-bottom';
    let pool = pieces;
    for (const t of ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']) {
      if (q.includes(t)) {
        const filtered = pool.filter((p) => normalizeText(p.type) === t);
        if (filtered.length > 0) pool = filtered;
      }
    }
    const sorted = [...pool].sort((a, b) => {
      const xa = BoardStateReasoner.screenOrderX(a, orient);
      const xb = BoardStateReasoner.screenOrderX(b, orient);
      if (/\bright\b/.test(q)) return xb - xa;
      if (/\bleft\b/.test(q)) return xa - xb;
      return 0;
    });
    return sorted[0];
  }

  static isLegalStep(piece, toFile, toRank, boardPieces = []) {
    if (!piece || toFile < 0 || toFile > 7 || toRank < 0 || toRank > 7) {
      return { legal: false, reason: 'OUT_OF_BOUNDS' };
    }
    if (piece.file === toFile && piece.rank === toRank) {
      return { legal: false, reason: 'NO_DISPLACEMENT' };
    }
    const occupant = boardPieces.find((p) => p.file === toFile && p.rank === toRank);
    if (occupant && occupant.color === piece.color) {
      return { legal: false, reason: 'OCCUPIED_BY_OWN_PIECE' };
    }
    const df = Math.abs(toFile - piece.file);
    const dr = Math.abs(toRank - piece.rank);
    const type = normalizeText(piece.type);
    if (type === 'knight') {
      const ok = (df === 1 && dr === 2) || (df === 2 && dr === 1);
      return ok ? { legal: true } : { legal: false, reason: 'ILLEGAL_KNIGHT_GEOMETRY' };
    }
    if (type === 'rook') {
      return (df === 0 || dr === 0) ? { legal: true } : { legal: false, reason: 'ILLEGAL_ROOK_GEOMETRY' };
    }
    if (type === 'bishop') {
      return (df === dr) ? { legal: true } : { legal: false, reason: 'ILLEGAL_BISHOP_GEOMETRY' };
    }
    if (type === 'queen') {
      return (df === dr || df === 0 || dr === 0) ? { legal: true } : { legal: false, reason: 'ILLEGAL_QUEEN_GEOMETRY' };
    }
    if (type === 'king') {
      return (df <= 1 && dr <= 1) ? { legal: true } : { legal: false, reason: 'ILLEGAL_KING_GEOMETRY' };
    }
    if (type === 'pawn') {
      const dir = piece.color === 'black' ? -1 : 1;
      const forward = toRank - piece.rank === dir && df === 0 && !occupant;
      const capture = toRank - piece.rank === dir && df === 1 && Boolean(occupant);
      return (forward || capture) ? { legal: true } : { legal: false, reason: 'ILLEGAL_PAWN_MOVE' };
    }
    return { legal: true };
  }
}

/**
 * Universal Two-Method Cross-Verification Engine.
 */
class CrossVerificationEngine {
  constructor(options = {}) {
    this.tracker = options.tracker || new SpatialObjectTracker();
    this.coordTolerancePx = options.coordTolerancePx || 48;
    this.minConfidence = options.minConfidence || 0.72;
  }

  /**
   * Cross-verifies an intended target using at least 2 independent evidence sources
   * (e.g. `dom`, `ax`, `visual`, `ocr`, `appState`, `focus`).
   *
   * @param {string} userQuery
   * @param {Object<string, Object|Array>} evidenceMap - keyed by independent source name
   * @param {Object} context - { containerHint, viewport, scroll, allObjects, now, actionKind }
   */
  verifyTarget(userQuery, evidenceMap = {}, context = {}) {
    const normalizedEntries = [];
    const seenFingerprints = new Set();

    for (const [sourceName, raw] of Object.entries(evidenceMap || {})) {
      if (!raw) continue;
      const candidates = Array.isArray(raw) ? raw : [raw];
      for (const cand of candidates) {
        if (!cand) continue;
        // Guard: do not count cloned observations from the exact same underlying source
        const originTag = cand.underlyingSource || sourceName;
        const fp = `${originTag}|${cand.label || ''}|${cand.role || ''}|${cand.bbox?.x ?? cand.x ?? ''},${cand.bbox?.y ?? cand.y ?? ''}`;
        if (seenFingerprints.has(fp)) continue;
        seenFingerprints.add(fp);

        const bbox = normalizeBbox(cand.bbox || cand);
        normalizedEntries.push({
          source: sourceName,
          underlyingSource: originTag,
          label: String(cand.label || cand.name || cand.text || '').trim(),
          role: normalizeText(cand.role || cand.tag || ''),
          container: String(cand.container || cand.parent || '').trim(),
          bbox,
          visible: cand.visible !== false,
          disabled: Boolean(cand.disabled),
          frameTimestamp: cand.frameTimestamp || cand.timestamp || context.now || Date.now(),
          scrollAtCapture: cand.scrollAtCapture || null,
          viewportAtCapture: cand.viewportAtCapture || null,
          confidence: Number.isFinite(cand.confidence) ? cand.confidence : 0.9,
          raw: cand
        });
      }
    }

    const qNorm = normalizeText(userQuery);
    const containerHint = normalizeText(context.containerHint || '');
    const requiresConfirmation = HIGH_IMPACT_RE.test(userQuery) || HIGH_IMPACT_RE.test(context.actionKind || '');

    // Group by distinct underlying source
    const distinctSources = new Set(normalizedEntries.map((e) => e.underlyingSource));
    if (distinctSources.size < 2) {
      return {
        decision: normalizedEntries.length === 0 ? 'REOBSERVE' : 'REOBSERVE',
        agreed: false,
        confidence: normalizedEntries.length === 0 ? 0 : 0.45,
        requiresConfirmation,
        disagreements: ['INSUFFICIENT_INDEPENDENT_SOURCES'],
        target: normalizedEntries[0] || null
      };
    }

    // Score each candidate against userQuery + containerHint + spatial preference
    const scored = normalizedEntries.map((e) => {
      let match = scoreTokenOverlap(qNorm, `${e.label} ${e.role} ${e.container}`);
      if (containerHint) {
        const ec = normalizeText(`${e.container} ${e.label}`);
        if (ec.includes(containerHint)) match += 0.35;
        else if (e.container) match -= 0.35;
      }
      if (HIGH_IMPACT_RE.test(e.label) && !HIGH_IMPACT_RE.test(userQuery)) {
        match -= 0.6; // Never click Delete/Remove when user asked to Save/Edit
      }
      return { entry: e, match };
    });

    // Compare best candidate from each independent source
    const bySource = new Map();
    for (const item of scored) {
      const s = item.entry.underlyingSource;
      const cur = bySource.get(s);
      if (!cur || item.match > cur.match) bySource.set(s, item);
    }

    const primaryList = Array.from(bySource.values()).sort((a, b) => b.match - a.match);
    const primary = primaryList[0]?.entry;
    const secondary = primaryList[1]?.entry;
    const disagreements = [];

    if (!primary || !secondary) {
      return {
        decision: 'REOBSERVE',
        agreed: false,
        confidence: 0.3,
        requiresConfirmation,
        disagreements: ['INSUFFICIENT_INDEPENDENT_SOURCES'],
        target: primary || null
      };
    }

    // 1. Visibility / interactability check
    if (!primary.visible || primary.disabled || !secondary.visible || secondary.disabled) {
      disagreements.push('TARGET_NOT_INTERACTABLE');
    }

    // 2. Semantic label & meaning check (detects "Save" vs "Delete", DOM vs AXTree mismatch)
    const labelA = normalizeText(primary.label);
    const labelB = normalizeText(secondary.label);
    const labelSim = scoreTokenOverlap(labelA, labelB);
    const sameMeaning = labelA === labelB || labelSim >= 0.5;
    if (!sameMeaning) {
      disagreements.push(`LABEL_MISMATCH:${primary.source}="${primary.label}" vs ${secondary.source}="${secondary.label}"`);
    }

    // 3. Container / context disambiguation (e.g. multiple "2x" elements; pick player menu one)
    if (containerHint) {
      const pHas = normalizeText(`${primary.container} ${primary.label}`).includes(containerHint);
      const sHas = normalizeText(`${secondary.container} ${secondary.label}`).includes(containerHint);
      if (!pHas && !sHas) {
        disagreements.push(`CONTAINER_MISMATCH:expected "${context.containerHint}"`);
      }
    }

    // 4. Coordinate / spatial agreement check
    if (primary.bbox && secondary.bbox) {
      const dist = boxesDistance(primary.bbox, secondary.bbox);
      if (dist > this.coordTolerancePx) {
        disagreements.push(`COORDINATE_MISMATCH:distance=${Math.round(dist)}px`);
      }
    }

    // 5. Coordinate freshness / drift check (scroll, viewport resize, stale screenshot)
    for (const candidate of [primary, secondary]) {
      const drift = this.tracker.detectCoordinateDrift(candidate, {
        viewport: context.viewport,
        scroll: context.scroll,
        now: context.now || Date.now(),
        maxAgeMs: context.maxAgeMs || 10000
      });
      if (drift.stale) {
        disagreements.push(`STALE_COORDINATES:${drift.reason}`);
        break;
      }
    }

    // 6. Overlap / occlusion check against tracked scene objects
    let safePoint = primary.bbox ? { x: primary.bbox.cx, y: primary.bbox.cy } : null;
    if (primary.bbox && Array.isArray(context.allObjects) && context.allObjects.length > 0) {
      const overlap = this.tracker.checkOverlapRisk(
        { id: primary.raw?.id || primary.label, bbox: primary.bbox, zIndex: primary.raw?.zIndex ?? 0 },
        context.allObjects
      );
      if (overlap.fullyOccluded) {
        disagreements.push('TARGET_FULLY_OCCLUDED');
      } else if (overlap.occluded && overlap.safePoint) {
        safePoint = overlap.safePoint;
      }
    }

    // Compute calibrated confidence
    let confidence = Math.min(primary.confidence, secondary.confidence);
    if (disagreements.length > 0) {
      confidence = Math.max(0.05, confidence - 0.35 * disagreements.length);
    }

    const agreed = disagreements.length === 0 && confidence >= this.minConfidence;
    let decision = 'EXECUTE';
    if (!agreed) {
      decision = disagreements.some((d) => d.startsWith('LABEL_MISMATCH') || d.startsWith('CONTAINER_MISMATCH'))
        ? 'REOBSERVE'
        : (disagreements.some((d) => d.startsWith('STALE_COORDINATES') || d === 'TARGET_FULLY_OCCLUDED') ? 'REOBSERVE' : 'ASK_USER');
    }

    return {
      decision,
      agreed,
      confidence: Number(confidence.toFixed(2)),
      requiresConfirmation,
      disagreements,
      sourcesUsed: [primary.underlyingSource, secondary.underlyingSource],
      target: {
        label: primary.label || secondary.label,
        role: primary.role || secondary.role,
        container: primary.container || secondary.container,
        bbox: primary.bbox || secondary.bbox,
        x: safePoint?.x ?? primary.bbox?.cx ?? null,
        y: safePoint?.y ?? primary.bbox?.cy ?? null
      }
    };
  }

  /**
   * Post-action outcome verification (Section 15): never confuse click dispatch
   * with goal progress.
   */
  verifyPostActionOutcome(preState = {}, postState = {}, expected = {}) {
    if (!postState || typeof postState !== 'object') {
      return { verified: false, classification: 'NO_OBSERVATION', strategy: 'REOBSERVE' };
    }

    if (expected.selectedId !== undefined) {
      if (postState.selectedId === expected.selectedId) {
        return { verified: true, classification: 'SELECTION_VERIFIED' };
      }
      if (postState.selectedId && postState.selectedId !== preState.selectedId) {
        return {
          verified: false,
          classification: 'WRONG_OBJECT_SELECTED',
          actualSelectedId: postState.selectedId,
          strategy: 'REOBSERVE_AND_RETARGET'
        };
      }
      return { verified: false, classification: 'NO_STATE_CHANGE', strategy: 'RETRY_ALTERNATIVE' };
    }

    if (expected.playbackRate !== undefined) {
      if (Number(postState.playbackRate) === Number(expected.playbackRate)) {
        return { verified: true, classification: 'PLAYBACK_RATE_VERIFIED' };
      }
      return {
        verified: false,
        classification: 'PLAYBACK_RATE_MISMATCH',
        expected: expected.playbackRate,
        actual: postState.playbackRate,
        strategy: 'RETRY_ALTERNATIVE'
      };
    }

    if (expected.bboxCenter !== undefined && postState.bbox) {
      const pb = normalizeBbox(postState.bbox);
      const dist = Math.hypot(pb.cx - expected.bboxCenter.x, pb.cy - expected.bboxCenter.y);
      if (dist <= (expected.tolerancePx || 60)) {
        return { verified: true, classification: 'SPATIAL_MOVE_VERIFIED', distancePx: Math.round(dist) };
      }
      return {
        verified: false,
        classification: 'SPATIAL_MOVE_MISMATCH',
        distancePx: Math.round(dist),
        strategy: 'REOBSERVE_AND_RETARGET'
      };
    }

    if (preState.stateHash && postState.stateHash && preState.stateHash === postState.stateHash) {
      return { verified: false, classification: 'NO_STATE_CHANGE', strategy: 'RETRY_ALTERNATIVE' };
    }

    return { verified: true, classification: 'STATE_DELTA_OBSERVED' };
  }
}

module.exports = {
  CrossVerificationEngine,
  SpatialObjectTracker,
  BoardStateReasoner,
  normalizeBbox,
  bboxCenter,
  boxesDistance,
  pointInBox
};
