/** M12.02: atomic shared scenario updates, with independent lab drafts left untouched. */
import { calculateCityScenario, sakaryaCityScenario, type CityScenario } from './cityScenario.ts';
import type { LandfillProjectionInput } from './landfillWaste.ts';
import type { FleetLoadSnapshot } from './fleetServiceLoad.ts';
import type { CompostLoadSnapshot } from './compostFeedLoad.ts';
export type WorkspaceMode = 'independent' | 'connected';
export type CityWorkspaceState = { mode: WorkspaceMode; result: ReturnType<typeof calculateCityScenario> };
export function createCityWorkspace(scenario: CityScenario = sakaryaCityScenario()): CityWorkspaceState {
  return {mode:'independent',result:calculateCityScenario(scenario)};
}
export function setCityWorkspaceMode(state: CityWorkspaceState, mode: WorkspaceMode): CityWorkspaceState {
  if(mode!=='independent'&&mode!=='connected') throw new RangeError('Unknown workspace mode');
  return state.mode===mode?state:{...state,mode};
}
export function applyCityScenario(state: CityWorkspaceState, scenario: CityScenario): CityWorkspaceState {
  return {...state,result:calculateCityScenario(scenario)};
}
export function cityConnections(state: CityWorkspaceState) {
  if(state.mode==='independent') return null;
  const {design,labInputs}=state.result;
  const fleet: FleetLoadSnapshot={totalWaste:design.dailyGenerated,residual:design.dailyResidual};
  const compost: CompostLoadSnapshot={compost:labInputs.compost.incomingWetTonnesPerDay};
  return {fleet,compost,landfill:{...labInputs.landfill}};
}
/** Never evaluate hidden manual projection fields when a city projection is active. */
export function resolveWorkspaceProjection(linked: LandfillProjectionInput | null, manual:()=>LandfillProjectionInput): LandfillProjectionInput {
  return linked===null?manual():{...linked};
}
export function cityScenarioDraft(s: CityScenario) {
  const p=s.projection;
  return {name:s.name,city:s.city.name,country:s.city.country,designYear:String(s.designYear),baseYear:String(p.baseYear),basePopulation:String(p.basePopulation),growth:String(p.annualPopulationGrowth*100),startYear:String(p.startYear),endYear:String(p.endYear),baseWasteRate:String(p.baseWasteRate),wasteGrowth:String(p.annualWasteRateGrowth*100),recycling:String(p.recyclingFraction*100),compost:String(p.compostFractionOfResidual*100),rejects:String(p.compostRejectFraction*100),days:String(p.daysInYear)};
}
export type CityDraft=ReturnType<typeof cityScenarioDraft>;
/** Draft strings are isolated from the committed scenario until explicit Apply. */
export function scenarioFromCityDraft(d: CityDraft, previous: CityScenario): CityScenario {
  const original=cityScenarioDraft(previous);
  if(Object.keys(original).every(k=>d[k as keyof CityDraft]===original[k as keyof CityDraft])) return calculateCityScenario(previous).scenario;
  const n=(key:keyof CityDraft)=>{const raw=d[key];const value=Number(raw);if(!raw.trim()||!Number.isFinite(value))throw new RangeError(`Enter a finite value for ${key}.`);return value;};
  // Preserve exact stored fractions when only unrelated fields were edited.
  const f=(key:keyof CityDraft, old:number)=>d[key]===original[key]?old:n(key)/100;
  const p=previous.projection;
  return {schemaVersion:1,id:previous.provenance.origin==='reference'?'custom-city':previous.id,name:d.name,city:{name:d.city,country:d.country},designYear:n('designYear'),projection:{baseYear:n('baseYear'),basePopulation:n('basePopulation'),annualPopulationGrowth:f('growth',p.annualPopulationGrowth),startYear:n('startYear'),endYear:n('endYear'),baseWasteRate:n('baseWasteRate'),annualWasteRateGrowth:f('wasteGrowth',p.annualWasteRateGrowth),recyclingFraction:f('recycling',p.recyclingFraction),compostFractionOfResidual:f('compost',p.compostFractionOfResidual),compostRejectFraction:f('rejects',p.compostRejectFraction),daysInYear:n('days')},provenance:{origin:'user-defined',note:previous.provenance.origin==='reference'?'Edited from the Sakarya reference scenario; user-defined planning assumptions.':previous.provenance.note}};
}
