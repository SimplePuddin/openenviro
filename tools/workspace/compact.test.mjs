import test from 'node:test'
import assert from 'node:assert/strict'
import {poolPropertyLiterals,assertAcyclicStaticChunks} from '../../apps/web/build/compactPropertyLiterals.mjs'

const read=async source=>(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default
test('compacted property calls, keys, optional access and hostile delimiters preserve observable values',async()=>{
 const key='example|^~@#%!collision'
 const row='[o?.applicationStatus,o?.someFunction(),o["'+key+'"],blank?.applicationStatus,src.applicationStatus]'
 const source='"use strict"; const blank=null,aa=11,src={applicationStatus:aa},o={applicationStatus:17,someFunction(){return this.applicationStatus},"'+key+'":12};export default ['+Array(24).fill(row).join(',')+'];'
 const result=poolPropertyLiterals(source)
 assert.ok(result&&result.saved>100)
 assert.deepEqual(await read(source),await read(result.code))
 const src=source.replaceAll(key,'ordinaryLongKey')
 const pooled=poolPropertyLiterals(src)
 assert.deepEqual(await read(src),await read(pooled.code))
})
test('static cycles, direct eval and syntactically invalid chunks cannot be optimized silently',()=>{
 assert.throws(()=>assertAcyclicStaticChunks({a:{type:'chunk',fileName:'a',imports:['b']},b:{type:'chunk',fileName:'b',imports:['a']}}))
 assert.equal(poolPropertyLiterals('eval("1");'+'object.excessivelyLongName;'.repeat(30)),null)
 assert.throws(()=>poolPropertyLiterals('const = ;'))
})

// Real generated resource references must remain literal: the production
// preflight and browser inspect these URLs independently of the optimizer.
test('presentation URLs remain literal while repeated ordinary keys are pooled',async()=>{
 const url='/openenviro/assets/catalog-123.oe-data'
 const row=`[value.applicationStatus, value.applicationStatus, '${url}']`
 const source=`const value={applicationStatus:7};export default [${Array(24).fill(row).join(',')}];`
 const result=poolPropertyLiterals(source)
 assert.ok(result&&result.saved>0)
 assert.equal(result.code.split(url).length-1,24)
 assert.deepEqual(await read(source),await read(result.code))
})
test('string table preserves escaping and property behavior under repeated builds',async()=>{
 const keys=['veryLongName','quoted"and\\key','line\nbreak_key','Turkish_\u0131_value','__proto__']
 const source=`const record=Object.fromEntries(${JSON.stringify(keys)}.map((key,i)=>[key,i])); export default [${Array(25).fill('['+keys.map(k=>`record[${JSON.stringify(k)}]`).join(',')+']').join(',')}];`
 const a=poolPropertyLiterals(source),b=poolPropertyLiterals(source)
 assert.ok(a&&a.saved>0)
 assert.equal(a.code,b.code)
 assert.deepEqual(await read(source),await read(a.code))
})
test('grouped string table is lossless for method receivers, optional calls, writes and computed keys',async()=>{
 const row='[o?.calculationResult,o.getCalculationResult(),(o.calculationResult+=1),empty?.getCalculationResult()]'
 const source='const empty=null,o={calculationResult:2,getCalculationResult(){return this.calculationResult}};export default ['+Array(32).fill(row).join(',')+'];'
 const result=poolPropertyLiterals(source)
 assert.ok(result&&result.saved>100)
 assert.deepEqual(await read(source),await read(result.code))
})
