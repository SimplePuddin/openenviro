/** Bounded local study snapshots, not a second live project owner. */
import {PROJECT_PARAMETER_KEYS} from '../../../packages/core/src/projectContracts.ts'
import {parseProjectDocument,editProjectDocument,type ProjectDocument} from '../../../packages/core/src/projectSchema.ts'
import {serializeProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
import {replayKernelProject} from '../../../packages/core/src/projectDependency.ts'
import {studioDraft,studioEdits,studioCurrent,type StudioDraft} from './unifiedStudio.ts'
export const STUDIO_STUDIES_KEY='openenviro.studio-studies.v1'
export const STUDIO_STUDIES_LIMIT=4
export type StudioStudy={name:string;draft:StudioDraft;level:number}
export type StudioStudies={schemaVersion:1;studies:StudioStudy[]}
const fail=()=>{throw new RangeError('Invalid or oversized city study.')}
function object(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))return fail()
 const r=v as Record<string,unknown>
 if(Reflect.ownKeys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)||!('value' in Object.getOwnPropertyDescriptor(r,k)!)))return fail()
 return r
}
const controls=(s:string)=>Array.from(s).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)
function nameOf(v:unknown){if(typeof v!=='string'||v!==v.trim()||!v||v.length>64||controls(v))return fail();return v}
function studyOf(v:unknown):StudioStudy{
 const r=object(v,['name','draft','level']),d=object(r.draft,['base','raw']),raw=object(d.raw,PROJECT_PARAMETER_KEYS)
 if(r.level!==0&&r.level!==1&&r.level!==2)return fail()
 const values=Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>{const s=raw[k];if(typeof s!=='string'||s.length>256||controls(s))return fail();return [k,s]})) as StudioDraft['raw']
 const base=parseProjectDocument(d.base)
 if(replayKernelProject(base).status!=='READY')return fail()
 return {name:nameOf(r.name),level:r.level,draft:{base,raw:values}}
}
export function parseStudioStudies(value:unknown):StudioStudies{
 const r=object(value,['schemaVersion','studies']);if(r.schemaVersion!==1||!Array.isArray(r.studies)||r.studies.length>STUDIO_STUDIES_LIMIT)return fail()
 if(Reflect.ownKeys(r.studies).length!==r.studies.length+1)return fail()
 const studies=Array.from({length:r.studies.length},(_,i)=>{const item=Object.getOwnPropertyDescriptor(r.studies as unknown[],i);if(!item||!('value' in item))return fail();return studyOf(item.value)})
 if(new Set(studies.map(s=>s.name.toLowerCase())).size!==studies.length)return fail()
 const result:StudioStudies={schemaVersion:1,studies}
 // Keep the complete revision envelope comfortably inside the existing 512 KiB checkpoint limit.
 if(new TextEncoder().encode(serializeProjectJson(result)).length>240000)return fail()
 return result
}
export const emptyStudies=():StudioStudies=>({schemaVersion:1,studies:[]})
export function addStudioStudy(library:StudioStudies,name:string,draft:StudioDraft,level:number):StudioStudies{
 return parseStudioStudies({schemaVersion:1,studies:[...parseStudioStudies(library).studies,{name:name.trim(),draft,level}]})
}
export function removeStudioStudy(library:StudioStudies,name:string):StudioStudies{
 const checked=parseStudioStudies(library),studies=checked.studies.filter(s=>s.name!==name)
 if(studies.length!==checked.studies.length-1)return fail()
 return parseStudioStudies({schemaVersion:1,studies})
}
/** Open raw inputs for review only. Rebase requires explicit consent; the active document's sources remain authoritative. */
export function openStudioStudy(study:StudioStudy,active:ProjectDocument,consent=false):StudioDraft{
 const saved=studyOf(study),current=studioDraft(active)
 if(saved.draft.base.id!==current.base.id)return fail()
 if(!studioCurrent(saved.draft.base,current.base)&&!consent)throw new RangeError('Saved basis differs; explicit review consent required.')
 return {base:current.base,raw:{...saved.draft.raw}}
}
export type AllocationSuggestion={percent:number;annualLandfill:number;priorLandfill:number|null;ceiling:number;year:number}
/** Small exact discrete screening search: fixed other city inputs, smallest integer percentage meeting the ceiling. */
export function screenAllocation(draft:StudioDraft,ceiling:number):AllocationSuggestion{
 const {edits,errors}=studioEdits(draft)
 if(!Number.isFinite(ceiling)||ceiling<0||Object.keys(errors).length)throw new RangeError('Valid inputs and ceiling required.')
 const landfill=(percent:number)=>{
  const r=replayKernelProject(editProjectDocument(draft.base,{...edits,recyclingFraction:percent/100}))
  if(r.status!=='READY'||!r.summary||!Number.isFinite(r.summary.annualLandfill))throw new RangeError('City calculation refused.')
  return r.summary.annualLandfill
 }
 let lo=0,hi=100
 if(landfill(hi)>ceiling)throw new RangeError('No screening solution.')
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(landfill(mid)<=ceiling)hi=mid;else lo=mid+1}
 const annualLandfill=landfill(lo),priorLandfill=lo===0?null:landfill(lo-1)
 if(annualLandfill>ceiling||(priorLandfill!==null&&priorLandfill<=ceiling))throw new RangeError('Screening boundary not reproduced.')
 const year=edits.designYear??draft.base.parameters.designYear.value
 if(year===null)return fail()
 return {percent:lo,annualLandfill,priorLandfill,ceiling,year}
}
