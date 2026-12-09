/** Explicit MRF alternative. Existing city, landfill, gas and water baselines are unchanged. */
import { projectLandfillSchedule, type LandfillProjectionInput } from './landfillWaste.ts';
import { calculateLandfillCapacitySchedule } from './landfillCapacity.ts';
import { calculateLandfillSizing } from './landfillSizing.ts';
import { calculateLandfillGeometry, calculateLandfillLifts } from './landfillGeometry.ts';
import { calculateLandfillPhases, landfillPhaseEndYears } from './landfillPhases.ts';
import type { EngineeringLandfillSettings } from './engineeringProject.ts';
import type { MaterialSettings } from './materialCharacterization.ts';
import { mrfFail, mrfFinite, mrfFiniteResult, mrfNumber, mrfObject, mrfRows, mrfText } from './mrfProjectValidation.ts';

export const MRF_ANNUAL_ASSUMPTION = 'repeat-declared-composition-and-hours-per-day' as const;
export type MrfTerminalDestination = 'landfill' | 'external';
export type MrfLandfillLinkSettings = {
  startYear: number | null; endYear: number | null;
  assumption: typeof MRF_ANNUAL_ASSUMPTION | null;
  routes: { key: string; destination: MrfTerminalDestination | null }[];
  citation: string; note: string;
};
export type MrfAnnualContext = {
  material: MaterialSettings;
  projection: Required<LandfillProjectionInput>;
  landfill: EngineeringLandfillSettings;
};
/** Only a freshly executed MRF engine adapter supplies these period quantities. */
export type MrfAnnualProcess = {
  inputWetMass: number;
  terminalStreams: { key: string; category: 'product' | 'reject' | 'bypass' | 'other'; wetMass: number }[];
  massBalanceError: number;
};
export type MrfAnnualRow = {
  year: number; representedDays: number; applied: boolean;
  annualGenerated: number; baselineRecycled: number; baselineCompostRetained: number;
  baselineLandfill: number; selectedInput: number;
  productOutput: number; rejectOutput: number; bypassOutput: number; otherOutput: number;
  landfillOutput: number; externalOutput: number; alternativeLandfill: number;
  municipalBalanceError: number; mrfBalanceError: number;
  terminalMasses: number[];
};
export type MrfLandfillDesign = ReturnType<typeof landfillDesign>;
export type MrfLandfillAlternative = {
  assumption: typeof MRF_ANNUAL_ASSUMPTION;
  source: { stream: 'municipal.directLandfill'; share: number; startYear: number; endYear: number };
  terminalKeys: string[]; destinations: MrfTerminalDestination[];
  rows: MrfAnnualRow[];
  totals: { generated: number; baselineLandfill: number; selectedInput: number; productOutput: number; rejectOutput: number; bypassOutput: number; otherOutput: number; landfillOutput: number; externalOutput: number; alternativeLandfill: number };
  baseline: MrfLandfillDesign; alternative: MrfLandfillDesign;
  delta: { landfillMass: number; occupiedVolume: number; targetAirspace: number; siteArea: number };
  warnings: string[];
};

export function parseMrfLandfillLink(value: unknown): MrfLandfillLinkSettings | null {
  if (value === null) return null;
  const row = mrfObject(value, ['startYear', 'endYear', 'assumption', 'routes', 'citation', 'note'], 'Annual landfill link');
  if (row.assumption !== null && row.assumption !== MRF_ANNUAL_ASSUMPTION) return mrfFail('Unsupported annual assumption');
  return {
    startYear: mrfNumber(row.startYear, 'First MRF year'), endYear: mrfNumber(row.endYear, 'Last MRF year'),
    assumption: row.assumption as MrfLandfillLinkSettings['assumption'],
    routes: mrfRows(row.routes, 81, 'Terminal destinations').map(value => {
      const route = mrfObject(value, ['key', 'destination'], 'Terminal destination');
      if (route.destination !== null && route.destination !== 'landfill' && route.destination !== 'external') return mrfFail('Explicit landfill or external destination required');
      return { key: mrfText(route.key, 2048, 'Terminal stream key'), destination: route.destination };
    }),
    citation: mrfText(row.citation, 2000, 'Annual assumption citation'), note: mrfText(row.note, 2000, 'Annual assumption note'),
  };
}

function landfillDesign(settings: EngineeringLandfillSettings, annual: readonly { year: number; annualLandfill: number }[]) {
  if (settings.sizingMode !== 'manual' && settings.sizingMode !== 'automatic') return mrfFail('Unknown landfill sizing mode');
  if (!Number.isFinite(settings.liftHeight) || settings.liftHeight <= 0) return mrfFail('A positive lift height is required');
  const inputs = annual.map(row => ({ ...row, compactedDensity: settings.compactedDensity, coverFractionOfWasteVolume: settings.coverFraction }));
  const demand = calculateLandfillCapacitySchedule(inputs, { reserveFraction: settings.reserveFraction });
  const automatic = calculateLandfillSizing({ occupiedVolume: demand.occupiedVolume, height: settings.geometry.height,
    sideSlope: settings.geometry.sideSlope, aspectRatio: settings.aspectRatio, reserveFraction: settings.reserveFraction,
    supportAreaFraction: settings.geometry.supportAreaFraction, dimensionIncrement: settings.dimensionIncrement, maxSiteArea: settings.maxSiteArea });
  const geometry = settings.sizingMode === 'automatic' ? automatic.geometry : calculateLandfillGeometry(settings.geometry);
  const capacity = calculateLandfillCapacitySchedule(inputs, { reserveFraction: settings.reserveFraction, availableAirspace: geometry?.grossVolume ?? 0 });
  const lifts = geometry ? calculateLandfillLifts(geometry, settings.liftHeight) : null;
  const phaseEndYears = landfillPhaseEndYears(annual[0].year, annual.at(-1)!.year, settings.yearsPerPhase);
  const plan = geometry ? calculateLandfillPhases(geometry, capacity.rows, { phaseEndYears, targetReserveFraction: settings.reserveFraction }) : null;
  const totalSiteArea = geometry?.totalSiteArea ?? 0;
  return { capacity, automatic, geometry, lifts, plan, totalSiteArea, siteAreaAdequate: totalSiteArea <= settings.maxSiteArea };
}
const nonnegative = (value: number, label: string) => { mrfFinite(value, label); if (value < 0) return mrfFail(label + ' must be nonnegative'); return value; };
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-7 + 1e-10 * Math.max(Math.abs(a), Math.abs(b));

/** The callback must call the actual process for each year's explicit source.
 * No design-day output is scaled into a new year's capacity-constrained answer. */
export function calculateMrfLandfillAlternative(
  value: MrfLandfillLinkSettings,
  context: MrfAnnualContext,
  runAnnualPeriod: (year: number, representedDays: number, dailyDirectLandfill: number) => MrfAnnualProcess,
): MrfLandfillAlternative {
  const settings = parseMrfLandfillLink(value)!;
  const load = context.material.physical.load;
  if (load.stream !== 'municipal.directLandfill') return mrfFail('Only an explicit direct-landfill source can replace this municipal branch');
  if (settings.assumption !== MRF_ANNUAL_ASSUMPTION || settings.startYear === null || settings.endYear === null) return mrfFail('Explicit annual range and repeat assumption are required');
  if (!Number.isSafeInteger(settings.startYear) || !Number.isSafeInteger(settings.endYear) || settings.startYear > settings.endYear) return mrfFail('Invalid annual application range');
  for (const key of ['baseYear', 'basePopulation', 'annualPopulationGrowth', 'startYear', 'endYear', 'baseWasteRate', 'annualWasteRateGrowth', 'recyclingFraction', 'compostFractionOfResidual', 'compostRejectFraction', 'daysInYear'] as const) mrfFinite(context.projection[key], 'Explicit projection ' + key);
  const schedule = projectLandfillSchedule(context.projection);
  if (schedule.rows.length > 200 || settings.startYear < schedule.startYear || settings.endYear > schedule.endYear) return mrfFail('Annual application must lie within the bounded city schedule');
  nonnegative(load.share, 'Source share'); if (load.share > 1) return mrfFail('Source share exceeds one');
  const destinations = new Map<string, MrfTerminalDestination>();
  for (const route of settings.routes) { if (route.destination === null) return mrfFail('Missing terminal destination'); if (destinations.has(route.key)) return mrfFail('Duplicate terminal destination'); destinations.set(route.key, route.destination); }
  let terminalKeys: string[] | null = null;
  const rows: MrfAnnualRow[] = schedule.rows.map(row => {
    const applied = row.year >= settings.startYear! && row.year <= settings.endYear!;
    const result: MrfAnnualRow = { year: row.year, representedDays: row.daysInYear, applied,
      annualGenerated: row.annualGenerated, baselineRecycled: row.annualRecycled, baselineCompostRetained: row.annualCompostRetained,
      baselineLandfill: row.annualLandfill, selectedInput: 0, productOutput: 0, rejectOutput: 0, bypassOutput: 0, otherOutput: 0,
      landfillOutput: 0, externalOutput: 0, alternativeLandfill: row.annualLandfill, municipalBalanceError: row.annualMassBalanceError,
      mrfBalanceError: 0, terminalMasses: [] };
    if (!applied) return result;
    const process = runAnnualPeriod(row.year, row.daysInYear, row.dailyDirectLandfill);
    const expected = row.annualDirectLandfill * load.share;
    nonnegative(process.inputWetMass, 'Annual MRF input');
    if (!close(process.inputWetMass, expected) || process.inputWetMass > row.annualDirectLandfill + 1e-7) return mrfFail('MRF input does not equal the selected available municipal share');
    const keys = process.terminalStreams.map(stream => stream.key);
    if (!keys.length || keys.length > 81 || new Set(keys).size !== keys.length || keys.length !== destinations.size || keys.some(key => !destinations.has(key))) return mrfFail('Every actual terminal stream requires exactly one explicit destination');
    if (terminalKeys && JSON.stringify(terminalKeys) !== JSON.stringify(keys)) return mrfFail('Terminal identities changed between annual replays');
    terminalKeys = keys;
    result.selectedInput = expected;
    for (const stream of process.terminalStreams) {
      const mass = nonnegative(stream.wetMass, 'Annual terminal wet mass');
      const field = ({ product: 'productOutput', reject: 'rejectOutput', bypass: 'bypassOutput', other: 'otherOutput' } as const)[stream.category];
      if (!field) return mrfFail('Unknown terminal accounting category');
      result[field] += mass;
      result[destinations.get(stream.key) === 'landfill' ? 'landfillOutput' : 'externalOutput'] += mass;
      result.terminalMasses.push(mass);
    }
    result.mrfBalanceError = process.inputWetMass - result.landfillOutput - result.externalOutput;
    mrfFinite(process.massBalanceError, 'Core MRF mass balance residual');
    if (!close(process.inputWetMass, result.landfillOutput + result.externalOutput) || Math.abs(process.massBalanceError) > 1e-7 + 1e-10 * process.inputWetMass) return mrfFail('Annual MRF mass balance failed');
    result.alternativeLandfill = row.annualLandfill - expected + result.landfillOutput;
    nonnegative(result.alternativeLandfill, 'Alternative landfill intake');
    result.municipalBalanceError = ((row.annualGenerated - row.annualRecycled) - row.annualCompostRetained) - result.alternativeLandfill - result.externalOutput;
    if (!close(row.annualGenerated, row.annualRecycled + row.annualCompostRetained + result.alternativeLandfill + result.externalOutput)) return mrfFail('Alternative municipal mass balance failed');
    return result;
  });
  if (!terminalKeys) return mrfFail('No annual period was selected');
  const keys: string[] = terminalKeys;
  for (const row of rows) if (!row.applied) row.terminalMasses = keys.map(() => 0);
  const total = (key: keyof MrfAnnualRow) => rows.reduce((sum, row) => sum + (row[key] as number), 0);
  const totals = { generated: total('annualGenerated'), baselineLandfill: total('baselineLandfill'), selectedInput: total('selectedInput'),
    productOutput: total('productOutput'), rejectOutput: total('rejectOutput'), bypassOutput: total('bypassOutput'), otherOutput: total('otherOutput'),
    landfillOutput: total('landfillOutput'), externalOutput: total('externalOutput'), alternativeLandfill: total('alternativeLandfill') };
  const baseline = landfillDesign(context.landfill, rows.map(row => ({ year: row.year, annualLandfill: row.baselineLandfill })));
  const alternative = landfillDesign(context.landfill, rows.map(row => ({ year: row.year, annualLandfill: row.alternativeLandfill })));
  const result: MrfLandfillAlternative = { assumption: MRF_ANNUAL_ASSUMPTION,
    source: { stream: 'municipal.directLandfill', share: load.share, startYear: settings.startYear, endYear: settings.endYear },
    terminalKeys: keys, destinations: keys.map(key => destinations.get(key)!), rows, totals, baseline, alternative,
    delta: { landfillMass: alternative.capacity.totalLandfillMass - baseline.capacity.totalLandfillMass,
      occupiedVolume: alternative.capacity.occupiedVolume - baseline.capacity.occupiedVolume,
      targetAirspace: alternative.capacity.targetAirspace - baseline.capacity.targetAirspace,
      siteArea: alternative.totalSiteArea - baseline.totalSiteArea },
    warnings: ['EXPLICIT_REPEATED_MRF_COMPOSITION_AND_HOURS_PER_DAY', 'ALTERNATIVE_DOES_NOT_MUTATE_BASELINE',
      'EXTERNAL_MRF_OUTFLOWS_ARE_NOT_VERIFIED_RECYCLING', 'NO_AUTOMATIC_GAS_WATER_OR_CHEMISTRY_REBINDING', 'LANDFILL_STRESS_NOT_RECALCULATED', 'NO_AD_WTE_OR_RECIRCULATION_MODEL'],
  };
  mrfFiniteResult(result);
  return result;
}
