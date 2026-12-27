import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPopulation } from '../src/population.ts';
import { dailyWaste } from '../src/waste.ts';
import { calculateLandfillYear, projectLandfillSchedule } from '../src/landfillWaste.ts';
import { projectLandfillGas } from '../src/landfillGas.ts';

// Independent algebra / direct double sum, not a cross-language copy of the recurrence.
function near(actual: number, expected: number) {
  assert.ok(Number.isFinite(actual));
  assert.ok(Math.abs(actual - expected) <= 1e-8 + 1e-10 * Math.abs(expected), `${actual} != ${expected}`);
}
function random(seed: number) {
  let n = seed >>> 0;
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
}
test('Independent analytical population endpoints and two equal intervals', () => {
  const r = projectPopulation(2010,500000,2020,600000,2030);
  near(r.arithmetic,700000); near(r.geometric,720000);
  const d = projectPopulation(2010,600000,2020,500000,2030);
  near(d.arithmetic,400000); near(d.geometric,500000*5/6);
  const b = projectPopulation(2010,500000,2020,600000,2020);
  near(b.arithmetic,600000); near(b.geometric,600000);
});
test('Independent unit conversion and zero waste limits', () => {
  near(dailyWaste(1000000,1.1),1100); near(dailyWaste(0,1.1),0);
  near(dailyWaste(123456,0),0);
});
for (let group=0;group<8;group++) {
  test(`Independent mass balance: 16 seeded city inputs (group ${group+1})`, () => {
    const rand=random(0x0e202600+group);
    for(let i=0;i<16;i++) {
      const population=Math.floor(rand()*2e6), wasteRate=rand()*3;
      const recyclingFraction=i===0?1:i===1?0:rand();
      const compostFractionOfResidual=i===2?1:i===3?0:rand();
      const compostRejectFraction=i===4?1:i===5?0:rand();
      const daysInYear=i%2===0?365:366;
      const r=calculateLandfillYear({year:2028,population,wasteRate,recyclingFraction,compostFractionOfResidual,compostRejectFraction,daysInYear});
      const g=population*wasteRate*daysInYear/1000;
      const retained=g*(1-recyclingFraction)*compostFractionOfResidual*(1-compostRejectFraction);
      const l=g*(1-recyclingFraction)*(1-compostFractionOfResidual*(1-compostRejectFraction));
      near(r.annualGenerated,g); near(r.annualRecycled,g*recyclingFraction);
      near(r.annualCompostRetained,retained); near(r.annualLandfill,l);
      near(r.annualRecycled+r.annualCompostRetained+r.annualLandfill,g);
      for(const x of [r.annualGenerated,r.annualRecycled,r.annualCompostRetained,r.annualLandfill]) assert.ok(x>=0);
    }
  });
  test(`Independent LandGEM-style direct cohort sum (group ${group+1})`, () => {
    const rand=random(0x0e302600+group);
    for(let i=0;i<16;i++) {
      const start=2025, length=1+Math.floor(rand()*20), endYear=start+length+8;
      const k=i===0?0:rand()*0.4, l0=i===1?0:rand()*200, f=0.2+rand()*0.7;
      const waste=Array.from({length},(_,j)=>({year:start+j,annualLandfill:j===3?0:Math.floor(rand()*500000)}));
      const before=JSON.stringify(waste);
      const r=projectLandfillGas({legacy_R10:true,waste,decayRate:k,methanePotential:l0,methaneFraction:f,endYear});
      let cumulative=0;
      assert.equal(r.rows.length,endYear-start+1);
      for (const row of r.rows) {
        let expected=0;
        for (const cohort of waste) {
          const age=row.year-cohort.year;
          if(age<=0) continue;
          for(let j=1;j<=10;j++) expected+=cohort.annualLandfill*l0*k*Math.exp(-k*(age-1+j/10))/10;
        }
        cumulative+=expected;
        near(row.methaneVolume,expected); near(row.totalGasVolume,expected/f);
        near(row.methaneVolume+row.carbonDioxideVolume,row.totalGasVolume);
        near(row.methaneVolumePerHour*8760,expected); near(row.cumulativeMethaneVolume,cumulative);
      }
      assert.equal(JSON.stringify(waste),before);
      const doubled=projectLandfillGas({legacy_R10:true,waste,decayRate:k,methanePotential:2*l0,methaneFraction:f,endYear});
      doubled.rows.forEach((row,j)=>near(row.methaneVolume,2*r.rows[j].methaneVolume));
    }
  });
}
test('Independent annual geometric series and zero-residual landfill', () => {
  const args={baseYear:2025,basePopulation:500000,annualPopulationGrowth:0.02,startYear:2025,endYear:2054,baseWasteRate:1.2,annualWasteRateGrowth:0,recyclingFraction:0,compostFractionOfResidual:0};
  const r=projectLandfillSchedule(args);
  const expected=500000*1.2*365/1000*(Math.pow(1.02,30)-1)/0.02;
  near(r.totalLandfillMass,expected);
  near(projectLandfillSchedule({...args,recyclingFraction:1}).totalLandfillMass,0);
});
