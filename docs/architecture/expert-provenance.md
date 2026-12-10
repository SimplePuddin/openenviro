# Expert initialization and source boundaries — PR06

Baseline: deployed PR05B `172afdb6cad99626daf8e60bde5cf0be80cd131658fb268bae29b92d212d82b5`.
Implementation date: 2026-12-08. Internal source ID: `openenviro-synthetic-expert-v1`.

## What this change establishes

The independent expert laboratories now start with original, explicitly synthetic
teaching inputs. The factories are in
`packages/core/src/syntheticExpertDefaults.ts`. They do not call Sakarya factories,
copy a municipal observation, or claim a national average. The common material
categories are a teaching taxonomy; their new fractions and chemistry are stated
assumptions. The synthetic source is distributed under its original MIT licence, which remains unchanged.
It has no geographic identity or observation year. Calendar years in a projection
are scenario inputs, not a dataset observation date.

Scientific calculation modules, historical factories, SDK exports and existing
reference fixtures are unchanged. New defaults are a presentation choice, not a
new version of a scientific equation. Historical references remain explicitly
loadable with their original numbers. Their provenance and reuse status remain
subject to the existing source review; this change grants no rights to third-party
teaching material.

## Inventory and classification

| Surface | Previous initialization | New initialization and classification |
| --- | --- | --- |
| `App.tsx` independent Waste Lab | Rounded Sakarya 2060 population 1,990,578; rate 1.1; recycling 30%; compost 50% of residual | Synthetic 250,000 people, 0.95 kg/person/day, 35% recycling, 55% compost of residual |
| `PopulationLab.tsx` | Sakarya 2008/2025 observations; target 2060 | Synthetic 240,000 in 2025 and 250,000 in 2030; target 2050; maximum display year 2070 |
| `PopulationCsvImport.tsx` | Historical example selected by default | Existing explicitly fictional growth template selected; historical template retained |
| `WasteCharacterizationPanel.tsx` | Historical six-material shares and moisture | Synthetic shares 18/5/7/15/45/10%; moisture 12/3/2/4/68/15% |
| `ElementalCompositionPanel.tsx` | Historical six-material elemental table | Original synthetic dry-basis elemental table with matching material names |
| `BiodegradabilityPanel.tsx` | Paper 60%, food 80%, remaining rows 0% | Synthetic paper 55%, food 70%, remaining rows 0%; explicit historical loader |
| `FleetManager.tsx` | Historical zone mass and vehicle/travel settings | Synthetic 75 t/day route; independent payload, travel and shift assumptions for HCS/SCS/transfer |
| `FleetComparisonPanel.tsx` | Historical service mass, zones, and implicit historical coefficients in every calculation | Synthetic 150 t/day, three fictional zones, complete synthetic coefficient set; historical loader switches the complete basis |
| `CompostLab.tsx` | Historical mixed residual feed including ash, amendment, geometry and process | Synthetic 75 t/day source-separated feed: 60% food and 40% green organics, wood amendment, original geometry/process assumptions |
| `useLandfillDesign.ts` / `LandfillLab.tsx` | Historical scenario factory | Synthetic 2031–2050 schedule, 0.72 t/m³ density, 600 × 420 × 18 m mound; original cover/reserve/stress assumptions |
| `GasLab.tsx` | Historical projection, sample and operation settings | Same synthetic annual landfill schedule, independently specified representative sample, L0 90 m³/t, k 0.04/year, 0.8 MW generator |
| `FleetEconomicsPanel.tsx` | Generic arbitrary-currency example and separately referenced diesel factor | Preserved general example; it is not Sakarya observation data or a currency conversion |
| `ScenarioComparison.tsx` | Explicit fixed historical engineering basis for saved-scenario comparison | Preserved and visibly described; does not use active expert settings |
| Municipal comparison | Published statistics plus explicitly enabled hypothetical engineering inputs | PR05A/B source scopes, nulls, discrepancies and pinned source evidence preserved |

Source classifications are distinct: the pure equations and atomic constants are
model definitions; generic dry-air assumptions are engineering assumptions; GWP,
gas density/LHV and the diesel factor retain their existing model references;
new local scenario values are synthetic; old Sakarya factories remain historical
reference/compatibility inputs. The expert scenario's synthetic label does not
claim that physical constants were newly invented. Existing references remain in
`docs/models/references.md`, the model documentation, and their unchanged source
modules. No new regional standards or regulatory compliance claims are introduced.

## Visible status and linked inputs

`useExpertProvenance` retains the selected local source basis and its draft
snapshot. `ExpertProvenance` displays one of three statuses in English, Turkish or
German:

- `SYNTHETIC`: the local draft still matches the explicitly synthetic startup.
- `HISTORICAL_REFERENCE`: an explicit reference load restored its original local inputs.
- `EDITED_ASSUMPTIONS`: local draft content differs from that basis; edits are unverified.

This is a local snapshot status, not field-by-field measurement certification. A
mix of historical, synthetic and user changes is labelled edited. Returning every
field exactly to its selected source snapshot restores that snapshot's status.
Changing an upstream city's mass does not relabel local chemistry, equipment or
operating assumptions as observed. Connected labels explain this boundary.

Physical characterization supplies dry masses to chemistry and biodegradability.
The matching material names are tested across all three tables. The model does
not infer chemistry from recycling percentages. Compost receives only allocated
wet mass; Gas receives only the Landfill Builder's planned annual intake. Gas
collection dates remain explicit local inputs when the city horizon changes.

Empty draft strings still reach the existing required-input validation. They are
not replaced with zero or a historical fallback. Explicit numeric zero keeps its
existing physical meaning. A population edit remains a draft until Apply; the
previous committed population result retains the existing workflow. This package
does not claim that every independent expert draft is part of the new project
archive or a universal dependency graph.

## Historical loaders and compatibility

Stable browser selectors are `data-oe-expert-reference` with values `population`,
`waste`, `composition`, `chemistry`, `biodegradability`, `fleet`, `fleet-network`,
`compost`, `landfill`, and `gas`. Each corresponding source panel has
`data-oe-expert-provenance` and `data-status`.

The Fleet Manager reference loader restores all three mode drafts, so switching
mode cannot mix a synthetic mode with a restored reference mode silently. Existing
Geyve/Karasu/direct controls still load their historical route assumptions for the
current mode. Compost keeps both historical years. Landfill keeps manual and
automatic historical alternatives. Historical buttons that already require an
independent workspace remain disabled in connected mode.

Old CityScenario JSON, share links, scenario library storage and replay formats
are not migrated or rewritten. The historical `createCityWorkspace()` default
parameter is preserved for compatibility; the browser already supplies an explicit
synthetic central city. PR05B official workbook bytes and extracted facts remain
unchanged. No external downloads or new runtime dependencies are introduced.

## Reproducible answer keys

The new core tests calculate these using existing solvers and independent balance
expressions:

| Example | Expected result |
| --- | --- |
| Daily generation | 250,000 × 0.95 / 1,000 = **237.5 t/day** |
| Population arithmetic at 2050 | **290,000** |
| Population geometric at 2050 | 250,000 × (25/24)^4 = **294,343.92481674394** |
| Weighted raw-waste moisture | **35.15%**, or **83.48125 t/day water** |
| Synthetic compost amendment at 55% target moisture | 75 × (0.6 × 0.72 + 0.4 × 0.50 − 0.55) / (0.55 − 0.20) = **17.571428571428566 t/day** |
| First landfill year | 237.5 × 1.01 × 365 × 0.65 × (0.45 + 0.55 × 0.12) = **29,365.737375 t** |
| Landfill geometric capacity | **3,758,400 m³** |
| Landfill occupied volume over twenty years | **1,032,770.7386886341 m³**, including the explicit cover allowance |
| Gas schedule | **50 annual rows**, 2031–2080; 2031–2050 intake plus 30 post-closure years |

The tests also check material/elemental/biological conservation, methane balance
after equipment constraints, independent factory instances, historical factory
immutability, feasible network routes and provenance changes. Browser acceptance
checks fresh synthetic startup separately and explicitly loads historical inputs
before keeping the old numerical assertions. Numerical solver tolerances remain
unchanged. Product startup/offline byte limits are unchanged.
