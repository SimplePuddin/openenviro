import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLandfillProjectionBasis } from '../src/landfillProjectionLink.ts';
import type { WasteProjectionSnapshot } from '../src/landfillProjectionLink.ts';
import { calculateLandfillScenario, sakaryaLandfillScenario } from '../src/landfillScenario.ts';
import { projectLandfillSchedule } from '../src/landfillWaste.ts';
const manual = {baseYear:'2025',population:'1123693',wasteRate:'1.1',recycling:'30',compost:'50'};
const snap = {population:1000000,wasteRate:1,recyclingFraction:.3,compostFractionOfResidual:.5};
const link = (s: WasteProjectionSnapshot | null = snap, year='2031') => resolveLandfillProjectionBasis('waste-lab',manual,s,year);
const close=(a:number,b:number,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,`Expected ${b}, received ${a}`);
function scenario(s:WasteProjectionSnapshot = snap,year='2031') {
  const i=sakaryaLandfillScenario();
  i.projection={...i.projection,...link(s,year),annualPopulationGrowth:0};
  i.stress.annualPopulationGrowth=0;
  return i;
}
test('Manual mode ignores invalid or missing linked inputs',()=>{
  const a=resolveLandfillProjectionBasis('manual',manual,null,'');
  assert.deepEqual(a,resolveLandfillProjectionBasis('manual',manual,{...snap,population:NaN},'bad'));
  assert.deepEqual(a,{baseYear:2025,basePopulation:1123693,baseWasteRate:1.1,recyclingFraction:.3,compostFractionOfResidual:.5});
});
test('Linked mode transfers population, rate and both allocation fractions',()=>assert.deepEqual(link(),{baseYear:2031,basePopulation:1000000,baseWasteRate:1,recyclingFraction:.3,compostFractionOfResidual:.5}));
test('Invalid manual drafts do not prevent linked operation',()=>assert.deepEqual(resolveLandfillProjectionBasis('waste-lab',{baseYear:'',population:'bad',wasteRate:'',recycling:'999',compost:'-1'},snap,'2031'),link()));
test('Reference year must be explicitly supplied',()=>{for(const y of ['', ' ', 'NaN', '2031.5','0','10000']) assert.throws(()=>link(snap,y),RangeError)});
test('Invalid Waste Lab inputs cannot retain a stale projection',()=>assert.throws(()=>link(null),RangeError));
test('Invalid linked values are rejected',()=>{for(const p of [{population:-1},{population:Infinity},{wasteRate:-1},{wasteRate:NaN},{recyclingFraction:1.01},{compostFractionOfResidual:-.01}])assert.throws(()=>link({...snap,...p}),RangeError)});
test('Invalid manual inputs and unknown source are rejected',()=>{assert.throws(()=>resolveLandfillProjectionBasis('manual',{...manual,population:''},snap,'2031'),RangeError);assert.throws(()=>resolveLandfillProjectionBasis('manual',{...manual,recycling:'101'},snap,'2031'),RangeError);assert.throws(()=>resolveLandfillProjectionBasis('other' as never,manual,snap,'2031'),RangeError)});
test('Zero growth produces a constant annual landfill schedule',()=>{const r=calculateLandfillScenario(scenario());assert.equal(r.waste.rows[0].dailyLandfill,350);assert.equal(r.waste.totalLandfillMass,3832500);close(r.capacity.occupiedVolume,5748750)});
test('Recycling and compost sensitivity use the correct sequential fractions',()=>{for(const [s,expected] of [[{...snap,recyclingFraction:.5},250],[{...snap,compostFractionOfResidual:.25},525]] as const){const r=calculateLandfillScenario(scenario(s));close(r.waste.rows[0].dailyLandfill,expected);close(r.waste.totalLandfillMass,expected*365*30)}});
test('Full recycling or zero population yields zero demand and no automatic mound',()=>{for(const s of [{...snap,recyclingFraction:1},{...snap,population:0}]){const i=scenario(s);i.sizingMode='automatic';const r=calculateLandfillScenario(i);assert.equal(r.waste.totalLandfillMass,0);assert.equal(r.geometry,null)}});
test('Compost rejects are additional landfill input, not a second copy of allocated waste',()=>{const i=scenario();i.projection.compostRejectFraction=.1;const r=calculateLandfillScenario(i);close(r.waste.rows[0].dailyLandfill,385);close(r.waste.rows[0].dailyCompostReject,35);close(r.waste.massBalanceError,0)});
test('Explicit reference year avoids re-projecting a future population as a historical value',()=>{const i=scenario(snap,'2060');i.projection.startYear=2060;i.projection.endYear=2061;i.projection.annualPopulationGrowth=.02;const r=projectLandfillSchedule(i.projection);assert.equal(r.rows[0].population,1000000);assert.equal(r.rows[1].population,1020000)});
test('Opening before the linked reference year is rejected by the existing projection engine',()=>{const i=scenario(snap,'2060');assert.throws(()=>calculateLandfillScenario(i),RangeError)});
test('Sakarya historical reference reproduces baseline geometry and mass',()=>{const i=sakaryaLandfillScenario();i.projection={...i.projection,...link({population:1123693,wasteRate:1.1,recyclingFraction:.3,compostFractionOfResidual:.5},'2025')};const r=calculateLandfillScenario(i);close(r.waste.totalLandfillMass,6688167.573973494);close(r.capacity.occupiedVolume,10032251.36096024);assert.equal(r.totalSiteArea,936000)});
