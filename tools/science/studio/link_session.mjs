import {addReceiver,draft,dual,edge,rejectEdge} from './link_plan.mjs'

// A bounded, tab-scoped input buffer. Never store a calculation, ticket or approved history.
export function readDraft(raw,ctx){
  if(!raw||raw.length>16384)return
  try{
    const candidate=JSON.parse(raw)
    const base=draft(ctx.year,ctx.basis)
    const model=candidate.schema===dual?addReceiver(base):base
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
    function match(value,spec){
      if(typeof spec==='string')return spec===''?typeof value==='string'&&value.length<=256&&!/[\u0000-\u001f\u007f]/.test(value):value===spec
      if(typeof spec==='number')return value===spec
      return !!value&&typeof value==='object'&&Array.isArray(value)===Array.isArray(spec)&&
        same(Object.keys(value).sort(),Object.keys(spec).sort())&&Object.keys(spec).every(k=>match(value[k],spec[k]))
    }
    if(!['ASSUMPTION','SYNTHETIC'].includes(candidate.origin))return
    model.origin=candidate.origin
    for(const [i,p] of model.outputs.entries()){
      const unit=candidate.outputs[i].unit
      if(!['kg/d','t/y'].includes(unit))return
      p.unit=unit
    }
    const ports=[edge('A'),edge('B'),rejectEdge()]
    if(model.secondary)ports.push(edge('A','S'),edge('B','S'))
    if(!Array.isArray(candidate.edges)||candidate.edges.length>ports.length)return
    const ids=new Set()
    for(const e of candidate.edges){
      const expected=ports.find(p=>p.id===e.id)
      if(!expected||ids.has(e.id))return
      ids.add(e.id);model.edges.push(expected)
    }
    if(match(candidate,model))return candidate
  }catch{/* Ignore untrusted storage. The city owner remains authoritative. */}
}

export function draftJournal(storage){
  const memory=new Map(),volatile=new Set()
  const slot=id=>'oe-link-draft/1/'+id
  let id,previous,next,last,typing=''
  function retrieve(name,ctx){
    const known=memory.get(name)
    if(known)return known
    try{return readDraft(storage().getItem(slot(name)),ctx)}catch{return undefined}
  }
  function clear(){
    memory.delete(id);volatile.delete(id);last=null
    try{storage().removeItem(slot(id))}catch{/* In-memory mode. */}
  }
  function save(plan){
    last=structuredClone(plan)
    memory.set(id,last);volatile.add(id)
    try{
      const raw=JSON.stringify(last)
      storage().removeItem(slot(id))
      if(!readDraft(raw,{year:plan.year,basis:plan.basis}))return false
      storage().setItem(slot(id),raw);volatile.delete(id)
      return true
    }catch{return false}
  }
  return {
    retrieve,clear,stored(){return !volatile.has(id)},
    open(name,ctx,initial){
      if(id===name&&last&&memory.has(id))return structuredClone(last)
      id=name;previous=[];next=[];typing=''
      const buffer=retrieve(id,ctx)
      if(buffer)memory.set(id,buffer)
      last=structuredClone(buffer||initial)
      return structuredClone(last)
    },
    edit(plan,field=''){
      if(JSON.stringify(last)===JSON.stringify(plan))return
      if(!field||field!==typing){
        previous.push(last)
        if(previous.length>32)previous.shift()
      }
      typing=field;next=[]
      return save(plan)
    },
    split(){typing=''},
    has(name){return memory.has(name)},
    available(back){return !!(back?previous:next)?.length},
    move(back){
      const from=back?previous:next,to=back?next:previous
      if(!from.length)return
      to.push(last);typing=''
      const plan=from.pop()
      return {plan:structuredClone(plan),saved:save(plan)}
    }
  }
}

// Move precisely one route. Never silently replace another connected or declared offer.
export function redirect(plan,k,to){
  if(!plan.secondary||!['A','B'].includes(k)||!['R','S'].includes(to))return
  const old=to==='S'?'R':'S',i=plan.edges.findIndex(e=>e.id===k+'-'+old)
  if(i<0||plan.edges.some(e=>e.id===k+'-'+to))return
  const source=plan.outputs.find(p=>p.id===k),secondary=plan.secondary.offers
  const [value,target]=to==='S'?[source.offer,secondary[k]]:[secondary[k],source.offer]
  if(!value||(target!==''&&target!==value))return
  const next=structuredClone(plan)
  next.edges[i]=edge(k,to)
  if(to==='S')next.secondary.offers[k]=value
  else next.outputs.find(p=>p.id===k).offer=value
  return next
}
