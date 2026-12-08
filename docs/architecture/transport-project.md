# Connected transport project v1

PR09 captures the actual independent HCS, SCS and transfer laboratory settings together with the existing connected operations project. The new top-level document is `openenviro-transport-project`, schema version `1`, numerical model `connected-transport-v1`. Its archive uses version **4** and scope `connected-city-transport-v1`.

The nested `operations` record is an unchanged `OperationsProject`. The city, landfill, gas, network fleet, economics and compost calculations retain their previous input meaning, stage order, model fingerprints and numerical solvers. All three independent route studies are saved together, even when the UI displays only one mode. A route's own settings and source declaration remain independent from the connected fleet comparison.

## Portable inputs and effective inputs

`routes` has exactly three fields: `hcs`, `scs` and `transfer`. Each contains an exact `input` object and a `load` discriminated union:

```ts
type TransportLoad =
  | {kind: 'manual'}
  | {kind: 'stream'; stream: TransportLoadStream; share: number};
```

All coefficients of the corresponding existing solver are explicit. `depotMinutes` is required in every mode, including when it is zero. The active HCS fields include pickup, unloading, site and local/haul coefficients; the active SCS fields include container, density, vehicle, payload, service and between-stop coefficients; transfer includes loading, unloading, site and haul coefficients. The exact field lists are exported as `TRANSPORT_INPUT_FIELDS` and mirrored in the JSON schema and Python contract.

Manual mode saves and replays `input.dailyWaste`. Stream mode requires the canonical inactive value `input.dailyWaste = 0`; replay substitutes the selected source multiplied by `share` into `effectiveInput.dailyWaste`. This zero is an input placeholder, not a statement that the bound route carries no waste. Each result exposes its complete `effectiveInput` alongside the unmodified solver result.

The UI's dormant manual text, inactive controls for other modes, selected tab and other presentation state are outside the portable record. Transaction guards and rollback preserve local raw state. A stream import must not overwrite the current dormant manual text. Returning to manual mode uses that local text. Source notes describe declared assumptions; they do not establish external verification.

## Allowed load sources

All six sources use **design-year tonnes per day**. `share` is a finite dimensionless value in the closed interval `[0, 1]`.

| Load reference | Existing operations field | Meaning |
| --- | --- | --- |
| `municipal.generated` | `generated` | City generated waste |
| `municipal.residual` | `residual` | Waste remaining after recycling |
| `municipal.compostAllocated` | `compostAllocated` | Municipal allocation to compost before rejects |
| `municipal.directLandfill` | `directLandfill` | Direct municipal landfill allocation |
| `municipal.landfill` | `landfill` | Total municipal landfill intake including compost rejects |
| `fleet.transferLoad` | `fleetTransferLoad` | Current connected network load assigned to transfer |

The transfer reference comes from the actual connected network's zone allocation. It is not an alias for total generated waste. An all-direct network produces a calculated zero transfer load. Missing, null, negative or nonfinite source values fail explicitly, including when `share` is zero. They never become a fallback manual or zero load.

These references supply loads for independent route studies. Binding all three studies to the same city stream does not allocate that stream three times. Route results must not be summed with each other or with the network fleet result. The wrapper does not create a general material graph, infer an origin/destination topology, optimize multiple routes together, or introduce a new disposal or chemistry model.

## Disclosed flow boundaries

`TransportResult` contains the unchanged operations result, `designYear`, `representedDays`, three route results, warnings and a fixed 18-row `flowCatalog`. Every row exposes `id`, `scope`, `role`, `unit`, `value`, `availability` and its original `sourceField`.

`unit` is always `t/day`. `representedDays` comes from the operations design-year ledger and has the meaning days/year. It provides context and does not silently annualize any flow. A calculated zero has `availability: 'CALCULATED'`. A missing process calculation remains `value: null` with `availability: 'NOT_CALCULATED'`.

| Catalog ID | Scope | Role | Source field |
| --- | --- | --- | --- |
| `municipal.generated` | municipal | source | `generated` |
| `municipal.recycled` | municipal | destination | `recycled` |
| `municipal.residual` | municipal | intermediate | `residual` |
| `municipal.compostAllocated` | municipal | intermediate | `compostAllocated` |
| `municipal.compostReject` | municipal | intermediate | `compostReject` |
| `municipal.compostRetained` | municipal | destination | `compostRetained` |
| `municipal.directLandfill` | municipal | intermediate | `directLandfill` |
| `municipal.landfill` | municipal | destination | `landfill` |
| `fleet.service` | service | overlay | `fleetServiceLoad` |
| `fleet.directDelivery` | service | overlay | `fleetDirectDelivery` |
| `fleet.transferLoad` | service | overlay | `fleetTransferLoad` |
| `process.externalAmendment` | compostProcess | external | `externalAmendment` |
| `process.conditioningWater` | compostProcess | external | `conditioningWater` |
| `process.conditionedFeed` | compostProcess | intermediate | `conditionedFeed` |
| `process.waterAddition` | compostProcess | external | `processWaterAddition` |
| `process.grossProduct` | compostProcess | destination | `grossCompostProduct` |
| `process.drySolidsLoss` | compostProcess | loss | `apparentDrySolidsLoss` |
| `process.waterRemoval` | compostProcess | loss | `apparentWaterRemoval` |

Municipal destinations close the original municipal ledger. Intermediate rows must not be added again. Service rows describe overlapping handling quantities, not additional generated mass. Compost process rows disclose external additions and apparent process losses separately; gross compost product never replaces municipal compost retention or landfill allocation. Infeasible conditioning retains the seven unavailable process rows as null without erasing the calculated municipal and service rows.

## Validation and replay states

`parseTransportProject` requires exact plain data objects with no extra or missing keys, symbols, inherited instances or accessors. It does not execute input getters. Every numerical coefficient must be a finite number; booleans and numeric strings are rejected. It normalizes negative zero. Notes are limited to 2,000 UTF-16 code units and reject invalid surrogate/control text. Each nested legacy record retains its own existing validation.

Physically invalid finite route coefficients are evaluated by the original solvers. Both SCS reported capacity limits must additionally be safe integers, including when only the smaller limit would govern selection. This wrapper-level portability check matches Python without changing either solver. Overflow does not enter a serialized result.

Replay returns the existing status pattern:

| Status | Result | Meaning |
| --- | --- | --- |
| `MISSING_INPUT` | null | Required nested city inputs are missing |
| `INVALID` | null | The existing operations stage or one independent route failed calculation |
| `READY` | complete result | Every required stage replayed; individual designs may still be explicitly infeasible |

For route calculation failures, the issue section is `hcs`, `scs` or `transfer`, with code `CALCULATION`. An infeasible route retains `feasible: false`, null required vehicles and its solver diagnostics while the top-level replay remains `READY`. No previous successful result is retained after a failure. Source parsing failures reject the document before replay.

The lightweight `transportLoad.ts` and `transportRoutes.ts` modules support live route calculation without importing the connected operations/archive runtime. `evaluateTransportRoute(mode, settings, sources)` can use validated live municipal/network sources even while an unrelated operations panel has invalid local text.

## Numerical identity and acceptance

`transportIdentity.ts` hashes the sorted map of 38 transitive TypeScript source files with SHA-256 after CRLF-to-LF normalization. This map includes the new document/route/load boundaries, old operations/engineering orchestration, inherited identities and all numerical/default dependencies. The identity module itself is excluded to avoid a circular digest. A source change requires regenerating the fingerprint, contract, schema and example archives; identity tests compare the map with actual source bytes.

The independent analytic case uses a one-tonne municipal ledger and separate 12 t/day route studies. HCS and transfer each have a one-tonne payload, one-hour trip and eight-hour shift: 12 trips, eight trips per vehicle, two required vehicles. SCS has one-tonne bins, volume and mass capacities of ten bins, and one hour of service per bin. The actual time-constrained selection is eight bins per trip, two trips, two vehicles and four bins on the final trip. These route quantities remain independent of the one-tonne city ledger.

The 38 cross-language cases cover five profiles, every allowed binding, shares zero/one, mixed sources, zero loads, all-direct/all-transfer networks, valid route and compost infeasibility, external additions, process water, missing/invalid nested inputs, each invalid route, both unsafe SCS limits, overflow, Unicode and the maximal existing annual horizon. See [transport-archive.md](transport-archive.md) for offline verification commands and bounds.
