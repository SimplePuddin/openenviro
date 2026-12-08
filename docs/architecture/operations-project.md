# Connected city operations project

PR08 adds an internal, versioned replay of the existing connected city, fleet,
economics, compost, landfill and gas controls. It composes the PR07 engineering
project without changing that project, its numerical engines or its archive
meaning. A successful replay is a reproducible calculation under declared
assumptions. It is not a calibrated municipal design or an operational approval.

## Contract and compatibility

`operationsProject.ts` exports creation, strict parsing and replay functions.
The document kind is `openenviro-operations-project`, schema version is `1`,
and model ID is `connected-operations-v1`. The archive scope is
`connected-city-operations-v1`; its manifest version is `3`. The independent
shared-city v1 and city/landfill/gas engineering v2 archives retain their
original behavior and parsers. An operations document cannot be passed to the
old engineering parser as if it were an engineering document.

The document contains these required groups:

| Group | Captured input |
| --- | --- |
| `engineering` | Entire unchanged PR07 `EngineeringProject`, including city sources, landfill settings, gas settings and their provenance |
| `fleet` | Actual connected network basis, 1–30 zones and all effective HCS/SCS/transfer coefficients |
| `economics` | Actual fleet operating days, fuel price, combustion factor and all three vehicle cost/fuel groups |
| `compost` | 1–12 incoming wet-feed shares with independent material properties, amendment, active recipe, air settings, windrow geometry and seven process controls |
| `provenance` | Fleet, economics and compost source declarations; each has a status and note |

The additional provenance statuses are `SYNTHETIC`, `HISTORICAL_REFERENCE`
and `EDITED_ASSUMPTIONS`. They describe the supplied settings and do not
independently verify them. The default creation API declares edited,
independently unverified assumptions. Imported provenance never upgrades a
shared city source or a representative chemistry assumption to measured data.

The new model fingerprint binds 26 unchanged source files, including the
PR07 engineering orchestration, the fleet and compost engines, and the
effective synthetic and historical fleet bases. Each source digest normalizes
CRLF to LF; the fingerprint hashes the sorted compact JSON source map.
`operationsIdentity.ts` is the authoritative list. Its identity is a version
and reproducibility check, not scientific certification. No numerical solver
is copied into this TypeScript adapter.

### Representable controls

`canonicalFleetAssumptions('synthetic' | 'historical')` supplies a fresh copy of
the selected effective basis. Every coefficient is explicit, including
`depotMinutes` (10 for the synthetic basis and 0 for the historical basis).
Only the six controls exposed by `FleetComparisonPanel` may vary:

1. Shared shift hours, identical across HCS, SCS and transfer.
2. Shared off-route fraction, identical across all three systems.
3. HCS nominal payload.
4. SCS vehicle volume.
5. SCS maximum payload.
6. Transfer nominal payload.

Every remaining coefficient must equal the declared basis. This prevents a
portable file from installing hidden assumptions that the current UI could
neither display nor restore. Zones are the network's actual zone controls;
independent HCS/SCS/transfer laboratory drafts are outside this scope.

The new operations orchestration additionally requires both reported SCS
capacity limits (`volumeLimit` and `massLimit`) to be safe integers, at most
9,007,199,254,740,991. This includes a large nonbinding capacity limit even
when the other limit controls the route. The unchanged Python SCS engine
already enforces this boundary; the unchanged TypeScript SCS engine only
checks the selected smaller capacity. Applying the stricter reporting bound
in this new portable wrapper makes such extreme inputs `INVALID` in the
`fleet` section in both languages, without changing either existing solver
or manufacturing replacement inputs.

The compost recipe is an exact discriminated union:

| Mode | Required active controls |
| --- | --- |
| `manual` | `amendmentMass`, `waterMass` |
| `moisture` | `targetMoisture` |
| `cn` | `targetCN` |
| `joint` | `targetMoisture`, `targetCN` |

Dormant controls are absent from this portable recipe. UI transaction snapshots
preserve dormant local values for rollback. The process controls are
`bulkDensity`, `activeDays`, `curingDays`, `volumeReductionFraction`,
`supportAreaFraction`, `drySolidsLossFraction` and `productMoistureFraction`.
Windrow geometry uses the actual six geometry fields. No independent curing
geometry is invented by this adapter.

## Strict input boundary

Every object has an exact set of fields and must be a plain, data-only object.
Arrays are dense plain arrays with no extra fields or accessors. Parsing does
not invoke getters or coerce strings into numbers. All numeric inputs must
be finite; negative zero becomes zero. Finite but physically invalid inputs
remain parseable where the existing engine owns that physical check. They
produce a stage-specific invalid replay instead of a synthetic replacement.

Names retain their raw strings, with a maximum of 160 UTF16 code units. They
must be nonblank after ECMAScript trimming, cannot contain U+0085/NEL,
invalid control characters or unpaired surrogates. Notes allow at most 2000
UTF16 code units. Duplicate names after ECMAScript trim and lowercase are a
solver error. Fleet result rows retain raw zone names; compost raw feed and
recipe materials retain raw names, while mix and aeration component names
use the existing mix engine's trimmed names. This distinction is part of
portable replay, including U+FEFF handling across TypeScript and Python.

The self-contained schema in
`docs/schemas/openenviro-operations-project-v1.schema.json` embeds the unchanged
engineering schema. It documents structural and fixed-basis constraints;
the runtime also applies IEEE754, UTF16, getter, shared-control equality and
scientific validation checks. The application does not fetch the schema.

## Replay and unavailable results

Replay first parses a fresh copy and runs the entire unchanged engineering
replay. Missing city inputs and existing city, landfill or gas failures
propagate immediately. It then selects the actual city design-year row and
runs the following existing engines:

1. `compareFleetNetwork` on the design year's total generated daily MSW.
2. `compareFleetEconomics` on that exact network result and the captured
   economic controls.
3. `scaleCompostFeed` on the allocated incoming compost wet-feed mass.
4. Initial mixing and `calculateCompostRecipe` with the captured material
   properties and active target controls.
5. Windrow geometry and standalone module capacity, with required volume 0.
6. For a feasible recipe, aeration on the exact conditioned materials and
   facility sizing on their exact wet mass and mixture moisture.

All six material fractions are checked against the UI's percentage range
before attempting a recipe, including at zero feed and when conditioning
is infeasible. Carbon/nitrogen consistency remains owned by mixing. CHON
consistency and air settings remain owned by actual aeration. If a recipe
has no feasible solution, aeration and facility sizing do not execute; their
outputs are null, and their inactive controls are not independently certified.
Geometry and bulk-density capacity still execute, matching the current lab.

`READY`, `MISSING_INPUT` and `INVALID` have these meanings:

| Status | Meaning and result behavior |
| --- | --- |
| `READY` | The selected stages replayed. `issues` is empty and `result` is present. Individual route or recipe infeasibility is explicit inside the result. |
| `MISSING_INPUT` | A shared city input is missing. The original engineering issue is retained and `result` is null. |
| `INVALID` | A structurally valid setting failed an evaluated scientific stage, or the underlying engineering input is invalid. `result` is null. |

Structural parsing errors throw a range error rather than creating a partial
project. Replay issues contain only `section` and `code`. Sections are
`project`, `landfill`, `gas`, `fleet`, `economics` or `compost`; codes remain
`MISSING_INPUT`, `INVALID_INPUT` or `CALCULATION`. Existing engineering
issues keep their meanings. New stage exceptions become `CALCULATION` with
the applicable section and no stale numerical result. Each stage's returned
numbers are checked for finiteness before the next stage executes, so an
overflowing fleet result is attributed to `fleet` rather than a later stage.

Infeasible fleet routes preserve their actual solver rows and nullable
aggregates. Each infeasible HCS or SCS system has a null economics branch;
the other system may still have a valid economics branch. An infeasible
recipe is exactly `{feasible:false, reason:'NO_FEASIBLE_RECIPE'}`. Initial
mix, geometry and capacity remain available, while recipe additions, process
flows, aeration and facility outputs are null. The fixed reason avoids
language-dependent exception text in portable snapshots.

## Mass-flow meaning

The flow ledger reports the design year's daily quantities in `t/day`, plus
`representedDays` in `day/year`. These rows have different accounting roles:

| Rows | Meaning |
| --- | --- |
| `generated`, `recycled`, `residual` | Shared-city generation and recycling ledger |
| `compostAllocated` | Incoming municipal wet feed assigned to compost before bookkeeping rejects |
| `compostReject`, `compostRetained` | Shared-city allocation bookkeeping, not simulated screening or a finished-product prediction |
| `directLandfill`, `landfill` | Direct municipal disposal and direct disposal plus those bookkeeping rejects |
| `fleetServiceLoad` | Total generated MSW serviced by the network; overlaps the downstream destinations |
| `fleetDirectDelivery`, `fleetTransferLoad` | Network service mass split, with transfer mass counted once |
| `externalAmendment`, `conditioningWater` | Explicit external recipe additions, separate from municipal MSW |
| `conditionedFeed` | Municipal allocated feed plus those explicit recipe additions |
| `processWaterAddition` | Additional water required by the facility product-moisture bookkeeping |
| `grossCompostProduct` | Gross wet output from the selected process-loss and product-moisture assumptions |
| `apparentDrySolidsLoss`, `apparentWaterRemoval` | Facility bookkeeping estimates, not measured gas emissions or process evaporation |

The three residual rows state separate balances:

```text
municipalMassBalanceError = generated - recycled - compostRetained - landfill
fleetMassBalanceError = generated service mass - sum(zone service masses)
processMassBalanceError = conditionedFeed + processWaterAddition
                          - grossCompostProduct - apparentDrySolidsLoss
                          - apparentWaterRemoval
```

Fleet service mass is already the same municipal material being routed to
later destinations. Adding it to those destinations would double count
mass. Compost recipe and process outputs do not replace shared-city
landfill intake. The landfill and gas engines continue to use exactly the
PR07 direct-MSW-plus-bookkeeping-rejects schedule. External amendment and
water are not silently routed to landfill. A manually specified amendment
can produce a facility estimate even at zero municipal feed; the ledger
keeps that external mass explicit.

Representative compost chemistry is independent of the city's recycling
percentage. No feedstock chemistry, sorting quality, delivered waste,
screened rejects or marketable compost quantity is inferred from diversion.
Aeration is the existing screening-level CHON calculation. Its reaction
water and reaction gas estimates do not replace facility moisture accounting.

### Economics scope

Fleet economics repeats the design-day network for the user-selected
operating days, so annual service mass is generated daily MSW multiplied by
those days. Collection and transfer costs both contribute; their service
mass denominator is counted once. The operating-day count may differ from
the city's represented days, which is explicitly warned. Monetary units
are arbitrary consistent currency units. CO2 covers the selected direct
fuel-combustion factor, not a life-cycle assessment. Capital is the existing
straight-line useful-life estimate, with no new discounting or financing.

## Warning codes

The result starts with unchanged engineering warnings, then adds these
codes in the following fixed order when applicable:

| Code | Condition or disclosure |
| --- | --- |
| `REPRESENTATIVE_COMPOST_CHEMISTRY` | Always; chemistry is a declared representative assumption |
| `FLEET_CO2_IS_DIRECT_COMBUSTION` | Always; emissions scope disclosure |
| `COMPOST_REJECTS_NOT_PROCESS_SCREENING` | Shared-city compost bookkeeping rejects are positive |
| `FLEET_OPERATING_DAYS_DIFFER` | Economic operating days differ from city represented days |
| `FLEET_HCS_INFEASIBLE` | At least one required HCS-system collection or transfer route is infeasible |
| `FLEET_SCS_INFEASIBLE` | At least one required SCS-system collection or transfer route is infeasible |
| `COMPOST_RECIPE_INFEASIBLE` | Existing target solver finds no feasible nonnegative recipe |
| `NO_INCOMING_COMPOST_FEED` | City allocated incoming compost wet mass is zero |
| `MANUAL_ADDITIONS_WITHOUT_FEED` | Zero incoming feed and positive explicit manual additions |
| `COMPOST_PROCESS_WATER_ADDITION` | Product-moisture bookkeeping requires additional water |

## Snapshot size and verification

The result retains the complete PR07 annual city, landfill, phase, stress
and gas tables. Fleet, economics and compost snapshots describe the design
year only; no speculative annual route or compost scheduling is introduced.
Every actual zone row and every evaluated compost stage is retained.
Mix snapshots explicitly copy the declared mix component fields because
the TypeScript mix engine otherwise spreads undeclared aeration extras;
all original chemistry remains present in the separate raw materials.

The maximum-horizon regression fixture uses 200 intake years, 200
post-closure years, 30 zones with 160-code-unit names, 12 feed materials with
160-code-unit names, and 2000-code-unit provenance notes. It retains 200
rows each for waste, landfill, phases and stress, and 400 gas rows. Its
project JSON is 27,684 bytes and replay JSON is 271,649 bytes. Adding a
conservative 16 KiB for manifest and ZIP metadata gives 315,717 bytes, below
the existing 1 MiB archive and 512 KiB per-part limits. This is a tested
large fixture, not a claim that every combination of extreme finite input
and text representation fits; the archive still enforces its exact limits.

Core tests also cover all five synthetic city profiles, independent
one-tonne municipal and fleet-cost arithmetic, all four recipe modes,
water addition and zero-load behavior, infeasible route/recipe snapshots,
pre-recipe material validation, hidden-coefficient rejection, strict object
boundaries, portable name handling, source hashes and input immutability.
Cross-language archive parity, archive trust/tamper behavior and UI
transaction tests are separate integration gates. No global laboratory DAG,
measured chemistry, calibrated design or independent-session restoration is
claimed by this contract.
