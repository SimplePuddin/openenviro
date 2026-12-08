# V4 connected transport archives

The `.openenviro` transport archive adds complete independent HCS, SCS and transfer settings to an unchanged nested operations document. It uses manifest version **4**, scope `connected-city-transport-v1`, and numerical model `connected-transport-v1`. See [transport-project.md](transport-project.md) for input, load and flow semantics.

## Format and compatibility

The archive retains the existing bounded ZIP STORE format with exactly three UTF-8 JSON entries:

| Entry | Purpose |
| --- | --- |
| `manifest.json` | Version, scope, encoding, compression, result tolerances and SHA-256/byte counts |
| `project.json` | Strict `TransportProject` input record |
| `results.json` | Fresh complete replay status, issues and nullable result |

The archive limit remains **1 MiB**, with at most **512 KiB per entry**. There is no extraction step and no network access. The shared decoder continues to reject unsupported names, duplicates, CRC errors, truncation, unsafe JSON and unsupported archive structures before model replay. This is integrity and reproducibility checking, not a digital signature or independent validation of user assumptions.

| Archive version | Existing scope | Handling |
| --- | --- | --- |
| 1 | Shared city project | Existing city reader remains unchanged |
| 2 | Connected engineering | New connected dispatcher delegates to the unchanged reader |
| 3 | Connected operations | New connected dispatcher delegates to the unchanged reader |
| 4 | Connected transport | New strict transport reader |

`inspectTransportConnectedArchive` dispatches v4 and delegates v2/v3 to the original connected dispatcher. Old v1/v2/v3 formats, fixtures, result semantics, source identities and original reader implementations are preserved. A v4 document is never silently reinterpreted as a v3 operations document. The three independent routes are present only when the transport wrapper is used.

## Verification sequence

`encodeTransportArchive` parses and copies inputs, computes a fresh replay, writes strict JSON, records byte counts and SHA-256 hashes, then uses the shared bounded STORE encoder. It saves no previously displayed result.

`inspectTransportArchive` verifies the bounded archive, exact manifest keys, version/scope, encoding/compression, pinned result policy, entry order/count, bytes and hashes. It then parses the input against the current numerical identity and independently replays all required stages. Stored results must agree structurally and numerically; the absolute tolerance is `1e-7` and the relative tolerance is `1e-10`. Units, strings, nulls, booleans, row availability and status are compared exactly. Rehashing a modified results file cannot make a false numerical result pass.

A successful inspection returns `integrity: 'CHECKED'` and `resultStatus: 'REPRODUCED'` alongside the document and replay. `REPRODUCED` does not imply `READY`: missing-input and invalid-calculation records can be faithfully reproduced with `result: null`. An infeasible route can validly remain `READY` with explicit infeasibility in its solver result.

The self-contained [JSON schema](../schemas/openenviro-transport-project-v1.schema.json) embeds the unchanged operations structure with local references. It documents structural requirements; runtime validation additionally enforces finite IEEE754 numbers, UTF-16 limits, exact plain objects, inactive-load canonicalization and safe SCS counts. The Python contract is `tools/projects/transport_contract.json`.

## Offline Python CLI

Use the repository's Python environment after installing the local SDK and its normal prerequisites. The CLI reuses the existing Python numerical solvers and existing bounded archive infrastructure.

```sh
python tools/projects/transport_archive.py validate data/transport/transport-teaching.openenviro
python tools/projects/transport_archive.py inspect data/transport/transport-analytic.openenviro
python tools/projects/transport_archive.py replay data/transport/transport-analytic.openenviro --out transport-result.json
python tools/projects/transport_archive.py pack data/transport/transport-analytic.json --out transport-copy.openenviro
```

`inspect` and `validate` return the verified project/model identity, integrity/result status and calculation status. `replay` returns the full recomputed replay. `pack` requires a new output ending in `.openenviro`. All output files use exclusive creation and never overwrite an existing path. Inputs are bounded before reading. Errors return a structured error and exit status `2`.

## Cross-language acceptance

```sh
node --test packages/core/tests/transportProject.test.ts packages/core/tests/transportArchive.test.ts
python -B -m unittest discover -s tools/projects -p test_transport_archive.py
python -B tools/projects/verify_transport_archive.py --out transport-evidence.json
```

The verifier runs the 26 Python contract/archive tests, creates all 38 TypeScript vectors, inspects and repacks each archive in Python, then inspects every Python archive in TypeScript. The expected ID-to-calculation-status map is a literal `EXPECTED` constant, independently readable by the package installer. The report records the model, scopes, directions, test counts, pinned tolerances, each case's status, SHA-256 and archive byte count. A report is written only after both directions and the complete expected case set pass.

The representative maximum case retains 200 rows each for waste, landfill, phases and stress; 400 gas rows; 30 network zones; 12 compost feeds; all route settings; all 18 flow rows; and maximum route notes. The TypeScript archive is 312,770 bytes: 34,923 input bytes and 277,083 result bytes plus manifest/ZIP overhead. No horizon rows are dropped and no size limit is raised. Python JSON formatting can produce a different archive hash/byte count while the complete records still reproduce within the pinned tolerances.

`data/transport/transport-teaching.*` contains the synthetic teaching wrapper. `data/transport/transport-analytic.*` contains the independently hand-checkable route benchmark. Both formats include their JSON input and `.openenviro` archive. Regenerate them after an intentional identity update with:

```sh
node tools/projects/transport_fixtures.mjs examples data/transport
```

The identity, contract, schema, fixtures and acceptance evidence must be updated coherently. Altering old solver files or relaxing old archive limits is outside this feature's scope.
