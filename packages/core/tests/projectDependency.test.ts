import test from 'node:test'
import assert from 'node:assert/strict'
import {PROJECT_PARAMETER_KEYS,MODEL_CONTRACTS,type ProjectParameter} from '../src/projectContracts.ts'
import {replayProjectDocument as replayLegacy} from '../src/projectReplay.ts'
import {KERNEL_PARAMETERS as PROJECT_PARAMETERS,PROJECT_NODES,projectAffectedNodes,projectGraphOrder,replayKernelProject as replayProjectDocument} from '../src/projectDependency.ts'
import {projectDocumentFromDraft,editProjectDocument,type ProjectDocument} from '../src/projectSchema.ts'
import {syntheticProjectDraft,SYNTHETIC_PROFILES} from '../src/projectStarter.ts'
import {calculateCityScenario} from '../src/cityScenario.ts'
const make=()=>projectDocumentFromDraft(syntheticProjectDraft('medium','dependency-test'))
const run=(doc:ProjectDocument,previous?:ReturnType<typeof replayProjectDocument>)=>{
 const r=replayProjectDocument(doc,previous);assert.equal(r.status,'READY');return r
}
const expectedAll=['annual-waste-v1','design-selection-v1','city-lab-inputs-v1']
const edits:Record<ProjectParameter,number>={baseYear:2029,basePopulation:500000,annualPopulationGrowth:0.025,startYear:2032,endYear:2051,designYear:2040,baseWasteRate:1.2,annualWasteRateGrowth:0.005,recyclingFraction:0.5,compostFractionOfResidual:0.3,compostRejectFraction:0.25,daysInYear:366}
const close=(a:number,b:number)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-8,1e-10*Math.abs(b)),`${a} != ${b}`)
function independent(doc:ProjectDocument,r:ReturnType<typeof run>){
 const p=Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,doc.parameters[k].value])) as Record<ProjectParameter,number>
 let cumulative=0
 for(const row of r.annual!){
  const elapsed=row.year-p.baseYear
  const population=p.basePopulation*(1+p.annualPopulationGrowth)**elapsed
  const rate=p.baseWasteRate*(1+p.annualWasteRateGrowth)**elapsed
  const generated=population*rate/1000
  const recycled=generated*p.recyclingFraction
  const retained=(generated-recycled)*p.compostFractionOfResidual*(1-p.compostRejectFraction)
  const landfill=(generated-recycled-retained)*p.daysInYear
  cumulative+=landfill
  close(row.population,population);close(row.wasteRate,rate);close(row.dailyGenerated,generated);close(row.annualLandfill,landfill);close(row.cumulativeLandfill,cumulative)
  close(row.annualGenerated,row.annualRecycled+row.annualCompostRetained+row.annualLandfill)
 }
 close(r.summary!.lifetimeLandfill,cumulative)
 const selected=r.annual!.find(x=>x.year===p.designYear)!
 close(r.summary!.dailyGenerated,selected.dailyGenerated);close(r.summary!.population,selected.population)
 close(r.labInputs!.fleet.generatedWetTonnesPerDay,selected.dailyGenerated)
 assert.equal(r.labInputs!.waste.referenceYear,p.designYear)
}
function equivalent(doc:ProjectDocument,prior:ReturnType<typeof run>){
 const incremental=run(doc,prior),full=run(doc)
 assert.deepEqual({...incremental,modelRun:full.modelRun},full)
 assert.deepEqual(full,replayLegacy(doc))
 const authoritative=calculateCityScenario(full.scenario!)
 assert.deepEqual(full.annual,authoritative.schedule.rows)
 assert.deepEqual(full.labInputs,authoritative.labInputs)
 independent(doc,incremental)
 return incremental
}
test('OE120 registry direct readers, annual contract and graph agree exactly',()=>{
 assert.deepEqual(projectGraphOrder(),expectedAll)
 for(const k of PROJECT_PARAMETER_KEYS){
  const expected=k==='designYear'?['design-selection-v1']:['annual-waste-v1']
  assert.deepEqual(PROJECT_PARAMETERS[k].affects,expected)
  assert.deepEqual(PROJECT_NODES.filter(n=>n.reads.includes(k)).map(n=>n.id),expected)
 }
 const annual=MODEL_CONTRACTS.find(n=>n.id==='annual-waste-v1')!
 assert.deepEqual(annual.inputs,PROJECT_PARAMETER_KEYS.filter(k=>k!=='designYear').map(k=>PROJECT_PARAMETERS[k].id))
 assert.deepEqual(annual.units,PROJECT_PARAMETER_KEYS.filter(k=>k!=='designYear').map(k=>PROJECT_PARAMETERS[k].unit))
 assert.ok(PROJECT_NODES.every(n=>Object.isFrozen(n)&&Object.isFrozen(n.reads)&&Object.isFrozen(n.dependsOn)))
})
for(const key of PROJECT_PARAMETER_KEYS)test('OE120 single-parameter full and incremental equivalence: '+key,()=>{
 const d=make(),previous=run(d),edited=editProjectDocument(d,{[key]:edits[key]})
 assert.notEqual(edited.parameters[key].value,d.parameters[key].value)
 const result=equivalent(edited,previous)
 const expected=key==='designYear'?expectedAll.slice(1):expectedAll
 assert.deepEqual(projectAffectedNodes([key]),expected)
 assert.deepEqual(result.modelRun.executed,expected)
 assert.deepEqual(result.modelRun.reused,expectedAll.filter(k=>!expected.includes(k)))
 if(key==='designYear')assert.equal(result.annual,previous.annual);else assert.notEqual(result.annual,previous.annual)
 assert.notEqual(result.summary,previous.summary);assert.notEqual(result.labInputs,previous.labInputs)
})
test('OE120 union of direct changes and transitive edges is ordered and deduplicated',()=>{
 assert.deepEqual(projectAffectedNodes([]),[])
 assert.deepEqual(projectAffectedNodes(['designYear','baseWasteRate','designYear']),expectedAll)
 assert.throws(()=>projectAffectedNodes(['unknown' as ProjectParameter]))
 assert.throws(()=>projectGraphOrder([{id:'a',dependsOn:[]},{id:'b',dependsOn:['a','a']}]))
 assert.throws(()=>projectGraphOrder([{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']}]))
 assert.throws(()=>projectGraphOrder([{id:'a',dependsOn:['absent']}]))
})
test('OE120 provenance-only changes refresh project identity without executing numerical adapters',()=>{
 const d=make(),a=run(d),edited=editProjectDocument(d,{baseWasteRate:d.parameters.baseWasteRate.value},{title:'A different title'})
 const b=equivalent(edited,a);assert.deepEqual(b.modelRun,{executed:[],reused:expectedAll});assert.equal(b.summary,a.summary);assert.equal(b.annual,a.annual);assert.equal(b.labInputs,a.labInputs);assert.equal(b.scenario!.name,'A different title')
})
test('OE120 imported cache and invalid or missing intermediate project cannot return stale outputs',()=>{
 const d=make(),a=run(d),forged=structuredClone(a);assert.deepEqual(run(d,replayLegacy(d)).modelRun,{executed:expectedAll,reused:[]});forged.summary!.population=-1
 assert.deepEqual(run(d,forged).modelRun,{executed:expectedAll,reused:[]})
 for(const edits of [{baseWasteRate:null},{designYear:2020},{baseWasteRate:Number.MAX_VALUE}]){
  const invalid=replayProjectDocument(editProjectDocument(d,edits),a)
  assert.notEqual(invalid.status,'READY');assert.equal(invalid.annual,null);assert.equal(invalid.summary,null);assert.equal(invalid.labInputs,null)
  assert.deepEqual(run(d,invalid).modelRun,{executed:expectedAll,reused:[]})
 }
})
test('OE120 deterministic mixed-edit histories agree for every synthetic profile',()=>{
 for(const profile of SYNTHETIC_PROFILES){
  let d=projectDocumentFromDraft(syntheticProjectDraft(profile.id,'history-'+profile.id)),previous=run(d)
  for(let i=0;i<20;i++){
   const next=editProjectDocument(d,i%4===0?{designYear:2031+i%20}:i%4===1?{baseWasteRate:0.7+i/100}:i%4===2?{recyclingFraction:i/25,compostFractionOfResidual:0.4}:{daysInYear:365+i%2})
   previous=equivalent(next,previous);d=next
  }
 }
})
