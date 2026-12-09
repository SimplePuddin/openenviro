# Portable water and leachate project

PR12 adds a V6 project around the complete V5 material document. The numerical
work uses `packages/core/src/leachate.ts` and the genuine Python SDK
`openenviro.leachate`. The wrapper resolves declared inputs and source bindings;
it does not duplicate the solvers or infer a city, climate, catchment geometry,
cover, pollutant concentration or treatment performance.

This is a concrete E01 screening slice. It is not an EPA HELP implementation,
a HELP benchmark match, a multilayer unsaturated-flow model, site validation,
treatment approval or discharge compliance assessment. Scientific methods and
reference boundaries are documented in [the model note](../models/leachate-water-balance.md).

## Document and archive

The document kind is `openenviro-water-project`, document `schemaVersion` is 1,
archive manifest version is 6, and archive scope is `connected-city-water-v1`.
The numerical model is `connected-water-v1`; the exact fingerprint pins the
LF-normalized transitive source map in `waterProjectIdentity.ts`.

The canonical top-level keys are:

| Key | Meaning |
| --- | --- |
| `kind`, `schemaVersion`, `model` | Exact document and numerical source identity |
| `material` | Unchanged, complete canonical V5 MaterialProject |
| `hydrology` | Explicit calendar, initial storage and per-period surface inputs; null means missing |
| `quality` | Explicit hydrology flow selection and concentrations; null disables quality |
| `treatment` | Explicit quality-source capacity and mass-allocation assumptions; null disables treatment |
| `metadata.climate` | Caller-declared source kind, citation, location, record period, retrieval date and note |
| `provenance` | Separate hydrology, quality and treatment declarations with status and note |

Every listed key is required. Unknown fields, accessors, sparse arrays,
nonfinite values, boolean-as-number coercion and unsupported identities are
rejected. Numeric inputs may be explicit null to preserve missing active fields.
Missing keys are malformed data; zero is a supplied physical value. A source
declaration cannot promote inputs to independently verified measurements.

The climate kind is `MEASURED`, `PUBLISHED`, `ASSUMPTION` or `SYNTHETIC`.
`MEASURED` means the caller declares a measurement. It is not a verification.
Citation and note are bounded to 2000 UTF-16 units; location, periodOfRecord and
retrievedAt to 240. An unknown text value is explicitly empty. A published-source
declaration with an empty citation retains a missing-citation warning. No URL,
date, location or measurement is inferred or fetched.

Stage provenance retains the existing `SYNTHETIC`, `HISTORICAL_REFERENCE` and
`EDITED_ASSUMPTIONS` statuses. Applying a document to the real UI creates a new
city copy and marks applied model settings as edited, unverified assumptions.
The imported source declarations remain visible in the pre-application review.

## Hydrology and area sources

`hydrology.timeStep` is explicitly `monthly` or `annual`. Each period contains
`year`, `month` and all stable surface IDs. Monthly months are integers 1–12;
annual month is explicitly null. Periods must be consecutive and chronological.
Gregorian day counts include leap years. Partial annual groups state
`completeYear:false`; they are not extrapolated or treated as complete years.

Each surface has one initialStorageM3 and, in every period, explicit state,
area binding, precipitationMm, runoffFraction, evapotranspirationDemandMm,
externalWaterM3, storageCapacityM3, drainageFraction and collectionFraction.
Active/closed state never supplies any coefficient. All fractions are 0–1.
Drainage fraction acts once per supplied period; monthly/annual coefficients
are never silently converted.

The area binding is one of these exact objects:

```json
{"kind":"manual","areaM2":1000}
```

```json
{"kind":"landfill-phase","phase":1}
```

Manual area is independently supplied. There is no inferred geographic overlap
check. A phase-bound area substitutes only the selected phase's actual
`baseArea` from the connected landfill phase plan. This is the full horizontal
base footprint, not the true sloping cover area or a measured working face.
No aggregated active/closed buckets move stored water among phases.

The bound surface must be declared active during the phase's inclusive
startYear..endYear, or closed in a later year. Binding an unopened phase is
invalid. To explicitly represent an unopened catchment with no area, the caller
can use manual area 0 for those periods and later select its phase. Initial and
remaining storage are absolute m3 attached to the stable surface ID; an area of
zero or a state change does not discard stored water. Once a surface has a bound
phase, it cannot silently switch to a different phase. The same full phase
footprint cannot appear twice within a period. Raw manual-area overlap is outside
this conceptual model and remains a declared assumption.

`replayWaterSettings(settings, phaseRows = null)` calculates the three water
stages independently. Manual areas need no city or material readiness. A bound
source requires actual `{phase,startYear,endYear,baseArea}` rows supplied by the
connected calculation; null never creates a guessed area. Full
`replayWaterProject(document)` first replays the complete V5 chain, obtains the
actual phase rows from its engineering result and then reuses the same
settings-only replay. An incomplete V5 chain blocks a full project replay but
does not prevent a separate manual WaterLab calculation.

## Quality and treatment bindings

Quality explicitly selects one of `hydrology.collected`, `hydrology.leakage` or
`hydrology.drainage`. The last is the combined drainage before collection/leakage
partitioning; these selections are alternatives, not new municipal mass streams.
Its exact period calendar must equal the hydrology calendar. Each period supplies
the same stable pollutant identifiers with explicit mg/L concentrations. The
actual selected volume in m3 is bound into the load solver; kg = mg/L × m3 /1000.
Pollutant labels imply no chemistry, decay, speciation or toxicity model.

Enabled treatment requires enabled quality and literal `source:"quality"`.
Its calendar and ordered pollutant IDs must match the freshly replayed quality
result. Actual volume and supplied concentrations are passed through explicitly.
The caller supplies hydraulic capacity in m3/day, operating days, water recovery
fraction, pollutant removal fraction and residual transfer fraction. Capacity
times operating days limits treated water; excess is bypass. Recovered water and
concentrate split treated water. Diverted pollutant mass is split between separate
residual and concentrate; mass is not destroyed. No residual-water volume,
treatment kinetics or environmental fate is inferred. A nonzero mass in a
zero-volume aqueous outlet is invalid. Zero-volume weighted concentrations are
null and remain distinguishable from zero concentration.

Every non-ready active stage returns `result:null` for the combined calculation.
Stage issues distinguish missing input, unavailable source, calendar mismatch and
invalid numerical calculation. No earlier cached numerical result is retained as
the result of a failed later stage. Water stages do not change municipal material,
compost, transport or methane calculations.

## Runtime and portable-format limits

The direct solvers allow up to 1200 periods, 32 surfaces or pollutants and 12000
period/entity cells. The established archive limits remain stricter where needed:
1 MiB total ZIP, 512 KiB per JSON part, exactly manifest.json/project.json/results.json,
UTF-8, STORE compression and the existing depth/node/string restrictions. A valid
large direct calculation may exceed the portable archive size. Limits fail
explicitly; no periods or pollutant rows are silently dropped.

The manifest records exact entry lengths and SHA-256 hashes. On import, every
result is freshly recalculated and compared with absolute tolerance 1e-7 and
relative tolerance 1e-10. Changing both a result and its manifest hash cannot
make a false stored result valid. Tolerance changes, unknown fingerprints,
unsupported entries, traversal/extraction features, malformed ZIP and nonfinite
outputs are rejected. No archive extraction or network access is required.

V1–V5 parsers, encoders, model identities and fixture bytes remain unchanged.
The Connect adapter explicitly dispatches all six versions, including V1. Its
project input limit remains 1 MiB, 64 levels and 50000 JSON nodes. Version 6 does
not broaden older format readers.

## Interfaces and validation

The WaterLab edits real settings and optionally loads a clearly synthetic example.
Canonical V6 capture includes all upstream city/material inputs. Import review,
download, apply and protected undo use one composed transaction. Only settings
are applied; adapter snapshots preserve the exact prior local raw drafts,
including inactive and invalid text. Revision/tokens guard later edits before
commit or reversal. Importing V2–V5 does not lazily load the WaterLab.

Connect `0.1.0-alpha.2` adds `calculate_water_balance`, `calculate_leachate_loads`
and `screen_leachate_treatment` to its existing eleven tools. Source and genuinely
installed CLI/MCP use the same facade and JSON Schemas. V6 inspection, comparison,
report and export include declared climate provenance, fresh replay and exact
water/constituent units. Comparison requires compatible explicit calendars,
source identities, enabled stages and pollutant IDs; it performs no interpolation
or policy ranking. The Skill launcher pins alpha.2 and supplies no missing climate
or treatment values. No registry publication or personal client registration is
performed by this source package.

The bounded cross-language archive gate is:

```sh
python tools/projects/verify_water_archive.py --out PATH_TO_NEW_REPORT.json
```

It runs independent Python archive tests, TypeScript-produced archives inspected
and replayed in Python, and Python-produced archives inspected and replayed in
TypeScript. The literal expected case map pins identities and readiness statuses.
Core tests separately cover source pins, independent balances, missing/null data,
phase transitions, declared metadata and rehashed-result rejection. Source and
installed Connect gates test real models and all six archives; Python model parity
compares actual SDK values and independently declared unit maps. Scientific solver,
UI/browser, offline and full regression evidence remain separate gates.
