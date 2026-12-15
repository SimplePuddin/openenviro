/** Live city Studio adapter. The existing owner remains the only publisher. */
import { PROJECT_PARAMETER_KEYS, type ProjectParameter } from '../../../packages/core/src/projectContracts.ts'
import { parseProjectDocument, editProjectDocument, type ProjectDocument } from '../../../packages/core/src/projectSchema.ts'
import { projectNumericDraft, parseProjectNumeric } from '../../../packages/core/src/projectNumeric.ts'
import {serializeProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
import { compute, compare, type Run } from '../../../tools/unified/engine.ts'
export type StudioDraft = { base: ProjectDocument; raw: Record<ProjectParameter,string> }
export function studioDraft(input:ProjectDocument):StudioDraft {
 const base=parseProjectDocument(input)
 return {base,raw:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,projectNumericDraft(k,base.parameters[k].value)])) as StudioDraft['raw']}
}
export function studioEdits(draft:StudioDraft) {
 const edits:Partial<Record<ProjectParameter,number>>={}, errors:Partial<Record<ProjectParameter,'MISSING'|'INVALID'>>={}
 for(const k of PROJECT_PARAMETER_KEYS){
  const result=parseProjectNumeric(k,draft.raw[k],'existing-project')
  if(result.code)errors[k]=result.code
  else if(result.value!==draft.base.parameters[k].value)edits[k]=result.value
 }
 return {edits,errors}
}
export function studioCurrent(base:ProjectDocument,active:ProjectDocument){return base.id===active.id&&base.revision===active.revision&&serializeProjectJson(base)===serializeProjectJson(active)}
export const studioSameBasis=(a:ProjectDocument,b:ProjectDocument)=>a.id===b.id&&(['designYear','startYear','endYear','daysInYear'] as const).every(k=>a.parameters[k].value===b.parameters[k].value)
export type StudioReview={before:Run;after:Run;comparable:boolean;changes:ProjectParameter[];delta:number|null}
export async function reviewStudio(draft:StudioDraft):Promise<StudioReview>{
 const {edits,errors}=studioEdits(draft)
 if(Object.keys(errors).length||!Object.keys(edits).length)throw new RangeError('Missing, invalid or unchanged inputs')
 const before=await compute(draft.base),after=await compute(editProjectDocument(draft.base,edits),{},before)
 const comparable=studioSameBasis(before.document,after.document)
 return {before,after,comparable,changes:PROJECT_PARAMETER_KEYS.filter(k=>Object.hasOwn(edits,k)),delta:comparable?compare(before,after).deltaAnnualLandfill:null}
}
