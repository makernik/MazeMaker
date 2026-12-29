---
name: Playable passages and expedition
overview: Repair tree generation before extending interactive play and preserve the family print workflow.
todos: []
isProject: false
---

# Plan for MazeMaker

**Status:** done
**Last updated:** 2026-12-28
**Owner:** Codex
**Related:** D-030 through D-035, based on 63e260d

## Scope

The owner requested development in the order of the foundation review. Deliver a playable branch with one example of each mechanic and a printable road-trip packet. Keep all progress local to the session. No deployment, accounts, scoring economy, external assets or printable globe.

## Expected file tree

- `src/maze/` for room constraints, passage graph, grid crossings and sphere design
- `src/play/` for movement, session, controls and drawing
- `src/pdf/`, `src/print/`, `src/main.js`, `src/index.html`, `src/settings/`, `src/styles/` for print and controls
- `tests/`, `e2e/`, `docs/DECISIONS.md`, README and this plan

## Checkpoints

- C0 • Baseline recorded in the review. Build and 8 browser tests passed. Unit suite 323/325 with PDF timestamp drift and a Sphere test timeout. Squares produced 1,111 trees in 3,500 cases.
- C1 • Restore Squares and packet invariants. Test the known failures and verify the expanded graph.
- C2 • Keep Sphere trace geometry on the globe and replace board and session together. Reproduce Medium to Easy and test style changes.
- C3 • Share the directed traversal of undirected passages across validation, solving, movement and hints. Separate a legal win from route selection.
- C4 • Prove overpasses on the printable grid and intentional alternate paths in opt-in Sphere play.
- C5 • Add discovery, navigation assistance, then a single reversible hazard. Keep prints free of session information.
- C6 • Verify the standalone offline game on a local file URL and review the road trip packet. Run the fast graph checks on pull requests.

## Validation

Run focused Vitest and fixed seed sweeps between changes, then npm test, npm run build and the Playwright suite. Inspect the phone and desktop layouts, exercise an actual solve and parse a multi-page PDF. Require connected trees for printed boards and solvable alternative routes for the optional game. No release from this branch.

## Risks and assumptions

The original v0 constraints describe traditional mazes. Keep those defaults in place. The owner explicitly requested development of the reviewed features. Only the optional Sphere game may contain loops. Entry into that mode is a deliberate choice and stays in memory. Revisit placement and mobile controls on real hardware before a release.

## Validation log

- C1 complete. 162 focused tests passed and `node scripts/check-squares.mjs` certified 3,500 expanded boards. Sharing the passage graph with Play was necessary here to remove the outer-only shortcut. Traditional wins still use the prior trace logic until C3.
- C2 complete. All 38 focused tests and five Sphere browser checks passed, including the Medium to Easy regression. Batched the static walls and stopped idle drawing. Clearance ran inside the original timeout.
- C3 complete. All 46 focused tests passed, including both paths through a diamond and illegal moves. Drags, taps, replay and tap-ahead share stepTrace.
- C4a complete. All 18 bridge and pack tests passed. Checked a six-page sample at Medium, revised the bridge corners and kept a visible tip on the legal lane. Road trip mix is optional under D-033.
- C4b complete. All 21 route and Sphere play tests passed. At each supported frequency, removing the new passage exactly recovered the original tree. A side loop alone cannot meet the required distance change.
- C5 complete. The suite passed 360 unit tests. All 11 Chromium tests passed with software WebGL, including a first beacon, wall restyle, reset and a phone-size mixed download. All 400 full walks in `node scripts/check-expedition.mjs` finished safely. An additional Chromium solve took 76 moves on seed -1154427622. Desktop and narrow screen inspection led to a full-width progress strip, visible end arrows and a smaller level selector. No physical phone or printer was used.
- C6 complete locally. The 106 fast checks, web build and portable build passed. Reviewed all six Medium print pages. A separate 390px touch emulation opened the single file with storage and networking disabled, recorded a move on Sphere and downloaded ten mixed pages without requests to a server. Keep the Vite chunk size warning in view for web delivery.
