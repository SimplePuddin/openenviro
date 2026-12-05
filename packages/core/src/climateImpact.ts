/** Landfill-gas climate screening, not an inventory or carbon-credit method.
 * IPCC AR6 WGI Table 7.15, 7 October 2025 errata, p.3:
 * https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_Errata.pdf
 * Original published 2021 factors are retained for reproducibility.
 * Biogenic CH4 only. Biogenic CO2 from decomposition, oxidation and
 * combustion is excluded; other emissions may be supplied separately.
 * Energy displacement is a separate counterfactual benefit, not a deduction
 * from the site's direct emissions. See GHG Protocol Guidelines for
 * Grid-Connected Electricity Projects, chapters 2 and 12.
 */
export const BIOGENIC_METHANE_GWP = Object.freeze({
  ar6Corrected2025: Object.freeze({ years20: 74.7, years100: 25.3 }),
  ar6Published2021: Object.freeze({ years20: 79.7, years100: 27.0 }),
});
export type ClimateAssumptions = {
  /** Density must match the reference conditions of the gas volume. */
  methaneDensityKgPerM3: number;
  /** kg CO2e/kg CH4, selected consistently for the whole comparison. */
  methaneGwp: number;
  /** Counterfactual displacement factors, not necessarily average grid intensity. */
  electricityDisplacementTCO2ePerMWh: number;
  heatDisplacementTCO2ePerMWh: number;
};
export const EXAMPLE_CLIMATE_ASSUMPTIONS: Readonly<ClimateAssumptions> = Object.freeze({
  methaneDensityKgPerM3: .716,
  methaneGwp: BIOGENIC_METHANE_GWP.ar6Corrected2025.years100,
  electricityDisplacementTCO2ePerMWh: .4,
  heatDisplacementTCO2ePerMWh: 0,
});
export type ClimateFlows = {
  generatedMethane: number;
  emittedMethane: number;
  baselineEmittedMethane: number;
  netElectricityMWh: number;
  usefulHeatMWh: number;
  /** Additional annual emissions, already in tCO2e on the same GWP basis.
   * Exclude methane already counted and avoided energy already credited. */
  additionalProjectTCO2e?: number;
  additionalBaselineTCO2e?: number;
};
function finite(v: number, label: string) {
  if (!Number.isFinite(v)) throw new RangeError(`${label} must be finite`);
  return v;
}
function nn(v: number, label: string) {
  if (finite(v, label) < 0) throw new RangeError(`${label} must be non-negative`);
  return v;
}
function validate(a: ClimateAssumptions) {
  if (nn(a.methaneDensityKgPerM3, 'Methane density') === 0) throw new RangeError('Methane density must be positive');
  if (nn(a.methaneGwp, 'Methane GWP') === 0) throw new RangeError('Methane GWP must be positive');
  nn(a.electricityDisplacementTCO2ePerMWh, 'Electricity displacement factor');
  nn(a.heatDisplacementTCO2ePerMWh, 'Heat displacement factor');
}
/** Baseline from M11.03/M11.04: same generation and cover oxidation,
 * no collection. User-provided other emissions are optional and distinct.
 * Negative reductions are deliberately retained. */
export function calculateClimateImpact(f: ClimateFlows, a: ClimateAssumptions) {
  validate(a);
  const generated = nn(f.generatedMethane, 'Generated methane');
  const bound = (v: number, label: string) => {
    nn(v,label);
    if (v > generated && v-generated > generated*(8*Number.EPSILON)) throw new RangeError('Methane emissions cannot exceed generated methane');
    return Math.min(v,generated);
  };
  const emitted = bound(f.emittedMethane, 'Emitted methane');
  const baseline = bound(f.baselineEmittedMethane, 'Baseline emitted methane');
  const electricity = nn(f.netElectricityMWh, 'Net electricity');
  const heat = nn(f.usefulHeatMWh, 'Useful heat');
  const additionalProjectTCO2e = nn(f.additionalProjectTCO2e ?? 0, 'Other project emissions');
  const additionalBaselineTCO2e = nn(f.additionalBaselineTCO2e ?? 0, 'Other baseline emissions');
  const mass = (v: number) => nn(v / 1000 * a.methaneDensityKgPerM3, 'Methane mass');
  const generatedMethaneTonnes = mass(generated);
  const emittedMethaneTonnes = mass(emitted);
  const baselineMethaneTonnes = mass(baseline);
  const avoidedMethaneTonnes = baselineMethaneTonnes - emittedMethaneTonnes;
  const directMethaneTCO2e = nn(emittedMethaneTonnes * a.methaneGwp, 'Direct methane CO2e');
  const baselineMethaneTCO2e = nn(baselineMethaneTonnes * a.methaneGwp, 'Baseline methane CO2e');
  const avoidedMethaneTCO2e = baselineMethaneTCO2e - directMethaneTCO2e;
  const electricityAvoidedTCO2e = nn(electricity * a.electricityDisplacementTCO2ePerMWh, 'Avoided electricity emissions');
  const heatAvoidedTCO2e = nn(heat * a.heatDisplacementTCO2ePerMWh, 'Avoided heat emissions');
  const avoidedEnergyTCO2e = nn(electricityAvoidedTCO2e + heatAvoidedTCO2e, 'Avoided energy emissions');
  const projectEmissionsTCO2e = nn(directMethaneTCO2e + additionalProjectTCO2e, 'Modeled project emissions');
  const baselineEmissionsTCO2e = nn(baselineMethaneTCO2e + additionalBaselineTCO2e, 'Modeled baseline emissions');
  const emissionsReductionTCO2e = baselineEmissionsTCO2e - projectEmissionsTCO2e;
  const netClimateBenefitTCO2e = finite(emissionsReductionTCO2e + avoidedEnergyTCO2e, 'Net climate benefit');
  return { generatedMethaneTonnes, emittedMethaneTonnes, baselineMethaneTonnes, avoidedMethaneTonnes,
    directMethaneTCO2e, baselineMethaneTCO2e, avoidedMethaneTCO2e,
    electricityAvoidedTCO2e, heatAvoidedTCO2e, avoidedEnergyTCO2e,
    additionalProjectTCO2e, additionalBaselineTCO2e, projectEmissionsTCO2e,
    baselineEmissionsTCO2e, emissionsReductionTCO2e, netClimateBenefitTCO2e,
    methaneReductionFraction: baseline > 0 ? (baseline-emitted)/baseline : null };
}
/** Direct structural compatibility with M11.04 projectEnergyRecovery rows.
 * Use adjustedManagement, never the pre-generator methane estimates. */
export type ClimateEnergyYear = {
  year: number;
  energy: { netElectricityMWh: number; usefulHeatMWh: number };
  adjustedManagement: { volumes: { generatedMethane: number; emittedMethane: number; baselineEmittedMethane: number } };
};
export type ClimateAnnualOverride = {
  year: number;
  /** Applies to this year only. GWP and density remain fixed across years. */
  electricityDisplacementTCO2ePerMWh?: number;
  heatDisplacementTCO2ePerMWh?: number;
  additionalProjectTCO2e?: number;
  additionalBaselineTCO2e?: number;
};
export type ClimateProjectionInput = {
  energy: readonly ClimateEnergyYear[];
  assumptions: ClimateAssumptions;
  annualOverrides?: readonly ClimateAnnualOverride[];
};
export function projectClimateImpact({energy, assumptions, annualOverrides = []}: ClimateProjectionInput) {
  validate(assumptions);
  if (!energy.length || energy.length > 9999) throw new RangeError('Provide a non-empty annual energy schedule');
  energy.forEach((r,i) => {
    if (!Number.isSafeInteger(r.year) || r.year < 1 || r.year > 9999 || (i > 0 && r.year !== energy[i-1].year + 1)) throw new RangeError('Energy years must be consecutive and chronological');
  });
  const overrides = new Map<number, ClimateAnnualOverride>();
  for (const o of annualOverrides) {
    if (!Number.isSafeInteger(o.year) || o.year < energy[0].year || o.year > energy[energy.length-1].year || overrides.has(o.year)) throw new RangeError('Override year must be unique and within projection');
    overrides.set(o.year,o);
  }
  const {methaneReductionFraction: _ratio, ...totals} = calculateClimateImpact({generatedMethane:0,emittedMethane:0,baselineEmittedMethane:0,netElectricityMWh:0,usefulHeatMWh:0}, assumptions);
  const keys = Object.keys(totals) as (keyof typeof totals)[];
  const rows = energy.map(r => {
    const o = overrides.get(r.year);
    const effectiveAssumptions = {...assumptions,
      electricityDisplacementTCO2ePerMWh: o?.electricityDisplacementTCO2ePerMWh ?? assumptions.electricityDisplacementTCO2ePerMWh,
      heatDisplacementTCO2ePerMWh: o?.heatDisplacementTCO2ePerMWh ?? assumptions.heatDisplacementTCO2ePerMWh};
    const result = calculateClimateImpact({...r.adjustedManagement.volumes,
      netElectricityMWh:r.energy.netElectricityMWh, usefulHeatMWh:r.energy.usefulHeatMWh,
      additionalProjectTCO2e:o?.additionalProjectTCO2e, additionalBaselineTCO2e:o?.additionalBaselineTCO2e},effectiveAssumptions);
    for(const key of keys) totals[key] = finite(totals[key]+result[key], `Cumulative ${key}`);
    return {year:r.year,...result,effectiveAssumptions,cumulativeNetClimateBenefitTCO2e:totals.netClimateBenefitTCO2e};
  });
  const peak = rows.reduce((best,r)=>r.netClimateBenefitTCO2e>best.netClimateBenefitTCO2e?r:best);
  return { rows, totals: {...totals, methaneReductionFraction: totals.baselineMethaneTonnes>0?totals.avoidedMethaneTonnes/totals.baselineMethaneTonnes:null}, peakBenefit:peak.netClimateBenefitTCO2e>0?peak:null };
}
/** One-at-a-time or combined accounting sensitivity over the same physical
 * gas/energy schedule. Recompute upstream engines to vary physical inputs. */
export function compareClimateScenarios(energy: readonly ClimateEnergyYear[], scenarios: readonly {name:string; assumptions:ClimateAssumptions; annualOverrides?:readonly ClimateAnnualOverride[]}[]) {
  if (!scenarios.length || scenarios.length > 100) throw new RangeError('Provide 1 to 100 sensitivity scenarios');
  const names = new Set<string>();
  return scenarios.map(s=>{
    const name=s.name.trim();
    if (!name || names.has(name)) throw new RangeError('Scenario names must be non-empty and unique');
    names.add(name);
    const p=projectClimateImpact({energy,assumptions:s.assumptions,annualOverrides:s.annualOverrides});
    return {name,assumptions:{...s.assumptions},totals:p.totals,peakBenefitYear:p.peakBenefit?.year??null};
  });
}
