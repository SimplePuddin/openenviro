/** M12.05: compare saved city inputs on one explicit screening basis.
 * No live lab state, storage writes, or duplicate engineering equations.
 * Fixed reference design is NOT a site-specific feasibility or LCA study.
 */
import { calculateCityScenario, type CityScenario } from './cityScenario.ts';
import { calculateLandfillCapacitySchedule } from './landfillCapacity.ts';
import { calculateLandfillGeometry } from './landfillGeometry.ts';
import { sakaryaLandfillScenario } from './landfillScenario.ts';
import { calculateGasScenario, sakaryaGasDefaults } from './gasScenario.ts';

/** Explicit model acceptance state, not a correction or a field validation claim.
 * Source: docs/models/landgem-reference.md and landgem-age-audit.md; EPA-600/R-05/047.
 * Update only with the matching independent scientific evidence and review.
 */
export const LANDGEM_REFERENCE_STATUS = 'OPEN_REFERENCE_DISCREPANCY' as const;
export const LANDGEM_REFERENCE_WARNING = 'OPEN_REFERENCE_DISCREPANCY: EPA LandGEM 3.02 Example 2 combined 2021 methane: published 27520000 m3/year; OpenEnviro 27381301.646 m3/year (-0.504%). The age-grid hypothesis explains published rounding under inferred assumptions; official workbook execution and field validation have not been established. Do not treat this as certified equivalence.';
export const GAS_POLICY_SCOPE_WARNING = 'Gas screening uses planned landfill tonnes and selected methane potential/composition assumptions; diversion rates do not automatically change remaining material chemistry. Each climate benefit is relative to its own no-collection baseline. Not a ranking of whole-system climate impacts.';

export function comparisonBasis() {
  const landfill=sakaryaLandfillScenario(), gas=sakaryaGasDefaults();
  return {version:1 as const, compactedDensity:landfill.compactedDensity, coverFraction:landfill.coverFraction,
    reserveFraction:landfill.reserveFraction, geometry:landfill.geometry, gas,
    collectionDelayYears:gas.collectionStartYear-gas.projection.startYear,
    collectionYearsAfterClosure:gas.collectionEndYear-gas.projection.endYear};
}
export function evaluateComparisonScenario(scenario: CityScenario) {
  const city=calculateCityScenario(scenario), basis=comparisonBasis();
  const geometry=calculateLandfillGeometry(basis.geometry);
  const capacity=calculateLandfillCapacitySchedule(city.schedule.rows.map(({year,annualLandfill})=>({year,annualLandfill,
    compactedDensity:basis.compactedDensity,coverFractionOfWasteVolume:basis.coverFraction})),
    {reserveFraction:basis.reserveFraction,availableAirspace:geometry.grossVolume});
  const warnings=[...city.warnings,LANDGEM_REFERENCE_WARNING,GAS_POLICY_SCOPE_WARNING];
  const collectionStartYear=city.schedule.startYear+basis.collectionDelayYears;
  const collectionEndYear=city.schedule.endYear+basis.collectionYearsAfterClosure;
  const gasEndYear=city.schedule.endYear+basis.gas.postClosureYears;
  // Keep valid city and capacity results even when the gas horizon is outside the model domain.
  let gas: ReturnType<typeof calculateGasScenario> | null=null;
  let gasError: string | null=null;
  try {
    if(gasEndYear>9999)throw new RangeError('The 50-year post-closure gas horizon exceeds year 9999.');
    gas=calculateGasScenario({...basis.gas,waste:city.labInputs.gas.waste,collectionStartYear,collectionEndYear});
    warnings.push(...gas.warnings);
  } catch(e) {gasError=e instanceof Error?e.message:String(e);warnings.push(`Gas results unavailable: ${gasError}`);}
  if(!capacity.capacityAdequate)warnings.push('Fixed reference landfill capacity is insufficient. Gas estimates use planned waste intake, not actual feasible acceptance.');
  else if(!capacity.targetAdequate)warnings.push('Fixed reference landfill fits the waste but does not meet the target reserve.');
  const d=city.design, t=city.schedule.totals;
  return {scenario:city.scenario,city,capacity,geometry,gas,gasError,collectionStartYear,collectionEndYear,gasEndYear,warnings,
    metrics:{population:d.population,dailyWaste:d.dailyGenerated,dailyRecycled:d.dailyRecycled,dailyCompostFeed:d.dailyCompostFeed,
      dailyLandfill:d.dailyLandfill,landfillShare:d.effectiveLandfillFraction===null?null:d.effectiveLandfillFraction*100,
      totalWaste:t.generated,totalLandfill:t.landfill,totalCompostRejects:t.compostReject,
      occupiedAirspace:capacity.occupiedVolume,targetAirspace:capacity.targetAirspace,
      capacityUtilization:capacity.occupiedVolume/geometry.grossVolume*100,
      peakGas:gas===null?null:(gas.gas.peak?.totalGasVolume??0),
      netElectricity:gas?.energy.totals.netElectricityMWh??null,
      emittedMethane:gas?.climate.totals.emittedMethaneTonnes??null,
      climateBenefit:gas?.climate.totals.netClimateBenefitTCO2e??null}};
}
export type ComparisonMetric=keyof ReturnType<typeof evaluateComparisonScenario>['metrics'];
type MetricBasis='design'|'operating'|'gas';
export const COMPARISON_METRICS: readonly {key:ComparisonMetric;label:string;unit:string;basis:MetricBasis}[]=[
  {key:'population',label:'Design population',unit:'persons',basis:'design'},
  {key:'dailyWaste',label:'Generated waste',unit:'t/day',basis:'design'},
  {key:'dailyRecycled',label:'Recycling',unit:'t/day',basis:'design'},
  {key:'dailyCompostFeed',label:'Compost feed',unit:'t/day',basis:'design'},
  {key:'dailyLandfill',label:'Final landfill feed',unit:'t/day',basis:'design'},
  {key:'landfillShare',label:'Final landfill share',unit:'%',basis:'design'},
  {key:'totalWaste',label:'Operating-period waste',unit:'t',basis:'operating'},
  {key:'totalLandfill',label:'Operating-period landfill waste',unit:'t',basis:'operating'},
  {key:'totalCompostRejects',label:'Operating-period compost rejects',unit:'t',basis:'operating'},
  {key:'occupiedAirspace',label:'Required occupied airspace',unit:'m³',basis:'operating'},
  {key:'targetAirspace',label:'Target airspace with reserve',unit:'m³',basis:'operating'},
  {key:'capacityUtilization',label:'Fixed landfill utilization',unit:'%',basis:'operating'},
  {key:'peakGas',label:'Peak total generated gas',unit:'m³/year',basis:'gas'},
  {key:'netElectricity',label:'Cumulative net electricity',unit:'MWh',basis:'gas'},
  {key:'emittedMethane',label:'Cumulative atmospheric methane',unit:'t CH₄',basis:'gas'},
  {key:'climateBenefit',label:'Cumulative modeled climate benefit',unit:'tCO₂e',basis:'gas'},
];
/** No percentages against zero, negative or unavailable baseline. */
export function comparisonDelta(a:number|null,b:number|null,comparable=true) {
  if(!comparable||a===null||b===null||!Number.isFinite(a)||!Number.isFinite(b))return {absolute:null,relativePercent:null};
  const absolute=b-a;
  if(!Number.isFinite(absolute))return {absolute:null,relativePercent:null};
  const relative=a>0?absolute/a*100:null;
  return {absolute,relativePercent:relative!==null&&Number.isFinite(relative)?relative:null};
}
export function compareCityScenarios(baseline: CityScenario, alternative: CityScenario) {
  const a=evaluateComparisonScenario(baseline),b=evaluateComparisonScenario(alternative);
  const ap=a.scenario.projection,bp=b.scenario.projection;
  const sameDesignYear=a.scenario.designYear===b.scenario.designYear;
  const sameOperatingBasis=ap.startYear===bp.startYear&&ap.endYear===bp.endYear&&ap.daysInYear===bp.daysInYear;
  const sameGasBasis=sameOperatingBasis&&a.gasEndYear===b.gasEndYear;
  const sameCity=a.scenario.city.name.toLocaleLowerCase('en-US')===b.scenario.city.name.toLocaleLowerCase('en-US')&&a.scenario.city.country.toLocaleLowerCase('en-US')===b.scenario.city.country.toLocaleLowerCase('en-US');
  const warnings:string[]=[LANDGEM_REFERENCE_WARNING,GAS_POLICY_SCOPE_WARNING];
  if(!sameCity)warnings.push('Different city identifiers: absolute values reflect city scale as well as management choices.');
  if(!sameDesignYear)warnings.push('Design years differ. Daily metrics are shown but their deltas are withheld.');
  if(!sameOperatingBasis)warnings.push('Operating periods or represented days differ. Operating-period and gas deltas are withheld.');
  warnings.push('Climate benefit is relative to each scenario’s own no-collection baseline; it is not a ranking of whole-system climate performance.');
  const rows=COMPARISON_METRICS.map(m=>{
    const comparable=m.basis==='design'?sameDesignYear:m.basis==='operating'?sameOperatingBasis:sameGasBasis;
    const av=a.metrics[m.key],bv=b.metrics[m.key];
    const delta=comparisonDelta(av,bv,comparable);
    // Percentage-valued metrics use percentage-point differences, not relative percent change.
    return {...m,baseline:av,alternative:bv,comparable,...delta,relativePercent:m.unit==='%'?null:delta.relativePercent};
  });
  return {baseline:a,alternative:b,sameCity,sameDesignYear,sameOperatingBasis,sameGasBasis,rows,warnings};
}
