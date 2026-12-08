/** Connected city, fleet, compost, landfill and gas archive. Declared provenance is not independent verification. */
import { parseOperationsProject, replayOperationsProject, type OperationsProject } from './operationsProject.ts';
import { decodeProjectZip, encodeProjectZip, projectJsonBytes, readProjectJson, projectSha256, projectResultsAgree } from './projectArchiveFormat.ts';
import { inspectEngineeringArchive } from './engineeringArchive.ts';
export { PROJECT_ARCHIVE_MIME } from './projectArchive.ts';
export const OPERATIONS_ARCHIVE_SCOPE = 'connected-city-operations-v1';
function check(ok: unknown, message: string): asserts ok { if (!ok) throw new RangeError('OpenEnviro operations archive: ' + message); }
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), 'unexpected record fields');
}
export async function encodeOperationsArchive(input: OperationsProject): Promise<Uint8Array> {
  const document = parseOperationsProject(input), replay = replayOperationsProject(document);
  const project = projectJsonBytes(document), results = projectJsonBytes(replay);
  const manifest = { format: 'openenviro-project-archive', version: 3, scope: OPERATIONS_ARCHIVE_SCOPE, encoding: 'UTF-8', compression: 'STORE',
    resultPolicy: { absoluteTolerance: 1e-7, relativeTolerance: 1e-10 },
    entries: [
      { name: 'project.json', bytes: project.length, sha256: await projectSha256(project) },
      { name: 'results.json', bytes: results.length, sha256: await projectSha256(results) },
    ] };
  return encodeProjectZip({ 'manifest.json': projectJsonBytes(manifest), 'project.json': project, 'results.json': results });
}
/** Inspection never changes a workspace. The caller must explicitly apply a reviewed copy. */
export async function inspectOperationsArchive(input: Uint8Array) {
  const parts = decodeProjectZip(input), manifest = readProjectJson(parts['manifest.json']);
  exact(manifest, ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries']);
  check(manifest.format === 'openenviro-project-archive' && manifest.version === 3 && manifest.scope === OPERATIONS_ARCHIVE_SCOPE && manifest.encoding === 'UTF-8' && manifest.compression === 'STORE', 'unsupported format, version or scope');
  exact(manifest.resultPolicy, ['absoluteTolerance', 'relativeTolerance']);
  check(manifest.resultPolicy.absoluteTolerance === 1e-7 && manifest.resultPolicy.relativeTolerance === 1e-10, 'unsupported replay tolerance');
  check(Array.isArray(manifest.entries) && manifest.entries.length === 2, 'manifest entry list');
  for (const [index, name] of (['project.json', 'results.json'] as const).entries()) {
    const entry: unknown = manifest.entries[index]; exact(entry, ['name', 'bytes', 'sha256']);
    check(entry.name === name && entry.bytes === parts[name].length && typeof entry.sha256 === 'string' && /^[0-9a-f]{64}$/.test(entry.sha256) && entry.sha256 === await projectSha256(parts[name]), 'SHA-256 or size mismatch: ' + name);
  }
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
