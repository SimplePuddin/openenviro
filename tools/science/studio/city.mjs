/** Local city adapter. Only core readers may open a project or issue derived values. */
import {isMap,inspect,daily,outdated} from './facility_map.mjs'
import {evaluate,toDaily} from './link_plan.mjs'
import {validateFacilityNetwork} from '../../../packages/core/src/facilityNetwork.ts'
import {compostExample} from './plant_example.mjs'
import {plantStudy} from './plant.mjs'
import {networkExample} from './network_example.mjs'
import {tailStudy} from './tail.mjs'
import {flowStudy} from './flow.mjs'
import {routeStudy} from './routing.mjs'
import {facilityEdit,capacityStudy} from './capacity.mjs'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {PROJECT_PARAMETERS as specs, PROJECT_PARAMETER_KEYS as keys} from '../../../packages/core/src/projectContracts.ts'
import {parseProjectDocument,projectDocumentFromDraft,editProjectDocument,forkProjectDocument,projectSource} from '../../../packages/core/src/projectSchema.ts'
import {blankProjectDraft,syntheticProjectDraft} from '../../../packages/core/src/projectTemplates.ts'
import {replayKernelProject} from '../../../packages/core/src/projectDependency.ts'
import {encodeProjectArchive,parseProjectJson} from '../../../packages/core/src/projectArchive.ts'
import {parseCanonicalEngineeringNumber as decimal} from '../../../packages/core/src/localizedNumber.ts'
import {parseFacilityProfile,facilityNumbers,solveFacility,exportFacilityProfile} from '../../../apps/web/src/studioFacility.ts'

const check=(valid,code)=>{if(!valid)throw Error(code)}
const sha=raw=>createHash('sha256').update(raw).digest('hex')
const percent=k=>specs[k].unit.startsWith('fraction')
function scale(raw,shift){
  const [v,p='0']=raw.split(/e/i)
  return decimal(v+'e'+(Number(p)+shift))
}
function fields(d){
  const result={title:d.title,...d.location}
  for(const k of keys){
    const v=d.parameters[k].value
    const p=percent(k)&&v!==null?scale(String(v),2):v
    result[k]=v===null?'':String(p)
    check(Number.isFinite(p)||p===null,'range:'+k)
  }
  return result
}
function edited(d,raw,citation){
  const prior=fields(d), changes={},labels={}
  check(raw&&typeof raw==='object'&&Object.keys(raw).length===Object.keys(prior).length,'fields')
  for(const [k,old] of Object.entries(prior)){
    const v=raw[k]
    check(typeof v==='string'&&v.length<=256,'fields')
    const s=v.trim()
    check(s,'missing:'+k)
    if(!keys.includes(k)){
      check(s.length<=120&&!/[\u0000-\u001f]/u.test(s),'range:'+k)
      if(s!==old)labels[k]=s
      continue
    }
    if(s===old)continue
    const canonical=s.includes('.')?s:s.replace(',','.')
    const n=decimal(canonical)
    check(Number.isFinite(n),'number:'+k)
    const x=percent(k)?scale(canonical,-2):n
    const spec=specs[k]
    check(Number.isFinite(x)&&x>=spec.minimum&&x<=spec.maximum&&(!spec.integer||Number.isSafeInteger(x)),'range:'+k)
    if(x!==d.parameters[k].value)changes[k]=x
  }
  const changed=Object.keys(changes)
  check(changed.length||Object.keys(labels).length,'unchanged')
  const doc=editProjectDocument(d,changes,labels)
  if(changed.length){
    check(typeof citation==='string'&&citation.trim().length>0&&citation.length<=120,'missing:note')
    let id='declared-'+doc.revision
    while(doc.sources.some(s=>s.id===id))id+='x'
    const year=k=>doc.parameters[k].value
    doc.sources.push(projectSource('user',{id,title:citation.trim(),period:year('startYear')+'–'+year('endYear'),geography:doc.location.city}))
    for(const k of changed)doc.parameters[k].sourceId=id
    doc.sources=doc.sources.filter(s=>keys.some(k=>doc.parameters[k].sourceId===s.id))
  }
  return parseProjectDocument(doc)
}
async function imported(bytes){
  if(bytes.length>=2&&bytes[0]===80&&bytes[1]===75){
    const {inspectWteConnectedArchive}=await import('../../../packages/core/src/wteArchive.ts')
    const {kind,document:root}=await inspectWteConnectedArchive(bytes)
    let doc=root
    const steps={wte:d=>d.base.document,ad:d=>d.mrf,mrf:d=>d.material,water:d=>d.material,material:d=>d.transport,transport:d=>d.operations,operations:d=>d.engineering,engineering:d=>d.project}
    for(let i=0;i<8&&doc.kind!=='openenviro-project';i++){
      const next=steps[doc.kind.split('-')[1]]
      check(next,'archive')
      doc=next(doc)
    }
    return {doc:parseProjectDocument(doc),origin:kind}
  }
  check(bytes.length<=240000,'size')
  const p=parseFacilityProfile(parseProjectJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
  facilityNumbers(p.draft)
  return {doc:p.base,facility:p.draft,origin:'profile'}
}
function context(doc,run,studies){
  const row=run.annual.find(x=>x.year===doc.parameters.designYear.value)
  const order=(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(name=>[name,v[name]])):v
  const basis=sha(JSON.stringify({parameters:doc.parameters,location:doc.location},order))
  // Keep historical hashes intact. Multi-output studies also rely on the reviewed
  // process inputs, never the revision, drawing, derived totals or tickets.
  const {routing=null,flow=null,tail=null,plant=null,facility=null}=studies
  const studyBasis=sha(JSON.stringify({basis,routing,flow,tail,plant,facility},order))
  const lineFeed=studies.flowStudy?.design?.feed??null
  return {basis,studyBasis,lineFeed,year:row.year,days:row.daysInYear,generated:row.annualGenerated,revision:doc.revision}
}
function replayLinks(plan,ctx){
  if(isMap(plan)){
    const stale=outdated(plan,ctx)
    // Historical inputs must still be well-formed. Never issue totals against an obsolete city.
    const result=inspect(plan,stale?{...ctx,year:plan.year,basis:plan.basis,studyBasis:plan.basis,historical:true,generated:1e9,days:366}:ctx)
    check(!result.reason,result.reason)
    const ledger=validateFacilityNetwork(daily(plan,result))
    return stale?{revision:ctx.revision,reason:'stale'}:{...result,ledger}
  }
  const result=evaluate(plan,ctx)
  if(result.reason==='stale')return {revision:ctx.revision,reason:'stale'}
  check(!result.reason,result.reason)
  const ledger=validateFacilityNetwork(toDaily(plan,result))
  return {...result,ledger}
}
async function main(q){
  if(q.op==='plant-example')q={op:'review',...compostExample(q.id)}
  if(q.op==='tail-example')q={op:'review',...networkExample(q.id)}
  let routing=q.routing??null,flow=q.flow,tail=q.tail,plant=q.plant
  let doc,facility=q.facility??null,origin=q.op,previous
  if(q.op==='history'){
    // Check each saved input state with the same readers that own the live editor.
    for(const item of q.states){
      const base=parseProjectDocument(item.doc)
      const replay=replayKernelProject(base)
      check(replay.status==='READY','history')
      const allocation=item.routing===undefined?null:routeStudy(base,replay,item.routing)
      const line=item.flow===undefined?null:flowStudy(base,item.routing,allocation,item.flow)
      if(Object.hasOwn(item,'links'))replayLinks(item.links,context(base,replay,{...item,flowStudy:line}))
      const residual=item.tail===undefined?null:tailStudy(base,item.routing,allocation,item.flow,line,item.tail)
      if(item.plant!==undefined)plantStudy(base,item.routing,item.flow,item.tail,residual,item.plant)
      if(item.facility!==null){
        const p=parseFacilityProfile({schemaVersion:1,base,draft:item.facility})
        facilityNumbers(p.draft)
      }
    }
    return {checked:q.states.length}
  }
  if(q.op==='seed'){
    doc=projectDocumentFromDraft(q.seed==='blank'?blankProjectDraft(q.id):syntheticProjectDraft(q.seed,q.id))
    return {fields:fields(doc),doc}
  }
  if(q.op==='import'){
    const bytes=Buffer.from(q.data,'base64')
    const source=await imported(bytes)
    doc=source.doc
    facility=source.facility??null
    origin=source.origin
  }else{
    doc=parseProjectDocument(q.doc)
    if(q.op==='edit'){
      previous=replayKernelProject(doc)
      doc=edited(doc,q.fields,q.note)
    }else if(q.op==='plant'){
      check(tail&&q.next!==undefined,'plantLink:receiver')
      if(q.next===null)check(plant!==undefined,'unchanged')
      else check(!plant||plant.kind===q.next.kind,'fields')
      check(JSON.stringify(q.next)!==JSON.stringify(plant),'unchanged')
      plant=q.next??undefined
      doc=parseProjectDocument({...doc,revision:doc.revision+1})
    }else if(q.op==='tail'){
      check(plant===undefined||q.next?.receiver===tail.receiver,'plantLink:receiver')
      check(flow&&q.next!==undefined,'tailLink:gate')
      if(q.next===null)check(tail!==undefined,'unchanged')
      else check(!tail||tail.kind===q.next.kind,'fields')
      check(JSON.stringify(q.next)!==JSON.stringify(tail),'unchanged')
      tail=q.next??undefined
      doc=parseProjectDocument({...doc,revision:doc.revision+1})
    }else if(q.op==='flow'){
      check(q.next!==null||tail===undefined,'tailLink:gate')
      check(routing&&q.next!==undefined,'flowGate:gate')
      if(q.next===null)check(flow!==undefined,'unchanged')
      else check(!flow||flow.kind===q.next.kind,'fields')
      check(JSON.stringify(q.next)!==JSON.stringify(flow),'unchanged')
      flow=q.next??undefined
      doc=parseProjectDocument({...doc,revision:doc.revision+1})
    }else if(q.op==='route'){
      previous=replayKernelProject(doc)
      const prior=fields(doc)
      check(q.fields&&Object.keys(prior).length===Object.keys(q.fields).length,'fields')
      if(Object.keys(prior).some(k=>q.fields[k]!==prior[k]))doc=edited(doc,q.fields,q.note)
      else {
        check(JSON.stringify(q.next)!==JSON.stringify(routing),'unchanged')
        doc=parseProjectDocument({...doc,revision:doc.revision+1})
      }
      check(q.next&&(!routing||routing.kind===q.next.kind),'fields')
      // Buyer and water prices use the reviewed routing price year.
      check(plant===undefined||q.next.priceYear===routing.priceYear,'plantYear:priceYear')
      routing=q.next
    }else if(q.op==='joint'){
      previous=replayKernelProject(doc)
      const next=facilityEdit(doc,facility,q)
      const prior=fields(doc)
      const cityChanged=Object.keys(prior).some(k=>prior[k]!==q.fields[k])
      if(cityChanged) doc=edited(doc,q.fields,q.note)
      else {
        check(Object.keys(prior).length===Object.keys(q.fields).length,'fields')
        check(!facility||facility.source!==next.source||
          Object.keys(next.raw).some(k=>next.raw[k]!==facility.raw[k]),'unchanged')
        doc=parseProjectDocument({...doc,revision:doc.revision+1})
      }
      facility=next
    }else if(q.op==='fork')doc=forkProjectDocument(doc,q.id)
    else if(q.op==='link-plan')doc=parseProjectDocument({...doc,revision:doc.revision+1})
    else if(q.op==='restore')doc=parseProjectDocument({...doc,revision:q.revision})
    else check(q.op==='review'||q.op==='facility','action')
  }
  const run=replayKernelProject(doc,previous)
  check(run.status==='READY',run.issues[0]?.code+':'+run.issues[0]?.field)
  const raw=await encodeProjectArchive(doc)
  const row=run.annual.find(x=>x.year===doc.parameters.designYear.value)
  const series=run.annual.map(x=>[x.year,x.annualGenerated,x.annualLandfill])
  const view={doc,fields:fields(doc),origin,modelRun:run.modelRun,summary:run.summary,row,series,
    archiveHash:sha(raw),archive:Buffer.from(raw).toString('base64'),facility,screen:null,profile:null}
  if(routing!==null){
    view.routing=routing
    view.routeStudy=routeStudy(doc,run,routing)
  }
  if(flow!==undefined){
    view.flow=flow
    view.flowStudy=flowStudy(doc,routing,view.routeStudy,flow)
  }
  if(tail!==undefined){
    view.tail=tail
    view.tailStudy=tailStudy(doc,routing,view.routeStudy,flow,view.flowStudy,tail)
  }
  if(plant!==undefined){
    view.plant=plant
    view.plantStudy=plantStudy(doc,routing,flow,tail,view.tailStudy,plant)
  }
  if(facility){
    view.profile=exportFacilityProfile(doc,facility)
    if(row.dailyGenerated>0&&row.dailyGenerated<=1e6){
      const {grid,projectDigest}=await solveFacility(doc,facility)
      const best=grid.frontier.reduce((best,p)=>!best||p.npCost<best.npCost?p:best,null)
      view.screen={study:capacityStudy(grid,run,best),profileHash:sha(view.profile),projectDigest,enumerated:grid.enumerated,feasible:grid.feasible,
        plan:best?{cost:best.npCost,wet:best.wetTDay,annualOpex:best.annualOpex,capex:best.capex}:null}
    }
  }
  view.linkContext=context(doc,run,view)
  if(Object.hasOwn(q,'links')){
    view.links=q.links
    view.linkReport=replayLinks(q.links,view.linkContext)
    if(q.op==='link-plan')check(!view.linkReport.reason,'conflict')
  }
  return view
}
try{
  const raw=readFileSync(0)
  check(raw.length<=1600000,'size')
  const view=await main(JSON.parse(raw))
  process.stdout.write(JSON.stringify(view,(_,v)=>{check(typeof v!=='number'||Number.isFinite(v),'overflow');return v}))
}catch(e){
  process.stdout.write(JSON.stringify({error:String(e.message).slice(0,180)}))
}
