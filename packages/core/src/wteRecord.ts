/** Standalone WtE JSON replay; never implies authenticity or city allocation. */
import {calculateWasteToEnergy,type WteInput,type WteResult} from './wasteToEnergy.ts';
import {AD_JSON_LIMIT,parseAdJson,compareAdValues} from './adRecord.ts';
import {WTE_SOURCE_FINGERPRINT} from './wteIdentity.ts';
export const WTE_RECORD_VERSION='openenviro-wte-record-v1';
export const WTE_JSON_LIMIT=AD_JSON_LIMIT;
export const parseWteJson=parseAdJson;
export type WteRecord={schemaVersion:typeof WTE_RECORD_VERSION;modelFingerprint:string;input:WteInput;result:WteResult};
export function makeWteRecord(input:WteInput):WteRecord{
 const result=calculateWasteToEnergy(input);
 return parseWteJson(JSON.stringify({schemaVersion:WTE_RECORD_VERSION,modelFingerprint:WTE_SOURCE_FINGERPRINT,input,result})) as WteRecord;
}
export function replayWteRecord(value:unknown){
 const x=value as WteRecord;
 if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==4||!['schemaVersion','modelFingerprint','input','result'].every(k=>Object.hasOwn(x,k)&&'value' in Object.getOwnPropertyDescriptor(x,k)!)||x.schemaVersion!==WTE_RECORD_VERSION||x.modelFingerprint!==WTE_SOURCE_FINGERPRINT)throw new RangeError('Unsupported WtE record or source identity');
 const record=makeWteRecord(x.input),comparedFields=compareAdValues(record.result,x.result);
 return {status:'REPLAY_VERIFIED' as const,authenticity:'NOT_ESTABLISHED' as const,record,comparedFields};
}
