import {compute,check,exact,freeze,hash,registry} from './engine.ts'
import {editProjectDocument,parseProjectDocument} from '../../packages/core/src/projectSchema.ts'
import {PROJECT_PARAMETER_KEYS as keys} from '../../packages/core/src/projectContracts.ts'
import {serializeProjectJson as canonical,parseProjectJson,projectJsonBytes,projectSha256} from '../../packages/core/src/projectArchiveFormat.ts'
import {inspectProjectArchive,PROJECT_ARCHIVE_MAX_BYTES} from '../../packages/core/src/projectArchive.ts'
import {inspectCityProposal} from '../../packages/core/src/cityProposal.ts'
import {parseCanonicalEngineeringNumber} from '../../packages/core/src/localizedNumber.ts'

const schema='oe-journal/1'
const snapshot=x=>freeze(JSON.parse(canonical(x)))
export async function captured(bytes){
  check(bytes instanceof Uint8Array&&bytes.length<=PROJECT_ARCHIVE_MAX_BYTES,'archive size')
  const copy=new Uint8Array(bytes)
  const {document}=await inspectProjectArchive(copy)
  return freeze({document,archive:await projectSha256(copy),base:await hash(document)})
}
// Only these four fields may travel back to the live project. No authority or results.
export async function proposal(base,edits){
  const document=parseProjectDocument(base),changes=snapshot(edits)
  const bytes=projectJsonBytes({kind:'openenviro-city-proposal',schemaVersion:1,baseSha256:await hash(document),edits:changes})
  const p=await inspectCityProposal(bytes,document)
  check(p.replay.status==='READY','not ready')
  return {bytes,document:p.document,summary:p.replay.summary}
}
export async function returnToOwner(source,current){
  const base=parseProjectDocument(source.document),next=parseProjectDocument(current)
  check(base.id===next.id&&await hash(base)===source.base,'wrong owner')
  const edits=Object.fromEntries(keys.filter(k=>base.parameters[k].value!==next.parameters[k].value).map(k=>[k,String(next.parameters[k].value)]))
  return proposal(base,edits)
}
function apply(before,action,past,future) {
  const {document,facts}=before
  check(document.revision<1e9,'revision limit')
  if(action.kind==='undo'||action.kind==='redo'){
    exact(action,['kind'])
    const undo=action.kind==='undo',from=undo?past:future,to=undo?future:past
    check(from.length,'empty history')
    const target=from.pop()
    to.push(before)
    return {document:{...target.document,revision:document.revision+1},facts:target.facts}
  }
  exact(action,['kind','edits','facts'])
  check(action.kind==='edit','unsupported action')
  for(const obj of [action.edits,action.facts])check(obj&&typeof obj==='object'&&!Array.isArray(obj),'record required')
  const edits={}
  for(const [key,s] of Object.entries(action.edits)){
    check(keys.includes(key)&&typeof s==='string','invalid edit')
    const n=parseCanonicalEngineeringNumber(s)
    check(Number.isFinite(n)&&n!==document.parameters[key].value,'invalid or unchanged edit')
    edits[key]=n
  }
  const settings={...facts}
  for(const [key,value] of Object.entries(action.facts)){
    check(Object.hasOwn(registry.parameters,key),'unknown parameter')
    if(value===null)delete settings[key]
    else settings[key]=value
  }
  check(Object.keys(edits).length||canonical(facts)!==canonical(settings),'empty change')
  past.push(before)
  if(past.length>20)past.shift()
  future.length=0
  return {document:editProjectDocument(document,edits),facts:settings}
}
async function initial(doc,facts,variant,origin,previous) {
  check(typeof variant==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(variant),'variant')
  const run=await compute(doc,facts,previous)
  const start=freeze({schema,engine:registry.version,variant,origin,document:run.document,facts:run.facts,result:run.digest})
  return {run,past:[],future:[],record:freeze({start,events:[],tip:await hash(start)})}
}
async function step(state,action) {
  const {run,record}=state,past=state.past.slice(),future=state.future.slice()
  check(record.events.length<128,'journal limit: create a new variant')
  const next=apply({document:run.document,facts:run.facts},action,past,future)
  const after=await compute(next.document,next.facts,run)
  const event=freeze({action,parent:record.tip,result:after.digest,revision:after.document.revision})
  const updated=freeze({start:record.start,events:[...record.events,event],tip:await hash(event)})
  canonical(updated)
  return {run:after,past,future,record:updated}
}
function owner(first,store){
  let state=first,pending=null,busy=false,generation=0
  const read=()=>state.run
  const exportLog=()=>canonical(state.record)
  return Object.freeze({
    read,exportLog,tip:()=>state.record.tip,
    source:()=>state.record.start,
    canUndo:()=>!!state.past.length,canRedo:()=>!!state.future.length,
    cancel(){check(!busy,'saving');generation++;pending=null},
    async preview(revision,change){
      check(!busy&&revision===read().document.revision,'stale revision')
      pending=null
      const token=++generation,before=state
      const next=await step(before,snapshot(change))
      check(state===before&&generation===token&&!busy,'superseded')
      const ticket=freeze({base:state.record.tip,revision,run:next.run})
      pending={ticket,next}
      return ticket
    },
    async approve(ticket){
      check(!busy&&pending&&ticket===pending.ticket&&ticket.base===state.record.tip,'invalid approval')
      const {next}=pending
      pending=null;busy=true
      try{
        if(store)await store.cas(exportLog(),canonical(next.record))
        state=next
        return read()
      }finally{busy=false}
    },
    async fork(variant,target=null){
      check(variant!==state.record.start.variant,'same variant')
      return create(read().document,{facts:read().facts,variant,origin:state.record.tip,store:target})
    }
  })
}
export const edit=(edits={},facts={})=>({kind:'edit',edits,facts})
export async function create(doc,{facts={},variant='main',store=null,origin=null,previous}={}){
  check(origin===null||typeof origin==='string'&&/^[0-9a-f]{64}$/.test(origin),'origin')
  const state=await initial(doc,facts,variant,origin,previous)
  if(store)await store.cas(null,canonical(state.record))
  return owner(state,store)
}
export async function recover(text,store=null){
  check(typeof text==='string'&&text.length<=524288,'log size')
  const input=parseProjectJson(text)
  exact(input,['start','events','tip'])
  check(text===canonical(input)&&Array.isArray(input.events)&&input.events.length<=128,'log encoding')
  const {document,facts,variant,origin}=input.start
  check(origin===null||typeof origin==='string'&&/^[0-9a-f]{64}$/.test(origin),'origin')
  let state=await initial(document,facts,variant,origin)
  check(canonical(input.start)===canonical(state.record.start),'origin mismatch')
  for(const event of input.events){
    check(event.parent===state.record.tip,'chain')
    state=await step(state,snapshot(event.action))
    check(canonical(state.record.events.at(-1))===canonical(event),'replay mismatch')
  }
  check(state.record.tip===input.tip,'head mismatch')
  return owner(state,store)
}
// One durable compare-and-swap in one IndexedDB transaction. No localStorage check-then-set.
export async function browserStore(key){
  check(typeof key==='string'&&key.length>0&&key.length<=240,'storage key')
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('openenviro.extensions.v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('projects')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
  db.onversionchange=()=>db.close()
  const transaction=(write,expected,next)=>new Promise((resolve,reject)=>{
    const tx=db.transaction('projects',write?'readwrite':'readonly',{durability:'strict'})
    const projects=tx.objectStore('projects'),req=projects.get(key)
    let current=null,conflict=false
    tx.oncomplete=()=>resolve(current)
    tx.onabort=()=>reject(conflict?Error('concurrent edit'):tx.error??Error('aborted'))
    req.onsuccess=()=>{
      current=req.result??null
      if(!write)return
      if(expected!==current){conflict=true;tx.abort();return}
      try{projects.put(next,key)}catch{tx.abort()}
    }
  })
  return {read:()=>transaction(false),cas:(a,b)=>transaction(true,a,b),close:()=>db.close()}
}
