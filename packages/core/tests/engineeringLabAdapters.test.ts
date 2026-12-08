import test from 'node:test'
import assert from 'node:assert/strict'
import {syntheticLandfillScenario,syntheticGasDefaults} from '../src/syntheticExpertDefaults.ts'
import {createEngineeringProject} from '../src/engineeringProject.ts'
import {projectDocumentFromDraft} from '../src/projectSchema.ts'
import {syntheticProjectDraft} from '../src/projectStarter.ts'
import {landfillSettingsDraft,gasSettingsDraft,type LandfillSettings,type GasSettings} from '../../../apps/web/src/engineeringLabAdapters.ts'
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts'
import {engineeringInputRows,engineeringColumnLabels} from '../../../apps/web/src/engineeringReview.ts'
import {engineeringLabel} from '../../../apps/web/src/engineeringWorkspaceCopy.ts'
import {ENGINEERING_TABLES} from '../src/engineeringProject.ts'
import type {Draft as LandfillDraft} from '../../../apps/web/src/components/useLandfillDesign.ts'
import type {GasDraft} from '../../../apps/web/src/components/GasLab.tsx'

function settings(){const {projection:lp,...landfill}=syntheticLandfillScenario(),{projection:gp,...gas}=syntheticGasDefaults();assert.ok(lp&&gp);return {landfill:landfill as LandfillSettings,gas:gas as GasSettings}}
const ld=()=>Object.fromEntries('baseYear population growth startYear endYear wasteRate wasteGrowth recycling compost rejects days density cover reserve length width height slope support ratio increment land lift phase stressDensity stressCover stressRejects stressGrowth'.split(' ').map(k=>[k,'old-'+k])) as LandfillDraft
const gd=()=>Object.fromEntries('baseYear population growth start end rate rateGrowth recycle compost reject days k l0 fraction post collect oxidize energyShare flare collectionStart collectionEnd lhv capacity availability electrical thermal heatUse aux destruction price heatPrice variable fixed density gwp grid heatFactor extra baselineExtra'.split(' ').map(k=>[k,'old-'+k])) as GasDraft
const city=()=>projectDocumentFromDraft(syntheticProjectDraft('medium','engineering-adapter-test'))

test('engineering landfill adapter converts canonical units and preserves all dormant projections',()=>{
 const original=ld(),s=settings().landfill;s.compactedDensity=.83;s.coverFraction=.12;s.reserveFraction=.16;s.maxSiteArea=735000;s.geometry.baseLength=732;s.geometry.baseWidth=455;s.stress.annualPopulationGrowth=.025
 const next=landfillSettingsDraft(original,s)
 assert.equal(next.draft.density,'0.83');assert.equal(next.draft.cover,'12');assert.equal(next.draft.reserve,'16');assert.equal(next.draft.land,'73.5');assert.equal(next.draft.length,'732');assert.equal(next.draft.width,'455');assert.equal(next.draft.stressGrowth,'2.5')
 for(const key of ['baseYear','population','growth','startYear','endYear','wasteRate','wasteGrowth','recycling','compost','rejects','days'] as const)assert.equal(next.draft[key],original[key],key)
 assert.deepEqual(original,ld());assert.equal(next.mode,'manual')
})
test('automatic landfill adapter retains inactive manual geometry instead of canonical placeholders',()=>{
 const original=ld(),s=settings().landfill;s.sizingMode='automatic';s.geometry.baseLength=1;s.geometry.baseWidth=1
 const next=landfillSettingsDraft(original,s);assert.equal(next.mode,'automatic');assert.equal(next.draft.length,'old-length');assert.equal(next.draft.width,'old-width');assert.equal(Number(next.draft.height),s.geometry.height)
})
test('gas adapter restores actual engineering/chemistry values and leaves independent projection strings untouched',()=>{
 const original=gd(),s=settings().gas;s.energy.installedCapacityKW=350;s.energy.electricityPricePerMWh=107;s.climate.methaneGwp=28;s.management.collectionFraction=.63;s.decayRate=.037;s.additionalProjectTCO2ePerYear=42
 const next=gasSettingsDraft(original,s)
 assert.equal(next.draft.capacity,'0.35');assert.equal(next.draft.price,'107');assert.equal(next.draft.gwp,'28');assert.equal(next.draft.collect,'63');assert.equal(next.draft.k,'0.037');assert.equal(next.draft.extra,'42')
 for(const key of ['baseYear','population','growth','start','end','rate','rateGrowth','recycle','compost','reject','days'] as const)assert.equal(next.draft[key],original[key],key)
 assert.equal(next.materials.length,s.materials.length);assert.equal(Number(next.materials[0].moistureFraction),s.materials[0].moistureFraction*100)
 next.materials[0].name='changed';assert.notEqual(s.materials[0].name,'changed');assert.deepEqual(original,gd())
})
test('Buswell restore preserves dormant manual potential fields and refuses an unrepresentable destruction pair',()=>{
 const s=settings().gas;s.potentialMode='buswell';s.methanePotential=0;s.methaneFraction=.5
 const next=gasSettingsDraft(gd(),s);assert.equal(next.mode,'buswell');assert.equal(next.draft.l0,'old-l0');assert.equal(next.draft.fraction,'old-fraction')
 s.management.energyDestructionFraction=.8;assert.throws(()=>gasSettingsDraft(gd(),s),/cannot be represented/)
})
test('adapter preparation rejects absent explicit site/capacity values before a write',()=>{
 const s=settings();delete (s.landfill as Partial<LandfillSettings>).maxSiteArea;assert.throws(()=>landfillSettingsDraft(ld(),s.landfill),/explicit finite/)
 delete (s.gas.energy as Partial<GasSettings['energy']>).installedCapacityKW;assert.throws(()=>gasSettingsDraft(gd(),s.gas),/explicit finite/)
})
test('positive SI quantities cannot silently become zero in hectare/MW controls',()=>{
 const s=settings();s.landfill.maxSiteArea=Number.MIN_VALUE;s.gas.energy.installedCapacityKW=Number.MIN_VALUE
 assert.throws(()=>landfillSettingsDraft(ld(),s.landfill),/underflow/);assert.throws(()=>gasSettingsDraft(gd(),s.gas),/underflow/)
})

function setup(){
 const initial=settings(),bridge=createEngineeringBridge(),events:string[]=[]
 let landfill=structuredClone(initial.landfill),gas=structuredClone(initial.gas)
 const slot=<T>(name:string,read:()=>T,write:(v:T)=>void):EngineeringAdapter<T>=>({read:()=>({input:read(),status:'SYNTHETIC',token:JSON.stringify(read())}),prepare:value=>{const before=structuredClone(read()),after=structuredClone(value);return {nextToken:JSON.stringify(after),apply:()=>{events.push(name);write(after)},restore:()=>{events.push('restore-'+name);write(before)}}}})
 const l=slot('landfill',()=>landfill,v=>{landfill=v}),g=slot('gas',()=>gas,v=>{gas=v})
 bridge.registerLandfill(l);bridge.registerGas(g)
 return {bridge,events,initial,l,g,get:()=>({landfill,gas}),editLandfill:()=>{landfill={...landfill,compactedDensity:.91}}}
}
test('bridge capture copies both actual input groups and reports local provenance declarations',()=>{
 const s=setup(),captured=s.bridge.capture();assert.deepEqual(captured.landfill,s.initial.landfill);assert.deepEqual(captured.gas,s.initial.gas);assert.equal(captured.statuses.gas,'SYNTHETIC');captured.gas.materials[0].name='external';assert.notEqual(s.get().gas.materials[0].name,'external')
})
test('bridge requires both mounted model adapters and old cleanup cannot unregister a replacement',()=>{
 const b=createEngineeringBridge(),s=setup();assert.throws(()=>b.capture(),/not ready/)
 const cleanup=b.registerLandfill(s.l);b.registerLandfill({...s.l});cleanup();b.registerGas(s.g);assert.doesNotThrow(()=>b.capture())
})
test('failed preparation of the second model does not write the first model or city',()=>{
 const s=setup();s.bridge.registerGas({...s.g,prepare:()=>{throw new Error('Gas rejected')}})
 assert.throws(()=>s.bridge.prepare(s.initial,s.bridge.tokens()),/Gas rejected/);assert.deepEqual(s.events,[]);assert.deepEqual(s.get(),s.initial)
})
test('stale raw tokens reject a combined apply before any city or model mutation',()=>{
 const s=setup(),plan=s.bridge.prepare(s.initial,s.bridge.tokens());s.editLandfill()
 assert.throws(()=>plan.commit(()=>s.events.push('city')),/changed/);assert.deepEqual(s.events,[]);assert.equal(s.get().landfill.compactedDensity,.91)
})
test('a rejected city revision cannot leave either engineering model partially applied',()=>{
 const s=setup(),next=settings();next.landfill.compactedDensity=.71;const plan=s.bridge.prepare(next,s.bridge.tokens())
 assert.throws(()=>plan.commit(()=>{throw new Error('City revision rejected')}),/revision rejected/);assert.deepEqual(s.events,[]);assert.deepEqual(s.get(),s.initial)
})
test('combined apply and guarded one-time revert restore both exact previous snapshots',()=>{
 const s=setup(),next=settings();next.landfill.compactedDensity=.71;next.gas.energy.installedCapacityKW=200
 const plan=s.bridge.prepare(next,s.bridge.tokens());plan.commit(()=>s.events.push('city'));assert.deepEqual(s.events,['city','landfill','gas']);assert.deepEqual(s.get(),next);assert.deepEqual(s.bridge.tokens(),plan.nextTokens)
 assert.throws(()=>plan.commit(()=>s.events.push('duplicate')),/already applied/)
 plan.revert(()=>s.events.push('city-before'));assert.deepEqual(s.get(),s.initial);assert.deepEqual(s.events,['city','landfill','gas','city-before','restore-landfill','restore-gas'])
 assert.throws(()=>plan.revert(()=>s.events.push('duplicate')),/No engineering/)
})
test('intervening engineering edits reject revert and preserve current values',()=>{
 const s=setup(),plan=s.bridge.prepare(s.initial,s.bridge.tokens());plan.commit(()=>{});s.editLandfill();const count=s.events.length
 assert.throws(()=>plan.revert(()=>s.events.push('city-before')),/changed/);assert.equal(s.events.length,count);assert.equal(s.get().landfill.compactedDensity,.91)
})
test('review rows expose every canonical setting exactly once, with units and unaltered user labels',()=>{
 const s=settings();s.gas.materials[0].name='manual';const doc=createEngineeringProject(city(),s.landfill,s.gas)
 const flat=(value:object,prefix:string):[string,unknown][]=>Object.entries(value).flatMap(([k,v])=>typeof v==='object'&&v!==null?flat(v,prefix+'.'+k):[[prefix+'.'+k,v]])
 for(const section of ['landfill','gas'] as const){const actual=engineeringInputRows(doc,section),expected=new Map(flat(doc[section],section));assert.equal(actual.length,expected.size);assert.equal(new Set(actual.map(r=>r.path)).size,actual.length);for(const row of actual){assert.equal(row.value,expected.get(row.path));assert.ok(row.unit)}}
 assert.equal(engineeringInputRows(doc,'gas').find(r=>r.path==='gas.materials.0.name')!.display,'manual')
 for(const spec of Object.values(ENGINEERING_TABLES))for(const key of spec.columns)assert.ok(engineeringColumnLabels[key],key)
})
test('engineering review labels are localized without translating arbitrary material names',()=>{
 const s=settings(),d=createEngineeringProject(city(),s.landfill,s.gas),labels=[...engineeringInputRows(d,'landfill'),...engineeringInputRows(d,'gas')].map(x=>x.label)
 for(const language of ['tr','de'] as const){for(const label of labels)assert.ok(engineeringLabel(language,label));assert.notEqual(engineeringLabel(language,'Sizing mode'),'Sizing mode');assert.notEqual(engineeringLabel(language,'Wet sample mass (t)'),'Wet sample mass (t)')}
})
