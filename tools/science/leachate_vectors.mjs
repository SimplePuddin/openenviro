/** Real TS-source or installed-SDK vectors for the independent Python bridge. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const entry = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL('../../packages/core/src/leachate.ts', import.meta.url);
if (process.argv.length > 3) throw new Error('Usage: node leachate_vectors.mjs [CORE_ENTRY]');
const core = await import(entry.href);
const functions = { water: core.calculateWaterBalance, loads: core.calculateLeachateLoads, treatment: core.screenLeachateTreatment };
const reference = JSON.parse(readFileSync(new URL('../../docs/models/leachate-reference-vectors.json', import.meta.url), 'utf8'));
const valid = reference.vectors.map(v => ({ id: v.id, operation: v.operation, input: structuredClone(v.input), expected: v.expected }));
const clone = v => structuredClone(v);
const water = () => clone(reference.vectors[0].input);
const loads = () => clone(reference.vectors[4].input);
const treatment = () => clone(reference.vectors[6].input);

for (let variant = 0; variant < 12; variant++) {
  const input = water(), seed = input.periods[0].surfaces[0];
  input.timeStep = variant % 2 ? 'annual' : 'monthly';
  input.surfaces = Array.from({ length: variant % 3 + 1 }, (_, j) => ({ id: `surface-${j}`, initialStorageM3: (j + 1) * variant }));
  input.periods = Array.from({ length: variant % 2 ? 5 : 24 }, (_, i) => ({
    year: input.timeStep === 'annual' ? 1998 + i : 2023 + Math.floor(i / 12), month: input.timeStep === 'annual' ? null : i % 12 + 1,
    surfaces: input.surfaces.map((s, j) => ({ ...seed, id: s.id, state: i > 4 ? 'closed' : 'active',
      areaM2: i === 5 ? 0 : (i + 1) * (j + 1) * (variant + 1) * 17, precipitationMm: (i + variant) * 13,
      runoffFraction: variant / 11, evapotranspirationDemandMm: (i % 5) * 15, externalWaterM3: (j + variant) * 3,
      storageCapacityM3: (i % 4) * 23, drainageFraction: (variant % 5) / 4, collectionFraction: (i % 6) / 5 }))
  }));
  valid.push({ id: `water-variable-${variant}`, operation: 'water', input });
}
for (let variant = 0; variant < 6; variant++) {
  const input = { timeStep: variant % 2 ? 'annual' : 'monthly', periods: [] };
  input.periods = Array.from({ length: 18 }, (_, i) => ({ year: input.timeStep === 'annual' ? 2000 + i : 2023 + Math.floor(i / 12),
    month: input.timeStep === 'annual' ? null : i % 12 + 1, volumeM3: i === 3 ? 0 : (i + 1) * (variant + 1) * 73.5,
    pollutants: Array.from({ length: variant % 3 + 1 }, (_, j) => ({ id: `pollutant-${j}`, concentrationMgL: (i + j) * 39.25 })) }));
  valid.push({ id: `loads-weighted-${variant}`, operation: 'loads', input });
}
for (let variant = 0; variant < 6; variant++) {
  const input = treatment(), seed = input.periods[0];
  input.timeStep = variant % 2 ? 'annual' : 'monthly';
  input.periods = Array.from({ length: 18 }, (_, i) => ({ ...seed,
    year: input.timeStep === 'annual' ? 2000 + i : 2023 + Math.floor(i / 12), month: input.timeStep === 'annual' ? null : i % 12 + 1,
    influentVolumeM3: i * (variant + 1) * 83, operatingDays: i + .5, capacityM3PerDay: variant * 7,
    waterRecoveryFraction: (variant + 1) / 8,
    pollutants: [0, 1, 2].map(j => ({ id: `pollutant-${j}`, influentConcentrationMgL: (i + 1) * (j + 1) * 53.25,
      removalFraction: (i % 7) / 6, residualTransferFraction: j / 2 })) }));
  valid.push({ id: `treatment-variable-${variant}`, operation: 'treatment', input });
}
for (const name of ['zero-water', 'zero-capacity', 'zero-operating-days', 'unicode-ids', 'tiny-concentration', 'final-calendar-year']) {
  let input, operation;
  if (name === 'zero-water') { input = water(); operation = 'water'; input.surfaces[0].initialStorageM3 = 0; Object.assign(input.periods[0].surfaces[0], { precipitationMm: 0, externalWaterM3: 0 }); }
  if (name === 'zero-capacity' || name === 'zero-operating-days') { input = treatment(); operation = 'treatment'; input.periods[0][name === 'zero-capacity' ? 'capacityM3PerDay' : 'operatingDays'] = 0; }
  if (name === 'unicode-ids') { input = loads(); operation = 'loads'; for (const p of input.periods) { p.pollutants = [{ id: '\u0085🌍', concentrationMgL: 17 }]; } }
  if (name === 'tiny-concentration') { input = loads(); operation = 'loads'; input.periods = [{ year: 2024, month: 1, volumeM3: 1e308, pollutants: [{ id: 'trace', concentrationMgL: 1e-320 }] }]; }
  if (name === 'final-calendar-year') { input = water(); operation = 'water'; Object.assign(input.periods[0], { year: 9999, month: 12 }); }
  valid.push({ id: name, operation, input });
}

const invalid = [];
function bad(id, operation, mutate) {
  const input = ({ water, loads, treatment }[operation])(); mutate(input); invalid.push({ id, operation, input });
}
for (const operation of ['water', 'loads', 'treatment']) {
  bad(`${operation}-missing-time-step`, operation, v => { delete v.timeStep; });
  bad(`${operation}-null-year`, operation, v => { v.periods[0].year = null; });
  bad(`${operation}-annual-month-present`, operation, v => { v.timeStep = 'annual'; });
  bad(`${operation}-empty-periods`, operation, v => { v.periods = []; });
  bad(`${operation}-extra-field`, operation, v => { v.default = 0; });
}
bad('water-missing-initial-storage', 'water', v => { delete v.surfaces[0].initialStorageM3; });
bad('water-unknown-surface', 'water', v => { v.periods[0].surfaces[0].id = 'unknown'; });
bad('water-fraction-over-one', 'water', v => { v.periods[0].surfaces[0].drainageFraction = 1.01; });
bad('water-negative-capacity', 'water', v => { v.periods[0].surfaces[0].storageCapacityM3 = -1; });
bad('water-overflow', 'water', v => { Object.assign(v.periods[0].surfaces[0], { areaM2: 1e308, precipitationMm: 1e308 }); });
bad('loads-missing-concentration-even-at-zero-water', 'loads', v => { v.periods[0].volumeM3 = 0; delete v.periods[0].pollutants[0].concentrationMgL; });
bad('loads-changing-identifiers', 'loads', v => { v.periods[1].pollutants[0].id = 'unknown'; });
bad('loads-bool-volume', 'loads', v => { v.periods[0].volumeM3 = true; });
bad('loads-overflow', 'loads', v => { v.periods[0].volumeM3 = 1e308; v.periods[0].pollutants[0].concentrationMgL = 1e308; });
bad('loads-positive-underflow', 'loads', v => { v.periods[0].volumeM3 = 1e-300; v.periods[0].pollutants[0].concentrationMgL = 1e-300; });
bad('loads-utf16-identifier-limit', 'loads', v => { v.periods[0].pollutants[0].id = '🌍'.repeat(41); });
bad('treatment-no-product-carrier', 'treatment', v => { v.periods[0].waterRecoveryFraction = 0; });
bad('treatment-no-concentrate-carrier', 'treatment', v => { v.periods[0].waterRecoveryFraction = 1; });
bad('treatment-operating-days-over-leap-February', 'treatment', v => { v.periods[0].operatingDays = 29.01; });
bad('treatment-unknown-residual-fate', 'treatment', v => { delete v.periods[0].pollutants[0].residualTransferFraction; });
bad('treatment-capacity-overflow', 'treatment', v => { v.periods[0].capacityM3PerDay = 1e308; });
bad('treatment-duplicate-pollutant', 'treatment', v => { v.periods[0].pollutants.push(clone(v.periods[0].pollutants[0])); });

function finite(value) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Nonfinite engine result');
  if (value === undefined) throw new Error('Undefined engine result');
  if (value && typeof value === 'object') Object.values(value).forEach(finite);
}
const results = valid.map(v => {
  const before = clone(v.input), result = functions[v.operation](v.input); finite(result); assert.deepEqual(v.input, before);
  for (const [path, expected] of Object.entries(v.expected ?? {})) {
    const actual = path.split('.').reduce((r, key) => r[key], result);
    if (typeof expected === 'number') assert.ok(Math.abs(actual - expected) <= 1e-11 * Math.max(1, Math.abs(expected)), `${v.id}:${path}`);
    else assert.equal(actual, expected, `${v.id}:${path}`);
  }
  return { ...v, result };
});
for (const vector of invalid) assert.throws(() => functions[vector.operation](vector.input), RangeError, vector.id);
process.stdout.write(JSON.stringify({ schemaVersion: 'openenviro-leachate-parity-v1', coreEntry: entry.href, valid: results, invalid }) + '\n');
