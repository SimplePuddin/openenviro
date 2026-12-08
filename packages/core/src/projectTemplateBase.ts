/** Small immutable teaching templates, shared by startup and the lazy guided editor. */
import type {CityScenario} from './cityScenario.ts';
import {PROJECT_CONTRACT_VERSION,PROJECT_PARAMETER_KEYS,type ProjectParameter} from './projectContracts.ts';
export type DraftValue = {value:null; source:'missing'} | {value:number;source:'user'|'synthetic'};
export type ProjectDraft = {
  schemaVersion: typeof PROJECT_CONTRACT_VERSION; id:string; name:string; city:string; country:string;
  parameters: Record<ProjectParameter,DraftValue>;
};
export function blankProjectDraft(id:string):ProjectDraft {
  if(!validId(id))throw new RangeError('Invalid new project ID');
  return {schemaVersion:PROJECT_CONTRACT_VERSION,id,name:'',city:'',country:'',parameters:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,{value:null,source:'missing'}])) as ProjectDraft['parameters']};
}
const validId=(s:unknown):s is string=>typeof s==='string'&&s.length<=80&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s);
export const DEFAULT_SYNTHETIC_PROFILE=Object.freeze({id:'medium',label:'Medium City',population:250000,rate:.95,growth:.01,recycling:.35,compost:.55,reject:.12} as const);
type TeachingProfile={label:string;population:number;rate:number;growth:number;recycling:number;compost:number;reject:number};
export function teachingProjectDraft(p:TeachingProfile,id:string):ProjectDraft {
  const draft=blankProjectDraft(id);
  draft.name=p.label+' (synthetic)';draft.city=p.label;draft.country='Synthetic teaching case';
  const values:Record<ProjectParameter,number>={baseYear:2030,basePopulation:p.population,annualPopulationGrowth:p.growth,startYear:2031,endYear:2050,designYear:2050,baseWasteRate:p.rate,annualWasteRateGrowth:0,recyclingFraction:p.recycling,compostFractionOfResidual:p.compost,compostRejectFraction:p.reject,daysInYear:365};
  for(const key of PROJECT_PARAMETER_KEYS)draft.parameters[key]={value:values[key],source:'synthetic'};
  return draft;
}
export function completeProjectDraftScenario(input:ProjectDraft,values:Record<ProjectParameter,number>,synthetic:readonly ProjectParameter[]):CityScenario {
 const {designYear,...projection}=values;
 return {schemaVersion:1,id:input.id,name:input.name.trim(),city:{name:input.city.trim(),country:input.country.trim()},designYear,projection,provenance:{origin:'user-defined',note:synthetic.length?'At creation, synthetic teaching assumptions (not measured, regional defaults or standards): '+synthetic.join(', ')+'. Other numeric fields were user-supplied. Subsequent legacy edits may differ; no independent verification.':'New user-supplied planning inputs. Not independently verified.'}};
}
