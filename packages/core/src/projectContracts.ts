/** Internal versioned metadata for the first guided project slice. No SDK API changes. */
export const PROJECT_CONTRACT_VERSION = 1 as const;
export type ParameterSpec = Readonly<{
  id: string; unit: 'year' | 'person' | 'fraction/year' | 'kg/person/day' | 'fraction' | 'day/year';
  minimum: number; maximum: number; integer: boolean; description: string; affects: readonly string[];
}>;
const annual = Object.freeze(['annual-waste-v1'] as const);
const spec = (id: string, unit: ParameterSpec['unit'], minimum: number, maximum: number, integer: boolean, description: string): ParameterSpec =>
  Object.freeze({id,unit,minimum,maximum,integer,description,affects:annual});
export const PROJECT_PARAMETERS = Object.freeze({
  baseYear: spec('population.base-year','year',1,9999,true,'Calendar year of the base population and waste rate.'),
  basePopulation: spec('population.base','person',0,Number.MAX_SAFE_INTEGER,true,'Starting population; a whole count in a new project.'),
  annualPopulationGrowth: spec('population.growth','fraction/year',-1,Number.MAX_VALUE,false,'Annual geometric change; 0.02 means 2% per year.'),
  startYear: spec('schedule.start-year','year',1,9999,true,'First represented operating year, inclusive.'),
  endYear: spec('schedule.end-year','year',1,9999,true,'Last represented operating year, inclusive.'),
  designYear: spec('schedule.design-year','year',1,9999,true,'Year selected for daily design indicators.'),
  baseWasteRate: spec('waste.rate','kg/person/day',0,Number.MAX_VALUE,false,'Base wet municipal waste per person per day.'),
  annualWasteRateGrowth: spec('waste.rate-growth','fraction/year',-1,Number.MAX_VALUE,false,'Annual geometric change in per-person waste.'),
  recyclingFraction: spec('waste.recycling','fraction',0,1,false,'Recycling fraction of generated wet waste.'),
  compostFractionOfResidual: spec('waste.compost-residual','fraction',0,1,false,'Compost feed fraction of residual after recycling.'),
  compostRejectFraction: spec('waste.compost-reject','fraction',0,1,false,'Reject fraction of incoming allocated wet waste, not finished compost.'),
  daysInYear: spec('schedule.days','day/year',1,366,true,'Represented days for annual mass; not the gas hour convention.'),
});
export type ProjectParameter = keyof typeof PROJECT_PARAMETERS;
export const PROJECT_PARAMETER_KEYS = Object.freeze(Object.keys(PROJECT_PARAMETERS) as ProjectParameter[]);
export const MODEL_CONTRACTS = Object.freeze([
  Object.freeze({id:'population-two-observation-v1',typescript:'population.ts:projectPopulation',python:'population.py:project_population',inputs:Object.freeze(['historical year','historical population','base year','base population','target year']),units:Object.freeze(['year','person','year','person','year']),outputs:Object.freeze(['arithmetic:person','geometric:person','arithmeticGrowth:person/year','geometricGrowth:fraction/year']),limitations:'Both source engines require positive safe-integer observations and calendar years 1–9999. Projected results are unrounded. Not field validation.'}),
  Object.freeze({id:'daily-waste-v1',typescript:'waste.ts:dailyWaste',python:'waste.py:daily_waste',inputs:Object.freeze(['population','waste rate']),units:Object.freeze(['person','kg/person/day']),outputs:Object.freeze(['daily waste:metric tonne/day']),limitations:'Finite nonnegative common domain; Python rejects overflowing results. Distinct evaluation order from annual model.'}),
  Object.freeze({id:'annual-waste-v1',typescript:'landfillWaste.ts:projectLandfillSchedule',python:'annual_waste.py:project_landfill_schedule',inputs:Object.freeze(PROJECT_PARAMETER_KEYS.filter(k=>k!=='designYear').map(k=>PROJECT_PARAMETERS[k].id)),units:Object.freeze(PROJECT_PARAMETER_KEYS.filter(k=>k!=='designYear').map(k=>PROJECT_PARAMETERS[k].unit)),outputs:Object.freeze(['daily generated:metric tonne/day','annual landfill:metric tonne/year','cumulative landfill:metric tonne']),limitations:'Constant geometric growth, inclusive operating years, nominal represented days; not a facility or field calibration.'}),
]);
export function validateProjectParameter(key: ProjectParameter, value: unknown): value is number {
  const s=PROJECT_PARAMETERS[key];
  return typeof value==='number' && Number.isFinite(value) && value>=s.minimum && value<=s.maximum && (!s.integer||Number.isSafeInteger(value));
}
