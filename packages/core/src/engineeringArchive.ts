/** Connected city, landfill and gas archive. Declared provenance is not independent verification. */
import { parseEngineeringProject, replayEngineeringProject, type EngineeringProject } from './engineeringProject.ts';
import {projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
export { PROJECT_ARCHIVE_MIME } from './projectArchive.ts';
export const ENGINEERING_ARCHIVE_SCOPE = 'connected-city-landfill-gas-v1';
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new RangeError('OpenEnviro engineering archive: ' + message); }
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), 'unexpected record fields');
}
export async function encodeEngineeringArchive(input:EngineeringProject):Promise<Uint8Array>{
 const document=parseEngineeringProject(input),replay=replayEngineeringProject(document);
 const project=projectJsonBytes(document),results=projectJsonBytes(replay);
 return encodeProjectArchiveEnvelope(project,results,2,ENGINEERING_ARCHIVE_SCOPE);
}
/** Inspection never changes a workspace. The caller must explicitly apply a reviewed copy. */
export async function inspectEngineeringArchive(input: Uint8Array) {
 const parts=await readProjectArchiveEnvelope(input,2,ENGINEERING_ARCHIVE_SCOPE,(value,keys)=>{exact(value,keys);return value;},check,true);
 const document = parseEngineeringProject(readProjectJson(parts['project.json']));
  const recorded = readProjectJson(parts['results.json']), replay = replayEngineeringProject(document);
  check(projectResultsAgree(replay, recorded), 'stored results do not reproduce with this model');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
