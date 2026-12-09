import test from 'node:test';
import assert from 'node:assert/strict';
import {syntheticMrfSettings,replayMrfSettings,type MrfSettings} from '../src/mrfSettings.ts';
import {createMrfProject} from '../src/mrfProject.ts';
import {createWaterProject,syntheticWaterSettings} from '../src/waterProject.ts';
import type {MaterialProject} from '../src/materialProject.ts';
import {initialMrfRaw,mrfRawFromSettings,mrfSettingsFromRaw,setMrfDraftValue,mrfDraftValue,switchMrfSource,alignMrfComponents,renameMrfComponent,addMrfComponent,addMrfStage,addMrfProduct,alignMrfPrices,clearMrfNumbers} from '../../../apps/web/src/mrfLabAdapters.ts';
import {mrfComparisonKey,mrfInputRows,mrfResultRows} from '../../../apps/web/src/mrfReview.ts';
import {mrfHtmlReport,mrfCsvReport} from '../../../apps/web/src/mrfReport.ts';
import {createMrfBridge} from '../../../apps/web/src/mrfBridge.ts';
import {createWaterBridge} from '../../../apps/web/src/waterBridge.ts';
import {createMaterialsBridge} from '../../../apps/web/src/materialsBridge.ts';
import {createTransportBridge,type TransportRouteAdapter} from '../../../apps/web/src/transportBridge.ts';
import {createOperationsBridge} from '../../../apps/web/src/operationsBridge.ts';
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts';
import type {ExpertStatus} from '../src/syntheticExpertDefaults.ts';
// @ts-ignore Existing canonical upstream fixture, not a second implementation.
import {materialExample} from '../../../tools/projects/material_vectors.mjs';
const path=['stages',0,'products',0,'allocations',0,'fraction'] as const;
const demo=()=>mrfRawFromSettings(syntheticMrfSettings());
test('MRF startup is incomplete and has no implicit synthetic mass or capacity',()=>{
 const raw=initialMrfRaw(),s=mrfSettingsFromRaw(raw);
 assert.equal(s.periodDays,null);assert.equal(s.source.kind,'manual');assert.equal(s.stages[0].capacityTonnesPerHour,null);
 assert.equal(s.metadata.feed.kind,'ASSUMPTION');assert.equal(s.pricing,null);assert.equal(s.landfill,null);assert.equal(replayMrfSettings(s).status,'MISSING_INPUT');
 assert.equal(replayMrfSettings(syntheticMrfSettings()).status,'READY');
});
test('MRF blank, zero, finite invalid and malformed numbers remain distinct',()=>{
 for(const blank of ['','  ']){const s=mrfSettingsFromRaw(setMrfDraftValue(demo(),path,blank));assert.equal(s.stages[0].products[0].allocations[0].fraction,null);assert.equal(replayMrfSettings(s).status,'MISSING_INPUT');}
 assert.equal(replayMrfSettings(mrfSettingsFromRaw(setMrfDraftValue(demo(),path,'0'))).status,'READY');
 assert.equal(replayMrfSettings(mrfSettingsFromRaw(setMrfDraftValue(demo(),path,'1.1'))).status,'INVALID');
 for(const v of ['1e','1,2','0x10','NaN','Infinity','1e309','1e-400','1'.repeat(257)])assert.throws(()=>mrfSettingsFromRaw(setMrfDraftValue(demo(),path,v)),RangeError,v);
});
test('MRF archive fractions and signed prices round-trip without percentage arithmetic',()=>{
 for(const n of [0,Number.MIN_VALUE,1e-300,Number.EPSILON,.32999999999999996,1/3,1-Number.EPSILON/2,1]){
  const s=syntheticMrfSettings();s.stages[0].products[0].allocations[0].fraction=n;
  s.pricing={currency:'TRY',priceDate:'2026-12-09',source:{kind:'ASSUMPTION',citation:'Explicit signed values'},products:s.stages.flatMap(x=>x.products.map(p=>({productId:p.id,marketedFraction:n,pricePerTonne:n===0?0:-n})))};
  assert.deepEqual(mrfSettingsFromRaw(mrfRawFromSettings(s)),s);
 }
});
test('disabled price and annual drafts survive applying excluded scopes',()=>{
 let raw=demo();raw=setMrfDraftValue(raw,['pricing','currency'],'EUR');raw=setMrfDraftValue(raw,['pricing','products',0,'pricePerTonne'],'unfinished');raw=setMrfDraftValue(raw,['landfill','startYear'],'2e');
 const s=mrfSettingsFromRaw(raw),applied=mrfRawFromSettings(s,raw);assert.equal(s.pricing,null);assert.equal(s.landfill,null);assert.deepEqual(applied.draft.pricing,raw.draft.pricing);assert.deepEqual(applied.draft.landfill,raw.draft.landfill);
 applied.pricingEnabled=true;assert.throws(()=>mrfSettingsFromRaw(applied));applied.pricingEnabled=false;applied.landfillEnabled=true;assert.throws(()=>mrfSettingsFromRaw(applied));
});
test('manual source drafts remain exact when a linked source is selected or imported',()=>{
 let raw=setMrfDraftValue(demo(),['source','components',0,'wetMass'],'unfinished amount');const before=structuredClone(raw.draft.source);
 raw=switchMrfSource(raw,'material');raw=alignMrfComponents(raw,['Fibre','Organics']);const s=mrfSettingsFromRaw(raw);assert.equal(replayMrfSettings(s).status,'MISSING_INPUT');
 const applied=mrfRawFromSettings(s,raw),back=switchMrfSource(applied,'manual');assert.deepEqual(back.draft.source,before);assert.throws(()=>mrfSettingsFromRaw(back));
});
test('explicit identity alignment preserves only matching coefficients and restores dormant strings',()=>{
 let raw=setMrfDraftValue(demo(),path,' +8.00e-1 ');raw=switchMrfSource(raw,'material');raw=alignMrfComponents(raw,['Fibre','Organics']);const before=structuredClone(raw);
 raw=alignMrfComponents(raw,['Organics','New']);assert.equal(mrfDraftValue(raw,path),'0.1');assert.equal(mrfDraftValue(raw,['stages',0,'products',0,'allocations',1,'fraction']),'');assert.deepEqual(raw.draft.stages[0].products[0].targetComponentIds,[]);
 raw=alignMrfComponents(raw,['Fibre','Organics']);assert.equal(mrfDraftValue(raw,path),' +8.00e-1 ');assert.deepEqual(raw.draft.stages[0].products[0].targetComponentIds,['Fibre']);assert.deepEqual(before.draft.stages,raw.draft.stages);
});
test('identity alignment is bounded and leaves inputs unchanged on duplicate or excessive identities',()=>{
 const raw=demo(),before=structuredClone(raw);for(const ids of [[],['same','same'],Array.from({length:31},(_,i)=>'c'+i)])assert.throws(()=>alignMrfComponents(raw,ids));assert.deepEqual(raw,before);
 let many=switchMrfSource(raw,'material');for(let i=0;i<600;i++){try{many=alignMrfComponents(many,Array.from({length:30},(_,j)=>i+'-'+j));}catch{break}}
 const snapshot=structuredClone(many);assert.throws(()=>alignMrfComponents(many,Array.from({length:30},(_,i)=>'final-'+i)),/limit/);assert.deepEqual(many,snapshot);
});
test('custom manual names update actual matrix targets while preserving exact Unicode text',()=>{
 const id='  source 東京 <b>literal</b> \ufeff',raw=renameMrfComponent(demo(),0,id),s=mrfSettingsFromRaw(raw);
 assert.equal(s.source.kind,'manual');assert.equal(s.stages[0].products[0].allocations[0].componentId,id);assert.deepEqual(s.stages[0].products[0].targetComponentIds,[id]);assert.equal(replayMrfSettings(s).status,'READY');
});
test('adding component, stage or product creates missing inputs without copying performance',()=>{
 for(const change of [addMrfComponent,addMrfStage,(r:ReturnType<typeof demo>)=>addMrfProduct(r,0)]){const raw=demo(),before=structuredClone(raw),next=change(raw);assert.equal(replayMrfSettings(mrfSettingsFromRaw(next)).status,'MISSING_INPUT');assert.deepEqual(raw,before);}
 const raw=addMrfProduct(demo(),0),p=alignMrfPrices(raw).draft.pricing!.products;assert.equal(p[1].marketedFraction,'');assert.equal(p[1].pricePerTonne,'');
});
test('clearing numbers retains names, declarations and explicit active scopes',()=>{
 const raw=demo();raw.draft.metadata.feed.citation='Retained';raw.pricingEnabled=true;const cleared=clearMrfNumbers(raw);assert.equal(cleared.draft.metadata.feed.citation,'Retained');assert.deepEqual(cleared.draft.stages.map(s=>s.id),raw.draft.stages.map(s=>s.id));assert.equal(cleared.pricingEnabled,true);assert.equal(cleared.draft.periodDays,'');
});
test('raw setter rejects prototypes, arrays, unknown fields and metadata object replacement',()=>{
 const raw=demo(),before=structuredClone(raw);for(const p of [[],['__proto__','polluted'],['stages','length'],['stages',0,'products'],['nope'],['metadata','feed']])assert.throws(()=>setMrfDraftValue(raw,p,'changed'));
 assert.equal(mrfDraftValue(raw,['__proto__']),undefined);assert.deepEqual(raw,before);assert.equal(Object.hasOwn(Object.prototype,'polluted'),false);
});
test('MRF complete reports escape data, neutralize spreadsheet strings and preserve numerical cells',()=>{
 const s=syntheticMrfSettings();s.metadata.feed.note='=HYPERLINK("https://invalid.test")';s.metadata.process.citation='<script>unsafe()</script> & "quoted"';const r=replayMrfSettings(s).result!;assert.ok(r);
 for(const language of ['en','tr','de'] as const){const html=mrfHtmlReport(s,r,language);assert.ok(html.includes('&lt;script&gt;unsafe()&lt;/script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('default-src'));assert.ok(html.includes('77.18')||html.includes('77,18'));assert.ok(html.includes('Fibre'));}
 const csv=mrfCsvReport(s,r);assert.ok(csv.includes("'=HYPERLINK"));for(const row of [...mrfInputRows(s),...(['process','revenue','landfill','source'] as const).flatMap(k=>mrfResultRows(r,k))])assert.ok(csv.includes(row.path),row.path);
 assert.ok(csv.includes('"process.stages.0.products.0.purityFraction"')||csv.includes('"result.process.stages.0.products.0.purityFraction"'));
 assert.throws(()=>mrfHtmlReport(s,r,'xx' as 'en'));
});
test('comparison compatibility covers exact model, source, calendar, targets and currency',()=>{
 const s=syntheticMrfSettings(),r=replayMrfSettings(s).result!,key=mrfComparisonKey(s,r),changed=structuredClone(s);changed.stages[0].capacityTonnesPerHour=5;
 assert.equal(mrfComparisonKey(changed,replayMrfSettings(changed).result!),key);
 for(const change of [(v:MrfSettings)=>{v.periodDays=2},(v:MrfSettings)=>{v.stages[0].products[0].targetComponentIds=['Organics']}]){const n=structuredClone(s);change(n);assert.notEqual(mrfComparisonKey(n,replayMrfSettings(n).result!),key);}
 const shifted=structuredClone(r);shifted.source.designYear=2028;assert.notEqual(mrfComparisonKey(s,shifted),key);
});

function slot<T>(name:string,input:T,events:string[]){let state={input:structuredClone(input) as T|null,raw:' invalid dormant '+name,status:'SYNTHETIC' as ExpertStatus,selection:'original'},reject=false;const adapter:EngineeringAdapter<T>={read:()=>({input:state.input,status:state.status,token:JSON.stringify(state)}),prepare:value=>{if(reject)throw Error('Rejected '+name);const before=structuredClone(state),after={...structuredClone(state),input:structuredClone(value),status:'EDITED_ASSUMPTIONS' as ExpertStatus};return {nextToken:JSON.stringify(after),apply:()=>{state=after;events.push(name)},restore:()=>{state=before;events.push('restore-'+name)}}}};return {adapter,read:()=>structuredClone(state),edit:()=>{state.raw+='!'},invalid:()=>{state.input=null},reject:()=>{reject=true}}}
function setup(includeWater=false){
 const material:MaterialProject=materialExample(),o=material.transport.operations,settings=syntheticMrfSettings(),declaration=()=>({status:'SYNTHETIC' as const,note:'Original synthetic example'}),waterSettings=syntheticWaterSettings(),waterDocument=createWaterProject(material,waterSettings,{hydrology:declaration(),quality:declaration(),treatment:declaration()}),document=createMrfProject(material,includeWater?waterDocument:null,settings,{mrf:declaration(),revenue:declaration(),landfill:declaration()});
 const events:string[]=[],engineering=createEngineeringBridge(),operations=createOperationsBridge(engineering),transport=createTransportBridge(operations),materials=createMaterialsBridge(transport),water=createWaterBridge(materials),bridge=createMrfBridge(materials,water),slots={landfill:slot('landfill',o.engineering.landfill,events),gas:slot('gas',o.engineering.gas,events),fleet:slot('fleet',o.fleet,events),economics:slot('economics',o.economics,events),compost:slot('compost',o.compost,events),routes:slot('routes',material.transport.routes,events),physical:slot('physical',material.physical,events),elemental:slot('elemental',material.elemental,events),biodegradability:slot('biodegradability',material.biodegradability,events),water:slot('water',waterSettings,events),mrf:slot('mrf',settings,events)};
 engineering.registerLandfill(slots.landfill.adapter);engineering.registerGas(slots.gas.adapter);operations.registerFleet(slots.fleet.adapter);operations.registerEconomics(slots.economics.adapter);operations.registerCompost(slots.compost.adapter);const routes:TransportRouteAdapter={prepare:slots.routes.adapter.prepare,read:()=>{const v=slots.routes.adapter.read();return {input:v.input,token:v.token,statuses:{hcs:v.status,scs:v.status,transfer:v.status}}}};transport.registerRoutes(routes);materials.registerPhysical(slots.physical.adapter);materials.registerElemental(slots.elemental.adapter);materials.registerBiodegradability(slots.biodegradability.adapter);water.register(slots.water.adapter);bridge.register(slots.mrf.adapter);
 return {document,slots,events,materials,water,bridge,snapshot:()=>Object.fromEntries(Object.entries(slots).map(([k,v])=>[k,v.read()]))};
}
test('MRF bridge captures only explicitly included water, without aliasing source settings',()=>{
 const s=setup(),first=s.bridge.capture();assert.equal(first.water,null);assert.equal(first.tokens.water,null);first.settings.metadata.feed.note='external';assert.notEqual(s.bridge.capture().settings.metadata.feed.note,'external');assert.ok(s.bridge.capture(true).water);s.slots.water.invalid();assert.doesNotThrow(()=>s.bridge.capture());assert.throws(()=>s.bridge.capture(true),/Correct/);
});
test('lazy MRF registration resolves waiting callers and stale cleanup cannot remove replacement',async()=>{
 const s=setup(),bridge=createMrfBridge(s.materials,s.water);let notices=0;bridge.subscribeLoading(()=>notices++);const a=bridge.ensureLoaded(),b=bridge.ensureLoaded();assert.equal(bridge.isRequested(),true);assert.equal(notices,2);const cleanup=bridge.register(s.slots.mrf.adapter);bridge.register({...s.slots.mrf.adapter});cleanup();await Promise.all([a,b]);assert.doesNotThrow(()=>bridge.capture());
});
const groups=['landfill','gas','fleet','economics','compost','routes','physical','elemental','biodegradability','water','mrf'] as const;
for(const group of groups)test('included MRF transaction rejects stale '+group+' before commit or undo',()=>{
 const s=setup(true),plan=s.bridge.prepare(s.document,s.bridge.tokens(true));s.slots[group].edit();const before=s.snapshot();assert.throws(()=>plan.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[]);
 const z=setup(true),applied=z.bridge.prepare(z.document,z.bridge.tokens(true));applied.commit(()=>z.events.push('city'));z.slots[group].edit();const after=z.snapshot(),count=z.events.length;assert.throws(()=>applied.revert(()=>z.events.push('old-city')),/changed/);assert.deepEqual(z.snapshot(),after);assert.equal(z.events.length,count);
});
test('excluded water changes neither block MRF transactions nor get overwritten by undo',()=>{
 const s=setup(false),plan=s.bridge.prepare(s.document,s.bridge.tokens());s.slots.water.edit();const before=s.slots.water.read();plan.commit(()=>s.events.push('city'));s.slots.water.invalid();const altered=s.slots.water.read();assert.notDeepEqual(before,altered);plan.revert(()=>s.events.push('old-city'));assert.deepEqual(s.slots.water.read(),altered);assert.ok(!s.events.includes('water')&&!s.events.includes('restore-water'));
});
test('MRF application repairs invalid drafts and restores all included snapshots once',()=>{
 const s=setup(true);s.slots.mrf.invalid();s.slots.water.invalid();const before=s.snapshot(),plan=s.bridge.prepare(s.document,s.bridge.tokens(true));plan.commit(()=>s.events.push('city'));assert.deepEqual(s.bridge.tokens(true),plan.nextTokens);assert.equal(s.bridge.capture(true).settings.periodDays,1);assert.throws(()=>plan.commit(()=>{}),/already applied/);plan.revert(()=>s.events.push('old-city'));assert.deepEqual(s.snapshot(),before);assert.throws(()=>plan.revert(()=>{}),/No MRF/);
});
test('MRF water scope disagreement and a rejected preparation cannot partially apply',()=>{
 const s=setup(true),before=s.snapshot();assert.throws(()=>s.bridge.prepare(s.document,s.bridge.tokens()),/scope/);s.slots.mrf.reject();assert.throws(()=>s.bridge.prepare(s.document,s.bridge.tokens(true)),/Rejected/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[]);
});
test('actual material snapshots notify identity/raw edits independently of missing unrelated gas',()=>{
 const s=setup();s.slots.gas.invalid();assert.ok(s.materials.materialSnapshot());let changed=0;const off=s.materials.subscribeMaterial(()=>changed++),old=s.materials.getMaterialToken();s.materials.registerPhysical({...s.slots.physical.adapter});assert.equal(changed,0);s.slots.physical.edit();s.materials.registerPhysical({...s.slots.physical.adapter});assert.equal(changed,1);assert.notEqual(s.materials.getMaterialToken(),old);s.slots.physical.invalid();s.materials.registerPhysical({...s.slots.physical.adapter});assert.equal(s.materials.materialSnapshot(),null);off();
});
