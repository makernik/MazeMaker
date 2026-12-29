import { getAdapterForMaze } from './solver-adapters.js';

// Keys are scoped to a single maze. Each crossing lane gets its own cell.
// A and B can be traversed either way but are counted only once.
export function passageId(a, b) {
  return a < b ? a + '|' + b : b + '|' + a;
}

export function buildPassages(maze) {
  const source = getAdapterForMaze(maze);
  const start = source.key(source.getStart());
  const finish = source.key(source.getFinish());
  const states = new Map();
  const neighbors = new Map();
  const passages = new Set();
  let valid = true;
  for (const cell of source.states()) {
    const key = source.key(cell);
    const open = source.getNeighbors(cell).map(source.key);
    if (states.has(key) || open.includes(key) || new Set(open).size !== open.length) valid = false;
    states.set(key, cell);
    neighbors.set(key, open);
    for (const next of open) passages.add(passageId(key, next));
  }
  for (const [key, open] of neighbors) {
    for (const next of open) if (!neighbors.get(next)?.includes(key)) valid = false;
  }
  valid &&= states.has(start) && states.has(finish) && states.size === source.getTotalCells();
  return {
    states, neighbors, passages, start, finish, valid,
    key: key => key,
    getNeighbors: key => neighbors.get(key) ?? [],
    getStart: () => start,
    getFinish: () => finish,
  };
}

export function inspectPassages(board) {
  const visited = new Set();
  if (board.states.has(board.start)) visited.add(board.start);
  for (const key of visited) {
    for (const next of board.getNeighbors(key)) if (board.states.has(next)) visited.add(next);
  }
  const totalCells = board.states.size;
  const allCellsReachable = totalCells > 0 && visited.size === totalCells;
  const connected = board.valid && allCellsReachable;
  return {
    isPerfect: connected && board.passages.size === totalCells - 1,
    connected, allCellsReachable, reachableCells: visited.size, totalCells,
    passageCount: board.passages.size,
  };
}
