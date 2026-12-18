/** A single sorter replaces the yield of one selected gate, never a second city feed. */
import {replayMaterialCharacterization} from '../../../packages/core/src/materialCharacterization.ts'
import {calculateMrf,MRF_MODEL_FINGERPRINT,MRF_ELEMENTS} from '../../../packages/core/src/mrf.ts'
import {number,readRoute,ratio} from './routing.mjs'

const elements=MRF_ELEMENTS
const keys=['wetMass','waterMass','dryMass',...elements,'uncharacterizedDryMass','biodegradableDryMass','remainingDryMass']
const micro=x=>BigInt(Math.round(x*1e6))
const sum=items=>items.reduce((a,x)=>a+x,0)
const check=(ok,tag)=>{if(!ok)throw Error(tag)}
const shape=(o,s)=>check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(' ')===s.split(' ').sort().join(' '),'fields')
const integerSum=a=>a.reduce((v,x)=>v+micro(x),0n)
function label(s,k,n){
  check(typeof s==='string'&&s.length<=n&&s.trim()===s&&s&&!/[\x00-\x1f\x7f\ud800-\udfff\u202a-\u202e\u2066-\u2069]/u.test(s),'missing:'+k)
  return s
}
function settings(f,config){
  shape(f,'version kind gate source speed hours availability receiver purity limit distance fee reject bypass excess target parts')
  check(f.version===1&&['synthetic','declared'].includes(f.kind),'fields')
  label(f.source,'source',160)
  label(f.receiver,'receiver',60)
  const index=config.sites.findIndex(x=>x.id===f.gate&&x.mode==='sort')
  check(index>=0,'flowGate:gate')
  for(const k of ['reject','bypass','excess'])check(['common','unresolved'].includes(f[k]),'missing:'+k)
  check(Array.isArray(f.parts)&&f.parts.length>=2&&f.parts.length<=8,'fields')
  const names=new Set()
  const parts=f.parts.map((v,i)=>{
    shape(v,'name share water pick bio C H O N S P')
    const name=label(v.name,i+'-name',48)
    const key=name.normalize('NFC').toLowerCase()
    check(!names.has(key),'duplicatePart:'+i+'-name')
    names.add(key)
    const c={name}
    for(const k of ['share','water','pick','bio',...elements])c[k]=number(v[k],i+'-'+k,100)
    check(integerSum(elements.map(k=>c[k]))<=100000000n,'elements:'+i+'-C')
    return c
  })
  check(integerSum(parts.map(c=>c.share))===100000000n,'composition:0-share')
  const target=parts.findIndex((_,i)=>String(i)===f.target)
  check(target>=0&&parts[target].share>0,'target:target')
  const input={parts,index,target}
  for(const [k,max] of Object.entries({speed:1e6,hours:24,availability:100,purity:100,limit:1e9,distance:100000,fee:1e6}))
    input[k]=number(f[k],k,max)
  // Exact wet purity threshold. A proportional bypass cancels in the ratio.
  const weights=parts.map(c=>micro(c.share)*micro(c.pick))
  input.meets=weights[target]*100000000n>=micro(input.purity)*weights.reduce((a,b)=>a+b,0n)
  return input
}
function feed(parts,gate,day,days){
  const stream='municipal.generated'
  const r=replayMaterialCharacterization({
    physical:{load:{kind:'stream',stream,share:gate.share/100},
      components:parts.map(c=>({name:c.name,fraction:c.share/100,moistureFraction:c.water/100}))},
    elemental:{reference:'C',components:parts.map(c=>({name:c.name,
      fractions:Object.fromEntries(elements.map(k=>[k,c[k]/100]))}))},
    biodegradability:{components:parts.map(c=>({name:c.name,biodegradableFraction:c.bio/100}))}
  },{[stream]:day.load})
  check(r.status==='READY','composition:0-share')
  return r.result.streams.map((v,i)=>{
    const {name,source,unit,scope,elementMasses,...amounts}=v
    const out={id:'c'+i,...Object.fromEntries(Object.entries(amounts).map(([k,x])=>[k,x*days])),
      elementMasses:Object.fromEntries(elements.map(k=>[k,elementMasses[k]*days]))}
    // Resolve small complements from the declared decimal fractions before
    // multiplying. Subtracting nearly equal wet and water masses can destroy
    // several significant digits of every subsequent dry-matter amount.
    const p=parts[i]
    const dry=out.wetMass*Number(100000000n-micro(p.water))/1e8
    check(Math.abs(out.dryMass-dry)<=8*Number.EPSILON*out.wetMass,'componentBalance')
    out.dryMass=dry
    for(const k of elements)out.elementMasses[k]=dry*p[k]/100
    out.uncharacterizedDryMass=dry*Number(100000000n-integerSum(elements.map(k=>p[k])))/1e8
    out.biodegradableDryMass=dry*p.bio/100
    out.remainingDryMass=dry*Number(100000000n-micro(p.bio))/1e8
    return out
  })
}
// Use the same decimal load and eight-epsilon equality guard as the routing ledger.
// One unit is 1/(load denominator * 10^36) t. The longest path multiplies
// availability, speed and hours (20 places) by share and pick (16 more).
function thresholds(day,days,f,c,a){
  const [load,den]=ratio(day.load),unit=den*10n**36n,percent=100000000n
  const year=load*10n**36n*BigInt(days)
  const at=s=>year*micro(s.share)/percent
  const gate=a.sites[c.index],input=at(gate)
  const rated=BigInt(gate.days)*micro(c.hours)*micro(c.speed)*micro(c.availability)*(unit/10n**20n)
  function margin(x,y){
    const d=x-y
    return ((d<0n?-d:d)<<49n)<=(x>y?x:y)?0n:d
  }
  const treated=margin(rated,input)<0n?rated:input
  const lot=c.parts.reduce((n,p)=>n+treated*micro(p.share)*micro(p.pick)/(percent*percent),0n)
  const cap=micro(c.limit)*(unit/1000000n)
  const overflow=c.meets&&margin(cap,lot)<0n
  const take=!c.meets?0n:overflow?cap:lot
  const other=a.sites.reduce((n,s)=>s===gate||s.mode==='unknown'?n:n+at(s)*(percent-micro(s.yield))/percent,0n)
  const disposal=(k,x)=>f[k]==='common'?x:0n
  const common=other+disposal('reject',treated-lot)+disposal('bypass',input-treated)+disposal('excess',lot-take)
  const capacity=micro(a.capacity)*BigInt(a.days)*(unit/1000000n)
  const divide=(x,y)=>y?Number(x)/Number(y):0
  return {overflow,take:divide(take,lot),refuse:divide(lot-take,lot),bypass:divide(input-treated,input),
    margin:divide(margin(capacity,common),unit),
    basis:{unit,input,treated,lot,take,other,year}}
}

// Preserve the exact wet shares at the handoff. Each year may have a
// different decimal load scale but the proportional lot weights are fixed.
// These integers are only needed for downstream capacity and quality checks.
export function residualSupply(days,flow,config){
  const c=settings(flow,config)
  const percent=100000000n
  const shares=c.parts.map(p=>micro(p.share))
  const weights=c.parts.map((p,i)=>shares[i]*micro(p.pick))
  const scale=weights.reduce((a,x)=>a+x,0n)||1n
  const unknown=integerSum(config.sites.filter(s=>s.mode==='unknown').map(s=>s.share))
  return day=>{
    const {unit,input,treated,lot,take,other,year}=thresholds(day,days,flow,c,config).basis
    // Residual columns follow ledger order, excluding accepted product.
    const rows=shares.map((share,i)=>[
      (lot-take)*weights[i],
      (treated*share/percent-treated*weights[i]/percent/percent)*scale,
      (input-treated)*share/percent*scale
    ])
    return {unit:unit*scale,rows,other:other*scale,open:year*unknown/percent*scale}
  }
}
function year(day,days,f,c,a){
  const gate=a.sites[c.index],site=day.sites[c.index]
  const components=feed(c.parts,gate,day,days)
  const alloc=take=>components.map(({id},i)=>({componentId:id,fraction:take?c.parts[i].pick/100:0}))
  const result=calculateMrf({periodDays:gate.days,components,stages:[{
    id:gate.id,capacityTonnesPerHour:c.speed,operatingHours:gate.days*c.hours,availabilityFraction:c.availability/100,
    products:[{id:'lot',targetComponentIds:['c'+c.target],allocations:alloc(true)}],
    otherOutflow:{id:'none',allocations:alloc(false)}
  }]})
  const stage=result.stages[0],lot=stage.products[0]
  const gross=lot.totals.wetMass
  const qualified=gross>0&&c.meets
  const cut=thresholds(day,days,f,c,a)
  const outlet=['receiver',f.excess,f.reject,f.bypass]
  const bins=Array.from({length:3},()=>keys.map(()=>0))
  const ledger=c.parts.map((part,i)=>{
    const product=lot.components[i],reject=stage.rejectComponents[i]
    const vector=x=>keys.map(k=>x[k]??x.elementMasses[k])
    const keep=Number(100000000n-micro(part.pick))/1e8
    const remainder=vector(reject)
    const stable=vector(stage.processedComponents[i]).map((x,k)=>{
      const mass=x*keep
      check(Math.abs(mass-remainder[k])<=8*Number.EPSILON*x,'componentBalance')
      return mass
    })
    const split=[vector(product).map(x=>x*cut.take),vector(product).map(x=>x*cut.refuse),
      stable,vector(components[i]).map(x=>x*cut.bypass)]
    for(const [j,v] of split.entries()){
      const bin=bins[['receiver','common','unresolved'].indexOf(outlet[j])]
      v.forEach((x,k)=>{bin[k]+=x})
    }
    vector(components[i]).forEach((x,k)=>check(Math.abs(x-sum(split.map(v=>v[k])))<=Math.max(1e-12,1e-9*x),'componentBalance'))
    return split.map(v=>v[0])
  })
  const [received,disposed,open]=bins.map(v=>v[0])
  const other=day.sites.filter(x=>x!==site)
  const otherProducts=sum(other.map(x=>x.product*days))
  const common=disposed+sum(other.map(x=>x.residue*days))
  const unresolved=open+sum(other.map(x=>x.unknown*days))
  const residual=day.load*days-(common+unresolved+received+otherProducts)
  check(Math.abs(residual)<=Math.max(1e-12,1e-9*day.load*days),'cityBalance')
  const margin=cut.margin
  const flags=day.limits.filter(id=>id!=='common')
  if(margin<0)flags.push('common')
  const status=flags.length?'over':unresolved?'unresolved':day.load?'ok':'empty'
  // Gate fee covers intake including bypass. No sale, secondary treatment or storage credit.
  let total=null
  if(status==='ok'){
    const intake=sum(day.sites.map((x,i)=>x.input*days*(a.sites[i].fee+a.sites[i].km*a.freight)))
    const haul=sum(day.sites.map((x,i)=>i===c.index?0:x.residue*days*a.sites[i].onward))*a.freight
    total=intake+haul+disposed*gate.onward*a.freight+common*a.rate+received*(c.fee+c.distance*a.freight)
  }
  return {year:day.year,feed:site.input*days,capacity:stage.capacityWetMass,gross,
    purity:lot.purityFraction,recovery:lot.targetRecoveryFraction,received,disposed,open,
    bypass:sum(ledger.map(x=>x[3])),reject:sum(ledger.map(x=>x[2])),excess:sum(ledger.map(x=>x[1])),
    disposition:!gross?'empty':!qualified?'quality':cut.overflow?'limit':'within',
    common,margin,unresolved,otherProducts,flags,status,total,baseline:day.total,ledger,bins,residual}
}
export function flowStudy(doc,routing,study,f){
  check(routing&&study,'flowGate:gate')
  const a=readRoute(routing),c=settings(f,a)
  const years=study.years.map(y=>year(y,doc.parameters.daysInYear.value,f,c,a))
  const first=fn=>years.find(fn)?.year??null
  return {model:'city-sorter-v1',fingerprint:MRF_MODEL_FINGERPRINT,revision:doc.revision,
    years,design:years.find(y=>y.year===study.design.year),
    firstBypass:first(y=>y.bypass>0),firstBlocked:first(y=>['over','unresolved'].includes(y.status)),
    firstExcess:first(y=>y.excess>0)}
}
