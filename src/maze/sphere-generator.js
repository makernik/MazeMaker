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
  dot3,
  edgeKey,
  frequencyForAgeRange,
  normalize3,
  scale3,
  slerp3,
  tangentBasis,
} from './sphere-graph.js';

const WALL_STYLES = new Set(['jagged', 'curved']);
const GEOMETRY_SEED_XOR = 0x9e3779b9;
const JAGGED_JITTER_FRACTION = 0.12;
const MIN_CENTER_CLEARANCE_FRACTION = 0.42;
const GREAT_CIRCLE_STEP = 0.035;
const TREE_CANDIDATES = 5;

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

  const startId = graph.chooseStartFacingCamera();
  const { finishId, difficulty } = selectTree(graph, startId, seed, ageRange);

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
    difficulty,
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

// Sample only the levels that share a density with an existing baseline.
// Every candidate uses the same graph. Only the winning walls need geometry.
function selectTree(graph, startId, seed, ageRange) {
  const easier = ageRange === '3';
  const compare = easier || ageRange === '12-14' || ageRange === '18+';
  const closed = graph.walls;
  let best;
  for (let i = 0; i < (compare ? TREE_CANDIDATES : 1); i++) {
    graph.walls = new Set(closed);
    carveDFS(graph, createRng(seed ^ Math.imul(i, 0x85ebca6b)));
    const candidate = measureTree(graph, startId);
    if (!best || (easier ? candidate.difficulty.score < best.difficulty.score
                         : candidate.difficulty.score > best.difficulty.score)) {
      best = { ...candidate, walls: graph.walls };
    }
  }
  graph.walls = best.walls;
  return best;
}

function measureTree(graph, startId) {
  const dist = new Map([[startId, 0]]);
  const parent = [];
  const queue = [startId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const nid of graph.getNeighbors(id)) {
      if (graph.hasWall(id, nid) || dist.has(nid)) continue;
      parent[nid] = id;
      dist.set(nid, dist.get(id) + 1);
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
  // Heights in the rooted tree give each wrong turn's deepest dead end.
  const height = new Array(queue.length).fill(0);
  for (let i = queue.length - 1; i > 0; i--) {
    const child = queue[i];
    const id = parent[child];
    height[id] = Math.max(height[id], height[child] + 1);
  }
  const detours = [];
  for (let child = bestId; child !== startId; child = parent[child]) {
    const id = parent[child];
    for (const other of graph.getNeighbors(id)) {
      if (other !== child && parent[other] === id) detours.push(1 + height[other]);
    }
  }
  // Give each choice a base cost and diminishing returns for extra depth.
  // Weight the worst detour separately so a short Intro route with one
  // unusually punishing wrong turn doesn't automatically win.
  const score = detours.reduce((total, depth) => total + 2 + Math.sqrt(depth), bestDist)
    + 1.6 * Math.max(0, ...detours);
  return { finishId: bestId, difficulty: { length: bestDist, detours, score } };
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

// A wall runs from one edge midpoint to the next through a two-wall
// corner. Split that quadratic at its center so each closed passage still
// owns one polyline. Forks and loose ends stay at the original vertex.
function curvedWallGeometry(vertices, edges) {
  const incident = vertices.map(() => []);
  const midpoints = edges.map(({ dualA, dualB }) => {
    const mid = slerp3(vertices[dualA], vertices[dualB], 0.5);
    incident[dualA].push(mid);
    incident[dualB].push(mid);
    return mid;
  });

  const joints = vertices.slice();
  function halfWall(id, mid) {
    const corner = vertices[id];
    const ends = incident[id];
    if (ends.length !== 2) return subdivideGreatCircle(corner, mid);

    const other = ends[0] === mid ? ends[1] : ends[0];
    const steps = Math.max(5, Math.ceil(angularDistance(corner, mid) / GREAT_CIRCLE_STEP));
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const t = 0.5 + 0.5 * i / steps;
      const u = 1 - t;
      points.push(normalize3(add3(
        add3(scale3(other, u * u), scale3(mid, t * t)),
        scale3(corner, 2 * u * t),
      )));
    }
    joints[id] = points[0];
    return points;
  }

  const polylines = edges.map(({ cellA, cellB, dualA, dualB }, index) => {
    const mid = midpoints[index];
    const points = halfWall(dualA, mid);
    points.pop(); // Include the common midpoint just once.
    points.push(...halfWall(dualB, mid).reverse());
    return { cellA, cellB, points };
  });
  return { polylines, dualVertices: joints };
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
  if (wallStyle === 'curved') {
    const curves = curvedWallGeometry(jittered, wallEdges);
    // Keep joins shared even on a clearance fallback.
    if (curves.polylines.every(line => polylineHonorsClearance(line.points, graph, minClearance))) {
      return { ...curves, cellRadius, minClearance };
    }
    return { ...curvedWallGeometry(graph.dualVertices, wallEdges), cellRadius, minClearance };
  }

  const polylines = [];
  for (const edge of wallEdges) {
    let points = subdivideGreatCircle(jittered[edge.dualA], jittered[edge.dualB]);
    if (!polylineHonorsClearance(points, graph, minClearance)) {
      points = subdivideGreatCircle(graph.dualVertices[edge.dualA], graph.dualVertices[edge.dualB]);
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
