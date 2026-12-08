import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encodeEngineeringArchive,inspectEngineeringArchive,ENGINEERING_ARCHIVE_SCOPE} from '../src/engineeringArchive.ts';
import {encodeProjectArchive,inspectProjectArchive} from '../src/projectArchive.ts';
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256,PROJECT_ARCHIVE_MAX_BYTES} from '../src/projectArchiveFormat.ts';
import {parseEngineeringProject,type EngineeringProject} from '../src/engineeringProject.ts';
import {blankProjectDraft} from '../src/projectStarter.ts';
import {projectDocumentFromDraft} from '../src/projectDocument.ts';
function example(){return parseEngineeringProject(JSON.parse(readFileSync(new URL('../../../data/engineering/connected-analytic.json',import.meta.url),'utf8')));}
async function modified(document:EngineeringProject,part:'project.json'|'results.json',change:(value:Record<string,unknown>)=>void){
  const parts=decodeProjectZip(await encodeEngineeringArchive(document));
  const value=readProjectJson(parts[part]) as Record<string,unknown>;change(value);parts[part]=projectJsonBytes(value);
  const manifest=readProjectJson(parts['manifest.json']) as {entries:{name:string;bytes:number;sha256:string}[]};
  const entry=manifest.entries.find(e=>e.name===part)!;entry.bytes=parts[part].length;entry.sha256=await projectSha256(parts[part]);parts['manifest.json']=projectJsonBytes(manifest);
  return encodeProjectZip(parts);
}
test('engineering archive is deterministic v2 STORE with actual independent benchmark replay',async()=>{
  const d=example(),before=JSON.stringify(d),bytes=await encodeEngineeringArchive(d);
  assert.deepEqual(bytes,await encodeEngineeringArchive(d));assert.equal(JSON.stringify(d),before);
  const parts=decodeProjectZip(bytes),manifest=readProjectJson(parts['manifest.json']) as {version:number;scope:string;compression:string};
  assert.equal(manifest.version,2);assert.equal(manifest.scope,ENGINEERING_ARCHIVE_SCOPE);assert.equal(manifest.compression,'STORE');
  const checked=await inspectEngineeringArchive(bytes);assert.deepEqual(checked.document,d);assert.equal(checked.integrity,'CHECKED');assert.equal(checked.resultStatus,'REPRODUCED');assert.equal(checked.replay.status,'READY');
  assert.ok(Math.abs(checked.replay.result!.summary.landfill.occupiedVolume-481.8)<1e-9);assert.ok(Math.abs(checked.replay.result!.summary.gas.totalAcceptedMass-321.2)<1e-9);
});
test('both shipped engineering examples decode and replay from their actual archive bytes',async()=>{
  for(const name of ['connected-teaching','connected-analytic']){
    const bytes=new Uint8Array(readFileSync(new URL('../../../data/engineering/'+name+'.openenviro',import.meta.url)));
    const checked=await inspectEngineeringArchive(bytes),document=JSON.parse(readFileSync(new URL('../../../data/engineering/'+name+'.json',import.meta.url),'utf8'));
    assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,'READY');
  }
});
test('v1 shared city archives remain valid and each reader rejects the other explicit scope',async()=>{
  const d=example(),legacy=await encodeProjectArchive(d.project),engineering=await encodeEngineeringArchive(d);
  assert.equal((await inspectProjectArchive(legacy)).replay.status,'READY');
  await assert.rejects(inspectEngineeringArchive(legacy),/unsupported/);await assert.rejects(inspectProjectArchive(engineering),/unsupported/);
});
test('missing shared project remains blocked with null engineering outputs across archive roundtrip',async()=>{
  const d=example();d.project=projectDocumentFromDraft(blankProjectDraft('engineering-empty'));
  const r=(await inspectEngineeringArchive(await encodeEngineeringArchive(d))).replay;
  assert.deepEqual(r,{status:'MISSING_INPUT',issues:[{section:'project',code:'MISSING_INPUT'}],result:null});
});
test('domain-invalid engineering settings never serialize an earlier valid result',async()=>{
  const d=example();await encodeEngineeringArchive(d);d.landfill.compactedDensity=0;
  assert.deepEqual((await inspectEngineeringArchive(await encodeEngineeringArchive(d))).replay,{status:'INVALID',issues:[{section:'landfill',code:'CALCULATION'}],result:null});
});
test('CRC corruption is rejected before engineering parsing',async()=>{
  const bytes=await encodeEngineeringArchive(example());bytes[70]^=1;await assert.rejects(inspectEngineeringArchive(bytes));
});
test('valid ZIP framing with false payload SHA256 is rejected',async()=>{
  const parts=decodeProjectZip(await encodeEngineeringArchive(example()));const manifest=readProjectJson(parts['manifest.json']) as {entries:{sha256:string}[]};manifest.entries[0].sha256='0'.repeat(64);parts['manifest.json']=projectJsonBytes(manifest);
  await assert.rejects(inspectEngineeringArchive(encodeProjectZip(parts)),/SHA-256/);
});
test('rehashed fabricated annual engineering output fails actual numerical replay',async()=>{
  const bytes=await modified(example(),'results.json',value=>{const result=value.result as {tables:{gas:{rows:number[][]}}};result.tables.gas.rows[1][2]+=100;});
  await assert.rejects(inspectEngineeringArchive(bytes),/do not reproduce/);
});
test('rehashed altered model inputs cannot retain their earlier cached results',async()=>{
  const bytes=await modified(example(),'project.json',value=>{(value.landfill as {compactedDensity:number}).compactedDensity=1.6;});
  await assert.rejects(inspectEngineeringArchive(bytes),/do not reproduce/);
});
test('rehashed model identity substitution is rejected even when results were left unchanged',async()=>{
  const bytes=await modified(example(),'project.json',value=>{(value.model as {fingerprint:string}).fingerprint='sha256:'+'0'.repeat(64);});
  await assert.rejects(inspectEngineeringArchive(bytes),/source identity/);
});
test('column units and status are exact claims, not tolerant numerical fields',async()=>{
  for(const change of [
    (v:Record<string,unknown>)=>{v.status='CERTIFIED';},
    (v:Record<string,unknown>)=>{const r=v.result as {tables:{gas:{units:string[]}}};r.tables.gas.units[2]='t/year';},
  ])await assert.rejects(inspectEngineeringArchive(await modified(example(),'results.json',change)),/do not reproduce/);
});
test('extra manifest fields, altered tolerance and unsupported versions are rejected',async()=>{
  for(const change of [(v:Record<string,unknown>)=>{v.extra=true},(v:Record<string,unknown>)=>{v.version=3},(v:Record<string,unknown>)=>{v.resultPolicy={absoluteTolerance:1,relativeTolerance:1}}]){
    const parts=decodeProjectZip(await encodeEngineeringArchive(example()));const manifest=readProjectJson(parts['manifest.json']) as Record<string,unknown>;change(manifest);parts['manifest.json']=projectJsonBytes(manifest);await assert.rejects(inspectEngineeringArchive(encodeProjectZip(parts)));
  }
});
test('engineering archive keeps the existing hard size bound and rejects appended bytes',async()=>{
  const bytes=await encodeEngineeringArchive(example()),appended=new Uint8Array(bytes.length+1);appended.set(bytes);await assert.rejects(inspectEngineeringArchive(appended));
  await assert.rejects(inspectEngineeringArchive(new Uint8Array(PROJECT_ARCHIVE_MAX_BYTES+1)));
});
test('declared historical provenance is retained as data without authentication or certification',async()=>{
  const d=example();d.provenance.gas={status:'HISTORICAL_REFERENCE',note:'User-supplied declaration; not independently verified.'};
  const checked=await inspectEngineeringArchive(await encodeEngineeringArchive(d));assert.deepEqual(checked.document.provenance.gas,d.provenance.gas);assert.deepEqual(Object.keys(checked).sort(),['document','integrity','replay','resultStatus']);assert.ok(checked.replay.result!.warnings.includes('OPEN_REFERENCE_DISCREPANCY'));
});
