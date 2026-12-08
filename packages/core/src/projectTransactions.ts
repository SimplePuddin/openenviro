/** Atomic shared-city history. No storage, lab-local state or automatic apply. */
import {createCityWorkspace,applyCityScenario,setCityWorkspaceMode,type CityWorkspaceState,type WorkspaceMode} from './cityWorkspace.ts'
import type {CityScenario} from './cityScenario.ts'
import type {ProjectDraft} from './projectStarter.ts'
import {PROJECT_PARAMETER_KEYS,type ProjectParameter} from './projectContracts.ts'
import {parseProjectDocument,projectDocumentFromScenario,projectDocumentFromDraft,editProjectDocument,type ProjectDocument} from './projectSchema.ts'

type Snapshot={scenario:CityScenario;document:ProjectDocument}
export type ProjectSession={workspace:CityWorkspaceState;document:ProjectDocument;revision:number;past:Snapshot[];future:Snapshot[]}
export type ProjectApplyOptions={document?:ProjectDocument;guidedDraft?:ProjectDraft;expectedRevision?:number}
export const PROJECT_HISTORY_LIMIT=20
const clone=<T>(value:T):T=>structuredClone(value)
function freeze<T>(value:T):T{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const v of Object.values(value))freeze(v);Object.freeze(value)}return value}
function nextRevision(s:ProjectSession,expected?:number){if(expected!==undefined&&expected!==s.revision)throw new RangeError('The active project changed. Capture it again before applying.');if(s.revision>=1e9)throw new RangeError('Project revision limit reached.');return s.revision+1}
function checkedDocument(document:ProjectDocument,scenario:CityScenario,revision:number){
 const d=parseProjectDocument(document)
 if(d.id!==scenario.id||d.title.trim()!==scenario.name||d.location.city.trim()!==scenario.city.name||d.location.country.trim()!==scenario.city.country||PROJECT_PARAMETER_KEYS.some(k=>d.parameters[k].value!==(k==='designYear'?scenario.designYear:scenario.projection[k])))throw new RangeError('Project metadata does not match the applied city inputs.')
 d.revision=revision
 return freeze(d)
}
const snapshot=(s:ProjectSession):Snapshot=>freeze({scenario:clone(s.workspace.result.scenario),document:parseProjectDocument(s.document)})
export function createProjectSession(scenario:CityScenario,document?:ProjectDocument):ProjectSession{
 const workspace=createCityWorkspace(scenario)
 return freeze({workspace,document:checkedDocument(document??projectDocumentFromScenario(scenario),workspace.result.scenario,1),revision:1,past:[],future:[]})
}
export function setProjectMode(s:ProjectSession,mode:WorkspaceMode):ProjectSession{return freeze({...s,workspace:setCityWorkspaceMode(s.workspace,mode)})}
export function applyProjectScenario(s:ProjectSession,scenario:CityScenario,options:ProjectApplyOptions={}):ProjectSession{
 const revision=nextRevision(s,options.expectedRevision),workspace=applyCityScenario(s.workspace,scenario),applied=workspace.result.scenario
 if(options.document&&options.guidedDraft)throw new RangeError('Choose one provenance record.')
 let document:ProjectDocument
 if(options.document)document=options.document
 else if(options.guidedDraft)document=projectDocumentFromDraft(options.guidedDraft)
 else if(applied.id===s.workspace.result.scenario.id){
  const changes:Partial<Record<ProjectParameter,number>>={}
  for(const k of PROJECT_PARAMETER_KEYS){const n=k==='designYear'?applied.designYear:applied.projection[k];if(n!==s.document.parameters[k].value)changes[k]=n}
  document=editProjectDocument(s.document,changes,{title:applied.name,city:applied.city.name,country:applied.city.country})
 }else document=projectDocumentFromScenario(applied)
 return freeze({workspace,document:checkedDocument(document,applied,revision),revision,past:[...s.past,snapshot(s)].slice(-PROJECT_HISTORY_LIMIT),future:[]})
}
export function navigateProjectHistory(s:ProjectSession,direction:'undo'|'redo',expected?:number):ProjectSession{
 const from=direction==='undo'?s.past:s.future
 if(!from.length)throw new RangeError('No project history in this direction.')
 const revision=nextRevision(s,expected),target=from.at(-1)!,workspace=applyCityScenario(s.workspace,target.scenario),document=checkedDocument(target.document,workspace.result.scenario,revision)
 return freeze(direction==='undo'?{workspace,document,revision,past:s.past.slice(0,-1),future:[...s.future,snapshot(s)].slice(-PROJECT_HISTORY_LIMIT)}:{workspace,document,revision,past:[...s.past,snapshot(s)].slice(-PROJECT_HISTORY_LIMIT),future:s.future.slice(0,-1)})
}
