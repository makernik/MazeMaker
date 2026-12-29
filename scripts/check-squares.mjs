// Long-running regression sweep. Include the original 700 review cases
// plus 400 signed 32-bit seeds at each difficulty. Stop on the first defect.
import { DIFFICULTY_PRESETS } from '../src/utils/constants.js';
import { generateSquaresMaze } from '../src/maze/rooms-generator.js';
import { buildPlayModel } from '../src/play/model.js';
import { getLayoutForMaze } from '../src/pdf/layout.js';
import assert from 'node:assert/strict';

for (const ageRange of Object.keys(DIFFICULTY_PRESETS)) {
  for (let i = 1; i <= 500; i++) {
    const seed = i <= 100 ? i : Math.imul(0x9e3779b9, i + 150);
    try {
      const maze = generateSquaresMaze({ ageRange, seed });
      const { topology } = buildPlayModel(maze, getLayoutForMaze(maze));
      const { neighbors, solution, start, finish } = topology;
      assert.equal(solution[0], start);
      assert.equal(solution.at(-1), finish);
      const reached = new Set([start]);
      let arcs = 0;
      for (const u of reached) {
        for (const v of neighbors.get(u)) {
          assert(neighbors.get(v).includes(u));
          arcs++;
          reached.add(v);
        }
      }
      assert.equal(arcs, 2 * (neighbors.size - 1));
      assert.equal(reached.size, neighbors.size);
      for (const room of maze.roomsGrid.roomCells.values()) {
        assert.equal(new Set(room.openings).size, 2);
      }
    } catch (cause) {
      throw new Error(`Squares failed at age ${ageRange}, seed ${seed}`, { cause });
    }
  }
  console.log('Passed 500 Squares cases for', ageRange);
}
