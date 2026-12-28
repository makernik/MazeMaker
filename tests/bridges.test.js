import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateBridgeMaze } from '../src/maze/bridges.js';
import { buildPassages, inspectPassages } from '../src/maze/passages.js';
import { validateMaze } from '../src/maze/solver.js';
import { createPlayState, addPointer, setTolerance } from '../src/play/session.js';
import { DIFFICULTY_PRESETS } from '../src/utils/constants.js';
import { assemblePrintPack } from '../src/print/pack.js';
import { renderMazesToPdf } from '../src/pdf/renderer.js';

describe('Bridges', () => {
  it.each(Object.keys(DIFFICULTY_PRESETS))('keeps two independent lanes on %s', ageRange => {
    for (let seed = 0; seed < 10; seed++) {
      const maze = generateBridgeMaze({ ageRange, seed });
      const board = buildPassages(maze);
      expect(inspectPassages(board).isPerfect).toBe(true);
      expect(maze.grid.bridges.size).toBeGreaterThan(0);
      for (const key of maze.grid.bridges) {
        const [r, c] = key.split(',').map(Number);
        expect(board.getNeighbors(key)).toEqual([r + ',' + (c + 1), r + ',' + (c - 1)]);
        expect(board.getNeighbors(key + ',u')).toEqual([(r - 1) + ',' + c, (r + 1) + ',' + c]);
      }
    }
  });

  it('blocks a wrong turn even after lifting, accepts backtracking and replays a solve', () => {
    const maze = generateBridgeMaze({ ageRange: '6-8', seed: 2 });
    let state = createPlayState(maze, { cellSize: 30, offsetX: 0, offsetY: 0 }, 0.6);
    const { solution, center } = state.topology;
    const key = [...maze.grid.bridges][0];
    const [r, c] = key.split(',').map(Number);
    const top = (r - 1) + ',' + c;
    const left = r + ',' + (c - 1);
    for (const [from, to, lane] of [[top, left, key + ',u'], [left, top, key]]) {
      let crossing = { ...state, trace: { ...state.trace, started: true, stack: [from] } };
      crossing = addPointer(crossing, center(key), 'start');
      expect(crossing.trace.stack.at(-1)).toBe(lane);
      crossing = addPointer(crossing, center(to), 'start');
      expect(crossing.trace.stack.at(-1)).toBe(lane);
      crossing = addPointer(crossing, center(from), 'start');
      expect(crossing.trace.stack).toEqual([from]);
    }
    for (const step of solution) state = addPointer(state, center(step), state.trace.started ? 'move' : 'start');
    expect(state.trace.solved).toBe(true);
    expect(setTolerance(state, 0).trace.solved).toBe(true);
  });
});

it('rotates printable styles and keeps a clean, identical first page on Letter', async () => {
  const currentMaze = generateBridgeMaze({ ageRange: '6-8', seed: 5 });
  const config = { mazeStyle: 'bridges', ageRange: '6-8', quantity: 6, baseSeed: 91, mixStyles: true };
  const pack = assemblePrintPack({ ...config, includeCurrent: true, currentMaze });
  expect(pack.mazes[0]).toBe(currentMaze);
  expect(pack.pageStyles).toEqual(['bridges', 'classic', 'circular', 'squares', 'jagged', 'curvy']);
  expect(pack.mazes.map(m => m.seed)).toEqual([5, 92, 93, 94, 95, 96]);
  expect(pack.mazes.every(validateMaze)).toBe(true);
  const pdf = await PDFDocument.load(await renderMazesToPdf(pack));
  expect(pdf.getPageCount()).toBe(6);
  for (const page of pdf.getPages()) expect(page.getSize()).toEqual({ width: 612, height: 792 });
  expect(() => assemblePrintPack({ ...config, mazeStyle: 'sphere' })).toThrow();
});
