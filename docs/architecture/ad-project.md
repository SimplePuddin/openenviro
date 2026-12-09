# V8 AD project and portable replay

Status: conceptual engineering screening, not an independently reviewed design. V8 wraps a complete V7 project and one explicit daily AD source. The existing V1–V7 bytes and all accepted scientific engine identities remain unchanged. It is not a UI or SDK publication claim.

## Data contract

- Archive version: **8**, scope `connected-city-ad-v1`; document `kind: openenviro-ad-project`, `schemaVersion: 1`.
- The `model` identity binds the V8 source, V7 project identity, accepted AD identity and archive codec contracts. See `tools/projects/ad_contract.json` for the current fingerprint and canonical LF source hashes.
- `mrf`: complete V7 document, including its material, municipal, fleet, landfill, gas and optional water records.
- `ad`: either `null` (MISSING_INPUT), `{kind: "manual", input: AdInput}` (all quantities explicitly declared), or `{kind: "mrf-terminal", streamKey, declarations, settings}`. The latter accepts no second MRF process snapshot and no implicit feed composition. The declarations are in exact component order, with an explicit fraction for each component and declared VS, degradability, conversion, CHONS and source. `settings` is the accepted AD input without `feeds`.
- `provenance`: `{ad: {status, note}}`; status is SYNTHETIC, EDITED_ASSUMPTIONS or HISTORICAL_REFERENCE. Source declarations are not verified measurements.

Every replay freshly evaluates the V7 scope. A missing or invalid upstream scope blocks AD and exposes upstream issues. For linked AD, it derives the terminal mass and composition from the actual V7 result and calls the accepted MRF-to-AD adapter. A represented-period mass in tonnes is converted to kg/day by 1000 / represented days. No feed is inferred from population, inferred BMP or a market price. The existing conservative biochemical inventory constraints still apply.

A positive AD route is rejected if the selected terminal stream is also assigned to landfill in the declared V7 annual alternative or has any positively marketed product mass. This intentionally conservative rule does not auto-adjust existing allocations. Zero routing does not claim diversion. Manual AD is explicitly independent of city mass. The annual landfill alternative and V7 product valuation are not recalculated as an integrated plant total; AD is separately reported as daily wet mass, reactor sizing, ideal dry gas, methane management, energy and digestate partitions. No annual AD credit, combined revenue, downstream digestate treatment, field kinetics or global plant balance is claimed. V7's own warnings still describe its original MRF-only scope.

## Envelope and security

Use the existing strict three-entry STORE envelope: `manifest.json`, `project.json`, `results.json`. CRC32, exact SHA-256 and sizes, bounded UTF-8 JSON (512 KiB per part, depth 24, 50,000 nodes), total archive 1 MiB, exact schema and numerical replay (absolute tolerance 1e-7, relative 1e-10) are enforced. Files are never extracted or executed. Oversized documents/results fail rather than omit data. Verification is not a signature or evidence of external scientific validity. The V8 reader explicitly dispatches to the unchanged V1–V7 readers; V7 is required for attachment. Cross-language writers can have different numerical lexemes and byte hashes but must reproduce the same finite results within the declared tolerance.

## Local CLI

All commands use the repository's local Node.js 24+ and Python environment. Both CLIs support `validate` (V8 JSON status), `pack` (V8 JSON to new archive), `attach` (verified V7 archive plus explicit settings), `inspect` (V1–V8), and `replay` (V1–V8). `attach` settings is an exact JSON object with fields `ad` and `provenance` from the contract above. Existing files are never overwritten; there is no network or extraction. `pack` and `attach` require explicit `--out` ending in `.openenviro`; incomplete drafts require `--allow-draft`; invalid calculations cannot be exported by CLI. A successful integrity inspection may legitimately show MISSING_INPUT or INVALID, not READY. Larger combined inspection outputs that exceed the shared JSON limit are refused.

```text
node tools/projects/ad_project_cli.mjs inspect data/mrf/mrf-teaching.openenviro
node tools/projects/ad_project_cli.mjs attach base.openenviro --settings ad-settings.json --out new-ad.openenviro
python tools/projects/ad_archive.py replay new-ad.openenviro
python tools/projects/verify_ad_project.py --out ../v8-evidence.json
```

See the [AD model](../models/anaerobic-digestion.md) and [MRF project](mrf-project.md) for source assumptions. V8 includes a separate portable HTML workbench. It is not installed as a main PWA route and V8 files are not opened by the unchanged main PWA reader. The unified Connect catalog, Skill and public registry versions are unchanged in this slice.

## Portable workbench

The native installer compiles the existing project graph and creates `OpenEnviro_AD_V8.html` in its external evidence folder. This single offline file uses the same numerical and archive modules, with no network or persistent application storage. Open a verified V7/V8 copy, inspect terminal stream inventory, edit explicit AD settings and provenance JSON, apply to the draft, calculate and download a new V8 archive or result JSON. A V7 file opens with missing AD settings, never synthetic defaults. The two explicitly labeled synthetic examples are separate copies. Draft undo is bounded to one previous document; unapplied edits invalidate results and cannot be downloaded. The UI has TR/EN/DE labels; detailed source fields, status codes and numerical results keep their stable machine-readable names. It is not a general project-history engine. Native Chromium tests are required before acceptance. No main PWA bytes or offline shell limits are changed.

```text
node tools/ad/build_project_workbench.mjs . ../OpenEnviro_AD_V8.html
node --experimental-vm-modules tools/ad/verify_embedded_workbench.mjs ../OpenEnviro_AD_V8.html
node tools/ad/verify_project_workbench.mjs ../OpenEnviro_AD_V8.html ../v8-browser-evidence
```

The embedded VM check executes the actual module graph; it is not a DOM/browser check. The Windows installer also runs the distinct real offline browser gate, in addition to all preceding product gates.
