/** V4 archive; unchanged v2/v3 dispatch remains delegated to its original reader. */
import {parseTransportProject,replayTransportProject,TRANSPORT_SCOPE,type TransportProject} from './transportProject.ts';
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256,projectResultsAgree} from './projectArchiveFormat.ts';
import {inspectConnectedArchive} from './operationsArchive.ts';
import {transportFail,transportObject} from './transportValidation.ts';
export const TRANSPORT_ARCHIVE_SCOPE=TRANSPORT_SCOPE;
const check=(condition:unknown,label:string)=>{if(!condition)transportFail('Archive '+label);};
export async function encodeTransportArchive(value:TransportProject):Promise<Uint8Array>{
 const document=parseTransportProject(value),project=projectJsonBytes(document),results=projectJsonBytes(replayTransportProject(document));
 const manifest={format:'openenviro-project-archive',version:4,scope:TRANSPORT_ARCHIVE_SCOPE,encoding:'UTF-8',compression:'STORE',resultPolicy:{absoluteTolerance:1e-7,relativeTolerance:1e-10},entries:[{name:'project.json',bytes:project.length,sha256:await projectSha256(project)},{name:'results.json',bytes:results.length,sha256:await projectSha256(results)}]};
 return encodeProjectZip({'manifest.json':projectJsonBytes(manifest),'project.json':project,'results.json':results});
}
export async function inspectTransportArchive(input:Uint8Array){
 const parts=decodeProjectZip(input),m=transportObject(readProjectJson(parts['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');
 check(m.format==='openenviro-project-archive'&&m.version===4&&m.scope===TRANSPORT_ARCHIVE_SCOPE&&m.encoding==='UTF-8'&&m.compression==='STORE','unsupported format/version/scope');
 const p=transportObject(m.resultPolicy,['absoluteTolerance','relativeTolerance'],'Replay policy');check(p.absoluteTolerance===1e-7&&p.relativeTolerance===1e-10,'unsupported tolerances');
 check(Array.isArray(m.entries)&&m.entries.length===2,'entry list');
 for(const [i,name] of (['project.json','results.json'] as const).entries()){const e=transportObject((m.entries as unknown[])[i],['name','bytes','sha256'],'Entry');check(e.name===name&&e.bytes===parts[name].length&&typeof e.sha256==='string'&&/^[0-9a-f]{64}$/.test(e.sha256)&&e.sha256===await projectSha256(parts[name]),'SHA-256 or size mismatch');}
 const document=parseTransportProject(readProjectJson(parts['project.json'])),replay=replayTransportProject(document),recorded=readProjectJson(parts['results.json']);check(projectResultsAgree(replay,recorded),'stored results do not reproduce');
 return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};
}
export async function inspectTransportConnectedArchive(input:Uint8Array){
 const m=transportObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');
 if(m.version===4)return {kind:'transport' as const,...await inspectTransportArchive(input)};
 return inspectConnectedArchive(input);
}
