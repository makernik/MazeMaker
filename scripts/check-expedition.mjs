// Exercise a full legal walk on every supported globe size without a GPU.
import assert from 'node:assert/strict';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { createPlayState, currentHintKeys, tapSphereCell } from '../src/play/session.js';

let completed = 0;
for (const frequency of [3, 4, 5, 6]) {
  for (let index = 0; index < 100; index++) {
    const seed = Math.imul(index, 2654435761);
    const wallStyle = index % 2 ? 'jagged' : 'curved';
    try {
      const maze = generateSphereMaze({ seed, frequency, wallStyle, expedition: true });
      const { trap, beacons, originalDistance } = maze.expedition;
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
      throw new Error(`Expedition failed at frequency ${frequency}, seed ${seed}`, { cause });
    }
  }
}
console.log(`${completed} expeditions finished with all beacons and no traps.`);
