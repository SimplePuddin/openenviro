/** Strict V5 wrapper; old V2/V3/V4 readers retain their original contracts. */
import {parseMaterialProject,replayMaterialProject,MATERIAL_SCOPE,type MaterialProject} from './materialProject.ts';
import {decodeProjectZip,projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import {inspectTransportConnectedArchive} from './transportArchive.ts';
import {materialFail,materialObject} from './materialValidation.ts';
export const MATERIAL_ARCHIVE_SCOPE=MATERIAL_SCOPE;
const check=(condition:unknown,label:string)=>{if(!condition)materialFail('OpenEnviro material archive: '+label);};
export async function encodeMaterialArchive(input:MaterialProject):Promise<Uint8Array>{
 const document=parseMaterialProject(input),project=projectJsonBytes(document),results=projectJsonBytes(replayMaterialProject(document));
 return encodeProjectArchiveEnvelope(project,results,5,MATERIAL_ARCHIVE_SCOPE);
}
export async function inspectMaterialArchive(input:Uint8Array){
 const parts=await readProjectArchiveEnvelope(input,5,MATERIAL_ARCHIVE_SCOPE,materialObject,check);
 const document=parseMaterialProject(readProjectJson(parts['project.json'])),replay=replayMaterialProject(document);check(projectResultsAgree(replay,readProjectJson(parts['results.json'])),'stored results do not reproduce');return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};
}
export async function inspectMaterialConnectedArchive(input:Uint8Array){const m=materialObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');if(m.version===5)return {kind:'material' as const,...await inspectMaterialArchive(input)};return inspectTransportConnectedArchive(input);}
