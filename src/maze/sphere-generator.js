/**
 * Sphere maze generator: geodesic dual graph + seeded spanning tree.
 * Wall polylines stay on the unit sphere for Jagged and Curved styles.
 */

import { createRng, generateSeed } from '../utils/rng.js';
import { addExpeditionRoute } from './expedition.js';
import { getDifficultyPreset } from '../utils/constants.js';
import {
  add3,
  angularDistance,
  buildSphereGraph,
  cross3,
  dot3,
  edgeKey,
  frequencyForAgeRange,
  normalize3,
  scale3,
  slerp3,
  sub3,
  tangentBasis,
} from './sphere-graph.js';

const WALL_STYLES = new Set(['jagged', 'curved']);
const GEOMETRY_SEED_XOR = 0x9e3779b9;
const JAGGED_JITTER_FRACTION = 0.12;
const CURVE_AMP_FRACTION = 0.16;
const MIN_CENTER_CLEARANCE_FRACTION = 0.42;
const GREAT_CIRCLE_STEP = 0.035;

/**
 * Generate a play-only sphere maze.
 *
 * @param {object} config
 * @param {string} [config.ageRange]
 * @param {number} [config.seed]
 * @param {string} [config.wallStyle] - 'jagged' | 'curved'
 * @param {boolean} [config.expedition] - opt in to alternate paths and discovery
 * @param {number} [config.frequency] - optional override of the age-range frequency
 * @returns {object} Sphere maze object
 */
export function generateSphereMaze(config = {}) {
  const {
    ageRange = '4-5',
    seed = generateSeed(),
    wallStyle = 'jagged',
    frequency,
  } = config;
  const style = WALL_STYLES.has(wallStyle) ? wallStyle : 'jagged';
  const freq = frequency ?? frequencyForAgeRange(ageRange);
  const preset = getDifficultyPreset(ageRange);
  const graph = buildSphereGraph(freq);

  const carveRng = createRng(seed);
  carveDFS(graph, carveRng);

  const startId = graph.chooseStartFacingCamera();
  const finishId = chooseFarthestFinish(graph, startId);

  const expedition = config.expedition ? addExpeditionRoute(graph, startId, finishId, seed) : null;
  const geometry = wallGeometry(graph, seed, style);

  const cells = graph.nodes.map((node) => ({
    id: node.id,
    x: node.x,
    y: node.y,
    z: node.z,
    neighbors: node.neighbors.slice(),
    polygon: node.polygon.map((p) => ({ x: p.x, y: p.y, z: p.z })),
  }));

  return {
    layout: 'sphere',
    ...(expedition && { expedition }),
    wallStyle: style,
    graph,
    nodes: graph.nodes,
    walls: graph.walls,
    polylines: geometry.polylines,
    startId,
    finishId,
    cells,
    dualPolygons: cells.map((cell) => cell.polygon),
    dualVertices: geometry.dualVertices,
    cellRadius: geometry.cellRadius,
    minClearance: geometry.minClearance,
    frequency: graph.frequency,
    preset,
    seed,
    ageRange,
    algorithm: 'recursive-backtracker',
  };
}

function wallGeometry(graph, seed, style) {
  return buildWallGeometry(graph, createRng((seed ^ GEOMETRY_SEED_XOR) >>> 0), style);
}

// Geometry has its own seed stream. Never reroll, re-carve or reset play.
export function restyleSphereMaze(maze, style) {
  if (style === maze.wallStyle || !WALL_STYLES.has(style)) return maze;
  return { ...maze, wallStyle: style, ...wallGeometry(maze.graph, maze.seed, style) };
}

function carveDFS(graph, rng) {
  const visited = new Set();
  const stack = [];
  const startId = graph.nodes[rng.randomInt(0, graph.nodes.length - 1)].id;
  visited.add(startId);
  stack.push(startId);

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const neighbors = graph.getNeighbors(current).filter((nid) => !visited.has(nid));
    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }
    rng.shuffle(neighbors);
    const next = neighbors[0];
    graph.removeWall(current, next);
    visited.add(next);
    stack.push(next);
  }
  return visited;
}

function chooseFarthestFinish(graph, startId) {
  const dist = new Map([[startId, 0]]);
  const queue = [startId];
  while (queue.length > 0) {
    const id = queue.shift();
    const d = dist.get(id);
    for (const nid of graph.getNeighbors(id)) {
      if (graph.hasWall(id, nid) || dist.has(nid)) continue;
      dist.set(nid, d + 1);
      queue.push(nid);
    }
  }

  const start = graph.getNode(startId);
  let bestId = startId;
  let bestDist = -1;
  let bestAng = -1;
  for (const node of graph.nodes) {
    const d = dist.get(node.id) ?? -1;
    const ang = angularDistance(start, node);
    if (
      d > bestDist
      || (d === bestDist && ang > bestAng + 1e-15)
      || (d === bestDist && Math.abs(ang - bestAng) <= 1e-15 && node.id < bestId)
    ) {
      bestDist = d;
      bestAng = ang;
      bestId = node.id;
    }
  }
  return bestId;
}

function medianCellRadius(graph) {
  const radii = graph.nodes.map((node) => {
    let minR = Infinity;
    const poly = node.polygon;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      minR = Math.min(minR, angularDistance(node, a), pointToArcDistance(node, a, b));
    }
    return minR;
  }).sort((a, b) => a - b);
  return radii[Math.floor(radii.length / 2)] || 0.2;
}

function pointToArcDistance(point, a, b) {
  const samples = 6;
  let best = Infinity;
  for (let i = 0; i <= samples; i++) {
    best = Math.min(best, angularDistance(point, slerp3(a, b, i / samples)));
  }
  return best;
}

function minIncidentDualEdge(graph, dualIndex) {
  let minLen = Infinity;
  for (const edge of graph.dualEdges) {
    if (edge.a !== dualIndex && edge.b !== dualIndex) continue;
    const a = graph.dualVertices[edge.a];
    const b = graph.dualVertices[edge.b];
    minLen = Math.min(minLen, angularDistance(a, b));
  }
  return Number.isFinite(minLen) ? minLen : 0.2;
}

function jitterDualVertices(graph, rng) {
  return graph.dualVertices.map((vertex) => {
    const { t1, t2 } = tangentBasis(vertex);
    const maxJitter = minIncidentDualEdge(graph, vertex.id) * JAGGED_JITTER_FRACTION;
    const angle = rng.random() * Math.PI * 2;
    const mag = rng.random() * maxJitter;
    const offset = add3(scale3(t1, Math.cos(angle) * mag), scale3(t2, Math.sin(angle) * mag));
    return normalize3(add3(vertex, offset));
  });
}

function subdivideGreatCircle(a, b) {
  const omega = angularDistance(a, b);
  const steps = Math.max(4, Math.ceil(omega / GREAT_CIRCLE_STEP));
  const points = [];
  for (let i = 0; i <= steps; i++) {
    points.push(slerp3(a, b, i / steps));
  }
  return points;
}

function quadraticSphereCurve(a, b, amp, sign) {
  const mid = slerp3(a, b, 0.5);
  const along = normalize3(sub3(b, a));
  const { t1 } = tangentBasis(mid);
  let perp = cross3(mid, along);
  if (dot3(perp, perp) < 1e-16) perp = t1;
  perp = normalize3(perp);
  const control = normalize3(add3(mid, scale3(perp, Math.tan(amp) * sign)));
  const omega = angularDistance(a, b);
  const steps = Math.max(6, Math.ceil(omega / GREAT_CIRCLE_STEP));
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const p = {
      x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
      z: u * u * a.z + 2 * u * t * control.z + t * t * b.z,
    };
    points.push(normalize3(p));
  }
  return points;
}

function remainingWallEdges(graph) {
  const dualByCells = new Map();
  for (const edge of graph.dualEdges) {
    dualByCells.set(edgeKey(edge.cellA, edge.cellB), edge);
  }
  const edges = [];
  for (const node of graph.nodes) {
    for (const nid of node.neighbors) {
      if (nid < node.id) continue;
      if (!graph.hasWall(node.id, nid)) continue;
      const dual = dualByCells.get(edgeKey(node.id, nid));
      if (!dual) continue;
      edges.push({ cellA: node.id, cellB: nid, dualA: dual.a, dualB: dual.b });
    }
  }
  edges.sort((a, b) => a.cellA - b.cellA || a.cellB - b.cellB);
  return edges;
}

function buildWallGeometry(graph, rng, wallStyle) {
  const cellRadius = medianCellRadius(graph);
  const minClearance = cellRadius * MIN_CENTER_CLEARANCE_FRACTION;
  const jittered = jitterDualVertices(graph, rng);
  const wallEdges = remainingWallEdges(graph);
  const polylines = [];

  for (const edge of wallEdges) {
    const a = jittered[edge.dualA];
    const b = jittered[edge.dualB];
    let points;
    if (wallStyle === 'curved') {
      const edgeLen = angularDistance(a, b);
      const amp = edgeLen * CURVE_AMP_FRACTION * (0.55 + rng.random() * 0.45);
      const sign = rng.random() < 0.5 ? -1 : 1;
      points = quadraticSphereCurve(a, b, amp, sign);
      if (!polylineHonorsClearance(points, graph, minClearance)) {
        points = quadraticSphereCurve(a, b, amp * 0.35, sign);
      }
      if (!polylineHonorsClearance(points, graph, minClearance)) {
        points = subdivideGreatCircle(a, b);
      }
    } else {
      points = subdivideGreatCircle(a, b);
      if (!polylineHonorsClearance(points, graph, minClearance)) {
        const ua = graph.dualVertices[edge.dualA];
        const ub = graph.dualVertices[edge.dualB];
        points = subdivideGreatCircle(ua, ub);
      }
    }
    polylines.push({
      cellA: edge.cellA,
      cellB: edge.cellB,
      points,
    });
  }

  return {
    polylines,
    dualVertices: jittered,
    cellRadius,
    minClearance,
  };
}

function polylineHonorsClearance(points, graph, minClearance) {
  for (const point of points) {
    if (nearestCenterDistance(point, graph) < minClearance) return false;
  }
  return true;
}

function nearestCenterDistance(point, graph) {
  // Unit vectors. The largest dot product is the closest center.
  let best = -1;
  for (const node of graph.nodes) best = Math.max(best, dot3(point, node));
  return Math.acos(Math.min(1, best));
}

/**
 * Minimum angular distance from remaining wall samples to any cell center.
 * @param {object} maze
 * @returns {number}
 */
export function minWallCenterClearance(maze) {
  const graph = maze.graph;
  let best = Infinity;
  for (const line of maze.polylines) {
    for (const point of line.points) {
      best = Math.min(best, nearestCenterDistance(point, graph));
    }
  }
  return best;
}

/**
 * Minimum angular distance from open-corridor centerlines to remaining walls.
 * @param {object} maze
 * @returns {number}
 */
export function minCorridorClearance(maze) {
  const graph = maze.graph;
  let best = -1;
  for (const node of graph.nodes) {
    for (const nid of node.neighbors) {
      if (nid < node.id || graph.hasWall(node.id, nid)) continue;
      const other = graph.getNode(nid);
      const samples = 8;
      for (let i = 1; i < samples; i++) {
        const p = slerp3(node, other, i / samples);
        for (const line of maze.polylines) {
          if (
            (line.cellA === node.id && line.cellB === nid)
            || (line.cellA === nid && line.cellB === node.id)
          ) {
            continue;
          }
          for (const q of line.points) {
            best = Math.max(best, dot3(p, q));
          }
        }
      }
    }
  }
  return Math.acos(Math.min(1, best));
}

export function sphereEdgeKey(a, b) {
  return edgeKey(a, b);
}
