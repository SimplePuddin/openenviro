/**
 * Transfer one revision's sorting residuals to a conditioning receiver and
 * the shared disposal site. No conversion, product sale or recycle assumed.
 * All masses are annual wet tonnes unless labelled by a constituent.
 */
import {calculateCompostMix} from '../../../packages/core/src/compostMix.ts'
import {calculateLandfillCapacitySchedule} from '../../../packages/core/src/landfillCapacity.ts'
import {MRF_ELEMENTS} from '../../../packages/core/src/mrf.ts'
import {replayKernelProject} from '../../../packages/core/src/projectDependency.ts'
import {number,readRoute} from './routing.mjs'
import {residualSupply} from './flow.mjs'
import {waterStudy} from './tail_water.mjs'

const micro=x=>BigInt(Math.round(x*1e6))
const million=1000000n
const percent=100n*million
const divide=(x,y)=>x%y===0n?Number(x/y):Number(x)/Number(y)
const sum=values=>values.reduce((a,v)=>a+v,0n)
const check=(ok,code)=>{if(!ok)throw Error(code)}
const assertBalance=(x,y)=>check(Math.abs(x-y)<=Math.max(1e-12,1e-9*Math.max(x,y)),'componentBalance')

// Compare unrounded non-negative amounts on a shared integer scale. The
// inherited eight-epsilon guard applies only to equality at a constraint.
function margin(a,b){
  const d=a-b
  return ((d<0n?-d:d)<<49n)<=(a>b?a:b)?0n:d
}

function settings(t,flow){
  const fields='version kind source receiver gate names allowed excess reject bypass fallback spill start end days capacity moisture minCN maxCN distance fee specific tariff density cover reserve space water'.split(' ')
  check(t&&typeof t==='object'&&!Array.isArray(t)&&Object.keys(t).length===fields.length&&
    fields.every(k=>Object.hasOwn(t,k))&&t.version===1&&['synthetic','declared'].includes(t.kind),'fields')
  check(t.gate===flow.gate&&Array.isArray(t.names)&&t.names.length===flow.parts.length&&
    flow.parts.every((p,i)=>p.name===t.names[i]),'tailLink:gate')
  check(Array.isArray(t.allowed)&&t.allowed.length===flow.parts.length&&
    flow.parts.every((_,i)=>typeof t.allowed[i]==='boolean')&&t.allowed.some(Boolean),'allowed:allowed-0')
  for(const [k,max] of [['source',160],['receiver',60]]){
    const s=t[k]
    check(typeof s==='string'&&s&&s.trim()===s&&s.length<=max&&
      !/[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028-\u202e\u2066-\u2069]/u.test(s),'missing:'+k)
  }
  for(const k of ['fallback','spill'])check(['common','unresolved'].includes(t[k]),'missing:'+k)
  const a={start:number(t.start,'start',9999,1),end:number(t.end,'end',9999,1),days:number(t.days,'days',366,1)}
  const bounds={excess:100,reject:100,bypass:100,capacity:1e6,moisture:100,minCN:1e6,maxCN:1e6,
    distance:100000,fee:1e6,specific:1e6,tariff:1e6,density:100,cover:100,reserve:100,space:1e9}
  for(const [k,max] of Object.entries(bounds))a[k]=number(t[k],k,max)
  check(a.end>=a.start,'tailCalendar:end')
  check(a.minCN<=a.maxCN,'cnOrder:maxCN')
  check(a.density>0,'range:density')
  return a
}

// Water and dry solids sum to wet feed. Elemental composition and
// biodegradability are parallel partitions of the same dry mass.
function composition(p){
  const read=k=>micro(number(p[k],k,100))
  const water=read('water'),dry=percent-water
  const atoms=MRF_ELEMENTS.map(read),bio=read('bio')
  const dryShares=[...atoms,percent-sum(atoms),bio,percent-bio]
  return {water,carbon:dry*atoms[0],nitrogen:dry*atoms[3],carbonFraction:divide(atoms[0],percent),nitrogenFraction:divide(atoms[3],percent),
    factors:[percent,water,dry].map(v=>divide(v,percent)).concat(dryShares.map(v=>divide(v*dry,percent**2n))),
    weights:[percent,water,dry].map(v=>v*percent).concat(dryShares.map(v=>v*dry))}
}

function classify(year,requests,unit,materials,a){
  const load=sum(requests)
  const active=year>=a.start&&year<=a.end
  const limit=active?micro(a.capacity)*BigInt(a.days)*unit/million:0n
  // Express the same wet feed as dry constituents and their combined
  // intrinsic water. This avoids subtracting two nearly equal amounts
  // in the core when moisture approaches 100%. No added water is assumed.
  const amount=k=>sum(materials.map((m,i)=>m[k]*requests[i]))
  const carbon=amount('carbon'),nitrogen=amount('nitrogen'),water=amount('water')
  const mix=calculateCompostMix([
    ...materials.map((m,i)=>({
      name:'dry-'+i,wetMass:divide(requests[i]*(percent-m.water),unit*percent)/a.days,
      moistureFraction:0,carbonFraction:m.carbonFraction,nitrogenFraction:m.nitrogenFraction
    })),
    {name:'intrinsic-water',wetMass:divide(water,unit*percent)/a.days,moistureFraction:1,
      carbonFraction:0,nitrogenFraction:0}
  ])
  const moisture=load?divide(water,load*percent):null
  const cn=nitrogen?divide(carbon,nitrogen):null
  assertBalance(mix.totalWetMass*a.days,divide(load,unit))
  assertBalance(mix.totalWaterMass*a.days,divide(water,unit*percent))
  assertBalance(mix.totalCarbonMass*a.days,divide(carbon,unit*percent**2n))
  assertBalance(mix.totalNitrogenMass*a.days,divide(nitrogen,unit*percent**2n))
  const qualifies=nitrogen>0n&&margin(micro(a.moisture)*load,water)>=0n&&
    margin(carbon*million,micro(a.minCN)*nitrogen)>=0n&&margin(micro(a.maxCN)*nitrogen,carbon*million)>=0n
  const reason=!load?'empty':!active?'closed':!qualifies?'quality':margin(limit,load)<0n?'limit':'within'
  const taken=reason==='within'?load:reason==='limit'?limit:0n
  const rejected=reason==='quality'?load:0n
  return {reason,moisture,cn,load,taken,rejected,passed:load-taken-rejected,capacity:divide(limit,unit)}
}

function allocation(day,supply,materials,t,a){
  const unit=supply.unit*percent
  const fractions=[a.excess,a.reject,a.bypass].map(micro)
  const requests=supply.rows.map((row,i)=>t.allowed[i]?sum(row.map((x,j)=>x*fractions[j])):0n)
  const direct=supply.rows.map((row,i)=>sum(row)*percent-requests[i])
  const intake=classify(day.year,requests,unit,materials,a)
  const unmixed=sum(direct),residual=unmixed+intake.load
  const disposed=(t.fallback==='common'?unmixed:0n)+(t.spill==='common'?intake.passed+intake.rejected:0n)
  const common=supply.other*percent+disposed
  const open=supply.open*percent+residual-intake.taken-disposed
  return {unit,requests,direct,unmixed,residual,disposed,common,open,...intake}
}

// Rebuild unsimplified rational tonnes on demand for downstream inventory.
// The public ledger stays JSON-safe. No hidden state survives a recovery.
export function receiverBasis(doc,routing,flow,tail){
  const replay=replayKernelProject(doc)
  check(replay.status==='READY','tailLink:gate')
  const network=readRoute(routing),a=settings(tail,flow)
  const supply=residualSupply(doc.parameters.daysInYear.value,flow,network)
  const materials=flow.parts.map(composition)
  return replay.annual.map(({year,dailyGenerated:load})=>{
    const day={year,load}
    const split=allocation(day,supply(day),materials,tail,a)
    const {unit,requests,taken,common,open,disposed,residual}=split
    const denominator=(split.load||1n)*unit*percent**2n
    const bins=materials[0].weights.map((_,j)=>{
      const weight=sum(materials.map((m,i)=>m.weights[j]*requests[i]))
      return [weight*taken,denominator]
    })
    return {year,load,bins,common:[common,unit],unresolved:[open,unit],
      disposed:[disposed,unit],residual:[residual,unit]}
  })
}

function dispatch(day,line,supply,materials,t,a){
  supply.rows.forEach((row,i)=>row.forEach((x,j)=>assertBalance(divide(x,supply.unit),line.ledger[i][j+1])))
  const {unit,requests,direct,unmixed,residual,disposed,common,open,
    reason,moisture,cn,load,taken,rejected,passed,capacity}=allocation(day,supply,materials,t,a)
  const bins=Array.from({length:3},()=>Array(12).fill(0))
  const outlets=[t.fallback==='common'?1:2,0,t.spill==='common'?1:2,t.spill==='common'?1:2]
  const parts=requests.map((request,i)=>{
    const split=v=>load?divide(request*v,unit*load):0
    const row=[divide(direct[i],unit),split(taken),split(rejected),split(passed)]
    row.forEach((mass,j)=>materials[i].factors.forEach((factor,k)=>{bins[outlets[j]][k]+=mass*factor}))
    assertBalance(row.reduce((s,x)=>s+x,0),divide(sum(supply.rows[i]),supply.unit))
    return row
  })
  // Reconcile each constituent against the upstream residual bins only.
  for(let k=0;k<12;k++)assertBalance(bins[0][k]+bins[1][k]+bins[2][k],line.bins[1][k]+line.bins[2][k])
  return {unit,common,open,disposed,outputs:{
    reason,moisture,cn,parts,bins,capacity,residual:divide(residual,unit),direct:divide(unmixed,unit),
    requested:divide(load,unit),accepted:divide(taken,unit),refused:divide(rejected,unit),bypass:divide(passed,unit),
    common:divide(common,unit),unresolved:divide(open,unit)
  }}
}

function charges(day,line,days,network,gate,f,a,split){
  const {sites,rate,freight}=network
  let intake=0,haul=0
  day.sites.forEach((site,i)=>{
    const s=sites[i]
    intake+=site.input*days*(s.fee+s.km*freight)
    const residual=s===gate?divide(split.disposed,split.unit):site.residue*days
    haul+=residual*s.onward*freight
  })
  const {accepted,common}=split.outputs
  const disposal=common*rate
  const primary=line.received*(number(f.fee,'fee')+number(f.distance,'distance',100000)*freight)
  const secondary=accepted*(a.fee+a.distance*freight)
  const kwh=accepted*a.specific
  return {intake,haul,disposal,primary,secondary,kwh,power:kwh*a.tariff}
}

// Both priced cases have a complete disposition. Only the marginal cost of
// accepted tonnes changes. Compare the exact price difference before scaling.
function unitDelta(network,gate,a){
  const change=(micro(a.fee)-micro(network.rate))*million+
    (micro(a.distance)-micro(gate.onward))*micro(network.freight)+micro(a.specific)*micro(a.tariff)
  return divide(change,million**2n)
}

function landfill(rows,splits,a){
  const schedule=calculateLandfillCapacitySchedule(rows.map((y,i)=>({
    year:y.year,annualLandfill:splits[i].outputs.common,compactedDensity:a.density,coverFractionOfWasteVolume:a.cover/100
  })),{reserveFraction:a.reserve/100,availableAirspace:a.space})
  // The component weights are fixed. Annual denominators therefore differ
  // by powers of ten only. Align before accumulating to preserve tiny gaps.
  const unit=splits.reduce((scale,s)=>s.unit>scale?s.unit:scale,0n)
  const scale=unit*micro(a.density)*percent**2n
  const free=micro(a.space)*scale/million
  const required=mass=>mass*million*(percent+micro(a.cover))
  const remaining=volume=>divide(margin(free,volume),scale)
  let known=0n,open=0n
  return schedule.rows.map((entry,i)=>{
    const s=splits[i]
    check(unit%s.unit===0n,'fields')
    known+=s.common*(unit/s.unit)
    open+=s.open*(unit/s.unit)
    const design=percent+micro(a.reserve)
    const cumulative=divide(required(known)*percent,scale)
    assertBalance(cumulative,entry.cumulativeOccupiedVolume)
    return {waste:entry.wasteVolume,coverVolume:entry.coverVolume,occupied:entry.occupiedVolume,cumulative,
      remaining:remaining(required(known)*percent),designMargin:remaining(required(known)*design),
      stressMargin:remaining(required(known+open)*design),uncertain:open>0n}
  })
}

export function tailStudy(doc,routing,routeStudy,flow,flowStudy,tail){
  check(flow&&flowStudy&&routing&&routeStudy&&flowStudy.revision===doc.revision,'tailLink:gate')
  const a=settings(tail,flow)
  const network=readRoute(routing),gate=network.sites.find(s=>s.id===tail.gate&&s.mode==='sort')
  check(gate&&routeStudy.years.length===flowStudy.years.length,'tailLink:gate')
  const days=doc.parameters.daysInYear.value
  const materials=flow.parts.map(composition)
  const supply=residualSupply(days,flow,network)
  const splits=routeStudy.years.map((day,i)=>{
    const line=flowStudy.years[i]
    check(line.year===day.year,'tailLink:gate')
    return dispatch(day,line,supply(day),materials,tail,a)
  })
  const volumes=landfill(routeStudy.years,splits,a)
  const change=unitDelta(network,gate,a)
  const years=routeStudy.years.map((day,i)=>{
    const line=flowStudy.years[i],s=splits[i],site=volumes[i]
    const generated=day.load*days
    const {received,otherProducts}=line
    const {accepted,common,unresolved}=s.outputs
    assertBalance(generated,received+otherProducts+accepted+common+unresolved)
    const spare=divide(margin(micro(network.capacity)*BigInt(network.days)*s.unit/million,s.common),s.unit)
    const flags=day.limits.filter(id=>id!=='common')
    if(spare<0)flags.push('common')
    const status=flags.length?'over':site.remaining<0?'full':site.uncertain?'unresolved':generated?'ok':'empty'
    const cost=charges(day,line,days,network,gate,flow,a,s)
    const total=status==='ok'?cost.intake+cost.haul+cost.disposal+cost.primary+cost.secondary+cost.power:null
    const baseline=line.total
    const delta=total===null||baseline===null?null:accepted*change
    if(delta!==null)assertBalance(total+Math.max(0,-delta),baseline+Math.max(0,delta))
    return {year:day.year,generated,received,otherProducts,...s.outputs,...site,...cost,
      margin:spare,flags,status,total,baseline,delta}
  })
  const first=fn=>years.find(fn)?.year??null
  return {model:'residual-network-v1',revision:doc.revision,years,
    design:years.find(y=>y.year===flowStudy.design.year),firstOver:first(y=>y.flags.length),
    firstBypass:first(y=>y.bypass>0),firstFull:first(y=>y.remaining<0),firstReserve:first(y=>y.designMargin<0),
    firstUncertain:first(y=>y.unresolved>0),water:tail.water===null?null:waterStudy(tail.water,years)}
}
