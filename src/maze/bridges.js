import { MazeGrid } from './grid.js';
import { disjointSets } from './disjoint-sets.js';
import { createRng, generateSeed } from '../utils/rng.js';
import { getDifficultyPreset } from '../utils/constants.js';
import { solveMaze } from './solver.js';

function carve(rows, cols, rng) {
  const grid = new MazeGrid(rows, cols);
  const count = Math.max(1, Math.round(cols / 4));
  const sites = [];
  for (let r = 1; r < rows - 1; r++)
    for (let c = 1; c < cols - 1; c++) sites.push([r, c]);

  // Keep the four mandatory approaches to each crossing disjoint.
  const chosen = [];
  const under = new Map();
  for (const [r, c] of rng.shuffle(sites)) {
    if (chosen.some(([a, b]) => Math.abs(a - r) + Math.abs(b - c) < 3)) continue;
    under.set(r * cols + c, rows * cols + chosen.length);
    chosen.push([r, c]);
    if (chosen.length === count) break;
  }
  grid.bridges = new Set(chosen.map(([r, c]) => r + ',' + c));
  const join = disjointSets(rows * cols + under.size);
  const optional = [];
  function open([a, b, from, to]) {
    if (join(a, b)) grid.removeWallBetween(from, to);
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const cell = grid.getCell(r, c);
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        if (!grid.isValidPosition(r + dr, c + dc)) continue;
        const j = i + dr * cols + dc;
        const edge = [dr ? under.get(i) ?? i : i, dr ? under.get(j) ?? j : j,
          cell, grid.getCell(r + dr, c + dc)];
        if (under.has(i) || under.has(j)) open(edge);
        else optional.push(edge);
      }
    }
  }
  rng.shuffle(optional).forEach(open);
  grid.openEntrance();
  grid.openExit();
  return grid;
}

export function generateBridgeMaze({ ageRange, seed = generateSeed() }) {
  const preset = getDifficultyPreset(ageRange);
  const { gridHeight: rows, gridWidth: cols } = preset;
  const rng = createRng(seed);
  // Prefer a crossing on the solution. A crossing on a detour is still valid.
  for (let attempt = 0; ; attempt++) {
    const grid = carve(rows, cols, rng);
    const maze = { grid, rows, cols, ageRange, preset, seed, algorithm: 'kruskal' };
    if (attempt === 3 || solveMaze(maze).path.some(({ row, col }) => grid.bridges.has(row + ',' + col))) {
      return maze;
    }
  }
}
