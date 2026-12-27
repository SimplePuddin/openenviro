/** Optional studio extension of the live PR36 kernel. Never use imported results as cache. */
import {projectGraphOrder, KERNEL_PARAMETERS, PROJECT_NODES, replayKernelProject} from '../../packages/core/src/projectDependency.ts'
import {parseProjectDocument, type ProjectDocument} from '../../packages/core/src/projectSchema.ts'
import {projectSha256,projectJsonBytes,serializeProjectJson as canonical} from '../../packages/core/src/projectArchiveFormat.ts'
import {calculateLandfillCapacitySchedule} from '../../packages/core/src/landfillCapacity.ts'
import {projectLandfillGas} from '../../packages/core/src/landfillGas.ts'
import {MODEL_CONTRACTS} from '../../packages/core/src/projectContracts.ts'

export function check(ok:unknown,message:string):asserts ok { if(!ok) throw new RangeError(message) }
export const hash=(value:unknown)=>projectSha256(projectJsonBytes(value))
export function freeze<T>(v:T):T {
  if(v && typeof v==='object'&&!Object.isFrozen(v)){
    for(const x of Object.values(v)) freeze(x)
    Object.freeze(v)
  }
  return v
}
export function exact(x:unknown,keys:string[]){
  check(!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),'shape')
}
const validId=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(s)&&!['constructor','__proto__','prototype'].includes(s)
const units={material:'t wet',water:'m3',energy:'kWh',cost:'currency'} as const
export type Flow={kind:keyof typeof units;unit:string;from:string;to:string;quantity:number;year:number;boundary:string;source:string;lot:string}
export function flow(f:Flow):Flow {
  exact(f,['kind','unit','from','to','quantity','year','boundary','source','lot'])
  check(Object.hasOwn(units,f.kind)&&(f.kind==='cost'?typeof f.unit==='string'&&/^[A-Z]{3}$/.test(f.unit):units[f.kind]===f.unit),'unit')
  check([f.from,f.to,f.lot,f.boundary].every(validId)&&f.from!==f.to&&typeof f.source==='string'&&f.source.trim().length>0&&f.source.length<=256,'flow identity')
  check(Number.isSafeInteger(f.year)&&f.year>=1&&f.year<=9999&&Number.isFinite(f.quantity)&&f.quantity>=0,'flow domain')
  return freeze({...f})
}
// Consumers may inspect a flow many times. Physical claims must close exactly once per parent.
export function split(parent:Flow,parts:{to:string;quantity:number}[]){
  const p=flow(parent)
  check(parts.length>0&&parts.length<=128&&new Set(parts.map(x=>x.to)).size===parts.length,'duplicate destination')
  const result=parts.map(({to,quantity},i)=>flow({...p,from:p.to,to,quantity,lot:p.lot+'.'+i}))
  const total=result.reduce((s,x)=>s+x.quantity,0)
  check(Number.isFinite(total)&&Math.abs(total-p.quantity)<=1e-10*Math.max(total,p.quantity),'unbalanced lot')
  return freeze(result)
}

const specs={
 density:['t/m3',0,Number.MAX_VALUE], cover:['m3/m3',0,Number.MAX_VALUE],
 decay:['1/year',0,Number.MAX_VALUE], potential:['m3 CH4/t',0,Number.MAX_VALUE],
 methaneFraction:['fraction',0,1], electricity:['kWh/t',0,Number.MAX_VALUE],
 water:['m3/t',0,Number.MAX_VALUE],tariff:['currency/kWh',0,Number.MAX_VALUE]
} as const
export type Fact={value:number;unit:string;source:string;kind:'declared'|'synthetic';currency?:string}
export type Facts=Partial<Record<keyof typeof specs,Fact>>
export const registry=freeze({version:'oe-extensions/1',city:KERNEL_PARAMETERS,models:MODEL_CONTRACTS,parameters:specs})
function validate(facts:Facts) {
  check(!!facts&&typeof facts==='object'&&!Array.isArray(facts),'invalid facts')
  for(const [k,f] of Object.entries(facts)){
    check(Object.hasOwn(specs,k),'unknown fact')
    exact(f,['value','unit','source','kind',...(k==='tariff'?['currency']:[])])
    const [unit,min,max]=specs[k as keyof Facts]
    check(f.unit===unit&&Number.isFinite(f.value)&&f.value>=min&&f.value<=max,'invalid '+k)
    if(['density','methaneFraction'].includes(k))check(f.value>0,'positive '+k)
    if(k==='tariff')check(typeof f.currency==='string'&&/^[A-Z]{3}$/.test(f.currency),'currency')
    check(['declared','synthetic'].includes(f.kind)&&typeof f.source==='string'&&f.source.trim().length>0&&f.source.length<=240,'source')
  }
}
type NodeSpec={id:string;dependsOn:readonly string[];reads:readonly string[];model:string}
const city=PROJECT_NODES.map(n=>({...n,model:n.id}))
const annual=city[0].id,design=city[1].id
const extra=[
  {id:'destinations',dependsOn:[design],reads:[],model:'landfillWaste.ts/1'},
  {id:'airspace',dependsOn:[annual],reads:['density','cover'],model:'landfillCapacity.ts/1'},
  {id:'gas',dependsOn:[annual],reads:['decay','potential','methaneFraction'],model:'landfillGas.ts/1'},
  {id:'electricity',dependsOn:['destinations'],reads:['electricity'],model:'utility-input/1'},
  {id:'water',dependsOn:['destinations'],reads:['water'],model:'utility-input/1'},
  {id:'cost',dependsOn:['electricity'],reads:['tariff'],model:'electricity-cost/1'}
]
export function compile(nodes:readonly NodeSpec[],parameters:string[]){
  const names=new Set(parameters)
  check(names.size===parameters.length&&nodes.length,'registry')
  for(const n of nodes){
    check(validId(n.id)&&!!n.model&&new Set(n.reads).size===n.reads.length&&n.reads.every(k=>names.has(k)),'invalid node')
  }
  return freeze(projectGraphOrder(nodes).map(id=>structuredClone(nodes.find(n=>n.id===id)!)))
}
export const graph=compile([...city,...extra],[...Object.keys(KERNEL_PARAMETERS),...Object.keys(specs)])
type Replay=ReturnType<typeof replayKernelProject>
type Row=NonNullable<Replay['annual']>[number]
type Value=Flow|Flow[]|{targetAirspace:number;mass:number}|{peakYear:number|null;peakCH4:number;endYear:number}
type Output={key:string;value:Value|null;missing:string[];lineage:string[]}
export type Run={document:ProjectDocument;facts:Facts;replay:Replay;outputs:Record<string,Output>;executed:string[];reused:string[];digest:string}
const issued=new WeakSet<Run>()
function multiply(x:number,y:number) {
  const n=x*y
  check(Number.isFinite(n)&&(!(x>0&&y>0)||n>0),'numeric range')
  return n
}
function measures(rows:Row[]){return rows.map(({year,annualLandfill})=>({year,annualLandfill}))}
function evaluate(id:string,row:Row,mass:ReturnType<typeof measures>,facts:Facts,upstream:Record<string,Output>):Value {
  const year=row.year,boundary='city-design-year'
  if(id==='destinations'){
    const input=flow({year,boundary,kind:'material',unit:'t wet',quantity:row.annualGenerated,source:'annual-waste-v1',lot:'city',from:'generators',to:'allocation'})
    return split(input,[{to:'recycled',quantity:row.annualRecycled},{to:'retained',quantity:row.annualCompostRetained},{to:'landfill',quantity:row.annualLandfill}])
  }
  if(id==='airspace'){
    const a=calculateLandfillCapacitySchedule(mass.map(m=>({...m,compactedDensity:facts.density!.value,coverFractionOfWasteVolume:facts.cover!.value})),{reserveFraction:0})
    return {targetAirspace:a.targetAirspace,mass:a.totalLandfillMass}
  }
  if(id==='gas'){
    const g=projectLandfillGas({legacy_R10:true,waste:mass,decayRate:facts.decay!.value,methanePotential:facts.potential!.value,methaneFraction:facts.methaneFraction!.value,endYear:mass.at(-1)!.year+1})
    return {peakYear:g.peak?.year??null,peakCH4:g.peak?.methaneVolume??0,endYear:g.endYear}
  }
  if(id==='cost'){
    const f=facts.tariff!
    return flow({year,boundary,kind:'cost',unit:f.currency!,quantity:multiply((upstream.electricity.value as Flow).quantity,f.value),from:'landfill',to:'grid',lot:'invoice',source:f.source})
  }
  check(id==='water'||id==='electricity','unknown evaluator')
  const f=facts[id]!,q=(upstream.destinations.value as Flow[]).find(x=>x.to==='landfill')!.quantity
  return flow({year,boundary,kind:id==='water'?'water':'energy',unit:id==='water'?'m3':'kWh',quantity:multiply(q,f.value),from:id==='water'?'supply':'grid',to:'landfill',source:f.source,lot:id})
}
export async function compute(input:ProjectDocument,settings:Facts={},previous?:Run):Promise<Run>{
  const document=freeze(parseProjectDocument(input))
  canonical(settings)
  const facts=freeze(structuredClone(settings))
  validate(facts)
  if(previous)check(issued.has(previous)&&previous.document.id===document.id,'foreign cache')
  const replay=replayKernelProject(document,previous?.replay)
  check(replay.status==='READY','incomplete or invalid city')
  const rows=replay.annual!,row=rows.find(x=>x.year===replay.scenario!.designYear)!,mass=measures(rows)
  const outputs:Record<string,Output>=Object.create(null)
  const executed=[...replay.modelRun.executed],reused=[...replay.modelRun.reused]
  for(const node of graph){
    const {id,model,dependsOn,reads}=node
    if(city.some(c=>c.id===id))continue
    const lineage=[...new Set([...reads,...dependsOn.flatMap(d=>outputs[d]?.lineage??[])])]
    const missing=lineage.filter(k=>!facts[k as keyof Facts])
    // The projection keys contain precisely the slices the built-in adapters read.
    const args=dependsOn[0]===annual?mass:id==='destinations'?
      [row.year,row.annualGenerated,row.annualRecycled,row.annualCompostRetained,row.annualLandfill]:
      id==='cost'?outputs.electricity.value:[row.year,row.annualLandfill]
    const key=await hash([model,id,args,lineage.map(k=>facts[k as keyof Facts]??null)])
    const old=previous?.outputs[id]
    let value:Value|null=null
    if(!missing.length){
      if(old?.key===key){value=old.value;reused.push(id)}
      else {value=evaluate(id,row,mass,facts,outputs);executed.push(id)}
    }
    outputs[id]={key,value,missing,lineage}
  }
  const digest=await hash([registry.version,graph,document,facts,outputs,replay.summary,await hash(rows)])
  const result=freeze({document,facts,replay,outputs,executed,reused,digest})
  issued.add(result)
  return result
}
export function compare(a:Run,b:Run){
  check(issued.has(a)&&issued.has(b)&&a.document.id===b.document.id,'unrelated projects')
  for(const k of ['designYear','startYear','endYear','daysInYear'] as const)
    check(a.document.parameters[k].value===b.document.parameters[k].value,'incompatible period')
  return {a:a.digest,b:b.digest,deltaAnnualLandfill:b.replay.summary!.annualLandfill-a.replay.summary!.annualLandfill,
    deltaDailyGenerated:b.replay.summary!.dailyGenerated-a.replay.summary!.dailyGenerated}
}
