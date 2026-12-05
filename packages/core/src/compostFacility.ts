import { calculateWindrowCapacity, sakaryaWindrowGeometry } from './windrowGeometry.ts';
import type { WindrowGeometryInput } from './windrowGeometry.ts';

/** Conceptual steady-state sizing and apparent solids/water inventory.
 * Mass flows are wet tonnes/day, densities wet tonnes/m3, time in days.
 * Volume reduction and dry-solids loss are independent assumptions.
 * No screening rejects, measured gas balance, or product-quality prediction.
 */
export type CompostYieldInput = {
  conditionedWetMass: number;
  initialMoistureFraction: number;
  drySolidsLossFraction: number;
  productMoistureFraction: number;
};
export type CompostFacilityInput = CompostYieldInput & {
  bulkDensity: number;
  activeDays: number;
  curingDays: number;
  volumeReductionFraction: number;
  supportAreaFraction: number; // additional fraction of combined processing pads
  geometry: WindrowGeometryInput;
  curingGeometry?: WindrowGeometryInput;
};

export const sakaryaFacilityDefaults = Object.freeze({
  bulkDensity: 0.55,
  activeDays: 30,
  curingDays: 30,
  volumeReductionFraction: 0.4,
  supportAreaFraction: 0.3,
  initialMoistureFraction: 0.55,
  drySolidsLossFraction: 0.4,
  productMoistureFraction: 0.4,
  geometry: sakaryaWindrowGeometry
});

function nonnegative(values: number[]) {
  if (!values.every(v => Number.isFinite(v) && v >= 0)) {
    throw new RangeError('Inputs must be finite and non-negative');
  }
}
function fraction(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError('Fractions must be between 0 and 1');
  }
}
function finite(values: number[]) {
  if (!values.every(Number.isFinite)) throw new RangeError('Result exceeds model limits');
}

/** Apparent wet-feed balance. Net water removal is signed; negative means
 * net water must be supplied. Dry-solids loss is not the mass of emitted gas.
 * A zero-reject gross product is not a marketable-compost prediction.
 */
export function calculateCompostYield(input: CompostYieldInput) {
  const { conditionedWetMass: feed, initialMoistureFraction: m,
    drySolidsLossFraction: loss, productMoistureFraction: pm } = input;
  nonnegative([feed]);
  [m, loss, pm].forEach(fraction);
  if (pm === 1) throw new RangeError('Product moisture must be below 100%');

  const initialDrySolids = feed * (1 - m);
  const initialWater = feed - initialDrySolids;
  const remainingDrySolids = initialDrySolids * (1 - loss);
  const apparentDrySolidsLoss = initialDrySolids - remainingDrySolids;
  const grossWetProduct = remainingDrySolids / (1 - pm);
  const productWater = grossWetProduct - remainingDrySolids;
  const netWaterRemoval = initialWater - productWater;
  const netWaterAddition = Math.max(0, -netWaterRemoval);
  const apparentWaterRemoval = Math.max(0, netWaterRemoval);
  const totalInput = feed + netWaterAddition;
  const totalOutput = grossWetProduct + apparentDrySolidsLoss + apparentWaterRemoval;
  const massBalanceError = totalInput - totalOutput;
  const grossProductYield = feed > 0 ? grossWetProduct / feed : null;
  finite([initialDrySolids, initialWater, remainingDrySolids, apparentDrySolidsLoss,
    grossWetProduct, productWater, netWaterRemoval, totalInput, totalOutput, massBalanceError]);
  if (grossProductYield !== null) finite([grossProductYield]);
  if ((feed > 0 && m < 1 && initialDrySolids === 0) ||
      (initialDrySolids > 0 && loss < 1 && remainingDrySolids === 0)) {
    throw new RangeError('Solids mass below numeric precision');
  }
  return { initialDrySolids, initialWater, remainingDrySolids, apparentDrySolidsLoss,
    grossWetProduct, productWater, netWaterRemoval, netWaterAddition, apparentWaterRemoval,
    totalInput, totalOutput, massBalanceError, grossProductYield,
    achievedProductMoisture: grossWetProduct > 0 ? pm : null };
}

/** Reuses whole-windrow capacity sizing. Curing is a volume inventory,
 * not a calculated mass inventory; only volume and area fields are returned.
 */
function sizePad(geometry: WindrowGeometryInput, density: number, requiredVolume: number) {
  const r = calculateWindrowCapacity({ geometry, bulkDensity: density, requiredVolume });
  return { geometry: r.geometry, requiredVolume: r.requiredVolume, count: r.count,
    providedVolume: r.providedVolume, spareVolume: r.spareVolume,
    padArea: r.padArea, padAreaHa: r.padAreaHa, utilization: r.utilization };
}

export function calculateCompostFacility(input: CompostFacilityInput) {
  const { conditionedWetMass: feed, bulkDensity, activeDays, curingDays,
    volumeReductionFraction: reduction, supportAreaFraction, geometry,
    curingGeometry = geometry } = input;
  nonnegative([feed, bulkDensity, activeDays, curingDays, supportAreaFraction]);
  fraction(reduction);
  if (bulkDensity <= 0) throw new RangeError('Bulk density must be positive');
  if (activeDays <= 0) throw new RangeError('Active composting duration must be positive');
  const product = calculateCompostYield(input);
  const dailyActiveVolume = feed / bulkDensity;
  const dailyCuringVolume = dailyActiveVolume * (1 - reduction);
  const activeVolume = dailyActiveVolume * activeDays;
  const curingVolume = dailyCuringVolume * curingDays;
  finite([dailyActiveVolume, dailyCuringVolume, activeVolume, curingVolume]);
  if ((feed > 0 && (dailyActiveVolume <= 0 || activeVolume <= 0)) ||
      (dailyActiveVolume > 0 && reduction < 1 && dailyCuringVolume <= 0) ||
      (dailyCuringVolume > 0 && curingDays > 0 && curingVolume <= 0)) {
    throw new RangeError('Volume below numeric precision');
  }
  const active = sizePad(geometry, bulkDensity, activeVolume);
  // Density 1 is used only by the capacity helper for volume-based rounding;
  // it is NOT an estimate of the actual curing-stage bulk density.
  const curing = sizePad(curingGeometry, 1, curingVolume);
  const processingArea = active.padArea + curing.padArea;
  const supportArea = processingArea * supportAreaFraction;
  const totalArea = processingArea + supportArea;
  const totalWindrows = active.count + curing.count;
  const totalRequiredVolume = activeVolume + curingVolume;
  const totalProvidedVolume = active.providedVolume + curing.providedVolume;
  finite([processingArea, supportArea, totalArea, totalRequiredVolume, totalProvidedVolume]);
  if (!Number.isSafeInteger(totalWindrows)) throw new RangeError('Windrow count exceeds model limits');
  return { dailyActiveVolume, dailyCuringVolume, active, curing, processingArea,
    supportArea, totalArea, totalAreaHa: totalArea / 10000, totalWindrows,
    totalRequiredVolume, totalProvidedVolume, product };
}
