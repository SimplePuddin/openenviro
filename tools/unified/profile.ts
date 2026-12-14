/** Only the React project owner publishes. This codec owns no mutable project. */
import {check,exact,compute,hash,graph,registry,type Facts,type Run} from './engine.ts'
import {projectCrc32,serializeProjectJson as json,parseProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {parseProjectDocument,type ProjectDocument} from '../../packages/core/src/projectSchema.ts'
import {checkDesign} from '../decision/grid.mjs'

export type Point={doc:ProjectDocument,facts:Facts,design?:unknown}
export type Action='start'|'native'|'edit'|'assistant'|'new'|'fork'|'undo'|'redo'|'design'|'restore'|'migration'
type Entry={id:string,parent:string|null,action:Action,project:string,revision:number,binding:number}
type Draft={language:string,values:string[]}
export type Profile={schema:'oe-live/3',point:Point,past:Point[],future:Point[],journal:Entry[],draft:Draft|null,labs:unknown}
export const key='openenviro.live.city.3'
export const legacy='openenviro.live.city.2'
const crc=(s:string)=>projectCrc32(new TextEncoder().encode(s))
const uuid=(s:string)=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s)
const actions=['start','native','edit','assistant','new','fork','undo','redo','design','restore','migration']
const binding=(p:Point)=>crc(json(p))
function clean(s:string){
 check(!/(?:sk-[a-zA-Z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|bearer\s+\S+|-----BEGIN .*PRIVATE KEY|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*["']?\s*[:=])/i.test(s),'credential-like data')
}
function checkPoint(p:Point){
 exact(p,['doc','facts',...(p.design===undefined?[]:['design'])])
 check(json(parseProjectDocument(p.doc))===json(p.doc),'document')
 check(p.facts&&typeof p.facts==='object'&&!Array.isArray(p.facts),'facts')
}
export function entry(p:Point,action:Action,parent:string|null=null,id:string=crypto.randomUUID()):Entry{
 return {id,action,parent,project:p.doc.id,revision:p.doc.revision,binding:binding(p)}
}
export function seed(point:Point):Profile{
 return {schema:'oe-live/3',point,past:[],future:[],draft:null,labs:null,journal:[entry(point,'start')]}
}
export function advance(d:Profile,p:Point,action:Action,id?:string):Profile{
 const past=d.past.slice(),future=d.future.slice()
 check(p.doc.revision===d.point.doc.revision+1,'revision gap')
 if(action==='undo'||action==='redo'){
  const undo=action==='undo',target=(undo?past:future).pop()
  check(target&&json(revise(target,p.doc.revision))===json(p),'history conflict')
  ;(undo?future:past).push(d.point)
 }else{
  past.push(d.point);if(past.length>20)past.shift()
  future.length=0
 }
 const journal=[...d.journal,entry(p,action,d.journal.at(-1)!.id,id)]
 // Keep the audit suffix. Never drop an event referenced by a navigable point.
 if(journal.length>256){
  const keep=new Set([...past,...future,p].map(x=>x.doc.revision))
  const i=journal.findIndex(x=>!keep.has(x.revision))
  check(i>=0,'history budget')
  journal.splice(i,1)
  // Missing predecessor marks a truncated segment. Never fabricate adjacency.
 }
 return {...d,point:p,past,future,journal,labs:null,draft:action==='new'?null:d.draft}
}
export const revise=(p:Point,r:number):Point=>({...p,doc:{...p.doc,revision:r}})
function validate(d:Profile){
 exact(d,['schema','point','past','future','journal','draft','labs'])
 check(d.schema==='oe-live/3'&&Array.isArray(d.past)&&Array.isArray(d.future)&&d.past.length+d.future.length<=20,'profile format')
 if(d.draft!==null){
  exact(d.draft,['language','values'])
  check(['tr','en','de'].includes(d.draft.language)&&Array.isArray(d.draft.values)&&d.draft.values.length===9&&
    d.draft.values.every(v=>typeof v==='string'&&v.length<=65),'draft')
 }
 check(Array.isArray(d.journal)&&d.journal.length>0&&d.journal.length<=256,'journal')
 const ids=new Set<string>(),seen=new Map<number,Entry>()
 let prev:Entry|undefined
 for(const e of d.journal){
  exact(e,['id','parent','action','project','revision','binding'])
  check(uuid(e.id)&&!ids.has(e.id)&&(e.parent===null||uuid(e.parent))&&e.parent!==e.id,'transaction identity')
  check(actions.includes(e.action)&&typeof e.project==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(e.project)&&
   Number.isSafeInteger(e.revision)&&e.revision>0&&Number.isInteger(e.binding)&&e.binding>=0&&e.binding<=4294967295,'transaction fields')
  if(prev){
   check(e.revision>prev.revision,'transaction order')
   if(e.revision===prev.revision+1)check(e.parent===prev.id,'transaction chain')
   else check(e.action==='migration'||e.action==='restore'||d.journal.length===256,'missing transaction')
  }else if(d.journal.length<256)check(e.parent===null,'parent')
  ids.add(e.id);seen.set(e.revision,e);prev=e
 }
 check(prev?.revision===d.point.doc.revision,'journal tip')
 for(const p of [d.point,...d.past,...d.future]){
  checkPoint(p)
  const e=seen.get(p.doc.revision)
  check(e&&e.project===p.doc.id&&e.binding===binding(p),'missing revision')
  seen.delete(p.doc.revision)
 }
}
export function encodeDisk(d:Profile){
 const body=json(d)
 clean(body);validate(d)
 return crc(body)+'|'+body
}
function unwrap(raw:string){
 const i=raw.indexOf('|'),body=raw.slice(i+1)
 check(i>0&&i<=10&&raw.length<=524300&&String(crc(body))===raw.slice(0,i),'damaged recovery point')
 const object=parseProjectJson(body)
 check(json(object)===body,'canonical encoding')
 return object
}
export function decode(raw:string):Profile{
 const d=unwrap(raw) as Profile
 clean(raw);validate(d)
 return d
}
export function migrate(raw:string){
 const old=unwrap(raw) as {schema:string,point:Point,past:Point[],future:Point[]}
 exact(old,['schema','point','past','future'])
 check(old.schema==='oe-live/2'&&Array.isArray(old.past)&&Array.isArray(old.future)&&old.past.length+old.future.length<=20,'legacy')
 return enroll(old)
}
export function enroll(old:{point:Point,past:Point[],future:Point[]}){
 const d={...seed(old.point),past:old.past,future:old.future}
 d.journal=[]
 for(const p of [old.point,...old.past,...old.future].sort((a,b)=>a.doc.revision-b.doc.revision)){
  d.journal.push(entry(p,'migration',d.journal.at(-1)?.id??null))
 }
 return decode(encodeDisk(d))
}
/** Model versions are part of the reconstructible receipt. No exported numeric result is authoritative. */
export async function replay(d:Profile){
 validate(d)
 let prior:Run|undefined
 const receipts=[]
 for(const p of [...d.past,...d.future,d.point]){
  const run:Run=await compute(p.doc,p.facts,prior?.document.id===p.doc.id?prior:undefined)
  const plan=p.design===undefined?null:checkDesign(p.design,run)
  receipts.push({revision:p.doc.revision,inputs:await hash(p),run:run.digest,plan:plan&&await hash(plan)})
  prior=run
 }
 return {receipts,run:prior!}
}
const models=()=>hash([registry,graph,'oe-network/1','grid/1','oe-profile/3'])
export async function pack(d:Profile){
 // Capture and validate once, before any asynchronous model replay.
 const snapshot=decode(encodeDisk(d))
 const body={schema:'oe-project/1',models:await models(),profile:snapshot,receipts:(await replay(snapshot)).receipts}
 const text=json({body,sha256:await hash(body)})
 clean(text)
 return text
}
export async function unpack(text:string,verify?:(labs:unknown,doc:ProjectDocument)=>void){
 clean(text)
 const data=parseProjectJson(text) as {body:{schema:string,models:string,profile:Profile,receipts:unknown},sha256:string}
 exact(data,['body','sha256'])
 const {body}=data
 exact(body,['schema','models','profile','receipts'])
 check(json(data)===text&&body.schema==='oe-project/1'&&body.models===await models()&&data.sha256===await hash(body),'format or model mismatch')
 const d=decode(encodeDisk(body.profile))
 if(d.labs!==null){
  check(verify,'missing laboratory adapter')
  verify(d.labs,d.point.doc)
 }
 check(json((await replay(d)).receipts)===json(body.receipts),'receipt mismatch')
 return {profile:d,labs:d.labs}
}
/** Preserve incoming ancestry and stacks, but never reuse the current tab's revision. */
export function restored(d:Profile,active:number):Profile{
 const r=Math.max(active,d.point.doc.revision)+1
 const point=revise(d.point,r)
 const journal=[...d.journal,entry(point,'restore',d.journal.at(-1)!.id)]
 if(journal.length>256){
  const keep=new Set([...d.past,...d.future].map(x=>x.doc.revision))
  journal.splice(journal.findIndex(x=>!keep.has(x.revision)),1)
 }
 return decode(encodeDisk({...d,point,journal}))
}
