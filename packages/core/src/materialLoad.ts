/** One explicitly selected design-year stream; no inferred downstream composition. */
import {TRANSPORT_LOAD_STREAMS,parseTransportLoad,resolveTransportLoad,type TransportLoadStream,type TransportLoadSources} from './transportLoad.ts';
import {materialFail} from './materialValidation.ts';
export const MATERIAL_LOAD_STREAMS=TRANSPORT_LOAD_STREAMS;
export type MaterialLoadStream=TransportLoadStream;
export type MaterialLoad={kind:'stream';stream:MaterialLoadStream;share:number};
export type MaterialLoadSources=TransportLoadSources;
export function parseMaterialLoad(value:unknown):MaterialLoad{const load=parseTransportLoad(value);if(load.kind!=='stream')return materialFail('An explicit material stream is required');return load;}
export function resolveMaterialLoad(value:MaterialLoad,sources:MaterialLoadSources):number{return resolveTransportLoad(parseMaterialLoad(value),0,sources);}
