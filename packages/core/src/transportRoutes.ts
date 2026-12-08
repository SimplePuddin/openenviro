/** Three independent actual route calculations; no combined fleet or delivery claim. */
import {calculateHCS,type HCSInput} from './hcs.ts';
import {calculateSCS,type SCSInput} from './scs.ts';
import {calculateTransfer,type TransferInput} from './transfer.ts';
import {parseTransportLoad,resolveTransportLoad,type TransportLoad,type TransportLoadSources} from './transportLoad.ts';
import {transportFail,transportFiniteResult,transportNumbers,transportObject} from './transportValidation.ts';
export type TransportMode='hcs'|'scs'|'transfer';
export type TransportHcsSettings={input:Required<HCSInput>;load:TransportLoad};
export type TransportScsSettings={input:Required<SCSInput>;load:TransportLoad};
export type TransportTransferSettings={input:Required<TransferInput>;load:TransportLoad};
export type TransportRoutes={hcs:TransportHcsSettings;scs:TransportScsSettings;transfer:TransportTransferSettings};
export type TransportRouteResults={hcs:{effectiveInput:Required<HCSInput>;result:ReturnType<typeof calculateHCS>};scs:{effectiveInput:Required<SCSInput>;result:ReturnType<typeof calculateSCS>};transfer:{effectiveInput:Required<TransferInput>;result:ReturnType<typeof calculateTransfer>}};
export const TRANSPORT_INPUT_FIELDS={
 hcs:['dailyWaste','nominalPayload','utilization','pickupMinutes','unloadingMinutes','siteMinutes','localDistanceKm','localA','localB','haulOneWayKm','haulA','haulB','shiftHours','offRouteFraction','depotMinutes'],
 scs:['dailyWaste','containerVolume','utilization','looseDensity','vehicleVolume','compactionFactor','maxPayload','serviceMinutes','betweenMinutes','betweenDistanceKm','siteMinutes','haulOneWayKm','haulA','haulB','shiftHours','offRouteFraction','depotMinutes'],
 transfer:['dailyWaste','nominalPayload','utilization','loadingMinutes','unloadingMinutes','siteMinutes','haulOneWayKm','haulA','haulB','shiftHours','offRouteFraction','depotMinutes']
} as const;
export function parseTransportRoute<K extends TransportMode>(mode:K,value:unknown):TransportRoutes[K]{
 if(mode!=='hcs'&&mode!=='scs'&&mode!=='transfer')return transportFail('Unknown route mode');
 const r=transportObject(value,['input','load'],mode),load=parseTransportLoad(r.load),input=transportNumbers(r.input,TRANSPORT_INPUT_FIELDS[mode],mode+' input');
 if(load.kind==='stream'&&input.dailyWaste!==0)return transportFail('Bound route must use the canonical zero manual-load placeholder');
 return {input,load} as TransportRoutes[K];
}
export function parseTransportRoutes(value:unknown):TransportRoutes{const r=transportObject(value,['hcs','scs','transfer'],'Routes');return {hcs:parseTransportRoute('hcs',r.hcs),scs:parseTransportRoute('scs',r.scs),transfer:parseTransportRoute('transfer',r.transfer)};}
export function evaluateTransportRoute<K extends TransportMode>(mode:K,value:TransportRoutes[K],sources:TransportLoadSources={}):TransportRouteResults[K]{
 const settings=parseTransportRoute(mode,value),dailyWaste=resolveTransportLoad(settings.load,settings.input.dailyWaste,sources);
 if(mode==='hcs'){const effectiveInput={...settings.input,dailyWaste} as Required<HCSInput>,result=calculateHCS(effectiveInput);transportFiniteResult(result);return {effectiveInput,result} as TransportRouteResults[K];}
 if(mode==='scs'){const effectiveInput={...settings.input,dailyWaste} as Required<SCSInput>,result=calculateSCS(effectiveInput);if(!Number.isSafeInteger(result.volumeLimit)||!Number.isSafeInteger(result.massLimit))return transportFail('SCS reported capacity limits exceed safe integers');transportFiniteResult(result);return {effectiveInput,result} as TransportRouteResults[K];}
 const effectiveInput={...settings.input,dailyWaste} as Required<TransferInput>,result=calculateTransfer(effectiveInput);transportFiniteResult(result);return {effectiveInput,result} as TransportRouteResults[K];
}
export type {HCSInput,SCSInput,TransferInput};
