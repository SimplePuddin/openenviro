# M14.05: Integrated City Scenario API

## Scope and provenance

`CityScenario` mirrors `packages/core/src/cityScenario.ts` schema v1; the
16 `CitySimulationResult.metrics` keys and units mirror
`scenarioComparison.ts`. The implementation calls existing Python numerical
engines from M14.02-M14.04. No additional engineering equations are introduced.
Fleet, compost and phase outputs extend the shared comparison metrics with
reference screening calculations; they do not represent live web UI state.

## Input and output contract

- Python 3.11+, no third-party runtime dependencies. `CityScenario` and
  `CityProjection` are frozen dataclasses. The constructor validates the
  projection, including numerical overflow. `CityProjection` defaults are the
  Sakarya reference inputs; explicitly replace them for other cities.
- `CityScenario.sakarya_reference()` matches the TS reference with the full
  report-specific geometric growth fraction (0.016471447950239335), not the
  two-observation fit or the rounded design-year population.
- `from_dict`, `from_json`, `from_file` read exact v1 camelCase web inputs.
  `to_dict` and `to_json` output editable web inputs, not calculated results.
  JSON uses UTF-8, optional initial BOM, maximum 2,000,000 UTF-16 code units.
  Unknown/missing fields, invalid schema versions, non-finite numbers,
  duplicate JSON keys, and unpaired Unicode surrogates are rejected. Duplicate
  keys and malformed Unicode are intentionally stricter than plain JSON.parse.
- Library backups are validated before selecting a record. Use the outer saved
  record ID. Limit 100 records. Timestamp validation uses Python's supported
  calendar years (1-9999); unusual ISO year 0000 is not supported.
- Calendar years 1-9999, 1-200 inclusive operating years, design year inside
  the operating period, represented days 1-366, nonnegative base population
  and waste rate, growth fractions >= -1, management fractions in [0,1].
- `simulate()` accepts optional `CityEngineeringSettings`. Defaults are the
  reference screening basis. Result dataclasses are frozen at the top level;
  nested result dictionaries remain mutable calculation snapshots.
- `results.to_dict()` returns a new structured result snapshot (including
  input templates, resolved gas dates, warnings and all 16 metrics). Serialize
  using `json.dumps(..., allow_nan=False)` for standard JSON. Results JSON is
  intentionally not accepted as editable scenario JSON.

## Reference settings and model boundaries

| Field | Basis |
| --- | --- |
| Collection fleet | HCS 4 t nominal payload, 90% utilization; SCS 0.8 m3 bins, 90% utilization, 0.25 t/m3 loose density, 20 m3 body, 2x compaction and 10 t payload. 20 km one-way haul. Both use all generated design-year waste. |
| Transfer | Hypothetical final landfill-feed haul; 20 t nominal payload, 90% utilization, 36 km one-way haul. |
| Fleet timing | Prior M14.03 reference time coefficients, 8 h shift, 15% off-route time. See template fields for exact values. HCS/SCS are alternatives, and transfer is a separate service; never add them to infer a real city fleet. |
| Compost | Reference mixture (food, residual paper, ash/others); 20% moisture wood chips, target 55% moisture. Existing aeration and windrow/product models. Composition remains fixed even if allocation fractions change. |
| Landfill | Compacted density 0.8 t/m3, cover volume 20% of waste volume, reserve 20% of occupied volume, 1040 x 720 m base, 20 m height, 3H:1V slopes, support area 25%. Ten-year phases. |
| Gas | Reference sample, manual L0=100 m3/t, k=0.05/year, CH4 volume fraction 0.5, 50 post-closure years. Collection starts 4 years after first operating year and ends 20 years after last operating year. |
| Energy and climate | Existing M14.04 default assumptions, 4 MW installed generator, 75% methane collection, 35% electrical efficiency, GWP100=25.3, 0.4 tCO2e/MWh electricity displacement. |

The daily load fields in the fleet templates, wet feed and initial moisture in
the compost facility template, and waste schedule and collection dates in the
gas template are replaced by connected city calculations. The other fields are
preserved. A custom template does not change the shared scenario JSON schema.

The result `waste` is the selected design-year annual waste row; `schedule`
contains every operating year. `landfill.total_mass` is planned accepted wet
waste mass. The capacity engine adds cover soil volume, but gas receives only
annual waste mass. There is no automatic capacity truncation; an undersized
site triggers a warning. Gas outputs use the modeled planning horizon and
nominal 8760 h/year even for nonstandard represented-day counts.

If gas dates or gas inputs are outside model limits, gas/energy/climate and
corresponding metrics are `None`; `gas_error` and warnings explain the failure.
Invalid core city, fleet, compost or landfill inputs generally raise
`ValidationError`. A valid but infeasible fleet can have undefined vehicle
counts. An unreachable positive-feed moisture target has `None` facility and
aeration. Zero compost feed has no defined recipe, but zero area/air demand.
Zero gas generation has no peak year (peak is `None`) but valid zero gas and
energy totals. Undefined ratios are not silently replaced by zero.

## Reproducible examples

```python
from dataclasses import replace
from pathlib import Path
from openenviro import CityScenario, CityEngineeringSettings

s = CityScenario.sakarya_reference()
r = s.simulate()
print(r.population, r.daily_waste)
print(r.fleet.hcs.required_vehicles, r.fleet.scs.required_vehicles)
print(r.compost.facility.total_area_ha)
print(r.landfill.total_mass, r.landfill.geometry['total_site_area']/10000)
print(r.gas['peak']['year'], r.energy['totals']['net_electricity_mwh'])
print(r.climate['totals']['net_climate_benefit_tco2e'])
Path('sakarya-reference.json').write_text(s.to_json(), encoding='utf-8')
assert CityScenario.from_file('sakarya-reference.json') == s

# This is a separate reference scenario, not a mutation of the original.
circular = replace(s, id='sakarya-circular', name='Sakarya Circular',
                   origin='user-defined', note='Alternative planning scenario',
                   projection=replace(s.projection, recycling_fraction=.6,
                                      compost_fraction_of_residual=.7))
print(circular.simulate().metrics)

# Explicit flare-only engineering settings; not part of editable city JSON.
a = CityEngineeringSettings()
flare = replace(a, gas_template=replace(a.gas_template,
    energy=replace(a.gas_template.energy, installed_capacity_kw=0)))
print(s.simulate(flare).metrics['netElectricity'])  # 0
```

## Reference result and units

| Quantity | Expected (rounded) |
| --- | ---: |
| Design population, persons | 1,990,577.63 |
| Generated waste, t/day | 2,189.64 |
| Compost feed, t/day | 766.37 |
| HCS vehicles (whole-city alternative) | 122 |
| SCS vehicles (whole-city alternative) | 222 |
| Transfer vehicles (landfill feed only) | 11 |
| Compost facility, ha | 15.41475 |
| Lifetime accepted waste, t | 6,688,167.57 |
| Occupied airspace, m3 | 10,032,251.36 |
| Site area, ha | 93.60 |
| Peak total gas, m3/year | 36,607,857.70 |
| Peak year | 2061 |
| Cumulative net electricity, MWh | 931,241.99 |
| Cumulative modeled climate benefit, tCO2e | 6,658,873.55 |

`metrics` deliberately uses the web camelCase keys, including percentage-valued
`landfillShare` and `capacityUtilization` (not fractions). `netElectricity` is
MWh over the modeled period, `peakGas` m3/year, `emittedMethane` tonnes CH4 and
`climateBenefit` tonnes CO2e. Climate benefit is relative to the scenario's own
no-collection baseline, not whole-system LCA. Do not use it alone to rank
recycling/composting alternatives or issue carbon credits.

## Verification

From the repository root (Windows CMD):

```cmd
packages\python\.venv\Scripts\python.exe -m unittest discover -s packages/python/tests -v
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1405_parity.py
```

55 new tests cover validation, editable JSON/backup imports, immutable inputs,
result snapshots, reference outputs, alternate assumptions, zero streams and
horizon/capacity failures. The parity tool uses actual local TS source via Node
native TS stripping. It compares 29 integrated cases (including the full gas,
annual waste, fleet, compost, capacity and phase result objects), plus two web
JSON export checks. Relative tolerance 1e-12 and absolute tolerance 1e-7 from
M14.02. It does not compare every warning's wording, custom Python-only
engineering settings or live browser state. Prior parity scripts are still
necessary. This is software verification, not independent scientific validation.
