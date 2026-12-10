# OpenEnviro Python SDK

Independent Python SDK for the OpenEnviro environmental engineering project.
**Development status:** 0.1.0 alpha release candidate (M14.08). The integrated city API joins the population, waste, fleet, compost, landfill, gas, energy and climate engines. Web CityScenario v1 JSON interchange is supported.

## Local installation (Windows CMD, repository root)

Python 3.11 or newer is required. Use a dedicated virtual environment:

```cmd
py -3 --version
py -3 -m venv packages\python\.venv
packages\python\.venv\Scripts\python.exe -m pip install -e packages/python
packages\python\.venv\Scripts\python.exe -m openenviro --version
packages\python\.venv\Scripts\python.exe -m unittest discover -s packages/python/tests -v
```

If the `py` launcher is unavailable but `python` is Python 3.11 or later, use `python` instead of `py -3` in the first two commands. The SDK has no third-party runtime dependencies. pip may need to obtain setuptools in the build environment during initial installation. Do not install an unrelated public package named `openenviro`; install this local source directory.

## Linux / macOS

```sh
python3 -m venv packages/python/.venv
packages/python/.venv/bin/python -m pip install -e packages/python
packages/python/.venv/bin/python -m openenviro --version
packages/python/.venv/bin/python -m unittest discover -s packages/python/tests -v
```

## Implemented API

```python
import openenviro
from openenviro import OpenEnviroError, ValidationError

print(openenviro.__version__)  # 0.1.0
```

The public numerical API now includes:

```python
from openenviro import project_population, daily_waste, allocate_waste
from openenviro import project_landfill_schedule

p = project_population(2008, 851292, 2025, 1123693, 2060)
print(p.arithmetic, p.geometric)

waste = daily_waste(1990578, 1.1)
allocation = allocate_waste(waste, 0.30, 0.50)
print(waste, allocation.landfill)

schedule = project_landfill_schedule(
    base_year=2025, base_population=1123693,
    annual_population_growth=0.016471447950239335,
    start_year=2031, end_year=2060, base_waste_rate=1.1,
    recycling_fraction=0.30, compost_fraction_of_residual=0.50,
)
print(schedule.total_landfill_mass)  # approximately 6688167.574 t
```

The two-observation geometric fit uses a compound rate; the annual Sakarya
reference uses the arithmetic mean of historical year-over-year rates as an
explicit growth input. They are different models and must not be conflated.
M14.02 and M14.03 results are frozen dataclasses. `dataclasses.asdict` converts them to dictionaries. M14.04 uses frozen input dataclasses and fresh nested snake_case result dictionaries to support tabular analysis and JSON serialization.
`_validation` remains internal. Python and web release versions are independent.

## Cross-language check (optional, from repository root)

```cmd
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1402_parity.py
```

Requires the repository's existing Node installation with native TypeScript
stripping support. Compares valid cases against the actual local TypeScript
files, with relative tolerance 1e-12 and absolute tolerance 1e-7. Not a substitute
for the full cross-language validation planned in M14.07. See
`docs/M14_02_POPULATION_WASTE.md` for scope, provenance and limitations.

## Numerical conventions

The existing TypeScript engine is the reference for future model ports. Use binary64 floating point, persons, metric tonnes, kg/person/day, cubic metres, MWh and explicit fractions in [0, 1] where those are the original model units. Preserve full precision until presentation. Reject non-finite numbers and invalid parameters. Preserve distinctions such as a zero result versus an undefined result (`None`). Compare floating-point values using documented model-specific tolerances, not premature rounding.

## Next milestones

- M14.02: population and waste models (implemented).
- M14.03: collection fleet and compost models (implemented; see scope below).
- M14.04: landfill and gas models (implemented; see below).
- M14.05: integrated City Scenario API (implemented).
- M14.06: reproducible notebook examples.
- M14.07: cross-language numerical equivalence tests.
- M14.08: release metadata, package validation, and distribution preparation.

## Distribution status

Local development only. No public PyPI publication is implied. Verify the repository's LICENSE, include the applicable license and notices in distribution metadata, and check package-name availability before publishing. This foundation does not change the existing repository license.

## Fleet and compost (M14.03)

```python
from openenviro import (
    HCSInput, calculate_hcs, CompostAmendment, sakarya_compost_feed,
    solve_moisture_target, CompostFacilityInput, calculate_compost_facility,
)

fleet = calculate_hcs(HCSInput(
    daily_waste=766.37253, nominal_payload=4, utilization=.9,
    pickup_minutes=5, unloading_minutes=5, site_minutes=25,
    local_distance_km=1, local_a=.060, local_b=.042,
    haul_one_way_km=20, haul_a=.0022, haul_b=.014,
    shift_hours=8, off_route_fraction=.15,
))
print(fleet.required_vehicles)

feed = sakarya_compost_feed(766.37253)
conditioned = solve_moisture_target(feed, CompostAmendment('Wood chips', .2, .495, .002), .55)
if conditioned.feasible and conditioned.mix is not None:
    facility = calculate_compost_facility(CompostFacilityInput(conditioned.mix.total_wet_mass))
    print(conditioned.amendment_mass, facility.total_area_ha)
```

Run the independent cross-language check from the repository root:

```cmd
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1403_parity.py
```

See `docs/M14_03_FLEET_COMPOST.md` for assumptions and boundaries. Multi-zone HCS/SCS comparison, fleet economics, and the UI-specific compost scenario/feed-selection wrappers are not ported in M14.03. The numerical solvers and individual-route / transfer-network models are independent of the web interface.


## Landfill and gas (M14.04)

```python
from openenviro import (
    project_landfill_schedule, LandfillCapacityYear, LandfillGeometryInput,
    calculate_landfill_geometry, calculate_landfill_capacity_schedule,
    calculate_landfill_phases, LandfillGasWasteYear, GasScenarioInput,
    calculate_gas_scenario,
)

schedule = project_landfill_schedule(
    base_year=2025, base_population=1123693,
    annual_population_growth=0.016471447950239335,
    start_year=2031, end_year=2060, base_waste_rate=1.1,
    recycling_fraction=.30, compost_fraction_of_residual=.50,
)
geometry = LandfillGeometryInput()
g = calculate_landfill_geometry(geometry)
capacity = calculate_landfill_capacity_schedule(
    [LandfillCapacityYear(annual_landfill=r.annual_landfill,
                          compacted_density=.8,
                          cover_fraction_of_waste_volume=.2,
                          year=r.year) for r in schedule.rows],
    reserve_fraction=.2, available_airspace=g['gross_volume'],
)
phases = calculate_landfill_phases(geometry, capacity['rows'], [2040, 2050, 2060], .2)
result = calculate_gas_scenario(GasScenarioInput(
    waste=tuple(LandfillGasWasteYear(r.year, r.annual_landfill) for r in schedule.rows),
))
print(capacity['occupied_volume'])  # approximately 10032251.36 m3
print(result['gas']['peak']['year'])  # 2061
print(result['energy']['totals']['net_electricity_mwh'])  # approximately 931241.99 MWh
print(result['climate']['totals']['net_climate_benefit_tco2e'])  # approximately 6658873.55 tCO2e
```

The M14.04 API exposes independent capacity, geometry, inverse sizing, lifts,
phase/stress tests, Buswell, first-order decay, methane management, energy and
climate functions plus their integrated gas scenario. Result dictionaries are
not immutable; treat them as calculation snapshots. Units and assumptions are
described in `docs/M14_04_LANDFILL_GAS.md`. This is a planning-level model, not a
permit, geotechnical stability check, plant sizing certification or verified
carbon inventory. The gas schedule uses planned accepted waste and does not
truncate intake at the available capacity. The whole-city API is described below.

```cmd
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1404_parity.py
```

This command compares results with the actual local TS source. It checks the
full nested result objects (including strings, booleans and nulls) plus selected
invalid input rejections. The older M14.02 and M14.03 checks remain available.


## Integrated City Scenario (M14.05)

```python
from dataclasses import replace
from openenviro import CityScenario, CityEngineeringSettings

reference = CityScenario.sakarya_reference()
results = reference.simulate()
print(results.population, results.daily_waste)
print(results.fleet.hcs.required_vehicles)  # alternative HCS design
print(results.compost.facility.total_area_ha)
print(results.landfill.total_mass)
if results.gas is not None:
    print(results.gas['peak'])
    print(results.energy['totals']['net_electricity_mwh'])
    print(results.climate['totals']['net_climate_benefit_tco2e'])
print(results.warnings)

circular = replace(reference, id='sakarya-circular', name='Sakarya Circular',
                   origin='user-defined', note='Alternative planning scenario',
                   projection=replace(reference.projection,
                       recycling_fraction=.60,
                       compost_fraction_of_residual=.70))
print(circular.simulate().metrics)
```

Export a saved city scenario from the web Scenario Manager (not the Results
JSON from Data Export), then load it using `CityScenario.from_file(path)`.
Full library backups can be read with `CityScenario.from_library_file(path,
record_id)` using the **saved record ID**, not the scenario's inner ID. Use
`Path('scenario.json').write_text(scenario.to_json(), encoding='utf-8')` to
create an editable scenario compatible with the web importer. `results.to_dict()`
is a calculated snapshot, not an editable scenario file.

Default settings are fixed reference screening assumptions. HCS and SCS are
alternative estimates for collecting all generated waste; do not add their
vehicle counts. Transfer uses final landfill feed as a hypothetical haul load.
Compost uses the reference waste recipe and wood-chip conditioning. Gas assumes
planned annual accepted waste, not an enforced site-capacity intake cap. Live
web lab-specific settings are not saved in CityScenario v1. Python settings may
be changed separately using `dataclasses.replace(CityEngineeringSettings(), ...)`;
these settings are not included in editable scenario JSON. See
`docs/M14_05_CITY_SCENARIO.md` for units, failure semantics and examples.

```cmd
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1405_parity.py
```

This check compares actual TypeScript city comparison outputs and independent
reference engine outputs to the Python integrated scenario. Prior parity checks
remain available and are required for a fuller model regression.

## Distribution and release checks (M14.08)

Version 0.1.0 is a local release candidate; publication to a package index is
not implied. From the repository root on Windows, copy the current root interim rights notice
into the package, install development-only release tools, then build
and verify the archives:

```cmd
copy /Y LICENSE packages\python\LICENSE
packages\python\.venv\Scripts\python.exe -m pip install build twine
packages\python\.venv\Scripts\python.exe -m build --outdir packages/python/dist/m1408 packages/python
packages\python\.venv\Scripts\python.exe -m twine check --strict packages/python/dist/m1408/openenviro-0.1.0-py3-none-any.whl packages/python/dist/m1408/openenviro-0.1.0.tar.gz
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1408_release.py
```

Use a fresh output directory for each build; archive checks require exactly one
wheel and one source distribution. See `docs/M14_08_PYTHON_RELEASE.md` in the
repository for the full release procedure. The wheel has no third-party runtime
dependencies. Notebooks and cross-language tools remain in the source
repository; they are not part of the wheel.
