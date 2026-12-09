import test from 'node:test';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';
import {parseMaterialProject,replayMaterialProject,parseMaterialSettings,replayMaterialCharacterization,parseMaterialLoad,resolveMaterialLoad,MATERIAL_LOAD_STREAMS,MATERIAL_MODEL_SOURCES,MATERIAL_MODEL_FINGERPRINT,ELEMENTS,type MaterialProject,type MaterialSettings} from '../src/materialProject.ts';
import {replayTransportProject,transportLoadSources} from '../src/transportProject.ts';
import {characterizeWaste} from '../src/wasteCharacterization.ts';import {analyzeElementalComposition,ATOMIC_MASSES} from '../src/elementalComposition.ts';import {analyzeBiodegradability} from '../src/biodegradability.ts';
// @ts-ignore Shared executable acceptance vectors.
import {materialExample,materialBenchmark,materialVectors,defaultMaterialSettings} from '../../../tools/projects/material_vectors.mjs';
const make=():MaterialProject=>materialExample();
function ready(d:MaterialProject=make()){const r=replayMaterialProject(d);assert.equal(r.status,'READY',JSON.stringify(r.issues));assert.ok(r.result);return r.result;}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);}
function settings(d:MaterialProject):MaterialSettings{return {physical:d.physical,elemental:d.elemental,biodegradability:d.biodegradability};}

test('material source identity binds all46 LF-normalized transitive numerical and boundary sources',()=>{
 const actual=Object.fromEntries(Object.keys(MATERIAL_MODEL_SOURCES).sort().map(path=>[path,createHash('sha256').update(readFileSync(new URL('../../../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));assert.equal(Object.keys(actual).length,46);assert.deepEqual(actual,MATERIAL_MODEL_SOURCES);assert.equal('sha256:'+createHash('sha256').update(JSON.stringify(actual)).digest('hex'),MATERIAL_MODEL_FINGERPRINT);
 for(const file of ['materialProject','materialCharacterization','materialLoad','materialValidation','wasteCharacterization','elementalComposition','biodegradability','transportProject','operationsProject'])assert.ok(Object.hasOwn(actual,'packages/core/src/'+file+'.ts'));
});
test('wrapper deep-copies all3 settings and retains the complete unchanged transport result',()=>{
 const d=make(),copy=parseMaterialProject(d);assert.deepEqual(copy,d);assert.notEqual(copy.transport,d.transport);assert.notEqual(copy.elemental.components[0].fractions,d.elemental.components[0].fractions);copy.physical.components[0].fraction=0;copy.provenance.elemental.note='changed';assert.notEqual(d.physical.components[0].fraction,0);assert.notEqual(d.provenance.elemental.note,'changed');assert.deepEqual(ready(d).transport,replayTransportProject(d.transport).result);
});
for(const profile of ['rural','small','medium','large','metro'])test(profile+' actual physical, elemental and biodegradability solvers replay completely',()=>{
 const d:MaterialProject=materialExample(profile),r=ready(d);assert.deepEqual(r.physical,characterizeWaste(r.source.effectiveWetMass,d.physical.components));assert.deepEqual(r.elemental,analyzeElementalComposition(d.elemental.components.map((x,i)=>({...x,dryMass:r.physical.components[i].dryMass})),d.elemental.reference));assert.deepEqual(r.biodegradability,analyzeBiodegradability(d.biodegradability.components.map((x,i)=>({...x,dryMass:r.physical.components[i].dryMass}))));
});
test('independent100-tonne hand benchmark preserves wet, water, dry, six-element remainder and bio balances',()=>{
 const r=ready(materialBenchmark());assert.equal(r.source.availableWetMass,100);assert.equal(r.source.effectiveWetMass,100);assert.equal(r.physical.totalWater,32);assert.equal(r.physical.totalDry,68);assert.equal(r.physical.moistureFraction,.32);assert.equal(r.biodegradability.biodegradableDryMass,39);assert.equal(r.biodegradability.remainingDryMass,29);
 const expected={C:28.2,H:4.08,O:24.4,N:1.08,S:.34,P:.34};for(const e of ELEMENTS){near(r.elemental.elementMasses[e],expected[e]);near(r.elemental.kmol[e],expected[e]*1000/ATOMIC_MASSES[e]);}near(r.elemental.totalElementMass,58.44);near(r.elemental.uncharacterizedDryMass,9.56);near(r.elemental.carbonNitrogenRatio!,28.2/1.08);near(r.elemental.moleRatios!.P,1);assert.equal(r.designYear,2027);assert.equal(r.representedDays,365);
 for(const row of r.streams){near(row.wetMass,row.waterMass+row.dryMass);near(row.dryMass,Object.values(row.elementMasses).reduce((a,b)=>a+b,0)+row.uncharacterizedDryMass);near(row.dryMass,row.biodegradableDryMass+row.remainingDryMass);assert.equal(row.unit,'t/day');assert.equal(row.scope,'selected-material');assert.equal(row.source,'municipal.generated');}
});
test('six explicit source bindings characterize only the selected fraction without mutating nested flows',()=>{
 const d:MaterialProject=materialBenchmark(),base=ready(d);for(const stream of MATERIAL_LOAD_STREAMS){d.physical.load={kind:'stream',stream,share:.25};const r=ready(d),mass=transportLoadSources(base.transport.operations)[stream]!;near(r.source.availableWetMass,mass);near(r.source.effectiveWetMass,mass*.25);near(r.physical.totalWaste,mass*.25);assert.deepEqual(r.transport,base.transport);for(const row of r.streams)assert.equal(row.source,stream);}
});
test('component settings cannot silently change gas chemistry, compost chemistry or other route loads',()=>{
 const d=make(),before=ready(d).transport;for(const r of d.elemental.components)r.fractions={C:0,H:0,O:0,N:0,S:0,P:0};for(const r of d.biodegradability.components)r.biodegradableFraction=1;d.physical.components.forEach(r=>{r.moistureFraction=0;});const r=ready(d);assert.deepEqual(r.transport,before);assert.ok(r.warnings.includes('CHARACTERIZATION_NOT_APPLIED_TO_GAS_OR_COMPOST'));assert.ok(r.warnings.includes('BIODEGRADABILITY_IS_NOT_KINETICS_OR_METHANE_YIELD'));assert.ok(r.warnings.includes('ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS'));
});
test('all reference elements use the same six masses and change only the reported normalization',()=>{
 const d:MaterialProject=materialBenchmark(),base=ready(d);for(const reference of ELEMENTS){d.elemental.reference=reference;const r=ready(d);assert.equal(r.elemental.referenceElement,reference);near(r.elemental.moleRatios![reference],1);assert.deepEqual(r.elemental.elementMasses,base.elemental.elementMasses);assert.deepEqual(r.physical,base.physical);assert.deepEqual(r.biodegradability,base.biodegradability);}
});
test('unknown dry remainder is conserved and zero reference/nitrogen remain null without inferred chemistry',()=>{
 const d:MaterialProject=materialBenchmark();for(const row of d.elemental.components)for(const e of ELEMENTS)row.fractions[e]=0;const r=ready(d);assert.equal(r.elemental.totalElementMass,0);assert.equal(r.elemental.uncharacterizedDryMass,68);assert.equal(r.elemental.moleRatios,null);assert.equal(r.elemental.carbonNitrogenRatio,null);assert.equal(r.biodegradability.biodegradableDryMass,39);assert.ok(r.warnings.includes('UNCHARACTERIZED_DRY_MASS_RETAINED'));
});
test('zero source/share and all-water composition yield calculated zero mass with null dry ratios',()=>{
 for(const id of ['share-0','zero-city','zero-transfer','all-water']){const d=materialVectors().find((v:{id:string})=>v.id===id).document,r=ready(d);assert.equal(r.physical.totalDry,0);assert.equal(r.biodegradability.biodegradableDryMass,0);assert.equal(r.biodegradability.biodegradableFraction,null);assert.equal(r.biodegradability.remainingFraction,null);assert.equal(r.elemental.moleRatios,null);assert.equal(r.elemental.carbonNitrogenRatio,null);}
});
test('missing and malformed stream values are never treated as zero, even with share0',()=>{
 for(const share of [0,1])for(const mass of [null,undefined,-1,NaN,Infinity,true])assert.throws(()=>resolveMaterialLoad({kind:'stream',stream:'municipal.generated',share},{'municipal.generated':mass as never}));
 assert.equal(resolveMaterialLoad({kind:'stream',stream:'municipal.generated',share:1},{'municipal.generated':0}),0);let calls=0;const sources={};Object.defineProperty(sources,'municipal.generated',{get(){calls++;return 3;}});assert.throws(()=>resolveMaterialLoad({kind:'stream',stream:'municipal.generated',share:0},sources));assert.equal(calls,0);
});
test('material load only accepts strict named stream references with finite bounded shares',()=>{
 for(const load of [{kind:'manual'},{kind:'stream',stream:'process.grossProduct',share:1},{kind:'stream',stream:'municipal.generated',share:-.1},{kind:'stream',stream:'municipal.generated',share:1.1},{kind:'stream',stream:'municipal.generated',share:true},{kind:'stream',stream:'municipal.generated',share:NaN},{kind:'stream',stream:'municipal.generated',share:1,extra:0}])assert.throws(()=>parseMaterialLoad(load));
});
test('names must match exactly and in order across all3 component arrays',()=>{
 for(const change of [(d:MaterialProject)=>d.elemental.components.reverse(),(d:MaterialProject)=>d.biodegradability.components.pop(),(d:MaterialProject)=>d.elemental.components[0].name+=' ',(d:MaterialProject)=>d.biodegradability.components[0].name=d.biodegradability.components[0].name.toUpperCase()]){const d=make();change(d);assert.throws(()=>parseMaterialProject(d));}
});
test('bounded component arrays reject holes, getters, subclasses and extra keys without running user code',()=>{
 const d=make();let calls=0;for(const section of ['physical','elemental','biodegradability'] as const){const row=d[section].components[0],getter=[row];Object.defineProperty(getter,'0',{enumerable:true,get(){calls++;return row;}});class Rows extends Array<unknown>{};for(const rows of [[],Array(1),Array(31).fill(row),getter,Object.assign([row],{extra:1}),Object.assign([row],{[Symbol('x')]:1}),new Rows(row)]){const x=structuredClone(d);x[section].components=rows as never;assert.throws(()=>parseMaterialProject(x));}}assert.equal(calls,0);
});
test('every layer rejects unexpected keys, unsafe object types and input getters',()=>{
 const d=make();let calls=0;for(const value of [null,[],Object.create(d),{...d,extra:1},{...d,[Symbol('x')]:1},{...d,schemaVersion:2},{...d,kind:'openenviro-transport-project'},{...d,model:{...d.model,fingerprint:'sha256:bad'}}])assert.throws(()=>parseMaterialProject(value));
 for(const object of [d,d.model,d.physical,d.physical.load,d.physical.components[0],d.elemental,d.elemental.components[0],d.elemental.components[0].fractions,d.biodegradability,d.biodegradability.components[0],d.provenance,d.provenance.physical]){const key=Object.keys(object)[0],desc=Object.getOwnPropertyDescriptor(object,key)!;Object.defineProperty(object,key,{enumerable:true,configurable:true,get(){calls++;return desc.value;}});assert.throws(()=>parseMaterialProject(d));Object.defineProperty(object,key,desc);}assert.equal(calls,0);
});
test('finite coefficients and complete six-element rows are required even with zero selected load',()=>{
 for(const bad of [null,undefined,true,'1',NaN,Infinity,-Infinity])for(const section of ['physical','elemental','biodegradability'] as const){const d=make();d.physical.load.share=0;if(section==='physical')d.physical.components[0].fraction=bad as never;else if(section==='elemental')d.elemental.components[0].fractions.P=bad as never;else d.biodegradability.components[0].biodegradableFraction=bad as never;assert.throws(()=>parseMaterialProject(d));}
 for(const e of ELEMENTS){const d=make();delete (d.elemental.components[0].fractions as Partial<typeof d.elemental.components[0]['fractions']>)[e];assert.throws(()=>parseMaterialProject(d));}const d=make();(d.elemental.components[0].fractions as unknown as Record<string,number>).Ca=.1;assert.throws(()=>parseMaterialProject(d));
});
test('portable names and declaration notes enforce UTF16 length while accepting literal prototype-like names',()=>{
 for(const bad of ['', '\ufeff','a\u0085b','x'.repeat(161),'😀'.repeat(81),'bad\ud800']){const d=make();for(const p of [d.physical,d.elemental,d.biodegradability])p.components[0].name=bad;assert.throws(()=>parseMaterialProject(d));}
 for(const note of ['x'.repeat(2001),'😀'.repeat(1001),'bad\u0000']){const d=make();d.provenance.physical.note=note;assert.throws(()=>parseMaterialProject(d));}
 const d=materialVectors().find((v:{id:string})=>v.id==='unicode-names').document;assert.deepEqual(ready(d).streams.map(r=>r.name),d.physical.components.map((r:{name:string})=>r.name));
});
test('finite physical violations identify the actual stage and clear the whole derived result',()=>{
 for(const [stage,change] of [['physical',(d:MaterialProject)=>d.physical.components[0].moistureFraction=1.1],['elemental',(d:MaterialProject)=>d.elemental.components[0].fractions.C=1.1],['biodegradability',(d:MaterialProject)=>d.biodegradability.components[0].biodegradableFraction=1.1]] as const){const d=make();change(d);assert.doesNotThrow(()=>parseMaterialProject(d));assert.deepEqual(replayMaterialProject(d),{status:'INVALID',issues:[{section:stage,code:'CALCULATION'}],result:null});d.physical.load.share=0;assert.equal(replayMaterialProject(d).status,'INVALID');}
});
test('nonfinite mole and carbon:nitrogen ratios are rejected even though finite elemental masses are returned by legacy solver',()=>{
 for(const e of ['P','N'] as const){const d=make();for(const row of d.elemental.components)row.fractions[e]=Number.MIN_VALUE;const base=ready(),old=analyzeElementalComposition(d.elemental.components.map((r,i)=>({...r,dryMass:base.physical.components[i].dryMass})),d.elemental.reference);assert.ok(e==='P'?Object.values(old.moleRatios!).some(x=>!Number.isFinite(x)):!Number.isFinite(old.carbonNitrogenRatio!));assert.deepEqual(replayMaterialProject(d),{status:'INVALID',issues:[{section:'elemental',code:'CALCULATION'}],result:null});}
});
test('all46 scenario statuses, including upstream missing/invalid and infeasible READY, remain exact',()=>{
 const vectors=materialVectors();assert.equal(vectors.length,46);for(const v of vectors){const r=replayMaterialProject(v.document);assert.equal(r.status,v.expected,v.id);if(v.expected!=='READY')assert.equal(r.result,null);}
});
test('live characterization can use only selected validated source values without loading unrelated project state',()=>{
 const d=defaultMaterialSettings();d.physical.load.stream='fleet.transferLoad';d.physical.load.share=.5;const r=replayMaterialCharacterization(d,{'fleet.transferLoad':80});assert.equal(r.status,'READY');assert.equal(r.result!.physical.totalWaste,40);assert.equal(r.result!.source.availableWetMass,80);assert.equal(replayMaterialCharacterization(d,{}).status,'INVALID');
});
test('fresh replay does not mutate the captured settings or trust a previously modified result',()=>{
 const d=make(),before=JSON.stringify(d),r=ready(d);r.streams[0].wetMass=999;r.streams[0].elementMasses.C=999;r.elemental.elementMasses.C=999;r.transport.operations.flows.generated=999;const again=ready(d);assert.notEqual(again.streams[0].elementMasses.C,999);assert.notEqual(again.transport.operations.flows.generated,999);assert.equal(JSON.stringify(d),before);assert.deepEqual(parseMaterialSettings(settings(d)),settings(d));
});
