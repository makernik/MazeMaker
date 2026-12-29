---
name: Sphere walls and path visibility
overview: Round continuous wall runs and keep the full width of every trail on the visible surface.
todos: []
isProject: false
---

# Sphere walls and path visibility

**Status** done

**Last updated** 2026-12-29

**Related** D-029, D-031, D-034, D-036, D-037

## Scope

Repair Curved wall joins and the Sphere trail in standard and Expedition play. Preserve Jagged geometry, the seeded graph, wall tips and forks, all legal moves, Auto navigation and progress across restyles. Leave 2D play, printing and deployment alone.

## Expected file tree

- `src/maze/sphere-generator.js` for wall runs
- `src/play/sphere-view.js` and `src/play/sphere-ink.js` for rendering
- `tests/sphere-play.test.js` and `e2e/sphere-auto.spec.js` for regression checks
- This plan and `docs/DECISIONS.md`

## C1 • Reproduce, repair and verify the rendered globe

Compare the same fixed seeds in both styles. Replace independent bows with shared curves at two-wall joins. Check the entire drawn stroke near the horizon and after rotation. Apply the same visibility rule to hints, mapped passages and the solved path.

## Validation

Start from a588281. Run the Sphere tests, graph checks, both builds and Playwright. Inspect phone-sized WebGL renders and test a rotated globe. Check wall continuity and clearance at each frequency, and ensure back-facing strokes stay hidden. Preserve the isolated phone preview until a new commit is reviewed.

## Results

Before changes all 38 Sphere unit tests passed. The previous geometry test covered the centerline of the active route.

- On Easy seed 2 the new 390 × 844 Chromium test measured 205 changed hint pixels more than a pixel beyond the rim on a588281. With the fix it measured zero. A full turn in eight steps hid the copper trace on the far side and restored it at the front with all four cells intact.
- A local sweep of 25 seeds per frequency checked 100 Curved boards, alternating standard and Expedition. Joined endpoints agreed within 1e-10. The largest change in direction between samples at a two-wall join was under 12 degrees. The permanent tests check the closest point and orientation of the rendered triangles in both styles.
- Vitest passed 367 tests. The fast graph run passed 113 tests. All 15 Playwright cases passed in Chromium 143 with software WebGL. The expedition script completed 400 safe walks.
- Web and portable builds passed. The existing Vite bundle size warning remains. In offline touch emulation a 65-move solve survived a wall change and made no external requests. A physical phone remains untested.
