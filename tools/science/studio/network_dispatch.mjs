/** Private parity worker. Only the Studio adapter writes its bounded stdin. */
import {readFileSync} from 'node:fs'
import {calculateWasteToEnergy} from '../../../packages/core/src/wasteToEnergy.ts'

const data=readFileSync(0)
if(data.length>4*1024*1024) throw new RangeError('thermalInput')
const inputs=JSON.parse(data.toString('utf8'))
if(!Array.isArray(inputs)||!inputs.length||inputs.length>400) throw new RangeError('thermalInput')
process.stdout.write(JSON.stringify(inputs.map(calculateWasteToEnergy)))
