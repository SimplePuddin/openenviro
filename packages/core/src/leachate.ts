/** Explicit conceptual water and pollutant balances; not the EPA HELP model.
 * All water amounts are m3 per represented period, concentrations mg/L and loads kg.
 * Fractions are dimensionless [0, 1]; drainageFraction is applied ONCE per period.
 * No climate, cover, liner, treatment-performance or concentration defaults exist.
 */
export { LEACHATE_MODEL_ID, LEACHATE_MODEL_VERSION, LEACHATE_MODEL_FINGERPRINT, LEACHATE_MODEL_SOURCES } from './leachateIdentity.ts';
export const LEACHATE_LIMITS = Object.freeze({ periods: 1200, surfaces: 32, pollutants: 32, cells: 12000 });
export type WaterTimeStep = 'monthly' | 'annual';
export type WaterPeriod = { year: number; month: number | null };
export type WaterSurfaceState = 'active' | 'closed';
export type WaterSurfaceInitial = { id: string; initialStorageM3: number };
export type WaterSurfaceInput = {
  id: string; state: WaterSurfaceState; areaM2: number;
  precipitationMm: number; runoffFraction: number; evapotranspirationDemandMm: number;
  externalWaterM3: number; storageCapacityM3: number;
  drainageFraction: number; collectionFraction: number;
};
export type WaterBalanceInput = {
  timeStep: WaterTimeStep;
  surfaces: readonly WaterSurfaceInitial[];
  periods: readonly (WaterPeriod & { surfaces: readonly WaterSurfaceInput[] })[];
};
export type WaterAmounts = {
  precipitationM3: number; runoffM3: number; infiltrationM3: number; externalWaterM3: number;
  evapotranspirationDemandM3: number; actualEvapotranspirationM3: number; unmetEvapotranspirationM3: number;
  capacityOverflowM3: number; controlledDrainageM3: number; drainageM3: number;
  collectedM3: number; leakageM3: number;
  initialStorageM3: number; finalStorageM3: number; storageChangeM3: number; balanceErrorM3: number;
};
export type WaterSurfaceResult = WaterAmounts & { id: string; state: WaterSurfaceState; areaM2: number };
export type WaterPeriodResult = WaterAmounts & WaterPeriod & { days: number; surfaces: WaterSurfaceResult[] };
export type WaterYearResult = WaterAmounts & { year: number; days: number; periodCount: number; completeYear: boolean };
export type WaterBalanceResult = {
  timeStep: WaterTimeStep; rows: WaterPeriodResult[]; annual: WaterYearResult[];
  totals: WaterAmounts & { days: number; periodCount: number };
  finalStorage: { id: string; storageM3: number }[];
};

export type LeachateConcentration = { id: string; concentrationMgL: number };
export type LeachateLoadsInput = {
  timeStep: WaterTimeStep;
  periods: readonly (WaterPeriod & { volumeM3: number; pollutants: readonly LeachateConcentration[] })[];
};
export type LeachateLoad = LeachateConcentration & { loadKg: number };
export type LeachateLoadTotal = { id: string; loadKg: number; flowWeightedConcentrationMgL: number | null };
export type LeachateLoadsResult = {
  timeStep: WaterTimeStep;
  rows: (WaterPeriod & { days: number; volumeM3: number; pollutants: LeachateLoad[] })[];
  annual: { year: number; days: number; periodCount: number; completeYear: boolean; volumeM3: number; pollutants: LeachateLoadTotal[] }[];
  totals: { days: number; periodCount: number; volumeM3: number; pollutants: LeachateLoadTotal[] };
};

export type LeachateTreatmentPollutant = {
  id: string; influentConcentrationMgL: number;
  /** Fraction of treated influent MASS diverted from recovered-water product. */
  removalFraction: number;
  /** Fraction of that removed mass transferred to a separately tracked residual. */
  residualTransferFraction: number;
};
export type LeachateTreatmentInput = {
  timeStep: WaterTimeStep;
  periods: readonly (WaterPeriod & {
    influentVolumeM3: number; capacityM3PerDay: number; operatingDays: number;
    waterRecoveryFraction: number; pollutants: readonly LeachateTreatmentPollutant[];
  })[];
};
export type TreatmentWaterAmounts = {
  influentVolumeM3: number; capacityVolumeM3: number; treatedVolumeM3: number;
  bypassVolumeM3: number; recoveredVolumeM3: number; concentrateVolumeM3: number;
  combinedEffluentVolumeM3: number; waterBalanceErrorM3: number;
};
export type TreatmentPollutantResult = {
  id: string; influentLoadKg: number; treatedLoadKg: number; bypassLoadKg: number;
  recoveredLoadKg: number; concentrateLoadKg: number; residualLoadKg: number;
  combinedEffluentLoadKg: number; loadBalanceErrorKg: number;
  recoveredConcentrationMgL: number | null; concentrateConcentrationMgL: number | null;
  bypassConcentrationMgL: number | null; combinedEffluentConcentrationMgL: number | null;
};
export type LeachateTreatmentResult = {
  timeStep: WaterTimeStep;
  rows: (WaterPeriod & TreatmentWaterAmounts & { days: number; operatingDays: number; pollutants: TreatmentPollutantResult[] })[];
  annual: (TreatmentWaterAmounts & { year: number; days: number; periodCount: number; completeYear: boolean; operatingDays: number; pollutants: TreatmentPollutantResult[] })[];
  totals: TreatmentWaterAmounts & { days: number; periodCount: number; operatingDays: number; pollutants: TreatmentPollutantResult[] };
};

function object(value: unknown, keys: readonly string[], label: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new RangeError(`${label} must be an object`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== keys.length
    || keys.some(key => !Object.hasOwn(descriptors, key) || !Object.hasOwn(descriptors[key], 'value'))) {
    throw new RangeError(`${label} requires exactly: ${keys.join(', ')}`);
  }
}
function array(value: unknown, max: number, label: string): asserts value is unknown[] {
  if (!Array.isArray(value) || !value.length || value.length > max) throw new RangeError(`${label} must contain 1 through ${max} entries`);
  for (let i = 0; i < value.length; i++) {
    if (!Object.hasOwn(value, i)) throw new RangeError(`${label} cannot contain missing entries`);
  }
}
function finite(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value === 0 ? 0 : value;
}
function nn(value: number, label: string): number {
  const v = finite(value, label);
  if (v < 0) throw new RangeError(`${label} must be non-negative`);
  return v;
}
function fraction(value: number, label: string): number {
  const v = nn(value, label);
  if (v > 1) throw new RangeError(`${label} must be a fraction between 0 and 1`);
  return v;
}
function id(value: string): string {
  if (typeof value !== 'string' || !value.length || value.length > 80 || value.trim() !== value || /[\x00-\x1f\x7f]/.test(value)) {
    throw new RangeError('Identifier must contain 1 through 80 trimmed, non-control characters');
  }
  return value;
}
function sum(values: readonly number[], label: string): number {
  let value = 0;
  for (const v of values) value = finite(value + v, label);
  return value;
}
// Divide the larger operand first: avoids losing a tiny concentration/depth
// before multiplication by a large volume/area. Reject unrepresentable products.
function perThousandProduct(a: number, b: number, label: string): number {
  const result = nn((Math.max(a, b) / 1000) * Math.min(a, b), label);
  if (a > 0 && b > 0 && result === 0) throw new RangeError(`${label} is below numerical resolution`);
  return result;
}
function yearDays(year: number): number { return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 366 : 365; }
function calendar(timeStep: WaterTimeStep, periods: readonly WaterPeriod[]): number[] {
  if (timeStep !== 'monthly' && timeStep !== 'annual') throw new RangeError('Time step must be monthly or annual');
  array(periods, LEACHATE_LIMITS.periods, 'Periods');
  let previous = -1;
  return periods.map((period, index) => {
    if (!period || typeof period !== 'object' || !Object.hasOwn(period, 'year') || !Object.hasOwn(period, 'month')) throw new RangeError('Every period requires year and month');
    const { year, month } = period;
    if (!Number.isSafeInteger(year) || year < 1 || year > 9999) throw new RangeError('Year must be an integer between 1 and 9999');
    if (timeStep === 'annual' ? month !== null : !Number.isSafeInteger(month) || (month as number) < 1 || (month as number) > 12) {
      throw new RangeError('Annual month must be null; monthly month must be an integer between 1 and 12');
    }
    const serial = timeStep === 'annual' ? year : year * 12 + (month as number) - 1;
    if (index && serial !== previous + 1) throw new RangeError('Periods must be consecutive and chronological');
    previous = serial;
    return timeStep === 'annual' ? yearDays(year) : [31, yearDays(year) - 337, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(month as number) - 1];
  });
}
function boundedCells(periods: number, entities: number): void {
  if (periods * entities > LEACHATE_LIMITS.cells) throw new RangeError(`Period/entity product cannot exceed ${LEACHATE_LIMITS.cells}`);
}
function entities<T extends { id: string }>(values: readonly T[], expected: readonly string[] | null, max: number, label: string): T[] {
  array(values, max, label);
  const map = new Map<string, T>();
  for (const value of values) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'id')) throw new RangeError(`${label} requires identifiers`);
    const key = id(value.id);
    if (map.has(key)) throw new RangeError(`${label} identifiers must be unique`);
    map.set(key, value);
  }
  if (expected && (map.size !== expected.length || expected.some(key => !map.has(key)))) throw new RangeError(`${label} identifiers must remain the same in every period`);
  return (expected ?? [...map.keys()]).map(key => map.get(key)!);
}
function yearGroups<T extends WaterPeriod>(rows: readonly T[]): T[][] {
  const groups: T[][] = [];
  for (const row of rows) {
    if (!groups.length || groups[groups.length - 1][0].year !== row.year) groups.push([]);
    groups[groups.length - 1].push(row);
  }
  return groups;
}
function complete(timeStep: WaterTimeStep, rows: readonly WaterPeriod[]): boolean {
  return timeStep === 'annual' || (rows.length === 12 && rows[0].month === 1 && rows[11].month === 12);
}

const WATER_FLOWS = [
  'precipitationM3', 'runoffM3', 'infiltrationM3', 'externalWaterM3',
  'evapotranspirationDemandM3', 'actualEvapotranspirationM3', 'unmetEvapotranspirationM3',
  'capacityOverflowM3', 'controlledDrainageM3', 'drainageM3', 'collectedM3', 'leakageM3'
] as const;
function waterError(v: WaterAmounts): number {
  return finite(v.initialStorageM3 + v.infiltrationM3 + v.externalWaterM3 - v.actualEvapotranspirationM3
    - v.collectedM3 - v.leakageM3 - v.finalStorageM3, 'Water balance error');
}
function combineWater(values: readonly WaterAmounts[], inSeries: boolean): WaterAmounts {
  const result = {} as WaterAmounts;
  for (const key of WATER_FLOWS) result[key] = nn(sum(values.map(v => v[key]), key), key);
  result.initialStorageM3 = inSeries ? values[0].initialStorageM3 : nn(sum(values.map(v => v.initialStorageM3), 'Initial storage'), 'Initial storage');
  result.finalStorageM3 = inSeries ? values[values.length - 1].finalStorageM3 : nn(sum(values.map(v => v.finalStorageM3), 'Final storage'), 'Final storage');
  result.storageChangeM3 = finite(result.finalStorageM3 - result.initialStorageM3, 'Storage change');
  result.balanceErrorM3 = waterError(result);
  return result;
}

/** A period bucket with explicit ET demand and controlled drainage.
 * At every step: beginning storage + rain + external water = runoff + actual ET
 * + collected drainage + leakage + ending storage (within binary64 rounding).
 * Capacity overflow drains first; drainageFraction then releases part of the
 * retained bucket. Both fractions and capacity are supplied for that period.
 * Stable surface ids retain ABSOLUTE storage through closure and area changes.
 */
export function calculateWaterBalance(input: WaterBalanceInput): WaterBalanceResult {
  object(input, ['timeStep', 'surfaces', 'periods'], 'Water balance');
  const days = calendar(input.timeStep, input.periods);
  const initial = entities(input.surfaces, null, LEACHATE_LIMITS.surfaces, 'Surfaces');
  boundedCells(input.periods.length, initial.length);
  const ids = initial.map(s => s.id);
  const storage = new Map(initial.map(s => {
    object(s, ['id', 'initialStorageM3'], 'Initial surface');
    return [s.id, nn(s.initialStorageM3, 'Initial storage')] as const;
  }));
  const rows = input.periods.map((period, index): WaterPeriodResult => {
    object(period, ['year', 'month', 'surfaces'], 'Water period');
    const surfaces = entities(period.surfaces, ids, LEACHATE_LIMITS.surfaces, 'Period surfaces').map((s): WaterSurfaceResult => {
      object(s, ['id', 'state', 'areaM2', 'precipitationMm', 'runoffFraction', 'evapotranspirationDemandMm', 'externalWaterM3', 'storageCapacityM3', 'drainageFraction', 'collectionFraction'], 'Period surface');
      if (s.state !== 'active' && s.state !== 'closed') throw new RangeError('Surface state must be active or closed');
      const areaM2 = nn(s.areaM2, 'Surface area');
      const precipitationM3 = perThousandProduct(nn(s.precipitationMm, 'Precipitation depth'), areaM2, 'Precipitation volume');
      const runoffM3 = nn(precipitationM3 * fraction(s.runoffFraction, 'Runoff fraction'), 'Runoff volume');
      const infiltrationM3 = nn(precipitationM3 - runoffM3, 'Infiltration volume');
      const externalWaterM3 = nn(s.externalWaterM3, 'External water');
      const initialStorageM3 = storage.get(s.id)!;
      const available = nn(sum([initialStorageM3, infiltrationM3, externalWaterM3], 'Available water'), 'Available water');
      const evapotranspirationDemandM3 = perThousandProduct(nn(s.evapotranspirationDemandMm, 'ET demand depth'), areaM2, 'ET demand volume');
      const actualEvapotranspirationM3 = Math.min(evapotranspirationDemandM3, available);
      const unmetEvapotranspirationM3 = nn(evapotranspirationDemandM3 - actualEvapotranspirationM3, 'Unmet ET');
      const afterEt = nn(available - actualEvapotranspirationM3, 'Post-ET water');
      const retained = Math.min(afterEt, nn(s.storageCapacityM3, 'Storage capacity'));
      const capacityOverflowM3 = nn(afterEt - retained, 'Capacity overflow');
      const controlledDrainageM3 = nn(retained * fraction(s.drainageFraction, 'Drainage fraction'), 'Controlled drainage');
      const finalStorageM3 = nn(retained - controlledDrainageM3, 'Final storage');
      const drainageM3 = nn(capacityOverflowM3 + controlledDrainageM3, 'Total drainage');
      const collectedM3 = nn(drainageM3 * fraction(s.collectionFraction, 'Collection fraction'), 'Collected drainage');
      const leakageM3 = nn(drainageM3 - collectedM3, 'Leakage');
      const result: WaterSurfaceResult = {
        id: s.id, state: s.state, areaM2, precipitationM3, runoffM3, infiltrationM3, externalWaterM3,
        evapotranspirationDemandM3, actualEvapotranspirationM3, unmetEvapotranspirationM3,
        capacityOverflowM3, controlledDrainageM3, drainageM3, collectedM3, leakageM3,
        initialStorageM3, finalStorageM3, storageChangeM3: finite(finalStorageM3 - initialStorageM3, 'Storage change'), balanceErrorM3: 0
      };
      result.balanceErrorM3 = waterError(result);
      storage.set(s.id, finalStorageM3);
      return result;
    });
    return { year: period.year, month: period.month, days: days[index], ...combineWater(surfaces, false), surfaces };
  });
  const annual = yearGroups(rows).map(group => ({
    year: group[0].year, days: sum(group.map(r => r.days), 'Annual days'), periodCount: group.length,
    completeYear: complete(input.timeStep, group), ...combineWater(group, true)
  }));
  return { timeStep: input.timeStep, rows, annual,
    totals: { days: sum(days, 'Represented days'), periodCount: rows.length, ...combineWater(rows, true) },
    finalStorage: ids.map(key => ({ id: key, storageM3: storage.get(key)! })) };
}

function loadKg(concentrationMgL: number, volumeM3: number): number {
  return perThousandProduct(nn(concentrationMgL, 'Concentration'), nn(volumeM3, 'Water volume'), 'Pollutant load');
}
function concentration(load: number, volume: number): number | null {
  if (volume === 0) {
    if (load !== 0) throw new RangeError('A non-zero pollutant load cannot be assigned to a zero-water stream');
    return null;
  }
  const result = nn(load <= Number.MAX_VALUE / 1000 ? (load * 1000) / volume : (load / volume) * 1000, 'Derived concentration');
  if (load > 0 && result === 0) throw new RangeError('Derived concentration is below numerical resolution');
  return result;
}
function loadTotals(rows: readonly { volumeM3: number; pollutants: readonly LeachateLoad[] }[]) {
  const volumeM3 = nn(sum(rows.map(r => r.volumeM3), 'Total water volume'), 'Total water volume');
  const pollutants = rows[0].pollutants.map((p, index) => {
    const loadKg = nn(sum(rows.map(r => r.pollutants[index].loadKg), 'Total pollutant load'), 'Total pollutant load');
    return { id: p.id, loadKg, flowWeightedConcentrationMgL: concentration(loadKg, volumeM3) };
  });
  return { volumeM3, pollutants };
}

/** kg per period = (mg/L / 1000) * m3 per period. Different pollutant ids are
 * never summed: analytical metrics can overlap (e.g. COD and organic carbon).
 * Zero-volume weighted concentrations are undefined (null), never invented zero.
 */
export function calculateLeachateLoads(input: LeachateLoadsInput): LeachateLoadsResult {
  object(input, ['timeStep', 'periods'], 'Leachate loads');
  const days = calendar(input.timeStep, input.periods);
  let ids: string[] | null = null;
  const rows = input.periods.map((period, index) => {
    object(period, ['year', 'month', 'volumeM3', 'pollutants'], 'Load period');
    const volumeM3 = nn(period.volumeM3, 'Water volume');
    const ordered = entities(period.pollutants, ids, LEACHATE_LIMITS.pollutants, 'Pollutants');
    if (ids === null) { ids = ordered.map(p => p.id); boundedCells(input.periods.length, ids.length); }
    const pollutants = ordered.map(p => {
      object(p, ['id', 'concentrationMgL'], 'Pollutant concentration');
      const concentrationMgL = nn(p.concentrationMgL, 'Concentration');
      return { id: p.id, concentrationMgL, loadKg: loadKg(concentrationMgL, volumeM3) };
    });
    return { year: period.year, month: period.month, days: days[index], volumeM3, pollutants };
  });
  return { timeStep: input.timeStep, rows,
    annual: yearGroups(rows).map(group => ({ year: group[0].year, days: sum(group.map(r => r.days), 'Annual days'),
      periodCount: group.length, completeYear: complete(input.timeStep, group), ...loadTotals(group) })),
    totals: { days: sum(days, 'Represented days'), periodCount: rows.length, ...loadTotals(rows) } };
}

const TREATMENT_WATER = ['influentVolumeM3', 'capacityVolumeM3', 'treatedVolumeM3', 'bypassVolumeM3', 'recoveredVolumeM3', 'concentrateVolumeM3', 'combinedEffluentVolumeM3'] as const;
const TREATMENT_LOADS = ['influentLoadKg', 'treatedLoadKg', 'bypassLoadKg', 'recoveredLoadKg', 'concentrateLoadKg', 'residualLoadKg', 'combinedEffluentLoadKg'] as const;
function treatmentConcentrations(p: Omit<TreatmentPollutantResult, 'recoveredConcentrationMgL' | 'concentrateConcentrationMgL' | 'bypassConcentrationMgL' | 'combinedEffluentConcentrationMgL'>, water: TreatmentWaterAmounts): TreatmentPollutantResult {
  return { ...p,
    recoveredConcentrationMgL: concentration(p.recoveredLoadKg, water.recoveredVolumeM3),
    concentrateConcentrationMgL: concentration(p.concentrateLoadKg, water.concentrateVolumeM3),
    bypassConcentrationMgL: concentration(p.bypassLoadKg, water.bypassVolumeM3),
    combinedEffluentConcentrationMgL: concentration(p.combinedEffluentLoadKg, water.combinedEffluentVolumeM3) };
}
function treatmentTotals(rows: readonly (TreatmentWaterAmounts & { operatingDays: number; pollutants: readonly TreatmentPollutantResult[] })[]) {
  const water = {} as TreatmentWaterAmounts;
  for (const key of TREATMENT_WATER) water[key] = nn(sum(rows.map(r => r[key]), key), key);
  water.waterBalanceErrorM3 = finite(water.influentVolumeM3 - water.bypassVolumeM3 - water.recoveredVolumeM3 - water.concentrateVolumeM3, 'Treatment water balance');
  const pollutants = rows[0].pollutants.map((p, index) => {
    const result = { id: p.id } as TreatmentPollutantResult;
    for (const key of TREATMENT_LOADS) result[key] = nn(sum(rows.map(r => r.pollutants[index][key]), key), key);
    result.loadBalanceErrorKg = finite(result.influentLoadKg - result.bypassLoadKg - result.recoveredLoadKg - result.concentrateLoadKg - result.residualLoadKg, 'Treatment load balance');
    return treatmentConcentrations(result, water);
  });
  return { ...water, operatingDays: sum(rows.map(r => r.operatingDays), 'Operating days'), pollutants };
}

/** Capacity-limited single-stage bookkeeping, not a treatment technology model.
 * Bypass is untreated. Removal is a fraction of treated mass, not concentration.
 * Removed mass is explicitly partitioned to concentrate and a separate residual;
 * no disappearance, reaction conversion, sludge-water volume or regulatory limit
 * is assumed. Product plus bypass is an arithmetic combined-effluent scenario.
 */
export function screenLeachateTreatment(input: LeachateTreatmentInput): LeachateTreatmentResult {
  object(input, ['timeStep', 'periods'], 'Leachate treatment');
  const days = calendar(input.timeStep, input.periods);
  let ids: string[] | null = null;
  const rows = input.periods.map((period, index) => {
    object(period, ['year', 'month', 'influentVolumeM3', 'capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction', 'pollutants'], 'Treatment period');
    const influentVolumeM3 = nn(period.influentVolumeM3, 'Influent volume');
    const operatingDays = nn(period.operatingDays, 'Operating days');
    if (operatingDays > days[index]) throw new RangeError('Operating days cannot exceed the calendar period');
    const capacityVolumeM3 = nn(nn(period.capacityM3PerDay, 'Treatment capacity') * operatingDays, 'Period capacity');
    const treatedVolumeM3 = Math.min(influentVolumeM3, capacityVolumeM3);
    const bypassVolumeM3 = nn(influentVolumeM3 - treatedVolumeM3, 'Bypass volume');
    const recoveredVolumeM3 = nn(treatedVolumeM3 * fraction(period.waterRecoveryFraction, 'Water recovery fraction'), 'Recovered water');
    const concentrateVolumeM3 = nn(treatedVolumeM3 - recoveredVolumeM3, 'Concentrate volume');
    const combinedEffluentVolumeM3 = nn(recoveredVolumeM3 + bypassVolumeM3, 'Combined effluent volume');
    const water: TreatmentWaterAmounts = { influentVolumeM3, capacityVolumeM3, treatedVolumeM3, bypassVolumeM3, recoveredVolumeM3, concentrateVolumeM3, combinedEffluentVolumeM3,
      waterBalanceErrorM3: finite(influentVolumeM3 - bypassVolumeM3 - recoveredVolumeM3 - concentrateVolumeM3, 'Treatment water balance') };
    const ordered = entities(period.pollutants, ids, LEACHATE_LIMITS.pollutants, 'Treatment pollutants');
    if (ids === null) { ids = ordered.map(p => p.id); boundedCells(input.periods.length, ids.length); }
    const pollutants = ordered.map(p => {
      object(p, ['id', 'influentConcentrationMgL', 'removalFraction', 'residualTransferFraction'], 'Treatment pollutant');
      const removal = fraction(p.removalFraction, 'Pollutant mass removal fraction');
      const residualTransfer = fraction(p.residualTransferFraction, 'Residual transfer fraction');
      const influentLoadKg = loadKg(p.influentConcentrationMgL, influentVolumeM3);
      const treatedLoadKg = loadKg(p.influentConcentrationMgL, treatedVolumeM3);
      const bypassLoadKg = nn(influentLoadKg - treatedLoadKg, 'Bypass load');
      const removed = nn(treatedLoadKg * removal, 'Removed mass');
      const recoveredLoadKg = nn(treatedLoadKg - removed, 'Recovered-water load');
      const residualLoadKg = nn(removed * residualTransfer, 'Residual load');
      const concentrateLoadKg = nn(removed - residualLoadKg, 'Concentrate load');
      const combinedEffluentLoadKg = nn(recoveredLoadKg + bypassLoadKg, 'Combined effluent load');
      return treatmentConcentrations({ id: p.id, influentLoadKg, treatedLoadKg, bypassLoadKg, recoveredLoadKg,
        concentrateLoadKg, residualLoadKg, combinedEffluentLoadKg,
        loadBalanceErrorKg: finite(influentLoadKg - bypassLoadKg - recoveredLoadKg - concentrateLoadKg - residualLoadKg, 'Treatment load balance') }, water);
    });
    return { year: period.year, month: period.month, days: days[index], operatingDays, ...water, pollutants };
  });
  return { timeStep: input.timeStep, rows,
    annual: yearGroups(rows).map(group => ({ year: group[0].year, days: sum(group.map(r => r.days), 'Annual days'),
      periodCount: group.length, completeYear: complete(input.timeStep, group), ...treatmentTotals(group) })),
    totals: { days: sum(days, 'Represented days'), periodCount: rows.length, ...treatmentTotals(rows) } };
}
