import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {captured,create,edit,proposal,recover,returnToOwner} from './session.mjs'
import {compute,compile,graph,registry,compare,split} from './engine.ts'
import {createProjectOwner} from '../../packages/core/src/projectOwner.ts'
import {inspectCityProposal} from '../../packages/core/src/cityProposal.ts'
import {serializeProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {encodeProjectArchive} from '../../packages/core/src/projectArchive.ts'

const buf=readFileSync('data/projects/synthetic-medium.openenviro')
const source=await captured(buf),doc=source.document,facts=JSON.parse(readFileSync(new URL('example.json',import.meta.url)))
async function commit(s,action){return s.approve(await s.preview(s.read().document.revision,action))}
test('topology rejects cycles, duplicate IDs, unknown readers and missing dependencies',()=>{
 const names=[...Object.keys(registry.city),...Object.keys(registry.parameters)]
 for(const p of [{dependsOn:['bad']},{dependsOn:['cost']},{reads:['unknown']},{id:graph[1].id}]){
   const g=structuredClone(graph);Object.assign(g[0],p);assert.throws(()=>compile(g,names))
 }
})
test('schedule, conservation, consumption, gas and airspace over one project',async()=>{
 const r=await compute(doc,facts),o=r.outputs
 const q=250000*(1.01**20)*.95/1000*365,accepted=q*.65*(.45+.55*.12)
 assert.ok(Math.abs(r.replay.summary.annualLandfill-accepted)<1e-7)
 assert.ok(Math.abs(o.destinations.value.reduce((s,x)=>s+x.quantity,0)-q)<1e-7)
 assert.ok(Math.abs(o.cost.value.quantity-accepted*4*.12)<1e-7)
 assert.ok(Math.abs(o.water.value.quantity-accepted*.15)<1e-7)
 assert.ok(Math.abs(o.airspace.value.targetAirspace-r.replay.summary.lifetimeLandfill/.8*1.1)<1e-7)
 assert.equal(o.gas.value.endYear,2051)
 assert.throws(()=>split(o.water.value,[{to:'x',quantity:accepted},{to:'y',quantity:accepted}]))
 await assert.rejects(compute(doc,{},structuredClone(r)),/foreign/)
 assert.throws(()=>{r.replay.summary.population=1})
})
test('selective replay, invalidation on removal and empty measurements',async()=>{
 const s=await create(doc,{facts})
 const tariff=await commit(s,edit({},{tariff:{...facts.tariff,value:.2}}))
 assert.deepEqual(tariff.executed,['cost'])
 const year=await commit(s,edit({designYear:'2041'}))
 for(const id of ['annual-waste-v1','gas','airspace'])assert.ok(year.reused.includes(id))
 const empty=await commit(s,edit({},{electricity:null}))
 assert.equal(empty.outputs.cost.value,null);assert.deepEqual(empty.outputs.cost.missing,['electricity'])
 const zero=await commit(s,edit({baseWasteRate:'0'}))
 assert.equal(zero.outputs.water.value.quantity,0)
 await assert.rejects(s.preview(5,edit({},{tariff:{...facts.tariff,unit:'USD'}})))
 await assert.rejects(s.preview(5,edit({baseWasteRate:'1e-500'})))
 assert.equal(s.read(),zero)
})
test('revision, superseded proposal, single use and history',async()=>{
 const s=await create(doc)
 const p=await s.preview(1,edit({baseWasteRate:'2'}))
 await assert.rejects(s.approve({...p}))
 const x=await s.preview(1,edit({baseWasteRate:'1'}))
 await assert.rejects(s.approve(p));await s.approve(x);await assert.rejects(s.approve(x))
 await assert.rejects(s.preview(1,edit({baseWasteRate:'1.5'})))
 assert.equal((await commit(s,{kind:'undo'})).document.parameters.baseWasteRate.value,.95)
 assert.equal((await commit(s,{kind:'redo'})).document.revision,4)
 const a=s.preview(4,edit({baseWasteRate:'1.2'}));s.cancel();await assert.rejects(a)
 const v=await s.fork('alternative')
 await commit(v,edit({recyclingFraction:'.6'}))
 assert.ok(compare(s.read(),v.read()).deltaAnnualLandfill<0)
 await commit(v,edit({designYear:'2049'}));assert.throws(()=>compare(s.read(),v.read()))
})
test('failure atomicity, race, cold recovery and tampering',async()=>{
 let bytes=null,broken=false
 const store={async cas(expected,next){if(broken||bytes!==expected)throw Error('refused');bytes=next}}
 const a=await create(doc,{facts,store}),b=await recover(bytes,store)
 broken=true;await assert.rejects(commit(a,edit({basePopulation:'123'})))
 assert.equal(a.exportLog(),bytes);broken=false
 await commit(a,edit({basePopulation:'123'}))
 await assert.rejects(commit(b,edit({basePopulation:'124'})))
 assert.equal(b.read().document.revision,1)
 const r=await recover(bytes);assert.equal(a.tip(),r.tip())
 assert.equal(r.read().digest,a.read().digest);assert.equal(r.canUndo(),true)
 for(const bad of [bytes.slice(0,-2),bytes.replace('123','124'),bytes.replace('oe-journal/1','oe-journal/9'),bytes.replace('"tip":','"tip":1,"tip":')])await assert.rejects(recover(bad))
})
test('40 deterministic edits equal cold runs, including journal replay',async()=>{
 const s=await create(doc,{facts})
 for(let i=0;i<40;i++){
   const r=await commit(s,edit(i%2?{recyclingFraction:String(i/50)}:{basePopulation:String(10000+i)}))
   assert.equal((await compute(r.document,r.facts)).digest,r.digest)
 }
 assert.equal((await recover(s.exportLog())).tip(),s.tip())
})
test('real city owner, digest, proposal and stale or corrupted inputs',async()=>{
 const s=await create(doc),city=createProjectOwner(s.read().replay.scenario,doc)
 const v=await commit(s,edit({baseWasteRate:'1.1'}))
 const p=await returnToOwner(source,v.document)
 const preview=await inspectCityProposal(p.bytes,city.read().document)
 assert.equal(city.read().revision,1)
 city.commit(city.propose(1,preview.replay.scenario,{document:preview.document}))
 assert.equal(city.read().revision,2)
 await assert.rejects(inspectCityProposal(p.bytes,city.read().document))
 assert.equal(city.navigate('undo',2).document.parameters.baseWasteRate.value,.95)
 const b=Buffer.from(buf);b[100]^=1;await assert.rejects(captured(b))
 await assert.rejects(proposal(doc,{baseWasteRate:'0.95'}))
 assert.equal((await captured(await encodeProjectArchive(doc))).base,source.base)
 const tamper=JSON.parse(s.exportLog());tamper.events[0].result='bad'
 await assert.rejects(recover(serializeProjectJson(tamper)))
})
test('two-phase edit cannot leak partial invalid input',async()=>{
 const s=await create(doc)
 for(const e of [{designYear:'2051',basePopulation:'8'},{no:'1'},{basePopulation:'NaN'}]){
   await assert.rejects(s.preview(1,edit(e)));assert.equal(s.read().document.revision,1)
 }
})
