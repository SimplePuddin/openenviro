import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {captured,create,edit} from '../unified/session.mjs'
import {pack,unpack,seed} from '../unified/profile.ts'
import {advise} from './intent.mjs'
import {provider} from './providers.mjs'
const {document}=await captured(readFileSync('data/projects/synthetic-medium.openenviro'))
const facts=JSON.parse(readFileSync('tools/unified/example.json'))
const text='Compare recycling 45% compost 60%'

test('offline full assumptions and proposal digest match the owner across a currency revision',async()=>{
 const s=await create(document,{facts})
 await s.approve(await s.preview(1,edit({},{tariff:{...facts.tariff,currency:'USD',source:'Independent teaching declaration'}})))
 const before=s.read(),result=await advise({text,run:before})
 assert.equal(result.status,'PREVIEW_ONLY');assert.equal(result.base,before.digest);assert.equal(result.choices.length,3)
 for(const c of result.choices){
  const p=await s.preview(before.document.revision,c.change)
  assert.equal(c.b,p.run.digest);assert.deepEqual(c.annualElectricityCost,p.run.outputs.cost.value)
  assert.equal(c.annualElectricityCost.unit,'USD');s.cancel()
 }
 assert.equal(s.read(),before)
})
test('stale assistant choice and caller forged context have no write authority',async()=>{
 const s=await create(document,{facts}),before=s.read()
 let calls=0
 const bad=await advise({text,run:structuredClone(before),model:{plan(){calls++;return {intent:'compare'}}}})
 assert.equal(bad.code,'denied');assert.equal(calls,0)
 const result=await advise({text,run:before})
 const pending=await s.preview(result.revision,result.choices[0].change)
 await s.approve(await s.preview(result.revision,edit({baseWasteRate:'1.2'})))
 await assert.rejects(s.approve(pending));await assert.rejects(s.preview(result.revision,result.choices[0].change))
 assert.equal(s.read().document.parameters.baseWasteRate.value,1.2)
})
test('profile export captures one validated immutable snapshot before asynchronous replay',async()=>{
 const p=seed({doc:document,facts:structuredClone(facts)})
 const pending=pack(p)
 p.point.facts.tariff.value=9.99
 const saved=await pending
 assert.equal((await unpack(saved)).profile.point.facts.tariff.value,.12)
 assert.equal(p.point.facts.tariff.value,9.99)
})
test('provider refusal precedes any transport and offline missing values stay unknown',async()=>{
 let calls=0
 const p=provider({kind:'ollama',model:'fixture',consent:()=>false,transport:async()=>{calls++;throw Error('unexpected')}})
 const denied=await advise({text:'100000 people, 1.2 kg/person/day',model:p})
 assert.equal(denied.status,'QUESTION');assert.equal(calls,0)
 const s=await create(document,{facts:{}}),r=await advise({text:'replay current project',run:s.read(),level:'expert'})
 assert.equal(r.status,'READY');assert.equal(r.outputs.cost.value,null);assert.ok(r.outputs.cost.missing.includes('tariff'))
})
