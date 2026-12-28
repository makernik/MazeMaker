/**
 * Maze adapters: normalize grid, organic, and polar mazes to a single contract
 * for the solver. Contract: getStart, getFinish, getNeighbors(state), key(state), optional getTotalCells.
 * getNeighbors must return deterministic order (see DEFERRED_IDEAS).
 */

import { DIRECTIONS, DIRECTION_OFFSETS, gridStep } from './grid.js';
import { POLAR_DIRECTIONS } from './polarGrid.js';

/**
 * Grid adapter. getNeighbors uses fixed DIRECTIONS order (deterministic).
 *
 * @param {object} mazeOrGrid - Maze object with .grid or raw MazeGrid
 * @returns {object} Adapter
 */
export function gridAdapter(mazeOrGrid) {
  const grid = mazeOrGrid.grid ?? mazeOrGrid;
  const start = grid.start;
  const finish = grid.finish;

  return {
    getStart() {
      return { row: start.row, col: start.col };
    },
    getFinish() {
      return { row: finish.row, col: finish.col };
    },
    getNeighbors(state) {
      const { row, col } = state;
      const cell = grid.getCell(row, col);
      const out = [];
      for (const direction of Object.values(DIRECTIONS)) {
        if (cell.hasWall(direction)) continue;
        const [dRow, dCol] = DIRECTION_OFFSETS[direction];
        const next = gridStep(grid, row, col, state.under, dRow, dCol);
        if (next) out.push(next);
      }
      return out;
    },
    key(state) {
      return `${state.row},${state.col}` + (state.under ? ',u' : '');
    },
    *states() {
      for (let row = 0; row < grid.rows; row++)
        for (let col = 0; col < grid.cols; col++) {
          yield { row, col };
          if (grid.bridges?.has(row + ',' + col)) yield { row, col, under: true };
        }
    },
    getTotalCells() {
      return grid.rows * grid.cols + (grid.bridges?.size ?? 0);
    },
  };
}

/**
 * Organic adapter. getNeighbors returns neighbor ids in graph order (deterministic per graph structure).
 *
 * @param {object} maze - Maze object with layout 'organic', graph, startId, finishId
 * @returns {object} Adapter
 */
export function organicAdapter(maze) {
  const { graph, startId, finishId } = maze;

  return {
    getStart() {
      return startId;
    },
    getFinish() {
      return finishId;
    },
    getNeighbors(state) {
      const id = state;
      const neighbors = graph.getNeighbors(id);
      const out = [];
      for (const nid of neighbors) {
        if (graph.hasWall(id, nid)) continue;
        out.push(nid);
      }
      return out;
    },
    key(state) {
      const id = state;
      return String(id);
    },
    *states() {
      for (const { id } of graph.nodes) yield id;
    },
    getTotalCells() {
      return graph.nodes.length;
    },
  };
}

/**
 * Polar adapter. getNeighbors returns { ring, wedge } in fixed POLAR_DIRECTIONS order (deterministic).
 *
 * @param {object} maze - Maze object with layout 'polar', polarGrid, start, finish
 * @returns {object} Adapter
 */
/**
 * Normalize polar state so ring/wedge are integers in valid range (getCell can return null for float wedge).
 */
function normalizePolarState(grid, state) {
  const ring = Math.max(0, Math.min(grid.maxRing, Math.floor(Number(state.ring))));
  const W = grid.wedgesAtRing(ring);
  const wedge = W <= 1 ? 0 : Math.max(0, Math.min(W - 1, Math.floor(Number(state.wedge))));
  return { ring, wedge };
}

export function polarAdapter(maze) {
  const grid = maze.polarGrid;
  const start = maze.start ?? grid.start;
  const finish = maze.finish ?? grid.finish;

  return {
    getStart() {
      return { ring: start.ring, wedge: start.wedge };
    },
    getFinish() {
      return { ring: finish.ring, wedge: finish.wedge };
    },
    getNeighbors(state) {
      const { ring, wedge } = normalizePolarState(grid, state);
      const cell = grid.getCell(ring, wedge);
      if (!cell) return [];
      const out = [];
      for (const dir of Object.values(POLAR_DIRECTIONS)) {
        const neighbors = grid.getNeighbor(ring, wedge, dir);
        for (let i = 0; i < neighbors.length; i++) {
          if (cell.hasWall(dir, i)) continue;
          const n = neighbors[i];
          out.push(normalizePolarState(grid, { ring: n.ring, wedge: n.wedge }));
        }
      }
      return out;
    },
    key(state) {
      const { ring, wedge } = normalizePolarState(grid, state);
      return `${ring},${wedge}`;
    },
    *states() {
      for (let ring = 0; ring < grid.rings; ring++)
        for (let wedge = 0; wedge < grid.wedgesAtRing(ring); wedge++) yield { ring, wedge };
    },
    getTotalCells() {
      return grid.getTotalCells();
    },
  };
}

// A room replaces its outer footprint. Its doors are passages to real
// sub-cells, so route lengths, hints and the printed overlay all agree.
export function squaresAdapter(maze) {
  const outer = gridAdapter(maze.outerGrid);
  const { roomsGrid } = maze;
  const interiors = new Map();
  const doors = new Map();
  const key = ({ room, row, col }) => `${room ? 's:' + room : 'o'}:${row},${col}`;
  const add = (a, b) => {
    const k = key(a);
    if (!doors.has(k)) doors.set(k, []);
    doors.get(k).push(b);
  };
  for (const [room, block] of roomsGrid.roomCells) {
    interiors.set(room, gridAdapter(block.subGrid));
    for (const [i, cell] of [block.subStart, block.subFinish].entries()) {
      const sub = { room, ...cell };
      const outside = block.openingCells[i];
      add(sub, outside);
      add(outside, sub);
    }
  }
  const passage = ({row, col}) => !roomsGrid.isRoomCell(row, col);
  return {
    key,
    getStart: outer.getStart,
    getFinish: outer.getFinish,
    *states() {
      for (const s of outer.states()) if (passage(s)) yield s;
      for (const [room, grid] of interiors) {
        for (const s of grid.states()) yield { room, ...s };
      }
    },
    getNeighbors(state) {
      const { room } = state;
      const list = room
        ? interiors.get(room).getNeighbors(state).map(s => ({ room, ...s }))
        : outer.getNeighbors(state).filter(passage);
      return list.concat(doors.get(key(state)) ?? []);
    },
    getTotalCells() {
      let count = outer.getTotalCells();
      for (const block of roomsGrid.roomCells.values()) {
        count += block.subGrid.rows * block.subGrid.cols - block.outerSize ** 2;
      }
      return count;
    },
  };
}

export function squareCenter(maze, { room, row, col }) {
  if (!room) return { x: col + 0.5, y: row + 0.5 };
  const block = maze.roomsGrid.roomCells.get(room);
  const size = block.outerSize / block.subGrid.rows;
  return { x: block.outerCol + (col + 0.5) * size, y: block.outerRow + (row + 0.5) * size };
}

/**
 * Sphere adapter. Same contract as organic: numeric cell ids and graph walls.
 *
 * @param {object} maze - Maze object with layout 'sphere', graph, startId, finishId
 * @returns {object} Adapter
 */
export function sphereAdapter(maze) {
  return organicAdapter(maze);
}

/**
 * Return the adapter for the given maze. Default layout is 'grid'.
 *
 * @param {object} mazeOrGrid - Full maze object (with layout, grid/graph/polarGrid, start/finish) or MazeGrid
 * @returns {object} Adapter implementing the solver contract
 */
export function getAdapterForMaze(mazeOrGrid) {
  if (mazeOrGrid.layout === 'organic') {
    return organicAdapter(mazeOrGrid);
  }
  if (mazeOrGrid.layout === 'polar') {
    return polarAdapter(mazeOrGrid);
  }
  if (mazeOrGrid.layout === 'squares') {
    return squaresAdapter(mazeOrGrid);
  }
  if (mazeOrGrid.layout === 'sphere') {
    return sphereAdapter(mazeOrGrid);
  }
  return gridAdapter(mazeOrGrid);
}
