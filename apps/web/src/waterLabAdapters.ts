/** Canonical raw drafts keep empty values and inactive controls local. */
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import {parseWaterSettings,syntheticWaterSettings,type WaterSettings} from '../../../packages/core/src/waterProject.ts'
import {LEACHATE_LIMITS} from '../../../packages/core/src/leachate.ts'
type Draft<T>=T extends number?string:T extends (infer U)[]?Draft<U>[]:T extends object?{[K in keyof T]:Draft<T[K]>}:T
export type WaterDraft=Draft<WaterSettings>
type QualityPeriod=NonNullable<WaterDraft['quality']>['periods'][number]
type TreatmentPeriod=NonNullable<WaterDraft['treatment']>['periods'][number]
type StageRow<C>={year:string|null;month:string|null;pollutants:C[]}
type StageCache<C,P>={periods:Record<number,P>;pollutants:Record<number,C[]>}
export type WaterRaw={draft:WaterDraft;qualityEnabled:boolean;treatmentEnabled:boolean;areas:Record<string,{manual:string;phase:string}>;months:string[];stageCache?:{quality?:StageCache<QualityPeriod['pollutants'][number],QualityPeriod>;treatment?:StageCache<TreatmentPeriod['pollutants'][number],TreatmentPeriod>}}
export type WaterPath=readonly (string|number)[]
const numeric=new Set(['year','month','initialStorageM3','areaM2','phase','precipitationMm','runoffFraction','evapotranspirationDemandMm','externalWaterM3','storageCapacityM3','drainageFraction','collectionFraction','concentrationMgL','capacityM3PerDay','operatingDays','waterRecoveryFraction','removalFraction','residualTransferFraction'])
function convert(value:unknown,key:string,toRaw:boolean):unknown{
 if(numeric.has(key)){
  if(toRaw)return value===null?'':String(value)
  if(value===null||value==='')return null
  if(typeof value!=='string')throw new RangeError('Invalid water draft')
  if(!value.trim())return null
  const n=parseCanonicalEngineeringNumber(value)
  if(!Number.isFinite(n))throw new RangeError('Enter finite water inputs')
  return n
 }
 if(Array.isArray(value))return value.map(v=>convert(v,'',toRaw))
 if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,convert(v,k,toRaw)]))
 return value
}
export function waterSettingsFromRaw(raw:WaterRaw):WaterSettings{
 return parseWaterSettings(convert({...raw.draft,quality:raw.qualityEnabled?raw.draft.quality:null,treatment:raw.treatmentEnabled?raw.draft.treatment:null},'',false))
}
export function waterRawFromSettings(value:WaterSettings,previous?:WaterRaw):WaterRaw{
 const s=parseWaterSettings(value),d=convert(s,'',true) as WaterDraft,base=previous?structuredClone(previous):{draft:convert(syntheticWaterSettings(),'',true) as WaterDraft,qualityEnabled:true,treatmentEnabled:true,areas:{},months:[]}
 const result:WaterRaw={...base,draft:{...d,quality:d.quality??base.draft.quality,treatment:d.treatment??base.draft.treatment},qualityEnabled:s.quality!==null,treatmentEnabled:s.treatment!==null}
 result.months=(d.hydrology?.periods??[]).map((p,i)=>d.hydrology?.timeStep==='monthly'?p.month??'':base.draft.hydrology?.timeStep==='monthly'?base.draft.hydrology.periods[i]?.month??'':base.months[i]??'')
 for(const [p,period] of (result.draft.hydrology?.periods??[]).entries())for(const [i,surface] of period.surfaces.entries()){
  const key=p+':'+i,old=result.areas[key]??{manual:'',phase:''}
  result.areas[key]=surface.area.kind==='manual'?{...old,manual:surface.area.areaM2??''}:{...old,phase:surface.area.phase??''}
 }
 return result
}
export function initialWaterRaw():WaterRaw{return waterRawFromSettings(syntheticWaterSettings())}
export function waterDraftValue(raw:WaterRaw,path:WaterPath):unknown{
 let node:unknown=raw.draft
 for(const key of path){if(node===null||typeof node!=='object'||!Object.hasOwn(node,key))return undefined;node=(node as Record<string|number,unknown>)[key]}
 return node
}
export function setWaterDraftValue(raw:WaterRaw,path:WaterPath,value:string):WaterRaw{
 if(!path.length||path.some(k=>k==='__proto__'||k==='constructor'||k==='prototype'))throw new RangeError('Unsupported water control')
 const next=structuredClone(raw);let node:unknown=next.draft
 for(const key of path.slice(0,-1)){if(node===null||typeof node!=='object'||!Object.hasOwn(node,key))throw new RangeError('Unknown water control');node=(node as Record<string|number,unknown>)[key]}
 const key=path.at(-1)!
 if(node===null||typeof node!=='object'||!Object.hasOwn(node,key))throw new RangeError('Unknown water control')
 if(typeof (node as Record<string|number,unknown>)[key]!=='string'&&!(path.length===2&&path[0]==='quality'&&key==='source'&&(node as Record<string,unknown>).source===null))throw new RangeError('Unsupported water control')
 ;(node as Record<string|number,unknown>)[key]=value
 return next
}
export function switchWaterArea(raw:WaterRaw,period:number,index:number,kind:'manual'|'landfill-phase'):WaterRaw{
 const next=structuredClone(raw),surface=next.draft.hydrology?.periods[period]?.surfaces[index]
 if(!surface)throw new RangeError('Missing surface')
 const key=period+':'+index,old=next.areas[key]??{manual:'',phase:''}
 const saved=surface.area.kind==='manual'?{...old,manual:surface.area.areaM2??''}:{...old,phase:surface.area.phase??''}
 next.areas[key]=saved;surface.area=kind==='manual'?{kind,areaM2:saved.manual}:{kind,phase:saved.phase}
 return next
}
export function alignWaterCalendars(raw:WaterRaw):WaterRaw{
 const next=structuredClone(raw),h=next.draft.hydrology
 if(!h)return next
 for(const stage of [next.draft.quality,next.draft.treatment])if(stage)for(const [i,p] of h.periods.entries())if(stage.periods[i]){stage.periods[i].year=p.year;stage.periods[i].month=h.timeStep==='annual'?'':p.month}
 return next
}
/** Explicit activation aligns rows; unknown scientific values remain blank. */
function stageRows<C extends {id:string},P extends StageRow<C>>(current:P[],calendar:NonNullable<WaterDraft['hydrology']>,ids:(index:number)=>string[],empty:()=>P,emptyPollutant:(id:string)=>C,saved?:StageCache<C,P>){
 const cache:StageCache<C,P>=saved??{periods:{},pollutants:{}}
 for(let i=calendar.periods.length;i<current.length;i++)cache.periods[i]=current[i]
 let cells=0
 const periods=calendar.periods.map((p,i)=>{
  const row=current[i]??cache.periods[i]??empty(),wanted=ids(i),dormant=cache.pollutants[i]??[]
  if((cells+=wanted.length)>LEACHATE_LIMITS.cells||wanted.length>LEACHATE_LIMITS.pollutants)throw new RangeError('Water stage cell limit exceeded')
  // Match identities, never reuse another parameter's concentration or removal.
  const active=row.pollutants,kept=dormant.filter(c=>!wanted.includes(c.id)&&!active.some(a=>a.id===c.id)).concat(active.filter(c=>!wanted.includes(c.id)))
  row.pollutants=wanted.map((id,j)=>active[j]?.id===id?active[j]:active.find(c=>c.id===id)??dormant.find(c=>c.id===id)??emptyPollutant(id))
  if(kept.length)cache.pollutants[i]=kept;else delete cache.pollutants[i]
  delete cache.periods[i]
  row.year=p.year;row.month=calendar.timeStep==='annual'?'':p.month
  return row
 })
 const cachedRows=Object.values(cache.periods),cachedPollutants=Object.values(cache.pollutants)
 if(cachedRows.length>LEACHATE_LIMITS.periods||cachedRows.reduce((n,p)=>n+p.pollutants.length,0)+cachedPollutants.reduce((n,p)=>n+p.length,0)>LEACHATE_LIMITS.cells)throw new RangeError('Water inactive draft limit exceeded')
 return {periods,cache:cachedRows.length||cachedPollutants.length?cache:undefined}
}
export function enableWaterStage(raw:WaterRaw,stage:'quality'|'treatment',enabled:boolean):WaterRaw{
 if((stage!=='quality'&&stage!=='treatment')||typeof enabled!=='boolean')throw new RangeError('Unsupported water stage')
 const next=structuredClone(raw)
 next[stage==='quality'?'qualityEnabled':'treatmentEnabled']=enabled
 const h=next.draft.hydrology
 if(!enabled||!h)return next
 if(h.periods.length>LEACHATE_LIMITS.periods)throw new RangeError('Water period limit exceeded')
 const cache=next.stageCache??{}
 if(stage==='quality'){
  const q=next.draft.quality??{source:null,periods:[]},ids=(q.periods[0]??cache.quality?.periods[0])?.pollutants.map(c=>c.id)??[]
  const aligned=stageRows<QualityPeriod['pollutants'][number],QualityPeriod>(q.periods,h,()=>ids,()=>({year:'',month:'',pollutants:[]}),id=>({id,concentrationMgL:''}),cache.quality)
  q.periods=aligned.periods;next.draft.quality=q;cache.quality=aligned.cache
 }
 if(stage==='treatment'||next.treatmentEnabled){
  const t=next.draft.treatment??{source:'quality',periods:[]},q=next.draft.quality
  const aligned=stageRows<TreatmentPeriod['pollutants'][number],TreatmentPeriod>(t.periods,h,i=>(q?.periods[i]??q?.periods[0])?.pollutants.map(c=>c.id)??[],()=>({year:'',month:'',capacityM3PerDay:'',operatingDays:'',waterRecoveryFraction:'',pollutants:[]}),id=>({id,removalFraction:'',residualTransferFraction:''}),cache.treatment)
  t.periods=aligned.periods;next.draft.treatment=t;cache.treatment=aligned.cache
 }
 if(cache.quality||cache.treatment)next.stageCache=cache;else delete next.stageCache
 return next
}
export function switchWaterTimeStep(raw:WaterRaw,timeStep:'monthly'|'annual'):WaterRaw{
 if(timeStep!=='monthly'&&timeStep!=='annual')throw new RangeError('Unsupported water time step')
 const next=structuredClone(raw),h=next.draft.hydrology
 if(!h||h.timeStep===timeStep)return next
 if(h.timeStep==='monthly')next.months=h.periods.map(p=>p.month??'')
 h.timeStep=timeStep
 for(const [i,p] of h.periods.entries())p.month=timeStep==='annual'?'':next.months[i]??''
 return alignWaterCalendars(next)
}
