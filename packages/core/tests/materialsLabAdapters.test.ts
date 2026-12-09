import test from 'node:test'
import assert from 'node:assert/strict'
import {syntheticCompositionDraft,syntheticChemistryDraft,syntheticBiodegradabilityDraft,type ExpertStatus} from '../src/syntheticExpertDefaults.ts'
import {replayMaterialProject,parseMaterialSettings,resolveMaterialLoad,MATERIAL_LOAD_STREAMS,ELEMENTS,type MaterialProject,type MaterialSettings} from '../src/materialProject.ts'
import {initialMaterialLoad,materialFractionFromDraft,materialPhysicalFromDraft,materialPhysicalDraft,materialElementalFromDraft,materialElementalDraft,materialBiodegradabilityFromDraft,materialBiodegradabilityDraft,finiteMaterialResult,ownMaterialValue,type MaterialElementalRaw} from '../../../apps/web/src/materialsLabAdapters.ts'
import {createMaterialsBridge} from '../../../apps/web/src/materialsBridge.ts'
import {createTransportBridge,type TransportRouteAdapter} from '../../../apps/web/src/transportBridge.ts'
import {createOperationsBridge} from '../../../apps/web/src/operationsBridge.ts'
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts'
import {materialsInputRows,materialsResultRows,materialsSourceRows,materialsLabel} from '../../../apps/web/src/materialsReview.ts'
import {materialsCopy} from '../../../apps/web/src/materialsWorkspaceCopy.ts'
import {materialsLabCopy,materialComponentLabel} from '../../../apps/web/src/materialsLabCopy.ts'
import {displayText} from '../src/presentation.ts'
import {canonicalDecimalDraft,displayDecimalDraft} from '../src/localizedNumber.ts'
// @ts-ignore Shared executable acceptance vectors.
import {materialExample,materialBenchmark,defaultMaterialSettings} from '../../../tools/projects/material_vectors.mjs'
const fixture=():MaterialProject=>materialExample()
const settings=(d:MaterialProject):MaterialSettings=>({physical:d.physical,elemental:d.elemental,biodegradability:d.biodegradability})
const drafts=()=>({physical:{components:syntheticCompositionDraft(),load:initialMaterialLoad(),literalNames:false},elemental:{draft:syntheticChemistryDraft(),reference:'P'} as MaterialElementalRaw,bio:syntheticBiodegradabilityDraft()})
test('actual three-panel drafts capture canonical fractions and the explicit connected source',()=>{
 const d=drafts(),names=d.physical.components.map(r=>r.name),s={physical:materialPhysicalFromDraft(d.physical),elemental:materialElementalFromDraft(names,d.elemental),biodegradability:materialBiodegradabilityFromDraft(names,d.bio)}
 assert.deepEqual(s,defaultMaterialSettings());assert.deepEqual(parseMaterialSettings(s),s)
 d.physical.components[0].moisture='12.5';d.elemental.draft.Food.P='0.75';d.elemental.reference='N';d.bio.Food='63.5'
 assert.equal(materialPhysicalFromDraft(d.physical).components[0].moistureFraction,.125);assert.equal(materialElementalFromDraft(names,d.elemental).components[4].fractions.P,.0075);assert.equal(materialElementalFromDraft(names,d.elemental).reference,'N');assert.equal(materialBiodegradabilityFromDraft(names,d.bio).components[4].biodegradableFraction,.635)
})
test('blank or invalid active material inputs never silently become zero',()=>{
 const d=drafts(),names=d.physical.components.map(r=>r.name);d.physical.components[0].share='';assert.throws(()=>materialPhysicalFromDraft(d.physical),/Complete/);d.elemental.draft.Food.C='';assert.throws(()=>materialElementalFromDraft(names,d.elemental),/Complete/);d.bio.Food='';assert.throws(()=>materialBiodegradabilityFromDraft(names,d.bio),/Complete/)
})
test('imported material percentages round-trip exactly despite binary multiplication and division gaps',()=>{
 const d=fixture();for(const [i,row] of d.elemental.components.entries())row.fractions.C=.3+i*.01
 const names=d.physical.components.map(row=>row.name),raw=drafts(),next=materialElementalDraft(raw.elemental,d.elemental)
 assert.equal(next.draft.Plastic.C,'32.999999999999996');assert.equal(next.draft.Food.C,'33.999999999999997')
 assert.deepEqual(materialElementalFromDraft(names,next),d.elemental)
 assert.notEqual(Number(next.draft.Plastic.C)/100,d.elemental.components[3].fractions.C)
 for(const language of ['tr','de'] as const)assert.equal(materialFractionFromDraft(canonicalDecimalDraft(displayDecimalDraft(next.draft.Plastic.C,language),language)),d.elemental.components[3].fractions.C)
})
test('all material fraction fields preserve exact canonical values across exponent and subnormal boundaries',()=>{
 const values=[0,Number.MIN_VALUE,Number.MIN_VALUE*2,1e-320,2.225073858507201e-308,2.2250738585072014e-308,1e-100,1e-9,1e-7,1e-6,Number.EPSILON,.1,.3,.32999999999999996,.33999999999999997,1/3,1-Number.EPSILON/2,1]
 for(const value of values){const d=fixture(),raw=drafts(),names=d.physical.components.map(row=>row.name);d.physical.load.share=value;for(const row of d.physical.components){row.fraction=value;row.moistureFraction=value}for(const row of d.elemental.components)for(const e of ELEMENTS)row.fractions[e]=value;for(const row of d.biodegradability.components)row.biodegradableFraction=value
  assert.deepEqual(materialPhysicalFromDraft(materialPhysicalDraft(d.physical)),d.physical);assert.deepEqual(materialElementalFromDraft(names,materialElementalDraft(raw.elemental,d.elemental)),d.elemental);assert.deepEqual(materialBiodegradabilityFromDraft(names,materialBiodegradabilityDraft(raw.bio,d.biodegradability)),d.biodegradability)
 }
})
test('percentage decimal scaling retains canonical grammar and rejects nonzero underflow',()=>{
 assert.equal(materialFractionFromDraft('  +3.2999999999999996E1  '),.32999999999999996);assert.equal(materialFractionFromDraft('.75'),.0075);assert.equal(materialFractionFromDraft('-2.5e1'),-.25);assert.equal(materialFractionFromDraft('0e999999'),0)
 for(const text of ['', ' ', '1.', '1e', '1,2', '0x10', 'Infinity', 'NaN', '1e309', '5e-324','1e-400'])assert.throws(()=>materialFractionFromDraft(text),/material|Material/)
})
for(const stream of MATERIAL_LOAD_STREAMS)test('material source '+stream+' retains zero shares but requires an available source',()=>{
 const d=drafts();d.physical.load={source:stream,share:'0'};const s=materialPhysicalFromDraft(d.physical);assert.deepEqual(s.load,{kind:'stream',stream,share:0});assert.equal(resolveMaterialLoad(s.load,{[stream]:12}),0);assert.throws(()=>resolveMaterialLoad(s.load,{[stream]:null}),/unavailable/);assert.throws(()=>resolveMaterialLoad(s.load,{}),/unavailable/)
})
test('imported custom and integer-like names retain ordered owned data and inactive local raw rows',()=>{
 const d=fixture(),names=['__proto__','constructor','2','10','İstanbul <b>ham</b>','東京🌱'];for(const part of [d.physical,d.elemental,d.biodegradability])part.components.forEach((r,i)=>{r.name=names[i]})
 const old=drafts();Object.assign(old.elemental.draft,{dormant:{C:'invalid',H:'',O:'',N:'',S:'',P:''}});old.bio.dormant='invalid';const before=structuredClone(old)
 const p=materialPhysicalDraft(d.physical),e=materialElementalDraft(old.elemental,d.elemental),b=materialBiodegradabilityDraft(old.bio,d.biodegradability)
 assert.deepEqual(old,before);assert.deepEqual(p.components.map(r=>r.name),names);assert.deepEqual(materialElementalFromDraft(names,e),d.elemental);assert.deepEqual(materialBiodegradabilityFromDraft(names,b),d.biodegradability);assert.deepEqual(materialPhysicalFromDraft(p),d.physical)
 assert.deepEqual(e.draft.dormant,old.elemental.draft.dormant);assert.equal(b.dormant,'invalid');for(const name of names){assert.ok(Object.hasOwn(e.draft,name));assert.ok(Object.hasOwn(b,name))}assert.equal(Object.getPrototypeOf(e.draft),Object.prototype);assert.equal(Object.getPrototypeOf(b),Object.prototype);assert.equal(ownMaterialValue({},'constructor'),undefined)
})
test('imported names stay literal across languages while authored example names keep their translations',()=>{
 const original=drafts().physical,before=structuredClone(original),incoming=materialPhysicalDraft(materialPhysicalFromDraft(original));assert.equal(original.literalNames,false);assert.equal(incoming.literalNames,true);assert.deepEqual(original,before);assert.deepEqual(materialPhysicalFromDraft(incoming),materialPhysicalFromDraft(original))
 for(const language of ['en','tr','de'] as const){const translate=(name:string)=>displayText(language,name);for(const name of ['Food','__proto__','constructor','İstanbul <b>東京🌱</b>'])assert.equal(materialComponentLabel(name,incoming.literalNames,translate),name);assert.equal(materialComponentLabel('Food',original.literalNames,translate),translate('Food'));if(language!=='en')assert.notEqual(translate('Food'),'Food')}
 const restored=structuredClone(before);assert.equal(restored.literalNames,false);assert.equal(materialComponentLabel('Food',restored.literalNames,name=>displayText('tr',name)),displayText('tr','Food'))
 assert.equal(materialComponentLabel('Food',true,()=>{throw new Error('Imported data must bypass translation')}),'Food')
})
test('missing owned chemical and biodegradable fields do not use inherited properties or zero defaults',()=>{
 const raw={draft:{},reference:'P'} as MaterialElementalRaw;assert.throws(()=>materialElementalFromDraft(['constructor'],raw),/Complete/);assert.throws(()=>materialBiodegradabilityFromDraft(['__proto__'],{}),/Complete/)
 const row=Object.create({C:'50'});Object.assign(row,{H:'0',O:'0',N:'0',S:'0',P:'0'});raw.draft={sample:row};assert.throws(()=>materialElementalFromDraft(['sample'],raw),/Complete/)
})
for(const stage of ['physical','elemental','biodegradability'] as const)test(stage+' percentage overflow rejects preparation without changing raw state',()=>{
 const d=fixture(),raw=drafts(),before=structuredClone(raw);if(stage==='physical'){d.physical.components[0].fraction=Number.MAX_VALUE;assert.throws(()=>materialPhysicalDraft(d.physical),/finite/)}else if(stage==='elemental'){d.elemental.components[0].fractions.C=Number.MAX_VALUE;assert.throws(()=>materialElementalDraft(raw.elemental,d.elemental),/finite/)}else{d.biodegradability.components[0].biodegradableFraction=Number.MAX_VALUE;assert.throws(()=>materialBiodegradabilityDraft(raw.bio,d.biodegradability),/finite/)}assert.deepEqual(raw,before)
})
test('live finite-result boundary keeps legitimate unknowns but rejects overflowed ratios',()=>{const valid={moleRatios:null,carbonNitrogenRatio:null,biodegradableFraction:null,totalDryMass:0};assert.equal(finiteMaterialResult(valid),valid);assert.throws(()=>finiteMaterialResult({...valid,carbonNitrogenRatio:Infinity}),/finite/);assert.throws(()=>finiteMaterialResult({elementMasses:{C:NaN}}),/finite/)})

function slot<T>(name:string,input:T,events:string[],status:ExpertStatus='SYNTHETIC'){
 let state={input:structuredClone(input) as T|null,raw:' invalid dormant '+name,status,selection:'original'},fail=false
 const adapter:EngineeringAdapter<T>={read:()=>({input:state.input,status:state.status,token:JSON.stringify(state)}),prepare:value=>{if(fail)throw new Error('Rejected '+name);const before=structuredClone(state),after={...structuredClone(state),input:structuredClone(value),status:'EDITED_ASSUMPTIONS' as ExpertStatus};return {nextToken:JSON.stringify(after),apply:()=>{state=after;events.push(name)},restore:()=>{state=before;events.push('restore-'+name)}}}}
 return {adapter,read:()=>structuredClone(state),invalid:()=>{state.input=null},reject:()=>{fail=true},edit:(kind:'raw'|'selection'|'status'='raw')=>{if(kind==='raw')state.raw+='!';else if(kind==='selection')state.selection+='!';else state.status=state.status==='SYNTHETIC'?'EDITED_ASSUMPTIONS':'SYNTHETIC'}}
}
function setup(){
 const initial=fixture(),events:string[]=[],engineering=createEngineeringBridge(),operations=createOperationsBridge(engineering),transport=createTransportBridge(operations),bridge=createMaterialsBridge(transport),o=initial.transport.operations
 const slots={landfill:slot('landfill',o.engineering.landfill,events),gas:slot('gas',o.engineering.gas,events),fleet:slot('fleet',o.fleet,events),economics:slot('economics',o.economics,events),compost:slot('compost',o.compost,events),routes:slot('routes',initial.transport.routes,events),physical:slot('physical',initial.physical,events),elemental:slot('elemental',initial.elemental,events,'HISTORICAL_REFERENCE'),biodegradability:slot('biodegradability',initial.biodegradability,events,'EDITED_ASSUMPTIONS')}
 engineering.registerLandfill(slots.landfill.adapter);engineering.registerGas(slots.gas.adapter);operations.registerFleet(slots.fleet.adapter);operations.registerEconomics(slots.economics.adapter);operations.registerCompost(slots.compost.adapter)
 const routeAdapter:TransportRouteAdapter={prepare:slots.routes.adapter.prepare,read:()=>{const r=slots.routes.adapter.read();return {input:r.input,token:r.token,statuses:{hcs:r.status,scs:r.status,transfer:r.status}}}};transport.registerRoutes(routeAdapter)
 bridge.registerPhysical(slots.physical.adapter);bridge.registerElemental(slots.elemental.adapter);bridge.registerBiodegradability(slots.biodegradability.adapter)
 return {initial,events,bridge,transport,slots,snapshot:()=>Object.fromEntries(Object.entries(slots).map(([key,v])=>[key,v.read()]))}
}
test('material capture clones actual settings and preserves each source status',()=>{const s=setup(),c=s.bridge.capture();assert.deepEqual(c.settings,settings(s.initial));assert.deepEqual(c.statuses,{physical:'SYNTHETIC',elemental:'HISTORICAL_REFERENCE',biodegradability:'EDITED_ASSUMPTIONS'});c.settings.physical.components[0].fraction=.99;assert.notEqual(s.bridge.capture().settings.physical.components[0].fraction,.99);assert.deepEqual(c.tokens,s.bridge.tokens())})
test('material registration requires all panels and stale cleanup cannot remove a replacement',()=>{const s=setup(),bridge=createMaterialsBridge(s.transport);assert.throws(()=>bridge.capture(),/not ready/);const clean=bridge.registerPhysical(s.slots.physical.adapter);bridge.registerPhysical({...s.slots.physical.adapter});clean();bridge.registerElemental(s.slots.elemental.adapter);bridge.registerBiodegradability(s.slots.biodegradability.adapter);assert.doesNotThrow(()=>bridge.capture())})
for(const group of ['physical','elemental','biodegradability'] as const)test('invalid '+group+' prevents capture while preserving editable tokens',()=>{const s=setup();s.slots[group].invalid();assert.throws(()=>s.bridge.capture(),/all three/);assert.equal(typeof s.bridge.tokens()[group],'string')})
for(const group of ['landfill','gas','fleet','economics','compost','routes','physical','elemental','biodegradability'] as const)test(group+' rejected preparation causes no city or model writes',()=>{const s=setup(),before=s.snapshot();s.slots[group].reject();assert.throws(()=>s.bridge.prepare(s.initial,s.bridge.tokens()),/Rejected/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])})
for(const group of ['landfill','gas','fleet','economics','compost','routes','physical','elemental','biodegradability'] as const)test('intervening '+group+' edits reject material commit and reversal',()=>{
 const s=setup(),p=s.bridge.prepare(s.initial,s.bridge.tokens());s.slots[group].edit();const before=s.snapshot();assert.throws(()=>p.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[])
 const z=setup(),q=z.bridge.prepare(z.initial,z.bridge.tokens());q.commit(()=>z.events.push('city'));z.slots[group].edit();const after=z.snapshot(),count=z.events.length;assert.throws(()=>q.revert(()=>z.events.push('old-city')),/changed/);assert.deepEqual(z.snapshot(),after);assert.equal(z.events.length,count)
})
for(const kind of ['selection','status'] as const)test('material '+kind+' edits are guarded even without changing canonical numbers',()=>{const s=setup(),p=s.bridge.prepare(s.initial,s.bridge.tokens());s.slots.physical.edit(kind);assert.throws(()=>p.commit(()=>{}),/changed/);const z=setup(),q=z.bridge.prepare(z.initial,z.bridge.tokens());q.commit(()=>{});z.slots.elemental.edit(kind);assert.throws(()=>q.revert(()=>{}),/changed/)})
test('one combined application repairs invalid material drafts and restores all raw groups once',()=>{
 const s=setup();for(const group of ['physical','elemental','biodegradability'] as const)s.slots[group].invalid();const before=s.snapshot(),p=s.bridge.prepare(s.initial,s.bridge.tokens());p.commit(()=>s.events.push('city'));assert.deepEqual(s.events,['city','physical','elemental','biodegradability','routes','fleet','economics','compost','landfill','gas']);assert.deepEqual(s.bridge.tokens(),p.nextTokens);assert.deepEqual(s.bridge.capture().settings,settings(s.initial));assert.throws(()=>p.commit(()=>{}),/already applied/);p.revert(()=>s.events.push('old-city'));assert.deepEqual(s.snapshot(),before);assert.throws(()=>p.revert(()=>{}),/No material/)
})
test('city refusal occurs before every material or previous-model mutation',()=>{const s=setup(),before=s.snapshot(),p=s.bridge.prepare(s.initial,s.bridge.tokens());assert.throws(()=>p.commit(()=>{throw new Error('dirty')}),/dirty/);assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events,[]);p.commit(()=>{});const after=s.snapshot(),count=s.events.length;assert.throws(()=>p.revert(()=>{throw new Error('changed city')}),/changed city/);assert.deepEqual(s.snapshot(),after);assert.equal(s.events.length,count)})
test('published network source notifies consumers, distinguishes zero from missing and clears invalid values',()=>{
 const s=setup(),seen:(number|null)[]=[],unsubscribe=s.bridge.subscribeTransferLoad(()=>seen.push(s.bridge.getTransferLoad()));assert.equal(s.bridge.getTransferLoad(),null);s.bridge.publishTransferLoad(12);s.bridge.publishTransferLoad(12);s.bridge.publishTransferLoad(0);s.bridge.publishTransferLoad(null);s.bridge.publishTransferLoad(NaN);s.bridge.publishTransferLoad(-1);s.bridge.publishTransferLoad(8);assert.deepEqual(seen,[12,0,null,8]);s.bridge.publishTransferLoad(Infinity);assert.equal(s.bridge.getTransferLoad(),null);assert.throws(()=>resolveMaterialLoad({kind:'stream',stream:'fleet.transferLoad',share:0},{'fleet.transferLoad':s.bridge.getTransferLoad()}),/unavailable/);unsubscribe();s.bridge.publishTransferLoad(9);assert.deepEqual(seen,[12,0,null,8,null])
})
function flat(value:unknown,path:string):[string,unknown][]{return value!==null&&typeof value==='object'?Object.entries(value).flatMap(([key,v])=>flat(v,path+'.'+key)):[[path,value]]}
test('review exposes every source, input, physical, chemical, biological and stream leaf with translated labels and explicit units',()=>{
 const cases:MaterialProject[]=[fixture(),materialBenchmark(),fixture(),fixture()];cases[2].physical.load.share=0;for(const row of cases[3].elemental.components)row.fractions.P=0
 for(const d of cases){const replay=replayMaterialProject(d);assert.equal(replay.status,'READY');const r=replay.result!;for(const stage of ['physical','elemental','biodegradability'] as const)assert.deepEqual(materialsInputRows(d,stage).map(row=>[row.path,row.value]),flat(d[stage],stage));assert.deepEqual(materialsSourceRows(r).map(row=>[row.path,row.value]),flat(r.source,'source'));for(const stage of ['physical','elemental','biodegradability','streams'] as const){const rows=materialsResultRows(r,stage);assert.deepEqual(rows.map(row=>[row.path,row.value]),flat(r[stage],stage));assert.equal(new Set(rows.map(row=>row.path)).size,rows.length);for(const row of [...rows,...materialsSourceRows(r)]){assert.ok(row.unit);for(const language of ['en','tr','de'] as const){for(const key of row.labels)assert.ok(materialsLabel(language,key));if(row.unit==='category')assert.ok(materialsLabel(language,row.value==='stream'?'streamKind':String(row.value)))}}}for(const stage of ['physical','elemental','biodegradability'] as const)for(const row of materialsInputRows(d,stage))for(const language of ['en','tr','de'] as const)for(const key of row.labels)assert.ok(materialsLabel(language,key))
  for(const code of r.warnings.filter(code=>!r.transport.warnings.includes(code)))for(const language of ['en','tr','de'] as const)assert.ok(Object.hasOwn(materialsCopy(language),code))
 }
 const zero=materialsResultRows(replayMaterialProject(cases[2]).result!,'biodegradability');assert.equal(zero.find(row=>row.path==='biodegradability.biodegradableFraction')!.value,null);const absent=materialsResultRows(replayMaterialProject(cases[3]).result!,'elemental');assert.equal(absent.find(row=>row.path==='elemental.moleRatios')!.value,null)
 for(const language of ['en','tr','de'] as const){assert.match(materialsLabCopy(language).share,/%/);assert.doesNotMatch(materialsLabel(language,'share'),/%/)}
})
