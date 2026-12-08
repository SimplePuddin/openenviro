/** Explicit source references. Service quantities overlap municipal destinations. */
import {transportFail,transportFinite,transportObject} from './transportValidation.ts';
export const TRANSPORT_LOAD_STREAMS=['municipal.generated','municipal.residual','municipal.compostAllocated','municipal.directLandfill','municipal.landfill','fleet.transferLoad'] as const;
export type TransportLoadStream=typeof TRANSPORT_LOAD_STREAMS[number];
export type TransportLoad={kind:'manual'}|{kind:'stream';stream:TransportLoadStream;share:number};
export type TransportLoadSources=Partial<Record<TransportLoadStream,number|null>>;
export function parseTransportLoad(value:unknown):TransportLoad{
 if(!value||typeof value!=='object')return transportFail('Load object required');
 const d=Object.getOwnPropertyDescriptor(value,'kind');if(!d||!('value'in d))return transportFail('Load kind required');
 if(d.value==='manual'){transportObject(value,['kind'],'Load');return {kind:'manual'};}
 const r=transportObject(value,['kind','stream','share'],'Load');
 if(r.kind!=='stream'||!TRANSPORT_LOAD_STREAMS.includes(r.stream as TransportLoadStream))return transportFail('Unsupported load source');
 const share=transportFinite(r.share,'Load share');if(share<0||share>1)return transportFail('Load share must be between zero and one');
 return {kind:'stream',stream:r.stream as TransportLoadStream,share};
}
export function resolveTransportLoad(value:TransportLoad,manualDailyWaste:number,sources:TransportLoadSources):number{
 const load=parseTransportLoad(value);let mass:number;
 if(load.kind==='manual')mass=transportFinite(manualDailyWaste,'Manual load');
 else{const d=Object.getOwnPropertyDescriptor(sources,load.stream);if(!d||!('value'in d)||d.value===null)return transportFail('Bound stream is unavailable');const source=transportFinite(d.value,'Bound stream');if(source<0)return transportFail('Bound stream must be nonnegative');mass=source*load.share;}
 if(!Number.isFinite(mass)||mass<0)return transportFail('Service load must be finite and nonnegative');return mass===0?0:mass;
}
