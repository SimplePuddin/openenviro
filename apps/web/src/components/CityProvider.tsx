import { useState, type ReactNode } from "react"
import { type WorkspaceMode } from "../../../../packages/core/src/cityWorkspace"
import type { CityScenario } from "../../../../packages/core/src/cityScenario"
import type {ProjectApplyOptions,ProjectSession} from '../../../../packages/core/src/projectTransactions'
import {createProjectOwner} from '../../../../packages/core/src/projectOwner'
import {projectDocumentFromDraft} from '../../../../packages/core/src/projectSchema'
import { CityContext } from "./cityContext"
import { initialDemoDraft,initialDemoScenario } from "../initialProject"
import {createEngineeringBridge} from '../engineeringBridge'
import {createOperationsBridge} from '../operationsBridge'
import {createTransportBridge} from '../transportBridge'
import {createMaterialsBridge} from '../materialsBridge'
import {createWaterBridge} from '../waterBridge'
import {createMrfBridge} from '../mrfBridge'
export default function CityProvider({children}:{children:ReactNode}) {
  const [owner]=useState(()=>createProjectOwner(initialDemoScenario(),projectDocumentFromDraft(initialDemoDraft())))
  const [session,setSession]=useState(owner.read)
  const [engineering]=useState(createEngineeringBridge)
  const [operations]=useState(()=>createOperationsBridge(engineering))
  const [transport]=useState(()=>createTransportBridge(operations))
  const [materials]=useState(()=>createMaterialsBridge(transport))
  const [water]=useState(()=>createWaterBridge(materials))
  const [mrf]=useState(()=>createMrfBridge(materials,water))
  const commit=(next:ProjectSession)=>{setSession(next);return next.workspace.result.scenario}
  const setMode=(mode:WorkspaceMode)=>{commit(owner.setMode(mode))}
  const prepareApply=(scenario:CityScenario,options?:ProjectApplyOptions)=>{const proposal=owner.propose(options?.expectedRevision??session.revision,scenario,options);return {scenario:proposal.next.workspace.result.scenario,commit:()=>commit(owner.commit(proposal))}}
  const apply=(scenario:CityScenario,options?:ProjectApplyOptions)=>prepareApply(scenario,options).commit()
  const navigate=(direction:'undo'|'redo',expected?:number)=>commit(owner.navigate(direction,expected??session.revision))
  const capture=()=>{const current=owner.read();return {document:current.document,revision:current.revision}}
  return <CityContext.Provider value={{state:session.workspace,document:session.document,revision:session.revision,canUndo:session.past.length>0,canRedo:session.future.length>0,capture,setMode,apply,prepareApply,navigate,engineering,operations,transport,materials,water,mrf}}>{children}</CityContext.Provider>
}
