# Material routing studio (accepted PR31B)

The accepted PR31A preview binds one complete replayable V5 material archive to explicit component routing shares. PR31B exposes that calculation through a separate single-file HTML editor. The Node CLI and the studio use the same portable JavaScript calculation and archive replay; the Python implementation remains independent. Existing source CLI behavior and cross-language parity gates remain mandatory.

## Use

Download `OpenEnviro_Material_Routing_Studio.html` from the native installer evidence directory or matching successful `material-routing-studio-*` SDK artifact. Open the saved HTML in a modern Chromium browser. No account, server, external scripts, automatic caching or storage is required. SDK Readiness #105 artifacts (Windows 16563878184, Ubuntu 16565610405) contain byte-identical 465,396-byte HTML with SHA-256 `d487a1b26387aa08df5f93910241e8225056d4262cc0c4e8313ee675618896c9` and 15 successful real browser checks each. PR31C adds this exact HTML to the [optional catalog](hosted-studio-catalog.md) after candidate acceptance; the main PWA remains unchanged.

1. Select a complete V5 `.openenviro` material project (up to 1 MiB), or explicitly choose the synthetic worked example. The editor verifies replay before enabling inputs. No arbitrary V1–V9 conversion, implicit source, or overlapping fleet service flow.
2. Add or remove up to sixteen unique destination IDs. Assign a boundary type: facility inlet, disposal, other boundary, or unresolved. A facility inlet is not successful treatment or recovery. No automatic allocation is inferred for a real imported archive.
3. Enter percentages for every component and destination, including explicit zeros. Each row must total 100% within the accepted fraction tolerance; decimal point and comma are accepted, not grouping. An existing JSON routing plan (up to 512 KiB) can be loaded only when its exact source basis matches. Import verifies the plan; the user reviews and recalculates. Re-serialization can change the plan's byte hash, which is recorded in the new report.
4. Calculate the read-only preview. Review wet, water, dry and unresolved mass in tonnes/day, plus each destination's element, uncharacterized and biodegradability vectors. The latter two dry-mass views are parallel rather than additive. Editing invalidates prior results and disables exports. Save both the explicit plan and the calculated report, keeping the original archive for replay. The original project is never changed.

The synthetic hand-check is 100 t/day selected waste, 32 t/day water and 68 t/day dry matter: 65 inlet, 25 disposal and 10 unresolved. The example is not a recommended process design. No capacity, transformation, annualization, recovery, regulatory suitability or external scientific validation is established by this calculation.

## Verification

Use the locked TypeScript tooling and existing standalone import-map renderer. The new file has a separate 1 MiB cap; the accepted PWA and hosted annex retain exact byte gates. The source tests check explicit numeric grammar, invalid rows, destination identity, digest/replay and preserved vectors. Embedded-module verification checks the real generated HTML calculation against independent expected totals. Both SDK OS jobs and the native installer require real file-based offline Chromium browser interactions: explicit example, archive and plan import, manual editor, invalidation, invalid inputs, actual downloaded bytes and report replay, three languages/three viewport widths, 44 px visible controls and no HTTP requests or uncaught exceptions. Failure evidence includes startup diagnostics and layout measurements. Preparation evidence is not a CI or deployment receipt; the browser test is scripted, not an external human study.

## PR32A candidate: reference and alternative

See [same-project routing decisions](material-routing-decision.md). The existing material studio gains a reference slot and a replayable comparison; the accepted routing engine and individual plan/report downloads are unchanged. This candidate is not accepted until the exact OS/browser and deployment gates pass.
