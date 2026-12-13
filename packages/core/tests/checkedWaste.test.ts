import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyWaste} from '../src/waste.ts';
import {projectLandfillSchedule,type LandfillProjectionInput} from '../src/landfillWaste.ts';
import {CHECKED_WASTE_VERSION,checkedDailyWaste,projectCheckedLandfillSchedule,WasteNumericRangeError} from '../src/checkedWaste.ts';
import {replayKernelProject} from '../src/projectDependency.ts';
import {replayProjectDocument} from '../src/projectReplay.ts';
import {projectDocumentFromDraft,editProjectDocument} from '../src/projectSchema.ts';
import {syntheticProjectDraft,previewProjectDraft,editProjectParameter} from '../src/projectStarter.ts';
const min=Number.MIN_VALUE;
const base:LandfillProjectionInput={baseYear:2020,startYear:2020,endYear:2020,basePopulation:500000,annualPopulationGrowth:0,baseWasteRate:1.2,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.25,daysInYear:365};
const project=(edits:Partial<LandfillProjectionInput>)=>projectCheckedLandfillSchedule({...base,...edits});
const refused=(f:()=>unknown,field:string)=>assert.throws(f,(e:unknown)=>e instanceof WasteNumericRangeError&&e.field===field&&e.code==='NUMERIC_RANGE');
test('OE120 checked waste v2 retains ordinary v1 result and independent units',()=>{
 assert.equal(CHECKED_WASTE_VERSION,2);assert.equal(checkedDailyWaste(500000,1.2),600);
 for(const p of [0,1,123.45,500000,1e12])for(const w of [0,.001,1.2345678901234567,2])assert.equal(checkedDailyWaste(p,w),dailyWaste(p,w));
});
test('OE120 checked waste direct refuses nonfinite historical output',()=>{
 assert.equal(dailyWaste(1e308,1e308),Infinity);refused(()=>checkedDailyWaste(1e308,1e308),'dailyWaste');
 // Even mathematically finite results can have an overflowing intermediate. No hidden rescaling.
 refused(()=>checkedDailyWaste(Number.MAX_VALUE,2),'dailyWaste');
});
test('OE120 checked waste direct distinguishes real zero from lost positive output',()=>{
 assert.equal(dailyWaste(min,1),0);refused(()=>checkedDailyWaste(min,1),'dailyWaste');
 assert.equal(checkedDailyWaste(0,Number.MAX_VALUE),0);assert.equal(checkedDailyWaste(Number.MAX_VALUE,-0),0);assert.equal(checkedDailyWaste(1000,min),min);
});
test('OE120 checked waste direct retains invalid input rejection',()=>{
 for(const p of [-1,NaN,Infinity,'1',true,null])assert.throws(()=>checkedDailyWaste(p as number,1),RangeError);
 for(const w of [-1,NaN,Infinity,'1',true,null])assert.throws(()=>checkedDailyWaste(1,w as number),RangeError);
});
test('OE120 checked annual independent mass ledger and old numerical bits',()=>{
 const result=project({}),r=result.rows[0];assert.deepEqual(result,projectLandfillSchedule(base));
 assert.equal(r.dailyGenerated,600);assert.equal(r.dailyRecycled,120);assert.equal(r.dailyCompostFeed,240);assert.equal(r.dailyCompostReject,60);assert.equal(r.dailyCompostRetained,180);assert.equal(r.dailyLandfill,300);assert.equal(r.annualLandfill,109500);assert.equal(r.annualMassBalanceError,0);
 assert.equal(r.annualRecycled+r.annualCompostRetained+r.annualLandfill,r.annualGenerated);
});
test('OE120 checked annual zero base and minus-one growth remain physical zeros',()=>{
 for(const edits of [{basePopulation:0,annualPopulationGrowth:Number.MAX_VALUE},{baseWasteRate:0,annualWasteRateGrowth:Number.MAX_VALUE},{annualPopulationGrowth:-1},{annualWasteRateGrowth:-1}]){
  const input={...base,...edits,endYear:2022};const result=projectCheckedLandfillSchedule(input);assert.deepEqual(result,projectLandfillSchedule(input));assert.equal(result.rows[2].dailyGenerated,0);
 }
 const atBase=project({annualPopulationGrowth:-1,annualWasteRateGrowth:-1});assert.equal(atBase.rows[0].dailyGenerated,600);
 for(const fractions of [{recyclingFraction:1},{compostFractionOfResidual:0},{compostFractionOfResidual:1,compostRejectFraction:0},{compostFractionOfResidual:1,compostRejectFraction:1}])assert.deepEqual(project(fractions),projectLandfillSchedule({...base,...fractions}));
});
const extremeCases:[string,Partial<LandfillProjectionInput>,string][]=[
 ['population projection',{basePopulation:min,baseWasteRate:1000,annualPopulationGrowth:-.5,startYear:2021,endYear:2021},'2021.population'],
 ['waste-rate projection',{baseWasteRate:min,annualWasteRateGrowth:-.5,startYear:2021,endYear:2021},'2021.wasteRate'],
 ['generation unit scaling',{baseWasteRate:min},'2020.dailyGenerated'],
 ['recycled stream',{basePopulation:1,baseWasteRate:1,recyclingFraction:min},'2020.dailyRecycled'],
 ['compost feed',{basePopulation:1,baseWasteRate:1,recyclingFraction:0,compostFractionOfResidual:min},'2020.dailyCompostFeed'],
 ['compost reject',{basePopulation:1,baseWasteRate:1,recyclingFraction:0,compostFractionOfResidual:1,compostRejectFraction:min},'2020.dailyCompostReject'],
 ['residual cancellation',{basePopulation:1,baseWasteRate:min*1000,recyclingFraction:1-Number.EPSILON/2},'2020.dailyResidual'],
 ['direct-landfill cancellation',{basePopulation:1,baseWasteRate:min*1000,recyclingFraction:0,compostFractionOfResidual:1-Number.EPSILON/2,compostRejectFraction:0},'2020.dailyDirectLandfill'],
 ['retained compost cancellation',{basePopulation:1,baseWasteRate:min*1000,recyclingFraction:0,compostFractionOfResidual:1,compostRejectFraction:1-Number.EPSILON/2},'2020.dailyCompostRetained'],
 ['effective fraction',{basePopulation:1e307,baseWasteRate:1000,recyclingFraction:1-Number.EPSILON/2,compostFractionOfResidual:1,compostRejectFraction:min,daysInYear:1},'2020.effectiveLandfillFraction'],
];
for(const [name,edits,field] of extremeCases)test('OE120 checked annual refuses lost positive '+name,()=>{
 const legacy=projectLandfillSchedule({...base,...edits});const [year,key]=field.split('.');assert.equal(legacy.rows.find(r=>r.year===Number(year))![key as keyof typeof legacy.rows[number]],0);refused(()=>project(edits),field);
});
test('OE120 checked annual legacy finite range and schedule checks remain active',()=>{
 assert.throws(()=>project({basePopulation:Number.MAX_VALUE,baseWasteRate:1000}),RangeError);
 assert.throws(()=>project({endYear:2019}),RangeError);assert.throws(()=>project({recyclingFraction:1.1}),RangeError);assert.throws(()=>project({daysInYear:0}),RangeError);
});
test('OE120 checked live project refuses historical lost flow without invalidating archive replay',()=>{
 const original=projectDocumentFromDraft(syntheticProjectDraft('medium','checked-waste')),previous=replayKernelProject(original);assert.equal(previous.status,'READY');
 const invalid=editProjectDocument(original,{baseWasteRate:min});assert.equal(replayProjectDocument(invalid).status,'READY');
 const blocked=replayKernelProject(invalid,previous);assert.equal(blocked.status,'INVALID');assert.equal(blocked.annual,null);assert.equal(blocked.summary,null);assert.equal(blocked.labInputs,null);assert.equal(blocked.scenario,null);
 const restored=replayKernelProject(original,blocked);assert.equal(restored.status,'READY');assert.deepEqual(restored.modelRun.reused,[]);assert.deepEqual(restored,replayProjectDocument(original));
});
test('OE120 checked guided project refuses positive numerical loss before application',()=>{
 const draft=syntheticProjectDraft('medium','checked-guided');assert.equal(previewProjectDraft(draft).status,'READY');
 const invalid=previewProjectDraft(editProjectParameter(draft,'baseWasteRate',min));assert.equal(invalid.status,'INVALID');assert.equal(invalid.summary,null);assert.equal(invalid.scenario,null);assert.deepEqual(invalid.issues,[{field:'projection',code:'CALCULATION'}]);
 const zero=previewProjectDraft(editProjectParameter(draft,'baseWasteRate',0));assert.equal(zero.status,'READY');assert.equal(zero.summary?.dailyGenerated,0);
});
