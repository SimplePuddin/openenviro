/** Connected operations with explicitly independent route studies and disclosed flow boundaries. */
import {parseOperationsProject,replayOperationsProject,type OperationsProject,type OperationsResult,type OperationsFlowLedger,type OperationsIssue} from './operationsProject.ts';
import type {EngineeringProvenance} from './engineeringProject.ts';
import {parseTransportRoutes,evaluateTransportRoute,type TransportRoutes,type TransportRouteResults,type TransportMode} from './transportRoutes.ts';
import type {TransportLoadSources} from './transportLoad.ts';
import {transportFail,transportFiniteResult,transportObject,transportText} from './transportValidation.ts';
import {TRANSPORT_MODEL_ID,TRANSPORT_MODEL_FINGERPRINT} from './transportIdentity.ts';
export {TRANSPORT_MODEL_ID,TRANSPORT_MODEL_FINGERPRINT,TRANSPORT_MODEL_SOURCES} from './transportIdentity.ts';
export * from './transportLoad.ts';
export * from './transportRoutes.ts';
export const TRANSPORT_SCOPE='connected-city-transport-v1' as const;
export type TransportProvenance=Record<TransportMode,EngineeringProvenance>;
export type TransportProject={kind:'openenviro-transport-project';schemaVersion:1;model:{id:typeof TRANSPORT_MODEL_ID;fingerprint:string};operations:OperationsProject;routes:TransportRoutes;provenance:TransportProvenance};
export type TransportFlow={id:string;scope:'municipal'|'service'|'compostProcess';role:'source'|'intermediate'|'destination'|'overlay'|'external'|'loss';unit:'t/day';value:number|null;availability:'CALCULATED'|'NOT_CALCULATED';sourceField:keyof OperationsFlowLedger};
export const TRANSPORT_FLOW_FIELDS=[
 ['municipal.generated','municipal','source','generated'],['municipal.recycled','municipal','destination','recycled'],['municipal.residual','municipal','intermediate','residual'],
 ['municipal.compostAllocated','municipal','intermediate','compostAllocated'],['municipal.compostReject','municipal','intermediate','compostReject'],['municipal.compostRetained','municipal','destination','compostRetained'],
 ['municipal.directLandfill','municipal','intermediate','directLandfill'],['municipal.landfill','municipal','destination','landfill'],
 ['fleet.service','service','overlay','fleetServiceLoad'],['fleet.directDelivery','service','overlay','fleetDirectDelivery'],['fleet.transferLoad','service','overlay','fleetTransferLoad'],
 ['process.externalAmendment','compostProcess','external','externalAmendment'],['process.conditioningWater','compostProcess','external','conditioningWater'],['process.conditionedFeed','compostProcess','intermediate','conditionedFeed'],
 ['process.waterAddition','compostProcess','external','processWaterAddition'],['process.grossProduct','compostProcess','destination','grossCompostProduct'],['process.drySolidsLoss','compostProcess','loss','apparentDrySolidsLoss'],['process.waterRemoval','compostProcess','loss','apparentWaterRemoval']
] as const;
export function transportFlowCatalog(result:OperationsResult):TransportFlow[]{return TRANSPORT_FLOW_FIELDS.map(([id,scope,role,sourceField])=>({id,scope,role,unit:'t/day',value:result.flows[sourceField],availability:result.flows[sourceField]===null?'NOT_CALCULATED':'CALCULATED',sourceField}));}
export function transportLoadSources(result:OperationsResult):TransportLoadSources{const f=result.flows;return {'municipal.generated':f.generated,'municipal.residual':f.residual,'municipal.compostAllocated':f.compostAllocated,'municipal.directLandfill':f.directLandfill,'municipal.landfill':f.landfill,'fleet.transferLoad':f.fleetTransferLoad};}
function provenance(value:unknown):EngineeringProvenance{const r=transportObject(value,['status','note'],'Route provenance');if(r.status!=='SYNTHETIC'&&r.status!=='HISTORICAL_REFERENCE'&&r.status!=='EDITED_ASSUMPTIONS')return transportFail('Unsupported route source declaration');return {status:r.status,note:transportText(r.note,2000,'Route provenance note')};}
export function parseTransportProject(value:unknown):TransportProject{
 const r=transportObject(value,['kind','schemaVersion','model','operations','routes','provenance'],'Document');
 if(r.kind!=='openenviro-transport-project'||r.schemaVersion!==1)return transportFail('Unsupported document version');
 const model=transportObject(r.model,['id','fingerprint'],'Model');if(model.id!==TRANSPORT_MODEL_ID||model.fingerprint!==TRANSPORT_MODEL_FINGERPRINT)return transportFail('Unsupported numerical source identity');
 const p=transportObject(r.provenance,['hcs','scs','transfer'],'Provenance');
 return {kind:'openenviro-transport-project',schemaVersion:1,model:{id:TRANSPORT_MODEL_ID,fingerprint:TRANSPORT_MODEL_FINGERPRINT},operations:parseOperationsProject(r.operations),routes:parseTransportRoutes(r.routes),provenance:{hcs:provenance(p.hcs),scs:provenance(p.scs),transfer:provenance(p.transfer)}};
}
export function createTransportProject(operations:OperationsProject,routes:TransportRoutes,declarations?:TransportProvenance):TransportProject{
 const p=()=>({status:'EDITED_ASSUMPTIONS',note:'Independent route settings and load binding; declared assumptions, not independently verified.'});
 return parseTransportProject({kind:'openenviro-transport-project',schemaVersion:1,model:{id:TRANSPORT_MODEL_ID,fingerprint:TRANSPORT_MODEL_FINGERPRINT},operations,routes,provenance:declarations??{hcs:p(),scs:p(),transfer:p()}});
}
export type TransportIssue={section:OperationsIssue['section']|TransportMode;code:OperationsIssue['code']};
export type TransportResult={operations:OperationsResult;designYear:number;representedDays:number;flowCatalog:TransportFlow[];routes:TransportRouteResults;warnings:string[]};
export type TransportReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:TransportIssue[];result:TransportResult|null};
export function replayTransportProject(value:TransportProject):TransportReplay{
 const d=parseTransportProject(value),base=replayOperationsProject(d.operations);
 if(base.status!=='READY')return {status:base.status,issues:base.issues.map(i=>({...i})),result:null};
 const operations=base.result!,sources=transportLoadSources(operations);let hcs:TransportRouteResults['hcs'],scs:TransportRouteResults['scs'],transfer:TransportRouteResults['transfer'];
 try{hcs=evaluateTransportRoute('hcs',d.routes.hcs,sources);}catch{return {status:'INVALID',issues:[{section:'hcs',code:'CALCULATION'}],result:null};}
 try{scs=evaluateTransportRoute('scs',d.routes.scs,sources);}catch{return {status:'INVALID',issues:[{section:'scs',code:'CALCULATION'}],result:null};}
 try{transfer=evaluateTransportRoute('transfer',d.routes.transfer,sources);}catch{return {status:'INVALID',issues:[{section:'transfer',code:'CALCULATION'}],result:null};}
 const warnings=[...operations.warnings,'INDEPENDENT_ROUTES_NOT_ADDITIVE','SERVICE_FLOWS_OVERLAP_DESTINATIONS','COMPOST_PROCESS_SEPARATE_FROM_MUNICIPAL_LEDGER'];
 for(const [mode,route] of Object.entries({hcs,scs,transfer}))if(!route.result.feasible)warnings.push('INDEPENDENT_'+mode.toUpperCase()+'_INFEASIBLE');
 // READY operations always calculates representedDays from the design-year city row.
 const result:TransportResult={operations,designYear:operations.designYear,representedDays:operations.flows.representedDays!,flowCatalog:transportFlowCatalog(operations),routes:{hcs,scs,transfer},warnings};transportFiniteResult(result);
 return {status:'READY',issues:[],result};
}
