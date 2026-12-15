/** Exact PR40A browser identity and resource-aware worker acceptance. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Worker} from 'node:worker_threads'
const inventory=JSON.parse(readFileSync(new URL('./browser-inventory.json',import.meta.url),'utf8'))
const sha=names=>createHash('sha256').update(JSON.stringify([...names].sort())).digest('hex')
export const IDENTITY='ab9f3881344cca718069ba6df6c85cab86485af37a6028abe4cfcada1e94dcb4'
const expected={...inventory.lanes,serial:Object.values(inventory.lanes).flat()}
assert.equal(expected.serial.length,248)
assert.equal(new Set(expected.serial).size,248)
assert.equal(sha(expected.serial),IDENTITY)
export function selectBudget(requested,cpu){
  assert.ok(Number.isSafeInteger(cpu)&&cpu>=1,'Invalid CPU count')
  assert.ok(requested===undefined||/^[123]$/.test(requested),'Invalid browser lane cap')
  return Math.max(1,Math.min(3,cpu,requested===undefined?3:Number(requested)))
}
function exactNames(lane,names){
  assert.ok(Object.hasOwn(expected,lane)&&Array.isArray(names)&&names.every(n=>typeof n==='string'),'Invalid lane names')
  assert.equal(new Set(names).size,names.length,'Duplicate browser identity')
  assert.deepEqual([...names].sort(),[...expected[lane]].sort(),'Missing, extra or replaced '+lane+' browser identity')
}
export function makeLaneReceipt(lane,records,shell,responsiveWarnings,runtimeExceptions){
  exactNames(lane,records)
  assert.match(shell,/^[a-f0-9]{32}$/)
  assert.equal(responsiveWarnings,0,'Responsive warnings in '+lane)
  assert.equal(runtimeExceptions,0,'Runtime exceptions in '+lane)
  return {lane,shell,records:[...records],responsiveWarnings,runtimeExceptions}
}
export function verifyLane(receipt,lane,shell){
  assert.ok(receipt&&typeof receipt==='object','Missing worker receipt')
  assert.deepEqual(Object.keys(receipt).sort(),['lane','records','responsiveWarnings','runtimeExceptions','shell'].sort(),'Unexpected lane receipt fields')
  assert.equal(receipt.lane,lane,'Wrong worker lane')
  assert.equal(receipt.shell,shell,'Wrong worker shell')
  return makeLaneReceipt(lane,receipt.records,shell,receipt.responsiveWarnings,receipt.runtimeExceptions)
}
export function verifyCombined(receipts,budget,shell,names,elapsedSeconds){
  assert.ok([1,2,3].includes(budget),'Invalid browser budget')
  const order=budget===1?['serial']:['core','models','plants']
  assert.deepEqual(receipts.map(r=>r.lane),order,'Missing or unexpected browser lanes')
  const verified=receipts.map((r,i)=>verifyLane(r,order[i],shell))
  exactNames('serial',names)
  exactNames('serial',verified.flatMap(r=>r.records))
  assert.ok(Number.isFinite(elapsedSeconds)&&elapsedSeconds>0,'Invalid browser timing')
  return {status:'PASS',shell,budget,checks:248,identitySha256:IDENTITY,elapsedSeconds:Math.round(elapsedSeconds*1000)/1000,lanes:verified.map(r=>({lane:r.lane,checks:r.records.length,identitySha256:sha(r.records),responsiveWarnings:r.responsiveWarnings,runtimeExceptions:r.runtimeExceptions}))}
}
export function launchWorker(url,lane,shell,makeWorker=(u,l)=>new Worker(u,{workerData:l,env:{...process.env,...(process.env.OPENENVIRO_DESIGN_SCREENSHOTS?{OPENENVIRO_DESIGN_SCREENSHOTS:process.env.OPENENVIRO_DESIGN_SCREENSHOTS.replace(/[\\/]core$/,'')}: {})}})){
  return new Promise((resolve,reject)=>{
    const child=makeWorker(url,lane);let result,received=0,problem
    child.on('message',v=>{received++;result=v})
    // Record error, but wait for exit so the caller cannot accept partial results.
    child.on('error',e=>{problem=e})
    child.on('exit',code=>{
      try{
        if(problem)throw problem
        assert.equal(code,0,lane+' browser worker failed')
        assert.equal(received,1,lane+' must send exactly one receipt')
        resolve(verifyLane(result,lane,shell))
      }catch(e){reject(e)}
    })
  })
}
export async function launchBrowserWorkers(url,budget,shell,launch=launchWorker){
  assert.ok(budget===2||budget===3,'Worker mode requires two or three lanes')
  const names=['models','plants']
  if(budget===3)return Promise.allSettled(names.map(name=>Promise.resolve().then(()=>launch(url,name,shell))))
  const results=[]
  // One additional browser at a time; core occupies the other allocated slot.
  for(const name of names){
    try{results.push({status:'fulfilled',value:await launch(url,name,shell)})}
    catch(reason){results.push({status:'rejected',reason});break}
  }
  return results
}
