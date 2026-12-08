# Connected engineering project — PR07

The engineering project binds the existing shared city record to the **actual
effective settings of Landfill Builder and Gas Simulator in Connected City
mode**. Its calculation is the existing annual waste → landfill planning →
landfill gas, methane management, energy and climate chain. It is not a complete
independent laboratory session, a new physical model or a source verification
service. Fleet routes, compost recipes, population imports and unrelated local
drafts remain outside this scope.

The [shared ProjectDocument v1](project-workspace.md) and its original archive
format remain unchanged. The new internal `EngineeringProject` has kind
`openenviro-engineering-project`, `schemaVersion: 1`, scope
`connected-city-landfill-gas-v1`, a fixed model identity, the complete original
`project`, `landfill` settings, `gas` settings and two provenance declarations.
See the [structural schema](../schemas/openenviro-engineering-project-v1.schema.json).
The schema is a development artifact; the runtime does not download it.

## One annual waste source

The shared project supplies every effective projection value. The landfill
settings therefore omit `projection`; the gas settings omit `waste`. Replay
first uses `replayProjectDocument`, then calls the unchanged
`calculateLandfillScenario` with that projection. Gas receives only baseline
annual deposited wet waste from the landfill result and runs the unchanged
`calculateGasScenario`. Cover soil, airspace, stressed intake, compost amendments
and finished compost product are not transferred as deposited waste.

Insufficient geometric capacity is a reported planning result. The gas model
still assumes the complete planned waste intake: there is no capacity-based
truncation, diversion or prediction of actual facility acceptance. The replay
keeps capacity, target reserve, land area, baseline phase and fixed-phase stress
decisions separate. A positive decision is not a geotechnical, permitting or
scientific acceptance certificate.

## Canonical effective controls

All numeric settings are explicit finite IEEE754 values, including fields that
the underlying solvers otherwise permit callers to omit. No import fills an
unstated engineering default. The archive stores fractions, metres, square
metres, metric tonnes and kW. Existing UI controls adapt percentages, hectares
and MW when preparing/restoring the settings.

| Group | Recorded controls |
| --- | --- |
| Landfill demand | Compacted density, cover and reserve ratios |
| Landfill geometry | Manual/automatic mode, base dimensions, height, slope and support allowance |
| Sizing and phases | Aspect ratio, dimension increment, site allowance, lift height and years per phase |
| Fixed-plan stress | Density, cover, compost reject fraction and population growth |
| Representative gas chemistry | One to twenty named wet-mass samples, wet-basis moisture, dry-basis CHON and conversion fractions |
| Gas kinetics | Manual/Buswell potential mode, L0, methane fraction, decay and post-closure years |
| Methane management | Collection, oxidation, candidate energy share, flare/engine destruction and collection years |
| Energy and illustrative economics | LHV, generator capacity, availability, conversion/heat/auxiliary fractions and all existing operating price/cost fields |
| Climate | Gas density, GWP, energy displacement factors and additional project/baseline annual emissions |

Accepted documents enforce these canonical control and text rules:

- Automatic landfill sizing uses the existing effective base-length/base-width
  placeholders `1` and `1`. Restoring those settings must retain dormant manual
  dimensions rather than replacing them with placeholders.
- Buswell mode uses the existing unused manual placeholders `methanePotential:
  0` and `methaneFraction: 0.5`. Dormant manual potential/fraction drafts remain
  separate from the imported effective calculation.
- The real gas form supplies one engine destruction value to both management
  and energy. Their two canonical fields must therefore be equal.
- All names retain their original stored text. Material names are nonblank under
  ECMAScript trimming, at most 160 UTF16 code units and exclude U+0085. Python
  passes ECMAScript-trimmed names to its existing numerical solver, so its
  additional `str.strip` whitespace behavior cannot change name validity.
  Non-Latin and astral text remain supported. Solver rejection of duplicate
  trimmed names is retained, including FEFF-leading duplicates.

There are no new blanket numeric upper bounds for existing engineering values.
Finite but physically inconsistent inputs can be structurally represented and
return `INVALID` at replay. Calendar controls are integers in 1–9999, post-
closure duration is 0–200, shared intake remains at most 200 years, and phase
duration is a positive safe integer. Underlying numerical guards retain their
existing overflow, geometry, efficiency, phase and lift-count checks.

The primitive boundary rejects unknown fields, unsupported versions/identities,
wrong types, nonfinite numbers, accessors, non-plain objects, sparse or extended
arrays, invalid strings and unrepresentable UI combinations. It returns fresh
owned records. It does not coerce numeric strings or infer metadata.

## Source declarations and numerical identity

Each engineering group records the existing local status `SYNTHETIC`,
`HISTORICAL_REFERENCE` or `EDITED_ASSUMPTIONS`, with a bounded note. These are
declarations by the captured/imported record. They do not independently verify
historical references, chemistry, source rights or site measurements. Imported
settings are presented as imported/unverified edits by the workspace; a source
label must not promote them to independently accepted evidence. The shared
project's per-parameter source ledger is retained exactly.

The fixed model ID is `connected-landfill-gas-v1`. Its current fingerprint is
`sha256:a3e31cc24d638b5d20851fbdffc7d61cdd30cb74fd798074f5ec803fe6fbe9d2`.
`engineeringIdentity.ts` records fourteen full relative source paths and their
SHA-256 digests. The fingerprint hashes their sorted compact JSON map after
normalizing CRLF source text to LF. A permanent test reads the actual files and
recomputes the whole identity. This identifies numerical source compatibility;
it is not an author signature, deployment identity or scientific certification.

## Portable replay result

`replayEngineeringProject` produces only bounded portable values:

```text
{ status, issues, result }
```

`READY` has an empty issues array and a result. A blocked result is exactly null,
with one fixed issue; no previous summary or annual data is carried forward.

| Condition | Status | Issue section | Issue code |
| --- | --- | --- | --- |
| Shared identity/parameter missing | `MISSING_INPUT` | `project` | `MISSING_INPUT` |
| Shared year ordering/horizon/calculation invalid | `INVALID` | `project` | `INVALID_INPUT` |
| Landfill calculation fails | `INVALID` | `landfill` | `CALCULATION` |
| Gas calculation fails | `INVALID` | `gas` | `CALCULATION` |

Successful `result.summary` contains `city`, `landfill` and `gas`. The city
summary retains its six established quantities and the design/start/end years.
The landfill summary retains the complete capacity summary, land requirement,
lift count, baseline phase adequacy and stress adequacy/first-shortfall year.
The gas summary retains generation metadata and totals, peak year/output, all
energy totals and all climate totals. `result.geometry` records resolved mound
geometry; zero-demand automatic sizing correctly has null geometry and null
phase decisions rather than an invented site.

`result.tables` uses explicit `columns`, `units` and positional `rows` for five
tables. Their column/unit definitions are immutable `ENGINEERING_TABLES`:

| Table | Coverage |
| --- | --- |
| `waste` | Every intake year; population, rate, represented days, daily generation, exclusive annual streams, mass-balance error and cumulative landfill mass |
| `landfill` | Every intake year; deposited mass, waste volume, cover volume, occupied volume and cumulative occupied volume |
| `phases` | Every baseline phase; calendar, exact longitudinal boundaries, footprint, demand/capacity/reserve and separate adequacy decisions |
| `stress` | Every fixed phase under the recorded stress case; required volume, margin, reserve, adequacy and first shortfall year |
| `gas` | Every modeled intake/post-closure year; accepted mass, CH4/CO2/total gas, cumulative methane, collection/destruction/oxidation/emission, flare rerouting, electricity/heat/operating margin and annual climate comparison |

Gas destruction in the table means **combined engine and flare destruction**
from adjusted methane management. It must not be replaced by the similarly
named engine-only energy field. An independent flare-only mass-balance test
protects this distinction. `m3` gas values use the caller's compatible gas-volume
reference basis; the importer does not normalize volume conditions.

All inputs required to reproduce lift rows, height alternatives, sensitivities
and other model views are retained. Those duplicate detailed result trees are
not copied into the portable snapshot. The actual engines still calculate them,
so their model validity checks are not skipped. The maximum-horizon regression
retains 200 waste, 200 landfill, 200 baseline-phase, 200 stress-phase and 400 gas
rows in approximately 201,000 bytes of result JSON, below the existing 512 KiB part
limit. There is no truncation to make a long record fit.

Warnings are fixed machine codes, in stable order, for the scientific reference
discrepancy, nonstandard represented days, landfill/reserve/site shortfalls,
fixed-phase stress shortfall, excessive manual L0 relative to the representative
Buswell sample, collection outside the horizon, no post-closure calculation and
zero Buswell gas. The scientific `OPEN_REFERENCE_DISCREPANCY` remains visible.

## Application and compatibility boundary

Capture/application requires already-active Connected City mode. An imported
file is inspected and recalculated before a separate explicit application. The
workflow checks the current shared revision and the live engineering draft
tokens before committing. It prepares the complete new state before changing
the actual controls. A conflict, declined dirty-city confirmation or blocked
replay leaves the current work intact. Guarded revert is an application-level
operation, distinct from the old shared-city-only undo history.

Independent hidden projections, source selectors, dormant manual dimensions or
potentials, inspection-year sliders and unrelated labs remain local. Percentage
and unit conversions can change a floating-point value by a last bit; numerical
reproduction uses the archive's documented tolerance, not a promise of exact raw
draft-string reproduction. No captured file is automatically applied on reload.

Core and archive acceptance does not guarantee that every finite setting can be
applied through the UI. Preparation rejects a positive site allowance or
generator capacity if conversion from square metres to hectares or from kW to
MW would turn a nonzero value into zero. That rejection preserves the current
workspace; the portable numerical bounds remain unchanged.

Public SDK exports and versions, all fourteen existing numerical sources,
shared-project v1 archives and prior landfill/share/report formats remain
unchanged. The engineering archive has its own declared version and scope; old
formats do not acquire unstated engineering defaults. LandGEM external reference
acceptance, independent scientific review, pilots, source rights and DOI remain
separate open work.
