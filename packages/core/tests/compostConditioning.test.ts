import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sakaryaCompostFeed, sakaryaWoodChips } from '../src/compostMix.ts';
import type { CompostMaterial } from '../src/compostMix.ts';
import { solveMoistureTarget, solveCNTarget, solveWaterTarget,
  solveJointTargets } from '../src/compostConditioning.ts';
import type { ConditioningResult } from '../src/compostConditioning.ts';

const mass = 766.3723861496301;
const feed = sakaryaCompostFeed(mass);
const { wetMass: _, ...wood } = sakaryaWoodChips(0);
const simple: CompostMaterial[] = [{ name: 'Feed', wetMass: 100,
  moistureFraction: .4, carbonFraction: .4, nitrogenFraction: .02 }];
const additive = { name: 'Amendment', moistureFraction: .2,
  carbonFraction: .5, nitrogenFraction: .01 };
function ok(r: ConditioningResult) {
  if (!r.feasible) throw new Error(r.reason);
  assert.equal(r.feasible, true);
  return r;
}
function near(a: number | null, b: number, tol = 1e-8) {
  assert.ok(a !== null && Math.abs(a-b) <= tol, `Expected ${b}; got ${a}`);
}

test('Sakarya moisture conditioning reproduces report', () => {
  const r = ok(solveMoistureTarget(feed, wood, .55));
  near(r.amendmentMass, 106.78517414329801);
  near(r.mix.totalWetMass, 873.1575602929281);
  near(r.mix.moistureFraction, .55);
  near(r.mix.carbonNitrogenRatio, 28.969837701232407);
  near(r.mix.massBalanceError, 0);
});
test('Moisture target already met requires no addition', () => {
  const r = ok(solveMoistureTarget(simple, additive, .4));
  near(r.amendmentMass, 0);
});
test('Moisture adjustment works in both directions', () => {
  near(ok(solveMoistureTarget(simple, additive, .3)).amendmentMass, 100);
  const wetter = { ...additive, moistureFraction: .8 };
  near(ok(solveMoistureTarget(simple, wetter, .6)).amendmentMass, 100);
});
test('Unreachable moisture targets return infeasible', () => {
  for (const target of [.1, .2, .5, 1]) {
    assert.equal(solveMoistureTarget(simple, additive, target).feasible, false);
  }
});
test('Pure water raises moisture without changing C/N', () => {
  const r = ok(solveWaterTarget(simple, .55));
  near(r.waterMass, 100/3);
  near(r.amendmentMass, 0);
  near(r.mix.moistureFraction, .55);
  near(r.mix.carbonNitrogenRatio, 20);
});
test('Water cannot lower moisture or reach saturation of dry matter', () => {
  assert.equal(solveWaterTarget(simple, .3).feasible, false);
  assert.equal(solveWaterTarget(simple, 1).feasible, false);
});
test('C/N target determines amendment mass by elemental mass balance', () => {
  const r = ok(solveCNTarget(simple, additive, 30));
  near(r.amendmentMass, 75);
  near(r.mix.carbonNitrogenRatio, 30);
  near(r.mix.totalCarbonMass, 54);
  near(r.mix.totalNitrogenMass, 1.8);
});
test('C/N can be reduced with a nitrogen-rich amendment', () => {
  const r = ok(solveCNTarget(simple, { ...additive,
    moistureFraction: 0, carbonFraction: .1, nitrogenFraction: .02 }, 10));
  near(r.amendmentMass, 120);
  near(r.mix.carbonNitrogenRatio, 10);
});
test('Already satisfied C/N requires no amendment', () => {
  near(ok(solveCNTarget(simple, additive, 20)).amendmentMass, 0);
});
test('C/N cannot move away from the amendment or reach its limit', () => {
  for (const target of [10, 50, 60]) {
    assert.equal(solveCNTarget(simple, additive, target).feasible, false);
  }
});
test('Nitrogen-free feed can be corrected by a nitrogen-rich additive', () => {
  const r = ok(solveCNTarget([{ ...simple[0], nitrogenFraction: 0 }],
    { ...additive, carbonFraction: 0, nitrogenFraction: .1 }, 30));
  near(r.mix.carbonNitrogenRatio, 30);
  near(r.amendmentMass, 10);
});
test('Undefined and underdetermined C/N is not reported as success', () => {
  const blank = [{ ...simple[0], carbonFraction: 0, nitrogenFraction: 0 }];
  assert.equal(solveCNTarget(blank, additive, 50).feasible, false);
  assert.equal(solveCNTarget(blank, { ...additive, nitrogenFraction: 0 }, 20).feasible, false);
});
test('Joint targets use the C/N amendment then pure water', () => {
  const r = ok(solveJointTargets(simple, additive, .55, 30));
  near(r.amendmentMass, 75);
  near(r.waterMass, 91.66666666666667);
  near(r.mix.moistureFraction, .55);
  near(r.mix.carbonNitrogenRatio, 30);
  near(r.mix.massBalanceError, 0);
});
test('Joint targets reject mixtures already too wet after C/N adjustment', () => {
  assert.equal(solveJointTargets(simple, additive, .25, 30).feasible, false);
});
test('Redundant C/N constraint permits minimum drying amendment', () => {
  const same = { ...additive, carbonFraction: .4, nitrogenFraction: .02 };
  const r = ok(solveJointTargets(simple, same, .3, 20));
  near(r.amendmentMass, 100);
  near(r.waterMass, 0);
  near(r.mix.carbonNitrogenRatio, 20);
});
test('Redundant C/N constraint prefers water when feed needs wetting', () => {
  const r = ok(solveJointTargets(simple, { ...additive,
    carbonFraction: .4, nitrogenFraction: .02 }, .55, 20));
  near(r.amendmentMass, 0);
  near(r.waterMass, 100/3);
});
test('Zero feed does not define a conditioning target', () => {
  const zero = [{ ...simple[0], wetMass: 0 }];
  assert.equal(solveMoistureTarget(zero, additive, .55).feasible, false);
  assert.equal(solveCNTarget(zero, additive, 30).feasible, false);
  assert.equal(solveJointTargets(zero, additive, .55, 30).feasible, false);
});
test('Invalid targets and amendment properties are rejected', () => {
  for (const v of [-.1, 1.1, NaN, Infinity]) {
    assert.throws(() => solveMoistureTarget(simple, additive, v), RangeError);
  }
  for (const v of [-1, NaN, Infinity]) {
    assert.throws(() => solveCNTarget(simple, additive, v), RangeError);
  }
  assert.throws(() => solveMoistureTarget(simple, { ...additive, carbonFraction: 1 }, .4), RangeError);
  assert.throws(() => solveCNTarget(simple, { ...additive, name: 'Feed' }, 20), RangeError);
});
test('Water addition does not collide with existing material names', () => {
  const r = ok(solveWaterTarget([{ ...simple[0], name: 'Added water' }], .5));
  assert.equal(r.mix.components[1].name, 'Added water 2');
  near(r.mix.moistureFraction, .5);
});
test('Sakarya joint target 55 percent and C/N 30 is feasible', () => {
  const r = ok(solveJointTargets(feed, wood, .55, 30));
  assert.ok(r.amendmentMass > 106.785);
  assert.ok(r.waterMass > 0);
  near(r.mix.moistureFraction, .55);
  near(r.mix.carbonNitrogenRatio, 30);
});
