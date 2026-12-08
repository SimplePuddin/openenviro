/** One explicit local checkpoint, with fail-closed parsing and stale-tab detection. */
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
export function writeCheckpoint<T>(storage:CheckpointStorage,key:string,previous:Checkpoint<T>,value:T,parse:(value:unknown)=>T):Checkpoint<T>{
 const checked=parse(value),raw=serializeProjectJson(checked)
 // Use the same strict UTF-8 byte, depth and JSON rules on both directions.
 parse(parseProjectJson(raw))
 if(storage.getItem(key)!==previous.raw)throw new RangeError('The saved checkpoint changed in another tab. Resume it before saving.')
 storage.setItem(key,raw)
 return {raw,value:checked}
}
