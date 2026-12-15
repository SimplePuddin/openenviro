import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
import {selectBudget,makeLaneReceipt,verifyLane,verifyCombined,launchWorker,launchBrowserWorkers,IDENTITY} from './browser_lane_contract.mjs'
const {lanes}=JSON.parse(readFileSync(new URL('./browser-inventory.json',import.meta.url),'utf8'))
const shell='a'.repeat(32), all=Object.values(lanes).flat(), order=['core','models','plants']
const receipt=(lane)=>makeLaneReceipt(lane,lane==='serial'?all:lanes[lane],shell,0,0)
const receipts=()=>order.map(receipt)
test('PR40B resource cap never selects a subset and rejects malformed caps',()=>{
 for(const [cap,cpu,want] of [[undefined,8,3],[undefined,2,2],['1',16,1],['2',8,2],['3',1,1]])assert.equal(selectBudget(cap,cpu),want)
 for(const value of ['0','4','models','1.5',''])assert.throws(()=>selectBudget(value,8))
})
test('PR40B serial and parallel receipts require all 248 exact names',()=>{
 for(const b of [1,2,3]){const r=verifyCombined(b===1?[receipt('serial')]:receipts(),b,shell,all,12.4);assert.equal(r.checks,248);assert.equal(r.identitySha256,IDENTITY)}
 assert.throws(()=>verifyCombined(receipts().slice(0,2),3,shell,all,1))
 assert.throws(()=>verifyCombined(receipts(),3,shell,[...all.slice(0,-1),all[0]],1))
})
test('PR40B wrong lane, shell, warning, runtime exception, replacement or duplicate fails closed',()=>{
 const good=receipt('models')
 for(const bad of [{...good,shell:'b'.repeat(32)},{...good,lane:'plants'},{...good,responsiveWarnings:1},{...good,runtimeExceptions:1},{...good,records:[...good.records.slice(1),'wrong']},{...good,records:[...good.records.slice(1),good.records[1]]},{...good,extra:true}])assert.throws(()=>verifyLane(bad,'models',shell))
})
// Real Node worker lifecycle with synthetic receipts only: never browser acceptance.
function factory(code){return ()=>new Worker(`const {parentPort}=require('node:worker_threads');${code}`,{eval:true})}
const data=JSON.stringify(receipt('models'))
test('PR40B real worker accepted only after one exact receipt and clean exit',async()=>{
 assert.deepEqual(await launchWorker(null,'models',shell,factory(`parentPort.postMessage(${data})`)),receipt('models'))
})
test('PR40B real worker missing, duplicate, failing or malformed result cannot pass',async()=>{
 for(const code of ['',`parentPort.postMessage(${data});parentPort.postMessage(${data})`,`parentPort.postMessage(${data});process.exitCode=1`,`throw Error('failure')`,`parentPort.postMessage({})`])await assert.rejects(launchWorker(null,'models',shell,factory(code)))
})
test('PR40B real asynchronous scheduling respects one or two additional worker slots',async()=>{
 for(const budget of [2,3]){let active=0,peak=0;const done=[]
  const out=await launchBrowserWorkers(null,budget,shell,async(_u,l)=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,25));active--;done.push(l);return receipt(l)})
  assert.equal(peak,budget-1);assert.deepEqual(out.map(x=>x.value.lane),['models','plants']);assert.equal(done.length,2)
 }
})
test('PR40B worker failure is not turned into a serial retry or omitted success',async()=>{
 let called=[];const out=await launchBrowserWorkers(null,2,shell,async(_u,l)=>{called.push(l);throw Error('failure')});assert.deepEqual(called,['models']);assert.equal(out[0].status,'rejected')
 const concurrent=await launchBrowserWorkers(null,3,shell,async(_u,l)=>{if(l==='models')throw Error('failure');return receipt(l)});assert.deepEqual(concurrent.map(x=>x.status),['rejected','fulfilled'])
})
