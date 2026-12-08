import test from 'node:test'
import assert from 'node:assert/strict'
import {syntheticFleetDraft,syntheticLandfillScenario,syntheticGasDefaults,syntheticFleetNetwork,syntheticCompostDefaults} from '../src/syntheticExpertDefaults.ts'
import {createEngineeringProject} from '../src/engineeringProject.ts'
import {createOperationsProject,canonicalFleetAssumptions} from '../src/operationsProject.ts'
import {createTransportProject,replayTransportProject,type TransportProject} from '../src/transportProject.ts'
import {TRANSPORT_LOAD_STREAMS,resolveTransportLoad} from '../src/transportLoad.ts'
import {EXAMPLE_FLEET_ECONOMICS} from '../src/fleetEconomics.ts'
import {compareFleetNetwork} from '../src/fleetComparison.ts'
import {syntheticProjectDraft} from '../src/projectStarter.ts'
import {projectDocumentFromDraft} from '../src/projectDocument.ts'
import {initialTransportLoads,routeSettingsFromDraft,transportRoutesFromDraft,transportSettingsDraft,validatedFleetNetworkResult,type TransportRaw} from '../../../apps/web/src/transportLabAdapters.ts'
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts'
import {createOperationsBridge} from '../../../apps/web/src/operationsBridge.ts'
import {createTransportBridge,type TransportRouteAdapter} from '../../../apps/web/src/transportBridge.ts'
import {transportInputRows,transportResultRows,transportLabel} from '../../../apps/web/src/transportReview.ts'
import {transportCopy,transportControlCopy} from '../../../apps/web/src/transportWorkspaceCopy.ts'

function raw():TransportRaw{const d=syntheticFleetDraft();return {drafts:{hcs:{...d},scs:{...d},transfer:{...d,nominalPayload:'22',haulOneWayKm:'30',pickupMinutes:'8',unloadingMinutes:'6'}},loads:initialTransportLoads(),mode:'scs'}}
function fixture():TransportProject{
 const {projection:lp,...landfill}=syntheticLandfillScenario(),{projection:gp,...gas}=syntheticGasDefaults(),c=syntheticCompostDefaults();assert.ok(lp&&gp)
 const engineering=createEngineeringProject(projectDocumentFromDraft(syntheticProjectDraft('medium','transport-adapter-test')),{...landfill,maxSiteArea:landfill.maxSiteArea!,geometry:{...landfill.geometry,supportAreaFraction:landfill.geometry.supportAreaFraction!}},gas)
 const operations=createOperationsProject(engineering,{basis:'synthetic',zones:syntheticFleetNetwork().zones,assumptions:canonicalFleetAssumptions('synthetic')},EXAMPLE_FLEET_ECONOMICS,{feed:c.feed,amendment:c.amendment,recipe:{mode:'moisture',targetMoisture:.55},air:{oxygenMassFraction:.2315,airDensity:1.204,airFactor:2,deliveryHours:24},geometry:c.geometry,process:{bulkDensity:.55,activeDays:28,curingDays:21,volumeReductionFraction:.35,supportAreaFraction:.25,drySolidsLossFraction:.35,productMoistureFraction:.4}})
 return createTransportProject(operations,transportRoutesFromDraft(raw()))
}

test('transport capture retains all three different actual route inputs and canonical percentage units',()=>{
 const d=raw();d.drafts.hcs.dailyWaste='1.25e2';d.drafts.scs.dailyWaste='275.5';d.drafts.transfer.dailyWaste='400';d.drafts.hcs.offRoutePercent='17';d.drafts.transfer.pickupMinutes='9.5';const r=transportRoutesFromDraft(d)
 assert.equal(r.hcs.input.dailyWaste,125);assert.equal(r.scs.input.dailyWaste,275.5);assert.equal(r.transfer.input.dailyWaste,400);assert.equal(r.hcs.input.offRouteFraction,.17);assert.equal(r.transfer.input.loadingMinutes,9.5);assert.equal(r.transfer.input.unloadingMinutes,6);assert.ok(!Object.hasOwn(r.transfer.input,'pickupMinutes'));assert.ok(!Object.hasOwn(r.scs.input,'nominalPayload'))
})
test('route capture ignores each inactive field and manual inactive share but never coerces missing active inputs',()=>{
 const d=raw();d.drafts.hcs.containerVolume='invalid dormant SCS';d.drafts.transfer.localA='invalid dormant HCS';d.loads.hcs.share='invalid dormant share';assert.doesNotThrow(()=>transportRoutesFromDraft(d));d.drafts.scs.betweenMinutes='';assert.throws(()=>transportRoutesFromDraft(d),/required route inputs/)
})
for(const stream of TRANSPORT_LOAD_STREAMS)test('bound route '+stream+' canonicalizes only inactive manual load and retains explicit zero shares',()=>{
 const d=raw();d.drafts.hcs.dailyWaste='invalid dormant manual';d.loads.hcs={source:stream,share:'0'};const r=transportRoutesFromDraft(d);assert.equal(r.hcs.input.dailyWaste,0);assert.deepEqual(r.hcs.load,{kind:'stream',stream,share:0});assert.throws(()=>resolveTransportLoad(r.hcs.load,0,{[stream]:null}),/unavailable/);assert.equal(resolveTransportLoad(r.hcs.load,0,{[stream]:200}),0)
})
test('transport preparation preserves selected tab, dormant raw controls, inactive manual loads and inactive shares',()=>{
 const old=raw();old.mode='transfer';old.drafts.hcs.dailyWaste=' invalid old load ';old.drafts.hcs.vehicleVolume=' dormant volume ';old.drafts.transfer.localB=' dormant coefficient ';old.loads.scs.share=' bad unused share '
 const routes=fixture().routes;routes.hcs={...routes.hcs,input:{...routes.hcs.input,dailyWaste:0},load:{kind:'stream',stream:'municipal.landfill',share:.25}};routes.scs.input.dailyWaste=777;routes.transfer.input.loadingMinutes=12
 const before=structuredClone(old),next=transportSettingsDraft(old,routes);assert.deepEqual(old,before);assert.equal(next.mode,'transfer');assert.equal(next.drafts.hcs.dailyWaste,old.drafts.hcs.dailyWaste);assert.equal(next.drafts.hcs.vehicleVolume,old.drafts.hcs.vehicleVolume);assert.equal(next.drafts.transfer.localB,old.drafts.transfer.localB);assert.equal(next.loads.scs.share,old.loads.scs.share);assert.equal(next.drafts.scs.dailyWaste,'777');assert.equal(next.drafts.transfer.pickupMinutes,'12');assert.deepEqual(next.loads.hcs,{source:'municipal.landfill',share:'25'});assert.deepEqual(transportRoutesFromDraft(next),routes)
})
test('transport preparation rejects nonfinite percentages before touching raw inputs',()=>{
 const d=raw(),before=structuredClone(d),r=fixture().routes;r.hcs.input.utilization=Number.MAX_VALUE;assert.throws(()=>transportSettingsDraft(d,r),/finite/);assert.deepEqual(d,before)
})
test('nonzero inactive bound manual placeholder is refused during UI preparation',()=>{
 const d=raw(),r=fixture().routes;r.transfer.load={kind:'stream',stream:'fleet.transferLoad',share:1};assert.throws(()=>transportSettingsDraft(d,r),/placeholder/)
})
for(const [key,value] of [['vehicleVolume',1e16],['maxPayload',1e16],['maxPayload',1e308]] as const)test('live fleet source rejects unsafe SCS '+key+'='+value+' consistently with portable replay',()=>{
 const d=fixture(),daily=replayTransportProject(d).result!.operations.flows.generated!;d.operations.fleet.assumptions.scs[key]=value
 const candidate=compareFleetNetwork(daily,d.operations.fleet.zones,d.operations.fleet.assumptions)
 assert.ok(Number.isFinite(candidate.transferredWaste));assert.ok(candidate.rows.some(r=>!Number.isSafeInteger(r.scs.volumeLimit)||!Number.isSafeInteger(r.scs.massLimit)))
 assert.throws(()=>validatedFleetNetworkResult(candidate),/capacity limits/);assert.deepEqual(replayTransportProject(d),{status:'INVALID',issues:[{section:'fleet',code:'CALCULATION'}],result:null})
})
test('live fleet validation preserves valid results and infeasible capacity nulls but rejects nonfinite output',()=>{
 const d=fixture(),f=d.operations.fleet,daily=replayTransportProject(d).result!.operations.flows.generated!,valid=compareFleetNetwork(daily,f.zones,f.assumptions)
 assert.equal(validatedFleetNetworkResult(valid),valid)
 f.assumptions.scs.maxPayload=.001;const infeasible=compareFleetNetwork(daily,f.zones,f.assumptions);assert.equal(infeasible.scs.feasible,false);assert.equal(infeasible.scs.total.vehicles,null);assert.equal(validatedFleetNetworkResult(infeasible),infeasible)
 const nonfinite=structuredClone(valid);nonfinite.rows[0].hcs.tripHours=Infinity;assert.throws(()=>validatedFleetNetworkResult(nonfinite),/finite/)
})

function slot<T>(name:string,input:T,events:string[]){
 let state={input:structuredClone(input) as T|null,raw:' invalid inactive '+name,source:'manual',status:'SYNTHETIC' as const},reject=false
 const adapter:EngineeringAdapter<T>={read:()=>({input:state.input,status:state.status,token:JSON.stringify(state)}),prepare:next=>{if(reject)throw new Error('Rejected '+name);const before=structuredClone(state),after={...structuredClone(state),input:structuredClone(next)};return {nextToken:JSON.stringify(after),apply:()=>{state=after;events.push(name)},restore:()=>{state=before;events.push('restore-'+name)}}}}
 return {adapter,read:()=>structuredClone(state),edit:()=>{state.raw+='!'},reject:()=>{reject=true}}
}
function setup(){
 const initial=fixture(),events:string[]=[],engineering=createEngineeringBridge(),operations=createOperationsBridge(engineering),bridge=createTransportBridge(operations),slots={landfill:slot('landfill',initial.operations.engineering.landfill,events),gas:slot('gas',initial.operations.engineering.gas,events),fleet:slot('fleet',initial.operations.fleet,events),economics:slot('economics',initial.operations.economics,events),compost:slot('compost',initial.operations.compost,events)}
 engineering.registerLandfill(slots.landfill.adapter);engineering.registerGas(slots.gas.adapter);operations.registerFleet(slots.fleet.adapter);operations.registerEconomics(slots.economics.adapter);operations.registerCompost(slots.compost.adapter)
 let state={input:structuredClone(initial.routes) as typeof initial.routes|null,raw:raw(),statuses:{hcs:'SYNTHETIC',scs:'HISTORICAL_REFERENCE',transfer:'EDITED_ASSUMPTIONS'} as ReturnType<TransportRouteAdapter['read']>['statuses']},fail=false
 const adapter:TransportRouteAdapter={read:()=>({input:state.input,statuses:state.statuses,token:JSON.stringify(state)}),prepare:routes=>{if(fail)throw new Error('Rejected routes');const before=structuredClone(state),after={input:structuredClone(routes),raw:transportSettingsDraft(state.raw,routes),statuses:{hcs:'EDITED_ASSUMPTIONS',scs:'EDITED_ASSUMPTIONS',transfer:'EDITED_ASSUMPTIONS'} as typeof state.statuses};return {nextToken:JSON.stringify(after),apply:()=>{state=after;events.push('routes')},restore:()=>{state=before;events.push('restore-routes')}}}}
 bridge.registerRoutes(adapter)
 const snapshot=()=>({routes:structuredClone(state),models:Object.fromEntries(Object.entries(slots).map(([k,v])=>[k,v.read()]))})
 return {initial,events,bridge,operations,adapter,slots,snapshot,invalid:()=>{state.input=null},reject:()=>{fail=true},change:(kind:'tab'|'dormant'|'selection'|'provenance')=>{if(kind==='tab')state.raw.mode='transfer';else if(kind==='dormant')state.raw.drafts.hcs.vehicleVolume+='!';else if(kind==='selection')state.raw.loads.transfer.share='22';else state.statuses.hcs=state.statuses.hcs==='SYNTHETIC'?'EDITED_ASSUMPTIONS':'SYNTHETIC'}}
}
test('transport capture clones every route and preserves its individual source status',()=>{const s=setup(),c=s.bridge.capture();assert.deepEqual(c.routes,s.initial.routes);assert.deepEqual(c.statuses,{hcs:'SYNTHETIC',scs:'HISTORICAL_REFERENCE',transfer:'EDITED_ASSUMPTIONS'});c.routes.hcs.input.dailyWaste=99;assert.notEqual(s.bridge.capture().routes.hcs.input.dailyWaste,99);assert.deepEqual(c.tokens,s.bridge.tokens());s.invalid();assert.throws(()=>s.bridge.capture(),/all three/)
})
test('transport requires mounted routes; stale cleanup cannot remove a replacement',()=>{const s=setup(),bridge=createTransportBridge(s.operations);assert.throws(()=>bridge.capture(),/not ready/);const cleanup=bridge.registerRoutes(s.adapter);bridge.registerRoutes({...s.adapter});cleanup();assert.doesNotThrow(()=>bridge.capture())})
for(const group of ['landfill','gas','fleet','economics','compost','routes'] as const)test(group+' rejected preparation prevents every transport write',()=>{const s=setup(),before=s.snapshot();if(group==='routes')s.reject();else s.slots[group].reject();assert.throws(()=>s.bridge.prepare(s.initial,s.bridge.tokens()),/Rejected/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])})
for(const kind of ['tab','dormant','selection','provenance'] as const)test('changed route '+kind+' rejects commit and revert without overwriting edits',()=>{
 const s=setup(),p=s.bridge.prepare(s.initial,s.bridge.tokens());s.change(kind);const before=s.snapshot();assert.throws(()=>p.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])
 const z=setup(),q=z.bridge.prepare(z.initial,z.bridge.tokens());q.commit(()=>z.events.push('city'));z.change(kind);const applied=z.snapshot(),count=z.events.length;assert.throws(()=>q.revert(()=>z.events.push('old-city')),/changed/);assert.deepEqual(z.snapshot(),applied);assert.equal(z.events.length,count)
})
for(const group of ['landfill','gas','fleet','economics','compost'] as const)test('changed '+group+' protects combined transport transaction',()=>{const s=setup(),p=s.bridge.prepare(s.initial,s.bridge.tokens());s.slots[group].edit();const before=s.snapshot();assert.throws(()=>p.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])})
test('rejected city callbacks leave every route and model unchanged',()=>{const s=setup(),before=s.snapshot(),p=s.bridge.prepare(s.initial,s.bridge.tokens());assert.throws(()=>p.commit(()=>{throw new Error('Dirty city')}),/Dirty city/);assert.deepEqual(s.snapshot(),before);p.commit(()=>{});const applied=s.snapshot();assert.throws(()=>p.revert(()=>{throw new Error('City changed')}),/City changed/);assert.deepEqual(s.snapshot(),applied)})
test('combined transport transaction repairs invalid route drafts and restores all raw state exactly once',()=>{const s=setup();s.invalid();s.change('dormant');const before=s.snapshot(),p=s.bridge.prepare(s.initial,s.bridge.tokens());p.commit(()=>s.events.push('city'));assert.deepEqual(s.events,['city','routes','fleet','economics','compost','landfill','gas']);assert.deepEqual(s.bridge.tokens(),p.nextTokens);assert.deepEqual(s.bridge.capture().routes,s.initial.routes);assert.throws(()=>p.commit(()=>{}),/already applied/);p.revert(()=>s.events.push('old-city'));assert.deepEqual(s.snapshot(),before);assert.throws(()=>p.revert(()=>{}),/No transport/)})

function flatten(value:unknown,path:string):[string,unknown][]{return value!==null&&typeof value==='object'?Object.entries(value).flatMap(([key,v])=>flatten(v,path+'.'+key)):[[path,value]]}
test('transport review covers all source, effective input and result leaves with explicit translated units and nulls',()=>{
 const cases=[fixture(),fixture(),fixture()];cases[1].routes.hcs={...cases[1].routes.hcs,input:{...cases[1].routes.hcs.input,dailyWaste:0},load:{kind:'stream',stream:'municipal.generated',share:.3}};cases[2].routes.scs.input.offRouteFraction=1
 for(const d of cases){const r=replayTransportProject(d);assert.equal(r.status,'READY');const result=r.result!;for(const mode of ['hcs','scs','transfer'] as const){for(const [rows,expected] of [[transportInputRows(d,mode),flatten(d.routes[mode],'routes.'+mode)],[transportResultRows(result,mode),flatten(result.routes[mode],'routes.'+mode)]] as const){assert.deepEqual(rows.map(row=>[row.path,row.value]),expected);assert.equal(new Set(rows.map(row=>row.path)).size,rows.length);for(const row of rows){assert.ok(row.unit);for(const language of ['en','tr','de'] as const){for(const key of row.labels)assert.ok(transportLabel(language,key));if(row.unit==='category')assert.ok(transportLabel(language,row.value==='stream'?'streamKind':String(row.value)))}}}}for(const flow of result.flowCatalog)for(const language of ['en','tr','de'] as const){assert.ok(transportLabel(language,flow.sourceField));assert.ok(transportLabel(language,flow.role));assert.ok(transportLabel(language,flow.scope))}}
 const unavailable=transportResultRows(replayTransportProject(cases[2]).result!,'scs');assert.equal(unavailable.find(r=>r.path.endsWith('.requiredVehicles'))!.value,null)
 for(const language of ['tr','de'] as const){assert.notEqual(transportCopy(language).scope,transportCopy('en').scope);assert.notEqual(transportControlCopy(language).linked,transportControlCopy('en').linked)}
})
test('canonical fractional shares and source flow roles use review labels rather than percent input labels',()=>{
 for(const language of ['en','tr','de'] as const){const c=transportControlCopy(language);assert.match(c.share,/%/);assert.doesNotMatch(transportLabel(language,'share'),/%/);assert.notEqual(transportLabel(language,'source'),c.source);for(const code of ['INDEPENDENT_ROUTES_NOT_ADDITIVE','SERVICE_FLOWS_OVERLAP_DESTINATIONS','COMPOST_PROCESS_SEPARATE_FROM_MUNICIPAL_LEDGER','INDEPENDENT_HCS_INFEASIBLE','INDEPENDENT_SCS_INFEASIBLE','INDEPENDENT_TRANSFER_INFEASIBLE'] as const)assert.notEqual(transportCopy(language)[code],code)}
})
