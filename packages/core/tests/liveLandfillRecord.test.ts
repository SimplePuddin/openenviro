import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captureLiveLandfill} from '../src/liveLandfillRecord.ts';
import {encodeLiveLandfillHtml,encodeLiveLandfillJson} from '../src/liveLandfillEncoding.ts';
import {projectLandfillSchedule} from '../src/landfillWaste.ts';
import {calculateLandfillCapacitySchedule} from '../src/landfillCapacity.ts';
import type {LandfillScenarioInput} from '../src/landfillScenario.ts';
import type {LandfillCalculation} from '../src/liveLandfillRecord.ts';
// Independent baseline fixture using the exact annual-waste and capacity engines; geometry is the analytical reference.
const sample=():LandfillScenarioInput=>({projection:{baseYear:2025,basePopulation:1123693,annualPopulationGrowth:.016471447950239335,startYear:2031,endYear:2060,baseWasteRate:1.1,annualWasteRateGrowth:0,recyclingFraction:.3,compostFractionOfResidual:.5,compostRejectFraction:0,daysInYear:365},compactedDensity:.8,coverFraction:.2,reserveFraction:.2,geometry:{baseLength:1040,baseWidth:720,height:20,sideSlope:3,supportAreaFraction:.25},sizingMode:'manual',aspectRatio:1040/720,dimensionIncrement:10,maxSiteArea:1000000,liftHeight:2,yearsPerPhase:10,stress:{compactedDensity:.7,coverFraction:.2,compostRejectFraction:.1,annualPopulationGrowth:.016471447950239335}});
function baseline(input:LandfillScenarioInput) {
 const waste=projectLandfillSchedule(input.projection),g=input.geometry;
 const topL=g.baseLength-2*g.height*g.sideSlope,topW=g.baseWidth-2*g.height*g.sideSlope;
 const grossVolume=g.height/6*(g.baseLength*g.baseWidth+4*((g.baseLength+topL)/2)*((g.baseWidth+topW)/2)+topL*topW);
 const capacity=calculateLandfillCapacitySchedule(waste.rows.map(r=>({year:r.year,annualLandfill:r.annualLandfill,compactedDensity:input.compactedDensity,coverFractionOfWasteVolume:input.coverFraction})),{reserveFraction:input.reserveFraction,availableAirspace:grossVolume});
 const totalSiteArea=g.baseLength*g.baseWidth*(1+(g.supportAreaFraction??0));
 // The capture adapter consumes only these actual result fields. Full scenario integration is tested separately.
 return {capacity,waste,geometry:{...g,grossVolume},totalSiteArea,siteAreaAdequate:totalSiteArea<=(input.maxSiteArea??0)} as LandfillCalculation;
}
const near=(a:number,b:number,abs=1e-6)=>assert.ok(Math.abs(a-b)<=abs,`${a} != ${b}`);
const record=(density=.8)=>{const i=sample();i.compactedDensity=density;return captureLiveLandfill(i,baseline(i),'manual')};
test('PR01 density 0.6 creates the documented reversal',()=>{const a=record(.8),b=record(.6);assert.equal(a.summary.grossVolume,12960000);near(a.summary.occupiedVolume,10032251,1);near(b.summary.occupiedVolume,13376335,1);assert.equal(a.summary.capacityAdequate,true);assert.equal(b.summary.capacityAdequate,false);assert.equal(b.summary.targetAdequate,false);near(a.summary.totalLandfillMass,b.summary.totalLandfillMass);});
test('PR01 the same current snapshot drives JSON and HTML',()=>{const r=record(.6),j=JSON.parse(encodeLiveLandfillJson(r)),html=encodeLiveLandfillHtml(r);assert.deepEqual(j,r);assert.ok(html.includes(String(j.summary.occupiedVolume)));assert.ok(html.includes('Geometric capacity adequate</th><td>No'));assert.ok(html.includes('compactedDensity'));assert.ok(html.includes('default-src'));});
test('PR01 record includes effective values, units and explicit scope',()=>{const r=record(.6);assert.equal(r.modelVersion,'landfill-planning-v1');assert.equal(r.schemaVersion,1);assert.equal(r.input.compactedDensity,.6);assert.equal(r.input.coverFraction,.2);assert.equal(r.units.volume,'m3');assert.ok(r.scope.includes('Not the shared fixed-reference report'));assert.ok(r.scope.includes('gas'));});
test('PR01 30 annual rows reconcile to final cumulative occupied volume',()=>{const r=record(.6);assert.equal(r.annual.length,30);assert.equal(r.annual[0].year,2031);assert.equal(r.annual.at(-1)?.year,2060);assert.equal(r.annual.at(-1)?.cumulativeOccupiedVolume,r.summary.occupiedVolume);near(r.annual.reduce((a,x)=>a+x.annualLandfill,0),r.summary.totalLandfillMass);});
test('PR01 reserve allowance is distinct from occupied capacity',()=>{const r=record(.8);near(r.summary.targetAirspace,r.summary.occupiedVolume*1.2);assert.equal(r.summary.capacityAdequate,true);assert.equal(r.summary.targetAdequate,true);});
test('PR01 input and result aliases do not alter captured records',()=>{const input=sample(),result=baseline(input),r=captureLiveLandfill(input,result,'connected-city'),before=encodeLiveLandfillJson(r);input.projection.basePopulation=2;result.capacity.rows[0].annualLandfill=0;assert.equal(encodeLiveLandfillJson(r),before);assert.equal(r.projectionSource,'connected-city');});
test('PR01 invalid nonfinite record is refused',()=>{const i=sample(),r=baseline(i);r.capacity.occupiedVolume=Infinity;assert.throws(()=>captureLiveLandfill(i,r,'manual'),RangeError);});
test('PR01 invalid source is refused',()=>assert.throws(()=>captureLiveLandfill(sample(),baseline(sample()),'unknown' as never),RangeError));
test('PR01 HTML output safely escapes record text',()=>{const r=record();r.limitations.push('<script>alert(1)</script>');const s=encodeLiveLandfillHtml(r);assert.ok(!s.includes('<script>'));assert.ok(s.includes('&lt;script&gt;'));});
test('PR01 outputs are deterministic for identical current inputs',()=>{assert.equal(encodeLiveLandfillJson(record()),encodeLiveLandfillJson(record()));assert.equal(encodeLiveLandfillHtml(record()),encodeLiveLandfillHtml(record()));});
