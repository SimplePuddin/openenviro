/** Canonical active route controls; inactive raw fields remain local. */
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import type {TransportLoad,TransportLoadStream} from '../../../packages/core/src/transportLoad.ts'
import type {TransportMode,TransportRoutes,TransportHcsSettings,TransportScsSettings,TransportTransferSettings} from '../../../packages/core/src/transportRoutes.ts'
import type {compareFleetNetwork} from '../../../packages/core/src/fleetComparison.ts'
export type {TransportMode}
export type TransportDraft=Record<'dailyWaste'|'haulOneWayKm'|'shiftHours'|'offRoutePercent'|'depotMinutes'|'nominalPayload'|'utilizationPercent'|'pickupMinutes'|'unloadingMinutes'|'siteMinutes'|'localDistanceKm'|'localA'|'localB'|'haulA'|'haulB'|'containerVolume'|'looseDensity'|'vehicleVolume'|'compactionFactor'|'maxPayload'|'serviceMinutes'|'betweenMinutes'|'betweenDistanceKm',string>
export type TransportLoadDraft={source:'manual'|TransportLoadStream;share:string}
export type TransportRaw={drafts:Record<TransportMode,TransportDraft>;loads:Record<TransportMode,TransportLoadDraft>;mode:TransportMode}
const number=(value:string)=>{const n=parseCanonicalEngineeringNumber(value);if(!value.trim()||!Number.isFinite(n))throw new RangeError('Complete all required route inputs.');return n}
const raw=(value:number)=>{if(!Number.isFinite(value))throw new RangeError('Route setting must be finite.');return String(value)}
const pct=(value:number)=>raw(value*100)
export function routeLoadFromDraft(load:TransportLoadDraft):TransportLoad{return load.source==='manual'?{kind:'manual'}:{kind:'stream',stream:load.source,share:number(load.share)/100}}
export function initialTransportLoads():TransportRaw['loads']{return {hcs:{source:'manual',share:'100'},scs:{source:'manual',share:'100'},transfer:{source:'manual',share:'100'}}}
/** Match the existing portable operations boundary before publishing a live source. */
export function validatedFleetNetworkResult(result:ReturnType<typeof compareFleetNetwork>):ReturnType<typeof compareFleetNetwork>{
 if(result.rows.some(row=>!Number.isSafeInteger(row.scs.volumeLimit)||!Number.isSafeInteger(row.scs.massLimit)))throw new RangeError('Fleet SCS capacity limits exceed safe integers.')
 JSON.stringify(result,(_key,value:unknown)=>{if(typeof value==='number'&&!Number.isFinite(value))throw new RangeError('Fleet network results must be finite.');return value})
 return result
}
export function routeSettingsFromDraft(mode:'hcs',draft:TransportDraft,load:TransportLoadDraft):TransportHcsSettings
export function routeSettingsFromDraft(mode:'scs',draft:TransportDraft,load:TransportLoadDraft):TransportScsSettings
export function routeSettingsFromDraft(mode:'transfer',draft:TransportDraft,load:TransportLoadDraft):TransportTransferSettings
export function routeSettingsFromDraft(mode:TransportMode,draft:TransportDraft,load:TransportLoadDraft):TransportRoutes[TransportMode]
export function routeSettingsFromDraft(mode:TransportMode,draft:TransportDraft,selection:TransportLoadDraft):TransportRoutes[TransportMode]{
 const n=(key:keyof TransportDraft)=>number(draft[key]),load=routeLoadFromDraft(selection)
 const common={dailyWaste:load.kind==='manual'?n('dailyWaste'):0,utilization:n('utilizationPercent')/100,siteMinutes:n('siteMinutes'),haulOneWayKm:n('haulOneWayKm'),haulA:n('haulA'),haulB:n('haulB'),shiftHours:n('shiftHours'),offRouteFraction:n('offRoutePercent')/100,depotMinutes:n('depotMinutes')}
 if(mode==='scs')return {load,input:{...common,containerVolume:n('containerVolume'),looseDensity:n('looseDensity'),vehicleVolume:n('vehicleVolume'),compactionFactor:n('compactionFactor'),maxPayload:n('maxPayload'),serviceMinutes:n('serviceMinutes'),betweenMinutes:n('betweenMinutes'),betweenDistanceKm:n('betweenDistanceKm')}}
 const input={...common,nominalPayload:n('nominalPayload'),unloadingMinutes:n('unloadingMinutes')}
 return mode==='hcs'?{load,input:{...input,pickupMinutes:n('pickupMinutes'),localDistanceKm:n('localDistanceKm'),localA:n('localA'),localB:n('localB')}}:{load,input:{...input,loadingMinutes:n('pickupMinutes')}}
}
export function transportRoutesFromDraft(raw:TransportRaw):TransportRoutes{return {hcs:routeSettingsFromDraft('hcs',raw.drafts.hcs,raw.loads.hcs),scs:routeSettingsFromDraft('scs',raw.drafts.scs,raw.loads.scs),transfer:routeSettingsFromDraft('transfer',raw.drafts.transfer,raw.loads.transfer)}}
export function transportSettingsDraft(current:TransportRaw,routes:TransportRoutes):TransportRaw{
 const next=structuredClone(current)
 for(const mode of ['hcs','scs','transfer'] as const){
  const setting=routes[mode],input=setting.input,draft=next.drafts[mode]
  if(setting.load.kind==='manual'){draft.dailyWaste=raw(input.dailyWaste);next.loads[mode]={...next.loads[mode],source:'manual'}}
  else{if(input.dailyWaste!==0)throw new RangeError('Bound route requires an inactive zero placeholder.');next.loads[mode]={source:setting.load.stream,share:pct(setting.load.share)}}
  for(const [key,value] of Object.entries(input)){
   if(key==='dailyWaste')continue
   if(key==='utilization')draft.utilizationPercent=pct(value)
   else if(key==='offRouteFraction')draft.offRoutePercent=pct(value)
   else if(key==='loadingMinutes')draft.pickupMinutes=raw(value)
   else if(Object.hasOwn(draft,key))draft[key as keyof TransportDraft]=raw(value)
   else throw new RangeError('Unsupported route control '+key)
  }
 }
 return next
}
