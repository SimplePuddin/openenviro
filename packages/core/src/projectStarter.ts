/** New-project boundary, separate from the legacy, committed CityScenario V1 workspace. */
import type { CityScenario } from './cityScenario.ts';
import { projectCheckedLandfillSchedule } from './checkedWaste.ts';
import { PROJECT_CONTRACT_VERSION, PROJECT_PARAMETER_KEYS, validateProjectParameter, type ProjectParameter } from './projectContracts.ts';
export type {DraftValue,ProjectDraft,SyntheticProfileId} from './projectTemplates.ts';
import type {DraftValue,ProjectDraft} from './projectTemplates.ts';
import {completeProjectDraftScenario} from './projectTemplates.ts';
export {blankProjectDraft,syntheticProjectDraft,SYNTHETIC_PROFILES} from './projectTemplates.ts';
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
const validId=(s:unknown):s is string=>typeof s==='string'&&s.length<=80&&/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s);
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
  const scenario=completeProjectDraftScenario(input as ProjectDraft,values as Record<ProjectParameter,number>,synthetic);
  try{
    const s=projectCheckedLandfillSchedule(projection),d=s.rows[designYear-s.startYear];
    return {status:'READY',issues:[],scenario,summary:{population:d.population,dailyGenerated:d.dailyGenerated,annualGenerated:d.annualGenerated,annualLandfill:d.annualLandfill,lifetimeLandfill:s.totalLandfillMass,operatingYears:s.designYears}};
  }catch{return failure([{field:'projection',code:'CALCULATION'}]);}
}
