/** Connected city, fleet, compost, landfill and gas archive. Declared provenance is not independent verification. */
import { parseOperationsProject, replayOperationsProject, type OperationsProject } from './operationsProject.ts';
import {decodeProjectZip,projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import { inspectEngineeringArchive } from './engineeringArchive.ts';
export { PROJECT_ARCHIVE_MIME } from './projectArchive.ts';
export const OPERATIONS_ARCHIVE_SCOPE = 'connected-city-operations-v1';
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new RangeError('OpenEnviro operations archive: ' + message); }
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), 'unexpected record fields');
}
export async function encodeOperationsArchive(input:OperationsProject):Promise<Uint8Array>{
 const document=parseOperationsProject(input),replay=replayOperationsProject(document);
 const project=projectJsonBytes(document),results=projectJsonBytes(replay);
 return encodeProjectArchiveEnvelope(project,results,3,OPERATIONS_ARCHIVE_SCOPE);
}
/** Inspection never changes a workspace. The caller must explicitly apply a reviewed copy. */
export async function inspectOperationsArchive(input: Uint8Array) {
 const parts=await readProjectArchiveEnvelope(input,3,OPERATIONS_ARCHIVE_SCOPE,(value,keys)=>{exact(value,keys);return value;},check,true);
 const document = parseOperationsProject(readProjectJson(parts['project.json']));
  const recorded = readProjectJson(parts['results.json']), replay = replayOperationsProject(document);
  check(projectResultsAgree(replay, recorded), 'stored results do not reproduce with this model');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}

/** Bounded explicit dispatch; shared-city v1 retains its original workspace. */
export async function inspectConnectedArchive(input: Uint8Array) {
  const manifest = readProjectJson(decodeProjectZip(input)['manifest.json']);
  exact(manifest, ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries']);
  if (manifest.version === 2) return { kind: 'engineering' as const, ...await inspectEngineeringArchive(input) };
  if (manifest.version === 3) return { kind: 'operations' as const, ...await inspectOperationsArchive(input) };
  throw new RangeError('OpenEnviro operations archive: unsupported connected workspace version');
}
