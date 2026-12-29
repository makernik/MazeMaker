/**
 * A logical walk through open passages. The reference path is only for hints.
 * Ink geometry stays outside this module. Cells are opaque string keys.
 */

import { PLAY_HINT_DECISIONS } from './tolerance.js';

/**
 * @returns {{ started: boolean, furthest: number, stack: string[], solved: boolean }}
 */
export function createTrace() {
  return { started: false, furthest: 0, stack: [], solved: false };
}

/**
 * @param {string} key
 * @param {Map<string, string[]>} neighbors
 * @returns {boolean}
 */
export function isBranch(key, neighbors) {
  return (neighbors.get(key)?.length ?? 0) >= 3;
}

// A legal arrival wins regardless of which route the solver recommended.
// Collapse loops on the visible trail. A rule can keep its own visit history.
export function stepTrace(trace, board, cell) {
  if (cell == null || trace.solved) return trace;
  const { start, finish, neighbors, solution } = board;
  if (!trace.started) {
    if (cell !== start) return trace;
    return { ...trace, started: true, stack: [start], solved: start === finish };
  }

  const from = trace.stack.at(-1);
  if (from === cell || !neighbors.get(from)?.includes(cell)) return trace;
  const earlier = trace.stack.lastIndexOf(cell);
  const stack = earlier < 0 ? [...trace.stack, cell] : trace.stack.slice(0, earlier + 1);
  // On a tree the stack is the unique path to the tip.
  const index = stack.length - 1;
  const furthest = solution[index] === cell ? Math.max(trace.furthest, index) : trace.furthest;
  return { ...trace, furthest, stack, solved: cell === finish };
}

// Retain the standalone cell API used by small graph fixtures.
export function applyCell(trace, solution, neighbors, cell) {
  if (!solution.length) return trace;
  return stepTrace(trace, { start: solution[0], finish: solution.at(-1), neighbors, solution }, cell);
}

/**
 * Solution keys from the furthest correct cell through `decisions` branches.
 * Includes the correct step out of the last branch. Draws through the finish
 * when fewer branches remain.
 *
 * @param {string[]} solution
 * @param {number} furthest
 * @param {(key: string) => boolean} isBranchAt
 * @param {number} [decisions]
 * @returns {string[]}
 */
export function hintKeys(solution, furthest, isBranchAt, decisions = PLAY_HINT_DECISIONS) {
  if (!solution.length) return [];
  const last = solution.length - 1;
  const start = Math.max(0, Math.min(furthest, last));
  if (start === last) return [solution[last]];

  const out = [];
  let seen = 0;
  for (let i = start; i <= last; i++) {
    out.push(solution[i]);
    if (i < last && isBranchAt(solution[i])) seen += 1;
    if (seen >= decisions) {
      if (i < last) out.push(solution[i + 1]);
      break;
    }
  }
  return out;
}

/**
 * Points from just after `from` through `to`, spaced at most `step` apart.
 * @param {{x:number,y:number}} from
 * @param {{x:number,y:number}} to
 * @param {number} step
 * @returns {{x:number,y:number}[]}
 */
export function subdivide(from, to, step) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (!(dist > 0) || !(step > 0) || dist <= step) return [{ x: to.x, y: to.y }];
  const n = Math.ceil(dist / step);
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    out.push({ x: from.x + dx * t, y: from.y + dy * t });
  }
  return out;
}

/**
 * Classify samples along a stroke segment and advance the trace.
 * `from` is omitted on a new stroke so a lifted finger cannot cut across.
 *
 * @param {ReturnType<typeof createTrace>} trace
 * @param {{ solution: string[], neighbors: Map<string, string[]>, locate: Function, sampleStep: number }} model
 * @param {number} tolerance
 * @param {{x:number,y:number}|null} from
 * @param {{x:number,y:number}} to
 * @param {boolean} bridge
 */
export function consumeSegment(trace, model, tolerance, from, to, bridge) {
  const samples = bridge && from ? subdivide(from, to, model.sampleStep) : [to];
  let current = trace.stack.length ? trace.stack[trace.stack.length - 1] : null;
  let next = trace;
  for (let i = 0; i < samples.length; i++) {
    const key = model.locate(samples[i], current, tolerance);
    if (!key) continue;
    next = stepTrace(next, model, key);
    if (next.stack.length && next.stack[next.stack.length - 1] === key) {
      current = key;
    }
  }
  return next;
}
