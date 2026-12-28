/**
 * Sphere maze: geodesic graph, deterministic generator, solver, clearance, locator.
 */

import { describe, it, expect } from 'vitest';
import {
  angularDistance,
  buildSphereGraph,
  cellCountForFrequency,
  frequencyForAgeRange,
  SPHERE_FREQUENCY_BY_AGE,
} from '../src/maze/sphere-graph.js';
import {
  generateSphereMaze,
  minCorridorClearance,
  minWallCenterClearance,
} from '../src/maze/sphere-generator.js';
import { isPerfectMaze, solveMaze, validateMaze } from '../src/maze/solver.js';
import { locateSphere } from '../src/play/locate.js';
import { DIFFICULTY_PRESETS } from '../src/utils/constants.js';

const AGE_RANGES = Object.keys(DIFFICULTY_PRESETS);

function snapshotMaze(maze) {
  return {
    startId: maze.startId,
    finishId: maze.finishId,
    walls: Array.from(maze.walls).sort(),
    nodes: maze.nodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      z: n.z,
      neighbors: n.neighbors.slice(),
    })),
    polylines: maze.polylines.map((line) => ({
      cellA: line.cellA,
      cellB: line.cellB,
      points: line.points.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    })),
  };
}

function reachableCount(graph, startId) {
  const visited = new Set([startId]);
  const stack = [startId];
  while (stack.length > 0) {
    const id = stack.pop();
    for (const nid of graph.getNeighbors(id)) {
      if (graph.hasWall(id, nid) || visited.has(nid)) continue;
      visited.add(nid);
      stack.push(nid);
    }
  }
  return visited.size;
}

function openEdgeCount(graph) {
  let open = 0;
  for (const node of graph.nodes) {
    for (const nid of node.neighbors) {
      if (nid > node.id && !graph.hasWall(node.id, nid)) open += 1;
    }
  }
  return open;
}

function perturb(node, scale) {
  return {
    x: node.x + scale * 0.17,
    y: node.y - scale * 0.11,
    z: node.z + scale * 0.07,
  };
}

describe('Sphere graph', () => {
  it('builds 10n²+2 cells with 12 pentagons and hexagons otherwise', () => {
    for (const n of [1, 3, 4, 5, 6]) {
      const graph = buildSphereGraph(n);
      expect(graph.nodes.length).toBe(cellCountForFrequency(n));
      const pentagons = graph.nodes.filter((node) => node.neighbors.length === 5);
      const hexagons = graph.nodes.filter((node) => node.neighbors.length === 6);
      expect(pentagons.length).toBe(12);
      expect(hexagons.length).toBe(graph.nodes.length - 12);
      expect(pentagons.length + hexagons.length).toBe(graph.nodes.length);
    }
  });

  it('satisfies Euler and dual invariants on the unit sphere', () => {
    const n = 4;
    const graph = buildSphereGraph(n);
    const faces = graph.nodes.length;
    const dualVerts = graph.dualVertices.length;
    const dualEdges = graph.dualEdges.length;
    expect(dualVerts - dualEdges + faces).toBe(2);
    expect(dualVerts).toBe(20 * n * n);
    expect(dualEdges).toBe(30 * n * n);

    for (const node of graph.nodes) {
      expect(Math.hypot(node.x, node.y, node.z)).toBeCloseTo(1, 10);
      expect(node.polygon.length).toBe(node.neighbors.length);
      for (const nid of node.neighbors) {
        expect(graph.getNode(nid).neighbors).toContain(node.id);
        expect(graph.hasWall(node.id, nid)).toBe(true);
      }
    }
    for (const vertex of graph.dualVertices) {
      expect(Math.hypot(vertex.x, vertex.y, vertex.z)).toBeCloseTo(1, 10);
    }
  });

  it('maps MazeMaker difficulty levels onto ~80–400 cells', () => {
    const counts = AGE_RANGES.map((age) => cellCountForFrequency(frequencyForAgeRange(age)));
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(80);
    expect(Math.max(...counts)).toBeLessThanOrEqual(400);
    expect(SPHERE_FREQUENCY_BY_AGE['3']).toBe(3);
    expect(cellCountForFrequency(3)).toBe(92);
    expect(cellCountForFrequency(6)).toBe(362);
  });

  it('getNode / getNeighbors / hasWall / removeWall match the organic graph contract', () => {
    const graph = buildSphereGraph(3);
    const id = graph.nodes[0].id;
    const nid = graph.getNeighbors(id)[0];
    expect(graph.getNode(id)).not.toBeNull();
    expect(graph.hasWall(id, nid)).toBe(true);
    graph.removeWall(id, nid);
    expect(graph.hasWall(id, nid)).toBe(false);
    expect(graph.getNode(99999)).toBeNull();
  });
});

describe('Sphere generator', () => {
  it('returns a self-contained sphere maze object', () => {
    const maze = generateSphereMaze({ ageRange: '4-5', seed: 42, wallStyle: 'jagged' });
    expect(maze.layout).toBe('sphere');
    expect(maze.wallStyle).toBe('jagged');
    expect(maze.graph.nodes.length).toBe(92);
    expect(maze.startId).toBe(maze.graph.chooseStartFacingCamera());
    expect(maze.graph.getNode(maze.finishId)).not.toBeNull();
    expect(maze.cells.length).toBe(maze.graph.nodes.length);
    expect(maze.dualPolygons.length).toBe(maze.graph.nodes.length);
    expect(maze.polylines.length).toBe(maze.walls.size);
    const start = maze.graph.getNode(maze.startId);
    for (const node of maze.graph.nodes) {
      expect(node.z).toBeLessThanOrEqual(start.z + 1e-12);
    }
  });

  it('is deterministic for the same seed, difficulty, and wallStyle', () => {
    for (const wallStyle of ['jagged', 'curved']) {
      const a = generateSphereMaze({ ageRange: '6-8', seed: 300, wallStyle });
      const b = generateSphereMaze({ ageRange: '6-8', seed: 300, wallStyle });
      expect(snapshotMaze(a)).toEqual(snapshotMaze(b));
      expect(solveMaze(a)).toEqual(solveMaze(b));
    }
  });

  it('changes carving when the seed changes', () => {
    const a = generateSphereMaze({ ageRange: '4-5', seed: 1, wallStyle: 'jagged' });
    const b = generateSphereMaze({ ageRange: '4-5', seed: 2, wallStyle: 'jagged' });
    expect(Array.from(a.walls).sort()).not.toEqual(Array.from(b.walls).sort());
  });

  it('carves a spanning tree with every cell reachable from Start', () => {
    const maze = generateSphereMaze({ ageRange: '9-11', seed: 77, wallStyle: 'jagged' });
    const cells = maze.graph.nodes.length;
    expect(reachableCount(maze.graph, maze.startId)).toBe(cells);
    expect(openEdgeCount(maze.graph)).toBe(cells - 1);
    expect(isPerfectMaze(maze).allCellsReachable).toBe(true);
  });

  it('places Finish at a farthest graph-distance cell from Start', () => {
    const maze = generateSphereMaze({ ageRange: '4-5', seed: 19, wallStyle: 'curved' });
    const dist = new Map([[maze.startId, 0]]);
    const queue = [maze.startId];
    while (queue.length > 0) {
      const id = queue.shift();
      for (const nid of maze.graph.getNeighbors(id)) {
        if (maze.graph.hasWall(id, nid) || dist.has(nid)) continue;
        dist.set(nid, dist.get(id) + 1);
        queue.push(nid);
      }
    }
    const finishDist = dist.get(maze.finishId);
    for (const node of maze.graph.nodes) {
      expect(dist.get(node.id)).toBeLessThanOrEqual(finishDist);
    }
  });
});

describe('Sphere solver', () => {
  it('solveMaze finds a continuous Start-to-Finish path that never crosses a wall', () => {
    for (const wallStyle of ['jagged', 'curved']) {
      const maze = generateSphereMaze({ ageRange: '6-8', seed: 200, wallStyle });
      expect(validateMaze(maze)).toBe(true);
      const solution = solveMaze(maze);
      expect(solution).not.toBeNull();
      expect(solution.solved).toBe(true);
      expect(solution.path[0]).toBe(maze.startId);
      expect(solution.path[solution.path.length - 1]).toBe(maze.finishId);
      for (let i = 1; i < solution.path.length; i++) {
        const a = solution.path[i - 1];
        const b = solution.path[i];
        expect(maze.graph.getNeighbors(a)).toContain(b);
        expect(maze.graph.hasWall(a, b)).toBe(false);
      }
    }
  });
});

describe('Sphere wall clearance', () => {
  it('keeps Jagged and Curved walls clear of cell centers across difficulties', () => {
    for (const ageRange of AGE_RANGES) {
      for (const wallStyle of ['jagged', 'curved']) {
        const maze = generateSphereMaze({ ageRange, seed: 11, wallStyle });
        const centerClear = minWallCenterClearance(maze);
        const corridorClear = minCorridorClearance(maze);
        expect(centerClear).toBeGreaterThanOrEqual(maze.minClearance - 1e-9);
        expect(corridorClear).toBeGreaterThan(maze.cellRadius * 0.18);
        for (const line of maze.polylines) {
          expect(line.points.length).toBeGreaterThanOrEqual(2);
          for (const point of line.points) {
            expect(Math.hypot(point.x, point.y, point.z)).toBeCloseTo(1, 8);
          }
        }
      }
    }
  });
});

describe('locateSphere', () => {
  it('hits exact cell centers, perturbed points, poles, and seam-like antipodes', () => {
    const maze = generateSphereMaze({ ageRange: '4-5', seed: 5, wallStyle: 'jagged' });
    for (const node of maze.graph.nodes) {
      expect(locateSphere(node, maze)).toBe(node.id);
      expect(locateSphere(perturb(node, 0.01), maze)).toBe(node.id);
    }

    const poles = [
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
    ];
    for (const pole of poles) {
      const id = locateSphere(pole, maze);
      expect(maze.graph.getNode(id)).not.toBeNull();
      const winner = maze.graph.getNode(id);
      const winAng = angularDistance(pole, winner);
      for (const node of maze.graph.nodes) {
        expect(angularDistance(pole, node) + 1e-12).toBeGreaterThanOrEqual(winAng);
      }
    }

    const start = maze.graph.getNode(maze.startId);
    const antipode = { x: -start.x, y: -start.y, z: -start.z };
    const antiId = locateSphere(antipode, maze);
    expect(maze.graph.getNode(antiId)).not.toBeNull();
    expect(locateSphere({ x: start.x * 4, y: start.y * 4, z: start.z * 4 }, maze)).toBe(start.id);
  });
});
