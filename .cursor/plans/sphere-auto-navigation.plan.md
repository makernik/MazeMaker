---
name: Sphere Auto navigation
overview: Keep drawing and camera gestures predictable after the player reaches the edge of the globe.
todos: []
isProject: false
---

# Sphere Auto navigation

**Status:** done
**Last updated:** 2026-12-28
**Related:** S2, D-029 and D-036

## Scope

Fix the reported reversal in both Sphere games. Preserve legal backtracking, tap-ahead, pinch zoom, Draw and Spin. Leave all 2D boards, generation, packet and progression rules alone. Test on the review branch before updating the pinned phone page. No promotion to the default game.

## Expected file tree

The 3D view in `src/play/sphere-view.js` owns pointer gestures. Keep camera math in `src/play/sphere-camera.js`, touch helpers in `src/play/sphere-controls.js`, a stable phone layout in `src/styles/main.css`, and regression cases in `tests/` and `e2e/`. Record the interaction in the decision log and README.

## C1 • Reproduce, fix and verify

On Easy seed 2 in a 390 × 844 viewport, start at the navy pin and follow three legal moves to the upper rim. Repeated one-pixel jitter displaced the projected marker from y=155 to y=427. A 26px right drag then moved it left by about 9px. The trace remained four cells long. Check that movement is stable while drawing, Auto follows once on release, and spins track finger direction even over both poles.

## Validation

Run the fixed-path browser case, screen-space rotation, gesture cancellation, pinch, tap, hint, backtrack and Expedition checks, plus the project graph suite, Playwright and web/portable builds. Inspect the staged phone page and keep the published root unchanged. Physical phone comfort remains a user playtest.

### C1 results

- In Chromium touch emulation the tip stayed fixed for all 48 small movements. After lift, the 26 px right drag moved the centered tip 25.9 px right. A separate 19 px vertical shift when hint text changed was removed by reserving room for two lines.
- Completed a 65-move Sphere and two Expeditions of 76 and 141 moves with Auto and no manual recentering. The longest run used reduced motion.
- `npm run test:graphs` passed 109 checks. A wider Vitest run passed 310 checks excluding the unrelated organic wall sweep. `npm run test:e2e` passed all 14 cases with a local Chromium executable. `npm run build` and `npm run build:offline` both passed.
- At 390 × 844, the staged `/test/` loaded Expedition, accepted touch input, and generated a six-page mixed US Letter packet. The two pages retained independent preferences and all original root asset checksums matched. Physical handset testing remains open.
