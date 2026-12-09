/** Two concrete model adapters. No storage, calculation or generic plugin registration. */
import type {ExpertStatus} from '../../../packages/core/src/syntheticExpertDefaults'
import type {LandfillSettings,GasSettings} from './engineeringLabAdapters'
export type EngineeringTokens={landfill:string;gas:string}
type Snapshot<T>={input:T|null;status:ExpertStatus;token:string}
export type EngineeringPatch={nextToken:string;apply:()=>void;restore:()=>void}
export type EngineeringAdapter<T>={read:()=>Snapshot<T>;prepare:(value:T)=>EngineeringPatch}
export type EngineeringCommit={nextTokens:EngineeringTokens;commit:(city:()=>void)=>void;revert:(city:()=>void)=>void}
export function createEngineeringBridge(){
 let landfill:EngineeringAdapter<LandfillSettings>|null=null,gas:EngineeringAdapter<GasSettings>|null=null
 let landfillToken=''
 const landfillListeners=new Set<()=>void>()
 const adapters=()=>{if(!landfill||!gas)throw new RangeError('Engineering laboratories are not ready.');return {landfill,gas}}
 const tokens=():EngineeringTokens=>{const a=adapters();return {landfill:a.landfill.read().token,gas:a.gas.read().token}}
 const guard=(expected:EngineeringTokens)=>{const current=tokens();if(current.landfill!==expected.landfill||current.gas!==expected.gas)throw new RangeError('Engineering inputs changed. Capture or inspect again.')}
 return {
  registerLandfill(a:EngineeringAdapter<LandfillSettings>){landfill=a;const next=a.read().token;if(next!==landfillToken){landfillToken=next;for(const listener of landfillListeners)listener()}return()=>{if(landfill===a)landfill=null}},
  subscribeLandfill(listener:()=>void){landfillListeners.add(listener);return()=>{landfillListeners.delete(listener)}},
  getLandfillToken:()=>landfillToken,
  landfillSnapshot:()=>landfill?.read()??null,
  registerGas(a:EngineeringAdapter<GasSettings>){gas=a;return()=>{if(gas===a)gas=null}},
  tokens,
  capture(){const a=adapters(),l=a.landfill.read(),g=a.gas.read();if(!l.input||!g.input)throw new RangeError('Correct both connected engineering models before capture.');return {landfill:structuredClone(l.input),gas:structuredClone(g.input),statuses:{landfill:l.status,gas:g.status},tokens:{landfill:l.token,gas:g.token}}},
  prepare(next:{landfill:LandfillSettings;gas:GasSettings},expected:EngineeringTokens):EngineeringCommit{
   guard(expected);const a=adapters(),l=a.landfill.prepare(next.landfill),g=a.gas.prepare(next.gas)
   let applied=false,restored=false
   return {
    nextTokens:{landfill:l.nextToken,gas:g.nextToken},
    commit(city){if(applied)throw new RangeError('Engineering transaction already applied.');guard(expected);city();l.apply();g.apply();applied=true},
    revert(city){if(!applied||restored)throw new RangeError('No engineering application to revert.');guard({landfill:l.nextToken,gas:g.nextToken});city();l.restore();g.restore();restored=true}
   }
  }
 }
}
export type EngineeringBridge=ReturnType<typeof createEngineeringBridge>
