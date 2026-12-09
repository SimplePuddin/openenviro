/** Strict V7 MRF wrapper. V1–V6 encoders, identities and bytes are unchanged. */
import { parseMrfProject, replayMrfProject, MRF_SCOPE, type MrfProject } from './mrfProject.ts';
import { decodeProjectZip, projectJsonBytes, readProjectJson, projectResultsAgree } from './projectArchiveFormat.ts';
import { encodeProjectArchiveEnvelope, readProjectArchiveEnvelope } from './projectArchiveEnvelope.ts';
import { inspectWaterConnectedArchive } from './waterArchive.ts';
import { mrfFail, mrfObject } from './mrfProjectValidation.ts';
export const MRF_ARCHIVE_SCOPE = MRF_SCOPE;
const check = (condition: unknown, label: string) => { if (!condition) mrfFail('OpenEnviro mrf archive: ' + label); };
export async function encodeMrfArchive(value: MrfProject): Promise<Uint8Array> {
  const document = parseMrfProject(value), project = projectJsonBytes(document), results = projectJsonBytes(replayMrfProject(document));
  return encodeProjectArchiveEnvelope(project, results, 7, MRF_ARCHIVE_SCOPE);
}
export async function inspectMrfArchive(input: Uint8Array) {
  const parts = await readProjectArchiveEnvelope(input, 7, MRF_ARCHIVE_SCOPE, mrfObject, check);
  const document = parseMrfProject(readProjectJson(parts['project.json'])), replay = replayMrfProject(document);
  check(projectResultsAgree(replay, readProjectJson(parts['results.json'])), 'stored results do not reproduce');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
export async function inspectMrfConnectedArchive(input: Uint8Array) {
  const manifest = mrfObject(readProjectJson(decodeProjectZip(input)['manifest.json']), ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'], 'Manifest');
  if (manifest.version === 7) return { kind: 'mrf' as const, ...await inspectMrfArchive(input) };
  return inspectWaterConnectedArchive(input);
}
