import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateMethaneManagement, projectMethaneManagement } from '../src/methaneManagement.ts';
import type { MethaneManagementAssumptions, MethaneManagementInput } from '../src/methaneManagement.ts';
import { projectLandfillSchedule } from '../src/landfillWaste.ts';
import { projectLandfillGas } from '../src/landfillGas.ts';

const base: MethaneManagementAssumptions = {
  collectionFraction: 0.75, coverOxidationFraction: 0.10,
  energyFractionOfCollected: 0.80, flareDestructionFraction: 0.99,
  energyDestructionFraction: 0.98
};
const schedule: MethaneManagementInput = {
  gas: Array.from({length: 6}, (_, i) => ({year: 2031+i, methaneVolume: 1000*(i+1)})),
  assumptions: base
};
function close(actual: number, expected: number, tolerance = 1e-10) {
  assert.ok(Math.abs(actual-expected) <= tolerance*Math.max(1, Math.abs(expected)), `Expected ${expected}, got ${actual}`);
}
function run(q: number, a: Partial<MethaneManagementAssumptions> = {}) {
  return calculateMethaneManagement(q, {...base, ...a});
}
const waste = projectLandfillSchedule({baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: 0.016471447950239335, startYear: 2031, endYear: 2060, baseWasteRate: 1.1, recyclingFraction: 0.3, compostFractionOfResidual: 0.5});
const gas = projectLandfillGas({legacy_R10:true,waste: waste.rows, decayRate: 0.05, methanePotential: 100, endYear: 2110});

test('Known methane management balance including separate device slip', () => {
  const v = run(1000).volumes;
  close(v.collectedMethane,750); close(v.uncollectedMethane,250);
  close(v.oxidizedMethane,25); close(v.fugitiveMethane,225);
  close(v.energyFeedMethane,600); close(v.flareFeedMethane,150);
  close(v.energyDestroyedMethane,588); close(v.flareDestroyedMethane,148.5);
  close(v.energySlipMethane,12); close(v.flareSlipMethane,1.5);
  close(v.destroyedMethane,736.5); close(v.collectedSlipMethane,13.5);
  close(v.emittedMethane,238.5); close(v.baselineEmittedMethane,900); close(v.avoidedMethane,661.5);
});
test('Sakarya FOD 2061 peak feeds methane management directly', () => {
  const p = projectMethaneManagement({gas:gas.rows,assumptions:base});
  const r = p.rows.find(x => x.year===2061); assert.ok(r);
  close(r.volumes.generatedMethane,18303928.852230903);
  close(r.volumes.collectedMethane,18303928.852230903*.75);
  close(r.volumes.emittedMethane,18303928.852230903*.2385);
  assert.equal(p.peakEmissions?.year,2061); assert.equal(p.rows.length,80);
});
test('No collection leaves only cover oxidation', () => {
  const v=run(1000,{collectionFraction:0}).volumes;
  close(v.emittedMethane,900); close(v.oxidizedMethane,100); assert.equal(v.collectedMethane,0); assert.equal(v.avoidedMethane,0);
});
test('Full collection and perfect destruction eliminate modeled methane emissions', () => {
  const v=run(1000,{collectionFraction:1,energyDestructionFraction:1,flareDestructionFraction:1}).volumes;
  assert.equal(v.emittedMethane,0); assert.equal(v.oxidizedMethane,0); close(v.destroyedMethane,1000);
});
test('Complete cover oxidation does not remove collected device slip', () => {
  const v=run(1000,{coverOxidationFraction:1}).volumes;
  close(v.oxidizedMethane,250); close(v.fugitiveMethane,0); close(v.emittedMethane,13.5);
});
test('Zero oxidation leaves uncollected methane unchanged', () => {
  const v=run(1000,{coverOxidationFraction:0}).volumes; close(v.fugitiveMethane,250); close(v.emittedMethane,263.5);
});
test('All collected methane can be routed to flare', () => {
  const v=run(1000,{energyFractionOfCollected:0}).volumes; close(v.flareFeedMethane,750); assert.equal(v.energyFeedMethane,0); close(v.emittedMethane,232.5);
});
test('All collected methane can be routed to energy', () => {
  const v=run(1000,{energyFractionOfCollected:1}).volumes; close(v.energyFeedMethane,750); assert.equal(v.flareFeedMethane,0); close(v.emittedMethane,240);
});
test('Routing gas without destruction does not reduce methane emissions', () => {
  const v=run(1000,{energyDestructionFraction:0,flareDestructionFraction:0,coverOxidationFraction:0}).volumes;
  close(v.emittedMethane,1000); close(v.destroyedMethane,0);
});
test('Poor destruction can increase emissions relative to same-cover baseline', () => {
  const r=run(1000,{energyDestructionFraction:0,flareDestructionFraction:0});
  close(r.volumes.emittedMethane,975); close(r.volumes.avoidedMethane,-75); assert.ok(r.avoidedFractionOfBaseline!<0);
});
test('Zero generation has zero flows and undefined ratios', () => {
  const r=run(0); Object.values(r.volumes).forEach(x=>assert.equal(x,0)); assert.equal(r.emittedFraction,null); assert.equal(r.avoidedFractionOfBaseline,null);
});
test('Zero baseline does not produce a misleading avoidance percentage', () => {
  assert.equal(run(1000,{coverOxidationFraction:1}).avoidedFractionOfBaseline,null);
});
test('Mass conversion is optional and explicitly uses supplied density', () => {
  assert.equal(run(1000).massTonnes,null);
  const r=calculateMethaneManagement(1000,base,0.716); assert.ok(r.massTonnes); close(r.massTonnes.generatedMethane,.716); close(r.massTonnes.emittedMethane,238.5*.716/1000);
});
test('Terminal and intermediate balances hold across varied fractions', () => {
  for (const q of [0, .01, 1000, 1e12]) for (const c of [0,.1,.75,1]) for (const o of [0,.1,1]) for (const e of [0,.4,1]) for (const d of [0,.6,1]) {
    const v=run(q,{collectionFraction:c,coverOxidationFraction:o,energyFractionOfCollected:e,energyDestructionFraction:d}).volumes;
    close(v.generatedMethane,v.oxidizedMethane+v.destroyedMethane+v.emittedMethane);
    close(v.generatedMethane,v.collectedMethane+v.uncollectedMethane);
    close(v.collectedMethane,v.energyFeedMethane+v.flareFeedMethane);
    close(v.uncollectedMethane,v.oxidizedMethane+v.fugitiveMethane);
    close(v.collectedMethane,v.destroyedMethane+v.collectedSlipMethane);
  }
});
test('Inclusive collection start year applies without losing prior emissions', () => {
  const p=projectMethaneManagement({...schedule,collectionStartYear:2033});
  assert.equal(p.rows[1].collectionActive,false); close(p.rows[1].volumes.emittedMethane,1800);
  assert.equal(p.rows[2].collectionActive,true); close(p.rows[2].volumes.collectedMethane,2250);
});
test('Inclusive collection end year preserves later fugitive emissions', () => {
  const p=projectMethaneManagement({...schedule,collectionEndYear:2033});
  assert.equal(p.rows[2].collectionActive,true); assert.equal(p.rows[3].collectionActive,false); close(p.rows[3].volumes.emittedMethane,3600);
});
test('Annual assumption changes persist and preserve unspecified fields', () => {
  const p=projectMethaneManagement({...schedule,changes:[{year:2032,assumptions:{collectionFraction:.5}},{year:2034,assumptions:{coverOxidationFraction:.2}}]});
  close(p.rows[1].effectiveAssumptions.collectionFraction,.5); close(p.rows[5].effectiveAssumptions.collectionFraction,.5); close(p.rows[5].effectiveAssumptions.coverOxidationFraction,.2); close(p.rows[5].effectiveAssumptions.flareDestructionFraction,.99);
});
test('Pre-projection changes and cover changes outside collection period apply', () => {
  const p=projectMethaneManagement({...schedule,collectionStartYear:2035,changes:[{year:2030,assumptions:{collectionFraction:.5}},{year:2032,assumptions:{coverOxidationFraction:.2}}]});
  close(p.rows[1].volumes.emittedMethane,1600); close(p.rows[4].effectiveAssumptions.collectionFraction,.5);
});
test('Annual and cumulative flows and optional masses reconcile', () => {
  const p=projectMethaneManagement({gas:gas.rows,assumptions:base,methaneDensityKgPerM3:.716});
  close(p.totals.generatedMethane,gas.cumulativeMethaneVolume);
  close(p.totals.generatedMethane,p.totals.oxidizedMethane+p.totals.destroyedMethane+p.totals.emittedMethane);
  close(p.rows.at(-1)!.cumulativeEmittedMethane,p.totals.emittedMethane);
  assert.ok(p.totalMassTonnes); close(p.totalMassTonnes.emittedMethane,p.totals.emittedMethane*.716/1000);
  for (const r of p.rows) {close(r.collectedMethanePerHour*8760,r.volumes.collectedMethane);close(r.energyFeedMethanePerHour*8760,r.volumes.energyFeedMethane);close(r.emittedMethanePerHour*8760,r.volumes.emittedMethane);}
});
test('Post-closure collection can continue after waste acceptance stops', () => {
  const p=projectMethaneManagement({gas:gas.rows,assumptions:base,collectionStartYear:2035,collectionEndYear:2080});
  const closed=p.rows.find(r=>r.year===2070); assert.ok(closed); assert.ok(closed.volumes.collectedMethane>0);
  const later=p.rows.find(r=>r.year===2081); assert.ok(later); assert.equal(later.volumes.collectedMethane,0); assert.ok(later.volumes.emittedMethane>0);
});
test('No emissions means no peak; earliest year wins positive ties', () => {
  const zeros=projectMethaneManagement({...schedule,gas:schedule.gas.map(r=>({...r,methaneVolume:0}))}); assert.equal(zeros.peakEmissions,null);
  const ties=projectMethaneManagement({...schedule,gas:schedule.gas.map(r=>({...r,methaneVolume:1000}))}); assert.equal(ties.peakEmissions?.year,2031);
});
test('Invalid fractions, gas volumes and densities are rejected', () => {
  for (const value of [-1,1.001,NaN,Infinity]) for (const key of Object.keys(base)) assert.throws(()=>calculateMethaneManagement(1000,{...base,[key]:value}),RangeError);
  for (const value of [-1,NaN,Infinity]) assert.throws(()=>run(value),RangeError);
  for (const density of [0,-1,NaN,Infinity]) assert.throws(()=>calculateMethaneManagement(1000,base,density),RangeError);
});
test('Empty, duplicated, skipped, unordered and invalid gas years are rejected', () => {
  for(const years of [[],[2031,2031],[2031,2033],[2032,2031],[0],[2031.5],[10000]]) assert.throws(()=>projectMethaneManagement({...schedule,gas:years.map(year=>({year,methaneVolume:1}))}),RangeError);
});
test('Invalid collection bounds and change schedules are rejected', () => {
  assert.throws(()=>projectMethaneManagement({...schedule,collectionStartYear:2036,collectionEndYear:2035}),RangeError);
  assert.throws(()=>projectMethaneManagement({...schedule,collectionStartYear:2031.5}),RangeError);
  for (const years of [[2032,2032],[2033,2032],[2040],[0]]) assert.throws(()=>projectMethaneManagement({...schedule,changes:years.map(year=>({year,assumptions:{collectionFraction:.5}}))}),RangeError);
  assert.throws(()=>projectMethaneManagement({...schedule,changes:[{year:2033,assumptions:{collectionFraction:1.1}}]}),RangeError);
});
test('Overflowing cumulative gas and mass conversion are rejected', () => {
  assert.throws(()=>projectMethaneManagement({...schedule,gas:schedule.gas.map(r=>({...r,methaneVolume:Number.MAX_VALUE}))}),RangeError);
  assert.throws(()=>calculateMethaneManagement(Number.MAX_VALUE,base,10000),RangeError);
});
test('Input schedule and assumptions remain unchanged during projection', () => {
  const frozen=Object.freeze({...base}); const gasRows=Object.freeze(schedule.gas.map(r=>Object.freeze({...r})));
  const p=projectMethaneManagement({...schedule,gas:gasRows,assumptions:frozen,collectionStartYear:2032,changes:[{year:2033,assumptions:{collectionFraction:.4}}]});
  close(frozen.collectionFraction,.75); assert.equal(gasRows[0].methaneVolume,1000); close(p.rows[2].effectiveAssumptions.collectionFraction,.4);
});
