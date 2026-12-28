---
name: Sphere S2 play UI
overview: Playable 3D Sphere mode with lazy Three.js, Makernik renderer, one-finger mobile controls, and Play-only UI. Builds on merged S1.
todos: []
isProject: false
---

# Plan: Sphere S2 play UI

**Status:** done  
**Last updated:** 2026-12-28  
**Owner:** agent  
**Related:** PR S2 (playable 3D Sphere), merged PR S1 (#16)

---

## Overview

Add the playable 3D Sphere mode on top of the S1 geodesic generator: lazy-loaded Three.js renderer, cell-based tracing on the globe, one-finger mobile controls, and Play-only UI. 2D modes and PDF stay unchanged.

## Scope

**In scope:**

- `three` dependency, lazy `import('three')` and addons only when Sphere is selected
- `src/play/sphere-view.js` — matte globe, Line2 walls/trace, Start/Finish pins, OrbitControls, dispose
- One-finger draw/spin, rim auto-rotation, pinch-zoom, Draw/Spin toggle, tap-ahead
- Layout selector Sphere option, Jagged/Curved wall style, hide Print/PDF
- Unit tests, Vitest, Vite build (three code-split), Playwright E2E, desktop/mobile screenshots

**Out of scope:**

- Existing 2D maze generator internals
- `src/pdf/**` and printable Sphere export
- Persistence beyond existing level/style preference
- Dark mode, animations beyond OrbitControls damping and rim slerp

---

## Architecture

```mermaid
flowchart TD
  pick[Sphere layout selected] --> lazy[dynamic import three]
  lazy --> gen[generateSphereMaze]
  gen --> model[buildPlayModel sphere topology]
  model --> view[sphere-view WebGL]
  view --> ray[raycast + locateSphere]
  ray --> trace[applyCell / tap-ahead]
  trace --> view
```

**Files touched:**

- `.cursor/plans/sphere_s2_play_ui.plan.md`
- `docs/DECISIONS.md`
- `package.json`, `package-lock.json`
- `src/play/sphere-view.js` (new)
- `src/play/sphere-controls.js` (new)
- `src/play/model.js`, `src/play/session.js`, `src/play/ui.js`, `src/play/config.js`
- `src/main.js`, `src/index.html`, `src/styles/main.css`
- `src/settings/preferences.js`
- `tests/sphere-play.test.js` (new)
- `e2e/sphere-play.spec.js` (new)

**Key interfaces / contracts:**

- Sphere maze from S1: `{ layout: 'sphere', wallStyle, graph, polylines, startId, finishId }`
- Play keys are string cell ids; `locateSphere` maps a unit-sphere hit to a cell
- Three.js loads only after Sphere is selected
- Print/PDF controls hidden while Sphere is selected

---

## Checkpoints

- **C0** — Baseline: S1 on main, `npm test` / `npm run build`
- **C1** — `three` dependency, lazy loader, sphere topology in play model/session
- **C2** — `sphere-view.js` renderer, lighting, Line2 walls/trace, pins, OrbitControls, dispose
- **C3** — One-finger draw/spin, rim rotation, pinch, Draw/Spin toggle, tap-ahead
- **C4** — UI wiring: Sphere selector, wall style, Play-only Print hide
- **C5** — Tests, build chunk check, Playwright, screenshots, draft PR

---

## Validation

**Tests to add/update:**

- `tests/sphere-play.test.js`: sphere play model, cell trace, tap-ahead, unbranched walk, preferences
- `e2e/sphere-play.spec.js`: select Sphere, Print hidden, WebGL canvas, no console/WebGL errors, trace interaction

**Commands to run:**

```bash
npm test
npm run build
npx playwright test
```

**Pass criteria:**

- Existing and new tests pass
- Production build succeeds and `three` is a lazy chunk, absent from the initial 2D bundle
- Sphere mode renders a WebGL globe and accepts a trace
- 2D Print/PDF still works when Sphere is not selected

---

## Notes / Risks

- Headless Chromium needs a working WebGL context for E2E
- Line2 resolution must track canvas size
- OrbitControls and draw gestures must not fight; pause controls while tracing
- Do not change 2D generator or PDF internals

---

## Retrospective (fill after checkpoints)

**What worked:**

- Dynamic `import('./sphere-view.js')` plus Three.js addon imports kept `three` in lazy chunks.
- Cell-based tracing reused `applyCell` with string sphere ids.
- Line2 walls and copper trace read clearly on the matte globe.

**What didn't work:**

- Default MeshStandardMaterial lighting made the globe muddy until Lambert lights were raised.
- Desktop flex `order` put Wall style above Maze Style until the wall fieldset shared order 1.

**Gaps identified:**

- Sphere remains play-only; printable Sphere export is still out of scope.

**Lessons learned:**

- Finish often sits near the rim or far hemisphere, so distinct green pins and OrbitControls matter.

---

**Next review:** after S2 draft PR is open
