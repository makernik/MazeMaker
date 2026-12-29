# Decisions

Architectural and design decisions for the Printable Maze Generator.

---

## D-039 — Sphere difficulty at shared densities (2026-12-29)

Keep all four cell counts. Measure the original single-route tree by the length of the solution, how many wrong branches lead off it and how deep they go. At shared densities rank a fixed sample that includes the previous seeded tree. Prefer the lowest score for Intro and higher scores for Challenging and Epic. Keep the original Easy, Medium, Hard and Difficult boards. Some older seeds on the three adjusted levels will change. Select the tree before adding Expedition so removing its shortcut still recovers the standard puzzle. Calibrate by distribution and playtesting. A score cannot predict every player's experience.

## D-038 — Sphere play and wall relief (2026-12-29)

Round the displayed route only in Curved mode. Use the rendered wall boundaries and shared open edges for touch. The passage graph remains authoritative. Let players switch between raised and flat walls mid-game without remembering that preference. Keep the globe and the wall cross section separate. A future flat board could supply a constant surface normal. The raised version is the first view for this trial. Check its cost on a phone before release.

A small marker at the edge points toward the finish or the next unlit beacon selected by the safe hint search. Hide it while the target is in view. It gives a bearing only. The Hint button still shows legal moves.

## D-037 — Continuous Sphere walls and surface strokes (2026-12-29)

Independent bows left sharp corners between neighboring Curved walls. Round a corner only where exactly two walls meet. Both halves use the same quadratic curve through the neighboring edge midpoints. Keep wall tips and three-way junctions fixed. Preserve the same seeded passages and movement in both styles.

The previous stroke widened in screen space after projection. The centerline cleared the globe, but the width could clip into the surface or stay visible past the horizon. Project both sides of each stroke onto the sphere, with outward-facing triangles and a small separation between layers. Walls, explored passages, the active or solved path and dashed hints turn out of view with the globe. Their apparent width follows perspective and zoom.

## D-036 — Move the globe between strokes (2026-12-28)

The phone test found reversed drags after a few moves. The old rim handler turned the camera for every pointer sample, even when the marker was stuck at a wall. It also changed the up vector while OrbitControls kept its original polar axis. The resulting motion depended on event frequency and could reverse across a pole.

Assume a drag from the current marker means draw and a drag elsewhere means move the globe under the finger. Lock the gesture until lift or cancel. Keep the camera fixed throughout a stroke. In Auto, a legal move into the outer third of the view brings the marker back to center once on release. Stop the short transition on new input and respect reduced motion. Preserve camera orientation relative to the globe while following the marker. Use screen-relative rotation with no polar clamp or residual spin. Keep deliberate tap backtracking, manual Draw and Spin, and pinch and wheel zoom. Pinching cancels the one-finger gesture until both fingers lift. Reserve two lines for phone status messages to keep the globe stationary as the hint changes.

## D-035 — Portable road trip build (2026-12-28)

Assume a laptop may have no service on a trip. Keep the normal Vite build and its lazy Sphere import. Offer a separate, larger single HTML file that includes WebGL, PDF generation, fonts, the brand mark and notices. Generate it on demand outside the Pages deployment. No cache, install, or server is needed. If browser storage is blocked, use the default level and style. The six-page Medium packet is a sample and families can choose the level and page count themselves.

## D-034 — First expedition rules (2026-12-28)

Assume players choosing Expedition want a goal beyond reaching the green pin. Use one shortcut spanning part of the original solution and keep at least two thirds of the original distance. Check that removing the new passage restores the longer route. Require three gold beacons in any order, including a side trip when possible, before finishing. The mode itself is optional and the standard game has no collection requirement. A beacon doubles as a checkpoint. A single visible red X returns the player to the last beacon or Start and then disarms. It must be possible to collect everything and finish without touching it. Start over resets discovery. Changing wall appearance and rotating the globe preserve progress. Revisit beacon count and guidance after phone playtesting.

## D-033 — Road trip mix (2026-12-28)

Keep single-style packs as the default. Offer a checkbox to rotate through the six printable styles at one selected level. Begin with the selected style and optionally reuse the exact current maze. Preserve stable per-page seeds and keep gameplay ink out of the PDF. Use one line of instructions for crossings. Assume US Letter and monochrome home printing.

## D-032 — Sphere expedition is optional (2026-12-28)

The owner asked to develop the features in the foundation review while preserving road-trip printing. Assume the existing single-route game remains the default. Limit intentional cycles to an explicitly selected, play-only Sphere expedition. Keep discovery and checkpoint state in memory. Give a visible, one-use hazard a safe bypass. No timers, currency or penalties across games. Keep the same seeded maze when changing the wall appearance.

## D-031 — One set of playable passages (2026-12-28)

Extend D-010 and D-020. Use stable cell and passage keys for graph checks, route searches and legal moves. Geometry can offer a candidate move but only an open connection permits it. Finish and the active objectives decide completion. Keep traditional hints anchored to the furthest correct junction and guide exploration from the player’s current position. Crossing lanes have separate identities at the same coordinates. Assume grid bridges are the first printable crossover. Shared canvas and PDF geometry must show both lanes in black and white.

## D-030 — Squares generation revision 2 and packet validation (2026-12-28)

The original two-door rooms were optional during Kruskal and always open during play. Even Intro seed 5 let a player finish via an unrecognized second route. Reserve actual room connections before ordinary corridors. Check that required links are acyclic and all candidates together can connect the board. Repair a door in a stable order or reduce the room count within a fixed bound. Never publish an invalid layout. Changed seeds in Squares are intentional. Keep the other traditional algorithms and random order stable.

Use the expanded room cells for solving and certification. Count each undirected edge once. A printed board must have reciprocal edges, a single component and one fewer passage than playable cells. Preserve the 1–10 page US Letter pack and optional identical first page from D-028. Omit time-varying PDF metadata so identical input produces identical output.

---

## D-029 — Sphere mazes are play-only 3D (2026-12-28)

**Context:** S1 added a geodesic Sphere maze backend. Players need to generate and solve those mazes in the browser. Sphere geometry does not map onto the US Letter print sheet.

**Decision:**

- Sphere is a layout in the existing style picker. Choosing it opens Play immediately.
- Wall style is Jagged or Curved, shown only while Sphere is selected. The last level and style may remember `sphere`; wall style stays in memory for the visit.
- Three.js loads only after Sphere is selected, so 2D modes keep the previous bundle.
- Print and Generate Printable PDF stay hidden while Sphere is selected. 2D print is unchanged.
- Tracing is cell-based on the globe: grab the trace tip to draw, drag elsewhere to spin, pinch to zoom. A Draw / Spin toggle is the accessible fallback.

---

## D-028 — Play is the page; Print is a sheet (2026-11-28)

**Context:** Print and Play were a mode toggle (D-020, D-025). The page opened on Print, and quantity lived only in that mode. The owner wants one play-first screen: a maze is ready immediately, and printing is a follow-up. v0 said the app was stateless. Remembering the last level and style is an explicit exception.

**Decision:**

- The page opens on a playable maze. There is no Print/Play toggle. The first visit uses Easy (`4-5`) and Classic. After that, the last chosen level and style are read from `localStorage` under `mazemaker.play`, as JSON `{ ageRange, mazeStyle }` only. A missing or invalid value uses that default for the bad field. Seeds, strokes, forgiveness, quantity, and generated mazes are not stored. Line forgiveness stays in memory for the visit (D-020). Clearing site data for this origin forgets the level and style.
- Changing the level or the style rolls a new maze for those settings. New maze rolls again and keeps the settings. Hint, Start over, and line forgiveness stay as they are. Start over clears the stroke and keeps the seed.
- Print opens a panel. On a narrow screen it sits along the bottom. On a wide screen it is a centered panel. It holds quantity (1–10, default 5) and Generate Printable PDF. There is no answer-key control on the page today. Solution drawings stay in debug mode, off the sheet.
- The panel includes “Include the maze on screen”, on by default, and that choice is not stored. When it is on, page 1 is the maze object being played, so the seed and the geometry match the screen. Pages 2 onward are the mazes a pack of that quantity would have placed in those same slots for the same base seed. When it is off, the pack is that full generation. Debug “1 of each” packs are unchanged and do not swap in the on-screen maze.
- The phone frame (D-025) and the phone width-fit (D-027) now apply to this only screen. While the sheet is open, a touch on it is not a stroke and does not call `preventDefault`.

**Supersedes** the mode split in D-020 and the separate Print step order in D-025.

---

## D-027 — Phone Play fills the canvas width (2026-11-27)

**Context:** D-025 locks the phone page to the viewport. Play then draws into that leftover height. `getLayoutForMaze` letterboxes a portrait maze inside it, so Hard classic (12×18) becomes a strip about a quarter of the canvas wide. Start sits on the top edge of that canvas. A finger that begins just above it, on the padding outside the canvas, is a pull-to-refresh and the page reloads.

**Decision:**

- Below the D-025 breakpoint (768px), Play sets the canvas height from the maze aspect so the drawing is limited by the stage width. The canvas may be taller than the leftover viewport. The grid is still title, maze, controls, footer. The level menu, Hint, and Start over stay directly under the maze. The page scrolls only if that stack is taller than the screen. Print, and Play on a wide screen, still fit inside the existing frame and do not grow the page.
- The same layout feeds hit testing. A point just outside the bitmap maps through `fromLayout`. A stroke may begin within 48px above the canvas (the label and the padding over Start) or in the play surface’s own padding. It does not begin on the controls below the maze.
- While Play is active, `html` and `body` use `overscroll-behavior-y: contain`. The play surface uses `touch-action: none`. A touch that begins on or just above the canvas calls `preventDefault`. Print mode and drags that start on the controls scroll as they do now.
- Play still generates the printable grid. On a ~412px phone, Epic classic is 36 columns, so a width-fit cell is about 10px. A play-only grid with fewer columns would make those cells finger-sized and would make Play a different maze from Print. This change does not add that grid.

---

## D-026 — Organic walls keep a stroke of clearance (2026-11-27)

**Context:** Jagged filler corridors and the Curvy bow (D-023) draw wall strokes through each other. A filler edge can cross a carved corridor even when its endpoints sit outside the corridor mask. A full bow can swing a corridor into its neighbor. The main spanning tree is already clear when drawn straight.

**Decision:**

- Filler edges whose wall strokes would come closer than one stroke width plus 2 points are closed again. Filler is decorative, so dropping those edges does not change the solution.
- Curvy still uses the D-023 bow. On a segment where that bow would break the same clearance, even if the neighbor also took its full bow, the amplitude is scaled down. The crest stays at `0.75` times the (scaled) offset, and the curve still leaves each junction along the passage. Open segments keep the full bow.
- The same scale is used for the wall pair, the solution line, and play.

---

## D-025 — One page frame for Print and Play (2026-11-27)

**Context:** Print and Play did not share a phone layout. Play stacked a tall maze over a scrolling sheet, so changing level and reaching Hint or Start over meant leaving the drawing. A style chip could sit clipped under that maze. Print stacked the whole form first, so the sample preview rendered below the footer.

**Decision:**

- Both modes use one grid. Wide screens keep the controls on the left and the maze on the right. Narrow screens keep the title, then the maze, then the controls, then the footer, so the preview stays above the footer and the page itself does not scroll.
- Print steps stay level, style, quantity, then Generate. Play uses the same frame with a different step order: level, Hint and Start over, then style. Line forgiveness stays in the page, inside a closed disclosure.
- On narrow screens the seven-row level list is replaced by one level menu bound to the same radios. The list stays on wider screens.
- The freehand path is `#2563EB` at full opacity. On `#FAFAF8` that is about 4.9:1, lighter than the `#1E293B` walls, and it is not drawn into the PDF.

---

## D-024 — Squares rooms are finer mini-mazes (2026-10-11)

**Context:** A Squares room is a sub-maze drawn inside an outer-grid block. `roomSubSize` was a fixed count. On Intro and Easy it matched the outer grain (one sub-cell per outer cell), so the room did not read as a maze within a maze. On Difficult the interior was barely finer than the outside. The sub-maze door was also placed at the center of a whole side, not in the outer cell that actually opens into the room. Finer interiors would have made that mismatch a second doorway.

**Decision:**

- Each preset has `roomDetail`: how many interior cells span one outer cell. Intro, Easy, and Medium use 2. Hard through Difficult use 3. Epic uses 4.
- `roomInteriorLayout` turns that into `roomSubSize = roomOuterSize × detail`. If the resulting sub-cell would be under 7pt, detail steps down until the sub-cell is at least `MIN_ROOM_SUB_CELL_PT` (7).
- The carved door for each opening is the sub-cell in the middle of that opening’s outer segment, so the fine path continues out of the coarse corridor.
- Interior stroke is capped at 15% of the sub-cell (and still at least 0.4pt) so a fine maze stays open on the page.

Outer block size, room count, and the two-door rule are unchanged.

---

## D-023 — Difficulty steps and bowed Curvy corridors (2026-10-20)

**Context:** After the circular taper, the other styles had flat or backwards steps. Classic Hard and Challenging were nearly the same size. Squares Difficult and Epic kept the same outer grid as Hard, and their room interiors were coarser than Challenging. Jagged and Curvy jumped from 120 nodes at Medium to 400 at Hard, then packed Epic finer than the circular rim. Curvy and Jagged also shared the same straight corridors; Curvy only splined through the nodes, so a straight run looked like Jagged.

**Decision:**

- Classic Challenging is 18×24, between Hard (12×18) and Difficult (24×30).
- Squares keeps the 28pt outer-cell floor. Difficult rooms are 14×14 inside a 6×6 block. Epic rooms are 18×18 inside a 6×6 block. Room counts stay 6 and 8.
- Organic node targets: Medium 200, Hard 280, Challenging 500, Difficult 800, Epic 1200. Fill and Prim still start at Hard.
- Curvy keeps the organic graph. Each open corridor bows to the side, same segment every time, amplitude `min(20% of the segment, 2.4 × half the corridor)`. The crest is `0.75 ×` that amplitude. Two cubics meet at the crest so the wall leaves each junction along the passage. Jagged stays straight. Play, the hint, and the solution line follow that bow. The preview seed is still per style; whether Jagged and Curvy should share a seed is undecided.

---

## D-022 — Circular rings taper on the higher levels (2026-10-19)

**Context:** Circular mazes used equal radial steps. On the higher levels that leaves the finish as fine as the rim, while the outer rings stay too coarse for the difficulty of the rectangular mazes at the same level. Epic shows this most.

**Decision:** Intro, Easy, and Medium keep equal rings. From Hard upward, each maze ring outward is `polarRingRatio` times the width of the ring inside it, and the center room is `polarRoomScale` times the innermost maze ring. The same boundaries drive PDF, preview, the solution line, and play hit-testing.

| Level | Ratio | Room scale |
| --- | --- | --- |
| Hard (9–11) | 0.97 | 1.15 |
| Challenging (12–14) | 0.945 | 1.22 |
| Difficult (15–17) | 0.94 | 1.45 |
| Epic Adventure (18+) | 0.94 | 1.8 |

Ratio `1` (the default) keeps the previous even spacing. A lower ratio packs more rings into the outer edge. Epic uses the same ratio as Difficult; the extra rings carry that ratio further, so the rim is the finest there.

---

## D-021 — Squares sub-maze borders and polar wedge cap (2026-10-11)

**Context:** Squares rooms were generated with `generateMaze()`, which opens the printable entrance and exit. Those two border holes were drawn in addition to the room’s two doors, so a passage could enter the room through a corner. Separately, polar wedge counts are capped at 64. Medium and Hard presets grow 6 × 2^(r−1), so a 48-wedge ring was followed by 64. 64 is not a multiple of 48. Outward neighbors then used fractional wedge indexes, the solver treated a missing outward slot as an open passage, and Kruskal and Wilson’s threw when the neighbor cell was missing.

**Decision:**

- **Squares sub-mazes:** `generateMaze` takes `openBorder` (default `true`). Room sub-mazes pass `false`. The only border walls removed afterward are the two intended doors. Printable mazes are unchanged.
- **Polar formula counts:** After the 64 cap, each ring’s wedge count is reduced to the greatest multiple of the previous ring that is still ≤ 64 (and at least the previous count). Medium and Hard therefore stay at 48 once they reach it, instead of jumping to 64. Explicit `wedgeCounts` arrays are still rejected when a ratio is not an integer.
- **Lookup safety:** `getOutwardNeighbors` returns one integer wedge per outward wall slot. `hasWall` / `removeWall` treat an out-of-range outward index as a wall that cannot be removed. `getCell` returns null for a non-integer index. `removeWallBetween` does nothing if either cell is missing.
- **Multiplier clamp unchanged:** `wedgeMultiplier` stays clamped to 1–4. Epic’s preset value of 5 therefore still runs as 4, which already hits 64 on an exact multiple (8 → 32 → 64).

---

## D-020 — Play mode: one freehand maze, no saved stats (2026-10-11)

**Context:** The site should also be a maze you can solve on a phone or tablet. The printable generator, perfect-maze rule, offline use, and lack of accounts stay as they are.

**Decision:**

- **Mode:** Print and Play share the page. Play uses the selected level and style and shows one maze. Quantity and PDF export stay on Print.
- **Input:** Mouse, pen, and finger share pointer events. The stroke is stored and drawn as the pointer moved, with a medium round marker. It is not snapped to corridor centers.
- **Forgiveness:** Each difficulty has a default `playTolerance` (fraction of that corridor’s width). A point that far past a wall still belongs to the corridor. Farther than that does not enter a blocked cell. A slider labeled “Line forgiveness” edits the current level’s value in memory only. It is not written to disk. Changing it re-reads the current stroke.
- **Progress:** The logical walk may use only open passages. The furthest correct cell is the farthest solution cell reached. A wrong branch does not advance it. Start over clears the stroke and keeps the seed.
- **Hint:** From that furthest cell, draw the solution through the next two branch cells (three or more open passages) and include the correct step out of the second branch. If fewer branches remain, draw through the finish.
- **Solve:** Show a still “Solved” message, wait briefly, then call the existing `generateSeed()` and draw a new maze for the same level and style. No score, timer storage, or account.
- **Topologies:** Classic uses the grid. Jagged and Curvy use organic corridors (filler passages are decorative and not playable). Circular uses polar sectors. Squares traces outer corridors and each room’s sub-maze.

---

## D-019 — Deployment: GitHub Pages + maze.makernik.com subdomain (2026-03-15)

**Context:** The app needs to be publicly accessible without requiring users to clone the repo. Two options were considered: (1) GitHub Pages at a custom subdomain, (2) Porkbun static hosting at `makernik.com/maze` deployed via GitHub Actions SFTP.

**Decision:** GitHub Pages with custom subdomain `maze.makernik.com`.

- **Why not Porkbun SFTP:** Porkbun static hosting uses FTP (not SFTP). Deploying via GitHub Actions FTP requires storing credentials as secrets, handling sync logic, and manually managing TLS. More moving parts, no benefit over GitHub Pages for a static site.
- **Why not `makernik.com/maze` path:** Serving at a path requires the main site and maze to coexist on the same host (or a reverse proxy), and requires `base: '/maze/'` in `vite.config.js`, changing all asset paths.
- **Subdomain independence:** `hello.makernik.com` and `maze.makernik.com` each point to separate GitHub repos' Pages sites. No coupling.
- **Vite `base` unchanged:** Custom domains serve from `/` (root), so `vite.config.js` requires no `base` path setting. Current config is correct as-is.
- **Infrastructure:** `src/public/CNAME` with `maze.makernik.com` (Vite copies `src/public/` verbatim to `dist/`), `.github/workflows/deploy.yml` using official GitHub Pages actions, one DNS CNAME record at Porkbun (`maze` → `<github-username>.github.io`).

---

## D-018 — Square rooms: non-adjacent openings (2026-02-28)

**Context:** In Squares style, each room has two openings to the outer maze. If both openings lie on the same side of the room (or on adjacent sides sharing a corner), they are considered adjacent and look like a single wide opening. User requirement: the two openings must be **non-adjacent** (on different sides).

**Decision:**

- **1×1 rooms:** Only use outer grid cells that have exactly two passages on **opposite** sides (TOP–BOTTOM or LEFT–RIGHT) as room candidates. Implemented by filtering candidates in `generateSquaresMaze` before shuffling.
- **Block rooms (K×K, roomOuterSize > 1):** When choosing two boundary cells as openings, group boundary by side (direction from block); pick one cell from one side and one from a **different** side (prefer **opposite** when available). If a block has fewer than two boundary cells, exclude it from the layout (recompute occupancy and boundary) so the passage graph stays connected and every room has two distinct openings.
- **Tests:** Added "each room has two non-adjacent openings (different sides)". "outer maze grid is valid" uses seed 502 so the rooms-first layout remains connected.

---

## D-017 — Polar per-ring carve weights and optional wedge count array (2026-02-27)

**Context:** Polar mazes should feel open and disorienting at the outer edge, then deliberately funnel toward the center so the player "earns" the funnel. We also want to support an explicit per-ring wedge count array for future preset tuning.

**Decision:**

- **Carve weights:** When generating a polar maze with **recursive-backtracker (DFS)**, neighbor choice is **weighted by ring and direction**: outer rings get higher weight for angular moves (CW/CCW), inner rings get higher weight for inward moves. Prim and Kruskal remain uniform; only DFS uses these weights. Implemented via `getCarveWeight(ring, direction, maxRing)` and `directionFromTo(grid, from, to)` in `polarGenerator.js`; DFS uses `rng.weightedChoice(neighbors, weights)`.
- **Optional wedge count array:** `PolarGrid` accepts an optional 4th argument `wedgeCounts: number[]`. If provided, it must satisfy: length === rings, wedgeCounts[0] === 1, all positive integers, and **each ring's count must be an integer multiple of the prior ring's** (so `outwardIndexFromInner` and related logic remain correct). Invalid arrays **throw** with a clear message; no silent fallback. Presets can stay formula-based; see DEFERRED_IDEAS for validating preset arrays when we add `polarWedgeCounts`.

---

## D-015 — Unified draw backends: one drawer per style (2026-02-25)

**Context:** Every drawing style (grid, jagged, curvy) had two near-identical implementations: one calling pdf-lib (`page.drawLine`, `page.drawSvgPath`) and one calling `CanvasRenderingContext2D` (`ctx.moveTo`, `ctx.lineTo`, `ctx.stroke`). Geometry and algorithms were 90-100% duplicated; only the final draw calls differed.

**Decision:** Introduce a `DrawBackend` interface (`src/pdf/drawers/draw-backend.js`) with two implementations: `createPdfBackend(page, fonts)` wraps a pdf-lib PDFPage and `createCanvasBackend(ctx)` wraps a Canvas2D context. Each drawer (`draw-grid.js`, `draw-organic.js`, `draw-curvy.js`) is written once against the backend contract. Callers (renderer.js for PDF, main.js for canvas preview) create the appropriate backend and pass it. Deleted files: `draw-grid-canvas.js`, `draw-organic-canvas.js`, `draw-curvy-canvas.js`. The registry (`drawers/index.js`) has a single `getDrawer(style)` function; `getCanvasDrawer` is removed.

**Backend interface:** `setStroke`, `line`, `beginPath`, `moveTo`, `lineTo`, `arc`, `bezierCurveTo`, `quadraticCurveTo`, `stroke`, `drawText`, `measureText`, `withScreenTransform`, `save`, `restore`, `setDash`, `setOpacity`.

**Labels:** Unified via a `yDir` multiplier (+1 for PDF y-up, -1 for canvas screen y-down) and `withScreenTransform` (canvas: save/identity/restore; PDF: no-op). Font handling is backend-internal: PdfBackend receives embedded PDFFont objects at creation; CanvasBackend constructs CSS font strings.

**Trade-off:** PdfBackend accumulates SVG path strings internally and emits via `page.drawSvgPath()` on `stroke()`. This matches the existing pdf-lib usage pattern. For `line()`, it calls `page.drawLine()` directly for efficiency and correct line-cap behavior. Arc commands in SVG paths handle the ~π semicircle split internally.

---

## D-016 — Circular (polar) maze topology (2026-02-26)

**Context:** Users should be able to generate circular mazes (concentric rings with radial passages) in addition to rectangular (grid and organic) mazes. Polar mazes use a different data structure and a single visual style; they do not use the "Maze Style" (Classic/Jagged/Curvy/Square) options.

**Decision:** Add a **Maze Topology** control: "Rectangular" (default) and "Circular". When **Circular** is selected, the Maze Style fieldset is visually disabled and not applied (polar has one style). Form value `topology` is read in `main.js`; circular topology uses `generatePolarMaze` / `generatePolarMazes` for preview and PDF. Preview seed is deterministic per (ageRange, topology) so circular uses a distinct key (e.g. `'polar'`) from rectangular styles. Solver and renderer already branch on `maze.layout === 'polar'` (adapter and drawer). Debug panel shows polar info (rings × wedges) when the generated maze is polar. Start at center (ring 0), finish at outer ring (wedge 0). Documented as implemented in v1; see DEFERRED_IDEAS for prior "Polar / Circular Mazes" deferral now closed.

---

## D-012 — Live canvas preview; shared transform with PDF (2026-02-07)

**Context:** Preview should show a representative maze without maintaining static PNGs for every level×style. Same visual result as PDF for the same maze and layout.

**Decision:** Preview is **live-generated**: one maze is generated (grid or organic) from the current level and maze style and drawn to a **canvas** in the right panel. Layout uses the same math as PDF: `getLayoutForMaze(maze, pageOptions)` with optional `pageWidth`, `pageHeight`, `margin` so the preview viewport (e.g. 400×520) gets the same transform shape. Canvas drawers (`draw-grid-canvas.js`, `draw-organic-canvas.js`) use the same `layoutResult` as the PDF drawers but draw via `CanvasRenderingContext2D` (no pdf-lib). **Preview seed:** When not in debug mode, a deterministic seed per (ageRange, mazeStyle) is used so the same controls always show the same maze. In **debug mode**, a "Preview seed" text input is shown and **populated** with the current preview seed; the user can **edit** it (e.g. paste a seed from a prior PDF footer) to get an instant preview of that maze. Debug overlay on the canvas (node IDs, neighbor counts, start/finish markers for organic) is drawn when debug is on. See DEFERRED_IDEAS.md for "random preview on every click" and "use debug seed for next PDF".

**Supersedes:** D-011 for the preview mechanism. Static sample images and related code are unused for preview; see **docs/Unused.md** for a list and removal notes.

---

## D-013 — Version management (2026-02-07)

**Context:** Need a single place for release version and a policy for v0 and future releases.

**Decision:** The **canonical release version** is `package.json` → `"version"`. v0 corresponds to the **first release** (e.g. `0.1.0`). To release: run tests and build, then create a Git tag (e.g. `v0.1.0`) and a GitHub release; tag and `package.json` version should match. Bump `package.json` `version` when cutting a new release (manual edit). No separate VERSION file; docs (README, AGENTS.md) reference package.json as the source of truth for version.

---

## D-011 — Sample preview: static app assets, no solver (2026-02-07) [superseded for preview by D-012]

**Context:** The right-side preview area should show a sample maze image keyed by the selected level and maze style so users see representative output before generating a PDF. Samples must work offline and must not display a solver or solution path.

**Decision:** Sample preview uses **static image files** in `public/samples/`, keyed by level (age-range value) and maze style. Naming: `{ageRange}-{mazeStyle}.png` with filename-safe mapping for `18+` (e.g. `18plus`). Up to 7×3 = 21 assets; a subset is acceptable—when a file is missing, the preview shows no image (no error). Samples are **maze-only** (no solver path). They are read-only app assets, not user data; no persistence or database. Logic lives in `src/utils/samplePreview.js`; main.js updates the preview image on form change and on load.

**Generating sample assets:** Export one page from the PDF pipeline without solution overlay (e.g. deterministic seed + render to PNG in a build script), or add hand-made PNGs. Document the process if a script is added.

---

## D-010 — Solver adapter and renderer drawer pattern (2026-02-08)

**Context:** Support multiple maze topologies (grid, organic, future polar) and keep solver/renderer scalable and testable without large if-else branches.

**Decision:**

- **Solver:** Maze adapters normalize each topology to a single contract (getStart, getFinish, getNeighbors, key; optional getTotalCells). One BFS implementation in `solver-algorithms.js` runs against any adapter. Adapters live in `solver-adapters.js`; `solveMaze(maze, options?)` resolves layout to an adapter and looks up the algorithm (default `'bfs'`) in a registry. Adding a topology = add one adapter; adding a solver algorithm (e.g. DFS) = register one function.
- **Renderer:** Layout is computed once per maze via `getLayoutForMaze(maze, pageOptions)` in `layout.js`. Drawers (e.g. `drawers/draw-grid.js`, `drawers/draw-organic.js`) implement a common interface: drawWalls, drawLabels, drawSolutionOverlay. The main renderer selects a drawer by layout and calls the three methods. Adding a topology = add one layout branch in getLayoutForMaze + one drawer module + register in `drawers/index.js`.

**Pluggable solver algorithms:** Only BFS is implemented. The design allows future user-selectable solver (e.g. UI) and solver match-up (compare algorithms on the same maze); see DEFERRED_IDEAS.md (Solver / Pathfinding). No UI or match-up in this refactor.

---

## D-009 — npm "Unknown env config devdir" warning (2026-02-08)

**Context:** Running `npm install` may show: `npm warn Unknown env config "devdir". This will stop working in the next major version of npm.`

**Cause:** The environment sets `NPM_CONFIG_DEVDIR` (e.g. Cursor sandbox or a user/node-gyp helper). npm 11 no longer recognizes this config key and warns that it will be removed.

**Decision:** No project-level code or .npmrc change. Document the workaround for contributors who see the warning. To silence it: unset the environment variable (`$env:NPM_CONFIG_DEVDIR = ''` in PowerShell; `unset NPM_CONFIG_DEVDIR` in Bash), or if it was set in npm user config run `npm config delete devdir`. The project does not set this variable; it is external (IDE sandbox or system).

---

## D-006 — Self-hosted fonts (2026-02-02)

**Context:** UI rules require "Fonts should be self-hosted or bundled" and "No runtime dependency on Google Fonts CDN" for offline resilience.

**Decision:** Use @fontsource (Fraunces + Inter) as npm dependencies; import their CSS in main.css so Vite bundles the font files. Remove Google Fonts links from index.html. System font fallbacks (Georgia, system-ui) remain in CSS for resilience.

---

## D-005 — Error handling: single inline message, no stack traces (2026-02-02)

**Context:** AGENTS.md requires "Repeated generation failure → single inline error" and "No stack traces in UI".

**Decision:** On generation failure, show one fixed message in the status area only. First failure: "Generation failed. Please try again." After two or more consecutive failures: "Generation failed again. Check the console for details." Log full error to `console.error` only; never surface `error.message` or `error.stack` in the UI. No retry loops, modals, or alerts.

---

## D-004 — "Classic" style (formerly "Rounded") means rounded corners (2026-01-31, renamed 2026-02-08)

**Context:** The spec listed "Square" and "Rounded" maze styles. Organic/curvy paths and polar/circular mazes were considered but deemed too complex for v0. "Rounded" was renamed to **"Classic"** to avoid vocabulary collision with upcoming curved, circular, and other geometry terms.

**Decision:** "Classic" is a grid-topology maze with rounded corners on wall intersections (round line caps). Internal style value: `'classic'`.

**Alternatives deferred:** Organic curves, polar mazes (see DEFERRED_IDEAS.md).

---

## D-014 — Jagged / Curvy split and Catmull-Rom rendering (2026-02-17)

**Context:** The organic maze style (circle-packing topology) benefits from a visual variant with smooth curves instead of straight-line corridor walls. The name "Organic" was ambiguous; splitting into explicit sub-styles clarifies intent.

**Decision:** The former "Organic" style is renamed **"Jagged"** (straight-line walls with miter-point junctions). A new **"Curvy"** style shares the same generation pipeline (circle packing, organic graph, DFS/Prim's/Kruskal's) but renders corridor walls using **Catmull-Rom splines** (converted to cubic Bezier for pdf-lib SVG paths and canvas). Junction arcs are approximated with cubic Bezier curves. All 3 algorithms are available for both Jagged and Curvy. Internal style values: `'jagged'`, `'curvy'`. Maze layout remains `'organic'`; the drawer registry maps by style name.

**UI:** Four top-level style options: Classic | Jagged | Curvy | Square Corners.

**Curve geometry:** Phantom points for Catmull-Rom are the node center + perpendicular offset (halfW); this reuses the miter-point geometry shared via `organic-geometry.js`.

---

## D-008 — Organic style: non-grid graph topology (2026-02-07)

**Context:** Users may want maze layouts that are not grid-aligned. D-007 had introduced "Curvy" as grid + Bezier rendering; DEFERRED_IDEAS listed true organic (non-grid) topology as deferred.

**Decision:** "Organic" is a **maze style** that uses a different topology and generation path: circle packing (deterministic, variable radii) produces an arbitrary graph of touching cells; DFS on that graph carves a perfect maze. Solver and renderer support both grid and organic via a unified maze object (layout discriminator). Same seed → same PDF. The previous "Curvy" style (grid + Bezier rendering) has been removed and replaced by Organic.

**Scope:** Grid styles remain Square and Classic (formerly Rounded). Organic topology is split into Jagged and Curvy sub-styles (see D-014).

---

## D-003 — pdf-lib for PDF generation (2026-01-31)

**Context:** Need vector-first PDF rendering for crisp print output at any DPI.

**Decision:** Use pdf-lib (~250KB, pure JS, excellent vector path support).

**Alternatives considered:** jsPDF (more raster-focused), PDFKit (heavier, Node-oriented).

---

## D-002 — Vanilla JS + Vite (2026-01-31)

**Context:** Spec emphasizes "clean, inspectable demonstration" and minimal tooling.

**Decision:** Use Vanilla JS with Vite for dev/build. No framework.

**Alternatives considered:** React (more boilerplate), Svelte (less common).

---

## D-001 — Prim's algorithm for maze generation (2026-01-31)

**Context:** Need a deterministic perfect-maze algorithm. Different algorithms produce different maze characteristics.

**Decision:** Use Prim's algorithm for all age ranges in v0. Prim's creates mazes with short branching dead-ends, which are more intuitive and forgiving for younger children.

**Update:** Recursive Backtracker (DFS) and Kruskal's are available as alternative algorithms, selectable via `config.algorithm: 'recursive-backtracker'` or `'kruskal'`. Default remains `'prim'`. Same seed and algorithm yield the same maze (deterministic). Kruskal's produces a different "twisty" character; all three are used by the algorithm randomizer for older-age multi-maze packs.

**Future consideration:** Map algorithms to age bands (e.g. Recursive Backtracker for younger, Prim for older) for age-appropriate challenge (see DEFERRED_IDEAS.md). Age ranges in v0: 3, 4–5, 6–8, 9–11, 12–14, 15–17, 18+ (label: Epic Adventure).
