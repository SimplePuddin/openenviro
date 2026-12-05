import { projectLandfillSchedule } from './landfillWaste.ts';
import type { LandfillProjectionInput } from './landfillWaste.ts';
import { calculateLandfillCapacitySchedule } from './landfillCapacity.ts';
import { calculateLandfillGeometry, calculateLandfillLifts, landfillVolumeBelowHeight } from './landfillGeometry.ts';
import type { LandfillGeometryInput } from './landfillGeometry.ts';
import { calculateLandfillSizing, compareLandfillSizingHeights } from './landfillSizing.ts';
import { calculateLandfillPhases, landfillPhaseEndYears, evaluateLandfillPhaseScenario } from './landfillPhases.ts';

/** All inputs use SI units and fractions, not percent. This is a planning model. */
export type LandfillScenarioInput = {
  projection: LandfillProjectionInput;
  compactedDensity: number;
  coverFraction: number;
  reserveFraction: number;
  geometry: LandfillGeometryInput;
  sizingMode: 'manual' | 'automatic';
  aspectRatio: number;
  dimensionIncrement: number;
  maxSiteArea?: number;
  liftHeight: number;
  yearsPerPhase: number;
  stress: { compactedDensity: number; coverFraction: number; compostRejectFraction: number; annualPopulationGrowth: number };
};
export function sakaryaLandfillScenario(): LandfillScenarioInput {
  return {
    projection: { baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: 0.016471447950239335, startYear: 2031, endYear: 2060, baseWasteRate: 1.1, annualWasteRateGrowth: 0, recyclingFraction: 0.3, compostFractionOfResidual: 0.5, compostRejectFraction: 0, daysInYear: 365 },
    compactedDensity: 0.8, coverFraction: 0.2, reserveFraction: 0.2,
    geometry: { baseLength: 1040, baseWidth: 720, height: 20, sideSlope: 3, supportAreaFraction: 0.25 },
    sizingMode: 'manual', aspectRatio: 1040/720, dimensionIncrement: 10, maxSiteArea: 1000000,
    liftHeight: 2, yearsPerPhase: 10,
    stress: { compactedDensity: 0.7, coverFraction: 0.2, compostRejectFraction: 0.1, annualPopulationGrowth: 0.016471447950239335 }
  };
}
export function calculateLandfillScenario(input: LandfillScenarioInput) {
  if (input.sizingMode !== 'manual' && input.sizingMode !== 'automatic') throw new RangeError('Unknown sizing mode');
  if (input.maxSiteArea !== undefined && (!Number.isFinite(input.maxSiteArea) || input.maxSiteArea < 0)) throw new RangeError('Land allowance must be finite and non-negative');
  if (!Number.isFinite(input.liftHeight) || input.liftHeight <= 0) throw new RangeError('Lift height must be positive');
  const waste = projectLandfillSchedule(input.projection);
  const toCapacity = (schedule: typeof waste, compactedDensity: number, coverFractionOfWasteVolume: number) => schedule.rows.map(row => ({ year: row.year, annualLandfill: row.annualLandfill, compactedDensity, coverFractionOfWasteVolume }));
  const annual = toCapacity(waste, input.compactedDensity, input.coverFraction);
  const demand = calculateLandfillCapacitySchedule(annual, { reserveFraction: input.reserveFraction });
  const sizing = { occupiedVolume: demand.occupiedVolume, sideSlope: input.geometry.sideSlope, aspectRatio: input.aspectRatio, reserveFraction: input.reserveFraction, supportAreaFraction: input.geometry.supportAreaFraction, dimensionIncrement: input.dimensionIncrement, maxSiteArea: input.maxSiteArea };
  const automatic = calculateLandfillSizing({ ...sizing, height: input.geometry.height });
  const geometry = input.sizingMode === 'automatic' ? automatic.geometry : calculateLandfillGeometry(input.geometry);
  const capacity = calculateLandfillCapacitySchedule(annual, { reserveFraction: input.reserveFraction, availableAirspace: geometry?.grossVolume ?? 0 });
  const lifts = geometry ? calculateLandfillLifts(geometry, input.liftHeight) : null;
  const phaseEndYears = landfillPhaseEndYears(waste.startYear, waste.endYear, input.yearsPerPhase);
  const plan = geometry ? calculateLandfillPhases(geometry, capacity.rows, { phaseEndYears, targetReserveFraction: input.reserveFraction }) : null;
  const stressWaste = projectLandfillSchedule({ ...input.projection, compostRejectFraction: input.stress.compostRejectFraction, annualPopulationGrowth: input.stress.annualPopulationGrowth });
  const stressCapacity = calculateLandfillCapacitySchedule(toCapacity(stressWaste, input.stress.compactedDensity, input.stress.coverFraction), { reserveFraction: input.reserveFraction, availableAirspace: geometry?.grossVolume ?? 0 });
  const stress = plan ? evaluateLandfillPhaseScenario(plan, stressCapacity.rows) : null;
  const heights = [...new Set([10, 15, 20, 25, 30, 40, 50, input.geometry.height])].sort((a,b)=>a-b);
  const alternatives = compareLandfillSizingHeights(sizing, heights);
  const totalSiteArea = geometry?.totalSiteArea ?? 0;
  return { waste, capacity, automatic, geometry, lifts, plan, stressWaste, stressCapacity, stress, alternatives, totalSiteArea, siteAreaAdequate: input.maxSiteArea === undefined ? null : totalSiteArea <= input.maxSiteArea };
}

/** Convert the occupied volume into a uniform horizontal fill elevation. */
export function landfillFillHeight(geometry: LandfillGeometryInput, volume: number) {
  const g = calculateLandfillGeometry(geometry);
  if (!Number.isFinite(volume) || volume < 0) throw new RangeError('Fill volume must be finite and non-negative');
  if (volume === 0) return 0;
  if (volume >= g.grossVolume) return g.height;
  let low = 0, high = g.height;
  for (let i=0; i<100; i++) {
    const mid = low + (high-low)/2;
    if (mid === low || mid === high) break;
    if (landfillVolumeBelowHeight(g,mid) < volume) low=mid; else high=mid;
  }
  return high;
}
