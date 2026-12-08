import test from 'node:test';
import assert from 'node:assert/strict';
import { SYNTHETIC_EXPERT_SOURCE, expertAssumptionStatus, syntheticPopulationDraft, syntheticWasteDraft, syntheticCompositionDraft, syntheticChemistryDraft, syntheticBiodegradabilityDraft, syntheticFleetNetwork, syntheticCompostDefaults, syntheticLandfillScenario, syntheticGasDefaults } from '../src/syntheticExpertDefaults.ts';
import { projectPopulation } from '../src/population.ts';
import { dailyWaste } from '../src/waste.ts';
import { characterizeWaste } from '../src/wasteCharacterization.ts';
import { analyzeElementalComposition, type ElementFractions } from '../src/elementalComposition.ts';
import { analyzeBiodegradability } from '../src/biodegradability.ts';
import { compareFleetNetwork } from '../src/fleetComparison.ts';
import { scaleCompostFeed, calculateCompostRecipe } from '../src/compostScenario.ts';
import { calculateCompostAeration } from '../src/compostAeration.ts';
import { calculateLandfillScenario, sakaryaLandfillScenario } from '../src/landfillScenario.ts';
import { calculateGasScenario, sakaryaGasDefaults } from '../src/gasScenario.ts';

const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),`${a} != ${b}`);
function physical() {
  const w=syntheticWasteDraft();
  return characterizeWaste(dailyWaste(Number(w.population),Number(w.wasteRate)),syntheticCompositionDraft().map(r=>({name:r.name,fraction:Number(r.share)/100,moistureFraction:Number(r.moisture)/100})));
}
test('synthetic source does not claim a municipality, observation year or official status',()=>{
  assert.equal(SYNTHETIC_EXPERT_SOURCE.status,'synthetic');assert.equal(SYNTHETIC_EXPERT_SOURCE.geography,null);assert.equal(SYNTHETIC_EXPERT_SOURCE.dataYear,null);assert.equal(SYNTHETIC_EXPERT_SOURCE.licence,'MIT');assert.ok(Object.isFrozen(SYNTHETIC_EXPERT_SOURCE));
});
test('edited drafts cannot keep a historical or synthetic status',()=>{
  for(const origin of ['synthetic','historical'] as const)assert.equal(expertAssumptionStatus(origin,'{"v":"1"}','{"v":""}'),'EDITED_ASSUMPTIONS');
  assert.equal(expertAssumptionStatus('synthetic','0','0'),'SYNTHETIC');assert.equal(expertAssumptionStatus('historical','0','0'),'HISTORICAL_REFERENCE');
});
test('independent population example has a closed-form answer key',()=>{
  const d=syntheticPopulationDraft(),r=projectPopulation(Number(d.firstYear),Number(d.firstPopulation),Number(d.baseYear),Number(d.basePopulation),2050);
  near(r.arithmetic,290000);near(r.geometric,250000*(25/24)**4);
});
test('independent daily waste example is 237.5 tonnes, without municipal data',()=>{
  const d=syntheticWasteDraft();near(dailyWaste(Number(d.population),Number(d.wasteRate)),237.5);
});
test('synthetic physical composition closes wet and dry mass with independent moisture arithmetic',()=>{
  const r=physical();near(r.totalWaste,237.5);near(r.totalWater,237.5*.3515);near(r.totalDry,237.5*(1-.3515));near(r.massBalanceError,0);
});
test('synthetic chemistry keys cover every physical material and preserve uncharacterized mass',()=>{
  const p=physical(),chemistry:Record<string,Record<string,string>>=syntheticChemistryDraft();
  const r=analyzeElementalComposition(p.components.map(c=>({name:c.name,dryMass:c.dryMass,fractions:Object.fromEntries(Object.entries(chemistry[c.name]).map(([k,v])=>[k,Number(v)/100])) as ElementFractions})));
  near(r.totalDryMass,p.totalDry);near(r.massBalanceError,0);assert.ok(r.uncharacterizedDryMass>0);assert.ok(r.totalElementMass<r.totalDryMass);
});
test('synthetic biodegradability has the same material boundary and closes mass',()=>{
  const p=physical(),fractions=syntheticBiodegradabilityDraft();
  const r=analyzeBiodegradability(p.components.map(c=>({name:c.name,dryMass:c.dryMass,biodegradableFraction:Number(fractions[c.name])/100})));
  near(r.biodegradableDryMass,237.5*(.18*.88*.55+.45*.32*.70));near(r.massBalanceError,0);
});
test('synthetic fleet network has independent zones and finite feasible collection and transfer legs',()=>{
  const d=syntheticFleetNetwork(),r=compareFleetNetwork(d.dailyWaste,d.zones,d.assumptions);
  assert.ok(r.hcs.feasible&&r.scs.feasible);assert.equal(r.hcs.total.vehicles,11);assert.equal(r.scs.total.vehicles,13);near(r.hcs.total.routeKm!,1781.6);assert.equal(d.zones[2].transferKm,null);
});
test('source-separated synthetic compost meets the target with an independently solved water balance',()=>{
  const d=syntheticCompostDefaults(),feed=scaleCompostFeed(d.feedMass,d.feed),r=calculateCompostRecipe(feed,d.amendment,{mode:'moisture',targetMoisture:.55});
  assert.equal(r.feasible,true);if(!r.feasible)throw Error(r.reason);
  const expected=75*(.6*.72+.4*.5-.55)/(.55-.2);
  near(r.amendmentMass,expected);near(r.waterMass,0);near(r.mix.moistureFraction!,.55);near(r.mix.totalWetMass,75+expected);
  const air=calculateCompostAeration(r.materials);assert.ok(Number.isFinite(air.oxygenDemand)&&air.oxygenDemand>0);near(air.reactionMassBalanceError,0);
});
test('synthetic landfill annual and lifetime masses match direct arithmetic',()=>{
  const r=calculateLandfillScenario(syntheticLandfillScenario());
  const first=237.5*1.01*365*.65*(.45+.55*.12);
  near(r.waste.rows[0].annualLandfill,first);near(r.waste.totalLandfillMass,first*((1.01**20-1)/.01));
  near(r.capacity.occupiedVolume,r.waste.totalLandfillMass/.72*1.15);near(r.geometry!.grossVolume,3758400);assert.equal(r.capacity.capacityAdequate,true);near(r.waste.massBalanceError,0);
});
test('synthetic linked gas uses the same annual mass and conserves methane through all stages',()=>{
  const l=calculateLandfillScenario(syntheticLandfillScenario()),r=calculateGasScenario({...syntheticGasDefaults(),waste:l.waste.rows});
  assert.equal(r.rows.length,50);assert.equal(r.rows[0].year,2031);assert.equal(r.rows.at(-1)!.year,2080);near(r.gas.totalAcceptedMass,l.waste.totalLandfillMass);
  for(const row of r.rows){near(row.gas.methaneVolume,row.management.generatedMethane);near(row.management.generatedMethane,row.management.destroyedMethane+row.management.oxidizedMethane+row.management.emittedMethane);assert.ok(row.energy.grossElectricityMWh<=800*8760*.85/1000+1e-8);}
});
test('synthetic factory edits do not mutate another instance or historical references',()=>{
  const historical=JSON.stringify({landfill:sakaryaLandfillScenario(),gas:sakaryaGasDefaults()});
  const gas=syntheticGasDefaults();gas.materials[0].wetMass=999;gas.energy.installedCapacityKW=0;
  const compost=syntheticCompostDefaults();compost.feed[0].material.moistureFraction=0;
  const fleet=syntheticFleetNetwork();fleet.zones[0].share=0;fleet.assumptions.hcs.nominalPayload=1;
  assert.equal(syntheticGasDefaults().materials[0].wetMass,.35);assert.equal(syntheticGasDefaults().energy.installedCapacityKW,800);assert.equal(syntheticCompostDefaults().feed[0].material.moistureFraction,.72);assert.equal(syntheticFleetNetwork().zones[0].share,.4);
  assert.equal(JSON.stringify({landfill:sakaryaLandfillScenario(),gas:sakaryaGasDefaults()}),historical);
});
