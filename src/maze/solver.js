// Route search and the stronger tree certificate are separate operations.
import { DIRECTIONS, DIRECTION_OFFSETS } from './grid.js';
import { buildPassages, inspectPassages } from './passages.js';
import { getSolver } from './solver-algorithms.js';

/**
 * Solve a maze (grid or organic). Uses adapter + selected algorithm (default 'bfs').
 *
 * @param {object} mazeOrGrid - Maze object (with layout, grid or graph, start/finish) or MazeGrid
 * @param {object} [options] - Optional. algorithm: solver id (default 'bfs').
 * @returns {object|null} Solution: { path, length, solved }. Grid path is [{row,col}]; organic path is node ids.
 */
export function solveMaze(mazeOrGrid, options = {}) {
  const board = buildPassages(mazeOrGrid);
  if (!board.valid) return null;
  const result = getSolver(options.algorithm ?? 'bfs')(board);
  return result && { ...result, path: result.path.map(key => board.states.get(key)) };
}

/** Traditional and printable mazes must be connected, undirected trees. */
export function validateMaze(mazeOrGrid) {
  return isPerfectMaze(mazeOrGrid).isPerfect;
}

export function isPerfectMaze(mazeOrGrid) {
  return inspectPassages(buildPassages(mazeOrGrid));
}

/**
 * Get solution path as an array of directions (grid only).
 * For non-grid layouts (e.g. organic) returns [].
 *
 * @param {object[]|number[]} path - Array of {row, col} (grid) or node ids (organic)
 * @param {string} [layout] - 'grid' or 'organic'; if omitted, inferred from path (has row/col = grid).
 * @returns {string[]} Array of direction names ('up','right','down','left') or [] for non-grid
 */
export function pathToDirections(path, layout) {
  if (!path || path.length < 2) return [];
  const isGridPath = layout !== 'organic' && typeof path[0] === 'object' && 'row' in path[0] && 'col' in path[0];
  if (!isGridPath) return [];

  const directionNames = {
    [DIRECTIONS.TOP]: 'up',
    [DIRECTIONS.RIGHT]: 'right',
    [DIRECTIONS.BOTTOM]: 'down',
    [DIRECTIONS.LEFT]: 'left',
  };

  const directions = [];

  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];

    const dRow = curr.row - prev.row;
    const dCol = curr.col - prev.col;

    let direction;
    if (dRow === -1) direction = DIRECTIONS.TOP;
    else if (dRow === 1) direction = DIRECTIONS.BOTTOM;
    else if (dCol === -1) direction = DIRECTIONS.LEFT;
    else if (dCol === 1) direction = DIRECTIONS.RIGHT;

    directions.push(directionNames[direction]);
  }

  return directions;
}
