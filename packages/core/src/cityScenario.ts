/** M12.01: canonical, versioned shared city inputs.
 *  Units: people, kg/person/day, wet metric tonnes, fractions (not percentages).
 *  Module-specific engineering settings remain in their respective labs.
 *  The existing landfill waste engine owns the annual material flow equations.
 */
import { projectLandfillSchedule, type LandfillProjectionInput } from './landfillWaste.ts';
import { sakaryaLandfillScenario } from './landfillScenario.ts';

export const CITY_SCENARIO_SCHEMA_VERSION = 1 as const;
export const MAX_CITY_OPERATING_YEARS = 200;

export type CityScenario = {
  schemaVersion: typeof CITY_SCENARIO_SCHEMA_VERSION;
  id: string;
  name: string;
  city: { name: string; country: string };
  designYear: number;
  projection: Required<LandfillProjectionInput>;
  provenance: { origin: 'reference' | 'user-defined'; note: string };
};

type RecordValue = Record<string, unknown>;
function record(value: unknown, fields: readonly string[], label: string): RecordValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new TypeError(`${label} must be a plain object`);
  const r = value as RecordValue;
  if (Object.keys(r).some(key => !fields.includes(key)) || fields.some(key => !Object.prototype.hasOwnProperty.call(r, key))) {
    throw new TypeError(`${label} contains missing or unknown fields`);
  }
  return r;
}
function string(value: unknown, label: string, max: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string`);
  const s = value.trim();
  if ((!allowEmpty && s.length === 0) || s.length > max) throw new RangeError(`Invalid ${label} length`);
  return s;
}
function number(value: unknown, label: string, min: number, max = Number.MAX_VALUE): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} must be a finite number between ${min} and ${max}`);
  }
  return Object.is(value, -0) ? 0 : value;
}
function integer(value: unknown, label: string, min: number, max: number): number {
  const n = number(value, label, min, max);
  if (!Number.isSafeInteger(n)) throw new RangeError(`${label} must be an integer`);
  return n;
}

/** Validate structure and normalize to an independent plain data object. */
function readScenario(value: unknown): CityScenario {
  const r = record(value, ['schemaVersion', 'id', 'name', 'city', 'designYear', 'projection', 'provenance'], 'City scenario');
  if (r.schemaVersion !== CITY_SCENARIO_SCHEMA_VERSION) throw new RangeError('Unsupported city scenario schema version');
  const id = string(r.id, 'scenario id', 80);
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) throw new RangeError('Scenario id must contain only ASCII letters, digits, hyphens or underscores, starting with a letter or digit');
  const city = record(r.city, ['name', 'country'], 'City');
  const provenance = record(r.provenance, ['origin', 'note'], 'Provenance');
  if (provenance.origin !== 'reference' && provenance.origin !== 'user-defined') throw new RangeError('Unknown scenario origin');
  const p = record(r.projection, ['baseYear', 'basePopulation', 'annualPopulationGrowth', 'startYear', 'endYear', 'baseWasteRate', 'annualWasteRateGrowth', 'recyclingFraction', 'compostFractionOfResidual', 'compostRejectFraction', 'daysInYear'], 'Projection');
  const projection: Required<LandfillProjectionInput> = {
    baseYear: integer(p.baseYear, 'Reference year', 1, 9999),
    basePopulation: number(p.basePopulation, 'Reference population', 0),
    annualPopulationGrowth: number(p.annualPopulationGrowth, 'Population growth fraction', -1),
    startYear: integer(p.startYear, 'First operating year', 1, 9999),
    endYear: integer(p.endYear, 'Last operating year', 1, 9999),
    baseWasteRate: number(p.baseWasteRate, 'Reference waste rate', 0),
    annualWasteRateGrowth: number(p.annualWasteRateGrowth, 'Waste rate growth fraction', -1),
    recyclingFraction: number(p.recyclingFraction, 'Recycling fraction', 0, 1),
    compostFractionOfResidual: number(p.compostFractionOfResidual, 'Compost fraction of residual', 0, 1),
    compostRejectFraction: number(p.compostRejectFraction, 'Compost reject fraction of incoming allocated MSW', 0, 1),
    daysInYear: integer(p.daysInYear, 'Represented days per year', 1, 366),
  };
  if (projection.baseYear > projection.startYear || projection.startYear > projection.endYear) throw new RangeError('Require reference year <= first operating year <= last operating year');
  if (projection.endYear - projection.startYear + 1 > MAX_CITY_OPERATING_YEARS) throw new RangeError('City scenario supports up to 200 operating years');
  const designYear = integer(r.designYear, 'Design year', projection.startYear, projection.endYear);
  return {
    schemaVersion: CITY_SCENARIO_SCHEMA_VERSION, id,
    name: string(r.name, 'scenario name', 120),
    city: { name: string(city.name, 'city name', 120), country: string(city.country, 'country', 120) },
    designYear, projection,
    provenance: { origin: provenance.origin, note: string(provenance.note, 'provenance note', 2000, true) },
  };
}

/** Safe boundary for decoded JSON. Rejects unsupported versions and invalid projections. */
export function parseCityScenario(value: unknown): CityScenario {
  const scenario = readScenario(value);
  projectLandfillSchedule(scenario.projection);
  return scenario;
}

/** Reuse the same reference basis as Landfill Builder; do not mix rounded population presets. */
export function sakaryaCityScenario(): CityScenario {
  const p = sakaryaLandfillScenario().projection;
  return parseCityScenario({
    schemaVersion: CITY_SCENARIO_SCHEMA_VERSION,
    id: 'sakarya-reference', name: 'Sakarya 2031-2060',
    city: { name: 'Sakarya', country: 'T\u00fcrkiye' }, designYear: p.endYear,
    projection: { ...p, annualWasteRateGrowth: p.annualWasteRateGrowth ?? 0,
      compostRejectFraction: p.compostRejectFraction ?? 0, daysInYear: p.daysInYear ?? 365 },
    provenance: { origin: 'reference', note: 'ENVE307 Sakarya reference scenario; geometric population projection with report-specific annual growth. Planning assumptions, not observed future data.' },
  });
}

/** One source of truth for shared lab input snapshots. No module UI is changed. */
export function calculateCityScenario(value: CityScenario) {
  const scenario = readScenario(value);
  const schedule = projectLandfillSchedule(scenario.projection);
  const design = schedule.rows[scenario.designYear - schedule.startYear];
  // All outputs are newly allocated, with no references to caller-owned input objects.
  const warnings: string[] = [];
  if (scenario.projection.daysInYear !== 365) warnings.push('The annual waste schedule uses a nonstandard represented-day count; gas flow conversion still uses a nominal 8760-hour year.');
  if (scenario.projection.compostRejectFraction > 0) warnings.push('Compost rejects are a fraction of allocated incoming wet MSW, not of the conditioned mixture or final compost.');
  return {
    scenario, schedule, design, warnings,
    labInputs: {
      population: { referenceYear: scenario.projection.baseYear, referencePopulation: scenario.projection.basePopulation,
        annualGrowthFraction: scenario.projection.annualPopulationGrowth, designYear: design.year, projectedPopulation: design.population },
      waste: { population: design.population, wasteRate: design.wasteRate,
        recyclingFraction: design.recyclingFraction, compostFractionOfResidual: design.compostFractionOfResidual,
        referenceYear: design.year },
      fleet: { generatedWetTonnesPerDay: design.dailyGenerated, referenceYear: design.year },
      compost: { incomingWetTonnesPerDay: design.dailyCompostFeed, referenceYear: design.year },
      landfill: { ...scenario.projection },
      gas: { waste: schedule.rows.map(({year, annualLandfill}) => ({year, annualLandfill})) },
    },
  };
}
