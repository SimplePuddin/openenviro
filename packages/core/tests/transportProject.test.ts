import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseTransportProject,replayTransportProject,evaluateTransportRoute,parseTransportLoad,resolveTransportLoad,TRANSPORT_LOAD_STREAMS,TRANSPORT_INPUT_FIELDS,TRANSPORT_FLOW_FIELDS,TRANSPORT_MODEL_SOURCES,TRANSPORT_MODEL_FINGERPRINT,type TransportProject,type TransportMode} from '../src/transportProject.ts';
import {replayOperationsProject} from '../src/operationsProject.ts';
import {calculateHCS} from '../src/hcs.ts';
import {calculateSCS} from '../src/scs.ts';
import {calculateTransfer} from '../src/transfer.ts';
// Shared deterministic acceptance vectors, executed by Node's native TypeScript runner.
// @ts-ignore JavaScript fixture has no declaration file.
import {transportExample,transportBenchmark,transportVectors} from '../../../tools/projects/transport_vectors.mjs';
const make=():TransportProject=>transportExample();
const modes:TransportMode[]=['hcs','scs','transfer'];
function ready(d:TransportProject=make()){const r=replayTransportProject(d);assert.equal(r.status,'READY',JSON.stringify(r.issues));assert.ok(r.result);return r.result;}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);}

test('transport identity binds all 38 transitive LF-normalized numerical and document sources',()=>{
 const actual=Object.fromEntries(Object.keys(TRANSPORT_MODEL_SOURCES).sort().map(path=>[path,createHash('sha256').update(readFileSync(new URL('../../../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));
 assert.equal(Object.keys(actual).length,38);assert.deepEqual(actual,TRANSPORT_MODEL_SOURCES);assert.equal('sha256:'+createHash('sha256').update(JSON.stringify(actual)).digest('hex'),TRANSPORT_MODEL_FINGERPRINT);
 for(const file of ['transportProject','transportLoad','transportRoutes','transportValidation','operationsProject','engineeringProject','hcs','scs','transfer'])assert.ok(Object.hasOwn(actual,'packages/core/src/'+file+'.ts'));
});
test('new wrapper preserves nested operations exactly and copies every editable route and source declaration',()=>{
 const d=make(),copy=parseTransportProject(d);assert.deepEqual(copy,d);assert.notEqual(copy.operations,d.operations);assert.notEqual(copy.routes.hcs.input,d.routes.hcs.input);assert.notEqual(copy.provenance.hcs,d.provenance.hcs);
 copy.routes.hcs.input.dailyWaste=99;copy.provenance.transfer.note='Changed';assert.equal(d.routes.hcs.input.dailyWaste,12);assert.notEqual(d.provenance.transfer.note,'Changed');
 assert.deepEqual(ready(d).operations,replayOperationsProject(d.operations).result);
});
for(const profile of ['rural','small','medium','large','metro'])test(profile+' replays all actual independent route solvers',()=>{
 const d:TransportProject=transportExample(profile),r=ready(d);assert.deepEqual(r.routes.hcs.result,calculateHCS(d.routes.hcs.input));assert.deepEqual(r.routes.scs.result,calculateSCS(d.routes.scs.input));assert.deepEqual(r.routes.transfer.result,calculateTransfer(d.routes.transfer.input));
 for(const mode of modes)assert.deepEqual(r.routes[mode].effectiveInput,d.routes[mode].input);
});
test('independent hand calculation gives 12 one-tonne HCS/transfer trips and the actual SCS time constraint',()=>{
 const r=ready(transportBenchmark());for(const mode of ['hcs','transfer'] as const){const v=r.routes[mode].result;assert.equal(v.payload,1);assert.equal(v.tripHours,1);assert.equal(v.availableHours,8);assert.equal(v.requiredTrips,12);assert.equal(v.tripsPerVehicle,8);assert.equal(v.requiredVehicles,2);}
 const s=r.routes.scs.result;assert.equal(s.volumeLimit,10);assert.equal(s.massLimit,10);assert.equal(s.requiredBins,12);assert.equal(s.binsPerTrip,8);assert.equal(s.tripsPerVehicle,1);assert.equal(s.requiredTrips,2);assert.equal(s.requiredVehicles,2);assert.equal(s.lastTripBins,4);
 near(r.operations.flows.generated,1);near(r.operations.flows.landfill,.44);near(r.operations.flows.fleetTransferLoad,.75);assert.equal(r.designYear,2027);assert.equal(r.representedDays,365);
});
test('all six explicit bindings replace only the effective daily load with its declared share',()=>{
 const fields=['generated','residual','compostAllocated','directLandfill','landfill','fleetTransferLoad'] as const;
 for(const [i,stream] of TRANSPORT_LOAD_STREAMS.entries()){const d:TransportProject=transportBenchmark();for(const route of Object.values(d.routes)){route.input.dailyWaste=0;route.load={kind:'stream',stream,share:.5};}const before=JSON.stringify(d),r=ready(d);for(const mode of modes){near(r.routes[mode].effectiveInput.dailyWaste,r.operations.flows[fields[i]]*.5);assert.equal(d.routes[mode].input.dailyWaste,0);}assert.equal(JSON.stringify(d),before);}
});
test('manual and three independent bound studies never create extra municipal or network waste',()=>{
 const d=make(),base=ready(d);for(const mode of modes){d.routes[mode].input.dailyWaste=0;d.routes[mode].load={kind:'stream',stream:'municipal.generated',share:1};}const bound=ready(d);assert.deepEqual(bound.operations,base.operations);assert.deepEqual(bound.flowCatalog,base.flowCatalog);
 for(const mode of modes)assert.equal(bound.routes[mode].effectiveInput.dailyWaste,base.operations.flows.generated);
 assert.ok(bound.warnings.includes('INDEPENDENT_ROUTES_NOT_ADDITIVE'));assert.ok(bound.warnings.includes('SERVICE_FLOWS_OVERLAP_DESTINATIONS'));assert.ok(bound.warnings.includes('COMPOST_PROCESS_SEPARATE_FROM_MUNICIPAL_LEDGER'));
});
test('zero and one shares are literal; missing, null, negative and nonfinite stream values never become zero',()=>{
 for(const share of [0,1])assert.equal(resolveTransportLoad({kind:'stream',stream:'municipal.generated',share},999,{'municipal.generated':25}),25*share);
 for(const source of [undefined,null,-1,NaN,Infinity])for(const share of [0,1])assert.throws(()=>resolveTransportLoad({kind:'stream',stream:'municipal.generated',share},999,{'municipal.generated':source}));
 assert.equal(resolveTransportLoad({kind:'manual'},0,{}),0);assert.equal(resolveTransportLoad({kind:'manual'},7,{}),7);assert.equal(resolveTransportLoad({kind:'stream',stream:'fleet.transferLoad',share:1},99,{'fleet.transferLoad':0}),0);
});
test('load references are strict unions with finite shares and no accessor evaluation',()=>{
 for(const value of [null,[],{},'manual',{kind:'manual',share:1},{kind:'stream',stream:'municipal.generated'},{kind:'stream',stream:'process.grossProduct',share:1},{kind:'stream',stream:'fleet.transferLoad',share:-.01},{kind:'stream',stream:'fleet.transferLoad',share:1.01},{kind:'stream',stream:'fleet.transferLoad',share:true},{kind:'stream',stream:'fleet.transferLoad',share:NaN}])assert.throws(()=>parseTransportLoad(value));
 let calls=0;const load={kind:'manual'};Object.defineProperty(load,'kind',{enumerable:true,get(){calls++;return 'manual';}});assert.throws(()=>parseTransportLoad(load));
 const sources={};Object.defineProperty(sources,'municipal.generated',{enumerable:true,get(){calls++;return 12;}});assert.throws(()=>resolveTransportLoad({kind:'stream',stream:'municipal.generated',share:1},0,sources));assert.equal(calls,0);
});
test('bound documents require a canonical zero inactive manual input while manual values remain portable',()=>{
 const d=make();d.routes.hcs.load={kind:'stream',stream:'municipal.generated',share:1};assert.throws(()=>parseTransportProject(d));d.routes.hcs.input.dailyWaste=0;assert.equal(parseTransportProject(d).routes.hcs.input.dailyWaste,0);
 d.routes.hcs.input.dailyWaste=-0;assert.equal(Object.is(parseTransportProject(d).routes.hcs.input.dailyWaste,-0),false);
});
test('typed flow catalog retains 18 disclosed boundaries, original source values, units and context',()=>{
 const r=ready(transportBenchmark());assert.equal(r.flowCatalog.length,18);assert.equal(new Set(r.flowCatalog.map(f=>f.id)).size,18);assert.equal(r.representedDays,r.operations.flows.representedDays);assert.equal(r.designYear,r.operations.designYear);
 for(const [i,[id,scope,role,sourceField]] of TRANSPORT_FLOW_FIELDS.entries()){const f=r.flowCatalog[i];assert.deepEqual(f,{id,scope,role,unit:'t/day',value:r.operations.flows[sourceField],availability:r.operations.flows[sourceField]===null?'NOT_CALCULATED':'CALCULATED',sourceField});}
 assert.equal(r.flowCatalog.filter(f=>f.scope==='service'&&f.role==='overlay').length,3);
});
test('unavailable process values remain null and differ from calculated zero flows',()=>{
 const d=make();d.operations.compost.recipe={mode:'cn',targetCN:1};const r=ready(d),process=r.flowCatalog.filter(f=>f.scope==='compostProcess');assert.equal(process.length,7);for(const f of process){assert.equal(f.value,null);assert.equal(f.availability,'NOT_CALCULATED');}
 const zero=transportVectors().find((v:{id:string})=>v.id==='zero-stream');const z=ready(zero.document);for(const f of z.flowCatalog.filter(f=>f.scope==='municipal')){assert.equal(f.value,0);assert.equal(f.availability,'CALCULATED');}for(const mode of modes)assert.equal(z.routes[mode].effectiveInput.dailyWaste,0);
});
test('all scenario vectors retain precise missing, invalid and feasible statuses without stale output',()=>{
 for(const v of transportVectors()){const r=replayTransportProject(v.document);assert.equal(r.status,v.expected,v.id);if(v.expected!=='READY')assert.equal(r.result,null,v.id);}
 for(const mode of modes){const d=make();d.routes[mode].input.shiftHours=.001;const r=ready(d);assert.equal(r.routes[mode].result.feasible,false);assert.equal(r.routes[mode].result.requiredVehicles,null);assert.ok(r.warnings.includes('INDEPENDENT_'+mode.toUpperCase()+'_INFEASIBLE'));d.routes[mode].input.utilization=0;assert.deepEqual(replayTransportProject(d),{status:'INVALID',issues:[{section:mode,code:'CALCULATION'}],result:null});}
});
test('both SCS capacity limits must be safe even when the other smaller limit makes the legacy solver feasible',()=>{
 for(const field of ['vehicleVolume','maxPayload'] as const){const d=make();d.routes.scs.input[field]=1e16;const old=calculateSCS(d.routes.scs.input);assert.equal(old.feasible,true);assert.ok(!Number.isSafeInteger(old.volumeLimit)||!Number.isSafeInteger(old.massLimit));assert.deepEqual(replayTransportProject(d),{status:'INVALID',issues:[{section:'scs',code:'CALCULATION'}],result:null});}
});
test('strict route inputs require every explicit coefficient and reject any implicit default or nonfinite value',()=>{
 for(const mode of modes)for(const field of TRANSPORT_INPUT_FIELDS[mode]){const missing=make();delete (missing.routes[mode].input as unknown as Record<string,unknown>)[field];assert.throws(()=>parseTransportProject(missing));for(const bad of [null,undefined,'1',true,NaN,Infinity,-Infinity]){const d=make();(d.routes[mode].input as unknown as Record<string,unknown>)[field]=bad;assert.throws(()=>parseTransportProject(d));}}
 for(const mode of modes){const d=make();Object.assign(d.routes[mode].input,{unknown:0});assert.throws(()=>parseTransportProject(d));}
});
test('strict transport tree rejects extra keys, inherited objects, symbols and getters without running them',()=>{
 const d=make();let calls=0;for(const value of [null,[],Object.create(d),{...d,extra:1},{...d,[Symbol('x')]:1},{...d,kind:'openenviro-operations-project'},{...d,schemaVersion:2},{...d,model:{...d.model,fingerprint:'sha256:bad'}}])assert.throws(()=>parseTransportProject(value));
 for(const object of [d,d.model,d.routes,d.routes.hcs,d.routes.hcs.input,d.provenance,d.provenance.hcs]){const key=Object.keys(object)[0],descriptor=Object.getOwnPropertyDescriptor(object,key)!;Object.defineProperty(object,key,{enumerable:true,configurable:true,get(){calls++;return descriptor.value;}});assert.throws(()=>parseTransportProject(d));Object.defineProperty(object,key,descriptor);}
 assert.equal(calls,0);
});
test('provenance remains bounded unverified text with correct UTF16 handling',()=>{
 const d=make();for(const bad of ['x'.repeat(2001),'😀'.repeat(1001),'bad\u0000','bad\ud800']){d.provenance.hcs.note=bad;assert.throws(()=>parseTransportProject(d));}for(const good of ['İstanbul 東京 😀','😀'.repeat(1000),'line\nnext\tline']){d.provenance.hcs.note=good;assert.equal(parseTransportProject(d).provenance.hcs.note,good);}
 d.provenance.hcs.status='VERIFIED' as never;assert.throws(()=>parseTransportProject(d));
});
test('a live isolated route can replay from a supplied load without unrelated operations state',()=>{
 const route=make().routes.hcs;route.input.dailyWaste=0;route.load={kind:'stream',stream:'fleet.transferLoad',share:.5};const actual=evaluateTransportRoute('hcs',route,{'fleet.transferLoad':80});assert.equal(actual.effectiveInput.dailyWaste,40);assert.deepEqual(actual.result,calculateHCS({...route.input,dailyWaste:40}));
});
test('fresh replay never trusts previously mutated results and preserves captured input state',()=>{
 const d=make(),before=JSON.stringify(d),r=ready(d);r.routes.hcs.result.requiredVehicles=999;r.routes.scs.effectiveInput.dailyWaste=999;r.flowCatalog[0].value=999;r.operations.flows.generated=999;const again=ready(d);assert.notEqual(again.routes.hcs.result.requiredVehicles,999);assert.equal(again.routes.scs.effectiveInput.dailyWaste,12);assert.notEqual(again.flowCatalog[0].value,999);assert.equal(JSON.stringify(d),before);
});
