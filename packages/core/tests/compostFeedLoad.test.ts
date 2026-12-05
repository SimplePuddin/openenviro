import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveCompostFeedLoad } from '../src/compostFeedLoad.ts';
import { allocateWaste } from '../src/wasteAllocation.ts';
import { calculateCompostRecipe, scaleCompostFeed } from '../src/compostScenario.ts';
import { calculateCompostAeration, sakaryaAerobicMaterials } from '../src/compostAeration.ts';
import { calculateCompostFacility, sakaryaFacilityDefaults } from '../src/compostFacility.ts';

const [food, paper, ash, amendment] = sakaryaAerobicMaterials(70, 0);
const shares = [food, paper, ash].map(({ wetMass, ...material }) => ({ share: wetMass / 70, material }));
function near(a: number, b: number, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
}
function design(mass: number) {
  const recipe = calculateCompostRecipe(scaleCompostFeed(mass, shares), amendment, { mode: 'moisture', targetMoisture: .55 });
  if (!recipe.feasible) throw new Error(recipe.reason);
  const air = calculateCompostAeration(recipe.materials);
  const facility = calculateCompostFacility({ ...sakaryaFacilityDefaults, conditionedWetMass: recipe.mix.totalWetMass, initialMoistureFraction: recipe.mix.moistureFraction ?? 0 });
  return { recipe, air, facility };
}

test('Manual compost feed ignores Waste Lab allocation', () => {
  assert.equal(resolveCompostFeedLoad('manual', '123.5', null), 123.5);
  assert.equal(resolveCompostFeedLoad('manual', '123.5', allocateWaste(1000, .3, .5)), 123.5);
});
test('Linked compost feed uses only compost allocation', () => {
  const allocation = allocateWaste(1000, .3, .5);
  assert.equal(resolveCompostFeedLoad('allocated', '', allocation), 350);
  assert.equal(allocation.compost + allocation.landfill, allocation.residual);
});
test('Recycling changes linked feed without counting landfill mass', () => {
  assert.equal(resolveCompostFeedLoad('allocated', '', allocateWaste(1000, .5, .5)), 250);
});
test('Composting fraction changes linked feed independently', () => {
  assert.equal(resolveCompostFeedLoad('allocated', '', allocateWaste(1000, .3, .25)), 175);
  assert.equal(resolveCompostFeedLoad('allocated', '', allocateWaste(1000, .3, 1)), 700);
});
test('Invalid linked input never falls back to manual feed', () => {
  assert.throws(() => resolveCompostFeedLoad('allocated', '123', null), RangeError);
  for (const compost of [-1, Infinity, NaN]) assert.throws(() => resolveCompostFeedLoad('allocated', '123', { compost }), RangeError);
});
test('Invalid manual compost loads are rejected', () => {
  for (const value of ['', ' ', '-1', 'Infinity', 'NaN']) assert.throws(() => resolveCompostFeedLoad('manual', value, null), RangeError);
});
test('Zero allocated feed gives zero automatic additions, air and site area', () => {
  for (const allocation of [allocateWaste(0, .3, .5), allocateWaste(1000, 1, .5), allocateWaste(1000, .3, 0)]) {
    const d = design(resolveCompostFeedLoad('allocated', '', allocation));
    assert.equal(d.recipe.mix.totalWetMass, 0);
    assert.equal(d.recipe.amendmentMass, 0);
    assert.equal(d.air.oxygenDemand, 0);
    assert.equal(d.facility.totalAreaHa, 0);
    assert.equal(d.facility.totalWindrows, 0);
  }
});
test('Sakarya 2060 linked allocation reproduces the reference design', () => {
  const allocation = allocateWaste(1990578 * 1.1 / 1000, .3, .5);
  const d = design(resolveCompostFeedLoad('allocated', '', allocation));
  near(d.recipe.initial.totalWetMass, 766.37253);
  near(d.recipe.mix.moistureFraction!, .55);
  assert.equal(d.facility.totalWindrows, 255);
  near(d.facility.totalAreaHa, 15.41475);
});
test('Linked feed updates recipe, air and facility with the same mass', () => {
  const a = design(resolveCompostFeedLoad('allocated', '', allocateWaste(1000, .3, .5)));
  const b = design(resolveCompostFeedLoad('allocated', '', allocateWaste(2000, .3, .5)));
  near(b.recipe.amendmentMass, 2 * a.recipe.amendmentMass);
  near(b.air.oxygenDemand, 2 * a.air.oxygenDemand);
  near(b.recipe.mix.totalWetMass, 2 * a.recipe.mix.totalWetMass);
  assert.ok(b.facility.totalAreaHa > a.facility.totalAreaHa);
});
test('Linked mass preserves the explicitly selected wet-basis composition', () => {
  const mass = resolveCompostFeedLoad('allocated', '', allocateWaste(1000, .3, .5));
  const materials = scaleCompostFeed(mass, shares);
  near(materials[0].wetMass / mass, shares[0].share);
  assert.equal(materials[0].moistureFraction, food.moistureFraction);
});
