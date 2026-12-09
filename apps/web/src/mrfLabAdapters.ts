/** UI-only drafts. Numeric strings, inactive sources and optional drafts remain lossless. */
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import {MRF_ELEMENTS,MRF_LIMITS} from '../../../packages/core/src/mrf.ts'
import {parseMrfSettings,type MrfSettings,MRF_COMPONENT_NUMBERS,MRF_STAGE_NUMBERS} from '../../../packages/core/src/mrfSettings.ts'
type Draft<T>=T extends number?string:T extends readonly (infer U)[]?Draft<U>[]:T extends object?{[K in keyof T]:Draft<T[K]>}:T
type BaseDraft=Draft<MrfSettings>
export type MrfDraft=Omit<BaseDraft,'landfill'>&{landfill:(Omit<NonNullable<BaseDraft['landfill']>,'routes'>&{routes:{key:string;destination:'landfill'|'external'|''}[]})|null}
export type MrfComponentDraft=Extract<MrfDraft['source'],{kind:'manual'}>['components'][number]
export type MrfStageDraft=MrfDraft['stages'][number]
type AllocationCache={stageId:string;outputId:string;componentId:string;fraction:string|null;target:boolean}
export type MrfRaw={draft:MrfDraft;pricingEnabled:boolean;landfillEnabled:boolean;manual:MrfComponentDraft[];linkedIds:string[];allocationCache:AllocationCache[]}
export type MrfPath=readonly (string|number)[]
const numeric=new Set<string>([...MRF_COMPONENT_NUMBERS,...MRF_ELEMENTS,...MRF_STAGE_NUMBERS,'periodDays','fraction','marketedFraction','pricePerTonne','startYear','endYear'])
function convert(value:unknown,key:string,toRaw:boolean):unknown{
 if(numeric.has(key)){if(toRaw)return value===null?'':String(value);if(value===null||value==='')return null;if(typeof value!=='string')throw new RangeError('Invalid MRF draft');if(!value.trim())return null;const n=parseCanonicalEngineeringNumber(value);if(!Number.isFinite(n))throw new RangeError('Enter finite MRF inputs');return n}
 if(key==='destination')return toRaw?(value??''):(value===''?null:value)
 if(Array.isArray(value))return value.map(v=>convert(v,'',toRaw))
 if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,convert(v,k,toRaw)]))
 return value
}
const declaration=()=>({kind:'ASSUMPTION' as const,citation:'',location:'',periodOfRecord:'',retrievedAt:'',note:''})
export const emptyMrfComponent=(id:string):MrfComponentDraft=>({id,wetMass:'',waterMass:'',dryMass:'',elementMasses:{C:'',H:'',O:'',N:'',S:'',P:''},uncharacterizedDryMass:'',biodegradableDryMass:'',remainingDryMass:''})
export const mrfComponentIds=(raw:MrfRaw):string[]=>raw.draft.source.kind==='manual'?raw.draft.source.components.map(c=>c.id):raw.draft.source.componentIds
const unique=(base:string,ids:string[])=>{let i=1;while(ids.includes(base+i))i++;return base+i}
const allocation=(ids:string[])=>ids.map(componentId=>({componentId,fraction:''}))
export function initialMrfRaw():MrfRaw{
 const component=emptyMrfComponent('material-1'),ids=[component.id]
 return {draft:{periodDays:'',source:{kind:'manual',components:[component]},stages:[{id:'stage-1',capacityTonnesPerHour:'',operatingHours:'',availabilityFraction:'',products:[{id:'product-1',targetComponentIds:[],allocations:allocation(ids)}],otherOutflow:{id:'other-1',allocations:allocation(ids)}}],pricing:{currency:'',priceDate:'',source:{kind:'ASSUMPTION',citation:''},products:[{productId:'product-1',marketedFraction:'',pricePerTonne:''}]},landfill:{startYear:'',endYear:'',assumption:null,routes:[],citation:'',note:''},metadata:{feed:declaration(),process:declaration()}},pricingEnabled:false,landfillEnabled:false,manual:[structuredClone(component)],linkedIds:[],allocationCache:[]}
}
export function mrfSettingsFromRaw(raw:MrfRaw):MrfSettings{return parseMrfSettings(convert({...raw.draft,pricing:raw.pricingEnabled?raw.draft.pricing:null,landfill:raw.landfillEnabled?raw.draft.landfill:null},'',false))}
export function mrfRawFromSettings(value:MrfSettings,previous?:MrfRaw):MrfRaw{
 const settings=parseMrfSettings(value),draft=convert(settings,'',true) as MrfDraft,base=previous?structuredClone(previous):initialMrfRaw()
 return {...base,draft:{...draft,pricing:draft.pricing??base.draft.pricing,landfill:draft.landfill??base.draft.landfill},pricingEnabled:settings.pricing!==null,landfillEnabled:settings.landfill!==null,manual:draft.source.kind==='manual'?structuredClone(draft.source.components):base.manual,linkedIds:draft.source.kind==='material'?[...draft.source.componentIds]:base.linkedIds}
}
export function mrfDraftValue(raw:MrfRaw,path:MrfPath):unknown{let node:unknown=raw.draft;for(const key of path){if(node===null||typeof node!=='object'||!Object.hasOwn(node,key))return undefined;node=(node as Record<string|number,unknown>)[key]}return node}
export function setMrfDraftValue(raw:MrfRaw,path:MrfPath,value:string):MrfRaw{
 if(!path.length||path.some(k=>k==='__proto__'||k==='constructor'||k==='prototype'))throw new RangeError('Unsupported MRF control')
 const next=structuredClone(raw);let node:unknown=next.draft
 for(const key of path.slice(0,-1)){if(node===null||typeof node!=='object'||!Object.hasOwn(node,key))throw new RangeError('Unknown MRF control');node=(node as Record<string|number,unknown>)[key]}
 const key=path.at(-1)!
 if(node===null||typeof node!=='object'||!Object.hasOwn(node,key)||typeof (node as Record<string|number,unknown>)[key]!=='string')throw new RangeError('Unsupported MRF control')
 ;(node as Record<string|number,unknown>)[key]=value;return next
}
export function clearMrfNumbers(raw:MrfRaw):MrfRaw{
 const clear=(value:unknown,key:string):unknown=>numeric.has(key)?'':Array.isArray(value)?value.map(v=>clear(v,'')):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,clear(v,k)])):value
 const n=structuredClone(raw);n.draft=clear(n.draft,'') as MrfDraft;n.manual=clear(n.manual,'') as MrfComponentDraft[];n.allocationCache=n.allocationCache.map(c=>({...c,fraction:''}));return n
}
export function switchMrfSource(raw:MrfRaw,kind:'manual'|'material'):MrfRaw{
 const n=structuredClone(raw),old=n.draft.source;if(old.kind===kind)return n
 if(old.kind==='manual')n.manual=old.components;else n.linkedIds=[...old.componentIds]
 n.draft.source=kind==='manual'?{kind,components:structuredClone(n.manual)}:{kind,componentIds:[...n.linkedIds]};return n
}
/** Identity matching is explicit. No old coefficient is reassigned by row position. */
export function alignMrfComponents(raw:MrfRaw,ids:string[]):MrfRaw{
 if(!ids.length||ids.length>MRF_LIMITS.components||new Set(ids).size!==ids.length)throw new RangeError('MRF component limit or duplicate identity')
 const n=structuredClone(raw),cache=[...n.allocationCache]
 for(const stage of n.draft.stages)for(const output of [...stage.products,stage.otherOutflow]){
  const wanted=(componentId:string)=>ids.includes(componentId),targets='targetComponentIds' in output?output.targetComponentIds as string[]:[]
  for(const row of output.allocations)if(!wanted(row.componentId)){
   const previous=cache.findIndex(c=>c.stageId===stage.id&&c.outputId===output.id&&c.componentId===row.componentId)
   const saved={stageId:stage.id,outputId:output.id,componentId:row.componentId,fraction:row.fraction,target:targets.includes(row.componentId)}
   if(previous>=0)cache[previous]=saved;else cache.push(saved)
  }
  const restored=ids.map(componentId=>cache.find(c=>c.stageId===stage.id&&c.outputId===output.id&&c.componentId===componentId))
  output.allocations=ids.map((componentId,i)=>({componentId,fraction:output.allocations.find(c=>c.componentId===componentId)?.fraction??restored[i]?.fraction??''}))
  if('targetComponentIds' in output)output.targetComponentIds=ids.filter((id,i)=>targets.includes(id)||restored[i]?.target)
 }
 n.allocationCache=cache.filter(c=>!ids.includes(c.componentId))
 if(n.allocationCache.length>MRF_LIMITS.stages*(MRF_LIMITS.productsPerStage+1)*MRF_LIMITS.components)throw new RangeError('MRF inactive matrix limit exceeded')
 if(n.draft.source.kind==='material'){n.draft.source.componentIds=[...ids];n.linkedIds=[...ids]}
 return n
}
export function renameMrfComponent(raw:MrfRaw,index:number,id:string):MrfRaw{
 const n=structuredClone(raw);if(n.draft.source.kind!=='manual'||!n.draft.source.components[index])throw new RangeError('Unknown MRF component')
 const old=n.draft.source.components[index].id;n.draft.source.components[index].id=id
 for(const stage of n.draft.stages)for(const output of [...stage.products,stage.otherOutflow]){for(const row of output.allocations)if(row.componentId===old)row.componentId=id;if('targetComponentIds' in output)output.targetComponentIds=(output.targetComponentIds as string[]).map(c=>c===old?id:c)}
 for(const row of n.allocationCache)if(row.componentId===old)row.componentId=id
 return n
}
export function addMrfComponent(raw:MrfRaw):MrfRaw{
 const n=structuredClone(raw);if(n.draft.source.kind!=='manual'||n.draft.source.components.length>=MRF_LIMITS.components)throw new RangeError('MRF component limit')
 n.draft.source.components.push(emptyMrfComponent(unique('material-',mrfComponentIds(n))));return alignMrfComponents(n,mrfComponentIds(n))
}
export function alignMrfPrices(raw:MrfRaw):MrfRaw{
 const n=structuredClone(raw),p=n.draft.pricing;if(p)p.products=n.draft.stages.flatMap(s=>s.products.map(row=>p.products.find(v=>v.productId===row.id)??{productId:row.id,marketedFraction:'',pricePerTonne:''}));return n
}
export function addMrfStage(raw:MrfRaw):MrfRaw{
 const n=structuredClone(raw);if(n.draft.stages.length>=MRF_LIMITS.stages)throw new RangeError('MRF stage limit')
 const ids=mrfComponentIds(n),id=unique('stage-',n.draft.stages.map(s=>s.id)),productId=unique('product-',n.draft.stages.flatMap(s=>s.products.map(p=>p.id)))
 n.draft.stages.push({id,capacityTonnesPerHour:'',operatingHours:'',availabilityFraction:'',products:[{id:productId,targetComponentIds:[],allocations:allocation(ids)}],otherOutflow:{id:id+'-other',allocations:allocation(ids)}});return alignMrfPrices(n)
}
export function addMrfProduct(raw:MrfRaw,index:number):MrfRaw{
 const n=structuredClone(raw),stage=n.draft.stages[index];if(!stage||stage.products.length>=MRF_LIMITS.productsPerStage)throw new RangeError('MRF product limit')
 stage.products.push({id:unique('product-',n.draft.stages.flatMap(s=>s.products.map(p=>p.id))),targetComponentIds:[],allocations:allocation(mrfComponentIds(n))});return alignMrfPrices(n)
}
