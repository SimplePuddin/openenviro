/** Compose the three operating adapters with the existing two-model transaction. */
import type {OperationsProject,OperationsFleetSettings,OperationsCompostSettings} from '../../../packages/core/src/operationsProject'
import type {FleetEconomicsInput} from '../../../packages/core/src/fleetEconomics'
import type {EngineeringAdapter,EngineeringBridge,EngineeringTokens} from './engineeringBridge'
export type OperationsTokens={engineering:EngineeringTokens;fleet:string;economics:string;compost:string}
export type OperationsCommit={nextTokens:OperationsTokens;commit:(city:()=>void)=>void;revert:(city:()=>void)=>void}
export function createOperationsBridge(engineering:EngineeringBridge){
 let fleet:EngineeringAdapter<OperationsFleetSettings>|null=null,economics:EngineeringAdapter<FleetEconomicsInput>|null=null,compost:EngineeringAdapter<OperationsCompostSettings>|null=null
 const adapters=()=>{if(!fleet||!economics||!compost)throw new RangeError('Operating laboratories are not ready.');return {fleet,economics,compost}}
 const tokens=():OperationsTokens=>{const a=adapters();return {engineering:engineering.tokens(),fleet:a.fleet.read().token,economics:a.economics.read().token,compost:a.compost.read().token}}
 const guard=(expected:OperationsTokens)=>{const current=tokens();if(current.fleet!==expected.fleet||current.economics!==expected.economics||current.compost!==expected.compost||current.engineering.landfill!==expected.engineering.landfill||current.engineering.gas!==expected.engineering.gas)throw new RangeError('Operating inputs changed. Capture or inspect again.')}
 return {
  registerFleet(a:EngineeringAdapter<OperationsFleetSettings>){fleet=a;return()=>{if(fleet===a)fleet=null}},
  registerEconomics(a:EngineeringAdapter<FleetEconomicsInput>){economics=a;return()=>{if(economics===a)economics=null}},
  registerCompost(a:EngineeringAdapter<OperationsCompostSettings>){compost=a;return()=>{if(compost===a)compost=null}},
  tokens,
  capture(){const a=adapters(),f=a.fleet.read(),e=a.economics.read(),c=a.compost.read(),base=engineering.capture();if(!f.input||!e.input||!c.input)throw new RangeError('Correct the connected operating inputs before capture.');return {engineering:base,fleet:structuredClone(f.input),economics:structuredClone(e.input),compost:structuredClone(c.input),statuses:{fleet:f.status,economics:e.status,compost:c.status},tokens:{engineering:base.tokens,fleet:f.token,economics:e.token,compost:c.token}}},
  prepare(next:OperationsProject,expected:OperationsTokens):OperationsCommit{
   guard(expected);const a=adapters(),f=a.fleet.prepare(next.fleet),e=a.economics.prepare(next.economics),c=a.compost.prepare(next.compost),base=engineering.prepare(next.engineering,expected.engineering)
   let applied=false,restored=false
   const after={engineering:base.nextTokens,fleet:f.nextToken,economics:e.nextToken,compost:c.nextToken}
   return {nextTokens:after,
    commit(city){if(applied)throw new RangeError('Operations transaction already applied.');guard(expected);base.commit(()=>{city();f.apply();e.apply();c.apply()});applied=true},
    revert(city){if(!applied||restored)throw new RangeError('No operations application to revert.');guard(after);base.revert(()=>{city();f.restore();e.restore();c.restore()});restored=true}
   }
  }
 }
}
export type OperationsBridge=ReturnType<typeof createOperationsBridge>
