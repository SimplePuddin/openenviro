/** Strict V5 wrapper; old V2/V3/V4 readers retain their original contracts. */
import {parseMaterialProject,replayMaterialProject,MATERIAL_SCOPE,type MaterialProject} from './materialProject.ts';
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256,projectResultsAgree} from './projectArchiveFormat.ts';
import {inspectTransportConnectedArchive} from './transportArchive.ts';
import {materialFail,materialObject} from './materialValidation.ts';
export const MATERIAL_ARCHIVE_SCOPE=MATERIAL_SCOPE;
const check=(condition:unknown,label:string)=>{if(!condition)materialFail('OpenEnviro material archive: '+label);};
export async function encodeMaterialArchive(value:MaterialProject):Promise<Uint8Array>{
 const document=parseMaterialProject(value),project=projectJsonBytes(document),results=projectJsonBytes(replayMaterialProject(document)),manifest={format:'openenviro-project-archive',version:5,scope:MATERIAL_ARCHIVE_SCOPE,encoding:'UTF-8',compression:'STORE',resultPolicy:{absoluteTolerance:1e-7,relativeTolerance:1e-10},entries:[{name:'project.json',bytes:project.length,sha256:await projectSha256(project)},{name:'results.json',bytes:results.length,sha256:await projectSha256(results)}]};
 return encodeProjectZip({'manifest.json':projectJsonBytes(manifest),'project.json':project,'results.json':results});
}
export async function inspectMaterialArchive(input:Uint8Array){
 const parts=decodeProjectZip(input),m=materialObject(readProjectJson(parts['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');check(m.format==='openenviro-project-archive'&&m.version===5&&m.scope===MATERIAL_ARCHIVE_SCOPE&&m.encoding==='UTF-8'&&m.compression==='STORE','unsupported format/version/scope');
 const p=materialObject(m.resultPolicy,['absoluteTolerance','relativeTolerance'],'Replay policy');check(p.absoluteTolerance===1e-7&&p.relativeTolerance===1e-10,'unsupported tolerances');check(Array.isArray(m.entries)&&m.entries.length===2,'entry list');
 for(const [i,name] of (['project.json','results.json'] as const).entries()){const e=materialObject((m.entries as unknown[])[i],['name','bytes','sha256'],'Entry');check(e.name===name&&e.bytes===parts[name].length&&typeof e.sha256==='string'&&/^[0-9a-f]{64}$/.test(e.sha256)&&e.sha256===await projectSha256(parts[name]),'SHA-256 or size mismatch');}
 const document=parseMaterialProject(readProjectJson(parts['project.json'])),replay=replayMaterialProject(document);check(projectResultsAgree(replay,readProjectJson(parts['results.json'])),'stored results do not reproduce');return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};
}
export async function inspectMaterialConnectedArchive(input:Uint8Array){const m=materialObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');if(m.version===5)return {kind:'material' as const,...await inspectMaterialArchive(input)};return inspectTransportConnectedArchive(input);}
