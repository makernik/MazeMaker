/**
 * Sphere play model, cell tracing, tap-ahead, and preference wiring.
 */

import { PerspectiveCamera, Triangle, Vector3 } from 'three';
import { INK, passageStrips, sphereInkGeometry } from '../src/play/sphere-ink.js';
import { createSphereCamera } from '../src/play/sphere-camera.js';
import { describe, it, expect } from 'vitest';
import { generateSphereMaze, restyleSphereMaze, sphereEdgeKey } from '../src/maze/sphere-generator.js';
import { createPlayState, applySphereCell, tapSphereCell, traceSpherePoint, clearPath } from '../src/play/session.js';
import {
  isInSphereRim,
  isNearTraceTip,
  sampleSphereArc,
  shouldDrawPointer,
  unbranchedAdvance,
} from '../src/play/sphere-controls.js';
import { playConfigKey } from '../src/play/config.js';
import {
  loadPlayPreferences,
  savePlayPreferences,
  PLAY_PREFERENCE_KEY,
} from '../src/settings/preferences.js';

function playSphere(seed = 42, wallStyle = 'jagged') {
  const maze = generateSphereMaze({ ageRange: '4-5', seed, wallStyle });
  return createPlayState(maze, {}, 0.42);
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    data,
  };
}

describe('sphere play model', () => {
  it('builds a solvable sphere topology with string cell keys', () => {
    const state = playSphere();
    expect(state.maze.layout).toBe('sphere');
    expect(state.topology.solution[0]).toBe(String(state.maze.startId));
    expect(state.topology.solution.at(-1)).toBe(String(state.maze.finishId));
    const start = state.topology.center(state.topology.solution[0]);
    expect(start.z).toBeGreaterThan(0.5);
    expect(state.topology.neighbors.get(state.topology.solution[0]).length).toBeGreaterThan(0);
  });

  it('solves by walking solution cell centers', () => {
    let state = playSphere(7, 'curved');
    for (const key of state.topology.solution) {
      state = applySphereCell(state, key);
    }
    expect(state.trace.solved).toBe(true);
    expect(state.trace.stack).toEqual(state.topology.solution);
  });

  it('starts only on the Start cell and ignores a blocked neighbor', () => {
    let state = playSphere(11);
    const start = state.topology.solution[0];
    const blocked = state.maze.graph.getNeighbors(Number(start)).find((nid) => (
      state.maze.graph.hasWall(Number(start), nid)
    ));
    state = applySphereCell(state, blocked);
    expect(state.trace.started).toBe(false);
    state = applySphereCell(state, start);
    expect(state.trace.started).toBe(true);
    if (blocked != null) {
      const next = applySphereCell(state, blocked);
      expect(next.trace.stack).toEqual([start]);
    }
  });

  it('locates a 3D hit and traces from Start', () => {
    let state = playSphere(3);
    const start = state.topology.center(String(state.maze.startId));
    state = traceSpherePoint(state, start);
    expect(state.trace.started).toBe(true);
    expect(state.trace.stack[0]).toBe(String(state.maze.startId));
  });

  it('tap-ahead walks an unbranched corridor and stops at a branch', () => {
    let state = playSphere(19);
    const solution = state.topology.solution;
    state = applySphereCell(state, solution[0]);
    let target = solution[0];
    for (let i = 1; i < solution.length; i++) {
      const open = state.topology.neighbors.get(solution[i - 1]) || [];
      if (open.length !== 1 && i > 1) break;
      target = solution[i];
      const nextOpen = state.topology.neighbors.get(target) || [];
      if (nextOpen.length !== 2 && target !== solution[0]) break;
    }
    if (target !== solution[0]) {
      state = tapSphereCell(state, target);
      expect(state.trace.stack.at(-1)).toBe(target);
    }
  });

  it('clearPath keeps the sphere maze and drops the trace', () => {
    let state = playSphere(5);
    state = applySphereCell(state, state.maze.startId);
    const seed = state.maze.seed;
    state = clearPath(state);
    expect(state.trace.started).toBe(false);
    expect(state.maze.seed).toBe(seed);
  });
});

describe('sphere controls helpers', () => {
  const neighbors = new Map([
    ['0', ['1']],
    ['1', ['0', '2']],
    ['2', ['1', '3', '7']],
    ['3', ['2', '4']],
    ['4', ['3']],
    ['7', ['2']],
  ]);

  it('advances along an unbranched corridor and refuses a jump across a branch', () => {
    expect(unbranchedAdvance(neighbors, ['0'], '2')).toEqual(['1', '2']);
    expect(unbranchedAdvance(neighbors, ['0', '1', '2'], '4')).toEqual([]);
    expect(unbranchedAdvance(neighbors, ['0', '1', '2'], '1')).toEqual(['1']);
    expect(unbranchedAdvance(neighbors, ['0', '1'], '7')).toEqual([]);
  });

  it('grabs within 40px of the tip and follows the outer third on release', () => {
    expect(isNearTraceTip(10, 10, { x: 40, y: 10 })).toBe(true);
    expect(isNearTraceTip(10, 10, { x: 60, y: 10 })).toBe(false);
    expect(isInSphereRim(81, 50, { x: 50, y: 50 }, 50)).toBe(false);
    expect(isInSphereRim(85, 50, { x: 50, y: 50 }, 50)).toBe(true);
    expect(isInSphereRim(109, 50, { x: 50, y: 50 }, 50)).toBe(true);
    expect(isInSphereRim(95, 50, { x: 50, y: 50 }, 50)).toBe(true);
    expect(isInSphereRim(50, 50, { x: 50, y: 50 }, 50)).toBe(false);
  });

  it('draws from the tip in auto mode and never draws in spin mode', () => {
    expect(shouldDrawPointer({ mode: 'auto', nearTip: true, onSphere: true })).toBe(true);
    expect(shouldDrawPointer({ mode: 'auto', nearTip: false, onSphere: true })).toBe(false);
    expect(shouldDrawPointer({ mode: 'draw', nearTip: false, onSphere: true })).toBe(true);
    expect(shouldDrawPointer({ mode: 'spin', nearTip: true, onSphere: true })).toBe(false);
  });

  it('samples a sphere arc between two hits', () => {
    const samples = sampleSphereArc({ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, 0.2);
    expect(samples.length).toBeGreaterThan(1);
    const last = samples.at(-1);
    expect(last.x).toBeCloseTo(1, 5);
    expect(last.z).toBeCloseTo(0, 5);
  });
});

describe('sphere preferences and config', () => {
  it('remembers sphere as a maze style', () => {
    const storage = memoryStorage();
    savePlayPreferences(storage, { ageRange: '6-8', mazeStyle: 'sphere' });
    expect(JSON.parse(storage.data[PLAY_PREFERENCE_KEY])).toEqual({
      ageRange: '6-8',
      mazeStyle: 'sphere',
    });
    expect(loadPlayPreferences(storage)).toEqual({ ageRange: '6-8', mazeStyle: 'sphere' });
  });

  it('includes wall style in the sphere play key', () => {
    expect(playConfigKey('4-5', 'sphere', 'curved')).toBe('4-5|sphere|curved');
    expect(playConfigKey('4-5', 'classic')).toBe('4-5|classic');
  });
});

it('restyles the same board without moving the endpoints or touching passages', () => {
  const maze = playSphere(11).maze;
  const curved = restyleSphereMaze(maze, 'curved');
  expect(curved.graph).toBe(maze.graph);
  expect(curved.startId).toBe(maze.startId);
  expect(curved.finishId).toBe(maze.finishId);
  expect(curved.polylines).toEqual(playSphere(11, 'curved').maze.polylines);
  expect(restyleSphereMaze(curved, 'jagged').polylines).toEqual(maze.polylines);
});

// A centerline check alone misses clipping at the sides, joins and caps.
// Measure the closest point of each indexed face in the actual GPU buffer.
function checkStroke(strips, style, below) {
  const geometry = sphereInkGeometry(strips, style);
  const triangle = new Triangle();
  const origin = new Vector3();
  const point = new Vector3();
  const ids = geometry.index.array;
  let nearest = Infinity;
  let facing = Infinity;
  expect(ids.length).toBeGreaterThan(0);
  for (let i = 0; i < ids.length; i += 3) {
    triangle.setFromAttributeAndIndices(geometry.attributes.position, ids[i], ids[i + 1], ids[i + 2]);
    nearest = Math.min(nearest, triangle.closestPointToPoint(origin, point).length());
    facing = Math.min(facing, triangle.getNormal(point).dot(triangle.a));
  }
  expect(nearest).toBeGreaterThan(below);
  expect(facing).toBeGreaterThan(0);
  geometry.dispose();
}

describe.each([3, 4, 5, 6])('Sphere surface at frequency %i', frequency => {
  const maze = generateSphereMaze({ frequency, seed: 11, expedition: true });
  const curved = restyleSphereMaze(maze, 'curved');
  const { graph } = maze;

  it('rounds two-wall joins while leaving tips and forks anchored', () => {
    const byCells = new Map(graph.dualEdges.map(edge => [sphereEdgeKey(edge.cellA, edge.cellB), edge]));
    const joins = curved.dualVertices.map(() => []);
    for (const { cellA, cellB, points } of curved.polylines) {
      const { a, b } = byCells.get(sphereEdgeKey(cellA, cellB));
      joins[a].push([points[0], points[1]]);
      joins[b].push([points.at(-1), points.at(-2)]);
    }

    let gap = 0;
    let worstTurn = 0;
    for (const [id, ends] of joins.entries()) {
      const joint = ends.length === 2 ? curved.dualVertices[id] : maze.dualVertices[id];
      for (const [p] of ends) gap = Math.max(gap, new Vector3().copy(p).distanceTo(joint));
      if (ends.length !== 2) continue;
      const [a, b] = ends.map(([p, q]) => new Vector3().subVectors(q, p));
      worstTurn = Math.max(worstTurn, Math.PI - a.angleTo(b));
    }
    expect(gap).toBeLessThan(1e-10);
    // Allow for the two straight samples on either side of the tangent.
    expect(worstTurn).toBeLessThan(15 * Math.PI / 180);
  });

  it('keeps every stroke outside its underlying layer and facing out', () => {
    const paths = graph.dualEdges.filter(({ cellA, cellB }) => !graph.hasWall(cellA, cellB))
      .map(({ cellA, cellB }) => [graph.getNode(cellA), graph.getNode(cellB)]);
    for (const board of [maze, curved]) {
      checkStroke(board.polylines.map(line => line.points), INK.wall, 1);
    }
    checkStroke(paths, INK.history, 1);
    checkStroke(paths, INK.trace, INK.history.radius);
    checkStroke(paths, INK.solved, INK.history.radius);
    checkStroke(paths.flatMap(pair => passageStrips(pair, true)), INK.hint, INK.trace.radius);
  });
});

describe('Sphere camera in screen coordinates', () => {
  const size = 360;

  function createView() {
    const camera = new PerspectiveCamera(42, 1, 0.1, 20);
    const nav = createSphereCamera(camera, () => {});
    nav.reset(new Vector3(0, 0, 3.1));
    return { camera, nav };
  }

  it.each([-1, 1])('keeps drags aligned through a full vertical revolution (%s)', sign => {
    const { camera, nav } = createView();
    const pixels = 2.1 * Math.tan(21 * Math.PI / 180);
    for (let turn = 0; turn < 24; turn++) {
      nav.spin(0, sign * Math.PI * size / (24 * pixels), size);
      for (const [dx, dy] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) {
        const point = camera.position.clone().normalize();
        nav.spin(dx, dy, size);
        point.project(camera);
        expect(point.x * size / 2).toBeCloseTo(dx, 0);
        expect(-point.y * size / 2).toBeCloseTo(dy, 0);
        nav.spin(-dx, -dy, size);
      }
    }
    expect(camera.position.z).toBeCloseTo(3.1, 8);
  });

  it('keeps heading over the pole, holds zoom and cancels a pending follow on new input', () => {
    const { camera, nav } = createView();
    nav.zoom(2);
    const distance = camera.position.length();
    nav.center(new Vector3(0, 1, 0));
    const up = camera.up.clone();
    nav.center(new Vector3(0, 1, -0.12));
    expect(camera.up.dot(up)).toBeGreaterThan(0.99);
    expect(camera.position.length()).toBeCloseTo(distance);
    nav.center(new Vector3(1, 0, 0), true);
    nav.stop();
    const stable = camera.position.clone();
    nav.advance(performance.now() + 500);
    expect(camera.position).toEqual(stable);
    nav.center(new Vector3(1, 0, 0), true);
    nav.advance(performance.now() + 500);
    expect(camera.position.x).toBeCloseTo(distance);
    nav.zoom(1000);
    expect(camera.position.length()).toBeCloseTo(1.62);
    nav.zoom(0.001);
    expect(camera.position.length()).toBeCloseTo(4.4);
  });
});
