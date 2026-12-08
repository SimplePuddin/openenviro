import test from 'node:test'
import assert from 'node:assert/strict'
import {createOperationsProject,canonicalFleetAssumptions,replayOperationsProject,type OperationsProject} from '../src/operationsProject.ts'
import {createEngineeringProject} from '../src/engineeringProject.ts'
import {syntheticLandfillScenario,syntheticGasDefaults,syntheticFleetNetwork,syntheticCompostDefaults} from '../src/syntheticExpertDefaults.ts'
import {EXAMPLE_FLEET_ECONOMICS} from '../src/fleetEconomics.ts'
import {syntheticProjectDraft} from '../src/projectStarter.ts'
import {projectDocumentFromDraft,editProjectDocument} from '../src/projectDocument.ts'
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts'
import {createOperationsBridge} from '../../../apps/web/src/operationsBridge.ts'
import {fleetSettingsDraft,economicsSettingsDraft,compostSettingsDraft,compostSettingsFromDraft,type CompostRaw} from '../../../apps/web/src/operationsLabAdapters.ts'
import {operationsInputRows,operationsResultRows,operationsBasisRows} from '../../../apps/web/src/operationsReview.ts'
import {operationsLabel,operationsCopy} from '../../../apps/web/src/operationsWorkspaceCopy.ts'

function fixture():OperationsProject{
 const {projection:lp,...landfill}=syntheticLandfillScenario(),{projection:gp,...gas}=syntheticGasDefaults(),c=syntheticCompostDefaults();assert.ok(lp&&gp)
 const engineering=createEngineeringProject(projectDocumentFromDraft(syntheticProjectDraft('medium','operations-adapter-test')),{...landfill,maxSiteArea:landfill.maxSiteArea!,geometry:{...landfill.geometry,supportAreaFraction:landfill.geometry.supportAreaFraction!}},gas)
 return createOperationsProject(engineering,{basis:'synthetic',zones:syntheticFleetNetwork().zones,assumptions:canonicalFleetAssumptions('synthetic')},EXAMPLE_FLEET_ECONOMICS,{feed:c.feed,amendment:c.amendment,recipe:{mode:'moisture',targetMoisture:.55},air:{oxygenMassFraction:.2315,airDensity:1.204,airFactor:2,deliveryHours:24},geometry:c.geometry,process:{bulkDensity:.55,activeDays:28,curingDays:21,volumeReductionFraction:.35,supportAreaFraction:.25,drySolidsLossFraction:.35,productMoistureFraction:.4}})
}
function dormant():CompostRaw{return {feedMass:'invalid dormant feed',feed:[{id:91,share:'incomplete share',properties:{name:'raw name',moistureFraction:'?',carbonFraction:'?',nitrogenFraction:'?',hydrogenFraction:'?',oxygenFraction:'?',oxidationFraction:'?'}}],amendment:{name:'old amendment',moistureFraction:'?',carbonFraction:'?',nitrogenFraction:'?',hydrogenFraction:'?',oxygenFraction:'?',oxidationFraction:'?'},mode:'joint',targetMoisture:'invalid moisture',targetCN:'invalid C/N',manualAmendment:'invalid addition',manualWater:'invalid water',air:{oxygen:'?',density:'?',factor:'?',hours:'?'},geometry:{baseWidth:'?',topWidth:'?',height:'?',length:'?',aisleWidth:'?',endClearance:'?'},process:{density:'?',active:'?',curing:'?',reduction:'?',support:'?',loss:'?',productMoisture:'?'}}}

test('fleet draft changes actual coefficient basis and all six controls, preserving direct-delivery null',()=>{
 const d=fixture().fleet;d.basis='historical';d.assumptions=canonicalFleetAssumptions('historical');d.assumptions.hcs.nominalPayload=6;d.assumptions.scs.vehicleVolume=22;d.assumptions.scs.maxPayload=11;d.assumptions.transfer.nominalPayload=24
 for(const a of Object.values(d.assumptions)){a.shiftHours=9;a.offRouteFraction=.17}
 d.zones[0].name='  Manual zone name  ';d.zones[0].share=.21
 const before=structuredClone(d),next=fleetSettingsDraft(d);assert.equal(next.origin,'historical');assert.deepEqual(next.operating,{shift:'9',offRoute:'17',hcsPayload:'6',scsVolume:'22',scsPayload:'11',transferPayload:'24'});assert.equal(next.zones[0].name,d.zones[0].name);assert.equal(next.zones[0].share,'21');assert.equal(next.zones[2].transferKm,'');assert.deepEqual(next.zones.map(z=>z.id),[1,2,3]);assert.deepEqual(d,before)
})
test('fleet preparation refuses separate shifts and nonfinite or unrepresentable percentages',()=>{
 const d=fixture().fleet;d.assumptions.scs.shiftHours=9;assert.throws(()=>fleetSettingsDraft(d),/shared controls/);d.assumptions.scs.shiftHours=d.assumptions.hcs.shiftHours;d.zones[0].share=Number.MAX_VALUE;assert.throws(()=>fleetSettingsDraft(d),/finite/)
})
test('economics draft retains all explicit vehicle and operating assumptions without monetary conversion',()=>{
 const d=fixture().economics;d.operatingDays=300;d.fuelPricePerLitre=2.75;d.co2KgPerLitre=2.6;d.transfer.purchaseCostPerVehicle=123456
 const next=economicsSettingsDraft(d);assert.equal(next.days,'300');assert.equal(next.fuelPrice,'2.75');assert.equal(next.factor,'2.6');for(const system of ['hcs','scs','transfer'] as const)for(const [key,value] of Object.entries(d[system]))assert.equal(next.drafts[system][key as keyof typeof d.hcs],String(value));d.hcs.usefulLifeYears=Infinity;assert.throws(()=>economicsSettingsDraft(d),/finite/)
})
for(const mode of ['manual','moisture','cn','joint'] as const)test('compost '+mode+' applies active recipe fields and preserves all inactive raw controls',()=>{
 const before=dormant(),settings=fixture().compost;settings.recipe=mode==='manual'?{mode,amendmentMass:2.75,waterMass:.625}:mode==='moisture'?{mode,targetMoisture:.57}:mode==='cn'?{mode,targetCN:31}:{mode,targetMoisture:.57,targetCN:31}
 settings.process.supportAreaFraction=2.5;settings.feed[0].material.name='manual'
 const next=compostSettingsDraft(before,settings);assert.equal(next.feedMass,before.feedMass);assert.deepEqual(before,dormant());assert.deepEqual(next.feed.map(row=>row.id),[0,1]);assert.equal(next.feed[0].properties.name,'manual');assert.equal(next.process.support,'250');assert.equal(next.air.oxygen,'23.150000000000002')
 if(mode==='manual'){assert.equal(next.manualAmendment,'2.75');assert.equal(next.manualWater,'0.625');assert.equal(next.targetMoisture,before.targetMoisture);assert.equal(next.targetCN,before.targetCN)}else{assert.equal(next.manualAmendment,before.manualAmendment);assert.equal(next.manualWater,before.manualWater);assert.equal(next.targetMoisture,mode==='cn'?before.targetMoisture:String(.57*100));assert.equal(next.targetCN,mode==='moisture'?before.targetCN:'31')}
 const round=compostSettingsFromDraft(next);assert.deepEqual(round.recipe,settings.recipe);assert.deepEqual(round.feed,settings.feed);assert.deepEqual(round.geometry,settings.geometry);assert.deepEqual(round.process,settings.process)
})
test('compost capture consumes normalized canonical controls and ignores malformed dormant recipe strings',()=>{
 const next=compostSettingsDraft(dormant(),fixture().compost);next.air.density='1.204';next.process.active='2.8e1';next.targetMoisture='5.5e1';const parsed=compostSettingsFromDraft(next);assert.equal(parsed.air.airDensity,1.204);assert.equal(parsed.process.activeDays,28);assert.deepEqual(parsed.recipe,{mode:'moisture',targetMoisture:.55});next.feed[0].properties.carbonFraction='101';assert.throws(()=>compostSettingsFromDraft(next),/fraction/)
})
test('infeasible recipe retains finite inactive downstream values while refusing nonnumeric portable settings',()=>{
 const d=fixture();d.compost.recipe={mode:'moisture',targetMoisture:.1};d.compost.air.airDensity=0;d.compost.process.activeDays=-1;const next=compostSettingsDraft(dormant(),d.compost);assert.equal(next.process.active,'-1');assert.deepEqual(compostSettingsFromDraft(next),d.compost);assert.equal(replayOperationsProject(d).status,'READY');next.air.density='unknown';assert.throws(()=>compostSettingsFromDraft(next),/finite/)
})
test('compost overflow is rejected in preparation without modifying the previous raw draft',()=>{
 const old=dormant(),d=fixture().compost;d.process.supportAreaFraction=Number.MAX_VALUE;assert.throws(()=>compostSettingsDraft(old,d),/finite/);assert.deepEqual(old,dormant())
})

function slot<T>(name:string,input:T,events:string[]){
 type Status=ReturnType<EngineeringAdapter<T>['read']>['status']
 let state={input:structuredClone(input) as T|null,raw:{id:91,text:'  invalid dormant text  ',source:'manual'},provenance:{status:'SYNTHETIC' as Status,baseline:'original-'+name}},fail=false
 const token=()=>JSON.stringify(state)
 const adapter:EngineeringAdapter<T>={read:()=>({input:state.input,status:state.provenance.status,token:token()}),prepare:value=>{if(fail)throw new Error('Rejected '+name);const before=structuredClone(state),after={...structuredClone(state),input:structuredClone(value),provenance:{status:'EDITED_ASSUMPTIONS' as Status,baseline:''}};return {nextToken:JSON.stringify(after),apply:()=>{events.push(name);state=after},restore:()=>{events.push('restore-'+name);state=before}}}}
 return {adapter,read:()=>structuredClone(state),edit:()=>{state.raw.text+=' changed'},source:()=>{state.raw.source='linked'},provenance:()=>{state.provenance.status='EDITED_ASSUMPTIONS'},invalid:()=>{state.input=null},reject:()=>{fail=true}}
}
function setup(){const initial=fixture(),events:string[]=[],engineering=createEngineeringBridge(),operations=createOperationsBridge(engineering),slots={landfill:slot('landfill',initial.engineering.landfill,events),gas:slot('gas',initial.engineering.gas,events),fleet:slot('fleet',initial.fleet,events),economics:slot('economics',initial.economics,events),compost:slot('compost',initial.compost,events)};engineering.registerLandfill(slots.landfill.adapter);engineering.registerGas(slots.gas.adapter);operations.registerFleet(slots.fleet.adapter);operations.registerEconomics(slots.economics.adapter);operations.registerCompost(slots.compost.adapter);const snapshot=()=>Object.fromEntries(Object.entries(slots).map(([k,v])=>[k,v.read()]));return {initial,events,engineering,operations,slots,snapshot}}
const groups=['landfill','gas','fleet','economics','compost'] as const
test('operations capture clones all actual groups and retains their declared provenance',()=>{
 const s=setup(),c=s.operations.capture();assert.deepEqual(c.fleet,s.initial.fleet);assert.deepEqual(c.economics,s.initial.economics);assert.deepEqual(c.compost,s.initial.compost);assert.deepEqual(c.tokens,s.operations.tokens());assert.deepEqual(c.statuses,{fleet:'SYNTHETIC',economics:'SYNTHETIC',compost:'SYNTHETIC'});c.compost.feed[0].material.name='changed';assert.notEqual(s.operations.capture().compost.feed[0].material.name,'changed')
})
test('operations require mounted adapters and stale cleanup cannot unregister replacements',()=>{
 const s=setup(),b=createOperationsBridge(s.engineering);assert.throws(()=>b.tokens(),/not ready/);const cleanup=b.registerFleet(s.slots.fleet.adapter);b.registerFleet({...s.slots.fleet.adapter});cleanup();b.registerEconomics(s.slots.economics.adapter);b.registerCompost(s.slots.compost.adapter);assert.doesNotThrow(()=>b.capture());s.slots.economics.invalid();assert.throws(()=>b.capture(),/Correct/)
})
for(const group of groups)test(group+' failed preparation prevents every model and city write',()=>{
 const s=setup(),before=s.snapshot();s.slots[group].reject();assert.throws(()=>s.operations.prepare(s.initial,s.operations.tokens()),/Rejected/);assert.deepEqual(s.events,[]);assert.deepEqual(s.snapshot(),before)
})
for(const group of groups)test(group+' changed raw text rejects an operations commit before all writes',()=>{
 const s=setup(),p=s.operations.prepare(s.initial,s.operations.tokens());s.slots[group].edit();const before=s.snapshot();assert.throws(()=>p.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.events,[]);assert.deepEqual(s.snapshot(),before)
})
test('equal canonical values with changed provenance or dormant source selectors are stale',()=>{
 for(const change of ['provenance','source'] as const){const s=setup(),tokens=s.operations.tokens();s.slots.fleet[change]();assert.throws(()=>s.operations.prepare(s.initial,tokens),/changed/);assert.deepEqual(s.events,[])}
})
test('rejected city application cannot leave any of five models changed',()=>{
 const s=setup(),before=s.snapshot(),p=s.operations.prepare(s.initial,s.operations.tokens());assert.throws(()=>p.commit(()=>{throw new Error('City dirty or stale')}),/City dirty/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])
})
test('one synchronous combined transaction repairs invalid local drafts and exactly restores them once',()=>{
 const s=setup();s.slots.compost.invalid();s.slots.fleet.edit();s.slots.economics.source();const before=s.snapshot(),p=s.operations.prepare(s.initial,s.operations.tokens());p.commit(()=>s.events.push('city'));assert.deepEqual(s.events,['city','fleet','economics','compost','landfill','gas']);assert.deepEqual(s.operations.tokens(),p.nextTokens);assert.deepEqual(s.operations.capture().compost,s.initial.compost);assert.throws(()=>p.commit(()=>{}),/already applied/);p.revert(()=>s.events.push('old-city'));assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events.slice(6),['old-city','restore-fleet','restore-economics','restore-compost','restore-landfill','restore-gas']);assert.throws(()=>p.revert(()=>{}),/No operations/)
})
for(const group of groups)test(group+' intervening edit guards operations revert without overwriting new raw values',()=>{
 const s=setup(),p=s.operations.prepare(s.initial,s.operations.tokens());p.commit(()=>{});s.slots[group].edit();const before=s.snapshot(),count=s.events.length;assert.throws(()=>p.revert(()=>s.events.push('old-city')),/changed/);assert.equal(s.events.length,count);assert.deepEqual(s.snapshot(),before)
})
test('rejected city revert leaves all applied operating and engineering snapshots intact',()=>{
 const s=setup(),p=s.operations.prepare(s.initial,s.operations.tokens());p.commit(()=>{});const before=s.snapshot(),count=s.events.length;assert.throws(()=>p.revert(()=>{throw new Error('City changed')}),/City changed/);assert.deepEqual(s.snapshot(),before);assert.equal(s.events.length,count)
})
test('operations application invalidates a previous engineering model-token revert',()=>{
 const s=setup(),old=s.engineering.prepare(s.initial.engineering,s.engineering.tokens());old.commit(()=>{});const next=structuredClone(s.initial);next.engineering.landfill.compactedDensity=.81;const p=s.operations.prepare(next,s.operations.tokens());p.commit(()=>{});assert.throws(()=>old.revert(()=>{}),/changed/);p.revert(()=>{});assert.doesNotThrow(()=>old.revert(()=>{}))
})

function flatten(value:unknown,prefix:string):[string,unknown][]{return value!==null&&typeof value==='object'?Object.entries(value).flatMap(([key,v])=>flatten(v,prefix+'.'+key)):[[prefix,value]]}
test('complete operations review preserves every canonical input and full stage leaf with localized labels and explicit units',()=>{
 const cases=[fixture(),fixture(),fixture(),fixture()];cases[1].compost.recipe={mode:'manual',amendmentMass:2,waterMass:1};cases[2].compost.recipe={mode:'moisture',targetMoisture:.1};cases[2].fleet.zones[0].collectionKm=10000;cases[3].engineering.project=editProjectDocument(cases[3].engineering.project,{basePopulation:0})
 for(const d of cases){d.compost.feed[0].material.name='manual';d.fleet.zones[0].name='historical';const result=replayOperationsProject(d).result;assert.ok(result)
  const groups=[...(['fleet','economics','compost'] as const).map(section=>({actual:operationsInputRows(d,section),expected:flatten(d[section],section)})),...(['flows','fleet','economics','compost'] as const).map(section=>({actual:operationsResultRows(result,section),expected:flatten(result[section],section)})),{actual:operationsBasisRows(result),expected:flatten(result.flowBasis,'flowBasis')}]
  for(const {actual,expected} of groups){assert.equal(actual.length,expected.length);assert.deepEqual(actual.map(row=>[row.path,row.value]),expected);assert.equal(new Set(actual.map(row=>row.path)).size,actual.length);for(const row of actual){assert.ok(row.unit);for(const language of ['en','tr','de'] as const){for(const key of row.labels)assert.ok(operationsLabel(language,key));if(row.unit==='category')assert.ok(operationsLabel(language,String(row.value)))}}}
  assert.equal(operationsInputRows(d,'compost').find(row=>row.path==='compost.feed.0.material.name')!.value,'manual');for(const language of ['tr','de'] as const){assert.notEqual(operationsLabel(language,'fuelPricePerLitre'),operationsLabel('en','fuelPricePerLitre'));assert.notEqual(operationsCopy(language).ledger,operationsCopy('en').ledger)}
 }
})
test('review units distinguish service flows, inventory capacity, geometry, fuel and arbitrary currency',()=>{
 const d=fixture(),r=replayOperationsProject(d).result!,rows=new Map([...operationsInputRows(d,'economics'),...operationsResultRows(r,'fleet'),...operationsResultRows(r,'economics'),...operationsResultRows(r,'compost')].map(x=>[x.path,x.unit]));assert.equal(rows.get('economics.fuelPricePerLitre'),'CU/L');assert.equal(rows.get('economics.hcs.annualFuel'),'L/year');assert.equal(rows.get('economics.hcs.annualCost'),'CU/year');assert.equal(rows.get('fleet.rows.0.hcs.capacityPerVehicle'),'t/(vehicle day)');assert.equal(rows.get('compost.capacity.massPerWindrow'),'t');assert.equal(rows.get('compost.facility.product.grossWetProduct'),'t/day');assert.equal(rows.get('compost.facility.totalAreaHa'),'ha');assert.equal(rows.get('compost.aeration.equivalentHourlyAirVolume'),'m3/h')
})
