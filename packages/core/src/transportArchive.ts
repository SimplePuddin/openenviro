/** V4 archive; unchanged v2/v3 dispatch remains delegated to its original reader. */
import {parseTransportProject,replayTransportProject,TRANSPORT_SCOPE,type TransportProject} from './transportProject.ts';
import {decodeProjectZip,projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import {inspectConnectedArchive} from './operationsArchive.ts';
import {transportFail,transportObject} from './transportValidation.ts';
export const TRANSPORT_ARCHIVE_SCOPE=TRANSPORT_SCOPE;
const check=(condition:unknown,label:string)=>{if(!condition)transportFail('Archive '+label);};
export async function encodeTransportArchive(input:TransportProject):Promise<Uint8Array>{
 const document=parseTransportProject(input),project=projectJsonBytes(document),results=projectJsonBytes(replayTransportProject(document));
 return encodeProjectArchiveEnvelope(project,results,4,TRANSPORT_ARCHIVE_SCOPE);
}
export async function inspectTransportArchive(input:Uint8Array){
 const parts=await readProjectArchiveEnvelope(input,4,TRANSPORT_ARCHIVE_SCOPE,transportObject,check);
 const document=parseTransportProject(readProjectJson(parts['project.json'])),replay=replayTransportProject(document),recorded=readProjectJson(parts['results.json']);check(projectResultsAgree(replay,recorded),'stored results do not reproduce');
 return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};
}
export async function inspectTransportConnectedArchive(input:Uint8Array){
 const m=transportObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');
 if(m.version===4)return {kind:'transport' as const,...await inspectTransportArchive(input)};
 return inspectConnectedArchive(input);
}
