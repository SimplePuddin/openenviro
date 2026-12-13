/** Explicit local checkpoints. The live writers use one exclusive lock per storage key. */
import {parseProjectJson,serializeProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
export const PROJECT_CHECKPOINT_KEY='openenviro.shared-project.v1'
export const GUIDED_CHECKPOINT_KEY='openenviro.guided-draft.v1'
export type Checkpoint<T>={raw:string|null;value:T|null}
export type CheckpointStorage=Pick<Storage,'getItem'|'setItem'>
const LIMIT=512*1024
const CHECKPOINT_KIND='openenviro-local-checkpoint'
const REVISION=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
function decode<T>(raw:string,parse:(value:unknown)=>T):T{
 const value=parseProjectJson(raw) as {kind?:unknown;schemaVersion?:unknown;revision?:unknown;value?:unknown}|null
 if(value?.kind!==CHECKPOINT_KIND)return parse(value)
 if(value.schemaVersion!==2||Object.keys(value).length!==4||!Object.hasOwn(value,'value')||typeof value.revision!=='string'||!REVISION.test(value.revision))throw new RangeError('Invalid checkpoint revision.')
 return parse(value.value)
}
export function readCheckpoint<T>(storage:CheckpointStorage,key:string,parse:(value:unknown)=>T):Checkpoint<T>{
 const raw=storage.getItem(key)
 if(raw===null)return {raw,value:null}
 if(raw.length>LIMIT)throw new RangeError('Saved checkpoint is too large.')
 return {raw,value:decode(raw,parse)}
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
/** Historical exact V1 writer retained for replay and compatibility tests. */
export async function writeLockedCheckpoint<T>(storage:CheckpointStorage,key:string,previous:Checkpoint<T>|null,value:T,parse:(value:unknown)=>T,locks:Pick<LockManager,'request'>|null|undefined=globalThis.navigator?.locks):Promise<Checkpoint<T>>{
 if(!previous||!locks)throw new RangeError('Checkpoint coordination unavailable.')
 return lockedPublish(storage,key,previous.raw,prepare(value,parse),locks)
}
function lockedPublish<T>(storage:CheckpointStorage,key:string,expected:string|null,next:{raw:string;value:T},locks:Pick<LockManager,'request'>):Promise<Checkpoint<T>>{
 return locks.request(key,{ifAvailable:true},lock=>{
  if(!lock)throw new RangeError('Checkpoint busy.')
  return publish(storage,key,expected,next)
 })
}
/** V2 is a local checkpoint envelope, not a new project/archive schema.
 * A fresh opaque revision on every explicit save prevents A-B-A among cooperating
 * writers. The existing single storage key and native lock bind value and revision. */
export async function writeRevisionCheckpoint<T>(storage:CheckpointStorage,key:string,previous:Checkpoint<T>|null,value:T,parse:(value:unknown)=>T,locks:Pick<LockManager,'request'>|null|undefined=globalThis.navigator?.locks):Promise<Checkpoint<T>>{
 if(!previous||!locks)throw new RangeError('Checkpoint coordination unavailable.')
 const expected=previous.raw
 // Refuse unreadable or malformed prior records even when handed a forged snapshot.
 if(expected!==null)decode(expected,parse)
 const raw=serializeProjectJson({kind:CHECKPOINT_KIND,schemaVersion:2,revision:crypto.randomUUID(),value:parse(value)})
 return lockedPublish(storage,key,expected,{raw,value:decode(raw,parse)},locks)
}
