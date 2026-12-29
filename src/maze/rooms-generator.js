/**
 * Squares style: generate outer maze + embedded room sub-mazes.
 * Outer maze is a perfect grid maze; room cells are 2-passage cells with interior sub-mazes.
 */

import { DIRECTIONS, DIRECTION_OFFSETS, OPPOSITE } from './grid.js';
import { MazeGrid } from './grid.js';
import { disjointSets } from './disjoint-sets.js';
import { generateMaze } from './generator.js';
import { solveMaze, validateMaze } from './solver.js';
import { createRng, generateSeed } from '../utils/rng.js';
import { getDifficultyPreset, MIN_CELL_SIZE_SQUARES_PT, roomInteriorLayout } from '../utils/constants.js';
import { PRINTABLE_WIDTH, PRINTABLE_HEIGHT, FOOTER_HEIGHT } from '../pdf/layout.js';
import { RoomsGrid, RoomCell } from './roomsGrid.js';

const MAZE_TOP_MARGIN = 20;

/**
 * Map direction to border position in a sub-grid (center of that edge).
 * @param {number} direction - DIRECTIONS value
 * @param {number} subSize - cells per side
 * @returns {{ row: number, col: number }}
 */
function borderPositionForDirection(direction, subSize) {
  const mid = Math.floor(subSize / 2);
  if (direction === DIRECTIONS.TOP) return { row: 0, col: mid };
  if (direction === DIRECTIONS.BOTTOM) return { row: subSize - 1, col: mid };
  if (direction === DIRECTIONS.LEFT) return { row: mid, col: 0 };
  return { row: mid, col: subSize - 1 }; // RIGHT
}

/** Index of an opening cell along its side of the block (0 .. K-1). */
function alongIndexForOpening(or, oc, openingCell, direction) {
  if (direction === DIRECTIONS.TOP || direction === DIRECTIONS.BOTTOM) return openingCell.col - oc;
  return openingCell.row - or;
}

/**
 * Sub-cell index in the middle of outer segment `along` (0 .. outerSize-1).
 * The segment covers [along/K, (along+1)/K) of the side.
 */
function subIndexInSegment(along, outerSize, subSize) {
  const i = Math.max(0, Math.min(outerSize - 1, along));
  const start = Math.floor((i * subSize) / outerSize);
  const end = Math.max(start + 1, Math.ceil(((i + 1) * subSize) / outerSize));
  const last = Math.min(subSize - 1, end - 1);
  const first = Math.min(start, last);
  return first + Math.floor((last - first) / 2);
}

/** Door on the sub-maze border, inside the outer opening rather than the middle of the whole side. */
function borderPositionForOpening(direction, subSize, along, outerSize) {
  const index = subIndexInSegment(along, outerSize, subSize);
  if (direction === DIRECTIONS.TOP) return { row: 0, col: index };
  if (direction === DIRECTIONS.BOTTOM) return { row: subSize - 1, col: index };
  if (direction === DIRECTIONS.LEFT) return { row: index, col: 0 };
  return { row: index, col: subSize - 1 };
}

/**
 * Collect the two open passage directions at (row, col) in the outer grid.
 * @param {import('./grid.js').MazeGrid} grid
 * @param {number} row
 * @param {number} col
 * @returns {number[]}
 */
function getOpenDirections(grid, row, col) {
  const cell = grid.getCell(row, col);
  const out = [];
  for (const d of Object.values(DIRECTIONS)) {
    if (!cell.hasWall(d)) out.push(d);
  }
  return out;
}

/**
 * Direction from room block (or, oc) with size K to a boundary passage cell (r, c).
 * Boundary means (r,c) is adjacent to the block (shares one side).
 */
function directionFromBlockToCell(or, oc, K, r, c) {
  if (r === or - 1) return DIRECTIONS.TOP;
  if (r === or + K) return DIRECTIONS.BOTTOM;
  if (c === oc - 1) return DIRECTIONS.LEFT;
  if (c === oc + K) return DIRECTIONS.RIGHT;
  return null;
}

/**
 * Rooms-first path: place room blocks, build graph (passage + room edges), carve spanning tree, then sub-mazes.
 * @param {object} opts
 * @returns {object} Maze object same shape as generateSquaresMaze
 */
function generateSquaresMazeRoomsFirst(opts) {
  const {
    gridWidth: cols,
    gridHeight: rows,
    roomOuterSize: K,
    roomCount: requestedRoomCount,
    roomSubSize,
    seed,
    ageRange,
    effectiveCellSize,
    preset,
  } = opts;

  const rng = createRng(seed);

  // 1. Place non-overlapping K×K blocks; avoid (0,0) and (rows-1, cols-1)
  const blocks = [];
  const maxAttempts = 500;
  for (let i = 0; i < requestedRoomCount; i++) {
    for (let _ = 0; _ < maxAttempts; _++) {
      const r = rng.randomInt(0, rows - K);
      const c = rng.randomInt(0, cols - K);
      const containsStart = r <= 0 && r + K > 0 && c <= 0 && c + K > 0;
      const containsFinish = r <= rows - 1 && r + K > rows - 1 && c <= cols - 1 && c + K > cols - 1;
      if (containsStart || containsFinish) continue;
      const overlap = blocks.some((b) => !(r + K <= b.r || b.r + K <= r || c + K <= b.c || b.c + K <= c));
      if (overlap) continue;
      blocks.push({ r, c });
      break;
    }
  }

  // 2. Occupancy: null = passage, index = room id
  /** @type {(number|null)[][]} */
  const occupancy = [];
  for (let r = 0; r < rows; r++) {
    occupancy[r] = [];
    for (let c = 0; c < cols; c++) occupancy[r][c] = null;
  }
  blocks.forEach((b, id) => {
    for (let i = 0; i < K; i++) {
      for (let j = 0; j < K; j++) occupancy[b.r + i][b.c + j] = id;
    }
  });

  // 3. Boundary passage cells per room
  /** @type {{ row: number, col: number }[][]} */
  const boundaryByRoom = blocks.map(() => []);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (occupancy[r][c] !== null) continue;
      for (const d of Object.values(DIRECTIONS)) {
        const [dr, dc] = DIRECTION_OFFSETS[d];
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const roomId = occupancy[nr][nc];
        if (roomId !== null) boundaryByRoom[roomId].push({ row: r, col: c });
      }
    }
  }

  // Removing the last block retains the same prefix of seeded placements.
  // Each fallback strictly decreases the number of rooms, down to a plain grid.
  const fewerRooms = () => generateSquaresMazeRoomsFirst({ ...opts, roomCount: blocks.length - 1 });

  // 4. For each room, pick 2 boundary cells (openings) on non-adjacent sides
  /** @type {{ row: number, col: number }[][]} */
  const openingCellsByRoom = [];
  for (let id = 0; id < blocks.length; id++) {
    const { r: or, c: oc } = blocks[id];
    const boundary = boundaryByRoom[id];
    const bySide = new Map();
    for (const cell of boundary) {
      const dir = directionFromBlockToCell(or, oc, K, cell.row, cell.col);
      if (dir != null) {
        if (!bySide.has(dir)) bySide.set(dir, []);
        bySide.get(dir).push(cell);
      }
    }
    const sides = Array.from(bySide.keys());
    if (sides.length < 2) return fewerRooms();
    rng.shuffle(sides);
    const side1 = sides[0];
    const side2 = bySide.has(OPPOSITE[side1]) ? OPPOSITE[side1] : sides[1];
    openingCellsByRoom[id] = [rng.pick(bySide.get(side1)), rng.pick(bySide.get(side2))];
  }

  // 5. Passage cell list and key -> index
  /** @type {{ row: number, col: number }[]} */
  const passageCells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (occupancy[r][c] === null) passageCells.push({ row: r, col: c });
    }
  }
  const keyToIndex = new Map();
  passageCells.forEach((p, i) => keyToIndex.set(`${p.row},${p.col}`, i));
  const N = passageCells.length;

  // 6. Edges: passage-passage (adjacent) + one room edge per room (b1, b2)
  /** @type {{ u: number, v: number }[]} */
  const edges = [];
  for (let i = 0; i < passageCells.length; i++) {
    const { row, col } = passageCells[i];
    for (const d of [DIRECTIONS.RIGHT, DIRECTIONS.BOTTOM]) {
      const [dr, dc] = DIRECTION_OFFSETS[d];
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (occupancy[nr][nc] !== null) continue;
      const j = keyToIndex.get(`${nr},${nc}`);
      if (j != null && j > i) edges.push({ u: i, v: j });
    }
  }
  // Required room links and direct corridors can have identical endpoints.
  // Retain the kind through carving so a room never opens an extra grid wall.
  const indexOf = ({ row, col }) => keyToIndex.get(`${row},${col}`);
  const links = openingCellsByRoom.map(([a, b]) => ({ u: indexOf(a), v: indexOf(b), room: true }));

  function feasible() {
    const join = disjointSets(N);
    for (const { u, v } of links) if (!join(u, v)) return false;
    let remaining = N - 1 - links.length;
    for (const { u, v } of edges) if (join(u, v)) remaining--;
    return remaining === 0;
  }

  // Try one changed doorway in stable room, door and boundary order.
  function repair() {
    for (const [id, link] of links.entries()) {
      const { r, c } = blocks[id];
      const side = cell => directionFromBlockToCell(r, c, K, cell.row, cell.col);
      const pair = openingCellsByRoom[id];
      for (const [end, field] of ['u', 'v'].entries()) {
        const original = link[field];
        for (const candidate of boundaryByRoom[id]) {
          if (side(candidate) === side(pair[1 - end]) || candidate === pair[end]) continue;
          link[field] = indexOf(candidate);
          if (feasible()) {
            pair[end] = candidate;
            return true;
          }
        }
        link[field] = original;
      }
    }
    return false;
  }
  if (!feasible() && !repair()) return fewerRooms();

  // 7. Keep the original shuffle order for ordinary edges.
  const join = disjointSets(N);
  for (const { u, v } of links) join(u, v);
  const treeEdges = new Set();
  for (const { u, v, room } of rng.shuffle([...edges, ...links])) {
    if (!room && join(u, v)) treeEdges.add(`${u},${v}`);
  }

  // 8. Build MazeGrid: passage cells get walls from tree; room cells all walls
  const outerGrid = new MazeGrid(rows, cols);
  for (let i = 0; i < passageCells.length; i++) {
    const { row, col } = passageCells[i];
    const cell = outerGrid.getCell(row, col);
    for (const d of Object.values(DIRECTIONS)) {
      const [dr, dc] = DIRECTION_OFFSETS[d];
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (occupancy[nr][nc] !== null) continue;
      const j = keyToIndex.get(`${nr},${nc}`);
      if (j == null) continue;
      const inTree = treeEdges.has(`${Math.min(i, j)},${Math.max(i, j)}`);
      if (inTree) {
        const neighbor = outerGrid.getCell(nr, nc);
        outerGrid.removeWallBetween(cell, neighbor);
      }
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      outerGrid.getCell(r, c).markVisited();
    }
  }
  outerGrid.openEntrance();
  outerGrid.openExit();

  // 9. RoomsGrid and RoomCells
  const roomsGrid = new RoomsGrid();
  roomsGrid.outerGrid = outerGrid;
  roomsGrid.roomSubSize = roomSubSize;
  roomsGrid.roomOuterSize = K;

  for (let id = 0; id < blocks.length; id++) {
    const { r: or, c: oc } = blocks[id];
    const [b1, b2] = openingCellsByRoom[id];
    const openingDir1 = directionFromBlockToCell(or, oc, K, b1.row, b1.col);
    const openingDir2 = directionFromBlockToCell(or, oc, K, b2.row, b2.col);
    const pairs = [
      [openingDir1, b1],
      [openingDir2, b2],
    ].filter(([dir, cell]) => dir != null && cell);
    const openings = pairs.map(([dir]) => dir);
    const doorAt = ([dir, cell]) => borderPositionForOpening(
      dir,
      roomSubSize,
      alongIndexForOpening(or, oc, cell, dir),
      K,
    );
    const subStart = pairs[0] ? doorAt(pairs[0]) : borderPositionForDirection(DIRECTIONS.TOP, roomSubSize);
    const subFinish = pairs[1] ? doorAt(pairs[1]) : borderPositionForDirection(DIRECTIONS.BOTTOM, roomSubSize);
    const derivedSeed = seed + id * 997;
    const subMaze = generateMaze({
      ageRange,
      seed: derivedSeed,
      algorithm: 'recursive-backtracker',
      gridWidth: roomSubSize,
      gridHeight: roomSubSize,
      openBorder: false,
    });
    const subGrid = subMaze.grid;
    subGrid.getCell(subStart.row, subStart.col).removeWall(openings[0] ?? DIRECTIONS.TOP);
    subGrid.getCell(subFinish.row, subFinish.col).removeWall(openings[1] ?? DIRECTIONS.BOTTOM);

    const origStart = subGrid.start;
    const origFinish = subGrid.finish;
    subGrid.start = subStart;
    subGrid.finish = subFinish;
    const solution = solveMaze(subGrid);
    subGrid.start = origStart;
    subGrid.finish = origFinish;

    if (!solution || !solution.solved) throw new Error(`Squares rooms-first: sub-maze at ${or},${oc} not solvable`);
    if (!validateMaze(subGrid)) throw new Error(`Squares rooms-first: sub-maze at ${or},${oc} failed validation`);

    const roomCell = new RoomCell();
    roomCell.outerRow = or;
    roomCell.outerCol = oc;
    roomCell.outerSize = K;
    roomCell.openings = openings;
    roomCell.openingCells = [b1, b2];
    roomCell.subGrid = subGrid;
    roomCell.subStart = subStart;
    roomCell.subFinish = subFinish;
    roomCell.subSolutionPath = solution.path;
    roomsGrid.roomCells.set(`${or},${oc}`, roomCell);
  }

  return {
    layout: 'squares',
    outerGrid,
    roomsGrid,
    start: outerGrid.start,
    finish: outerGrid.finish,
    seed,
    ageRange,
    preset: { ...preset, cellSize: effectiveCellSize },
    algorithm: 'kruskal',
    generationRevision: 2,
    rows: outerGrid.rows,
    cols: outerGrid.cols,
  };
}

/**
 * Generate a Squares-style maze: outer grid + embedded rooms.
 *
 * @param {object} config
 * @param {string} config.ageRange
 * @param {number} config.seed
 * @param {string} [config.algorithm] - outer maze algorithm (default from preset)
 * @returns {object} Maze object with layout: 'squares', outerGrid, roomsGrid, start, finish, seed, ageRange, preset, algorithm
 */
export function generateSquaresMaze(config) {
  const { ageRange, seed = generateSeed(), algorithm } = config;
  const preset = getDifficultyPreset(ageRange);
  const algo = algorithm ?? preset.algorithm;

  let gridWidth = preset.gridWidth;
  let gridHeight = preset.gridHeight;
  let effectiveCellSize = preset.cellSize;
  if (preset.cellSize < MIN_CELL_SIZE_SQUARES_PT) {
    effectiveCellSize = MIN_CELL_SIZE_SQUARES_PT;
    const mazeHeight = PRINTABLE_HEIGHT - FOOTER_HEIGHT - MAZE_TOP_MARGIN;
    gridWidth = Math.max(1, Math.floor(PRINTABLE_WIDTH / effectiveCellSize));
    gridHeight = Math.max(1, Math.floor(mazeHeight / effectiveCellSize));
  }

  const roomOuterSize = preset.roomOuterSize ?? 1;
  const roomSubSize = roomInteriorLayout(
    effectiveCellSize,
    roomOuterSize,
    preset.roomDetail ?? 2,
  ).roomSubSize;
  if (roomOuterSize > 1) {
    return generateSquaresMazeRoomsFirst({
      gridWidth,
      gridHeight,
      roomOuterSize,
      roomCount: preset.roomCount,
      roomSubSize,
      seed,
      ageRange,
      effectiveCellSize,
      preset,
    });
  }

  const outerMaze = generateMaze({
    ageRange,
    seed,
    algorithm: algo,
    gridWidth,
    gridHeight,
  });
  const outerGrid = outerMaze.grid;
  const roomsGrid = new RoomsGrid();
  roomsGrid.outerGrid = outerGrid;
  roomsGrid.roomSubSize = roomSubSize;
  roomsGrid.roomOuterSize = roomOuterSize;

  const rng = createRng(seed);
  const candidates = [];
  for (let r = 0; r < outerGrid.rows; r++) {
    for (let c = 0; c < outerGrid.cols; c++) {
      if (roomsGrid.openPassageCount(r, c) !== 2) continue;
      const openings = getOpenDirections(outerGrid, r, c);
      if (openings.length === 2 && OPPOSITE[openings[0]] === openings[1]) {
        candidates.push({ row: r, col: c });
      }
    }
  }
  rng.shuffle(candidates);
  const roomCount = Math.min(preset.roomCount, candidates.length);

  for (let i = 0; i < roomCount; i++) {
    const { row: outerRow, col: outerCol } = candidates[i];
    const openings = getOpenDirections(outerGrid, outerRow, outerCol);

    const subStart = borderPositionForDirection(openings[0], roomSubSize);
    const subFinish = borderPositionForDirection(openings[1], roomSubSize);
    const derivedSeed = seed + i * 997;
    const subMaze = generateMaze({
      ageRange,
      seed: derivedSeed,
      algorithm: 'recursive-backtracker',
      gridWidth: roomSubSize,
      gridHeight: roomSubSize,
      openBorder: false,
    });
    const subGrid = subMaze.grid;

    subGrid.getCell(subStart.row, subStart.col).removeWall(openings[0]);
    subGrid.getCell(subFinish.row, subFinish.col).removeWall(openings[1]);

    const origStart = subGrid.start;
    const origFinish = subGrid.finish;
    subGrid.start = subStart;
    subGrid.finish = subFinish;
    const solution = solveMaze(subGrid);
    subGrid.start = origStart;
    subGrid.finish = origFinish;

    if (!solution || !solution.solved) throw new Error(`Squares: sub-maze at ${outerRow},${outerCol} not solvable`);
    if (!validateMaze(subGrid)) throw new Error(`Squares: sub-maze at ${outerRow},${outerCol} failed validation`);

    const roomCell = new RoomCell();
    roomCell.outerRow = outerRow;
    roomCell.outerCol = outerCol;
    roomCell.outerSize = 1;
    roomCell.openings = openings;
    const [d0, d1] = openings;
    roomCell.openingCells = [
      { row: outerRow + DIRECTION_OFFSETS[d0][0], col: outerCol + DIRECTION_OFFSETS[d0][1] },
      { row: outerRow + DIRECTION_OFFSETS[d1][0], col: outerCol + DIRECTION_OFFSETS[d1][1] },
    ];
    roomCell.subGrid = subGrid;
    roomCell.subStart = subStart;
    roomCell.subFinish = subFinish;
    roomCell.subSolutionPath = solution.path;
    roomsGrid.roomCells.set(`${outerRow},${outerCol}`, roomCell);
  }

  return {
    layout: 'squares',
    outerGrid,
    roomsGrid,
    start: outerGrid.start,
    finish: outerGrid.finish,
    seed,
    ageRange,
    preset: { ...preset, cellSize: effectiveCellSize },
    algorithm: algo,
    rows: outerGrid.rows,
    cols: outerGrid.cols,
  };
}
