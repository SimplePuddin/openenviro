/** Strict V6 water wrapper. V1–V5 encoders, identities and bytes are unchanged. */
import { parseWaterProject, replayWaterProject, WATER_SCOPE, type WaterProject } from './waterProject.ts';
import {decodeProjectZip,projectJsonBytes,readProjectJson,projectResultsAgree} from './projectArchiveFormat.ts';
import {encodeProjectArchiveEnvelope,readProjectArchiveEnvelope} from './projectArchiveEnvelope.ts';
import { inspectMaterialConnectedArchive } from './materialArchive.ts';
import { waterFail, waterObject } from './waterProjectValidation.ts';
export const WATER_ARCHIVE_SCOPE = WATER_SCOPE;
const check = (condition: unknown, label: string) => { if (!condition) waterFail('OpenEnviro water archive: ' + label); };
export async function encodeWaterArchive(input:WaterProject):Promise<Uint8Array>{
 const document=parseWaterProject(input),project=projectJsonBytes(document),results=projectJsonBytes(replayWaterProject(document));
 return encodeProjectArchiveEnvelope(project,results,6,WATER_ARCHIVE_SCOPE);
}
export async function inspectWaterArchive(input: Uint8Array) {
 const parts=await readProjectArchiveEnvelope(input,6,WATER_ARCHIVE_SCOPE,waterObject,check);
 const document = parseWaterProject(readProjectJson(parts['project.json'])), replay = replayWaterProject(document);
  check(projectResultsAgree(replay, readProjectJson(parts['results.json'])), 'stored results do not reproduce');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
export async function inspectWaterConnectedArchive(input: Uint8Array) {
  const manifest = waterObject(readProjectJson(decodeProjectZip(input)['manifest.json']), ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'], 'Manifest');
  if (manifest.version === 6) return { kind: 'water' as const, ...await inspectWaterArchive(input) };
  return inspectMaterialConnectedArchive(input);
}
