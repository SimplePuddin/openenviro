# Project-bound material routing preview (accepted PR31A)

## Contract and ownership

This slice addresses parts of F03.03/F03.04/F03.05/F03.09/F03.10 and F05.03/F05.06 in the historical technical backlog, and supplies a possible data source for F11.02. None of those broader work items is marked complete.

This is a read-only routing study for one **complete, replayable V5 material archive**. It uses the existing archive reader and physical, elemental and biodegradability solvers unchanged. The material source is one explicitly characterized municipal stream in that archive, at its design year and selected share. This is not the universal live project graph. V1-V4 and V6-V9 are not silently unwrapped, and `fleet.transferLoad` is rejected because it overlaps municipal mass. A source that cannot replay to READY cannot produce a plan or preview.

A plan is a separate bounded JSON document with schema `openenviro-material-routing-plan-v1`. Its basis repeats the exact archive SHA-256, city project ID and revision, design year, represented days, material model fingerprint, selected stream and share, and unit (`t/day`). The hash covers the exact archive bytes; a revision alone cannot identify changes to nested material assumptions. Any different archive requires a new template/review, including a byte-different serialization of equivalent data. A hash is an integrity/identity check, not source authentication.

The user must provide one to sixteen explicit destination IDs, each classified `FACILITY_INLET`, `DISPOSAL`, `OTHER_BOUNDARY`, or `UNRESOLVED`. Every component index and exact name must correspond to the verified source, and its nonnegative finite shares must sum to one within 1e-12, including zero-mass components. Duplicate destinations or shares, unknown fields, bad IDs, stale basis and invalid JSON are rejected. Missing data is not zero; unspecified physical destinations must be explicitly marked unresolved. Neither unknown chemistry nor the unselected source share is inferred.

## Quantities and limitations

For component $i$, destination $j$ and explicitly declared fraction $f_{ij}$, the routed vector is $v_{ij}=f_{ij}v_i$. The destination vector is the sum of these routed component vectors. The source vector comes from actual archive replay, not stored or caller-supplied result values. Vectors include wet mass, water, dry mass, dry C/H/O/N/S/P masses, uncharacterized dry mass, biodegradable dry mass and remaining dry mass, all in t/day. There are three distinct balance views:

- wet = water + dry;
- dry = C + H + O + N + S + P + uncharacterized dry;
- dry = biodegradable dry + remaining dry.

The two dry views are parallel descriptions, **not additive inventories**. Each vector and allocated sum is checked using absolute 1e-7 t/day or relative 1e-10 tolerance; source-component total versus selected wet mass inherits the original characterization's 1e-9 composition tolerance. No share normalization, clipping, automatic yield, chemistry inference, energy balance, annualization or process transformation. Upper routing mass is 1e9 t/day (1e12 kg/day). The plan must not be added to existing municipal totals. A destination classified as an inlet does not establish feasible capacity, acceptance, treatment, product recovery, avoided disposal or legal suitability. Unresolved wet mass is separately reported; the output always states `application: NOT_APPLIED` and `authenticity: NOT_ESTABLISHED`. The original archive remains unchanged. Outside-selection mass is reported only as a wet quantity; its composition is unknown. Live project edits, undo/redo, multi-stage transformations, and downstream facility capacity remain future work. PR31D adds accepted read-only Connect tools exposing the same engine; no live project changes. PR31B provides an accepted separate browser editor using the same engine; see [studio guide](../development/material-routing-studio.md).

## Reproduce the synthetic example

Run from the repository root with the existing Python source tooling or Node 24. New output paths only, no overwrite. These are original source CLIs; the new alpha.8 local Connect candidate offers a separate tool contract with the same report, not a registry publication.

```bash
python -B tools/facility/material_routing.py inspect data/material/material-analytic.openenviro
python -B tools/facility/material_routing.py template data/material/material-analytic.openenviro --out my-plan.json
python -B tools/facility/material_routing.py preview data/material/material-analytic.openenviro data/material/routing-analytic.plan.json --out routing-report.json
node tools/facility/material_routing.mjs preview data/material/material-analytic.openenviro data/material/routing-analytic.plan.json
```

Choose explicit shares and destinations in the template before previewing a new plan; it starts with empty allocations, never implicit assumptions. The committed analytic teaching plan refers only to the committed analytic archive. The independent hand calculation uses 60 t/day fibre (20% water) and 40 t/day organics (50% water). It sends 75% of fibre and 50% of organics to a hypothetical inlet; 25% of both to disposal; the remaining 25% of organics to unresolved. These are synthetic assumptions, not recommended facility yields.

| Boundary | Wet | Water | Dry | Dry carbon | Uncharacterized dry | Biodegradable dry |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inlet | 65 | 19 | 46 | 18.9 | 6.82 | 25.5 |
| Disposal | 25 | 8 | 17 | 7.05 | 2.39 | 9.75 |
| Unresolved | 10 | 5 | 5 | 2.25 | 0.35 | 3.75 |
| Total | 100 | 32 | 68 | 28.2 | 9.56 | 39 |

All quantities are t/day. Both implementations also check the other five dry elements and remaining dry mass. `tools/facility/verify_material_routing.py` compares complete reports from real TypeScript-replay/Node and independent Python implementations, tests archives written by both, exercises zero, wet/dry, unknown composition, multiple selected municipal streams and maximum/Unicode fixtures, rejects stale and malformed inputs, and verifies no output is produced on invalid requests or overwritten on repeated requests. Report identity is bound to clean source before and after execution. CI numerical parity and the native installer require it alongside all pre-existing gates; this is software evidence, not external scientific validation.

## Accepted Connect tools (PR31D)

`inspect_material_routing` reads exact V5 archive bytes and returns `PLAN_REQUIRED` with an empty plan template. `preview_material_routing` accepts that archive and exactly one explicit structured plan or exact plan-byte input. The structured plan is serialized by the original canonical project JSON encoder; the exact plan-byte path retains its original SHA-256. The full data report is the original routing result, inside the versioned Connect envelope. The fingerprint covers the shared portable module, adapter and reachable archive-replay sources. Use the CLI with `--archive` and `--plan` for explicit bounded local files; MCP only receives data. The two added tools are covered by source/installed schema, CLI, modern/legacy MCP and Skill checks. No private project data is sent externally by the local tool; no provider access or live-project application is enabled.
