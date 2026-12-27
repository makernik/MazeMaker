---
name: Brand M1 tokens fonts favicon lockup
overview: Apply MakerNik brand v1.3.1 tokens, self-hosted fonts, favicon set, and header lockup to MazeMaker without touching generation, PDF, play canvas colors, or later brand PRs.
todos: []
isProject: false
---

# Plan: Brand M1 — tokens, fonts, favicon, and header lockup

**Status:** done  
**Last updated:** 2026-12-27  
**Owner:** agent  
**Related:** makernik/brand `v1.3.1` (`fe9cb4e`)

---

## Overview

Replace MazeMaker’s v0 slate/Fraunces/Inter chrome with the MakerNik identity system: ivory/navy tokens, Space Grotesk + IBM Plex, brand favicons, and the outlined horizontal lockup. Maze generation, PDF export, and play-canvas drawing stay unchanged.

## Scope

**In scope:**

- Color tokens, selection, scrollbar, status, modal/panel translucency in `src/styles/main.css`
- Self-hosted Space Grotesk 500, IBM Plex Sans 400/500, IBM Plex Mono 400; remove Fraunces and Inter
- Panel `h1` at the brand h2 scale; buttons/controls at the `ui` token (IBM Plex Sans 500, 15/20)
- Favicon SVG/ICO, apple-touch icon, `theme-color`
- Header lockup from `horizontal-navy.svg`, 32 px desktop / 28 px mobile, linking to `https://hello.makernik.com`

**Out of scope:**

- Maze generation, solving, pathing
- `src/pdf/**` and B&W PDF export
- Dark mode
- Retired hexagon seal
- PR M2 button restyle / 2 px radius / spacing overhaul
- PR M3 play-mode canvas colors / `tests/play.test.js`
- PR M4 docs: `.cursor/rules/ui_rules.mdc`, `AGENTS.md`, `docs/DECISIONS.md`

---

## Architecture (optional)

Vite `root` is `src`, so the served static directory is `src/public/`. Brand files are stored at the requested `public/` paths and copied into `src/public/` so the build actually ships them. `src/public/CNAME` stays put.

**Files touched:**

- `src/styles/main.css`
- `src/index.html`
- `package.json`, `package-lock.json`
- `public/favicon.svg`, `public/favicon.ico`, `public/apple-touch-icon.png`, `public/brand/horizontal-navy.svg`
- `src/public/` copies of those same assets (Vite publicDir)

**Key interfaces / contracts:**

- Fonts remain bundled via `@fontsource`; no Google Fonts CDN
- Wordmark is the SVG asset only; never live HTML text
- `--color-border` is the decorative hairline `#D0CEC7`; `--color-border-control` is the input/control edge `#6E7276`

---

## Checkpoints

- **C0** — Baseline: `npm test` and `npm run build` on current main
- **C1** — Tokens, fonts, CSS type scale, control borders, status/selection/scrollbar
- **C2** — Favicon set, theme-color, header lockup, Vite-served copies
- **C3** — Tests, build, desktop/mobile screenshots; confirm `src/pdf/**` and generator files are untouched

---

## Validation

**Tests to add/update:**

- None required for M1. Existing suite must pass. Do not edit `tests/play.test.js`.

**Commands to run:**

```bash
npm test
npm run build
git diff --stat -- src/pdf src/maze src/play tests/play.test.js
```

**Pass criteria:**

- Tests and build succeed
- No changes under `src/pdf/`, `src/maze/`, or play canvas color files
- Built `dist/` contains favicon.svg, favicon.ico, apple-touch-icon.png, brand/horizontal-navy.svg
- No Fraunces/Inter packages or Google Fonts requests
- Header lockup image `alt="makernik"` links to `https://hello.makernik.com`

---

## Notes / Risks

- `ui_rules.mdc` still names Fraunces/Inter; that update is PR M4.
- Play canvas ground/wall colors stay at `#FAFAF8` / `#1E293B` until PR M3.
- Duplicate static files in `public/` and `src/public/` are required until Vite `publicDir` is revisited.

---

## Retrospective (fill after checkpoints)

**What worked:**

- ...

**What didn't work:**

- ...

**Gaps identified:**

- ...

**Lessons learned:**

- ...

---

**Validation results (2026-12-27):**
- `npm test`: 21 files, 301 tests passed
- `npm run build`: succeeded; `dist/` contains favicon.svg, favicon.ico, apple-touch-icon.png, brand/horizontal-navy.svg, CNAME
- `npx playwright test`: 4 passed
- Browser: ivory ground `#E9E4DA`, raised panels, Space Grotesk + IBM Plex loaded, lockup 32 px desktop / 28 px mobile, href `https://hello.makernik.com`, copper focus ring
- `src/pdf/**`, `src/maze/**`, `src/play/**`, `tests/play.test.js` unchanged

**What worked:**
- Token swap in `:root` plus control-edge split covered the existing UI without a spacing overhaul
- Copying brand files into `src/public/` made Vite actually serve them

**What didn't work:**
- Repo-root `public/` is not Vite's publicDir because `root` is `src`

**Gaps identified:**
- Play canvas paper remains `#FAFAF8` until PR M3
- UI rules still name Fraunces/Inter until PR M4

**Lessons learned:**
- Brand assets must land in `src/public/` for this Vite layout, even when the requested paths are `public/`

**Next review:** after draft PR review
