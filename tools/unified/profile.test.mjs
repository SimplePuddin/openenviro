import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {captured} from './session.mjs'
import {compute,hash} from './engine.ts'
import {editProjectDocument} from '../../packages/core/src/projectSchema.ts'
import {serializeProjectJson as json,projectCrc32} from '../../packages/core/src/projectArchiveFormat.ts'
import {bindCity,solveGrid,defaults} from '../decision/grid.mjs'
import {seed,advance,encodeDisk,decode,pack,unpack,migrate,restored,revise,replay} from './profile.ts'
const doc=(await captured(readFileSync('data/projects/synthetic-medium.openenviro'))).document
const facts=JSON.parse(readFileSync('tools/unified/example.json'))
const start=seed({doc,facts})
const edit=(p,change)=>({...p,doc:{...editProjectDocument(p.doc,change),revision:p.doc.revision+1}})
const second=advance(start,edit(start.point,{basePopulation:3900}),'assistant')
const text=await pack(second)
const clone=v=>structuredClone(v)
const rehash=async body=>json({body,sha256:await hash(body)})
test('canonical archive reconstructs expert inputs, sources, audit and monotonic restore',async()=>{
 const {profile}=await unpack(text)
 assert.equal(await pack(profile),text)
 assert.deepEqual(JSON.parse(json(profile)),JSON.parse(json(second)))
 const next=restored(profile,87)
 assert.equal(next.point.doc.revision,88)
 assert.equal(next.journal.at(-2).action,'assistant')
 assert.equal(next.point.facts.tariff.currency,'EUR')
 assert.equal((await replay(next)).run.outputs.cost.missing.length,0)
})
test('fresh edit after undo discards redo and stale navigation fails',()=>{
 const undo=advance(second,revise(start.point,3),'undo')
 const next=advance(undo,edit(undo.point,{basePopulation:91}),'edit')
 assert.equal(next.future.length,0)
 assert.throws(()=>advance(next,revise(second.point,5),'redo'))
 assert.throws(()=>advance(next,second.point,'edit'))
 assert.equal(decode(encodeDisk(next)).journal.at(-1).revision,4)
})
test('missing dependencies, reused operation, unknown schema and false receipts fail even after rehash',async()=>{
 for(const damage of [b=>b.receipts[0].run='0'.repeat(64),b=>b.models='old',b=>b.profile.schema='oe-live/2',
  b=>b.profile.journal[1].id=b.profile.journal[0].id,b=>b.profile.journal[1].parent=crypto.randomUUID(),
  b=>b.profile.journal.splice(0,1),b=>b.profile.point.result=4,b=>b.profile.labs={},b=>b.profile.past.push(b.profile.point)]){
  const b=JSON.parse(text).body;damage(b);await assert.rejects(unpack(await rehash(b)))
 }
})
test('truncated body, ZIP, duplicate property, secret, oversize, unsafe key and deep payload are denied',async()=>{
 for(const invalid of ['PK\u0003\u0004','[1]'.repeat(200000),'['.repeat(40)+']'.repeat(40),text.slice(0,-2),
  text.replace('{"body":','{"body":{},"body":'),text.replace('{"body":','{"__proto__":{},"body":')])await assert.rejects(unpack(invalid))
 const p=clone(second);p.draft={language:'tr',values:['Bearer abcdef123456789',...Array(8).fill('')]}
 await assert.rejects(pack(p))
 assert.throws(()=>decode('0|'+text))
 assert.equal(({}).polluted,undefined)
})
test('v2 migration is copy only, supports undo snapshots and interruption before publish',async()=>{
 const body=json({schema:'oe-live/2',point:second.point,past:second.past,future:[]})
 const original=projectCrc32(new TextEncoder().encode(body))+'|'+body
 const db=new Map([['legacy',original]])
 const converted=migrate(db.get('legacy'))
 await replay(converted)
 assert.equal(db.size,1)
 assert.equal(db.get('legacy'),original)
 assert.equal(converted.past.length,1)
 assert.throws(()=>migrate(original.slice(0,-1)))
})
test('profile rejects hostile fields in a feasible facility plan and forged accounting after recomputing all outer hashes',async()=>{
 const settings=JSON.parse(readFileSync('tools/decision/case.json'))
 for(const f of settings.options)f.capacity=1000000
 settings.landfillExitLimitTDay=1000000
 const run=await compute(doc,facts)
 const config=bindCity(settings,run.replay.summary,doc.parameters.daysInYear.value,run.digest)
 const allocation=(await solveGrid(config)).frontier[0].lots[0]
 const design={config,limits:defaults(),allocation}
 const saved=await pack(seed({doc,facts,design}))
 assert.equal((await unpack(saved)).profile.point.design.config.options.length,4)
 for(const change of [d=>d.config.options[0].payload='extra',d=>d.config.options[0].process='<img>',d=>d.allocation[0]++,d=>d.config.options[0].feedKWh+=1]){
  const bad=clone(design);change(bad);await assert.rejects(pack(seed({doc,facts,design:bad})))
 }
})
test('incremental run reuses independent extensions, no foreign cache admitted',async()=>{
 const a=await compute(doc,facts),b=await compute(second.point.doc,facts,a)
 const c=await compute({...b.document,revision:3},facts,b)
 assert.ok(b.executed.length>0)
 assert.equal(b.digest,(await compute(second.point.doc,facts)).digest)
 assert.equal(c.executed.length,0)
 await assert.rejects(compute(doc,facts,structuredClone(a)))
})
