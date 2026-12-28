import { it, expect } from 'vitest';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { buildPassages, inspectPassages, passageId } from '../src/maze/passages.js';
import { validateMaze } from '../src/maze/solver.js';
import { getSolver } from '../src/maze/solver-algorithms.js';
import {
  applySphereCell, clearPath, createPlayState, currentHintKeys, setTolerance, tapSphereCell, traceSphereArc,
} from '../src/play/session.js';

const generate = (seed, frequency = 3) => generateSphereMaze({ seed, frequency, expedition: true });

it.each([3, 4, 5, 6])('adds one meaningful route to Finish at frequency %s', frequency => {
  const maze = generate(128, frequency);
  const { shortcut: [a, b], originalDistance } = maze.expedition;
  const board = buildPassages(maze);
  expect(inspectPassages(board).connected).toBe(true);
  expect(board.passages.size).toBe(board.states.size);
  expect(board.passages.has(passageId(a, b))).toBe(true);
  expect(validateMaze(maze)).toBe(false);
  const short = createPlayState(maze, {}, 0).topology.solution.length - 1;
  expect(short).toBeGreaterThanOrEqual(originalDistance * 2 / 3);
  expect(short).toBeLessThanOrEqual(originalDistance - 2);
  const longer = getSolver('bfs')({
    ...board,
    getNeighbors: key => board.getNeighbors(key).filter(n => passageId(n, key) !== passageId(a, b)),
  });
  expect(longer.path.length - 1).toBe(originalDistance);
  const standard = buildPassages(generateSphereMaze({ seed: 128, frequency }));
  board.passages.delete(passageId(a, b));
  expect(board.passages).toEqual(standard.passages);
  expect(() => createPlayState({ ...maze, expedition: null }, {}, 0)).toThrow();
});

function toKey(state, target) {
  const board = state.topology;
  const start = state.trace.stack.at(-1) ?? board.start;
  return getSolver('bfs')({ ...board, getStart: () => start, getFinish: () => target }).path;
}

it('keeps discovery on backtrack, blocks early wins and guides the player back from Finish', () => {
  const maze = generate(42);
  let state = createPlayState(maze, {}, 0.3);
  const { start, solution, finish } = state.topology;
  expect(applySphereCell(state, finish)).toBe(state);
  for (const key of [start, solution[1], start]) state = applySphereCell(state, key);
  expect(state.exploration.visited.size).toBe(2);
  expect(state.exploration.passages.size).toBe(1);
  expect(state.trace.stack).toEqual([start]);
  for (const key of solution) state = applySphereCell(state, key);
  expect(state.trace.stack.at(-1)).toBe(finish);
  expect(state.trace.solved).toBe(false);
  expect(state.exploration.found.size).toBe(2);
  for (let i = 0; i < 3 * state.topology.states.size && !state.trace.solved; i++) {
    const [here, step] = currentHintKeys(state);
    expect(here).toBe(state.trace.stack.at(-1));
    expect(step).toBeDefined();
    state = tapSphereCell(state, step);
  }
  expect(state.exploration.spent).toBe(false);
  expect(state.exploration.found.size).toBe(3);
  expect(state.trace.solved).toBe(true);
  const reset = clearPath(state);
  expect(reset.exploration.visited.size).toBe(0);
  expect(reset.exploration.found.size).toBe(0);
  expect(reset.maze).toBe(maze);
});

it('treats tap and drag into a trap equally, with no forged shortcut or repeated effect', () => {
  const maze = generate(7);
  const { trap, beacons } = maze.expedition;
  let state = createPlayState(maze, {}, 0.3);
  for (const key of toKey(state, beacons[0])) state = applySphereCell(state, key);
  for (const key of toKey(state, trap).slice(1, -1)) state = applySphereCell(state, key);
  const { checkpoint } = state.exploration;
  const from = state.trace.stack.at(-1);
  const { center } = state.topology;
  const tapped = tapSphereCell(state, trap);
  const dragged = traceSphereArc(state, center(from), center(trap));
  expect(tapped.exploration).toEqual(dragged.exploration);
  expect(tapped.trace.stack).toEqual([checkpoint]);
  expect(dragged.trace.stack).toEqual([checkpoint]);
  expect(tapped.exploration.spent).toBe(true);
  expect(tapped.exploration.found).toBe(state.exploration.found);
  expect(tapped.exploration.passages.size).toBe(state.exploration.passages.size + 1);
  expect(setTolerance(tapped, 0.6).exploration).toBe(tapped.exploration);
  state = tapped;
  for (const key of toKey(state, trap)) state = applySphereCell(state, key);
  expect(state.trace.stack.at(-1)).toBe(trap);
  expect(clearPath(state).exploration.spent).toBe(false);
});

it('stops tap-ahead at a new checkpoint', () => {
  let state = createPlayState(generate(9), {}, 0.3);
  const path = state.topology.solution;
  const i = path.indexOf(state.maze.expedition.beacons[0]);
  for (const key of path.slice(0, i)) state = applySphereCell(state, key);
  expect(state.topology.getNeighbors(path[i])).toHaveLength(2);
  expect(tapSphereCell(state, path[i + 1]).trace.stack.at(-1)).toBe(path[i]);
});
