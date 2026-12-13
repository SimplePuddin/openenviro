/** Presentation-only draft adapter. Canonical calculations remain in projectStarter. */
import { PROJECT_PARAMETER_KEYS, PROJECT_PARAMETERS, type ProjectParameter } from '../../../packages/core/src/projectContracts.ts'
import { blankProjectDraft, syntheticProjectDraft, previewProjectDraft, type ProjectDraft, type ProjectPreview, type ProjectIssue, type SyntheticProfileId } from '../../../packages/core/src/projectStarter.ts'
import { parseProjectNumeric,projectNumericDraft,projectPercent } from '../../../packages/core/src/projectNumeric.ts'

export const IDENTITY_FIELDS = ['name','city','country'] as const
export type IdentityField = typeof IDENTITY_FIELDS[number]
export const SCHEDULE_FIELDS = ['baseYear','basePopulation','annualPopulationGrowth','startYear','endYear','designYear'] as const satisfies readonly ProjectParameter[]
export const WASTE_FIELDS = ['baseWasteRate','annualWasteRateGrowth','recyclingFraction','compostFractionOfResidual','compostRejectFraction','daysInYear'] as const satisfies readonly ProjectParameter[]
export type GuidedDraft = { original:ProjectDraft; identity:Record<IdentityField,string>; raw:Record<ProjectParameter,string>; edited:Partial<Record<ProjectParameter,true>> }
export function isPercent(key:ProjectParameter) {return projectPercent(key)}
export function guidedDisplayUnit(key:ProjectParameter) {return isPercent(key)?(PROJECT_PARAMETERS[key].unit==='fraction/year'?'%/year':'%'):PROJECT_PARAMETERS[key].unit}
export function guidedRawValue(key:ProjectParameter,value:number|null):string {
 return projectNumericDraft(key,value)
}
export function newGuidedDraft(id:string,profile?:SyntheticProfileId):GuidedDraft {
 const original=profile===undefined?blankProjectDraft(id):syntheticProjectDraft(profile,id)
 return {original,identity:{name:original.name,city:original.city,country:original.country},raw:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,guidedRawValue(k,original.parameters[k].value)])) as GuidedDraft['raw'],edited:{}}
}
export function changeGuidedIdentity(d:GuidedDraft,key:IdentityField,value:string):GuidedDraft {return {...d,identity:{...d.identity,[key]:value}}}
export function changeGuidedNumber(d:GuidedDraft,key:ProjectParameter,raw:string):GuidedDraft {return {...d,raw:{...d.raw,[key]:raw},edited:{...d.edited,[key]:true}}}
export function guidedNumber(d:GuidedDraft,key:ProjectParameter):{value:number|null;code:'MISSING'|'INVALID'|null} {
 const raw=d.raw[key]
 if(!raw.trim())return {value:null,code:'MISSING'}
 if(!d.edited[key])return {value:d.original.parameters[key].value,code:null}
 return parseProjectNumeric(key,raw,'guided-new')
}
export function guidedPreview(d:GuidedDraft):ProjectPreview {
 const issues:ProjectIssue[]=[],parameters={} as ProjectDraft['parameters']
 for(const key of IDENTITY_FIELDS){if(!d.identity[key].trim())issues.push({field:key,code:'MISSING'});else if(d.identity[key].trim().length>120)issues.push({field:key,code:'INVALID'})}
 for(const key of PROJECT_PARAMETER_KEYS){
  const n=guidedNumber(d,key)
  if(n.code!==null||n.value===null){issues.push({field:key,code:n.code??'MISSING'});parameters[key]={value:null,source:'missing'}}
  else parameters[key]={value:n.value,source:!d.edited[key]&&d.original.parameters[key].source==='synthetic'?'synthetic':'user'}
 }
 if(issues.length)return {status:issues.every(i=>i.code==='MISSING')?'MISSING':'INVALID',issues,scenario:null,summary:null}
 return previewProjectDraft({...d.original,...d.identity,parameters})
}
export function guidedStepForIssue(field:string):number {
 if(IDENTITY_FIELDS.some(k=>k===field))return 1
 if(SCHEDULE_FIELDS.some(k=>k===field)||field==='schedule')return 2
 if(WASTE_FIELDS.some(k=>k===field))return 3
 return 4
}
/** Explicit synthetic demonstration at browser startup, not a blank user project. */
export {initialDemoScenario} from './initialProject.ts'
/** Structured per-parameter origins are passed to the shared project owner. */
export function guidedProjectDraft(d:GuidedDraft):ProjectDraft {
 const parameters={} as ProjectDraft['parameters']
 for(const key of PROJECT_PARAMETER_KEYS){const n=guidedNumber(d,key);if(n.code==='INVALID')throw new RangeError('Invalid guided field');parameters[key]=n.value===null?{value:null,source:'missing'}:{value:n.value,source:!d.edited[key]&&d.original.parameters[key].source==='synthetic'?'synthetic':'user'}}
 return {...d.original,...d.identity,name:d.identity.name.trim(),city:d.identity.city.trim(),country:d.identity.country.trim(),parameters}
}

/** Compare a declared recycling share against the current draft. No project writes. */
export function guidedRecyclingTrial(draft:GuidedDraft,raw:string) {
 const before=guidedPreview(draft)
 if(before.status!=='READY')return {status:'INVALID'} as const
 const alternative=changeGuidedNumber(draft,'recyclingFraction',raw),after=guidedPreview(alternative)
 if(after.status!=='READY')return {status:after.status} as const
 return {status:'READY',draft:alternative,changed:before.scenario.projection.recyclingFraction!==after.scenario.projection.recyclingFraction,annual:after.summary.annualLandfill,lifetime:after.summary.lifetimeLandfill,annualDelta:after.summary.annualLandfill-before.summary.annualLandfill,lifetimeDelta:after.summary.lifetimeLandfill-before.summary.lifetimeLandfill} as const
}

/** An explicitly requested teaching comparison, not a recommended target. */
export function recyclingTrialExample(draft:GuidedDraft):string {
 const current=guidedNumber(draft,'recyclingFraction')
 // This is a newly suggested teaching value, not a round trip of a stored parameter.
 return current.code===null&&current.value!==null?String(Number((Math.min(1,current.value+0.1)*100).toPrecision(15))):''
}
