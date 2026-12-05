# M13 — Interactive Engineering Academy validation

**Scope:** M13.01–M13.07, Academy catalog v1, progress schema v1. This is a regression and acceptance plan, not a certificate of professional competence, a facility design approval, or a scientific field-validation study.

## 1. Run the automated checks

From the OpenEnviro repository root, using the project's existing Node.js version:

```cmd
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run build && npm --prefix apps/web run lint
```

Expected test count: **942** (908 previously reported passing plus 34 new M13.07 integration tests). Verify the actual `pass`, `fail`, build and lint results. A targeted run is also available:

```cmd
node --test packages/core/tests/academyIntegration.test.ts
```

The new tests use the actual catalog, session, feedback, progress, scenario library, city workspace and export engines. A shared in-memory implementation of the storage interface replaces browser localStorage. These are headless integration tests; they do not drive React, DOM events, downloads, browser tabs or responsive rendering. The package author ran all 34 new tests and 687 accessible existing tests together successfully; the remaining 221 earlier tests were not available in that environment. Run the complete local suite before marking this milestone verified.

## 2. Reference decisions and expected results

All thresholds and decision ranges are training assumptions. They are not measured site limits or equipment recommendations. Use the mission's own units and ranges.

| Mission | Verified example decisions | Score | Stars | XP |
|---|---|---:|---:|---:|
| Save the City | Recycling 55%; composting of residual 65% | 100 | 3 | 200 |
| Optimize the Fleet | Body volume 16 m3; compaction tenths 25 (factor 2.5) | 90 | 3 | 190 |
| Master the Compost | Wood chips 110 t/day; water 0 t/day | 100 | 3 | 200 |
| Landfill Architect | Base width 600 m; mound height 25 m | 95 | 3 | 195 |
| Methane to Megawatts | Effective collection 90%; generator 3 MW | 99.09 | 3 | 199 |
| Circular City | Recycling 60%; composting of residual 75%; compost rejects 0% | 100 | 3 | 200 |
| **Total** | Six completed missions | **584.09** | **18** | **1184** |

The nominal score scale is 100 per mission, but the catalog-v1 decision grids have lower attainable maxima in three missions. XP is computed from the best passing score (100 + floor(score)), not the sum of all attempts. The maximum level is 7, Academy Fellow (threshold 1150 XP).

To unlock all nine achievements in a clean Academy history, submit the initial unsuccessful Save the City solution twice, then submit each of the six verified examples. The expected state is 8 attempts, 6 successful attempts, 6 completed missions, 18 stars, 1184 XP, 9 achievements, level 7. Replaying any best solution adds a history entry but does not increase XP or stars.

## 3. Manual browser acceptance

Use a separate test browser profile or export the existing Academy progress first. Do not reset real user progress just to perform these checks. Keep a backup of existing city scenarios too. Use the development site at `http://localhost:5173/openenviro/#engineering-academy` or the deployed site after deployment has succeeded.

- [ ] Open the Academy link from the homepage; verify the section and all six mission buttons render.
- [ ] Open all six missions. Check design controls, units, engineering assumptions, objectives, score breakdown and engineering metrics.
- [ ] Change Save the City decisions, select a different mission and return. Verify that the draft persists during this page session.
- [ ] Reveal hints 1, 2 and 3; apply an available worked example. Verify that no history entry is created until Submit is pressed. A perfect solution may not offer another example.
- [ ] Submit the initial Save the City solution twice on a clean test profile. Expect two failed attempts and zero XP; neither submission earns stars.
- [ ] Enter and submit the six verified examples above. Verify the mission history, all nine achievements and the final rank against the expected state in section 2.
- [ ] Submit a previously completed best solution again. Verify attempt count increases but XP, stars and achievements are unchanged.
- [ ] Refresh the page. Verify saved attempts and derived progress persist. Unsaved drafts are deliberately not persisted.
- [ ] Export a JSON backup. Verify it contains schemaVersion, catalogVersion and attempts (decisions, mission ID, timestamp and hint level), not stored grades or XP.
- [ ] In the test profile only, reset progress after confirming; verify zero attempts, stars and XP. Restore the backup using Confirm replacement; verify the entire history and career return.
- [ ] Select a valid backup, cancel replacement and verify current history is unchanged.
- [ ] Select malformed JSON (for example a file containing only `{`) and verify an error appears without changing saved progress.
- [ ] Open two tabs on the same origin. Submit in tab A. Verify tab B reports a changed record and blocks stale writes until Reload saved progress. This is a best-effort stale-tab guard, not atomic locking across tabs.
- [ ] In Connected City, apply a custom scenario and save it. Complete an Academy mission and return to the city dashboard. Verify city inputs, saved records and outputs are unchanged. Conversely, editing the city must not change Academy reference assumptions or history.
- [ ] Verify keyboard operation (Tab, arrow keys, Enter/Space), labels and focus indicators; check narrow/mobile widths and absence of horizontal clipping.
- [ ] Check DevTools Console for unexpected errors while submitting, switching missions, restoring a backup and returning to the city workspace.

Manual checks remain open until performed in a real browser. Browser localStorage is origin- and profile-specific: localhost and GitHub Pages do not share records, and clearing site data removes saved progress.

## 4. Automated coverage added in M13.07

- 18 per-mission tests: initial failure -> improvement -> save -> reload; mentor/manual replay equivalence; draft switching and restart isolation.
- 16 cross-system tests: graduation, repeated completion, later failures, completion order, personal best, backup portability, reset/restore, malformed backups, stale backup confirmation, storage quota errors, 500-attempt cap, real city library/workspace/export isolation in both directions, and independent persistence keys.

## 5. Performance follow-up

The M13.06 local screenshot reported the main minified JS chunk at 536.61 kB (154.60 kB gzip), above the Vite 500 kB warning threshold. It showed asset generation and a size warning but not the final build or lint lines. This warning alone does not establish a build failure. Verify successful completion separately.

Track as a release optimization item: measure initial load and split heavy feature entry points (for example Academy) via dynamic imports/lazy loading with a usable loading state. Merely raising the warning threshold does not reduce the bundle. Preserve all section links, especially direct `#engineering-academy` navigation, when adding lazy loading. Check first load, navigation, production asset URLs, browser console, and CI before declaring the optimization complete. No production code is changed in M13.07.

## 6. Commit and release gate

Only after the automated and relevant manual checks have succeeded, inspect `git status --short` and `git diff --stat`. Commit intended Academy changes and this validation document, then push and check GitHub Actions and the deployed app. Do not claim real-world engineering certification or full browser automation on the basis of headless tests.
