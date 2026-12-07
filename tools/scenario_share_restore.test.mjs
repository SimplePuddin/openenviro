import test from 'node:test'
import assert from 'node:assert/strict'
import {waitForLibraryRestoration} from './scenario_share_restore.mjs'

const original={schemaVersion:1,records:[
  {id:'original-a',label:'External QA label',createdAt:'2026-12-07T00:00:00.000Z',updatedAt:'2026-12-07T00:00:00.000Z',scenario:{name:'Sakarya',population:851292,projection:{recyclingFraction:0.2}}},
  {id:'original-b',label:'Köln',createdAt:'2026-12-07T00:01:00.000Z',updatedAt:'2026-12-07T00:01:00.000Z',scenario:{name:'Berlin',population:123456,projection:{recyclingFraction:0.3}}},
]}
const compact=JSON.stringify(original)
const pretty=JSON.stringify(original,null,2)
const until=async(fn,label)=>{for(let i=0;i<4;i++){const result=await fn();if(result)return result}throw Error('Timed out: '+label)}
const check=raw=>waitForLibraryRestoration(async()=>raw,until,original)

test('original failing sequence: compact to pretty JSON passes only after full structural equality',async()=>{
  assert.notEqual(compact,pretty)
  assert.equal(await check(pretty),pretty)
  assert.equal(await check(compact),compact)
})
test('wait for the actual deletion and keep exact post-mutation bytes for subsequent read-only checks',async()=>{
  const extra=JSON.stringify({...original,records:[...original.records,{id:'temporary'}]})
  const reads=[extra,extra,pretty];let n=0
  assert.equal(await waitForLibraryRestoration(async()=>reads[n++],until,original),pretty)
  assert.equal(n,3)
})
for(const [name,modify] of [
  ['changed ID',v=>{v.records[0].id='different'}],
  ['changed label',v=>{v.records[0].label='different'}],
  ['changed timestamp',v=>{v.records[0].updatedAt='2026-12-07T00:01:00.000Z'}],
  ['changed nested input',v=>{v.records[0].scenario.projection.recyclingFraction=0.20001}],
  ['changed record order',v=>{v.records.reverse()}],
  ['unexpected metadata',v=>{v.extra=true}],
  ['changed schema version',v=>{v.schemaVersion=2}],
]){
  test('reject '+name,async()=>{const value=structuredClone(original);modify(value);await assert.rejects(check(JSON.stringify(value)),/Original scenario library changed/)})
}
test('never accept missing storage or missing or additional records',async()=>{
  for(const raw of [null,JSON.stringify({...original,records:original.records.slice(1)}),JSON.stringify({...original,records:[...original.records,{id:'extra'}]})])await assert.rejects(check(raw),/Timed out/)
})
