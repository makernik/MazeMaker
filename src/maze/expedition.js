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
  const route = path.slice(0, index.get(shortcut[0]) + 1).concat(path.slice(index.get(shortcut[1])));
  // Place two checkpoints on the shorter route and invite a side trip to a
  // dead end. Keep the first beacon close enough to teach the interaction.
  const branches = rng.shuffle([...board.states.keys()].filter(key =>
    key !== board.start && key !== board.finish && board.getNeighbors(key).length === 1));
  const beacons = [
    route[Math.min(4, Math.floor(route.length / 4))],
    branches[0] ?? route[Math.floor(route.length / 2)],
    route[Math.floor(route.length * 0.78)],
  ];
  // Removing a leaf never separates any other two cells. Even an unusual
  // tree without a second spare leaf must keep a safe path to every goal.
  const trap = branches[1] ?? path[index.get(shortcut[0]) + 1];
  return { shortcut, originalDistance: path.length - 1, beacons, trap };
}
