/** Declared mixed wet feed only. Keep component routes and grid studies separate. */
import {parseCanonicalEngineeringNumber as decimal} from '../../../packages/core/src/localizedNumber.ts'
import {FACILITY_NETWORK_VERSION,validateFacilityNetwork} from '../../../packages/core/src/facilityNetwork.ts'

function requireInput(ok,message){
  if(!ok)throw Error(message)
}
function exact(x,keys){
  requireInput(x&&typeof x==='object'&&!Array.isArray(x)&&
    Object.keys(x).length===keys.split(' ').length&&keys.split(' ').every(k=>Object.hasOwn(x,k)),'fields')
}
function number(x,key,max=1e6,min=0){
  requireInput(typeof x==='string'&&x.trim(),'missing:'+key)
  const s=x.trim().replace(',','.')
  const n=decimal(s)
  // Fixed decimal precision keeps both percentage endpoints and the allocation
  // sum exact as integers in millionths of a percentage point.
  requireInput(x.length<=32&&x===x.trim()&&/^(?:\d{1,7}(?:\.\d{1,6})?|\.\d{1,6})$/.test(s)
    &&Number.isFinite(n),'precision:'+key)
  requireInput(n>=min&&n<=max&&(!min||Number.isInteger(n)),'range:'+key)
  return n
}
function readRoute(r){
  exact(r,'capacity days freight kind priceYear rate sites source version')
  requireInput(r.version===1&&['declared','synthetic'].includes(r.kind),'fields')
  requireInput(typeof r.source==='string'&&r.source.trim()&&r.source.length<=160&&
    !/[\x00-\x1f\x7f\ud800-\udfff]/u.test(r.source),'missing:source')
  requireInput(Array.isArray(r.sites)&&r.sites.length>=3&&r.sites.length<=6,'fields')
  requireInput(typeof r.priceYear==='string'&&/^[0-9]{1,4}$/.test(r.priceYear),'range:priceYear')
  const sites=r.sites.map((s,i)=>{
    exact(s,'capacity days fee km mode onward share yield')
    const id='ABCDEF'[i]
    const read=(k,max,min)=>number(s[k],id+'-'+k,max,min)
    requireInput(['sort','transfer','unknown','reject'].includes(s.mode),'missing:'+id+'-mode')
    const share=read('share',100)
    if(s.mode==='reject')requireInput(!share,'material:'+id+'-mode')
    requireInput(s.mode==='sort'||s.yield==='','range:'+id+'-yield')
    const onward=['sort','transfer'].includes(s.mode)
    requireInput(onward||s.onward==='','range:'+id+'-onward')
    return {id,share,mode:s.mode,days:read('days',366,1),capacity:read('capacity'),
      fee:read('fee'),km:read('km',100000),onward:onward?read('onward',100000):0,
      yield:s.mode==='sort'?read('yield',100):0}
  })
  requireInput(sites.reduce((n,s)=>n+Math.round(s.share*1e6),0)===100000000,'shares:A-share')
  return {sites,days:number(r.days,'days',366,1),capacity:number(r.capacity,'capacity'),
    rate:number(r.rate,'rate'),freight:number(r.freight,'freight'),
    priceYear:number(r.priceYear,'priceYear',9999,1)}
}

// A blocked year still has a complete demand ledger. Only feasible years
// carry rated capacities in the core graph. Never substitute delivered mass.
function checkLedger(day,config,days,source,city){
  const nodes=[],routes=[]
  const port=(id,t)=>({id,kgPerDay:t*1000})
  function node(id,kind,outputs=[],capacity=null){
    const inlet=kind==='source'
    nodes.push({id,kind,outputs,source,externalKgPerDay:inlet?day.load*1000:0,
      externalStreamId:inlet?'generated':null,externalSource:inlet?city:null,
      maxIncomingKgPerDay:capacity,capacitySource:capacity===null?null:source})
  }
  const edge=(fromNode,fromPort,toNode,t)=>routes.push({fromNode,fromPort,toNode,kgPerDay:t*1000})
  const limit=s=>day.status==='ok'?s.capacity*s.days/days*1000:null
  node('city','source',[port('mixed',day.load)])
  for(const [i,row] of day.sites.entries()){
    const {id,input,product,residue,unknown}=row
    node(id,'facility',[port('product',product),port('residue',residue),port('unknown',unknown)],limit(config.sites[i]))
    edge('city','mixed',id,input)
    edge(id,'product','product',product)
    edge(id,'residue','common',residue)
    edge(id,'unknown','unresolved',unknown)
  }
  node('common','facility',[port('out',day.residue)],limit(config))
  edge('common','out','disposal',day.residue)
  for(const id of ['product','unresolved','disposal'])node(id,'sink')
  return validateFacilityNetwork({schemaVersion:FACILITY_NETWORK_VERSION,nodes,routes})
}
function operating(amount,days,s){
  const demand=amount*days/s.days
  // Guard only floating-point noise at a mathematical equality.
  const difference=s.capacity-demand
  const margin=Math.abs(difference)<=8*Number.EPSILON*Math.max(demand,s.capacity)?0:difference
  return {demand,margin}
}
function annual(row,config,days,source,city){
  const load=row.dailyGenerated
  requireInput(!load||load>=1e-9&&load<=1e6,'domain:baseWasteRate')
  const sites=config.sites.map(s=>{
    const input=load*s.share/100
    const unknown=s.mode==='unknown'?input:0
    const product=input*s.yield/100
    const residue=s.mode==='unknown'?0:input*(100000000-Math.round(s.yield*1e6))/100000000
    const processing=input*s.fee*days
    const haul=(input*s.km+residue*s.onward)*config.freight*days
    return {id:s.id,input,...operating(input,days,s),product,residue,unknown,processing,haul}
  })
  const sum=k=>sites.reduce((n,r)=>n+r[k],0)
  const product=sum('product'),residue=sum('residue'),unknown=sum('unknown')
  const common=operating(residue,days,config)
  const limits=sites.filter(x=>x.margin<0).map(x=>x.id)
  if(common.margin<0)limits.push('common')
  const status=limits.length?'over':unknown?'unresolved':load?'ok':'empty'
  const price=status==='ok'
  const disposal=price?residue*config.rate*days:null
  const total=price?disposal+sum('processing')+sum('haul'):null
  if(!price)for(const site of sites)site.processing=site.haul=null
  const day={year:row.year,load,sites,product,residue,unknown,common,limits,status,disposal,total}
  const ledger=checkLedger(day,config,days,source,city)
  return {...day,balanceKg:ledger.residualKgPerDay}
}
export function routeStudy(doc,run,route){
  const config=readRoute(route)
  const days=doc.parameters.daysInYear.value
  const source={kind:route.kind==='synthetic'?'SYNTHETIC':'ASSUMPTION',citation:route.source}
  const city={kind:Object.values(doc.parameters).some(x=>x.source==='synthetic')?'SYNTHETIC':'ASSUMPTION',
    citation:doc.id+' r'+doc.revision+' · '+doc.model.id}
  const years=run.annual.map(x=>annual(x,config,days,source,city))
  return {model:'mixed-routing-v1',network:FACILITY_NETWORK_VERSION,years,
    firstLimit:years.find(x=>x.limits.length)?.year??null,
    design:years.find(x=>x.year===doc.parameters.designYear.value)}
}
