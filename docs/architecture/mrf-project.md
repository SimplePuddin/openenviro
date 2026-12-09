# Explicit serial MRF project and V7 archive

`mrfProject.ts` wraps the accepted material project, optional unchanged water
project and explicit mechanical separation settings. It adds no arbitrary graph,
hidden city defaults, chemical mapping or recirculation solver. The numerical
engines are [documented separately](../models/mrf-material-recovery.md); software parity does not
establish equipment performance, market acceptance or independent science review.

## Public boundaries

| API | Responsibility |
| --- | --- |
| `parseMrfSettings` / `createMrfSettings` | Exact canonical settings, nullable active numbers and caller source metadata |
| `replayMrfSettings(settings, context)` | Standalone manual or actual material-bound process; optional explicit pricing and annual alternative |
| `parseMrfProject` / `createMrfProject` | Material base, optional full water document, settings, model pin and provenance |
| `replayMrfProject` | Fresh replay of every included scope; individual scope statuses retained |
| `calculateMrfLandfillAlternative` | Explicit annual direct-landfill branch replacement and genuine existing landfill calculations |
| `encodeMrfArchive` / `inspectMrfArchive` | Strict V7 STORE archive with full fresh result checking |
| `inspectMrfConnectedArchive` | V7 and the unchanged connected V2–V6 dispatch; Connect separately dispatches V1 |

Settings consist of `periodDays`, `source`, `stages`, nullable `pricing`, nullable
`landfill`, and `metadata.feed/process`. Manual components contain explicit
tonnes over the whole represented period. A material-bound source contains the
exact ordered literal upstream component names. Its actual t/day ledgers are
multiplied by explicit period days once. Renaming or reordering any component
cannot silently transfer allocation coefficients to a different material.

Every component carries wet, water, dry, C/H/O/N/S/P, uncharacterized dry,
biodegradable dry and remaining dry masses. The element and biodegradability
views describe the same dry mass and are not additive. Uncharacterized dry is
not automatically ash. A separation allocation applies to the complete component
ledger; it does not infer drying, reactions or changes in composition.

The stage capacity is the explicitly supplied wet tonnes/hour times scheduled
hours times availability. Capacity bypass is a terminal output. Products and a
named other outflow receive exact component allocation fractions. The remainder
of processed material is reject; only that reject enters the next stage. Final
reject is separately terminal. Keys are the collision-free JSON tuple
`[kind, stageId, outputId]`; products have globally unique literal IDs. All zero
terminal rows remain present so a route cannot change meaning when mass is zero.

## Missing, disabled and invalid

All canonical fields are explicit. Required nullable numbers remain missing;
zero is an actual assumption. `pricing:null` and `landfill:null` disable those
optional calculations. An enabled price requires currency, valid Gregorian date,
source citation, every ordered product's marketed fraction and signed wet-tonne
price. An enabled landfill link requires its complete year range, repeat
assumption and destination for every terminal stream. New destinations stay
unselected until supplied; null is `MISSING_INPUT`.

A manual settings replay needs no city, gas, material or water readiness. A
material-bound replay requires the actual resolved material result. An enabled
annual link additionally requires the actual city projection and landfill
settings. No synthetic fallback is selected when a source is unavailable.

V7 `water:null` means excluded. An included water document must share the exact
complete canonical material base; conflicting copies are rejected. Full project
readiness requires its material base, included water and MRF scope. `scopes`
states each result, so a ready manual MRF calculation cannot conceal an invalid
base or missing included hydrology. Raw inactive UI drafts belong to the live
adapter and are not silently promoted to active portable inputs.

## Separate yearly landfill alternative

Only material source `municipal.directLandfill` is eligible for replacement.
The selected share, year range and
`repeat-declared-composition-and-hours-per-day` assumption are explicit.
For each supplied city schedule year, the adapter runs the existing municipal
projection, resolves that year's actual direct-landfill daily amount, applies the
declared source share/composition, and recalculates the real MRF process over
that year's explicitly represented days. Scheduled hours per represented day
are repeated from the declared process period. It does not infer a Gregorian
365/366-day production schedule or annual measurement.

Each terminal stream is explicitly routed to `landfill` or `external`. The
alternative municipal landfill amount equals baseline landfill minus the exact
selected direct-landfill amount plus the actually routed terminal mass. The
source is subtracted once; existing recycling and retained compost are preserved.
Unselected years retain the baseline. Every year checks MRF and municipal mass
closure. `external` records an accounting outflow and does not establish
recycling, sale, treatment or a beneficial use.

Both baseline and alternative call the genuine existing capacity, automatic
sizing, selected manual/automatic geometry, lift and phase-plan engines.
Outputs remain separate, with volume/area/mass deltas. The material project is
unchanged. Gas, water, stress, liners, stability and permitting are not silently
rebound or recalculated for the alternative. A changed phase footprint therefore
needs an explicit later model connection; the existing water scope stays tied to
its original base.

Yearly output is bounded: at most 200 city rows containing aggregates and a
stable terminal mass vector. Complete stage/component results are retained only
for the declared process period. No 200-year duplication of all stage matrices
is manufactured. This aggregation does not omit any field from the annual
adapter's public contract.

## Source declarations and potential revenue

Feed and process metadata retain caller kind (`MEASURED`, `PUBLISHED`,
`ASSUMPTION`, `SYNTHETIC`), citation, location, period of record, retrieval date
and note. Audit provenance separately uses the existing synthetic, historical
reference or edited-assumption states. Neither is upgraded to verified evidence.
Names and notes are inert Unicode text; no source is fetched or geolocated.

Potential revenue recomputes the process and multiplies explicit marketed wet
product amount by its supplied signed price. It preserves currency and price
date and reports produced, marketed and unmarketed mass separately. It includes
no verified sales, transport/disposal or process costs, exchange conversion,
capital costs, inflation, discounting, tax or DCF. No potential gross-revenue
result should be described as profit.

## Archive integrity and independent limits

V7 uses the same three STORE members (`manifest.json`, `project.json`,
`results.json`), fixed SHA-256 entries and absolute `1e-7`/relative `1e-10`
replay tolerances. It reconstructs every included scope with real TS or Python
engines. Imported results never serve as a cache. Rehashing a false process or
annual landfill result cannot make it valid. Prior V1–V6 encoders and numerical
identities retain their contracts.

The archive reader still limits each part to 512 KiB, total ZIP to 1 MiB and JSON
complexity/depth. Those bounds are independent of the direct model's 30
components × eight stages × eight products. The valid maximal synthetic model
replays READY while its complete result is about 2 MB and portable export is
rejected. The UI, CLI and facade show that rejection and keep supplied inputs;
they do not drop stage or terminal numerics, silently compress an unsupported
format, or increase the archive cap. Direct calculation and ordinary project
sizes remain available within their separate runtime limits.

## Reproducible evidence

`tools/projects/mrf_vectors.mjs` contains explicit original examples, including
optional water, linked material, annual replacement, source mismatch, missing
routes/prices, corrupt inputs and zero loads. `verify_mrf_archive.py` runs the
literal expected status map in both directions against the real Python MRF and
existing landfill SDK. Core tests include independent arithmetic and annual
branch closure, unchanged baseline, full model source pins, malicious labels,
forged/rehashed result rejection and over-budget export. Connect tests exercise
the same project operations, direct tools, CLI/official MCP clients, installed
tarball, explicit units and repository Skill wrapper. Actual counts belong to
the generated gate receipts, not this document.
