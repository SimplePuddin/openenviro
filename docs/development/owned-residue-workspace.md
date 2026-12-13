# Owned residue storage decision workspace (PR38E-F)

This local, self-contained HTML is generated from exact archive, routing, connected MRF, intake, disposal, AD, compost and residue plan bytes. In the original PR38E-F scope it was local-only. It is not a permit, a waste acceptance determination, a live project edit or an optimized plant design. The upstream design-day process engines and published archives are unchanged.

## Review workflow

The installer generates `OpenEnviro_Residue_Workspace.html` and `Owned_Residue_Example.json` in its evidence directory. Open the HTML without a server. Start a blank alternative or explicitly load the synthetic supplied alternative, declare the source, enter the stored percentages and review. Results are invalidated when an input changes. Switch between English, Turkish and German; export the reviewed plan and report separately. Reopen a canonical exported plan only against the identical source and review again. No network, persistent browser data, automatic transfer or writeback.

Generate a workspace or independent CLI preview for another exact compatible source set using `node tools/facility/owned_residue.mjs workspace` or `preview`, followed by the seven upstream file paths in the order above, the residue plan path, and `--out NEW_FILE`. Use `inspect` with the seven upstream paths to obtain the exact basis and blank declaration. `python -B tools/facility/owned_residue.py inspect` and `preview` independently replay the same contract. Existing output paths are refused.

## Physical boundary

Digestate, provisional compost reaction remainder (not mature compost), bottom ash and captured fly ash are split once by integer parts per million. A remainder is not assumed recovered, safe, sold or disposed. Gas and stack dust cannot be allocated as stored residues. The thermal inert phosphorus inventory is distributed proportionally over inert ash, including emitted dust; this is a screening assumption, not measured ash chemistry. Water, consumed oxygen and thermal dry air already belong to the shared selected design-day mass and six-element balance. No extra unaccounted mass or elemental inventory may be invented.

Combined direct plus secondary wet intake is compared to the declared receiving limit. A missing limit stays unknown, an exceeded limit remains an infeasible preview. Annual storage requires the upstream represented-year repeat and a separate explicit repeat assumption for this alternative, plus declared compacted density (t/m3) for every positive transferred residue. Add direct waste volume and each residue's mass divided by its own density; apply existing cover and reserve fractions. Do not annualize process energy, gas or biological products. No gas/leachate model, legal classification, treatment performance or residue suitability is inferred.

The synthetic example has 34.5 t/day direct storage plus 0.2475 t/day digestate and 0.201 t/day bottom ash. Daily total 34.9485 t/day is below the declared 35 t/day limit; with 365 explicitly repeated days, direct density 0.8, digestate density 1 and bottom ash density 1.3 t/m3, 15% cover and 10% reserve, target airspace is 20,097.557 m3, above the declared 20,000 m3. The daily margin and annual target deficit are separate decisions. This is arithmetic on synthetic assumptions, not measured or certified performance.

## Acceptance

Require previous exact source/test evidence, 42 additive core cases, independent TS/Python 8 accepted and 28 refused cases, 1990 numeric comparisons and 14 CLI checks. New native and Linux/Windows CI real offline browser checks cover review, independent arithmetic, exact download replay, invalid/stale inputs, reopening, three languages/nine layouts and no network. Keep all existing native, SDK, CI, deployment, browser and asset gates. Browser and external scientific acceptance must not be inferred from source or numerical parity.

## PR39A optional hosted candidate

The public catalog gains an explicit **fixed synthetic upstream** example with online opening and standalone download. The separate local CLI remains the way to generate an exact workspace from a different user's compatible upstream inputs. There is no upload of private source files to the public catalog, nor a live project write. The generated synthetic HTML is pinned at 40,351 bytes, SHA-256 `4a1a7acca17f5c2991d112bb4549c2fd20d55933c6e940c5ac9829be62b50134`, independently matched in accepted Windows and Ubuntu SDK artifacts 16678189779 and 16678912477 (eight real offline tasks on each). A new catalog gate requires actual online review, the independent daily 34.9485 t/day and annual 20,097.557 m3 oracle, exact download, blank review state and prior catalog tasks. The unchanged core shell excludes the annex. The existing 1 MiB + 32 KiB optional annex cap still applies. This is a candidate until new native, exact CI and live gates pass.
