import test from 'node:test'
import assert from 'node:assert/strict'
import {labTransaction} from '../../../apps/web/src/labTransaction.ts'
import {createEngineeringBridge,type EngineeringAdapter} from '../../../apps/web/src/engineeringBridge.ts'
import {createOperationsBridge} from '../../../apps/web/src/operationsBridge.ts'
import {createTransportBridge} from '../../../apps/web/src/transportBridge.ts'
import {createMaterialsBridge} from '../../../apps/web/src/materialsBridge.ts'
import {createWaterBridge} from '../../../apps/web/src/waterBridge.ts'
import {createMrfBridge} from '../../../apps/web/src/mrfBridge.ts'
import {syntheticMrfSettings} from '../src/mrfSettings.ts'
import {createMrfProject} from '../src/mrfProject.ts'
import {createWaterProject,syntheticWaterSettings} from '../src/waterProject.ts'
import {createProjectOwner} from '../src/projectOwner.ts'
import {initialDemoScenario,initialDemoDraft} from '../../../apps/web/src/initialProject.ts'
import {projectDocumentFromDraft} from '../src/projectDocument.ts'
import {materialExample} from '../../../tools/projects/material_vectors.mjs'

type Direction='apply'|'restore'
function slot<T>(value:T,name:string,events:string[]){
 let state={input:structuredClone(value),raw:' original draft '+name,selection:'old'}
 const faults=new Map<Direction,'before'|'after'>()
 const adapter:EngineeringAdapter<T>={read:()=>({input:state.input,status:'SYNTHETIC',token:JSON.stringify(state)}),prepare:next=>{
  const before=structuredClone(state),after={input:structuredClone(next),raw:' applied '+name,selection:'new'}
  const write=(direction:Direction,value:typeof state)=>{
   events.push(direction+':'+name)
   const fault=faults.get(direction);faults.delete(direction)
   if(fault==='before')throw Error(direction+' '+name)
   state=value
   if(fault==='after')throw Error(direction+' '+name)
  }
  return {nextToken:JSON.stringify(after),apply:()=>write('apply',after),restore:()=>write('restore',before)}
 }}
 return {adapter,read:()=>structuredClone(state),fault:(direction:Direction,when:'before'|'after'='after')=>faults.set(direction,when)}
}
function setup(includeWater=true){
 const material=materialExample(),o=material.transport.operations,settings=syntheticMrfSettings(),w=syntheticWaterSettings(),declaration=()=>({status:'SYNTHETIC' as const,note:'Synthetic transaction fixture'}),waterDoc=createWaterProject(material,w,{hydrology:declaration(),quality:declaration(),treatment:declaration()}),document=createMrfProject(material,includeWater?waterDoc:null,settings,{mrf:declaration(),revenue:declaration(),landfill:declaration()})
 const events:string[]=[],e=createEngineeringBridge(),ops=createOperationsBridge(e),transport=createTransportBridge(ops),materials=createMaterialsBridge(transport),water=createWaterBridge(materials),mrf=createMrfBridge(materials,water)
 const slots={landfill:slot(o.engineering.landfill,'landfill',events),gas:slot(o.engineering.gas,'gas',events),fleet:slot(o.fleet,'fleet',events),economics:slot(o.economics,'economics',events),compost:slot(o.compost,'compost',events),routes:slot(material.transport.routes,'routes',events),physical:slot(material.physical,'physical',events),elemental:slot(material.elemental,'elemental',events),biodegradability:slot(material.biodegradability,'biodegradability',events),water:slot(w,'water',events),mrf:slot(settings,'mrf',events)}
 e.registerLandfill(slots.landfill.adapter);e.registerGas(slots.gas.adapter);ops.registerFleet(slots.fleet.adapter);ops.registerEconomics(slots.economics.adapter);ops.registerCompost(slots.compost.adapter)
 transport.registerRoutes({prepare:slots.routes.adapter.prepare,read:()=>{const r=slots.routes.adapter.read();return {input:r.input,token:r.token,statuses:{hcs:r.status,scs:r.status,transfer:r.status}}}})
 materials.registerPhysical(slots.physical.adapter);materials.registerElemental(slots.elemental.adapter);materials.registerBiodegradability(slots.biodegradability.adapter);water.register(slots.water.adapter);mrf.register(slots.mrf.adapter)
 const owner=createProjectOwner(initialDemoScenario(),projectDocumentFromDraft(initialDemoDraft()));owner.setMode('connected')
 const original=owner.read().workspace.result.scenario,next=structuredClone(original);next.projection.baseWasteRate=2.7
 const stage=(scenario=next)=>()=>{events.push('prepare-city');const proposal=owner.propose(owner.read().revision,scenario);return()=>{events.push('publish-city');owner.commit(proposal)}}
 return {owner,original,next,stage,events,slots,plan:()=>mrf.prepare(document,mrf.tokens(includeWater)),snapshot:()=>Object.fromEntries(Object.entries(slots).map(([k,v])=>[k,v.read()]))}
}
const order=['mrf','water','physical','elemental','biodegradability','routes','fleet','economics','compost','landfill','gas'] as const

test('staged V7 transaction publishes one city revision only after every included draft and supports exact undo',()=>{
 const s=setup(),before=s.snapshot(),head=s.owner.read(),p=s.plan();assert.equal(s.owner.read(),head);assert.deepEqual(s.snapshot(),before)
 p.commit(s.stage());assert.deepEqual(s.events,['prepare-city',...order.map(k=>'apply:'+k),'publish-city']);assert.equal(s.owner.read().revision,head.revision+1);assert.equal(s.owner.read().past.length,head.past.length+1);assert.equal(s.owner.read().workspace.result.scenario.projection.baseWasteRate,2.7)
 assert.throws(()=>p.commit(s.stage()),/already applied/)
 p.revert(s.stage(s.original));assert.deepEqual(s.snapshot(),before);assert.deepEqual(s.events.slice(13),['prepare-city',...order.map(k=>'restore:'+k),'publish-city']);assert.equal(s.owner.read().revision,head.revision+2);assert.throws(()=>p.revert(s.stage(s.original)),/No MRF/)
})
for(const group of order){
 test('staged V7 apply fault after writing '+group+' compensates every touched draft and retains city head',()=>{
  const s=setup(),before=s.snapshot(),head=s.owner.read(),p=s.plan();s.slots[group].fault('apply')
  assert.throws(()=>p.commit(s.stage()),new RegExp('apply '+group));assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),head);assert.equal(s.events.includes('publish-city'),false)
  const touched=order.slice(0,order.indexOf(group)+1);assert.deepEqual(s.events,['prepare-city',...touched.map(k=>'apply:'+k),...touched.slice().reverse().map(k=>'restore:'+k)]);p.commit(s.stage());assert.equal(s.owner.read().revision,head.revision+1)
 })
 test('staged V7 undo fault after restoring '+group+' preserves applied drafts and city revision',()=>{
  const s=setup(),p=s.plan();p.commit(s.stage());const before=s.snapshot(),head=s.owner.read();s.events.length=0;s.slots[group].fault('restore')
  assert.throws(()=>p.revert(s.stage(s.original)),new RegExp('restore '+group));assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),head);assert.equal(s.events.includes('publish-city'),false)
  const touched=order.slice(0,order.indexOf(group)+1);assert.deepEqual(s.events,['prepare-city',...touched.map(k=>'restore:'+k),...touched.slice().reverse().map(k=>'apply:'+k)]);p.revert(s.stage(s.original));assert.equal(s.owner.read().revision,head.revision+1);assert.equal(s.owner.read().workspace.result.scenario.projection.baseWasteRate,s.original.projection.baseWasteRate)
 })
}
test('invalid city candidate is rejected before a single laboratory setter runs',()=>{
 const s=setup(),p=s.plan(),before=s.snapshot(),head=s.owner.read(),invalid=structuredClone(s.next);invalid.projection.baseWasteRate=-1
 assert.throws(()=>p.commit(s.stage(invalid)));assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),head);assert.deepEqual(s.events,['prepare-city']);p.commit(s.stage());assert.equal(s.owner.read().revision,head.revision+1)
})
test('a superseded city publication compensates all drafts without replacing the newer city head',()=>{
 const s=setup(),p=s.plan(),before=s.snapshot();const stage=s.stage();let newer:ReturnType<typeof s.owner.read>|undefined
 assert.throws(()=>p.commit(()=>{const publish=stage();return()=>{const other=structuredClone(s.original);other.projection.baseWasteRate=3.1;newer=s.owner.commit(s.owner.propose(s.owner.read().revision,other));publish()}}),/no longer current/)
 assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),newer);assert.equal(s.owner.read().workspace.result.scenario.projection.baseWasteRate,3.1)
})
test('excluded water draft is not touched during staged V7 rollback',()=>{
 const s=setup(false),p=s.plan(),before=s.snapshot(),head=s.owner.read();s.slots.gas.fault('apply');s.slots.water.fault('apply');assert.throws(()=>p.commit(s.stage()),/apply gas/);assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),head);assert.ok(!s.events.some(e=>e.endsWith(':water')))
})
test('a fault before the first draft write still leaves all drafts and city intact',()=>{
 const s=setup(),p=s.plan(),before=s.snapshot(),head=s.owner.read();s.slots.mrf.fault('apply','before');assert.throws(()=>p.commit(s.stage()),/apply mrf/);assert.deepEqual(s.snapshot(),before);assert.equal(s.owner.read(),head)
})
test('rollback errors are reported with the original failure while remaining compensation still runs',()=>{
 const s=setup(),p=s.plan(),before=s.snapshot(),head=s.owner.read();s.slots.gas.fault('apply');s.slots.water.fault('restore','before')
 assert.throws(()=>p.commit(s.stage()),error=>error instanceof AggregateError&&error.errors.length===2&&error.cause===error.errors[0]&&error.errors[0].message==='apply gas'&&error.errors[1].message==='restore water')
 const after=s.snapshot();for(const key of order)if(key!=='water')assert.deepEqual(after[key],before[key]);assert.notDeepEqual(after.water,before.water);assert.equal(s.owner.read(),head);assert.throws(()=>p.commit(s.stage()),/invalidated/)
})
test('same plan cannot reenter during its own staged city preparation',()=>{
 const events:string[]=[],p=labTransaction('Engineering',()=>{},'before','after',[{nextToken:'after',apply:()=>events.push('apply'),restore:()=>events.push('restore')}]);assert.throws(()=>p.commit(()=>p.commit(()=>{})),/already applied/);assert.deepEqual(events,[]);p.commit(()=>()=>events.push('publish'));assert.deepEqual(events,['apply','publish'])
})

test('guard snapshots cannot be changed through exposed token objects and stale staging is rejected before setters',()=>{
 let live={value:'old'};const before={value:'old'},after={value:'new'},events:string[]=[]
 const p=labTransaction('Engineering',token=>{if(token.value!==live.value)throw Error('stale')},before,after,[{nextToken:'new',apply:()=>{events.push('apply');live={value:'new'}},restore:()=>{events.push('restore');live={value:'old'}}}]);before.value='tampered';p.nextTokens.value='tampered'
 assert.throws(()=>p.commit(()=>{live={value:'changed'};return()=>events.push('publish')}),/stale/);assert.deepEqual(events,[])
 live={value:'old'};p.commit(()=>()=>events.push('publish'));p.revert(()=>()=>events.push('undo'));assert.deepEqual(events,['apply','publish','restore','undo'])
})
