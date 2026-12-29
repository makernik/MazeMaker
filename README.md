# Printable Maze Generator

**Live:** https://maze.makernik.com

Local, offline, print-first maze packs for kids.

## What This Is

A small web app that opens on a maze you can play. Choose a level and style, then open Print for a PDF pack. The game and PDF generator run in the browser.

## Quick Start

```bash
npm install
npm run dev
```

Open http://localhost:5173 in your browser. A maze is ready to trace. Open **Print**, then click **Generate Printable PDF**, and the pack downloads.

### Offline copy

Run `npm run build:offline`, then open `dist-offline/MazeMaker.html` in a browser. This single file contains the game, PDF generator, fonts and licenses. It is larger than the web page's initial download because it includes Sphere. The normal web build still loads 3D code only when needed.

## Commands

| Command | Description |
|--------|-------------|
| `npm run dev` | Start dev server (http://localhost:5173) |
| `npm run build` | Production build → `dist/` |
| `npm run preview` | Serve production build locally |
| `npm run test` | Run unit tests (Vitest) |
| `npm run test:graphs` | Fast checks for passages, gameplay and printable packets |
| `node scripts/check-squares.mjs` | Check 3,500 room layouts across seven levels |
| `node scripts/check-expedition.mjs` | Compare difficulty across seven levels and complete 700 seeded expeditions using safe moves |
| `npm run test:watch` | Unit tests in watch mode |
| `npm run test:e2e` | E2E smoke tests (Playwright; starts dev server). First time: `npx playwright install chromium` |

## Play and print

- Play starts on Easy and Classic. Changing the level or style generates a new board. **Start over** clears the current attempt and **New maze** changes the seed.
- **Bridges** has two straight lanes at each crossing. Go horizontally over the deck or vertically beneath it. The blue line follows legal moves. You can pause or back up on either lane.
- **Print** makes a black-and-white US Letter packet of 1–10 puzzles, one per page. Keep the current maze on page one without the ink or hints. Select **Road trip mix** to cycle through Classic, Bridges, Circular, Squares, Jagged and Curvy beginning with your selected style. Use six pages for one of each. Every printable maze has one solution.
- **Sphere** requires WebGL 2 and is play-only. Start at the navy pin and reach the green pin. In **Auto**, draw from your current spot or tap along a corridor. Lift near the edge to bring the path back to center. Drag elsewhere to spin, pinch to zoom, and use **Find me** to recenter. Tap **Auto** to cycle through Draw and Spin for manual control.
- **Sphere options** let you compare styles on the same board. **Curved** rounds the walls, trail and hints. Turn **Raised** off for a flat finish without shadows. Both controls preserve your position and camera angle. When the goal is out of sight, a marker points toward the green pin or the next gold beacon. Use **Hint** for a route through the corridors.
- **Expedition** adds a second route and three gold beacons. Collect them in any order before reaching the green pin. The copper path shows your current route. Teal marks explored passages. A single red cross returns you to your most recent beacon or Start, then disarms. **Hint** guides you toward an unlit beacon or the finish, avoiding the active trap. **Start over** resets the map, beacons and trap.

## Development notes

See decisions D-030 through D-039 in [the decision log](docs/DECISIONS.md). Generation, validation, hints and movement share the passage graph in `src/maze/passages.js`. A physical location can represent multiple cells, as on a bridge. Every move must follow an open passage. The recommended solution is a hint, and any legal arrival that meets the objectives wins. The repaired Squares generator can produce different boards for older seeds.

Sphere uses four board sizes. Intro, Challenging and Epic Adventure now select among five seeded trees using solution length, wrong turns and dead-end depth. Those three levels can produce different boards for older seeds. The score describes the standard maze before Expedition adds a shortcut. Two levels can still pick the same board for a particular seed.

## Debug Mode

Hidden mode for tuning and technical review. **Not** for end users.

- **Toggle:** `Ctrl+Shift+D` or open the app with `?debug=1` in the URL.
- **Shows:** Seed (read-only), grid dimensions, cell size, line thickness. The canvas is the playable maze, so the preview-seed field does not redraw it. Solver path is drawn on the PDF when debug is on and “Show solution” is checked. **"1 of each level"** generates one maze per difficulty level with the selected style. **"1 of each algorithm"** generates one maze per supported algorithm at the selected level. Bridges uses constrained Kruskal only. Those debug packs do not replace page 1 with the on-screen maze.
- Quantity defaults to 1 when you enable debug. Change it with the slider in the print sheet.

**Version:** Release version is in `package.json` (`version`). v0 scope is complete; see `docs/V0_REVIEW.md` for release readiness.

## Key Design Choices

- **Print-first:** PDF output, safe margins, black & white.
- The standard game and all printable mazes are trees. Expedition adds one alternate route on the globe.
- **Level and style only:** Those two choices are stored in `localStorage`. Seeds, strokes, and mazes are not.
- The offline build runs locally without a server or account.
- **Deterministic:** Same parameters + seed → same maze and PDF.

## Tech Stack

- **Frontend:** Vanilla JS, Vite
- **PDF:** pdf-lib (vector output); preview uses canvas drawers (same layout math as PDF)
- **Maze:** Prim's (grid), DFS/Prim's/Kruskal's (organic); seeded PRNG (Mulberry32)
- **Tests:** Vitest (unit), Playwright (E2E)

## Project Structure

```
src/
  main.js           # App entry, UI wiring, live preview canvas
  index.html
  maze/             # Generator (Prim's, organic DFS), grid/organic, solver (BFS)
  play/             # Tracing, discovery, 2D and 3D controls
  print/            # Pack selection and style rotation
  pdf/              # Renderer, layout, drawers (PDF + canvas for preview)
  themes/           # Shape/animal decorations (corner icons; theme UI currently hidden)
  utils/            # RNG, constants (difficulty presets)
  styles/
tests/              # Unit tests
e2e/                # Playwright E2E tests
docs/               # DECISIONS.md, DEFERRED_IDEAS.md, Unused.md
```

## License

Free for personal use. Non-commercial. Attribution encouraged.

## Author

Nik Chaphalkar — [makernik.com](https://makernik.com)
