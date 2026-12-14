import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {captured,create,edit} from '../unified/session.mjs'
import {advise,testAdapter} from './intent.mjs'
import {executeTool} from '../../packages/connect/src/facade.mjs'
const {document}=await captured(readFileSync('data/projects/synthetic-medium.openenviro'))
const facts=JSON.parse(readFileSync('tools/unified/example.json'))
const text='Compare recycling 45% compost 60%'
test('M3 / warm and cold exact full context including all eight factors, origin and currency',async()=>{
 const s=await create(document,{facts})
 for(const currency of ['EUR','USD']){
  if(currency==='USD')await s.approve(await s.preview(1,edit({},{tariff:{...facts.tariff,currency,source:'second declaration'}})))
  const run=s.read()
  for(const data of [{run},{project:run.document,facts:run.facts}]){
   const r=await advise({text,...data,call:executeTool})
   assert.equal(r.base,run.digest);assert.equal(r.choices.length,3)
   for(const c of r.choices){
    const pending=await s.preview(r.revision,c.change)
    assert.equal(c.b,pending.run.digest)
    assert.equal(c.annualElectricityCost.unit,currency)
    assert.deepEqual(c.annualElectricityCost,pending.run.outputs.cost.value)
    s.cancel()
   }
  }
 }
})
test('mismatched or caller-forged context rejected before inference',async()=>{
 const s=await create(document,{facts}),run=s.read()
 let n=0
 for(const data of [{run,facts:{}},{run:structuredClone(run)},{run,project:{...document,revision:99}}]){
  const r=await advise({text,...data,model:{plan:()=>n++}})
  assert.equal(r.code,'denied')
 }
 assert.equal(n,0)
})
test('Turkish grouped population, follow-up, conflicting unit and wrong locale',async()=>{
 const q='250.000 nüfuslu bir şehir için en ekonomik ve çevreye duyarlı atık yönetim sistemini tasarlamak istiyorum.'
 const request=text=>advise({text,locale:'tr',call:executeTool})
 assert.equal((await request(q)).code,'rate')
 const r=await request(q+' 1,2 kg/kişi/gün')
 assert.equal(r.daily,300);assert.equal(r.receipts[0].tool,'calculate_waste')
 assert.equal((await request(q.replace('250.000','250,000'))).code,'conflict')
 assert.equal((await request(q+' 200 kişi')).code,'conflict')
})
test('solver accepts only current run and a model cannot claim a result',async()=>{
 const run=(await create(document,{facts})).read()
 let n=0
 const f=async(base)=>{assert.equal(base,run);n++;return {digest:'other'}}
 assert.equal((await advise({text:'which facility has the lowest cost',solve:f,run})).code,'facility')
 assert.equal((await advise({text,model:testAdapter({intent:'facility',value:12}),solve:f,run})).code,'denied')
 assert.equal(n,1)
})
