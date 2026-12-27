import {readFileSync} from 'node:fs'
import {projectLandfillGas} from '../../../packages/core/src/landfillGas.ts'
import {parseProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
const cases=parseProjectJson(readFileSync(0,'utf8'))
const runs=cases.map(({start,masses,k,L0,end})=>{
  const waste=masses.map((annualLandfill,i)=>({annualLandfill,year:start+i}))
  return projectLandfillGas({legacy_R10:true,waste,decayRate:k,methanePotential:L0,endYear:end}).rows.map(x=>x.methaneVolume)
})
console.log(JSON.stringify(runs))
