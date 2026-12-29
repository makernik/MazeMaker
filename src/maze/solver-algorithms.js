/**
 * Solver algorithm registry. Each algorithm is a function (adapter) => { path, length, solved }.
 * Only BFS is implemented; design allows future DFS, A*, etc. and UI/match-up (see DEFERRED_IDEAS).
 */

const registry = new Map();

/**
 * BFS using the adapter contract. Adapter must provide getStart, getFinish, getNeighbors, key.
 * getNeighbors must return deterministic order (see DEFERRED_IDEAS: deterministic neighbor order).
 *
 * @param {object} adapter - Maze adapter with getStart, getFinish, getNeighbors(state), key(state)
 * @returns {{ path: unknown[], length: number, solved: boolean }|null}
 */
function solveBFS(adapter) {
  const finish = adapter.key(adapter.getFinish());
  return shortestRoute(adapter, adapter.getStart(), current => adapter.key(current) === finish);
}

// A predicate lets an expedition search for the nearest outstanding objective.
export function shortestRoute(adapter, start, isGoal) {
  const queue = [start];
  const previous = new Map([[adapter.key(start), null]]);
  for (const current of queue) {
    if (isGoal(current)) {
      const path = [];
      for (let s = current; s != null; s = previous.get(adapter.key(s))) path.push(s);
      return { path: path.reverse(), length: path.length, solved: true };
    }
    for (const next of adapter.getNeighbors(current)) {
      const key = adapter.key(next);
      if (previous.has(key)) continue;
      previous.set(key, current);
      queue.push(next);
    }
  }
  return null;
}

registry.set('bfs', solveBFS);

/**
 * Get solver function for algorithm id.
 *
 * @param {string} [algorithmId] - 'bfs' or future 'dfs', 'astar'; default 'bfs'
 * @returns {(adapter: object) => { path: unknown[], length: number, solved: boolean }|null}
 */
export function getSolver(algorithmId = 'bfs') {
  const fn = registry.get(algorithmId);
  if (!fn) return registry.get('bfs');
  return fn;
}

/**
 * Get registered algorithm ids (for future UI or match-up).
 *
 * @returns {string[]}
 */
export function getRegisteredAlgorithmIds() {
  return Array.from(registry.keys());
}
