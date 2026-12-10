/** UI-only field contracts; existing city model and project provenance remain authoritative. */
import { PROJECT_PARAMETERS, type ProjectParameter } from '../../../packages/core/src/projectContracts.ts'
import { parseCanonicalEngineeringNumber } from '../../../packages/core/src/localizedNumber.ts'
import type { CityDraft } from '../../../packages/core/src/cityWorkspace.ts'
import type { ProjectOrigin } from '../../../packages/core/src/projectSchema.ts'
export const CITY_IDENTITY_FIELDS = ['name','city','country'] as const
export const CITY_PARAMETER_KEYS = {
  baseYear:'baseYear',basePopulation:'basePopulation',growth:'annualPopulationGrowth',
  startYear:'startYear',endYear:'endYear',designYear:'designYear',baseWasteRate:'baseWasteRate',
  wasteGrowth:'annualWasteRateGrowth',recycling:'recyclingFraction',compost:'compostFractionOfResidual',
  rejects:'compostRejectFraction',days:'daysInYear'
} as const satisfies Record<Exclude<keyof CityDraft,typeof CITY_IDENTITY_FIELDS[number]>,ProjectParameter>
export type CityNumericKey = keyof typeof CITY_PARAMETER_KEYS
export const CITY_FIELD_GROUPS = [
  {id:'population',keys:['baseYear','basePopulation','growth','startYear','endYear','designYear']},
  {id:'waste',keys:['baseWasteRate','wasteGrowth','recycling','compost','rejects','days']}
] as const satisfies readonly {id:string;keys:readonly CityNumericKey[]}[]
export type FieldState = ProjectOrigin | 'draft' | 'invalid' | 'committed'
export function cityFieldUnit(key:CityNumericKey) {
  const u=PROJECT_PARAMETERS[CITY_PARAMETER_KEYS[key]].unit
  return u==='fraction'?'%':u==='fraction/year'?'%/year':u
}
export function cityNumberValid(key:CityNumericKey,raw:string) {
  const p=CITY_PARAMETER_KEYS[key],spec=PROJECT_PARAMETERS[p],unit=cityFieldUnit(key)
  const number=parseCanonicalEngineeringNumber(raw),n=unit==='%'||unit==='%/year'?number/100:number
  // Legacy city and portable archives permit finite fractional population estimates.
  // Do not tighten that model to the guided starter's whole-person contract.
  return Number.isFinite(n)&&(number===0||n!==0)&&n>=spec.minimum&&(p==='basePopulation'||n<=spec.maximum)&&
    (p==='basePopulation'||!spec.integer||Number.isSafeInteger(n))
}
export function cityNumberState(key:CityNumericKey,raw:string,committed:string,origin:ProjectOrigin):FieldState {
  if(!raw.trim())return 'missing'
  if(!cityNumberValid(key,raw))return 'invalid'
  return raw===committed?origin:'draft'
}
export function cityIdentityState(raw:string,committed:string):FieldState {
  return !raw.trim()?'missing':raw.trim().length>120?'invalid':raw===committed?'committed':'draft'
}
export function cityScheduleIssue(draft:CityDraft):'order'|'horizon'|null {
  const keys=['baseYear','startYear','endYear','designYear'] as const
  if(keys.some(key=>!cityNumberValid(key,draft[key])))return null
  const [base,start,end,design]=keys.map(key=>parseCanonicalEngineeringNumber(draft[key]))
  if(base>start||start>end||design<start||design>end)return 'order'
  return end-start+1>200?'horizon':null
}
export function fieldDescriptionId(id:string,state?:FieldState){return state?`${id}-help ${id}-source`:`${id}-help`}
export function isInvalidField(state:FieldState){return state==='missing'||state==='invalid'}
