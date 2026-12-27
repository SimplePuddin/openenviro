import {engineeringCases} from './engineering_contract.mjs'
import {separationCases} from './separation_contract.mjs'
import {cases as mapCases} from './map_contract.mjs'
import {draftJournal,readDraft,redirect} from './link_session.mjs'
/** Independent vectors for the explicit calendar, approval and legacy daily network. */
import assert from 'node:assert/strict'
import {writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {draft,edge,rejectEdge,evaluate,toDaily,addReceiver,removeReceiver} from './link_plan.mjs'
import {validateFacilityNetwork} from '../../../packages/core/src/facilityNetwork.ts'
import {wteProjectVectors} from '../../projects/wte_project_vectors.mjs'
import {encodeWteArchive,inspectWteConnectedArchive} from '../../../packages/core/src/wteArchive.ts'
const ctx={basis:'b'.repeat(64),year:2031,days:365,generated:36500,revision:12}
const doc=draft(2031,ctx.basis,true)
doc.edges=[edge('A'),edge('B')]
const status=evaluate(doc,ctx)
assert.equal(status.parts[0].tonnes,300)
assert.deepEqual([status.assigned,status.excess,status.reason,status.costs],[550,50,'over',null])
assert.throws(()=>toDaily(doc,status))
doc.outputs[1].offer='200'
const ok=evaluate(doc,ctx)
assert.deepEqual([ok.reason,ok.assigned,ok.other,ok.excess,ok.costs.selection,ok.costs.alternative],['',500,50,0,22000,33000])
const daily=toDaily(doc,ok),old=JSON.stringify(daily)
const ledger=validateFacilityNetwork(daily)
assert.equal(JSON.stringify(daily),old)
assert.throws(()=>validateFacilityNetwork({...daily,links:doc}))
assert.ok(Math.abs(ledger.terminalKgPerDay*300/1000-550)<1e-9)
const cases={
  version:p=>p.schema='oe-shared-receiver/2', forged:p=>p.converged=true, revision:p=>p.revision=200,
  process:p=>p.outputs[0].process='incineration', calendar:p=>p.days='', fractional:p=>p.days='1.1',
  overCalendar:p=>p.days='366',zeroDays:p=>p.days='0',unit:p=>p.outputs[0].unit='t',
  missing:p=>p.capacity='',negative:p=>p.capacity='-1', exponent:p=>p.capacity='1e3',
  duplicate:p=>p.edges.push(edge('A')),port:p=>p.edges[0].output='in',unknown:p=>p.edges[0].to='C',
  extra:p=>p.edges[0].tonnes=3,precision:p=>p.outputs[0].offer='300.0000001',
  missingSource:p=>p.source=' ', wrongNode:p=>p.outputs[0].id='B',duplicateName:p=>p.outputs[0].name='R-01',
  excess:p=>p.outputs[1].offer='250.000001',mode:p=>p.origin='MEASURED',returnOnly:p=>p.edges=[rejectEdge()],
  noMass:p=>p.outputs[0].offer='0', wrongYear:p=>p.year='2031', target:p=>p.receiver.input='wrong',
  extraResult:p=>p.costs={selection:0},invalidPrice:p=>p.rate='2,5.0'
}
for(const [id,mutate] of Object.entries(cases)){
 const p=structuredClone(doc);mutate(p)
 assert.throws(()=>{const r=evaluate(p,ctx);toDaily(p,r)},'Rejected '+id)
}
const circ=evaluate({...doc,edges:[...doc.edges,rejectEdge()]},ctx)
assert.deepEqual(circ.cycle,{revision:12,edges:['A-R','R-A'],convergence:'UNSUPPORTED'})
assert.equal(circ.reason,'cycle');assert.equal(circ.costs,null)
assert.equal(evaluate(doc,{...ctx,generated:549}).reason,'supply')
assert.equal(evaluate(doc,{...ctx,basis:'a'.repeat(64)}).reason,'stale')
assert.equal(evaluate({...doc,capacity:'499,999999'},ctx).excess,0.000001)
assert.equal(evaluate({...doc,capacity:'0'},ctx).excess,500)
const paired=[]
for(const days of ['1','7','250','300','365','366']){
 const p=structuredClone(doc);p.days=days;p.outputs[0].offer=days;p.capacity=String(+days+200)
 const r=evaluate(p,{...ctx,days:366}),v1=toDaily(p,r)
 paired.push({days,network:v1,ledger:validateFacilityNetwork(v1)})
}
const examples=['projects/synthetic-medium','engineering/connected-teaching','operations/operations-teaching','transport/transport-teaching','material/material-teaching','water/water-teaching','mrf/mrf-teaching','ad/v8-manual']
const v9=wteProjectVectors().find(v=>v.status==='READY')
const bytes=await encodeWteArchive(v9.document)
assert.deepEqual(bytes,await encodeWteArchive(v9.document))
const archive=[]
for(const [i,x] of [...examples,'WTE'].entries()){
 const data=i===8?bytes:readFileSync('data/'+x+'.openenviro')
 const first=await inspectWteConnectedArchive(data)
 const kind=first.kind
 const bad=Uint8Array.from(data);bad[Math.floor(bad.length/2)]^=1
 await assert.rejects(()=>inspectWteConnectedArchive(bad))
 const sha256=createHash('sha256').update(data).digest('hex')
 writeFileSync(join(process.argv[2],'v'+(i+1)+'.openenviro'),data,{flag:'wx'})
 archive.push({version:i+1,kind,sha256})
}
const two=addReceiver(doc)
Object.assign(two.secondary,{name:'S-01',capacity:'50',rate:'44',offers:{A:'',B:'50'}})
two.edges.push(edge('B','S'))
assert.deepEqual(removeReceiver(two),doc)
assert.deepEqual(toDaily(doc,evaluate(doc,ctx)),daily)
const badSplits={
  excessGram:p=>p.secondary.offers.B='50,000001',duplicateS:p=>p.edges.push(edge('B','S')),
  leftOver:p=>p.schema=doc.schema,missingS:p=>delete p.secondary,
  falseId:p=>p.secondary.id='R',falsePort:p=>p.secondary.input='out',extraOffer:p=>p.secondary.offers.C='0',
  missingOffer:p=>p.secondary.offers.B='',negativeOffer:p=>p.secondary.offers.B='-40',
  zeroOffer:p=>p.secondary.offers.B='0',wrongUnit:p=>p.secondary.unit='kg/d',
  fakeResult:p=>p.secondary.approved=true,alias:p=>p.secondary.name='r-01',negativeRate:p=>p.secondary.rate='-1',
  nullRate:p=>p.secondary.rate=null,precisionS:p=>p.secondary.capacity='50.0000001',
  zeroLimit:p=>p.secondary.capacity='0',sourceOverlap:p=>{p.edges.push(edge('A','S'));p.secondary.offers.A='1'},
  noLinkS:p=>p.edges.pop(),wrongS:p=>p.edges.at(-1).id='B-R',notS:p=>p.edges.push(edge('A','T'))
}
for(const [key,mutate] of Object.entries(badSplits)){
  const p=structuredClone(two);mutate(p)
  assert.throws(()=>toDaily(p,evaluate(p,ctx)),key)
}
assert.throws(()=>evaluate({...doc,edges:[edge('B','S')]},ctx))
const problem=evaluate({...two,secondary:{...two.secondary,capacity:'49.999999'}},ctx)
assert.deepEqual([problem.secondary.excess,problem.reason,problem.costs],[0.000001,'overS',null])
for(const [input,context,reason] of [[two,{...ctx,year:2040},'stale'],[two,{...ctx,days:299},'days'],
   [{...two,edges:[...two.edges,rejectEdge()]},ctx,'cycle'],[two,{...ctx,generated:549},'supply']]){
  const r=evaluate(input,context);assert.equal(r.reason,reason);assert.equal(r.costs,null)
}
const splitCases=[]
function project(name,plan){
  const r=evaluate(plan,{...ctx,days:366})
  assert.equal(r.reason,'',name)
  const network=toDaily(plan,r),ledger=validateFacilityNetwork(network)
  splitCases.push({name,plan:structuredClone(plan),result:r,network,ledger})
}
project('equal',two)
for(const days of ['1','7','250','300','365','366']){
  const p=structuredClone(two);p.days=days;p.outputs[0].offer=String(+days-0.5)
  p.capacity='600';p.secondary.offers={A:'0,5',B:'49.5'};p.edges.push(edge('A','S'))
  project('split-'+days,p)
}
const onlyS=structuredClone(two)
onlyS.edges=[edge('A','S'),edge('B','S')]
onlyS.secondary.capacity='550';onlyS.secondary.offers={A:'300',B:'250'}
project('only-S',onlyS)
const cent=structuredClone(two)
cent.rate='0';cent.alternative='0';cent.secondary.rate='0.01';cent.secondary.offers.B='0.5'
project('half-cent',cent)
const tiny=structuredClone(cent)
tiny.secondary.offers.B='0.000001';tiny.secondary.rate='44.15'
project('one-gram',tiny)
const splits={refusals:Object.keys(badSplits),cases:splitCases}

// A tab buffer can restore partial input only within the same revision and basis.
const rawDraft=JSON.stringify(two)
assert.deepEqual(readDraft(rawDraft,ctx),two)
for(const tampered of [
  {...two,year:2030},{...two,basis:'c'.repeat(64)},{...two,approved:true},{...two,ticket:'foreign'},
  {...two,edges:[edge('A'),edge('A')]},{...two,edges:[{...edge('A'),input:'other'}]},
  {...two,edges:[...two.edges,{...edge('B','S'),output:'reject'}]},{...two,source:'a'.repeat(257)},
  {...two,secondary:{...two.secondary,offers:{A:0,B:'50'}}}
])assert.equal(readDraft(JSON.stringify(tampered),ctx),undefined)
assert.equal(readDraft('{',ctx),undefined)
const cache=new Map()
const buffer=()=>draftJournal(()=>({getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)}))
const journal=buffer(),name='test/12'
const edited=journal.open(name,ctx,two)
edited.secondary.capacity='49,'
journal.edit(edited,'limit')
edited.secondary.capacity='49,999999'
journal.edit(edited,'limit')
assert.deepEqual(buffer().open(name,ctx,doc),edited)
assert.deepEqual(buffer().open('other/12',ctx,doc),doc)
assert.deepEqual(buffer().open('test/13',ctx,doc),doc)
assert.deepEqual(journal.move(true).plan,two)
assert.equal(journal.available(true),false)
assert.deepEqual(journal.move(false).plan,edited)
journal.move(true);journal.edit({...two,days:'251'})
assert.equal(journal.available(false),false)
for(let i=0;i<50;i++)journal.edit({...two,days:String(100+i)})
for(let i=0;i<32;i++)assert.ok(journal.move(true))
assert.equal(journal.available(true),false)
journal.clear()
assert.deepEqual(buffer().open(name,ctx,doc),doc)
const offline=draftJournal(()=>{throw Error('Storage denied')})
offline.open(name,ctx,two)
assert.equal(offline.edit(edited),false)
assert.deepEqual(offline.open(name,ctx,doc),edited)
const reroute=structuredClone(two)
reroute.edges=reroute.edges.filter(e=>e.to!=='S')
assert.equal(redirect(reroute,'B','S'),undefined)
const moved=redirect(reroute,'A','S')
assert.equal(moved.secondary.offers.A,'300')
assert.equal(reroute.secondary.offers.A,'')
assert.equal(redirect(two,'B','R'),undefined)
assert.equal(evaluate(moved,ctx).costs,null)
assert.equal(redirect(moved,'A','R').outputs[0].offer,'300')


console.log(JSON.stringify({engineering:engineeringCases(),separation:separationCases(),map:mapCases(),splits,archive,paired,negative:Object.keys(cases),network:daily,ledger,cycle:circ.cycle}))
