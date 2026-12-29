// Exercise a full legal walk on every level, including same-size pairs.
import assert from 'node:assert/strict';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { SPHERE_FREQUENCY_BY_AGE } from '../src/maze/sphere-graph.js';
import { createPlayState, currentHintKeys, tapSphereCell } from '../src/play/session.js';

let completed = 0;
let previous = null;
for (const [ageRange, frequency] of Object.entries(SPHERE_FREQUENCY_BY_AGE)) {
  const scores = [];
  let length = 0, choices = 0, deepest = 0;
  for (let index = 0; index < 100; index++) {
    const seed = Math.imul(index, 2654435761);
    const wallStyle = index % 2 ? 'jagged' : 'curved';
    try {
      const maze = generateSphereMaze({ seed, ageRange, wallStyle, expedition: true });
      const { trap, beacons, originalDistance } = maze.expedition;
      const { score, detours } = maze.difficulty;
      assert.equal(maze.difficulty.length, originalDistance);
      if (frequency === previous?.frequency) assert.ok(score >= previous.scores[index]);
      scores.push(score);
      length += originalDistance;
      choices += detours.length;
      deepest += Math.max(0, ...detours);
      let state = createPlayState(maze, {}, 0.3);
      const { topology } = state;
      assert.equal(new Set([topology.start, topology.finish, ...beacons, trap]).size, 6);
      const distance = topology.solution.length - 1;
      assert.ok(distance * 3 >= originalDistance * 2 && distance <= originalDistance - 2);
      state = tapSphereCell(state, topology.start);
      // At most four shortest walks, one per beacon plus the finish.
      for (let i = 0; i < topology.states.size * 4 && !state.trace.solved; i++) {
        const [here, next] = currentHintKeys(state);
        assert.equal(here, state.trace.stack.at(-1));
        assert.ok(topology.getNeighbors(here).includes(next));
        assert.notEqual(next, trap);
        state = tapSphereCell(state, next);
      }
      assert.equal(state.exploration.found.size, 3);
      assert.equal(state.exploration.spent, false);
      assert.equal(state.trace.solved, true);
      completed++;
    } catch (cause) {
      throw new Error(`Expedition failed at level ${ageRange}, seed ${seed}`, { cause });
    }
  }
  const mean = scores.reduce((total, n) => total + n, 0) / scores.length;
  if (previous) assert.ok(mean > previous.mean, `Expected a higher mean tree score at ${ageRange}`);
  console.log(ageRange, 'mean original tree', {
    moves: length / scores.length, wrongTurns: choices / scores.length,
    deepest: deepest / scores.length, score: mean.toFixed(2),
  });
  previous = { frequency, scores, mean };
}
console.log(`${completed} expeditions finished with all beacons and no traps.`);
