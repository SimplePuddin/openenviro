import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBuswell, sakaryaLandfillMaterials, normalMolarVolume } from '../src/buswell.ts';
import type { BuswellMaterial } from '../src/buswell.ts';

function close(actual: number | null, expected: number, tolerance = 1e-9) {
  assert.ok(actual !== null && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Expected ${expected}, received ${actual}`);
}
const referenceMass = 6688167.573973494;
function substrate(a: number, b: number, c: number, d: number): BuswellMaterial {
  const C = a * 12.01, H = b * 1.008, O = c * 16, N = d * 14.01;
  const mass = C + H + O + N;
  return { name: 'Substrate', wetMass: mass / 1000, moistureFraction: 0,
    carbonFraction: C / mass, hydrogenFraction: H / mass, oxygenFraction: O / mass,
    nitrogenFraction: N / mass, biodegradationFraction: 1 };
}
const glucose = substrate(6, 12, 6, 0);
const ref = (f = 0.5, mass = 1) => calculateBuswell(sakaryaLandfillMaterials(mass, f));

test('Sakarya lower theoretical gas potential (Table 6.5)', () => {
  const r = ref(0);
  close(r.methanePotential, 89.15, 0.00006);
  close(r.carbonDioxidePotential, 78.56, 0.00006);
  close(r.totalGasPotential, 167.71, 0.00006);
});
test('Sakarya upper theoretical gas potential (Table 6.5)', () => {
  const r = ref();
  close(r.methanePotential, 126.56, 0.00004);
  close(r.carbonDioxidePotential, 111.13, 0.00004);
  close(r.totalGasPotential, 237.69, 0.00004);
});
test('Sakarya cumulative theoretical volumes, not 30-year generation', () => {
  const low = ref(0, referenceMass), high = ref(0.5, referenceMass);
  close(low.methaneVolume / 1e6, 596.27, 0.00001);
  close(low.carbonDioxideVolume / 1e6, 525.40, 0.00001);
  close(high.methaneVolume / 1e6, 846.46, 0.00001);
  close(high.carbonDioxideVolume / 1e6, 743.28, 0.00001);
});
test('Sakarya CHON atomic amounts per 100 kg reproduce report', () => {
  const r = ref(0.5, 0.1);
  close(r.carbonKmol, 1.06047, 0.000005);
  close(r.hydrogenKmol, 1.64017, 0.000005);
  close(r.oxygenKmol, 0.61991, 0.000005);
  close(r.nitrogenKmol, 0.04169, 0.000005);
});
test('Glucose gives three kmol of each gas per kmol substrate', () => {
  const r = calculateBuswell([glucose]);
  close(r.methaneKmol, 3); close(r.carbonDioxideKmol, 3);
  close(r.netWaterDemand, 0); close(r.methaneVolume, 3 * normalMolarVolume);
});
test('Cellulose repeat unit consumes one kmol water and produces equal gases', () => {
  const r = calculateBuswell([substrate(6, 10, 5, 0)]);
  close(r.methaneKmol, 3); close(r.carbonDioxideKmol, 3);
  close(r.netWaterDemand, 0.018016);
});
test('Nitrogen-containing alanine balances ammonia, methane and carbon dioxide', () => {
  const r = calculateBuswell([substrate(3, 7, 2, 1)]);
  close(r.methaneKmol, 1.5); close(r.carbonDioxideKmol, 1.5);
  close(r.ammoniaKmol, 1); close(r.ammoniaMass, 0.017034);
  close(r.netWaterDemand, 0.018016);
});
test('Hydrogen-rich methane endpoint has zero carbon dioxide', () => {
  const r = calculateBuswell([substrate(1, 4, 0, 0)]);
  close(r.methaneKmol, 1); close(r.carbonDioxideKmol, 0); close(r.methaneFraction, 1);
});
test('Fully oxidized carbon endpoint gives no methane and only CO2', () => {
  const r = calculateBuswell([substrate(1, 0, 2, 0)]);
  close(r.methaneKmol, 0); close(r.carbonDioxideKmol, 1); close(r.methaneFraction, 0);
});
test('Intermediate ash fractions interpolate linearly', () => {
  const low = ref(0), mid = ref(0.25), high = ref();
  close(mid.methaneVolume, (low.methaneVolume + high.methaneVolume) / 2);
  close(mid.carbonDioxideVolume, (low.carbonDioxideVolume + high.carbonDioxideVolume) / 2);
});
test('Scaling mass scales volumes but preserves specific potential', () => {
  const one = ref(), many = ref(0.5, 12345);
  close(many.methaneVolume, one.methaneVolume * 12345);
  close(many.totalGasPotential, one.totalGasPotential);
});
test('Component sums conserve carbon atoms and theoretical gas volumes', () => {
  const r = ref();
  close(r.methaneKmol + r.carbonDioxideKmol, r.carbonKmol);
  close(r.totalGasVolume, r.components.reduce((s, m) => s + m.totalGasVolume, 0));
  for (const m of r.components) close(m.methaneKmol + m.carbonDioxideKmol, m.carbonKmol);
});
test('CHON and signed reaction water conserve mass for each material', () => {
  const r = ref(0.5, 500);
  close(r.reactionMassBalanceError, 0, 1e-8);
  for (const m of r.components) close(m.reactionMassBalanceError, 0, 1e-8);
  const ethanol = calculateBuswell([substrate(2, 6, 1, 0)]);
  close(ethanol.reactionMassBalanceError, 0);
  close(ethanol.methaneKmol, 1.5);
  close(ethanol.carbonDioxideKmol, 0.5);
});
test('Zero wet mass gives zero gas with undefined specific yield', () => {
  const r = ref(0.5, 0);
  close(r.totalGasVolume, 0); assert.equal(r.methanePotential, null);
  assert.equal(r.carbonDioxidePotential, null); assert.equal(r.methaneFraction, null);
});
test('Zero biodegradation gives zero yield and no gas fraction', () => {
  const r = calculateBuswell([{ ...glucose, biodegradationFraction: 0 }]);
  close(r.totalGasVolume, 0); close(r.methanePotential, 0); assert.equal(r.methaneFraction, null);
});
test('Wet-basis moisture dilutes yield at fixed incoming wet mass', () => {
  const full = calculateBuswell([glucose]);
  const diluted = calculateBuswell([{ ...glucose, moistureFraction: 0.5 }]);
  close(diluted.methanePotential, full.methanePotential! / 2);
  const water = calculateBuswell([{ ...glucose, moistureFraction: 1 }]);
  close(water.totalGasVolume, 0);
});
test('Inert dry mass dilutes potential without adding gas', () => {
  const r = calculateBuswell([glucose, { ...glucose, name: 'Inert', carbonFraction: 0,
    hydrogenFraction: 0, oxygenFraction: 0, nitrogenFraction: 0 }]);
  close(r.methaneVolume, 3 * normalMolarVolume);
  close(r.methanePotential, 3 * normalMolarVolume / (2 * glucose.wetMass));
});
test('Gas fraction excludes stoichiometric ammonia and is volume weighted', () => {
  const r = ref();
  close(r.methaneFraction, r.methaneVolume / (r.methaneVolume + r.carbonDioxideVolume));
  close(r.totalGasVolume, r.methaneVolume + r.carbonDioxideVolume);
});
test('Invalid mass, moisture, elemental and biodegradation fractions rejected', () => {
  for (const patch of [{wetMass: -1}, {wetMass: Infinity}, {moistureFraction: 1.1},
    {carbonFraction: -1}, {nitrogenFraction: NaN}, {hydrogenFraction: -1},
    {oxygenFraction: Infinity}, {biodegradationFraction: 1.1}, {biodegradationFraction: NaN}]) {
    assert.throws(() => calculateBuswell([{ ...glucose, ...patch }]), RangeError);
  }
  assert.throws(() => sakaryaLandfillMaterials(1, -0.1), RangeError);
});
test('Elemental fractions cannot exceed the dry mass', () => {
  assert.throws(() => calculateBuswell([{ ...glucose, nitrogenFraction: 0.5 }]), RangeError);
});
test('Empty materials and duplicate names rejected', () => {
  assert.throws(() => calculateBuswell([]), RangeError);
  assert.throws(() => calculateBuswell([glucose, {...glucose, name: ' substrate '}]), RangeError);
});
test('Impossible negative gas yields rejected rather than silently clipped', () => {
  assert.throws(() => calculateBuswell([substrate(0, 2, 0, 0)]), /Negative gas yield/);
  assert.throws(() => calculateBuswell([substrate(0, 0, 2, 0)]), /Negative gas yield/);
});
test('Overflowing atomic or gas inventories rejected', () => {
  assert.throws(() => calculateBuswell([{ ...glucose, wetMass: Number.MAX_VALUE }]), RangeError);
});
