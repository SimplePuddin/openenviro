/** Portable shared-city project v1. Integrity and local replay are not scientific certification. */
import { parseProjectDocument, replayProjectDocument, type ProjectDocument } from './projectDocument.ts';
import { decodeProjectZip, encodeProjectZip, projectJsonBytes, readProjectJson, projectSha256, projectResultsAgree } from './projectArchiveFormat.ts';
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
export async function encodeProjectArchive(input: ProjectDocument): Promise<Uint8Array> {
  const document = parseProjectDocument(input), replay = replayProjectDocument(document);
  const project = projectJsonBytes(document), results = projectJsonBytes(projectReplaySnapshot(replay));
  const manifest = { format: 'openenviro-project-archive', version: 1, scope: PROJECT_ARCHIVE_SCOPE, encoding: 'UTF-8', compression: 'STORE',
    resultPolicy: { absoluteTolerance: 1e-7, relativeTolerance: 1e-10 },
    entries: [
      { name: 'project.json', bytes: project.length, sha256: await projectSha256(project) },
      { name: 'results.json', bytes: results.length, sha256: await projectSha256(results) },
    ] };
  return encodeProjectZip({ 'manifest.json': projectJsonBytes(manifest), 'project.json': project, 'results.json': results });
}
/** Read-only: a caller must separately preview and explicitly apply a new project copy. */
export async function inspectProjectArchive(input: Uint8Array) {
  const parts = decodeProjectZip(input), manifest = readProjectJson(parts['manifest.json']);
  exact(manifest, ['format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries']);
  check(manifest.format === 'openenviro-project-archive' && manifest.version === 1 && manifest.scope === PROJECT_ARCHIVE_SCOPE && manifest.encoding === 'UTF-8' && manifest.compression === 'STORE', 'unsupported format, version or scope');
  exact(manifest.resultPolicy, ['absoluteTolerance', 'relativeTolerance']);
  check(manifest.resultPolicy.absoluteTolerance === 1e-7 && manifest.resultPolicy.relativeTolerance === 1e-10, 'unsupported replay tolerance');
  check(Array.isArray(manifest.entries) && manifest.entries.length === 2, 'manifest entry list');
  for (const [index, name] of (['project.json', 'results.json'] as const).entries()) {
    const entry: unknown = manifest.entries[index]; exact(entry, ['name', 'bytes', 'sha256']);
    check(entry.name === name && entry.bytes === parts[name].length && typeof entry.sha256 === 'string' && /^[0-9a-f]{64}$/.test(entry.sha256) && entry.sha256 === await projectSha256(parts[name]), 'SHA-256 or size mismatch: ' + name);
  }
  const document = parseProjectDocument(readProjectJson(parts['project.json']));
  const recorded = readProjectJson(parts['results.json']), replay = replayProjectDocument(document);
  check(projectResultsAgree(projectReplaySnapshot(replay), recorded), 'stored results do not reproduce with this model');
  return { document, replay, integrity: 'CHECKED' as const, resultStatus: 'REPRODUCED' as const };
}
