# Local project tools

`packages/connect/src/projects.mjs` is the shared, read-only project adapter for
the local Connect facade. It imports the accepted deterministic core parsers,
replayers and portable archive codecs. It does not use example scenarios,
historical city defaults, application state, imported calculation caches, network
requests or filesystem operations. Tool transports and explicit file I/O belong
to the enclosing CLI/runtime, not this module.

## Supported documents and archives

Document `schemaVersion` is 1 for all seven document kinds. The enclosing archive
manifest version selects the following exact original reader and encoder.

| Archive version | Document kind | Scope | Core authority |
| --- | --- | --- | --- |
| 1 | `openenviro-project` | `shared-city-parameters-v1` | `projectSchema`, `projectReplay`, `projectArchive` |
| 2 | `openenviro-engineering-project` | `connected-city-landfill-gas-v1` | `engineeringProject`, `engineeringArchive` |
| 3 | `openenviro-operations-project` | `connected-city-operations-v1` | `operationsProject`, `operationsArchive` |
| 4 | `openenviro-transport-project` | `connected-city-transport-v1` | `transportProject`, `transportArchive` |
| 5 | `openenviro-material-project` | `connected-city-material-v1` | `materialProject`, `materialArchive` |
| 6 | `openenviro-water-project` | `connected-city-water-v1` | `waterProject`, `waterArchive` |
| 7 | `openenviro-mrf-project` | `connected-city-mrf-v1` | `mrfProject`, `mrfArchive` |

The dispatcher explicitly handles V1. The older connected archive dispatchers
begin with V2 and do not imply V1 compatibility. No original format, model
fingerprint, numerical source file or result tolerance is changed by this adapter.

## Calls

Every tool has `inputSchema`, `description` and asynchronous `run(args)` in the
exported `projectTools` registry. Except for comparison, each accepts **exactly
one** of `{project: canonicalDocument}` and `{archiveBase64: canonicalBase64}`.
Optional `locale` is `en`, `tr` or `de` and affects report presentation only.
Unknown top-level options, paths and URLs are rejected. The JSON Schemas describe
the seven top-level document forms and shared city parameters; the original core
parser additionally validates every model-specific nested record and exact model
fingerprint before any calculation.

| Tool | Returned data |
| --- | --- |
| `validate_scenario` | Schema validity, calculation readiness, actual replay status/issues and metadata |
| `inspect_project` | Parsed project, fresh replay, source declarations, model chain and archive integrity evidence |
| `replay_project` | Fresh core replay plus numerical `result`, or `result: null` when not ready |
| `compare_scenarios` | Two to eight explicit `scenarios` sources; comparable summary/flow deltas against index 0 |
| `generate_report` | Structured JSON report; optional `format: "html"` additionally returns an escaped HTML string |
| `export_project` | Canonical archive base64, SHA-256, byte count and MIME type; no file write |

Successful schema parsing does not imply calculation readiness. The original
`READY`, `MISSING_INPUT` and `INVALID` statuses and issues are retained. A missing
active input is not filled with zero or a synthetic value. Missing/invalid
projects can still be inspected, reported and canonically archived. Their
archive may be `CHECKED` and `REPRODUCED` while their calculation remains not ready.

Each single-project outcome exposes metadata containing the exact archive scope,
model chain, base project identity, calendar, original source declarations and
layer declarations. Raw documents have `NOT_APPLICABLE` archive integrity and
`FRESH_REPLAY`; accepted archive bytes additionally carry `CHECKED`, `REPRODUCED`
and their SHA-256. Replays are recomputed before stored archive results are
accepted, including when supplied entry hashes are internally consistent.

## Comparison boundaries

Comparison evaluates each supplied project independently. It never calls the
historical comparison helpers that load a reference city's landfill or gas
settings. Every project must be ready and have the same scope, exact model chain,
base/start/end/design years and represented days. Where applicable it also
requires the same gas horizon and potential mode, operating-day accounting,
flow ledger basis, route binding kinds/streams, selected material stream,
reference element and ordered material component names. V6 additionally requires
matching water timestep, exact period calendar, surface IDs/states and area-source
identities, enabled stages, quality flow selection and pollutant IDs. A mismatch returns
`INVALID`, an `INCOMPARABLE` issue and no numeric comparison.

Only explicitly dimensioned summary/flow metrics receive deltas:

- Shared city population and generated/landfilled waste summaries.
- Landfill mass, volumes, margins, area and lift count; generated-gas mass,
  methane volume and peak total gas flow.
- The operations flow ledger with its original `OPERATIONS_FLOW_UNITS`.
- Separate HCS, SCS and transfer route loads, trips, vehicles, capacity and distance.
- Selected material wet, water, dry, six-element, uncharacterized, biodegradable
  and remaining dry masses, including ordered component mass rows.
- V6 period-horizon water totals in m3 and represented days; selected constituent
  loads in kg and flow-weighted mg/L concentrations; treatment capacity/bypass,
  recovered/concentrate water and separately conserved constituent mass fates.

The unchanged full replay remains available through replay/report tools. No
annual-series interpolation, component-name matching, currency conversion,
optimization, policy ranking or whole-system climate comparison is inferred.
Independent route overlays are not summed as new municipal waste. Material
characterization is not automatically mapped into gas or compost chemistry;
elemental and biodegradable masses remain parallel views of dry mass.

Every delta states its unit. `absolute` is scenario minus baseline in that unit;
for `fraction` metrics it remains a fraction, not percentage points. The relative
percentage is absent when a baseline is nonpositive or a value is unavailable.
Each absence has a status. If finite operands produce an unrepresentable delta,
the affected delta is null with `NUMERICAL_RANGE` and an explicit warning, never
an infinity silently converted to JSON null.

## Limits and data handling

- Raw project: 1 MiB serialized UTF-8, depth 64, 50,000 nodes.
- Archive: the unchanged 1 MiB ZIP limit, 512 KiB per part and original JSON
  depth/node/string restrictions. The adapter's canonical base64 limit is
  1,398,104 characters, derived from that byte limit.
- Comparison: two to eight scenarios, each within its own source limits.
- Adapter output: 8 MiB, bounded depth and aggregate nodes. The surrounding
  runtime may impose a stricter request/response budget and execution deadline.

Only plain finite JSON data is accepted. Accessors, sparse or extended arrays,
symbols, cycles, nonfinite numbers, forbidden object keys and callable `toJSON`
properties are rejected without execution. Human labels such as `constructor`
and `__proto__` remain valid string **values** where the original model permits
them; they are not interpreted as property names, commands or instructions.
Every result is checked for finite numbers before serialization, and no input
object is mutated. HTML escapes all user text, has a restrictive content security
policy and includes no scripts, remote assets or active source links.

Boundary failures throw a `RangeError` with a stable code: `INVALID_ARGUMENT`,
`INVALID_PROJECT`, `INVALID_ARCHIVE`, `INPUT_LIMIT` or `OUTPUT_LIMIT`. These are
transport failures, distinct from returned calculation statuses. The root facade
normalizes them into the common tool error envelope. This module does not claim
to enforce real-time cancellation of synchronous solvers; the runtime owns
bounded worker execution and cancellation.

## Scientific status and evidence

Source and stage provenance is copied as declared. `SYNTHETIC`,
`HISTORICAL_REFERENCE` and `EDITED_ASSUMPTIONS` are never upgraded to measured or
independently verified data. The shared city-only scope does not execute the gas
reference model; connected scopes retain `OPEN_REFERENCE_DISCREPANCY` and all
original warnings. Stable acceptance remains `BLOCKED_EXTERNAL_ACCEPTANCE`.
Archive integrity, deterministic replay and software tests are not independent
scientific certification or field validation.

V6 includes caller-declared climate source kind, citation, location, period of
record, retrieval date and note in the corresponding provenance layer. It does
not fetch, geolocate, interpolate or validate those declarations. Its hydrology
is a conceptual storage balance, not EPA HELP; removal coefficients express
explicit mass allocations, not demonstrated treatment performance. See
[the water project contract](water-project.md) for bindings, null semantics and
the standalone settings replay used by the actual WaterLab.

`packages/connect/tests/projects.test.mjs` checks all seven canonical encoders byte
for byte, fresh solver equality, the existing connected vector collections,
missing/invalid statuses, corrupt and consistently rehashed false results,
unknown model fingerprints, incompatible comparison bases, safe report text in
three languages, bounded inputs and nonfinite output handling. Runtime, installed
package, CLI and MCP evidence are recorded separately by their own acceptance
gates. Passing these pure adapter tests alone does not establish any particular
AI client's interoperability.

## V7 explicit MRF extension

V7 carries an unchanged material base and an optional unchanged WaterProject. Its metadata includes the MRF source/pricing/annual declarations and, when included, the water model and climate declarations. Excluded water is explicit null. All included scopes must replay successfully for complete-project READY. Read [the MRF project contract](mrf-project.md) for source identity, yearly branch replacement and archive limits.

Comparison also requires equal MRF represented periods, source/component/stage/product identities, optional scopes, explicit price currency/date and annual range/assumption. It reports component-ledger aggregate masses in tonnes/period, product purity/recovery fractions, potential revenue in the supplied currency/period, and separate annual baseline/alternative landfill totals, volumes and areas. Numeric changes to capacities, allocations, marketed fractions, prices or terminal destinations remain explicit supplied scenario choices. No price conversion, verified sale, recycling claim or downstream chemistry is inferred.

The valid maximum engine dimensions (30 components, eight stages, eight products per stage) can produce a complete result larger than the independent archive budget. Current explicit maximum fixture replays READY but fails portable export under the unchanged JSON complexity/512 KiB part/1 MiB archive bounds. Export returns a visible INVALID_ARCHIVE error; it never drops repeated components, terminal metrics or stage numerics to fit.

## V8 AD extension (PR16)

The dispatcher recognizes `openenviro-ad-project` and the original `connected-city-ad-v1` archive scope using `adProject.ts` and `adArchive.ts`. The model chain traverses `mrf` and preserves `mrf.water` when included; the shared city is still the common leaf. AD null is missing. The six tools reuse the original replay, with per-scope readiness and source declarations. Comparison requires compatible inherited scope/calendar, ordered feed identities and manual or selected terminal source. AD summary metrics carry daily mass, dry normal gas volume, reactor volume, energy and balance units. They are never summed into a city annual balance or MRF revenue. The unchanged V1–V7 tests and additional V8 vectors remain mandatory.
