import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { angularDistance, slerp3 } from '../maze/sphere-graph.js';
import { SPHERE_WALL_WIDTH } from './sphere-hit.js';
import { surfacePath } from './sphere-controls.js';

// Widths are measured on the unit globe. At the initial zoom on a phone
// they give roughly 2.7 px walls and a 4.5 px trace. With roughly 0.04 rad
// between samples even the inside of a flat triangle clears the previous layer.
export const INK = {
  wall: { radius: 1.0004, width: SPHERE_WALL_WIDTH },
  history: { radius: 1.0004, width: 0.016 },
  groove: { radius: 1.0004, width: 0.027 },
  copper: { radius: 1.0008, width: 0.019, lit: true },
  trace: { radius: 1.0008, width: 0.020 },
  solved: { radius: 1.0008, width: 0.021 },
  hint: { radius: 1.0012, width: 0.012, dashed: true },
};

// Only trim inside the turning cell. Keep the rest of each move, including
// the crossing between cells, on its original great circle.
function roundTrail(points, cellRadius) {
  if (!cellRadius || points.length < 3) return points;
  const line = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const a = points[i - 1], b = points[i + 1];
    const incoming = angularDistance(a, p), outgoing = angularDistance(p, b);
    const trim = Math.min(cellRadius * 0.72, incoming * 0.4, outgoing * 0.4);
    if (!trim) continue;
    const entry = slerp3(p, a, trim / incoming);
    const exit = slerp3(p, b, trim / outgoing);
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      line.push(slerp3(slerp3(entry, p, t), slerp3(p, exit, t), t));
    }
  }
  line.push(points.at(-1));
  return line;
}

// In Jagged mode end each strip at a cell so a tight turn cannot fold it
// over. Curved turns use one continuous strip. Keep dash phase across cells.
export function passageStrips(points, dashed = false, cellRadius = 0) {
  if (points.length < 2) return [];
  const line = roundTrail(points, cellRadius);
  if (!dashed) return cellRadius ? [line] : points.slice(1).map((p, i) => [points[i], p]);

  const strips = [];
  const dash = 0.045;
  const period = dash + 0.03;
  let offset = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const length = angularDistance(a, b);
    for (let start = -(offset % period); start < length; start += period) {
      const end = Math.min(start + dash, length);
      if (end - Math.max(start, 0) < 1e-7) continue;
      const next = slerp3(a, b, end / length);
      if (cellRadius && start < 0 && strips.length) strips.at(-1).push(next);
      else strips.push([slerp3(a, b, Math.max(start, 0) / length), next]);
    }
    offset += length;
  }
  // A dash can end a fraction of a pixel past a bend sample. Keep both
  // ends but drop interior samples too close to them to widen cleanly.
  return strips.map(strip => strip.filter((p, i) => i === 0 || i === strip.length - 1 ||
    (angularDistance(strip[0], p) > INK.hint.width / 2 &&
     angularDistance(strip.at(-1), p) > INK.hint.width / 2)));
}

// Build one mesh per layer. Widen each line in the local tangent plane,
// then project BOTH edges to the shell. Outward winding hides the far side.
export function sphereInkGeometry(strips, { radius, width, dashed, lit }) {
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
  if (lit) geometry.computeVertexNormals();
  return geometry;
}
