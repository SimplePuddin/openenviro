/** One fixed active surface and annual treatment at the collection boundary.
 * Water fluxes are m³, COD is kg, electricity is kWh. No waste-moisture input.
 */
import {calculateWaterBalance,calculateLeachateLoads,screenLeachateTreatment} from '../../../packages/core/src/leachate.ts'
import {number} from './routing.mjs'

const keys='area rain evap runoff external initial storage drain collection capacity days recovery cod removal transfer specific tariff fee'.split(' ')
const percents=new Set(['runoff','drain','collection','recovery','removal','transfer'])
function settings(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!keys.includes(k)))throw Error('fields')
  const values={}
  for(const k of keys){
    const max=percents.has(k)?100:k==='days'?365:1e6
    values[k]=number(raw[k],'water-'+k,max,k==='days'?1:0)
  }
  return values
}

// A small positive remainder after subtracting large flows can incorrectly
// create a bypass or a COD load. Reconcile the core with the exact decimal
// net inflow, retaining all digits of the one annual storage carry.
const micro=x=>BigInt(Math.round(x*1e6))
const pct=100000000n
const complement=x=>Number(pct-micro(x))/1e8
const volume=x=>micro(x)*10n**17n
function magnitude(n,places){
  const x=Number(n+'e-'+places)
  // A subnormal carry no longer has binary64 relative precision. Its
  // downstream charges and COD splits could silently underflow to zero.
  if(n!==0n&&x<Number.MIN_VALUE/Number.EPSILON)throw Error('waterPrecision:water-drain')
  return x
}
function reconcile(actual,expected,scale,periods=1){
  const tolerance=64*Number.EPSILON*periods*scale
  if(!Number.isFinite(actual)||Math.abs(actual-expected)>tolerance)throw Error('waterBalance')
}
function reconcileSurface(v,rows){
  // Area and depth have six fractional places each, runoff has eight.
  // Dividing their product by 1000 gives units of 1e-23 m³.
  const input=micro(v.area)*micro(v.rain)*(pct-micro(v.runoff))+volume(v.external)
  const demand=micro(v.area)*micro(v.evap)*pct
  const store=volume(v.storage)
  const capacity=volume(v.capacity)*BigInt(v.days)
  let carry=volume(v.initial),scale=1n,places=23
  return rows.map((r,i)=>{
    const initial=magnitude(carry,places)
    const available=carry+input*scale
    const evap=available<demand*scale?available:demand*scale
    const wet=available-evap
    const retained=wet<store*scale?wet:store*scale
    carry=retained*(pct-micro(v.drain))
    const drainage=wet*pct-carry
    const inlet=drainage*micro(v.collection)
    const limit=capacity*scale*pct*pct
    const extra=inlet-limit
    // Apply the network’s relative eight-epsilon guard to the capacity comparison.
    const bypass=extra>0n&&(extra<<49n)>inlet?magnitude(extra,places+16):0
    const row={
      year:r.year,initial,rain:r.precipitationM3,runoff:r.runoffM3,
      evap:magnitude(evap,places),external:r.externalWaterM3,
      stored:magnitude(carry,places+8),collected:magnitude(inlet,places+16),
      leakage:magnitude(drainage*pct-inlet,places+16),bypass
    }
    const bound=v.initial+row.rain+v.external
    for(const [x,y] of [[initial,r.initialStorageM3],[row.stored,r.finalStorageM3],
      [row.evap,r.actualEvapotranspirationM3],[row.collected,r.collectedM3],[row.leakage,r.leakageM3]]){
      reconcile(y,x,bound,i+1)
    }
    reconcile(row.runoff+row.evap+row.stored+row.collected+row.leakage,initial+row.rain+row.external,bound,i+1)
    if(!carry||retained===store*scale){
      // Reset the common denominator when the storage bound breaks the recurrence.
      carry/=scale
      places=31
      scale=pct
    }else{
      places+=8
      scale*=pct
    }
    return row
  })
}

export function waterStudy(raw,years){
  const v=settings(raw)
  if(!Array.isArray(years)||years.length<1||years.length>200)throw Error('fields')
  const surface={id:'site',state:'active',areaM2:v.area,precipitationMm:v.rain,runoffFraction:v.runoff/100,
    evapotranspirationDemandMm:v.evap,externalWaterM3:v.external,storageCapacityM3:v.storage,
    drainageFraction:v.drain/100,collectionFraction:v.collection/100}
  const water=calculateWaterBalance({timeStep:'annual',surfaces:[{id:'site',initialStorageM3:v.initial}],
    periods:years.map(y=>({year:y?.year??y,month:null,surfaces:[surface]}))})
  const rows=reconcileSurface(v,water.rows)
  const capacity=v.days*v.capacity
  if(v.cod&&capacity&&rows.some(r=>r.collected>0)&&
     ((!v.recovery&&v.removal<100)||(v.recovery===100&&v.removal>0&&v.transfer<100))){
    throw Error('waterCOD:water-recovery')
  }
  const loads=calculateLeachateLoads({timeStep:'annual',periods:rows.map(r=>({
    year:r.year,month:null,volumeM3:r.collected,pollutants:[{id:'COD',concentrationMgL:v.cod}]
  }))})
  const screen=screenLeachateTreatment({timeStep:'annual',periods:rows.map(r=>({
    year:r.year,month:null,influentVolumeM3:r.collected,capacityM3PerDay:v.capacity,
    operatingDays:v.days,waterRecoveryFraction:v.recovery/100,pollutants:[{
      id:'COD',influentConcentrationMgL:v.cod,removalFraction:v.removal/100,residualTransferFraction:v.transfer/100
    }]
  }))})
  const out=rows.map((r,i)=>{
    const s=screen.rows[i],p=s.pollutants[0]
    const treated=s.treatedVolumeM3,recovered=s.recoveredVolumeM3
    // Evaluate complements multiplicatively near 100% recovery or removal.
    const concentrate=treated*complement(v.recovery)
    const codIn=loads.rows[i].pollutants[0].loadKg,codBypass=r.bypass*v.cod/1000
    const codRecovered=p.treatedLoadKg*complement(v.removal)
    const codConcentrate=p.treatedLoadKg*(v.removal/100)*complement(v.transfer)
    const codResidual=p.residualLoadKg
    const kwh=treated*v.specific,power=kwh*v.tariff,total=power+treated*v.fee
    if(treated&&v.cod&&((v.removal&&(!codResidual&&v.transfer||!codConcentrate&&v.transfer<100))||
       (v.removal<100&&!codRecovered))){
      throw Error('waterPrecision:water-drain')
    }
    reconcile(r.bypass,s.bypassVolumeM3,r.collected)
    reconcile(concentrate,s.concentrateVolumeM3,r.collected)
    reconcile(r.bypass+recovered+concentrate,r.collected,r.collected)
    reconcile(codBypass,p.bypassLoadKg,codIn)
    reconcile(codRecovered,p.recoveredLoadKg,codIn)
    reconcile(codConcentrate,p.concentrateLoadKg,codIn)
    reconcile(codBypass+codRecovered+codConcentrate+codResidual,codIn,codIn)
    return {...r,capacity:s.capacityVolumeM3,treated,recovered,concentrate,codIn,codBypass,
      codRecovered,codConcentrate,codResidual,kwh,power,total}
  })
  return {years:out,firstBypass:out.find(r=>r.bypass>0)?.year??null}
}
