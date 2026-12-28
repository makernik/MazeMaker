import { createRng } from '../utils/rng.js';
import { getSolver } from './solver-algorithms.js';
import { buildPassages } from './passages.js';

// Start from the existing tree. A chord of its unique solution guarantees
// two distinct routes to Finish. A cycle on a side branch would not.
export function addExpeditionRoute(graph, startId, finishId, seed) {
  const board = buildPassages({ layout: 'sphere', graph, startId, finishId });
  const path = getSolver('bfs')(board).path;
  const index = new Map(path.map((key, i) => [key, i]));
  const options = [];
  for (const [i, key] of path.entries()) {
    if (i === 0) continue;
    for (const id of graph.getNeighbors(Number(key))) {
      const j = index.get(String(id));
      if (j == null || j === path.length - 1 || j - i < 3) continue;
      const saved = j - i - 1;
      if (saved * 3 <= path.length - 1) options.push([key, String(id)]);
    }
  }
  if (!options.length) throw new Error('No safe shortcut on the solution');
  const rng = createRng((seed ^ 0x7428af09) >>> 0);
  const shortcut = options[rng.randomInt(0, options.length - 1)];
  graph.removeWall(Number(shortcut[0]), Number(shortcut[1]));
  return { shortcut, originalDistance: path.length - 1 };
}
