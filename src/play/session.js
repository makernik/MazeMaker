/**
 * Play session state. Strokes are raw pointer samples in maze-local coordinates.
 * The logical trace is derived from those samples and the current forgiveness.
 */

import { beginExploration, explore, objectivePath } from './exploration.js';
import { clampPlayTolerance } from './tolerance.js';
import { stepTrace, createTrace, consumeSegment, hintKeys, isBranch } from './trace.js';
import { buildPlayModel, buildView } from './model.js';
import { pickSphereCell } from './sphere-hit.js';
import { sampleSphereArc, unbranchedAdvance } from './sphere-controls.js';

/**
 * @param {object} maze
 * @param {object} layoutResult
 * @param {number} tolerance
 */
export function createPlayState(maze, layoutResult, tolerance) {
  const { topology, view } = buildPlayModel(maze, layoutResult);
  return {
    maze,
    topology,
    view,
    tolerance: clampPlayTolerance(tolerance),
    strokes: [],
    trace: createTrace(),
    exploration: beginExploration(maze),
    hintVisible: false,
  };
}

/**
 * Replace the canvas mapping after a resize. The stroke and trace stay.
 * @param {ReturnType<typeof createPlayState>} state
 * @param {object} layoutResult
 */
export function setPlayLayout(state, layoutResult) {
  return { ...state, view: buildView(state.maze, layoutResult) };
}

/**
 * @param {ReturnType<typeof createPlayState>} state
 * @param {{x?: number, y?: number, nx?: number, ny?: number}} localPoint
 * @param {'start'|'move'} phase
 */
export function addPointer(state, localPoint, phase) {
  if (state.trace.solved) return state;
  const strokes = state.strokes.slice();
  let from = null;
  let bridge = false;
  if (phase === 'move' && strokes.length > 0) {
    const last = strokes[strokes.length - 1].slice();
    strokes[strokes.length - 1] = last;
    from = last[last.length - 1] || null;
    last.push(localPoint);
    bridge = true;
  } else {
    strokes.push([localPoint]);
  }
  const trace = consumeSegment(state.trace, state.topology, state.tolerance, from, localPoint, bridge);
  return { ...state, strokes, trace };
}

/**
 * Drop the ink and the walk. The maze and seed stay.
 * @param {ReturnType<typeof createPlayState>} state
 */
export function clearPath(state) {
  return {
    ...state, strokes: [], trace: createTrace(), hintVisible: false,
    exploration: beginExploration(state.maze),
  };
}

/**
 * @param {ReturnType<typeof createPlayState>} state
 * @param {number} tolerance
 */
export function setTolerance(state, tolerance) {
  const nextTolerance = clampPlayTolerance(tolerance);
  if (state.maze?.layout === 'sphere') {
    return { ...state, tolerance: nextTolerance };
  }
  let trace = createTrace();
  for (const stroke of state.strokes) {
    for (let i = 0; i < stroke.length; i++) {
      const from = i === 0 ? null : stroke[i - 1];
      trace = consumeSegment(trace, state.topology, nextTolerance, from, stroke[i], i > 0);
    }
  }
  return {
    ...state,
    tolerance: nextTolerance,
    trace,
    hintVisible: trace.solved ? false : state.hintVisible,
  };
}

/**
 * @param {ReturnType<typeof createPlayState>} state
 * @param {boolean} visible
 */
export function setHintVisible(state, visible) {
  if (state.trace.solved) return { ...state, hintVisible: false };
  return { ...state, hintVisible: visible };
}

/**
 * @param {ReturnType<typeof createPlayState>} state
 * @returns {string[]}
 */
export function currentHintKeys(state) {
  if (state.exploration) {
    return hintKeys(objectivePath(state), 0, key => isBranch(key, state.topology.neighbors)).slice(0, 7);
  }
  const furthest = state.trace.started ? state.trace.furthest : 0;
  return hintKeys(
    state.topology.solution,
    furthest,
    (key) => isBranch(key, state.topology.neighbors)
  );
}

/**
 * Apply one sphere cell to the logical trace.
 * @param {ReturnType<typeof createPlayState>} state
 * @param {number|string|null} cellId
 */
export function applySphereCell(state, cellId) {
  if (!state || state.trace.solved) return state;
  const key = cellId == null ? null : String(cellId);
  const trace = stepTrace(state.trace, state.topology, key);
  if (trace === state.trace) return state;
  return state.exploration ? explore(state, trace) : { ...state, trace };
}

/**
 * Locate a unit-sphere hit and apply that cell.
 * @param {ReturnType<typeof createPlayState>} state
 * @param {{x:number,y:number,z:number}} point3
 */
export function traceSpherePoint(state, point3) {
  if (!state || state.trace.solved || !point3) return state;
  const cellId = pickSphereCell(point3, state.maze);
  return applySphereCell(state, cellId);
}

/**
 * Sample from the last hit to the current hit so skipped cells still apply.
 * @param {ReturnType<typeof createPlayState>} state
 * @param {{x:number,y:number,z:number}|null} from
 * @param {{x:number,y:number,z:number}} to
 */
export function traceSphereArc(state, from, to) {
  if (!state || !to) return state;
  const samples = sampleSphereArc(from, to, state.topology.sampleStep);
  let next = state;
  for (let i = 0; i < samples.length; i++) {
    next = traceSpherePoint(next, samples[i]);
    if (next.exploration?.spent !== state.exploration?.spent) break;
  }
  return next;
}

/**
 * Tap a cell: adjacent step, backtrack, or walk an unbranched corridor.
 * @param {ReturnType<typeof createPlayState>} state
 * @param {number|string} cellId
 */
export function tapSphereCell(state, cellId) {
  if (!state || state.trace.solved || cellId == null) return state;
  const target = String(cellId);
  if (!state.trace.started) return applySphereCell(state, target);

  const stack = state.trace.stack;
  const tip = stack[stack.length - 1];
  if (target === tip) return state;

  const adjacent = state.topology.neighbors.get(tip) || [];
  if (adjacent.includes(target) || (stack.length >= 2 && target === stack[stack.length - 2])) {
    return applySphereCell(state, target);
  }

  const walk = unbranchedAdvance(state.topology.neighbors, stack, target);
  let next = state;
  for (let i = 0; i < walk.length; i++) {
    next = applySphereCell(next, walk[i]);
    if (next.exploration?.spent !== state.exploration?.spent ||
        next.exploration?.found !== state.exploration?.found) break;
  }
  return next;
}
