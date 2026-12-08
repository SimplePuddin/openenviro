import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createOperationsProject,parseOperationsProject,replayOperationsProject,canonicalFleetAssumptions,OPERATIONS_MODEL_SOURCES,OPERATIONS_MODEL_FINGERPRINT,OPERATIONS_FLOW_UNITS,OPERATIONS_FLOW_BASIS,type OperationsProject,type OperationsRecipe} from '../src/operationsProject.ts';
import {createEngineeringProject,parseEngineeringProject,replayEngineeringProject} from '../src/engineeringProject.ts';
import {syntheticLandfillScenario,syntheticGasDefaults,syntheticFleetNetwork,syntheticCompostDefaults} from '../src/syntheticExpertDefaults.ts';
import {syntheticProjectDraft,blankProjectDraft,SYNTHETIC_PROFILES} from '../src/projectStarter.ts';
import {projectDocumentFromDraft,editProjectDocument,replayProjectDocument} from '../src/projectDocument.ts';
import {compareFleetNetwork} from '../src/fleetComparison.ts';
import {compareFleetEconomics,EXAMPLE_FLEET_ECONOMICS} from '../src/fleetEconomics.ts';
import {calculateCompostRecipe,scaleCompostFeed} from '../src/compostScenario.ts';
import {calculateCompostAeration} from '../src/compostAeration.ts';
import {calculateCompostFacility} from '../src/compostFacility.ts';
import {calculateWindrowGeometry,calculateWindrowCapacity} from '../src/windrowGeometry.ts';
import {projectJsonBytes,readProjectJson} from '../src/projectArchiveFormat.ts';

function make(profile:Parameters<typeof syntheticProjectDraft>[0]='medium'):OperationsProject {
  const {projection:_projection,...landfill}=syntheticLandfillScenario(),{projection:_gasProjection,...gas}=syntheticGasDefaults(),compost=syntheticCompostDefaults();
  const engineering=createEngineeringProject(projectDocumentFromDraft(syntheticProjectDraft(profile,'operations-'+profile)),{...landfill,maxSiteArea:landfill.maxSiteArea!,geometry:{...landfill.geometry,supportAreaFraction:landfill.geometry.supportAreaFraction!}},gas);
  return createOperationsProject(engineering,{basis:'synthetic',zones:syntheticFleetNetwork().zones,assumptions:canonicalFleetAssumptions('synthetic')},EXAMPLE_FLEET_ECONOMICS,{feed:compost.feed,amendment:compost.amendment,recipe:{mode:'moisture',targetMoisture:.55},air:{oxygenMassFraction:.2315,airDensity:1.204,airFactor:2,deliveryHours:24},geometry:compost.geometry,process:{bulkDensity:.55,activeDays:28,curingDays:21,volumeReductionFraction:.35,supportAreaFraction:.25,drySolidsLossFraction:.35,productMoistureFraction:.4}});
}
function analytic(){const d=make();d.engineering.project=editProjectDocument(d.engineering.project,{baseYear:2025,basePopulation:1000,annualPopulationGrowth:0,startYear:2026,endYear:2027,designYear:2027,baseWasteRate:1,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.1,daysInYear:365});d.engineering.gas.collectionStartYear=2026;d.engineering.gas.collectionEndYear=2030;d.engineering.gas.postClosureYears=2;return d;}
function ready(d=make()){const replay=replayOperationsProject(d);assert.equal(replay.status,'READY',JSON.stringify(replay.issues));assert.deepEqual(replay.issues,[]);assert.ok(replay.result);return replay.result;}
function feasible(r:OperationsRecipe){if(!r.feasible)throw new Error(r.reason);return r;}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);}
function invalid(d:OperationsProject,section:'project'|'landfill'|'gas'|'fleet'|'economics'|'compost'){assert.deepEqual(replayOperationsProject(d),{status:'INVALID',issues:[{section,code:'CALCULATION'}],result:null});}

test('operations identity binds 26 unchanged LF-normalized model and effective-default sources',()=>{
  const actual=Object.fromEntries(Object.keys(OPERATIONS_MODEL_SOURCES).sort().map(path=>[path,createHash('sha256').update(readFileSync(new URL('../../../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));
  assert.equal(Object.keys(actual).length,26);assert.deepEqual(actual,OPERATIONS_MODEL_SOURCES);assert.equal('sha256:'+createHash('sha256').update(JSON.stringify(actual)).digest('hex'),OPERATIONS_MODEL_FINGERPRINT);
});
test('new document composes unchanged engineering input and deep-copies every mutable control group',()=>{
  const d=make(),clone=parseOperationsProject(d);assert.deepEqual(clone,d);assert.equal(d.kind,'openenviro-operations-project');assert.equal(d.schemaVersion,1);assert.equal(d.model.id,'connected-operations-v1');
  assert.notEqual(clone.engineering,d.engineering);assert.notEqual(clone.fleet.assumptions.hcs,d.fleet.assumptions.hcs);assert.notEqual(clone.economics.hcs,d.economics.hcs);assert.notEqual(clone.compost.feed[0].material,d.compost.feed[0].material);
  clone.fleet.zones[0].name='Changed';clone.economics.hcs.fuelLitresPer100Km=0;clone.compost.process.activeDays=0;assert.notEqual(d.fleet.zones[0].name,'Changed');assert.notEqual(d.economics.hcs.fuelLitresPer100Km,0);assert.equal(d.compost.process.activeDays,28);
  assert.throws(()=>parseEngineeringProject(d));assert.deepEqual(parseEngineeringProject(d.engineering),d.engineering);
  for(const p of Object.values(d.provenance)){assert.equal(p.status,'EDITED_ASSUMPTIONS');assert.match(p.note,/unverified/);}
});
for(const profile of SYNTHETIC_PROFILES)test(profile.id+' connected replay uses actual fleet, economics and compost stage solvers',()=>{
  const d=make(profile.id),r=ready(d),city=replayProjectDocument(d.engineering.project),row=city.annual![r.designYear-city.scenario!.projection.startYear];
  const fleet=compareFleetNetwork(row.dailyGenerated,d.fleet.zones,d.fleet.assumptions),feed=scaleCompostFeed(row.dailyCompostFeed,d.compost.feed),recipe=calculateCompostRecipe(feed,d.compost.amendment,d.compost.recipe);assert.ok(recipe.feasible);
  assert.deepEqual(r.engineering,replayEngineeringProject(d.engineering).result);assert.deepEqual(r.fleet,fleet);assert.deepEqual(r.economics,compareFleetEconomics(fleet,d.economics));assert.deepEqual(r.compost.feed,feed);
  if(recipe.feasible){assert.deepEqual(feasible(r.compost.recipe).materials,recipe.materials);near(feasible(r.compost.recipe).mix.totalWetMass,recipe.mix.totalWetMass);assert.deepEqual(r.compost.aeration,calculateCompostAeration(recipe.materials,d.compost.air));assert.deepEqual(r.compost.facility,calculateCompostFacility({...d.compost.process,conditionedWetMass:recipe.mix.totalWetMass,initialMoistureFraction:recipe.mix.moistureFraction??0,geometry:d.compost.geometry}));}
  assert.deepEqual(r.compost.geometry,calculateWindrowGeometry(d.compost.geometry));assert.deepEqual(r.compost.capacity,calculateWindrowCapacity({geometry:d.compost.geometry,bulkDensity:d.compost.process.bulkDensity,requiredVolume:0}));
});
test('independent one-tonne municipal benchmark preserves distinct service, allocation and disposal quantities',()=>{
  const r=ready(analytic()),f=r.flows;assert.deepEqual(r.flowBasis,OPERATIONS_FLOW_BASIS);assert.equal(f.representedDays,365);near(f.generated!,1);near(f.recycled!,.2);near(f.residual!,.8);near(f.compostAllocated!,.4);near(f.compostReject!,.04);near(f.compostRetained!,.36);near(f.directLandfill!,.4);near(f.landfill!,.44);
  near(f.generated!,f.recycled!+f.compostRetained!+f.landfill!);near(f.municipalMassBalanceError!,0);near(f.fleetServiceLoad!,1);near(f.fleetDirectDelivery!,.25);near(f.fleetTransferLoad!,.75);near(f.fleetMassBalanceError!,0);near(r.economics.annualWaste,365);
  assert.equal(Object.keys(OPERATIONS_FLOW_UNITS).length,22);assert.deepEqual(Object.keys(f),Object.keys(OPERATIONS_FLOW_UNITS));for(const [key,unit] of Object.entries(OPERATIONS_FLOW_UNITS))assert.equal(unit,key==='representedDays'?'day/year':'t/day');assert.ok(Object.isFrozen(OPERATIONS_FLOW_UNITS));
});
test('independent economics arithmetic charges collection and transfer but counts service mass once',()=>{
  const d=analytic(),r=ready(d);for(const side of ['hcs','scs'] as const){const e=r.economics[side]!;let fuel=0,cost=0;for(const legName of ['collection','transfer'] as const){const leg=r.fleet[side][legName],v=legName==='collection'?d.economics[side]:d.economics.transfer,dayFuel=leg.routeKm!*v.fuelLitresPer100Km/100+leg.trips!*v.extraFuelLitresPerTrip;fuel+=dayFuel;cost+=dayFuel*d.economics.fuelPricePerLitre*365+leg.vehicles!*v.crewCostPerVehicleDay*365+leg.routeKm!*v.maintenanceCostPerKm*365+leg.vehicles!*v.purchaseCostPerVehicle/v.usefulLifeYears;}near(e.dailyFuel,fuel);near(e.annualFuel,fuel*365);near(e.annualCost,cost);near(e.costPerTonne!,cost/365);near(e.annualCO2Kg,fuel*365*d.economics.co2KgPerLitre);}
  assert.ok(r.warnings.includes('FLEET_CO2_IS_DIRECT_COMBUSTION'));d.economics.operatingDays=300;const limited=ready(d);near(limited.economics.annualWaste,300);assert.ok(limited.warnings.includes('FLEET_OPERATING_DAYS_DIFFER'));assert.deepEqual(limited.engineering,r.engineering);
});
test('manual process ledger conserves facility mass without substituting gross product into landfill',()=>{
  const d=analytic(),baseline=ready(d);d.compost.recipe={mode:'manual',amendmentMass:.1,waterMass:.2};const r=ready(d),f=r.flows;
  near(f.conditionedFeed!,.7);near(f.externalAmendment!,.1);near(f.conditioningWater!,.2);near(f.conditionedFeed!+f.processWaterAddition!,f.grossCompostProduct!+f.apparentDrySolidsLoss!+f.apparentWaterRemoval!);near(f.processMassBalanceError!,0);
  assert.deepEqual(r.engineering,baseline.engineering);near(f.landfill!,.44);near(f.compostRetained!,.36);assert.notEqual(f.grossCompostProduct,f.compostRetained);assert.ok(r.warnings.includes('COMPOST_REJECTS_NOT_PROCESS_SCREENING'));assert.ok(r.warnings.includes('REPRESENTATIVE_COMPOST_CHEMISTRY'));
  d.compost.process.productMoistureFraction=.9;const wet=ready(d);assert.ok(wet.flows.processWaterAddition!>0);assert.ok(wet.warnings.includes('COMPOST_PROCESS_WATER_ADDITION'));assert.deepEqual(wet.engineering,r.engineering);
});
for(const mode of ['manual','moisture','cn','joint'] as const)test(mode+' recipe uses active targets and preserves actual downstream composition',()=>{
  const d=analytic();d.compost.recipe={mode:'manual',amendmentMass:.2,waterMass:.3};const known=feasible(ready(d).compost.recipe);
  d.compost.recipe=mode==='manual'?{mode,amendmentMass:.2,waterMass:.3}:mode==='moisture'?{mode,targetMoisture:.55}:mode==='cn'?{mode,targetCN:known.mix.carbonNitrogenRatio!}:{mode,targetMoisture:known.mix.moistureFraction!,targetCN:known.mix.carbonNitrogenRatio!};
  const r=ready(d),recipe=feasible(r.compost.recipe);near(r.compost.aeration!.totalWetMass,recipe.mix.totalWetMass);near(r.compost.facility!.product.totalInput,recipe.mix.totalWetMass+r.compost.facility!.product.netWaterAddition);
  if(mode==='joint'){near(recipe.amendmentMass,.2);near(recipe.waterMass,.3);}if(mode==='cn'||mode==='joint')near(recipe.mix.carbonNitrogenRatio!,known.mix.carbonNitrogenRatio!);if(mode==='moisture')near(recipe.mix.moistureFraction!,.55);
});
test('portable mix snapshots retain declared mix fields and preserve chemistry in raw and aeration materials',()=>{
  const r=ready(),mix=feasible(r.compost.recipe).mix;assert.deepEqual(Object.keys(mix.components[0]).sort(),['name','wetMass','moistureFraction','carbonFraction','nitrogenFraction','waterMass','dryMass','carbonMass','nitrogenMass'].sort());assert.equal(r.compost.feed[0].hydrogenFraction,.06);assert.equal(feasible(r.compost.recipe).materials[0].oxidationFraction,.65);near(r.compost.aeration!.components[0].hydrogenMass,mix.components[0].dryMass*.65*.06);
});
test('zero generation is explicitly replayed with zero fleet, zero automatic additions and null unit costs',()=>{
  const d=make();d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});const r=ready(d);assert.equal(r.fleet.hcs.total.vehicles,0);assert.equal(r.fleet.scs.total.vehicles,0);assert.equal(r.economics.annualWaste,0);assert.equal(r.economics.hcs!.costPerTonne,null);assert.equal(r.economics.scs!.co2KgPerTonne,null);const recipe=feasible(r.compost.recipe);assert.equal(recipe.noIncomingFeed,true);assert.equal(recipe.amendmentMass,0);assert.equal(recipe.waterMass,0);assert.equal(recipe.mix.moistureFraction,null);assert.equal(r.compost.facility!.totalWindrows,0);assert.equal(r.compost.aeration!.oxygenDemand,0);assert.equal(r.flows.grossCompostProduct,0);assert.ok(r.warnings.includes('NO_INCOMING_COMPOST_FEED'));
});
test('manual additions with no incoming feed remain external and never invent municipal disposal or gas',()=>{
  const d=make();d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});d.compost.recipe={mode:'manual',amendmentMass:2,waterMass:1};const r=ready(d);assert.equal(r.flows.generated,0);assert.equal(r.flows.compostAllocated,0);assert.equal(r.flows.landfill,0);assert.equal(r.flows.conditionedFeed,3);assert.ok(r.flows.grossCompostProduct!>0);assert.equal(r.engineering.summary.gas.totalAcceptedMass,0);assert.ok(r.warnings.includes('MANUAL_ADDITIONS_WITHOUT_FEED'));
});
test('infeasible recipe has a fixed portable reason and clears every unavailable process output',()=>{
  const d=make(),prior=ready(d);assert.ok(prior.compost.facility);d.compost.recipe={mode:'moisture',targetMoisture:.1};const r=ready(d);assert.deepEqual(r.compost.recipe,{feasible:false,reason:'NO_FEASIBLE_RECIPE'});assert.equal(r.compost.aeration,null);assert.equal(r.compost.facility,null);assert.ok(r.compost.initial.totalWetMass>0);assert.ok(r.compost.geometry.volume>0);assert.ok(r.warnings.includes('COMPOST_RECIPE_INFEASIBLE'));
  for(const k of ['externalAmendment','conditioningWater','conditionedFeed','processWaterAddition','grossCompostProduct','apparentDrySolidsLoss','apparentWaterRemoval','processMassBalanceError'] as const)assert.equal(r.flows[k],null);assert.deepEqual(r.engineering,prior.engineering);
});
test('valid infeasible routes retain solver rows, explicit warnings and null economics for that system',()=>{
  const d=make();d.fleet.zones[0].collectionKm=10000;const r=ready(d);assert.equal(r.fleet.hcs.feasible,false);assert.equal(r.fleet.scs.feasible,false);assert.equal(r.fleet.hcs.total.vehicles,null);assert.equal(r.economics.hcs,null);assert.equal(r.economics.scs,null);assert.equal(r.economics.annualCostDifference,null);assert.ok(r.warnings.includes('FLEET_HCS_INFEASIBLE'));assert.ok(r.warnings.includes('FLEET_SCS_INFEASIBLE'));assert.equal(r.fleet.rows[0].collectionKm,10000);
});
test('missing city, invalid ordering and existing engineering failures propagate with no fallback',()=>{
  const d=make();d.engineering.project=projectDocumentFromDraft(blankProjectDraft('missing-operations'));assert.deepEqual(replayOperationsProject(d),{status:'MISSING_INPUT',issues:[{section:'project',code:'MISSING_INPUT'}],result:null});
  const order=make();order.engineering.project=editProjectDocument(order.engineering.project,{designYear:2030});assert.deepEqual(replayOperationsProject(order),{status:'INVALID',issues:[{section:'project',code:'INVALID_INPUT'}],result:null});const landfill=make();landfill.engineering.landfill.compactedDensity=0;invalid(landfill,'landfill');const gas=make();gas.engineering.gas.energy.electricalEfficiency=0;invalid(gas,'gas');
});
test('finite but physically invalid network, economics and process controls return fixed calculation stages',()=>{
  for(const change of [(d:OperationsProject)=>d.fleet.zones[0].share=.9,(d:OperationsProject)=>d.fleet.zones[0].collectionKm=-1,(d:OperationsProject)=>d.fleet.assumptions.hcs.nominalPayload=0]){const d=make();change(d);assert.doesNotThrow(()=>parseOperationsProject(d));invalid(d,'fleet');}
  for(const change of [(d:OperationsProject)=>d.economics.operatingDays=366.5,(d:OperationsProject)=>d.economics.operatingDays=0,(d:OperationsProject)=>d.economics.hcs.usefulLifeYears=0,(d:OperationsProject)=>d.economics.fuelPricePerLitre=-1,(d:OperationsProject)=>d.economics.hcs.purchaseCostPerVehicle=Number.MAX_VALUE]){const d=make();change(d);assert.doesNotThrow(()=>parseOperationsProject(d));invalid(d,'economics');}
  for(const change of [(d:OperationsProject)=>d.compost.feed[0].share=.9,(d:OperationsProject)=>d.compost.air.airDensity=0,(d:OperationsProject)=>d.compost.process.activeDays=-1,(d:OperationsProject)=>d.compost.process.productMoistureFraction=1,(d:OperationsProject)=>d.compost.geometry.height=0]){const d=make();change(d);assert.doesNotThrow(()=>parseOperationsProject(d));invalid(d,'compost');}
});
test('every material property remains validated before an infeasible recipe and at zero incoming mass',()=>{
  for(const key of ['moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','oxidationFraction'] as const)for(const where of ['feed','amendment'] as const)for(const empty of [false,true]){const d=make();if(empty)d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});d.compost.recipe={mode:'moisture',targetMoisture:.1};(where==='feed'?d.compost.feed[0].material:d.compost.amendment)[key]=1.1;invalid(d,'compost');}
  for(const change of [(d:OperationsProject)=>d.compost.air.oxygenMassFraction=0,(d:OperationsProject)=>d.compost.process.bulkDensity=0,(d:OperationsProject)=>d.compost.geometry.baseWidth=0,(d:OperationsProject)=>d.compost.recipe={mode:'joint',targetCN:-1,targetMoisture:.55}]){const d=make();d.engineering.project=editProjectDocument(d.engineering.project,{basePopulation:0});change(d);invalid(d,'compost');}
});
test('unavailable downstream controls are not independently executed when conditioning has no solution',()=>{
  const d=make();d.compost.recipe={mode:'moisture',targetMoisture:.1};d.compost.air.airDensity=0;d.compost.process.activeDays=-1;const r=ready(d);assert.equal(r.compost.aeration,null);assert.equal(r.compost.facility,null);
  d.compost.process.bulkDensity=0;invalid(d,'compost');
});
for(const [key,value] of [['maxPayload',1e16],['vehicleVolume',1e16],['maxPayload',1e308]] as const)test('portable SCS '+key+'='+value+' reports unsafe or overflowing capacity as fleet INVALID',()=>{
  const d=make();d.fleet.assumptions.scs[key]=value;assert.doesNotThrow(()=>parseOperationsProject(d));
  const city=replayProjectDocument(d.engineering.project),row=city.annual![d.engineering.project.parameters.designYear.value!-city.scenario!.projection.startYear];
  const unchanged=compareFleetNetwork(row.dailyGenerated,d.fleet.zones,d.fleet.assumptions);assert.ok(unchanged.rows.some(r=>!Number.isSafeInteger(r.scs.volumeLimit)||!Number.isSafeInteger(r.scs.massLimit)));invalid(d,'fleet');
});
test('six editable network knobs can vary while every other effective coefficient must match its basis',()=>{
  for(const basis of ['synthetic','historical'] as const){const d=make();d.fleet.basis=basis;d.fleet.assumptions=canonicalFleetAssumptions(basis);assert.equal(d.fleet.assumptions.hcs.depotMinutes,basis==='synthetic'?10:0);assert.equal(ready(d).fleet.rows.length,3);
    const editable={hcs:['nominalPayload','shiftHours','offRouteFraction'],scs:['vehicleVolume','maxPayload','shiftHours','offRouteFraction'],transfer:['nominalPayload','shiftHours','offRouteFraction']};
    for(const group of ['hcs','scs','transfer'] as const)for(const key of Object.keys(d.fleet.assumptions[group]))if(!editable[group].includes(key)){const other=structuredClone(d);(other.fleet.assumptions[group] as Record<string,number>)[key]+=.001;assert.throws(()=>parseOperationsProject(other),group+'.'+key);}
    for(const group of Object.values(d.fleet.assumptions)){group.shiftHours=9;group.offRouteFraction=.1;}d.fleet.assumptions.hcs.nominalPayload=6;d.fleet.assumptions.scs.vehicleVolume=22;d.fleet.assumptions.scs.maxPayload=11;d.fleet.assumptions.transfer.nominalPayload=24;assert.doesNotThrow(()=>parseOperationsProject(d));assert.equal(ready(d).fleet.hcs.feasible,true);
  }
  const d=make();d.fleet.assumptions.scs.shiftHours++;assert.throws(()=>parseOperationsProject(d));d.fleet.assumptions=canonicalFleetAssumptions('synthetic');d.fleet.assumptions.transfer.offRouteFraction=.2;assert.throws(()=>parseOperationsProject(d));
  const fresh=canonicalFleetAssumptions('historical');fresh.hcs.utilization=0;assert.equal(canonicalFleetAssumptions('historical').hcs.utilization,.9);
});
test('effective defaults, new model identity and strict discriminated recipe keys are mandatory',()=>{
  const d=make();for(const group of ['hcs','scs','transfer'] as const){const x=structuredClone(d);delete (x.fleet.assumptions[group] as Partial<typeof x.fleet.assumptions[typeof group]>).depotMinutes;assert.throws(()=>parseOperationsProject(x));}
  for(const value of [{...d,schemaVersion:2},{...d,kind:'openenviro-engineering-project'},{...d,model:{id:d.model.id,fingerprint:'sha256:bad'}},{...d,model:{...d.model,id:'connected-landfill-gas-v1'}}])assert.throws(()=>parseOperationsProject(value));
  for(const recipe of [{mode:'joint',targetMoisture:.55},{mode:'moisture',targetMoisture:.55,targetCN:30},{mode:'manual',amendmentMass:0,waterMass:0,targetMoisture:.55},{mode:'cn',targetCN:30,waterMass:0},{mode:'automatic'}])assert.throws(()=>parseOperationsProject({...d,compost:{...d.compost,recipe}}));
});
test('strict nested boundary rejects unexpected objects and accessors without invoking user code',()=>{
  const d=make();let called=0;const getter={...d};Object.defineProperty(getter,'compost',{get(){called++;return d.compost;},enumerable:true});
  for(const value of [null,[],{...d,extra:1},Object.create(d),Object.assign({...d},{[Symbol('extra')]:1}),getter])assert.throws(()=>parseOperationsProject(value));
  const air={...d.compost.air};Object.defineProperty(air,'airDensity',{get(){called++;return 1;},enumerable:true});assert.throws(()=>parseOperationsProject({...d,compost:{...d.compost,air}}));
  const recipe={mode:'manual',amendmentMass:0,waterMass:0};Object.defineProperty(recipe,'mode',{get(){called++;return 'manual';},enumerable:true});assert.throws(()=>parseOperationsProject({...d,compost:{...d.compost,recipe}}));assert.equal(called,0);
  for(const value of [null,undefined,'1',true,NaN,Infinity,-Infinity])assert.throws(()=>parseOperationsProject({...d,economics:{...d.economics,fuelPricePerLitre:value}}));
  for(const g of Object.values(d.fleet.assumptions))g.offRouteFraction=-0;d.compost.recipe={mode:'manual',amendmentMass:-0,waterMass:-0};const parsed=parseOperationsProject(d);assert.equal(Object.is(parsed.fleet.assumptions.hcs.offRouteFraction,-0),false);assert.equal(Object.is((parsed.compost.recipe as {waterMass:number}).waterMass,-0),false);
});
test('bounded arrays reject sparse, extended, subclass and accessor inputs before evaluating elements',()=>{
  const d=make();let called=0;for(const field of ['zones','feed'] as const){const original=field==='zones'?d.fleet.zones:d.compost.feed,max=field==='zones'?30:12;const accessor=[original[0]];Object.defineProperty(accessor,'0',{get(){called++;return original[0]},enumerable:true});class NonPlain extends Array<unknown>{};const subclass=new NonPlain();subclass.push(original[0]);
    for(const rows of [[],Array(1),accessor,Object.assign([...original],{extra:1}),Object.assign([...original],{[Symbol('extra')]:1}),subclass,Array.from({length:max+1},()=>original[0])])assert.throws(()=>parseOperationsProject(field==='zones'?{...d,fleet:{...d.fleet,zones:rows}}:{...d,compost:{...d.compost,feed:rows}}));
  }assert.equal(called,0);
});
test('source notes and UTF16 names retain portable ECMAScript trimming with no NEL ambiguity',()=>{
  const d=make();d.provenance.fleet={status:'HISTORICAL_REFERENCE',note:'User declaration only.'};assert.deepEqual(parseOperationsProject(d).provenance,d.provenance);
  for(const status of ['verified','synthetic',null])assert.throws(()=>parseOperationsProject({...d,provenance:{...d.provenance,fleet:{status,note:''}}}));for(const note of ['x'.repeat(2001),'bad\u0000','bad\ud800'])assert.throws(()=>parseOperationsProject({...d,provenance:{...d.provenance,compost:{status:'SYNTHETIC',note}}}));
  for(const name of ['', '   ','\ufeff','a\u0085b','x'.repeat(161),'😀'.repeat(81),'bad\ud800'])for(const field of ['zone','material'] as const){const x=structuredClone(d);if(field==='zone')x.fleet.zones[0].name=name;else x.compost.feed[0].material.name=name;assert.throws(()=>parseOperationsProject(x));}
  for(const name of ['Örnek İstanbul','Δοκιμή','材料','😀'.repeat(80),'\ufeffFibre\ufeff']){const x=structuredClone(d);x.fleet.zones[0].name=name;x.compost.feed[0].material.name=name;assert.equal(parseOperationsProject(x).fleet.zones[0].name,name);const r=ready(x);assert.equal(r.fleet.rows[0].name,name);assert.equal(r.compost.feed[0].name,name);assert.equal(r.compost.initial.components[0].name,name.trim());}
  const duplicate=make();duplicate.fleet.zones[1].name='\ufeff'+duplicate.fleet.zones[0].name;invalid(duplicate,'fleet');const duplicateFeed=make();duplicateFeed.compost.amendment.name='\ufeff'+duplicateFeed.compost.feed[0].material.name;invalid(duplicateFeed,'compost');
});
test('generated water names avoid trimmed material collisions in all reported stages',()=>{
  const d=make();d.compost.amendment.name='\ufeffAdded water';d.compost.recipe={mode:'manual',amendmentMass:0,waterMass:2};const r=ready(d),recipe=feasible(r.compost.recipe);assert.equal(recipe.materials.at(-1)!.name,'Added water 2');assert.equal(recipe.mix.components.at(-1)!.name,'Added water 2');assert.equal(r.compost.aeration!.components.at(-1)!.name,'Added water 2');
});
test('fresh replay ignores caller mutation and never mutates captured inputs',()=>{
  const d=make(),before=JSON.stringify(d),r=ready(d);r.fleet.rows[0].dailyWaste=0;r.compost.feed[0].wetMass=0;r.flows.generated=0;r.engineering.tables.gas.rows[0][0]=0;const again=ready(d);assert.ok(again.fleet.rows[0].dailyWaste>0);assert.ok(again.compost.feed[0].wetMass>0);assert.ok(again.flows.generated!>0);assert.equal(again.engineering.tables.gas.rows[0][0],2031);assert.equal(JSON.stringify(d),before);
});
test('maximum 200 intake plus 200 closure years, 30 zones and 12 feeds remain bounded without dropping rows',t=>{
  const d=make();d.engineering.project=editProjectDocument(d.engineering.project,{endYear:2230,designYear:2230,annualPopulationGrowth:0});d.engineering.landfill.yearsPerPhase=1;d.engineering.gas.postClosureYears=200;
  d.fleet.zones=Array.from({length:30},(_,i)=>({name:('Zone '+i+' ').padEnd(160,'z'),share:1/30,collectionKm:12+i,transferKm:i%3===0?null:30+i}));d.compost.feed=Array.from({length:12},(_,i)=>({share:1/12,material:{...d.compost.feed[0].material,name:('Feed '+i+' ').padEnd(160,'f')}}));for(const p of Object.values(d.provenance))p.note='n'.repeat(2000);for(const p of Object.values(d.engineering.provenance))p.note='n'.repeat(2000);
  const replay=replayOperationsProject(d);assert.equal(replay.status,'READY');const r=replay.result!;assert.equal(r.engineering.tables.waste.rows.length,200);assert.equal(r.engineering.tables.landfill.rows.length,200);assert.equal(r.engineering.tables.phases.rows.length,200);assert.equal(r.engineering.tables.stress.rows.length,200);assert.equal(r.engineering.tables.gas.rows.length,400);assert.equal(r.fleet.rows.length,30);assert.equal(r.compost.feed.length,12);
  const inputBytes=projectJsonBytes(d),resultBytes=projectJsonBytes(replay);assert.ok(inputBytes.length<=512*1024);assert.ok(resultBytes.length<=512*1024);assert.ok(inputBytes.length+resultBytes.length+16384<1024*1024);assert.deepEqual(JSON.parse(JSON.stringify(readProjectJson(resultBytes))),JSON.parse(JSON.stringify(replay)));t.diagnostic(`Maximum fixture: project ${inputBytes.length} bytes; results ${resultBytes.length} bytes; conservative archive estimate ${inputBytes.length+resultBytes.length+16384} bytes.`);
});
