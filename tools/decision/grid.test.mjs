import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {defaults,solveGrid,bindCity,assessGrid} from './grid.mjs'

const fixture=()=>JSON.parse(readFileSync(new URL('case.json',import.meta.url)))
const close=(x,y)=>assert.ok(Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y)),x+' != '+y)
test('independent Python enumerator compares counts, every Pareto vector and assignment over 32 cases',async()=>{
 const cases=Array.from({length:32},(_,i)=>{
  const d=fixture()
  if(i){
   d.days=300+i;d.loads[0].lots=1+i%8
   d.years=1+i%12;d.realDiscount=i/120;d.gridPrice=i*.04
   d.capexLimit=2000+i*900;d.gridKgCO2e=i/25
   d.options[i%4].capacity=i%7+1
   if(i%3===0)d.loads[0].km.recover=null
  }
  return d
 })
 const py=spawnSync(process.env.OE_PYTHON||'python',['-B','-c',
  'import json,sys;from network import network;print(json.dumps([network(d) for d in json.load(sys.stdin)]))'],
  {cwd:fileURLToPath(new URL('.',import.meta.url)),input:JSON.stringify(cases),encoding:'utf8',maxBuffer:1e7})
 assert.equal(py.status,0,py.stderr)
 const expected=JSON.parse(py.stdout)
 for(const [i,d] of cases.entries()){
  const a=await solveGrid(d),b=expected[i]
  assert.equal(a.status,b.status);assert.equal(a.feasible,b.feasible);assert.equal(a.frontier.length,b.frontier.length)
  if(i===0)assert.deepEqual([a.enumerated,a.feasible,a.frontier.length],[35,21,14])
  for(const row of a.frontier){
   const old=b.frontier.find(p=>p.lots[0].join()===row.lots[0].join())
   assert.ok(old)
   for(const key of ['npCost','annualKgCO2e','annualOpex','annualNetKWh','capex'])close(row[key],old[key])
   for(const key in old.annualInventory)close(row.annualInventory[key],old.annualInventory[key])
   close(row.lcc,-row.npv)
  }
 }
})
test('cashflow revenue is discounted separately and no avoided emissions are invented',async()=>{
 const d=fixture(),l={...defaults(),exportPrice:2,productPrice:1}
 const a=await solveGrid(d,l)
 assert.ok(a.frontier.some(p=>p.annualSales>0))
 for(const p of a.frontier){
  close(p.npv,p.annualSales*(1/1.1+1/1.21)-p.lcc)
  close(p.annualKgCO2e,assessGrid(d,defaults(),p.lots[0]).annualKgCO2e)
 }
})
test('limits constrain the frontier and all discarded plans are explained',async()=>{
 for(const patch of [{netMinimum:1e12},{co2Limit:0},{availableProduct:.1,productTarget:.2},{waterLimit:0,productTarget:.5}]){
  const a=await solveGrid(fixture(),{...defaults(),...patch})
  assert.equal(a.status,'INFEASIBLE');assert.equal(Object.values(a.rejected).reduce((s,n)=>s+n),35)
 }
})
test('no upscaling of capacity, no stale identity, partial grid or false closure',async()=>{
 const a=await solveGrid(bindCity(fixture(),{dailyGenerated:300},365,'a'.repeat(64)))
 assert.equal(a.feasible,0)
 const b=await solveGrid(bindCity(fixture(),{dailyGenerated:300},365,'b'.repeat(64)))
 assert.notEqual(a.caseSha256,b.caseSha256)
 for(const bad of [d=>d.options[0].lossKWh+=1,d=>d.options[1].product=2,d=>d.loads[0].lots=400,d=>d.days=null,d=>d.loads[0].km.bury=-1]){
  const d=fixture();bad(d);await assert.rejects(solveGrid(d))
 }
 assert.throws(()=>assessGrid(fixture(),defaults(),[4,1,0,0]))
})
