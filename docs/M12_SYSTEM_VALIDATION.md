# M12.07 — System integration and validation

This document describes the M12 acceptance gate. It is a reproducible validation plan, not a claim that the browser checks have already passed or that the models are certified for real infrastructure design.

## Automated checks

Run from the repository root on Node 24 (the same major version as the development environment):

```cmd
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run build && npm --prefix apps/web run lint
```

Expected after M12.07: 710 tests, 710 pass, 0 fail, provided the previous 680-test baseline is present. The update adds 30 cross-module regression tests in `packages/core/tests/systemIntegration.test.ts`. It changes no production source or stored data.

The new suite covers:

- Atomic apply, in-memory storage adapter save/reload, duplicate, backup and editable JSON import; rejected invalid drafts, results JSON and stale writes.
- Reference, high diversion, rejects and waste-rate growth, direct disposal, declining population, full recycling, zero waste and nonstandard represented-year days.
- Annual mass balance, final destinations, projected waste, landfill capacity, gas intake, post-generator methane and climate balances.
- Fleet service and compost feed connections; dashboard report invalidation, live generator settings versus reference exports, cover soil exclusion from gas mass, planned intake warnings.
- Stored-scenario comparison, incompatible operating horizons, unavailable gas versus zero gas, full numeric annual CSV/JSON/XLSX consistency, literal spreadsheet text and repeatability.

The authoring environment had 459 of the pre-existing tests available, plus the 30 new tests. All 489 passed using Node 22.16.0 with experimental type stripping. The full 710-test check belongs to the actual working repository. The storage adapter is an in-memory double; it does not run a real browser or localStorage implementation. XLSX assertions inspect the actual stored ZIP members, CRCs and numeric XML cells, not Microsoft Excel's UI. Fleet and compost checks exercise the model connections; they do not validate every local lab setting or the complete compost conditioning workflow in the browser.

## Reference acceptance values

These values use the common M12.05 reference screening basis, not arbitrary live engineering settings. Rounded display values may differ in their last digit. The population is based on the report-specific geometric growth rate. Values are model estimates, not observations.

| Indicator | Reference | Circular alternative | Unit |
|---|---:|---:|---|
| Recycling fraction | 30 | 60 | % of generated waste |
| Compost fraction | 50 | 70 | % of residual |
| Compost reject fraction | 0 | 0 | % of allocated wet feed |
| Design population | 1,990,577.63 | 1,990,577.63 | persons |
| Generated waste | 2,189.64 | 2,189.64 | t/day |
| Compost feed | 766.37 | 613.10 | t/day |
| Landfill feed | 766.37 | 262.76 | t/day |
| Final landfill share | 35 | 12 | % of generated waste |
| Operating-period landfill mass | 6,688,167.57 | 2,293,086.03 | t |
| Occupied airspace | 10,032,251.36 | 3,439,629.04 | m3 |
| Fixed geometric capacity | 12,960,000 | 12,960,000 | m3 |
| Peak gas year | 2061 | 2061 | year |
| Peak gas | 36,607,857.70 | 12,551,265.50 | m3/year |
| Cumulative net electricity | 931,241.99 | 321,741.27 | MWh |
| Cumulative atmospheric methane | 161,583.49 | 55,405.36 | t CH4 |
| Cumulative modeled climate benefit | 6,658,873.55 | 2,283,891.38 | t CO2e |

Waste horizon: 2031–2060 inclusive (30 rows); gas horizon: 2031–2110 inclusive (80 rows). The alternative reduces operating-period landfill mass by 65.7142857%. Percentage-valued indicators use percentage-point differences. A decrease in gas-derived electricity does not rank total environmental performance.

## Manual browser acceptance (not yet executed)

Start the dev server if it is not already running: `npm --prefix apps/web run dev`.
Open the URL printed by Vite (normally `http://localhost:5173/openenviro/`). If the port differs, use the printed one. An existing Vite process can be reused. Do not clear localStorage or delete saved user records to run this plan. Use newly named QA records and optionally remove only those after testing.

| ID | Steps | Expected | Result |
|---|---|---|---|
| B01 | Open `#city-scenario`; select Connected City; Restore Sakarya | Valid reference applied; six labs accessible | Pending |
| B02 | Open `#city-dashboard` | Four engineering reports available when valid; population ~1,990,578; waste ~2,189.64 t/day | Pending |
| B03 | At `#scenario-manager`, save applied reference as `QA M12 Reference` | One new record | Pending |
| B04 | Change recycling to 60 and composting of residual to 70, but do not Apply | Existing committed results unchanged | Pending |
| B05 | Apply; save as `QA M12 Circular` | New record; landfill feed 262.76 t/day | Pending |
| B06 | Refresh page, then load both QA records in turn | Both retained; corresponding city inputs restored; active state need not survive refresh | Pending |
| B07 | At `#scenario-comparison`, choose QA reference and circular | Landfill mass down 65.71%; final landfill share down 23 percentage points | Pending |
| B08 | Swap baseline/alternative | Direction of comparison changes; active city unaffected | Pending |
| B09 | At `#data-export`, choose QA reference; download XLSX, Annual waste CSV and results JSON | Six worksheets; 30 annual waste rows, 80 gas rows; files open and agree with the reference values | Pending |
| B10 | Export selected editable JSON; import it as a new record; try importing results JSON | Editable scenario imported as a new copy; results JSON rejected, existing records remain | Pending |
| B11 | Apply 100% recycling with the other reference parameters fixed | Compost and landfill feeds, gas and net electricity zero; generated waste remains positive | Pending |
| B12 | Restore reference; make recycling 101% and attempt Apply | Invalid input rejected; previously applied results retained | Pending |
| B13 | In Gas Simulator, select Flare only | Live dashboard electricity zero; saved-scenario exports retain reference generator assumption | Pending |
| B14 | In independent mode, edit local waste inputs; switch to Connected City and back | Local draft retained; independent outputs not published as connected-city reports | Pending |
| B15 | Open DevTools Console; navigate six labs and scenario manager | No new uncaught runtime errors attributable to tested actions | Pending |
| B16 | View at narrow mobile width and desktop width; navigate keyboard-only | No blocking overflow; key controls reachable | Pending |

When checking live gas values, use the reference gas parameters and collection dates (2035–2080); those live settings are independent of saved city inputs. M12.05–M12.06 evaluation automatically uses reference-basis date offsets for alternative operating horizons, while live lab dates can remain user-defined. Do not expect identical results when the bases differ.

## Release gate

Only mark M12 accepted after the full local suite, build, lint and manual checks have passed or any deviations are recorded as issues. Preserve a dated record of test totals, the commit hash, browser and known limitations. Keep the validation plan under version control. Do not describe model output consistency as calibration against observed data or certification.

Before committing, inspect `git status --short` and `git diff --stat`; stage only intended project files. Push and check CI/CD. Verify deployed GitHub Pages independently from localhost. Browser storage is scoped by origin and profile; local QA records do not automatically appear on the public site.
