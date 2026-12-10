/** Shared reference basis and unresolved acceptance labels. Not a separate model. */
import { sakaryaLandfillScenario } from './landfillScenario.ts';
import { sakaryaGasDefaults } from './gasScenario.ts';

/** Explicit model acceptance state, not a correction or a field validation claim.
 * Source: docs/models/landgem-reference.md and landgem-age-audit.md; EPA-600/R-05/047.
 * Update only with the matching independent scientific evidence and review.
 */
export const LANDGEM_REFERENCE_STATUS = 'OPEN_REFERENCE_DISCREPANCY' as const;
export const LANDGEM_REFERENCE_WARNING = 'OPEN_REFERENCE_DISCREPANCY: EPA LandGEM 3.02 Example 2 combined 2021 methane: published 27520000 m3/year; OpenEnviro 27381301.646 m3/year (-0.504%). The age-grid hypothesis explains published rounding under inferred assumptions; official workbook execution and field validation have not been established. Do not treat this as certified equivalence.';
export const GAS_POLICY_SCOPE_WARNING = 'Gas screening uses planned landfill tonnes and selected methane potential/composition assumptions; diversion rates do not automatically change remaining material chemistry. Each climate benefit is relative to its own no-collection baseline. Not a ranking of whole-system climate impacts.';

export function comparisonBasis() {
  const landfill=sakaryaLandfillScenario(), gas=sakaryaGasDefaults();
  return {version:1 as const, compactedDensity:landfill.compactedDensity, coverFraction:landfill.coverFraction,
    reserveFraction:landfill.reserveFraction, geometry:landfill.geometry, gas,
    collectionDelayYears:gas.collectionStartYear-gas.projection.startYear,
    collectionYearsAfterClosure:gas.collectionEndYear-gas.projection.endYear};
}
