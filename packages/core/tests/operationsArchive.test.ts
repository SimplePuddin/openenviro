import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encodeOperationsArchive,inspectOperationsArchive,inspectConnectedArchive,OPERATIONS_ARCHIVE_SCOPE} from '../src/operationsArchive.ts';
import {encodeEngineeringArchive,inspectEngineeringArchive} from '../src/engineeringArchive.ts';
import {encodeProjectArchive,inspectProjectArchive} from '../src/projectArchive.ts';
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256,PROJECT_ARCHIVE_MAX_BYTES} from '../src/projectArchiveFormat.ts';
import {parseOperationsProject,type OperationsProject,type OperationsResult} from '../src/operationsProject.ts';
import {blankProjectDraft} from '../src/projectStarter.ts';
import {projectDocumentFromDraft} from '../src/projectDocument.ts';

function example(){return parseOperationsProject(JSON.parse(readFileSync(new URL('../../../data/operations/operations-analytic.json',import.meta.url),'utf8')));}
async function modified(part:'project.json'|'results.json',change:(v:Record<string,unknown>)=>void){
  const parts=decodeProjectZip(await encodeOperationsArchive(example())),value=readProjectJson(parts[part]) as Record<string,unknown>;
  change(value);parts[part]=projectJsonBytes(value);
  const manifest=readProjectJson(parts['manifest.json']) as {entries:{name:string;bytes:number;sha256:string}[]},entry=manifest.entries.find(e=>e.name===part)!;
  entry.bytes=parts[part].length;entry.sha256=await projectSha256(parts[part]);parts['manifest.json']=projectJsonBytes(manifest);return encodeProjectZip(parts);
}
test('operations v3 archive is deterministic and reproduces independent municipal service and process quantities',async()=>{
  const d=example(),before=JSON.stringify(d),bytes=await encodeOperationsArchive(d);assert.deepEqual(bytes,await encodeOperationsArchive(d));assert.equal(JSON.stringify(d),before);
  const manifest=readProjectJson(decodeProjectZip(bytes)['manifest.json']) as Record<string,unknown>;assert.equal(manifest.version,3);assert.equal(manifest.scope,OPERATIONS_ARCHIVE_SCOPE);assert.equal(manifest.compression,'STORE');
  const checked=await inspectOperationsArchive(bytes);assert.deepEqual(checked.document,d);assert.equal(checked.integrity,'CHECKED');assert.equal(checked.resultStatus,'REPRODUCED');assert.equal(checked.replay.status,'READY');
  const f=checked.replay.result!.flows;assert.equal(f.generated,1);assert.equal(f.fleetServiceLoad,1);assert.ok(Math.abs(f.landfill!-.44)<1e-12);assert.ok(Math.abs(f.processMassBalanceError!)<1e-10);
});
test('both shipped operations archives independently decode from their actual bytes',async()=>{
  for(const name of ['operations-teaching','operations-analytic']){const checked=await inspectOperationsArchive(new Uint8Array(readFileSync(new URL('../../../data/operations/'+name+'.openenviro',import.meta.url))));assert.deepEqual(checked.document,JSON.parse(readFileSync(new URL('../../../data/operations/'+name+'.json',import.meta.url),'utf8')));assert.equal(checked.replay.status,'READY');}
});
test('version-specific readers preserve shared v1 and engineering v2 separation from operations v3',async()=>{
  const d=example(),v1=await encodeProjectArchive(d.engineering.project),v2=await encodeEngineeringArchive(d.engineering),v3=await encodeOperationsArchive(d);
  assert.equal((await inspectProjectArchive(v1)).replay.status,'READY');assert.equal((await inspectEngineeringArchive(v2)).replay.status,'READY');
  for(const bytes of [v1,v2])await assert.rejects(inspectOperationsArchive(bytes));for(const inspect of [inspectProjectArchive,inspectEngineeringArchive])await assert.rejects(inspect(v3));
});
test('connected importer dispatches only actual v2 and v3 scope and returns exact original documents',async()=>{
  const d=example(),v2=await inspectConnectedArchive(await encodeEngineeringArchive(d.engineering)),v3=await inspectConnectedArchive(await encodeOperationsArchive(d));assert.equal(v2.kind,'engineering');assert.deepEqual(v2.document,d.engineering);assert.equal(v3.kind,'operations');assert.deepEqual(v3.document,d);
  await assert.rejects(inspectConnectedArchive(await encodeProjectArchive(d.engineering.project)));
});
test('missing city inputs survive roundtrip with null outputs rather than a previous valid result',async()=>{
  const d=example();await encodeOperationsArchive(d);d.engineering.project=projectDocumentFromDraft(blankProjectDraft('empty-operations'));
  assert.deepEqual((await inspectOperationsArchive(await encodeOperationsArchive(d))).replay,{status:'MISSING_INPUT',issues:[{section:'project',code:'MISSING_INPUT'}],result:null});
});
test('invalid actual operations inputs survive roundtrip with their failing section and no outputs',async()=>{
  for(const [section,change] of [['fleet',(d:OperationsProject)=>{d.fleet.zones[0].share=.99;}],['economics',(d:OperationsProject)=>{d.economics.operatingDays=0;}],['compost',(d:OperationsProject)=>{d.compost.process.bulkDensity=0;}]] as const){const d=example();change(d);assert.deepEqual((await inspectOperationsArchive(await encodeOperationsArchive(d))).replay,{status:'INVALID',issues:[{section,code:'CALCULATION'}],result:null});}
});
test('infeasibility roundtrips as explicit warnings and null unavailable branches',async()=>{
  const d=example();for(const a of Object.values(d.fleet.assumptions))a.shiftHours=.01;d.compost.recipe={mode:'cn',targetCN:1};const r=(await inspectOperationsArchive(await encodeOperationsArchive(d))).replay;assert.equal(r.status,'READY');assert.equal(r.result!.economics.hcs,null);assert.equal(r.result!.compost.facility,null);assert.ok(r.result!.warnings.includes('FLEET_HCS_INFEASIBLE'));assert.ok(r.result!.warnings.includes('COMPOST_RECIPE_INFEASIBLE'));
});
test('CRC and payload SHA checks reject corruption before connected application',async()=>{
  const raw=await encodeOperationsArchive(example());raw[70]^=1;await assert.rejects(inspectConnectedArchive(raw));
  const parts=decodeProjectZip(await encodeOperationsArchive(example())),manifest=readProjectJson(parts['manifest.json']) as {entries:{sha256:string}[]};manifest.entries[1].sha256='0'.repeat(64);parts['manifest.json']=projectJsonBytes(manifest);await assert.rejects(inspectOperationsArchive(encodeProjectZip(parts)),/SHA-256/);
});
test('rehashed fabricated fleet, economics, compost and nested gas results fail actual replay',async()=>{
  for(const change of [(r:OperationsResult)=>{r.fleet.rows[0].dailyWaste+=10;},(r:OperationsResult)=>{r.economics.hcs!.annualCost+=10;},(r:OperationsResult)=>{r.compost.facility!.product.grossWetProduct+=10;},(r:OperationsResult)=>{r.engineering.tables.gas.rows[1][2]=(r.engineering.tables.gas.rows[1][2] as number)+10;}])await assert.rejects(inspectOperationsArchive(await modified('results.json',v=>change(v.result as OperationsResult))),/do not reproduce/);
});
test('rehashed altered network, economics and facility inputs cannot retain cached results',async()=>{
  for(const change of [(d:OperationsProject)=>{d.fleet.zones[0].collectionKm+=10;},(d:OperationsProject)=>{d.economics.fuelPricePerLitre+=10;},(d:OperationsProject)=>{d.compost.process.activeDays+=10;}])await assert.rejects(inspectOperationsArchive(await modified('project.json',v=>change(v as unknown as OperationsProject))),/do not reproduce/);
});
test('substitution of either operations or nested engineering source identity is rejected',async()=>{
  for(const nested of [false,true])await assert.rejects(inspectOperationsArchive(await modified('project.json',v=>{const d=v as unknown as OperationsProject;(nested?d.engineering.model:d.model).fingerprint='sha256:'+'0'.repeat(64);})),/identity/);
});
test('flow basis, warning strings and validity status remain exact claims',async()=>{
  for(const change of [(v:Record<string,unknown>)=>{v.status='CERTIFIED';},(v:Record<string,unknown>)=>{(v.result as OperationsResult).flowBasis.fleet='landfill' as 'generated-msw';},(v:Record<string,unknown>)=>{(v.result as OperationsResult).warnings=[];}])await assert.rejects(inspectOperationsArchive(await modified('results.json',change)),/do not reproduce/);
});
test('manifest rejects extra fields, altered tolerance, versions and scope aliases',async()=>{
  for(const change of [(v:Record<string,unknown>)=>{v.extra=true;},(v:Record<string,unknown>)=>{v.version=2;},(v:Record<string,unknown>)=>{v.scope='connected-city-landfill-gas-v1';},(v:Record<string,unknown>)=>{v.resultPolicy={absoluteTolerance:1,relativeTolerance:1};}]){const parts=decodeProjectZip(await encodeOperationsArchive(example())),m=readProjectJson(parts['manifest.json']) as Record<string,unknown>;change(m);parts['manifest.json']=projectJsonBytes(m);await assert.rejects(inspectConnectedArchive(encodeProjectZip(parts)));}
});
test('connected archive dispatch preserves the existing hard bounds and refuses appended bytes',async()=>{
  const bytes=await encodeOperationsArchive(example()),appended=new Uint8Array(bytes.length+1);appended.set(bytes);await assert.rejects(inspectConnectedArchive(appended));await assert.rejects(inspectConnectedArchive(new Uint8Array(PROJECT_ARCHIVE_MAX_BYTES+1)));
});
test('declared provenance is retained as data without invented authenticity or acceptance',async()=>{
  const d=example();d.provenance.compost={status:'HISTORICAL_REFERENCE',note:'User declaration, independently unverified.'};const checked=await inspectOperationsArchive(await encodeOperationsArchive(d));assert.deepEqual(checked.document.provenance,d.provenance);assert.deepEqual(Object.keys(checked).sort(),['document','integrity','replay','resultStatus']);assert.ok(checked.replay.result!.warnings.includes('OPEN_REFERENCE_DISCREPANCY'));
});
