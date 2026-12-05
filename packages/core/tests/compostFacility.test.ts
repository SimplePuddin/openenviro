import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCompostFacility, calculateCompostYield, sakaryaFacilityDefaults } from '../src/compostFacility.ts';
import { sakaryaCompostFeed, sakaryaWoodChips } from '../src/compostMix.ts';
import { solveMoistureTarget } from '../src/compostConditioning.ts';

function conditioned(feed: number) {
  const r = solveMoistureTarget(sakaryaCompostFeed(feed), sakaryaWoodChips(0), .55);
  if (!r.feasible) throw new Error(r.reason);
  return r.mix.totalWetMass;
}
const base = { ...sakaryaFacilityDefaults, conditionedWetMass: conditioned(766.3723861496301) };
function near(a: number, b: number, tol = 1e-8) {
  assert.ok(Math.abs(a - b) <= tol, `Expected ${b}, got ${a}`);
}

test('Sakarya 2060 Table 5.5 site sizing', () => {
  const r = calculateCompostFacility(base);
  near(r.active.requiredVolume, 47626.77601597789);
  near(r.curing.requiredVolume, 28576.065609586734);
  assert.equal(r.active.count, 159);
  assert.equal(r.curing.count, 96);
  assert.equal(r.totalWindrows, 255);
  near(r.active.padArea, 73935);
  near(r.curing.padArea, 44640);
  near(r.supportArea, 35572.5);
  near(r.totalArea, 154147.5);
  near(r.totalAreaHa, 15.41475);
});
test('Sakarya 2060 Table 5.6 product balance', () => {
  const r = calculateCompostFacility(base).product;
  near(r.initialDrySolids, 392.9209021318176);
  near(r.initialWater, 480.2366581611105);
  near(r.remainingDrySolids, 235.75254127909056);
  near(r.productWater, 157.16836085272704);
  near(r.grossWetProduct, 392.9209021318176);
  near(r.apparentDrySolidsLoss, 157.16836085272704);
  near(r.netWaterRemoval, 323.06829730838346);
  near(r.massBalanceError, 0);
  near(r.grossProductYield!, .45);
});
test('Sakarya 2031 stage can use fewer windrows', () => {
  const r = calculateCompostFacility({ ...base, conditionedWetMass: conditioned(477.17700771124566) });
  assert.equal(r.active.count, 99);
  assert.equal(r.curing.count, 60);
  near(r.totalAreaHa, 9.61155);
});
test('Curing time is independent of active time', () => {
  const r = calculateCompostFacility({ ...base, activeDays: 60 });
  near(r.active.requiredVolume, 2 * calculateCompostFacility(base).active.requiredVolume);
  near(r.curing.requiredVolume, calculateCompostFacility(base).curing.requiredVolume);
});
test('Curing duration can be changed independently', () => {
  const r = calculateCompostFacility({ ...base, curingDays: 15 });
  near(r.curing.requiredVolume, calculateCompostFacility(base).curing.requiredVolume / 2);
  assert.equal(r.curing.count, 48);
  assert.equal(r.active.count, 159);
});
test('Volume reduction is not dry-solids loss', () => {
  const r = calculateCompostFacility({ ...base, volumeReductionFraction: .8 });
  near(r.product.grossWetProduct, calculateCompostFacility(base).product.grossWetProduct);
  assert.equal(r.curing.count, 32);
});
test('Solids loss does not change the independent pad sizing assumption', () => {
  const r = calculateCompostFacility({ ...base, drySolidsLossFraction: .2 });
  near(r.totalArea, 154147.5);
  near(r.product.grossWetProduct, base.conditionedWetMass * .45 * .8 / .6);
});
test('Support percentage is added to combined pads, not total area', () => {
  const r = calculateCompostFacility({ ...base, supportAreaFraction: .5 });
  near(r.totalArea, r.processingArea * 1.5);
  near(r.supportArea / r.totalArea, 1 / 3);
  near(calculateCompostFacility({ ...base, supportAreaFraction: 0 }).totalArea, r.processingArea);
});
test('Higher density reduces volume but not product mass', () => {
  const r = calculateCompostFacility({ ...base, bulkDensity: 1.1 });
  near(r.active.requiredVolume, calculateCompostFacility(base).active.requiredVolume / 2);
  near(r.product.grossWetProduct, calculateCompostFacility(base).product.grossWetProduct);
});
test('Separate curing geometry is supported', () => {
  const r = calculateCompostFacility({ ...base, curingGeometry: { ...base.geometry, length: 100 } });
  assert.equal(r.active.count, 159);
  assert.equal(r.curing.count, 48);
  near(r.curing.padArea, 48 * 840);
});
test('Zero feed reserves zero area and has undefined product yield', () => {
  const r = calculateCompostFacility({ ...base, conditionedWetMass: 0 });
  assert.equal(r.totalWindrows, 0);
  near(r.totalArea, 0);
  near(r.product.grossWetProduct, 0);
  assert.equal(r.product.grossProductYield, null);
  assert.equal(r.active.utilization, null);
});
test('Zero curing days reserves no curing pad', () => {
  assert.equal(calculateCompostFacility({ ...base, curingDays: 0 }).curing.count, 0);
});
test('Zero or complete volume reduction is handled explicitly', () => {
  assert.equal(calculateCompostFacility({ ...base, volumeReductionFraction: 0 }).curing.count, 159);
  assert.equal(calculateCompostFacility({ ...base, volumeReductionFraction: 1 }).curing.count, 0);
});
test('Small positive feed still reserves complete piles', () => {
  const r = calculateCompostFacility({ ...base, conditionedWetMass: .0001 });
  assert.equal(r.totalWindrows, 2);
  assert.ok(r.active.providedVolume >= r.active.requiredVolume);
  assert.ok(r.curing.providedVolume >= r.curing.requiredVolume);
});
test('Product wetter than initial water inventory requires net water addition', () => {
  const r = calculateCompostYield({ conditionedWetMass: 100, initialMoistureFraction: .2,
    drySolidsLossFraction: 0, productMoistureFraction: .5 });
  near(r.grossWetProduct, 160);
  near(r.netWaterRemoval, -60);
  near(r.netWaterAddition, 60);
  near(r.apparentWaterRemoval, 0);
  near(r.totalInput, 160);
  near(r.massBalanceError, 0);
});
test('No solids remaining implies no defined product moisture', () => {
  for (const patch of [{ drySolidsLossFraction: 1 }, { initialMoistureFraction: 1 }]) {
    const r = calculateCompostYield({ ...base, ...patch });
    near(r.grossWetProduct, 0);
    assert.equal(r.achievedProductMoisture, null);
    near(r.massBalanceError, 0);
  }
});
test('Zero losses and equal moisture preserve initial mass', () => {
  const r = calculateCompostYield({ ...base, drySolidsLossFraction: 0, productMoistureFraction: .55 });
  near(r.grossWetProduct, base.conditionedWetMass);
  near(r.netWaterRemoval, 0);
  near(r.grossProductYield!, 1);
});
test('Apparent mass is conserved across moisture and solids assumptions', () => {
  for (const initialMoistureFraction of [0, .2, .55, 1]) {
    for (const drySolidsLossFraction of [0, .4, 1]) {
      for (const productMoistureFraction of [0, .4, .95]) {
        const r = calculateCompostYield({ ...base, initialMoistureFraction, drySolidsLossFraction, productMoistureFraction });
        near(r.massBalanceError, 0);
        assert.ok(r.apparentWaterRemoval >= 0 && r.netWaterAddition >= 0);
      }
    }
  }
});
test('Invalid process inputs and geometry are rejected', () => {
  for (const patch of [{ conditionedWetMass: -1 }, { activeDays: 0 }, { curingDays: -1 },
    { bulkDensity: 0 }, { bulkDensity: Infinity }, { volumeReductionFraction: 1.1 },
    { supportAreaFraction: -1 }, { supportAreaFraction: NaN }, { initialMoistureFraction: -1 },
    { drySolidsLossFraction: 2 }, { productMoistureFraction: 1 },
    { geometry: { ...base.geometry, topWidth: 9 } },
    { curingGeometry: { ...base.geometry, length: 0 } }]) {
    assert.throws(() => calculateCompostFacility({ ...base, ...patch }), RangeError);
  }
});
test('Overflow and unsafe inventory counts are rejected', () => {
  assert.throws(() => calculateCompostFacility({ ...base, conditionedWetMass: Number.MAX_VALUE }), RangeError);
  assert.throws(() => calculateCompostFacility({ ...base, activeDays: 1e18 }), RangeError);
  assert.throws(() => calculateCompostFacility({ ...base, supportAreaFraction: Number.MAX_VALUE }), RangeError);
});
