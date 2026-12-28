import { it, expect } from 'vitest';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { buildPassages, inspectPassages, passageId } from '../src/maze/passages.js';
import { validateMaze } from '../src/maze/solver.js';
import { getSolver } from '../src/maze/solver-algorithms.js';
import { createPlayState } from '../src/play/session.js';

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
