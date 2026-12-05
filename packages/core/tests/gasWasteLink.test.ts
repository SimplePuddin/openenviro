import test from 'node:test';
import assert from 'node:assert/strict';
import {gasWasteSnapshot,resolveGasWasteSchedule,type GasWasteSnapshot,type GasWasteSource} from '../src/gasWasteLink.ts';
import {calculateLandfillScenario,sakaryaLandfillScenario} from '../src/landfillScenario.ts';
import {projectLandfillSchedule} from '../src/landfillWaste.ts';
import {resolveLandfillProjectionBasis} from '../src/landfillProjectionLink.ts';
import {calculateGasScenario,sakaryaGasDefaults} from '../src/gasScenario.ts';
const base=()=>calculateLandfillScenario(sakaryaLandfillScenario());
const manual=()=>projectLandfillSchedule(sakaryaLandfillScenario().projection).rows;
const linked=(r=base())=>resolveGasWasteSchedule('landfill-builder',manual,gasWasteSnapshot(r));
const run=(waste:ReturnType<typeof linked>)=>calculateGasScenario({...sakaryaGasDefaults(),waste});
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const snapshot=(waste:GasWasteSnapshot['waste']):GasWasteSnapshot=>({waste,capacityAdequate:true});
test('Sakarya linked schedule reproduces manual gas, electricity and climate results',()=>{
  const a=run(linked()),b=run(resolveGasWasteSchedule('manual',manual,null));
  assert.deepEqual(a,b);near(a.gas.totalAcceptedMass,6688167.573973494);assert.equal(a.gas.peak?.year,2061);
});
test('Snapshot contains only year and deposited wet waste, excluding soil and airspace',()=>{
  const r=base(),s=gasWasteSnapshot(r)!;assert.deepEqual(s.waste[0],{year:r.waste.rows[0].year,annualLandfill:r.waste.rows[0].annualLandfill});near(s.waste.reduce((a,w)=>a+w.annualLandfill,0),r.waste.totalLandfillMass);
});
test('Changed recycling produces the corresponding reduced annual mass and gas output',()=>{
  const d=sakaryaLandfillScenario();d.projection.recyclingFraction=.5;const r=run(linked(calculateLandfillScenario(d))),b=run(linked());near(r.gas.totalAcceptedMass/b.gas.totalAcceptedMass,.5/.7);near(r.gas.peak!.methaneVolume/b.gas.peak!.methaneVolume,.5/.7);
});
test('Compost rejects enter the gas schedule exactly once',()=>{
  const d=sakaryaLandfillScenario();d.projection.compostRejectFraction=.1;const r=calculateLandfillScenario(d);near(linked(r).reduce((s,z)=>s+z.annualLandfill,0),base().waste.totalLandfillMass*1.1);
});
test('Changing density and cover does not change methane source mass',()=>{
  const d=sakaryaLandfillScenario();d.compactedDensity=.7;d.coverFraction=.3;assert.deepEqual(linked(calculateLandfillScenario(d)),linked());
});
test('Stress inputs do not replace the baseline acceptance schedule',()=>{
  const d=sakaryaLandfillScenario();d.stress.annualPopulationGrowth=.03;d.stress.compostRejectFraction=.3;const r=calculateLandfillScenario(d);assert.notEqual(r.stressWaste.totalLandfillMass,r.waste.totalLandfillMass);assert.deepEqual(linked(r),linked());
});
test('Capacity shortage is disclosed but planned acceptance is not clipped',()=>{
  const d=sakaryaLandfillScenario();d.geometry.baseLength=700;d.geometry.baseWidth=500;const r=calculateLandfillScenario(d);assert.equal(gasWasteSnapshot(r)?.capacityAdequate,false);assert.deepEqual(linked(r),linked());
});
test('Upstream Waste Lab basis reaches gas without a second population projection',()=>{
  const d=sakaryaLandfillScenario();const basis=resolveLandfillProjectionBasis('waste-lab',{baseYear:'',population:'',wasteRate:'',recycling:'',compost:''},{population:1e6,wasteRate:1,recyclingFraction:.3,compostFractionOfResidual:.5},'2031');d.projection={...d.projection,...basis,annualPopulationGrowth:0};const r=run(linked(calculateLandfillScenario(d)));near(r.gas.totalAcceptedMass,3832500);assert.equal(r.gas.startYear,2031);assert.equal(r.gas.closureYear,2060);
});
test('New opening and closure years propagate through gas post-closure horizon',()=>{
  const d=sakaryaLandfillScenario();d.projection.startYear=2040;d.projection.endYear=2045;const r=run(linked(calculateLandfillScenario(d)));assert.equal(r.gas.startYear,2040);assert.equal(r.gas.closureYear,2045);assert.equal(r.gas.endYear,2095);
});
test('Zero landfill intake remains a valid linked zero-gas case',()=>{
  const d=sakaryaLandfillScenario();d.projection.recyclingFraction=1;const r=run(linked(calculateLandfillScenario(d)));assert.equal(r.gas.totalAcceptedMass,0);assert.equal(r.gas.peak,null);near(r.energy.totals.netElectricityMWh,0);
});
test('Linked mode ignores invalid manual inputs and does not evaluate their factory',()=>{
  const r=resolveGasWasteSchedule('landfill-builder',()=>{throw new Error('Must not read manual draft')},gasWasteSnapshot(base()));assert.equal(r.length,30);
});
test('Manual mode ignores absent or changed landfill input',()=>{
  assert.deepEqual(resolveGasWasteSchedule('manual',manual,null),resolveGasWasteSchedule('manual',manual,snapshot([{year:2035,annualLandfill:1}])));
});
test('Missing or invalid landfill scenario blocks linked calculation without fallback',()=>{
  assert.equal(gasWasteSnapshot(null),null);assert.throws(()=>resolveGasWasteSchedule('landfill-builder',manual,null),/Correct the Landfill Builder/);
});
test('Reject malformed years, gaps, duplicate years, and invalid masses',()=>{
  for(const w of [[{year:0,annualLandfill:1}],[{year:2031.5,annualLandfill:1}],[{year:2031,annualLandfill:1},{year:2033,annualLandfill:1}],[{year:2031,annualLandfill:1},{year:2031,annualLandfill:1}],[{year:2031,annualLandfill:-1}],[{year:2031,annualLandfill:NaN}],[{year:2031,annualLandfill:Infinity}],[{year:2031,annualLandfill:Number.MAX_VALUE},{year:2032,annualLandfill:Number.MAX_VALUE}]])assert.throws(()=>resolveGasWasteSchedule('landfill-builder',manual,snapshot(w)),RangeError);
});
test('Reject empty or overlong schedules and unknown source',()=>{
  for(const w of [[],Array.from({length:201},(_,i)=>({year:2000+i,annualLandfill:0}))])assert.throws(()=>resolveGasWasteSchedule('landfill-builder',manual,snapshot(w)),RangeError);assert.throws(()=>resolveGasWasteSchedule('unknown' as GasWasteSource,manual,null),RangeError);
});
test('Resolved schedule is a copy, including explicit zero years',()=>{
  const s=snapshot([{year:2031,annualLandfill:0},{year:2032,annualLandfill:5}]);const r=resolveGasWasteSchedule('landfill-builder',manual,s);r[1].annualLandfill=9;assert.equal(s.waste[1].annualLandfill,5);assert.equal(r[0].annualLandfill,0);
});
