/** Conditional compost screening at the one accepted residual receiver.
 * All masses are annual tonnes. Reaction water and oxidized CHON form a
 * separate stoichiometric check, never additional product or disposal mass.
 */
import {calculateCompostFacility} from '../../../packages/core/src/compostFacility.ts'
import {calculateCompostAeration} from '../../../packages/core/src/compostAeration.ts'
import {calculateWindrowCapacity} from '../../../packages/core/src/windrowGeometry.ts'
import {number,readRoute} from './routing.mjs'
import {receiverBasis} from './tail.mjs'
import {add,div,fraction,margin,mul,sub,value,settle,validateOutlet} from './outlet.mjs'

const check=(ok,code='componentBalance')=>{if(!ok)throw Error(code)}
const zero=fraction(0),one=fraction(1),hundred=fraction(100)
const percent=x=>div(fraction(x),hundred)
const numbers=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,value(v)]))
function reconcile(x,y,scale=Math.max(Math.abs(x),Math.abs(y))){
  check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=64*Number.EPSILON*scale)
}

function settings(p,tail){
  const bounds={loss:100,moisture:100,screen:100,density:100,active:365,cure:365,reduction:100,support:100,
    base:10000,top:10000,height:10000,length:10000,aisle:10000,end:10000,land:1e9,
    oxygen:100,airDensity:100,factor:100,hours:24,fan:1e9,specific:1e6}
  const fields=['version','kind','source','gate','receiver',...Object.keys(bounds),
    'outlet','storage','distance','waterRate','buyer']
  check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===fields.length&&
    fields.every(k=>Object.hasOwn(p,k))&&p.version===1&&['synthetic','declared'].includes(p.kind),'fields')
  check(p.receiver===tail.receiver,'plantLink:receiver')
  check(p.gate===tail.gate,'plantLink:gate')
  check(typeof p.source==='string'&&p.source&&p.source.trim()===p.source&&p.source.length<=160&&
    !/[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028-\u202e\u2066-\u2069]/u.test(p.source),'missing:source')
  const a={}
  for(const [k,max] of Object.entries(bounds))a[k]=number(p[k],k,max)
  for(const k of ['density','base','height','length','oxygen','airDensity','hours'])check(a[k]>0,'range:'+k)
  check(a.moisture<100,'range:moisture')
  check(a.factor>=1,'range:factor')
  check(Number.isInteger(a.active)&&a.active>0,'range:active')
  check(Number.isInteger(a.cure),'range:cure')
  check(a.top<=a.base,'plantGeometry:top')
  a.days=number(tail.days,'days',366,1)
  return a
}

// Reconcile the already priced receiver against the exact tariff legs.
// Retain that basis for net cost when product income nearly cancels the bill.
function rates(doc,routing,flow,tail){
  const network=readRoute(routing),freight=fraction(network.freight)
  const gate=network.sites.find(s=>s.id===tail.gate)
  const transport=km=>mul(fraction(km),freight)
  const inbound=add(...network.sites.map(s=>{
    const residue=s===gate||s.mode==='unknown'?zero:sub(one,percent(s.yield))
    return mul(percent(s.share),add(fraction(s.fee),transport(s.km),mul(residue,transport(s.onward))))
  }))
  const primary=add(fraction(flow.fee),transport(flow.distance))
  const secondary=add(fraction(tail.fee),transport(tail.distance),mul(fraction(tail.specific),fraction(tail.tariff)))
  return (q,b)=>{
    if(q.total===null)return null
    const generated=mul(fraction(b.load),fraction(doc.parameters.daysInYear.value))
    const received=sub(mul(generated,percent(gate.share)),b.residual)
    const total=add(mul(generated,inbound),mul(b.disposed,transport(gate.onward)),
      mul(b.common,fraction(network.rate)),mul(received,primary),mul(b.bins[0],secondary))
    reconcile(value(total),q.total)
    return total
  }
}

function conversion(a,bins){
  const [,water,dry]=bins,bio=bins[10]
  const loss=mul(bio,percent(a.loss)),retained=sub(dry,loss)
  const moisture=percent(a.moisture)
  const gross=div(retained,sub(one,moisture)),productWater=mul(gross,moisture)
  const exchange=margin(water,productWater)
  const removed=exchange[0]>0n?exchange:zero,addition=exchange[0]<0n?sub(zero,exchange):zero
  const screen=mul(gross,percent(a.screen)),product=sub(gross,screen)
  const oxidized=dry[0]?div(loss,dry):zero
  return {loss,retained,gross,productWater,removed,addition,screen,product,oxidized}
}

// Apply the core's min(1e-9, 8 eps × ratio) snap to a positive integer
// boundary before converting to binary64. Large ratios can otherwise lose
// the entire fractional part and omit a necessary partial windrow.
function windrows(required,size,pad){
  const [n,d]=div(required,size),whole=n/d,excess=n%d
  const snapped=whole>0n&&excess*1000000000n<=d&&(excess<<49n)<=n
  const count=Number(whole+(excess&&!snapped?1n:0n))
  check(Number.isSafeInteger(count),'plantGeometry:length')
  if(count!==pad.count){
    const ratio=value([n,d]),error=8*Number.EPSILON*ratio
    check(Math.abs(pad.requiredVolume/pad.geometry.volume-ratio)<=error)
    check(Math.abs(count-pad.count)<=Math.ceil(error))
  }
  return count
}

function facility(a,bins,mass){
  const [feed,water,dry]=bins
  const daily=div(feed,fraction(a.days))
  const volume=div(daily,fraction(a.density))
  const activeVolume=mul(volume,fraction(a.active))
  const curingVolume=mul(volume,sub(one,percent(a.reduction)),fraction(a.cure))
  const geometry={baseWidth:a.base,topWidth:a.top,height:a.height,length:a.length,
    aisleWidth:a.aisle,endClearance:a.end}
  let core,curing
  try{
    core=calculateCompostFacility({
      conditionedWetMass:value(daily),initialMoistureFraction:feed[0]?value(div(water,feed)):0,
      drySolidsLossFraction:value(mass.oxidized),productMoistureFraction:a.moisture/100,
      bulkDensity:a.density,activeDays:a.active,curingDays:a.cure,volumeReductionFraction:a.reduction/100,
      supportAreaFraction:a.support/100,geometry
    })
    // Pass a stable complement to the same whole-windrow rule. The core
    // volume can lose precision for reductions very close to 100%.
    curing=calculateWindrowCapacity({geometry,bulkDensity:1,requiredVolume:value(curingVolume)})
  }catch(e){
    if(e instanceof RangeError)throw Error('plantGeometry:length')
    throw e
  }
  const yieldRow=core.product,wet=value(feed)
  reconcile(yieldRow.initialDrySolids*a.days,value(dry),wet)
  reconcile(yieldRow.apparentDrySolidsLoss*a.days,value(mass.loss),wet)
  reconcile(yieldRow.remainingDrySolids*a.days,value(mass.retained),wet)
  reconcile(core.active.requiredVolume,value(activeVolume))
  reconcile(core.curing.requiredVolume,value(curingVolume),value(volume)*a.cure)
  const size=mul(add(fraction(a.base),fraction(a.top)),fraction(a.height),fraction(a.length),fraction(.5))
  const activeCount=windrows(activeVolume,size,core.active)
  const curingCount=windrows(curingVolume,size,curing)
  check(Number.isSafeInteger(activeCount+curingCount),'plantGeometry:length')
  const area=mul(fraction(activeCount+curingCount),add(fraction(a.base),fraction(a.aisle)),
    add(fraction(a.length),fraction(a.end),fraction(a.end)),add(one,percent(a.support)))
  reconcile((activeCount+curingCount)*core.active.geometry.moduleArea*(1+a.support/100),value(area))
  return {activeVolume:value(activeVolume),curingVolume:value(curingVolume),activeCount,curingCount,
    area:value(area),landMargin:value(margin(fraction(a.land),area))}
}

// One combined dry feed, with the same oxidation fraction for C, H, O
// and N. Keep atom differences exact even at a zero-demand boundary.
function aeration(a,bins,oxidized,energy){
  const [,,dry,C,H,O,N]=bins
  const atoms=(x,weight)=>div(mul(x,oxidized),fraction(weight))
  const c=atoms(C,12.01),h=atoms(H,1.008),o=atoms(O,16),n=atoms(N,14.01)
  const threeN=mul(fraction(3),n)
  const demand=margin(add(mul(fraction(4),c),h),add(threeN,o,o))
  check(demand[0]>=0n,'plantOxygen:loss')
  const share=x=>dry[0]?value(div(x,dry)):0
  const core=calculateCompostAeration([{
    name:'accepted-dry',wetMass:value(dry)/a.days,moistureFraction:0,
    carbonFraction:share(C),hydrogenFraction:share(H),oxygenFraction:share(O),nitrogenFraction:share(N),
    oxidationFraction:value(oxidized)
  }],{oxygenMassFraction:a.oxygen/100,airDensity:a.airDensity,airFactor:a.factor,deliveryHours:a.hours})
  const oxygen=mul(demand,fraction(8))
  const reaction=mul(margin(h,threeN),fraction(9.008))
  const air=div(mul(oxygen,fraction(1000),fraction(a.factor)),mul(percent(a.oxygen),fraction(a.airDensity)))
  const hourly=div(air,mul(fraction(a.days),fraction(a.hours)))
  const kwh=div(mul(air,fraction(a.specific)),fraction(1000))
  const chon=core.oxidizedCHONMass*a.days,co2=core.carbonDioxide*a.days,nh3=core.ammonia*a.days
  const scale=chon+value(oxygen)
  reconcile(core.oxygenDemand*a.days,value(oxygen),scale)
  reconcile(core.netReactionWater*a.days,value(reaction),scale)
  reconcile(scale,co2+nh3+value(reaction))
  return {chon,co2,nh3,...numbers({oxygen,reaction,air,hourly,fanMargin:margin(fraction(a.fan),hourly),
    kwh,powerMargin:margin(energy,kwh)})}
}

export function plantStudy(doc,routing,flow,tail,study,plant){
  check(tail&&study&&study.revision===doc.revision&&study.model==='residual-network-v1','plantLink:receiver')
  check(flow&&routing&&tail.gate===flow.gate,'plantLink:gate')
  const a=settings(plant,tail),config=validateOutlet(plant)
  const basis=receiverBasis(doc,routing,flow,tail),price=rates(doc,routing,flow,tail)
  check(basis.length===study.years.length,'plantLink:receiver')
  const exact=[]
  const rows=study.years.map((q,i)=>{
    const b=basis[i],{bins,common,unresolved}=b
    check(b.year===q.year,'plantLink:receiver')
    bins.forEach((x,j)=>reconcile(value(x),q.bins[0][j]))
    reconcile(value(bins[0]),q.accepted)
    reconcile(value(common),q.common)
    reconcile(value(unresolved),q.unresolved)
    const energy=mul(bins[0],fraction(tail.specific))
    reconcile(value(energy),q.kwh)
    const mass=conversion(a,bins)
    const {oxidized,...outputs}=mass
    const {product,screen,addition}=mass
    exact.push({product,screen,addition,common,unresolved,baseline:price(q,b)})
    const feed=q.accepted,water=q.bins[0][1],dry=q.bins[0][2],bio=q.bins[0][10]
    const row={year:q.year,feed,dry,water,bio,...numbers(outputs),...facility(a,bins,mass),
      ...aeration(a,bins,oxidized,energy),budget:q.kwh}
    reconcile(feed,dry+water)
    reconcile(dry,row.loss+row.retained)
    reconcile(row.gross,row.product+row.screen)
    reconcile(feed+row.addition,row.gross+row.loss+row.removed)
    return row
  })
  const years=settle(routing,tail,study.years,rows,config,exact)
  const first=fn=>years.find(fn)?.year??null
  const design=years.find(y=>y.year===study.design.year)
  check(design,'plantLink:receiver')
  return {model:'compost-receiver-v1',revision:doc.revision,years,design,
    firstLimit:first(y=>y.flags.length),firstFull:first(y=>y.remaining<0),
    firstReserve:first(y=>y.designMargin<0),firstOverflow:first(y=>y.overflow>0),
    firstUncertain:first(y=>y.uncertain)}
}
