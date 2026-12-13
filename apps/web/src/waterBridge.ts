import {labTransaction,type LabTransaction} from './labTransaction.ts'
/** One concrete water laboratory composes with the existing material transaction. */
import type {WaterProject,WaterSettings} from '../../../packages/core/src/waterProject'
import type {EngineeringAdapter} from './engineeringBridge'
import type {MaterialsBridge,MaterialsTokens} from './materialsBridge'
export type WaterTokens={materials:MaterialsTokens;water:string}
export type WaterCommit=LabTransaction<WaterTokens>
export function createWaterBridge(materials:MaterialsBridge){
 let adapter:EngineeringAdapter<WaterSettings>|null=null,requested=false
 const listeners=new Set<()=>void>(),waiting=new Set<()=>void>()
 const current=()=>{if(!adapter)throw new RangeError('Water laboratory is not ready.');return adapter}
 const tokens=():WaterTokens=>({materials:materials.tokens(),water:current().read().token})
 const guard=(expected:WaterTokens)=>{if(JSON.stringify(tokens())!==JSON.stringify(expected))throw new RangeError('Water or upstream inputs changed. Capture or inspect again.')}
 return {
  isRequested:()=>requested,
  subscribeLoading(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
  ensureLoaded():Promise<void>{
   if(adapter)return Promise.resolve()
   return new Promise((resolve,reject)=>{
    const done=()=>{clearTimeout(timer);waiting.delete(done);resolve()}
    const timer=setTimeout(()=>{waiting.delete(done);reject(new RangeError('Water laboratory did not finish loading.'))},15000)
    waiting.add(done);requested=true;for(const listener of listeners)listener()
   })
  },
  register(a:EngineeringAdapter<WaterSettings>){adapter=a;for(const done of [...waiting])done();return()=>{if(adapter===a)adapter=null}},
  tokens,
  capture(){const w=current().read();if(!w.input)throw new RangeError('Correct the water laboratory inputs before capture.');const base=materials.capture();return {materials:base,settings:structuredClone(w.input),status:w.status,tokens:{materials:base.tokens,water:w.token}}},
  prepare(next:WaterProject,expected:WaterTokens):WaterCommit{
   guard(expected);const w=current().prepare({hydrology:next.hydrology,quality:next.quality,treatment:next.treatment,metadata:next.metadata}),base=materials.prepare(next.material,expected.materials),after={materials:base.nextTokens,water:w.nextToken}
   return labTransaction('Water',guard,expected,after,[w,...base.patches])
  }
 }
}
export type WaterBridge=ReturnType<typeof createWaterBridge>
