import {labTransaction,type LabTransaction} from './labTransaction.ts'
/** One atomic route adapter extends the five existing connected model groups. */
import type {TransportProject} from '../../../packages/core/src/transportProject'
import type {TransportRoutes,TransportMode} from '../../../packages/core/src/transportRoutes'
import type {ExpertStatus} from '../../../packages/core/src/syntheticExpertDefaults'
import type {EngineeringPatch} from './engineeringBridge'
import type {OperationsBridge,OperationsTokens} from './operationsBridge'
export type TransportRouteAdapter={read:()=>{input:TransportRoutes|null;statuses:Record<TransportMode,ExpertStatus>;token:string};prepare:(routes:TransportRoutes)=>EngineeringPatch}
export type TransportTokens={operations:OperationsTokens;routes:string}
export type TransportCommit=LabTransaction<TransportTokens>
export function createTransportBridge(operations:OperationsBridge){
 let routes:TransportRouteAdapter|null=null
 const adapter=()=>{if(!routes)throw new RangeError('Independent transport laboratories are not ready.');return routes}
 const tokens=():TransportTokens=>({operations:operations.tokens(),routes:adapter().read().token})
 const guard=(expected:TransportTokens)=>{if(JSON.stringify(tokens())!==JSON.stringify(expected))throw new RangeError('Transport inputs changed. Capture or inspect again.')}
 return {
  registerRoutes(value:TransportRouteAdapter){routes=value;return()=>{if(routes===value)routes=null}},tokens,
  capture(){const route=adapter().read();if(!route.input)throw new RangeError('Correct all three independent route modes before capture.');const base=operations.capture();return {operations:base,routes:structuredClone(route.input),statuses:{...route.statuses},tokens:{operations:base.tokens,routes:route.token}}},
  prepare(next:TransportProject,expected:TransportTokens):TransportCommit{
   guard(expected);const route=adapter().prepare(next.routes),base=operations.prepare(next.operations,expected.operations),after={operations:base.nextTokens,routes:route.nextToken}
   return labTransaction('Transport',guard,expected,after,[route,...base.patches])
  }
 }
}
export type TransportBridge=ReturnType<typeof createTransportBridge>
