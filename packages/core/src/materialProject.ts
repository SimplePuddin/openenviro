/** Portable characterization wraps an unchanged connected transport project. */
import {parseTransportProject,replayTransportProject,transportLoadSources,type TransportProject,type TransportResult,type TransportIssue} from './transportProject.ts';
import type {EngineeringProvenance} from './engineeringProject.ts';
import {parseMaterialSettings,replayMaterialCharacterization,type MaterialSettings,type MaterialStage,type MaterialCharacterizationResult} from './materialCharacterization.ts';
import {materialFail,materialObject,materialText} from './materialValidation.ts';
import {MATERIAL_MODEL_ID,MATERIAL_MODEL_FINGERPRINT} from './materialIdentity.ts';
export {MATERIAL_MODEL_ID,MATERIAL_MODEL_FINGERPRINT,MATERIAL_MODEL_SOURCES} from './materialIdentity.ts';
export * from './materialLoad.ts';export * from './materialCharacterization.ts';
export const MATERIAL_SCOPE='connected-city-material-v1' as const;
export type MaterialProvenance=Record<MaterialStage,EngineeringProvenance>;
export type MaterialProject={kind:'openenviro-material-project';schemaVersion:1;model:{id:typeof MATERIAL_MODEL_ID;fingerprint:string};transport:TransportProject;provenance:MaterialProvenance}&MaterialSettings;
function provenance(value:unknown):EngineeringProvenance{const r=materialObject(value,['status','note'],'Material provenance');if(r.status!=='SYNTHETIC'&&r.status!=='HISTORICAL_REFERENCE'&&r.status!=='EDITED_ASSUMPTIONS')return materialFail('Unsupported source declaration');return {status:r.status,note:materialText(r.note,2000,'Provenance note')};}
export function parseMaterialProject(value:unknown):MaterialProject{
 const r=materialObject(value,['kind','schemaVersion','model','transport','physical','elemental','biodegradability','provenance'],'Document');if(r.kind!=='openenviro-material-project'||r.schemaVersion!==1)return materialFail('Unsupported document version');
 const m=materialObject(r.model,['id','fingerprint'],'Model');if(m.id!==MATERIAL_MODEL_ID||m.fingerprint!==MATERIAL_MODEL_FINGERPRINT)return materialFail('Unsupported numerical source identity');const p=materialObject(r.provenance,['physical','elemental','biodegradability'],'Provenance');
 return {kind:'openenviro-material-project',schemaVersion:1,model:{id:MATERIAL_MODEL_ID,fingerprint:MATERIAL_MODEL_FINGERPRINT},transport:parseTransportProject(r.transport),...parseMaterialSettings({physical:r.physical,elemental:r.elemental,biodegradability:r.biodegradability}),provenance:{physical:provenance(p.physical),elemental:provenance(p.elemental),biodegradability:provenance(p.biodegradability)}};
}
export function createMaterialProject(transport:TransportProject,settings:MaterialSettings,declarations?:MaterialProvenance):MaterialProject{
 const p=()=>({status:'EDITED_ASSUMPTIONS',note:'Selected-stream component assumptions; not measured or independently verified.'});return parseMaterialProject({kind:'openenviro-material-project',schemaVersion:1,model:{id:MATERIAL_MODEL_ID,fingerprint:MATERIAL_MODEL_FINGERPRINT},transport,...settings,provenance:declarations??{physical:p(),elemental:p(),biodegradability:p()}});
}
export type MaterialIssue={section:TransportIssue['section']|MaterialStage;code:TransportIssue['code']};
export type MaterialResult={transport:TransportResult;designYear:number;representedDays:number}&MaterialCharacterizationResult;
export type MaterialReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:MaterialIssue[];result:MaterialResult|null};
export function replayMaterialProject(value:MaterialProject):MaterialReplay{
 const d=parseMaterialProject(value),base=replayTransportProject(d.transport);if(base.status!=='READY')return {status:base.status,issues:base.issues.map(i=>({...i})),result:null};
 const transport=base.result!,replay=replayMaterialCharacterization({physical:d.physical,elemental:d.elemental,biodegradability:d.biodegradability},transportLoadSources(transport.operations));if(replay.status!=='READY')return {status:'INVALID',issues:replay.issues,result:null};
 return {status:'READY',issues:[],result:{transport,designYear:transport.designYear,representedDays:transport.representedDays,...replay.result!,warnings:[...transport.warnings,...replay.result!.warnings]}};
}
