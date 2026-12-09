# V5 connected material archives

The material `.openenviro` archive uses manifest version **5**, scope `connected-city-material-v1` and model `connected-material-v1`. It contains an unchanged TransportProject plus the actual physical, six-element/reference and biodegradability settings. [material-project.md](material-project.md) defines the scientific boundaries and live-panel source basis.

## Format, integrity and backward compatibility

The bounded UTF-8 ZIP STORE format remains exactly three entries: `manifest.json`, `project.json` and `results.json`. The manifest records exact format/version/scope, encoding, compression, replay policy and each project/result entry's byte count and SHA-256. Archive limits remain **1 MiB total** and **512 KiB per entry**. No archive is extracted and no network operation is needed for replay.

Encoding parses and copies current inputs, calculates a fresh result and writes the bounded archive. Inspection checks the shared ZIP/CRC/JSON protections, exact manifest, hashes, current model identity and complete independently recomputed output. The absolute numerical tolerance remains `1e-7`, relative tolerance `1e-10`; structure, names, units, source references, booleans and nulls must agree exactly. Correctly rehashing a false material mass, source, dry remainder or ratio does not pass replay.

Success returns `integrity: 'CHECKED'` and `resultStatus: 'REPRODUCED'`. These indicate local integrity and reproducibility, not authorship, source authenticity or independent scientific acceptance. A faithfully reproduced document can have `MISSING_INPUT` or `INVALID` with no result. Calculated zeros and unavailable ratios remain different.

| Version | Scope | Reader |
| --- | --- | --- |
| 1 | Shared city | Existing city reader, unchanged |
| 2 | Connected engineering | Existing reader, delegated unchanged |
| 3 | Connected operations | Existing reader, delegated unchanged |
| 4 | Connected transport | Existing reader, delegated unchanged |
| 5 | Connected selected material | New material reader |

`inspectMaterialConnectedArchive` handles V5 and delegates V2/V3/V4 to the unchanged transport dispatcher. V5 cannot silently pass through an older reader. Old formats, fixtures, identities, numerical solvers and public SDKs are preserved; no migration rewrites an old document as if it had always contained these material settings.

The self-contained [JSON schema](../schemas/openenviro-material-project-v1.schema.json) embeds the entire unchanged transport structure with local references. Runtime additionally enforces exact ordered names across the three arrays, finite IEEE754 results, UTF-16 bounds, dense arrays and plain non-accessor objects. Physical violations are reported by replay, while malformed documents are rejected before calculation.

## Offline CLI

The CLI uses the existing local Python SDK for nested transport/operations and private independent characterization counterparts for the added panels. It does not publish or modify the public SDK.

```sh
python tools/projects/material_archive.py validate data/material/material-teaching.openenviro
python tools/projects/material_archive.py inspect data/material/material-analytic.openenviro
python tools/projects/material_archive.py replay data/material/material-analytic.openenviro --out material-result.json
python tools/projects/material_archive.py pack data/material/material-analytic.json --out material-copy.openenviro
```

`inspect` and `validate` return verified project/model metadata, integrity, reproduction and calculation status. `replay` returns the complete recomputed record. `pack` requires a new `.openenviro` output path. All output files use exclusive creation and never overwrite an existing file; input bytes are bounded before reading. Errors produce a structured error and exit status `2`.

## Acceptance evidence

```sh
node --test packages/core/tests/materialProject.test.ts packages/core/tests/materialArchive.test.ts
python -B -m unittest discover -s tools/projects -p test_material_archive.py
python -B tools/projects/verify_material_archive.py --out material-evidence.json
```

The verifier runs 28 independent Python model/contract/archive tests, creates all 46 TypeScript vectors, checks and repacks them in Python, and verifies every Python archive in TypeScript. `EXPECTED` is a literal ID-to-status map that package tooling can inspect independently. The report includes status, scope, model, test/case counts, both directions, no-network/no-extraction declarations, pinned tolerances and each case's archive hashes and byte counts. Evidence is written only after the entire expected case set and both directions pass.

The cases cover five profiles, the independent 100-tonne benchmark, all six source bindings, all six reference elements, shares zero/one, zero municipal/transfer loads, all-water/all-dry material, uncharacterized/full elemental mass, no/all biodegradability, absent reference/N, nested infeasibility, external additions, missing/invalid upstream controls, each invalid characterization stage, duplicate names, overflowing molar/C:N ratios, Unicode and literal prototype-like labels, and the maximum complete nested project.

The maximum case preserves 200 rows each for waste, landfill, phases and stress; 400 gas rows; 30 fleet zones; 12 compost feeds; all three independent routes; and 30 material components in each input/output table. Maximum material names and notes remain present. Its TypeScript archive is **384,451 bytes**, including **61,490 input bytes** and **322,198 result bytes**, within unchanged archive/entry limits. No horizon row or material component is dropped. Python JSON formatting can yield different bytes and hashes while full records reproduce within the fixed tolerance.

The teaching and analytic examples are committed as paired `.json` and `.openenviro` files under `data/material`. After an intentional coherent identity update, regenerate them with:

```sh
node tools/projects/material_fixtures.mjs examples data/material
```

The new software acceptance does not close the existing scientific reference discrepancy, independent review, real pilot-user, rights or publication requirements. General selective material routing, automatic chemistry coupling and additional plant models remain later work.
