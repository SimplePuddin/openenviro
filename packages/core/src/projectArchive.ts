/** Portable shared-city project v1. Integrity and local replay are not scientific certification. */
import { parseProjectDocument, replayProjectDocument, type ProjectDocument } from './projectDocument.ts';
import {projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
export { PROJECT_ARCHIVE_MAX_BYTES, parseProjectJson } from './projectArchiveFormat.ts';
export const PROJECT_ARCHIVE_MIME = 'application/vnd.openenviro.project+zip';
export const PROJECT_ARCHIVE_SCOPE = 'shared-city-parameters-v1';
type Replay = ReturnType<typeof replayProjectDocument>;
export function projectReplaySnapshot(replay: Replay) {
  return { status: replay.status, issues: replay.issues, scenario: replay.scenario, summary: replay.summary, annual: replay.annual, labInputs: replay.labInputs };
}
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new RangeError('OpenEnviro archive: ' + message); }
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), 'unexpected record fields');
}
export async function encodeProjectArchive(input:ProjectDocument):Promise<Uint8Array>{
 const document=parseProjectDocument(input),replay=replayProjectDocument(document);
 const project=projectJsonBytes(document),results=projectJsonBytes(projectReplaySnapshot(replay));
 return encodeProjectArchiveEnvelope(project,results,1,PROJECT_ARCHIVE_SCOPE);
}
/** Read-only: a caller must separately preview and explicitly apply a new project copy. */
export async function inspectProjectArchive(input: Uint8Array) {
 const parts=await readProjectArchiveEnvelope(input,1,PROJECT_ARCHIVE_SCOPE,(value,keys)=>{exact(value,keys);return value;},check,true);
 const document = parseProjectDocument(readProjectJson(parts['project.json']));
  const recorded = readProjectJson(parts['results.json']), replay = replayProjectDocument(document);
  check(projectResultsAgree(projectReplaySnapshot(replay), recorded), 'stored results do not reproduce with this model');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
