import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landgemFirstYearFactor, projectLandfillGas } from '../src/landfillGas.ts';
import type { LandfillGasInput } from '../src/landfillGas.ts';
import { projectLandfillSchedule } from '../src/landfillWaste.ts';

const sakaryaWaste = projectLandfillSchedule({
  baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: 0.016471447950239335,
  startYear: 2031, endYear: 2060, baseWasteRate: 1.1,
  recyclingFraction: 0.3, compostFractionOfResidual: 0.5
});
const sakarya: LandfillGasInput = { legacy_R10: true, waste: sakaryaWaste.rows, decayRate: 0.05, methanePotential: 100, endYear: 2110 };
const single: LandfillGasInput = { legacy_R10: true, waste: [{ year: 2000, annualLandfill: 1000 }], decayRate: 0.05, methanePotential: 100, endYear: 2050 };
function close(actual: number, expected: number, relativeTolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= relativeTolerance * Math.max(1, Math.abs(expected)), `Expected ${expected}, got ${actual}`);
}
// Independent direct double sum (not the recurrence in the implementation).
function direct(input: LandfillGasInput, year: number) {
  let sum = 0;
  for (const w of input.waste) {
    if (w.year >= year) continue;
    for (let j = 1; j <= 10; j++) {
      const age = year - w.year - 1 + j / 10;
      sum += input.decayRate * input.methanePotential * (w.annualLandfill / 10) * Math.exp(-input.decayRate * age);
    }
  }
  return sum;
}

test('Sakarya 2031-2110 reference period and first modeled generation year', () => {
  const r = projectLandfillGas(sakarya);
  assert.equal(r.rows.length, 80);
  assert.equal(r.closureYear, 2060);
  assert.equal(r.rows[0].methaneVolume, 0);
  close(r.rows[1].methaneVolume, 847313.3824143509);
  assert.equal(r.rows[30].acceptedMass, 0);
});
test('Sakarya reference peak in 2061 and equivalent hourly flow', () => {
  const r = projectLandfillGas(sakarya);
  assert.equal(r.peak?.year, 2061);
  assert.ok(r.peak);
  close(r.peak.methaneVolume, 18303928.852230903);
  close(r.peak.totalGasVolume, 36607857.704461806);
  close(r.peak.totalGasVolumePerHour, 4178.979190007056);
});
test('Sakarya reference annual gas profile through 2110', () => {
  const r = projectLandfillGas(sakarya);
  for (const [y, q] of [[2040, 6763319.970116634], [2050, 12691650.82352396], [2060, 17811788.363088943], [2070, 11671100.321464436], [2080, 7078880.177550153], [2090, 4293557.864116177], [2100, 2604174.48383675], [2110, 1579511.6676883108]]) {
    close(r.rows[y - 2031].methaneVolume, q);
  }
});
test('Sakarya inventory sensitivity k=0.04 and L0=100', () => {
  const r = projectLandfillGas({ ...sakarya, decayRate: 0.04 });
  assert.equal(r.peak?.year, 2061);
  assert.ok(r.peak);
  close(r.peak.totalGasVolume, direct({ ...sakarya, decayRate: 0.04 }, 2061) * 2);
  assert.equal((r.peak.totalGasVolume / 1e6).toFixed(2), '32.59');
});
test('Methane potential and waste mass are taken from the full schedule', () => {
  const r = projectLandfillGas(sakarya);
  close(r.totalAcceptedMass, 6688167.573973494);
  close(r.ultimateMethanePotential, 668816757.3973494);
});
test('First-year factor uses ages 0.1 to 1.0 rather than 0 to 0.9', () => {
  const k = 0.05;
  const expected = k / 10 * Array.from({ length: 10 }, (_, i) => Math.exp(-k * (i + 1) / 10)).reduce((a, b) => a + b, 0);
  close(landgemFirstYearFactor(k, true), expected);
  close(landgemFirstYearFactor(k), expected * Math.exp(k / 10));
});
test('A single cohort begins the following year and decays thereafter', () => {
  const r = projectLandfillGas(single);
  assert.equal(r.peak?.year, 2001);
  close(r.rows[1].methaneVolume, direct(single, 2001));
  for (let i = 2; i < r.rows.length; i++) close(r.rows[i].methaneVolume, r.rows[i - 1].methaneVolume * Math.exp(-0.05));
});
test('Recurrence equals direct LandGEM double sum across variable acceptance', () => {
  const input = { ...single, waste: [1000, 0, 123, 4000, 10, 500].map((annualLandfill, i) => ({ year: 2000 + i, annualLandfill })) };
  for (const decayRate of [0, 0.001, 0.05, 0.7, 2]) {
    const s = { ...input, decayRate };
    for (const row of projectLandfillGas(s).rows) close(row.methaneVolume, direct(s, row.year));
  }
});
test('Post-closure gas declines even when acceptance is zero', () => {
  const r = projectLandfillGas(sakarya);
  for (const row of r.rows.filter(row => row.year > 2060)) assert.equal(row.acceptedMass, 0);
  for (let i = 31; i < r.rows.length; i++) assert.ok(r.rows[i].methaneVolume < r.rows[i - 1].methaneVolume);
});
test('L0=70 scales methane generation to 70 percent of L0=100', () => {
  const r = projectLandfillGas(sakarya);
  const lower = projectLandfillGas({ ...sakarya, methanePotential: 70 });
  lower.rows.forEach((row, i) => close(row.methaneVolume, r.rows[i].methaneVolume * 0.7));
});
test('Scaling deposited mass scales the full methane time series', () => {
  const r = projectLandfillGas(single);
  const double = projectLandfillGas({ ...single, waste: [{ year: 2000, annualLandfill: 2000 }] });
  double.rows.forEach((row, i) => close(row.methaneVolume, 2 * r.rows[i].methaneVolume));
});
test('Methane fraction affects total gas and CO2, not generated methane', () => {
  const r = projectLandfillGas(single);
  const rich = projectLandfillGas({ ...single, methaneFraction: 0.65 });
  rich.rows.forEach((row, i) => {
    close(row.methaneVolume, r.rows[i].methaneVolume);
    close(row.totalGasVolume, row.methaneVolume / 0.65);
    close(row.methaneVolume + row.carbonDioxideVolume, row.totalGasVolume);
  });
});
test('Pure methane volume fraction yields zero modeled CO2', () => {
  const r = projectLandfillGas({ ...single, methaneFraction: 1 });
  r.rows.forEach(row => { assert.equal(row.carbonDioxideVolume, 0); assert.equal(row.totalGasVolume, row.methaneVolume); });
});
test('Equivalent hourly flows use 8760 hours per modeled year', () => {
  for (const row of projectLandfillGas(sakarya).rows) {
    close(row.methaneVolumePerHour * 8760, row.methaneVolume);
    close(row.carbonDioxideVolumePerHour * 8760, row.carbonDioxideVolume);
    close(row.totalGasVolumePerHour * 8760, row.totalGasVolume);
  }
});
test('Cumulative modeled methane is monotone and bounded by ultimate potential', () => {
  const r = projectLandfillGas({ ...sakarya, endYear: 2500 });
  let sum = 0;
  for (const row of r.rows) {
    sum += row.methaneVolume;
    close(row.cumulativeMethaneVolume, sum);
    assert.ok(sum <= r.ultimateMethanePotential);
  }
  close(r.cumulativeMethaneVolume, sum);
  assert.ok(sum / r.ultimateMethanePotential > 0.97);
});
test('Zero deposited mass produces zero gas and no generation peak', () => {
  const r = projectLandfillGas({ ...single, waste: [{ year: 2000, annualLandfill: 0 }] });
  assert.equal(r.peak, null);
  assert.equal(r.ultimateMethanePotential, 0);
  r.rows.forEach(row => assert.equal(row.totalGasVolume, 0));
});
test('Zero L0 produces zero gas and no generation peak', () => {
  const r = projectLandfillGas({ ...single, methanePotential: 0 });
  assert.equal(r.peak, null);
  assert.equal(r.cumulativeMethaneVolume, 0);
});
test('Zero decay rate produces no gas despite positive nominal potential', () => {
  const r = projectLandfillGas({ ...single, decayRate: 0 });
  assert.equal(r.peak, null);
  assert.equal(r.cumulativeMethaneVolume, 0);
  assert.equal(r.ultimateMethanePotential, 100000);
});
test('Explicit zero-mass operating years preserve cohort aging', () => {
  const r = projectLandfillGas({ ...single, waste: [{ year: 2000, annualLandfill: 1000 }, { year: 2001, annualLandfill: 0 }, { year: 2002, annualLandfill: 0 }] });
  close(r.rows[3].methaneVolume, projectLandfillGas(single).rows[3].methaneVolume);
});
test('Default horizon includes 50 years after the last acceptance year', () => {
  const r = projectLandfillGas({ ...sakarya, endYear: undefined });
  assert.equal(r.endYear, 2110);
  assert.equal(r.rows.length, 80);
});
test('Truncation at closure does not include next-year contribution', () => {
  const r = projectLandfillGas({ ...single, endYear: 2000 });
  assert.equal(r.rows.length, 1);
  assert.equal(r.peak, null);
  assert.equal(r.ultimateMethanePotential, 100000);
});
test('Invalid years and empty, missing, duplicate or unordered waste years are rejected', () => {
  const w = single.waste[0];
  for (const waste of [[], [w, w], [w, { ...w, year: 2002 }], [w, { ...w, year: 1999 }], [{ ...w, year: 0 }], [{ ...w, year: 2000.5 }]]) {
    assert.throws(() => projectLandfillGas({ ...single, waste }), RangeError);
  }
  for (const endYear of [1999, 10000, 2000.5, NaN]) assert.throws(() => projectLandfillGas({ ...single, endYear }), RangeError);
});
test('Negative, non-finite and out-of-range inputs are rejected', () => {
  for (const x of [-1, NaN, Infinity]) {
    assert.throws(() => projectLandfillGas({ ...single, decayRate: x }), RangeError);
    assert.throws(() => projectLandfillGas({ ...single, methanePotential: x }), RangeError);
    assert.throws(() => projectLandfillGas({ ...single, waste: [{ year: 2000, annualLandfill: x }] }), RangeError);
    assert.throws(() => landgemFirstYearFactor(x), RangeError);
  }
  for (const methaneFraction of [-1, 0, 1.01, NaN, Infinity]) assert.throws(() => projectLandfillGas({ ...single, methaneFraction }), RangeError);
});
test('Numeric overflow is rejected rather than returning infinite volumes', () => {
  assert.throws(() => projectLandfillGas({ ...single, methanePotential: Number.MAX_VALUE }), RangeError);
  assert.throws(() => projectLandfillGas({ ...single, methaneFraction: Number.MIN_VALUE }), RangeError);
  assert.throws(() => projectLandfillGas({ ...single, waste: [{ year: 2000, annualLandfill: Number.MAX_VALUE }, { year: 2001, annualLandfill: Number.MAX_VALUE }] }), RangeError);
});
