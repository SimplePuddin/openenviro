import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { blankProjectDraft, syntheticProjectDraft, SYNTHETIC_PROFILES } from '../src/projectStarter.ts';
import { projectDocumentFromDraft, projectDocumentFromScenario, editProjectDocument, PROJECT_MODEL_FINGERPRINT } from '../src/projectDocument.ts';
import { sakaryaCityScenario } from '../src/cityScenario.ts';
import { encodeProjectArchive, inspectProjectArchive } from '../src/projectArchive.ts';
import { decodeProjectZip, encodeProjectZip, projectJsonBytes, readProjectJson, projectSha256 } from '../src/projectArchiveFormat.ts';
const make = () => projectDocumentFromDraft(syntheticProjectDraft('medium', 'archive-test'));
async function rebuild(change: (parts: ReturnType<typeof decodeProjectZip>) => void, hash = false) {
  const parts = decodeProjectZip(await encodeProjectArchive(make())); change(parts);
  if (hash) {
    const m = readProjectJson(parts['manifest.json']) as { entries: { name: 'project.json' | 'results.json'; bytes: number; sha256: string }[] };
    for (const e of m.entries) { e.bytes = parts[e.name].length; e.sha256 = await projectSha256(parts[e.name]); }
    parts['manifest.json'] = projectJsonBytes(m);
  }
  return encodeProjectZip(parts);
}
for (const profile of SYNTHETIC_PROFILES) test('archive roundtrip retains exact inputs, provenance and replay: ' + profile.id, async () => {
  const document = projectDocumentFromDraft(syntheticProjectDraft(profile.id, 'archive-' + profile.id));
  const bytes = await encodeProjectArchive(document), result = await inspectProjectArchive(bytes);
  assert.deepEqual(result.document, document); assert.equal(result.integrity, 'CHECKED'); assert.equal(result.resultStatus, 'REPRODUCED'); assert.equal(result.replay.status, 'READY');
  assert.deepEqual(await encodeProjectArchive(result.document), bytes); assert.equal(result.replay.annual?.length, 20);
});
test('archive missing project preserves nulls without old or invented results', async () => {
  const doc = projectDocumentFromDraft(blankProjectDraft('incomplete'));
  const result = await inspectProjectArchive(await encodeProjectArchive(doc));
  assert.deepEqual(result.document, doc); assert.equal(result.replay.status, 'MISSING_INPUT'); assert.equal(result.replay.summary, null); assert.equal(result.replay.annual, null);
});
test('archive edited field retains isolated user provenance and an explicit zero result', async () => {
  const doc = editProjectDocument(make(), { baseWasteRate: 0 });
  const result = await inspectProjectArchive(await encodeProjectArchive(doc));
  assert.equal(result.document.parameters.baseWasteRate.source, 'user'); assert.equal(result.document.parameters.basePopulation.source, 'synthetic'); assert.equal(result.replay.summary?.lifetimeLandfill, 0);
});
test('legacy adapter preserves fractional populations and historical numeric semantics', async () => {
  const scenario = sakaryaCityScenario(); scenario.projection.basePopulation = 1123693.5;
  const doc = projectDocumentFromScenario(scenario);
  const result = await inspectProjectArchive(await encodeProjectArchive(doc));
  assert.equal(result.document.parameters.basePopulation.value, 1123693.5); assert.equal(result.document.parameters.basePopulation.source, 'legacy');
  assert.equal(result.replay.scenario?.projection.basePopulation, 1123693.5);
});
test('invalid schedule can be saved as a blocked project with no computed result', async () => {
  const doc = editProjectDocument(make(), { startYear: 2051 });
  const result = await inspectProjectArchive(await encodeProjectArchive(doc));
  assert.equal(result.replay.status, 'INVALID'); assert.equal(result.replay.summary, null);
});
test('project digest mismatch rejects even when the attacker updates ZIP CRC', async () => {
  const archive = await rebuild(parts => { const d = readProjectJson(parts['project.json']) as { title: string }; d.title = 'Changed'; parts['project.json'] = projectJsonBytes(d); });
  await assert.rejects(inspectProjectArchive(archive), /SHA-256/);
});
test('rehashing a false result cannot manufacture a reproduced calculation', async () => {
  const archive = await rebuild(parts => { const r = readProjectJson(parts['results.json']) as { summary: { annualLandfill: number } }; r.summary.annualLandfill *= 2; parts['results.json'] = projectJsonBytes(r); }, true);
  await assert.rejects(inspectProjectArchive(archive), /do not reproduce/);
});
test('rehashing a different engine, unknown project field or source mismatch is refused', async () => {
  for (const mutate of [(d: Record<string, unknown>) => { (d.model as { fingerprint: string }).fingerprint = 'sha256:' + 'f'.repeat(64); }, (d: Record<string, unknown>) => { d.script = 'anything'; }, (d: Record<string, unknown>) => { (d.parameters as Record<string, { sourceId: string }>).baseWasteRate.sourceId = 'absent'; }]) {
    const archive = await rebuild(parts => { const d = readProjectJson(parts['project.json']) as Record<string, unknown>; mutate(d); parts['project.json'] = projectJsonBytes(d); }, true);
    await assert.rejects(inspectProjectArchive(archive));
  }
});
test('duplicate JSON keys remain invalid after SHA and CRC are recomputed', async () => {
  const archive = await rebuild(parts => { const text = new TextDecoder().decode(parts['project.json']); parts['project.json'] = new TextEncoder().encode(text.replace('"revision":1', '"revision":1,"revision":1')); }, true);
  await assert.rejects(inspectProjectArchive(archive), /duplicate/);
});
test('unsupported manifest versions, scopes, relaxed tolerances and omitted hashes are rejected', async () => {
  for (const mutate of [(m: Record<string, unknown>) => { m.version = 2; }, (m: Record<string, unknown>) => { m.scope = 'all-labs'; }, (m: Record<string, unknown>) => { m.resultPolicy = { absoluteTolerance: 1, relativeTolerance: 1 }; }, (m: Record<string, unknown>) => { m.entries = []; }]) {
    await assert.rejects(inspectProjectArchive(await rebuild(parts => { const m = readProjectJson(parts['manifest.json']) as Record<string, unknown>; mutate(m); parts['manifest.json'] = projectJsonBytes(m); })));
  }
});
test('scientific source fingerprint matches the unchanged actual solver and city adapter', async () => {
  const map: Record<string, string> = {};
  for (const name of ['cityScenario.ts', 'landfillWaste.ts']) {
    const bytes = await readFile(new URL('../src/' + name, import.meta.url));
    map['packages/core/src/' + name] = createHash('sha256').update(bytes.toString('utf8').replaceAll('\r\n', '\n')).digest('hex');
  }
  assert.equal('sha256:' + createHash('sha256').update(JSON.stringify(map)).digest('hex'), PROJECT_MODEL_FINGERPRINT);
});
test('bundled synthetic and blank example archives reproduce their readable input documents', async () => {
  for (const name of ['synthetic-medium', 'blank-project']) {
    const bytes = new Uint8Array(await readFile(new URL('../../../data/projects/' + name + '.openenviro', import.meta.url)));
    const data = JSON.parse(await readFile(new URL('../../../data/projects/' + name + '.json', import.meta.url), 'utf8'));
    const result = await inspectProjectArchive(bytes);
    assert.deepEqual(result.document, data); assert.deepEqual(await encodeProjectArchive(data), bytes);
  }
});
