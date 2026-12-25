/** Independent vectors for the explicit calendar, approval and legacy daily network. */
import assert from 'node:assert/strict'
import {writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {draft,edge,rejectEdge,evaluate,toDaily} from './link_plan.mjs'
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
console.log(JSON.stringify({archive,paired,negative:Object.keys(cases),network:daily,ledger,cycle:circ.cycle}))
