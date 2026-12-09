/** Strict V6 water wrapper. V1–V5 encoders, identities and bytes are unchanged. */
import { parseWaterProject, replayWaterProject, WATER_SCOPE, type WaterProject } from './waterProject.ts';
import { decodeProjectZip, encodeProjectZip, projectJsonBytes, readProjectJson, projectSha256, projectResultsAgree } from './projectArchiveFormat.ts';
import { inspectMaterialConnectedArchive } from './materialArchive.ts';
import { waterFail, waterObject } from './waterProjectValidation.ts';
export const WATER_ARCHIVE_SCOPE = WATER_SCOPE;
const check = (condition: unknown, label: string) => { if (!condition) waterFail('OpenEnviro water archive: ' + label); };
export async function encodeWaterArchive(value: WaterProject): Promise<Uint8Array> {
  const document = parseWaterProject(value), project = projectJsonBytes(document), results = projectJsonBytes(replayWaterProject(document));
  const manifest = { format: 'openenviro-project-archive', version: 6, scope: WATER_ARCHIVE_SCOPE, encoding: 'UTF-8', compression: 'STORE', resultPolicy: { absoluteTolerance: 1e-7, relativeTolerance: 1e-10 }, entries: [
    { name: 'project.json', bytes: project.length, sha256: await projectSha256(project) },
    { name: 'results.json', bytes: results.length, sha256: await projectSha256(results) },
  ] };
  return encodeProjectZip({ 'manifest.json': projectJsonBytes(manifest), 'project.json': project, 'results.json': results });
}
export async function inspectWaterArchive(input: Uint8Array) {
  const parts = decodeProjectZip(input);
  const manifest = waterObject(readProjectJson(parts['manifest.json']), ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'], 'Manifest');
  check(manifest.format === 'openenviro-project-archive' && manifest.version === 6 && manifest.scope === WATER_ARCHIVE_SCOPE && manifest.encoding === 'UTF-8' && manifest.compression === 'STORE', 'unsupported format/version/scope');
  const policy = waterObject(manifest.resultPolicy, ['absoluteTolerance', 'relativeTolerance'], 'Replay policy');
  check(policy.absoluteTolerance === 1e-7 && policy.relativeTolerance === 1e-10, 'unsupported tolerances');
  check(Array.isArray(manifest.entries) && manifest.entries.length === 2, 'entry list');
  for (const [index, name] of (['project.json', 'results.json'] as const).entries()) {
    const entry = waterObject((manifest.entries as unknown[])[index], ['name', 'bytes', 'sha256'], 'Entry');
    check(entry.name === name && entry.bytes === parts[name].length && typeof entry.sha256 === 'string' && /^[0-9a-f]{64}$/.test(entry.sha256) && entry.sha256 === await projectSha256(parts[name]), 'SHA-256 or size mismatch');
  }
  const document = parseWaterProject(readProjectJson(parts['project.json'])), replay = replayWaterProject(document);
  check(projectResultsAgree(replay, readProjectJson(parts['results.json'])), 'stored results do not reproduce');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
export async function inspectWaterConnectedArchive(input: Uint8Array) {
  const manifest = waterObject(readProjectJson(decodeProjectZip(input)['manifest.json']), ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'], 'Manifest');
  if (manifest.version === 6) return { kind: 'water' as const, ...await inspectWaterArchive(input) };
  return inspectMaterialConnectedArchive(input);
}
