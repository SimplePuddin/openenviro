/** Lazy execution graph; existing annual solver remains the numerical authority. */
import type {CityScenario} from './cityScenario.ts'
import {projectLandfillSchedule} from './landfillWaste.ts'
import {PROJECT_PARAMETER_KEYS,type ProjectParameter} from './projectContracts.ts'
import {parseProjectDocument,type ProjectDocument} from './projectSchema.ts'
const invalid=(message:string):never=>{throw new RangeError(message)}
export type ProjectIssue={field:string;code:'MISSING'|'ORDER'|'HORIZON'|'CALCULATION'}
export type ProjectSummary={population:number;dailyGenerated:number;annualGenerated:number;annualLandfill:number;lifetimeLandfill:number;operatingYears:number}
type CityCalculation=ReturnType<typeof import('./cityScenario.ts').calculateCityScenario>
export type ProjectReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:ProjectIssue[];scenario:CityScenario|null;summary:ProjectSummary|null;annual:ReturnType<typeof projectLandfillSchedule>['rows']|null;labInputs:CityCalculation['labInputs']|null;modelRun:{executed:string[];reused:string[]}}
export const PROJECT_NODES=Object.freeze([
 Object.freeze({id:'annual-waste-v1',dependsOn:Object.freeze([] as string[])}),
 Object.freeze({id:'design-selection-v1',dependsOn:Object.freeze(['annual-waste-v1'])}),
 Object.freeze({id:'city-lab-inputs-v1',dependsOn:Object.freeze(['annual-waste-v1','design-selection-v1'])}),
])
const note='Shared project record: parameter sources are declarations, not independent verification. Engineering settings remain in their labs.'
export function projectGraphOrder(nodes:readonly {id:string;dependsOn:readonly string[]}[]=PROJECT_NODES):string[]{
 if(nodes.length>32||new Set(nodes.map(n=>n.id)).size!==nodes.length)return invalid('Duplicate or excessive model nodes')
 const ordered:string[]=[],active=new Set<string>(),done=new Set<string>()
 function visit(name:string){if(active.has(name))return invalid('Model graph cycle');if(done.has(name))return;const n=nodes.find(x=>x.id===name);if(!n)return invalid('Missing model producer');active.add(name);for(const dep of n.dependsOn)visit(dep);active.delete(name);done.add(name);ordered.push(name)}
 for(const node of nodes)visit(node.id);return ordered
}
function unavailable(status:'MISSING_INPUT'|'INVALID',issues:ProjectIssue[]):ProjectReplay{return {status,issues,scenario:null,summary:null,annual:null,labInputs:null,modelRun:{executed:[],reused:[]}}}
function frozen<T>(v:T):T{if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))frozen(x);Object.freeze(v)}return v}
/** Cache is a previous locally returned replay, never an imported result claim. */
const trustedReplays=new WeakSet<object>()
export function replayProjectDocument(value:ProjectDocument,previous?:ProjectReplay):ProjectReplay{
 const d=parseProjectDocument(value),issues:ProjectIssue[]=[]
 if(!d.title.trim())issues.push({field:'title',code:'MISSING'});if(!d.location.city.trim())issues.push({field:'city',code:'MISSING'});if(!d.location.country.trim())issues.push({field:'country',code:'MISSING'})
 for(const key of PROJECT_PARAMETER_KEYS)if(d.parameters[key].value===null)issues.push({field:key,code:'MISSING'})
 if(issues.length)return unavailable('MISSING_INPUT',issues)
 const values=Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,d.parameters[k].value])) as Record<ProjectParameter,number>
 const {designYear,...projection}=values
 if(projection.baseYear>projection.startYear||projection.startYear>projection.endYear||designYear<projection.startYear||designYear>projection.endYear)return unavailable('INVALID',[{field:'schedule',code:'ORDER'}])
 if(projection.endYear-projection.startYear+1>200)return unavailable('INVALID',[{field:'endYear',code:'HORIZON'}])
 const scenario:CityScenario={schemaVersion:1,id:d.id,name:d.title,city:{name:d.location.city,country:d.location.country},designYear,projection,provenance:{origin:'user-defined',note}}
 try{
  const cache=previous&&trustedReplays.has(previous)&&previous.status==='READY'?previous:null
  const reuseAnnual=!!cache&&JSON.stringify(cache.scenario!.projection)===JSON.stringify(projection)
  const schedule=reuseAnnual?null:projectLandfillSchedule(projection),annual=reuseAnnual?cache!.annual!:schedule!.rows
  const selected=annual[designYear-projection.startYear],reuseDesign=reuseAnnual&&cache!.scenario!.designYear===designYear
  const summary=reuseDesign?cache!.summary!:{population:selected.population,dailyGenerated:selected.dailyGenerated,annualGenerated:selected.annualGenerated,annualLandfill:selected.annualLandfill,lifetimeLandfill:annual.at(-1)!.cumulativeLandfill,operatingYears:annual.length}
  const labInputs=reuseDesign?cache!.labInputs!:{population:{referenceYear:projection.baseYear,referencePopulation:projection.basePopulation,annualGrowthFraction:projection.annualPopulationGrowth,designYear,projectedPopulation:selected.population},waste:{population:selected.population,wasteRate:selected.wasteRate,recyclingFraction:selected.recyclingFraction,compostFractionOfResidual:selected.compostFractionOfResidual,referenceYear:designYear},fleet:{generatedWetTonnesPerDay:selected.dailyGenerated,referenceYear:designYear},compost:{incomingWetTonnesPerDay:selected.dailyCompostFeed,referenceYear:designYear},landfill:{...projection},gas:{waste:annual.map(({year,annualLandfill})=>({year,annualLandfill}))}}
  const reused=reuseDesign?projectGraphOrder():reuseAnnual?['annual-waste-v1']:[],executed=projectGraphOrder().filter(x=>!reused.includes(x))
  const result=frozen<ProjectReplay>({status:'READY',issues:[],scenario,summary,annual,labInputs,modelRun:{executed,reused}});trustedReplays.add(result);return result
 }catch{return unavailable('INVALID',[{field:'projection',code:'CALCULATION'}])}
}
