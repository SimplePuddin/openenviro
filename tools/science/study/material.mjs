// The owner issues one claim per annual representative day. Never mint mass from a result.
import {readFileSync} from 'node:fs'
import {claims,example,inspectNetwork} from '../../unified/ownership.mjs'
import {characterizeWaste} from '../../../packages/core/src/wasteCharacterization.ts'
import {calculateMrf} from '../../../packages/core/src/mrf.ts'
import {calculateWaterBalance} from '../../../packages/core/src/leachate.ts'
import {check} from '../../unified/engine.ts'
import {parseProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
const job=parseProjectJson(readFileSync(0,'utf8'))
if(job.mode==='existing'){
  const v=await inspectNetwork(example())
  console.log(JSON.stringify({basis:v.basis,viewDigest:v.viewDigest,model:v.schema,routing:v.routing}))
}else{
  check(job.mode==='verify','unknown')
  const same=(a,b)=>check(Number.isFinite(a)&&Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(b)),'physical mismatch')
  const rows=job.rows.map(r=>{
    const wet=characterizeWaste(r.daily,job.parts)
    const book=claims(job.source,r.year,wet.totalWaste)
    const keys=book.allocate(book.root,r.intake)
    let product=0,landfill=0
    keys.forEach((key,i)=>{
      const info=r.outputs[i]
      if(info.mrf){
        const t=calculateMrf(info.mrf).totals
        same(t.input.wetMass,key.base.quantity*r.days)
        same(t.products.wetMass,info.product)
        same(t.finalReject.wetMass+t.capacityBypass.wetMass,info.reject)
      }else same(info.product,0)
      product+=info.product
      landfill+=info.reject
      book.allocate(key,[{to:'exported',quantity:info.product/r.days},{to:'stored',quantity:info.reject/r.days}])
    })
    return {year:r.year,product,landfill,dry:wet.totalDry*r.days,water:wet.totalWater*r.days,edges:book.edges()}
  })
  const w=calculateWaterBalance(job.water)
  console.log(JSON.stringify({rows,collected:w.rows.map(r=>r.collectedM3),leakage:w.rows.map(r=>r.leakageM3)}))
}
