# Connected operations archive and offline CLI

The operations archive is an explicit extension of the [connected engineering project](engineering-project.md). It adds the current multi-zone fleet network, fleet economics, compost recipe, theoretical aeration and facility settings. Its manifest uses version **3** and scope **`connected-city-operations-v1`**. The document has kind `openenviro-operations-project`, schema version 1 and numerical model `connected-operations-v1`. The embedded engineering document retains its own unchanged model identity. See the [operations model contract](operations-project.md) and [live workspace](operations-workspace.md).

## Files and limits

The same bounded STORE ZIP container holds exactly `manifest.json`, `project.json` and `results.json`. Existing CRC, SHA-256, strict UTF-8/JSON, exact field sets and duplicate-entry checks apply. Archives are at most 1 MiB and each part at most 512 KiB; reading never extracts archive entries to disk or fetches a source URL. A valid archive must reproduce the complete stored result within absolute tolerance `1e-7` plus relative tolerance `1e-10`. Statuses, names, field sets, units, warnings and flow-basis strings must match exactly. Integrity and reproduction are not source authentication or scientific certification.

Version-1 shared-city archives and version-2 engineering archives retain their original readers and contracts. The connected dialog dispatches only v2/v3 manifests to their matching strict reader. It does not reinterpret an older archive as an operations project, fill in omitted assumptions or update an older result with fabricated inputs.

The result includes all bounded annual engineering tables and the complete operations result for the explicitly selected design year. It does not pretend to provide a new annual fleet/compost forecast. At the maximum supported 200 intake years, 200 post-closure years, 30 service zones and 12 feed materials, all supported rows are retained; the acceptance fixture verifies the hard size limits without truncation.

## What the daily flows mean

Fleet service load is generated municipal waste before policy allocation. Direct delivery and transfer load partition this one service load. Collection and transfer costs are both charged where applicable; their service tonnages are not added as two separately generated waste streams. An infeasible system retains its requested service demand and explicitly unavailable equipment/economic outputs, rather than claiming that the waste was delivered.

Compost feed is the city allocation **before bookkeeping rejects**. External amendment and conditioning water are separate additions. The facility output is gross theoretical product; apparent dry-solids loss, apparent water removal and any extra process water are reported separately. Those outputs do not replace the city's compost-retained or landfill streams. Municipal bookkeeping reject assumptions remain an allocation scenario, not modeled process screening or proof of product quality.

Fuel CO2 covers direct combustion under the declared factor. Monetary values use declared, consistent currency units without an invented exchange rate. Material chemistry, operating days, process losses and source status remain assumptions requiring independent review. The existing LandGEM reference discrepancy and stable-release acceptance block remain explicit.

## CLI

Install the source Python package once, then use the matching offline tool:

```bash
python -m pip install -e packages/python
python tools/projects/operations_archive.py pack data/operations/operations-analytic.json --out operations.openenviro
python tools/projects/operations_archive.py inspect operations.openenviro
python tools/projects/operations_archive.py validate operations.openenviro
python tools/projects/operations_archive.py replay operations.openenviro --out operations-results.json
```

Output creation uses exclusive mode and never overwrites an existing path. Invalid containers or unrecognized schemas return exit code 2. A structurally valid document with missing or physically invalid inputs may still be packed; its reproduced status is `MISSING_INPUT` or `INVALID` with null outputs, without a stale prior result. A valid but infeasible route or conditioning target is `READY` with an explicit warning and unavailable branch outputs. The portable operations boundary additionally requires both reported SCS capacity limits to be safe integers, matching the existing Python solver. Numerical stage failures identify fleet, economics or compost.

The Python adapter calls the unchanged scientific SDK functions for individual fleet routes, compost mixing/conditioning/aeration, windrows and facility calculations. Network aggregation and fleet-economics orchestration are implemented in this tool to reproduce the existing TypeScript formulas; no new public Python SDK API is claimed. The static effective coefficient contract is checked against the TypeScript defaults at every interoperability run.

## Acceptance

```bash
python tools/projects/verify_operations_archive.py --out operations-archive-evidence.json
```

The gate runs 24 focused Python tests and 43 complete archives in both directions. Cases cover five synthetic city scales, an independent one-tonne daily mass benchmark, all four recipe modes, manual and automatic zero-feed behavior, both fleet coefficient bases, direct and transfer networks, operating-day differences, feasible/infeasible and invalid cases, raw/trimmed Unicode names, water-name collisions, maximum supported dimensions and portable numerical bounds. It verifies known case IDs and exact statuses in addition to result parity. Rehashed fabricated output, changed inputs retaining stale output, altered identities, CRC/SHA corruption, scope/tolerance changes and CLI overwrite attempts have dedicated tests.

The original archive gates continue to run independently. Shared-directory Python test discovery includes all three test files; totals must not be added again to the v2/v3 subset runs. Two original teaching projects are included under `data/operations/` as readable JSON and actual TypeScript-generated archives. The SDK Readiness workflow preserves the v3 interoperability evidence alongside v1/v2 reports.
