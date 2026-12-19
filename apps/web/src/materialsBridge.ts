import {labTransaction,type LabTransaction} from './labTransaction.ts'
/** Three actual characterization adapters compose with the eight existing model groups. */
import type {MaterialProject} from '../../../packages/core/src/materialProject'
import type {MaterialPhysicalSettings,MaterialElementalSettings,MaterialBiodegradabilitySettings,MaterialSettings} from '../../../packages/core/src/materialCharacterization'
import type {EngineeringAdapter} from './engineeringBridge'
import type {TransportBridge,TransportTokens} from './transportBridge'
export type MaterialsTokens={transport:TransportTokens;physical:string;elemental:string;biodegradability:string}
export type MaterialsCommit=LabTransaction<MaterialsTokens>
export function createMaterialsBridge(transport:TransportBridge){
 let physical:EngineeringAdapter<MaterialPhysicalSettings>|null=null,elemental:EngineeringAdapter<MaterialElementalSettings>|null=null,biodegradability:EngineeringAdapter<MaterialBiodegradabilitySettings>|null=null
 let transferLoad:number|null=null
 const listeners=new Set<()=>void>()
 let materialToken:readonly string[]|null=null
 const materialListeners=new Set<()=>void>()
 // Layout effects clean up before reattaching on every render. The getter
 // reflects absence immediately. Publish a missing source only if it is
 // still absent at the end of the commit, including a full unmount.
 const ready=()=>Boolean(physical&&elemental&&biodegradability)
 const publishMaterial=()=>{
  if(!physical||!elemental||!biodegradability)return
  const next=[physical.read().token,elemental.read().token,biodegradability.read().token]
  if(materialToken&&next.every((v,i)=>v===materialToken?.[i]))return
  materialToken=Object.freeze(next)
  for(const listener of materialListeners)listener()
 }
 const removed=()=>{
  if(ready()||!materialToken)return
  materialToken=null
  for(const listener of materialListeners)listener()
 }
 const adapters=()=>{if(!physical||!elemental||!biodegradability)throw new RangeError('Material laboratories are not ready.');return {physical,elemental,biodegradability}}
 const tokens=():MaterialsTokens=>{const a=adapters();return {transport:transport.tokens(),physical:a.physical.read().token,elemental:a.elemental.read().token,biodegradability:a.biodegradability.read().token}}
 const guard=(expected:MaterialsTokens)=>{if(JSON.stringify(tokens())!==JSON.stringify(expected))throw new RangeError('Material inputs changed. Capture or inspect again.')}
 return {
  registerPhysical(a:EngineeringAdapter<MaterialPhysicalSettings>){physical=a;publishMaterial();return()=>{if(physical===a){physical=null;queueMicrotask(removed)}}},
  registerElemental(a:EngineeringAdapter<MaterialElementalSettings>){elemental=a;publishMaterial();return()=>{if(elemental===a){elemental=null;queueMicrotask(removed)}}},
  registerBiodegradability(a:EngineeringAdapter<MaterialBiodegradabilitySettings>){biodegradability=a;publishMaterial();return()=>{if(biodegradability===a){biodegradability=null;queueMicrotask(removed)}}},
  subscribeMaterial(listener:()=>void){materialListeners.add(listener);return()=>{materialListeners.delete(listener)}},
  getMaterialToken:()=>ready()?materialToken:null,
  materialSnapshot():MaterialSettings|null{const p=physical?.read().input,e=elemental?.read().input,b=biodegradability?.read().input;return p&&e&&b?structuredClone({physical:p,elemental:e,biodegradability:b}):null},
  subscribeTransferLoad(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
  getTransferLoad:()=>transferLoad,
  publishTransferLoad(value:number|null){const next=value!==null&&Number.isFinite(value)&&value>=0?value:null;if(Object.is(next,transferLoad))return;transferLoad=next;for(const listener of listeners)listener()},
  tokens,
  capture(){const a=adapters(),p=a.physical.read(),e=a.elemental.read(),b=a.biodegradability.read();if(!p.input||!e.input||!b.input)throw new RangeError('Correct all three material laboratories before capture.');const base=transport.capture();return {transport:base,settings:{physical:structuredClone(p.input),elemental:structuredClone(e.input),biodegradability:structuredClone(b.input)},statuses:{physical:p.status,elemental:e.status,biodegradability:b.status},tokens:{transport:base.tokens,physical:p.token,elemental:e.token,biodegradability:b.token}}},
  prepare(next:MaterialProject,expected:MaterialsTokens):MaterialsCommit{
   guard(expected);const a=adapters(),p=a.physical.prepare(next.physical),e=a.elemental.prepare(next.elemental),b=a.biodegradability.prepare(next.biodegradability),base=transport.prepare(next.transport,expected.transport),after={transport:base.nextTokens,physical:p.nextToken,elemental:e.nextToken,biodegradability:b.nextToken}
   return labTransaction('Material',guard,expected,after,[p,e,b,...base.patches])
  }
 }
}
export type MaterialsBridge=ReturnType<typeof createMaterialsBridge>
