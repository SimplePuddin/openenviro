// Private parity worker for the local Studio. Input comes only from landfill_link.py.
import {readFileSync} from 'node:fs'
import {calculateWaterBalance,screenLeachateTreatment} from '../../../packages/core/src/leachate.ts'
import {projectLandfillGas} from '../../../packages/core/src/landfillGas.ts'
import {calculateIntegratedEnergyRecovery} from '../../../packages/core/src/energyRecovery.ts'
const raw=readFileSync(0)
if(raw.length>8*1024*1024)throw Error('siteInput')
function mapKeys(x,convert){
  if(Array.isArray(x))return x.map(v=>mapKeys(v,convert))
  if(x===null||typeof x!=='object')return x
  return Object.fromEntries(Object.entries(x).map(([k,v])=>[convert(k),mapKeys(v,convert)]))
}
const upper=k=>k.replace(/_([a-z])/g,(_,x)=>x.toUpperCase())
 .replace('LhvMj','LhvMJ').replace(/Kw$/,'KW')
const lower=k=>k.replaceAll('MWh','Mwh').replaceAll('KWh','Kwh').replaceAll('KW','Kw')
 .replaceAll('MJ','Mj').replace(/[A-Z]/g,x=>'_'+x.toLowerCase())
const x=mapKeys(JSON.parse(raw.toString('utf8')),upper)
let result
if(x.water){
 const water=calculateWaterBalance(x.water)
 const periods=x.treatment.periods.map((p,i)=>({...p,influentVolumeM3:water.rows[i].collectedM3}))
 result={water,treatment:screenLeachateTreatment({...x.treatment,periods})}
}else{
 const gas=projectLandfillGas({...x.gas,legacy_R10:true})
 // Independent geometric series for the ten left endpoints, including k=0.
 const k=x.gas.decayRate
 const first=k===0?0:(k/10)*Math.expm1(-k)/Math.expm1(-k/10)
 let left=0
 const worksheet=gas.rows.map((_,i)=>{
  left=left*Math.exp(-k)+(x.gas.waste[i-1]?.annualLandfill??0)*x.gas.methanePotential*first
  return left
 })
 const yearly=x.operations.map(({management,energy},i)=>{
  const methane=x.legacy?gas.rows[i].methaneVolume:worksheet[i]
  return calculateIntegratedEnergyRecovery(methane,management,energy)
 })
 result={gas,yearly,worksheet}
}
process.stdout.write(JSON.stringify(mapKeys(result,lower)))
