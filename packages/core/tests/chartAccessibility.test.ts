import { test } from 'node:test'
import assert from 'node:assert/strict'
import {chartCopy,chartRows,chartPattern,chartNumber} from '../src/chartAccessibility.ts'
for (const l of ['en','tr','de']) {
  test(`Chart vocabulary ${l}`,()=>{
    for(const key of ['population','arithmetic','geometric','year','selected','data','persons','dash','dashed','dotted','landfill','annual','waste','missing'] as const) assert.ok(chartCopy(l,key).length>0)
  })
}
test('Unknown language falls back to English',()=>assert.equal(chartCopy('fr','year'),'Year'))
test('Rows preserve exact raw engineering values',()=>{
  const years=[2025,2026], series=[{label:'a',values:[1.123456789,-2.5]},{label:'b',values:[0,10]}]
  assert.deepEqual(chartRows(years,series),[{year:2025,values:[1.123456789,0]},{year:2026,values:[-2.5,10]}])
  assert.deepEqual(years,[2025,2026]); assert.deepEqual(series[0].values,[1.123456789,-2.5])
})
test('Empty chart rows are supported',()=>assert.deepEqual(chartRows([], [{label:'a',values:[]}]),[]))
test('Misaligned data cannot be silently paired',()=>assert.throws(()=>chartRows([2020,2021],[{label:'a',values:[1]}]),RangeError))
test('Independent chart row arrays',()=>{const s=[{label:'a',values:[1]}];chartRows([2020],s)[0].values[0]=9;assert.equal(s[0].values[0],1)})
test('Three distinguishable patterns',()=>assert.deepEqual([0,1,2].map(i=>chartPattern(i).dashArray),[undefined,'8 4','2 4']))
test('Patterns repeat only after all three',()=>assert.deepEqual(chartPattern(3),chartPattern(0)))
for(const [locale,expected] of [['en-US','1,234.5'],['tr-TR','1.234,5'],['de-DE','1.234,5']]) test(`Localized values ${locale}`,()=>assert.equal(chartNumber(1234.5,locale,3,'—'),expected))
test('Population table display rounds like the population lab',()=>assert.equal(chartNumber(1234.6,'en-US',0,'—'),'1,235'))
test('Gas negative values remain negative',()=>assert.equal(chartNumber(-1.25,'tr-TR',3,'—'),'-1,25'))
test('Zero remains zero',()=>assert.equal(chartNumber(0,'en-US',3,'—'),'0'))
for(const value of [NaN,Infinity,-Infinity]) test(`Unavailable values ${value}`,()=>assert.equal(chartNumber(value,'en-US',3,'—'),'—'))
