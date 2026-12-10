# Common facility network V1

Status: declared daily gross-mass screening; detached SDK candidate. This is an explicit routing ledger, not a material composition, treatment yield, emissions, LCA, plant design, optimization or permit model. It implements the first bounded portion of F03.03/F03.05 and A01. It does not infer data or alter any existing city or V1-V9 archive.

## Contract

All amounts are kg/day on the gross (wet waste, added agents and products) mass basis for one declared representative day. Use the same period and system boundary for every node. A source introduces external mass; a facility receives upstream mass and may introduce an independently declared external addition; a sink is an explicit terminal, not a proof of final disposal or product suitability. Every node has declared provenance. For every external stream use a unique `externalStreamId` and its `externalSource`; use `null` for both only when no external mass is introduced. This detects duplicate *declared IDs* within one network; it cannot detect a physically identical feed relabeled with a new ID or an overlapping external city project. No claim of global source ownership is made. `maxIncomingKgPerDay` and `capacitySource` are paired; explicit null means capacity not assessed. Capacity applies to incoming throughput, not to external agents, and does not certify feasibility. Zero is explicit and distinct from missing.

A network has `schemaVersion: "openenviro-facility-network-v1"`, `nodes` (2-128), `routes` (1-512); each node has `id`, `kind` (`source`, `facility`, `sink`), `externalKgPerDay`, `externalStreamId`, `externalSource`, `maxIncomingKgPerDay`, `capacitySource`, `outputs` (up to 32 `{id,kgPerDay}` ports), `source`. Sources have no inbound route and no capacity. Sinks have no output or external input/capacity. Each `{fromNode,fromPort,toNode,kgPerDay}` route names an existing port and target. Port IDs are unique per node; node IDs and declared external stream IDs are unique within the graph. ID syntax is ASCII `[A-Za-z][A-Za-z0-9_-]{0,63}`. All quantity inputs must be finite, nonnegative, and at most 1e12 kg/day. The upper bound is a software guard, not a physical applicability claim. Source objects contain `kind` (`SYNTHETIC`, `ASSUMPTION`, `PUBLISHED`, `MEASURED`) and nonblank `citation`; the declaration itself is not verified.

Port allocation sum equals its declared quantity; every port including zero has an explicit route. Multiple distinct destinations are allowed. Repeated identical routes, missing destinations, unknown ports, unconnected sinks/facilities, incoming source routes and cycles (including zero-rate cycles) fail closed. Topological order uses ASCII node IDs for deterministic ties. At each node:

`received + external = declared outputs + terminal mass`

At system boundary: `sum(external) = sum(terminal)`. These are gross mass checks; dry material and water may transform chemically and are not assumed to be separately conserved. The algorithm checks each quantity with absolute/relative tolerance `1e-10 * max(1, abs(a), abs(b))`, consistent with the existing thermal gross mass ledger. Residuals remain visible; no correction or redistribution is performed. Incoming capacity is tested at the same numerical tolerance. The result includes ordered node IDs, sorted node ledgers, external and terminal totals, and residuals. Any malformed or unbalanced input fails rather than returning a partial passing ledger.

## Thermal adapter

The adapter consumes the **complete serialized thermal record**, replays the existing versioned scientific solver, checks the original fingerprint and stored results, and requires a destination ID for every product and `bypass`. It derives separate source ports for processed feed and bypass: bypass never enters the thermal reactor. Gasification agents (oxygen, nitrogen, steam) are external mass from the original model and their source is preserved. The facility's capacity and yield provenance come from the original record. User-selected terminal IDs can merge multiple outputs but cannot be `feed` or `thermal`. The adapter derives a local network with reserved external IDs `thermal-feed` and `thermal-agent`; when integrating multiple networks these need explicit namespace/source ownership mapping, not blind concatenation. `authenticity: NOT_ESTABLISHED` is retained. No destination is assumed to be appropriate for storage, sale, landfilling or use. Never add these counterfactual mass results to existing live city totals.

TypeScript candidate ESM SDK:

```ts
import { makeThermalRecord } from '@simplepuddin/openenviro-core/thermalRecord';
import { makeThermalFacilityNetwork, validateFacilityNetwork } from '@simplepuddin/openenviro-core/facilityNetwork';
// input is an explicit, validated PyrolysisInput with declared yield data.
const record = makeThermalRecord('pyrolysis', input);
const result = makeThermalFacilityNetwork(JSON.stringify(record), {
  bypass: 'bypass-store', char: 'char-store', organicCondensate: 'oil-store',
  noncondensableGas: 'gas-treatment', aqueous: 'water-treatment',
});
const ledger = validateFacilityNetwork(result.network);
```

Python candidate SDK:

```python
import json
from openenviro import make_thermal_record, make_thermal_facility_network, validate_facility_network
record = make_thermal_record('pyrolysis', input_data)
result = make_thermal_facility_network(json.dumps(record), {
    'bypass': 'bypass-store', 'char': 'char-store', 'organicCondensate': 'oil-store',
    'noncondensableGas': 'gas-treatment', 'aqueous': 'water-treatment',
})
ledger = validate_facility_network(result['network'])
```

Use the published-in-repository synthetic vectors in `thermal-reference-vectors.json` to reproduce a complete input. These are candidate SDK APIs; no registry publication implied.

## Independent acceptance example and limits

A synthetic source provides 1,000 kg/day, split 700 to sorting and 300 to landfill. Sorting adds 100 kg/day of externally declared material and sends 500 to a market terminal, 300 to a finishing facility. Finishing sends 200 to landfill and 100 to a separate terminal. Total external = 1,100, terminals = 500 landfill + 500 market + 100 other = 1,100 kg/day. Internal flows are not counted again. This hand ledger checks splitting, mixing, two facilities, external addition, capacity and terminal totals. The existing seven independent thermal reference inputs exercise idle, wet, capacity-limited and agent-added cases. Both implementations test invalid quantities, missing and excess routing, duplicate identities, invalid sources and cycles. The CI parity tool compares the complete thermal-derived network and result in both languages. Installed SDK tests run the actual packaged API. These are software tests, not independent field validation.

Next: thermal Connect/MCP surface; shared live project stream identity, explicit material/element/energy/water vector contracts, time-series planning and eventual well-defined recycle convergence. Existing full offline coverage is retained. No web import of this SDK module is introduced in V1; real Node24 build and all earlier acceptance gates remain mandatory. Do not treat a detached gross-mass ledger as the full universal process graph.
