import {createOperationsProject,canonicalFleetAssumptions,replayOperationsProject} from '../../packages/core/src/operationsProject.ts';
import {syntheticFleetNetwork,syntheticCompostDefaults} from '../../packages/core/src/syntheticExpertDefaults.ts';
import {EXAMPLE_FLEET_ECONOMICS} from '../../packages/core/src/fleetEconomics.ts';
import {blankProjectDraft} from '../../packages/core/src/projectStarter.ts';
import {projectDocumentFromDraft,editProjectDocument} from '../../packages/core/src/projectDocument.ts';
import {engineeringExample,engineeringBenchmark} from './engineering_vectors.mjs';

export function operationsExample(profile='medium',engineering=engineeringExample(profile)){
  const c=syntheticCompostDefaults();
  return createOperationsProject(engineering,
    {basis:'synthetic',zones:syntheticFleetNetwork().zones,assumptions:canonicalFleetAssumptions('synthetic')},
    EXAMPLE_FLEET_ECONOMICS,
    {feed:c.feed,amendment:c.amendment,recipe:{mode:'moisture',targetMoisture:.55},
     air:{oxygenMassFraction:.2315,airDensity:1.204,airFactor:2,deliveryHours:24},geometry:c.geometry,
     process:{bulkDensity:.55,activeDays:28,curingDays:21,volumeReductionFraction:.35,supportAreaFraction:.25,drySolidsLossFraction:.35,productMoistureFraction:.4}},
    {fleet:{status:'SYNTHETIC',note:'Invented service zones and effective coefficients; not a measured collection network.'},
     economics:{status:'SYNTHETIC',note:'Illustrative currency-unit, fuel and direct-combustion factors; not local prices or a life-cycle assessment.'},
     compost:{status:'SYNTHETIC',note:'Invented representative wet-basis recipe, chemistry and process assumptions; not a calibrated facility.'}});
}
export function operationsBenchmark(){return operationsExample('medium',engineeringBenchmark());}
export function operationsVectors(){
  const cases=['rural','small','medium','large','metro'].map(id=>({id,expected:'READY',document:operationsExample(id)}));
  const add=(id,mutate,expected='READY',base=operationsExample())=>{mutate(base);cases.push({id,expected,document:base});};
  cases.push({id:'analytic',expected:'READY',document:operationsBenchmark()});
  add('manual',d=>{d.compost.recipe={mode:'manual',amendmentMass:.2,waterMass:.3};},'READY',operationsBenchmark());
  for(const mode of ['cn','joint'])add(mode,d=>{
    d.compost.recipe={mode:'manual',amendmentMass:.2,waterMass:.3};const known=replayOperationsProject(d).result.compost.recipe.mix;
    d.compost.recipe=mode==='cn'?{mode,targetCN:known.carbonNitrogenRatio}:{mode,targetMoisture:known.moistureFraction,targetCN:known.carbonNitrogenRatio};
  },'READY',operationsBenchmark());
  add('no-compost',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{compostFractionOfResidual:0});});
  add('zero-automatic',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});});
  add('zero-manual',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});d.compost.recipe={mode:'manual',amendmentMass:2,waterMass:1};});
  add('process-water-addition',d=>{d.compost.process.productMoistureFraction=.9;});
  add('no-additions',d=>{d.compost.recipe={mode:'manual',amendmentMass:0,waterMass:0};});
  add('historical-basis',d=>{d.fleet.basis='historical';d.fleet.assumptions=canonicalFleetAssumptions('historical');d.provenance.fleet={status:'HISTORICAL_REFERENCE',note:'Declared historical coefficient source; independently unverified for these zones.'};});
  add('all-direct',d=>{for(const z of d.fleet.zones)z.transferKm=null;});
  add('all-transfer',d=>{for(const z of d.fleet.zones)z.transferKm=20;});
  add('fleet-infeasible',d=>{for(const a of Object.values(d.fleet.assumptions))a.shiftHours=.01;});
  add('recipe-infeasible',d=>{d.compost.recipe={mode:'cn',targetCN:1};});
  add('operating-days',d=>{d.economics.operatingDays=300;});
  add('represented-days',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{daysInYear:360});});
  add('zero-cost-fuel',d=>{d.economics.fuelPricePerLitre=0;d.economics.co2KgPerLitre=0;for(const side of ['hcs','scs','transfer'])for(const k of Object.keys(d.economics[side]))if(k!=='usefulLifeYears')d.economics[side][k]=0;});
  add('missing-city',d=>{d.engineering.project=projectDocumentFromDraft(blankProjectDraft('missing-operations'));},'MISSING_INPUT');
  add('invalid-city',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{designYear:2029});},'INVALID');
  add('invalid-landfill',d=>{d.engineering.landfill.compactedDensity=0;},'INVALID');
  add('invalid-gas',d=>{d.engineering.gas.energy.electricalEfficiency=0;},'INVALID');
  add('invalid-zone-share',d=>{d.fleet.zones[0].share=.99;},'INVALID');
  add('invalid-operating-days',d=>{d.economics.operatingDays=1.5;},'INVALID');
  add('invalid-feed-shares',d=>{d.compost.feed[0].share=.99;},'INVALID');
  add('invalid-chemistry-infeasible',d=>{d.compost.feed[0].material.hydrogenFraction=2;d.compost.recipe={mode:'cn',targetCN:1};},'INVALID');
  add('invalid-air',d=>{d.compost.air.oxygenMassFraction=0;},'INVALID');
  add('invalid-facility',d=>{d.compost.process.bulkDensity=0;},'INVALID');
  add('invalid-target-zero',d=>{d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});d.compost.recipe={mode:'joint',targetMoisture:2,targetCN:25};},'INVALID');
  add('unicode',d=>{d.engineering.project.title='İstanbul – München – 東京 🌱';d.fleet.zones[0].name='Bölge 🌱';d.compost.feed[0].material.name='Organik 日本語';d.provenance.compost.note='Declared\nSecond line\t日本語';});
  add('feff-names',d=>{d.fleet.zones[0].name='\ufeffZone 🌱\ufeff';d.compost.feed[0].material.name='\ufeffFeed 🌱\ufeff';d.compost.amendment.name='\ufeffAmendment\ufeff';});
  add('duplicate-zone',d=>{d.fleet.zones[1].name='\ufeff'+d.fleet.zones[0].name;},'INVALID');
  add('duplicate-feed',d=>{d.compost.amendment.name='\ufeff'+d.compost.feed[0].material.name;},'INVALID');
  add('water-name-collision',d=>{d.compost.amendment.name='\ufeffAdded water';d.compost.recipe={mode:'manual',amendmentMass:0,waterMass:2};});
  add('maximum',d=>{
    d.engineering.project=editProjectDocument(d.engineering.project,{endYear:2230,designYear:2230,annualPopulationGrowth:0});d.engineering.landfill.yearsPerPhase=1;d.engineering.gas.postClosureYears=200;
    d.fleet.zones=Array.from({length:30},(_,i)=>({name:('Zone '+i+' ').padEnd(160,'z'),share:1/30,collectionKm:12+i,transferKm:i%3===0?null:30+i}));
    d.compost.feed=Array.from({length:12},(_,i)=>({share:1/12,material:{...d.compost.feed[0].material,name:('Feed '+i+' ').padEnd(160,'f')}}));
    for(const p of [...Object.values(d.provenance),...Object.values(d.engineering.provenance)])p.note='n'.repeat(2000);
  });
  add('economics-overflow',d=>{d.economics.fuelPricePerLitre=Number.MAX_VALUE;},'INVALID');
  add('unsafe-volume-limit',d=>{d.fleet.assumptions.scs.vehicleVolume=1e16;},'INVALID');
  add('unsafe-mass-limit',d=>{d.fleet.assumptions.scs.maxPayload=1e16;},'INVALID');
  add('fleet-overflow',d=>{d.fleet.assumptions.scs.maxPayload=1e308;},'INVALID');
  return cases;
}
