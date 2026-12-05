# M14.04 — Python landfill and gas engines

Development update; no changes to the TypeScript application or runtime dependencies.

## Source and API map

| TypeScript reference | Python module | Scope |
| --- | --- | --- |
| landfillCapacity.ts | landfill.py | Waste/cover airspace, annual cumulative capacity, reserve |
| landfillGeometry.ts | landfill.py | Exact horizontal sections, volume, surface area, lifts |
| landfillSizing.ts | landfill.py | Inverse dimensions, design grid, fixed-height comparison |
| landfillScenario.ts (fill-height helper) | landfill.py | Inverse fill elevation |
| landfillPhases.ts | landfill_phases.py | Longitudinal capacity allocation, fixed-plan stress test |
| buswell.ts, landfillGas.ts | landfill_gas.py | Stoichiometric potential, annual FOD |
| methaneManagement.ts | methane.py | Collection, cover oxidation, flaring, engine slip, scheduled changes |
| energyRecovery.ts | methane.py | Annual CHP, capacity, uptime, operating economics, rerouting |
| climateImpact.ts | climate.py | Direct methane CO2e, separate energy benefit, overrides and sensitivities |
| gasScenario.ts | gas_scenario.py | Integrated annual gas/energy/climate scenario |

Frozen dataclasses define inputs; new results are plain nested dictionaries with
snake_case keys. Undefined ratios, peaks or capacities are None, not zero.
All input masses are wet metric tonnes unless explicitly stated otherwise.
Density is t/m3 for compacted waste and kg CH4/m3 for gas. Fractions are 0–1
unless explicitly defined as an unrestricted nonnegative ratio (cover, reserve,
support area, etc.). Gas volumes require one consistent reference basis.

## Engineering conventions retained from the source

- Waste airspace = accepted mass / compacted density. Cover is a ratio of waste
  airspace, not total airspace. Reserve is a design allowance, not consumed space.
- Rectangular horizontal section area is quadratic in height. Simpson integration
  is exact for these ideal sections. Phase slices use piecewise quadratic clipping;
  shared external slopes are not repeated at each internal phase boundary.
- Landfill phase stress checks retain the baseline boundaries and do not borrow
  capacity from other phases. A shortfall is an annual indicator, not an exact date.
- Buswell uses dry CHON, uniform biodegradation proxies, atomic masses C 12.01,
  H 1.008, O 16, N 14.01 and 22.414 Nm3/kmol. NH3 is a stoichiometric product,
  not a gas-phase prediction. It excludes sulfur and dissolved gases.
- LandGEM-style first-order recurrence: Q[y] = Q[y-1] exp(-k) + M[y-1] L0 F(k),
  where F(k) = k/10 * sum(exp(-k*j/10), j=1..10). Acceptance first contributes
  in the following year. Annual estimates are summed, not integrated continuous
  generation; hourly equivalents use 8760 hours. The model is not calibrated here.
- Generated methane = oxidized + destroyed + atmospheric emissions. Cover
  oxidation applies to uncollected methane. Candidate engine feed not processed
  because of capacity or availability is rerouted to an assumed adequate flare.
- Project emissions are distinct from counterfactual electricity/heat displacement.
  The GWP factors and gas density are inherited from the existing TypeScript model;
  this update does not independently revalidate the cited scientific constants.
- Default CHP: LHV 35.9 MJ/m3, electrical 35%, thermal recovery 40%, useful heat
  50%, parasitic load 5%, availability 90%, gross nameplate 4000 kW. Fixed O&M
  applies in every modeled year, as in the original engine. Currency is user-defined.

## Reference: Sakarya 2031–2060, gas projection through 2110

Reference population 1,123,693 in 2025; annual population growth
0.016471447950239335; 1.1 kg/person/day; 365 represented days per year;
30% recycling, composting 50% of residual, zero compost rejects; density 0.8 t/m3;
cover/waste 0.2; reserve/occupied 0.2; mound 1040 x 720 x 20 m, slope 3H:1V,
25% support area. Manual L0=100 m3 CH4/t, k=0.05/year, methane fraction 0.5;
collection 2035–2080 inclusive; 75% collection, 10% cover oxidation, 80% of
collected methane nominated for energy, flare destruction 99%, engine running
methane destruction 98%; GWP100=25.3, gas density 0.716 kg/m3, electricity
credit 0.4 tCO2e/MWh and no heat credit. These are reference screening inputs.

| Output | Reference |
| --- | ---: |
| Accepted waste (t) | 6,688,167.573973496 |
| Occupied airspace (m3) | 10,032,251.360960241 |
| Design target incl. reserve (m3) | 12,038,701.63315229 |
| Available mound airspace (m3) | 12,960,000 |
| Total site area (ha) | 93.60 |
| Theoretical Buswell potential (Nm3/t wet) | 126.56018814512198 |
| Peak year / total gas (m3/year) | 2061 / 36,607,857.7044618 |
| 2061 net electricity (MWh) | 29,959.2 |
| Cumulative net electricity (MWh) | 931,241.9938976207 |
| Cumulative emitted methane (t) | 161,583.49447657878 |
| Cumulative modeled net benefit (tCO2e) | 6,658,873.553281838 |

## Verification

Run from the repository root after editable installation:

```cmd
packages\python\.venv\Scripts\python.exe -m unittest discover -s packages/python/tests -v
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1404_parity.py
```

Expected on the reference source snapshot: 206 Python tests (135 existing, 71 new),
439 cross-language cases (429 valid results, 10 matching rejections), 231451
scalar result fields compared (numbers, strings, booleans and nulls). The parity
runner imports actual TS files via Node native TypeScript stripping, and uses the
existing M14.02 comparator (relative tolerance 1e-12, absolute tolerance 1e-7,
exact comparison of non-numeric values and structure). Prior 942 TS tests are
unchanged. The comparisons are selected regression cases, not a proof of equality
for all possible inputs or a validation against field observations.

## Boundaries / remaining work

No UI, complete landfillScenario stress-wrapper, city workspace, scenario JSON
schema integration or fleet economics port is added in this milestone. Independent
capacity and phase/stress functions and integrated gas API are available. Full
City Scenario API follows in M14.05. Gas generation assumes planned intake even
if capacity is insufficient; no automatic truncation. No geotechnical stability,
leachate, liner/final-cap displacement, settlement, internal working faces or berms
are calculated. CHP assumes uniform supply, sufficient flare capacity and a
consistent gas basis. Climate output is comparative screening, not regulatory
inventory or carbon credits, and not a full waste-system life-cycle assessment.
Defaults are not independently measured site data or verified national factors.
Package remains development version 0.1.0; no public publishing is performed.
