/**
 * Pure Sphere play helpers. No Three.js, no DOM.
 * Draw vs spin, tap-ahead, and rim tests stay deterministic and unit-testable.
 */

import { slerp3 } from '../maze/sphere-graph.js';

/** Pointer grab radius around the current trace tip, in CSS pixels. */
export const SPHERE_GRAB_PX = 40;

/** Fraction of the visible hemisphere radius that counts as the rim. */
export const SPHERE_RIM_FRACTION = 0.18;

/**
 * Walk an unbranched corridor from the current stack tip to `targetKey`.
 * Stops at a branch or dead-end. Returns the cells to apply, or [] if the
 * tap is not on that corridor.
 *
 * @param {Map<string, string[]>} neighbors
 * @param {string[]} stack
 * @param {string} targetKey
 * @returns {string[]}
 */
export function unbranchedAdvance(neighbors, stack, targetKey) {
  if (!targetKey || !neighbors) return [];
  if (!stack || stack.length === 0) return [];

  const tip = stack[stack.length - 1];
  if (targetKey === tip) return [];
  if (stack.length >= 2 && targetKey === stack[stack.length - 2]) {
    return [targetKey];
  }

  const open = neighbors.get(tip) || [];
  if (open.includes(targetKey)) return [targetKey];

  const path = [];
  let prev = stack.length >= 2 ? stack[stack.length - 2] : null;
  let current = tip;
  const seen = new Set([tip]);

  while (true) {
    const options = (neighbors.get(current) || []).filter((nid) => nid !== prev);
    if (options.length !== 1) break;
    const next = options[0];
    if (seen.has(next)) break;
    path.push(next);
    if (next === targetKey) return path;
    const nextOpen = neighbors.get(next) || [];
    prev = current;
    current = next;
    seen.add(next);
    if (nextOpen.length !== 2) break;
  }
  return [];
}

/**
 * True when the pointer is close enough to the projected trace tip to grab it.
 * @param {number} pointerX
 * @param {number} pointerY
 * @param {{ x: number, y: number }|null} tipScreen
 * @param {number} [radiusPx]
 */
export function isNearTraceTip(pointerX, pointerY, tipScreen, radiusPx = SPHERE_GRAB_PX) {
  if (!tipScreen) return false;
  const dx = pointerX - tipScreen.x;
  const dy = pointerY - tipScreen.y;
  return Math.hypot(dx, dy) <= radiusPx;
}

/**
 * True when a screen point sits in the rim band of the visible hemisphere.
 * @param {number} pointerX
 * @param {number} pointerY
 * @param {{ x: number, y: number }} center
 * @param {number} radius
 * @param {number} [fraction]
 */
export function isInSphereRim(pointerX, pointerY, center, radius, fraction = SPHERE_RIM_FRACTION) {
  if (!(radius > 0) || !center) return false;
  const dist = Math.hypot(pointerX - center.x, pointerY - center.y);
  if (dist > radius * 1.02) return false;
  return dist >= radius * (1 - fraction);
}

/**
 * Sample a unit-sphere arc so a fast drag still visits intermediate cells.
 * @param {{x:number,y:number,z:number}} from
 * @param {{x:number,y:number,z:number}} to
 * @param {number} [step]
 */
export function sampleSphereArc(from, to, step = 0.04) {
  if (!from) return to ? [to] : [];
  if (!to) return [];
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist > 0) || dist <= step) return [to];
  const n = Math.max(1, Math.ceil(dist / step));
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push(slerp3(from, to, i / n));
  }
  return out;
}

/**
 * Decide whether a pointer-down should draw.
 * @param {object} input
 * @param {'auto'|'draw'|'spin'} input.mode
 * @param {boolean} input.nearTip
 * @param {boolean} input.onSphere
 */
export function shouldDrawPointer(input) {
  if (!input?.onSphere) return false;
  if (input.mode === 'spin') return false;
  if (input.mode === 'draw') return true;
  return Boolean(input.nearTip);
}

// Resample the polyline before lifting it above the surface. Chords between
// adjacent centers on a coarse sphere otherwise cut through the globe.
export function surfacePath(points) {
  if (points.length < 2) return points;
  const result = [points[0]];
  for (let i = 1; i < points.length; i++) {
    result.push(...sampleSphereArc(points[i - 1], points[i]));
  }
  return result;
}
