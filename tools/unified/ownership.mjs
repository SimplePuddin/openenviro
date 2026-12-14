/** One read-only view of authenticated-by-replay inputs. No write authority.
 * Baseline, re-routing and thermal counterfactuals are mutually exclusive. */
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {previewOwnedResidue} from '../facility/owned_residue.mjs'
import {previewOwnedDisposal} from '../facility/owned_disposal.mjs'
import {previewIntake} from '../facility/terminal_intake.mjs'
import {inspectMaterialArchive} from '../../packages/core/src/materialArchive.ts'
import {inspectWaterArchive} from '../../packages/core/src/waterArchive.ts'
import {inspectThermal,exampleRecord,compareCityThermal} from '../studios/city-thermal.mjs'
import {flow,split,freeze,compute,hash,check} from './engine.ts'

const sum=(rows,key)=>rows.reduce((s,v)=>s+key(v),0)
const elements=['C','H','O','N','S','P']
function equal(x,y,reason){
 check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-9*Math.max(1e-6,Math.abs(x),Math.abs(y)),reason)
}
const nonnegative=v=>{check(Number.isFinite(v)&&v>=0,'negative / missing');return v}
const columns=['wetMass','dryMass','waterMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass']
const mass=(v,k)=>nonnegative(elements.includes(k)?v.elementMasses[k]:v[k])
function vector(v,parts){
 equal(v.wetMass,v.waterMass+v.dryMass,'wet/dry')
 equal(v.dryMass,v.remainingDryMass+v.biodegradableDryMass,'biodegradability')
 equal(v.dryMass,v.uncharacterizedDryMass+sum(elements,k=>mass(v,k)),'dry components')
 for(const k of [...elements,...columns])equal(mass(v,k),sum(parts,x=>mass(x,k)),'intake '+k)
}
function balance(v,parts){
 equal(nonnegative(v.wetTonnesPerDay),sum(parts,x=>nonnegative(x.wetTonnesPerDay)),'terminal mass')
 for(const k of elements)equal(nonnegative(v.elementsTonnesPerDay[k]),sum(parts,x=>nonnegative(x.elementsTonnesPerDay[k])),'terminal '+k)
 equal(v.uncharacterizedTonnesPerDay,sum(parts,x=>x.uncharacterizedTonnesPerDay),'uncharacterized')
}

// Every split consumes one unique in-memory capability issued by the same book.
// No caller supplied lot names, copied tokens, unit relabelling or partial mutation.
export function claims(source,year,quantity){
 const current=new Set(),edges=[]
 function issue(base){const key=freeze({base,period:'design-day',basis:'wet'});current.add(key);return key}
 const root=issue(flow({kind:'material',unit:'t wet',from:'city',to:'sorting',quantity,year,boundary:'disposition',source,lot:'selected'}))
 function allocate(key,parts){
  check(current.has(key),'lot already consumed or foreign')
  const rows=split(key.base,parts)
  current.delete(key)
  edges.push(...rows)
  return rows.map(issue)
 }
 return {root,allocate,edges:()=>freeze(edges.slice())}
}

export function verifyBalances(i,d,r){
 const source=i.source.vector
 const rows=i.destinations
 vector(source,rows.map(x=>x.daily))
 const seen=new Set()
 for(const item of i.allocations){
  check(!seen.has(item.linkIndex),'repeated allocation');seen.add(item.linkIndex)
  equal(sum(item.shares,x=>x.partsPerMillion),1000000,'source split')
  for(const x of item.shares)check(rows.some(y=>x.destinationId===y.id),'unowned allocation')
 }
 for(const item of rows){
  if(item.capacityWetTonnesPerDay!=null)check(item.daily.wetMass<=item.capacityWetTonnesPerDay,'capacity')
  vector(item.daily,item.components)
  vector(item.daily,i.allocations.flatMap(o=>o.shares.filter(s=>s.destinationId===item.id).map(s=>s.vector)))
 }
 for(const part of i.closure.byComponent)vector(part,rows.flatMap(x=>x.components.filter(y=>y.id===part.id)))
 const s=r.summary
 equal(source.wetMass,s.selectedWetTonnesPerDay,'source')
 equal(r.boundary.input.wetTonnesPerDay,source.wetMass+s.externalWaterTonnesPerDay+s.externalConsumedOxygenTonnesPerDay+s.externalDryAirTonnesPerDay,'auxiliary mass')
 for(const row of r.rows)balance(row.available,[row.remaining,row.stored])
 balance(r.landfill,[r.direct,...r.rows.map(x=>x.stored)])
 balance(r.remaining,r.rows.map(x=>x.remaining))
 balance(r.boundary.input,[r.landfill,r.remaining,...r.other])
 if(r.annual){
  check(r.annual.designYear===i.basis.designYear&&r.annual.representedDays===i.basis.representedDays,'period')
  equal(r.annual.annualStoredTonnes,r.landfill.wetTonnesPerDay*i.basis.representedDays,'storage year')
 }
 const e=d.thermal.result.energy
 equal(e.wasteKwhPerDay+e.auxFuelKwhPerDay+e.thermalDeficitKwhPerDay,
       e.grossElectricKwhPerDay+e.usefulHeatKwhPerDay+e.unrecoveredOrUnusedKwhPerDay,'thermal energy')
 equal(s.netElectricKwhPerDay,e.grossElectricKwhPerDay-e.auxElectricKwhPerDay,'net energy')
}

async function waterView(bytes,material){
 if(!bytes)return {status:'MISSING'}
 const water=await inspectWaterArchive(bytes)
 check(await hash(water.document.material)===await hash(material),'water project mismatch')
 const rows=water.replay.result.hydrology.rows
 return {status:'INDEPENDENT_SURFACE_PERIODS',periods:rows.map(v=>{
  equal(v.initialStorageM3+v.precipitationM3+v.externalWaterM3,
   v.runoffM3+v.actualEvapotranspirationM3+v.collectedM3+v.leakageM3+v.finalStorageM3,'water')
  equal(v.collectedM3+v.leakageM3,v.drainageM3,'collection')
  return {year:v.year,month:v.month,collectedM3:v.collectedM3,leakageM3:v.leakageM3}
 })}
}
function baseline(run,material,doc){
 const op=material.transport.operations,eng=op.engineering
 const waste=eng.tables.waste,gas=eng.tables.gas
 function map(t){return t.rows.map(row=>Object.fromEntries(t.columns.map((k,j)=>[k,row[j]])))}
 const years=map(waste),methane=map(gas)
 for(const w of years){
  equal(w.dailyGenerated*w.daysInYear,w.annualGenerated,'period')
  equal(w.annualGenerated,w.annualRecycled+w.annualCompostRetained+w.annualLandfill,'base city')
  equal(w.annualLandfill,methane.find(x=>x.year===w.year)?.acceptedMass,'gas feed')
 }
 for(const row of methane){
  equal(row.methaneVolume,row.emittedMethane+row.destroyedMethane+row.oxidizedMethane,'methane')
  equal(row.grossElectricityMWh,row.netElectricityMWh+row.parasiticElectricityMWh,'gas energy')
 }
 equal(eng.summary.gas.totalAcceptedMass,run.replay.summary.lifetimeLandfill,'gas horizon')
 const econ=op.economics,f=doc.transport.operations.economics
 equal(econ.annualWaste,run.replay.summary.annualGenerated,'fleet basis')
 const fleet=['hcs','scs'].map(key=>{
  const q=econ[key]
  equal(q.annualFuel,q.dailyFuel*f.operatingDays,'fuel period')
  equal(q.annualCO2Kg,q.annualFuel*f.co2KgPerLitre,'fuel carbon')
  equal(q.annualCost,q.annualOperatingCost+q.annualCapitalCost,'annualized cost')
  return {key,kgCO2PerYear:q.annualCO2Kg,costPerYear:q.annualCost,currency:null,aggregation:'alternative only'}
 })
 return {fleet,annual:years.map(({year,annualRecycled,annualLandfill})=>({year,annualRecycled,annualLandfill})),
  gas:methane.map(({year,acceptedMass,methaneVolume,netElectricityMWh})=>({year,acceptedTonnes:acceptedMass,methaneM3:methaneVolume,netElectricityMWh}))}
}
export async function inspectNetwork({files,water=null,alternatives=[],expectedDigest}){
 check(files.length===8&&alternatives.length<=8,'inputs')
 const inputs=files.map(x=>new Uint8Array(x)),w=water?new Uint8Array(water):null,records=structuredClone(alternatives)
 const a=await inspectMaterialArchive(inputs[0]),m=a.replay.result,doc=a.document
 const project=doc.transport.operations.engineering.project,run=await compute(project)
 if(expectedDigest!==undefined)check(run.digest===expectedDigest,'stale project')
 const i=await previewIntake(...inputs.slice(0,4))
 const d=await previewOwnedDisposal(...inputs.slice(0,7)),r=await previewOwnedResidue(...inputs)
 const b=r.basis
 check(b.unit==='t/day'&&b.sourceStream==='municipal.generated'&&m.designYear===b.designYear&&m.representedDays===b.representedDays,'basis')
 equal(m.source.availableWetMass,run.replay.summary.dailyGenerated,'generated')
 equal(m.source.effectiveWetMass,i.source.vector.wetMass,'selected')
 equal(m.source.effectiveWetMass+i.source.outsideSelectionWetMass,m.source.availableWetMass,'selection')
 verifyBalances(i,d,r)
 const book=claims(b.archiveSha256,b.designYear,m.source.effectiveWetMass)
 book.allocate(book.root,i.destinations.map(x=>({to:x.id,quantity:x.daily.wetMass})))
 const variants=[]
 for(const record of records){
  const choices=Object.fromEntries(inspectThermal(record).outputs.map(o=>[o.key,'UNRESOLVED']))
  const {baseline:base,alternative:v}=(await compareCityThermal(project,record,choices)).calculation.values
  equal(v.requestedKgPerDay,v.processedKgPerDay+v.bypassKgPerDay,'thermal capacity')
  equal(base.landfillKgPerDay,v.requestedKgPerDay+v.unallocatedKgPerDay,'thermal feed')
  equal(base.landfillKgPerDay+v.externalAgentKgPerDay,v.unresolvedKgPerDay,'thermal exits')
  variants.push(v)
 }
 const result={schema:'oe-owned-views/2',authority:'READ_ONLY',cityDigest:run.digest,basis:b,plan:r.residuePlanSha256,
  baseline:baseline(run,m,doc),water:await waterView(w,doc),
  routing:{period:'design-day',unit:'wet t/day',edges:book.edges(),source:i.source.vector,components:i.closure.byComponent,
   recovery:d.thermal.result.energy,residue:r.rows,other:r.other,landfill:r.landfill,unallocated:r.remaining,
   annualStorage:r.annual,summary:r.summary,limitations:r.limitations},
  exclusiveThermalVariants:variants,
  unavailable:['joint lifecycle cost','gas from changed residue chemistry','leachate attributed to new residue','authorization of unresolved exits']}
 return freeze({...result,viewDigest:await hash(result)})
}

export function example(){
 const read=name=>readFileSync(new URL('../../'+name,import.meta.url))
 const vectors=JSON.parse(read('docs/models/thermal-reference-vectors.json')).vectors
 const files=['material','routing','connected-mrf','intake','owned-disposal','owned-ad','owned-compost','owned-residue']
 return {files:files.map((k,i)=>read('data/material/'+k+'-analytic.'+(i?'plan.json':'openenviro'))),
  water:read('data/water/water-analytic.openenviro'),alternatives:[vectors[0],vectors[3]].map(v=>exampleRecord(v))}
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))console.log(JSON.stringify(await inspectNetwork(example())))
