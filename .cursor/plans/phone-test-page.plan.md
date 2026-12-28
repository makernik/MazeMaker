---
name: Phone test page
overview: Publish the reviewed game at /test/ on the existing Pages host and preserve the default game.
todos: []
isProject: false
---

# Phone test page

**Status:** done
**Last updated:** 2026-12-28
**Owner:** Codex
**Related:** D-019, D-028 and PR #18

## Scope and assumptions

The owner requested a link that opens on a phone. The test page is publicly accessible. Ask search engines to omit it and label it as a preview. Keep the regular game, its saved level and style, the domain and the Pages deployment environment intact. Do not merge PR #18 or expose a live, moving branch.

## Expected file tree

Only this plan and `.github/workflows/deploy.yml` change on main. The second checkout is temporary. Its Vite output is added to the Pages artifact under `dist/test/`.

## C1 • Publish a fixed preview

Build the existing site unchanged. Check out the reviewed commit from PR #18 separately. Give its copy a distinct preferences key and page title. Compile with `/test/` as the Vite base and keep the custom domain file at the root only. Refuse to overwrite any existing test folder.

## Validation

Compare the original root build before and after adding the test folder. Serve the combined static files at phone size. Verify the root and preview can use different settings across reloads, open Sphere Expedition, download a mixed packet, and confirm all local preview assets load below `/test/`. Check the Pages deployment and the live route.

## Update or remove

To refresh, review the new game commit, change the pinned checkout SHA and rerun the phone checks. To retire the preview, remove the two phone preview steps and publish again. The next Pages artifact will omit the folder. Updating the preview never promotes it to the root.

## C1 validation record

The production and preview inputs matched the two GitHub snapshots. All 56 production files retained their hashes after adding the preview. Chromium touch emulation at 390 × 844 opened Expedition, recorded a move, displayed a hint, and downloaded six Letter pages. The preview remembered Bridges on reload while the root remembered Circular. The Pages run on the deployment commit records the publish result.
