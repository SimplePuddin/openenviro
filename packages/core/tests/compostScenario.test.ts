import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCompostRecipe, scaleCompostFeed } from '../src/compostScenario.ts';
import { calculateCompostAeration, sakaryaAerobicMaterials } from '../src/compostAeration.ts';
import { calculateCompostFacility, sakaryaFacilityDefaults } from '../src/compostFacility.ts';
const [food, paper, ash, amendment] = sakaryaAerobicMaterials(70, 0);
const shares = [food, paper, ash].map(({ wetMass, ...material }) => ({ share: wetMass / 70, material }));
const feed = scaleCompostFeed(766.3723861496301, shares);
const choice = { mode: 'moisture', targetMoisture: .55 } as const;
function near(a: number, b: number, tol = 1e-8) { assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`); }
function ok(r: ReturnType<typeof calculateCompostRecipe>) { if (!r.feasible) throw new Error(r.reason); return r; }

test('Feed shares preserve total mass and custom material properties', () => {
  const f = scaleCompostFeed(1000, shares);
  near(f.reduce((s, m) => s + m.wetMass, 0), 1000);
  assert.equal(f[0].carbonFraction, food.carbonFraction);
  assert.equal(f[0].oxidationFraction, food.oxidationFraction);
});
test('Invalid shares and masses are rejected', () => {
  assert.throws(() => scaleCompostFeed(1, [{ ...shares[0], share: .8 }]), RangeError);
  assert.throws(() => scaleCompostFeed(-1, shares), RangeError);
  assert.throws(() => scaleCompostFeed(1, []), RangeError);
  assert.throws(() => scaleCompostFeed(1, [{ ...shares[0], share: NaN }]), RangeError);
});
test('Sakarya 2060 complete recipe to air to facility', () => {
  const r = ok(calculateCompostRecipe(feed, amendment, choice));
  near(r.mix.totalWetMass, 873.1575602929282);
  near(r.mix.moistureFraction!, .55);
  near(r.amendmentMass, 106.7851741432981);
  const air = calculateCompostAeration(r.materials);
  near(air.totalWetMass, r.mix.totalWetMass);
  near(air.oxygenDemand, 392.161538941528, 1e-5);
  const f = calculateCompostFacility({ ...sakaryaFacilityDefaults, conditionedWetMass: r.mix.totalWetMass,
    initialMoistureFraction: r.mix.moistureFraction! });
  assert.equal(f.totalWindrows, 255);
  near(f.totalAreaHa, 15.41475);
  near(f.product.grossWetProduct, 392.9209021318176);
});
test('Joint target water is carried through aeration without extra oxygen demand', () => {
  const a = ok(calculateCompostRecipe(feed, amendment, { mode: 'joint', targetMoisture: .55, targetCN: 30 }));
  const b = ok(calculateCompostRecipe(feed, amendment, { mode: 'cn', targetCN: 30 }));
  assert.ok(a.waterMass > 0);
  near(a.mix.carbonNitrogenRatio!, 30);
  near(a.mix.moistureFraction!, .55);
  near(calculateCompostAeration(a.materials).oxygenDemand, calculateCompostAeration(b.materials).oxygenDemand);
  near(calculateCompostAeration(a.materials).totalWetMass, a.mix.totalWetMass);
});
test('Manual recipe preserves explicit additions', () => {
  const r = ok(calculateCompostRecipe(feed, amendment, { mode: 'manual', amendmentMass: 25, waterMass: 10 }));
  near(r.mix.totalWetMass, 766.3723861496301 + 35);
  near(r.waterMass, 10);
  assert.equal(r.materials.at(-1)?.oxidationFraction, 0);
});
test('Infeasible conditioning does not expose downstream materials', () => {
  const r = calculateCompostRecipe(feed, amendment, { mode: 'moisture', targetMoisture: .1 });
  assert.equal(r.feasible, false);
  assert.equal('materials' in r, false);
});
test('Zero feed in automatic mode has zero additions and undefined targets', () => {
  const r = ok(calculateCompostRecipe(scaleCompostFeed(0, shares), amendment, choice));
  assert.equal(r.noIncomingFeed, true);
  assert.equal(r.mix.moistureFraction, null);
  assert.equal(r.mix.totalWetMass, 0);
  assert.equal(r.amendmentMass, 0);
  assert.equal(calculateCompostAeration(r.materials).oxygenDemand, 0);
  assert.equal(calculateCompostFacility({ ...sakaryaFacilityDefaults, conditionedWetMass: 0, initialMoistureFraction: 0 }).totalWindrows, 0);
});
test('Manual invalid additions and duplicate names are rejected', () => {
  assert.throws(() => calculateCompostRecipe(feed, amendment, { mode: 'manual', amendmentMass: -1, waterMass: 0 }), RangeError);
  assert.throws(() => calculateCompostRecipe(feed, { ...amendment, name: 'Food' }, choice), RangeError);
});
test('Water name collision is avoided', () => {
  const r = ok(calculateCompostRecipe(feed, { ...amendment, name: 'Added water' }, { mode: 'manual', amendmentMass: 0, waterMass: 1 }));
  assert.equal(r.materials.at(-1)?.name, 'Added water 2');
});
test('Oxidation changes aeration without changing the recipe', () => {
  const a = ok(calculateCompostRecipe(feed, amendment, choice));
  const b = ok(calculateCompostRecipe(feed, { ...amendment, oxidationFraction: 0 }, choice));
  near(a.mix.totalWetMass, b.mix.totalWetMass);
  assert.ok(calculateCompostAeration(a.materials).oxygenDemand > calculateCompostAeration(b.materials).oxygenDemand);
});
