import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCompostAeration, defaultAerationSettings, sakaryaAerobicMaterials } from '../src/compostAeration.ts';
import type { AerobicMaterial } from '../src/compostAeration.ts';
import { sakaryaCompostFeed, sakaryaWoodChips } from '../src/compostMix.ts';
import { solveMoistureTarget } from '../src/compostConditioning.ts';

const close = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Expected ${expected}; received ${actual}`);
const carbon: AerobicMaterial = { name: 'Carbon', wetMass: 12.01, moistureFraction: 0,
  carbonFraction: 1, hydrogenFraction: 0, oxygenFraction: 0, nitrogenFraction: 0,
  oxidationFraction: 1 };
const preset = (feed: number, ash = 0.5, wood = 1) => {
  const recipe = solveMoistureTarget(sakaryaCompostFeed(feed), sakaryaWoodChips(0), 0.55);
  if (!recipe.feasible) throw new Error(recipe.reason);
  return sakaryaAerobicMaterials(feed, recipe.amendmentMass, ash, wood);
};

test('Sakarya 2060 Table 5.4 oxygen and air reference', () => {
  const r = calculateCompostAeration(preset(766.3723861496301));
  close(r.totalWetMass, 873.1575602929281);
  close(r.oxygenDemand, 392.16153896152886);
  close(r.stoichiometricAirVolume, 1406978.6778468061);
  close(r.designAirMass, 3388.004656255109);
  close(r.designAirVolume, 2813957.3556936122);
  close(r.equivalentHourlyAirVolume, 117248.22315390052);
});
test('Sakarya 2031 Table 5.4 oxygen and air reference', () => {
  const r = calculateCompostAeration(preset(477.17700771124566));
  close(r.oxygenDemand, 244.17694724267267);
  close(r.designAirVolume, 1752093.0752256531);
  close(r.equivalentHourlyAirVolume, 73003.87813440221);
});
test('Sakarya upper and lower residual oxidation', () => {
  const low = calculateCompostAeration(sakaryaAerobicMaterials(0.1, 0, 0));
  const high = calculateCompostAeration(sakaryaAerobicMaterials(0.1, 0, 0.5));
  close(low.oxygenDemand * 1000, 25.456324976367863);
  close(high.oxygenDemand * 1000, 36.13746783835017);
  close(low.oxidizedDryMassProxy * 1000, 18.96157635467981);
  close(high.oxidizedDryMassProxy * 1000, 26.46157635467981);
});
test('Wood oxidation upper allowance is additive', () => {
  const hi = calculateCompostAeration(preset(0.1));
  const lo = calculateCompostAeration(preset(0.1, 0.5, 0));
  close((hi.oxygenDemand - lo.oxygenDemand) * 1000, 15.033678989082805);
});
test('Complete carbon oxidation conserves reaction mass', () => {
  const r = calculateCompostAeration([carbon]);
  close(r.oxygenDemand, 32);
  close(r.carbonDioxide, 44.01);
  close(r.reactionMassBalanceError, 0);
});
test('Methane CH4 atom balance', () => {
  const r = calculateCompostAeration([{ ...carbon, name: 'CH4 equivalent', wetMass: 16.042,
    carbonFraction: 12.01 / 16.042, hydrogenFraction: 4.032 / 16.042 }]);
  close(r.oxygenDemand, 64);
  close(r.carbonDioxide, 44.01);
  close(r.netReactionWater, 36.032);
  close(r.reactionMassBalanceError, 0);
});
test('Ammonia endpoint retains three hydrogen atoms per nitrogen', () => {
  const mass = 12.01 + 5 * 1.008 + 14.01;
  const r = calculateCompostAeration([{ ...carbon, wetMass: mass, carbonFraction: 12.01 / mass,
    hydrogenFraction: 5 * 1.008 / mass, nitrogenFraction: 14.01 / mass }]);
  close(r.oxygenDemand, 48);
  close(r.ammonia, 17.034);
  close(r.netReactionWater, 18.016);
  close(r.reactionMassBalanceError, 0);
});
test('Substrate oxygen reduces external oxygen demand', () => {
  const mass = 12.01 + 4 * 1.008 + 16;
  const r = calculateCompostAeration([{ ...carbon, wetMass: mass, carbonFraction: 12.01 / mass,
    hydrogenFraction: 4.032 / mass, oxygenFraction: 16 / mass }]);
  close(r.oxygenDemand, 48);
});
test('Fractional oxidation scales oxygen and products', () => {
  const r = calculateCompostAeration([{ ...carbon, oxidationFraction: 0.25 }]);
  close(r.oxygenDemand, 8);
  close(r.carbonDioxide, 44.01 / 4);
});
test('Zero oxidation and zero mass yield no oxygen demand', () => {
  for (const m of [{ ...carbon, oxidationFraction: 0 }, { ...carbon, wetMass: 0 }]) {
    const r = calculateCompostAeration([m]);
    close(r.oxygenDemand, 0);
    close(r.designAirVolume, 0);
  }
});
test('Pure added water does not change oxygen demand', () => {
  const r = calculateCompostAeration([carbon, { ...carbon, name: 'Water', wetMass: 100,
    moistureFraction: 1, carbonFraction: 0, oxidationFraction: 0 }]);
  close(r.oxygenDemand, 32);
  close(r.totalWetMass, 112.01);
});
test('Air factor, density, oxygen fraction and delivery hours', () => {
  const r = calculateCompostAeration([carbon], { oxygenMassFraction: 0.25,
    airDensity: 2, airFactor: 1.5, deliveryHours: 12 });
  close(r.stoichiometricAirMass, 128);
  close(r.stoichiometricAirVolume, 64000);
  close(r.designAirVolume, 96000);
  close(r.equivalentHourlyAirVolume, 8000);
});
test('Scaling all feed masses scales the daily oxygen and air demand', () => {
  const r = calculateCompostAeration(preset(100));
  const r2 = calculateCompostAeration(preset(200));
  close(r2.oxygenDemand, r.oxygenDemand * 2);
  close(r2.designAirVolume, r.designAirVolume * 2);
});
test('CHON reaction balance and uncharacterized dry matter', () => {
  const r = calculateCompostAeration(preset(766.3723861496301));
  close(r.reactionMassBalanceError, 0);
  assert.ok(r.oxidizedCHONMass <= r.oxidizedDryMassProxy);
});
test('Negative net reaction water is explicitly signed', () => {
  const r = calculateCompostAeration([{ ...carbon, wetMass: 100, carbonFraction: 0.8, nitrogenFraction: 0.2 }]);
  assert.ok(r.netReactionWater < 0);
  close(r.reactionMassBalanceError, 0);
});
test('Negative oxygen demand is rejected instead of silently clamped', () => {
  assert.throws(() => calculateCompostAeration([{ ...carbon, carbonFraction: 0, oxygenFraction: 1 }]), RangeError);
});
test('Invalid materials and fractions are rejected', () => {
  for (const patch of [{ wetMass: -1 }, { wetMass: Infinity }, { moistureFraction: 1.1 },
    { hydrogenFraction: NaN }, { oxygenFraction: -0.1 }, { oxidationFraction: 1.1 },
    { hydrogenFraction: 0.1 }, { nitrogenFraction: 0.1 }]) {
    assert.throws(() => calculateCompostAeration([{ ...carbon, ...patch }]), RangeError);
  }
  assert.throws(() => calculateCompostAeration([]), RangeError);
  assert.throws(() => calculateCompostAeration([carbon, { ...carbon, name: ' carbon ' }]), RangeError);
  assert.throws(() => sakaryaAerobicMaterials(100, 10, -1), RangeError);
});
test('Invalid air parameters are rejected', () => {
  for (const patch of [{ oxygenMassFraction: 0 }, { oxygenMassFraction: 1.1 },
    { airDensity: 0 }, { airDensity: Infinity }, { airFactor: 0.9 },
    { deliveryHours: 0 }, { deliveryHours: 25 }, { deliveryHours: NaN }]) {
    assert.throws(() => calculateCompostAeration([carbon], { ...defaultAerationSettings, ...patch }), RangeError);
  }
});
test('Numerical overflow is rejected', () => {
  assert.throws(() => calculateCompostAeration([{ ...carbon, wetMass: Number.MAX_VALUE }]), RangeError);
});
