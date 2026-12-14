import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {claims,example,inspectNetwork,verifyBalances} from './ownership.mjs'
import {previewIntake} from '../facility/terminal_intake.mjs'
import {previewOwnedDisposal} from '../facility/owned_disposal.mjs'
import {previewOwnedResidue} from '../facility/owned_residue.mjs'

test('non-copyable ownership, atomic split, daily wet basis and duplicate consumption',()=>{
 const {root,allocate,edges}=claims('measured',2027,100)
 const parts=[{to:'A',quantity:60},{to:'B',quantity:40}]
 for(const wrong of [structuredClone(root),{...root,basis:'dry'},{...root,period:'year'},claims('measured',2027,100).root])
  assert.throws(()=>allocate(wrong,parts))
 assert.throws(()=>allocate(root,[parts[0]]));assert.equal(edges().length,0)
 const [a]=allocate(root,parts)
 assert.throws(()=>allocate(root,parts));assert.throws(()=>allocate(a,parts))
 allocate(a,[{to:'ash',quantity:1},{to:'elsewhere',quantity:59}])
 assert.equal(edges().length,4)
})
test('V5 material and V6 water, exclusive city counterfactuals, exactly one routed scenario',async()=>{
 const result=await inspectNetwork(example())
 assert.equal(result.baseline.gas.reduce((a,x)=>a+x.acceptedTonnes,0),32120)
 assert.equal(result.routing.edges.reduce((a,x)=>a+x.quantity,0),100)
 assert.equal(result.routing.source.dryMass,68)
 assert.equal(result.routing.source.waterMass,32)
 assert.ok(Math.abs(result.routing.landfill.wetTonnesPerDay-(34.5+.2475+.201))<1e-9)
 assert.ok(Math.abs(result.routing.annualStorage.annualStoredTonnes-34.9485*365)<1e-8)
 assert.equal(result.water.periods[0].collectedM3,40)
 assert.notEqual(result.water.periods[0].year,result.basis.designYear)
 assert.deepEqual(result.exclusiveThermalVariants.map(x=>x.operation),['pyrolysis','gasification'])
 assert.ok(result.exclusiveThermalVariants.every(x=>x.unresolvedKgPerDay>0&&x.baselineMinusDeclaredDisposalKgPerDay===null))
 assert.equal((await inspectNetwork({...example(),expectedDigest:result.cityDigest})).viewDigest,result.viewDigest)
})
test('missing, stale, changed source files or water belonging to another project cannot imply a result',async()=>{
 const x=example()
 await assert.rejects(inspectNetwork({...x,expectedDigest:'older'}),/stale/)
 assert.equal((await inspectNetwork({...x,water:null})).water.status,'MISSING')
 const water=readFileSync(new URL('../../data/water/water-teaching.openenviro',import.meta.url))
 await assert.rejects(inspectNetwork({...x,water}),/mismatch/)
 x.files[1]=Buffer.concat([x.files[1],Buffer.from(' ')])
 await assert.rejects(inspectNetwork(x))
})
test('forged balances and duplicate input fail independently of the archived results',async()=>{
 const {files}=example()
 const data=await Promise.all([previewIntake(...files.slice(0,4)),previewOwnedDisposal(...files.slice(0,7)),previewOwnedResidue(...files)])
 verifyBalances(...data)
 for(const corrupt of [
  i=>i.allocations.push(i.allocations[0]),
  i=>i.destinations[0].daily.dryMass++,
  i=>i.destinations[1].components[0].elementMasses.N++,
  (i,d)=>d.thermal.result.energy.grossElectricKwhPerDay++,
  (i,d,r)=>r.annual.representedDays++,
  (i,d,r)=>r.other[0].elementsTonnesPerDay.C++,
  (i,d,r)=>r.rows[0].stored.wetTonnesPerDay++,
 ]){
  const copy=structuredClone(data)
  corrupt(...copy)
  assert.throws(()=>verifyBalances(...copy))
 }
})
