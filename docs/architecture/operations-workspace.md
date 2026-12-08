# Connected operations workspace

PR08 adds a complete operations record to the existing **Connected engineering project** dialog. Use **Capture all connected operations** while Connected City is active. The record captures the current shared city, landfill design, gas operation, fleet network, fleet costs and compost settings. It uses the actual laboratory inputs rather than loading demonstration presets.

The existing **Capture current engineering** action continues to create the PR07 engineering record. Both archive versions use the same dialog for inspection, review, download, application and a guarded one-step revert.

## Archive scopes

| Archive | Dialog | Inputs and outputs |
| --- | --- | --- |
| Shared project, version 1 | Shared project record | Shared city parameters, sources and city replay |
| Engineering, version 2 | Connected engineering project | Shared city, actual landfill and gas settings; complete annual engineering tables |
| Operations, version 3 | Connected engineering project | The complete engineering record plus the actual fleet network, costs and compost stages for the selected city design year |

An operations download is named `openenviro-operations.openenviro`. The v3 manifest scope is `connected-city-operations-v1`; the document is `openenviro-operations-project`, schema version 1. Engineering downloads retain the name `openenviro-engineering.openenviro` and their v2 archive format. The import dispatcher reads a bounded manifest, then delegates to the strict inspector for that version. The shared v1 import remains in its existing workspace.

Archive structure, hashes and stored results are checked before a review appears. The recorded calculations are reproduced with the local model implementation. These checks establish file integrity and reproducibility; source status and notes remain declarations. Applying an archive assigns edited, unverified provenance to every applied model group.

## What the record captures

| Group | Actual source | Portable settings |
| --- | --- | --- |
| Shared city | Current city project | Its parameters, design year, locations and source declarations |
| Landfill | Connected Landfill Builder | Design density, cover, geometry, site allowance, phasing, reserve and stress assumptions |
| Gas | Connected Gas Simulator | Representative chemistry, methane potential, decay, collection, energy and climate assumptions |
| Fleet | Fleet Comparison Dashboard | Zone names, shares and collection/transfer distances; the selected coefficient family and every effective HCS, SCS and transfer coefficient |
| Costs | Fleet Economics panel | Operating days, fuel price, direct combustion factor, vehicle fuel use, crew, maintenance, purchase costs and useful lives |
| Compost | Connected Compost Lab | Feed shares and properties, amendment properties, active recipe, air properties, geometry and process settings |

The fleet network is the real comparison network. Independent single-route HCS, SCS and transfer calculators retain their own local drafts. Their loads and assumptions are outside this operations record.

The fleet coefficient family is explicit: synthetic or historical. Coefficients without an editable control must agree with that family. The six editable network controls remain the shared shift, off-route fraction, HCS payload, SCS vehicle volume, SCS maximum payload and transfer payload. Depot time is explicit in the portable representation, including the effective zero for a historical input whose solver default was omitted in the original preset. Applying a different family changes the actual coefficient family and marks the resulting settings as edited assumptions.

Economics has a separate source-status paragraph. Its addition does not change the existing ten expert-provenance scopes. Monetary values use arbitrary currency units (CU); downloading or applying a record does not perform a currency conversion or market-price lookup.

Only the chosen compost recipe is portable. Manual mode records amendment and water mass; moisture mode records its moisture target; C/N mode records its C/N target; joint mode records both targets. The inactive recipe fields remain local. All feed and amendment property fractions are included. An infeasible recipe can be reproduced, with an explicit warning and unavailable aeration, facility and product results. Its finite downstream settings remain recorded even though the existing laboratory does not execute those stages without a feasible recipe.

## Review and mass definitions

Source review includes every canonical input exactly once, its unit, its source status and its declaration note. Fractions are displayed in archive units between zero and one where bounded, while existing laboratory controls continue to use percentages. Canonical data attributes retain the original numerical value even when visible numbers are formatted for the selected language. User-entered material and zone names are displayed literally.

The operations results selector exposes all result leaves in four complete stages:

1. The design-year flow ledger.
2. The fleet network, including every zone and route calculation, aggregate collection and transfer service, feasibility and capacity.
3. Fleet costs and fuel, including both transport legs, annual totals, per-tonne quantities and HCS/SCS differences.
4. Compost feed and mixture, active recipe, reaction and aeration, windrow geometry and capacity, facility sizing and apparent product balance.

The complete PR07 city, landfill, phase, stress and gas annual tables remain available underneath. English, Turkish and German labels cover all new input, stage, source and warning text. The native modal preserves heading focus, Escape/close behavior and focus return. Result tables provide a keyboard-focusable scroll region, and the dialog remains bounded by the viewport on small screens.

### Design-year ledger

The fleet service mass equals the total generated municipal waste in the selected design year. The service mass is split between direct delivery and delivery through a transfer leg:

`fleet service = direct delivery + transfer leg service`

Collection and transfer both incur transport costs, but annual service mass is counted once. Annual fleet costs use the entered fleet operating days. A warning identifies a difference from the city's represented days.

The city allocation account remains:

`generated = recycled + retained compost stream + final landfill`

`final landfill = direct landfill + city bookkeeping compost rejects`

Compost receives the allocated wet feed **before** the city's bookkeeping reject fraction. Feed chemistry remains representative or user supplied. A city recycling or diversion percentage does not establish its material composition.

The separate compost process account shows conditioning additions and apparent product flows:

`conditioned feed = allocated wet feed + external amendment + conditioning water`

`conditioned feed + additional process water = gross wet product + apparent dry-solids loss + apparent water removal`

Gross process product does not replace the city's retained compost stream. Process losses do not replace bookkeeping rejects. External amendment and water are not automatically routed into landfill or gas. Direct fleet combustion CO₂ remains separate from the gas climate account. These distinctions prevent transfer or process additions from being counted twice.

## Applying and reverting

Inspection and capture are read-only. Application creates a new connected city copy and applies the five local groups in one synchronous event: landfill, gas, fleet, costs and compost. Before any write, each adapter prepares its complete patch and exact prior snapshot. A rejected later preparation cannot leave an earlier group partly updated.

The transaction checks the shared city revision and the full raw-input tokens of all five groups. Tokens include provenance, local source selectors and inactive raw strings; equal numerical values with changed source declarations still invalidate a review. The existing dirty-city confirmation runs before the city and model setters. A declined confirmation leaves every group unchanged.

The operations revert restores the previous city document and exact previous local drafts once. It also restores row IDs and source provenance, including invalid raw input that was repaired by the application. It is available only while the shared revision and every applied group's raw token remain unchanged. Any intervening edit rejects a stale revert before writing.

The previous engineering-only transaction keeps its narrower landfill/gas scope. Independent fleet or compost edits do not cause an engineering revert to overwrite those inputs. Applying a new shared or operations project advances the shared revision and invalidates a previous engineering review or revert. The shared-project history retains its own scope.

| Local state | During operations application |
| --- | --- |
| Manual fleet service load and local source selection | Preserved |
| Independent single-route HCS/SCS/transfer drafts | Preserved |
| Manual compost incoming load and local source selection | Preserved |
| Inactive compost recipe targets or additions | Preserved |
| Dormant landfill and gas projections | Preserved by the existing engineering adapters |
| Inactive manual landfill dimensions or gas potential controls | Preserved by the existing engineering adapters |
| Active fleet, economics and compost controls | Replaced with the reviewed canonical settings |
| Prior invalid active text, row IDs and source provenance | Restored exactly by a permitted one-step revert |

## Implementation and regression coverage

- `apps/web/src/operationsBridge.ts` composes the three operating adapters with the existing engineering bridge. Preparation and token checks occur before mutation.
- `apps/web/src/operationsLabAdapters.ts` converts canonical settings into the actual control representations and preserves dormant local fields.
- `apps/web/src/components/EngineeringWorkspace.tsx` keeps both v2 and v3 in the existing lazy-loaded dialog.
- `apps/web/src/operationsReview.ts` supplies complete leaf review values and explicit units. Missing field metadata fails closed instead of silently omitting a result.
- `apps/web/src/operationsWorkspaceCopy.ts` contains the English, Turkish and German review labels.
- `packages/core/tests/operationsLabAdapters.test.ts` covers all recipe modes, unit conversion, raw-state preservation, preparation failures in each group, stale input and provenance guards, rejected city callbacks, one-time revert, complete review coverage and representative units.
- `tools/operations_workspace_browser_checks.mjs` adds actual archive downloads and imports, independent ledger arithmetic, guarded application and revert, malformed/stale archive checks, responsive review screenshots and offline operation. Existing release-browser checks remain in place.

The new adapters eagerly import only the small local conversion helpers and type references to the operations contract. Archive inspection, replay, full review and localized review copy remain behind the existing lazy dialog. Release budgets remain enforced by the established bundle and offline-shell checks.
