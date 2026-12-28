---
name: Sphere S1 geodesic maze
overview: Pure-JS native geodesic sphere graph, deterministic Jagged/Curved generator, solver adapter, locateSphere, and Vitest suite. Play UI and Three.js stay in PR S2.
todos: []
isProject: false
---

# Plan: Sphere S1 geodesic maze

**Status:** done  
**Last updated:** 2026-12-27  
**Owner:** agent  
**Related:** PR S1 (play-only Sphere maze)

---

## Overview

Add a play-only Sphere maze backend: a subdivided-icosahedron dual graph on the unit sphere, a deterministic spanning-tree generator with Jagged and Curved wall polylines, solver wiring, and a 3D locator. No renderer, no UI, no PDF.

## Scope

**In scope:**

- `src/maze/sphere-graph.js` — geodesic hex/pentagon dual, organic-graph interface
- `src/maze/sphere-generator.js` — seeded carve, Start/Finish, Jagged/Curved unit-sphere walls
- `src/maze/solver-adapters.js` — sphere adapter only
- `src/play/locate.js` — `locateSphere`
- `tests/sphere.test.js`

**Out of scope:**

- `three`, `src/play/sphere-view.js`, OrbitControls, `src/index.html`, Play UI
- Existing 2D generators and `src/pdf/**`
- Persistence, print, or difficulty-preset edits in `constants.js`

---

## Architecture

```mermaid
flowchart TD
  freq[Difficulty frequency] --> graph[Subdivided icosahedron dual]
  graph --> carve[Seeded DFS spanning tree]
  carve --> ends[Start near +Z / Finish farthest]
  ends --> walls[Jagged or Curved unit-sphere walls]
  walls --> maze[layout sphere maze object]
  maze --> solver[solveMaze via sphere adapter]
  maze --> locate[locateSphere angular nearest cell]
```

**Files touched:**

- `.cursor/plans/sphere_s1_geodesic_maze.plan.md`
- `src/maze/sphere-graph.js` (new)
- `src/maze/sphere-generator.js` (new)
- `src/maze/solver-adapters.js`
- `src/play/locate.js`
- `tests/sphere.test.js` (new)

**Key interfaces / contracts:**

- Graph nodes: `{ id, x, y, z, neighbors }` on the unit sphere; `walls` Set; `getNode`, `getNeighbors`, `hasWall`, `removeWall`
- Dual polygons and edges on the unit sphere
- Maze: `{ layout: 'sphere', wallStyle, graph, nodes, walls, polylines, startId, finishId, cells, dualPolygons }`
- Cell counts: frequency `n` → `10n² + 2` cells (92–362 for the seven levels)

---

## Checkpoints

- **C0** — Baseline: `npm test` and `npm run build` on current main
- **C1** — Geodesic dual graph with Euler/dual invariants
- **C2** — Generator, Jagged/Curved walls, Start/Finish, solver adapter
- **C3** — `locateSphere` and Vitest suite
- **C4** — `npm test`, `npm run build`, draft PR

---

## Validation

**Tests to add/update:**

- `tests/sphere.test.js`: seed determinism, connectivity/spanning tree/Euler, `solveMaze`, corridor clearance, `locateSphere`

**Commands to run:**

```bash
npm test
npm run build
```

**Pass criteria:**

- All existing and new tests pass
- Production build succeeds
- Same seed + difficulty + wallStyle yields identical graph, walls, Start/Finish, and solution

---

## Notes / Risks

- Dual-vertex jitter and curve amplitude must stay inside corridor clearance
- Neighbor order must stay deterministic so BFS paths match across runs
- Frequency mapping lives in the sphere modules so 2D presets stay untouched

---

## Retrospective (fill after checkpoints)

**What worked:**

- Subdivided icosahedron dual gives 12 pentagons, hexagons otherwise, and Euler characteristic 2 with no Delaunay dependency.
- Organic-graph wall/neighbor contract let `solveMaze` work through a thin sphere adapter.
- Seeded DFS plus a separate geometry RNG kept Jagged/Curved topology identical for the same seed.

**What didn't work:**

- Unclamped dual-vertex jitter could have invaded corridors; clearance fallbacks keep walls on the sphere and away from cell centers.

**Gaps identified:**

- Play UI, Three.js view, and `buildPlayModel` wiring remain PR S2.

**Lessons learned:**

- Frequency `n` maps cleanly to `10n²+2` cells: 92 / 162 / 252 / 362 across the seven levels.

---

**Next review:** after PR S1 draft is open
