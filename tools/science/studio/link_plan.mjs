/** Annual shared receiver. Persist only declarations. Integer grams keep threshold decisions exact.
 * This is a scenario inside a city, never an additive feed to the detailed plant simulation. */
export const schema='oe-shared-receiver/1'
const fail=(ok,why)=>{if(!ok)throw new Error(why)}
function fields(obj,keys){
  fail(obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).sort().join(' ')===(keys.split(' ').sort().join(' '))&&
    Object.keys(obj).length===keys.split(' ').length&&keys.split(' ').every(k=>Object.hasOwn(obj,k)),'shape')
}
const label=x=>typeof x==='string'&&x.trim().length>0&&x.length<=100&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(x)
function decimal(s,d,field){
  fail(typeof s==='string'&&s.length<=17&&/^(0|[1-9][0-9]{0,8})(?:[,.][0-9]+)?$/.test(s)&&!/\s/.test(s),field)
  const [a,b='']=s.split(/[.,]/)
  fail(b.length<=d,field)
  return BigInt(a+b.padEnd(d,'0'))
}
export function draft(year,basis,sample=false){
  const v=x=>sample?x:''
  return {schema,year,basis,days:v('300'),origin:sample?'SYNTHETIC':'ASSUMPTION',source:v('OE · S1'),
    capacity:v('500'),unit:'t/y',rate:v('38'),alternative:v('60'),receiver:{id:'R',input:'in',name:v('R-01')},
    outputs:['A','B'].map((id,i)=>({id,port:'out',process:'declared-transfer/1',name:v(id+'-01'),
      value:v(i?'250':'1000'),unit:i?'t/y':'kg/d',offer:v(i?'250':'300')})),edges:[]}
}
export const dual='oe-shared-receiver/2'
export function addReceiver(plan){
  fail(plan.schema===schema&&!Object.hasOwn(plan,'secondary'),'version')
  return {...structuredClone(plan),schema:dual,secondary:{id:'S',input:'in',name:'',capacity:'',rate:'',offers:{A:'',B:''}}}
}
export function removeReceiver(plan){
  fail(plan.schema===dual,'version')
  const {secondary,...base}=structuredClone(plan)
  return {...base,schema,edges:base.edges.filter(e=>e.to!=='S')}
}
export const edge=(id,to='R')=>({id:id+'-'+to,from:id,output:'out',to,input:'in'})
export const rejectEdge=()=>({id:'R-A',from:'R',output:'reject',to:'A',input:'return'})
// Edge membership follows reachability, including returns. No convergence flags are read.
function topology(edges,two){
  fail(Array.isArray(edges)&&edges.length<=(two?5:3),'edges')
  const ids=new Set()
  for(const e of edges){
    fields(e,'id from output to input')
    if(e.from!=='R')fail(e.to==='R'||(two&&e.to==='S'),'port')
    const expected=e.from==='R'?rejectEdge():edge(e.from,e.to)
    fail(['A','B','R'].includes(e.from)&&Object.keys(expected).every(k=>e[k]===expected[k]),'port')
    fail(!ids.has(e.id),'double')
    ids.add(e.id)
  }
  const reaches=(node,goal,seen)=>{if(node===goal)return true
    if(seen.has(node))return false
    seen.add(node)
    return edges.some(e=>e.from===node&&reaches(e.to,goal,seen))}
  return edges.filter(e=>reaches(e.to,e.from,new Set())).map(e=>e.id).sort()
}
export function evaluate(plan,context){
  const two=plan?.schema===dual
  fields(plan,'schema year basis days origin source capacity unit rate alternative receiver outputs edges'+(two?' secondary':''))
  fail((two||plan.schema===schema)&&plan.unit==='t/y'&&typeof plan.basis==='string'&&/^[a-f0-9]{64}$/.test(plan.basis),'version')
  fail(Number.isInteger(plan.year)&&plan.year>=1&&plan.year<=9999,'year')
  fields(plan.receiver,'id input name')
  fail(plan.receiver.id==='R'&&plan.receiver.input==='in'&&label(plan.receiver.name),'receiver')
  fail(['SYNTHETIC','ASSUMPTION'].includes(plan.origin)&&label(plan.source),'source')
  const days=decimal(plan.days,0,'days')
  fail(days>0n&&days<=366n,'days')
  const cap=decimal(plan.capacity,6,'capacity'), fee=decimal(plan.rate,2,'rate'), alt=decimal(plan.alternative,2,'alternative')
  fail(Array.isArray(plan.outputs)&&plan.outputs.length===2,'shape')
  const cycles=topology(plan.edges,two)
  const names=[plan.receiver.name]
  let capS=0n,feeS=0n,offeredS=0n
  if(two){
    const s=plan.secondary
    fields(s,'id input name capacity rate offers')
    fields(s.offers,'A B')
    fail(s.id==='S'&&s.input==='in'&&label(s.name),'receiverS')
    names.push(s.name)
    capS=decimal(s.capacity,6,'capacityS')
    feeS=decimal(s.rate,2,'rateS')
  }
  let offered=0n,available=0n
  const parts=plan.outputs.map((p,i)=>{
    fields(p,'id port process name value unit offer')
    fail(p.id===['A','B'][i]&&p.port==='out'&&p.process==='declared-transfer/1'&&label(p.name),'node')
    fail(['kg/d','t/y'].includes(p.unit),'unit')
    const g=p.unit==='t/y'?decimal(p.value,6,'value'):decimal(p.value,3,'value')*days
    const request=decimal(p.offer,6,'offer')
    names.push(p.name)
    const linked=plan.edges.some(e=>e.from===p.id&&e.to==='R')
    fail(g<=999999999999999n&&request<=g&&(!linked||request>0n),'quantity')
    const assigned=linked?request:0n
    const linkedS=two&&plan.edges.some(e=>e.from===p.id&&e.to==='S')
    const raw=two?plan.secondary.offers[p.id]:''
    // An empty, disconnected offer is inactive. A connected port always requires a declaration.
    const q=raw===''&&!linkedS?0n:decimal(raw,6,'offerS'+p.id)
    const second=linkedS?q:0n
    fail(!linkedS||second>0n,'offerS'+p.id)
    fail(q<=g&&assigned+second<=g,'split'+p.id)
    offered+=assigned; offeredS+=second; available+=g
    return {id:p.id,linked,tonnes:Number(g)/1e6,assigned:Number(assigned)/1e6,
      ...(two?{linkedS,second:Number(second)/1e6}:{}),other:Number(g-assigned-second)/1e6}
  })
  fail(new Set(names.map(x=>x.trim().toLowerCase())).size===names.length,'node')
  const stale=context.basis!==plan.basis||context.year!==plan.year
  const closed=cycles.length>0
  const over=offered>cap?offered-cap:0n
  const overS=offeredS>capS?offeredS-capS:0n
  const cost=(g,s=0n)=>{const value=g*fee+s*feeS+(available-g-s)*alt
    // Round only after summing all routes in gram-cents.
    const cents=(value+500000n)/1000000n
    fail(cents<=9007199254740991n,'rate')
    return Number(cents)/100}
  const reason=closed?'cycle':plan.edges.some(e=>e.from==='R')?'reject':
    stale?'stale':Number(days)>context.days?'days':Number(available)/1e6>context.generated?'supply':
    offered+offeredS===0n?'connect':over?'over':overS?'overS':two&&!offeredS?'connectS':''
  const revision=context.revision
  return {revision,year:plan.year,parts,capacity:Number(cap)/1e6,assigned:Number(offered)/1e6,
    ...(two?{secondary:{assigned:Number(offeredS)/1e6,capacity:Number(capS)/1e6,excess:Number(overS)/1e6}}:{}),
    other:Number(available-offered-offeredS)/1e6,totalOutput:Number(available)/1e6,
    excess:Number(over)/1e6,reason,cycle:{revision,edges:cycles,convergence:closed?'UNSUPPORTED':'NOT_REQUIRED'},
    costs:reason?null:{alternative:cost(0n),selection:cost(offered,offeredS)}}
}
/** Expand a feasible allocation to V1 at the declared common calendar.
 * Unassigned outputs are allocated to the explicit other destination, never discarded. */
export function toDaily(plan,r){
  fail(r.reason===''&&r.costs,'blocked')
  const source={kind:plan.origin,citation:plan.source}
  const q=n=>n*1000/Number(plan.days)
  const node=(id,kind,amount,limit,outputs)=>({id,kind,externalKgPerDay:amount,externalStreamId:id==='city'?'street':null,
    externalSource:id==='city'?source:null,maxIncomingKgPerDay:limit,capacitySource:limit===null?null:source,outputs,source})
  const port=(id,t)=>({id,kgPerDay:q(t)})
  const nodes=[node('city','source',q(r.totalOutput),null,r.parts.map(p=>port(p.id,p.tonnes)))]
  const routes=[]
  const link=(fromNode,fromPort,toNode,t)=>routes.push({fromNode,fromPort,toNode,kgPerDay:q(t)})
  for(const p of r.parts){
    nodes.push(node(p.id,'facility',0,null,[port('out',p.tonnes)]))
    link('city',p.id,p.id,p.tonnes)
    if(p.linked)link(p.id,'out','R',p.assigned)
    if(p.linkedS)link(p.id,'out','S',p.second)
    if(p.other||(!p.linked&&!p.linkedS))link(p.id,'out','other',p.other)
  }
  // The exact annual comparison above owns the limit. Sum once in the same order as V1 at equality.
  const limit=r.assigned===r.capacity?r.parts.reduce((s,p)=>s+q(p.assigned),0):q(r.capacity)
  // V1 rejects a receiver with no incoming route. Preserve its declaration in the plan only.
  if(r.assigned)nodes.push(node('R','facility',0,limit,[port('received',r.assigned)]))
  nodes.push(node('end','sink',0,null,[]))
  if(routes.some(x=>x.toNode==='other'))nodes.push(node('other','sink',0,null,[]))
  if(r.assigned)link('R','received','end',r.assigned)
  if(r.secondary){
    const s=r.secondary
    const limitS=s.assigned===s.capacity?r.parts.reduce((v,p)=>v+q(p.second),0):q(s.capacity)
    nodes.push(node('S','facility',0,limitS,[port('received',s.assigned)]))
    link('S','received','end',s.assigned)
  }
  return {schemaVersion:'openenviro-facility-network-v1',nodes,routes}
}
