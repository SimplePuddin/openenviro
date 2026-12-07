/** A04: deterministic one-at-a-time screening of the existing gas scenario.
 * No new solver, probability distribution, calibration or saved-scenario mutation.
 */
import { calculateGasScenario, type GasScenarioInput } from '../../../packages/core/src/gasScenario.ts';

export const sensitivityMetrics = ['annualMethane', 'peakMethane', 'cumulativeMethane', 'annualElectricity', 'annualClimate'] as const;
export type SensitivityMetric = typeof sensitivityMetrics[number];
export type SensitivityParameter = 'decayRate' | 'methanePotential' | 'wasteMass' | 'collection' | 'moisture' | 'biodegradation';
export type SensitivityPoint = { value: number | null; clipped: boolean };
export type SensitivityRow = { parameter: SensitivityParameter; low: SensitivityPoint; high: SensitivityPoint; impact: number | null };
export type SensitivityReport = { year: number; metric: SensitivityMetric; percent: number; mode: GasScenarioInput['potentialMode']; baseline: number; rows: SensitivityRow[] };
type Scenario = ReturnType<typeof calculateGasScenario>;

function output(result: Scenario, year: number, metric: SensitivityMetric) {
  const row = result.rows.find(r => r.year === year);
  if (!row) throw new RangeError('Sensitivity year outside the simulated schedule');
  const value = metric === 'annualMethane' ? row.gas.methaneVolume
    : metric === 'peakMethane' ? result.gas.peak?.methaneVolume ?? 0
    : metric === 'cumulativeMethane' ? result.gas.cumulativeMethaneVolume
    : metric === 'annualElectricity' ? row.energy.netElectricityMWh
    : row.climate.netClimateBenefitTCO2e;
  if (!Number.isFinite(value)) throw new RangeError('Non-finite sensitivity output');
  return value;
}

export function sensitivityParameters(mode: GasScenarioInput['potentialMode']): SensitivityParameter[] {
  if (mode === 'manual') return ['decayRate', 'methanePotential', 'wasteMass', 'collection'];
  if (mode === 'buswell') return ['decayRate', 'wasteMass', 'collection', 'moisture', 'biodegradation'];
  throw new RangeError('Invalid sensitivity mode');
}

/** Changes a single scalar or one explicitly grouped sample assumption. */
export function perturbGasInput(input: GasScenarioInput, parameter: SensitivityParameter, factor: number) {
  if (!Number.isFinite(factor) || factor < 0 || factor > 2 || !sensitivityParameters(input.potentialMode).includes(parameter)) {
    throw new RangeError('Invalid sensitivity perturbation');
  }
  let clipped = false;
  const bound = (value: number) => {
    const scaled = value * factor;
    if (scaled > 1) clipped = true;
    return Math.min(1, scaled);
  };
  let changed: GasScenarioInput;
  switch (parameter) {
    case 'decayRate': changed = { ...input, decayRate: input.decayRate * factor }; break;
    case 'methanePotential': changed = { ...input, methanePotential: input.methanePotential * factor }; break;
    case 'wasteMass': changed = { ...input, waste: input.waste.map(w => ({ ...w, annualLandfill: w.annualLandfill * factor })) }; break;
    case 'collection': changed = { ...input, management: { ...input.management, collectionFraction: bound(input.management.collectionFraction) } }; break;
    case 'moisture': changed = { ...input, materials: input.materials.map(m => ({ ...m, moistureFraction: bound(m.moistureFraction) })) }; break;
    case 'biodegradation': changed = { ...input, materials: input.materials.map(m => ({ ...m, biodegradationFraction: bound(m.biodegradationFraction) })) }; break;
  }
  return { input: changed, clipped };
}

export function analyzeGasSensitivity(input: GasScenarioInput, year: number, metric: SensitivityMetric, percent: number): SensitivityReport {
  if (!Number.isInteger(year) || !sensitivityMetrics.includes(metric) || !Number.isFinite(percent) || percent <= 0 || percent > 100) {
    throw new RangeError('Invalid sensitivity analysis request');
  }
  const baseline = output(calculateGasScenario(input), year, metric);
  const evaluate = (parameter: SensitivityParameter, factor: number): SensitivityPoint => {
    const p = perturbGasInput(input, parameter, factor);
    try { return { value: output(calculateGasScenario(p.input), year, metric), clipped: p.clipped }; }
    catch (error) {
      // Invalid endpoint is explicitly unavailable, never silently replaced with zero.
      if (!(error instanceof RangeError)) throw error;
      return { value: null, clipped: p.clipped };
    }
  };
  const rows = sensitivityParameters(input.potentialMode).map(parameter => {
    const low = evaluate(parameter, 1 - percent / 100), high = evaluate(parameter, 1 + percent / 100);
    const span = low.value === null || high.value === null ? null : Math.max(low.value, high.value, baseline) - Math.min(low.value, high.value, baseline);
    return { parameter, low, high, impact: span !== null && Number.isFinite(span) ? span : null };
  });
  // Null/unavailable values rank last; do not imply that they have zero effect.
  rows.sort((a, b) => a.impact === b.impact ? 0 : a.impact === null ? 1 : b.impact === null ? -1 : b.impact - a.impact);
  return { year, metric, percent, mode: input.potentialMode, baseline, rows };
}

/** Shared axis centered at baseline; scaled before subtraction to avoid overflow. */
export function sensitivityAxis(report: SensitivityReport) {
  const values = [report.baseline, ...report.rows.flatMap(r => [r.low.value, r.high.value]).filter((v): v is number => v !== null)];
  const scale = Math.max(...values.map(Math.abs), Number.MIN_VALUE);
  const base = report.baseline / scale;
  const radius = Math.max(...values.map(v => Math.abs(v / scale - base)));
  return (value: number) => radius === 0 ? 50 : Math.max(0, Math.min(100, 50 + 50 * (value / scale - base) / radius));
}

export function sensitivityUnit(metric: SensitivityMetric) {
  return metric === 'annualElectricity' ? 'MWh/year' : metric === 'annualClimate' ? 'tCO2e/year' : metric === 'cumulativeMethane' ? 'm3 CH4' : 'm3 CH4/year';
}

/** Only fixed identifiers and finite numeric values, no user-supplied text/formulas. */
export function sensitivityCsv(report: SensitivityReport) {
  const header = 'year,metric,unit,mode,relative_percent,parameter,baseline,low_output,high_output,low_clipped,high_clipped,span,status';
  const lines = report.rows.map(r => [report.year, report.metric, sensitivityUnit(report.metric), report.mode, report.percent, r.parameter, report.baseline,
    r.low.value ?? '', r.high.value ?? '', r.low.clipped, r.high.clipped, r.impact ?? '', r.low.value === null || r.high.value === null ? 'endpoint_unavailable' : r.impact === null ? 'span_unavailable' : 'ok'].join(','));
  return [header, ...lines].join('\r\n') + '\r\n';
}

/** Reproducibility snapshot: no account metadata, timestamps, or remote requests. */
export function sensitivityJson(input: GasScenarioInput, report: SensitivityReport) {
  return JSON.stringify({schema: 'openenviro-gas-sensitivity-v1', method: 'deterministic-one-at-a-time-relative',
    referenceStatus: 'OPEN_REFERENCE_DISCREPANCY', engineBaseline: 'c77900a31798a8c1dc73d5dd25ad78093137fa2bd48502b93b20738a24c55d27',
    unit: sensitivityUnit(report.metric), input, report}, null, 2) + '\n';
}
