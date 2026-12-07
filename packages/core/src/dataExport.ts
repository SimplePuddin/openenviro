/** M12.06: reproducible reference-basis result datasets. No browser or storage dependency. */
import type { CityScenario } from './cityScenario.ts';
import { comparisonBasis, evaluateComparisonScenario, COMPARISON_METRICS, LANDGEM_REFERENCE_STATUS } from './scenarioComparison.ts';

export type ExportCell = string | number | boolean | null;
export type ExportTable = { name: string; headers: string[]; rows: ExportCell[][] };
export const EXPORT_BASIS = 'M12.05 shared reference screening basis v1';
export const RESULT_SCHEMA_VERSION = 1;

function flatten(value: unknown, prefix = ''): ExportCell[][] {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return [[prefix, value]];
  if (Array.isArray(value)) return [[prefix, JSON.stringify(value)]];
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => flatten(v, prefix ? `${prefix}.${key}` : key));
  return [];
}

export function createEngineeringExport(input: CityScenario, label?: string) {
  const e = evaluateComparisonScenario(input), basis = comparisonBasis();
  const scenario = e.scenario, title = label?.trim() || scenario.name;
  const context = [scenario.id, title, EXPORT_BASIS];
  const metadata: ExportCell[][] = [
    ['Result schema version', RESULT_SCHEMA_VERSION], ['Result basis', EXPORT_BASIS],
    ['Scenario ID', scenario.id], ['Record label', title], ['Scenario name', scenario.name],
    ['City', scenario.city.name], ['Country', scenario.city.country], ['Design year', scenario.designYear],
    ['First operating year', e.city.schedule.startYear], ['Last operating year', e.city.schedule.endYear],
    ['Gas model end year (planned)', e.gasEndYear], ['Gas model status', e.gas ? 'Available' : 'Unavailable'],
    ['Capacity adequate', e.capacity.capacityAdequate], ['Reserve target adequate', e.capacity.targetAdequate],
    ['Scope', 'Fixed reference engineering assumptions, NOT live lab settings. Fleet counts and compost facility geometry excluded.'],
    ['Capacity limitation', 'Gas results use planned waste intake even when geometric capacity is insufficient.'],
    ['Gas conditions', 'Reference volume basis assumed compatible with methane density and LHV; 8760 nominal hours/year.'],
    ['Climate limitation', 'Comparative landfill gas model, not whole-system LCA, certified inventory or carbon credit.'],
    ['Scientific reference status', LANDGEM_REFERENCE_STATUS],
    ['Missing results', 'Blank numeric cells indicate unavailable or undefined results, not zero.'],
  ];
  const withContext = (name: string, headers: string[], rows: ExportCell[][]): ExportTable => ({
    name, headers: ['Scenario ID', 'Scenario label', 'Calculation basis', ...headers], rows: rows.map(row => [...context, ...row]),
  });
  const summary = withContext('Summary', ['Indicator', 'Value', 'Unit', 'Period'], [
    ...metadata.map(row => [...row, '', '']),
    ...COMPARISON_METRICS.map(m => [m.label, e.metrics[m.key], m.unit, m.basis === 'design' ? String(scenario.designYear) : m.basis === 'operating' ? `${e.city.schedule.startYear}-${e.city.schedule.endYear}` : `${e.city.schedule.startYear}-${e.gasEndYear}`]),
    ['Peak gas year', e.gas?.gas.peak?.year ?? null, 'year', 'Gas horizon'],
    ['Fixed gross capacity', e.geometry.grossVolume, 'm3', 'Design'],
  ]);
  const inputs = withContext('Inputs', ['Field', 'Value'], [
    ...flatten(scenario, 'scenario'), ...flatten(basis, 'referenceBasis'),
    ['effective.collectionStartYear', e.collectionStartYear], ['effective.collectionEndYear', e.collectionEndYear],
    ['effective.gasEndYear', e.gasEndYear], ['effective.gasInputMode', basis.gas.potentialMode],
    ['note.fractionUnits', 'All fraction fields are 0-1; growth fields are annual fractions.'],
    ['note.referenceBasis', 'referenceBasis.gas.projection is the reference template only; effective waste schedule comes from scenario.projection.'],
  ]);
  const waste = withContext('Annual waste', ['Year', 'Population (persons)', 'Waste rate (kg/person/day)', 'Represented days', 'Generated (t/day)', 'Recycled (t/day)', 'Compost feed (t/day)', 'Compost rejects (t/day)', 'Net compost pathway (t/day)', 'Direct landfill (t/day)', 'Final landfill (t/day)', 'Generated (t/year)', 'Recycled (t/year)', 'Compost feed (t/year)', 'Compost rejects (t/year)', 'Net compost pathway (t/year)', 'Direct landfill (t/year)', 'Final landfill (t/year)', 'Cumulative landfill (t)', 'Mass balance error (t)'],
    e.city.schedule.rows.map(r => [r.year,r.population,r.wasteRate,r.daysInYear,r.dailyGenerated,r.dailyRecycled,r.dailyCompostFeed,r.dailyCompostReject,r.dailyCompostRetained,r.dailyDirectLandfill,r.dailyLandfill,r.annualGenerated,r.annualRecycled,r.annualCompostFeed,r.annualCompostReject,r.annualCompostRetained,r.annualDirectLandfill,r.annualLandfill,r.cumulativeLandfill,r.annualMassBalanceError]));
  const capacity = withContext('Airspace', ['Year','Planned landfill (t/year)','Density (t/m3)','Cover-to-waste fraction','Waste volume (m3/year)','Cover volume (m3/year)','Occupied volume (m3/year)','Cumulative occupied (m3)','Fixed gross capacity (m3)'],
    e.capacity.rows.map(r=>[r.year,r.annualLandfill,r.compactedDensity,r.coverFractionOfWasteVolume,r.wasteVolume,r.coverVolume,r.occupiedVolume,r.cumulativeOccupiedVolume,e.geometry.grossVolume]));
  const gas = withContext('Gas energy climate', ['Year','Accepted planned mass (t/year)','Generated methane (m3/year)','Generated CO2 (m3/year)','Total gas (m3/year)','Collected methane (m3/year)','Engine feed methane (m3/year)','Flare feed methane (m3/year)','Oxidized methane (m3/year)','Destroyed methane (m3/year)','Emitted methane (m3/year)','Rerouted to flare (m3/year)','Gross electricity (MWh/year)','Auxiliary electricity (MWh/year)','Net electricity (MWh/year)','Useful heat (MWh/year)','Emitted methane (t/year)','Baseline emissions (tCO2e/year)','Project emissions (tCO2e/year)','Electricity avoided (tCO2e/year)','Heat avoided (tCO2e/year)','Net modeled climate benefit (tCO2e/year)','Cumulative climate benefit (tCO2e)'],
    e.gas?.rows.map(r=>[r.year,r.gas.acceptedMass,r.gas.methaneVolume,r.gas.carbonDioxideVolume,r.gas.totalGasVolume,r.management.collectedMethane,r.management.energyFeedMethane,r.management.flareFeedMethane,r.management.oxidizedMethane,r.management.destroyedMethane,r.management.emittedMethane,r.methaneReroutedToFlare,r.energy.grossElectricityMWh,r.energy.parasiticElectricityMWh,r.energy.netElectricityMWh,r.energy.usefulHeatMWh,r.climate.emittedMethaneTonnes,r.climate.baselineEmissionsTCO2e,r.climate.projectEmissionsTCO2e,r.climate.electricityAvoidedTCO2e,r.climate.heatAvoidedTCO2e,r.climate.netClimateBenefitTCO2e,r.climate.cumulativeNetClimateBenefitTCO2e]) ?? []);
  const warnings = withContext('Notes and warnings',['Type','Message'],[
    ['Scope','Screening-level results with shared reference assumptions, not live lab settings.'],
    ['Waste','Net compost pathway is allocated feed less rejects, not finished compost product.'],
    ['Energy','Energy displacement factors are examples, not verified national factors.'],
    ['Gas','A gas sheet with headers only indicates unavailable gas output; see the status and warnings.'],
    ...e.warnings.map(w=>['Warning',w]), ...(e.gasError ? [['Gas error',e.gasError]] : []),
  ]);
  const tables = [summary,inputs,waste,capacity,gas,warnings];
  for (const table of tables) validateExportTable(table);
  return { kind: 'openenviro-engineering-results' as const, schemaVersion: RESULT_SCHEMA_VERSION, calculationBasis: EXPORT_BASIS, scenario, label:title, referenceBasis:basis, metrics:e.metrics, gasAvailable:e.gas!==null, warnings:e.warnings, tables };
}
export type EngineeringExport = ReturnType<typeof createEngineeringExport>;
export function validateExportTable(table: ExportTable) {
  if (!table.headers.length || table.headers.length > 16384 || table.rows.length > 1048575) throw new RangeError('Table dimensions exceed workbook limits');
  for (const row of [table.headers,...table.rows]) {
    if (row.length !== table.headers.length) throw new RangeError('Export row length differs from header');
    for (const cell of row) {
      if (typeof cell === 'number' && !Number.isFinite(cell)) throw new RangeError('Non-finite export value');
      if (typeof cell === 'string' && cell.length > 32767) throw new RangeError('Export text exceeds Excel cell limit');
      if (cell !== null && !['string','number','boolean'].includes(typeof cell)) throw new TypeError('Unsupported export cell');
    }
  }
}
// Protect spreadsheet consumers from formula injection, including leading spaces/control characters.
function csvCell(value: ExportCell) {
  if (value === null) return '';
  if (typeof value !== 'string') return String(value);
  const safe = /^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@]/u.test(value) || /^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g,'""') + '"';
}
export function encodeCsv(table: ExportTable) {
  validateExportTable(table);
  return '\ufeff' + [table.headers,...table.rows].map(r=>r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export function encodeEngineeringJson(data: EngineeringExport) {
  return JSON.stringify(data,null,2);
}
export function exportFilename(label: string, suffix: string) {
  const safe = label.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^A-Za-z0-9_-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'').slice(0,70) || 'city-scenario';
  return `openenviro-${safe}-reference-${suffix}`;
}
