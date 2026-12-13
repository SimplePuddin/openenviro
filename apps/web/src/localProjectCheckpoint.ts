/** Explicit local checkpoints. The live writers use one exclusive lock per storage key. */
import {parseProjectJson,serializeProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
export const PROJECT_CHECKPOINT_KEY='openenviro.shared-project.v1'
export const GUIDED_CHECKPOINT_KEY='openenviro.guided-draft.v1'
export type Checkpoint<T>={raw:string|null;value:T|null}
export type CheckpointStorage=Pick<Storage,'getItem'|'setItem'>
const LIMIT=512*1024
export function readCheckpoint<T>(storage:CheckpointStorage,key:string,parse:(value:unknown)=>T):Checkpoint<T>{
 const raw=storage.getItem(key)
 if(raw===null)return {raw,value:null}
 if(raw.length>LIMIT)throw new RangeError('Saved checkpoint is too large.')
 return {raw,value:parse(parseProjectJson(raw))}
}
function prepare<T>(value:T,parse:(value:unknown)=>T){
 const raw=serializeProjectJson(parse(value))
 return {raw,value:parse(parseProjectJson(raw))}
}
function publish<T>(storage:CheckpointStorage,key:string,expected:string|null,next:{raw:string;value:T}):Checkpoint<T>{
 if(storage.getItem(key)!==expected)throw new RangeError('The saved checkpoint changed in another tab. Resume it before saving.')
 storage.setItem(key,next.raw)
 return next
}
/** Historical single-writer helper; never use for live shared browser writes. */
export function writeCheckpoint<T>(storage:CheckpointStorage,key:string,previous:Checkpoint<T>,value:T,parse:(value:unknown)=>T):Checkpoint<T>{
 const checked=parse(value),raw=serializeProjectJson(checked)
 parse(parseProjectJson(raw))
 return publish(storage,key,previous.raw,{raw,value:checked})
}
/** Snapshot before requesting the lock; compare and write synchronously under it.
 * Fail closed if coordination is unavailable or a competing writer holds the lock.
 * All participating writers must use this function. The V1 stored bytes are unchanged. */
export async function writeLockedCheckpoint<T>(storage:CheckpointStorage,key:string,previous:Checkpoint<T>|null,value:T,parse:(value:unknown)=>T,locks:Pick<LockManager,'request'>|null|undefined=globalThis.navigator?.locks):Promise<Checkpoint<T>>{
 if(!previous||!locks)throw new RangeError('Checkpoint coordination unavailable.')
 const expected=previous.raw,next=prepare(value,parse)
 return locks.request(key,{ifAvailable:true},lock=>{
  if(!lock)throw new RangeError('Checkpoint busy.')
  return publish(storage,key,expected,next)
 })
}
