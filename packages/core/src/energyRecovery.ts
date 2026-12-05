/** Annual landfill-gas CHP screening model. All gas volumes must share the
 * LHV reference basis. JRC EUR 25595 EN (2012), Appendix 1: CH4 LHV 35.9
 * MJ/Nm3 at 0 C, 1 atm. EPA LMOP Project Development Handbook, Ch. 3:
 * reciprocating engines typically achieve 30-40% electrical efficiency.
 * This model assumes uniform gas supply, no storage, constant full-load
 * conversion efficiencies, and no electricity demand while offline.
 */
import { calculateMethaneManagement, type MethaneManagementAssumptions } from './methaneManagement.ts';

export type EnergyRecoveryAssumptions = {
  methaneLhvMJPerM3: number;
  /** Fractions of methane LHV delivered to the running engine. */
  electricalEfficiency: number;
  thermalRecoveryEfficiency: number;
  usefulHeatFraction: number;
  /** Fraction of gross electricity consumed by auxiliaries. */
  parasiticFraction: number;
  /** Operating fraction of nominal annual hours, NOT capacity factor. */
  availabilityFraction: number;
  /** Conditional methane destruction while running, not annual uptime. */
  methaneDestructionFraction: number;
  /** Gross generator nameplate kW; omit for an unlimited screening case. */
  installedCapacityKW?: number;
  /** All monetary inputs use the same user-selected currency unit. */
  electricityPricePerMWh?: number;
  usefulHeatPricePerMWh?: number;
  variableCostPerGrossMWh?: number;
  fixedAnnualCost?: number;
};
export const EXAMPLE_ENERGY_ASSUMPTIONS: Readonly<EnergyRecoveryAssumptions> = Object.freeze({
  methaneLhvMJPerM3: 35.9, electricalEfficiency: .35,
  thermalRecoveryEfficiency: .40, usefulHeatFraction: .50,
  parasiticFraction: .05, availabilityFraction: .90,
  methaneDestructionFraction: .98, installedCapacityKW: 4000,
  electricityPricePerMWh: 80, usefulHeatPricePerMWh: 20,
  variableCostPerGrossMWh: 15, fixedAnnualCost: 200000
});
const HOURS = 8760;
function nn(v: number, label: string) {
  if (!Number.isFinite(v) || v < 0) throw new RangeError(`${label} must be finite and non-negative`);
  return v;
}
function frac(v: number, label: string) {
  if (!Number.isFinite(v) || v < 0 || v > 1) throw new RangeError(`${label} must be in [0, 1]`);
  return v;
}
function validate(a: EnergyRecoveryAssumptions) {
  nn(a.methaneLhvMJPerM3, 'Methane LHV');
  if (a.methaneLhvMJPerM3 <= 0) throw new RangeError('Methane LHV must be positive');
  for (const key of ['electricalEfficiency','thermalRecoveryEfficiency','usefulHeatFraction','parasiticFraction','availabilityFraction','methaneDestructionFraction'] as const) frac(a[key], key);
  if (a.electricalEfficiency <= 0) throw new RangeError('Electrical efficiency must be positive');
  if (a.electricalEfficiency + a.thermalRecoveryEfficiency > a.methaneDestructionFraction + 1e-12) throw new RangeError('Electrical and recovered heat efficiencies cannot exceed methane destruction fraction');
  for (const key of ['installedCapacityKW','electricityPricePerMWh','usefulHeatPricePerMWh','variableCostPerGrossMWh','fixedAnnualCost'] as const) {
    if (a[key] !== undefined) nn(a[key]!, key);
  }
}
/** Feed = candidate methane directed to energy before generator constraints.
 * Offline gas cannot be stored; remaining online gas may be capacity-limited.
 * Unprocessed methane is explicitly returned, NOT counted as destroyed.
 */
export function calculateEnergyRecovery(energyFeedMethane: number, a: EnergyRecoveryAssumptions) {
  nn(energyFeedMethane, 'Candidate methane feed'); validate(a);
  const lhvKWhPerM3 = nn(a.methaneLhvMJPerM3 / 3.6, 'LHV kWh/m3');
  const electricalKWhPerM3 = nn(lhvKWhPerM3 * a.electricalEfficiency, 'Electrical yield');
  if (electricalKWhPerM3 <= 0) throw new RangeError('Electrical yield underflow');
  const operatingHours = HOURS * a.availabilityFraction;
  const onlineMethane = energyFeedMethane * a.availabilityFraction;
  const availableGrossKWh = nn(onlineMethane * electricalKWhPerM3, 'Available electricity');
  const capacityGrossKWh = a.installedCapacityKW === undefined ? availableGrossKWh : nn(a.installedCapacityKW * operatingHours, 'Generator annual capacity');
  const grossElectricityKWh = Math.min(availableGrossKWh, capacityGrossKWh);
  const processedMethane = Math.min(onlineMethane, grossElectricityKWh / electricalKWhPerM3);
  const offlineMethane = energyFeedMethane - onlineMethane;
  const capacityLimitedMethane = onlineMethane - processedMethane;
  const unprocessedMethane = energyFeedMethane - processedMethane;
  const destroyedMethane = processedMethane * a.methaneDestructionFraction;
  const methaneSlip = processedMethane - destroyedMethane;
  const fuelEnergyKWh = nn(processedMethane * lhvKWhPerM3, 'Fuel energy');
  const grossElectricityMWh = grossElectricityKWh / 1000;
  const parasiticElectricityMWh = grossElectricityMWh * a.parasiticFraction;
  const netElectricityMWh = grossElectricityMWh - parasiticElectricityMWh;
  const recoveredHeatMWh = fuelEnergyKWh / 1000 * a.thermalRecoveryEfficiency;
  const usefulHeatMWh = recoveredHeatMWh * a.usefulHeatFraction;
  const unutilizedHeatMWh = recoveredHeatMWh - usefulHeatMWh;
  const unconvertedFuelEnergyMWh = Math.max(0, fuelEnergyKWh / 1000 - grossElectricityMWh - recoveredHeatMWh);
  const electricityRevenue = nn(netElectricityMWh * (a.electricityPricePerMWh ?? 0), 'Electricity revenue');
  const heatRevenue = nn(usefulHeatMWh * (a.usefulHeatPricePerMWh ?? 0), 'Heat revenue');
  const totalRevenue = nn(electricityRevenue + heatRevenue, 'Total revenue');
  const operatingCost = nn(grossElectricityMWh * (a.variableCostPerGrossMWh ?? 0) + (a.fixedAnnualCost ?? 0), 'Operating cost');
  const requiredGrossCapacityKW = nn(energyFeedMethane / HOURS * electricalKWhPerM3, 'Unconstrained online gross capacity');
  const grossAveragePowerKW = grossElectricityKWh / HOURS;
  const netAveragePowerKW = netElectricityMWh / HOURS * 1000;
  const grossOnlinePowerKW = operatingHours > 0 ? nn(grossElectricityKWh / operatingHours, 'Online power') : null;
  const capacityFactor = a.installedCapacityKW !== undefined && a.installedCapacityKW > 0 ? grossAveragePowerKW / a.installedCapacityKW : null;
  return { energyFeedMethane, onlineMethane, processedMethane, offlineMethane,
    capacityLimitedMethane, unprocessedMethane, destroyedMethane, methaneSlip,
    lhvKWhPerM3, operatingHours, requiredGrossCapacityKW, grossOnlinePowerKW,
    grossAveragePowerKW, netAveragePowerKW, capacityFactor,
    fuelEnergyMWh: fuelEnergyKWh / 1000, grossElectricityMWh, parasiticElectricityMWh,
    netElectricityMWh, recoveredHeatMWh, usefulHeatMWh, unutilizedHeatMWh,
    unconvertedFuelEnergyMWh, electricityRevenue, heatRevenue, totalRevenue,
    operatingCost, operatingMargin: totalRevenue - operatingCost };
}
/** Reconcile M11.03 emissions with generator constraints. Candidate energy
 * allocation comes from the previous model, but its effective energy
 * destruction fraction is REPLACED by the conditional running-engine value.
 * All unused candidate gas is rerouted to a flare assumed to have sufficient
 * capacity. The flare destruction fraction is still the supplied effective
 * annual value; this is a planning assumption, not a flare design.
 */
export function calculateIntegratedEnergyRecovery(generatedMethane: number, management: MethaneManagementAssumptions, a: EnergyRecoveryAssumptions, methaneDensityKgPerM3?: number) {
  const original = calculateMethaneManagement(generatedMethane, management, methaneDensityKgPerM3);
  const energy = calculateEnergyRecovery(original.volumes.energyFeedMethane, a);
  const collected = original.volumes.collectedMethane;
  const adjustedAssumptions = { ...management,
    energyFractionOfCollected: collected > 0 ? energy.processedMethane / collected : 0,
    energyDestructionFraction: a.methaneDestructionFraction };
  const adjustedManagement = calculateMethaneManagement(generatedMethane, adjustedAssumptions, methaneDensityKgPerM3);
  return { energy, adjustedAssumptions, adjustedManagement, methaneReroutedToFlare: energy.unprocessedMethane };
}
export type EnergyRecoveryYear = { year: number; volumes: { generatedMethane: number }; effectiveAssumptions: MethaneManagementAssumptions };
/** Accepts projectMethaneManagement(...).rows directly. Fixed O&M applies
 * to every modeled year unless financial assumptions are changed explicitly.
 */
export function projectEnergyRecovery(input: { management: readonly EnergyRecoveryYear[]; assumptions: EnergyRecoveryAssumptions; methaneDensityKgPerM3?: number }) {
  const { management, assumptions, methaneDensityKgPerM3 } = input;
  validate(assumptions);
  if (!management.length || management.length > 9999) throw new RangeError('Provide non-empty annual management schedule');
  const totals = { processedMethane: 0, methaneReroutedToFlare: 0, emittedMethane: 0,
    grossElectricityMWh: 0, parasiticElectricityMWh: 0, netElectricityMWh: 0,
    usefulHeatMWh: 0, totalRevenue: 0, operatingCost: 0, operatingMargin: 0 };
  const rows = management.map((row, i) => {
    if (!Number.isSafeInteger(row.year) || row.year < 1 || row.year > 9999 || (i > 0 && row.year !== management[i-1].year + 1)) throw new RangeError('Management years must be consecutive and chronological');
    const r = calculateIntegratedEnergyRecovery(row.volumes.generatedMethane, row.effectiveAssumptions, assumptions, methaneDensityKgPerM3);
    const e = r.energy;
    const values = { processedMethane: e.processedMethane, methaneReroutedToFlare: r.methaneReroutedToFlare,
      emittedMethane: r.adjustedManagement.volumes.emittedMethane, grossElectricityMWh: e.grossElectricityMWh,
      parasiticElectricityMWh: e.parasiticElectricityMWh, netElectricityMWh: e.netElectricityMWh,
      usefulHeatMWh: e.usefulHeatMWh, totalRevenue: e.totalRevenue, operatingCost: e.operatingCost };
    for (const key of Object.keys(values) as (keyof typeof values)[]) totals[key] = nn(totals[key] + values[key], `Cumulative ${key}`);
    totals.operatingMargin = totals.totalRevenue - totals.operatingCost;
    return { year: row.year, ...r, cumulativeNetElectricityMWh: totals.netElectricityMWh };
  });
  const peak = rows.reduce((best, r) => r.energy.netElectricityMWh > best.energy.netElectricityMWh ? r : best);
  return { rows, totals, peak: peak.energy.netElectricityMWh > 0 ? peak : null };
}
