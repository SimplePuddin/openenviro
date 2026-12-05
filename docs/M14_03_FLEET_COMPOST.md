# M14.03 — Fleet & Compost Python Engines

## Scope and provenance

The Python SDK ports the following existing OpenEnviro TypeScript modules:

| TypeScript source | Python module |
| --- | --- |
| `hcs.ts`, `scs.ts`, `transfer.ts` | `fleet.py` |
| `compostMix.ts`, `compostConditioning.ts`, `compostAeration.ts` | `compost.py` |
| `windrowGeometry.ts`, `compostFacility.ts` | `compost_facility.py` |

The ports use the earlier project source snapshots as the reference, not an independently revised engineering model. No TypeScript files are overwritten. Python exposes frozen dataclass inputs/results, snake_case names and `ValidationError` for invalid numerical inputs. Undefined ratios or infeasible fleet counts use `None`, never a misleading zero. Conditioning results expose optional fields rather than a discriminated JSON union; the parity tool normalizes this API difference. TransferRoute wraps a TransferInput rather than flattening the route fields.

The SDK uses no third-party runtime dependencies. Python >=3.11 is the package requirement; local verification used Python 3.13.5. Use editable installation as in M14.01.

## Fleet sizing

HCS: effective payload = nominal payload times utilization; collection time includes pickup, unloading and local travel. Haul distance is twice the one-way distance. Available working time = max(0, shift * (1 - off-route fraction) - depot minutes / 60). Required trips round up, complete trips per vehicle round down, and the dedicated vehicle count rounds up. A positive demand reserves at least one trip. SCS uses loose waste density, container utilization, vehicle volume/compaction and mass constraints; the integer search maximizes served bins per shift, breaking ties toward larger trip loads. Transfer sizing reuses HCS with no local collection distance. Transfer network routes are independent dedicated fleets.

Distances in km, payload and waste mass in metric tonnes, hours unless a field explicitly says minutes. These are uniform planned loads, not routing optimization, traffic forecasts, or a vehicle procurement recommendation. Multi-zone fleet comparison and fleet economics are not included in this port.

## Compost mix and aeration

Moisture is wet basis; carbon, nitrogen, hydrogen and oxygen are dry-basis fractions. Wet feed is partitioned into water and dry solids. C/N = total dry-basis elemental carbon mass / total elemental nitrogen mass. The conditioning solvers add one amendment and/or pure water, with exact targets and no removal or evaporation; impossible or undefined targets are returned as infeasible.

The reference Sakarya feed uses 52:4:14 wet-mass parts of food, residual paper and ash/others. These are the existing ENVE307 illustrative residual-stream assumptions, not measured feedstock chemistry or an endorsement of composting ash. Wood properties are illustrative. Aeration uses aerobic CHON oxidation with nitrogen ending as NH3 and atom masses C=12.01, H=1.008, O=16, N=14.01. O2 demand (kmol) = C + (H - 3N)/4 - O/2. Apply the same oxidation proxies and air settings as the original motor. No kinetics, biomass synthesis, nitrification, sulfur oxidation, fan or airflow-distribution design is included.

## Facility and yield

Constant trapezoidal cross section: area = (base width + top width)/2 * height; volume = area * length. Module area includes the aisle and both end clearances. Required simultaneous inventory volume = daily inflow volume * residence time. Whole windrows are reserved, separately for active and curing pads. The reference geometry is 4.5 m base, 1.5 m top, 2 m height, 50 m length, 3 m aisle and 6 m clearance per end: 300 m3 per windrow and 465 m2 per module.

Default design inputs: density 0.55 wet t/m3, 30 active days, 30 curing days, 40% volume reduction, 30% additional support area. Apparent dry-solids loss and volume reduction are independent assumptions. Yield is an apparent wet-feed balance, not measured emissions or a marketable product forecast. No equipment safety or permitting checks are performed. UI-specific feed-selection and compost scenario orchestration are not included.

Reference demonstration (rounded design feed 766.37253 t/day, moisture target 55%, existing illustrative wood properties): approximately 106.78519 t/day wood, 873.15772 t/day conditioned feed, C/N 28.96984; 159 active and 96 curing windrows, total area 15.41475 ha. These are conceptual model outputs.

## Validation

From repository root (Windows CMD):

```cmd
packages\python\.venv\Scripts\python.exe -m unittest discover -s packages/python/tests -v
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1403_parity.py
```

Expected: 135 Python unit tests (73 previous + 62 new). The new parity script requires the existing Node runtime with native TypeScript stripping. It imports actual local source files and checks 246 valid or infeasible-output cases and 7,146 scalar fields (including numbers, booleans, names and nulls), using the earlier M14.02 comparison helpers. Numerical comparison uses relative tolerance 1e-12 and absolute tolerance 1e-7, with exact nonnumeric comparison. The script does not establish equivalence for every possible input or validate field measurements. It fails on discrepancies and missing source files. Full cross-language validation is planned for M14.07.
