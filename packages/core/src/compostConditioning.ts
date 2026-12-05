/**
 * Initial compost conditioning by mass balance (no reactions, evaporation,
 * drainage or moisture-dependent changes in material composition).
 * All masses are tonnes/day; moisture and elemental fractions are 0..1.
 * C/N targets are elemental mass ratios, not bioavailable ratios.
 */
import { calculateCompostMix } from './compostMix.ts';
import type { CompostMaterial } from './compostMix.ts';

export type CompostAmendment = Omit<CompostMaterial, 'wetMass'>;
type Mix = ReturnType<typeof calculateCompostMix>;
export type ConditioningResult =
  | { feasible: true; amendmentMass: number; waterMass: number; mix: Mix }
  | { feasible: false; reason: string };

const fail = (reason: string): ConditioningResult => ({ feasible: false, reason });
const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));

function difference(a: number, b: number) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new RangeError('Calculation exceeds model limits');
  }
  return close(a, b) ? 0 : a - b;
}

function prepare(feed: CompostMaterial[], amendment: CompostAmendment) {
  // Including a zero-mass amendment validates its name and all fractions,
  // even if the final solution requires no added material.
  const initial = calculateCompostMix([...feed, { ...amendment, wetMass: 0 }]);
  return initial;
}

function moistureTarget(target: number) {
  if (!Number.isFinite(target) || target < 0 || target > 1) {
    throw new RangeError('Moisture target must be a fraction between 0 and 1');
  }
}

function cnTarget(target: number) {
  if (!Number.isFinite(target) || target < 0) {
    throw new RangeError('C/N target must be finite and non-negative');
  }
}

function finish(feed: CompostMaterial[], amendment: CompostAmendment,
  amendmentMass: number, waterMass = 0): ConditioningResult {
  if (![amendmentMass, waterMass].every(v => Number.isFinite(v) && v >= 0)) {
    throw new RangeError('Addition exceeds model limits');
  }
  const materials = [...feed, { ...amendment, wetMass: amendmentMass }];
  if (waterMass > 0) {
    const names = new Set(materials.map(m => m.name.trim().toLowerCase()));
    let name = 'Added water';
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `Added water ${i}`;
    materials.push({ name, wetMass: waterMass, moistureFraction: 1,
      carbonFraction: 0, nitrogenFraction: 0 });
  }
  return { feasible: true, amendmentMass, waterMass,
    mix: calculateCompostMix(materials) };
}

function confirm(result: ConditioningResult, moisture?: number, cn?: number) {
  if (!result.feasible) return result;
  const { mix } = result;
  if ((moisture !== undefined && (mix.moistureFraction === null ||
      !close(mix.moistureFraction, moisture))) ||
      (cn !== undefined && (mix.carbonNitrogenRatio === null ||
      !close(mix.carbonNitrogenRatio, cn)))) {
    return fail('Target could not be resolved reliably at the given precision');
  }
  return result;
}

/** Find the wet amendment mass required to reach a moisture target. */
export function solveMoistureTarget(feed: CompostMaterial[],
  amendment: CompostAmendment, target: number): ConditioningResult {
  moistureTarget(target);
  const initial = prepare(feed, amendment);
  if (initial.totalWetMass === 0) return fail('No incoming feedstock');
  const numerator = difference(target * initial.totalWetMass, initial.totalWaterMass);
  if (numerator === 0) return confirm(finish(feed, amendment, 0), target);
  const denominator = difference(amendment.moistureFraction, target);
  if (denominator === 0 || Math.sign(numerator) !== Math.sign(denominator)) {
    return fail('Target moisture cannot be reached by adding this material');
  }
  return confirm(finish(feed, amendment, numerator / denominator), target);
}

function cnBalance(initial: Mix, amendment: CompostAmendment, target: number) {
  const dry = 1 - amendment.moistureFraction;
  return {
    numerator: difference(target * initial.totalNitrogenMass, initial.totalCarbonMass),
    denominator: difference(dry * amendment.carbonFraction,
      target * (dry * amendment.nitrogenFraction))
  };
}

/** Find the wet amendment mass required to reach a C/N mass ratio. */
export function solveCNTarget(feed: CompostMaterial[],
  amendment: CompostAmendment, target: number): ConditioningResult {
  cnTarget(target);
  const initial = prepare(feed, amendment);
  if (initial.totalWetMass === 0) return fail('No incoming feedstock');
  const { numerator, denominator } = cnBalance(initial, amendment, target);
  if (numerator === 0) {
    if (initial.carbonNitrogenRatio !== null) {
      return confirm(finish(feed, amendment, 0), undefined, target);
    }
    if (denominator === 0 && amendment.moistureFraction < 1 &&
        amendment.nitrogenFraction > 0) {
      return fail('C/N is undefined in the feed; any positive addition fits the ratio, so no unique minimum exists');
    }
    return fail('Target C/N is undefined or cannot be reached by this amendment');
  }
  if (denominator === 0 || Math.sign(numerator) !== Math.sign(denominator)) {
    return fail('Target C/N cannot be reached by adding this material');
  }
  return confirm(finish(feed, amendment, numerator / denominator), undefined, target);
}

/** Pure water is a special amendment; adding it cannot change a defined C/N. */
export function solveWaterTarget(feed: CompostMaterial[], target: number): ConditioningResult {
  // Pick a distinct name even when the feed already contains water.
  const names = new Set(feed.map(m => m.name.trim().toLowerCase()));
  let name = 'Added water';
  for (let i = 2; names.has(name.toLowerCase()); i++) name = `Added water ${i}`;
  const result = solveMoistureTarget(feed, { name, moistureFraction: 1,
    carbonFraction: 0, nitrogenFraction: 0 }, target);
  return result.feasible ? { ...result, waterMass: result.amendmentMass, amendmentMass: 0 } : result;
}

/**
 * Solve both targets with one amendment and optional pure water.
 * Exact targets, not ranges. No removal or evaporation is allowed.
 * If the C/N constraint is already met and both materials have the target
 * ratio, choose the least amendment needed, then add water if needed.
 */
export function solveJointTargets(feed: CompostMaterial[], amendment: CompostAmendment,
  targetMoisture: number, targetCN: number): ConditioningResult {
  moistureTarget(targetMoisture);
  cnTarget(targetCN);
  const initial = prepare(feed, amendment);
  if (initial.totalWetMass === 0) return fail('No incoming feedstock');
  const balance = cnBalance(initial, amendment, targetCN);
  let result = solveCNTarget(feed, amendment, targetCN);

  // A redundant C/N constraint permits additional amendment to dry the mix.
  // This also covers undefined initial C/N when moisture imposes a positive
  // amount of an amendment with the desired C/N.
  if (balance.numerator === 0 && balance.denominator === 0 &&
      initial.moistureFraction !== null && initial.moistureFraction > targetMoisture &&
      !close(initial.moistureFraction, targetMoisture)) {
    result = solveMoistureTarget(feed, amendment, targetMoisture);
  }
  if (!result.feasible) return result;
  const { mix, amendmentMass } = result;
  if (mix.carbonNitrogenRatio === null || !close(mix.carbonNitrogenRatio, targetCN)) {
    return fail('C/N remains undefined or does not meet the target');
  }
  const moistureGap = difference(targetMoisture * mix.totalWetMass, mix.totalWaterMass);
  if (moistureGap === 0) return confirm(result, targetMoisture, targetCN);
  if (moistureGap < 0) {
    return fail('C/N-corrected mixture is too wet; another dry material or water removal is needed');
  }
  if (targetMoisture === 1) return fail('100% moisture cannot be reached by adding finite water to dry matter');
  return confirm(finish(feed, amendment, amendmentMass, moistureGap / (1 - targetMoisture)),
    targetMoisture, targetCN);
}
