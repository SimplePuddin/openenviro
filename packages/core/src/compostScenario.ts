import { calculateCompostMix } from './compostMix.ts';
import { solveMoistureTarget, solveCNTarget, solveJointTargets } from './compostConditioning.ts';
import type { AerobicMaterial } from './compostAeration.ts';

export type MaterialProperties = Omit<AerobicMaterial, 'wetMass'>;
export type FeedShare = { share: number; material: MaterialProperties };
export type RecipeChoice =
  | { mode: 'manual'; amendmentMass: number; waterMass: number }
  | { mode: 'moisture'; targetMoisture: number }
  | { mode: 'cn'; targetCN: number }
  | { mode: 'joint'; targetMoisture: number; targetCN: number };

/** Scale wet-basis composition shares to a daily feed mass. */
export function scaleCompostFeed(total: number, rows: FeedShare[]): AerobicMaterial[] {
  if (!Number.isFinite(total) || total < 0 || rows.length === 0 ||
      rows.some(r => !Number.isFinite(r.share) || r.share < 0 || r.share > 1)) {
    throw new RangeError('Invalid feed mass or wet-basis shares');
  }
  const sum = rows.reduce((s, r) => s + r.share, 0);
  if (Math.abs(sum - 1) > 1e-8) throw new RangeError('Wet-basis feed shares must total 100%');
  return rows.map(r => ({ ...r.material, wetMass: total * (r.share / sum) }));
}

/** Keep exactly the same recipe masses and properties across all lab stages. */
export function calculateCompostRecipe(feed: AerobicMaterial[], amendment: MaterialProperties, choice: RecipeChoice) {
  const initial = calculateCompostMix(feed);
  calculateCompostMix([...feed, { ...amendment, wetMass: 0 }]);
  let amendmentMass = 0;
  let waterMass = 0;
  if (choice.mode === 'manual') {
    ({ amendmentMass, waterMass } = choice);
  } else if (initial.totalWetMass > 0) {
    const solved = choice.mode === 'moisture' ? solveMoistureTarget(feed, amendment, choice.targetMoisture)
      : choice.mode === 'cn' ? solveCNTarget(feed, amendment, choice.targetCN)
      : solveJointTargets(feed, amendment, choice.targetMoisture, choice.targetCN);
    if (!solved.feasible) return { feasible: false as const, reason: solved.reason };
    ({ amendmentMass, waterMass } = solved);
  } else {
    // No feed means no automatically added amendment or water. Targets are
    // not defined; still validate requested target ranges.
    if (choice.mode !== 'cn' && (!Number.isFinite(choice.targetMoisture) || choice.targetMoisture < 0 || choice.targetMoisture > 1)) {
      throw new RangeError('Invalid moisture target');
    }
    if (choice.mode !== 'moisture' && (!Number.isFinite(choice.targetCN) || choice.targetCN < 0)) {
      throw new RangeError('Invalid C/N target');
    }
  }
  if (![amendmentMass, waterMass].every(v => Number.isFinite(v) && v >= 0)) {
    throw new RangeError('Addition masses must be finite and non-negative');
  }
  const materials = [...feed, { ...amendment, wetMass: amendmentMass }];
  if (waterMass > 0) {
    const names = new Set(materials.map(m => m.name.trim().toLowerCase()));
    let name = 'Added water';
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `Added water ${i}`;
    materials.push({ name, wetMass: waterMass, moistureFraction: 1, carbonFraction: 0,
      nitrogenFraction: 0, hydrogenFraction: 0, oxygenFraction: 0, oxidationFraction: 0 });
  }
  const mix = calculateCompostMix(materials);
  return { feasible: true as const, initial, mix, materials, amendmentMass, waterMass,
    noIncomingFeed: initial.totalWetMass === 0 };
}
