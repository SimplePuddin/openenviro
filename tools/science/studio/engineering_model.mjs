/** Projections of CityDesk inputs, computed studies and the active tab's draft.
 * The displayed calendar and reachability never become input to the solver. */
import {canonical,inspect,isMap,empty,facility,route} from './facility_map.mjs'

export function calendar(v){
  // Match by year. Study horizons can differ and missing quantities stay null.
  const index=study=>new Map((study?.years??[]).map(y=>[y.year,y]))
  const rows=[v.routeStudy,v.flowStudy,v.tailStudy,v.plantStudy].map(index)
  const mass=n=>Number.isFinite(n)?n:null
  return v.series.map(([year,generated])=>{
    const [route,flow,tail,plant]=rows.map(s=>s.get(year))
    const warnings=[]
    for(const [area,record] of Object.entries({route,flow,tail,plant})){
      if(!record)continue
      if(record.status!=='ok'||record.limits?.length||record.flags?.length||record.uncertain)
        warnings.push({area,kind:'review',amount:null})
      for(const k of ['bypass','unresolved','overflow']){
        if(Number.isFinite(record[k])&&record[k]>0)warnings.push({area,kind:k,amount:record[k]})
      }
    }
    return {year,generated:mass(generated),load:mass(route?.load),feed:mass(flow?.feed),
      accepted:mass(tail?.accepted),compost:mass(plant?.feed),product:mass(plant?.product),
      design:year===v.linkContext.year,warnings}
  })
}

export function allocation(v,draft){
  const ctx=v.linkContext
  const prior=isMap(v.links)?v.links:null
  const changed=!!draft&&(!prior||canonical(draft)!==canonical(prior))
  const plan=changed?draft:prior
  if(!plan)return null
  const r=inspect(plan,ctx)
  const original=prior&&!v.linkReport?.reason?inspect(prior,ctx):null
  const previous=original&&!original.reason?original:null
  const comparable=!!(changed&&previous&&!r.reason&&prior.year===plan.year)
  const stations=plan.nodes.filter(n=>n.role!=='source').map(n=>{
    const row=r.rows[n.id]
    // Letter codes can be reused. Show station deltas only with stable identity.
    const same=comparable&&prior.nodes.some(m=>m.id===n.id&&m.name===n.name&&m.role===n.role&&m.material===n.material)
    const usable=!r.reason
    return {id:n.id,name:n.name,material:n.material,role:n.role,
      input:usable?row.input:null,limit:usable?row.limit:null,
      spare:usable?row.limit-row.input:null,
      delta:same?row.input-previous.rows[n.id].input:null}
  })
  return {changed,comparable,stations,plan,reason:r.reason,issues:r.issues,year:plan.year,
    current:r.reason?null:{total:r.total,cents:r.cents},
    prior:previous?{total:previous.total,cents:previous.cents}:null,
    delta:comparable?{total:r.total-previous.total,cents:r.cents-previous.cents}:null}
}

// Structural reachability only. A path through a separator is not proof of
// material origin. Summing quantities on consecutive edges would double count.
export function traceRoutes(p,anchor,scope='all',material='',query='',translate=x=>x){
  const nodes=new Map(p.nodes.map(n=>[n.id,n]))
  const reached=new Set([anchor])
  const reverse=scope==='up',walk=reverse||scope==='down'
  if(walk){
    for(const id of reached)for(const e of p.edges){
      if((reverse?e.to:e.from)===id)reached.add(reverse?e.from:e.to)
    }
  }
  const fold=s=>s.toLowerCase().replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  const terms=fold(query.trim()).split(/\s+/)
  const found=[]
  for(const [i,e] of p.edges.entries()){
    if(walk&&!reached.has(reverse?e.to:e.from))continue
    if(scope==='direct'&&e.from!==anchor&&e.to!==anchor)continue
    const a=nodes.get(e.from),b=nodes.get(e.to),type=e.output==='out'?a.material:e.output
    if(material&&type!==material)continue
    const fields=fold([a.id,b.id,a.id+'-'+b.id,a.name,b.name,translate(type)].join(' '))
    if(terms.every(t=>fields.includes(t)))found.push(i)
  }
  return found
}

export function denseExample(ctx){
  const p={...empty(ctx),origin:'SYNTHETIC',source:'OE · 24 / 64 · '+ctx.year,days:String(Math.min(ctx.days,300))}
  const ids='ABCDEFGHIJKLMNOPQRSTUVWX'
  for(const [i,id] of [...ids].entries()){
    const role=['source','transfer','receiver'][Math.floor(i/8)]
    p.nodes.push(facility(id,role,'dry','OE '+id,'8',String(i-15)))
    if(i<16)for(let j=0;j<4;j++)p.edges.push(route(id,ids[8*(Math.floor(i/8)+1)+(i+j)%8],'2'))
  }
  return p
}
