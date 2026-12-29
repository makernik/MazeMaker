/**
 * Squares adapter and solver: outer path, isPerfectMaze.
 */

import { describe, it, expect } from 'vitest';
import { generateSquaresMaze } from '../src/maze/rooms-generator.js';
import { solveMaze, isPerfectMaze } from '../src/maze/solver.js';
import { buildPassages } from '../src/maze/passages.js';

describe('squares adapter / solver', () => {
  it('solveMaze finds outer path', () => {
    const maze = generateSquaresMaze({ ageRange: '4-5', seed: 100 });
    const solution = solveMaze(maze);
    expect(solution).not.toBeNull();
    expect(solution.solved).toBe(true);
    expect(Array.isArray(solution.path)).toBe(true);
    expect(solution.path.length).toBeGreaterThanOrEqual(2);
    expect(solution.path[0]).toEqual(maze.start);
    expect(solution.path[solution.path.length - 1]).toEqual(maze.finish);
  });

  it.each([
    ['3', 5], ['4-5', 53], ['4-5', -1737050281], ['6-8', 101],
    ['15-17', 2001131268], ['18+', 67], ['18+', -709807431],
  ])('certifies the expanded tree at %s seed %i', (ageRange, seed) => {
    const maze = generateSquaresMaze({ ageRange, seed });
    const rooms = [...maze.roomsGrid.roomCells.values()];
    const expected = rooms.reduce((n, r) => n + r.subGrid.rows ** 2 - r.outerSize ** 2, maze.rows * maze.cols);
    expect(isPerfectMaze(maze)).toMatchObject({
      totalCells: expected, reachableCells: expected, passageCount: expected - 1, isPerfect: true,
    });
    const graph = buildPassages(maze);
    for (const room of rooms) {
      expect(new Set(room.openings).size).toBe(2);
      for (let i = 0; i < 2; i++) {
        const door = room.openingCells[i];
        const sub = i ? room.subFinish : room.subStart;
        expect(graph.neighbors.get(`o:${door.row},${door.col}`)).toContain(
          `s:${room.outerRow},${room.outerCol}:${sub.row},${sub.col}`
        );
      }
    }
  });
});
