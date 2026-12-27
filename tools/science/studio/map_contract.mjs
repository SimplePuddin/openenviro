import assert from 'node:assert/strict'
import {validateFacilityNetwork} from '../../../packages/core/src/facilityNetwork.ts'
import {example,inspect,route,facility,compatible,daily,shape,lift,version} from './facility_map.mjs'
import {layout} from './facility_scene.js'
import {draft,edge} from './link_plan.mjs'

export function cases(){
  const ctx={basis:'b'.repeat(64),year:2031,days:365,revision:3,generated:36500}
  const p=example(ctx),r=inspect(p,ctx)
  assert.equal(r.cents,2120000)
  assert.equal(r.terminal,550000000)
  const network=daily(p,r),ledger=validateFacilityNetwork(network)
  assert.equal(ledger.terminalKgPerDay,ledger.externalKgPerDay)
  const older=draft(ctx.year,ctx.basis,true)
  older.edges=[edge('A'),edge('B')];older.outputs[1].offer='200'
  const expanded=lift(older,ctx)
  assert.equal(expanded.nodes.at(-1).value,'')
  assert.equal(inspect(expanded,ctx).cents,null)
  expanded.nodes.at(-1).value='50'
  assert.equal(inspect(expanded,ctx).cents,2200000)
  const invalid={
    version:q=>q.schema=version+'x',extra:q=>q.verified=true,forged:q=>q.nodes[0].result=1,
    duplicate:q=>q.edges.push(q.edges[0]),badDirection:q=>q.edges[0].output='in',
    incompatible:q=>q.edges[4].to='E',self:q=>q.edges[2].to='D',unknown:q=>q.edges[0].to='X',
    fromSink:q=>q.edges[0].from='E',toSource:q=>q.edges[0].to='B',invalidNode:q=>q.nodes[0].role='processor',
    edgePrice:q=>q.edges[0].rate='1',duplicateId:q=>q.nodes[1].id='A',
    cycle:q=>{q.nodes.push(facility('H','transfer','dry','T','1'));q.edges.push(route('D','H','1'),route('H','D','1'))}
  }
  for(const mutate of Object.values(invalid)){
    const q=structuredClone(p);mutate(q)
    assert.throws(()=>shape(q))
  }
  const blocked={
    gram:q=>q.nodes[3].value='499,999999',rate:q=>q.nodes[4].rate='',zero:q=>q.edges[0].tonnes='0',
    double:q=>q.edges[0].tonnes='300.000001',gap:q=>q.edges[1].tonnes='199.999999',
    missing:q=>q.edges.pop(),duplicateName:q=>q.nodes[1].name=q.nodes[0].name,
    badDay:q=>q.days='366',stale:q=>q.year=2030,precision:q=>q.nodes[0].value='1000.0001',
    evidence:q=>q.source=' ',partial:q=>q.edges[2].tonnes='3,',huge:q=>q.nodes[2].value='999999999.999999'
  }
  for(const [name,mutate] of Object.entries(blocked)){
    const q=structuredClone(p);mutate(q)
    const result=inspect(q,ctx)
    assert.ok(result.reason,name);assert.equal(result.cents,null)
    assert.throws(()=>daily(q,result))
    if(name==='gram')assert.equal(result.issues[0].grams,1)
  }
  assert.equal(inspect(p,{...ctx,generated:549.999999}).reason,'supply')
  const chain={...p,nodes:[],edges:[]}
  const names='ABCDEFGHIJKLMNOPQRSTUVWX'
  for(const [i,id] of [...names].entries()){
    chain.nodes.push(facility(id,i===0?'source':i===23?'receiver':'transfer','mixed',id,'0.5','0.01'))
    if(i)chain.edges.push(route(names[i-1],id,'0.5'))
  }
  assert.equal(compatible(chain,'W','B'),'cycle')
  const long=inspect(chain,ctx)
  assert.equal(long.cents,1)
  assert.equal(validateFacilityNetwork(daily(chain,long)).order.join(''),names)
  assert.equal(Object.keys(layout(chain)).length,24)
  const wide={...p,nodes:[],edges:[]}
  for(const i of [...names.slice(0,16)].keys()){
    wide.nodes.push(facility(names[i],i<8?'source':'receiver','dry',names[i],'8','0.05'))
    if(i>=8)for(const j of names.slice(0,8))wide.edges.push(route(j,names[i],'1'))
  }
  const wideResult=inspect(wide,ctx)
  assert.equal(wideResult.cents,320)
  assert.ok(Math.abs(validateFacilityNetwork(daily(wide,wideResult)).terminalKgPerDay*300-64000)<1e-9)
  assert.equal(compatible(wide,'A','B'),'port')
  wide.nodes.push(facility('Q','receiver','dry','Q','8','0.05'))
  assert.equal(compatible(wide,'A','Q'),'size')
  return {invalid:Object.keys(invalid),blocked:Object.keys(blocked),chain:24,wide:64,network,ledger}
}
