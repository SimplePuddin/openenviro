import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  LEACHATE_LIMITS, LEACHATE_MODEL_ID, LEACHATE_MODEL_VERSION, LEACHATE_MODEL_FINGERPRINT, LEACHATE_MODEL_SOURCES,
  calculateWaterBalance, calculateLeachateLoads, screenLeachateTreatment,
  type WaterBalanceInput, type WaterSurfaceInput, type LeachateLoadsInput, type LeachateTreatmentInput
} from '../src/leachate.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const vectors = JSON.parse(readFileSync(new URL('../../../docs/models/leachate-reference-vectors.json', import.meta.url), 'utf8')).vectors;
const functions = { water: calculateWaterBalance, loads: calculateLeachateLoads, treatment: screenLeachateTreatment };
test('Conceptual E01 identity matches the exact canonical source; it is not a HELP certification', () => {
  assert.equal(LEACHATE_MODEL_ID, 'conceptual-leachate-v1'); assert.equal(LEACHATE_MODEL_VERSION, '1.0.0');
  const pins = Object.fromEntries(Object.keys(LEACHATE_MODEL_SOURCES).sort().map(path => {
    const source = readFileSync(new URL('../../../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    return [path, createHash('sha256').update(source).digest('hex')];
  }));
  assert.deepEqual(pins, LEACHATE_MODEL_SOURCES);
  assert.equal(LEACHATE_MODEL_FINGERPRINT, 'sha256:' + createHash('sha256').update(JSON.stringify(pins)).digest('hex'));
});
function run(operation: keyof typeof functions, value: unknown) { return (functions[operation] as (x: unknown) => unknown)(value); }
function clone<T>(value: T): T { return structuredClone(value); }
function close(actual: number, expected: number, tolerance = 1e-11) {
  assert.ok(Number.isFinite(actual));
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `Expected ${expected}, got ${actual}`);
}
function path(root: unknown, key: string): unknown {
  return key.split('.').reduce((v, part) => (v as Record<string, unknown>)[part], root);
}
function finiteTree(value: unknown) {
  if (typeof value === 'number') assert.ok(Number.isFinite(value));
  else if (value && typeof value === 'object') Object.values(value).forEach(finiteTree);
}
function water(overrides: Partial<WaterSurfaceInput> = {}, start = 20): WaterBalanceInput {
  return { timeStep: 'monthly', surfaces: [{ id: 'surface', initialStorageM3: start }], periods: [{ year: 2024, month: 2,
    surfaces: [{ id: 'surface', state: 'active', areaM2: 1000, precipitationMm: 100, runoffFraction: 0.2,
      evapotranspirationDemandMm: 30, externalWaterM3: 10, storageCapacityM3: 40, drainageFraction: 0.25, collectionFraction: 0.8, ...overrides }] }] };
}
function loads(): LeachateLoadsInput {
  return { timeStep: 'monthly', periods: [{ year: 2024, month: 2, volumeM3: 100, pollutants: [{ id: 'COD', concentrationMgL: 1000 }] }] };
}
function treatment(): LeachateTreatmentInput {
  return { timeStep: 'monthly', periods: [{ year: 2024, month: 2, influentVolumeM3: 1000, capacityM3PerDay: 25,
    operatingDays: 20, waterRecoveryFraction: 0.8, pollutants: [{ id: 'COD', influentConcentrationMgL: 1000, removalFraction: 0.9, residualTransferFraction: 0.5 }] }] };
}

for (const vector of vectors) {
  test(`independent E01 reference: ${vector.id}`, () => {
    const before = clone(vector.input);
    const result = run(vector.operation, vector.input);
    for (const [key, expected] of Object.entries(vector.expected)) {
      const actual = path(result, key);
      if (typeof expected === 'number') close(actual as number, expected);
      else assert.equal(actual, expected, key);
    }
    finiteTree(result);
    assert.deepEqual(vector.input, before, 'Engine must not mutate project inputs');
  });
}

for (const [year, february] of [[1900, 28], [2000, 29], [2024, 29], [2100, 28], [2400, 29]]) {
  test(`Gregorian calendar: February ${year} has ${february} days`, () => {
    const w = water(); w.periods[0].year = year;
    assert.equal(calculateWaterBalance(w).rows[0].days, february);
    const t = treatment(); t.periods[0].year = year; t.periods[0].operatingDays = february;
    assert.equal(screenLeachateTreatment(t).rows[0].capacityVolumeM3, 25 * february);
    t.periods[0].operatingDays = february + 0.01;
    assert.throws(() => screenLeachateTreatment(t), RangeError);
  });
}
test('December-to-January monthly continuity and partial-year totals are explicit', () => {
  const w = water(); const p = clone(w.periods[0]); w.periods[0].year = 2023; w.periods[0].month = 12;
  p.year = 2024; p.month = 1; w.periods = [w.periods[0], p];
  const r = calculateWaterBalance(w);
  assert.equal(r.totals.days, 62); assert.equal(r.annual.length, 2);
  assert.ok(r.annual.every(a => !a.completeYear && a.periodCount === 1));
  assert.equal(r.annual[1].initialStorageM3, r.annual[0].finalStorageM3);
});
test('A complete monthly leap year is summed, never annualized from a partial period', () => {
  const w = water(); w.periods = Array.from({ length: 12 }, (_, i) => ({ ...clone(w.periods[0]), month: i + 1 }));
  const r = calculateWaterBalance(w);
  assert.equal(r.annual[0].completeYear, true); assert.equal(r.totals.days, 366);
  close(r.totals.precipitationM3, 1200); close(r.totals.collectedM3, r.rows.reduce((s, p) => s + p.collectedM3, 0));
});
test('Drainage fraction is applied once per supplied period without annual/monthly conversion', () => {
  const w = water({ areaM2: 0, precipitationMm: 0, externalWaterM3: 0, storageCapacityM3: 100, drainageFraction: 0.5 }, 100);
  w.periods = [1, 2, 3].map(month => ({ ...clone(w.periods[0]), month }));
  assert.deepEqual(calculateWaterBalance(w).rows.map(r => r.finalStorageM3), [50, 25, 12.5]);
  const annual = clone(w); annual.timeStep = 'annual'; annual.periods = [{ ...clone(w.periods[0]), month: null }];
  assert.equal(calculateWaterBalance(annual).totals.finalStorageM3, 50);
});
test('State labels alone never silently replace climate or cover coefficients', () => {
  const active = water(), closed = clone(active); closed.periods[0].surfaces[0].state = 'closed';
  assert.deepEqual(calculateWaterBalance(active).totals, calculateWaterBalance(closed).totals);
});
test('External water enters the bucket after rainfall runoff', () => {
  const r = calculateWaterBalance(water({ precipitationMm: 0, runoffFraction: 1, evapotranspirationDemandMm: 0,
    externalWaterM3: 100, storageCapacityM3: 0, collectionFraction: 1 }, 0));
  assert.equal(r.totals.runoffM3, 0); assert.equal(r.totals.collectedM3, 100);
});
test('An initial storage above capacity is accounted as drainage, not clipped away', () => {
  const r = calculateWaterBalance(water({ areaM2: 0, externalWaterM3: 0, storageCapacityM3: 10, drainageFraction: 0 }, 100));
  assert.equal(r.totals.capacityOverflowM3, 90); assert.equal(r.totals.finalStorageM3, 10); close(r.totals.balanceErrorM3, 0);
});
test('Surface identity, not input ordering, controls persistent storage', () => {
  const w = water({ areaM2: 0, externalWaterM3: 0, storageCapacityM3: 100, drainageFraction: 0.5 }, 100);
  w.surfaces = [...w.surfaces, { id: 'second', initialStorageM3: 20 }];
  const first = { ...clone(w.periods[0]), month: 1, surfaces: [...w.periods[0].surfaces, { ...clone(w.periods[0].surfaces[0]), id: 'second' }] };
  const second = { ...clone(first), month: 2, surfaces: clone(first.surfaces).reverse() };
  w.periods = [first, second];
  const r = calculateWaterBalance(w);
  assert.deepEqual(r.finalStorage, [{ id: 'surface', storageM3: 25 }, { id: 'second', storageM3: 5 }]);
});
test('Zero area and zero water leave supplied positive ET demand unsatisfied without fabricated flow', () => {
  const r = calculateWaterBalance(water({ areaM2: 0, externalWaterM3: 0 }, 0));
  assert.equal(r.totals.actualEvapotranspirationM3, 0); assert.equal(r.totals.drainageM3, 0);
  const d = calculateWaterBalance(water({ precipitationMm: 0, externalWaterM3: 0, evapotranspirationDemandMm: 100 }, 0));
  assert.equal(d.totals.unmetEvapotranspirationM3, 100);
});
for (const collectionFraction of [0, 1]) {
  test(`Drainage partition is conserved at collection fraction ${collectionFraction}`, () => {
    const r = calculateWaterBalance(water({ collectionFraction })).totals;
    assert.equal(r.collectedM3, r.drainageM3 * collectionFraction);
    assert.equal(r.leakageM3, r.drainageM3 * (1 - collectionFraction));
  });
}
test('Water conservation holds independently over changing areas and 36 months', () => {
  const w = water(); w.surfaces = [{ id: 'surface', initialStorageM3: 37 }, { id: 'other', initialStorageM3: 91 }];
  const seed = clone(w.periods[0].surfaces[0]);
  w.periods = Array.from({ length: 36 }, (_, i) => ({ year: 2023 + Math.floor(i / 12), month: i % 12 + 1,
    surfaces: w.surfaces.map((s, j) => ({ ...seed, id: s.id, state: i > 15 ? 'closed' : 'active',
      areaM2: i === 18 ? 0 : (i + 1) * (j + 7), precipitationMm: i * 9, runoffFraction: (i % 9) / 10,
      evapotranspirationDemandMm: (i % 7) * 13, externalWaterM3: j * 7, storageCapacityM3: (i % 6) * 17,
      drainageFraction: (i % 5) / 4, collectionFraction: (i % 8) / 7 })) }));
  const r = calculateWaterBalance(w);
  for (const p of [...r.rows.flatMap(p => p.surfaces), ...r.rows, ...r.annual, r.totals]) {
    close(p.initialStorageM3 + p.precipitationM3 + p.externalWaterM3,
      p.runoffM3 + p.actualEvapotranspirationM3 + p.collectedM3 + p.leakageM3 + p.finalStorageM3);
    assert.ok(p.actualEvapotranspirationM3 <= p.evapotranspirationDemandM3);
  }
  finiteTree(r);
});
test('Units: one mg/L in one m3 is one gram, 0.001 kg', () => {
  const l = loads(); l.periods[0].volumeM3 = 1; l.periods[0].pollutants[0].concentrationMgL = 1;
  assert.equal(calculateLeachateLoads(l).totals.pollutants[0].loadKg, 0.001);
});
test('No load or concentration is summed across potentially overlapping pollutant identifiers', () => {
  const l = loads(); l.periods[0].pollutants = [{ id: 'COD', concentrationMgL: 1000 }, { id: 'TOC', concentrationMgL: 100 }];
  const r = calculateLeachateLoads(l).totals;
  assert.equal(r.pollutants.length, 2); assert.ok(!Object.hasOwn(r, 'loadKg')); assert.ok(!Object.hasOwn(r, 'totalPollutantLoadKg'));
});
test('Very small concentrations times large volumes remain representable', () => {
  const l = loads(); l.periods[0].volumeM3 = 1e308; l.periods[0].pollutants[0].concentrationMgL = 1e-320;
  const r = calculateLeachateLoads(l).totals.pollutants[0];
  assert.ok(r.loadKg > 0); assert.equal(r.flowWeightedConcentrationMgL, 1e-320);
});
test('Zero treatment capacity explicitly bypasses all water and pollutant load', () => {
  const t = treatment(); t.periods[0].capacityM3PerDay = 0;
  const r = screenLeachateTreatment(t).totals;
  assert.equal(r.treatedVolumeM3, 0); assert.equal(r.bypassVolumeM3, 1000);
  assert.equal(r.pollutants[0].bypassLoadKg, 1000); assert.equal(r.pollutants[0].recoveredConcentrationMgL, null);
});
test('Zero influent produces no product, concentrate, bypass or pollutant residual', () => {
  const t = treatment(); t.periods[0].influentVolumeM3 = 0;
  const r = screenLeachateTreatment(t).totals;
  assert.equal(r.recoveredVolumeM3, 0); assert.equal(r.concentrateVolumeM3, 0); assert.equal(r.bypassVolumeM3, 0);
  assert.equal(r.pollutants[0].residualLoadKg, 0); assert.equal(r.pollutants[0].combinedEffluentConcentrationMgL, null);
});
test('Treatment operating days can be explicit fractional 24-hour equivalents', () => {
  const t = treatment(); t.periods[0].operatingDays = 0.5;
  assert.equal(screenLeachateTreatment(t).totals.capacityVolumeM3, 12.5);
});
test('Mass removal is distinct from concentration reduction when recovery is below one', () => {
  const t = treatment(); t.periods[0].capacityM3PerDay = 100; t.periods[0].waterRecoveryFraction = 0.5;
  t.periods[0].pollutants[0].removalFraction = 0.5;
  const r = screenLeachateTreatment(t).totals.pollutants[0];
  assert.equal(r.recoveredLoadKg, 500); assert.equal(r.recoveredConcentrationMgL, 1000);
});
test('Treatment water and each pollutant are conserved over varying capacities and coefficients', () => {
  const t = treatment(); const seed = clone(t.periods[0]);
  t.periods = Array.from({ length: 24 }, (_, i) => ({ ...clone(seed), year: 2023 + Math.floor(i / 12), month: i % 12 + 1,
    influentVolumeM3: 37 * i, capacityM3PerDay: i % 7, operatingDays: i % 20, waterRecoveryFraction: (i % 5 + 1) / 7,
    pollutants: [0, 1, 2].map(j => ({ id: `p${j}`, influentConcentrationMgL: (i + 1) * (j + 1) * 17,
      removalFraction: (i % 4) / 3, residualTransferFraction: j / 2 })) }));
  const r = screenLeachateTreatment(t);
  for (const p of [...r.rows, ...r.annual, r.totals]) {
    close(p.influentVolumeM3, p.recoveredVolumeM3 + p.concentrateVolumeM3 + p.bypassVolumeM3);
    for (const q of p.pollutants) close(q.influentLoadKg, q.recoveredLoadKg + q.concentrateLoadKg + q.residualLoadKg + q.bypassLoadKg);
  }
  finiteTree(r);
});
test('Treatment annual concentration is flow weighted, not an average of period concentrations', () => {
  const t = treatment(); const first = t.periods[0];
  t.periods = [first, { ...clone(first), month: 3, influentVolumeM3: 2000, pollutants: [{ ...first.pollutants[0], influentConcentrationMgL: 2000 }] }];
  const r = screenLeachateTreatment(t);
  close(r.annual[0].pollutants[0].combinedEffluentConcentrationMgL!,
    r.rows.reduce((s, p) => s + p.pollutants[0].combinedEffluentLoadKg, 0) * 1000 / r.annual[0].combinedEffluentVolumeM3);
});
for (const [name, mutate] of [
  ['no product carrier', (t: LeachateTreatmentInput) => { t.periods[0].waterRecoveryFraction = 0; }],
  ['no concentrate carrier', (t: LeachateTreatmentInput) => { t.periods[0].waterRecoveryFraction = 1; }]
] as const) test(`Reject pollutant mass without water: ${name}`, () => { const t = treatment(); mutate(t); assert.throws(() => screenLeachateTreatment(t), /zero-water/); });

for (const [operation, factory] of [['water', water], ['loads', loads], ['treatment', treatment]] as const) {
  test(`${operation}: every root and nested scientific input is required, missing is not zero`, () => {
    const input = factory() as unknown as Json;
    const locations: string[][] = [];
    function walk(value: Json, prefix: string[]) {
      if (Array.isArray(value)) value.forEach((v, i) => walk(v, [...prefix, String(i)]));
      else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { locations.push([...prefix, k]); walk(v, [...prefix, k]); }
    }
    walk(input, []);
    for (const keys of locations) {
      const copy = clone(input); const object = keys.slice(0, -1).reduce((v, k) => (v as Record<string, Json>)[k], copy) as Record<string, Json>;
      delete object[keys[keys.length - 1]];
      assert.throws(() => run(operation, copy), RangeError, keys.join('.'));
    }
  });
  for (const invalid of [NaN, Infinity, -Infinity, -1, null, true, '10']) test(`${operation}: reject invalid quantity ${String(invalid)}`, () => {
    const input = factory();
    if (operation === 'water') (input as WaterBalanceInput).periods[0].surfaces[0].precipitationMm = invalid as number;
    else if (operation === 'loads') (input as LeachateLoadsInput).periods[0].volumeM3 = invalid as number;
    else (input as LeachateTreatmentInput).periods[0].influentVolumeM3 = invalid as number;
    assert.throws(() => run(operation, input), RangeError);
  });
  test(`${operation}: calendar rejects gaps, duplicates, reversed periods and bounds`, () => {
    for (const [year, month] of [[0, 1], [10000, 1], [2024.5, 1], [2024, 0], [2024, 13], [2024, null], [2024, 1.5]]) {
      const input = factory(); input.periods[0].year = year as number; input.periods[0].month = month;
      assert.throws(() => run(operation, input), RangeError);
    }
    for (const month of [1, 2, 4]) {
      const input = factory(); input.periods = [input.periods[0], { ...clone(input.periods[0]), month }] as never;
      assert.throws(() => run(operation, input), RangeError);
    }
    const annual = factory(); annual.timeStep = 'annual'; assert.throws(() => run(operation, annual), RangeError);
  });
  test(`${operation}: empty periods, unknown fields and unsafe shape are rejected`, () => {
    const empty = factory(); empty.periods = []; assert.throws(() => run(operation, empty), RangeError);
    assert.throws(() => run(operation, { ...factory(), guessedDefault: 0 }), RangeError);
    assert.throws(() => run(operation, null), RangeError);
    assert.throws(() => run(operation, { ...factory(), periods: new Array(1) }), RangeError);
  });
}
test('Runoff, drainage, collection and treatment fractions have strict closed bounds', () => {
  for (const key of ['runoffFraction', 'drainageFraction', 'collectionFraction'] as const) {
    for (const value of [-0.01, 1.01, NaN]) assert.throws(() => calculateWaterBalance(water({ [key]: value })), RangeError);
  }
  for (const value of [-0.01, 1.01, NaN]) {
    const t = treatment(); t.periods[0].waterRecoveryFraction = value; assert.throws(() => screenLeachateTreatment(t), RangeError);
    for (const key of ['removalFraction', 'residualTransferFraction'] as const) {
      const s = treatment(); s.periods[0].pollutants[0][key] = value; assert.throws(() => screenLeachateTreatment(s), RangeError);
    }
  }
});
test('Surface/pollutant identifiers cannot disappear, duplicate or change between periods', () => {
  const w = water(); w.periods = [w.periods[0], { ...clone(w.periods[0]), month: 3 }]; w.periods[1].surfaces[0].id = 'unknown';
  assert.throws(() => calculateWaterBalance(w), RangeError);
  const d = water(); d.surfaces = [...d.surfaces, clone(d.surfaces[0])]; assert.throws(() => calculateWaterBalance(d), RangeError);
  for (const operation of ['loads', 'treatment'] as const) {
    const input = operation === 'loads' ? loads() : treatment();
    input.periods = [input.periods[0], { ...clone(input.periods[0]), month: 3 }] as never;
    input.periods[1].pollutants[0].id = 'changed'; assert.throws(() => run(operation, input), RangeError);
    input.periods = [input.periods[0]] as never;
    input.periods[0].pollutants = [...input.periods[0].pollutants, clone(input.periods[0].pollutants[0])] as never;
    assert.throws(() => run(operation, input), RangeError);
  }
});
test('Identifier length and control characters are bounded; arbitrary prototype names are data', () => {
  for (const value of ['', ' a', 'a ', 'a\nb', 'a'.repeat(81)]) { const l = loads(); l.periods[0].pollutants[0].id = value; assert.throws(() => calculateLeachateLoads(l), RangeError); }
  const l = loads(); l.periods[0].pollutants[0].id = '__proto__'; assert.equal(calculateLeachateLoads(l).totals.pollutants[0].id, '__proto__');
});
test('Strict product bounds reject expensive valid-shaped inputs before replay', () => {
  assert.deepEqual(LEACHATE_LIMITS, { periods: 1200, surfaces: 32, pollutants: 32, cells: 12000 });
  const w = water(); w.surfaces = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, initialStorageM3: 0 }));
  w.periods = Array.from({ length: 401 }, (_, i) => ({ year: 2000 + Math.floor(i / 12), month: i % 12 + 1, surfaces: [] }));
  assert.throws(() => calculateWaterBalance(w), /product/);
  const l = loads(); const seed = clone(l.periods[0]);
  l.periods = Array.from({ length: 401 }, (_, i) => ({ ...seed, year: 2000 + Math.floor(i / 12), month: i % 12 + 1,
    pollutants: Array.from({ length: 30 }, (_, j) => ({ id: `p${j}`, concentrationMgL: 0 })) }));
  assert.throws(() => calculateLeachateLoads(l), /product/);
});
test('Calendar and entity maxima are finite inclusive limits', () => {
  const w = water({ precipitationMm: 0, externalWaterM3: 0 }, 0); w.timeStep = 'annual';
  w.periods = Array.from({ length: 1200 }, (_, i) => ({ ...clone(w.periods[0]), year: 8800 + i, month: null }));
  assert.equal(calculateWaterBalance(w).rows.length, 1200);
  w.periods = [...w.periods, { ...clone(w.periods[0]), year: 9999 }]; assert.throws(() => calculateWaterBalance(w), RangeError);
  const l = loads(); l.periods[0].pollutants = Array.from({ length: 33 }, (_, i) => ({ id: `p${i}`, concentrationMgL: 0 }));
  assert.throws(() => calculateLeachateLoads(l), RangeError);
});
test('Numerical overflow and unrepresentable positive loads never produce Infinity or fabricated zero', () => {
  assert.throws(() => calculateWaterBalance(water({ areaM2: 1e308, precipitationMm: 1e308 })), RangeError);
  const l = loads(); l.periods[0].volumeM3 = 1e308; l.periods[0].pollutants[0].concentrationMgL = 1e308;
  assert.throws(() => calculateLeachateLoads(l), RangeError);
  l.periods[0].volumeM3 = 1e-300; l.periods[0].pollutants[0].concentrationMgL = 1e-300;
  assert.throws(() => calculateLeachateLoads(l), /resolution/);
  const t = treatment(); t.periods[0].capacityM3PerDay = 1e308;
  assert.throws(() => screenLeachateTreatment(t), RangeError);
});
