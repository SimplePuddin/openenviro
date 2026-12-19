import {labTransaction,type LabTransaction} from './labTransaction.ts'
/** Two concrete model adapters. No storage, calculation or generic plugin registration. */
import type {ExpertStatus} from '../../../packages/core/src/syntheticExpertDefaults'
import type {LandfillSettings,GasSettings} from './engineeringLabAdapters'
export type EngineeringTokens={landfill:string;gas:string}
type Snapshot<T>={input:T|null;status:ExpertStatus;token:string}
export type EngineeringPatch=import('./labTransaction.ts').LabPatch
export type EngineeringAdapter<T>={read:()=>Snapshot<T>;prepare:(value:T)=>EngineeringPatch}
export type EngineeringCommit=LabTransaction<EngineeringTokens>
export function createEngineeringBridge(){
 let landfill:EngineeringAdapter<LandfillSettings>|null=null,gas:EngineeringAdapter<GasSettings>|null=null
 let landfillToken:string|null=null
 const landfillListeners=new Set<()=>void>()
 const adapters=()=>{if(!landfill||!gas)throw new RangeError('Engineering laboratories are not ready.');return {landfill,gas}}
 const tokens=():EngineeringTokens=>{const a=adapters();return {landfill:a.landfill.read().token,gas:a.gas.read().token}}
 const guard=(expected:EngineeringTokens)=>{const current=tokens();if(current.landfill!==expected.landfill||current.gas!==expected.gas)throw new RangeError('Engineering inputs changed. Capture or inspect again.')}
 return {
  registerLandfill(a:EngineeringAdapter<LandfillSettings>){
   landfill=a
   const next=a.read().token
   if(next!==landfillToken){
    landfillToken=next
    for(const listener of landfillListeners)listener()
   }
   return()=>{
    if(landfill!==a)return
    landfill=null
    // Ignore an ordinary layout-effect replacement within the same commit.
    queueMicrotask(()=>{
     if(landfill||landfillToken===null)return
     landfillToken=null
     for(const listener of landfillListeners)listener()
    })
   }
  },
  subscribeLandfill(listener:()=>void){landfillListeners.add(listener);return()=>{landfillListeners.delete(listener)}},
  getLandfillToken:()=>landfill?landfillToken:null,
  landfillSnapshot:()=>landfill?.read()??null,
  registerGas(a:EngineeringAdapter<GasSettings>){gas=a;return()=>{if(gas===a)gas=null}},
  tokens,
  capture(){const a=adapters(),l=a.landfill.read(),g=a.gas.read();if(!l.input||!g.input)throw new RangeError('Correct both connected engineering models before capture.');return {landfill:structuredClone(l.input),gas:structuredClone(g.input),statuses:{landfill:l.status,gas:g.status},tokens:{landfill:l.token,gas:g.token}}},
  prepare(next:{landfill:LandfillSettings;gas:GasSettings},expected:EngineeringTokens):EngineeringCommit{
   guard(expected);const a=adapters(),l=a.landfill.prepare(next.landfill),g=a.gas.prepare(next.gas)
   return labTransaction('Engineering',guard,expected,{landfill:l.nextToken,gas:g.nextToken},[l,g])
  }
 }
}
export type EngineeringBridge=ReturnType<typeof createEngineeringBridge>
