/**
 * Squares maze generator: determinism, room count, solvability, cellSize coercion.
 */

import { describe, it, expect } from 'vitest';
import { generateSquaresMaze } from '../src/maze/rooms-generator.js';
import { validateMaze } from '../src/maze/solver.js';
import { getDifficultyPreset, MIN_CELL_SIZE_SQUARES_PT, MIN_ROOM_SUB_CELL_PT, DIFFICULTY_PRESETS, roomInteriorLayout } from '../src/utils/constants.js';
import { DIRECTIONS } from '../src/maze/grid.js';

/** Border walls that are open on a room sub-maze, as "direction:index". */
function subMazeBorderOpenings(subGrid) {
  const n = subGrid.rows;
  const holes = [];
  for (let c = 0; c < n; c++) {
    if (!subGrid.getCell(0, c).hasWall(DIRECTIONS.TOP)) holes.push(`${DIRECTIONS.TOP}:${c}`);
    if (!subGrid.getCell(n - 1, c).hasWall(DIRECTIONS.BOTTOM)) holes.push(`${DIRECTIONS.BOTTOM}:${c}`);
  }
  for (let r = 0; r < n; r++) {
    if (!subGrid.getCell(r, 0).hasWall(DIRECTIONS.LEFT)) holes.push(`${DIRECTIONS.LEFT}:${r}`);
    if (!subGrid.getCell(r, n - 1).hasWall(DIRECTIONS.RIGHT)) holes.push(`${DIRECTIONS.RIGHT}:${r}`);
  }
  return holes.sort();
}

function intendedDoorKeys(room) {
  return room.openings.map((dir, i) => {
    const cell = i === 0 ? room.subStart : room.subFinish;
    const index = dir === DIRECTIONS.TOP || dir === DIRECTIONS.BOTTOM ? cell.col : cell.row;
    return `${dir}:${index}`;
  }).sort();
}

describe('generateSquaresMaze', () => {
  it('returns maze with layout squares and required shape', () => {
    const maze = generateSquaresMaze({ ageRange: '4-5', seed: 100 });
    expect(maze.layout).toBe('squares');
    expect(maze.outerGrid).toBeDefined();
    expect(maze.roomsGrid).toBeDefined();
    expect(maze.start).toEqual(maze.outerGrid.start);
    expect(maze.finish).toEqual(maze.outerGrid.finish);
    expect(maze.seed).toBe(100);
    expect(maze.rows).toBe(maze.outerGrid.rows);
    expect(maze.cols).toBe(maze.outerGrid.cols);
  });

  it('is deterministic for same seed and ageRange', () => {
    const a = generateSquaresMaze({ ageRange: '6-8', seed: 42 });
    const b = generateSquaresMaze({ ageRange: '6-8', seed: 42 });
    expect(a.outerGrid.rows).toBe(b.outerGrid.rows);
    expect(a.outerGrid.cols).toBe(b.outerGrid.cols);
    expect(a.roomsGrid.roomCells.size).toBe(b.roomsGrid.roomCells.size);
    for (const key of a.roomsGrid.roomCells.keys()) {
      expect(b.roomsGrid.roomCells.has(key)).toBe(true);
    }
  });

  it('produces different room placement for different seeds', () => {
    const a = generateSquaresMaze({ ageRange: '9-11', seed: 1 });
    const b = generateSquaresMaze({ ageRange: '9-11', seed: 2 });
    const keysA = [...a.roomsGrid.roomCells.keys()].sort();
    const keysB = [...b.roomsGrid.roomCells.keys()].sort();
    expect(keysA).not.toEqual(keysB);
  });

  it('each room has exactly two openings', () => {
    const maze = generateSquaresMaze({ ageRange: '4-5', seed: 200 });
    const preset = getDifficultyPreset('4-5');
    const isRoomsFirst = (preset.roomOuterSize ?? 1) > 1;
    for (const room of maze.roomsGrid.roomCells.values()) {
      expect(room.openingCells).toBeDefined();
      expect(room.openingCells.length).toBe(2);
      if (!isRoomsFirst) {
        expect(room.openings.length).toBe(2);
        expect(maze.roomsGrid.openPassageCount(room.outerRow, room.outerCol)).toBe(2);
      }
    }
  });

  it('interior paths are finer than the outer maze and stay printable', () => {
    for (const [ageRange, preset] of Object.entries(DIFFICULTY_PRESETS)) {
      const cell = Math.max(preset.cellSize, MIN_CELL_SIZE_SQUARES_PT);
      const layout = roomInteriorLayout(cell, preset.roomOuterSize, preset.roomDetail);
      expect(layout.detail).toBeGreaterThanOrEqual(2);
      expect(layout.subCellSize).toBeLessThan(cell);
      expect(layout.subCellSize).toBeGreaterThanOrEqual(MIN_ROOM_SUB_CELL_PT);
      const maze = generateSquaresMaze({ ageRange, seed: 42 });
      expect(maze.roomsGrid.roomCells.size).toBeGreaterThan(0);
      for (const room of maze.roomsGrid.roomCells.values()) {
        expect(room.subGrid.rows).toBe(layout.roomSubSize);
        expect(room.subGrid.rows).toBe(room.outerSize * layout.detail);
      }
    }
  });

  it('each mini-maze door sits inside its outer opening', () => {
    for (const ageRange of Object.keys(DIFFICULTY_PRESETS)) {
      const maze = generateSquaresMaze({ ageRange, seed: 11 });
      for (const room of maze.roomsGrid.roomCells.values()) {
        const subSize = room.subGrid.rows;
        const outerSize = room.outerSize;
        const doors = [
          [room.openings[0], room.openingCells[0], room.subStart],
          [room.openings[1], room.openingCells[1], room.subFinish],
        ];
        for (const [dir, cell, sub] of doors) {
          const along = dir === DIRECTIONS.TOP || dir === DIRECTIONS.BOTTOM
            ? cell.col - room.outerCol
            : cell.row - room.outerRow;
          const start = Math.floor((along * subSize) / outerSize);
          const end = Math.max(start + 1, Math.ceil(((along + 1) * subSize) / outerSize));
          const index = dir === DIRECTIONS.TOP || dir === DIRECTIONS.BOTTOM ? sub.col : sub.row;
          expect(index).toBeGreaterThanOrEqual(start);
          expect(index).toBeLessThan(Math.min(subSize, end));
        }
      }
    }
  });

  it('sub-maze border is open only at the two intended doors', () => {
    for (const ageRange of Object.keys(DIFFICULTY_PRESETS)) {
      const maze = generateSquaresMaze({ ageRange, seed: 42 });
      expect(maze.roomsGrid.roomCells.size).toBeGreaterThan(0);
      for (const room of maze.roomsGrid.roomCells.values()) {
        expect(subMazeBorderOpenings(room.subGrid)).toEqual(intendedDoorKeys(room));
      }
    }
  });

  it('each room has two non-adjacent openings (different sides)', () => {
    const maze = generateSquaresMaze({ ageRange: '6-8', seed: 300 });
    for (const room of maze.roomsGrid.roomCells.values()) {
      expect(room.openings).toBeDefined();
      expect(room.openings.length).toBe(2);
      const [d1, d2] = room.openings;
      expect(d1).not.toBe(d2);
    }
  });

  it('each room sub-maze is solvable from subStart to subFinish', () => {
    const maze = generateSquaresMaze({ ageRange: '6-8', seed: 300 });
    for (const room of maze.roomsGrid.roomCells.values()) {
      expect(room.subSolutionPath.length).toBeGreaterThanOrEqual(1);
      const start = room.subSolutionPath[0];
      const finish = room.subSolutionPath[room.subSolutionPath.length - 1];
      expect(start.row).toBe(room.subStart.row);
      expect(start.col).toBe(room.subStart.col);
      expect(finish.row).toBe(room.subFinish.row);
      expect(finish.col).toBe(room.subFinish.col);
    }
  });

  it('room count does not exceed preset and may be less when few candidates', () => {
    const preset = getDifficultyPreset('4-5');
    const maze = generateSquaresMaze({ ageRange: '4-5', seed: 400 });
    expect(maze.roomsGrid.roomCells.size).toBeLessThanOrEqual(preset.roomCount);
    expect(maze.roomsGrid.roomCells.size).toBeGreaterThanOrEqual(0);
  });

  it('a grid with blocked room footprints cannot be certified in isolation', () => {
    const maze = generateSquaresMaze({ ageRange: '9-11', seed: 502 });
    expect(validateMaze(maze.outerGrid)).toBe(false);
    expect(validateMaze(maze)).toBe(true);
  });

  it('full squares maze is valid via solver adapter', () => {
    const maze = generateSquaresMaze({ ageRange: '6-8', seed: 501 });
    expect(validateMaze(maze)).toBe(true);
  });

  it('coerces cellSize to minimum when preset below 28pt', () => {
    const preset = getDifficultyPreset('18+');
    expect(preset.cellSize).toBeLessThan(MIN_CELL_SIZE_SQUARES_PT);
    const maze = generateSquaresMaze({ ageRange: '18+', seed: 600 });
    expect(maze.preset.cellSize).toBe(MIN_CELL_SIZE_SQUARES_PT);
    expect(maze.outerGrid.rows).toBeLessThanOrEqual(preset.gridHeight);
    expect(maze.outerGrid.cols).toBeLessThanOrEqual(preset.gridWidth);
  });

  it('rooms-first path: deterministic and each room has openingCells (uses preset roomOuterSize)', () => {
    const preset = getDifficultyPreset('12-14');
    const a = generateSquaresMaze({ ageRange: '12-14', seed: 700 });
    const b = generateSquaresMaze({ ageRange: '12-14', seed: 700 });
    expect(a.roomsGrid.roomOuterSize).toBe(preset.roomOuterSize);
    expect(a.roomsGrid.roomCells.size).toBe(b.roomsGrid.roomCells.size);
    for (const room of a.roomsGrid.roomCells.values()) {
      expect(room.outerSize).toBe(preset.roomOuterSize);
      expect(room.openingCells).toBeDefined();
      expect(room.openingCells.length).toBe(2);
    }
    expect(validateMaze(a)).toBe(true);
  });
});
