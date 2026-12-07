/** New-project boundary, separate from the legacy, committed CityScenario V1 workspace. */
import type { CityScenario } from './cityScenario.ts';
import { projectLandfillSchedule } from './landfillWaste.ts';
import { PROJECT_CONTRACT_VERSION, PROJECT_PARAMETER_KEYS, validateProjectParameter, type ProjectParameter } from './projectContracts.ts';
export type DraftValue = {value:null; source:'missing'} | {value:number;source:'user'|'synthetic'};
export type ProjectDraft = {
  schemaVersion: typeof PROJECT_CONTRACT_VERSION; id:string; name:string; city:string; country:string;
  parameters: Record<ProjectParameter,DraftValue>;
};
export type ProjectIssue = {field:string; code:'MISSING'|'INVALID'|'ORDER'|'HORIZON'|'CALCULATION'};
export type ProjectPreview =
  | {status:'MISSING'|'INVALID';issues:ProjectIssue[];scenario:null;summary:null}
  | {status:'READY';issues:[];scenario:CityScenario;summary:{population:number;dailyGenerated:number;annualGenerated:number;annualLandfill:number;lifetimeLandfill:number;operatingYears:number}};
function plain(value:unknown): value is Record<string,unknown> {
  return typeof value==='object' && value!==null && !Array.isArray(value) && (Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null);
}
function exact(value:Record<string,unknown>,keys:readonly string[]) {
  return Reflect.ownKeys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)&&Object.getOwnPropertyDescriptor(value,k)?.get===undefined);
}
const draftKeys=['schemaVersion','id','name','city','country','parameters'];
export function blankProjectDraft(id:string):ProjectDraft {
  if(!validId(id))throw new RangeError('Invalid new project ID');
  return {schemaVersion:PROJECT_CONTRACT_VERSION,id,name:'',city:'',country:'',parameters:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,{value:null,source:'missing'}])) as ProjectDraft['parameters']};
}
const validId=(s:unknown):s is string=>typeof s==='string'&&s.length<=80&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s);
const profileDefinitions=Object.freeze([
  Object.freeze({id:'rural',label:'Rural Community',population:5000,rate:.65,growth:0,recycling:.12,compost:.30,reject:.06}),
  Object.freeze({id:'small',label:'Small City',population:50000,rate:.8,growth:.005,recycling:.25,compost:.45,reject:.08}),
  Object.freeze({id:'medium',label:'Medium City',population:250000,rate:.95,growth:.01,recycling:.35,compost:.55,reject:.12}),
  Object.freeze({id:'large',label:'Large City',population:1000000,rate:1.2,growth:.015,recycling:.42,compost:.60,reject:.14}),
  Object.freeze({id:'metro',label:'Metropolitan Area',population:5000000,rate:1.35,growth:.02,recycling:.48,compost:.65,reject:.18}),
] as const);
export const SYNTHETIC_PROFILES=profileDefinitions;
export type SyntheticProfileId=typeof SYNTHETIC_PROFILES[number]['id'];
export function syntheticProjectDraft(profile:SyntheticProfileId,id:string):ProjectDraft {
  const p=profileDefinitions.find(v=>v.id===profile);if(!p)throw new RangeError('Unknown synthetic profile');
  const draft=blankProjectDraft(id);
  draft.name=p.label+' (synthetic)';draft.city=p.label;draft.country='Synthetic teaching case';
  const values:Record<ProjectParameter,number>={baseYear:2030,basePopulation:p.population,annualPopulationGrowth:p.growth,startYear:2031,endYear:2050,designYear:2050,baseWasteRate:p.rate,annualWasteRateGrowth:0,recyclingFraction:p.recycling,compostFractionOfResidual:p.compost,compostRejectFraction:p.reject,daysInYear:365};
  for(const key of PROJECT_PARAMETER_KEYS)draft.parameters[key]={value:values[key],source:'synthetic'};
  return draft;
}
/** Change one parameter without mutating the original. Never silently fill a missing value. */
export function editProjectParameter(draft:ProjectDraft,key:ProjectParameter,value:number|null):ProjectDraft {
  if(!PROJECT_PARAMETER_KEYS.includes(key))throw new RangeError('Unknown parameter');
  if(value!==null&&!validateProjectParameter(key,value))throw new RangeError('Invalid project parameter');
  const next:DraftValue=value===null?{value:null,source:'missing'}:{value:Object.is(value,-0)?0:value,source:'user'};
  const parameters=Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,{...draft.parameters[k]}])) as ProjectDraft['parameters'];
  parameters[key]=next;
  return {...draft,parameters};
}
const failure=(issues:ProjectIssue[]):ProjectPreview=>({status:issues.every(i=>i.code==='MISSING')?'MISSING':'INVALID',issues,scenario:null,summary:null});
/** Runtime boundary: unknown JSON, missing and invalid values cannot produce results. No storage or side effects. */
export function previewProjectDraft(input:unknown):ProjectPreview {
  if(!plain(input)||!exact(input,draftKeys)||input.schemaVersion!==PROJECT_CONTRACT_VERSION||!plain(input.parameters)||!exact(input.parameters,PROJECT_PARAMETER_KEYS))return failure([{field:'draft',code:'INVALID'}]);
  const issues:ProjectIssue[]=[];
  if(!validId(input.id))issues.push({field:'id',code:'INVALID'});
  for(const k of ['name','city','country']){
    const v=input[k];if(typeof v!=='string'||v.trim().length>120)issues.push({field:k,code:'INVALID'});else if(!v.trim())issues.push({field:k,code:'MISSING'});
  }
  const values:Partial<Record<ProjectParameter,number>>={};const synthetic:ProjectParameter[]=[];
  for(const k of PROJECT_PARAMETER_KEYS){
    const item=input.parameters[k];
    if(!plain(item)||!exact(item,['value','source'])){issues.push({field:k,code:'INVALID'});continue;}
    if(item.value===null&&item.source==='missing'){issues.push({field:k,code:'MISSING'});continue;}
    if(!validateProjectParameter(k,item.value)||(item.source!=='user'&&item.source!=='synthetic')){issues.push({field:k,code:'INVALID'});continue;}
    values[k]=Object.is(item.value,-0)?0:item.value;if(item.source==='synthetic')synthetic.push(k);
  }
  if(issues.length)return failure(issues);
  const {designYear,...projection}=values as Record<ProjectParameter,number>;
  if(projection.baseYear>projection.startYear||projection.startYear>projection.endYear||designYear<projection.startYear||designYear>projection.endYear)return failure([{field:'schedule',code:'ORDER'}]);
  if(projection.endYear-projection.startYear+1>200)return failure([{field:'endYear',code:'HORIZON'}]);
  const scenario:CityScenario={schemaVersion:1,id:input.id as string,name:(input.name as string).trim(),city:{name:(input.city as string).trim(),country:(input.country as string).trim()},designYear,projection,provenance:{origin:'user-defined',note:synthetic.length?'At creation, synthetic teaching assumptions (not measured, regional defaults or standards): '+synthetic.join(', ')+'. Other numeric fields were user-supplied. Subsequent legacy edits may differ; no independent verification.':'New user-supplied planning inputs. Not independently verified.'}};
  try{
    const s=projectLandfillSchedule(projection),d=s.rows[designYear-s.startYear];
    return {status:'READY',issues:[],scenario,summary:{population:d.population,dailyGenerated:d.dailyGenerated,annualGenerated:d.annualGenerated,annualLandfill:d.annualLandfill,lifetimeLandfill:s.totalLandfillMass,operatingYears:s.designYears}};
  }catch{return failure([{field:'projection',code:'CALCULATION'}]);}
}
