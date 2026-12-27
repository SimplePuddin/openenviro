// Node 24 strips the type annotations in the shipping TypeScript modules.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {projectLandfillGas} from '../../packages/core/src/landfillGasV2.ts'
import {splitStream, streamTotals} from '../../packages/core/src/wasteStream.ts'

const data = JSON.parse(readFileSync(0, 'utf8'))
const feeds = data.jobs.map(({stream, matrix, source}) => {
  const before = JSON.stringify(stream)
  const split = splitStream(stream, matrix, source)
  assert.equal(before, JSON.stringify(stream))
  const totals = Object.fromEntries(Object.entries(split).map(([name, feed]) => [name, streamTotals(feed)]))
  return {input: streamTotals(stream), feeds: split, totals}
})
for (const {stream, matrix, source} of data.invalid) {
  assert.throws(() => splitStream(stream, matrix, source), RangeError)
}
const gas = data.gas.map(({start, masses, k, L0, end}) => {
  const input = {waste: masses.map((annualLandfill,i) => ({year:start+i,annualLandfill})),
    decayRate:k, methanePotential:L0, endYear:end}
  assert.throws(() => projectLandfillGas({...input,legacy_R10:'false'}), RangeError)
  return [input, {...input,legacy_R10:true}].map(q =>
    projectLandfillGas(q).rows.map(r => [r.year,r.methaneVolume]))
})
process.stdout.write(JSON.stringify({feeds,gas}))
