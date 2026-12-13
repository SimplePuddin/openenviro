import test from 'node:test'
import assert from 'node:assert/strict'
import {readCheckpoint,writeCheckpoint,writeLockedCheckpoint,PROJECT_CHECKPOINT_KEY,GUIDED_CHECKPOINT_KEY,type CheckpointStorage} from '../../../apps/web/src/localProjectCheckpoint.ts'
import {projectDocumentFromDraft,parseProjectDocument} from '../src/projectDocument.ts'
import {syntheticProjectDraft} from '../src/projectStarter.ts'
import {parseGuidedCheckpoint,type GuidedCheckpoint} from '../../../apps/web/src/guidedCheckpoint.ts'
import {newGuidedDraft,changeGuidedNumber} from '../../../apps/web/src/guidedProject.ts'

// Deterministic scheduling double; actual browser Web Locks tested in production browser gate.
function mutex(){
 const held=new Set<string>();const requests:string[]=[]
 const locks={async request<T>(key:string,options:LockOptions,fn:(lock:Lock|null)=>T){
  requests.push(key);assert.equal(options.ifAvailable,true)
  await Promise.resolve()
  if(held.has(key))return fn(null)
  held.add(key);try{return await fn({name:key,mode:'exclusive'})}finally{held.delete(key)}
 }} as Pick<LockManager,'request'>
 return {locks,held,requests}
}
function storage(){const rows=new Map<string,string>();let writes=0;const store:CheckpointStorage={getItem:key=>rows.get(key)??null,setItem:(key,raw)=>{writes++;rows.set(key,raw)}};return {store,rows,writes:()=>writes}}
const doc=()=>projectDocumentFromDraft(syntheticProjectDraft('medium','checkpoint-lock'))
const p=PROJECT_CHECKPOINT_KEY,g=GUIDED_CHECKPOINT_KEY
const guide=():GuidedCheckpoint=>({kind:'openenviro-guided-draft',schemaVersion:1,step:2,draft:changeGuidedNumber(newGuidedDraft('lock-guide','medium'),'baseYear','20e')})

test('locked checkpoint writes exact legacy V1 bytes and returns a detached value',async()=>{
 const {store}=storage(),{locks}=mutex(),d=doc(),previous=readCheckpoint(store,p,parseProjectDocument)
 const saved=await writeLockedCheckpoint(store,p,previous,d,parseProjectDocument,locks)
 const legacy=storage();writeCheckpoint(legacy.store,p,previous,d,parseProjectDocument)
 assert.equal(saved.raw,legacy.store.getItem(p));assert.deepEqual(saved.value,d);d.title='mutated';assert.notEqual(saved.value!.title,d.title)
})
test('same-key simultaneous checkpoint writers cannot both win',async()=>{
 const {store,writes}=storage(),{locks}=mutex(),old=readCheckpoint(store,p,parseProjectDocument),a={...doc(),title:'A'},b={...doc(),title:'B'}
 const results=await Promise.allSettled([writeLockedCheckpoint(store,p,old,a,parseProjectDocument,locks),writeLockedCheckpoint(store,p,old,b,parseProjectDocument,locks)])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(writes(),1);assert.equal(readCheckpoint(store,p,parseProjectDocument).value!.title,'A')
})
test('stale exact checkpoint bytes cannot overwrite the other writer after lock release',async()=>{
 const {store,writes}=storage(),{locks}=mutex(),old=readCheckpoint(store,p,parseProjectDocument)
 const first=await writeLockedCheckpoint(store,p,old,{...doc(),title:'Other'},parseProjectDocument,locks)
 await assert.rejects(writeLockedCheckpoint(store,p,old,doc(),parseProjectDocument,locks),/another tab/);assert.equal(store.getItem(p),first.raw);assert.equal(writes(),1)
})
test('unavailable lock never attempts an unlocked checkpoint write',async()=>{
 const {store,writes}=storage(),old=readCheckpoint(store,p,parseProjectDocument)
 await assert.rejects(writeLockedCheckpoint(store,p,old,doc(),parseProjectDocument,null),/coordination unavailable/);assert.equal(writes(),0)
})
test('unreadable starting checkpoint cannot be silently recaptured at save time',async()=>{
 const {store,rows,writes}=storage(),{locks,requests}=mutex();rows.set(p,'{bad')
 await assert.rejects(writeLockedCheckpoint(store,p,null,doc(),parseProjectDocument,locks),/coordination unavailable/);assert.equal(store.getItem(p),'{bad');assert.equal(writes(),0);assert.equal(requests.length,0)
})
test('busy same-key lock refuses without reading or touching storage',async()=>{
 const {store,writes}=storage(),{locks,held}=mutex(),old=readCheckpoint(store,p,parseProjectDocument);held.add(p)
 const forbidden={...store,getItem(){throw Error('must not read')}}
 await assert.rejects(writeLockedCheckpoint(forbidden,p,old,doc(),parseProjectDocument,locks),/busy/);assert.equal(writes(),0)
})
test('guided and project checkpoint keys are independent under competing locks',async()=>{
 const {store}=storage(),{locks,held,requests}=mutex();held.add(p)
 const saved=await writeLockedCheckpoint(store,g,readCheckpoint(store,g,parseGuidedCheckpoint),guide(),parseGuidedCheckpoint,locks)
 assert.equal(saved.value!.draft.raw.baseYear,'20e');assert.deepEqual(requests,[g]);assert.equal(store.getItem(p),null)
})
test('checkpoint request captures the candidate and expected bytes before asynchronous lock grant',async()=>{
 const {store}=storage(),{locks}=mutex(),old=readCheckpoint(store,p,parseProjectDocument),d=doc(),title=d.title
 const pending=writeLockedCheckpoint(store,p,old,d,parseProjectDocument,locks);d.title='later';old.raw='changed after invocation'
 const saved=await pending;assert.equal(saved.value!.title,title);assert.equal(readCheckpoint(store,p,parseProjectDocument).value!.title,title)
})
test('corrupt or changed storage bytes under the lock cannot be overwritten',async()=>{
 const {store,rows,writes}=storage(),{locks}=mutex(),old=readCheckpoint(store,p,parseProjectDocument)
 const pending=writeLockedCheckpoint(store,p,old,doc(),parseProjectDocument,locks);rows.set(p,'{"bad":1}')
 await assert.rejects(pending,/another tab/);assert.equal(store.getItem(p),'{"bad":1}');assert.equal(writes(),0)
})
test('quota failure releases lock and preserves previous bytes for a safe retry',async()=>{
 const {store,writes}=storage(),{locks,held}=mutex(),first=await writeLockedCheckpoint(store,p,readCheckpoint(store,p,parseProjectDocument),doc(),parseProjectDocument,locks),next={...doc(),title:'Next'}
 const quota={...store,setItem(){throw new DOMException('Quota','QuotaExceededError')}}
 await assert.rejects(writeLockedCheckpoint(quota,p,first,next,parseProjectDocument,locks),/Quota/);assert.equal(store.getItem(p),first.raw);assert.equal(held.size,0);assert.equal(writes(),1)
 assert.equal((await writeLockedCheckpoint(store,p,first,next,parseProjectDocument,locks)).value!.title,'Next')
})
test('strict invalid candidate fails before lock or checkpoint mutation',async()=>{
 const {store,writes}=storage(),{locks,requests}=mutex(),old=readCheckpoint(store,p,parseProjectDocument)
 await assert.rejects(writeLockedCheckpoint(store,p,old,{...doc(),schemaVersion:999} as never,parseProjectDocument,locks));assert.equal(requests.length,0);assert.equal(writes(),0)
})
test('resuming actual newest guided record enables an explicit save without applying a project',async()=>{
 const {store}=storage(),{locks}=mutex(),old=readCheckpoint(store,g,parseGuidedCheckpoint),first=await writeLockedCheckpoint(store,g,old,guide(),parseGuidedCheckpoint,locks)
 const second={...guide(),step:3};await assert.rejects(writeLockedCheckpoint(store,g,old,second,parseGuidedCheckpoint,locks),/another tab/)
 const resumed=readCheckpoint(store,g,parseGuidedCheckpoint);assert.equal(resumed.raw,first.raw);assert.equal((await writeLockedCheckpoint(store,g,resumed,second,parseGuidedCheckpoint,locks)).value!.step,3);assert.equal(store.getItem(p),null)
})
