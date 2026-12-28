/**
 * Point-in-corridor tests. Coordinates are maze-local, not pixels.
 * Tolerance is a fraction of the local corridor width.
 */

import { DIRECTIONS, gridStep } from '../maze/grid.js';
import { angularDistance, normalize3 } from '../maze/sphere-graph.js';
import { curvyPoint } from '../pdf/drawers/organic-geometry.js';

const GRID_DIRS = [
  { wall: DIRECTIONS.RIGHT, dr: 0, dc: 1 },
  { wall: DIRECTIONS.LEFT, dr: 0, dc: -1 },
  { wall: DIRECTIONS.BOTTOM, dr: 1, dc: 0 },
  { wall: DIRECTIONS.TOP, dr: -1, dc: 0 },
];

/**
 * @param {string|null} key
 * @returns {{ row: number, col: number }|null}
 */
export function parseGridKey(key) {
  if (!key) return null;
  const [row, col] = key.split(',').map(Number);
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  return { row, col };
}

export function gridKey(row, col) {
  return `${row},${col}`;
}

function inExpandedCell(x, y, row, col, t) {
  return x >= col - t && x <= col + 1 + t && y >= row - t && y <= row + 1 + t;
}

/**
 * Grid cell under a point. Stays in `currentKey` when the point is only
 * slightly past a wall. Steps into an open neighbor once the shared edge is crossed.
 *
 * @param {import('../maze/grid.js').MazeGrid} grid
 * @param {number} tolerance
 * @param {{x:number,y:number}} point - x is column float, y is row float (row 0 at the top)
 * @param {string|null} currentKey
 * @param {string} startKey
 * @returns {string|null}
 */
export function locateGrid(grid, tolerance, point, currentKey, startKey) {
  const t = tolerance;
  const { x, y } = point;

  if (!currentKey) {
    const start = parseGridKey(startKey);
    if (start && inExpandedCell(x, y, start.row, start.col, t)) return startKey;
    return null;
  }

  const here = parseGridKey(currentKey);
  if (!here) return null;
  const cell = grid.getCell(here.row, here.col);
  if (!cell) return null;

  let best = null;
  let bestPen = 0;

  for (let i = 0; i < GRID_DIRS.length; i++) {
    const dir = GRID_DIRS[i];
    if (cell.hasWall(dir.wall)) continue;
    const next = gridStep(grid, here.row, here.col, currentKey.endsWith(',u'), dir.dr, dir.dc);
    if (!next) continue;
    const { row: nr, col: nc } = next;

    let crossed = false;
    let pen = 0;
    let lateral = false;
    if (dir.dc === 1) {
      crossed = x >= here.col + 1;
      pen = x - (here.col + 1);
      lateral = y >= here.row - t && y <= here.row + 1 + t && x <= nc + 1 + t;
    } else if (dir.dc === -1) {
      crossed = x <= here.col;
      pen = here.col - x;
      lateral = y >= here.row - t && y <= here.row + 1 + t && x >= nc - t;
    } else if (dir.dr === 1) {
      crossed = y >= here.row + 1;
      pen = y - (here.row + 1);
      lateral = x >= here.col - t && x <= here.col + 1 + t && y <= nr + 1 + t;
    } else {
      crossed = y <= here.row;
      pen = here.row - y;
      lateral = x >= here.col - t && x <= here.col + 1 + t && y >= nr - t;
    }

    if (crossed && lateral && pen >= bestPen) {
      bestPen = pen;
      best = gridKey(nr, nc) + (next.under ? ',u' : '');
    }
  }

  if (best) return best;
  if (inExpandedCell(x, y, here.row, here.col, t)) return currentKey;
  return null;
}

function projectSegment(point, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) {
    return { dist: Math.hypot(point.x - a.x, point.y - a.y), t: 0 };
  }
  let t = ((point.x - a.x) * vx + (point.y - a.y) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  return {
    dist: Math.hypot(point.x - (a.x + vx * t), point.y - (a.y + vy * t)),
    t,
  };
}

/** Distance from a point to the bowed centerline, plus progress along it. */
function bowProximity(point, a, b, halfW, ampScale = 1) {
  const steps = 8;
  let best = Infinity;
  let bestT = 0;
  let prev = { x: a.x, y: a.y };
  for (let i = 1; i <= steps; i++) {
    const next = curvyPoint(a.x, a.y, b.x, b.y, halfW, i / steps, ampScale);
    const hit = projectSegment(point, prev, next);
    if (hit.dist < best) {
      best = hit.dist;
      bestT = (i - 1) / steps + hit.t / steps;
    }
    prev = next;
  }
  return { dist: best, t: bestT };
}

/**
 * Organic corridor. Local coordinates are graph coordinates.
 * Claim radius is half the corridor plus `tolerance` times the full corridor width.
 *
 * @param {import('../maze/organic-graph.js').OrganicGraph} graph
 * @param {number} halfW
 * @param {number} startId
 * @param {number} tolerance
 * @param {{x:number,y:number}} point
 * @param {string|null} currentKey
 * @param {boolean} [curved] - measure the bowed centerline when Curvy
 * @returns {string|null}
 */
export function locateOrganic(graph, halfW, startId, tolerance, point, currentKey, curved = false, bowScales = null) {
  const radius = halfW + tolerance * (halfW * 2);
  const amp = (id, nid) => {
    if (!bowScales) return 1;
    const key = id < nid ? `${id},${nid}` : `${nid},${id}`;
    const value = bowScales.get(key);
    return value == null ? 1 : value;
  };
  const near = (a, b, id, nid) => (
    curved ? bowProximity(point, a, b, halfW, amp(id, nid)) : projectSegment(point, a, b)
  );

  if (!currentKey) {
    const start = graph.getNode(startId);
    if (start && Math.hypot(point.x - start.x, point.y - start.y) <= radius) return String(startId);
    return null;
  }

  const id = Number(currentKey);
  const node = graph.getNode(id);
  if (!node) return null;

  let best = null;
  let bestAlong = 0.5;
  const nids = graph.getNeighbors(id);
  for (let i = 0; i < nids.length; i++) {
    const nid = nids[i];
    if (graph.hasWall(id, nid)) continue;
    const other = graph.getNode(nid);
    if (!other) continue;
    const hit = curved
      ? bowProximity(point, node, other, halfW, amp(id, nid))
      : projectSegment(point, node, other);
    if (hit.dist > radius) continue;
    if (hit.t > bestAlong) {
      bestAlong = hit.t;
      best = String(nid);
    }
  }
  if (best) return best;

  if (Math.hypot(point.x - node.x, point.y - node.y) <= radius) return currentKey;
  for (let i = 0; i < nids.length; i++) {
    const nid = nids[i];
    if (graph.hasWall(id, nid)) continue;
    const other = graph.getNode(nid);
    if (other && near(node, other, id, nid).dist <= radius) return currentKey;
  }
  return null;
}

function normAngle(a) {
  const turn = Math.PI * 2;
  const t = a % turn;
  return t < 0 ? t + turn : t;
}

/** Signed smallest difference `to - from`, in (-PI, PI]. */
function angDiff(from, to) {
  let d = normAngle(to) - normAngle(from);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

function polarKey(ring, wedge) {
  return `${ring},${wedge}`;
}

/**
 * @param {import('../maze/polarGrid.js').PolarGrid} grid
 * @param {{ edges: number[] }} geom - normalized boundary radii, center → outer edge
 * @param {number} tolerance
 * @param {{ nx: number, ny: number }} point - offset from center, divided by maxRadius
 * @param {string|null} currentKey
 * @param {{ ring: number, wedge: number }} start
 * @returns {string|null}
 */
export function locatePolar(grid, geom, tolerance, point, currentKey, start) {
  const radius = Math.hypot(point.nx, point.ny);
  const angle = normAngle(Math.atan2(point.ny, point.nx));

  if (!currentKey) {
    if (sectorContains(grid, geom, start.ring, start.wedge, radius, angle, tolerance)) {
      return polarKey(start.ring, start.wedge);
    }
    return null;
  }

  const [ring, wedge] = currentKey.split(',').map(Number);
  const cell = grid.getCell(ring, wedge);
  if (!cell) return null;

  const neighbors = grid.getNeighbors(ring, wedge);
  let best = null;
  let bestPen = 0;
  for (let i = 0; i < neighbors.length; i++) {
    const n = neighbors[i];
    const pen = penetration(grid, geom, ring, wedge, n, radius, angle, tolerance);
    if (pen > bestPen) {
      bestPen = pen;
      best = n;
    }
  }
  if (best && bestPen > 1e-8) return polarKey(best.ring, best.wedge);
  if (sectorContains(grid, geom, ring, wedge, radius, angle, tolerance)) return currentKey;
  return null;
}

function ringBand(geom, ring) {
  return { inner: geom.edges[ring], outer: geom.edges[ring + 1] };
}

function sectorContains(grid, geom, ring, wedge, radius, angle, tolerance) {
  const { inner, outer } = ringBand(geom, ring);
  const radialSlack = tolerance * (outer - inner);
  if (radius < inner - radialSlack || radius > outer + radialSlack) return false;
  if (ring === 0) return true;
  const step = (Math.PI * 2) / grid.wedgesAtRing(ring);
  const slack = tolerance * step;
  const start = wedge * step;
  const rel = normAngle(angle - start);
  return rel <= step + slack || rel >= Math.PI * 2 - slack;
}

/**
 * How far `point` has crossed from `ring,wedge` into neighbor `n`.
 * Zero when the boundary has not been crossed.
 */
function penetration(grid, geom, ring, wedge, n, radius, angle, tolerance) {
  const step = ring === 0 ? (Math.PI * 2) / grid.wedgesAtRing(n.ring) : (Math.PI * 2) / grid.wedgesAtRing(ring);
  const angSlack = tolerance * step;
  const { inner, outer } = ringBand(geom, ring);
  const radialSlack = tolerance * (outer - inner);

  if (n.ring === ring) {
    const W = grid.wedgesAtRing(ring);
    const forward = (wedge + 1) % W === n.wedge;
    const boundary = forward ? (wedge + 1) * step : wedge * step;
    const pen = forward ? angDiff(boundary, angle) : angDiff(angle, boundary);
    if (pen <= 1e-8) return 0;
    if (pen > step + angSlack) return 0;
    if (radius < inner - radialSlack || radius > outer + radialSlack) return 0;
    return pen;
  }

  if (n.ring > ring) {
    const dest = ringBand(geom, n.ring);
    const destWidth = dest.outer - dest.inner;
    const pen = radius - outer;
    if (pen <= 1e-8) return 0;
    if (pen > destWidth + tolerance * destWidth) return 0;
    if (!angleNear(grid, n.ring, n.wedge, angle, tolerance)) return 0;
    return pen;
  }

  const pen = inner - radius;
  if (pen <= 1e-8) return 0;
  if (ring === 0) return 0;
  const dest = ringBand(geom, n.ring);
  const destWidth = dest.outer - dest.inner;
  if (pen > destWidth + tolerance * destWidth) return 0;
  if (n.ring === 0) {
    if (!angleNear(grid, ring, wedge, angle, tolerance)) return 0;
    return pen;
  }
  if (!angleNear(grid, n.ring, n.wedge, angle, tolerance)) return 0;
  return pen;
}

function angleNear(grid, ring, wedge, angle, tolerance) {
  if (ring === 0) return true;
  const step = (Math.PI * 2) / grid.wedgesAtRing(ring);
  const slack = tolerance * step;
  const rel = normAngle(angle - wedge * step);
  return rel <= step + slack || rel >= Math.PI * 2 - slack;
}

function sphereGraphOf(sphereMazeOrModel) {
  if (!sphereMazeOrModel) return null;
  if (sphereMazeOrModel.graph?.nodes) return sphereMazeOrModel.graph;
  if (sphereMazeOrModel.maze?.graph?.nodes) return sphereMazeOrModel.maze.graph;
  if (sphereMazeOrModel.topology?.graph?.nodes) return sphereMazeOrModel.topology.graph;
  return null;
}

/**
 * Nearest sphere cell for a 3D point. Uses angular distance on the unit sphere.
 * Ties break to the lowest cell id.
 *
 * @param {{ x: number, y: number, z: number }} point3D
 * @param {object} sphereMazeOrModel - Sphere maze, graph, or play model
 * @returns {number|null} Cell id
 */
export function locateSphere(point3D, sphereMazeOrModel) {
  const graph = sphereGraphOf(sphereMazeOrModel);
  if (!graph || !point3D) return null;
  const point = normalize3({
    x: Number(point3D.x) || 0,
    y: Number(point3D.y) || 0,
    z: Number(point3D.z) || 0,
  });

  let bestId = null;
  let bestAng = Infinity;
  for (const node of graph.nodes) {
    const ang = angularDistance(point, node);
    if (ang < bestAng - 1e-15 || (Math.abs(ang - bestAng) <= 1e-15 && (bestId == null || node.id < bestId))) {
      bestAng = ang;
      bestId = node.id;
    }
  }
  return bestId;
}
