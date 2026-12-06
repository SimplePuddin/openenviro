import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonicalDecimalDraft as canonical, displayDecimalDraft as display, parseCanonicalEngineeringNumber as parse, decimalInputHint as hint } from '../src/localizedNumber.ts'

const cases: [string, string, number][] = [
  ['0', '0', 0], ['1234,5', '1234.5', 1234.5], ['0,0022','0.0022',.0022], ['-2,5','-2.5',-2.5],
  [',5','.5',.5], ['1,25e-7','1.25e-7',1.25e-7], ['+2,5','+2.5',2.5], ['1.25','1.25',1.25],
  ['1,000','1.000',1], ['1,2300','1.2300',1.23], [' 2,5 ',' 2.5 ',2.5],
]
for (const language of ['tr','de']) for (const [raw, stored, value] of cases) test(`Decimal ${language}: ${raw}`, () => {
  assert.equal(canonical(raw,language), stored)
  assert.equal(parse(stored),value)
  assert.equal(canonical(display(stored,language),language),stored)
})
for (const raw of ['', ' ', '.', '-', '+', '1.', '1e', '1e-', '1,2', '1,234.5', '1.234,5', '1.2.3', '0x10', '0b11', '0o10', 'Infinity', 'NaN', '1e309', '1e-9999', '1 234', '1_234', '=1+1', '12kg', '１.５', '1'.repeat(257)]) test(`Invalid canonical decimal: ${raw.slice(0,32)}`, () => {
  assert.ok(Number.isNaN(parse(raw)))
})
for (const raw of ['1.234,5','1,234.5','1,2,3','1 234,5','1\u00a0234,5']) test(`Grouping is not stripped: ${raw}`, () => {
  for (const language of ['en','tr','de']) assert.ok(Number.isNaN(parse(canonical(raw,language))))
})
test('English accepts canonical decimals but not a comma',()=>{
  assert.equal(canonical('1.5','en'),'1.5')
  assert.equal(canonical('1,5','en'),'1,5')
  assert.ok(Number.isNaN(parse(canonical('1,5','en'))))
})
test('Language switching only changes the display, not the canonical value',()=>{
  const stored = '1234.567890123456'
  assert.equal(display(stored,'tr'),'1234,567890123456')
  assert.equal(display(stored,'de'),'1234,567890123456')
  assert.equal(display(stored,'en'),stored)
  assert.equal(parse(canonical(display(stored,'tr'),'tr')),parse(stored))
})
test('Incomplete comma draft stays visible and never becomes zero',()=>{
  for (const raw of ['1,',',','1,2e','1,2e-']) {
    const stored = canonical(raw,'tr')
    assert.equal(display(stored,'tr'),raw)
    assert.ok(Number.isNaN(parse(stored)))
  }
})
test('Malformed drafts remain visible',()=>{
  for (const raw of ['1,2,3','1.2.3','0x10','foo.bar','1.234,5']) assert.equal(display(canonical(raw,'tr'),'tr'),raw)
})
test('Existing scientific notation survives localization',()=>{
  for (const value of [1e-8,1.23e-12,1.5e21,Number.MIN_VALUE,Number.MAX_VALUE,0,-2.5]) {
    const stored=String(value)
    for (const language of ['en','tr','de']) assert.equal(parse(canonical(display(stored,language),language)),value)
  }
})
test('True zero is distinguished from underflow',()=>{
  assert.equal(parse('0e-9999'),0)
  assert.ok(Number.isNaN(parse('2e-9999')))
  assert.equal(parse('5e-324'),Number.MIN_VALUE)
})
test('Unknown language uses English',()=>{
  for (const language of [null,undefined,'fr','constructor',{},42]) {
    assert.equal(display('1.25',language),'1.25')
    assert.equal(canonical('1,25',language),'1,25')
    assert.equal(hint(language),hint('en'))
  }
})
test('All hints give an ungrouped example',()=>{
  assert.match(hint('en'),/1234\.5/)
  assert.match(hint('tr'),/1234,5/)
  assert.match(hint('de'),/1234,5/)
})
