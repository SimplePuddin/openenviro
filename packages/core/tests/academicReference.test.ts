import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectLandfillGas} from '../src/landfillGas.ts';
import {DIESEL_CO2_KG_PER_LITRE} from '../src/fleetEconomics.ts';
import {BIOGENIC_METHANE_GWP} from '../src/climateImpact.ts';

// EPA-600/R-05/047, Example 2 p.14; default parameters inferred from Tables 2-3.
// These tests preserve the *observed* discrepancy, not external validation.
// Reconcile with the actual EPA workbook before changing the convention.
const cases=[
  {id:'run1',start:1940,end:2019,published:25860000,rounding:5000,baseline:25727244.122950286},
  {id:'run2',start:2020,end:2020,published:1662000,rounding:500,baseline:1654057.5226392762},
  {id:'combined',start:1940,end:2020,published:27520000,rounding:5000,baseline:27381301.64558956},
] as const;
for(const c of cases)test(`Academic reference: EPA 3.02 ${c.id} discrepancy is documented`,()=>{
  const waste=Array.from({length:c.end-c.start+1},(_,i)=>({year:c.start+i,annualLandfill:c.start+i<=2000?100000:200000}));
  const result=projectLandfillGas({legacy_R10:true,waste,decayRate:.05,methanePotential:170,endYear:2021});
  const current=result.rows.at(-1)!.methaneVolume;
  assert.ok(Math.abs(current-c.baseline)<1e-5,'Observed solver baseline changed; re-evaluate external evidence');
  assert.ok(Math.abs(current-c.published)>c.rounding,'External comparison changed; review the documented status');
  // Independent direct cohort sum for the alternative age-index hypothesis.
  let diagnostic=0;
  for(const row of waste)for(let j=0;j<10;j++)diagnostic+=.05*170*(row.annualLandfill/10)*Math.exp(-.05*(2021-row.year-1+j/10));
  assert.ok(Math.abs(diagnostic-c.published)<=c.rounding,'Age-shift hypothesis no longer reproduces printed rounding');
});
test('Academic reference: EPA 2025 Table 2 diesel combustion kg per US gallon',()=>assert.ok(Math.abs(DIESEL_CO2_KG_PER_LITRE*3.785411784-10.21)<1e-12));
test('Academic reference: IPCC 2025 corrected non-fossil methane GWP20',()=>assert.equal(BIOGENIC_METHANE_GWP.ar6Corrected2025.years20,74.7));
test('Academic reference: IPCC 2025 corrected non-fossil methane GWP100',()=>assert.equal(BIOGENIC_METHANE_GWP.ar6Corrected2025.years100,25.3));
