import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateWindrowGeometry, calculateWindrowCapacity, sakaryaWindrowGeometry } from '../src/windrowGeometry.ts';

const geometry = sakaryaWindrowGeometry;
const base = { geometry, bulkDensity: 0.55, requiredVolume: 47626.77601597789 };
function close(a: number, b: number, tolerance = 1e-8) {
  assert.ok(Math.abs(a - b) <= tolerance, `Expected ${b}, received ${a}`);
}

test('Sakarya trapezoid reference geometry', () => {
  const r = calculateWindrowGeometry(geometry);
  assert.equal(r.shape, 'trapezoidal');
  close(r.crossSectionArea, 6);
  close(r.volume, 300);
  close(r.pitch, 7.5);
  close(r.moduleLength, 62);
  close(r.moduleArea, 465);
  close(r.footprintArea, 225);
  close(r.footprintFraction, 225 / 465);
});
test('Sakarya active pad reference inventory', () => {
  const r = calculateWindrowCapacity(base);
  assert.equal(r.count, 159);
  close(r.massPerWindrow, 165);
  close(r.providedVolume, 47700);
  close(r.providedMass, 26235);
  close(r.padArea, 73935);
  close(r.padAreaHa, 7.3935);
  close(r.spareVolume, 47700 - base.requiredVolume);
  assert.ok(r.utilization !== null && r.utilization <= 1);
});
test('Sakarya curing pad reference inventory', () => {
  const r = calculateWindrowCapacity({ ...base, requiredVolume: 28576.065609586734 });
  assert.equal(r.count, 96);
  close(r.padArea, 44640);
  close(r.padAreaHa, 4.464);
  close(r.providedVolume, 28800);
});
test('Triangular cross section', () => {
  const r = calculateWindrowGeometry({ ...geometry, topWidth: 0 });
  assert.equal(r.shape, 'triangular');
  close(r.crossSectionArea, 4.5);
  close(r.volume, 225);
});
test('Rectangular cross section', () => {
  const r = calculateWindrowGeometry({ ...geometry, topWidth: geometry.baseWidth });
  assert.equal(r.shape, 'rectangular');
  close(r.crossSectionArea, 9);
  close(r.volume, 450);
  close(r.sideAngleDegrees, 90);
});
test('Side slope angle measured from horizontal', () => {
  close(calculateWindrowGeometry(geometry).sideAngleDegrees, Math.atan2(2, 1.5) * 180 / Math.PI);
});
test('Clearances affect pad area but not pile volume', () => {
  const r = calculateWindrowGeometry({ ...geometry, aisleWidth: 0, endClearance: 0 });
  close(r.volume, 300);
  close(r.moduleArea, 225);
  close(r.footprintFraction, 1);
});
test('Length doubles volume and retains two end clearances', () => {
  const r = calculateWindrowGeometry({ ...geometry, length: 100 });
  close(r.volume, 600);
  close(r.moduleLength, 112);
  close(r.moduleArea, 840);
});
test('Exact volume boundary uses whole windrows', () => {
  const r = calculateWindrowCapacity({ ...base, requiredVolume: 600 });
  assert.equal(r.count, 2);
  close(r.spareVolume, 0);
  assert.equal(r.utilization, 1);
});
test('Any meaningful extra volume requires another windrow', () => {
  const r = calculateWindrowCapacity({ ...base, requiredVolume: 600.000001 });
  assert.equal(r.count, 3);
  assert.ok(r.providedVolume >= r.requiredVolume);
});
test('Machine-scale decimal noise does not add an unnecessary pile', () => {
  const r = calculateWindrowCapacity({ geometry: { baseWidth: 1, topWidth: 1, height: 1,
    length: 0.1, aisleWidth: 0, endClearance: 0 }, bulkDensity: 1, requiredVolume: 0.1 + 0.2 });
  assert.equal(r.count, 3);
  close(r.spareVolume, 0);
});
test('Positive fractional demand reserves at least one windrow', () => {
  assert.equal(calculateWindrowCapacity({ ...base, requiredVolume: 0.001 }).count, 1);
});
test('Zero demand reserves no area or mass', () => {
  const r = calculateWindrowCapacity({ ...base, requiredVolume: 0 });
  assert.equal(r.count, 0);
  assert.equal(r.padArea, 0);
  assert.equal(r.providedMass, 0);
  assert.equal(r.utilization, null);
});
test('Density changes mass capacity but not required volume or area', () => {
  const r = calculateWindrowCapacity({ ...base, bulkDensity: 0.8 });
  close(r.massPerWindrow, 240);
  assert.equal(r.count, 159);
  close(r.padArea, 73935);
});
test('Invalid geometry and clearances rejected', () => {
  for (const patch of [{ baseWidth: 0 }, { height: -1 }, { length: 0 }, { topWidth: -1 },
    { topWidth: 5 }, { aisleWidth: -1 }, { endClearance: -1 }, { length: NaN }, { height: Infinity }]) {
    assert.throws(() => calculateWindrowGeometry({ ...geometry, ...patch }), RangeError);
  }
});
test('Invalid volume and density rejected', () => {
  for (const patch of [{ requiredVolume: -1 }, { requiredVolume: NaN }, { requiredVolume: Infinity },
    { bulkDensity: 0 }, { bulkDensity: -1 }, { bulkDensity: Infinity }]) {
    assert.throws(() => calculateWindrowCapacity({ ...base, ...patch }), RangeError);
  }
});
test('Overflow and underflow geometry rejected', () => {
  assert.throws(() => calculateWindrowGeometry({ ...geometry, length: Number.MAX_VALUE }), RangeError);
  assert.throws(() => calculateWindrowGeometry({ ...geometry, baseWidth: 1e-200, topWidth: 0, height: 1e-200 }), RangeError);
});
test('Unsafe counts and overflowing mass rejected', () => {
  assert.throws(() => calculateWindrowCapacity({ ...base, requiredVolume: Number.MAX_VALUE }), RangeError);
  assert.throws(() => calculateWindrowCapacity({ ...base, bulkDensity: Number.MAX_VALUE }), RangeError);
});
