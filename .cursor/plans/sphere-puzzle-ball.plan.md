---
name: Sphere puzzle ball
overview: Match the trail and input to the walls, improve depth and orientation, and distinguish levels at the same density.
todos: []
isProject: false
---

# Sphere puzzle ball

**Status** done

**Last updated** 2026-12-29

**Related** D-029, D-031, D-032, D-034, D-036, D-037, D-038, D-039

## Scope

Implement the five approved Sphere changes. Compare raised and flat finishes without resetting the board. The reusable wall cross section accepts sampled paths and surface normals so a plane could use it in a later view. Leave the printable mazes, 2D camera, PDF pipeline, deployment, storage and objective rules alone.

## Expected file tree

- `src/maze/` for deterministic Sphere selection
- `src/play/` for surface hit tests, trail geometry, raised walls, bearings and the renderer
- `src/index.html` and `src/styles/main.css` for the control and goal indicator
- `tests/`, `e2e/`, `scripts/`, README and the decision log

## C1 • P1 and P2 together

Keep bends inside the current passage, match touch to both wall styles and give the raised version rounded navy walls, a matte ivory surface, inlaid copper trail, metal ball and shadows. Add one directional cue for a hidden objective. Rank a bounded set of seeded trees by solution length, choices and detour depth before any optional shortcut.

## Validation

Compare both finishes on a single board after moving and rotating. Exercise full walks, wall contacts, legal crossings, restyles, hints, backtracking, zoom, poles, thin corridors, a planar wall fixture and the full printed suite. Compare paired level scores over fixed seeds and validate Expedition shortcuts, goals and resets. Run the graph and browser suites, web and offline builds. Test on emulated phone and desktop screens. Keep production unchanged.

## C1 results

- `npm test` passed 380 tests. `npm run test:graphs` passed 126 of those tests, including a raised wall on a plane and spherical trail clearances.
- All 17 browser tests passed in Chromium with software WebGL. Verified switching relief after moving and spinning, hidden goal bearings, backtracking, zoom, hints, returning to Classic and printing six Letter pages. Checked layouts from 320 to 1280 CSS pixels.
- `node scripts/check-expedition.mjs` completed 700 safe walks. The mean standard tree score rose across all seven levels over 100 seeds each. Individual seeds can tie at shared densities. Epic Adventure averaged 19.05 wrong turns versus 16.34 on Difficult, with a similar solution length.
- A separate 240-board geometry sweep found no inward or submerged triangles on the curved solution, groove or dashed hint. Both sides of each tested wall midpoint selected the expected cell in both styles.
- `npm run build` and `npm run build:offline` passed. The web build still warns about bundle size and loads Sphere separately. Completed a 65-move standard maze and a 75-move Expedition offline with emulated touch. Switched relief at all three beacons.
- Physical phone frame rates and player difficulty still need real-world evaluation. No 2D view, print, persistence or deployment changes.
