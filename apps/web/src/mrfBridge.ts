/** The MRF transaction includes water only when explicitly selected. */
import type {MrfProject,MrfSettings} from '../../../packages/core/src/mrfProject'
import type {EngineeringAdapter} from './engineeringBridge'
import type {MaterialsBridge,MaterialsTokens} from './materialsBridge'
import type {WaterBridge} from './waterBridge'
export type MrfTokens={materials:MaterialsTokens;water:string|null;mrf:string}
export type MrfCommit={nextTokens:MrfTokens;commit:(city:()=>void)=>void;revert:(city:()=>void)=>void}
export function createMrfBridge(materials:MaterialsBridge,water:WaterBridge){
 let adapter:EngineeringAdapter<MrfSettings>|null=null,requested=false
 const listeners=new Set<()=>void>(),waiting=new Set<()=>void>()
 const current=()=>{if(!adapter)throw new RangeError('MRF laboratory is not ready.');return adapter}
 const tokens=(includeWater=false):MrfTokens=>({materials:materials.tokens(),water:includeWater?water.tokens().water:null,mrf:current().read().token})
 const guard=(expected:MrfTokens)=>{if(JSON.stringify(tokens(expected.water!==null))!==JSON.stringify(expected))throw new RangeError('MRF or included upstream inputs changed. Capture or inspect again.')}
 return {
  isRequested:()=>requested,
  subscribeLoading(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}},
  ensureLoaded():Promise<void>{if(adapter)return Promise.resolve();return new Promise((resolve,reject)=>{const done=()=>{clearTimeout(timer);waiting.delete(done);resolve()},timer=setTimeout(()=>{waiting.delete(done);reject(new RangeError('MRF laboratory did not finish loading.'))},15000);waiting.add(done);requested=true;for(const listener of listeners)listener()})},
  register(a:EngineeringAdapter<MrfSettings>){adapter=a;for(const done of [...waiting])done();return()=>{if(adapter===a)adapter=null}},
  tokens,
  capture(includeWater=false){const r=current().read();if(!r.input)throw new RangeError('Correct the MRF input format before capture.');const w=includeWater?water.capture():null,base=w?.materials??materials.capture();return {materials:base,water:w,settings:structuredClone(r.input),status:r.status,tokens:{materials:base.tokens,water:w?.tokens.water??null,mrf:r.token}}},
  prepare(next:MrfProject,expected:MrfTokens):MrfCommit{
   if((next.water!==null)!==(expected.water!==null))throw new RangeError('MRF water scope changed. Inspect again.')
   guard(expected);const patch=current().prepare(next.mrf),base=next.water?water.prepare(next.water,{materials:expected.materials,water:expected.water!}):materials.prepare(next.material,expected.materials)
   const nextBase=next.water?(base as ReturnType<WaterBridge['prepare']>).nextTokens:null,after:MrfTokens={materials:nextBase?.materials??(base as ReturnType<MaterialsBridge['prepare']>).nextTokens,water:nextBase?.water??null,mrf:patch.nextToken}
   let applied=false,restored=false
   return {nextTokens:after,commit(city){if(applied)throw new RangeError('MRF transaction already applied.');guard(expected);base.commit(()=>{city();patch.apply()});applied=true},revert(city){if(!applied||restored)throw new RangeError('No MRF application to revert.');guard(after);base.revert(()=>{city();patch.restore()});restored=true}}
  }
 }
}
export type MrfBridge=ReturnType<typeof createMrfBridge>
