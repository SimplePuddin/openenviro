import assert from 'node:assert/strict'
import {calendar,allocation,traceRoutes,denseExample} from './engineering_model.mjs'
import {ribbons} from './flow_balance.mjs'
import {inspect,separationExample,convertSupply} from './facility_map.mjs'
import {layout} from './facility_scene.js'
import {routeGeometry} from './facility_paths.mjs'

export function engineeringCases(){
  const ctx={basis:'b'.repeat(64),studyBasis:'c'.repeat(64),year:2031,days:365,revision:2,generated:36500}
  const approved=separationExample(ctx)
  const source=approved.nodes[0]
  assert.deepEqual(convertSupply(source,'300'),{value:'300',unit:'t/y'})
  assert.deepEqual(convertSupply({...source,value:'300',unit:'t/y'},'300'),{unit:'kg/d',value:'1000'})
  assert.equal(convertSupply({...source,value:'300,000001',unit:'t/y'},'300'),null)
  assert.equal(convertSupply({...source,value:'1e3'},'300'),null)
  assert.equal(convertSupply({...source,feedRef:'flow.feed'},'300'),null)
  for(const candidate of [approved,denseExample(ctx)]){
    const model=ribbons(candidate,ctx)
    assert.equal(model.flows.length,candidate.edges.length)
    for(const f of model.flows){
      assert.ok(f.parts.every(e=>e.to.rank===e.from.rank+1))
      assert.match(f.d,/^M[0-9.e+ -]+C/)
      assert.ok(!/NaN|Infinity/.test(f.d))
      assert.ok(Math.abs(f.thickness*model.total-230*f.grams)<.0001)
    }
    for(const n of model.nodes)for(const side of ['ins','outs']){
      if(n[side].length)assert.equal(n[side].reduce((sum,e)=>sum+e.grams,0),n.grams)
    }
  }
  assert.equal(ribbons(approved,ctx).flows[5].parts.length,2)
  assert.equal(ribbons(approved,{...ctx,year:2032}).flows.length,0)
  const missing=structuredClone(approved)
  missing.edges[3].tonnes='149,999999'
  assert.equal(ribbons(missing,ctx).flows.length,0)
  const v={linkContext:ctx,series:[[2031,36500],[2032,37000],[2033,38000]],links:approved,
    linkReport:inspect(approved,ctx),
    routeStudy:{years:[{year:2032,load:110,status:'ok',limits:[]},{year:2031,load:100,status:'ok',limits:[]}]},
    flowStudy:{years:[{year:2031,feed:12000,status:'ok',bypass:315},{year:2033,feed:0,status:'ok',bypass:0}]},
    tailStudy:{years:[{year:2031,accepted:90,status:'ok',flags:['limit'],unresolved:15}]},
    plantStudy:{years:[{year:2032,feed:48,product:22,status:'ok',overflow:5}]}}
  const original=JSON.stringify(v)
  const years=calendar(v)
  assert.deepEqual(years.map(r=>[r.year,r.design,r.load,r.feed,r.accepted,r.compost,r.warnings.length]),[
    [2031,true,100,12000,90,null,3],[2032,false,110,null,null,48,1],[2033,false,null,0,null,null,0]])
  assert.equal(years[0].warnings[0].amount,315)
  const draft=structuredClone(approved)
  assert.equal(allocation(v,draft).changed,false)
  draft.nodes[4].rate='38,50'
  const diff=allocation(v,draft)
  assert.equal(diff.current.cents,2345000)
  assert.deepEqual(diff.delta,{total:0,cents:15000})
  assert.equal(diff.stations.find(q=>q.id==='G').input,200000000)
  draft.nodes[4].name='Relocated'
  assert.equal(allocation(v,draft).stations.find(q=>q.id==='E').delta,null)
  draft.nodes[4].value='299.999999'
  const invalid=allocation(v,draft)
  assert.equal(invalid.current,null)
  assert.equal(invalid.delta,null)
  assert.equal(invalid.prior.cents,2330000)
  assert.ok(invalid.stations.every(q=>q.input===null&&q.spare===null))
  const stale=allocation({...v,linkContext:{...ctx,studyBasis:'a'.repeat(64)}},null)
  assert.equal(stale.current,null);assert.equal(stale.prior,null)
  assert.deepEqual(traceRoutes(approved,'G','up'),[0,1,3,5])
  assert.deepEqual(traceRoutes(approved,'D','down'),[2,3,4])
  assert.deepEqual(traceRoutes(approved,'A','down','organic'),[3])
  assert.deepEqual(traceRoutes(approved,'G','down'),[])
  assert.deepEqual(traceRoutes(approved,'D','direct','mixed','kuzey'),[0])
  assert.deepEqual(traceRoutes(approved,'D','up','','merkez'),[1])
  assert.deepEqual(traceRoutes(approved,'D','all','','biyopark'),[3,5])
  assert.equal(JSON.stringify(v),original)
  const p=denseExample(ctx),r=inspect(p,ctx)
  assert.deepEqual([r.reason,r.total,r.cents],['',64000000,28800])
  const downstream=traceRoutes(p,'A','down'),upstream=traceRoutes(p,'Q','up')
  assert.equal(downstream.length,20);assert.equal(upstream.length,20)
  const pos=layout(p),routes=routeGeometry(p,pos)
  assert.equal(routes.length,64)
  assert.ok(routes.every(x=>x.label))
  assert.deepEqual(routes,routeGeometry(p,layout(p)))
  const approaches=routes.map(g=>g.points.filter(([x])=>x>pos.A[0]+210&&x<pos.I[0]-20))
  assert.ok(new Set(approaches.slice(0,4).map(line=>line[1]?.[1])).size>=3)
  return {calendarYears:years.length,upstream:upstream.length,downstream:downstream.length,
    acceptedCents:diff.prior.cents,changeCents:diff.delta.cents,invalidDifference:invalid.delta,
    staleValue:stale.current,visibleSlots:routes.filter(x=>x.label).length}
}
