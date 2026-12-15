# PR42B FIX1 — Portable Studio profile and annual study bridge (candidate)

## Use the workflow

1. Open Decision Studio, Facility cost planning. Enter complete facility assumptions for the **applied** city, then select **Export for annual study**. The `.oeprofile.json` contains only the same validated city document and the 17 raw facility inputs; it is not a model result, permission or automatic project update. It is a private local file; do not publish user profiles.
2. Use Node 24 and a separate Python 3.13 virtual environment with NumPy 2.3.5 and SciPy 1.17.0. The existing unified gate installs these pinned solver packages in an isolated environment for validation. For personal use create a separate venv with those packages (explicit installation, no solver network access). From the repo root, with that interpreter active:

   ```cmd
   python -B tools/science/profile/run.py prepare --profile "%USERPROFILE%\Downloads\openenviro-facility.oeprofile.json" --out "%USERPROFILE%\Downloads\OE_Annual_Review"
   ```

   The new directory contains exact profile bytes, a fresh V1 archive replayed from the captured city, `review-guide.html`, and an explicitly **unapproved** `review-input.json`. If retaining an already exported V1 archive is important, add `--archive path-to-file.openenviro`; it must replay to the exact same project document. The guide explains which fields must be reviewed; this increment does not yet provide a full visual scientific editor. Open `review-input.json` in an editor, review all inputs, provide the missing price conversion, process and storage costs, notes and confirmation. The synthetic teaching template is not calibrated site data. The profile itself must be explicitly synthetic for this bounded study; declared profiles are not silently relabelled.
3. Run with the exact prepared profile and archive, and the reviewed JSON file:

   ```cmd
   python -B tools/science/profile/run.py run --profile "%USERPROFILE%\Downloads\OE_Annual_Review\profile.oeprofile.json" --archive "%USERPROFILE%\Downloads\OE_Annual_Review\baseline.openenviro" --review "%USERPROFILE%\Downloads\OE_Annual_Review\review-input.json" --out "%USERPROFILE%\Downloads\OE_Annual_Results"
   ```

   Choose unused directories outside the repo. On PREVIEW, open `study/review.html`; exact profile, review, archive, source-bound binding, CSV, JSON and GeoJSON stay together. On BLOCKED, no pretend plan or report is emitted; inspect `blocked.json`. No live write path exists. For a fully specified synthetic demonstration use `python -B tools/science/profile/example.py --out ../OE-profile-example` in the same solver environment. The installer additionally keeps `unified-gate/profile-example.zip` from the fresh accepted fixture.

## Engineering boundary

- The source profile is validated by the same TypeScript `parseFacilityProfile` and `facilityNumbers` used in the live Studio; annual waste comes from a replayed V1 archive and independently checked Python schedule. Exact original profile bytes are preserved. Optional V1 input is accepted only when its replayed city equals the complete profile base (not just ID or revision).
- The new horizon is the archive's service horizon, not the old financial horizon. Both are recorded. Convert monetary fields from the Studio design-year real EUR to the annual start-year real EUR using the explicitly reviewed factor and note; identical price year requires multiplier one. Capacity, distances, yield, investment and fixed costs, freight rate, product sale price, budget, landfill ceiling and discount are mapped with their explicit units. The old direct/sorting variable costs may include residue disposal. They are recorded as provenance, never added to the new network. Instead require separate start-year process and storage fees with a review note. This is a distinct counterfactual, not guaranteed cost equivalence.
- Source, material, route, gas/water/energy, renewal, residual value and finite stress assumptions are explicit synthetic inputs. Mechanical product share cannot exceed target material share. The accepted PR42A physical and solver contracts retain their limits. No measured assumptions, complete LCA, biological/thermal process coupling, probability of failure, permit or investment assurance is inferred.
- The UI remains in the existing Studio and does not add an annual solver bundle or change project persistence. Keep all prior 248 browser checks, 4033 TypeScript identities, full SDK gates, 27 layouts and seven Studio screenshots. Require 33 controller cases, 24 evidence tests and 21 additive Studio tasks, including exact online/offline file downloads. Existing capacity budgets and PR40C minimum 10,000-byte saving remain mandatory; if exceeded, stop before full native SDK.
- The unified gate preserves 42 Node, nine Python optimizer cases and PR42A's 29 science cases, adds ten exact bridge tests and independently verifies the synthetic 25-year example's exact profile/archive, input mapping, eight optimum records, ten stresses, 25 CSV rows, mass, cost and water closure and source-bound reports. Source changes, result tampering and stale review must fail. Existing external reference discrepancy and acceptance blockers are unchanged.

Preparation used actual Node 22.16.0 type stripping and pinned NumPy/SciPy under Python 3.13.5. The locked production build could not be executed due to unavailable npm cache dependencies; real Node24 Windows/Linux browser and full exact CI/native/Pages acceptance remain mandatory. No measured new production capacity or rendered UI claim is made until those gates pass.

FIX1: the first native PR42B attempt passed all eight profile cases but failed the bundle checksum inventory. Windows Path ordering case-folds the nested `study/SHA256SUMS` member; the verifier deliberately sorts literal ZIP member names. The writer now uses that same case-sensitive relative POSIX string ordering and LF bytes on both platforms. Two new regressions cover nested manifest ordering under the Windows comparator and file/directory prefix ordering; both fail the original writer. The verifier, prior models, source binding and all mandatory gates remain unchanged. The two path tests also run directly after the candidate source snapshot, before dependency installation and the full detached solver gate.

## Visual local review (PR42C candidate)

The optional [Scientific Studio](PR42C_SCIENTIFIC_STUDIO.md) consumes the same portable profile contract, with reviewed fields and scenario reports instead of hand-editing input JSON. The PR42C installer prints its local launcher after gated synchronization; the hosted Decision Studio remains unchanged.
