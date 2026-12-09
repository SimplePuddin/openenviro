import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const facade = process.env.OE_CONNECT_PACKAGE_ROOT
  ? pathToFileURL(join(resolve(process.env.OE_CONNECT_PACKAGE_ROOT), 'dist/facade.mjs'))
  : new URL('../src/facade.mjs', import.meta.url);
const { executeTool } = await import(facade.href);
const cases = JSON.parse(readFileSync(join(root, 'data/connect/model-cases.json'), 'utf8')).cases;
const source = (id) => structuredClone(cases.find((item) => item.id === id).args);

function numericPaths(value, path = '', paths = new Set()) {
  if (typeof value === 'number') paths.add(path);
  else if (Array.isArray(value)) for (const item of value) numericPaths(item, `${path}[]`, paths);
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (path === '' && key === 'units') continue;
      numericPaths(item, path ? `${path}.${key}` : key, paths);
    }
  }
  return paths;
}

const variants = {
  project_population: [source('population-growth'), source('population-decline')],
  calculate_waste: [source('waste-explicit'), source('waste-zero')],
  design_landfill: [
    source('landfill-box'), source('landfill-reserve'),
    { ...source('landfill-reserve'), sideSlope: 3, dimensionIncrement: 1 },
    { ...source('landfill-box'), occupiedVolume: 0 },
  ],
  simulate_methane: [source('methane-zero'), source('methane-cohort')],
};

for (const [tool, inputs] of Object.entries(variants)) {
  test(`unit paths cover every actual numeric result and no nonexistent fields: ${tool}`, async () => {
    let units;
    const observed = new Set();
    for (const args of inputs) {
      const result = await executeTool(tool, args);
      assert.equal(result.status, 'READY', JSON.stringify(result.issues));
      if (units) assert.deepEqual(result.data.units, units, 'Unit contract is stable for zero and nullable branches.');
      else units = result.data.units;
      for (const path of numericPaths(result.data)) {
        observed.add(path);
        assert.equal(typeof units[path], 'string', `Missing unit for ${tool}: ${path}`);
        assert.ok(units[path].length > 0);
      }
    }
    assert.deepEqual(Object.keys(units).sort(), [...observed].sort());
  });
}

test('methane units distinguish cohort mass, annual/hourly rates, cumulative amounts and decay factors', async () => {
  const { data } = await executeTool('simulate_methane', source('methane-cohort'));
  const expected = {
    'values.rows[].acceptedMass': 'wet metric tonne',
    'values.totalAcceptedMass': 'wet metric tonne',
    'values.methanePotential': 'm3 CH4/wet metric tonne',
    'values.rows[].methaneVolume': 'm3 CH4/year',
    'values.rows[].carbonDioxideVolume': 'm3 CO2/year',
    'values.rows[].totalGasVolumePerHour': 'm3 gas/hour',
    'values.rows[].carbonDioxideVolumePerHour': 'm3 CO2/hour',
    'values.peak.methaneVolumePerHour': 'm3 CH4/hour',
    'values.ultimateMethanePotential': 'm3 CH4',
    'values.cumulativeMethaneVolume': 'm3 CH4',
    'values.firstYearFactor': '1/year',
    'values.annualDecayFactor': 'dimensionless',
    'conventions.ageSubsteps': 'count',
    'conventions.hoursPerYear': 'hour/year',
  };
  for (const [path, unit] of Object.entries(expected)) assert.equal(data.units[path], unit, path);
  assert.equal(data.volumeBasis, source('methane-cohort').volumeBasis);
});

test('landfill units distinguish lengths, areas, volumes, angles and ratios', async () => {
  const { data } = await executeTool('design_landfill', source('landfill-reserve'));
  const expected = {
    'values.dimensionIncrement': 'm', 'values.geometry.setback': 'm',
    'values.continuousGeometry.slantHeight': 'm', 'values.geometry.exposedSurfaceArea': 'm2',
    'values.maxSiteArea': 'm2', 'values.targetAirspace': 'm3', 'values.occupiedMargin': 'm3',
    'values.reserveVolume': 'm3', 'values.geometry.slopeAngleDegrees': 'degree',
    'values.sideSlope': 'm/m', 'values.achievedAspectRatio': 'm/m',
    'values.actualReserveFraction': 'fraction',
  };
  for (const [path, unit] of Object.entries(expected)) assert.equal(data.units[path], unit, path);
});

for (const parameter of ['toString.x', 'constructor.x', '__proto__.x', 'calculate_waste.constructor', 'calculate_waste.__proto__', 'calculate_waste.toString', 'missing_tool.population']) {
  test(`parameter discovery refuses inherited or absent registry properties: ${parameter}`, async () => {
    const result = await executeTool('explain_parameter', { parameter });
    assert.equal(result.status, 'UNSUPPORTED');
    assert.equal(result.data, null);
    assert.equal(result.issues[0].code, 'UNSUPPORTED_PARAMETER');
    assert.equal(result.issues[0].path, '/parameter');
  });
}

test('parameter discovery still returns an actual direct-tool schema without choosing a value', async () => {
  const result = await executeTool('explain_parameter', { parameter: 'simulate_methane.decayRate' });
  assert.equal(result.status, 'READY');
  assert.equal(result.data.specification.type, 'number');
  assert.equal(result.data.specification.minimum, 0);
  assert.match(result.data.specification.description, /1\/year/);
  assert.equal(result.data.suggestedValue, null);
});

const projectCases = [
  ['v1', 'projects/synthetic-medium'], ['v2', 'engineering/connected-analytic'],
  ['v3', 'operations/operations-analytic'], ['v4', 'transport/transport-analytic'],
  ['v5', 'material/material-analytic'],
];
for (const [version, stem] of projectCases) {
  test(`compatible ${version} comparison envelope retains the actual common project model`, async () => {
    const project = JSON.parse(readFileSync(join(root, 'data', stem + '.json'), 'utf8'));
    const result = await executeTool('compare_scenarios', { scenarios: [{ project }, { project }] });
    assert.equal(result.status, 'READY', JSON.stringify(result.issues));
    assert.equal(result.data.compatible, true);
    assert.equal(result.model.id, project.model.id);
    assert.equal(result.model.fingerprint, project.model.fingerprint);
    assert.equal(result.data.scenarios[0].metadata.model.id, result.model.id);
    assert.equal(result.data.scenarios[1].metadata.model.fingerprint, result.model.fingerprint);
    assert.equal(result.provenance.project.length, 2);
  });
}

test('incompatible scopes do not acquire a false common model identity', async () => {
  const projects = projectCases.slice(0, 2).map(([, stem]) => JSON.parse(readFileSync(join(root, 'data', stem + '.json'), 'utf8')));
  const result = await executeTool('compare_scenarios', { scenarios: projects.map((project) => ({ project })) });
  assert.equal(result.status, 'INVALID');
  assert.equal(result.data.compatible, false);
  assert.notEqual(result.model.id, projects[0].model.id);
  assert.deepEqual(result.data.scenarios.map((scenario) => scenario.metadata.model.id), projects.map((project) => project.model.id));
});
