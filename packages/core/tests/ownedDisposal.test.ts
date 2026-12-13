import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectOwnedDisposal,previewOwnedDisposal} from '../../../tools/facility/owned_disposal.mjs';
import {projectSha256} from '../src/projectArchiveFormat.ts';
const read=(n:string)=>new Uint8Array(readFileSync(new URL('../../../data/material/'+n,import.meta.url)));
const files=[read('material-analytic.openenviro'),read('routing-analytic.plan.json'),read('connected-mrf-analytic.plan.json'),read('intake-analytic.plan.json')] as const;
const plan=read('owned-disposal-analytic.plan.json'),ad=read('owned-ad-analytic.plan.json'),compost=read('owned-compost-analytic.plan.json');
const bytes=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v));
const parse=(v:Uint8Array)=>JSON.parse(new TextDecoder().decode(v));
const fresh=()=>parse(plan),preview=(p=fresh())=>previewOwnedDisposal(...files,bytes(p));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),`${a} != ${b}`);
// Independent complete oxidation calculation on the analytic allocated tonnes/day.
const oxygen=32*(3.69/12.01+.516/1.008/4+.043/32.06-3.16/32);
const air=(oxygen*1.5)*(1+79/21*28.02/32),energy=(8600*16-5900*2.442)/3.6;
const compO2=32*(.5625*.2/12.01+(.075*.2/1.008-3*.0375*.2/14.01)/4-.475*.2/32);
const check=(r:Awaited<ReturnType<typeof previewOwnedDisposal>>,joint=false)=>{
 assert.equal(r.status,'PREVIEW');assert.equal(r.application,'NOT_APPLIED');assert.equal(r.annualProcess,null);assert.equal(r.authenticity,'NOT_ESTABLISHED');
 const t=r.thermal,l=r.landfill,s=r.selectedBoundary;near(t.feed.wetKgPerDay,14500);near(t.result.throughput.processedWetKgPerDay,14500);near(t.result.combustion.theoreticalOxygenKgPerDay,oxygen*1000);near(t.ledger.externalDryAirTonnesPerDay,air);near(t.ledger.inertAshTonnesPerDay,1.005);near(t.ledger.phosphorusInAshTonnesPerDay,.043);near(t.ledger.outputs.bottomAshTonnesPerDay,.804);near(t.ledger.outputs.capturedDryAshTonnesPerDay,.1809);near(t.ledger.outputs.stackDustTonnesPerDay,.0201);near(t.result.energy.wasteKwhPerDay,energy);near(t.result.energy.netElectricKwhPerDay,energy*.8*.3-100);near(t.result.energy.usefulHeatKwhPerDay,energy*.8*.5*.8);near(t.ledger.outputTonnesPerDay,14.5+air);near(l.directStoredDaily.wetMass,34.5);near(l.annualAirspace.totalLandfillMass,34.5*365);near(l.annualAirspace.wasteVolume,34.5*365/.8);near(l.annualAirspace.occupiedVolume,34.5*365/.8*1.15);near(l.annualAirspace.targetAirspace,34.5*365/.8*1.15*1.1);near(l.annualAirspace.targetAirspaceMargin,20000-34.5*365/.8*1.15*1.1);
 near(s.selectedWetTonnesPerDay,100);near(s.outputs.pendingTonnesPerDay,joint?46:51);near(s.inputTonnesPerDay,100+air+(joint?.35+compO2:0));near(s.outputTonnesPerDay,s.inputTonnesPerDay);near(s.massResidualTonnesPerDay,0);for(const e of ['C','H','O','N','S','P']){near(t.ledger.elementInputTonnesPerDay[e],t.ledger.elementOutputTonnesPerDay[e]);near(s.elementInputTonnesPerDay[e],s.elementOutputTonnesPerDay[e]);}
};
test('OE210 disposal inspect template is incomplete and exact source bound',async()=>{const r=await inspectOwnedDisposal(...files,'thermal','landfill');assert.equal(r.basis.intakePlanSha256,await projectSha256(files[3]));assert.equal(r.planTemplate.thermal.ashPolicy,null);assert.equal(r.planTemplate.landfill,null);await assert.rejects(preview(r.planTemplate));});
test('OE210 disposal independent oxidation energy and represented landfill volume oracle',async()=>{const r=await previewOwnedDisposal(...files,plan);check(r);assert.equal(r.disposalPlanSha256,await projectSha256(plan));assert.equal(r.landfill.annualAirspace.targetAdequate,true);assert.equal(r.biological,null);});
test('OE210 four process boundary consumes each owned intake exactly once',async()=>{const r=await previewOwnedDisposal(...files,plan,ad,compost);check(r,true);assert.equal(r.scope,'PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY');assert.equal(r.biological.ad.planSha256,await projectSha256(ad));assert.equal(r.biological.compost.planSha256,await projectSha256(compost));assert.deepEqual(r.otherUnprocessed.map((x:{id:string})=>x.id),['external','unresolved']);near(r.selectedBoundary.outputs.adReactorTonnesPerDay,2.6);near(r.selectedBoundary.outputs.compostReactionTonnesPerDay,2.75+compO2);});
test('OE210 disposal zero heating value records deficit without invented fuel',async()=>{const p=fresh();p.thermal.heatingValue.mjPerKg=0;const r=await preview(p);assert.equal(r.thermal.result.energy.thresholdStatus,'BELOW_DECLARED_MINIMUM');near(r.thermal.result.energy.thermalDeficitKwhPerDay,5900*2.442/3.6);near(r.thermal.result.energy.auxFuelKwhPerDay,0);near(r.thermal.result.energy.netElectricKwhPerDay,-100);});
test('OE210 disposal insufficient declared landfill airspace is visible not silently changed',async()=>{const p=fresh();p.landfill.availableAirspace=18000;const r=await preview(p);assert.equal(r.landfill.annualAirspace.capacityAdequate,false);assert.equal(r.landfill.annualAirspace.targetAdequate,false);near(r.landfill.annualAirspace.occupiedAirspaceMargin,18000-34.5*365/.8*1.15);});
test('OE210 disposal absent available airspace is unknown not zero',async()=>{const p=fresh();p.landfill.availableAirspace=null;const r=await preview(p);assert.equal(r.landfill.annualAirspace.capacityAdequate,null);assert.equal(r.landfill.annualAirspace.targetAdequate,null);});
test('OE210 disposal design day only retains stored mass without annual volume',async()=>{const i=parse(files[3]);i.annualization='DESIGN_DAY_ONLY';i.repeatAssumption=null;const raw=bytes(i);const p=fresh();p.basis.intakePlanSha256=await projectSha256(raw);const r=await previewOwnedDisposal(files[0],files[1],files[2],raw,bytes(p));assert.equal(r.landfill.annualAirspace,null);assert.equal(r.landfill.annualAirspaceStatus,'REPEAT_ASSUMPTION_REQUIRED');near(r.landfill.directStoredDaily.wetMass,34.5);});
test('OE210 disposal zero cover and reserve remain explicit',async()=>{const p=fresh();p.landfill.coverFractionOfWasteVolume=0;p.landfill.reserveFraction=0;const r=await preview(p);near(r.landfill.annualAirspace.targetAirspace,34.5*365/.8);near(r.landfill.annualAirspace.coverVolume,0);});
test('OE210 disposal snapshots every exact input before asynchronous replay',async()=>{const local=[...files,plan,ad,compost].map(x=>x.slice()) as [Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array];const promise=previewOwnedDisposal(...local);local.forEach(x=>x.fill(0));check(await promise,true);});
test('OE210 disposal rejects a single biological plan and stale joint plan',async()=>{await assert.rejects(previewOwnedDisposal(...files,plan,ad),/Both biological/);const p=parse(ad);p.basis.intakePlanSha256='0'.repeat(64);await assert.rejects(previewOwnedDisposal(...files,plan,bytes(p),compost),/Stale/);});
test('OE210 disposal rejects changed exact intake bytes',async()=>{const raw=new Uint8Array([...files[3],10]);await assert.rejects(previewOwnedDisposal(files[0],files[1],files[2],raw,plan),/Stale/);});
const bad:[string,(p:ReturnType<typeof fresh>)=>void,RegExp][]=[
 ['stale model',p=>{p.basis.disposalModelFingerprint='sha256:'+'0'.repeat(64);},/Stale/],
 ['wrong thermal destination',p=>{p.thermalDestinationId='digester';},/wrong owned THERMAL/],
 ['wrong landfill destination',p=>{p.landfillDestinationId='thermal';},/wrong owned LANDFILL/],
 ['unowned wet mass',p=>{p.thermal.wetMass=50;},/Unexpected fields/],
 ['unowned chemistry',p=>{p.thermal.dry={C:1};},/Unexpected fields/],
 ['missing inert policy',p=>{p.thermal.ashPolicy=null;},/screening assumption/],
 ['invented fuel',p=>{p.thermal.operation.auxiliaryFuel={};},/Unexpected fields/],
 ['invented reagent',p=>{p.thermal.operation.calciumHydroxideKgPerDay=10;},/Unexpected fields/],
 ['insufficient process capacity',p=>{p.thermal.operation.capacityKgPerHour=10;},/throughput below/],
 ['invalid energy fraction',p=>{p.thermal.operation.electricFractionOfRecovered=.9;},/energy fractions/],
 ['invalid fossil fraction',p=>{p.thermal.fossilCarbonFraction=2;},/outside bounds/],
 ['missing source',p=>{p.thermal.source=null;},/Unexpected fields/],
 ['invalid density',p=>{p.landfill.compactedDensity=0;},/Invalid disposal/],
 ['negative reserve',p=>{p.landfill.reserveFraction=-1;},/Invalid disposal/],
 ['fabricated annual mass',p=>{p.landfill.annualLandfill=1000;},/Unexpected fields/],
 ['output rerouting',p=>{p.landfill.includeAsh=true;},/Unexpected fields/],
 ['boolean revision',p=>{p.basis.projectRevision=true;},/Stale/],
];
for(const [name,edit,error] of bad)test('OE210 disposal refuses '+name,async()=>{const p=fresh();edit(p);await assert.rejects(preview(p),error);});
