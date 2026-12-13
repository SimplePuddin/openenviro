import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectOwnedCompost,previewOwnedCompost,previewOwnedBiological} from '../../../tools/facility/owned_compost.mjs';
import {projectSha256} from '../src/projectArchiveFormat.ts';
const read=(n:string)=>new Uint8Array(readFileSync(new URL('../../../data/material/'+n,import.meta.url)));
const files=[read('material-analytic.openenviro'),read('routing-analytic.plan.json'),read('connected-mrf-analytic.plan.json'),read('intake-analytic.plan.json')] as const;
const compost=read('owned-compost-analytic.plan.json'),ad=read('owned-ad-analytic.plan.json');
const bytes=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v));
const parse=(v:Uint8Array)=>JSON.parse(new TextDecoder().decode(v));
const fresh=()=>parse(compost);
const preview=(p=fresh())=>previewOwnedCompost(...files,bytes(p));
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const chemistry=(f:number)=>{const c=.5625*f/12.01,h=.075*f/1.008,o=.475*f/16,n=.0375*f/14.01;return {oxygen:32*(c+(h-3*n)/4-o/2),co2:c*44.01,nh3:n*17.034,water:(h-3*n)/2*18.016,dry:1.25-1.15*f};};
const oracle=(r:Awaited<ReturnType<typeof previewOwnedCompost>>,f=.2,water=.25)=>{
 const x=chemistry(f),l=r.reactionLedger;assert.equal(r.annual,null);assert.equal(r.application,'NOT_APPLIED');assert.equal(r.authenticity,'NOT_ESTABLISHED');assert.equal(r.destination.id,'compost');
 near(r.mix.totalWetMass,2.5+water);near(r.mix.totalWaterMass,1.25+water);near(r.mix.totalDryMass,1.25);near(r.mix.totalCarbonMass,.5625);near(r.mix.totalNitrogenMass,.0375);near(r.mix.moistureFraction,(1.25+water)/(2.5+water));near(r.mix.carbonNitrogenRatio,15);
 near(r.reaction.oxidizedDryMassProxy,1.25*f);near(r.reaction.oxidizedCHONMass,1.15*f);near(r.reaction.oxygenDemand,x.oxygen);near(r.reaction.carbonDioxide,x.co2);near(r.reaction.ammonia,x.nh3);near(r.reaction.netReactionWater,x.water);
 near(l.inputTonnesPerDay,2.5+water+x.oxygen);near(l.outputTonnesPerDay,l.inputTonnesPerDay);near(l.outputs.remainingDryTonnesPerDay,x.dry);near(l.outputs.freeWaterTonnesPerDay,1.25+water+x.water);near(l.massResidualTonnesPerDay,0);near(r.remainingByComponent[1].remainingDryElements.S,.00625);near(r.remainingByComponent[1].remainingDryElements.P,.00625);near(r.remainingByComponent[1].uncharacterizedDryTonnesPerDay,.0875);
 for(const e of ['C','H','O','N','S','P'])near(l.elementInputTonnesPerDay[e],l.elementOutputTonnesPerDay[e]);
 near(r.selectedBoundary.selectedWetTonnesPerDay,100);near(r.selectedBoundary.otherUnprocessedWetTonnesPerDay,97.5);near(r.selectedBoundary.residualTonnesPerDay,0);assert.ok(r.otherUnprocessed.every((x:{id:string})=>x.id!=='compost'));
};
test('OE210 owned compost inspect requires explicit oxidation water air and exact basis',async()=>{const r=await inspectOwnedCompost(...files,'compost');assert.equal(r.status,'PLAN_REQUIRED');assert.equal(r.basis.intakePlanSha256,await projectSha256(files[3]));assert.equal(r.destination.daily.wetMass,2.5);assert.equal(r.planTemplate.water,null);assert.equal(r.planTemplate.air,null);assert.ok(r.planTemplate.oxidation.every((x:{fraction:unknown})=>x.fraction===null));await assert.rejects(preview(r.planTemplate));});
test('OE210 owned compost independent mix and six element CHON reaction oracle',async()=>{const r=await previewOwnedCompost(...files,compost);oracle(r);assert.equal(r.compostPlanSha256,await projectSha256(compost));near(r.reaction.designAirMass,chemistry(.2).oxygen/.2315*2);near(r.reaction.equivalentHourlyAirVolume,chemistry(.2).oxygen/.2315*2/1.204*1000/24);});
test('OE210 owned compost zero oxidation is mixing only with no gas or oxygen',async()=>{const p=fresh();p.oxidation[1].fraction=0;oracle(await preview(p),0);});
test('OE210 owned compost exact biodegradable proxy limit preserves non-CHON dry inventory',async()=>{const p=fresh();p.oxidation[1].fraction=.75;oracle(await preview(p),.75);});
test('OE210 owned compost explicit zero external water preserves original feed',async()=>{const p=fresh();p.water.addedTonnesPerDay=0;oracle(await preview(p),.2,0);});
test('OE210 owned compost actual intake capacity is raw feed not conditioned mass',async()=>{const p=fresh();p.water.addedTonnesPerDay=1;const r=await preview(p);oracle(r,.2,1);assert.equal(r.destination.capacityStatus,'WITHIN_DECLARED_DAILY_LIMIT');assert.ok(r.mix.totalWetMass>r.destination.capacityWetTonnesPerDay);});
test('OE210 owned compost snapshots all five input byte buffers',async()=>{const local=[...files,compost].map(x=>x.slice()) as [Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array];const pending=previewOwnedCompost(...local);local.forEach(x=>x.fill(0));oracle(await pending);});
test('OE210 joint biological preview counts the shared intake only once and closes six elements',async()=>{const r=await previewOwnedBiological(...files,ad,compost),s=r.selectedBoundary;assert.equal(r.schema,'openenviro-owned-biological-report-v1');assert.equal(r.ad.planSha256,await projectSha256(ad));assert.equal(r.compost.planSha256,await projectSha256(compost));assert.equal(r.annual,null);assert.equal(r.application,'NOT_APPLIED');near(r.ad.methaneNm3PerDay,125/180.156*3*22.414);near(s.selectedWetTonnesPerDay,100);near(s.externalWaterTonnesPerDay,.35);near(s.externalConsumedOxygenTonnesPerDay,chemistry(.2).oxygen);near(s.outputs.adReactorTonnesPerDay,2.6);near(s.outputs.compostReactionTonnesPerDay,2.75+chemistry(.2).oxygen);near(s.outputs.pendingTonnesPerDay,95);near(s.inputTonnesPerDay,100+.35+chemistry(.2).oxygen);near(s.outputTonnesPerDay,s.inputTonnesPerDay);near(s.massResidualTonnesPerDay,0);assert.equal(r.otherUnprocessed.length,4);for(const e of ['C','H','O','N','S','P'])near(s.elementInputTonnesPerDay[e],s.elementOutputTonnesPerDay[e]);});
test('OE210 joint biological preview snapshots all six input buffers',async()=>{const local=[...files,ad,compost].map(x=>x.slice()) as [Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array,Uint8Array];const pending=previewOwnedBiological(...local);local.forEach(x=>x.fill(0));near((await pending).selectedBoundary.outputs.pendingTonnesPerDay,95);});
test('OE210 joint biological preview refuses another alternative or duplicate process plan',async()=>{const p=parse(ad);p.basis.intakePlanSha256='0'.repeat(64);await assert.rejects(previewOwnedBiological(...files,bytes(p),compost),/Stale/);await assert.rejects(previewOwnedBiological(...files,compost,compost));});
test('OE210 owned compost stale intake exact bytes refused',async()=>{const i=parse(files[3]);i.repeatAssumption+=' Changed.';await assert.rejects(previewOwnedCompost(files[0],files[1],files[2],bytes(i),compost),/Stale/);});
const invalid:[string,(p:ReturnType<typeof fresh>)=>void,RegExp][]=[
 ['wrong destination',p=>{p.destinationId='digester';},/non-compost/],
 ['fabricated feed',p=>{p.oxidation[1].wetMass=99;},/Unexpected fields/],
 ['fabricated element chemistry',p=>{p.oxidation[1].carbonFraction=.5;},/Unexpected fields/],
 ['second allocation',p=>{p.oxidation[1].routeFraction=.1;},/Unexpected fields/],
 ['missing oxidation declaration',p=>{p.oxidation.pop();},/ordered/],
 ['reordered components',p=>{p.oxidation.reverse();},/order/],
 ['excess biodegradable inventory',p=>{p.oxidation[1].fraction=1;},/biodegradable/],
 ['negative conversion',p=>{p.oxidation[1].fraction=-.1;},/quantity/],
 ['boolean conversion',p=>{p.oxidation[1].fraction=true;},/quantity/],
 ['missing provenance',p=>{p.oxidation[1].source=null;},/Unexpected fields/],
 ['blank provenance',p=>{p.water.source.citation=' ';},/provenance/],
 ['negative water',p=>{p.water.addedTonnesPerDay=-1;},/quantity/],
 ['amendment not in ledger',p=>{p.water.dryAmendmentMass=1;},/Unexpected fields/],
 ['zero air oxygen',p=>{p.air.oxygenMassFraction=0;},/Positive air/],
 ['under one air factor',p=>{p.air.airFactor=.5;},/quantity/],
 ['wrong model version',p=>{p.basis.compostModelFingerprint='sha256:'+'0'.repeat(64);},/Stale/],
 ['annual process extrapolation',p=>{p.annualization='REPEAT_DESIGN_DAY';},/Unexpected fields/],
 ['fabricated product',p=>{p.finishedCompostTonnesPerDay=10;},/Unexpected fields/],
];
for(const [name,edit,error] of invalid)test('OE210 owned compost rejects '+name,async()=>{const p=fresh();edit(p);await assert.rejects(preview(p),error);});
test('OE210 owned compost rejects oversized duplicate nonfinite and erased numeric tokens',async()=>{for(const v of [new Uint8Array(524289),new TextEncoder().encode('{"schema":"a","schema":"b"}'),new TextEncoder().encode('{"x":1e999}'),new TextEncoder().encode('{"x":1e-999}')])await assert.rejects(previewOwnedCompost(...files,v));});
