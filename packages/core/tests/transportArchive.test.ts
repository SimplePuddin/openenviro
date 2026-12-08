import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encodeTransportArchive,inspectTransportArchive,inspectTransportConnectedArchive} from '../src/transportArchive.ts';
import {encodeOperationsArchive,inspectConnectedArchive} from '../src/operationsArchive.ts';
import {encodeEngineeringArchive} from '../src/engineeringArchive.ts';
import {decodeProjectZip,encodeProjectZip,readProjectJson,projectJsonBytes,projectSha256} from '../src/projectArchiveFormat.ts';
import {replayTransportProject} from '../src/transportProject.ts';
// @ts-ignore Shared executable acceptance vectors.
import {transportExample,transportVectors} from '../../../tools/projects/transport_vectors.mjs';
async function modified(change:(p:Record<string,Uint8Array>)=>void,rehash=false){const parts=decodeProjectZip(await encodeTransportArchive(transportExample()));change(parts);if(rehash){const manifest=readProjectJson(parts['manifest.json']) as {entries:{name:string;bytes:number;sha256:string}[]};for(const e of manifest.entries){e.bytes=parts[e.name].length;e.sha256=await projectSha256(parts[e.name]);}parts['manifest.json']=projectJsonBytes(manifest);}return encodeProjectZip(parts);}
test('v4 round trip retains exact inputs and independently recomputed results',async()=>{
 const document=transportExample(),data=await encodeTransportArchive(document),checked=await inspectTransportArchive(data);assert.deepEqual(checked.document,document);assert.deepEqual(checked.replay,replayTransportProject(document));assert.equal(checked.integrity,'CHECKED');assert.equal(checked.resultStatus,'REPRODUCED');assert.equal((await inspectTransportConnectedArchive(data)).kind,'transport');
 const m=readProjectJson(decodeProjectZip(data)['manifest.json']) as Record<string,unknown>;assert.equal(m.version,4);assert.equal(m.scope,'connected-city-transport-v1');
});
test('new dispatcher delegates unchanged v2/v3 and the old dispatcher does not accept v4',async()=>{
 const d=transportExample();assert.equal((await inspectTransportConnectedArchive(await encodeOperationsArchive(d.operations))).kind,'operations');assert.equal((await inspectTransportConnectedArchive(await encodeEngineeringArchive(d.operations.engineering))).kind,'engineering');
 await assert.rejects(inspectConnectedArchive(await encodeTransportArchive(d)));
});
test('changed bytes and rehashed false results both fail verification',async()=>{
 await assert.rejects(inspectTransportArchive(await modified(p=>{const r=readProjectJson(p['results.json']) as any;r.result.routes.hcs.effectiveInput.dailyWaste++;p['results.json']=projectJsonBytes(r);})),/SHA-256/);
 await assert.rejects(inspectTransportArchive(await modified(p=>{const r=readProjectJson(p['results.json']) as any;r.result.flowCatalog[0].value++;p['results.json']=projectJsonBytes(r);},true)),/reproduce/);
 await assert.rejects(inspectTransportArchive(await modified(p=>{const r=readProjectJson(p['results.json']) as any;r.result.flowCatalog[0].unit='kg/day';p['results.json']=projectJsonBytes(r);},true)),/reproduce/);
});
test('rehashed unknown models, noncanonical bound input and extra controls cannot masquerade as a valid document',async()=>{
 for(const change of [(d:any)=>d.model.fingerprint='sha256:bad',(d:any)=>d.routes.hcs.load={kind:'stream',stream:'municipal.generated',share:1},(d:any)=>d.routes.transfer.input.extra=1])await assert.rejects(inspectTransportArchive(await modified(p=>{const d=readProjectJson(p['project.json']);change(d);p['project.json']=projectJsonBytes(d);},true)));
});
test('manifest identity, exact keys and numerical policy stay pinned',async()=>{
 for(const change of [(m:any)=>m.version=3,(m:any)=>m.scope='connected-city-operations-v1',(m:any)=>m.resultPolicy.relativeTolerance=1,(m:any)=>m.extra=true,(m:any)=>m.entries[0].bytes='1',(m:any)=>m.entries.reverse()])await assert.rejects(inspectTransportArchive(await modified(p=>{const m=readProjectJson(p['manifest.json']);change(m);p['manifest.json']=projectJsonBytes(m);})));
});
test('bounded STORE codec still rejects corrupt, truncated and oversized archives before replay',async()=>{
 const good=await encodeTransportArchive(transportExample()),corrupt=good.slice();corrupt[100]^=255;await assert.rejects(inspectTransportArchive(corrupt));await assert.rejects(inspectTransportArchive(good.subarray(0,good.length-1)));await assert.rejects(inspectTransportArchive(new Uint8Array(1024*1024+1)));
});
test('maximal v4 archive retains complete 200/400-year tables and remains within unchanged part and archive limits',async t=>{
 const document=transportVectors().find((v:{id:string})=>v.id==='maximum').document,data=await encodeTransportArchive(document),parts=decodeProjectZip(data),r=(await inspectTransportArchive(data)).replay.result!;
 assert.ok(data.length<1024*1024);for(const p of Object.values(parts))assert.ok(p.length<512*1024);for(const key of ['waste','landfill','phases','stress'] as const)assert.equal(r.operations.engineering.tables[key].rows.length,200);assert.equal(r.operations.engineering.tables.gas.rows.length,400);assert.equal(r.operations.fleet.rows.length,30);assert.equal(r.operations.compost.feed.length,12);assert.equal(r.flowCatalog.length,18);assert.equal(Object.keys(r.routes).length,3);t.diagnostic(`Maximum transport archive: ${data.length} bytes; input ${parts['project.json'].length}; results ${parts['results.json'].length}.`);
});
test('committed teaching archives match their JSON inputs and current source identity',async()=>{
 for(const name of ['transport-teaching','transport-analytic']){const data=new Uint8Array(readFileSync(new URL('../../../data/transport/'+name+'.openenviro',import.meta.url))),document=JSON.parse(readFileSync(new URL('../../../data/transport/'+name+'.json',import.meta.url),'utf8'));assert.deepEqual((await inspectTransportArchive(data)).document,document);}
});
