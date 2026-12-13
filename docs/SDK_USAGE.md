# OpenEnviro SDK usage (local alpha candidates)

The build and quality instructions are in [M21–M28](M21_M28_SDK_QUALITY.md). No public registry publication is implied. The web and SDK versions need not match.

## TypeScript / JavaScript

In a separate Node 24 project, install the actual generated tarball by its local file path (`npm install /path/to/simplepuddin-openenviro-core-0.1.0-alpha.1.tgz`). This is an ESM-only candidate. Runtime exports are recorded in `API.json`; use the package declaration files as the source of exact signatures.

```js
import { dailyWaste, projectPopulation } from '@simplepuddin/openenviro-core';
import { calculateLandfillYear } from '@simplepuddin/openenviro-core/landfillWaste';
const tonnesPerDay = dailyWaste(1000000, 1.1); // 1100
const projection = projectPopulation(2010, 500000, 2020, 600000, 2030);
// arithmetic: 700000; geometric: 720000 (floating-point tolerance)
const annual = calculateLandfillYear({year:2025,population:1000000,wasteRate:1,
  recyclingFraction:0.5,compostFractionOfResidual:0.5,compostRejectFraction:0.2});
// annualLandfill: 109500 wet tonnes, nominal 365-day year
```

## Python

Create a separate virtual environment and install the generated wheel by file path. The existing distribution name is `openenviro`, with import name `openenviro`; actual wheel metadata supplies the exact version. See `packages/python/README.md` and examples for full API details.

```python
from openenviro import daily_waste, project_population
print(daily_waste(1_000_000, 1.1))  # 1100 tonnes/day
print(project_population(2010, 500_000, 2020, 600_000, 2030))
```

Population unit: persons; waste generation: kg/person/day; mass: wet metric tonnes; fractions: 0–1 unless a specific API states otherwise. These are engineering screening estimates, not measured city outcomes. Never treat a package smoke test as design approval.

## Checked waste boundary v2 (local candidate)

The legacy `dailyWaste`/`daily_waste` and historical annual projection APIs remain available with their original semantics. For new calculations use the explicitly checked boundary:

```js
import { checkedDailyWaste, projectCheckedLandfillSchedule } from '@simplepuddin/openenviro-core/checkedWaste';
const tonnesPerDay = checkedDailyWaste(500000, 1.2); // 600 t/day
```

```python
from openenviro.checked_waste import checked_daily_waste, project_checked_landfill_schedule
assert checked_daily_waste(500000, 1.2) == 600
```

The checked schedule uses the same inputs, units and normal outputs as the historical schedule. Nonfinite quantities and positive physical flows rounded to zero are refused, not silently corrected. Actual zero remains valid. Extreme inputs are not rescaled; not all floating-point rounding losses are detected. The live project and Connect direct waste calculation use this bounded contract; old archives remain replayable without migration. This is a local SDK candidate, not a new npm/PyPI registry release or external scientific approval.
