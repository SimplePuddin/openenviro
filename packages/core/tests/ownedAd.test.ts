import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectOwnedAd,previewOwnedAd} from '../../../tools/facility/owned_ad.mjs';
import {projectSha256} from '../src/projectArchiveFormat.ts';
const read=(n:string)=>new Uint8Array(readFileSync(new URL('../../../data/material/'+n,import.meta.url)));
const files=[read('material-analytic.openenviro'),read('routing-analytic.plan.json'),read('connected-mrf-analytic.plan.json'),read('intake-analytic.plan.json')] as const;
const plan=read('owned-ad-analytic.plan.json');
const bytes=(x:unknown)=>new TextEncoder().encode(JSON.stringify(x));
const fresh=()=>JSON.parse(new TextDecoder().decode(plan));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=Math.max(1e-7,1e-10*Math.abs(b)),`${a} != ${b}`);
const preview=(p=fresh())=>previewOwnedAd(...files,bytes(p));
const cysteine=()=>{const p=fresh();p.declarations[1].volatileFractionOfSolids=.02;p.declarations[1].degradableFractionOfVs=.4;p.declarations[1].substrate={C:36.03/121.156,H:7.056/121.156,O:32/121.156,N:14.01/121.156,S:32.06/121.156};p.settings.ammoniaRetainedFraction=.7;p.settings.sulfideRetainedFraction=.25;return p;};
test('OE210 owned AD inspect binds exact intake and requires explicit chemistry and settings',async()=>{const t=await inspectOwnedAd(...files,'digester');assert.equal(t.status,'PLAN_REQUIRED');assert.equal(t.basis.intakePlanSha256,await projectSha256(files[3]));assert.equal(t.destination.daily.wetMass,2.5);assert.equal(t.planTemplate.settings,null);assert.ok(t.planTemplate.declarations.every((x:{substrate:unknown})=>x.substrate===null));await assert.rejects(preview(t.planTemplate));});
test('OE210 owned AD independent glucose reaction and selected boundary oracle',async()=>{const r=await previewOwnedAd(...files,plan);const f=r.result.feedTotals,g=r.result.gas,l=r.reactorLedger;assert.equal(r.application,'NOT_APPLIED');assert.equal(r.authenticity,'NOT_ESTABLISHED');assert.equal(r.annual,null);assert.equal(r.adPlanSha256,await projectSha256(plan));near(f.wetKgPerDay,2500);near(f.structuralSolidsKgPerDay,1250);near(f.eligibleVsKgPerDay,250);near(f.convertedVsKgPerDay,125);near(g.methaneNm3PerDay,125/180.156*3*22.414);near(g.carbonDioxideNm3PerDay,g.methaneNm3PerDay);near(g.reactionWaterKgPerDay,0);near(l.inputKgPerDay,2600);near(l.outputKgPerDay,2600);near(l.outputs.digestateKgPerDay,2475);near(r.selectedBoundary.selectedWetKgPerDay,100000);near(r.selectedBoundary.otherUnprocessedWetKgPerDay,97500);near(r.selectedBoundary.residualKgPerDay,0);near(r.residualByComponent[1].residualStructuralElementKgPerDay.P,6.25);for(const e of ['C','H','O','N','S','P'])near(l.elementInputKgPerDay[e],l.elementOutputKgPerDay[e]);});
test('OE210 owned AD cysteine independent nitrogen sulfur water and gas stoichiometry',async()=>{const r=await preview(cysteine()),g=r.result.gas,z=r.result.digestate,k=5/121.156;near(r.result.feedTotals.convertedVsKgPerDay,5);near(g.methaneNm3PerDay,1.25*k*22.414);near(g.carbonDioxideNm3PerDay,1.75*k*22.414);near(g.reactionWaterKgPerDay,1.5*k*18.016);near(g.ammoniaEquivalentKgPerDay,k*17.034);near(g.sulfideEquivalentKgPerDay,k*34.076);near(z.separateAmmoniaEquivalentKgPerDay,g.ammoniaEquivalentKgPerDay*.3);near(z.separateSulfideEquivalentKgPerDay,g.sulfideEquivalentKgPerDay*.75);near(r.reactorLedger.massResidualKgPerDay,0);});
test('OE210 owned AD zero conversion retains all original structural solids without gas',async()=>{const p=fresh();p.declarations[1].conversionFraction=0;const r=await preview(p);near(r.result.gas.methaneNm3PerDay,0);near(r.result.digestate.wetKgPerDay,2600);near(r.residualByComponent[1].residualStructuralKgPerDay,1250);});
test('OE210 owned AD no declared intake capacity remains unknown',async()=>{const i=JSON.parse(new TextDecoder().decode(files[3]));i.destinations[0].capacityWetTonnesPerDay=null;const ib=bytes(i);const p=fresh();p.basis=(await inspectOwnedAd(...files.slice(0,3) as [Uint8Array,Uint8Array,Uint8Array],ib,'digester')).basis;const r=await previewOwnedAd(files[0],files[1],files[2],ib,bytes(p));assert.equal(r.destination.capacityStatus,'NOT_DECLARED');});
test('OE210 owned AD snapshots all five buffers before replay',async()=>{const local=[...files,plan].map(x=>x.slice()) as [Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array];const pending=previewOwnedAd(...local);local.forEach(x=>x.fill(0));near((await pending).result.feedTotals.wetKgPerDay,2500);});
test('OE210 owned AD stale byte identity cannot reuse a changed intake plan',async()=>{const i=JSON.parse(new TextDecoder().decode(files[3]));i.repeatAssumption+=' Changed declaration.';await assert.rejects(previewOwnedAd(files[0],files[1],files[2],bytes(i),plan),/Stale/);});
const invalid:[string,(p:ReturnType<typeof fresh>)=>void,RegExp][]=[
 ['non-AD destination',p=>{p.destinationId='compost';},/non-AD/],
 ['missing destination',p=>{p.destinationId='unknown';},/non-AD/],
 ['forged owned wet feed',p=>{p.declarations[1].wetKgPerDay=999999;},/Unexpected fields/],
 ['second allocation fraction',p=>{p.declarations[1].routeFraction=1;},/Unexpected fields/],
 ['wrong component order',p=>{p.declarations.reverse();},/order/],
 ['missing component',p=>{p.declarations.pop();},/ordered/],
 ['duplicate component',p=>{p.declarations[1].id=p.declarations[0].id;},/order/],
 ['excess biodegradable inventory',p=>{p.declarations[1].volatileFractionOfSolids=1;p.declarations[1].degradableFractionOfVs=1;},/biodegradable/],
 ['excess owned sulfur inventory',p=>{p.declarations[1].substrate={C:.4,H:.05,O:.15,N:0,S:.4};},/element inventory/],
 ['unsupported phosphorus substrate',p=>{p.declarations[1].substrate.P=.01;},/Unexpected fields/],
 ['incomplete substrate',p=>{delete p.declarations[1].substrate.N;},/Unexpected fields/],
 ['bad substrate sum',p=>{p.declarations[1].substrate.C=.5;},/sum/],
 ['negative conversion',p=>{p.declarations[1].conversionFraction=-.1;},/Invalid AD fraction/],
 ['boolean VS',p=>{p.declarations[1].volatileFractionOfSolids=true;},/Invalid AD fraction/],
 ['missing source',p=>{p.declarations[1].source=null;},/exact fields/],
 ['fabricated feeds',p=>{p.settings.feeds=[];},/fabricated feeds/],
 ['negative external water',p=>{p.settings.addedWaterKgPerDay=-1;},/outside bounds/],
 ['unverified chemistry version',p=>{p.basis.adModelFingerprint='sha256:'+'0'.repeat(64);},/Stale/],
 ['fabricated result',p=>{p.result={};},/Unexpected fields/],
 ['annual process override',p=>{p.annualization='REPEAT_DESIGN_DAY';},/Unexpected fields/],
];
for(const [name,change,error] of invalid)test('OE210 owned AD rejects '+name,async()=>{const p=fresh();change(p);await assert.rejects(preview(p),error);});
test('OE210 owned AD refuses duplicate keys underflow oversized or nonfinite plans',async()=>{for(const b of [new Uint8Array(524289),new TextEncoder().encode('{"schema":"a","schema":"b"}'),new TextEncoder().encode('{"x":1e-999}'),new TextEncoder().encode('{"x":1e999}')])await assert.rejects(previewOwnedAd(...files,b));});
