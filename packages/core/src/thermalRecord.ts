/** Detached thermal JSON record; replay is not authenticity or reactor validation. */
import {calculatePyrolysis,calculateGasification,type PyrolysisInput,type GasificationInput} from './thermalConversion.ts';
import {THERMAL_SOURCE_FINGERPRINT} from './thermalIdentity.ts';
import {AD_JSON_LIMIT,parseAdJson,compareAdValues} from './adRecord.ts';
export const THERMAL_RECORD_VERSION='openenviro-thermal-record-v1';
export const THERMAL_JSON_LIMIT=AD_JSON_LIMIT;
export const parseThermalJson=parseAdJson;
export type ThermalTechnology='pyrolysis'|'gasification';
export type ThermalRecord={schemaVersion:typeof THERMAL_RECORD_VERSION;modelFingerprint:string;operation:ThermalTechnology;input:PyrolysisInput|GasificationInput;result:unknown};
export function makeThermalRecord(operation:ThermalTechnology,input:PyrolysisInput|GasificationInput):ThermalRecord{
 if(operation!=='pyrolysis'&&operation!=='gasification')throw new RangeError('Unsupported thermal operation');
 const result=operation==='pyrolysis'?calculatePyrolysis(input as PyrolysisInput):calculateGasification(input as GasificationInput);
 return parseThermalJson(JSON.stringify({schemaVersion:THERMAL_RECORD_VERSION,modelFingerprint:THERMAL_SOURCE_FINGERPRINT,operation,input,result})) as ThermalRecord;
}
/** A JSON text boundary, including duplicate-key and finite-number validation. */
export function replayThermalRecord(text:string){
 const x=parseThermalJson(text) as ThermalRecord;
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==5||!['schemaVersion','modelFingerprint','operation','input','result'].every(k=>Object.hasOwn(x,k))||x.schemaVersion!==THERMAL_RECORD_VERSION||x.modelFingerprint!==THERMAL_SOURCE_FINGERPRINT)throw new RangeError('Unsupported thermal record or source identity');
 const record=makeThermalRecord(x.operation,x.input),comparedFields=compareAdValues(record.result,x.result);
 return {status:'REPLAY_VERIFIED' as const,authenticity:'NOT_ESTABLISHED' as const,record,comparedFields};
}
