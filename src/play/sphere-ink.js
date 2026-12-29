import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { angularDistance, slerp3 } from '../maze/sphere-graph.js';
import { surfacePath } from './sphere-controls.js';

// Widths are measured on the unit globe. At the initial zoom on a phone
// they give roughly 2.7 px walls and a 4.5 px trace. With roughly 0.04 rad
// between samples even the inside of a flat triangle clears the previous layer.
export const INK = {
  wall: { radius: 1.0004, width: 0.012 },
  history: { radius: 1.0004, width: 0.016 },
  trace: { radius: 1.0008, width: 0.020 },
  solved: { radius: 1.0008, width: 0.021 },
  hint: { radius: 1.0012, width: 0.012, dashed: true },
};

// End each strip at a cell so a tight turn cannot fold the ribbon over.
// Keep the dash phase across cells, including a dash straddling a corner.
export function passageStrips(points, dashed = false) {
  const strips = [];
  const dash = 0.045;
  const period = dash + 0.03;
  let offset = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!dashed) {
      strips.push([a, b]);
      continue;
    }
    const length = angularDistance(a, b);
    for (let start = -(offset % period); start < length; start += period) {
      const end = Math.min(start + dash, length);
      if (end <= 0) continue;
      strips.push([slerp3(a, b, Math.max(start, 0) / length), slerp3(a, b, end / length)]);
    }
    offset += length;
  }
  return strips;
}

// Build one mesh per layer. Widen each line in the local tangent plane,
// then project BOTH edges to the shell. Outward winding hides the far side.
export function sphereInkGeometry(strips, { radius, width, dashed }) {
  const positions = [];
  const indices = [];
  const tangent = new Vector3();
  const side = new Vector3();
  const offset = new Vector3();
  const vertex = new Vector3();

  function add(point, delta) {
    vertex.addVectors(point, delta).setLength(radius);
    positions.push(vertex.x, vertex.y, vertex.z);
    return positions.length / 3 - 1;
  }

  function roundCap(point, left, right, start) {
    const first = start ? left : right;
    const last = start ? right : left;
    const steps = 8;
    let previous = first;
    for (let i = 1; i < steps; i++) {
      offset.copy(side).multiplyScalar(start ? 1 : -1).applyAxisAngle(point, Math.PI * i / steps);
      const next = add(point, offset);
      if (i > 1) indices.push(first, previous, next);
      previous = next;
    }
    indices.push(first, previous, last);
  }

  for (const strip of strips) {
    const points = surfacePath(strip);
    if (points.length < 2) continue;
    let prevLeft, prevRight;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      tangent.subVectors(points[i + 1] ?? p, points[i - 1] ?? p);
      side.crossVectors(p, tangent).setLength(width / 2);
      const left = add(p, side);
      const right = add(p, offset.copy(side).negate());
      if (i) indices.push(prevLeft, prevRight, left, left, prevRight, right);
      if (!dashed && (i === 0 || i === points.length - 1)) roundCap(p, left, right, i === 0);
      prevLeft = left;
      prevRight = right;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}
