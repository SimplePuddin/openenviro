/** Strict V8 envelope. V1-V7 readers and their byte contracts remain intact. */
import {parseAdProject,replayAdProject,AD_PROJECT_SCOPE,type AdProject} from './adProject.ts';
import {projectJsonBytes,readProjectJson,projectResultsAgree,decodeProjectZip} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import {inspectProjectArchive} from './projectArchive.ts';
import {inspectMrfConnectedArchive} from './mrfArchive.ts';
import {mrfObject} from './mrfProjectValidation.ts';
export const AD_ARCHIVE_SCOPE=AD_PROJECT_SCOPE;
function check(ok:unknown,label:string){if(!ok)throw new RangeError('OpenEnviro AD archive: '+label);}
export async function encodeAdArchive(value:AdProject):Promise<Uint8Array>{
 const document=parseAdProject(value);return encodeProjectArchiveEnvelope(projectJsonBytes(document),projectJsonBytes(replayAdProject(document)),8,AD_ARCHIVE_SCOPE);
}
export async function inspectAdArchive(input:Uint8Array){
 const parts=await readProjectArchiveEnvelope(input,8,AD_ARCHIVE_SCOPE,mrfObject,check);
 const document=parseAdProject(readProjectJson(parts['project.json'])),replay=replayAdProject(document);
 check(projectResultsAgree(replay,readProjectJson(parts['results.json'])),'stored results do not reproduce');
 return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};
}
export async function inspectAdConnectedArchive(input:Uint8Array){
 const manifest=mrfObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');
 if(manifest.version===1)return {kind:'project' as const,...await inspectProjectArchive(input)};
 if(manifest.version===8)return {kind:'ad' as const,...await inspectAdArchive(input)};
 return inspectMrfConnectedArchive(input);
}
