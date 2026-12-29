/**
 * Play model: solution, open-passage graph, and coordinate mapping.
 * Topology is independent of the canvas. View mapping follows the current layout.
 */

import { buildPassages, inspectPassages } from '../maze/passages.js';
import { squareCenter } from '../maze/solver-adapters.js';
import { polarBoundaryFractions } from '../maze/polarRadii.js';
import { getSolver } from '../maze/solver-algorithms.js';
import { computeCorridorWidth, curvyPoint } from '../pdf/drawers/organic-geometry.js';
import { bowScaleFor, ensureBowScales } from '../maze/corridor-clearance.js';
import { pickSphereCell } from './sphere-hit.js';
import { locateGrid, locateOrganic, locatePolar, gridKey, parseGridKey } from './locate.js';

/**
 * @param {object} maze
 * @param {object} layoutResult
 * @returns {{ topology: object, view: object }}
 */
export function buildPlayModel(maze, layoutResult) {
  const board = buildPassages(maze);
  const check = inspectPassages(board);
  const expedition = maze.layout === 'sphere' && maze.expedition;
  const playable = expedition
    ? check.connected && check.passageCount === check.totalCells
    : check.isPerfect;
  if (!playable) throw new Error('Invalid play maze');
  const solution = getSolver('bfs')(board).path;
  const topology = { ...board, solution, ...buildTopology(maze, board) };
  const view = buildView(maze, layoutResult);
  return { topology, view };
}

/**
 * @param {object} maze
 * @param {object} topology
 * @param {object} layoutResult
 */
export function buildView(maze, layoutResult) {
  if (maze.layout === 'sphere') {
    return {
      markerWidth: 4,
      toLayout(p) {
        return { x: p.x, y: p.y, z: p.z };
      },
      fromLayout(x, y) {
        return { x, y, z: 0 };
      },
    };
  }

  if (maze.layout === 'organic') {
    const { offsetX, offsetY, scale } = layoutResult;
    const { corridorWidth } = computeCorridorWidth(maze.graph, layoutResult.lineThickness);
    return {
      markerWidth: Math.max(4, corridorWidth * scale * 0.45),
      toLayout(p) {
        return { x: offsetX + p.x * scale, y: offsetY + p.y * scale };
      },
      fromLayout(x, y) {
        return { x: (x - offsetX) / scale, y: (y - offsetY) / scale };
      },
    };
  }

  if (maze.layout === 'polar') {
    const { centerX, centerY, maxRadius, roomRadius } = layoutResult;
    const radii = layoutResult.ringRadii;
    let ringWidth = (maxRadius - roomRadius) / maze.polarGrid.maxRing;
    if (Array.isArray(radii) && radii.length > 2) {
      ringWidth = Infinity;
      for (let i = 1; i < radii.length - 1; i++) {
        ringWidth = Math.min(ringWidth, radii[i + 1] - radii[i]);
      }
    }
    return {
      markerWidth: Math.max(4, ringWidth * 0.32),
      toLayout(p) {
        return { x: centerX + p.x * maxRadius, y: centerY + p.y * maxRadius };
      },
      fromLayout(x, y) {
        return { x: (x - centerX) / maxRadius, y: (y - centerY) / maxRadius };
      },
    };
  }

  const { offsetX, offsetY, cellSize } = layoutResult;
  const rows = maze.layout === 'squares' ? maze.outerGrid.rows : maze.grid.rows;
  let markerWidth = Math.max(4, cellSize * 0.3);
  if (maze.layout === 'squares') {
    const K = maze.roomsGrid?.roomOuterSize || 1;
    const S = maze.roomsGrid?.roomSubSize || 1;
    const sub = cellSize * (K / S);
    markerWidth = Math.max(3.5, Math.min(cellSize, sub) * 0.36);
  }
  return {
    markerWidth,
    toLayout(p) {
      return {
        x: offsetX + p.x * cellSize,
        y: offsetY + (rows - p.y) * cellSize,
      };
    },
    fromLayout(x, y) {
      return {
        x: (x - offsetX) / cellSize,
        y: rows - (y - offsetY) / cellSize,
      };
    },
  };
}

function buildTopology(maze, board) {
  if (maze.layout === 'sphere') return sphereTopology(maze);
  if (maze.layout === 'organic') return organicTopology(maze);
  if (maze.layout === 'polar') return polarTopology(maze);
  if (maze.layout === 'squares') return squaresTopology(maze, board);
  return gridTopology(maze);
}

function sphereTopology(maze) {
  const graph = maze.graph;
  const cellRadius = maze.cellRadius || 0.2;
  return {
    sampleStep: Math.max(cellRadius * 0.25, 0.02),
    graph,
    maze,
    center(key) {
      const node = graph.getNode(Number(key));
      return { x: node.x, y: node.y, z: node.z };
    },
    locate(point, currentKey) {
      const id = pickSphereCell(point, this.maze);
      if (id == null) return currentKey;
      return String(id);
    },
  };
}

function gridTopology(maze) {
  const grid = maze.grid;
  const start = grid.start;
  const startKey = gridKey(start.row, start.col);
  return {
    sampleStep: 0.2,
    center(key) {
      const cell = parseGridKey(key);
      return { x: cell.col + 0.5, y: cell.row + 0.5 };
    },
    locate(point, currentKey, tolerance) {
      return locateGrid(grid, tolerance, point, currentKey, startKey);
    },
  };
}

function organicTopology(maze) {
  const graph = maze.graph;
  const curved = maze.organicCurve === 'curvy';
  const lineThickness = maze.preset?.lineThickness;
  const { halfW } = computeCorridorWidth(graph, curved ? lineThickness : undefined);
  const bowScales = curved ? ensureBowScales(maze, halfW, lineThickness ?? 1.5) : null;
  return {
    sampleStep: Math.max(halfW * 0.3, 0.5),
    center(key) {
      const node = graph.getNode(Number(key));
      return { x: node.x, y: node.y };
    },
    bend(fromKey, toKey) {
      if (!curved) return null;
      const a = graph.getNode(Number(fromKey));
      const b = graph.getNode(Number(toKey));
      if (!a || !b) return null;
      const pts = [];
      const amp = bowScaleFor(bowScales, a.id, b.id);
      for (let i = 1; i <= 8; i++) pts.push(curvyPoint(a.x, a.y, b.x, b.y, halfW, i / 8, amp));
      return pts;
    },
    locate(point, currentKey, tolerance) {
      return locateOrganic(graph, halfW, maze.startId, tolerance, point, currentKey, curved, bowScales);
    },
  };
}

function polarTopology(maze) {
  const grid = maze.polarGrid;
  const maxRing = grid.maxRing;
  const edges = polarBoundaryFractions(
    maxRing,
    maze.preset?.polarRingRatio ?? 1,
    maze.preset?.polarRoomScale ?? 1,
  );
  const geom = { edges };
  let minWidth = Infinity;
  for (let ring = 1; ring <= maxRing; ring++) {
    minWidth = Math.min(minWidth, edges[ring + 1] - edges[ring]);
  }
  const start = maze.start ?? grid.start;
  return {
    sampleStep: Math.max(minWidth * 0.25, 0.008),
    center(key) {
      const [ring, wedge] = key.split(',').map(Number);
      if (ring === 0) return { x: 0, y: 0 };
      const radius = (edges[ring] + edges[ring + 1]) / 2;
      const step = (Math.PI * 2) / grid.wedgesAtRing(ring);
      const angle = (wedge + 0.5) * step;
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    },
    locate(point, currentKey, tolerance) {
      return locatePolar(grid, geom, tolerance, { nx: point.x, ny: point.y }, currentKey, start);
    },
  };
}

function outerKey(row, col) {
  return `o:${row},${col}`;
}

function subKey(room, row, col) {
  return `s:${room.outerRow},${room.outerCol}:${row},${col}`;
}

function subEntranceKey(room, openingRow, openingCol) {
  const index = room.openingCells.findIndex((o) => o.row === openingRow && o.col === openingCol);
  if (index < 0) return null;
  const sub = index === 0 ? room.subStart : room.subFinish;
  if (!sub) return null;
  return subKey(room, sub.row, sub.col);
}

function squaresTopology(maze, board) {
  const grid = maze.outerGrid;
  const roomsGrid = maze.roomsGrid;
  const rooms = [...roomsGrid.roomCells.values()];
  let minSpan = 1;
  for (const room of rooms) {
    minSpan = Math.min(minSpan, room.outerSize / room.subGrid.rows);
  }

  const start = grid.start;
  const startKey = outerKey(start.row, start.col);

  return {
    sampleStep: Math.max(0.05, 0.2 * minSpan),
    center(key) {
      return squareCenter(maze, board.states.get(key));
    },
    locate(point, currentKey, tolerance) {
      return locateSquares(maze, rooms, startKey, point, currentKey, tolerance);
    },
  };
}

function locateSquares(maze, rooms, startKey, point, currentKey, tolerance) {
  if (!currentKey) {
    const start = maze.outerGrid.start;
    if (pointInCell(point, start.row, start.col, tolerance)) return startKey;
    return null;
  }

  if (currentKey.startsWith('o:')) {
    const here = parseGridKey(currentKey.slice(2));
    const entered = enterLinkedRoom(rooms, here.row, here.col, point, tolerance);
    if (entered) return entered;

    const stepped = locateGrid(
      maze.outerGrid,
      tolerance,
      point,
      gridKey(here.row, here.col),
      gridKey(here.row, here.col)
    );
    if (!stepped) return null;
    if (stepped === gridKey(here.row, here.col)) return currentKey;

    const next = parseGridKey(stepped);
    if (maze.roomsGrid.isRoomCell(next.row, next.col)) {
      const room = maze.roomsGrid.getRoomCell(next.row, next.col);
      return subEntranceKey(room, here.row, here.col);
    }
    return outerKey(next.row, next.col);
  }

  const room = roomFromSubKey(rooms, currentKey);
  const subHere = parseGridKey(currentKey.split(':')[2]);
  const exit = exitRoom(room, subHere.row, subHere.col, point, tolerance);
  if (exit) return exit;

  const local = toSubPoint(room, point);
  const stepped = locateGrid(
    room.subGrid,
    tolerance,
    local,
    gridKey(subHere.row, subHere.col),
    gridKey(subHere.row, subHere.col)
  );
  if (!stepped) return null;
  const next = parseGridKey(stepped);
  return subKey(room, next.row, next.col);
}

function pointInCell(point, row, col, t) {
  return point.x >= col - t && point.x <= col + 1 + t && point.y >= row - t && point.y <= row + 1 + t;
}

function roomFromSubKey(rooms, key) {
  const [origin] = key.slice(2).split(':');
  const [or, oc] = origin.split(',').map(Number);
  return rooms.find((room) => room.outerRow === or && room.outerCol === oc);
}

function toSubPoint(room, point) {
  const S = room.subGrid.rows;
  const K = room.outerSize;
  return {
    x: ((point.x - room.outerCol) / K) * S,
    y: ((point.y - room.outerRow) / K) * S,
  };
}

function enterLinkedRoom(rooms, row, col, point, tolerance) {
  for (const room of rooms) {
    for (let i = 0; i < room.openingCells.length; i++) {
      const opening = room.openingCells[i];
      if (!opening || opening.row !== row || opening.col !== col) continue;
      const sub = i === 0 ? room.subStart : room.subFinish;
      if (!sub) continue;
      if (insideSubCell(room, sub.row, sub.col, point, tolerance)) {
        return subKey(room, sub.row, sub.col);
      }
    }
  }
  return null;
}

function insideSubCell(room, row, col, point, tolerance) {
  const S = room.subGrid.rows;
  const K = room.outerSize;
  const slack = tolerance * (K / S);
  const x0 = room.outerCol + (col / S) * K;
  const y0 = room.outerRow + (row / S) * K;
  const span = K / S;
  return (
    point.x >= x0 - slack &&
    point.x <= x0 + span + slack &&
    point.y >= y0 - slack &&
    point.y <= y0 + span + slack &&
    point.x >= room.outerCol - 1e-6 &&
    point.x <= room.outerCol + K + 1e-6 &&
    point.y >= room.outerRow - 1e-6 &&
    point.y <= room.outerRow + K + 1e-6
  );
}

function exitRoom(room, row, col, point, tolerance) {
  const exits = [];
  if (room.subStart && room.subStart.row === row && room.subStart.col === col && room.openingCells[0]) {
    exits.push(room.openingCells[0]);
  }
  if (room.subFinish && room.subFinish.row === row && room.subFinish.col === col && room.openingCells[1]) {
    exits.push(room.openingCells[1]);
  }
  for (const opening of exits) {
    const inside =
      point.x >= opening.col &&
      point.x <= opening.col + 1 &&
      point.y >= opening.row &&
      point.y <= opening.row + 1;
    if (inside) return outerKey(opening.row, opening.col);
  }
  return null;
}
