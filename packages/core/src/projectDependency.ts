/** Live project dependency contract. Historical archive replay and source pins are immutable. */
import {PROJECT_PARAMETERS,PROJECT_PARAMETER_KEYS,type ProjectParameter,type ParameterSpec} from './projectContracts.ts'
import {parseProjectDocument,type ProjectDocument} from './projectSchema.ts'
import {replayProjectDocument,type ProjectReplay} from './projectReplay.ts'
import {assertCheckedProjectionRows} from './checkedWaste.ts'
const invalid=(message:string):never=>{throw new RangeError(message)}
const annualId='annual-waste-v1',designId='design-selection-v1',labsId='city-lab-inputs-v1'
const annualReaders=Object.freeze([annualId]),designReaders=Object.freeze([designId])
/** Direct consumers, not transitive effects. Legacy metadata remains pinned for archive replay. */
export const KERNEL_PARAMETERS:Readonly<Record<ProjectParameter,ParameterSpec>>=Object.freeze(Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,Object.freeze({...PROJECT_PARAMETERS[k],affects:k==='designYear'?designReaders:annualReaders})])) as Record<ProjectParameter,ParameterSpec>)
const reads=(id:string)=>Object.freeze(PROJECT_PARAMETER_KEYS.filter(k=>KERNEL_PARAMETERS[k].affects.includes(id)))
export const PROJECT_NODES=Object.freeze([
 Object.freeze({id:annualId,reads:reads(annualId),dependsOn:Object.freeze([] as string[])}),
 Object.freeze({id:designId,reads:reads(designId),dependsOn:Object.freeze([annualId])}),
 Object.freeze({id:labsId,reads:reads(labsId),dependsOn:Object.freeze([annualId,designId])}),
])
export function projectGraphOrder(nodes:readonly {id:string;dependsOn:readonly string[]}[]=PROJECT_NODES):string[]{
 if(nodes.length>32||new Set(nodes.map(n=>n.id)).size!==nodes.length)return invalid('Duplicate or excessive model nodes')
 if(nodes.some(n=>!n.id||new Set(n.dependsOn).size!==n.dependsOn.length))return invalid('Invalid model ID or duplicate dependency')
 const ordered:string[]=[],active=new Set<string>(),done=new Set<string>()
 function visit(name:string){if(active.has(name))return invalid('Model graph cycle');if(done.has(name))return;const n=nodes.find(x=>x.id===name);if(!n)return invalid('Missing model producer');active.add(name);for(const dep of n.dependsOn)visit(dep);active.delete(name);done.add(name);ordered.push(name)}
 for(const node of nodes)visit(node.id);return ordered
}
const order=Object.freeze(projectGraphOrder())
/** Direct readers and all affected consumers, in dependency order. */
export function projectAffectedNodes(changed:readonly ProjectParameter[]):string[]{
 if(changed.some(k=>!PROJECT_PARAMETER_KEYS.includes(k)))return invalid('Unknown project parameter')
 const dirty=new Set<string>()
 for(const id of order){const node=PROJECT_NODES.find(n=>n.id===id)!;if(node.reads.some(k=>changed.includes(k))||node.dependsOn.some(dep=>dirty.has(dep)))dirty.add(id)}
 return order.filter(id=>dirty.has(id))
}
// Only live results issued by this adapter are eligible for reuse. The old numerical
// executor remains the single implementation; no copied equations or archive migration.
const trusted=new WeakMap<ProjectReplay,Readonly<Record<ProjectParameter,number|null>>>()
export function replayKernelProject(value:ProjectDocument,previous?:ProjectReplay):ProjectReplay{
 const doc=parseProjectDocument(value)
 const values=Object.freeze(Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,doc.parameters[k].value])) as Record<ProjectParameter,number|null>)
 const prior=previous?trusted.get(previous):undefined
 const affected=prior?projectAffectedNodes(PROJECT_PARAMETER_KEYS.filter(k=>prior[k]!==values[k])):[...order]
 const reusable=order.filter(id=>!affected.includes(id))
 const result=replayProjectDocument(doc,prior&&reusable.length?previous:undefined)
 if(result.status==='READY'){
  // A divergent executor must not silently promise partial reuse.
  if(result.modelRun.executed.join('|')!==affected.join('|')||result.modelRun.reused.join('|')!==reusable.join('|'))return invalid('Project dependency and replay execution disagree')
  // Guard only freshly executed annual rows; a trusted reused result already passed.
  if(affected.includes(annualId)){
   try{assertCheckedProjectionRows(result.scenario!.projection,result.annual!)}
   catch{return {status:'INVALID',issues:[{field:'projection',code:'CALCULATION'}],scenario:null,summary:null,annual:null,labInputs:null,modelRun:{executed:[],reused:[]}}}
  }
  trusted.set(result,values)
 }
 return result
}
