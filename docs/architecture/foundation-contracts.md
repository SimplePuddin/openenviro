# Masterpiece foundation: inventory and project-start contracts

Status: internal foundation slice (F01.01–F01.05, F02.01–F02.04 in part). The existing web startup, expert laboratory defaults, CityScenario V1 storage, links, npm/Python versions and scientific engines remain unchanged. This is NOT the finished global workspace or a scientific validation release.

## Observed baseline dependencies

- `apps/web/src/App.tsx`: independent population/waste preset and reference loading action.
- `apps/web/src/components/CityProvider.tsx`: calls `createCityWorkspace()`; its default is the historical `sakaryaCityScenario()` in `packages/core/src/cityWorkspace.ts`.
- `CityLabGate.tsx`: editor/restoration and draft-to-committed transaction; `PopulationLab.tsx`: own reference state.
- `packages/core/src/cityScenario.ts` and `landfillScenario.ts`: legacy reference identity and inputs. Python equivalent calculations can reside in files with different names (e.g. annual waste and landfill gas).
- `packages/core/src/i18nMessages.ts`: reference-specific labels. Public spreadsheet templates and Academy need separate review. See [source rights](../models/references.md).

These are initial known locations, not a complete rights finding. Do not replace city names while retaining unrelated numerical data. Preserve historical regression cases, public contracts and user-owned saved copies. The next UI slice must differentiate new drafts, active committed results and the legacy expert reference, before changing first-launch defaults.

## Reproduce the source inventory

From the repository root with locked web dependencies and Node 24, choose a NEW evidence directory **outside** the source tree. Commands write only local review artifacts; do not commit or upload them. Example POSIX paths below (the Windows installer supplies actual paths automatically).

```sh
node tools/foundation/inventory.mjs . ../foundation-evidence/architecture-inventory.json
python tools/foundation/python_inventory.py --root . --out ../foundation-evidence/python-api.json
node tools/foundation/export_profiles.mjs . ../foundation-evidence/project-profiles
node --test packages/core/tests/projectStarter.test.ts packages/core/tests/projectStarterCompatibility.test.ts tools/foundation/inventory.test.mjs
python -m unittest discover -s tools/sdk -p test_project_contracts.py
```

Create the parent evidence directory first. The TS compiler AST identifies explicit module references, top-level exports, JSX control attributes, state initializers, storage calls, route anchors and named default/reference initializers. The graph reports cycle **witnesses**, not all strongly connected components or all possible runtime paths. It includes an inventory of tracked paths and configuration filenames. Python AST lists top-level declarations, imports and the literal public `__all__`. Textual reference occurrences are review leads, classified by location; binary spreadsheets are listed but not parsed. Computed values, aliases, rendered dynamic controls, generated data, exact semantic API equivalence and the rights of third-party data require review. No rights decision is inferred from a string match.

## First machine-readable project contract

`projectContracts.ts` defines stable identifiers, canonical units, numerical bounds, descriptions and model dependencies for twelve shared project parameters. Three explicitly scoped engine contracts cover two-observation population, daily waste and the annual schedule. The existing TS and Python engines do not have identical accepted domains in every case: tests compare the declared common subset; the new whole-person and bounded project horizon rules apply only to **new drafts**. No legacy input restrictions are changed. The model description is metadata, not a license or a field calibration claim.

`projectStarter.ts` creates a blank draft with all 12 numeric fields missing (`null`), and separate project identity fields. `previewProjectDraft` yields `MISSING`, `INVALID` or `READY`; no result is emitted for missing/invalid data, and explicit zero is distinct from missing. Validation covers unknown fields, canonical fractions, numerical bounds, chronology and at most 200 inclusive operating years. The existing annual model performs the actual projection. No draft persistence or automatic application is performed. Draft snapshots and calculations are independent. A valid preview can be parsed into the existing CityScenario V1; its note records the initial origin, not per-field provenance of subsequent legacy edits. A future project schema must preserve full field-level provenance.

## Original teaching profiles

Five examples have invented identities and inputs, not country averages, observed data, regulatory limits or derivatives of the historical course reference:

| Profile | Base population | Rate (kg/person/day) | Annual population growth | Recycling | Compost of residual | Reject of compost feed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rural Community | 5,000 | 0.65 | 0% | 12% | 30% | 6% |
| Small City | 50,000 | 0.80 | 0.5% | 25% | 45% | 8% |
| Medium City | 250,000 | 0.95 | 1% | 35% | 55% | 12% |
| Large City | 1,000,000 | 1.20 | 1.5% | 42% | 60% | 14% |
| Metropolitan Area | 5,000,000 | 1.35 | 2% | 48% | 65% | 18% |

All use base year 2030, operating years 2031–2050 inclusive, design year 2050, zero assumed waste-rate growth and 365 represented days. The generator produces five V1 importable scenario files and a separate incomplete draft that MUST NOT be imported as a V1 scenario. Tests use independent arithmetic and actual TS/Python engines. V1 parser, local library copy, shared fragment and connected workspace tests require the original repository implementation. No live source data is downloaded. No local library is modified by the installer.

## Next work and acceptance limits

Next: use the actual inventory reports to remove first-launch reference coupling safely, implement the three-language guided entry with explicit apply/cancel and localized per-field help, verify fresh-storage/legacy import/share/preview/keyboard/offline in the real browser. The existing reference will still appear in the current UI until those changes are accepted. Later: schema migrations, full field-level provenance, global data licensing, dependency graph orchestration and AI adapters. Existing scientific and stable-release blockers are recorded in [independent review and archive](../models/review-and-archive.md).
