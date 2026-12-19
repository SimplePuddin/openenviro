/** Private parity worker. Only the Studio adapter writes its bounded stdin. */
import {readFileSync} from 'node:fs'
import {calculateAnaerobicDigestion} from '../../../packages/core/src/anaerobicDigestion.ts'

const data=readFileSync(0)
if(data.length>2*1024*1024) throw new RangeError('adInput')
const inputs=JSON.parse(data.toString('utf8'))
if(!Array.isArray(inputs)||!inputs.length||inputs.length>400) throw new RangeError('adInput')
process.stdout.write(JSON.stringify(inputs.map(calculateAnaerobicDigestion)))
