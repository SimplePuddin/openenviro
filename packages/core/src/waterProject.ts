/** Portable V6 water/leachate stages around an unchanged MaterialProject. */
import { parseMaterialProject, replayMaterialProject, type MaterialProject, type MaterialResult, type MaterialIssue } from './materialProject.ts';
import type { EngineeringProvenance } from './engineeringProject.ts';
import { calculateWaterBalance, calculateLeachateLoads, screenLeachateTreatment, LEACHATE_LIMITS,
  type WaterTimeStep, type WaterSurfaceState, type WaterBalanceInput, type WaterBalanceResult,
  type LeachateLoadsInput, type LeachateLoadsResult, type LeachateTreatmentInput, type LeachateTreatmentResult } from './leachate.ts';
import { waterObject, waterRows, waterNumber, waterText, waterId, waterFail, waterFiniteResult } from './waterProjectValidation.ts';
import { WATER_MODEL_ID, WATER_MODEL_FINGERPRINT } from './waterProjectIdentity.ts';
export { WATER_MODEL_ID, WATER_MODEL_FINGERPRINT, WATER_MODEL_SOURCES } from './waterProjectIdentity.ts';
export const WATER_SCOPE = 'connected-city-water-v1' as const;
export const WATER_STAGES = ['hydrology', 'quality', 'treatment'] as const;
export type WaterStage = typeof WATER_STAGES[number];
export type WaterProvenance = Record<WaterStage, EngineeringProvenance>;
export type WaterPeriodSettings = { year: number | null; month: number | null };
export type WaterAreaBinding = { kind: 'manual'; areaM2: number | null } | { kind: 'landfill-phase'; phase: number | null };
export const WATER_HYDROLOGY_NUMBERS = ['precipitationMm', 'runoffFraction', 'evapotranspirationDemandMm', 'externalWaterM3', 'storageCapacityM3', 'drainageFraction', 'collectionFraction'] as const;
export type WaterHydrologySurfaceSettings = { id: string; state: WaterSurfaceState; area: WaterAreaBinding } & Record<typeof WATER_HYDROLOGY_NUMBERS[number], number | null>;
export type WaterHydrologySettings = {
  timeStep: WaterTimeStep;
  surfaces: { id: string; initialStorageM3: number | null }[];
  periods: (WaterPeriodSettings & { surfaces: WaterHydrologySurfaceSettings[] })[];
};
export const WATER_QUALITY_SOURCES = ['hydrology.collected', 'hydrology.leakage', 'hydrology.drainage'] as const;
export type WaterQualitySource = typeof WATER_QUALITY_SOURCES[number];
export type WaterQualitySettings = {
  source: WaterQualitySource | null;
  periods: (WaterPeriodSettings & { pollutants: { id: string; concentrationMgL: number | null }[] })[];
};
export type WaterTreatmentSettings = {
  source: 'quality';
  periods: (WaterPeriodSettings & { capacityM3PerDay: number | null; operatingDays: number | null;
    waterRecoveryFraction: number | null; pollutants: { id: string; removalFraction: number | null; residualTransferFraction: number | null }[] })[];
};
export type WaterClimateMetadata = { kind: 'MEASURED' | 'PUBLISHED' | 'ASSUMPTION' | 'SYNTHETIC'; citation: string; location: string; periodOfRecord: string; retrievedAt: string; note: string };
export type WaterSettings = { hydrology: WaterHydrologySettings | null; quality: WaterQualitySettings | null; treatment: WaterTreatmentSettings | null; metadata: { climate: WaterClimateMetadata } };
export type WaterProject = { kind: 'openenviro-water-project'; schemaVersion: 1; model: { id: typeof WATER_MODEL_ID; fingerprint: string }; material: MaterialProject; provenance: WaterProvenance } & WaterSettings;
export type WaterIssue = { section: MaterialIssue['section'] | WaterStage; code: MaterialIssue['code'] | 'SOURCE_UNAVAILABLE' | 'CALENDAR_MISMATCH'; path?: string };
export type WaterAreaSource = { surfaceId: string; year: number; month: number | null; state: WaterSurfaceState; kind: WaterAreaBinding['kind']; areaM2: number; phase: number | null; phaseStartYear: number | null; phaseEndYear: number | null };
export type WaterPhaseArea = { phase: number; startYear: number; endYear: number; baseArea: number };
export type WaterStageResult = {
  hydrology: WaterBalanceResult; quality: LeachateLoadsResult | null; treatment: LeachateTreatmentResult | null;
  source: { areaBindings: WaterAreaSource[]; qualityFlowSource: WaterQualitySource | null; treatmentSource: 'quality' | null };
  warnings: string[];
};
export type WaterResult = WaterStageResult & { material: MaterialResult; designYear: number; representedDays: number };
export type WaterReplay = { status: 'READY' | 'MISSING_INPUT' | 'INVALID'; issues: WaterIssue[]; result: WaterResult | null };
export type WaterSettingsReplay = { status: 'READY' | 'MISSING_INPUT' | 'INVALID'; issues: WaterIssue[]; result: WaterStageResult | null };

const period = (row: Record<string, unknown>): WaterPeriodSettings => ({ year: waterNumber(row.year, 'Period year'), month: waterNumber(row.month, 'Period month') });
function numbers<K extends string>(row: Record<string, unknown>, fields: readonly K[]): Record<K, number | null> {
  return Object.fromEntries(fields.map(field => [field, waterNumber(row[field], field)])) as Record<K, number | null>;
}
function parseArea(value: unknown): WaterAreaBinding {
  if (!value || typeof value !== 'object') return waterFail('Area source is required');
  const descriptor = Object.getOwnPropertyDescriptor(value, 'kind');
  if (!descriptor || !('value' in descriptor)) return waterFail('Area source kind is required');
  if (descriptor.value === 'manual') {
    const row = waterObject(value, ['kind', 'areaM2'], 'Manual area');
    return { kind: 'manual', areaM2: waterNumber(row.areaM2, 'Manual area') };
  }
  const row = waterObject(value, ['kind', 'phase'], 'Landfill phase area');
  if (row.kind !== 'landfill-phase') return waterFail('Unknown area source');
  return { kind: 'landfill-phase', phase: waterNumber(row.phase, 'Landfill phase') };
}
function parseHydrology(value: unknown): WaterHydrologySettings | null {
  if (value === null) return null;
  const row = waterObject(value, ['timeStep', 'surfaces', 'periods'], 'Hydrology');
  if (row.timeStep !== 'monthly' && row.timeStep !== 'annual') return waterFail('Explicit monthly or annual time step required');
  const surfaces = waterRows(row.surfaces, LEACHATE_LIMITS.surfaces, 'Initial surfaces').map(value => {
    const surface = waterObject(value, ['id', 'initialStorageM3'], 'Initial surface');
    return { id: waterId(surface.id), initialStorageM3: waterNumber(surface.initialStorageM3, 'Initial storage') };
  });
  let cells = 0;
  const periods = waterRows(row.periods, LEACHATE_LIMITS.periods, 'Hydrology periods').map(value => {
    const p = waterObject(value, ['year', 'month', 'surfaces'], 'Hydrology period');
    const rows = waterRows(p.surfaces, LEACHATE_LIMITS.surfaces, 'Period surfaces');
    if ((cells += rows.length) > LEACHATE_LIMITS.cells) return waterFail('Hydrology cell limit exceeded');
    return { ...period(p), surfaces: rows.map((value): WaterHydrologySurfaceSettings => {
      const surface = waterObject(value, ['id', 'state', 'area', ...WATER_HYDROLOGY_NUMBERS], 'Water surface');
      if (surface.state !== 'active' && surface.state !== 'closed') return waterFail('Explicit active or closed surface state required');
      return { id: waterId(surface.id), state: surface.state, area: parseArea(surface.area), ...numbers(surface, WATER_HYDROLOGY_NUMBERS) };
    }) };
  });
  return { timeStep: row.timeStep, surfaces, periods };
}
function parseQuality(value: unknown): WaterQualitySettings | null {
  if (value === null) return null;
  const row = waterObject(value, ['source', 'periods'], 'Quality');
  if (row.source !== null && !WATER_QUALITY_SOURCES.includes(row.source as WaterQualitySource)) return waterFail('Explicit quality flow source required');
  let cells = 0;
  const periods = waterRows(row.periods, LEACHATE_LIMITS.periods, 'Quality periods').map(value => {
    const p = waterObject(value, ['year', 'month', 'pollutants'], 'Quality period');
    const pollutants = waterRows(p.pollutants, LEACHATE_LIMITS.pollutants, 'Concentrations');
    if ((cells += pollutants.length) > LEACHATE_LIMITS.cells) return waterFail('Quality cell limit exceeded');
    return { ...period(p), pollutants: pollutants.map(value => {
      const pollutant = waterObject(value, ['id', 'concentrationMgL'], 'Concentration');
      return { id: waterId(pollutant.id), concentrationMgL: waterNumber(pollutant.concentrationMgL, 'Concentration') };
    }) };
  });
  return { source: row.source as WaterQualitySource | null, periods };
}
function parseTreatment(value: unknown): WaterTreatmentSettings | null {
  if (value === null) return null;
  const row = waterObject(value, ['source', 'periods'], 'Treatment');
  if (row.source !== 'quality') return waterFail('Treatment requires explicit quality source');
  let cells = 0;
  const periods = waterRows(row.periods, LEACHATE_LIMITS.periods, 'Treatment periods').map(value => {
    const p = waterObject(value, ['year', 'month', 'capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction', 'pollutants'], 'Treatment period');
    const pollutants = waterRows(p.pollutants, LEACHATE_LIMITS.pollutants, 'Treatment pollutants');
    if ((cells += pollutants.length) > LEACHATE_LIMITS.cells) return waterFail('Treatment cell limit exceeded');
    return { ...period(p), ...numbers(p, ['capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction'] as const), pollutants: pollutants.map(value => {
      const pollutant = waterObject(value, ['id', 'removalFraction', 'residualTransferFraction'], 'Treatment pollutant');
      return { id: waterId(pollutant.id), ...numbers(pollutant, ['removalFraction', 'residualTransferFraction'] as const) };
    }) };
  });
  return { source: 'quality', periods };
}
/** Nullable numbers preserve missing active data. Null stages have distinct semantics. */
export function parseWaterSettings(value: unknown): WaterSettings {
  const row = waterObject(value, ['hydrology', 'quality', 'treatment', 'metadata'], 'Water settings');
  const metadata = waterObject(row.metadata, ['climate'], 'Metadata');
  const climate = waterObject(metadata.climate, ['kind', 'citation', 'location', 'periodOfRecord', 'retrievedAt', 'note'], 'Declared climate source');
  if (!['MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'].includes(climate.kind as string)) return waterFail('Unsupported climate source declaration');
  return { hydrology: parseHydrology(row.hydrology), quality: parseQuality(row.quality), treatment: parseTreatment(row.treatment), metadata: { climate: {
    kind: climate.kind as WaterClimateMetadata['kind'], citation: waterText(climate.citation, 2000, 'Climate citation'),
    location: waterText(climate.location, 240, 'Declared climate location'), periodOfRecord: waterText(climate.periodOfRecord, 240, 'Climate record period'),
    retrievedAt: waterText(climate.retrievedAt, 240, 'Climate retrieval date'), note: waterText(climate.note, 2000, 'Climate note'),
  } } };
}
/** Construct a canonical copy from supplied settings; this provides no example defaults. */
export const createWaterSettings = parseWaterSettings;
function provenance(value: unknown): EngineeringProvenance {
  const row = waterObject(value, ['status', 'note'], 'Stage provenance');
  if (row.status !== 'SYNTHETIC' && row.status !== 'HISTORICAL_REFERENCE' && row.status !== 'EDITED_ASSUMPTIONS') return waterFail('Unsupported stage source declaration');
  return { status: row.status, note: waterText(row.note, 2000, 'Provenance note') };
}
export function parseWaterProject(value: unknown): WaterProject {
  const row = waterObject(value, ['kind', 'schemaVersion', 'model', 'material', ...WATER_STAGES, 'metadata', 'provenance'], 'Document');
  if (row.kind !== 'openenviro-water-project' || row.schemaVersion !== 1) return waterFail('Unsupported document version');
  const model = waterObject(row.model, ['id', 'fingerprint'], 'Model');
  if (model.id !== WATER_MODEL_ID || model.fingerprint !== WATER_MODEL_FINGERPRINT) return waterFail('Unsupported numerical source identity');
  const p = waterObject(row.provenance, WATER_STAGES, 'Provenance groups');
  return { kind: 'openenviro-water-project', schemaVersion: 1, model: { id: WATER_MODEL_ID, fingerprint: WATER_MODEL_FINGERPRINT }, material: parseMaterialProject(row.material),
    ...parseWaterSettings({ hydrology: row.hydrology, quality: row.quality, treatment: row.treatment, metadata: row.metadata }),
    provenance: { hydrology: provenance(p.hydrology), quality: provenance(p.quality), treatment: provenance(p.treatment) } };
}
export function createWaterProject(material: MaterialProject, settings: WaterSettings, declarations: WaterProvenance): WaterProject {
  return parseWaterProject({ kind: 'openenviro-water-project', schemaVersion: 1, model: { id: WATER_MODEL_ID, fingerprint: WATER_MODEL_FINGERPRINT }, material, ...settings, provenance: declarations });
}
function blocked(status: 'MISSING_INPUT' | 'INVALID', section: WaterStage, code: WaterIssue['code'], path: string): WaterSettingsReplay {
  return { status, issues: [{ section, code, path }], result: null };
}
function missingPeriod(p: WaterPeriodSettings, timeStep: WaterTimeStep): boolean { return p.year === null || (timeStep === 'monthly' && p.month === null); }
function sameCalendar(a: readonly WaterPeriodSettings[], b: readonly WaterPeriodSettings[]): boolean { return a.length === b.length && a.every((p, i) => p.year === b[i].year && p.month === b[i].month); }
/** Only a selected phase's full base footprint is bound; no cover or coefficient is inferred. */
export function resolveWaterAreaBinding(binding: WaterAreaBinding, p: { year: number; month: number | null }, surfaceId: string, state: WaterSurfaceState, phaseRows: readonly WaterPhaseArea[] | null): WaterAreaSource {
  if (binding.kind === 'manual') {
    if (binding.areaM2 === null) return waterFail('Missing manual area');
    return { surfaceId, ...p, state, kind: 'manual', areaM2: binding.areaM2, phase: null, phaseStartYear: null, phaseEndYear: null };
  }
  if (!Number.isSafeInteger(binding.phase) || binding.phase! < 1) return waterFail('Invalid phase identifier');
  const row = phaseRows?.find(row => row.phase === binding.phase);
  if (!row) return waterFail('Selected landfill phase is unavailable');
  const start = row.startYear, end = row.endYear, area = row.baseArea;
  if (typeof start !== 'number' || typeof end !== 'number' || typeof area !== 'number' || !Number.isFinite(area)) return waterFail('Phase footprint is unavailable');
  if (state === 'active' ? p.year < start || p.year > end : p.year <= end) return waterFail('Selected phase/year does not match the explicit surface state');
  return { surfaceId, ...p, state, kind: 'landfill-phase', areaM2: area, phase: binding.phase, phaseStartYear: start, phaseEndYear: end };
}
/** Manual settings replay is independent of the city/material chain. A bound
 * phase receives only actual phase-plan rows; null never creates an area. */
export function replayWaterSettings(value: WaterSettings, phaseRows: readonly WaterPhaseArea[] | null = null): WaterSettingsReplay {
  const d = parseWaterSettings(value), h = d.hydrology;
  if (!h || !h.surfaces.length || !h.periods.length) return blocked('MISSING_INPUT', 'hydrology', 'MISSING_INPUT', 'hydrology');
  if (h.surfaces.some(s => s.initialStorageM3 === null) || h.periods.some(p => missingPeriod(p, h.timeStep) || !p.surfaces.length || p.surfaces.some(s => WATER_HYDROLOGY_NUMBERS.some(key => s[key] === null) || (s.area.kind === 'manual' ? s.area.areaM2 === null : s.area.phase === null)))) return blocked('MISSING_INPUT', 'hydrology', 'MISSING_INPUT', 'hydrology');
  if (phaseRows === null && h.periods.some(p => p.surfaces.some(s => s.area.kind === 'landfill-phase'))) return blocked('MISSING_INPUT', 'hydrology', 'SOURCE_UNAVAILABLE', 'hydrology.periods[].surfaces[].area');
  const areaBindings: WaterAreaSource[] = [];
  const selectedPhases = new Map<string, number>();
  let hydrology: WaterBalanceResult;
  let input: WaterBalanceInput;
  try {
    input = { timeStep: h.timeStep, surfaces: h.surfaces as WaterBalanceInput['surfaces'], periods: h.periods.map(p => {
      const phases = new Set<number>();
      return { year: p.year!, month: p.month, surfaces: p.surfaces.map(s => {
        const source = resolveWaterAreaBinding(s.area, { year: p.year!, month: p.month }, s.id, s.state, phaseRows);
        if (source.phase !== null) {
          if (phases.has(source.phase)) return waterFail('The same full phase footprint cannot be counted twice in a period');
          phases.add(source.phase);
          const previous = selectedPhases.get(s.id);
          if (previous !== undefined && previous !== source.phase) return waterFail('A persistent surface cannot silently move storage between phases');
          selectedPhases.set(s.id, source.phase);
        }
        areaBindings.push(source);
        const { area: _area, ...fields } = s;
        return { ...fields, areaM2: source.areaM2 } as WaterBalanceInput['periods'][number]['surfaces'][number];
      }) };
    }) };
  } catch { return blocked('INVALID', 'hydrology', 'SOURCE_UNAVAILABLE', 'hydrology.periods[].surfaces[].area'); }
  try { hydrology = calculateWaterBalance(input); }
  catch { return blocked('INVALID', 'hydrology', 'CALCULATION', 'hydrology'); }
  let quality: LeachateLoadsResult | null = null, treatment: LeachateTreatmentResult | null = null;
  if (d.treatment !== null && d.quality === null) return blocked('MISSING_INPUT', 'treatment', 'MISSING_INPUT', 'quality');
  if (d.quality !== null) {
    const q = d.quality;
    if (q.source === null || !q.periods.length || q.periods.some(p => missingPeriod(p, h.timeStep) || !p.pollutants.length || p.pollutants.some(c => c.concentrationMgL === null))) return blocked('MISSING_INPUT', 'quality', 'MISSING_INPUT', 'quality');
    if (!sameCalendar(h.periods, q.periods)) return blocked('INVALID', 'quality', 'CALENDAR_MISMATCH', 'quality.periods');
    const field = ({ 'hydrology.collected': 'collectedM3', 'hydrology.leakage': 'leakageM3', 'hydrology.drainage': 'drainageM3' } as const)[q.source];
    try { quality = calculateLeachateLoads({ timeStep: h.timeStep, periods: q.periods.map((p, index) => ({ year: p.year!, month: p.month, volumeM3: hydrology.rows[index][field], pollutants: p.pollutants })) } as LeachateLoadsInput); }
    catch { return blocked('INVALID', 'quality', 'CALCULATION', 'quality'); }
  }
  if (d.treatment !== null) {
    const t = d.treatment;
    if (!t.periods.length || t.periods.some(p => missingPeriod(p, h.timeStep) || p.capacityM3PerDay === null || p.operatingDays === null || p.waterRecoveryFraction === null || !p.pollutants.length || p.pollutants.some(c => c.removalFraction === null || c.residualTransferFraction === null))) return blocked('MISSING_INPUT', 'treatment', 'MISSING_INPUT', 'treatment');
    if (!sameCalendar(d.quality!.periods, t.periods)) return blocked('INVALID', 'treatment', 'CALENDAR_MISMATCH', 'treatment.periods');
    if (t.periods.some((p, i) => JSON.stringify(p.pollutants.map(c => c.id)) !== JSON.stringify(quality!.rows[i].pollutants.map(c => c.id)))) return blocked('INVALID', 'treatment', 'INVALID_INPUT', 'treatment.periods[].pollutants');
    try { treatment = screenLeachateTreatment({ timeStep: h.timeStep, periods: t.periods.map((p, index) => ({ ...p, year: p.year!, influentVolumeM3: quality!.rows[index].volumeM3, pollutants: p.pollutants.map((c, i) => ({ ...c, influentConcentrationMgL: quality!.rows[index].pollutants[i].concentrationMgL })) })) } as LeachateTreatmentInput); }
    catch { return blocked('INVALID', 'treatment', 'CALCULATION', 'treatment'); }
  }
  const warnings = ['CONCEPTUAL_WATER_BALANCE_NOT_HELP', 'DECLARED_CLIMATE_SOURCE_NOT_INDEPENDENTLY_VERIFIED', 'NO_DISCHARGE_OR_TREATMENT_APPROVAL', 'WATER_STAGES_DO_NOT_CHANGE_MUNICIPAL_MASS_OR_METHANE'];
  if (areaBindings.some(s => s.kind === 'manual')) warnings.push('MANUAL_CATCHMENT_AREAS_NOT_SPATIALLY_VERIFIED');
  if (d.metadata.climate.kind === 'PUBLISHED' && !d.metadata.climate.citation.trim()) warnings.push('PUBLISHED_CLIMATE_CITATION_MISSING');
  const result: WaterStageResult = { hydrology, quality, treatment, source: { areaBindings, qualityFlowSource: d.quality?.source ?? null, treatmentSource: d.treatment?.source ?? null }, warnings };
  try { waterFiniteResult(result); } catch { return blocked('INVALID', 'hydrology', 'CALCULATION', 'result'); }
  return { status: 'READY', issues: [], result };
}
export function replayWaterProject(value: WaterProject): WaterReplay {
  const document = parseWaterProject(value), base = replayMaterialProject(document.material);
  if (base.status !== 'READY') return { status: base.status, issues: base.issues.map(issue => ({ ...issue })), result: null };
  const table = base.result!.transport.operations.engineering.tables.phases;
  const phaseRows = table.rows.map(row => Object.fromEntries(['phase', 'startYear', 'endYear', 'baseArea'].map(key => [key, row[table.columns.indexOf(key)]])) as WaterPhaseArea);
  const replay = replayWaterSettings({ hydrology: document.hydrology, quality: document.quality, treatment: document.treatment, metadata: document.metadata }, phaseRows);
  if (replay.status !== 'READY') return { status: replay.status, issues: replay.issues, result: null };
  return { status: 'READY', issues: [], result: { material: base.result!, designYear: base.result!.designYear, representedDays: base.result!.representedDays, ...replay.result!, warnings: [...base.result!.warnings, ...replay.result!.warnings] } };
}
/** Explicit opt-in analytical teaching case, never applied by parse/replay. */
export function syntheticWaterSettings(): WaterSettings {
  return parseWaterSettings({
    hydrology: { timeStep: 'monthly', surfaces: [{ id: 'surface-1', initialStorageM3: 20 }, { id: 'surface-2', initialStorageM3: 0 }], periods: [{ year: 2024, month: 2, surfaces: [{
      id: 'surface-1', state: 'active', area: { kind: 'manual', areaM2: 1000 }, precipitationMm: 100,
      runoffFraction: 0.2, evapotranspirationDemandMm: 30, externalWaterM3: 10, storageCapacityM3: 40,
      drainageFraction: 0.25, collectionFraction: 0.8,
    }, { id: 'surface-2', state: 'closed', area: { kind: 'manual', areaM2: 500 }, precipitationMm: 100,
      runoffFraction: 0.5, evapotranspirationDemandMm: 20, externalWaterM3: 0, storageCapacityM3: 10, drainageFraction: 0.5, collectionFraction: 1,
    }] }, { year: 2024, month: 3, surfaces: [{ id: 'surface-1', state: 'active', area: { kind: 'manual', areaM2: 1000 }, precipitationMm: 60,
      runoffFraction: 0.2, evapotranspirationDemandMm: 20, externalWaterM3: 0, storageCapacityM3: 40, drainageFraction: 0.25, collectionFraction: 0.8,
    }, { id: 'surface-2', state: 'closed', area: { kind: 'manual', areaM2: 500 }, precipitationMm: 60,
      runoffFraction: 0.5, evapotranspirationDemandMm: 20, externalWaterM3: 0, storageCapacityM3: 10, drainageFraction: 0.5, collectionFraction: 1,
    }] }] },
    quality: { source: 'hydrology.collected', periods: [
      { year: 2024, month: 2, pollutants: [{ id: 'COD', concentrationMgL: 1000 }, { id: 'NH3-N', concentrationMgL: 100 }] },
      { year: 2024, month: 3, pollutants: [{ id: 'COD', concentrationMgL: 800 }, { id: 'NH3-N', concentrationMgL: 80 }] },
    ] },
    treatment: { source: 'quality', periods: [
      { year: 2024, month: 2, capacityM3PerDay: 1, operatingDays: 20, waterRecoveryFraction: 0.75,
        pollutants: [{ id: 'COD', removalFraction: 0.9, residualTransferFraction: 0.5 }, { id: 'NH3-N', removalFraction: 0.8, residualTransferFraction: 0.25 }] },
      { year: 2024, month: 3, capacityM3PerDay: 1, operatingDays: 25, waterRecoveryFraction: 0.75,
        pollutants: [{ id: 'COD', removalFraction: 0.9, residualTransferFraction: 0.5 }, { id: 'NH3-N', removalFraction: 0.8, residualTransferFraction: 0.25 }] },
    ] },
    metadata: { climate: { kind: 'SYNTHETIC', citation: 'Independent analytical teaching example; no observed climate dataset.',
      location: 'No real-world location', periodOfRecord: 'Synthetic February–March 2024', retrievedAt: '',
      note: 'Explicit demonstration only. Two manual catchments, two consecutive months, two supplied pollutant concentrations; no observed weather or field treatment performance.' } },
  });
}
