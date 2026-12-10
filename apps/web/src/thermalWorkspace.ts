/** Detached thermal screening; never reserves or modifies live city material. */
import {makeThermalRecord,replayThermalRecord,THERMAL_JSON_LIMIT,type ThermalTechnology,type ThermalRecord} from '../../../packages/core/src/thermalRecord.ts'
import type {PyrolysisInput,GasificationInput,PyrolysisResult,GasificationResult} from '../../../packages/core/src/thermalConversion.ts'
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import type {CityWorkspaceState} from '../../../packages/core/src/cityWorkspace.ts'
import {thermalExamples} from './thermalExamples.ts'

export type ThermalResult=PyrolysisResult|GasificationResult
export type ThermalDraft={technology:ThermalTechnology;values:Record<string,string>;copiedNote:string|null}
export type ThermalEvaluation={status:'READY';record:ThermalRecord;result:ThermalResult}|{status:'MISSING_INPUT'|'INVALID';message:string}
type Shape=number|string|{[k:string]:Shape}
export type ThermalField={path:string;numeric:boolean}
const template=(technology:ThermalTechnology):Shape=>{
 if(technology!=='pyrolysis'&&technology!=='gasification')throw new RangeError('Unknown thermal technology')
 return thermalExamples[technology]
}
function leaves(value:Shape,path:string,visit:(field:ThermalField,value:number|string)=>void){
 if(typeof value==='object')for(const [key,next] of Object.entries(value))leaves(next,path?path+'.'+key:key,visit)
 else visit({path,numeric:typeof value==='number'},value)
}
export function thermalFields(technology:ThermalTechnology){const fields:ThermalField[]=[];leaves(template(technology),'',field=>fields.push(field));return fields}
function draftFromInput(technology:ThermalTechnology,input:Shape|null){const values:Record<string,string>={};leaves(input??template(technology),'',(f,v)=>{values[f.path]=input===null?'':String(v)});return {technology,values,copiedNote:null} as ThermalDraft}
export const blankThermal=(technology:ThermalTechnology)=>draftFromInput(technology,null)
export const exampleThermal=(technology:ThermalTechnology)=>draftFromInput(technology,template(technology))
export function editThermal(draft:ThermalDraft,path:string,value:string):ThermalDraft{
 if(!Object.hasOwn(draft.values,path)||value.length>2000)throw new RangeError('Unknown field or oversized draft')
 if(draft.copiedNote&&path.startsWith('feed.source.'))throw new RangeError('Detach copied quantity provenance before editing its source')
 const values={...draft.values,[path]:value};let copiedNote=draft.copiedNote
 // A copied mass and its exact provenance cannot silently survive a mass edit.
 if(path==='feed.requestedWetKgPerDay'&&value!==draft.values[path]&&copiedNote){if(values['feed.source.citation']===copiedNote)values['feed.source.citation']='';values['feed.source.kind']='';copiedNote=null}
 return {...draft,values,copiedNote}
}
export function cityThermalReference(state:CityWorkspaceState){
 if(state.mode!=='connected')return null
 const {scenario,design}=state.result,wetKgPerDay=design.dailyLandfill*1000
 if(!Number.isFinite(wetKgPerDay)||wetKgPerDay<0||wetKgPerDay>1e9)return null
 const note=`Counterfactual only: city scenario ${scenario.id}, design year ${design.year}, final landfill stream ${wetKgPerDay} kg/day. Copied quantity, not a reservation; other feed properties independently declared. Do not sum with existing destinations.`
 return {year:design.year,scenarioId:scenario.id,wetKgPerDay,note}
}
export function copyThermalCityQuantity(draft:ThermalDraft,state:CityWorkspaceState):ThermalDraft{
 const ref=cityThermalReference(state);if(!ref)throw new RangeError('Connected city reference unavailable or outside model bounds')
 return {...draft,copiedNote:ref.note,values:{...draft.values,'feed.requestedWetKgPerDay':String(ref.wetKgPerDay),'feed.source.kind':'ASSUMPTION','feed.source.citation':ref.note}}
}
export function detachThermalReference(draft:ThermalDraft):ThermalDraft{
 if(!draft.copiedNote)return draft
 return {...draft,copiedNote:null,values:{...draft.values,'feed.source.kind':'','feed.source.citation':''}}
}
export function evaluateThermal(draft:ThermalDraft):ThermalEvaluation{
 const fields=thermalFields(draft.technology)
 if(Object.keys(draft.values).length!==fields.length||fields.some(f=>!Object.hasOwn(draft.values,f.path)||typeof draft.values[f.path]!=='string'))return {status:'INVALID',message:'Draft field inventory differs'}
 if(fields.some(f=>f.numeric&&draft.values[f.path].trim()!==''&&!Number.isFinite(parseCanonicalEngineeringNumber(draft.values[f.path]))))return {status:'INVALID',message:'Malformed numerical input'}
 if(fields.some(f=>!draft.values[f.path].trim()))return {status:'MISSING_INPUT',message:''}
 try{
  const read=(value:Shape,path:string):unknown=>typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,read(v,path?path+'.'+k:k)])):typeof value==='number'?parseCanonicalEngineeringNumber(draft.values[path]):draft.values[path]
  const input=read(template(draft.technology),'') as PyrolysisInput|GasificationInput
  const record=makeThermalRecord(draft.technology,input)
  return {status:'READY',record,result:record.result as ThermalResult}
 }catch(e){return {status:'INVALID',message:e instanceof Error?e.message.slice(0,500):'Invalid input'}}
}
export function inspectThermalBytes(bytes:Uint8Array):ThermalDraft{
 if(bytes.length>THERMAL_JSON_LIMIT)throw new RangeError('Thermal record exceeds size bound')
 const {record}=replayThermalRecord(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 return draftFromInput(record.operation,record.input)
}
export function exportThermal(e:ThermalEvaluation){if(e.status!=='READY')throw new RangeError('Recalculate a valid draft');return JSON.stringify(e.record,null,2)+'\n'}
export {THERMAL_JSON_LIMIT}
