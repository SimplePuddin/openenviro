/** Screening-only facility profile. Never a second owner or a verified process inventory. */
import {parseProjectDocument,type ProjectDocument} from '../../../packages/core/src/projectSchema.ts'
import {replayKernelProject} from '../../../packages/core/src/projectDependency.ts'
import {serializeProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import {compute} from '../../../tools/unified/engine.ts'
import {solveGrid,bindCity,defaults,type GridResult} from '../../../tools/decision/grid.mjs'
import {studioCurrent} from './unifiedStudio.ts'
export const FACILITY_KEY='openenviro.studio-facility.v1'
export const facilityFields=['directCapacity','sortCapacity','directCapital','sortCapital','directFixed','sortFixed','directVariable','sortVariable','directKm','sortKm','freight','yield','price','budget','landfill','years','discount'] as const
export type FacilityField=typeof facilityFields[number]
export type FacilityRaw=Record<FacilityField,string>
export type FacilityDraft={kind:'declared'|'synthetic';source:string;raw:FacilityRaw}
export type FacilityProfile={schemaVersion:1;base:ProjectDocument;draft:FacilityDraft}
const refuse=()=>{throw new RangeError('Invalid facility profile or calculation basis')}
function exact(v:unknown,keys:readonly string[]){
 if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))return refuse()
 const r=v as Record<string,unknown>
 if(Reflect.ownKeys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)||!('value' in Object.getOwnPropertyDescriptor(r,k)!)))return refuse()
 return r
}
function bounded(v:unknown,max:number){
 if(typeof v!=='string'||v.length>max)return refuse()
 for(let i=0;i<v.length;i++){const code=v.charCodeAt(i);if(code<=31||code===127)return refuse()}
 return v
}
function parseDraft(v:unknown):FacilityDraft{
 const d=exact(v,['kind','source','raw']),raw=exact(d.raw,facilityFields)
 if(d.kind!=='declared'&&d.kind!=='synthetic')return refuse()
 return {kind:d.kind,source:bounded(d.source,200),raw:Object.fromEntries(facilityFields.map(k=>[k,bounded(raw[k],256)])) as FacilityRaw}
}
export const blankFacility=():FacilityDraft=>({kind:'declared',source:'',raw:Object.fromEntries(facilityFields.map(k=>[k,''])) as FacilityRaw})
export function parseFacilityProfile(v:unknown):FacilityProfile{
 const p=exact(v,['schemaVersion','base','draft']);if(p.schemaVersion!==1)return refuse()
 const result:FacilityProfile={schemaVersion:1,base:parseProjectDocument(p.base),draft:parseDraft(p.draft)}
 if(replayKernelProject(result.base).status!=='READY'||new TextEncoder().encode(serializeProjectJson(result)).length>240000)return refuse()
 return result
}
export function openFacilityProfile(profile:FacilityProfile,active:ProjectDocument,consent=false){
 const p=parseFacilityProfile(profile)
 if(p.base.id!==active.id||(!studioCurrent(p.base,active)&&!consent))return refuse()
 return p.draft
}
export function sampleFacility(daily:number):FacilityDraft{
 if(!Number.isFinite(daily)||daily<=0||daily>1e6)return refuse()
 const capacity=String(Math.ceil(daily)+1)
 return {kind:'synthetic',source:'OpenEnviro screening example (not measured)',raw:{directCapacity:capacity,sortCapacity:capacity,directCapital:'10000',sortCapital:'300000',directFixed:'10000',sortFixed:'40000',directVariable:'60',sortVariable:'40',directKm:'20',sortKm:'10',freight:'0.12',yield:'60',price:'25',budget:'1000000',landfill:String(Math.ceil(daily*.71)),years:'10',discount:'4'}}
}
export function facilityNumbers(draft:FacilityDraft){
 const d=parseDraft(draft)
 if(!d.source.trim())return refuse()
 const n=Object.fromEntries(facilityFields.map(k=>[k,parseCanonicalEngineeringNumber(d.raw[k])])) as Record<FacilityField,number>
 for(const k of facilityFields){const value=n[k];if(!Number.isFinite(value)||value<0||value>1e12||(value!==0&&value<1e-12))return refuse()}
 if(n.directCapacity<=0||n.sortCapacity<=0||n.directKm>100000||n.sortKm>100000||n.yield>100||n.discount>100||!Number.isInteger(n.years)||n.years<1||n.years>100)return refuse()
 return n
}
/** Portable input snapshot only. The annual study must review additional assumptions. */
export function exportFacilityProfile(base:ProjectDocument,draft:FacilityDraft){
 const p=parseFacilityProfile({schemaVersion:1,base,draft});facilityNumbers(p.draft)
 return serializeProjectJson(p)
}
export type FacilityResult={grid:GridResult;daily:number;days:number;year:number;projectDigest:string}
/** Constant design-day, 20 equal lots, two distinct sites. Only cost and wet mass are quantified. */
export async function solveFacility(active:ProjectDocument,draft:FacilityDraft):Promise<FacilityResult>{
 const d=parseDraft(draft),n=facilityNumbers(d),run=await compute(active)
 const summary=run.replay.summary,days=run.document.parameters.daysInYear.value,year=run.document.parameters.designYear.value
 if(!summary||days===null||year===null||summary.dailyGenerated<=0||summary.dailyGenerated>1e6)return refuse()
 const unquantified={other:0,feedKWh:0,exportKWh:0,lossKWh:0,gridKWh:0,waterM3:0,co2Kg:0,ch4Kg:0}
 const config={schema:'oe-network/1',boundary:'wet mixed feed, inbound freight, facility to exit gate',provenance:{kind:d.kind,source:d.source},currency:'EUR',priceYear:year,years:n.years,days,realDiscount:n.discount/100,lotTonnes:summary.dailyGenerated/20,capexLimit:n.budget,landfillExitLimitTDay:n.landfill,gridPrice:0,freightPrice:n.freight,gridKgCO2e:0,freightKgCO2e:0,ch4Factor:0,loads:[{id:'city',material:'mixed',lots:20,km:{direct:n.directKm,sorting:n.sortKm}}],options:[{id:'direct',site:'direct-site',process:'direct landfill',accepts:['mixed'],capacity:n.directCapacity,capex:n.directCapital,fixed:n.directFixed,variable:n.directVariable,product:0,...unquantified},{id:'sorting',site:'sorting-site',process:'declared sorting',accepts:['mixed'],capacity:n.sortCapacity,capex:n.sortCapital,fixed:n.sortFixed,variable:n.sortVariable,product:n.yield/100,...unquantified}],stress:[]}
 const bound=bindCity(config,summary,days,run.digest)
 const grid=await solveGrid(bound,{...defaults(),productPrice:n.price})
 if(!grid.complete||grid.enumerated!==21||grid.frontier.some(p=>!Number.isFinite(p.npCost)))return refuse()
 return {grid,daily:summary.dailyGenerated,days,year,projectDigest:run.digest}
}
