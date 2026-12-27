/** Additional cases run in the original municipal gate, before browser launch. */
import assert from 'node:assert/strict'
import {validateFacilityNetwork} from '../../../packages/core/src/facilityNetwork.ts'
import {example,separationExample,inspect,compatible,shape,facility,route,daily,version,takeoff} from './facility_map.mjs'
import {layout} from './facility_scene.js'
import {routeGeometry,W,H} from './facility_paths.mjs'

export function separationCases(){
  const ctx={basis:'a'.repeat(64),studyBasis:'b'.repeat(64),year:2031,revision:1,days:365,generated:36500,lineFeed:300}
  const plan=separationExample(ctx),ok=inspect(plan,ctx)
  assert.deepEqual([ok.reason,ok.total,ok.terminal,ok.cents],['',550000000,550000000,2330000])
  const network=daily(plan,ok),ledger=validateFacilityNetwork(network)
  assert.deepEqual(network.nodes[3].outputs.map(o=>o.id),['dry','organic','residual'])
  assert.equal(compatible(plan,'D','F',null,'dry'),'material')
  assert.equal(compatible(plan,'D','E',null,'dry'),'duplicate')
  assert.equal(compatible(plan,'D','E'),'port')
  assert.equal(takeoff({...ctx,lineFeed:1.0000001}),null)
  const bad={
    wrongVersion:p=>p.schema=version,forged:p=>p.ports={},
    zero:p=>p.nodes[3].outputs[2].tonnes='0',missing:p=>p.nodes[3].outputs.pop(),
    direction:p=>p.edges[4].output='in',unknown:p=>p.edges[3].output='gas',
    relabel:p=>p.nodes[3].outputs[0].material='organic',reorder:p=>p.nodes[3].outputs.reverse(),
    duplicate:p=>p.nodes[3].outputs[2].id='dry',empty:p=>p.nodes[3].outputs[0].tonnes='',
    extra:p=>p.nodes[3].outputs[2].price='20',fraction:p=>p.nodes[3].outputs[1].tonnes='150.0000001',
    cross:p=>p.edges[2].output='residual',capacity:p=>p.nodes[3].value='499.999999',
    over:p=>p.nodes[3].outputs[0].tonnes='300.000001',unrouted:p=>p.edges.splice(4,1),
    stale:p=>p.basis=ctx.basis,wrongFeed:p=>p.nodes[1].feedRef='flow.feed',
    repeatedFeed:p=>{for(const n of p.nodes.slice(0,2)){n.unit='t/y';n.feedRef='flow.feed'}},
    // Source, combined outputs and receiver totals still balance exactly.
    compensate:p=>{p.edges[2].tonnes='299,999999';p.edges[3].tonnes='150.000001';p.nodes[6].value='201'}
  }
  for(const [name,change] of Object.entries(bad)){
    const p=structuredClone(plan);change(p)
    try{shape(p)}catch{continue}
    const r=inspect(p,ctx)
    assert.ok(r.reason,name);assert.equal(r.cents,null);assert.throws(()=>daily(p,r))
    if(name==='compensate'){
      assert.equal(r.total,r.terminal)
      assert.deepEqual(r.issues.map(q=>[q.code,q.grams]),[['portMissing',1],['portExcess',1]])
    }
  }
  // A second separator cleans dry material. One dry outlet fans out to two receivers.
  const cascade=structuredClone(plan),unit=facility('H','separator','dry','Line H','300')
  unit.outputs[0].tonnes='280';unit.outputs[1].tonnes='20'
  cascade.nodes[5].value='70'
  cascade.nodes.push(unit,facility('I','receiver','dry','Mill I','80','40'))
  cascade.edges[2].to='H'
  cascade.edges.push(route('H','E','200','dry'),route('H','I','80','dry'),route('H','F','20','residual'))
  const next=inspect(cascade,ctx)
  assert.deepEqual([next.reason,next.terminal,next.cents],['',550000000,2394000])
  assert.equal(compatible(cascade,'H','H',null,'dry'),'cycle')
  const second=daily(cascade,next)
  const dense=example(ctx),ids='ABCDEFGHIJKLMNOPQRSTUVWX'
  dense.nodes=[];dense.edges=[]
  for(const [i,id] of [...ids].entries()){
    dense.nodes.push(facility(id,['source','transfer','receiver'][Math.floor(i/8)],'dry',id,'8','1'))
    if(i<16)for(let j=0;j<4;j++)dense.edges.push(route(id,ids[(1+Math.floor(i/8))*8+(i+j)%8],'2'))
  }
  assert.equal(inspect(dense,ctx).cents,6400)
  const verify=(p,pos)=>{
    const geometry=routeGeometry(p,pos)
    const width=Math.max(...Object.values(pos).map(([x])=>x+W+32))
    const height=Math.max(...Object.values(pos).map(([,y])=>y+H+32))
    assert.equal(geometry.length,p.edges.length)
    assert.deepEqual(geometry,routeGeometry(p,pos))
    for(const [i,{points}] of geometry.entries()){
      const e=p.edges[i]
      assert.ok(points.every(([x,y])=>x>=4&&x<=width-4&&y>=4&&y<=height-4),'Route crosses frame')
      assert.equal(points[0][0],pos[e.from][0]+W+13)
      assert.equal(points.at(-1)[0],pos[e.to][0]-15)
      for(let j=1;j<points.length;j++){
        const [x,y]=points[j-1],[u,v]=points[j]
        assert.ok(x===u||y===v)
        for(const [a,b] of Object.values(pos)){
          assert.ok(Math.max(x,u)<=a||Math.min(x,u)>=a+W||Math.max(y,v)<=b||Math.min(y,v)>=b+H,'Card crossed by '+i)
        }
      }
    }
  }
  verify(dense,layout(dense));verify(cascade,layout(cascade))
  // Manually reordered stations include backward routes near both frame edges.
  let seed=150024
  const nextFloat=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let k=0;k<4;k++){
    const cells=[...ids].map((_,i)=>[32+288*(i%6)+Math.floor(nextFloat()*30),32+171*Math.floor(i/6)+Math.floor(nextFloat()*29)])
    const manual=Object.fromEntries([...ids].map(id=>[id,cells.splice(Math.floor(nextFloat()*cells.length),1)[0]]))
    verify(dense,layout(dense,manual))
  }
  const moved=layout(plan)
  ;[moved.A,moved.F]=[moved.F,moved.A]
  verify(plan,moved)
  return {plan,network,ledger,negative:Object.keys(bad),second,secondLedger:validateFacilityNetwork(second),
    geometry:{nodes:24,routes:64,manual:true,cardIntersections:0}}
}
