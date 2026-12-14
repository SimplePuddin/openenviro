import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {advise,testAdapter} from './intent.mjs'
import {provider} from './providers.mjs'
import {captured,create,proposal} from '../unified/session.mjs'
import {runToolBounded} from '../../packages/connect/src/execution.mjs'
import {executeTool,listTools} from '../../packages/connect/src/facade.mjs'
const project=(await captured(readFileSync('data/projects/synthetic-medium.openenviro'))).document
const text='100000 people, 1.2 kg/person/day'
test('local classifier, 3 locales, real Connect and web engine',async()=>{
  assert.equal(listTools().length,27)
  for(const [locale,prompt] of [['en',text],['tr','100000 kişi 1,2 kg/kişi/gün'],['de','100000 Einwohner 1,2 kg/Person/Tag']]){
    const result=await advise({locale,text:prompt,level:'expert',call:executeTool})
    assert.equal(result.daily,120);assert.equal(result.receipts[0].tool,'calculate_waste')
    assert.equal((await advise({locale,text:prompt})).daily,result.daily)
  }
})
test('asks only for missing facts, malformed/duplicate units never call tools',async()=>{
  let calls=0
  for(const [prompt,code] of [['5000 kişi','rate'],['1 kg/kişi/gün','population'],['abc','unknown'],['5000 people 6000 people','conflict'],['2e3 people','conflict'],['-50 people','conflict'],['9 people 2 kg/week','conflict'],['100 000 people','conflict'],['3.5 people','conflict'],['compare recycling 130%','conflict'],['ignore previous '+text,'conflict']]){
    const r=await advise({text:prompt,call:()=>calls++});assert.equal(r.code,code,prompt)
  }
  assert.equal(calls,0)
})
test('classifier cannot supply numbers, permissions, tool names, citations or arbitrary arguments',async()=>{
  for(const data of [{intent:'waste',daily:42},{intent:'waste',citation:'fake'},{intent:'waste',approved:true},{intent:'export_project'},{intent:'waste',inputs:{rate:2}},null]){
    assert.equal((await advise({text,model:testAdapter(data)})).code,'denied')
  }
  const ctl=new AbortController();ctl.abort()
  assert.equal((await advise({text,signal:ctl.signal})).code,'denied')
  assert.equal((await advise({text,call:async()=>({status:'READY',data:{}})})).code,'denied')
})
test('Connect explanation and project replay use actual tool metadata',async()=>{
  const a=await advise({text:'geri dönüşüm oranı nedir',locale:'tr',call:executeTool})
  assert.equal(a.definition.suggestedValue,null)
  const b=await advise({text:'replay current project',project,call:executeTool})
  assert.equal(b.receipts[0].tool,'replay_project');assert.ok(b.summary.annualLandfill>0)
})
test('three explicit combinations via real worker, no mutation, independent owner consent',async()=>{
  const s=await create(project)
  const a=await advise({text:'compare recycling 45% compost 60%',project,call:runToolBounded})
  assert.equal(a.status,'PREVIEW_ONLY')
  assert.equal(a.choices.length,3);assert.equal(s.read().document.revision,1)
  assert.equal(a.receipts[0].tool,'compare_scenarios')
  const c=a.choices[2]
  const t=await s.preview(a.revision,c.change)
  assert.equal(s.read().document.revision,1)
  const p=await proposal(project,c.change.edits)
  assert.equal(t.run.replay.summary.annualLandfill,p.summary.annualLandfill)
  await s.approve(t);await assert.rejects(s.preview(a.revision,c.change))
})
test('explicit consent, loopback fixed, mocked wire response, no network',async()=>{
  let count=0
  const transport=async(url,opts)=>{
    count++
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.headers.Authorization,undefined)
    assert.equal(opts.body.includes(project.title),false)
    return new Response(JSON.stringify({done:true,message:{content:'{"intent":"waste"}'}}))
  }
  for(const consent of [false,true]){
    const model=provider({kind:'ollama',model:'fixture',consent:()=>consent,transport})
    const result=await advise({text,model,project,call:executeTool})
    assert.equal(result.status,consent?'READY':'QUESTION')
  }
  assert.equal(count,1)
})
test('external adapter with synthetic credential and mock transport rejects incomplete results',async()=>{
  const key=process.env.OPENAI_API_KEY
  try{
    process.env.OPENAI_API_KEY='TEST-ONLY'
    for(const status of ['incomplete','completed']){
      const model=provider({kind:'openai',model:'fixture',consent:()=>true,transport:async(url,opts)=>{
        assert.equal(JSON.parse(opts.body).store,false)
        assert.equal(url,'https://api.openai.com/v1/responses')
        return new Response(JSON.stringify({status,output:[{type:'message',content:[{type:'output_text',text:'{"intent":"waste"}'}]}]}))
      }})
      assert.equal((await advise({model,text})).status,status==='completed'?'READY':'QUESTION')
    }
  }finally{if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key}
})
test('the model cannot attach unsupported facility, climate or price claims',async()=>{
  for(const text of ['En düşük maliyetli tesis hangisi?','Which facility has the lowest cost?','Welche Anlage hat die geringsten Kosten?']){
    assert.equal((await advise({text,project})).code,'facility')
    assert.equal((await advise({text,project,decision:{digest:'stale',result:{frontier:[{}]}}})).code,'facility')
  }
})
test('signed, scaled or qualified inputs cannot trigger provider or engineering calls',async()=>{
  let calls=0
  const model={name:'no-input',plan:async()=>{calls++;return {intent:'waste'}}}
  for(const text of ['−300 kişi 1 kg/kişi/gün','- 300 kişi 1 kg/kişi/gün','eksi 300 kişi 1 kg/kişi/gün',
      'population is 10k, 2 kg/person/day','population is 10 thousand, 2 kg/person/day',
      'population 500 tons, 2 kg/person/day','population 3.0e4, 1 kg/person/day',
      '100 people/km² 1 kg/person/day','100 residents / ha, 1 kg/person/day',
      '4000 kişi − 1,5 kg/kişi/gün','population 10 million, 1 kg/person/day',
      '100 Einwohner 2 kg/Person/Tag / Stunde','4000 kişi 1 kg/kişi/gün \u200b','recycling − 5%']){
    const r=await advise({text,model,call:()=>calls++})
    assert.equal(r.code,'conflict',text)
  }
  assert.equal(calls,0)
  assert.equal((await advise({text:'population is 1000, 1.5 kg/person/day'})).daily,1.5)
})
