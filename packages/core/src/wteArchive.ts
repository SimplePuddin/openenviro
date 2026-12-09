/** Strict V9 envelope; old archive readers remain unchanged. */
import {parseWteProject,replayWteProject,WTE_PROJECT_SCOPE,type WteProject} from './wteProject.ts';
import {projectJsonBytes,readProjectJson,projectResultsAgree,decodeProjectZip} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import {inspectAdConnectedArchive} from './adArchive.ts';
import {mrfObject} from './mrfProjectValidation.ts';
export const WTE_ARCHIVE_SCOPE=WTE_PROJECT_SCOPE;
function check(ok:unknown,label:string){if(!ok)throw new RangeError('OpenEnviro WtE archive: '+label);}
export async function encodeWteArchive(value:WteProject):Promise<Uint8Array>{const document=parseWteProject(value);return encodeProjectArchiveEnvelope(projectJsonBytes(document),projectJsonBytes(replayWteProject(document)),9,WTE_ARCHIVE_SCOPE);}
export async function inspectWteArchive(input:Uint8Array){const parts=await readProjectArchiveEnvelope(input,9,WTE_ARCHIVE_SCOPE,mrfObject,check),document=parseWteProject(readProjectJson(parts['project.json'])),replay=replayWteProject(document);check(projectResultsAgree(replay,readProjectJson(parts['results.json'])),'stored results do not reproduce');return {document,replay,integrity:'CHECKED' as const,resultStatus:'REPRODUCED' as const};}
export async function inspectWteConnectedArchive(input:Uint8Array){const manifest=mrfObject(readProjectJson(decodeProjectZip(input)['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');return manifest.version===9?{kind:'wte' as const,...await inspectWteArchive(input)}:inspectAdConnectedArchive(input);}
