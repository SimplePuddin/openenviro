/** Read-only bridge from the live city/MRF workspace to an explicitly reviewed V8 draft.
 * No application, storage, routing credit or AD defaults. A completed capture is not an
 * authorization to replace the live project. The UI must explicitly open a detached copy.
 */
import {createEngineeringProject,type EngineeringProject,type EngineeringProvenance} from '../../../packages/core/src/engineeringProject.ts'
import {createOperationsProject,type OperationsProject} from '../../../packages/core/src/operationsProject.ts'
import {createTransportProject,type TransportProject} from '../../../packages/core/src/transportProject.ts'
import {createMaterialProject,type MaterialProject,type MaterialSettings} from '../../../packages/core/src/materialProject.ts'
import {createWaterProject,type WaterSettings} from '../../../packages/core/src/waterProject.ts'
import {createMrfProject,type MrfSettings} from '../../../packages/core/src/mrfProject.ts'
import {createAdProject,parseAdProject,replayAdProject,type AdProject,type AdProjectReplay} from '../../../packages/core/src/adProject.ts'
import {projectJsonBytes} from '../../../packages/core/src/projectArchiveFormat.ts'
import type {ProjectDocument} from '../../../packages/core/src/projectDocument.ts'

type Status=EngineeringProvenance['status']
type Statuses<K extends string>=Record<K,Status>
type EngineeringCapture=Pick<EngineeringProject,'landfill'|'gas'>&{statuses:Statuses<'landfill'|'gas'>}
type OperationsCapture=Pick<OperationsProject,'fleet'|'economics'|'compost'>&{engineering:EngineeringCapture;statuses:Statuses<'fleet'|'economics'|'compost'>}
type TransportCapture=Pick<TransportProject,'routes'>&{operations:OperationsCapture;statuses:Statuses<'hcs'|'scs'|'transfer'>}
type MaterialCapture={transport:TransportCapture;settings:MaterialSettings;statuses:Statuses<'physical'|'elemental'|'biodegradability'>}
type MrfCapture={materials:MaterialCapture;settings:MrfSettings;status:Status;water:{settings:WaterSettings;status:Status}|null;tokens:unknown}
/** Structural read-only subset of CityContextValue; accepted app is the native typecheck authority. */
export type AdCaptureSource={state:{mode:string};capture:()=>{document:ProjectDocument;revision:number};mrf:{ensureLoaded:()=>Promise<void>;capture:(includeWater:boolean)=>MrfCapture;tokens:(includeWater:boolean)=>unknown};water:{ensureLoaded:()=>Promise<void>}}
export type AdCapturePreview={document:AdProject;replay:AdProjectReplay;includeWater:boolean}
const declarations=(status:Status):EngineeringProvenance=>({status,note:'Explicit live laboratory inputs; source declarations independently unverified.'})
const token=(value:unknown)=>new TextDecoder().decode(projectJsonBytes(value))
const check=(condition:unknown,message:string)=>{if(!condition)throw new RangeError(message)}
const statusKeys=['SYNTHETIC','HISTORICAL_REFERENCE','EDITED_ASSUMPTIONS'] as const
const declaration=(status:Status)=>{check(statusKeys.includes(status),'Unknown source declaration');return declarations(status)}

function baseDocument(project:ProjectDocument,m:MrfCapture,includeWater:boolean){
 check(includeWater===(m.water!==null),'Included water scope changed')
 const material=m.materials,transport=material.transport,operations=transport.operations,engineering=operations.engineering
 const e=createEngineeringProject(project,engineering.landfill,engineering.gas,{landfill:declaration(engineering.statuses.landfill),gas:declaration(engineering.statuses.gas)})
 const o=createOperationsProject(e,operations.fleet,operations.economics,operations.compost,{fleet:declaration(operations.statuses.fleet),economics:declaration(operations.statuses.economics),compost:declaration(operations.statuses.compost)})
 const t=createTransportProject(o,transport.routes,{hcs:declaration(transport.statuses.hcs),scs:declaration(transport.statuses.scs),transfer:declaration(transport.statuses.transfer)})
 const c:MaterialProject=createMaterialProject(t,material.settings,{physical:declaration(material.statuses.physical),elemental:declaration(material.statuses.elemental),biodegradability:declaration(material.statuses.biodegradability)})
 const w=m.water?createWaterProject(c,m.water.settings,{hydrology:declaration(m.water.status),quality:declaration(m.water.status),treatment:declaration(m.water.status)}):null
 const b=createMrfProject(c,w,m.settings,{mrf:declaration(m.status),revenue:declaration(m.status),landfill:declaration(m.status)})
 return createAdProject(b,null,{ad:{status:'EDITED_ASSUMPTIONS',note:''}})
}
/** Begin only from a connected city. Loading the requested lab is not a model edit.
 * Use a fresh getter (e.g. ref.current) and a monotonically invalidated request guard.
 * Both initial city identity and the final MRF tokens are checked. The preview exposes
 * only copies: reopening validates again and uses the private snapshot, not caller edits.
 */
export async function captureAdWorkspacePreview(read:()=>AdCaptureSource,includeWater:boolean,isCurrent:()=>boolean=()=>true){
 const active=read();check(active.state.mode==='connected'&&isCurrent(),'Connected city or current request required')
 const current=active.capture(),initial={document:structuredClone(current.document),revision:current.revision},initialBytes=token(initial.document)
 const assertCity=()=>{const now=read(),city=now.capture();check(isCurrent()&&now.state.mode==='connected'&&now.mrf===active.mrf&&now.water===active.water&&city.revision===initial.revision&&token(city.document)===initialBytes,'City or request changed; capture again');return now}
 await active.mrf.ensureLoaded();assertCity()
 if(includeWater){await active.water.ensureLoaded();assertCity()}
 const now=assertCity(),capture=now.mrf.capture(includeWater),capturedTokens=token(capture.tokens)
 const document=baseDocument(initial.document,capture,includeWater),replay=replayAdProject(document)
 const assertFresh=()=>{const current=assertCity();check(token(current.mrf.tokens(includeWater))===capturedTokens,'MRF or included upstream inputs changed; capture again')}
 assertFresh()
 let opened=false
 return {
  inspect():AdCapturePreview{return {document:parseAdProject(document),replay:structuredClone(replay),includeWater}},
  open():AdProject{check(!opened,'Preview already opened');assertFresh();check(replay.scopes.mrf==='READY','Complete the included V7 source before opening AD');const result=parseAdProject(document);opened=true;return result}
 }
}
