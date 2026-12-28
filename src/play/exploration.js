import { passageId } from '../maze/passages.js';
import { shortestRoute } from '../maze/solver-algorithms.js';

export function beginExploration(maze) {
  if (!maze.expedition) return null;
  return {
    visited: new Set(), passages: new Set(), found: new Set(),
    checkpoint: String(maze.startId), spent: false,
  };
}

// Called only after the shared movement check accepted a step. The map of
// explored passages outlives backtracking, but never connects a teleport.
export function explore(state, trace) {
  const previous = state.trace.stack.at(-1);
  const key = trace.stack.at(-1);
  const { trap, beacons } = state.maze.expedition;
  const next = { ...state.exploration };
  if (!next.visited.has(key)) next.visited = new Set(next.visited).add(key);
  if (previous != null) {
    const id = passageId(previous, key);
    if (!next.passages.has(id)) next.passages = new Set(next.passages).add(id);
  }
  if (beacons.includes(key) && !next.found.has(key)) {
    next.found = new Set(next.found).add(key);
    next.checkpoint = key;
  }
  if (key === trap && !next.spent) {
    next.spent = true;
    trace = { ...trace, stack: [next.checkpoint], solved: false };
  }
  if (trace.solved && next.found.size !== beacons.length) trace = { ...trace, solved: false };
  return { ...state, trace, exploration: next };
}

export function objectivePath({ maze, topology, exploration, trace }) {
  const { beacons, trap } = maze.expedition;
  const goals = beacons.filter(key => !exploration.found.has(key));
  if (!goals.length) goals.push(topology.finish);
  const start = trace.stack.at(-1) ?? topology.start;
  const safe = {
    key: topology.key,
    getNeighbors: key => topology.getNeighbors(key).filter(n => exploration.spent || n !== trap),
  };
  return shortestRoute(safe, start, key => goals.includes(key))?.path ?? [];
}
