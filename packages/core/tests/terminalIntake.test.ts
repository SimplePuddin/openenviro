import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectMaterialArchive,encodeMaterialArchive} from '../src/materialArchive.ts';
import {projectSha256} from '../src/projectArchiveFormat.ts';
import {inspectIntake,previewIntake} from '../../../tools/facility/terminal_intake.mjs';
import {inspectConnected} from '../../../tools/facility/connected_material.mjs';
import {inspectRouting} from '../../../tools/studios/material-routing.mjs';

const read=(name:string)=>new Uint8Array(readFileSync(new URL('../../../data/material/'+name,import.meta.url)));
const source=read('material-analytic.openenviro'),routing=read('routing-analytic.plan.json'),connected=read('connected-mrf-analytic.plan.json'),plan=read('intake-analytic.plan.json');
const encode=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v));
const decode=(v:Uint8Array)=>JSON.parse(new TextDecoder().decode(v));
const fresh=()=>decode(plan);
const preview=(p=fresh())=>previewIntake(source,routing,connected,encode(p));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=Math.max(1e-9,1e-12*Math.abs(b)),`${a} != ${b}`);
const find=(r:Awaited<ReturnType<typeof previewIntake>>,id:string)=>r.destinations.find((d:{id:string})=>d.id===id)!;

test('OE210 intake template contains only exact terminal outputs and defaults to no annual estimate',async()=>{
 const r=await inspectIntake(source,routing,connected);assert.equal(r.status,'PLAN_REQUIRED');assert.equal(r.planTemplate.annualization,'DESIGN_DAY_ONLY');assert.equal(r.planTemplate.repeatAssumption,null);assert.deepEqual(r.planTemplate.destinations,[]);assert.deepEqual(r.terminals.map((x:{linkIndex:number})=>x.linkIndex),[1,2,3,4,5,7,8,9,10]);assert.ok(r.planTemplate.allocations.every((x:{shares:unknown[]})=>!x.shares.length));assert.equal(r.basis.archiveSha256,await projectSha256(source));assert.equal(r.basis.routingPlanSha256,await projectSha256(routing));assert.equal(r.basis.connectedPlanSha256,await projectSha256(connected));
 await assert.rejects(previewIntake(source,routing,connected,encode(r.planTemplate)));
});
test('OE210 intake independent wet water dry and element oracle with whole-stream sharing',async()=>{
 const r=await previewIntake(source,routing,connected,plan);assert.equal(r.application,'NOT_APPLIED');assert.equal(r.authenticity,'NOT_ESTABLISHED');assert.equal(r.intakePlanSha256,await projectSha256(plan));assert.equal(r.basis.designYear,2027);assert.equal(r.basis.representedDays,365);
 for(const [id,wet,water,dry] of [['digester',2.5,1.25,1.25],['compost',2.5,1.25,1.25],['thermal',14.5,5.9,8.6],['landfill',34.5,11.4,23.1],['external',36,7.2,28.8],['unresolved',10,5,5]] as const){const d=find(r,id);near(d.daily.wetMass,wet);near(d.daily.waterMass,water);near(d.daily.dryMass,dry);near(d.annual.wetMass,wet*365);}
 const v=r.closure.selected;for(const [k,n] of Object.entries({wetMass:100,waterMass:32,dryMass:68,uncharacterizedDryMass:9.56,biodegradableDryMass:39,remainingDryMass:29}))near(v[k],n);
 for(const [k,n] of Object.entries({C:28.2,H:4.08,O:24.4,N:1.08,S:.34,P:.34}))near(v.elementMasses[k],n);
 for(const [i,wet,water] of [[0,60,12],[1,40,20]]){near(r.closure.byComponent[i].wetMass,wet);near(r.closure.byComponent[i].waterMass,water);}
 near(r.annual!.selected.wetMass,36500);near(r.annual!.selected.waterMass,11680);near(r.annual!.selected.dryMass,24820);near(r.annual!.outsideSelectionWetMass,0);assert.equal(r.annual!.unit,'t/represented-design-year');assert.equal(r.allocations.length,9);assert.equal(find(r,'digester').capacityStatus,'WITHIN_DECLARED_DAILY_LIMIT');assert.equal(find(r,'external').capacityStatus,'NOT_DECLARED');
});
test('OE210 intake daily-only result has no annual mass or implied capacity proof',async()=>{
 const p=fresh();p.annualization='DESIGN_DAY_ONLY';p.repeatAssumption=null;p.destinations[0].capacityWetTonnesPerDay=null;const r=await preview(p);assert.equal(r.annual,null);assert.ok(r.destinations.every((d:{annual:unknown})=>d.annual===null));assert.equal(find(r,'digester').capacityStatus,'NOT_DECLARED');assert.equal(find(r,'digester').daily.wetMass,2.5);
});
test('OE210 intake exact capacity and zero-mass streams are explicit',async()=>{
 const p=fresh();p.destinations[0].capacityWetTonnesPerDay=2.5;const r=await preview(p);assert.equal(find(r,'digester').capacityStatus,'WITHIN_DECLARED_DAILY_LIMIT');assert.equal(r.allocations.find((a:{linkIndex:number})=>a.linkIndex===4)!.shares[0].vector.wetMass,0);
});
// Construct a fresh valid partial-selection archive using the existing V5 encoder.
test('OE210 intake selected half of source leaves outside mass and composition unallocated',async()=>{
 const {document}=await inspectMaterialArchive(source);document.physical.load.share=.5;const archive=await encodeMaterialArchive(document);
 const rp=decode(routing);rp.basis=(await inspectRouting(archive)).basis;const rb=encode(rp);const cp=decode(connected);cp.basis=(await inspectConnected(archive,rb)).basis;const cb=encode(cp);
 const p=fresh();p.basis=(await inspectIntake(archive,rb,cb)).basis;const r=await previewIntake(archive,rb,cb,encode(p));near(r.closure.selected.wetMass,50);near(r.closure.selected.waterMass,16);near(r.closure.outsideSelectionWetMass,50);near(r.closure.availableSourceWetMass,100);near(r.annual!.selected.wetMass,18250);near(r.annual!.outsideSelectionWetMass,18250);assert.notEqual(r.basis.archiveSha256,await projectSha256(source));await assert.rejects(previewIntake(archive,rb,cb,plan),/Stale/);
});
test('OE210 intake snapshot isolates all four input buffers during asynchronous replay',async()=>{
 const inputs=[source.slice(),routing.slice(),connected.slice(),plan.slice()] as const;const promise=previewIntake(...inputs);inputs.forEach(b=>b.fill(0));const r=await promise;near(r.closure.selected.wetMass,100);assert.equal(r.intakePlanSha256,await projectSha256(plan));
});
test('OE210 intake never accepts an altered connected source or an internal facility link',async()=>{
 const cp=decode(connected);cp.facilities[1].stages[0].capacityTonnesPerHour=2.9;await assert.rejects(previewIntake(source,routing,encode(cp),plan),/Stale/);
 const p=fresh();p.allocations[0].linkIndex=0;await assert.rejects(preview(p),/internal/);
});
const invalid:[string,(p:ReturnType<typeof fresh>)=>void,RegExp][]=[
 ['overlapping AD and compost demand',p=>{p.allocations.find((a:{linkIndex:number})=>a.linkIndex===7).shares.forEach((s:{partsPerMillion:number})=>s.partsPerMillion=800000);},/exactly 1000000/],
 ['unallocated remainder',p=>{p.allocations[0].shares[0].partsPerMillion=999999;},/exactly 1000000/],
 ['duplicate terminal row',p=>{p.allocations[1]=structuredClone(p.allocations[0]);},/duplicate terminal/],
 ['missing zero terminal',p=>{p.allocations.splice(3,1);},/row count/],
 ['duplicate destination in share',p=>{p.allocations.find((a:{linkIndex:number})=>a.linkIndex===7).shares[1].destinationId='digester';},/duplicate terminal share/],
 ['unknown receiving destination',p=>{p.allocations[0].shares[0].destinationId='missing';},/terminal share/],
 ['fractional integer share',p=>{p.allocations[0].shares[0].partsPerMillion=999999.5;},/terminal share/],
 ['boolean share',p=>{p.allocations[0].shares[0].partsPerMillion=true;},/terminal share/],
 ['zero share instead of explicit route',p=>{p.allocations[0].shares[0].partsPerMillion=0;},/terminal share/],
 ['excess declared capacity',p=>{p.destinations[0].capacityWetTonnesPerDay=2.49;},/capacity exceeded/],
 ['positive feed into zero capacity',p=>{p.destinations[0].capacityWetTonnesPerDay=0;},/capacity exceeded/],
 ['invalid negative capacity',p=>{p.destinations[0].capacityWetTonnesPerDay=-1;},/Invalid intake mass/],
 ['unverified capacity at other boundary',p=>{p.destinations[4].capacityWetTonnesPerDay=100;},/cannot assert facility capacity/],
 ['missing repeat assumption',p=>{p.repeatAssumption=null;},/Explicit declaration/],
 ['repeat assumption on daily-only basis',p=>{p.annualization='DESIGN_DAY_ONLY';},/Daily-only/],
 ['wrong source year',p=>{p.basis.designYear++;},/Stale/],
 ['wrong represented days',p=>{p.basis.representedDays=366;},/Stale/],
 ['fabricated material vector',p=>{p.allocations[0].vector={wetMass:1000};},/Unexpected fields/],
 ['missing provenance',p=>{p.destinations[0].provenance.citation='\u0085\ufeff';},/Explicit declaration/],
 ['duplicate destination',p=>{p.destinations[1].id=p.destinations[0].id;},/Duplicate/],
 ['unused destination',p=>{p.destinations.push({...p.destinations[0],id:'unused'});},/participate/],
];
for(const [name,change,error] of invalid)test('OE210 intake rejects '+name,async()=>{const p=fresh();change(p);await assert.rejects(preview(p),error);});
test('OE210 intake rejects malformed, duplicate-key and underflow plan bytes without result',async()=>{
 for(const b of [new Uint8Array(0),new Uint8Array(512*1024+1),new TextEncoder().encode('{"schema":"a","schema":"b"}'),new TextEncoder().encode('{"capacity":1e-999}'),new TextEncoder().encode('{"capacity":1e999}')])await assert.rejects(previewIntake(source,routing,connected,b));
});
